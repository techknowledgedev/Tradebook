import React        from 'react'
import ReactDOM      from 'react-dom/client'
import { QueryClient, QueryClientProvider, QueryCache, MutationCache } from '@tanstack/react-query'
import { trpc, buildTrpcClient } from './trpc'
import { useAuthStore }          from './stores/auth.store'
import { refreshWebSession }     from './auth/webAuth'
import App           from './App'
import './i18n'
import './styles/globals.css'

/** Detect UNAUTHORIZED errors from the tRPC IPC bridge and sign the user out */
function handleGlobalError(error: unknown) {
  const msg = error instanceof Error ? error.message : String(error)
  if (msg.includes('UNAUTHORIZED')) {
    useAuthStore.getState().clearAuth()
  }
}

// Global error handlers for renderer process
window.addEventListener('error', (event) => {
  console.error('Global Error:', event.error)
  console.error('Error message:', event.message)
  console.error('Source:', event.filename, 'Line:', event.lineno, 'Col:', event.colno)
})

window.addEventListener('unhandledrejection', (event) => {
  console.error('Unhandled Promise Rejection:', event.reason)
})

const queryClient = new QueryClient({
  queryCache:    new QueryCache({ onError: handleGlobalError }),
  mutationCache: new MutationCache({ onError: handleGlobalError }),
  defaultOptions: {
    queries: {
      staleTime: 30 * 1000,      // 30 s
      retry: (failureCount, error) => {
        // Never retry auth errors
        const msg = error instanceof Error ? error.message : String(error)
        if (msg.includes('UNAUTHORIZED') || msg.includes('FORBIDDEN')) return false
        return failureCount < 1
      },
      refetchOnWindowFocus: false,
    },
  },
})

const trpcClient = buildTrpcClient()

async function bootstrapAuth() {
  if (window.__ELECTRON__) return
  try {
    const { user, token } = await refreshWebSession()
    useAuthStore.getState().setAuth(user, token)
  } catch {
    useAuthStore.getState().clearAuth()
  }
}

function mountApp() {
  try {
  const rootElement = document.getElementById('root')
  if (!rootElement) {
    throw new Error('Root element not found')
  }

  ReactDOM.createRoot(rootElement).render(
    <React.StrictMode>
      <trpc.Provider client={trpcClient} queryClient={queryClient}>
        <QueryClientProvider client={queryClient}>
          <App />
        </QueryClientProvider>
      </trpc.Provider>
    </React.StrictMode>,
  )

  console.log('React app mounted successfully')
  } catch (error) {
  console.error('Failed to mount React app:', error)
  document.body.innerHTML = `
    <div style="padding: 20px; font-family: system-ui; color: #ef4444;">
      <h1>TradeBook Failed to Start</h1>
      <p>Error: ${error instanceof Error ? error.message : String(error)}</p>
      <p>Please check the error log at: <code>%APPDATA%/Roaming/@tradebook/desktop/error.log</code></p>
    </div>
  `
  }
}

bootstrapAuth().finally(mountApp)
