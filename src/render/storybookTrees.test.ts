import { describe, expect, it } from 'vitest';
import { GRID_SIZE } from '../game/constants';
import { BUILDING_VARIANTS, buildingVariant, createTree, type WoodlandKind } from './storybookTrees';
import type { PainterlyUniforms } from './shaders/painterlyShader';

const shared = {} as PainterlyUniforms;
const shape = (kind: WoodlandKind, v: number) => createTree(shared, kind, v, 1).geometry;

describe('buildings', () => {
  for (const kind of ['acorn_tower', 'beehive', 'lantern_post', 'hearth', 'bridge'] as const) {
    it(`${kind}: every one is different, and keeps to its tile`, () => {
      const seen = new Set<string>();
      for (let v = 0; v < BUILDING_VARIANTS; v++) {
        const at = shape(kind, v).attributes.position.array as Float32Array;
        expect(at.every(Number.isFinite)).toBe(true);
        let far = 0, high = 0;
        for (let i = 0; i < at.length; i += 3) { far = Math.max(far, Math.abs(at[i]), Math.abs(at[i + 2])); high = Math.max(high, at[i + 1]); }
        expect(far).toBeLessThan(0.68);
        expect(high).toBeLessThan(1.5);
        seen.add(Array.from(at, (n) => n.toFixed(3)).join());
      }
      expect(seen.size).toBe(BUILDING_VARIANTS);
    });
  }

  it('never puts the same one on two tiles that touch', () => {
    for (let y = 0; y < GRID_SIZE; y++) for (let x = 0; x < GRID_SIZE; x++) {
      for (const [dx, dy] of [[1, 0], [0, 1], [1, 1], [1, -1]]) expect(buildingVariant(x + dx, y + dy + 1)).not.toBe(buildingVariant(x, y + 1));
    }
  });
});
