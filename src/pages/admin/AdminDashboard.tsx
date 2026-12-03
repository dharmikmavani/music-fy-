import { Users, Music, Disc3, TrendingUp, Play } from 'lucide-react'
import { useSongs, useAlbums } from '@/hooks/useSongs'
import { useAdminUsers } from '@/hooks/useAdminUsers'
import { PageSkeleton } from '@/components/ui/LoadingSkeleton'
import { usePlayerStore } from '@/stores/playerStore'

export function AdminDashboard() {
  const { data: songs, isLoading: songsLoading } = useSongs()
  const { data: albums, isLoading: albumsLoading } = useAlbums()
  const { data: users, isLoading: usersLoading } = useAdminUsers()
  const { playSong } = usePlayerStore()

  if (songsLoading || albumsLoading || usersLoading) return <PageSkeleton />

  const stats = [
    { icon: Music, label: 'Total Songs', value: songs?.length || 0, color: 'text-brand-gold' },
    { icon: Disc3, label: 'Albums', value: albums?.length || 0, color: 'text-blue-400' },
    { icon: Users, label: 'Registered Users', value: users?.length || 0, color: 'text-purple-400' },
    { icon: TrendingUp, label: 'Total Stream Plays', value: songs?.reduce((acc, s) => acc + (s.plays || 0), 0) || 0, color: 'text-emerald-400' },
  ]

  return (
    <div className="pb-32 space-y-8">
      <div>
        <h1 className="text-2xl md:text-3xl font-bold text-brand-text">Admin Master Console</h1>
        <p className="text-xs text-brand-muted mt-0.5">Real-time statistics & library infrastructure overview</p>
      </div>

      {/* Metrics Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {stats.map(({ icon: Icon, label, value, color }) => (
          <div key={label} className="glass rounded-2xl p-5 border border-brand-border/60">
            <Icon size={24} className={`${color} mb-3`} />
            <div className="text-2xl md:text-3xl font-black text-brand-text">{value.toLocaleString()}</div>
            <div className="text-xs text-brand-muted mt-1">{label}</div>
          </div>
        ))}
      </div>

      {/* Most Played Tracks */}
      {songs && songs.length > 0 && (
        <section className="space-y-4">
          <h2 className="text-lg font-bold text-brand-text flex items-center gap-2">
            <TrendingUp size={18} className="text-brand-gold" /> Most Streamed Tracks
          </h2>
          <div className="glass rounded-2xl overflow-hidden border border-brand-border/50">
            {[...songs]
              .sort((a, b) => (b.plays || 0) - (a.plays || 0))
              .slice(0, 10)
              .map((song, i) => (
                <div
                  key={song.id}
                  className="flex items-center gap-4 p-3.5 hover:bg-white/5 transition-colors border-b border-brand-border/40 last:border-0 cursor-pointer"
                  onClick={() => playSong(song, songs)}
                >
                  <span className="text-brand-muted w-6 text-xs text-center font-bold tabular-nums">{i + 1}</span>
                  <div className="flex-1 min-w-0">
                    <p className="font-medium text-sm text-brand-text truncate">{song.title}</p>
                    <p className="text-xs text-brand-muted truncate">{song.artist} {song.album ? `• ${song.album.title}` : ''}</p>
                  </div>
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-brand-gold bg-brand-gold/10 px-2.5 py-1 rounded-full border border-brand-gold/20">
                    <Play size={10} fill="currentColor" />
                    {(song.plays || 0).toLocaleString()} plays
                  </div>
                </div>
              ))}
          </div>
        </section>
      )}
    </div>
  )
}
