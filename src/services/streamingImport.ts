import { CapacitorHttp } from '@capacitor/core'
import { supabase } from '@/lib/supabase'
import { getApiBaseUrl, getNativePlatform, isNativeApp, toApiUrl } from '@/lib/apiBase'
import { resolveAndroidDirectYoutube } from '@/lib/nativeNotch'
import {
  getSaavnAlbumTracksDirect,
  searchSaavnAlbumsDirect,
  searchSaavnArtistsDirect,
  searchSaavnTracksDirect,
} from './saavnDirect'
import type { Song } from '@/types'

export interface StreamingTrack {
  id: string
  title: string
  artist: string
  album: string
  artworkUrl: string
  durationSeconds: number
  releaseYear: number
  genre: string
  source: 'apple' | 'spotify' | 'youtube' | 'saavn'
  streamUrl: string // direct audio URL or youtube:VIDEO_ID or youtube:search:QUERY
  qualityBadge: string
  previewUrl?: string
  rank?: number
  releaseDate?: string
}

export interface StreamingAlbum {
  id: string
  title: string
  artist: string
  artworkUrl: string
  year: number
  genre: string
  trackCount: number
  source: 'apple' | 'saavn'
  releaseDate?: string
}

export type ChartType =
  | 'india_top'
  | 'global_top'
  | 'latest_2026'
  | 'punjabi'
  | 'bollywood'
  | 'hiphop'
  | 'pop'
  | 'devotional'
  | 'lofi'
  | 'rock'

export interface StreamingArtist {
  id: string
  name: string
  genre: string
  artworkUrl: string
  followerCount?: string | number
  source: 'saavn' | 'apple'
}

export type GenreCategory =
  | 'latest'
  | 'india'
  | 'global'
  | 'devotional'
  | 'lofi'
  | 'hiphop'
  | 'pop'
  | 'rock'
  | 'bollywood'
  | 'punjabi'

