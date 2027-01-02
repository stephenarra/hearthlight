import * as THREE from 'three';
import { GRID_SIZE, TILE_SIZE } from '../game/constants';
import type { PainterlyUniforms } from './shaders/painterlyShader';
import { LIGHT_GLSL, PAINT_GLSL, STANDS_UP, colourFrom, paintUniforms, WIND_GLSL } from './shaders/paint';
import { toSrgbColor } from './shaders/painterlyShader';
import { BRIDGE_HALF_LENGTH, bridgeDeckHeight } from './villageLayout';
import { HEARTH_TOP } from './villageLayout';

/**
 * The trees of the wood, modelled the way an illustrator builds them: a twisted trunk, then
 * hundreds of overlapping leaf dabs, each one a small curved shape in space.
 * In the dark every dab is a pen scallop on paper. When light arrives, pigment climbs from the roots.
 */
export type WoodlandKind = 'pine' | 'thorn' | 'acorn_tower' | 'beehive' | 'hearth' | 'lantern_post' | 'lantern_lamp' | 'ember_heart' | 'glowroot' | 'bridge';
export const TREE_VARIANTS = 3;
/** Every building is drawn from a number, and no two numbers give the same one. */
export const BUILDING_VARIANTS = 21;
const BUILT: ReadonlySet<WoodlandKind> = new Set(['bridge', 'acorn_tower', 'beehive', 'hearth', 'lantern_post', 'lantern_lamp']);
/** Which one stands on a tile. It is always the same one there, and tiles that touch never share one. */
export const buildingVariant = (x: number, y: number) => (x * 5 + y) % BUILDING_VARIANTS;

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
const SLAB = 17;
const GLOW = 18;
const TIMBER = 20;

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
    const ball = new THREE.IcosahedronGeometry(1, 1);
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
    const ball = new THREE.IcosahedronGeometry(1, 2);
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

  /** A flat piece with the pen run round its edge: a plank, a tile, one face of a block. Corners go round it. */
  slab(corners: [V3, V3, V3, V3], color: THREE.Color, luck: number, kind = SLAB): void {
    const [a, b, c, d] = corners;
    const n = b.clone().sub(a).cross(d.clone().sub(a)).normalize();
    const at = a.clone().add(c).multiplyScalar(0.5);
    const first = ([[a, 0, 0], [b, 1, 0], [c, 1, 1], [d, 0, 1]] as const).map(([p, u, v]) => this.vertex(p, n, color, u, v, 0, kind, at, luck))[0];
    this.index.push(first, first + 1, first + 2, first, first + 2, first + 3);
  }

  /** A squared timber or a dressed stone: a box from one end to the other. */
  beam(from: V3, to: V3, wide: number, deep: number, color: THREE.Color, luck: number, across?: V3): void {
    const along = to.clone().sub(from).normalize();
    const hint = across ?? (Math.abs(along.y) > 0.9 ? v3(1, 0, 0) : UP);
    const side = hint.clone().addScaledVector(along, -hint.dot(along)).normalize();
    const face = along.clone().cross(side);
    const corner = (end: V3, i: number, j: number) => end.clone().addScaledVector(side, i * wide / 2).addScaledVector(face, j * deep / 2);
    const ring = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
    for (let k = 0; k < 4; k++) {
      const [i, j] = ring[k], [x, y] = ring[(k + 1) % 4];
      this.slab([corner(from, i, j), corner(from, x, y), corner(to, x, y), corner(to, i, j)], color, luck);
    }
    for (const end of [from, to]) {
      const q = ring.map(([i, j]) => corner(end, i, j)) as [V3, V3, V3, V3];
      this.slab(end === from ? q.reverse() as [V3, V3, V3, V3] : q, color, luck);
    }
  }

  /**
   * A length of timber split and shaped by hand. It tapers, bends a little, keeps some of the round of the log, and no two cuts are square.
   * It always starts and ends where it is told to, so joints meet. `bend` pushes its middle that way: a sagging rail, a brace cut from a curved branch.
   */
  hewn(from: V3, to: V3, wide: number, deep: number, color: THREE.Color, luck: number, o: { across?: V3; bend?: V3; bow?: number; taper?: number; round?: number } = {}): void {
    const rng = mulberry(Math.floor(luck * 1e6) + 7);
    const wob = (k: number) => (rng() - 0.5) * 2 * k;
    const long = from.distanceTo(to), along = to.clone().sub(from).normalize();
    const hint = o.across ?? (Math.abs(along.y) > 0.9 ? v3(1, 0, 0) : UP);
    const side = hint.clone().addScaledVector(along, -hint.dot(along)).normalize();
    const face = along.clone().cross(side);
    const bow = (o.bow ?? 0.030) * long, taper = o.taper ?? 0.10;
    const lean = [wob(bow), wob(bow)], wave = [wob(bow * 0.5), wob(bow * 0.5)];
    const hw = wide / 2, hd = deep / 2, cut = (o.round ?? 0.62) * Math.min(hw, hd), a = 1 - cut / hw, b = 1 - cut / hd;
    const ring = [[1, -b], [1, b], [a, 1], [-a, 1], [-1, b], [-1, -b], [-a, -1], [a, -1]];
    const rings = Math.max(3, Math.min(8, Math.round(long / 0.075)));
    const first = this.pos.length / 3, caps: V3[][] = [];
    const thin = Math.min(wide, deep);
    for (let i = 0; i <= rings; i++) {
      const t = i / rings, arc = Math.sin(t * Math.PI), twice = Math.sin(t * Math.PI * 2);
      const mid = from.clone().lerp(to, t).addScaledVector(side, lean[0] * arc + wave[0] * twice).addScaledVector(face, lean[1] * arc + wave[1] * twice);
      if (o.bend) mid.addScaledVector(o.bend, arc);
      const fat = 1 + taper * (0.5 - t) * 2 + wob(0.05);
      const cap: V3[] = [];
      let round_ = 0; // measured round the log, so the grain is the same size on a pole and on a wide board
      for (let k = 0; k <= 8; k++) {
        const [x, y] = ring[k % 8];
        const p = k === 8 ? cap[0].clone() : mid.clone().addScaledVector(side, x * hw * fat + wob(thin * 0.055)).addScaledVector(face, y * hd * fat + wob(thin * 0.055));
        // Nobody saws quite square
        if (k < 8 && (i === 0 || i === rings)) p.addScaledVector(along, wob(thin * 0.14));
        if (k) round_ += Math.hypot((ring[k % 8][0] - ring[k - 1][0]) * hw, (ring[k % 8][1] - ring[k - 1][1]) * hd);
        cap.push(p);
        const flat = Math.abs(x) === 1;
        const n = side.clone().multiplyScalar(Math.sign(x) * (flat ? 1 : 0.42)).addScaledVector(face, Math.sign(y) * (flat ? 0.42 : 1)).normalize();
        this.vertex(p, n, color, round_ * 4, t * long, 0, TIMBER, mid, luck);
      }
      caps.push(cap);
    }
    for (let i = 0; i < rings; i++) for (let k = 0; k < 8; k++) {
      const p = first + i * 9 + k, q = p + 9;
      this.index.push(p, q, p + 1, p + 1, q, q + 1);
    }
    for (const [cap, n] of [[caps[0], along.clone().negate()], [caps[rings], along]] as const) {
      const mid = cap.slice(0, 8).reduce((sum, p) => sum.add(p), v3(0, 0, 0)).multiplyScalar(1 / 8);
      const c = this.vertex(mid, n, color, 0, 0, 1, TIMBER, mid, luck);
      cap.forEach((p, k) => { this.vertex(p, n, color, ring[k % 8][0], ring[k % 8][1], 1, TIMBER, mid, luck); if (k) this.index.push(c, c + k, c + k + 1); });
    }
  }

  /** A few turns of straw rope round a joint. */
  lashing(at: V3, along: V3, radius: number, luck: number): void {
    const axis = along.clone().normalize();
    const side = (Math.abs(axis.y) > 0.9 ? v3(1, 0, 0) : UP.clone()).addScaledVector(axis, -(Math.abs(axis.y) > 0.9 ? axis.x : axis.y)).normalize();
    const face = axis.clone().cross(side);
    const turns = Array.from({ length: 19 }, (_, i) => {
      const a = (i / 18) * Math.PI * 2 * 2.6 + luck * 6;
      return at.clone().addScaledVector(side, Math.cos(a) * radius).addScaledVector(face, Math.sin(a) * radius).addScaledVector(axis, (i / 18 - 0.5) * 0.042);
    });
    this.limb(turns, [0.0095, 0.0095], toSrgbColor('#B79A62'), luck, PLAIN, 2, 0, 5);
  }

  /** Lean the whole thing, as old buildings do. Its feet stay where they are. */
  lean(x: number, z: number): void {
    for (let i = 0; i < this.pos.length; i += 3) { const h = Math.max(0, this.pos[i + 1]); this.pos[i] += x * h; this.pos[i + 2] += z * h; }
  }

  /** Swap left and right as the player sees it. */
  mirror(): void {
    for (const [list, size] of [[this.pos, 3], [this.nor, 3], [this.pivot, 4]] as const) {
      for (let i = 0; i < list.length; i += size) { const x = list[i]; list[i] = list[i + 2]; list[i + 2] = x; }
    }
    for (let i = 0; i < this.index.length; i += 3) { const a = this.index[i]; this.index[i] = this.index[i + 1]; this.index[i + 1] = a; }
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
function thorn(variant: number): THREE.BufferGeometry {
  const rng = mulberry(5309 + variant * 131);
  const m = new Model();
  const cane = toSrgbColor('#54473A');
  const berry = toSrgbColor('#4A3C4A');
  const g = greens('#34492F', '#4C6638', '#6C8344', '#6C8344');
  m.clump(v3(0, 0.10, 0), 0.34, 0.19, 0.30, g, rng, 0.215);
  m.clump(v3(0.17 - variant * 0.15, 0.17, -0.06), 0.20, 0.15, 0.19, g, rng, 0.190);
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + variant + rng() * 0.6;
    const out = v3(Math.cos(a), 0, Math.sin(a));
    const curve = m.limb([out.clone().multiplyScalar(0.06).setY(0.22), out.clone().multiplyScalar(0.16).setY(0.35), out.clone().multiplyScalar(0.28).setY(0.31), out.clone().multiplyScalar(0.36).setY(0.16)],
      [0.015, 0.014, 0.011, 0.006], cane, rng(), PLAIN, 3, 2, 6);
    for (const t of [0.35, 0.55, 0.75]) {
      const at = curve.getPoint(t);
      m.limb([at, at.clone().addScaledVector(out, 0.035).add(v3(0, 0.03, 0)), at.clone().addScaledVector(out, 0.065).add(v3(0, 0.05, 0))], [0.016, 0.009, 0.001], cane, rng(), PLAIN, 1, 0, 4);
    }
  }
  for (let i = 0; i < 3; i++) {
    const a = i * 2.1 + variant;
    // Berries hang in threes, not dotted about
    const at = v3(Math.cos(a) * 0.28, 0.20 + rng() * 0.07, Math.sin(a) * 0.25);
    for (let k = 0; k < 3; k++) m.core(at.clone().add(v3(Math.cos(k * 2.1) * 0.026, k * 0.014, Math.sin(k * 2.1) * 0.026)), 0.024, 0.025, 0.024, berry, rng());
  }
  return m.geometry();
}

