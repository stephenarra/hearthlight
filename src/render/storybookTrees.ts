import * as THREE from 'three';
import { GRID_SIZE, TILE_SIZE } from '../game/constants';
import type { PainterlyUniforms } from './shaders/painterlyShader';
import { toSrgbColor } from './shaders/painterlyShader';

/**
 * The trees of the wood, modelled the way an illustrator builds them: a twisted trunk, then
 * hundreds of overlapping leaf dabs, each one a small curved shape in space.
 * In the dark every dab is a pen scallop on paper. When light arrives, pigment climbs from the roots.
 */
export type WoodlandKind = 'pine' | 'bramble' | 'acorn_tower' | 'beehive' | 'campfire' | 'ember_heart' | 'glowroot';
export const TREE_VARIANTS = 3;

const BARK = 0;
const LEAF = 1;
const CORE = 2;
const HOLLOW = 4;
const NEEDLE = 6;
const STONE = 8;
const PLAIN = 10;
const SKEP = 11;
const WINDOW = 12;
const SCALE = 13;
const BEE = 14;
const EMBER = 15;
const FLAME = 16;

type V3 = THREE.Vector3;
const v3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const UP = v3(0, 1, 0);

function mulberry(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Deep, middle, light, and an odd leaf that turned early. */
type Greens = readonly [THREE.Color, THREE.Color, THREE.Color, THREE.Color];
const greens = (...hex: [string, string, string, string]) => hex.map(toSrgbColor) as unknown as Greens;

class Model {
  readonly pos: number[] = [];
  readonly nor: number[] = [];
  readonly col: number[] = [];
  /** xy = place in the mark, z = 1 at its rim, w = what it is. */
  readonly mark: number[] = [];
  /** Where a leaf hangs from, and its own random number. */
  readonly pivot: number[] = [];
  readonly index: number[] = [];

  vertex(p: V3, n: V3, c: THREE.Color, u: number, v: number, rim: number, kind: number, at: V3, luck: number): number {
    this.pos.push(p.x, p.y, p.z);
    this.nor.push(n.x, n.y, n.z);
    this.col.push(c.r, c.g, c.b);
    this.mark.push(u, v, rim, kind);
    this.pivot.push(at.x, at.y, at.z, luck);
    return this.pos.length / 3 - 1;
  }

  /** A limb whose ridges wind slowly round it. */
  limb(points: V3[], radii: number[], color: THREE.Color, luck: number, kind = BARK, ridges = 4, twist = 2.4, sides = 9): THREE.CatmullRomCurve3 {
    const curve = new THREE.CatmullRomCurve3(points);
    const rings = points.length * 3;
    const start = this.pos.length / 3;
    const lies = points[points.length - 1].clone().sub(points[0]).normalize();
    const side = Math.abs(lies.x) > 0.9 ? v3(0, 0, 1) : v3(1, 0, 0);
    for (let i = 0; i <= rings; i++) {
      const t = i / rings;
      const at = curve.getPoint(t);
      const along = curve.getTangent(t);
      const right = side.clone().addScaledVector(along, -side.dot(along)).normalize();
      const fore = along.clone().cross(right);
      const f = t * (radii.length - 1);
      const k = Math.min(radii.length - 2, Math.floor(f));
      const r = THREE.MathUtils.lerp(radii[k], radii[k + 1], f - k);
      for (let s = 0; s <= sides; s++) {
        const a = (s / sides) * Math.PI * 2;
        const n = right.clone().multiplyScalar(Math.cos(a)).addScaledVector(fore, Math.sin(a));
        const swell = 1 + 0.17 * Math.cos(a * ridges + t * twist * 3) * (1 - t * 0.5);
        this.vertex(at.clone().addScaledVector(n, r * swell), n, color, s / sides, t * curve.getLength(), 0, kind, at, luck);
      }
    }
    for (let i = 0; i < rings; i++) {
      for (let s = 0; s < sides; s++) {
        const a = start + i * (sides + 1) + s;
        const b = a + sides + 1;
        this.index.push(a, a + 1, b, a + 1, b + 1, b);
      }
    }
    return curve;
  }

  /** One brush dab: hangs from `root`, reaches along `down`, and cups away from the tree along `out`. */
  dab(root: V3, down: V3, out: V3, form: V3, width: number, length: number, color: THREE.Color, luck: number, kind = LEAF, curl = 0.22): void {
    const across = down.clone().cross(out).normalize();
    const n = form.clone().multiplyScalar(0.72).addScaledVector(out, 0.28).normalize();
    // A full rounded tip and a narrow shoulder, never the same twice
    const skew = (luck - 0.5) * 0.24;
    const outline: Array<[number, number]> = kind === NEEDLE
      ? [[-0.40, 0], [-0.94, 0.36], [-0.96, 0.66], [-0.46, 0.88], [skew, 1.14], [0.46, 0.86], [0.96, 0.66], [0.94, 0.36], [0.40, 0]]
      : [[-0.42, 0.02], [-0.92, 0.30], [-1.0, 0.62], [-0.62, 0.92], [skew, 1.04], [0.62, 0.92], [1.0, 0.62], [0.92, 0.30], [0.42, 0.02]];
    const place = (x: number, y: number) => root.clone()
      .addScaledVector(across, x * width * 0.5)
      .addScaledVector(down, y * length)
      .addScaledVector(out, (y * y * curl - x * x * 0.10) * length);
    const mid = this.vertex(place(0, 0.5), n, color, 0, 0.5, 0, kind, root, luck);
    const first = mid + 1;
    for (const [x, y] of outline) this.vertex(place(x, y), n, color, x, y, 1, kind, root, luck);
    for (let i = 0; i < outline.length - 1; i++) this.index.push(mid, first + i, first + i + 1);
  }

  /** The dark inside of a clump of leaves, so no sky shows through. */
  core(center: V3, rx: number, ry: number, rz: number, color: THREE.Color, luck: number, kind = CORE): void {
    const ball = new THREE.IcosahedronGeometry(1, 2);
    const p = ball.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const n = v3(p.getX(i), p.getY(i), p.getZ(i));
      const at = center.clone().add(v3(n.x * rx, n.y * ry, n.z * rz));
      this.index.push(this.vertex(at, n, color, 0, kind === EMBER ? 0 : 0.5, 0, kind, center, luck));
    }
    ball.dispose();
  }

  /** A clump of leaves laid from the bottom up, like shingles. */
  clump(center: V3, rx: number, ry: number, rz: number, g: Greens, rng: () => number, size: number, solid = true): void {
    if (solid) this.core(center, rx * 0.84, ry * 0.82, rz * 0.84, g[0], rng());
    const count = Math.round((solid ? 7.6 : 5.0) * (rx * ry + ry * rz + rx * rz) / (size * size));
    for (let i = 0; i < count; i++) {
      const y = -0.72 + 1.70 * ((i + 0.5) / count);
      const a = i * 2.39996 + rng() * 0.5;
      const ring = Math.sqrt(Math.max(0, 1 - y * y));
      const n = v3(Math.cos(a) * ring, y, Math.sin(a) * ring).normalize();
      const surface = center.clone().add(v3(n.x * rx, n.y * ry, n.z * rz));
      const down = n.clone().multiplyScalar(n.y).sub(UP);
      if (down.lengthSq() < 0.05) down.set(Math.cos(a), 0, Math.sin(a));
      down.normalize().add(v3((rng() - 0.5) * 0.7, 0, (rng() - 0.5) * 0.7));
      down.addScaledVector(n, -down.dot(n)).normalize();
      const w = size * (0.82 + rng() * 0.5);
      const light = THREE.MathUtils.clamp(n.y * 0.55 + 0.42 + (rng() - 0.5) * 0.55, 0, 1);
      const color = rng() < 0.07 ? g[3].clone() : light < 0.5 ? g[0].clone().lerp(g[1], light * 2) : g[1].clone().lerp(g[2], light * 2 - 1);
      this.dab(surface.addScaledVector(down, -w * 0.4), down, n, n, w, w * (0.92 + rng() * 0.25), color, rng());
    }
  }

  /** A stone split along a few flat faces, then worn. */
  stone(center: V3, rx: number, ry: number, rz: number, color: THREE.Color, rng: () => number): void {
    const faces = Array.from({ length: 9 }, () => ({ n: v3(rng() * 2 - 1, rng() * 1.7 - 0.6, rng() * 2 - 1).normalize(), d: 0.70 + rng() * 0.20 }));
    const ball = new THREE.IcosahedronGeometry(1, 5);
    const p = ball.attributes.position;
    const luck = rng();
    for (let i = 0; i < p.count; i++) {
      const dir = v3(p.getX(i), p.getY(i), p.getZ(i)).normalize();
      let r = 1;
      const n = dir.clone();
      for (const f of faces) {
        const cut = f.d / Math.max(0.001, dir.dot(f.n));
        if (cut < r) { r = cut; n.copy(f.n).lerp(dir, 0.22); }
      }
      const at = center.clone().add(v3(dir.x * r * rx, dir.y * r * ry, dir.z * r * rz));
      n.set(n.x / rx, n.y / ry, n.z / rz).normalize();
      this.index.push(this.vertex(at, n, color, Math.atan2(dir.z, dir.x) / Math.PI, dir.y, 0, STONE, center, luck));
    }
    ball.dispose();
  }

  /** A turned shape: [radius, height] from the bottom up. */
  turned(center: V3, profile: Array<[number, number]>, color: THREE.Color, kind: number, luck: number, sides = 20): void {
    const start = this.pos.length / 3;
    let along = 0;
    profile.forEach(([r, y], j) => {
      const [r0, y0] = profile[Math.max(0, j - 1)];
      const [r1, y1] = profile[Math.min(profile.length - 1, j + 1)];
      along += j ? Math.hypot(r - r0, y - y0) : 0;
      for (let s = 0; s <= sides; s++) {
        const a = (s / sides) * Math.PI * 2;
        const n = v3(Math.cos(a) * (y1 - y0), r0 - r1, Math.sin(a) * (y1 - y0)).normalize();
        this.vertex(center.clone().add(v3(Math.cos(a) * r, y, Math.sin(a) * r)), n, color, s / sides, along, 0, kind, center, luck);
      }
    });
    for (let j = 0; j < profile.length - 1; j++) for (let s = 0; s < sides; s++) {
      const a = start + j * (sides + 1) + s;
      const b = a + sides + 1;
      this.index.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }

  /** A flat round or arched opening facing `out`. */
  opening(at: V3, out: V3, rx: number, ry: number, kind: number, luck: number, arched = false): void {
    const right = UP.clone().cross(out).normalize();
    const up = out.clone().cross(right).normalize();
    const c = toSrgbColor('#6B4A32');
    const mid = this.vertex(at, out, c, 0, 0, 0, kind, at, luck);
    for (let i = 0; i <= 14; i++) {
      const a = (i / 14) * Math.PI * 2;
      const x = Math.cos(a);
      const y = arched && Math.sin(a) < -0.001 ? -1 : Math.sin(a);
      const square = arched && Math.sin(a) < -0.001 ? Math.sign(x) * Math.min(1, Math.abs(x) * 1.6) : x;
      this.vertex(at.clone().addScaledVector(right, square * rx).addScaledVector(up, y * ry), out, c, square, y, 1, kind, at, luck);
      if (i) this.index.push(mid, mid + i, mid + i + 1);
    }
  }

  /** A cushion of moss laid over the top of something. */
  moss(center: V3, rx: number, ry: number, rz: number, g: Greens, rng: () => number, size: number): void {
    const count = Math.round(5.5 * rx * rz / (size * size));
    for (let i = 0; i < count; i++) {
      const q = Math.sqrt(1 - (i + 0.5) / count);
      const a = i * 2.39996 + rng() * 0.6;
      const n = v3(Math.cos(a) * q * 0.9, Math.sqrt(1 - q * q * 0.7), Math.sin(a) * q * 0.9).normalize();
      const at = center.clone().add(v3(Math.cos(a) * q * rx, Math.sqrt(1 - q * q * 0.8) * ry, Math.sin(a) * q * rz));
      const down = v3(Math.cos(a), -0.5 - q * 0.8, Math.sin(a)).addScaledVector(n, -n.dot(v3(Math.cos(a), -0.5 - q * 0.8, Math.sin(a)))).normalize();
      const w = size * (0.8 + rng() * 0.5);
      this.dab(at, down, n, n, w, w, g[1].clone().lerp(g[rng() < 0.5 ? 0 : 2], rng() * 0.8), rng(), LEAF, 0.12);
    }
  }

  /** Blades of grass or fern springing from one spot. */
  blades(root: V3, height: number, count: number, g: Greens, rng: () => number): void {
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + rng() * 0.7;
      const side = v3(Math.cos(a), 0, Math.sin(a));
      const up = side.clone().multiplyScalar(0.30 + rng() * 0.45).add(UP).normalize();
      const out = side.clone().addScaledVector(up, -side.dot(up)).normalize();
      const l = height * (0.65 + rng() * 0.45);
      this.dab(root.clone().addScaledVector(side, 0.02), up, out, side.clone().add(UP).normalize(), l * 0.17, l, g[1].clone().lerp(g[rng() < 0.4 ? 0 : 2], rng()), rng(), NEEDLE, 0.34);
    }
  }

  geometry(): THREE.BufferGeometry {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    geo.setAttribute('aPigment', new THREE.Float32BufferAttribute(this.col, 3));
    geo.setAttribute('aMark', new THREE.Float32BufferAttribute(this.mark, 4));
    geo.setAttribute('aPivot', new THREE.Float32BufferAttribute(this.pivot, 4));
    geo.setIndex(this.index);
    geo.userData.shared = true;
    return geo;
  }
}

