import React from 'react'

interface SelectProps extends React.SelectHTMLAttributes<HTMLSelectElement> {
  label?: string
  error?: string
  options: Array<{ value: string; label: string }>
}

export function Select({ label, error, options, className = '', ...props }: SelectProps) {
  return (
    <div className="flex flex-col gap-1.5">
      {label && <label className="text-sm font-medium text-brand-text/80">{label}</label>}
      <select
        className={`w-full bg-brand-card border ${error ? 'border-red-500/60' : 'border-brand-border'}
          rounded-lg px-4 py-2.5 text-brand-text focus:outline-none focus:border-brand-gold/50
          focus:ring-1 focus:ring-brand-gold/20 transition-all duration-200 cursor-pointer ${className}`}
        {...props}
      >
        {options.map((opt) => (
          <option key={opt.value} value={opt.value} className="bg-brand-dark">{opt.label}</option>
        ))}
      </select>
      {error && <p className="text-xs text-red-400">{error}</p>}
    </div>
  )
}
