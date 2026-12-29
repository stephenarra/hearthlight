import { describe, expect, it } from 'vitest';
import { HEARTH_POS, gridToWorld, worldToGrid } from '../game/constants';
import { generateMap } from '../game/mapGen';
import { HEARTH_PROP_OFFSET, getCottagePlacement, getSquadStandingPoint, getStructureGathering, getVillageFootpaths, structureClearance } from './villageLayout';

describe('village presentation', () => {
  it('places squads beside a lantern and separates squads sharing its tile', () => {
    const { grid } = generateMap(1);
    const lantern = grid.flat().find((tile) => tile.tileId === 'lantern_post')!;
    const pos = { ...lantern.gridPos };
    const origin = gridToWorld(pos.x, pos.y);
    const first = getSquadStandingPoint(grid, pos, []);
    const second = getSquadStandingPoint(grid, pos, [first]);

    for (const point of [first, second]) {
      expect(Math.hypot(point.x - origin.x, point.z - origin.z)).toBeGreaterThanOrEqual(
        structureClearance(lantern) - 0.001,
      );
      const ground = worldToGrid(point.x, point.z);
      expect(grid[ground.y][ground.x].terrain).not.toBe('creek');
    }
    expect(Math.hypot(first.x - second.x, first.z - second.z)).toBeGreaterThan(0.5);
    expect(pos).toEqual(lantern.gridPos);
  });

  it('fits a lantern gathering inside the logical tile and gives a second squad its own spots', () => {
    const { grid } = generateMap(1);
    const lantern = grid.flat().find((tile) => tile.tileId === 'lantern_post')!;
    const first = getStructureGathering(grid, lantern, []);
    const second = getStructureGathering(grid, lantern, first.members);

    for (const point of [...first.members, ...second.members]) {
      expect(worldToGrid(point.x, point.z)).toEqual(lantern.gridPos);
    }
    for (const point of first.members) {
      for (const other of second.members) {
        expect(Math.hypot(point.x - other.x, point.z - other.z)).toBeGreaterThan(0.25);
      }
    }
  });

  it('keeps a hearth squad beside the fire and inside the occupied tile', () => {
    const { grid } = generateMap(1);
    const hearth = grid[HEARTH_POS.y][HEARTH_POS.x];
    const world = gridToWorld(HEARTH_POS.x, HEARTH_POS.y);
    const { members } = getStructureGathering(grid, hearth, []);

    for (const point of members) {
      expect(worldToGrid(point.x, point.z)).toEqual(HEARTH_POS);
      const distance = Math.hypot(point.x - world.x - HEARTH_PROP_OFFSET.x, point.z - world.z - HEARTH_PROP_OFFSET.z);
      expect(distance).toBeGreaterThan(0.5);
      expect(distance).toBeLessThan(0.65);
    }
  });

  it('keeps the berry patch entrance clear and stages a lookout apart from the conversation', () => {
    const { grid } = generateMap(1);
    const patch = grid.flat().find((tile) => tile.tileId === 'berry_patch')!;
    const center = gridToWorld(patch.gridPos.x, patch.gridPos.y);
    const { members } = getStructureGathering(grid, patch, []);

    for (const point of members) {
      const x = point.x - center.x;
      const z = point.z - center.z;
      expect(Math.abs(x) < 0.13 && z > 0.30 && z < 0.61).toBe(false);
      expect(Math.hypot(x, z)).toBeGreaterThan(0.37);
    }
    expect(members[2].gesture).toBe(0);
    expect(Math.abs(members[0].facing - members[2].facing)).toBeGreaterThan(0.45);
  });

  it('brings a painted path from a cottage door to the Hearth', () => {
    const { grid } = generateMap(1);
    const cottage = grid.flat().find((tile) => tile.tileId === 'cottage')!;
    const world = gridToWorld(cottage.gridPos.x, cottage.gridPos.y);
    const layout = getCottagePlacement(cottage, grid);
    const paths = getVillageFootpaths(grid, () => 0);
    const doorstep = {
      x: world.x + layout.x + Math.sin(layout.rotation) * 0.37,
      z: world.z + layout.z + Math.cos(layout.rotation) * 0.37,
    };
    const path = paths.find(([start]) => start.x === doorstep.x && start.z === doorstep.z);

    expect(path?.[path.length - 1]).toEqual(gridToWorld(HEARTH_POS.x, HEARTH_POS.y));
  });
});
