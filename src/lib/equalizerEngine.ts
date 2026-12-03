import { EQ_FREQUENCIES, useEqualizerStore } from '@/stores/equalizerStore'

class EqualizerEngine {
  private ctx: AudioContext | null = null
  private source: MediaElementAudioSourceNode | null = null
  private preampGain: GainNode | null = null
  private filters: BiquadFilterNode[] = []

  // HD Clarity & Sound Effects Nodes
  private bassFilter: BiquadFilterNode | null = null
  private mudCutFilter: BiquadFilterNode | null = null
  private presenceFilter: BiquadFilterNode | null = null
  private airExciterFilter: BiquadFilterNode | null = null
  private limiter: DynamicsCompressorNode | null = null

  // Stereo Mid/Side 3D Widener Matrix
  private widthSplitter: ChannelSplitterNode | null = null
  private widthMerger: ChannelMergerNode | null = null
  private gainLL: GainNode | null = null
  private gainRR: GainNode | null = null
  private gainLR: GainNode | null = null
  private gainRL: GainNode | null = null
  private widthTrim: GainNode | null = null

  // Ultra-Light Dual-Delay Stereo Ambience Bus (zero heavy FFT Convolver -> never underruns on screen lock!)
  private dryGain: GainNode | null = null
  private wetGain: GainNode | null = null
  private wetSplitter: ChannelSplitterNode | null = null
  private wetMerger: ChannelMergerNode | null = null
  private wetDelayL: DelayNode | null = null
  private wetDelayR: DelayNode | null = null
  private wetHpFilter: BiquadFilterNode | null = null
  private wetLpFilter: BiquadFilterNode | null = null
  private masterBus: GainNode | null = null

  private analyser: AnalyserNode | null = null
  private playingIntent = false
  private isConnected = false
  private currentElement: HTMLAudioElement | null = null
  private unsubscribeStore: (() => void) | null = null
  private visibilityListenerAttached = false

  public setPlayingIntent(playing: boolean) {
    this.playingIntent = playing
    if (playing) {
      this.resume()
    }
  }