/** A crooked wizard's hat of drooping boughs. */
function pine(variant: number): THREE.BufferGeometry {
  const rng = mulberry(3307 + variant * 541);
  const m = new Model();
  const bark = toSrgbColor('#76594A');
  const g = [
    greens('#4C6F5E', '#77A07A', '#B4C68A', '#C3C98A'),
    greens('#4A6C70', '#729B94', '#AEC7A4', '#BACB9C'),
    greens('#587446', '#86A35C', '#C2C878', '#CBC97C'),
  ][variant];
  const h = [2.95, 2.55, 3.20][variant];
  const girth = [0.86, 0.94, 0.74][variant];
  const crook = [0.16, -0.26, 0.10][variant];
  const spine = m.limb(
    [v3(0, -0.10, 0), v3(crook * 0.2, h * 0.34, 0), v3(-crook * 0.35, h * 0.68, 0.03), v3(crook * 0.35, h * 0.90, 0), v3(crook * 1.5, h * 0.985, 0.03)],
    [0.15, 0.095, 0.07, 0.035, 0.008], bark, rng(), BARK, 4, 2, 8);
  for (let r = 0; r < 4; r++) {
    const a = r * 1.7 + rng();
    m.limb([v3(Math.cos(a) * 0.05, 0.16, Math.sin(a) * 0.05), v3(Math.cos(a) * 0.18, 0.03, Math.sin(a) * 0.18), v3(Math.cos(a) * 0.34, -0.06, Math.sin(a) * 0.34)],
      [0.055, 0.04, 0.012], bark, rng(), BARK, 2, 1, 6);
  }
  const tiers = [6, 5, 6][variant];
  for (let k = 0; k < tiers; k++) {
    const t = k / (tiers - 1);
    const at = spine.getPoint(0.17 + t * 0.80);
    const reach = girth * Math.pow(1 - t * 0.93, 1.02) * (0.92 + rng() * 0.18);
    const drop = 0.72 + 1.1 * t * t;   // boughs hang closer to the trunk near the tip
    // A dark skirt inside each tier closes the gaps between boughs
    const top = m.vertex(at.clone().add(v3(0, 0.14, 0)), UP, g[0], 0, 0.5, 0, CORE, at, rng());
    for (let i = 0; i <= 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      const out = v3(Math.cos(a), 0, Math.sin(a));
      m.vertex(at.clone().addScaledVector(out, reach * 0.80).add(v3(0, -reach * drop * 0.84, 0)), out.clone().add(v3(0, 0.6, 0)).normalize(), g[0], 0, 0.5, 0, CORE, at, 0.5);
      if (i) m.index.push(top, top + i, top + i + 1);
    }
    // Two rows of broad boughs down each tier, the lowest reaching furthest
    const rows = t > 0.6 ? 1 : 2;
    for (let row = 0; row < rows; row++) {
      const near = rows === 1 ? 0 : 1 - row / (rows - 1);
      const from = 0.58 * (1 - near);
      const boughs = Math.max(6, Math.round((10 + 6 * (1 - near)) * (0.50 + 0.50 * (1 - t))));
      for (let i = 0; i < boughs; i++) {
        const a = ((i + row * 0.5 + (rng() - 0.5) * 0.4) / boughs) * Math.PI * 2 + k * 0.9;
        const side = v3(Math.cos(a), 0, Math.sin(a));
        const down = side.clone().add(v3((rng() - 0.5) * 0.24, -drop * (0.9 + rng() * 0.3), (rng() - 0.5) * 0.24)).normalize();
        const out = UP.clone().addScaledVector(down, -down.y).normalize();
        const form = side.clone().add(v3(0, 0.5, 0)).normalize();
        const light = THREE.MathUtils.clamp(0.20 + near * 0.34 + t * 0.24 + (rng() - 0.5) * 0.45, 0, 1);
        const color = rng() < 0.05 ? g[3].clone() : light < 0.5 ? g[0].clone().lerp(g[1], light * 2) : g[1].clone().lerp(g[2], light * 2 - 1);
        const start = reach * (from + 0.06);
        const root = at.clone().addScaledVector(side, start).add(v3(0, 0.11 - start * drop, 0));
        const length = reach * (rows === 1 ? 1.0 : 0.60) * (0.70 + rng() * 0.60);
        m.dab(root, down, out, form, ((start + length * 0.7) * Math.PI * 2 / boughs) * 1.24, length, color, rng(), NEEDLE, 0.26);
      }
    }
  }
  return m.geometry();
}

