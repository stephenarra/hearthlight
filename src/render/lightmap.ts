import * as THREE from 'three';
import type { LightSource } from '../game/types';

export const LIGHTMAP_SIZE = 128;
export const LIGHTMAP_WORLD_HALF = 12.0; // Covers world XZ in [-12, +12]

interface BloomRipple {
  x: number;
  z: number;
  age: number;
  duration: number;
  maxRadius: number;
}

/**
 * Baked 128×128 RGBA light & watercolor-bloom field updated on CPU once per frame.
 * Replaces the expensive MAX_LIGHTS=32 GLSL loop with a single texture fetch per pixel,
 * massively improving mobile GPU performance while adding animated wet-paint ripples.
 *
 * Channel packing:
 *   R — Watercolor paintFactor (0 = bare dip-pen sketch, 1 = full watercolor wash)
 *   G — Warm amber gouache bounce / lantern candle pool
 *   B — Transient wet-bloom ripple ring intensity (when lights ignite or tiles drop)
 *   A — 255
 */
export class LightMapField {
  public readonly texture: THREE.DataTexture;
  public readonly data: Uint8Array<ArrayBuffer>;
  private ripples: BloomRipple[] = [];

  constructor() {
    this.data = new Uint8Array(new ArrayBuffer(LIGHTMAP_SIZE * LIGHTMAP_SIZE * 4));
    for (let i = 3; i < this.data.length; i += 4) {
      this.data[i] = 255;
    }
    this.texture = new THREE.DataTexture(
      this.data,
      LIGHTMAP_SIZE,
      LIGHTMAP_SIZE,
      THREE.RGBAFormat
    );
    this.texture.colorSpace = THREE.NoColorSpace;
    this.texture.wrapS = THREE.ClampToEdgeWrapping;
    this.texture.wrapT = THREE.ClampToEdgeWrapping;
    this.texture.magFilter = THREE.LinearFilter;
    this.texture.minFilter = THREE.LinearFilter;
    this.texture.generateMipmaps = false;
    this.texture.needsUpdate = true;
  }

  /** Trigger an expanding wet-pigment ripple wave at world coordinates (wx, wz). */
  public triggerRipple(wx: number, wz: number, maxRadius = 3.0, duration = 0.85): void {
    this.ripples.push({ x: wx, z: wz, age: 0, duration, maxRadius });
    if (this.ripples.length > 8) {
      this.ripples.shift();
    }
  }

  /** Update light pool & ripple channels using tight bounding boxes (very fast on mobile). */
  public update(lights: LightSource[], time: number, realDt: number): void {
    const size = LIGHTMAP_SIZE;
    const half = LIGHTMAP_WORLD_HALF;
    const worldSpan = half * 2;
    const invSpan = 1 / worldSpan;
    const step = worldSpan / size;
    const data = this.data;

    // Clear RGB quickly; keep A = 255
    for (let i = 0; i < data.length; i += 4) {
      data[i] = 0;
      data[i + 1] = 0;
      data[i + 2] = 0;
    }

    // Stamp each light source with soft painterly falloff and gentle candle flicker
    for (let li = 0; li < lights.length; li++) {
      const l = lights[li];
      const rBase = l.radius * l.intensity;
      if (rBase <= 0.01) continue;

      const reach = rBase * 1.18 + 0.35;
      const minX = Math.max(0, Math.floor((l.x - reach + half) * invSpan * size));
      const maxX = Math.min(size - 1, Math.ceil((l.x + reach + half) * invSpan * size));
      const minZ = Math.max(0, Math.floor((l.z - reach + half) * invSpan * size));
      const maxZ = Math.min(size - 1, Math.ceil((l.z + reach + half) * invSpan * size));

      const flicker =
        0.94 +
        0.042 * Math.sin(time * 6.8 + l.x * 3.1 + l.z * 2.3) +
        0.022 * Math.sin(time * 12.7 + l.x * 5.3 - l.z * 4.1);
      const innerStart = Math.max(0, rBase - 0.92);
      const outerEnd = rBase + 0.22;
      const rangeInv = 1 / Math.max(0.05, outerEnd - innerStart);
      const bounceInv = 1 / Math.max(0.05, rBase * 1.12);

      for (let gz = minZ; gz <= maxZ; gz++) {
        const wz = -half + (gz + 0.5) * step;
        const dz = wz - l.z;
        const dzSq = dz * dz;
        const rowOffset = gz * size * 4;

        for (let gx = minX; gx <= maxX; gx++) {
          const wx = -half + (gx + 0.5) * step;
          const dx = wx - l.x;
          const dist = Math.sqrt(dx * dx + dzSq);
          if (dist >= reach) continue;

          // Smooth Hermite paintFactor (max across overlapping pools)
          const tPaint = Math.max(0, Math.min(1, (dist - innerStart) * rangeInv));
          const paint = 1 - tPaint * tPaint * (3 - 2 * tPaint);
          const paintByte = Math.round(paint * 255);

          // Additive soft amber lantern pool
          const tBounce = Math.max(0, Math.min(1, dist * bounceInv));
          const inner = 1 - tBounce * tBounce * (3 - 2 * tBounce);
          const bounceAdd = Math.round(inner * inner * flicker * 165);

          const idx = rowOffset + gx * 4;
          if (paintByte > data[idx]) {
            data[idx] = paintByte;
          }
          const nextG = data[idx + 1] + bounceAdd;
          data[idx + 1] = nextG > 255 ? 255 : nextG;
        }
      }
    }

    // Advance & stamp expanding wet-edge bloom ripples
    for (let ri = this.ripples.length - 1; ri >= 0; ri--) {
      const rp = this.ripples[ri];
      rp.age += Math.max(0, realDt);
      if (rp.age >= rp.duration) {
        this.ripples.splice(ri, 1);
        continue;
      }
      const p = rp.age / rp.duration;
      const eased = 1 - (1 - p) * (1 - p);
      const radius = eased * rp.maxRadius;
      const bandWidth = 0.65;
      const strength = (1 - p) * (1 - p);
      const reach = radius + bandWidth;

      const minX = Math.max(0, Math.floor((rp.x - reach + half) * invSpan * size));
      const maxX = Math.min(size - 1, Math.ceil((rp.x + reach + half) * invSpan * size));
      const minZ = Math.max(0, Math.floor((rp.z - reach + half) * invSpan * size));
      const maxZ = Math.min(size - 1, Math.ceil((rp.z + reach + half) * invSpan * size));

      for (let gz = minZ; gz <= maxZ; gz++) {
        const wz = -half + (gz + 0.5) * step;
        const dz = wz - rp.z;
        const dzSq = dz * dz;
        const rowOffset = gz * size * 4;

        for (let gx = minX; gx <= maxX; gx++) {
          const wx = -half + (gx + 0.5) * step;
          const dx = wx - rp.x;
          const dist = Math.sqrt(dx * dx + dzSq);
          const diff = Math.abs(dist - radius);
          if (diff >= bandWidth) continue;
          const wave = 1 - diff / bandWidth;
          const addB = Math.round(wave * wave * strength * 220);
          const idx = rowOffset + gx * 4 + 2;
          const nextB = data[idx] + addB;
          data[idx] = nextB > 255 ? 255 : nextB;
        }
      }
    }

    this.texture.needsUpdate = true;
  }

  public dispose(): void {
    this.texture.dispose();
  }
}
