import React from 'react'
import { Play } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { usePlayerStore } from '@/stores/playerStore'
import { AlbumArt } from '@/components/ui/AlbumArt'
import type { Album } from '@/types'

interface AlbumCardProps {
  album: Album
}

export function AlbumCard({ album }: AlbumCardProps) {
  const navigate = useNavigate()
  const { playQueue } = usePlayerStore()

  const handlePlay = (e: React.MouseEvent) => {
    e.stopPropagation()
    if (album.songs && album.songs.length > 0) {
      playQueue(album.songs)
    }
  }

  return (
    <div
      className="group cursor-pointer flex flex-col"
      onClick={() => navigate(`/albums/${album.id}`)}
    >
      <div className="relative aspect-square rounded-2xl overflow-hidden mb-3 bg-brand-card shadow-lg group-hover:shadow-[0_8px_24px_rgba(250,45,72,0.25)] transition-all duration-300">
        <AlbumArt
          src={album.signed_artwork_url || album.artwork_url}
          alt={album.title}
          size="full"
          className="rounded-2xl transition-transform duration-500 group-hover:scale-105"
        />
        <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
          {album.songs && album.songs.length > 0 && (
            <button
              onClick={handlePlay}
              className="w-12 h-12 rounded-full bg-[#fa2d48] flex items-center justify-center shadow-lg transform scale-90 group-hover:scale-100 transition-all hover:bg-[#e0263e] active:scale-95"
            >
              <Play size={20} className="text-white ml-0.5" fill="currentColor" />
            </button>
          )}
        </div>
      </div>
      <h3 className="font-semibold text-brand-text text-sm truncate group-hover:text-[#fa2d48] transition-colors">{album.title}</h3>
      <p className="text-xs text-brand-muted truncate mt-0.5">
        {album.artist} {album.release_year ? `· ${album.release_year}` : ''}
      </p>
    </div>
  )
}
