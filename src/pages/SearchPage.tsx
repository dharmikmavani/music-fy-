import { useState, useDeferredValue, useEffect } from 'react'
import {
  Search, X, Link as LinkIcon, Sparkles, Loader2, Plus, Check,
  Globe, Mic2, Disc3, Music2, Play, ArrowRight, ShieldCheck,
  Flame, Zap, Film, Radio
} from 'lucide-react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { useSongs, useAlbums } from '@/hooks/useSongs'
import { useLibraryStore } from '@/stores/libraryStore'
import { useShallow } from 'zustand/react/shallow'
import { usePlayerStore } from '@/stores/playerStore'
import { SongRow } from '@/components/library/SongRow'
import { AlbumCard } from '@/components/library/AlbumCard'
import { StreamingAlbumModal } from '@/components/streaming/StreamingAlbumModal'
import {
  searchStreamingMusic,
  searchWorldwideArtists,
  searchStreamingAlbums,
  getLiveCharts,
  getLiveAlbumsCatalog,
  parseStreamingLink,
  addSongToMusicCloud,
  streamingTrackToSong,
  type StreamingTrack,
  type StreamingArtist,
  type StreamingAlbum,
  type ChartType,
} from '@/services/streamingImport'
import {
  TOP_CHARTS_INDIA,
  PUNJABI_HITS,
  HIPHOP_INDIA,
  GLOBAL_TOP_HITS,
  LATEST_ALBUMS
} from '@/data/curatedCharts'
import { toast } from 'react-hot-toast'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { formatDuration } from '@/lib/utils'
import type { Song, Album } from '@/types'

const POPULAR_SEARCHES = [
  'Arijit Singh',
  'Diljit Dosanjh',
  'Shiv Tandav Stotram',
  'Hanuman Chalisa',
  'Taylor Swift',
  'Kinjal Dave',
  'Shreya Ghoshal',
  'Kesariya',
  'Pujya Rameshbhai Oza',
]

