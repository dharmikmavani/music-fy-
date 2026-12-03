import React, { useState, useEffect } from 'react'
import { useSearchParams } from 'react-router-dom'
import {
  Search, Link, Plus, Check, Play, Loader2, Sparkles,
  Flame, Globe, Radio, Music, Disc3, Mic2, ExternalLink
} from 'lucide-react'
import { toast } from 'react-hot-toast'
import { useQueryClient } from '@tanstack/react-query'
import {
  getLatestReleases,
  searchStreamingMusic,
  searchStreamingAlbums,
  searchWorldwideArtists,
  getWorldwideArtistDetails,
  getAlbumTracks,
  parseStreamingLink,
  addSongToMusicCloud,
  addAlbumToMusicCloud,
  streamingTrackToSong,
  type StreamingTrack,
  type StreamingAlbum,
  type StreamingArtist,
  type GenreCategory
} from '@/services/streamingImport'
import { usePlayerStore } from '@/stores/playerStore'
import { formatDuration } from '@/lib/utils'

const TRENDING_ARTISTS = [
  'Arijit Singh',
  'Diljit Dosanjh',
  'Pujya Rameshbhai Oza',
  'Kinjal Dave',
  'Taylor Swift',
  'Shreya Ghoshal',
  'Ed Sheeran',
  'Atif Aslam',
]

