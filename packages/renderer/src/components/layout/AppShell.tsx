import { Outlet, useNavigate, useLocation } from 'react-router-dom'
import { useEffect }          from 'react'
import Sidebar                from './Sidebar'
import Header                 from './Header'
import { useUIStore }         from '@/stores/ui.store'
import Toast                  from '@/components/ui/Toast'

export default function AppShell() {
  const sidebarCollapsed = useUIStore((s) => s.sidebarCollapsed)
  const toasts           = useUIStore((s) => s.toasts)
  const navigate         = useNavigate()

  // Handle Electron menu navigation events
  useEffect(() => {
    if (!window.__ELECTRON__ || !window.api) return
    return window.api.onMenuNavigate((path) => navigate(path))
  }, [navigate])

  return (
    <div className="flex h-screen overflow-hidden" style={{ backgroundColor: 'var(--bg-app)' }}>
      <Sidebar />

      <div
        className={`flex flex-col flex-1 min-w-0 transition-all duration-200 ml-0 ${
          sidebarCollapsed ? 'lg:ml-[var(--sidebar-collapsed)]' : 'lg:ml-[var(--sidebar-width)]'
        }`}
      >
        <Header />

        <main className="flex-1 overflow-y-auto p-4 sm:p-6">
          <Outlet />
        </main>
      </div>

      {/* Toast notifications */}
      <div className="fixed bottom-4 right-4 z-50 flex flex-col gap-2 max-w-sm w-full pointer-events-none">
        {toasts.map((t) => (
          <Toast key={t.id} {...t} />
        ))}
      </div>
    </div>
  )
}
