import { useState, useMemo, useEffect } from 'react'
import { Disc3, Search, Sparkles, Globe, Film, Loader2 } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { useAlbums, useSongs } from '@/hooks/useSongs'
import { useLibraryStore } from '@/stores/libraryStore'
import { AlbumCard } from '@/components/library/AlbumCard'
import { AlbumCardSkeleton } from '@/components/ui/LoadingSkeleton'
import { StreamingAlbumModal } from '@/components/streaming/StreamingAlbumModal'
import { isDevotionalSong } from '@/lib/devotional'
import {
  getLiveAlbumsCatalog,
  searchStreamingAlbums,
  type StreamingAlbum,
} from '@/services/streamingImport'
import { LATEST_ALBUMS } from '@/data/curatedCharts'
import type { Album } from '@/types'

export function AlbumsPage() {
  const { data: dbAlbums, isLoading: isAlbumsLoading } = useAlbums()
  const { isLoading: isSongsLoading } = useSongs()
  const { songs } = useLibraryStore()

  const [searchQuery, setSearchQuery] = useState('')
  const [selectedGenre, setSelectedGenre] = useState('all')
  const [activeTab, setActiveTab] = useState<'worldwide' | 'all' | 'devotional'>('worldwide')
  const [worldRegion, setWorldRegion] = useState<'movie_albums' | 'albums_global'>('movie_albums')
  const [worldSearchResults, setWorldSearchResults] = useState<StreamingAlbum[]>([])
  const [isSearchingWorld, setIsSearchingWorld] = useState(false)
  const [selectedStreamingAlbum, setSelectedStreamingAlbum] = useState<StreamingAlbum | null>(null)

  const { data: liveWorldAlbums, isFetching: isWorldLoading } = useQuery({
    queryKey: ['albums-page-live', worldRegion],
    queryFn: () => getLiveAlbumsCatalog(worldRegion, 50),
    staleTime: 1000 * 60 * 10,
    placeholderData: LATEST_ALBUMS,
  })

  // Search worldwide movie, Bollywood, Punjabi & Global albums whenever searchQuery changes on Worldwide tab
  useEffect(() => {
    const q = searchQuery.trim()
    if (activeTab !== 'worldwide' || q.length < 2) {
      setWorldSearchResults([])
      setIsSearchingWorld(false)
      return
    }
    let mounted = true
    setIsSearchingWorld(true)
    const timer = setTimeout(async () => {
      try {
        const res = await searchStreamingAlbums(q)
        if (mounted) setWorldSearchResults(res)
      } catch {}
      finally {
        if (mounted) setIsSearchingWorld(false)
      }
    }, 350)
    return () => {
      mounted = false
      clearTimeout(timer)
    }
  }, [searchQuery, activeTab])

  // Combine DB albums with any dynamic albums extracted from songs
  const allAlbums: Album[] = useMemo(() => {
    const albumMap = new Map<string, Album>()

    if (dbAlbums) {
      dbAlbums.forEach((a) => {
        albumMap.set(a.title.toLowerCase(), a)
      })
    }

    songs.forEach((song) => {
      const albumTitle = song.album?.title || (song.album_id ? 'Album Release' : null)
      if (albumTitle) {
        const key = albumTitle.toLowerCase()
        if (!albumMap.has(key)) {
          albumMap.set(key, {
            id: song.album_id || `virtual_${albumTitle}`,
            title: albumTitle,
            artist: song.artist,
            description: null,
            artwork_path: song.artwork_path,
            artwork_url: song.artwork_url,
            signed_artwork_url: song.signed_artwork_url || song.artwork_url,
            release_year: song.release_year,
            genre: song.genre,
            total_duration: song.duration_seconds,
            created_by: song.uploaded_by,
            created_at: song.created_at,
            updated_at: song.updated_at,
            songs: [song],
            song_count: 1,
          })
        } else {
          const existing = albumMap.get(key)!
          if (!existing.songs) existing.songs = []
          if (!existing.songs.some((s) => s.id === song.id)) {
            existing.songs.push(song)
            existing.song_count = (existing.song_count || 0) + 1
          }
        }
      }
    })

    return Array.from(albumMap.values())
  }, [dbAlbums, songs])

  const isAlbumDevotional = (a: Album) => {
    return (
      (a.songs || []).some((s) => isDevotionalSong(s)) ||
      isDevotionalSong({ title: a.title, artist: a.artist, genre: a.genre } as any)
    )
  }

  const devotionalAlbums = useMemo(() => allAlbums.filter(isAlbumDevotional), [allAlbums])

  const availableGenres = useMemo(() => {
    const map: Record<string, number> = {}
    allAlbums.forEach((a) => {
      const g = (a.genre || 'Soundtrack').trim()
      if (g) map[g] = (map[g] || 0) + 1
    })
    return Object.entries(map).map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count)
  }, [allAlbums])

  const filteredAlbums = useMemo(() => {
    const baseList = activeTab === 'devotional' ? devotionalAlbums : allAlbums

    return baseList.filter((a) => {
      const matchesSearch =
        !searchQuery.trim() ||
        a.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
        a.artist.toLowerCase().includes(searchQuery.toLowerCase()) ||
        (a.genre || '').toLowerCase().includes(searchQuery.toLowerCase())

      const matchesGenre =
        selectedGenre === 'all' || (a.genre || '').toLowerCase() === selectedGenre.toLowerCase()

      return matchesSearch && matchesGenre
    })
  }, [allAlbums, devotionalAlbums, activeTab, searchQuery, selectedGenre])

  const displayedWorldAlbums =
    searchQuery.trim().length >= 2 && worldSearchResults.length > 0
      ? worldSearchResults
      : liveWorldAlbums && liveWorldAlbums.length > 0
      ? liveWorldAlbums
      : LATEST_ALBUMS

  const isLoading = isAlbumsLoading || isSongsLoading

  return (
    <div className="pb-32 space-y-6">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl md:text-3xl font-black text-brand-text tracking-tight">
            Movie Soundtracks &amp; Global Albums
          </h1>
          <p className="text-xs text-brand-muted mt-0.5">
            Explore Indian Bollywood/Regional Movies, Global Top Albums &amp; your Cloud Library across Apple Music, JioSaavn &amp; Deezer
          </p>
        </div>

        <Link
          to="/upload"
          className="flex items-center gap-2 bg-gradient-to-r from-[#fa2d48] to-[#fb5870] text-white font-bold text-xs px-4 py-2.5 rounded-2xl shadow-[0_2px_14px_rgba(250,45,72,0.4)] hover:brightness-110 active:scale-95 transition-all self-start sm:self-auto"
        >
          <Sparkles size={15} />
          <span>Add Music (Spotify · YT · Apple)</span>
        </Link>
      </div>

      {/* Category Switcher */}
      <div className="flex flex-wrap items-center gap-2 p-1 rounded-2xl bg-white/[0.04] border border-brand-border max-w-2xl">
        <button
          type="button"
          onClick={() => setActiveTab('worldwide')}
          className={`flex-1 min-w-[140px] py-2 px-3 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5 active:scale-95 ${
            activeTab === 'worldwide'
              ? 'bg-[#fa2d48] text-white shadow-[0_2px_10px_rgba(250,45,72,0.4)]'
              : 'text-brand-muted hover:text-brand-text'
          }`}
        >
          <Globe size={14} />
          <span>Movies &amp; Global 2026</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('all')}
          className={`flex-1 min-w-[130px] py-2 px-3 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5 active:scale-95 ${
            activeTab === 'all'
              ? 'bg-[#fa2d48] text-white shadow-[0_2px_10px_rgba(250,45,72,0.4)]'
              : 'text-brand-muted hover:text-brand-text'
          }`}
        >
          <Disc3 size={14} />
          <span>Cloud ({allAlbums.length})</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('devotional')}
          className={`flex-1 min-w-[130px] py-2 px-3 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5 active:scale-95 ${
            activeTab === 'devotional'
              ? 'bg-gradient-to-r from-amber-500 to-red-500 text-white shadow-[0_2px_12px_rgba(245,158,11,0.4)]'
              : 'text-amber-400 hover:text-amber-300'
          }`}
        >
          <Disc3 size={13} />
          <span>Bhakti ({devotionalAlbums.length})</span>
        </button>
      </div>

      {/* Region Sub-Switcher for Worldwide & Movies */}
      {activeTab === 'worldwide' && (
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setWorldRegion('movie_albums')}
            className={`px-3.5 py-1.5 rounded-full text-xs font-bold transition-all flex items-center gap-1.5 ${
              worldRegion === 'movie_albums'
                ? 'bg-white text-black shadow-sm'
                : 'bg-brand-card text-brand-muted border border-brand-border hover:text-brand-text'
            }`}
          >
            <Film size={13} />
            <span>Indian Movies &amp; Albums</span>
          </button>
          <button
            type="button"
            onClick={() => setWorldRegion('albums_global')}
            className={`px-3.5 py-1.5 rounded-full text-xs font-bold transition-all flex items-center gap-1.5 ${
              worldRegion === 'albums_global'
                ? 'bg-white text-black shadow-sm'
                : 'bg-brand-card text-brand-muted border border-brand-border hover:text-brand-text'
            }`}
          >
            <Globe size={13} />
            <span>Global Albums &amp; Hollywood OSTs</span>
          </button>
          {(isWorldLoading || isSearchingWorld) && (
            <span className="inline-flex items-center gap-1.5 text-xs text-[#fa2d48] font-semibold">
              <Loader2 size={13} className="animate-spin" /> Syncing live releases...
            </span>
          )}
        </div>
      )}

      {/* Genre Filter Pills for Cloud Library */}
      {activeTab !== 'worldwide' && availableGenres.length > 0 && (
        <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-none">
          <button
            type="button"
            onClick={() => setSelectedGenre('all')}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap transition-all ${
              selectedGenre === 'all'
                ? 'bg-white text-black font-bold shadow-md'
                : 'bg-white/[0.04] text-white/70 hover:bg-white/[0.08] hover:text-white border border-white/5'
            }`}
          >
            All Genres ({allAlbums.length})
          </button>

          {availableGenres.map(({ name, count }) => (
            <button
              key={name}
              type="button"
              onClick={() => setSelectedGenre(name)}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap transition-all flex items-center gap-1.5 ${
                selectedGenre.toLowerCase() === name.toLowerCase()
                  ? 'bg-[#fa2d48] text-white font-bold shadow-[0_2px_10px_rgba(250,45,72,0.35)]'
                  : 'bg-white/[0.04] text-white/70 hover:bg-white/[0.08] hover:text-white border border-white/5'
              }`}
            >
              <span>{name}</span>
              <span className={`text-[10px] px-1.5 py-0.2 rounded-full ${
                selectedGenre.toLowerCase() === name.toLowerCase() ? 'bg-black/25 text-white' : 'bg-white/10 text-white/50'
              }`}>
                {count}
              </span>
            </button>
          ))}
        </div>
      )}

      {/* Search Toolbar */}
      <div className="relative max-w-lg">
        <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-brand-muted" />
        <input
          type="text"
          placeholder={
            activeTab === 'worldwide'
              ? 'Search any Indian Movie, Bollywood, Hollywood, Global Album...'
              : 'Filter your library albums by title, artist, genre...'
          }
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          className="w-full pl-10 pr-4 py-3 rounded-2xl bg-brand-card backdrop-blur-2xl border border-brand-border text-sm text-brand-text placeholder:text-brand-muted/60 focus:outline-none focus:border-[#fa2d48]/50 transition-all shadow-sm"
        />
      </div>

      {/* Content */}
      {activeTab === 'worldwide' ? (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
          {displayedWorldAlbums.map((album) => (
            <div
              key={album.id}
              onClick={() => setSelectedStreamingAlbum(album)}
              className="glass rounded-2xl p-2.5 border border-brand-border/60 hover:border-[#fa2d48]/50 transition-all cursor-pointer group shadow-sm hover:shadow-xl"
            >
              <div className="relative aspect-square rounded-xl overflow-hidden mb-2.5 bg-neutral-900 border border-white/10">
                <img
                  src={album.artworkUrl || '/apple-touch-icon.png'}
                  alt={album.title}
                  className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                  loading="lazy"
                />
                <div className="absolute top-2 right-2 px-1.5 py-0.5 rounded-md bg-black/75 backdrop-blur-md text-[9.5px] font-bold text-white border border-white/15">
                  {album.year} · {album.source === 'saavn' ? 'Movie/IN' : 'Apple'}
                </div>
              </div>
              <h4 className="font-bold text-xs sm:text-sm text-brand-text truncate group-hover:text-[#fa2d48] transition-colors">
                {album.title}
              </h4>
              <p className="text-[11px] text-brand-muted truncate mt-0.5">
                {album.artist} · {album.trackCount} Tracks
              </p>
            </div>
          ))}
        </div>
      ) : isLoading ? (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-5">
          {Array.from({ length: 10 }).map((_, i) => <AlbumCardSkeleton key={i} />)}
        </div>
      ) : filteredAlbums.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-24 text-brand-muted gap-3 glass rounded-3xl border border-white/5">
          <Disc3 size={56} className="opacity-40 text-[#fa2d48]" />
          <p className="font-semibold text-brand-text text-base">
            {searchQuery || selectedGenre !== 'all' ? 'No albums match your filter' : 'No albums in cloud library yet'}
          </p>
          <p className="text-xs text-brand-muted">
            Open "Movies & Global 2026" tab above to save full movie albums in 1 tap
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-5">
          {filteredAlbums.map((album) => <AlbumCard key={album.id} album={album} />)}
        </div>
      )}

      <StreamingAlbumModal
        album={selectedStreamingAlbum}
        onClose={() => setSelectedStreamingAlbum(null)}
      />
    </div>
  )
}
