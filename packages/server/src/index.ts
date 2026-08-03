import { serve }                from '@hono/node-server'
import { Hono }                from 'hono'
import type { Context, Next }  from 'hono'
import { cors }                from 'hono/cors'
import { secureHeaders }       from 'hono/secure-headers'
import { bodyLimit }           from 'hono/body-limit'
import { deleteCookie, getCookie, setCookie } from 'hono/cookie'
import { serveStatic }         from '@hono/node-server/serve-static'
import { fetchRequestHandler } from '@trpc/server/adapters/fetch'
import { appRouter }           from '@tradebook/shared/trpc/router'
import { initDb, getDb }       from './db/adapter'
import { signAccessToken, signRefreshToken, verifyAccessToken, verifyRefreshToken } from './auth/jwt'
import type { AppContext }     from '@tradebook/shared/trpc/context'
import { users, userBranches } from '@tradebook/shared/schema/tables'
import { eq }                  from 'drizzle-orm'
import bcrypt                  from 'bcryptjs'
import { randomUUID, randomBytes, createHash, createCipheriv, createDecipheriv } from 'crypto'
import { existsSync, readFileSync } from 'fs'
import { join } from 'path'
import type { SecretCipher }   from '@tradebook/shared/trpc/context'

const app = new Hono()
const { compare } = bcrypt
const REFRESH_COOKIE = 'tradebook_refresh'
const REFRESH_COOKIE_MAX_AGE = 30 * 24 * 60 * 60
// tokenId → { userId, expiresAt } — expiry lets us sweep stale entries so the
// map cannot grow without bound (every login adds one entry)
const refreshTokenIds = new Map<string, { userId: number; expiresAt: number }>()
setInterval(() => {
  const now = Date.now()
  for (const [k, v] of refreshTokenIds) if (v.expiresAt <= now) refreshTokenIds.delete(k)
}, 60 * 60 * 1000).unref()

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

// ── Security headers (OWASP A05 — Security Misconfiguration) ───────────────
// HSTS is only meaningful over TLS; enable it in production where the app sits
// behind an HTTPS-terminating proxy.
app.use(
  '*',
  secureHeaders({
    contentSecurityPolicy: {
      defaultSrc:  ["'self'"],
      scriptSrc:   ["'self'"],
      styleSrc:    ["'self'", "'unsafe-inline'"],       // Tailwind runtime styles
      imgSrc:      ["'self'", 'data:', 'blob:'],        // logo / QR data URLs
      connectSrc:  ["'self'"],
      objectSrc:   ["'none'"],
      frameAncestors: ["'none'"],
      workerSrc:   ["'self'", 'blob:'],                 // pdf.js worker
    },
    xFrameOptions:           'DENY',
    xContentTypeOptions:     'nosniff',
    referrerPolicy:          'no-referrer',
    crossOriginResourcePolicy: 'same-origin',
    strictTransportSecurity: process.env['NODE_ENV'] === 'production'
      ? 'max-age=31536000; includeSubDomains'
      : false,
  }),
)

// ── Request body size cap (OWASP A04 — DoS via oversized payloads) ─────────
// 10 MB accommodates base64 logo uploads; everything else is far smaller.
app.use('*', bodyLimit({
  maxSize: 10 * 1024 * 1024,
  onError: (c) => c.json({ error: 'Request body too large' }, 413),
}))

// ── Rate limiter for auth endpoints ─────────────────────────────────────────
// In-memory Maps: keyed by IP (all auth routes) and by username (login only,
// prevents distributed password-spraying a single account).
const loginAttempts    = new Map<string, { count: number; resetAt: number }>()
const usernameAttempts = new Map<string, { count: number; resetAt: number }>()
const LOGIN_MAX_ATTEMPTS    = 10
const USERNAME_MAX_ATTEMPTS = 5
const LOGIN_WINDOW_MS       = 15 * 60 * 1000 // 15 minutes

// Bound memory: sweep expired rate-limit records every 10 minutes
setInterval(() => {
  const now = Date.now()
  for (const [k, v] of loginAttempts)    if (v.resetAt <= now) loginAttempts.delete(k)
  for (const [k, v] of usernameAttempts) if (v.resetAt <= now) usernameAttempts.delete(k)
}, 10 * 60 * 1000).unref()

function bumpWindow(map: Map<string, { count: number; resetAt: number }>, key: string): number {
  const now = Date.now()
  let record = map.get(key)
  if (!record || record.resetAt <= now) {
    record = { count: 1, resetAt: now + LOGIN_WINDOW_MS }
    map.set(key, record)
  } else {
    record.count++
  }
  return record.count
}

app.use('/trpc/auth.login', rateLimitLogin)
app.use('/auth/login', rateLimitLogin)
app.use('/auth/refresh', rateLimitLogin)

async function rateLimitLogin(c: Context, next: Next) {
  const ip = c.req.header('x-forwarded-for')?.split(',')[0]?.trim() ?? c.req.header('x-real-ip') ?? 'unknown'
  if (bumpWindow(loginAttempts, ip) > LOGIN_MAX_ATTEMPTS) {
    return c.json({ error: 'Too many login attempts. Please try again in 15 minutes.' }, 429)
  }
  return await next()
}

/** Per-username lockout: call after each failed login; returns true when locked. */
function usernameLocked(username: string): boolean {
  const record = usernameAttempts.get(username.toLowerCase())
  return !!record && record.resetAt > Date.now() && record.count >= USERNAME_MAX_ATTEMPTS
}
function recordFailedLogin(username: string): void {
  bumpWindow(usernameAttempts, username.toLowerCase())
}
function clearFailedLogins(username: string): void {
  usernameAttempts.delete(username.toLowerCase())
}