const MOSS = greens('#55683A', '#83944F', '#B7BC72', '#C9A048');
const REEDS = greens('#8A9A5C', '#A9B46F', '#CDCC92', '#C9A048');

/** A low dark thicket: one solid mound of leaves, a few thorny canes looping out of it, and berries. */
function bramble(variant: number): THREE.BufferGeometry {
  const rng = mulberry(5309 + variant * 131);
  const m = new Model();
  const cane = toSrgbColor('#6B4A38');
  const berry = toSrgbColor('#3E2A4A');
  const g = greens('#34492F', '#4C6638', '#6C8344', '#6C8344');
  m.clump(v3(0, 0.10, 0), 0.34, 0.19, 0.30, g, rng, 0.135);
  m.clump(v3(0.17 - variant * 0.15, 0.17, -0.06), 0.20, 0.15, 0.19, g, rng, 0.125);
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + variant + rng() * 0.6;
    const out = v3(Math.cos(a), 0, Math.sin(a));
    const curve = m.limb([out.clone().multiplyScalar(0.06).setY(0.22), out.clone().multiplyScalar(0.16).setY(0.35), out.clone().multiplyScalar(0.28).setY(0.31), out.clone().multiplyScalar(0.36).setY(0.16)],
      [0.020, 0.019, 0.015, 0.008], cane, rng(), PLAIN, 3, 2, 6);
    for (const t of [0.35, 0.55, 0.75]) {
      const at = curve.getPoint(t);
      m.limb([at, at.clone().addScaledVector(out, 0.035).add(v3(0, 0.03, 0)), at.clone().addScaledVector(out, 0.065).add(v3(0, 0.05, 0))], [0.016, 0.009, 0.001], cane, rng(), PLAIN, 1, 0, 4);
    }
  }
  for (let i = 0; i < 5; i++) {
    const a = i * 1.256 + variant;
    m.core(v3(Math.cos(a) * 0.27, 0.20 + rng() * 0.07, Math.sin(a) * 0.24), 0.040, 0.042, 0.040, berry, rng());
  }
  return m.geometry();
}

