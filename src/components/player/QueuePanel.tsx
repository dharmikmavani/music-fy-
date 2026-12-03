import { X, GripVertical, Music } from 'lucide-react'
import { usePlayerStore } from '@/stores/playerStore'
import { AlbumArt } from '@/components/ui/AlbumArt'
import { formatDuration } from '@/lib/utils'

export function QueuePanel() {
  const { queue, currentIndex, isQueueVisible, setQueueVisible, playSong, removeFromQueue } = usePlayerStore()

  if (!isQueueVisible) return null

  return (
    <>
      {/* Backdrop to close queue by tapping outside */}
      <div
        className="fixed inset-0 z-[95] bg-black/50 backdrop-blur-sm transition-opacity"
        onClick={() => setQueueVisible(false)}
        aria-label="Close queue backdrop"
      />

      <div className="fixed right-0 bottom-20 md:bottom-24 top-0 w-80 max-w-[85vw] glass-dark border-l border-brand-border z-[100] flex flex-col overflow-hidden shadow-2xl animate-in slide-in-from-right duration-200">
        <div className="flex items-center justify-between p-4 border-b border-brand-border">
          <h3 className="font-semibold text-brand-text">Playing Queue ({queue.length})</h3>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation()
              setQueueVisible(false)
            }}
            className="p-2 hover:bg-white/10 rounded-full transition-colors active:scale-95 text-brand-muted hover:text-brand-text"
            title="Close Queue"
          >
            <X size={18} />
          </button>
        </div>
      <div className="flex-1 overflow-y-auto">
        {queue.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-full gap-3 text-brand-muted p-6 text-center">
            <Music size={40} className="opacity-40" />
            <p className="text-sm">Queue is empty</p>
            <p className="text-xs">Songs will appear here when you play them</p>
          </div>
        ) : (
          <div className="p-2 space-y-1">
            {queue.map((item, idx) => (
              <div
                key={item.queueId}
                className={`flex items-center gap-3 p-2 rounded-lg cursor-pointer transition-colors ${idx === currentIndex ? 'bg-brand-burgundy/30 border border-brand-burgundy/40' : 'hover:bg-white/5'}`}
                onClick={() => playSong(item, queue)}
              >
                <GripVertical size={14} className="text-brand-border flex-shrink-0" />
                <AlbumArt src={item.signed_artwork_url || item.artwork_url} size="xs" />
                <div className="flex-1 min-w-0">
                  <p className={`text-xs font-medium truncate ${idx === currentIndex ? 'text-brand-gold font-semibold' : 'text-brand-text'}`}>{item.title}</p>
                  <p className="text-xs text-brand-muted truncate">{item.artist}</p>
                </div>
                <span className="text-xs text-brand-muted tabular-nums flex-shrink-0">{formatDuration(item.duration_seconds)}</span>
                <button
                  onClick={(e) => { e.stopPropagation(); removeFromQueue(item.queueId) }}
                  className="p-1 hover:text-red-400 text-brand-muted transition-colors flex-shrink-0"
                  title="Remove from queue"
                >
                  <X size={12} />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  </>
  )
}
