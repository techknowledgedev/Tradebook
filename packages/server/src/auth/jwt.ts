import { SignJWT, jwtVerify } from 'jose'
import type { AuthUser }     from '@tradebook/shared/trpc/context'

// fail fast if JWT_SECRET is missing or too short — never fall back to a hardcoded value
const jwtSecretRaw = process.env['JWT_SECRET']
if (!jwtSecretRaw || jwtSecretRaw.length < 32) {
  throw new Error(
    '[FATAL] JWT_SECRET env var is missing or too short (minimum 32 characters). ' +
    'Set it in your .env file and restart the server.',
  )
}
const secret = new TextEncoder().encode(jwtSecretRaw)
const alg = 'HS256'

// access tokens now expire in 15 minutes (down from 12 hours) to reduce exposure window
const ACCESS_TTL  = process.env['JWT_ACCESS_EXPIRY']  ?? '15m'
const REFRESH_TTL = process.env['JWT_REFRESH_EXPIRY'] ?? '30d'

export async function signAccessToken(user: AuthUser): Promise<string> {
  return new SignJWT({ sub: String(user.id), ...user })
    .setProtectedHeader({ alg })
    .setIssuedAt()
    .setExpirationTime(ACCESS_TTL)
    .sign(secret)
}

export async function signRefreshToken(userId: number, tokenId: string): Promise<string> {
  return new SignJWT({ sub: String(userId), type: 'refresh', jti: tokenId })
    .setProtectedHeader({ alg })
    .setIssuedAt()
    .setExpirationTime(REFRESH_TTL)
    .sign(secret)
}

export async function verifyRefreshToken(token: string): Promise<{ userId: number; tokenId: string } | null> {
  try {
    const { payload } = await jwtVerify(token, secret)
    if (payload['type'] !== 'refresh') return null
    const userId = Number(payload.sub)
    const tokenId = typeof payload['jti'] === 'string' ? payload['jti'] : ''
    if (!Number.isInteger(userId) || userId <= 0 || !tokenId) return null
    return { userId, tokenId }
  } catch {
    return null
  }
}

export async function verifyAccessToken(token: string): Promise<AuthUser | null> {
  try {
    const { payload } = await jwtVerify(token, secret)
    if (typeof payload['id'] !== 'number') return null
    const branchIds = Array.isArray(payload['branchIds'])
      ? (payload['branchIds'] as unknown[]).filter((b): b is number => typeof b === 'number')
      : undefined
    return {
      id:          payload['id'] as number,
      username:    payload['username'] as string,
      displayName: payload['displayName'] as string,
      role:        payload['role'] as AuthUser['role'],
      branchId:    (payload['branchId'] as number | null) ?? null,
      ...(branchIds && branchIds.length ? { branchIds } : {}),
    }
  } catch {
    return null
  }
}