/** A hollow stump with a lookout under a giant acorn cap. Tall, brown and top-heavy. */
function acornTower(): THREE.BufferGeometry {
  const rng = mulberry(4409);
  const m = new Model();
  const bark = toSrgbColor('#8A6244');
  const plank = toSrgbColor('#D9AE72');
  m.limb([v3(0, -0.06, 0), v3(0.02, 0.18, 0.01), v3(-0.02, 0.38, 0), v3(0, 0.58, 0)], [0.25, 0.165, 0.150, 0.20], bark, rng(), BARK, 5, 1.6, 14);
  for (let r = 0; r < 5; r++) {
    const a = r * 1.257 + 0.5;
    m.limb([v3(Math.cos(a) * 0.12, 0.17, Math.sin(a) * 0.12), v3(Math.cos(a) * 0.24, 0.05, Math.sin(a) * 0.24), v3(Math.cos(a + 0.3) * 0.38, -0.05, Math.sin(a + 0.3) * 0.38)], [0.07, 0.05, 0.015], bark, rng(), BARK, 3, 1, 7);
  }
  // The nut is the lookout; its cap is the roof
  m.turned(v3(0, 0, 0), [[0.10, 0.50], [0.23, 0.53], [0.275, 0.62], [0.285, 0.78], [0.27, 1.02]], plank, SCALE, 0.4, 22);
  m.turned(v3(0, 0, 0), [[0.26, 0.535], [0.355, 0.55], [0.355, 0.585], [0.27, 0.595]], bark, BARK, 0.7, 18);
  const caps = greens('#8A4428', '#C4653A', '#E59A62', '#B7BC72');
  const lip = 1.00;
  m.turned(v3(0, 0, 0), [[0.25, lip - 0.02], [0.315, lip - 0.03], [0.320, lip + 0.02], [0.26, lip + 0.12], [0.15, lip + 0.21], [0.03, lip + 0.26]], caps[0], CORE, 0.5, 22);
  for (let row = 0; row < 5; row++) {
    const t = row / 4;
    const r = 0.340 * (1 - t * 0.78);
    const y = lip + 0.050 + 0.215 * Math.sin(t * 1.5);
    const count = Math.round(14 - row * 2.1);
    for (let i = 0; i < count; i++) {
      const a = ((i + (row % 2) * 0.5) / count) * Math.PI * 2;
      const side = v3(Math.cos(a), 0, Math.sin(a));
      const out = side.clone().multiplyScalar(1 - t * 0.75).add(v3(0, 0.18 + t, 0)).normalize();
      const fall = side.clone().multiplyScalar(0.12 + t * 0.62).add(v3(0, -1 + t * 0.40, 0));
      const down = fall.addScaledVector(out, -out.dot(fall) * 0.6).normalize();
      const light = rng();
      m.dab(side.clone().multiplyScalar(r).setY(y), down, out, out, (r * Math.PI * 2 / count) * 1.22 + 0.01, 0.150, caps[0].clone().lerp(caps[1], 0.35 + light * 0.65), rng(), SCALE, 0.10);
    }
  }
  m.limb([v3(0, lip + 0.24, 0), v3(0.02, lip + 0.36, 0), v3(0.09, lip + 0.46, 0.02)], [0.044, 0.030, 0.038], bark, rng(), BARK, 3, 1, 7);
  // Somebody is always looking out, on every side
  for (let i = 0; i < 4; i++) {
    const a = i * Math.PI / 2 + Math.PI / 4;
    const out = v3(Math.cos(a), 0, Math.sin(a));
    m.opening(out.clone().multiplyScalar(0.292).setY(0.775), out, 0.082, 0.115, WINDOW, 0.3, true);
  }
  m.opening(v3(0.055, 0.135, 0.232), v3(0.22, 0.12, 1).normalize(), 0.062, 0.10, HOLLOW, 0.2, true);
  m.stone(v3(-0.26, 0.02, 0.22), 0.08, 0.06, 0.07, toSrgbColor('#A79C8A'), rng);
  for (let i = 0; i < 4; i++) m.blades(v3(Math.cos(i * 1.7 + 0.4) * 0.31, -0.02, Math.sin(i * 1.7 + 0.4) * 0.31), 0.13, 6, REEDS, rng);
  return m.geometry();
}

/** A fat coil of straw on a stool, low and golden, with bees about it. */
function beehive(): THREE.BufferGeometry {
  const rng = mulberry(8221);
  const m = new Model();
  const wood = toSrgbColor('#80583A');
  for (let i = 0; i < 4; i++) {
    const a = i * Math.PI / 2 + 0.78;
    m.limb([v3(Math.cos(a) * 0.27, -0.05, Math.sin(a) * 0.27), v3(Math.cos(a) * 0.20, 0.15, Math.sin(a) * 0.20)], [0.034, 0.030], wood, rng(), BARK, 2, 1, 6);
  }
  m.turned(v3(0, 0, 0), [[0.02, 0.125], [0.335, 0.125], [0.345, 0.15], [0.335, 0.175], [0.02, 0.18]], wood, BARK, 0.3, 20);
  // Each round of rope bulges, so the outline is ribbed
  const profile: Array<[number, number]> = [];
  const rounds = 7;
  for (let i = 0; i <= rounds * 4; i++) {
    const t = i / (rounds * 4);
    const r = 0.285 * Math.pow(Math.max(0, 1 - Math.pow(t, 2.6)), 0.52) + 0.012;
    profile.push([r + Math.abs(Math.sin(t * rounds * Math.PI)) * 0.020 * (1 - t * 0.5), 0.175 + t * 0.56]);
  }
  m.turned(v3(0, 0, 0), profile, toSrgbColor('#EDB94A'), SKEP, 0.6, 24);
  m.limb([v3(0, 0.71, 0), v3(0.01, 0.76, 0), v3(0.05, 0.80, 0.01)], [0.028, 0.02, 0.012], toSrgbColor('#C98B35'), rng(), BARK, 2, 1, 6);
  for (const a of [0.5, 2.6, 4.7]) {
    const out = v3(Math.cos(a), 0.10, Math.sin(a)).normalize();
    m.opening(v3(Math.cos(a) * 0.312, 0.265, Math.sin(a) * 0.312), out, 0.055, 0.062, HOLLOW, 0.8, true);
  }
  for (let i = 0; i < 5; i++) {
    const at = v3(0, 0.34 + rng() * 0.45, 0);
    for (const [dx, kind] of [[0, BEE], [0.018, BEE]] as const) {
      m.dab(at.clone().add(v3(dx, 0, 0)), v3(1, 0, 0), UP, UP, 0.045, 0.060, toSrgbColor(dx ? '#F6EBD0' : '#E9A62C'), i / 5 + 0.05, kind);
    }
  }
  for (let i = 0; i < 5; i++) m.blades(v3(Math.cos(i * 1.3) * 0.33, -0.02, Math.sin(i * 1.3) * 0.33), 0.12, 6, REEDS, rng);
  return m.geometry();
}

