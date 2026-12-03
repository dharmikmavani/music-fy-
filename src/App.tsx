import React from 'react'
import { Routes, Route, Navigate, Outlet } from 'react-router-dom'
import { useAuth } from '@/hooks/useAuth'
import { useAuthStore } from '@/stores/authStore'
import { useKeyboardShortcuts } from '@/hooks/useKeyboardShortcuts'
import { Sidebar } from '@/components/layout/Sidebar'
import { MobileNav } from '@/components/layout/MobileNav'
import { MobileHeader } from '@/components/layout/MobileHeader'
import { MusicPlayer } from '@/components/player/MusicPlayer'
import { LoginPage } from '@/pages/LoginPage'
import { HomePage } from '@/pages/HomePage'
import { SongsPage } from '@/pages/SongsPage'
import { AlbumsPage } from '@/pages/AlbumsPage'
import { AlbumDetailPage } from '@/pages/AlbumDetailPage'
import { ArtistsPage } from '@/pages/ArtistsPage'
import { FavouritesPage } from '@/pages/FavouritesPage'
import { RecentlyPlayedPage } from '@/pages/RecentlyPlayedPage'
import { SearchPage } from '@/pages/SearchPage'
import { PlaylistsPage } from '@/pages/PlaylistsPage'
import { SettingsPage } from '@/pages/SettingsPage'
import { AdminDashboard } from '@/pages/admin/AdminDashboard'
import { UploadPage } from '@/pages/admin/UploadPage'
import { UsersPage } from '@/pages/admin/UsersPage'

function AppShell() {
  useKeyboardShortcuts()
  return (
    <div className="flex flex-col md:flex-row min-h-screen bg-brand-black text-brand-text">
      <Sidebar />
      <MobileHeader />
      <main className="flex-1 md:ml-60 p-4 md:p-8 pb-[calc(11.5rem+env(safe-area-inset-bottom,0px))] md:pb-36 max-w-7xl w-full overflow-x-hidden">
        <Outlet />
      </main>
      <MobileNav />
      <MusicPlayer />
    </div>
  )
}

function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { user, isLoading } = useAuthStore()
  if (isLoading) {
    return (
      <div className="min-h-screen bg-brand-black flex items-center justify-center">
        <div className="text-center space-y-3">
          <div className="w-14 h-14 rounded-2xl bg-gradient-to-tr from-[#fa2d48] to-[#fb5870] flex items-center justify-center mx-auto shadow-[0_4px_20px_rgba(250,45,72,0.4)] animate-pulse">
            <svg viewBox="0 0 24 24" fill="currentColor" className="w-7 h-7 text-white">
              <path d="M12 3v10.55c-.59-.34-1.27-.55-2-.55-2.21 0-4 1.79-4 4s1.79 4 4 4 4-1.79 4-4V7h4V3h-6z" />
            </svg>
          </div>
          <p className="text-[#fa2d48] text-xs font-bold uppercase tracking-widest animate-pulse">Loading Music-fy...</p>
        </div>
      </div>
    )
  }
  if (!user) return <Navigate to="/login" replace />
  return <>{children}</>
}

function AdminRoute({ children }: { children: React.ReactNode }) {
  const { isAdmin } = useAuthStore()
  if (!isAdmin) return <Navigate to="/" replace />
  return <>{children}</>
}

export default function App() {
  // Global auth session listener active for entire app lifecycle
  useAuth()

  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/" element={<ProtectedRoute><AppShell /></ProtectedRoute>}>
        <Route index element={<HomePage />} />
        <Route path="songs" element={<SongsPage />} />
        <Route path="albums" element={<AlbumsPage />} />
        <Route path="albums/:id" element={<AlbumDetailPage />} />
        <Route path="artists" element={<ArtistsPage />} />
        <Route path="search" element={<SearchPage />} />
        <Route path="favourites" element={<FavouritesPage />} />
        <Route path="recent" element={<RecentlyPlayedPage />} />
        <Route path="playlists" element={<PlaylistsPage />} />
        <Route path="settings" element={<SettingsPage />} />
        <Route path="upload" element={<UploadPage />} />
        <Route path="admin" element={<AdminRoute><AdminDashboard /></AdminRoute>} />
        <Route path="admin/upload" element={<UploadPage />} />
        <Route path="admin/users" element={<AdminRoute><UsersPage /></AdminRoute>} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  )
}