/** What the village is made of. Everything the animals built uses these and nothing else. */
const OAK = ['#5C4635', '#6C5541', '#483729'].map(toSrgbColor);
const TILES = ['#8C4630', '#94492F', '#84402B', '#9A5036'].map(toSrgbColor);
const SANDSTONE = ['#A58C74', '#B09A80', '#957C66'].map(toSrgbColor);
/** Picked up off the ground, not dressed. Warm, so it never looks blue. */
const FIELDSTONE = toSrgbColor('#A39A8B');
const STRAW = toSrgbColor('#C99F4E');
const IRON = toSrgbColor('#3B3735');

/** Never white or grey: pale cloth reads as a hole. */
const CLOTH = ['#A4492F', '#D9B25E'].map(toSrgbColor);

/** The small thing somebody added, in turn. What each is for is written in docs/models.md. */
export const EXTRAS = {
  hearth: ['wood', 'kettle', 'stool'],
  acorn_tower: ['woodpile', 'pennant', 'plain', 'woodpile', 'bucket', 'acorn', 'plain'],
  beehive: ['hat', 'plain', 'plain', 'small', 'plain', 'cloth', 'plain'],
  lantern_post: ['ivy', 'plain', 'birdhouse', 'plain', 'ribbon', 'prop', 'plain'],
  bridge: ['rod', 'mended', 'plain', 'plain', 'ribbon', 'ivy', 'bucket'],
} as const;

/** Random numbers for one building's quirks: sizes, leans, and which small extra somebody has added. */
function quirks(variant: number, salt: number) {
  const rng = mulberry(variant * 7919 + salt);
  for (let i = 0; i < 3; i++) rng();
  return { rng, between: (lo: number, hi: number) => lo + rng() * (hi - lo), pick: <T>(list: readonly T[]): T => list[Math.floor(rng() * list.length)] };
}

/** A pole with a little flag cut from old cloth. */
function pennant(m: Model, foot: V3, tall: number, color: THREE.Color, luck: number): void {
  const top = foot.clone().add(v3(0.01, tall, 0));
  m.beam(foot, top, 0.022, 0.022, OAK[2], luck);
  const fly = v3(0.17, -0.055, -0.06);
  m.slab([top.clone().add(v3(0, -0.13, 0)), top.clone().add(fly).add(v3(0, -0.03, 0)), top.clone().add(fly), top.clone().add(v3(0, -0.01, 0))], color, luck);
}

/**
 * The squirrels' lookout: the stump of a great tree with a door in it, a small fenced deck on top, and one roof like a hat.
 * Squirrels never build the same one twice: height, lean, roots, boards and roof wash all wander, and most have one small extra.
 */
function acornTower(variant: number): THREE.BufferGeometry {
  const rng = mulberry(4409 + variant * 977);
  const q = quirks(variant, 11);
  const extra = EXTRAS.acorn_tower[variant % 7];
  const m = new Model();
  // The map is seen from high up, so the deck and roof stay narrow or they would hide the trunk
  const DECK = q.between(0.60, 0.66), EDGE = 0.245;
  const EAVE = DECK + q.between(0.27, 0.30), PEAK = EAVE + q.between(0.25, 0.30), WIDE = q.between(0.275, 0.295);
  const sides = [[1, 1], [-1, 1], [-1, -1], [1, -1]];
  const pale = OAK[1].clone().lerp(STRAW, 0.34);
  const { door, wide } = oldStump(m, DECK, q, rng);
  planks(m, q, EDGE, DECK, 4, 0.044, rng);
  const posts = sides.map(([x, z]) => v3(x * (EDGE - 0.030), DECK, z * (EDGE - 0.030)));
  posts.forEach((p, i) => {
    m.hewn(p.clone().setY(DECK - 0.03), v3(p.x * 0.96, EAVE + 0.06, p.z * 0.96), 0.058, 0.058, OAK[i % 2 ? 0 : 2], rng(), { round: 0.85, taper: 0.14, bow: 0.05 });
    // A fence of split boards on each side. The near corner is left open
    const n = posts[(i + 1) % 4], along = n.clone().sub(p).normalize(), out = v3(along.z, 0, -along.x).multiplyScalar(0.028 * (along.z * p.x - along.x * p.z > 0 ? 1 : -1));
    const from = i === 0 ? 0.40 : 0.07, to = i === 3 ? 0.60 : 0.93;
    for (let t = from; t < to - 0.03;) {
      const w = q.between(0.064, 0.094), at = p.clone().lerp(n, t + w / 1.2).add(out), tip = q.between(-0.012, 0.012);
      m.hewn(at.clone().setY(DECK - 0.045), at.clone().addScaledVector(along, tip).setY(DECK + q.between(0.105, 0.175)), w * 0.60, 0.022, pale.clone().multiplyScalar(q.between(0.86, 1.16)), rng(), { across: along, round: 0.5, taper: q.between(0, 0.14), bow: 0.012 });
      t += w * 1.22;
    }
  });
  const clay = TILES[0].clone().lerp(q.pick(TILES), 0.7).multiplyScalar(q.between(0.92, 1.14));
  hatRoof(m, WIDE, EAVE, PEAK, clay, q, rng);
  // The old tree has one branch left. A basket hangs from it, heaped with acorns big enough to see from above
  const tip = v3(0.47, DECK * 0.50 + 0.30, -0.17), at = v3(0.43, DECK * 0.50, -0.16);
  m.hewn(v3(0.15, DECK * 0.62, -0.05), tip, 0.075, 0.075, OAK[0], rng(), { round: 0.95, taper: 0.45, bow: 0.05 });
  m.limb([tip, tip.clone().lerp(at, 0.4), at.clone().setY(at.y + 0.10)], [0.010, 0.010], STRAW, rng(), PLAIN, 2, 0, 5);
  m.turned(at, [[0.080, 0], [0.104, 0.055], [0.112, 0.095], [0.095, 0.098], [0.01, 0.08]], STRAW.clone().multiplyScalar(0.80), PLAIN, rng(), 16);
  const spin = q.between(0, 6.28);
  for (let i = 0; i < 5; i++) {
    const a = i * 1.5708 + spin, out = i < 4 ? 0.060 : 0;
    // Each lies on its side, so the nut and its dark cap both show
    const lie = v3(Math.cos(a * 2.3), 0.25, Math.sin(a * 2.3)).normalize();
    acorn(m, at.clone().add(v3(Math.cos(a) * out, i < 4 ? 0.120 : 0.180, Math.sin(a) * out)), lie, 0.92, rng);
  }
  const front = v3(Math.cos(door), 0, Math.sin(door));
  m.stone(front.clone().multiplyScalar(wide(door, 0.1) + 0.075).setY(0.004), 0.100, 0.036, 0.088, FIELDSTONE, rng);
  if (extra === 'woodpile') {
    // Winter logs, stacked between two roots
    const side = door + 1.25, out = v3(Math.cos(side), 0, Math.sin(side)), along = v3(-out.z, 0, out.x);
    for (const [row, slot] of [[0, -1], [0, 0], [0, 1], [1, -0.5], [1, 0.5]]) {
      const mid = out.clone().multiplyScalar(0.43).addScaledVector(along, slot * 0.100).setY(0.045 + row * 0.085), half = q.between(0.110, 0.135);
      m.hewn(mid.clone().addScaledVector(out, -half), mid.clone().addScaledVector(out, half), 0.096, 0.096, OAK[slot === 0 ? 0 : 1].clone().multiplyScalar(q.between(0.95, 1.2)), rng(), { round: 0.95 });
    }
  } else if (extra === 'pennant') {
    pennant(m, v3(0, PEAK, 0), 0.19, q.pick(CLOTH), rng());
  } else if (extra === 'bucket') {
    // Lunch goes up on a rope
    const top = v3(-0.10, DECK - 0.04, EDGE + 0.13), low = DECK - q.between(0.26, 0.34);
    m.hewn(v3(-0.10, DECK - 0.04, 0.12), top, 0.040, 0.040, OAK[2], rng(), { round: 0.9, taper: 0.25 });
    m.limb([top, top.clone().setY(low + 0.16), top.clone().setY(low + 0.10)], [0.007, 0.007], STRAW, rng(), PLAIN, 2, 0, 5);
    m.turned(top.clone().setY(low), [[0.05, 0], [0.068, 0.10], [0.055, 0.10], [0.01, 0.08]], OAK[1], PLAIN, rng(), 12);
  } else if (extra === 'acorn') {
    acorn(m, v3(0, PEAK + 0.10, 0), v3(0, 1, 0), 1.05, rng, true);
  }
  m.lean(q.between(-0.050, 0.050), q.between(-0.050, 0.050));
  if (q.rng() < 0.5) m.mirror();
  return m.geometry();
}

