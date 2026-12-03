import React, { useState, useCallback } from 'react'
import { Upload, Music, Image, X, CheckCircle, AlertCircle, Loader, AlertTriangle, ShieldCheck, Sparkles } from 'lucide-react'
import { useUpload } from '@/hooks/useUpload'
import { useAlbums } from '@/hooks/useSongs'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { Select } from '@/components/ui/Select'
import { formatFileSize } from '@/lib/utils'
import { StreamingImportTab } from '@/components/streaming/StreamingImportTab'
import { UniversalLinkPasteBar } from '@/components/streaming/UniversalLinkPasteBar'

const ACCEPTED_AUDIO = 'audio/*,.mp3,.wav,.flac,.aac,.m4a,.ogg,.webm'
const ACCEPTED_IMAGE = 'image/*,video/*,.jpg,.jpeg,.png,.webp,.avif,.gif,.mp4,.webm,.mov'

interface FormData {
  title: string
  artist: string
  album_id: string
  genre: string
  release_year: string
  is_dolby_atmos: boolean
  is_spatial_audio: boolean
}

export function UploadPage() {
  const [activeMode, setActiveMode] = useState<'streaming' | 'manual'>('streaming')
  const { uploadSong, progress, clearProgress } = useUpload()
  const { data: albums } = useAlbums()
  const [audioFile, setAudioFile] = useState<File | null>(null)
  const [artworkFile, setArtworkFile] = useState<File | null>(null)
  const [artworkPreview, setArtworkPreview] = useState<string | null>(null)
  const [form, setForm] = useState<FormData>({
    title: '', artist: '', album_id: '', genre: '', release_year: '', is_dolby_atmos: false, is_spatial_audio: false,
  })
  const [uploading, setUploading] = useState(false)
  const [dragOver, setDragOver] = useState(false)

  const handleAudioDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault()
    setDragOver(false)
    const file = e.dataTransfer.files[0]
    if (file && (file.type.startsWith('audio/') || file.name.match(/\.(mp3|wav|flac|aac|m4a|ogg)$/i))) {
      setAudioFile(file)
      if (!form.title) setForm((f) => ({ ...f, title: file.name.replace(/\.[^/.]+$/, '') }))
    }
  }, [form.title])

  const handleArtworkChange = (file: File) => {
    setArtworkFile(file)
    const url = URL.createObjectURL(file)
    setArtworkPreview(url)
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!audioFile || !form.title || !form.artist) return
    setUploading(true)
    try {
      await uploadSong({
        title: form.title,
        artist: form.artist,
        album_id: form.album_id || undefined,
        genre: form.genre || undefined,
        release_year: form.release_year ? parseInt(form.release_year) : undefined,
        is_dolby_atmos: form.is_dolby_atmos,
        is_spatial_audio: form.is_spatial_audio,
        audioFile,
        artworkFile: artworkFile || undefined,
      })
      setAudioFile(null)
      setArtworkFile(null)
      setArtworkPreview(null)
      setForm({ title: '', artist: '', album_id: '', genre: '', release_year: '', is_dolby_atmos: false, is_spatial_audio: false })
    } catch {
      // Handled and displayed in upload progress
    } finally {
      setUploading(false)
    }
  }

  const albumOptions = [
    { value: '', label: 'Single / Standalone (No Album)' },
    ...(albums?.map((a) => ({ value: a.id, label: a.title })) || []),
  ]

  const isLargeFile = audioFile && audioFile.size > 50 * 1024 * 1024

  return (
    <div className="pb-32 max-w-3xl space-y-6">
      {/* Top Header */}
      <div>
        <h1 className="text-2xl md:text-3xl font-black text-brand-text tracking-tight">Add Music to Cloud</h1>
        <p className="text-xs text-brand-muted mt-0.5">
          Search any music, album, or artist online across YouTube Music, JioSaavn, Apple Music, or upload your audio files.
        </p>
      </div>

      {/* Apple-style Segmented Switch */}
      <div className="flex items-center p-1.5 rounded-2xl bg-white/[0.04] border border-white/10 max-w-md shadow-sm">
        <button
          type="button"
          onClick={() => setActiveMode('streaming')}
          className={`flex-1 py-2.5 px-3 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-2 active:scale-95 ${
            activeMode === 'streaming'
              ? 'bg-[#fa2d48] text-white shadow-[0_2px_14px_rgba(250,45,72,0.45)]'
              : 'text-white/60 hover:text-white'
          }`}
        >
          <Sparkles size={15} />
          <span>Online Music &amp; Search</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveMode('manual')}
          className={`flex-1 py-2.5 px-3 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-2 active:scale-95 ${
            activeMode === 'manual'
              ? 'bg-[#fa2d48] text-white shadow-[0_2px_14px_rgba(250,45,72,0.45)]'
              : 'text-white/60 hover:text-white'
          }`}
        >
          <Upload size={15} />
          <span>Upload Audio File</span>
        </button>
      </div>

      {/* Main Content Area */}
      {activeMode === 'streaming' ? (
        <StreamingImportTab />
      ) : (
        <form onSubmit={handleSubmit} className="space-y-6">
          {/* Quick Link Ingestion Reminder */}
          <div className="p-4 rounded-2xl bg-gradient-to-r from-[#fa2d48]/15 via-purple-500/10 to-[#1db954]/15 border border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-0.5">
              <p className="text-xs font-bold text-white flex items-center gap-1.5">
                <Sparkles size={14} className="text-[#fa2d48]" /> Prefer not to download and upload files?
              </p>
              <p className="text-[11px] text-brand-muted">
                Paste any Spotify, YouTube Music, or Apple Music link to stream in 320kbps with zero ads!
              </p>
            </div>
            <button
              type="button"
              onClick={() => setActiveMode('streaming')}
              className="px-3.5 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-white font-semibold text-xs border border-white/10 transition-all self-start sm:self-auto"
            >
              Switch to Link Ingestion →
            </button>
          </div>

          {/* Audio file drop zone */}
          <div
            onDrop={handleAudioDrop}
            onDragOver={(e) => { e.preventDefault(); setDragOver(true) }}
            onDragLeave={() => setDragOver(false)}
            className={`border-2 border-dashed rounded-3xl p-6 md:p-8 text-center transition-all ${
              dragOver ? 'border-[#fa2d48] bg-[#fa2d48]/10' : audioFile ? 'border-[#fa2d48]/50 bg-[#fa2d48]/5' : 'border-brand-border/80 hover:border-brand-muted bg-brand-card/30'
            }`}
          >
            {audioFile ? (
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-4">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-12 h-12 rounded-2xl bg-[#fa2d48]/20 flex items-center justify-center flex-shrink-0">
                      <Music size={24} className="text-[#fa2d48]" />
                    </div>
                    <div className="text-left min-w-0">
                      <p className="text-brand-text font-semibold text-sm truncate">{audioFile.name}</p>
                      <p className="text-brand-muted text-xs">{formatFileSize(audioFile.size)} · {audioFile.type || 'audio file'}</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setAudioFile(null)}
                    className="p-2 hover:bg-white/10 rounded-full text-brand-muted hover:text-red-400 transition-colors"
                    title="Remove file"
                  >
                    <X size={18} />
                  </button>
                </div>

                {/* Large File Notice (Supabase Limit Guidance) */}
                {isLargeFile && (
                  <div className="rounded-2xl p-4 bg-amber-500/10 border border-amber-500/25 text-left flex items-start gap-3">
                    <AlertTriangle className="w-5 h-5 text-amber-400 flex-shrink-0 mt-0.5" />
                    <div className="space-y-1">
                      <p className="text-xs font-bold text-amber-300">Large File Detected ({formatFileSize(audioFile.size)})</p>
                      <p className="text-[11px] text-amber-200/80 leading-relaxed">
                        Supabase Free Tier limits individual uploads to <strong>50 MB</strong> (1 GB total). If your project is upgraded to Pro, ensure you have set the bucket limit to <strong>500 MB</strong> in your Supabase SQL Editor. If on Free tier and the upload fails with HTTP 413, convert/compress your track to under 50 MB, or use the <strong>"Online Music & Search"</strong> tab above for instant zero-storage streaming!
                      </p>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="space-y-3">
                <div className="w-14 h-14 rounded-2xl bg-brand-card border border-brand-border mx-auto flex items-center justify-center">
                  <Upload size={28} className="text-[#fa2d48]" />
                </div>
                <div>
                  <p className="text-brand-text font-semibold text-base">Drag & drop your master audio file</p>
                  <p className="text-brand-muted text-xs mt-1">Supports FLAC (up to 24-bit/192kHz), WAV, AAC, MP3 up to 500MB</p>
                </div>
                <label className="inline-block cursor-pointer pt-2">
                  <span className="bg-brand-card border border-brand-border text-brand-text text-xs font-semibold px-4 py-2.5 rounded-xl hover:border-[#fa2d48]/50 transition-colors inline-block">
                    Choose File from Device
                  </span>
                  <input
                    type="file"
                    accept={ACCEPTED_AUDIO}
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0]
                      if (f) {
                        setAudioFile(f)
                        if (!form.title) setForm((prev) => ({ ...prev, title: f.name.replace(/\.[^/.]+$/, '') }))
                      }
                    }}
                  />
                </label>
              </div>
            )}
          </div>

          {/* Metadata Fields */}
          <div className="glass rounded-3xl p-6 space-y-4 border border-brand-border/60">
            <h3 className="font-bold text-brand-text text-xs uppercase tracking-wider text-[#fa2d48]">Track Metadata</h3>
            
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Input label="Song Title" placeholder="e.g. Bohemian Rhapsody" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} required />
              <Input label="Primary Artist" placeholder="e.g. Queen" value={form.artist} onChange={(e) => setForm({ ...form, artist: e.target.value })} required />
              <Select label="Assign to Album" options={albumOptions} value={form.album_id} onChange={(e) => setForm({ ...form, album_id: e.target.value })} />
              <Input label="Genre" placeholder="e.g. God / Bhakti, Bollywood, Pop" value={form.genre} onChange={(e) => setForm({ ...form, genre: e.target.value })} />
              <Input label="Release Year" type="number" placeholder="2024" min="1900" max="2099" value={form.release_year} onChange={(e) => setForm({ ...form, release_year: e.target.value })} />
            </div>

            {/* Quick Genre Tags */}
            <div className="flex flex-wrap items-center gap-1.5 pt-1">
              <span className="text-[10px] text-white/50 font-bold uppercase tracking-wider mr-1">Quick Tags:</span>
              {['Bhakti / God', 'Bollywood', 'Pop', 'Acoustic / Chill', 'Classical'].map((tag) => (
                <button
                  key={tag}
                  type="button"
                  onClick={() => setForm((f) => ({ ...f, genre: tag }))}
                  className={`px-2.5 py-1 rounded-lg text-[10px] font-bold border transition-all ${
                    form.genre === tag
                      ? 'bg-[#fa2d48] text-white border-[#fa2d48]'
                      : 'bg-white/5 hover:bg-white/10 text-white/70 border-white/10'
                  }`}
                >
                  {tag}
                </button>
              ))}
            </div>

            {/* High-Res & Animated Album Artwork Upload */}
            <div className="pt-2">
              <div className="flex items-center justify-between mb-2">
                <label className="text-xs font-bold uppercase tracking-wider text-brand-text/80 block">
                  Album Poster / Animated Artwork
                </label>
                <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-[#fa2d48]/15 text-[#fa2d48] border border-[#fa2d48]/30">
                  Supports Animated MP4, WebM & GIF
                </span>
              </div>
              <div className="flex items-center gap-4">
                {artworkPreview ? (
                  <div className="relative w-24 h-24 rounded-2xl overflow-hidden border border-[#fa2d48]/50 shadow-lg">
                    {artworkFile?.type.startsWith('video/') || artworkFile?.name.match(/\.(mp4|webm|mov)$/i) ? (
                      <video
                        src={artworkPreview}
                        autoPlay
                        loop
                        muted
                        playsInline
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <img src={artworkPreview} alt="Artwork preview" className="w-full h-full object-cover" />
                    )}
                    <button
                      type="button"
                      onClick={() => { setArtworkFile(null); setArtworkPreview(null) }}
                      className="absolute top-1.5 right-1.5 w-6 h-6 bg-red-600/90 hover:bg-red-600 rounded-full flex items-center justify-center text-white shadow-md transition-transform active:scale-95"
                      title="Remove artwork"
                    >
                      <X size={12} />
                    </button>
                    {(artworkFile?.type.startsWith('video/') || artworkFile?.name.match(/\.(mp4|webm|mov|gif)$/i)) && (
                      <span className="absolute bottom-1 left-1 right-1 text-center text-[8px] bg-black/75 backdrop-blur-sm text-white rounded py-0.5 font-bold uppercase tracking-wider">
                        Animated
                      </span>
                    )}
                  </div>
                ) : (
                  <label className="w-24 h-24 border-2 border-dashed border-brand-border/80 rounded-2xl flex flex-col items-center justify-center cursor-pointer hover:border-[#fa2d48]/60 transition-colors bg-brand-card/40 hover:bg-[#fa2d48]/5">
                    <Image size={24} className="text-[#fa2d48]" />
                    <span className="text-[10px] font-semibold text-brand-text mt-1.5">Add Cover</span>
                    <span className="text-[8px] text-brand-muted">Video or Image</span>
                    <input type="file" accept={ACCEPTED_IMAGE} className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) handleArtworkChange(f) }} />
                  </label>
                )}
                <div className="text-xs text-brand-muted space-y-1">
                  <p className="text-brand-text font-medium">Apple Music Animated Poster & Art</p>
                  <p>Upload looping <span className="text-[#fa2d48] font-mono">MP4, WebM, GIF</span> for animated live cover art, or <span className="text-brand-text font-mono">JPEG/PNG</span> for high-res stills.</p>
                  <p className="text-[11px] text-brand-muted/70">Square ratio (1:1) recommended for seamless fullscreen display.</p>
                </div>
              </div>
            </div>

            {/* Audio Standards Flags */}
            <div className="pt-3 border-t border-brand-border/40 space-y-2">
              <p className="text-xs font-bold uppercase tracking-wider text-[#fa2d48]/80">Spatial & Atmos Verification</p>
              <div className="flex flex-col sm:flex-row gap-4 pt-1">
                <label className="flex items-center gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.is_dolby_atmos}
                    onChange={(e) => setForm({ ...form, is_dolby_atmos: e.target.checked })}
                    className="w-4 h-4 accent-[#fa2d48] rounded cursor-pointer"
                  />
                  <div>
                    <span className="text-xs font-semibold text-brand-text">Dolby Atmos Certified</span>
                    <p className="text-[10px] text-brand-muted">Only check if audio track contains verified multi-channel spatial objects</p>
                  </div>
                </label>

                <label className="flex items-center gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.is_spatial_audio}
                    onChange={(e) => setForm({ ...form, is_spatial_audio: e.target.checked })}
                    className="w-4 h-4 accent-[#fa2d48] rounded cursor-pointer"
                  />
                  <div>
                    <span className="text-xs font-semibold text-brand-text">Spatial Audio</span>
                    <p className="text-[10px] text-brand-muted">Binaural or immersive sound mix</p>
                  </div>
                </label>
              </div>
            </div>
          </div>

          {/* Live Upload Progress Queue */}
          {progress.length > 0 && (
            <div className="glass rounded-3xl p-5 space-y-4 border border-brand-border/60 shadow-2xl">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-bold uppercase tracking-wider text-brand-text/70 flex items-center gap-2">
                  <Upload size={14} className="text-[#fa2d48]" /> Cloud Upload Tasks
                </h4>
                {progress.every((p) => p.status === 'done' || p.status === 'error') && (
                  <button
                    type="button"
                    onClick={clearProgress}
                    className="text-xs text-brand-muted hover:text-brand-text underline transition-colors"
                  >
                    Dismiss finished tasks
                  </button>
                )}
              </div>

              {progress.map((p) => (
                <div key={p.fileName} className="p-4 rounded-2xl bg-white/[0.03] border border-white/5 space-y-3">
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      {p.status === 'done' ? (
                        <CheckCircle size={18} className="text-emerald-400 flex-shrink-0" />
                      ) : p.status === 'error' ? (
                        <AlertCircle size={18} className="text-red-400 flex-shrink-0" />
                      ) : (
                        <Loader size={18} className="text-[#fa2d48] animate-spin flex-shrink-0" />
                      )}
                      <p className="text-sm font-semibold text-brand-text truncate">{p.fileName}</p>
                    </div>
                    
                    <span className={`text-[10px] font-bold uppercase tracking-wider px-2.5 py-1 rounded-full ${
                      p.status === 'done'
                        ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30'
                        : p.status === 'error'
                        ? 'bg-red-500/15 text-red-400 border border-red-500/30'
                        : 'bg-[#fa2d48]/15 text-[#fa2d48] border border-[#fa2d48]/30 animate-pulse'
                    }`}>
                      {p.status === 'done' ? 'Completed' : p.status === 'error' ? 'Failed' : `${p.progress}%`}
                    </span>
                  </div>

                  {/* Real-time Progress Bar */}
                  {p.status !== 'error' && (
                    <div className="space-y-1.5">
                      <div className="h-2 w-full bg-white/10 rounded-full overflow-hidden p-0.5">
                        <div
                          className="h-full bg-gradient-to-r from-[#fa2d48] via-[#ff5b79] to-[#fa2d48] rounded-full transition-all duration-150"
                          style={{ width: `${Math.max(2, p.progress)}%` }}
                        />
                      </div>
                      
                      <div className="flex items-center justify-between text-[11px] text-brand-muted font-mono">
                        <span>{p.stageText || 'Uploading...'}</span>
                        <div className="flex items-center gap-2 text-right">
                          {p.speedText && <span className="text-white/60">{p.speedText}</span>}
                          {p.etaText && <span className="text-[#fa2d48] font-medium">{p.etaText}</span>}
                          {p.loadedBytes !== undefined && p.totalBytes !== undefined && (
                            <span className="text-white/80">
                              {formatFileSize(p.loadedBytes)} / {formatFileSize(p.totalBytes)}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Error Box */}
                  {p.error && (
                    <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/20 text-xs text-red-300 leading-relaxed space-y-1">
                      <p className="font-semibold text-red-200">Upload Issue</p>
                      <p>{p.error}</p>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}

          <Button
            type="submit"
            variant="apple"
            size="lg"
            className="w-full font-bold shadow-[0_4px_20px_rgba(250,45,72,0.4)]"
            isLoading={uploading}
            disabled={!audioFile || !form.title || !form.artist}
          >
            <Upload size={18} /> Publish Song to Cloud
          </Button>
        </form>
      )}
    </div>
  )
}
