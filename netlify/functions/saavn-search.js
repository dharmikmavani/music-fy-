import { mapSaavnSong, SAAVN_HEADERS } from './_shared/saavn.js'

export async function handler(event) {
  const query = (event.queryStringParameters?.q || '').trim()
  const limit = Math.min(30, Math.max(1, parseInt(event.queryStringParameters?.limit || '20', 10) || 20))

  if (!query) {
    return {
      statusCode: 400,
      headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' },
      body: JSON.stringify({ error: 'Query parameter q is required' }),
    }
  }

  const results = []

  try {
    const apiUrl = `https://www.jiosaavn.com/api.php?__call=search.getResults&_format=json&_marker=0&api_version=4&ctx=web6dot0&n=${limit}&p=1&q=${encodeURIComponent(query)}`
    const res = await fetch(apiUrl, {
      headers: SAAVN_HEADERS,
      signal: AbortSignal.timeout(4500),
    })

    if (res.ok) {
      const data = await res.json()
      const items = Array.isArray(data?.results) ? data.results : []
      for (const item of items) {
        const mapped = mapSaavnSong(item)
        if (mapped) results.push(mapped)
      }
    }
  } catch (err) {
    console.warn('Official JioSaavn proxy note:', err.message)
  }

  return {
    statusCode: 200,
    headers: {
      'Content-Type': 'application/json',
      'Access-Control-Allow-Origin': '*',
      'Cache-Control': 'public, max-age=1800',
    },
    body: JSON.stringify({ success: true, results }),
  }
}
