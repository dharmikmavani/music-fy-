export function SongRowSkeleton() {
  return (
    <div className="flex items-center gap-4 p-3 rounded-xl animate-pulse">
      <div className="w-4 h-4 bg-brand-border rounded" />
      <div className="w-12 h-12 bg-brand-border rounded-lg flex-shrink-0" />
      <div className="flex-1 space-y-2">
        <div className="h-4 bg-brand-border rounded w-3/4" />
        <div className="h-3 bg-brand-border rounded w-1/2" />
      </div>
      <div className="h-3 bg-brand-border rounded w-10" />
    </div>
  )
}

export function AlbumCardSkeleton() {
  return (
    <div className="animate-pulse space-y-3">
      <div className="aspect-square bg-brand-border rounded-xl" />
      <div className="h-4 bg-brand-border rounded w-3/4" />
      <div className="h-3 bg-brand-border rounded w-1/2" />
    </div>
  )
}

export function PageSkeleton() {
  return (
    <div className="space-y-6 p-6">
      <div className="h-8 bg-brand-border rounded w-1/3 animate-pulse" />
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {Array.from({ length: 8 }).map((_, i) => <AlbumCardSkeleton key={i} />)}
      </div>
    </div>
  )
}
