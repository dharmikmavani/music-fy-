// Direct YouTube Pure-Audio Extractor & Range Proxy
// Strips video track on-the-fly from ANDROID progressive MP4 (itag 18) into pure single-track M4A (audio/mp4, mp4a.40.2)
// with zero PoToken chunk-1 403 blocks, fast parallel 256KB range fetches, and full lockscreen offload support!

import dns from 'node:dns'
try { dns.setDefaultResultOrder('ipv4first') } catch {}

const metaCache = new Map() // videoId -> { url, durationSeconds, headerBuf, totalOutSize, mdatDataStart, chunks, expiresAt }
const headerInflight = new Map() // videoId -> Promise
const fullAudioCache = new Map() // videoId -> Buffer (complete pure audio/mp4 file, LRU max 6 tracks in local dev)
const warmInflight = new Map() // videoId -> Promise
let cachedVisitorData = { value: '', expiresAt: 0 }

const SLICE_BYTES = 256 * 1024 // Parallel 256KB fetches bypass YouTube single-socket speed throttle cleanly

const YT_WATCH_HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  'Accept-Language': 'en-US,en;q=0.9',
}

function parseBoxes(buf, start = 0, end = buf.length) {
  const boxes = []
  let off = start
  while (off + 8 <= end) {
    let size = buf.readUInt32BE(off)
    const type = buf.toString('ascii', off + 4, off + 8)
    let hdr = 8
    if (size === 1 && off + 16 <= end) {
      size = Number(buf.readBigUInt64BE(off + 8))
      hdr = 16
    } else if (size === 0) {
      size = end - off
    }
    if (size < hdr || off + size > end) break
    boxes.push({ type, offset: off, size, hdr })
    off += size
  }
  return boxes
}

async function fetchParallelRange(streamUrl, start, end) {
  const ranges = []
  for (let s = start; s <= end; s += SLICE_BYTES) {
    ranges.push([s, Math.min(end, s + SLICE_BYTES - 1)])
  }
  const out = new Array(ranges.length)
  for (let i = 0; i < ranges.length; i += 6) {
    const batch = ranges.slice(i, i + 6)
    await Promise.all(
      batch.map(async ([s, e], idx) => {
        let lastErr
        for (let attempt = 0; attempt < 2; attempt++) {
          try {
            const res = await fetch(streamUrl, {
              headers: { Range: `bytes=${s}-${e}` },
              signal: AbortSignal.timeout(25000),
            })
            if (!res.ok && res.status !== 206 && res.status !== 200) {
              const err = new Error(`Upstream CDN HTTP ${res.status}`)
              if (res.status === 403 || res.status === 410) throw err
              lastErr = err
              continue
            }
            out[i + idx] = Buffer.from(await res.arrayBuffer())
            return
          } catch (err) {
            if (String(err?.message || '').includes('403') || String(err?.message || '').includes('410')) {
              throw err
            }
            lastErr = err
          }
        }
        throw lastErr || new Error('Upstream chunk timeout')
      })
    )
  }
  return Buffer.concat(out)
}

async function fetchVisitorData(videoId, forceFresh = false) {
  if (!forceFresh && cachedVisitorData.value && Date.now() < cachedVisitorData.expiresAt) {
    return cachedVisitorData.value
  }
  try {
    const embedRes = await fetch(`https://www.youtube.com/embed/${encodeURIComponent(videoId)}`, {
      headers: YT_WATCH_HEADERS,
      signal: AbortSignal.timeout(4000),
    })
    if (embedRes.ok) {
      const html = await embedRes.text()
      const vd = html.match(/"visitorData":"([^"]+)"/)?.[1]
      if (vd) {
        cachedVisitorData = { value: vd, expiresAt: Date.now() + 30 * 60 * 1000 }
        return vd
      }
    }
  } catch {}
  try {
    const watchRes = await fetch(`https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}`, {
      headers: YT_WATCH_HEADERS,
      signal: AbortSignal.timeout(4500),
    })
    if (watchRes.ok) {
      const html = await watchRes.text()
      const vd = html.match(/"visitorData":"([^"]+)"/)?.[1] || ''
      if (vd) {
        cachedVisitorData = { value: vd, expiresAt: Date.now() + 30 * 60 * 1000 }
      }
      return vd
    }
  } catch {}
  return ''
}

