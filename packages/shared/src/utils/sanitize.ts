/**
 * Input sanitization helpers.
 * Use at all trust boundaries (IPC inputs, HTTP request bodies).
 * tRPC + Zod handle structural validation; these handle content safety.
 */

const DANGEROUS_PATTERNS = [
  /<script[\s\S]*?>[\s\S]*?<\/script>/gi,
  /javascript:/gi,
  /on\w+\s*=/gi,
  /data:text\/html/gi,
]

/** Strip HTML tags from a string */
export function stripHtml(input: string): string {
  return input.replace(/<[^>]*>/g, '')
}

/** Check if a string contains potential XSS payloads */
export function containsXss(input: string): boolean {
  return DANGEROUS_PATTERNS.some((re) => re.test(input))
}

/** Sanitize a plain text string — strip HTML and trim */
export function sanitizeText(input: string, maxLength?: number): string {
  const cleaned = stripHtml(input).trim()
  return maxLength ? cleaned.slice(0, maxLength) : cleaned
}

/** Sanitize an object's string fields recursively (shallow, for logging/audit) */
export function sanitizeForLog(obj: unknown, depth = 0): unknown {
  if (depth > 5) return '[nested]'
  if (typeof obj === 'string') return sanitizeText(obj, 500)
  if (Array.isArray(obj)) return obj.map((v) => sanitizeForLog(v, depth + 1))
  if (obj !== null && typeof obj === 'object') {
    return Object.fromEntries(
      Object.entries(obj as Record<string, unknown>).map(([k, v]) => {
        // Never log sensitive fields
        if (/password|hash|secret|token|key/i.test(k)) return [k, '[REDACTED]']
        return [k, sanitizeForLog(v, depth + 1)]
      }),
    )
  }
  return obj
}

/** Validate that a string is a safe relative file path (no traversal) */
export function isSafePath(input: string): boolean {
  return !input.includes('..') && !input.startsWith('/') && !/[<>:"|?*\x00-\x1f]/.test(input)
}
