import React, { useState } from 'react'
import { X, Music, Image, Sparkles, Check, Film } from 'lucide-react'
import { useUpdateSong } from '@/hooks/useSongs'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import type { Song } from '@/types'

const ACCEPTED_MEDIA = '.jpg,.jpeg,.png,.webp,.avif,.gif,.mp4,.webm,.mov'

interface EditSongModalProps {
  song: Song
  isOpen: boolean
  onClose: () => void
}

export function EditSongModal({ song, isOpen, onClose }: EditSongModalProps) {
  const { mutateAsync: updateSong, isPending } = useUpdateSong()

  const [title, setTitle] = useState(song.title)
  const [artist, setArtist] = useState(song.artist)
  const [genre, setGenre] = useState(song.genre || '')
  const [releaseYear, setReleaseYear] = useState(song.release_year ? String(song.release_year) : '')
  const [isDolbyAtmos, setIsDolbyAtmos] = useState(song.is_dolby_atmos || false)
  const [isSpatialAudio, setIsSpatialAudio] = useState(song.is_spatial_audio || false)

  const [artworkFile, setArtworkFile] = useState<File | null>(null)
  const [artworkPreview, setArtworkPreview] = useState<string | null>(song.signed_artwork_url || song.artwork_url || null)

  React.useEffect(() => {
    setTitle(song.title)
    setArtist(song.artist)
    setGenre(song.genre || '')
    setReleaseYear(song.release_year ? String(song.release_year) : '')
    setIsDolbyAtmos(song.is_dolby_atmos || false)
    setIsSpatialAudio(song.is_spatial_audio || false)
    setArtworkFile(null)
    setArtworkPreview(song.signed_artwork_url || song.artwork_url || null)
  }, [song.id, isOpen, song.title, song.artist, song.genre, song.release_year, song.is_dolby_atmos, song.is_spatial_audio, song.signed_artwork_url, song.artwork_url])

  if (!isOpen) return null

  const handleMediaChange = (file: File) => {
    setArtworkFile(file)
    const url = URL.createObjectURL(file)
    setArtworkPreview(url)
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!title.trim() || !artist.trim()) return

    try {
      await updateSong({
        id: song.id,
        title: title.trim(),
        artist: artist.trim(),
        genre: genre.trim() || null,
        release_year: releaseYear ? parseInt(releaseYear) : null,
        is_dolby_atmos: isDolbyAtmos,
        is_spatial_audio: isSpatialAudio,
        artworkFile: artworkFile || undefined,
      })
      onClose()
    } catch {
      // toast is handled in useUpdateSong
    }
  }

  const isVideo = artworkPreview ? (/\.(mp4|webm|mov)(\?.*)?$/i.test(artworkPreview) || artworkFile?.type.startsWith('video/')) : false

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-2xl animate-in fade-in duration-200">
      <div
        className="relative w-full max-w-lg glass-dark rounded-3xl p-6 sm:p-7 border border-white/10 shadow-2xl space-y-5 max-h-[90vh] overflow-y-auto scrollbar-none"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between pb-3 border-b border-brand-border">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-[#fa2d48] to-[#fb5870] flex items-center justify-center shadow-[0_2px_12px_rgba(250,45,72,0.4)]">
              <Music size={18} className="text-white" />
            </div>
            <div>
              <h3 className="font-bold text-base text-brand-text">Edit Track Details</h3>
              <p className="text-[11px] text-brand-muted">Update metadata & artwork in your Apple Music vault</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-full hover:bg-white/10 text-brand-muted hover:text-brand-text transition-colors"
          >
            <X size={18} />
          </button>
        </div>

        {/* Edit Form */}
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-3">
            <Input
              label="Song Title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Dhvadas Jyotirlingani"
              required
            />

            <Input
              label="Artist Name"
              value={artist}
              onChange={(e) => setArtist(e.target.value)}
              placeholder="e.g. Pujya Bhai Shree Rameshbhai Ojha"
              required
            />

            <div className="grid grid-cols-2 gap-3">
              <Input
                label="Genre"
                value={genre}
                onChange={(e) => setGenre(e.target.value)}
                placeholder="e.g. Devotional, Classical"
              />
              <Input
                label="Release Year"
                type="number"
                value={releaseYear}
                onChange={(e) => setReleaseYear(e.target.value)}
                placeholder="e.g. 2024"
              />
              <div className="flex flex-wrap gap-1.5 col-span-2">
                {['Bhakti / God', 'Bollywood', 'Pop', 'Acoustic / Chill', 'Classical'].map((tag) => (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => setGenre(tag)}
                    className={`px-2.5 py-1 rounded-lg text-[10px] font-bold border transition-all ${
                      genre === tag
                        ? 'bg-[#fa2d48] text-white border-[#fa2d48]'
                        : 'bg-white/5 hover:bg-white/10 text-white/70 border-white/10'
                    }`}
                  >
                    {tag}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Artwork & Animated Poster Selector */}
          <div className="pt-2">
            <label className="text-xs font-semibold text-brand-muted block mb-2">
              Album Poster / Animated Artwork
            </label>
            <div className="flex items-center gap-4 p-3 rounded-2xl glass border border-brand-border">
              {artworkPreview ? (
                <div className="relative w-20 h-20 rounded-xl overflow-hidden border border-brand-border flex-shrink-0">
                  {isVideo ? (
                    <video
                      src={artworkPreview}
                      autoPlay
                      loop
                      muted
                      playsInline
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <img
                      src={artworkPreview}
                      alt="Artwork preview"
                      className="w-full h-full object-cover"
                    />
                  )}
                  <button
                    type="button"
                    onClick={() => { setArtworkFile(null); setArtworkPreview(null) }}
                    className="absolute top-1 right-1 w-5 h-5 bg-red-600 rounded-full flex items-center justify-center text-white"
                  >
                    <X size={10} />
                  </button>
                </div>
              ) : (
                <label className="w-20 h-20 border-2 border-dashed border-brand-border rounded-xl flex flex-col items-center justify-center cursor-pointer hover:border-[#fa2d48]/60 transition-colors bg-white/5 flex-shrink-0">
                  <Image size={22} className="text-brand-muted" />
                  <span className="text-[9px] text-brand-muted mt-1">Add Art</span>
                  <input
                    type="file"
                    accept={ACCEPTED_MEDIA}
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0]
                      if (f) handleMediaChange(f)
                    }}
                  />
                </label>
              )}
              <div className="text-xs text-brand-muted space-y-1">
                <p className="text-brand-text font-medium flex items-center gap-1">
                  <Film size={14} className="text-[#fa2d48]" />
                  <span>Update Cover or Animated Poster</span>
                </p>
                <p className="text-[11px] leading-relaxed">
                  Upload an image (PNG, JPG, WebP) or short animated video loop (MP4, WebM, GIF).
                </p>
                {artworkFile && (
                  <p className="text-[10px] text-emerald-400 font-medium">
                    New file selected: {artworkFile.name}
                  </p>
                )}
              </div>
            </div>
          </div>

          {/* Audio Standards */}
          <div className="pt-2 border-t border-brand-border flex flex-col sm:flex-row gap-4">
            <label className="flex items-center gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={isDolbyAtmos}
                onChange={(e) => setIsDolbyAtmos(e.target.checked)}
                className="w-4 h-4 accent-[#fa2d48] rounded cursor-pointer"
              />
              <span className="text-xs font-semibold text-brand-text">Dolby Atmos Badge</span>
            </label>
            <label className="flex items-center gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={isSpatialAudio}
                onChange={(e) => setIsSpatialAudio(e.target.checked)}
                className="w-4 h-4 accent-[#fa2d48] rounded cursor-pointer"
              />
              <span className="text-xs font-semibold text-brand-text">Spatial Audio</span>
            </label>
          </div>

          {/* Footer Actions */}
          <div className="flex items-center justify-end gap-3 pt-3 border-t border-brand-border">
            <Button
              type="button"
              variant="secondary"
              size="md"
              onClick={onClose}
              disabled={isPending}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              variant="apple"
              size="md"
              isLoading={isPending}
            >
              <Check size={16} /> Save Changes
            </Button>
          </div>
        </form>
      </div>
    </div>
  )
}
