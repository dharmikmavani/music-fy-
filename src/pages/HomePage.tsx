import { useState, useMemo, useEffect, useRef } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'react-hot-toast'
import {
  Play, Disc3, Upload, Sparkles, Disc,
  Music2, Mic2, ListMusic,
  Plus, Check, Star, ChevronRight, ChevronLeft, Flame, Heart,
  Sun, Moon, Settings, ShieldCheck, Loader2, ChevronDown, ChevronUp,
  TrendingUp, Clock, Radio, Shuffle, Search, Bell, Headphones,
  Zap, Volume2, Award, Compass, ArrowRight, Share2, Globe, Film
} from 'lucide-react'
import { useSongs, useAlbums, useRecentlyPlayed, useFavourites } from '@/hooks/useSongs'
import { useAuthStore } from '@/stores/authStore'
import { useShallow } from 'zustand/react/shallow'
import { usePlayerStore } from '@/stores/playerStore'
import { usePlaylistStore } from '@/stores/playlistStore'
import { useThemeStore } from '@/stores/themeStore'
import { AlbumCard } from '@/components/library/AlbumCard'
import { AlbumArt } from '@/components/ui/AlbumArt'
import { SongRow } from '@/components/library/SongRow'
import { PageSkeleton } from '@/components/ui/LoadingSkeleton'
import { UniversalLinkPasteBar } from '@/components/streaming/UniversalLinkPasteBar'
import { StreamingAlbumModal } from '@/components/streaming/StreamingAlbumModal'
import { getDevotionalSongs } from '@/lib/devotional'
import {
  getLatestReleases,
  getLiveCharts,
  getLiveAlbumsCatalog,
  addSongToMusicCloud,
  streamingTrackToSong,
  type StreamingTrack,
  type StreamingAlbum,
  type GenreCategory
} from '@/services/streamingImport'
import type { Song } from '@/types'
import {
  TOP_CHARTS_INDIA,
  PUNJABI_HITS,
  HIPHOP_INDIA,
  GLOBAL_TOP_HITS,
  LATEST_ALBUMS
} from '@/data/curatedCharts'


// Spotlight blockbuster hero banners
interface SpotlightHero {
  id: string
  title: string
  subtitle: string
  artist: string
  tag: string
  qualityBadge: string
  gradient: string
  accentColor: string
  bgImage: string
  category: GenreCategory
  sampleTrack: StreamingTrack
}

const SPOTLIGHT_HEROES: SpotlightHero[] = [
  {
    id: 'spotlight-bollywood',
    title: 'Hoor & Bollywood Masterpieces',
    subtitle: 'Soulful Blockbusters',
    artist: 'Sachin-Jigar, Atif Aslam & Arijit Singh',
    tag: 'CHART TOPPER #1',
    qualityBadge: 'Dolby Atmos · 320k Master',
    gradient: 'from-[#fa2d48] via-[#9e0c2a] to-[#120206]',
    accentColor: '#fa2d48',
    bgImage: 'https://is1-ssl.mzstatic.com/image/thumb/Music124/v4/bd/25/9a/bd259a04-aee2-9b60-0631-a7de4e3cfa4a/8902894358989_cover.jpg/1000x1000bb.jpg',
    category: 'bollywood',
    sampleTrack: TOP_CHARTS_INDIA[4] || TOP_CHARTS_INDIA[0],
  },
  {
    id: 'spotlight-tauba',
    title: 'Tauba Tauba & Bad Newz',
    subtitle: 'Viral Dance Sensation',
    artist: 'Karan Aujla',
    tag: 'GLOBAL VIRAL',
    qualityBadge: 'Apple Lossless · 320k',
    gradient: 'from-[#f59e0b] via-[#b45309] to-[#1a0802]',
    accentColor: '#f59e0b',
    bgImage: 'https://is1-ssl.mzstatic.com/image/thumb/Music211/v4/79/d2/01/79d201d2-e54d-5604-81fb-313f30db7219/198588533581.jpg/1000x1000bb.jpg',
    category: 'bollywood',
    sampleTrack: TOP_CHARTS_INDIA[0],
  },
  {
    id: 'spotlight-punjabi',
    title: 'Street Dreams & Punjabi Wave',
    subtitle: 'High-Octane Bangers',
    artist: 'Karan Aujla, Diljit Dosanjh & DIVINE',
    tag: 'TRENDING HEAT',
    qualityBadge: 'Spatial Audio · Ultra HD',
    gradient: 'from-[#8b5cf6] via-[#5b21b6] to-[#0f041e]',
    accentColor: '#8b5cf6',
    bgImage: 'https://is1-ssl.mzstatic.com/image/thumb/Music116/v4/91/97/ad/9197ad67-b78b-0bf2-085e-b76e19195b23/24UMGIM08249.rgb.jpg/1000x1000bb.jpg',
    category: 'punjabi',
    sampleTrack: PUNJABI_HITS[0],
  },
  {
    id: 'spotlight-hiphop',
    title: 'Big Dawgs & Indian Hip-Hop',
    subtitle: 'Worldwide Sensation',
    artist: 'Hanumankind, DIVINE & Seedhe Maut',
    tag: 'GLOBAL HIT',
    qualityBadge: 'Studio Master · 24-bit',
    gradient: 'from-[#10b981] via-[#047857] to-[#022016]',
    accentColor: '#10b981',
    bgImage: 'https://is1-ssl.mzstatic.com/image/thumb/Music211/v4/80/7e/34/807e34ef-5e7e-3245-813c-41c0ca48e58e/198500293111.jpg/1000x1000bb.jpg',
    category: 'hiphop',
    sampleTrack: HIPHOP_INDIA[0],
  },
  {
    id: 'spotlight-global',
    title: 'Die With A Smile & Global Hits',
    subtitle: 'Global Billboard #1',
    artist: 'Lady Gaga & Bruno Mars',
    tag: 'GLOBAL #1',
    qualityBadge: 'Dolby Atmos · Lossless',
    gradient: 'from-[#06b6d4] via-[#0e7490] to-[#041c24]',
    accentColor: '#06b6d4',
    bgImage: 'https://is1-ssl.mzstatic.com/image/thumb/Music221/v4/5d/46/69/5d46698d-a417-640a-c5ad-eb8ea11fb163/24UMGIM92209.rgb.jpg/1000x1000bb.jpg',
    category: 'pop',
    sampleTrack: GLOBAL_TOP_HITS[0],
  }
]

// Fallback high-resolution initial releases (100% Genuine Apple Music / Spotify covers)
const FALLBACK_NEW_RELEASES: StreamingTrack[] = TOP_CHARTS_INDIA

