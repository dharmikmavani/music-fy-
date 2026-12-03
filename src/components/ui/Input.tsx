import React from 'react'

interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string
  error?: string
  icon?: React.ReactNode
  hint?: string
}

export function Input({ label, error, icon, hint, className = '', ...props }: InputProps) {
  return (
    <div className="flex flex-col gap-1.5">
      {label && (
        <label className="text-sm font-medium text-brand-text/80">
          {label}
          {props.required && <span className="text-brand-gold ml-1">*</span>}
        </label>
      )}
      <div className="relative">
        {icon && (
          <div className="absolute left-3 top-1/2 -translate-y-1/2 text-brand-muted">
            {icon}
          </div>
        )}
        <input
          className={`w-full bg-brand-card border ${error ? 'border-red-500/60' : 'border-brand-border'} 
            rounded-lg px-4 py-2.5 text-brand-text placeholder:text-brand-muted/60 
            focus:outline-none focus:border-brand-gold/50 focus:ring-1 focus:ring-brand-gold/20
            transition-all duration-200 ${icon ? 'pl-10' : ''} ${className}`}
          {...props}
        />
      </div>
      {hint && !error && <p className="text-xs text-brand-muted">{hint}</p>}
      {error && <p className="text-xs text-red-400">{error}</p>}
    </div>
  )
}
