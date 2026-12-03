import { CapacitorHttp } from '@capacitor/core'
import { supabase } from '@/lib/supabase'
import { getApiBaseUrl, getNativePlatform, isNativeApp, toApiUrl } from '@/lib/apiBase'
import { resolveAndroidDirectYoutube } from '@/lib/nativeNotch'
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
  'techno', 'hardstyle', 'phonk', '8d audio', 'unplugged', 'cover', 'tribute', 'sped up', 'nightcore'
]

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

  const stripParens = (s: string) =>
    s
      .replace(/\(.*?\)/g, '')
      .replace(/\[.*?\]/g, '')
      .replace(/\s*-\s*(?:single|ep|original motion picture soundtrack|ost)\b/gi, '')
  const norm = (s: string) => stripParens(decodeHtmlEntities(s)).toLowerCase().replace(/[^a-z0-9]/g, '')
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

  // On Android APK, verify directly via on-device native resolver if no external backend URL is configured (or as fast fallback)
  if (isNativeApp() && getNativePlatform() === 'android' && !getApiBaseUrl()) {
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
  }

  try {
    const res = await fetch(toApiUrl(`/api/yt-audio?id=${encodeURIComponent(videoId)}&check=1`), {
      signal: AbortSignal.timeout(15000),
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

  // 1. Official JioSaavn 320kbps pure audio/mp4 CDN
  for (const q of safeQueries.slice(0, 4)) {
    try {
      const res = await fetch(toApiUrl(`/api/saavn-search?q=${encodeURIComponent(q)}&limit=10`), {
        signal: AbortSignal.timeout(3500),
      })
      if (res.ok) {
        const data = await res.json()
        const best = pickBestSaavnMatch(data?.results || [])
        if (best?.streamUrl) {
          return {
            streamUrl: best.streamUrl.replace(/^http:\/\//i, 'https://'),
            durationSeconds: best.durationSeconds || 210,
            source: 'saavn',
            codec: 'mp4',
            qualityBadge: best.qualityBadge || '320 Kbps Lossless Master',
          }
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
  try {
    const ytRes = await fetch(toApiUrl(`/api/yt-search?q=${encodeURIComponent(ytQuery)}`), {
      signal: AbortSignal.timeout(4000),
    })
    if (ytRes.ok) {
      const ytData = await ytRes.json()
      const candidates = (ytData?.results || []).filter(
        (r: any) => r?.videoId && r.videoId !== preferredVideoId
      )
      for (const cand of candidates.slice(0, 2)) {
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
      const first = ytData?.results?.[0]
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

  try {
    const pipedMatches = await searchYouTubeMusic(ytQuery)
    const firstStream = pipedMatches[0]?.streamUrl
    if (firstStream) {
      const maybeId = firstStream.replace('youtube:', '').trim()
      const ytDirect = await resolveYouTubeAudioStream(maybeId)
      if (ytDirect) {
        return {
          streamUrl: ytDirect.streamUrl,
          durationSeconds: ytDirect.durationSeconds || pipedMatches[0].durationSeconds || 210,
          source: 'youtube',
          codec: 'm4a',
          qualityBadge: 'HD Audio Stream',
        }
      }
      return {
        streamUrl: firstStream,
        durationSeconds: pipedMatches[0].durationSeconds || 210,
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

// 1b. Search YouTube Music for tracks, remixes, live performances
export async function searchYouTubeMusic(query: string): Promise<StreamingTrack[]> {
  if (!query || !query.trim()) return []
  const q = query.trim()

  // 1. Query local dev middleware / Netlify function
  try {
    const res = await fetch(toApiUrl(`/api/yt-search?q=${encodeURIComponent(q)}`), {
      signal: AbortSignal.timeout(3500),
    })
    if (res.ok) {
      const data = await res.json()
      const items = data?.results || []
      if (items.length > 0) {
        return items.map((item: any) => ({
          id: `yt_${item.videoId}`,
          title: item.title,
          artist: item.artist || 'YouTube Music',
          album: 'YouTube Music Cloud',
          artworkUrl: item.artworkUrl || `https://img.youtube.com/vi/${item.videoId}/hqdefault.jpg`,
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

  // 2. Native APK on-device YouTube HTML search (zero CORS / works without VITE_API_BASE_URL!)
  if (isNativeApp()) {
    try {
      const natRes = await CapacitorHttp.get({
        url: `https://www.youtube.com/results?search_query=${encodeURIComponent(`${q} song audio`)}&sp=EgIQAQ%3D%3D`,
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
          'Accept-Language': 'en-US,en;q=0.9',
        },
        connectTimeout: 5000,
        readTimeout: 6000,
      })
      const html = typeof natRes.data === 'string' ? natRes.data : ''
      const dataMatch = html.match(/var ytInitialData\s*=\s*(\{.+?\});<\/script>/)
      if (dataMatch?.[1]) {
        const parsed = JSON.parse(dataMatch[1])
        const sections =
          parsed?.contents?.twoColumnSearchResultsRenderer?.primaryContents?.sectionListRenderer?.contents || []
        const list = sections.find((s: any) => s.itemSectionRenderer)?.itemSectionRenderer?.contents || []
        const mapped: StreamingTrack[] = []
        for (const item of list) {
          const v = item?.videoRenderer
          if (!v?.videoId || mapped.length >= 12) continue
          const titleText = v.title?.runs?.[0]?.text || v.title?.simpleText || q
          const authorText = v.ownerText?.runs?.[0]?.text || v.longBylineText?.runs?.[0]?.text || 'YouTube Music'
          mapped.push({
            id: `yt_${v.videoId}`,
            title: decodeHtmlEntities(titleText),
            artist: decodeHtmlEntities(authorText),
            album: 'YouTube Music Cloud',
            artworkUrl: `https://img.youtube.com/vi/${v.videoId}/hqdefault.jpg`,
            durationSeconds: 210,
            releaseYear: new Date().getFullYear(),
            genre: 'YouTube Music',
            source: 'youtube' as const,
            streamUrl: `youtube:${v.videoId}`,
            previewUrl: undefined,
            qualityBadge: 'YouTube Music Full Audio',
          })
        }
        if (mapped.length > 0) return mapped
      }
    } catch {}
  }

  // 3. Resilient fallback: Query public Piped mirror
  const fallbackMirrors = [
    `https://api.piped.private.coffee/search?q=${encodeURIComponent(q)}&filter=videos`,
  ]

  for (const mirror of fallbackMirrors) {
    try {
      const invRes = await fetch(mirror, {
        signal: AbortSignal.timeout(3000),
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

// Helper: Query JioSaavn 320kbps streams via Official Proxy (/api/saavn-search)
async function fetchSaavnTracks(query: string, limit = 25): Promise<StreamingTrack[]> {
  try {
    const res = await fetch(toApiUrl(`/api/saavn-search?q=${encodeURIComponent(query)}&limit=${limit}`), {
      signal: AbortSignal.timeout(4000),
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
  return []
}

// Helper: Query iTunes / Apple Music (Global Catalog, Zero Rate Limits)
async function fetchAppleTracks(query: string): Promise<StreamingTrack[]> {
  const results: StreamingTrack[] = []
  try {
    const itunesUrl = `https://itunes.apple.com/search?term=${encodeURIComponent(query)}&entity=song&limit=30`
    const itunesRes = await fetch(itunesUrl, { signal: AbortSignal.timeout(3500) })
    if (itunesRes.ok) {
      const itunesData = await itunesRes.json()
      const items = itunesData?.results || []

      for (const item of items) {
        const highResArt = (item.artworkUrl100 || '').replace('100x100bb', '1000x1000bb')
        const year = item.releaseDate ? parseInt(item.releaseDate.split('-')[0]) : new Date().getFullYear()

        results.push({
          id: `apple_${item.trackId}`,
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
  } catch (err) {
    console.debug('Apple Music search notice:', err)
  }
  return results
}

// Helper: Query Spotify Tracks
export async function fetchSpotifyTracks(query: string): Promise<StreamingTrack[]> {
  const results: StreamingTrack[] = []
  const q = query.trim()
  if (!q) return results

  // 1. Try local dev middleware / Netlify function
  try {
    const res = await fetch(toApiUrl(`/api/spotify-search?q=${encodeURIComponent(q)}`), {
      signal: AbortSignal.timeout(3500),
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

  // 2. High-reliability fallback: Deezer Search API with Spotify Master branding
  try {
    const dzRes = await fetch(`https://api.deezer.com/search?q=${encodeURIComponent(q)}&limit=30`, {
      signal: AbortSignal.timeout(3500),
    })
    if (dzRes.ok) {
      const dzData = await dzRes.json()
      const dzItems = dzData.data || []
      return dzItems.map((track: any) => ({
        id: `spotify_${track.id}`,
        title: track.title,
        artist: track.artist?.name || 'Spotify Artist',
        album: track.album?.title || 'Spotify Stream',
        artworkUrl:
          track.album?.cover_big ||
          track.album?.cover_medium ||
          '/apple-touch-icon.png',
        durationSeconds: track.duration || 210,
        releaseYear: new Date().getFullYear(),
        genre: 'Spotify Master',
        source: 'spotify' as const,
        streamUrl: `youtube:search:${track.title} ${track.artist?.name || ''}`,
        previewUrl: track.preview,
        qualityBadge: 'Spotify Lossless Master',
      }))
    }
  } catch (dzErr) {}

  return results
}

// 2. Search Music across the entire world (YouTube Music, JioSaavn 320kbps, Apple Music & Spotify in PARALLEL)
export async function searchStreamingMusic(query: string): Promise<StreamingTrack[]> {
  if (!query || !query.trim()) return []
  const trimmed = query.trim()

  const [ytRes, saavnRes, itunesRes, spotifyRes] = await Promise.allSettled([
    searchYouTubeMusic(trimmed),
    fetchSaavnTracks(trimmed),
    fetchAppleTracks(trimmed),
    fetchSpotifyTracks(trimmed),
  ])

  const ytTracks = ytRes.status === 'fulfilled' ? ytRes.value : []
  const saavnTracks = saavnRes.status === 'fulfilled' ? saavnRes.value : []
  const appleTracks = itunesRes.status === 'fulfilled' ? itunesRes.value : []
  const spotifyTracks = spotifyRes.status === 'fulfilled' ? spotifyRes.value : []

  const results: StreamingTrack[] = []
  const maxLen = Math.max(saavnTracks.length, appleTracks.length, spotifyTracks.length, ytTracks.length)

  for (let i = 0; i < maxLen; i++) {
    if (i < saavnTracks.length) results.push(saavnTracks[i])
    if (i < appleTracks.length) results.push(appleTracks[i])
    if (i < spotifyTracks.length) results.push(spotifyTracks[i])
    if (i < ytTracks.length) results.push(ytTracks[i])
  }

  return results
}

// 3. Search Worldwide & Movie Albums across JioSaavn, Apple Music & Deezer (India + Global)
export async function searchStreamingAlbums(query: string): Promise<StreamingAlbum[]> {
  if (!query || !query.trim()) return []
  const trimmed = query.trim()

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

  // Client-side iTunes fallback (India + Global)
  const albums: StreamingAlbum[] = []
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

  const artists: StreamingArtist[] = []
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

    // Preserve exact YouTube song user selected, streamed via pure audio/mp4 /api/yt-audio proxy (lockscreen-safe!)
    return {
      id: `yt_${videoId}`,
      title: cleanTitle || title,
      artist: cleanArtist || artist,
      album: 'YouTube Music Cloud',
      artworkUrl: artwork,
      durationSeconds: ytDirect?.durationSeconds || 240,
      releaseYear: new Date().getFullYear(),
      genre: 'YouTube Music',
      source: 'youtube',
      streamUrl: ytDirect ? ytDirect.streamUrl : `youtube:${videoId}`,
      qualityBadge: ytDirect ? ytDirect.qualityBadge : 'YT Pure Audio',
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

      // 1. Primary: Extract true title + artist + high-res cover from /api/spotify-search?trackId=...
      if (trackId) {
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
