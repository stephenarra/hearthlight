import type { SimEvent } from './types';

/**
 * Procedural Web Audio synthesizer for Hearthlight's cozy woodland foley.
 * Safe no-op in headless/Node environments where AudioContext is unavailable.
 */
export class AudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private muted = false;
  private lastHitAt = 0;
  private lastBlockAt = 0;
  private lastFireAt = 0;

  private ensureContext(): AudioContext | null {
    if (this.muted) return null;
    if (typeof window === 'undefined') return null;

    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      try {
        this.ctx = new AudioCtx();
        this.masterGain = this.ctx.createGain();
        this.masterGain.gain.value = 0.28;
        this.masterGain.connect(this.ctx.destination);
      } catch {
        return null;
      }
    }

    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  public unlock(): void {
    this.ensureContext();
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.28, this.ctx.currentTime, 0.02);
    }
  }

  public dispose(): void {
    if (this.ctx) {
      void this.ctx.close().catch(() => {});
      this.ctx = null;
      this.masterGain = null;
    }
  }

  private playTone(
    freq: number,
    duration: number,
    type: OscillatorType = 'sine',
    volume = 0.2,
    delay = 0,
    endFreq?: number,
  ): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;

    const start = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(freq, start);
    if (endFreq !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), start + duration);
    }

    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.linearRampToValueAtTime(volume, start + Math.min(0.015, duration * 0.2));
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);

    osc.connect(gain);
    gain.connect(this.masterGain);

    osc.start(start);
    osc.stop(start + duration + 0.02);
  }

  private playNoise(duration: number, filterFreq: number, volume = 0.14, delay = 0): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;

    const start = ctx.currentTime + delay;
    const sampleCount = Math.max(1, Math.floor(ctx.sampleRate * duration));
    const buffer = ctx.createBuffer(1, sampleCount, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < sampleCount; i++) {
      data[i] = Math.random() * 2 - 1;
    }

    const src = ctx.createBufferSource();
    src.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(filterFreq, start);
    filter.Q.setValueAtTime(1.4, start);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.linearRampToValueAtTime(volume, start + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);

    src.start(start);
    src.stop(start + duration + 0.02);
  }

  public playEvent(event: SimEvent): void {
    if (this.muted) return;
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();

    switch (event.type) {
      case 'TILE_PLACED':
        this.playTone(210, 0.14, 'triangle', 0.24, 0, 120);
        this.playTone(392, 0.11, 'sine', 0.12, 0.02, 520);
        break;

      case 'TETHER_CONNECTED': {
        const notes = [523.25, 659.25, 783.99, 1046.5];
        notes.forEach((n, idx) => {
          this.playTone(n, 0.35, 'sine', 0.14, idx * 0.055);
        });
        break;
      }

      case 'TETHER_SNAPPED':
      case 'LANTERN_SNUFFED':
        this.playTone(320, 0.22, 'sawtooth', 0.08, 0, 110);
        this.playNoise(0.18, 520, 0.14, 0.02);
        break;

      case 'LANTERN_RELIT':
      case 'LANDMARK_LIT':
        this.playTone(392, 0.45, 'sine', 0.18, 0);
        this.playTone(493.88, 0.48, 'triangle', 0.16, 0.06);
        this.playTone(587.33, 0.55, 'sine', 0.18, 0.12);
        this.playTone(783.99, 0.65, 'sine', 0.15, 0.18);
        break;

      case 'DUSK_BELL':
        // Rich bronze bell with gentle inharmonic partials.
        this.playTone(196, 1.8, 'sine', 0.28, 0, 194);
        this.playTone(392, 1.3, 'triangle', 0.14, 0, 389);
        this.playTone(587, 0.95, 'sine', 0.09, 0);
        this.playTone(812, 0.6, 'sine', 0.05, 0);
        break;

      case 'DAWN_CHIME': {
        const chord = [523.25, 659.25, 783.99, 987.77, 1046.5];
        chord.forEach((n, idx) => {
          this.playTone(n, 0.45, 'triangle', 0.12, idx * 0.075);
        });
        break;
      }

      case 'PROJECTILE_FIRED':
        if (now - this.lastFireAt < 75) return;
        this.lastFireAt = now;
        this.playTone(420, 0.08, 'triangle', 0.07, 0, 620);
        break;

      case 'ENEMY_HIT':
        if (now - this.lastHitAt < 65) return;
        this.lastHitAt = now;
        this.playTone(event.killed ? 280 : 185, 0.07, 'square', 0.05, 0, 90);
        break;

      case 'ENEMY_BLOCKED':
        if (now - this.lastBlockAt < 180) return;
        this.lastBlockAt = now;
        this.playTone(130, 0.12, 'triangle', 0.16, 0, 75);
        break;

      case 'ABILITY_SHIELDWALL':
        this.playTone(146.83, 0.45, 'sawtooth', 0.1, 0, 110);
        this.playTone(220, 0.4, 'triangle', 0.18, 0.02, 196);
        break;

      case 'ABILITY_KINDLE_DASH':
        this.playTone(340, 0.3, 'sine', 0.14, 0, 980);
        this.playTone(680, 0.25, 'triangle', 0.1, 0.06, 1320);
        break;

      case 'ABILITY_RIVER_AMBUSH':
        this.playNoise(0.28, 920, 0.18, 0);
        this.playTone(170, 0.2, 'triangle', 0.18, 0.01, 80);
        break;

      case 'ABILITY_ACORN_VOLLEY':
        for (let i = 0; i < 4; i++) {
          this.playTone(480 + i * 55, 0.08, 'triangle', 0.09, i * 0.045, 700);
        }
        break;

      case 'HEARTH_DAMAGED':
        this.playTone(95, 0.35, 'sawtooth', 0.16, 0, 48);
        this.playNoise(0.2, 320, 0.15, 0);
        break;

      case 'SQUAD_SELECTED':
        if (event.squadId) {
          this.playTone(587.33, 0.09, 'sine', 0.09, 0, 698.46);
        }
        break;

      case 'SQUAD_RECRUITED':
      case 'SQUAD_UPGRADED':
        this.playTone(440, 0.18, 'triangle', 0.14, 0);
        this.playTone(554.37, 0.2, 'triangle', 0.14, 0.07);
        this.playTone(659.25, 0.28, 'sine', 0.16, 0.14);
        break;

      case 'GAME_VICTORY': {
        const fanfare = [392, 523.25, 659.25, 783.99, 1046.5];
        fanfare.forEach((n, idx) => {
          this.playTone(n, 0.65, 'triangle', 0.16, idx * 0.12);
        });
        break;
      }

      case 'GAME_OVER': {
        const dirge = [293.66, 261.63, 220, 174.61];
        dirge.forEach((n, idx) => {
          this.playTone(n, 0.55, 'sine', 0.15, idx * 0.18);
        });
        break;
      }

      default:
        break;
    }
  }
}
