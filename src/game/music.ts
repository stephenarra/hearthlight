import { DUSK_SECONDS } from './constants';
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
  | 'day_lute' | 'day_recorder' | 'day_fiddle' | 'day_low' | 'day_hall'
  | 'nightfall' | 'night_drone' | 'night_pulse' | 'night_tune' | 'night_chant' | 'night_recorder' | 'dread'
  | 'victory';
type Cue = 'day' | 'night' | 'win';

const CUES: Record<Cue, readonly MusicLayer[]> = {
  day: ['day_lute', 'day_recorder', 'day_fiddle', 'day_low', 'day_hall'],
  night: ['nightfall', 'night_drone', 'night_pulse', 'night_tune', 'night_chant', 'night_recorder', 'dread'],
  win: ['victory'],
};
/** Layers that take turns with the tune. Each carries all of it, so any of them can have any phrase. */
const LEADS: Record<Cue, readonly MusicLayer[]> = { day: ['day_recorder', 'day_fiddle'], night: ['night_tune', 'night_chant'], win: [] };
/** Played from the top and never repeated. */
const ONCE: ReadonlySet<MusicLayer> = new Set(['nightfall', 'victory']);

// These match assets/music/render.py: 32 bars of 4 beats at 80 a minute, and every
// looped file repeats half a second of the loop at both ends.
const BAR = 4 * 60 / 80;
const LOOP = 32 * BAR;
const PHRASE = 8 * BAR;
const FILE_LEAD = 0.5;
const LOOP_START = 0.25;
/** Decoding at a lower rate halves the memory; the recordings hold nothing above it. */
export const DECODE_RATE = 24000;
/** Loudness at full volume. At the default slider the music sits above the breeze and under the hits. */
const LEVEL = 0.5;
const WIN_DELAY = 1.3; // the win chime goes first
const DAWN_DELAY = 2.2; // and so does the dawn call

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
    day_lute: 1,
    day_recorder: fireLow ? 0.5 : 1,
    day_fiddle: fireLow ? 0 : ramp(lit, 0.07, 0.20),
    day_low: fireLow ? 0 : ramp(lit, 0.12, 0.26),
    day_hall: fireLow ? 0 : ramp(lit, 0.18, 0.40),
  };
  if (cue === 'night' && bossNight) return { nightfall: 1, night_drone: 1, night_pulse: 0.8, dread: fireLow ? 1.2 : 1 };
  if (cue === 'night') return {
    nightfall: 0.45, // heard most nights, so the full swell is kept for bosses
    night_drone: 1,
    night_pulse: 0.9,
    night_tune: fireLow ? 0.35 : 1,
    night_chant: fireLow ? 0.5 : 1,
    night_recorder: fireLow ? 0 : ramp(lit, 0.07, 0.36) * 0.8,
    dread: fireLow ? 0.6 : 0,
  };
  return {};
}

/**
 * Who has the tune for the next phrase, or null to let it rest. It never plays three phrases running,
 * and never comes back from a rest on the same instrument when there is another to choose.
 */
export function nextLead(cue: Cue, mix: Partial<Record<MusicLayer, number>>, past: readonly (MusicLayer | null)[], luck = Math.random): MusicLayer | null {
  const able = LEADS[cue].filter((id) => (mix[id] ?? 0) > 0.05);
  const [before, last] = [past.at(-2), past.at(-1)];
  if (!able.length || (last && (before || luck() < 0.35))) return null;
  const heard = [...past].reverse().find((id) => id);
  const fresh = able.filter((id) => id !== heard);
  const from = fresh.length ? fresh : able;
  return from[Math.floor(luck() * from.length)];
}

