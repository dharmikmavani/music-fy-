import { Link } from 'react-router-dom'
import { Search, Settings, Sun, Moon } from 'lucide-react'
import { useThemeStore } from '@/stores/themeStore'
import { usePlayerStore } from '@/stores/playerStore'

export function MobileHeader() {
  const { theme, toggleTheme } = useThemeStore()
  const isExpanded = usePlayerStore((s) => s.isExpanded)

  // When Now Playing expanded player is open on mobile, hide the top header for 100% full-screen immersion
  if (isExpanded) return null

  return (
    <header
      className="md:hidden flex items-center justify-between px-4 pb-1 bg-transparent transition-colors duration-300"
      style={{ paddingTop: 'max(0.75rem, env(safe-area-inset-top, 0.75rem))' }}
    >
      {/* Left: Logo Only */}
      <Link to="/" className="flex items-center active:scale-95 transition-transform" title="Music-fy Home">
        <img
          src="/favicon.svg"
          alt="Music-fy Logo"
          className="w-9 h-9 rounded-xl shadow-[0_4px_14px_rgba(250,45,72,0.4)] object-contain"
        />
      </Link>

      {/* Right: Search, Dark/Light Toggle & Settings Only */}
      <div className="flex items-center gap-2">
        <Link
          to="/search"
          className="w-9 h-9 rounded-full bg-brand-card/80 backdrop-blur-md border border-brand-border text-brand-text hover:text-[#fa2d48] flex items-center justify-center transition-all shadow-sm active:scale-95"
          title="Search Music"
          aria-label="Search Music"
        >
          <Search size={16} />
        </Link>

        <button
          type="button"
          onClick={toggleTheme}
          className="w-9 h-9 rounded-full bg-brand-card/80 backdrop-blur-md border border-brand-border text-brand-text hover:text-[#fa2d48] flex items-center justify-center transition-all shadow-sm active:scale-95"
          title={theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
          aria-label={theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
        >
          {theme === 'dark' ? <Sun size={16} className="text-amber-400" /> : <Moon size={16} className="text-[#fa2d48]" />}
        </button>

        <Link
          to="/settings"
          className="w-9 h-9 rounded-full bg-brand-card/80 backdrop-blur-md border border-brand-border text-brand-muted hover:text-brand-text flex items-center justify-center transition-all shadow-sm active:scale-95"
          title="Settings"
          aria-label="Settings"
        >
          <Settings size={16} />
        </Link>
      </div>
    </header>
  )
}
