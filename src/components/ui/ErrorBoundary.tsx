import React, { Component, ErrorInfo, ReactNode } from 'react'
import { AlertTriangle, RefreshCw, Music } from 'lucide-react'

interface Props {
  children: ReactNode
  fallback?: ReactNode
}

interface State {
  hasError: boolean
  error: Error | null
}

export class ErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
    error: null,
  }

  public static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error }
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('Uncaught error inside React tree:', error, errorInfo)
  }

  private handleReset = () => {
    this.setState({ hasError: false, error: null })
    if (typeof window !== 'undefined') {
      window.location.reload()
    }
  }

  public render() {
    if (this.state.hasError) {
      if (this.props.fallback) {
        return this.props.fallback
      }

      return (
        <div className="min-h-screen bg-brand-black text-white flex items-center justify-center p-6 select-none">
          <div className="max-w-md w-full glass-dark rounded-3xl p-6 sm:p-8 border border-white/10 text-center space-y-5 shadow-2xl backdrop-blur-3xl animate-in fade-in duration-300">
            <div className="w-16 h-16 rounded-2xl bg-gradient-to-tr from-[#fa2d48] to-[#fb5870] flex items-center justify-center mx-auto shadow-[0_4px_24px_rgba(250,45,72,0.45)]">
              <Music size={28} className="text-white" />
            </div>

            <div className="space-y-1.5">
              <h2 className="text-xl font-bold tracking-tight text-white">Playback Interrupted</h2>
              <p className="text-xs text-white/60">
                Music-fy encountered a temporary UI rendering hitch. Tap below to reload your music session.
              </p>
            </div>

            {this.state.error && (
              <div className="p-3 rounded-2xl bg-white/[0.04] border border-white/10 text-left overflow-hidden">
                <p className="text-[10px] font-mono text-red-400 truncate">
                  {this.state.error.message || 'Unknown render exception'}
                </p>
              </div>
            )}

            <button
              onClick={this.handleReset}
              className="w-full py-3.5 px-6 rounded-2xl bg-gradient-to-r from-[#fa2d48] to-[#fb5870] hover:brightness-110 active:scale-95 text-white font-bold text-sm shadow-[0_4px_20px_rgba(250,45,72,0.4)] transition-all flex items-center justify-center gap-2"
            >
              <RefreshCw size={16} />
              <span>Reload Music-fy</span>
            </button>
          </div>
        </div>
      )
    }

    return this.props.children
  }
}
