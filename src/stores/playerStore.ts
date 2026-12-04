import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { Song, QueueItem } from '@/types'
import { shuffleArray } from '@/lib/utils'

interface PlayerStore {
  currentSong: Song | null
  queue: QueueItem[]
  originalQueue: QueueItem[]
  currentIndex: number
  isPlaying: boolean
  volume: number
  isMuted: boolean
  currentTime: number
  duration: number
  isShuffled: boolean
  repeatMode: 'off' | 'all' | 'one'
  isExpanded: boolean
  isQueueVisible: boolean
  playActionSeq: number
  seekToZeroSeq: number
  shareTargetSong: Song | null

  playSong: (song: Song, queue?: Song[]) => void
  playQueue: (songs: Song[], startIndex?: number) => void
  togglePlay: () => void
  playNext: () => void
  advanceOnEnd: () => void
  playPrev: () => void
  setShareTargetSong: (song: Song | null) => void
  setVolume: (volume: number) => void
  toggleMute: () => void
  setCurrentTime: (time: number) => void
  setDuration: (duration: number) => void
  toggleShuffle: () => void
  cycleRepeat: () => void
  setExpanded: (expanded: boolean) => void
  setQueueVisible: (visible: boolean) => void
  addToQueue: (song: Song) => void
  removeFromQueue: (queueId: string) => void
  clearQueue: () => void
  updateSongSource: (songId: string, patch: Partial<Song>) => void
  updateQueueTrackSource: (songId: string, patch: Partial<Song>) => void
  syncNativeTrackIndex: (songId: string, index?: number) => void
}

function toQueueItem(song: Song): QueueItem {
  return { ...song, queueId: `${song.id}-${Date.now()}-${Math.random()}` }
}