export function SearchPage() {
  const qc = useQueryClient()
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const [query, setQuery] = useState(() => searchParams.get('q') || '')
  const deferredQuery = useDeferredValue(query)
  useSongs()
  useAlbums()
  const { songs: localSongs, albums: localAlbums } = useLibraryStore()
  const { playSong, playQueue } = usePlayerStore(
    useShallow((s) => ({ playSong: s.playSong, playQueue: s.playQueue }))
  )

  // Worldwide live results
  const [worldwideSongs, setWorldwideSongs] = useState<StreamingTrack[]>([])
  const [worldwideArtists, setWorldwideArtists] = useState<StreamingArtist[]>([])
  const [worldwideAlbums, setWorldwideAlbums] = useState<StreamingAlbum[]>([])
  const [isWorldwideLoading, setIsWorldwideLoading] = useState(false)

  // Fast link import
  const [isImportingLink, setIsImportingLink] = useState(false)
  const [importedTrack, setImportedTrack] = useState<StreamingTrack | null>(null)

  // Track add states & live chart states
  const [addingId, setAddingId] = useState<string | null>(null)
  const [addedIds, setAddedIds] = useState<Set<string>>(new Set())
  const [sourceFilter, setSourceFilter] = useState<'all' | 'youtube' | 'apple' | 'saavn' | 'spotify'>('all')
  const [exploreCategory, setExploreCategory] = useState<'india_top' | 'global_top' | 'latest_2026' | 'punjabi' | 'hiphop_india' | 'latest_albums'>('india_top')
  const [chartLimit, setChartLimit] = useState<10 | 50 | 100>(50)
  const [albumRegion, setAlbumRegion] = useState<'movie_albums' | 'albums_global'>('movie_albums')
  const [selectedAlbum, setSelectedAlbum] = useState<StreamingAlbum | null>(null)

  const activeChartType: ChartType =
    exploreCategory === 'global_top'
      ? 'global_top'
      : exploreCategory === 'latest_2026'
      ? 'latest_2026'
      : exploreCategory === 'punjabi'
      ? 'punjabi'
      : exploreCategory === 'hiphop_india'
      ? 'hiphop'
      : 'india_top'

  const chartFallbackMap: Record<string, StreamingTrack[]> = {
    india_top: TOP_CHARTS_INDIA,
    punjabi: PUNJABI_HITS,
    hiphop_india: HIPHOP_INDIA,
    global_top: GLOBAL_TOP_HITS,
    latest_2026: TOP_CHARTS_INDIA,
  }

  const { data: liveExploreTracks, isFetching: isChartFetching } = useQuery({
    queryKey: ['search-live-chart', activeChartType],
    queryFn: () => getLiveCharts(activeChartType, 100),
    enabled: exploreCategory !== 'latest_albums',
    staleTime: 1000 * 60 * 10,
    placeholderData: chartFallbackMap[exploreCategory] || TOP_CHARTS_INDIA,
  })

  const { data: liveExploreAlbums, isFetching: isAlbumsFetching } = useQuery({
    queryKey: ['search-live-albums', albumRegion],
    queryFn: () => getLiveAlbumsCatalog(albumRegion, 50),
    enabled: exploreCategory === 'latest_albums',
    staleTime: 1000 * 60 * 10,
    placeholderData: LATEST_ALBUMS,
  })

  const displayedExploreTracks = (liveExploreTracks && liveExploreTracks.length > 0
    ? liveExploreTracks
    : chartFallbackMap[exploreCategory] || TOP_CHARTS_INDIA
  ).slice(0, chartLimit)

  const displayedExploreAlbums =
    liveExploreAlbums && liveExploreAlbums.length > 0 ? liveExploreAlbums : LATEST_ALBUMS

  const isLink =
    query.startsWith('http://') ||
    query.startsWith('https://') ||
    query.includes('spotify.com') ||
    query.includes('youtube.com') ||
    query.includes('youtu.be') ||
    query.includes('music.apple.com') ||
    query.includes('jiosaavn.com')

  // Import link pasted into search
  const handleImportPastedLink = async () => {
    const seqAtStart = usePlayerStore.getState().playActionSeq
    setIsImportingLink(true)
    try {
      const track = await parseStreamingLink(query.trim())
      if (!track) {
        toast.error('Could not extract track from this link.')
        return
      }
      const saved = await addSongToMusicCloud(track)
      setImportedTrack(track)
      qc.invalidateQueries({ queryKey: ['songs'] })
      qc.invalidateQueries({ queryKey: ['albums'] })
      if (saved && usePlayerStore.getState().playActionSeq === seqAtStart) {
        playSong({
          ...saved,
          signed_artwork_url: saved.artwork_url || track.artworkUrl,
        })
      }
      toast.success(`"${track.title}" added to library!`)
      setQuery('')
    } catch (err: any) {
      toast.error(err.message || 'Failed to add link.')
    } finally {
      setIsImportingLink(false)
    }
  }

  // Worldwide Search Debounce
  useEffect(() => {
    const q = deferredQuery.trim()
    if (!q || isLink || q.length < 2) {
      setWorldwideSongs([])
      setWorldwideArtists([])
      setWorldwideAlbums([])
      setIsWorldwideLoading(false)
      return
    }

    let isMounted = true
    setIsWorldwideLoading(true)

    const timer = setTimeout(async () => {
      try {
        const [songsRes, artistsRes, albumsRes] = await Promise.allSettled([
          searchStreamingMusic(q),
          searchWorldwideArtists(q),
          searchStreamingAlbums(q),
        ])

        if (isMounted) {
          if (songsRes.status === 'fulfilled') setWorldwideSongs(songsRes.value)
          if (artistsRes.status === 'fulfilled') setWorldwideArtists(artistsRes.value)
          if (albumsRes.status === 'fulfilled') setWorldwideAlbums(albumsRes.value)
        }
      } catch (err) {
        console.error('Worldwide search error:', err)
      } finally {
        if (isMounted) setIsWorldwideLoading(false)
      }
    }, 350)

    return () => {
      isMounted = false
      clearTimeout(timer)
    }
  }, [deferredQuery, isLink])

  const q = deferredQuery.toLowerCase().trim()

  // Local matches
  const filteredLocalSongs = q && !isLink
    ? localSongs.filter((s) =>
        s.title.toLowerCase().includes(q) ||
        s.artist.toLowerCase().includes(q) ||
        (s.album?.title || '').toLowerCase().includes(q) ||
        (s.genre || '').toLowerCase().includes(q)
      )
    : []

  const filteredLocalAlbums = q && !isLink
    ? localAlbums.filter((a) =>
        a.title.toLowerCase().includes(q) || a.artist.toLowerCase().includes(q)
      )
    : []

  // Determine which chart list the track belongs to (for building the queue)
  const findChartListForTrack = (track: StreamingTrack): StreamingTrack[] => {
    if (displayedExploreTracks.some((t) => t.id === track.id)) return displayedExploreTracks
    if (TOP_CHARTS_INDIA.some(t => t.id === track.id)) return TOP_CHARTS_INDIA
    if (PUNJABI_HITS.some(t => t.id === track.id)) return PUNJABI_HITS
    if (HIPHOP_INDIA.some(t => t.id === track.id)) return HIPHOP_INDIA
    if (GLOBAL_TOP_HITS.some(t => t.id === track.id)) return GLOBAL_TOP_HITS
    return []
  }

  // Play a worldwide streaming track IMMEDIATELY (MusicPlayer auto-resolves YouTube → 320kbps MP4 safely without click race!)
  const handlePlayWorldwideTrack = (track: StreamingTrack) => {
    const playableSong = streamingTrackToSong(track)

    const filteredWorldwide =
      sourceFilter === 'all'
        ? worldwideSongs
        : worldwideSongs.filter((t) => t.source === sourceFilter)

    // Build queue from: 1) active worldwide search list, 2) curated chart, or 3) single track
    const sourceList: StreamingTrack[] =
      filteredWorldwide.length > 0
        ? filteredWorldwide
        : worldwideSongs.length > 0
        ? worldwideSongs
        : findChartListForTrack(track)

    if (sourceList.length === 0) {
      playSong(playableSong, [playableSong])
      return
    }

    const queue: Song[] = sourceList.map((t) => streamingTrackToSong(t))
    playSong(playableSong, queue)
  }

  // Add individual track to Cloud
  const handleAddTrack = async (track: StreamingTrack) => {
    if (addedIds.has(track.id)) return
    setAddingId(track.id)
    try {
      await addSongToMusicCloud(track)
      setAddedIds((prev) => new Set(prev).add(track.id))
      qc.invalidateQueries({ queryKey: ['songs'] })
      toast.success(`"${track.title}" added to your Cloud Library!`)
    } catch (err: any) {
      toast.error(err.message || 'Failed to add song')
    } finally {
      setAddingId(null)
    }
  }

  return (
    <div className="pb-36 space-y-6">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <span className="w-2 h-2 rounded-full bg-[#fa2d48] animate-ping" />
            <span className="text-[11px] font-bold uppercase tracking-wider text-[#fa2d48]">
              All-Over Worldwide Search
            </span>
          </div>
          <h1 className="text-2xl md:text-3xl font-black text-brand-text tracking-tight">Search Worldwide Music</h1>
          <p className="text-xs text-brand-muted mt-0.5">Find any song, artist, album across the globe or paste any music link</p>
        </div>

        <Link
          to="/upload"
          className="flex items-center gap-2 bg-[#fa2d48] text-white font-bold text-xs px-4 py-2.5 rounded-2xl shadow-[0_2px_14px_rgba(250,45,72,0.4)] hover:brightness-110 active:scale-95 transition-all self-start sm:self-auto"
        >
          <Sparkles size={14} />
          <span>Paste Music Link (Spotify · YT · Apple)</span>
        </Link>
      </div>

      {/* Main Search Bar */}
      <div className="relative">
        <Search size={22} className="absolute left-4 top-1/2 -translate-y-1/2 text-brand-muted" />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search any song, artist worldwide, or paste Spotify / YT Music / Apple link..."
          autoFocus
          className="w-full bg-white dark:bg-white/[0.06] backdrop-blur-2xl border border-brand-border rounded-3xl pl-12 pr-12 py-4 text-brand-text placeholder:text-brand-muted/60 focus:outline-none focus:border-[#fa2d48]/60 focus:ring-2 focus:ring-[#fa2d48]/25 text-sm md:text-base font-medium transition-all shadow-md"
        />
        {isWorldwideLoading ? (
          <div className="absolute right-4 top-1/2 -translate-y-1/2">
            <Loader2 size={18} className="animate-spin text-[#fa2d48]" />
          </div>
        ) : query ? (
          <button onClick={() => setQuery('')} className="absolute right-4 top-1/2 -translate-y-1/2 text-brand-muted hover:text-brand-text p-1">
            <X size={18} />
          </button>
        ) : null}
      </div>

      {/* TRENDING QUICK SEARCH TAGS (When query is empty) */}
      {!q && !isLink && (
        <div className="space-y-3">
          <div className="flex items-center gap-1.5 text-xs text-brand-muted font-bold">
            <Sparkles size={14} className="text-[#fa2d48]" />
            <span>Popular Searches:</span>
          </div>
          <div className="flex flex-wrap gap-2">
            {POPULAR_SEARCHES.map((term) => (
              <button
                key={term}
                onClick={() => setQuery(term)}
                className="px-3.5 py-1.5 rounded-full bg-black/5 dark:bg-white/[0.05] hover:bg-[#fa2d48]/20 border border-brand-border hover:border-[#fa2d48]/40 text-xs font-semibold text-brand-text transition-all active:scale-95 shadow-sm"
              >
                {term}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* STREAMING LINK DETECTED BANNER */}
      {isLink && (
        <div className="p-5 rounded-3xl bg-gradient-to-r from-[#fa2d48]/20 via-purple-600/15 to-black/40 border-2 border-[#fa2d48]/40 shadow-xl space-y-3 animate-in fade-in slide-in-from-top-2">
          <div className="flex items-center gap-2 text-xs font-bold text-[#fa2d48] uppercase tracking-wider">
            <LinkIcon size={16} />
            <span>Streaming Link Detected</span>
          </div>
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <p className="text-sm font-bold text-brand-text">Add track from this link to your library?</p>
              <p className="text-xs text-brand-muted truncate max-w-xl font-mono">{query}</p>
            </div>
            <button
              type="button"
              onClick={handleImportPastedLink}
              disabled={isImportingLink}
              className="px-5 py-2.5 rounded-xl bg-[#fa2d48] text-white font-bold text-xs flex items-center justify-center gap-2 shadow-[0_4px_16px_rgba(250,45,72,0.4)] active:scale-95 transition-all flex-shrink-0"
            >
              {isImportingLink ? (
                <>
                  <Loader2 size={16} className="animate-spin" />
                  <span>Adding to Music-fy...</span>
                </>
              ) : (
                <>
                  <Plus size={16} />
                  <span>+ Add to My Cloud</span>
                </>
              )}
            </button>
          </div>
        </div>
      )}

      {/* SUCCESS CONFIRMATION */}
      {importedTrack && (
        <div className="p-4 rounded-2xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-between gap-3 animate-in fade-in">
          <div className="flex items-center gap-3 min-w-0">
            <img src={importedTrack.artworkUrl} alt={importedTrack.title} className="w-12 h-12 rounded-xl object-cover border border-emerald-500/40 flex-shrink-0" />
            <div className="min-w-0">
              <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-emerald-500"><Check size={11} /> Added to Cloud</span>
              <p className="text-sm font-bold text-brand-text truncate">{importedTrack.title}</p>
              <p className="text-xs text-brand-muted truncate">{importedTrack.artist}</p>
            </div>
          </div>
          <Link to="/songs" className="px-3.5 py-1.5 rounded-xl bg-[#fa2d48] text-white font-bold text-xs flex items-center gap-1 shadow-md hover:scale-105 active:scale-95 transition-all flex-shrink-0">
            <span>View Library</span>
          </Link>
        </div>
      )}

      {/* IN YOUR CLOUD LIBRARY MATCHES (Surface immediately above online search!) */}
      {filteredLocalSongs.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-base font-bold text-brand-text flex items-center gap-2">
            <Music2 size={18} className="text-[#fa2d48]" />
            <span>In Your Cloud Library ({filteredLocalSongs.length})</span>
          </h2>
          <div className="glass rounded-2xl border border-brand-border/50 divide-y divide-white/5 relative">
            {filteredLocalSongs.map((song, i) => (
              <SongRow key={song.id} song={song} index={i} queue={filteredLocalSongs} showAlbum />
            ))}
          </div>
        </section>
      )}

      {filteredLocalAlbums.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-base font-bold text-brand-text flex items-center gap-2">
            <Disc3 size={18} className="text-[#fa2d48]" />
            <span>Albums In Your Library ({filteredLocalAlbums.length})</span>
          </h2>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4">
            {filteredLocalAlbums.map((album) => <AlbumCard key={album.id} album={album as Album} />)}
          </div>
        </section>
      )}

      {/* EMPTY SEARCH NOTICE */}
      {q.length >= 2 && !isLink && !isWorldwideLoading && worldwideSongs.length === 0 && filteredLocalSongs.length === 0 && worldwideArtists.length === 0 && worldwideAlbums.length === 0 && (
        <div className="glass rounded-3xl p-8 text-center border border-brand-border/60 space-y-2">
          <p className="text-sm font-bold text-brand-text">No songs matched "{deferredQuery.trim()}"</p>
          <p className="text-xs text-brand-muted">Check spelling or try searching song title + singer name.</p>
        </div>
      )}

      {/* WORLDWIDE ARTISTS RESULTS */}
      {worldwideArtists.length > 0 && (
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-brand-text flex items-center gap-2">
              <Mic2 size={18} className="text-[#fa2d48]" />
              <span>Worldwide Artists ({worldwideArtists.length})</span>
            </h2>
            <span className="text-xs text-brand-muted">Click to view full discography</span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3">
            {worldwideArtists.map((artist) => (
              <div
                key={artist.id}
                onClick={() => navigate(`/artists?artist=${encodeURIComponent(artist.name)}`)}
                className="glass rounded-2xl p-3 border border-brand-border/60 hover:border-[#fa2d48]/50 transition-all cursor-pointer group text-center flex flex-col items-center"
              >
                <div className="relative w-20 h-20 rounded-full overflow-hidden mb-2.5 border-2 border-brand-border group-hover:border-[#fa2d48] shadow-md transition-all">
                  <img src={artist.artworkUrl} alt={artist.name} className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300" />
                </div>
                <h4 className="font-bold text-xs text-brand-text truncate max-w-full group-hover:text-[#fa2d48] transition-colors">{artist.name}</h4>
                <p className="text-[10px] text-brand-muted truncate max-w-full">{artist.genre}</p>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* ALL OVER SONGS (WORLDWIDE 320 KBPS FULL LENGTH) */}
      {worldwideSongs.length > 0 && (
        <section className="space-y-3">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <div>
              <h2 className="text-base font-bold text-brand-text flex items-center gap-2">
                <Globe size={18} className="text-[#fa2d48]" />
                <span>All-Over Songs Across the World ({worldwideSongs.length})</span>
              </h2>
              <span className="text-xs text-brand-muted">YouTube Music · Apple Music · JioSaavn · Spotify · Full Duration</span>
            </div>
          </div>

          {/* Source Tabs: All | YouTube Music | Apple Music | JioSaavn | Spotify */}
          <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-none">
            <button
              onClick={() => setSourceFilter('all')}
              className={`px-3 py-1 rounded-full text-xs font-bold transition-all active:scale-95 whitespace-nowrap ${
                sourceFilter === 'all'
                  ? 'bg-[#fa2d48] text-white shadow-[0_2px_10px_rgba(250,45,72,0.4)]'
                  : 'bg-black/5 dark:bg-white/5 text-brand-muted hover:text-brand-text border border-brand-border'
              }`}
            >
              All Sources ({worldwideSongs.length})
            </button>
            <button
              onClick={() => setSourceFilter('youtube')}
              className={`px-3 py-1 rounded-full text-xs font-bold transition-all active:scale-95 flex items-center gap-1.5 whitespace-nowrap ${
                sourceFilter === 'youtube'
                  ? 'bg-red-600 text-white shadow-[0_2px_12px_rgba(220,38,38,0.5)]'
                  : 'bg-red-600/15 text-red-500 border border-red-500/30 hover:bg-red-600/25'
              }`}
            >
              <Play size={11} fill="currentColor" /> YouTube Music ({worldwideSongs.filter((s) => s.source === 'youtube').length})
            </button>
            <button
              onClick={() => setSourceFilter('apple')}
              className={`px-3 py-1 rounded-full text-xs font-bold transition-all active:scale-95 flex items-center gap-1.5 whitespace-nowrap ${
                sourceFilter === 'apple'
                  ? 'bg-[#fa2d48] text-white shadow-[0_2px_12px_rgba(250,45,72,0.5)]'
                  : 'bg-[#fa2d48]/15 text-[#fa2d48] border border-[#fa2d48]/30 hover:bg-[#fa2d48]/25'
              }`}
            >
              <Disc3 size={12} /> Apple Music ({worldwideSongs.filter((s) => s.source === 'apple').length})
            </button>
            <button
              onClick={() => setSourceFilter('saavn')}
              className={`px-3 py-1 rounded-full text-xs font-bold transition-all active:scale-95 flex items-center gap-1.5 whitespace-nowrap ${
                sourceFilter === 'saavn'
                  ? 'bg-teal-600 text-white shadow-[0_2px_12px_rgba(13,148,136,0.5)]'
                  : 'bg-teal-600/15 text-teal-500 border border-teal-500/30 hover:bg-teal-600/25'
              }`}
            >
              <Music2 size={12} /> JioSaavn 320k ({worldwideSongs.filter((s) => s.source === 'saavn').length})
            </button>
            <button
              onClick={() => setSourceFilter('spotify')}
              className={`px-3 py-1 rounded-full text-xs font-bold transition-all active:scale-95 flex items-center gap-1.5 whitespace-nowrap ${
                sourceFilter === 'spotify'
                  ? 'bg-[#1db954] text-white shadow-[0_2px_12px_rgba(29,185,84,0.5)]'
                  : 'bg-[#1db954]/15 text-[#1db954] border border-[#1db954]/30 hover:bg-[#1db954]/25'
              }`}
            >
              <Radio size={12} /> Spotify ({worldwideSongs.filter((s) => s.source === 'spotify').length})
            </button>
          </div>

          <div className="glass rounded-3xl border border-brand-border/60 divide-y divide-white/5 overflow-hidden">
            {worldwideSongs
              .filter((track) => sourceFilter === 'all' || track.source === sourceFilter)
              .map((track, i) => {
                const isAdded = addedIds.has(track.id)
                const isAdding = addingId === track.id

                return (
                  <div
                    key={track.id}
                    className="flex items-center gap-3 p-3 hover:bg-black/5 dark:hover:bg-white/[0.04] transition-all cursor-pointer group"
                    onClick={() => handlePlayWorldwideTrack(track)}
                  >
                    <span className="w-6 text-center text-xs text-brand-muted tabular-nums group-hover:hidden">
                      {i + 1}
                    </span>
                    <button className="w-6 hidden group-hover:flex items-center justify-center text-[#fa2d48]">
                      <Play size={15} fill="currentColor" />
                    </button>

                    <img src={track.artworkUrl} alt={track.title} className="w-11 h-11 rounded-xl object-cover border border-brand-border flex-shrink-0" />

                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-bold text-brand-text truncate group-hover:text-[#fa2d48] transition-colors">{track.title}</p>
                      <p className="text-xs text-brand-muted truncate">{track.artist} · {track.album}</p>
                    </div>

                    {track.source === 'youtube' && (
                      <span className="text-[9.5px] font-bold px-2 py-0.5 rounded-full bg-red-600/20 text-red-500 border border-red-500/30 hidden sm:inline-flex items-center gap-1">
                        <Play size={9} fill="currentColor" /> YT Music
                      </span>
                    )}
                    {track.source === 'apple' && (
                      <span className="text-[9.5px] font-bold px-2 py-0.5 rounded-full bg-[#fa2d48]/20 text-[#fa2d48] border border-[#fa2d48]/30 hidden sm:inline-flex items-center gap-1">
                        <Disc3 size={10} /> Apple
                      </span>
                    )}
                    {track.source === 'saavn' && (
                      <span className="text-[9.5px] font-bold px-2 py-0.5 rounded-full bg-teal-500/20 text-teal-500 border border-teal-500/30 hidden sm:inline-flex items-center gap-1">
                        <Music2 size={10} /> 320 Kbps
                      </span>
                    )}
                    {track.source === 'spotify' && (
                      <span className="text-[9.5px] font-bold px-2 py-0.5 rounded-full bg-[#1db954]/20 text-[#1db954] border border-[#1db954]/30 hidden sm:inline-flex items-center gap-1">
                        <Radio size={10} /> Spotify
                      </span>
                    )}

                    <span className="text-xs text-brand-muted tabular-nums hidden sm:block">
                      {formatDuration(track.durationSeconds)}
                    </span>

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation()
                        handleAddTrack(track)
                      }}
                      disabled={isAdded || isAdding}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all flex-shrink-0 ${
                        isAdded
                          ? 'bg-emerald-500/15 text-emerald-500 border border-emerald-500/30'
                          : 'bg-black/5 dark:bg-white/10 hover:bg-[#fa2d48] text-brand-text hover:text-white hover:border-[#fa2d48] border border-brand-border active:scale-95'
                      }`}
                    >
                      {isAdding ? (
                        <span className="inline-flex items-center gap-1">
                          <Loader2 size={13} className="animate-spin" />
                          <span className="hidden sm:inline">Adding</span>
                        </span>
                      ) : isAdded ? (
                        <span className="inline-flex items-center gap-1">
                          <Check size={13} />
                          <span className="hidden sm:inline">In Cloud</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1">
                          <Plus size={13} />
                          <span>+ Add</span>
                        </span>
                      )}
                    </button>
                  </div>
                )
              })}
          </div>
        </section>
      )}

      {/* WORLDWIDE ALBUMS */}
      {worldwideAlbums.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-base font-bold text-brand-text flex items-center gap-2">
            <Disc3 size={18} className="text-[#fa2d48]" />
            <span>Worldwide Albums ({worldwideAlbums.length})</span>
          </h2>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3">
            {worldwideAlbums.map((album) => (
              <div
                key={album.id}
                onClick={() => setSelectedAlbum(album)}
                className="glass rounded-2xl p-2.5 border border-brand-border/60 hover:border-[#fa2d48]/50 transition-all cursor-pointer group"
              >
                <div className="relative aspect-square rounded-xl overflow-hidden mb-2 shadow-md">
                  <img src={album.artworkUrl} alt={album.title} className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300" />
                  <div className="absolute top-1.5 right-1.5 px-1.5 py-0.5 rounded-md bg-black/70 text-[9px] font-bold text-white border border-white/15">
                    {album.year}
                  </div>
                </div>
                <h4 className="font-bold text-xs text-brand-text truncate group-hover:text-[#fa2d48] transition-colors">{album.title}</h4>
                <p className="text-[10px] text-brand-muted truncate">{album.artist} · {album.source === 'saavn' ? 'Movie/IN' : 'Apple'}</p>
              </div>
            ))}
          </div>
        </section>
      )}

      <StreamingAlbumModal album={selectedAlbum} onClose={() => setSelectedAlbum(null)} />
      {!q && !isLink && (
        <section className="space-y-5 pt-2 animate-in fade-in duration-300">
          {/* Section Header + Top 10 / 50 / 100 Selector */}
          <div className="flex items-center justify-between flex-wrap gap-3">
            <div>
              <div className="flex items-center gap-1.5 text-xs text-[#fa2d48] font-bold uppercase tracking-wider">
                <Sparkles size={14} />
                <span>Live Auto-Updating 2026 Apple Music &amp; JioSaavn Charts</span>
                {(isChartFetching || isAlbumsFetching) && <Loader2 size={12} className="animate-spin" />}
              </div>
              <h2 className="text-xl md:text-2xl font-black text-brand-text tracking-tight mt-0.5">
                Top Charts, 2026 Releases &amp; Movie Albums
              </h2>
            </div>

            {exploreCategory !== 'latest_albums' ? (
              <div className="flex items-center gap-2">
                <div className="inline-flex items-center p-0.5 rounded-full bg-brand-card border border-brand-border">
                  {([10, 50, 100] as const).map((tier) => (
                    <button
                      key={tier}
                      type="button"
                      onClick={() => setChartLimit(tier)}
                      className={`px-2.5 py-1 rounded-full text-[11px] font-black transition-all ${
                        chartLimit === tier
                          ? 'bg-[#fa2d48] text-white shadow-sm'
                          : 'text-brand-muted hover:text-brand-text'
                      }`}
                    >
                      Top {tier}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    playQueue(displayedExploreTracks.map((t) => streamingTrackToSong(t)), 0)
                    toast.success(`Playing Top ${displayedExploreTracks.length} Chart`)
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-[#fa2d48] text-white text-xs font-bold shadow-[0_2px_12px_rgba(250,45,72,0.4)] hover:brightness-110 active:scale-95 transition-all"
                >
                  <Play size={12} fill="currentColor" /> Play
                </button>
              </div>
            ) : (
              <div className="inline-flex items-center p-0.5 rounded-full bg-brand-card border border-brand-border">
                <button
                  type="button"
                  onClick={() => setAlbumRegion('movie_albums')}
                  className={`inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-bold transition-all ${
                    albumRegion === 'movie_albums' ? 'bg-emerald-600 text-white' : 'text-brand-muted hover:text-brand-text'
                  }`}
                >
                  <Film size={12} /> India &amp; Movies
                </button>
                <button
                  type="button"
                  onClick={() => setAlbumRegion('albums_global')}
                  className={`inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-bold transition-all ${
                    albumRegion === 'albums_global' ? 'bg-emerald-600 text-white' : 'text-brand-muted hover:text-brand-text'
                  }`}
                >
                  <Globe size={12} /> Global Albums
                </button>
              </div>
            )}
          </div>

          {/* Category Tabs */}
          <div className="flex flex-wrap items-center gap-2 pb-1">
            {([10, 50, 100] as const).map((tier) => (
              <button
                key={`search-in-${tier}`}
                type="button"
                onClick={() => {
                  setExploreCategory('india_top')
                  setChartLimit(tier)
                }}
                className={`px-3 py-1.5 rounded-full text-xs font-bold transition-all active:scale-95 flex items-center gap-1.5 whitespace-nowrap ${
                  exploreCategory === 'india_top' && chartLimit === tier
                    ? 'bg-[#fa2d48] text-white shadow-[0_2px_12px_rgba(250,45,72,0.4)]'
                    : 'bg-black/5 dark:bg-white/5 text-brand-muted hover:text-brand-text border border-brand-border'
                }`}
              >
                <Sparkles size={12} /> India Top {tier}
              </button>
            ))}
            <button
              onClick={() => setExploreCategory('global_top')}
              className={`px-3 py-1.5 rounded-full text-xs font-bold transition-all active:scale-95 flex items-center gap-1.5 whitespace-nowrap ${
                exploreCategory === 'global_top'
                  ? 'bg-blue-600 text-white shadow-[0_2px_12px_rgba(37,99,235,0.4)]'
                  : 'bg-black/5 dark:bg-white/5 text-brand-muted hover:text-brand-text border border-brand-border'
              }`}
            >
              <Globe size={12} /> Top {chartLimit} Global
            </button>
            <button
              onClick={() => setExploreCategory('latest_2026')}
              className={`px-3.5 py-1.5 rounded-full text-xs font-bold transition-all active:scale-95 flex items-center gap-1.5 whitespace-nowrap ${
                exploreCategory === 'latest_2026'
                  ? 'bg-rose-600 text-white shadow-[0_2px_12px_rgba(225,29,72,0.4)]'
                  : 'bg-black/5 dark:bg-white/5 text-brand-muted hover:text-brand-text border border-brand-border'
              }`}
            >
              <Flame size={12} /> Latest Releases 2026
            </button>
            <button
              onClick={() => setExploreCategory('punjabi')}
              className={`px-3.5 py-1.5 rounded-full text-xs font-bold transition-all active:scale-95 flex items-center gap-1.5 whitespace-nowrap ${
                exploreCategory === 'punjabi'
                  ? 'bg-amber-500 text-white shadow-[0_2px_12px_rgba(245,158,11,0.4)]'
                  : 'bg-black/5 dark:bg-white/5 text-brand-muted hover:text-brand-text border border-brand-border'
              }`}
            >
              <Zap size={12} /> Punjabi Hits
            </button>
            <button
              onClick={() => setExploreCategory('hiphop_india')}
              className={`px-3.5 py-1.5 rounded-full text-xs font-bold transition-all active:scale-95 flex items-center gap-1.5 whitespace-nowrap ${
                exploreCategory === 'hiphop_india'
                  ? 'bg-purple-600 text-white shadow-[0_2px_12px_rgba(147,51,234,0.4)]'
                  : 'bg-black/5 dark:bg-white/5 text-brand-muted hover:text-brand-text border border-brand-border'
              }`}
            >
              <Mic2 size={12} /> Indian Hip-Hop / DHH
            </button>
            <button
              onClick={() => setExploreCategory('latest_albums')}
              className={`px-3.5 py-1.5 rounded-full text-xs font-bold transition-all active:scale-95 flex items-center gap-1.5 whitespace-nowrap ${
                exploreCategory === 'latest_albums'
                  ? 'bg-emerald-600 text-white shadow-[0_2px_12px_rgba(5,150,105,0.4)]'
                  : 'bg-black/5 dark:bg-white/5 text-brand-muted hover:text-brand-text border border-brand-border'
              }`}
            >
              <Film size={12} /> Movie &amp; Global Albums
            </button>
          </div>

          {/* ACTIVE CATEGORY SONGS LIST */}
          {exploreCategory !== 'latest_albums' ? (
            <div className="glass rounded-3xl border border-brand-border/60 divide-y divide-white/5 overflow-hidden shadow-lg">
              {displayedExploreTracks.map((track, i) => {
                const isAdded = addedIds.has(track.id)
                const isAdding = addingId === track.id

                return (
                  <div
                    key={`${track.id}-${i}`}
                    className="flex items-center gap-3 p-3 hover:bg-black/5 dark:hover:bg-white/[0.04] transition-all cursor-pointer group"
                    onClick={() => handlePlayWorldwideTrack(track)}
                  >
                    {/* Rank Badge */}
                    <div className="w-8 text-center">
                      <span className={`text-xs font-black tabular-nums group-hover:hidden ${
                        i === 0 ? 'text-[#fa2d48]' : i === 1 ? 'text-amber-400' : i === 2 ? 'text-purple-400' : 'text-brand-muted'
                      }`}>
                        #{i + 1}
                      </span>
                      <button className="w-8 hidden group-hover:flex items-center justify-center text-[#fa2d48]">
                        <Play size={16} fill="currentColor" />
                      </button>
                    </div>

                    {/* Official High-Resolution Album Artwork Poster */}
                    <div className="relative w-12 h-12 rounded-xl overflow-hidden border border-brand-border/60 shadow-sm flex-shrink-0 bg-neutral-900">
                      <img
                        src={track.artworkUrl}
                        alt={track.title}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                        loading="lazy"
                      />
                    </div>

                    {/* Song Details */}
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-bold text-brand-text truncate group-hover:text-[#fa2d48] transition-colors">
                        {track.title}
                      </p>
                      <p className="text-xs text-brand-muted truncate">
                        {track.artist} · <span className="text-brand-muted/70">{track.album} · {track.releaseYear}</span>
                      </p>
                    </div>

                    {/* Quality / Provider Badge */}
                    <span className="text-[9.5px] font-bold px-2 py-0.5 rounded-full bg-[#fa2d48]/15 text-[#fa2d48] border border-[#fa2d48]/25 hidden sm:inline-flex items-center gap-1">
                      {track.source === 'saavn' ? <Music2 size={10} /> : <Disc3 size={10} />} {track.source === 'saavn' ? '320k' : 'Apple'}
                    </span>

                    {/* Duration */}
                    <span className="text-xs text-brand-muted tabular-nums hidden sm:block">
                      {formatDuration(track.durationSeconds)}
                    </span>

                    {/* Add to Cloud Button */}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation()
                        handleAddTrack(track)
                      }}
                      disabled={isAdded || isAdding}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all flex-shrink-0 ${
                        isAdded
                          ? 'bg-emerald-500/15 text-emerald-500 border border-emerald-500/30'
                          : 'bg-black/5 dark:bg-white/10 hover:bg-[#fa2d48] text-brand-text hover:text-white hover:border-[#fa2d48] border border-brand-border active:scale-95'
                      }`}
                    >
                      {isAdding ? (
                        <span className="inline-flex items-center gap-1">
                          <Loader2 size={13} className="animate-spin" />
                          <span className="hidden sm:inline">Adding</span>
                        </span>
                      ) : isAdded ? (
                        <span className="inline-flex items-center gap-1">
                          <Check size={13} />
                          <span className="hidden sm:inline">In Cloud</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1">
                          <Plus size={13} />
                          <span>+ Add</span>
                        </span>
                      )}
                    </button>
                  </div>
                )
              })}
            </div>
          ) : (
            /* LATEST MOVIE & GLOBAL ALBUMS GRID */
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3.5">
              {displayedExploreAlbums.map((album) => (
                <div
                  key={album.id}
                  onClick={() => setSelectedAlbum(album)}
                  className="glass rounded-2xl p-2.5 border border-brand-border/60 hover:border-[#fa2d48]/50 transition-all cursor-pointer group shadow-sm hover:shadow-lg"
                >
                  <div className="relative aspect-square rounded-xl overflow-hidden mb-2 shadow-md bg-neutral-900 border border-white/10">
                    <img
                      src={album.artworkUrl}
                      alt={album.title}
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                      loading="lazy"
                    />
                    <div className="absolute top-2 right-2 px-1.5 py-0.5 rounded-md bg-black/70 backdrop-blur-md text-[9.5px] font-bold text-white border border-white/20">
                      {album.year} · {album.source === 'saavn' ? 'Movie/IN' : 'Apple'}
                    </div>
                  </div>
                  <h4 className="font-bold text-xs text-brand-text truncate group-hover:text-[#fa2d48] transition-colors">
                    {album.title}
                  </h4>
                  <p className="text-[10px] text-brand-muted truncate mt-0.5">
                    {album.artist} · {album.trackCount} Tracks
                  </p>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      <StreamingAlbumModal album={selectedAlbum} onClose={() => setSelectedAlbum(null)} />
    </div>
  )
}