/** The Fire: split logs leaning together in a ring of stones, with a tall flame. */
function campfire(): THREE.BufferGeometry {
  const rng = mulberry(7741);
  const m = new Model();
  const bark = toSrgbColor('#8A5F40');
  // Ash, scuffed a little past the stones
  const mid = m.vertex(v3(0, 0.022, 0), UP, bark, 0, 0, 0, HOLLOW, v3(0, 0.022, 0), 0.37);
  for (let i = 0; i <= 32; i++) {
    const a = (i / 32) * Math.PI * 2;
    const q = 0.33 * (1 + 0.05 * Math.cos(a * 3 + 0.8) + 0.035 * Math.cos(a * 7));
    m.vertex(v3(Math.cos(a) * q, 0.022, Math.sin(a) * q), UP, bark, Math.cos(a), Math.sin(a), 1, HOLLOW, v3(0, 0.022, 0), 0.37);
    if (i) m.index.push(mid, mid + i + 1, mid + i);
  }
  const stones = ['#B9AE9B', '#A79C8A', '#C6BBA6'].map(toSrgbColor);
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 + (rng() - 0.5) * 0.12;
    const r = 0.085 + rng() * 0.022;
    m.stone(v3(Math.cos(a) * 0.38, 0.035, Math.sin(a) * 0.38), r * 1.12, r * 0.85, r, stones[i % 3], rng);
  }
  for (let i = 0; i < 10; i++) {
    const a = i * 0.628 + rng() * 0.4;
    const q = 0.15 + rng() * 0.09;
    const r = 0.030 + rng() * 0.020;
    m.core(v3(Math.cos(a) * q, 0.040, Math.sin(a) * q), r * 1.4, r * 0.8, r, toSrgbColor(i % 3 ? '#B8401F' : '#E8752E'), rng(), EMBER);
  }
  for (let i = 0; i < 6; i++) {
    const a = i * 1.047 + 0.35 + rng() * 0.2;
    const x = Math.cos(a), z = Math.sin(a);
    const h = 0.15 + rng() * 0.05;
    m.limb([v3(x * 0.30, 0.03, z * 0.30), v3(x * 0.17, h * 0.6, z * 0.17), v3(x * 0.03, h, z * 0.03)], [0.050, 0.048, 0.040], bark, rng(), BARK, 3, 0.4, 8);
  }
  // Tongues of paint, tall in the middle
  for (let i = 0; i < 15; i++) {
    const a = i * 2.39996;
    const q = i < 4 ? 0.040 : i < 9 ? 0.110 : 0.165;
    const h = i < 4 ? 0.80 : i < 9 ? 0.60 : 0.40;
    const out = v3(Math.cos(a), 0, Math.sin(a));
    const lean = UP.clone().addScaledVector(out, -0.10).normalize();
    m.dab(out.clone().multiplyScalar(q).setY(0.09), lean, out, out, h * 0.52, h * (0.85 + rng() * 0.3), toSrgbColor(i < 4 ? '#F88A22' : '#E04E1C'), rng(), FLAME, 0.05);
  }
  for (let i = 0; i < 5; i++) m.blades(v3(Math.cos(i * 1.26 + 0.5) * 0.49, -0.02, Math.sin(i * 1.26 + 0.5) * 0.49), 0.12, 6, REEDS, rng);
  return m.geometry();
}

/** What is left of the great tree's heart: a broken stump, with a coal in it that never went out. */
function emberHeart(): THREE.BufferGeometry {
  const rng = mulberry(5119);
  const m = new Model();
  const bark = toSrgbColor('#744C38');
  const charred = toSrgbColor('#6E3B26');
  // One wall of bark, snapped off unevenly: low in front so the coals show, high and jagged behind
  const sides = 40;
  const snapped = [0.30, 0.34, 0.28, 0.40, 0.52, 0.45, 0.66, 0.55, 0.74, 0.50, 0.60, 0.42, 0.37, 0.27];
  const rows: Array<[number, number, number]> = [[0.43, -0.05, 0], [0.345, 0.07, 0], [0.305, 0.20, 0], [0.285, 0, 1], [0.285, 0, 1], [0.225, -0.03, 1], [0.20, 0.14, 0]];
  const start = m.pos.length / 3;
  rows.forEach(([r, y, top], j) => {
    for (let k = 0; k <= sides; k++) {
      const t = (k % sides) / sides;
      const a = t * Math.PI * 2 + Math.PI / 4;
      const f = t * snapped.length;
      const rim = THREE.MathUtils.lerp(snapped[Math.floor(f)], snapped[(Math.floor(f) + 1) % snapped.length], f % 1);
      const ridge = 1 + 0.07 * Math.cos(a * 5 + y * 3) * (j < 5 ? 1 : 0);
      const n = v3(Math.cos(a), j === 3 ? 0.5 : 0.1, Math.sin(a)).multiplyScalar(j < 4 ? 1 : -1).normalize();
      m.vertex(v3(Math.cos(a) * r * ridge, top ? rim + y : y, Math.sin(a) * r * ridge), n, j < 4 ? bark : charred, k / sides, j < 4 ? j * 0.16 : 0.5, 0, j < 4 ? BARK : CORE, v3(0, 0, 0), 0.4);
    }
  });
  for (let j = 0; j < rows.length - 1; j++) for (let k = 0; k < sides; k++) {
    const a = start + j * (sides + 1) + k, b = a + sides + 1;
    m.index.push(a, b, a + 1, a + 1, b, b + 1);
  }
  // A heap of coals
  const coals: Array<[number, number, number, number, string]> = [[0, 0.30, 0, 0.13, '#EE8426'], [0.12, 0.26, 0.05, 0.095, '#CC4A20'], [-0.11, 0.28, 0.07, 0.09, '#B8381A'], [0.05, 0.28, -0.13, 0.09, '#C8441F'], [-0.10, 0.27, -0.09, 0.085, '#D85A24'], [0.05, 0.28, 0.13, 0.085, '#DE6A28']];
  for (const [x, y, z, r, c] of coals) m.core(v3(x, y, z), r, r * 0.85, r, toSrgbColor(c), rng(), EMBER);
  for (let i = 0; i < 5; i++) {
    const a = i * 1.257 + 1.42;
    const x = Math.cos(a), z = Math.sin(a);
    m.limb([v3(x * 0.30, 0.07, z * 0.30), v3(x * 0.42, 0.0, z * 0.42), v3(x * 0.50, -0.07, z * 0.50)], [0.10, 0.07, 0.04], bark, rng(), BARK, 3, 1, 8);
  }
  for (let i = 0; i < 4; i++) m.blades(v3(Math.cos(i * 1.7) * 0.44, -0.02, Math.sin(i * 1.7) * 0.44), 0.13, 6, REEDS, rng);
  return m.geometry();
}

/** A root of the great tree that still flowers, and wakes the brambles. */
function glowroot(): THREE.BufferGeometry {
  const rng = mulberry(3067);
  const m = new Model();
  const bark = toSrgbColor('#6F6048');
  const arches: Array<[number, number, number, number]> = [[0.35, 0.40, 0.74, 0.085], [1.75, 0.36, 0.56, 0.066], [2.75, 0.30, 0.42, 0.052]];
  for (const [a, w, h, r] of arches) {
    const x = Math.cos(a), z = Math.sin(a);
    const curve = m.limb([v3(-x * w, -0.07, -z * w), v3(-x * w * 0.92, h * 0.52, -z * w * 0.92), v3(-x * 0.06, h, -z * 0.06), v3(x * w * 0.78, h * 0.60, z * w * 0.78), v3(x * w, -0.07, z * w)], [r * 1.25, r, r * 0.8, r * 0.75, r], bark, rng(), BARK, 4, 2.6, 10);
    for (let i = 0; i < 6; i++) {
      const at = curve.getPoint(0.14 + i * 0.145);
      const out = v3(rng() - 0.5, 0.5 + rng() * 0.6, rng() - 0.5).normalize();
      const bud = at.clone().addScaledVector(out, r + 0.030);
      const size = 0.036 + rng() * 0.020;
      m.core(bud, size, size * 1.15, size, toSrgbColor('#F2C14E'), rng(), EMBER);
      for (const side of [v3(1, 0.2, 0), v3(-0.5, 0.2, 0.87), v3(-0.5, 0.2, -0.87)]) {
        const n = side.clone().normalize();
        m.dab(at.clone().addScaledVector(out, r * 0.8), out.clone().addScaledVector(n, 0.9).normalize(), n, n, 0.075, 0.105, MOSS[1].clone().lerp(MOSS[2], rng()), rng());
      }
    }
  }
  m.moss(v3(0, 0.0, 0), 0.24, 0.09, 0.22, MOSS, rng, 0.07);
  for (let i = 0; i < 5; i++) m.blades(v3(Math.cos(i * 1.3) * 0.30, -0.02, Math.sin(i * 1.3) * 0.30), 0.14, 6, REEDS, rng);
  return m.geometry();
}

