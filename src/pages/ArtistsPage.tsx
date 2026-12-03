import { useState, useMemo, useEffect } from 'react'
import { useSearchParams } from 'react-router-dom'
import {
  Mic2, Play, Shuffle, ArrowLeft, Disc3, Music2, Search, Sparkles,
  Plus, Check, Loader2, Globe, Heart, ShieldCheck
} from 'lucide-react'
import { useLibraryStore } from '@/stores/libraryStore'
import { useSongs } from '@/hooks/useSongs'
import { useShallow } from 'zustand/react/shallow'
import { usePlayerStore } from '@/stores/playerStore'
import { AlbumArt } from '@/components/ui/AlbumArt'
import { SongRow } from '@/components/library/SongRow'
import { formatDuration } from '@/lib/utils'
import { isDevotionalSong } from '@/lib/devotional'
import {
  searchWorldwideArtists,
  getWorldwideArtistDetails,
  addSongToMusicCloud,
  getAlbumTracks,
  streamingTrackToSong,
  type StreamingArtist,
  type StreamingTrack,
  type StreamingAlbum
} from '@/services/streamingImport'
import { toast } from 'react-hot-toast'
import { useQueryClient } from '@tanstack/react-query'
import type { Song } from '@/types'

const POPULAR_ARTISTS = [
  'Arijit Singh',
  'Diljit Dosanjh',
  'Pujya Rameshbhai Oza',
  'Kinjal Dave',
  'Taylor Swift',
  'Shreya Ghoshal',
  'Ed Sheeran',
  'Atif Aslam',
]

