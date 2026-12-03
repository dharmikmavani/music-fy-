import React, { RefObject, useState } from 'react'
import {
  ChevronDown, MoreHorizontal, Star, Shuffle, SkipBack, Play,
  Pause, SkipForward, Repeat, Repeat1, VolumeX, Volume2,
  Quote, ListMusic, X, Radio, Edit3, Loader2, SlidersHorizontal, Share2
} from 'lucide-react'
import { usePlayerStore } from '@/stores/playerStore'
import { useEqualizerStore, SOUND_EFFECT_PROFILES } from '@/stores/equalizerStore'
import { useToggleFavourite } from '@/hooks/useSongs'
import { useLibraryStore } from '@/stores/libraryStore'
import { AlbumArt } from '@/components/ui/AlbumArt'
import { MarqueeText } from '@/components/ui/MarqueeText'
import { formatDuration } from '@/lib/utils'
import { AppleMusicAnimatedBackground } from './AppleMusicAnimatedBackground'
import { EditSongModal } from './EditSongModal'
import { fetchSongLyrics, type LyricsResult } from '@/services/lyricsService'
import { ElasticSlider } from '@/components/ui/ElasticSlider'
import { HugeiconsIcon } from '@hugeicons/react'
import { VolumeHighIcon, VolumeLowIcon } from '@hugeicons/core-free-icons'

interface ExpandedPlayerProps {
  audioRef: RefObject<HTMLAudioElement | null>
  onSeek?: (time: number) => void
  onSeekStart?: () => void
  onSeekEnd?: () => void
  onTogglePlay?: (e?: any) => void
}

