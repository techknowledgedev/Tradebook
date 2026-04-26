import { SignJWT, jwtVerify } from 'jose'
import type { AuthUser }     from '@tradebook/shared/trpc/context'

const secret = new TextEncoder().encode(
  process.env['JWT_SECRET'] ?? 'change-me-in-production-min-32-chars!',
)
const alg = 'HS256'

const ACCESS_TTL  = process.env['JWT_ACCESS_EXPIRY']  ?? '12h'
const REFRESH_TTL = process.env['JWT_REFRESH_EXPIRY'] ?? '30d'

export async function signAccessToken(user: AuthUser): Promise<string> {
  return new SignJWT({ sub: String(user.id), ...user })
    .setProtectedHeader({ alg })
    .setIssuedAt()
    .setExpirationTime(ACCESS_TTL)
    .sign(secret)
}

export async function signRefreshToken(userId: number): Promise<string> {
  return new SignJWT({ sub: String(userId), type: 'refresh' })
    .setProtectedHeader({ alg })
    .setIssuedAt()
    .setExpirationTime(REFRESH_TTL)
    .sign(secret)
}

export async function verifyAccessToken(token: string): Promise<AuthUser | null> {
  try {
    const { payload } = await jwtVerify(token, secret)
    if (typeof payload['id'] !== 'number') return null
    return {
      id:          payload['id'] as number,
      username:    payload['username'] as string,
      displayName: payload['displayName'] as string,
      role:        payload['role'] as AuthUser['role'],
      branchId:    (payload['branchId'] as number | null) ?? null,
    }
  } catch {
    return null
  }
}
