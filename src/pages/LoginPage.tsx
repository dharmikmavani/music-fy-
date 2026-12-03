import { useState } from 'react'
import { Navigate, useNavigate } from 'react-router-dom'
import { Music, Mail, Lock, User, Eye, EyeOff, AlertCircle } from 'lucide-react'
import { useAuthStore } from '@/stores/authStore'
import { isSupabaseConfigured } from '@/lib/supabase'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { toast } from 'react-hot-toast'

export function LoginPage() {
  const { user, signIn, signUp } = useAuthStore()
  const navigate = useNavigate()
  const [isSignUp, setIsSignUp] = useState(false)
  const [email, setEmail] = useState('')
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)

  // Redirect to home if user is already logged in
  if (user) return <Navigate to="/" replace />

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!email || !password) return
    setSubmitting(true)
    setErrorMessage(null)

    try {
      if (isSignUp) {
        await signUp(email, password, username)
        const currentUser = useAuthStore.getState().user
        if (currentUser) {
          toast.success('Account created! Welcome to Music-fy.')
          navigate('/', { replace: true })
        } else {
          setErrorMessage('Account created! If you see "Email not confirmed", turn OFF "Confirm email" in Supabase: Authentication → Providers → Email, then click Sign In.')
          setIsSignUp(false)
        }
      } else {
        await signIn(email, password)
        toast.success('Welcome back!')
        navigate('/', { replace: true })
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err)
      
      if (msg.toLowerCase().includes('failed to fetch')) {
        const errorText = 'Connection failed ("Failed to fetch"). If you recently edited your .env file, please restart your development server (stop it and run "npm run dev" again).'
        setErrorMessage(errorText)
        toast.error('Network connection to Supabase failed')
      } else if (msg.toLowerCase().includes('invalid login credentials')) {
        const errorText = 'Invalid email or password. If you have not created your account yet, switch to "Create an account" below.'
        setErrorMessage(errorText)
        toast.error('Invalid credentials')
      } else {
        setErrorMessage(msg)
        toast.error(msg)
      }
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="min-h-screen bg-brand-black flex items-center justify-center p-4 relative overflow-hidden">
      {/* Background gradients */}
      <div className="absolute inset-0 pointer-events-none">
        <div className="absolute -top-40 -right-40 w-96 h-96 bg-[#fa2d48]/20 rounded-full blur-3xl" />
        <div className="absolute -bottom-40 -left-40 w-96 h-96 bg-[#fb5870]/15 rounded-full blur-3xl" />
      </div>

      <div className="relative w-full max-w-sm z-10">
        {/* Brand logo */}
        <div className="text-center mb-6">
          <img
            src="/favicon.svg"
            alt="Music-fy Logo"
            className="inline-block w-16 h-16 rounded-2xl shadow-[0_8px_32px_rgba(250,45,72,0.5)] mb-3 object-contain"
          />
          <h1 className="text-3xl font-black text-brand-text tracking-wide">Music-fy</h1>
          <p className="text-brand-muted text-xs mt-1">Exclusive Private Cloud Streaming</p>
        </div>

        {/* Card */}
        <div className="glass rounded-2xl p-7 space-y-5 border border-brand-border/60 shadow-2xl">
          <div>
            <h2 className="text-xl font-bold text-brand-text">
              {isSignUp ? 'Create Account' : 'Welcome Back'}
            </h2>
            <p className="text-brand-muted text-xs mt-0.5">
              {isSignUp ? 'Set up your listener profile' : 'Sign in to access your lossless collection'}
            </p>
          </div>

          {!isSupabaseConfigured && (
            <div className="flex items-start gap-2.5 p-3 rounded-xl bg-red-950/40 border border-red-800/40 text-red-300 text-xs">
              <AlertCircle size={16} className="flex-shrink-0 mt-0.5 text-red-400" />
              <div>
                <p className="font-semibold">Supabase Configuration Required</p>
                <p className="text-[11px] text-red-300/80 mt-0.5">
                  Update your <code>.env</code> file with your real Supabase URL and key.
                </p>
              </div>
            </div>
          )}

          {errorMessage && (
            <div className="flex items-start gap-2.5 p-3 rounded-xl bg-red-950/40 border border-red-800/40 text-red-300 text-xs">
              <AlertCircle size={16} className="flex-shrink-0 mt-0.5 text-red-400" />
              <p className="leading-relaxed">{errorMessage}</p>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {isSignUp && (
              <Input
                label="Your Name / Username"
                type="text"
                placeholder="John Doe"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                icon={<User size={16} />}
                required
              />
            )}

            <Input
              label="Email Address"
              type="email"
              placeholder="you@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              icon={<Mail size={16} />}
              required
              autoComplete="email"
            />

            <Input
              label="Password"
              type={showPassword ? 'text' : 'password'}
              placeholder="••••••••"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              icon={<Lock size={16} />}
              required
              autoComplete={isSignUp ? 'new-password' : 'current-password'}
            />

            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                className="text-xs text-brand-muted hover:text-brand-text transition-colors flex items-center gap-1"
              >
                {showPassword ? <EyeOff size={12} /> : <Eye size={12} />}
                {showPassword ? 'Hide' : 'Show'} password
              </button>
            </div>

            <Button
              type="submit"
              variant="gold"
              size="lg"
              isLoading={submitting}
              className="w-full mt-2 font-bold tracking-wide"
            >
              {isSignUp ? 'Sign Up' : 'Sign In'}
            </Button>
          </form>

          {/* Toggle between Sign In and Sign Up */}
          <div className="pt-3 text-center border-t border-brand-border/40">
            <button
              type="button"
              onClick={() => {
                setIsSignUp(!isSignUp)
                setErrorMessage(null)
              }}
              className="text-xs text-brand-gold hover:text-brand-gold-light transition-colors font-medium"
            >
              {isSignUp
                ? 'Already have an account? Sign In'
                : "First time here? Create an account / Sign Up"}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