// ── Secrets-at-rest cipher (AES-256-GCM, keyed from ENCRYPTION_KEY) ────────
// Layout: base64( 12-byte IV ‖ 16-byte auth tag ‖ ciphertext ).
// Without ENCRYPTION_KEY, API secrets in settings are stored in plaintext.
const encryptionKeyRaw = process.env['ENCRYPTION_KEY']
const encryptionKey = encryptionKeyRaw && encryptionKeyRaw.length >= 16
  ? createHash('sha256').update(encryptionKeyRaw).digest()
  : null
if (!encryptionKey) {
  console.warn('[server] ENCRYPTION_KEY not set (min 16 chars) — API secrets in settings will be stored unencrypted.')
}
const secretCipher: SecretCipher | undefined = encryptionKey ? {
  encrypt(plain: string): string {
    const iv     = randomBytes(12)
    const cipher = createCipheriv('aes-256-gcm', encryptionKey, iv)
    const data   = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()])
    return Buffer.concat([iv, cipher.getAuthTag(), data]).toString('base64')
  },
  decrypt(payload: string): string {
    const buf      = Buffer.from(payload, 'base64')
    const decipher = createDecipheriv('aes-256-gcm', encryptionKey, buf.subarray(0, 12))
    decipher.setAuthTag(buf.subarray(12, 28))
    return Buffer.concat([decipher.update(buf.subarray(28)), decipher.final()]).toString('utf8')
  },
} : undefined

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

async function resolveBranchScope(userId: number, fixedBranchId: number | null): Promise<{ branchId: number | null; branchIds?: number[] }> {
  const assigned = await getDb().select({ branchId: userBranches.branchId })
    .from(userBranches).where(eq(userBranches.userId, userId))
  const branchIds = assigned.map((a) => a.branchId)
  if (!branchIds.length) return { branchId: fixedBranchId }
  const active = fixedBranchId !== null && branchIds.includes(fixedBranchId) ? fixedBranchId : branchIds[0]!
  return { branchId: active, branchIds }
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
  const scope = await resolveBranchScope(user.id, user.branchId)
  return {
    id:          user.id,
    username:    user.username,
    displayName: user.displayName,
    role:        user.role as NonNullable<AppContext['user']>['role'],
    ...scope,
  }
}

async function issueWebSession(c: Context, user: NonNullable<AppContext['user']>) {
  const tokenId = randomUUID()
  refreshTokenIds.set(tokenId, { userId: user.id, expiresAt: Date.now() + REFRESH_COOKIE_MAX_AGE * 1000 })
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

  // Account lockout (OWASP A07): 5 failed attempts locks the username for 15 min
  if (usernameLocked(username)) {
    return c.json({ error: 'Account temporarily locked due to repeated failed logins. Try again in 15 minutes.' }, 429)
  }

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
  if (!user || !user.isActive || !isValid) {
    recordFailedLogin(username)
    return c.json({ error: 'Invalid username or password' }, 401)
  }
  clearFailedLogins(username)

  const scope = await resolveBranchScope(user.id, user.branchId)
  const authUser = {
    id:          user.id,
    username:    user.username,
    displayName: user.displayName,
    role:        user.role as NonNullable<AppContext['user']>['role'],
    ...scope,
  }
  getDb().update(users).set({ lastLoginAt: new Date().toISOString() }).where(eq(users.id, user.id)).catch(() => void 0)
  return c.json(await issueWebSession(c, authUser))
})

app.post('/auth/refresh', async (c) => {
  const token = getCookie(c, REFRESH_COOKIE)
  const payload = token ? await verifyRefreshToken(token) : null
  if (!payload || refreshTokenIds.get(payload.tokenId)?.userId !== payload.userId) {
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
      secretCipher,
      // Origin data for audit logs (finding C-4)
      requestIp: c.req.header('x-forwarded-for')?.split(',')[0]?.trim() ?? c.req.header('x-real-ip') ?? '',
      userAgent: (c.req.header('user-agent') ?? '').slice(0, 300),
    }),
    onError: ({ path, error }) => {
      if (error.code === 'INTERNAL_SERVER_ERROR') {
        console.error(`[tRPC] Error on ${path}:`, error)
      }
    },
  })
})

// ── Serve renderer SPA ───────────────────────────────────────────────────────
// Cache policy: hashed /assets/* are immutable; sw.js must revalidate on every
// fetch so PWA updates roll out promptly; index.html is never cached.
app.use('/*', async (c, next) => {
  await next()
  const path = new URL(c.req.url).pathname
  if (path.startsWith('/assets/')) {
    c.header('Cache-Control', 'public, max-age=31536000, immutable')
  } else if (path === '/sw.js' || path === '/' || path === '/index.html' || path === '/manifest.webmanifest') {
    c.header('Cache-Control', 'no-cache')
  }
})
app.use('/*', serveStatic({ root: './public' }))

// SPA fallback — client-side routes (e.g. /sales, /reports) load the app shell
const spaIndexPath = join(process.cwd(), 'public', 'index.html')
app.get('/*', (c) => {
  if (!existsSync(spaIndexPath)) {
    return c.html(
      '<!doctype html><html><head><meta charset="utf-8"></head><body>' +
      '<p>Build the renderer first: <code>pnpm build</code></p></body></html>',
      503,
    )
  }
  c.header('Cache-Control', 'no-cache')
  return c.html(readFileSync(spaIndexPath, 'utf8'))
})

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
