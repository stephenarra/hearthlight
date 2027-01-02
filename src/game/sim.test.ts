import { describe, expect, it } from 'vitest';
import { GRID_SIZE } from './constants';
import { MAPS, RUN_HAND_SIZE, RUN_MAX_DAYS, RUN_PLAYS_PER_DAY, RUN_STARTING_FIRE_HP } from './rules';
import { Sim } from './sim';
import type { GridPos } from './types';
import type { Card } from './runTypes';
import { MIN_PATH, PATH_PER_DAY } from './rules';

function runNightToEnd(sim: Sim, maxSteps = 2000): void {
  let steps = 0;
  while (sim.phase === 'NIGHT_PHASE' && steps++ < maxSteps) {
    sim.step(0.05);
  }
}

function findDryEmptyTile(sim: Sim, requireLit: boolean): GridPos {
  for (let y = 0; y < GRID_SIZE; y++) {
    for (let x = 0; x < GRID_SIZE; x++) {
      const t = sim.grid[y][x];
      if (
        t.terrain !== 'creek' &&
        !t.isCliff &&
        t.tileId === 'meadow' &&
        t.isConnectedToFire === requireLit
      ) {
        return { x, y };
      }
    }
  }
  throw new Error(`No dry empty tile found with requireLit=${requireLit}`);
}

