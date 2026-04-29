import { create } from 'zustand'

// LicensePayload mirrors the global type in env.d.ts (no import needed — it's a global interface)
interface LicenseState {
  payload:  LicensePayload | null
  status:   'loading' | 'active' | 'inactive'
  setLicense:  (payload: LicensePayload) => void
  clearLicense: () => void
  setLoading:  () => void
}

/**
 * Zustand store for the current license state.
 * Not persisted — always loaded fresh from the main process on app startup
 * to prevent stale/revoked keys from being used.
 */
export const useLicenseStore = create<LicenseState>()((set) => ({
  payload:  null,
  status:   'loading',

  setLicense:   (payload) => set({ payload, status: 'active' }),
  clearLicense: ()        => set({ payload: null, status: 'inactive' }),
  setLoading:   ()        => set({ status: 'loading' }),
}))
