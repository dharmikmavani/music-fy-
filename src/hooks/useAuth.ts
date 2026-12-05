import { useEffect } from 'react'
import { supabase } from '@/lib/supabase'
import { useAuthStore } from '@/stores/authStore'
import { syncUserIsolationScope } from '@/lib/sessionReset'

export function useAuth() {
  const store = useAuthStore()

  useEffect(() => {
    // Safety timeout to ensure app never hangs on loading screen
    const safetyTimeout = setTimeout(() => {
      store.setLoading(false)
    }, 2500)

    // Get initial session
    supabase.auth.getSession()
      .then(async ({ data: { session } }) => {
        store.setSession(session)
        try {
          if (session?.user?.id) {
            syncUserIsolationScope(session.user.id)
            await store.loadProfile()
          } else {
            syncUserIsolationScope(null)
            store.setUser(null)
          }
        } finally {
          clearTimeout(safetyTimeout)
          store.setLoading(false)
        }
      })
      .catch(() => {
        syncUserIsolationScope(null)
        store.setUser(null)
        clearTimeout(safetyTimeout)
        store.setLoading(false)
      })

    // Listen for auth changes
    const { data: { subscription } } = supabase.auth.onAuthStateChange(async (event, session) => {
      store.setSession(session)
      if (session?.user?.id && (event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED' || event === 'USER_UPDATED')) {
        syncUserIsolationScope(session.user.id)
        await store.loadProfile()
      } else if (event === 'SIGNED_OUT' || !session) {
        syncUserIsolationScope(null, { forceReset: true })
        store.setUser(null)
      }
      store.setLoading(false)
    })

    return () => subscription.unsubscribe()
  }, [])

  return store
}
