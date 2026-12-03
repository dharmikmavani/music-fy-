// Shared Official JioSaavn API Helpers & Pure-JS DES-ECB 320kbps Stream Decryptor

const PC1 = [57,49,41,33,25,17,9,1,58,50,42,34,26,18,10,2,59,51,43,35,27,19,11,3,60,52,44,36,63,55,47,39,31,23,15,7,62,54,46,38,30,22,14,6,61,53,45,37,29,21,13,5,28,20,12,4]
const PC2 = [14,17,11,24,1,5,3,28,15,6,21,10,23,19,12,4,26,8,16,7,27,20,13,2,41,52,31,37,47,55,30,40,51,45,33,48,44,49,39,56,34,53,46,42,50,36,29,32]
const IP = [58,50,42,34,26,18,10,2,60,52,44,36,28,20,12,4,62,54,46,38,30,22,14,6,64,56,48,40,32,24,16,8,57,49,41,33,25,17,9,1,59,51,43,35,27,19,11,3,61,53,45,37,29,21,13,5,63,55,47,39,31,23,15,7]
const FP = [40,8,48,16,56,24,64,32,39,7,47,15,55,23,63,31,38,6,46,14,54,22,62,30,37,5,45,13,53,21,61,29,36,4,44,12,52,20,60,28,35,3,43,11,51,19,59,27,34,2,42,10,50,18,58,26,33,1,41,9,49,17,57,25]
const E = [32,1,2,3,4,5,4,5,6,7,8,9,8,9,10,11,12,13,12,13,14,15,16,17,16,17,18,19,20,21,20,21,22,23,24,25,24,25,26,27,28,29,28,29,30,31,32,1]
const P = [16,7,20,21,29,12,28,17,1,15,23,26,5,18,31,10,2,8,24,14,32,27,3,9,19,13,30,6,22,11,4,25]
const SHIFTS = [1,1,2,2,2,2,2,2,1,2,2,2,2,2,2,1]
const SBOX = [
  [14,4,13,1,2,15,11,8,3,10,6,12,5,9,0,7,0,15,7,4,14,2,13,1,10,6,12,11,9,5,3,8,4,1,14,8,13,6,2,11,15,12,9,7,3,10,5,0,15,12,8,2,4,9,1,7,5,11,3,14,10,0,6,13],
  [15,1,8,14,6,11,3,4,9,7,2,13,12,0,5,10,3,13,4,7,15,2,8,14,12,0,1,10,6,9,11,5,0,14,7,11,10,4,13,1,5,8,12,6,9,3,2,15,13,8,10,1,3,15,4,2,11,6,7,12,0,5,14,9],
  [10,0,9,14,6,3,15,5,1,13,12,7,11,4,2,8,13,7,0,9,3,4,6,10,2,8,5,14,12,11,15,1,13,6,4,9,8,15,3,0,11,1,2,12,5,10,14,7,1,10,13,0,6,9,8,7,4,15,14,3,11,5,2,12],
  [7,13,14,3,0,6,9,10,1,2,8,5,11,12,4,15,13,8,11,5,6,15,0,3,4,7,2,12,1,10,14,9,10,6,9,0,12,11,7,13,15,1,3,14,5,2,8,4,3,15,0,6,10,1,13,8,9,4,5,11,12,7,2,14],
  [2,12,4,1,7,10,11,6,8,5,3,15,13,0,14,9,14,11,2,12,4,7,13,1,5,0,15,10,3,9,8,6,4,2,1,11,10,13,7,8,15,9,12,5,6,3,0,14,11,8,12,7,1,14,2,13,6,15,0,9,10,4,5,3],
  [12,1,10,15,9,2,6,8,0,13,3,4,14,7,5,11,10,15,4,2,7,12,9,5,6,1,13,14,0,11,3,8,9,14,15,5,2,8,12,3,7,0,4,10,1,13,11,6,4,3,2,12,9,5,15,10,11,14,1,7,6,0,8,13],
  [4,11,2,14,15,0,8,13,3,12,9,7,5,10,6,1,13,0,11,7,4,9,1,10,14,3,5,12,2,15,8,6,1,4,11,13,12,3,7,14,10,15,6,8,0,5,9,2,6,11,13,8,1,4,10,7,9,5,0,15,14,2,3,12],
  [13,2,8,4,6,15,11,1,10,9,3,14,5,0,12,7,1,15,13,8,10,3,7,4,12,5,6,11,0,14,9,2,7,11,4,1,9,12,14,2,0,6,10,13,15,3,5,8,2,1,14,7,4,10,8,13,15,12,9,0,3,5,6,11],
]

const perm = (bits, tbl) => tbl.map((i) => bits[i - 1])
const bytesToBits = (buf) => Array.from(buf).flatMap((b) => Array.from({ length: 8 }, (_, i) => (b >> (7 - i)) & 1))
const bitsToBytes = (bits) =>
  Buffer.from(Array.from({ length: bits.length / 8 }, (_, i) => bits.slice(i * 8, i * 8 + 8).reduce((a, b) => (a << 1) | b, 0)))

let cachedSubkeys = null
function getDecryptSubkeys() {
  if (cachedSubkeys) return cachedSubkeys
  let k = perm(bytesToBits(Buffer.from('38346591', 'utf8')), PC1)
  let C = k.slice(0, 28)
  let D = k.slice(28)
  const keys = SHIFTS.map((sh) => {
    C = C.slice(sh).concat(C.slice(0, sh))
    D = D.slice(sh).concat(D.slice(0, sh))
    return perm(C.concat(D), PC2)
  })
  cachedSubkeys = keys.reverse()
  return cachedSubkeys
}

