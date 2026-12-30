import * as THREE from 'three';
import {
  ACORN_VOLLEY_RANGE,
  BEEHIVE_RANGE,
  CARDINAL_DIRS,
  GRID_SIZE,
  FIRE_POS,
  LANTERN_LIGHT_RADIUS,
  OAK_RANGE,
  PALETTE,
  PATROL_LEASH_RADIUS,
  SHRINE_STUN_RADIUS,
  LINK_RANGE,
  TILE_SIZE,
  gridDist,
  gridToWorld,
  isInBounds,
  worldToGrid,
} from '../game/constants';
import { getTowerRange } from '../game/rules';
import type { KeeperId } from '../game/runTypes';
import { getClosedLoopEdgeIds, previewPlacementLinks } from '../game/network';
import { resolvePathBadgeAnchor } from './boardView';
import type {
  CardTileKind,
  GridPos,
  EnemyKind,
  LandmarkNode,
  LightSource,
  Projectile,
  SquadState,
  LightLink,
  TileNode,
  WavePlan,
} from '../game/types';
import { disposeObject3D, getBridgeRotationY } from './meshes/tileMeshes';
import { getGlowHaloTexture } from './textures';
import { FIRE_PROP_OFFSET, FIRE_LINK_ANCHOR, LANTERN_LINK_HEIGHT, structureClearance } from './villageLayout';
import { createWatercolorIndicator, patrolPaint, selectionPaint } from './watercolorIndicator';

export interface WavePreviewFigure {
  kind: EnemyKind;
  count: number;
  x: number;
  z: number;
  facingAngle: number;
}

