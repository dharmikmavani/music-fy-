import { create } from 'zustand'
import type { Song, Album, Playlist, Favourite, RecentlyPlayed } from '@/types'

export type SortOption = 'newest' | 'oldest' | 'alpha' | 'artist' | 'plays' | 'duration'
export type ViewMode = 'list' | 'album' | 'genre' | 'artist' | 'devotional'
export type QualityFilter = 'all' | 'atmos' | 'lossless'

interface LibraryStore {
  songs: Song[]
  albums: Album[]
  playlists: Playlist[]
  favourites: Favourite[]
  recentlyPlayed: RecentlyPlayed[]
  searchQuery: string
  selectedGenre: string
  viewMode: ViewMode
  qualityFilter: QualityFilter
  sortBy: SortOption
  isLoading: boolean
  
  setSongs: (songs: Song[]) => void
  setAlbums: (albums: Album[]) => void
  setPlaylists: (playlists: Playlist[]) => void
  setFavourites: (favs: Favourite[]) => void
  setRecentlyPlayed: (rp: RecentlyPlayed[]) => void
  setSearchQuery: (q: string) => void
  setSelectedGenre: (genre: string) => void
  setViewMode: (mode: ViewMode) => void
  setQualityFilter: (quality: QualityFilter) => void
  setSortBy: (sort: SortOption) => void
  setLoading: (loading: boolean) => void
  toggleFavourite: (songId: string, userId: string) => void
  addRecentlyPlayed: (rp: RecentlyPlayed) => void
  
  getFilteredSongs: () => Song[]
  getFavouriteSongs: () => Song[]
  getAvailableGenres: () => { name: string; count: number }[]
}

export const useLibraryStore = create<LibraryStore>((set, get) => ({
  songs: [],
  albums: [],
  playlists: [],
  favourites: [],
  recentlyPlayed: [],
  searchQuery: '',
  selectedGenre: 'all',
  viewMode: 'list',
  qualityFilter: 'all',
  sortBy: 'newest',
  isLoading: false,

  setSongs: (songs) => set({ songs: Array.isArray(songs) ? songs : [] }),
  setAlbums: (albums) => set({ albums: Array.isArray(albums) ? albums : [] }),
  setPlaylists: (playlists) => set({ playlists: Array.isArray(playlists) ? playlists : [] }),
  setFavourites: (favourites) => set({ favourites: Array.isArray(favourites) ? favourites : [] }),
  setRecentlyPlayed: (recentlyPlayed) => set({ recentlyPlayed: Array.isArray(recentlyPlayed) ? recentlyPlayed : [] }),
  setSearchQuery: (searchQuery) => set({ searchQuery: searchQuery || '' }),
  setSelectedGenre: (selectedGenre) => set({ selectedGenre: selectedGenre || 'all' }),
  setViewMode: (viewMode) => set({ viewMode: viewMode || 'list' }),
  setQualityFilter: (qualityFilter) => set({ qualityFilter: qualityFilter || 'all' }),
  setSortBy: (sortBy) => set({ sortBy: sortBy || 'newest' }),
  setLoading: (isLoading) => set({ isLoading: Boolean(isLoading) }),

  toggleFavourite: (songId, _userId) => {
    const favourites = get().favourites || []
    const exists = favourites.find((f) => f.song_id === songId)
    if (exists) {
      set({ favourites: favourites.filter((f) => f.song_id !== songId) })
    } else {
      const newFav: Favourite = {
        id: crypto.randomUUID(),
        user_id: _userId,
        song_id: songId,
        created_at: new Date().toISOString(),
      }
      set({ favourites: [...favourites, newFav] })
    }
  },

  addRecentlyPlayed: (rp) => {
    const { recentlyPlayed } = get()
    const existing = recentlyPlayed.find((r) => r.song_id === rp.song_id)
    if (existing) {
      set({
        recentlyPlayed: [
          { ...existing, played_at: rp.played_at, play_count: existing.play_count + 1 },
          ...recentlyPlayed.filter((r) => r.song_id !== rp.song_id),
        ].slice(0, 50),
      })
    } else {
      set({ recentlyPlayed: [rp, ...recentlyPlayed].slice(0, 50) })
    }
  },

  getAvailableGenres: () => {
    const { songs } = get()
    const genreMap: Record<string, number> = {}
    songs.forEach((s) => {
      const g = (s.genre || 'Soundtrack').trim()
      if (g) {
        genreMap[g] = (genreMap[g] || 0) + 1
      }
    })
    return Object.entries(genreMap)
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count)
  },

  getFilteredSongs: () => {
    const { songs, searchQuery, selectedGenre, qualityFilter, sortBy } = get()
    let filtered = songs

    // 1. Text search filter
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase()
      filtered = filtered.filter(
        (s) =>
          s.title.toLowerCase().includes(q) ||
          s.artist.toLowerCase().includes(q) ||
          (s.album?.title || '').toLowerCase().includes(q) ||
          (s.genre || '').toLowerCase().includes(q)
      )
    }

    // 2. Genre filter
    if (selectedGenre !== 'all') {
      const targetGenre = selectedGenre.toLowerCase()
      filtered = filtered.filter((s) => (s.genre || '').toLowerCase() === targetGenre)
    }

    // 3. Audio Quality filter
    if (qualityFilter === 'atmos') {
      filtered = filtered.filter((s) => s.is_dolby_atmos || s.is_spatial_audio)
    } else if (qualityFilter === 'lossless') {
      filtered = filtered.filter(
        (s) => s.quality_tier === 'lossless' || s.quality_tier === 'hi_res' || s.codec === 'flac' || s.codec === 'alac'
      )
    }

    // 4. Sorting
    return [...filtered].sort((a, b) => {
      switch (sortBy) {
        case 'newest': return new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
        case 'oldest': return new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
        case 'alpha': return a.title.localeCompare(b.title)
        case 'artist': return a.artist.localeCompare(b.artist)
        case 'plays': return (b.plays || 0) - (a.plays || 0)
        case 'duration': return (b.duration_seconds || 0) - (a.duration_seconds || 0)
        default: return 0
      }
    })
  },

  getFavouriteSongs: () => {
    const songs = get().songs || []
    const favourites = get().favourites || []
    const favIds = new Set(favourites.map((f) => f?.song_id).filter(Boolean))
    return songs.filter((s) => s?.id && favIds.has(s.id))
  },
}))
