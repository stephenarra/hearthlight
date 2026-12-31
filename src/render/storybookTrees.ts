import * as THREE from 'three';
import type { PainterlyUniforms } from './shaders/painterlyShader';
import { toSrgbColor } from './shaders/painterlyShader';

/**
 * The trees of the wood, modelled the way an illustrator builds them: a twisted trunk, then
 * hundreds of overlapping leaf dabs, each one a small curved shape in space.
 * In the dark every dab is a pen scallop on paper. When light arrives, pigment climbs from the roots.
 */
export type TreeKind = 'oak' | 'pine' | 'birch';
export type WoodlandKind = TreeKind | 'boulder' | 'log' | 'tuft' | 'bramble' | 'acorn_tower' | 'beehive' | 'stump' | 'ember_heart' | 'glowroot';
export const TREE_VARIANTS = 3;

const BARK = 0;
const LEAF = 1;
const CORE = 2;
const LOOSE = 3;
const HOLLOW = 4;
const EYE = 5;
const NEEDLE = 6;
const BIRCH_BARK = 7;
const STONE = 8;
const RINGS = 9;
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

  toadstool(root: V3, h: number, r: number, rng: () => number): void {
    const cream = toSrgbColor('#EFE3C8');
    this.limb([root, root.clone().add(v3(r * 0.2, h * 0.5, 0)), root.clone().add(v3(r * 0.1, h, 0))], [r * 0.34, r * 0.26, r * 0.24], cream, rng(), PLAIN, 1, 0, 7);
    const cap = root.clone().add(v3(r * 0.1, h * 0.92, 0));
    const red = toSrgbColor('#B5633F');
    const dome = new THREE.SphereGeometry(1, 12, 6, 0, Math.PI * 2, 0, Math.PI * 0.55).toNonIndexed();
    const p = dome.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const n = v3(p.getX(i), p.getY(i), p.getZ(i));
      this.index.push(this.vertex(cap.clone().add(v3(n.x * r, n.y * r * 0.72, n.z * r)), n, red, n.x, n.z, 1, PLAIN, cap, 0.5));
    }
    dome.dispose();
  }

  /** Leaves that let go now and then. The shader carries them down. */
  looseLeaves(count: number, radius: number, height: number, g: Greens, rng: () => number, size: number): void {
    for (let i = 0; i < count; i++) {
      const a = rng() * Math.PI * 2;
      const r = radius * (0.5 + rng() * 0.6);
      const at = v3(Math.cos(a) * r, height * (0.55 + rng() * 0.3), Math.sin(a) * r);
      this.dab(at, v3(1, 0, 0), UP, UP, size * 0.7, size, g[rng() < 0.5 ? 3 : 2], rng(), LOOSE);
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

/** Broad, bent and very old, with roots like knuckles and a hollow someone lives in. */
function oak(variant: number): THREE.BufferGeometry {
  const rng = mulberry(7101 + variant * 977);
  const m = new Model();
  const bark = toSrgbColor(['#8A6A4C', '#7B5D48', '#8F7052'][variant]);
  const g = [
    greens('#47633A', '#7C9647', '#B9BF60', '#CF8B3A'),
    greens('#3F5F45', '#69894F', '#A3B466', '#C9A048'),
    greens('#8A4526', '#C1732F', '#E3AC52', '#9AA04A'),
  ][variant];
  const lean = [0.10, 0.42, -0.24][variant];
  const h = [1.35, 1.20, 1.55][variant];
  const trunk = m.limb(
    [v3(0, -0.12, 0), v3(-lean * 0.25, h * 0.30, 0.05), v3(lean * 0.35, h * 0.66, -0.04), v3(lean, h, 0)],
    [0.30, 0.185, 0.15, 0.165, 0.13], bark, rng(), BARK, 5, 2.6, 12);
  for (let r = 0; r < 6; r++) {
    const a = (r / 6) * Math.PI * 2 + rng() * 0.6;
    const reach = 0.42 + rng() * 0.26;
    const turn = a + (rng() - 0.5) * 1.1;
    m.limb([v3(Math.cos(a) * 0.12, 0.30, Math.sin(a) * 0.12), v3(Math.cos(a) * 0.26, 0.09, Math.sin(a) * 0.26),
      v3(Math.cos(turn) * reach, -0.01, Math.sin(turn) * reach), v3(Math.cos(turn) * reach * 1.25, -0.10, Math.sin(turn) * reach * 1.25)],
    [0.10, 0.075, 0.045, 0.015], bark, rng(), BARK, 3, 1, 7);
  }

  const crown = [
    [[-0.78, 0.20, 0.16, 0.52], [0.74, 0.26, -0.10, 0.54], [-0.24, 0.62, -0.38, 0.56], [0.26, 0.50, 0.50, 0.50], [0.10, 0.98, 0.02, 0.50], [-0.52, 0.12, 0.66, 0.36]],
    [[0.62, 0.22, 0.10, 0.58], [1.10, 0.02, -0.22, 0.42], [0.12, 0.60, -0.26, 0.54], [0.56, 0.72, 0.28, 0.46], [-0.50, 0.30, 0.22, 0.42]],
    [[-0.62, 0.06, 0.12, 0.48], [0.58, 0.18, 0.18, 0.50], [-0.10, 0.60, -0.30, 0.54], [0.12, 1.06, 0.06, 0.44], [0.10, 0.42, 0.52, 0.44], [-0.42, 0.78, 0.22, 0.38]],
  ][variant];
  const fork = trunk.getPoint(0.88);
  for (const [x, y, z, r] of crown) {
    const end = v3(lean * 0.6 + x, h + y, z);
    const mid = fork.clone().lerp(end, 0.5).add(v3((rng() - 0.5) * 0.2, -0.10, (rng() - 0.5) * 0.2));
    m.limb([fork.clone().add(v3(0, -0.06, 0)), mid, end], [0.095, 0.062, 0.03], bark, rng(), BARK, 3, 2, 7);
    m.clump(end, r * 1.10, r * 0.80, r * 1.05, g, rng, 0.21);
  }
  // Bare twigs reaching out of the leaves
  for (let i = 0; i < 4; i++) {
    const a = rng() * Math.PI * 2;
    const from = fork.clone().add(v3(Math.cos(a) * 0.35, 0.12, Math.sin(a) * 0.35));
    m.limb([fork, from, from.clone().add(v3(Math.cos(a + 0.5) * 0.62, 0.02 + rng() * 0.3, Math.sin(a + 0.5) * 0.62))], [0.05, 0.03, 0.008], bark, rng(), BARK, 2, 1, 5);
  }
  // The hollow faces +z, and whoever is home looks out of it
  const y = h * 0.40;
  const front = trunk.getPoint(0.42).add(v3(0, 0, 0.175));
  front.y = y;
  const disc = (at: V3, rx: number, ry: number, kind: number, luck: number) => {
    const out = v3(0, 0.05, 1).normalize();
    const mid = m.vertex(at, out, bark, 0, 0, 0, kind, at, luck);
    for (let i = 0; i <= 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const w = kind === HOLLOW ? 1 + 0.10 * Math.sin(a * 3 + 1) : 1;
      m.vertex(at.clone().add(v3(Math.cos(a) * rx * w, Math.sin(a) * ry * w, 0)), out, bark, Math.cos(a), Math.sin(a), 1, kind, at, luck);
      if (i) m.index.push(mid, mid + i, mid + i + 1);
    }
  };
  const luck = rng();
  disc(front, 0.092, 0.135, HOLLOW, luck);
  disc(front.clone().add(v3(-0.034, 0.012, 0.012)), 0.025, 0.029, EYE, luck);
  disc(front.clone().add(v3(0.034, 0.012, 0.012)), 0.025, 0.029, EYE, luck);
  m.looseLeaves(5, 1.0, h + 0.4, g, rng, 0.13);
  return m.geometry();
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
  const tiers = [8, 7, 9][variant];
  for (let k = 0; k < tiers; k++) {
    const t = k / (tiers - 1);
    const at = spine.getPoint(0.17 + t * 0.80);
    const reach = girth * Math.pow(1 - t * 0.93, 1.02) * (0.92 + rng() * 0.18);
    const drop = 0.50 + 0.18 * (1 - t);
    // A dark skirt inside each tier closes the gaps between boughs
    const top = m.vertex(at.clone().add(v3(0, 0.14, 0)), UP, g[0], 0, 0.5, 0, CORE, at, rng());
    for (let i = 0; i <= 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      const out = v3(Math.cos(a), 0, Math.sin(a));
      m.vertex(at.clone().addScaledVector(out, reach * 0.80).add(v3(0, -reach * drop * 0.84, 0)), out.clone().add(v3(0, 0.6, 0)).normalize(), g[0], 0, 0.5, 0, CORE, at, 0.5);
      if (i) m.index.push(top, top + i, top + i + 1);
    }
    // Three rows of short boughs down each tier, the lowest reaching furthest
    const rows = t > 0.82 ? 1 : t > 0.5 ? 2 : 3;
    for (let row = 0; row < rows; row++) {
      const near = rows === 1 ? 0 : 1 - row / (rows - 1);
      const from = 0.58 * (1 - near);
      const boughs = Math.max(5, Math.round((12 + 17 * (1 - near)) * (0.30 + 0.70 * (1 - t))));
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
        const length = reach * (rows === 1 ? 1.0 : 0.52) * (0.80 + rng() * 0.42);
        m.dab(root, down, out, form, ((start + length * 0.7) * Math.PI * 2 / boughs) * 1.24, length, color, rng(), NEEDLE, 0.26);
      }
    }
  }
  return m.geometry();
}

/** Slim pale stems, with leaves hung on strings. */
function birch(variant: number): THREE.BufferGeometry {
  const rng = mulberry(5519 + variant * 313);
  const m = new Model();
  const bark = toSrgbColor('#EFE6D4');
  const twig = toSrgbColor('#7A6050');
  const g = [
    greens('#6F8B45', '#A9B653', '#DCCB69', '#DE9A3C'),
    greens('#8A8A3A', '#CDAE48', '#EDD07A', '#D77F36'),
    greens('#5F8455', '#93AF66', '#CFD085', '#E0B04E'),
  ][variant];
  const stems = [3, 2, 3][variant];
  for (let s = 0; s < stems; s++) {
    const a = (s / stems) * Math.PI * 2 + variant + rng() * 0.4;
    const side = v3(Math.cos(a), 0, Math.sin(a));
    const h = 2.35 - s * 0.32 + rng() * 0.2;
    const bow = 0.16 + rng() * 0.12;
    const stem = m.limb(
      [side.clone().multiplyScalar(0.07).setY(-0.08), side.clone().multiplyScalar(0.10 + bow * 0.9).setY(h * 0.36), side.clone().multiplyScalar(0.08 + bow * 1.3).setY(h * 0.70), side.clone().multiplyScalar(0.12 + bow * 2.6).setY(h)],
      [0.085, 0.060, 0.048, 0.016], bark, rng(), BIRCH_BARK, 2, 1, 9);
    for (let b = 0; b < 6; b++) {
      const t = 0.50 + b * 0.095;
      const from = stem.getPoint(t);
      const ba = a + b * 2.4 + rng() * 0.6;
      const reach = (0.62 - b * 0.055) * (0.85 + rng() * 0.3);
      const out = v3(Math.cos(ba), 0, Math.sin(ba));
      const tip = from.clone().addScaledVector(out, reach).add(v3(0, 0.05, 0));
      const arch = m.limb([from, from.clone().addScaledVector(out, reach * 0.5).add(v3(0, 0.24, 0)), tip], [0.022, 0.014, 0.006], twig, rng(), BARK, 2, 1, 5);
      for (let k = 0; k < 4; k++) {
        const top = arch.getPoint(0.34 + k * 0.22);
        const leaves = 4 + Math.floor(rng() * 4);
        for (let l = 0; l < leaves; l++) {
          const la = rng() * Math.PI * 2;
          const dir = v3(Math.cos(la), 0, Math.sin(la));
          const p = top.clone().add(v3(dir.x * 0.07, -l * 0.085 + 0.05, dir.z * 0.07));
          const light = THREE.MathUtils.clamp(0.85 - l * 0.13 + (rng() - 0.5) * 0.4, 0, 1);
          const color = rng() < 0.10 ? g[3].clone() : light < 0.5 ? g[0].clone().lerp(g[1], light * 2) : g[1].clone().lerp(g[2], light * 2 - 1);
          const size = 0.135 * (0.8 + rng() * 0.5);
          m.dab(p, dir.clone().multiplyScalar(0.42).add(v3(0, -1, 0)).normalize(), dir.clone().add(v3(0, 0.42, 0)).normalize(), dir.clone().multiplyScalar(0.6).add(v3(0, 0.6, 0)).normalize(), size, size * 1.35, color, rng());
        }
      }
    }
    m.clump(stem.getPoint(0.97), 0.30, 0.26, 0.30, g, rng, 0.15, false);
  }
  m.looseLeaves(6, 0.7, 2.0, g, rng, 0.10);
  return m.geometry();
}

const MOSS = greens('#55683A', '#83944F', '#B7BC72', '#C9A048');
const REEDS = greens('#8A9A5C', '#A9B46F', '#CDCC92', '#C9A048');

/** Old split stones, sunk in the turf, with moss on the crown and grass at the foot. */
function boulder(variant: number): THREE.BufferGeometry {
  const rng = mulberry(9203 + variant * 419);
  const m = new Model();
  const greys = ['#A79C8A', '#958B7C', '#B4A893'].map(toSrgbColor);
  const stones = [
    [[0, 0.16, 0, 0.36, 0.30, 0.30], [0.38, 0.07, 0.14, 0.20, 0.16, 0.18], [-0.32, 0.05, 0.20, 0.15, 0.12, 0.14]],
    [[-0.08, 0.12, 0, 0.42, 0.21, 0.30], [0.16, 0.32, -0.04, 0.26, 0.15, 0.22], [0.40, 0.05, 0.18, 0.16, 0.12, 0.15]],
    [[0, 0.24, 0, 0.25, 0.42, 0.22], [0.27, 0.10, 0.10, 0.22, 0.20, 0.20], [-0.26, 0.06, 0.12, 0.17, 0.13, 0.17]],
  ][variant];
  stones.forEach(([x, y, z, rx, ry, rz], i) => m.stone(v3(x, y, z), rx, ry, rz, greys[(i + variant) % 3], rng));
  const [x, y, z, rx, ry, rz] = stones[variant === 1 ? 1 : 0];
  m.moss(v3(x - rx * 0.15, y + ry * 0.46, z - rz * 0.1), rx * 0.66, ry * 0.42, rz * 0.66, MOSS, rng, 0.085);
  for (let i = 0; i < 5; i++) {
    const a = rng() * Math.PI * 2;
    m.blades(v3(Math.cos(a) * 0.44, -0.02, Math.sin(a) * 0.36), 0.16 + rng() * 0.10, 6, REEDS, rng);
  }
  return m.geometry();
}

/** A fallen trunk: rough bark, a cut end with its rings, a coat of moss and three toadstools. */
function log(variant: number): THREE.BufferGeometry {
  const rng = mulberry(6121 + variant * 733);
  const m = new Model();
  const bark = toSrgbColor(['#8A6A4C', '#7B6250', '#93765A'][variant]);
  const half = [0.66, 0.54, 0.74][variant];
  const r = [0.165, 0.19, 0.145][variant];
  const trunk = m.limb([v3(-half, r * 0.8, -0.05), v3(-half * 0.3, r * 0.92, 0.05), v3(half * 0.4, r * 0.86, 0.02), v3(half, r * 0.95, -0.04)],
    [r * 0.82, r * 0.98, r, r * 1.08], bark, rng(), BARK, 5, 1.2, 14);
  for (const end of [0, 1]) {
    const at = trunk.getPoint(end);
    const out = trunk.getTangent(end).multiplyScalar(end ? 1 : -1);
    const right = UP.clone().cross(out).normalize();
    const luck = rng();
    const mid = m.vertex(at, out, bark, 0, 0, 0, RINGS, at, luck);
    for (let i = 0; i <= 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      const q = r * (end ? 1.08 : 0.82) * (1 + 0.10 * Math.cos(a * 5));
      m.vertex(at.clone().addScaledVector(right, Math.cos(a) * q).add(v3(0, Math.sin(a) * q, 0)).addScaledVector(out, 0.004), out, bark, Math.cos(a), Math.sin(a), 1, RINGS, at, luck);
      if (i) m.index.push(mid, mid + i, mid + i + 1);
    }
  }
  // The stub of a branch
  const stub = trunk.getPoint(0.68);
  m.limb([stub, stub.clone().add(v3(0.06, r * 1.2, 0.05)), stub.clone().add(v3(0.16, r * 1.9, 0.08))], [r * 0.40, r * 0.30, r * 0.22], bark, rng(), BARK, 3, 1, 7);
  for (const t of [0.22, 0.44]) {
    const at = trunk.getPoint(t);
    m.moss(at.clone().add(v3(0, r * 0.62, -0.01)), 0.19, r * 0.46, r * 0.86, MOSS, rng, 0.08);
  }
  const foot = half * [-0.1, 0.2, -0.4][variant];
  m.toadstool(v3(foot, -0.01, r + 0.09), 0.13, 0.075, rng);
  m.toadstool(v3(foot + 0.13, -0.01, r + 0.06), 0.09, 0.055, rng);
  m.toadstool(v3(foot - 0.10, -0.01, r + 0.05), 0.07, 0.042, rng);
  for (let i = 0; i < 5; i++) m.blades(v3((rng() * 2 - 1) * half, -0.02, (rng() < 0.5 ? -1 : 1) * (r + 0.03)), 0.15 + rng() * 0.10, 6, REEDS, rng);
  return m.geometry();
}

function tuft(variant: number): THREE.BufferGeometry {
  const rng = mulberry(2027 + variant * 89);
  const m = new Model();
  for (let i = 0; i < 2 + variant; i++) m.blades(v3((rng() - 0.5) * 0.3, -0.02, (rng() - 0.5) * 0.24), 0.18 + rng() * 0.12, 8, REEDS, rng);
  if (variant === 2) m.stone(v3(0.16, 0.02, 0.12), 0.11, 0.09, 0.09, toSrgbColor('#A79C8A'), rng);
  return m.geometry();
}

/** A low dark thicket: one solid mound of leaves, a few thorny canes looping out of it, and berries. */
function bramble(variant: number): THREE.BufferGeometry {
  const rng = mulberry(5309 + variant * 131);
  const m = new Model();
  const cane = toSrgbColor('#6E3A34');
  const berry = toSrgbColor('#3E2A4A');
  const g = greens('#34492F', '#4C6638', '#6C8344', '#6C8344');
  m.clump(v3(0, 0.10, 0), 0.34, 0.19, 0.30, g, rng, 0.135);
  m.clump(v3(0.17 - variant * 0.15, 0.17, -0.06), 0.20, 0.15, 0.19, g, rng, 0.125);
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + variant + rng() * 0.6;
    const out = v3(Math.cos(a), 0, Math.sin(a));
    const curve = m.limb([out.clone().multiplyScalar(0.12).setY(0.18), out.clone().multiplyScalar(0.28).setY(0.38), out.clone().multiplyScalar(0.44).setY(0.26), out.clone().multiplyScalar(0.50).setY(0)],
      [0.026, 0.024, 0.019, 0.010], cane, rng(), PLAIN, 3, 2, 6);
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

/** What is left of the great tree: broad, low and hollow, with the Fire in its heart. */
function stump(): THREE.BufferGeometry {
  const rng = mulberry(7741);
  const m = new Model();
  const bark = toSrgbColor('#7E5A40');
  const top = 0.235;
  // Broad folds of bark, never quite round
  const fold = (a: number) => 1 + 0.045 * Math.cos(a * 5 + 1.4) + 0.030 * Math.cos(a * 9 + 0.3) + 0.018 * Math.cos(a * 17);
  const sides = 48;
  const wall = [[-0.08, 0.50], [0.02, 0.445], [0.10, 0.405], [0.18, 0.390], [top, 0.400]];
  const base = m.pos.length / 3;
  wall.forEach(([y, r]) => {
    for (let i = 0; i <= sides; i++) {
      const a = (i / sides) * Math.PI * 2;
      const n = v3(Math.cos(a), 0.12, Math.sin(a)).normalize();
      m.vertex(v3(Math.cos(a) * r * fold(a), y, Math.sin(a) * r * fold(a)), n, bark, (i / sides) * 3, y + 0.1, 0, BARK, v3(0, y, 0), 0.31);
    }
  });
  for (let j = 0; j < wall.length - 1; j++) for (let i = 0; i < sides; i++) {
    const a = base + j * (sides + 1) + i, b = a + sides + 1;
    m.index.push(a, b, a + 1, a + 1, b, b + 1);
  }
  // Roots like knuckles, reaching into the ground on every side
  for (let i = 0; i < 8; i++) {
    const a = i * 0.785 + 0.2 + rng() * 0.25;
    const bend = a + (rng() - 0.5) * 0.7;
    const reach = 0.56 + rng() * 0.10;
    m.limb([v3(Math.cos(a) * 0.34, 0.14, Math.sin(a) * 0.34), v3(Math.cos(a) * 0.47, 0.045, Math.sin(a) * 0.47), v3(Math.cos(bend) * reach, -0.05, Math.sin(bend) * reach)], [0.085, 0.060, 0.018], bark, rng(), BARK, 3, 1, 8);
  }
  // Its rings, and the hollow where the Fire sits
  const disc = (y: number, r: number, kind: number, rough: number) => {
    const mid = m.vertex(v3(0, y, 0), UP, bark, 0, 0, 0, kind, v3(0, y, 0), 0.37);
    for (let i = 0; i <= sides; i++) {
      const a = (i / sides) * Math.PI * 2;
      const q = r * (kind === RINGS ? fold(a) : 1 + rough * Math.cos(a * 3 + 0.8) + rough * 0.7 * Math.cos(a * 7));
      m.vertex(v3(Math.cos(a) * q, y, Math.sin(a) * q), UP, bark, Math.cos(a), Math.sin(a), 1, kind, v3(0, y, 0), 0.37);
      if (i) m.index.push(mid, mid + i + 1, mid + i);
    }
  };
  disc(top + 0.003, 0.40, RINGS, 0);
  disc(top + 0.010, 0.270, HOLLOW, 0.05);
  // Coals banked round the flame
  for (let i = 0; i < 9; i++) {
    const a = i * 0.698 + rng() * 0.4;
    const q = 0.13 + rng() * 0.07;
    const r = 0.026 + rng() * 0.020;
    m.core(v3(Math.cos(a) * q, top + 0.012, Math.sin(a) * q), r * 1.4, r * 0.8, r, toSrgbColor(i % 3 ? '#B8401F' : '#E8752E'), rng(), EMBER);
  }
  // The Fire itself: tongues of paint, tall in the middle
  for (let i = 0; i < 13; i++) {
    const a = i * 2.39996;
    const q = i < 3 ? 0.012 : i < 7 ? 0.055 : 0.105;
    const h = i < 3 ? 0.60 : i < 7 ? 0.42 : 0.26;
    const out = v3(Math.cos(a), 0, Math.sin(a));
    const lean = UP.clone().addScaledVector(out, -0.10).normalize();
    m.dab(out.clone().multiplyScalar(q).setY(top + 0.005), lean, out, out, h * 0.46, h * (0.85 + rng() * 0.3), toSrgbColor(i < 3 ? '#F4A23A' : '#E8662A'), rng(), FLAME, 0.05);
  }
  // One side of the trunk tore as the tree came down
  for (const [a, h, w] of [[3.75, 0.25, 0.075], [4.10, 0.36, 0.085], [4.45, 0.21, 0.070], [3.42, 0.13, 0.055]]) {
    const at = v3(Math.cos(a) * 0.345, 0, Math.sin(a) * 0.345);
    m.limb([at.clone().setY(top - 0.05), at.clone().multiplyScalar(1.05).setY(top + h * 0.5), at.clone().multiplyScalar(1.12).setY(top + h)], [w, w * 0.72, 0.008], bark, rng(), BARK, 3, 0.4, 8);
  }
  m.moss(v3(0.30, top - 0.05, 0.16), 0.13, 0.07, 0.12, MOSS, rng, 0.065);
  m.moss(v3(-0.36, 0.09, 0.14), 0.12, 0.07, 0.12, MOSS, rng, 0.065);
  m.toadstool(v3(0.40, 0.02, 0.25), 0.12, 0.065, rng);
  m.toadstool(v3(0.47, 0.00, 0.17), 0.08, 0.045, rng);
  for (let i = 0; i < 6; i++) m.blades(v3(Math.cos(i * 1.05 + 0.5) * 0.50, -0.02, Math.sin(i * 1.05 + 0.5) * 0.50), 0.13, 6, REEDS, rng);
  return m.geometry();
}

/** A knot of the great tree's heartwood, still warm inside. */
function emberHeart(): THREE.BufferGeometry {
  const rng = mulberry(5119);
  const m = new Model();
  const bark = toSrgbColor('#744C38');
  m.limb([v3(-0.10, -0.06, 0.02), v3(-0.06, 0.16, 0), v3(0.03, 0.38, 0), v3(0.10, 0.60, -0.02), v3(0.09, 0.74, -0.03)], [0.20, 0.255, 0.27, 0.20, 0.10], bark, rng(), BARK, 5, 1.8, 18);
  m.limb([v3(0.07, 0.58, -0.02), v3(0.00, 0.76, 0), v3(-0.13, 0.90, 0.02)], [0.115, 0.080, 0.022], bark, rng(), BARK, 3, 1, 8);
  m.limb([v3(0.10, 0.62, -0.02), v3(0.20, 0.78, -0.03), v3(0.21, 0.94, -0.02)], [0.095, 0.060, 0.016], bark, rng(), BARK, 3, 1, 8);
  for (let i = 0; i < 6; i++) {
    const a = i * 1.047 + 0.3;
    m.limb([v3(Math.cos(a) * 0.12 - 0.08, 0.13, Math.sin(a) * 0.12), v3(Math.cos(a) * 0.26 - 0.06, 0.03, Math.sin(a) * 0.26), v3(Math.cos(a + 0.3) * 0.40, -0.05, Math.sin(a + 0.3) * 0.40)], [0.075, 0.050, 0.014], bark, rng(), BARK, 3, 1, 7);
  }
  // Splits in the bark, with the ember behind them
  for (let i = 0; i < 4; i++) {
    const a = i * Math.PI / 2 + Math.PI / 4;
    const out = v3(Math.cos(a), 0.02, Math.sin(a)).normalize();
    m.opening(v3(0.025 + Math.cos(a) * 0.30, 0.36, Math.sin(a) * 0.30), out, 0.085, 0.165, EMBER, 0.2 + i * 0.2);
  }
  for (let i = 0; i < 4; i++) m.blades(v3(Math.cos(i * 1.7) * 0.33, -0.02, Math.sin(i * 1.7) * 0.33), 0.13, 6, REEDS, rng);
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

const MODELS = { oak, pine, birch, boulder, log, tuft, bramble, acorn_tower: acornTower, beehive, stump, ember_heart: emberHeart, glowroot };
const modelCache = new Map<string, THREE.BufferGeometry>();

const VERTEX = /* glsl */ `
attribute vec3 aPigment;
attribute vec4 aMark;
attribute vec4 aPivot;
uniform float uTime;
uniform float uSways;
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
    p.xz = mix(p.xz, axis.xz * 0.6, clamp(rise * 0.92, 0.0, 0.94));
    p.y = axis.y + (p.y - axis.y) * (0.90 + 0.16 * sin(beat) + 0.06 * sin(beat * 2.3));
    p.x += (sin(beat * 0.7) * 0.040 + sin(uTime * 1.3) * 0.030) * rise * rise;
    p.z += cos(beat * 0.6) * 0.035 * rise * rise;
  } else if (kind == ${LOOSE}.0) {
    // Only lit trees shed: the leaf shrinks to nothing in the dark
    float t = fract(uTime * (0.045 + luck * 0.03) + luck * 7.0 + home.x * 0.37 + home.z * 0.23);
    float fall = smoothstep(0.30, 0.94, t);
    float turn = uTime * (1.4 + luck) + luck * 30.0;
    vec3 o = (p - aPivot.xyz) * smoothstep(0.02, 0.10, t) * (1.0 - smoothstep(0.96, 1.0, t)) * step(0.25, lit);
    float air = 1.0 - smoothstep(0.88, 0.95, t);
    float c = cos(turn * air), s = sin(turn * air);
    o = vec3(o.x * c - o.z * s, o.y, o.x * s + o.z * c);
    o.y += o.x * sin(turn * 1.7) * 0.9 * air;
    p = aPivot.xyz + o;
    p.y = mix(aPivot.y, 0.05, fall);
    p.x += (sin(fall * 9.0 + luck * 20.0) * 0.22 + fall * 0.5) * step(0.30, t);
    p.z += cos(fall * 7.0 + luck * 11.0) * 0.18 * step(0.30, t);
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

  bool leafy = kind == ${LEAF}.0 || kind == ${NEEDLE}.0 || kind == ${LOOSE}.0;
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
  } else if (kind == ${BIRCH_BARK}.0) {
    float row = at.y * 11.0;
    float on = step(0.52, hash(vec2(floor(row), vLuck * 90.0)));
    float span = smoothstep(0.42, 0.30, abs(fract(at.x * 2.0 + hash(vec2(floor(row), 3.0))) - 0.5));
    line = on * span * smoothstep(0.30, 0.18, abs(fract(row) - 0.5));
    pigment *= 0.94 + 0.10 * noise(at * vec2(8.0, 3.0));
  } else if (kind == ${STONE}.0) {
    // A crack or two, and lichen where the light sits
    float wander = noise(vWorldPos.xz * 5.0 + vWorldPos.y * 7.0 + vLuck * 30.0);
    line = pen(at.x * 2.3 + at.y * 0.8 + wander * 1.9, 0.035) * smoothstep(0.42, 0.60, noise(vWorldPos.zy * 8.0 + vLuck * 9.0));
    pigment *= 0.86 + 0.30 * wander;
    pigment = mix(pigment, vec3(0.56, 0.58, 0.36), smoothstep(0.56, 0.72, noise(vWorldPos.xz * 9.0 + 3.0)) * smoothstep(0.1, 0.8, N.y) * 0.45);
    pigment *= mix(0.74, 1.0, smoothstep(-0.02, 0.16, vHeight));
  } else if (kind == ${RINGS}.0) {
    float q = length(at) * vMark.z + length(at) * (1.0 - vMark.z);
    float ripple = (noise(at * 2.6 + vLuck * 9.0) - 0.5) * 0.9;
    line = pen(q * 4.6 + ripple, 0.09) * smoothstep(0.12, 0.2, q);
    pigment = mix(vec3(0.90, 0.78, 0.58), vec3(0.74, 0.58, 0.40), smoothstep(0.55, 0.95, q));
    line = max(line, smoothstep(0.90, 0.97, q));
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
  vec3 moon = uTwilight * (0.60 + 0.95 * v) + vec3(0.18, 0.21, 0.32) * edge * 0.6;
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
    vec3 cold = mix(vec3(0.42, 0.34, 0.29), vec3(0.13, 0.12, 0.20), uNightFactor);
    vec3 warm = mix(vec3(0.80, 0.30, 0.12), vec3(1.0, 0.84, 0.42), heart * breath);
    if (dot(at, at) < 0.0001 && vMark.z < 0.5) warm = pigment * mix(0.72, 1.18, smoothstep(-0.2, 0.9, N.y) * breath);
    col = mix(cold, warm, paint);
  } else if (kind == ${FLAME}.0) {
    // Yellow at the root, orange above, with a red rim where the paint pooled
    float up = clamp(at.y, 0.0, 1.0);
    vec3 hot = mix(vec3(1.0, 0.86, 0.42), pigment, smoothstep(0.02, 0.50, up));
    col = mix(hot, vec3(0.78, 0.24, 0.10), smoothstep(0.60, 0.98, vMark.z) * smoothstep(0.15, 0.5, up) * 0.75);
  } else if (kind == ${EYE}.0) {
    // Home at night only, and shy of the light. Blinks now and then, and is sometimes out.
    float clock = uTime * 0.23 + vLuck * 9.0 + vWorldPos.x * 0.7 + vWorldPos.z * 0.4;
    float lid = 1.0 - smoothstep(0.0, 0.012, 0.02 - abs(fract(clock) - 0.5));
    float home = smoothstep(-0.25, 0.05, sin(clock * 0.61)) * uNightFactor * (1.0 - paint);
    if (home < 0.05 || abs(at.y) > lid * home) discard;
    float pupil = smoothstep(0.42, 0.30, length(at * vec2(1.25, 0.9)));
    col = mix(vec3(1.0, 0.80, 0.34), vec3(0.10, 0.07, 0.10), pupil);
  }
  gl_FragColor = vec4(pow(max(col, vec3(0.0)), vec3(2.2)), 1.0);
}
`;

const materials = new WeakMap<object, THREE.ShaderMaterial>();

const stillMaterials = new WeakMap<object, THREE.ShaderMaterial>();

function treeMaterial(shared: PainterlyUniforms, sways: boolean): THREE.ShaderMaterial {
  const known = sways ? materials : stillMaterials;
  let mat = known.get(shared);
  if (!mat) {
    mat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: shared.uTime,
        uSways: { value: Number(sways) },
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

/** One tree, stone, log, tuft or building. Those of the same kind and variant share a model, so many can be drawn at once. */
export function createTree(shared: PainterlyUniforms, kind: WoodlandKind, variant: number, scale: number): THREE.Mesh {
  const v = ((variant % TREE_VARIANTS) + TREE_VARIANTS) % TREE_VARIANTS;
  const key = kind + v;
  let geo = modelCache.get(key);
  if (!geo) modelCache.set(key, geo = MODELS[kind](v));
  const mesh = new THREE.Mesh(geo, treeMaterial(shared, kind === 'oak' || kind === 'pine' || kind === 'birch' || kind === 'tuft'));
  mesh.name = 'tree_' + kind;
  mesh.scale.setScalar(scale);
  mesh.castShadow = true;
  mesh.raycast = () => {};
  mesh.userData.sharedGeometry = true;
  mesh.userData.sharedMaterial = true;
  return mesh;
}
