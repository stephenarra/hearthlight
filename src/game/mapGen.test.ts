import { describe, expect, it } from 'vitest';
import { CARDINAL_DIRS, FIRE_LIGHT_RADIUS, GRID_SIZE, gridDist, isInBounds, tileKey } from './constants';
import { generateMap } from './mapGen';
import { RUN_DEFAULT_SEEDS } from './rules';
import type { GridPos, MapArchetype, TileNode } from './types';

function countWaterComponents(grid: TileNode[][]): GridPos[][] {
  const visited = new Set<string>();
  const components: GridPos[][] = [];
  for (let y = 0; y < GRID_SIZE; y++) {
    for (let x = 0; x < GRID_SIZE; x++) {
      if (grid[y][x].terrain !== 'creek') continue;
      const startKey = tileKey(x, y);
      if (visited.has(startKey)) continue;
      const comp: GridPos[] = [];
      const queue: GridPos[] = [{ x, y }];
      visited.add(startKey);
      while (queue.length > 0) {
        const cur = queue.shift()!;
        comp.push(cur);
        for (const d of CARDINAL_DIRS) {
          const nx = cur.x + d.x;
          const ny = cur.y + d.y;
          if (!isInBounds(nx, ny)) continue;
          const k = tileKey(nx, ny);
          if (visited.has(k) || grid[ny][nx].terrain !== 'creek') continue;
          visited.add(k);
          queue.push({ x: nx, y: ny });
        }
      }
      components.push(comp);
    }
  }
  return components;
}

function measureDryPocket(grid: TileNode[][], firePos: GridPos): number {
  const visited = new Set<string>([tileKey(firePos.x, firePos.y)]);
  const queue: GridPos[] = [firePos];
  while (queue.length > 0) {
    const cur = queue.shift()!;
    for (const d of CARDINAL_DIRS) {
      const nx = cur.x + d.x;
      const ny = cur.y + d.y;
      if (!isInBounds(nx, ny)) continue;
      const k = tileKey(nx, ny);
      if (visited.has(k)) continue;
      const t = grid[ny][nx];
      if (t.terrain === 'creek' || t.isCliff) continue;
      visited.add(k);
      queue.push({ x: nx, y: ny });
    }
  }
  return visited.size;
}

function countCreekAdjLitByFire(grid: TileNode[][], firePos: GridPos): number {
  let count = 0;
  for (let y = 0; y < GRID_SIZE; y++) {
    for (let x = 0; x < GRID_SIZE; x++) {
      const t = grid[y][x];
      if (t.terrain === 'creek' || t.isCliff) continue;
      if (gridDist({ x, y }, firePos) > FIRE_LIGHT_RADIUS) continue;
      if (CARDINAL_DIRS.some((d) => isInBounds(x + d.x, y + d.y) && grid[y + d.y][x + d.x].terrain === 'creek')) {
        count++;
      }
    }
  }
  return count;
}

const EXPECTED_SEED_ARCHETYPES: Record<number, MapArchetype> = {
  1: 'winding_creek',
  8: 'winding_creek',
  6: 'winding_creek',
  12: 'forked_river',
  14: 'high_hill',
  2: 'corner_refuge',
  9021: 'twin_bridges',
  9003: 'open_clearing',
  701: 'twin_isles',
  702: 'stone_gorge',
  703: 'ancient_causeway',
  704: 'mire_pools',
  705: 'third_path',
};

describe('generated landmark placement', () => {
  it('keeps bridge approaches clear across map seeds', () => {
    for (let seed = 0; seed < 2000; seed++) {
      const { grid, landmarks } = generateMap(seed);
      for (const landmark of landmarks) {
        const { x, y } = landmark.gridPos;
        for (const dir of CARDINAL_DIRS) {
          const nx = x + dir.x;
          const ny = y + dir.y;
          if (isInBounds(nx, ny)) {
            expect(grid[ny][nx].tileId, `seed ${seed}, ${landmark.landmarkId} at ${x},${y}`).not.toBe('bridge');
          }
        }
        expect(grid[y][x].terrain, `seed ${seed}`).not.toBe('creek');
      }
    }
  });
});