const MODELS = { pine, bramble, acorn_tower: acornTower, beehive, campfire, ember_heart: emberHeart, glowroot };
const modelCache = new Map<string, THREE.BufferGeometry>();

const VERTEX = /* glsl */ `
#define TILE ${TILE_SIZE.toFixed(3)}
#define HALF_TILE ${GRID_SIZE % 2 ? '0.0' : '0.5'}  // tile middles fall on halves when the board is even
attribute vec3 aPigment;
attribute vec4 aMark;
attribute vec4 aPivot;
uniform float uTime;
uniform float uSways;
uniform float uCalm;
uniform mat4 uShadowMatrix;
uniform sampler2D uLightMap;
uniform float uLightMapWorldHalf;
varying vec3 vPigment;
varying vec4 vMark;
varying vec3 vNormalW;
varying vec3 vWorldPos;
varying float vHeight;
varying float vLuck;
varying vec4 vShadowCoord;
varying vec3 vView;
void main() {
  mat4 model = modelMatrix;
#ifdef USE_INSTANCING
  model = modelMatrix * instanceMatrix;
#endif
  vec3 home = (model * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
  float size = length(model[0].xyz);
  vec3 p = position;
  float kind = aMark.w;
  float luck = aPivot.w;
  float lit = texture2D(uLightMap, clamp(home.xz / (uLightMapWorldHalf * 2.0) + 0.5, 0.0, 1.0)).r;
  bool leaf = kind == ${LEAF}.0 || kind == ${NEEDLE}.0;

  // An unlit thicket keeps its berries hidden and its canes thin until light opens it
  float shut = uCalm * (1.0 - smoothstep(0.06, 0.56, lit));
  if (kind == ${CORE}.0 && distance(p, aPivot.xyz) < 0.06) p = mix(p, aPivot.xyz, shut);
  if (kind == ${PLAIN}.0) p = mix(p, aPivot.xyz, 0.25 * shut);
  if (leaf) p += normal * 0.05 * clamp(aMark.y, 0.0, 1.0) * shut;

  if (kind == ${BEE}.0) {
    // Bees come out with the light
    float a = uTime * (1.3 + luck * 0.9) + luck * 40.0;
    float out_ = 0.40 + 0.11 * sin(uTime * 1.7 + luck * 25.0);
    vec3 o = (p - aPivot.xyz) * step(0.25, lit);
    float ca = cos(a + 1.57), sa = sin(a + 1.57);
    p = vec3(cos(a) * out_, aPivot.y + 0.06 * sin(uTime * 2.6 + luck * 31.0), sin(a) * out_) + vec3(o.x * ca - o.z * sa, o.y, o.x * sa + o.z * ca);
  } else if (kind == ${FLAME}.0) {
    // Each tongue licks up and narrows to a point that never rests
    float rise = clamp(aMark.y, 0.0, 1.1);
    vec3 axis = aPivot.xyz;
    float beat = uTime * (5.2 + luck * 2.4) + luck * 30.0;
    p.xz = mix(p.xz, axis.xz * 0.6, clamp(pow(rise, 1.9) * 0.95, 0.0, 0.95));
    p.y = axis.y + (p.y - axis.y) * (0.90 + 0.16 * sin(beat) + 0.06 * sin(beat * 2.3));
    p.x += (sin(beat * 0.7) * 0.040 + sin(uTime * 1.3) * 0.030) * rise * rise;
    p.z += cos(beat * 0.6) * 0.035 * rise * rise;
  } else {
    // In the dark a tree is a drawing and hardly stirs. Light lets the wind in:
    // the crown leans with it and every leaf answers late
    float alive = mix(0.05, 1.0, smoothstep(0.1, 0.6, lit));
    float phase = home.x * 0.34 + home.z * 0.27;
    float gust = sin(uTime * 0.85 + phase) * 0.65 + sin(uTime * 1.55 + phase * 1.7) * 0.35;
    float bend = p.y * p.y * 0.0095 * alive * uSways;
    p.x += gust * bend;
    p.z += cos(uTime * 0.7 + phase) * bend * 0.6;
    if (leaf) {
      float tip = clamp(aMark.y, 0.0, 1.0);
      float flutter = sin(uTime * (1.7 + luck * 1.1) + luck * 40.0 + phase) * (0.55 + 0.45 * gust) * alive;
      p += normal * flutter * tip * (kind == ${NEEDLE}.0 ? 0.020 : 0.026);
    }
  }
  vec4 wp = model * vec4(p, 1.0);
  vPigment = aPigment;
  vMark = aMark;
  vHeight = position.y * size;
  vLuck = luck;
  vWorldPos = wp.xyz;
  vNormalW = normalize(mat3(model) * normal);
  vShadowCoord = uShadowMatrix * wp;
  vView = normalize(cameraPosition - wp.xyz);
  gl_Position = projectionMatrix * viewMatrix * wp;
  if (shut > 0.0) {
    // The pen follows folds in depth. Give an unlit thicket a single depth and only its outer edge is drawn.
    // Clumps filling an open tile share one; the small ones beside a path keep their own, so raiders pass between them.
    bool fills = size > 0.55;
    vec3 front = home + vec3(0.0, 0.15 * size, 0.0);
    if (fills) front.xz = (floor(home.xz / TILE - HALF_TILE + 0.5) + HALF_TILE) * TILE;
    front += normalize(cameraPosition - front) * (fills ? 0.42 : 0.40 * size) * (kind == ${PLAIN}.0 ? 1.03 : 1.0);
    vec4 flat_ = projectionMatrix * viewMatrix * vec4(front, 1.0);
    gl_Position.z = mix(gl_Position.z, flat_.z / flat_.w * gl_Position.w, shut);
  }
}
`;

