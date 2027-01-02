import * as THREE from 'three';
import { LINK_RANGE, gridDist, gridToWorld } from '../game/constants';
import type { GridPos, LightLink, TileNode } from '../game/types';
import { createFlatMaterial } from './shaders/basicShader';
import { landHeightAt } from './meshes/tileMeshes';
import { getGlowHaloTexture } from './textures';
import { FIRE_PROP_OFFSET, HEARTH_TOP, LANTERN_LINK_HEIGHT } from './villageLayout';

// Strings of lights carry the Fire's light from the frame over it to each Lantern, so a Lantern can only go where a string reaches.

const key = (p: GridPos) => `${p.x},${p.y}`;
const DRAW_SECONDS = 0.45;
const AIM_SECONDS = 0.2;
const ROPE_SIDES = 5;

/** Nearest first; the same answer whatever order they come in. */
export function nearestLight(to: GridPos, lights: readonly GridPos[]): GridPos | null {
  return [...lights].sort((a, b) => gridDist(a, to) - gridDist(b, to) || a.y - b.y || a.x - b.x)[0] ?? null;
}

/**
 * One string for each Lantern, from the nearest light that was there before it. So they never
 * make a web, and never move when a new Lantern goes up.
 */
export function stringsFor(links: readonly LightLink[], grid: TileNode[][]): { from: GridPos; to: GridPos; id: string }[] {
  const near = new Map<string, GridPos[]>();
  const lanterns = new Map<string, TileNode>();
  const joined = new Set<string>();
  for (const l of links) {
    if (!l.isLit) continue;
    for (const [a, b] of [[l.from, l.to], [l.to, l.from]]) {
      near.set(key(a), [...(near.get(key(a)) ?? []), b]);
      const tile = grid[a.y][a.x];
      if (tile.tileId === 'fire') joined.add(key(a)); else lanterns.set(key(a), tile);
    }
  }
  const waiting = [...lanterns.values()].sort((a, b) => a.placedAtTime - b.placedAtTime || a.gridPos.y - b.gridPos.y || a.gridPos.x - b.gridPos.x);
  const strings = [];
  while (waiting.length) {
    const i = waiting.findIndex((t) => near.get(key(t.gridPos))!.some((p) => joined.has(key(p))));
    if (i < 0) break;
    const to = waiting.splice(i, 1)[0].gridPos;
    const from = nearestLight(to, near.get(key(to))!.filter((p) => joined.has(key(p))))!;
    joined.add(key(to));
    strings.push({ from, to, id: `${key(from)}-${key(to)}` });
  }
  return strings;
}

/** Where a string is tied: the iron frame over the Fire, or a Lantern's post. */
function knot(grid: TileNode[][], p: GridPos): THREE.Vector3 {
  const w = gridToWorld(p.x, p.y);
  const ground = Math.max(0.08, grid[p.y][p.x].elevation || 0.12);
  return grid[p.y][p.x].tileId === 'fire'
    ? new THREE.Vector3(w.x + FIRE_PROP_OFFSET.x, ground + HEARTH_TOP, w.z + FIRE_PROP_OFFSET.z)
    : new THREE.Vector3(w.x, ground + LANTERN_LINK_HEIGHT, w.z);
}

/** The curve of a string. Past its reach it runs out of rope, and the loose end hangs down. */
function stringLine(grid: TileNode[][], from: GridPos, to: GridPos): THREE.Curve<THREE.Vector3> {
  const a = knot(grid, from), b = knot(grid, to);
  const d = gridDist(from, to);
  if (d <= LINK_RANGE + 0.01) {
    const mid = a.clone().lerp(b, 0.5);
    mid.y -= 0.14 + a.distanceTo(b) * 0.11;
    return new THREE.QuadraticBezierCurve3(a, mid, b);
  }
  const end = a.clone().lerp(b, LINK_RANGE / d);
  const ground = landHeightAt(end.x, end.z);
  const mid = a.clone().lerp(end, 0.6).setY(Math.max(a.y - 0.20, ground + 0.45));
  return new THREE.CatmullRomCurve3([a, mid, end.clone().setY(ground + 0.34), end.clone().setY(ground + 0.05)]);
}

/** A candle stub in an acorn cup, hung just under the cord. Few sides: it is only ever a few pixels wide. */
function candleCup(): THREE.BufferGeometry {
  const profile: [number, number, string][] = [
    [0.004, -0.122, '#2E1D14'], [0.040, -0.106, '#38241A'], [0.060, -0.066, '#4A3020'], [0.054, -0.058, '#5A3C27'],
    [0.020, -0.066, '#FFE9A0'], [0.030, -0.036, '#FFCB55'], [0.019, 0.000, '#F29A2C'], [0.001, 0.044, '#D9661C'],
  ];
  const SIDES = 7;
  const geo = new THREE.LatheGeometry(profile.map(([x, y]) => new THREE.Vector2(x, y)), SIDES);
  const shades = profile.map(([, , c]) => new THREE.Color(c));
  const colors: number[] = [];
  for (let i = 0; i <= SIDES; i++) for (const c of shades) colors.push(c.r, c.g, c.b);
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  return geo;
}

interface Strung {
  group: THREE.Group;
  rope: THREE.Mesh;
  beads: THREE.InstancedMesh;
  beadPos: THREE.Vector3[];
  halos: THREE.Sprite[];
  count: number;
  at: number;
}

const _beadMat4 = new THREE.Matrix4();
const _beadScale = new THREE.Vector3();
const _beadQuat = new THREE.Quaternion();

