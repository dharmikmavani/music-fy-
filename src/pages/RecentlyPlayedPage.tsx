import { Clock } from 'lucide-react'
import { useRecentlyPlayed } from '@/hooks/useSongs'
import { SongRow } from '@/components/library/SongRow'
import { SongRowSkeleton } from '@/components/ui/LoadingSkeleton'
import type { Song } from '@/types'

export function RecentlyPlayedPage() {
  const { data: recentlyPlayed, isLoading } = useRecentlyPlayed()
  const songs = recentlyPlayed?.map((rp) => rp.song).filter(Boolean) as Song[] || []

  return (
    <div className="pb-32 space-y-6">
      <div className="flex items-center gap-3">
        <div className="w-12 h-12 rounded-2xl bg-brand-card border border-brand-border flex items-center justify-center">
          <Clock size={24} className="text-brand-gold" />
        </div>
        <div>
          <h1 className="text-2xl md:text-3xl font-bold text-brand-text">Recently Played</h1>
          <p className="text-xs text-brand-muted mt-0.5">{songs.length} recent sessions recorded</p>
        </div>
      </div>

      <div className="glass rounded-2xl border border-brand-border/50 relative">
        {isLoading ? (
          Array.from({ length: 6 }).map((_, i) => <SongRowSkeleton key={i} />)
        ) : songs.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-20 gap-3 text-brand-muted">
            <Clock size={48} className="opacity-40" />
            <p className="font-medium">No listening history</p>
            <p className="text-xs">Songs you play will automatically appear here</p>
          </div>
        ) : (
          songs.map((song, i) => <SongRow key={song.id} song={song} index={i} queue={songs} showAlbum />)
        )}
      </div>
    </div>
  )
}
