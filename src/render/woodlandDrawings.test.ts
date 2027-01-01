import { describe, expect, it } from 'vitest';
import { placeDrawings } from './woodlandDrawings';

const rng = (seed: number) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;

describe('hidden woodland drawings', () => {
  const corners = Array.from({ length: 121 }, (_, i) => ({ x: i % 11, z: Math.floor(i / 11) }));
  it('stay put for the same map, keep apart, and use every kind before repeating', () => {
    const a = placeDrawings(rng(5), corners, 5);
    expect(placeDrawings(rng(5), corners, 5)).toEqual(a);
    expect(new Set(a.map((p) => p.kind)).size).toBe(a.length);
    for (const p of a) for (const q of a) if (p !== q) expect(Math.hypot(p.x - q.x, p.z - q.z)).toBeGreaterThanOrEqual(2.2);
  });
});
