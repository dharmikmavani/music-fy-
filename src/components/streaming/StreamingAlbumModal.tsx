import { useEffect, useState } from 'react'
import { X, Play, Shuffle, Plus, Check, Loader2, Disc3 } from 'lucide-react'
import { toast } from 'react-hot-toast'
import { useQueryClient } from '@tanstack/react-query'
import {
  getAlbumTracks,
  addSongToMusicCloud,
  addAlbumToMusicCloud,
  streamingTrackToSong,
  type StreamingAlbum,
  type StreamingTrack,
} from '@/services/streamingImport'
import { usePlayerStore } from '@/stores/playerStore'
import { formatDuration } from '@/lib/utils'

interface StreamingAlbumModalProps {
  album: StreamingAlbum | null
  onClose: () => void
}

export function StreamingAlbumModal({ album, onClose }: StreamingAlbumModalProps) {
  const qc = useQueryClient()
  const { currentSong, playSong, playQueue, toggleShuffle } = usePlayerStore()

  const [tracks, setTracks] = useState<StreamingTrack[]>([])
  const [loading, setLoading] = useState(false)
  const [addingId, setAddingId] = useState<string | null>(null)
  const [addedIds, setAddedIds] = useState<Set<string>>(new Set())
  const [savingAlbum, setSavingAlbum] = useState(false)
  const [savedAlbum, setSavedAlbum] = useState(false)

  useEffect(() => {
    if (!album) return
    let mounted = true
    setLoading(true)
    setTracks([])
    setSavedAlbum(false)

    getAlbumTracks(album.id)
      .then((res) => {
        if (mounted) setTracks(res)
      })
      .catch(() => {
        if (mounted) toast.error('Could not load album tracks')
      })
      .finally(() => {
        if (mounted) setLoading(false)
      })

    return () => {
      mounted = false
    }
  }, [album?.id])

  if (!album) return null

  const handlePlayAll = (shuffleFirst = false) => {
    if (!tracks.length) return
    if (shuffleFirst) toggleShuffle()
    playQueue(tracks.map((t) => streamingTrackToSong(t)), 0)
    toast.success(`Playing ${album.title}`, { id: 'album-play' })
  }

  const handlePlayTrack = (track: StreamingTrack) => {
    const queue = tracks.map((t) => streamingTrackToSong(t))
    playSong(streamingTrackToSong(track), queue)
  }

  const handleAddTrack = async (track: StreamingTrack) => {
    if (addedIds.has(track.id)) return
    setAddingId(track.id)
    try {
      await addSongToMusicCloud(track)
      setAddedIds((prev) => new Set(prev).add(track.id))
      qc.invalidateQueries({ queryKey: ['songs'] })
      toast.success(`"${track.title}" added to Cloud Library!`)
    } catch (err: any) {
      toast.error(err.message || 'Failed to add track')
    } finally {
      setAddingId(null)
    }
  }

  const handleSaveAlbum = async () => {
    if (!tracks.length || savingAlbum || savedAlbum) return
    setSavingAlbum(true)
    try {
      await addAlbumToMusicCloud(album, tracks)
      setSavedAlbum(true)
      qc.invalidateQueries({ queryKey: ['songs'] })
      qc.invalidateQueries({ queryKey: ['albums'] })
      toast.success(`Album "${album.title}" (${tracks.length} tracks) saved!`)
    } catch (err: any) {
      toast.error(err.message || 'Failed to save album')
    } finally {
      setSavingAlbum(false)
    }
  }

  return (
    <div
      data-scrim="true"
      className="fixed inset-0 z-[9999999] flex items-end sm:items-center justify-center bg-black/80 backdrop-blur-2xl animate-in fade-in duration-200 p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl max-h-[88vh] overflow-y-auto rounded-t-[32px] sm:rounded-[32px] bg-[#0c0c10]/95 border border-white/15 shadow-[0_24px_80px_rgba(0,0,0,0.9)] p-5 sm:p-6 space-y-5 text-white scrollbar-none"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-4 min-w-0">
            <img
              src={album.artworkUrl || '/apple-touch-icon.png'}
              alt={album.title}
              className="w-20 h-20 sm:w-24 sm:h-24 rounded-2xl object-cover border border-white/15 shadow-lg flex-shrink-0"
            />
            <div className="min-w-0">
              <span className="inline-block px-2 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider bg-[#fa2d48]/20 text-[#fa2d48] border border-[#fa2d48]/30 mb-1">
                {album.year} · {album.genre || 'Album'}
              </span>
              <h3 className="text-lg sm:text-xl font-black tracking-tight text-white line-clamp-2 leading-tight">
                {album.title}
              </h3>
              <p className="text-xs sm:text-sm text-white/70 truncate mt-0.5">{album.artist}</p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-white/80 hover:text-white flex-shrink-0"
          >
            <X size={18} />
          </button>
        </div>

        {/* Action Row */}
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            disabled={!tracks.length}
            onClick={() => handlePlayAll(false)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#fa2d48] text-white text-xs font-bold shadow-[0_4px_16px_rgba(250,45,72,0.45)] hover:brightness-110 active:scale-95 transition-all disabled:opacity-40"
          >
            <Play size={13} fill="currentColor" /> Play Album
          </button>
          <button
            type="button"
            disabled={!tracks.length}
            onClick={() => handlePlayAll(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-white/10 hover:bg-white/15 border border-white/15 text-white text-xs font-bold active:scale-95 transition-all disabled:opacity-40"
          >
            <Shuffle size={13} /> Shuffle
          </button>
          <button
            type="button"
            disabled={!tracks.length || savingAlbum || savedAlbum}
            onClick={handleSaveAlbum}
            className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-bold border transition-all active:scale-95 ${
              savedAlbum
                ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                : 'bg-white/10 hover:bg-emerald-500/20 border-white/15 text-white'
            }`}
          >
            {savingAlbum ? (
              <><Loader2 size={13} className="animate-spin" /> Saving Album...</>
            ) : savedAlbum ? (
              <><Check size={13} /> Saved to Library</>
            ) : (
              <><Plus size={13} /> Save Full Album</>
            )}
          </button>
        </div>

        {/* Tracklist */}
        {loading ? (
          <div className="py-12 text-center space-y-2">
            <Loader2 size={28} className="animate-spin text-[#fa2d48] mx-auto" />
            <p className="text-xs text-white/60">Loading full tracklist &amp; 320k streams...</p>
          </div>
        ) : tracks.length === 0 ? (
          <div className="py-10 text-center space-y-2 text-white/60">
            <Disc3 size={36} className="mx-auto opacity-40" />
            <p className="text-xs">No playable tracks returned for this album release.</p>
          </div>
        ) : (
          <div className="divide-y divide-white/10 rounded-2xl bg-white/[0.03] border border-white/10 overflow-hidden">
            {tracks.map((track, idx) => {
              const isAdded = addedIds.has(track.id)
              const isAdding = addingId === track.id
              const isActive = currentSong?.title.toLowerCase() === track.title.toLowerCase()
              return (
                <div
                  key={`${track.id}-${idx}`}
                  onClick={() => handlePlayTrack(track)}
                  className="flex items-center gap-3 p-3 hover:bg-white/[0.06] cursor-pointer transition-all group"
                >
                  <span className={`w-6 text-center text-xs font-bold tabular-nums ${isActive ? 'text-[#fa2d48]' : 'text-white/50'}`}>
                    {idx + 1}
                  </span>
                  <img
                    src={track.artworkUrl || album.artworkUrl}
                    alt={track.title}
                    className="w-10 h-10 rounded-lg object-cover border border-white/10 flex-shrink-0"
                  />
                  <div className="flex-1 min-w-0">
                    <p className={`text-xs sm:text-sm font-bold truncate ${isActive ? 'text-[#fa2d48]' : 'text-white group-hover:text-[#fa2d48]'}`}>
                      {track.title}
                    </p>
                    <p className="text-[11px] text-white/55 truncate">{track.artist}</p>
                  </div>
                  <span className="text-[11px] text-white/50 tabular-nums hidden sm:block">
                    {formatDuration(track.durationSeconds)}
                  </span>
                  <button
                    type="button"
                    disabled={isAdded || isAdding}
                    onClick={(e) => {
                      e.stopPropagation()
                      handleAddTrack(track)
                    }}
                    className={`px-2.5 py-1 rounded-xl text-[11px] font-bold border transition-all flex-shrink-0 ${
                      isAdded
                        ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                        : 'bg-white/10 hover:bg-[#fa2d48] text-white border-white/15 hover:border-[#fa2d48]'
                    }`}
                  >
                    {isAdding ? <Loader2 size={12} className="animate-spin" /> : isAdded ? 'Added' : '+ Add'}
                  </button>
                </div>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}
