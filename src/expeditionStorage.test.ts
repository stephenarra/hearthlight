import { afterEach, describe, expect, it, vi } from 'vitest';
import { checkpointExpedition, readExpeditionProgress, writeExpeditionProgress } from './expeditionStorage';
import { applyExpeditionStep, createExpedition, departExpedition, getExpeditionRoute, returnFromExpedition } from './game/expedition';

afterEach(() => vi.unstubAllGlobals());

describe('expedition checkpoints', () => {
  it('restores a Hearth visit and keeps discoveries when starting another expedition', () => {
    const storage = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => storage.set(key, value),
    });

    const planning = createExpedition(137);
    const initial = checkpointExpedition(readExpeditionProgress(), planning);
    expect(writeExpeditionProgress(initial)).toBe(true);
    const outing = departExpedition(planning);
    const watermill = outing.jobs.find(job => job.id === 'watermill')!;
    const carrying = getExpeditionRoute(outing, watermill.pos).reduce(applyExpeditionStep, outing);
    expect(carrying.cargo).toBe('watermill');
    expect(checkpointExpedition(initial, carrying)).toBe(initial);
    expect(checkpointExpedition(initial, createExpedition(137, { practice: true }))).toBe(initial);

    const returned = getExpeditionRoute(carrying, planning.hearth).reduce(applyExpeditionStep, carrying);
    const delivered = returnFromExpedition(returned);
    expect(writeExpeditionProgress(checkpointExpedition(initial, delivered))).toBe(true);
    const restored = readExpeditionProgress();
    expect(restored.state).toEqual(delivered);
    expect(restored.discoveries).toEqual(['watermill']);

    const next = createExpedition(138, { tool: 'otter' });
    expect(writeExpeditionProgress(checkpointExpedition(restored, next))).toBe(true);
    expect(readExpeditionProgress()).toMatchObject({ state: { seed: 138, tool: 'otter' }, discoveries: ['watermill'] });
  });

  it('falls back to a new expedition if storage cannot be read or written', () => {
    const unavailable = () => { throw new Error('Storage unavailable'); };
    vi.stubGlobal('localStorage', { getItem: unavailable, setItem: unavailable });
    const progress = readExpeditionProgress();
    expect(progress).toEqual({ version: 1, state: null, discoveries: [] });
    expect(writeExpeditionProgress(checkpointExpedition(progress, createExpedition(137)))).toBe(false);
  });
});
