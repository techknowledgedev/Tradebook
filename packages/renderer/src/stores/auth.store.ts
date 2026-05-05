import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { AuthUser } from '@tradebook/shared'

interface AuthState {
  user:  AuthUser | null
  token: string | null
  isAuthenticated: boolean

  setAuth:  (user: AuthUser, token: string) => void
  setToken: (token: string) => void
  clearAuth: () => void
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set) => ({
      user:            null,
      token:           null,
      isAuthenticated: false,

      setAuth: (user, token) =>
        set({ user, token, isAuthenticated: true }),

      setToken: (token) =>
        set((state) => ({ token, isAuthenticated: Boolean(token && state.user) })),

      clearAuth: () =>
        set({ user: null, token: null, isAuthenticated: false }),
    }),
    {
      name:    'tradebook-auth',
      version: 2,
      partialize: (state) => ({ user: state.user }),
      migrate: (persisted) => {
        const state = persisted as Partial<AuthState> | undefined
        return { user: state?.user ?? null, token: null, isAuthenticated: false }
      },
      onRehydrateStorage: () => (state) => {
        if (state) {
          state.token = null
          state.isAuthenticated = false
        }
      },
    },
  ),
)
