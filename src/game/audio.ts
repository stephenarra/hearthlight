import { DECODE_RATE, MusicPlayer, type MusicMood } from './music';
import places from './sounds.json';
import type { SimEvent } from './types';

export type UiSoundKind = 'select' | 'click' | 'invalid';
type SoundName = keyof typeof places;
/** Knocks and taps vary a little in pitch. Anything with a note in it stays in tune with the music. */
const UNPITCHED: ReadonlySet<SoundName> = new Set(['press', 'click', 'place_path', 'shot', 'hit', 'stopped', 'sting_ember']);

export interface AudioStateInput extends MusicMood {
  isSlowMo: boolean;
  isPaused: boolean;
}

/**
 * Plays the game's sounds, made from the music's own instruments by assets/music/sounds.py,
 * over a soft bed of wind and fire. Safe no-op in headless/Node environments where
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
  private musicVolume = 1;
  private music: MusicPlayer | null = null;
  private hidden = false;
  private combatDuckUntil = 0;
  private noiseBuffer: AudioBuffer | null = null;
  /** Every sound, one after another; sounds.json says where each one is. */
  private sounds: AudioBuffer | null = null;
  private lastVersion = new Map<SoundName, number>();

  // Ambient bed nodes
  private ambientGain: GainNode | null = null;
  private breezeGain: GainNode | null = null;
  private breezeFilter: BiquadFilterNode | null = null;
  private breezeSrc: AudioBufferSourceNode | null = null;
  private ambientTimer: number | null = null;

  private muted = false;
  private state: AudioStateInput = {
    phase: 'TITLE',
    lit: 0,
    fireLow: false,
    bossNight: false,
    isSlowMo: false,
    isPaused: false,
  };

  private lastHitAt = -Infinity;
  private lastEmberAt = 0;
  private lastFireAt = -Infinity;
  private lastLinkAt = -Infinity;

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
    // 1.0s looping pink-ish warm noise buffer shared across all effects & breeze bed.
    const length = Math.max(1, Math.floor(ctx.sampleRate));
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

  /**
   * Create the AudioContext ahead of the first click (stays suspended until a gesture calls resume),
   * moving the ~70-80ms OS audio-device initialization off the user's first tap.
   */
  public prewarm(): void {
    if (this.muted || this.ctx || typeof window === 'undefined') return;
    this.ensureContext(false);
  }

  private ensureContext(shouldResume = true): AudioContext | null {
    if (typeof window === 'undefined') return null;

    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      try {
        // 'balanced' avoids the ~70ms synchronous interactive audio-device stall on first click.
        const ctx = new AudioCtx({ latencyHint: 'balanced' });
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
        void this.loadSounds(ctx);
        this.applyStateMix();
        // Defer music MP3 downloads & OfflineAudioContext decode off the click/pointerdown stack
        if (typeof window !== 'undefined') {
          window.setTimeout(() => {
            if (this.ctx !== ctx) return;
            this.music = new MusicPlayer(ctx);
            this.music.setMood(this.state);
            this.applyStateMix();
          }, 0);
        }
      } catch {
        return null;
      }
    }

    if (shouldResume && this.ctx.state === 'suspended' && !this.hidden) {
      void this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private async loadSounds(ctx: AudioContext): Promise<void> {
    try {
      const file = await fetch(`${import.meta.env.BASE_URL}music/sounds.mp3`);
      if (!file.ok) return;
      const decoder = typeof OfflineAudioContext === 'undefined' ? ctx : new OfflineAudioContext(1, 1, DECODE_RATE);
      const sounds = await decoder.decodeAudioData(await file.arrayBuffer());
      if (this.ctx === ctx) this.sounds = sounds;
    } catch {
      // The game plays on without them
    }
  }

  /** Plays one of a sound's versions, never the same one twice running. */
  /** `rate` below 1 is slower and deeper. */
  private play(name: SoundName, mix: 'effects' | 'combat' | 'ambience' = 'effects', rate = 1): void {
    if (this.muted) return;
    const ctx = this.ensureContext();
    const dest = mix === 'combat' ? this.combatDuckGain : mix === 'ambience' ? this.ambientGain : this.effectsGain;
    if (!ctx || !dest || !this.sounds) return;
    const versions = places[name];
    const last = this.lastVersion.get(name);
    let pick = Math.floor(Math.random() * versions.length);
    if (pick === last) pick = (pick + 1) % versions.length;
    this.lastVersion.set(name, pick);
    const [at, seconds] = versions[pick];
    const src = ctx.createBufferSource();
    src.buffer = this.sounds;
    if (UNPITCHED.has(name)) src.playbackRate.value = rate * this.jitter(0.05);
    src.connect(dest);
    src.start(ctx.currentTime, at, seconds);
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

    // Now and then, an owl
    if (this.state.phase === 'NIGHT_PHASE' && !this.state.isSlowMo && Math.random() < 0.022) this.play('far_owl', 'ambience');
  }

  private applyStateMix(): void {
    const ctx = this.ctx;
    if (!ctx || !this.masterFilter || !this.ambientGain || !this.breezeFilter || !this.breezeGain) return;

    this.music?.setVolume(this.muted ? 0 : this.musicVolume * (this.state.isPaused ? 0.7 : 1));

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
    this.music?.setMood(next);
    this.applyStateMix();
  }

  /** Goes quiet while the tab is in the background. */
  public setHidden(hidden: boolean): void {
    this.hidden = hidden;
    if (!this.ctx) return;
    void (hidden ? this.ctx.suspend() : this.ctx.resume()).catch(() => {});
  }

  public setVolumes(effects: number, ambience: number, music = this.musicVolume): void {
    this.listenForPresses();
    if (Number.isFinite(effects)) this.effectsVolume = Math.max(0, Math.min(1, effects));
    if (Number.isFinite(ambience)) this.ambienceVolume = Math.max(0, Math.min(1, ambience));
    if (Number.isFinite(music)) this.musicVolume = Math.max(0, Math.min(1, music));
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

    this.music?.duck(duration + 0.4);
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
    this.music?.dispose();
    this.music = null;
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
      this.sounds = null;
    }
  }

  private pressHandler: ((event: PointerEvent) => void) | null = null;

  /** Every button answers the finger going down; what the press did is heard on release. */
  private listenForPresses(): void {
    if (this.pressHandler || typeof window === 'undefined' || !window.addEventListener) return;
    this.pressHandler = (event) => {
      const button = event.target instanceof Element ? event.target.closest('button, summary') : null;
      if (!button || button.matches(':disabled, [aria-disabled="true"]') || this.muted) return;
      if (!this.ctx) {
        // Defer cold AudioContext creation off pointerdown so the first tap never stalls.
        // (`sounds.mp3` isn't fetched/decoded yet on cold start anyway.)
        window.setTimeout(() => { if (!this.muted) this.ensureContext(true); }, 0);
        return;
      }
      this.play('press');
    };
    window.addEventListener('pointerdown', this.pressHandler, true);
  }

  public playUi(kind: UiSoundKind): void {
    this.play(kind);
  }

  public playEvent(event: SimEvent): void {
    if (this.muted) return;
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();

    switch (event.type) {
      case 'TILE_PLACED':
        this.play(event.tileId === 'lantern' ? 'place_lantern'
          : event.tileId === 'path' || event.tileId === 'bridge' ? 'place_path' : 'place_building');
        break;
      case 'LINK_CONNECTED':
        if (now - this.lastLinkAt < 180) return;
        this.lastLinkAt = now;
        this.play('link');
        break;
      case 'LANTERN_OUT':
      case 'FLATTENED':
      case 'LINK_SNAPPED':
        this.duckCombat(0.35);
        this.play('snap');
        break;
      case 'RELIC_WOKE':
        this.play('relic');
        break;
      case 'NIGHTFALL':
        this.play('nightfall');
        break;
      case 'DAWN_CHIME':
        this.play('dawn');
        break;
      case 'PROJECTILE_FIRED':
        if (now - this.lastFireAt < 75) return;
        this.lastFireAt = now;
        this.play('shot', 'combat');
        break;
      case 'APIARY_STING':
        if (event.kind === 'ember') {
          // Every lit tile burns, so let one crackle stand for many
          if (now - this.lastEmberAt < 260) return;
          this.lastEmberAt = now;
        }
        this.play(event.kind === 'bee' ? 'sting_bee' : 'sting_ember', 'combat');
        break;
      case 'ENEMY_HIT':
        // A raider being stopped is always heard
        if (!event.killed && now - this.lastHitAt < 65) return;
        this.lastHitAt = now;
        if (event.killed && event.boss) {
          // The same thud, far heavier, with the rest of the fight hushed
          this.duckCombat(0.9);
          this.play('stopped', 'effects', 0.55);
          break;
        }
        this.play(event.killed ? 'stopped' : 'hit', 'combat');
        break;
      case 'FIRE_DAMAGED':
        this.duckCombat(0.55);
        this.play('fire_hit');
        break;
      case 'BOSS_SPAWNED':
        this.duckCombat(0.7);
        this.play('boss');
        break;
      case 'GAME_VICTORY':
        this.play('win');
        break;
      case 'GAME_OVER':
        this.play('lose');
        break;
      default:
        break;
    }
  }
}
