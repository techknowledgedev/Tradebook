import { NavLink, useLocation }    from 'react-router-dom'
import {
  LayoutDashboard, ShoppingCart, PackageSearch,
  Users, Truck, Warehouse, Package, BarChart3,
  Settings, ChevronLeft, ChevronRight, CreditCard, Monitor, ClipboardList,
  RotateCcw, Star, Tag, ChevronDown, Wallet, BellRing,
} from 'lucide-react'
import { useState, useEffect } from 'react'
import { useUIStore }  from '@/stores/ui.store'
import { useAuthStore } from '@/stores/auth.store'
import AppLogo from '@/components/ui/AppLogo'

type NavItem = {
  to: string
  icon: React.ElementType
  label: string
  end?: boolean
  badge?: string
}

type NavGroup = {
  id: string
  label: string
  items: NavItem[]
}

const NAV_GROUPS: NavGroup[] = [
  {
    id: 'overview',
    label: 'Overview',
    items: [
      { to: '/', icon: LayoutDashboard, label: 'Dashboard', end: true },
    ],
  },
  {
    id: 'sales',
    label: 'Sales',
    items: [
      { to: '/pos',       icon: Monitor,       label: 'Point of Sale' },
      { to: '/sales',     icon: ShoppingCart,  label: 'Sales Invoices' },
      { to: '/quotations',icon: ClipboardList, label: 'Quotations' },
      { to: '/recurring', icon: RotateCcw,     label: 'Recurring' },
    ],
  },
  {
    id: 'purchasing',
    label: 'Purchasing',
    items: [
      { to: '/purchases', icon: PackageSearch, label: 'Purchases' },
      { to: '/suppliers', icon: Truck,         label: 'Suppliers' },
    ],
  },
  {
    id: 'catalog',
    label: 'Catalog',
    items: [
      { to: '/products',  icon: Package,    label: 'Products' },
      { to: '/customers', icon: Users,      label: 'Customers' },
      { to: '/inventory', icon: Warehouse,  label: 'Inventory' },
    ],
  },
  {
    id: 'finance',
    label: 'Finance',
    items: [
      { to: '/expenses',  icon: CreditCard, label: 'Expenses' },
      { to: '/reports',   icon: BarChart3,  label: 'Reports' },
      { to: '/day-close', icon: Wallet,     label: 'Day Close' },
      { to: '/reminders', icon: BellRing,   label: 'Payment Reminders' },
    ],
  },
  {
    id: 'premium',
    label: 'Premium',
    items: [
      { to: '/premium', icon: Star, label: 'Premium Features', badge: '⭐' },
    ],
  },
]

