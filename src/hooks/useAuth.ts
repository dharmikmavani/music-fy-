import { useEffect } from 'react'
import { supabase } from '@/lib/supabase'
import { useAuthStore } from '@/stores/authStore'

export function useAuth() {
  const store = useAuthStore()

  useEffect(() => {
    // Safety timeout to ensure app never hangs on loading screen
    const safetyTimeout = setTimeout(() => {
      store.setLoading(false)
    }, 2500)

    // Get initial session
    supabase.auth.getSession()
      .then(({ data: { session } }) => {
        store.setSession(session)
        if (session) {
          store.loadProfile().finally(() => {
            clearTimeout(safetyTimeout)
            store.setLoading(false)
          })
        } else {
          clearTimeout(safetyTimeout)
          store.setLoading(false)
        }
      })
      .catch(() => {
        clearTimeout(safetyTimeout)
        store.setLoading(false)
      })

    // Listen for auth changes
    const { data: { subscription } } = supabase.auth.onAuthStateChange(async (event, session) => {
      store.setSession(session)
      if (session && (event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED')) {
        await store.loadProfile()
      } else if (event === 'SIGNED_OUT') {
        store.setUser(null)
      }
      store.setLoading(false)
    })

    return () => subscription.unsubscribe()
  }, [])

  return store
}
