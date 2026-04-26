import { randomUUID } from 'crypto'
import type { AuthUser } from '@tradebook/shared/trpc/context'

interface SessionEntry {
  user:      AuthUser
  createdAt: number
  expiresAt: number
}

const SESSION_TTL_MS = 12 * 60 * 60 * 1000 // 12 hours

class SessionStore {
  private readonly store = new Map<string, SessionEntry>()
  private cleanupInterval: NodeJS.Timeout

  constructor() {
    // Purge expired sessions every 30 minutes
    this.cleanupInterval = setInterval(() => this.cleanup(), 30 * 60 * 1000)
  }

  create(user: AuthUser): string {
    const token = randomUUID()
    this.store.set(token, {
      user,
      createdAt: Date.now(),
      expiresAt: Date.now() + SESSION_TTL_MS,
    })
    return token
  }

  get(token: string): SessionEntry | undefined {
    const entry = this.store.get(token)
    if (!entry) return undefined
    if (Date.now() > entry.expiresAt) {
      this.store.delete(token)
      return undefined
    }
    return entry
  }

  delete(token: string): void {
    this.store.delete(token)
  }

  private cleanup(): void {
    const now = Date.now()
    for (const [token, entry] of this.store.entries()) {
      if (now > entry.expiresAt) this.store.delete(token)
    }
  }

  shutdown(): void {
    clearInterval(this.cleanupInterval)
    this.store.clear()
  }
}

export const sessionStore = new SessionStore()
