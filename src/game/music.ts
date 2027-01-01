import type { GamePhase } from './types';

/** What the music follows. */
export interface MusicMood {
  phase: GamePhase;
  /** Share of the whole map that is lit, 0 to 1. */
  lit: number;
  fireLow: boolean;
  bossNight: boolean;
}

export type MusicLayer =
  | 'day_harp' | 'day_clarinet' | 'day_strings' | 'day_bloom'
  | 'night_harp' | 'night_pulse' | 'night_tune' | 'night_warm' | 'dread'
  | 'victory';
type Cue = 'day' | 'night' | 'win';

const CUES: Record<Cue, readonly MusicLayer[]> = {
  day: ['day_harp', 'day_clarinet', 'day_strings', 'day_bloom'],
  night: ['night_harp', 'night_pulse', 'night_tune', 'night_warm', 'dread'],
  win: ['victory'],
};

// These match assets/music/render.py: 32 bars of 3 beats at 78 a minute, and every
// looped file repeats half a second of the loop at both ends.
const BAR = 3 * 60 / 78;
const LOOP = 32 * BAR;
const PHRASE = 8 * BAR;
const FILE_LEAD = 0.5;
const LOOP_START = 0.25;
/** Decoding at a lower rate halves the memory; the recordings hold nothing above it. */
const DECODE_RATE = 32000;
/** Loudness at full volume. At the default slider the music sits above the breeze and under the bell and hits. */
const LEVEL = 0.5;
const WIN_DELAY = 1.3; // the win chime goes first

const ramp = (x: number, from: number, to: number) => Math.max(0, Math.min(1, (x - from) / (to - from)));

export function musicCue(phase: GamePhase): Cue | null {
  if (phase === 'NIGHT_PHASE') return 'night';
  if (phase === 'VICTORY') return 'win';
  return phase === 'GAME_OVER' ? null : 'day';
}

/** How loud each layer plays. A full run lights about a third to a half of the map. */
export function musicMix({ phase, lit, fireLow, bossNight }: MusicMood): Partial<Record<MusicLayer, number>> {
  const cue = musicCue(phase);
  if (cue === 'win') return { victory: 1 };
  if (cue === 'day') return {
    day_harp: 1,
    day_clarinet: ramp(lit, 0.05, 0.16) * (fireLow ? 0.35 : 1),
    day_strings: fireLow ? 0 : ramp(lit, 0.16, 0.31),
    day_bloom: fireLow ? 0 : ramp(lit, 0.31, 0.45),
  };
  if (cue === 'night' && bossNight) return { night_harp: 0.7, night_pulse: 1, dread: fireLow ? 1.2 : 1 };
  if (cue === 'night') return {
    night_harp: 1,
    night_pulse: 0.8,
    night_tune: fireLow ? 0.35 : 1,
    night_warm: fireLow ? 0 : ramp(lit, 0.14, 0.36),
    dread: fireLow ? 0.7 : 0,
  };
  return {};
}

interface Playing {
  cue: Cue;
  out: GainNode;
  layers: Map<MusicLayer, { src: AudioBufferSourceNode; gain: GainNode }>;
  startedAt: number;
  from: number;
}

/** Plays the layers of the current moment in step and fades them as the mood changes. */
export class MusicPlayer {
  private readonly volumeGain: GainNode;
  private readonly duckGain: GainNode;
  private mood: MusicMood | null = null;
  private playing: Playing | null = null;
  /** The cue that is playing, loading, or was tried and failed. */
  private cue: Cue | null = null;
  private files = new Map<MusicLayer, Promise<ArrayBuffer>>();
  private resumeAt: Record<Cue, number> = { day: 0, night: 0, win: 0 };
  private volume = 0;
  private request = 0;
  private disposed = false;

  constructor(private readonly ctx: AudioContext) {
    this.volumeGain = ctx.createGain();
    this.duckGain = ctx.createGain();
    this.volumeGain.gain.value = 0;
    this.duckGain.connect(this.volumeGain);
    this.volumeGain.connect(ctx.destination);
  }

  /** volume is 0 when muted. Nothing is downloaded until it can be heard. */
  setVolume(volume: number): void {
    const wasSilent = this.volume === 0;
    this.volume = volume;
    this.volumeGain.gain.setTargetAtTime(volume * volume * LEVEL, this.ctx.currentTime, 0.08);
    if (wasSilent) this.follow();
  }

