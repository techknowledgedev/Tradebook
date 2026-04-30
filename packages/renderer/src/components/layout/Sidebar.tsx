import { NavLink }    from 'react-router-dom'
import {
  LayoutDashboard, ShoppingCart, PackageSearch,
  Users, Truck, Warehouse, Package, BarChart3,
  Settings, ChevronLeft, ChevronRight, CreditCard, Monitor, ClipboardList,
  TrendingUp, RotateCcw,
} from 'lucide-react'
import { useUIStore }  from '@/stores/ui.store'
import { useAuthStore } from '@/stores/auth.store'
import AppLogo from '@/components/ui/AppLogo'

const navItems = [
  { to: '/',           icon: LayoutDashboard, label: 'Dashboard',  end: true },
  { to: '/pos',        icon: Monitor,         label: 'POS' },
  { to: '/sales',       icon: ShoppingCart,   label: 'Sales' },
  { to: '/recurring',   icon: RotateCcw,      label: 'Recurring' },
  { to: '/quotations',  icon: ClipboardList,  label: 'Quotations' },
  { to: '/purchases',   icon: PackageSearch,  label: 'Purchases' },
  { to: '/products',   icon: Package,         label: 'Products' },
  { to: '/customers',  icon: Users,           label: 'Customers' },
  { to: '/suppliers',  icon: Truck,           label: 'Suppliers' },
  { to: '/inventory',  icon: Warehouse,       label: 'Inventory' },
  { to: '/expenses',   icon: CreditCard,      label: 'Expenses' },
  { to: '/reports',    icon: BarChart3,       label: 'Reports' },
  { to: '/analytics',  icon: TrendingUp,      label: 'Analytics' },
]

export default function Sidebar() {
  const { sidebarCollapsed, toggleSidebar } = useUIStore()
  const user = useAuthStore((s) => s.user)

  return (
    <aside
      className={`
        fixed left-0 top-0 h-screen z-40 flex flex-col
        border-r transition-all duration-200 no-select
        ${sidebarCollapsed ? 'w-16' : 'w-60'}
      `}
      style={{ backgroundColor: 'var(--bg-sidebar)', borderColor: 'var(--border-color)' }}
    >
      {/* Logo */}
      <div
        className={`flex items-center gap-3 px-4 h-14 border-b ${sidebarCollapsed ? 'justify-center' : ''}`}
        style={{ borderColor: 'var(--border-color)' }}
      >
        <div className="flex-shrink-0">
          <AppLogo size={32} />
        </div>
        {!sidebarCollapsed && (
          <span className="font-bold text-white tracking-tight text-sm">TradeBook</span>
        )}
      </div>

      {/* Nav */}
      <nav className="flex-1 py-3 overflow-y-auto">
        {navItems.map(({ to, icon: Icon, label, end }) => (
          <NavLink
            key={to}
            to={to}
            end={end}
            title={sidebarCollapsed ? label : undefined}
            className={({ isActive }) =>
              [
                'block px-4 py-2.5 mx-2 rounded-lg my-0.5 text-sm font-medium transition-colors',
                isActive
                  ? 'bg-indigo-600/20 text-indigo-400 border border-indigo-600/30'
                  : 'text-slate-400 hover:bg-slate-800 hover:text-slate-200 border border-transparent',
              ].join(' ')
            }
          >
            <span
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: sidebarCollapsed ? undefined : '0.75rem',
                justifyContent: sidebarCollapsed ? 'center' : undefined,
              }}
            >
              <Icon size={18} style={{ flexShrink: 0 }} />
              {!sidebarCollapsed && <span>{label}</span>}
            </span>
          </NavLink>
        ))}
      </nav>

      {/* Settings + Collapse */}
      <div className="border-t py-3 px-2" style={{ borderColor: 'var(--border-color)' }}>
        <NavLink
          to="/settings"
          title={sidebarCollapsed ? 'Settings' : undefined}
          className={({ isActive }) =>
            [
              'block px-4 py-2.5 rounded-lg text-sm font-medium transition-colors mb-1',
              isActive
                ? 'bg-indigo-600/20 text-indigo-400 border border-indigo-600/30'
                : 'text-slate-400 hover:bg-slate-800 hover:text-slate-200 border border-transparent',
            ].join(' ')
          }
        >
          <span style={{ display: 'flex', alignItems: 'center', gap: sidebarCollapsed ? undefined : '0.75rem', justifyContent: sidebarCollapsed ? 'center' : undefined }}>
            <Settings size={18} style={{ flexShrink: 0 }} />
            {!sidebarCollapsed && <span>Settings</span>}
          </span>
        </NavLink>

        <button
          onClick={toggleSidebar}
          title={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          className="block px-4 py-2.5 rounded-lg w-full text-slate-500 hover:text-slate-300 hover:bg-slate-800 transition-colors"
        >
          <span style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', justifyContent: sidebarCollapsed ? 'center' : undefined }}>
            {sidebarCollapsed
              ? <ChevronRight size={18} />
              : <><ChevronLeft size={18} /><span className="text-sm">Collapse</span></>}
          </span>
        </button>
      </div>

      {/* User avatar */}
      {user && !sidebarCollapsed && (
        <div className="px-4 py-3 border-t flex items-center gap-3" style={{ borderColor: 'var(--border-color)' }}>
          <div className="w-8 h-8 rounded-full bg-indigo-700 flex items-center justify-center flex-shrink-0">
            <span className="text-xs font-semibold text-white uppercase">
              {user.displayName.charAt(0)}
            </span>
          </div>
          <div className="min-w-0">
            <p className="text-xs font-medium text-white truncate">{user.displayName}</p>
            <p className="text-xs text-slate-500 capitalize">{user.role}</p>
          </div>
        </div>
      )}
    </aside>
  )
}
