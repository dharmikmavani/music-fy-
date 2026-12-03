import { NavLink } from 'react-router-dom'
import { Home, LayoutGrid, Radio, Library, Search } from 'lucide-react'
import { usePlayerStore } from '@/stores/playerStore'

// Apple Music Official 5-Pill Mobile Navigation Bar (Exact match to screenshot)
const navItems = [
  { to: '/', label: 'Home', icon: Home, end: true },
  { to: '/albums', label: 'New', icon: LayoutGrid, end: false },
  { to: '/songs?view=devotional', label: 'Radio', icon: Radio, end: false },
  { to: '/songs', label: 'Library', icon: Library, end: true },
  { to: '/search', label: 'Search', icon: Search, end: false },
]

export function MobileNav() {
  const { isExpanded } = usePlayerStore()

  // When Now Playing expanded player is open on mobile, completely hide this bottom bar
  if (isExpanded) return null

  return (
    <nav
      className="md:hidden fixed left-3.5 right-3.5 max-w-md mx-auto z-[999999] select-none transition-all duration-300"
      style={{ bottom: 'max(0.75rem, calc(0.5rem + env(safe-area-inset-bottom, 0px)))' }}
    >
      {/* Apple Music Floating Pill Dock with Frosted Blur */}
      <div
        className="relative rounded-[32px] glass-dark border border-white/10 dark:border-white/10 shadow-[0_16px_45px_rgba(0,0,0,0.65)] dark:shadow-[0_16px_45px_rgba(0,0,0,0.7)] px-2 py-1.5 flex items-center justify-around"
        style={{
          backdropFilter: 'blur(35px) saturate(210%)',
          WebkitBackdropFilter: 'blur(35px) saturate(210%)',
        }}
      >
        {/* Subtle top ambient red gradient highlight line */}
        <div className="absolute -top-px left-1/2 -translate-x-1/2 w-32 h-[1px] bg-gradient-to-r from-transparent via-[#fa2d48]/50 to-transparent pointer-events-none" />

        {navItems.map(({ to, label, icon: Icon, end }) => (
          <NavLink
            key={to}
            to={to}
            end={end}
            className={({ isActive }) =>
              `relative flex flex-col items-center justify-center flex-1 py-1 transition-all duration-200 active:scale-95 ${
                isActive
                  ? 'text-[#fa2d48]'
                  : 'text-brand-muted hover:text-brand-text'
              }`
            }
          >
            {({ isActive }) => (
              <>
                <div className="relative flex items-center justify-center w-6 h-6">
                  <Icon
                    size={21}
                    strokeWidth={isActive ? 2.5 : 1.8}
                    className={`transition-all duration-200 ${
                      isActive
                        ? 'scale-110 drop-shadow-[0_2px_8px_rgba(250,45,72,0.45)]'
                        : 'opacity-70'
                    }`}
                  />
                </div>

                <span
                  className={`text-[10px] tracking-tight mt-0.5 transition-all duration-200 ${
                    isActive
                      ? 'font-bold text-[#fa2d48]'
                      : 'font-medium opacity-80'
                  }`}
                >
                  {label}
                </span>

                {/* Subtle active glow dot */}
                {isActive && (
                  <span className="w-1 h-1 rounded-full bg-[#fa2d48] shadow-[0_0_6px_#fa2d48] mt-0.5 animate-in fade-in zoom-in-50 duration-200" />
                )}
              </>
            )}
          </NavLink>
        ))}
      </div>
    </nav>
  )
}
