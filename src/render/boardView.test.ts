import { describe, expect, it } from 'vitest';
import { GRID_SIZE } from '../game/constants';
import { TrailSim } from '../game/trailSim';
import type { TileNode } from '../game/types';
import {
  getTrailBadgeOffset,
  projectTrailToMapEdge,
  resolveTrailBadgeAnchor,
  TRAIL_BADGE_LEAD_TILES,
} from './boardView';

function makeDryGrid(): TileNode[][] {
  return Array.from({ length: GRID_SIZE }, (_, y) =>
    Array.from({ length: GRID_SIZE }, (_, x) => ({
      gridPos: { x, y },
      tileId: 'empty',
      terrain: 'meadow',
      isCliff: false,
    }) as unknown as TileNode),
  );
}

describe('projectTrailToMapEdge', () => {
  it('stops after the shared lead when the map border is farther away', () => {
    const grid = makeDryGrid();
    const res = projectTrailToMapEdge({ x: 3, y: 6 }, -1, 0, grid);
    expect(res.edgePos).toEqual({ x: 3 - TRAIL_BADGE_LEAD_TILES, y: 6 });
    expect([res.normal.x, res.normal.y, res.normal.z]).toEqual([-1, 0, 0]);
    expect(res.blocked).toBe(false);
    expect(res.reachedEdge).toBe(false);
    expect(res.steps).toBe(TRAIL_BADGE_LEAD_TILES);
    expect(getTrailBadgeOffset(res)).toBe(0);
  });

  it('projects to the map border with edge offset when the border is within the lead', () => {
    const grid = makeDryGrid();
    const res = projectTrailToMapEdge({ x: 2, y: 6 }, -1, 0, grid);
    expect(res.edgePos).toEqual({ x: 0, y: 6 });
    expect(res.reachedEdge).toBe(true);
    expect(res.steps).toBe(2);
    expect(getTrailBadgeOffset(res)).toBe(0.36);
  });

  it('stops at the trailhead when a creek is immediately ahead', () => {
    const grid = makeDryGrid();
    grid[5][2].terrain = 'creek';
    const res = projectTrailToMapEdge({ x: 2, y: 6 }, 0, -1, grid);
    expect(res.edgePos).toEqual({ x: 2, y: 6 });
    expect([res.normal.x, res.normal.y, res.normal.z]).toEqual([0, 0, -1]);
    expect(res.blocked).toBe(true);
    expect(res.steps).toBe(0);
  });

  it('slides the badge onto a dry neighbor when the river is immediately ahead', () => {
    const grid = makeDryGrid();
    grid[5][2].terrain = 'creek';
    const anchor = resolveTrailBadgeAnchor({ x: 2, y: 6 }, 0, -1, grid);
    expect(anchor.pos).toEqual({ x: 3, y: 6 });
    expect(anchor.onSpawnTile).toBe(false);
    expect(grid[anchor.pos.y][anchor.pos.x].terrain).not.toBe('creek');
  });

  it('stops on the last dry tile before a creek several tiles ahead', () => {
    const grid = makeDryGrid();
    grid[8][9].terrain = 'creek';
    const res = projectTrailToMapEdge({ x: 7, y: 8 }, 1, 0, grid);
    expect(res.edgePos).toEqual({ x: 8, y: 8 });
    expect([res.normal.x, res.normal.y, res.normal.z]).toEqual([1, 0, 0]);
    expect(res.blocked).toBe(true);
    expect(res.steps).toBe(1);
    expect(getTrailBadgeOffset(res)).toBe(0);
  });

  it('stops before a cliff or an uncrossed bridge on a creek tile', () => {
    const grid = makeDryGrid();
    grid[3][6].isCliff = true;
    const cliffRes = projectTrailToMapEdge({ x: 6, y: 5 }, 0, -1, grid);
    expect(cliffRes.edgePos).toEqual({ x: 6, y: 4 });
    expect(cliffRes.blocked).toBe(true);

    grid[6][1].terrain = 'creek';
    grid[6][1].tileId = 'bridge';
    const bridgeRes = projectTrailToMapEdge({ x: 3, y: 6 }, -1, 0, grid);
    expect(bridgeRes.edgePos).toEqual({ x: 2, y: 6 });
    expect(bridgeRes.blocked).toBe(true);
  });

  it('never projects across a creek or cliff on real generated maps (seeds 1-50)', () => {
    for (let seed = 1; seed <= 50; seed++) {
      const sim = new TrailSim(seed);
      for (const th of sim.trailheads) {
        const p0 = th.tiles[0];
        const p1 = th.tiles[1] ?? sim.hearthPos;
        const dx = p0.x - p1.x;
        const dy = p0.y - p1.y;
        const res = projectTrailToMapEdge(p0, dx, dy, sim.grid);
        const anchor = resolveTrailBadgeAnchor(p0, dx, dy, sim.grid);
        const total = Math.max(Math.abs(res.edgePos.x - p0.x), Math.abs(res.edgePos.y - p0.y));
        for (let s = 1; s <= total; s++) {
          const gx = p0.x + Math.sign(res.edgePos.x - p0.x) * s;
          const gy = p0.y + Math.sign(res.edgePos.y - p0.y) * s;
          const tile = sim.grid[gy][gx];
          expect(tile.terrain, `seed ${seed} ${th.id} crossed creek at ${gx},${gy}`).not.toBe('creek');
          expect(Boolean(tile.isCliff), `seed ${seed} ${th.id} crossed cliff at ${gx},${gy}`).toBe(false);
        }
        const badgeTile = sim.grid[anchor.pos.y]?.[anchor.pos.x];
        if (badgeTile) {
          expect(badgeTile.terrain, `seed ${seed} ${th.id} badge on creek`).not.toBe('creek');
          expect(Boolean(badgeTile.isCliff), `seed ${seed} ${th.id} badge on cliff`).toBe(false);
        }
        const lead = Math.hypot(anchor.pos.x - p0.x, anchor.pos.y - p0.y);
        expect(lead, `seed ${seed} ${th.id} lead ${lead}`).toBeLessThanOrEqual(TRAIL_BADGE_LEAD_TILES + 0.01);
      }
    }
  });
});
