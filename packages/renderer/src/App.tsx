import { useEffect, useRef, useState } from 'react'
import { HashRouter, BrowserRouter, Routes, Route, Navigate, useNavigate } from 'react-router-dom'
import { useAuthStore }    from './stores/auth.store'
import { useUIStore }      from './stores/ui.store'
import { useLicenseStore } from './stores/license.store'
import AppShell            from './components/layout/AppShell'
import Login               from './pages/auth/Login'
import Dashboard           from './pages/Dashboard'
import ErrorBoundary       from './components/ui/ErrorBoundary'
import KeyboardShortcuts   from './components/ui/KeyboardShortcuts'
import CommandPalette      from './components/ui/CommandPalette'

// ── Lazy-loaded pages ─────────────────────────────────────────────────────────
import { lazy, Suspense } from 'react'
const Products        = lazy(() => import('./pages/products/Products'))
const Customers       = lazy(() => import('./pages/customers/Customers'))
const CustomerLedger  = lazy(() => import('./pages/customers/CustomerLedger'))
const Suppliers       = lazy(() => import('./pages/suppliers/Suppliers'))
const SupplierLedger  = lazy(() => import('./pages/suppliers/SupplierLedger'))
const Sales           = lazy(() => import('./pages/sales/Sales'))
const SaleDetail      = lazy(() => import('./pages/sales/SaleDetail'))
const SaleReturn      = lazy(() => import('./pages/sales/SaleReturn'))
const Purchases       = lazy(() => import('./pages/purchases/Purchases'))
const PurchaseDetail  = lazy(() => import('./pages/purchases/PurchaseDetail'))
const Inventory       = lazy(() => import('./pages/inventory/Inventory'))
const InventoryDetail = lazy(() => import('./pages/inventory/InventoryDetail'))
const Reports         = lazy(() => import('./pages/reports/Reports'))
const Expenses        = lazy(() => import('./pages/expenses/Expenses'))
const Settings        = lazy(() => import('./pages/settings/Settings'))
const Users           = lazy(() => import('./pages/settings/Users'))
const Backup          = lazy(() => import('./pages/settings/Backup'))
const Branches        = lazy(() => import('./pages/settings/Branches'))
const AuditLog        = lazy(() => import('./pages/settings/AuditLog'))
const POS             = lazy(() => import('./pages/pos/POS'))
const Quotations      = lazy(() => import('./pages/quotations/Quotations'))
const QuotationDetail = lazy(() => import('./pages/quotations/QuotationDetail'))
const RecurringInvoices = lazy(() => import('./pages/sales/RecurringInvoices'))
const PremiumFeatures = lazy(() => import('./pages/premium/PremiumFeatures'))
const DayClose        = lazy(() => import('./pages/finance/DayClose'))
const Reminders       = lazy(() => import('./pages/finance/Reminders'))

const PageFallback = () => (
  <div className="flex items-center justify-center h-full text-slate-400">
    <div className="animate-spin-slow w-8 h-8 border-2 border-indigo-500 border-t-transparent rounded-full" />
  </div>
)

function PrivateRoute({ children }: { children: React.ReactNode }) {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated)
  return isAuthenticated ? <>{children}</> : <Navigate to="/login" replace />
}

// "G then <key>" navigation targets (advertised in the shortcuts overlay)
const GO_TARGETS: Record<string, string> = {
  d: '/', s: '/sales', p: '/purchases', i: '/inventory', c: '/customers', r: '/reports',
}