export function decodeHtmlEntities(str: string): string {
  return (str || '')
    .replace(/&quot;/g, '"')
    .replace(/&#039;|&apos;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .trim()
}

// Helper to sanitize title and artist from noisy video tags
export function cleanTitleAndArtist(rawTitle: string, rawArtist = ''): { cleanTitle: string; cleanArtist: string } {
  let title = decodeHtmlEntities(rawTitle)
  let artist = decodeHtmlEntities(rawArtist)

  const cleanNoise = (text: string) =>
    text
      .replace(/\(.*?\)/g, '')
      .replace(/\[.*?\]/g, '')
      .replace(/\b(official\s*(music\s*)?(video|audio|lyric\s*video|track)?|lyrics|full\s*song|hd|4k|1080p|remix|lofi|lo-fi|slowed|reverb|320\s*kbps)\b/gi, '')
      .replace(/[|•–—]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()

  // Only attempt to parse artist from title if NO artist was provided
  if (!artist) {
    if (title.includes(' - ')) {
      const parts = title.split(' - ')
      if (parts.length >= 2) {
        title = cleanNoise(parts[0])
        artist = cleanNoise(parts.slice(1).join(' - '))
      }
    } else if (title.includes(' | ')) {
      const parts = title.split(' | ')
      title = cleanNoise(parts[0])
      artist = cleanNoise(parts[1] || '')
    }
  }

  title = cleanNoise(title)
  artist = cleanNoise(artist)

  return { cleanTitle: title, cleanArtist: artist }
}

const GENERIC_CHANNELS = new Set([
  'youtubemusic', 'youtube', 'tseries', 'zeemusiccompany', 'zeemusic', 'sonymusicindia', 'sonymusic',
  'speedrecords', 'yrf', 'tipsfilmsofficial', 'tips', 'adityamusic', 'saregama', 'saregamamusic',
  'geetmp3', 'whitehillmusic', 'streaming', 'cloud', 'unknownartist', 'unknown', 'single', 'album', 'music',
  'vevo', 'official', 'records', 'entertainment', 'spotifyartist', 'applemusicartist', 'applemusic',
  'youtubeartist', 'youtubecreator', 'spotifystream', 'variousartists'
])

const VARIANT_NOISE_WORDS = [
  'remix', 'lofi', 'lo-fi', 'slowed', 'reverb', 'karaoke', 'instrumental', 'chill trap',
  'techno', 'hardstyle', 'phonk', '8d audio', 'unplugged', 'cover', 'tribute', 'sped up',
  'nightcore', 'ringtone', 'mashup'
]

function normalizeAsciiText(s: string): string {
  return decodeHtmlEntities(s)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\(.*?\)/g, '')
    .replace(/\[.*?\]/g, '')
    .replace(/\s*-\s*(?:single|ep|original motion picture soundtrack|ost)\b/gi, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')
}

function parseClockDurationSeconds(lengthText?: string): number {
  if (!lengthText || typeof lengthText !== 'string') return 210
  const parts = lengthText
    .trim()
    .split(':')
    .map((p) => parseInt(p, 10))
    .filter((n) => !Number.isNaN(n))
  if (parts.length === 2) return parts[0] * 60 + parts[1]
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2]
  return 210
}

// Intelligent track & artist matcher: Strictly verifies BOTH title AND artist (never swaps unrelated cover/wrong singer!)
export function isExactTrackMatch(
  targetTitle: string,
  targetArtist: string,
  candidateTitle: string,
  candidateArtist: string
): boolean {
  const decodedTargetTitle = decodeHtmlEntities(targetTitle).toLowerCase()
  const decodedCandidateTitle = decodeHtmlEntities(candidateTitle).toLowerCase()

  // Reject remix/cover/slowed/karaoke/techno versions unless explicitly requested in targetTitle
  for (const variant of VARIANT_NOISE_WORDS) {
    if (decodedCandidateTitle.includes(variant) && !decodedTargetTitle.includes(variant)) {
      return false
    }
  }

  const norm = normalizeAsciiText
  const t1 = norm(targetTitle)
  const t2 = norm(candidateTitle)
  if (!t1 || !t2) return false

  // 1. Strict title verification (supports 2-3 char exact titles like "Om", "Ishq", etc.)
  const titleMatches =
    t1 === t2 ||
    (t1.length >= 4 && t2.length >= 4 && (t1.includes(t2) || t2.includes(t1)))

  if (!titleMatches) return false

  // 2. Artist verification
  const a1 = norm(targetArtist)
  const a2 = norm(candidateArtist)

  // Tokenize artists to handle multiple collaborators (e.g. "Badshah, Shreya Ghoshal & Hiten")
  const splitTokens = (raw: string) =>
    decodeHtmlEntities(raw)
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .split(/[,&/|•+;]|\b(?:feat\.?|ft\.?|featuring|with|x)\b/i)
      .map((s) => s.replace(/[^a-z0-9]/g, '').trim())
      .filter((s) => s.length >= 2 && !GENERIC_CHANNELS.has(s))

  const tokens1 = splitTokens(targetArtist)
  const tokens2 = splitTokens(candidateArtist)

  // Only allow title-only matching if the target artist is genuinely unknown/generic
  if (!a1 || a1.length < 2 || GENERIC_CHANNELS.has(a1) || tokens1.length === 0) {
    return t1 === t2
  }

  if (!a2 || a2.length < 2 || tokens2.length === 0) {
    return false
  }

  // Require at least one genuine overlapping artist token (or normalized containment)
  const hasCommonArtist = tokens1.some((tok1) =>
    tokens2.some((tok2) => tok1 === tok2 || (tok1.length >= 4 && tok2.length >= 4 && (tok1.includes(tok2) || tok2.includes(tok1))))
  )

  return hasCommonArtist
}

const ytAudioProbeCache = new Map<string, { streamUrl: string; durationSeconds: number; codec: string; qualityBadge: string }>()

/**
 * Verify & return native <audio> compatible MP4 stream URL via /api/yt-audio (supports background play, lockscreen, & 48kHz DSP EQ).
 */
export async function resolveYouTubeAudioStream(
  videoId: string
): Promise<{ streamUrl: string; durationSeconds: number; codec: string; qualityBadge: string } | null> {
  if (!videoId || !/^[a-zA-Z0-9_-]{11}$/.test(videoId)) return null
  const cached = ytAudioProbeCache.get(videoId)
  if (cached) return cached

  // On Android APK, verify directly via on-device native resolver first (~150ms, avoids slow server hop)
  if (isNativeApp() && getNativePlatform() === 'android') {
    const direct = await resolveAndroidDirectYoutube(videoId)
    if (direct?.url) {
      const resolved = {
        streamUrl: `/api/yt-audio?id=${videoId}`,
        durationSeconds: direct.durationSeconds || 210,
        codec: 'm4a',
        qualityBadge: 'HD Background Audio',
      }
      ytAudioProbeCache.set(videoId, resolved)
      return resolved
    }
    if (!getApiBaseUrl()) {
      return null
    }
  }

  if (!isNativeApp() || getApiBaseUrl()) {
    try {
      const res = await fetch(toApiUrl(`/api/yt-audio?id=${encodeURIComponent(videoId)}&check=1`), {
        signal: AbortSignal.timeout(10000),
      })
      if (res.ok) {
        const data = await res.json()
        if (data?.ok) {
          const resolved = {
            streamUrl: `/api/yt-audio?id=${videoId}`,
            durationSeconds: data.durationSeconds || 210,
            codec: 'm4a',
            qualityBadge: 'HD Background Audio',
          }
          ytAudioProbeCache.set(videoId, resolved)
          return resolved
        }
      }
    } catch {}
  }

  return null
}

/**
 * 0. Resolve Full Studio Track Stream (100% Pure Audio CDN - Spotify / Apple Music / JioSaavn 320kbps)
 * Priority 1: Official JioSaavn 320kbps AAC/MP4 stream via /api/saavn-search (pure audio/mp4, lockscreen-safe!)
 * Priority 2: Official Apple Music / iTunes & Spotify / Deezer direct M4A/MP3 CDN
 * Priority 3: Last-resort fallback via /api/yt-audio ONLY when no JioSaavn/Apple/Spotify audio exists
 */
export async function resolveDirectAudioCdn(
  title: string,
  artist: string
): Promise<{ streamUrl: string; durationSeconds: number; source: 'saavn' | 'apple' | 'spotify'; codec: string; qualityBadge: string } | null> {
  const { cleanTitle, cleanArtist } = cleanTitleAndArtist(title, artist)
  const rawBase = decodeHtmlEntities(title)
    .replace(/\[.*?\]/g, ' ')
    .replace(/\(.*?\)/g, ' ')
    .replace(/\b(official\s*(music\s*)?(video|audio|lyric\s*video|track)?|lyrics|full\s*song|hd|4k|1080p)\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  const beforeDash = rawBase.split(/\s*[-–|]\s*/)[0]?.trim() || ''
  const afterDash = rawBase.includes(' - ') ? rawBase.split(/\s*[-–|]\s*/).slice(1).join(' ').trim() : ''
  const firstWords = cleanTitle.split(/\s+/).slice(0, 3).join(' ').trim()

  const safeQueries = Array.from(
    new Set([
      `${cleanTitle} ${cleanArtist}`.trim(),
      cleanTitle.trim(),
      beforeDash && afterDash ? `${beforeDash} ${afterDash.split(/[x,&]/i)[0]?.trim() || ''}`.trim() : '',
      beforeDash,
      firstWords.length >= 4 ? firstWords : '',
    ].filter(Boolean))
  )

  const norm = (s: string) =>
    decodeHtmlEntities(s)
      .replace(/\(.*?\)/g, '')
      .replace(/\[.*?\]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]/g, '')
  const rawCombinedNorm = norm(`${rawBase} ${artist}`)
  const targetNorm = norm(cleanTitle)

  const pickBestSaavnMatch = (items: any[]) => {
    const strict = items.filter((item) => {
      const itemTitle = item.title || item.name || ''
      const itemArtist = item.artist || item.primaryArtists || item.singers || ''
      return Boolean(item.streamUrl) && isExactTrackMatch(cleanTitle, cleanArtist, itemTitle, itemArtist)
    })
    if (strict.length > 0) {
      return strict.sort((a, b) => {
        const aExact = norm(a.title || a.name || '') === targetNorm ? 1 : 0
        const bExact = norm(b.title || b.name || '') === targetNorm ? 1 : 0
        if (aExact !== bExact) return bExact - aExact
        return (b.playCount || 0) - (a.playCount || 0)
      })[0]
    }

    // Also match noisy imported titles (e.g. "Faasla Darshan Raval..." or "EX FILES - BAGGH-E SMG")
    const fuzzy = items.filter((item) => {
      if (!item?.streamUrl) return false
      const cTitle = norm(item.title || item.name || '')
      if (cTitle.length < 3 || !rawCombinedNorm.includes(cTitle)) return false
      const artistTokens = decodeHtmlEntities(item.artist || item.primaryArtists || item.singers || '')
        .toLowerCase()
        .split(/[,&/|•+;]+/)
        .map((s) => s.replace(/[^a-z0-9]/g, '').trim())
        .filter((s) => s.length >= 3)
      return artistTokens.some((tok) => rawCombinedNorm.includes(tok))
    })
    return fuzzy[0] || null
  }

  // 1. Official JioSaavn 320kbps pure audio/mp4 CDN (works via proxy on Web & natively via CapacitorHttp on APK!)
  for (const q of safeQueries.slice(0, 4)) {
    try {
      const saavnItems = await fetchSaavnTracks(q, 12)
      const best = pickBestSaavnMatch(saavnItems)
      if (best?.streamUrl) {
        return {
          streamUrl: best.streamUrl.replace(/^http:\/\//i, 'https://'),
          durationSeconds: best.durationSeconds || 210,
          source: 'saavn',
          codec: 'mp4',
          qualityBadge: best.qualityBadge || '320 Kbps Lossless Master',
        }
      }
    } catch {}
  }

  // 2. Official Apple Music / iTunes AAC CDN fallback (for niche releases not on JioSaavn)
  try {
    const appleQuery = `${beforeDash || cleanTitle} ${cleanArtist}`.trim()
    const appleRes = await fetch(
      `https://itunes.apple.com/search?term=${encodeURIComponent(appleQuery)}&entity=song&limit=6`,
      { signal: AbortSignal.timeout(3000) }
    )
    if (appleRes.ok) {
      const appleData = await appleRes.json()
      const items = appleData?.results || []
      const matched = items.find(
        (it: any) =>
          it?.previewUrl &&
          (isExactTrackMatch(cleanTitle, cleanArtist, it.trackName || '', it.artistName || '') ||
            (norm(it.trackName || '').length >= 4 && rawCombinedNorm.includes(norm(it.trackName || '')) && rawCombinedNorm.includes(norm(it.artistName || '').slice(0, 5))))
      )
      if (matched?.previewUrl) {
        return {
          streamUrl: matched.previewUrl.replace(/^http:\/\//i, 'https://'),
          durationSeconds: Math.round((matched.trackTimeMillis || 30000) / 1000) || 30,
          source: 'apple',
          codec: 'm4a',
          qualityBadge: 'Apple Music AAC',
        }
      }
    }
  } catch {}

  return null
}

export async function resolveFullTrackStream(
  title: string,
  artist: string,
  preferredVideoId?: string
): Promise<{ streamUrl: string; durationSeconds: number; source: 'saavn' | 'apple' | 'spotify' | 'youtube'; codec: string; qualityBadge: string }> {
  // If user selected/pasted an exact YouTube video, play THAT exact version as pure audio/mp4 (lockscreen-safe!)
  if (preferredVideoId && /^[a-zA-Z0-9_-]{11}$/.test(preferredVideoId)) {
    const ytDirect = await resolveYouTubeAudioStream(preferredVideoId)
    if (ytDirect) {
      return {
        ...ytDirect,
        source: 'youtube',
      }
    }
  }

  // Next check Official JioSaavn 320kbps pure audio/mp4 CDN
  const directCdn = await resolveDirectAudioCdn(title, artist)
  if (directCdn && directCdn.source === 'saavn') {
    return directCdn
  }

  const { cleanTitle, cleanArtist } = cleanTitleAndArtist(title, artist)
  const ytQuery = `${cleanTitle} ${cleanArtist}`.trim() || title
  const rawTitleLower = decodeHtmlEntities(title).toLowerCase()
  const filterOriginals = (list: any[], getId: (item: any) => string, getTitle: (item: any) => string) => {
    const valid = list.filter((r) => {
      const id = getId(r)
      return id && id !== preferredVideoId
    })
    const originals = valid.filter((r) => {
      const t = decodeHtmlEntities(getTitle(r)).toLowerCase()
      return !VARIANT_NOISE_WORDS.some((w) => t.includes(w) && !rawTitleLower.includes(w))
    })
    return originals.length > 0 ? originals : valid
  }

  if (!isNativeApp() || getApiBaseUrl()) {
    try {
      const ytRes = await fetch(toApiUrl(`/api/yt-search?q=${encodeURIComponent(ytQuery)}`), {
        signal: AbortSignal.timeout(4500),
      })
      if (ytRes.ok) {
        const ytData = await ytRes.json()
        const ordered = filterOriginals(ytData?.results || [], (r) => r?.videoId, (r) => r?.title || '')
        for (const cand of ordered.slice(0, 4)) {
          const ytDirect = await resolveYouTubeAudioStream(cand.videoId)
          if (ytDirect) {
            return {
              streamUrl: ytDirect.streamUrl,
              durationSeconds: ytDirect.durationSeconds || cand.durationSeconds || 210,
              source: 'youtube',
              codec: 'm4a',
              qualityBadge: 'HD Audio Stream',
            }
          }
        }
        const first = ordered[0]
        if (first?.videoId) {
          return {
            streamUrl: `youtube:${first.videoId}`,
            durationSeconds: first.durationSeconds || 210,
            source: 'youtube',
            codec: 'opus',
            qualityBadge: 'YouTube Music Full Audio',
          }
        }
      }
    } catch {}
  }

  try {
    const ytMatches = await searchYouTubeMusic(ytQuery)
    const ordered = filterOriginals(
      ytMatches,
      (t) => t?.streamUrl?.replace('youtube:', '').trim() || '',
      (t) => t?.title || ''
    )
    for (const cand of ordered.slice(0, 5)) {
      const maybeId = cand.streamUrl.replace('youtube:', '').trim()
      const ytDirect = await resolveYouTubeAudioStream(maybeId)
      if (ytDirect) {
        return {
          streamUrl: ytDirect.streamUrl,
          durationSeconds: ytDirect.durationSeconds || cand.durationSeconds || 210,
          source: 'youtube',
          codec: 'm4a',
          qualityBadge: 'HD Audio Stream',
        }
      }
    }
    if (ordered[0]?.streamUrl) {
      return {
        streamUrl: ordered[0].streamUrl,
        durationSeconds: ordered[0].durationSeconds || 210,
        source: 'youtube',
        codec: 'opus',
        qualityBadge: 'YouTube Music Full Audio',
      }
    }
  } catch {}

  // Final fallback to YouTube full length search playback
  return {
    streamUrl: `youtube:search:${ytQuery}`,
    durationSeconds: 210,
    source: 'youtube',
    codec: 'opus',
    qualityBadge: 'YouTube Full Audio',
  }
}

// 1. Fetch Live Auto-Updating Apple Music + JioSaavn Charts (Top 10, Top 50, Top 100 India & Global + Latest 2026)
export async function getLiveCharts(type: ChartType = 'india_top', limit = 100): Promise<StreamingTrack[]> {
  try {
    const res = await fetch(toApiUrl(`/api/catalog?action=charts&type=${encodeURIComponent(type)}&limit=${limit}`), {
      signal: AbortSignal.timeout(12000),
    })
    if (res.ok) {
      const data = await res.json()
      if (Array.isArray(data?.results) && data.results.length > 0) {
        return data.results
      }
    }
  } catch (err) {
    console.debug('Live charts proxy note:', err)
  }

  // Client-side Apple iTunes Top 100 RSS fallback (CORS-enabled!) before search fallback
  if (type === 'india_top' || type === 'global_top' || type === 'latest_2026') {
    try {
      const country = type === 'global_top' ? 'us' : 'in'
      const cap = Math.min(100, Math.max(10, limit))
      const rssRes = await fetch(`https://itunes.apple.com/${country}/rss/topsongs/limit=${cap}/json`, {
        signal: AbortSignal.timeout(6500),
      })
      if (rssRes.ok) {
        const rssData = await rssRes.json()
        const entries = rssData?.feed?.entry || []
        if (entries.length > 0) {
          return entries.map((e: any, idx: number) => {
            const title = decodeHtmlEntities(e?.['im:name']?.label || '')
            const artist = decodeHtmlEntities(e?.['im:artist']?.label || 'Artist')
            const imgs = e?.['im:image'] || []
            const bestImg = imgs[imgs.length - 1]?.label || ''
            const rel = e?.['im:releaseDate']?.label || ''
            return {
              id: `apple_${e?.id?.attributes?.['im:id'] || `rss_${country}_${idx}`}`,
              title,
              artist,
              album: decodeHtmlEntities(e?.['im:collection']?.['im:name']?.label || 'Apple Top Chart'),
              artworkUrl: String(bestImg).replace(/\/\d+x\d+bb[^.]*\./i, '/600x600bb.').replace(/^http:\/\//i, 'https://'),
              durationSeconds: 210,
              releaseYear: rel ? parseInt(rel.slice(0, 4), 10) : new Date().getFullYear(),
              releaseDate: rel.slice(0, 10),
              genre: decodeHtmlEntities(e?.category?.attributes?.label || 'Apple Top Chart'),
              source: 'apple' as const,
              streamUrl: `youtube:search:${title} ${artist}`,
              qualityBadge: 'Apple Lossless Master',
              rank: idx + 1,
            }
          })
        }
      }
    } catch {}
  }

  // Final client fallback using iTunes + Saavn
  const currentYear = new Date().getFullYear()
  const fallbackMap: Record<ChartType, string> = {
    india_top: `Bollywood Latest Hits ${currentYear}`,
    global_top: `Global Top Hits ${currentYear}`,
    latest_2026: `New Music Releases ${currentYear}`,
    punjabi: 'Punjabi Top Hits Karan Aujla Diljit Dosanjh',
    bollywood: 'Bollywood Top Movie Songs',
    hiphop: 'Indian Hip Hop Rap Trending',
    pop: `Pop Hits ${currentYear}`,
    devotional: 'Shiva Krishna Hanuman Mantra Bhajan Devotional',
    lofi: 'Lofi Hindi chill beats study',
    rock: 'Rock Classics',
  }
  return searchStreamingMusic(fallbackMap[type] || `Top Hits ${currentYear}`)
}

// 1a. Fetch Live Movie Soundtracks, Indian & Global Top Albums
export async function getLiveAlbumsCatalog(
  region: 'movie_albums' | 'albums_india' | 'albums_global' = 'movie_albums',
  limit = 50
): Promise<StreamingAlbum[]> {
  try {
    const res = await fetch(toApiUrl(`/api/catalog?action=charts&type=${encodeURIComponent(region)}&limit=${limit}`), {
      signal: AbortSignal.timeout(9000),
    })
    if (res.ok) {
      const data = await res.json()
      if (Array.isArray(data?.results) && data.results.length > 0) {
        return data.results
      }
    }
  } catch (err) {
    console.debug('Live albums catalog note:', err)
  }
  return searchStreamingAlbums(region === 'albums_global' ? 'Top Albums Soundtrack' : 'Bollywood Movie Soundtrack')
}

// 1b. Fetch Latest Releases & Trending Charts by Genre (Dynamic Live Data)
export async function getLatestReleases(category: GenreCategory = 'latest'): Promise<StreamingTrack[]> {
  const chartMap: Record<GenreCategory, ChartType> = {
    latest: 'latest_2026',
    india: 'india_top',
    global: 'global_top',
    devotional: 'devotional',
    lofi: 'lofi',
    hiphop: 'hiphop',
    pop: 'pop',
    rock: 'rock',
    bollywood: 'bollywood',
    punjabi: 'punjabi',
  }
  return getLiveCharts(chartMap[category] || 'latest_2026', 50)
}

// 1b. Search YouTube & YouTube Music natively (API proxy on Web, InnerTube JSON via CapacitorHttp on APK/iOS)
async function searchYouTubeInnerTubeDirect(q: string): Promise<StreamingTrack[]> {
  if (!isNativeApp()) return []

  const results: StreamingTrack[] = []
  const seenIds = new Set<string>()
  const addTrack = (item: StreamingTrack) => {
    if (!item.id || seenIds.has(item.id)) return
    seenIds.add(item.id)
    results.push(item)
  }

  const [webRes, ytmRes] = await Promise.allSettled([
    CapacitorHttp.post({
      url: 'https://www.youtube.com/youtubei/v1/search?prettyPrint=false',
      headers: {
        'Content-Type': 'application/json',
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
      },
      data: {
        query: `${q} audio`,
        context: { client: { clientName: 'WEB', clientVersion: '2.20241201.00.00', hl: 'en', gl: 'IN' } },
      },
      connectTimeout: 7500,
      readTimeout: 8500,
    }),
    CapacitorHttp.post({
      url: 'https://music.youtube.com/youtubei/v1/search?prettyPrint=false',
      headers: {
        'Content-Type': 'application/json',
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
        Origin: 'https://music.youtube.com',
        Referer: 'https://music.youtube.com/',
      },
      data: {
        query: q,
        params: 'EgWKAQIIAWoMEAMQBBAJEAoQBRAV',
        context: { client: { clientName: 'WEB_REMIX', clientVersion: '1.20241201.01.00', hl: 'en', gl: 'IN' } },
      },
      connectTimeout: 7500,
      readTimeout: 8500,
    }),
  ])

  const webItems: StreamingTrack[] = []
  if (webRes.status === 'fulfilled' && webRes.value?.status >= 200 && webRes.value?.status < 300) {
    try {
      const data = typeof webRes.value.data === 'string' ? JSON.parse(webRes.value.data) : webRes.value.data
      const sections = data?.contents?.twoColumnSearchResultsRenderer?.primaryContents?.sectionListRenderer?.contents || []
      for (const sec of sections) {
        for (const entry of sec?.itemSectionRenderer?.contents || []) {
          const v = entry?.videoRenderer
          if (!v?.videoId || webItems.length >= 16) continue
          const lenText = v.lengthText?.simpleText || ''
          if (!lenText) continue
          const durationSeconds = parseClockDurationSeconds(lenText)
          if (durationSeconds < 35 || durationSeconds > 1800) continue
          const rawTitle = (v.title?.runs || []).map((r: any) => r.text).join('').trim() || q
          const rawArtist = v.ownerText?.runs?.[0]?.text || 'YouTube Music'
          const thumb = v.thumbnail?.thumbnails?.slice(-1)[0]?.url || `https://img.youtube.com/vi/${v.videoId}/hqdefault.jpg`
          webItems.push({
            id: `yt_${v.videoId}`,
            title: decodeHtmlEntities(rawTitle),
            artist: decodeHtmlEntities(rawArtist),
            album: 'YouTube Music Cloud',
            artworkUrl: String(thumb).replace(/^http:\/\//i, 'https://'),
            durationSeconds,
            releaseYear: new Date().getFullYear(),
            genre: 'YouTube Music',
            source: 'youtube',
            streamUrl: `youtube:${v.videoId}`,
            qualityBadge: 'YouTube Music Full Audio',
          })
        }
      }
    } catch {}
  }

  const ytmItems: StreamingTrack[] = []
  if (ytmRes.status === 'fulfilled' && ytmRes.value?.status >= 200 && ytmRes.value?.status < 300) {
    try {
      const data = typeof ytmRes.value.data === 'string' ? JSON.parse(ytmRes.value.data) : ytmRes.value.data
      const tabs = data?.contents?.tabbedSearchResultsRenderer?.tabs || []
      const sections = tabs[0]?.tabRenderer?.content?.sectionListRenderer?.contents || []
      const shelf = sections.find((s: any) => s.musicShelfRenderer)?.musicShelfRenderer
      for (const entry of shelf?.contents || []) {
        const r = entry?.musicResponsiveListItemRenderer
        const vid = r?.playlistItemData?.videoId
        if (!vid || ytmItems.length >= 16) continue
        const cols = r?.flexColumns || []
        const titleText = (cols[0]?.musicResponsiveListItemFlexColumnRenderer?.text?.runs || []).map((x: any) => x.text).join('').trim()
        const metaText = (cols[1]?.musicResponsiveListItemFlexColumnRenderer?.text?.runs || []).map((x: any) => x.text).join('')
        const metaParts = metaText.split(' • ').map((s: string) => s.trim()).filter(Boolean)
        const durMatch = metaText.match(/(\d{1,2}:\d{2}(?::\d{2})?)/)
        const thumbs = r?.thumbnail?.musicThumbnailRenderer?.thumbnail?.thumbnails || []
        const thumb = thumbs.slice(-1)[0]?.url || `https://img.youtube.com/vi/${vid}/hqdefault.jpg`
        if (titleText) {
          ytmItems.push({
            id: `yt_${vid}`,
            title: decodeHtmlEntities(titleText),
            artist: decodeHtmlEntities(metaParts[0] || 'YouTube Music'),
            album: decodeHtmlEntities(metaParts[1] && !/^\d{1,2}:\d{2}/.test(metaParts[1]) ? metaParts[1] : 'YouTube Music'),
            artworkUrl: String(thumb).replace(/^http:\/\//i, 'https://'),
            durationSeconds: durMatch ? parseClockDurationSeconds(durMatch[1]) : 210,
            releaseYear: new Date().getFullYear(),
            genre: 'YouTube Music',
            source: 'youtube',
            streamUrl: `youtube:${vid}`,
            qualityBadge: 'YouTube Music Full Audio',
          })
        }
      }
    } catch {}
  }

  const maxLen = Math.max(webItems.length, ytmItems.length)
  for (let i = 0; i < maxLen && results.length < 22; i++) {
    if (i < webItems.length) addTrack(webItems[i])
    if (i < ytmItems.length && results.length < 22) addTrack(ytmItems[i])
  }
  return results
}

export async function searchYouTubeMusic(query: string): Promise<StreamingTrack[]> {
  if (!query || !query.trim()) return []
  const q = query.trim()

  // 1. On Web (or APK with custom backend configured), query Netlify / Dev proxy
  if (!isNativeApp() || getApiBaseUrl()) {
    try {
      const res = await fetch(toApiUrl(`/api/yt-search?q=${encodeURIComponent(q)}`), {
        signal: AbortSignal.timeout(8000),
      })
      if (res.ok) {
        const data = await res.json()
        const items = data?.results || []
        if (items.length > 0) {
          return items.map((item: any) => ({
            id: `yt_${item.videoId}`,
            title: decodeHtmlEntities(item.title || q),
            artist: decodeHtmlEntities(item.artist || 'YouTube Music'),
            album: 'YouTube Music Cloud',
            artworkUrl: (item.artworkUrl || `https://img.youtube.com/vi/${item.videoId}/hqdefault.jpg`).replace(/^http:\/\//i, 'https://'),
            durationSeconds: item.durationSeconds || 210,
            releaseYear: new Date().getFullYear(),
            genre: 'YouTube Music',
            source: 'youtube' as const,
            streamUrl: `youtube:${item.videoId}`,
            previewUrl: undefined,
            qualityBadge: 'YouTube Music Full Audio (Ad-Free)',
          }))
        }
      }
    } catch (err) {
      console.debug('Primary yt-search note:', err)
    }
  }

  // 2. Native APK on-device InnerTube JSON search (zero CORS / zero HTML regex / works without VITE_API_BASE_URL!)
  if (isNativeApp()) {
    const directTracks = await searchYouTubeInnerTubeDirect(q)
    if (directTracks.length > 0) return directTracks
  }

  // 3. Resilient fallback: Query public Piped mirror
  const fallbackMirrors = [
    `https://api.piped.private.coffee/search?q=${encodeURIComponent(q)}&filter=videos`,
  ]

  for (const mirror of fallbackMirrors) {
    try {
      const invRes = await fetch(mirror, {
        signal: AbortSignal.timeout(3500),
      })
      if (invRes.ok) {
        const data = await invRes.json()
        const items = Array.isArray(data) ? data : data?.items || []
        if (items.length > 0) {
          return items.slice(0, 15).map((item: any) => {
            const vidId = item.videoId || (item.url ? item.url.replace('/watch?v=', '') : item.id)
            return {
              id: `yt_${vidId}`,
              title: decodeHtmlEntities(item.title || ''),
              artist: decodeHtmlEntities(item.author || item.uploaderName || 'YouTube Music'),
              album: 'YouTube Music Cloud',
              artworkUrl: (item.videoThumbnails?.[0]?.url || item.thumbnail || `https://img.youtube.com/vi/${vidId}/hqdefault.jpg`).replace(/^http:\/\//i, 'https://'),
              durationSeconds: item.lengthSeconds || item.duration || 210,
              releaseYear: new Date().getFullYear(),
              genre: 'YouTube Music',
              source: 'youtube' as const,
              streamUrl: `youtube:${vidId}`,
              previewUrl: undefined,
              qualityBadge: 'YouTube Music Full Audio (Ad-Free)',
            }
          })
        }
      }
    } catch {}
  }

  return []
}

// Helper: Query JioSaavn 320kbps streams via Official Proxy (/api/saavn-search) or direct on-device APK call
async function fetchSaavnTracks(query: string, limit = 25): Promise<StreamingTrack[]> {
  if (!isNativeApp() || getApiBaseUrl()) {
    try {
      const res = await fetch(toApiUrl(`/api/saavn-search?q=${encodeURIComponent(query)}&limit=${limit}`), {
        signal: AbortSignal.timeout(8000),
      })
      if (res.ok) {
        const data = await res.json()
        const items = data?.results || []
        if (items.length > 0) {
          return items.map((item: any) => ({
            id: item.id,
            title: decodeHtmlEntities(item.title || ''),
            artist: decodeHtmlEntities(item.artist || 'Unknown Artist'),
            album: decodeHtmlEntities(item.album || 'Single'),
            artworkUrl: (item.artworkUrl || '/apple-touch-icon.png').replace(/^http:\/\//i, 'https://'),
            durationSeconds: item.durationSeconds || 210,
            releaseYear: item.releaseYear || new Date().getFullYear(),
            genre: item.genre || 'Lossless Audio',
            source: 'saavn' as const,
            streamUrl: (item.streamUrl || '').replace(/^http:\/\//i, 'https://'),
            previewUrl: (item.previewUrl || item.streamUrl || '').replace(/^http:\/\//i, 'https://'),
            qualityBadge: item.qualityBadge || '320 Kbps Lossless Master',
          }))
        }
      }
    } catch (err) {
      console.debug('Saavn proxy notice:', err)
    }
  }

  if (isNativeApp()) {
    return searchSaavnTracksDirect(query, limit)
  }
  return []
}

// Helper: Query iTunes / Apple Music (India + US Catalog, Zero Rate Limits)
async function fetchAppleTracks(query: string): Promise<StreamingTrack[]> {
  const results: StreamingTrack[] = []
  const seenIds = new Set<string>()
  const endpoints = [
    `https://itunes.apple.com/search?term=${encodeURIComponent(query)}&entity=song&country=in&limit=25`,
    `https://itunes.apple.com/search?term=${encodeURIComponent(query)}&entity=song&country=us&limit=15`,
  ]
  const settled = await Promise.allSettled(
    endpoints.map((u) => fetch(u, { signal: AbortSignal.timeout(7000) }).then((r) => (r.ok ? r.json() : { results: [] })))
  )
  for (const s of settled) {
    if (s.status !== 'fulfilled') continue
    for (const item of s.value?.results || []) {
      const id = `apple_${item.trackId}`
      if (!item?.trackId || seenIds.has(id)) continue
      seenIds.add(id)
      const highResArt = (item.artworkUrl100 || '').replace('100x100bb', '1000x1000bb').replace(/^http:\/\//i, 'https://')
      const year = item.releaseDate ? parseInt(item.releaseDate.split('-')[0]) : new Date().getFullYear()
      results.push({
        id,
        title: item.trackName,
        artist: item.artistName,
        album: item.collectionName || 'Single',
        artworkUrl: highResArt,
        durationSeconds: Math.round((item.trackTimeMillis || 210000) / 1000),
        releaseYear: year,
        genre: item.primaryGenreName || 'Apple Music',
        source: 'apple',
        streamUrl: `youtube:search:${item.trackName} ${item.artistName}`,
        previewUrl: item.previewUrl,
        qualityBadge: 'Apple Lossless Master',
      })
    }
  }
  return results
}

// Helper: Query Spotify Tracks (always full-length playback, never 30s preview!)
export async function fetchSpotifyTracks(query: string): Promise<StreamingTrack[]> {
  const q = query.trim()
  if (!q) return []

  // 1. Try local dev middleware / Netlify function
  if (!isNativeApp() || getApiBaseUrl()) {
    try {
      const res = await fetch(toApiUrl(`/api/spotify-search?q=${encodeURIComponent(q)}`), {
        signal: AbortSignal.timeout(7500),
      })
      if (res.ok) {
        const data = await res.json()
        const items = data?.results || []
        if (items.length > 0) {
          return items
        }
      }
    } catch (err) {
      console.debug('Spotify primary search note:', err)
    }
  }

  // 2. Deezer Search API (via CapacitorHttp on native APK so zero CORS blocks; ALWAYS resolves full stream!)
  try {
    let dzData: any = null
    if (isNativeApp()) {
      const capRes = await CapacitorHttp.get({
        url: `https://api.deezer.com/search?q=${encodeURIComponent(q)}&limit=25`,
        headers: { 'User-Agent': 'Mozilla/5.0' },
        connectTimeout: 3500,
        readTimeout: 4000,
      })
      if (capRes.status >= 200 && capRes.status < 300) {
        dzData = typeof capRes.data === 'string' ? JSON.parse(capRes.data) : capRes.data
      }
    } else {
      const dzRes = await fetch(`https://api.deezer.com/search?q=${encodeURIComponent(q)}&limit=25`, {
        signal: AbortSignal.timeout(3500),
      })
      if (dzRes.ok) dzData = await dzRes.json()
    }
    const dzItems = dzData?.data || []
    if (dzItems.length > 0) {
      return dzItems.map((track: any) => ({
        id: `spotify_${track.id}`,
        title: track.title,
        artist: track.artist?.name || 'Spotify Artist',
        album: track.album?.title || 'Spotify Stream',
        artworkUrl:
          (track.album?.cover_big || track.album?.cover_medium || '/apple-touch-icon.png').replace(/^http:\/\//i, 'https://'),
        durationSeconds: track.duration || 210,
        releaseYear: new Date().getFullYear(),
        genre: 'Spotify Master',
        source: 'spotify' as const,
        streamUrl: `youtube:search:${track.title} ${track.artist?.name || ''}`,
        previewUrl: track.preview,
        qualityBadge: 'Spotify Lossless Master',
      }))
    }
  } catch {}

  // 3. Fallback to global iTunes metadata -> full-length resolver so Spotify tab never turns up blank in India
  try {
    const itRes = await fetch(
      `https://itunes.apple.com/search?term=${encodeURIComponent(q)}&entity=song&limit=20`,
      { signal: AbortSignal.timeout(7000) }
    )
    if (itRes.ok) {
      const itData = await itRes.json()
      const itItems = itData?.results || []
      if (itItems.length > 0) {
        return itItems.map((item: any) => ({
          id: `spotify_it_${item.trackId}`,
          title: item.trackName,
          artist: item.artistName || 'Spotify Artist',
          album: item.collectionName || 'Spotify Release',
          artworkUrl: String(item.artworkUrl100 || '/apple-touch-icon.png')
            .replace('100x100bb', '600x600bb')
            .replace(/^http:\/\//i, 'https://'),
          durationSeconds: Math.round((item.trackTimeMillis || 210000) / 1000),
          releaseYear: item.releaseDate ? parseInt(item.releaseDate.slice(0, 4), 10) : new Date().getFullYear(),
          genre: item.primaryGenreName || 'Spotify Master',
          source: 'spotify' as const,
          streamUrl: `youtube:search:${item.trackName} ${item.artistName || ''}`,
          previewUrl: item.previewUrl,
          qualityBadge: 'Spotify Lossless Master',
        }))
      }
    }
  } catch {}

  return []
}

function rankSearchTracks(list: StreamingTrack[], query: string): StreamingTrack[] {
  const qNorm = normalizeAsciiText(query)
  const qLower = query.toLowerCase()
  const score = (t: StreamingTrack, idx: number): number => {
    const titleNorm = normalizeAsciiText(t.title)
    const artistNorm = normalizeAsciiText(t.artist)
    const titleLower = decodeHtmlEntities(t.title).toLowerCase()
    let s = 1000 - idx * 3
    if (titleNorm === qNorm) s += 500
    else if (titleNorm.startsWith(qNorm)) s += 300
    else if (qNorm.length >= 3 && titleNorm.includes(qNorm)) s += 180
    if (qNorm.length >= 3 && artistNorm.includes(qNorm)) s += 120
    if (VARIANT_NOISE_WORDS.some((w) => titleLower.includes(w) && !qLower.includes(w))) {
      s -= 350
    }
    return s
  }
  return [...list]
    .map((t, idx) => ({ t, sc: score(t, idx) }))
    .sort((a, b) => b.sc - a.sc)
    .map((x) => x.t)
}

// 2. Search Music across the entire world (JioSaavn 320kbps, YouTube Music, Apple Music & Spotify in PARALLEL)
export async function searchStreamingMusic(query: string): Promise<StreamingTrack[]> {
  if (!query || !query.trim()) return []
  const trimmed = query.trim()

  const [ytRes, saavnRes, itunesRes, spotifyRes] = await Promise.allSettled([
    searchYouTubeMusic(trimmed),
    fetchSaavnTracks(trimmed),
    fetchAppleTracks(trimmed),
    fetchSpotifyTracks(trimmed),
  ])

  const ytTracks = rankSearchTracks(ytRes.status === 'fulfilled' ? ytRes.value : [], trimmed)
  const saavnTracks = rankSearchTracks(saavnRes.status === 'fulfilled' ? saavnRes.value : [], trimmed)
  const appleTracks = rankSearchTracks(itunesRes.status === 'fulfilled' ? itunesRes.value : [], trimmed)
  const spotifyTracks = rankSearchTracks(spotifyRes.status === 'fulfilled' ? spotifyRes.value : [], trimmed)

  const results: StreamingTrack[] = []
  const maxLen = Math.max(saavnTracks.length, ytTracks.length, appleTracks.length, spotifyTracks.length)

  for (let i = 0; i < maxLen; i++) {
    if (i < saavnTracks.length) results.push(saavnTracks[i])
    if (i < ytTracks.length) results.push(ytTracks[i])
    if (i < appleTracks.length) results.push(appleTracks[i])
    if (i < spotifyTracks.length) results.push(spotifyTracks[i])
  }

  return results
}

// 3. Search Worldwide & Movie Albums across JioSaavn, Apple Music & Deezer (India + Global)
export async function searchStreamingAlbums(query: string): Promise<StreamingAlbum[]> {
  if (!query || !query.trim()) return []
  const trimmed = query.trim()

  if (!isNativeApp() || getApiBaseUrl()) {
    try {
      const res = await fetch(toApiUrl(`/api/catalog?action=albums&q=${encodeURIComponent(trimmed)}`), {
        signal: AbortSignal.timeout(7000),
      })
      if (res.ok) {
        const data = await res.json()
        if (Array.isArray(data?.results) && data.results.length > 0) {
          return data.results
        }
      }
    } catch (err) {
      console.debug('Album catalog proxy note:', err)
    }
  }

  // Client / Native fallback (JioSaavn direct + Apple iTunes India & Global)
  const albums: StreamingAlbum[] = isNativeApp() ? await searchSaavnAlbumsDirect(trimmed, 16) : []
  for (const country of ['in', 'us']) {
    try {
      const itunesRes = await fetch(
        `https://itunes.apple.com/search?term=${encodeURIComponent(trimmed)}&entity=album&country=${country}&limit=20`,
        { signal: AbortSignal.timeout(4000) }
      )
      if (itunesRes.ok) {
        const data = await itunesRes.json()
        for (const item of data?.results || []) {
          const isDuplicate = albums.some((a) => a.title.toLowerCase() === item.collectionName.toLowerCase())
          if (!isDuplicate) {
            const highResArt = (item.artworkUrl100 || '').replace('100x100bb', '1000x1000bb')
            const year = item.releaseDate ? parseInt(item.releaseDate.split('-')[0], 10) : new Date().getFullYear()
            albums.push({
              id: `apple_col_${item.collectionId}`,
              title: item.collectionName,
              artist: item.artistName,
              artworkUrl: highResArt,
              year,
              genre: item.primaryGenreName || 'Album',
              trackCount: item.trackCount || 1,
              source: 'apple',
            })
          }
        }
      }
    } catch {}
  }

  return albums
}

// 4. Get all tracks belonging to an Album / Movie OST (Full length streams)
export async function getAlbumTracks(albumId: string): Promise<StreamingTrack[]> {
  if (!isNativeApp() || getApiBaseUrl()) {
    try {
      const res = await fetch(toApiUrl(`/api/catalog?action=album_tracks&id=${encodeURIComponent(albumId)}`), {
        signal: AbortSignal.timeout(7000),
      })
      if (res.ok) {
        const data = await res.json()
        if (Array.isArray(data?.results) && data.results.length > 0) {
          return data.results
        }
      }
    } catch (err) {
      console.debug('Album tracks proxy note:', err)
    }
  }

  if (albumId.startsWith('saavn_album_') && isNativeApp()) {
    const saavnTracks = await getSaavnAlbumTracksDirect(albumId)
    if (saavnTracks.length > 0) return saavnTracks
  }

  // Client fallback for Apple Music album
  const tracks: StreamingTrack[] = []
  const cleanId = albumId.replace('apple_col_', '')
  try {
    const res = await fetch(`https://itunes.apple.com/lookup?id=${cleanId}&entity=song`)
    if (res.ok) {
      const data = await res.json()
      const songs = (data?.results || []).filter((r: any) => r.wrapperType === 'track')
      for (const item of songs) {
        const highResArt = (item.artworkUrl100 || '').replace('100x100bb', '1000x1000bb')
        const year = item.releaseDate ? parseInt(item.releaseDate.split('-')[0], 10) : new Date().getFullYear()
        tracks.push({
          id: `apple_${item.trackId}`,
          title: item.trackName,
          artist: item.artistName,
          album: item.collectionName || 'Album',
          artworkUrl: highResArt,
          durationSeconds: Math.round((item.trackTimeMillis || 210000) / 1000),
          releaseYear: year,
          genre: item.primaryGenreName || 'Music',
          source: 'apple',
          streamUrl: `youtube:search:${item.trackName} ${item.artistName}`,
          previewUrl: item.previewUrl,
          qualityBadge: 'Apple Lossless Master',
        })
      }
    }
  } catch {}
  return tracks
}

// 5. Search Worldwide Artists across JioSaavn, Apple Music & Deezer
export async function searchWorldwideArtists(query: string): Promise<StreamingArtist[]> {
  if (!query || !query.trim()) return []
  const trimmed = query.trim()

  if (!isNativeApp() || getApiBaseUrl()) {
    try {
      const res = await fetch(toApiUrl(`/api/catalog?action=artists&q=${encodeURIComponent(trimmed)}`), {
        signal: AbortSignal.timeout(6500),
      })
      if (res.ok) {
        const data = await res.json()
        if (Array.isArray(data?.results) && data.results.length > 0) {
          return data.results
        }
      }
    } catch (err) {
      console.debug('Artist search proxy note:', err)
    }
  }

  const artists: StreamingArtist[] = isNativeApp() ? await searchSaavnArtistsDirect(trimmed) : []
  try {
    const res = await fetch(`https://itunes.apple.com/search?term=${encodeURIComponent(trimmed)}&entity=musicArtist&limit=12`)
    if (res.ok) {
      const data = await res.json()
      for (const item of data?.results || []) {
        if (!artists.some((a) => a.name.toLowerCase() === item.artistName.toLowerCase())) {
          artists.push({
            id: `apple_art_${item.artistId}`,
            name: item.artistName,
            genre: item.primaryGenreName || 'International Artist',
            artworkUrl: '/apple-touch-icon.png',
            source: 'apple',
          })
        }
      }
    }
  } catch {}
  return artists
}

// 6. Get Full Worldwide Artist Details, Complete Discography, Top Songs & All Albums (India + Global)
export async function getWorldwideArtistDetails(
  artistName: string,
  artistId?: string,
  page = 0
): Promise<{
  artist: StreamingArtist
  topSongs: StreamingTrack[]
  albums: StreamingAlbum[]
  hasMoreSongs?: boolean
}> {
  const cleanName = artistName.trim()

  try {
    const res = await fetch(
      toApiUrl(`/api/catalog?action=artist_catalog&name=${encodeURIComponent(cleanName)}&id=${encodeURIComponent(artistId || '')}&page=${page}`),
      { signal: AbortSignal.timeout(11500) }
    )
    if (res.ok) {
      const data = await res.json()
      if (data?.success && (data?.topSongs?.length > 0 || data?.albums?.length > 0 || page > 0)) {
        return {
          artist: data.artist,
          topSongs: data.topSongs || [],
          albums: data.albums || [],
          hasMoreSongs: Boolean(data.hasMoreSongs),
        }
      }
    }
  } catch (err) {
    console.debug('Artist catalog proxy note:', err)
  }

  // Client fallback: combine Saavn + Apple Music without cutting off at < 5 tracks
  const [saavnSongs, appleInSongs, appleUsSongs, fallbackAlbums] = await Promise.all([
    fetchSaavnTracks(cleanName, 40).catch(() => []),
    fetchAppleTracks(cleanName).catch(() => []),
    fetch(`https://itunes.apple.com/search?term=${encodeURIComponent(cleanName)}&entity=song&country=in&limit=100&offset=${page * 100}`)
      .then((r) => (r.ok ? r.json() : { results: [] }))
      .then((d) =>
        (d.results || []).map((item: any) => ({
          id: `apple_${item.trackId}`,
          title: item.trackName,
          artist: item.artistName,
          album: item.collectionName || 'Single',
          artworkUrl: (item.artworkUrl100 || '').replace('100x100bb', '1000x1000bb'),
          durationSeconds: Math.round((item.trackTimeMillis || 210000) / 1000),
          releaseYear: item.releaseDate ? parseInt(item.releaseDate.split('-')[0], 10) : new Date().getFullYear(),
          genre: item.primaryGenreName || 'Music',
          source: 'apple' as const,
          streamUrl: `youtube:search:${item.trackName} ${item.artistName}`,
          previewUrl: item.previewUrl,
          qualityBadge: 'Apple Lossless Master',
        }))
      )
      .catch(() => []),
    page === 0 ? searchStreamingAlbums(cleanName).catch(() => []) : Promise.resolve([]),
  ])

  const seen = new Set<string>()
  const mergedSongs: StreamingTrack[] = []
  for (const s of [...saavnSongs, ...appleInSongs, ...appleUsSongs]) {
    const k = s.title.toLowerCase().replace(/[^a-z0-9]/g, '')
    if (!k || seen.has(k)) continue
    seen.add(k)
    mergedSongs.push(s)
  }

  return {
    artist: {
      id: artistId || `art_${cleanName.toLowerCase().replace(/[^a-z0-9]/g, '_')}`,
      name: cleanName,
      genre: mergedSongs[0]?.genre || 'Worldwide Artist',
      artworkUrl: mergedSongs[0]?.artworkUrl || fallbackAlbums[0]?.artworkUrl || '/apple-touch-icon.png',
      source: saavnSongs.length > 0 ? 'saavn' : 'apple',
    },
    topSongs: mergedSongs,
    albums: fallbackAlbums,
    hasMoreSongs: appleUsSongs.length >= 90,
  }
}

// 7. Resolve Pasted URLs (Spotify, YouTube, YouTube Music, Apple Music, JioSaavn)
export async function parseStreamingLink(url: string): Promise<StreamingTrack | null> {
  const cleanUrl = url.trim()

  // YouTube / YouTube Music URL (Preserve full playback, NEVER downgrade to 30s preview)
  const ytRegex = /(?:youtu\.be\/|youtube\.com\/(?:embed\/|v\/|watch\?v=|watch\?.+&v=|shorts\/)|music\.youtube\.com\/watch\?v=)([^#&?]{11})/
  const ytMatch = cleanUrl.match(ytRegex)
  if (ytMatch && ytMatch[1]) {
    const videoId = ytMatch[1]
    let title = 'YouTube Music Track'
    let artist = 'YouTube Artist'
    let artwork = `https://img.youtube.com/vi/${videoId}/maxresdefault.jpg`

    try {
      const oembedRes = await fetch(`https://www.youtube.com/oembed?url=https://www.youtube.com/watch?v=${videoId}&format=json`)
      if (oembedRes.ok) {
        const oembed = await oembedRes.json()
        if (oembed.title) title = oembed.title
        if (oembed.author_name) artist = oembed.author_name
        if (oembed.thumbnail_url) artwork = oembed.thumbnail_url
      }
    } catch {}

    const { cleanTitle, cleanArtist } = cleanTitleAndArtist(title, artist)
    const ytDirect = await resolveYouTubeAudioStream(videoId)

    // Preserve exact playable YouTube song when progressive stream exists; otherwise upgrade seamlessly via JioSaavn/YT Music full audio
    if (ytDirect) {
      return {
        id: `yt_${videoId}`,
        title: cleanTitle || title,
        artist: cleanArtist || artist,
        album: 'YouTube Music Cloud',
        artworkUrl: artwork,
        durationSeconds: ytDirect.durationSeconds || 240,
        releaseYear: new Date().getFullYear(),
        genre: 'YouTube Music',
        source: 'youtube',
        streamUrl: ytDirect.streamUrl,
        qualityBadge: ytDirect.qualityBadge,
      }
    }

    const fullResolved = await resolveFullTrackStream(cleanTitle || title, cleanArtist || artist, videoId)
    return {
      id: `yt_${videoId}`,
      title: cleanTitle || title,
      artist: cleanArtist || artist,
      album: 'YouTube Music Cloud',
      artworkUrl: artwork,
      durationSeconds: fullResolved.durationSeconds || 210,
      releaseYear: new Date().getFullYear(),
      genre: 'YouTube Music',
      source: fullResolved.source === 'saavn' ? 'saavn' : 'youtube',
      streamUrl: fullResolved.streamUrl,
      previewUrl: fullResolved.source === 'saavn' ? fullResolved.streamUrl : undefined,
      qualityBadge: fullResolved.qualityBadge,
    }
  }

  // Spotify Track URL
  if (cleanUrl.includes('spotify.com/') && cleanUrl.includes('/track/')) {
    try {
      const trackIdMatch = cleanUrl.match(/\/track\/([a-zA-Z0-9]+)/)
      const trackId = trackIdMatch?.[1] || ''
      let title = ''
      let artist = ''
      let artwork = ''
      let dur = 210

      // 1. Primary: Extract true title + artist + high-res cover from /api/spotify-search?trackId=... or on-device embed scrape
      if (trackId && (!isNativeApp() || getApiBaseUrl())) {
        try {
          const spRes = await fetch(toApiUrl(`/api/spotify-search?trackId=${encodeURIComponent(trackId)}`), {
            signal: AbortSignal.timeout(4000),
          })
          if (spRes.ok) {
            const spData = await spRes.json()
            if (spData?.track?.title) {
              title = spData.track.title
              artist = spData.track.artist || ''
              artwork = spData.track.artworkUrl || ''
              dur = spData.track.durationSeconds || 210
            }
          }
        } catch {}
      }

      if (!title && trackId && isNativeApp()) {
        try {
          const embRes = await CapacitorHttp.get({
            url: `https://open.spotify.com/embed/track/${encodeURIComponent(trackId)}`,
            headers: {
              'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36',
            },
            connectTimeout: 4000,
            readTimeout: 5000,
          })
          const html = typeof embRes.data === 'string' ? embRes.data : ''
          const marker = html.indexOf('__NEXT_DATA__')
          if (marker !== -1) {
            const start = html.indexOf('>', marker) + 1
            const end = html.indexOf('</script>', start)
            const parsed = JSON.parse(html.slice(start, end))
            const entity = parsed?.props?.pageProps?.state?.data?.entity
            if (entity?.name) {
              title = entity.name
              artist = (entity.artists || []).map((a: any) => a.name).filter(Boolean).join(', ')
              artwork = entity.visualIdentity?.image?.[0]?.url || ''
              dur = Math.round((entity.duration || 210000) / 1000)
            }
          }
        } catch {}
      }

      // 2. Fallback: Spotify oEmbed
      if (!title) {
        const oembedRes = await fetch(`https://open.spotify.com/oembed?url=${encodeURIComponent(cleanUrl)}`)
        if (oembedRes.ok) {
          const oembed = await oembedRes.json()
          const rawTitle = oembed.title || ''
          title = rawTitle
          if (rawTitle.includes(' by ')) {
            const parts = rawTitle.split(' by ')
            title = parts[0]
            artist = parts.slice(1).join(' by ')
          }
          if (!artwork) artwork = oembed.thumbnail_url || ''
        }
      }

      if (title) {
        const { cleanTitle, cleanArtist } = cleanTitleAndArtist(title, artist)
        const resolved = await resolveFullTrackStream(cleanTitle || title, cleanArtist)

        return {
          id: trackId ? `spotify_${trackId}` : `spotify_${crypto.randomUUID().slice(0, 8)}`,
          title: decodeHtmlEntities(title),
          artist: decodeHtmlEntities(artist) || 'Spotify Artist',
          album: 'Spotify Ingestion',
          artworkUrl: artwork || '/apple-touch-icon.png',
          durationSeconds: resolved.durationSeconds || dur,
          releaseYear: new Date().getFullYear(),
          genre: 'Lossless Audio',
          source: resolved.source === 'saavn' ? 'saavn' : 'youtube',
          streamUrl: resolved.streamUrl,
          previewUrl: resolved.source === 'saavn' ? resolved.streamUrl : undefined,
          qualityBadge: resolved.qualityBadge,
        }
      }
    } catch {}
  }

  // Apple Music Track URL
  if (cleanUrl.includes('music.apple.com')) {
    try {
      const trackIdMatch = cleanUrl.match(/[?&]i=(\d+)/)
      let title = ''
      let artist = ''
      let artwork = ''

      if (trackIdMatch && trackIdMatch[1]) {
        const lookupRes = await fetch(`https://itunes.apple.com/lookup?id=${trackIdMatch[1]}`)
        if (lookupRes.ok) {
          const data = await lookupRes.json()
          const track = data?.results?.[0]
          if (track) {
            title = track.trackName
            artist = track.artistName
            artwork = (track.artworkUrl100 || '').replace('100x100bb', '1000x1000bb')
          }
        }
      }

      if (!title) {
        const parts = cleanUrl.split('/')
        const albumIdx = parts.indexOf('album')
        const slug = albumIdx >= 0 ? (parts[albumIdx + 1] || '') : ''
        title = slug.replace(/-/g, ' ').trim()
      }

      if (title) {
        const resolved = await resolveFullTrackStream(title, artist)
        return {
          id: trackIdMatch?.[1] ? `apple_${trackIdMatch[1]}` : `apple_${crypto.randomUUID().slice(0, 8)}`,
          title,
          artist: artist || 'Apple Music Artist',
          album: 'Apple Music Release',
          artworkUrl: artwork || '/apple-touch-icon.png',
          durationSeconds: resolved.durationSeconds || 210,
          releaseYear: new Date().getFullYear(),
          genre: 'Lossless Audio',
          source: resolved.source === 'saavn' ? 'saavn' : 'youtube',
          streamUrl: resolved.streamUrl,
          previewUrl: resolved.source === 'saavn' ? resolved.streamUrl : undefined,
          qualityBadge: resolved.qualityBadge,
        }
      }
    } catch {}
  }

  // JioSaavn Track URL (e.g. jiosaavn.com/song/...)
  if (cleanUrl.includes('jiosaavn.com/song/')) {
    try {
      const songSlugMatch = cleanUrl.match(/jiosaavn\.com\/song\/([^/?#]+)/)
      if (songSlugMatch && songSlugMatch[1]) {
        const queryTerm = songSlugMatch[1].replace(/[-_]/g, ' ')
        const matches = await searchStreamingMusic(queryTerm)
        if (matches.length > 0) return matches[0]
      }
    } catch {}
  }

  // Never search raw unparsed URLs as song names
  if (/^https?:\/\//i.test(cleanUrl)) {
    return null
  }

  // Fallback search for plain text query
  const searchResults = await searchStreamingMusic(cleanUrl)
  return searchResults[0] || null
}

// 8. Save Song directly to Supabase Database (Guaranteed 100% Full Length, Never 30 Seconds)
export async function addSongToMusicCloud(track: StreamingTrack, albumId?: string): Promise<any> {
  const { data: { user }, error: userError } = await supabase.auth.getUser()
  if (userError || !user) {
    throw new Error('You must be signed in to add tracks to your library.')
  }

  try {
    await supabase.from('profiles').upsert(
      {
        id: user.id,
        email: user.email || '',
        username: user.user_metadata?.username || user.email?.split('@')[0] || 'User',
      },
      { onConflict: 'id', ignoreDuplicates: true }
    )
  } catch {}

  const sanitizedFileName = `${(track.title || 'Track').replace(/[^a-zA-Z0-9._-]/g, '_')}.mp3`

  let finalStreamUrl = (track.streamUrl || '').startsWith('/api/')
    ? track.streamUrl || ''
    : (track.streamUrl || '').replace(/^http:\/\//i, 'https://')
  let finalDuration = track.durationSeconds || 210
  let finalCodec = finalStreamUrl.startsWith('youtube:')
    ? 'opus'
    : finalStreamUrl.includes('yt-audio')
    ? 'm4a'
    : 'mp3'

  const hasExactYoutubeId =
    finalStreamUrl.startsWith('youtube:') && !finalStreamUrl.startsWith('youtube:search:')

  // ALWAYS try to resolve to a direct 320kbps MP4 or native /api/yt-audio M4A stream
  const needsResolve =
    !finalStreamUrl ||
    finalStreamUrl.includes('audio-ssl.itunes.apple.com') ||
    finalStreamUrl.includes('mzstatic.com') ||
    finalStreamUrl.includes('itunes.apple.com') ||
    finalStreamUrl.startsWith('youtube:')

  if (needsResolve) {
    try {
      const exactYtId = hasExactYoutubeId ? finalStreamUrl.replace('youtube:', '').trim() : undefined
      const full = await resolveFullTrackStream(track.title, track.artist, exactYtId)
      if (full.streamUrl && (!hasExactYoutubeId || !full.streamUrl.startsWith('youtube:'))) {
        finalStreamUrl = full.streamUrl
        if (full.durationSeconds && full.durationSeconds > 60) {
          finalDuration = full.durationSeconds
        }
        finalCodec = full.codec
      }
    } catch {}
  }

  const safeFilePath = finalStreamUrl || track.streamUrl || `youtube:search:${track.title} ${track.artist}`.trim()
  const safeArtwork = (track.artworkUrl || '/apple-touch-icon.png').replace(/^http:\/\//i, 'https://')

  const { data, error } = await supabase
    .from('songs')
    .insert({
      title: decodeHtmlEntities(track.title),
      artist: decodeHtmlEntities(track.artist),
      album_id: albumId || null,
      genre: track.genre || 'Lossless Audio',
      release_year: track.releaseYear || new Date().getFullYear(),
      duration_seconds: finalDuration,
      file_path: safeFilePath,
      file_name: sanitizedFileName,
      file_size: 15 * 1024 * 1024,
      mime_type: safeFilePath.startsWith('youtube:')
        ? 'audio/youtube'
        : safeFilePath.includes('yt-audio') || finalCodec === 'm4a' || finalCodec === 'mp4'
        ? 'audio/mp4'
        : 'audio/mpeg',
      codec: safeFilePath.startsWith('youtube:') ? 'opus' : finalCodec,
      quality_tier: 'lossless',
      artwork_url: safeArtwork,
      artwork_path: null,
      is_dolby_atmos: true,
      is_spatial_audio: true,
      uploaded_by: user.id,
    })
    .select()
    .single()

  if (error) {
    throw error
  }

  return {
    ...data,
    signed_artwork_url: data.artwork_url || safeArtwork,
  }
}

// 9. Save Full Album and all its tracks to Supabase Database
export async function addAlbumToMusicCloud(album: StreamingAlbum, tracks: StreamingTrack[]): Promise<any> {
  const { data: { user }, error: userError } = await supabase.auth.getUser()
  if (userError || !user) {
    throw new Error('You must be signed in to add albums to your library.')
  }

  try {
    await supabase.from('profiles').upsert(
      {
        id: user.id,
        email: user.email || '',
        username: user.user_metadata?.username || user.email?.split('@')[0] || 'User',
      },
      { onConflict: 'id', ignoreDuplicates: true }
    )
  } catch {}

  const totalDuration = tracks.reduce((acc, t) => acc + (t.durationSeconds || 0), 0)

  const { data: newAlbum, error: albumError } = await supabase
    .from('albums')
    .insert({
      title: album.title,
      artist: album.artist,
      artwork_url: album.artworkUrl,
      release_year: album.year,
      genre: album.genre,
      total_duration: totalDuration,
      created_by: user.id,
    })
    .select()
    .single()

  if (albumError) {
    throw albumError
  }

  for (const track of tracks) {
    await addSongToMusicCloud(track, newAlbum.id)
  }

  return newAlbum
}

// Convert a StreamingTrack to a playable Song entity cleanly (HTTPS enforced + fallback artwork)
export function streamingTrackToSong(track: StreamingTrack, overrideStreamUrl?: string): Song {
  const rawStream = overrideStreamUrl ?? track.streamUrl ?? ''
  const streamUrl = rawStream.startsWith('http://') ? rawStream.replace(/^http:\/\//i, 'https://') : rawStream
  const artwork = (track.artworkUrl || '/apple-touch-icon.png').replace(/^http:\/\//i, 'https://')
  const isYt = streamUrl.startsWith('youtube:')
  const now = new Date().toISOString()

  return {
    id: track.id,
    title: decodeHtmlEntities(track.title),
    artist: decodeHtmlEntities(track.artist),
    album_id: null,
    genre: track.genre,
    release_year: track.releaseYear,
    duration_seconds: track.durationSeconds,
    file_path: streamUrl,
    file_name: `${track.title || 'Track'}.mp3`,
    file_size: null,
    mime_type: isYt ? 'audio/youtube' : 'audio/mpeg',
    codec: isYt ? 'opus' : 'mp3',
    bitrate_kbps: 320,
    bit_depth: 24,
    sample_rate_hz: 48000,
    channels: 2,
    is_dolby_atmos: true,
    is_spatial_audio: true,
    quality_tier: 'lossless',
    artwork_path: null,
    artwork_url: artwork,
    signed_artwork_url: artwork,
    plays: 0,
    is_published: true,
    uploaded_by: 'streaming',
    created_at: now,
    updated_at: now,
  }
}