  public init(audioElement: HTMLAudioElement): AnalyserNode | null {
    if (this.currentElement === audioElement && this.isConnected) {
      return this.analyser
    }

    try {
      const AudioCtxClass =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
      if (!AudioCtxClass) return null

      if (!this.ctx || this.ctx.state === 'closed') {
        this.ctx = new AudioCtxClass({ latencyHint: 'playback' })
        this.ctx.onstatechange = () => {
          if (
            this.ctx &&
            (this.ctx.state === 'suspended' || (this.ctx.state as string) === 'interrupted') &&
            (this.playingIntent || (this.currentElement && !this.currentElement.paused))
          ) {
            this.ctx.resume().catch(() => {})
          }
        }
      }

      this.currentElement = audioElement

      // Bind HTMLAudioElement source once
      if (!this.source) {
        this.source = this.ctx.createMediaElementSource(audioElement)
      }

      // 1. Preamp Stage (includes automatic dynamic headroom protection)
      this.preampGain = this.ctx.createGain()

      // 2. 10-Band Parametric Studio EQ
      this.filters = EQ_FREQUENCIES.map((freq, idx) => {
        const filter = this.ctx!.createBiquadFilter()
        if (idx === 0) {
          filter.type = 'lowshelf'
        } else if (idx === EQ_FREQUENCIES.length - 1) {
          filter.type = 'highshelf'
        } else {
          filter.type = 'peaking'
          filter.Q.value = 1.35
        }
        filter.frequency.value = freq
        filter.gain.value = 0
        return filter
      })

      // 3. HD Clarity & Mastering Filters
      this.bassFilter = this.ctx.createBiquadFilter()
      this.bassFilter.type = 'lowshelf'
      this.bassFilter.frequency.value = 65
      this.bassFilter.gain.value = 0

      this.mudCutFilter = this.ctx.createBiquadFilter()
      this.mudCutFilter.type = 'peaking'
      this.mudCutFilter.frequency.value = 260
      this.mudCutFilter.Q.value = 1.1
      this.mudCutFilter.gain.value = 0

      this.presenceFilter = this.ctx.createBiquadFilter()
      this.presenceFilter.type = 'peaking'
      this.presenceFilter.frequency.value = 3400
      this.presenceFilter.Q.value = 0.85
      this.presenceFilter.gain.value = 0

      this.airExciterFilter = this.ctx.createBiquadFilter()
      this.airExciterFilter.type = 'highshelf'
      this.airExciterFilter.frequency.value = 11500
      this.airExciterFilter.gain.value = 0

      // 4. Stereo Mid/Side 3D Widener Matrix
      this.widthSplitter = this.ctx.createChannelSplitter(2)
      this.widthMerger = this.ctx.createChannelMerger(2)
      this.gainLL = this.ctx.createGain()
      this.gainRR = this.ctx.createGain()
      this.gainLR = this.ctx.createGain()
      this.gainRL = this.ctx.createGain()
      this.widthTrim = this.ctx.createGain()

      // 5. Transparent Peak Safety Limiter (prevents bass clipping & pumping/cutting!)
      this.limiter = this.ctx.createDynamicsCompressor()
      this.limiter.threshold.value = -2.0
      this.limiter.knee.value = 6
      this.limiter.ratio.value = 8
      this.limiter.attack.value = 0.003
      this.limiter.release.value = 0.12

      // 6. Lightweight Dual-Delay Stereo Room Ambience Bus (zero FFT CPU spikes in background!)
      this.dryGain = this.ctx.createGain()
      this.wetGain = this.ctx.createGain()
      this.wetHpFilter = this.ctx.createBiquadFilter()
      this.wetHpFilter.type = 'highpass'
      this.wetHpFilter.frequency.value = 280
      this.wetLpFilter = this.ctx.createBiquadFilter()
      this.wetLpFilter.type = 'lowpass'
      this.wetLpFilter.frequency.value = 4600
      this.wetSplitter = this.ctx.createChannelSplitter(2)
      this.wetMerger = this.ctx.createChannelMerger(2)
      this.wetDelayL = this.ctx.createDelay(0.1)
      this.wetDelayL.delayTime.value = 0.017
      this.wetDelayR = this.ctx.createDelay(0.1)
      this.wetDelayR.delayTime.value = 0.029
      this.masterBus = this.ctx.createGain()

      // Connect Linear Chain: source -> preamp -> 10 EQ bands -> Bass -> MudCut -> Presence -> Air
      let node: AudioNode = this.source
      node.connect(this.preampGain)
      node = this.preampGain

      for (const filter of this.filters) {
        node.connect(filter)
        node = filter
      }

      node.connect(this.bassFilter)
      this.bassFilter.connect(this.mudCutFilter)
      this.mudCutFilter.connect(this.presenceFilter)
      this.presenceFilter.connect(this.airExciterFilter)

      // Connect Mid/Side Stereo Matrix
      this.airExciterFilter.connect(this.widthSplitter)
      this.widthSplitter.connect(this.gainLL, 0)
      this.widthSplitter.connect(this.gainLR, 0)
      this.widthSplitter.connect(this.gainRL, 1)
      this.widthSplitter.connect(this.gainRR, 1)

      this.gainLL.connect(this.widthMerger, 0, 0)
      this.gainRL.connect(this.widthMerger, 0, 0)
      this.gainRR.connect(this.widthMerger, 0, 1)
      this.gainLR.connect(this.widthMerger, 0, 1)

      this.widthMerger.connect(this.widthTrim)

      // Parallel Dry + Ultra-Light Haas Ambience Routing
      this.widthTrim.connect(this.dryGain)
      this.dryGain.connect(this.limiter)

      this.widthTrim.connect(this.wetHpFilter)
      this.wetHpFilter.connect(this.wetLpFilter)
      this.wetLpFilter.connect(this.wetSplitter)
      this.wetSplitter.connect(this.wetDelayL, 0)
      this.wetSplitter.connect(this.wetDelayR, 1)
      this.wetDelayL.connect(this.wetMerger, 0, 0)
      this.wetDelayR.connect(this.wetMerger, 0, 1)
      this.wetMerger.connect(this.wetGain)
      this.wetGain.connect(this.limiter)

      // Peak Limiter -> Master Bus -> Speakers (zero permanent analyser overhead unless requested)
      this.limiter.connect(this.masterBus)
      this.masterBus.connect(this.ctx.destination)

      this.isConnected = true
      this.syncState()

      if (!this.unsubscribeStore) {
        this.unsubscribeStore = useEqualizerStore.subscribe(() => {
          this.syncState()
        })
      }

      if (!this.visibilityListenerAttached && typeof document !== 'undefined') {
        this.visibilityListenerAttached = true
        document.addEventListener('visibilitychange', () => {
          if (this.playingIntent || (this.currentElement && !this.currentElement.paused)) {
            this.resume()
          }
          this.syncState()
        })
      }

      return this.analyser
    } catch (err) {
      console.debug('Web Audio HD DSP notice:', err)
      return this.analyser
    }
  }

  public resume() {
    if (this.ctx && (this.ctx.state === 'suspended' || (this.ctx.state as string) === 'interrupted')) {
      this.ctx.resume().catch(() => {})
    }
  }

  public getContextState(): string {
    return this.ctx?.state || 'none'
  }

