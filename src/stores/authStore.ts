import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { supabase } from '@/lib/supabase'
import { syncUserIsolationScope } from '@/lib/sessionReset'
import type { Profile } from '@/types'

interface AuthState {
  user: Profile | null
  session: unknown
  isLoading: boolean
  isAdmin: boolean
  setUser: (user: Profile | null) => void
  setSession: (session: unknown) => void
  setLoading: (loading: boolean) => void
  signIn: (email: string, password: string) => Promise<void>
  signUp: (email: string, password: string, username?: string) => Promise<void>
  signOut: () => Promise<void>
  loadProfile: () => Promise<void>
  updateProfile: (data: Partial<Profile>) => Promise<void>
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set, get) => ({
      user: null,
      session: null,
      isLoading: true,
      isAdmin: false,

      setUser: (user) => set({ user, isAdmin: user?.role === 'admin' }),
      setSession: (session) => set({ session }),
      setLoading: (isLoading) => set({ isLoading }),

      signIn: async (email, password) => {
        const prevUserId = get().user?.id ?? null
        const { data, error } = await supabase.auth.signInWithPassword({ email, password })
        if (error) throw error
        const nextUserId = data.user?.id ?? null
        if (prevUserId && nextUserId && prevUserId !== nextUserId) {
          syncUserIsolationScope(nextUserId, { forceReset: true })
        } else {
          syncUserIsolationScope(nextUserId)
        }
        set({ session: data.session })
        await get().loadProfile()
      },

      signUp: async (email, password, username) => {
        const prevUserId = get().user?.id ?? null
        const { data, error } = await supabase.auth.signUp({
          email,
          password,
          options: {
            data: {
              username: username || email.split('@')[0],
              role: 'listener',
            },
          },
        })
        if (error) throw error
        if (data.session) {
          const nextUserId = data.user?.id ?? null
          syncUserIsolationScope(nextUserId, { forceReset: prevUserId !== nextUserId })
          set({ session: data.session })
          await get().loadProfile()
        }
      },

      signOut: async () => {
        syncUserIsolationScope(null, { forceReset: true })
        await supabase.auth.signOut()
        set({ user: null, session: null, isAdmin: false })
      },

      loadProfile: async () => {
        const { data: { user } } = await supabase.auth.getUser()
        if (!user) {
          set({ user: null, isAdmin: false })
          return
        }
        
        try {
          const { data, error } = await supabase
            .from('profiles')
            .select('*')
            .eq('id', user.id)
            .maybeSingle()

          if (data) {
            set({ user: data, isAdmin: data.role === 'admin' })
          } else {
            // Fallback profile if profiles table record has not yet been populated
            const fallback: Profile = {
              id: user.id,
              username: user.user_metadata?.username || user.email?.split('@')[0] || 'User',
              email: user.email || '',
              role: (user.user_metadata?.role as 'admin' | 'listener') || 'listener',
              avatar_url: null,
              created_at: user.created_at || new Date().toISOString(),
            }
            set({ user: fallback, isAdmin: fallback.role === 'admin' })
          }
        } catch {
          // If query fails, still keep basic user session
          const fallback: Profile = {
            id: user.id,
            username: user.user_metadata?.username || user.email?.split('@')[0] || 'User',
            email: user.email || '',
            role: (user.user_metadata?.role as 'admin' | 'listener') || 'listener',
            avatar_url: null,
            created_at: user.created_at || new Date().toISOString(),
          }
          set({ user: fallback, isAdmin: fallback.role === 'admin' })
        }
      },

      updateProfile: async (profileData) => {
        const { user } = get()
        if (!user) throw new Error('Not authenticated')
        const { data, error } = await supabase
          .from('profiles')
          .update(profileData)
          .eq('id', user.id)
          .select()
          .single()
        if (error) throw error
        set({ user: data, isAdmin: data.role === 'admin' })
      },
    }),
    {
      name: 'my-music-auth',
      partialize: (state) => ({ user: state.user }),
    }
  )
)
