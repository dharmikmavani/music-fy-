import React, { useEffect, useRef, useState } from 'react'
import { X, Share2, Download, Link2, Check, Loader2, Sparkles } from 'lucide-react'
import { toast } from 'react-hot-toast'
import { usePlayerStore } from '@/stores/playerStore'
import { useEqualizerStore } from '@/stores/equalizerStore'
import { getQualityLabel } from '@/lib/utils'
import { toApiUrl } from '@/lib/apiBase'
import type { Song } from '@/types'

type CardTheme = 'apple' | 'spotify' | 'obsidian'

function toProxiedImageUrl(rawUrl?: string | null): string | null {
  if (!rawUrl) return null
  if (rawUrl.startsWith('/') || rawUrl.startsWith('data:') || rawUrl.startsWith('blob:')) {
    return rawUrl
  }
  if (/^https?:\/\//i.test(rawUrl)) {
    return toApiUrl(`/api/catalog?action=img_proxy&url=${encodeURIComponent(rawUrl)}`)
  }
  return null
}

function loadCorsImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error('Image load failed'))
    img.src = url
  })
}

async function resolveArtworkImage(artworkUrl?: string | null): Promise<HTMLImageElement | null> {
  const candidates = [
    toProxiedImageUrl(artworkUrl),
    artworkUrl && /^https?:\/\//i.test(artworkUrl) ? artworkUrl : null,
    '/apple-touch-icon.png',
  ].filter(Boolean) as string[]

  for (const src of candidates) {
    try {
      return await loadCorsImage(src)
    } catch {}
  }
  return null
}

function extractPalette(img: HTMLImageElement | null): {
  primary: string
  dark: string
  card: string
  textLight: boolean
} {
  if (!img) {
    return {
      primary: 'rgb(215, 38, 68)',
      dark: 'rgb(28, 12, 20)',
      card: 'rgb(148, 26, 48)',
      textLight: true,
    }
  }
  try {
    const sample = document.createElement('canvas')
    sample.width = 24
    sample.height = 24
    const sctx = sample.getContext('2d')
    if (!sctx) throw new Error('no ctx')
    sctx.drawImage(img, 0, 0, 24, 24)
    const data = sctx.getImageData(0, 0, 24, 24).data
    let rSum = 0
    let gSum = 0
    let bSum = 0
    let count = 0
    for (let i = 0; i < data.length; i += 4) {
      const r = data[i]
      const g = data[i + 1]
      const b = data[i + 2]
      const max = Math.max(r, g, b)
      const min = Math.min(r, g, b)
      // Prefer vibrant mid-tones over pure black/white pixels
      const weight = max > 25 && min < 235 ? 1 + (max - min) / 140 : 0.2
      rSum += r * weight
      gSum += g * weight
      bSum += b * weight
      count += weight
    }
    const rAvg = Math.round(rSum / (count || 1))
    const gAvg = Math.round(gSum / (count || 1))
    const bAvg = Math.round(bSum / (count || 1))

    // Rich card color calibrated so white typography remains legible
    const clampRich = (v: number) => Math.max(24, Math.min(185, Math.round(v * 0.86)))
    const cr = clampRich(rAvg)
    const cg = clampRich(gAvg)
    const cb = clampRich(bAvg)

    return {
      primary: `rgb(${Math.min(255, Math.round(rAvg * 1.05))}, ${Math.min(255, Math.round(gAvg * 1.05))}, ${Math.min(255, Math.round(bAvg * 1.05))})`,
      dark: `rgb(${Math.max(10, Math.round(cr * 0.22))}, ${Math.max(10, Math.round(cg * 0.22))}, ${Math.max(14, Math.round(cb * 0.28))})`,
      card: `rgb(${cr}, ${cg}, ${cb})`,
      textLight: true,
    }
  } catch {
    return {
      primary: 'rgb(215, 38, 68)',
      dark: 'rgb(28, 12, 20)',
      card: 'rgb(148, 26, 48)',
      textLight: true,
    }
  }
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.lineTo(x + w - r, y)
  ctx.quadraticCurveTo(x + w, y, x + w, y + r)
  ctx.lineTo(x + w, y + h - r)
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h)
  ctx.lineTo(x + r, y + h)
  ctx.quadraticCurveTo(x, y + h, x, y + h - r)
  ctx.lineTo(x, y + r)
  ctx.quadraticCurveTo(x, y, x + r, y)
  ctx.closePath()
}

