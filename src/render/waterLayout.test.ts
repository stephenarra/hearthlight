import { describe, expect, it } from 'vitest';
import { generateMap } from '../game/mapGen';
import { traceWaterLayout } from './waterLayout';

describe('diorama water layout', () => {
  it.each([1, 7, 12])('keeps the creek continuous on seed %i', (seed) => {
    const { grid, creekTiles } = generateMap(seed);
    const { paths, ponds } = traceWaterLayout(grid);
    expect(ponds).toHaveLength(0);
    expect(paths).toHaveLength(1);
    expect(new Set(paths[0].cells)).toEqual(new Set(creekTiles));
    expect(paths[0]).toMatchObject({ extendStart: true, extendEnd: true });
  });

  it('connects the delta tributary to the main river and extends it off the map', () => {
    const { grid, creekTiles } = generateMap(6);
    const { paths, junctions } = traceWaterLayout(grid);
    expect(paths).toHaveLength(2);
    expect(new Set(paths.flatMap(({ cells }) => cells))).toEqual(new Set(creekTiles));
    expect(junctions).toEqual(new Set([{ x: 6, y: 8 }]));
    expect(paths[0].cells).toContainEqual({ x: 6, y: 8 });
    expect(paths[1]).toEqual({
      cells: [{ x: 6, y: 8 }, { x: 6, y: 9 }],
      extendStart: false,
      extendEnd: true,
    });
  });

  it('keeps both inland ponds separate and includes the water under both bridges', () => {
    const { grid, creekTiles } = generateMap(4);
    const { paths, ponds } = traceWaterLayout(grid);
    expect(paths).toHaveLength(0);
    expect(ponds).toHaveLength(2);
    expect(ponds.map(({ cells }) => cells.length)).toEqual([6, 6]);
    expect(new Set(ponds.flatMap(({ cells }) => cells))).toEqual(new Set(creekTiles));
    for (const pond of ponds) {
      expect(pond.cells.filter(({ x, y }) => grid[y][x].tileId === 'bridge')).toHaveLength(1);
    }
  });
});