export function desDecryptEcb(b64) {
  const keys = getDecryptSubkeys()
  const raw = Buffer.from(b64, 'base64')
  const out = []
  for (let off = 0; off + 8 <= raw.length; off += 8) {
    const b = perm(bytesToBits(raw.subarray(off, off + 8)), IP)
    let L = b.slice(0, 32)
    let R = b.slice(32)
    for (let r = 0; r < 16; r++) {
      const x = perm(R, E).map((bit, i) => bit ^ keys[r][i])
      const sb = []
      for (let s = 0; s < 8; s++) {
        const c = x.slice(s * 6, s * 6 + 6)
        const row = (c[0] << 1) | c[5]
        const col = (c[1] << 3) | (c[2] << 2) | (c[3] << 1) | c[4]
        const v = SBOX[s][row * 16 + col]
        sb.push((v >> 3) & 1, (v >> 2) & 1, (v >> 1) & 1, v & 1)
      }
      const f = perm(sb, P)
      const nextR = L.map((bit, i) => bit ^ f[i])
      L = R
      R = nextR
    }
    out.push(...bitsToBytes(perm(R.concat(L), FP)))
  }
  const pad = out[out.length - 1]
  return Buffer.from(pad >= 1 && pad <= 8 ? out.slice(0, -pad) : out).toString('utf8')
}

export function decodeHtml(str) {
  return String(str || '')
    .replace(/&quot;/g, '"')
    .replace(/&#039;|&apos;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .trim()
}

export const SAAVN_HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
  Accept: 'application/json',
}

export function scaleSaavnImg(rawImg) {
  return String(rawImg || '/apple-touch-icon.png')
    .replace(/-(50x50|150x150)\./i, '-500x500.')
    .replace(/^http:\/\//i, 'https://')
}

export function mapSaavnSong(item) {
  const enc = item?.more_info?.encrypted_media_url
  if (!enc) return null
  let decrypted = ''
  try {
    decrypted = desDecryptEcb(enc).trim()
  } catch {
    return null
  }
  if (!decrypted || !decrypted.includes('saavncdn')) return null

  const is320 = item.more_info?.['320kbps'] === 'true'
  const streamUrl = decrypted
    .replace(/_96\.mp4$/i, is320 ? '_320.mp4' : '_160.mp4')
    .replace(/^http:\/\//i, 'https://')

  const primaryArtists = (item.more_info?.artistMap?.primary_artists || [])
    .map((a) => a.name)
    .filter(Boolean)
  const roleArtists = (item.more_info?.artistMap?.artists || [])
    .filter((a) => a.role === 'singer' || a.role === 'music' || a.role === 'primary_artists')
    .map((a) => a.name)
    .filter(Boolean)
  const artistRaw =
    primaryArtists.join(', ') ||
    Array.from(new Set(roleArtists)).slice(0, 3).join(', ') ||
    item.more_info?.music ||
    item.more_info?.singers ||
    'Unknown Artist'

  return {
    id: `saavn_${item.id}`,
    title: decodeHtml(item.title || item.song),
    artist: decodeHtml(artistRaw),
    album: decodeHtml(item.more_info?.album || 'Single'),
    artworkUrl: scaleSaavnImg(item.image),
    durationSeconds: parseInt(item.more_info?.duration, 10) || 210,
    releaseYear: parseInt(item.year, 10) || new Date().getFullYear(),
    genre: decodeHtml(item.language ? `${item.language.charAt(0).toUpperCase()}${item.language.slice(1)}` : 'Lossless Audio'),
    source: 'saavn',
    streamUrl,
    previewUrl: streamUrl,
    qualityBadge: is320 ? '320 Kbps Lossless Master' : 'High Quality Stream',
    playCount: parseInt(item.play_count, 10) || 0,
  }
}

export function mapSaavnAlbum(item, fallbackArtist = 'Various Artists') {
  const artists =
    (item.more_info?.artistMap?.primary_artists || []).map((a) => a.name).filter(Boolean).join(', ') ||
    item.more_info?.music ||
    item.primaryArtists ||
    item.subtitle ||
    fallbackArtist
  return {
    id: `saavn_album_${item.id}`,
    title: decodeHtml(item.title || item.name || 'Album'),
    artist: decodeHtml(artists),
    artworkUrl: scaleSaavnImg(item.image),
    year: parseInt(item.year || item.more_info?.release_date?.slice(0, 4), 10) || new Date().getFullYear(),
    genre: decodeHtml(item.language ? `${item.language.charAt(0).toUpperCase()}${item.language.slice(1)} Album` : 'Album Release'),
    trackCount: parseInt(item.more_info?.song_count || item.song_count || item.songCount, 10) || 1,
    source: 'saavn',
  }
}

export async function saavnCall(params, timeoutMs = 5000) {
  const qs = new URLSearchParams({
    _format: 'json',
    _marker: '0',
    api_version: '4',
    ctx: 'web6dot0',
    ...params,
  })
  const res = await fetch(`https://www.jiosaavn.com/api.php?${qs.toString()}`, {
    headers: SAAVN_HEADERS,
    signal: AbortSignal.timeout(timeoutMs),
  })
  if (!res.ok) throw new Error(`Saavn HTTP ${res.status}`)
  return res.json()
}
