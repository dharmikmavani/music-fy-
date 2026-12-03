import { useState, useMemo } from 'react'
import { Plus, ListMusic, Trash2, Play, Shuffle, ArrowLeft, Sparkles, Clock, Music } from 'lucide-react'
import { usePlaylistStore, type PlaylistData } from '@/stores/playlistStore'
import { useSongs } from '@/hooks/useSongs'
import { useShallow } from 'zustand/react/shallow'
import { usePlayerStore } from '@/stores/playerStore'
import { SongRow } from '@/components/library/SongRow'
import { Modal } from '@/components/ui/Modal'
import { Input } from '@/components/ui/Input'
import { formatDuration } from '@/lib/utils'
import { toast } from 'react-hot-toast'
import { Link } from 'react-router-dom'

export function PlaylistsPage() {
  const { playlists, createPlaylist, deletePlaylist, removeSongFromPlaylist, getPlaylistWithSongs } = usePlaylistStore()
  const { data: allSongs = [] } = useSongs()
  const { playQueue, toggleShuffle } = usePlayerStore(
    useShallow((s) => ({ playQueue: s.playQueue, toggleShuffle: s.toggleShuffle }))
  )

  const [selectedPlaylistId, setSelectedPlaylistId] = useState<string | null>(null)
  const [playlistTab, setPlaylistTab] = useState<'all' | 'devotional'>('all')
  const [showCreate, setShowCreate] = useState(false)
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')

  // Resolve currently active playlist and its songs
  const activePlaylistData = useMemo(() => {
    if (!selectedPlaylistId) return null
    return getPlaylistWithSongs(selectedPlaylistId, allSongs)
  }, [selectedPlaylistId, playlists, allSongs, getPlaylistWithSongs])

  const handleCreate = () => {
    if (!name.trim()) return
    const pl = createPlaylist(name.trim(), description.trim() || undefined)
    toast.success(`Playlist "${pl.name}" created!`)
    setShowCreate(false)
    setName('')
    setDescription('')
    setSelectedPlaylistId(pl.id)
  }

  const handleDelete = async (id: string, playlistName: string, e?: React.MouseEvent) => {
    if (e) e.stopPropagation()
    if (!confirm(`Delete playlist "${playlistName}"?`)) return
    await deletePlaylist(id)
    toast.success('Playlist deleted')
    if (selectedPlaylistId === id) {
      setSelectedPlaylistId(null)
    }
  }

  const handlePlayAll = (songs: any[]) => {
    if (songs.length === 0) {
      toast('Playlist has no songs yet', { icon: 'ℹ️' })
      return
    }
    playQueue(songs)
  }

  const handleShuffle = (songs: any[]) => {
    if (songs.length === 0) return
    toggleShuffle()
    playQueue(songs)
  }

  // ==========================================
  // PLAYLIST DETAIL VIEW
  // ==========================================
  if (activePlaylistData && activePlaylistData.playlist) {
    const { playlist, songs } = activePlaylistData
    const totalDuration = songs.reduce((acc, s) => acc + (s.duration_seconds || 0), 0)

    return (
      <div className="pb-36 space-y-6 animate-in fade-in duration-200">
        <button
          onClick={() => setSelectedPlaylistId(null)}
          className="inline-flex items-center gap-2 text-xs font-bold text-white/60 hover:text-white bg-white/5 hover:bg-white/10 px-3.5 py-1.5 rounded-full transition-all active:scale-95 border border-white/10"
        >
          <ArrowLeft size={14} /> Back to Playlists
        </button>

        {/* Playlist Hero Banner */}
        <div className="relative overflow-hidden rounded-3xl glass p-6 md:p-8 border border-white/10 shadow-2xl flex flex-col sm:flex-row items-center sm:items-end gap-6">
          <div className="absolute top-0 right-0 w-80 h-80 bg-[#fa2d48]/15 rounded-full blur-3xl pointer-events-none" />

          {/* Playlist Artwork Cover */}
          <div className="w-36 h-36 md:w-44 md:h-44 rounded-2xl bg-gradient-to-tr from-[#fa2d48]/30 via-purple-600/20 to-black/60 border border-white/15 flex items-center justify-center text-[#fa2d48] shadow-2xl flex-shrink-0 relative overflow-hidden group">
            {playlist.is_smart ? (
              <Sparkles size={56} className="text-[#fa2d48] drop-shadow-[0_4px_16px_rgba(250,45,72,0.6)]" />
            ) : (
              <ListMusic size={56} className="text-white/80" />
            )}
          </div>

          {/* Info & Action Buttons */}
          <div className="flex-1 text-center sm:text-left min-w-0 space-y-2 relative z-10">
            <span className="inline-flex items-center gap-1 text-[11px] font-bold uppercase tracking-widest text-[#fa2d48]">
              {playlist.is_smart ? <><Sparkles size={12} /> Smart Curated Playlist</> : <><ListMusic size={12} /> User Playlist</>}
            </span>
            <h1 className="text-2xl md:text-4xl font-black text-white tracking-tight">{playlist.name}</h1>
            {playlist.description && (
              <p className="text-xs md:text-sm text-white/60 leading-relaxed max-w-xl">{playlist.description}</p>
            )}
            <div className="flex items-center justify-center sm:justify-start gap-3 text-xs text-white/50 pt-1">
              <span>{songs.length} tracks</span>
              <span>•</span>
              <span>{formatDuration(totalDuration)} total playtime</span>
            </div>

            {/* Action Bar */}
            <div className="pt-3 flex flex-wrap items-center justify-center sm:justify-start gap-3">
              <button
                onClick={() => handlePlayAll(songs)}
                disabled={songs.length === 0}
                className="inline-flex items-center gap-2 bg-[#fa2d48] hover:bg-[#fb445b] text-white font-bold text-xs px-6 py-3 rounded-full shadow-[0_4px_20px_rgba(250,45,72,0.4)] active:scale-95 disabled:opacity-50 transition-all"
              >
                <Play size={16} fill="currentColor" /> Play All
              </button>
              <button
                onClick={() => handleShuffle(songs)}
                disabled={songs.length === 0}
                className="inline-flex items-center gap-2 bg-white/10 hover:bg-white/15 text-white font-bold text-xs px-5 py-3 rounded-full border border-white/10 active:scale-95 disabled:opacity-50 transition-all"
              >
                <Shuffle size={16} /> Shuffle
              </button>
              {!playlist.is_smart && (
                <button
                  onClick={(e) => handleDelete(playlist.id, playlist.name, e)}
                  className="p-3 rounded-full text-white/40 hover:text-red-400 bg-white/5 hover:bg-red-500/10 border border-white/5 transition-colors"
                  title="Delete playlist"
                >
                  <Trash2 size={16} />
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Songs List */}
        {songs.length === 0 ? (
          <div className="glass rounded-3xl p-12 text-center border border-white/10 space-y-3">
            <Music size={44} className="mx-auto text-white/30" />
            <h3 className="text-base font-bold text-white">No tracks in this playlist yet</h3>
            <p className="text-xs text-white/50 max-w-sm mx-auto">
              Open any song in your library, click the 3 dots (...) menu and choose &ldquo;Add to Playlist&rdquo; to add it here.
            </p>
            <Link
              to="/songs"
              className="inline-flex items-center gap-2 bg-[#fa2d48] text-white font-bold text-xs px-5 py-2.5 rounded-full mt-2 hover:brightness-110 active:scale-95 transition-all shadow-[0_2px_12px_rgba(250,45,72,0.4)]"
            >
              Browse Library
            </Link>
          </div>
        ) : (
          <div className="glass rounded-2xl border border-white/10 divide-y divide-white/5 relative">
            {songs.map((song, i) => (
              <div key={song.id} className="relative group">
                <SongRow song={song} index={i} queue={songs} showAlbum />
                {!playlist.is_smart && (
                  <button
                    onClick={() => removeSongFromPlaylist(playlist.id, song.id)}
                    className="absolute right-14 top-1/2 -translate-y-1/2 opacity-0 group-hover:opacity-100 text-white/40 hover:text-red-400 p-1.5 transition-opacity text-xs"
                    title="Remove from playlist"
                  >
                    <Trash2 size={13} />
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    )
  }

  // ==========================================
  // PLAYLISTS GRID OVERVIEW VIEW
  // ==========================================
  return (
    <div className="pb-36 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl md:text-3xl font-bold text-brand-text">Playlists</h1>
          <p className="text-xs text-brand-muted mt-0.5">
            {playlists.length} playlists · God/Bhakti, Favorites & Custom mixes
          </p>
        </div>
        <button
          onClick={() => setShowCreate(true)}
          className="inline-flex items-center gap-2 bg-[#fa2d48] text-white font-bold text-xs px-5 py-2.5 rounded-2xl shadow-[0_2px_14px_rgba(250,45,72,0.4)] hover:brightness-110 active:scale-95 transition-all self-start sm:self-auto"
        >
          <Plus size={16} /> New Playlist
        </button>
      </div>

      {/* Preset Quick Starters */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-none">
        <span className="text-[11px] font-bold text-white/40 uppercase tracking-wider whitespace-nowrap">
          Quick Mixes:
        </span>
        {[
          { name: 'Bhakti Sangrah (God Songs)', desc: 'Devotional & Spiritual songs' },
          { name: 'All Time Favorites', desc: 'Personal best tracks' },
          { name: 'Bollywood Top Hits', desc: 'High energy film tracks' },
          { name: 'Night Chill & Relax', desc: 'Slow, soothing melodies' }
        ].map((preset) => (
          <button
            key={preset.name}
            onClick={() => {
              const pl = createPlaylist(preset.name, preset.desc)
              setSelectedPlaylistId(pl.id)
            }}
            className="px-3.5 py-1.5 rounded-xl bg-white/[0.04] hover:bg-white/[0.09] border border-white/10 text-xs font-semibold text-white/80 hover:text-white whitespace-nowrap transition-all flex items-center gap-1 active:scale-95"
          >
            <Plus size={12} className="text-[#fa2d48]" />
            <span>{preset.name}</span>
          </button>
        ))}
      </div>

      {/* Playlist Category Filter Switcher (All vs Bhakti / God Playlists) */}
      <div className="flex items-center gap-2 p-1 rounded-2xl bg-white/[0.04] border border-white/10 max-w-md">
        <button
          type="button"
          onClick={() => setPlaylistTab('all')}
          className={`flex-1 py-2 px-3 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5 active:scale-95 ${
            playlistTab === 'all'
              ? 'bg-[#fa2d48] text-white shadow-[0_2px_10px_rgba(250,45,72,0.4)]'
              : 'text-white/60 hover:text-white'
          }`}
        >
          <ListMusic size={14} />
          <span>All Playlists ({playlists.length})</span>
        </button>

        <button
          type="button"
          onClick={() => setPlaylistTab('devotional')}
          className={`flex-1 py-2 px-3 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5 active:scale-95 ${
            playlistTab === 'devotional'
              ? 'bg-gradient-to-r from-amber-500 to-red-500 text-white shadow-[0_2px_12px_rgba(245,158,11,0.4)]'
              : 'text-amber-400 hover:text-amber-300'
          }`}
        >
          <Sparkles size={13} />
          <span>Bhakti / God Playlists</span>
        </button>
      </div>

      {/* Playlists Cards Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
        {playlists
          .filter((pl) => {
            if (playlistTab === 'devotional') {
              return pl.smart_type === 'god' || pl.name.toLowerCase().includes('god') || pl.name.toLowerCase().includes('bhakti')
            }
            return true
          })
          .map((pl) => {
          const { songs } = getPlaylistWithSongs(pl.id, allSongs)
          const isGod = pl.smart_type === 'god' || pl.name.toLowerCase().includes('god') || pl.name.toLowerCase().includes('bhakti')

          return (
            <div
              key={pl.id}
              onClick={() => setSelectedPlaylistId(pl.id)}
              className={`rounded-2xl p-5 border transition-all duration-300 group cursor-pointer relative overflow-hidden flex flex-col justify-between ${
                isGod
                  ? 'bg-gradient-to-br from-amber-500/10 via-red-500/10 to-black/40 border-amber-500/30 hover:border-amber-500/60 shadow-[0_4px_20px_rgba(245,158,11,0.15)]'
                  : 'glass border-white/10 hover:border-[#fa2d48]/40 hover:shadow-[0_8px_30px_rgba(250,45,72,0.15)]'
              }`}
            >
              <div>
                <div className="flex items-start justify-between mb-4">
                  <div
                    className={`w-14 h-14 rounded-2xl flex items-center justify-center text-xl shadow-lg ${
                      isGod
                        ? 'bg-gradient-to-tr from-amber-500/25 to-red-500/20 border border-amber-500/40 text-amber-400'
                        : pl.is_smart
                        ? 'bg-[#fa2d48]/20 border border-[#fa2d48]/40 text-[#fa2d48]'
                        : 'bg-white/10 border border-white/15 text-white'
                    }`}
                  >
                    {isGod || pl.is_smart ? <Sparkles size={24} /> : <ListMusic size={24} />}
                  </div>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation()
                        handlePlayAll(songs)
                      }}
                      className="w-10 h-10 rounded-full bg-[#fa2d48] text-white flex items-center justify-center shadow-[0_2px_12px_rgba(250,45,72,0.5)] opacity-0 group-hover:opacity-100 hover:scale-105 active:scale-95 transition-all"
                      title="Play playlist"
                    >
                      <Play size={16} fill="currentColor" className="ml-0.5" />
                    </button>
                    {!pl.is_smart && (
                      <button
                        onClick={(e) => handleDelete(pl.id, pl.name, e)}
                        className="opacity-0 group-hover:opacity-100 p-2 text-white/40 hover:text-red-400 transition-opacity"
                        title="Delete playlist"
                      >
                        <Trash2 size={15} />
                      </button>
                    )}
                  </div>
                </div>

                <h3 className="font-bold text-white text-base tracking-tight truncate group-hover:text-[#fa2d48] transition-colors">
                  {pl.name}
                </h3>
                {pl.description && (
                  <p className="text-xs text-white/60 mt-1 line-clamp-2 leading-relaxed">{pl.description}</p>
                )}
              </div>

              <div className="pt-4 flex items-center justify-between text-xs text-white/40 border-t border-white/5 mt-4">
                <span>{songs.length} tracks</span>
                <span className="font-medium text-[#fa2d48] group-hover:translate-x-0.5 transition-transform">
                  Open →
                </span>
              </div>
            </div>
          )
        })}
      </div>

      {/* Create Playlist Modal */}
      <Modal isOpen={showCreate} onClose={() => setShowCreate(false)} title="Create New Playlist">
        <div className="space-y-4">
          <Input
            label="Playlist Name"
            placeholder="e.g. Bhakti Songs, Road Trip..."
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
            autoFocus
          />
          <Input
            label="Description (optional)"
            placeholder="A short note about this playlist..."
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
          <div className="flex gap-3 pt-3">
            <button
              onClick={() => setShowCreate(false)}
              className="flex-1 py-2.5 px-4 rounded-xl text-xs font-bold bg-white/10 hover:bg-white/15 text-white transition-all"
            >
              Cancel
            </button>
            <button
              onClick={handleCreate}
              disabled={!name.trim()}
              className="flex-1 py-2.5 px-4 rounded-xl text-xs font-bold bg-[#fa2d48] text-white hover:bg-[#fb465d] active:scale-95 disabled:opacity-50 transition-all shadow-[0_2px_12px_rgba(250,45,72,0.4)]"
            >
              Create Playlist
            </button>
          </div>
        </div>
      </Modal>
    </div>
  )
}
