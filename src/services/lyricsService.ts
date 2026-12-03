/**
 * Real-Time Authentic Lyrics Service
 * Supports English, Hindi (Bollywood/Devanagari & Hinglish), Punjabi, Regional & Worldwide Music
 *
 * Sources:
 * 1. LRCLIB (Synchronized LRC karaoke timestamps + plain lyrics)
 * 2. JioSaavn Lyrics API (Official verified Hindi, Punjabi & Indian songs)
 * 3. Lyrics.ovh (Global Pop, Hip-Hop & Rock catalog)
 */

export interface LyricLine {
  time: number // in seconds
  text: string
}

export interface LyricsResult {
  isSynced: boolean
  lines: LyricLine[]
  source: 'lrclib' | 'saavn' | 'lyricsovh' | 'fallback'
  language?: 'English' | 'Hindi' | 'Multi-lingual'
}

// In-memory cache to prevent redundant network fetches
const lyricsCache = new Map<string, LyricsResult>()

// Helper to parse LRC synchronized timestamps: [mm:ss.xx] Lyric text
export function parseLrc(lrcText: string): LyricLine[] {
  if (!lrcText) return []
  const lines = lrcText.split('\n')
  const result: LyricLine[] = []

  for (const rawLine of lines) {
    const trimmed = rawLine.trim()
    if (!trimmed) continue

    const matches = Array.from(trimmed.matchAll(/\[(\d{1,2}):(\d{2})(?:\.(\d{1,3}))?\]/g))
    if (!matches || matches.length === 0) continue

    const text = trimmed.replace(/\[\d{1,2}:\d{2}(?:\.\d{1,3})?\]/g, '').trim()
    // Skip empty lines or header tags ([ti:...], [ar:...], etc.)
    if (!text || text.startsWith('[ti:') || text.startsWith('[ar:') || text.startsWith('[al:') || text.startsWith('[by:')) {
      continue
    }

    for (const match of matches) {
      const minutes = parseInt(match[1], 10)
      const seconds = parseInt(match[2], 10)
      const msStr = match[3] || '0'
      const fraction = parseFloat(`0.${msStr}`)
      const totalSeconds = minutes * 60 + seconds + fraction

      result.push({
        time: Math.round(totalSeconds * 100) / 100,
        text,
      })
    }
  }

  return result.sort((a, b) => a.time - b.time)
}

// Helper to parse plain-text unsynchronized lyrics into timed lines
export function parsePlainText(plainText: string, durationSeconds: number = 210): LyricLine[] {
  if (!plainText) return []

  const cleaned = plainText
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/&quot;/g, '"')
    .replace(/&#039;/g, "'")
    .replace(/&amp;/g, '&')

  const lines = cleaned
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => {
      if (!l || l.length === 0) return false
      const lower = l.toLowerCase()
      if (lower.startsWith('[') && lower.endsWith(']')) return false
      if (lower.includes('lyrics by') || lower.includes('music by') || lower.includes('composed by')) return false
      return true
    })

  if (lines.length === 0) return []

  const effectiveDuration = durationSeconds > 30 ? durationSeconds : 210
  const introBuffer = 4
  const usableDuration = Math.max(10, effectiveDuration - introBuffer - 6)
  const step = usableDuration / lines.length

  return lines.map((text, idx) => ({
    time: Math.round((introBuffer + idx * step) * 10) / 10,
    text,
  }))
}

// Clean song title and artist for maximum search accuracy
function cleanSearchTerms(title: string, artist: string): { cleanTitle: string; cleanArtist: string } {
  const cleanTitle = (title || '')
    .replace(/\(.*?\)/g, '')
    .replace(/\[.*?\]/g, '')
    .replace(/\b(feat|ft|official|audio|video|lyrics|lyric|remix|lofi|slowed|reverb|320\s*kbps)\b.*/i, '')
    .trim()

  const cleanArtist = (artist || '')
    .replace(/,/g, ' ')
    .split(/&|feat|ft\./i)[0]
    .trim()

  return { cleanTitle, cleanArtist }
}

/**
 * Fetch Real Authentic Lyrics for Any Song across the Globe
 */
