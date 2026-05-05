import type { AuthUser } from '@tradebook/shared'

type AuthResponse = {
  user: AuthUser
  token: string
}

async function authRequest(path: string, init?: RequestInit): Promise<AuthResponse> {
  const res = await fetch(path, {
    ...init,
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      ...init?.headers,
    },
  })
  if (!res.ok) {
    const body = await res.json().catch(() => ({})) as { error?: string }
    throw new Error(body.error ?? 'Authentication failed')
  }
  return await res.json() as AuthResponse
}

export function webLogin(username: string, password: string): Promise<AuthResponse> {
  return authRequest('/auth/login', {
    method: 'POST',
    body: JSON.stringify({ username, password }),
  })
}

export function refreshWebSession(): Promise<AuthResponse> {
  return authRequest('/auth/refresh', { method: 'POST' })
}

export async function webLogout(): Promise<void> {
  await fetch('/auth/logout', {
    method: 'POST',
    credentials: 'include',
  }).catch(() => void 0)
}
