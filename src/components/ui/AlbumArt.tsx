import { useEffect, useState } from 'react'
import { Music } from 'lucide-react'

interface AlbumArtProps {
  src?: string | null
  alt?: string
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl' | 'full'
  className?: string
  isSpinning?: boolean
}

const sizes = {
  xs: 'w-8 h-8',
  sm: 'w-12 h-12',
  md: 'w-16 h-16',
  lg: 'w-32 h-32',
  xl: 'w-48 h-48',
  full: 'w-full aspect-square',
}

export function AlbumArt({ src, alt = 'Album art', size = 'md', className = '', isSpinning = false }: AlbumArtProps) {
  const [error, setError] = useState(false)

  useEffect(() => {
    setError(false)
  }, [src])

  const isVideo = src ? (/\.(mp4|webm|mov|m4v)(\?.*)?$/i.test(src) || src.startsWith('data:video/')) : false

  if (!src || error) {
    return (
      <div className={`${sizes[size]} ${className} bg-brand-card rounded-lg flex items-center justify-center border border-brand-border flex-shrink-0`}>
        <Music size={size === 'xs' ? 12 : size === 'sm' ? 16 : size === 'md' ? 24 : 48} className="text-brand-muted" />
      </div>
    )
  }

  return (
    <div className={`${sizes[size]} ${className} rounded-lg overflow-hidden flex-shrink-0 relative ${isSpinning ? 'animate-spin-slow' : ''}`}>
      {isVideo ? (
        <video
          src={src}
          autoPlay
          loop
          muted
          playsInline
          className="w-full h-full object-cover"
          onError={() => setError(true)}
        />
      ) : (
        <img
          src={src}
          alt={alt}
          className="w-full h-full object-cover"
          onError={() => setError(true)}
        />
      )}
    </div>
  )
}
