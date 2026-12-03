import {
  decodeHtml,
  mapSaavnSong,
  mapSaavnAlbum,
  scaleSaavnImg,
  saavnCall,
  SAAVN_HEADERS,
} from './_shared/saavn.js'

const CORS_HEADERS = {
  'Content-Type': 'application/json',
  'Access-Control-Allow-Origin': '*',
  'Cache-Control': 'public, max-age=600',
}

function jsonResp(body, statusCode = 200) {
  return {
    statusCode,
    headers: CORS_HEADERS,
    body: JSON.stringify(body),
  }
}

function normKey(str) {
  return decodeHtml(str)
    .toLowerCase()
    .replace(/\(.*?\)|\[.*?\]/g, '')
    .replace(/[^a-z0-9]/g, '')
}

function scaleAppleArt(url, size = 600) {
  if (!url) return '/apple-touch-icon.png'
  return String(url)
    .replace(/\/\d+x\d+bb(-\d+)?\.(jpg|png|webp)/i, `/${size}x${size}bb.$2`)
    .replace('{w}x{h}', `${size}x${size}`)
    .replace(/^http:\/\//i, 'https://')
}

async function fetchJsonSafe(url, timeoutMs = 6000) {
  const res = await fetch(url, {
    headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36' },
    signal: AbortSignal.timeout(timeoutMs),
  })
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  return res.json()
}

// 1. Live Apple Music Marketing Tools v2 + iTunes RSS Top Songs (1..100) fetched in parallel for speed
async function fetchAppleChartSongs(country = 'in', limit = 100) {
  const cap = Math.min(100, Math.max(10, limit))
  const [mktRes, rssRes] = await Promise.allSettled([
    fetchJsonSafe(
      `https://rss.marketingtools.apple.com/api/v2/${country}/music/most-played/${cap}/songs.json`,
      5000
    ),
    fetchJsonSafe(
      `https://itunes.apple.com/${country}/rss/topsongs/limit=${cap}/json`,
      5000
    ),
  ])

  const mktItems = mktRes.status === 'fulfilled' ? (mktRes.value?.feed?.results || []) : []
  if (mktItems.length > 0) {
    return mktItems.map((item, idx) => {
      const title = decodeHtml(item.name || '')
      const artist = decodeHtml(item.artistName || 'Apple Music Artist')
      const year = item.releaseDate ? parseInt(item.releaseDate.slice(0, 4), 10) : new Date().getFullYear()
      return {
        id: `apple_${item.id}`,
        title,
        artist,
        album: decodeHtml(item.collectionName || 'Apple Music Chart'),
        artworkUrl: scaleAppleArt(item.artworkUrl100, 600),
        durationSeconds: 210,
        releaseYear: year,
        releaseDate: item.releaseDate || '',
        genre: decodeHtml(item.genres?.[0]?.name || 'Apple Top Chart'),
        source: 'apple',
        streamUrl: `youtube:search:${title} ${artist}`,
        qualityBadge: 'Apple Lossless Master',
        rank: idx + 1,
        artistId: item.artistId ? `apple_art_${item.artistId}` : undefined,
      }
    })
  }

  const rssEntries = rssRes.status === 'fulfilled' ? (rssRes.value?.feed?.entry || []) : []
  if (rssEntries.length > 0) {
    return rssEntries.map((e, idx) => {
      const id = e?.id?.attributes?.['im:id'] || `rss_${country}_${idx}`
      const title = decodeHtml(e?.['im:name']?.label || '')
      const artist = decodeHtml(e?.['im:artist']?.label || 'Artist')
      const imgs = e?.['im:image'] || []
      const bestImg = imgs[imgs.length - 1]?.label || ''
      const rel = e?.['im:releaseDate']?.label || ''
      const year = rel ? parseInt(rel.slice(0, 4), 10) : new Date().getFullYear()
      const album = decodeHtml(e?.['im:collection']?.['im:name']?.label || 'Apple Top Chart')
      return {
        id: `apple_${id}`,
        title,
        artist,
        album,
        artworkUrl: scaleAppleArt(bestImg, 600),
        durationSeconds: 210,
        releaseYear: year,
        releaseDate: rel.slice(0, 10),
        genre: decodeHtml(e?.category?.attributes?.label || 'Apple Top Chart'),
        source: 'apple',
        streamUrl: `youtube:search:${title} ${artist}`,
        qualityBadge: 'Apple Lossless Master',
        rank: idx + 1,
      }
    })
  }

  return []
}

// 2. Live Apple Music / iTunes Top Albums & Movie Soundtracks
async function fetchAppleChartAlbums(country = 'in', limit = 50) {
  const cap = Math.min(100, Math.max(10, limit))
  try {
    const data = await fetchJsonSafe(
      `https://rss.marketingtools.apple.com/api/v2/${country}/music/most-played/${Math.min(50, cap)}/albums.json`,
      9000
    )
    const items = data?.feed?.results || []
    if (items.length > 0) {
      return items.map((item) => ({
        id: `apple_col_${item.id}`,
        title: decodeHtml(item.name || 'Album'),
        artist: decodeHtml(item.artistName || 'Artist'),
        artworkUrl: scaleAppleArt(item.artworkUrl100, 600),
        year: item.releaseDate ? parseInt(item.releaseDate.slice(0, 4), 10) : new Date().getFullYear(),
        releaseDate: item.releaseDate || '',
        genre: decodeHtml(item.genres?.[0]?.name || 'Album'),
        trackCount: 8,
        source: 'apple',
      }))
    }
  } catch {}

  try {
    const data = await fetchJsonSafe(
      `https://itunes.apple.com/${country}/rss/topalbums/limit=${cap}/json`,
      6500
    )
    const entries = data?.feed?.entry || []
    return entries.map((e, idx) => {
      const id = e?.id?.attributes?.['im:id'] || `alb_${country}_${idx}`
      const imgs = e?.['im:image'] || []
      const rel = e?.['im:releaseDate']?.label || ''
      return {
        id: `apple_col_${id}`,
        title: decodeHtml(e?.['im:name']?.label || 'Album'),
        artist: decodeHtml(e?.['im:artist']?.label || 'Artist'),
        artworkUrl: scaleAppleArt(imgs[imgs.length - 1]?.label, 600),
        year: rel ? parseInt(rel.slice(0, 4), 10) : new Date().getFullYear(),
        releaseDate: rel.slice(0, 10),
        genre: decodeHtml(e?.category?.attributes?.label || 'Album'),
        trackCount: parseInt(e?.['im:itemCount']?.label, 10) || 8,
        source: 'apple',
      }
    })
  } catch {
    return []
  }
}

async function searchItunesSongs(term, country = 'in', limit = 30, offset = 0) {
  try {
    const data = await fetchJsonSafe(
      `https://itunes.apple.com/search?term=${encodeURIComponent(term)}&entity=song&country=${country}&limit=${limit}&offset=${offset}`,
      5000
    )
    return (data?.results || []).map((item) => ({
      id: `apple_${item.trackId}`,
      title: decodeHtml(item.trackName),
      artist: decodeHtml(item.artistName),
      album: decodeHtml(item.collectionName || 'Single'),
      artworkUrl: scaleAppleArt(item.artworkUrl100, 1000),
      durationSeconds: Math.round((item.trackTimeMillis || 210000) / 1000),
      releaseYear: item.releaseDate ? parseInt(item.releaseDate.slice(0, 4), 10) : new Date().getFullYear(),
      releaseDate: item.releaseDate?.slice(0, 10) || '',
      genre: decodeHtml(item.primaryGenreName || 'Apple Music'),
      source: 'apple',
      streamUrl: `youtube:search:${item.trackName} ${item.artistName}`,
      previewUrl: item.previewUrl,
      qualityBadge: 'Apple Lossless Master',
    }))
  } catch {
    return []
  }
}

async function searchItunesAlbums(term, country = 'in', limit = 25) {
  try {
    const data = await fetchJsonSafe(
      `https://itunes.apple.com/search?term=${encodeURIComponent(term)}&entity=album&country=${country}&limit=${limit}`,
      5000
    )
    return (data?.results || []).map((item) => ({
      id: `apple_col_${item.collectionId}`,
      title: decodeHtml(item.collectionName),
      artist: decodeHtml(item.artistName),
      artworkUrl: scaleAppleArt(item.artworkUrl100, 1000),
      year: item.releaseDate ? parseInt(item.releaseDate.slice(0, 4), 10) : new Date().getFullYear(),
      releaseDate: item.releaseDate?.slice(0, 10) || '',
      genre: decodeHtml(item.primaryGenreName || 'Album'),
      trackCount: item.trackCount || 1,
      source: 'apple',
    }))
  } catch {
    return []
  }
}

async function fetchSaavnSongs(query, limit = 25) {
  try {
    const data = await saavnCall({ __call: 'search.getResults', n: String(limit), p: '1', q: query }, 4500)
    return (Array.isArray(data?.results) ? data.results : []).map(mapSaavnSong).filter(Boolean)
  } catch {
    return []
  }
}

async function fetchSaavnPlaylistSongs(listid) {
  try {
    const data = await saavnCall({ __call: 'playlist.getDetails', listid: String(listid) }, 5000)
    return (Array.isArray(data?.list) ? data.list : []).map(mapSaavnSong).filter(Boolean)
  } catch {
    return []
  }
}

// Build normalized map of playable 320kbps JioSaavn tracks to enrich Apple Music charts
function attachSaavnStreams(tracks, saavnPool) {
  const byTitle = new Map()
  const cleanTitleKey = (raw) => normKey(String(raw || '').replace(/\(.*?\)|\[.*?\]|\b(?:feat\.?|ft\.?|from)\b.*/gi, ''))
  for (const st of saavnPool) {
    for (const k of [normKey(st.title), cleanTitleKey(st.title)]) {
      if (k && !byTitle.has(k)) byTitle.set(k, st)
    }
  }
  return tracks.map((t) => {
    const match = byTitle.get(normKey(t.title)) || byTitle.get(cleanTitleKey(t.title))
    if (match?.streamUrl) {
      return {
        ...t,
        streamUrl: match.streamUrl,
        previewUrl: match.streamUrl,
        durationSeconds: match.durationSeconds || t.durationSeconds,
        qualityBadge: match.qualityBadge || t.qualityBadge,
      }
    }
    return t
  })
}

function dedupeTracks(tracks) {
  const seen = new Set()
  const out = []
  for (const t of tracks) {
    const k = `${normKey(t.title)}__${normKey(t.artist).slice(0, 12)}`
    if (!k || seen.has(k)) continue
    seen.add(k)
    out.push(t)
  }
  return out
}

function dedupeAlbums(albums) {
  const seen = new Set()
  const out = []
  for (const a of albums) {
    const k = `${normKey(a.title)}__${normKey(a.artist).slice(0, 10)}`
    if (!k || seen.has(k)) continue
    seen.add(k)
    out.push(a)
  }
  return out
}

async function handleCharts(type = 'india_top', limit = 100) {
  const cap = Math.min(100, Math.max(10, limit))
  const currentYear = new Date().getFullYear()

  if (type === 'india_top') {
    const [appleRes, chartsMeta, saavnFallback1, saavnFallback2] = await Promise.allSettled([
      fetchAppleChartSongs('in', cap),
      saavnCall({ __call: 'content.getCharts' }, 4500),
      fetchSaavnSongs('Hindi Bollywood Trending Top Hits', 35),
      fetchSaavnSongs('Punjabi Top Hits Latest', 25),
    ])
    const appleSongs = appleRes.status === 'fulfilled' ? appleRes.value : []
    const saavnCharts = chartsMeta.status === 'fulfilled' && Array.isArray(chartsMeta.value) ? chartsMeta.value : []
    const hindiTopId = saavnCharts.find((c) => /hindi.*top\s*50/i.test(c.title))?.id || '1134543272'
    const indiaSuperId = saavnCharts.find((c) => /india superhits/i.test(c.title))?.id || '1134548194'
    const trendingId = saavnCharts.find((c) => /trending today/i.test(c.title))?.id || '110858205'

    const [hindiRes, superRes, trendRes] = await Promise.allSettled([
      fetchSaavnPlaylistSongs(hindiTopId),
      fetchSaavnPlaylistSongs(indiaSuperId),
      fetchSaavnPlaylistSongs(trendingId),
    ])
    const s1 = saavnFallback1.status === 'fulfilled' ? saavnFallback1.value : []
    const s2 = saavnFallback2.status === 'fulfilled' ? saavnFallback2.value : []
    const p1 = hindiRes.status === 'fulfilled' ? hindiRes.value : []
    const p2 = superRes.status === 'fulfilled' ? superRes.value : []
    const p3 = trendRes.status === 'fulfilled' ? trendRes.value : []
    const saavnPool = [...p1, ...p2, ...p3, ...s1, ...s2]

    if (appleSongs.length === 0) {
      return dedupeTracks(saavnPool).slice(0, cap).map((t, i) => ({ ...t, rank: i + 1 }))
    }
    const enriched = attachSaavnStreams(appleSongs, saavnPool)
    const blended = dedupeTracks([
      ...enriched.filter((t) => t.streamUrl && !String(t.streamUrl).startsWith('youtube:')),
      ...saavnPool,
      ...enriched,
    ]).slice(0, cap)
    return blended.map((t, i) => ({ ...t, rank: i + 1 }))
  }

  if (type === 'global_top') {
    const [usRes, gbRes, globalItunesRes, saavnGlobal1, saavnGlobal2] = await Promise.allSettled([
      fetchAppleChartSongs('us', cap),
      fetchAppleChartSongs('gb', cap),
      searchItunesSongs(`Top Hits ${currentYear}`, 'us', 30),
      fetchSaavnSongs('English Top Hits Pop Viral', 30),
      fetchSaavnSongs('English Global Chartbusters', 25),
    ])
    const us = usRes.status === 'fulfilled' ? usRes.value : []
    const gb = gbRes.status === 'fulfilled' ? gbRes.value : []
    const extra = globalItunesRes.status === 'fulfilled' ? globalItunesRes.value : []
    const s1 = saavnGlobal1.status === 'fulfilled' ? saavnGlobal1.value : []
    const s2 = saavnGlobal2.status === 'fulfilled' ? saavnGlobal2.value : []
    const saavnPool = [...s1, ...s2]
    const enriched = attachSaavnStreams([...us, ...gb, ...extra], saavnPool)
    const blended = dedupeTracks([
      ...enriched.filter((t) => t.streamUrl && !String(t.streamUrl).startsWith('youtube:')),
      ...saavnPool,
      ...enriched,
    ]).slice(0, cap)
    return blended.map((t, i) => ({ ...t, rank: i + 1 }))
  }

  if (type === 'latest_2026') {
    const [inCharts, usCharts, launchData, hindiLatest, punjabiLatest] = await Promise.allSettled([
      fetchAppleChartSongs('in', 100),
      fetchAppleChartSongs('us', 60),
      saavnCall({ __call: 'webapi.getLaunchData' }, 5500),
      fetchSaavnSongs('Hindi Latest Movie Songs', 25),
      fetchSaavnSongs('Punjabi New Releases', 20),
    ])
    const inSongs = inCharts.status === 'fulfilled' ? inCharts.value : []
    const usSongs = usCharts.status === 'fulfilled' ? usCharts.value : []
    const hLatest = hindiLatest.status === 'fulfilled' ? hindiLatest.value : []
    const pLatest = punjabiLatest.status === 'fulfilled' ? punjabiLatest.value : []

    const launchAlbums = launchData.status === 'fulfilled' ? (launchData.value?.new_albums || []) : []
    const saavnPool = [...hLatest, ...pLatest]

    // Keep genuinely fresh 2025/2026 releases sorted newest releaseDate first
    const recentFirst = [...inSongs, ...usSongs]
      .filter((t) => (t.releaseYear || 0) >= currentYear - 1)
      .sort((a, b) => (b.releaseDate || '').localeCompare(a.releaseDate || ''))
    const enriched = attachSaavnStreams(recentFirst, saavnPool)
    const launchTracks = launchAlbums.slice(0, 12).map((a) => ({
      id: `saavn_alb_trk_${a.id}`,
      title: decodeHtml(a.title || a.name),
      artist: decodeHtml(a.more_info?.music || a.subtitle || 'New Movie Release').replace(/\|/g, ', '),
      album: decodeHtml(a.title || 'New Album'),
      artworkUrl: scaleSaavnImg(a.image),
      durationSeconds: 210,
      releaseYear: parseInt(a.year, 10) || currentYear,
      genre: decodeHtml(a.language ? `${a.language} ${currentYear}` : `Latest ${currentYear}`),
      source: 'saavn',
      streamUrl: `youtube:search:${decodeHtml(a.title)} song`,
      qualityBadge: `${currentYear} New Release`,
    }))
    return dedupeTracks([
      ...enriched.filter((t) => t.streamUrl && !String(t.streamUrl).startsWith('youtube:')),
      ...hLatest,
      ...pLatest,
      ...enriched,
      ...launchTracks,
    ])
      .slice(0, cap)
      .map((t, i) => ({ ...t, rank: i + 1 }))
  }

  if (type === 'punjabi') {
    const [s1, s2, a1] = await Promise.all([
      fetchSaavnSongs('Punjabi Top Hits Latest', 25),
      fetchSaavnSongs('Karan Aujla Diljit Dosanjh Shubh AP Dhillon', 25),
      searchItunesSongs('Punjabi Top Songs', 'in', 25),
    ])
    return dedupeTracks([...s1, ...s2, ...attachSaavnStreams(a1, [...s1, ...s2])]).slice(0, cap)
  }

  if (type === 'bollywood') {
    const [pl, s1, a1] = await Promise.all([
      fetchSaavnPlaylistSongs('1134543272'),
      fetchSaavnSongs('Bollywood Latest Movie Hits', 25),
      searchItunesSongs('Bollywood Top Songs', 'in', 25),
    ])
    return dedupeTracks([...s1.slice(0, 10), ...pl, ...attachSaavnStreams(a1, [...pl, ...s1])]).slice(0, cap)
  }

  if (type === 'hiphop') {
    const [s1, aIn, aUs] = await Promise.all([
      fetchSaavnSongs('Indian Hip Hop Rap Hanumankind Divine Seedhe Maut Kr$na', 25),
      searchItunesSongs('Indian Hip-Hop Rap', 'in', 25),
      searchItunesSongs('Hip-Hop Rap Hits', 'us', 25),
    ])
    return dedupeTracks([...s1, ...aIn, ...aUs]).slice(0, cap)
  }

  if (type === 'movie_albums' || type === 'albums_india') {
    const [appleInAlbs, appleUsAlbs, saavnLaunch, saavnNewAlbs, itunesMovie] = await Promise.allSettled([
      fetchAppleChartAlbums('in', 50),
      fetchAppleChartAlbums('us', 25),
      saavnCall({ __call: 'webapi.getLaunchData' }, 5500),
      saavnCall({ __call: 'content.getAlbums', n: '30', p: '1' }, 5500),
      searchItunesAlbums(`Original Motion Picture Soundtrack ${currentYear}`, 'in', 20),
    ])
    const aIn = appleInAlbs.status === 'fulfilled' ? appleInAlbs.value : []
    const aUs = appleUsAlbs.status === 'fulfilled' ? appleUsAlbs.value : []
    const lNew = saavnLaunch.status === 'fulfilled'
      ? (saavnLaunch.value?.new_albums || []).map((a) => mapSaavnAlbum(a))
      : []
    const sNewRaw = saavnNewAlbs.status === 'fulfilled' ? saavnNewAlbs.value : {}
    const sNewArr = Array.isArray(sNewRaw?.data) ? sNewRaw.data : Array.isArray(sNewRaw) ? sNewRaw : []
    const sNew = sNewArr.map((a) => mapSaavnAlbum(a))
    const iMov = itunesMovie.status === 'fulfilled' ? itunesMovie.value : []

    const combined = dedupeAlbums([...aIn, ...lNew, ...sNew, ...iMov, ...aUs])
    // Surface latest 2025/2026 Indian & Global movie/studio albums first instead of legacy catalog hits
    return combined
      .sort((a, b) => (b.year || 0) - (a.year || 0))
      .slice(0, cap)
  }

  if (type === 'albums_global') {
    const [usAlbs, gbAlbs, movGlobal] = await Promise.allSettled([
      fetchAppleChartAlbums('us', 50),
      fetchAppleChartAlbums('gb', 30),
      searchItunesAlbums(`Motion Picture Soundtrack ${currentYear}`, 'us', 20),
    ])
    const combined = dedupeAlbums([
      ...(usAlbs.status === 'fulfilled' ? usAlbs.value : []),
      ...(gbAlbs.status === 'fulfilled' ? gbAlbs.value : []),
      ...(movGlobal.status === 'fulfilled' ? movGlobal.value : []),
    ])
  return combined.sort((a, b) => (b.year || 0) - (a.year || 0)).slice(0, cap)
  }

  // Generic category fallback
  const termMap = {
    pop: `Pop Hits ${currentYear}`,
    devotional: 'Shiv Tandav Hanuman Chalisa Krishna Bhajan',
    lofi: 'Lofi Hindi Chill Study Beats',
    rock: `Rock Hits ${currentYear}`,
  }
  const term = termMap[type] || `Top Hits ${currentYear}`
  const [saavn, itunesIn, itunesUs] = await Promise.all([
    fetchSaavnSongs(term, 20),
    searchItunesSongs(term, 'in', 20),
    searchItunesSongs(term, 'us', 20),
  ])
  return dedupeTracks([...saavn, ...itunesIn, ...itunesUs]).slice(0, cap)
}

async function handleSearchAlbums(query) {
  const [saavnRes, inRes, usRes, dzRes] = await Promise.allSettled([
    saavnCall({ __call: 'search.getAlbumResults', n: '25', p: '1', q: query }, 4500),
    searchItunesAlbums(query, 'in', 25),
    searchItunesAlbums(query, 'us', 25),
    fetchJsonSafe(`https://api.deezer.com/search/album?q=${encodeURIComponent(query)}&limit=15`, 4000),
  ])

  const saavnList = saavnRes.status === 'fulfilled' && Array.isArray(saavnRes.value?.results)
    ? saavnRes.value.results.map((item) => mapSaavnAlbum(item))
    : []
  const appleIn = inRes.status === 'fulfilled' ? inRes.value : []
  const appleUs = usRes.status === 'fulfilled' ? usRes.value : []
  const dzList = dzRes.status === 'fulfilled' && Array.isArray(dzRes.value?.data)
    ? dzRes.value.data.map((a) => ({
        id: `deezer_alb_${a.id}`,
        title: decodeHtml(a.title || 'Album'),
        artist: decodeHtml(a.artist?.name || 'Artist'),
        artworkUrl: scaleAppleArt(a.cover_xl || a.cover_big || a.cover_medium, 600),
        year: new Date().getFullYear(),
        genre: 'Global Album',
        trackCount: a.nb_tracks || 1,
        source: 'apple',
      }))
    : []

  return dedupeAlbums([...saavnList, ...appleIn, ...appleUs, ...dzList])
}

async function handleAlbumTracks(albumId) {
  if (albumId.startsWith('saavn_album_')) {
    const rawId = albumId.replace('saavn_album_', '')
    try {
      const data = await saavnCall({ __call: 'content.getAlbumDetails', albumid: rawId }, 5000)
      const list = Array.isArray(data?.list) ? data.list : []
      return list.map(mapSaavnSong).filter(Boolean)
    } catch {
      return []
    }
  }

  if (albumId.startsWith('deezer_alb_')) {
    const rawId = albumId.replace('deezer_alb_', '')
    try {
      const data = await fetchJsonSafe(`https://api.deezer.com/album/${rawId}`, 5000)
      const list = data?.tracks?.data || []
      const cover = data?.cover_xl || data?.cover_big || '/apple-touch-icon.png'
      const albumTitle = decodeHtml(data?.title || 'Album')
      const year = data?.release_date ? parseInt(data.release_date.slice(0, 4), 10) : new Date().getFullYear()
      const mapped = list.map((t) => ({
        id: `spotify_${t.id}`,
        title: decodeHtml(t.title),
        artist: decodeHtml(t.artist?.name || data?.artist?.name || 'Artist'),
        album: albumTitle,
        artworkUrl: cover,
        durationSeconds: t.duration || 210,
        releaseYear: year,
        genre: 'Global Album',
        source: 'spotify',
        streamUrl: `youtube:search:${t.title} ${t.artist?.name || data?.artist?.name || ''}`,
        previewUrl: t.preview,
        qualityBadge: 'Lossless Master',
      }))
      const saavnPool = await fetchSaavnSongs(albumTitle, 15)
      return attachSaavnStreams(mapped, saavnPool)
    } catch {
      return []
    }
  }

  const cleanId = albumId.replace('apple_col_', '')
  for (const country of ['in', 'us']) {
    try {
      const data = await fetchJsonSafe(
        `https://itunes.apple.com/lookup?id=${encodeURIComponent(cleanId)}&entity=song&country=${country}`,
        5000
      )
      const songs = (data?.results || []).filter((r) => r.wrapperType === 'track')
      if (songs.length > 0) {
        const mapped = songs.map((item) => ({
          id: `apple_${item.trackId}`,
          title: decodeHtml(item.trackName),
          artist: decodeHtml(item.artistName),
          album: decodeHtml(item.collectionName || 'Album'),
          artworkUrl: scaleAppleArt(item.artworkUrl100, 1000),
          durationSeconds: Math.round((item.trackTimeMillis || 210000) / 1000),
          releaseYear: item.releaseDate ? parseInt(item.releaseDate.slice(0, 4), 10) : new Date().getFullYear(),
          genre: decodeHtml(item.primaryGenreName || 'Album'),
          source: 'apple',
          streamUrl: `youtube:search:${item.trackName} ${item.artistName}`,
          previewUrl: item.previewUrl,
          qualityBadge: 'Apple Lossless Master',
        }))
        // Enrich with 320kbps JioSaavn streams if available in India catalog
        const albumQuery = mapped[0]?.album || ''
        if (albumQuery) {
          const saavnPool = await fetchSaavnSongs(`${albumQuery} ${mapped[0]?.artist || ''}`, 15)
          return attachSaavnStreams(mapped, saavnPool)
        }
        return mapped
      }
    } catch {}
  }
  return []
}

async function handleSearchArtists(query) {
  const [saavnRes, appleInRes, appleUsRes, dzRes] = await Promise.allSettled([
    saavnCall({ __call: 'search.getArtistResults', n: '10', p: '1', q: query }, 4500),
    fetchJsonSafe(`https://itunes.apple.com/search?term=${encodeURIComponent(query)}&entity=musicArtist&country=in&limit=8`, 4000),
    fetchJsonSafe(`https://itunes.apple.com/search?term=${encodeURIComponent(query)}&entity=musicArtist&country=us&limit=8`, 4000),
    fetchJsonSafe(`https://api.deezer.com/search/artist?q=${encodeURIComponent(query)}&limit=8`, 4000),
  ])

  const artists = []
  const dzByName = new Map()
  if (dzRes.status === 'fulfilled' && Array.isArray(dzRes.value?.data)) {
    for (const d of dzRes.value.data) {
      dzByName.set(normKey(d.name), d.picture_xl || d.picture_big || d.picture_medium || '')
    }
  }

  if (saavnRes.status === 'fulfilled' && Array.isArray(saavnRes.value?.results)) {
    for (const item of saavnRes.value.results) {
      const name = decodeHtml(item.name || 'Artist').replace(/\|/g, ', ')
      const img = scaleSaavnImg(item.image)
      artists.push({
        id: `saavn_art_${item.id}`,
        name,
        genre: decodeHtml(item.role || item.dominantLanguage || 'Indian & Bollywood Artist'),
        artworkUrl: img !== '/apple-touch-icon.png' ? img : (dzByName.get(normKey(name)) || '/apple-touch-icon.png'),
        source: 'saavn',
      })
    }
  }

  const appleItems = [
    ...(appleInRes.status === 'fulfilled' ? appleInRes.value?.results || [] : []),
    ...(appleUsRes.status === 'fulfilled' ? appleUsRes.value?.results || [] : []),
  ]
  for (const item of appleItems) {
    const name = decodeHtml(item.artistName)
    if (!name || artists.some((a) => normKey(a.name) === normKey(name))) continue
    artists.push({
      id: `apple_art_${item.artistId}`,
      name,
      genre: decodeHtml(item.primaryGenreName || 'Global Artist'),
      artworkUrl: dzByName.get(normKey(name)) || '/apple-touch-icon.png',
      source: 'apple',
    })
  }

  if (dzRes.status === 'fulfilled' && Array.isArray(dzRes.value?.data)) {
    for (const d of dzRes.value.data) {
      const name = decodeHtml(d.name)
      if (!name || artists.some((a) => normKey(a.name) === normKey(name))) continue
      artists.push({
        id: `deezer_art_${d.id}`,
        name,
        genre: 'Global Artist',
        artworkUrl: d.picture_xl || d.picture_big || d.picture_medium || '/apple-touch-icon.png',
        source: 'apple',
      })
    }
  }

  // Enrich top artists still missing artwork with top album/track cover from iTunes
  await Promise.all(
    artists.slice(0, 6).map(async (art) => {
      if (art.artworkUrl && art.artworkUrl !== '/apple-touch-icon.png') return
      const songs = await searchItunesSongs(art.name, 'us', 1)
      if (songs[0]?.artworkUrl) art.artworkUrl = songs[0].artworkUrl
    })
  )

  return artists
}

// Complete Artist Discography: Saavn paginated (all songs + movie/studio albums) + Apple Music (lookup + India/US search) + Deezer
function matchesArtistTokens(candidateArtist, candidateTitle, targetArtist) {
  const cArt = normKey(candidateArtist)
  const cTitle = normKey(candidateTitle)
  const tFull = normKey(targetArtist)
  if (!tFull) return true
  if (cArt.includes(tFull)) return true

  const words = decodeHtml(targetArtist)
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 3)
  if (words.length === 0) return cArt.includes(tFull.slice(0, 3))

  const allWordsInArtist = words.every((w) => cArt.includes(w))
  if (allWordsInArtist) return true

  // Handle "feat. Artist" or soundtrack credits when first/primary distinctive token (>=4 chars) is in artist
  const primary = words.find((w) => w.length >= 4) || words[0]
  return cArt.includes(primary) || cTitle.includes(`feat${primary}`) || cTitle.includes(`ft${primary}`)
}

