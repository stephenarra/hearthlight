import * as THREE from 'three';
import {
  ACORN_VOLLEY_RANGE,
  BELFRY_RANGE,
  GRID_SIZE,
  HEARTH_POS,
  LANTERN_LIGHT_RADIUS,
  PALETTE,
  PATROL_LEASH_RADIUS,
  TETHER_RANGE,
  gridDist,
  gridToWorld,
  isInBounds,
} from '../game/constants';
import type {
  CardTileKind,
  GridPos,
  LandmarkNode,
  LightSource,
  Projectile,
  SquadState,
  TetherEdge,
  TileNode,
  WavePlan,
} from '../game/types';
import { disposeObject3D } from './meshes/tileMeshes';
import { getGlowHaloTexture } from './textures';

interface TetherVisual {
  id: string;
  group: THREE.Group;
  ropeMesh: THREE.Mesh;
  totalIndices: number;
  bulbGeo: THREE.BufferGeometry;
  bulbs: THREE.Mesh[];
  bulbHalos: THREE.Sprite[];
  bulbMat: THREE.MeshBasicMaterial;
  fromWorld: THREE.Vector3;
  toWorld: THREE.Vector3;
  createdAt: number;
  snappedAt: number | null;
  brokenBuilt: boolean;
  halfA?: THREE.Mesh;
  halfB?: THREE.Mesh;
}

interface BurstParticle {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  age: number;
  life: number;
  gravity: number;
  startScale: number;
  endScale: number;
}

interface ProjectilePoolEntry {
  root: THREE.Group;
  acorn: THREE.Group;
  beads: THREE.Mesh[];
}

interface RingEffect {
  mesh: THREE.Mesh;
  age: number;
  life: number;
  startScale: number;
  endScale: number;
}

interface FloatingTextItem {
  sprite: THREE.Sprite;
  texture: THREE.CanvasTexture;
  age: number;
  life: number;
  velY: number;
}

interface FireflyItem {
  mesh: THREE.Mesh;
  phase: number;
  speed: number;
  orbitR: number;
  baseY: number;
  sourceIdx: number;
}

interface EmberItem {
  mesh: THREE.Mesh;
  age: number;
  life: number;
  driftX: number;
  driftZ: number;
  phase: number;
}

interface PollenMote {
  mesh: THREE.Mesh;
  baseX: number;
  baseY: number;
  baseZ: number;
  phase: number;
  speed: number;
  driftR: number;
}

interface BerryOrbItem {
  mesh: THREE.Mesh;
  from: THREE.Vector3;
  to: THREE.Vector3;
  age: number;
  life: number;
  delay: number;
  arcH: number;
}

interface DuskBirdItem {
  group: THREE.Group;
  wingL: THREE.Mesh;
  wingR: THREE.Mesh;
  vel: THREE.Vector3;
  age: number;
  life: number;
  flapSpeed: number;
  phase: number;
}

interface StingBeamItem {
  line: THREE.Line;
  age: number;
  life: number;
}

const MAX_FIREFLIES = 28;
const MAX_POLLEN = 22;
const MAX_SMOKE = 18;
const MAX_EMBERS = 18;
const MAX_SPARKS = 64;
const ACORN_TRAIL_BEADS = 6;
const INK_SPLATTER_PALETTE = ['#261E30', '#261E30', '#4D3661', '#4D3661', '#F8F2E7'];

function createWatercolorBloomTexture(): THREE.CanvasTexture {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const cx = size * 0.5;
  const cy = size * 0.5;
  ctx.clearRect(0, 0, size, size);

  // Build organic wobbly wet-edge contour using layered low-frequency harmonics
  const pts = 72;
  const wobble = (a: number, amp: number, seed: number) =>
    1 +
    amp * (0.55 * Math.sin(a * 3 + seed) + 0.3 * Math.cos(a * 5 - seed * 1.4) + 0.15 * Math.sin(a * 9 + seed * 2.1));

  // Feathered soft inner wash
  const washGrad = ctx.createRadialGradient(cx, cy, size * 0.12, cx, cy, size * 0.48);
  washGrad.addColorStop(0.0, 'rgba(255, 255, 255, 0.0)');
  washGrad.addColorStop(0.55, 'rgba(255, 255, 255, 0.10)');
  washGrad.addColorStop(0.76, 'rgba(255, 255, 255, 0.38)');
  washGrad.addColorStop(0.86, 'rgba(255, 255, 255, 0.72)');
  washGrad.addColorStop(0.93, 'rgba(255, 255, 255, 0.24)');
  washGrad.addColorStop(1.0, 'rgba(255, 255, 255, 0.0)');

  ctx.save();
  ctx.beginPath();
  for (let i = 0; i <= pts; i++) {
    const a = (i / pts) * Math.PI * 2;
    const r = size * 0.46 * wobble(a, 0.055, 0.7);
    const x = cx + Math.cos(a) * r;
    const y = cy + Math.sin(a) * r;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.fillStyle = washGrad;
  ctx.fill();

  // Subtle darker capillary pigment rim
  ctx.beginPath();
  for (let i = 0; i <= pts; i++) {
    const a = (i / pts) * Math.PI * 2;
    const r = size * 0.415 * wobble(a, 0.048, 1.3);
    const x = cx + Math.cos(a) * r;
    const y = cy + Math.sin(a) * r;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.lineWidth = 5;
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.92)';
  ctx.stroke();

  // Delicate secondary feather rim
  ctx.beginPath();
  for (let i = 0; i <= pts; i++) {
    const a = (i / pts) * Math.PI * 2;
    const r = size * 0.37 * wobble(a, 0.06, 2.9);
    const x = cx + Math.cos(a) * r;
    const y = cy + Math.sin(a) * r;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.45)';
  ctx.stroke();
  ctx.restore();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.NoColorSpace;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  return tex;
}

function createPlacementBrushTexture(): THREE.CanvasTexture {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const cx = size * 0.5;
  const cy = size * 0.5;
  ctx.clearRect(0, 0, size, size);

  const pts = 64;
  const wobble = (a: number, amp: number, seed: number) =>
    1 +
    amp * (0.5 * Math.sin(a * 4 + seed) + 0.3 * Math.cos(a * 7 - seed * 1.2) + 0.2 * Math.sin(a * 11 + seed * 0.6));

  // Feathered watercolor dab interior
  const grad = ctx.createRadialGradient(cx, cy, size * 0.06, cx, cy, size * 0.45);
  grad.addColorStop(0.0, 'rgba(255, 255, 255, 0.42)');
  grad.addColorStop(0.62, 'rgba(255, 255, 255, 0.34)');
  grad.addColorStop(0.82, 'rgba(255, 255, 255, 0.58)');
  grad.addColorStop(0.94, 'rgba(255, 255, 255, 0.14)');
  grad.addColorStop(1.0, 'rgba(255, 255, 255, 0.0)');

  ctx.beginPath();
  for (let i = 0; i <= pts; i++) {
    const a = (i / pts) * Math.PI * 2;
    const r = size * 0.44 * wobble(a, 0.045, 0.5);
    const x = cx + Math.cos(a) * r;
    const y = cy + Math.sin(a) * r;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.fillStyle = grad;
  ctx.fill();

  // Subtle darker capillary pigment rim (tinted white so vertex/material color drives tint)
  ctx.beginPath();
  for (let i = 0; i <= pts; i++) {
    const a = (i / pts) * Math.PI * 2;
    const r = size * 0.405 * wobble(a, 0.04, 1.8);
    const x = cx + Math.cos(a) * r;
    const y = cy + Math.sin(a) * r;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.lineWidth = 4.5;
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.82)';
  ctx.stroke();

  // Fine dashed compass circle inside the wash
  ctx.save();
  ctx.setLineDash([10, 8]);
  ctx.beginPath();
  ctx.arc(cx, cy, size * 0.34, 0, Math.PI * 2);
  ctx.lineWidth = 2.6;
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.92)';
  ctx.stroke();
  ctx.restore();

  // Delicate compass tick marks at N/E/S/W
  ctx.lineWidth = 2.6;
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.88)';
  for (let k = 0; k < 4; k++) {
    const a = (k * Math.PI) / 2;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * size * 0.30, cy + Math.sin(a) * size * 0.30);
    ctx.lineTo(cx + Math.cos(a) * size * 0.38, cy + Math.sin(a) * size * 0.38);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.NoColorSpace;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  return tex;
}

