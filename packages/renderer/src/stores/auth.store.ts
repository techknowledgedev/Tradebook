import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { AuthUser } from '@tradebook/shared'

interface AuthState {
  user:  AuthUser | null
  token: string | null
  isAuthenticated: boolean

  setAuth:  (user: AuthUser, token: string) => void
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

      clearAuth: () =>
        set({ user: null, token: null, isAuthenticated: false }),
    }),
    {
      name:    'tradebook-auth',
      // Only persist the token; derive isAuthenticated on rehydration
      partialize: (state) => ({ token: state.token, user: state.user }),
      onRehydrateStorage: () => (state) => {
        if (state) state.isAuthenticated = Boolean(state.token && state.user)
      },
    },
  ),
)