interface LinkVisual {
  id: string;
  group: THREE.Group;
  ropeMesh: THREE.Mesh;
  prismGlowMesh?: THREE.Mesh;
  isPrism: boolean;
  totalIndices: number;
  bulbGeo: THREE.BufferGeometry;
  bulbs: THREE.Mesh[];
  bulbHalos: THREE.Sprite[];
  bulbMat: THREE.MeshBasicMaterial;
  atFire: boolean;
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
  opacity?: number;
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

interface StingFlight {
  kind: 'bee' | 'briar' | 'ember' | 'thorn';
  bee: THREE.Group;
  wings: THREE.Mesh[];
  from: THREE.Vector3;
  to: THREE.Vector3;
  age: number;
  life: number;
  bend: number;
  arcHeight: number;
}

function createRingSanctumTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(64, 64, 4, 64, 64, 62);
  grad.addColorStop(0.0, 'rgba(255, 226, 132, 0.44)');
  grad.addColorStop(0.68, 'rgba(244, 194, 78, 0.28)');
  grad.addColorStop(0.9, 'rgba(232, 168, 52, 0.36)');
  grad.addColorStop(1.0, 'rgba(232, 168, 52, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  ctx.strokeStyle = 'rgba(255, 236, 170, 0.62)';
  ctx.lineWidth = 3.5;
  ctx.setLineDash([12, 8]);
  ctx.beginPath();
  ctx.arc(64, 64, 52, 0, Math.PI * 2);
  ctx.stroke();
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function createDarkStrongholdTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(64, 64, 24, 64, 64, 62);
  grad.addColorStop(0.0, 'rgba(72, 46, 108, 0.0)');
  grad.addColorStop(0.58, 'rgba(84, 52, 128, 0.14)');
  grad.addColorStop(0.78, 'rgba(98, 58, 148, 0.52)');
  grad.addColorStop(0.92, 'rgba(52, 32, 82, 0.32)');
  grad.addColorStop(1.0, 'rgba(52, 32, 82, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);

  // Hand-inked outer violet ring
  ctx.strokeStyle = 'rgba(138, 92, 194, 0.85)';
  ctx.lineWidth = 3.5;
  ctx.beginPath();
  ctx.arc(64, 64, 49, 0, Math.PI * 2);
  ctx.stroke();

  // Subtle dashed inner shadow ring
  ctx.strokeStyle = 'rgba(64, 38, 102, 0.72)';
  ctx.lineWidth = 2.5;
  ctx.setLineDash([8, 6]);
  ctx.beginPath();
  ctx.arc(64, 64, 40, 0, Math.PI * 2);
  ctx.stroke();

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

const MAX_FIREFLIES = 28;
const MAX_POLLEN = 22;
const MAX_SMOKE = 18;
const MAX_EMBERS = 18;
const MAX_SPARKS = 64;
const ACORN_TRAIL_BEADS = 6;
const PLACEMENT_MARKS = [
  { powered: false, useful: false },
  { powered: true, useful: false },
  { powered: false, useful: true },
  { powered: true, useful: true },
  { powered: false, useful: true, crossing: true },
];

function createPlacementMarkTexture(powered: boolean, useful: boolean, crossing = false): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 96;
  canvas.height = 96;
  const ctx = canvas.getContext('2d')!;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  const ink = (path: Path2D, highlight: string) => {
    ctx.strokeStyle = '#514437';
    ctx.lineWidth = 7;
    ctx.stroke(path);
    ctx.strokeStyle = highlight;
    ctx.lineWidth = 3.5;
    ctx.stroke(path);
  };
  ink(new Path2D('M 9 26 L 9 9 L 26 9 M 70 9 L 87 9 L 87 26 M 87 70 L 87 87 L 70 87 M 26 87 L 9 87 L 9 70'), crossing ? '#8AD2F0' : '#A9DD75');
  if (crossing) {
    ink(new Path2D('M 26 54 Q 48 24 70 54 M 30 61 H 66 M 37 43 V 61 M 59 43 V 61'), '#8AD2F0');
  } else if (powered) {
    const x = useful ? 33 : 48;
    const lantern = new Path2D(`M ${x - 9} 43 L ${x} 35 L ${x + 9} 43 L ${x + 7} 59 L ${x - 7} 59 Z`);
    ctx.fillStyle = '#B57735';
    ctx.fill(lantern);
    ink(lantern, '#FFE5A3');
  }
  if (useful && !crossing) {
    const x = powered ? 60 : 49;
    ink(new Path2D(`M ${x - 9} 48 L ${x - 3} 55 L ${x + 10} 40`), '#B4ED84');
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}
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

function createWatercolorDashTexture(seed: number): THREE.CanvasTexture {
  const w = 128;
  const h = 256;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, w, h);

  // Deterministic pseudo-random helper unique to each brush variant
  let s = Math.floor(seed * 10000) + 17;
  const rand = () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };

  const cx = w * 0.5;
  // Loose freehand mop-brush stroke with rounded ends, asymmetric width, crooked spine,
  // dry-brush skips, uneven pigment pooling, and occasional splatter flecks.
  const headY = h * (0.82 + rand() * 0.06);
  const tailY = h * (0.08 + rand() * 0.07);
  const spanY = headY - tailY;
  const maxHalfW = w * (0.26 + rand() * 0.11);
  const archAmp = (rand() - 0.5) * w * 0.12;
  const sCurveAmp = (rand() - 0.5) * w * 0.08;
  const leftBias = 0.84 + rand() * 0.30;
  const rightBias = 0.84 + rand() * 0.30;
  const peakT = 0.52 + rand() * 0.22; // Broad rounded belly
  const samples = 44;

  const spineX = (t: number): number =>
    cx +
    Math.sin(t * Math.PI) * archAmp +
    Math.sin(t * Math.PI * 2 + seed) * sCurveAmp;

  const halfWidthSide = (t: number, side: -1 | 1): number => {
    // Super-rounded pill/mop-brush envelope: blunt rounded tail, plump belly, rounded head
    const u = Math.max(0, Math.min(1, t));
    const rise = Math.pow(Math.min(1, u / peakT), 0.42 + (side === 1 ? 0.06 : -0.04));
    const drop = Math.pow(Math.max(0, 1 - Math.max(0, (u - peakT) / (1 - peakT))), 0.40);
    const envelope = Math.max(0.18, u < peakT ? rise : drop);
    const phase = seed * (side === 1 ? 2.3 : 3.9);
    const wobble =
      1 +
      0.16 * Math.sin(u * 8.0 + phase) +
      0.10 * Math.cos(u * 15.0 - phase * 0.7) +
      0.06 * Math.sin(u * 25.0 + phase * 1.4);
    const bias = side === -1 ? leftBias : rightBias;
    return Math.max(2.0, maxHalfW * envelope * wobble * bias);
  };

  const tailCapOff = (rand() - 0.5) * 6;
  const headCapOff = (rand() - 0.5) * 6;
  const traceStroke = (scaleW: number, expandY = 0, wobbleAmp = 0) => {
    const wob = (t: number, side: number) =>
      wobbleAmp > 0
        ? wobbleAmp *
          (Math.sin(t * 17.0 + seed * 3.1 + side * 2.1) * 0.55 +
            Math.cos(t * 29.0 - seed * 1.7 + side * 4.3) * 0.45)
        : 0;
    const startR = (halfWidthSide(0, 1) + wob(0, 1)) * scaleW;
    const startL = (halfWidthSide(0, -1) + wob(0, -1)) * scaleW;
    const endR = (halfWidthSide(1, 1) + wob(1, 1)) * scaleW;
    const endL = (halfWidthSide(1, -1) + wob(1, -1)) * scaleW;
    ctx.beginPath();
    // Soft rounded tail cap
    ctx.moveTo(spineX(0) - startL, tailY - expandY);
    ctx.quadraticCurveTo(
      spineX(0) + tailCapOff,
      tailY - Math.min(h * 0.08, (startL + startR) * 0.55) - expandY,
      spineX(0) + startR,
      tailY - expandY
    );
    // Right edge from tail to head
    for (let i = 1; i <= samples; i++) {
      const t = i / samples;
      const y = tailY + t * spanY - expandY * (1 - t) + expandY * t;
      const x = spineX(t) + (halfWidthSide(t, 1) + wob(t, 1)) * scaleW;
      ctx.lineTo(x, y);
    }
    // Generous rounded leading mop-brush cap
    ctx.quadraticCurveTo(
      spineX(1) + headCapOff,
      headY + Math.min(h * 0.11, (endL + endR) * 0.62) + expandY,
      spineX(1) - endL,
      headY + expandY
    );
    // Left edge from head back to tail
    for (let i = samples - 1; i >= 0; i--) {
      const t = i / samples;
      const y = tailY + t * spanY - expandY * (1 - t) + expandY * t;
      const x = spineX(t) - (halfWidthSide(t, -1) + wob(t, -1)) * scaleW;
      ctx.lineTo(x, y);
    }
    ctx.closePath();
  };

  // Asymmetric wet-on-wet outer bleed puddle (crisp wobbly drying lip, NOT a blurry halo!)
  const bleedShiftX = (rand() > 0.5 ? 1 : -1) * (4 + rand() * 7);
  const bleedShiftY = (rand() - 0.5) * 6;
  ctx.save();
  ctx.translate(bleedShiftX, bleedShiftY);
  traceStroke(1.24, 6, 7.5);
  const bleedFillGrad = ctx.createLinearGradient(0, tailY, 0, headY);
  bleedFillGrad.addColorStop(0.0, 'rgba(232, 224, 212, 0.0)');
  bleedFillGrad.addColorStop(0.24, 'rgba(236, 226, 210, 0.16)');
  bleedFillGrad.addColorStop(0.66, 'rgba(222, 212, 200, 0.24)');
  bleedFillGrad.addColorStop(1.0, 'rgba(182, 174, 166, 0.22)');
  ctx.fillStyle = bleedFillGrad;
  ctx.fill();
  // Crisp faint outer capillary tide-line where the watery bleed stopped on paper
  ctx.strokeStyle = 'rgba(116, 108, 102, 0.36)';
  ctx.lineWidth = 2.4;
  ctx.stroke();
  ctx.restore();

  // Main translucent watercolor body: luminous center letting paper breathe, richer pooled head & edges
  ctx.save();
  traceStroke(1.0, 0, 2.5);
  const bodyGrad = ctx.createLinearGradient(0, tailY, 0, headY);
  bodyGrad.addColorStop(0.0, 'rgba(244, 238, 230, 0.05)');
  bodyGrad.addColorStop(0.22 + rand() * 0.1, 'rgba(250, 245, 236, 0.28)');
  bodyGrad.addColorStop(0.56 + rand() * 0.12, 'rgba(255, 250, 242, 0.56)');
  bodyGrad.addColorStop(0.84, 'rgba(206, 196, 186, 0.72)');
  bodyGrad.addColorStop(1.0, 'rgba(136, 126, 120, 0.76)');
  ctx.fillStyle = bodyGrad;
  ctx.fill();

  // Clip interior for irregular wet-on-wet granulation, water blossoms & dark pigment pooling
  ctx.clip();
  const blotCount = 6 + Math.floor(rand() * 5);
  for (let k = 0; k < blotCount; k++) {
    const t = 0.14 + rand() * 0.76;
    const py = tailY + t * spanY;
    const px = spineX(t) + (rand() - 0.5) * maxHalfW * 1.55;
    const pr = w * (0.10 + rand() * 0.26);
    const pool = ctx.createRadialGradient(px, py, 0, px, py, pr);
    if (rand() > 0.46) {
      // Water blossom: thinner luminous middle pushing pigment outward
      pool.addColorStop(0.0, `rgba(255, 252, 246, ${(0.34 + rand() * 0.22).toFixed(2)})`);
      pool.addColorStop(0.72, `rgba(245, 238, 228, ${(0.14 + rand() * 0.10).toFixed(2)})`);
      pool.addColorStop(0.92, `rgba(118, 108, 102, ${(0.16 + rand() * 0.14).toFixed(2)})`);
      pool.addColorStop(1.0, 'rgba(118, 108, 102, 0.0)');
    } else {
      // Settled pigment puddle with slight granulation depth
      pool.addColorStop(0.0, `rgba(104, 94, 88, ${(0.28 + rand() * 0.24).toFixed(2)})`);
      pool.addColorStop(1.0, 'rgba(104, 94, 88, 0.0)');
    }
    ctx.fillStyle = pool;
    ctx.beginPath();
    ctx.arc(px, py, pr, 0, Math.PI * 2);
    ctx.fill();
  }

  // Softer organic wet-wash drag lines (less stiff than hard stripes)
  const bristleCount = 3 + Math.floor(rand() * 3);
  for (let b = 0; b < bristleCount; b++) {
    const lane = (rand() - 0.5) * 1.55;
    const tStart = rand() * 0.20;
    const tEnd = 0.62 + rand() * 0.34;
    ctx.strokeStyle = `rgba(112, 102, 96, ${(0.12 + rand() * 0.14).toFixed(2)})`;
    ctx.lineWidth = 2.0 + rand() * 3.8;
    ctx.beginPath();
    for (let i = 0; i <= 14; i++) {
      const t = tStart + (tEnd - tStart) * (i / 14);
      const x = spineX(t) + lane * halfWidthSide(t, lane < 0 ? -1 : 1) * 0.62;
      const y = tailY + t * spanY;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  ctx.restore();

  // Crisp inner capillary backrun tide-line hugging the main stroke edge (signature watercolor rim!)
  ctx.save();
  traceStroke(0.97, 0, 2.5);
  const rimGrad = ctx.createLinearGradient(0, tailY, 0, headY);
  rimGrad.addColorStop(0.0, 'rgba(98, 88, 82, 0.0)');
  rimGrad.addColorStop(0.28 + rand() * 0.12, 'rgba(98, 88, 82, 0.34)');
  rimGrad.addColorStop(0.76, 'rgba(84, 74, 70, 0.72)');
  rimGrad.addColorStop(1.0, 'rgba(76, 66, 62, 0.84)');
  ctx.lineWidth = 3.2 + rand() * 2.2;
  ctx.strokeStyle = rimGrad;
  ctx.stroke();
  ctx.restore();

  // Subtle feather wicks bleeding sideways into cotton paper valleys
  for (let f = 0; f < 10; f++) {
    const t = 0.22 + rand() * 0.66;
    const side = (rand() > 0.5 ? 1 : -1) as -1 | 1;
    const baseX = spineX(t) + side * halfWidthSide(t, side) * 0.96;
    const baseY = tailY + t * spanY;
    const len = 7 + rand() * 14;
    const grad = ctx.createRadialGradient(baseX + side * len * 0.45, baseY, 0, baseX + side * len * 0.45, baseY, len);
    grad.addColorStop(0.0, `rgba(148, 138, 130, ${(0.18 + rand() * 0.14).toFixed(2)})`);
    grad.addColorStop(0.75, `rgba(104, 96, 90, ${(0.12 + rand() * 0.10).toFixed(2)})`);
    grad.addColorStop(1.0, 'rgba(104, 96, 90, 0.0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.ellipse(baseX + side * len * 0.45, baseY, len, 4 + rand() * 6, (rand() - 0.5) * 0.4, 0, Math.PI * 2);
    ctx.fill();
  }

  // Dry-brush "flying white" skips & richer cold-press paper tooth knockouts
  ctx.save();
  ctx.globalCompositeOperation = 'destination-out';
  const skipCount = 2 + Math.floor(rand() * 3);
  for (let i = 0; i < skipCount; i++) {
    const t0 = rand() * 0.52;
    const t1 = Math.min(0.92, t0 + 0.14 + rand() * 0.22);
    const lane = (rand() - 0.5) * 1.15;
    ctx.strokeStyle = `rgba(0, 0, 0, ${(0.24 + rand() * 0.34).toFixed(2)})`;
    ctx.lineWidth = 2.2 + rand() * 3.8;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(spineX(t0) + lane * maxHalfW * 0.44, tailY + t0 * spanY);
    ctx.quadraticCurveTo(
      spineX((t0 + t1) * 0.5) + lane * maxHalfW * 0.38,
      tailY + (t0 + t1) * 0.5 * spanY,
      spineX(t1) + lane * maxHalfW * 0.42,
      tailY + t1 * spanY
    );
    ctx.stroke();
  }
  const toothDots = 85 + Math.floor(rand() * 55);
  for (let i = 0; i < toothDots; i++) {
    const t = rand();
    const px = spineX(t) + (rand() - 0.5) * maxHalfW * 2.4;
    const py = tailY + t * spanY;
    ctx.fillStyle = `rgba(0, 0, 0, ${(0.08 + rand() * 0.22).toFixed(2)})`;
    ctx.beginPath();
    ctx.arc(px, py, 0.8 + rand() * 2.2, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // Occasional tiny stray pigment splatter flecks near the stroke
  const fleckCount = Math.floor(rand() * 4);
  for (let i = 0; i < fleckCount; i++) {
    const t = 0.25 + rand() * 0.65;
    const side = rand() > 0.5 ? 1 : -1;
    const fx = spineX(t) + side * (halfWidthSide(t, side) + 6 + rand() * 14);
    const fy = tailY + t * spanY + (rand() - 0.5) * 14;
    const fr = 1.4 + rand() * 2.8;
    ctx.fillStyle = `rgba(142, 134, 130, ${(0.32 + rand() * 0.34).toFixed(2)})`;
    ctx.beginPath();
    ctx.ellipse(fx, fy, fr, fr * (0.7 + rand() * 0.8), rand() * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.NoColorSpace;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.userData.sharedTexture = true;
  return tex;
}

function createWatercolorChevronTexture(): THREE.CanvasTexture {
  const size = 192;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, size, size);

  const cx = size * 0.5;
  // Sleek single-sweep painted leaf/spearhead pointer (tip points to +Y -> +Z forward).
  const tipY = size * 0.86;
  const baseY = size * 0.18;
  const notchY = size * 0.34;
  const halfW = size * 0.27;

  const tracePointer = (scale: number) => {
    const hw = halfW * scale;
    ctx.beginPath();
    ctx.moveTo(cx, tipY);
    ctx.quadraticCurveTo(cx + hw * 0.72, size * 0.54, cx + hw, baseY);
    ctx.quadraticCurveTo(cx + hw * 0.36, notchY, cx, notchY + 2);
    ctx.quadraticCurveTo(cx - hw * 0.36, notchY, cx - hw, baseY);
    ctx.quadraticCurveTo(cx - hw * 0.72, size * 0.54, cx, tipY);
    ctx.closePath();
  };

  // Soft outer wet bleed wash
  ctx.save();
  ctx.filter = 'blur(4.5px)';
  tracePointer(1.12);
  ctx.fillStyle = 'rgba(232, 228, 224, 0.28)';
  ctx.fill();
  ctx.restore();

  // Translucent pigment fill
  ctx.save();
  tracePointer(1.0);
  const fillGrad = ctx.createLinearGradient(0, baseY, 0, tipY);
  fillGrad.addColorStop(0.0, 'rgba(242, 238, 234, 0.62)');
  fillGrad.addColorStop(0.5, 'rgba(255, 255, 255, 0.86)');
  fillGrad.addColorStop(1.0, 'rgba(182, 174, 170, 0.88)');
  ctx.fillStyle = fillGrad;
  ctx.fill();
  ctx.restore();

  // Delicate capillary edge rim
  ctx.save();
  ctx.filter = 'blur(1.2px)';
  tracePointer(0.96);
  ctx.lineWidth = 6;
  ctx.strokeStyle = 'rgba(122, 114, 110, 0.64)';
  ctx.stroke();
  ctx.restore();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.NoColorSpace;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.userData.sharedTexture = true;
  return tex;
}

function createWatercolorWashStripTexture(): THREE.CanvasTexture {
  const w = 256;
  const h = 512;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, w, h);

  // Seamless wavy translucent watercolor bleed wash with capillary drying edges
  const waveX = (t: number, side: number) =>
    w * 0.5 +
    side *
      w *
      (0.30 +
        0.055 * Math.sin(t * Math.PI * 4 + side * 1.2) +
        0.032 * Math.cos(t * Math.PI * 6 - side * 2.4));

  ctx.save();
  ctx.beginPath();
  const edgeSegs = 64;
  for (let i = 0; i <= edgeSegs; i++) {
    const t = i / edgeSegs;
    const x = waveX(t, -1);
    const y = t * h;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  for (let i = edgeSegs; i >= 0; i--) {
    const t = i / edgeSegs;
    ctx.lineTo(waveX(t, 1), t * h);
  }
  ctx.closePath();
  const washGrad = ctx.createLinearGradient(w * 0.14, 0, w * 0.86, 0);
  washGrad.addColorStop(0.0, 'rgba(138, 128, 120, 0.34)');
  washGrad.addColorStop(0.18, 'rgba(246, 240, 232, 0.28)');
  washGrad.addColorStop(0.50, 'rgba(255, 250, 242, 0.42)');
  washGrad.addColorStop(0.82, 'rgba(246, 240, 232, 0.28)');
  washGrad.addColorStop(1.0, 'rgba(138, 128, 120, 0.34)');
  ctx.fillStyle = washGrad;
  ctx.fill();
  // Crisp capillary drying tide-line along both wavy outer ribbon margins
  ctx.strokeStyle = 'rgba(102, 92, 86, 0.56)';
  ctx.lineWidth = 2.6;
  ctx.stroke();
  ctx.restore();

  // Seamless tileable painterly wet-wash lanes inside the ribbon
  const bristleCount = 9;
  for (let b = 0; b < bristleCount; b++) {
    const lane = (b / (bristleCount - 1) - 0.5) * 2; // -1..1
    const baseX = w * 0.5 + lane * w * 0.25;
    const isEdge = Math.abs(lane) > 0.72;
    const baseWidth = (isEdge ? 9 : 13) + (b % 3) * 4.5;
    const phase = b * 1.73;
    const freq1 = (b % 2 === 0 ? 1 : 2) * Math.PI * 2;
    const freq2 = (b % 3 === 0 ? 3 : 2) * Math.PI * 2;

    const segs = 96;
    for (let i = 0; i < segs; i++) {
      const t0 = i / segs;
      const t1 = (i + 1) / segs;
      const tm = (t0 + t1) * 0.5;
      const y0 = t0 * h;
      const y1 = t1 * h + 1;

      const pullEnv = 0.50 + 0.50 * Math.sin(tm * Math.PI * 4 - 0.6 + (b % 3) * 0.4);
      const gapWave =
        0.5 +
        0.5 * Math.sin(tm * Math.PI * 6 + phase * 1.3) * 0.6 +
        0.5 * Math.cos(tm * Math.PI * 10 - phase * 0.7) * 0.4;
      const presence = pullEnv * (isEdge ? gapWave * 0.85 : 0.32 + gapWave * 0.65);
      if (presence < 0.28) continue;

      const x0 =
        baseX +
        Math.sin(t0 * freq1 + phase) * w * 0.036 +
        Math.cos(t0 * freq2 - phase * 0.6) * w * 0.016;
      const x1 =
        baseX +
        Math.sin(t1 * freq1 + phase) * w * 0.036 +
        Math.cos(t1 * freq2 - phase * 0.6) * w * 0.016;

      const alpha = Math.min(0.68, (presence - 0.16) * (isEdge ? 0.58 : 0.62));
      const lw = baseWidth * (0.55 + 0.65 * presence);

      // Darker pooled pigment along edges; brighter watery interior
      const shade = isEdge ? 116 : 232 - Math.round((1 - pullEnv) * 44);
      ctx.strokeStyle = `rgba(${shade}, ${shade - 4}, ${shade - 8}, ${alpha.toFixed(3)})`;
      ctx.lineWidth = lw;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.lineTo(x1, y1);
      ctx.stroke();
    }
  }

  // Subtle tileable wet pigment blossoms & toothy paper granulation dots
  for (let i = 0; i < 18; i++) {
    const t = i / 18;
    const y = t * h;
    const x = w * (0.28 + 0.44 * (0.5 + 0.5 * Math.sin(i * 2.47)));
    const r = w * (0.06 + 0.09 * ((i * 7) % 5) * 0.2);
    const isLight = i % 3 === 0;
    const blot = ctx.createRadialGradient(x, y, 0, x, y, r);
    blot.addColorStop(
      0.0,
      isLight ? 'rgba(255, 255, 255, 0.28)' : 'rgba(130, 122, 118, 0.24)'
    );
    blot.addColorStop(1.0, 'rgba(255, 255, 255, 0.0)');
    ctx.fillStyle = blot;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
    if (y - r < 0) {
      ctx.beginPath();
      ctx.arc(x, y + h, r, 0, Math.PI * 2);
      ctx.fill();
    } else if (y + r > h) {
      ctx.beginPath();
      ctx.arc(x, y - h, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Soft toothy paper mask knockouts (tiny transparent speckles so canvas feels like cold-press paper)
  ctx.save();
  ctx.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < 160; i++) {
    const px = ((i * 73.1 + 19) % w);
    const py = ((i * 137.3 + 41) % h);
    const pr = 1.1 + (i % 4) * 0.65;
    ctx.fillStyle = `rgba(0, 0, 0, ${(0.08 + (i % 5) * 0.05).toFixed(2)})`;
    ctx.beginPath();
    ctx.arc(px, py, pr, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.NoColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.userData.sharedTexture = true;
  return tex;
}

function buildCurvedStrokeGeometry(
  curve: THREE.Curve<THREE.Vector3>,
  dStart: number,
  dEnd: number,
  totalLen: number,
  width: number,
  segments: number,
  lateralStart: number,
  lateralEnd: number
): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const up = new THREE.Vector3(0, 1, 0);
  const side = new THREE.Vector3();
  const halfW = width * 0.5;

  for (let i = 0; i <= segments; i++) {
    const t = i / segments; // 0 = tail (spawn side), 1 = leading head (Fire side)
    const d = dStart + (dEnd - dStart) * t;
    const u = Math.max(0.0, Math.min(1.0, d / totalLen));
    const pt = curve.getPointAt(u);
    const tan = curve.getTangentAt(u);
    side.crossVectors(tan, up);
    if (side.lengthSq() < 1e-6) side.set(1, 0, 0);
    else side.normalize();

    const lat = lateralStart + (lateralEnd - lateralStart) * t;
    const cx = pt.x + side.x * lat;
    const cz = pt.z + side.z * lat;

    positions.push(
      cx - side.x * halfW,
      pt.y,
      cz - side.z * halfW,
      cx + side.x * halfW,
      pt.y,
      cz + side.z * halfW
    );
    // In Three.js CanvasTexture (flipY=true), v=1 is top (tail), v=0 is bottom (head).
    const v = 1 - t;
    uvs.push(0, v, 1, v);

    if (i < segments) {
      const a = i * 2;
      indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function buildPathRibbonGeometry(
  curve: THREE.Curve<THREE.Vector3>,
  baseWidth: number,
  segments: number,
  seed: number,
  colorAt?: (x: number, z: number, out: THREE.Color) => void
): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  const up = new THREE.Vector3(0, 1, 0);
  const side = new THREE.Vector3();
  const tmpColor = new THREE.Color(1, 1, 1);
  const totalLen = Math.max(0.5, curve.getLength());

  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const pt = curve.getPointAt(t);
    const tan = curve.getTangentAt(t);
    side.crossVectors(tan, up);
    if (side.lengthSq() < 1e-6) side.set(1, 0, 0);
    else side.normalize();

    // Organic hand-painted pressure swell & gentle taper at spawn/fire ends
    const endFade = Math.min(1, t / 0.1, (1 - t) / 0.12);
    const widthVar =
      0.86 + 0.22 * Math.sin(t * 11.5 + seed) + 0.10 * Math.cos(t * 21.0 - seed * 1.4);
    const halfW = baseWidth * 0.5 * widthVar * (0.48 + 0.52 * endFade);

    positions.push(
      pt.x - side.x * halfW,
      pt.y,
      pt.z - side.z * halfW,
      pt.x + side.x * halfW,
      pt.y,
      pt.z + side.z * halfW
    );
    const v = t * (totalLen * 0.52);
    uvs.push(0, v, 1, v);

    if (colorAt) {
      colorAt(pt.x, pt.z, tmpColor);
      colors.push(tmpColor.r, tmpColor.g, tmpColor.b, tmpColor.r, tmpColor.g, tmpColor.b);
    }

    if (i < segments) {
      const a = i * 2;
      indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  if (colorAt) {
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  }
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function getTileTopY(grid: TileNode[][], x: number, y: number): number {
  const tile = grid[y]?.[x];
  if (!tile) return 0.12;
  if (tile.terrain === 'creek') return tile.tileId === 'bridge' ? 0.245 : 0.03;
  const base = Math.max(0.08, tile.elevation || 0.12);
  return tile.tileId === 'path' ? base + 0.042 : base;
}

/** A feathered dirt wash along each stretch of dry ground, broken at the bridge deck. */
export function buildGatePath(grid: TileNode[][], roadPath: GridPos[]): THREE.Group {
  const path = new THREE.Group();
  const runs: THREE.Vector3[][] = [];
  let run: THREE.Vector3[] = [];
  for (let i = 0; i < roadPath.length; i++) {
    const p = roadPath[i];
    const tile = grid[p.y]?.[p.x];
    if (!tile || tile.terrain === 'creek' || tile.tileId === 'bridge' || tile.tileId === 'fire') {
      if (run.length) runs.push(run);
      run = [];
      continue;
    }
    const w = gridToWorld(p.x, p.y);
    const point = new THREE.Vector3(w.x, getTileTopY(grid, p.x, p.y) + 0.024, w.z);
    const approach = (neighbor: GridPos, reach: number) => {
      const other = gridToWorld(neighbor.x, neighbor.y);
      return point.clone().lerp(new THREE.Vector3(other.x, point.y, other.z), reach);
    };
    if (!run.length && i > 0) run.push(approach(roadPath[i - 1], 0.36));
    run.push(point);
    const next = roadPath[i + 1];
    const nextTile = next && grid[next.y]?.[next.x];
    if (nextTile && (nextTile.terrain === 'creek' || nextTile.tileId === 'bridge' || nextTile.tileId === 'fire')) {
      run.push(approach(next, 0.39));
    }
  }
  if (run.length) runs.push(run);
  const stretches = runs.filter((points) => points.length >= 2);
  if (!stretches.length) return path;

  const tex = createWatercolorWashStripTexture();
  tex.userData.sharedTexture = false;
  const mat = new THREE.MeshBasicMaterial({
    map: tex,
    color: '#9A765D',
    transparent: true,
    opacity: 0.66,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  for (const points of stretches) {
    const curve = new THREE.CatmullRomCurve3(points);
    const geo = buildPathRibbonGeometry(curve, 0.47, points.length * 12, points[0].x + points[0].z);
    const positions = geo.getAttribute('position');
    for (let i = 0; i < positions.count; i++) {
      const p = worldToGrid(positions.getX(i), positions.getZ(i));
      positions.setY(i, getTileTopY(grid, p.x, p.y) + 0.020);
    }
    const wash = new THREE.Mesh(geo, mat);
    wash.renderOrder = 1;
    wash.raycast = () => {};
    path.add(wash);
  }
  return path;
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

  private linkLayer = new THREE.Group();
  private previewLayer = new THREE.Group();
  private waveLayer = new THREE.Group();
  private dormantLayer = new THREE.Group();
  private projectileLayer = new THREE.Group();
  private particleLayer = new THREE.Group();
  private textLayer = new THREE.Group();
  private textScene = new THREE.Scene();
  private isNight = false;
  private ambientLayer = new THREE.Group();

  private links = new Map<string, LinkVisual>();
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
  private stingFlights: StingFlight[] = [];
  private currentGrid: TileNode[][] | null = null;

  private wavePlanKey = '';
  private wavePreviewHitBoxes: THREE.Object3D[] = [];
  private wavePreviewFigures: WavePreviewFigure[] = [];
  private wavePreviewSerial = 0;
  private waveRibbonMats: THREE.MeshBasicMaterial[] = [];
  private waveRibbonMeta: Array<{ mesh: THREE.Mesh; pathT: number; isCrow: boolean; isBoss: boolean }> = [];
  private waveChevrons: THREE.Mesh[] = [];
  private previewPulseMats: Array<THREE.LineBasicMaterial | THREE.MeshBasicMaterial> = [];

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
  private pathBeadGeo = new THREE.SphereGeometry(0.026, 5, 4);
  private beeBodyGeo = new THREE.SphereGeometry(0.075, 8, 6);
  private beeWingGeo = new THREE.SphereGeometry(0.060, 7, 5);
  private beeGoldMat = new THREE.MeshBasicMaterial({ color: '#DEA746' });
  private beeInkMat = new THREE.MeshBasicMaterial({ color: '#4A3026' });
  private beeWingMat = new THREE.MeshBasicMaterial({ color: '#FFEDCB' });
  private stingDartGeo = new THREE.ConeGeometry(0.038, 0.21, 5).rotateX(Math.PI / 2);
  private briarDartMat = new THREE.MeshBasicMaterial({ color: '#6E3B7E' });
  private briarTipMat = new THREE.MeshBasicMaterial({ color: '#C28AD6' });
  private emberBoltMat = new THREE.MeshBasicMaterial({ color: '#FF7426' });
  private emberCoreMat = new THREE.MeshBasicMaterial({ color: '#FFE28A' });
  private thornDartMat = new THREE.MeshBasicMaterial({ color: '#3E6B42' });
  private thornTipMat = new THREE.MeshBasicMaterial({ color: '#B8424A' });

  // Cached watercolor brush textures
  private bloomTex = createWatercolorBloomTexture();
  private placementBrushTex = createPlacementBrushTexture();
  private smokeDabTex = createSmokeDabTexture();
  private routeDashTexs: THREE.CanvasTexture[] = [
    createWatercolorDashTexture(1.3),
    createWatercolorDashTexture(3.7),
    createWatercolorDashTexture(7.1),
    createWatercolorDashTexture(11.4),
    createWatercolorDashTexture(15.9),
  ];
  private routeChevronTex = createWatercolorChevronTexture();
  private routeWashStripTex = createWatercolorWashStripTexture();

  private acornBodyMat = new THREE.MeshBasicMaterial({ color: new THREE.Color('#8F5A2B') });
  private acornCapMat = new THREE.MeshBasicMaterial({ color: new THREE.Color('#4B3019') });
  private pathBeadMats: THREE.MeshBasicMaterial[] = [];
  private emberMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color('#FFC65A'),
    transparent: true,
    opacity: 0.92,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  private ropeMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color('#8B6D4E'),
    transparent: true,
    opacity: 0.38,
    depthWrite: false,
  });
  private prismRopeMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color('#FFB142'),
    transparent: true,
    opacity: 0.92,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  private prismGlowMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color('#FF7A22'),
    transparent: true,
    opacity: 0.34,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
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
  private ringSanctumGeo = new THREE.PlaneGeometry(1.06, 1.06);
  private ringSanctumMat = new THREE.MeshBasicMaterial({
    map: createRingSanctumTexture(),
    transparent: true,
    opacity: 0.55,
    depthWrite: false,
    toneMapped: false,
  });
  private ringSanctumMesh = new THREE.InstancedMesh(this.ringSanctumGeo, this.ringSanctumMat, GRID_SIZE * GRID_SIZE);
  private ringSanctumDummy = new THREE.Object3D();
  private darkStrongholdGeo = new THREE.PlaneGeometry(1.56, 1.56);
  private darkStrongholdMat = new THREE.MeshBasicMaterial({
    map: createDarkStrongholdTexture(),
    transparent: true,
    opacity: 0.68,
    depthWrite: false,
  });
  private darkStrongholdMesh = new THREE.InstancedMesh(this.darkStrongholdGeo, this.darkStrongholdMat, 16);
  private darkStrongholdDummy = new THREE.Object3D();
  private validTilesGroup = new THREE.Group();
  private validTileGeo = new THREE.PlaneGeometry(0.88, 0.88);
  private placementMarkMaterials = PLACEMENT_MARKS.map(({ powered, useful, crossing }) =>
    new THREE.MeshBasicMaterial({
      map: createPlacementMarkTexture(powered, useful, crossing),
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
      depthTest: true,
    })
  );
  private lastValidKey = '';
  private ghostGroup = new THREE.Group();
  private ghostOutline: THREE.LineSegments;
  private ghostFill: THREE.Mesh;
  private placementRangeGroup = new THREE.Group();
  private previewLinkGroup = new THREE.Group();
  private abilityArcGroup = new THREE.Group();
  private patrolRangeGroup = new THREE.Group();
  private buildingHoverGroup = new THREE.Group();
  private moveHoverRing: THREE.Mesh;
  private spellPreviewGroup = new THREE.Group();
  private spellPreviewFill: THREE.Mesh;
  private spellPreviewRing: THREE.Mesh;

  private lastPreviewKey = '';
  private lastDormantKey = '';
  private lastAbilityKey = '';
  private activeEdgeBadgeAnchors: Array<{ pos: THREE.Vector3; normal: THREE.Vector3 }> = [];
  private lastPatrolRangeKey = '';
  private lastBuildingHoverKey = '';

  constructor() {
    this.group.name = 'effects_manager';
    this.group.add(
      this.waveLayer,
      this.dormantLayer,
      this.previewLayer,
      this.linkLayer,
      this.projectileLayer,
      this.particleLayer,
      this.ambientLayer
    );
    this.textScene.add(this.textLayer);

    this.ringSanctumGeo.rotateX(-Math.PI * 0.5);
    this.ringSanctumMesh.name = 'ring_of_light_sanctum';
    this.ringSanctumMesh.count = 0;
    this.ringSanctumMesh.frustumCulled = false;
    this.ringSanctumMesh.renderOrder = 5;
    this.ringSanctumMesh.raycast = () => {};
    this.linkLayer.add(this.ringSanctumMesh);

    this.darkStrongholdGeo.rotateX(-Math.PI * 0.5);
    this.darkStrongholdMesh.name = 'dark_stronghold_rings';
    this.darkStrongholdMesh.count = 0;
    this.darkStrongholdMesh.frustumCulled = false;
    this.darkStrongholdMesh.renderOrder = 4;
    this.darkStrongholdMesh.raycast = () => {};
    this.linkLayer.add(this.darkStrongholdMesh);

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

    this.validTilesGroup.visible = false;
    this.previewLayer.add(this.validTilesGroup);

    this.placementRangeGroup.visible = false;
    this.previewLinkGroup.visible = false;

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

    // Reusable Night Spell target circle reticle
    const spellFillMat = new THREE.MeshBasicMaterial({
      map: this.bloomTex,
      color: new THREE.Color('#F0B64B'),
      transparent: true,
      opacity: 0.24,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    spellFillMat.userData.sharedTexture = true;
    this.spellPreviewFill = new THREE.Mesh(new THREE.CircleGeometry(1.0, 40), spellFillMat);
    this.spellPreviewFill.rotation.x = -Math.PI * 0.5;
    this.spellPreviewFill.position.y = 0.0;
    this.spellPreviewFill.renderOrder = 16;
    this.spellPreviewFill.userData.sharedTexture = true;
    this.spellPreviewFill.raycast = () => {};

    const spellRingMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color('#F0B64B'),
      transparent: true,
      opacity: 0.88,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.spellPreviewRing = new THREE.Mesh(new THREE.RingGeometry(0.93, 1.0, 48), spellRingMat);
    this.spellPreviewRing.rotation.x = -Math.PI * 0.5;
    this.spellPreviewRing.position.y = 0.008;
    this.spellPreviewRing.renderOrder = 17;
    this.spellPreviewRing.raycast = () => {};

    this.spellPreviewGroup.add(this.spellPreviewFill, this.spellPreviewRing);
    this.spellPreviewGroup.visible = false;

    this.previewLayer.add(
      this.ghostGroup,
      this.placementRangeGroup,
      this.previewLinkGroup,
      this.abilityArcGroup,
      this.patrolRangeGroup,
      this.buildingHoverGroup,
      this.moveHoverRing,
      this.spellPreviewGroup
    );

    // Build per-bead fading cream path materials for acorn arcs
    for (let i = 0; i < ACORN_TRAIL_BEADS; i++) {
      const fade = 1 - i / (ACORN_TRAIL_BEADS + 0.6);
      this.pathBeadMats.push(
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
    return getTileTopY(grid, gx, gy);
  }

  private getAnchorWorld(grid: TileNode[][], pos: GridPos): THREE.Vector3 {
    const w = gridToWorld(pos.x, pos.y);
    const tile = isInBounds(pos.x, pos.y) ? grid[pos.y][pos.x] : undefined;
    const baseY = this.getTileTopY(grid, pos.x, pos.y);
    const anchorOffset = tile?.tileId === 'fire' ? 1.05 : 0.92;
    return new THREE.Vector3(w.x, baseY + anchorOffset, w.z);
  }

  private getLinkAnchorWorld(grid: TileNode[][], pos: GridPos): THREE.Vector3 {
    const w = gridToWorld(pos.x, pos.y);
    const baseY = this.getTileTopY(grid, pos.x, pos.y);
    if (grid[pos.y][pos.x].tileId === 'fire') {
      return new THREE.Vector3(
        w.x + FIRE_PROP_OFFSET.x + FIRE_LINK_ANCHOR.x,
        baseY + FIRE_LINK_ANCHOR.y,
        w.z + FIRE_PROP_OFFSET.z + FIRE_LINK_ANCHOR.z
      );
    }
    return new THREE.Vector3(w.x, baseY + LANTERN_LINK_HEIGHT, w.z);
  }

  private makeLinkCurve(from: THREE.Vector3, to: THREE.Vector3): THREE.QuadraticBezierCurve3 {
    const mid = from.clone().lerp(to, 0.5);
    mid.y -= Math.min(0.42, 0.14 + from.distanceTo(to) * 0.11);
    return new THREE.QuadraticBezierCurve3(from, mid, to);
  }

  // ---------------------------------------------------------------------------
  // 1. Catenary String Lights
  // ---------------------------------------------------------------------------

  public updateLinks(links: LightLink[], grid: TileNode[][], simTime: number, nightFactor: number, networkVisible = false): void {
    this.currentGrid = grid;
    this.isNight = nightFactor > 0.4;
    this.ropeMat.opacity = networkVisible ? 0.94 : 0.62;
    this.ropeMat.color.set(networkVisible ? '#A36721' : '#4E3927');
    const activeIds = new Set<string>();
    const prismFlicker = 0.88 + Math.sin(simTime * 8.5) * 0.08 + Math.sin(simTime * 14.3) * 0.04;
    this.prismRopeMat.opacity = Math.min(1, prismFlicker * (0.86 + nightFactor * 0.14));
    this.prismGlowMat.opacity = (0.26 + nightFactor * 0.24) * prismFlicker;
    const hasArcConduitInLoop = grid.some((row) =>
      row.some((t) => t.tileId === 'lantern' && t.pathSpecialId === 'spark_lantern' && t.isConnectedToFire && !t.isPutOut && t.isInLightLoop),
    );
    const loopEdgeIds = hasArcConduitInLoop ? getClosedLoopEdgeIds(links) : null;

    for (const edge of links) {
      activeIds.add(edge.id);
      const isPrism =
        grid[edge.from.y]?.[edge.from.x]?.pathSpecialId === 'prism_post' ||
        grid[edge.to.y]?.[edge.to.x]?.pathSpecialId === 'prism_post' ||
        (!!loopEdgeIds && loopEdgeIds.has(edge.id));
      let vis = this.links.get(edge.id);

      if (vis && ((vis.brokenBuilt && edge.snappedAt === null) || (vis.isPrism !== isPrism && edge.snappedAt === null))) {
        this.disposeLinkVisual(vis);
        vis = undefined;
      }
      if (!vis) {
        const fromW = this.getLinkAnchorWorld(grid, edge.from);
        const toW = this.getLinkAnchorWorld(grid, edge.to);
        const atFire = grid[edge.from.y][edge.from.x].tileId === 'fire' ||
          grid[edge.to.y][edge.to.x].tileId === 'fire';
        vis = this.createLinkVisual(edge, fromW, toW, atFire, isPrism);
        this.links.set(edge.id, vis);
        this.linkLayer.add(vis.group);
      }

      vis.snappedAt = edge.snappedAt;

      if (edge.snappedAt !== null) {
        const snapAge = Math.max(0, simTime - edge.snappedAt);
        if (!vis.brokenBuilt) {
          this.convertLinkToBroken(vis);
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
        const drawCount = Math.max(6, Math.floor(ease * vis.totalIndices));
        vis.group.visible = true;
        vis.ropeMesh.geometry.setDrawRange(0, drawCount);
        if (vis.prismGlowMesh) {
          vis.prismGlowMesh.visible = edge.isLit;
          vis.prismGlowMesh.geometry.setDrawRange(0, drawCount);
        }

        const glowColor = edge.isLit
          ? vis.isPrism
            ? nightFactor > 0.3
              ? '#FF9E2C'
              : '#FFD25A'
            : nightFactor > 0.3
              ? '#FFB85C'
              : '#FFD466'
          : '#6B5B4E';
        vis.bulbMat.color.set(glowColor);
        vis.bulbMat.opacity = edge.isLit ? (networkVisible ? 1 : 0.88 + nightFactor * 0.12) : 0.52;

        const bulbScale = vis.isPrism ? 1.20 : vis.atFire ? 0.92 : 1.05;
        const baseHalo = edge.isLit ? (0.16 + nightFactor * 0.24) * (vis.atFire ? 0.75 : 1) : 0;
        const haloStrength = vis.isPrism && edge.isLit ? Math.min(1, Math.max(0.32, baseHalo * 1.48)) : baseHalo;
        for (let i = 0; i < vis.bulbs.length; i++) {
          const bulbStart = i * 0.08;
          const bt = Math.max(0, Math.min(1, (t - bulbStart) / 0.35));
          const pop = bt < 0.7 ? (bt / 0.7) * 1.2 : 1.2 - ((bt - 0.7) / 0.3) * 0.2;
          const pulse = edge.isLit ? 1 + Math.sin(simTime * (vis.isPrism ? 6.2 : 3.8) + i * 1.1) * (vis.isPrism ? 0.12 : 0.08) : 0.85;
          vis.bulbs[i].scale.setScalar(Math.max(0.01, pop * pulse * bulbScale));

          const halo = vis.bulbHalos[i];
          if (halo) {
            halo.visible = haloStrength > 0.02 && bt > 0.25;
            if (halo.visible) {
              (halo.material as THREE.SpriteMaterial).opacity = haloStrength * Math.min(1, bt * 1.4);
              const hScale = (0.34 + nightFactor * 0.18) * (vis.isPrism ? 1.26 : 1) * pulse * Math.min(1, bt * 1.2) * bulbScale;
              halo.scale.set(hScale, hScale, 1);
            }
          }
        }
      }
    }

    // Remove stale links no longer in simulation list
    for (const [id, vis] of this.links.entries()) {
      if (!activeIds.has(id)) {
        this.disposeLinkVisual(vis);
        this.links.delete(id);
      }
    }

    // Paint subtle warm golden sanctum wash across tiles enclosed by closed lantern loops.
    let ringCount = 0;
    for (let gy = 0; gy < GRID_SIZE; gy++) {
      for (let gx = 0; gx < GRID_SIZE; gx++) {
        if (!grid[gy]?.[gx]?.isInLightLoop) continue;
        const w = gridToWorld(gx, gy);
        const y = this.getTileTopY(grid, gx, gy) + 0.024;
        this.ringSanctumDummy.position.set(w.x, y, w.z);
        const pulse = 1 + Math.sin(simTime * 2.1 + gx * 0.7 + gy * 0.5) * 0.035;
        this.ringSanctumDummy.scale.set(pulse, 1, pulse);
        this.ringSanctumDummy.rotation.set(0, 0, 0);
        this.ringSanctumDummy.updateMatrix();
        this.ringSanctumMesh.setMatrixAt(ringCount++, this.ringSanctumDummy.matrix);
      }
    }
    this.ringSanctumMesh.count = ringCount;
    this.ringSanctumMesh.visible = ringCount > 0;
    if (ringCount > 0) {
      this.ringSanctumMat.opacity = networkVisible ? 0.78 : 0.16 + nightFactor * 0.12;
      this.ringSanctumMesh.instanceMatrix.needsUpdate = true;
    }
  }

  public updateDarkStrongholds(
    landmarks: LandmarkNode[],
    grid: TileNode[][],
    time: number,
    enabled = true
  ): void {
    if (!enabled) {
      this.darkStrongholdMesh.count = 0;
      this.darkStrongholdMesh.visible = false;
      return;
    }
    let count = 0;
    for (let i = 0; i < landmarks.length && count < 16; i++) {
      const lm = landmarks[i];
      if (lm.isLit) continue;
      const w = gridToWorld(lm.gridPos.x, lm.gridPos.y);
      const y = this.getTileTopY(grid, lm.gridPos.x, lm.gridPos.y) + 0.026;
      const pulse = 1 + Math.sin(time * 2.2 + i * 1.7) * 0.06;
      this.darkStrongholdDummy.position.set(w.x, y, w.z);
      this.darkStrongholdDummy.scale.set(pulse, 1, pulse);
      this.darkStrongholdDummy.rotation.set(0, time * 0.14 + i, 0);
      this.darkStrongholdDummy.updateMatrix();
      this.darkStrongholdMesh.setMatrixAt(count++, this.darkStrongholdDummy.matrix);
    }
    this.darkStrongholdMesh.count = count;
    this.darkStrongholdMesh.visible = count > 0;
    if (count > 0) {
      this.darkStrongholdMat.opacity = 0.56 + Math.sin(time * 2.2) * 0.16;
      this.darkStrongholdMesh.instanceMatrix.needsUpdate = true;
    }
  }

  private disposeLinkVisual(vis: LinkVisual): void {
    this.linkLayer.remove(vis.group);
    disposeObject3D(vis.group);
    vis.bulbGeo.dispose();
    vis.bulbMat.dispose();
  }

  private createLinkVisual(
    edge: LightLink,
    fromW: THREE.Vector3,
    toW: THREE.Vector3,
    atFire: boolean,
    isPrism = false
  ): LinkVisual {
    const group = new THREE.Group();
    const curve = this.makeLinkCurve(fromW, toW);
    const ropeGeo = new THREE.TubeGeometry(curve, 18, isPrism ? 0.018 : 0.013, isPrism ? 6 : 5, false);
    const totalIndices = ropeGeo.index ? ropeGeo.index.count : ropeGeo.attributes.position.count;
    const ropeMesh = new THREE.Mesh(ropeGeo, isPrism ? this.prismRopeMat : this.ropeMat);
    ropeMesh.raycast = () => {};
    ropeMesh.userData.sharedMaterial = true;
    group.add(ropeMesh);

    let prismGlowMesh: THREE.Mesh | undefined;
    if (isPrism) {
      const glowGeo = new THREE.TubeGeometry(curve, 18, 0.036, 6, false);
      prismGlowMesh = new THREE.Mesh(glowGeo, this.prismGlowMat);
      prismGlowMesh.raycast = () => {};
      prismGlowMesh.userData.sharedMaterial = true;
      prismGlowMesh.renderOrder = 13;
      group.add(prismGlowMesh);
    }

    const bulbMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(isPrism ? '#FFD25A' : '#FFE39C'),
      transparent: true,
      opacity: 0.95,
    });
    const bulbs: THREE.Mesh[] = [];
    const bulbHalos: THREE.Sprite[] = [];
    const bulbGeo = new THREE.SphereGeometry(0.050, 7, 6);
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
        color: new THREE.Color(isPrism ? '#FF8A24' : '#FFB85C'),
        transparent: true,
        opacity: isPrism ? 0.48 : 0.32,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      haloMat.userData.sharedTexture = true;
      const halo = new THREE.Sprite(haloMat);
      halo.position.set(p.x, p.y - 0.032, p.z);
      halo.scale.set(isPrism ? 0.46 : 0.36, isPrism ? 0.46 : 0.36, 1);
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
      prismGlowMesh,
      isPrism,
      totalIndices,
      bulbGeo,
      bulbs,
      bulbHalos,
      bulbMat,
      atFire,
      fromWorld: fromW.clone(),
      toWorld: toW.clone(),
      createdAt: edge.createdAt,
      snappedAt: edge.snappedAt,
      brokenBuilt: false,
    };
  }

  private convertLinkToBroken(vis: LinkVisual): void {
    vis.brokenBuilt = true;
    vis.ropeMesh.visible = false;
    if (vis.prismGlowMesh) {
      vis.prismGlowMesh.visible = false;
    }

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

    const halfA = new THREE.Mesh(new THREE.TubeGeometry(curveA, 8, 0.012, 5, false), this.ropeMat);
    const halfB = new THREE.Mesh(new THREE.TubeGeometry(curveB, 8, 0.012, 5, false), this.ropeMat);
    halfA.userData.sharedMaterial = true;
    halfB.userData.sharedMaterial = true;
    halfA.raycast = () => {};
    halfB.raycast = () => {};
    vis.group.add(halfA, halfB);
    vis.halfA = halfA;
    vis.halfB = halfB;
  }

  // ---------------------------------------------------------------------------
  // 2. Incoming Wave Preview Paths (Ribbon Dashes + Chevrons, DAY_PHASE)
  // ---------------------------------------------------------------------------

  private waveRouteColor(kind: EnemyKind): string {
    if (kind === 'stoat_boss') return '#8E2B4E';
    if (kind === 'briarback_boss') return '#5B2B78';
    if (kind === 'crow') return '#6F417D';
    return '#B24232';
  }

  private drawTintedBrushTexture(
    ctx: CanvasRenderingContext2D,
    source: CanvasImageSource,
    colorHex: string,
    dx: number,
    dy: number,
    dw: number,
    dh: number,
    alpha: number,
  ): void {
    const tmp = document.createElement('canvas');
    tmp.width = Math.max(1, Math.round(dw));
    tmp.height = Math.max(1, Math.round(dh));
    const tctx = tmp.getContext('2d')!;
    tctx.drawImage(source, 0, 0, tmp.width, tmp.height);
    tctx.globalCompositeOperation = 'source-in';
    tctx.fillStyle = colorHex;
    tctx.fillRect(0, 0, tmp.width, tmp.height);
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.drawImage(tmp, dx, dy);
    ctx.restore();
  }

  private createWaveCountLabel(kind: EnemyKind, count: number): THREE.Sprite {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 128;
    const ctx = canvas.getContext('2d')!;
    ctx.clearRect(0, 0, 256, 128);

    const routeColor = this.waveRouteColor(kind);
    this.drawTintedBrushTexture(ctx, this.routeWashStripTex.image as HTMLCanvasElement, '#F6EEDC', 8, 14, 240, 100, 0.92);
    this.drawTintedBrushTexture(ctx, this.routeDashTexs[0].image as HTMLCanvasElement, '#FBF4E4', 18, 22, 220, 84, 0.82);
    this.drawTintedBrushTexture(ctx, this.routeWashStripTex.image as HTMLCanvasElement, routeColor, 6, 16, 244, 96, 0.28);
    this.drawTintedBrushTexture(ctx, this.routeDashTexs[0].image as HTMLCanvasElement, routeColor, 14, 22, 228, 84, 0.44);
    this.drawTintedBrushTexture(ctx, this.routeDashTexs[2].image as HTMLCanvasElement, routeColor, 24, 28, 208, 72, 0.24);

    ctx.font = 'bold 72px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = 'rgba(251, 243, 226, 0.94)';
    ctx.lineWidth = 10;
    ctx.strokeText(`×${count}`, 128, 66, 200);
    ctx.fillStyle = '#33221C';
    ctx.fillText(`×${count}`, 128, 66, 200);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.minFilter = THREE.LinearFilter;
    const marker = new THREE.Sprite(new THREE.SpriteMaterial({
      map: texture, transparent: true, opacity: 0.98, depthTest: false, depthWrite: false,
    }));
    marker.scale.set(1.42, 0.71, 1);
    marker.renderOrder = 20;
    marker.userData.enemyKind = kind;
    return marker;
  }

  public getWavePreviewFigures(): WavePreviewFigure[] {
    return this.wavePreviewFigures;
  }

  public getWavePreviewSerial(): number {
    return this.wavePreviewSerial;
  }

  public addWavePreviewHitBox(hitBox: THREE.Object3D): void {
    this.wavePreviewHitBoxes.push(hitBox);
  }

  public updateDormantPathheads(
    heads: { pos: GridPos; activatesOnDay: number }[],
    grid: TileNode[][],
    visible: boolean,
    time: number
  ): void {
    this.dormantLayer.visible = visible && heads.length > 0;
    if (!this.dormantLayer.visible) return;
    const key = heads.map((h) => `${h.pos.x},${h.pos.y}:${h.activatesOnDay}`).join(';');
    if (key !== this.lastDormantKey) {
      this.lastDormantKey = key;
      this.clearGroup(this.dormantLayer);
      for (const h of heads) {
        const isLate = h.activatesOnDay >= 7;
        const canvas = document.createElement('canvas');
        canvas.width = isLate ? 320 : 256;
        canvas.height = isLate ? 104 : 96;
        const ctx = canvas.getContext('2d')!;
        const w = canvas.width;
        const hh = canvas.height;
        const drawRoundRect = (rx: number, ry: number, rw: number, rh: number, rad: number) => {
          ctx.beginPath();
          ctx.moveTo(rx + rad, ry);
          ctx.lineTo(rx + rw - rad, ry);
          ctx.quadraticCurveTo(rx + rw, ry, rx + rw, ry + rad);
          ctx.lineTo(rx + rw, ry + rh - rad);
          ctx.quadraticCurveTo(rx + rw, ry + rh, rx + rw - rad, ry + rh);
          ctx.lineTo(rx + rad, ry + rh);
          ctx.quadraticCurveTo(rx, ry + rh, rx, ry + rh - rad);
          ctx.lineTo(rx, ry + rad);
          ctx.quadraticCurveTo(rx, ry, rx + rad, ry);
          ctx.closePath();
        };

        if (isLate) {
          // Deep-ochre & slate double-dashed parchment tag for Day 7+ dormant pathheads (e.g. Third Path).
          ctx.fillStyle = 'rgba(243, 233, 211, 0.96)';
          drawRoundRect(14, 12, w - 28, hh - 24, 17);
          ctx.fill();
          ctx.strokeStyle = 'rgba(69, 76, 86, 0.92)';
          ctx.lineWidth = 4;
          ctx.setLineDash([12, 6]);
          ctx.stroke();

          ctx.strokeStyle = 'rgba(148, 101, 44, 0.88)';
          ctx.lineWidth = 2.4;
          ctx.setLineDash([7, 6]);
          drawRoundRect(22, 20, w - 44, hh - 40, 12);
          ctx.stroke();
          ctx.setLineDash([]);

          ctx.font = 'bold 31px Georgia, serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillStyle = '#3f454e';
          ctx.fillText(`Day ${h.activatesOnDay} · Path 3`, 184, 53);

          // Small slate-ochre sealed eye glyph matching Day 4 icon language
          ctx.beginPath();
          ctx.strokeStyle = '#7e5928';
          ctx.lineWidth = 4.5;
          ctx.moveTo(36, 43); ctx.quadraticCurveTo(54, 65, 72, 43);
          ctx.moveTo(41, 49); ctx.lineTo(35, 55);
          ctx.moveTo(54, 54); ctx.lineTo(54, 64);
          ctx.moveTo(67, 49); ctx.lineTo(73, 55);
          ctx.stroke();
        } else {
          // Rounded parchment tag with dashed sepia border so it reads clearly on unlit ink terrain.
          ctx.fillStyle = 'rgba(246, 236, 214, 0.94)';
          ctx.strokeStyle = 'rgba(104, 76, 52, 0.85)';
          ctx.lineWidth = 4;
          ctx.setLineDash([10, 7]);
          drawRoundRect(20, 14, 216, 68, 16);
          ctx.fill();
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.font = 'bold 38px Georgia, serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillStyle = '#4f3827';
          ctx.fillText(`Day ${h.activatesOnDay}`, 154, 49);
          ctx.beginPath();
          ctx.strokeStyle = '#4f3827';
          ctx.lineWidth = 5;
          ctx.moveTo(39, 39); ctx.quadraticCurveTo(59, 62, 80, 39);
          ctx.moveTo(44, 45); ctx.lineTo(38, 51);
          ctx.moveTo(59, 50); ctx.lineTo(59, 60);
          ctx.moveTo(74, 45); ctx.lineTo(80, 51);
          ctx.stroke();
        }

        const tex = new THREE.CanvasTexture(canvas);
        tex.colorSpace = THREE.SRGBColorSpace;
        const mat = new THREE.SpriteMaterial({
          map: tex,
          transparent: true,
          depthTest: false,
          depthWrite: false,
        });
        const sprite = new THREE.Sprite(mat);
        const tipW = gridToWorld(h.pos.x, h.pos.y);
        // Hover cleanly right above the closed dormant arch—no speculative edge route yet.
        const baseY = this.getTileTopY(grid, h.pos.x, h.pos.y) + 1.24;
        sprite.position.set(tipW.x, baseY, tipW.z);
        sprite.scale.set(isLate ? 1.82 : 1.42, isLate ? 0.59 : 0.53, 1);
        sprite.userData.baseY = baseY;
        sprite.renderOrder = 22;
        this.dormantLayer.add(sprite);
      }
    }
    // Gentle idle bob
    this.dormantLayer.children.forEach((child, idx) => {
      if (!(child instanceof THREE.Sprite)) return;
      const baseY = (child.userData.baseY as number | undefined) ?? child.position.y;
      child.position.y = baseY + Math.sin(time * 2.1 + idx) * 0.035;
    });
  }

  public hitWavePreview(raycaster: THREE.Raycaster): EnemyKind | null {
    if (!this.waveLayer.visible) return null;
    const hit = raycaster.intersectObjects(this.wavePreviewHitBoxes, false)[0];
    return (hit?.object.userData.enemyKind as EnemyKind | undefined) ?? null;
  }

  public updateWavePreviews(
    plan: WavePlan,
    grid: TileNode[][],
    visible: boolean,
    time: number,
    anchorToSpawnTile = false,
    revealedDormantPathIndices: readonly number[] = []
  ): void {
    this.waveLayer.visible = visible;
    if (!visible) {
      this.wavePreviewFigures = [];
      this.wavePlanKey = '';
      return;
    }

    const revealedKey = revealedDormantPathIndices.join(',');
    const key = `${anchorToSpawnTile ? 1 : 0}|${revealedKey}|${plan.day}|${plan.groups
      .map((g) => {
        const counts = Object.entries(g.enemyCounts)
          .map(([k, v]) => `${k}:${v}`)
          .join(',');
        const paths = Object.entries(g.previewPaths)
          .map(([k, pts]) => `${k}=${(pts ?? []).map((p) => `${p.x}.${p.y}`).join('-')}`)
          .join(',');
        return `${g.spawnTile.x},${g.spawnTile.y}:${g.dormantUntilDay ?? ''}:${counts}:${paths}`;
      })
      .join(';')}`;

    if (key !== this.wavePlanKey) {
      this.wavePlanKey = key;
      this.clearGroup(this.waveLayer);
      this.wavePreviewHitBoxes = [];
      this.wavePreviewFigures = [];
      this.wavePreviewSerial++;
      this.waveRibbonMats = [];
      this.waveRibbonMeta = [];
      this.waveChevrons = [];
      this.activeEdgeBadgeAnchors = [];

      for (const grp of plan.groups) {
        const isDormant = grp.dormantUntilDay !== undefined;
        const isRevealedDormant =
          isDormant &&
          grp.pathIndex !== undefined &&
          revealedDormantPathIndices.includes(grp.pathIndex);
        if (isDormant && !isRevealedDormant) continue;

        const spawnW = gridToWorld(grp.spawnTile.x, grp.spawnTile.y);
        const edgeOutward = {
          north: new THREE.Vector3(0, 0, -1),
          south: new THREE.Vector3(0, 0, 1),
          east: new THREE.Vector3(1, 0, 0),
          west: new THREE.Vector3(-1, 0, 0),
        }[grp.edge];
        const entries = isDormant
          ? []
          : Object.entries(grp.enemyCounts)
              .filter(([, count]) => (count ?? 0) > 0)
              .map(([kind, count]) => ({ kind: kind as EnemyKind, count: count ?? 0 }));
        const isGroundGroup = entries.some((e) => e.kind !== 'crow');
        const tipAnchor = anchorToSpawnTile && isGroundGroup;
        let markerOutward = edgeOutward;
        let badgeBase = new THREE.Vector3(spawnW.x, 0, spawnW.z).addScaledVector(
          edgeOutward,
          anchorToSpawnTile ? 0.36 : 3.4,
        );
        if (tipAnchor) {
          const refPath = Object.entries(grp.previewPaths).find(([k, pts]) => k !== 'crow' && pts && pts.length >= 2)?.[1];
          const dx = refPath ? refPath[0].x - refPath[1].x : 0;
          const dy = refPath ? refPath[0].y - refPath[1].y : 0;
          const anchor = resolvePathBadgeAnchor(grp.spawnTile, dx, dy, grid);
          const { pos: edgePos, normal, offset } = anchor;
          const edgeW = gridToWorld(edgePos.x, edgePos.y);
          markerOutward = normal;
          badgeBase = new THREE.Vector3(edgeW.x, 0, edgeW.z).addScaledVector(normal, offset);
          const originBase = badgeBase.clone();
          const tangent = new THREE.Vector3(-normal.z, 0, normal.x);
          for (const shift of [0, 1.9, -1.9, 3.8, -3.8]) {
            const cand = originBase.clone().addScaledVector(tangent, shift);
            const g = worldToGrid(cand.x, cand.z);
            const tile = grid[g.y]?.[g.x];
            const mid = originBase.clone().lerp(cand, 0.5);
            const midG = worldToGrid(mid.x, mid.z);
            const midTile = grid[midG.y]?.[midG.x];
            const blockedSpot = Boolean(
              shift !== 0 && (
                (tile && (tile.terrain === 'creek' || tile.isCliff))
                || (midTile && (midTile.terrain === 'creek' || midTile.isCliff))
              ),
            );
            const crowded = this.activeEdgeBadgeAnchors.some((a) => Math.hypot(a.pos.x - cand.x, a.pos.z - cand.z) < 1.85);
            if (!crowded && !blockedSpot) {
              badgeBase = cand;
              break;
            }
          }
        }
        if (!isDormant) {
          this.activeEdgeBadgeAnchors.push({ pos: badgeBase.clone(), normal: markerOutward.clone() });
        }
        const sideways = new THREE.Vector3(-markerOutward.z, 0, markerOutward.x);
        entries.forEach((entry, index) => {
          const offset = (index - (entries.length - 1) / 2) * 1.7;
          const figureX = badgeBase.x + sideways.x * offset;
          const figureZ = badgeBase.z + sideways.z * offset;
          this.wavePreviewFigures.push({
            kind: entry.kind,
            count: entry.count,
            x: figureX,
            z: figureZ,
            facingAngle: Math.atan2(-markerOutward.x, -markerOutward.z),
          });
          const marker = this.createWaveCountLabel(entry.kind, entry.count);
          const labelY =
            entry.kind === 'briarback_boss'
              ? 2.40
              : entry.kind === 'crow'
                ? 1.92
                : entry.kind === 'stoat_boss'
                  ? 1.80
                  : entry.kind === 'stoat'
                    ? 1.42
                    : 1.24;
          marker.position.set(figureX, labelY, figureZ);
          this.waveLayer.add(marker);
          this.wavePreviewHitBoxes.push(marker);
        });

        // Flowing dry-brush watercolor paths per enemy kind, extending out into the woods
        const kinds = Object.keys(grp.previewPaths) as Array<keyof typeof grp.previewPaths>;
        for (let kIdx = 0; kIdx < kinds.length; kIdx++) {
          const kind = kinds[kIdx];
          const path = grp.previewPaths[kind];
          if (!path || path.length < 2) continue;

          const isCrow = kind === 'crow';
          const isBoss = kind === 'stoat_boss' || kind === 'briarback_boss';
          const pts: THREE.Vector3[] = [];
          for (let idx = 0; idx < path.length; idx++) {
            const p = path[idx];
            const w = gridToWorld(p.x, p.y);
            if (isCrow) {
              const t = idx / (path.length - 1);
              pts.push(new THREE.Vector3(w.x, 0.92 + Math.sin(t * Math.PI) * 0.34, w.z));
              continue;
            }
            const tile = isInBounds(p.x, p.y) ? grid[p.y][p.x] : undefined;
            if (tile?.tileId === 'bridge') {
              // Pin entry, arch crest, and exit along the bridge's actual span axis so
              // the route crosses cleanly over the wooden planks instead of clipping the railing.
              const rotY = getBridgeRotationY(p.x, p.y, grid);
              // Bridge deck spans local X; after rotation.y = rotY, local +X maps to (cos(rotY), 0, -sin(rotY))
              let ax = Math.cos(rotY);
              let az = -Math.sin(rotY);
              const prev = idx > 0 ? gridToWorld(path[idx - 1].x, path[idx - 1].y) : null;
              const next = idx < path.length - 1 ? gridToWorld(path[idx + 1].x, path[idx + 1].y) : null;
              const refDx = next && prev ? next.x - prev.x : next ? next.x - w.x : prev ? w.x - prev.x : 1;
              const refDz = next && prev ? next.z - prev.z : next ? next.z - w.z : prev ? w.z - prev.z : 0;
              if (ax * refDx + az * refDz < 0) {
                ax = -ax;
                az = -az;
              }
              const deckHalf = 0.50;
              const bankY = 0.125 + (isBoss ? 0.08 : 0.065);
              const crestY = this.getTileTopY(grid, p.x, p.y) + (isBoss ? 0.08 : 0.065);
              pts.push(new THREE.Vector3(w.x - ax * deckHalf, bankY, w.z - az * deckHalf));
              pts.push(new THREE.Vector3(w.x, crestY, w.z));
              pts.push(new THREE.Vector3(w.x + ax * deckHalf, bankY, w.z + az * deckHalf));
            } else {
              const y = this.getTileTopY(grid, p.x, p.y) + (isBoss ? 0.08 : 0.065);
              pts.push(new THREE.Vector3(w.x, y, w.z));
            }
          }

          // Flow the watercolor brush straight from the edge badge through the arch into the path.
          if (anchorToSpawnTile && !isCrow) {
            const p0 = pts[0];
            const p1 = pts[1];
            const dx = p0.x - p1.x;
            const dz = p0.z - p1.z;
            const len = Math.hypot(dx, dz);
            const tipDir = len > 0.01 ? new THREE.Vector3(dx / len, 0, dz / len) : markerOutward;
            if (isDormant) {
              pts.unshift(p0.clone().addScaledVector(tipDir, 0.35));
            } else {
              const badgePt = new THREE.Vector3(badgeBase.x, p0.y, badgeBase.z);
              const distToBadge = p0.distanceTo(badgePt);
              if (distToBadge > 0.55) {
                const archPt = p0.clone().addScaledVector(tipDir, 0.24);
                const midPt = badgePt.clone().lerp(archPt, 0.5);
                midPt.y = p0.y;
                pts.unshift(archPt);
                pts.unshift(midPt);
                pts.unshift(badgePt);
              } else {
                pts.unshift(p0.clone().addScaledVector(tipDir, 0.35));
              }
            }
          } else {
            const entrance = pts[0].clone();
            pts.unshift(entrance.clone().addScaledVector(edgeOutward, 1.4));
            pts.unshift(entrance.clone().addScaledVector(edgeOutward, 3.4));
          }

          const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal', 0.5);
          const totalLen = Math.max(0.5, curve.getLength());
          const isLateDormant = isDormant && (grp.dormantUntilDay ?? 4) >= 7;
          const litColor = new THREE.Color(
            isDormant
              ? isLateDormant
                ? '#4A5157'
                : '#6A6157'
              : this.waveRouteColor(kind)
          );
          // Secondary wet-on-wet bleed color echoing the clearing's warm ochre / cool teal wash
          const bleedColor = new THREE.Color(
            isDormant
              ? isLateDormant
                ? '#6F777E'
                : '#8C8276'
              : isBoss
                ? kind === 'stoat_boss'
                  ? '#B9874E'
                  : '#3E6E80'
                : isCrow
                  ? '#458394'
                  : '#CE9A52'
          );
          const dormantOpacityScale = isDormant ? 0.62 : 1.0;
          const seedBase = grp.spawnTile.x * 3.7 + grp.spawnTile.y * 1.9 + kIdx * 5.3;

          const ribbonW = isBoss ? 0.50 : isCrow ? 0.36 : 0.43;
          const ribbonSegs = Math.max(22, Math.round(totalLen * 6.0));
          // Outer translucent wet-on-wet watercolor bleed halo slightly offset sideways
          const bleedGeo = buildPathRibbonGeometry(curve, ribbonW * 1.56, ribbonSegs, seedBase + 11.7);
          const bleedMat = new THREE.MeshBasicMaterial({
            map: this.routeWashStripTex,
            color: bleedColor,
            transparent: true,
            opacity: (isBoss ? 0.19 : isCrow ? 0.17 : 0.19) * dormantOpacityScale,
            side: THREE.DoubleSide,
            depthWrite: false,
          });
          bleedMat.userData.sharedTexture = true;
          const bleedMesh = new THREE.Mesh(bleedGeo, bleedMat);
          bleedMesh.position.set(isCrow ? -0.05 : 0.04, -0.011, isCrow ? 0.03 : -0.02);
          bleedMesh.userData.sharedTexture = true;
          bleedMesh.renderOrder = isCrow ? 7 : 6;
          bleedMesh.raycast = () => {};
          this.waveLayer.add(bleedMesh);

          const ribbonGeo = buildPathRibbonGeometry(curve, ribbonW, ribbonSegs, seedBase);
          const ribbonMat = new THREE.MeshBasicMaterial({
            map: this.routeWashStripTex,
            color: litColor,
            transparent: true,
            opacity: (isBoss ? 0.27 : isCrow ? 0.21 : 0.24) * dormantOpacityScale,
            side: THREE.DoubleSide,
            depthWrite: false,
          });
          ribbonMat.userData.sharedTexture = true;
          const ribbonMesh = new THREE.Mesh(ribbonGeo, ribbonMat);
          ribbonMesh.position.y = -0.008;
          ribbonMesh.userData.sharedTexture = true;
          ribbonMesh.renderOrder = isCrow ? 8 : 7;
          ribbonMesh.raycast = () => {};
          this.waveLayer.add(ribbonMesh);

          // Longer, curve-conforming static mop-brush strokes that bend smoothly around corners
          let prng = Math.floor(Math.abs(seedBase * 997)) + 131;
          const rand = () => {
            prng = (prng * 1664525 + 1013904223) >>> 0;
            return prng / 4294967296;
          };

          const baseW = isBoss ? 0.40 : isCrow ? 0.30 : 0.35;
          const baseLen = isBoss ? 1.72 : isCrow ? 1.48 : 1.62;
          const maxLat = isCrow ? 0.06 : 0.085;

          let dist = rand() * 0.14;
          let strokeIdx = 0;
          let prevLat = (rand() - 0.5) * maxLat;
          while (dist < totalLen - 0.25) {
            const strokeLen = Math.min(totalLen - dist, baseLen * (0.78 + rand() * 0.46));
            const dStart = dist;
            const dEnd = dist + strokeLen;
            const latStart = prevLat * 0.6 + (rand() - 0.5) * maxLat * 0.55;
            const latEnd = (rand() - 0.5) * maxLat;
            prevLat = latEnd;

            const segs = Math.max(8, Math.round(strokeLen * 10));
            const wScale = 0.84 + rand() * 0.38;
            const texIdx = Math.floor(rand() * this.routeDashTexs.length);
            const dashTex = this.routeDashTexs[texIdx];
            // Translucent strokes let overlapping routes and washes mingle like wet pigment.
            const baseOpacity = (isBoss ? 0.53 : isCrow ? 0.43 : 0.50) * dormantOpacityScale;
            const opacity = baseOpacity * (0.76 + rand() * 0.24);

            const fillMat = new THREE.MeshBasicMaterial({
              map: dashTex,
              color: litColor,
              transparent: true,
              opacity,
              side: THREE.DoubleSide,
              depthWrite: false,
            });
            fillMat.userData.sharedTexture = true;

            const dashGeo = buildCurvedStrokeGeometry(
              curve,
              dStart,
              dEnd,
              totalLen,
              baseW * wScale,
              segs,
              latStart,
              latEnd
            );
            const dashMesh = new THREE.Mesh(dashGeo, fillMat);
            dashMesh.position.y = (strokeIdx % 2) * 0.0025;
            dashMesh.userData.sharedTexture = true;
            dashMesh.renderOrder = isCrow ? 10 : 9;
            dashMesh.raycast = () => {};
            this.waveLayer.add(dashMesh);
            this.waveRibbonMats.push(fillMat);
            this.waveRibbonMeta.push({ mesh: dashMesh, pathT: (dStart + dEnd) * 0.5 / totalLen, isCrow, isBoss });

            // Overlap the translucent ends so neighboring dabs blend into a continuous wash.
            dist += strokeLen * (0.62 + rand() * 0.18);
            strokeIdx++;
          }
        }
      }
    }

    // Static painted routes (no animation)
  }

  // ---------------------------------------------------------------------------
  // 3. Tile Placement Ghost, Radius Ring, Preview Links & Ability Arcs
  // ---------------------------------------------------------------------------

  public updateValidTilesOverlay(
    validTiles: GridPos[],
    linkTiles: GridPos[],
    grid: TileNode[][],
    _time: number,
    visible: boolean
  ): void {
    this.validTilesGroup.visible = visible && validTiles.length > 0;
    if (!this.validTilesGroup.visible) return;

    const usefulTiles = new Set(linkTiles.map(({ x, y }) => `${x},${y}`));
    const marks = validTiles.map(({ x, y }) => {
      const useful = usefulTiles.has(`${x},${y}`);
      const powered = grid[y][x].isConnectedToFire;
      return { x, y, materialIndex: grid[y][x].terrain === 'creek' ? 4 : Number(powered) + 2 * Number(useful) };
    });
    const key = marks.map(({ x, y, materialIndex }) => `${x},${y}:${materialIndex}`).join('|');
    if (key === this.lastValidKey) return;
    this.lastValidKey = key;
    this.validTilesGroup.clear();

    for (const { x, y, materialIndex } of marks) {
      const w = gridToWorld(x, y);
      const mark = new THREE.Mesh(this.validTileGeo, this.placementMarkMaterials[materialIndex]);
      mark.rotation.x = -Math.PI * 0.5;
      mark.position.set(w.x, this.getTileTopY(grid, x, y) + 0.07, w.z);
      mark.renderOrder = 11;
      mark.userData.sharedGeometry = true;
      mark.userData.sharedMaterial = true;
      mark.raycast = () => {};
      this.validTilesGroup.add(mark);
    }
  }

  private addLanternPreviewLink(curve: THREE.QuadraticBezierCurve3, isLandmark: boolean): void {
    const washMat = new THREE.MeshBasicMaterial({
      map: this.routeWashStripTex,
      color: isLandmark ? '#B67524' : '#527D43',
      transparent: true,
      opacity: isLandmark ? 1 : 0.9,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    washMat.userData.sharedTexture = true;

    const width = isLandmark ? 0.185 : 0.155;
    const wash = new THREE.Mesh(buildPathRibbonGeometry(curve, width, 24, 1.3), washMat);
    wash.renderOrder = 21;
    wash.raycast = () => {};

    const inkMat = new THREE.MeshBasicMaterial({
      map: this.routeDashTexs[1],
      color: isLandmark ? '#704318' : '#344F2F',
      transparent: true,
      opacity: isLandmark ? 0.9 : 0.76,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    inkMat.userData.sharedTexture = true;
    const length = curve.getLength();
    const ink = new THREE.Mesh(
      buildCurvedStrokeGeometry(curve, 0, length, length, width * 0.45, 24, -0.008, 0.008),
      inkMat
    );
    ink.renderOrder = 22;
    ink.raycast = () => {};
    this.previewLinkGroup.add(wash, ink);
  }

  public updatePlacementPreview(
    pos: GridPos | null,
    cardTileId: CardTileKind | null,
    valid: boolean,
    willAutoBridge: boolean,
    grid: TileNode[][],
    time: number,
    linkRange = LINK_RANGE,
    previewLinks?: { neighborPositions: GridPos[]; wouldLightLandmarks: string[]; loopEdges?: LightLink[] },
    landmarks?: LandmarkNode[],
    lanternRadius = LANTERN_LIGHT_RADIUS,
    keeper: KeeperId = 'badger'
  ): void {
    if (!pos || !cardTileId || !isInBounds(pos.x, pos.y)) {
      this.ghostGroup.visible = false;
      this.placementRangeGroup.visible = false;
      this.previewLinkGroup.visible = false;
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

    const lanternLinks = valid && (cardTileId === 'lantern' || (cardTileId === 'path' && previewLinks?.neighborPositions.length))
      ? previewLinks ?? previewPlacementLinks(grid, landmarks ?? [], pos, cardTileId, linkRange)
      : null;
    const lmKey = lanternLinks?.wouldLightLandmarks.join(',') ?? '';
    const neighborKey = lanternLinks?.neighborPositions.map(({ x, y }) => `${x},${y}`).join(';') ?? '';
    let comboKey = '';
    const comboTargets: Array<{ pos: GridPos; color: string }> = [];
    if (valid && cardTileId === 'beehive') {
      for (let y = Math.max(0, pos.y - 1); y <= Math.min(GRID_SIZE - 1, pos.y + 1); y++) {
        for (let x = Math.max(0, pos.x - 1); x <= Math.min(GRID_SIZE - 1, pos.x + 1); x++) {
          if (x === pos.x && y === pos.y) continue;
          if (grid[y][x].tileId === 'berry_patch') {
            comboTargets.push({ pos: { x, y }, color: '#D97218' });
          }
        }
      }
      if (comboTargets.length > 0) comboKey = `bh${comboTargets.map((t) => `${t.pos.x},${t.pos.y}`).join(';')}`;
    } else if (valid && cardTileId === 'berry_patch') {
      for (const d of CARDINAL_DIRS) {
        const nx = pos.x + d.x;
        const ny = pos.y + d.y;
        if (!isInBounds(nx, ny)) continue;
        const neighbor = grid[ny][nx];
        if (neighbor.terrain === 'creek' || neighbor.tileId === 'bridge') {
          comboTargets.push({ pos: { x: nx, y: ny }, color: '#248399' });
        }
      }
      if (comboTargets.length > 0) comboKey = `bp${comboTargets.map((t) => `${t.pos.x},${t.pos.y}`).join(';')}`;
    }

    const key = `${pos.x},${pos.y}|${cardTileId}|${valid ? 1 : 0}|${willAutoBridge ? 1 : 0}|${linkRange.toFixed(2)}|${lanternRadius.toFixed(2)}|${lmKey}|${neighborKey}|${comboKey}`;
    if (key !== this.lastPreviewKey) {
      this.lastPreviewKey = key;
      this.previewPulseMats = [];
      this.clearGroup(this.placementRangeGroup);
      this.clearGroup(this.previewLinkGroup);

      const radius = cardTileId === 'lantern' ? lanternRadius
        : cardTileId === 'beehive' ? BEEHIVE_RANGE
        : cardTileId === 'acorn_tower' ? getTowerRange(grid[pos.y][pos.x].elevation, keeper)
        : 0;
      if (radius > 0) {
        this.addGroundPaint(this.placementRangeGroup, grid, pos, radius, valid ? selectionPaint : '#F68F84');
      }

      // Pulsing thick combo link arcs (Beehive↔Berry Patch, Berry Patch↔Creek, Tower↔Fire/Oak)
      if (valid && comboTargets.length > 0) {
        const fromW = this.getAnchorWorld(grid, pos);
        for (const ct of comboTargets) {
          const toW = this.getAnchorWorld(grid, ct.pos);
          const mid = fromW.clone().lerp(toW, 0.5);
          mid.y += 0.72;
          const curve = new THREE.QuadraticBezierCurve3(fromW, mid, toW);
          const tubeGeo = new THREE.TubeGeometry(curve, 18, 0.038, 6, false);
          const pulseMat = new THREE.MeshBasicMaterial({
            color: new THREE.Color(ct.color),
            transparent: true,
            opacity: 0.95,
            depthTest: false,
            depthWrite: false,
          });
          const arcMesh = new THREE.Mesh(tubeGeo, pulseMat);
          arcMesh.renderOrder = 20;
          arcMesh.raycast = () => {};
          this.previewLinkGroup.add(arcMesh);
          this.previewPulseMats.push(pulseMat);
        }
      }

      // Preview catenary link arcs & Landmark link lines for valid Lantern placement
      if (lanternLinks) {
        const fromW = this.getLinkAnchorWorld(grid, pos);
        const closesLoop = Boolean(previewLinks?.loopEdges?.length);
        for (const edge of previewLinks?.loopEdges ?? []) {
          if ((edge.from.x === pos.x && edge.from.y === pos.y) || (edge.to.x === pos.x && edge.to.y === pos.y)) continue;
          const a = this.getLinkAnchorWorld(grid, edge.from);
          const b = this.getLinkAnchorWorld(grid, edge.to);
          this.addLanternPreviewLink(this.makeLinkCurve(a, b), true);
        }
        for (const tPos of lanternLinks.neighborPositions) {
          const toW = this.getLinkAnchorWorld(grid, tPos);
          this.addLanternPreviewLink(this.makeLinkCurve(fromW, toW), closesLoop);
        }

        // Golden links identify dormant landmarks the previewed post would light.
        if (lanternLinks.wouldLightLandmarks.length && landmarks?.length) {
          const lmNames = new Set(lanternLinks.wouldLightLandmarks);
          for (const lm of landmarks) {
            if (lm.isLit || !lmNames.has(lm.name)) continue;
            const toW = this.getAnchorWorld(grid, lm.gridPos);
            const mid = fromW.clone().lerp(toW, 0.5);
            mid.y += 0.75;
            const curve = new THREE.QuadraticBezierCurve3(fromW, mid, toW);
            this.addLanternPreviewLink(curve, true);
          }
        }
      }
    }

    for (const pm of this.previewPulseMats) {
      pm.opacity = 0.6 + 0.4 * Math.sin(time * 7.5);
    }

    this.placementRangeGroup.visible = this.placementRangeGroup.children.length > 0;

    this.previewLinkGroup.visible = this.previewLinkGroup.children.length > 0;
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

  private findNearestPutOutLantern(
    from: { x: number; y: number },
    grid: TileNode[][]
  ): GridPos | null {
    let best: GridPos | null = null;
    let bestDist = Infinity;
    for (let y = 0; y < grid.length; y++) {
      const row = grid[y];
      for (let x = 0; x < row.length; x++) {
        const tile = row[x];
        if (tile.tileId === 'lantern' && tile.isPutOut) {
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

  private addGroundPaint(
    parent: THREE.Group,
    grid: TileNode[][],
    pos: GridPos,
    radius: number,
    color: string,
    footprint = false,
  ): void {
    const center = gridToWorld(pos.x, pos.y);
    const extent = (radius + 0.25) * (footprint ? 1.2 : 1);
    const halfTile = TILE_SIZE / 2;
    const span = extent / TILE_SIZE + 0.5;
    const positions: number[] = [];
    const indices: number[] = [];
    // Lay each patch at the surface of its tile. The shader samples the same
    // ground coordinates across patches, even where elevations step.
    for (let y = Math.max(0, Math.ceil(pos.y - span)); y <= Math.min(grid.length - 1, Math.floor(pos.y + span)); y++) {
      for (let x = Math.max(0, Math.ceil(pos.x - span)); x <= Math.min(grid[y].length - 1, Math.floor(pos.x + span)); x++) {
        const world = gridToWorld(x, y);
        const left = Math.max(-extent, world.x - center.x - halfTile);
        const right = Math.min(extent, world.x - center.x + halfTile);
        const top = Math.max(-extent, world.z - center.z - halfTile);
        const bottom = Math.min(extent, world.z - center.z + halfTile);
        const elevation = this.getTileTopY(grid, x, y) + 0.047;
        const first = positions.length / 3;
        positions.push(left, elevation, top, left, elevation, bottom,
                       right, elevation, bottom, right, elevation, top);
        indices.push(first, first + 1, first + 2, first, first + 2, first + 3);
      }
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setIndex(indices);
    const mark = createWatercolorIndicator(geometry, radius, color, footprint);
    mark.position.set(center.x, 0, center.z);
    parent.add(mark);
  }

  public updateBuildingHover(pos: GridPos | null, grid: TileNode[][], keeper: KeeperId = 'badger'): void {
    const tile = pos ? grid[pos.y]?.[pos.x] : undefined;
    const clearance = structureClearance(tile);
    if (!pos || !tile || clearance === 0) {
      this.buildingHoverGroup.visible = false;
      return;
    }

    const radius = tile.tileId === 'acorn_tower' ? getTowerRange(tile.elevation, keeper)
      : tile.tileId === 'beehive' ? BEEHIVE_RANGE
      : tile.landmarkId === 'hollow_oak' ? OAK_RANGE
      : tile.landmarkId === 'sunken_bell' ? SHRINE_STUN_RADIUS
      : tile.tileId === 'lantern' ? LANTERN_LIGHT_RADIUS
      : 0;
    const key = `${pos.x},${pos.y}|${clearance}|${radius}`;
    if (key !== this.lastBuildingHoverKey || !this.buildingHoverGroup.visible) {
      this.lastBuildingHoverKey = key;
      this.clearGroup(this.buildingHoverGroup);
      if (radius > 0) this.addGroundPaint(this.buildingHoverGroup, grid, pos, radius, selectionPaint);
      this.addGroundPaint(this.buildingHoverGroup, grid, pos, clearance * 0.78, selectionPaint, true);
    }
    this.buildingHoverGroup.visible = true;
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
    const nearestPutOut =
      squad.species === 'hare' ? this.findNearestPutOutLantern(squad.pos, grid) : null;
    const putOutKey = nearestPutOut ? `${nearestPutOut.x},${nearestPutOut.y}` : 'none';
    const key = `${squad.id}|${squad.species}|${sqX},${sqY}|${hoverKey}|${putOutKey}`;

    if (key !== this.lastAbilityKey) {
      this.lastAbilityKey = key;
      this.clearGroup(this.abilityArcGroup);

      const sqW = gridToWorld(squad.pos.x, squad.pos.y);
      const sqYTop = this.getTileTopY(grid, Math.round(squad.pos.x), Math.round(squad.pos.y));
      const hasHover = Boolean(hoveredTile && isInBounds(hoveredTile.x, hoveredTile.y));

      if (squad.species === 'badger') {
        this.addGroundPaint(this.abilityArcGroup, grid, squad.pos, 1.25, selectionPaint);
      } else if (squad.species === 'squirrel') {
        this.addGroundPaint(this.abilityArcGroup, grid, squad.pos, ACORN_VOLLEY_RANGE, selectionPaint);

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
        this.addGroundPaint(this.abilityArcGroup, grid, squad.pos, hareRange, selectionPaint);

        // Dashed golden line to nearest putOut lantern when one exists
        if (nearestPutOut) {
          const lnW = gridToWorld(nearestPutOut.x, nearestPutOut.y);
          const lnY = this.getTileTopY(grid, nearestPutOut.x, nearestPutOut.y);
          const lFrom = new THREE.Vector3(sqW.x, sqYTop + 0.32, sqW.z);
          const lTo = new THREE.Vector3(lnW.x, lnY + 0.42, lnW.z);
          const lMid = lFrom.clone().lerp(lTo, 0.5);
          lMid.y += 0.42;
          const lCurve = new THREE.QuadraticBezierCurve3(lFrom, lMid, lTo);
          const putOutLine = new THREE.Line(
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
          putOutLine.computeLineDistances();
          putOutLine.raycast = () => {};
          this.abilityArcGroup.add(putOutLine);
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
        this.addGroundPaint(this.abilityArcGroup, grid, squad.pos, otterRange, '#9DDCE8');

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
      }
    }
  }

  public updatePatrolRange(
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
      if (this.patrolRangeGroup.visible) {
        this.patrolRangeGroup.visible = false;
        this.clearGroup(this.patrolRangeGroup);
        this.lastPatrolRangeKey = '';
      }
      return;
    }

    const ax = selectedSquad.anchorTile.x;
    const ay = selectedSquad.anchorTile.y;
    const key = `${selectedSquad.id}|${ax},${ay}|${radius.toFixed(2)}`;

    if (key !== this.lastPatrolRangeKey) {
      this.lastPatrolRangeKey = key;
      this.clearGroup(this.patrolRangeGroup);

      const w = gridToWorld(ax, ay);
      const yTop = this.getTileTopY(grid, ax, ay);

      this.addGroundPaint(this.patrolRangeGroup, grid, selectedSquad.anchorTile, radius, patrolPaint);
      this.addGroundPaint(this.patrolRangeGroup, grid, selectedSquad.anchorTile, 0.25, patrolPaint, true);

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
      this.patrolRangeGroup.add(beacon);
    }

    this.patrolRangeGroup.visible = this.patrolRangeGroup.children.length > 0;
    for (const child of this.patrolRangeGroup.children) {
      if (child.userData.isPostBeacon) {
        const baseY = (child.userData.baseY as number) ?? child.position.y;
        child.position.y = baseY + Math.sin(time * 3.0) * 0.04;
        child.rotation.y = time * 1.1;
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

  public updateSpellPreview(
    pos: GridPos | null,
    radius: number,
    colorHex: string,
    grid?: TileNode[][],
    time = 0
  ): void {
    if (!pos || radius <= 0 || !isInBounds(pos.x, pos.y)) {
      this.spellPreviewGroup.visible = false;
      return;
    }
    const targetGrid = grid ?? this.currentGrid;
    const w = gridToWorld(pos.x, pos.y);
    const y = targetGrid ? this.getTileTopY(targetGrid, pos.x, pos.y) + 0.065 : 0.185;
    const pulse = 0.97 + Math.sin(time * 6.0) * 0.03;

    const fillMat = this.spellPreviewFill.material as THREE.MeshBasicMaterial;
    const ringMat = this.spellPreviewRing.material as THREE.MeshBasicMaterial;
    fillMat.color.set(colorHex);
    ringMat.color.set(colorHex);
    fillMat.opacity = 0.2 + Math.sin(time * 5.0) * 0.06;
    ringMat.opacity = 0.85 + Math.sin(time * 6.0) * 0.1;

    this.spellPreviewGroup.visible = true;
    this.spellPreviewGroup.position.set(w.x, y, w.z);
    this.spellPreviewGroup.scale.set(radius * pulse, 1, radius * pulse);
  }

  // ---------------------------------------------------------------------------
  // 4. Acorn Projectiles & Pooled Dashed Path Beads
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
        const bead = new THREE.Mesh(this.pathBeadGeo, this.pathBeadMats[b]);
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
      entry.acorn.scale.setScalar(p.kind === 'volley_acorn' ? 1.24 : 1.13);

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
    fireSmokeAnchor: THREE.Vector3 | null,
    lights: LightSource[],
    cottageSmokeAnchors?: THREE.Vector3[]
  ): void {
    // 1. Fire chimney smoke puffs (soft cotton watercolor dabs)
    if (fireSmokeAnchor) {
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
        puff.position.copy(fireSmokeAnchor);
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

    // 1b. Gentle rising golden Fire embers (more vivid at night)
    if (fireSmokeAnchor) {
      this.emberSpawnAccum += realDt;
      const spawnInterval = 0.28 - nightFactor * 0.1;
      if (this.emberSpawnAccum >= spawnInterval && this.embers.length < MAX_EMBERS) {
        this.emberSpawnAccum = 0;
        const ember = new THREE.Mesh(this.emberGeo, this.emberMat);
        ember.position.set(
          fireSmokeAnchor.x + (Math.random() - 0.5) * 0.14,
          fireSmokeAnchor.y - 0.04,
          fireSmokeAnchor.z + (Math.random() - 0.5) * 0.14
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

    // 2c. Dawn Berry Orbs arcing into the Fire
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

    // Visual follow-through for each sting already resolved by the simulation.
    for (let i = this.stingFlights.length - 1; i >= 0; i--) {
      const flight = this.stingFlights[i];
      flight.age += realDt;
      if (flight.age < 0) continue;
      if (flight.age >= flight.life) {
        this.particleLayer.remove(flight.bee);
        this.stingFlights.splice(i, 1);
        if (flight.kind === 'briar') {
          this.spawnHitSparks(flight.to, '#C28AD6', 5, ['#6E3B7E', '#C28AD6', '#4B2A59']);
          this.spawnImpactRing(flight.to, 0.68, '#9C62B5', 0.36, 0.66);
        } else if (flight.kind === 'ember') {
          this.spawnHitSparks(flight.to, '#FF9442', 6, ['#FFE28A', '#FF7426', '#C9421E']);
          this.spawnImpactRing(flight.to, 0.78, '#FF8330', 0.34, 0.78);
        } else if (flight.kind === 'thorn') {
          this.spawnHitSparks(flight.to, '#6DA266', 5, ['#3E6B42', '#6DA266', '#B8424A']);
        } else {
          this.spawnHitSparks(flight.to, '#FFD998', 4);
        }
        continue;
      }
      flight.bee.visible = true;
      const t = flight.age / flight.life;
      const dx = flight.to.x - flight.from.x;
      const dz = flight.to.z - flight.from.z;
      const distance = Math.hypot(dx, dz) || 1;
      const sway = Math.sin(t * Math.PI) * flight.bend;
      flight.bee.position.lerpVectors(flight.from, flight.to, t);
      flight.bee.position.x += (dz / distance) * sway;
      flight.bee.position.z -= (dx / distance) * sway;
      flight.bee.position.y += Math.sin(t * Math.PI) * flight.arcHeight;
      if (flight.wings.length >= 2) {
        const flap = Math.sin(flight.age * 85) * 0.65;
        flight.wings[0].rotation.z = flap;
        flight.wings[1].rotation.z = -flap;
      } else if (flight.kind === 'ember') {
        const pulse = 0.88 + Math.sin(flight.age * 46) * 0.18;
        flight.bee.scale.setScalar(pulse);
      }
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
      (r.mesh.material as THREE.MeshBasicMaterial).opacity = (r.opacity ?? 0.88) * Math.pow(1 - t, 1.15);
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

  public spawnBerryOrb(fromPos: GridPos, targetPos: GridPos = FIRE_POS, count = 2): void {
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

  public spawnDuskBirds(firePos: GridPos = FIRE_POS): void {
    const w = gridToWorld(firePos.x, firePos.y);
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

  public spawnFirePulse(radius: number, pos = FIRE_POS): void {
    this.spawnBloomRing(pos, radius, '#FFB85C');
    const w = gridToWorld(pos.x, pos.y);
    this.spawnHitSparks({ x: w.x, y: 0.85, z: w.z }, '#FF9838', 12);
  }

  private spawnImpactRing(
    pos: { x: number; y: number; z: number },
    radius: number,
    color: string,
    life = 0.36,
    opacity = 0.7
  ): void {
    const mat = new THREE.MeshBasicMaterial({
      map: this.bloomTex,
      color: new THREE.Color(color),
      transparent: true,
      opacity,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    mat.userData.sharedTexture = true;
    const mesh = new THREE.Mesh(this.bloomRingGeo, mat);
    mesh.position.set(pos.x, Math.max(0.22, pos.y - 0.36), pos.z);
    mesh.rotation.y = Math.random() * Math.PI * 2;
    mesh.userData.sharedGeometry = true;
    mesh.userData.sharedTexture = true;
    mesh.raycast = () => {};
    this.particleLayer.add(mesh);
    this.rings.push({ mesh, age: 0, life, startScale: 0.16, endScale: radius, opacity });
  }

  public spawnApiarySting(
    fromPos: GridPos,
    toPos: { x: number; y: number },
    kind: 'bee' | 'briar' | 'ember' | 'thorn' = 'bee'
  ): void {
    const fw = gridToWorld(fromPos.x, fromPos.y);
    const tw = gridToWorld(toPos.x, toPos.y);
    const fromY = this.currentGrid ? this.getTileTopY(this.currentGrid, fromPos.x, fromPos.y) : 0.12;
    const toY = this.currentGrid ? this.getTileTopY(this.currentGrid, Math.round(toPos.x), Math.round(toPos.y)) : 0.12;
    const from = new THREE.Vector3(fw.x, fromY + (kind === 'ember' ? 0.76 : 0.34), fw.z);
    const to = new THREE.Vector3(tw.x, toY + 0.61, tw.z);
    const paired = this.stingFlights.some((flight) => flight.age === 0 && flight.from.equals(from));
    const bee = new THREE.Group();
    let wings: THREE.Mesh[] = [];
    let arcHeight = 0.29;
    let bend = paired ? -0.20 : 0.16;
    let life = 0.22 + Math.min(0.17, from.distanceTo(to) * 0.052);

    if (kind === 'briar') {
      const dart = new THREE.Mesh(this.stingDartGeo, this.briarDartMat);
      dart.scale.set(1.05, 1.05, 1.15);
      const collar = new THREE.Mesh(this.beeBodyGeo, this.briarTipMat);
      collar.scale.set(0.62, 0.62, 0.72);
      collar.position.z = -0.05;
      bee.add(dart, collar);
      arcHeight = 0.18;
      bend = paired ? -0.10 : 0.08;
      life = 0.19 + Math.min(0.13, from.distanceTo(to) * 0.044);
    } else if (kind === 'ember') {
      const core = new THREE.Mesh(this.beeBodyGeo, this.emberCoreMat);
      core.scale.set(0.76, 0.76, 0.92);
      const flare = new THREE.Mesh(this.stingDartGeo, this.emberBoltMat);
      flare.scale.set(1.35, 1.35, 1.1);
      flare.position.z = -0.03;
      bee.add(core, flare);
      arcHeight = 0.42;
      bend = paired ? -0.14 : 0.12;
      life = 0.20 + Math.min(0.15, from.distanceTo(to) * 0.046);
    } else if (kind === 'thorn') {
      const needle = new THREE.Mesh(this.stingDartGeo, this.thornDartMat);
      needle.scale.set(0.95, 0.95, 1.25);
      const barb = new THREE.Mesh(this.beeBodyGeo, this.thornTipMat);
      barb.scale.set(0.46, 0.46, 0.62);
      barb.position.z = 0.04;
      bee.add(needle, barb);
      arcHeight = 0.16;
      bend = paired ? -0.08 : 0.07;
      life = 0.16 + Math.min(0.11, from.distanceTo(to) * 0.038);
    } else {
      const body = new THREE.Mesh(this.beeBodyGeo, this.beeGoldMat);
      body.scale.set(0.79, 0.68, 1.34);
      const stripe = new THREE.Mesh(this.beeBodyGeo, this.beeInkMat);
      stripe.scale.set(0.81, 0.70, 0.37);
      stripe.position.z = -0.015;
      const head = new THREE.Mesh(this.beeBodyGeo, this.beeInkMat);
      head.scale.setScalar(0.62);
      head.position.z = 0.058;
      bee.add(body, stripe, head);
      wings = [-1, 1].map((side) => {
        const wing = new THREE.Mesh(this.beeWingGeo, this.beeWingMat);
        wing.scale.set(1.18, 0.24, 0.63);
        wing.position.set(side * 0.056, 0.057, -0.007);
        bee.add(wing);
        return wing;
      });
    }

    for (const part of bee.children) {
      part.userData.sharedGeometry = true;
      part.userData.sharedMaterial = true;
      part.raycast = () => {};
    }
    bee.rotation.y = Math.atan2(to.x - from.x, to.z - from.z);
    bee.visible = false;
    this.particleLayer.add(bee);
    this.stingFlights.push({
      kind,
      bee,
      wings,
      from,
      to,
      age: paired ? -0.095 : 0,
      life,
      bend,
      arcHeight,
    });
  }

  public spawnAcornImpact(pos: { x: number; y: number; z: number }, isVolley: boolean): void {
    const color = isVolley ? '#FFD166' : '#E5C69A';
    this.spawnHitSparks({ x: pos.x, y: pos.y + 0.08, z: pos.z }, color, isVolley ? 10 : 7, [
      color,
      '#A67B4E',
      '#704C2B',
    ]);
    const mat = new THREE.MeshBasicMaterial({
      map: this.bloomTex,
      color: new THREE.Color(isVolley ? '#F2C14E' : '#C9A26E'),
      transparent: true,
      opacity: isVolley ? 0.72 : 0.48,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    mat.userData.sharedTexture = true;
    const mesh = new THREE.Mesh(this.bloomRingGeo, mat);
    mesh.position.set(pos.x, pos.y + 0.02 + (this.rings.length % 5) * 0.004, pos.z);
    mesh.rotation.y = Math.random() * Math.PI * 2;
    mesh.userData.sharedGeometry = true;
    mesh.userData.sharedTexture = true;
    mesh.raycast = () => {};
    this.particleLayer.add(mesh);
    this.rings.push({
      mesh,
      age: 0,
      life: isVolley ? 0.42 : 0.28,
      startScale: 0.16,
      endScale: isVolley ? 1.15 : 0.68,
      opacity: isVolley ? 0.72 : 0.48,
    });
  }

  public spawnBreach(path: GridPos[], grid: TileNode[][]): void {
    const stepCount = Math.min(path.length, 16);
    for (let i = 0; i < stepCount; i++) {
      const p = path[i];
      const w = gridToWorld(p.x, p.y);
      const topY = this.getTileTopY(grid, p.x, p.y);
      const isEnd = i === stepCount - 1;
      const mat = new THREE.MeshBasicMaterial({
        map: this.bloomTex,
        color: new THREE.Color(isEnd ? '#FF6B5B' : '#D9534F'),
        transparent: true,
        opacity: isEnd ? 0.92 : 0.56,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      mat.userData.sharedTexture = true;
      const mesh = new THREE.Mesh(this.bloomRingGeo, mat);
      mesh.position.set(w.x, topY + 0.055 + (i % 4) * 0.003, w.z);
      mesh.userData.sharedGeometry = true;
      mesh.userData.sharedTexture = true;
      mesh.raycast = () => {};
      this.particleLayer.add(mesh);
      this.rings.push({
        mesh,
        age: -i * 0.06,
        life: 2.35,
        startScale: isEnd ? 0.35 : 0.22,
        endScale: isEnd ? 1.65 : 0.72,
        opacity: isEnd ? 0.92 : 0.56,
      });
    }
  }

  public spawnBossShockwave(gridPos: GridPos, target?: GridPos): void {
    this.spawnBloomRing(gridPos, 2.8, '#5B2B78');
    this.spawnBloomRing(gridPos, 1.9, '#8E2B4E');
    const w = gridToWorld(gridPos.x, gridPos.y);
    this.spawnHitSparks({ x: w.x, y: 0.55, z: w.z }, '#8E2B4E', 18);
    if (target) {
      const tw = gridToWorld(target.x, target.y);
      const mid = {
        x: Math.round((gridPos.x + target.x) * 0.5),
        y: Math.round((gridPos.y + target.y) * 0.5),
      };
      this.spawnBloomRing(mid, 1.15, '#B0415C');
      this.spawnBloomRing(target, 1.35, '#8E2B4E');
      this.spawnHitSparks({ x: tw.x, y: 0.45, z: tw.z }, '#D9534F', 8);
    }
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

  // Text is composited directly on the final frame to keep the ink out of
  // the bloom pyramid and temporal history during fast combat.
  public drawLabels(renderer: THREE.WebGLRenderer, camera: THREE.Camera): void {
    if (!this.floatingTexts.length) return;
    const autoClear = renderer.autoClear;
    renderer.autoClear = false;
    renderer.render(this.textScene, camera);
    renderer.autoClear = autoClear;
  }

  public spawnFloatingText(pos: { x: number; y: number; z: number }, text: string, _color = '#FFF1C9'): void {
    if (/^lit[!.]?$/i.test(text.trim())) return;
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d')!;
    const font = 'bold 48px "Crimson Pro", Georgia, serif';
    ctx.font = font;
    canvas.width = Math.min(920, Math.ceil(ctx.measureText(text).width) + 52);
    canvas.height = 80;
    ctx.font = font;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = this.isNight ? 'rgba(31,32,62,.95)' : 'rgba(255,245,217,.96)';
    ctx.beginPath();
    ctx.roundRect(3, 4, canvas.width - 6, 72, [24, 14, 25, 19]);
    ctx.fill();
    ctx.fillStyle = this.isNight ? '#FFF3DA' : '#482F22';
    ctx.fillText(text, canvas.width * 0.5, 42, canvas.width - 24);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.minFilter = THREE.LinearFilter;
    const mat = new THREE.SpriteMaterial({
      map: texture, toneMapped: false,
      transparent: true,
      depthTest: false,
      depthWrite: false,
    });
    const sprite = new THREE.Sprite(mat);
    sprite.position.set(pos.x, pos.y, pos.z);
    sprite.scale.set(canvas.width / 150, canvas.height / 150, 1);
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
    for (const vis of this.links.values()) {
      this.disposeLinkVisual(vis);
    }
    this.links.clear();
    this.clearGroup(this.linkLayer);
    this.ringSanctumGeo.dispose();
    this.ringSanctumMat.map?.dispose();
    this.ringSanctumMat.dispose();
    this.darkStrongholdGeo.dispose();
    this.darkStrongholdMat.map?.dispose();
    this.darkStrongholdMat.dispose();
    this.clearGroup(this.previewLayer);
    this.clearGroup(this.waveLayer);
    this.clearGroup(this.dormantLayer);
    this.clearGroup(this.projectileLayer);
    this.clearGroup(this.particleLayer);
    this.clearGroup(this.ambientLayer);
    this.clearGroup(this.textLayer);
    this.lastPreviewKey = '';
    this.lastDormantKey = '';
    this.lastAbilityKey = '';
    this.lastPatrolRangeKey = '';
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
    this.previewPulseMats = [];
    this.pollenMotes = [];
    this.berryOrbs = [];
    this.duskBirds = [];
    this.stingFlights = [];
    this.currentGrid = null;

    for (const mat of this.sparkMatCache.values()) {
      mat.dispose();
    }
    this.sparkMatCache.clear();
    for (const mat of this.pathBeadMats) {
      mat.dispose();
    }
    this.pathBeadMats = [];

    this.sparkGeo.dispose();
    this.bloomRingGeo.dispose();
    this.emberGeo.dispose();
    this.fireflyGeo.dispose();
    this.pollenGeo.dispose();
    this.berryOrbGeo.dispose();
    this.birdWingGeo.dispose();
    this.acornBodyGeo.dispose();
    this.acornCapGeo.dispose();
    this.pathBeadGeo.dispose();
    this.beeBodyGeo.dispose();
    this.beeWingGeo.dispose();
    this.beeGoldMat.dispose();
    this.beeInkMat.dispose();
    this.beeWingMat.dispose();
    this.stingDartGeo.dispose();
    this.briarDartMat.dispose();
    this.briarTipMat.dispose();
    this.emberBoltMat.dispose();
    this.emberCoreMat.dispose();
    this.thornDartMat.dispose();
    this.thornTipMat.dispose();
    this.bloomTex.dispose();
    this.placementBrushTex.dispose();
    this.validTileGeo.dispose();
    for (const mat of this.placementMarkMaterials) {
      mat.map?.dispose();
      mat.dispose();
    }
    this.smokeDabTex.dispose();
    for (const tex of this.routeDashTexs) {
      tex.dispose();
    }
    this.routeChevronTex.dispose();
    this.routeWashStripTex.dispose();
    this.acornBodyMat.dispose();
    this.acornCapMat.dispose();
    this.emberMat.dispose();
    this.ropeMat.dispose();
    this.prismRopeMat.dispose();
    this.prismGlowMat.dispose();
    this.fireflyMat.dispose();
    this.pollenMat.dispose();
    this.berryOrbMat.dispose();
    this.birdMat.dispose();
  }
}