describe('map archetypes and default seeds', () => {
  it('maps all 11 RUN_DEFAULT_SEEDS deterministically to clean 12x12 boards covering all 11 archetypes', () => {
    const seenArchetypes = new Set<MapArchetype>();
    expect(RUN_DEFAULT_SEEDS).toHaveLength(11);

    for (const entry of RUN_DEFAULT_SEEDS) {
      const m = generateMap(entry.seed);
      expect(m.grid).toHaveLength(GRID_SIZE);
      for (const row of m.grid) expect(row).toHaveLength(GRID_SIZE);
      expect(m.mapArchetype).toBe(EXPECTED_SEED_ARCHETYPES[entry.seed]);
      expect(m.grid[m.firePos.y][m.firePos.x].tileId).toBe('fire');
      expect(m.grid[m.firePos.y][m.firePos.x].terrain).not.toBe('creek');
      expect(m.landmarks).toHaveLength(3);
      for (const lm of m.landmarks) expect(lm.isLit).toBe(false);
      seenArchetypes.add(m.mapArchetype);
    }

    expect(seenArchetypes.size).toBe(11);
  });

  it('gives corner_refuge a roomier dry pocket and >= 2 lit creek-adjacent tiles', () => {
    const { grid, firePos } = generateMap(2);
    expect(measureDryPocket(grid, firePos)).toBeGreaterThanOrEqual(45);
    expect(countCreekAdjLitByFire(grid, firePos)).toBeGreaterThanOrEqual(2);
  });

  it('trims forked_river creek count and keeps lit creek-adjacent tiles balanced', () => {
    const { grid, firePos, creekTiles } = generateMap(12);
    expect(creekTiles.length).toBeLessThanOrEqual(22);
    expect(countCreekAdjLitByFire(grid, firePos)).toBeLessThanOrEqual(5);
    expect(countCreekAdjLitByFire(grid, firePos)).toBeGreaterThanOrEqual(3);
  });

  it('builds ancient_causeway with neutral wilderness flagstone road tiles', () => {
    const { grid, landmarks, firePos } = generateMap(703);
    let causewayCount = 0;
    for (let y = 0; y < GRID_SIZE; y++) {
      for (let x = 0; x < GRID_SIZE; x++) {
        const t = grid[y][x];
        if (!t.isCauseway) continue;
        causewayCount++;
        expect(t.terrain).toBe('wilderness');
        expect(t.elevation).toBe(0.12);
        expect(t.tileId).not.toBe('fire');
        expect(x === firePos.x && y === firePos.y).toBe(false);
        expect(t.landmarkId).toBeUndefined();
      }
    }
    expect(causewayCount).toBeGreaterThanOrEqual(10);
    for (const lm of landmarks) {
      expect(grid[lm.gridPos.y][lm.gridPos.x].isCauseway).toBeFalsy();
    }
  });

  it('preserves scattered interior ponds on mire_pools', () => {
    const { grid } = generateMap(704);
    const ponds = countWaterComponents(grid);
    expect(ponds.length).toBeGreaterThanOrEqual(3);
    for (const pond of ponds) {
      for (const p of pond) {
        expect(p.x).toBeGreaterThan(0);
        expect(p.x).toBeLessThan(GRID_SIZE - 1);
        expect(p.y).toBeGreaterThan(0);
        expect(p.y).toBeLessThan(GRID_SIZE - 1);
      }
    }
  });

  it('keeps 2 distinct water bands and skips auto-bridging on twin_isles', () => {
    const { grid } = generateMap(701);
    const bands = countWaterComponents(grid);
    expect(bands).toHaveLength(2);

    let bridgeCount = 0;
    for (let y = 0; y < GRID_SIZE; y++) {
      for (let x = 0; x < GRID_SIZE; x++) {
        if (grid[y][x].tileId === 'bridge') bridgeCount++;
      }
    }
    expect(bridgeCount).toBe(2);
  });

  it('carves twin cliff corridors on stone_gorge', () => {
    const { grid } = generateMap(702);
    let cliffs = 0;
    for (let y = 0; y < GRID_SIZE; y++) {
      for (let x = 0; x < GRID_SIZE; x++) {
        if (grid[y][x].isCliff) cliffs++;
      }
    }
    expect(cliffs).toBeGreaterThanOrEqual(12);
  });

  it('leaves open woodland rays on at least 3 sides of Fire on third_path', () => {
    const { grid, firePos } = generateMap(705);
    let openSides = 0;
    for (const dir of CARDINAL_DIRS) {
      let clearSteps = 0;
      for (let step = 1; step <= 4; step++) {
        const nx = firePos.x + dir.x * step;
        const ny = firePos.y + dir.y * step;
        if (!isInBounds(nx, ny)) break;
        const t = grid[ny][nx];
        if (t.terrain === 'creek' || t.isCliff) break;
        clearSteps++;
      }
      if (clearSteps >= 4) openSides++;
    }
    expect(openSides).toBeGreaterThanOrEqual(3);
  });
});
