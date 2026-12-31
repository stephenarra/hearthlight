import { describe, expect, it } from 'vitest';
import { RUN_MOLE_SURFACE_TILES } from './constants';
import { getLossAdvice } from './lossAdvice';
import type { Breach } from './runTypes';
import { Sim } from './sim';
import type { EnemyKind, GridPos, TileKind } from './types';

function board(): Sim {
  const sim = new Sim(1);
  sim.pickRunRule('empty_path');
  sim.phase = 'DAWN_PHASE';
  return sim;
}

function breach(sim: Sim, kind: EnemyKind, pathNumber: number | null): Breach {
  const path = pathNumber === null ? [{ x: 0, y: sim.firePos.y }, sim.firePos] : [...sim.pathheads[pathNumber - 1].tiles, sim.firePos];
  return { kind, pathNumber, damage: 1, path, lastCovered: null, healthLeft: 1 };
}

/** Puts a working building on the first open spot that satisfies `wanted`. */
function build(sim: Sim, tileId: Extract<TileKind, 'acorn_tower' | 'beehive'>, wanted: (pos: GridPos) => boolean): boolean {
  const paths = sim.pathheads.flatMap((th) => th.tiles);
  for (const tile of sim.grid.flat()) {
    if (tile.tileId !== 'meadow' || tile.isCliff || paths.some((p) => p.x === tile.gridPos.x && p.y === tile.gridPos.y)) continue;
    if (!wanted(tile.gridPos)) continue;
    tile.tileId = tileId;
    tile.isConnectedToFire = true;
    return true;
  }
  return false;
}

describe('loss advice', () => {
  it('says nothing when the Fire was not hit or the day is still being planned', () => {
    const sim = board();
    expect(getLossAdvice(sim)).toBeNull();
    sim.breaches = [breach(sim, 'weasel', 1)];
    sim.phase = 'DAY_PHASE';
    expect(getLossAdvice(sim)).toBeNull();
  });

  it('reports an uncovered path and only offers a tower that can be built', () => {
    const sim = board();
    sim.breaches = [1, 2, 3].map(() => breach(sim, 'weasel', 1));
    const advice = getLossAdvice(sim)!;
    expect(advice.hits).toEqual(['3 Weasels got through on Path 1.']);
    expect(advice.suggestion).toMatch(/^3 Weasels got through on Path 1\. No tower covers Path 1\./);
    if (advice.suggestion!.includes('Acorn Tower')) {
      const route = sim.pathheads[0].tiles;
      expect(build(sim, 'acorn_tower', (pos) => sim.isPlanningPointLit(pos) && sim.getTowerCoverage('acorn_tower', pos)
        .some((p) => route.some((q) => q.x === p.x && q.y === p.y)))).toBe(true);
    }
  });

  it('never claims a path is uncovered once towers cover all of it', () => {
    const sim = board();
    // Great Swarm lets one Beehive reach every lit tile.
    sim.runRule = 'great_swarm';
    for (const p of sim.pathheads[0].tiles) {
      sim.grid[p.y][p.x].isConnectedToFire = true;
      sim.grid[p.y][p.x].baseLightRadius = 1;
    }
    expect(build(sim, 'beehive', () => true)).toBe(true);
    sim.breaches = [breach(sim, 'weasel', 1)];
    expect(getLossAdvice(sim)!.suggestion ?? '').not.toContain('No tower');
  });

  it('suggests a Beehive for Crows only when there is none', () => {
    const sim = board();
    sim.breaches = [breach(sim, 'crow', null), breach(sim, 'crow', null)];
    expect(getLossAdvice(sim)!.suggestion).toBe('2 Crows reached the Fire. A Beehive stings Crows first. Build one near their way in.');
    expect(build(sim, 'beehive', (pos) => sim.isPlanningPointLit(pos) && Math.hypot(pos.x - sim.firePos.x, pos.y - sim.firePos.y) < 2)).toBe(true);
    expect(getLossAdvice(sim)!.suggestion).not.toContain('A Beehive stings');
  });

  it('only talks about the surfaced stretch for Moles', () => {
    const sim = board();
    const head = sim.pathheads[0];
    head.tiles = Array.from({ length: RUN_MOLE_SURFACE_TILES + 2 }, (_, i) => ({ x: head.tiles[0].x, y: i }));
    sim.breaches = [breach(sim, 'mole', 1)];
    expect(getLossAdvice(sim)!.suggestion).toContain(`No tower covers the last ${RUN_MOLE_SURFACE_TILES} tiles.`);
  });

  it('gives no advice about a minor leak while the main one has none', () => {
    const sim = board();
    // Flyers that cannot be traced to a route have nothing provable to say.
    const unknown = { ...breach(sim, 'weasel', 1), pathNumber: 9, damage: 5 };
    sim.breaches = [unknown, breach(sim, 'weasel', 1)];
    expect(getLossAdvice(sim)!.suggestion).toBeNull();
  });

  it('copes with raider kinds it does not know', () => {
    const sim = board();
    sim.breaches = [breach(sim, 'newt' as EnemyKind, 1)];
    expect(getLossAdvice(sim)!.hits).toEqual(['1 Newt got through on Path 1.']);
  });

  it('words defeat advice for next time', () => {
    const sim = board();
    sim.phase = 'GAME_OVER';
    sim.breaches = [breach(sim, 'crow', null)];
    expect(getLossAdvice(sim)!.suggestion).toContain('next time');
  });
});
