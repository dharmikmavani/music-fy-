import React, { useState } from 'react'
import { Play, Pause, Heart, MoreHorizontal, Plus, Trash2, Edit3, ListMusic } from 'lucide-react'
import { usePlayerStore } from '@/stores/playerStore'
import { useToggleFavourite, useDeleteSong } from '@/hooks/useSongs'
import { useLibraryStore } from '@/stores/libraryStore'
import { useAuthStore } from '@/stores/authStore'
import { AlbumArt } from '@/components/ui/AlbumArt'
import { AudioQualityBadge } from '@/components/ui/AudioQualityBadge'
import { SimpleVisualizer } from '@/components/ui/AudioVisualizer'
import { EditSongModal } from '@/components/player/EditSongModal'
import { AddToPlaylistModal } from '@/components/library/AddToPlaylistModal'
import { formatDuration } from '@/lib/utils'
import type { Song } from '@/types'

interface SongRowProps {
  song: Song
  index?: number
  queue?: Song[]
  showAlbum?: boolean
  showArtwork?: boolean
  compact?: boolean
}

export function SongRow({ song, index, queue, showAlbum = true, showArtwork = true, compact = false }: SongRowProps) {
  const { currentSong, isPlaying, playSong, togglePlay } = usePlayerStore()
  const { favourites } = useLibraryStore()
  const { user, isAdmin } = useAuthStore()
  const { mutate: toggleFav } = useToggleFavourite()
  const { mutate: deleteSong } = useDeleteSong()
  const [showMenu, setShowMenu] = useState(false)
  const [hovering, setHovering] = useState(false)
  const [isEditing, setIsEditing] = useState(false)
  const [isAddingToPlaylist, setIsAddingToPlaylist] = useState(false)

  const isCurrentSong = currentSong?.id === song.id
  const isFav = (favourites || []).some((f) => f?.song_id === song.id)

  const handlePlay = () => {
    if (isCurrentSong) {
      togglePlay()
    } else {
      playSong(song, queue || [song])
    }
  }

  return (
    <>
      <div
        className={`group flex items-center gap-3 ${compact ? 'p-2' : 'p-3'} rounded-2xl hover:bg-black/5 dark:hover:bg-white/5 transition-all duration-200 cursor-pointer border-b border-brand-border/30 last:border-0 ${
          showMenu ? 'relative z-40' : 'relative'
        }`}
        onMouseEnter={() => setHovering(true)}
        onMouseLeave={() => setHovering(false)}
        onClick={handlePlay}
      >
        {/* Index or visualizer/play icon */}
        <div className="w-6 flex-shrink-0 flex items-center justify-center">
          {isCurrentSong && isPlaying ? (
            <SimpleVisualizer isPlaying={true} />
          ) : isCurrentSong && !isPlaying ? (
            <Pause size={14} className="text-[#fa2d48] fill-[#fa2d48]" />
          ) : hovering ? (
            <Play size={14} className="text-[#fa2d48] fill-[#fa2d48]" />
          ) : (
            <span className="text-xs text-brand-muted tabular-nums">{index != null ? index + 1 : ''}</span>
          )}
        </div>

        {/* Artwork */}
        {showArtwork && (
          <AlbumArt
            src={song.signed_artwork_url || song.artwork_url}
            alt={song.title}
            size="sm"
            className={`transition-all duration-300 rounded-xl ${isCurrentSong ? 'ring-2 ring-[#fa2d48] ring-offset-1 ring-offset-brand-black' : ''}`}
          />
        )}

        {/* Title & artist */}
        <div className="flex-1 min-w-0">
          <p className={`text-sm font-semibold truncate ${isCurrentSong ? 'text-[#fa2d48]' : 'text-brand-text'}`}>{song.title}</p>
          <p className="text-xs text-brand-muted truncate">
            {song.artist}{showAlbum && song.album ? ` · ${typeof song.album === 'object' ? (song.album as any)?.title || '' : song.album}` : ''}
          </p>
        </div>

        {/* Quality badge */}
        <AudioQualityBadge song={song} className="hidden md:flex flex-shrink-0" />

        {/* Duration */}
        <span className="text-xs text-brand-muted tabular-nums flex-shrink-0 hidden sm:block">
          {formatDuration(song.duration_seconds)}
        </span>

        {/* Quick actions */}
        <div className="flex items-center gap-1 flex-shrink-0" onClick={(e) => e.stopPropagation()}>
          <button
            onClick={() => toggleFav({ songId: song.id, isFav })}
            className={`p-1.5 rounded-full transition-colors ${isFav ? 'text-[#fa2d48]' : 'text-brand-muted hover:text-brand-text'}`}
            title={isFav ? 'Remove from favourites' : 'Add to favourites'}
          >
            <Heart size={15} className={isFav ? 'fill-current' : ''} />
          </button>
          <div className="relative">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation()
                setShowMenu(!showMenu)
              }}
              className="p-1.5 rounded-full text-brand-muted hover:text-brand-text transition-colors active:scale-95"
              title="More options"
            >
              <MoreHorizontal size={15} />
            </button>
            {showMenu && (
              <>
                {/* Transparent click-outside backdrop */}
                <div
                  className="fixed inset-0 z-40 cursor-default"
                  onClick={(e) => {
                    e.stopPropagation()
                    setShowMenu(false)
                  }}
                />

                {/* Dropdown Menu Popup */}
                <div
                  className={`absolute right-0 ${
                    index != null && index < 2 ? 'top-full mt-1.5' : 'bottom-full mb-1.5'
                  } glass-dark border border-brand-border rounded-2xl shadow-[0_12px_40px_rgba(0,0,0,0.6)] py-1.5 w-52 z-50 animate-in fade-in zoom-in-95 duration-150`}
                  style={{
                    backgroundColor: 'var(--glass-dark-bg)',
                    backdropFilter: 'blur(35px) saturate(190%)',
                    WebkitBackdropFilter: 'blur(35px) saturate(190%)'
                  }}
                  onClick={(e) => e.stopPropagation()}
                >
                  <button
                    onClick={() => { usePlayerStore.getState().addToQueue(song); setShowMenu(false) }}
                    className="flex items-center gap-2.5 w-full px-3.5 py-2 text-xs text-brand-text hover:bg-black/5 dark:hover:bg-white/10 transition-colors"
                  >
                    <Plus size={14} /> Add to Queue
                  </button>
                  <button
                    onClick={() => { setIsAddingToPlaylist(true); setShowMenu(false) }}
                    className="flex items-center gap-2.5 w-full px-3.5 py-2 text-xs text-brand-text hover:bg-black/5 dark:hover:bg-white/10 transition-colors"
                  >
                    <ListMusic size={14} className="text-[#fa2d48]" /> Add to Playlist
                  </button>
                  <button
                    onClick={() => { setIsEditing(true); setShowMenu(false) }}
                    className="flex items-center gap-2.5 w-full px-3.5 py-2 text-xs text-brand-text hover:bg-black/5 dark:hover:bg-white/10 transition-colors"
                  >
                    <Edit3 size={14} className="text-[#fa2d48]" /> Edit Song Details
                  </button>
                  {(isAdmin || (user?.id && song.uploaded_by === user.id)) && (
                    <button
                      onClick={() => { if (confirm(`Delete "${song.title}"?`)) deleteSong(song); setShowMenu(false) }}
                      className="flex items-center gap-2.5 w-full px-3.5 py-2 text-xs text-red-400 hover:bg-red-500/10 transition-colors"
                    >
                      <Trash2 size={14} /> Delete Song
                    </button>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Edit Modal */}
      <EditSongModal
        song={song}
        isOpen={isEditing}
        onClose={() => setIsEditing(false)}
      />

      {/* Add to Playlist Modal */}
      <AddToPlaylistModal
        song={song}
        isOpen={isAddingToPlaylist}
        onClose={() => setIsAddingToPlaylist(false)}
      />
    </>
  )
}