/** Global hotkeys: Ctrl+K palette, ? overlay, G-sequences, F2 → POS. Needs Router context. */
function GlobalShortcuts({ toggleShortcuts }: { toggleShortcuts: () => void }) {
  const navigate = useNavigate()
  const goArmedAt = useRef(0)

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement
      const tag = target.tagName
      const inInput = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable

      // Ctrl+K → command palette
      if ((e.ctrlKey || e.metaKey) && e.key === 'k') {
        e.preventDefault()
        const ui = useUIStore.getState()
        ui.setCommandPalette(!ui.commandPaletteOpen)
        return
      }
      // F2 → POS (works anywhere)
      if (e.key === 'F2') { e.preventDefault(); navigate('/pos'); return }

      if (inInput || e.ctrlKey || e.altKey || e.metaKey) return

      // ? → shortcuts overlay
      if (e.key === '?') { e.preventDefault(); toggleShortcuts(); return }

      // G then D/S/P/I/C/R → navigate
      const key = e.key.toLowerCase()
      if (key === 'g') { goArmedAt.current = Date.now(); return }
      if (goArmedAt.current && Date.now() - goArmedAt.current < 1500) {
        goArmedAt.current = 0
        const to = GO_TARGETS[key]
        if (to) { e.preventDefault(); navigate(to) }
      }
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [navigate, toggleShortcuts])

  return null
}

function AppRoutes() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route
        path="/"
        element={
          <PrivateRoute>
            <AppShell />
          </PrivateRoute>
        }
      >
        <Route index element={<Dashboard />} />
        <Route path="pos"          element={<ErrorBoundary><Suspense fallback={<PageFallback />}><POS /></Suspense></ErrorBoundary>} />
        <Route path="quotations"   element={<ErrorBoundary><Suspense fallback={<PageFallback />}><Quotations /></Suspense></ErrorBoundary>} />
        <Route path="quotations/:id" element={<ErrorBoundary><Suspense fallback={<PageFallback />}><QuotationDetail /></Suspense></ErrorBoundary>} />
        <Route path="sales"        element={<ErrorBoundary><Suspense fallback={<PageFallback />}><Sales /></Suspense></ErrorBoundary>} />
        <Route path="sales/:id"    element={<ErrorBoundary><Suspense fallback={<PageFallback />}><SaleDetail /></Suspense></ErrorBoundary>} />
        <Route path="sales/:id/return" element={<ErrorBoundary><Suspense fallback={<PageFallback />}><SaleReturn /></Suspense></ErrorBoundary>} />
        <Route path="recurring"    element={<ErrorBoundary><Suspense fallback={<PageFallback />}><RecurringInvoices /></Suspense></ErrorBoundary>} />
        <Route path="day-close"    element={<ErrorBoundary><Suspense fallback={<PageFallback />}><DayClose /></Suspense></ErrorBoundary>} />
        <Route path="reminders"    element={<ErrorBoundary><Suspense fallback={<PageFallback />}><Reminders /></Suspense></ErrorBoundary>} />
        <Route path="purchases"    element={<ErrorBoundary><Suspense fallback={<PageFallback />}><Purchases /></Suspense></ErrorBoundary>} />
        <Route path="purchases/:id" element={<ErrorBoundary><Suspense fallback={<PageFallback />}><PurchaseDetail /></Suspense></ErrorBoundary>} />
        <Route path="products/*"   element={<ErrorBoundary><Suspense fallback={<PageFallback />}><Products /></Suspense></ErrorBoundary>} />
        <Route path="customers"    element={<ErrorBoundary><Suspense fallback={<PageFallback />}><Customers /></Suspense></ErrorBoundary>} />
        <Route path="customers/:id/ledger" element={<ErrorBoundary><Suspense fallback={<PageFallback />}><CustomerLedger /></Suspense></ErrorBoundary>} />
        <Route path="suppliers"    element={<ErrorBoundary><Suspense fallback={<PageFallback />}><Suppliers /></Suspense></ErrorBoundary>} />
        <Route path="suppliers/:id/ledger" element={<ErrorBoundary><Suspense fallback={<PageFallback />}><SupplierLedger /></Suspense></ErrorBoundary>} />
        <Route path="inventory"          element={<ErrorBoundary><Suspense fallback={<PageFallback />}><Inventory /></Suspense></ErrorBoundary>} />
        <Route path="inventory/:productId" element={<ErrorBoundary><Suspense fallback={<PageFallback />}><InventoryDetail /></Suspense></ErrorBoundary>} />
        <Route path="reports/*"    element={<ErrorBoundary><Suspense fallback={<PageFallback />}><Reports /></Suspense></ErrorBoundary>} />
        <Route path="analytics"    element={<Navigate to="/reports" replace />} />
        <Route path="premium"      element={<ErrorBoundary><Suspense fallback={<PageFallback />}><PremiumFeatures /></Suspense></ErrorBoundary>} />
        <Route path="expenses/*"   element={<ErrorBoundary><Suspense fallback={<PageFallback />}><Expenses /></Suspense></ErrorBoundary>} />
        <Route path="settings"     element={<ErrorBoundary><Suspense fallback={<PageFallback />}><Settings /></Suspense></ErrorBoundary>} />
        <Route path="settings/users"      element={<ErrorBoundary><Suspense fallback={<PageFallback />}><Users /></Suspense></ErrorBoundary>} />
        <Route path="settings/backup"     element={<ErrorBoundary><Suspense fallback={<PageFallback />}><Backup /></Suspense></ErrorBoundary>} />
        <Route path="settings/branches"   element={<ErrorBoundary><Suspense fallback={<PageFallback />}><Branches /></Suspense></ErrorBoundary>} />
        <Route path="settings/audit-log"  element={<ErrorBoundary><Suspense fallback={<PageFallback />}><AuditLog /></Suspense></ErrorBoundary>} />
        <Route path="*"            element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  )
}

