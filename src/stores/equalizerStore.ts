import { create } from 'zustand'
import { persist } from 'zustand/middleware'

export interface EQPreset {
  name: string
  preamp: number
  bands: number[] // 10 values from -12 to +12 dB
}

export type SoundEffectMode =
  | 'hd_clear'
  | 'dolby_atmos'
  | 'concert_hall'
  | 'bass_cinema'
  | 'vocal_crystal'
  | 'off'

export type AudioQualityMode = 'studio_hd' | 'lossless_master' | 'standard'

export interface SoundEffectProfile {
  id: SoundEffectMode
  name: string
  shortLabel: string
  subtitle: string
  presetName: string
  bassBoost: number
  clarityBoost: number
  spatialWidth: number
  ambience: number
  isLoudnessHD: boolean
}

export const EQ_FREQUENCIES = [31, 62, 125, 250, 500, 1000, 2000, 4000, 8000, 16000]
export const EQ_LABELS = ['31Hz', '62Hz', '125Hz', '250Hz', '500Hz', '1kHz', '2kHz', '4kHz', '8kHz', '16kHz']

export const AUDIO_PRESETS: EQPreset[] = [
  { name: 'Full HD Studio', preamp: 0, bands: [2, 2.5, 1, -1.5, 0, 1.5, 2.5, 3, 4, 4.5] },
  { name: 'Dolby Atmos 3D', preamp: 0, bands: [2.5, 2, 0.5, -1, 0, 1, 2.5, 3.5, 4, 4.5] },
  { name: 'Audiophile Hi-Res', preamp: 0, bands: [2, 1.5, 0, -1, 0, 1, 2.5, 3.5, 4, 4.5] },
  { name: 'Bass Boost HD', preamp: -1, bands: [5, 4.5, 2.5, -1, -0.5, 1, 2, 3, 3.5, 2.5] },
  { name: 'Crystal Vocal', preamp: 0.5, bands: [-1.5, -1, -1.5, -2, 1.5, 3, 4, 3.5, 2, 1.5] },
  { name: 'Pop', preamp: 0.5, bands: [1, 2, 2.5, 1, 0, 1, 2, 2.5, 3, 2.5] },
  { name: 'Rock', preamp: 0.5, bands: [4, 2.5, -0.5, -1.5, -0.5, 2, 3, 4.5, 5, 4.5] },
  { name: 'Techno', preamp: 0, bands: [4.5, 4, 2, -0.5, -1.5, 0, 1.5, 3, 4.5, 4] },
  { name: 'Acoustic', preamp: 0.5, bands: [2.5, 2, 1, 0, 1.5, 2, 2.5, 3, 3, 2] },
  { name: 'Classical', preamp: 0.5, bands: [2.5, 2, 1, 0, -0.5, 0, 1.5, 2.5, 3, 3.5] },
  { name: 'Club', preamp: 0, bands: [2, 2, 1.5, 1, 1, 1.5, 2, 2, 1.5, 1.5] },
  { name: 'Flat', preamp: 0, bands: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
]

export const SOUND_EFFECT_PROFILES: SoundEffectProfile[] = [
  {
    id: 'hd_clear',
    name: 'Clear HD Studio',
    shortLabel: 'HD Clear',
    subtitle: 'Razor-sharp vocals, clean punchy bass & zero distortion',
    presetName: 'Full HD Studio',
    bassBoost: 28,
    clarityBoost: 52,
    spatialWidth: 32,
    ambience: 8,
    isLoudnessHD: true,
  },
  {
    id: 'dolby_atmos',
    name: 'Dolby Atmos 3D',
    shortLabel: 'Atmos 3D',
    subtitle: 'Wide 360° spatial soundstage with glitch-free background audio',
    presetName: 'Dolby Atmos 3D',
    bassBoost: 34,
    clarityBoost: 52,
    spatialWidth: 68,
    ambience: 18,
    isLoudnessHD: true,
  },
  {
    id: 'concert_hall',
    name: 'Live Concert Hall',
    shortLabel: 'Concert HD',
    subtitle: 'Rich arena acoustics & warm spatial surround',
    presetName: 'Audiophile Hi-Res',
    bassBoost: 30,
    clarityBoost: 45,
    spatialWidth: 62,
    ambience: 36,
    isLoudnessHD: true,
  },
  {
    id: 'bass_cinema',
    name: 'Deep Cinema Bass',
    shortLabel: 'Cinema Bass',
    subtitle: 'Heavy clean sub-bass punch with zero clipping or cutting',
    presetName: 'Bass Boost HD',
    bassBoost: 62,
    clarityBoost: 45,
    spatialWidth: 38,
    ambience: 10,
    isLoudnessHD: true,
  },
  {
    id: 'vocal_crystal',
    name: 'Crystal Vocal HD',
    shortLabel: 'Vocal HD',
    subtitle: 'Pure studio clarity for singing, ghazal & bhakti',
    presetName: 'Crystal Vocal',
    bassBoost: 14,
    clarityBoost: 68,
    spatialWidth: 26,
    ambience: 10,
    isLoudnessHD: true,
  },
  {
    id: 'off',
    name: 'Native Background HD',
    shortLabel: 'Native HD',
    subtitle: 'Unbreakable lockscreen hardware offload & max battery life',
    presetName: 'Flat',
    bassBoost: 0,
    clarityBoost: 0,
    spatialWidth: 0,
    ambience: 0,
    isLoudnessHD: false,
  },
]

interface EqualizerState {
  isEnabled: boolean
  preamp: number
  bands: number[]
  activePreset: string
  soundEffect: SoundEffectMode
  audioQualityMode: AudioQualityMode
  bassBoost: number // 0-100
  clarityBoost: number // 0-100
  spatialWidth: number // 0-100
  ambience: number // 0-100
  isLoudnessHD: boolean
  isBackgroundSafe: boolean
  visualizerMode: 'bars' | 'waves'
  isEQModalOpen: boolean

  toggleEnabled: () => void
  toggleBackgroundSafe: () => void
  setPreamp: (val: number) => void
  setBand: (index: number, val: number) => void
  applyPreset: (presetName: string) => void
  applySoundEffect: (mode: SoundEffectMode) => void
  setAudioQualityMode: (mode: AudioQualityMode) => void
  setBassBoost: (val: number) => void
  setClarityBoost: (val: number) => void
  setSpatialWidth: (val: number) => void
  setAmbience: (val: number) => void
  toggleLoudnessHD: () => void
  resetEQ: () => void
  setVisualizerMode: (mode: 'bars' | 'waves') => void
  setEQModalOpen: (open: boolean) => void
}

const DEFAULT_PROFILE = SOUND_EFFECT_PROFILES.find((p) => p.id === 'off') || SOUND_EFFECT_PROFILES[0]
const DEFAULT_PRESET = AUDIO_PRESETS.find((p) => p.name === DEFAULT_PROFILE.presetName) || AUDIO_PRESETS[0]

export const useEqualizerStore = create<EqualizerState>()(
  persist(
    (set, get) => ({
      isEnabled: false,
      preamp: DEFAULT_PRESET.preamp,
      bands: [...DEFAULT_PRESET.bands],
      activePreset: DEFAULT_PRESET.name,
      soundEffect: DEFAULT_PROFILE.id,
      audioQualityMode: 'lossless_master',
      bassBoost: DEFAULT_PROFILE.bassBoost,
      clarityBoost: DEFAULT_PROFILE.clarityBoost,
      spatialWidth: DEFAULT_PROFILE.spatialWidth,
      ambience: DEFAULT_PROFILE.ambience,
      isLoudnessHD: DEFAULT_PROFILE.isLoudnessHD,
      isBackgroundSafe: true,
      visualizerMode: 'bars',
      isEQModalOpen: false,

      toggleEnabled: () =>
        set((s) => ({
          isEnabled: !s.isEnabled,
          soundEffect: !s.isEnabled && s.soundEffect === 'off' ? 'hd_clear' : s.isEnabled ? 'off' : s.soundEffect,
        })),

      toggleBackgroundSafe: () =>
        set((s) => ({ isBackgroundSafe: !s.isBackgroundSafe })),

      setPreamp: (preamp) => set({ preamp: Math.max(-12, Math.min(12, preamp)) }),

      setBand: (index, val) => {
        const bands = [...get().bands]
        bands[index] = Math.max(-12, Math.min(12, val))
        set({ bands, activePreset: 'Custom', isEnabled: true })
      },

      applyPreset: (presetName) => {
        const preset = AUDIO_PRESETS.find((p) => p.name === presetName)
        if (preset) {
          set({
            isEnabled: true,
            activePreset: preset.name,
            preamp: preset.preamp,
            bands: [...preset.bands],
          })
        }
      },

      applySoundEffect: (mode) => {
        const profile = SOUND_EFFECT_PROFILES.find((p) => p.id === mode) || DEFAULT_PROFILE
        const preset = AUDIO_PRESETS.find((p) => p.name === profile.presetName) || AUDIO_PRESETS[0]
        set({
          soundEffect: mode,
          isEnabled: mode !== 'off',
          bassBoost: profile.bassBoost,
          clarityBoost: profile.clarityBoost,
          spatialWidth: profile.spatialWidth,
          ambience: profile.ambience,
          isLoudnessHD: profile.isLoudnessHD,
          activePreset: preset.name,
          preamp: preset.preamp,
          bands: [...preset.bands],
        })
      },

      setAudioQualityMode: (audioQualityMode) => set({ audioQualityMode }),
      setBassBoost: (val) => set({ bassBoost: Math.max(0, Math.min(100, val)), isEnabled: true }),
      setClarityBoost: (val) => set({ clarityBoost: Math.max(0, Math.min(100, val)), isEnabled: true }),
      setSpatialWidth: (val) => set({ spatialWidth: Math.max(0, Math.min(100, val)), isEnabled: true }),
      setAmbience: (val) => set({ ambience: Math.max(0, Math.min(100, val)), isEnabled: true }),
      toggleLoudnessHD: () => set((s) => ({ isLoudnessHD: !s.isLoudnessHD, isEnabled: true })),

      resetEQ: () =>
        set({
          isEnabled: false,
          soundEffect: 'off',
          audioQualityMode: 'lossless_master',
          bassBoost: 0,
          clarityBoost: 0,
          spatialWidth: 0,
          ambience: 0,
          isLoudnessHD: false,
          isBackgroundSafe: true,
          preamp: DEFAULT_PRESET.preamp,
          bands: [...DEFAULT_PRESET.bands],
          activePreset: DEFAULT_PRESET.name,
        }),

      setVisualizerMode: (visualizerMode) => set({ visualizerMode }),
      setEQModalOpen: (isEQModalOpen) => set({ isEQModalOpen }),
    }),
    {
      name: 'my-music-eq-hd-v4',
      partialize: (state) => ({
        isEnabled: state.isEnabled,
        preamp: state.preamp,
        bands: state.bands,
        activePreset: state.activePreset,
        soundEffect: state.soundEffect,
        audioQualityMode: state.audioQualityMode,
        bassBoost: state.bassBoost,
        clarityBoost: state.clarityBoost,
        spatialWidth: state.spatialWidth,
        ambience: state.ambience,
        isLoudnessHD: state.isLoudnessHD,
        isBackgroundSafe: state.isBackgroundSafe,
        visualizerMode: state.visualizerMode,
      }),
    }
  )
)