/** What is left of a great tree, hollowed out to live in: wide spreading roots, a round door and one small lit window. Says which way the door faces, and how wide the trunk is at any angle and height. */
function oldStump(m: Model, top: number, q: ReturnType<typeof quirks>, rng: () => number): { door: number; wide: (angle: number, up: number) => number } {
  const AROUND = 24, UPWARD = 7, luck = rng(), turn = q.between(-0.15, 0.15), bark = OAK[0].clone().multiplyScalar(q.between(0.94, 1.08));
  // Roots spread to either side of the door, never across it
  const DOOR = Math.PI / 4 + 0.10 + turn;
  const roots = [0.75, 1.75, 2.75, 3.75, 4.75, 5.60].map((a) => ({ at: DOOR + a + q.between(-0.12, 0.12), far: q.between(0.15, 0.25) }));
  const wide = (a: number, t: number) => {
    const foot = Math.pow(1 - t, 3.2);
    let r = 0.245 + 0.045 * foot + 0.030 * t * t + 0.008 * Math.sin(a * 5 + luck * 9);
    for (const { at, far } of roots) { const d = Math.atan2(Math.sin(a - at), Math.cos(a - at)); r += far * foot * Math.exp(-d * d * 9) + 0.014 * Math.exp(-d * d * 12); }
    return r;
  };
  const at = (a: number, t: number) => v3(Math.cos(a) * wide(a, t), -0.03 + (top + 0.01) * t, Math.sin(a) * wide(a, t));
  const start = m.pos.length / 3;
  for (let j = 0; j <= UPWARD; j++) for (let i = 0; i <= AROUND; i++) {
    const a = (i / AROUND) * Math.PI * 2, t = Math.pow(j / UPWARD, 1.5);
    const n = at(a, Math.min(1, t + 0.02)).sub(at(a, Math.max(0, t - 0.02))).cross(at(a + 0.03, t).sub(at(a - 0.03, t))).normalize();
    m.vertex(at(a, t), n, bark, i / AROUND, t * top, 0, BARK, v3(0, t * top, 0), luck);
  }
  for (let j = 0; j < UPWARD; j++) for (let i = 0; i < AROUND; i++) { const k = start + j * (AROUND + 1) + i, b = k + AROUND + 1; m.index.push(k, b, k + 1, k + 1, b, b + 1); }
  const hole = (a: number, y: number, rx: number, ry: number, kind: number) => {
    const out = v3(Math.cos(a), 0.06, Math.sin(a)).normalize(), t = (y + 0.03) / (top + 0.01);
    m.opening(v3(Math.cos(a), 0, Math.sin(a)).multiplyScalar(wide(a, t) + 0.022).setY(y), out, rx, ry, kind, rng(), true);
  };
  hole(DOOR, 0.130, 0.092, 0.140, HOLLOW);
  hole(DOOR + 0.50, 0.400, 0.050, 0.064, WINDOW);
  return { door: DOOR, wide };
}

/** One roof over everything, like a hat: four sagging slopes, a dark pole down each corner, and the pole ends tied in a tuft at the peak. */
function hatRoof(m: Model, wide: number, eave: number, peak: number, color: THREE.Color, q: ReturnType<typeof quirks>, rng: () => number): void {
  const ACROSS = 5, DOWN = 4, THICK = 0.040, sag = q.between(0.018, 0.038), wash = q.rng();
  const tip = [q.between(-0.025, 0.025), q.between(-0.025, 0.025)];
  const drop = (t: number) => peak + (eave - peak) * Math.pow(t, 0.82);
  for (let s = 0; s < 4; s++) {
    const a = s * Math.PI / 2, d = v3(Math.round(Math.cos(a)), 0, Math.round(Math.sin(a))), e = v3(-d.z, 0, d.x);
    const luck = (wash + s * 0.27) % 1;
    const at = (x: number, t: number, lift = 0) => {
      const ragged = t > 0.99 ? 0.009 * (Math.sin(x * 9 + s * 2 + wash * 9) + Math.sin(x * 17 + wash * 20)) : 0;
      const p = d.clone().multiplyScalar(wide * t).addScaledVector(e, wide * t * x);
      return p.add(v3(tip[0] * (1 - t), drop(t) - sag * (1 - x * x) * t + ragged + lift, tip[1] * (1 - t)));
    };
    const n = d.clone().multiplyScalar(peak - eave).add(v3(0, wide, 0)).normalize();
    const start = m.pos.length / 3;
    for (let j = 0; j <= DOWN; j++) for (let i = 0; i <= ACROSS; i++) {
      const x = (i / ACROSS) * 2 - 1, t = j / DOWN;
      m.vertex(at(x, t), n.clone().addScaledVector(e, x * 0.25).normalize(), color, 0.5 + x * t * 0.62, t, 0, SCALE, at(0, 0.5), luck);
    }
    for (let j = 0; j < DOWN; j++) for (let i = 0; i < ACROSS; i++) { const k = start + j * (ACROSS + 1) + i, b = k + ACROSS + 1; m.index.push(k, k + 1, b, k + 1, b + 1, b); }
    for (let i = 0; i < ACROSS; i++) {
      const x0 = (i / ACROSS) * 2 - 1, x1 = ((i + 1) / ACROSS) * 2 - 1;
      m.slab([at(x0, 1, -THICK), at(x1, 1, -THICK), at(x1, 1), at(x0, 1)], color.clone().multiplyScalar(0.62), luck, PLAIN);
    }
    // Big rounded tiles in ragged rows, no two quite the same red
    for (const [t, count] of [[0.74, 8], [0.50, 7], [0.26, 5], [0.03, 3]]) for (let i = 0; i < count; i++) {
      const x = ((i + 0.5) / count) * 2 - 1 + q.between(-0.05, 0.05), root = at(x * 0.95, t, 0.012), down = at(x, Math.min(1, t + 0.25)).sub(at(x, t)).normalize();
      const red = color.clone().lerp(q.pick(TILES), 0.5).multiplyScalar(q.between(0.84, 1.26));
      m.dab(root, down, n, n, (wide * 2 * (t + 0.25)) / count * 1.30, 0.150 + rng() * 0.040, red, rng(), SCALE, 0.05);
    }
    // The pole down this corner runs on past the peak
    const corner = d.clone().add(e).multiplyScalar(wide), low = corner.clone().multiplyScalar(1.03).setY(eave + 0.012), high = v3(tip[0], peak + 0.012, tip[1]);
    m.hewn(low, high, 0.036, 0.036, OAK[2], rng(), { round: 0.9, taper: 0.12, bow: 0.008, bend: v3(0, (drop(0.5) - (peak + eave) / 2) + 0.004, 0) });
    const past = corner.clone().multiplyScalar(-q.between(0.10, 0.19)).setY(peak + q.between(0.08, 0.13)).add(v3(tip[0], 0, tip[1]));
    m.hewn(high, past, 0.032, 0.032, OAK[2], rng(), { round: 0.9, taper: 0.25 });
  }
  m.lashing(v3(tip[0], peak + 0.014, tip[1]), UP, 0.040, rng());
}

/** A floor of split boards: none the same width or length, laid with gaps, and never quite level. */
function planks(m: Model, q: ReturnType<typeof quirks>, half: number, y: number, count: number, thick: number, rng: () => number): void {
  const wide = Array.from({ length: count }, () => q.between(0.65, 1.35)), all = wide.reduce((a, b) => a + b, 0);
  let x = -half;
  wide.forEach((w, i) => {
    const size = (w / all) * half * 2, at = x + size / 2, skew = q.between(-0.008, 0.008);
    m.hewn(v3(at + skew, y + q.between(-0.006, 0.006), -half - q.between(-0.005, 0.030)), v3(at - skew, y + q.between(-0.006, 0.006), half + q.between(-0.015, 0.045)),
      thick, size - 0.008, OAK[i % 2].clone().multiplyScalar(q.between(0.90, 1.16)), rng(), { across: UP, round: 0.55, taper: q.between(-0.05, 0.05), bow: 0.008 });
    x += size;
  });
}

/** One acorn. Its cap points along `lie`, unless it stands the other way up. */
function acorn(m: Model, nut: V3, lie: V3, size: number, rng: () => number, upright = false): void {
  const d = lie.clone().multiplyScalar(upright ? -1 : 1);
  const at = (t: number) => nut.clone().addScaledVector(d, t * size);
  m.limb([at(-0.072), at(-0.034), at(0.034)], [0.004, 0.050 * size, 0.053 * size], toSrgbColor('#C27A3A'), rng(), PLAIN, 1, 0, 10);
  m.limb([at(0.020), at(0.045), at(0.074)], [0.063 * size, 0.056 * size, 0.006], toSrgbColor('#4E3426'), rng(), PLAIN, 1, 0, 10);
}

