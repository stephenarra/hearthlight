import { describe, expect, it } from 'vitest';
import { RUN_DEFAULT_SEEDS, RUN_MAX_DAYS } from '../game/rules';
import { Sim } from '../game/sim';
import { WEAVE_SPECIAL_FROM } from '../game/weave';
import { getTip } from './tips';

describe('daily tips', () => {
  it.each(RUN_DEFAULT_SEEDS.map((m) => [m.label, m] as const))('%s: a player who closes one a day meets the relics early and never sees a repeat', (_, map) => {
    const snap = { ...new Sim(map.seed).getRunSnapshot() };
    const seen: string[] = ['w-start'];
    for (let day = 2; day <= RUN_MAX_DAYS; day++) {
      const tip = getTip({ ...snap, day }, seen);
      if (!tip) continue;
      expect(seen).not.toContain(tip.id);
      if (day === WEAVE_SPECIAL_FROM) expect(tip.id).toBe(`w-${snap.runRaider}`);
      seen.push(tip.id);
    }
    expect(seen.indexOf('w-relic')).toBeLessThanOrEqual(map.flip ? 3 : 1);
  });
});
