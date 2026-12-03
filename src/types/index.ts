export type UserRole = 'admin' | 'listener'

export interface Profile {
  id: string
  username: string
  email: string
  role: UserRole
  avatar_url: string | null
  created_at: string
}

export enum AudioQuality {
  STANDARD = 'standard',
  HIGH = 'high',
  LOSSLESS = 'lossless',
  HI_RES = 'hi_res',
}

export interface AudioMetadata {
  codec: string | null
  bitrate_kbps: number | null
  bit_depth: number | null
  sample_rate_hz: number | null
  channels: number | null
  is_dolby_atmos: boolean
  is_spatial_audio: boolean
  quality_tier: AudioQuality
}

export interface Song {
  id: string
  title: string
  artist: string
  album_id: string | null
  genre: string | null
  release_year: number | null
  duration_seconds: number | null
  file_path: string
  file_name: string
  file_size: number | null
  mime_type: string | null
  codec: string | null
  bitrate_kbps: number | null
  bit_depth: number | null
  sample_rate_hz: number | null
  channels: number | null
  is_dolby_atmos: boolean
  is_spatial_audio: boolean
  quality_tier: string | null
  artwork_path: string | null
  artwork_url: string | null
  plays: number
  is_published: boolean
  uploaded_by: string
  created_at: string
  updated_at: string
  // Joined
  album?: Album
  signed_url?: string | null
  signed_artwork_url?: string | null
  is_favourite?: boolean
}

export interface Album {
  id: string
  title: string
  artist: string
  description: string | null
  artwork_path: string | null
  artwork_url: string | null
  release_year: number | null
  genre: string | null
  total_duration: number | null
  created_by: string
  created_at: string
  updated_at: string
  // Joined
  songs?: Song[]
  song_count?: number
  signed_artwork_url?: string | null
}

export interface Playlist {
  id: string
  name: string
  description: string | null
  artwork_url: string | null
  owner_id: string
  is_public: boolean
  created_at: string
  updated_at: string
  // Joined
  songs?: Song[]
  song_count?: number
}

export interface PlaylistSong {
  id: string
  playlist_id: string
  song_id: string
  position: number
  added_at: string
  song?: Song
}

export interface Favourite {
  id: string
  user_id: string
  song_id: string
  created_at: string
  song?: Song
}

export interface RecentlyPlayed {
  id: string
  user_id: string
  song_id: string
  played_at: string
  play_count: number
  song?: Song
}

export interface UploadProgress {
  fileName: string
  progress: number
  status: 'pending' | 'uploading' | 'processing' | 'done' | 'error'
  error?: string
  loadedBytes?: number
  totalBytes?: number
  speedText?: string
  etaText?: string
  stageText?: string
}

export interface QueueItem extends Song {
  queueId: string
}

export interface PlayerState {
  currentSong: Song | null
  queue: QueueItem[]
  currentIndex: number
  isPlaying: boolean
  volume: number
  isMuted: boolean
  currentTime: number
  duration: number
  isShuffled: boolean
  repeatMode: 'off' | 'all' | 'one'
  isExpanded: boolean
}

declare global {
  interface Window {
    YT?: any
    onYouTubeIframeAPIReady?: () => void
  }
}
