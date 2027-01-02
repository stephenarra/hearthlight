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

const stillPicture = (): boolean =>
  typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * Baked 128×128 RGBA light & watercolor-bloom field updated on CPU once per frame.
 * Replaces the expensive MAX_LIGHTS=32 GLSL loop with a single texture fetch per pixel,
 * massively improving mobile GPU performance while adding animated wet-paint ripples.
 *
 * Channel packing:
 *   R — Watercolor paintFactor (0 = bare dip-pen sketch, 1 = full watercolor wash)
 *   G — Warm amber gouache bounce / lantern candle pool
 *   B — Transient wet-bloom ripple ring intensity (when lights ignite or tiles drop)
 *   A — 128 at rest, above where paint is arriving, below where ink is coming back
 */
export class LightMapField {
  public readonly texture: THREE.DataTexture;
  public readonly data: Uint8Array<ArrayBuffer>;
  private readonly data32: Uint32Array<ArrayBuffer>;
  private ripples: BloomRipple[] = [];
  /** How far each light's pigment has soaked out so far. Null until the first picture is laid down. */
  private washes: { x: number; z: number; r: number }[] | null = null;
  private was = new Uint8Array(LIGHTMAP_SIZE * LIGHTMAP_SIZE);
  private readonly wet = new Float32Array(LIGHTMAP_SIZE * LIGHTMAP_SIZE);
  private settled = false;
  private lastKey = '';
  private lastSoakMoving = true;
  private lastWetActive = true;

