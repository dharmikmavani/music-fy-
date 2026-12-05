import { useEffect, useState } from 'react'
import { User, Mail, Lock, Save, Keyboard, Shield, Sun, Moon, Palette, SlidersHorizontal, Sparkles, Smartphone, Server, LogOut } from 'lucide-react'
import { useAuthStore } from '@/stores/authStore'
import { useThemeStore } from '@/stores/themeStore'
import { useEqualizerStore, SOUND_EFFECT_PROFILES } from '@/stores/equalizerStore'
import { supabase } from '@/lib/supabase'
import { getApiBaseUrl, isNativeApp, setCustomApiBaseUrl } from '@/lib/apiBase'
import {
  getNativeNotchCapabilities,
  requestNativeBatteryExemption,
  requestNativeOverlayPermission,
  setNativeOverlayEnabled,
  type NotchCapabilities,
} from '@/lib/nativeNotch'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { toast } from 'react-hot-toast'

export function SettingsPage() {
  const { user, updateProfile, signOut } = useAuthStore()
  const { theme, setTheme } = useThemeStore()
  const { isEnabled: isEqEnabled, soundEffect, applySoundEffect, setEQModalOpen } = useEqualizerStore()
  const [username, setUsername] = useState(user?.username || '')
  const [newPassword, setNewPassword] = useState('')
  const [savingProfile, setSavingProfile] = useState(false)
  const [savingPassword, setSavingPassword] = useState(false)
  const [notchCaps, setNotchCaps] = useState<NotchCapabilities | null>(null)
  const [apiBaseInput, setApiBaseInput] = useState(() => getApiBaseUrl())

  useEffect(() => {
    if (!isNativeApp()) return
    getNativeNotchCapabilities().then(setNotchCaps).catch(() => {})
  }, [])

  const refreshNotchCaps = async () => {
    const caps = await getNativeNotchCapabilities()
    setNotchCaps(caps)
  }

  const handleEnableNotchOverlay = async () => {
    if (!notchCaps?.hasOverlayPermission && notchCaps?.platform === 'android') {
      await requestNativeOverlayPermission()
      setTimeout(refreshNotchCaps, 1200)
      toast.success('Grant "Display over other apps" for Music-fy, then toggle ON.')
      return
    }
    const next = !(notchCaps?.overlayEnabled ?? false)
    const res = await setNativeOverlayEnabled(next)
    if (res.needsPermission) {
      await requestNativeOverlayPermission()
      toast.error('Please allow Display Over Other Apps permission first')
    } else {
      toast.success(res.enabled ? 'OS Notch capsule enabled' : 'OS Notch capsule paused')
    }
    await refreshNotchCaps()
  }

  const handleSaveApiBase = () => {
    setCustomApiBaseUrl(apiBaseInput)
    toast.success(apiBaseInput.trim() ? 'Streaming server URL saved' : 'Reset to default server URL')
  }

  const handleRequestBatteryExemption = async () => {
    const granted = await requestNativeBatteryExemption()
    setTimeout(refreshNotchCaps, 1200)
    if (granted) {
      toast.success('Background playback is already Unrestricted')
    } else {
      toast.success('Select "Allow" so Android never stops background music after 1 min')
    }
  }

  const handleSaveProfile = async () => {
    if (!username.trim()) return
    setSavingProfile(true)
    try {
      await updateProfile({ username: username.trim() })
      toast.success('Profile updated')
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Failed to update')
    } finally {
      setSavingProfile(false)
    }
  }

  const handleChangePassword = async () => {
    if (!newPassword || newPassword.length < 8) {
      toast.error('Password must be at least 8 characters')
      return
    }
    setSavingPassword(true)
    try {
      const { error } = await supabase.auth.updateUser({ password: newPassword })
      if (error) throw error
      toast.success('Password changed successfully')
      setNewPassword('')
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Failed to change password')
    } finally {
      setSavingPassword(false)
    }
  }

  return (
    <div className="pb-32 max-w-2xl space-y-8">
      <div>
        <h1 className="text-2xl md:text-3xl font-bold text-brand-text">Account Settings</h1>
        <p className="text-xs text-brand-muted mt-0.5">Manage your profile, appearance, credentials, and app preferences</p>
      </div>

      {/* Appearance & Theme (Apple Music Dark / Light) */}
      <section className="glass rounded-2xl p-6 space-y-4 border border-brand-border">
        <h2 className="text-base font-bold text-brand-text flex items-center gap-2">
          <Palette size={18} className="text-[#fa2d48]" /> Appearance & Theme
        </h2>
        <p className="text-xs text-brand-muted">Choose your preferred Apple Music interface appearance</p>

        <div className="grid grid-cols-2 gap-4 pt-1">
          {/* Dark Mode Option */}
          <div
            onClick={() => setTheme('dark')}
            className={`p-4 rounded-2xl border cursor-pointer transition-all flex flex-col items-center gap-2 text-center ${
              theme === 'dark'
                ? 'bg-black border-[#fa2d48] ring-2 ring-[#fa2d48]/40 shadow-lg'
                : 'bg-black/40 border-brand-border hover:border-brand-text'
            }`}
          >
            <div className="w-10 h-10 rounded-full bg-zinc-900 border border-zinc-700 flex items-center justify-center text-white">
              <Moon size={20} />
            </div>
            <div>
              <p className="text-sm font-bold text-white">Apple Dark</p>
              <p className="text-[10px] text-zinc-400 mt-0.5">True OLED jet black with vivid accents</p>
            </div>
            {theme === 'dark' && (
              <span className="text-[10px] font-bold text-[#fa2d48] uppercase tracking-wider">Active</span>
            )}
          </div>

          {/* Light Mode Option */}
          <div
            onClick={() => setTheme('light')}
            className={`p-4 rounded-2xl border cursor-pointer transition-all flex flex-col items-center gap-2 text-center ${
              theme === 'light'
                ? 'bg-white border-[#fa2d48] ring-2 ring-[#fa2d48]/40 shadow-lg text-zinc-900'
                : 'bg-white/40 border-brand-border hover:border-brand-text text-zinc-700'
            }`}
          >
            <div className="w-10 h-10 rounded-full bg-zinc-100 border border-zinc-300 flex items-center justify-center text-[#fa2d48]">
              <Sun size={20} />
            </div>
            <div>
              <p className="text-sm font-bold text-zinc-900">Apple Light</p>
              <p className="text-[10px] text-zinc-500 mt-0.5">Cupertino frosted glass with pure white</p>
            </div>
            {theme === 'light' && (
              <span className="text-[10px] font-bold text-[#fa2d48] uppercase tracking-wider">Active</span>
            )}
          </div>
        </div>
      </section>

      {/* Native Mobile OS Notch / Dynamic Island Controls */}
      {isNativeApp() && (
        <section className="glass rounded-2xl p-6 space-y-4 border border-brand-border">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-brand-text flex items-center gap-2">
                <Smartphone size={18} className="text-[#fa2d48]" /> Phone Hardware Notch &amp; Background Audio
              </h2>
              <p className="text-xs text-brand-muted mt-0.5">
                {notchCaps?.platform === 'android'
                  ? 'Shows Music-fy artwork & wave around your phone camera cutout across all apps + lockscreen Media3 audio'
                  : 'Uses native iOS AVAudioSession & Dynamic Island / Live Activity controls'}
              </p>
            </div>
            <Button variant="apple" size="sm" onClick={handleEnableNotchOverlay}>
              {notchCaps?.platform === 'android' && !notchCaps?.hasOverlayPermission
                ? 'Grant Notch Permission'
                : notchCaps?.overlayEnabled
                ? 'Notch Active'
                : 'Enable Notch UI'}
            </Button>
          </div>

          {notchCaps?.platform === 'android' && (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between text-xs p-3 rounded-xl bg-black/5 dark:bg-white/5 border border-brand-border">
                <span className="text-brand-muted">
                  Overlay Permission: <strong className="text-brand-text">{notchCaps.hasOverlayPermission ? 'Granted' : 'Required'}</strong>
                </span>
                <button
                  type="button"
                  onClick={refreshNotchCaps}
                  className="text-[#fa2d48] font-bold hover:underline"
                >
                  Refresh Status
                </button>
              </div>
              <div className="flex items-center justify-between gap-3 text-xs p-3 rounded-xl bg-black/5 dark:bg-white/5 border border-brand-border">
                <span className="text-brand-muted">
                  Background Battery:{' '}
                  <strong className={notchCaps.isBatteryOptimizationIgnored ? 'text-emerald-500' : 'text-amber-500'}>
                    {notchCaps.isBatteryOptimizationIgnored ? 'Unrestricted' : 'Restricted (1-Min Cutoff Risk)'}
                  </strong>
                </span>
                {!notchCaps.isBatteryOptimizationIgnored && (
                  <button
                    type="button"
                    onClick={handleRequestBatteryExemption}
                    className="shrink-0 text-[#fa2d48] font-bold hover:underline"
                  >
                    Allow Unrestricted
                  </button>
                )}
              </div>
            </div>
          )}

          <div className="pt-2 space-y-2 border-t border-brand-border">
            <Input
              label="Netlify Streaming Backend URL (for APK / IPA)"
              placeholder="https://your-musicfy-site.netlify.app"
              value={apiBaseInput}
              onChange={(e) => setApiBaseInput(e.target.value)}
              icon={<Server size={16} />}
              hint="Required in standalone APK/IPA so YouTube/JioSaavn/Spotify proxies resolve cleanly"
            />
            <div className="flex justify-end">
              <Button variant="secondary" size="sm" onClick={handleSaveApiBase}>
                <Save size={14} /> Save Backend URL
              </Button>
            </div>
          </div>
        </section>
      )}

      {/* Full HD Sound Quality & Studio Effects */}
      <section className="glass rounded-2xl p-6 space-y-4 border border-brand-border">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-brand-text flex items-center gap-2">
              <SlidersHorizontal size={18} className="text-[#fa2d48]" /> Full HD Sound Quality &amp; Effects
            </h2>
            <p className="text-xs text-brand-muted mt-0.5">
              48kHz 32-bit DSP mastering, clarity exciter &amp; spatial surround effects
            </p>
          </div>
          <Button variant="apple" size="sm" onClick={() => setEQModalOpen(true)}>
            <Sparkles size={14} /> Open HD EQ Studio
          </Button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 pt-1">
          {SOUND_EFFECT_PROFILES.map((profile) => {
            const active = soundEffect === profile.id && (profile.id === 'off' ? !isEqEnabled || soundEffect === 'off' : isEqEnabled)
            return (
              <button
                key={profile.id}
                type="button"
                onClick={() => {
                  applySoundEffect(profile.id)
                  toast.success(`Sound Mode: ${profile.name}`, { id: 'sound-mode' })
                }}
                className={`p-3 rounded-2xl border text-left transition-all active:scale-95 ${
                  active
                    ? 'bg-[#fa2d48]/15 border-[#fa2d48] ring-1 ring-[#fa2d48]/40'
                    : 'bg-black/5 dark:bg-white/[0.04] border-brand-border hover:border-[#fa2d48]/50'
                }`}
              >
                <p className={`text-xs font-bold ${active ? 'text-[#fa2d48]' : 'text-brand-text'}`}>{profile.name}</p>
                <p className="text-[10px] text-brand-muted mt-0.5 line-clamp-2">{profile.subtitle}</p>
              </button>
            )
          })}
        </div>
      </section>

      {/* Profile Section */}
      <section className="glass rounded-2xl p-6 space-y-4 border border-brand-border">
        <h2 className="text-base font-bold text-brand-text flex items-center gap-2">
          <User size={18} className="text-[#fa2d48]" /> Personal Profile
        </h2>
        <Input label="Display Name" value={username} onChange={(e) => setUsername(e.target.value)} icon={<User size={16} />} />
        <Input label="Email Address" value={user?.email || ''} disabled icon={<Mail size={16} />} hint="Email cannot be changed directly" />
        <div className="flex justify-end pt-2">
          <Button variant="gold" size="sm" isLoading={savingProfile} onClick={handleSaveProfile}>
            <Save size={15} /> Save Profile
          </Button>
        </div>
      </section>

      {/* Security Section */}
      <section className="glass rounded-2xl p-6 space-y-4 border border-brand-border">
        <h2 className="text-base font-bold text-brand-text flex items-center gap-2">
          <Lock size={18} className="text-[#fa2d48]" /> Security & Password
        </h2>
        <Input
          label="New Password"
          type="password"
          placeholder="••••••••"
          value={newPassword}
          onChange={(e) => setNewPassword(e.target.value)}
          hint="Must be at least 8 characters"
        />
        <div className="flex justify-end pt-2">
          <Button variant="secondary" size="sm" isLoading={savingPassword} onClick={handleChangePassword}>
            <Save size={15} /> Update Password
          </Button>
        </div>
      </section>

      {/* Account Info */}
      <section className="glass rounded-2xl p-6 space-y-3 border border-brand-border">
        <h2 className="text-base font-bold text-brand-text flex items-center gap-2">
          <Shield size={18} className="text-[#fa2d48]" /> Membership Details
        </h2>
        <div className="flex justify-between items-center text-xs py-1 border-b border-brand-border">
          <span className="text-brand-muted">Account Role</span>
          <span className="text-[#fa2d48] font-bold uppercase tracking-wider bg-[#fa2d48]/10 px-2 py-0.5 rounded border border-[#fa2d48]/30">{user?.role}</span>
        </div>
        <div className="flex justify-between items-center text-xs py-1">
          <span className="text-brand-muted">Member Since</span>
          <span className="text-brand-text font-medium">{user?.created_at ? new Date(user.created_at).toLocaleDateString() : '—'}</span>
        </div>
        <div className="pt-2 border-t border-brand-border flex items-center justify-between gap-3">
          <p className="text-[11px] text-brand-muted truncate">
            Signed in as <span className="text-brand-text font-semibold">{user?.email}</span>
          </p>
          <Button
            variant="secondary"
            size="sm"
            onClick={async () => {
              await signOut()
              toast.success('Signed out. Log in with another email anytime.')
            }}
            className="text-red-400 border-red-500/30 hover:bg-red-500/10 flex-shrink-0"
          >
            <LogOut size={14} /> Sign Out
          </Button>
        </div>
      </section>

      {/* Keyboard Shortcuts Reference */}
      <section className="glass rounded-2xl p-6 space-y-3 border border-brand-border">
        <h2 className="text-base font-bold text-brand-text flex items-center gap-2">
          <Keyboard size={18} className="text-[#fa2d48]" /> Apple Music Keyboard Shortcuts
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
          {[
            { key: 'Space', desc: 'Play / Pause toggle' },
            { key: 'J / ←', desc: 'Rewind 5 seconds' },
            { key: 'L / →', desc: 'Fast forward 5 seconds' },
            { key: 'N', desc: 'Skip to next track' },
            { key: 'P', desc: 'Previous track' },
            { key: 'M', desc: 'Mute / Unmute audio' },
            { key: 'S', desc: 'Shuffle queue toggle' },
            { key: 'R', desc: 'Repeat mode cycle' },
          ].map(({ key, desc }) => (
            <div key={key} className="flex justify-between items-center p-2 rounded-xl bg-black/5 dark:bg-white/5 border border-brand-border">
              <span className="text-brand-muted">{desc}</span>
              <kbd className="bg-black/10 dark:bg-white/10 px-2 py-0.5 rounded font-mono font-bold text-[#fa2d48] text-[11px] border border-brand-border">{key}</kbd>
            </div>
          ))}
        </div>
      </section>
    </div>
  )
}