export async function fetchSongLyrics(
  title: string,
  artist: string,
  durationSeconds: number = 210,
  songId?: string
): Promise<LyricsResult | null> {
  if (!title) return null

  const cacheKey = songId || `${title.toLowerCase().trim()}_${artist.toLowerCase().trim()}`
  if (lyricsCache.has(cacheKey)) {
    return lyricsCache.get(cacheKey)!
  }

  const { cleanTitle, cleanArtist } = cleanSearchTerms(title, artist)

  // -------------------------------------------------------------
  // 1. LRCLIB Primary: Exact Track & Artist Query (High accuracy)
  // -------------------------------------------------------------
  try {
    const lrclibUrl = `https://lrclib.net/api/get?track_name=${encodeURIComponent(cleanTitle)}&artist_name=${encodeURIComponent(cleanArtist)}`
    const res = await fetch(lrclibUrl, { signal: AbortSignal.timeout(3000) })
    if (res.ok) {
      const data = await res.json()
      if (data?.syncedLyrics) {
        const lines = parseLrc(data.syncedLyrics)
        if (lines.length > 0) {
          const result: LyricsResult = { isSynced: true, lines, source: 'lrclib' }
          lyricsCache.set(cacheKey, result)
          return result
        }
      }
      if (data?.plainLyrics) {
        const lines = parsePlainText(data.plainLyrics, durationSeconds || data.duration)
        if (lines.length > 0) {
          const result: LyricsResult = { isSynced: false, lines, source: 'lrclib' }
          lyricsCache.set(cacheKey, result)
          return result
        }
      }
    }
  } catch {}

  // -------------------------------------------------------------
  // 2. LRCLIB Search Fallback (Fuzzy matching)
  // -------------------------------------------------------------
  try {
    const searchUrl = `https://lrclib.net/api/search?q=${encodeURIComponent(`${cleanTitle} ${cleanArtist}`.trim())}`
    const res = await fetch(searchUrl, { signal: AbortSignal.timeout(3000) })
    if (res.ok) {
      const items = await res.json()
      if (Array.isArray(items) && items.length > 0) {
        for (const item of items.slice(0, 3)) {
          if (item.syncedLyrics) {
            const lines = parseLrc(item.syncedLyrics)
            if (lines.length > 0) {
              const result: LyricsResult = { isSynced: true, lines, source: 'lrclib' }
              lyricsCache.set(cacheKey, result)
              return result
            }
          }
          if (item.plainLyrics) {
            const lines = parsePlainText(item.plainLyrics, durationSeconds || item.duration)
            if (lines.length > 0) {
              const result: LyricsResult = { isSynced: false, lines, source: 'lrclib' }
              lyricsCache.set(cacheKey, result)
              return result
            }
          }
        }
      }
    }
  } catch {}

  // -------------------------------------------------------------
  // 3. JioSaavn Official Verified Lyrics (Hindi, Bollywood, Punjabi)
  // -------------------------------------------------------------
  const saavnMirrors = [
    'https://saavn-api-mu.vercel.app',
  ]

  for (const mirror of saavnMirrors) {
    try {
      const saavnSearch = `${mirror}/search/songs?query=${encodeURIComponent(`${cleanTitle} ${cleanArtist}`.trim())}&limit=3`
      const searchRes = await fetch(saavnSearch, { signal: AbortSignal.timeout(2500) })
      if (searchRes.ok) {
        const data = await searchRes.json()
        const items = data?.data?.results || data?.results || []
        const itemWithLyrics = items.find((i: any) => i.hasLyrics === 'true' || i.hasLyrics === true || i.id)

        if (itemWithLyrics?.id) {
          const lyricsRes = await fetch(`${mirror}/lyrics?id=${itemWithLyrics.id}`, {
            signal: AbortSignal.timeout(2500),
          })
          if (lyricsRes.ok) {
            const lyricsData = await lyricsRes.json()
            const rawLyrics = lyricsData?.data?.lyrics || lyricsData?.lyrics
            if (rawLyrics && typeof rawLyrics === 'string') {
              const lines = parsePlainText(rawLyrics, durationSeconds)
              if (lines.length > 0) {
                const result: LyricsResult = { isSynced: false, lines, source: 'saavn', language: 'Hindi' }
                lyricsCache.set(cacheKey, result)
                return result
              }
            }
          }
        }
      }
    } catch {}
  }

  // -------------------------------------------------------------
  // 4. Lyrics.ovh Global Catalog Fallback (Pop, Rock, Western)
  // -------------------------------------------------------------
  try {
    const ovhUrl = `https://api.lyrics.ovh/v1/${encodeURIComponent(cleanArtist)}/${encodeURIComponent(cleanTitle)}`
    const ovhRes = await fetch(ovhUrl, { signal: AbortSignal.timeout(2800) })
    if (ovhRes.ok) {
      const ovhData = await ovhRes.json()
      if (ovhData?.lyrics) {
        const lines = parsePlainText(ovhData.lyrics, durationSeconds)
        if (lines.length > 0) {
          const result: LyricsResult = { isSynced: false, lines, source: 'lyricsovh', language: 'English' }
          lyricsCache.set(cacheKey, result)
          return result
        }
      }
    }
  } catch {}

  return null
}