function createSoftWashDiscTexture(): THREE.CanvasTexture {
  const size = 192;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const cx = size * 0.5;
  const cy = size * 0.5;
  const grad = ctx.createRadialGradient(cx, cy, size * 0.05, cx, cy, size * 0.49);
  grad.addColorStop(0.0, 'rgba(255, 255, 255, 0.35)');
  grad.addColorStop(0.72, 'rgba(255, 255, 255, 0.24)');
  grad.addColorStop(0.92, 'rgba(255, 255, 255, 0.55)');
  grad.addColorStop(1.0, 'rgba(255, 255, 255, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.NoColorSpace;
  tex.minFilter = THREE.LinearFilter;
  return tex;
}

function createSmokeDabTexture(): THREE.CanvasTexture {
  const size = 128;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const cx = size * 0.5;
  const cy = size * 0.5;
  // Soft layered cotton watercolor puffs
  const blobs = [
    { x: 0, y: 0, r: 0.44, a: 0.68 },
    { x: -0.14, y: 0.08, r: 0.32, a: 0.42 },
    { x: 0.16, y: -0.06, r: 0.3, a: 0.38 },
  ];
  for (const b of blobs) {
    const bx = cx + b.x * size;
    const by = cy + b.y * size;
    const br = b.r * size;
    const g = ctx.createRadialGradient(bx, by, br * 0.1, bx, by, br);
    g.addColorStop(0.0, `rgba(255, 255, 255, ${b.a})`);
    g.addColorStop(0.62, `rgba(255, 255, 255, ${b.a * 0.55})`);
    g.addColorStop(1.0, 'rgba(255, 255, 255, 0.0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(bx, by, br, 0, Math.PI * 2);
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.NoColorSpace;
  tex.minFilter = THREE.LinearFilter;
  return tex;
}

export class EffectsManager {
  public readonly group = new THREE.Group();

  private tetherLayer = new THREE.Group();
  private previewLayer = new THREE.Group();
  private waveLayer = new THREE.Group();
  private projectileLayer = new THREE.Group();
  private particleLayer = new THREE.Group();
  private textLayer = new THREE.Group();
  private ambientLayer = new THREE.Group();

  private tethers = new Map<string, TetherVisual>();
  private particles: BurstParticle[] = [];
  private sparkMatCache = new Map<string, THREE.MeshBasicMaterial>();
  private projectilePool: ProjectilePoolEntry[] = [];
  private rings: RingEffect[] = [];
  private floatingTexts: FloatingTextItem[] = [];
  private smokePuffs: Array<{ sprite: THREE.Sprite; age: number; life: number; driftX: number; driftZ: number }> = [];
  private smokeSpawnAccum = 0;
  private embers: EmberItem[] = [];
  private emberSpawnAccum = 0;
  private cottageSmokeAccum = 0;
  private fireflies: FireflyItem[] = [];
  private pollenMotes: PollenMote[] = [];
  private berryOrbs: BerryOrbItem[] = [];
  private duskBirds: DuskBirdItem[] = [];
  private stingBeams: StingBeamItem[] = [];

  private wavePlanKey = '';
  private waveRibbonMats: THREE.MeshBasicMaterial[] = [];
  private waveRibbonMeta: Array<{ mesh: THREE.Mesh; pathT: number; isCrow: boolean; isBoss: boolean }> = [];
  private waveChevrons: THREE.Mesh[] = [];
  private waveBadgeTextures: THREE.CanvasTexture[] = [];
  private previewPulseMats: THREE.LineBasicMaterial[] = [];

  // Shared tiny geometries for burst particles / projectiles
  private sparkGeo = new THREE.OctahedronGeometry(0.055, 0);
  private bloomRingGeo = new THREE.PlaneGeometry(2.0, 2.0);
  private emberGeo = new THREE.OctahedronGeometry(0.025, 0);
  private fireflyGeo = new THREE.SphereGeometry(0.032, 6, 5);
  private pollenGeo = new THREE.SphereGeometry(0.028, 5, 4);
  private berryOrbGeo = new THREE.SphereGeometry(0.075, 8, 7);
  private birdWingGeo = new THREE.BoxGeometry(0.11, 0.012, 0.045);
  private acornBodyGeo = new THREE.SphereGeometry(0.068, 7, 6);
  private acornCapGeo = new THREE.CylinderGeometry(0.072, 0.052, 0.04, 7);
  private trailBeadGeo = new THREE.SphereGeometry(0.026, 5, 4);

  // Cached watercolor brush textures
  private bloomTex = createWatercolorBloomTexture();
  private placementBrushTex = createPlacementBrushTexture();
  private washDiscTex = createSoftWashDiscTexture();
  private smokeDabTex = createSmokeDabTexture();

  private acornBodyMat = new THREE.MeshBasicMaterial({ color: new THREE.Color('#8F5A2B') });
  private acornCapMat = new THREE.MeshBasicMaterial({ color: new THREE.Color('#4B3019') });
  private trailBeadMats: THREE.MeshBasicMaterial[] = [];
  private emberMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color('#FFC65A'),
    transparent: true,
    opacity: 0.92,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  private ropeMat = new THREE.MeshBasicMaterial({ color: new THREE.Color('#34241B') });
  private fireflyMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color('#FFD985'),
    transparent: true,
    opacity: 0.0,
    depthWrite: false,
  });
  private pollenMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color('#FFF5D6'),
    transparent: true,
    opacity: 0.55,
    depthWrite: false,
  });
  private berryOrbMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color('#E86842'),
    transparent: true,
    opacity: 0.95,
    depthWrite: false,
  });
  private birdMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color('#2B1E16'),
    transparent: true,
    opacity: 0.92,
    depthWrite: false,
  });

  // Reusable placement preview objects
  private validTilesGroup = new THREE.Group();
  private validTileMat: THREE.MeshBasicMaterial | null = null;
  private validTileGeo: THREE.PlaneGeometry | null = null;
  private validBarHGeo: THREE.PlaneGeometry | null = null;
  private validBarVGeo: THREE.PlaneGeometry | null = null;
  private validBracketMat: THREE.MeshBasicMaterial | null = null;
  private validLinkMat: THREE.MeshBasicMaterial | null = null;
  private lastValidKey = '';
  private ghostGroup = new THREE.Group();
  private ghostOutline: THREE.LineSegments;
  private ghostFill: THREE.Mesh;
  private radiusRingGroup = new THREE.Group();
  private previewTetherGroup = new THREE.Group();
  private abilityArcGroup = new THREE.Group();
  private postRingGroup = new THREE.Group();
  private moveHoverRing: THREE.Mesh;

  private lastPreviewKey = '';
  private lastAbilityKey = '';
  private lastPostRingKey = '';

  constructor() {
    this.group.name = 'effects_manager';
    this.group.add(
      this.waveLayer,
      this.previewLayer,
      this.tetherLayer,
      this.projectileLayer,
      this.particleLayer,
      this.ambientLayer,
      this.textLayer
    );

    this.bloomRingGeo.rotateX(-Math.PI * 0.5);

    // Build reusable watercolor brush-dab placement ghost
    const gGeo = new THREE.EdgesGeometry(new THREE.BoxGeometry(0.92, 0.03, 0.92));
    this.ghostOutline = new THREE.LineSegments(
      gGeo,
      new THREE.LineBasicMaterial({
        color: new THREE.Color('#6DA35D'),
        transparent: true,
        opacity: 0.85,
        depthTest: false,
      })
    );
    this.ghostOutline.visible = false;
    this.ghostOutline.renderOrder = 14;
    this.ghostOutline.raycast = () => {};
    const ghostFillMat = new THREE.MeshBasicMaterial({
      map: this.placementBrushTex,
      color: new THREE.Color('#6DA35D'),
      transparent: true,
      opacity: 0.72,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    ghostFillMat.userData.sharedTexture = true;
    this.ghostFill = new THREE.Mesh(new THREE.PlaneGeometry(1.18, 1.18), ghostFillMat);
    this.ghostFill.rotation.x = -Math.PI * 0.5;
    this.ghostFill.position.y = 0.01;
    this.ghostFill.renderOrder = 13;
    this.ghostFill.userData.sharedTexture = true;
    this.ghostFill.raycast = () => {};
    this.ghostGroup.add(this.ghostOutline, this.ghostFill);
    this.ghostGroup.visible = false;

    this.validTileMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color('#6DB359'),
      transparent: true,
      opacity: 0.28,
      side: THREE.DoubleSide,
      depthWrite: false,
      depthTest: false,
    });
    this.validTileGeo = new THREE.PlaneGeometry(0.84, 0.84);

    // Bold hand-inked corner-bracket quads (visible at Retina DPI, unlike 1px GL lines)
    this.validBarHGeo = new THREE.PlaneGeometry(0.22, 0.065);
    this.validBarVGeo = new THREE.PlaneGeometry(0.065, 0.22);
    this.validBracketMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color('#3C7A33'),
      transparent: true,
      opacity: 0.92,
      side: THREE.DoubleSide,
      depthWrite: false,
      depthTest: false,
    });
    this.validLinkMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color('#E89A24'),
      transparent: true,
      opacity: 0.98,
      side: THREE.DoubleSide,
      depthWrite: false,
      depthTest: false,
    });

    this.validTilesGroup.visible = false;
    this.previewLayer.add(this.validTilesGroup);

    this.radiusRingGroup.visible = false;
    this.previewTetherGroup.visible = false;

    // Soft painted watercolor move ring when hovering with a squad selected
    const moveRingMat = new THREE.MeshBasicMaterial({
      map: this.bloomTex,
      color: new THREE.Color('#FFE8B0'),
      transparent: true,
      opacity: 0.78,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    moveRingMat.userData.sharedTexture = true;
    this.moveHoverRing = new THREE.Mesh(new THREE.PlaneGeometry(0.96, 0.96), moveRingMat);
    this.moveHoverRing.rotation.x = -Math.PI * 0.5;
    this.moveHoverRing.visible = false;
    this.moveHoverRing.userData.sharedTexture = true;
    this.moveHoverRing.raycast = () => {};

    this.previewLayer.add(
      this.ghostGroup,
      this.radiusRingGroup,
      this.previewTetherGroup,
      this.abilityArcGroup,
      this.postRingGroup,
      this.moveHoverRing
    );

    // Build per-bead fading cream trail materials for acorn arcs
    for (let i = 0; i < ACORN_TRAIL_BEADS; i++) {
      const fade = 1 - i / (ACORN_TRAIL_BEADS + 0.6);
      this.trailBeadMats.push(
        new THREE.MeshBasicMaterial({
          color: new THREE.Color('#FFF1C9'),
          transparent: true,
          opacity: 0.78 * fade,
          depthWrite: false,
        })
      );
    }

    // Pre-allocate fireflies
    for (let i = 0; i < MAX_FIREFLIES; i++) {
      const m = new THREE.Mesh(this.fireflyGeo, this.fireflyMat);
      m.visible = false;
      m.raycast = () => {};
      this.ambientLayer.add(m);
      this.fireflies.push({
        mesh: m,
        phase: (i / MAX_FIREFLIES) * Math.PI * 2 + i * 0.37,
        speed: 0.55 + (i % 5) * 0.14,
        orbitR: 0.35 + (i % 4) * 0.32,
        baseY: 0.45 + (i % 3) * 0.18,
        sourceIdx: i,
      });
    }

    // Pre-allocate daytime floating pollen motes
    for (let i = 0; i < MAX_POLLEN; i++) {
      const m = new THREE.Mesh(this.pollenGeo, this.pollenMat);
      m.userData.sharedGeometry = true;
      m.userData.sharedMaterial = true;
      m.raycast = () => {};
      const angle = (i / MAX_POLLEN) * Math.PI * 2 + (i % 3) * 0.41;
      const dist = 1.0 + (i % 5) * 0.85;
      const baseX = Math.cos(angle) * dist;
      const baseZ = Math.sin(angle) * dist;
      const baseY = 0.5 + (i % 4) * 0.28;
      m.position.set(baseX, baseY, baseZ);
      this.ambientLayer.add(m);
      this.pollenMotes.push({
        mesh: m,
        baseX,
        baseY,
        baseZ,
        phase: i * 1.13,
        speed: 0.32 + (i % 4) * 0.1,
        driftR: 0.28 + (i % 3) * 0.18,
      });
    }
  }

  private getTileTopY(grid: TileNode[][], gx: number, gy: number): number {
    if (!isInBounds(gx, gy)) return 0.12;
    const t = grid[gy][gx];
    if (t.terrain === 'creek') return 0.03;
    const base = Math.max(0.08, t.elevation || 0.12);
    return t.tileId === 'cobble_path' ? base + 0.042 : base;
  }

  private getAnchorWorld(grid: TileNode[][], pos: GridPos): THREE.Vector3 {
    const w = gridToWorld(pos.x, pos.y);
    const tile = isInBounds(pos.x, pos.y) ? grid[pos.y][pos.x] : undefined;
    const baseY = this.getTileTopY(grid, pos.x, pos.y);
    const anchorOffset = tile?.tileId === 'hearth' ? 1.05 : 0.92;
    return new THREE.Vector3(w.x, baseY + anchorOffset, w.z);
  }

  // ---------------------------------------------------------------------------
  // 1. Catenary String Lights
  // ---------------------------------------------------------------------------

  public updateTethers(tethers: TetherEdge[], grid: TileNode[][], simTime: number, nightFactor: number): void {
    const activeIds = new Set<string>();

    for (const edge of tethers) {
      activeIds.add(edge.id);
      let vis = this.tethers.get(edge.id);
      const fromW = this.getAnchorWorld(grid, edge.from);
      const toW = this.getAnchorWorld(grid, edge.to);

      if (!vis) {
        vis = this.createTetherVisual(edge, fromW, toW);
        this.tethers.set(edge.id, vis);
        this.tetherLayer.add(vis.group);
      }

      vis.snappedAt = edge.snappedAt;

      if (edge.snappedAt !== null) {
        const snapAge = Math.max(0, simTime - edge.snappedAt);
        if (!vis.brokenBuilt) {
          this.convertTetherToBroken(vis);
        }
        const droop = Math.min(1, snapAge * 2.4);
        if (vis.halfA && vis.halfB) {
          vis.halfA.rotation.x = droop * 0.65;
          vis.halfB.rotation.x = -droop * 0.65;
          vis.halfA.position.y = -droop * 0.08;
          vis.halfB.position.y = -droop * 0.08;
        }
        const fade = Math.max(0, 1 - snapAge / 2.4);
        vis.bulbMat.opacity = fade * 0.35;
        for (const halo of vis.bulbHalos) {
          halo.visible = false;
        }
        vis.group.visible = fade > 0.01;
      } else {
        // Spawn draw-in tween (0.45s) using drawRange so rope grows cleanly from fromW -> toW
        const age = Math.max(0, simTime - edge.createdAt);
        const t = Math.min(1, age / 0.45);
        const ease = 1 - Math.pow(1 - t, 3);
        vis.group.visible = true;
        vis.ropeMesh.geometry.setDrawRange(0, Math.max(6, Math.floor(ease * vis.totalIndices)));

        const glowColor = edge.isLit
          ? nightFactor > 0.3
            ? '#FFB85C'
            : '#FFE39C'
          : '#7B746B';
        vis.bulbMat.color.set(glowColor);
        vis.bulbMat.opacity = edge.isLit ? 0.95 : 0.45;

        const haloStrength = edge.isLit ? 0.14 + nightFactor * 0.44 : 0.0;
        for (let i = 0; i < vis.bulbs.length; i++) {
          const bulbStart = i * 0.08;
          const bt = Math.max(0, Math.min(1, (t - bulbStart) / 0.35));
          const pop = bt < 0.7 ? (bt / 0.7) * 1.2 : 1.2 - ((bt - 0.7) / 0.3) * 0.2;
          const pulse = edge.isLit ? 1 + Math.sin(simTime * 3.8 + i * 1.1) * 0.08 : 0.85;
          vis.bulbs[i].scale.setScalar(Math.max(0.01, pop * pulse));

          const halo = vis.bulbHalos[i];
          if (halo) {
            halo.visible = haloStrength > 0.02 && bt > 0.25;
            if (halo.visible) {
              (halo.material as THREE.SpriteMaterial).opacity = haloStrength * Math.min(1, bt * 1.4);
              const hScale = (0.34 + nightFactor * 0.18) * pulse * Math.min(1, bt * 1.2);
              halo.scale.set(hScale, hScale, 1);
            }
          }
        }
      }
    }

    // Remove stale tethers no longer in simulation list
    for (const [id, vis] of this.tethers.entries()) {
      if (!activeIds.has(id)) {
        this.disposeTetherVisual(vis);
        this.tethers.delete(id);
      }
    }
  }

  private disposeTetherVisual(vis: TetherVisual): void {
    this.tetherLayer.remove(vis.group);
    disposeObject3D(vis.group);
    vis.bulbGeo.dispose();
    vis.bulbMat.dispose();
  }

  private createTetherVisual(edge: TetherEdge, fromW: THREE.Vector3, toW: THREE.Vector3): TetherVisual {
    const group = new THREE.Group();
    const mid = fromW.clone().lerp(toW, 0.5);
    const dist = fromW.distanceTo(toW);
    mid.y -= Math.min(0.42, 0.14 + dist * 0.11);

    const curve = new THREE.QuadraticBezierCurve3(fromW, mid, toW);
    const ropeGeo = new THREE.TubeGeometry(curve, 18, 0.016, 6, false);
    const totalIndices = ropeGeo.index ? ropeGeo.index.count : ropeGeo.attributes.position.count;
    const ropeMesh = new THREE.Mesh(ropeGeo, this.ropeMat);
    ropeMesh.raycast = () => {};
    ropeMesh.userData.sharedMaterial = true;
    group.add(ropeMesh);

    const bulbMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color('#FFE39C'),
      transparent: true,
      opacity: 0.95,
    });
    const bulbs: THREE.Mesh[] = [];
    const bulbHalos: THREE.Sprite[] = [];
    const bulbGeo = new THREE.SphereGeometry(0.044, 7, 6);
    for (let i = 1; i <= 5; i++) {
      const p = curve.getPoint(i / 6);
      const bulb = new THREE.Mesh(bulbGeo, bulbMat);
      bulb.position.set(p.x, p.y - 0.032, p.z);
      bulb.userData.sharedGeometry = true;
      bulb.userData.sharedMaterial = true;
      bulb.raycast = () => {};
      group.add(bulb);
      bulbs.push(bulb);

      const haloMat = new THREE.SpriteMaterial({
        map: getGlowHaloTexture(),
        color: new THREE.Color('#FFB85C'),
        transparent: true,
        opacity: 0.32,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      haloMat.userData.sharedTexture = true;
      const halo = new THREE.Sprite(haloMat);
      halo.position.set(p.x, p.y - 0.032, p.z);
      halo.scale.set(0.36, 0.36, 1);
      halo.renderOrder = 14;
      halo.userData.sharedTexture = true;
      halo.raycast = () => {};
      group.add(halo);
      bulbHalos.push(halo);
    }

    return {
      id: edge.id,
      group,
      ropeMesh,
      totalIndices,
      bulbGeo,
      bulbs,
      bulbHalos,
      bulbMat,
      fromWorld: fromW.clone(),
      toWorld: toW.clone(),
      createdAt: edge.createdAt,
      snappedAt: edge.snappedAt,
      brokenBuilt: false,
    };
  }

  private convertTetherToBroken(vis: TetherVisual): void {
    vis.brokenBuilt = true;
    vis.ropeMesh.visible = false;

    const mid = vis.fromWorld.clone().lerp(vis.toWorld, 0.5);
    const dropA = new THREE.Vector3(mid.x - (mid.x - vis.fromWorld.x) * 0.35, vis.fromWorld.y - 0.55, mid.z - (mid.z - vis.fromWorld.z) * 0.35);
    const dropB = new THREE.Vector3(mid.x + (vis.toWorld.x - mid.x) * 0.35, vis.toWorld.y - 0.55, mid.z + (vis.toWorld.z - mid.z) * 0.35);

    const curveA = new THREE.QuadraticBezierCurve3(
      vis.fromWorld,
      vis.fromWorld.clone().lerp(dropA, 0.5).add(new THREE.Vector3(0, -0.08, 0)),
      dropA
    );
    const curveB = new THREE.QuadraticBezierCurve3(
      vis.toWorld,
      vis.toWorld.clone().lerp(dropB, 0.5).add(new THREE.Vector3(0, -0.08, 0)),
      dropB
    );

    const halfA = new THREE.Mesh(new THREE.TubeGeometry(curveA, 8, 0.015, 5, false), this.ropeMat);
    const halfB = new THREE.Mesh(new THREE.TubeGeometry(curveB, 8, 0.015, 5, false), this.ropeMat);
    halfA.userData.sharedMaterial = true;
    halfB.userData.sharedMaterial = true;
    halfA.raycast = () => {};
    halfB.raycast = () => {};
    vis.group.add(halfA, halfB);
    vis.halfA = halfA;
    vis.halfB = halfB;
  }

  // ---------------------------------------------------------------------------
  // 2. Incoming Wave Preview Trails (Ribbon Dashes + Chevrons, DAY_PHASE)
  // ---------------------------------------------------------------------------

  private createSpawnBadgeSprite(label: string, isBoss: boolean): { sprite: THREE.Sprite; texture: THREE.CanvasTexture } {
    const canvas = document.createElement('canvas');
    canvas.width = 160;
    canvas.height = 56;
    const ctx = canvas.getContext('2d')!;
    ctx.clearRect(0, 0, 160, 56);

    // Parchment pill with ink border
    const r = 16;
    const x = 10;
    const y = 8;
    const w = 140;
    const h = 40;
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();

    ctx.fillStyle = isBoss ? '#5B2B78' : '#F4E8D1';
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = isBoss ? '#F2C14E' : '#2B1E16';
    ctx.stroke();

    ctx.font = 'bold 24px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = isBoss ? '#FFF1C9' : '#2B1E16';
    ctx.fillText(label, 80, 29);

    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.NoColorSpace;
    texture.minFilter = THREE.LinearFilter;
    const mat = new THREE.SpriteMaterial({
      map: texture,
      transparent: true,
      depthTest: false,
      depthWrite: false,
    });
    const sprite = new THREE.Sprite(mat);
    sprite.scale.set(1.15, 0.4, 1);
    sprite.renderOrder = 30;
    sprite.raycast = () => {};
    return { sprite, texture };
  }

  public updateWavePreviews(plan: WavePlan, grid: TileNode[][], visible: boolean, time: number): void {
    this.waveLayer.visible = visible;
    if (!visible) return;

    const key = `${plan.day}|${plan.groups
      .map((g) => {
        const counts = Object.entries(g.enemyCounts)
          .map(([k, v]) => `${k}:${v}`)
          .join(',');
        const paths = Object.entries(g.previewPaths)
          .map(([k, pts]) => `${k}=${(pts ?? []).map((p) => `${p.x}.${p.y}`).join('-')}`)
          .join(',');
        return `${g.spawnTile.x},${g.spawnTile.y}:${counts}:${paths}`;
      })
      .join(';')}`;

    if (key !== this.wavePlanKey) {
      this.wavePlanKey = key;
      for (const tex of this.waveBadgeTextures) {
        tex.dispose();
      }
      this.waveBadgeTextures = [];
      this.clearGroup(this.waveLayer);
      this.waveRibbonMats = [];
      this.waveRibbonMeta = [];
      this.waveChevrons = [];

      // Tip points to -Y so after rotation.x = -PI/2 it points toward +Z.
      // With rotation.order = 'YXZ' and rotation.y = Math.atan2(tan.x, tan.z),
      // (0, 0, +1) rotates strictly forward along (tan.x, 0, tan.z)!
      const chevronShape = new THREE.Shape();
      chevronShape.moveTo(0, -0.22);
      chevronShape.lineTo(0.18, 0.08);
      chevronShape.lineTo(0.09, 0.14);
      chevronShape.lineTo(0, -0.02);
      chevronShape.lineTo(-0.09, 0.14);
      chevronShape.lineTo(-0.18, 0.08);
      chevronShape.closePath();

      for (const grp of plan.groups) {
        const spawnW = gridToWorld(grp.spawnTile.x, grp.spawnTile.y);
        const spawnY = this.getTileTopY(grid, grp.spawnTile.x, grp.spawnTile.y);
        const hasStoatBoss = (grp.enemyCounts.stoat_boss ?? 0) > 0;
        const hasStagBoss = (grp.enemyCounts.briarback_boss ?? 0) > 0;
        const hasBoss = hasStoatBoss || hasStagBoss;

        // Flat bold chevron arrowhead on spawn edge tile pointing inward toward Hearth
        const spawnArrowMat = new THREE.MeshBasicMaterial({
          color: new THREE.Color(hasBoss ? '#8E2B4E' : '#B84A39'),
          transparent: true,
          opacity: 0.94,
          side: THREE.DoubleSide,
          depthWrite: false,
        });
        const chevron = new THREE.Mesh(new THREE.ShapeGeometry(chevronShape), spawnArrowMat);
        const dx = -spawnW.x;
        const dz = -spawnW.z;
        const len = Math.hypot(dx, dz) || 1;
        chevron.position.set(spawnW.x, spawnY + 0.09, spawnW.z);
        chevron.rotation.order = 'YXZ';
        chevron.rotation.y = Math.atan2(dx / len, dz / len);
        chevron.rotation.x = -Math.PI * 0.5;
        chevron.scale.setScalar(hasBoss ? 1.62 : 1.35);
        chevron.renderOrder = 11;
        chevron.raycast = () => {};
        this.waveLayer.add(chevron);
        this.waveChevrons.push(chevron);

        // Diegetic spawn-edge warning badge (e.g. "×6", "×6 · 2", or "BOSS!")
        const groundCount = (grp.enemyCounts.weasel ?? 0) + (grp.enemyCounts.stoat ?? 0);
        const crowCount = grp.enemyCounts.crow ?? 0;
        let badgeLabel = `×${groundCount}`;
        if (hasBoss) {
          badgeLabel = 'BOSS!';
        } else if (groundCount > 0 && crowCount > 0) {
          badgeLabel = `×${groundCount} · ${crowCount}`;
        } else if (crowCount > 0) {
          badgeLabel = `×${crowCount}`;
        }
        const badge = this.createSpawnBadgeSprite(badgeLabel, hasBoss);
        badge.sprite.position.set(spawnW.x, spawnY + 1.38, spawnW.z);
        badge.sprite.renderOrder = 20;
        (badge.sprite.material as THREE.SpriteMaterial).depthTest = false;
        this.waveLayer.add(badge.sprite);
        this.waveBadgeTextures.push(badge.texture);

        // Ground-hugging quad ribbon dashes per enemy kind
        const kinds = Object.keys(grp.previewPaths) as Array<keyof typeof grp.previewPaths>;
        for (const kind of kinds) {
          const path = grp.previewPaths[kind];
          if (!path || path.length < 2) continue;

          const isCrow = kind === 'crow';
          const isBoss = kind === 'stoat_boss' || kind === 'briarback_boss';
          const pts = path.map((p, idx) => {
            const w = gridToWorld(p.x, p.y);
            const t = idx / (path.length - 1);
            const y = isCrow
              ? 0.92 + Math.sin(t * Math.PI) * 0.34
              : this.getTileTopY(grid, p.x, p.y) + (isBoss ? 0.08 : 0.065);
            return new THREE.Vector3(w.x, y, w.z);
          });

          const curve = new THREE.CatmullRomCurve3(pts);
          const totalLen = Math.max(0.5, curve.getLength());
          const dashStep = isBoss ? 0.62 : 0.58;
          const dashCount = Math.max(2, Math.floor(totalLen / dashStep));
          const fillHex = isBoss
            ? kind === 'stoat_boss'
              ? '#8E2B4E'
              : '#5B2B78'
            : isCrow
              ? '#7D4D8A'
              : '#B84A39';
          const dashW = isBoss ? 0.15 : isCrow ? 0.09 : 0.12;
          const dashL = isBoss ? 0.36 : isCrow ? 0.28 : 0.32;

          for (let i = 0; i < dashCount; i++) {
            const u = Math.min(0.96, (i + 0.35) / dashCount);
            const pt = curve.getPointAt(u);
            const tan = curve.getTangentAt(u);
            const yaw = Math.atan2(tan.x, tan.z);

            // Crisp dark ink outline border plate slightly underneath
            const borderMat = new THREE.MeshBasicMaterial({
              color: new THREE.Color('#2B1E16'),
              transparent: true,
              opacity: isBoss ? 0.58 : isCrow ? 0.36 : 0.44,
              side: THREE.DoubleSide,
              depthWrite: false,
            });
            const borderMesh = new THREE.Mesh(
              new THREE.PlaneGeometry(dashW + 0.048, dashL + 0.048),
              borderMat
            );
            borderMesh.position.set(pt.x, pt.y - 0.004, pt.z);
            borderMesh.rotation.order = 'YXZ';
            borderMesh.rotation.y = yaw;
            borderMesh.rotation.x = -Math.PI * 0.5;
            borderMesh.renderOrder = 9;
            borderMesh.raycast = () => {};
            this.waveLayer.add(borderMesh);

            // Main colored ribbon dash (or chevron arrowhead every 3rd dash / final dash)
            const fillMat = new THREE.MeshBasicMaterial({
              color: new THREE.Color(fillHex),
              transparent: true,
              opacity: isBoss ? 0.92 : isCrow ? 0.68 : 0.86,
              side: THREE.DoubleSide,
              depthWrite: false,
            });
            const isArrow = i === dashCount - 1 || (i > 0 && i % 3 === 0);
            const dashGeo = isArrow
              ? new THREE.ShapeGeometry(chevronShape)
              : new THREE.PlaneGeometry(dashW, dashL);
            const dashMesh = new THREE.Mesh(dashGeo, fillMat);
            dashMesh.position.set(pt.x, pt.y, pt.z);
            dashMesh.rotation.order = 'YXZ';
            dashMesh.rotation.y = yaw;
            dashMesh.rotation.x = -Math.PI * 0.5;
            if (isArrow) {
              dashMesh.scale.setScalar(isBoss ? 1.12 : isCrow ? 0.72 : 0.88);
              borderMesh.visible = false;
            }
            dashMesh.renderOrder = 10;
            dashMesh.raycast = () => {};
            this.waveLayer.add(dashMesh);
            this.waveRibbonMats.push(fillMat);
            this.waveRibbonMeta.push({ mesh: dashMesh, pathT: u, isCrow, isBoss });
          }
        }
      }
    }

    // Animate traveling pulse along the wave path toward the target
    for (let i = 0; i < this.waveRibbonMeta.length; i++) {
      const meta = this.waveRibbonMeta[i];
      const mat = this.waveRibbonMats[i];
      const wave = 0.5 + 0.5 * Math.sin(time * 4.4 - meta.pathT * 10.5);
      const baseOp = meta.isBoss ? 0.74 : meta.isCrow ? 0.5 : 0.66;
      mat.opacity = baseOp + wave * 0.26;
    }
    for (let i = 0; i < this.waveChevrons.length; i++) {
      const c = this.waveChevrons[i];
      const base = 1.24 + Math.sin(time * 4.2 + i) * 0.14;
      c.scale.setScalar(base);
    }
  }

  // ---------------------------------------------------------------------------
  // 3. Tile Placement Ghost, Radius Ring, Preview Tethers & Ability Arcs
  // ---------------------------------------------------------------------------

  public updateValidTilesOverlay(
    validTiles: GridPos[],
    linkTiles: GridPos[],
    grid: TileNode[][],
    time: number,
    visible: boolean
  ): void {
    if (
      !visible ||
      validTiles.length === 0 ||
      !this.validTileMat ||
      !this.validTileGeo ||
      !this.validBarHGeo ||
      !this.validBarVGeo ||
      !this.validBracketMat ||
      !this.validLinkMat
    ) {
      this.validTilesGroup.visible = false;
      this.lastValidKey = '';
      return;
    }

    this.validTilesGroup.visible = true;
    const pulse = Math.sin(time * 3.4);
    this.validTileMat.opacity = 0.24 + pulse * 0.08;
    this.validBracketMat.opacity = 0.8 + pulse * 0.14;
    this.validLinkMat.opacity = 0.9 + pulse * 0.09;

    const linkSet = new Set(linkTiles.map((p) => `${p.x},${p.y}`));
    const key = `${validTiles.map((p) => `${p.x},${p.y}`).join('|')}#${linkTiles.map((p) => `${p.x},${p.y}`).join('|')}`;
    if (key === this.lastValidKey) return;
    this.lastValidKey = key;

    // Clear previous meshes without disposing shared geometries/materials
    while (this.validTilesGroup.children.length > 0) {
      this.validTilesGroup.remove(this.validTilesGroup.children[0]);
    }

    const half = 0.42;
    const inset = 0.34;
    const corners: Array<[number, number, number, number]> = [
      // [hx, hz, vx, vz]
      [-inset, -half, -half, -inset], // NW
      [inset, -half, half, -inset],   // NE
      [-inset, half, -half, inset],   // SW
      [inset, half, half, inset],     // SE
    ];

    for (const pos of validTiles) {
      const w = gridToWorld(pos.x, pos.y);
      const y = this.getTileTopY(grid, pos.x, pos.y) + 0.06;
      const isLandmarkLink = linkSet.has(`${pos.x},${pos.y}`);
      const mat = isLandmarkLink ? this.validLinkMat : this.validBracketMat;

      const dab = new THREE.Mesh(this.validTileGeo, this.validTileMat);
      dab.rotation.x = -Math.PI * 0.5;
      dab.position.set(w.x, y, w.z);
      dab.renderOrder = 25;
      dab.raycast = () => {};
      this.validTilesGroup.add(dab);

      for (const [hx, hz, vx, vz] of corners) {
        const barH = new THREE.Mesh(this.validBarHGeo, mat);
        barH.rotation.x = -Math.PI * 0.5;
        barH.position.set(w.x + hx, y + 0.015, w.z + hz);
        barH.renderOrder = isLandmarkLink ? 27 : 26;
        barH.raycast = () => {};
        this.validTilesGroup.add(barH);

        const barV = new THREE.Mesh(this.validBarVGeo, mat);
        barV.rotation.x = -Math.PI * 0.5;
        barV.position.set(w.x + vx, y + 0.015, w.z + vz);
        barV.renderOrder = isLandmarkLink ? 27 : 26;
        barV.raycast = () => {};
        this.validTilesGroup.add(barV);
      }
    }
  }

  public updatePlacementPreview(
    pos: GridPos | null,
    cardTileId: CardTileKind | null,
    valid: boolean,
    willAutoBridge: boolean,
    grid: TileNode[][],
    time: number,
    tetherRange = TETHER_RANGE,
    previewLinks?: { neighborPositions: GridPos[]; wouldLightLandmarks: string[] },
    landmarks?: LandmarkNode[]
  ): void {
    if (!pos || !cardTileId || !isInBounds(pos.x, pos.y)) {
      this.ghostGroup.visible = false;
      this.radiusRingGroup.visible = false;
      this.previewTetherGroup.visible = false;
      this.lastPreviewKey = '';
      return;
    }

    const w = gridToWorld(pos.x, pos.y);
    const y = this.getTileTopY(grid, pos.x, pos.y) + 0.04;
    const colorHex = valid ? (willAutoBridge ? '#6AA4B0' : '#6DA35D') : '#C24B4A';

    this.ghostGroup.visible = true;
    this.ghostGroup.position.set(w.x, y, w.z);
    const outlineMat = this.ghostOutline.material as THREE.LineBasicMaterial;
    const fillMat = this.ghostFill.material as THREE.MeshBasicMaterial;
    outlineMat.color.set(colorHex);
    fillMat.color.set(colorHex);
    fillMat.opacity = (valid ? 0.68 : 0.72) + Math.sin(time * 5.0) * 0.1;
    this.ghostFill.rotation.z = Math.sin(time * 0.9) * 0.05;

    const lmKey = previewLinks?.wouldLightLandmarks?.join(',') ?? '';
    const key = `${pos.x},${pos.y}|${cardTileId}|${valid ? 1 : 0}|${willAutoBridge ? 1 : 0}|${tetherRange.toFixed(2)}|${lmKey}`;
    if (key !== this.lastPreviewKey) {
      this.lastPreviewKey = key;
      this.previewPulseMats = [];
      this.clearGroup(this.radiusRingGroup);
      this.clearGroup(this.previewTetherGroup);

      // Radius ring for Lantern Post or Squirrel Belfry — soft watercolor wash + dashed compass ring
      if (cardTileId === 'lantern_post' || cardTileId === 'squirrel_belfry') {
        const radius = cardTileId === 'lantern_post' ? LANTERN_LIGHT_RADIUS : BELFRY_RANGE;
        const fillDiscMat = new THREE.MeshBasicMaterial({
          map: this.washDiscTex,
          color: new THREE.Color(valid ? '#FFB85C' : '#C24B4A'),
          transparent: true,
          opacity: valid ? 0.28 : 0.22,
          side: THREE.DoubleSide,
          depthWrite: false,
        });
        fillDiscMat.userData.sharedTexture = true;
        const fillDisc = new THREE.Mesh(
          new THREE.PlaneGeometry(radius * 2.04, radius * 2.04),
          fillDiscMat
        );
        fillDisc.rotation.x = -Math.PI * 0.5;
        fillDisc.position.y = -0.02;
        fillDisc.userData.sharedTexture = true;
        fillDisc.raycast = () => {};
        this.radiusRingGroup.add(fillDisc);

        const segs = 56;
        for (const offset of [0, 0.04]) {
          const pts: THREE.Vector3[] = [];
          for (let i = 0; i <= segs; i++) {
            const a = (i / segs) * Math.PI * 2;
            pts.push(new THREE.Vector3(Math.cos(a) * (radius + offset), 0, Math.sin(a) * (radius + offset)));
          }
          const geo = new THREE.BufferGeometry().setFromPoints(pts);
          const line = new THREE.Line(
            geo,
            new THREE.LineDashedMaterial({
              color: new THREE.Color(valid ? '#F2C14E' : PALETTE.invalidRed),
              dashSize: 0.28,
              gapSize: 0.13,
              transparent: true,
              opacity: offset === 0 ? 0.98 : 0.72,
            })
          );
          line.computeLineDistances();
          line.raycast = () => {};
          this.radiusRingGroup.add(line);
        }
      }

      // Preview catenary tether arcs & Landmark link lines for valid Lantern Post placement
      if (valid && cardTileId === 'lantern_post') {
        const fromW = this.getAnchorWorld(grid, pos);
        const neighborList = previewLinks?.neighborPositions;
        const targets: GridPos[] = [];

        if (neighborList && neighborList.length > 0) {
          targets.push(...neighborList);
        } else {
          for (let gy = 0; gy < GRID_SIZE; gy++) {
            for (let gx = 0; gx < GRID_SIZE; gx++) {
              const tile = grid[gy][gx];
              if (tile.gridPos.x === pos.x && tile.gridPos.y === pos.y) continue;
              const isAnchor =
                tile.tileId === 'hearth' ||
                (tile.tileId === 'lantern_post' && !tile.isSnuffed && tile.isConnectedToHearth);
              if (!isAnchor) continue;
              if (gridDist(pos, tile.gridPos) <= tetherRange + 0.01) {
                targets.push(tile.gridPos);
              }
            }
          }
        }

        for (const tPos of targets) {
          const toW = this.getAnchorWorld(grid, tPos);
          const mid = fromW.clone().lerp(toW, 0.5);
          mid.y -= Math.min(0.38, 0.12 + fromW.distanceTo(toW) * 0.09);
          const curve = new THREE.QuadraticBezierCurve3(fromW, mid, toW);
          const tubeGeo = new THREE.TubeGeometry(curve, 16, 0.024, 5, false);
          const arcMesh = new THREE.Mesh(
            tubeGeo,
            new THREE.MeshBasicMaterial({
              color: new THREE.Color('#86D96B'),
              transparent: true,
              opacity: 0.92,
              depthWrite: false,
            })
          );
          arcMesh.raycast = () => {};
          this.previewTetherGroup.add(arcMesh);
        }

        // Pulsing golden link lines straight to any dormant Landmark it will light
        if (previewLinks?.wouldLightLandmarks?.length && landmarks?.length) {
          const lmNames = new Set(previewLinks.wouldLightLandmarks);
          for (const lm of landmarks) {
            if (lm.isLit || !lmNames.has(lm.name)) continue;
            const toW = this.getAnchorWorld(grid, lm.gridPos);
            const mid = fromW.clone().lerp(toW, 0.5);
            mid.y += 0.55;
            const curve = new THREE.QuadraticBezierCurve3(fromW, mid, toW);
            const geo = new THREE.BufferGeometry().setFromPoints(curve.getPoints(20));
            const pulseMat = new THREE.LineBasicMaterial({
              color: new THREE.Color('#F2C14E'),
              transparent: true,
              opacity: 0.95,
            });
            const line = new THREE.Line(geo, pulseMat);
            line.raycast = () => {};
            this.previewTetherGroup.add(line);
            this.previewPulseMats.push(pulseMat);
          }
        }
      }
    }

    for (const pm of this.previewPulseMats) {
      pm.opacity = 0.6 + 0.4 * Math.sin(time * 7.5);
    }

    this.radiusRingGroup.visible = this.radiusRingGroup.children.length > 0;
    this.radiusRingGroup.position.set(w.x, y + 0.06, w.z);
    this.radiusRingGroup.rotation.y = time * 0.22;

    this.previewTetherGroup.visible = this.previewTetherGroup.children.length > 0;
  }

  private clampPointToRange(
    from: { x: number; y: number },
    to: { x: number; y: number },
    maxRange: number
  ): { x: number; y: number } {
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const dist = Math.hypot(dx, dy);
    if (dist <= maxRange || dist < 0.001) {
      return { x: to.x, y: to.y };
    }
    const scale = maxRange / dist;
    return { x: from.x + dx * scale, y: from.y + dy * scale };
  }

  private findNearestSnuffedLantern(
    from: { x: number; y: number },
    grid: TileNode[][]
  ): GridPos | null {
    let best: GridPos | null = null;
    let bestDist = Infinity;
    for (let y = 0; y < grid.length; y++) {
      const row = grid[y];
      for (let x = 0; x < row.length; x++) {
        const tile = row[x];
        if (tile.tileId === 'lantern_post' && tile.isSnuffed) {
          const d = Math.hypot(x - from.x, y - from.y);
          if (d < bestDist) {
            bestDist = d;
            best = { x, y };
          }
        }
      }
    }
    return best;
  }

  private addGroundRangeRing(
    parent: THREE.Group,
    cx: number,
    cy: number,
    cz: number,
    radius: number,
    colorHex: string,
    opacity: number
  ): void {
    const pts: THREE.Vector3[] = [];
    const segs = 56;
    for (let i = 0; i <= segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      pts.push(new THREE.Vector3(cx + Math.cos(a) * radius, cy, cz + Math.sin(a) * radius));
    }
    const lineGeo = new THREE.BufferGeometry().setFromPoints(pts);
    const lineMat = new THREE.LineDashedMaterial({
      color: new THREE.Color(colorHex),
      dashSize: 0.24,
      gapSize: 0.14,
      transparent: true,
      opacity,
      depthWrite: false,
    });
    const dashedRing = new THREE.Line(lineGeo, lineMat);
    dashedRing.computeLineDistances();
    dashedRing.userData.isRangeRing = true;
    dashedRing.raycast = () => {};
    parent.add(dashedRing);

    const halo = new THREE.Mesh(
      new THREE.RingGeometry(Math.max(0.05, radius - 0.055), radius + 0.055, 56),
      new THREE.MeshBasicMaterial({
        color: new THREE.Color(colorHex),
        transparent: true,
        opacity: opacity * 0.28,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    halo.rotation.x = -Math.PI * 0.5;
    halo.position.set(cx, cy - 0.005, cz);
    halo.userData.isRangeRing = true;
    halo.raycast = () => {};
    parent.add(halo);
  }

  public updateAbilityArc(
    phase: string,
    squad: SquadState | null,
    hoveredTile: GridPos | null,
    grid: TileNode[][],
    time: number,
    isArmed = true
  ): void {
    if (phase !== 'NIGHT_PHASE' || !squad || squad.isKnockedOut || !isArmed) {
      if (this.abilityArcGroup.visible) {
        this.abilityArcGroup.visible = false;
        this.clearGroup(this.abilityArcGroup);
        this.lastAbilityKey = '';
      }
      return;
    }

    const hoverKey =
      hoveredTile && isInBounds(hoveredTile.x, hoveredTile.y)
        ? `${hoveredTile.x},${hoveredTile.y}`
        : 'none';
    const sqX = Math.round(squad.pos.x * 2) / 2;
    const sqY = Math.round(squad.pos.y * 2) / 2;
    const nearestSnuffed =
      squad.species === 'hare' ? this.findNearestSnuffedLantern(squad.pos, grid) : null;
    const snuffedKey = nearestSnuffed ? `${nearestSnuffed.x},${nearestSnuffed.y}` : 'none';
    const key = `${squad.id}|${squad.species}|${sqX},${sqY}|${hoverKey}|${snuffedKey}`;

    if (key !== this.lastAbilityKey) {
      this.lastAbilityKey = key;
      this.clearGroup(this.abilityArcGroup);

      const sqW = gridToWorld(squad.pos.x, squad.pos.y);
      const sqYTop = this.getTileTopY(grid, Math.round(squad.pos.x), Math.round(squad.pos.y));
      const hasHover = Boolean(hoveredTile && isInBounds(hoveredTile.x, hoveredTile.y));

      if (squad.species === 'badger') {
        // Golden shield aura ring centered on squad + subtle outer brace ring
        this.addGroundRangeRing(this.abilityArcGroup, sqW.x, sqYTop + 0.08, sqW.z, 1.25, '#F2C14E', 0.65);

        const ring = new THREE.Mesh(
          new THREE.RingGeometry(0.55, 0.74, 32),
          new THREE.MeshBasicMaterial({
            color: new THREE.Color('#F2C14E'),
            transparent: true,
            opacity: 0.85,
            side: THREE.DoubleSide,
            depthWrite: false,
          })
        );
        ring.rotation.x = -Math.PI * 0.5;
        ring.position.set(sqW.x, sqYTop + 0.085, sqW.z);
        ring.userData.isReticlePulse = true;
        ring.raycast = () => {};
        this.abilityArcGroup.add(ring);
      } else if (squad.species === 'squirrel') {
        // Clear glowing range ring around squirrel
        this.addGroundRangeRing(
          this.abilityArcGroup,
          sqW.x,
          sqYTop + 0.075,
          sqW.z,
          ACORN_VOLLEY_RANGE,
          '#F2C14E',
          0.78
        );

        if (hasHover && hoveredTile) {
          const clamped = this.clampPointToRange(squad.pos, hoveredTile, ACORN_VOLLEY_RANGE);
          const tgtW = gridToWorld(clamped.x, clamped.y);
          const tgtYTop = this.getTileTopY(
            grid,
            Math.max(0, Math.min(GRID_SIZE - 1, Math.round(clamped.x))),
            Math.max(0, Math.min(GRID_SIZE - 1, Math.round(clamped.y)))
          );

          // Dotted amber parabolic arc from squad to clamped landing spot
          const from = new THREE.Vector3(sqW.x, sqYTop + 0.48, sqW.z);
          const to = new THREE.Vector3(tgtW.x, tgtYTop + 0.14, tgtW.z);
          const mid = from.clone().lerp(to, 0.5);
          mid.y += Math.max(0.95, from.distanceTo(to) * 0.36);
          const curve = new THREE.QuadraticBezierCurve3(from, mid, to);
          const line = new THREE.Line(
            new THREE.BufferGeometry().setFromPoints(curve.getPoints(28)),
            new THREE.LineDashedMaterial({
              color: new THREE.Color('#F2C14E'),
              dashSize: 0.16,
              gapSize: 0.11,
              transparent: true,
              opacity: 0.95,
              depthWrite: false,
            })
          );
          line.computeLineDistances();
          line.raycast = () => {};
          this.abilityArcGroup.add(line);

          // Bold AoE landing reticle (outer ring + inner ring + soft wash fill)
          const wash = new THREE.Mesh(
            new THREE.CircleGeometry(0.86, 32),
            new THREE.MeshBasicMaterial({
              color: new THREE.Color('#FFB85C'),
              transparent: true,
              opacity: 0.22,
              side: THREE.DoubleSide,
              depthWrite: false,
            })
          );
          wash.rotation.x = -Math.PI * 0.5;
          wash.position.set(tgtW.x, tgtYTop + 0.078, tgtW.z);
          wash.raycast = () => {};
          this.abilityArcGroup.add(wash);

          const ring = new THREE.Mesh(
            new THREE.RingGeometry(0.76, 0.94, 36),
            new THREE.MeshBasicMaterial({
              color: new THREE.Color('#F2C14E'),
              transparent: true,
              opacity: 0.9,
              side: THREE.DoubleSide,
              depthWrite: false,
            })
          );
          ring.rotation.x = -Math.PI * 0.5;
          ring.position.set(tgtW.x, tgtYTop + 0.085, tgtW.z);
          ring.userData.isReticlePulse = true;
          ring.raycast = () => {};
          this.abilityArcGroup.add(ring);

          const inner = new THREE.Mesh(
            new THREE.RingGeometry(0.24, 0.34, 24),
            new THREE.MeshBasicMaterial({
              color: new THREE.Color('#FFF1C9'),
              transparent: true,
              opacity: 0.85,
              side: THREE.DoubleSide,
              depthWrite: false,
            })
          );
          inner.rotation.x = -Math.PI * 0.5;
          inner.position.set(tgtW.x, tgtYTop + 0.09, tgtW.z);
          inner.raycast = () => {};
          this.abilityArcGroup.add(inner);
        }
      } else if (squad.species === 'hare') {
        const hareRange = 4.5;
        this.addGroundRangeRing(this.abilityArcGroup, sqW.x, sqYTop + 0.075, sqW.z, hareRange, '#FFB85C', 0.72);

        // Dashed golden line to nearest snuffed lantern when one exists
        if (nearestSnuffed) {
          const lnW = gridToWorld(nearestSnuffed.x, nearestSnuffed.y);
          const lnY = this.getTileTopY(grid, nearestSnuffed.x, nearestSnuffed.y);
          const lFrom = new THREE.Vector3(sqW.x, sqYTop + 0.32, sqW.z);
          const lTo = new THREE.Vector3(lnW.x, lnY + 0.42, lnW.z);
          const lMid = lFrom.clone().lerp(lTo, 0.5);
          lMid.y += 0.42;
          const lCurve = new THREE.QuadraticBezierCurve3(lFrom, lMid, lTo);
          const snuffedLine = new THREE.Line(
            new THREE.BufferGeometry().setFromPoints(lCurve.getPoints(24)),
            new THREE.LineDashedMaterial({
              color: new THREE.Color('#FFE8B0'),
              dashSize: 0.18,
              gapSize: 0.14,
              transparent: true,
              opacity: 0.85,
              depthWrite: false,
            })
          );
          snuffedLine.computeLineDistances();
          snuffedLine.raycast = () => {};
          this.abilityArcGroup.add(snuffedLine);
        }

        if (hasHover && hoveredTile) {
          const clamped = this.clampPointToRange(squad.pos, hoveredTile, hareRange);
          const tgtW = gridToWorld(clamped.x, clamped.y);
          const tgtYTop = this.getTileTopY(
            grid,
            Math.max(0, Math.min(GRID_SIZE - 1, Math.round(clamped.x))),
            Math.max(0, Math.min(GRID_SIZE - 1, Math.round(clamped.y)))
          );

          // Glowing golden sprint path line + burst ring reticle
          const from = new THREE.Vector3(sqW.x, sqYTop + 0.24, sqW.z);
          const to = new THREE.Vector3(tgtW.x, tgtYTop + 0.2, tgtW.z);
          const mid = from.clone().lerp(to, 0.5);
          mid.y += 0.22;
          const curve = new THREE.QuadraticBezierCurve3(from, mid, to);
          const line = new THREE.Mesh(
            new THREE.TubeGeometry(curve, 18, 0.036, 5, false),
            new THREE.MeshBasicMaterial({
              color: new THREE.Color('#FFB85C'),
              transparent: true,
              opacity: 0.9,
              depthWrite: false,
            })
          );
          line.raycast = () => {};
          this.abilityArcGroup.add(line);

          const wash = new THREE.Mesh(
            new THREE.CircleGeometry(0.62, 28),
            new THREE.MeshBasicMaterial({
              color: new THREE.Color('#FFE8B0'),
              transparent: true,
              opacity: 0.2,
              side: THREE.DoubleSide,
              depthWrite: false,
            })
          );
          wash.rotation.x = -Math.PI * 0.5;
          wash.position.set(tgtW.x, tgtYTop + 0.078, tgtW.z);
          wash.raycast = () => {};
          this.abilityArcGroup.add(wash);

          const ring = new THREE.Mesh(
            new THREE.RingGeometry(0.48, 0.66, 30),
            new THREE.MeshBasicMaterial({
              color: new THREE.Color('#FFF1C9'),
              transparent: true,
              opacity: 0.9,
              side: THREE.DoubleSide,
              depthWrite: false,
            })
          );
          ring.rotation.x = -Math.PI * 0.5;
          ring.position.set(tgtW.x, tgtYTop + 0.085, tgtW.z);
          ring.userData.isReticlePulse = true;
          ring.raycast = () => {};
          this.abilityArcGroup.add(ring);
        }
      } else if (squad.species === 'otter') {
        const otterRange = 2.0;
        this.addGroundRangeRing(this.abilityArcGroup, sqW.x, sqYTop + 0.075, sqW.z, otterRange, '#6CA6B0', 0.8);

        if (hasHover && hoveredTile) {
          const clamped = this.clampPointToRange(squad.pos, hoveredTile, otterRange);
          const tgtW = gridToWorld(clamped.x, clamped.y);
          const tgtYTop = this.getTileTopY(
            grid,
            Math.max(0, Math.min(GRID_SIZE - 1, Math.round(clamped.x))),
            Math.max(0, Math.min(GRID_SIZE - 1, Math.round(clamped.y)))
          );

          const dashLine = new THREE.Line(
            new THREE.BufferGeometry().setFromPoints([
              new THREE.Vector3(sqW.x, sqYTop + 0.16, sqW.z),
              new THREE.Vector3(tgtW.x, tgtYTop + 0.16, tgtW.z),
            ]),
            new THREE.LineDashedMaterial({
              color: new THREE.Color('#6CA6B0'),
              dashSize: 0.15,
              gapSize: 0.1,
              transparent: true,
              opacity: 0.9,
              depthWrite: false,
            })
          );
          dashLine.computeLineDistances();
          dashLine.raycast = () => {};
          this.abilityArcGroup.add(dashLine);

          const wash = new THREE.Mesh(
            new THREE.CircleGeometry(0.72, 28),
            new THREE.MeshBasicMaterial({
              color: new THREE.Color('#6CA6B0'),
              transparent: true,
              opacity: 0.22,
              side: THREE.DoubleSide,
              depthWrite: false,
            })
          );
          wash.rotation.x = -Math.PI * 0.5;
          wash.position.set(tgtW.x, tgtYTop + 0.078, tgtW.z);
          wash.raycast = () => {};
          this.abilityArcGroup.add(wash);

          // Crisp cyan-gold lunge ring
          const ring = new THREE.Mesh(
            new THREE.RingGeometry(0.56, 0.74, 30),
            new THREE.MeshBasicMaterial({
              color: new THREE.Color('#6CA6B0'),
              transparent: true,
              opacity: 0.92,
              side: THREE.DoubleSide,
              depthWrite: false,
            })
          );
          ring.rotation.x = -Math.PI * 0.5;
          ring.position.set(tgtW.x, tgtYTop + 0.088, tgtW.z);
          ring.userData.isReticlePulse = true;
          ring.raycast = () => {};
          this.abilityArcGroup.add(ring);

          const inner = new THREE.Mesh(
            new THREE.RingGeometry(0.28, 0.36, 24),
            new THREE.MeshBasicMaterial({
              color: new THREE.Color('#F2C14E'),
              transparent: true,
              opacity: 0.84,
              side: THREE.DoubleSide,
              depthWrite: false,
            })
          );
          inner.rotation.x = -Math.PI * 0.5;
          inner.position.set(tgtW.x, tgtYTop + 0.095, tgtW.z);
          inner.raycast = () => {};
          this.abilityArcGroup.add(inner);
        }
      }
    }

    this.abilityArcGroup.visible = this.abilityArcGroup.children.length > 0;
    const pulse = 0.93 + Math.sin(time * 6.5) * 0.07;
    for (const child of this.abilityArcGroup.children) {
      if (child.userData.isReticlePulse) {
        child.scale.setScalar(pulse);
      } else if (child.userData.isRangeRing && child instanceof THREE.Line) {
        const mat = child.material as THREE.LineDashedMaterial;
        mat.opacity = 0.62 + Math.sin(time * 4.0) * 0.14;
      }
    }
  }

  public updatePostRing(
    selectedSquad: SquadState | null,
    grid: TileNode[][],
    visible: boolean,
    time: number,
    radius = PATROL_LEASH_RADIUS
  ): void {
    if (
      !visible ||
      !selectedSquad ||
      selectedSquad.isKnockedOut ||
      !isInBounds(selectedSquad.anchorTile.x, selectedSquad.anchorTile.y)
    ) {
      if (this.postRingGroup.visible) {
        this.postRingGroup.visible = false;
        this.clearGroup(this.postRingGroup);
        this.lastPostRingKey = '';
      }
      return;
    }

    const ax = selectedSquad.anchorTile.x;
    const ay = selectedSquad.anchorTile.y;
    const key = `${selectedSquad.id}|${ax},${ay}|${radius.toFixed(2)}`;

    if (key !== this.lastPostRingKey) {
      this.lastPostRingKey = key;
      this.clearGroup(this.postRingGroup);

      const w = gridToWorld(ax, ay);
      const yTop = this.getTileTopY(grid, ax, ay);

      // Subtle cozy dashed guard-zone ring at patrol leash radius
      const pts: THREE.Vector3[] = [];
      const segs = 48;
      for (let i = 0; i <= segs; i++) {
        const a = (i / segs) * Math.PI * 2;
        pts.push(new THREE.Vector3(w.x + Math.cos(a) * radius, yTop + 0.06, w.z + Math.sin(a) * radius));
      }
      const dashRing = new THREE.Line(
        new THREE.BufferGeometry().setFromPoints(pts),
        new THREE.LineDashedMaterial({
          color: new THREE.Color('#84B3A4'),
          dashSize: 0.22,
          gapSize: 0.16,
          transparent: true,
          opacity: 0.62,
          depthWrite: false,
        })
      );
      dashRing.computeLineDistances();
      dashRing.userData.isPostDash = true;
      dashRing.raycast = () => {};
      this.postRingGroup.add(dashRing);

      // Soft-glowing perimeter wash ring
      const halo = new THREE.Mesh(
        new THREE.RingGeometry(Math.max(0.05, radius - 0.07), radius + 0.07, 48),
        new THREE.MeshBasicMaterial({
          color: new THREE.Color('#A8D1C4'),
          transparent: true,
          opacity: 0.2,
          side: THREE.DoubleSide,
          depthWrite: false,
        })
      );
      halo.rotation.x = -Math.PI * 0.5;
      halo.position.set(w.x, yTop + 0.055, w.z);
      halo.userData.isPostHalo = true;
      halo.raycast = () => {};
      this.postRingGroup.add(halo);

      // Small anchor tile ground ring
      const anchorRing = new THREE.Mesh(
        new THREE.RingGeometry(0.18, 0.25, 20),
        new THREE.MeshBasicMaterial({
          color: new THREE.Color('#CBE5DC'),
          transparent: true,
          opacity: 0.72,
          side: THREE.DoubleSide,
          depthWrite: false,
        })
      );
      anchorRing.rotation.x = -Math.PI * 0.5;
      anchorRing.position.set(w.x, yTop + 0.062, w.z);
      anchorRing.raycast = () => {};
      this.postRingGroup.add(anchorRing);

      // Tiny floating diamond beacon directly over the anchor tile
      const beacon = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.095, 0),
        new THREE.MeshBasicMaterial({
          color: new THREE.Color('#DDF0E9'),
          transparent: true,
          opacity: 0.88,
          depthWrite: false,
        })
      );
      beacon.scale.set(0.85, 1.3, 0.85);
      beacon.position.set(w.x, yTop + 0.19, w.z);
      beacon.userData.isPostBeacon = true;
      beacon.userData.baseY = yTop + 0.19;
      beacon.raycast = () => {};
      this.postRingGroup.add(beacon);
    }

    this.postRingGroup.visible = this.postRingGroup.children.length > 0;
    for (const child of this.postRingGroup.children) {
      if (child.userData.isPostBeacon) {
        const baseY = (child.userData.baseY as number) ?? child.position.y;
        child.position.y = baseY + Math.sin(time * 3.0) * 0.04;
        child.rotation.y = time * 1.1;
      } else if (child.userData.isPostDash && child instanceof THREE.Line) {
        (child.material as THREE.LineDashedMaterial).opacity = 0.5 + Math.sin(time * 2.6) * 0.14;
      } else if (child.userData.isPostHalo && child instanceof THREE.Mesh) {
        (child.material as THREE.MeshBasicMaterial).opacity = 0.14 + Math.sin(time * 2.6) * 0.06;
      }
    }
  }

  public updateMoveHover(
    pos: GridPos | null,
    visible: boolean,
    grid: TileNode[][],
    time: number,
    isArmed = false
  ): void {
    if (!visible || !pos || !isInBounds(pos.x, pos.y)) {
      this.moveHoverRing.visible = false;
      return;
    }
    const mat = this.moveHoverRing.material as THREE.MeshBasicMaterial;
    if (isArmed) {
      mat.color.set('#F2B44D');
      mat.opacity = 0.9;
    } else {
      mat.color.set('#84B3A4');
      mat.opacity = 0.78;
    }
    const w = gridToWorld(pos.x, pos.y);
    const y = this.getTileTopY(grid, pos.x, pos.y) + 0.05;
    this.moveHoverRing.visible = true;
    this.moveHoverRing.position.set(w.x, y, w.z);
    const pulse = (isArmed ? 0.98 : 0.94) + Math.sin(time * (isArmed ? 7.0 : 5.0)) * 0.06;
    this.moveHoverRing.scale.setScalar(pulse);
  }

  // ---------------------------------------------------------------------------
  // 4. Acorn Projectiles & Pooled Dashed Trail Beads
  // ---------------------------------------------------------------------------

  private acquireProjectilePoolEntry(index: number): ProjectilePoolEntry {
    while (this.projectilePool.length <= index) {
      const root = new THREE.Group();
      const acorn = new THREE.Group();
      const body = new THREE.Mesh(this.acornBodyGeo, this.acornBodyMat);
      const cap = new THREE.Mesh(this.acornCapGeo, this.acornCapMat);
      cap.position.y = 0.042;
      body.userData.sharedGeometry = true;
      body.userData.sharedMaterial = true;
      cap.userData.sharedGeometry = true;
      cap.userData.sharedMaterial = true;
      body.raycast = () => {};
      cap.raycast = () => {};
      acorn.add(body, cap);
      root.add(acorn);

      const beads: THREE.Mesh[] = [];
      for (let b = 0; b < ACORN_TRAIL_BEADS; b++) {
        const bead = new THREE.Mesh(this.trailBeadGeo, this.trailBeadMats[b]);
        bead.userData.sharedGeometry = true;
        bead.userData.sharedMaterial = true;
        bead.raycast = () => {};
        root.add(bead);
        beads.push(bead);
      }

      root.visible = false;
      this.projectileLayer.add(root);
      this.projectilePool.push({ root, acorn, beads });
    }
    return this.projectilePool[index];
  }

  public updateProjectiles(projectiles: Projectile[], grid: TileNode[][], _time: number): void {
    let usedCount = 0;

    for (const p of projectiles) {
      // Hide staggered volley acorns before launch so they don't hover behind the squirrel
      if (p.progress < 0) continue;

      const entry = this.acquireProjectilePoolEntry(usedCount++);
      entry.root.visible = true;

      const fromW = gridToWorld(p.from.x, p.from.y);
      const toW = gridToWorld(p.to.x, p.to.y);
      const startY = this.getTileTopY(grid, Math.round(p.from.x), Math.round(p.from.y)) + 0.58;
      const endY = this.getTileTopY(grid, Math.round(p.to.x), Math.round(p.to.y)) + 0.22;

      const t = Math.max(0, Math.min(1, p.progress));
      const px = fromW.x + (toW.x - fromW.x) * t;
      const pz = fromW.z + (toW.z - fromW.z) * t;
      const py = startY + (endY - startY) * t + Math.sin(t * Math.PI) * p.arcHeight;

      entry.acorn.position.set(px, py, pz);
      entry.acorn.rotation.x = t * Math.PI * 3.5;
      entry.acorn.scale.setScalar(p.kind === 'volley_acorn' ? 1.15 : 0.95);

      // 6 fading cream dotted beads along the arc
      for (let b = 0; b < ACORN_TRAIL_BEADS; b++) {
        const bead = entry.beads[b];
        const bt = t - (b + 1) * 0.055;
        if (bt <= 0.01) {
          bead.visible = false;
          continue;
        }
        bead.visible = true;
        const bx = fromW.x + (toW.x - fromW.x) * bt;
        const bz = fromW.z + (toW.z - fromW.z) * bt;
        const by = startY + (endY - startY) * bt + Math.sin(bt * Math.PI) * p.arcHeight;
        bead.position.set(bx, by, bz);
        bead.scale.setScalar(Math.max(0.25, 1.05 - b * 0.14));
      }
    }

    for (let i = usedCount; i < this.projectilePool.length; i++) {
      this.projectilePool[i].root.visible = false;
    }
  }

  // ---------------------------------------------------------------------------
  // 5. Continuous Smoke, Fireflies & Burst Updates
  // ---------------------------------------------------------------------------

  public update(
    realDt: number,
    _simDt: number,
    time: number,
    nightFactor: number,
    hearthSmokeAnchor: THREE.Vector3 | null,
    lights: LightSource[],
    cottageSmokeAnchors?: THREE.Vector3[]
  ): void {
    // 1. Hearth chimney smoke puffs (soft cotton watercolor dabs)
    if (hearthSmokeAnchor) {
      this.smokeSpawnAccum += realDt;
      if (this.smokeSpawnAccum >= 0.42 && this.smokePuffs.length < MAX_SMOKE) {
        this.smokeSpawnAccum = 0;
        const mat = new THREE.SpriteMaterial({
          map: this.smokeDabTex,
          color: new THREE.Color(nightFactor > 0.5 ? '#C4BCD0' : '#F8F2E7'),
          transparent: true,
          opacity: 0.48,
          depthWrite: false,
        });
        mat.userData.sharedTexture = true;
        const puff = new THREE.Sprite(mat);
        puff.position.copy(hearthSmokeAnchor);
        puff.scale.setScalar(0.24);
        puff.userData.sharedTexture = true;
        puff.raycast = () => {};
        this.ambientLayer.add(puff);
        this.smokePuffs.push({
          sprite: puff,
          age: 0,
          life: 2.6 + Math.random() * 0.7,
          driftX: 0.14 + Math.random() * 0.12,
          driftZ: -0.06 + (Math.random() - 0.5) * 0.12,
        });
      }
    }

    // 1a. Secondary cottage chimney smoke puffs
    if (cottageSmokeAnchors && cottageSmokeAnchors.length > 0) {
      this.cottageSmokeAccum += realDt;
      if (this.cottageSmokeAccum >= 0.95 && this.smokePuffs.length < MAX_SMOKE) {
        this.cottageSmokeAccum = 0;
        const anchor = cottageSmokeAnchors[Math.floor(Math.random() * cottageSmokeAnchors.length)];
        const mat = new THREE.SpriteMaterial({
          map: this.smokeDabTex,
          color: new THREE.Color(nightFactor > 0.5 ? '#B6AEC4' : '#F5EDE0'),
          transparent: true,
          opacity: 0.34,
          depthWrite: false,
        });
        mat.userData.sharedTexture = true;
        const puff = new THREE.Sprite(mat);
        puff.position.copy(anchor);
        puff.scale.setScalar(0.18);
        puff.userData.sharedTexture = true;
        puff.raycast = () => {};
        this.ambientLayer.add(puff);
        this.smokePuffs.push({
          sprite: puff,
          age: 0,
          life: 2.2 + Math.random() * 0.6,
          driftX: 0.11 + Math.random() * 0.08,
          driftZ: -0.04 + (Math.random() - 0.5) * 0.08,
        });
      }
    }

    for (let i = this.smokePuffs.length - 1; i >= 0; i--) {
      const s = this.smokePuffs[i];
      s.age += realDt;
      if (s.age >= s.life) {
        this.ambientLayer.remove(s.sprite);
        (s.sprite.material as THREE.Material).dispose();
        this.smokePuffs.splice(i, 1);
        continue;
      }
      const p = s.age / s.life;
      s.sprite.position.y += realDt * 0.46;
      s.sprite.position.x += realDt * s.driftX;
      s.sprite.position.z += realDt * s.driftZ;
      s.sprite.scale.setScalar(0.22 + p * 0.46);
      (s.sprite.material as THREE.SpriteMaterial).opacity = 0.46 * (1 - p);
    }

    // 1b. Gentle rising golden Hearth embers (more vivid at night)
    if (hearthSmokeAnchor) {
      this.emberSpawnAccum += realDt;
      const spawnInterval = 0.28 - nightFactor * 0.1;
      if (this.emberSpawnAccum >= spawnInterval && this.embers.length < MAX_EMBERS) {
        this.emberSpawnAccum = 0;
        const ember = new THREE.Mesh(this.emberGeo, this.emberMat);
        ember.position.set(
          hearthSmokeAnchor.x + (Math.random() - 0.5) * 0.14,
          hearthSmokeAnchor.y - 0.04,
          hearthSmokeAnchor.z + (Math.random() - 0.5) * 0.14
        );
        ember.userData.sharedGeometry = true;
        ember.userData.sharedMaterial = true;
        ember.raycast = () => {};
        this.ambientLayer.add(ember);
        this.embers.push({
          mesh: ember,
          age: 0,
          life: 1.8 + Math.random() * 1.1,
          driftX: 0.08 + (Math.random() - 0.35) * 0.16,
          driftZ: -0.04 + (Math.random() - 0.5) * 0.14,
          phase: Math.random() * Math.PI * 2,
        });
      }
    }
    this.emberMat.opacity = 0.42 + nightFactor * 0.52;
    for (let i = this.embers.length - 1; i >= 0; i--) {
      const e = this.embers[i];
      e.age += realDt;
      if (e.age >= e.life) {
        this.ambientLayer.remove(e.mesh);
        this.embers.splice(i, 1);
        continue;
      }
      const p = e.age / e.life;
      e.mesh.position.y += realDt * (0.58 + Math.sin(time * 3 + e.phase) * 0.08);
      e.mesh.position.x += realDt * (e.driftX + Math.sin(time * 4.5 + e.phase) * 0.12);
      e.mesh.position.z += realDt * e.driftZ;
      const sc = (1 - p) * (0.75 + nightFactor * 0.45);
      e.mesh.scale.setScalar(Math.max(0.05, sc));
    }

    // 2. Drifting fireflies inside active lights at night
    this.fireflyMat.opacity = Math.max(0, (nightFactor - 0.15) * 0.92);
    const showFlies = nightFactor > 0.18 && lights.length > 0;
    for (let i = 0; i < this.fireflies.length; i++) {
      const f = this.fireflies[i];
      if (!showFlies) {
        f.mesh.visible = false;
        continue;
      }
      const src = lights[f.sourceIdx % lights.length];
      if (src.radius <= 0.2 || src.intensity <= 0.1) {
        f.mesh.visible = false;
        continue;
      }
      f.mesh.visible = true;
      const ang = time * f.speed + f.phase;
      f.mesh.position.set(
        src.x + Math.cos(ang) * f.orbitR,
        f.baseY + Math.sin(time * 1.9 + f.phase) * 0.18,
        src.z + Math.sin(ang * 0.85) * f.orbitR
      );
      const blink = 0.6 + Math.sin(time * 5.2 + f.phase * 2) * 0.4;
      f.mesh.scale.setScalar(blink);
    }

    // 2b. Daytime floating pollen motes (fade gently into Night fireflies)
    const pollenAlpha = Math.max(0, 1 - nightFactor * 2.0) * 0.56;
    this.pollenMat.opacity = pollenAlpha;
    const showPollen = pollenAlpha > 0.02;
    for (let i = 0; i < this.pollenMotes.length; i++) {
      const m = this.pollenMotes[i];
      m.mesh.visible = showPollen;
      if (!showPollen) continue;
      const t = time * m.speed + m.phase;
      m.mesh.position.set(
        m.baseX + Math.sin(t) * m.driftR,
        m.baseY + Math.sin(t * 0.8 + m.phase) * 0.22,
        m.baseZ + Math.cos(t * 0.75) * m.driftR
      );
      m.mesh.scale.setScalar(0.75 + Math.sin(t * 2.4) * 0.25);
    }

    // 2c. Dawn Berry Orbs arcing into the Central Hearth
    for (let i = this.berryOrbs.length - 1; i >= 0; i--) {
      const orb = this.berryOrbs[i];
      if (orb.delay > 0) {
        orb.delay -= realDt;
        orb.mesh.visible = false;
        continue;
      }
      orb.mesh.visible = true;
      orb.age += realDt;
      if (orb.age >= orb.life) {
        this.particleLayer.remove(orb.mesh);
        this.spawnHitSparks({ x: orb.to.x, y: orb.to.y, z: orb.to.z }, '#F2C14E', 4);
        this.berryOrbs.splice(i, 1);
        continue;
      }
      const t = orb.age / orb.life;
      const ease = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
      orb.mesh.position.lerpVectors(orb.from, orb.to, ease);
      orb.mesh.position.y += Math.sin(ease * Math.PI) * orb.arcH;
      orb.mesh.scale.setScalar(0.95 + Math.sin(t * Math.PI) * 0.4);
    }

    // 2d. Fluttering Dusk Birds scattering upward when the bell rings
    for (let i = this.duskBirds.length - 1; i >= 0; i--) {
      const bird = this.duskBirds[i];
      bird.age += realDt;
      if (bird.age >= bird.life) {
        this.ambientLayer.remove(bird.group);
        disposeObject3D(bird.group);
        this.duskBirds.splice(i, 1);
        continue;
      }
      bird.group.position.addScaledVector(bird.vel, realDt);
      const flap = Math.sin(time * bird.flapSpeed + bird.phase) * 0.55;
      bird.wingL.rotation.z = flap;
      bird.wingR.rotation.z = -flap;
      const sc = 1 - Math.max(0, (bird.age / bird.life - 0.65) / 0.35);
      bird.group.scale.setScalar(Math.max(0.05, sc));
    }

    // 2e. Apiary Sting zip beams
    for (let i = this.stingBeams.length - 1; i >= 0; i--) {
      const beam = this.stingBeams[i];
      beam.age += realDt;
      if (beam.age >= beam.life) {
        this.particleLayer.remove(beam.line);
        beam.line.geometry.dispose();
        (beam.line.material as THREE.Material).dispose();
        this.stingBeams.splice(i, 1);
        continue;
      }
      const p = beam.age / beam.life;
      (beam.line.material as THREE.LineBasicMaterial).opacity = (1 - p) * 0.95;
    }

    // 3. Burst particles (shared material per color — do not dispose on expiry)
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.age += realDt;
      if (p.age >= p.life) {
        this.particleLayer.remove(p.mesh);
        this.particles.splice(i, 1);
        continue;
      }
      const t = p.age / p.life;
      p.vel.y -= p.gravity * realDt;
      p.mesh.position.addScaledVector(p.vel, realDt);
      p.mesh.rotation.x += realDt * 4;
      p.mesh.rotation.y += realDt * 5;
      p.mesh.scale.setScalar(p.startScale + (p.endScale - p.startScale) * t);
    }

    // 4. Expanding wet-edge watercolor bloom ring effects (shared geo + texture)
    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i];
      r.age += realDt;
      if (r.age >= r.life) {
        this.particleLayer.remove(r.mesh);
        (r.mesh.material as THREE.Material).dispose();
        this.rings.splice(i, 1);
        continue;
      }
      const t = r.age / r.life;
      const ease = 1 - Math.pow(1 - t, 3);
      r.mesh.scale.setScalar(r.startScale + (r.endScale - r.startScale) * ease);
      (r.mesh.material as THREE.MeshBasicMaterial).opacity = 0.88 * Math.pow(1 - t, 1.15);
    }

    // 5. Floating canvas-sprite text
    for (let i = this.floatingTexts.length - 1; i >= 0; i--) {
      const ft = this.floatingTexts[i];
      ft.age += realDt;
      if (ft.age >= ft.life) {
        this.textLayer.remove(ft.sprite);
        ft.texture.dispose();
        (ft.sprite.material as THREE.Material).dispose();
        this.floatingTexts.splice(i, 1);
        continue;
      }
      const t = ft.age / ft.life;
      ft.sprite.position.y += ft.velY * realDt;
      (ft.sprite.material as THREE.SpriteMaterial).opacity = t < 0.65 ? 1 : (1 - t) / 0.35;
    }
  }

  // ---------------------------------------------------------------------------
  // One-shot VFX bursts
  // ---------------------------------------------------------------------------

  public spawnBloomRing(gridPos: GridPos, radius: number, color = PALETTE.amberGlow): void {
    const w = gridToWorld(gridPos.x, gridPos.y);
    const mat = new THREE.MeshBasicMaterial({
      map: this.bloomTex,
      color: new THREE.Color(color),
      transparent: true,
      opacity: 0.88,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    mat.userData.sharedTexture = true;
    const mesh = new THREE.Mesh(this.bloomRingGeo, mat);
    mesh.position.set(w.x, 0.22 + (this.rings.length % 5) * 0.004, w.z);
    mesh.rotation.y = Math.random() * Math.PI * 2;
    mesh.userData.sharedGeometry = true;
    mesh.userData.sharedTexture = true;
    mesh.raycast = () => {};
    this.particleLayer.add(mesh);
    this.rings.push({ mesh, age: 0, life: 0.72, startScale: 0.25, endScale: Math.max(1.0, radius) });
  }

  public spawnSplashRing(gridPos: GridPos): void {
    this.spawnBloomRing(gridPos, 1.05, '#BFE6EB');
    const w = gridToWorld(gridPos.x, gridPos.y);
    this.spawnHitSparks({ x: w.x, y: 0.2, z: w.z }, '#E6F8FA', 8);
  }

  public spawnRelightBurst(gridPos: GridPos): void {
    this.spawnBloomRing(gridPos, 2.4, '#FFB85C');
    const w = gridToWorld(gridPos.x, gridPos.y);
    this.spawnHitSparks({ x: w.x, y: 0.65, z: w.z }, '#FFF1C9', 14);
  }

  public spawnSnapSparks(from: GridPos, to: GridPos): void {
    const fw = gridToWorld(from.x, from.y);
    const tw = gridToWorld(to.x, to.y);
    this.spawnHitSparks({ x: (fw.x + tw.x) * 0.5, y: 0.85, z: (fw.z + tw.z) * 0.5 }, '#FF9838', 12);
  }

  public spawnDustPuff(pos: { x: number; y?: number; z: number }): void {
    this.spawnHitSparks({ x: pos.x, y: pos.y ?? 0.2, z: pos.z }, '#D2BC96', 6);
  }

  public spawnBerryOrb(fromPos: GridPos, targetPos: GridPos = HEARTH_POS, count = 2): void {
    const fw = gridToWorld(fromPos.x, fromPos.y);
    const tw = gridToWorld(targetPos.x, targetPos.y);
    const orbCount = Math.min(5, Math.max(1, count));
    for (let i = 0; i < orbCount; i++) {
      const mesh = new THREE.Mesh(this.berryOrbGeo, this.berryOrbMat);
      mesh.userData.sharedGeometry = true;
      mesh.userData.sharedMaterial = true;
      mesh.raycast = () => {};
      mesh.visible = false;
      this.particleLayer.add(mesh);
      this.berryOrbs.push({
        mesh,
        from: new THREE.Vector3(fw.x + (Math.random() - 0.5) * 0.3, 0.45, fw.z + (Math.random() - 0.5) * 0.3),
        to: new THREE.Vector3(tw.x, 1.05, tw.z),
        age: 0,
        life: 0.72 + Math.random() * 0.22,
        delay: i * 0.11,
        arcH: 1.15 + Math.random() * 0.45,
      });
    }
  }

  public spawnDuskBirds(hearthPos: GridPos = HEARTH_POS): void {
    const w = gridToWorld(hearthPos.x, hearthPos.y);
    const count = 9;
    for (let i = 0; i < count; i++) {
      const group = new THREE.Group();
      const wingL = new THREE.Mesh(this.birdWingGeo, this.birdMat);
      const wingR = new THREE.Mesh(this.birdWingGeo, this.birdMat);
      wingL.position.x = -0.055;
      wingR.position.x = 0.055;
      wingL.userData.sharedGeometry = true;
      wingL.userData.sharedMaterial = true;
      wingR.userData.sharedGeometry = true;
      wingR.userData.sharedMaterial = true;
      wingL.raycast = () => {};
      wingR.raycast = () => {};
      group.add(wingL, wingR);

      const angle = (i / count) * Math.PI * 2 + Math.random() * 0.45;
      group.position.set(w.x + Math.cos(angle) * 0.55, 0.9 + Math.random() * 0.35, w.z + Math.sin(angle) * 0.55);
      group.rotation.y = -angle + Math.PI * 0.5;
      const spd = 1.6 + Math.random() * 0.9;
      this.ambientLayer.add(group);
      this.duskBirds.push({
        group,
        wingL,
        wingR,
        vel: new THREE.Vector3(Math.cos(angle) * spd, 1.8 + Math.random() * 0.8, Math.sin(angle) * spd),
        age: 0,
        life: 1.9 + Math.random() * 0.7,
        flapSpeed: 18 + Math.random() * 6,
        phase: Math.random() * Math.PI * 2,
      });
    }
  }

  public spawnBellTollRing(gridPos: GridPos, radius: number): void {
    this.spawnBloomRing(gridPos, radius, '#F2C14E');
    this.spawnBloomRing(gridPos, radius * 0.65, '#FFF1C9');
    const w = gridToWorld(gridPos.x, gridPos.y);
    this.spawnHitSparks({ x: w.x, y: 0.75, z: w.z }, '#F2C14E', 14);
  }

  public spawnHearthPulse(radius: number): void {
    this.spawnBloomRing(HEARTH_POS, radius, '#FFB85C');
    const w = gridToWorld(HEARTH_POS.x, HEARTH_POS.y);
    this.spawnHitSparks({ x: w.x, y: 0.85, z: w.z }, '#FF9838', 12);
  }

  public spawnApiarySting(fromPos: GridPos, toPos: { x: number; y: number }): void {
    const fw = gridToWorld(fromPos.x, fromPos.y);
    const tw = gridToWorld(toPos.x, toPos.y);
    const geo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(fw.x, 0.45, fw.z),
      new THREE.Vector3(tw.x, 0.85, tw.z),
    ]);
    const mat = new THREE.LineBasicMaterial({
      color: new THREE.Color('#F2C14E'),
      transparent: true,
      opacity: 0.95,
    });
    const line = new THREE.Line(geo, mat);
    line.raycast = () => {};
    this.particleLayer.add(line);
    this.stingBeams.push({ line, age: 0, life: 0.24 });
    this.spawnHitSparks({ x: tw.x, y: 0.85, z: tw.z }, '#FFD166', 6);
  }

  public spawnBossShockwave(gridPos: GridPos): void {
    this.spawnBloomRing(gridPos, 2.8, '#5B2B78');
    this.spawnBloomRing(gridPos, 1.9, '#8E2B4E');
    const w = gridToWorld(gridPos.x, gridPos.y);
    this.spawnHitSparks({ x: w.x, y: 0.55, z: w.z }, '#8E2B4E', 18);
  }

  private getSparkMaterial(color: string): THREE.MeshBasicMaterial {
    let mat = this.sparkMatCache.get(color);
    if (!mat) {
      mat = new THREE.MeshBasicMaterial({
        color: new THREE.Color(color),
        transparent: true,
        opacity: 0.9,
        depthWrite: false,
      });
      mat.userData.sharedMaterial = true;
      this.sparkMatCache.set(color, mat);
    }
    return mat;
  }

  public spawnHitSparks(
    pos: { x: number; y: number; z: number },
    color = '#FFE6A8',
    count = 7,
    palette?: string[]
  ): void {
    for (let i = 0; i < count; i++) {
      if (this.particles.length >= MAX_SPARKS) {
        const oldest = this.particles.shift();
        if (oldest) this.particleLayer.remove(oldest.mesh);
      }
      const pick = palette && palette.length > 0 ? palette[i % palette.length] : color;
      const mat = this.getSparkMaterial(pick);
      const mesh = new THREE.Mesh(this.sparkGeo, mat);
      mesh.position.set(pos.x, pos.y, pos.z);
      mesh.userData.sharedGeometry = true;
      mesh.userData.sharedMaterial = true;
      mesh.raycast = () => {};
      const angle = Math.random() * Math.PI * 2;
      const spd = 0.8 + Math.random() * 1.9;
      this.particleLayer.add(mesh);
      this.particles.push({
        mesh,
        vel: new THREE.Vector3(Math.cos(angle) * spd, 1.3 + Math.random() * 1.8, Math.sin(angle) * spd),
        age: 0,
        life: 0.36 + Math.random() * 0.24,
        gravity: 5.5,
        startScale: 1.0,
        endScale: 0.15,
      });
    }
  }

  public spawnInkSplatter(pos: { x: number; y: number; z: number }, count = 9): void {
    this.spawnHitSparks(pos, '#261E30', count, INK_SPLATTER_PALETTE);
  }

  public spawnFloatingText(pos: { x: number; y: number; z: number }, text: string, color = '#FFF1C9'): void {
    const canvas = document.createElement('canvas');
    canvas.width = 288;
    canvas.height = 76;
    const ctx = canvas.getContext('2d')!;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.font = '700 42px "Caveat", "Crimson Pro", Georgia, serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';

    // Soft bright cream paper halo so handwritten text sings against both twilight & wash
    ctx.save();
    ctx.shadowColor = '#FFF6E3';
    ctx.shadowBlur = 10;
    ctx.lineWidth = 9;
    ctx.strokeStyle = 'rgba(255, 246, 227, 0.82)';
    ctx.strokeText(text, canvas.width * 0.5, canvas.height * 0.52);
    ctx.restore();

    // Warm walnut-sepia ink stroke
    ctx.lineWidth = 5;
    ctx.strokeStyle = '#34241B';
    ctx.strokeText(text, canvas.width * 0.5, canvas.height * 0.52);

    ctx.fillStyle = color;
    ctx.fillText(text, canvas.width * 0.5, canvas.height * 0.52);

    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.NoColorSpace;
    texture.minFilter = THREE.LinearFilter;
    const mat = new THREE.SpriteMaterial({
      map: texture,
      transparent: true,
      depthTest: false,
      depthWrite: false,
    });
    const sprite = new THREE.Sprite(mat);
    sprite.position.set(pos.x, pos.y, pos.z);
    sprite.scale.set(1.88, 0.5, 1);
    sprite.renderOrder = 40;
    sprite.raycast = () => {};
    this.textLayer.add(sprite);

    this.floatingTexts.push({
      sprite,
      texture,
      age: 0,
      life: 1.15,
      velY: 0.85,
    });
  }

  // ---------------------------------------------------------------------------
  // Cleanup
  // ---------------------------------------------------------------------------

  private clearGroup(g: THREE.Group): void {
    while (g.children.length > 0) {
      const child = g.children[0];
      g.remove(child);
      disposeObject3D(child);
    }
  }

  public dispose(): void {
    for (const vis of this.tethers.values()) {
      this.disposeTetherVisual(vis);
    }
    this.tethers.clear();
    this.clearGroup(this.tetherLayer);
    this.clearGroup(this.previewLayer);
    this.clearGroup(this.waveLayer);
    this.clearGroup(this.projectileLayer);
    this.clearGroup(this.particleLayer);
    this.clearGroup(this.ambientLayer);
    this.clearGroup(this.textLayer);
    this.lastPreviewKey = '';
    this.lastAbilityKey = '';
    this.lastPostRingKey = '';
    this.projectilePool = [];
    this.particles = [];
    this.rings = [];
    this.floatingTexts = [];
    this.smokePuffs = [];
    this.embers = [];
    this.fireflies = [];
    this.waveRibbonMats = [];
    this.waveRibbonMeta = [];
    this.waveChevrons = [];
    for (const tex of this.waveBadgeTextures) {
      tex.dispose();
    }
    this.waveBadgeTextures = [];
    this.previewPulseMats = [];
    this.pollenMotes = [];
    this.berryOrbs = [];
    this.duskBirds = [];
    this.stingBeams = [];

    for (const mat of this.sparkMatCache.values()) {
      mat.dispose();
    }
    this.sparkMatCache.clear();
    for (const mat of this.trailBeadMats) {
      mat.dispose();
    }
    this.trailBeadMats = [];

    this.sparkGeo.dispose();
    this.bloomRingGeo.dispose();
    this.emberGeo.dispose();
    this.fireflyGeo.dispose();
    this.pollenGeo.dispose();
    this.berryOrbGeo.dispose();
    this.birdWingGeo.dispose();
    this.acornBodyGeo.dispose();
    this.acornCapGeo.dispose();
    this.trailBeadGeo.dispose();
    this.bloomTex.dispose();
    this.placementBrushTex.dispose();
    this.validTileMat?.dispose();
    this.validTileGeo?.dispose();
    this.validBarHGeo?.dispose();
    this.validBarVGeo?.dispose();
    this.validBracketMat?.dispose();
    this.validLinkMat?.dispose();
    this.washDiscTex.dispose();
    this.smokeDabTex.dispose();
    this.acornBodyMat.dispose();
    this.acornCapMat.dispose();
    this.emberMat.dispose();
    this.ropeMat.dispose();
    this.fireflyMat.dispose();
    this.pollenMat.dispose();
    this.berryOrbMat.dispose();
    this.birdMat.dispose();
  }
}
