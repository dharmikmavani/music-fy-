import React from 'react'
import ReactDOM from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { Toaster } from 'react-hot-toast'
import App from './App'
import './index.css'
import { useThemeStore } from './stores/themeStore'
import { ErrorBoundary } from '@/components/ui/ErrorBoundary'

// Initialize Apple Music Dark/Light Theme synchronously on startup
const storedTheme = typeof localStorage !== 'undefined' ? localStorage.getItem('my-music-theme') : null
let initialTheme: 'dark' | 'light' = 'dark'
try {
  if (storedTheme) {
    const parsed = JSON.parse(storedTheme)
    if (parsed.state?.theme === 'light') initialTheme = 'light'
  }
} catch { /* noop */ }

if (typeof document !== 'undefined') {
  document.documentElement.classList.toggle('light', initialTheme === 'light')
  document.documentElement.classList.toggle('dark', initialTheme === 'dark')
  document.documentElement.style.colorScheme = initialTheme
}

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 2,
      staleTime: 1000 * 60 * 5,
    },
  },
})

// Register service worker ONLY in production; unregister stale SW on dev/localhost so changes show immediately
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    if (import.meta.env.DEV || window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1') {
      navigator.serviceWorker.getRegistrations().then((regs) => {
        regs.forEach((r) => r.unregister())
      })
      if ('caches' in window) {
        caches.keys().then((keys) => keys.forEach((k) => caches.delete(k)))
      }
    } else {
      navigator.serviceWorker.register('/sw.js').catch(console.error)
    }
  })
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <ErrorBoundary>
      <QueryClientProvider client={queryClient}>
        <BrowserRouter>
          <App />
        </BrowserRouter>
        <Toaster
          position="top-right"
          toastOptions={{
            style: {
              background: 'rgba(28, 28, 32, 0.9)',
              color: '#ffffff',
              border: '1px solid rgba(255, 255, 255, 0.12)',
              backdropFilter: 'blur(20px)',
            },
            success: { iconTheme: { primary: '#fa2d48', secondary: '#ffffff' } },
            error: { iconTheme: { primary: '#ef4444', secondary: '#ffffff' } },
          }}
        />
      </QueryClientProvider>
    </ErrorBoundary>
  </React.StrictMode>
)
