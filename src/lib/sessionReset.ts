import { queryClient } from '@/lib/queryClient'
import { useLibraryStore } from '@/stores/libraryStore'
import { usePlayerStore } from '@/stores/playerStore'
import { usePlaylistStore } from '@/stores/playlistStore'

let lastIsolatedUserId: string | null | undefined = undefined

/**
 * Ensures React Query caches, in-memory library lists, local persisted playlists,
 * and active player state never leak across user accounts on the same device.
 */
export function syncUserIsolationScope(
  nextUserId: string | null,
  options?: { forceReset?: boolean }
) {
  const forceReset = options?.forceReset ?? false
  const userChanged = lastIsolatedUserId !== undefined && lastIsolatedUserId !== nextUserId

  if (forceReset || userChanged || nextUserId === null) {
    queryClient.cancelQueries().catch(() => {})
    queryClient.clear()
    useLibraryStore.setState({
      songs: [],
      albums: [],
      playlists: [],
      favourites: [],
      recentlyPlayed: [],
    })
    usePlayerStore.getState().clearQueue()
  }

  lastIsolatedUserId = nextUserId
  usePlaylistStore.getState().setActiveUser(nextUserId)
}