function NavGroupSection({
  group,
  collapsed,
  openGroups,
  toggleGroup,
}: {
  group: NavGroup
  collapsed: boolean
  openGroups: Record<string, boolean>
  toggleGroup: (id: string) => void
}) {
  const location = useLocation()
  const isGroupActive = group.items.some(item =>
    item.end ? location.pathname === item.to : location.pathname.startsWith(item.to)
  )
  const isOpen = openGroups[group.id] !== false // default open

  if (collapsed) {
    // In collapsed mode: just show icons, no group labels
    return (
      <div className="py-1">
        {group.items.map(({ to, icon: Icon, label, end }) => (
          <NavLink
            key={to}
            to={to}
            end={end}
            title={label}
            className={({ isActive }) =>
              [
                'relative flex items-center justify-center mx-2 my-0.5 w-10 h-10 rounded-lg transition-all duration-150',
                isActive
                  ? 'text-[var(--nav-active-text)]'
                  : 'text-[var(--nav-text)] hover:text-[var(--text-primary)]',
              ].join(' ')
            }
            style={({ isActive }) => ({
              backgroundColor: isActive ? 'var(--nav-active-bg)' : undefined,
            })}
          >
            {({ isActive }) => (
              <>
                {isActive && (
                  <span
                    className="absolute left-0 top-2 bottom-2 w-0.5 rounded-full"
                    style={{ backgroundColor: 'var(--accent)' }}
                  />
                )}
                <Icon size={17} />
              </>
            )}
          </NavLink>
        ))}
      </div>
    )
  }

  return (
    <div className="py-1">
      {/* Group header */}
      <button
        onClick={() => toggleGroup(group.id)}
        className="w-full flex items-center justify-between px-4 py-1.5 mb-0.5 group"
      >
        <span
          className="text-[10px] font-semibold uppercase tracking-widest transition-colors"
          style={{ color: isGroupActive ? 'var(--accent)' : 'var(--category-text)' }}
        >
          {group.label}
        </span>
        <ChevronDown
          size={12}
          className="transition-transform duration-200"
          style={{
            color: 'var(--category-text)',
            transform: isOpen ? 'rotate(0deg)' : 'rotate(-90deg)',
          }}
        />
      </button>

      {/* Group items */}
      {isOpen && group.items.map(({ to, icon: Icon, label, end, badge }) => (
        <NavLink
          key={to}
          to={to}
          end={end}
          className={({ isActive }) =>
            [
              'relative flex items-center gap-2.5 px-4 py-2 mx-2 rounded-lg my-0.5 text-[13px] font-semibold transition-all duration-150',
              isActive
                ? 'text-[var(--nav-active-text)]'
                : 'text-[var(--nav-text)] hover:text-[var(--text-primary)]',
            ].join(' ')
          }
          style={({ isActive }) => ({
            backgroundColor: isActive ? 'var(--nav-active-bg)' : undefined,
          })}
          onMouseEnter={(e) => {
            const el = e.currentTarget
            if (!el.classList.contains('text-[var(--nav-active-text)]')) {
              el.style.backgroundColor = 'var(--nav-hover-bg)'
            }
          }}
          onMouseLeave={(e) => {
            const el = e.currentTarget
            if (!el.classList.contains('text-[var(--nav-active-text)]')) {
              el.style.backgroundColor = ''
            }
          }}
        >
          {({ isActive }) => (
            <>
              {isActive && (
                <span
                  className="absolute left-0 top-2 bottom-2 w-0.5 rounded-full"
                  style={{ backgroundColor: 'var(--accent)' }}
                />
              )}
              <Icon size={16} style={{ flexShrink: 0 }} />
              <span className="truncate">{label}</span>
              {badge && group.id === 'premium' && (
                <span className="ml-auto text-[10px] font-bold uppercase text-amber-500">Pro</span>
              )}
            </>
          )}
        </NavLink>
      ))}
    </div>
  )
}

