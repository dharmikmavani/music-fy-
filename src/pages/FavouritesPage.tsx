import { Heart } from 'lucide-react'
import { useFavourites } from '@/hooks/useSongs'
import { SongRow } from '@/components/library/SongRow'
import { SongRowSkeleton } from '@/components/ui/LoadingSkeleton'
import type { Song } from '@/types'

export function FavouritesPage() {
  const { data: favourites, isLoading } = useFavourites()
  const songs = favourites?.map((f) => f.song).filter(Boolean) as Song[] || []

  return (
    <div className="pb-32 space-y-6">
      <div className="flex items-center gap-3">
        <div className="w-12 h-12 rounded-2xl bg-brand-burgundy/40 border border-brand-burgundy/50 flex items-center justify-center">
          <Heart size={24} className="text-brand-gold fill-brand-gold" />
        </div>
        <div>
          <h1 className="text-2xl md:text-3xl font-bold text-brand-text">Favourite Songs</h1>
          <p className="text-xs text-brand-muted mt-0.5">{songs.length} saved songs</p>
        </div>
      </div>

      <div className="glass rounded-2xl border border-brand-border/50 relative">
        {isLoading ? (
          Array.from({ length: 6 }).map((_, i) => <SongRowSkeleton key={i} />)
        ) : songs.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-20 gap-3 text-brand-muted">
            <Heart size={48} className="opacity-40" />
            <p className="font-medium">No favourites yet</p>
            <p className="text-xs">Click the heart icon on any track to add it here</p>
          </div>
        ) : (
          songs.map((song, i) => <SongRow key={song.id} song={song} index={i} queue={songs} showAlbum />)
        )}
      </div>
    </div>
  )
}