function drawImageCover(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  dx: number,
  dy: number,
  dw: number,
  dh: number
) {
  const ir = img.width / (img.height || 1)
  const dr = dw / (dh || 1)
  let sx = 0
  let sy = 0
  let sw = img.width
  let sh = img.height
  if (ir > dr) {
    sw = img.height * dr
    sx = (img.width - sw) / 2
  } else {
    sh = img.width / dr
    sy = (img.height - sh) / 2
  }
  ctx.drawImage(img, sx, sy, sw, sh, dx, dy, dw, dh)
}

function drawWrappedLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  lineHeight: number,
  maxLines: number
): number {
  const words = (text || '').trim().split(/\s+/)
  const lines: string[] = []
  let line = ''

  for (const word of words) {
    const test = line ? `${line} ${word}` : word
    if (ctx.measureText(test).width > maxWidth && line) {
      lines.push(line)
      line = word
      if (lines.length === maxLines) break
    } else {
      line = test
    }
  }
  if (lines.length < maxLines && line) {
    lines.push(line)
  }

  // Ellipsis if final line exceeds width or words remain truncated
  if (lines.length === maxLines) {
    let last = lines[maxLines - 1]
    const totalRenderedWords = lines.join(' ').split(/\s+/).length
    const needsEllipsis = totalRenderedWords < words.length || ctx.measureText(last).width > maxWidth
    if (needsEllipsis) {
      while (last.length > 1 && ctx.measureText(`${last}...`).width > maxWidth) {
        last = last.slice(0, -1)
      }
      lines[maxLines - 1] = `${last}...`
    }
  }

  lines.forEach((l, i) => {
    ctx.fillText(l, x, y + i * lineHeight)
  })
  return lines.length * lineHeight
}

function drawBrandLogoMark(
  ctx: CanvasRenderingContext2D,
  logoImg: HTMLImageElement | null,
  x: number,
  y: number,
  size: number
) {
  ctx.save()
  ctx.shadowColor = 'rgba(250, 45, 72, 0.45)'
  ctx.shadowBlur = 24
  ctx.shadowOffsetY = 8
  drawRoundedRectPath(ctx, x, y, size, size, size * 0.26)
  if (logoImg) {
    ctx.clip()
    ctx.drawImage(logoImg, x, y, size, size)
  } else {
    const grad = ctx.createLinearGradient(x, y, x + size, y + size)
    grad.addColorStop(0, '#fa2d48')
    grad.addColorStop(1, '#fb5870')
    ctx.fillStyle = grad
    ctx.fill()
    ctx.shadowColor = 'transparent'
    ctx.fillStyle = '#ffffff'
    ctx.font = `900 ${Math.round(size * 0.52)}px Inter, sans-serif`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText('M', x + size / 2, y + size / 2 + 2)
  }
  ctx.restore()
}

function drawQualityBars(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  color: string,
  heights = [10, 22, 16, 26, 12]
) {
  ctx.save()
  ctx.fillStyle = color
  heights.forEach((h, i) => {
    const bx = x + i * 8
    const by = y + (26 - h) / 2
    drawRoundedRectPath(ctx, bx, by, 4.5, h, 2.2)
    ctx.fill()
  })
  ctx.restore()
}

