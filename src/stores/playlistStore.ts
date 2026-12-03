import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { supabase } from '@/lib/supabase'
import { isDevotionalSong } from '@/lib/devotional'
import type { Song } from '@/types'

export interface PlaylistData {
  id: string
  name: string
  description?: string | null
  artwork_url?: string | null
  song_ids: string[]
  created_at: string
  is_smart?: boolean
  smart_type?: 'god' | 'favourites' | 'chill'
}

interface PlaylistStore {
  playlists: PlaylistData[]
  createPlaylist: (name: string, description?: string, initialSongIds?: string[], isSmart?: boolean, smartType?: PlaylistData['smart_type']) => PlaylistData
  deletePlaylist: (id: string) => Promise<void>
  addSongToPlaylist: (playlistId: string, songId: string) => Promise<boolean>
  removeSongFromPlaylist: (playlistId: string, songId: string) => Promise<void>
  getPlaylistWithSongs: (playlistId: string, allSongs: Song[]) => { playlist: PlaylistData | null; songs: Song[] }
}

const DEFAULT_PLAYLISTS: PlaylistData[] = [
  {
    id: 'smart-god-bhakti',
    name: 'Bhakti Sangrah (God Songs)',
    description: 'Devotional bhajans, aartis, and spiritual tracks',
    song_ids: [],
    created_at: new Date().toISOString(),
    is_smart: true,
    smart_type: 'god'
  },
  {
    id: 'smart-favorites',
    name: 'Most Loved Hits',
    description: 'Your top personal selections and favorite tracks',
    song_ids: [],
    created_at: new Date().toISOString(),
    is_smart: true,
    smart_type: 'favourites'
  }
]

export const usePlaylistStore = create<PlaylistStore>()(
  persist(
    (set, get) => ({
      playlists: DEFAULT_PLAYLISTS,

      createPlaylist: (name, description, initialSongIds = [], isSmart = false, smartType) => {
        const id = crypto.randomUUID()
        const newPlaylist: PlaylistData = {
          id,
          name: name.trim(),
          description: description?.trim() || null,
          song_ids: initialSongIds,
          created_at: new Date().toISOString(),
          is_smart: isSmart,
          smart_type: smartType
        }

        set((state) => ({
          playlists: [newPlaylist, ...state.playlists]
        }))

        // Background sync to Supabase if authenticated
        ;(async () => {
          try {
            const { data: { user } } = await supabase.auth.getUser()
            if (!user) return
            await supabase.from('playlists').insert({
              id,
              name: newPlaylist.name,
              description: newPlaylist.description,
              owner_id: user.id
            })
            if (initialSongIds.length > 0) {
              const rows = initialSongIds.map((song_id, position) => ({
                playlist_id: id,
                song_id,
                position
              }))
              await supabase.from('playlist_songs').insert(rows)
            }
          } catch {
            // ignore network/auth errors for local fallback
          }
        })()

        return newPlaylist
      },

      deletePlaylist: async (id) => {
        set((state) => ({
          playlists: state.playlists.filter((p) => p.id !== id)
        }))

        try {
          await supabase.from('playlists').delete().eq('id', id)
        } catch {
          // ignore network/auth errors for local fallback
        }
      },

      addSongToPlaylist: async (playlistId, songId) => {
        const { playlists } = get()
        const pl = playlists.find((p) => p.id === playlistId)
        if (!pl) return false

        if (pl.song_ids.includes(songId)) {
          return false // already exists
        }

        const updatedSongIds = [...pl.song_ids, songId]

        set((state) => ({
          playlists: state.playlists.map((p) =>
            p.id === playlistId ? { ...p, song_ids: updatedSongIds } : p
          )
        }))

        // Sync to Supabase
        try {
          await supabase.from('playlist_songs').insert({
            playlist_id: playlistId,
            song_id: songId,
            position: updatedSongIds.length - 1
          })
        } catch {
          // ignore if offline or RLS
        }

        return true
      },

      removeSongFromPlaylist: async (playlistId, songId) => {
        set((state) => ({
          playlists: state.playlists.map((p) =>
            p.id === playlistId ? { ...p, song_ids: p.song_ids.filter((id) => id !== songId) } : p
          )
        }))

        try {
          await supabase
            .from('playlist_songs')
            .delete()
            .match({ playlist_id: playlistId, song_id: songId })
        } catch {
          // ignore
        }
      },

      getPlaylistWithSongs: (playlistId, allSongs) => {
        const { playlists } = get()
        const pl = playlists.find((p) => p.id === playlistId)
        if (!pl) return { playlist: null, songs: [] }

        // For smart god/bhakti playlist, dynamically include detected devotional songs
        if (pl.is_smart && pl.smart_type === 'god') {
          const devotionalMap = new Map<string, Song>()
          // 1. Manually added songs
          pl.song_ids.forEach((id) => {
            const found = allSongs.find((s) => s.id === id)
            if (found) devotionalMap.set(found.id, found)
          })
          // 2. Automatically detected devotional songs
          allSongs.forEach((s) => {
            if (isDevotionalSong(s)) devotionalMap.set(s.id, s)
          })
          return { playlist: pl, songs: Array.from(devotionalMap.values()) }
        }

        // Standard playlist
        const songMap = new Map(allSongs.map((s) => [s.id, s]))
        const resolvedSongs = pl.song_ids.map((id) => songMap.get(id)).filter(Boolean) as Song[]
        return { playlist: pl, songs: resolvedSongs }
      }
    }),
    {
      name: 'music-fy-playlists-storage',
      version: 1
    }
  )
)
