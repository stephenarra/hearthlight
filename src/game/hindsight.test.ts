import { describe, expect, it } from 'vitest';
import { GRID_SIZE } from './constants';
import { findHindsight, rewindTo } from './hindsight';
import { newCheckpoint, nightEntry, playAction, replayCheckpoint, type Checkpoint } from './journal';
import { RUN_DEFAULT_SEEDS, getEnemyFireDamage } from './rules';
import { Sim } from './sim';
import type { WeavePlan } from './weave';

const leak = (plan: WeavePlan) => plan.falls.reduce((n, f) => n + (f.at ? 0 : f.count * getEnemyFireDamage(f.kind)), 0);

/** A careless player: every card goes on the first tile that takes it. */
function carelessRun(seed: number): { sim: Sim; lost: Checkpoint } {
  const sim = new Sim(seed); sim.startGame(seed);
  const log = newCheckpoint(sim);
  while (sim.phase === 'DAY_PHASE') {
    for (let moves = 0; moves < 5 && sim.activeCard; moves++) {
      const pos = Array.from({ length: GRID_SIZE ** 2 }, (_, i) => ({ x: i % GRID_SIZE, y: Math.floor(i / GRID_SIZE) })).find((p) => sim.canPlaceCard(p, sim.activeCard!).valid);
      if (!pos || !playAction(sim, { type: 'tile', pos })) break;
      log.entries.push({ type: 'tile', pos });
    }
    sim.ringBell();
    while ((sim.phase as string) === 'NIGHT_PHASE') sim.step(0.05);
    log.entries.push(nightEntry(sim));
    if ((sim.phase as string) === 'DAWN_PHASE') { sim.continueFromDawn(); log.entries.push({ type: 'dawn', reward: null }); }
  }
  return { sim, lost: { ...log, day: sim.day } };
}

describe('looking back on a lost run', () => {
  it.each(RUN_DEFAULT_SEEDS.map((m) => [m.label, m.seed] as const))('%s: names plays the real game agrees with', (_, seed) => {
    const { sim: end, lost } = carelessRun(seed);
    expect(end.phase).toBe('GAME_OVER');
    const { day, plays } = findHindsight(lost);
    expect(plays).not.toBeNull();

    const earlier = rewindTo(lost, day), sim = new Sim(seed);
    expect(replayCheckpoint(sim, earlier)).toBe(true);
    expect([sim.phase, sim.day, earlier.retries]).toEqual(['DAY_PHASE', day, 1]);

    // Lay the same path, then play what was suggested.
    const real = new Sim(seed); replayCheckpoint(real, earlier);
    for (const entry of lost.entries.slice(earlier.entries.length)) {
      if (entry.type === 'night') break;
      if (entry.type !== 'tile') continue;
      if (real.activeCard?.kind === 'path') expect(playAction(sim, entry)).toBe(true);
      playAction(real, entry);
    }
    for (const { kind, pos } of plays!) {
      sim.selectCard(sim.handCards.find((c) => c.kind === kind)!.uid);
      expect(sim.handleTileLeftClick(pos), `${kind} at ${pos.x},${pos.y}`).toBe(true);
    }
    expect(leak(sim.planWeave())).toBeLessThan(leak(real.planWeave()));
    // A retry must be worth taking: the Fire lives through that night.
    expect(leak(sim.planWeave())).toBeLessThan(sim.fireHp);
  });

  it('only sends the player back to a morning with a night they can live through', () => {
    for (let seed = 100; seed < 140; seed++) {
      const { sim: end, lost } = carelessRun(seed);
      if (end.phase !== 'GAME_OVER') continue;
      const { day, plays, text } = findHindsight(lost);
      const sim = new Sim(seed);
      expect(replayCheckpoint(sim, rewindTo(lost, day))).toBe(true);
      if (!plays) { expect(text).toContain('Try a different path'); continue; }
      for (const entry of lost.entries.slice(rewindTo(lost, day).entries.length)) {
        if (entry.type === 'night' || entry.type !== 'tile' || sim.activeCard?.kind !== 'path') break;
        playAction(sim, entry);
      }
      for (const { kind, pos } of plays) { sim.selectCard(sim.handCards.find((c) => c.kind === kind)!.uid); sim.handleTileLeftClick(pos); }
      expect(leak(sim.planWeave()), `seed ${seed}: ${text}`).toBeLessThan(sim.fireHp);
    }
  });
});