async function renderStoryCard(
  canvas: HTMLCanvasElement,
  song: Song,
  theme: CardTheme,
  audioBadgeLabel: string
) {
  const W = 1080
  const H = 1920
  canvas.width = W
  canvas.height = H
  const ctx = canvas.getContext('2d')
  if (!ctx) return

  const rawArt = song.signed_artwork_url || song.artwork_url || '/apple-touch-icon.png'
  const [artImg, logoImg] = await Promise.all([
    resolveArtworkImage(rawArt),
    resolveArtworkImage('/icon-192.png'),
  ])
  const palette = extractPalette(artImg)

  // 1. STORY CANVAS BACKGROUND
  ctx.clearRect(0, 0, W, H)
  const bgGrad = ctx.createLinearGradient(0, 0, 0, H)
  if (theme === 'apple') {
    bgGrad.addColorStop(0, palette.card)
    bgGrad.addColorStop(0.55, palette.dark)
    bgGrad.addColorStop(1, '#070709')
  } else if (theme === 'spotify') {
    bgGrad.addColorStop(0, palette.primary)
    bgGrad.addColorStop(0.5, palette.card)
    bgGrad.addColorStop(1, '#0a0a0e')
  } else {
    bgGrad.addColorStop(0, '#09090d')
    bgGrad.addColorStop(0.5, palette.dark)
    bgGrad.addColorStop(1, '#050507')
  }
  ctx.fillStyle = bgGrad
  ctx.fillRect(0, 0, W, H)

  // Universal silky ambient blur from artwork (tiny offscreen downsample works smoothly on every iOS & Android browser!)
  if (artImg && (theme === 'apple' || theme === 'obsidian')) {
    const blurCanvas = document.createElement('canvas')
    blurCanvas.width = 24
    blurCanvas.height = 42
    const bctx = blurCanvas.getContext('2d')
    if (bctx) {
      drawImageCover(bctx, artImg, 0, 0, 24, 42)
      ctx.save()
      ctx.globalAlpha = theme === 'apple' ? 0.52 : 0.25
      ctx.imageSmoothingEnabled = true
      ctx.imageSmoothingQuality = 'high'
      ctx.drawImage(blurCanvas, -80, -80, W + 160, H + 160)
      ctx.restore()
    }
    const scrim = ctx.createLinearGradient(0, 0, 0, H)
    scrim.addColorStop(0, 'rgba(0,0,0,0.32)')
    scrim.addColorStop(0.5, 'rgba(0,0,0,0.22)')
    scrim.addColorStop(1, 'rgba(0,0,0,0.72)')
    ctx.fillStyle = scrim
    ctx.fillRect(0, 0, W, H)
  }

  // Subtle top story indicator header
  ctx.save()
  ctx.fillStyle = 'rgba(255,255,255,0.62)'
  ctx.font = '700 24px Inter, -apple-system, BlinkMacSystemFont, sans-serif'
  ctx.textAlign = 'center'
  ctx.fillText('NOW PLAYING', W / 2, 195)
  ctx.restore()

  const albumName =
    typeof song.album === 'object' && (song.album as any)?.title
      ? (song.album as any).title
      : typeof song.album === 'string' && song.album
      ? song.album
      : ''

  if (theme === 'spotify') {
    // ── SPOTIFY SHARE CARD LAYOUT ──
    const cardX = 114
    const cardY = 290
    const cardW = 852
    const cardH = 1165

    ctx.save()
    ctx.shadowColor = 'rgba(0,0,0,0.55)'
    ctx.shadowBlur = 70
    ctx.shadowOffsetY = 30
    drawRoundedRectPath(ctx, cardX, cardY, cardW, cardH, 38)
    const posterGrad = ctx.createLinearGradient(cardX, cardY, cardX, cardY + cardH)
    posterGrad.addColorStop(0, palette.card)
    posterGrad.addColorStop(1, palette.dark)
    ctx.fillStyle = posterGrad
    ctx.fill()
    ctx.restore()

    // Crisp border highlight
    ctx.save()
    drawRoundedRectPath(ctx, cardX, cardY, cardW, cardH, 38)
    ctx.strokeStyle = 'rgba(255,255,255,0.18)'
    ctx.lineWidth = 2.5
    ctx.stroke()
    ctx.restore()

    // Album Cover inside Spotify Card
    const artPad = 52
    const artSize = cardW - artPad * 2
    const artX = cardX + artPad
    const artY = cardY + artPad
    ctx.save()
    ctx.shadowColor = 'rgba(0,0,0,0.45)'
    ctx.shadowBlur = 35
    ctx.shadowOffsetY = 16
    drawRoundedRectPath(ctx, artX, artY, artSize, artSize, 22)
    ctx.clip()
    if (artImg) {
      drawImageCover(ctx, artImg, artX, artY, artSize, artSize)
    } else {
      ctx.fillStyle = '#18181f'
      ctx.fillRect(artX, artY, artSize, artSize)
    }
    ctx.restore()

    // Song Title & Artist
    const textX = artX
    const textW = artSize
    const titleY = artY + artSize + 68
    ctx.save()
    ctx.fillStyle = '#ffffff'
    ctx.font = '800 50px Inter, -apple-system, BlinkMacSystemFont, sans-serif'
    ctx.textAlign = 'left'
    const usedH = drawWrappedLines(ctx, song.title, textX, titleY, textW, 60, 2)

    ctx.fillStyle = 'rgba(255,255,255,0.78)'
    ctx.font = '600 34px Inter, -apple-system, BlinkMacSystemFont, sans-serif'
    drawWrappedLines(ctx, song.artist || 'Unknown Artist', textX, titleY + usedH + 8, textW, 44, 1)
    ctx.restore()

    // Bottom Brand Footer Strip inside Card (Spotify-style Logo + Name + Quality Bars)
    const brandY = cardY + cardH - 108
    drawBrandLogoMark(ctx, logoImg, textX, brandY, 62)
    ctx.save()
    ctx.fillStyle = '#ffffff'
    ctx.font = '800 30px Inter, -apple-system, BlinkMacSystemFont, sans-serif'
    ctx.textAlign = 'left'
    ctx.textBaseline = 'middle'
    ctx.fillText('Music-fy', textX + 78, brandY + 20)
    ctx.fillStyle = 'rgba(255,255,255,0.65)'
    ctx.font = '600 22px Inter, -apple-system, BlinkMacSystemFont, sans-serif'
    ctx.fillText(audioBadgeLabel, textX + 78, brandY + 48)
    ctx.restore()

    drawQualityBars(ctx, cardX + cardW - artPad - 46, brandY + 18, 'rgba(255,255,255,0.75)')
  } else {
    // ── APPLE MUSIC FROSTED GLASS / OBSIDIAN CARD LAYOUT ──
    const cardX = 96
    const cardY = 265
    const cardW = 888
    const cardH = 1230

    ctx.save()
    ctx.shadowColor = 'rgba(0,0,0,0.6)'
    ctx.shadowBlur = 80
    ctx.shadowOffsetY = 36
    drawRoundedRectPath(ctx, cardX, cardY, cardW, cardH, 54)
    ctx.fillStyle = theme === 'apple' ? 'rgba(255,255,255,0.12)' : 'rgba(18,18,24,0.88)'
    ctx.fill()
    ctx.restore()

    ctx.save()
    drawRoundedRectPath(ctx, cardX, cardY, cardW, cardH, 54)
    ctx.strokeStyle = theme === 'apple' ? 'rgba(255,255,255,0.24)' : 'rgba(255,255,255,0.14)'
    ctx.lineWidth = 2.5
    ctx.stroke()
    ctx.restore()

    // Artwork
    const artPad = 56
    const artSize = cardW - artPad * 2
    const artX = cardX + artPad
    const artY = cardY + artPad

    ctx.save()
    ctx.shadowColor = 'rgba(0,0,0,0.55)'
    ctx.shadowBlur = 45
    ctx.shadowOffsetY = 20
    drawRoundedRectPath(ctx, artX, artY, artSize, artSize, 36)
    ctx.clip()
    if (artImg) {
      drawImageCover(ctx, artImg, artX, artY, artSize, artSize)
    } else {
      ctx.fillStyle = '#141418'
      ctx.fillRect(artX, artY, artSize, artSize)
    }
    ctx.restore()

    // Inner subtle ring on artwork
    ctx.save()
    drawRoundedRectPath(ctx, artX, artY, artSize, artSize, 36)
    ctx.strokeStyle = 'rgba(255,255,255,0.18)'
    ctx.lineWidth = 2
    ctx.stroke()
    ctx.restore()

    // Song Title + Artist + Album centered-left Apple Music style
    const textX = artX
    const textW = artSize
    const titleY = artY + artSize + 76
    ctx.save()
    ctx.fillStyle = '#ffffff'
    ctx.font = '800 52px Inter, -apple-system, BlinkMacSystemFont, sans-serif'
    ctx.textAlign = 'left'
    const titleUsedH = drawWrappedLines(ctx, song.title, textX, titleY, textW, 62, 2)

    ctx.fillStyle = 'rgba(255,255,255,0.82)'
    ctx.font = '600 36px Inter, -apple-system, BlinkMacSystemFont, sans-serif'
    const artUsedH = drawWrappedLines(ctx, song.artist || 'Unknown Artist', textX, titleY + titleUsedH + 10, textW, 46, 1)

    if (albumName && albumName.toLowerCase() !== song.title.toLowerCase()) {
      ctx.fillStyle = 'rgba(255,255,255,0.52)'
      ctx.font = '500 26px Inter, -apple-system, BlinkMacSystemFont, sans-serif'
      drawWrappedLines(ctx, albumName, textX, titleY + titleUsedH + artUsedH + 12, textW, 34, 1)
    }
    ctx.restore()

    // Direct-on-card Apple Quality Mark + App Brand Footer inside bottom of card
    const footerY = cardY + cardH - 116
    ctx.save()
    ctx.strokeStyle = 'rgba(255,255,255,0.14)'
    ctx.lineWidth = 2
    ctx.beginPath()
    ctx.moveTo(textX, footerY - 24)
    ctx.lineTo(textX + textW, footerY - 24)
    ctx.stroke()
    ctx.restore()

    drawBrandLogoMark(ctx, logoImg, textX, footerY, 70)
    ctx.save()
    ctx.fillStyle = '#ffffff'
    ctx.font = '800 34px Inter, -apple-system, BlinkMacSystemFont, sans-serif'
    ctx.textAlign = 'left'
    ctx.textBaseline = 'middle'
    ctx.fillText('Music-fy', textX + 90, footerY + 24)
    ctx.fillStyle = 'rgba(255,255,255,0.62)'
    ctx.font = '600 23px Inter, -apple-system, BlinkMacSystemFont, sans-serif'
    ctx.fillText(audioBadgeLabel, textX + 90, footerY + 56)
    ctx.restore()

    drawQualityBars(ctx, textX + textW - 44, footerY + 22, 'rgba(255,255,255,0.7)')
  }

  // Bottom Story Pill Tagline
  ctx.save()
  const pillW = 360
  const pillH = 66
  const pillX = (W - pillW) / 2
  const pillY = 1615
  drawRoundedRectPath(ctx, pillX, pillY, pillW, pillH, 33)
  ctx.fillStyle = 'rgba(255,255,255,0.11)'
  ctx.fill()
  ctx.strokeStyle = 'rgba(255,255,255,0.18)'
  ctx.lineWidth = 2
  ctx.stroke()

  ctx.fillStyle = '#ffffff'
  ctx.font = '700 26px Inter, -apple-system, BlinkMacSystemFont, sans-serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText('Listen on Music-fy', W / 2, pillY + pillH / 2 + 1)
  ctx.restore()
}

