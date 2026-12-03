import { createClient } from '@supabase/supabase-js'

let rawUrl = (import.meta.env.VITE_SUPABASE_URL || 'https://placeholder.supabase.co').trim()
// Remove any accidental /rest/v1 or trailing slash added from Supabase REST endpoint display
rawUrl = rawUrl.replace(/\/rest\/v1\/?$/i, '')
rawUrl = rawUrl.replace(/\/+$/, '')

export const supabaseUrl = rawUrl
export const supabaseAnonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY || 'placeholder-anon-key').trim()

export const isSupabaseConfigured = Boolean(
  import.meta.env.VITE_SUPABASE_URL && 
  import.meta.env.VITE_SUPABASE_ANON_KEY &&
  !import.meta.env.VITE_SUPABASE_URL.includes('placeholder')
)

if (!isSupabaseConfigured) {
  console.warn(
    '[Music-fy] Supabase credentials not found or placeholder values used. ' +
    'Please configure VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in your .env file.'
  )
}

export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
  },
})

export type SupabaseClient = typeof supabase
