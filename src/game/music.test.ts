import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MusicPlayer, musicMix, nextLead, type MusicMood } from './music';

const mood = (change: Partial<MusicMood> = {}): MusicMood =>
  ({ phase: 'DAY_PHASE', lit: 0.06, fireLow: false, bossNight: false, ...change });

describe('musicMix', () => {
  it('adds day instruments as more land is lit', () => {
    const start = musicMix(mood());
    expect(start.day_lute).toBe(1);
    expect(start.day_recorder).toBeGreaterThan(0.5);
    expect(start.day_fiddle).toBe(0);
    expect(start.day_hall).toBe(0);
    const lit = musicMix(mood({ lit: 0.5 }));
    expect(lit).toMatchObject({ day_lute: 1, day_fiddle: 1, day_hall: 1 });
  });

  it('thins out when the Fire is low, and drops the tune on a boss night', () => {
    expect(musicMix(mood({ lit: 0.5, fireLow: true }))).toMatchObject({ day_fiddle: 0, day_hall: 0 });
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

describe('nextLead', () => {
  it('opens with the tune, rests it at least every third phrase, and passes it between instruments', () => {
    const mix = musicMix(mood({ lit: 0.5 }));
    const past: ReturnType<typeof nextLead>[] = [];
    for (let i = 0; i < 300; i++) past.push(nextLead('day', mix, past));
    expect(past[0]).not.toBeNull();
    past.forEach((lead, i) => {
      if (i > 1 && lead) expect(past[i - 1] && past[i - 2]).toBeNull();
      if (i > 0 && !lead) expect(past[i - 1]).not.toBeNull(); // never two rests running
      if (i > 0 && lead) expect(lead).not.toBe(past[i - 1]);
    });
  });

  it('only chooses from instruments the mood allows', () => {
    const early = musicMix(mood({ lit: 0.06 }));
    for (let i = 0; i < 50; i++) expect(nextLead('day', early, [])).toBe('day_recorder');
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
    expect(sources).toHaveLength(5);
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
    expect(sources).toHaveLength(12);
    expect(sources[5].start.mock.calls[0][1]).toBe(0); // nightfall itself always starts at its beginning
    for (const day of sources.slice(0, 5)) expect(day.stop).toHaveBeenCalled();
    music.setMood(mood({ phase: 'DAWN_PHASE' }));
    await settle();
    expect(sources[12].start.mock.calls[0][1]).toBeGreaterThan(sources[0].start.mock.calls[0][1]);
  });

  it('starts once when the phase flips back and forth while loading', async () => {
    const music = new MusicPlayer(ctx as never);
    music.setVolume(1);
    music.setMood(mood());
    music.setMood(mood({ phase: 'NIGHT_PHASE' }));
    music.setMood(mood());
    await settle();
    expect(sources).toHaveLength(5);
  });
});
