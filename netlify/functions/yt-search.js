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
    const searchTarget = `${query.trim()} audio`
    const url = `https://www.youtube.com/results?search_query=${encodeURIComponent(searchTarget)}`

    let html = ''
    let response
    try {
      response = await fetch(url, {
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36',
          'Accept-Language': 'en-US,en;q=0.9',
        },
        signal: AbortSignal.timeout(4000),
      })
      if (response.ok) {
        html = await response.text()
      }
    } catch {}

    const results = []

    // 1. Try parsing ytInitialData JSON from HTML
    if (html) {
      const matchData = html.match(/var ytInitialData = ({.*?});<\/script>/)
      if (matchData && matchData[1]) {
        try {
          const parsed = JSON.parse(matchData[1])
          const contents =
            parsed.contents?.twoColumnSearchResultsRenderer?.primaryContents?.sectionListRenderer?.contents?.[0]
              ?.itemSectionRenderer?.contents || []

          for (const item of contents) {
            const video = item.videoRenderer
            if (video && video.videoId) {
              const title = video.title?.runs?.[0]?.text || 'YouTube Music Track'
              const artist = video.ownerText?.runs?.[0]?.text || 'YouTube Creator'
              const lengthText = video.lengthText?.simpleText || '3:30'
              const durationParts = lengthText.split(':').map((p) => parseInt(p, 10))
              let durationSeconds = 210
              if (durationParts.length === 2) {
                durationSeconds = durationParts[0] * 60 + durationParts[1]
              } else if (durationParts.length === 3) {
                durationSeconds = durationParts[0] * 3600 + durationParts[1] * 60 + durationParts[2]
              }

              const thumbnail =
                video.thumbnail?.thumbnails?.slice(-1)[0]?.url ||
                `https://img.youtube.com/vi/${video.videoId}/hqdefault.jpg`

              results.push({
                videoId: video.videoId,
                title,
                artist,
                durationText: lengthText,
                durationSeconds,
                artworkUrl: thumbnail,
              })
              if (results.length >= 10) break
            }
          }
        } catch (parseErr) {
          // Fall back below
        }
      }
    }

    // 2. Regex fallback (skip common YouTube static non-result IDs if HTML came from consent wall)
    if (results.length === 0 && html && html.includes('videoRenderer')) {
      const regex = /"videoId":"([a-zA-Z0-9_-]{11})"/g
      const seen = new Set()
      let m
      while ((m = regex.exec(html)) !== null && results.length < 8) {
        const id = m[1]
        if (!seen.has(id)) {
          seen.add(id)
          results.push({
            videoId: id,
            title: query,
            artist: 'YouTube Music',
            durationText: '3:30',
            durationSeconds: 210,
            artworkUrl: `https://img.youtube.com/vi/${id}/hqdefault.jpg`,
          })
        }
      }
    }

    // 3. Always fall back to Piped API whenever HTML scraping produced 0 results (handles cloud/AWS IP bot blocks)
    if (results.length === 0) {
      try {
        const pipedRes = await fetch(
          `https://api.piped.private.coffee/search?q=${encodeURIComponent(searchTarget)}&filter=videos`,
          {
            signal: AbortSignal.timeout(3500),
            headers: { 'User-Agent': 'Mozilla/5.0' },
          }
        )
        if (pipedRes.ok) {
          const pipedData = await pipedRes.json()
          const items = pipedData?.items || []
          for (const item of items) {
            const vidId = item.url ? item.url.replace('/watch?v=', '') : item.id
            if (vidId) {
              results.push({
                videoId: vidId,
                title: item.title || query,
                artist: item.uploaderName || 'YouTube Music',
                durationText: item.duration ? `${Math.floor(item.duration / 60)}:${String(item.duration % 60).padStart(2, '0')}` : '3:30',
                durationSeconds: item.duration || 210,
                artworkUrl: item.thumbnail || `https://img.youtube.com/vi/${vidId}/hqdefault.jpg`,
              })
              if (results.length >= 10) break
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
        'Cache-Control': 'public, max-age=3600',
      },
      body: JSON.stringify({ success: true, results }),
    }
  } catch (err) {
    return {
      statusCode: 200,
      headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' },
      body: JSON.stringify({ success: true, results: [] }),
    }
  }
}
