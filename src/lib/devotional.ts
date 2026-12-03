import type { Song } from '@/types'

// Long keywords that are safe for substring matching
const DEVOTIONAL_SUBSTRINGS = [
  'bhakti', 'devotional', 'bhajan', 'aarti', 'arti', 'chalisa', 'mantra', 'stuti', 'dhun', 'kirtan', 'shlok', 'slok',
  'krishna', 'radha', 'radhe', 'kanha', 'shyam', 'murlidhar', 'govind', 'gopal', 'hari', 'vishnu',
  'shiva', 'mahadev', 'bhole', 'bholenath', 'shankar', 'om namah shivay', 'har har mahadev', 'rudra', 'kailash',
  'hanuman', 'bajrangbali', 'maruti', 'anjani', 'sankatmochan',
  'ganesh', 'ganpati', 'vinayak', 'gajanand', 'lambodar', 'bappa',
  'raghunandan', 'ayodhya', 'siya ram', 'jai shree ram', 'ram stuti', 'rameshbhai', 'ojha', 'oza',
  'mataji', 'ambemaa', 'durga', 'kali', 'laxmi', 'saraswati', 'mogal', 'khodiyar', 'chamunda', 'navratri', 'garba',
  'swaminarayan', 'spiritual', 'prarthana', 'darshan', 'brahma', 'vedic',
  'namo namo', 'achyutam', 'govinda', 'madhav', 'jyotirling', 'jyotirlinga', 'jyortilingani', 'ashtakam', 'stotram'
]

// Short keywords that MUST match on word boundaries only (to avoid matching "aprampaar", "from", "welcome", "room")
const DEVOTIONAL_WORDS_REGEX = /\b(ram|shree ram|sita ram|om|sai|shiv|god|ambe|puja|mandir)\b/i

/**
 * Checks if a song belongs to God / Bhakti / Devotional genre based on title, artist, album, or genre tag.
 */
export function isDevotionalSong(song?: Song | null): boolean {
  if (!song) return false
  const text = `${song.title || ''} ${song.artist || ''} ${song.genre || ''} ${song.album?.title || ''}`.toLowerCase()

  // 1. Check specific devotional artist names
  const artistLower = (song.artist || '').toLowerCase()
  if (
    artistLower.includes('rameshbhai') ||
    artistLower.includes('gulshan kumar') ||
    artistLower.includes('anuradha paudwal') ||
    artistLower.includes('lakhbir') ||
    artistLower.includes('ojha') ||
    artistLower.includes('oza') ||
    artistLower.includes('jaya kishori') ||
    artistLower.includes('hansraj raghuwanshi')
  ) {
    return true
  }

  // 2. Check multi-char substrings
  if (DEVOTIONAL_SUBSTRINGS.some((kw) => text.includes(kw))) {
    return true
  }

  // 3. Check exact word boundary for short words
  return DEVOTIONAL_WORDS_REGEX.test(text)
}

/**
 * Filters a list of songs to only include God / Bhakti / Devotional tracks.
 */
export function getDevotionalSongs(songs: Song[]): Song[] {
  return songs.filter(isDevotionalSong)
}