export class StringLights {
  readonly group = new THREE.Group();
  private strung = new Map<string, Strung>();
  private aimed: Strung | null = null;
  private aimKey = '';
  private beadGeo = candleCup();
  private ropeMat = this.paint('#5A4230');
  private beadMat = this.paint('#FFFFFF', true);
  /** Candles on a string to a Lantern the Pale Stag put out. */
  private outMat = this.paint('#3A3842', true);
  private aimMat = this.paint('#527D43');
  private stopMat = this.paint('#B4472F');
  private haloMat = new THREE.SpriteMaterial({ map: getGlowHaloTexture(), color: '#FFB85C', transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });

  private paint(color: string, vertexColors = false): THREE.ShaderMaterial {
    return createFlatMaterial({ color, vertexColors, side: THREE.DoubleSide, transparent: true, opacity: 0.95, depthWrite: false });
  }

  private hang(line: THREE.Curve<THREE.Vector3>, rope: THREE.Material, bead: THREE.Material, glow: boolean, thick: number, at: number): Strung {
    const group = new THREE.Group();
    const length = line.getLength();
    const mesh = new THREE.Mesh(new THREE.TubeGeometry(line, 24, thick, ROPE_SIDES, false), rope);
    mesh.raycast = () => {};
    group.add(mesh);
    const n = Math.max(2, Math.round(length / 0.38));
    const beadPos: THREE.Vector3[] = [];
    const halos: THREE.Sprite[] = [];
    const beads = new THREE.InstancedMesh(this.beadGeo, bead, n);
    beads.frustumCulled = false;
    beads.raycast = () => {};
    for (let i = 1; i <= n; i++) {
      const p = line.getPointAt(i / (n + 1));
      p.y -= 0.050;
      beadPos.push(p);
      _beadMat4.compose(p, _beadQuat, _beadScale.setScalar(1));
      beads.setMatrixAt(i - 1, _beadMat4);
      if (!glow) continue;
      const halo = new THREE.Sprite(this.haloMat);
      halo.position.copy(p).y -= 0.02;
      halo.renderOrder = 14;
      halo.raycast = () => {};
      halos.push(halo);
      group.add(halo);
    }
    beads.count = n;
    beads.instanceMatrix.needsUpdate = true;
    group.add(beads);
    this.group.add(group);
    return { group, rope: mesh, beads, beadPos, halos, count: mesh.geometry.index!.count, at };
  }

  /** The rope runs out from the light, and each bead pops on as it passes. */
  private draw(s: Strung, t: number, size: number, time: number): void {
    const eased = 1 - (1 - THREE.MathUtils.clamp(t, 0, 1)) ** 3;
    const ring = ROPE_SIDES * 6;
    s.rope.geometry.setDrawRange(0, Math.ceil((s.count * eased) / ring) * ring);
    const n = s.beadPos.length;
    for (let i = 0; i < n; i++) {
      const on = THREE.MathUtils.clamp((eased - (i + 1) / (n + 1)) * 8 + 1, 0.01, 1);
      const pulse = 1 + Math.sin(time * 1.6 + i * 1.1) * 0.05;
      _beadMat4.compose(s.beadPos[i], _beadQuat, _beadScale.setScalar(on * size * pulse));
      s.beads.setMatrixAt(i, _beadMat4);
      if (s.halos[i]?.visible) s.halos[i].scale.setScalar(on * 0.36 * pulse);
    }
    s.beads.instanceMatrix.needsUpdate = true;
  }

  private remove(s: Strung): void {
    this.group.remove(s.group);
    s.rope.geometry.dispose();
    s.beads.dispose();
  }

  /** `holding` is true while the player has a Lantern in hand: the strings stand out then. */
  update(links: readonly LightLink[], grid: TileNode[][], time: number, night: number, holding: boolean): void {
    this.ropeMat.uniforms.uOpacity.value = holding ? 1 : 0.92;
    this.haloMat.opacity = night * 0.42;
    const showHalos = night > 0.005;
    const wanted = stringsFor(links, grid);
    const ids = new Set(wanted.map((s) => s.id));
    for (const [id, s] of this.strung) if (!ids.has(id)) { this.remove(s); this.strung.delete(id); }
    for (const { from, to, id } of wanted) {
      let s = this.strung.get(id);
      if (!s) this.strung.set(id, s = this.hang(stringLine(grid, from, to), this.ropeMat, this.beadMat, true, 0.011, grid[to.y][to.x].placedAtTime));
      const lit = grid[to.y][to.x].baseLightRadius > 0;
      s.beads.material = lit ? this.beadMat : this.outMat;
      for (const h of s.halos) h.visible = lit && showHalos;
      this.draw(s, (time - s.at) / DRAW_SECONDS, holding ? 1.25 : 1.05, time);
    }
  }

  /** A string held out from the nearest light to the pointer. Past its reach it falls short. */
  aim(to: GridPos | null, lights: readonly GridPos[], grid: TileNode[][], clock: number): void {
    const from = to && nearestLight(to, lights);
    const id = to && from ? `${key(from)}-${key(to)}` : '';
    if (id !== this.aimKey) {
      if (this.aimed) this.remove(this.aimed);
      this.aimed = null;
      this.aimKey = id;
      if (id) {
        const mat = gridDist(from!, to!) > LINK_RANGE + 0.01 ? this.stopMat : this.aimMat;
        this.aimed = this.hang(stringLine(grid, from!, to!), mat, mat, false, 0.015, clock);
      }
    }
    if (this.aimed) this.draw(this.aimed, (clock - this.aimed.at) / AIM_SECONDS, 0.95, clock);
  }

  dispose(): void {
    for (const s of this.strung.values()) this.remove(s);
    if (this.aimed) this.remove(this.aimed);
    this.beadGeo.dispose();
    for (const m of [this.ropeMat, this.beadMat, this.outMat, this.aimMat, this.stopMat, this.haloMat]) m.dispose();
  }
}