  setMood(mood: MusicMood): void {
    const was = this.mood;
    this.mood = mood;
    if (was && was.phase === mood.phase && was.lit === mood.lit && was.fireLow === mood.fireLow && was.bossNight === mood.bossNight) return;
    this.follow();
  }

  /** Dips under an important sound. */
  duck(seconds: number): void {
    const { gain } = this.duckGain;
    const now = this.ctx.currentTime;
    gain.cancelScheduledValues(now);
    gain.setTargetAtTime(0.4, now, 0.05);
    gain.setTargetAtTime(1, now + seconds, 0.5);
  }

  dispose(): void {
    this.disposed = true;
    this.leave(0);
    this.files.clear();
  }

  private follow(): void {
    if (!this.mood || this.volume === 0 || this.disposed) return;
    const cue = musicCue(this.mood.phase);
    if (cue !== this.cue) {
      this.cue = cue;
      if (!cue) this.leave(2.5);
      else void this.enter(cue);
      return;
    }
    if (!this.playing || this.playing.cue !== cue) return; // still loading; it reads the mood when it starts
    const mix = musicMix(this.mood);
    for (const [id, layer] of this.playing.layers) layer.gain.gain.setTargetAtTime(mix[id] ?? 0, this.ctx.currentTime, 1);
  }

  private async enter(cue: Cue): Promise<void> {
    const request = ++this.request;
    const ids = CUES[cue];
    let buffers: AudioBuffer[];
    try {
      buffers = await Promise.all(ids.map(async (id) => this.decode(await this.file(id))));
    } catch {
      if (this.request === request) this.leave(2.5);
      return; // the game plays on without this piece
    }
    if (this.disposed || this.request !== request || this.cue !== cue || !this.mood) return;
    this.leave(3);

    const { ctx } = this;
    const mix = musicMix(this.mood);
    const at = ctx.currentTime + (cue === 'win' ? WIN_DELAY : 0.1);
    const out = ctx.createGain();
    out.gain.setValueAtTime(0, at);
    out.gain.linearRampToValueAtTime(1, at + (cue === 'win' ? 0.03 : 1));
    out.connect(this.duckGain);
    const from = this.resumeAt[cue];
    const layers: Playing['layers'] = new Map();
    ids.forEach((id, i) => {
      const src = ctx.createBufferSource();
      const gain = ctx.createGain();
      src.buffer = buffers[i];
      gain.gain.value = mix[id] ?? 0;
      if (cue !== 'win') {
        src.loop = true;
        src.loopStart = LOOP_START;
        src.loopEnd = LOOP_START + LOOP;
      }
      src.connect(gain);
      gain.connect(out);
      src.start(at, cue === 'win' ? 0 : FILE_LEAD + from);
      layers.set(id, { src, gain });
    });
    this.playing = { cue, out, layers, startedAt: at, from };

    // Have the next piece ready, so nightfall and the win don't wait for a download.
    const next = cue === 'day' ? CUES.night : cue === 'night' && this.mood.bossNight ? CUES.win : [];
    for (const id of next) this.file(id).catch(() => {});
  }

  /** Fades out what is playing, and remembers the next phrase so each day doesn't open with the same bars. */
  private leave(seconds: number): void {
    const old = this.playing;
    if (!old) return;
    this.playing = null;
    const now = this.ctx.currentTime;
    if (old.cue !== 'win') {
      const played = old.from + Math.max(0, now - old.startedAt);
      this.resumeAt[old.cue] = (Math.ceil(played / PHRASE) * PHRASE) % LOOP;
    }
    old.out.gain.cancelScheduledValues(now);
    old.out.gain.setTargetAtTime(0, now, seconds / 4);
    for (const { src } of old.layers.values()) src.stop(now + seconds * 1.5);
  }

  private file(id: MusicLayer): Promise<ArrayBuffer> {
    let file = this.files.get(id);
    if (!file) {
      file = fetch(`${import.meta.env.BASE_URL}music/${id}.mp3`).then((r) => {
        if (!r.ok) throw new Error(`${id}: ${r.status}`);
        return r.arrayBuffer();
      });
      file.catch(() => this.files.delete(id)); // try again next time it is needed
      this.files.set(id, file);
    }
    return file;
  }

  private decode(file: ArrayBuffer): Promise<AudioBuffer> {
    const copy = file.slice(0); // decoding empties the one it is given
    const decoder = typeof OfflineAudioContext === 'undefined' ? this.ctx : new OfflineAudioContext(2, 1, DECODE_RATE);
    return decoder.decodeAudioData(copy);
  }
}
