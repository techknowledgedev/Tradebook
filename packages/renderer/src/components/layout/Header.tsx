import { useNavigate, useLocation }   from 'react-router-dom'
import { useState, useRef, useEffect } from 'react'
import {
  LogOut, Moon, Sun, Monitor, Search, ChevronRight,
  Settings, Bell, LayoutDashboard, ShoppingCart,
  PackageSearch, Users, Truck, Warehouse, Package, BarChart3,
  CreditCard, RotateCcw, ClipboardList, Star, Wallet, BellRing,
} from 'lucide-react'
import { useAuthStore }  from '@/stores/auth.store'
import { useUIStore }    from '@/stores/ui.store'
import { trpc }          from '@/trpc'
import { webLogout }     from '@/auth/webAuth'

// Route → breadcrumb label map
const ROUTE_LABELS: Record<string, { label: string; icon?: React.ElementType }> = {
  '/':             { label: 'Dashboard',       icon: LayoutDashboard },
  '/pos':          { label: 'Point of Sale',   icon: Monitor },
  '/sales':        { label: 'Sales Invoices',  icon: ShoppingCart },
  '/quotations':   { label: 'Quotations',      icon: ClipboardList },
  '/recurring':    { label: 'Recurring Invoices', icon: RotateCcw },
  '/purchases':    { label: 'Purchases',       icon: PackageSearch },
  '/suppliers':    { label: 'Suppliers',       icon: Truck },
  '/products':     { label: 'Products',        icon: Package },
  '/customers':    { label: 'Customers',       icon: Users },
  '/inventory':    { label: 'Inventory',       icon: Warehouse },
  '/expenses':     { label: 'Expenses',        icon: CreditCard },
  '/reports':      { label: 'Reports',         icon: BarChart3 },
  '/premium':      { label: 'Premium Features',icon: Star },
  '/day-close':    { label: 'Day Close',       icon: Wallet },
  '/reminders':    { label: 'Payment Reminders', icon: BellRing },
  '/settings':     { label: 'Settings',        icon: Settings },
}

function getBreadcrumb(pathname: string) {
  // Try exact match first, then prefix match
  if (ROUTE_LABELS[pathname]) return ROUTE_LABELS[pathname]
  const base = '/' + pathname.split('/')[1]
  return ROUTE_LABELS[base] ?? { label: 'TradeBook' }
}

