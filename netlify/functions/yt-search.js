// YouTube & YouTube Music Multi-Source Search Proxy (WEB_REMIX YT Music Songs + WEB Playable Audio + Piped fallback)

function parseDurationSeconds(lengthText) {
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

function normalizeStr(s) {
  return String(s || '')
    .toLowerCase()
    .replace(/\(.*?\)|\[.*?\]/g, '')
    .replace(/[^a-z0-9]/g, '')
}

async function searchYoutubeWebJson(query) {
  const results = []
  try {
    const res = await fetch('https://www.youtube.com/youtubei/v1/search?prettyPrint=false', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
      },
      body: JSON.stringify({
        query: `${query.trim()} audio`,
        context: {
          client: { clientName: 'WEB', clientVersion: '2.20241201.00.00', hl: 'en', gl: 'IN' },
        },
      }),
      signal: AbortSignal.timeout(7500),
    })
    if (!res.ok) return results
    const data = await res.json()
    const sections = data?.contents?.twoColumnSearchResultsRenderer?.primaryContents?.sectionListRenderer?.contents || []
    for (const sec of sections) {
      const items = sec?.itemSectionRenderer?.contents || []
      for (const item of items) {
        const video = item?.videoRenderer
        if (!video?.videoId) continue
        const title = video.title?.runs?.map((r) => r.text).join('') || 'YouTube Track'
        const artist = video.ownerText?.runs?.[0]?.text || 'YouTube'
        const lengthText = video.lengthText?.simpleText || ''
        if (!lengthText) continue // skip live streams/shorts with no fixed duration
        const durationSeconds = parseDurationSeconds(lengthText)
        if (durationSeconds < 35 || durationSeconds > 1800) continue
        const thumb = video.thumbnail?.thumbnails?.slice(-1)[0]?.url || `https://img.youtube.com/vi/${video.videoId}/hqdefault.jpg`
        results.push({
          videoId: video.videoId,
          title,
          artist,
          durationText: lengthText,
          durationSeconds,
          artworkUrl: thumb.replace(/^http:\/\//i, 'https://'),
          playableDirect: true,
        })
        if (results.length >= 16) return results
      }
    }
  } catch {}
  return results
}

async function searchYtMusicJson(query) {
  const results = []
  try {
    const res = await fetch('https://music.youtube.com/youtubei/v1/search?prettyPrint=false', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
        Origin: 'https://music.youtube.com',
        Referer: 'https://music.youtube.com/',
      },
      body: JSON.stringify({
        query: query.trim(),
        params: 'EgWKAQIIAWoMEAMQBBAJEAoQBRAV',
        context: {
          client: { clientName: 'WEB_REMIX', clientVersion: '1.20241201.01.00', hl: 'en', gl: 'IN' },
        },
      }),
      signal: AbortSignal.timeout(7500),
    })
    if (!res.ok) return results
    const data = await res.json()
    const tabs = data?.contents?.tabbedSearchResultsRenderer?.tabs || []
    const sections = tabs[0]?.tabRenderer?.content?.sectionListRenderer?.contents || []
    const shelf = sections.find((s) => s.musicShelfRenderer)?.musicShelfRenderer
    for (const item of shelf?.contents || []) {
      const r = item?.musicResponsiveListItemRenderer
      const vid = r?.playlistItemData?.videoId
      if (!vid) continue
      const cols = r?.flexColumns || []
      const title = (cols[0]?.musicResponsiveListItemFlexColumnRenderer?.text?.runs || []).map((x) => x.text).join('').trim()
      const metaRuns = (cols[1]?.musicResponsiveListItemFlexColumnRenderer?.text?.runs || []).map((x) => x.text)
      const joinedMeta = metaRuns.join('')
      const metaParts = joinedMeta.split(' • ').map((s) => s.trim()).filter(Boolean)
      const durMatch = joinedMeta.match(/(\d{1,2}:\d{2}(?::\d{2})?)/)
      const lengthText = durMatch ? durMatch[1] : '3:30'
      const durationSeconds = parseDurationSeconds(lengthText)
      const artist = metaParts[0] || 'YouTube Music'
      const thumbs = r?.thumbnail?.musicThumbnailRenderer?.thumbnail?.thumbnails || []
      const thumb = thumbs.slice(-1)[0]?.url || `https://img.youtube.com/vi/${vid}/hqdefault.jpg`
      if (title) {
        results.push({
          videoId: vid,
          title,
          artist,
          durationText: lengthText,
          durationSeconds,
          artworkUrl: thumb.replace(/^http:\/\//i, 'https://'),
          playableDirect: false,
        })
      }
      if (results.length >= 16) break
    }
  } catch {}
  return results
}