const FRAGMENT = /* glsl */ `
uniform sampler2D uParchmentGrain;
uniform sampler2D uLightMap;
uniform float uLightMapWorldHalf;
uniform sampler2D uShadowMap;
uniform float uHasShadowMap;
uniform vec2 uShadowTexelSize;
uniform float uNightFactor;
uniform float uTime;
uniform float uCalm; // 1 = no leaf is drawn on its own in the dark
uniform vec3 uLightDir;
uniform vec3 uParchment;
uniform vec3 uTwilight;
uniform vec3 uSeasonFoliage;
varying vec3 vPigment;
varying vec4 vMark;
varying vec3 vNormalW;
varying vec3 vWorldPos;
varying float vHeight;
varying float vLuck;
varying vec4 vShadowCoord;
varying vec3 vView;

float lum(vec3 c) { return dot(c, vec3(0.299, 0.587, 0.114)); }
float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + 1.0), f.x), f.y);
}
float sun(vec2 o) {
  vec3 sc = vShadowCoord.xyz / vShadowCoord.w;
  return sc.z - 0.0045 > texture2D(uShadowMap, sc.xy + o * uShadowTexelSize * 2.4).r ? 0.0 : 0.25;
}
/** A pen line at whole numbers of x, dropped once lines would crowd together. */
float pen(float x, float w) {
  float f = max(fwidth(x), 0.0001);
  float d = abs(fract(x + 0.5) - 0.5);
  return (1.0 - smoothstep(w, w + f, d)) * (1.0 - smoothstep(0.22, 0.45, f));
}

void main() {
  float kind = floor(vMark.w + 0.5);
  vec3 N = normalize(vNormalW);
  if (!gl_FrontFacing && kind < 1.0) N = -N;
  vec2 at = vMark.xy;
  vec4 lm = texture2D(uLightMap, clamp(vWorldPos.xz / (uLightMapWorldHalf * 2.0) + 0.5, 0.0, 1.0));
  vec4 paper = texture2D(uParchmentGrain, vWorldPos.xz * 0.21 + vWorldPos.y * vec2(0.17, 0.29));
  // Colour is drawn up from the roots
  float climb = (1.0 - lm.r) * clamp(vHeight * 0.30, 0.0, 0.7);
  float paint = smoothstep(0.06, 0.56, lm.r - climb + (paper.a - 0.5) * 0.30 * step(0.02, lm.r));

  bool leafy = kind == ${LEAF}.0 || kind == ${NEEDLE}.0;
  vec3 pigment = vPigment;
  float line = 0.0;    // pen
  float tuck = 1.0;    // shade where one dab slips under the next
  if (leafy) {
    pigment = mix(pigment, uSeasonFoliage * (0.45 + lum(pigment)), 0.12);
    float rim = 1.0 - vMark.z;
    float f = max(fwidth(vMark.z), 0.0001);
    float broken = smoothstep(0.16, 0.34, noise(vec2(atan(at.x, at.y - 0.5) * 2.2, vLuck * 50.0)));
    line = (1.0 - smoothstep(f * 0.9, f * 2.0, rim)) * smoothstep(0.24, 0.46, at.y) * broken * (1.0 - smoothstep(0.30, 0.75, f));
    // A vein, or a few needles, flicked in with the nib
    float inner = kind == ${NEEDLE}.0
      ? pen(at.x * (3.2 - at.y * 0.8) + vLuck, 0.05) * smoothstep(0.30, 0.55, at.y)
      : pen(at.x * 1.02 + (at.y - 0.4) * 0.12, 0.045) * smoothstep(0.90, 0.45, at.y) * step(0.45, vLuck);
    line = max(line, inner * 0.62);
    tuck = mix(0.60, 1.06, smoothstep(0.12, 0.72, at.y));
    // Pigment dries darkest just inside the edge of a dab
    tuck *= 1.0 - 0.16 * smoothstep(0.62, 0.92, vMark.z);
  } else if (kind == ${CORE}.0) {
    tuck = 0.68;
  } else if (kind == ${BARK}.0) {
    float wander = noise(vec2(at.x * 7.0, at.y * 3.2) + vLuck * 20.0);
    line = pen(at.x * 7.0 + at.y * 1.3 + wander * 1.6, 0.09) * smoothstep(0.26, 0.5, noise(vec2(at.x * 9.0, at.y * 6.0) + 4.0));
    pigment *= 0.82 + 0.36 * wander;
    // Moss climbs the damp side
    float moss = smoothstep(0.42, 0.62, noise(vWorldPos.xz * 6.0 + vHeight * 4.0) + (0.32 - vHeight) * 0.55 - N.x * 0.16);
    pigment = mix(pigment, vec3(0.45, 0.53, 0.25), moss * 0.72);
  } else if (kind == ${STONE}.0) {
    // A crack or two, and lichen where the light sits
    float wander = noise(vWorldPos.xz * 5.0 + vWorldPos.y * 7.0 + vLuck * 30.0);
    line = pen(at.x * 2.3 + at.y * 0.8 + wander * 1.9, 0.035) * smoothstep(0.42, 0.60, noise(vWorldPos.zy * 8.0 + vLuck * 9.0));
    pigment *= 0.86 + 0.30 * wander;
    pigment = mix(pigment, vec3(0.56, 0.58, 0.36), smoothstep(0.56, 0.72, noise(vWorldPos.xz * 9.0 + 3.0)) * smoothstep(0.1, 0.8, N.y) * 0.45);
    pigment *= mix(0.74, 1.0, smoothstep(-0.02, 0.16, vHeight));
  } else if (kind == ${PLAIN}.0 && vMark.z > 0.5) {
    float spot = smoothstep(0.17, 0.13, min(min(length(at - vec2(0.30, 0.34)), length(at - vec2(-0.42, 0.22))), min(length(at - vec2(0.04, -0.36)), length(at - vec2(-0.08, 0.72)))));
    pigment = mix(pigment, vec3(0.96, 0.91, 0.80), spot);
  }

  if (kind == ${SKEP}.0) {
    // Rope, laid round and round and stitched down
    float round_ = at.y * 8.6;
    line = max(pen(round_, 0.075) * 0.95, pen(at.x * 34.0 + round_ * 0.9, 0.07) * 0.42);
    pigment *= 0.84 + 0.26 * noise(vec2(at.x * 40.0, round_ * 2.0));
    pigment = mix(pigment, vec3(0.80, 0.52, 0.20), smoothstep(0.30, 0.02, abs(fract(round_ + 0.5) - 0.5)) * 0.40);
  } else if (kind == ${SCALE}.0) {
    if (vMark.z > 0.0 || at.x != 0.0) {
      float rim = 1.0 - vMark.z;
      float f = max(fwidth(vMark.z), 0.0001);
      line = max(line, (1.0 - smoothstep(f * 0.9, f * 2.0, rim)) * smoothstep(0.20, 0.42, at.y) * step(0.001, f));
      tuck = mix(0.66, 1.08, smoothstep(0.05, 0.65, at.y));
    }
    pigment *= 0.90 + 0.20 * noise(vWorldPos.xy * 14.0 + vLuck * 20.0);
  } else if (kind == ${WINDOW}.0) {
    line = max(smoothstep(0.80, 0.92, max(abs(at.x), abs(at.y))) * vMark.z, step(abs(at.x), 0.09));
  }

  float ndl = dot(N, normalize(uLightDir)) + (paper.b - 0.5) * 0.34;
  float body = smoothstep(-0.30, 0.12, ndl) * 0.55 + smoothstep(0.30, 0.62, ndl) * 0.45;
  if (uHasShadowMap > 0.5) {
    float open = sun(vec2(-0.7, -0.6)) + sun(vec2(0.7, -0.6)) + sun(vec2(-0.6, 0.7)) + sun(vec2(0.6, 0.7));
    body *= mix(0.62, 1.0, open);
  }

  // Light bounces back up onto a trunk from the grass
  if (kind == ${BARK}.0) body = max(body, 0.22);

  // Pen on paper: bare paper where the light falls, a grey wash and hatching where it does not
  float dark = 1.0 - body;
  float hatch = pen((vWorldPos.x - vWorldPos.z) * 7.5 + vWorldPos.y * 11.0 + paper.b * 0.9, 0.10) * smoothstep(0.42, 0.75, dark) * 0.5;
  float value = mix(1.0, 0.72, dark) * mix(0.84, 1.0, tuck);
  if (kind == ${BARK}.0) value *= 0.80;
  if (kind == ${CORE}.0) value *= 0.74;
  if (kind == ${STONE}.0) value *= 0.93;
  float nib = clamp(max(line, hatch), 0.0, 1.0);
  if (uCalm > 0.5) {
    // One flat wash, a second one round the shaded foot, and only the canes in ink
    float foot = smoothstep(0.02, -0.02, vHeight - 0.085 + (noise(vWorldPos.xz * 7.0) - 0.5) * 0.07);
    value = kind == ${PLAIN}.0 ? 0.52 : 0.84 - 0.12 * foot;
    nib = 0.0;
  }
  vec3 sketch = mix(uParchment * vec3(1.0, 0.985, 0.96) * value, vec3(0.27, 0.21, 0.18), nib * 0.86);

  // Three washes: cool shade, true colour, and a warm crest where the paper shows through
  float grain = (paper.r - 0.84) * 0.9;
  vec3 wash = mix(vec3(lum(pigment)), pigment, 1.12) * tuck * (1.0 + grain);
  vec3 shade = wash * vec3(0.60, 0.68, 0.76);
  vec3 crest = mix(wash * vec3(1.20, 1.15, 1.02), vec3(0.98, 0.94, 0.78), 0.10);
  vec3 lit = mix(mix(shade, wash, smoothstep(0.08, 0.46, body)), crest, smoothstep(0.62, 0.92, body));
  lit = mix(lit, mix(vec3(0.22, 0.16, 0.12), pigment * 0.42, 0.5), line * 0.66);

  // Night: one quiet indigo wash in the dark, lamplit colour in the light
  float v = lum(sketch);
  float edge = pow(1.0 - clamp(dot(N, normalize(vView)), 0.0, 1.0), 2.5);
  vec3 moon = uTwilight * (0.60 + 0.95 * v) + vec3(0.18, 0.21, 0.32) * edge * 0.6 * (1.0 - uCalm) + uTwilight * 0.22 * uCalm;
  float amber = min(lm.g * 1.15, 1.15);
  float flame = smoothstep(0.30, 1.05, amber);
  vec3 lamp = mix(lit * vec3(0.80, 0.80, 0.86), lit * vec3(1.10, 1.0, 0.84), flame) + vec3(1.0, 0.80, 0.50) * (0.03 * amber + 0.06 * flame) * body;
  vec3 col = mix(mix(sketch, lit, paint), mix(moon, lamp, paint), uNightFactor);

  if (kind == ${HOLLOW}.0) {
    vec3 hole = mix(mix(vec3(0.30, 0.24, 0.21), vec3(0.17, 0.11, 0.09), paint), vec3(0.07, 0.065, 0.12), uNightFactor);
    col = mix(hole, col * 0.55, smoothstep(0.80, 1.0, vMark.z));
  } else if (kind == ${WINDOW}.0) {
    vec3 pane = mix(vec3(0.30, 0.22, 0.17), vec3(1.0, 0.80, 0.40), paint * mix(0.25, 1.0, uNightFactor));
    col = mix(pane, vec3(0.20, 0.13, 0.09), line * 0.9);
  } else if (kind == ${EMBER}.0) {
    // Cold and dark until light arrives, then it breathes
    float breath = 0.86 + 0.14 * sin(uTime * 1.6 + vLuck * 12.0);
    float heart = 1.0 - smoothstep(0.35, 1.0, vMark.z * length(at));
    vec3 cold = mix(sketch * 0.86, moon * 0.62, uNightFactor);
    vec3 warm = mix(vec3(0.80, 0.30, 0.12), vec3(1.0, 0.84, 0.42), heart * breath);
    if (dot(at, at) < 0.0001 && vMark.z < 0.5) warm = pigment * mix(0.72, 1.18, smoothstep(-0.2, 0.9, N.y) * breath);
    col = mix(cold, warm, paint);
  } else if (kind == ${FLAME}.0) {
    // Yellow at the root, orange above, with a red rim where the paint pooled
    float up = clamp(at.y, 0.0, 1.0);
    vec3 hot = mix(vec3(1.0, 0.84, 0.36), pigment, smoothstep(0.05, 0.50, up));
    col = mix(hot, vec3(0.80, 0.22, 0.08), smoothstep(0.70, 0.98, vMark.z) * smoothstep(0.15, 0.5, up) * 0.6);
  }
  gl_FragColor = vec4(pow(max(col, vec3(0.0)), vec3(2.2)), 1.0);
}
`;