  public isInitializedFor(audioElement: HTMLAudioElement | null): boolean {
    return Boolean(audioElement && this.isConnected && this.currentElement === audioElement)
  }

  public getSampleRate(): number {
    return this.ctx?.sampleRate || 48000
  }

  public syncState() {
    const {
      isEnabled,
      preamp,
      bands,
      soundEffect,
      bassBoost,
      clarityBoost,
      spatialWidth,
      ambience,
      isLoudnessHD,
    } = useEqualizerStore.getState()

    if (!this.isConnected || !this.ctx) return

    const now = this.ctx.currentTime
    const active = isEnabled && soundEffect !== 'off'

    // 1. Preamp + automatic headroom safety trim so Cinema Bass / Atmos boosts never clip or pump
    const bassDb = active ? (bassBoost / 100) * 4.5 : 0
    const presDb = active ? (clarityBoost / 100) * 3.4 : 0
    const airDb = active ? (clarityBoost / 100) * 4.2 : 0
    const peakBandBoost = Math.max(0, ...(bands || [0]))
    const totalPeakEst = Math.max(bassDb + (bands[0] || 0), presDb + (bands[7] || 0), airDb + (bands[9] || 0), peakBandBoost)
    const headroomTrim = active && totalPeakEst > 4 ? Math.min(5.5, (totalPeakEst - 4) * 0.55) : 0

    if (this.preampGain) {
      const linearPreamp = active ? Math.pow(10, (preamp - headroomTrim) / 20) : 1
      this.preampGain.gain.setTargetAtTime(linearPreamp, now, 0.04)
    }

    // 2. 10-Band EQ
    this.filters.forEach((filter, idx) => {
      const gainVal = active ? (bands[idx] ?? 0) : 0
      filter.gain.setTargetAtTime(gainVal, now, 0.04)
    })

    // 3. HD Clarity & Bass Filters
    if (this.bassFilter) {
      this.bassFilter.gain.setTargetAtTime(bassDb, now, 0.04)
    }

    if (this.mudCutFilter) {
      const cutDb = active && clarityBoost > 10 ? -Math.min(2.0, (clarityBoost / 100) * 2.0) : 0
      this.mudCutFilter.gain.setTargetAtTime(cutDb, now, 0.04)
    }

    if (this.presenceFilter) {
      this.presenceFilter.gain.setTargetAtTime(presDb, now, 0.04)
    }

    if (this.airExciterFilter) {
      this.airExciterFilter.gain.setTargetAtTime(airDb, now, 0.04)
    }

    // 4. Stereo Mid/Side 3D Widener (phase-safe & gain-compensated for Atmos 3D without hollow cuts)
    const w = active ? 1 + (spatialWidth / 100) * 0.45 : 1.0
    const gSame = (1 + w) / 2
    const gCross = (1 - w) / 2
    const trim = 1 / (1 + (w - 1) * 0.35)

    this.gainLL?.gain.setTargetAtTime(gSame, now, 0.04)
    this.gainRR?.gain.setTargetAtTime(gSame, now, 0.04)
    this.gainLR?.gain.setTargetAtTime(gCross, now, 0.04)
    this.gainRL?.gain.setTargetAtTime(gCross, now, 0.04)
    this.widthTrim?.gain.setTargetAtTime(trim, now, 0.04)

    // 5. Lightweight Stereo Ambience Wet/Dry Mix
    const wetAmount = active ? (ambience / 100) * 0.28 : 0
    this.dryGain?.gain.setTargetAtTime(1 - wetAmount * 0.2, now, 0.05)
    this.wetGain?.gain.setTargetAtTime(wetAmount, now, 0.05)

    // 6. Peak Safety Limiter (catches digital peaks cleanly without ducking the mix!)
    if (this.limiter) {
      if (active && isLoudnessHD) {
        this.limiter.threshold.setTargetAtTime(-2.0, now, 0.04)
        this.limiter.ratio.setTargetAtTime(8.0, now, 0.04)
      } else {
        this.limiter.threshold.setTargetAtTime(-0.5, now, 0.04)
        this.limiter.ratio.setTargetAtTime(2.0, now, 0.04)
      }
    }

    // 7. Clean Master Output Bus (strictly <= 0.96 so OS HAL never clips/chokes on phone sleep)
    if (this.masterBus) {
      this.masterBus.gain.setTargetAtTime(0.95, now, 0.04)
    }
  }

  public getAnalyser(): AnalyserNode | null {
    if (!this.analyser && this.ctx && this.masterBus) {
      try {
        this.analyser = this.ctx.createAnalyser()
        this.analyser.fftSize = 256
        this.analyser.smoothingTimeConstant = 0.8
        this.masterBus.connect(this.analyser)
      } catch {}
    }
    return this.analyser
  }
}

export const eqEngine = new EqualizerEngine()