async function handleArtistCatalog(artistName, artistId = '', pageNum = 0) {
  const cleanName = decodeHtml(artistName).trim()
  const pg = Math.max(0, Number(pageNum) || 0)
  const saavnBase = pg * 3

  // 1. Discover matching Saavn & Apple Artist IDs in parallel
  const [saavnFindRes, appleInFind, appleUsFind, dzFind] = await Promise.allSettled([
    artistId.startsWith('saavn_art_')
      ? Promise.resolve({ results: [{ id: artistId.replace('saavn_art_', ''), name: cleanName }] })
      : saavnCall({ __call: 'search.getArtistResults', n: '3', p: '1', q: cleanName }, 4000),
    artistId.startsWith('apple_art_')
      ? Promise.resolve({ results: [{ artistId: artistId.replace('apple_art_', ''), artistName: cleanName }] })
      : fetchJsonSafe(`https://itunes.apple.com/search?term=${encodeURIComponent(cleanName)}&entity=musicArtist&country=in&limit=3`, 4000),
    fetchJsonSafe(`https://itunes.apple.com/search?term=${encodeURIComponent(cleanName)}&entity=musicArtist&country=us&limit=3`, 4000),
    pg === 0
      ? fetchJsonSafe(`https://api.deezer.com/search/artist?q=${encodeURIComponent(cleanName)}&limit=3`, 4000)
      : Promise.resolve(null),
  ])

  const saavnArt = saavnFindRes.status === 'fulfilled'
    ? (saavnFindRes.value?.results || []).find((a) => normKey(a.name).includes(normKey(cleanName).slice(0, 6))) || saavnFindRes.value?.results?.[0]
    : null
  const appleInArt = appleInFind.status === 'fulfilled'
    ? (appleInFind.value?.results || []).find((a) => normKey(a.artistName) === normKey(cleanName)) || appleInFind.value?.results?.[0]
    : null
  const appleUsArt = appleUsFind.status === 'fulfilled'
    ? (appleUsFind.value?.results || []).find((a) => normKey(a.artistName) === normKey(cleanName)) || appleUsFind.value?.results?.[0]
    : null
  const dzArt = dzFind.status === 'fulfilled' ? dzFind.value?.data?.[0] : null

  const appleArtistId = appleInArt?.artistId || appleUsArt?.artistId
  const appleCountry = appleInArt?.artistId ? 'in' : 'us'

  // 2. Fetch complete paginated catalogs from ALL providers in parallel
  const tasks = [
    // a) 3 Saavn Artist Pages per batch (up to ~180 songs + albums per call!)
    ...(saavnArt?.id
      ? [
          saavnCall({ __call: 'artist.getArtistPageDetails', artistId: String(saavnArt.id), n_song: '60', n_album: '50', page: String(saavnBase), sort_order: 'desc', category: 'popularity' }, 5000),
          saavnCall({ __call: 'artist.getArtistPageDetails', artistId: String(saavnArt.id), n_song: '60', n_album: '50', page: String(saavnBase + 1), sort_order: 'desc', category: 'popularity' }, 5000),
          saavnCall({ __call: 'artist.getArtistPageDetails', artistId: String(saavnArt.id), n_song: '60', n_album: '50', page: String(saavnBase + 2), sort_order: 'desc', category: 'popularity' }, 5000),
        ]
      : [Promise.resolve(null), Promise.resolve(null), Promise.resolve(null)]),
    // b) Saavn Direct Song Search (2 pages of 40 -> catches Bollywood soundtrack features!)
    saavnCall({ __call: 'search.getResults', n: '40', p: String(pg * 2 + 1), q: cleanName }, 4500)
      .then((d) => (Array.isArray(d?.results) ? d.results.map(mapSaavnSong).filter(Boolean) : []))
      .catch(() => []),
    saavnCall({ __call: 'search.getResults', n: '40', p: String(pg * 2 + 2), q: cleanName }, 4500)
      .then((d) => (Array.isArray(d?.results) ? d.results.map(mapSaavnSong).filter(Boolean) : []))
      .catch(() => []),
    pg === 0
      ? saavnCall({ __call: 'search.getAlbumResults', n: '35', p: '1', q: cleanName }, 4500)
      : Promise.resolve(null),
    // c) Apple Music Full Discography Lookup (on page 0) + India Song Search (always finds soundtrack features!)
    pg === 0 && appleArtistId
      ? fetchJsonSafe(`https://itunes.apple.com/lookup?id=${appleArtistId}&entity=song&limit=200&country=${appleCountry}`, 6000)
      : Promise.resolve(null),
    pg === 0 && appleArtistId
      ? fetchJsonSafe(`https://itunes.apple.com/lookup?id=${appleArtistId}&entity=album&limit=100&country=${appleCountry}`, 6000)
      : Promise.resolve(null),
    searchItunesSongs(cleanName, 'in', 100, pg * 100).then((r) => ({ _mappedSongs: r })),
    searchItunesSongs(cleanName, 'us', 60, pg * 60).then((r) => ({ _mappedSongs: r })),
    // d) Deezer Top & Albums (on page 0)
    pg === 0 && dzArt?.id ? fetchJsonSafe(`https://api.deezer.com/artist/${dzArt.id}/top?limit=50`, 4000) : Promise.resolve(null),
    pg === 0 && dzArt?.id ? fetchJsonSafe(`https://api.deezer.com/artist/${dzArt.id}/albums?limit=50`, 4000) : Promise.resolve(null),
  ]

  const settled = await Promise.allSettled(tasks)
  const val = (i) => (settled[i]?.status === 'fulfilled' ? settled[i].value : null)

  const sp0 = val(0)
  const sp1 = val(1)
  const sp2 = val(2)
  const saavnSearchSongs1 = val(3) || []
  const saavnSearchSongs2 = val(4) || []
  const saavnSearchAlbs = val(5)?.results || []
  const itunesLookupSongs = val(6)
  const itunesLookupAlbs = val(7)
  const itunesInSearchRaw = val(8)
  const itunesUsSearchRaw = val(9)
  const dzTopRaw = val(10)
  const dzAlbsRaw = val(11)

  let artistArtwork = '/apple-touch-icon.png'
  let genre = 'Worldwide Artist'
  let followerCount

  const saavnSongsAll = []
  const saavnAlbumsAll = []

  for (const pageObj of [sp0, sp1, sp2]) {
    if (!pageObj) continue
    if (pageObj.image && artistArtwork === '/apple-touch-icon.png') {
      artistArtwork = scaleSaavnImg(pageObj.image)
    }
    if (pageObj.follower_count && !followerCount) followerCount = pageObj.follower_count
    if (pageObj.dominantLanguage) genre = `${pageObj.dominantLanguage} · Artist`

    for (const s of [...(pageObj.topSongs || []), ...(pageObj.latest_release || []), ...(pageObj.singles || [])]) {
      const m = mapSaavnSong(s)
      if (m) saavnSongsAll.push(m)
    }
    for (const a of pageObj.topAlbums || []) {
      saavnAlbumsAll.push(mapSaavnAlbum(a, cleanName))
    }
  }

  for (const s of [...saavnSearchSongs1, ...saavnSearchSongs2]) {
    if (matchesArtistTokens(s.artist, s.title, cleanName)) saavnSongsAll.push(s)
  }
  for (const a of saavnSearchAlbs) {
    saavnAlbumsAll.push(mapSaavnAlbum(a, cleanName))
  }

  const mapItunesPayloadSongs = (raw) => {
    if (!raw) return []
    if (raw._mappedSongs) return raw._mappedSongs
    return (raw.results || [])
      .filter((r) => r.wrapperType === 'track')
      .map((item) => ({
        id: `apple_${item.trackId}`,
        title: decodeHtml(item.trackName),
        artist: decodeHtml(item.artistName),
        album: decodeHtml(item.collectionName || 'Single'),
        artworkUrl: scaleAppleArt(item.artworkUrl100, 1000),
        durationSeconds: Math.round((item.trackTimeMillis || 210000) / 1000),
        releaseYear: item.releaseDate ? parseInt(item.releaseDate.slice(0, 4), 10) : new Date().getFullYear(),
        releaseDate: item.releaseDate?.slice(0, 10) || '',
        genre: decodeHtml(item.primaryGenreName || 'Music'),
        source: 'apple',
        streamUrl: `youtube:search:${item.trackName} ${item.artistName}`,
        previewUrl: item.previewUrl,
        qualityBadge: 'Apple Lossless Master',
      }))
  }

  const mapItunesPayloadAlbums = (raw) => {
    if (!raw) return []
    if (raw._mappedAlbums) return raw._mappedAlbums
    return (raw.results || [])
      .filter((r) => r.wrapperType === 'collection')
      .map((item) => ({
        id: `apple_col_${item.collectionId}`,
        title: decodeHtml(item.collectionName),
        artist: decodeHtml(item.artistName),
        artworkUrl: scaleAppleArt(item.artworkUrl100, 1000),
        year: item.releaseDate ? parseInt(item.releaseDate.slice(0, 4), 10) : new Date().getFullYear(),
        genre: decodeHtml(item.primaryGenreName || 'Album'),
        trackCount: item.trackCount || 1,
        source: 'apple',
      }))
  }

  const appleSearchIn = mapItunesPayloadSongs(itunesInSearchRaw).filter((s) =>
    matchesArtistTokens(s.artist, s.title, cleanName)
  )
  const appleSearchUs = mapItunesPayloadSongs(itunesUsSearchRaw).filter((s) =>
    matchesArtistTokens(s.artist, s.title, cleanName)
  )
  const appleSongs = [
    ...mapItunesPayloadSongs(itunesLookupSongs),
    ...appleSearchIn,
    ...appleSearchUs,
  ]
  const appleAlbums = mapItunesPayloadAlbums(itunesLookupAlbs)

  const dzSongs = Array.isArray(dzTopRaw?.data)
    ? dzTopRaw.data.map((t) => ({
        id: `spotify_${t.id}`,
        title: decodeHtml(t.title),
        artist: decodeHtml(t.artist?.name || cleanName),
        album: decodeHtml(t.album?.title || 'Single'),
        artworkUrl: scaleAppleArt(t.album?.cover_xl || t.album?.cover_big, 600),
        durationSeconds: t.duration || 210,
        releaseYear: new Date().getFullYear(),
        genre: 'Global Master',
        source: 'spotify',
        streamUrl: `youtube:search:${t.title} ${t.artist?.name || cleanName}`,
        previewUrl: t.preview,
        qualityBadge: 'Spotify Lossless Master',
      }))
    : []

  const dzAlbums = Array.isArray(dzAlbsRaw?.data)
    ? dzAlbsRaw.data.map((a) => ({
        id: `deezer_alb_${a.id}`,
        title: decodeHtml(a.title),
        artist: cleanName,
        artworkUrl: scaleAppleArt(a.cover_xl || a.cover_big, 600),
        year: a.release_date ? parseInt(a.release_date.slice(0, 4), 10) : new Date().getFullYear(),
        genre: 'Global Album',
        trackCount: a.nb_tracks || 1,
        source: 'apple',
      }))
    : []

  // Prioritize Saavn 320kbps playable tracks, enrich Apple/Deezer tracks, and merge ALL unique tracks
  const enrichedApple = attachSaavnStreams(appleSongs, saavnSongsAll)
  const enrichedDz = attachSaavnStreams(dzSongs, saavnSongsAll)
  const topSongs = dedupeTracks([...saavnSongsAll, ...enrichedApple, ...enrichedDz]).slice(0, 300)
  const albums = dedupeAlbums([...saavnAlbumsAll, ...appleAlbums, ...dzAlbums])
    .sort((a, b) => (b.year || 0) - (a.year || 0))
    .slice(0, 120)

  const sp2Count = Array.isArray(sp2?.topSongs) ? sp2.topSongs.length : 0
  const hasMoreSongs =
    sp2Count >= 10 ||
    saavnSearchSongs2.length >= 25 ||
    (itunesInSearchRaw?._mappedSongs?.length || 0) >= 85

  if (artistArtwork === '/apple-touch-icon.png') {
    artistArtwork = dzArt?.picture_xl || dzArt?.picture_big || topSongs[0]?.artworkUrl || albums[0]?.artworkUrl || '/apple-touch-icon.png'
  }
  if (genre === 'Worldwide Artist' && (appleInArt?.primaryGenreName || appleUsArt?.primaryGenreName || topSongs[0]?.genre)) {
    genre = decodeHtml(appleInArt?.primaryGenreName || appleUsArt?.primaryGenreName || topSongs[0]?.genre || 'Worldwide Artist')
  }

  return {
    artist: {
      id: artistId || (saavnArt?.id ? `saavn_art_${saavnArt.id}` : `art_${normKey(cleanName)}`),
      name: cleanName,
      genre,
      artworkUrl: artistArtwork,
      followerCount,
      source: saavnArt ? 'saavn' : 'apple',
    },
    topSongs,
    albums,
    page: pg,
    hasMoreSongs,
  }
}

