import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { AnimalMotion, footSwing, onRoad } from './animalMotion';

const path = [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }, { x: 1, y: 2 }, { x: 0, y: 2 }];

describe('walking the drawn road', () => {
  it('follows bends without a jump in place or direction', () => {
    let last: ReturnType<typeof onRoad> | null = null;
    for (let next = 1; next < path.length; next++) {
      const a = path[next - 1], b = path[next];
      for (let t = 0; t < 1; t += 0.02) {
        const at = onRoad({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }, path, next, Math.atan2(b.x - a.x, b.y - a.y));
        if (last) {
          expect(Math.hypot(at.x - last.x, at.y - last.y)).toBeLessThan(0.03);
          expect(Math.abs(Math.sin(at.facing - last.facing))).toBeLessThan(0.05);
        }
        last = at;
      }
    }
  });
  it('leaves straight road alone', () => {
    expect(onRoad({ x: 1, y: 1.2 }, path, 3, 0)).toEqual({ x: 1, y: 1.2, facing: 0 });
  });
});

describe('steps', () => {
  it('moves a planted foot evenly backwards', () => {
    const gaps = [0.1, 0.2, 0.3].map((p) => footSwing(p + 0.1, 0.5, 0.6).angle - footSwing(p, 0.5, 0.6).angle);
    for (const g of gaps) expect(g).toBeCloseTo(gaps[0]);
    expect(footSwing(0.2, 0.5, 0.6).lift).toBe(0);
  });
  it('only steps while the animal is covering ground', () => {
    const leg = new THREE.Object3D();
    const motion = new AnimalMotion('raccoon', { ANIM_leg_L: leg }, 0.1);
    let x = 0;
    const run = (speed: number, frames: number) => {
      const seen: number[] = [];
      for (let i = 0; i < frames; i++) {
        x += speed / 60;
        motion.restore();
        motion.apply({ dt: 1 / 60, time: i / 60, x, z: 0, facing: Math.PI / 2 });
        seen.push(leg.rotation.x);
      }
      return Math.max(...seen) - Math.min(...seen);
    };
    expect(run(2, 60)).toBeGreaterThan(1);
    run(0, 60);
    expect(run(0, 60)).toBeLessThan(0.01);
  });
});