interface Playing {
  cue: Cue;
  out: GainNode;
  layers: Map<MusicLayer, { src: AudioBufferSourceNode; gain: GainNode }>;
  startedAt: number;
  from: number;
  /** Which 8 bars we are in, counted from the start, and who has the tune. */
  phrase: number;
  lead: MusicLayer | null;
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
  private past: (MusicLayer | null)[] = [];
  private turn: ReturnType<typeof setTimeout> | undefined;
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
    const mix = this.arranged(cue, this.playing.lead);
    for (const [id, layer] of this.playing.layers) layer.gain.gain.setTargetAtTime(mix[id] ?? 0, this.ctx.currentTime, 1);
  }

  /** The mix for this mood, with the tune given to one layer or to nobody. */
  private arranged(cue: Cue, lead: MusicLayer | null): Partial<Record<MusicLayer, number>> {
    const mix = musicMix(this.mood!);
    for (const id of LEADS[cue]) if (id !== lead) mix[id] = 0;
    return mix;
  }

  private choose(cue: Cue): MusicLayer | null {
    const lead = nextLead(cue, musicMix(this.mood!), this.past);
    this.past = [...this.past.slice(-3), lead];
    return lead;
  }

  /** Hands the tune on at the start of each phrase. The audio clock decides when; the timer only wakes us near it. */
  private awaitPhrase(): void {
    clearTimeout(this.turn);
    const now = this.playing;
    if (!now || !LEADS[now.cue].length) return;
    const at = now.startedAt + (now.phrase + 1) * PHRASE;
    const wait = at - this.ctx.currentTime;
    this.turn = setTimeout(() => {
      if (this.playing !== now || !this.mood) return;
      // The clock stops in a hidden tab, so it may not be time yet
      if (at - this.ctx.currentTime > 0.3) return this.awaitPhrase();
      now.phrase++;
      now.lead = this.choose(now.cue);
      const mix = this.arranged(now.cue, now.lead);
      const start = Math.max(at, this.ctx.currentTime);
      for (const id of LEADS[now.cue]) {
        // The next player is in on the first note; the last one's echo is left to fade
        now.layers.get(id)?.gain.gain.setTargetAtTime(mix[id] ?? 0, mix[id] ? start - 0.03 : start, mix[id] ? 0.01 : 0.5);
      }
      this.awaitPhrase();
    }, Math.max(20, (wait - 0.2) * 1000));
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
const afterNight = this.playing?.cue === 'night';
    this.leave(cue === 'night' ? DUSK_SECONDS : afterNight ? 1.5 : 3); // minor and major must not overlap for long

    const { ctx } = this;
    this.past = [];
    const lead = this.choose(cue);
    const mix = this.arranged(cue, lead);
    const at = ctx.currentTime + (cue === 'win' ? WIN_DELAY : cue === 'day' && afterNight ? DAWN_DELAY : 0.1);
    const out = ctx.createGain();
    out.gain.setValueAtTime(0, at);
    out.gain.linearRampToValueAtTime(1, at + (cue === 'win' ? 0.03 : 1));
    out.connect(this.duckGain);
    const from = this.resumeAt[cue];
    // The night's first drumbeat falls as the last of the ink arrives; until then only the nightfall swell plays
    const begins = cue === 'night' ? at + DUSK_SECONDS - 0.1 : at;
    const layers: Playing['layers'] = new Map();
    ids.forEach((id, i) => {
      const src = ctx.createBufferSource();
      const gain = ctx.createGain();
      src.buffer = buffers[i];
      gain.gain.value = mix[id] ?? 0;
      const once = ONCE.has(id);
      if (!once) {
        src.loop = true;
        src.loopStart = LOOP_START;
        src.loopEnd = LOOP_START + LOOP;
      }
      src.connect(gain);
      gain.connect(out);
      src.start(once ? at : begins, once ? 0 : FILE_LEAD + from);
      layers.set(id, { src, gain });
    });
    this.playing = { cue, out, layers, startedAt: begins, from, phrase: 0, lead };
    this.awaitPhrase();

    // Have the next piece ready, so nightfall and the win don't wait for a download.
    const next = cue === 'day' ? CUES.night : cue === 'night' && this.mood.bossNight ? CUES.win : [];
    for (const id of next) this.file(id).catch(() => {});
  }

  /** Fades out what is playing, and remembers the next phrase so each day doesn't open with the same bars. */
  private leave(seconds: number): void {
    const old = this.playing;
    if (!old) return;
    this.playing = null;
    clearTimeout(this.turn);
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
