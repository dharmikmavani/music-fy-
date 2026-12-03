import { useState, useCallback } from 'react'
import { supabase, supabaseUrl, supabaseAnonKey } from '@/lib/supabase'
import { useQueryClient } from '@tanstack/react-query'
import { toast } from 'react-hot-toast'
import type { UploadProgress } from '@/types'

interface SongUploadData {
  title: string
  artist: string
  album_id?: string
  genre?: string
  release_year?: number
  is_dolby_atmos?: boolean
  is_spatial_audio?: boolean
  audioFile: File
  artworkFile?: File
}

function detectCodec(mimeType: string, fileName: string): string {
  const ext = fileName.split('.').pop()?.toLowerCase() || ''
  if (mimeType.includes('flac') || ext === 'flac') return 'flac'
  if (mimeType.includes('wav') || ext === 'wav') return 'wav'
  if (mimeType.includes('aac') || ext === 'aac') return 'aac'
  if (mimeType.includes('mp4') || ext === 'm4a') return 'aac'
  if (mimeType.includes('mpeg') || ext === 'mp3') return 'mp3'
  if (mimeType.includes('ogg') || ext === 'ogg') return 'ogg'
  if (mimeType.includes('webm') || ext === 'webm') return 'webm'
  return ext || 'unknown'
}

function detectQualityTier(codec: string, bitDepth: number | null, sampleRate: number | null): string {
  if (codec === 'flac' || codec === 'wav' || codec === 'alac') {
    if (bitDepth && bitDepth >= 24 && sampleRate && sampleRate >= 96000) return 'hi_res'
    return 'lossless'
  }
  if (codec === 'aac') return 'high'
  if (codec === 'mp3') return 'standard'
  return 'standard'
}

async function getAudioMetadata(file: File): Promise<{ duration: number }> {
  // If file is > 25MB, skip browser audio preload to prevent memory exhaustion / thread stall on mobile
  if (file.size > 25 * 1024 * 1024) {
    return { duration: 0 }
  }

  return new Promise((resolve) => {
    let resolved = false
    let url = ''

    const finish = (duration: number) => {
      if (resolved) return
      resolved = true
      try {
        if (url) URL.revokeObjectURL(url)
      } catch { /* noop */ }
      resolve({ duration: Math.round(duration || 0) })
    }

    const timer = setTimeout(() => finish(0), 800)

    try {
      url = URL.createObjectURL(file)
      const audio = new Audio()
      audio.preload = 'metadata'
      audio.onloadedmetadata = () => {
        clearTimeout(timer)
        finish(audio.duration || 0)
      }
      audio.onerror = () => {
        clearTimeout(timer)
        finish(0)
      }
      audio.src = url
      audio.load()
    } catch {
      clearTimeout(timer)
      finish(0)
    }
  })
}

interface UploadFileOptions {
  bucket: string
  path: string
  file: File
  token?: string
  onProgress?: (info: {
    loaded: number
    total: number
    percent: number
    speedText: string
    etaText: string
  }) => void
}

