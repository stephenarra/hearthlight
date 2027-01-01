import { describe, expect, it } from 'vitest';
import { RUN_DEFAULT_SEEDS, getEnemyName } from './rules';
import { Sim } from './sim';
import type { GridPos } from './types';

function spawn(sim: Sim, kind: string, pos: GridPos, pathheadIndex = 0) {
  (sim as any).spawnEnemy({ time: 0, kind, pathheadIndex, edge: 'west', spawnPos: pos, path: [pos] });
  return sim.enemies[sim.enemies.length - 1];
}

describe('run pacing', () => {
  it('always deals an Acorn Tower on Day 1', () => {
    for (const { seed } of RUN_DEFAULT_SEEDS) {
      expect(new Sim(seed).handCards.some(c => c.kind === 'acorn')).toBe(true);
    }
  });

  it('previews what a tower would do before it is placed', () => {
    const sim = new Sim(12);
    // Lay today's path first, bending it past the Fire's light, so a tower can cover more than one tile.
    while (sim.pathCard) {
      sim.selectCard(sim.pathCard.uid);
      const near = (p: GridPos) => Math.hypot(p.x - sim.firePos.x, p.y - sim.firePos.y);
      const next = sim.grid.flat().map(t => t.gridPos)
        .filter(p => sim.canPlaceCard(p, sim.pathCard!).valid).sort((a, b) => near(a) - near(b))[0];
      expect(sim.placeActiveCardAt(next)).toBe(true);
    }
    const tower = sim.handCards.find(c => c.kind === 'acorn')!;
    sim.selectCard(tower.uid);
    const before = sim.planWeave().damage;
    const spot = sim.grid.flat().map(t => t.gridPos)
      .find(p => sim.canPlaceCard(p, tower).valid && sim.getTowerWaveForecast('acorn_tower', p).routes.length > 0)!;
    sim.setHoveredTile(spot);
    expect(sim.hoverInfo?.valid).toBe(true);
    expect(sim.weavePlan.damage).toBeGreaterThan(before);
    expect(sim.weavePlan.hits.length).toBeGreaterThan(0);
    expect(sim.hoverInfo?.hints.length).toBeGreaterThan(0);
    expect(sim.getTowerWaveForecast('acorn_tower', spot).routes).toHaveLength(1);
    // Looking is not building.
    sim.setHoveredTile(null);
    expect(sim.weavePlan.damage).toBe(before);
  });

  it('sends no raiders while the dark is still coming in', () => {
    const sim = new Sim(12);
    expect(sim.ringBell()).toBe(true);
    for (let i = 0; i < 100; i++) sim.step(0.05, true);
    expect(sim.enemies).toHaveLength(0);
    expect(sim.nightStep.count).toBe(0);
    expect(sim.nightFactor).toBeGreaterThan(0.98);
    while (!sim.enemies.length && sim.nightStep.count < 200) sim.step(0.05);
    expect(sim.enemies.length).toBeGreaterThan(0);
  });

  it('says how much health a boss had left when the Fire went out', () => {
    const lose = (share: number) => {
      const sim = new Sim(1);
      (sim as any).beginDay(5);
      expect(sim.ringBell()).toBe(true);
      (sim as any).pendingSpawns = [];
      sim.fireHp = 1;
      const boss = spawn(sim, 'briarback_boss', sim.firePos);
      boss.hp = boss.maxHp * share;
      boss.pathIndex = boss.path.length;
      while (sim.phase === 'NIGHT_PHASE') sim.step(0.05);
      expect(sim.phase).toBe('GAME_OVER');
      return sim.bossHealthLeft;
    };
    expect(lose(0.114)).toBe(`${getEnemyName('briarback_boss')} had 12% health left.`);
    expect(new Sim(1).bossHealthLeft).toBe('');
  });
});
