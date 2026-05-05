import { useForm }      from 'react-hook-form'
import { zodResolver }  from '@hookform/resolvers/zod'
import { z }            from 'zod'
import { useNavigate }  from 'react-router-dom'
import { useState }     from 'react'
import { trpc }         from '@/trpc'
import { useAuthStore } from '@/stores/auth.store'
import { useUIStore }   from '@/stores/ui.store'
import AppLogo from '@/components/ui/AppLogo'
import { webLogin }     from '@/auth/webAuth'

const schema = z.object({
  username: z.string().min(1, 'Username is required'),
  password: z.string().min(1, 'Password is required'),
})
type FormValues = z.infer<typeof schema>

export default function Login() {
  const navigate  = useNavigate()
  const setAuth   = useAuthStore((s) => s.setAuth)
  const addToast  = useUIStore((s) => s.addToast)
  const [webPending, setWebPending] = useState(false)

  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<FormValues>({
    resolver: zodResolver(schema),
  })

  const loginMutation = trpc.auth.login.useMutation({
    onSuccess: ({ user, token }) => {
      setAuth(user, token)
      navigate('/', { replace: true })
    },
    onError: (err) => {
      addToast({ type: 'error', title: 'Login failed', message: err.message })
    },
  })

  const onSubmit = async (values: FormValues) => {
    if (window.__ELECTRON__) {
      loginMutation.mutate(values)
      return
    }
    setWebPending(true)
    try {
      const { user, token } = await webLogin(values.username, values.password)
      setAuth(user, token)
      navigate('/', { replace: true })
    } catch (err) {
      addToast({ type: 'error', title: 'Login failed', message: err instanceof Error ? err.message : String(err) })
    } finally {
      setWebPending(false)
    }
  }

  const isPending = loginMutation.isPending || webPending

  return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-slate-950 px-4">
      {/* Logo */}
      <div className="mb-8 text-center">
        <div className="mb-4 flex justify-center">
          <AppLogo size={64} />
        </div>
        <h1 className="text-2xl font-bold text-white tracking-tight">TradeBook</h1>
        <p className="text-slate-400 text-sm mt-1">Business management, simplified</p>
      </div>

      {/* Card */}
      <div className="w-full max-w-sm bg-slate-900 rounded-2xl border border-slate-800 p-8 shadow-2xl">
        <h2 className="text-lg font-semibold text-white mb-6">Sign in to your account</h2>

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
          {/* Username */}
          <div>
            <label htmlFor="username" className="block text-sm font-medium text-slate-300 mb-1.5">
              Username
            </label>
            <input
              id="username"
              type="text"
              autoComplete="username"
              autoFocus
              {...register('username')}
              className={`
                w-full px-3.5 py-2.5 rounded-lg text-sm
                bg-slate-800 text-white placeholder-slate-500
                border transition-colors
                ${errors.username
                  ? 'border-red-500 focus:border-red-500'
                  : 'border-slate-700 focus:border-indigo-500'}
                focus:outline-none focus:ring-2
                ${errors.username ? 'focus:ring-red-500/20' : 'focus:ring-indigo-500/20'}
              `}
              placeholder="admin"
            />
            {errors.username && (
              <p className="mt-1.5 text-xs text-red-400">{errors.username.message}</p>
            )}
          </div>

          {/* Password */}
          <div>
            <label htmlFor="password" className="block text-sm font-medium text-slate-300 mb-1.5">
              Password
            </label>
            <input
              id="password"
              type="password"
              autoComplete="current-password"
              {...register('password')}
              className={`
                w-full px-3.5 py-2.5 rounded-lg text-sm
                bg-slate-800 text-white placeholder-slate-500
                border transition-colors
                ${errors.password
                  ? 'border-red-500 focus:border-red-500'
                  : 'border-slate-700 focus:border-indigo-500'}
                focus:outline-none focus:ring-2
                ${errors.password ? 'focus:ring-red-500/20' : 'focus:ring-indigo-500/20'}
              `}
              placeholder="••••••••"
            />
            {errors.password && (
              <p className="mt-1.5 text-xs text-red-400">{errors.password.message}</p>
            )}
          </div>

          {/* tRPC error */}
          {loginMutation.error && (
            <div className="rounded-lg bg-red-900/30 border border-red-800 px-3.5 py-2.5 text-sm text-red-300">
              {loginMutation.error.message}
            </div>
          )}

          {/* Submit */}
          <button
            type="submit"
            disabled={isSubmitting || isPending}
            className="
              w-full py-2.5 px-4 rounded-lg text-sm font-semibold
              bg-indigo-600 hover:bg-indigo-500 active:bg-indigo-700
              text-white transition-colors
              disabled:opacity-50 disabled:cursor-not-allowed
              focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-2 focus:ring-offset-slate-900
            "
          >
            {isPending ? (
              <span className="flex items-center justify-center gap-2">
                <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                Signing in…
              </span>
            ) : (
              'Sign in'
            )}
          </button>
        </form>
      </div>

      {/* Default credentials hint */}
      <div className="w-full max-w-sm mt-4 bg-slate-800/80 border border-slate-700/50 rounded-xl px-4 py-3">
        <p className="text-[10px] font-semibold uppercase tracking-widest text-slate-400 mb-2">Default Credentials</p>
        <div className="flex gap-4 text-xs">
          <div className="flex-1">
            <span className="text-slate-400">Username</span>
            <p className="font-mono font-semibold text-white mt-0.5">admin</p>
          </div>
          <div className="flex-1">
            <span className="text-slate-400">Password</span>
            <p className="font-mono font-semibold text-white mt-0.5">admin123</p>
          </div>
        </div>
        <p className="text-[10px] text-slate-400 mt-2">Change password in Settings → Users after first login.</p>
      </div>

      <p className="mt-4 text-xs text-slate-600">
        TradeBook v3.0
      </p>
    </div>
  )
}
