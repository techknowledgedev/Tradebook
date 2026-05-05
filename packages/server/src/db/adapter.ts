import { createClient }     from '@libsql/client'
import { drizzle }          from 'drizzle-orm/libsql'
import { migrate }          from 'drizzle-orm/libsql/migrator'
import { resolve, join }    from 'path'
import { fileURLToPath }    from 'url'
import bcrypt               from 'bcryptjs'
const { hash } = bcrypt
import * as schema          from '@tradebook/shared/schema/tables'
import { users, settings, branches } from '@tradebook/shared/schema/tables'

const __dirname = fileURLToPath(new URL('.', import.meta.url))

let _db: ReturnType<typeof drizzle<typeof schema>> | null = null

export function getDb(): ReturnType<typeof drizzle<typeof schema>> {
  if (!_db) throw new Error('Database not initialised')
  return _db
}

export async function initDb(): Promise<void> {
  const url = process.env['DATABASE_URL'] ?? `file:${join(process.cwd(), 'data', 'tradebook.db')}`

  const client = createClient({ url })
  _db = drizzle(client, { schema })

  const migrationsFolder = resolve(process.cwd(), 'migrations')
  await migrate(_db, { migrationsFolder }).catch((err) =>
    console.warn('[DB] Migrations failed:', err),
  )

  await seedDefaults(_db)
  console.log(`[DB] Ready - ${redactDatabaseUrl(url)}`)
}

function redactDatabaseUrl(url: string): string {
  if (url.startsWith('file:')) return 'file:[redacted]'
  try {
    const parsed = new URL(url)
    if (parsed.username) parsed.username = '[redacted]'
    if (parsed.password) parsed.password = '[redacted]'
    if (parsed.pathname) parsed.pathname = '/[redacted]'
    parsed.search = ''
    return parsed.toString()
  } catch {
    return '[redacted]'
  }
}

async function seedDefaults(db: ReturnType<typeof drizzle<typeof schema>>): Promise<void> {
  const [branch] = await db.select({ id: branches.id }).from(branches).limit(1)
  if (!branch) {
    await db.insert(branches).values({ name: 'Main Branch', isDefault: true })
  }
  const [existing] = await db.select({ id: users.id }).from(users).limit(1)
  if (!existing) {
    const adminPassword = process.env['ADMIN_PASSWORD'] ?? 'admin123'
    const passwordHash  = await hash(adminPassword, 12)
    await db.insert(users).values({
      username: process.env['ADMIN_USERNAME'] ?? 'admin',
      passwordHash,
      displayName: 'Administrator',
      role: 'owner',
      isActive: true,
    })
  }
  const [existingSettings] = await db.select({ id: settings.id }).from(settings).limit(1)
  if (!existingSettings) {
    await db.insert(settings).values({ id: 1, businessName: 'My Business', currencyCode: 'PKR', currencySymbol: 'Rs.' })
  }
}
