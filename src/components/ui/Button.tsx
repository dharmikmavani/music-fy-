import React from 'react'

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger' | 'gold' | 'apple'
  size?: 'sm' | 'md' | 'lg' | 'icon'
  isLoading?: boolean
  children: React.ReactNode
}

export function Button({ variant = 'primary', size = 'md', isLoading, children, className = '', disabled, ...props }: ButtonProps) {
  const base = 'inline-flex items-center justify-center gap-2 font-medium transition-all duration-200 rounded-xl disabled:opacity-50 disabled:cursor-not-allowed active:scale-95'
  
  const variants = {
    primary: 'bg-white/10 hover:bg-white/20 text-white border border-white/15 backdrop-blur-xl shadow-sm',
    secondary: 'bg-white/5 hover:bg-white/10 text-white border border-white/10 backdrop-blur-xl',
    ghost: 'bg-transparent hover:bg-white/10 text-white/60 hover:text-white',
    danger: 'bg-red-500/20 hover:bg-red-500/30 text-red-400 border border-red-500/30',
    gold: 'bg-gradient-to-r from-[#fa2d48] to-[#fb5870] text-white font-semibold hover:brightness-110 shadow-[0_4px_20px_rgba(250,45,72,0.35)]',
    apple: 'bg-gradient-to-r from-[#fa2d48] to-[#fb5870] text-white font-semibold hover:brightness-110 shadow-[0_4px_20px_rgba(250,45,72,0.35)]',
  }

  const sizes = {
    sm: 'text-xs px-3.5 py-1.5',
    md: 'text-sm px-4.5 py-2.5',
    lg: 'text-base px-6 py-3',
    icon: 'p-2',
  }

  return (
    <button
      className={`${base} ${variants[variant]} ${sizes[size]} ${className}`}
      disabled={disabled || isLoading}
      {...props}
    >
      {isLoading ? (
        <svg className="animate-spin h-4 w-4" viewBox="0 0 24 24" fill="none">
          <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
          <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
        </svg>
      ) : children}
    </button>
  )
}