describe('Sim rules & initialization', () => {
  it('initializes deterministically with one contiguous path and ink/lit separation', () => {
    const a = new Sim(1);
    const b = new Sim(1);
    expect(a.getRunSnapshot().pathheads).toEqual(b.getRunSnapshot().pathheads);
    expect(a.day).toBe(1);
    expect(a.fireHp).toBe(RUN_STARTING_FIRE_HP);

    expect(a.pathheads).toHaveLength(1);
    const [th] = a.pathheads;
    expect(th.tiles.length).toBeGreaterThanOrEqual(MIN_PATH);
    expect(th.tiles.length).toBeLessThanOrEqual(4);
    const last = th.tiles[th.tiles.length - 1];
    expect(Math.abs(last.x - a.firePos.x) + Math.abs(last.y - a.firePos.y)).toBe(1);
    for (let i = 0; i < th.tiles.length - 1; i++) {
      const cur = th.tiles[i];
      const nxt = th.tiles[i + 1];
      expect(Math.abs(cur.x - nxt.x) + Math.abs(cur.y - nxt.y)).toBe(1);
    }
    expect(a.grid.flat().filter((t) => !t.isConnectedToFire).length).toBeGreaterThan(20);
  });


  it('starts every menu map cleanly', () => {
    for (const { seed } of MAPS) {
      const sim = new Sim(seed);
      expect(sim.pathheads).toHaveLength(1);
      expect(sim.handCards).toHaveLength(RUN_HAND_SIZE);
      expect(sim.pathCard?.kind).toBe('path');
      expect(sim.activeCard?.kind).toBe('path');
      expect(sim.isActiveCardUnplaceable()).toBe(false);
      expect(sim.getRunSnapshot().day).toBe(1);
    }
  });


  it('enforces Light = Buildable for towers/patches and link range for lanterns', () => {
    const sim = new Sim(9003);
    const unlit = findDryEmptyTile(sim, false);
    const lit = findDryEmptyTile(sim, true);

    const acornCard = { uid: 't_acorn', kind: 'acorn' as const, name: 'Acorn Tower', shortDesc: '', tileId: 'acorn_tower' as const };
    const lanternCard = { uid: 't_lantern', kind: 'lantern' as const, name: 'Lantern', shortDesc: '', tileId: 'lantern' as const };

    expect(sim.canPlaceCard(unlit, acornCard).valid).toBe(false);
    expect(sim.canPlaceCard(unlit, acornCard).reason).toBe('Too dark. Place in the light');
    expect(sim.canPlaceCard(lit, acornCard).valid).toBe(true);

    // Far corner is outside link range
    const farTile = { x: 0, y: 0 };
    expect(sim.canPlaceCard(farTile, lanternCard).valid).toBe(false);
    expect(sim.canPlaceCard(farTile, lanternCard).reason).toBe('Too far from fire or a Lantern');
  });


  it('gives free Path tiles plus a 4-card hand with 2 plays', () => {
    const sim = new Sim(1);
    expect(sim.pathCard?.kind).toBe('path');
    expect(sim.pathLeft).toBe(PATH_PER_DAY);
    expect(sim.handCards).toHaveLength(RUN_HAND_SIZE);
    expect(sim.playsLeft).toBe(RUN_PLAYS_PER_DAY);
  });

  it('starts pathheads on dry land and rejects bridges on creek bends', () => {
    for (const seed of [1, 2, 6, 14, 20, 44, 9003, 9021]) {
      const sim = new Sim(seed);
      for (const th of sim.pathheads) {
        for (const p of th.tiles) {
          expect(sim.grid[p.y][p.x].terrain, `seed ${seed} pathhead tile (${p.x},${p.y})`).not.toBe('creek');
          expect(sim.grid[p.y][p.x].tileId, `seed ${seed} pathhead tile (${p.x},${p.y})`).not.toBe('bridge');
        }
      }
    }

    // Seed 1's creek bends at (fire+2, fire) with creek to the east and south.
    const sim = new Sim(1);
    const hp = sim.firePos;
    sim.pathheads[0].tiles = [{ x: hp.x + 1, y: hp.y }, { x: hp.x, y: hp.y }];
    sim.grid[hp.y][hp.x + 1].tileId = 'path';
    const card: Card = { uid: 'bend_test', kind: 'path', name: 'Path', shortDesc: '', tileId: 'path' };
    expect(sim.canPlaceCard({ x: hp.x + 2, y: hp.y }, card)).toEqual({
      valid: false,
      code: 'bridge_shape',
      reason: 'Bridge needs a straight creek',
    });
  });

  it('refuses a Bridge next to another Bridge', () => {
    const sim = new Sim(1);
    const hp = sim.firePos;
    sim.grid[hp.y + 2][hp.x - 1].tileId = 'bridge';
    sim.pathheads[0].tiles = [{ x: hp.x, y: hp.y + 1 }, { x: hp.x, y: hp.y }];
    sim.grid[hp.y + 1][hp.x].tileId = 'path';
    for (const [x, y] of [[hp.x, hp.y + 2], [hp.x, hp.y + 1]]) sim.grid[y][x].terrain = 'creek';
    sim.grid[hp.y + 2][hp.x].tileId = 'meadow';
    expect(sim.canPlaceCard({ x: hp.x, y: hp.y + 2 }, sim.pathCard!)).toEqual({
      valid: false,
      code: 'bridge_beside',
      reason: 'No bridges side by side',
    });
  });

  it('names what occupies a taken tile instead of saying Already taken', () => {
    const sim = new Sim(1);
    const lanternCard: Card = { uid: 't_lantern', kind: 'lantern', name: 'Lantern', shortDesc: '', tileId: 'lantern' };
    const spot = findDryEmptyTile(sim, true);
    sim.grid[spot.y][spot.x].tileId = 'acorn_tower';

    expect(sim.canPlaceCard(spot, lanternCard)).toEqual({ valid: false, code: 'taken', reason: 'Acorn Tower' });
    expect(sim.canPlaceCard(spot, sim.pathCard!)).toEqual({ valid: false, code: 'taken', reason: 'Acorn Tower' });
    expect(sim.canPlaceCard(sim.firePos, lanternCard)).toEqual({ valid: false, code: 'taken', reason: 'Fire' });
  });

  it('loses with no defenses and wins on Night 9 with a strong one', () => {
    const finish = (sim: Sim) => {
      while (sim.phase !== 'GAME_OVER' && sim.phase !== 'VICTORY') {
        if (sim.phase === 'DAY_PHASE') sim.ringBell();
        else if (sim.phase === 'NIGHT_PHASE') runNightToEnd(sim);
        else sim.continueFromDawn();
      }
    };
    const loseSim = new Sim(9003);
    finish(loseSim);
    expect(loseSim.phase).toBe('GAME_OVER');
    expect(loseSim.fireHp).toBe(0);

    // Acorn Towers and Beehives in turn on every free tile, all lit, on a map that changes no rule.
    // The path stays short, which is what the Glowroot rewards.
    const winSim = new Sim(1);
    winSim.grid.flat()
      .filter((t) => t.tileId === 'meadow' && t.terrain !== 'creek')
      .forEach((t) => { t.tileId = (t.gridPos.x + t.gridPos.y) % 2 ? 'acorn_tower' : 'beehive'; });
    (winSim as any).isLitForPlanning = () => true;
    winSim.relicAwake = 'root';
    finish(winSim);
    expect(winSim.phase, `Lost on day ${winSim.day}`).toBe('VICTORY');
    expect(winSim.day).toBe(RUN_MAX_DAYS);
    expect(winSim.fireHp).toBeGreaterThan(0);
  });

});
