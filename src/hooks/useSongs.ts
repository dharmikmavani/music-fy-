import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { useLibraryStore } from '@/stores/libraryStore'
import { useAuthStore } from '@/stores/authStore'
import { usePlayerStore } from '@/stores/playerStore'
import type { Song } from '@/types'
import { toast } from 'react-hot-toast'

export async function fetchSignedUrl(path: string, bucket: string, expiresIn = 3600): Promise<string> {
  const { data, error } = await supabase.storage
    .from(bucket)
    .createSignedUrl(path, expiresIn)
  if (error) throw error
  return data.signedUrl
}

export function useSongs() {
  const userId = useAuthStore((s) => s.user?.id)
  const { setSongs } = useLibraryStore()

  return useQuery({
    queryKey: ['songs', userId || 'anon'],
    enabled: !!userId,
    queryFn: async () => {
      if (!userId) {
        setSongs([])
        return []
      }
      const { data, error } = await supabase
        .from('songs')
        .select('*, album:albums(*)')
        .eq('uploaded_by', userId)
        .order('created_at', { ascending: false })
      if (error) throw error

      // Get signed artwork URLs
      const songs = await Promise.all(
        (data as Song[]).map(async (song) => {
          let signed_artwork_url = song.artwork_url
          if (song.artwork_path) {
            try {
              signed_artwork_url = await fetchSignedUrl(song.artwork_path, 'album-artwork', 3600)
            } catch { /* use existing */ }
          }
          return { ...song, signed_artwork_url }
        })
      )

      setSongs(songs || [])
      return songs || []
    },
    staleTime: 1000 * 60 * 2,
  })
}

export function useSongSignedUrl(song: Song | null) {
  const isDirectUrl = Boolean(
    song?.file_path &&
    (song.file_path.startsWith('http://') ||
     song.file_path.startsWith('https://') ||
     song.file_path.startsWith('/api/') ||
     song.file_path.startsWith('youtube:'))
  )

  return useQuery({
    queryKey: ['song-url', song?.id, song?.file_path],
    queryFn: async () => {
      if (!song?.file_path) throw new Error('No file path')
      if (isDirectUrl) {
        return song.file_path
      }
      return fetchSignedUrl(song.file_path, 'audio-files', 3600)
    },
    // Synchronously provide direct HTTP & YouTube URLs on frame 0 to preserve user gesture
    initialData: isDirectUrl && song?.file_path ? song.file_path : undefined,
    enabled: !!song?.file_path,
    staleTime: 1000 * 60 * 45, // 45 minutes cache before refreshing 1h URL
    gcTime: 1000 * 60 * 60,
    refetchInterval: 1000 * 60 * 45,
  })
}

export function useAlbums() {
  const userId = useAuthStore((s) => s.user?.id)
  const { setAlbums } = useLibraryStore()
  return useQuery({
    queryKey: ['albums', userId || 'anon'],
    enabled: !!userId,
    queryFn: async () => {
      if (!userId) {
        setAlbums([])
        return []
      }
      const { data, error } = await supabase
        .from('albums')
        .select('*, songs(id)')
        .eq('created_by', userId)
        .order('created_at', { ascending: false })
      if (error) throw error
      const albums = await Promise.all(
        data.map(async (album) => {
          let signed_artwork_url = album.artwork_url
          if (album.artwork_path) {
            try { signed_artwork_url = await fetchSignedUrl(album.artwork_path, 'album-artwork', 3600) } catch { /* noop */ }
          }
          return { ...album, song_count: album.songs?.length || 0, signed_artwork_url }
        })
      )
      setAlbums(albums || [])
      return albums || []
    },
    staleTime: 1000 * 60 * 5,
  })
}

export function useAlbumDetail(albumId: string | undefined) {
  const userId = useAuthStore((s) => s.user?.id)
  return useQuery({
    queryKey: ['album', userId || 'anon', albumId],
    enabled: !!albumId && !!userId,
    queryFn: async () => {
      if (!albumId || !userId) throw new Error('No album ID')
      const { data, error } = await supabase
        .from('albums')
        .select('*, songs(*)')
        .eq('id', albumId)
        .eq('created_by', userId)
        .single()
      if (error) throw error
      let signed_artwork_url = data.artwork_url
      if (data.artwork_path) {
        try { signed_artwork_url = await fetchSignedUrl(data.artwork_path, 'album-artwork', 3600) } catch { /* noop */ }
      }
      const songs = await Promise.all(
        (data.songs || [])
          .filter((song: Song) => song.uploaded_by === userId)
          .map(async (song: Song) => {
            let signed_artwork_url = song.artwork_url
            if (song.artwork_path) {
              try { signed_artwork_url = await fetchSignedUrl(song.artwork_path, 'album-artwork', 3600) } catch { /* noop */ }
            }
            return { ...song, signed_artwork_url }
          })
      )
      return { ...data, signed_artwork_url, songs }
    },
  })
}

export function useFavourites() {
  const userId = useAuthStore((s) => s.user?.id)
  const { setFavourites } = useLibraryStore()
  return useQuery({
    queryKey: ['favourites', userId || 'anon'],
    enabled: !!userId,
    queryFn: async () => {
      if (!userId) {
        setFavourites([])
        return []
      }
      const { data, error } = await supabase
        .from('favourites')
        .select('*, song:songs(*, album:albums(*))')
        .eq('user_id', userId)
        .order('created_at', { ascending: false })
      if (error) throw error
      setFavourites(data || [])
      return data || []
    },
  })
}

