import { describe, expect, it } from 'vitest';
import { BOSS_SPECS, DEFAULT_BOSSES, MAPS, PATH_PER_DAY, RELICS, RUN_MAX_DAYS, SPECIAL_RAIDER_FROM, nextBoss, upcomingBoss, getUnlocks, nextMap, nextUnlock, unlockNews } from '../game/rules';
import { Sim } from '../game/sim';
import { getTip } from './tips';

function playSelectedCard(sim: Sim) {
  const tile = sim.grid.flat().find(t => !sim.canLiftPath(t.gridPos) && sim.canPlaceCard(t.gridPos, sim.activeCard!).valid);
  expect(tile).toBeDefined();
  expect(sim.handleTileLeftClick(tile!.gridPos)).toBe(true);
}

describe('daily tips', () => {
  it('opens Day 1 with the Fire/light spotlight, then steps cleanly through 1 -> 2 -> 3', () => {
    const sim = new Sim(MAPS[0].seed);
    expect(getTip(sim.getRunSnapshot())).toMatchObject({ id: 'w-fire', spotlight: 'fire', fireIcon: true });
    expect(getTip(sim.getRunSnapshot(), ['w-fire'])?.step).toBe(1);
    for (let i = 0; i < PATH_PER_DAY; i++) playSelectedCard(sim);
    expect(getTip(sim.getRunSnapshot(), ['w-fire'])?.step).toBe(2);
    const weapon = sim.handCards.find(c => c.kind === 'acorn' || c.kind === 'hive')!;
    sim.selectCard(weapon.uid);
    const spot = sim.grid.flat().map(t => t.gridPos).find(p => {
      const check = new Sim(MAPS[0].seed);
      for (let i = 0; i < PATH_PER_DAY; i++) playSelectedCard(check);
      check.selectCard(check.handCards.find(c => c.kind === 'acorn' || c.kind === 'hive')!.uid);
      if (!check.canPlaceCard(p, check.activeCard!).valid) return false;
      check.handleTileLeftClick(p);
      return check.previewHits().hits.some(h => h.hits.some(x => x.kind === 'acorn' || x.kind === 'hive'));
    })!;
    expect(sim.handleTileLeftClick(spot)).toBe(true);
    expect(getTip(sim.getRunSnapshot(), ['w-fire'])?.step).toBe(3);
    expect(getTip(sim.getRunSnapshot(), ['w-fire', 'w-start'])).toBeNull();
    expect(getTip(sim.getRunSnapshot(), ['w-start'])).toBeNull();
  });

  it.each(MAPS.flatMap((m) => ([null, 'bees', 'thorn'] as const).map((modifier) => [`${m.label} (${modifier ?? 'none'})`, m.seed, modifier] as const)))(
    '%s: only high-signal first-time tips fire and never repeat',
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
        expect(tip.id).not.toMatch(/^w-(modifier|mix|lift|view|ground|hit)/);
        if (day === SPECIAL_RAIDER_FROM) expect(tip.id).toBe(`w-${snap.runRaider}`);
        if (tip.id === `w-${snap.runRaider}`) expect(tip.spotlight).toBe(snap.runRaider);
        if (tip.id === 'w-relic') expect(tip.spotlight).toBe('relics');
        seen.push(tip.id);
      }
      expect(seen.indexOf('w-relic')).toBe(1);
      expect(seen.indexOf(`w-${snap.runRaider}`)).toBe(2);
      const relicTip = getTip({ ...snap, day: 2 }, ['w-start']);
      expect(relicTip?.id).toBe('w-relic');
      expect(relicTip?.items).toEqual(snap.relics.map((r) => ({
        picture: r.kind,
        name: RELICS[r.kind].name,
        text: RELICS[r.kind].text,
      })));
      // Once seen, neither relics nor the special raider repeat.
      expect(getTip({ ...snap, day: 2 }, seen)).toBeNull();
      expect(getTip({ ...snap, day: SPECIAL_RAIDER_FROM }, seen)).toBeNull();
    },
  );
});

describe('boss schedule and tips', () => {
  it('only raises a tip banner on the boss night itself', () => {
    const [first, second] = DEFAULT_BOSSES;
    expect(nextBoss(1)).toEqual({ ...first, alert: 'far' });
    expect(upcomingBoss(1)).toBeNull();
    expect(upcomingBoss(first.night - 2)).toBeNull();
    expect(upcomingBoss(first.night - 1)).toEqual({ ...first, alert: 'tomorrow' });
    expect(upcomingBoss(first.night)).toEqual({ ...first, alert: 'tonight' });
    expect(upcomingBoss(first.night + 1)).toBeNull();
    expect(nextBoss(first.night + 1)).toEqual({ ...second, alert: 'far' });
    expect(upcomingBoss(second.night - 1)).toEqual({ ...second, alert: 'tomorrow' });
    expect(upcomingBoss(second.night)).toEqual({ ...second, alert: 'tonight' });
    expect(nextBoss(RUN_MAX_DAYS + 1)).toBeNull();
    expect(upcomingBoss(RUN_MAX_DAYS + 1)).toBeNull();

    const sim = new Sim(MAPS[0].seed);
    sim.forceModifier = 'none';
    sim.startGame(MAPS[0].seed);
    const snap = sim.getRunSnapshot();
    const seen = ['w-start', `w-${snap.runRaider}`, 'w-relic'];
    expect(getTip({ ...snap, day: first.night - 2 }, seen)).toBeNull();
    expect(getTip({ ...snap, day: first.night - 1 }, seen)).toBeNull();
    expect(getTip({ ...snap, day: first.night }, seen)).toMatchObject({
      id: `w-boss-${first.kind}`,
      spotlight: first.kind,
      pictures: [first.kind],
      text: expect.stringContaining(BOSS_SPECS[first.kind].plan),
    });
    expect(getTip({ ...snap, day: first.night }, seen)?.text).toMatch(/tonight\./);
    expect(getTip({ ...snap, day: second.night - 2 }, seen)).toBeNull();
    expect(getTip({ ...snap, day: second.night - 1 }, seen)).toBeNull();
    expect(getTip({ ...snap, day: second.night }, seen)).toMatchObject({
      id: `w-boss-${second.kind}`,
      spotlight: second.kind,
      pictures: [second.kind],
      text: expect.stringContaining(BOSS_SPECS[second.kind].plan),
    });
  });

  it('retires global rule lecture banners on normal days', () => {
    const sim = new Sim(MAPS[0].seed);
    sim.forceModifier = 'bees';
    sim.startGame(MAPS[0].seed);
    const snap = sim.getRunSnapshot();
    const seen = ['w-start', 'w-relic', `w-${snap.runRaider}`];
    for (const day of [2, 4, 6, 7, 8]) {
      expect(getTip({ ...snap, day }, seen)).toBeNull();
    }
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
    expect(unlockNews(at(3), at(6))).toBe('Unlocked: extra rules and the Daily.');
    expect(unlockNews(at(0), at(9, 1))).toBe('Unlocked: 3 more maps, extra rules and the Daily, random maps.');
    expect(nextUnlock(at(3))).toContain('Night 5');
    expect(nextUnlock(at(6))).toContain('Win a game');
    expect(nextUnlock(at(9, 1))).toBeNull();
  });

  it('goes round the menu maps, and from any other map to the first', () => {
    expect(MAPS.map(m => nextMap(m.seed).seed)).toEqual([...MAPS.slice(1), MAPS[0]].map(m => m.seed));
    expect(nextMap(424242)).toBe(MAPS[0]);
  });
});
