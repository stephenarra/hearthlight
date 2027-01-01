import { describe, expect, it } from 'vitest';
import { GRID_SIZE } from '../game/constants';
import { Sim } from '../game/sim';
import type { TileNode } from '../game/types';
import * as THREE from 'three';
import {
  clampCamera, fitBoard, getArrowWidth, getDefaultCamera, getDistanceForTilePixels, getEdgeArrows, getMinTilePixels, getTilePixels, getWheelZoomFactor, toGroundCamera, showPoints, MAX_TILE_PX, DESKTOP_MIN_TILE_PX, getBoardViewport, getPathBadgeOffset, projectPathToMapEdge, resolvePathBadgeAnchor, PATH_BADGE_LEAD_TILES,
} from './boardView';

function makeDryGrid(): TileNode[][] {
  return Array.from({ length: GRID_SIZE }, (_, y) =>
    Array.from({ length: GRID_SIZE }, (_, x) => ({
      gridPos: { x, y },
      tileId: 'meadow',
      terrain: 'meadow',
      isCliff: false,
    }) as unknown as TileNode),
  );
}

describe('projectPathToMapEdge', () => {
  it('stops after the shared lead when the map border is farther away', () => {
    const grid = makeDryGrid();
    const res = projectPathToMapEdge({ x: 3, y: 6 }, -1, 0, grid);
    expect(res.edgePos).toEqual({ x: 3 - PATH_BADGE_LEAD_TILES, y: 6 });
    expect([res.normal.x, res.normal.y, res.normal.z]).toEqual([-1, 0, 0]);
    expect(res.blocked).toBe(false);
    expect(res.reachedEdge).toBe(false);
    expect(res.steps).toBe(PATH_BADGE_LEAD_TILES);
    expect(getPathBadgeOffset(res)).toBe(0);
  });

  it('projects to the map border with edge offset when the border is within the lead', () => {
    const grid = makeDryGrid();
    const res = projectPathToMapEdge({ x: 2, y: 6 }, -1, 0, grid);
    expect(res.edgePos).toEqual({ x: 0, y: 6 });
    expect(res.reachedEdge).toBe(true);
    expect(res.steps).toBe(2);
    expect(getPathBadgeOffset(res)).toBe(0.36);
  });

  it('stops at the pathhead when a creek is immediately ahead', () => {
    const grid = makeDryGrid();
    grid[5][2].terrain = 'creek';
    const res = projectPathToMapEdge({ x: 2, y: 6 }, 0, -1, grid);
    expect(res.edgePos).toEqual({ x: 2, y: 6 });
    expect([res.normal.x, res.normal.y, res.normal.z]).toEqual([0, 0, -1]);
    expect(res.blocked).toBe(true);
    expect(res.steps).toBe(0);
  });

  it('slides the badge onto a dry neighbor when the river is immediately ahead', () => {
    const grid = makeDryGrid();
    grid[5][2].terrain = 'creek';
    const anchor = resolvePathBadgeAnchor({ x: 2, y: 6 }, 0, -1, grid);
    expect(anchor.pos).toEqual({ x: 3, y: 6 });
    expect(anchor.onSpawnTile).toBe(false);
    expect(grid[anchor.pos.y][anchor.pos.x].terrain).not.toBe('creek');
  });

  it('stops on the last dry tile before a creek several tiles ahead', () => {
    const grid = makeDryGrid();
    grid[8][9].terrain = 'creek';
    const res = projectPathToMapEdge({ x: 7, y: 8 }, 1, 0, grid);
    expect(res.edgePos).toEqual({ x: 8, y: 8 });
    expect([res.normal.x, res.normal.y, res.normal.z]).toEqual([1, 0, 0]);
    expect(res.blocked).toBe(true);
    expect(res.steps).toBe(1);
    expect(getPathBadgeOffset(res)).toBe(0);
  });

  it('stops before a cliff or an uncrossed bridge on a creek tile', () => {
    const grid = makeDryGrid();
    grid[3][6].isCliff = true;
    const cliffRes = projectPathToMapEdge({ x: 6, y: 5 }, 0, -1, grid);
    expect(cliffRes.edgePos).toEqual({ x: 6, y: 4 });
    expect(cliffRes.blocked).toBe(true);

    grid[6][1].terrain = 'creek';
    grid[6][1].tileId = 'bridge';
    const bridgeRes = projectPathToMapEdge({ x: 3, y: 6 }, -1, 0, grid);
    expect(bridgeRes.edgePos).toEqual({ x: 2, y: 6 });
    expect(bridgeRes.blocked).toBe(true);
  });

  it('never projects across a creek or cliff on real generated maps (seeds 1-50)', () => {
    for (let seed = 1; seed <= 50; seed++) {
      const sim = new Sim(seed);
      for (const th of sim.pathheads) {
        const p0 = th.tiles[0];
        const p1 = th.tiles[1] ?? sim.firePos;
        const dx = p0.x - p1.x;
        const dy = p0.y - p1.y;
        const res = projectPathToMapEdge(p0, dx, dy, sim.grid);
        const anchor = resolvePathBadgeAnchor(p0, dx, dy, sim.grid);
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
        expect(lead, `seed ${seed} ${th.id} lead ${lead}`).toBeLessThanOrEqual(PATH_BADGE_LEAD_TILES + 0.01);
      }
    }
  });
});

