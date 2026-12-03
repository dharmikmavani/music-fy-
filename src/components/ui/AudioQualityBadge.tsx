import { getQualityLabel } from '@/lib/utils'
import { useEqualizerStore } from '@/stores/equalizerStore'
import type { Song } from '@/types'

interface AudioQualityBadgeProps {
  song: Song
  className?: string
}

export function AudioQualityBadge({ song, className = '' }: AudioQualityBadgeProps) {
  const { isEnabled, soundEffect, setEQModalOpen } = useEqualizerStore()
  const rawLabel = getQualityLabel(song)
  const isDolbyActive = isEnabled && soundEffect === 'dolby_atmos'

  const label = isDolbyActive
    ? 'Dolby Atmos'
    : isEnabled && soundEffect === 'bass_cinema'
    ? 'Cinema Bass'
    : isEnabled && soundEffect === 'concert_hall'
    ? 'Concert Hall'
    : isEnabled && soundEffect === 'vocal_crystal'
    ? 'Vocal HD'
    : rawLabel === 'Hi-Res Lossless'
    ? 'Hi-Res Lossless'
    : rawLabel === 'Lossless' || (isEnabled && soundEffect === 'hd_clear')
    ? 'Lossless'
    : rawLabel

  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation()
        setEQModalOpen(true)
      }}
      title="Tap to open Sound Effects & Equalizer"
      className={`inline-flex items-center gap-1 text-[10px] font-semibold tracking-tight text-brand-muted hover:text-brand-text bg-transparent border-0 transition-colors ${className}`}
    >
      {isDolbyActive ? (
        <svg viewBox="0 0 24 14" fill="currentColor" className="w-3 h-2 opacity-80" aria-hidden="true">
          <path d="M1 1.5h5.2c3.2 0 5.3 2.1 5.3 5.5s-2.1 5.5-5.3 5.5H1v-11zm3.4 2.4v6.2h1.7c1.6 0 2.7-1.1 2.7-3.1s-1.1-3.1-2.7-3.1H4.4zm18.6-2.4v11h-5.2c-3.2 0-5.3-2.1-5.3-5.5s2.1-5.5 5.3-5.5H23zm-3.4 2.4h-1.7c-1.6 0-2.7 1.1-2.7 3.1s1.1 3.1 2.7 3.1h1.7V3.9z" />
        </svg>
      ) : (
        <svg viewBox="0 0 18 12" fill="currentColor" className="w-3 h-2 opacity-80" aria-hidden="true">
          <rect x="1" y="4" width="1.8" height="4" rx="0.9" />
          <rect x="4.5" y="1.5" width="1.8" height="9" rx="0.9" />
          <rect x="8.1" y="3" width="1.8" height="6" rx="0.9" />
          <rect x="11.6" y="1" width="1.8" height="10" rx="0.9" />
          <rect x="15.2" y="4" width="1.8" height="4" rx="0.9" />
        </svg>
      )}
      <span>{label}</span>
    </button>
  )
}