/** A straw skep on an oak stool, with bees about it. Each keeper winds the straw their own way. */
function beehive(variant: number): THREE.BufferGeometry {
  const rng = mulberry(8221 + variant * 977);
  const q = quirks(variant, 23);
  const extra = EXTRAS.beehive[variant % 7];
  const m = new Model();
  const SEAT = q.between(0.19, 0.27), K = q.between(0.270, 0.295);
  for (const [x, z] of [[1, 1], [-1, 1], [-1, -1], [1, -1]]) m.hewn(v3(x * q.between(0.25, 0.31), -0.05, z * q.between(0.25, 0.31)), v3(x * 0.19, SEAT, z * 0.19), 0.066, 0.066, OAK[0], rng(), { round: 0.9, taper: -0.14, bow: 0.09 });
  planks(m, q, K, SEAT, q.rng() < 0.5 ? 2 : 3, 0.054, rng);
  // Each round of rope bulges, so the outline is ribbed
  const skep = (at: V3, wide: number, tall: number, rounds: number, full: number, leanX: number, leanZ: number) => {
    const profile: Array<[number, number]> = [];
    for (let i = 0; i <= rounds * 3; i++) {
      const t = i / (rounds * 3);
      const r = wide * Math.pow(Math.max(0, 1 - Math.pow(t, full)), 0.56) + 0.010;
      profile.push([r + Math.abs(Math.sin(t * rounds * Math.PI)) * 0.018 * (1 - t * 0.5), t * tall]);
    }
    const from = m.pos.length;
    m.turned(at, profile, straw, SKEP, rng(), 16);
    // It has settled a little to one side
    for (let i = from; i < m.pos.length; i += 3) { const h = (m.pos[i + 1] - at.y) / tall; m.pos[i] += leanX * h * h; m.pos[i + 2] += leanZ * h * h; }
  };
  const straw = STRAW.clone().multiplyScalar(q.between(0.90, 1.10)).lerp(toSrgbColor('#B98E4A'), q.rng() * 0.4);
  const wide = extra === 'small' ? 0.212 : q.between(0.225, 0.252), tall = q.between(0.43, 0.56);
  const shift = extra === 'small' ? -0.055 : 0;
  const home = v3(shift, SEAT + 0.025, shift * 0.4);
  const lean = [q.between(-0.055, 0.055), q.between(-0.055, 0.055)];
  skep(home, wide, tall, Math.round(q.between(5.6, 8.4)), q.between(1.9, 2.8), lean[0], lean[1]);
  const face = Math.PI / 4 + q.between(-0.4, 0.4);
  const front = v3(Math.cos(face), 0.10, Math.sin(face)).normalize();
  m.opening(home.clone().add(v3(Math.cos(face), 0, Math.sin(face)).multiplyScalar(wide + 0.028)).setY(SEAT + 0.10), front, q.between(0.044, 0.055), q.between(0.050, 0.064), HOLLOW, 0.8, true);
  const crown = home.clone().add(v3(lean[0], tall, lean[1]));
  if (extra === 'hat') {
    // A cap of loose straw keeps the rain off
    for (let i = 0; i < 15; i++) {
      const a = (i / 15) * Math.PI * 2, side = v3(Math.cos(a), 0, Math.sin(a));
      const down = side.clone().multiplyScalar(0.75).add(v3(0, -0.66, 0)).normalize();
      const out = side.clone().multiplyScalar(0.66).add(v3(0, 0.75, 0)).normalize();
      m.dab(crown.clone().add(v3(0, 0.055, 0)).addScaledVector(side, 0.012), down, out, out, 0.095, q.between(0.19, 0.24), STRAW.clone().lerp(OAK[1], rng() * 0.55), rng(), SCALE, 0.04);
    }
    m.limb([crown.clone().add(v3(0, 0.02, 0)), crown.clone().add(v3(0, 0.07, 0)), crown.clone().add(v3(0.01, 0.13, 0))], [0.030, 0.026, 0.034], OAK[1], rng(), PLAIN, 3, 0, 8);
  } else if (extra === 'small') {
    skep(v3(0.185, SEAT + 0.025, 0.15), 0.092, 0.19, 4, 2.3, 0, 0);
    m.opening(v3(0.185 + 0.083, SEAT + 0.065, 0.15 + 0.083), v3(0.707, 0.1, 0.707).normalize(), 0.024, 0.028, HOLLOW, 0.8, true);
  } else if (extra === 'cloth') {
    // Somebody left a cloth drying on the edge
    const color = q.pick(CLOTH);
    m.slab([v3(K + 0.035, SEAT - 0.15, 0.20), v3(K + 0.035, SEAT - 0.13, -0.02), v3(K + 0.010, SEAT + 0.032, -0.03), v3(K + 0.010, SEAT + 0.032, 0.20)], color, rng());
    m.slab([v3(K + 0.010, SEAT + 0.032, 0.20), v3(K + 0.010, SEAT + 0.032, -0.03), v3(K - 0.055, SEAT + 0.034, -0.03), v3(K - 0.055, SEAT + 0.034, 0.20)], color, rng());
  }
  if (q.rng() < 0.5) m.mirror();
  return m.geometry();
}

/** Bees are loose dabs of straw and umber with a breath of pale wing. They are only ever paint: no line, no shape of their own. */
function bees(): THREE.BufferGeometry {
  const rng = mulberry(8221);
  const m = new Model();
  for (let i = 0; i < 5; i++) {
    const at = v3(0, 0.34 + rng() * 0.45, 0), luck = i / 5 + 0.05;
    for (const [x, w, h, c] of [[-0.014, 0.100, 0.070, '#F3E6C6'], [-0.030, 0.050, 0.085, '#6E4216']] as const) {
      m.dab(at, v3(1, 0, 0), UP, UP, w, h, toSrgbColor(c), luck, BEE);
      for (let k = m.pos.length - 30; k < m.pos.length; k += 3) m.pos[k] += x;
    }
  }
  return m.geometry();
}

/** The Fire: an old village hearth. One ring of big dressed stones, and an iron frame where the strings are tied. */
function hearth(variant: number): THREE.BufferGeometry {
  const rng = mulberry(7741 + variant * 977);
  const q = quirks(variant, 37);
  const m = new Model();
  const BLOCKS = 9, IN = 0.27, OUT = 0.41;
  const ring = (a: number, out: number, y: number) => v3(Math.cos(a) * out, y, Math.sin(a) * out);
  // No two blocks are quite the same width
  const cuts = Array.from({ length: BLOCKS }, (_, i) => ((i + q.between(-0.14, 0.14)) / BLOCKS) * Math.PI * 2 + variant);
  for (let i = 0; i < BLOCKS; i++) {
    const a0 = cuts[i] + 0.02, a1 = (cuts[i + 1] ?? cuts[0] + Math.PI * 2) - 0.02, mid = (a0 + a1) / 2;
    const top = 0.175 + rng() * 0.040, out = OUT + rng() * 0.014, luck = rng();
    const color = SANDSTONE[i % 3];
    // A pillow of stone: its shoulders are worn round, and it draws in at both ends
    const along = 5, around = 8, start = m.pos.length / 3, half = (a1 - a0) / 2, thick = (out - IN) / 2;
    const place = (u: number, v: number) => {
      const end = Math.pow(Math.max(0, 1 - Math.abs(u) ** 5), 0.2), c = Math.cos(v), n = Math.sin(v);
      const square = Math.pow(c ** 4 + n ** 4, -0.25);
      return ring(mid + u * half, (IN + out) / 2 + c * square * thick * (0.72 + 0.28 * end) + 0.012 * (1 - n), -0.05 + (top + 0.05) * (0.5 + 0.5 * n * square) * (0.70 + 0.30 * end));
    };
    for (let j = 0; j <= along; j++) for (let k = 0; k <= around; k++) {
      const u = -1 + (j / along) * 2, v = (k / around) * Math.PI * 2, near = u * 0.96;
      const n = place(near, v + 0.05).sub(place(near, v - 0.05)).cross(place(near + 0.03, v).sub(place(near - 0.03, v))).normalize();
      // The side by the flames has warmed
      const warm = color.clone().lerp(toSrgbColor('#D98A45'), 0.55 * Math.max(0, -Math.cos(v)) * Math.max(0.3, Math.sin(v)));
      m.vertex(place(u, v), n, warm, luck, luck, 0, STONE, v3(0, 0, 0), luck);
      if (j && k) { const d = start + j * (around + 1) + k, c = d - around - 1; m.index.push(c - 1, d - 1, c, c, d - 1, d); }
    }
  }
  const mid = m.vertex(v3(0, 0.06, 0), UP, OAK[2], 0, 0, 0, HOLLOW, v3(0, 0.06, 0), 0.37);
  for (let i = 0; i <= 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    m.vertex(ring(a, IN + 0.01, 0.06), UP, OAK[2], Math.cos(a), Math.sin(a), 1, HOLLOW, v3(0, 0.06, 0), 0.37);
    if (i) m.index.push(mid, mid + i + 1, mid + i);
  }
  for (let i = 0; i < 4; i++) {
    const a = i * 1.57 + 0.35;
    m.hewn(ring(a, 0.24, 0.085), ring(a + 0.3, 0.03, 0.19), 0.082, 0.078, OAK[i % 2 ? 2 : 0], rng(), { round: 0.9, taper: 0.18, bow: 0.012 });
  }
  // Three iron bars meet over the fire. None stands in front of it
  for (const a of [Math.PI / 4 + 1.45, Math.PI / 4 - 1.45, Math.PI / 4 + Math.PI]) {
    m.limb([ring(a, 0.37, 0.10), ring(a, 0.395, 0.48), ring(a, 0.28, 0.83), ring(a, 0.02, HEARTH_TOP - 0.04)], [0.021, 0.019, 0.018, 0.018], IRON, rng(), PLAIN, 2, 0, 7);
  }
  m.turned(v3(0, 0, 0), [[0.045, HEARTH_TOP - 0.07], [0.05, HEARTH_TOP - 0.03], [0.02, HEARTH_TOP - 0.01], [0.022, HEARTH_TOP + 0.03], [0.004, HEARTH_TOP + 0.06]], IRON, PLAIN, 0.5, 10);
  // Something of the household's is always left beside it
  const beside = ring(-0.35, 0.52, 0);
  const extra = EXTRAS.hearth[variant % 3];
  if (extra === 'wood') {
    for (const [z, y] of [[0, 0.045], [0.10, 0.045], [0.05, 0.125]]) m.limb([-0.10, 0, 0.10].map((x) => beside.clone().add(v3(x * 0.8, y, z - 0.05 + x * 0.5))), [0.048, 0.048, 0.045], OAK[1], rng(), PLAIN, 2, 0.2, 9);
  } else if (extra === 'kettle') {
    m.turned(beside, [[0.03, 0.0], [0.082, 0.03], [0.088, 0.08], [0.055, 0.125], [0.02, 0.14], [0.016, 0.16], [0.002, 0.165]], IRON, PLAIN, rng(), 14);
    m.limb([beside.clone().add(v3(0.07, 0.06, 0.03)), beside.clone().add(v3(0.12, 0.10, 0.05)), beside.clone().add(v3(0.14, 0.14, 0.06))], [0.020, 0.014, 0.011], IRON, rng(), PLAIN, 2, 0, 6);
  } else {
    m.turned(beside, [[0.10, 0.115], [0.105, 0.14], [0.01, 0.145]], OAK[1], PLAIN, rng(), 14);
    for (let k = 0; k < 3; k++) m.hewn(beside.clone().add(ring(k * 2.1, 0.10, -0.03)), beside.clone().add(ring(k * 2.1, 0.06, 0.12)), 0.034, 0.034, OAK[0], rng(), { round: 0.9 });
  }
  return m.geometry();
}