export function HomePage() {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { user } = useAuthStore()
  const { theme, toggleTheme } = useThemeStore()

  const { data: songs, isLoading: songsLoading } = useSongs()
  const { data: albums, isLoading: albumsLoading } = useAlbums()
  const { data: recentlyPlayed } = useRecentlyPlayed()
  const { data: favourites } = useFavourites()
  const { currentSongId, currentSongTitle, isPlaying, playSong, playQueue } = usePlayerStore(
    useShallow((s) => ({
      currentSongId: s.currentSong?.id,
      currentSongTitle: s.currentSong?.title || '',
      isPlaying: s.isPlaying,
      playSong: s.playSong,
      playQueue: s.playQueue,
    }))
  )
  const currentSong = currentSongId ? ({ id: currentSongId, title: currentSongTitle } as any) : null
  const { playlists } = usePlaylistStore()

  const [activeHeroIndex, setActiveHeroIndex] = useState(0)
  const [chartRegion, setChartRegion] = useState<'india_top' | 'global_top' | 'latest_2026'>('india_top')
  const [chartLimit, setChartLimit] = useState<10 | 50 | 100>(10)
  const [albumRegion, setAlbumRegion] = useState<'movie_albums' | 'albums_global'>('movie_albums')
  const [selectedAlbum, setSelectedAlbum] = useState<StreamingAlbum | null>(null)
  const [releaseCategory, setReleaseCategory] = useState<GenreCategory>('latest')
  const [addingId, setAddingId] = useState<string | null>(null)
  const [addedIds, setAddedIds] = useState<Set<string>>(new Set())
  const [showAllBhakti, setShowAllBhakti] = useState(false)
  const [showAllSongs, setShowAllSongs] = useState(false)
  const carouselTimerRef = useRef<any>(null)

  const allSongs = songs || []
  const devotionalSongs = useMemo(() => getDevotionalSongs(allSongs), [allSongs])
  const favouriteSongs = useMemo(() => {
    return (favourites?.map((f: any) => f.song).filter(Boolean) as Song[]) || []
  }, [favourites])

  // Auto-advance spotlight carousel only when tab is visible (zero background wakeups)
  useEffect(() => {
    carouselTimerRef.current = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return
      setActiveHeroIndex((prev) => (prev + 1) % SPOTLIGHT_HEROES.length)
    }, 7000)
    return () => clearInterval(carouselTimerRef.current)
  }, [])

  // LIVE Apple Music + JioSaavn Top 10 / Top 50 / Top 100 Charts (Auto-updates daily as 2026 songs release)
  const { data: liveIndiaChart, isFetching: indiaChartFetching } = useQuery({
    queryKey: ['live-apple-chart', 'india_top'],
    queryFn: () => getLiveCharts('india_top', 100),
    staleTime: 1000 * 60 * 10,
    placeholderData: TOP_CHARTS_INDIA,
  })

  const { data: liveGlobalChart, isFetching: globalChartFetching } = useQuery({
    queryKey: ['live-apple-chart', 'global_top'],
    queryFn: () => getLiveCharts('global_top', 100),
    staleTime: 1000 * 60 * 10,
    placeholderData: GLOBAL_TOP_HITS,
  })

  const { data: liveLatest2026, isFetching: latest2026Fetching } = useQuery({
    queryKey: ['live-apple-chart', 'latest_2026'],
    queryFn: () => getLiveCharts('latest_2026', 100),
    staleTime: 1000 * 60 * 10,
    placeholderData: TOP_CHARTS_INDIA,
  })

  const { data: liveAlbumsList, isFetching: albumsFetching } = useQuery({
    queryKey: ['home-live-albums', albumRegion],
    queryFn: () => getLiveAlbumsCatalog(albumRegion, 30),
    staleTime: 1000 * 60 * 10,
    placeholderData: LATEST_ALBUMS,
  })

  const activeChartTracks = useMemo(() => {
    const raw =
      chartRegion === 'global_top'
        ? liveGlobalChart
        : chartRegion === 'latest_2026'
        ? liveLatest2026
        : liveIndiaChart
    return (raw && raw.length > 0 ? raw : FALLBACK_NEW_RELEASES).slice(0, chartLimit)
  }, [chartRegion, chartLimit, liveIndiaChart, liveGlobalChart, liveLatest2026])

  const isActiveChartFetching =
    chartRegion === 'global_top'
      ? globalChartFetching
      : chartRegion === 'latest_2026'
      ? latest2026Fetching
      : indiaChartFetching

  // Live Genre / Vibe Releases (zero hardcoded overrides — always live!)
  const { data: liveReleases, isFetching: releasesFetching } = useQuery({
    queryKey: ['home-new-releases', releaseCategory],
    queryFn: () => getLatestReleases(releaseCategory),
    staleTime: 1000 * 60 * 10,
    placeholderData: FALLBACK_NEW_RELEASES,
  })

  const newReleasesList = liveReleases && liveReleases.length > 0 ? liveReleases : FALLBACK_NEW_RELEASES

  const dynamicSpotlights = useMemo<SpotlightHero[]>(() => {
    const in1 = liveIndiaChart?.[0]
    const gl1 = liveGlobalChart?.[0]
    const l26 = liveLatest2026?.[0]
    return SPOTLIGHT_HEROES.map((hero, idx) => {
      if (idx === 0 && l26) {
        return {
          ...hero,
          title: `${l26.title}`,
          subtitle: `Latest ${l26.releaseYear || new Date().getFullYear()} Drop`,
          artist: l26.artist,
          tag: `NEW ${l26.releaseYear || 2026} #1`,
          bgImage: l26.artworkUrl || hero.bgImage,
          sampleTrack: l26,
        }
      }
      if (idx === 1 && in1) {
        return {
          ...hero,
          title: `${in1.title}`,
          subtitle: 'Apple Music India #1',
          artist: in1.artist,
          tag: 'INDIA #1',
          bgImage: in1.artworkUrl || hero.bgImage,
          sampleTrack: in1,
        }
      }
      if (idx === 4 && gl1) {
        return {
          ...hero,
          title: `${gl1.title}`,
          subtitle: 'Global Top 100 #1',
          artist: gl1.artist,
          tag: 'GLOBAL #1',
          bgImage: gl1.artworkUrl || hero.bgImage,
          sampleTrack: gl1,
        }
      }
      return hero
    })
  }, [liveIndiaChart, liveGlobalChart, liveLatest2026])

  const recentPlayedList = useMemo(() => {
    const list = (recentlyPlayed?.map((rp: any) => rp.song).filter(Boolean) as Song[]) || []
    if (list.length > 0) return list
    if (allSongs.length > 0) return allSongs.slice(0, 10)
    return FALLBACK_NEW_RELEASES.map((t) => streamingTrackToSong(t))
  }, [recentlyPlayed, allSongs])

  const topArtists = useMemo(() => {
    const map = new Map<string, { name: string; songs: Song[]; artwork: string | null | undefined }>()
    allSongs.forEach((song) => {
      const art = (song.artist || 'Unknown Artist').trim()
      if (!map.has(art)) {
        map.set(art, { name: art, songs: [], artwork: song.signed_artwork_url || song.artwork_url })
      }
      map.get(art)!.songs.push(song)
    })
    return Array.from(map.values()).slice(0, 8)
  }, [allSongs])

  const featuredAlbums = albums?.slice(0, 8) || []
  const displayedSongs = allSongs.length <= 12 || showAllSongs ? allSongs : allSongs.slice(0, 10)

  // Smart Play: Plays immediately with full queue; MusicPlayer auto-resolves 320kbps MP4/MP3 atomically
  const handlePlayStreamingTrack = (track: StreamingTrack, list?: StreamingTrack[]) => {
    const song = streamingTrackToSong(track)
    const queue = (list || newReleasesList).map((t) => streamingTrackToSong(t))
    playSong(song, queue)
    toast.success(`Playing "${track.title}" in 320k Lossless`, { id: 'playing-track' })
  }

  const handleAddTrack = async (e: React.MouseEvent, track: StreamingTrack) => {
    e.stopPropagation()
    if (addedIds.has(track.id)) {
      toast('Already in your Library!')
      return
    }
    setAddingId(track.id)
    try {
      await addSongToMusicCloud(track)
      setAddedIds((prev) => new Set(prev).add(track.id))
      queryClient.invalidateQueries({ queryKey: ['songs'] })
      queryClient.invalidateQueries({ queryKey: ['albums'] })
      toast.success(`"${track.title}" added to Library!`)
    } catch (err: any) {
      toast.error(err.message || 'Failed to add track.')
    } finally {
      setAddingId(null)
    }
  }

  const handlePlayFavourites = () => {
    if (favouriteSongs.length > 0) {
      playQueue(favouriteSongs, 0)
      toast.success(`Playing ${favouriteSongs.length} Favourite Songs`)
    } else if (allSongs.length > 0) {
      playQueue(allSongs, 0)
      toast('No favourites yet — playing library!')
    } else {
      navigate('/upload')
    }
  }

  const handlePlayBhakti = () => {
    if (devotionalSongs.length > 0) {
      playQueue(devotionalSongs, 0)
      toast.success(`Playing ${devotionalSongs.length} Devotional Songs`)
    } else {
      const bhaktis = FALLBACK_NEW_RELEASES.filter((s) => s.genre?.includes('Devotional')).map((t) => streamingTrackToSong(t))
      if (bhaktis.length > 0) {
        playQueue(bhaktis, 0)
        toast.success('Streaming Devotional Sanctuary')
      }
    }
  }

  const currentHero = dynamicSpotlights[activeHeroIndex] || SPOTLIGHT_HEROES[0]

  if (songsLoading && albumsLoading) return <PageSkeleton />

  const hour = new Date().getHours()
  const greeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening'

  return (
    <div className="min-h-screen pb-44 select-none space-y-9">

      {/* ═══════════════════════════════════════════════
          HEADER: Apple Music Glassmorphic Ambient Bar
          ═══════════════════════════════════════════════ */}
      <div className="flex items-center justify-between pt-1 px-1">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <span className="w-2 h-2 rounded-full bg-[#fa2d48] animate-pulse" />
            <p className="text-brand-muted text-xs font-semibold tracking-wider uppercase">
              {greeting}
            </p>
          </div>
          <h1 className="text-2xl md:text-3xl font-black text-brand-text tracking-tight flex items-center gap-2">
            {user?.username?.split(' ')[0] || 'Music Fan'}
          </h1>
        </div>

        {/* Desktop Quick Tools (Mobile uses single top MobileHeader bar) */}
        <div className="hidden md:flex items-center gap-2">
          <Link
            to="/search"
            className="w-10 h-10 rounded-full bg-brand-card hover:bg-brand-border/60 border border-brand-border flex items-center justify-center transition-all active:scale-95 shadow-sm text-brand-muted hover:text-brand-text"
            title="Search Worldwide Music"
          >
            <Search size={17} />
          </Link>
          <button
            onClick={() => {
              toggleTheme()
              toast.success(`${theme === 'dark' ? 'Light' : 'Dark'} Mode`)
            }}
            className="w-10 h-10 rounded-full bg-brand-card hover:bg-brand-border/60 border border-brand-border flex items-center justify-center transition-all active:scale-95 shadow-sm"
            aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
          >
            {theme === 'dark'
              ? <Sun size={17} className="text-amber-400" />
              : <Moon size={17} className="text-neutral-700" />
            }
          </button>
          <Link
            to="/settings"
            className="w-10 h-10 rounded-full bg-brand-card hover:bg-brand-border/60 border border-brand-border flex items-center justify-center transition-all active:scale-95 shadow-sm text-brand-muted hover:text-brand-text"
            title="Settings"
          >
            <Settings size={17} />
          </Link>
        </div>
      </div>

      {/* ═══════════════════════════════════════════════
          INTERACTIVE SPOTLIGHT HERO CAROUSEL (3D Glass)
          ═══════════════════════════════════════════════ */}
      <div className="relative group">
        {/* Dynamic Glow Aura behind carousel */}
        <div
          className="absolute -inset-1 rounded-3xl opacity-40 blur-2xl transition-all duration-700 -z-10"
          style={{
            background: `radial-gradient(circle, ${currentHero.accentColor} 0%, transparent 70%)`
          }}
        />

        {/* Main Hero Card */}
        <div
          onClick={() => handlePlayStreamingTrack(currentHero.sampleTrack)}
          className="relative rounded-3xl overflow-hidden cursor-pointer shadow-[0_16px_40px_rgba(0,0,0,0.4)] border border-white/15 transition-all duration-500 hover:shadow-[0_20px_50px_rgba(250,45,72,0.35)]"
          style={{ minHeight: '260px' }}
        >
          {/* Background Poster Image */}
          <img
            src={currentHero.bgImage}
            alt={currentHero.title}
            className="absolute inset-0 w-full h-full object-cover transition-transform duration-1000 scale-100 group-hover:scale-105"
          />

          {/* Cinematic Multi-stop Gradient Vignette */}
          <div className={`absolute inset-0 bg-gradient-to-t md:bg-gradient-to-r ${currentHero.gradient} opacity-90 backdrop-blur-[2px]`} />
          <div className="absolute inset-0 bg-gradient-to-t from-black via-black/40 to-transparent" />

          {/* Floating Top Badges */}
          <div className="absolute top-4 left-4 right-4 flex items-center justify-between z-10">
            <div className="flex items-center gap-2">
              <span className="flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#fa2d48] text-white text-[11px] font-black uppercase tracking-wider shadow-lg">
                <Flame size={12} /> {currentHero.tag}
              </span>
              <span className="hidden sm:inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-black/60 backdrop-blur-md text-white/90 text-[10px] font-semibold border border-white/15">
                <ShieldCheck size={11} className="text-emerald-400" /> {currentHero.qualityBadge}
              </span>
            </div>

            {/* Slide Navigation Arrows */}
            <div
              className="flex items-center gap-1.5"
              onClick={(e) => e.stopPropagation()}
            >
              <button
                type="button"
                onClick={() => setActiveHeroIndex((prev) => (prev - 1 + SPOTLIGHT_HEROES.length) % SPOTLIGHT_HEROES.length)}
                className="w-8 h-8 rounded-full bg-black/40 hover:bg-black/70 backdrop-blur-md border border-white/20 text-white flex items-center justify-center transition-all active:scale-90"
                title="Previous"
              >
                <ChevronLeft size={16} />
              </button>
              <button
                type="button"
                onClick={() => setActiveHeroIndex((prev) => (prev + 1) % SPOTLIGHT_HEROES.length)}
                className="w-8 h-8 rounded-full bg-black/40 hover:bg-black/70 backdrop-blur-md border border-white/20 text-white flex items-center justify-center transition-all active:scale-90"
                title="Next"
              >
                <ChevronRight size={16} />
              </button>
            </div>
          </div>

          {/* Bottom Info & Play CTA */}
          <div className="absolute bottom-5 left-4 right-4 z-10 flex items-end justify-between gap-4">
            <div className="flex-1 min-w-0">
              <p className="text-white/70 text-xs font-bold uppercase tracking-wider mb-1 flex items-center gap-1.5">
                <Sparkles size={12} className="text-amber-400" />
                {currentHero.subtitle}
              </p>
              <h2 className="text-white text-2xl sm:text-3xl font-black tracking-tight leading-tight line-clamp-1 group-hover:text-white transition-colors drop-shadow-md">
                {currentHero.title}
              </h2>
              <p className="text-white/80 text-xs sm:text-sm font-medium mt-1 line-clamp-1">
                {currentHero.artist}
              </p>
            </div>

            {/* Interactive Play Button */}
            <div className="flex-shrink-0 flex items-center gap-2.5">
              <button
                type="button"
                onClick={(e) => handleAddTrack(e, currentHero.sampleTrack)}
                className={`hidden sm:inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-bold backdrop-blur-md border transition-all active:scale-95 ${
                  addedIds.has(currentHero.sampleTrack.id)
                    ? 'bg-emerald-500/25 text-emerald-300 border-emerald-500/40'
                    : 'bg-white/15 text-white border-white/25 hover:bg-white/25'
                }`}
              >
                {addedIds.has(currentHero.sampleTrack.id) ? (
                  <><Check size={13} /> Added</>
                ) : (
                  <><Plus size={13} /> Library</>
                )}
              </button>

              <div className="w-14 h-14 rounded-full bg-[#fa2d48] text-white flex items-center justify-center shadow-[0_8px_28px_rgba(250,45,72,0.8)] group-hover:scale-110 active:scale-95 transition-all">
                <Play size={24} fill="currentColor" className="ml-1" />
              </div>
            </div>
          </div>
        </div>

        {/* Carousel Indicator Dots */}
        <div className="flex items-center justify-center gap-2 mt-3">
          {SPOTLIGHT_HEROES.map((hero, idx) => (
            <button
              key={hero.id}
              onClick={() => setActiveHeroIndex(idx)}
              className={`h-1.5 rounded-full transition-all duration-300 ${
                activeHeroIndex === idx ? 'w-8 bg-[#fa2d48]' : 'w-2 bg-brand-border hover:bg-brand-muted'
              }`}
              title={hero.title}
            />
          ))}
        </div>
      </div>

      {/* ═══════════════════════════════════════════════
          QUICK ACTIONS GRID — 6 Glassmorphic Power Tiles
          ═══════════════════════════════════════════════ */}
      <div className="grid grid-cols-3 sm:grid-cols-6 gap-2.5">
        {[
          {
            icon: <Heart size={20} className="text-[#fa2d48] fill-[#fa2d48]/20" />,
            label: 'Favourites',
            count: favouriteSongs.length,
            border: 'hover:border-[#fa2d48]/50',
            glow: 'hover:shadow-[0_4px_20px_rgba(250,45,72,0.25)]',
            onClick: handlePlayFavourites,
          },
          {
            icon: <Shuffle size={20} className="text-purple-400" />,
            label: 'Shuffle All',
            count: `${allSongs.length} songs`,
            border: 'hover:border-purple-500/50',
            glow: 'hover:shadow-[0_4px_20px_rgba(168,85,247,0.25)]',
            onClick: () => {
              if (allSongs.length > 0) {
                const shuffled = [...allSongs].sort(() => Math.random() - 0.5)
                playQueue(shuffled, 0)
                toast.success('Shuffling your library')
              } else {
                toast('No songs in library to shuffle!')
              }
            },
          },
          {
            icon: <Sparkles size={20} className="text-amber-400" />,
            label: 'Bhakti',
            count: `${devotionalSongs.length} sacred`,
            border: 'hover:border-amber-500/50',
            glow: 'hover:shadow-[0_4px_20px_rgba(245,158,11,0.25)]',
            onClick: handlePlayBhakti,
          },
          {
            icon: <Clock size={20} className="text-blue-400" />,
            label: 'Recently',
            count: `${recentPlayedList.length} played`,
            border: 'hover:border-blue-500/50',
            glow: 'hover:shadow-[0_4px_20px_rgba(59,130,246,0.25)]',
            onClick: () => navigate('/recent'),
          },
          {
            icon: <ListMusic size={20} className="text-emerald-400" />,
            label: 'Playlists',
            count: `${playlists.length} custom`,
            border: 'hover:border-emerald-500/50',
            glow: 'hover:shadow-[0_4px_20px_rgba(16,185,129,0.25)]',
            onClick: () => navigate('/playlists'),
          },
          {
            icon: <Upload size={20} className="text-cyan-400" />,
            label: 'Add Song',
            count: 'MP3 or link',
            border: 'hover:border-cyan-500/50',
            glow: 'hover:shadow-[0_4px_20px_rgba(6,182,212,0.25)]',
            onClick: () => navigate('/upload'),
          },
        ].map((item, i) => (
          <button
            key={i}
            onClick={item.onClick}
            className={`flex flex-col items-center justify-center p-3 rounded-2xl bg-brand-card border border-brand-border ${item.border} ${item.glow} hover:scale-[1.03] active:scale-95 transition-all shadow-sm group`}
          >
            <div className="mb-1.5 transition-transform group-hover:scale-110">
              {item.icon}
            </div>
            <p className="text-xs font-bold text-brand-text truncate w-full text-center leading-tight">
              {item.label}
            </p>
            <p className="text-[10px] text-brand-muted truncate w-full text-center mt-0.5 font-medium">
              {item.count}
            </p>
          </button>
        ))}
      </div>

      {/* ═══════════════════════════════════════════════
          STREAMING LINK IMPORT BAR (Universal Music Finder)
          ═══════════════════════════════════════════════ */}
      <div>
        <UniversalLinkPasteBar autoPlay={true} />
      </div>

      {/* ═══════════════════════════════════════════════
          APPLE MUSIC LIVE CHARTS (Top 10 / Top 50 / Top 100 · India & Global · 2026)
          ═══════════════════════════════════════════════ */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2">
            <span className="w-7 h-7 rounded-xl bg-[#fa2d48]/15 text-[#fa2d48] flex items-center justify-center font-black text-xs">
              #{chartLimit}
            </span>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-lg md:text-xl font-black text-brand-text tracking-tight">
                  Top Charts
                </h2>
                <span className="px-2 py-0.5 rounded-full text-[9px] font-bold bg-[#fa2d48] text-white uppercase tracking-wider flex items-center gap-1">
                  {isActiveChartFetching && <Loader2 size={9} className="animate-spin" />}
                  {activeChartTracks.length} Songs
                </span>
              </div>
              <p className="text-[11px] text-brand-muted">
                India Top 10 / 50 / 100 &amp; Global Rankings (Apple Music + JioSaavn)
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {/* Top 10 | Top 50 | Top 100 Chart Tier Selector */}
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
              onClick={() => {
                const queue = activeChartTracks.map((t) => streamingTrackToSong(t))
                playQueue(queue, 0)
                toast.success(`Playing Top ${activeChartTracks.length} Chart`)
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-[#fa2d48] text-white text-xs font-bold shadow-[0_2px_12px_rgba(250,45,72,0.4)] hover:brightness-110 active:scale-95 transition-all"
            >
              <Play size={12} fill="currentColor" /> Play
            </button>
          </div>
        </div>

        {/* One-Tap India Top 10 / 50 / 100 + Global + Latest 2026 Quick Tabs */}
        <div className="flex flex-wrap items-center gap-2 pb-1">
          {([10, 50, 100] as const).map((tier) => {
            const active = chartRegion === 'india_top' && chartLimit === tier
            return (
              <button
                key={`in-${tier}`}
                type="button"
                onClick={() => {
                  setChartRegion('india_top')
                  setChartLimit(tier)
                }}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold whitespace-nowrap transition-all active:scale-95 ${
                  active
                    ? 'bg-gradient-to-r from-[#fa2d48] to-[#fb5870] text-white shadow-[0_3px_14px_rgba(250,45,72,0.4)]'
                    : 'bg-brand-card border border-brand-border text-brand-muted hover:text-brand-text'
                }`}
              >
                <TrendingUp size={12} /> India Top {tier}
              </button>
            )
          })}
          {[
            { id: 'global_top', label: `Global Top ${chartLimit}`, icon: <Globe size={12} /> },
            { id: 'latest_2026', label: 'Latest Releases 2026', icon: <Flame size={12} /> },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setChartRegion(tab.id as any)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold whitespace-nowrap transition-all active:scale-95 ${
                chartRegion === tab.id
                  ? 'bg-gradient-to-r from-blue-600 to-indigo-500 text-white shadow-[0_3px_14px_rgba(37,99,235,0.35)]'
                  : 'bg-brand-card border border-brand-border text-brand-muted hover:text-brand-text'
              }`}
            >
              {tab.icon} {tab.label}
            </button>
          ))}
        </div>

        {/* Ranked Track Grid (Scrollable smoothly when viewing Top 50 / Top 100) */}
        <div className={`grid grid-cols-1 md:grid-cols-2 gap-2.5 ${chartLimit > 10 ? 'max-h-[540px] overflow-y-auto pr-1 scrollbar-none' : ''}`}>
          {activeChartTracks.map((track, rankIdx) => {
            const isAdded = addedIds.has(track.id)
            const isAdding = addingId === track.id
            const isPlayingThis = currentSong?.title.toLowerCase() === track.title.toLowerCase()

            return (
              <div
                key={`${track.id}-${rankIdx}`}
                onClick={() => handlePlayStreamingTrack(track, activeChartTracks)}
                className={`flex items-center justify-between p-2.5 rounded-2xl bg-brand-card border transition-all cursor-pointer group ${
                  isPlayingThis
                    ? 'border-[#fa2d48] shadow-[0_4px_20px_rgba(250,45,72,0.25)]'
                    : 'border-brand-border hover:border-[#fa2d48]/40 hover:bg-brand-border/20'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0 flex-1 mr-2">
                  {/* Stylized Rank Number */}
                  <span className={`w-7 text-center font-black text-sm italic flex-shrink-0 tabular-nums ${
                    rankIdx < 3 ? 'text-[#fa2d48]' : 'text-brand-muted/70'
                  }`}>
                    {rankIdx + 1}
                  </span>

                  {/* Artwork with hover play icon */}
                  <div className="relative w-12 h-12 rounded-xl overflow-hidden flex-shrink-0 bg-neutral-900 border border-white/10 shadow-sm">
                    <img
                      src={track.artworkUrl || '/apple-touch-icon.png'}
                      alt={track.title}
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                      loading="lazy"
                    />
                    <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                      <Play size={16} fill="white" className="text-white ml-0.5" />
                    </div>
                  </div>

                  {/* Title & Artist */}
                  <div className="min-w-0 flex-1">
                    <p className={`text-xs sm:text-sm font-bold truncate leading-tight transition-colors ${
                      isPlayingThis ? 'text-[#fa2d48]' : 'text-brand-text group-hover:text-[#fa2d48]'
                    }`}>
                      {track.title}
                    </p>
                    <p className="text-[11px] text-brand-muted truncate mt-0.5 font-medium">
                      {track.artist} · {track.releaseYear}
                    </p>
                  </div>
                </div>

                {/* Right: Badge & Add Action */}
                <div className="flex items-center gap-2 flex-shrink-0">
                  <span className="hidden sm:inline-block px-2 py-0.5 rounded-md text-[9px] font-bold bg-white/5 border border-white/10 text-brand-muted">
                    {track.source === 'saavn' ? '320k' : 'Apple'}
                  </span>
                  <button
                    type="button"
                    onClick={(e) => handleAddTrack(e, track)}
                    disabled={isAdding}
                    className={`p-2 rounded-full border transition-all active:scale-90 ${
                      isAdded
                        ? 'bg-emerald-500/20 text-emerald-400 border-emerald-500/40'
                        : 'bg-brand-card text-brand-muted border-brand-border hover:text-brand-text hover:border-[#fa2d48]'
                    }`}
                    title={isAdded ? 'In Library' : 'Add to Library'}
                  >
                    {isAdding ? <Loader2 size={13} className="animate-spin" /> : isAdded ? <Check size={13} /> : <Plus size={13} />}
                  </button>
                </div>
              </div>
            )
          })}
        </div>

        {chartLimit === 10 && (
          <div className="flex items-center justify-center gap-2 pt-1">
            <button
              type="button"
              onClick={() => setChartLimit(50)}
              className="text-xs font-bold text-[#fa2d48] bg-[#fa2d48]/10 hover:bg-[#fa2d48]/20 border border-[#fa2d48]/30 px-4 py-1.5 rounded-full transition-all"
            >
              Expand Top 50
            </button>
            <button
              type="button"
              onClick={() => setChartLimit(100)}
              className="text-xs font-bold text-brand-text bg-brand-card hover:bg-brand-border/40 border border-brand-border px-4 py-1.5 rounded-full transition-all"
            >
              View Full Top 100 →
            </button>
          </div>
        )}
      </section>

      {/* ═══════════════════════════════════════════════
          MOOD & GENRE EXPLORER (With Real-Time Filtering)
          ═══════════════════════════════════════════════ */}
      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Compass size={20} className="text-[#fa2d48]" />
            <h2 className="text-lg md:text-xl font-black text-brand-text tracking-tight">
              Explore by Vibe
            </h2>
          </div>
          <span className="text-xs text-brand-muted font-medium flex items-center gap-1.5">
            {releasesFetching && <Loader2 size={12} className="animate-spin text-[#fa2d48]" />}
            Auto-updated daily
          </span>
        </div>

        {/* Genre Pill Selector */}
        <div className="flex gap-2 overflow-x-auto pb-1 scrollbar-none">
          {[
            { id: 'latest', label: 'All Hits', icon: <Flame size={13} /> },
            { id: 'bollywood', label: 'Bollywood', icon: <Film size={13} /> },
            { id: 'punjabi', label: 'Punjabi', icon: <Zap size={13} /> },
            { id: 'devotional', label: 'Bhakti', icon: <Sparkles size={13} /> },
            { id: 'pop', label: 'Pop & Global', icon: <Headphones size={13} /> },
            { id: 'lofi', label: 'Lo-Fi Study', icon: <Moon size={13} /> },
            { id: 'hiphop', label: 'Hip-Hop', icon: <Mic2 size={13} /> },
            { id: 'rock', label: 'Rock', icon: <Music2 size={13} /> },
          ].map((cat) => (
            <button
              key={cat.id}
              onClick={() => setReleaseCategory(cat.id as GenreCategory)}
              className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-bold whitespace-nowrap transition-all active:scale-95 shadow-sm ${
                releaseCategory === cat.id
                  ? 'bg-gradient-to-r from-[#fa2d48] to-[#fb5870] text-white shadow-[0_4px_16px_rgba(250,45,72,0.4)] scale-105'
                  : 'bg-brand-card border border-brand-border text-brand-muted hover:text-brand-text hover:border-brand-muted/40'
              }`}
            >
              {cat.icon}
              <span>{cat.label}</span>
            </button>
          ))}
        </div>

        {/* Release Cards Carousel with Glass Card Styling */}
        <div className="flex gap-3.5 overflow-x-auto pb-3 scrollbar-none snap-x -mx-1 px-1">
          {newReleasesList.map((track) => {
            const isAdded = addedIds.has(track.id)
            const isAdding = addingId === track.id

            return (
              <div
                key={track.id}
                onClick={() => handlePlayStreamingTrack(track)}
                className="w-40 sm:w-48 flex-shrink-0 snap-start rounded-2xl overflow-hidden bg-brand-card border border-brand-border hover:border-[#fa2d48]/50 transition-all group cursor-pointer shadow-sm hover:shadow-[0_8px_24px_rgba(0,0,0,0.3)]"
              >
                {/* Artwork */}
                <div className="w-full aspect-square relative overflow-hidden bg-neutral-900">
                  <img
                    src={track.artworkUrl || '/apple-touch-icon.png'}
                    alt={track.title}
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                  />
                  {/* Quality Pill */}
                  <div className="absolute top-2.5 left-2.5">
                    <span className="px-2 py-0.5 rounded-full text-[9px] font-black backdrop-blur-md bg-black/60 text-white/90 border border-white/15">
                      320k Lossless
                    </span>
                  </div>
                  {/* Play Overlay */}
                  <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                    <div className="w-11 h-11 rounded-full bg-[#fa2d48] text-white flex items-center justify-center shadow-lg group-hover:scale-110 transition-transform">
                      <Play size={18} fill="currentColor" className="ml-0.5" />
                    </div>
                  </div>
                </div>

                {/* Card Details */}
                <div className="p-3">
                  <p className="text-xs font-bold text-brand-text truncate group-hover:text-[#fa2d48] transition-colors leading-tight">
                    {track.title}
                  </p>
                  <p className="text-[11px] text-brand-muted truncate mt-0.5 font-medium">
                    {track.artist}
                  </p>

                  <div className="mt-3 flex items-center justify-between pt-2 border-t border-brand-border/40">
                    <span className="text-[10px] text-brand-muted font-medium">
                      {track.genre || 'Music'}
                    </span>
                    <button
                      type="button"
                      onClick={(e) => handleAddTrack(e, track)}
                      disabled={isAdding}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-bold border transition-all active:scale-95 ${
                        isAdded
                          ? 'bg-emerald-500/20 text-emerald-400 border-emerald-500/40'
                          : 'bg-brand-card text-brand-muted border-brand-border hover:bg-[#fa2d48] hover:text-white hover:border-[#fa2d48]'
                      }`}
                    >
                      {isAdding ? <Loader2 size={10} className="animate-spin" /> : isAdded ? <><Check size={10} /> Saved</> : <><Plus size={10} /> Add</>}
                    </button>
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      </section>

      {/* ═══════════════════════════════════════════════
          CURATED RADIO & MIX STATIONS (Vibrant Collages)
          ═══════════════════════════════════════════════ */}
      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Radio size={20} className="text-[#fa2d48]" />
            <h2 className="text-lg md:text-xl font-black text-brand-text tracking-tight">
              Curated Radio Stations
            </h2>
          </div>
          <span className="text-xs text-[#fa2d48] font-bold hover:underline cursor-pointer" onClick={() => navigate('/search')}>
            More Stations →
          </span>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          {[
            {
              title: 'Arijit Singh Radio',
              desc: 'Romantic & Melodic Soul',
              gradient: 'from-rose-600 to-red-950',
              icon: <Heart size={22} className="text-white" />,
              category: 'bollywood',
            },
            {
              title: 'Sacred Bhakti Radio',
              desc: 'Shiva, Hanuman & Krishna',
              gradient: 'from-amber-600 to-yellow-950',
              icon: <Sparkles size={22} className="text-white" />,
              category: 'devotional',
            },
            {
              title: 'Punjabi Club Mix',
              desc: 'High Energy & Bangers',
              gradient: 'from-purple-600 to-indigo-950',
              icon: <Zap size={22} className="text-white" />,
              category: 'punjabi',
            },
            {
              title: 'Midnight Lo-Fi Radio',
              desc: 'Chill, Sleep & Study',
              gradient: 'from-teal-600 to-slate-950',
              icon: <Moon size={22} className="text-white" />,
              category: 'lofi',
            },
          ].map((station, sIdx) => (
            <div
              key={sIdx}
              onClick={async () => {
                setReleaseCategory(station.category as GenreCategory)
                const seqAtStart = usePlayerStore.getState().playActionSeq
                toast.success(`Broadcasting ${station.title}`, { id: 'station-play' })
                try {
                  const stationTracks = await getLatestReleases(station.category as GenreCategory)
                  if (usePlayerStore.getState().playActionSeq !== seqAtStart) return
                  const queue = (stationTracks.length > 0 ? stationTracks : newReleasesList).map((t) => streamingTrackToSong(t))
                  playQueue(queue, 0)
                } catch {
                  if (usePlayerStore.getState().playActionSeq !== seqAtStart) return
                  playQueue(newReleasesList.map((t) => streamingTrackToSong(t)), 0)
                }
              }}
              className={`relative rounded-3xl overflow-hidden aspect-[4/3] bg-gradient-to-br ${station.gradient} p-4 flex flex-col justify-between cursor-pointer group active:scale-[0.98] transition-all shadow-md hover:shadow-xl border border-white/10`}
            >
              <div className="flex items-center justify-between">
                <span className="text-2xl">{station.icon}</span>
                <div className="w-8 h-8 rounded-full bg-white/20 backdrop-blur-md flex items-center justify-center text-white opacity-0 group-hover:opacity-100 transition-opacity">
                  <Play size={14} fill="currentColor" className="ml-0.5" />
                </div>
              </div>

              <div>
                <span className="text-[10px] font-black uppercase tracking-wider text-white/70">
                  Live Station
                </span>
                <p className="text-white font-black text-sm sm:text-base leading-tight mt-0.5">
                  {station.title}
                </p>
                <p className="text-white/70 text-[11px] font-medium truncate mt-1">
                  {station.desc}
                </p>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* ═══════════════════════════════════════════════
          RECENTLY PLAYED / JUMP BACK IN
          ═══════════════════════════════════════════════ */}
      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <Link
            to="/recent"
            className="group inline-flex items-center gap-1.5 text-lg md:text-xl font-black text-brand-text hover:text-[#fa2d48] transition-colors"
          >
            <Clock size={20} className="text-brand-muted group-hover:text-[#fa2d48] transition-colors" />
            Jump Back In
            <ChevronRight size={18} className="text-brand-muted group-hover:text-[#fa2d48] group-hover:translate-x-0.5 transition-all" />
          </Link>
          <Link to="/recent" className="text-xs font-bold text-[#fa2d48] hover:underline">
            View History →
          </Link>
        </div>

        <div className="flex gap-3.5 overflow-x-auto pb-2 scrollbar-none snap-x -mx-1 px-1">
          {recentPlayedList.slice(0, 10).map((song, i) => {
            const isThisPlaying = currentSong?.id === song.id && isPlaying

            return (
              <div
                key={`${song.id}-${i}`}
                onClick={() => playSong(song, recentPlayedList)}
                className="w-32 sm:w-36 flex-shrink-0 snap-start group cursor-pointer"
              >
                <div className={`w-full aspect-square rounded-2xl overflow-hidden relative bg-brand-card border transition-all shadow-md ${
                  isThisPlaying
                    ? 'border-[#fa2d48] shadow-[0_8px_24px_rgba(250,45,72,0.3)] ring-1 ring-[#fa2d48]'
                    : 'border-brand-border group-hover:border-[#fa2d48]/50'
                }`}>
                  <AlbumArt
                    src={song.signed_artwork_url || song.artwork_url}
                    alt={song.title}
                    size="full"
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                  />

                  {/* Pulsing visualizer badge if playing */}
                  {isThisPlaying ? (
                    <div className="absolute inset-0 bg-black/40 flex items-center justify-center">
                      <div className="flex items-end gap-[3px] h-4">
                        <span className="w-1 bg-[#fa2d48] h-3 animate-pulse rounded-full" />
                        <span className="w-1 bg-[#fa2d48] h-4 animate-pulse delay-75 rounded-full" />
                        <span className="w-1 bg-[#fa2d48] h-2 animate-pulse delay-150 rounded-full" />
                      </div>
                    </div>
                  ) : (
                    <div className="absolute inset-0 bg-black/35 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                      <div className="w-10 h-10 rounded-full bg-[#fa2d48] text-white flex items-center justify-center shadow-lg">
                        <Play size={16} fill="currentColor" className="ml-0.5" />
                      </div>
                    </div>
                  )}
                </div>
                <div className="mt-2 px-0.5">
                  <p className={`text-xs font-bold truncate leading-tight transition-colors ${
                    isThisPlaying ? 'text-[#fa2d48]' : 'text-brand-text group-hover:text-[#fa2d48]'
                  }`}>
                    {song.title}
                  </p>
                  <p className="text-[10px] text-brand-muted truncate mt-0.5 font-medium">
                    {song.artist || 'Unknown'}
                  </p>
                </div>
              </div>
            )
          })}
        </div>
      </section>

      {/* ═══════════════════════════════════════════════
          LATEST MOVIE SOUNDTRACKS & GLOBAL ALBUMS (Live 2026)
          ═══════════════════════════════════════════════ */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Disc3 size={20} className="text-[#fa2d48]" />
            <h2 className="text-lg md:text-xl font-black text-brand-text tracking-tight">
              Latest Movie &amp; Global Albums
            </h2>
            <span className="hidden sm:inline-block px-2.5 py-0.5 rounded-full text-[9px] font-black bg-[#fa2d48]/15 border border-[#fa2d48]/30 text-[#fa2d48] uppercase tracking-wider">
              {albumsFetching ? 'Syncing...' : 'Live 2026'}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <div className="inline-flex items-center p-0.5 rounded-full bg-brand-card border border-brand-border">
              <button
                type="button"
                onClick={() => setAlbumRegion('movie_albums')}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold transition-all ${
                  albumRegion === 'movie_albums' ? 'bg-[#fa2d48] text-white' : 'text-brand-muted hover:text-brand-text'
                }`}
              >
                <Film size={11} /> India &amp; Movies
              </button>
              <button
                type="button"
                onClick={() => setAlbumRegion('albums_global')}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold transition-all ${
                  albumRegion === 'albums_global' ? 'bg-[#fa2d48] text-white' : 'text-brand-muted hover:text-brand-text'
                }`}
              >
                <Globe size={11} /> Global Albums
              </button>
            </div>
            <Link to="/albums" className="text-xs font-bold text-[#fa2d48] hover:underline">
              Explore All →
            </Link>
          </div>
        </div>

        <div className="flex gap-4 overflow-x-auto pb-3 scrollbar-none snap-x -mx-1 px-1">
          {(liveAlbumsList && liveAlbumsList.length > 0 ? liveAlbumsList : LATEST_ALBUMS).map((album) => (
            <div
              key={album.id}
              onClick={() => setSelectedAlbum(album)}
              className="w-40 sm:w-48 flex-shrink-0 snap-start group cursor-pointer"
            >
              <div className="relative aspect-square rounded-[22px] overflow-hidden bg-neutral-900 border border-brand-border/80 group-hover:border-[#fa2d48]/50 shadow-md transition-all group-hover:shadow-[0_12px_30px_rgba(250,45,72,0.25)]">
                <img
                  src={album.artworkUrl}
                  alt={album.title}
                  className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                  loading="lazy"
                />
                <div className="absolute top-2.5 left-2.5">
                  <span className="px-2 py-0.5 rounded-full text-[9px] font-black backdrop-blur-md bg-black/60 text-white/90 border border-white/15">
                    {album.year} · {album.source === 'saavn' ? 'Movie/IN' : 'Apple'}
                  </span>
                </div>
                <div className="absolute inset-0 bg-black/35 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                  <div className="w-12 h-12 rounded-full bg-[#fa2d48] text-white flex items-center justify-center shadow-xl group-hover:scale-110 transition-transform">
                    <Play size={20} fill="currentColor" className="ml-0.5" />
                  </div>
                </div>
              </div>
              <div className="mt-2.5 px-0.5">
                <p className="text-xs sm:text-sm font-bold text-brand-text truncate group-hover:text-[#fa2d48] transition-colors leading-tight">
                  {album.title}
                </p>
                <p className="text-[11px] text-brand-muted truncate mt-0.5 font-medium">
                  {album.artist}
                </p>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* ═══════════════════════════════════════════════
          SACRED BHAKTI SANCTUARY (Dedicated Card Shelf)
          ═══════════════════════════════════════════════ */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Sparkles size={19} className="text-amber-400" />
            <h2 className="text-lg md:text-xl font-black text-brand-text tracking-tight">
              Bhakti &amp; God Songs
            </h2>
            {devotionalSongs.length > 0 && (
              <span className="px-2.5 py-0.5 rounded-full bg-amber-500/15 border border-amber-500/30 text-[10px] font-black text-amber-400">
                {devotionalSongs.length} Sacred
              </span>
            )}
          </div>
          <div className="flex items-center gap-2">
            {devotionalSongs.length > 0 && (
              <button
                onClick={() => playQueue(devotionalSongs)}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-gradient-to-r from-amber-500 to-orange-500 text-white text-xs font-bold active:scale-95 transition-all shadow-sm"
              >
                <Play size={12} fill="currentColor" /> Play
              </button>
            )}
            <Link to="/songs?view=devotional" className="text-xs font-bold text-amber-400 hover:underline">
              See All →
            </Link>
          </div>
        </div>

        {devotionalSongs.length > 0 ? (
          <>
            <div className="rounded-2xl overflow-hidden border border-amber-500/20 bg-amber-500/[0.04] divide-y divide-white/[0.05]">
              {(showAllBhakti ? devotionalSongs : devotionalSongs.slice(0, 6)).map((song, i) => (
                <SongRow key={song.id} song={song} index={i} queue={devotionalSongs} showAlbum />
              ))}
            </div>
            {devotionalSongs.length > 6 && (
              <div className="text-center pt-1">
                <button
                  onClick={() => setShowAllBhakti(!showAllBhakti)}
                  className="inline-flex items-center gap-1.5 text-xs font-bold text-amber-400 bg-amber-500/10 hover:bg-amber-500/20 border border-amber-500/30 px-4 py-2 rounded-full transition-all active:scale-95"
                >
                  {showAllBhakti ? <><ChevronUp size={13} /> Show Less</> : <><ChevronDown size={13} /> Show All {devotionalSongs.length}</>}
                </button>
              </div>
            )}
          </>
        ) : (
          <div className="p-6 rounded-3xl bg-gradient-to-r from-amber-500/10 via-amber-500/5 to-transparent border border-amber-500/20 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3.5">
              <div className="w-10 h-10 rounded-2xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center text-amber-400 flex-shrink-0">
                <Sparkles size={20} />
              </div>
              <div>
                <p className="font-bold text-brand-text text-sm sm:text-base">Sacred Devotional Sanctuary</p>
                <p className="text-brand-muted text-xs mt-0.5">Stream Hanuman Chalisa, Shiva Stotram, Krishna Bhajans in 320k Lossless</p>
              </div>
            </div>
            <Link
              to="/upload"
              className="flex-shrink-0 px-4 py-2 rounded-full bg-gradient-to-r from-amber-500 to-orange-500 text-black font-bold text-xs hover:brightness-110 active:scale-95 transition-all shadow-md"
            >
              + Add
            </Link>
          </div>
        )}
      </section>

      {/* ═══════════════════════════════════════════════
          FEATURED ARTISTS (Round Glowing Avatars)
          ═══════════════════════════════════════════════ */}
      {topArtists.length > 0 && (
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-lg md:text-xl font-black text-brand-text flex items-center gap-2">
              <Mic2 size={20} className="text-[#fa2d48]" /> Artists You Love
            </h2>
            <Link to="/artists" className="text-xs font-bold text-[#fa2d48] hover:underline">
              View All →
            </Link>
          </div>
          <div className="flex gap-4 overflow-x-auto pb-2 scrollbar-none -mx-1 px-1">
            {topArtists.map((artist) => (
              <Link
                key={artist.name}
                to={`/artists?artist=${encodeURIComponent(artist.name)}`}
                className="flex-shrink-0 group flex flex-col items-center text-center w-20"
              >
                <div className="w-16 h-16 rounded-full overflow-hidden border-2 border-brand-border group-hover:border-[#fa2d48] transition-all shadow-md group-hover:shadow-[0_4px_16px_rgba(250,45,72,0.35)] mb-2">
                  <AlbumArt
                    src={artist.artwork}
                    alt={artist.name}
                    size="full"
                    className="rounded-full object-cover group-hover:scale-105 transition-transform"
                  />
                </div>
                <p className="text-[11px] font-bold text-brand-text truncate max-w-full group-hover:text-[#fa2d48] transition-colors">
                  {artist.name}
                </p>
                <p className="text-[9px] text-brand-muted font-medium">
                  {artist.songs.length} tracks
                </p>
              </Link>
            ))}
          </div>
        </section>
      )}

      {/* ═══════════════════════════════════════════════
          CLOUD LIBRARY — ALL SONGS
          ═══════════════════════════════════════════════ */}
      {allSongs.length > 0 && (
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-lg md:text-xl font-black text-brand-text flex items-center gap-2">
              <Music2 size={20} className="text-[#fa2d48]" />
              Your Cloud Library
              <span className="px-2 py-0.5 rounded-full bg-brand-card border border-brand-border text-[10px] font-black text-brand-muted">
                {allSongs.length}
              </span>
            </h2>
            <div className="flex items-center gap-2">
              <button
                onClick={() => playQueue(allSongs)}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-[#fa2d48] text-white text-xs font-bold active:scale-95 transition-all shadow-sm"
              >
                <Play size={12} fill="currentColor" /> Play All
              </button>
              <Link to="/songs" className="text-xs font-bold text-[#fa2d48] hover:underline">
                Full Library →
              </Link>
            </div>
          </div>

          <div className="rounded-2xl overflow-hidden border border-brand-border bg-brand-card/40 divide-y divide-brand-border/40">
            {displayedSongs.map((song, i) => (
              <SongRow key={song.id} song={song} index={i} queue={allSongs} showAlbum />
            ))}
          </div>

          {allSongs.length > 10 && (
            <div className="text-center pt-1">
              <button
                onClick={() => setShowAllSongs(!showAllSongs)}
                className="inline-flex items-center gap-1.5 text-xs font-bold text-brand-text bg-brand-card border border-brand-border px-5 py-2.5 rounded-full transition-all active:scale-95 hover:border-[#fa2d48]/40 hover:text-[#fa2d48]"
              >
                {showAllSongs ? <><ChevronUp size={14} /> Show Less</> : <><ChevronDown size={14} /> Show All {allSongs.length} Songs</>}
              </button>
            </div>
          )}
        </section>
      )}

      {/* Empty library prompt */}
      {allSongs.length === 0 && (
        <div className="p-8 rounded-3xl border border-dashed border-brand-border text-center bg-brand-card/20">
          <div className="w-16 h-16 rounded-2xl bg-gradient-to-tr from-[#fa2d48] to-[#fb5870] flex items-center justify-center mx-auto mb-4 shadow-[0_4px_20px_rgba(250,45,72,0.4)]">
            <Music2 size={28} className="text-white" />
          </div>
          <h3 className="text-lg font-bold text-brand-text mb-1">Your Cloud Library is Empty</h3>
          <p className="text-sm text-brand-muted mb-4">Paste Spotify, YouTube, or Apple Music links above to start streaming in 320k</p>
          <Link
            to="/upload"
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-[#fa2d48] text-white font-bold text-sm hover:brightness-110 active:scale-95 transition-all shadow-[0_4px_20px_rgba(250,45,72,0.4)]"
          >
            <Upload size={16} /> Add Your First Track
          </Link>
        </div>
      )}

      <StreamingAlbumModal album={selectedAlbum} onClose={() => setSelectedAlbum(null)} />
    </div>
  )
}
export default HomePage
