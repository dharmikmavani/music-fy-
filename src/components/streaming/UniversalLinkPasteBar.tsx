import React, { useState } from 'react'
import { Link as LinkIcon, Plus, Loader2, Sparkles, Check, Play, Music, Disc3, Mic2, ShieldCheck } from 'lucide-react'
import { Link, useNavigate } from 'react-router-dom'
import { toast } from 'react-hot-toast'
import { useQueryClient } from '@tanstack/react-query'
import { parseStreamingLink, addSongToMusicCloud, type StreamingTrack } from '@/services/streamingImport'
import { usePlayerStore } from '@/stores/playerStore'

interface UniversalLinkPasteBarProps {
  className?: string
  compact?: boolean
  autoPlay?: boolean
}

export function UniversalLinkPasteBar({ className = '', compact = false, autoPlay = true }: UniversalLinkPasteBarProps) {
  const qc = useQueryClient()
  const navigate = useNavigate()
  const { playSong } = usePlayerStore()

  const [url, setUrl] = useState('')
  const [loading, setLoading] = useState(false)
  const [statusText, setStatusText] = useState('')
  const [recentlyAdded, setRecentlyAdded] = useState<StreamingTrack | null>(null)

  // Detect link provider for live badge illumination
  const lowerUrl = url.toLowerCase()
  const isSpotify = lowerUrl.includes('spotify.com')
  const isYouTube = lowerUrl.includes('youtube.com') || lowerUrl.includes('youtu.be')
  const isApple = lowerUrl.includes('music.apple.com') || lowerUrl.includes('itunes.apple.com')
  const isSaavn = lowerUrl.includes('jiosaavn.com')

  const handleImport = async (e: React.FormEvent) => {
    e.preventDefault()
    const cleanUrl = url.trim()
    if (!cleanUrl) return

    const seqAtStart = usePlayerStore.getState().playActionSeq
    setLoading(true)
    setStatusText('Resolving track & ad-free stream...')

    try {
      // 1. Resolve metadata and clean 320kbps audio stream
      const track = await parseStreamingLink(cleanUrl)
      if (!track) {
        throw new Error('Could not resolve audio from this link. Please check the URL or try another.')
      }

      setStatusText('Saving to your Music-fy cloud...')

      // 2. Insert into user's personal cloud database (0 MB local storage used)
      const savedSong = await addSongToMusicCloud(track)

      setRecentlyAdded(track)
      setUrl('')
      setStatusText('')

      // 3. Invalidate React Query cache so library updates instantly
      qc.invalidateQueries({ queryKey: ['songs'] })
      qc.invalidateQueries({ queryKey: ['albums'] })

      // 4. Auto-play only if user didn't already switch to another song while importing
      if (autoPlay && savedSong && usePlayerStore.getState().playActionSeq === seqAtStart) {
        playSong({
          ...savedSong,
          signed_artwork_url: savedSong.artwork_url || track.artworkUrl,
        })
      }

      toast.success(
        <div className="flex items-center gap-2.5">
          <img src={track.artworkUrl} alt={track.title} className="w-8 h-8 rounded-lg object-cover" />
          <div className="text-left text-xs">
            <p className="font-bold text-white truncate max-w-[180px]">{track.title}</p>
            <p className="text-emerald-400 font-medium">Added & Playing Ad-Free!</p>
          </div>
        </div>,
        { duration: 4000 }
      )
    } catch (err: any) {
      console.error(err)
      toast.error(err.message || 'Failed to add link. Please check your internet or try another link.')
    } finally {
      setLoading(false)
      setStatusText('')
    }
  }

  return (
    <div className={`relative overflow-hidden rounded-3xl glass border border-brand-border/80 p-5 md:p-6 shadow-2xl ${className}`}>
      {/* Ambient background glow */}
      <div className="absolute -right-8 -top-8 w-60 h-60 bg-[#fa2d48]/15 rounded-full blur-3xl pointer-events-none" />
      <div className="absolute -left-8 -bottom-8 w-60 h-60 bg-[#1db954]/10 rounded-full blur-3xl pointer-events-none" />

      <div className="relative z-10 space-y-4">
        {/* 4-Way Quick Discovery & Ingestion Mode Switcher */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 p-1.5 rounded-2xl bg-black/5 dark:bg-white/[0.04] border border-brand-border">
          <Link
            to="/upload?target=songs"
            className="py-2.5 px-3 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5 text-brand-muted hover:text-brand-text hover:bg-black/5 dark:hover:bg-white/5 active:scale-95"
          >
            <Music size={14} className="text-[#fa2d48]" />
            <span>Search Music</span>
          </Link>
          <Link
            to="/upload?target=albums"
            className="py-2.5 px-3 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5 text-brand-muted hover:text-brand-text hover:bg-black/5 dark:hover:bg-white/5 active:scale-95"
          >
            <Disc3 size={14} className="text-[#fa2d48]" />
            <span>Search Album</span>
          </Link>
          <Link
            to="/upload?target=artists"
            className="py-2.5 px-3 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5 text-brand-muted hover:text-brand-text hover:bg-black/5 dark:hover:bg-white/5 active:scale-95"
          >
            <Mic2 size={14} className="text-[#fa2d48]" />
            <span>Search Artist</span>
          </Link>
          <div
            className="py-2.5 px-3 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5 bg-[#fa2d48] text-white shadow-[0_2px_12px_rgba(250,45,72,0.4)]"
          >
            <LinkIcon size={14} />
            <span>Paste Link</span>
          </div>
        </div>

        {/* Top Badges & Title */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-[#fa2d48] animate-ping" />
              <span className="text-[11px] font-black uppercase tracking-wider text-[#fa2d48]">
                1-Click Cloud Ingestion · Zero File Download Needed
              </span>
            </div>
            <h3 className="text-base md:text-lg font-black text-brand-text tracking-tight">
              Paste Any Link (Spotify · YouTube Music · Apple Music)
            </h3>
            <p className="text-xs text-brand-muted">
              Directly adds to your personal cloud and streams inside Music-fy with <strong className="text-emerald-500 font-bold">100% Zero Ads & Lockscreen Safe Audio</strong>.
            </p>
          </div>

          {/* Provider Badges with Live Highlight on Paste */}
          <div className="flex items-center gap-1.5 flex-wrap">
            <span
              className={`text-[11px] font-bold px-2.5 py-1 rounded-xl transition-all border flex items-center gap-1 ${
                isSpotify
                  ? 'bg-[#1db954]/25 text-[#1db954] border-[#1db954] scale-105 shadow-[0_0_12px_rgba(29,185,84,0.4)]'
                  : 'bg-black/5 dark:bg-white/[0.04] text-brand-muted border-brand-border'
              }`}
            >
              <span className={`w-2 h-2 rounded-full ${isSpotify ? 'bg-[#1db954]' : 'bg-brand-muted/40'}`} /> Spotify
            </span>

            <span
              className={`text-[11px] font-bold px-2.5 py-1 rounded-xl transition-all border flex items-center gap-1 ${
                isYouTube
                  ? 'bg-[#ff0000]/25 text-[#ff4444] border-[#ff0000] scale-105 shadow-[0_0_12px_rgba(255,0,0,0.4)]'
                  : 'bg-black/5 dark:bg-white/[0.04] text-brand-muted border-brand-border'
              }`}
            >
              <span className={`w-2 h-2 rounded-full ${isYouTube ? 'bg-[#ff0000]' : 'bg-brand-muted/40'}`} /> YT Music
            </span>

            <span
              className={`text-[11px] font-bold px-2.5 py-1 rounded-xl transition-all border flex items-center gap-1 ${
                isApple
                  ? 'bg-[#fa2d48]/25 text-[#fa2d48] border-[#fa2d48] scale-105 shadow-[0_0_12px_rgba(250,45,72,0.4)]'
                  : 'bg-black/5 dark:bg-white/[0.04] text-brand-muted border-brand-border'
              }`}
            >
              <span className={`w-2 h-2 rounded-full ${isApple ? 'bg-[#fa2d48]' : 'bg-brand-muted/40'}`} /> Apple Music
            </span>

            <span
              className={`text-[11px] font-bold px-2.5 py-1 rounded-xl transition-all border flex items-center gap-1 ${
                isSaavn
                  ? 'bg-teal-500/25 text-teal-500 border-teal-500 scale-105 shadow-[0_0_12px_rgba(20,184,166,0.4)]'
                  : 'bg-black/5 dark:bg-white/[0.04] text-brand-muted border-brand-border'
              }`}
            >
              <span className={`w-2 h-2 rounded-full ${isSaavn ? 'bg-teal-500' : 'bg-brand-muted/40'}`} /> JioSaavn
            </span>
          </div>
        </div>

        {/* Input & Action Form */}
        <form onSubmit={handleImport} className="space-y-2">
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
            <div className="relative flex-1">
              <LinkIcon size={18} className="absolute left-4 top-1/2 -translate-y-1/2 text-[#fa2d48]" />
              <input
                type="url"
                placeholder="Paste song or album link here... (Spotify, YT Music, or Apple Music)"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                className="w-full pl-11 pr-4 py-3.5 rounded-2xl bg-white dark:bg-black/50 border border-brand-border text-sm text-brand-text placeholder:text-brand-muted/60 focus:outline-none focus:border-[#fa2d48] focus:ring-2 focus:ring-[#fa2d48]/25 transition-all font-mono shadow-inner"
              />
            </div>

            <button
              type="submit"
              disabled={!url.trim() || loading}
              className="px-6 py-3.5 rounded-2xl bg-gradient-to-r from-[#fa2d48] to-[#fb5870] hover:brightness-110 active:scale-95 text-white font-bold text-sm shadow-[0_4px_20px_rgba(250,45,72,0.45)] transition-all disabled:opacity-40 flex items-center justify-center gap-2 flex-shrink-0"
            >
              {loading ? (
                <>
                  <Loader2 size={18} className="animate-spin" />
                  <span>{statusText || 'Adding Track...'}</span>
                </>
              ) : (
                <>
                  <Plus size={18} />
                  <span>+ Add & Play Ad-Free</span>
                </>
              )}
            </button>
          </div>
        </form>

        {/* Recently Added Card */}
        {recentlyAdded && (
          <div className="p-3 rounded-2xl bg-emerald-500/10 border border-emerald-500/25 flex items-center justify-between gap-3 animate-in fade-in slide-in-from-top-2">
            <div className="flex items-center gap-3 min-w-0">
              <img
                src={recentlyAdded.artworkUrl}
                alt={recentlyAdded.title}
                className="w-12 h-12 rounded-xl object-cover border border-emerald-500/30 flex-shrink-0 shadow-sm"
              />
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <Check size={13} className="text-emerald-400" />
                  <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-400">
                    Active in Library · Ad-Free Stream
                  </span>
                </div>
                <p className="text-sm font-bold text-white truncate">{recentlyAdded.title}</p>
                <p className="text-xs text-brand-muted truncate">{recentlyAdded.artist}</p>
              </div>
            </div>

            <span className="text-[10px] font-mono font-semibold px-2.5 py-1 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 flex-shrink-0">
              {recentlyAdded.qualityBadge}
            </span>
          </div>
        )}
      </div>
    </div>
  )
}