function buildAudioOnlyLayout(headBuf, streamUrl, durationSeconds) {
  // Parse ftyp + complete moov from headBuf
  const ftyp = parseBoxes(headBuf).find((b) => b.type === 'ftyp')
  const moov = parseBoxes(headBuf).find((b) => b.type === 'moov')
  if (!ftyp || !moov) {
    throw new Error('Could not parse MP4 moov header')
  }

  const moovChildren = parseBoxes(headBuf, moov.offset + moov.hdr, moov.offset + moov.size)
  const mvhd = moovChildren.find((b) => b.type === 'mvhd')
  const traks = moovChildren.filter((b) => b.type === 'trak')

  let soundTrak = null
  for (const trak of traks) {
    const tKids = parseBoxes(headBuf, trak.offset + trak.hdr, trak.offset + trak.size)
    const mdia = tKids.find((b) => b.type === 'mdia')
    if (!mdia) continue
    const mKids = parseBoxes(headBuf, mdia.offset + mdia.hdr, mdia.offset + mdia.size)
    const hdlr = mKids.find((b) => b.type === 'hdlr')
    if (hdlr && headBuf.toString('ascii', hdlr.offset + hdlr.hdr + 8, hdlr.offset + hdlr.hdr + 12) === 'soun') {
      soundTrak = trak
      break
    }
  }
  if (!mvhd || !soundTrak) {
    throw new Error('No audio track found in stream container')
  }

  const findBoxPath = (parent, types) => {
    let cur = parent
    for (const tp of types) {
      const kids = parseBoxes(headBuf, cur.offset + cur.hdr, cur.offset + cur.size)
      cur = kids.find((b) => b.type === tp)
      if (!cur) return null
    }
    return cur
  }

  const stbl = findBoxPath(soundTrak, ['mdia', 'minf', 'stbl'])
  const stblKids = stbl ? parseBoxes(headBuf, stbl.offset + stbl.hdr, stbl.offset + stbl.size) : []
  const stsc = stblKids.find((b) => b.type === 'stsc')
  const stsz = stblKids.find((b) => b.type === 'stsz')
  const stco = stblKids.find((b) => b.type === 'stco')
  const co64 = stblKids.find((b) => b.type === 'co64')
  const chunkBox = stco || co64
  if (!stsc || !stsz || !chunkBox) {
    throw new Error('Incomplete audio sample table')
  }

  const constSampleSize = headBuf.readUInt32BE(stsz.offset + stsz.hdr + 4)
  const sampleCount = headBuf.readUInt32BE(stsz.offset + stsz.hdr + 8)
  const sampleSizes = new Uint32Array(sampleCount)
  if (constSampleSize > 0) {
    sampleSizes.fill(constSampleSize)
  } else {
    const tblStart = stsz.offset + stsz.hdr + 12
    for (let i = 0; i < sampleCount; i++) {
      sampleSizes[i] = headBuf.readUInt32BE(tblStart + i * 4)
    }
  }

  const chunkCount = headBuf.readUInt32BE(chunkBox.offset + chunkBox.hdr + 4)
  const stscCount = headBuf.readUInt32BE(stsc.offset + stsc.hdr + 4)
  const stscEntries = []
  const scStart = stsc.offset + stsc.hdr + 8
  for (let i = 0; i < stscCount; i++) {
    stscEntries.push({
      firstChunk: headBuf.readUInt32BE(scStart + i * 12) - 1,
      samplesPerChunk: headBuf.readUInt32BE(scStart + i * 12 + 4),
    })
  }

  const ftypBuf = Buffer.from(headBuf.subarray(ftyp.offset, ftyp.offset + ftyp.size))
  const mvhdBuf = Buffer.from(headBuf.subarray(mvhd.offset, mvhd.offset + mvhd.size))
  const newTrakBuf = Buffer.from(headBuf.subarray(soundTrak.offset, soundTrak.offset + soundTrak.size))

  const newMoovSize = 8 + mvhdBuf.length + newTrakBuf.length
  const newMoovHdr = Buffer.alloc(8)
  newMoovHdr.writeUInt32BE(newMoovSize, 0)
  newMoovHdr.write('moov', 4, 'ascii')

  const mdatDataStart = ftypBuf.length + newMoovSize + 8
  const cStart = chunkBox.offset + chunkBox.hdr + 8
  const relChunkOffsetInTrak = chunkBox.offset - soundTrak.offset + chunkBox.hdr + 8

  const chunks = new Array(chunkCount)
  let sampleIdx = 0
  let relOffset = 0
  let stscPtr = 0

  for (let c = 0; c < chunkCount; c++) {
    while (stscPtr + 1 < stscEntries.length && c >= stscEntries[stscPtr + 1].firstChunk) {
      stscPtr++
    }
    const spc = stscEntries[stscPtr]?.samplesPerChunk || 0
    let chunkBytes = 0
    for (let k = 0; k < spc && sampleIdx < sampleCount; k++) {
      chunkBytes += sampleSizes[sampleIdx++]
    }
    const origStart = stco ? headBuf.readUInt32BE(cStart + c * 4) : Number(headBuf.readBigUInt64BE(cStart + c * 8))
    const newAbsOffset = mdatDataStart + relOffset
    if (stco) {
      newTrakBuf.writeUInt32BE(newAbsOffset, relChunkOffsetInTrak + c * 4)
    } else {
      newTrakBuf.writeBigUInt64BE(BigInt(newAbsOffset), relChunkOffsetInTrak + c * 8)
    }
    chunks[c] = {
      origStart,
      size: chunkBytes,
      outStart: newAbsOffset,
      outEnd: newAbsOffset + chunkBytes - 1,
    }
    relOffset += chunkBytes
  }

  const newMdatHdr = Buffer.alloc(8)
  newMdatHdr.writeUInt32BE(8 + relOffset, 0)
  newMdatHdr.write('mdat', 4, 'ascii')

  const headerBuf = Buffer.concat([ftypBuf, newMoovHdr, mvhdBuf, newTrakBuf, newMdatHdr])
  const totalOutSize = mdatDataStart + relOffset

  return {
    url: streamUrl,
    mimeType: 'audio/mp4',
    durationSeconds,
    headerBuf,
    mdatDataStart,
    totalOutSize,
    chunks,
    expiresAt: Date.now() + 4 * 60 * 60 * 1000,
  }
}

