import React from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import {
  Search, Music, Upload, Disc3, Tag, Mic2, List, Play, Shuffle,
  SlidersHorizontal, Check, Volume2, Sparkles, HeartHandshake
} from 'lucide-react'
import { useSongs } from '@/hooks/useSongs'
import { useLibraryStore, type ViewMode, type SortOption, type QualityFilter } from '@/stores/libraryStore'
import { useShallow } from 'zustand/react/shallow'
import { usePlayerStore } from '@/stores/playerStore'
import { SongRow } from '@/components/library/SongRow'
import { SongRowSkeleton } from '@/components/ui/LoadingSkeleton'
import { AlbumArt } from '@/components/ui/AlbumArt'
import { isDevotionalSong, getDevotionalSongs } from '@/lib/devotional'
import { formatDuration } from '@/lib/utils'
import type { Song } from '@/types'

export function SongsPage() {
  const { isLoading } = useSongs()
  const [searchParams] = useSearchParams()
  const {
    searchQuery, setSearchQuery,
    sortBy, setSortBy,
    selectedGenre, setSelectedGenre,
    viewMode, setViewMode,
    qualityFilter, setQualityFilter,
    getFilteredSongs, getAvailableGenres,
    songs: rawSongs
  } = useLibraryStore()

  const { playQueue, toggleShuffle } = usePlayerStore(
    useShallow((s) => ({ playQueue: s.playQueue, toggleShuffle: s.toggleShuffle }))
  )

  // Handle URL parameters for direct tab navigation (e.g. /songs?view=devotional)
  React.useEffect(() => {
    const view = searchParams.get('view') || searchParams.get('tab')
    if (view === 'devotional' || view === 'album' || view === 'genre' || view === 'artist' || view === 'list') {
      setViewMode(view as ViewMode)
    }
  }, [searchParams, setViewMode])

  const songs = getFilteredSongs()
  const availableGenres = getAvailableGenres()
  const devotionalSongs = React.useMemo(() => {
    // When in devotional mode, search across all library songs matching search query
    const base = viewMode === 'devotional' ? rawSongs : songs
    let filtered = getDevotionalSongs(base)
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase()
      filtered = filtered.filter(s => s.title.toLowerCase().includes(q) || s.artist.toLowerCase().includes(q))
    }
    return filtered
  }, [songs, rawSongs, viewMode, searchQuery])

  // Helper to group songs by Album
  const albumGroups = React.useMemo(() => {
    const groups: Record<string, { title: string; artist: string; artworkUrl?: string | null; year?: number | null; songs: Song[] }> = {}

    songs.forEach((song) => {
      const albumKey = song.album?.title || (song.album_id ? 'Album Release' : 'Singles & Standalone')
      if (!groups[albumKey]) {
        groups[albumKey] = {
          title: albumKey,
          artist: song.album?.artist || song.artist,
          artworkUrl: song.album?.signed_artwork_url || song.album?.artwork_url || song.signed_artwork_url || song.artwork_url,
          year: song.album?.release_year || song.release_year,
          songs: [],
        }
      }
      groups[albumKey].songs.push(song)
    })

    return Object.values(groups).sort((a, b) => {
      // Put Singles at the end
      if (a.title === 'Singles & Standalone') return 1
      if (b.title === 'Singles & Standalone') return -1
      return a.title.localeCompare(b.title)
    })
  }, [songs])

  // Helper to group songs by Genre
  const genreGroups = React.useMemo(() => {
    const groups: Record<string, { genre: string; songs: Song[] }> = {}

    songs.forEach((song) => {
      const g = (song.genre || 'Soundtrack').trim()
      if (!groups[g]) {
        groups[g] = { genre: g, songs: [] }
      }
      groups[g].songs.push(song)
    })

    return Object.values(groups).sort((a, b) => b.songs.length - a.songs.length)
  }, [songs])

  // Helper to group songs by Artist
  const artistGroups = React.useMemo(() => {
    const groups: Record<string, { artist: string; songs: Song[] }> = {}

    songs.forEach((song) => {
      const art = song.artist || 'Unknown Artist'
      if (!groups[art]) {
        groups[art] = { artist: art, songs: [] }
      }
      groups[art].songs.push(song)
    })

    return Object.values(groups).sort((a, b) => b.songs.length - a.songs.length)
  }, [songs])

  const handlePlayAlbum = (albumSongs: Song[]) => {
    if (albumSongs.length > 0) playQueue(albumSongs)
  }

  const handleShuffleAlbum = (albumSongs: Song[]) => {
    if (albumSongs.length > 0) {
      toggleShuffle()
      playQueue(albumSongs)
    }
  }

  return (
    <div className="pb-32 space-y-6">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl md:text-3xl font-bold text-brand-text">Music Library</h1>
          <p className="text-xs text-brand-muted mt-0.5">
            {songs.length} tracks in collection · {albumGroups.length} albums · {availableGenres.length} genres
          </p>
        </div>

        <Link
          to="/upload"
          className="flex items-center gap-2 bg-gradient-to-r from-[#fa2d48] to-[#fb5870] text-white font-bold text-xs px-4 py-2.5 rounded-2xl shadow-[0_2px_14px_rgba(250,45,72,0.4)] hover:brightness-110 active:scale-95 transition-all self-start sm:self-auto"
        >
          <Sparkles size={15} />
          <span>Add Songs (Spotify · YT · Apple)</span>
        </Link>
      </div>

      {/* View Mode Segmented Controls */}
      <div className="flex items-center gap-1.5 p-1 rounded-2xl bg-white/[0.04] border border-white/10 max-w-lg overflow-x-auto scrollbar-none">
        <button
          type="button"
          onClick={() => setViewMode('list')}
          className={`flex-1 py-2 px-3 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5 whitespace-nowrap ${
            viewMode === 'list'
              ? 'bg-[#fa2d48] text-white shadow-[0_2px_10px_rgba(250,45,72,0.4)]'
              : 'text-white/60 hover:text-white'
          }`}
        >
          <List size={14} />
          <span>All Songs</span>
        </button>

        <button
          type="button"
          onClick={() => setViewMode('album')}
          className={`flex-1 py-2 px-3 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5 whitespace-nowrap ${
            viewMode === 'album'
              ? 'bg-[#fa2d48] text-white shadow-[0_2px_10px_rgba(250,45,72,0.4)]'
              : 'text-white/60 hover:text-white'
          }`}
        >
          <Disc3 size={14} />
          <span>Album Wise</span>
        </button>

        <button
          type="button"
          onClick={() => setViewMode('genre')}
          className={`flex-1 py-2 px-3 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5 whitespace-nowrap ${
            viewMode === 'genre'
              ? 'bg-[#fa2d48] text-white shadow-[0_2px_10px_rgba(250,45,72,0.4)]'
              : 'text-white/60 hover:text-white'
          }`}
        >
          <Tag size={14} />
          <span>Genre Wise</span>
        </button>

        <button
          type="button"
          onClick={() => setViewMode('artist')}
          className={`flex-1 py-2 px-3 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5 whitespace-nowrap ${
            viewMode === 'artist'
              ? 'bg-[#fa2d48] text-white shadow-[0_2px_10px_rgba(250,45,72,0.4)]'
              : 'text-white/60 hover:text-white'
          }`}
        >
          <Mic2 size={14} />
          <span>Artist Wise</span>
        </button>

        <button
          type="button"
          onClick={() => setViewMode('devotional')}
          className={`flex-1 py-2 px-3 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5 whitespace-nowrap ${
            viewMode === 'devotional'
              ? 'bg-gradient-to-r from-amber-500 to-red-500 text-white shadow-[0_2px_12px_rgba(245,158,11,0.4)]'
              : 'text-amber-400 hover:text-amber-300'
          }`}
        >
          <Sparkles size={13} />
          <span>God / Bhakti ({devotionalSongs.length})</span>
        </button>
      </div>

      {/* Genre Filter Pills Bar */}
      {availableGenres.length > 0 && (
        <div className="space-y-1.5">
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
              All Genres ({songs.length})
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
        </div>
      )}

      {/* Search, Quality & Sorting Toolbar */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-white/50" />
          <input
            type="text"
            placeholder="Search by title, artist, album, genre..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-10 pr-4 py-3 rounded-2xl bg-white/[0.06] backdrop-blur-2xl border border-white/[0.12] text-sm text-brand-text placeholder:text-white/40 focus:outline-none focus:border-[#fa2d48]/50 transition-all shadow-sm"
          />
        </div>

        {/* Quality Filter pills */}
        <div className="flex items-center gap-1.5 bg-brand-card/60 border border-brand-border rounded-xl p-1">
          <button
            type="button"
            onClick={() => setQualityFilter('all')}
            className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-all ${
              qualityFilter === 'all' ? 'bg-white/15 text-white' : 'text-brand-muted hover:text-white'
            }`}
          >
            All
          </button>
          <button
            type="button"
            onClick={() => setQualityFilter('atmos')}
            className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-all flex items-center gap-1 ${
              qualityFilter === 'atmos' ? 'bg-[#fa2d48] text-white shadow-sm' : 'text-brand-muted hover:text-white'
            }`}
          >
            <span>Dolby Atmos</span>
          </button>
          <button
            type="button"
            onClick={() => setQualityFilter('lossless')}
            className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-all ${
              qualityFilter === 'lossless' ? 'bg-purple-600 text-white shadow-sm' : 'text-brand-muted hover:text-white'
            }`}
          >
            <span>Lossless</span>
          </button>
        </div>

        {/* Sorting Dropdown */}
        <select
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value as SortOption)}
          className="bg-brand-card/60 border border-brand-border rounded-xl px-4 py-2.5 text-xs font-semibold text-brand-text focus:outline-none focus:border-[#fa2d48]/50 cursor-pointer"
        >
          <option value="newest">Sort: Newest Added</option>
          <option value="oldest">Sort: Oldest Added</option>
          <option value="alpha">Sort: Title (A-Z)</option>
          <option value="artist">Sort: By Artist</option>
          <option value="plays">Sort: Most Played</option>
          <option value="duration">Sort: Longest Duration</option>
        </select>
      </div>

      {/* Main Content Render based on View Mode */}
      {isLoading ? (
        <div className="glass rounded-2xl overflow-hidden border border-brand-border/50">
          {Array.from({ length: 8 }).map((_, i) => <SongRowSkeleton key={i} />)}
        </div>
      ) : songs.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-20 text-brand-muted gap-4 glass rounded-3xl border border-white/5">
          <div className="w-16 h-16 rounded-2xl bg-[#fa2d48]/10 border border-[#fa2d48]/20 flex items-center justify-center text-[#fa2d48]">
            <Music size={32} />
          </div>
          <div className="text-center">
            <p className="font-semibold text-brand-text text-base">
              {searchQuery || selectedGenre !== 'all' ? 'No songs match your filters' : 'Your music library is empty'}
            </p>
            <p className="text-xs text-brand-muted mt-1">
              Add songs instantly from Spotify, YouTube Music, or Apple Music in seconds
            </p>
          </div>
          <Link
            to="/upload"
            className="mt-2 inline-flex items-center gap-2 bg-[#fa2d48] text-white font-bold text-xs px-5 py-2.5 rounded-xl shadow-[0_4px_16px_rgba(250,45,72,0.4)] hover:bg-[#e0263e] active:scale-95 transition-all"
          >
            <Sparkles size={14} /> Add Songs Now
          </Link>
        </div>
      ) : viewMode === 'list' ? (
        /* Standard All Songs List View */
        <div className="glass rounded-2xl border border-brand-border/50 divide-y divide-white/5 relative">
          {songs.map((song, i) => (
            <SongRow key={song.id} song={song} index={i} queue={songs} showAlbum />
          ))}
        </div>
      ) : viewMode === 'album' ? (
        /* ALBUM-WISE GROUPING VIEW */
        <div className="space-y-8">
          {albumGroups.map((album) => {
            const albumDuration = album.songs.reduce((acc, s) => acc + (s.duration_seconds || 0), 0)

            return (
              <div
                key={album.title}
                className="glass rounded-3xl overflow-hidden border border-white/10 shadow-xl bg-white/[0.02]"
              >
                {/* Album Header Banner */}
                <div className="p-5 md:p-6 bg-gradient-to-r from-white/[0.04] to-transparent border-b border-white/5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                  <div className="flex items-center gap-4 min-w-0">
                    <AlbumArt
                      src={album.artworkUrl}
                      alt={album.title}
                      size="lg"
                      className="w-16 h-16 md:w-20 md:h-20 rounded-2xl shadow-lg border border-white/10 flex-shrink-0"
                    />
                    <div className="min-w-0">
                      <p className="text-[11px] font-bold uppercase tracking-wider text-[#fa2d48]">
                        Album · {album.year || '2024'}
                      </p>
                      <h3 className="text-lg md:text-xl font-black text-brand-text truncate">
                        {album.title}
                      </h3>
                      <p className="text-xs text-brand-muted truncate">
                        {album.artist} · {album.songs.length} {album.songs.length === 1 ? 'song' : 'songs'} ({formatDuration(albumDuration)})
                      </p>
                    </div>
                  </div>

                  {/* Album Play & Shuffle Actions */}
                  <div className="flex items-center gap-2 flex-shrink-0 self-end sm:self-auto">
                    <button
                      type="button"
                      onClick={() => handlePlayAlbum(album.songs)}
                      className="px-4 py-2 rounded-xl bg-white text-black font-bold text-xs flex items-center gap-1.5 shadow-md hover:scale-105 active:scale-95 transition-all"
                    >
                      <Play size={14} className="fill-black" />
                      <span>Play Album</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleShuffleAlbum(album.songs)}
                      className="p-2 rounded-xl bg-white/10 hover:bg-white/15 text-white active:scale-95 transition-all"
                      title="Shuffle Album"
                    >
                      <Shuffle size={15} />
                    </button>
                  </div>
                </div>

                {/* Album Tracklist */}
                <div className="divide-y divide-white/5">
                  {album.songs.map((song, i) => (
                    <SongRow key={song.id} song={song} index={i} queue={album.songs} />
                  ))}
                </div>
              </div>
            )
          })}
        </div>
      ) : viewMode === 'genre' ? (
        /* GENRE-WISE GROUPING VIEW */
        <div className="space-y-8">
          {genreGroups.map((group) => {
            const genreDuration = group.songs.reduce((acc, s) => acc + (s.duration_seconds || 0), 0)

            return (
              <div
                key={group.genre}
                className="glass rounded-3xl overflow-hidden border border-white/10 shadow-xl bg-white/[0.02]"
              >
                {/* Genre Header Banner */}
                <div className="p-5 md:p-6 bg-gradient-to-r from-[#fa2d48]/10 via-purple-600/5 to-transparent border-b border-white/5 flex items-center justify-between gap-4">
                  <div className="flex items-center gap-3">
                    <div className="w-12 h-12 rounded-2xl bg-[#fa2d48]/20 flex items-center justify-center text-[#fa2d48] border border-[#fa2d48]/30 shadow-md">
                      <Tag size={20} />
                    </div>
                    <div>
                      <h3 className="text-lg md:text-xl font-black text-brand-text">
                        {group.genre}
                      </h3>
                      <p className="text-xs text-brand-muted">
                        {group.songs.length} tracks · {formatDuration(genreDuration)} total playback
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => handlePlayAlbum(group.songs)}
                    className="px-4 py-2 rounded-xl bg-[#fa2d48] text-white font-bold text-xs flex items-center gap-1.5 shadow-[0_2px_12px_rgba(250,45,72,0.35)] hover:brightness-110 active:scale-95 transition-all"
                  >
                    <Play size={14} className="fill-white" />
                    <span>Play Mix</span>
                  </button>
                </div>

                {/* Genre Tracklist */}
                <div className="divide-y divide-white/5">
                  {group.songs.map((song, i) => (
                    <SongRow key={song.id} song={song} index={i} queue={group.songs} showAlbum />
                  ))}
                </div>
              </div>
            )
          })}
        </div>
      ) : viewMode === 'devotional' ? (
        /* DEVOTIONAL & GOD SONGS DEDICATED VIEW */
        <div className="space-y-6">
          <div className="p-6 md:p-8 rounded-3xl bg-gradient-to-r from-amber-500/15 via-red-500/10 to-purple-600/10 border border-amber-500/30 shadow-2xl relative overflow-hidden flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
            <div className="absolute top-0 right-0 w-80 h-80 bg-amber-500/10 rounded-full blur-3xl pointer-events-none" />
            <div className="space-y-1 relative z-10">
              <span className="text-[11px] font-bold uppercase tracking-wider text-amber-400 flex items-center gap-1.5">
                <Sparkles size={12} /> Divine Sanctuary
              </span>
              <h2 className="text-2xl md:text-3xl font-black text-white">
                Bhakti &amp; Devotional Songs ({devotionalSongs.length})
              </h2>
              <p className="text-xs text-white/60">
                Spiritual bhajans, aartis, chalisa, and shlokas curated separately
              </p>
            </div>

            {devotionalSongs.length > 0 && (
              <div className="flex items-center gap-2 relative z-10 self-stretch sm:self-auto">
                <button
                  type="button"
                  onClick={() => playQueue(devotionalSongs)}
                  className="flex-1 sm:flex-initial px-5 py-2.5 rounded-full bg-gradient-to-r from-amber-500 to-red-500 text-white font-bold text-xs flex items-center justify-center gap-2 shadow-[0_4px_16px_rgba(245,158,11,0.4)] hover:brightness-110 active:scale-95 transition-all"
                >
                  <Play size={14} fill="currentColor" />
                  <span>Play All Bhakti Songs</span>
                </button>
              </div>
            )}
          </div>

          {devotionalSongs.length === 0 ? (
            <div className="glass rounded-3xl p-12 text-center border border-white/10 space-y-3">
              <Sparkles size={34} className="mx-auto mb-2 text-amber-400" />
              <h3 className="text-base font-bold text-white">No Bhakti / God songs in library yet</h3>
              <p className="text-xs text-white/50 max-w-sm mx-auto">
                Paste any YouTube Music, Spotify, or Apple Music link for Hanuman Chalisa, Shiv Tandav, Krishna Bhajan or Aarti, and it will automatically appear here!
              </p>
              <Link
                to="/upload"
                className="inline-flex items-center gap-2 bg-[#fa2d48] text-white font-bold text-xs px-5 py-2.5 rounded-full mt-2 hover:brightness-110 active:scale-95 transition-all shadow-[0_2px_12px_rgba(250,45,72,0.4)]"
              >
                <Sparkles size={14} /> Ingest Bhakti Song Link
              </Link>
            </div>
          ) : (
            <div className="glass rounded-2xl border border-white/10 divide-y divide-white/5 relative">
              {devotionalSongs.map((song, i) => (
                <SongRow key={song.id} song={song} index={i} queue={devotionalSongs} showAlbum />
              ))}
            </div>
          )}
        </div>
      ) : (
        /* ARTIST-WISE GROUPING VIEW */
        <div className="space-y-8">
          {artistGroups.map((group) => (
            <div
              key={group.artist}
              className="glass rounded-3xl overflow-hidden border border-white/10 shadow-xl bg-white/[0.02]"
            >
              <div className="p-5 md:p-6 bg-gradient-to-r from-blue-600/10 via-white/[0.03] to-transparent border-b border-white/5 flex items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <div className="w-12 h-12 rounded-2xl bg-blue-500/20 flex items-center justify-center text-blue-400 border border-blue-500/30 shadow-md">
                    <Mic2 size={20} />
                  </div>
                  <div>
                    <h3 className="text-lg md:text-xl font-black text-brand-text">
                      {group.artist}
                    </h3>
                    <p className="text-xs text-brand-muted">
                      {group.songs.length} {group.songs.length === 1 ? 'song' : 'songs'} in library
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => handlePlayAlbum(group.songs)}
                  className="px-4 py-2 rounded-xl bg-white text-black font-bold text-xs flex items-center gap-1.5 shadow-md hover:scale-105 active:scale-95 transition-all"
                >
                  <Play size={14} className="fill-black" />
                  <span>Play Artist</span>
                </button>
              </div>

              <div className="divide-y divide-white/5">
                {group.songs.map((song, i) => (
                  <SongRow key={song.id} song={song} index={i} queue={group.songs} showAlbum />
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