export function StreamingImportTab() {
  const qc = useQueryClient()
  const { playSong } = usePlayerStore()
  const [searchParams] = useSearchParams()

  const urlTarget = (searchParams.get('target') || searchParams.get('tab')) as any
  const initialTarget: 'songs' | 'albums' | 'artists' =
    urlTarget === 'albums' || urlTarget === 'artists' ? urlTarget : 'songs'

  // Search Target: 'songs' | 'albums' | 'artists'
  const [searchTarget, setSearchTarget] = useState<'songs' | 'albums' | 'artists'>(initialTarget)
  const [sourceFilter, setSourceFilter] = useState<'all' | 'youtube' | 'apple' | 'saavn' | 'spotify'>('all')
  const [activeCategory, setActiveCategory] = useState<GenreCategory>('latest')
  const [searchQuery, setSearchQuery] = useState('')

  // Link Ingestion state
  const [pastedUrl, setPastedUrl] = useState('')
  const [isUrlLoading, setIsUrlLoading] = useState(false)
  const [newlyAddedTrack, setNewlyAddedTrack] = useState<StreamingTrack | null>(null)

  // Data lists
  const [tracks, setTracks] = useState<StreamingTrack[]>([])
  const [albums, setAlbums] = useState<StreamingAlbum[]>([])
  const [artists, setArtists] = useState<StreamingArtist[]>([])

  // Selected Artist Profile in Tab
  const [selectedArtistDetails, setSelectedArtistDetails] = useState<{
    artist: StreamingArtist
    topSongs: StreamingTrack[]
    albums: StreamingAlbum[]
  } | null>(null)
  const [isArtistLoading, setIsArtistLoading] = useState(false)

  // Album expansion
  const [expandedAlbumId, setExpandedAlbumId] = useState<string | null>(null)
  const [albumTracksMap, setAlbumTracksMap] = useState<Record<string, StreamingTrack[]>>({})
  const [loadingAlbumId, setLoadingAlbumId] = useState<string | null>(null)

  const [isLoading, setIsLoading] = useState(false)
  const [addingId, setAddingId] = useState<string | null>(null)
  const [addedIds, setAddedIds] = useState<Set<string>>(new Set())
  const [addingAlbumId, setAddingAlbumId] = useState<string | null>(null)
  const [addedAlbumIds, setAddedAlbumIds] = useState<Set<string>>(new Set())

  useEffect(() => {
    const t = (searchParams.get('target') || searchParams.get('tab')) as any
    if (t === 'albums' || t === 'artists' || t === 'songs') {
      setSearchTarget(t)
    }
  }, [searchParams])

  // Load default category on mount
  useEffect(() => {
    if (searchTarget === 'songs' && !searchQuery.trim()) {
      loadCategory(activeCategory)
    }
  }, [activeCategory, searchTarget])

  const loadCategory = async (cat: GenreCategory) => {
    setIsLoading(true)
    try {
      const data = await getLatestReleases(cat)
      setTracks(data)
    } catch (err) {
      console.error(err)
      toast.error('Failed to load streaming feed. You can still search for any song below.')
    } finally {
      setIsLoading(false)
    }
  }

  // 1-Click: Paste Link & DIRECTLY Add to Library
  const handleUrlImportAndAdd = async (e: React.FormEvent) => {
    e.preventDefault()
    const url = pastedUrl.trim()
    if (!url) return

    const seqAtStart = usePlayerStore.getState().playActionSeq
    setIsUrlLoading(true)
    try {
      const track = await parseStreamingLink(url)
      if (!track) {
        toast.error('Could not extract track from this link. Please check the URL.')
        return
      }

      const saved = await addSongToMusicCloud(track)
      setAddedIds((prev) => new Set(prev).add(track.id))
      setNewlyAddedTrack(track)
      setTracks((prev) => [track, ...prev.filter((t) => t.id !== track.id)])
      setPastedUrl('')

      qc.invalidateQueries({ queryKey: ['songs'] })
      qc.invalidateQueries({ queryKey: ['albums'] })

      if (saved && usePlayerStore.getState().playActionSeq === seqAtStart) {
        playSong({
          ...saved,
          signed_artwork_url: saved.artwork_url || track.artworkUrl,
        })
      }
      toast.success(`"${track.title}" added to library!`)
    } catch (err: any) {
      console.error(err)
      toast.error(err.message || 'Failed to add link to library.')
    } finally {
      setIsUrlLoading(false)
    }
  }

  // Unified Search Handler
  const handleSearch = async (e?: React.FormEvent, customQuery?: string) => {
    if (e) e.preventDefault()
    const q = (customQuery !== undefined ? customQuery : searchQuery).trim()
    if (!q) return

    // If user pasted a URL, route to link import
    if (q.startsWith('http://') || q.startsWith('https://')) {
      setPastedUrl(q)
      setSearchQuery('')
      return
    }

    setIsLoading(true)
    setSelectedArtistDetails(null)

    try {
      if (searchTarget === 'songs') {
        const results = await searchStreamingMusic(q)
        setTracks(results)
        if (results.length === 0) {
          toast('No tracks found. Try another artist or track name.')
        }
      } else if (searchTarget === 'albums') {
        const results = await searchStreamingAlbums(q)
        setAlbums(results)
        if (results.length === 0) {
          toast('No albums found. Try another album title or artist.')
        }
      } else if (searchTarget === 'artists') {
        const results = await searchWorldwideArtists(q)
        setArtists(results)
        if (results.length === 0) {
          toast('No artists found. Try another artist name.')
        }
      }
    } catch (err) {
      console.error(err)
      toast.error('Search failed. Please check your internet connection.')
    } finally {
      setIsLoading(false)
    }
  }

  // Select an artist to view their full worldwide top songs & albums
  const handleSelectArtist = async (artistName: string, artistId?: string) => {
    setIsArtistLoading(true)
    try {
      const details = await getWorldwideArtistDetails(artistName, artistId)
      setSelectedArtistDetails(details)
    } catch (err) {
      toast.error(`Could not load details for ${artistName}`)
    } finally {
      setIsArtistLoading(false)
    }
  }

  const handleAddTrack = async (track: StreamingTrack) => {
    if (addedIds.has(track.id)) return
    setAddingId(track.id)

    try {
      await addSongToMusicCloud(track)
      setAddedIds((prev) => new Set(prev).add(track.id))
      setNewlyAddedTrack(track)
      qc.invalidateQueries({ queryKey: ['songs'] })
      qc.invalidateQueries({ queryKey: ['albums'] })
      toast.success(`"${track.title}" added to your Cloud Library!`)
    } catch (err: any) {
      console.error(err)
      toast.error(err.message || 'Failed to add track to library.')
    } finally {
      setAddingId(null)
    }
  }

  const handleExpandAlbum = async (album: StreamingAlbum) => {
    if (expandedAlbumId === album.id) {
      setExpandedAlbumId(null)
      return
    }

    setExpandedAlbumId(album.id)
    if (!albumTracksMap[album.id]) {
      setLoadingAlbumId(album.id)
      try {
        const albumTracks = await getAlbumTracks(album.id)
        setAlbumTracksMap((prev) => ({ ...prev, [album.id]: albumTracks }))
      } catch (err) {
        console.error(err)
        toast.error('Failed to load tracks for this album.')
      } finally {
        setLoadingAlbumId(null)
      }
    }
  }

  const handleAddAlbum = async (album: StreamingAlbum) => {
    if (addedAlbumIds.has(album.id)) return
    setAddingAlbumId(album.id)

    try {
      let albumTracks = albumTracksMap[album.id]
      if (!albumTracks || albumTracks.length === 0) {
        albumTracks = await getAlbumTracks(album.id)
        setAlbumTracksMap((prev) => ({ ...prev, [album.id]: albumTracks }))
      }

      if (!albumTracks || albumTracks.length === 0) {
        throw new Error('No tracks found in this album.')
      }

      await addAlbumToMusicCloud(album, albumTracks)
      setAddedAlbumIds((prev) => new Set(prev).add(album.id))
      qc.invalidateQueries({ queryKey: ['songs'] })
      qc.invalidateQueries({ queryKey: ['albums'] })
      toast.success(`Album "${album.title}" and all ${albumTracks.length} tracks added to your library!`)
    } catch (err: any) {
      console.error(err)
      toast.error(err.message || 'Failed to add album.')
    } finally {
      setAddingAlbumId(null)
    }
  }

  const handlePlayTrack = (track: StreamingTrack, listOverride?: StreamingTrack[]) => {
    const playableSong = streamingTrackToSong(track)
    const sourceList = listOverride && listOverride.length > 0 ? listOverride : tracks
    const queue = sourceList.length > 0 ? sourceList.map((t) => streamingTrackToSong(t)) : [playableSong]
    playSong(playableSong, queue)
  }

  // Filter tracks by selected platform source
  const filteredTracks = tracks.filter((t) => sourceFilter === 'all' || t.source === sourceFilter)
  const ytCount = tracks.filter((t) => t.source === 'youtube').length
  const appleCount = tracks.filter((t) => t.source === 'apple').length
  const saavnCount = tracks.filter((t) => t.source === 'saavn').length
  const spotifyCount = tracks.filter((t) => t.source === 'spotify').length

  return (
    <div className="space-y-6">
      {/* 1. UNIVERSAL 1-CLICK LINK INGESTION HERO BOX */}
      <div className="rounded-3xl p-5 md:p-6 bg-gradient-to-br from-[#fa2d48]/20 via-[#181820] to-[#0e0e14] border border-[#fa2d48]/30 shadow-xl space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <span className="w-2 h-2 rounded-full bg-[#fa2d48] animate-ping" />
              <span className="text-[11px] font-black uppercase tracking-wider text-[#fa2d48]">
                1-Click Universal Streaming Ingestion
              </span>
            </div>
            <h2 className="text-lg md:text-xl font-black text-brand-text">
              Add Songs from YouTube Music, JioSaavn, Apple Music &amp; Spotify
            </h2>
            <p className="text-xs text-brand-muted">
              Search any track below or paste any song/album link to ingest with 100% Zero Ads &amp; Lockscreen Safe Audio.
            </p>
          </div>

          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="text-[11px] font-bold px-2.5 py-1 rounded-xl bg-red-600/15 text-red-400 border border-red-500/30 flex items-center gap-1">
              <Play size={10} fill="currentColor" /> YT Music
            </span>
            <span className="text-[11px] font-bold px-2.5 py-1 rounded-xl bg-teal-500/15 text-teal-400 border border-teal-500/30 flex items-center gap-1">
              <Music size={11} /> JioSaavn 320k
            </span>
            <span className="text-[11px] font-bold px-2.5 py-1 rounded-xl bg-[#fa2d48]/15 text-[#fa2d48] border border-[#fa2d48]/30 flex items-center gap-1">
              <Disc3 size={11} /> Apple Music
            </span>
            <span className="text-[11px] font-bold px-2.5 py-1 rounded-xl bg-[#1db954]/15 text-[#1db954] border border-[#1db954]/30 flex items-center gap-1">
              <Radio size={11} /> Spotify
            </span>
          </div>
        </div>

        {/* 1-Click Link Paste Input */}
        <form onSubmit={handleUrlImportAndAdd} className="space-y-2">
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
            <div className="relative flex-1">
              <Link size={18} className="absolute left-4 top-1/2 -translate-y-1/2 text-[#fa2d48]" />
              <input
                type="url"
                placeholder="Paste any link here... (Spotify, YouTube Music, Apple Music, or JioSaavn)"
                value={pastedUrl}
                onChange={(e) => setPastedUrl(e.target.value)}
                className="w-full pl-11 pr-4 py-3 rounded-2xl bg-black/50 border border-white/20 text-xs sm:text-sm text-brand-text placeholder:text-white/40 focus:outline-none focus:border-[#fa2d48] focus:ring-2 focus:ring-[#fa2d48]/20 transition-all font-mono"
              />
            </div>
            <button
              type="submit"
              disabled={!pastedUrl.trim() || isUrlLoading}
              className="px-5 py-3 rounded-2xl bg-[#fa2d48] hover:bg-[#fb465d] active:scale-95 text-white font-bold text-xs shadow-[0_2px_14px_rgba(250,45,72,0.45)] transition-all disabled:opacity-40 flex items-center justify-center gap-1.5 flex-shrink-0"
            >
              {isUrlLoading ? (
                <>
                  <Loader2 size={16} className="animate-spin" />
                  <span>Adding...</span>
                </>
              ) : (
                <>
                  <Plus size={16} />
                  <span>+ Ingest Link</span>
                </>
              )}
            </button>
          </div>
        </form>

        {newlyAddedTrack && (
          <div className="p-3.5 rounded-2xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-between gap-3 animate-in fade-in">
            <div className="flex items-center gap-3 min-w-0">
              <img src={newlyAddedTrack.artworkUrl} alt={newlyAddedTrack.title} className="w-10 h-10 rounded-xl object-cover border border-emerald-500/40 flex-shrink-0" />
              <div className="min-w-0">
                <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-emerald-400"><Check size={11} /> Added to Your Library</span>
                <p className="text-xs font-bold text-white truncate">{newlyAddedTrack.title}</p>
                <p className="text-[10px] text-white/70 truncate">{newlyAddedTrack.artist}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => handlePlayTrack(newlyAddedTrack)}
              className="px-3 py-1.5 rounded-xl bg-emerald-500 text-black font-bold text-xs flex items-center gap-1 flex-shrink-0 active:scale-95 shadow-md"
            >
              <Play size={12} className="fill-black" />
              <span>Play Now</span>
            </button>
          </div>
        )}
      </div>

      {/* 2. SEARCH TARGET SWITCHER: SONGS vs ALBUMS vs ARTISTS */}
      <div className="flex items-center gap-2 p-1.5 rounded-2xl bg-black/5 dark:bg-white/[0.04] border border-brand-border max-w-md">
        <button
          type="button"
          onClick={() => {
            setSearchTarget('songs')
            if (!tracks.length) loadCategory(activeCategory)
          }}
          className={`flex-1 py-2.5 px-3 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-2 active:scale-95 ${
            searchTarget === 'songs'
              ? 'bg-[#fa2d48] text-white shadow-[0_2px_14px_rgba(250,45,72,0.45)]'
              : 'text-brand-muted hover:text-brand-text hover:bg-black/5 dark:hover:bg-white/5'
          }`}
        >
          <Music size={15} />
          <span>Search Songs</span>
        </button>

        <button
          type="button"
          onClick={() => {
            setSearchTarget('albums')
            if (!albums.length && searchQuery) handleSearch()
          }}
          className={`flex-1 py-2.5 px-3 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-2 active:scale-95 ${
            searchTarget === 'albums'
              ? 'bg-[#fa2d48] text-white shadow-[0_2px_14px_rgba(250,45,72,0.45)]'
              : 'text-brand-muted hover:text-brand-text hover:bg-black/5 dark:hover:bg-white/5'
          }`}
        >
          <Disc3 size={15} />
          <span>Search Albums</span>
        </button>

        <button
          type="button"
          onClick={() => {
            setSearchTarget('artists')
            if (!artists.length && searchQuery) handleSearch()
          }}
          className={`flex-1 py-2.5 px-3 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-2 active:scale-95 ${
            searchTarget === 'artists'
              ? 'bg-[#fa2d48] text-white shadow-[0_2px_14px_rgba(250,45,72,0.45)]'
              : 'text-brand-muted hover:text-brand-text hover:bg-black/5 dark:hover:bg-white/5'
          }`}
        >
          <Mic2 size={15} />
          <span>Search Artists</span>
        </button>
      </div>

      {/* 3. UNIVERSAL SEARCH BAR ACROSS YT MUSIC, SAAVN, APPLE & SPOTIFY */}
      <form onSubmit={handleSearch} className="flex items-center gap-2">
        <div className="relative flex-1">
          <Search size={18} className="absolute left-4 top-1/2 -translate-y-1/2 text-brand-muted" />
          <input
            type="text"
            placeholder={
              searchTarget === 'songs'
                ? 'Search any song across YouTube Music, JioSaavn, Apple Music, Spotify (e.g. Kesariya, Hanuman Chalisa, Diljit, Arijit)...'
                : searchTarget === 'albums'
                ? 'Search any album worldwide (e.g. Aashiqui 2, Street Dreams, Midnights)...'
                : 'Search any artist worldwide (e.g. Arijit Singh, Taylor Swift, Pujya Rameshbhai Oza, Kinjal Dave)...'
            }
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-11 pr-4 py-3.5 rounded-2xl bg-white dark:bg-white/[0.06] backdrop-blur-2xl border border-brand-border text-sm text-brand-text placeholder:text-brand-muted/60 focus:outline-none focus:border-[#fa2d48]/60 focus:ring-2 focus:ring-[#fa2d48]/25 transition-all shadow-sm"
          />
        </div>
        <button
          type="submit"
          disabled={!searchQuery.trim() || isLoading}
          className="px-6 py-3.5 rounded-2xl bg-[#fa2d48] hover:bg-[#fb465d] active:scale-95 text-white text-xs font-bold transition-all disabled:opacity-40 flex items-center gap-1.5 flex-shrink-0 shadow-[0_2px_14px_rgba(250,45,72,0.4)]"
        >
          {isLoading ? <Loader2 size={16} className="animate-spin" /> : <Search size={16} />}
          <span>Search</span>
        </button>
      </form>

      {/* Quick Trending Artist Chips for Artist Mode */}
      {searchTarget === 'artists' && (
        <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-none">
          <span className="text-xs text-brand-muted font-bold whitespace-nowrap">Trending Artists:</span>
          {TRENDING_ARTISTS.map((name) => (
            <button
              key={name}
              onClick={() => {
                setSearchQuery(name)
                handleSearch(undefined, name)
              }}
              className="px-3.5 py-1.5 rounded-full bg-black/5 dark:bg-white/5 hover:bg-[#fa2d48]/20 border border-brand-border text-xs font-semibold text-brand-text whitespace-nowrap transition-all active:scale-95 shadow-sm"
            >
              {name}
            </button>
          ))}
        </div>
      )}

      {/* 4. PLATFORM SOURCE FILTER PILLS & GENRE CHANNELS (FOR SONGS MODE) */}
      {searchTarget === 'songs' && (
        <div className="space-y-3">
          {/* Platform Source Badges Filter: All vs YouTube Music vs JioSaavn vs Apple Music vs Spotify */}
          <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-none">
            <span className="text-[11px] font-bold text-brand-muted uppercase tracking-wider whitespace-nowrap">
              Source:
            </span>

            <button
              type="button"
              onClick={() => setSourceFilter('all')}
              className={`px-3 py-1 rounded-full text-xs font-bold transition-all active:scale-95 whitespace-nowrap ${
                sourceFilter === 'all'
                  ? 'bg-[#fa2d48] text-white shadow-[0_2px_10px_rgba(250,45,72,0.4)]'
                  : 'bg-black/5 dark:bg-white/5 text-brand-muted hover:text-brand-text border border-brand-border'
              }`}
            >
              All Sources ({tracks.length})
            </button>

            <button
              type="button"
              onClick={() => setSourceFilter('youtube')}
              className={`px-3 py-1 rounded-full text-xs font-bold transition-all active:scale-95 flex items-center gap-1.5 whitespace-nowrap ${
                sourceFilter === 'youtube'
                  ? 'bg-red-600 text-white shadow-[0_2px_12px_rgba(220,38,38,0.5)]'
                  : 'bg-red-600/15 text-red-500 border border-red-500/30 hover:bg-red-600/25'
              }`}
            >
              <Play size={11} fill="currentColor" /> YouTube Music {ytCount > 0 ? `(${ytCount})` : ''}
            </button>

            <button
              type="button"
              onClick={() => setSourceFilter('saavn')}
              className={`px-3 py-1 rounded-full text-xs font-bold transition-all active:scale-95 flex items-center gap-1.5 whitespace-nowrap ${
                sourceFilter === 'saavn'
                  ? 'bg-teal-600 text-white shadow-[0_2px_12px_rgba(13,148,136,0.5)]'
                  : 'bg-teal-600/15 text-teal-500 border border-teal-500/30 hover:bg-teal-600/25'
              }`}
            >
              <Music size={12} /> JioSaavn 320k {saavnCount > 0 ? `(${saavnCount})` : ''}
            </button>

            <button
              type="button"
              onClick={() => setSourceFilter('apple')}
              className={`px-3 py-1 rounded-full text-xs font-bold transition-all active:scale-95 flex items-center gap-1.5 whitespace-nowrap ${
                sourceFilter === 'apple'
                  ? 'bg-[#fa2d48] text-white shadow-[0_2px_12px_rgba(250,45,72,0.5)]'
                  : 'bg-[#fa2d48]/15 text-[#fa2d48] border border-[#fa2d48]/30 hover:bg-[#fa2d48]/25'
              }`}
            >
              <Disc3 size={12} /> Apple Music {appleCount > 0 ? `(${appleCount})` : ''}
            </button>

            <button
              type="button"
              onClick={() => setSourceFilter('spotify')}
              className={`px-3 py-1 rounded-full text-xs font-bold transition-all active:scale-95 flex items-center gap-1.5 whitespace-nowrap ${
                sourceFilter === 'spotify'
                  ? 'bg-[#1db954] text-white shadow-[0_2px_12px_rgba(29,185,84,0.5)]'
                  : 'bg-[#1db954]/15 text-[#1db954] border border-[#1db954]/30 hover:bg-[#1db954]/25'
              }`}
            >
              <Radio size={12} /> Spotify {spotifyCount > 0 ? `(${spotifyCount})` : ''}
            </button>
          </div>

          {/* Genre Channels for Songs Mode (when query is empty) */}
          {!searchQuery.trim() && (
            <div className="space-y-1.5 pt-1">
              <p className="text-[11px] font-bold uppercase tracking-wider text-brand-muted">
                Explore by Genre &amp; Charts:
              </p>
              <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-none">
                {[
                  { id: 'latest', label: 'Latest Releases' },
                  { id: 'india', label: 'India Top Charts' },
                  { id: 'devotional', label: 'Devotional & Mantras' },
                  { id: 'global', label: 'Global Top 30' },
                  { id: 'bollywood', label: 'Bollywood Hits' },
                  { id: 'punjabi', label: 'Punjabi Hits' },
                  { id: 'lofi', label: 'Lofi & Chill' },
                  { id: 'pop', label: 'Pop Hits' },
                  { id: 'rock', label: 'Rock & Metal' },
                ].map(({ id, label }) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setActiveCategory(id as GenreCategory)}
                    className={`px-3.5 py-1.5 rounded-2xl text-xs font-semibold whitespace-nowrap transition-all flex items-center gap-1.5 ${
                      activeCategory === id
                        ? 'bg-[#fa2d48] text-white shadow-[0_2px_12px_rgba(250,45,72,0.4)]'
                        : 'bg-white/[0.04] text-white/70 hover:bg-white/[0.08] hover:text-white border border-white/5'
                    }`}
                  >
                    <span>{label}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* 5. RESULTS SECTION */}

      {/* A. ARTIST MODE: ARTIST CARDS & DETAIL VIEW */}
      {searchTarget === 'artists' && (
        <div className="space-y-6">
          {selectedArtistDetails && (
            <div className="glass rounded-3xl p-6 border border-[#fa2d48]/30 shadow-2xl space-y-5 animate-in fade-in">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-4">
                  <img
                    src={selectedArtistDetails.artist.artworkUrl}
                    alt={selectedArtistDetails.artist.name}
                    className="w-16 h-16 rounded-full object-cover border-2 border-[#fa2d48] shadow-md"
                  />
                  <div>
                    <h3 className="text-xl font-bold text-white">{selectedArtistDetails.artist.name}</h3>
                    <p className="text-xs text-brand-muted">{selectedArtistDetails.artist.genre} · {selectedArtistDetails.topSongs.length} Songs Available</p>
                  </div>
                </div>

                <button
                  onClick={() => setSelectedArtistDetails(null)}
                  className="text-xs text-white/60 hover:text-white px-3 py-1 rounded-lg bg-white/5"
                >
                  Close
                </button>
              </div>

              {/* Artist Songs */}
              <div className="space-y-2">
                <h4 className="text-sm font-bold text-white flex items-center gap-1.5">
                  <Music size={14} className="text-[#fa2d48]" /> Top Hit Songs (320kbps Full Length):
                </h4>
                <div className="divide-y divide-white/5 glass rounded-2xl border border-white/10 max-h-80 overflow-y-auto">
                  {selectedArtistDetails.topSongs.map((track) => (
                    <div
                      key={track.id}
                      className="flex items-center justify-between p-3 hover:bg-white/5 cursor-pointer"
                      onClick={() => handlePlayTrack(track, selectedArtistDetails.topSongs)}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <img src={track.artworkUrl} alt={track.title} className="w-9 h-9 rounded-lg object-cover" />
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-white truncate">{track.title}</p>
                          <p className="text-[10px] text-brand-muted">{formatDuration(track.durationSeconds)} · {track.album}</p>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation()
                          handleAddTrack(track)
                        }}
                        disabled={addedIds.has(track.id) || addingId === track.id}
                        className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-[#fa2d48]/20 text-[#fa2d48] hover:bg-[#fa2d48] hover:text-white transition-all flex items-center gap-1"
                      >
                        {addedIds.has(track.id) ? 'In Cloud' : '+ Add'}
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {isArtistLoading && (
            <div className="py-8 text-center">
              <Loader2 size={24} className="animate-spin text-[#fa2d48] mx-auto mb-2" />
              <p className="text-xs text-brand-muted">Loading artist discography...</p>
            </div>
          )}

          {artists.length > 0 && (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4">
              {artists.map((artist) => (
                <div
                  key={artist.id}
                  onClick={() => handleSelectArtist(artist.name, artist.id)}
                  className="glass rounded-2xl p-4 border border-brand-border/60 hover:border-[#fa2d48]/50 transition-all cursor-pointer group text-center flex flex-col items-center"
                >
                  <div className="relative w-24 h-24 rounded-full overflow-hidden mb-3 border-2 border-white/10 group-hover:border-[#fa2d48] shadow-md transition-all">
                    <img src={artist.artworkUrl} alt={artist.name} className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300" />
                  </div>
                  <h4 className="font-bold text-sm text-brand-text truncate max-w-full group-hover:text-[#fa2d48] transition-colors">{artist.name}</h4>
                  <p className="text-[11px] text-brand-muted truncate max-w-full">{artist.genre}</p>
                  <span className="mt-2 text-[10px] font-bold text-[#fa2d48] uppercase tracking-wider">
                    View Songs →
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* B. ALBUM MODE: ALBUM CARDS */}
      {searchTarget === 'albums' && (
        <div className="space-y-6">
          {albums.length > 0 && (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4">
              {albums.map((album) => {
                const isExpanded = expandedAlbumId === album.id
                const tracksInAlbum = albumTracksMap[album.id] || []
                const isAdded = addedAlbumIds.has(album.id)
                const isAdding = addingAlbumId === album.id

                return (
                  <div
                    key={album.id}
                    className="glass rounded-2xl p-4 border border-brand-border/60 hover:border-[#fa2d48]/50 transition-all flex flex-col justify-between"
                  >
                    <div>
                      <div className="relative aspect-square rounded-xl overflow-hidden mb-3 border border-white/10 group">
                        <img src={album.artworkUrl} alt={album.title} className="w-full h-full object-cover" />
                      </div>
                      <h4 className="font-bold text-sm text-brand-text truncate">{album.title}</h4>
                      <p className="text-xs text-brand-muted truncate">{album.artist} · {album.year}</p>
                      <p className="text-[10px] text-brand-muted mt-0.5">{album.trackCount} Tracks</p>
                    </div>

                    <div className="mt-3 pt-3 border-t border-white/5 flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleExpandAlbum(album)}
                        className="flex-1 py-1.5 px-2 rounded-lg bg-white/5 hover:bg-white/10 text-white text-[11px] font-semibold transition-all text-center"
                      >
                        {isExpanded ? 'Hide' : 'Tracks'}
                      </button>

                      <button
                        type="button"
                        onClick={() => handleAddAlbum(album)}
                        disabled={isAdded || isAdding}
                        className={`flex-1 py-1.5 px-2 rounded-lg text-[11px] font-bold transition-all text-center ${
                          isAdded
                            ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30'
                            : 'bg-[#fa2d48] text-white hover:bg-[#fb465d]'
                        }`}
                      >
                        {isAdded ? 'Added' : isAdding ? 'Adding...' : '+ Add All'}
                      </button>
                    </div>

                    {isExpanded && (
                      <div className="mt-3 pt-3 border-t border-white/10 space-y-1.5">
                        {loadingAlbumId === album.id ? (
                          <div className="py-2 text-center text-xs text-brand-muted">Loading tracks...</div>
                        ) : (
                          tracksInAlbum.map((t) => (
                            <div key={t.id} className="flex items-center justify-between text-xs py-1">
                              <span className="truncate pr-2">{t.title}</span>
                              <button
                                onClick={() => handleAddTrack(t)}
                                disabled={addedIds.has(t.id)}
                                className="text-[10px] font-bold text-[#fa2d48] hover:underline"
                              >
                                {addedIds.has(t.id) ? 'Added' : '+ Add'}
                              </button>
                            </div>
                          ))
                        )}
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          )}
        </div>
      )}

      {/* C. SONGS MODE: UNIVERSAL STREAMING SONGS LIST */}
      {searchTarget === 'songs' && (
        <div className="space-y-4">
          {isLoading && (
            <div className="py-12 text-center space-y-2">
              <Loader2 size={28} className="animate-spin text-[#fa2d48] mx-auto" />
              <p className="text-xs text-brand-muted">Searching across YouTube Music, JioSaavn 320k, Apple Music &amp; Spotify...</p>
            </div>
          )}

          {!isLoading && filteredTracks.length === 0 && (
            <div className="glass rounded-3xl p-10 text-center border border-white/5 space-y-2">
              <p className="text-sm font-bold text-white">No songs found for this source filter</p>
              <p className="text-xs text-white/50">Try switching to &ldquo;All Sources&rdquo; or searching for another song title or artist above.</p>
              <button
                type="button"
                onClick={() => setSourceFilter('all')}
                className="mt-2 px-4 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-white text-xs font-bold"
              >
                Reset to All Sources
              </button>
            </div>
          )}

          {!isLoading && filteredTracks.length > 0 && (
            <div className="glass rounded-3xl border border-brand-border/60 divide-y divide-white/5 overflow-hidden">
              {filteredTracks.map((track, i) => {
                const isAdded = addedIds.has(track.id)
                const isAdding = addingId === track.id

                return (
                  <div
                    key={track.id}
                    className="flex items-center gap-3 p-3.5 hover:bg-black/5 dark:hover:bg-white/[0.04] transition-all cursor-pointer group"
                    onClick={() => handlePlayTrack(track, filteredTracks)}
                  >
                    <span className="w-6 text-center text-xs text-brand-muted tabular-nums group-hover:hidden">
                      {i + 1}
                    </span>
                    <button className="w-6 hidden group-hover:flex items-center justify-center text-[#fa2d48]">
                      <Play size={15} fill="currentColor" />
                    </button>

                    <img src={track.artworkUrl} alt={track.title} className="w-12 h-12 rounded-xl object-cover border border-brand-border flex-shrink-0" />

                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-bold text-brand-text truncate group-hover:text-[#fa2d48] transition-colors">{track.title}</p>
                      <p className="text-xs text-brand-muted truncate">{track.artist} · {track.album}</p>
                    </div>

                    {/* Source Badges */}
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
                        <Music size={10} /> 320 Kbps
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
          )}
        </div>
      )}
    </div>
  )
}