const materials = new WeakMap<object, THREE.ShaderMaterial>();

const stillMaterials = new WeakMap<object, THREE.ShaderMaterial>();
const calmMaterials = new WeakMap<object, THREE.ShaderMaterial>();

function treeMaterial(shared: PainterlyUniforms, kind: WoodlandKind): THREE.ShaderMaterial {
  const sways = kind === 'pine', calm = kind === 'bramble';
  const known = sways ? materials : calm ? calmMaterials : stillMaterials;
  let mat = known.get(shared);
  if (!mat) {
    mat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: shared.uTime,
        uSways: { value: Number(sways) },
        uCalm: { value: Number(calm) },
        uParchmentGrain: shared.uParchmentGrain,
        uLightMap: shared.uLightMap,
        uLightMapWorldHalf: shared.uLightMapWorldHalf,
        uShadowMap: shared.uShadowMap,
        uShadowMatrix: shared.uShadowMatrix,
        uShadowTexelSize: shared.uShadowTexelSize,
        uHasShadowMap: shared.uHasShadowMap,
        uNightFactor: shared.uNightFactor,
        uLightDir: shared.uLightDir,
        uParchment: shared.uParchment,
        uTwilight: shared.uTwilight,
        uSeasonFoliage: shared.uSeasonFoliage,
      },
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      side: THREE.DoubleSide,
    });
    mat.userData.sharedMaterial = true;
    mat.userData.sharedTexture = true;
    known.set(shared, mat);
  }
  return mat;
}

/** One tree, thicket, building or relic. Those of the same kind and variant share a model, so many can be drawn at once. */
export function createTree(shared: PainterlyUniforms, kind: WoodlandKind, variant: number, scale: number): THREE.Mesh {
  const v = ((variant % TREE_VARIANTS) + TREE_VARIANTS) % TREE_VARIANTS;
  const key = kind + v;
  let geo = modelCache.get(key);
  if (!geo) modelCache.set(key, geo = MODELS[kind](v));
  const mesh = new THREE.Mesh(geo, treeMaterial(shared, kind));
  mesh.name = 'tree_' + kind;
  mesh.scale.setScalar(scale);
  mesh.castShadow = true;
  mesh.raycast = () => {};
  mesh.userData.sharedGeometry = true;
  mesh.userData.sharedMaterial = true;
  return mesh;
}
