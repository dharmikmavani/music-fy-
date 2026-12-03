/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        'brand-black': 'var(--bg-main)',
        'brand-dark': 'var(--bg-surface)',
        'brand-card': 'var(--bg-card)',
        'brand-border': 'var(--border-subtle)',
        // Apple Music signature Red/Pink accent
        'brand-gold': '#fa2d48',
        'brand-gold-light': '#fb5870',
        'brand-accent': '#fa2d48',
        'brand-accent-light': '#fb5870',
        'brand-burgundy': '#250b14',
        'brand-burgundy-light': '#3b1220',
        'brand-text': 'var(--text-main)',
        'brand-muted': 'var(--text-subtle)',
      },
      fontFamily: {
        sans: ['-apple-system', 'BlinkMacSystemFont', '"SF Pro Display"', '"SF Pro Text"', 'Inter', 'system-ui', 'sans-serif'],
      },
      backgroundImage: {
        'gold-gradient': 'linear-gradient(135deg, #fa2d48 0%, #fb5870 50%, #e01438 100%)',
        'apple-gradient': 'linear-gradient(135deg, #fa2d48 0%, #fb5870 50%, #e01438 100%)',
        'burgundy-gradient': 'linear-gradient(135deg, #250b14 0%, #3b1220 100%)',
        'dark-gradient': 'linear-gradient(180deg, var(--bg-surface) 0%, var(--bg-main) 100%)',
      },
      animation: {
        'pulse-slow': 'pulse 3s cubic-bezier(0.4, 0, 0.6, 1) infinite',
        'spin-slow': 'spin 8s linear infinite',
        'float': 'float 6s ease-in-out infinite',
        'waveform': 'waveform 1.2s ease-in-out infinite',
      },
      keyframes: {
        float: {
          '0%, 100%': { transform: 'translateY(0px)' },
          '50%': { transform: 'translateY(-10px)' },
        },
        waveform: {
          '0%, 100%': { transform: 'scaleY(0.3)' },
          '50%': { transform: 'scaleY(1)' },
        },
      },
      backdropBlur: {
        xs: '2px',
      },
      boxShadow: {
        'gold': '0 4px 20px rgba(250, 45, 72, 0.35)',
        'gold-lg': '0 8px 36px rgba(250, 45, 72, 0.45)',
        'accent': '0 4px 20px rgba(250, 45, 72, 0.35)',
        'accent-lg': '0 8px 36px rgba(250, 45, 72, 0.45)',
        'burgundy': '0 4px 20px rgba(37, 11, 20, 0.5)',
        'card': '0 8px 32px var(--shadow-color)',
        'player': '0 -8px 40px var(--shadow-player)',
      },
    },
  },
  plugins: [],
}
