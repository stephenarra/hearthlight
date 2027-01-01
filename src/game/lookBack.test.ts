import { describe, expect, it } from 'vitest';
import { GRID_SIZE } from './constants';
import { RUN_DEFAULT_SEEDS } from './rules';
import { Sim } from './sim';

const tiles = Array.from({ length: GRID_SIZE ** 2 }, (_, i) => ({ x: i % GRID_SIZE, y: Math.floor(i / GRID_SIZE) }));
let idle = 0;

describe('looking back at a night', () => {
  it.each(RUN_DEFAULT_SEEDS.map((m) => [m.label, m.seed] as const))('%s: agrees with what happened', (_, seed) => {
    const sim = new Sim(seed); sim.startGame(seed);
    const stopped = new Set<boolean>();
    while (sim.phase === 'DAY_PHASE') {
      for (let moves = 0; moves < 5 && sim.activeCard; moves++) {
        const pos = tiles.find((p) => sim.canPlaceCard(p, sim.activeCard!).valid);
        if (!pos || !sim.handleTileLeftClick(pos)) break;
      }
      // Starting the night with a card held over the board must not count that card
      sim.setHoveredTile(tiles.find((p) => sim.activeCard && sim.canPlaceCard(p, sim.activeCard).valid) ?? null);
      expect(sim.lookBack('weasel')).toBeNull();
      sim.ringBell();
      const took = new Map<string, number>();
      while ((sim.phase as string) === 'NIGHT_PHASE') {
        sim.step(0.05);
        for (const e of sim.enemies) took.set(e.kind, Math.max(took.get(e.kind) ?? 0, e.maxHp - e.hp));
      }
      for (const fall of sim.weavePlan.falls) {
        const back = sim.lookBack(fall.kind)!;
        const through = sim.breaches.filter((b) => b.kind === fall.kind);
        if (back.stopped) expect(through).toEqual([]);
        if (through.length) expect(back.short).toBeGreaterThan(0);
        const sum = back.hits.flatMap((h) => h.hits).reduce((n, h) => n + h.damage, 0);
        if (back.stopped) expect(sum).toBeGreaterThanOrEqual(fall.hp);
        else {
          expect(sum).toBe(fall.damage);
          for (const b of through) expect(Math.round((1 - b.healthLeft) * fall.hp)).toBe(sum);
        }
        stopped.add(!!back.stopped); idle += back.idle.length;
        for (const { pos } of back.idle) expect(back.hits.some((h) => h.hits.some((x) => x.from.x === pos.x && x.from.y === pos.y))).toBe(false);
      }
      expect(sim.getRunSnapshot().hitNobody).toBe(sim.lookBack(sim.weavePlan.falls[0].kind)!.idle.length);
      if ((sim.phase as string) === 'DAWN_PHASE') sim.continueFromDawn();
    }
    expect(stopped.has(false)).toBe(true);
  });

  it('met buildings that hit nobody along the way', () => expect(idle).toBeGreaterThan(0));
});
