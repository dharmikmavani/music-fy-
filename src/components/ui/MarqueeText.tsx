import { useEffect, useRef, useState } from 'react'

interface MarqueeTextProps {
  text: string
  className?: string
  speed?: number // seconds for full scroll
  animateOnlyOnOverflow?: boolean
  isPlaying?: boolean
}

export function MarqueeText({
  text,
  className = '',
  speed,
  animateOnlyOnOverflow = true,
  isPlaying = true,
}: MarqueeTextProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const textRef = useRef<HTMLSpanElement>(null)
  const [isOverflowing, setIsOverflowing] = useState(false)
  const [isDocHidden, setIsDocHidden] = useState(() =>
    typeof document !== 'undefined' ? document.hidden : false
  )

  useEffect(() => {
    const onVis = () => setIsDocHidden(document.hidden)
    document.addEventListener('visibilitychange', onVis)
    return () => document.removeEventListener('visibilitychange', onVis)
  }, [])

  useEffect(() => {
    const checkOverflow = () => {
      if (containerRef.current && textRef.current) {
        // Measure whether unconstrained text width exceeds container width
        const overflows = textRef.current.scrollWidth > containerRef.current.clientWidth + 4
        setIsOverflowing(overflows)
      }
    }

    // Check immediately and on small delay to allow CSS transitions/layouts to settle
    checkOverflow()
    const t1 = setTimeout(checkOverflow, 50)
    const t2 = setTimeout(checkOverflow, 250)

    let observer: ResizeObserver | null = null
    if (typeof ResizeObserver !== 'undefined' && containerRef.current) {
      observer = new ResizeObserver(() => checkOverflow())
      observer.observe(containerRef.current)
    }

    window.addEventListener('resize', checkOverflow)

    return () => {
      clearTimeout(t1)
      clearTimeout(t2)
      if (observer) observer.disconnect()
      window.removeEventListener('resize', checkOverflow)
    }
  }, [text])

  const shouldAnimate = !animateOnlyOnOverflow || isOverflowing
  const duration = speed || Math.max(9, text.length * 0.35)

  return (
    <div
      ref={containerRef}
      className={`relative overflow-hidden w-full ${shouldAnimate ? 'marquee-mask' : ''}`}
    >
      <div
        className={`inline-flex whitespace-nowrap ${
          shouldAnimate ? 'animate-marquee-scroll' : 'truncate max-w-full'
        }`}
        style={
          shouldAnimate
            ? {
                animationDuration: `${duration}s`,
                animationPlayState: isPlaying && !isDocHidden ? 'running' : 'paused',
              }
            : undefined
        }
      >
        <span ref={textRef} className={`${className} ${shouldAnimate ? 'pr-12' : ''} inline-block`}>
          {text}
        </span>
        {shouldAnimate && (
          <span className={`${className} pr-12 inline-block aria-hidden`}>
            {text}
          </span>
        )}
      </div>
    </div>
  )
}

