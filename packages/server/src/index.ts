import { serve }                from '@hono/node-server'
import { Hono }                from 'hono'
import type { Context, Next }  from 'hono'
import { cors }                from 'hono/cors'
import { deleteCookie, getCookie, setCookie } from 'hono/cookie'
import { serveStatic }         from '@hono/node-server/serve-static'
import { fetchRequestHandler } from '@trpc/server/adapters/fetch'
import { appRouter }           from '@tradebook/shared/trpc/router'
import { initDb, getDb }       from './db/adapter'
import { signAccessToken, signRefreshToken, verifyAccessToken, verifyRefreshToken } from './auth/jwt'
import type { AppContext }     from '@tradebook/shared/trpc/context'
import { users }               from '@tradebook/shared/schema/tables'
import { eq }                  from 'drizzle-orm'
import bcrypt                  from 'bcryptjs'
import { randomUUID }          from 'crypto'

const app = new Hono()
const { compare } = bcrypt
const REFRESH_COOKIE = 'tradebook_refresh'
const REFRESH_COOKIE_MAX_AGE = 30 * 24 * 60 * 60
const refreshTokenIds = new Map<string, number>()

// ── CORS ────────────────────────────────────────────────────────────────────
// warn in production if CORS_ORIGIN is not explicitly configured
if (process.env['NODE_ENV'] === 'production' && !process.env['CORS_ORIGIN']) {
  console.warn('[server] WARNING: CORS_ORIGIN env var is not set. Falling back to http://localhost:5173 which is insecure in production.')
}
app.use(
  '*',
  cors({
    origin:      process.env['CORS_ORIGIN'] ?? 'http://localhost:5173',
    allowHeaders: ['Content-Type', 'Authorization'],
    credentials: true,
  }),
)

// ── Rate limiter for login ─────────────────────────────────────────────────
// In-memory Map: key = IP, value = { count, resetAt }
const loginAttempts = new Map<string, { count: number; resetAt: number }>()
const LOGIN_MAX_ATTEMPTS = 10
const LOGIN_WINDOW_MS    = 15 * 60 * 1000 // 15 minutes

app.use('/trpc/auth.login', rateLimitLogin)
app.use('/auth/login', rateLimitLogin)

async function rateLimitLogin(c: Context, next: Next) {
  const ip  = c.req.header('x-forwarded-for')?.split(',')[0]?.trim() ?? c.req.header('x-real-ip') ?? 'unknown'
  const now = Date.now()
  let record = loginAttempts.get(ip)
  if (!record || record.resetAt <= now) {
    record = { count: 1, resetAt: now + LOGIN_WINDOW_MS }
    loginAttempts.set(ip, record)
  } else {
    record.count++
  }
  if (record.count > LOGIN_MAX_ATTEMPTS) {
    return c.json({ error: 'Too many login attempts. Please try again in 15 minutes.' }, 429)
  }
  return await next()
}

// ── Health check ─────────────────────────────────────────────────────────────
app.get('/health', (c) => c.json({ status: 'ok', ts: Date.now() }))

function setRefreshCookie(c: Context, token: string): void {
  setCookie(c, REFRESH_COOKIE, token, {
    httpOnly: true,
    secure:   process.env['NODE_ENV'] === 'production',
    sameSite: 'Strict',
    path:     '/auth',
    maxAge:   REFRESH_COOKIE_MAX_AGE,
  })
}

function clearRefreshCookie(c: Context): void {
  deleteCookie(c, REFRESH_COOKIE, { path: '/auth' })
}

async function getActiveAuthUser(userId: number): Promise<AppContext['user']> {
  const [user] = await getDb()
    .select({
      id:          users.id,
      username:    users.username,
      displayName: users.displayName,
      role:        users.role,
      branchId:    users.branchId,
      isActive:    users.isActive,
    })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1)

  if (!user?.isActive) return null
  return {
    id:          user.id,
    username:    user.username,
    displayName: user.displayName,
    role:        user.role as NonNullable<AppContext['user']>['role'],
    branchId:    user.branchId,
  }
}

