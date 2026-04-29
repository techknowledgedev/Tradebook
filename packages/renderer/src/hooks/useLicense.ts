import { useLicenseStore } from '@/stores/license.store'

/**
 * Hook to access the current license state.
 * @example
 *   const { payload, status } = useLicense()
 *   if (hasFeature(payload, 'barcode')) { ... }
 */
export function useLicense() {
  const payload = useLicenseStore((s) => s.payload)
  const status  = useLicenseStore((s) => s.status)
  return { payload, status }
}

/**
 * Returns true if the given license payload includes the requested feature.
 * A payload with features: ['all'] unlocks every feature.
 */
export function hasFeature(payload: LicensePayload | null, featureId: string): boolean {
  if (!payload) return false
  return payload.features.includes('all') || payload.features.includes(featureId)
}