function uploadFileWithProgress({
  bucket,
  path,
  file,
  token,
  onProgress,
}: UploadFileOptions): Promise<{ path: string; id?: string }> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    const cleanPath = path.replace(/^\/+/, '')
    const url = `${supabaseUrl}/storage/v1/object/${bucket}/${cleanPath}`

    xhr.open('POST', url)
    xhr.setRequestHeader('apikey', supabaseAnonKey)
    if (token) {
      xhr.setRequestHeader('Authorization', `Bearer ${token}`)
    }
    xhr.setRequestHeader('x-upsert', 'true')
    xhr.setRequestHeader('Content-Type', file.type || 'application/octet-stream')

    const startTime = Date.now()
    let lastProgressTime = 0
    let lastByteTime = Date.now()

    // Stall detector: if no byte progress in 30 seconds, abort
    const stallInterval = setInterval(() => {
      if (Date.now() - lastByteTime > 30000) {
        clearInterval(stallInterval)
        xhr.abort()
        reject(new Error('Upload connection stalled (no data sent in 30 seconds). Please verify your connection.'))
      }
    }, 3000)

    if (xhr.upload && onProgress) {
      xhr.upload.onprogress = (e) => {
        if (!e.lengthComputable) return
        lastByteTime = Date.now()

        const now = Date.now()
        // Throttle state updates to ~120ms to prevent UI re-render bottleneck
        if (now - lastProgressTime < 120 && e.loaded < e.total) return
        lastProgressTime = now

        const elapsedSec = Math.max(0.1, (now - startTime) / 1000)
        const bytesPerSec = e.loaded / elapsedSec
        const speedText =
          bytesPerSec > 1024 * 1024
            ? `${(bytesPerSec / (1024 * 1024)).toFixed(1)} MB/s`
            : `${Math.round(bytesPerSec / 1024)} KB/s`

        const remainingBytes = Math.max(0, e.total - e.loaded)
        const etaSec = bytesPerSec > 0 ? Math.round(remainingBytes / bytesPerSec) : 0
        const etaText =
          etaSec >= 60
            ? `${Math.floor(etaSec / 60)}m ${etaSec % 60}s left`
            : `${etaSec}s left`

        const percent = Math.min(99, Math.round((e.loaded / e.total) * 100))

        onProgress({
          loaded: e.loaded,
          total: e.total,
          percent,
          speedText,
          etaText,
        })
      }
    }

    xhr.onload = () => {
      clearInterval(stallInterval)
      if (xhr.status >= 200 && xhr.status < 300) {
        try {
          const res = JSON.parse(xhr.responseText || '{}')
          resolve({ path: cleanPath, id: res.Id || res.id })
        } catch {
          resolve({ path: cleanPath })
        }
      } else {
        let errorMsg = `Upload failed (${xhr.status})`
        try {
          const res = JSON.parse(xhr.responseText || '{}')
          if (res.message) errorMsg = res.message
          else if (res.error) errorMsg = typeof res.error === 'string' ? res.error : res.error.message || errorMsg
        } catch {
          if (xhr.responseText) errorMsg = xhr.responseText
        }

        if (
          xhr.status === 413 ||
          errorMsg.toLowerCase().includes('too large') ||
          errorMsg.toLowerCase().includes('exceeded') ||
          errorMsg.toLowerCase().includes('payload')
        ) {
          errorMsg = `File exceeds Supabase limit. Free Tier projects have a 50 MB ceiling per file. If your project is upgraded to Pro, ensure you have set the bucket limit to 500 MB in Supabase SQL Editor.`
        } else if (xhr.status === 404 || errorMsg.toLowerCase().includes('bucket not found') || errorMsg.toLowerCase().includes('nosuchbucket')) {
          errorMsg = `Storage bucket "${bucket}" was not found. Please run database/setup_storage.sql in your Supabase SQL Editor.`
        } else if (
          xhr.status === 401 ||
          xhr.status === 403 ||
          errorMsg.toLowerCase().includes('unauthorized') ||
          errorMsg.toLowerCase().includes('row-level') ||
          errorMsg.toLowerCase().includes('accessdenied')
        ) {
          errorMsg = `Storage access denied for bucket "${bucket}". Please run database/setup_storage.sql in your Supabase SQL Editor.`
        }

        reject(new Error(errorMsg))
      }
    }

    xhr.onerror = () => {
      clearInterval(stallInterval)
      reject(new Error('Network error during upload. Please check your connection and try again.'))
    }

    xhr.ontimeout = () => {
      clearInterval(stallInterval)
      reject(new Error('Upload timed out. For large files, ensure a stable broadband or Wi-Fi connection.'))
    }

    xhr.timeout = 30 * 60 * 1000 // 30 minutes
    xhr.send(file)
  })
}

