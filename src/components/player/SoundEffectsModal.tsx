import React from 'react'
import { X, SlidersHorizontal, Sparkles, RotateCcw, Volume2, Radio, Waves, Disc3, ShieldCheck } from 'lucide-react'
import {
  useEqualizerStore,
  AUDIO_PRESETS,
  EQ_LABELS,
  SOUND_EFFECT_PROFILES,
  type AudioQualityMode,
} from '@/stores/equalizerStore'
import { eqEngine } from '@/lib/equalizerEngine'

export function SoundEffectsModal() {
  const {
    isEQModalOpen,
    setEQModalOpen,
    isEnabled,
    toggleEnabled,
    isBackgroundSafe,
    toggleBackgroundSafe,
    soundEffect,
    applySoundEffect,
    audioQualityMode,
    setAudioQualityMode,
    bassBoost,
    setBassBoost,
    clarityBoost,
    setClarityBoost,
    spatialWidth,
    setSpatialWidth,
    ambience,
    setAmbience,
    isLoudnessHD,
    toggleLoudnessHD,
    preamp,
    setPreamp,
    bands,
    setBand,
    activePreset,
    applyPreset,
    resetEQ,
  } = useEqualizerStore()

  if (!isEQModalOpen) return null

  const sampleRateKhz = (eqEngine.getSampleRate() / 1000).toFixed(1)

  const qualityModes: { id: AudioQualityMode; label: string; desc: string }[] = [
    { id: 'studio_hd', label: 'Full HD 48kHz DSP', desc: '32-bit Float Studio Mastering + Clarity Exciter' },
    { id: 'lossless_master', label: 'Lossless 320k', desc: 'Uncompressed Spatial Enhancement' },
    { id: 'standard', label: 'Standard', desc: 'Lightweight stream playback' },
  ]

  return (
    <div
      data-scrim="true"
      className="fixed inset-0 z-[99999999] flex items-end sm:items-center justify-center bg-black/80 backdrop-blur-2xl animate-in fade-in duration-200 p-0 sm:p-4"
      onClick={() => setEQModalOpen(false)}
    >
      <div
        className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-t-[32px] sm:rounded-[32px] bg-[#0b0b0f]/95 border border-white/15 shadow-[0_24px_80px_rgba(0,0,0,0.9)] p-5 sm:p-6 space-y-6 text-white scrollbar-none"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Header */}
        <div className="flex items-center justify-between gap-3 pb-3 border-b border-white/10 sticky top-0 bg-[#0b0b0f]/95 backdrop-blur-xl z-20 pt-1">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-gradient-to-tr from-[#fa2d48] to-[#fb5870] flex items-center justify-center shadow-[0_4px_18px_rgba(250,45,72,0.45)]">
              <SlidersHorizontal size={20} className="text-white" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-base sm:text-lg font-black tracking-tight text-white">
                  Full HD Sound &amp; Effects Studio
                </h3>
                <span className="px-2 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                  {sampleRateKhz} kHz · 32-bit DSP
                </span>
              </div>
              <p className="text-[11px] text-white/60">
                Real-time clarity enhancer, Dolby Atmos 3D widener &amp; 10-band studio equalizer
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={toggleBackgroundSafe}
              title="Automatically hands off to pure hardware offload if phone OS freezes Web Audio on lock"
              className={`hidden sm:inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full text-[11px] font-bold border transition-all active:scale-95 ${
                isBackgroundSafe
                  ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/35'
                  : 'bg-white/10 text-white/60 border-white/15'
              }`}
            >
              <ShieldCheck size={12} />
              <span>BG Safe: {isBackgroundSafe ? 'ON' : 'OFF'}</span>
            </button>

            <button
              type="button"
              onClick={toggleEnabled}
              className={`px-3 py-1.5 rounded-full text-xs font-bold border transition-all active:scale-95 ${
                isEnabled && soundEffect !== 'off'
                  ? 'bg-[#fa2d48] text-white border-[#fa2d48] shadow-[0_2px_12px_rgba(250,45,72,0.45)]'
                  : 'bg-emerald-500/20 text-emerald-300 border-emerald-500/35 hover:bg-emerald-500/30'
              }`}
            >
              {isEnabled && soundEffect !== 'off' ? 'HD DSP ON' : 'LOCKSCREEN HD'}
            </button>

            <button
              type="button"
              onClick={() => setEQModalOpen(false)}
              className="w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-white/80 hover:text-white transition-all"
              title="Close"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {/* 1. AUDIO OUTPUT QUALITY TIER */}
        <div className="space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-white/70 flex items-center gap-1.5">
              <Disc3 size={14} className="text-[#fa2d48]" /> Sound Quality Engine
            </span>
            <button
              type="button"
              onClick={toggleLoudnessHD}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-bold border transition-all ${
                isLoudnessHD
                  ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/35'
                  : 'bg-white/5 text-white/60 border-white/10'
              }`}
            >
              <ShieldCheck size={12} />
              <span>Anti-Clip HD Limiter: {isLoudnessHD ? 'ON' : 'OFF'}</span>
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            {qualityModes.map((q) => {
              const active = audioQualityMode === q.id
              return (
                <button
                  key={q.id}
                  type="button"
                  onClick={() => {
                    setAudioQualityMode(q.id)
                    if (q.id === 'studio_hd' && (!isEnabled || soundEffect === 'off')) {
                      applySoundEffect('hd_clear')
                    }
                  }}
                  className={`p-3 rounded-2xl border text-left transition-all active:scale-[0.98] ${
                    active
                      ? 'bg-[#fa2d48]/15 border-[#fa2d48] shadow-[0_4px_18px_rgba(250,45,72,0.2)]'
                      : 'bg-white/[0.04] border-white/10 hover:bg-white/[0.08]'
                  }`}
                >
                  <p className={`text-xs font-black ${active ? 'text-[#fa2d48]' : 'text-white'}`}>{q.label}</p>
                  <p className="text-[10px] text-white/60 mt-0.5 leading-snug">{q.desc}</p>
                </button>
              )
            })}
          </div>
        </div>

        {/* 2. 1-TAP FULL HD SOUND EFFECTS MODES */}
        <div className="space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-white/70 flex items-center gap-1.5">
              <Sparkles size={14} className="text-[#fa2d48]" /> Full HD Sound Effects
            </span>
            <span className="text-[10px] text-white/50">Instant studio acoustic profiles</span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
            {SOUND_EFFECT_PROFILES.map((profile) => {
              const isSelected = soundEffect === profile.id && (profile.id === 'off' ? !isEnabled || soundEffect === 'off' : isEnabled)
              return (
                <button
                  key={profile.id}
                  type="button"
                  onClick={() => applySoundEffect(profile.id)}
                  className={`p-3 rounded-2xl border text-left transition-all active:scale-95 ${
                    isSelected
                      ? 'bg-gradient-to-br from-[#fa2d48]/25 to-purple-600/20 border-[#fa2d48] shadow-[0_4px_20px_rgba(250,45,72,0.25)]'
                      : 'bg-white/[0.04] border-white/10 hover:bg-white/[0.08]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className={`text-xs font-black ${isSelected ? 'text-white' : 'text-white/90'}`}>
                      {profile.name}
                    </span>
                    {isSelected && <span className="w-2 h-2 rounded-full bg-[#fa2d48] shadow-[0_0_8px_#fa2d48]" />}
                  </div>
                  <p className="text-[10px] text-white/55 mt-1 leading-snug">{profile.subtitle}</p>
                </button>
              )
            })}
          </div>
        </div>

        {/* 3. REAL-TIME HD DSP KNOBS / SLIDERS */}
        <div className="p-4 rounded-3xl bg-white/[0.04] border border-white/10 space-y-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-white/80 flex items-center gap-1.5">
              <Waves size={14} className="text-[#fa2d48]" /> Custom HD Sound Shaping
            </span>
            <button
              type="button"
              onClick={resetEQ}
              className="inline-flex items-center gap-1 text-[11px] font-bold text-white/60 hover:text-[#fa2d48] transition-colors"
            >
              <RotateCcw size={12} /> Reset Defaults
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {[
              { label: 'HD Vocal & Air Clarity', value: clarityBoost, onChange: setClarityBoost, icon: <Sparkles size={13} className="text-amber-400" /> },
              { label: 'Deep Sub-Bass Punch', value: bassBoost, onChange: setBassBoost, icon: <Volume2 size={13} className="text-[#fa2d48]" /> },
              { label: '3D Spatial Surround (Atmos)', value: spatialWidth, onChange: setSpatialWidth, icon: <Radio size={13} className="text-cyan-400" /> },
              { label: 'Studio / Concert Ambience', value: ambience, onChange: setAmbience, icon: <Waves size={13} className="text-purple-400" /> },
            ].map((ctrl) => (
              <div key={ctrl.label} className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-white/85 flex items-center gap-1.5">
                    {ctrl.icon}
                    {ctrl.label}
                  </span>
                  <span className="font-mono text-[11px] font-bold text-[#fa2d48]">{ctrl.value}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={ctrl.value}
                  onChange={(e) => ctrl.onChange(Number(e.target.value))}
                  className="w-full h-1.5 rounded-full accent-[#fa2d48] cursor-pointer"
                />
              </div>
            ))}
          </div>
        </div>

        {/* 4. 10-BAND GRAPHIC STUDIO EQUALIZER */}
        <div className="p-4 rounded-3xl bg-white/[0.04] border border-white/10 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-bold uppercase tracking-wider text-white/80">
              10-Band Precision Equalizer
            </span>

            <div className="flex items-center gap-2 text-xs">
              <span className="text-white/60">Preamp:</span>
              <span className="font-mono font-bold text-[#fa2d48] w-12 text-right">
                {preamp > 0 ? `+${preamp}` : preamp} dB
              </span>
              <input
                type="range"
                min={-12}
                max={12}
                step={0.5}
                value={preamp}
                onChange={(e) => setPreamp(parseFloat(e.target.value))}
                className="w-24 h-1.5 accent-[#fa2d48] cursor-pointer"
              />
            </div>
          </div>

          {/* Preset Pills */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-none">
            {AUDIO_PRESETS.map((p) => (
              <button
                key={p.name}
                type="button"
                onClick={() => applyPreset(p.name)}
                className={`px-3 py-1 rounded-full text-[11px] font-bold whitespace-nowrap border transition-all ${
                  activePreset === p.name
                    ? 'bg-[#fa2d48] text-white border-[#fa2d48] shadow-sm'
                    : 'bg-white/5 text-white/70 border-white/10 hover:bg-white/10 hover:text-white'
                }`}
              >
                {p.name}
              </button>
            ))}
          </div>

          {/* 10 Vertical-Style Band Sliders */}
          <div className="grid grid-cols-5 sm:grid-cols-10 gap-2 pt-1">
            {EQ_LABELS.map((freq, idx) => {
              const val = bands[idx] ?? 0
              return (
                <div
                  key={freq}
                  className="flex flex-col items-center p-2 rounded-2xl bg-black/30 border border-white/5 space-y-2"
                >
                  <span className="text-[10px] font-mono font-bold text-[#fa2d48]">
                    {val > 0 ? `+${val}` : val}
                  </span>
                  <div className="h-24 flex items-center justify-center">
                    <input
                      type="range"
                      min={-12}
                      max={12}
                      step={0.5}
                      value={val}
                      onChange={(e) => setBand(idx, parseFloat(e.target.value))}
                      className="w-20 -rotate-90 accent-[#fa2d48] cursor-pointer"
                      aria-label={`${freq} band`}
                    />
                  </div>
                  <span className="text-[10px] font-semibold text-white/60">{freq}</span>
                </div>
              )
            })}
          </div>
        </div>
      </div>
    </div>
  )
}