/** A crooked pole with a bent branch for an arm. The lamp hangs from it on its own, so it can swing. */
export const LAMP_HOOK = v3(0.255, 0.745, 0.03);
function lanternPost(variant: number): THREE.BufferGeometry {
  const rng = mulberry(2203 + variant * 977);
  const q = quirks(variant, 41);
  const extra = EXTRAS.lantern_post[variant % 7];
  const m = new Model();
  const thick = q.between(0.074, 0.090), top = q.between(0.81, 0.87);
  const foot = v3(q.between(-0.065, 0.045), -0.06, q.between(-0.055, 0.055));
  const post = (y: number) => foot.clone().lerp(v3(0, top, 0), (y + 0.06) / (top + 0.06));
  m.hewn(foot, v3(0, top, 0), thick, thick, q.pick(OAK), rng(), { round: 0.85, taper: 0.20, bow: 0.045 });
  if (q.rng() < 0.6) m.hewn(v3(0, top - 0.005, 0), v3(0.004, top + 0.034, 0), thick + 0.026, thick + 0.026, OAK[2], rng(), { round: 0.5 });
  // A short oak arm, pegged through the post, with one brace under it
  const arm = (x: number) => v3(x, 0.765 + x * lift, 0.03 * Math.max(0, x) / 0.255), lift = q.between(-0.02, 0.10), low = q.between(0.55, 0.61);
  m.hewn(arm(-q.between(0.06, 0.10)), arm(0.255 + q.between(0.030, 0.070)), 0.050, 0.048, OAK[1], rng(), { round: 0.9, taper: 0.24, bend: v3(0, q.between(0.012, 0.045), 0) });
  m.hewn(post(low), arm(0.145), 0.036, 0.036, OAK[0], rng(), { round: 0.9, taper: 0.15, bend: v3(0.030, -0.026, 0) });
  m.lashing(v3(0, 0.765, 0), UP, thick * 0.56, rng());
  if (extra === 'ivy') {
    for (let i = 0; i < 15; i++) {
      const y = 0.03 + i * 0.038, a = i * 0.85 + 0.3, side = v3(Math.cos(a), 0, Math.sin(a));
      m.dab(post(y).addScaledVector(side, thick * 0.62), v3(side.z * 0.5, -0.8, -side.x * 0.5).normalize(), side, side, 0.070, 0.075, MOSS[1].clone().lerp(MOSS[rng() < 0.5 ? 0 : 2], rng() * 0.7), rng());
    }
  } else if (extra === 'birdhouse') {
    const at = post(0.36).add(v3(0.0, 0, thick * 0.5 + 0.045));
    m.hewn(at.clone().add(v3(0, -0.055, 0)), at.clone().add(v3(0, 0.055, 0)), 0.095, 0.090, OAK[1], rng(), { round: 0.25 });
    for (const side of [-1, 1]) m.slab([at.clone().add(v3(side * 0.078, 0.045, 0.062)), at.clone().add(v3(side * 0.078, 0.045, -0.062)), at.clone().add(v3(0, 0.115, -0.062)), at.clone().add(v3(0, 0.115, 0.062))], TILES[1], rng());
    m.opening(at.clone().add(v3(0, 0.005, 0.048)), v3(0, 0, 1), 0.020, 0.022, HOLLOW, 0.5);
  } else if (extra === 'ribbon') {
    const color = q.pick(CLOTH), at = post(0.50);
    m.beam(at.clone().add(v3(0, -0.018, 0)), at.clone().add(v3(0, 0.018, 0)), thick + 0.014, thick + 0.014, color, rng());
    for (const x of [-0.015, 0.025]) m.slab([at.clone().add(v3(x - 0.02, -0.15 - x, 0.075)), at.clone().add(v3(x + 0.016, -0.14, 0.080)), at.clone().add(v3(x + 0.010, 0, thick * 0.5 + 0.010)), at.clone().add(v3(x - 0.010, 0, thick * 0.5 + 0.010))], color, rng());
  } else if (extra === 'prop') {
    m.hewn(v3(-0.10, -0.05, 0.20), post(0.34), 0.048, 0.048, OAK[1], rng(), { round: 0.9, bow: 0.06 });
  }
  return m.geometry();
}

/** A box lantern: a candle behind four horn panes, under a little shingled roof. It widens downward, so the panes show from above. */
function lanternLamp(variant: number): THREE.BufferGeometry {
  const rng = mulberry(2207 + variant * 977);
  const q = quirks(variant, 43);
  const m = new Model();
  const neck = q.between(0.062, 0.074), foot = q.between(0.100, 0.116), eave = neck + 0.030;
  const peak = -0.030, rim = peak - q.between(0.070, 0.105), end = rim - q.between(0.175, 0.205);
  const sides = [[1, 1], [-1, 1], [-1, -1], [1, -1]];
  const at = (i: number, out: number, y: number) => v3(sides[i % 4][0] * out, y, sides[i % 4][1] * out);
  m.limb([v3(0, 0.035, 0), v3(0.012, 0, 0), v3(0, peak - 0.01, 0)], [0.010, 0.010, 0.010], IRON, rng(), PLAIN, 2, 0, 6);
  const candle = q.rng(), bars = q.rng() < 0.5;
  const wood = OAK[2].clone().multiplyScalar(q.between(1.15, 1.40));
  for (let i = 0; i < 4; i++) {
    m.slab([at(i + 1, foot, end), at(i, foot, end), at(i, neck, rim), at(i + 1, neck, rim)], STRAW, candle, GLOW);
    m.beam(at(i, foot, end), at(i, neck, rim), 0.022, 0.022, wood, rng());
    if (bars) m.beam(at(i, foot, end).lerp(at(i, neck, rim), 0.78), at(i + 1, foot, end).lerp(at(i + 1, neck, rim), 0.78), 0.012, 0.012, wood, rng());
    const tip = v3(0, peak, 0);
    m.slab([at(i, eave, rim - 0.012), at(i + 1, eave, rim - 0.012), tip.clone().addScaledVector(at(i + 1, 1, 0), 0.008), tip.clone().addScaledVector(at(i, 1, 0), 0.008)], wood, rng());
  }
  m.beam(v3(0, end - 0.022, 0), v3(0, end + 0.004, 0), foot * 2 + 0.030, foot * 2 + 0.030, OAK[1], rng());
  return m.geometry();
}

