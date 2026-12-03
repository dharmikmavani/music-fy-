import { registerPlugin, type PluginListenerHandle } from '@capacitor/core'
import { isNativeApp, getNativePlatform } from './apiBase'

export interface NotchTrackPayload {
  songId?: string
  title: string
  artist: string
  album?: string
  artworkUrl?: string
  streamUrl?: string
  isPlaying: boolean
  duration: number
  currentTime: number
}

export interface NotchCapabilities {
  platform: 'android' | 'ios' | 'web'
  isNative: boolean
  hasOverlayPermission: boolean
  overlayEnabled: boolean
  hasCutout: boolean
  supportsLiveActivities: boolean
  liveActivitiesEnabled: boolean
}

export interface NotchMediaActionEvent {
  action: 'play' | 'pause' | 'next' | 'prev' | 'seekTo' | 'ended' | 'timeUpdate' | 'openApp' | 'error'
  position?: number
  duration?: number
  isPlaying?: boolean
  songId?: string
  message?: string
}

interface NotchPlayerPluginInterface {
  syncTrack(options: NotchTrackPayload): Promise<void>
  updatePlaybackState(options: { isPlaying: boolean; currentTime: number; duration: number }): Promise<void>
  clear(): Promise<void>
  getCapabilities(): Promise<NotchCapabilities>
  requestOverlayPermission(): Promise<{ granted: boolean }>
  setOverlayEnabled(options: { enabled: boolean }): Promise<{ enabled: boolean; needsPermission?: boolean }>
  playNativeAudio(options: {
    songId: string
    url: string
    title: string
    artist: string
    album?: string
    artworkUrl?: string
    duration?: number
  }): Promise<{ started: boolean }>
  pauseNativeAudio(): Promise<void>
  resumeNativeAudio(): Promise<void>
  seekNativeAudio(options: { time: number }): Promise<void>
  stopNativeAudio(): Promise<void>
  resolveYoutubeDirect(options: { videoId: string }): Promise<{ ok: boolean; url?: string; durationSeconds?: number }>
  addListener(
    eventName: 'mediaAction',
    listenerFunc: (event: NotchMediaActionEvent) => void
  ): Promise<PluginListenerHandle>
}

const NotchPlayerPlugin = registerPlugin<NotchPlayerPluginInterface>('NotchPlayer')

export async function syncNativeNotchTrack(payload: NotchTrackPayload): Promise<void> {
  if (!isNativeApp()) return
  try {
    await NotchPlayerPlugin.syncTrack(payload)
  } catch {}
}

export async function updateNativePlaybackState(
  isPlaying: boolean,
  currentTime: number,
  duration: number
): Promise<void> {
  if (!isNativeApp()) return
  try {
    await NotchPlayerPlugin.updatePlaybackState({ isPlaying, currentTime, duration })
  } catch {}
}

export async function clearNativeNotch(): Promise<void> {
  if (!isNativeApp()) return
  try {
    await NotchPlayerPlugin.clear()
  } catch {}
}

export async function getNativeNotchCapabilities(): Promise<NotchCapabilities> {
  if (!isNativeApp()) {
    return {
      platform: 'web',
      isNative: false,
      hasOverlayPermission: false,
      overlayEnabled: false,
      hasCutout: false,
      supportsLiveActivities: false,
      liveActivitiesEnabled: false,
    }
  }
  try {
    return await NotchPlayerPlugin.getCapabilities()
  } catch {
    return {
      platform: getNativePlatform(),
      isNative: true,
      hasOverlayPermission: false,
      overlayEnabled: false,
      hasCutout: false,
      supportsLiveActivities: false,
      liveActivitiesEnabled: false,
    }
  }
}

export async function requestNativeOverlayPermission(): Promise<boolean> {
  if (!isNativeApp()) return false
  try {
    const res = await NotchPlayerPlugin.requestOverlayPermission()
    return Boolean(res?.granted)
  } catch {
    return false
  }
}

export async function setNativeOverlayEnabled(enabled: boolean): Promise<{ enabled: boolean; needsPermission?: boolean }> {
  if (!isNativeApp()) return { enabled: false }
  try {
    return await NotchPlayerPlugin.setOverlayEnabled({ enabled })
  } catch {
    return { enabled: false }
  }
}

export async function playAndroidNativeAudio(options: {
  songId: string
  url: string
  title: string
  artist: string
  album?: string
  artworkUrl?: string
  duration?: number
}): Promise<boolean> {
  if (!isNativeApp() || getNativePlatform() !== 'android') return false
  try {
    const res = await NotchPlayerPlugin.playNativeAudio(options)
    return Boolean(res?.started)
  } catch {
    return false
  }
}

export async function pauseAndroidNativeAudio(): Promise<void> {
  if (!isNativeApp() || getNativePlatform() !== 'android') return
  try {
    await NotchPlayerPlugin.pauseNativeAudio()
  } catch {}
}

export async function resumeAndroidNativeAudio(): Promise<void> {
  if (!isNativeApp() || getNativePlatform() !== 'android') return
  try {
    await NotchPlayerPlugin.resumeNativeAudio()
  } catch {}
}

export async function seekAndroidNativeAudio(time: number): Promise<void> {
  if (!isNativeApp() || getNativePlatform() !== 'android') return
  try {
    await NotchPlayerPlugin.seekNativeAudio({ time })
  } catch {}
}

export async function stopAndroidNativeAudio(): Promise<void> {
  if (!isNativeApp() || getNativePlatform() !== 'android') return
  try {
    await NotchPlayerPlugin.stopNativeAudio()
  } catch {}
}

export async function resolveAndroidDirectYoutube(
  videoId: string
): Promise<{ url: string; durationSeconds: number } | null> {
  if (!isNativeApp() || getNativePlatform() !== 'android') return null
  if (!videoId || !/^[a-zA-Z0-9_-]{11}$/.test(videoId)) return null
  try {
    const res = await NotchPlayerPlugin.resolveYoutubeDirect({ videoId })
    if (res?.ok && res.url) {
      return {
        url: res.url,
        durationSeconds: res.durationSeconds || 210,
      }
    }
  } catch {}
  return null
}

export async function listenNativeMediaActions(
  handler: (event: NotchMediaActionEvent) => void
): Promise<(() => void) | null> {
  if (!isNativeApp()) return null
  try {
    const handle = await NotchPlayerPlugin.addListener('mediaAction', handler)
    return () => {
      try {
        handle.remove()
      } catch {}
    }
  } catch {
    return null
  }
}
