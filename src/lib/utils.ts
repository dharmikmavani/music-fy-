import { type ClassValue, clsx } from 'clsx'

export function cn(...inputs: ClassValue[]) {
  return inputs.filter(Boolean).join(' ')
}

export function formatDuration(seconds: number | null | undefined): string {
  if (!seconds) return '0:00'
  const h = Math.floor(seconds / 3600)
  const m = Math.floor((seconds % 3600) / 60)
  const s = Math.floor(seconds % 60)
  if (h > 0) return `${h}:${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`
  return `${m}:${s.toString().padStart(2, '0')}`
}

export function formatFileSize(bytes: number | null | undefined): string {
  if (!bytes) return 'Unknown'
  const units = ['B', 'KB', 'MB', 'GB']
  let size = bytes
  let unitIndex = 0
  while (size >= 1024 && unitIndex < units.length - 1) {
    size /= 1024
    unitIndex++
  }
  return `${size.toFixed(1)} ${units[unitIndex]}`
}

export function getQualityLabel(song: { codec?: string | null; bit_depth?: number | null; sample_rate_hz?: number | null; quality_tier?: string | null }): string {
  const { codec, bit_depth, sample_rate_hz, quality_tier } = song
  if (quality_tier === 'hi_res') return 'Hi-Res Lossless'
  if (quality_tier === 'lossless') return 'Lossless'
  if (quality_tier === 'high') return 'High Quality'
  if (codec === 'flac' || codec === 'wav' || codec === 'alac') {
    if (bit_depth && sample_rate_hz) {
      if (bit_depth >= 24 && sample_rate_hz >= 96000) return 'Hi-Res Lossless'
      return 'Lossless'
    }
    return 'Lossless'
  }
  if (codec === 'aac' || codec === 'mp3' || codec === 'mp4' || codec === 'm4a' || codec === 'opus' || codec === 'webm') return 'High Quality'
  return 'Standard'
}

export function getQualityColor(tier: string): string {
  switch (tier) {
    case 'hi_res': return 'text-purple-400'
    case 'lossless': return 'text-blue-400'
    case 'high': return 'text-brand-gold'
    default: return 'text-brand-muted'
  }
}

export function getSampleRateLabel(hz: number | null | undefined): string {
  if (!hz) return ''
  if (hz >= 192000) return '192 kHz'
  if (hz >= 96000) return '96 kHz'
  if (hz >= 88200) return '88.2 kHz'
  if (hz >= 48000) return '48 kHz'
  if (hz >= 44100) return '44.1 kHz'
  return `${hz / 1000} kHz`
}

export function debounce<T extends (...args: unknown[]) => void>(fn: T, ms: number): T {
  let timer: ReturnType<typeof setTimeout>
  return ((...args: unknown[]) => {
    clearTimeout(timer)
    timer = setTimeout(() => fn(...args), ms)
  }) as T
}

export function shuffleArray<T>(array: T[]): T[] {
  const arr = [...array]
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]]
  }
  return arr
}
