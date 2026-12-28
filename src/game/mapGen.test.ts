import { describe, expect, it } from 'vitest';
import { CARDINAL_DIRS, isInBounds } from './constants';
import { generateMap } from './mapGen';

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