async function issueWebSession(c: Context, user: NonNullable<AppContext['user']>) {
  const tokenId = randomUUID()
  refreshTokenIds.set(tokenId, user.id)
  const [accessToken, refreshToken] = await Promise.all([
    signAccessToken(user),
    signRefreshToken(user.id, tokenId),
  ])
  setRefreshCookie(c, refreshToken)
  return { user, token: accessToken }
}

app.post('/auth/login', async (c) => {
  const input = await c.req.json().catch(() => null) as { username?: string; password?: string } | null
  const username = input?.username?.trim() ?? ''
  const password = input?.password ?? ''
  if (!username || !password) return c.json({ error: 'Invalid username or password' }, 401)

  const [user] = await getDb()
    .select({
      id:           users.id,
      username:     users.username,
      displayName:  users.displayName,
      role:         users.role,
      branchId:     users.branchId,
      isActive:     users.isActive,
      passwordHash: users.passwordHash,
    })
    .from(users)
    .where(eq(users.username, username))
    .limit(1)

  const hashToCompare = user?.passwordHash ?? '$2b$12$invalidhashpadding000000000000000000000000000000000000'
  const isValid = await compare(password, hashToCompare)
  if (!user || !user.isActive || !isValid) return c.json({ error: 'Invalid username or password' }, 401)

  const authUser = {
    id:          user.id,
    username:    user.username,
    displayName: user.displayName,
    role:        user.role as NonNullable<AppContext['user']>['role'],
    branchId:    user.branchId,
  }
  getDb().update(users).set({ lastLoginAt: new Date().toISOString() }).where(eq(users.id, user.id)).catch(() => void 0)
  return c.json(await issueWebSession(c, authUser))
})

app.post('/auth/refresh', async (c) => {
  const token = getCookie(c, REFRESH_COOKIE)
  const payload = token ? await verifyRefreshToken(token) : null
  if (!payload || refreshTokenIds.get(payload.tokenId) !== payload.userId) {
    clearRefreshCookie(c)
    return c.json({ error: 'Invalid refresh token' }, 401)
  }

  refreshTokenIds.delete(payload.tokenId)
  const authUser = await getActiveAuthUser(payload.userId)
  if (!authUser) {
    clearRefreshCookie(c)
    return c.json({ error: 'Invalid refresh token' }, 401)
  }
  return c.json(await issueWebSession(c, authUser))
})

app.post('/auth/logout', (c) => {
  const token = getCookie(c, REFRESH_COOKIE)
  void (async () => {
    const payload = token ? await verifyRefreshToken(token) : null
    if (payload) refreshTokenIds.delete(payload.tokenId)
  })()
  clearRefreshCookie(c)
  return c.json({ success: true })
})

// ── tRPC handler ─────────────────────────────────────────────────────────────
app.all('/trpc/*', async (c) => {
  const authHeader = c.req.header('Authorization') ?? ''
  const token      = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null
  const user       = token ? await verifyAccessToken(token) : null

  return fetchRequestHandler({
    endpoint:      '/trpc',
    req:           c.req.raw,
    router:        appRouter,
    createContext: (): AppContext => ({
      db:   getDb() as AppContext['db'],
      user,
      createSession: (authUser) => signAccessToken(authUser),
      destroySession: () => void 0, // JWT is stateless; client discards token
    }),
    onError: ({ path, error }) => {
      if (error.code === 'INTERNAL_SERVER_ERROR') {
        console.error(`[tRPC] Error on ${path}:`, error)
      }
    },
  })
})

// ── Serve renderer SPA ───────────────────────────────────────────────────────
app.use(
  '/*',
  serveStatic({
    root: './public',
    onNotFound: (_path, c) => {
      // SPA fallback — serve index.html for all unmatched routes
      void c.html(
        '<!doctype html><html><head><meta charset="utf-8"></head><body>' +
        '<p>Build the renderer first: <code>pnpm build</code></p></body></html>',
      )
    },
  }),
)

// ── Bootstrap ─────────────────────────────────────────────────────────────────
const PORT = Number(process.env['PORT'] ?? 3000)

initDb()
  .then(() => {
    serve({ fetch: app.fetch, port: PORT }, () => {
      console.log(`[server] TradeBook server running at http://localhost:${PORT}`)
    })
  })
  .catch((err: Error) => {
    console.error('[server] Fatal startup error:', err)
    process.exit(1)
  })

export default app