async function resolveAudioLayout(videoId, forceFresh = false) {
  if (!forceFresh) {
    const cached = metaCache.get(videoId)
    if (cached && cached.expiresAt > Date.now() + 60_000) {
      return cached
    }
    const inflight = headerInflight.get(videoId)
    if (inflight) return inflight
  }

  const callAndroidPlayer = async (visitorData = '') => {
    const playerRes = await fetch('https://www.youtube.com/youtubei/v1/player?prettyPrint=false', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'User-Agent': 'com.google.android.youtube/20.10.38 (Linux; U; Android 14) gzip',
        ...(visitorData ? { 'X-Goog-Visitor-Id': visitorData } : {}),
      },
      body: JSON.stringify({
        videoId,
        contentCheckOk: true,
        racyCheckOk: true,
        context: {
          client: {
            clientName: 'ANDROID',
            clientVersion: '20.10.38',
            androidSdkVersion: 34,
            ...(visitorData ? { visitorData } : {}),
          },
        },
      }),
      signal: AbortSignal.timeout(9500),
    })
    if (!playerRes.ok) throw new Error(`Player HTTP ${playerRes.status}`)
    const data = await playerRes.json()
    if (data?.playabilityStatus?.status !== 'OK') {
      throw new Error(data?.playabilityStatus?.reason || 'Track unavailable')
    }
    const fmt =
      (data?.streamingData?.formats || []).find((f) => f.itag === 18 && f.url) ||
      (data?.streamingData?.formats || []).find((f) => f.mimeType?.includes('mp4') && f.url)
    if (!fmt?.url) throw new Error('No progressive stream available')
    return { data, fmt }
  }

  const task = (async () => {
    let playerPayload
    try {
      // Fast-path: direct player lookup without blocking 4s on embed HTML scrape
      playerPayload = await callAndroidPlayer('')
    } catch {
      const visitorData = await fetchVisitorData(videoId, true)
      playerPayload = await callAndroidPlayer(visitorData)
    }

    const { data, fmt } = playerPayload
    const durationSeconds = parseInt(data?.videoDetails?.lengthSeconds || '0', 10) || 0

    // Download only the MP4 header (typically ~80-160KB at offset 0) to index all audio chunks in ~300ms!
    let headBuf = await fetchParallelRange(fmt.url, 0, 131071)
    const ftyp = parseBoxes(headBuf).find((b) => b.type === 'ftyp')
    const moovPos = ftyp ? ftyp.offset + ftyp.size : 24
    if (moovPos + 8 <= headBuf.length && headBuf.toString('ascii', moovPos + 4, moovPos + 8) === 'moov') {
      const moovEnd = moovPos + headBuf.readUInt32BE(moovPos)
      if (moovEnd > headBuf.length) {
        const extra = await fetchParallelRange(fmt.url, headBuf.length, moovEnd - 1)
        headBuf = Buffer.concat([headBuf, extra])
      }
    }

    const layout = buildAudioOnlyLayout(headBuf, fmt.url, durationSeconds)
    metaCache.set(videoId, layout)
    return layout
  })()

  headerInflight.set(videoId, task)
  try {
    return await task
  } finally {
    headerInflight.delete(videoId)
  }
}

