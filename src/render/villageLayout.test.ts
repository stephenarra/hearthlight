import { describe, expect, it } from 'vitest';
import { FIRE_POS, gridToWorld, worldToGrid } from '../game/constants';
import { generateMap } from '../game/mapGen';
import { FIRE_PROP_OFFSET, getSquadStandingPoint, getStructureGathering, structureClearance } from './villageLayout';

describe('village presentation', () => {
  it('places squads beside a lantern and separates squads sharing its tile', () => {
    const { grid } = generateMap(1);
    const lantern = grid.flat().find((tile) => tile.tileId === 'lantern')!;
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
    const lantern = grid.flat().find((tile) => tile.tileId === 'lantern')!;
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

  it('keeps a fire squad beside the fire and inside the occupied tile', () => {
    const { grid } = generateMap(1);
    const fire = grid[FIRE_POS.y][FIRE_POS.x];
    const world = gridToWorld(FIRE_POS.x, FIRE_POS.y);
    const { members } = getStructureGathering(grid, fire, []);

    for (const point of members) {
      expect(worldToGrid(point.x, point.z)).toEqual(FIRE_POS);
      const distance = Math.hypot(point.x - world.x - FIRE_PROP_OFFSET.x, point.z - world.z - FIRE_PROP_OFFSET.z);
      expect(distance).toBeGreaterThan(0.5);
      expect(distance).toBeLessThan(0.65);
    }
  });
});
