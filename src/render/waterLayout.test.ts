import { describe, expect, it } from 'vitest';
import { generateMap } from '../game/mapGen';
import { traceWaterLayout } from './waterLayout';

describe('diorama water layout', () => {
  it.each([1, 6, 14])('keeps the creek continuous on seed %i', (seed) => {
    const { grid, creekTiles } = generateMap(seed);
    const { paths } = traceWaterLayout(grid);
    expect(paths).toHaveLength(1);
    expect(new Set(paths[0].cells)).toEqual(new Set(creekTiles));
    expect(paths[0]).toMatchObject({ extendStart: true, extendEnd: true });
  });

  it('connects the delta tributary to the main river and extends it off the map', () => {
    const { grid, creekTiles } = generateMap(12);
    const { paths, junctions } = traceWaterLayout(grid);
    expect(paths).toHaveLength(2);
    expect(new Set(paths.flatMap(({ cells }) => cells))).toEqual(new Set(creekTiles));
    expect(junctions).toEqual(new Set([{ x: 7, y: 9 }]));
    expect(paths[0].cells).toContainEqual({ x: 7, y: 9 });
    expect(paths[1]).toEqual({
      cells: [{ x: 7, y: 9 }, { x: 7, y: 10 }, { x: 7, y: 11 }],
      extendStart: false,
      extendEnd: true,
    });
  });

  it('connects both former pond bridges to the same edge-to-edge river', () => {
    const { grid, creekTiles, mapArchetype } = generateMap(6);
    const { paths } = traceWaterLayout(grid);
    expect(mapArchetype).toBe('winding_creek');
    expect(paths).toHaveLength(1);
    const [river] = paths;
    expect(new Set(river.cells)).toEqual(new Set(creekTiles));
    expect(river.cells[0]).toEqual({ x: 3, y: 0 });
    expect(river.cells.at(-1)).toEqual({ x: 11, y: 8 });
    expect(river.cells.filter(({ x, y }) => grid[y][x].tileId === 'bridge')).toEqual([
      { x: 4, y: 4 }, { x: 7, y: 8 },
    ]);
  });
});