export const usePlayerStore = create<PlayerStore>()(
  persist(
    (set, get) => ({
      currentSong: null,
      queue: [],
      originalQueue: [],
      currentIndex: 0,
      isPlaying: false,
      volume: 0.8,
      isMuted: false,
      currentTime: 0,
      duration: 0,
      isShuffled: false,
      repeatMode: 'off',
      isExpanded: false,
      isQueueVisible: false,
      playActionSeq: 0,
      seekToZeroSeq: 0,
      shareTargetSong: null,
      setShareTargetSong: (shareTargetSong) => set({ shareTargetSong }),

      playSong: (song, queue) => {
        const rawList = queue && queue.length > 0 ? queue : [song]
        let idx = rawList.findIndex((s) => s.id === song.id)
        const normalized = idx >= 0 ? rawList : [song, ...rawList]
        if (idx < 0) idx = 0
        const queueItems = normalized.map(toQueueItem)
        const isSameSong = get().currentSong?.id === song.id
        set((s) => ({
          currentSong: song,
          queue: queueItems,
          originalQueue: queueItems,
          currentIndex: idx,
          isPlaying: true,
          currentTime: 0,
          playActionSeq: s.playActionSeq + 1,
          seekToZeroSeq: isSameSong ? s.seekToZeroSeq + 1 : s.seekToZeroSeq,
        }))
      },

      playQueue: (songs, startIndex = 0) => {
        const queueItems = songs.map(toQueueItem)
        set((s) => ({
          queue: queueItems,
          originalQueue: queueItems,
          currentSong: songs[startIndex] || null,
          currentIndex: startIndex,
          isPlaying: true,
          currentTime: 0,
          playActionSeq: s.playActionSeq + 1,
        }))
      },

      togglePlay: () => set((s) => ({ isPlaying: !s.isPlaying })),

      playNext: () => {
        const { queue, currentIndex, isShuffled, playActionSeq, seekToZeroSeq } = get()
        if (!queue.length) return

        if (queue.length === 1) {
          set({ currentTime: 0, isPlaying: true, seekToZeroSeq: seekToZeroSeq + 1, playActionSeq: playActionSeq + 1 })
          return
        }

        let nextIndex = currentIndex + 1
        if (isShuffled) {
          nextIndex = Math.floor(Math.random() * (queue.length - 1))
          if (nextIndex >= currentIndex) nextIndex += 1
        }
        if (nextIndex >= queue.length) {
          nextIndex = 0
        }
        const nextSong = queue[nextIndex]
        const isSameSong = nextSong?.id === get().currentSong?.id
        set({
          currentSong: nextSong,
          currentIndex: nextIndex,
          currentTime: 0,
          isPlaying: true,
          playActionSeq: playActionSeq + 1,
          seekToZeroSeq: isSameSong ? seekToZeroSeq + 1 : seekToZeroSeq,
        })
      },

      advanceOnEnd: () => {
        const { queue, currentIndex, repeatMode, isShuffled, playActionSeq, seekToZeroSeq } = get()
        if (!queue.length) return
        if (repeatMode === 'one') {
          set({ currentTime: 0, isPlaying: true, seekToZeroSeq: seekToZeroSeq + 1, playActionSeq: playActionSeq + 1 })
          return
        }
        let nextIndex = currentIndex + 1
        if (isShuffled && queue.length > 1) {
          nextIndex = Math.floor(Math.random() * (queue.length - 1))
          if (nextIndex >= currentIndex) nextIndex += 1
        }
        if (nextIndex >= queue.length) {
          if (repeatMode === 'all') nextIndex = 0
          else {
            set({ isPlaying: false })
            return
          }
        }
        const nextSong = queue[nextIndex]
        const isSameSong = nextSong?.id === get().currentSong?.id
        set({
          currentSong: nextSong,
          currentIndex: nextIndex,
          currentTime: 0,
          isPlaying: true,
          playActionSeq: playActionSeq + 1,
          seekToZeroSeq: isSameSong ? seekToZeroSeq + 1 : seekToZeroSeq,
        })
      },

      playPrev: () => {
        const { queue, currentIndex, currentTime, repeatMode, playActionSeq, seekToZeroSeq } = get()
        if (!queue.length) return
        if (currentTime > 3) {
          set({ currentTime: 0, isPlaying: true, seekToZeroSeq: seekToZeroSeq + 1 })
          return
        }
        let prevIndex = currentIndex - 1
        if (prevIndex < 0) {
          prevIndex = repeatMode === 'all' && queue.length > 1 ? queue.length - 1 : 0
        }
        const prevSong = queue[prevIndex]
        const isSameSong = prevSong?.id === get().currentSong?.id
        if (prevSong) {
          set({
            currentSong: prevSong,
            currentIndex: prevIndex,
            currentTime: 0,
            isPlaying: true,
            playActionSeq: playActionSeq + 1,
            seekToZeroSeq: isSameSong || prevIndex === 0 ? seekToZeroSeq + 1 : seekToZeroSeq,
          })
        }
      },

      setVolume: (volume) => set({ volume: Math.max(0, Math.min(1, volume)), isMuted: false }),
      toggleMute: () => set((s) => ({ isMuted: !s.isMuted })),
      setCurrentTime: (currentTime) => set({ currentTime }),
      setDuration: (duration) => set({ duration }),

      toggleShuffle: () => {
        const { isShuffled, originalQueue, queue, currentIndex } = get()
        if (!isShuffled) {
          const currentSong = queue[currentIndex]
          if (!currentSong) return
          const rest = queue.filter((_, i) => i !== currentIndex)
          const shuffled = [currentSong, ...shuffleArray(rest)]
          set({ isShuffled: true, queue: shuffled, currentIndex: 0 })
        } else {
          const currentSong = get().currentSong
          const idx = originalQueue.findIndex((s) => s.id === currentSong?.id)
          set({ isShuffled: false, queue: originalQueue, currentIndex: Math.max(0, idx) })
        }
      },

      cycleRepeat: () => {
        const { repeatMode } = get()
        const modes: Array<'off' | 'all' | 'one'> = ['off', 'all', 'one']
        const idx = modes.indexOf(repeatMode)
        set({ repeatMode: modes[(idx + 1) % modes.length] })
      },

      setExpanded: (isExpanded) => set({ isExpanded }),
      setQueueVisible: (isQueueVisible) => set({ isQueueVisible }),

      addToQueue: (song) => {
        const item = toQueueItem(song)
        set((s) => ({ queue: [...s.queue, item] }))
      },

      removeFromQueue: (queueId) => {
        set((s) => ({
          queue: s.queue.filter((q) => q.queueId !== queueId),
        }))
      },

      clearQueue: () => set((s) => ({ queue: [], currentSong: null, isPlaying: false, currentIndex: 0, playActionSeq: s.playActionSeq + 1 })),

      updateSongSource: (songId, patch) => {
        set((s) => {
          if (!s.currentSong || s.currentSong.id !== songId) return s
          const updatedCurrent = { ...s.currentSong, ...patch }
          const patchItem = (item: QueueItem) => (item.id === songId ? { ...item, ...patch } : item)
          return {
            currentSong: updatedCurrent,
            queue: s.queue.map(patchItem),
            originalQueue: s.originalQueue.map(patchItem),
          }
        })
      },

      updateQueueTrackSource: (songId, patch) => {
        set((s) => {
          const patchItem = (item: QueueItem) => (item.id === songId ? { ...item, ...patch } : item)
          return {
            currentSong: s.currentSong?.id === songId ? { ...s.currentSong, ...patch } : s.currentSong,
            queue: s.queue.map(patchItem),
            originalQueue: s.originalQueue.map(patchItem),
          }
        })
      },

      syncNativeTrackIndex: (songId, index) => {
        const { queue } = get()
        const found = queue.findIndex((s) => s.id === songId)
        const resolvedIdx =
          found >= 0
            ? found
            : typeof index === 'number' && index >= 0 && index < queue.length
            ? index
            : -1
        if (resolvedIdx >= 0 && queue[resolvedIdx]) {
          set({
            currentSong: queue[resolvedIdx],
            currentIndex: resolvedIdx,
            currentTime: 0,
            isPlaying: true,
          })
        }
      },
    }),
    {
      name: 'my-music-player',
      partialize: (state) => ({
        volume: state.volume,
        isMuted: state.isMuted,
        isShuffled: state.isShuffled,
        repeatMode: state.repeatMode,
      }),
    }
  )
)