export async function handler(event) {
  const query = event.queryStringParameters?.q || ''
  if (!query.trim()) {
    return {
      statusCode: 400,
      headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' },
      body: JSON.stringify({ error: 'Query parameter q is required' }),
    }
  }

  try {
    const [webSettled, ytmSettled] = await Promise.allSettled([
      searchYoutubeWebJson(query),
      searchYtMusicJson(query),
    ])

    const webItems = webSettled.status === 'fulfilled' ? webSettled.value : []
    const ytmItems = ytmSettled.status === 'fulfilled' ? ytmSettled.value : []

    const merged = []
    const seenIds = new Set()
    const seenTitleArtist = new Set()

    // Prefer WEB playable tracks first + enrich from YTM songs (or add unique YTM songs)
    const maxLen = Math.max(webItems.length, ytmItems.length)
    for (let i = 0; i < maxLen; i++) {
      for (const cand of [webItems[i], ytmItems[i]]) {
        if (!cand?.videoId || seenIds.has(cand.videoId)) continue
        const key = `${normalizeStr(cand.title).slice(0, 18)}:${normalizeStr(cand.artist).slice(0, 10)}`
        if (cand.playableDirect === false && seenTitleArtist.has(key)) continue
        seenIds.add(cand.videoId)
        if (key.length > 3) seenTitleArtist.add(key)
        merged.push(cand)
        if (merged.length >= 20) break
      }
      if (merged.length >= 20) break
    }

    // Emergency Piped mirror if both InnerTube calls failed
    if (merged.length === 0) {
      try {
        const pipedRes = await fetch(
          `https://api.piped.private.coffee/search?q=${encodeURIComponent(query.trim())}&filter=videos`,
          { signal: AbortSignal.timeout(3500), headers: { 'User-Agent': 'Mozilla/5.0' } }
        )
        if (pipedRes.ok) {
          const pipedData = await pipedRes.json()
          for (const item of pipedData?.items || []) {
            const vidId = item.url ? item.url.replace('/watch?v=', '') : item.id
            if (vidId && !seenIds.has(vidId)) {
              seenIds.add(vidId)
              merged.push({
                videoId: vidId,
                title: item.title || query,
                artist: item.uploaderName || 'YouTube Music',
                durationText: item.duration ? `${Math.floor(item.duration / 60)}:${String(item.duration % 60).padStart(2, '0')}` : '3:30',
                durationSeconds: item.duration || 210,
                artworkUrl: item.thumbnail || `https://img.youtube.com/vi/${vidId}/hqdefault.jpg`,
              })
              if (merged.length >= 15) break
            }
          }
        }
      } catch {}
    }

    return {
      statusCode: 200,
      headers: {
        'Content-Type': 'application/json',
        'Access-Control-Allow-Origin': '*',
        'Cache-Control': 'public, max-age=1800',
      },
      body: JSON.stringify({ success: true, results: merged }),
    }
  } catch (err) {
    return {
      statusCode: 200,
      headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' },
      body: JSON.stringify({ success: true, results: [] }),
    }
  }
}
