import { Capacitor } from '@capacitor/core'

const STORAGE_KEY = 'musicfy_api_base'

export function isNativeApp(): boolean {
  try {
    return Capacitor.isNativePlatform()
  } catch {
    return false
  }
}

export function getNativePlatform(): 'android' | 'ios' | 'web' {
  try {
    const p = Capacitor.getPlatform()
    if (p === 'android' || p === 'ios') return p
  } catch {}
  return 'web'
}

export function getApiBaseUrl(): string {
  if (!isNativeApp()) return ''
  try {
    const custom = localStorage.getItem(STORAGE_KEY)?.trim()
    if (custom && /^https?:\/\//i.test(custom)) {
      return custom.replace(/\/+$/, '')
    }
  } catch {}
  const envBase = (import.meta.env.VITE_API_BASE_URL || '').trim()
  return envBase ? envBase.replace(/\/+$/, '') : ''
}

export function setCustomApiBaseUrl(url: string): void {
  try {
    const clean = url.trim().replace(/\/+$/, '')
    if (clean) {
      localStorage.setItem(STORAGE_KEY, clean)
    } else {
      localStorage.removeItem(STORAGE_KEY)
    }
  } catch {}
}

/**
 * Resolves relative `/api/...` paths so they work seamlessly both on Web/Netlify
 * and inside Capacitor Android/iOS native builds (using VITE_API_BASE_URL or Settings override).
 */
export function toApiUrl(pathOrUrl: string): string {
  if (!pathOrUrl) return pathOrUrl
  if (/^https?:\/\//i.test(pathOrUrl) || pathOrUrl.startsWith('data:') || pathOrUrl.startsWith('blob:')) {
    return pathOrUrl
  }
  if (pathOrUrl.startsWith('/api/')) {
    const base = getApiBaseUrl()
    return base ? `${base}${pathOrUrl}` : pathOrUrl
  }
  return pathOrUrl
}