export function ExpandedPlayer({ audioRef, onSeek, onSeekStart, onSeekEnd, onTogglePlay }: ExpandedPlayerProps) {
  const {
    currentSong, isPlaying, volume, isMuted, currentTime, duration,
    isShuffled, repeatMode, togglePlay, playNext, playPrev,
    setVolume, toggleMute, setCurrentTime, cycleRepeat, toggleShuffle, setExpanded,
    queue, playSong, setShareTargetSong,
  } = usePlayerStore()

  const { favourites } = useLibraryStore()
  const { mutate: toggleFavourite } = useToggleFavourite()
  const { isEnabled: isEqEnabled, soundEffect, setEQModalOpen } = useEqualizerStore()
  const activeEffectProfile = SOUND_EFFECT_PROFILES.find((p) => p.id === soundEffect)

  const [showLyrics, setShowLyrics] = useState(false)
  const [showQueue, setShowQueue] = useState(false)
  const [showOptionsMenu, setShowOptionsMenu] = useState(false)
  const [isEditingSong, setIsEditingSong] = useState(false)
  const [isScrubbing, setIsScrubbing] = useState(false)
  const [scrubTime, setScrubTime] = useState(0)
  const isScrubbingRef = React.useRef(false)
  const latestScrubRef = React.useRef(0)

  // Handle Android Hardware Back Button, Gesture Swipe & Browser Back Button
  // Never stops the song when user presses Back - smoothly collapses back to mini player / Dynamic Island!
  React.useEffect(() => {
    try {
      window.history.pushState({ modal: 'expanded-player' }, '', window.location.href)
    } catch { /* safeguard */ }

    const handlePopState = () => {
      setExpanded(false)
    }

    window.addEventListener('popstate', handlePopState)
    return () => {
      window.removeEventListener('popstate', handlePopState)
    }
  }, [setExpanded])

  const handleMinimize = () => {
    try {
      if (window.history.state?.modal === 'expanded-player') {
        window.history.back()
      } else {
        setExpanded(false)
      }
    } catch {
      setExpanded(false)
    }
  }

  if (!currentSong) return null

  const isFav = (favourites || []).some((f) => f?.song_id === currentSong.id)
  const displayTime = isScrubbing ? scrubTime : currentTime
  const progress = duration > 0 ? (displayTime / duration) * 100 : 0
  const remainingTime = Math.max(0, duration - displayTime)

  const beginScrub = () => {
    isScrubbingRef.current = true
    latestScrubRef.current = currentTime
    setScrubTime(currentTime)
    setIsScrubbing(true)
    onSeekStart?.()
  }

  const handleScrubPreview = (e: React.ChangeEvent<HTMLInputElement>) => {
    const time = parseFloat(e.target.value)
    latestScrubRef.current = time
    setScrubTime(time)
    setCurrentTime(time)
    // If user clicked directly on the track (no pointer drag), commit seek immediately
    if (!isScrubbingRef.current) {
      if (onSeek) {
        onSeek(time)
      } else if (audioRef.current) {
        audioRef.current.currentTime = time
      }
    }
  }

  const endScrub = (e: React.SyntheticEvent<HTMLInputElement>) => {
    const targetVal = parseFloat((e.currentTarget as HTMLInputElement).value)
    const finalTime = Number.isFinite(targetVal) ? targetVal : latestScrubRef.current
    const wasScrubbing = isScrubbingRef.current
    isScrubbingRef.current = false
    setIsScrubbing(false)
    onSeekEnd?.()
    if (wasScrubbing) {
      setCurrentTime(finalTime)
      if (onSeek) {
        onSeek(finalTime)
      } else if (audioRef.current) {
        audioRef.current.currentTime = finalTime
      }
    }
  }

  const handleVolumeDown = (e: React.SyntheticEvent) => {
    e.stopPropagation()
    e.preventDefault()
    if (volume <= 0.05) {
      toggleMute()
    } else {
      const next = Math.max(0, parseFloat((volume - 0.1).toFixed(2)))
      setVolume(next)
      if (audioRef.current) audioRef.current.volume = next
    }
  }

  const handleVolumeUp = (e: React.SyntheticEvent) => {
    e.stopPropagation()
    e.preventDefault()
    if (isMuted) toggleMute()
    const next = Math.min(1, parseFloat((volume + 0.1).toFixed(2)))
    setVolume(next)
    if (audioRef.current) audioRef.current.volume = next
  }

  // Quality badge determination
  const isLossless = currentSong.codec === 'flac' || currentSong.codec === 'wav' || currentSong.codec === 'alac'
  const isHiRes = isLossless && (currentSong.sample_rate_hz || 0) >= 96000

  const albumTitle =
    typeof currentSong.album === 'object' && (currentSong.album as any)?.title
      ? (currentSong.album as any).title
      : typeof currentSong.album === 'string' && currentSong.album
      ? currentSong.album
      : null

  const effectiveArtwork = currentSong.signed_artwork_url || currentSong.artwork_url || null

  const [lyricsResult, setLyricsResult] = useState<LyricsResult | null>(null)
  const [isLyricsLoading, setIsLyricsLoading] = useState(false)
  const activeLyricRef = React.useRef<HTMLParagraphElement | null>(null)

  // Fetch real synchronized & authentic lyrics on song change or when lyrics opened
  React.useEffect(() => {
    if (!currentSong) return

    let isMounted = true
    setIsLyricsLoading(true)

    fetchSongLyrics(currentSong.title, currentSong.artist, duration, currentSong.id)
      .then((res) => {
        if (isMounted) {
          setLyricsResult(res)
          setIsLyricsLoading(false)
        }
      })
      .catch(() => {
        if (isMounted) setIsLyricsLoading(false)
      })

    return () => {
      isMounted = false
    }
  }, [currentSong?.id, currentSong?.title, currentSong?.artist, duration])

  // Apple Music smooth Sing-Along Auto-Scroll to current lyric line
  React.useEffect(() => {
    if (showLyrics && activeLyricRef.current) {
      activeLyricRef.current.scrollIntoView({
        behavior: 'smooth',
        block: 'center',
      })
    }
  }, [currentTime, showLyrics])

  // Real Authentic Lyrics (Fallback to clean intro/outro if instrumental)
  const lyricsLines =
    lyricsResult?.lines && lyricsResult.lines.length > 0
      ? lyricsResult.lines
      : [
          { time: 0, text: currentSong.title },
          { time: duration * 0.20, text: `by ${currentSong.artist}` },
          { time: duration * 0.40, text: albumTitle ? `Album: ${albumTitle}` : 'High Fidelity Master' },
          { time: duration * 0.60, text: 'Real-time Sing-Along Lyrics' },
          { time: duration * 0.85, text: 'Outro' },
        ]

  return (
    <div
      data-scrim="true"
      className="fixed inset-0 z-[9999999] bg-[#000000] flex flex-col overflow-hidden text-white select-none animate-in fade-in duration-300"
    >
      {/* Dynamic Apple Music Fluid Animated Ambient Background */}
      <AppleMusicAnimatedBackground
        artworkUrl={effectiveArtwork}
        isPlaying={isPlaying}
      />

      {/* Main Apple Music Container */}
      <div
        className="relative z-10 flex flex-col h-full max-w-md mx-auto w-full px-6 justify-between"
        style={{
          paddingTop: 'max(0.75rem, env(safe-area-inset-top, 0.75rem))',
          paddingBottom: 'max(2rem, calc(1rem + env(safe-area-inset-bottom, 0px)))',
        }}
      >
        
        {/* Top iOS Drag Handle & Navigation */}
        <div>
          {/* iOS Swipe down indicator */}
          <div
            onClick={handleMinimize}
            className="w-12 h-1.5 bg-white/30 hover:bg-white/50 rounded-full mx-auto my-2 cursor-pointer transition-colors active:scale-95"
            title="Swipe down to collapse"
          />

          <div className="flex items-center justify-between pt-1 pb-2">
            <button
              onClick={handleMinimize}
              className="w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 backdrop-blur-md flex items-center justify-center transition-all active:scale-95 text-white/90"
              title="Minimize"
            >
              <ChevronDown size={22} />
            </button>

            {/* Apple Music Header Status */}
            <div className="text-center">
              <span className="text-[11px] font-semibold text-white/60 tracking-wider uppercase">
                {albumTitle || 'Now Playing'}
              </span>
            </div>

            {/* More Options Button */}
            <button
              onClick={() => setShowOptionsMenu(!showOptionsMenu)}
              className={`w-9 h-9 rounded-full backdrop-blur-md flex items-center justify-center transition-all active:scale-95 ${
                showOptionsMenu ? 'bg-white text-black' : 'bg-white/10 hover:bg-white/20 text-white/90'
              }`}
              title="Options & Edit"
            >
              <MoreHorizontal size={20} />
            </button>
          </div>
        </div>

        {/* Center Presentation Area (Poster vs Lyrics vs Queue) */}
        <div className="flex-1 flex flex-col justify-center my-auto min-h-0 py-2">
          {!showLyrics && !showQueue ? (
            /* Apple Music Floating Squircle Artwork & Poster Display */
            <div className="flex flex-col items-center justify-center w-full relative">
              {/* Low-power Ambient Backlight Glow behind album cover */}
              {effectiveArtwork && (
                <div
                  className={`absolute w-full max-w-[300px] sm:max-w-[330px] aspect-square rounded-[36px] overflow-hidden pointer-events-none transition-opacity duration-500 -z-10 ${
                    isPlaying
                      ? 'opacity-50 blur-xl'
                      : 'opacity-0'
                  }`}
                  style={{
                    backgroundImage: `url(${effectiveArtwork})`,
                    backgroundSize: 'cover',
                    backgroundPosition: 'center',
                  }}
                />
              )}

              <div
                className={`relative w-full max-w-[310px] sm:max-w-[340px] aspect-square rounded-[28px] overflow-hidden transition-all duration-500 ease-out transform-gpu ${
                  isPlaying
                    ? 'scale-100 shadow-[0_28px_70px_rgba(0,0,0,0.85)] ring-1 ring-white/15'
                    : 'scale-[0.82] opacity-80 shadow-[0_12px_28px_rgba(0,0,0,0.6)]'
                }`}
              >
                <AlbumArt
                  src={effectiveArtwork}
                  alt={currentSong.title}
                  size="full"
                  className="w-full h-full object-cover"
                />

                {/* Subtle sheen highlight border */}
                <div className="absolute inset-0 rounded-[28px] pointer-events-none ring-1 ring-inset ring-white/20" />
              </div>
            </div>
          ) : showLyrics ? (
            /* Apple Music Sing-Along Lyrics View */
            <div className="relative w-full h-72 sm:h-80 overflow-y-auto px-4 py-3 space-y-6 text-center scrollbar-none animate-in fade-in duration-200">
              <div className="sticky top-0 flex items-center justify-between pb-2 z-10 bg-black/50 backdrop-blur-md px-3 py-1.5 rounded-full border border-white/10 shadow-lg">
                <div className="flex items-center gap-2">
                  <span className="text-[11px] uppercase tracking-widest text-[#fa2d48] font-bold">Lyrics</span>
                  {lyricsResult?.isSynced && (
                    <span className="text-[9.5px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/25 text-emerald-300 border border-emerald-500/30">
                      Live Karaoke Synced
                    </span>
                  )}
                  {lyricsResult?.source === 'saavn' && (
                    <span className="text-[9.5px] font-bold px-2 py-0.5 rounded-full bg-teal-500/25 text-teal-300 border border-teal-500/30">
                      Hindi / Regional
                    </span>
                  )}
                </div>
                <button
                  onClick={() => setShowLyrics(false)}
                  className="w-7 h-7 rounded-full bg-white/15 hover:bg-white/25 active:scale-90 flex items-center justify-center text-white/90 hover:text-white transition-all"
                  title="Close Lyrics"
                >
                  <X size={14} />
                </button>
              </div>

              {isLyricsLoading ? (
                <div className="flex flex-col items-center justify-center py-20 space-y-3">
                  <Loader2 size={24} className="animate-spin text-white/80" />
                  <p className="text-xs text-white/70 font-semibold tracking-wide">Fetching authentic lyrics...</p>
                </div>
              ) : (
                lyricsLines.map((line, idx) => {
                  const isActive =
                    currentTime >= line.time &&
                    (idx === lyricsLines.length - 1 || currentTime < lyricsLines[idx + 1].time)

                  return (
                    <p
                      key={idx}
                      ref={isActive ? activeLyricRef : undefined}
                      onClick={() => {
                        setCurrentTime(line.time)
                        if (audioRef.current) audioRef.current.currentTime = line.time
                      }}
                      className={`cursor-pointer transition-all duration-300 font-bold select-text ${
                        isActive
                          ? 'text-2xl text-white scale-105 filter drop-shadow-[0_0_24px_rgba(255,255,255,0.85)] opacity-100'
                          : 'text-lg text-white/40 hover:text-white/75 hover:scale-100'
                      }`}
                    >
                      {line.text}
                    </p>
                  )
                })
              )}
            </div>
          ) : (
            /* Up Next Queue View */
            <div className="w-full h-72 sm:h-80 overflow-y-auto px-3 py-2 space-y-2 glass rounded-3xl border border-white/10 backdrop-blur-2xl animate-in fade-in duration-200">
              <div className="flex items-center justify-between p-3 border-b border-white/10 sticky top-0 bg-black/40 backdrop-blur-md z-10 rounded-t-2xl">
                <span className="text-xs font-bold uppercase tracking-wider text-white/80">Playing Next ({queue.length})</span>
                <button
                  onClick={() => setShowQueue(false)}
                  className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 active:scale-90 flex items-center justify-center text-white/80 hover:text-white transition-all"
                  title="Close Queue"
                >
                  <X size={16} />
                </button>
              </div>
              <div className="space-y-1 p-1">
                {queue.map((item, i) => (
                  <div
                    key={item.queueId || item.id}
                    onClick={() => playSong(item, queue)}
                    className={`flex items-center gap-3 p-2.5 rounded-2xl cursor-pointer transition-colors ${
                      item.id === currentSong.id ? 'bg-white/20 text-[#fa2d48] font-bold' : 'hover:bg-white/10 text-white/80'
                    }`}
                  >
                    <span className="w-5 text-xs text-white/40 font-mono text-center">{i + 1}</span>
                    <AlbumArt src={item.signed_artwork_url || item.artwork_url} size="xs" className="rounded-lg" />
                    <div className="flex-1 min-w-0">
                      <p className="text-xs truncate font-semibold">{item.title}</p>
                      <p className="text-[10px] text-white/50 truncate">{item.artist}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Apple Music Bottom Player Deck */}
        <div className="space-y-4 pt-2">
          
          {/* Animated Song Name Line & Action Buttons (Marquee Text) */}
          <div className="flex items-center justify-between gap-4">
            <div
              className="min-w-0 flex-1 overflow-hidden cursor-pointer group"
              onClick={() => setIsEditingSong(true)}
              title="Click or tap to edit song details"
            >
              {/* Animated Scrolling Song Title Line */}
              <MarqueeText
                text={currentSong.title}
                isPlaying={isPlaying}
                className="text-2xl font-black text-white tracking-tight leading-tight group-hover:text-[#fa2d48]/90 transition-colors"
              />

              {/* Animated or truncated Artist line */}
              <MarqueeText
                text={currentSong.artist}
                isPlaying={isPlaying}
                className="text-base font-semibold text-white/70 mt-0.5 group-hover:text-white transition-colors"
              />
            </div>

            {/* Apple Music Action Buttons: Share Story, Favorite Star & Edit */}
            <div className="flex items-center gap-2 flex-shrink-0">
              {/* Share Story Card Button */}
              <button
                type="button"
                onClick={() => setShareTargetSong(currentSong)}
                className="w-10 h-10 rounded-full bg-white/20 hover:bg-white/35 active:scale-90 backdrop-blur-2xl border border-white/35 flex items-center justify-center transition-all shadow-[0_4px_16px_rgba(0,0,0,0.25)] text-white hover:text-white"
                title="Share Story Card"
              >
                <Share2 size={17} strokeWidth={2.2} className="text-white drop-shadow-sm" />
              </button>

              {/* Quick Edit Song Details Button */}
              <button
                onClick={() => setIsEditingSong(true)}
                className="w-10 h-10 rounded-full bg-white/20 hover:bg-white/35 active:scale-90 backdrop-blur-2xl border border-white/35 flex items-center justify-center transition-all shadow-[0_4px_16px_rgba(0,0,0,0.25)] text-white hover:text-white"
                title="Edit Song Details"
              >
                <Edit3 size={17} strokeWidth={2.2} className="text-white drop-shadow-sm" />
              </button>

              {/* Star Button */}
              <button
                onClick={() => toggleFavourite({ songId: currentSong.id, isFav })}
                className={`w-10 h-10 rounded-full backdrop-blur-2xl border flex items-center justify-center transition-all active:scale-90 shadow-[0_4px_16px_rgba(0,0,0,0.25)] ${
                  isFav
                    ? 'bg-white/35 border-white text-white shadow-white/20'
                    : 'bg-white/20 hover:bg-white/35 border-white/35 text-white'
                }`}
                title={isFav ? "Favorited" : "Add to Favorites"}
              >
                <Star
                  size={18}
                  strokeWidth={2.2}
                  className={`transition-all ${
                    isFav
                      ? 'fill-white text-white drop-shadow-[0_0_10px_rgba(255,255,255,0.9)]'
                      : 'text-white drop-shadow-sm'
                  }`}
                />
              </button>
            </div>
          </div>

          {/* Options Menu Popover with Edit Song Shortcut */}
          {showOptionsMenu && (
            <div className="glass-dark rounded-3xl p-4 border border-white/15 space-y-3 backdrop-blur-3xl animate-in fade-in duration-200 shadow-2xl">
              <div className="flex items-center justify-between text-xs font-bold text-white pb-2 border-b border-white/10">
                <span>Track Options</span>
                <button onClick={() => setShowOptionsMenu(false)} className="text-white/60 hover:text-white">
                  <X size={15} />
                </button>
              </div>

              {/* Share Story Card Shortcut */}
              <button
                type="button"
                onClick={() => {
                  setShowOptionsMenu(false)
                  setShareTargetSong(currentSong)
                }}
                className="w-full flex items-center gap-3 p-3 rounded-2xl bg-white/10 hover:bg-white/20 transition-colors text-left text-sm font-semibold text-white group"
              >
                <div className="w-8 h-8 rounded-xl bg-gradient-to-tr from-[#fa2d48] to-[#fb5870] flex items-center justify-center text-white shadow-md">
                  <Share2 size={16} />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-bold text-white">Share Story Card</p>
                  <p className="text-[11px] text-white/60">Instagram Story, WhatsApp Status &amp; Song Link</p>
                </div>
              </button>

              {/* Direct Edit Details Button */}
              <button
                onClick={() => {
                  setShowOptionsMenu(false)
                  setIsEditingSong(true)
                }}
                className="w-full flex items-center gap-3 p-3 rounded-2xl bg-white/10 hover:bg-white/20 transition-colors text-left text-sm font-semibold text-white group"
              >
                <div className="w-8 h-8 rounded-xl bg-[#fa2d48] flex items-center justify-center text-white shadow-md">
                  <Edit3 size={16} />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-bold text-white">Edit Song Details</p>
                  <p className="text-[11px] text-white/60">Change title, artist, or cover artwork</p>
                </div>
              </button>

              <div className="p-2.5 rounded-2xl bg-white/5 border border-white/5 grid grid-cols-2 gap-2 text-xs text-white/70">
                <div>Codec: <span className="text-[#fa2d48] font-bold uppercase">{currentSong.codec || 'MP3'}</span></div>
                <div>DSP: <span className="text-emerald-400 font-bold">{isEqEnabled && soundEffect !== 'off' ? activeEffectProfile?.shortLabel || 'HD Clear' : 'Bypass'}</span></div>
                <div>Engine: <span className="text-white font-semibold">48kHz / 32-bit</span></div>
                <div>Tier: <span className="text-emerald-400 capitalize">{currentSong.quality_tier || 'Lossless'}</span></div>
              </div>

              {/* Open Full HD Sound Effects & Equalizer Studio */}
              <button
                type="button"
                onClick={() => {
                  setShowOptionsMenu(false)
                  setEQModalOpen(true)
                }}
                className="w-full flex items-center gap-3 p-3 rounded-2xl bg-[#fa2d48]/15 hover:bg-[#fa2d48]/25 border border-[#fa2d48]/30 transition-colors text-left text-sm font-semibold text-white"
              >
                <div className="w-8 h-8 rounded-xl bg-white/15 flex items-center justify-center text-[#fa2d48]">
                  <SlidersHorizontal size={16} />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-bold text-white">Full HD Sound &amp; Effects</p>
                  <p className="text-[11px] text-white/60">Dolby Atmos 3D, Clear HD, Concert Hall &amp; 10-Band EQ</p>
                </div>
              </button>
            </div>
          )}

          {/* Apple Music High-Precision Scrubber */}
          <div className="space-y-1.5">
            <div className="relative w-full h-5 flex items-center cursor-pointer group select-none">
              {/* Sleek Apple Music Scrubber Bar */}
              <div className="w-full h-1.5 group-hover:h-2 bg-white/20 rounded-full overflow-hidden transition-all duration-150">
                <div
                  className="h-full bg-white rounded-full transition-[width] duration-75 ease-linear"
                  style={{ width: `${Math.max(0, Math.min(100, progress))}%` }}
                />
              </div>

              {/* Native transparent range input for smooth drag-preview + single-commit seek on release */}
              <input
                type="range"
                min={0}
                max={duration || 100}
                step={0.1}
                value={displayTime}
                onMouseDown={beginScrub}
                onTouchStart={beginScrub}
                onChange={handleScrubPreview}
                onMouseUp={endScrub}
                onTouchEnd={endScrub}
                onTouchCancel={endScrub}
                className="absolute inset-0 w-full h-full opacity-0 cursor-pointer z-20"
                aria-label="Seek track position"
              />

              {/* Locked Apple Music Scrubber Knob */}
              <div
                className="absolute top-1/2 w-3.5 h-3.5 bg-white rounded-full shadow-[0_2px_8px_rgba(0,0,0,0.5)] pointer-events-none transition-transform group-hover:scale-125 group-active:scale-125"
                style={{
                  left: `${Math.max(0, Math.min(100, progress))}%`,
                  transform: 'translate(-50%, -50%)',
                }}
              />
            </div>

            {/* Apple Music Time & Clean Direct-On-Background Quality Mark */}
            <div className="flex items-center justify-between text-xs text-white/55 font-medium tabular-nums px-0.5">
              <span>{formatDuration(displayTime)}</span>

              <button
                type="button"
                onClick={() => setEQModalOpen(true)}
                className="inline-flex items-center gap-1.5 px-2 py-0.5 text-[11px] font-semibold tracking-tight text-white/70 hover:text-white transition-opacity active:scale-95 bg-transparent border-0"
                title="Tap to adjust Audio Quality & Sound Effects"
              >
                {isEqEnabled && soundEffect === 'dolby_atmos' ? (
                  <>
                    {/* Official Double-D Dolby Atmos monochrome glyph */}
                    <svg viewBox="0 0 24 14" fill="currentColor" className="w-3.5 h-2.5 opacity-85" aria-hidden="true">
                      <path d="M1 1.5h5.2c3.2 0 5.3 2.1 5.3 5.5s-2.1 5.5-5.3 5.5H1v-11zm3.4 2.4v6.2h1.7c1.6 0 2.7-1.1 2.7-3.1s-1.1-3.1-2.7-3.1H4.4zm18.6-2.4v11h-5.2c-3.2 0-5.3-2.1-5.3-5.5s2.1-5.5 5.3-5.5H23zm-3.4 2.4h-1.7c-1.6 0-2.7 1.1-2.7 3.1s1.1 3.1 2.7 3.1h1.7V3.9z" />
                    </svg>
                    <span>Dolby Atmos</span>
                  </>
                ) : (
                  <>
                    {/* Apple Lossless monochrome wave glyph */}
                    <svg viewBox="0 0 18 12" fill="currentColor" className="w-3.5 h-2.5 opacity-85" aria-hidden="true">
                      <rect x="1" y="4" width="1.8" height="4" rx="0.9" />
                      <rect x="4.5" y="1.5" width="1.8" height="9" rx="0.9" />
                      <rect x="8.1" y="3" width="1.8" height="6" rx="0.9" />
                      <rect x="11.6" y="1" width="1.8" height="10" rx="0.9" />
                      <rect x="15.2" y="4" width="1.8" height="4" rx="0.9" />
                    </svg>
                    <span>
                      {isEqEnabled && soundEffect === 'bass_cinema'
                        ? 'Cinema Bass'
                        : isEqEnabled && soundEffect === 'concert_hall'
                        ? 'Concert Hall'
                        : isEqEnabled && soundEffect === 'vocal_crystal'
                        ? 'Vocal HD'
                        : isHiRes
                        ? 'Hi-Res Lossless'
                        : 'Lossless'}
                    </span>
                  </>
                )}
              </button>

              <span>-{formatDuration(remainingTime)}</span>
            </div>
          </div>

          {/* Solid White Apple Music Playback Controls */}
          <div className="flex items-center justify-center gap-10 py-1">
            <button
              onClick={playPrev}
              className="text-white hover:text-white/80 active:scale-90 transition-all p-2"
              title="Previous"
            >
              <SkipBack size={34} fill="currentColor" />
            </button>

            <button
              onClick={(e) => {
                if (onTogglePlay) {
                  onTogglePlay(e)
                } else if (audioRef.current) {
                  if (isPlaying) {
                    audioRef.current.pause()
                    usePlayerStore.setState({ isPlaying: false })
                  } else {
                    audioRef.current.play().then(() => {
                      usePlayerStore.setState({ isPlaying: true })
                    }).catch(console.error)
                  }
                } else {
                  togglePlay()
                }
              }}
              className="w-16 h-16 rounded-full bg-white text-black flex items-center justify-center shadow-2xl active:scale-95 transition-all hover:scale-105"
              title={isPlaying ? "Pause" : "Play"}
            >
              {isPlaying ? (
                <Pause size={34} style={{ color: '#000000', fill: '#000000' }} className="text-black" />
              ) : (
                <Play size={34} style={{ color: '#000000', fill: '#000000' }} className="text-black ml-1" />
              )}
            </button>

            <button
              onClick={playNext}
              className="text-white hover:text-white/80 active:scale-90 transition-all p-2"
              title="Next"
            >
              <SkipForward size={34} fill="currentColor" />
            </button>
          </div>

          {/* Elastic Volume Slider with Hugeicons and Rubber Bounce */}
          <div
            className="flex items-center px-1 pt-1 w-full gap-2"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex-1 min-w-0">
              <ElasticSlider
                value={Math.round((isMuted ? 0 : volume) * 100)}
                maxValue={100}
                startingValue={0}
                onChange={(val) => {
                  if (isMuted && val > 0) toggleMute()
                  setVolume(val / 100)
                }}
                formatValue={(val) => `${Math.round(val)}%`}
                rangeColor="#ffffff"
                trackColor="rgba(255, 255, 255, 0.25)"
                thumbColor="#ffffff"
                valuePosition="none"
                thickness={6}
                activeThickness={10}
                thumb={false}
                bounce={0.5}
                maxStretch={35}
                leftIcon={
                  <button
                    type="button"
                    onClick={handleVolumeDown}
                    onPointerDown={(e) => e.stopPropagation()}
                    onTouchStart={(e) => e.stopPropagation()}
                    className="text-white/80 hover:text-white transition-colors p-2 active:scale-90 flex items-center justify-center cursor-pointer touch-manipulation"
                    title="Decrease volume (-)"
                  >
                    {isMuted || volume === 0 ? (
                      <VolumeX size={19} className="text-white" />
                    ) : (
                      <HugeiconsIcon icon={VolumeLowIcon} size={19} strokeWidth={2} className="text-white/90" />
                    )}
                  </button>
                }
                rightIcon={
                  <button
                    type="button"
                    onClick={handleVolumeUp}
                    onPointerDown={(e) => e.stopPropagation()}
                    onTouchStart={(e) => e.stopPropagation()}
                    className="text-white/80 hover:text-white transition-colors p-2 active:scale-90 flex items-center justify-center cursor-pointer touch-manipulation"
                    title="Increase volume (+)"
                  >
                    <HugeiconsIcon icon={VolumeHighIcon} size={19} strokeWidth={2} className="text-white/90" />
                  </button>
                }
                ariaLabel="Volume Slider"
                className="w-full"
              />
            </div>
            {/* Crisp Inline Volume Percentage Display on Phone */}
            <span className="text-[11px] font-mono font-semibold text-white/60 tabular-nums w-8 text-right select-none flex-shrink-0">
              {Math.round((isMuted ? 0 : volume) * 100)}%
            </span>
          </div>

          {/* Bottom Utility Bar: Lyrics | HD Sound & Effects | Route | Queue */}
          <div className="flex items-center justify-between px-6 pt-2.5 pb-3 mb-1 border-t border-white/10">
            {/* Lyrics Button */}
            <button
              onClick={() => { setShowLyrics(!showLyrics); setShowQueue(false) }}
              className={`p-2 rounded-xl transition-all ${
                showLyrics ? 'bg-white/25 text-white scale-110 shadow-lg' : 'text-white/60 hover:text-white'
              }`}
              title="Interactive Lyrics"
            >
              <Quote size={20} />
            </button>

            {/* Sound Effects & Equalizer Studio Icon */}
            <button
              type="button"
              onClick={() => setEQModalOpen(true)}
              className={`relative p-2 rounded-xl transition-all ${
                isEqEnabled && soundEffect !== 'off'
                  ? 'text-white hover:scale-105'
                  : 'text-white/60 hover:text-white'
              }`}
              title="Sound Effects & Equalizer"
            >
              <SlidersHorizontal size={20} />
              {isEqEnabled && soundEffect !== 'off' && (
                <span className="absolute bottom-0.5 left-1/2 -translate-x-1/2 w-1 h-1 rounded-full bg-white/90" />
              )}
            </button>

            {/* Audio Route Icon (AirPlay) */}
            <button
              type="button"
              onClick={() => setEQModalOpen(true)}
              className="p-2 text-white/60 hover:text-white transition-colors"
              title="Audio DSP Studio"
            >
              <Radio size={20} />
            </button>

            {/* Up Next Queue Button */}
            <button
              onClick={() => { setShowQueue(!showQueue); setShowLyrics(false) }}
              className={`p-2 rounded-xl transition-all ${
                showQueue ? 'bg-white/25 text-white scale-110 shadow-lg' : 'text-white/60 hover:text-white'
              }`}
              title="Up Next Queue"
            >
              <ListMusic size={22} />
            </button>
          </div>

        </div>

      </div>

      {/* Edit Song Details Modal */}
      <EditSongModal
        song={currentSong}
        isOpen={isEditingSong}
        onClose={() => setIsEditingSong(false)}
      />
    </div>
  )
}
