import { createHash } from 'crypto'
import os from 'os'

/**
 * Stable per-machine fingerprint — hash of hostname + first CPU model + platform.
 * Not cryptographically unique, but sufficient for soft seat enforcement.
 */
export function getMachineFingerprint(): string {
  const raw = [
    os.hostname(),
    os.cpus()[0]?.model ?? 'unknown',
    os.platform(),
  ].join('|')
  return createHash('sha256').update(raw).digest('hex').slice(0, 32)
}
