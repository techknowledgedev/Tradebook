import { z } from 'zod'
import { eq } from 'drizzle-orm'
import { router, protectedProcedure, adminProcedure } from '../init'
import { settings } from '../../schema/tables'
import { updateSettingsSchema } from '../../schema/validators'
import type { SecretCipher } from '../context'

// ── Secrets-at-rest encryption ────────────────────────────────────────────────
// Third-party API secrets are wrapped with the platform cipher (when available)
// before hitting the DB, prefixed so plaintext legacy values keep working.
const SECRET_FIELDS = ['smsApiKey', 'whatsappAccessToken'] as const
const ENC_PREFIX = 'enc:v1:'

function encryptSecretFields<T extends Record<string, unknown>>(data: T, cipher?: SecretCipher): T {
  if (!cipher) return data
  const out: Record<string, unknown> = { ...data }
  for (const field of SECRET_FIELDS) {
    const value = out[field]
    if (typeof value === 'string' && value !== '' && !value.startsWith(ENC_PREFIX)) {
      out[field] = ENC_PREFIX + cipher.encrypt(value)
    }
  }
  return out as T
}

function decryptSecretFields<T extends Record<string, unknown> | undefined>(row: T, cipher?: SecretCipher): T {
  if (!row) return row
  const out: Record<string, unknown> = { ...row }
  for (const field of SECRET_FIELDS) {
    const value = out[field]
    if (typeof value === 'string' && value.startsWith(ENC_PREFIX)) {
      if (cipher) {
        try { out[field] = cipher.decrypt(value.slice(ENC_PREFIX.length)) }
        catch { out[field] = '' }  // key changed / different machine — treat as unset
      } else {
        out[field] = ''  // never leak ciphertext to the client
      }
    }
  }
  return out as T
}

/** Convert a Uint8Array blob to a base64 data URL, or null */
function blobToBase64(blob: unknown): string | null {
  if (!blob) return null
  try {
    const bytes = blob instanceof Uint8Array ? blob : new Uint8Array(blob as ArrayBuffer)
    // Detect mime type from magic bytes (PNG / JPEG / GIF / WebP)
    let mime = 'image/png'
    if (bytes[0] === 0xff && bytes[1] === 0xd8) mime = 'image/jpeg'
    else if (bytes[0] === 0x47 && bytes[1] === 0x49) mime = 'image/gif'
    else if (bytes[0] === 0x52 && bytes[1] === 0x49) mime = 'image/webp'
    let binary = ''
    for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]!)
    return `data:${mime};base64,${btoa(binary)}`
  } catch {
    return null
  }
}

export const settingsRouter = router({
  get: protectedProcedure.query(async ({ ctx }) => {
    const [row] = await ctx.db.select().from(settings).where(eq(settings.id, 1)).limit(1)
    if (!row) return null
    // Convert blob logo to base64 data URL for the renderer
    const base = {
      ...decryptSecretFields(row, ctx.secretCipher),
      businessLogo:       undefined,                             // strip raw blob
      businessLogoBase64: blobToBase64(row.businessLogo),       // add base64 string
    }
    // scrub sensitive financial/API fields from non-admin roles
    if (ctx.user.role === 'cashier' || ctx.user.role === 'viewer') {
      return {
        ...base,
        smsApiKey:            undefined,
        whatsappAccessToken:  undefined,
        bankAccountNumber:    undefined,
        bankIfscCode:         undefined,
      }
    }
    return base
  }),

  update: adminProcedure
    .input(updateSettingsSchema)
    .mutation(async ({ ctx, input }) => {
      const { businessLogoBase64, ...rest } = input

      // Convert base64 data URL back to Uint8Array for blob storage
      const logoUpdate: { businessLogo?: Uint8Array | null } = {}
      if (businessLogoBase64 !== undefined) {
        if (businessLogoBase64 === '') {
          logoUpdate.businessLogo = null
        } else {
          // Strip data URL prefix  e.g.  "data:image/png;base64,..."
          const b64 = businessLogoBase64.replace(/^data:[^;]+;base64,/, '')
          const binary = atob(b64)
          const bytes = new Uint8Array(binary.length)
          for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
          logoUpdate.businessLogo = bytes
        }
      }

      await ctx.db
        .update(settings)
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        .set({ ...encryptSecretFields(rest, ctx.secretCipher), ...logoUpdate, updatedAt: new Date().toISOString() } as any)
        .where(eq(settings.id, 1))

      const [updated] = await ctx.db.select().from(settings).where(eq(settings.id, 1)).limit(1)
      return {
        ...decryptSecretFields(updated, ctx.secretCipher),
        businessLogo:       undefined,
        businessLogoBase64: blobToBase64(updated?.businessLogo),
      }
    }),
})

