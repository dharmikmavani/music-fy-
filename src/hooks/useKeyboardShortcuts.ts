import { useEffect } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { usePlayerStore } from '@/stores/playerStore'

export function useKeyboardShortcuts() {
  const { togglePlay, playNext, playPrev, setVolume, volume, toggleMute, toggleShuffle, cycleRepeat, setExpanded, isExpanded } = usePlayerStore(
    useShallow((s) => ({
      togglePlay: s.togglePlay,
      playNext: s.playNext,
      playPrev: s.playPrev,
      setVolume: s.setVolume,
      volume: s.volume,
      toggleMute: s.toggleMute,
      toggleShuffle: s.toggleShuffle,
      cycleRepeat: s.cycleRepeat,
      setExpanded: s.setExpanded,
      isExpanded: s.isExpanded,
    }))
  )

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement
      // Don't intercept when typing in inputs
      if (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable) return

      switch (e.code) {
        case 'Space':
          e.preventDefault()
          togglePlay()
          break
        case 'ArrowRight':
          if (e.shiftKey) { e.preventDefault(); playNext() }
          break
        case 'ArrowLeft':
          if (e.shiftKey) { e.preventDefault(); playPrev() }
          break
        case 'ArrowUp':
          if (e.shiftKey) { e.preventDefault(); setVolume(Math.min(1, volume + 0.1)) }
          break
        case 'ArrowDown':
          if (e.shiftKey) { e.preventDefault(); setVolume(Math.max(0, volume - 0.1)) }
          break
        case 'KeyM':
          if (!e.ctrlKey && !e.metaKey) toggleMute()
          break
        case 'KeyS':
          if (!e.ctrlKey && !e.metaKey) toggleShuffle()
          break
        case 'KeyR':
          if (!e.ctrlKey && !e.metaKey) cycleRepeat()
          break
        case 'KeyE':
          if (!e.ctrlKey && !e.metaKey) setExpanded(!isExpanded)
          break
      }
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [volume, isExpanded, togglePlay, playNext, playPrev, setVolume, toggleMute, toggleShuffle, cycleRepeat, setExpanded])
}
