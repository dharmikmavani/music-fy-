import { useState } from 'react'
import { Plus, Check, ListMusic, Sparkles, X } from 'lucide-react'
import { usePlaylistStore } from '@/stores/playlistStore'
import { useSongs } from '@/hooks/useSongs'
import { toast } from 'react-hot-toast'
import type { Song } from '@/types'

interface AddToPlaylistModalProps {
  song: Song | null
  isOpen: boolean
  onClose: () => void
}

export function AddToPlaylistModal({ song, isOpen, onClose }: AddToPlaylistModalProps) {
  const { playlists, createPlaylist, addSongToPlaylist } = usePlaylistStore()
  const { data: allSongs } = useSongs()
  const [newPlaylistName, setNewPlaylistName] = useState('')
  const [isCreating, setIsCreating] = useState(false)

  if (!isOpen || !song) return null

  const handleAdd = async (playlistId: string, playlistName: string) => {
    const success = await addSongToPlaylist(playlistId, song.id)
    if (success) {
      toast.success(`"${song.title}" added to "${playlistName}"`)
    } else {
      toast('Song already in this playlist', { icon: 'ℹ️' })
    }
    onClose()
  }

  const handleCreateAndAdd = async () => {
    if (!newPlaylistName.trim()) return
    setIsCreating(true)
    try {
      const pl = createPlaylist(newPlaylistName.trim(), '', [song.id])
      toast.success(`Created "${pl.name}" & added "${song.title}"`)
      setNewPlaylistName('')
      onClose()
    } catch {
      toast.error('Failed to create playlist')
    } finally {
      setIsCreating(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-md animate-in fade-in duration-200">
      <div
        className="w-full max-w-md rounded-3xl border border-white/10 shadow-2xl p-6 relative overflow-hidden"
        style={{
          backgroundColor: 'rgba(20, 20, 26, 0.92)',
          backdropFilter: 'blur(35px) saturate(200%)',
          WebkitBackdropFilter: 'blur(35px) saturate(200%)'
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Ambient Top Glow */}
        <div className="absolute top-0 left-1/2 -translate-x-1/2 w-48 h-[2px] bg-gradient-to-r from-transparent via-[#fa2d48]/60 to-transparent pointer-events-none" />

        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#fa2d48]/15 border border-[#fa2d48]/30 flex items-center justify-center text-[#fa2d48]">
              <ListMusic size={18} />
            </div>
            <div>
              <h3 className="text-base font-bold text-white">Add to Playlist</h3>
              <p className="text-xs text-white/50 truncate max-w-[220px]">{song.title}</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-full text-white/50 hover:text-white bg-white/5 hover:bg-white/10 transition-colors"
          >
            <X size={18} />
          </button>
        </div>

        {/* Quick New Playlist Creator */}
        <div className="mb-5 p-3 rounded-2xl bg-white/[0.04] border border-white/10 space-y-2">
          <label className="text-[11px] font-bold text-white/70 uppercase tracking-wider block">
            Create New Playlist
          </label>
          <div className="flex items-center gap-2">
            <input
              type="text"
              placeholder="e.g. Bhakti Sangrah, Roadtrip..."
              value={newPlaylistName}
              onChange={(e) => setNewPlaylistName(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleCreateAndAdd()}
              className="flex-1 bg-white/[0.08] border border-white/10 rounded-xl px-3.5 py-2 text-xs text-white placeholder:text-white/40 focus:outline-none focus:border-[#fa2d48]/60"
            />
            <button
              onClick={handleCreateAndAdd}
              disabled={!newPlaylistName.trim() || isCreating}
              className="px-3.5 py-2 rounded-xl bg-[#fa2d48] text-white text-xs font-bold hover:brightness-110 active:scale-95 disabled:opacity-50 transition-all flex items-center gap-1 shadow-[0_2px_10px_rgba(250,45,72,0.4)]"
            >
              <Plus size={14} /> Add
            </button>
          </div>
        </div>

        {/* Existing Playlists List */}
        <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
          <div className="text-[11px] font-bold text-white/50 uppercase tracking-wider px-1 mb-1">
            Existing Playlists
          </div>

          {playlists.map((pl) => {
            const alreadyIn = pl.song_ids.includes(song.id)
            return (
              <div
                key={pl.id}
                onClick={() => handleAdd(pl.id, pl.name)}
                className="flex items-center justify-between p-3 rounded-2xl bg-white/[0.03] hover:bg-white/[0.08] border border-white/5 hover:border-white/15 transition-all cursor-pointer group"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-xl bg-[#fa2d48]/10 border border-[#fa2d48]/25 flex items-center justify-center text-[#fa2d48] flex-shrink-0 group-hover:scale-105 transition-transform">
                    {pl.is_smart ? <Sparkles size={18} /> : <ListMusic size={18} />}
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-white truncate">{pl.name}</p>
                    <p className="text-[11px] text-white/50">
                      {pl.song_ids.length} {pl.song_ids.length === 1 ? 'song' : 'songs'}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1 transition-all ${
                    alreadyIn
                      ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30'
                      : 'bg-white/10 group-hover:bg-[#fa2d48] text-white'
                  }`}
                >
                  {alreadyIn ? (
                    <>
                      <Check size={13} /> In Playlist
                    </>
                  ) : (
                    <>
                      <Plus size={13} /> Add
                    </>
                  )}
                </button>
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}