export function useToggleFavourite() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ songId, isFav }: { songId: string; isFav: boolean }) => {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) throw new Error('Not authenticated')
      if (isFav) {
        await supabase.from('favourites').delete().match({ user_id: user.id, song_id: songId })
      } else {
        await supabase.from('favourites').insert({ user_id: user.id, song_id: songId })
      }
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['favourites'] }) },
    onError: (e) => toast.error(e instanceof Error ? e.message : 'Failed to update favourite'),
  })
}

export function useRecentlyPlayed() {
  const userId = useAuthStore((s) => s.user?.id)
  return useQuery({
    queryKey: ['recently-played', userId || 'anon'],
    enabled: !!userId,
    queryFn: async () => {
      if (!userId) return []
      const { data, error } = await supabase
        .from('recently_played')
        .select('*, song:songs(*, album:albums(*))')
        .eq('user_id', userId)
        .order('played_at', { ascending: false })
        .limit(50)
      if (error) throw error
      return data
    },
  })
}

export function useRecordPlay() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (songId: string) => {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) return
      await supabase.from('recently_played').upsert(
        { user_id: user.id, song_id: songId, played_at: new Date().toISOString(), play_count: 1 },
        { onConflict: 'user_id,song_id', ignoreDuplicates: false }
      )
      try {
        await supabase.rpc('increment_play_count', { song_id: songId })
      } catch {
        // ignore if RPC is not defined
      }
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['recently-played'] }),
  })
}

export function usePlaylists() {
  const userId = useAuthStore((s) => s.user?.id)
  const { setPlaylists } = useLibraryStore()
  return useQuery({
    queryKey: ['playlists', userId || 'anon'],
    enabled: !!userId,
    queryFn: async () => {
      if (!userId) {
        setPlaylists([])
        return []
      }
      const { data, error } = await supabase
        .from('playlists')
        .select('*, playlist_songs(id)')
        .eq('owner_id', userId)
        .order('created_at', { ascending: false })
      if (error) throw error
      const playlists = data.map((p) => ({ ...p, song_count: p.playlist_songs?.length || 0 }))
      setPlaylists(playlists || [])
      return playlists || []
    },
  })
}

export function useDeleteSong() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (song: Song) => {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) throw new Error('You must be signed in to delete songs')
      if (song.file_path && !song.file_path.startsWith('http') && !song.file_path.startsWith('youtube:') && !song.file_path.startsWith('/api/')) {
        await supabase.storage.from('audio-files').remove([song.file_path])
      }
      if (song.artwork_path) {
        await supabase.storage.from('album-artwork').remove([song.artwork_path])
      }
      const { error } = await supabase
        .from('songs')
        .delete()
        .eq('id', song.id)
        .eq('uploaded_by', user.id)
      if (error) throw error
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['songs'] })
      qc.invalidateQueries({ queryKey: ['albums'] })
      qc.invalidateQueries({ queryKey: ['favourites'] })
      qc.invalidateQueries({ queryKey: ['recently-played'] })
      toast.success('Song deleted')
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : 'Failed to delete'),
  })
}


export interface UpdateSongData {
  id: string
  title: string
  artist: string
  album_id?: string | null
  genre?: string | null
  release_year?: number | null
  is_dolby_atmos?: boolean
  is_spatial_audio?: boolean
  artworkFile?: File
}

export function useUpdateSong() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (data: UpdateSongData) => {
      const { id, artworkFile, ...fields } = data
      const updatePayload: Record<string, unknown> = {
        title: fields.title,
        artist: fields.artist,
        album_id: fields.album_id || null,
        genre: fields.genre || null,
        release_year: fields.release_year || null,
        is_dolby_atmos: !!fields.is_dolby_atmos,
        is_spatial_audio: !!fields.is_spatial_audio,
        updated_at: new Date().toISOString(),
      }

      if (artworkFile) {
        const fileId = crypto.randomUUID()
        const sanitizedName = artworkFile.name.replace(/[^a-zA-Z0-9._-]/g, '_')
        const artworkPath = `albums/${fileId}/${sanitizedName}`
        const { error: artError } = await supabase.storage
          .from('album-artwork')
          .upload(artworkPath, artworkFile, { cacheControl: '3600', upsert: true })
        if (artError) throw artError
        updatePayload.artwork_path = artworkPath
      }

      const { data: { user } } = await supabase.auth.getUser()
      if (!user) throw new Error('You must be signed in to edit songs')

      const { data: updated, error } = await supabase
        .from('songs')
        .update(updatePayload)
        .eq('id', id)
        .eq('uploaded_by', user.id)
        .select('*, album:albums(*)')
        .single()

      if (error) throw error

      // Invalidate queries and update current player song if active
      const current = usePlayerStore.getState().currentSong
      let signed_artwork_url = current?.signed_artwork_url
      if (updated.artwork_path) {
        try {
          signed_artwork_url = await fetchSignedUrl(updated.artwork_path, 'album-artwork', 3600)
        } catch { /* keep existing */ }
      }

      if (current && current.id === id) {
        usePlayerStore.setState({
          currentSong: {
            ...current,
            ...updated,
            signed_artwork_url: signed_artwork_url || current.signed_artwork_url,
          },
        })
      }

      // Also update in libraryStore songs list immediately
      const currentSongs = useLibraryStore.getState().songs
      if (currentSongs.length > 0) {
        useLibraryStore.getState().setSongs(
          currentSongs.map((s) => (s.id === id ? { ...s, ...updated, signed_artwork_url: signed_artwork_url || s.signed_artwork_url } : s))
        )
      }

      return updated
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['songs'] })
      qc.invalidateQueries({ queryKey: ['albums'] })
      toast.success('Track metadata updated!')
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : 'Failed to update song details'),
  })
}
