/**
 * MindScope Breathing Companion Voice & Peaceful Garden Nature Audio Engine.
 *
 * Architecture:
 * - Lazy Web Audio initialization (zero audio resources allocated before user starts breathing)
 * - Voice Channel (cached studio-quality Gemini TTS WAV clips decoded once to AudioBuffers)
 * - Nature Ambience Channel (organic stereo garden: gentle breeze, soft rustling leaves,
 *   distant valley songbirds on randomized intervals, and whisper-soft meadow air warmth)
 * - Master Bus with smooth Web Audio AudioParam ramps (zero JS/rAF volume loops):
 *   - Nature ambience fade-in: ~2.4s
 *   - Intro voice fade-in: ~0.6s (curved so the first syllable remains warm & clear)
 *   - Phase voice transitions: ~220–280ms crossfade
 *   - Closing voice tail fade-out: ~0.7s
 *   - Nature ambience closing fade-out: ~3.4s into peaceful silence
 * - Strict anti-overlap, anti-duplicate, exact pause/resume offset tracking, and clean disposal
 */

export type VoiceCueId = 'welcome' | 'inhale' | 'hold' | 'exhale' | 'rest' | 'completion';

export interface PlayVoiceOptions {
  /** Smooth fade-in duration in seconds (default 0.22s) */
  fadeInSec?: number;
  /** Smooth fade-out of any currently playing voice in seconds (default 0.24s) */
  fadeOutPrevSec?: number;
  /** Optional gentle tail fade-out at the end of the clip in seconds */
  endFadeSec?: number;
  /** Invoked once if the clip finishes naturally (or immediately if voice/sound is off) */
  onComplete?: () => void;
}

interface PausedVoiceSnapshot {
  cue: VoiceCueId;
  buffer: AudioBuffer;
  offsetSec: number;
  endFadeSec: number;
  onComplete?: () => void;
}

class BreathingAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private voiceGain: GainNode | null = null;
  private ambienceBusGain: GainNode | null = null;
  private ambienceDuckGain: GainNode | null = null;

  // User audio settings
  private masterMuted = false;
  private voiceEnabled = true;
  private ambienceEnabled = true;
  private volume = 0.78;

  // Voice playback state & cache
  private decodedVoiceCache = new Map<VoiceCueId, AudioBuffer>();
  private pendingVoiceFetches = new Map<VoiceCueId, Promise<AudioBuffer | null>>();
  private activeVoiceSource: AudioBufferSourceNode | null = null;
  private activeVoiceEnvelope: GainNode | null = null;
  private activeVoiceCue: VoiceCueId | null = null;
  private activeVoiceBuffer: AudioBuffer | null = null;
  private activeVoiceEndFadeSec = 0;
  private activeVoiceOnComplete: (() => void) | undefined = undefined;
  private activeVoiceWaiter: (() => void) | undefined = undefined;
  private voiceStartedAt = 0;
  private voiceStartOffset = 0;
  private pausedVoice: PausedVoiceSnapshot | null = null;
  private voiceToken = 0;
  private voiceUnavailable = false;
  private activeVoiceWatchdogId: number | null = null;

  // Nature ambience state & disposable nodes/timers
  private ambienceRunning = false;
  private ambienceSessionActive = false;
  private ambienceNodes: AudioNode[] = [];
  private ambienceSources: AudioScheduledSourceNode[] = [];
  private breezeBuffer: AudioBuffer | null = null;
  private leafBuffer: AudioBuffer | null = null;
  private birdTimerId: number | null = null;
  private gustTimerId: number | null = null;
  private shimmerTimerId: number | null = null;
  private ambienceStopTimerId: number | null = null;
  private birdCleanupTimers = new Set<number>();
  private delayInput: GainNode | null = null;

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;

    if (!this.ctx) {
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.voiceGain = this.ctx.createGain();
      this.ambienceBusGain = this.ctx.createGain();
      this.ambienceDuckGain = this.ctx.createGain();

      // Start at clean silence before ramping in
      const now = this.ctx.currentTime;
      this.masterGain.gain.setValueAtTime(this.getEffectiveMasterGain(), now);
      this.voiceGain.gain.setValueAtTime(this.voiceEnabled ? 0.96 : 0, now);
      this.ambienceBusGain.gain.setValueAtTime(0, now);
      this.ambienceDuckGain.gain.setValueAtTime(1.0, now);

      this.voiceGain.connect(this.masterGain);
      this.ambienceBusGain.connect(this.ambienceDuckGain);
      this.ambienceDuckGain.connect(this.masterGain);
      this.masterGain.connect(this.ctx.destination);
    }

    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {
        // Browser may block until next direct user gesture; visual experience remains unaffected
      });
    }

    return this.ctx;
  }

  private getEffectiveMasterGain(): number {
    return this.masterMuted ? 0 : Math.max(0, Math.min(1, this.volume));
  }

  private syncChannelGains(rampSec = 0.14): void {
    const ctx = this.ctx;
    if (
      !ctx ||
      !this.masterGain ||
      !this.voiceGain ||
      !this.ambienceBusGain ||
      !this.ambienceDuckGain
    ) {
      return;
    }

    const now = ctx.currentTime;
    const masterTarget = this.getEffectiveMasterGain();
    const voiceTarget = this.voiceEnabled ? 0.96 : 0;

    this.masterGain.gain.cancelScheduledValues(now);
    this.masterGain.gain.setValueAtTime(this.masterGain.gain.value, now);
    this.masterGain.gain.linearRampToValueAtTime(masterTarget, now + rampSec);

    this.voiceGain.gain.cancelScheduledValues(now);
    this.voiceGain.gain.setValueAtTime(this.voiceGain.gain.value, now);
    this.voiceGain.gain.linearRampToValueAtTime(voiceTarget, now + rampSec);
  }

  private setAmbienceDucking(isSpeaking: boolean): void {
    const ctx = this.ctx;
    if (!ctx || !this.ambienceDuckGain) return;
    const now = ctx.currentTime;
    this.ambienceDuckGain.gain.cancelScheduledValues(now);
    this.ambienceDuckGain.gain.setTargetAtTime(isSpeaking ? 0.72 : 1.0, now, isSpeaking ? 0.24 : 0.4);
  }

  /**
   * Create a long seamless crossfaded pink/brown noise stereo buffer for organic breeze & leaf rustle
   * (zero audible loop clicks or repetitive patterns). Reused across sessions.
   */
  private createSeamlessStereoNoiseBuffer(
    ctx: AudioContext,
    durationSec: number,
    warmth: 'breeze' | 'leaves'
  ): AudioBuffer {
    const sampleRate = ctx.sampleRate;
    const length = Math.floor(sampleRate * durationSec);
    const buffer = ctx.createBuffer(2, length, sampleRate);
    const fadeLen = Math.floor(sampleRate * 1.4);

    for (let ch = 0; ch < 2; ch++) {
      const data = buffer.getChannelData(ch);
      let b0 = 0;
      let b1 = 0;
      let b2 = 0;
      let b3 = 0;
      let b4 = 0;
      let b5 = 0;
      let b6 = 0;
      let lastOut = 0;

      for (let i = 0; i < length; i++) {
        const white = Math.random() * 2 - 1;
        b0 = 0.99886 * b0 + white * 0.0555179;
        b1 = 0.99332 * b1 + white * 0.0750759;
        b2 = 0.969 * b2 + white * 0.153852;
        b3 = 0.8665 * b3 + white * 0.3104856;
        b4 = 0.55 * b4 + white * 0.5329522;
        b5 = -0.7616 * b5 - white * 0.016898;
        const pink = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.055;
        b6 = white * 0.115926;

        if (warmth === 'breeze') {
          lastOut = lastOut * 0.86 + pink * 0.14;
          data[i] = lastOut * 1.45;
        } else {
          data[i] = pink * 0.9;
        }
      }

      // Crossfade loop ends seamlessly
      for (let i = 0; i < fadeLen; i++) {
        const t = i / fadeLen;
        const idxEnd = length - fadeLen + i;
        data[idxEnd] = data[idxEnd] * (1 - t) + data[i] * t;
      }
    }

    return buffer;
  }

  public unlock(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }
    this.syncChannelGains(0.08);
  }

  // ---------- Controls ----------

  public setMasterMuted(muted: boolean): void {
    this.masterMuted = muted;
    if (muted) {
      // Smoothly fade current audio down without abrupt cuts and clear paused/waiter state
      this.voiceToken += 1;
      this.pausedVoice = null;
      this.activeVoiceOnComplete = undefined;
      this.activeVoiceWaiter = undefined;
      this.syncChannelGains(0.45);
      this.fadeOutActiveVoiceSource(0.32);
    } else {
      this.syncChannelGains(0.28);
      if (this.ambienceSessionActive && this.ambienceEnabled && !this.ambienceRunning) {
        this.startAmbience(1.6);
      }
    }
  }

  public setVoiceEnabled(enabled: boolean): void {
    this.voiceEnabled = enabled;
    if (!enabled) {
      this.stopVoice(0.28);
    }
    this.syncChannelGains(0.18);
  }

  public setAmbienceEnabled(enabled: boolean): void {
    this.ambienceEnabled = enabled;
    if (enabled && this.ambienceSessionActive && !this.ambienceRunning) {
      this.startAmbience(1.8);
    } else if (!enabled && this.ambienceRunning) {
      this.stopAmbience(950, false);
    } else {
      this.syncChannelGains(0.18);
    }
  }

  public setVolume(nextVolume: number): void {
    this.volume = Math.max(0, Math.min(1, nextVolume));
    this.syncChannelGains(0.08);
  }

  public isVoiceUnavailable(): boolean {
    return this.voiceUnavailable;
  }

  public isVoicePlaying(): boolean {
    return this.activeVoiceSource !== null;
  }

  public getActiveVoiceRemainingMs(): number {
    if (!this.ctx || !this.activeVoiceSource || !this.activeVoiceBuffer) return 0;
    const elapsed = Math.max(0, this.ctx.currentTime - this.voiceStartedAt);
    const remainingSec = Math.max(
      0,
      this.activeVoiceBuffer.duration - (this.voiceStartOffset + elapsed)
    );
    return Math.round(remainingSec * 1000);
  }

  public isAmbienceAudible(): boolean {
    return this.ambienceRunning && this.ambienceEnabled && !this.masterMuted && this.volume > 0;
  }

  // ---------- Companion Voice (Server Gemini TTS WAV -> Web Audio AudioBuffer) ----------

  private async loadVoiceBuffer(cue: VoiceCueId): Promise<AudioBuffer | null> {
    const cached = this.decodedVoiceCache.get(cue);
    if (cached) return cached;

    const existing = this.pendingVoiceFetches.get(cue);
    if (existing) return existing;

    const promise = (async (): Promise<AudioBuffer | null> => {
      try {
        const response = await fetch(`/api/breathing-voice/${encodeURIComponent(cue)}`, {
          method: 'GET',
          headers: { Accept: 'audio/wav' },
        });
        if (!response.ok) {
          if (response.status === 503) {
            this.voiceUnavailable = true;
          }
          return null;
        }

        const arrayBuffer = await response.arrayBuffer();
        const ctx = this.ensureContext();
        if (!ctx) return null;

        const decoded = await ctx.decodeAudioData(arrayBuffer.slice(0));
        this.decodedVoiceCache.set(cue, decoded);
        this.voiceUnavailable = false;
        return decoded;
      } catch {
        return null;
      }
    })();

    this.pendingVoiceFetches.set(cue, promise);
    try {
      return await promise;
    } finally {
      this.pendingVoiceFetches.delete(cue);
    }
  }

  /** Preload voice clips quietly in parallel ONLY after user starts breathing. */
  public preloadVoiceCues(cues: VoiceCueId[]): void {
    this.ensureContext();
    cues.forEach((cue) => {
      void this.loadVoiceBuffer(cue);
    });
  }

  private startDecodedVoiceBuffer(
    cue: VoiceCueId,
    buffer: AudioBuffer,
    offsetSec: number,
    token: number,
    options: PlayVoiceOptions
  ): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.voiceGain || token !== this.voiceToken) return;
    if (!this.voiceEnabled || this.masterMuted) {
      options.onComplete?.();
      return;
    }

    const safeOffset = Math.max(0, Math.min(Math.max(0, buffer.duration - 0.05), offsetSec));
    const remaining = buffer.duration - safeOffset;
    if (remaining <= 0.08) {
      options.onComplete?.();
      return;
    }

    const fadeOutPrev = options.fadeOutPrevSec ?? 0.24;
    this.fadeOutActiveVoiceSource(fadeOutPrev);

    const now = ctx.currentTime;
    const source = ctx.createBufferSource();
    source.buffer = buffer;

    // Gentle vocal warmth filter (subtle low-cut to keep tone silky & clear over garden ambience)
    const highpass = ctx.createBiquadFilter();
    highpass.type = 'highpass';
    highpass.frequency.setValueAtTime(92, now);

    // Smooth curved AudioParam fade-in (preserves clear initial consonants with zero harsh pop)
    const envelope = ctx.createGain();
    const fadeInSec = Math.min(remaining * 0.4, Math.max(0.04, options.fadeInSec ?? 0.22));
    envelope.gain.setValueAtTime(0.0001, now);
    if (fadeInSec >= 0.45) {
      // Intro cinematic emergence: rises swiftly enough for clear first words, then blooms warmly
      envelope.gain.linearRampToValueAtTime(0.76, now + 0.2);
      envelope.gain.linearRampToValueAtTime(1.0, now + fadeInSec);
    } else {
      envelope.gain.linearRampToValueAtTime(0.84, now + Math.min(0.07, fadeInSec * 0.45));
      envelope.gain.linearRampToValueAtTime(1.0, now + fadeInSec);
    }

    // Optional soft ending fade-out (e.g. 0.7s gentle closing voice tail)
    const endFadeSec = Math.min(
      Math.max(0, options.endFadeSec ?? 0),
      Math.max(0, remaining - fadeInSec - 0.1)
    );
    if (endFadeSec > 0.05) {
      const fadeOutStart = now + remaining - endFadeSec;
      envelope.gain.setValueAtTime(1.0, fadeOutStart);
      envelope.gain.linearRampToValueAtTime(0.0001, now + remaining);
    } else if (remaining > fadeInSec + 0.08) {
      // Subtle 35ms micro-tail to avoid any end-of-buffer click
      const microTailStart = now + remaining - 0.035;
      envelope.gain.setValueAtTime(1.0, microTailStart);
      envelope.gain.linearRampToValueAtTime(0.0001, now + remaining);
    }

    source.connect(highpass);
    highpass.connect(envelope);
    envelope.connect(this.voiceGain);

    this.activeVoiceSource = source;
    this.activeVoiceEnvelope = envelope;
    this.activeVoiceCue = cue;
    this.activeVoiceBuffer = buffer;
    this.activeVoiceEndFadeSec = options.endFadeSec ?? 0;
    this.activeVoiceOnComplete = options.onComplete;
    this.voiceStartedAt = now;
    this.voiceStartOffset = safeOffset;
    this.pausedVoice = null;

    this.setAmbienceDucking(true);

    let finished = false;
    const clearWatchdog = () => {
      if (this.activeVoiceWatchdogId !== null) {
        window.clearTimeout(this.activeVoiceWatchdogId);
        this.activeVoiceWatchdogId = null;
      }
    };

    const handlePlaybackFinished = () => {
      if (finished) return;
      finished = true;
      clearWatchdog();

      const isActiveSource = this.activeVoiceSource === source;
      const doneCallback =
        isActiveSource && token === this.voiceToken ? this.activeVoiceOnComplete : undefined;
      const waiterCallback = isActiveSource ? this.activeVoiceWaiter : undefined;

      if (isActiveSource) {
        this.activeVoiceSource = null;
        this.activeVoiceEnvelope = null;
        this.activeVoiceCue = null;
        this.activeVoiceBuffer = null;
        this.activeVoiceEndFadeSec = 0;
        this.activeVoiceOnComplete = undefined;
        this.activeVoiceWaiter = undefined;
        this.setAmbienceDucking(false);
      }
      try {
        source.disconnect();
        highpass.disconnect();
        envelope.disconnect();
      } catch {
        // Already disconnected
      }

      if (waiterCallback) {
        waiterCallback();
      } else if (doneCallback) {
        doneCallback();
      }
    };

    source.onended = handlePlaybackFinished;

    // Watchdog guarantees approaching/closing sequences never hang if a browser suspends AudioContext
    clearWatchdog();
    const watchdogMs = Math.max(2500, Math.ceil((remaining + 1.4) * 1000));
    this.activeVoiceWatchdogId = window.setTimeout(() => {
      this.activeVoiceWatchdogId = null;
      if (this.activeVoiceSource !== source) return;
      if (document.hidden) return;
      try {
        source.stop();
      } catch {
        // Already stopped
      }
      handlePlaybackFinished();
    }, watchdogMs);

    try {
      source.start(now, safeOffset);
    } catch {
      clearWatchdog();
      this.activeVoiceSource = null;
      this.activeVoiceEnvelope = null;
      this.activeVoiceCue = null;
      this.activeVoiceBuffer = null;
      this.activeVoiceOnComplete = undefined;
      this.activeVoiceWaiter = undefined;
      this.setAmbienceDucking(false);
      options.onComplete?.();
    }
  }

  private fadeOutActiveVoiceSource(fadeSec = 0.24): void {
    if (this.activeVoiceWatchdogId !== null) {
      window.clearTimeout(this.activeVoiceWatchdogId);
      this.activeVoiceWatchdogId = null;
    }

    const ctx = this.ctx;
    const prevSource = this.activeVoiceSource;
    const prevEnv = this.activeVoiceEnvelope;

    this.activeVoiceSource = null;
    this.activeVoiceEnvelope = null;
    this.activeVoiceCue = null;
    this.activeVoiceBuffer = null;
    this.activeVoiceEndFadeSec = 0;
    this.activeVoiceOnComplete = undefined;
    this.activeVoiceWaiter = undefined;

    if (!prevSource || !prevEnv || !ctx) {
      this.setAmbienceDucking(false);
      return;
    }

    try {
      const now = ctx.currentTime;
      const safeFade = Math.max(0.04, fadeSec);
      prevEnv.gain.cancelScheduledValues(now);
      prevEnv.gain.setValueAtTime(Math.max(0.0001, prevEnv.gain.value), now);
      prevEnv.gain.linearRampToValueAtTime(0.0001, now + safeFade);
      prevSource.stop(now + safeFade + 0.025);
    } catch {
      try {
        prevSource.stop();
      } catch {
        // Already stopped
      }
    }
    this.setAmbienceDucking(false);
  }

  /**
   * Cancels any queued/in-flight voice fetches and paused resume snapshots immediately,
   * while letting any currently speaking AudioBufferSourceNode finish naturally without cut-off.
   * Fires `onFinished` once silence is reached so the closing dialogue can begin with zero overlap.
   */
  public waitForActiveVoiceAndCancelPending(onFinished: () => void): void {
    // Invalidate all pending async fetches immediately so no queued instruction can play late
    this.voiceToken += 1;
    this.pausedVoice = null;
    this.activeVoiceOnComplete = undefined;

    if (this.activeVoiceSource && !this.masterMuted && this.voiceEnabled) {
      this.activeVoiceWaiter = onFinished;
      return;
    }

    this.activeVoiceWaiter = undefined;
    onFinished();
  }

  /**
   * Play one of the 6 gentle companion lines cleanly with smooth transitions and zero overlap.
   * Safe against React re-renders and async races via monotonic voiceToken.
   */
  public playVoice(cue: VoiceCueId, options: PlayVoiceOptions = {}): void {
    const token = ++this.voiceToken;
    this.pausedVoice = null;

    if (!this.voiceEnabled || this.masterMuted) {
      this.fadeOutActiveVoiceSource(options.fadeOutPrevSec ?? 0.24);
      options.onComplete?.();
      return;
    }

    const ctx = this.ensureContext();
    if (!ctx) {
      options.onComplete?.();
      return;
    }

    const cached = this.decodedVoiceCache.get(cue);
    if (cached) {
      this.startDecodedVoiceBuffer(cue, cached, 0, token, options);
      return;
    }

    // Smoothly fade out any previous voice while the requested clip finishes loading
    this.fadeOutActiveVoiceSource(options.fadeOutPrevSec ?? 0.24);

    void this.loadVoiceBuffer(cue).then((buffer) => {
      if (token !== this.voiceToken) return;
      if (!buffer || !this.voiceEnabled || this.masterMuted) {
        options.onComplete?.();
        return;
      }
      this.startDecodedVoiceBuffer(cue, buffer, 0, token, options);
    });
  }

  public stopVoice(fadeSec = 0.25): void {
    this.voiceToken += 1;
    this.pausedVoice = null;
    this.fadeOutActiveVoiceSource(fadeSec);
  }

  // ---------- Peaceful Garden Nature Ambience ----------

  /**
   * Smoothly fades in the multi-layered garden ambience (default 2.4s warm swell).
   */
  public startAmbience(fadeInSec = 2.4): void {
    this.ambienceSessionActive = true;
    if (!this.ambienceEnabled) return;

    if (this.ambienceStopTimerId !== null) {
      window.clearTimeout(this.ambienceStopTimerId);
      this.ambienceStopTimerId = null;
    }

    const ctx = this.ensureContext();
    if (!ctx || !this.ambienceBusGain) return;

    const now = ctx.currentTime;
    const safeFade = Math.max(0.25, fadeInSec);

    if (this.ambienceRunning) {
      this.ambienceBusGain.gain.cancelScheduledValues(now);
      this.ambienceBusGain.gain.setValueAtTime(this.ambienceBusGain.gain.value, now);
      this.ambienceBusGain.gain.linearRampToValueAtTime(0.31, now + Math.min(1.2, safeFade));
      return;
    }

    this.ambienceRunning = true;

    if (!this.breezeBuffer) {
      this.breezeBuffer = this.createSeamlessStereoNoiseBuffer(ctx, 18, 'breeze');
    }
    if (!this.leafBuffer) {
      this.leafBuffer = this.createSeamlessStereoNoiseBuffer(ctx, 16, 'leaves');
    }

    // 1. Gentle countryside breeze layer with slow irrational-ratio modulation
    const breezeSource = ctx.createBufferSource();
    breezeSource.buffer = this.breezeBuffer;
    breezeSource.loop = true;

    const breezeLowpass = ctx.createBiquadFilter();
    breezeLowpass.type = 'lowpass';
    breezeLowpass.frequency.setValueAtTime(520, now);
    breezeLowpass.Q.setValueAtTime(0.65, now);

    const breezeLfo = ctx.createOscillator();
    breezeLfo.type = 'sine';
    breezeLfo.frequency.setValueAtTime(0.067, now); // ~15s gentle breath of wind
    const breezeLfoDepth = ctx.createGain();
    breezeLfoDepth.gain.setValueAtTime(190, now);
    breezeLfo.connect(breezeLfoDepth);
    breezeLfoDepth.connect(breezeLowpass.frequency);

    const breezeGain = ctx.createGain();
    breezeGain.gain.setValueAtTime(0.54, now);

    breezeSource.connect(breezeLowpass);
    breezeLowpass.connect(breezeGain);
    breezeGain.connect(this.ambienceBusGain);

    // 2. Soft rustling leaves layer (high airy band swelling slowly with wind)
    const leafSource = ctx.createBufferSource();
    leafSource.buffer = this.leafBuffer;
    leafSource.loop = true;

    const leafBandpass = ctx.createBiquadFilter();
    leafBandpass.type = 'bandpass';
    leafBandpass.frequency.setValueAtTime(2450, now);
    leafBandpass.Q.setValueAtTime(0.95, now);

    const leafHighCut = ctx.createBiquadFilter();
    leafHighCut.type = 'lowpass';
    leafHighCut.frequency.setValueAtTime(4200, now);

    const leafGain = ctx.createGain();
    leafGain.gain.setValueAtTime(0.085, now);

    const leafLfo = ctx.createOscillator();
    leafLfo.type = 'sine';
    leafLfo.frequency.setValueAtTime(0.113, now); // ~8.8s organic rustle sway
    const leafLfoDepth = ctx.createGain();
    leafLfoDepth.gain.setValueAtTime(0.038, now);
    leafLfo.connect(leafLfoDepth);
    leafLfoDepth.connect(leafGain.gain);

    leafSource.connect(leafBandpass);
    leafBandpass.connect(leafHighCut);
    leafHighCut.connect(leafGain);
    leafGain.connect(this.ambienceBusGain);

    // 3. Soft open-air valley echo bus for distant birds & delicate garden ambience
    const delayInput = ctx.createGain();
    delayInput.gain.setValueAtTime(1.0, now);

    const delayNode = ctx.createDelay(1.0);
    delayNode.delayTime.setValueAtTime(0.24, now);

    const delayFilter = ctx.createBiquadFilter();
    delayFilter.type = 'lowpass';
    delayFilter.frequency.setValueAtTime(2300, now);

    const delayFeedback = ctx.createGain();
    delayFeedback.gain.setValueAtTime(0.28, now);

    const delayWet = ctx.createGain();
    delayWet.gain.setValueAtTime(0.42, now);

    delayInput.connect(this.ambienceBusGain);
    delayInput.connect(delayNode);
    delayNode.connect(delayFilter);
    delayFilter.connect(delayFeedback);
    delayFeedback.connect(delayNode);
    delayFilter.connect(delayWet);
    delayWet.connect(this.ambienceBusGain);

    this.delayInput = delayInput;

    breezeSource.start(now, Math.random() * 8);
    leafSource.start(now, Math.random() * 7);
    breezeLfo.start(now);
    leafLfo.start(now);

    this.ambienceSources = [breezeSource, leafSource, breezeLfo, leafLfo];
    this.ambienceNodes = [
      breezeLowpass,
      breezeLfoDepth,
      breezeGain,
      leafBandpass,
      leafHighCut,
      leafGain,
      leafLfoDepth,
      delayInput,
      delayNode,
      delayFilter,
      delayFeedback,
      delayWet,
    ];

    // Smooth, cinematic 2.4s fade-in curve via Web Audio AudioParam automation
    this.ambienceBusGain.gain.cancelScheduledValues(now);
    this.ambienceBusGain.gain.setValueAtTime(0.0001, now);
    this.ambienceBusGain.gain.linearRampToValueAtTime(0.11, now + safeFade * 0.35);
    this.ambienceBusGain.gain.linearRampToValueAtTime(0.31, now + safeFade);

    // Let gentle breeze establish before distant birds join naturally
    this.scheduleNextDistantBird(2400 + Math.random() * 1900);
    this.scheduleNextLeafGust(leafGain, 4800 + Math.random() * 4200);
    this.scheduleNextMeadowShimmer(8200 + Math.random() * 6800);
  }

  private scheduleNextDistantBird(delayMs: number): void {
    if (this.birdTimerId !== null) {
      window.clearTimeout(this.birdTimerId);
    }
    this.birdTimerId = window.setTimeout(() => {
      if (!this.ambienceRunning) return;
      if (document.hidden) {
        this.scheduleNextDistantBird(3000);
        return;
      }
      if (!this.masterMuted && this.ambienceEnabled) {
        this.playDistantBirdChirp();
      }
      // Natural non-repetitive spacing between 3.8s and 9.4s
      this.scheduleNextDistantBird(3800 + Math.random() * 5600);
    }, delayMs);
  }

  private playDistantBirdChirp(): void {
    const ctx = this.ctx;
    if (!ctx || !this.delayInput || !this.ambienceRunning) return;

    const now = ctx.currentTime + 0.03;
    const callStyle = Math.floor(Math.random() * 3);
    const panValue = (Math.random() * 2 - 1) * 0.68;

    const panner = typeof ctx.createStereoPanner === 'function' ? ctx.createStereoPanner() : null;
    const airFilter = ctx.createBiquadFilter();
    airFilter.type = 'lowpass';
    airFilter.frequency.setValueAtTime(3400 + Math.random() * 600, now);

    if (panner) {
      panner.pan.setValueAtTime(panValue, now);
      airFilter.connect(panner);
      panner.connect(this.delayInput);
    } else {
      airFilter.connect(this.delayInput);
    }

    const triggerNote = (
      offset: number,
      dur: number,
      fStart: number,
      fMid: number,
      fEnd: number,
      peakGain: number
    ) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';

      const t0 = now + offset;
      osc.frequency.setValueAtTime(fStart, t0);
      osc.frequency.exponentialRampToValueAtTime(fMid, t0 + dur * 0.45);
      osc.frequency.exponentialRampToValueAtTime(fEnd, t0 + dur);

      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.linearRampToValueAtTime(peakGain, t0 + dur * 0.28);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);

      osc.connect(gain);
      gain.connect(airFilter);

      osc.start(t0);
      osc.stop(t0 + dur + 0.03);
      osc.onended = () => {
        try {
          osc.disconnect();
          gain.disconnect();
        } catch {
          // Safe cleanup
        }
      };
    };

    const basePitch = 2250 + Math.random() * 650;
    const softVol = 0.03 + Math.random() * 0.016;

    if (callStyle === 0) {
      triggerNote(0, 0.14, basePitch * 0.92, basePitch * 1.18, basePitch * 1.06, softVol);
      triggerNote(0.2, 0.17, basePitch * 1.12, basePitch * 1.24, basePitch * 0.96, softVol * 0.85);
    } else if (callStyle === 1) {
      triggerNote(0, 0.21, basePitch * 1.15, basePitch * 1.28, basePitch * 0.88, softVol * 0.92);
    } else {
      triggerNote(0, 0.09, basePitch * 0.95, basePitch * 1.16, basePitch * 1.05, softVol * 0.78);
      triggerNote(0.12, 0.09, basePitch * 1.04, basePitch * 1.22, basePitch * 1.08, softVol * 0.86);
      triggerNote(0.25, 0.15, basePitch * 1.1, basePitch * 1.26, basePitch * 0.94, softVol * 0.75);
    }

    const cleanupId = window.setTimeout(() => {
      this.birdCleanupTimers.delete(cleanupId);
      try {
        airFilter.disconnect();
        panner?.disconnect();
      } catch {
        // Safe cleanup
      }
    }, 900);
    this.birdCleanupTimers.add(cleanupId);
  }

  private scheduleNextLeafGust(leafGain: GainNode, delayMs: number): void {
    if (this.gustTimerId !== null) {
      window.clearTimeout(this.gustTimerId);
    }
    this.gustTimerId = window.setTimeout(() => {
      if (!this.ambienceRunning || !this.ctx) return;
      if (document.hidden) {
        this.scheduleNextLeafGust(leafGain, 3000);
        return;
      }
      const now = this.ctx.currentTime;
      const gustDuration = 2.6 + Math.random() * 2.2;
      try {
        leafGain.gain.cancelScheduledValues(now);
        leafGain.gain.setValueAtTime(Math.max(0.04, leafGain.gain.value), now);
        leafGain.gain.linearRampToValueAtTime(0.165, now + gustDuration * 0.45);
        leafGain.gain.linearRampToValueAtTime(0.085, now + gustDuration);
      } catch {
        // Ignore if node already disposed
      }
      this.scheduleNextLeafGust(leafGain, 5200 + Math.random() * 6200);
    }, delayMs);
  }

  private scheduleNextMeadowShimmer(delayMs: number): void {
    if (this.shimmerTimerId !== null) {
      window.clearTimeout(this.shimmerTimerId);
    }
    this.shimmerTimerId = window.setTimeout(() => {
      if (!this.ambienceRunning || !this.ctx || !this.delayInput) return;
      if (document.hidden) {
        this.scheduleNextMeadowShimmer(3500);
        return;
      }
      if (!this.masterMuted && this.ambienceEnabled) {
        const ctx = this.ctx;
        const now = ctx.currentTime + 0.02;
        const notes = [523.25, 587.33, 659.25, 783.99];
        const freq = notes[Math.floor(Math.random() * notes.length)];

        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, now);

        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.linearRampToValueAtTime(0.01, now + 0.55);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 3.2);

        osc.connect(gain);
        gain.connect(this.delayInput);
        osc.start(now);
        osc.stop(now + 3.3);
        osc.onended = () => {
          try {
            osc.disconnect();
            gain.disconnect();
          } catch {
            // Safe cleanup
          }
        };
      }
      this.scheduleNextMeadowShimmer(12000 + Math.random() * 8000);
    }, delayMs);
  }

  private clearAmbienceTimers(): void {
    if (this.birdTimerId !== null) {
      window.clearTimeout(this.birdTimerId);
      this.birdTimerId = null;
    }
    if (this.gustTimerId !== null) {
      window.clearTimeout(this.gustTimerId);
      this.gustTimerId = null;
    }
    if (this.shimmerTimerId !== null) {
      window.clearTimeout(this.shimmerTimerId);
      this.shimmerTimerId = null;
    }
    this.birdCleanupTimers.forEach((id) => window.clearTimeout(id));
    this.birdCleanupTimers.clear();
  }

  private disposeAmbienceNodes(): void {
    this.ambienceSources.forEach((src) => {
      try {
        src.stop();
      } catch {
        // Already stopped
      }
      try {
        src.disconnect();
      } catch {
        // Already disconnected
      }
    });
    this.ambienceNodes.forEach((node) => {
      try {
        node.disconnect();
      } catch {
        // Already disconnected
      }
    });
    this.ambienceSources = [];
    this.ambienceNodes = [];
    this.delayInput = null;
  }

  /**
   * Gradually fades nature ambience out using a gentle multi-stage AudioParam curve,
   * cleans up all audio nodes, and optionally notifies caller when silence is reached.
   */
  public stopAmbience(fadeMs = 3400, endSession = false, onFadedOut?: () => void): void {
    if (endSession) {
      this.ambienceSessionActive = false;
    }
    this.clearAmbienceTimers();

    if (this.ambienceStopTimerId !== null) {
      window.clearTimeout(this.ambienceStopTimerId);
      this.ambienceStopTimerId = null;
    }

    if (!this.ambienceRunning) {
      onFadedOut?.();
      return;
    }

    this.ambienceRunning = false;

    const ctx = this.ctx;
    const safeMs = Math.max(120, fadeMs);
    if (ctx && this.ambienceBusGain) {
      const now = ctx.currentTime;
      const fadeSec = safeMs / 1000;
      const startVal = Math.max(0.0001, this.ambienceBusGain.gain.value);

      // Lush ease-out fade curve into complete silence (never an abrupt drop)
      this.ambienceBusGain.gain.cancelScheduledValues(now);
      this.ambienceBusGain.gain.setValueAtTime(startVal, now);
      this.ambienceBusGain.gain.linearRampToValueAtTime(startVal * 0.45, now + fadeSec * 0.45);
      this.ambienceBusGain.gain.linearRampToValueAtTime(startVal * 0.12, now + fadeSec * 0.8);
      this.ambienceBusGain.gain.linearRampToValueAtTime(0.0001, now + fadeSec);
    }

    this.ambienceStopTimerId = window.setTimeout(() => {
      this.ambienceStopTimerId = null;
      if (!this.ambienceRunning) {
        this.disposeAmbienceNodes();
      }
      onFadedOut?.();
    }, safeMs + 60);
  }

  // ---------- Session Lifecycle: Pause / Resume / Stop ----------

  /**
   * Smoothly fades out active voice (saving exact elapsed offset & completion callback)
   * and gently fades down nature ambience without triggering closing dialogue.
   */
  public pauseSession(): void {
    this.voiceToken += 1;

    if (this.ctx && this.activeVoiceSource && this.activeVoiceCue && this.activeVoiceBuffer) {
      const elapsed = Math.max(0, this.ctx.currentTime - this.voiceStartedAt);
      const nextOffset = this.voiceStartOffset + elapsed;
      if (nextOffset < this.activeVoiceBuffer.duration - 0.22) {
        this.pausedVoice = {
          cue: this.activeVoiceCue,
          buffer: this.activeVoiceBuffer,
          offsetSec: nextOffset,
          endFadeSec: this.activeVoiceEndFadeSec,
          onComplete: this.activeVoiceOnComplete,
        };
      } else {
        this.pausedVoice = null;
      }
    }

    this.fadeOutActiveVoiceSource(0.22);
    this.stopAmbience(420, false);
  }

  /**
   * Smoothly restores garden ambience and resumes any mid-sentence voice line
   * without repeating finished dialogue.
   */
  public resumeSession(): void {
    this.unlock();
    if (this.ambienceSessionActive && this.ambienceEnabled) {
      this.startAmbience(1.4);
    }

    const snapshot = this.pausedVoice;
    this.pausedVoice = null;
    if (snapshot && this.voiceEnabled && !this.masterMuted) {
      const token = ++this.voiceToken;
      this.startDecodedVoiceBuffer(snapshot.cue, snapshot.buffer, snapshot.offsetSec, token, {
        fadeInSec: 0.22,
        fadeOutPrevSec: 0.16,
        endFadeSec: snapshot.endFadeSec,
        onComplete: snapshot.onComplete,
      });
    }
  }

  public stopAll(fadeAmbienceMs = 1100, fadeVoiceSec = 0.28): void {
    this.stopVoice(fadeVoiceSec);
    this.stopAmbience(fadeAmbienceMs, true);
  }
}

export const breathingAudio = new BreathingAudioEngine();
