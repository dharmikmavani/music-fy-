import { NavLink } from 'react-router-dom'
import { Music, Disc3, Mic2, Heart, Clock, ListMusic, Settings, Upload, Users, LayoutDashboard, LogOut, Search, Sun, Moon, Sparkles } from 'lucide-react'
import { useAuthStore } from '@/stores/authStore'
import { useThemeStore } from '@/stores/themeStore'
import { AlbumArt } from '@/components/ui/AlbumArt'

const listenerNav = [
  { to: '/', icon: LayoutDashboard, label: 'Home' },
  { to: '/songs', icon: Music, label: 'Songs' },
  { to: '/albums', icon: Disc3, label: 'Albums' },
  { to: '/artists', icon: Mic2, label: 'Artists' },
  { to: '/search', icon: Search, label: 'Search' },
  { to: '/upload', icon: Sparkles, label: 'Add Songs' },
  { to: '/favourites', icon: Heart, label: 'Favourites' },
  { to: '/recent', icon: Clock, label: 'Recently Played' },
  { to: '/playlists', icon: ListMusic, label: 'Playlists' },
]

const adminNav = [
  { to: '/admin', icon: LayoutDashboard, label: 'Dashboard' },
  { to: '/admin/upload', icon: Sparkles, label: 'Add / Upload Music' },
  { to: '/admin/users', icon: Users, label: 'Manage Users' },
]

export function Sidebar() {
  const { user, isAdmin, signOut } = useAuthStore()
  const { theme, toggleTheme } = useThemeStore()

  const linkClass = ({ isActive }: { isActive: boolean }) =>
    `flex items-center gap-3 px-3.5 py-2.5 rounded-2xl text-sm font-medium transition-all duration-200 ${
      isActive
        ? 'bg-[#fa2d48]/15 text-[#fa2d48] border border-[#fa2d48]/30 shadow-[0_2px_12px_rgba(250,45,72,0.2)] font-bold'
        : 'text-brand-muted hover:text-brand-text hover:bg-black/5 dark:hover:bg-white/[0.06]'
    }`

  return (
    <div className="hidden md:flex flex-col w-60 h-screen fixed left-0 top-0 z-30 glass-dark border-r border-brand-border transition-colors duration-300">
      {/* Brand Header */}
      <div className="p-6 pb-4">
        <div className="flex items-center gap-3">
          <img
            src="/favicon.svg"
            alt="Music-fy Logo"
            className="w-10 h-10 rounded-2xl shadow-[0_4px_16px_rgba(250,45,72,0.4)] object-contain"
          />
          <div>
            <h1 className="text-lg font-black tracking-wider text-brand-text">Music-fy</h1>
            <p className="text-[10px] text-brand-muted uppercase tracking-widest font-mono">Lossless Cloud</p>
          </div>
        </div>
      </div>

      {/* Nav List */}
      <nav className="flex-1 overflow-y-auto px-3 space-y-1 py-2">
        <div className="space-y-1">
          {listenerNav.map(({ to, icon: Icon, label }) => (
            <NavLink key={to} to={to} end={to === '/'} className={linkClass}>
              <Icon size={18} />
              {label}
            </NavLink>
          ))}
        </div>

        {isAdmin && (
          <div className="pt-5 mt-4 border-t border-brand-border">
            <p className="text-[11px] font-bold uppercase text-[#fa2d48] tracking-wider px-3 pb-2">Admin Suite</p>
            <div className="space-y-1">
              {adminNav.map(({ to, icon: Icon, label }) => (
                <NavLink key={to} to={to} end={to === '/admin'} className={linkClass}>
                  <Icon size={18} />
                  {label}
                </NavLink>
              ))}
            </div>
          </div>
        )}
      </nav>

      {/* User info & Signout */}
      <div className="p-4 border-t border-brand-border">
        <div className="flex items-center gap-3">
          <AlbumArt src={user?.avatar_url} size="xs" className="rounded-full ring-1 ring-brand-border" />
          <div className="flex-1 min-w-0">
            <p className="text-sm font-semibold text-brand-text truncate">{user?.username || user?.email}</p>
            <p className="text-xs text-[#fa2d48] capitalize">{user?.role}</p>
          </div>
          <div className="flex items-center gap-1">
            {/* Dark / Light Toggle */}
            <button
              onClick={toggleTheme}
              className="p-1.5 hover:bg-black/5 dark:hover:bg-white/10 rounded-lg transition-colors text-brand-muted hover:text-brand-text"
              title={theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
            >
              {theme === 'dark' ? <Sun size={16} className="text-amber-400" /> : <Moon size={16} className="text-[#fa2d48]" />}
            </button>
            <NavLink to="/settings" className="p-1.5 hover:bg-black/5 dark:hover:bg-white/10 rounded-lg transition-colors text-brand-muted hover:text-brand-text" title="Settings">
              <Settings size={16} />
            </NavLink>
            <button onClick={signOut} className="p-1.5 hover:bg-black/5 dark:hover:bg-white/10 rounded-lg transition-colors text-brand-muted hover:text-red-400" title="Sign Out">
              <LogOut size={16} />
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