export function ShareStoryModal() {
  const { shareTargetSong, setShareTargetSong } = usePlayerStore()
  const { isEnabled, soundEffect } = useEqualizerStore()
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const [theme, setTheme] = useState<CardTheme>('apple')
  const [isRendering, setIsRendering] = useState(false)
  const [isSharing, setIsSharing] = useState(false)
  const [copiedLink, setCopiedLink] = useState(false)

  const song = shareTargetSong
  const rawLabel = song ? getQualityLabel(song) : 'Lossless'
  const audioBadgeLabel =
    isEnabled && soundEffect === 'dolby_atmos'
      ? 'Dolby Atmos'
      : isEnabled && soundEffect === 'bass_cinema'
      ? 'Cinema Bass'
      : isEnabled && soundEffect === 'concert_hall'
      ? 'Concert Hall'
      : isEnabled && soundEffect === 'vocal_crystal'
      ? 'Vocal HD'
      : rawLabel === 'Hi-Res Lossless'
      ? 'Hi-Res Lossless'
      : 'Lossless'

  useEffect(() => {
    if (!song || !canvasRef.current) return
    let cancelled = false
    setIsRendering(true)
    renderStoryCard(canvasRef.current, song, theme, audioBadgeLabel)
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setIsRendering(false)
      })
    return () => {
      cancelled = true
    }
  }, [song?.id, song?.title, song?.artist, song?.artwork_url, song?.signed_artwork_url, theme, audioBadgeLabel])

  if (!song) return null

  const buildShareUrl = () => {
    const url = new URL(window.location.origin)
    url.searchParams.set('share_title', song.title)
    if (song.artist) url.searchParams.set('share_artist', song.artist)
    const art = song.signed_artwork_url || song.artwork_url
    if (art && /^https?:\/\//i.test(art)) url.searchParams.set('share_art', art)
    const alb =
      typeof song.album === 'object' && (song.album as any)?.title
        ? (song.album as any).title
        : typeof song.album === 'string' && song.album
        ? song.album
        : ''
    if (alb) url.searchParams.set('share_album', alb)
    return url.toString()
  }

  const exportStoryPngBlob = (): Promise<Blob | null> => {
    return new Promise((resolve) => {
      const canvas = canvasRef.current
      if (!canvas) return resolve(null)
      try {
        canvas.toBlob((blob) => resolve(blob), 'image/png', 1.0)
      } catch {
        resolve(null)
      }
    })
  }

  const handleDownloadStory = async () => {
    const blob = await exportStoryPngBlob()
    if (!blob) {
      toast.error('Story card image export failed')
      return
    }
    const slug = (song.title || 'track').toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 36)
    const objUrl = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = objUrl
    a.download = `${slug}-musicfy-story.png`
    document.body.appendChild(a)
    a.click()
    a.remove()
    setTimeout(() => URL.revokeObjectURL(objUrl), 2500)
    toast.success('Story card saved! Post directly to Instagram / WhatsApp Story.')
  }

  const handleNativeShare = async () => {
    if (isSharing) return
    setIsSharing(true)
    const shareUrl = buildShareUrl()
    const shareTitle = `${song.title} — ${song.artist}`
    const shareText = `${song.title} by ${song.artist} · Music-fy\n${shareUrl}`

    try {
      const blob = await exportStoryPngBlob()
      if (blob && typeof File !== 'undefined') {
        const slug = (song.title || 'track').toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 36)
        const file = new File([blob], `${slug}-musicfy-story.png`, { type: 'image/png' })
        if (navigator.canShare && navigator.canShare({ files: [file] })) {
          await navigator.share({
            files: [file],
            title: shareTitle,
            text: shareText,
          })
          return
        }
      }

      if (navigator.share) {
        await navigator.share({
          title: shareTitle,
          text: `${song.title} by ${song.artist} on Music-fy`,
          url: shareUrl,
        })
        return
      }

      // Desktop fallback: download Story PNG + copy link
      await handleDownloadStory()
      await navigator.clipboard?.writeText(shareUrl).catch(() => {})
    } catch (err: any) {
      if (err?.name !== 'AbortError') {
        await handleDownloadStory()
      }
    } finally {
      setIsSharing(false)
    }
  }

  const handleCopyLink = async () => {
    const shareUrl = buildShareUrl()
    try {
      await navigator.clipboard.writeText(shareUrl)
      setCopiedLink(true)
      toast.success('Song link copied!')
      setTimeout(() => setCopiedLink(false), 2000)
    } catch {
      toast.error('Could not copy link')
    }
  }

  return (
    <div
      data-scrim="true"
      className="fixed inset-0 z-[99999999] flex items-end sm:items-center justify-center bg-black/80 backdrop-blur-2xl animate-in fade-in duration-200 p-0 sm:p-4"
      onClick={() => setShareTargetSong(null)}
    >
      <div
        className="w-full max-w-md max-h-[92vh] overflow-y-auto rounded-t-[32px] sm:rounded-[32px] bg-[#0c0c10]/95 border border-white/15 shadow-[0_24px_80px_rgba(0,0,0,0.9)] p-5 space-y-4 text-white scrollbar-none"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-2xl bg-gradient-to-tr from-[#fa2d48] to-[#fb5870] flex items-center justify-center shadow-lg">
              <Sparkles size={18} className="text-white" />
            </div>
            <div>
              <h3 className="text-base font-black tracking-tight">Share Story Card</h3>
              <p className="text-[11px] text-white/60">Instagram Story · WhatsApp Status · Snapchat</p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setShareTargetSong(null)}
            className="w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-white/80 hover:text-white transition-all"
            title="Close"
          >
            <X size={18} />
          </button>
        </div>

        {/* Live 9:16 Story Card Canvas Preview */}
        <div className="relative mx-auto w-full max-w-[260px] aspect-[9/16] rounded-3xl overflow-hidden border border-white/15 shadow-2xl bg-black">
          <canvas
            ref={canvasRef}
            className="w-full h-full object-contain block"
          />
          {isRendering && (
            <div className="absolute inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center">
              <Loader2 size={24} className="animate-spin text-white" />
            </div>
          )}
        </div>

        {/* Style Selector Pills */}
        <div className="flex items-center justify-center gap-2">
          {(
            [
              { id: 'apple', label: 'Apple Glass' },
              { id: 'spotify', label: 'Spotify Color' },
              { id: 'obsidian', label: 'Obsidian' },
            ] as const
          ).map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setTheme(opt.id)}
              className={`px-3.5 py-1.5 rounded-full text-xs font-bold border transition-all active:scale-95 ${
                theme === opt.id
                  ? 'bg-[#fa2d48] text-white border-[#fa2d48] shadow-[0_2px_12px_rgba(250,45,72,0.4)]'
                  : 'bg-white/5 text-white/70 border-white/10 hover:bg-white/10 hover:text-white'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        {/* Share / Save / Copy Actions */}
        <div className="space-y-2.5 pt-1">
          <button
            type="button"
            onClick={handleNativeShare}
            disabled={isSharing || isRendering}
            className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-[#fa2d48] to-[#fb5870] text-white font-black text-sm flex items-center justify-center gap-2 shadow-[0_6px_24px_rgba(250,45,72,0.45)] hover:brightness-110 active:scale-[0.98] transition-all disabled:opacity-60"
          >
            {isSharing ? <Loader2 size={18} className="animate-spin" /> : <Share2 size={18} />}
            <span>Share to Story / Any App</span>
          </button>

          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={handleDownloadStory}
              disabled={isRendering}
              className="py-2.5 px-3 rounded-2xl bg-white/10 hover:bg-white/15 border border-white/10 text-xs font-bold flex items-center justify-center gap-1.5 transition-all active:scale-95"
            >
              <Download size={15} />
              <span>Save Story PNG</span>
            </button>

            <button
              type="button"
              onClick={handleCopyLink}
              className="py-2.5 px-3 rounded-2xl bg-white/10 hover:bg-white/15 border border-white/10 text-xs font-bold flex items-center justify-center gap-1.5 transition-all active:scale-95"
            >
              {copiedLink ? <Check size={15} className="text-emerald-400" /> : <Link2 size={15} />}
              <span>{copiedLink ? 'Copied!' : 'Copy Song Link'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