async function extractPureAudioSlice(videoId, initialLayout, start, end) {
  let layout = initialLayout
  const len = end - start + 1
  const outBuf = Buffer.allocUnsafe(len)

  // 1. Copy header part [start .. min(end, mdatDataStart - 1)] directly from RAM
  if (start < layout.mdatDataStart) {
    const hdrCopyEnd = Math.min(end, layout.mdatDataStart - 1)
    layout.headerBuf.copy(outBuf, 0, start, hdrCopyEnd + 1)
  }

  // 2. Find overlapping audio chunks for [max(start, mdatDataStart) .. end]
  if (end >= layout.mdatDataStart && layout.chunks.length > 0) {
    const dataStart = Math.max(start, layout.mdatDataStart)
    // Binary search first chunk with outEnd >= dataStart
    let lo = 0
    let hi = layout.chunks.length - 1
    while (lo < hi) {
      const mid = (lo + hi) >> 1
      if (layout.chunks[mid].outEnd < dataStart) lo = mid + 1
      else hi = mid
    }

    const needed = []
    for (let i = lo; i < layout.chunks.length; i++) {
      const ch = layout.chunks[i]
      if (ch.outStart > end) break
      if (ch.outEnd >= dataStart) needed.push(ch)
    }

    if (needed.length > 0) {
      const fetchMin = needed[0].origStart
      const last = needed[needed.length - 1]
      const fetchMax = last.origStart + last.size - 1
      let rawSpan
      try {
        rawSpan = await fetchParallelRange(layout.url, fetchMin, fetchMax)
      } catch (err) {
        if (String(err?.message || '').includes('403') || String(err?.message || '').includes('410')) {
          metaCache.delete(videoId)
          layout = await resolveAudioLayout(videoId, true)
          rawSpan = await fetchParallelRange(layout.url, fetchMin, fetchMax)
        } else {
          throw err
        }
      }

      for (const ch of needed) {
        const copyFrom = Math.max(ch.outStart, start)
        const copyTo = Math.min(ch.outEnd, end)
        const inChunkOffset = copyFrom - ch.outStart
        const rawOffset = ch.origStart - fetchMin + inChunkOffset
        const outOffset = copyFrom - start
        const copyLen = copyTo - copyFrom + 1
        rawSpan.copy(outBuf, outOffset, rawOffset, rawOffset + copyLen)
      }
    }
  }

  return outBuf
}

function triggerBackgroundWarmCache(videoId, layout, isLambda) {
  if (isLambda || fullAudioCache.has(videoId) || warmInflight.has(videoId)) return
  if (!layout || layout.totalOutSize > 10 * 1024 * 1024) return

  const p = (async () => {
    try {
      const fullBuf = await extractPureAudioSlice(videoId, layout, 0, layout.totalOutSize - 1)
      if (fullAudioCache.size >= 6) {
        const oldest = fullAudioCache.keys().next().value
        if (oldest) fullAudioCache.delete(oldest)
      }
      fullAudioCache.set(videoId, fullBuf)
    } catch {} finally {
      warmInflight.delete(videoId)
    }
  })()
  warmInflight.set(videoId, p)
}

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Range, Content-Type',
  'Access-Control-Expose-Headers': 'Content-Range, Accept-Ranges, Content-Length, Content-Type',
}

