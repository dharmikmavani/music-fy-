import { useEffect, useRef } from 'react'

interface AudioVisualizerProps {
  analyser: AnalyserNode | null
  isPlaying: boolean
  barCount?: number
  className?: string
}

export function AudioVisualizer({ analyser, isPlaying, barCount = 32, className = '' }: AudioVisualizerProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const rafRef = useRef<number>(0)

  useEffect(() => {
    if (!analyser || !canvasRef.current) return
    const canvas = canvasRef.current
    const ctx = canvas.getContext('2d')!
    const bufferLength = analyser.frequencyBinCount
    const dataArray = new Uint8Array(bufferLength)

    function draw() {
      rafRef.current = requestAnimationFrame(draw)
      analyser!.getByteFrequencyData(dataArray)
      ctx.clearRect(0, 0, canvas.width, canvas.height)

      const barWidth = canvas.width / barCount
      const step = Math.floor(bufferLength / barCount)

      for (let i = 0; i < barCount; i++) {
        const value = dataArray[i * step] / 255
        const barHeight = isPlaying ? Math.max(2, value * canvas.height) : 2
        const x = i * barWidth
        const gradient = ctx.createLinearGradient(0, canvas.height, 0, canvas.height - barHeight)
        gradient.addColorStop(0, 'rgba(107, 30, 58, 0.8)')
        gradient.addColorStop(1, 'rgba(201, 168, 76, 0.9)')
        ctx.fillStyle = gradient
        ctx.fillRect(x + 1, canvas.height - barHeight, barWidth - 2, barHeight)
      }
    }

    draw()
    return () => cancelAnimationFrame(rafRef.current)
  }, [analyser, isPlaying, barCount])

  return (
    <canvas
      ref={canvasRef}
      width={300}
      height={60}
      className={`w-full ${className}`}
      style={{ imageRendering: 'pixelated' }}
    />
  )
}

// Simple CSS-only visualizer for when no analyser is available
export function SimpleVisualizer({ isPlaying, className = '' }: { isPlaying: boolean; className?: string }) {
  const bars = Array.from({ length: 7 }, (_, i) => i)
  return (
    <div className={`flex items-end gap-0.5 h-5 ${className}`}>
      {bars.map((i) => (
        <div
          key={i}
          className={`w-0.5 bg-brand-gold rounded-full origin-bottom transition-transform ${isPlaying ? 'viz-bar' : 'scale-y-30'}`}
          style={{
            height: '100%',
            animationDelay: `${i * 0.1}s`,
            animationDuration: `${0.8 + (i % 3) * 0.2}s`,
          }}
        />
      ))}
    </div>
  )
}