export default function Sidebar() {
  const { sidebarCollapsed, toggleSidebar, mobileNavOpen, setMobileNav } = useUIStore()
  const user = useAuthStore((s) => s.user)
  const location = useLocation()
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({})

  const toggleGroup = (id: string) =>
    setOpenGroups(prev => ({ ...prev, [id]: prev[id] === false ? true : false }))

  // Close the mobile drawer after navigating
  useEffect(() => { setMobileNav(false) }, [location.pathname, setMobileNav])

  // The phone drawer is always shown expanded — icon-only mode is a desktop affordance
  const collapsed = sidebarCollapsed && !mobileNavOpen

  return (
    <>
      {/* Mobile backdrop */}
      {mobileNavOpen && (
        <div
          className="fixed inset-0 z-30 bg-black/50 lg:hidden"
          onClick={() => setMobileNav(false)}
        />
      )}
    <aside
      className={`
        fixed left-0 top-0 h-screen z-40 flex flex-col
        border-r transition-all duration-200 no-select
        ${collapsed ? 'w-16' : 'w-[var(--sidebar-width)]'}
        ${mobileNavOpen ? 'translate-x-0' : '-translate-x-full'} lg:translate-x-0
      `}
      style={{ backgroundColor: 'var(--bg-sidebar)', borderColor: 'var(--border-color)' }}
    >
      {/* Logo */}
      <div
        className={`flex items-center gap-3 px-4 h-14 border-b flex-shrink-0 ${collapsed ? 'justify-center' : ''}`}
        style={{ borderColor: 'var(--border-color)' }}
      >
        <div className="flex-shrink-0">
          <AppLogo size={30} />
        </div>
        {!collapsed && (
          <div className="min-w-0">
            <span
              className="font-bold tracking-tight text-sm block"
              style={{ color: 'var(--text-primary)' }}
            >
              TradeBook
            </span>
            <span className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
              Business Manager
            </span>
          </div>
        )}
      </div>

      {/* Nav groups */}
      <nav className="flex-1 py-2 overflow-y-auto overflow-x-hidden">
        {NAV_GROUPS.map(group => (
          <NavGroupSection
            key={group.id}
            group={group}
            collapsed={collapsed}
            openGroups={openGroups}
            toggleGroup={toggleGroup}
          />
        ))}
      </nav>

      {/* Bottom: Settings + Collapse */}
      <div
        className="border-t py-2 px-2 flex-shrink-0"
        style={{ borderColor: 'var(--border-color)' }}
      >
        <NavLink
          to="/settings"
          title={collapsed ? 'Settings' : undefined}
          className={({ isActive }) =>
            [
              'relative flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-[13px] font-medium transition-all duration-150 mb-1',
              isActive
                ? 'text-[var(--nav-active-text)]'
                : 'text-[var(--nav-text)] hover:text-[var(--text-primary)]',
              collapsed ? 'justify-center' : '',
            ].join(' ')
          }
          style={({ isActive }) => ({
            backgroundColor: isActive ? 'var(--nav-active-bg)' : undefined,
          })}
          onMouseEnter={(e) => {
            e.currentTarget.style.backgroundColor = 'var(--nav-hover-bg)'
          }}
          onMouseLeave={(e) => {
            e.currentTarget.style.backgroundColor = ''
          }}
        >
          {({ isActive }) => (
            <>
              {isActive && (
                <span
                  className="absolute left-0 top-2 bottom-2 w-0.5 rounded-full"
                  style={{ backgroundColor: 'var(--accent)' }}
                />
              )}
              <Settings size={16} style={{ flexShrink: 0 }} />
              {!collapsed && <span>Settings</span>}
            </>
          )}
        </NavLink>

        <button
          onClick={toggleSidebar}
          title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          className="hidden lg:flex items-center gap-2.5 px-3 py-2 rounded-lg w-full text-[13px] transition-all duration-150"
          style={{ color: 'var(--text-muted)' }}
          onMouseEnter={(e) => {
            e.currentTarget.style.backgroundColor = 'var(--nav-hover-bg)'
            e.currentTarget.style.color = 'var(--text-secondary)'
          }}
          onMouseLeave={(e) => {
            e.currentTarget.style.backgroundColor = ''
            e.currentTarget.style.color = 'var(--text-muted)'
          }}
        >
          <span style={{ display: 'flex', alignItems: 'center', gap: '0.625rem', justifyContent: collapsed ? 'center' : undefined, width: '100%' }}>
            {collapsed
              ? <ChevronRight size={16} />
              : <><ChevronLeft size={16} /><span>Collapse</span></>}
          </span>
        </button>
      </div>

      {/* User footer */}
      {user && !collapsed && (
        <div
          className="px-4 py-3 border-t flex items-center gap-3 flex-shrink-0"
          style={{ borderColor: 'var(--border-color)' }}
        >
          <div
            className="w-8 h-8 rounded-full flex items-center justify-center flex-shrink-0 text-xs font-bold text-white uppercase"
            style={{ background: 'linear-gradient(135deg, var(--accent), #8b5cf6)' }}
          >
            {user.displayName.charAt(0)}
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold truncate" style={{ color: 'var(--text-primary)' }}>
              {user.displayName}
            </p>
            <p className="text-[11px] capitalize" style={{ color: 'var(--text-muted)' }}>
              {user.role}
            </p>
          </div>
          <Tag size={13} style={{ color: 'var(--text-muted)', flexShrink: 0 }} />
        </div>
      )}
    </aside>
    </>
  )
}

