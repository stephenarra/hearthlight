import type { GamePhase, SimEvent } from './types';

export type UiSoundKind = 'select' | 'click' | 'repair' | 'extra_tile' | 'invalid';

export interface AudioStateInput {
  phase: GamePhase;
  isSlowMo: boolean;
  isPaused: boolean;
}

/**
 * Procedural Web Audio synthesizer for the game's cozy woodland foley
 * and ambient soundscape. Safe no-op in headless/Node environments where
 * AudioContext is unavailable.
 */
export class AudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private masterFilter: BiquadFilterNode | null = null;
  private effectsGain: GainNode | null = null;
  private combatGain: GainNode | null = null;
  private combatDuckGain: GainNode | null = null;
  private effectsVolume = 1;
  private ambienceVolume = 1;
  private combatDuckUntil = 0;
  private noiseBuffer: AudioBuffer | null = null;

  // Ambient bed nodes
  private ambientGain: GainNode | null = null;
  private breezeGain: GainNode | null = null;
  private breezeFilter: BiquadFilterNode | null = null;
  private breezeSrc: AudioBufferSourceNode | null = null;
  private ambientTimer: number | null = null;

  private muted = false;
  private state: AudioStateInput = {
    phase: 'TITLE',
    isSlowMo: false,
    isPaused: false,
  };

  private lastHitAt = -Infinity;
  private lastBlockAt = -Infinity;
  private lastFireAt = -Infinity;
  private lastLinkAt = -Infinity;
  private lastRaidAt = -Infinity;

  public isRunning(): boolean {
    return this.ctx !== null && this.ctx.state === 'running';
  }

  private jitter(ratio = 0.06): number {
    return 1 + (Math.random() * 2 - 1) * ratio;
  }

  private ensureNoiseBuffer(ctx: AudioContext): AudioBuffer {
    if (this.noiseBuffer && this.noiseBuffer.sampleRate === ctx.sampleRate) {
      return this.noiseBuffer;
    }
    // 2.0s looping pink-ish warm noise buffer shared across all effects & breeze bed.
    const length = Math.max(1, Math.floor(ctx.sampleRate * 2));
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.997 * b0 + white * 0.029;
      b1 = 0.985 * b1 + white * 0.032;
      b2 = 0.95 * b2 + white * 0.048;
      data[i] = Math.max(-1, Math.min(1, (b0 + b1 + b2 + white * 0.16) * 1.4));
    }
    this.noiseBuffer = buffer;
    return buffer;
  }

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;

    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      try {
        const ctx = new AudioCtx();
        const masterFilter = ctx.createBiquadFilter();
        masterFilter.type = 'lowpass';
        masterFilter.frequency.value = 18000;
        masterFilter.Q.value = 0.65;

        const compressor = ctx.createDynamicsCompressor();
        compressor.threshold.value = -16;
        compressor.knee.value = 18;
        compressor.ratio.value = 4;
        compressor.attack.value = 0.008;
        compressor.release.value = 0.16;

        const masterGain = ctx.createGain();
        masterGain.gain.value = this.muted ? 0 : 0.3;

        masterFilter.connect(compressor);
        compressor.connect(masterGain);
        masterGain.connect(ctx.destination);

        const effectsGain = ctx.createGain();
        effectsGain.gain.value = this.effectsVolume;
        effectsGain.connect(masterFilter);

        const combatGain = ctx.createGain();
        combatGain.gain.value = this.effectsVolume;
        combatGain.connect(effectsGain);

        const combatDuckGain = ctx.createGain();
        combatDuckGain.connect(combatGain);

        this.ctx = ctx;
        this.masterFilter = masterFilter;
        this.effectsGain = effectsGain;
        this.combatGain = combatGain;
        this.combatDuckGain = combatDuckGain;
        this.masterGain = masterGain;
        this.ensureNoiseBuffer(ctx);
        this.setupAmbientBed(ctx, masterFilter);
        this.applyStateMix();
      } catch {
        return null;
      }
    }

    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private setupAmbientBed(ctx: AudioContext, dest: AudioNode): void {
    const ambientGain = ctx.createGain();
    ambientGain.gain.value = 0;
    ambientGain.connect(dest);

    const breezeSrc = ctx.createBufferSource();
    breezeSrc.buffer = this.ensureNoiseBuffer(ctx);
    breezeSrc.loop = true;

    const breezeFilter = ctx.createBiquadFilter();
    breezeFilter.type = 'bandpass';
    breezeFilter.frequency.value = 340;
    breezeFilter.Q.value = 0.85;

    const breezeGain = ctx.createGain();
    breezeGain.gain.value = 0.16;

    breezeSrc.connect(breezeFilter);
    breezeFilter.connect(breezeGain);
    breezeGain.connect(ambientGain);
    breezeSrc.start();

    this.ambientGain = ambientGain;
    this.breezeSrc = breezeSrc;
    this.breezeFilter = breezeFilter;
    this.breezeGain = breezeGain;

    if (typeof window !== 'undefined') {
      this.ambientTimer = window.setInterval(() => this.tickAmbientDetail(), 680);
    }
  }

  private tickAmbientDetail(): void {
    if (this.muted || !this.ctx || this.ctx.state !== 'running' || !this.ambientGain) return;
    if (this.state.isPaused || this.ambienceVolume === 0) return;
    if (this.state.phase !== 'DAY_PHASE' && this.state.phase !== 'NIGHT_PHASE' && this.state.phase !== 'DAWN_PHASE') {
      return;
    }

    // Gentle fire crackle pop during Day & Night
    if (Math.random() < (this.state.isSlowMo ? 0.14 : 0.28)) {
      const ctx = this.ctx;
      const start = ctx.currentTime;
      const src = ctx.createBufferSource();
      src.buffer = this.ensureNoiseBuffer(ctx);
      const offset = Math.random() * 1.6;

      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(1600 + Math.random() * 1600, start);
      filter.Q.setValueAtTime(2.6, start);

      const g = ctx.createGain();
      const vol = this.state.isSlowMo ? 0.025 : 0.05;
      g.gain.setValueAtTime(0.0001, start);
      g.gain.linearRampToValueAtTime(vol, start + 0.004);
      g.gain.exponentialRampToValueAtTime(0.0001, start + 0.045);

      src.connect(filter);
      filter.connect(g);
      g.connect(this.ambientGain);
      src.start(start, offset, 0.055);
      src.stop(start + 0.06);
    }

    // Soft distant cricket / woodland chime at Night
    if (this.state.phase === 'NIGHT_PHASE' && Math.random() < (this.state.isSlowMo ? 0.12 : 0.24)) {
      const ctx = this.ctx;
      const now = ctx.currentTime;
      const freq = (Math.random() < 0.72 ? 3200 : 3850) * this.jitter(0.04);
      const vol = this.state.isSlowMo ? 0.01 : 0.022;
      const pulses = 2 + Math.floor(Math.random() * 2);
      for (let i = 0; i < pulses; i++) {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        const start = now + i * 0.095;
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, start);
        g.gain.setValueAtTime(0.0001, start);
        g.gain.linearRampToValueAtTime(vol, start + 0.012);
        g.gain.exponentialRampToValueAtTime(0.0001, start + 0.065);
        osc.connect(g);
        g.connect(this.ambientGain);
        osc.start(start);
        osc.stop(start + 0.075);
      }
    }
  }

  private applyStateMix(): void {
    const ctx = this.ctx;
    if (!ctx || !this.masterFilter || !this.ambientGain || !this.breezeFilter || !this.breezeGain) return;

    const now = ctx.currentTime;
    const isNight = this.state.phase === 'NIGHT_PHASE';
    const isPlayable =
      this.state.phase === 'DAY_PHASE' ||
      this.state.phase === 'NIGHT_PHASE' ||
      this.state.phase === 'DAWN_PHASE';

    // Warm low-pass hush during tactical 0.2x slow-mo
    const targetCutoff = this.state.isSlowMo ? 1150 : 18000;
    this.masterFilter.frequency.setTargetAtTime(targetCutoff, now, this.state.isSlowMo ? 0.09 : 0.14);

    // Ambient volume fades smoothly when muted, paused, or on title/end screens
    let targetAmbient = 0;
    if (!this.muted && !this.state.isPaused && isPlayable) {
      targetAmbient = this.state.isSlowMo ? 0.24 : isNight ? 0.42 : 0.34;
    }
    this.ambientGain.gain.setTargetAtTime(targetAmbient * this.ambienceVolume, now, 0.28);

    // Breeze warms slightly at night
    this.breezeFilter.frequency.setTargetAtTime(isNight ? 460 : 320, now, 0.6);
    this.breezeGain.gain.setTargetAtTime(isNight ? 0.18 : 0.14, now, 0.4);
  }

  public unlock(): void {
    if (this.muted) return;
    this.ensureContext();
  }

  public setState(next: AudioStateInput): void {
    this.state = next;
    this.listenForPresses();
    if (!this.ctx) return;
    this.applyStateMix();
  }

  public setVolumes(effects: number, ambience: number): void {
    this.listenForPresses();
    if (Number.isFinite(effects)) this.effectsVolume = Math.max(0, Math.min(1, effects));
    if (Number.isFinite(ambience)) this.ambienceVolume = Math.max(0, Math.min(1, ambience));
    if (!this.ctx) return;

    const now = this.ctx.currentTime;
    this.effectsGain?.gain.setTargetAtTime(this.effectsVolume, now, 0.025);
    // At lower effects levels, repeated combat sounds recede faster than cues.
    this.combatGain?.gain.setTargetAtTime(this.effectsVolume, now, 0.025);
    this.applyStateMix();
  }

  private duckCombat(duration: number): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.combatDuckGain) return;

    const now = ctx.currentTime;
    this.combatDuckUntil = Math.max(this.combatDuckUntil, now + duration);
    const gain = this.combatDuckGain.gain;
    gain.cancelScheduledValues(now);
    gain.setTargetAtTime(0.18, now, 0.008);
    gain.setTargetAtTime(1, this.combatDuckUntil, 0.12);
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.3, this.ctx.currentTime, 0.025);
    }
    this.applyStateMix();
  }

  public dispose(): void {
    if (this.pressHandler) window.removeEventListener('pointerdown', this.pressHandler, true);
    this.pressHandler = null;
    if (this.ambientTimer !== null && typeof window !== 'undefined') {
      window.clearInterval(this.ambientTimer);
      this.ambientTimer = null;
    }
    if (this.breezeSrc) {
      try {
        this.breezeSrc.stop();
      } catch {
        // already stopped
      }
      this.breezeSrc = null;
    }
    if (this.ctx) {
      void this.ctx.close().catch(() => {});
      this.ctx = null;
      this.masterGain = null;
      this.masterFilter = null;
      this.effectsGain = null;
      this.combatGain = null;
      this.combatDuckGain = null;
      this.combatDuckUntil = 0;
      this.ambientGain = null;
      this.breezeGain = null;
      this.breezeFilter = null;
      this.noiseBuffer = null;
    }
  }

  private playTone(
    freq: number,
    duration: number,
    type: OscillatorType = 'sine',
    volume = 0.2,
    delay = 0,
    endFreq?: number,
    mix: 'effects' | 'combat' = 'effects',
  ): void {
    if (this.muted) return;
    const ctx = this.ensureContext();
    const dest = mix === 'combat' ? this.combatDuckGain : this.effectsGain;
    if (!ctx || !dest) return;

    const start = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(20, freq), start);
    if (endFreq !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), start + duration);
    }

    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.linearRampToValueAtTime(volume, start + Math.min(0.015, duration * 0.2));
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);

    osc.connect(gain);
    gain.connect(dest);

    osc.start(start);
    osc.stop(start + duration + 0.02);
  }

  private playNoise(
    duration: number,
    filterFreq: number,
    volume = 0.14,
    delay = 0,
    filterType: BiquadFilterType = 'bandpass',
    q = 1.4,
    mix: 'effects' | 'combat' = 'effects',
  ): void {
    if (this.muted) return;
    const ctx = this.ensureContext();
    const dest = mix === 'combat' ? this.combatDuckGain : this.effectsGain;
    if (!ctx || !dest) return;

    const start = ctx.currentTime + delay;
    const buffer = this.ensureNoiseBuffer(ctx);
    const maxOffset = Math.max(0, buffer.duration - duration - 0.02);
    const offset = Math.random() * maxOffset;

    const src = ctx.createBufferSource();
    src.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(filterFreq, start);
    filter.Q.setValueAtTime(q, start);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.linearRampToValueAtTime(volume, start + Math.min(0.012, duration * 0.22));
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(dest);

    src.start(start, offset, duration + 0.02);
    src.stop(start + duration + 0.025);
  }

  private pressHandler: ((event: PointerEvent) => void) | null = null;

  /** Every button answers the finger going down; what the press did is heard on release. */
  private listenForPresses(): void {
    if (this.pressHandler || typeof window === 'undefined' || !window.addEventListener) return;
    this.pressHandler = (event) => {
      const button = event.target instanceof Element ? event.target.closest('button, summary') : null;
      if (!button || button.matches(':disabled, [aria-disabled="true"]') || this.muted) return;
      const j = this.jitter(0.08);
      // A fingertip on thick paper
      this.playNoise(0.035, 900 * j, 0.10, 0, 'lowpass', 0.8);
      this.playTone(170 * j, 0.05, 'sine', 0.09, 0, 120 * j);
    };
    window.addEventListener('pointerdown', this.pressHandler, true);
  }

  public playUi(kind: UiSoundKind): void {
    if (this.muted) return;
    const j = this.jitter(0.05);
    switch (kind) {
      case 'select':
        this.playTone(540 * j, 0.065, 'triangle', 0.08, 0, 660 * j);
        break;
      case 'click':
        this.playTone(390 * j, 0.045, 'triangle', 0.07, 0, 280 * j);
        break;
      case 'repair':
        this.playTone(392, 0.14, 'triangle', 0.12, 0, 440);
        this.playTone(587.33, 0.22, 'sine', 0.12, 0.06);
        this.playNoise(0.11, 1400, 0.05, 0.02);
        break;
      case 'extra_tile':
        this.playTone(440 * j, 0.09, 'triangle', 0.1, 0, 587 * j);
        this.playTone(659.25 * j, 0.12, 'sine', 0.09, 0.05);
        break;
      case 'invalid':
        this.playTone(190, 0.09, 'triangle', 0.1, 0, 140);
        break;
    }
  }

  public playProductiveLoop(): void {
    if (this.muted) return;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((n, idx) => {
      this.playTone(n, 0.36, 'sine', 0.12, idx * 0.055);
    });
  }

  public playEvent(event: SimEvent): void {
    if (this.muted) return;
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const j = this.jitter(0.06);

    switch (event.type) {
      case 'TILE_PLACED':
        this.playTone(210 * j, 0.14, 'triangle', 0.22, 0, 120 * j);
        this.playNoise(0.08, 460 * j, 0.09, 0, 'lowpass', 0.9);
        this.playTone(392 * j, 0.11, 'sine', 0.11, 0.02, 520 * j);
        break;

      case 'LINK_CONNECTED': {
        if (now - this.lastLinkAt < 180) return;
        this.lastLinkAt = now;
        this.playTone(587.33 * j, 0.24, 'sine', 0.085, 0, 783.99 * j);
        break;
      }

      case 'BERRY_TRAMPLED':
        if (now - this.lastRaidAt < 250) return;
        this.lastRaidAt = now;
        this.duckCombat(0.22);
        this.playTone(320 * j, 0.12, 'triangle', 0.1, 0, 175 * j);
        this.playNoise(0.11, 950 * j, 0.08, 0.01, 'bandpass', 1.6);
        break;

      case 'LINK_SNAPPED':
        this.duckCombat(0.35);
        // Crisp lantern-glass clink + twangy snapping cord & pitch drop
        this.playTone(1860 * j, 0.09, 'sine', 0.06, 0, 1480 * j);
        this.playTone(460 * j, 0.14, 'triangle', 0.12, 0.008, 155 * j);
        this.playTone(310 * j, 0.26, 'sawtooth', 0.05, 0.015, 105 * j);
        this.playNoise(0.09, 1950, 0.1, 0, 'bandpass', 2.6);
        break;

      case 'LANTERN_PUT_OUT':
        this.duckCombat(0.55);
        // Crisp glass clink + soft breathy flame-whoosh extinguish with pitch drop
        this.playTone(1580 * j, 0.1, 'sine', 0.065, 0, 920 * j);
        this.playTone(2320 * j, 0.06, 'triangle', 0.04, 0.015, 1680 * j);
        this.playNoise(0.32, 680 * j, 0.16, 0.01, 'lowpass', 0.9);
        this.playNoise(0.18, 1200 * j, 0.08, 0.045, 'bandpass', 1.2);
        this.playTone(270 * j, 0.26, 'sine', 0.09, 0.01, 88 * j);
        break;

      case 'LANTERN_RELIT':
      case 'LANDMARK_LIT':
        this.playTone(392, 0.45, 'sine', 0.18, 0);
        this.playTone(493.88, 0.48, 'triangle', 0.16, 0.06);
        this.playTone(587.33, 0.55, 'sine', 0.18, 0.12);
        this.playTone(783.99, 0.65, 'sine', 0.15, 0.18);
        break;

      case 'SPELL_CAST':
        this.duckCombat(0.28);
        if (event.spellId === 'signal_flare') {
          this.playNoise(0.22, 1650, 0.11, 0, 'bandpass', 1.4);
          this.playTone(523.25, 0.34, 'triangle', 0.12, 0, 1046.5);
          this.playTone(783.99, 0.42, 'sine', 0.1, 0.06);
        } else if (event.spellId === 'bell_shock') {
          this.playTone(330, 0.65, 'sine', 0.18);
          this.playTone(659.25, 0.48, 'triangle', 0.11, 0.02);
        } else if (event.spellId === 'creek_surge') {
          this.playNoise(0.32, 720, 0.16, 0, 'lowpass', 1.1);
          this.playTone(220, 0.28, 'sine', 0.11, 0, 140);
        } else {
          this.playTone(440, 0.35, 'triangle', 0.14, 0, 660);
          this.playTone(660, 0.4, 'sine', 0.12, 0.07);
        }
        break;

      case 'DUSK_BELL':
        this.duckCombat(0.45);
        // A short striker impact followed by unevenly decaying metal resonances.
        this.playNoise(0.045, 1480, 0.11, 0, 'bandpass', 2.1);
        this.playTone(196, 1.8, 'sine', 0.24);
        this.playTone(421, 1.35, 'sine', 0.13);
        this.playTone(647, 0.8, 'sine', 0.075);
        this.playTone(1013, 1.2, 'sine', 0.045);
        this.playTone(1021, 1.05, 'sine', 0.032);
        this.playTone(1687, 0.32, 'sine', 0.032);
        // Ink soaking in from the woods
        this.playNoise(1.5, 300, 0.10, 0.2, 'lowpass', 0.6);
        this.playNoise(1.4, 210, 0.09, 1.1, 'lowpass', 0.6);
        break;

      case 'DAWN_CHIME': {
        const chord = [523.25, 659.25, 783.99, 987.77, 1046.5];
        chord.forEach((n, idx) => {
          this.playTone(n, 0.45, 'triangle', 0.11, idx * 0.075);
        });
        // Three loaded brushstrokes, each wider than the last
        [0.1, 0.6, 1.2].forEach((delay, idx) => {
          this.playNoise(0.5 + idx * 0.18, 1500 - idx * 260, 0.05, delay, 'bandpass', 0.7);
        });
        break;
      }

      case 'PROJECTILE_FIRED':
        if (now - this.lastFireAt < 75) return;
        this.lastFireAt = now;
        this.playTone(420 * j, 0.08, 'triangle', 0.065, 0, 620 * j, 'combat');
        break;

      case 'ENEMY_HIT':
        if (now - this.lastHitAt < 65) return;
        this.lastHitAt = now;
        // Warmer woody triangle thump + subtle filtered noise knock
        this.playTone((event.killed ? 280 : 195) * j, 0.08, 'triangle', 0.1, 0, 88 * j, 'combat');
        this.playNoise(0.055, (event.killed ? 980 : 640) * j, 0.065, 0, 'bandpass', 1.8, 'combat');
        break;

      case 'ENEMY_BLOCKED':
        if (now - this.lastBlockAt < 180) return;
        this.lastBlockAt = now;
        this.playTone(135 * j, 0.12, 'triangle', 0.15, 0, 75 * j, 'combat');
        break;

      case 'ABILITY_SHIELDWALL':
        this.playTone(146.83, 0.45, 'triangle', 0.16, 0, 110);
        this.playTone(220, 0.4, 'triangle', 0.16, 0.02, 196);
        this.playNoise(0.18, 420, 0.08, 0, 'lowpass', 1.0);
        break;

      case 'ABILITY_KINDLE_DASH':
        this.playTone(340 * j, 0.3, 'sine', 0.13, 0, 980 * j);
        this.playTone(680 * j, 0.25, 'triangle', 0.09, 0.06, 1320 * j);
        break;

      case 'ABILITY_RIVER_AMBUSH':
        this.playNoise(0.28, 920 * j, 0.16, 0);
        this.playTone(170 * j, 0.2, 'triangle', 0.16, 0.01, 80 * j);
        break;

      case 'ABILITY_ACORN_VOLLEY':
        for (let i = 0; i < 4; i++) {
          const pj = this.jitter(0.06);
          this.playTone((480 + i * 55) * pj, 0.08, 'triangle', 0.085, i * 0.045, 700 * pj);
        }
        break;

      case 'FIRE_DAMAGED':
        this.duckCombat(0.55);
        // Low wood impact, splinter transient, and scattered falling embers.
        this.playNoise(0.16, 320 * j, 0.24, 0, 'bandpass', 1.1);
        this.playTone(165 * j, 0.12, 'triangle', 0.18, 0, 85 * j);
        this.playNoise(0.045, 1180 * j, 0.2, 0, 'bandpass', 2.5);
        this.playNoise(0.055, 2200 * j, 0.09, 0.075, 'bandpass', 2.1);
        this.playNoise(0.048, 1700 * j, 0.06, 0.15, 'bandpass', 2.1);
        this.playNoise(0.072, 1250 * j, 0.035, 0.24, 'bandpass', 1.7);
        break;

      case 'SQUAD_SELECTED':
        if (event.squadId) {
          this.playTone(587.33 * j, 0.09, 'sine', 0.085, 0, 698.46 * j);
        }
        break;

      case 'SQUAD_UPGRADED':
        this.playTone(440, 0.18, 'triangle', 0.13, 0);
        this.playTone(554.37, 0.2, 'triangle', 0.13, 0.07);
        this.playTone(659.25, 0.28, 'sine', 0.15, 0.14);
        break;

      case 'BELL_TOLL':
        // Resonant sunken bronze shrine gong with rich inharmonic partials
        this.playTone(130.81, 2.2, 'sine', 0.24, 0, 129.5);
        this.playTone(261.63, 1.75, 'triangle', 0.11, 0, 259);
        this.playTone(358, 1.35, 'sine', 0.08, 0.01, 355);
        this.playTone(548, 0.95, 'sine', 0.05, 0.015);
        this.playNoise(0.12, 480, 0.06, 0, 'lowpass', 1.1);
        break;

      case 'BOSS_SPAWNED':
        this.duckCombat(0.7);
        // Low dread woodland horn & deep earth rumble
        this.playTone(event.kind === 'briarback_boss' ? 73.42 : 82.41, 1.45, 'sawtooth', 0.12, 0, 65.41);
        this.playTone(event.kind === 'briarback_boss' ? 110 : 123.47, 1.25, 'triangle', 0.11, 0.04, 98);
        this.playTone(55, 1.6, 'sine', 0.18, 0, 44);
        this.playNoise(0.55, 240, 0.12, 0.02, 'lowpass', 0.8);
        break;

      case 'BOON_CHOSEN': {
        // Warm celesta / harp ascending arpeggio
        const notes = [523.25, 659.25, 783.99, 987.77, 1318.5];
        notes.forEach((n, idx) => {
          this.playTone(n, 0.55, 'sine', 0.11, idx * 0.06);
          this.playTone(n * 2, 0.28, 'triangle', 0.035, idx * 0.06);
        });
        break;
      }

      case 'BERRY_ORB':
        // Soft delicate marimba pluck
        this.playTone(698.46 * j, 0.16, 'sine', 0.09, 0, 680 * j);
        this.playTone(1046.5 * j, 0.09, 'triangle', 0.035, 0.005);
        break;

      case 'FIRE_PULSE':
        // Warm ember whoosh + soft golden chime
        this.playNoise(0.38, 420 * j, 0.13, 0, 'lowpass', 0.9);
        this.playTone(293.66, 0.5, 'sine', 0.14, 0.02, 196);
        this.playTone(587.33, 0.42, 'triangle', 0.08, 0.04, 440);
        break;

      case 'APIARY_STING':
        // Tiny buzzy zip
        this.playTone(620 * j, 0.09, 'sawtooth', 0.045, 0, 410 * j);
        this.playTone(940 * j, 0.07, 'triangle', 0.035, 0.02, 720 * j);
        break;

      case 'GAME_VICTORY': {
        const fanfare = [392, 523.25, 659.25, 783.99, 1046.5];
        fanfare.forEach((n, idx) => {
          this.playTone(n, 0.65, 'triangle', 0.15, idx * 0.12);
        });
        break;
      }

      case 'GAME_OVER': {
        const dirge = [293.66, 261.63, 220, 174.61];
        dirge.forEach((n, idx) => {
          this.playTone(n, 0.55, 'sine', 0.14, idx * 0.18);
        });
        // Ink closing in, then the Fire hissing out under it
        this.playNoise(1.5, 240, 0.11, 0.3, 'lowpass', 0.6);
        this.playNoise(1.5, 180, 0.11, 1.4, 'lowpass', 0.6);
        this.playNoise(0.9, 3200, 0.05, 2.5, 'bandpass', 0.8);
        break;
      }

      default:
        break;
    }
  }
}