  constructor() {
    const buffer = new ArrayBuffer(LIGHTMAP_SIZE * LIGHTMAP_SIZE * 4);
    this.data = new Uint8Array(buffer);
    this.data32 = new Uint32Array(buffer);
    this.data32.fill(0xff000000);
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

  /** Wet pigment runs out from a new light and slows as it dries. Only the picture lags; the rules never do. */
  private soak(lights: LightSource[], dt: number): { x: number; z: number; r: number }[] {
    // Two lights can share a spot (a won run paints out from the Fire), so each wash is claimed once
    const before = this.washes && [...this.washes];
    const step = 1 - Math.exp(-dt * 1.9);
    const ebb = Math.exp(-dt * 1.5);
    const next = lights.map((l) => {
      const target = l.radius * l.intensity;
      if (!before || dt <= 0) return { x: l.x, z: l.z, r: target };
      const at = before.findIndex((w) => Math.hypot(w.x - l.x, w.z - l.z) < 0.5);
      const was = at < 0 ? undefined : before.splice(at, 1)[0];
      const from = was ? was.r : Math.min(0.35, target);
      const r = from >= target ? target + (from - target) * ebb : Math.min(target, from + (target - from) * step + dt * 0.12);
      return { x: l.x, z: l.z, r };
    });
    // A light that goes out does not vanish: the ink closes in on it from the edge
    if (before && dt > 0) {
      for (const w of before) {
        const r = w.r * Math.exp(-dt * 0.55) - dt * 1.15;
        if (r > 0.05) next.push({ x: w.x, z: w.z, r });
      }
    }
    this.washes = next;
    return next;
  }

  /** Update light pool & ripple channels using tight bounding boxes (very fast on mobile). */
  public update(
    lights: LightSource[], time: number, realDt: number,
    preview?: Pick<LightSource, 'x' | 'z' | 'radius'>,
    darkSpots: readonly { x: number; z: number; strength?: number }[] = [],
    flicker = true,
  ): void {
    // Build lightweight state key so steady daytime frames skip rasterization and GPU upload.
    let key = preview ? `p${preview.x.toFixed(2)},${preview.z.toFixed(2)},${preview.radius.toFixed(2)}|` : '|';
    for (let i = 0; i < lights.length; i++) {
      const l = lights[i];
      key += `${l.x.toFixed(2)},${l.z.toFixed(2)},${(l.radius * l.intensity).toFixed(2)};`;
    }
    if (darkSpots.length > 0) {
      key += '|d';
      for (let i = 0; i < darkSpots.length; i++) {
        const s = darkSpots[i];
        key += `${s.x.toFixed(2)},${s.z.toFixed(2)},${(s.strength ?? 1).toFixed(2)};`;
      }
    }
    if (
      this.settled &&
      !flicker &&
      !this.lastSoakMoving &&
      !this.lastWetActive &&
      this.ripples.length === 0 &&
      key === this.lastKey
    ) {
      return;
    }
    this.lastKey = key;

    const size = LIGHTMAP_SIZE;
    const half = LIGHTMAP_WORLD_HALF;
    const worldSpan = half * 2;
    const invSpan = 1 / worldSpan;
    const step = worldSpan / size;
    const invStepSize = invSpan * size;
    const data = this.data;
    const rowStride = size * 4;
    const worldStart = -half + 0.5 * step;

    // Clear RGB in one native memset; keep A = 255 (little-endian RGBA)
    this.data32.fill(0xff000000);

    const soaked = this.soak(lights, stillPicture() ? 0 : realDt);
    let soakMoving = false;
    for (let i = 0; i < lights.length; i++) {
      if (i >= soaked.length || Math.abs(soaked[i].r - lights[i].radius * lights[i].intensity) > 0.01) {
        soakMoving = true;
        break;
      }
    }
    if (soaked.length !== lights.length) soakMoving = true;
    this.lastSoakMoving = soakMoving;

    // Stamp each light source with soft painterly falloff and gentle candle flicker
    const count = soaked.length + (preview ? 1 : 0);
    for (let li = 0; li < count; li++) {
      const isPreview = li === soaked.length;
      const l = isPreview ? preview! : soaked[li];
      // Dilute the pigment, keeping the radius and existing pools intact.
      const pigment = isPreview ? 108 : 255;
      const rBase = isPreview ? preview!.radius : soaked[li].r;
      if (rBase <= 0.01) continue;

      const outerEnd = rBase + 0.84;
      const reach = Math.max(rBase * 1.18 + 0.35, outerEnd + 0.14);
      const reachSq = reach * reach;
      const lx = l.x;
      const lz = l.z;
      const minX = Math.max(0, Math.floor((lx - reach + half) * invStepSize));
      const maxX = Math.min(size - 1, Math.ceil((lx + reach + half) * invStepSize));
      const minZ = Math.max(0, Math.floor((lz - reach + half) * invStepSize));
      const maxZ = Math.min(size - 1, Math.ceil((lz + reach + half) * invStepSize));

      const flicker =
        (0.94 +
          0.042 * Math.sin(time * 6.8 + lx * 3.1 + lz * 2.3) +
          0.022 * Math.sin(time * 12.7 + lx * 5.3 - lz * 4.1)) *
        165;
      const innerStart = Math.max(0, rBase - 0.86);
      const rangeInv = 1 / Math.max(0.05, outerEnd - innerStart);
      const bounceInv = 1 / Math.max(0.05, rBase * 1.12);
      const startWx = worldStart + minX * step;

      for (let gz = minZ; gz <= maxZ; gz++) {
        const dz = worldStart + gz * step - lz;
        const dzSq = dz * dz;
        const maxDxSq = reachSq - dzSq;
        if (maxDxSq <= 0) continue;
        let idx = gz * rowStride + minX * 4;
        let dx = startWx - lx;

        for (let gx = minX; gx <= maxX; gx++, idx += 4, dx += step) {
          const distSq = dx * dx + dzSq;
          if (distSq >= reachSq) continue;

          const dist = Math.sqrt(distSq);

          // Smooth Hermite paintFactor (max across overlapping pools)
          let tPaint = (dist - innerStart) * rangeInv;
          if (tPaint <= 0) {
            if (data[idx] < pigment) data[idx] = pigment;
          } else if (tPaint < 1) {
            const paint = 1 - tPaint * tPaint * (3 - 2 * tPaint);
            const paintByte = (paint * pigment + 0.5) | 0;
            if (paintByte > data[idx]) {
              data[idx] = paintByte;
            }
          }

          // Additive soft amber lantern pool
          const tBounce = dist * bounceInv;
          if (!isPreview && tBounce < 1) {
            const inner = 1 - tBounce * tBounce * (3 - 2 * tBounce);
            const innerSq = inner * inner;
            const bounceAdd = (innerSq * flicker + 0.5) | 0;
            const nextG = data[idx + 1] + bounceAdd;
            data[idx + 1] = nextG > 255 ? 255 : nextG;
          }
        }
      }
    }

    // Ground that raiders darkened loses its colour, back to bare ink.
    for (const spot of darkSpots) {
      const reach = 0.86;
      const core = 0.42;
      const minX = Math.max(0, Math.floor((spot.x - reach + half) * invStepSize));
      const maxX = Math.min(size - 1, Math.ceil((spot.x + reach + half) * invStepSize));
      const minZ = Math.max(0, Math.floor((spot.z - reach + half) * invStepSize));
      const maxZ = Math.min(size - 1, Math.ceil((spot.z + reach + half) * invStepSize));
      for (let gz = minZ; gz <= maxZ; gz++) for (let gx = minX; gx <= maxX; gx++) {
        const d = Math.hypot(worldStart + gx * step - spot.x, worldStart + gz * step - spot.z);
        const keep = 1 - (spot.strength ?? 1) * (1 - Math.min(1, Math.max(0, (d - core) / (reach - core))));
        const idx = gz * rowStride + gx * 4;
        data[idx] = data[idx] * keep;
        data[idx + 1] = data[idx + 1] * keep;
      }
    }

    // Advance & stamp expanding wet-edge bloom ripples
    const dt = realDt > 0 ? realDt : 0;
    for (let ri = this.ripples.length - 1; ri >= 0; ri--) {
      const rp = this.ripples[ri];
      rp.age += dt;
      if (rp.age >= rp.duration) {
        this.ripples.splice(ri, 1);
        continue;
      }
      const p = rp.age / rp.duration;
      const invP = 1 - p;
      const eased = 1 - invP * invP;
      const radius = eased * rp.maxRadius;
      const bandWidth = 0.65;
      const invBand = 1 / bandWidth;
      const strength = invP * invP * 220;
      const reach = radius + bandWidth;
      const reachSq = reach * reach;
      const innerR = Math.max(0, radius - bandWidth);
      const innerRSq = innerR * innerR;
      const rx = rp.x;
      const rz = rp.z;

      const minX = Math.max(0, Math.floor((rx - reach + half) * invStepSize));
      const maxX = Math.min(size - 1, Math.ceil((rx + reach + half) * invStepSize));
      const minZ = Math.max(0, Math.floor((rz - reach + half) * invStepSize));
      const maxZ = Math.min(size - 1, Math.ceil((rz + reach + half) * invStepSize));
      const startWx = worldStart + minX * step;

      for (let gz = minZ; gz <= maxZ; gz++) {
        const dz = worldStart + gz * step - rz;
        const dzSq = dz * dz;
        if (dzSq >= reachSq) continue;
        let idx = gz * rowStride + minX * 4 + 2;
        let dx = startWx - rx;

        for (let gx = minX; gx <= maxX; gx++, idx += 4, dx += step) {
          const distSq = dx * dx + dzSq;
          if (distSq >= reachSq || distSq <= innerRSq) continue;
          const dist = Math.sqrt(distSq);
          const diff = dist > radius ? dist - radius : radius - dist;
          const wave = 1 - diff * invBand;
          const addB = (wave * wave * strength + 0.5) | 0;
          const nextB = data[idx] + addB;
          data[idx] = nextB > 255 ? 255 : nextB;
        }
      }
    }

    this.lastWetActive = this.dampen(dt, !!preview);
    this.texture.needsUpdate = true;
  }

  /** Remember where the picture has just changed. It dries over a second or two. */
  private dampen(dt: number, preview: boolean): boolean {
    const { data, was, wet } = this;
    const still = dt <= 0 || preview || !this.settled || stillPicture();
    const dry = Math.exp(-dt * 1.7);
    let anyWet = false;
    for (let i = 0, p = 0; i < wet.length; i++, p += 4) {
      const moved = data[p] - was[i];
      const nextWet = Math.max(-127, Math.min(127, wet[i] * dry + (still || Math.abs(moved) < 1 ? 0 : moved * 1.5)));
      wet[i] = nextWet;
      if (!preview) was[i] = data[p];
      const rounded = dt <= 0 ? 0 : Math.round(nextWet);
      if (rounded !== 0) anyWet = true;
      data[p + 3] = 128 + rounded;
    }
    if (dt > 0) this.settled = true;
    return anyWet;
  }

  public dispose(): void {
    this.texture.dispose();
  }
}
