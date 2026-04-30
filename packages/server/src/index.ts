import { serve }                from '@hono/node-server'
import { Hono }                from 'hono'
import { cors }                from 'hono/cors'
import { serveStatic }         from '@hono/node-server/serve-static'
import { fetchRequestHandler } from '@trpc/server/adapters/fetch'
import { appRouter }           from '@tradebook/shared/trpc/router'
import { initDb, getDb }       from './db/adapter'
import { verifyAccessToken }   from './auth/jwt'
import { signAccessToken }     from './auth/jwt'
import type { AppContext }     from '@tradebook/shared/trpc/context'

const app = new Hono()

// ── CORS ────────────────────────────────────────────────────────────────────
// LOW-3: warn in production if CORS_ORIGIN is not explicitly configured
if (process.env['NODE_ENV'] === 'production' && !process.env['CORS_ORIGIN']) {
  console.warn('[server] WARNING: CORS_ORIGIN env var is not set. Falling back to http://localhost:5173 which is insecure in production.')
}
app.use(
  '/trpc/*',
  cors({
    origin:      process.env['CORS_ORIGIN'] ?? 'http://localhost:5173',
    allowHeaders: ['Content-Type', 'Authorization'],
    credentials: true,
  }),
)

// ── Rate limiter for login (HIGH-3) ─────────────────────────────────────────
// In-memory Map: key = IP, value = { count, resetAt }
const loginAttempts = new Map<string, { count: number; resetAt: number }>()
const LOGIN_MAX_ATTEMPTS = 10
const LOGIN_WINDOW_MS    = 15 * 60 * 1000 // 15 minutes

app.use('/trpc/auth.login', async (c, next) => {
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
})

// ── Health check ─────────────────────────────────────────────────────────────
app.get('/health', (c) => c.json({ status: 'ok', ts: Date.now() }))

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
