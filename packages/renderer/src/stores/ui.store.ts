import { create } from 'zustand'
import { persist } from 'zustand/middleware'

interface Toast {
  id:      string
  type:    'success' | 'error' | 'info' | 'warning'
  title:   string
  message?: string
}

interface UIState {
  sidebarCollapsed:    boolean
  mobileNavOpen:       boolean
  theme:               'light' | 'dark' | 'system'
  toasts:              Toast[]
  commandPaletteOpen:  boolean

  toggleSidebar:      () => void
  setMobileNav:       (open: boolean) => void
  setTheme:           (theme: UIState['theme']) => void
  addToast:           (toast: Omit<Toast, 'id'>) => void
  dismissToast:       (id: string) => void
  setCommandPalette:  (open: boolean) => void
}

export const useUIStore = create<UIState>()(
  persist(
    (set) => ({
      sidebarCollapsed:   false,
      mobileNavOpen:      false,
      theme:              'light',
      toasts:             [],
      commandPaletteOpen: false,

      toggleSidebar: () => set((s) => ({ sidebarCollapsed: !s.sidebarCollapsed })),

      setMobileNav: (open) => set({ mobileNavOpen: open }),

      setTheme: (theme) => {
        set({ theme })
        const root = document.documentElement
        if (theme === 'dark' || (theme === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches)) {
          root.classList.add('dark')
        } else {
          root.classList.remove('dark')
        }
      },

      addToast: (toast) =>
        set((s) => ({
          toasts: [
            ...s.toasts,
            { ...toast, id: Math.random().toString(36).slice(2) },
          ].slice(-5), // max 5 toasts
        })),

      dismissToast: (id) =>
        set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),

      setCommandPalette: (open) => set({ commandPaletteOpen: open }),
    }),
    {
      name:       'tradebook-ui',
      partialize: (s) => ({ sidebarCollapsed: s.sidebarCollapsed, theme: s.theme }),
    },
  ),
)
