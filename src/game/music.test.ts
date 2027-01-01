import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MusicPlayer, musicMix, type MusicMood } from './music';

const mood = (change: Partial<MusicMood> = {}): MusicMood =>
  ({ phase: 'DAY_PHASE', lit: 0.06, fireLow: false, bossNight: false, ...change });

describe('musicMix', () => {
  it('adds day instruments as more land is lit', () => {
    const start = musicMix(mood());
    expect(start.day_harp).toBe(1);
    expect(start.day_clarinet).toBeLessThan(0.2);
    expect(start.day_strings).toBe(0);
    const lit = musicMix(mood({ lit: 0.5 }));
    expect(lit).toEqual({ day_harp: 1, day_clarinet: 1, day_strings: 1, day_bloom: 1 });
  });

  it('thins out when the Fire is low, and drops the tune on a boss night', () => {
    expect(musicMix(mood({ lit: 0.5, fireLow: true }))).toMatchObject({ day_strings: 0, day_bloom: 0 });
    const night = musicMix(mood({ phase: 'NIGHT_PHASE', lit: 0.5 }));
    expect(night).toMatchObject({ night_tune: 1, dread: 0 });
    const boss = musicMix(mood({ phase: 'NIGHT_PHASE', lit: 0.5, bossNight: true }));
    expect(boss.night_tune).toBeUndefined();
    expect(boss.dread).toBe(1);
  });

  it('has a recording for every layer, and is silent after a loss', () => {
    const files = Object.keys(import.meta.glob('/public/music/*.mp3'));
    const phases = ['TITLE', 'DAY_PHASE', 'NIGHT_PHASE', 'DAWN_PHASE', 'VICTORY'] as const;
    for (const phase of phases) for (const id of Object.keys(musicMix(mood({ phase })))) {
      expect(files).toContain(`/public/music/${id}.mp3`);
    }
    expect(musicMix(mood({ phase: 'GAME_OVER' }))).toEqual({});
  });
});

describe('MusicPlayer', () => {
  const param = () => ({ value: 1, setTargetAtTime: vi.fn(), setValueAtTime: vi.fn(), linearRampToValueAtTime: vi.fn(), cancelScheduledValues: vi.fn() });
  const sources: { start: ReturnType<typeof vi.fn>; stop: ReturnType<typeof vi.fn> }[] = [];
  const ctx = {
    currentTime: 0,
    destination: {},
    createGain: () => ({ connect: vi.fn(), gain: param() }),
    createBufferSource: () => {
      const src = { connect: vi.fn(), start: vi.fn(), stop: vi.fn() };
      sources.push(src);
      return src;
    },
    decodeAudioData: async () => ({}),
  };
  const fetched = vi.fn(async (_url: string) => ({ ok: true, arrayBuffer: async () => new ArrayBuffer(8) }));
  const settle = () => new Promise((done) => setTimeout(done));

  beforeEach(() => {
    sources.length = 0;
    fetched.mockClear();
    ctx.currentTime = 0;
    vi.stubGlobal('fetch', fetched);
  });
  afterEach(() => vi.unstubAllGlobals());

  it('downloads nothing while silent, then starts the day layers together', async () => {
    const music = new MusicPlayer(ctx as never);
    music.setMood(mood());
    await settle();
    expect(fetched).not.toHaveBeenCalled();
    music.setVolume(1);
    await settle();
    expect(sources).toHaveLength(4);
    expect(new Set(sources.map((s) => s.start.mock.calls[0].join())).size).toBe(1);
  });

  it('swaps pieces at nightfall, and the next day picks up at a later phrase', async () => {
    const music = new MusicPlayer(ctx as never);
    music.setVolume(1);
    music.setMood(mood());
    await settle();
    ctx.currentTime = 30;
    music.setMood(mood({ phase: 'NIGHT_PHASE' }));
    await settle();
    expect(sources).toHaveLength(9);
    for (const day of sources.slice(0, 4)) expect(day.stop).toHaveBeenCalled();
    music.setMood(mood({ phase: 'DAWN_PHASE' }));
    await settle();
    expect(sources[9].start.mock.calls[0][1]).toBeGreaterThan(sources[0].start.mock.calls[0][1]);
  });

  it('starts once when the phase flips back and forth while loading', async () => {
    const music = new MusicPlayer(ctx as never);
    music.setVolume(1);
    music.setMood(mood());
    music.setMood(mood({ phase: 'NIGHT_PHASE' }));
    music.setMood(mood());
    await settle();
    expect(sources).toHaveLength(4);
  });
});
