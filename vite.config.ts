import { defineConfig, type Plugin } from 'vite'
import { fileURLToPath, URL } from 'node:url'
import dns from 'node:dns'
try { dns.setDefaultResultOrder('ipv4first') } catch {}
// @ts-ignore
import { handler as ytHandler } from './netlify/functions/yt-search.js'
// @ts-ignore
import { handler as spotifyHandler } from './netlify/functions/spotify-search.js'
// @ts-ignore
import { handler as saavnHandler } from './netlify/functions/saavn-search.js'
// @ts-ignore
import { handler as catalogHandler } from './netlify/functions/catalog.js'
// @ts-ignore
import { handler as ytAudioHandler } from './netlify/functions/yt-audio.js'

function streamingDevPlugin(): Plugin {
  return {
    name: 'streaming-dev-proxy',
    configureServer(server) {
      server.middlewares.use('/api/yt-audio', async (req, res) => {
        try {
          const url = new URL(req.url || '', 'http://localhost')
          const queryStringParameters = Object.fromEntries(url.searchParams.entries())
          const result: any = await ytAudioHandler({
            httpMethod: req.method || 'GET',
            headers: req.headers,
            queryStringParameters,
          })
          Object.entries(result.headers || {}).forEach(([k, v]) => {
            res.setHeader(k, String(v))
          })
          res.statusCode = result.statusCode || 200
          res.end(result.isBase64Encoded ? Buffer.from(result.body, 'base64') : result.body)
        } catch (e: any) {
          res.statusCode = 500
          res.end(JSON.stringify({ ok: false, error: e.message }))
        }
      })

      server.middlewares.use('/api/catalog', async (req, res) => {
        try {
          const url = new URL(req.url || '', 'http://localhost')
          const queryStringParameters = Object.fromEntries(url.searchParams.entries())
          const result: any = await catalogHandler({ queryStringParameters })
          res.setHeader('Access-Control-Allow-Origin', '*')
          res.setHeader('Content-Type', 'application/json')
          Object.entries(result.headers || {}).forEach(([k, v]) => {
            res.setHeader(k, String(v))
          })
          res.statusCode = result.statusCode || 200
          res.end(result.isBase64Encoded ? Buffer.from(result.body, 'base64') : result.body)
        } catch (e: any) {
          res.statusCode = 500
          res.end(JSON.stringify({ error: e.message }))
        }
      })

      server.middlewares.use('/api/saavn-search', async (req, res) => {
        try {
          const url = new URL(req.url || '', 'http://localhost')
          const q = url.searchParams.get('q') || ''
          const limit = url.searchParams.get('limit') || '15'
          const result = await saavnHandler({ queryStringParameters: { q, limit } })
          res.setHeader('Content-Type', 'application/json')
          res.setHeader('Access-Control-Allow-Origin', '*')
          res.statusCode = result.statusCode || 200
          res.end(result.body)
        } catch (e: any) {
          res.statusCode = 500
          res.end(JSON.stringify({ error: e.message }))
        }
      })

      server.middlewares.use('/api/yt-search', async (req, res) => {
        try {
          const url = new URL(req.url || '', 'http://localhost')
          const q = url.searchParams.get('q') || ''
          const result = await ytHandler({ queryStringParameters: { q } })
          res.setHeader('Content-Type', 'application/json')
          res.setHeader('Access-Control-Allow-Origin', '*')
          res.statusCode = result.statusCode || 200
          res.end(result.body)
        } catch (e: any) {
          res.statusCode = 500
          res.end(JSON.stringify({ error: e.message }))
        }
      })

      server.middlewares.use('/api/spotify-search', async (req, res) => {
        try {
          const url = new URL(req.url || '', 'http://localhost')
          const q = url.searchParams.get('q') || ''
          const trackId = url.searchParams.get('trackId') || ''
          const result = await spotifyHandler({ queryStringParameters: { q, trackId } })
          res.setHeader('Content-Type', 'application/json')
          res.setHeader('Access-Control-Allow-Origin', '*')
          res.statusCode = result.statusCode || 200
          res.end(result.body)
        } catch (e: any) {
          res.statusCode = 500
          res.end(JSON.stringify({ error: e.message }))
        }
      })
    },
  }
}

export default defineConfig({
  plugins: [streamingDevPlugin()],
  oxc: {
    jsx: {
      runtime: 'automatic',
    },
  },
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  define: {
    'process.env': {},
  },
})