/** A plank footbridge along x. Its top follows `bridgeDeckHeight`, which is where raiders put their feet. */
function bridge(variant: number): THREE.BufferGeometry {
  const rng = mulberry(6263 + variant * 977);
  const q = quirks(variant, 53);
  const extra = EXTRAS.bridge[variant % 7];
  const m = new Model();
  const BOARDS = 8, WIDE = 0.255, THICK = 0.045, END = BRIDGE_HALF_LENGTH;
  const top = (x: number, z: number, lift = 0) => v3(x, bridgeDeckHeight(x) + lift, z);
  for (const side of [-1, 1]) {
    // Two bent timbers carry the boards, on posts driven into the stream
    const at = [-END, -0.2, 0.2, END].map((x) => top(x, side * 0.19, -THICK - 0.03));
    for (let i = 0; i < 3; i++) m.hewn(at[i], at[i + 1], 0.060, 0.066, OAK[2], rng(), { taper: 0, bow: 0.01 });
    for (const x of [-0.30, 0.30]) m.hewn(v3(x * 1.08, -0.14, side * 0.215), top(x, side * 0.19, -0.05), 0.076, 0.076, OAK[2], rng(), { round: 0.9 });
  }
  const mended = extra === 'mended' ? 2 + Math.floor(q.rng() * 4) : -1;
  // Split boards, each as wide as its log allowed
  const widths = Array.from({ length: BOARDS }, () => q.between(0.68, 1.32)), total = widths.reduce((a, b) => a + b, 0);
  let reached = -END;
  for (let i = 0; i < BOARDS; i++) {
    const pace = (widths[i] / total) * END * 2, x = reached + pace / 2, lean = q.between(-0.014, 0.014);
    reached += pace;
    const along = top(x + pace / 2, 0).sub(top(x - pace / 2, 0)).normalize();
    const color = i === mended ? STRAW.clone().lerp(OAK[1], 0.35) : OAK[i % 2].clone().multiplyScalar(q.between(0.92, 1.18));
    m.hewn(top(x - lean, -WIDE - q.between(-0.020, 0.045), -THICK / 2), top(x + lean, WIDE + q.between(-0.010, 0.045), -THICK / 2), pace - 0.010, THICK, color, rng(), { across: along, round: 0.55, taper: q.between(-0.07, 0.07), bow: 0.010 });
  }
  // A worn stone step at each bank
  for (const side of [-1, 1]) m.stone(v3(side * (END + 0.035), 0.030, q.between(-0.03, 0.03)), 0.066, 0.055, q.between(0.18, 0.24), q.pick(SANDSTONE), rng);
  // Every third one was only ever given one rail
  const rails = variant % 3 === 2 ? [1] : [1, -1];
  const post = new Map<number, V3[]>();
  for (const side of rails) {
    const z = side * (WIDE - 0.012);
    const heads = [-0.46, 0, 0.46].map((x) => top(x + q.between(-0.015, 0.015), z + side * q.between(0, 0.022), q.between(0.20, 0.245)));
    heads.forEach((head, i) => m.hewn(top([-0.46, 0, 0.46][i], z, -0.06), head, 0.064, 0.064, OAK[0], rng(), { round: 0.9, taper: 0.16, bow: 0.05 }));
    for (let i = 0; i < 2; i++) {
      const drop = v3(0, -0.045, 0);
      const a = heads[i].clone().add(drop), b = heads[i + 1].clone().add(drop), on = b.clone().sub(a).normalize().multiplyScalar(0.045);
      m.hewn(a.sub(on), b.add(on), 0.042, 0.042, OAK[1], rng(), { round: 0.9, taper: q.between(-0.2, 0.2), bend: v3(0, q.between(-0.032, 0.004), 0) });
    }
    for (const head of heads) m.lashing(head.clone().add(v3(0, -0.045, 0)), UP, 0.040, rng());
    post.set(side, heads);
  }
  const near = post.get(1)!, end = near[q.rng() < 0.5 ? 0 : 2];
  if (extra === 'rod') {
    // Somebody is hoping for a trout
    const tip = v3(0.20, 0.50, WIDE + 0.27);
    m.limb([top(0.06, WIDE - 0.10, 0.01), v3(0.13, 0.38, WIDE + 0.08), tip], [0.013, 0.010, 0.006], OAK[1], rng(), PLAIN, 2, 0, 5);
    m.limb([tip, tip.clone().setY(0.28), tip.clone().setY(0.03)], [0.005, 0.005], STRAW, rng(), PLAIN, 2, 0, 5);
    m.core(tip.clone().setY(0.03), 0.026, 0.030, 0.026, CLOTH[0], rng(), PLAIN);
  } else if (extra === 'ribbon') {
    const color = q.pick(CLOTH), at = end.clone().add(v3(0, -0.085, 0));
    m.beam(at.clone().add(v3(0, -0.018, 0)), at.clone().add(v3(0, 0.018, 0)), 0.070, 0.070, color, rng());
    m.slab([at.clone().add(v3(-0.030, -0.13, 0.060)), at.clone().add(v3(0.020, -0.12, 0.064)), at.clone().add(v3(0.014, 0, 0.038)), at.clone().add(v3(-0.014, 0, 0.038))], color, rng());
  } else if (extra === 'ivy') {
    for (let i = 0; i < 9; i++) {
      const t = i / 8, a = i * 2.2;
      const at = end.clone().setY(THREE.MathUtils.lerp(0.06, end.y, t)).add(v3(Math.cos(a) * 0.034, 0, Math.sin(a) * 0.034));
      const out = v3(Math.cos(a), 0.3, Math.sin(a)).normalize();
      m.dab(at, out, out, out, 0.07, 0.085, MOSS[i % 2].clone(), rng());
    }
  } else if (extra === 'bucket') {
    const at = top(end.x * 0.72, WIDE - 0.095, 0);
    m.turned(at, [[0.045, 0], [0.060, 0.085], [0.048, 0.085], [0.01, 0.065]], OAK[1], PLAIN, rng(), 12);
  }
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

/** A root of the great tree that still flowers, and wakes the thorns. */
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

const MODELS = { bridge, pine, thorn, acorn_tower: acornTower, beehive, hearth, lantern_post: lanternPost, lantern_lamp: lanternLamp, ember_heart: emberHeart, glowroot };
const modelCache = new Map<string, THREE.BufferGeometry>();

const VERTEX = /* glsl */ `
#define TILE ${TILE_SIZE.toFixed(3)}
#define HALF_TILE ${GRID_SIZE % 2 ? '0.0' : '0.5'}  // tile middles fall on halves when the board is even
attribute vec3 aPigment;
attribute vec4 aMark;
attribute vec4 aPivot;
uniform float uTime;
uniform float uSways;
uniform float uNightFactor;
uniform float uCalm;
uniform float uWhole;
uniform float uClose;
uniform mat4 uShadowMatrix;
${LIGHT_GLSL}${WIND_GLSL}
varying vec3 vPigment;
varying vec4 vMark;
varying vec3 vNormalW;
varying vec3 vWorldPos;
varying float vHeight;
varying float vLuck;
varying vec4 vShadowCoord;
varying vec3 vView;
varying vec3 vStand; // where it stands
varying float vSize;
varying vec2 vHome; // the light where the whole thing stands
void main() {
  mat4 model = modelMatrix;
#ifdef USE_INSTANCING
  model = modelMatrix * instanceMatrix;
#endif
  vec3 home = (model * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
  vStand = home;
  float size = length(model[0].xyz);
  vSize = size;
  vec3 p = position;
  float kind = aMark.w;
  float luck = aPivot.w;
  vHome = lightAt(home.xz).rg;
  float lit = vHome.r;
  float blown = 0.0;
  bool leaf = kind == ${LEAF}.0 || kind == ${NEEDLE}.0;

  // An unlit thicket keeps its berries hidden and its canes thin until light opens it
  float shut = uCalm * (1.0 - smoothstep(${colourFrom('grown')}, lit));
  if (kind == ${CORE}.0 && distance(p, aPivot.xyz) < 0.06) p = mix(p, aPivot.xyz, shut);
  if (kind == ${PLAIN}.0) p = mix(p, aPivot.xyz, 0.25 * shut);
  if (leaf) p += normal * 0.05 * clamp(aMark.y, 0.0, 1.0) * shut;

  // Moss and tufts on a building or relic come with the light: small and unlit, they are only scribble
  if (leaf) p = mix(p, aPivot.xyz, uWhole * (1.0 - uClose) * (1.0 - smoothstep(${colourFrom('built')}, lit)));

  if (kind == ${BEE}.0) {
    // Bees come out with the light, and go in for the night
    float a = uTime * (1.3 + luck * 0.9) + luck * 40.0;
    float out_ = 0.40 + 0.11 * sin(uTime * 1.7 + luck * 25.0);
    vec3 o = (p - aPivot.xyz) * step(0.25, lit) * (1.0 - uNightFactor);
    float ca = cos(a + 1.57), sa = sin(a + 1.57);
    p = vec3(cos(a) * out_, aPivot.y + 0.06 * sin(uTime * 2.6 + luck * 31.0), sin(a) * out_) + vec3(o.x * ca - o.z * sa, o.y, o.x * sa + o.z * ca);
  } else {
    // In the dark a tree is a drawing and hardly stirs. Light lets the wind in:
    // the crown leans with it and every leaf answers late
    float alive = stirs(lit);
    float gust = windAt(home.xz);
    blown = gust * p.y * p.y * 0.030 * alive * uSways;
    if (leaf) {
      float tip = clamp(aMark.y, 0.0, 1.0);
      float flutter = sin(uTime * (1.7 + luck * 1.1) + luck * 40.0) * (0.40 + 0.75 * gust) * alive;
      p += normal * flutter * tip * (kind == ${NEEDLE}.0 ? 0.020 : 0.026);
    }
  }
  vec4 wp = model * vec4(p, 1.0);
  wp.xz += WIND * blown * size;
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
    // A trace of the real depth is kept, or near and far leaves fight over each pixel and it comes out speckled
    gl_Position.z = mix(gl_Position.z, flat_.z / flat_.w * gl_Position.w, shut * 0.97);
  }
}
`;

const FRAGMENT = /* glsl */ `
${PAINT_GLSL}
uniform float uWhole; // 1 = coloured all at once when its tile is lit, and not at all before, never cut in two by the edge of the light
uniform float uCalm; // 1 = no leaf is drawn on its own in the dark
uniform float uOminous; // 1 = sleeping relic rendered in a single ominous dusky indigo wash while unlit
uniform vec3 uOminousTint;
uniform vec3 uOminousInk;
uniform vec3 uSeasonFoliage;
varying vec3 vPigment;
varying vec4 vMark;
varying vec3 vNormalW;
varying vec3 vWorldPos;
varying vec2 vHome;
varying vec3 vStand;
varying float vSize;
varying float vHeight;
varying float vLuck;
varying vec4 vShadowCoord;
varying vec3 vView;

void main() {
  float kind = floor(vMark.w + 0.5);
  vec3 N = normalize(vNormalW);
  if (!gl_FrontFacing && kind < 1.0) N = -N;
  vec2 at = vMark.xy;
  vec4 lm = lightAt(vWorldPos.xz);
  float whole = uWhole * smoothstep(${colourFrom('built')}, vHome.r);
  lm.r = mix(lm.r, whole, uWhole);
  lm.g = mix(lm.g, max(lm.g, vHome.g * 0.6) * whole, uWhole);
  vec4 paper = texture2D(uParchmentGrain, vWorldPos.xz * 0.21 + vWorldPos.y * vec2(0.17, 0.29));
  // Colour is drawn up from the roots
  float climb = (1.0 - lm.r) * clamp(vHeight * 0.30, 0.0, 0.7);
  float paint = smoothstep(${colourFrom('grown')}, lm.r - climb + (paper.a - 0.5) * 0.30 * step(0.02, lm.r));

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
    pigment = mix(pigment, vec3(0.45, 0.53, 0.25), moss * mix(0.72, 0.28, uWhole));
  } else if (kind == ${STONE}.0) {
    // A second wash dried over the first, and lichen where the light sits. No cracks: they look like wood grain
    float wander = noise(vWorldPos.xz * 5.0 + vWorldPos.y * 7.0 + vLuck * 30.0);
    pigment *= mix(1.06, 0.88, wash(vWorldPos.xz * 7.0 + vWorldPos.y * 6.0 + vLuck * 40.0, 0.50));
    pigment *= 0.86 + 0.30 * wander;
    pigment = mix(pigment, vec3(0.56, 0.58, 0.36), smoothstep(0.56, 0.72, noise(vWorldPos.xz * 9.0 + 3.0)) * smoothstep(0.1, 0.8, N.y) * 0.45);
    pigment *= mix(0.74, 1.0, smoothstep(-0.02, 0.16, vHeight));
  } else if (kind == ${PLAIN}.0 && uCalm < 0.5 && vMark.z < 0.5) {
    // Small things get a wash that runs too, never one flat colour
    float run = noise(vWorldPos.xz * 11.0 + vWorldPos.y * 9.0 + vLuck * 30.0);
    pigment *= mix(1.26, 0.72, smoothstep(0.22, 0.80, run));
  } else if (kind == ${PLAIN}.0 && vMark.z > 0.5) {
    float spot = smoothstep(0.17, 0.13, min(min(length(at - vec2(0.30, 0.34)), length(at - vec2(-0.42, 0.22))), min(length(at - vec2(0.04, -0.36)), length(at - vec2(-0.08, 0.72)))));
    pigment = mix(pigment, vec3(0.96, 0.91, 0.80), spot);
  }

  if (leafy && uCalm > 0.5) {
    // A thicket is one broad wash that wanders from light to dark. Single leaves are only hinted at
    float drift = noise(vWorldPos.xz * 4.5 + vWorldPos.y * 3.0);
    pigment = mix(pigment, mix(vec3(0.27, 0.37, 0.19), vec3(0.47, 0.56, 0.29), smoothstep(0.25, 0.75, drift * 0.7 + clamp(N.y, 0.0, 1.0) * 0.3)), 0.62);
    tuck = mix(0.86, tuck, 0.45);
    line *= 0.5;
  }
  // Small on screen, a thicket or a pine is a few big washes: lit on one side, shaded on the other
  float far_ = (1.0 - uWhole) * (1.0 - uClose);
  float mound = smoothstep(-0.26, 0.26, (vWorldPos.x - vStand.x) - (vWorldPos.z - vStand.z) + (noise(vWorldPos.xz * 6.0 + vWorldPos.y * 5.0) - 0.5) * 0.22);
  if (uCalm > 0.5) {
    // A thicket is shaded as the round mound it is, whichever way each leaf happens to point: sun on its top right
    vec3 from = (vWorldPos - vStand) / vSize;
    float turn = (from.x - from.z) * 0.85 + (from.y - 0.20) * 0.9 + (noise(vWorldPos.xz * 15.0 + vWorldPos.y * 11.0) - 0.5) * 0.34;
    mound = 0.50 * smoothstep(-0.30, -0.06, turn) + 0.50 * smoothstep(0.06, 0.26, turn);
  }
  if (far_ > 0.0) {
    vec3 green = uCalm > 0.5 ? mix(vec3(0.31, 0.42, 0.23), vec3(0.56, 0.64, 0.32), mound) : mix(vPigment, vec3(0.44, 0.58, 0.42), 0.45) * mix(0.84, 1.08, mound);
    if (leafy || kind == ${CORE}.0) pigment = mix(pigment, green, far_ * (uCalm > 0.5 ? 0.88 : 0.70));
    if (uCalm > 0.5) {
      if (kind == ${PLAIN}.0) pigment = mix(pigment, green * 0.62, far_ * 0.7);
      tuck = mix(tuck, 1.0, far_ * 0.75);
    } else tuck = mix(tuck, mix(0.84, 1.04, smoothstep(0.1, 0.8, at.y)), far_ * 0.7);
    line *= 1.0 - 0.8 * far_;
  }
  if (kind == ${TIMBER}.0) {
    if (vMark.z > 0.5) {
      // Cut ends are paler, with a ring or two
      float ring_ = length(at) * 2.1 + noise(at * 2.0 + vLuck * 20.0) * 0.5;
      pigment *= 1.20 - 0.24 * smoothstep(0.30, 0.10, abs(fract(ring_) - 0.5));
    } else {
      // One wash along the log, silvered where weather got at it, with soft streaks that follow the grain round a knot
      float long_ = at.y * 7.0 + vLuck * 40.0;
      float cell = floor(long_ * 0.55);
      vec2 eye = vec2((at.x - 0.15 - 0.7 * hash(vec2(cell, vLuck * 9.0))) * 5.0, (fract(long_ * 0.55) - 0.5) * 2.2);
      float knot = length(eye) + (noise(eye * 3.0 + cell) - 0.5) * 0.25;
      float has = step(0.45, hash(vec2(cell + 3.0, vLuck * 31.0)));
      float bendy = at.x * 15.0 + has * exp(-knot * knot * 2.0) * 1.3 * sign(eye.x) + noise(vec2(long_ * 0.7, 3.0)) * 1.2;
      float streak = noise(vec2(bendy, long_ * 0.55));
      float run = noise(vec2(at.x * 4.0, long_ * 0.45) + 17.0);
      pigment = mix(pigment * 1.20, pigment * 0.80, smoothstep(0.15, 0.85, run * 0.65 + streak * 0.35));
      pigment = mix(pigment, vec3(lum(pigment)) * vec3(1.10, 1.06, 0.98), 0.40 * smoothstep(0.45, 0.75, noise(vec2(at.x * 3.0, long_ * 0.3) + 50.0)));
      pigment *= 1.0 - 0.15 * smoothstep(0.55, 0.80, streak);
      pigment *= 1.0 - has * (0.34 * smoothstep(0.34, 0.10, knot) + 0.14 * smoothstep(0.12, 0.0, abs(knot - 0.52)));
      // Damp and moss creep up from the ground
      pigment = mix(pigment, vec3(0.42, 0.47, 0.27), 0.45 * smoothstep(0.17, 0.0, vHeight + (run - 0.5) * 0.14));
      line = (1.0 - paint) * 0.42 * max(smoothstep(0.64, 0.70, streak), has * smoothstep(0.10, 0.0, abs(knot - 0.42)));
    }
  }
  if (kind == ${SLAB}.0) {
    // One wash: it runs thin, pools at the far end and along the edges, and is never ruled in ink
    vec2 in_ = min(at, 1.0 - at);
    float run = noise(vec2(at.x * 1.6, at.y * 2.6) + vLuck * 30.0);
    pigment = mix(pigment * 1.20, pigment * 0.80, smoothstep(0.15, 0.95, at.y * 0.45 + run * 0.60));
    pigment *= 1.0 - 0.22 * smoothstep(0.16, 0.02, min(in_.x, in_.y * 2.0));
    // Without paint to tell one board from the next, a pencil line does it
    line = smoothstep(0.10, 0.03, in_.x) * 0.55 * (1.0 - paint);
  }
  if (kind == ${SKEP}.0) {
    // Rope, laid round and round and stitched down
    float round_ = at.y * 8.6;
    // The line between rounds is pressed harder in some places than others
    float press = 0.30 + 0.55 * smoothstep(0.30, 0.70, noise(vec2(at.x * 9.0, round_ * 1.3)));
    line = max(pen(round_, 0.060) * press, pen(at.x * 34.0 + round_ * 0.9, 0.07) * 0.18);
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

  // Seen from playing distance a painter lays one wash on each face and lets the small things go
  float afar = uWhole * (1.0 - uClose);
  if (leafy) { line *= 1.0 - 0.85 * afar; tuck = mix(tuck, 1.0, 0.6 * afar); }
  float drift = noise(vWorldPos.xz * 3.6 + vWorldPos.y * 4.0);
  if (kind == ${SCALE}.0) {
    bool clay = vPigment.r > vPigment.g * 1.55;
    vec3 flat_ = clay ? mix(vec3(0.71, 0.39, 0.26), vec3(0.52, 0.25, 0.18), smoothstep(0.25, 0.75, drift)) : vPigment;
    pigment = mix(pigment, flat_ * (0.94 + 0.12 * vLuck), afar * 0.86);
    tuck = mix(tuck, mix(0.90, 1.04, smoothstep(0.05, 0.65, at.y)), afar);
    line *= 1.0 - 0.92 * afar;
  } else if (kind == ${TIMBER}.0) {
    pigment = mix(pigment, vPigment * mix(1.16, 0.90, drift), afar * 0.80);
    line *= 1.0 - 0.8 * afar;
  } else if (kind == ${SKEP}.0) {
    line *= 1.0 - 0.45 * afar;
  } else if (kind == ${BARK}.0) {
    line *= 1.0 - 0.8 * afar;
  }
  // One side of everything built faces the light and the other turns away, so its shape reads without a line
  if (uWhole > 0.5) pigment *= mix(vec3(1.0), mix(vec3(0.76, 0.74, 0.80), (vPigment.r > vPigment.g * 1.55 ? vec3(1.12, 1.02, 1.06) : vec3(1.18, 1.16, 1.10)), smoothstep(-0.55, 0.55, N.x - N.z)), mix(0.45, 1.0, afar));

  float ndl = dot(N, normalize(uLightDir)) + (paper.b - 0.5) * 0.34;
  float body = smoothstep(-0.30, 0.12, ndl) * 0.55 + smoothstep(0.30, 0.62, ndl) * 0.45;
  body *= mix(0.62, 1.0, sunAt(vShadowCoord, 0.0045, 2.4));

  body = mix(body, mix(uCalm > 0.5 ? 0.38 : 0.30, 0.74, mound), far_ * (uCalm > 0.5 ? 0.85 : 0.55));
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
    value = kind == ${PLAIN}.0 ? mix(0.80, 0.52, uClose) : 0.84 - 0.12 * foot;
    nib = 0.0;
  }
  vec3 plainSketch = mix(uParchment * vec3(1.0, 0.985, 0.96) * value, vec3(0.27, 0.21, 0.18), nib * 0.86);
  // Match the unlit arch directly: subtle cool dark-blue wash (#2f415e) over warm paper in linear space.
  vec3 relicPaper = mix(uParchment * vec3(1.0, 0.985, 0.96), uOminousTint, 0.54) * value;
  vec3 relicSketch = mix(relicPaper, uOminousInk, nib * 0.86);
  vec3 sketch = mix(plainSketch, relicSketch, uOminous);

  // Three washes: cool shade, true colour, and a warm crest where the paper shows through
  float grain = (paper.r - 0.84) * 0.9;
  vec3 wash = mix(vec3(lum(pigment)), pigment, 1.12) * tuck * (1.0 + grain);
  vec3 shade = wash * vec3(0.60, 0.68, 0.76);
  vec3 crest = mix(wash * vec3(1.20, 1.15, 1.02), vec3(0.98, 0.94, 0.78), 0.10);
  vec3 lit = mix(mix(shade, wash, smoothstep(0.08, 0.46, body)), crest, smoothstep(0.62, 0.92, body));
  // In the light a line is only the same paint, a little stronger. Leaves hardly need one
  lit = mix(lit, pigment * 0.46, line * (leafy ? 0.26 : 0.52));

  // Night: one quiet indigo wash in the dark, lamplit colour in the light
  float v = lum(sketch);
  float edge = pow(1.0 - clamp(dot(N, normalize(vView)), 0.0, 1.0), 2.5);
  vec3 moon = uTwilight * (0.60 + 0.95 * v) + vec3(0.18, 0.21, 0.32) * edge * 0.6 * (1.0 - uCalm) + uTwilight * 0.22 * uCalm;
  float amber = amberOf(lm);
  float flame = flameOf(amber);
  vec3 lamp = mix(lit * vec3(0.80, 0.80, 0.86), lit * vec3(1.10, 1.0, 0.84), flame) + vec3(1.0, 0.80, 0.50) * (0.03 * amber + 0.06 * flame) * body;
  vec3 col = mix(mix(sketch, lit, paint), mix(moon, lamp, paint), uNightFactor);

  if (kind == ${HOLLOW}.0) {
    vec3 hole = mix(mix(vec3(0.30, 0.24, 0.21), vec3(0.17, 0.11, 0.09), paint), vec3(0.07, 0.065, 0.12), uNightFactor);
    col = mix(hole, col * 0.55, smoothstep(0.80, 1.0, vMark.z));
  } else if (kind == ${WINDOW}.0) {
    // Unlit glass is cold: a warm dark would glow orange at night
    vec3 pane = mix(mix(vec3(0.30, 0.22, 0.17), vec3(0.07, 0.065, 0.12), uNightFactor), vec3(1.0, 0.80, 0.40), paint * mix(0.25, 1.0, uNightFactor));
    col = mix(pane, mix(vec3(0.20, 0.13, 0.09), moon * 0.7, uNightFactor * (1.0 - paint)), line * 0.9);
  } else if (kind == ${EMBER}.0) {
    // Cold and dark until light arrives, then it breathes
    float breath = 0.86 + 0.14 * sin(uTime * 1.6 + vLuck * 12.0);
    float heart = 1.0 - smoothstep(0.35, 1.0, vMark.z * length(at));
    vec3 cold = mix(sketch * mix(0.86, 0.92, uOminous), moon * 0.62, uNightFactor);
    vec3 warm = mix(vec3(0.80, 0.30, 0.12), vec3(1.0, 0.84, 0.42), heart * breath);
    if (dot(at, at) < 0.0001 && vMark.z < 0.5) warm = pigment * mix(0.72, 1.18, smoothstep(-0.2, 0.9, N.y) * breath);
    col = mix(cold, warm, paint);
  }
  if (kind == ${GLOW}.0) {
    // One candle behind horn, seen in the middle whichever panes face the player. Deep amber at the corners
    vec2 past = normalize(vec2(-vView.z, vView.x));
    float wick = 0.20 + 0.16 * vLuck;
    vec2 from = vec2(dot(vWorldPos.xz - vStand.xz, past) / 0.21, at.y - wick);
    float glowing = exp(-dot(from * vec2(2.3, 1.7), from * vec2(2.3, 1.7)) * 2.2);
    float up = clamp(from.y / 0.50, 0.0, 1.0);
    float wide = 0.27 * sqrt(up) * (1.0 - up) * 2.3 * (1.0 + 0.10 * sin(uTime * 6.0 + vLuck * 30.0));
    float tongue = smoothstep(0.05, -0.03, abs(from.x) - wide) * step(0.0, from.y) * step(from.y, 0.50);
    vec3 hot = mix(vec3(0.74, 0.36, 0.10), vec3(0.98, 0.70, 0.26), glowing);
    hot = mix(hot, vec3(1.0, 0.95, 0.68), tongue);
    col = mix(mix(sketch, moon, uNightFactor), hot, paint);
  }
  float cover = uWhole > 0.5 ? ${STANDS_UP} : 1.0;
#ifdef SOFT
  cover = smoothstep(1.0, 0.25, vMark.z) * 0.95 * paint * (1.0 - uNightFactor);
  col = vPigment;
#endif
  gl_FragColor = vec4(toLight(col), cover);
}
`;

const materials = new WeakMap<object, THREE.ShaderMaterial>();

const stillMaterials = new WeakMap<object, THREE.ShaderMaterial>();
const calmMaterials = new WeakMap<object, THREE.ShaderMaterial>();
const relicMaterials = new WeakMap<object, THREE.ShaderMaterial>();

function treeMaterial(shared: PainterlyUniforms, kind: WoodlandKind): THREE.ShaderMaterial {
  const sways = kind === 'pine', calm = kind === 'thorn', relic = kind === 'ember_heart' || kind === 'glowroot';
  const known = sways ? materials : calm ? calmMaterials : relic ? relicMaterials : stillMaterials;
  let mat = known.get(shared);
  if (!mat) {
    mat = new THREE.ShaderMaterial({
      uniforms: {
        ...paintUniforms(shared),
        uSways: { value: Number(sways) },
        uCalm: { value: Number(calm) },
        uWhole: { value: Number(!sways && !calm) },
        uOminous: { value: Number(relic) },
        uOminousTint: { value: toSrgbColor('#2f415e') },
        uOminousInk: { value: toSrgbColor('#1e293b') },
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

const softMaterials = new WeakMap<object, THREE.ShaderMaterial>();
/** The bees round a hive. They are left out of the depth picture, so the finishing pass never draws round them. */
export function createBees(shared: PainterlyUniforms): THREE.Mesh {
  let geo = modelCache.get('bees');
  if (!geo) modelCache.set('bees', geo = bees());
  let mat = softMaterials.get(shared);
  if (!mat) {
    const whole = treeMaterial(shared, 'beehive');
    mat = new THREE.ShaderMaterial({ uniforms: whole.uniforms, vertexShader: VERTEX, fragmentShader: FRAGMENT, side: THREE.DoubleSide, defines: { SOFT: 1 }, transparent: true, depthWrite: false });
    mat.userData.sharedMaterial = mat.userData.sharedTexture = true;
    softMaterials.set(shared, mat);
  }
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'bees';
  mesh.renderOrder = 3;
  mesh.frustumCulled = false;
  mesh.raycast = () => {};
  mesh.userData.sharedGeometry = mesh.userData.sharedMaterial = mesh.userData.noShadowCaster = true;
  return mesh;
}

/** One tree, thicket, building or relic. Those of the same kind and variant share a model, so many can be drawn at once. */
export function createTree(shared: PainterlyUniforms, kind: WoodlandKind, variant: number, scale: number): THREE.Mesh {
  const count = BUILT.has(kind) ? BUILDING_VARIANTS : TREE_VARIANTS;
  const v = ((variant % count) + count) % count;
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
