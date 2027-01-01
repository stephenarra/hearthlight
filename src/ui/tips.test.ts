import { describe, expect, it } from 'vitest';
import { MAPS, RUN_MAX_DAYS, STAG_NIGHT, meetBoss, nextBoss, getUnlocks, nextMap, nextUnlock, unlockNews } from '../game/rules';
import { Sim } from '../game/sim';
import { SPECIAL_RAIDER_FROM } from '../game/rules';
import { getTip } from './tips';

describe('daily tips', () => {
  it.each(MAPS.flatMap((m) => ([null, 'bees', 'thorn'] as const).map((modifier) => [`${m.label} (${modifier ?? 'none'})`, m.seed, modifier] as const)))(
    '%s: a player who closes one a day meets the relics early and never sees a repeat',
    (_, seed, modifier) => {
      const sim = new Sim(seed);
      sim.forceModifier = modifier ?? 'none';
      sim.startGame(seed);
      const snap = { ...sim.getRunSnapshot() };
      const seen: string[] = ['w-start'];
      for (let day = 2; day <= RUN_MAX_DAYS; day++) {
        const tip = getTip({ ...snap, day }, seen);
        if (!tip) continue;
        expect(seen).not.toContain(tip.id);
        if (day === SPECIAL_RAIDER_FROM) expect(tip.id).toBe(`w-${snap.runRaider}`);
        seen.push(tip.id);
      }
      expect(seen.indexOf('w-relic')).toBeLessThanOrEqual(modifier === 'bees' ? 3 : 1);
    },
  );
});

describe('meeting the bosses', () => {
  it('always knows who is next, and says so when they become next and the day they come', () => {
    expect(nextBoss(1)).toEqual({ kind: 'pale_stag', night: STAG_NIGHT });
    expect(nextBoss(STAG_NIGHT)!.kind).toBe('pale_stag');
    expect(nextBoss(STAG_NIGHT + 1)).toEqual({ kind: 'root_brute', night: RUN_MAX_DAYS });
    expect(nextBoss(RUN_MAX_DAYS + 1)).toBeNull();
    const met = Array.from({ length: RUN_MAX_DAYS }, (_, i) => i + 1).filter((done) => meetBoss(done));
    expect(met).toEqual([1, STAG_NIGHT - 1, STAG_NIGHT, RUN_MAX_DAYS - 1]);
  });
});

describe('unlock cadence', () => {
  it('opens maps, then modifiers and the Daily, then random maps', () => {
    expect(getUnlocks({ bestDay: 0, totalWins: 0 })).toEqual({ maps: false, modifiers: false, custom: false });
    expect(getUnlocks({ bestDay: 1, totalWins: 0 })).toEqual({ maps: true, modifiers: false, custom: false });
    expect(getUnlocks({ bestDay: 4, totalWins: 0 })).toEqual({ maps: true, modifiers: false, custom: false });
    expect(getUnlocks({ bestDay: 5, totalWins: 0 })).toEqual({ maps: true, modifiers: true, custom: false });
    expect(getUnlocks({ bestDay: 0, totalWins: 1 })).toEqual({ maps: true, modifiers: true, custom: true });
  });

  it('says what a game unlocked once, and what comes next', () => {
    const at = (bestDay: number, totalWins = 0) => getUnlocks({ bestDay, totalWins });
    expect(unlockNews(at(0), at(3))).toBe('Unlocked: 3 more maps.');
    expect(unlockNews(at(3), at(4))).toBeNull();
    expect(unlockNews(at(3), at(6))).toBe('Unlocked: modifiers and the Daily.');
    expect(unlockNews(at(0), at(9, 1))).toBe('Unlocked: 3 more maps, modifiers and the Daily, random maps.');
    expect(nextUnlock(at(3))).toContain('Night 5');
    expect(nextUnlock(at(6))).toContain('Win a game');
    expect(nextUnlock(at(9, 1))).toBeNull();
  });

  it('goes round the menu maps, and from any other map to the first', () => {
    expect(MAPS.map(m => nextMap(m.seed).seed)).toEqual([...MAPS.slice(1), MAPS[0]].map(m => m.seed));
    expect(nextMap(424242)).toBe(MAPS[0]);
  });
});
