export async function handler(event) {
  const trackId = (event.queryStringParameters?.trackId || '').trim()
  const query = (event.queryStringParameters?.q || '').trim()

  // Direct Spotify track metadata resolver via open.spotify.com/embed/track/<id>
  if (trackId) {
    try {
      const embedRes = await fetch(`https://open.spotify.com/embed/track/${encodeURIComponent(trackId)}`, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
        },
        signal: AbortSignal.timeout(4000),
      })
      if (embedRes.ok) {
        const html = await embedRes.text()
        const marker = html.indexOf('__NEXT_DATA__')
        if (marker !== -1) {
          const start = html.indexOf('>', marker) + 1
          const end = html.indexOf('</script>', start)
          const parsed = JSON.parse(html.slice(start, end))
          const entity = parsed?.props?.pageProps?.state?.data?.entity
          if (entity?.name) {
            const artists = (entity.artists || []).map((a) => a.name).filter(Boolean).join(', ')
            const images = entity.visualIdentity?.image || []
            const artworkUrl = images[0]?.url || '/apple-touch-icon.png'
            return {
              statusCode: 200,
              headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' },
              body: JSON.stringify({
                success: true,
                track: {
                  title: entity.name,
                  artist: artists || '',
                  artworkUrl,
                  durationSeconds: Math.round((entity.duration || 210000) / 1000),
                },
              }),
            }
          }
        }
      }
    } catch {}
    return {
      statusCode: 200,
      headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' },
      body: JSON.stringify({ success: false, track: null }),
    }
  }

  if (!query) {
    return {
      statusCode: 400,
      headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' },
      body: JSON.stringify({ error: 'Query parameter q or trackId is required' }),
    }
  }

  try {
    let items = []

    // 1. Deezer Global Catalog metadata -> ALWAYS paired with full-length studio resolver (`youtube:search:...`, NEVER 30s preview clip!)
    try {
      const dzRes = await fetch(`https://api.deezer.com/search?q=${encodeURIComponent(query)}&limit=20`, {
        signal: AbortSignal.timeout(4500),
      })
      if (dzRes.ok) {
        const dzData = await dzRes.json()
        const dzItems = dzData.data || []
        items = dzItems.map((track) => ({
          id: `spotify_${track.id}`,
          title: track.title,
          artist: track.artist?.name || 'Spotify Artist',
          album: track.album?.title || 'Spotify Stream',
          artworkUrl: track.album?.cover_big || track.album?.cover_medium || '/apple-touch-icon.png',
          durationSeconds: track.duration || 210,
          releaseYear: new Date().getFullYear(),
          genre: 'Spotify Master',
          source: 'spotify',
          streamUrl: `youtube:search:${track.title} ${track.artist?.name || ''}`,
          previewUrl: track.preview,
          qualityBadge: 'Spotify Lossless Master',
        }))
      }
    } catch {}

    // 2. Fallback to iTunes US + IN global metadata + full-length resolver when Deezer times out in restricted regions
    if (items.length === 0) {
      try {
        const itRes = await fetch(
          `https://itunes.apple.com/search?term=${encodeURIComponent(query)}&entity=song&limit=20`,
          { signal: AbortSignal.timeout(7000) }
        )
        if (itRes.ok) {
          const itData = await itRes.json()
          items = (itData?.results || []).map((track) => ({
            id: `spotify_it_${track.trackId}`,
            title: track.trackName,
            artist: track.artistName || 'Spotify Artist',
            album: track.collectionName || 'Spotify Stream',
            artworkUrl: String(track.artworkUrl100 || '/apple-touch-icon.png').replace('100x100bb', '600x600bb'),
            durationSeconds: Math.round((track.trackTimeMillis || 210000) / 1000),
            releaseYear: track.releaseDate ? parseInt(track.releaseDate.slice(0, 4), 10) : new Date().getFullYear(),
            genre: track.primaryGenreName || 'Spotify Master',
            source: 'spotify',
            streamUrl: `youtube:search:${track.trackName} ${track.artistName || ''}`,
            previewUrl: track.previewUrl,
            qualityBadge: 'Spotify Lossless Master',
          }))
        }
      } catch {}
    }

    // 3. Final fallback: JioSaavn 320k studio tracks mapped cleanly if both Deezer and iTunes failed
    if (items.length === 0) {
      try {
        const { handler: saavnHandler } = await import('./saavn-search.js')
        const sr = await saavnHandler({ queryStringParameters: { q: query, limit: '20' } })
        const sb = JSON.parse(sr.body || '{}')
        const sResults = sb.results || []
        items = sResults.map((t, idx) => ({
          id: `spotify_s_${t.id || idx}`,
          title: t.title,
          artist: t.artist || 'Spotify Artist',
          album: t.album || 'Spotify Release',
          artworkUrl: t.artworkUrl || '/apple-touch-icon.png',
          durationSeconds: t.durationSeconds || 210,
          releaseYear: t.releaseYear || new Date().getFullYear(),
          genre: t.genre || 'Spotify Master',
          source: 'spotify',
          streamUrl: t.streamUrl,
          previewUrl: t.streamUrl,
          qualityBadge: 'Spotify 320k Audio',
        }))
      } catch {}
    }

    return {
      statusCode: 200,
      headers: {
        'Content-Type': 'application/json',
        'Access-Control-Allow-Origin': '*',
        'Cache-Control': 'public, max-age=1800',
      },
      body: JSON.stringify({ success: true, results: items }),
    }
  } catch (err) {
    return {
      statusCode: 500,
      headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' },
      body: JSON.stringify({ error: err.message || 'Spotify search failed' }),
    }
  }
}
