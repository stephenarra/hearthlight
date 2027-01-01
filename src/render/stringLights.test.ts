import { describe, expect, it } from 'vitest';
import { FIRE_POS, LINK_RANGE, gridDist } from '../game/constants';
import { recomputeNetwork } from '../game/network';
import { Sim } from '../game/sim';
import { stringsFor } from './stringLights';

describe('string lights', () => {
  it('gives every Lantern one string back to the Fire, and never moves an old one', () => {
    for (const seed of [14, 1, 12, 9003]) {
      const sim = new Sim();
      sim.startGame(seed);
      const { grid } = sim;
      const lights = [FIRE_POS];
      let links: typeof sim.links = [];
      let before: string[] = [];
      for (let n = 1; n <= 8; n++) {
        const spots = grid.flat().filter((t) => t.tileId === 'meadow' && lights.some((l) => gridDist(l, t.gridPos) <= LINK_RANGE));
        const spot = spots[(seed + n * 7) % spots.length];
        Object.assign(spot, { tileId: 'lantern', placedAtTime: n });
        lights.push(spot.gridPos);
        links = recomputeNetwork(grid, links, n).links;
        const strings = stringsFor(links, grid);
        expect(strings).toHaveLength(n);
        for (const r of strings) expect(gridDist(r.from, r.to)).toBeLessThanOrEqual(LINK_RANGE + 0.01);
        const ids = strings.map((r) => r.id);
        for (const id of before) expect(ids).toContain(id);
        before = ids;
      }
    }
  });
});
