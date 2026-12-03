interface AppleMusicAnimatedBackgroundProps {
  artworkUrl?: string | null
  isPlaying: boolean
}

export function AppleMusicAnimatedBackground({
  artworkUrl,
  isPlaying,
}: AppleMusicAnimatedBackgroundProps) {
  const isVideo = artworkUrl ? (/\.(mp4|webm|mov|m4v)(\?.*)?$/i.test(artworkUrl) || artworkUrl.startsWith('data:video/')) : false

  return (
    <div className="absolute inset-0 overflow-hidden pointer-events-none select-none -z-10">
      {/* Base Deep Atmosphere */}
      <div className="absolute inset-0 bg-[#080507]" />

      {/* Low-power static blurred artwork backdrop (avoids continuous 60fps GPU re-blurring battery drain) */}
      {artworkUrl ? (
        <div
          className={`absolute inset-0 overflow-hidden transition-opacity duration-700 ${
            isPlaying ? 'opacity-75' : 'opacity-50'
          }`}
        >
          {isVideo ? (
            <video
              src={artworkUrl}
              autoPlay
              loop
              muted
              playsInline
              className="w-full h-full object-cover scale-125 blur-2xl saturate-150"
            />
          ) : (
            <img
              src={artworkUrl}
              alt=""
              loading="lazy"
              decoding="async"
              className="w-full h-full object-cover scale-125 blur-2xl saturate-150"
            />
          )}
        </div>
      ) : (
        <div
          className={`absolute inset-0 transition-opacity duration-700 bg-gradient-to-br from-[#3a0d18] via-[#170914] to-[#080507] ${
            isPlaying ? 'opacity-90' : 'opacity-65'
          }`}
        />
      )}

      {/* Subtle Contrast Scrim */}
      <div className="absolute inset-0 bg-gradient-to-b from-black/40 via-black/25 to-black/85 pointer-events-none" />
      <div className="absolute inset-0 bg-radial-vignette opacity-45 pointer-events-none" />
    </div>
  )
}