export function useUpload() {
  const [progress, setProgress] = useState<UploadProgress[]>([])
  const qc = useQueryClient()

  const uploadSong = useCallback(async (data: SongUploadData) => {
    const { audioFile, artworkFile, ...metadata } = data
    const fileId = crypto.randomUUID()

    setProgress((p) => [
      ...p,
      {
        fileName: audioFile.name,
        progress: 0,
        status: 'uploading',
        loadedBytes: 0,
        totalBytes: audioFile.size,
        stageText: 'Preparing upload...',
      },
    ])

    const updateProgress = (fileName: string, update: Partial<UploadProgress>) =>
      setProgress((p) => p.map((item) => item.fileName === fileName ? { ...item, ...update } : item))

    try {
      // 1. Verify User Authentication
      const { data: { user }, error: userError } = await supabase.auth.getUser()
      if (userError || !user) {
        throw new Error('You must be signed in to upload audio files.')
      }

      const { data: { session } } = await supabase.auth.getSession()
      const token = session?.access_token

      // 2. Detect codec and track duration
      const codec = detectCodec(audioFile.type, audioFile.name)
      updateProgress(audioFile.name, { stageText: 'Inspecting audio headers...' })
      const { duration } = await getAudioMetadata(audioFile)
      const qualityTier = detectQualityTier(codec, null, null)

      // 3. Upload Audio to Supabase Storage with live real-time progress & auto-fallback
      const sanitizedAudioName = audioFile.name.replace(/[^a-zA-Z0-9._-]/g, '_')
      const audioPath = `songs/${fileId}/${sanitizedAudioName}`

      updateProgress(audioFile.name, {
        progress: 2,
        stageText: 'Uploading audio track...',
        loadedBytes: 0,
        totalBytes: audioFile.size,
      })

      try {
        await uploadFileWithProgress({
          bucket: 'audio-files',
          path: audioPath,
          file: audioFile,
          token,
          onProgress: ({ loaded, total, percent, speedText, etaText }) => {
            const scaledPercent = Math.min(80, Math.round(percent * 0.8))
            updateProgress(audioFile.name, {
              progress: Math.max(2, scaledPercent),
              loadedBytes: loaded,
              totalBytes: total,
              speedText,
              etaText,
              stageText: `Uploading audio (${Math.round((loaded / (1024 * 1024)) * 10) / 10} MB / ${Math.round((total / (1024 * 1024)) * 10) / 10} MB)`,
            })
          },
        })
      } catch (directUploadErr) {
        // Fallback to standard Supabase client upload
        console.warn('XHR upload fallback to supabase-js client:', directUploadErr)
        updateProgress(audioFile.name, { stageText: 'Connecting via Supabase cloud storage engine...' })
        const { error: sbStorageError } = await supabase.storage
          .from('audio-files')
          .upload(audioPath, audioFile, {
            upsert: true,
            contentType: audioFile.type || 'audio/mpeg',
          })
        if (sbStorageError) throw sbStorageError
      }

      updateProgress(audioFile.name, { progress: 80, stageText: 'Audio uploaded successfully' })

      // 4. Upload Artwork if provided
      let artworkPath: string | undefined
      if (artworkFile) {
        updateProgress(audioFile.name, {
          progress: 82,
          stageText: 'Uploading album poster / art...',
          speedText: undefined,
          etaText: undefined,
        })
        const sanitizedArtName = artworkFile.name.replace(/[^a-zA-Z0-9._-]/g, '_')
        artworkPath = `albums/${fileId}/${sanitizedArtName}`
        try {
          const { error: artErr } = await supabase.storage
            .from('album-artwork')
            .upload(artworkPath, artworkFile, {
              upsert: true,
              contentType: artworkFile.type || 'image/jpeg',
            })
          if (artErr) console.warn('Artwork upload note:', artErr)
        } catch (artErr) {
          console.warn('Artwork upload skipped:', artErr)
        }
      }

      updateProgress(audioFile.name, {
        progress: 92,
        status: 'processing',
        stageText: 'Writing track metadata to cloud database...',
      })

      // 5. Ensure profile row exists to prevent foreign key violation
      try {
        await supabase.from('profiles').upsert(
          {
            id: user.id,
            email: user.email || '',
            username: user.user_metadata?.username || user.email?.split('@')[0] || 'User',
          },
          { onConflict: 'id', ignoreDuplicates: true }
        )
      } catch (profileErr) {
        console.debug('Profile check passed:', profileErr)
      }

      // 6. Insert Song record into Database (including uploaded_by)
      const { error: dbError } = await supabase.from('songs').insert({
        ...metadata,
        file_path: audioPath,
        file_name: audioFile.name,
        file_size: audioFile.size,
        mime_type: audioFile.type || 'audio/mpeg',
        codec,
        duration_seconds: duration || null,
        quality_tier: qualityTier,
        artwork_path: artworkPath || null,
        is_dolby_atmos: metadata.is_dolby_atmos || false,
        is_spatial_audio: metadata.is_spatial_audio || false,
        uploaded_by: user.id,
      })

      if (dbError) throw dbError

      updateProgress(audioFile.name, {
        progress: 100,
        status: 'done',
        stageText: 'Published to Cloud',
        loadedBytes: audioFile.size,
        totalBytes: audioFile.size,
        speedText: undefined,
        etaText: undefined,
      })
      qc.invalidateQueries({ queryKey: ['songs'] })
      qc.invalidateQueries({ queryKey: ['albums'] })
      toast.success(`"${metadata.title}" published to your cloud!`)
    } catch (err: unknown) {
      let message = err instanceof Error ? err.message : String(err)

      if (
        message.toLowerCase().includes('bucket not found') ||
        message.toLowerCase().includes('the resource was not found') ||
        message.toLowerCase().includes('nosuchbucket')
      ) {
        message = 'Supabase Storage bucket "audio-files" does not exist yet. Please run database/setup_storage.sql in your Supabase SQL Editor.'
      } else if (
        message.toLowerCase().includes('row-level security') ||
        message.toLowerCase().includes('violates row-level') ||
        message.toLowerCase().includes('accessdenied') ||
        message.toLowerCase().includes('unauthorized')
      ) {
        message = 'Upload blocked by Supabase storage permissions. Please run database/setup_storage.sql in your Supabase SQL Editor.'
      } else if (message.toLowerCase().includes('failed to fetch')) {
        message = 'Storage connection failed ("Failed to fetch"). Please verify your connection and ensure database/setup_storage.sql has been run in Supabase.'
      }

      updateProgress(audioFile.name, {
        status: 'error',
        error: message,
        stageText: 'Upload Failed',
      })
      toast.error(message, { duration: 8000 })
      throw err
    }
  }, [qc])

  const clearProgress = useCallback(() => setProgress([]), [])

  return { uploadSong, progress, clearProgress }
}