export default function Header() {
  const user      = useAuthStore((s) => s.user)
  const clearAuth = useAuthStore((s) => s.clearAuth)
  const { theme, setTheme, setCommandPalette } = useUIStore()
  const navigate  = useNavigate()
  const location  = useLocation()
  const [dropdownOpen, setDropdownOpen] = useState(false)
  const [webLogoutPending, setWebLogoutPending] = useState(false)
  const dropdownRef = useRef<HTMLDivElement>(null)

  const { data: bizSettings } = trpc.settings.get.useQuery()
  const bizName = bizSettings?.businessName?.trim() || 'TradeBook'
  const bizLogo = (bizSettings as { businessLogoBase64?: string } | undefined)?.businessLogoBase64

  const logoutMutation = trpc.auth.logout.useMutation({
    onSettled: () => {
      clearAuth()
      navigate('/login', { replace: true })
    },
  })

  const handleLogout = async () => {
    setDropdownOpen(false)
    if (window.__ELECTRON__) {
      logoutMutation.mutate()
      return
    }
    setWebLogoutPending(true)
    await webLogout()
    clearAuth()
    navigate('/login', { replace: true })
    setWebLogoutPending(false)
  }

  // Close dropdown on outside click
  useEffect(() => {
    function onClickOutside(e: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setDropdownOpen(false)
      }
    }
    if (dropdownOpen) document.addEventListener('mousedown', onClickOutside)
    return () => document.removeEventListener('mousedown', onClickOutside)
  }, [dropdownOpen])

  const nextTheme: Record<typeof theme, typeof theme> = {
    dark: 'light', light: 'system', system: 'dark',
  }
  const ThemeIcon = theme === 'dark' ? Moon : theme === 'light' ? Sun : Monitor
  const themeLabel = theme === 'dark' ? 'Light mode' : theme === 'light' ? 'System' : 'Dark mode'

  const crumb = getBreadcrumb(location.pathname)
  const CrumbIcon = crumb.icon

  return (
    <header
      className="h-14 flex items-center justify-between gap-3 px-3 sm:px-5 border-b flex-shrink-0 no-select"
      style={{ backgroundColor: 'var(--bg-sidebar)', borderColor: 'var(--border-color)' }}
    >
      {/* Left: business brand + breadcrumb */}
      <div className="flex items-center gap-2 min-w-0">
        {/* Business logo / app logo */}
        {bizLogo ? (
          <img src={bizLogo} alt={bizName} className="w-7 h-7 rounded-lg object-contain flex-shrink-0" />
        ) : (
          <div
            className="w-7 h-7 rounded-lg flex items-center justify-center flex-shrink-0 text-white text-xs font-bold"
            style={{ background: 'linear-gradient(135deg, var(--accent), #8b5cf6)' }}
          >
            {bizName.charAt(0).toUpperCase()}
          </div>
        )}
        <span className="hidden min-[520px]:inline text-[13px] font-semibold truncate max-w-[160px]" style={{ color: 'var(--text-primary)' }}>
          {bizName}
        </span>

        {/* Breadcrumb divider */}
        <ChevronRight className="hidden min-[520px]:block" size={14} style={{ color: 'var(--border-color)', flexShrink: 0 }} />

        {/* Current page */}
        <div className="flex items-center gap-1.5 min-w-0">
          {CrumbIcon && <CrumbIcon size={14} style={{ color: 'var(--accent)', flexShrink: 0 }} />}
          <span className="text-[13px] font-medium truncate" style={{ color: 'var(--text-secondary)' }}>
            {crumb.label}
          </span>
        </div>
      </div>

      {/* Right: actions */}
      <div className="flex items-center gap-1">
        {/* Search / command palette */}
        <button
          onClick={() => setCommandPalette(true)}
          title="Search (Ctrl+K)"
          className="flex items-center gap-2 px-2.5 sm:px-3 py-1.5 rounded-lg text-[12px] transition-all duration-150 border"
          style={{ color: 'var(--text-muted)', backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-color)' }}
          onMouseEnter={(e) => { e.currentTarget.style.color = 'var(--text-primary)' }}
          onMouseLeave={(e) => { e.currentTarget.style.color = 'var(--text-muted)' }}
        >
          <Search size={13} />
          <span className="hidden sm:inline">Search…</span>
          <span
            className="hidden sm:inline text-[10px] px-1 py-0.5 rounded"
            style={{ backgroundColor: 'var(--border-color)', color: 'var(--text-muted)' }}
          >
            Ctrl+K
          </span>
        </button>

        {/* Notification bell (placeholder) */}
        <button
          title="Notifications"
          className="p-2 rounded-lg transition-all duration-150"
          style={{ color: 'var(--text-muted)' }}
          onMouseEnter={(e) => {
            e.currentTarget.style.backgroundColor = 'var(--nav-hover-bg)'
            e.currentTarget.style.color = 'var(--text-primary)'
          }}
          onMouseLeave={(e) => {
            e.currentTarget.style.backgroundColor = ''
            e.currentTarget.style.color = 'var(--text-muted)'
          }}
        >
          <Bell size={15} />
        </button>

        {/* Branch switcher — multi-branch managers & unrestricted admins/owners */}
        {user && <BranchSwitcher />}

        {/* Avatar + dropdown */}
        {user && (
          <div className="relative" ref={dropdownRef}>
            <button
              onClick={() => setDropdownOpen(prev => !prev)}
              className="flex items-center gap-2 pl-2 pr-3 py-1.5 rounded-lg transition-all duration-150"
              style={{ color: 'var(--text-secondary)' }}
              onMouseEnter={(e) => { e.currentTarget.style.backgroundColor = 'var(--nav-hover-bg)' }}
              onMouseLeave={(e) => { e.currentTarget.style.backgroundColor = '' }}
            >
              <div
                className="w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold text-white uppercase"
                style={{ background: 'linear-gradient(135deg, var(--accent), #8b5cf6)' }}
              >
                {user.displayName.charAt(0)}
              </div>
              <span className="text-[13px] font-medium hidden sm:block max-w-[100px] truncate">
                {user.displayName}
              </span>
            </button>

            {/* Dropdown menu */}
            {dropdownOpen && (
              <div
                className="absolute right-0 top-full mt-1.5 w-56 rounded-xl border py-1.5 z-50 animate-fade-in"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  borderColor: 'var(--border-color)',
                  boxShadow: 'var(--shadow-md)',
                }}
              >
                {/* User info */}
                <div
                  className="px-3.5 py-2.5 border-b mb-1"
                  style={{ borderColor: 'var(--border-subtle)' }}
                >
                  <p className="text-[13px] font-semibold truncate" style={{ color: 'var(--text-primary)' }}>
                    {user.displayName}
                  </p>
                  <p className="text-[11px] capitalize mt-0.5" style={{ color: 'var(--text-muted)' }}>
                    {user.role}
                  </p>
                </div>

                {/* Theme toggle */}
                <button
                  onClick={() => { setTheme(nextTheme[theme]); setDropdownOpen(false) }}
                  className="w-full flex items-center gap-2.5 px-3.5 py-2 text-[13px] transition-all duration-100"
                  style={{ color: 'var(--text-secondary)' }}
                  onMouseEnter={(e) => { e.currentTarget.style.backgroundColor = 'var(--nav-hover-bg)' }}
                  onMouseLeave={(e) => { e.currentTarget.style.backgroundColor = '' }}
                >
                  <ThemeIcon size={14} style={{ color: 'var(--accent)' }} />
                  <span>{themeLabel}</span>
                  <span
                    className="ml-auto text-[11px] px-1.5 py-0.5 rounded capitalize"
                    style={{ backgroundColor: 'var(--bg-elevated)', color: 'var(--text-muted)' }}
                  >
                    {theme}
                  </span>
                </button>

                {/* Settings */}
                <button
                  onClick={() => { navigate('/settings'); setDropdownOpen(false) }}
                  className="w-full flex items-center gap-2.5 px-3.5 py-2 text-[13px] transition-all duration-100"
                  style={{ color: 'var(--text-secondary)' }}
                  onMouseEnter={(e) => { e.currentTarget.style.backgroundColor = 'var(--nav-hover-bg)' }}
                  onMouseLeave={(e) => { e.currentTarget.style.backgroundColor = '' }}
                >
                  <Settings size={14} style={{ color: 'var(--text-muted)' }} />
                  <span>Settings</span>
                </button>

                {/* Divider */}
                <div className="my-1 border-t" style={{ borderColor: 'var(--border-subtle)' }} />

                {/* Logout */}
                <button
                  onClick={handleLogout}
                  disabled={logoutMutation.isPending || webLogoutPending}
                  className="w-full flex items-center gap-2.5 px-3.5 py-2 text-[13px] transition-all duration-100"
                  style={{ color: '#f87171' }}
                  onMouseEnter={(e) => { e.currentTarget.style.backgroundColor = 'rgba(239,68,68,0.08)' }}
                  onMouseLeave={(e) => { e.currentTarget.style.backgroundColor = '' }}
                >
                  <LogOut size={14} />
                  <span>Sign out</span>
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </header>
  )
}



/**
 * Active-branch switcher.
 * Shown for users with a multi-branch set (switch within the set) and for
 * unrestricted owners/admins (focus any branch, or "All branches").
 * Switching re-issues the session token scoped to the chosen branch.
 */
function BranchSwitcher() {
  const user    = useAuthStore((s) => s.user)
  const setAuth = useAuthStore((s) => s.setAuth)
  const utils   = trpc.useUtils()
  const { data: branches = [] } = trpc.branches.list.useQuery(undefined, { staleTime: 60_000 })

  const switchMut = trpc.auth.switchBranch.useMutation({
    onSuccess: ({ user: nextUser, token }) => {
      setAuth(nextUser, token)
      void utils.invalidate()
    },
  })

  if (!user) return null
  const allowedIds    = user.branchIds ?? []
  const isSetUser     = allowedIds.length > 1
  const isUnrestricted = allowedIds.length === 0 && user.branchId === null && (user.role === 'owner' || user.role === 'admin')
  // Unrestricted users who focused a branch need the switcher to get back to "All"
  const isFocusable   = allowedIds.length === 0 && (user.role === 'owner' || user.role === 'admin')
  if (!isSetUser && !isUnrestricted && !(isFocusable && user.branchId !== null)) return null

  const options = isSetUser
    ? branches.filter((b) => allowedIds.includes(b.id) && b.isActive)
    : branches.filter((b) => b.isActive)

  return (
    <select
      value={user.branchId ?? ''}
      disabled={switchMut.isPending}
      onChange={(e) => {
        const value = e.target.value === '' ? null : Number(e.target.value)
        switchMut.mutate({ branchId: value })
      }}
      title="Active branch"
      className="text-xs rounded-lg px-2 py-1.5 border cursor-pointer"
      style={{ backgroundColor: 'var(--nav-hover-bg)', color: 'var(--text-secondary)', borderColor: 'var(--border-color, transparent)' }}
    >
      {!isSetUser && <option value="">All branches</option>}
      {options.map((b) => (
        <option key={b.id} value={b.id}>{b.name}</option>
      ))}
    </select>
  )
}
