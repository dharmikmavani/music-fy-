import { useParams, useNavigate } from 'react-router-dom'
import { ArrowLeft, Play, Shuffle, Clock, Music, Calendar, Tag } from 'lucide-react'
import { useAlbumDetail } from '@/hooks/useSongs'
import { useShallow } from 'zustand/react/shallow'
import { usePlayerStore } from '@/stores/playerStore'
import { SongRow } from '@/components/library/SongRow'
import { AlbumArt } from '@/components/ui/AlbumArt'
import { Button } from '@/components/ui/Button'
import { formatDuration } from '@/lib/utils'
import { SongRowSkeleton } from '@/components/ui/LoadingSkeleton'
import type { Song } from '@/types'

export function AlbumDetailPage() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const { data: album, isLoading } = useAlbumDetail(id)
  const { playQueue, toggleShuffle } = usePlayerStore(
    useShallow((s) => ({ playQueue: s.playQueue, toggleShuffle: s.toggleShuffle }))
  )

  if (isLoading) {
    return (
      <div className="space-y-4 pb-32">
        <div className="h-64 bg-brand-card/40 rounded-3xl animate-pulse" />
        {Array.from({ length: 6 }).map((_, i) => <SongRowSkeleton key={i} />)}
      </div>
    )
  }

  if (!album) {
    return (
      <div className="text-center py-24 text-brand-muted">
        <p className="text-lg">Album not found</p>
        <Button variant="ghost" onClick={() => navigate('/albums')} className="mt-4">
          <ArrowLeft size={16} /> Return to Albums
        </Button>
      </div>
    )
  }

  const totalDuration = album.songs?.reduce((acc: number, s: Song) => acc + (s.duration_seconds || 0), 0) || 0

  const handlePlay = () => {
    if (album.songs && album.songs.length > 0) playQueue(album.songs)
  }

  const handleShuffle = () => {
    if (album.songs && album.songs.length > 0) {
      toggleShuffle()
      playQueue(album.songs)
    }
  }

  return (
    <div className="pb-32 space-y-8">
      {/* Back button */}
      <button onClick={() => navigate(-1)} className="flex items-center gap-2 text-brand-muted hover:text-brand-text transition-colors text-sm">
        <ArrowLeft size={16} /> Back
      </button>

      {/* Album hero header */}
      <div className="relative overflow-hidden rounded-3xl border border-brand-border/60 bg-brand-dark/50 p-6 md:p-8">
        {/* Background ambient glow */}
        <div className="absolute inset-0 overflow-hidden pointer-events-none">
          {album.signed_artwork_url && (
            <img src={album.signed_artwork_url} alt="" className="w-full h-full object-cover scale-125 blur-3xl opacity-20" />
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-brand-black via-brand-black/70 to-transparent" />
        </div>

        <div className="relative z-10 flex flex-col md:flex-row gap-6 md:gap-8 items-center md:items-end">
          {/* Large Album Artwork */}
          <div className="w-48 h-48 md:w-60 md:h-60 flex-shrink-0 rounded-2xl overflow-hidden shadow-gold-lg border border-brand-border/60">
            <AlbumArt src={album.signed_artwork_url} alt={album.title} size="full" className="rounded-2xl" />
          </div>

          {/* Album Information */}
          <div className="flex-1 text-center md:text-left space-y-2">
            <span className="text-xs font-bold uppercase tracking-widest text-brand-gold">Album</span>
            <h1 className="text-3xl md:text-5xl font-black text-brand-text leading-tight">{album.title}</h1>
            <p className="text-xl text-brand-gold font-semibold">{album.artist}</p>

            <div className="flex flex-wrap gap-4 text-xs text-brand-muted pt-1 justify-center md:justify-start">
              {album.release_year && <span className="flex items-center gap-1.5"><Calendar size={13} />{album.release_year}</span>}
              {album.genre && <span className="flex items-center gap-1.5"><Tag size={13} />{album.genre}</span>}
              <span className="flex items-center gap-1.5"><Music size={13} />{album.songs?.length || 0} songs</span>
              <span className="flex items-center gap-1.5"><Clock size={13} />{formatDuration(totalDuration)}</span>
            </div>

            {album.description && (
              <p className="text-brand-muted text-sm pt-2 max-w-xl">{album.description}</p>
            )}

            <div className="flex flex-wrap gap-3 pt-4 justify-center md:justify-start">
              <Button variant="gold" size="md" onClick={handlePlay}>
                <Play size={16} fill="currentColor" /> Play Album
              </Button>
              <Button variant="secondary" size="md" onClick={handleShuffle}>
                <Shuffle size={16} /> Shuffle
              </Button>
            </div>
          </div>
        </div>
      </div>

      {/* Track listing */}
      {album.songs && album.songs.length > 0 && (
        <div className="glass rounded-2xl border border-brand-border/50 relative">
          <div className="px-4 py-3 border-b border-brand-border/60 flex items-center gap-4 text-xs font-bold text-brand-muted uppercase tracking-wider">
            <span className="w-6 text-center">#</span>
            <span className="flex-1">Title</span>
            <span className="hidden md:block">Quality</span>
            <span>Duration</span>
          </div>
          {album.songs.map((song: Song, i: number) => (
            <SongRow key={song.id} song={song} index={i} queue={album.songs} showAlbum={false} />
          ))}
        </div>
      )}
    </div>
  )
}