// Electron uses HashRouter (file:// URL); web uses BrowserRouter
// Future flags silence React Router v6 → v7 migration warnings
const routerFuture = { v7_startTransition: true, v7_relativeSplatPath: true } as const
const Router = window.__ELECTRON__
  ? (props: { children: React.ReactNode }) => <HashRouter future={routerFuture}>{props.children}</HashRouter>
  : (props: { children: React.ReactNode }) => <BrowserRouter future={routerFuture}>{props.children}</BrowserRouter>

export default function App() {
  const { theme, setTheme } = useUIStore()
  const [showShortcuts, setShowShortcuts] = useState(false)
  const showPalette       = useUIStore((s) => s.commandPaletteOpen)
  const setCommandPalette = useUIStore((s) => s.setCommandPalette)

  // Load license status from main process on startup
  const addToast    = useUIStore((s) => s.addToast)
  const setLicense  = useLicenseStore((s) => s.setLicense)
  const clearLicense = useLicenseStore((s) => s.clearLicense)
  useEffect(() => {
    if (!window.__ELECTRON__ || !window.api?.getLicenseStatus) return
    window.api.getLicenseStatus().then((payload) => {
      if (payload) setLicense(payload)
      else clearLicense()
    }).catch(() => clearLicense())
  }, [])

  // Listen for server-pushed license events (revocation, grace expiry, verification)
  useEffect(() => {
    if (!window.__ELECTRON__ || !window.api) return

    const unsubRevoked = window.api.onLicenseRevoked?.(() => {
      clearLicense()
      addToast({ type: 'error', title: 'License revoked', message: 'Your license key has been revoked. Premium features are now disabled.' })
    })

    const unsubGrace = window.api.onLicenseGraceExpired?.(() => {
      clearLicense()
      addToast({ type: 'error', title: 'Grace period expired', message: 'License was not verified within 30 days. Premium features are now disabled.' })
    })

    const unsubVerified = window.api.onLicenseVerified?.(() => {
      // Reload to get updated payload (gracePeriod: false)
      window.api!.getLicenseStatus().then((payload) => {
        if (payload) setLicense(payload)
      }).catch(() => {})
      addToast({ type: 'success', title: 'License verified', message: 'Your license has been verified by the server.' })
    })

    return () => {
      unsubRevoked?.()
      unsubGrace?.()
      unsubVerified?.()
    }
  }, [])

  useEffect(() => {
    setTheme(theme) // apply theme class to <html>
  }, [theme, setTheme])

  return (
    <Router>
      <AppRoutes />
      <GlobalShortcuts   toggleShortcuts={() => setShowShortcuts((p) => !p)} />
      <KeyboardShortcuts open={showShortcuts} onClose={() => setShowShortcuts(false)} />
      <CommandPalette    open={showPalette}   onClose={() => setCommandPalette(false)} />
    </Router>
  )
}