describe('board space around the HUD', () => {
  function hud(boxes: Record<string, Partial<DOMRect>>) {
    return {
      querySelector: (selector: string) => boxes[selector] && ({ getBoundingClientRect: () => boxes[selector] }),
    } as unknown as ParentNode;
  }

  it('keeps playable tiles above the hand on a phone', () => {
    const viewport = getBoardViewport(390, 844, hud({
      '.hud-top-bar': { bottom: 101 },
      '.hud-day-dock': { top: 536 },
    }));
    expect(viewport.top).toBeGreaterThan(101);
    expect(844 - viewport.bottom).toBeLessThan(536);
    expect(viewport.left).toBe(viewport.right);
  });

  it('reclaims the landscape hand area when night begins', () => {
    const day = getBoardViewport(844, 390, hud({ '.hud-day-dock': { left: 490 } }));
    const night = getBoardViewport(844, 390, hud({ '.hud-night-bar': { top: 310 } }));
    expect(844 - day.right).toBeLessThan(490);
    expect(day.bottom).toBeLessThan(night.bottom);
    expect(390 - night.bottom).toBeLessThan(310);
    expect(night.left).toBe(night.right);
  });
});

describe('camera framing', () => {
  it('slides a zoomed-in view only as far as the spots to press need', () => {
    const look = new THREE.Vector3(0.34, 0.56, 0.42).normalize();
    const viewport = { top: 120, bottom: 200, left: 8, right: 8 };
    const view = { x: 0, z: 0, distance: 20 };
    const show = (x: number, z: number) => showPoints(view, [new THREE.Vector3(x, 0, z)], look, 32, 320, 568, viewport);
    expect(show(0, 0).x).toBeCloseTo(0);
    expect(show(0, 0).z).toBeCloseTo(0);
    const moved = show(6, 6);
    expect(moved.distance).toBe(view.distance);
    expect(moved.x + moved.z).toBeGreaterThan(0);
    expect(moved.x + moved.z).toBeLessThan(12);
    // Once in view, it stays put
    const again = showPoints(moved, [new THREE.Vector3(6, 0, 6)], look, 32, 320, 568, viewport);
    expect(again.x).toBeCloseTo(moved.x);
    expect(again.z).toBeCloseTo(moved.z);
  });

  const direction = new THREE.Vector3(0.34, 0.56, 0.42).normalize();


  it('holds the same picture when the fit is restated on the ground', () => {
    const viewport = { top: 80, bottom: 150, left: 20, right: 20 };
    const points = [new THREE.Vector3(-3, 0, -2), new THREE.Vector3(3, 1.5, 4)];
    const fit = fitBoard(points, direction, 26, 1280, 800, viewport);
    const ground = toGroundCamera(fit, direction);
    const eye = fit.target.clone().addScaledVector(direction, fit.distance);
    const moved = new THREE.Vector3(ground.x, 0.12, ground.z).addScaledVector(direction, ground.distance);
    expect(moved.distanceTo(eye)).toBeLessThan(1e-6);
  });

  it('limits zoom by tile size and keeps crowded boards playable', () => {
    const closest = getDistanceForTilePixels(MAX_TILE_PX, direction, 26, 800);
    expect(getTilePixels(closest, direction, 26, 800)).toBeCloseTo(MAX_TILE_PX);
    const far = { x: 2, z: 1, distance: 60 };
    const room = { top: 100, bottom: 200, left: 9, right: 9 };
    const desktop = getDefaultCamera(far, direction, 26, 800, getMinTilePixels(1280, 800, room, true));
    expect(getTilePixels(desktop.distance, direction, 26, 800)).toBeCloseTo(DESKTOP_MIN_TILE_PX);
    expect(desktop.x).toBe(2);
    const phonePixels = getMinTilePixels(390, 844, room, true);
    const phone = getDefaultCamera(far, direction, 26, 844, phonePixels);
    expect(getTilePixels(phone.distance, direction, 26, 844)).toBeCloseTo(phonePixels);
    // Big enough to tap by day, and a wider look at night
    expect(phonePixels).toBeGreaterThan(44);
    expect(getMinTilePixels(390, 844, room, false)).toBeLessThan(phonePixels);
    expect([phone.x, phone.z]).toEqual([2, 1]);
    const near = { x: 2, z: 1, distance: 12 };
    expect(getDefaultCamera(near, direction, 26, 800, getMinTilePixels(1280, 800, room, true))).toBe(near);
    expect(clampCamera({ x: 40, z: -40, distance: 1 }, 10, 60)).toEqual({ x: 7.5, z: -7.5, distance: 10 });
  });

  it('scales wheel zoom with the scroll distance', () => {
    expect(getWheelZoomFactor(4)).toBeGreaterThan(1);
    expect(getWheelZoomFactor(4)).toBeLessThan(getWheelZoomFactor(100));
    expect(getWheelZoomFactor(-100)).toBeCloseTo(1 / getWheelZoomFactor(100));
    expect(getWheelZoomFactor(3, 1)).toBeCloseTo(getWheelZoomFactor(48));
    expect(getWheelZoomFactor(10, 0, true)).toBeGreaterThan(getWheelZoomFactor(10));
  });

  it('points at off-screen raiders without stacking markers on each other or the buttons', () => {
    const area = { left: 10, top: 100, right: 390, bottom: 600 };
    const figure = (kind: 'raccoon' | 'weasel', x: number, y: number) => ({ kind, count: 2, x, y, worldX: 0, worldZ: 0 });
    expect(getEdgeArrows([figure('raccoon', 200, 300)], area)).toEqual([]);
    const merged = getEdgeArrows([figure('raccoon', -200, 350), figure('raccoon', -210, 355), figure('weasel', -220, 360)], area, true);
    expect(merged).toHaveLength(1);
    expect(merged[0].enemies).toEqual([{ kind: 'raccoon', count: 4 }, { kind: 'weasel', count: 2 }]);
    expect(merged[0].x - getArrowWidth(2, true) / 2).toBeGreaterThanOrEqual(area.left);
    const buttons = { left: 330, top: 280, right: 380, bottom: 420 };
    const [beside] = getEdgeArrows([figure('raccoon', 900, 350)], area, true, buttons);
    expect(beside.x + getArrowWidth(1, true) / 2).toBeLessThanOrEqual(buttons.left);
  });
});

it('never shows more than four edge arrows', () => {
  const area = { left: 0, top: 0, right: 1200, bottom: 800 };
  const figures = [[-100, 100], [-100, 700], [1300, 100], [1300, 700], [600, -100], [600, 900]]
    .map(([x, y]) => ({ kind: 'weasel' as const, count: 1, x, y, worldX: 0, worldZ: 0 }));
  const arrows = getEdgeArrows(figures, area);
  expect(arrows.length).toBeLessThanOrEqual(4);
  expect(arrows.flatMap(a => a.enemies).reduce((n, e) => n + e.count, 0)).toBe(6);
});