export async function handler(event) {
  const qs = event.queryStringParameters || {}
  const action = (qs.action || 'charts').trim()

  try {
    if (action === 'charts') {
      const type = (qs.type || 'india_top').trim()
      const limit = parseInt(qs.limit || '100', 10) || 100
      const results = await handleCharts(type, limit)
      return jsonResp({ success: true, type, results })
    }

    if (action === 'albums') {
      const q = (qs.q || '').trim()
      if (!q) return jsonResp({ error: 'q is required' }, 400)
      const results = await handleSearchAlbums(q)
      return jsonResp({ success: true, results })
    }

    if (action === 'album_tracks') {
      const id = (qs.id || '').trim()
      if (!id) return jsonResp({ error: 'id is required' }, 400)
      const results = await handleAlbumTracks(id)
      return jsonResp({ success: true, results })
    }

    if (action === 'artists') {
      const q = (qs.q || '').trim()
      if (!q) return jsonResp({ error: 'q is required' }, 400)
      const results = await handleSearchArtists(q)
      return jsonResp({ success: true, results })
    }

    if (action === 'artist_catalog') {
      const name = (qs.name || '').trim()
      const id = (qs.id || '').trim()
      const page = parseInt(qs.page || '0', 10) || 0
      if (!name) return jsonResp({ error: 'name is required' }, 400)
      const catalog = await handleArtistCatalog(name, id, page)
      return jsonResp({ success: true, ...catalog })
    }

    if (action === 'img_proxy') {
      const target = (qs.url || '').trim()
      if (!/^https?:\/\//i.test(target)) {
        return jsonResp({ error: 'Valid artwork URL is required' }, 400)
      }
      const parsed = new URL(target)
      const host = parsed.hostname.toLowerCase()
      if (
        host === 'localhost' ||
        host === '127.0.0.1' ||
        host.startsWith('10.') ||
        host.startsWith('192.168.') ||
        host.startsWith('169.254.')
      ) {
        return jsonResp({ error: 'Private addresses are not permitted' }, 403)
      }
      const imgRes = await fetch(target, {
        headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36' },
        signal: AbortSignal.timeout(7000),
      })
      if (!imgRes.ok) {
        return jsonResp({ error: `Artwork fetch failed (${imgRes.status})` }, 502)
      }
      const ct = imgRes.headers.get('content-type') || 'image/jpeg'
      if (!ct.toLowerCase().startsWith('image/')) {
        return jsonResp({ error: 'Non-image response rejected' }, 415)
      }
      const arr = await imgRes.arrayBuffer()
      return {
        statusCode: 200,
        isBase64Encoded: true,
        headers: {
          'Content-Type': ct,
          'Access-Control-Allow-Origin': '*',
          'Cache-Control': 'public, max-age=86400',
        },
        body: Buffer.from(arr).toString('base64'),
      }
    }

    return jsonResp({ error: 'Unknown action' }, 400)
  } catch (err) {
    console.error('Catalog function error:', err)
    return jsonResp({ success: false, error: err?.message || 'Catalog lookup failed' }, 500)
  }
}
