import React, { useEffect, useRef, useCallback, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { Play, Pause, SkipBack, SkipForward, Volume2, VolumeX, Shuffle, Repeat, Repeat1, ChevronUp, List, Loader2, SlidersHorizontal, Share2 } from 'lucide-react'
import { toast } from 'react-hot-toast'
import { usePlayerStore } from '@/stores/playerStore'
import { useAuthStore } from '@/stores/authStore'
import { useEqualizerStore } from '@/stores/equalizerStore'
import { eqEngine } from '@/lib/equalizerEngine'
import { useSongSignedUrl, useRecordPlay, fetchSignedUrl } from '@/hooks/useSongs'
import { AlbumArt } from '@/components/ui/AlbumArt'
import { AudioQualityBadge } from '@/components/ui/AudioQualityBadge'
import { MarqueeText } from '@/components/ui/MarqueeText'
import { formatDuration } from '@/lib/utils'
import { searchYouTubeMusic, resolveFullTrackStream, streamingTrackToSong } from '@/services/streamingImport'
import { supabase } from '@/lib/supabase'
import { getApiBaseUrl, getNativePlatform, isNativeApp, toApiUrl } from '@/lib/apiBase'
import {
  clearNativeNotch,
  listenNativeMediaActions,
  pauseAndroidNativeAudio,
  playAndroidNativeAudio,
  resolveAndroidDirectYoutube,
  resumeAndroidNativeAudio,
  seekAndroidNativeAudio,
  setAndroidNativeQueue,
  setAndroidNativeVolume,
  stopAndroidNativeAudio,
  syncAndroidNativeEqualizer,
  syncNativeNotchTrack,
  updateNativePlaybackState,
  type NativeQueueItemPayload,
} from '@/lib/nativeNotch'
import { ElasticSlider } from '@/components/ui/ElasticSlider'
import { ExpandedPlayer } from './ExpandedPlayer'
import { QueuePanel } from './QueuePanel'
import { SoundEffectsModal } from './SoundEffectsModal'
import { ShareStoryModal } from './ShareStoryModal'
import type { Song } from '@/types'

function extractYouTubeId(urlOrId?: string | null): string | null {
  if (!urlOrId) return null
  if (urlOrId.startsWith('youtube:search:')) return null
  if (urlOrId.startsWith('youtube:')) {
    const raw = urlOrId.replace('youtube:', '').trim()
    if (raw.length === 11 && !raw.includes(' ') && !raw.includes('/') && !raw.includes(':')) {
      return raw
    }
    const match = raw.match(/(?:youtu\.be\/|youtube\.com\/(?:embed\/|v\/|watch\?v=|watch\?.+&v=|shorts\/)|music\.youtube\.com\/watch\?v=)([^#&?]{11})/)
    return match ? match[1] : (raw.length >= 11 ? raw.slice(0, 11) : null)
  }
  const match = urlOrId.match(/(?:youtu\.be\/|youtube\.com\/(?:embed\/|v\/|watch\?v=|watch\?.+&v=|shorts\/)|music\.youtube\.com\/watch\?v=)([^#&?]{11})/)
  return match ? match[1] : null
}

// Valid 44-byte inaudible silent audio loop to maintain mobile audio focus, lock screen widget & notification controls during YouTube playback
const SILENT_AUDIO_LOOP =
  'data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA'

// A longer silent WAV (1 second, 44100Hz mono) for better Android audio focus retention
const SILENT_AUDIO_1S =
  'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEARKwAAESsAAABAAgAZGF0YQAAAAA='

export function MusicPlayer() {
  const queryClient = useQueryClient()
  const {
    currentSong, queue, currentIndex, isPlaying, volume, isMuted, currentTime, duration,
    isShuffled, repeatMode, isExpanded, isQueueVisible, playActionSeq, seekToZeroSeq,
    togglePlay, playNext, playPrev, advanceOnEnd, setVolume, toggleMute,
    setCurrentTime, setDuration, cycleRepeat, toggleShuffle,
    setExpanded, setQueueVisible, setShareTargetSong, playSong,
  } = usePlayerStore()
  const {
    isEnabled: isEqEnabled,
    soundEffect,
    preamp,
    bands,
    bassBoost,
    clarityBoost,
    spatialWidth,
    ambience,
    isLoudnessHD,
    isEQModalOpen,
    setEQModalOpen,
  } = useEqualizerStore()

  // Dual audio elements:
  // - nativeAudioRef: untouched hardware OS offload (never bound to Web Audio createMediaElementSource or CORS)
  // - dspAudioRef: bound to Web Audio HD DSP only when EQ / Sound Effects are enabled
  const nativeAudioRef = useRef<HTMLAudioElement>(null)
  const dspAudioRef = useRef<HTMLAudioElement>(null)
  const preferNativeLock = false
  const preferNativeLockRef = useRef<boolean>(false)
  const useNativeEngine = !isEqEnabled || soundEffect === 'off' || preferNativeLock
  const audioRef = useNativeEngine ? nativeAudioRef : dspAudioRef

  const getActiveAudio = useCallback(() => {
    const eq = useEqualizerStore.getState()
    const shouldNative = !eq.isEnabled || eq.soundEffect === 'off' || preferNativeLockRef.current
    return (shouldNative ? nativeAudioRef.current : dspAudioRef.current) || nativeAudioRef.current
  }, [])

  const getInactiveAudio = useCallback(() => {
    const active = getActiveAudio()
    return active === nativeAudioRef.current ? dspAudioRef.current : nativeAudioRef.current
  }, [getActiveAudio])

  const ytPlayerRef = useRef<any>(null)
  const isYtReadyRef = useRef<boolean>(false)
  const pendingVideoIdRef = useRef<string | null>(null)
  const currentLoadedSrcRef = useRef<string>('')
  const isSwappingSrcRef = useRef<boolean>(false)
  const swapTimerRef = useRef<any>(null)
  const waitTimerRef = useRef<any>(null)
  const userExplicitPauseRef = useRef<boolean>(false)
  const nativeAndroidPlayingRef = useRef<boolean>(false)
  const suppressNextNativePlayPauseRef = useRef<boolean>(false)
  const nativeAlreadyPlayingSongIdRef = useRef<string | null>(null)
  const nativeStartedKeyRef = useRef<string>('')

  const teardownWebAudio = useCallback(() => {
    for (const el of [nativeAudioRef.current, dspAudioRef.current]) {
      if (!el) continue
      try { if (!el.paused) el.pause() } catch {}
      if (el.hasAttribute('src') || el.src) {
        try {
          el.removeAttribute('src')
          el.load()
        } catch {}
      }
    }
  }, [])
  const handleEndedRef = useRef<() => void>(() => {})
  const lastHiddenAtRef = useRef<number>(0)
  const lockAutoResumeCountRef = useRef<number>(0)
  const [failedYtAudioMap, setFailedYtAudioMap] = useState<Record<string, boolean>>({})
  const failedYtAudioRef = useRef<Record<string, boolean>>({})
  const seekRef = useRef<HTMLInputElement>(null)
  const lastPositionUpdateRef = useRef<number>(0)
  const [isYtReady, setIsYtReady] = useState(false)
  const [isDragging, setIsDragging] = useState(false)
  const isDraggingRef = useRef<boolean>(false)
  const [isAudioBuffering, setIsAudioBuffering] = useState(false)

  const setScrubDragging = useCallback((dragging: boolean) => {
    isDraggingRef.current = dragging
    setIsDragging(dragging)
  }, [])

  const clearBufferingSoon = useCallback(() => {
    clearTimeout(waitTimerRef.current)
    setIsAudioBuffering(false)
  }, [])

  const beginSrcSwap = useCallback(() => {
    isSwappingSrcRef.current = true
    clearTimeout(swapTimerRef.current)
    swapTimerRef.current = setTimeout(() => {
      isSwappingSrcRef.current = false
    }, 600)
  }, [])

  // Direct fast-path for streaming songs (preserves user touch token)
  const rawDirectUrl =
    currentSong?.file_path?.startsWith('http://') ||
    currentSong?.file_path?.startsWith('https://') ||
    currentSong?.file_path?.startsWith('/api/') ||
    currentSong?.file_path?.startsWith('youtube:')
      ? currentSong.file_path
      : null

  const { data: querySignedUrl, isLoading: isUrlLoading, isError: isUrlError } = useSongSignedUrl(rawDirectUrl ? null : currentSong)
  const rawSignedUrl = rawDirectUrl || querySignedUrl
  const rawExactYtId = extractYouTubeId(rawSignedUrl)
  const canUseDirectYtAudio = Boolean(
    rawSignedUrl &&
    rawSignedUrl.startsWith('youtube:') &&
    !rawSignedUrl.startsWith('youtube:search:') &&
    rawExactYtId &&
    !failedYtAudioMap[rawExactYtId]
  )
  // Direct synchronous /api/yt-audio mapping (serves pure audio/mp4 M4A with ZERO video track!) so HTML5 <audio> plays on lockscreen!
  const rawNormalizedUrl = canUseDirectYtAudio
    ? `/api/yt-audio?id=${rawExactYtId}`
    : rawSignedUrl?.startsWith('http://')
    ? rawSignedUrl.replace(/^http:\/\//i, 'https://')
    : rawSignedUrl
  const signedUrl = rawNormalizedUrl ? toApiUrl(rawNormalizedUrl) : rawNormalizedUrl

  // Show error toast if signed URL fetch fails
  useEffect(() => {
    if (isUrlError && currentSong) {
      toast.error(`"${currentSong.title}" play na thayu — URL load fail. Retry karo.`, { id: 'url-error' })
    }
  }, [isUrlError, currentSong?.id])

  // If song has no file_path at all, warn the user immediately
  useEffect(() => {
    if (currentSong && !currentSong.file_path) {
      toast.error(`"${currentSong.title}" no audio file missing che. Admin ne check karavo.`, { id: 'no-file' })
    }
  }, [currentSong?.id])
  const { mutate: recordPlay } = useRecordPlay()

  const ytVideoId = canUseDirectYtAudio ? null : extractYouTubeId(signedUrl)
  const isYouTubeSearch = Boolean(signedUrl?.startsWith('youtube:search:'))
  const ytSearchQuery = isYouTubeSearch && signedUrl ? signedUrl.replace('youtube:search:', '').trim() : null
  const isYouTubeTrack = Boolean(ytVideoId) || isYouTubeSearch

  // Initialize DSP ONLY on dspAudioRef when EQ / Sound Effects is enabled (nativeAudioRef NEVER touches createMediaElementSource!)
  const syncEQEngineIfEnabled = useCallback((audio: HTMLAudioElement | null) => {
    if (!audio || audio === nativeAudioRef.current) return
    const { isEnabled, soundEffect: activeEffect } = useEqualizerStore.getState()
    if (isEnabled && activeEffect !== 'off' && !preferNativeLockRef.current) {
      eqEngine.init(audio)
      eqEngine.setPlayingIntent(usePlayerStore.getState().isPlaying)
      eqEngine.resume()
    }
  }, [])

  const getSongMetaPayload = useCallback((song: Song, stream?: string, playing?: boolean) => {
    const origin = typeof window !== 'undefined' ? window.location.origin : ''
    const effectiveArtwork = song.signed_artwork_url || song.artwork_url || '/apple-touch-icon.png'
    const fullArtworkUrl = effectiveArtwork.startsWith('http')
      ? effectiveArtwork
      : `${origin}${effectiveArtwork}`
    const albumTitle =
      typeof song.album === 'object' && (song.album as any)?.title
        ? (song.album as any).title
        : typeof song.album === 'string' && song.album
        ? song.album
        : 'Music-fy Cloud'
    const st = usePlayerStore.getState()
    return {
      songId: song.id,
      title: song.title,
      artist: song.artist || 'Unknown Artist',
      album: albumTitle,
      artworkUrl: fullArtworkUrl,
      streamUrl: stream || '',
      isPlaying: playing ?? st.isPlaying,
      duration: st.duration || song.duration_seconds || 0,
      currentTime: st.currentTime || 0,
    }
  }, [])

  const getAndroidEqualizerPayload = useCallback(() => {
    const eq = useEqualizerStore.getState()
    return {
      isEnabled: eq.isEnabled,
      soundEffect: eq.soundEffect,
      preamp: eq.preamp,
      bands: eq.bands,
      bassBoost: eq.bassBoost,
      clarityBoost: eq.clarityBoost,
      spatialWidth: eq.spatialWidth,
      ambience: eq.ambience,
      isLoudnessHD: eq.isLoudnessHD,
    }
  }, [])

  const loadDirectAudioStream = useCallback(
    async (rawUrl: string, song: Song, autoplay: boolean, skipAndroidExo = false) => {
      let playbackUrl = toApiUrl(rawUrl)
      const isAndroidNative = isNativeApp() && getNativePlatform() === 'android'

      if (isAndroidNative && nativeAlreadyPlayingSongIdRef.current === song.id && nativeAndroidPlayingRef.current) {
        nativeAlreadyPlayingSongIdRef.current = null
        nativeStartedKeyRef.current = `${song.id}:${usePlayerStore.getState().playActionSeq}:${usePlayerStore.getState().seekToZeroSeq}:${playbackUrl}`
        currentLoadedSrcRef.current = playbackUrl
        clearBufferingSoon()
        return
      }
      nativeAlreadyPlayingSongIdRef.current = null

      const youtubeId =
        rawUrl.match(/[?&]id=([a-zA-Z0-9_-]{11})/)?.[1] ||
        extractYouTubeId(song.file_path) ||
        undefined

      // On Android APK, resolve /api/yt-audio?id= directly on-device via YouTube ANDROID client
      // If that videoId has no progressive stream (e.g. YT Music Art Track), seamlessly upgrade via JioSaavn/official audio!
      let resolvedTrackDuration = 0
      if (isAndroidNative && rawUrl.includes('/api/yt-audio')) {
        const vid = rawUrl.match(/[?&]id=([a-zA-Z0-9_-]{11})/)?.[1]
        if (vid) {
          const direct = await resolveAndroidDirectYoutube(vid)
          if (usePlayerStore.getState().currentSong?.id !== song.id) return
          if (direct?.url) {
            playbackUrl = direct.url
            if (direct.durationSeconds && direct.durationSeconds > 1) {
              resolvedTrackDuration = direct.durationSeconds
            }
          } else {
            const recovered = await resolveFullTrackStream(song.title, song.artist)
            if (usePlayerStore.getState().currentSong?.id !== song.id) return
            if (recovered?.streamUrl && recovered.streamUrl.includes('/api/yt-audio')) {
              const newVid = recovered.streamUrl.match(/[?&]id=([a-zA-Z0-9_-]{11})/)?.[1]
              if (newVid && newVid !== vid) {
                const newDirect = await resolveAndroidDirectYoutube(newVid)
                if (usePlayerStore.getState().currentSong?.id !== song.id) return
                if (newDirect?.url) {
                  playbackUrl = newDirect.url
                  resolvedTrackDuration = newDirect.durationSeconds || recovered.durationSeconds || 0
                }
              }
            } else if (recovered?.streamUrl && recovered.streamUrl.startsWith('http')) {
              playbackUrl = recovered.streamUrl
              resolvedTrackDuration = recovered.durationSeconds || 0
              usePlayerStore.getState().updateSongSource(song.id, {
                file_path: playbackUrl,
                duration_seconds: resolvedTrackDuration || song.duration_seconds,
              })
            } else if (recovered?.streamUrl && recovered.streamUrl.startsWith('youtube:') && !recovered.streamUrl.startsWith('youtube:search:')) {
              const fallbackVid = recovered.streamUrl.replace('youtube:', '').trim()
              const fallbackDirect = await resolveAndroidDirectYoutube(fallbackVid)
              if (usePlayerStore.getState().currentSong?.id !== song.id) return
              if (fallbackDirect?.url) {
                playbackUrl = fallbackDirect.url
                resolvedTrackDuration = fallbackDirect.durationSeconds || recovered.durationSeconds || 0
              }
            }
          }
        }
      }

      if (resolvedTrackDuration > 1 && usePlayerStore.getState().currentSong?.id === song.id) {
        setDuration(resolvedTrackDuration)
      }

      if (isAndroidNative && !playbackUrl.startsWith('http')) {
        if (nativeAndroidPlayingRef.current) {
          nativeAndroidPlayingRef.current = false
          nativeStartedKeyRef.current = ''
          stopAndroidNativeAudio()
        }
        clearBufferingSoon()
        toast.error(`Could not load audio for "${song.title}"`, { id: 'stream-unavailable' })
        return
      }

      const url = playbackUrl
      // ALL sound modes (Dolby Atmos 3D, Cinema Bass, Concert Hall, Vocal HD, Clear HD, Custom EQ & Lossless)
      // use ExoPlayer + native hardware NotchAudioEffects in NotchMediaService so background playback works across all modes.
      const canUseAndroidExo =
        !skipAndroidExo &&
        isAndroidNative &&
        url.startsWith('http')

      const meta = getSongMetaPayload(song, url, autoplay)
      syncNativeNotchTrack(meta)

      if (canUseAndroidExo) {
        teardownWebAudio()
        const playKey = `${song.id}:${usePlayerStore.getState().playActionSeq}:${usePlayerStore.getState().seekToZeroSeq}:${url}`
        if (nativeAndroidPlayingRef.current && nativeStartedKeyRef.current === playKey) {
          if (autoplay && usePlayerStore.getState().isPlaying && !userExplicitPauseRef.current) {
            resumeAndroidNativeAudio()
          } else {
            await pauseAndroidNativeAudio()
          }
          clearBufferingSoon()
          return
        }

        syncAndroidNativeEqualizer(getAndroidEqualizerPayload())
        const started = await playAndroidNativeAudio({
          songId: song.id,
          url,
          youtubeId,
          title: meta.title,
          artist: meta.artist,
          album: meta.album,
          artworkUrl: meta.artworkUrl,
          duration: song.duration_seconds || 0,
          volume: isMuted ? 0 : volume,
        })
        if (usePlayerStore.getState().currentSong?.id !== song.id) return
        if (started) {
          nativeAndroidPlayingRef.current = true
          nativeStartedKeyRef.current = playKey
          teardownWebAudio()
          const shouldStillPlay = autoplay && usePlayerStore.getState().isPlaying && !userExplicitPauseRef.current
          if (!shouldStillPlay) {
            await pauseAndroidNativeAudio()
          }
          currentLoadedSrcRef.current = url
          clearBufferingSoon()
          return
        }
      }

      if (nativeAndroidPlayingRef.current) {
        nativeAndroidPlayingRef.current = false
        nativeStartedKeyRef.current = ''
        stopAndroidNativeAudio()
      }

      const activeAudio = getActiveAudio()
      if (!activeAudio) return
      const needsSrcChange = currentLoadedSrcRef.current !== url || (!activeAudio.src && Boolean(url))
      activeAudio.loop = false
      activeAudio.volume = isMuted ? 0 : volume
      activeAudio.muted = isMuted || volume === 0
      if (needsSrcChange) {
        syncEQEngineIfEnabled(activeAudio)
        beginSrcSwap()
        currentLoadedSrcRef.current = url
        activeAudio.src = url
        activeAudio.load()
      }
      if (autoplay) {
        syncEQEngineIfEnabled(activeAudio)
        activeAudio.play().catch((err) => {
          if (err.name !== 'AbortError') {
            console.warn('Audio play notice:', err)
          }
        })
      } else if (!activeAudio.paused) {
        activeAudio.pause()
      }
    },
    [beginSrcSwap, clearBufferingSoon, getActiveAudio, getAndroidEqualizerPayload, getSongMetaPayload, isMuted, syncEQEngineIfEnabled, teardownWebAudio, volume]
  )

  // Auto-open shared song deep links (?share_title=...&share_artist=...)
  useEffect(() => {
    if (typeof window === 'undefined') return
    const params = new URLSearchParams(window.location.search)
    const shareTitle = params.get('share_title')?.trim()
    if (!shareTitle) return

    const shareArtist = params.get('share_artist')?.trim() || 'Artist'
    const shareArt = params.get('share_art')?.trim() || '/apple-touch-icon.png'
    const shareAlbum = params.get('share_album')?.trim() || 'Shared Track'

    const sharedSong = streamingTrackToSong({
      id: `shared_${Date.now()}`,
      title: shareTitle,
      artist: shareArtist,
      album: shareAlbum,
      artworkUrl: shareArt,
      durationSeconds: 210,
      releaseYear: new Date().getFullYear(),
      genre: 'Shared Music',
      source: 'apple',
      streamUrl: `youtube:search:${shareTitle} ${shareArtist}`,
      qualityBadge: 'Lossless',
    })
    playSong(sharedSong, [sharedSong])
    setExpanded(true)
    toast.success(`Playing shared song: ${shareTitle}`, { id: 'shared-song' })

    params.delete('share_title')
    params.delete('share_artist')
    params.delete('share_art')
    params.delete('share_album')
    const nextSearch = params.toString()
    const cleanUrl = `${window.location.pathname}${nextSearch ? `?${nextSearch}` : ''}`
    window.history.replaceState({}, '', cleanUrl)
  }, [playSong, setExpanded])

  // Clear user explicit pause flag whenever playback starts again
  useEffect(() => {
    if (isPlaying) {
      userExplicitPauseRef.current = false
      lockAutoResumeCountRef.current = 0
    }
  }, [isPlaying])

  // Initialize Web Audio EQ immediately on Web/iOS if user toggles an effect ON while music is already playing
  useEffect(() => {
    if (isNativeApp() && getNativePlatform() === 'android') return
    if (isEqEnabled && soundEffect !== 'off' && !preferNativeLock && dspAudioRef.current) {
      eqEngine.init(dspAudioRef.current)
      eqEngine.setPlayingIntent(usePlayerStore.getState().isPlaying)
      eqEngine.resume()
    }
  }, [isEqEnabled, soundEffect, preferNativeLock])

  // Sync live EQ & Sound Mode changes directly to Android ExoPlayer hardware NotchAudioEffects (zero audio interruption!)
  useEffect(() => {
    if (!isNativeApp() || getNativePlatform() !== 'android') return
    syncAndroidNativeEqualizer({
      isEnabled: isEqEnabled,
      soundEffect,
      preamp,
      bands,
      bassBoost,
      clarityBoost,
      spatialWidth,
      ambience,
      isLoudnessHD,
    })
  }, [isEqEnabled, soundEffect, preamp, bands, bassBoost, clarityBoost, spatialWidth, ambience, isLoudnessHD])

  // Seamless handoff between Pure Native Hardware <audio> and Web Audio DSP <audio>
  const prevNativeEngineRef = useRef<boolean>(useNativeEngine)
  useEffect(() => {
    if (prevNativeEngineRef.current === useNativeEngine) return
    prevNativeEngineRef.current = useNativeEngine
    const loadedSrc = currentLoadedSrcRef.current
    if (!loadedSrc || loadedSrc === SILENT_AUDIO_LOOP || loadedSrc === SILENT_AUDIO_1S || isYouTubeTrack) return

    if (isNativeApp() && getNativePlatform() === 'android') {
      return
    }

    const fromEl = useNativeEngine ? dspAudioRef.current : nativeAudioRef.current
    const toEl = useNativeEngine ? nativeAudioRef.current : dspAudioRef.current
    if (!fromEl || !toEl) return

    const wasPlaying = usePlayerStore.getState().isPlaying
    const savedTime = fromEl.currentTime || 0
    beginSrcSwap()
    try {
      if (!fromEl.paused) fromEl.pause()
    } catch {}

    if (!useNativeEngine) {
      syncEQEngineIfEnabled(toEl)
    }
    toEl.loop = false
    toEl.volume = isMuted ? 0 : volume
    toEl.muted = isMuted || volume === 0

    const resolvedTarget = loadedSrc.startsWith('http')
      ? loadedSrc
      : `${window.location.origin}${loadedSrc}`
    if (toEl.src !== loadedSrc && toEl.src !== resolvedTarget) {
      toEl.src = loadedSrc
      toEl.load()
    }

    const seekAndPlay = () => {
      try {
        if (savedTime > 0 && Math.abs((toEl.currentTime || 0) - savedTime) > 0.35) {
          toEl.currentTime = savedTime
        }
      } catch {}
      if (wasPlaying) {
        toEl.play().catch(() => {})
      }
    }

    if (toEl.readyState >= 1) {
      seekAndPlay()
    } else {
      toEl.addEventListener('loadedmetadata', seekAndPlay, { once: true })
      if (wasPlaying) toEl.play().catch(() => {})
    }
  }, [useNativeEngine, isYouTubeTrack, beginSrcSwap, syncEQEngineIfEnabled, isMuted, volume])

  // Unlock mobile browser audio elements on very first interaction (Web & iOS only — Android APK uses native ExoPlayer)
  useEffect(() => {
    if (isNativeApp() && getNativePlatform() === 'android') return
    const unlock = () => {
      const prime = (el: HTMLAudioElement | null, initDsp: boolean) => {
        if (!el) return
        if (initDsp) syncEQEngineIfEnabled(el)
        // Never overwrite/pause an active or just-selected song on first interaction
        if (el.src || currentLoadedSrcRef.current || usePlayerStore.getState().currentSong) return
        el.muted = true
        el.src = SILENT_AUDIO_LOOP
        el.play()
          .then(() => {
            if (!usePlayerStore.getState().currentSong && !currentLoadedSrcRef.current) {
              el.pause()
              el.removeAttribute('src')
              el.load()
            }
            el.muted = isMuted || volume === 0
          })
          .catch(() => {
            if (!usePlayerStore.getState().currentSong && !currentLoadedSrcRef.current) {
              el.removeAttribute('src')
            }
            el.muted = isMuted || volume === 0
          })
      }
      prime(nativeAudioRef.current, false)
      const eq = useEqualizerStore.getState()
      if (eq.isEnabled && eq.soundEffect !== 'off') {
        prime(dspAudioRef.current, true)
      }
      window.removeEventListener('click', unlock)
      window.removeEventListener('touchstart', unlock)
    }
    window.addEventListener('click', unlock, { once: true })
    window.addEventListener('touchstart', unlock, { once: true })
    return () => {
      window.removeEventListener('click', unlock)
      window.removeEventListener('touchstart', unlock)
    }
  }, [syncEQEngineIfEnabled, isMuted, volume])

  // ─── BACKGROUND PLAY, LOCKSCREEN & VISIBILITY KEEP-ALIVE ─────────────────────────
  useEffect(() => {
    const timers: any[] = []
    const clearTimers = () => {
      while (timers.length) clearTimeout(timers.pop())
    }

    const ensureBackgroundAlive = () => {
      if ((isNativeApp() && getNativePlatform() === 'android') || nativeAndroidPlayingRef.current) {
        return
      }
      const { isPlaying: shouldPlay } = usePlayerStore.getState()
      eqEngine.setPlayingIntent(shouldPlay)
      if ('mediaSession' in navigator) {
        navigator.mediaSession.playbackState = shouldPlay ? 'playing' : 'paused'
      }

      if (!shouldPlay) return
      const activeAudio = getActiveAudio()
      syncEQEngineIfEnabled(activeAudio)
      if (
        activeAudio &&
        activeAudio.src &&
        activeAudio.paused &&
        !activeAudio.ended &&
        !userExplicitPauseRef.current
      ) {
        activeAudio.play().catch(() => {})
      }
      if (isYouTubeTrack && document.visibilityState === 'visible' && ytPlayerRef.current?.playVideo) {
        try { ytPlayerRef.current.playVideo() } catch {}
      }
    }

    const handleVisibilityChange = () => {
      clearTimers()
      if (document.visibilityState === 'hidden') {
        lastHiddenAtRef.current = Date.now()
        lockAutoResumeCountRef.current = 0
        // Keep active <audio> (and Web Audio EQ if active) playing without swapping elements while hidden
        ensureBackgroundAlive()
        if (usePlayerStore.getState().isPlaying) {
          timers.push(setTimeout(ensureBackgroundAlive, 160))
          timers.push(setTimeout(ensureBackgroundAlive, 500))
        }
      } else {
        ensureBackgroundAlive()
      }
    }

    document.addEventListener('visibilitychange', handleVisibilityChange)
    window.addEventListener('blur', ensureBackgroundAlive)
    return () => {
      clearTimers()
      document.removeEventListener('visibilitychange', handleVisibilityChange)
      window.removeEventListener('blur', ensureBackgroundAlive)
    }
  }, [isYouTubeTrack, getActiveAudio, syncEQEngineIfEnabled])

  // Sync DSP playing intent without waking CPU on polling timers
  useEffect(() => {
    eqEngine.setPlayingIntent(isPlaying)
  }, [isPlaying])

  // Sync position state with Mobile Lock Screen & Notification Scrubber (Web/iOS only; Android uses NotchMediaService directly)
  const updatePositionState = useCallback(() => {
    if ((isNativeApp() && getNativePlatform() === 'android') || nativeAndroidPlayingRef.current) {
      return
    }
    if (
      currentLoadedSrcRef.current === SILENT_AUDIO_1S ||
      currentLoadedSrcRef.current === SILENT_AUDIO_LOOP
    ) {
      return
    }
    if (!('mediaSession' in navigator) || !('setPositionState' in navigator.mediaSession)) return
    const state = usePlayerStore.getState()
    const activeAudio = getActiveAudio()
    const totalDur = (!isYouTubeTrack && activeAudio?.duration) || state.duration || 0
    const curPos = (!isYouTubeTrack && activeAudio?.currentTime) || state.currentTime || 0
    updateNativePlaybackState(state.isPlaying, curPos, totalDur)
    if (!totalDur || isNaN(totalDur) || totalDur <= 0) return
    try {
      navigator.mediaSession.setPositionState({
        duration: Math.max(0, totalDur),
        playbackRate: 1,
        position: Math.min(Math.max(0, curPos), totalDur),
      })
    } catch {
      // browser safeguard
    }
  }, [isYouTubeTrack, getActiveAudio])

  // Set up Full HTML5 MediaSession API ONCE per song (Web/iOS only; Android native owns Media3 MediaSessionService)
  useEffect(() => {
    if ((isNativeApp() && getNativePlatform() === 'android') || !('mediaSession' in navigator) || !currentSong) return

    const effectiveArtwork =
      currentSong.signed_artwork_url ||
      currentSong.artwork_url ||
      '/apple-touch-icon.png'

    const fullArtworkUrl = effectiveArtwork.startsWith('http')
      ? effectiveArtwork
      : `${window.location.origin}${effectiveArtwork}`

    const albumTitle =
      typeof currentSong.album === 'object' && (currentSong.album as any)?.title
        ? (currentSong.album as any).title
        : typeof currentSong.album === 'string' && currentSong.album
        ? currentSong.album
        : 'Music-fy Cloud'

    try {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: currentSong.title,
        artist: currentSong.artist || 'Unknown Artist',
        album: albumTitle,
        artwork: [
          { src: fullArtworkUrl, sizes: '96x96' },
          { src: fullArtworkUrl, sizes: '128x128' },
          { src: fullArtworkUrl, sizes: '192x192' },
          { src: fullArtworkUrl, sizes: '256x256' },
          { src: fullArtworkUrl, sizes: '384x384' },
          { src: fullArtworkUrl, sizes: '512x512' },
        ],
      })
    } catch (e) {
      console.debug('MediaMetadata error:', e)
    }

    const actionHandlers: [MediaSessionAction, MediaSessionActionHandler][] = [
      [
        'play',
        () => {
          userExplicitPauseRef.current = false
          const activeAudio = getActiveAudio()
          if (isYouTubeTrack && ytPlayerRef.current?.playVideo) {
            try { ytPlayerRef.current.playVideo() } catch {}
            if (activeAudio) activeAudio.play().catch(() => {})
          } else if (activeAudio) {
            syncEQEngineIfEnabled(activeAudio)
            activeAudio.play().catch(console.error)
          }
          usePlayerStore.setState({ isPlaying: true })
        },
      ],
      [
        'pause',
        () => {
          userExplicitPauseRef.current = true
          const activeAudio = getActiveAudio()
          if (isYouTubeTrack && ytPlayerRef.current?.pauseVideo) {
            try { ytPlayerRef.current.pauseVideo() } catch {}
            if (activeAudio) activeAudio.pause()
          } else if (activeAudio) {
            activeAudio.pause()
          }
          usePlayerStore.setState({ isPlaying: false })
        },
      ],
      [
        'previoustrack',
        () => {
          userExplicitPauseRef.current = false
          playPrev()
        },
      ],
      [
        'nexttrack',
        () => {
          userExplicitPauseRef.current = false
          playNext()
        },
      ],
      [
        'seekto',
        (details) => {
          if (details.seekTime != null) {
            const time = details.seekTime
            const activeAudio = getActiveAudio()
            if (isYouTubeTrack && ytPlayerRef.current?.seekTo) {
              ytPlayerRef.current.seekTo(time, true)
            } else if (activeAudio) {
              activeAudio.currentTime = time
            }
            setCurrentTime(time)
            updatePositionState()
          }
        },
      ],
      [
        'seekbackward',
        (details) => {
          const skip = details.seekOffset || 10
          const cur = usePlayerStore.getState().currentTime || 0
          const time = Math.max(0, cur - skip)
          const activeAudio = getActiveAudio()
          if (isYouTubeTrack && ytPlayerRef.current?.seekTo) {
            ytPlayerRef.current.seekTo(time, true)
          } else if (activeAudio) {
            activeAudio.currentTime = time
          }
          setCurrentTime(time)
          updatePositionState()
        },
      ],
      [
        'seekforward',
        (details) => {
          const skip = details.seekOffset || 10
          const state = usePlayerStore.getState()
          const activeAudio = getActiveAudio()
          const maxDur = state.duration || activeAudio?.duration || 100
          const time = Math.min(maxDur, (state.currentTime || 0) + skip)
          if (isYouTubeTrack && ytPlayerRef.current?.seekTo) {
            ytPlayerRef.current.seekTo(time, true)
          } else if (activeAudio) {
            activeAudio.currentTime = time
          }
          setCurrentTime(time)
          updatePositionState()
        },
      ],
      [
        'stop',
        () => {
          userExplicitPauseRef.current = true
          const activeAudio = getActiveAudio()
          if (isYouTubeTrack && ytPlayerRef.current?.stopVideo) {
            try { ytPlayerRef.current.stopVideo() } catch {}
          }
          if (activeAudio) {
            activeAudio.pause()
          }
          usePlayerStore.setState({ isPlaying: false })
        },
      ],
    ]

    actionHandlers.forEach(([action, handler]) => {
      try {
        navigator.mediaSession.setActionHandler(action, handler)
      } catch (err) {}
    })

    return () => {
      actionHandlers.forEach(([action]) => {
        try {
          navigator.mediaSession.setActionHandler(action, null)
        } catch {}
      })
    }
  }, [
    currentSong?.id,
    currentSong?.title,
    currentSong?.artist,
    currentSong?.signed_artwork_url,
    currentSong?.artwork_url,
    currentSong?.album,
    isYouTubeTrack,
    playNext,
    playPrev,
    setCurrentTime,
    updatePositionState,
  ])

  const handleEnded = useCallback(() => {
    clearBufferingSoon()
    const activeAudio = getActiveAudio()
    if (repeatMode === 'one') {
      if (nativeAndroidPlayingRef.current) {
        seekAndroidNativeAudio(0)
        resumeAndroidNativeAudio()
      } else if (isYouTubeTrack && ytPlayerRef.current?.seekTo) {
        ytPlayerRef.current.seekTo(0, true)
        ytPlayerRef.current.playVideo?.()
      } else if (activeAudio) {
        activeAudio.currentTime = 0
        activeAudio.play().catch(console.error)
      }
    } else {
      advanceOnEnd()
    }
    if (currentSong) recordPlay(currentSong.id)
  }, [repeatMode, isYouTubeTrack, advanceOnEnd, recordPlay, currentSong, clearBufferingSoon, getActiveAudio])

  useEffect(() => {
    handleEndedRef.current = handleEnded
  }, [handleEnded])

  // Subscribe to native Android / iOS hardware notch & lockscreen MediaSession actions
  useEffect(() => {
    if (!isNativeApp()) return
    let unsub: (() => void) | null = null
    let cancelled = false

    listenNativeMediaActions((ev) => {
      const store = usePlayerStore.getState()
      const activeAudio = getActiveAudio()
      switch (ev.action) {
        case 'play':
          userExplicitPauseRef.current = false
          eqEngine.setPlayingIntent(true)
          if (!store.isPlaying) {
            if (typeof ev.isPlaying === 'boolean') {
              suppressNextNativePlayPauseRef.current = true
            }
            usePlayerStore.setState({ isPlaying: true })
          }
          if (nativeAndroidPlayingRef.current) {
            if (typeof ev.isPlaying !== 'boolean') resumeAndroidNativeAudio()
          } else if (activeAudio?.src && activeAudio.paused) {
            syncEQEngineIfEnabled(activeAudio)
            activeAudio.play().catch(() => {})
          }
          break
        case 'pause':
          userExplicitPauseRef.current = true
          eqEngine.setPlayingIntent(false)
          if (store.isPlaying) {
            if (typeof ev.isPlaying === 'boolean') {
              suppressNextNativePlayPauseRef.current = true
            }
            usePlayerStore.setState({ isPlaying: false })
          }
          if (nativeAndroidPlayingRef.current) {
            if (typeof ev.isPlaying !== 'boolean') pauseAndroidNativeAudio()
          } else if (activeAudio && !activeAudio.paused) {
            activeAudio.pause()
          }
          break
        case 'next':
          userExplicitPauseRef.current = false
          store.playNext()
          break
        case 'prev':
          userExplicitPauseRef.current = false
          store.playPrev()
          break
        case 'trackChanged':
          userExplicitPauseRef.current = false
          if (ev.songId && store.currentSong?.id !== ev.songId) {
            nativeAlreadyPlayingSongIdRef.current = ev.songId
            store.syncNativeTrackIndex(ev.songId, ev.index)
            setCurrentTime(0)
          }
          break
        case 'openApp':
          if (store.currentSong) store.setExpanded(true)
          break
        case 'ended':
          handleEndedRef.current()
          break
        case 'seekTo':
          if (typeof ev.position === 'number') {
            if (nativeAndroidPlayingRef.current) {
              seekAndroidNativeAudio(ev.position)
            } else if (activeAudio) {
              activeAudio.currentTime = ev.position
            }
            setCurrentTime(ev.position)
          }
          break
        case 'timeUpdate':
          if (
            !isDraggingRef.current &&
            nativeAndroidPlayingRef.current &&
            typeof ev.position === 'number' &&
            (!ev.songId || ev.songId === store.currentSong?.id)
          ) {
            if (typeof ev.duration === 'number' && ev.duration > 1.5) {
              if (Math.abs(ev.duration - (store.duration || 0)) > 0.8) {
                setDuration(ev.duration)
              }
            }
            setCurrentTime(ev.position)
            if (seekRef.current && (ev.duration || store.duration || 1) > 0) {
              const pct = (ev.position / (ev.duration || store.duration || 1)) * 100
              seekRef.current.style.background = `linear-gradient(to right, #fa2d48 ${pct}%, rgba(255, 255, 255, 0.15) ${pct}%)`
            }
          }
          break
        case 'error':
          if (nativeAndroidPlayingRef.current && store.currentSong && currentLoadedSrcRef.current) {
            nativeAndroidPlayingRef.current = false
            loadDirectAudioStream(currentLoadedSrcRef.current, store.currentSong, store.isPlaying, true)
          }
          break
      }
    }).then((fn) => {
      if (cancelled) fn?.()
      else unsub = fn
    })

    return () => {
      cancelled = true
      unsub?.()
    }
  }, [getActiveAudio, loadDirectAudioStream, setCurrentTime, setDuration, syncEQEngineIfEnabled])

  // Sync queue & repeat/shuffle state to native Android service so track auto-next & lockscreen skip work when WebView sleeps in background
  useEffect(() => {
    if (!isNativeApp() || getNativePlatform() !== 'android') return
    if (!queue.length) return
    const timer = setTimeout(() => {
      const origin = typeof window !== 'undefined' ? window.location.origin : ''
      const items: NativeQueueItemPayload[] = queue.slice(0, 200).map((q) => {
        const fp = q.file_path || ''
        let ytId = ''
        if (fp.includes('/api/yt-audio')) {
          ytId = fp.match(/[?&]id=([a-zA-Z0-9_-]{11})/)?.[1] || ''
        } else if (fp.startsWith('youtube:') && !fp.startsWith('youtube:search:')) {
          ytId = extractYouTubeId(fp) || ''
        }

        let resolvedUrl = ''
        if (q.id === currentSong?.id && currentLoadedSrcRef.current?.startsWith('http')) {
          resolvedUrl = currentLoadedSrcRef.current
        } else if (q.id === currentSong?.id && signedUrl?.startsWith('http')) {
          resolvedUrl = signedUrl
        } else if (fp.startsWith('http://') || fp.startsWith('https://')) {
          resolvedUrl = fp.replace(/^http:\/\//i, 'https://')
        } else if (fp.startsWith('/api/')) {
          resolvedUrl = toApiUrl(fp)
        } else if (fp && !fp.startsWith('youtube:')) {
          const cached = queryClient.getQueryData<string>(['song-url', q.id, fp])
          if (cached?.startsWith('http')) resolvedUrl = cached
        }

        const rawArt = q.signed_artwork_url || q.artwork_url || '/apple-touch-icon.png'
        const artUrl = rawArt.startsWith('http') ? rawArt : `${origin}${rawArt}`
        const albumTitle =
          typeof q.album === 'object' && (q.album as any)?.title
            ? (q.album as any).title
            : typeof q.album === 'string' && q.album
            ? q.album
            : 'Music-fy Cloud'

        return {
          songId: q.id,
          url: resolvedUrl,
          youtubeId: ytId || undefined,
          title: q.title,
          artist: q.artist || 'Unknown Artist',
          album: albumTitle,
          artworkUrl: artUrl,
        }
      })

      setAndroidNativeQueue({
        items,
        currentIndex,
        repeatMode,
        isShuffled,
      })
    }, 120)

    return () => clearTimeout(timer)
  }, [queue, currentIndex, repeatMode, isShuffled, currentSong?.id, signedUrl, queryClient])

  // Sync song & play-state to Android DisplayCutout hardware notch overlay + iOS Dynamic Island
  useEffect(() => {
    if (!isNativeApp()) return
    if (!currentSong) {
      clearNativeNotch()
      return
    }
    syncNativeNotchTrack(getSongMetaPayload(currentSong, signedUrl || currentSong.file_path, isPlaying))
  }, [
    currentSong?.id,
    currentSong?.title,
    currentSong?.artist,
    currentSong?.signed_artwork_url,
    currentSong?.artwork_url,
    signedUrl,
    isPlaying,
    getSongMetaPayload,
  ])

  // Fallback if YouTube video restricts third-party embedding (Error 101 / 150)
  const handleYouTubeFallback = useCallback(async (song: Song | null, seqAtStart?: number) => {
    if (!song) return
    const targetId = song.id
    const currentSeq = seqAtStart ?? usePlayerStore.getState().playActionSeq
    try {
      const full = await resolveFullTrackStream(song.title, song.artist)
      // Abort if user already switched to a different song while resolving
      const state = usePlayerStore.getState()
      if (state.currentSong?.id !== targetId || state.playActionSeq !== currentSeq) return

      const activeAudio = getActiveAudio()
      if (full.streamUrl && !full.streamUrl.startsWith('youtube:')) {
        try { ytPlayerRef.current?.stopVideo?.() } catch {}
        pendingVideoIdRef.current = null
        loadDirectAudioStream(full.streamUrl, state.currentSong || song, usePlayerStore.getState().isPlaying)
        usePlayerStore.getState().updateSongSource(targetId, {
          file_path: full.streamUrl,
          codec: full.codec,
          duration_seconds: full.durationSeconds || song.duration_seconds,
          mime_type: 'audio/mpeg',
        })
        toast.success(`Streaming high-fidelity audio for "${song.title}"`, { id: 'fallback-audio' })
      } else if (full.streamUrl && full.streamUrl.startsWith('youtube:') && !full.streamUrl.startsWith('youtube:search:')) {
        const nextYtId = extractYouTubeId(full.streamUrl)
        if (nextYtId && ytPlayerRef.current?.loadVideoById) {
          ytPlayerRef.current.loadVideoById({ videoId: nextYtId, startSeconds: 0 })
          if (usePlayerStore.getState().isPlaying) {
            try { ytPlayerRef.current.playVideo() } catch {}
          }
        }
      }
    } catch {}
  }, [beginSrcSwap, getActiveAudio, getInactiveAudio, syncEQEngineIfEnabled, isMuted, volume])

  // Auto-recovery if HTML5 audio URL encounters an error -> mark bad /api/yt-audio ID & recover via JioSaavn/YouTube
  const handleAudioError = useCallback(async (e: React.SyntheticEvent<HTMLAudioElement, Event>) => {
    const audioEl = e.currentTarget
    if (audioEl !== getActiveAudio()) return
    const song = usePlayerStore.getState().currentSong
    if (!audioEl.src || audioEl.src === window.location.href || !song || audioEl.src.startsWith('data:audio/')) return

    const targetId = song.id
    const seqAtStart = usePlayerStore.getState().playActionSeq
    const isAlreadyYtAudio = audioEl.src.includes('/api/yt-audio')
    const failedYtId = isAlreadyYtAudio ? (audioEl.src.match(/[?&]id=([a-zA-Z0-9_-]{11})/)?.[1] || '') : ''
    if (failedYtId && !failedYtAudioRef.current[failedYtId]) {
      failedYtAudioRef.current[failedYtId] = true
      setFailedYtAudioMap((prev) => ({ ...prev, [failedYtId]: true }))
    }
    console.warn('HTML5 Audio playback error:', audioEl.error?.message, audioEl.src)

    try {
      const resolved = await resolveFullTrackStream(song.title, song.artist)
      const state = usePlayerStore.getState()
      if (state.currentSong?.id !== targetId || state.playActionSeq !== seqAtStart) return

      const sameYtAudioFail = Boolean(isAlreadyYtAudio && failedYtId && resolved.streamUrl.includes(failedYtId))
      if (
        resolved.streamUrl &&
        resolved.streamUrl !== audioEl.src &&
        !resolved.streamUrl.startsWith('youtube:') &&
        !sameYtAudioFail
      ) {
        loadDirectAudioStream(resolved.streamUrl, state.currentSong || song, usePlayerStore.getState().isPlaying)
        usePlayerStore.getState().updateSongSource(targetId, {
          file_path: resolved.streamUrl,
          codec: resolved.codec,
          duration_seconds: resolved.durationSeconds || song.duration_seconds,
          mime_type: resolved.codec === 'm4a' || resolved.streamUrl.includes('.mp4') ? 'audio/mp4' : 'audio/mpeg',
        })
        toast.success(`Loaded audio stream for "${song.title}"`, { id: 'audio-recover' })
        return
      }

      if (resolved.streamUrl && resolved.streamUrl.startsWith('youtube:')) {
        usePlayerStore.getState().updateSongSource(targetId, {
          file_path: resolved.streamUrl,
          codec: 'opus',
          duration_seconds: resolved.durationSeconds || song.duration_seconds,
          mime_type: 'audio/youtube',
        })
        return
      }

      const ytList = await searchYouTubeMusic(`${song.title} ${song.artist}`.trim())
      const stateAfter = usePlayerStore.getState()
      if (stateAfter.currentSong?.id !== targetId || stateAfter.playActionSeq !== seqAtStart) return
      if (ytList[0]?.streamUrl) {
        usePlayerStore.getState().updateSongSource(targetId, {
          file_path: ytList[0].streamUrl,
          codec: 'opus',
          mime_type: 'audio/youtube',
        })
      }
    } catch {}
  }, [beginSrcSwap, getActiveAudio, syncEQEngineIfEnabled, isMuted, volume])

  // 1. Initialize persistent YouTube IFrame API engine once
  useEffect(() => {
    if (typeof window === 'undefined') return

    const initYT = () => {
      if (window.YT && window.YT.Player && !ytPlayerRef.current) {
        const host = document.getElementById('yt-audio-player-host')
        if (!host) return

        try {
          ytPlayerRef.current = new window.YT.Player('yt-audio-player-host', {
            height: '100%',
            width: '100%',
            playerVars: {
              autoplay: 1,
              controls: 1,
              disablekb: 0,
              fs: 1,
              playsinline: 1,
              enablejsapi: 1,
              origin: window.location.origin,
              rel: 0,
            },
            events: {
              onReady: (event: any) => {
                isYtReadyRef.current = true
                setIsYtReady(true)
                event.target.setVolume(isMuted ? 0 : volume * 100)

                if (pendingVideoIdRef.current) {
                  const targetId = pendingVideoIdRef.current
                  pendingVideoIdRef.current = null
                  event.target.loadVideoById({ videoId: targetId, startSeconds: 0 })
                  if (usePlayerStore.getState().isPlaying) {
                    event.target.playVideo()
                  }
                }
              },
              onStateChange: (event: any) => {
                // 1 = PLAYING
                if (event.data === 1) {
                  usePlayerStore.setState({ isPlaying: true })
                  const dur = event.target.getDuration?.() || 0
                  if (dur > 0) setDuration(dur)
                }
                // 0 = ENDED
                else if (event.data === 0) {
                  handleEnded()
                }
              },
              onError: (event: any) => {
                console.warn('YouTube Audio Player error code:', event.data)
                handleYouTubeFallback(usePlayerStore.getState().currentSong)
              },
            },
          })
        } catch (e) {
          console.warn('YouTube Player initialization note:', e)
        }
      }
    }

    if (window.YT && window.YT.Player) {
      initYT()
    } else {
      const prev = window.onYouTubeIframeAPIReady
      window.onYouTubeIframeAPIReady = () => {
        if (typeof prev === 'function') prev()
        initYT()
      }

      if (!document.getElementById('yt-iframe-api')) {
        const tag = document.createElement('script')
        tag.id = 'yt-iframe-api'
        tag.src = 'https://www.youtube.com/iframe_api'
        tag.async = true
        document.body.appendChild(tag)
      }
    }
  }, [handleEnded, volume, isMuted, setDuration, handleYouTubeFallback])

  // 1b. Immediately silence old engine when clearing player or awaiting async Supabase signedUrl
  useEffect(() => {
    clearBufferingSoon()
    const resetEl = (el: HTMLAudioElement | null) => {
      if (!el) return
      try { el.pause() } catch {}
      el.removeAttribute('src')
      el.load()
    }
    if (!currentSong) {
      nativeAndroidPlayingRef.current = false
      stopAndroidNativeAudio()
      clearNativeNotch()
      beginSrcSwap()
      resetEl(nativeAudioRef.current)
      resetEl(dspAudioRef.current)
      currentLoadedSrcRef.current = ''
      pendingVideoIdRef.current = null
      if (ytPlayerRef.current?.stopVideo) {
        try { ytPlayerRef.current.stopVideo() } catch {}
      }
      return
    }

    const nextDur = currentSong.duration_seconds && currentSong.duration_seconds > 0 ? currentSong.duration_seconds : 0
    setCurrentTime(0)
    setDuration(nextDur)
    if (seekRef.current) {
      seekRef.current.style.background = 'linear-gradient(to right, #fa2d48 0%, rgba(255, 255, 255, 0.15) 0%)'
    }
    beginSrcSwap()
    const needsAsyncResolve = !signedUrl || isYouTubeTrack || signedUrl.includes('/api/yt-audio')
    if (needsAsyncResolve && nativeAndroidPlayingRef.current && nativeAlreadyPlayingSongIdRef.current !== currentSong.id) {
      nativeAndroidPlayingRef.current = false
      nativeStartedKeyRef.current = ''
      stopAndroidNativeAudio()
    }
    if (!signedUrl) {
      if (nativeAndroidPlayingRef.current && nativeAlreadyPlayingSongIdRef.current !== currentSong.id) {
        nativeAndroidPlayingRef.current = false
        stopAndroidNativeAudio()
      }
      const isAndroid = isNativeApp() && getNativePlatform() === 'android'
      const activeAudio = getActiveAudio()
      const shouldPlay = usePlayerStore.getState().isPlaying && !userExplicitPauseRef.current
      if (!isAndroid && shouldPlay && activeAudio) {
        // Hold OS audio focus & lockscreen session synchronously on Web/iOS while Supabase/cloud signed URL loads
        currentLoadedSrcRef.current = SILENT_AUDIO_1S
        activeAudio.loop = true
        activeAudio.volume = 0.005
        activeAudio.muted = false
        activeAudio.src = SILENT_AUDIO_1S
        activeAudio.load()
        activeAudio.play().catch(() => {})
      } else {
        teardownWebAudio()
        currentLoadedSrcRef.current = ''
      }
    }
    pendingVideoIdRef.current = null
    if (ytPlayerRef.current?.stopVideo) {
      try { ytPlayerRef.current.stopVideo() } catch {}
    }
  }, [currentSong?.id, playActionSeq, beginSrcSwap, setCurrentTime, setDuration, clearBufferingSoon, getActiveAudio])

  // 1c. Apply immediate seek-to-zero when Previous (>3s) or repeat/replay triggers
  useEffect(() => {
    if (!seekToZeroSeq || !currentSong) return
    clearBufferingSoon()
    const activeAudio = getActiveAudio()
    if (nativeAndroidPlayingRef.current) {
      seekAndroidNativeAudio(0)
      if (usePlayerStore.getState().isPlaying) resumeAndroidNativeAudio()
    } else if (isYouTubeTrack && ytPlayerRef.current?.seekTo) {
      try {
        ytPlayerRef.current.seekTo(0, true)
        if (usePlayerStore.getState().isPlaying) ytPlayerRef.current.playVideo?.()
      } catch {}
    } else if (activeAudio) {
      try {
        activeAudio.currentTime = 0
        if (usePlayerStore.getState().isPlaying && activeAudio.paused && activeAudio.src) {
          syncEQEngineIfEnabled(activeAudio)
          activeAudio.play().catch(() => {})
        }
      } catch {}
    }
  }, [seekToZeroSeq, getActiveAudio, syncEQEngineIfEnabled])

  // 1d. Pre-resolve & pre-warm upcoming 5 tracks (+ queue wrap-around & Supabase signed URLs) for instant lockscreen Auto-Next
  useEffect(() => {
    if (!currentSong) return
    let cancelled = false
    const timer = setTimeout(async () => {
      const state = usePlayerStore.getState()
      const rawCandidates = [
        state.queue[state.currentIndex + 1],
        state.queue[state.currentIndex + 2],
        state.queue[state.currentIndex + 3],
        state.queue[state.currentIndex + 4],
        state.queue[state.currentIndex + 5],
        state.currentIndex >= state.queue.length - 2 ? state.queue[0] : undefined,
      ].filter((s): s is NonNullable<typeof s> => Boolean(s && s.id !== currentSong.id))

      const seenIds = new Set<string>()
      const candidates = rawCandidates.filter((s) => {
        if (seenIds.has(s.id)) return false
        seenIds.add(s.id)
        return true
      })

      for (const upcoming of candidates) {
        if (cancelled) return
        const fp = upcoming.file_path || ''

        // Prefetch signed URL for Supabase Storage tracks (.mp3/.m4a) so lockscreen Auto-Next has 0ms URL gap
        if (
          fp &&
          !fp.startsWith('http://') &&
          !fp.startsWith('https://') &&
          !fp.startsWith('/api/') &&
          !fp.startsWith('youtube:')
        ) {
          queryClient
            .prefetchQuery({
              queryKey: ['song-url', upcoming.id, fp],
              queryFn: () => fetchSignedUrl(fp, 'audio-files', 3600),
              staleTime: 1000 * 60 * 45,
            })
            .catch(() => {})
          continue
        }

        // Pre-warm direct youtube:<id> tracks on /api/yt-audio?warm=1 so full pure audio/mp4 buffer is ready in RAM!
        if ((fp.startsWith('youtube:') && !fp.startsWith('youtube:search:')) || fp.includes('/api/yt-audio')) {
          const exactId = fp.includes('/api/yt-audio')
            ? (fp.match(/[?&]id=([a-zA-Z0-9_-]{11})/)?.[1] || '')
            : fp.replace('youtube:', '').trim()
          if (/^[a-zA-Z0-9_-]{11}$/.test(exactId) && !failedYtAudioRef.current[exactId]) {
            try {
              const warmRes = await fetch(toApiUrl(`/api/yt-audio?id=${exactId}&warm=1`), { signal: AbortSignal.timeout(8000) })
              if (!cancelled && warmRes.ok) {
                const warmData = await warmRes.json()
                if (warmData?.ok && !fp.includes('/api/yt-audio')) {
                  usePlayerStore.getState().updateQueueTrackSource(upcoming.id, {
                    file_path: `/api/yt-audio?id=${exactId}`,
                    codec: 'm4a',
                    duration_seconds: warmData.durationSeconds || upcoming.duration_seconds,
                    mime_type: 'audio/mp4',
                  })
                }
                continue
              }
            } catch {}
          }
        }

        const needsPrefetch =
          !fp ||
          fp.startsWith('youtube:') ||
          fp.includes('audio-ssl.itunes.apple.com') ||
          fp.includes('mzstatic.com') ||
          fp.includes('itunes.apple.com')
        if (!needsPrefetch) continue

        try {
          const exactId =
            fp.startsWith('youtube:') && !fp.startsWith('youtube:search:')
              ? fp.replace('youtube:', '').trim()
              : undefined
          const resolved = await resolveFullTrackStream(upcoming.title, upcoming.artist, exactId)
          if (cancelled) return
          if (resolved.streamUrl && !resolved.streamUrl.startsWith('youtube:')) {
            if (resolved.streamUrl.includes('/api/yt-audio')) {
              const m = resolved.streamUrl.match(/[?&]id=([a-zA-Z0-9_-]{11})/)
              if (m?.[1]) fetch(toApiUrl(`/api/yt-audio?id=${m[1]}&warm=1`)).catch(() => {})
            }
            usePlayerStore.getState().updateQueueTrackSource(upcoming.id, {
              file_path: resolved.streamUrl,
              codec: resolved.codec,
              duration_seconds: resolved.durationSeconds || upcoming.duration_seconds,
              mime_type:
                resolved.codec === 'm4a' || resolved.streamUrl.includes('.mp4') || resolved.streamUrl.includes('yt-audio')
                  ? 'audio/mp4'
                  : 'audio/mpeg',
            })
          }
        } catch {}
      }
    }, 250)

    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [currentSong?.id, queryClient])

  // 2. Set Audio Source (Runs when signedUrl or song changes, NOT on isPlaying toggle)
  useEffect(() => {
    if (!signedUrl || !currentSong) return

    let cancelled = false
    const targetSongId = currentSong.id
    const seqAtStart = usePlayerStore.getState().playActionSeq

    // Auto-heal previously saved 30-second iTunes preview clips
    const is30sPreview =
      signedUrl.includes('audio-ssl.itunes.apple.com') ||
      signedUrl.includes('mzstatic.com') ||
      signedUrl.includes('itunes.apple.com')

    if (is30sPreview) {
      resolveFullTrackStream(currentSong.title, currentSong.artist)
        .then((full) => {
          const state = usePlayerStore.getState()
          if (cancelled || state.currentSong?.id !== targetSongId || state.playActionSeq !== seqAtStart) return
          if (full?.streamUrl && full.streamUrl !== signedUrl && !full.streamUrl.startsWith('youtube:')) {
            if (full.streamUrl.includes('/api/yt-audio')) {
              const m = full.streamUrl.match(/[?&]id=([a-zA-Z0-9_-]{11})/)
              if (m?.[1]) fetch(toApiUrl(`/api/yt-audio?id=${m[1]}&warm=1`)).catch(() => {})
            }
            loadDirectAudioStream(full.streamUrl, currentSong, usePlayerStore.getState().isPlaying)
            usePlayerStore.getState().updateSongSource(targetSongId, {
              file_path: full.streamUrl,
              duration_seconds: full.durationSeconds || currentSong.duration_seconds,
              codec: full.codec,
              mime_type: 'audio/mp4',
            })
            const activeUid = useAuthStore.getState().user?.id
            if (
              activeUid &&
              currentSong.uploaded_by === activeUid &&
              targetSongId &&
              !targetSongId.startsWith('yt_') &&
              !targetSongId.startsWith('saavn_') &&
              !targetSongId.startsWith('apple_') &&
              !targetSongId.startsWith('spotify_')
            ) {
              supabase
                .from('songs')
                .update({
                  file_path: full.streamUrl,
                  duration_seconds: full.durationSeconds || currentSong.duration_seconds,
                  codec: full.codec,
                })
                .eq('id', targetSongId)
                .eq('uploaded_by', activeUid)
                .then(() => {})
            }
          }
        })
        .catch(() => {})
    }

    if (isYouTubeTrack) {
      // Hold OS audio focus + lockscreen session synchronously via SILENT_AUDIO_1S (Web/iOS only; Android uses NotchMediaService).
      if (nativeAndroidPlayingRef.current) {
        nativeAndroidPlayingRef.current = false
        nativeStartedKeyRef.current = ''
        stopAndroidNativeAudio()
      }
      pendingVideoIdRef.current = null
      if (ytPlayerRef.current) {
        try {
          if (typeof ytPlayerRef.current.stopVideo === 'function') ytPlayerRef.current.stopVideo()
          else if (typeof ytPlayerRef.current.pauseVideo === 'function') ytPlayerRef.current.pauseVideo()
        } catch {}
      }
      const isAndroid = isNativeApp() && getNativePlatform() === 'android'
      const audio = getActiveAudio()
      const inactive = getInactiveAudio()
      if (inactive && !inactive.paused) {
        try { inactive.pause() } catch {}
      }
      if (isAndroid) {
        teardownWebAudio()
      } else if (audio && usePlayerStore.getState().isPlaying && !userExplicitPauseRef.current) {
        if (currentLoadedSrcRef.current !== SILENT_AUDIO_1S) {
          beginSrcSwap()
          syncEQEngineIfEnabled(audio)
          currentLoadedSrcRef.current = SILENT_AUDIO_1S
          audio.loop = true
          audio.volume = 0.005
          audio.muted = false
          audio.src = SILENT_AUDIO_1S
          audio.load()
        }
        if (audio.paused) {
          audio.play().catch(() => {})
        }
      }
    } else {
      // Standard audio file or direct 320kbps MP4 / /api/yt-audio M4A stream on the active engine
      pendingVideoIdRef.current = null
      if (ytPlayerRef.current) {
        try {
          if (typeof ytPlayerRef.current.stopVideo === 'function') ytPlayerRef.current.stopVideo()
          else if (typeof ytPlayerRef.current.pauseVideo === 'function') ytPlayerRef.current.pauseVideo()
        } catch {}
      }
      const inactive = getInactiveAudio()
      if (inactive && !inactive.paused) {
        try { inactive.pause() } catch {}
      }
      loadDirectAudioStream(signedUrl, currentSong, usePlayerStore.getState().isPlaying)
    }

    return () => {
      cancelled = true
    }
  }, [signedUrl, currentSong?.id, isYouTubeTrack, ytVideoId, ytSearchQuery, isYtReady, beginSrcSwap, getActiveAudio, getInactiveAudio, syncEQEngineIfEnabled, loadDirectAudioStream])

  // 3. Track YouTube position and sync timeline (only while visible & playing)
  useEffect(() => {
    if (!isYouTubeTrack || !isPlaying) return

    const interval = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return
      if (ytPlayerRef.current && typeof ytPlayerRef.current.getCurrentTime === 'function') {
        try {
          const time = ytPlayerRef.current.getCurrentTime() || 0
          const dur = ytPlayerRef.current.getDuration() || 0
          if (dur > 0 && Math.abs(dur - duration) > 1) {
            setDuration(dur)
          }
          if (!isDragging) {
            setCurrentTime(time)
            if (seekRef.current && dur > 0) {
              const pct = (time / dur) * 100
              seekRef.current.style.background = `linear-gradient(to right, #fa2d48 ${pct}%, rgba(255, 255, 255, 0.15) ${pct}%)`
            }
            const now = Date.now()
            if (now - lastPositionUpdateRef.current > 1000) {
              lastPositionUpdateRef.current = now
              updatePositionState()
            }
          }
        } catch {
          // ignore transient player initialization
        }
      }
    }, 500)

    return () => clearInterval(interval)
  }, [isYouTubeTrack, isPlaying, duration, isDragging, setCurrentTime, setDuration, updatePositionState])

  // 4. Play/pause sync across sources
  useEffect(() => {
    const isAndroid = isNativeApp() && getNativePlatform() === 'android'
    const activeAudio = getActiveAudio()
    const inactiveAudio = getInactiveAudio()
    if (inactiveAudio && !inactiveAudio.paused) {
      try { inactiveAudio.pause() } catch {}
    }

    if (isYouTubeTrack) {
      const resolvingBridgeActive = currentLoadedSrcRef.current === SILENT_AUDIO_1S && !pendingVideoIdRef.current
      if (isPlaying) {
        if (!resolvingBridgeActive && ytPlayerRef.current && typeof ytPlayerRef.current.playVideo === 'function') {
          try { ytPlayerRef.current.playVideo() } catch {}
        }
        if (!isAndroid && activeAudio) {
          if (
            currentLoadedSrcRef.current !== SILENT_AUDIO_LOOP &&
            currentLoadedSrcRef.current !== SILENT_AUDIO_1S
          ) {
            currentLoadedSrcRef.current = SILENT_AUDIO_LOOP
            activeAudio.src = SILENT_AUDIO_LOOP
            activeAudio.loop = true
            activeAudio.volume = 0.001
          }
          if (activeAudio.paused) activeAudio.play().catch(() => {})
        }
      } else {
        if (ytPlayerRef.current && typeof ytPlayerRef.current.pauseVideo === 'function') {
          try { ytPlayerRef.current.pauseVideo() } catch {}
        }
        if (activeAudio && !activeAudio.paused) activeAudio.pause()
        clearBufferingSoon()
      }
    } else if (nativeAndroidPlayingRef.current) {
      if (suppressNextNativePlayPauseRef.current) {
        suppressNextNativePlayPauseRef.current = false
      } else if (isPlaying) {
        resumeAndroidNativeAudio()
      } else {
        clearBufferingSoon()
        pauseAndroidNativeAudio()
      }
    } else {
      if (!activeAudio || !activeAudio.src || currentLoadedSrcRef.current === SILENT_AUDIO_LOOP) return
      if (isPlaying) {
        if (activeAudio.paused) {
          syncEQEngineIfEnabled(activeAudio)
          activeAudio.play().catch((err) => {
            if (err.name !== 'AbortError') {
              console.warn('Play error:', err)
            }
          })
        }
      } else {
        clearBufferingSoon()
        if (!activeAudio.paused) {
          activeAudio.pause()
        }
      }
    }

    if (!isAndroid && 'mediaSession' in navigator) {
      navigator.mediaSession.playbackState = isPlaying ? 'playing' : 'paused'
    }
  }, [isPlaying, isYouTubeTrack, clearBufferingSoon, syncEQEngineIfEnabled, getActiveAudio, getInactiveAudio])

  // 5. Direct synchronous toggle handler (satisfies mobile user gesture check)
  const handleTogglePlay = (e?: React.MouseEvent | any) => {
    if (e && typeof e.stopPropagation === 'function') {
      e.stopPropagation()
    }
    const isAndroid = isNativeApp() && getNativePlatform() === 'android'
    const currentIsPlaying = usePlayerStore.getState().isPlaying
    const activeAudio = getActiveAudio()

    if (currentIsPlaying) {
      // ─── COMPLETE PAUSE PROCESS ───
      userExplicitPauseRef.current = true
      clearBufferingSoon()
      eqEngine.setPlayingIntent(false)
      if (nativeAndroidPlayingRef.current) {
        suppressNextNativePlayPauseRef.current = true
        pauseAndroidNativeAudio()
      }
      usePlayerStore.setState({ isPlaying: false })
      if (!nativeAndroidPlayingRef.current && activeAudio && !activeAudio.paused) {
        try { activeAudio.pause() } catch {}
      }
      if (isYouTubeTrack && ytPlayerRef.current?.pauseVideo) {
        try { ytPlayerRef.current.pauseVideo() } catch {}
      }
      if (!isAndroid && 'mediaSession' in navigator) {
        navigator.mediaSession.playbackState = 'paused'
      }
    } else {
      // ─── COMPLETE PLAY PROCESS ───
      userExplicitPauseRef.current = false
      eqEngine.setPlayingIntent(true)
      if (nativeAndroidPlayingRef.current) {
        suppressNextNativePlayPauseRef.current = true
        resumeAndroidNativeAudio()
      }
      usePlayerStore.setState({ isPlaying: true })
      if (!nativeAndroidPlayingRef.current && isYouTubeTrack && ytPlayerRef.current?.playVideo) {
        try { ytPlayerRef.current.playVideo() } catch {}
      }
      if (!nativeAndroidPlayingRef.current && activeAudio) {
        syncEQEngineIfEnabled(activeAudio)
        if (activeAudio.src && activeAudio.paused) {
          activeAudio.play().catch((err) => {
            if (err.name !== 'AbortError') {
              console.warn('Play error:', err)
            }
          })
        }
      }
      if (!isAndroid && 'mediaSession' in navigator) {
        navigator.mediaSession.playbackState = 'playing'
      }
    }
  }

  // 6. Volume/mute sync
  useEffect(() => {
    const vol = isMuted ? 0 : volume
    if (nativeAndroidPlayingRef.current) {
      setAndroidNativeVolume(vol)
    }
    if (isYouTubeTrack && ytPlayerRef.current) {
      try {
        if (typeof ytPlayerRef.current.setVolume === 'function') {
          ytPlayerRef.current.setVolume(vol * 100)
        }
        if (vol === 0 || isMuted) {
          if (typeof ytPlayerRef.current.mute === 'function') ytPlayerRef.current.mute()
        } else {
          if (typeof ytPlayerRef.current.unMute === 'function') ytPlayerRef.current.unMute()
        }
      } catch {}
    } else {
      const activeAudio = getActiveAudio()
      if (activeAudio) {
        try {
          activeAudio.volume = vol
          activeAudio.muted = isMuted || vol === 0
        } catch {}
      }
    }
  }, [volume, isMuted, isYouTubeTrack, getActiveAudio])

  // 7. Auto-resolve YouTube source → JioSaavn 320kbps MP4/MP3 on song change (strictly guarded against song switches)
  useEffect(() => {
    if (!currentSong || !isYouTubeTrack) return

    let cancelled = false
    const targetSongId = currentSong.id
    const targetTitle = currentSong.title
    const targetArtist = currentSong.artist
    const targetFilePath = currentSong.file_path
    const targetDuration = currentSong.duration_seconds
    const seqAtStart = usePlayerStore.getState().playActionSeq
    const exactYtId =
      targetFilePath?.startsWith('youtube:') && !targetFilePath.startsWith('youtube:search:')
        ? targetFilePath.replace('youtube:', '').trim()
        : undefined

    const resolve = async () => {
      try {
        const full = await resolveFullTrackStream(targetTitle, targetArtist, exactYtId)
        const latestState = usePlayerStore.getState()
        // ABORT if user already switched or re-triggered another song
        if (cancelled || latestState.currentSong?.id !== targetSongId || latestState.playActionSeq !== seqAtStart) {
          return
        }

        if (full.streamUrl && !full.streamUrl.startsWith('youtube:')) {
          // Got a direct 320kbps MP4/M4A stream! Stop any hidden YouTube fallback and play natively via ExoPlayer/<audio>
          pendingVideoIdRef.current = null
          if (ytPlayerRef.current) {
            try {
              if (typeof ytPlayerRef.current.stopVideo === 'function') ytPlayerRef.current.stopVideo()
              else if (typeof ytPlayerRef.current.pauseVideo === 'function') ytPlayerRef.current.pauseVideo()
            } catch {}
          }
          if (full.streamUrl.includes('/api/yt-audio') || full.streamUrl.startsWith('http')) {
            loadDirectAudioStream(full.streamUrl, latestState.currentSong || currentSong, usePlayerStore.getState().isPlaying)
          }
          const resolvedMime =
            full.codec === 'm4a' || full.streamUrl.includes('.mp4') || full.streamUrl.includes('yt-audio')
              ? 'audio/mp4'
              : 'audio/mpeg'
          // Atomically update currentSong + queue entries in store (only if still the active song!)
          usePlayerStore.getState().updateSongSource(targetSongId, {
            file_path: full.streamUrl,
            codec: full.codec,
            duration_seconds: full.durationSeconds || targetDuration,
            mime_type: resolvedMime,
          })
          // Also persist upgrade in Supabase DB if it's a saved song owned by active user
          const activeUid = useAuthStore.getState().user?.id
          if (
            activeUid &&
            currentSong.uploaded_by === activeUid &&
            targetSongId &&
            !targetSongId.startsWith('yt_') &&
            !targetSongId.startsWith('saavn_') &&
            !targetSongId.startsWith('apple_') &&
            !targetSongId.startsWith('spotify_')
          ) {
            supabase
              .from('songs')
              .update({
                file_path: full.streamUrl,
                codec: full.codec,
                duration_seconds: full.durationSeconds || targetDuration,
              })
              .eq('id', targetSongId)
              .eq('uploaded_by', activeUid)
              .then(() => {})
          }
        } else if (full.streamUrl && full.streamUrl.startsWith('youtube:')) {
          const fallbackId = extractYouTubeId(full.streamUrl)
          if (fallbackId && isNativeApp() && getNativePlatform() === 'android') {
            loadDirectAudioStream(`/api/yt-audio?id=${fallbackId}`, latestState.currentSong || currentSong, usePlayerStore.getState().isPlaying)
            return
          }
          if (!fallbackId) {
            clearBufferingSoon()
            toast.error(`Could not find full audio for "${targetTitle}"`, { id: 'yt-resolve-fail' })
            return
          }
          // Emergency off-screen web fallback only if BOTH JioSaavn AND /api/yt-audio failed
          const isAndroid = isNativeApp() && getNativePlatform() === 'android'
          const activeAudio = getActiveAudio()
          if (!isAndroid && activeAudio && currentLoadedSrcRef.current !== SILENT_AUDIO_1S) {
            beginSrcSwap()
            currentLoadedSrcRef.current = SILENT_AUDIO_1S
            activeAudio.src = SILENT_AUDIO_1S
            activeAudio.loop = true
            activeAudio.volume = 0.005
            if (latestState.isPlaying) activeAudio.play().catch(() => {})
          }
          if (isYtReadyRef.current && ytPlayerRef.current?.loadVideoById) {
            pendingVideoIdRef.current = null
            ytPlayerRef.current.loadVideoById({ videoId: fallbackId, startSeconds: 0 })
            if (latestState.isPlaying) {
              try { ytPlayerRef.current.playVideo() } catch {}
            }
          } else {
            pendingVideoIdRef.current = fallbackId
          }
        }
      } catch {}
    }

    resolve()
    return () => {
      cancelled = true
    }
  }, [currentSong?.id, playActionSeq, beginSrcSwap, getActiveAudio, syncEQEngineIfEnabled])

  const handleTimeUpdate = useCallback(
    (e: React.SyntheticEvent<HTMLAudioElement>) => {
      const audioEl = e.currentTarget
      if (audioEl !== getActiveAudio()) return
      if (
        currentLoadedSrcRef.current === SILENT_AUDIO_1S ||
        currentLoadedSrcRef.current === SILENT_AUDIO_LOOP
      ) {
        return
      }
      if (!isDragging && !isYouTubeTrack) {
        if (audioEl.readyState >= 3 && !audioEl.paused) {
          clearBufferingSoon()
        }

        const time = audioEl.currentTime
        const isHidden = typeof document !== 'undefined' && document.hidden
        if (!isHidden) {
          if (seekRef.current) {
            const pct = (time / (audioEl.duration || 1)) * 100
            seekRef.current.style.background = `linear-gradient(to right, #fa2d48 ${pct}%, rgba(255, 255, 255, 0.15) ${pct}%)`
          }
          // Trigger React UI updates only once per displayed second (4x fewer full-tree diffs!)
          const curStoreTime = usePlayerStore.getState().currentTime
          if (Math.floor(time) !== Math.floor(curStoreTime) || Math.abs(time - curStoreTime) > 1.2) {
            setCurrentTime(time)
          }
        }

        const now = Date.now()
        if (now - lastPositionUpdateRef.current > (isHidden ? 5000 : 2000)) {
          lastPositionUpdateRef.current = now
          updatePositionState()
        }
      }
    },
    [isDragging, isYouTubeTrack, setCurrentTime, updatePositionState, clearBufferingSoon, getActiveAudio]
  )

  const handleLoadedMetadata = useCallback(
    (e: React.SyntheticEvent<HTMLAudioElement>) => {
      if (e.currentTarget !== getActiveAudio()) return
      if (
        currentLoadedSrcRef.current === SILENT_AUDIO_1S ||
        currentLoadedSrcRef.current === SILENT_AUDIO_LOOP
      ) {
        return
      }
      if (!isYouTubeTrack) {
        const dur = e.currentTarget.duration
        if (Number.isFinite(dur) && dur > 1.5) {
          setDuration(dur)
          updatePositionState()
        }
      }
    },
    [isYouTubeTrack, setDuration, updatePositionState, getActiveAudio]
  )

  const handleSeekChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const time = parseFloat(e.target.value)
    setCurrentTime(time)
    if (seekRef.current) {
      const pct = (time / (duration || 1)) * 100
      seekRef.current.style.background = `linear-gradient(to right, #fa2d48 ${pct}%, rgba(255, 255, 255, 0.15) ${pct}%)`
    }
  }

  const handleSeekEnd = (e: React.MouseEvent<HTMLInputElement> | React.TouchEvent<HTMLInputElement>) => {
    setScrubDragging(false)
    const target = e.currentTarget as HTMLInputElement
    const time = parseFloat(target.value)
    const activeAudio = getActiveAudio()
    if (nativeAndroidPlayingRef.current) {
      seekAndroidNativeAudio(time)
    } else if (isYouTubeTrack && ytPlayerRef.current?.seekTo) {
      ytPlayerRef.current.seekTo(time, true)
    } else if (activeAudio) {
      activeAudio.currentTime = time
    }
    setCurrentTime(time)
    updatePositionState()
  }

  const handleSeek = (time: number) => {
    const activeAudio = getActiveAudio()
    if (nativeAndroidPlayingRef.current) {
      seekAndroidNativeAudio(time)
    } else if (isYouTubeTrack && ytPlayerRef.current?.seekTo) {
      ytPlayerRef.current.seekTo(time, true)
    } else if (activeAudio) {
      activeAudio.currentTime = time
    }
    setCurrentTime(time)
    updatePositionState()
  }

  const sharedAudioEvents: React.AudioHTMLAttributes<HTMLAudioElement> = {
    onTimeUpdate: handleTimeUpdate,
    onLoadedMetadata: handleLoadedMetadata,
    onEnded: (e) => {
      if (e.currentTarget === getActiveAudio()) handleEnded()
    },
    onError: handleAudioError,
    onPlay: (e) => {
      const el = e.currentTarget
      if (nativeAndroidPlayingRef.current || el !== getActiveAudio()) return
      isSwappingSrcRef.current = false
      if (currentLoadedSrcRef.current === SILENT_AUDIO_LOOP || currentLoadedSrcRef.current === SILENT_AUDIO_1S) return
      if (!usePlayerStore.getState().isPlaying) {
        el.pause()
        return
      }
      clearBufferingSoon()
      syncEQEngineIfEnabled(el)
    },
    onPause: (e) => {
      const el = e.currentTarget
      if (nativeAndroidPlayingRef.current || el !== getActiveAudio()) return
      clearBufferingSoon()
      if (isSwappingSrcRef.current || el.ended) return
      if (currentLoadedSrcRef.current === SILENT_AUDIO_LOOP || currentLoadedSrcRef.current === SILENT_AUDIO_1S) return
      // Shield against mobile OEM lockscreen transient pause events unless user explicitly paused
      if (
        !userExplicitPauseRef.current &&
        usePlayerStore.getState().isPlaying &&
        (document.hidden || Date.now() - lastHiddenAtRef.current < 3000) &&
        lockAutoResumeCountRef.current < 2
      ) {
        lockAutoResumeCountRef.current += 1
        syncEQEngineIfEnabled(el)
        el.play().catch(() => {
          usePlayerStore.setState({ isPlaying: false })
        })
        return
      }
      if (usePlayerStore.getState().isPlaying) {
        usePlayerStore.setState({ isPlaying: false })
      }
    },
    onWaiting: (e) => {
      const el = e.currentTarget
      if (el !== getActiveAudio() || el.paused || !usePlayerStore.getState().isPlaying) return
      if (currentLoadedSrcRef.current === SILENT_AUDIO_LOOP || el.readyState >= 3) return
      clearTimeout(waitTimerRef.current)
      waitTimerRef.current = setTimeout(() => {
        const active = getActiveAudio()
        if (active && active === el && !active.paused && active.readyState < 3 && usePlayerStore.getState().isPlaying) {
          setIsAudioBuffering(true)
        }
      }, 220)
    },
    onLoadedData: (e) => {
      if (e.currentTarget === getActiveAudio()) clearBufferingSoon()
    },
    onCanPlay: (e) => {
      if (e.currentTarget !== getActiveAudio()) return
      isSwappingSrcRef.current = false
      clearBufferingSoon()
    },
    onCanPlayThrough: (e) => {
      if (e.currentTarget !== getActiveAudio()) return
      isSwappingSrcRef.current = false
      clearBufferingSoon()
    },
    onPlaying: (e) => {
      if (e.currentTarget !== getActiveAudio()) return
      isSwappingSrcRef.current = false
      clearBufferingSoon()
    },
    preload: 'auto',
    playsInline: true,
  }

  return (
    <>
      {/* 1. Pure Native OS Hardware Offload <audio> (NEVER touched by createMediaElementSource or CORS - unbreakable on lockscreen!) */}
      <audio ref={nativeAudioRef} {...sharedAudioEvents} />
      {/* 2. Web Audio 48kHz DSP <audio> (active only when Cinema Bass / Dolby Atmos 3D / EQ is turned ON) */}
      <audio ref={dspAudioRef} crossOrigin="anonymous" {...sharedAudioEvents} />

      {/* Hidden fallback engine container (only used off-screen if native audio streams fail) */}
      <div
        id="yt-audio-engine-wrap"
        className="fixed -bottom-[9999px] -right-[9999px] w-1 h-1 opacity-0 pointer-events-none"
      >
        {/* Opaque container for external YouTube iframe DOM - React NEVER diffs or mutates this */}
        <div
          className="w-full h-full"
          dangerouslySetInnerHTML={{
            __html: '<div id="yt-audio-player-host" style="width:100%;height:100%"></div>',
          }}
        />
      </div>

      {/* Queue Drawer */}
      <QueuePanel />

      {/* Full HD Sound Effects & 10-Band Studio EQ Modal */}
      <SoundEffectsModal />

      {/* Spotify / Apple Music 9:16 Story Share Card Modal */}
      <ShareStoryModal />

      {/* Expanded Player overlay */}
      {currentSong && isExpanded && (
        <ExpandedPlayer
          audioRef={audioRef}
          onSeek={handleSeek}
          onSeekStart={() => setScrubDragging(true)}
          onSeekEnd={() => setScrubDragging(false)}
          onTogglePlay={handleTogglePlay}
        />
      )}

      {/* Bottom Mini Player - Apple Music Floating Card on Mobile, Docked Bar on Desktop */}
      {currentSong && (
        <div
          className={`fixed bottom-[calc(90px+env(safe-area-inset-bottom,0px))] sm:bottom-[calc(96px+env(safe-area-inset-bottom,0px))] left-3 right-3 sm:left-4 sm:right-4 max-w-md mx-auto z-[999990] rounded-2xl glass-dark border border-brand-border shadow-[0_12px_36px_var(--shadow-color)] px-3.5 py-2 md:bottom-0 md:z-[80] md:left-60 md:right-0 md:max-w-none md:mx-0 md:rounded-none md:border-t md:border-x-0 md:border-b-0 md:px-4 md:py-2.5 transition-all cursor-pointer overflow-hidden md:overflow-visible ${
            isExpanded ? 'hidden md:block' : ''
          }`}
          onClick={(e) => {
            if ((e.target as HTMLElement).closest('button, input, [role="slider"], .elastic-slider')) return
            setExpanded(true)
          }}
        >
          {/* Mobile Top Scrub / Progress Line */}
          <div className="md:hidden absolute top-0 left-0 right-0 h-[2px] bg-white/10">
            <div
              className="h-full bg-gradient-to-r from-[#fa2d48] to-[#fb5870] transition-all duration-300"
              style={{ width: `${duration > 0 ? (currentTime / duration) * 100 : 0}%` }}
            />
          </div>

          <div className="max-w-7xl mx-auto flex items-center justify-between gap-3 md:gap-4">
            {/* Song Info */}
            <div className="flex items-center gap-3 min-w-0 flex-1 md:flex-initial md:w-72">
              <div className="relative group cursor-pointer flex-shrink-0">
                <AlbumArt
                  src={currentSong.signed_artwork_url || currentSong.artwork_url}
                  alt={currentSong.title}
                  size="sm"
                  className="w-10 h-10 md:w-11 md:h-11 rounded-xl shadow-md border border-white/10"
                />
                <button
                  type="button"
                  onClick={(e) => { e.stopPropagation(); setExpanded(true) }}
                  className="absolute inset-0 bg-black/40 rounded-xl opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity"
                >
                  <ChevronUp size={16} className="text-white" />
                </button>
              </div>

              <div className="min-w-0 flex-1">
                <MarqueeText
                  text={currentSong.title}
                  isPlaying={isPlaying}
                  className="text-sm font-semibold text-brand-text tracking-tight cursor-pointer"
                />
                <p className="text-xs text-brand-muted truncate mt-0.5">{currentSong.artist}</p>
              </div>

              <AudioQualityBadge song={currentSong} className="hidden sm:flex flex-shrink-0" />
            </div>

            {/* Central Playback Controls */}
            <div className="flex flex-col items-center gap-1 flex-1 max-w-xl">
              <div className="flex items-center gap-4">
                <button
                  type="button"
                  onClick={(e) => { e.stopPropagation(); toggleShuffle() }}
                  className={`p-1.5 rounded-full transition-colors hidden md:block ${isShuffled ? 'text-[#fa2d48]' : 'text-brand-muted hover:text-brand-text'}`}
                  title={isShuffled ? 'Shuffle on' : 'Shuffle off'}
                >
                  <Shuffle size={15} />
                </button>

                <button
                  type="button"
                  onClick={(e) => { e.stopPropagation(); playPrev() }}
                  className="p-1.5 text-brand-muted hover:text-brand-text transition-colors"
                  title="Previous song"
                >
                  <SkipBack size={18} />
                </button>

                <button
                  type="button"
                  onClick={handleTogglePlay}
                  className="w-9 h-9 rounded-full bg-[#fa2d48] text-white flex items-center justify-center hover:scale-105 active:scale-95 transition-transform shadow-[0_2px_12px_rgba(250,45,72,0.4)]"
                  title={isPlaying ? 'Pause' : 'Play'}
                >
                  {((isUrlLoading && !isYouTubeTrack) || (isPlaying && isAudioBuffering)) ? (
                    <Loader2 size={17} className="animate-spin" />
                  ) : isPlaying ? (
                    <Pause size={17} className="fill-white" />
                  ) : (
                    <Play size={17} className="fill-white ml-0.5" />
                  )}
                </button>

                <button
                  type="button"
                  onClick={(e) => { e.stopPropagation(); playNext() }}
                  className="p-1.5 text-brand-muted hover:text-brand-text transition-colors"
                  title="Next song"
                >
                  <SkipForward size={18} />
                </button>

                <button
                  type="button"
                  onClick={(e) => { e.stopPropagation(); cycleRepeat() }}
                  className={`p-1.5 rounded-full transition-colors hidden md:block ${repeatMode !== 'off' ? 'text-[#fa2d48]' : 'text-brand-muted hover:text-brand-text'}`}
                  title="Repeat mode"
                >
                  {repeatMode === 'one' ? <Repeat1 size={15} /> : <Repeat size={15} />}
                </button>
              </div>

              {/* Desktop Scrubber */}
              <div className="hidden md:flex items-center gap-2.5 w-full text-[11px] font-mono text-brand-muted">
                <span>{formatDuration(currentTime)}</span>
                <input
                  ref={seekRef}
                  type="range"
                  min={0}
                  max={duration || 100}
                  step={0.1}
                  value={currentTime}
                  onMouseDown={() => setScrubDragging(true)}
                  onTouchStart={() => setScrubDragging(true)}
                  onChange={handleSeekChange}
                  onMouseUp={handleSeekEnd}
                  onTouchEnd={handleSeekEnd}
                  className="flex-1 h-1 rounded-full appearance-none bg-brand-border cursor-pointer accent-[#fa2d48]"
                />
                <span>{formatDuration(duration)}</span>
              </div>
            </div>

            {/* Volume, Share, HD Effects & Queue Controls */}
            <div className="hidden md:flex items-center gap-2 w-64 justify-end">
              <button
                type="button"
                onClick={(e) => { e.stopPropagation(); setShareTargetSong(currentSong) }}
                className="p-1.5 rounded-full text-brand-muted hover:text-[#fa2d48] transition-colors"
                title="Share Story Card"
              >
                <Share2 size={16} />
              </button>

              <button
                type="button"
                onClick={(e) => { e.stopPropagation(); setEQModalOpen(!isEQModalOpen) }}
                className={`p-1.5 rounded-full transition-colors ${isEqEnabled && soundEffect !== 'off' ? 'text-[#fa2d48]' : 'text-brand-muted hover:text-white'}`}
                title="HD Sound Effects & Equalizer"
              >
                <SlidersHorizontal size={17} />
              </button>

              <button
                type="button"
                onClick={(e) => { e.stopPropagation(); setQueueVisible(!isQueueVisible) }}
                className={`p-1.5 rounded-full transition-colors ${isQueueVisible ? 'text-[#fa2d48]' : 'text-brand-muted hover:text-white'}`}
                title="Play Queue"
              >
                <List size={18} />
              </button>

              <button
                type="button"
                onClick={(e) => { e.stopPropagation(); toggleMute() }}
                className="p-1.5 rounded-full text-brand-muted hover:text-brand-text"
                title={isMuted ? 'Unmute' : 'Mute'}
              >
                {isMuted || volume === 0 ? <VolumeX size={18} /> : <Volume2 size={18} />}
              </button>

              <div
                onClick={(e) => e.stopPropagation()}
                onTouchStart={(e) => e.stopPropagation()}
                className="w-32 flex items-center"
              >
                <ElasticSlider
                  value={Math.round((isMuted ? 0 : volume) * 100)}
                  maxValue={100}
                  startingValue={0}
                  onChange={(val) => {
                    if (isMuted && val > 0) toggleMute()
                    setVolume(val / 100)
                  }}
                  formatValue={(val) => `${Math.round(val)}%`}
                  rangeColor="#fa2d48"
                  trackColor="rgba(255, 255, 255, 0.15)"
                  thumbColor="#ffffff"
                  valuePosition="bubble"
                  thickness={4}
                  activeThickness={8}
                  thumb={true}
                  bounce={0.5}
                  leftIcon={null}
                  rightIcon={null}
                  className="w-full"
                  ariaLabel="Volume Slider"
                />
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