export async function handler(event) {
  if (event.httpMethod === 'OPTIONS') {
    return { statusCode: 204, headers: CORS_HEADERS, body: '' }
  }

  const qs = event.queryStringParameters || {}
  const videoId = (qs.id || '').trim()
  const isCheck = qs.check === '1'
  const isWarm = qs.warm === '1'

  if (!videoId || !/^[a-zA-Z0-9_-]{11}$/.test(videoId)) {
    return {
      statusCode: 400,
      headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
      body: JSON.stringify({ ok: false, error: 'Valid 11-char video id required' }),
    }
  }

  const isLambda = Boolean(process.env.AWS_LAMBDA_FUNCTION_NAME || process.env.LAMBDA_TASK_ROOT)

  try {
    const layout = await resolveAudioLayout(videoId)

    if (isWarm) {
      triggerBackgroundWarmCache(videoId, layout, isLambda)
      return {
        statusCode: 200,
        headers: { ...CORS_HEADERS, 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=1800' },
        body: JSON.stringify({
          ok: true,
          mimeType: 'audio/mp4',
          durationSeconds: layout.durationSeconds,
          contentLength: layout.totalOutSize,
          cached: fullAudioCache.has(videoId),
        }),
      }
    }

    if (isCheck) {
      return {
        statusCode: 200,
        headers: { ...CORS_HEADERS, 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=1800' },
        body: JSON.stringify({
          ok: true,
          mimeType: 'audio/mp4',
          durationSeconds: layout.durationSeconds,
          contentLength: layout.totalOutSize,
        }),
      }
    }

    const total = layout.totalOutSize
    if (event.httpMethod === 'HEAD') {
      return {
        statusCode: 200,
        headers: {
          ...CORS_HEADERS,
          'Content-Type': 'audio/mp4',
          'Accept-Ranges': 'bytes',
          'Content-Length': String(total),
          'Cache-Control': 'public, max-age=1800',
        },
        body: '',
      }
    }

    const cachedFull = fullAudioCache.get(videoId)
    const rawRange = event.headers?.range || event.headers?.Range || ''

    let start = 0
    const m = rawRange.match(/bytes=(\d+)-(\d*)/)
    if (m) {
      start = parseInt(m[1], 10) || 0
    }

    // Serve fast 256KB uncached slices (<1s for startup AND forward seeks on Lambda/mobile!) or full M4A once warm
    const uncachedSlice = 256 * 1024
    const maxSlice = cachedFull ? (isLambda ? 3 * 1024 * 1024 : total) : uncachedSlice

    let end = Math.min(total - 1, maxSlice - 1)
    let isPartialRequest = false
    if (m) {
      isPartialRequest = true
      const reqEnd = m[2] ? parseInt(m[2], 10) : start + maxSlice - 1
      end = Math.min(total - 1, reqEnd, start + maxSlice - 1)
    }

    if (start >= total) {
      return {
        statusCode: 416,
        headers: { ...CORS_HEADERS, 'Content-Range': `bytes */${total}` },
        body: '',
      }
    }

    if (cachedFull) {
      const slice = cachedFull.subarray(start, end + 1)
      const sendFull200 = !isPartialRequest && slice.length === total
      return {
        statusCode: sendFull200 ? 200 : 206,
        isBase64Encoded: true,
        headers: {
          ...CORS_HEADERS,
          'Content-Type': 'audio/mp4',
          'Accept-Ranges': 'bytes',
          'Content-Length': String(slice.length),
          ...(sendFull200 ? {} : { 'Content-Range': `bytes ${start}-${start + slice.length - 1}/${total}` }),
          'Cache-Control': 'public, max-age=1800',
        },
        body: slice.toString('base64'),
      }
    }

    const outBuf = await extractPureAudioSlice(videoId, layout, start, end)
    // Start full M4A background warm cache ONLY AFTER startup chunk completes so it never steals bandwidth!
    triggerBackgroundWarmCache(videoId, layout, isLambda)
    const sendFull200 = !isPartialRequest && outBuf.length === total

    return {
      statusCode: sendFull200 ? 200 : 206,
      isBase64Encoded: true,
      headers: {
        ...CORS_HEADERS,
        'Content-Type': 'audio/mp4',
        'Accept-Ranges': 'bytes',
        'Content-Length': String(outBuf.length),
        ...(sendFull200 ? {} : { 'Content-Range': `bytes ${start}-${start + outBuf.length - 1}/${total}` }),
        'Cache-Control': 'public, max-age=1800',
      },
      body: outBuf.toString('base64'),
    }
  } catch (err) {
    metaCache.delete(videoId)
    return {
      statusCode: 502,
      headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
      body: JSON.stringify({ ok: false, error: err?.message || 'Audio extraction failed' }),
    }
  }
}
