import { useNavigate }   from 'react-router-dom'
import { LogOut, Moon, Sun, Monitor } from 'lucide-react'
import { useAuthStore }  from '@/stores/auth.store'
import { useUIStore }    from '@/stores/ui.store'
import { trpc }          from '@/trpc'
import AppLogo from '@/components/ui/AppLogo'

export default function Header() {
  const user      = useAuthStore((s) => s.user)
  const clearAuth = useAuthStore((s) => s.clearAuth)
  const { theme, setTheme } = useUIStore()
  const navigate  = useNavigate()

  const { data: bizSettings } = trpc.settings.get.useQuery()
  const bizName = bizSettings?.businessName?.trim() || 'TradeBook'
  const bizLogo = (bizSettings as { businessLogoBase64?: string } | undefined)?.businessLogoBase64

  const logoutMutation = trpc.auth.logout.useMutation({
    onSettled: () => {
      clearAuth()
      navigate('/login', { replace: true })
    },
  })

  const nextTheme: Record<typeof theme, typeof theme> = {
    dark: 'light', light: 'system', system: 'dark',
  }
  const ThemeIcon = theme === 'dark' ? Moon : theme === 'light' ? Sun : Monitor

  return (
    <header
      className="
        h-14 flex items-center justify-between px-6
        backdrop-blur-sm border-b flex-shrink-0 no-select
      "
      style={{ backgroundColor: 'var(--bg-sidebar)', borderColor: 'var(--border-color)', color: 'var(--text-primary)' }}
    >
      <div className="flex items-center gap-2.5">
        {/* Business logo or app logo */}
        {bizLogo ? (
          <img
            src={bizLogo}
            alt={bizName}
            className="w-7 h-7 rounded-lg object-contain"
          />
        ) : (
          <AppLogo size={28} />
        )}
        {/* Business name or app name */}
        <h1 className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
          {bizName}
        </h1>
      </div>

      <div className="flex items-center gap-2">
        {/* Theme toggle */}
        <button
          onClick={() => setTheme(nextTheme[theme])}
          title={`Theme: ${theme}`}
          className="p-2 rounded-lg text-slate-400 hover:text-slate-200 hover:bg-slate-800 transition-colors"
        >
          <ThemeIcon size={16} />
        </button>

        {/* User menu */}
        {user && (
          <div className="flex items-center gap-2">
            <div className="text-right hidden sm:block">
              <p className="text-xs font-medium text-slate-200">{user.displayName}</p>
              <p className="text-xs text-slate-500 capitalize">{user.role}</p>
            </div>

            <button
              onClick={() => logoutMutation.mutate()}
              disabled={logoutMutation.isPending}
              title="Sign out"
              className="p-2 rounded-lg text-slate-400 hover:text-red-400 hover:bg-red-900/20 transition-colors"
            >
              <LogOut size={16} />
            </button>
          </div>
        )}
      </div>
    </header>
  )
}
