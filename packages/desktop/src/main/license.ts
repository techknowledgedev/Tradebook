import { importSPKI, jwtVerify } from 'jose'

// RSA-2048 public key — safe to include in source / binary.
// The corresponding private key is kept offline and used only on the activation server.
const PUBLIC_KEY_PEM = `-----BEGIN PUBLIC KEY-----
MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAwq5E0olLLLekC5d/U6Pl
Mx9W6ldHLIu23Zl6BbOe+B7boPdLmcnn1xcQWULVeI+y/e60AMfA4BfsKgAtbcrX
j8HFFfo/n0MctSj4NPxlBHz+lvuIGNr4xmkFrvoN4AdwUef/AbLmLmRTPpr55saC
DbSWPNvbG9U+HcdkxeyBSqueB3+5YG0FoC61nVM7xsPXRSkJZI1l2NDxVpSd+HwT
gWrId3G8XJRa94zEaB/j+EFQIUw2qlr/yIKQ8W4hUu7bbJbjiwVWpg9hg+KCOZBN
p2AmJ+uw+SeY1T2qvNfcocSyGf3ClxOE/MZKf8Z/zB5JWEouPMuO08rdc9HIv2Dp
8wIDAQAB
-----END PUBLIC KEY-----`

export interface LicensePayload {
  customerId: string
  email:      string
  features:   string[]   // e.g. ['barcode', 'analytics'] or ['all']
  seats:      number
  expiresAt:  string | null   // ISO date string or null = lifetime
  machineId:  string | null
  issuedAt:   string
  iss:        string
}

let _cachedKey: Awaited<ReturnType<typeof importSPKI>> | null = null

async function getPublicKey() {
  if (!_cachedKey) {
    _cachedKey = await importSPKI(PUBLIC_KEY_PEM, 'RS256')
  }
  return _cachedKey
}

/**
 * Verifies an RSA-signed JWT license key.
 * Returns the decoded payload if the key is valid and not expired, otherwise null.
 */
export async function verifyLicenseKey(key: string): Promise<LicensePayload | null> {
  try {
    const publicKey = await getPublicKey()
    const { payload } = await jwtVerify(key.trim(), publicKey, {
      issuer: 'tradebook-licenses',
      algorithms: ['RS256'],
    })

    // Validate required fields
    if (
      typeof payload['customerId'] !== 'string' ||
      typeof payload['email']      !== 'string' ||
      !Array.isArray(payload['features'])        ||
      typeof payload['seats']      !== 'number'
    ) {
      return null
    }

    // Check manual expiresAt (separate from JWT exp — for human-readable display)
    const expiresAt = (payload['expiresAt'] as string | null) ?? null
    if (expiresAt && new Date(expiresAt) < new Date()) {
      return null
    }

    return {
      customerId: payload['customerId'] as string,
      email:      payload['email']      as string,
      features:   payload['features']   as string[],
      seats:      payload['seats']      as number,
      expiresAt,
      machineId:  (payload['machineId'] as string | null) ?? null,
      issuedAt:   typeof payload['issuedAt'] === 'string' ? payload['issuedAt'] : new Date().toISOString(),
      iss:        typeof payload.iss === 'string' ? payload.iss : 'tradebook-licenses',
    }
  } catch {
    return null
  }
}