export function ArtistsPage() {
  const qc = useQueryClient()
  const [searchParams, setSearchParams] = useSearchParams()
  const { songs: librarySongs } = useLibraryStore()
  const { data: fetchedSongs } = useSongs()
  const { playSong, playQueue, toggleShuffle } = usePlayerStore(
    useShallow((s) => ({ playSong: s.playSong, playQueue: s.playQueue, toggleShuffle: s.toggleShuffle }))
  )

  const allSongs = fetchedSongs || librarySongs || []

  // Artist search state
  const [searchQuery, setSearchQuery] = useState('')
  const [isSearching, setIsSearching] = useState(false)
  const [searchResults, setSearchResults] = useState<StreamingArtist[]>([])

  // Selected Artist profile state
  const [selectedArtist, setSelectedArtist] = useState<string | null>(null)
  const [artistDetailsLoading, setArtistDetailsLoading] = useState(false)
  const [worldwideArtist, setWorldwideArtist] = useState<StreamingArtist | null>(null)
  const [worldwideSongs, setWorldwideSongs] = useState<StreamingTrack[]>([])
  const [worldwideAlbums, setWorldwideAlbums] = useState<StreamingAlbum[]>([])

  // Track adding state
  const [addingId, setAddingId] = useState<string | null>(null)
  const [addedIds, setAddedIds] = useState<Set<string>>(new Set())
  const [isAddingAll, setIsAddingAll] = useState(false)

  // Artist profile filter & pagination
  const [artistSongFilter, setArtistSongFilter] = useState('')
  const [artistPage, setArtistPage] = useState(0)
  const [hasMoreSongs, setHasMoreSongs] = useState(false)
  const [isLoadingMoreSongs, setIsLoadingMoreSongs] = useState(false)

  // Expanded album state
  const [expandedAlbumId, setExpandedAlbumId] = useState<string | null>(null)
  const [albumTracks, setAlbumTracks] = useState<Record<string, StreamingTrack[]>>({})
  const [loadingAlbumId, setLoadingAlbumId] = useState<string | null>(null)

  // Category tab for library artists (All vs God / Bhakti)
  const [artistTab, setArtistTab] = useState<'all' | 'devotional'>('all')

  // Local library artists
  const localArtists = useMemo(() => {
    const map = new Map<string, { name: string; songs: Song[]; artwork: string | null | undefined }>()
    allSongs.forEach((song) => {
      const art = (song.artist || 'Unknown Artist').trim()
      if (!map.has(art)) {
        map.set(art, { name: art, songs: [], artwork: song.signed_artwork_url || song.artwork_url })
      }
      map.get(art)!.songs.push(song)
    })
    return Array.from(map.values()).sort((a, b) => b.songs.length - a.songs.length)
  }, [allSongs])

  const bhaktiArtists = useMemo(() => {
    return localArtists.filter((a) =>
      a.songs.some((s) => isDevotionalSong(s)) ||
      isDevotionalSong({ title: '', artist: a.name } as any)
    )
  }, [localArtists])

  const displayedArtists = artistTab === 'devotional' ? bhaktiArtists : localArtists

  // If URL has search or artist param, trigger it automatically
  useEffect(() => {
    const artistFromParam = searchParams.get('artist') || searchParams.get('search')
    if (artistFromParam) {
      handleSelectArtist(artistFromParam)
    }
  }, [searchParams])

  // Live worldwide search
  useEffect(() => {
    if (!searchQuery.trim() || searchQuery.trim().length < 2) {
      setSearchResults([])
      return
    }

    const timer = setTimeout(async () => {
      setIsSearching(true)
      try {
        const results = await searchWorldwideArtists(searchQuery.trim())
        setSearchResults(results)
      } catch (err) {
        console.error(err)
      } finally {
        setIsSearching(false)
      }
    }, 300)

    return () => clearTimeout(timer)
  }, [searchQuery])

  // Select artist and load complete worldwide songs & albums
  const handleSelectArtist = async (artistName: string, artistId?: string) => {
    setSelectedArtist(artistName)
    setArtistDetailsLoading(true)
    setWorldwideSongs([])
    setWorldwideAlbums([])
    setArtistSongFilter('')
    setArtistPage(0)
    setHasMoreSongs(false)
    setExpandedAlbumId(null)

    try {
      const details = await getWorldwideArtistDetails(artistName, artistId, 0)
      setWorldwideArtist(details.artist)
      setWorldwideSongs(details.topSongs)
      setWorldwideAlbums(details.albums)
      setHasMoreSongs(Boolean(details.hasMoreSongs))
    } catch (err) {
      console.error('Failed to load artist details:', err)
      toast.error(`Could not load full catalog for ${artistName}`)
    } finally {
      setArtistDetailsLoading(false)
    }
  }

  // Sync deeper pages of songs for the active artist
  const handleSyncMoreSongs = async () => {
    if (!selectedArtist || isLoadingMoreSongs) return
    const nextPg = artistPage + 1
    setIsLoadingMoreSongs(true)
    try {
      const more = await getWorldwideArtistDetails(selectedArtist, worldwideArtist?.id, nextPg)
      const norm = (s: string) => s.toLowerCase().replace(/\(.*?\)|\[.*?\]/g, '').replace(/[^a-z0-9]/g, '')
      setWorldwideSongs((prev) => {
        const seen = new Set(prev.map((t) => `${norm(t.title)}__${norm(t.artist).slice(0, 12)}`))
        const additions = more.topSongs.filter((t) => {
          const k = `${norm(t.title)}__${norm(t.artist).slice(0, 12)}`
          if (!k || seen.has(k)) return false
          seen.add(k)
          return true
        })
        if (additions.length === 0) {
          toast.success(`All ${prev.length} available songs for ${selectedArtist} are synced!`)
        } else {
          toast.success(`Synced +${additions.length} more songs for ${selectedArtist}!`)
        }
        return [...prev, ...additions]
      })
      if (more.albums?.length) {
        setWorldwideAlbums((prev) => {
          const seen = new Set(prev.map((a) => norm(a.title)))
          return [...prev, ...more.albums.filter((a) => !seen.has(norm(a.title)))]
        })
      }
      setArtistPage(nextPg)
      setHasMoreSongs(Boolean(more.hasMoreSongs))
    } catch {
      toast.error(`Could not sync more songs for ${selectedArtist}`)
    } finally {
      setIsLoadingMoreSongs(false)
    }
  }

  // Play a worldwide streaming track directly
  const handlePlayStreamingTrack = (track: StreamingTrack) => {
    const playableSong = streamingTrackToSong(track)
    const queueSongs = worldwideSongs.map((t) => streamingTrackToSong(t))
    playSong(playableSong, queueSongs.length > 0 ? queueSongs : [playableSong])
  }

  // Add individual track to user's cloud library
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

  // Add all top songs of artist to user's cloud library
  const handleAddAllSongs = async () => {
    if (!worldwideSongs.length || isAddingAll) return
    setIsAddingAll(true)
    let addedCount = 0

    try {
      for (const track of worldwideSongs.slice(0, 15)) {
        try {
          await addSongToMusicCloud(track)
          setAddedIds((prev) => new Set(prev).add(track.id))
          addedCount++
        } catch {}
      }
      qc.invalidateQueries({ queryKey: ['songs'] })
      toast.success(`Added ${addedCount} songs by ${selectedArtist} to your Cloud Library!`)
    } catch {
      toast.error('Failed to add some songs')
    } finally {
      setIsAddingAll(false)
    }
  }

  // Expand album to see tracks
  const handleToggleAlbum = async (album: StreamingAlbum) => {
    if (expandedAlbumId === album.id) {
      setExpandedAlbumId(null)
      return
    }

    setExpandedAlbumId(album.id)
    if (!albumTracks[album.id]) {
      setLoadingAlbumId(album.id)
      try {
        const tracks = await getAlbumTracks(album.id)
        setAlbumTracks((prev) => ({ ...prev, [album.id]: tracks }))
      } catch (err) {
        toast.error('Failed to load album tracks')
      } finally {
        setLoadingAlbumId(null)
      }
    }
  }

  // Play all songs of current artist
  const handlePlayAll = () => {
    const queueSongs = worldwideSongs.map((t) => streamingTrackToSong(t))
    if (queueSongs.length > 0) {
      playQueue(queueSongs)
    }
  }

  // ==========================================
  // ARTIST DETAIL VIEW (WORLDWIDE + LOCAL)
  // ==========================================
  if (selectedArtist) {
    const localMatches = localArtists.find((a) => a.name.toLowerCase() === selectedArtist.toLowerCase())
    const heroImage =
      worldwideArtist?.artworkUrl ||
      localMatches?.artwork ||
      '/apple-touch-icon.png'

    const totalTracksCount = (worldwideSongs.length || localMatches?.songs.length) || 0

    return (
      <div className="pb-36 space-y-8 animate-in fade-in duration-200">
        <button
          onClick={() => {
            setSelectedArtist(null)
            setSearchParams({})
          }}
          className="inline-flex items-center gap-2 text-xs font-bold text-white/70 hover:text-white bg-white/5 hover:bg-white/10 px-4 py-2 rounded-full transition-all active:scale-95 border border-white/10 shadow-sm"
        >
          <ArrowLeft size={14} /> Back to All Artists
        </button>

        {/* Artist Hero Banner */}
        <div className="relative overflow-hidden rounded-3xl glass p-6 md:p-10 border border-white/10 shadow-2xl flex flex-col sm:flex-row items-center gap-6 md:gap-8">
          <div className="absolute top-0 right-0 w-96 h-96 bg-[#fa2d48]/15 rounded-full blur-3xl pointer-events-none" />
          <div className="absolute -left-10 -bottom-10 w-80 h-80 bg-purple-600/10 rounded-full blur-3xl pointer-events-none" />

          {/* Artist Avatar Circle */}
          <div className="relative w-36 h-36 md:w-48 md:h-48 rounded-full overflow-hidden border-4 border-[#fa2d48]/40 shadow-[0_8px_35px_rgba(250,45,72,0.4)] flex-shrink-0 group">
            <img src={heroImage} alt={selectedArtist} className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500" />
            <div className="absolute inset-0 ring-1 ring-white/20 rounded-full" />
          </div>

          {/* Info & Action Buttons */}
          <div className="flex-1 text-center sm:text-left min-w-0 space-y-2 relative z-10">
            <div className="flex items-center justify-center sm:justify-start gap-2">
              <span className="text-[11px] font-bold uppercase tracking-widest text-[#fa2d48] flex items-center gap-1.5">
                <Mic2 size={13} /> Worldwide Artist Profile
              </span>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#fa2d48]/15 text-[#fa2d48] border border-[#fa2d48]/30 flex items-center gap-1">
                <ShieldCheck size={11} /> Verified
              </span>
            </div>

            <h1 className="text-3xl md:text-5xl font-black text-brand-text tracking-tight">{selectedArtist}</h1>

            <div className="flex flex-wrap items-center justify-center sm:justify-start gap-3 text-xs text-brand-muted pt-1">
              <span>{worldwideArtist?.genre || 'Global Music'}</span>
              <span>•</span>
              <span>{totalTracksCount} Top Hits Available</span>
              {worldwideAlbums.length > 0 && (
                <>
                  <span>•</span>
                  <span>{worldwideAlbums.length} Albums</span>
                </>
              )}
            </div>

            {/* Action Bar */}
            <div className="pt-4 flex flex-wrap items-center justify-center sm:justify-start gap-3">
              {worldwideSongs.length > 0 && (
                <button
                  onClick={handlePlayAll}
                  className="inline-flex items-center gap-2 bg-[#fa2d48] hover:bg-[#fb445b] text-white font-bold text-xs px-6 py-3 rounded-full shadow-[0_4px_20px_rgba(250,45,72,0.4)] active:scale-95 transition-all"
                >
                  <Play size={16} fill="currentColor" /> Play Top Songs
                </button>
              )}

              {worldwideSongs.length > 0 && (
                <button
                  onClick={() => {
                    toggleShuffle()
                    handlePlayAll()
                  }}
                  className="inline-flex items-center gap-2 bg-white/10 hover:bg-white/15 text-white font-bold text-xs px-5 py-3 rounded-full border border-white/10 active:scale-95 transition-all"
                >
                  <Shuffle size={16} /> Shuffle
                </button>
              )}

              {worldwideSongs.length > 0 && (
                <button
                  onClick={handleAddAllSongs}
                  disabled={isAddingAll}
                  className="inline-flex items-center gap-2 bg-gradient-to-r from-emerald-500/20 to-teal-500/20 hover:from-emerald-500/30 hover:to-teal-500/30 text-emerald-400 font-bold text-xs px-5 py-3 rounded-full border border-emerald-500/30 active:scale-95 transition-all"
                >
                  {isAddingAll ? (
                    <>
                      <Loader2 size={15} className="animate-spin" />
                      <span>Adding to Cloud...</span>
                    </>
                  ) : (
                    <>
                      <Plus size={15} />
                      <span>+ Add All to My Cloud</span>
                    </>
                  )}
                </button>
              )}
            </div>
          </div>
        </div>

        {artistDetailsLoading && (
          <div className="text-center py-16 space-y-3">
            <Loader2 size={36} className="animate-spin text-[#fa2d48] mx-auto" />
            <p className="text-sm font-semibold text-brand-text">Loading songs & albums for {selectedArtist} across the world...</p>
          </div>
        )}

        {/* ALL SONGS ACROSS SOURCES (APPLE MUSIC + JIOSAAVN + SPOTIFY + YT) */}
        {worldwideSongs.length > 0 && (() => {
          const sf = artistSongFilter.trim().toLowerCase()
          const filteredArtistSongs = sf
            ? worldwideSongs.filter(
                (t) =>
                  t.title.toLowerCase().includes(sf) ||
                  t.album.toLowerCase().includes(sf) ||
                  t.artist.toLowerCase().includes(sf)
              )
            : worldwideSongs
          const displayedArtistSongs = filteredArtistSongs

          return (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-xl font-bold text-brand-text flex items-center gap-2">
                  <Music2 size={20} className="text-[#fa2d48]" />
                  <span>All Songs by {selectedArtist} ({filteredArtistSongs.length})</span>
                </h2>
                <div className="relative w-full sm:w-64">
                  <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-brand-muted" />
                  <input
                    type="text"
                    value={artistSongFilter}
                    onChange={(e) => setArtistSongFilter(e.target.value)}
                    placeholder={`Filter ${selectedArtist} songs...`}
                    className="w-full pl-8 pr-3 py-1.5 rounded-xl bg-brand-card border border-brand-border text-xs text-brand-text placeholder:text-brand-muted/60 focus:outline-none focus:border-[#fa2d48]/50"
                  />
                </div>
              </div>

              <div className="glass rounded-3xl border border-brand-border/60 divide-y divide-white/5 overflow-hidden">
                {displayedArtistSongs.map((track, i) => {
                  const isAdded = addedIds.has(track.id)
                  const isAdding = addingId === track.id

                  return (
                    <div
                      key={`${track.id}-${i}`}
                      className="flex items-center gap-3 p-3.5 hover:bg-white/[0.04] transition-all cursor-pointer group"
                      onClick={() => handlePlayStreamingTrack(track)}
                    >
                      <span className="w-7 text-center text-xs text-brand-muted tabular-nums group-hover:hidden">
                        {i + 1}
                      </span>
                      <button className="w-7 hidden group-hover:flex items-center justify-center text-[#fa2d48]">
                        <Play size={15} fill="currentColor" />
                      </button>

                      <img src={track.artworkUrl} alt={track.title} className="w-11 h-11 rounded-xl object-cover border border-white/10 flex-shrink-0" loading="lazy" />

                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-bold text-brand-text truncate group-hover:text-[#fa2d48] transition-colors">{track.title}</p>
                        <p className="text-xs text-brand-muted truncate">{track.artist} · {track.album} · {track.releaseYear}</p>
                      </div>

                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 hidden md:inline-block">
                        {track.source === 'saavn' ? '320k Saavn' : track.source === 'apple' ? 'Apple Master' : track.qualityBadge}
                      </span>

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
                            ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30'
                            : 'bg-white/10 hover:bg-[#fa2d48] text-white hover:border-[#fa2d48] border border-white/10 active:scale-95'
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

              {(hasMoreSongs || filteredArtistSongs.length >= 40) && !sf && (
                <div className="text-center pt-1">
                  <button
                    type="button"
                    onClick={handleSyncMoreSongs}
                    disabled={isLoadingMoreSongs}
                    className="inline-flex items-center gap-2 text-xs font-bold text-[#fa2d48] bg-[#fa2d48]/10 hover:bg-[#fa2d48]/20 border border-[#fa2d48]/30 px-5 py-2 rounded-full transition-all active:scale-95 disabled:opacity-60"
                  >
                    {isLoadingMoreSongs && <Loader2 size={13} className="animate-spin" />}
                    <span>
                      {isLoadingMoreSongs
                        ? `Syncing more songs for ${selectedArtist}...`
                        : `Sync More Songs by ${selectedArtist} (${filteredArtistSongs.length} loaded) →`}
                    </span>
                  </button>
                </div>
              )}
            </div>
          )
        })()}

        {/* ALBUMS & DISCOGRAPHY ACROSS THE WORLD */}
        {worldwideAlbums.length > 0 && (
          <div className="space-y-4">
            <h2 className="text-xl font-bold text-brand-text flex items-center gap-2">
              <Disc3 size={20} className="text-[#fa2d48]" />
              <span>Albums &amp; Discography ({worldwideAlbums.length})</span>
            </h2>

            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
              {worldwideAlbums.map((album) => {
                const isExpanded = expandedAlbumId === album.id
                return (
                  <div
                    key={album.id}
                    onClick={() => handleToggleAlbum(album)}
                    className="glass rounded-2xl p-3 border border-brand-border/60 hover:border-[#fa2d48]/50 transition-all cursor-pointer group flex flex-col justify-between"
                  >
                    <div>
                      <div className="relative aspect-square rounded-xl overflow-hidden mb-2.5 shadow-md">
                        <img src={album.artworkUrl} alt={album.title} className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300" />
                        <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity">
                          <div className="w-10 h-10 rounded-full bg-[#fa2d48] text-white flex items-center justify-center shadow-lg">
                            <Disc3 size={18} />
                          </div>
                        </div>
                      </div>
                      <h4 className="font-bold text-sm text-brand-text truncate group-hover:text-[#fa2d48] transition-colors">{album.title}</h4>
                      <p className="text-xs text-brand-muted truncate">{album.year} · {album.trackCount} tracks</p>
                    </div>

                    <button className="mt-2 w-full py-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-white/80 text-[11px] font-semibold transition-colors">
                      {isExpanded ? 'Hide Tracks ▲' : 'View Tracks ▼'}
                    </button>
                  </div>
                )
              })}
            </div>

            {/* Expanded Album Tracks Drawer */}
            {expandedAlbumId && (
              <div className="glass rounded-3xl p-5 border border-[#fa2d48]/30 shadow-2xl space-y-3 animate-in fade-in slide-in-from-top-2">
                <div className="flex items-center justify-between">
                  <h3 className="font-bold text-base text-brand-text flex items-center gap-2">
                    <Disc3 size={18} className="text-[#fa2d48]" />
                    <span>Album Tracks</span>
                  </h3>
                  <button onClick={() => setExpandedAlbumId(null)} className="text-xs text-white/60 hover:text-white">
                    Close
                  </button>
                </div>

                {loadingAlbumId ? (
                  <div className="py-8 text-center space-y-2">
                    <Loader2 size={24} className="animate-spin text-[#fa2d48] mx-auto" />
                    <p className="text-xs text-brand-muted">Loading full album tracks...</p>
                  </div>
                ) : albumTracks[expandedAlbumId]?.length ? (
                  <div className="divide-y divide-white/5">
                    {albumTracks[expandedAlbumId].map((track, i) => (
                      <div
                        key={track.id}
                        className="flex items-center justify-between py-2.5 px-2 hover:bg-white/5 rounded-xl cursor-pointer"
                        onClick={() => handlePlayStreamingTrack(track)}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <span className="text-xs text-brand-muted tabular-nums w-4 text-center">{i + 1}</span>
                          <img src={track.artworkUrl} alt={track.title} className="w-9 h-9 rounded-lg object-cover" />
                          <div className="min-w-0">
                            <p className="text-xs font-bold text-brand-text truncate">{track.title}</p>
                            <p className="text-[10px] text-brand-muted">{formatDuration(track.durationSeconds)}</p>
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation()
                            handleAddTrack(track)
                          }}
                          className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-[#fa2d48]/20 text-[#fa2d48] hover:bg-[#fa2d48] hover:text-white transition-all"
                        >
                          + Add
                        </button>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-brand-muted py-4 text-center">No tracks available for this album.</p>
                )}
              </div>
            )}
          </div>
        )}

        {/* LOCAL SONGS ALREADY IN LIBRARY FOR THIS ARTIST */}
        {localMatches && localMatches.songs.length > 0 && (
          <div className="space-y-3 pt-4 border-t border-white/10">
            <h2 className="text-lg font-bold text-brand-text flex items-center gap-2">
              <Heart size={18} className="text-[#fa2d48]" />
              <span>In Your Cloud Library ({localMatches.songs.length})</span>
            </h2>
            <div className="glass rounded-2xl border border-white/10 divide-y divide-white/5 relative">
              {localMatches.songs.map((song, i) => (
                <SongRow key={song.id} song={song} index={i} queue={localMatches.songs} showAlbum />
              ))}
            </div>
          </div>
        )}
      </div>
    )
  }

  // ==========================================
  // ARTISTS MAIN PAGE (SEARCH ANY ARTIST WORLDWIDE + LOCAL LIBRARY)
  // ==========================================
  return (
    <div className="pb-36 space-y-8">
      {/* Top Header */}
      <div>
        <div className="flex items-center gap-2">
          <span className="w-2 h-2 rounded-full bg-[#fa2d48] animate-ping" />
          <span className="text-[11px] font-black uppercase tracking-wider text-[#fa2d48]">
            Apple Music Artist Catalog
          </span>
        </div>
        <h1 className="text-3xl md:text-4xl font-black text-brand-text tracking-tight mt-1">
          Explore Artists Worldwide
        </h1>
        <p className="text-xs text-brand-muted mt-1">
          Search any artist in the world to explore their top songs, albums, and discography.
        </p>
      </div>

      {/* WORLDWIDE ARTIST SEARCH BAR */}
      <div className="relative">
        <Search size={22} className="absolute left-4 top-1/2 -translate-y-1/2 text-white/50" />
        <input
          type="search"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Search any artist in the world (e.g. Arijit Singh, Taylor Swift, Pujya Rameshbhai Oza, Kinjal Dave)..."
          className="w-full bg-white/[0.06] backdrop-blur-2xl border border-white/[0.12] rounded-3xl pl-12 pr-12 py-4 text-brand-text placeholder:text-white/40 focus:outline-none focus:border-[#fa2d48]/60 focus:ring-2 focus:ring-[#fa2d48]/25 text-sm md:text-base font-medium transition-all shadow-[0_8px_32px_rgba(0,0,0,0.3)]"
        />
        {isSearching && (
          <div className="absolute right-4 top-1/2 -translate-y-1/2">
            <Loader2 size={18} className="animate-spin text-[#fa2d48]" />
          </div>
        )}
      </div>

      {/* QUICK POPULAR ARTIST CHIPS */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-none">
        <span className="text-xs font-bold text-brand-muted flex items-center gap-1 whitespace-nowrap mr-1">
          <Sparkles size={13} className="text-[#fa2d48]" /> Trending:
        </span>
        {POPULAR_ARTISTS.map((name) => (
          <button
            key={name}
            onClick={() => handleSelectArtist(name)}
            className="px-3.5 py-1.5 rounded-full bg-white/[0.05] hover:bg-[#fa2d48]/20 border border-white/10 hover:border-[#fa2d48]/40 text-xs font-bold text-white flex items-center gap-1.5 whitespace-nowrap transition-all active:scale-95 shadow-sm"
          >
            <Mic2 size={12} className="text-[#fa2d48]" />
            <span>{name}</span>
          </button>
        ))}
      </div>

      {/* LIVE SEARCH RESULTS DROPDOWN / CARDS */}
      {searchResults.length > 0 && (
        <div className="space-y-3">
          <h2 className="text-base font-bold text-brand-text flex items-center gap-2">
            <Globe size={16} className="text-[#fa2d48]" />
            <span>Search Results for &ldquo;{searchQuery}&rdquo;</span>
          </h2>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4">
            {searchResults.map((artist) => (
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
                  View Discography →
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ARTISTS FROM USER'S PERSONAL CLOUD LIBRARY */}
      <div className="space-y-4 pt-4 border-t border-white/10">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-xl font-bold text-brand-text flex items-center gap-2">
              <Mic2 size={20} className="text-[#fa2d48]" />
              <span>Artists in Your Library ({displayedArtists.length})</span>
            </h2>
            <p className="text-xs text-brand-muted">Artists from your uploaded songs and saved streaming links</p>
          </div>

          {/* Artist Category Switcher (All vs Bhakti / God Artists) */}
          <div className="flex items-center gap-2 p-1 rounded-2xl bg-white/[0.04] border border-white/10 self-start sm:self-auto">
            <button
              type="button"
              onClick={() => setArtistTab('all')}
              className={`py-1.5 px-3 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5 active:scale-95 ${
                artistTab === 'all'
                  ? 'bg-[#fa2d48] text-white shadow-[0_2px_10px_rgba(250,45,72,0.4)]'
                  : 'text-white/60 hover:text-white'
              }`}
            >
              <Mic2 size={13} />
              <span>All ({localArtists.length})</span>
            </button>

            <button
              type="button"
              onClick={() => setArtistTab('devotional')}
              className={`py-1.5 px-3 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5 active:scale-95 ${
                artistTab === 'devotional'
                  ? 'bg-gradient-to-r from-amber-500 to-red-500 text-white shadow-[0_2px_12px_rgba(245,158,11,0.4)]'
                  : 'text-amber-400 hover:text-amber-300'
              }`}
            >
              <Heart size={13} />
              <span>Bhakti / God ({bhaktiArtists.length})</span>
            </button>
          </div>
        </div>

        {displayedArtists.length === 0 ? (
          <div className="text-center py-12 text-brand-muted glass rounded-3xl border border-white/5 space-y-2">
            <Mic2 size={40} className="mx-auto opacity-30 text-[#fa2d48]" />
            <p className="font-semibold text-sm text-brand-text">
              {artistTab === 'devotional' ? 'No Bhakti / God artists in library yet' : 'No artists saved in library yet'}
            </p>
            <p className="text-xs max-w-sm mx-auto">
              {artistTab === 'devotional'
                ? 'Search for Pujya Rameshbhai Oza, Gulshan Kumar or any devotional singer above to add their bhajans!'
                : 'Use the search bar above to explore any artist worldwide and click "+ Add to My Cloud" to save them!'}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-6">
            {displayedArtists.map((artist) => (
              <div
                key={artist.name}
                onClick={() => handleSelectArtist(artist.name)}
                className="group cursor-pointer text-center flex flex-col items-center p-3 rounded-2xl hover:bg-white/[0.04] transition-all duration-300 relative"
              >
                <div className="relative w-28 h-28 md:w-36 md:h-36 mb-3 rounded-full overflow-hidden border-2 border-white/10 group-hover:border-[#fa2d48] transition-all duration-300 shadow-lg group-hover:shadow-[0_4px_25px_rgba(250,45,72,0.35)]">
                  <AlbumArt src={artist.artwork} alt={artist.name} size="full" className="rounded-full object-cover group-hover:scale-105 transition-transform duration-300" />
                  <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity rounded-full">
                    <div className="w-11 h-11 rounded-full bg-[#fa2d48] text-white flex items-center justify-center shadow-lg transform scale-90 group-hover:scale-100 transition-transform">
                      <Play size={18} fill="currentColor" className="ml-0.5" />
                    </div>
                  </div>
                </div>
                <h3 className="font-bold text-brand-text text-sm group-hover:text-[#fa2d48] transition-colors truncate max-w-full px-2">
                  {artist.name}
                </h3>
                <p className="text-xs text-brand-muted">
                  {artist.songs.length} {artist.songs.length === 1 ? 'song' : 'songs'} in Library
                </p>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
