import { LABEL_LAYER } from './watercolorPass';
import * as THREE from 'three';
import {
  FIRE_POS, HILL_TOP, LANTERN_LIGHT_RADIUS, PALETTE, LINK_RANGE, TILE_SIZE, gridDist, gridToWorld, isInBounds, worldToGrid,
} from '../game/constants';
import { HIGH_REACH, getTowerRange, isBossKind, isWithinTowerRange } from '../game/rules';
import { previewPlacementLinks } from '../game/network';
import { resolvePathBadgeAnchor } from './boardView';
import { StringLights } from './stringLights';
import type {
  CardTileKind, GridPos, EnemyKind, LightSource, Projectile, LightLink, TileNode, WavePlan,
} from '../game/types';
import { LIGHT_GLSL, WIND_GLSL } from './shaders/paint';
import { createFlatMaterial } from './shaders/basicShader';
import type { PainterlyUniforms } from './shaders/painterlyShader';
import { disposeObject3D, getBridgeRotationY, landHeightAt } from './meshes/tileMeshes';
import { getGlowHaloTexture } from './textures';
import { structureClearance } from './villageLayout';
import { createWatercolorIndicator, selectionPaint } from './watercolorIndicator';

export interface WavePreviewFigure {
  kind: EnemyKind;
  count: number;
  x: number;
  z: number;
  facingAngle: number;
}

export interface PlacementPreviewExtra {
  modifier?: string | null;
  relicPositions?: readonly GridPos[];
  canLift?: boolean;
  isHighGround?: boolean;
  hitPathTiles?: readonly GridPos[];
  pathTiles?: readonly GridPos[];
  isLit?: (p: GridPos) => boolean;
}

interface BurstParticle {
  pos: THREE.Vector3;
  rot: THREE.Euler;
  vel: THREE.Vector3;
  color: THREE.Color;
  age: number;
  life: number;
  gravity: number;
  startScale: number;
  endScale: number;
}

interface ProjectilePoolEntry {
  root: THREE.Group;
  acorn: THREE.Group;
  streak: THREE.Mesh;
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

interface CachedFloatingText {
  texture: THREE.CanvasTexture;
  w: number;
  h: number;
}

interface FireflyItem {
  phase: number;
  speed: number;
  orbitR: number;
  baseY: number;
  sourceIdx: number;
}

/** Seeds and dust riding the same wind as the grass. They show only over lit ground, and hold still with reduced motion. */
function createPollenMaterial(shared: PainterlyUniforms): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { uTime: shared.uTime, uLightMap: shared.uLightMap, uColor: { value: new THREE.Color('#FFF5D6') }, uOpacity: { value: 0 } },
    vertexShader: /* glsl */ `
uniform float uTime;
${LIGHT_GLSL}${WIND_GLSL}
void main() {
  // Each crosses the board on its own line, then starts again on the near side
  float i = float(gl_InstanceID), luck = hash(vec2(i, 3.0)), run = 2.0 * SPAN;
  float along = mod(luck * 97.0 + uTime * (0.34 + 0.22 * hash(vec2(i, 8.0))), run) - SPAN;
  float across = (hash(vec2(i, 5.0)) * 2.0 - 1.0) * SPAN + 0.30 * sin(uTime * 0.43 + luck * 40.0);
  vec2 ground = WIND * along + vec2(-WIND.y, WIND.x) * across;
  float high = 0.45 + 0.75 * hash(vec2(i, 13.0)) + 0.16 * sin(uTime * 0.6 + luck * 60.0) + 0.14 * windAt(ground);
  float size = (0.75 + 0.25 * sin(uTime * 0.9 + luck * 30.0)) * stirs(lightAt(ground).r);
  gl_Position = projectionMatrix * viewMatrix * vec4(position * size + vec3(ground.x, high, ground.y), 1.0);
}`,
    fragmentShader: 'uniform vec3 uColor; uniform float uOpacity; void main() { gl_FragColor = vec4(uColor, uOpacity); }',
    defines: { SPAN: '5.5' },
    transparent: true,
    depthWrite: false,
  });
}

/** Half a small bird seen from above, as two flicks of a pen: body along z, wing out along x. */
function createBirdWing(): THREE.BufferGeometry {
  const wing = new THREE.Shape();
  wing.moveTo(0, 0.085);
  wing.quadraticCurveTo(0.020, 0.060, 0.018, 0.035);
  wing.quadraticCurveTo(0.085, 0.055, 0.165, -0.020);
  wing.quadraticCurveTo(0.080, 0.002, 0.018, -0.012);
  wing.lineTo(0.028, -0.085);
  wing.lineTo(0, -0.060);
  return new THREE.ShapeGeometry(wing, 5).rotateX(Math.PI / 2);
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

/** Bees or embers on their way to a raider. */
interface StingFlight {
  ember: boolean;
  from: THREE.Vector3;
  to: THREE.Vector3;
  age: number;
  life: number;
  bend: number;
  /** Makes each swarm its own shape. */
  luck: number;
}

/** A swarm is ink specks, never a drawn bee: at night even the hive is a little frightening. */
const SWARM_SPECKS = 28;
const EMBER_SPECKS = 9;
const MAX_SPECKS = 240;
/** How long they stay around the raider once there, in seconds. */
const SWARM_LINGER = 0.28;
const SWARM_COLORS = ['#211B28', '#211B28', '#3A2A26'].map((c) => new THREE.Color(c));
const EMBER_COLORS = ['#B64D2A', '#D9622F', '#FBE7AE'].map((c) => new THREE.Color(c));

const MAX_FIREFLIES = 28;
const MAX_POLLEN = 44;
const MAX_SMOKE = 18;
const MAX_SPARKS = 64;
const MAX_FLOATING_TEXT_CACHE = 128;
const PLACEMENT_MARKS = [
  { powered: false, useful: false },
  { powered: true, useful: false },
  { powered: false, useful: true },
  { powered: true, useful: true },
  { powered: false, useful: true, crossing: true },
  { powered: false, useful: true, path: true },
];
const PATH_MARK = 5;

function createPlacementMarkTexture(powered: boolean, useful: boolean, crossing = false, path = false): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 96;
  canvas.height = 96;
  const ctx = canvas.getContext('2d')!;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  const ink = (path: Path2D, highlight: string) => {
    ctx.strokeStyle = '#514437';
    ctx.lineWidth = 9;
    ctx.stroke(path);
    ctx.strokeStyle = highlight;
    ctx.lineWidth = 5;
    ctx.stroke(path);
  };
  if (path) {
    // The next tile of the path: a washed-in square with a dot (a rotated plus reads as an X)
    ctx.fillStyle = 'rgba(96, 168, 38, 0.8)';
    ctx.fillRect(9, 9, 78, 78);
    const dot = new Path2D();
    dot.arc(48, 48, 10, 0, Math.PI * 2);
    ctx.strokeStyle = '#514437';
    ctx.lineWidth = 5;
    ctx.stroke(dot);
    ctx.fillStyle = '#FFFFFF';
    ctx.fill(dot);
  }
  ink(new Path2D('M 9 26 L 9 9 L 26 9 M 70 9 L 87 9 L 87 26 M 87 70 L 87 87 L 70 87 M 26 87 L 9 87 L 9 70'), crossing ? '#8AD2F0' : path ? '#5FA826' : '#A9DD75');
  if (crossing) {
    ink(new Path2D('M 26 54 Q 48 24 70 54 M 30 61 H 66 M 37 43 V 61 M 59 43 V 61'), '#8AD2F0');
  } else if (powered) {
    const x = useful ? 33 : 48;
    const lantern = new Path2D(`M ${x - 9} 43 L ${x} 35 L ${x + 9} 43 L ${x + 7} 59 L ${x - 7} 59 Z`);
    ctx.fillStyle = '#B57735';
    ctx.fill(lantern);
    ink(lantern, '#FFE5A3');
  }
  if (useful && !crossing && !path) {
    const x = powered ? 60 : 49;
    const k = powered ? 1.5 : 1;
    ink(new Path2D(`M ${x - 9 * k} 48 L ${x - 3 * k} ${48 + 7 * k} L ${x + 10 * k} ${48 - 8 * k}`), powered ? '#7FE04A' : '#B4ED84');
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}
const INK_SPLATTER_PALETTE = ['#261E30', '#261E30', '#4D3661', '#4D3661', '#F8F2E7'];

/** Warm straw-amber honey ring with soft stipples: Night Bees sting this dark path tile. */
function createHoneyStingTexture(): THREE.CanvasTexture {
  const size = 128;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const cx = size * 0.5;
  const cy = size * 0.5;
  ctx.save();
  ctx.beginPath();
  for (let i = 0; i <= 48; i++) {
    const a = (i / 48) * Math.PI * 2;
    const r = size * (0.37 + 0.024 * Math.sin(a * 3 + 0.6) + 0.014 * Math.cos(a * 5 - 1.1));
    const x = cx + Math.cos(a) * r;
    const y = cy + Math.sin(a) * r;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.fillStyle = 'rgba(219, 169, 85, 0.24)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(163, 114, 51, 0.88)';
  ctx.lineWidth = 4.5;
  ctx.stroke();

  // Gentle honey stipples around the wash, like pollen settled on parchment.
  const dots: Array<[number, number, number]> = [
    [0.24, 0.31, 4.2], [0.72, 0.28, 3.5], [0.78, 0.60, 4.6], [0.30, 0.72, 3.8],
    [0.54, 0.24, 3.0], [0.58, 0.76, 3.3], [0.22, 0.53, 2.8], [0.73, 0.45, 2.6],
    [0.44, 0.42, 3.1], [0.58, 0.56, 2.9], [0.40, 0.62, 2.4],
  ];
  for (const [fx, fy, r] of dots) {
    ctx.beginPath();
    ctx.arc(fx * size, fy * size, r, 0, Math.PI * 2);
    ctx.fillStyle = '#a37233';
    ctx.fill();
  }
  ctx.restore();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearFilter;
  tex.userData.sharedTexture = true;
  return tex;
}

/** Faint warm dark ink X: Night Bees skip this lit path tile. */
function createInkSkipTexture(): THREE.CanvasTexture {
  const size = 128;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  // Soft bare-paper halo so the warm ink X stays legible over lit road.
  ctx.strokeStyle = 'rgba(251, 240, 213, 0.72)';
  ctx.lineWidth = 14;
  ctx.beginPath();
  ctx.moveTo(36, 36); ctx.quadraticCurveTo(64, 65, 92, 92);
  ctx.moveTo(92, 36); ctx.quadraticCurveTo(63, 62, 36, 92);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(91, 45, 23, 0.78)';
  ctx.lineWidth = 6.5;
  ctx.beginPath();
  ctx.moveTo(36, 36); ctx.quadraticCurveTo(64, 65, 92, 92);
  ctx.moveTo(92, 36); ctx.quadraticCurveTo(63, 62, 36, 92);
  ctx.stroke();
  ctx.restore();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearFilter;
  tex.userData.sharedTexture = true;
  return tex;
}

/** Subtle warm-rust thorny ring: extending the path over thorns hurts raiders. */
function createThornHazardTexture(): THREE.CanvasTexture {
  const size = 128;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const cx = size * 0.5;
  const cy = size * 0.5;
  ctx.save();
  ctx.beginPath();
  for (let i = 0; i <= 48; i++) {
    const a = (i / 48) * Math.PI * 2;
    const r = size * (0.40 + 0.02 * Math.sin(a * 4 + 0.4));
    const x = cx + Math.cos(a) * r;
    const y = cy + Math.sin(a) * r;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.strokeStyle = 'rgba(152, 70, 44, 0.85)';
  ctx.lineWidth = 5;
  ctx.stroke();
  // Small outward thorns drawn in warm rust ink.
  ctx.fillStyle = '#4b2219';
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + 0.2;
    const r0 = size * 0.39;
    const r1 = size * 0.47;
    const da = 0.09;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a - da) * r0, cy + Math.sin(a - da) * r0);
    ctx.lineTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
    ctx.lineTo(cx + Math.cos(a + da) * r0, cy + Math.sin(a + da) * r0);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearFilter;
  tex.userData.sharedTexture = true;
  return tex;
}

/** Dashed ring draped onto the terrain surface (clamped inside board bounds). */
function buildDrapedDashedCircle(
  center: { x: number; z: number },
  radius: number,
  edge: number,
  lift: number,
  color: string,
  opacity: number,
  dashes = 44,
): THREE.LineSegments {
  const positions: number[] = [];
  const step = (Math.PI * 2) / dashes;
  for (let i = 0; i < dashes; i++) {
    const a0 = i * step;
    const a1 = a0 + step * 0.54;
    const x0 = center.x + Math.cos(a0) * radius;
    const z0 = center.z + Math.sin(a0) * radius;
    const x1 = center.x + Math.cos(a1) * radius;
    const z1 = center.z + Math.sin(a1) * radius;
    if (Math.abs(x0) > edge || Math.abs(z0) > edge || Math.abs(x1) > edge || Math.abs(z1) > edge) continue;
    positions.push(x0, landHeightAt(x0, z0) + lift, z0, x1, landHeightAt(x1, z1) + lift, z1);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  const mat = new THREE.LineBasicMaterial({
    color: new THREE.Color(color),
    transparent: true,
    opacity,
    depthWrite: false,
    depthTest: false,
  });
  const line = new THREE.LineSegments(geo, mat);
  line.renderOrder = 12;
  line.raycast = () => {};
  return line;
}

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

/** Two footprints in ink, left then right, walking toward the bottom of the canvas. */
function createTrackTexture(bird: boolean, seed: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 192;
  const ctx = c.getContext('2d')!;
  let s = seed * 7919 + 17;
  const rand = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  ctx.fillStyle = ctx.strokeStyle = '#ffffff';
  ctx.lineCap = 'round';
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.translate(64 + side * 27 + (rand() - 0.5) * 6, side < 0 ? 52 : 142);
    ctx.rotate(side * -0.10 + (rand() - 0.5) * 0.2);
    // Some feet are wetter than others
    ctx.globalAlpha = 0.72 + rand() * 0.28;
    if (bird) {
      ctx.lineWidth = 6;
      for (const a of [-0.62, 0, 0.62, Math.PI]) {
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(Math.sin(a) * 28, Math.cos(a) * (a > 3 ? 18 : 30));
        ctx.stroke();
      }
    } else {
      const pad = (x: number, y: number, rx: number, ry: number, turn: number) => {
        ctx.beginPath();
        ctx.ellipse(x, y, rx * (0.92 + rand() * 0.16), ry * (0.92 + rand() * 0.16), turn, 0, Math.PI * 2);
        ctx.fill();
      };
      pad(0, -9, 15, 12, 0);
      pad(-17, 14, 5.5, 8, 0.4);
      pad(0, 21, 6, 9, 0);
      pad(17, 14, 5.5, 8, -0.4);
    }
    ctx.restore();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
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

/** A sheet of paint that follows the land, ledges and all. x and z are from `center`, y is in the world. */
function drapedPaint(
  center: { x: number; z: number }, left: number, right: number, top: number, bottom: number, lift: number,
): THREE.BufferGeometry {
  // As fine as the ledge mesh, so it hugs the rock face
  const nx = Math.ceil((right - left) / 0.068);
  const nz = Math.ceil((bottom - top) / 0.068);
  const geometry = new THREE.PlaneGeometry(right - left, bottom - top, nx, nz);
  geometry.rotateX(-Math.PI * 0.5);
  geometry.translate((left + right) / 2, 0, (top + bottom) / 2);
  const at = geometry.getAttribute('position');
  for (let i = 0; i < at.count; i++) at.setY(i, landHeightAt(center.x + at.getX(i), center.z + at.getZ(i)) + lift);
  return geometry;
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

  public readonly strings = new StringLights();
  private previewLayer = new THREE.Group();
  private waveLayer = new THREE.Group();
  private projectileLayer = new THREE.Group();
  private particleLayer = new THREE.Group();
  private textLayer = new THREE.Group();
  private textScene = new THREE.Scene();
  private isNight = false;
  private ambientLayer = new THREE.Group();

  private particles: BurstParticle[] = [];
  private sparkFreePool: BurstParticle[] = [];
  private sparkColorCache = new Map<string, THREE.Color>();
  private sparkInst!: THREE.InstancedMesh;
  private projectilePool: ProjectilePoolEntry[] = [];
  private rings: RingEffect[] = [];
  private floatingTexts: FloatingTextItem[] = [];
  private floatingTextCache = new Map<string, CachedFloatingText>();
  private evictedFloatingTextures = new Set<THREE.CanvasTexture>();
  private smokePuffs: Array<{ sprite: THREE.Sprite; age: number; life: number; driftX: number; driftZ: number }> = [];
  private smokeSpawnAccum = 0;
  private fireflies: FireflyItem[] = [];
  private fireflyInst!: THREE.InstancedMesh;
  private pollenInst!: THREE.InstancedMesh;
  private readonly instMatrix = new THREE.Matrix4();
  private readonly instPos = new THREE.Vector3();
  private readonly instQuat = new THREE.Quaternion();
  private readonly instScale = new THREE.Vector3();
  private duskBirds: DuskBirdItem[] = [];
  private stingFlights: StingFlight[] = [];
  private currentGrid: TileNode[][] | null = null;

  private wavePlanKey = '';
  private wavePreviewHitBoxes: THREE.Object3D[] = [];
  private wavePreviewFigures: WavePreviewFigure[] = [];
  private wavePreviewSerial = 0;
  private waveRibbonMats: THREE.ShaderMaterial[] = [];
  private waveRibbonMeta: Array<{ mesh: THREE.Mesh; pathT: number; isBoss: boolean }> = [];
  private waveChevrons: THREE.Mesh[] = [];
  private previewPulseMats: Array<THREE.LineBasicMaterial | THREE.MeshBasicMaterial> = [];
  private relicWakeMeshes: Array<{ mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial }> = [];
  private focusGroup = new THREE.Group();
  private focusCacheKey = '';
  private focusPulseMeshes: Array<{ mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial; phase: number; baseOpacity: number; baseScale: number }> = [];
  private focusSmokeAccum = 0;

  // Shared tiny geometries for burst particles / projectiles
  private sparkGeo = new THREE.OctahedronGeometry(0.055, 0);
  private bloomRingGeo = new THREE.PlaneGeometry(2.0, 2.0);
  private fireflyGeo = new THREE.SphereGeometry(0.032, 6, 5);
  private pollenGeo = new THREE.SphereGeometry(0.013, 5, 4);
  private birdWingGeo = createBirdWing();
  private acornBodyGeo = new THREE.SphereGeometry(0.068, 7, 6);
  private acornCapGeo = new THREE.CylinderGeometry(0.072, 0.052, 0.04, 7);
  /** A thin taper, one unit long, widest at the acorn. */
  private streakGeo = new THREE.ConeGeometry(0.045, 1, 6).translate(0, 0.5, 0);
  private streakBack = new THREE.Vector3();
  private speckInst!: THREE.InstancedMesh;

  // Cached watercolor brush textures
  private bloomTex = createWatercolorBloomTexture();
  private placementBrushTex = createPlacementBrushTexture();
  private smokeDabTex = createSmokeDabTexture();
  private honeyRingTex = createHoneyStingTexture();
  private inkSkipTex = createInkSkipTexture();
  private thornRingTex = createThornHazardTexture();
  private previewMarkGeo = new THREE.PlaneGeometry(0.92, 0.92).rotateX(-Math.PI * 0.5);
  private honeyMarkMat = new THREE.MeshBasicMaterial({
    map: this.honeyRingTex,
    transparent: true,
    opacity: 0.94,
    depthTest: false,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  private inkSkipMat = new THREE.MeshBasicMaterial({
    map: this.inkSkipTex,
    transparent: true,
    opacity: 0.85,
    depthTest: false,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  private thornMarkMat = new THREE.MeshBasicMaterial({
    map: this.thornRingTex,
    transparent: true,
    opacity: 0.9,
    depthTest: false,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  private routeDashTexs: THREE.CanvasTexture[] = [
    createWatercolorDashTexture(1.3),
    createWatercolorDashTexture(3.7),
    createWatercolorDashTexture(7.1),
    createWatercolorDashTexture(11.4),
    createWatercolorDashTexture(15.9),
  ];
  private pawTexs = [1, 2, 3].map((n) => createTrackTexture(false, n));
  private routeChevronTex = createWatercolorChevronTexture();
  private routeWashStripTex = createWatercolorWashStripTexture();

  private acornBodyMat = createFlatMaterial({ color: '#8F5A2B' });
  private acornCapMat = createFlatMaterial({ color: '#4B3019' });
  private streakMat = createFlatMaterial({ color: '#2B2430', transparent: true, opacity: 0.6, depthWrite: false });
  private fireflyMat = createFlatMaterial({
    color: '#FFD985',
    transparent: true,
    opacity: 0.0,
    depthWrite: false,
  });
  private pollenMat: THREE.ShaderMaterial;
  private birdMat = createFlatMaterial({
    side: THREE.DoubleSide,
    color: '#2B1E16',
    transparent: true,
    opacity: 0.92,
    depthWrite: false,
  });

  // Reusable placement preview objects
  private validTilesGroup = new THREE.Group();
  private validTileGeo = new THREE.PlaneGeometry(0.88, 0.88);
  private placementMarkMaterials = PLACEMENT_MARKS.map(({ powered, useful, crossing, path }) =>
    createFlatMaterial({
      map: createPlacementMarkTexture(powered, useful, crossing, path),
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
      depthTest: !path, // thorns are good ground for the path, and must not hide its marks
    })
  );
  private lastValidKey = '';
  private ghostGroup = new THREE.Group();
  private ghostOutline: THREE.LineSegments;
  private ghostFill: THREE.Mesh;
  private placementRangeGroup = new THREE.Group();
  private buildingHoverGroup = new THREE.Group();

  private lastPreviewKey = '';
  private activeEdgeBadgeAnchors: Array<{ pos: THREE.Vector3; normal: THREE.Vector3 }> = [];
  private lastBuildingHoverKey = '';

  constructor(shared: PainterlyUniforms) {
    this.pollenMat = createPollenMaterial(shared);
    this.group.name = 'effects_manager';
    this.group.add(
      this.waveLayer,
      this.previewLayer,
      this.strings.group,
      this.projectileLayer,
      this.particleLayer,
      this.ambientLayer
    );
    this.textScene.add(this.textLayer);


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
    const ghostFillMat = createFlatMaterial({
      map: this.placementBrushTex,
      color: '#6DA35D',
      transparent: true,
      opacity: 0.72,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    ghostFillMat.userData.sharedTexture = true;
    this.placementBrushTex.center.set(0.5, 0.5);
    this.ghostFill = new THREE.Mesh(new THREE.BufferGeometry(), ghostFillMat);
    this.ghostFill.renderOrder = 13;
    this.ghostFill.userData.sharedTexture = true;
    this.ghostFill.raycast = () => {};
    this.ghostGroup.add(this.ghostOutline, this.ghostFill);
    this.ghostGroup.visible = false;

    this.honeyMarkMat.userData.sharedMaterial = true;
    this.honeyMarkMat.userData.sharedTexture = true;
    this.inkSkipMat.userData.sharedMaterial = true;
    this.inkSkipMat.userData.sharedTexture = true;
    this.thornMarkMat.userData.sharedMaterial = true;
    this.thornMarkMat.userData.sharedTexture = true;
    this.validTilesGroup.visible = false;
    this.previewLayer.add(this.validTilesGroup);

    this.placementRangeGroup.visible = false;

    this.previewLayer.add(
      this.ghostGroup,
      this.placementRangeGroup,
      this.buildingHoverGroup,
      this.focusGroup,
    );

    this.speckInst = new THREE.InstancedMesh(new THREE.SphereGeometry(0.023, 5, 4), createFlatMaterial(), MAX_SPECKS);
    this.speckInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.speckInst.setColorAt(0, SWARM_COLORS[0]); // makes the colour list before the shader is built
    this.speckInst.frustumCulled = false;
    this.speckInst.count = 0;
    this.speckInst.userData.noShadowCaster = true;
    this.speckInst.raycast = () => {};
    this.ambientLayer.add(this.speckInst);

    // Pre-allocate burst sparks as a single InstancedMesh (1 draw call instead of MAX_SPARKS)
    const sparkMat = createFlatMaterial({
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
    });
    sparkMat.userData.sharedMaterial = true;
    this.sparkInst = new THREE.InstancedMesh(this.sparkGeo, sparkMat, MAX_SPARKS);
    this.sparkInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.sparkInst.setColorAt(0, this.getSparkColor('#FFE6A8')); // initialize instanceColor before shader compile
    this.sparkInst.instanceColor?.setUsage(THREE.DynamicDrawUsage);
    this.sparkInst.frustumCulled = false;
    this.sparkInst.count = 0;
    this.sparkInst.userData.sharedGeometry = true;
    this.sparkInst.userData.sharedMaterial = true;
    this.sparkInst.userData.noShadowCaster = true;
    this.sparkInst.raycast = () => {};
    this.particleLayer.add(this.sparkInst);

    // Pre-allocate fireflies as a single InstancedMesh (1 draw call instead of MAX_FIREFLIES)
    this.fireflyInst = new THREE.InstancedMesh(this.fireflyGeo, this.fireflyMat, MAX_FIREFLIES);
    this.fireflyInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.fireflyInst.frustumCulled = false;
    this.fireflyInst.visible = false;
    this.fireflyInst.userData.sharedGeometry = true;
    this.fireflyInst.userData.sharedMaterial = true;
    this.fireflyInst.userData.noShadowCaster = true;
    this.fireflyInst.raycast = () => {};
    this.ambientLayer.add(this.fireflyInst);
    for (let i = 0; i < MAX_FIREFLIES; i++) {
      this.fireflies.push({
        phase: (i / MAX_FIREFLIES) * Math.PI * 2 + i * 0.37,
        speed: 0.55 + (i % 5) * 0.14,
        orbitR: 0.35 + (i % 4) * 0.32,
        baseY: 0.45 + (i % 3) * 0.18,
        sourceIdx: i,
      });
    }

    // Pre-allocate daytime floating pollen motes as a single InstancedMesh. Its shader places them
    this.pollenInst = new THREE.InstancedMesh(this.pollenGeo, this.pollenMat, MAX_POLLEN);
    this.pollenInst.frustumCulled = false;
    this.pollenInst.userData.sharedGeometry = true;
    this.pollenInst.userData.sharedMaterial = true;
    this.pollenInst.userData.noShadowCaster = true;
    this.pollenInst.raycast = () => {};
    this.ambientLayer.add(this.pollenInst);
  }

  private getTileTopY(grid: TileNode[][], gx: number, gy: number): number {
    return getTileTopY(grid, gx, gy);
  }

  // ---------------------------------------------------------------------------
  // 1. Strings of lights, from the Fire to every Lantern
  // ---------------------------------------------------------------------------

  public updateLinks(links: LightLink[], grid: TileNode[][], simTime: number, nightFactor: number, networkVisible = false): void {
    this.currentGrid = grid;
    this.isNight = nightFactor > 0.4;
    this.strings.update(links, grid, simTime, nightFactor, networkVisible);
  }

  // ---------------------------------------------------------------------------
  // 2. Incoming Wave Preview Paths (Ribbon Dashes + Chevrons, DAY_PHASE)
  // ---------------------------------------------------------------------------

  private waveRouteColor(kind: EnemyKind): string {
    // The route is a trail of ink, like the raiders who will walk it; bosses leave a wetter one
    return isBossKind(kind) ? '#2E2F3C' : '#3F3C3A';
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
    marker.layers.set(LABEL_LAYER);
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

  public hitWavePreview(raycaster: THREE.Raycaster): EnemyKind | null {
    if (!this.waveLayer.visible) return null;
    raycaster.layers.enable(LABEL_LAYER); // the ×N counts are clickable too
    const hit = raycaster.intersectObjects(this.wavePreviewHitBoxes, false)[0];
    return (hit?.object.userData.enemyKind as EnemyKind | undefined) ?? null;
  }

  public updateWavePreviews(
    plan: WavePlan,
    grid: TileNode[][],
    visible: boolean,
    time: number,
    anchorToSpawnTile = false
  ): void {
    this.waveLayer.visible = visible;
    if (!visible) {
      this.wavePreviewFigures = [];
      this.wavePlanKey = '';
      return;
    }

    const key = `${anchorToSpawnTile ? 1 : 0}|${plan.day}|${plan.groups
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
      this.clearGroup(this.waveLayer);
      this.wavePreviewHitBoxes = [];
      this.wavePreviewFigures = [];
      this.wavePreviewSerial++;
      this.waveRibbonMats = [];
      this.waveRibbonMeta = [];
      this.waveChevrons = [];
      this.activeEdgeBadgeAnchors = [];

      for (const grp of plan.groups) {
        const spawnW = gridToWorld(grp.spawnTile.x, grp.spawnTile.y);
        const edgeOutward = {
          north: new THREE.Vector3(0, 0, -1),
          south: new THREE.Vector3(0, 0, 1),
          east: new THREE.Vector3(1, 0, 0),
          west: new THREE.Vector3(-1, 0, 0),
        }[grp.edge];
        const entries = Object.entries(grp.enemyCounts)
              .filter(([, count]) => (count ?? 0) > 0)
              .map(([kind, count]) => ({ kind: kind as EnemyKind, count: count ?? 0 }));
        const tipAnchor = anchorToSpawnTile && entries.length > 0;
        let markerOutward = edgeOutward;
        let badgeBase = new THREE.Vector3(spawnW.x, 0, spawnW.z).addScaledVector(
          edgeOutward,
          anchorToSpawnTile ? 0.36 : 3.4,
        );
        if (tipAnchor) {
          const refPath = Object.entries(grp.previewPaths).find(([, pts]) => pts && pts.length >= 2)?.[1];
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
        this.activeEdgeBadgeAnchors.push({ pos: badgeBase.clone(), normal: markerOutward.clone() });
        const sideways = new THREE.Vector3(-markerOutward.z, 0, markerOutward.x);
        // The Tonight panel and fall tags already say who is coming.
        entries.slice(0, 0).forEach((entry, index) => {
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
          const labelY = entry.kind === 'pale_stag' ? 2.40 : entry.kind === 'raccoon' ? 1.42 : 1.24;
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

          const isBoss = kind === 'pale_stag';
          const pts: THREE.Vector3[] = [];
          for (let idx = 0; idx < path.length; idx++) {
            const p = path[idx];
            const w = gridToWorld(p.x, p.y);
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
          if (anchorToSpawnTile) {
            const p0 = pts[0];
            const p1 = pts[1];
            const dx = p0.x - p1.x;
            const dz = p0.z - p1.z;
            const len = Math.hypot(dx, dz);
            const tipDir = len > 0.01 ? new THREE.Vector3(dx / len, 0, dz / len) : markerOutward;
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
          } else {
            const entrance = pts[0].clone();
            pts.unshift(entrance.clone().addScaledVector(edgeOutward, 1.4));
            pts.unshift(entrance.clone().addScaledVector(edgeOutward, 3.4));
          }

          const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal', 0.5);
          const totalLen = Math.max(0.5, curve.getLength());
          const litColor = new THREE.Color(isBoss ? this.waveRouteColor(kind) : '#5A4A40');
          const seedBase = grp.spawnTile.x * 3.7 + grp.spawnTile.y * 1.9 + kIdx * 5.3;

          // Longer, curve-conforming static mop-brush strokes that bend smoothly around corners
          let prng = Math.floor(Math.abs(seedBase * 997)) + 131;
          const rand = () => {
            prng = (prng * 1664525 + 1013904223) >>> 0;
            return prng / 4294967296;
          };

          // The route is where they will walk, so it is drawn as their footprints
          const baseW = isBoss ? 0.28 : 0.19;
          const baseLen = baseW * 1.5;
          const maxLat = 0.05;
          const tracks = this.pawTexs;

          let dist = rand() * 0.14;
          let strokeIdx = 0;
          let prevLat = (rand() - 0.5) * maxLat;
          while (dist < totalLen - 0.25) {
            const strokeLen = Math.min(totalLen - dist, baseLen);
            const dStart = dist;
            const dEnd = dist + strokeLen;
            const latStart = prevLat * 0.6 + (rand() - 0.5) * maxLat * 0.55;
            const latEnd = (rand() - 0.5) * maxLat;
            prevLat = latEnd;

            const segs = Math.max(8, Math.round(strokeLen * 10));
            const wScale = 0.94 + rand() * 0.12;
            const dashTex = tracks[Math.floor(rand() * tracks.length)];
            // Translucent strokes let overlapping routes and washes mingle like wet pigment.
            const baseOpacity = isBoss ? 0.62 : 0.44;
            const opacity = baseOpacity * (0.76 + rand() * 0.24);

            const fillMat = createFlatMaterial({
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
            dashMesh.renderOrder = 9;
            dashMesh.raycast = () => {};
            this.waveLayer.add(dashMesh);
            this.waveRibbonMats.push(fillMat);
            this.waveRibbonMeta.push({ mesh: dashMesh, pathT: (dStart + dEnd) * 0.5 / totalLen, isBoss });

            dist += strokeLen * (2.9 + rand() * 0.2);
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
    visible: boolean,
    path = false,
    /** Mark the useful tiles as boldly as the path's. */
    bold = false
  ): void {
    this.validTilesGroup.visible = visible && validTiles.length > 0;
    if (!this.validTilesGroup.visible) return;

    const usefulTiles = new Set(linkTiles.map(({ x, y }) => `${x},${y}`));
    const marks = validTiles.map(({ x, y }) => {
      const useful = usefulTiles.has(`${x},${y}`);
      const powered = grid[y][x].isConnectedToFire;
      return { x, y, materialIndex: grid[y][x].terrain === 'creek' ? 4 : path || (bold && useful) ? PATH_MARK : Number(powered) + 2 * Number(useful) };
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

  public updatePlacementPreview(
    pos: GridPos | null,
    cardTileId: CardTileKind | null,
    valid: boolean,
    willAutoBridge: boolean,
    grid: TileNode[][],
    time: number,
    linkRange = LINK_RANGE,
    previewLinks?: { neighborPositions: GridPos[]; relayRadius?: number },
    lanternRadius = LANTERN_LIGHT_RADIUS,
    extra?: PlacementPreviewExtra,
  ): void {
    if (!pos || !cardTileId || !isInBounds(pos.x, pos.y)) {
      this.ghostGroup.visible = false;
      this.placementRangeGroup.visible = false;
      this.previewPulseMats = [];
      this.relicWakeMeshes = [];
      this.lastPreviewKey = '';
      return;
    }

    const w = gridToWorld(pos.x, pos.y);
    const tile = grid[pos.y][pos.x];
    const y = this.getTileTopY(grid, pos.x, pos.y) + 0.04;
    const colorHex = valid ? (willAutoBridge ? '#6AA4B0' : '#6DA35D') : '#C24B4A';

    this.ghostGroup.visible = true;
    this.ghostGroup.position.set(w.x, 0, w.z);
    this.ghostOutline.position.y = y;
    const outlineMat = this.ghostOutline.material as THREE.LineBasicMaterial;
    const fillMat = this.ghostFill.material as THREE.ShaderMaterial;
    outlineMat.color.set(colorHex);
    fillMat.uniforms.uColor.value.set(colorHex);
    fillMat.uniforms.uOpacity.value = (valid ? 0.68 : 0.72) + Math.sin(time * 5.0) * 0.1;
    this.placementBrushTex.rotation = Math.sin(time * 0.9) * 0.05;

    const lanternLinks = valid && (cardTileId === 'lantern' || (cardTileId === 'path' && previewLinks?.neighborPositions.length))
      ? previewLinks ?? previewPlacementLinks(grid, pos, cardTileId, linkRange)
      : null;
    const neighborKey = lanternLinks?.neighborPositions.map(({ x, y }) => `${x},${y}`).join(';') ?? '';
    const modifier = extra?.modifier ?? null;
    const isHighGround = Boolean(extra?.isHighGround || tile.isCliff || tile.elevation >= HILL_TOP);
    const isThorn = Boolean(tile.isThorn);
    const wakeRadius = previewLinks?.relayRadius ?? lanternRadius;
    const relicKey = cardTileId === 'lantern' && extra?.relicPositions?.length
      ? extra.relicPositions.map((p) => `${p.x},${p.y}`).join(';')
      : '';
    let beeTargets: Array<{ p: GridPos; lit: boolean }> | null = null;
    let beeKey = '';
    if (valid && cardTileId === 'beehive' && modifier === 'bees') {
      const hiveRange = getTowerRange(tile.elevation, 'hive');
      const candidates = extra?.pathTiles?.length
        ? extra.pathTiles
        : grid.flat().filter((t) => t.tileId === 'path' || t.tileId === 'bridge').map((t) => t.gridPos);
      beeTargets = [];
      for (const p of candidates) {
        if (!isInBounds(p.x, p.y) || !isWithinTowerRange(pos, p, hiveRange)) continue;
        const lit = extra?.isLit ? extra.isLit(p) : grid[p.y][p.x].isConnectedToFire;
        beeTargets.push({ p, lit });
      }
      beeKey = beeTargets.map((b) => `${b.p.x},${b.p.y}:${b.lit ? 1 : 0}`).join(';');
    }
    const key = `${pos.x},${pos.y}|${cardTileId}|${valid ? 1 : 0}|${willAutoBridge ? 1 : 0}|${linkRange.toFixed(2)}|${lanternRadius.toFixed(2)}|${wakeRadius.toFixed(2)}|${neighborKey}|${modifier ?? ''}|${isHighGround ? 1 : 0}|${isThorn ? 1 : 0}|${relicKey}|${beeKey}`;
    if (key !== this.lastPreviewKey) {
      this.lastPreviewKey = key;
      this.ghostFill.geometry.dispose();
      this.ghostFill.geometry = drapedPaint(w, -0.59, 0.59, -0.59, 0.59, 0.05);
      this.previewPulseMats = [];
      this.relicWakeMeshes = [];
      this.clearGroup(this.placementRangeGroup);

      const radius = cardTileId === 'lantern' ? lanternRadius
        : cardTileId === 'beehive' ? getTowerRange(tile.elevation, 'hive')
        : cardTileId === 'acorn_tower' ? getTowerRange(tile.elevation)
        : 0;
      if (radius > 0) {
        this.addGroundPaint(this.placementRangeGroup, grid, pos, radius, valid ? selectionPaint : '#F68F84');
      }

      const boardEdge = (grid.length * TILE_SIZE) / 2;

      // b) High-ground +1 reach: show the base reach faintly and a warm straw-gold dashed outer ring.
      if (valid && (cardTileId === 'acorn_tower' || cardTileId === 'beehive') && isHighGround && radius > HIGH_REACH) {
        const innerRing = buildDrapedDashedCircle(w, radius - HIGH_REACH, boardEdge, 0.06, '#5b2d17', 0.36, 36);
        const outerRing = buildDrapedDashedCircle(w, radius, boardEdge, 0.07, '#a37233', 0.88, 48);
        this.placementRangeGroup.add(innerRing, outerRing);
      }

      // a) Night Bees Beehive preview: amber honey stipples on dark tiles, soft warm ink X on lit tiles.
      if (beeTargets) {
        for (const { p, lit } of beeTargets) {
          const pw = gridToWorld(p.x, p.y);
          const mark = new THREE.Mesh(this.previewMarkGeo, lit ? this.inkSkipMat : this.honeyMarkMat);
          mark.position.set(pw.x, this.getTileTopY(grid, p.x, p.y) + 0.075, pw.z);
          mark.renderOrder = 12;
          mark.userData.sharedGeometry = true;
          mark.userData.sharedMaterial = true;
          mark.userData.sharedTexture = true;
          mark.raycast = () => {};
          this.placementRangeGroup.add(mark);
        }
      }

      // c) Sleeping Relic Wake Halo: calm warm-gold watercolor ring around any sleeping relic this Lantern wakes.
      if (valid && cardTileId === 'lantern' && extra?.relicPositions?.length) {
        for (const rp of extra.relicPositions) {
          if (gridDist(pos, rp) > wakeRadius) continue;
          const rw = gridToWorld(rp.x, rp.y);
          const haloMat = new THREE.MeshBasicMaterial({
            map: this.bloomTex,
            color: new THREE.Color('#dba955'),
            transparent: true,
            opacity: 0.65,
            side: THREE.DoubleSide,
            depthWrite: false,
            depthTest: false,
          });
          haloMat.userData.sharedTexture = true;
          const halo = new THREE.Mesh(this.bloomRingGeo, haloMat);
          halo.position.set(rw.x, this.getTileTopY(grid, rp.x, rp.y) + 0.08, rw.z);
          halo.scale.setScalar(1.0);
          halo.renderOrder = 13;
          halo.userData.sharedGeometry = true;
          halo.userData.sharedTexture = true;
          halo.raycast = () => {};
          this.placementRangeGroup.add(halo);
          this.relicWakeMeshes.push({ mesh: halo, mat: haloMat });
          const innerRing = buildDrapedDashedCircle(rw, 0.56, boardEdge, 0.085, '#a37233', 0.85, 24);
          this.placementRangeGroup.add(innerRing);
        }
      }

      // d) Thorn hazard preview: subtle warm-rust thorny ring when extending the path over thorns.
      if (valid && cardTileId === 'path' && isThorn) {
        const thornMark = new THREE.Mesh(this.previewMarkGeo, this.thornMarkMat);
        thornMark.position.set(w.x, this.getTileTopY(grid, pos.x, pos.y) + 0.08, w.z);
        thornMark.renderOrder = 15;
        thornMark.userData.sharedGeometry = true;
        thornMark.userData.sharedMaterial = true;
        thornMark.userData.sharedTexture = true;
        thornMark.raycast = () => {};
        this.placementRangeGroup.add(thornMark);
      }
    }

    for (const pm of this.previewPulseMats) {
      pm.opacity = 0.6 + 0.4 * Math.sin(time * 7.5);
    }
    if (this.relicWakeMeshes.length > 0) {
      const pulse = Math.sin(time * 2.2);
      for (const item of this.relicWakeMeshes) {
        item.mat.opacity = 0.48 + 0.24 * pulse;
        item.mesh.scale.setScalar(0.98 + 0.06 * pulse);
      }
    }

    this.placementRangeGroup.visible = this.placementRangeGroup.children.length > 0;

  }

  /** Ephemeral hover/handoff/spotlight overlay tying HUD chips & onboarding beats directly to the 3D board. */
  public updateFocusOverlay(
    mode: 'boss_lights' | 'relics' | 'bees' | 'fire' | 'mole' | 'boar' | 'root_brute' | null,
    grid: TileNode[][],
    time: number,
    realDt: number,
    reducedMotion: boolean,
    opts: {
      relicPositions?: readonly GridPos[];
      pathTiles?: readonly GridPos[];
      isLit?: (p: GridPos) => boolean;
      snuffedLanterns?: readonly GridPos[];
      firePos?: GridPos;
      archPositions?: readonly GridPos[];
      molePositions?: readonly GridPos[];
    },
  ): void {
    const posKey = (list?: readonly GridPos[]) => (list ?? []).map((p) => `${p.x},${p.y}`).join(';');
    const key = mode === 'relics'
      ? `relics|${posKey(opts.relicPositions)}`
      : mode === 'bees'
        ? `bees|${(opts.pathTiles ?? []).map((p) => `${p.x},${p.y}:${opts.isLit?.(p) ? 1 : 0}`).join(';')}`
        : mode === 'boss_lights'
          ? `boss_lights|${posKey(opts.snuffedLanterns)}`
          : mode === 'fire'
            ? `fire|${opts.firePos ? `${opts.firePos.x},${opts.firePos.y}` : ''}|${posKey(opts.archPositions)}`
            : mode === 'mole'
              ? `mole|${posKey(opts.molePositions)}`
              : mode === 'boar' || mode === 'root_brute'
                ? `${mode}|${posKey(opts.archPositions)}`
                : '';

    if (key !== this.focusCacheKey) {
      this.focusCacheKey = key;
      this.focusPulseMeshes = [];
      this.clearGroup(this.focusGroup);
      const boardEdge = (grid.length * TILE_SIZE) / 2;

      const addHalo = (
        pos: GridPos,
        haloColor: string,
        ringColor: string,
        radius: number,
        scale: number,
        opacity: number,
        phase: number,
        lift = 0.09,
        renderOrder = 14,
      ) => {
        const w = gridToWorld(pos.x, pos.y);
        const haloMat = new THREE.MeshBasicMaterial({
          map: this.bloomTex,
          color: new THREE.Color(haloColor),
          transparent: true,
          opacity,
          side: THREE.DoubleSide,
          depthWrite: false,
          depthTest: false,
        });
        haloMat.userData.sharedTexture = true;
        const halo = new THREE.Mesh(this.bloomRingGeo, haloMat);
        halo.position.set(w.x, this.getTileTopY(grid, pos.x, pos.y) + lift, w.z);
        halo.scale.setScalar(scale);
        halo.renderOrder = renderOrder;
        halo.userData.sharedGeometry = true;
        halo.userData.sharedTexture = true;
        halo.raycast = () => {};
        this.focusGroup.add(halo);
        this.focusPulseMeshes.push({ mesh: halo, mat: haloMat, phase, baseOpacity: opacity * 0.92, baseScale: scale });
        this.focusGroup.add(buildDrapedDashedCircle(w, radius, boardEdge, lift + 0.015, ringColor, 0.96, 26));
      };

      if (mode === 'relics' && opts.relicPositions?.length) {
        opts.relicPositions.forEach((rp, idx) => addHalo(rp, '#d4922d', '#a86a19', 0.76, 1.24, 0.78, idx * 0.9));
      } else if (mode === 'fire') {
        if (opts.firePos) addHalo(opts.firePos, '#e0a238', '#b06d18', 1.5, 2.3, 0.7, 0);
      } else if (mode === 'mole' && opts.molePositions?.length) {
        opts.molePositions.forEach((mp, idx) => addHalo(mp, '#d4922d', '#a86a19', 0.72, 1.18, 0.68, idx * 0.7));
      } else if ((mode === 'boar' || mode === 'root_brute') && opts.archPositions?.length) {
        opts.archPositions.forEach((ap, idx) => addHalo(ap, '#b84b3e', '#8c3a32', 0.84, 1.24, 0.5, idx * 0.7));
      } else if (mode === 'bees' && opts.pathTiles?.length && opts.isLit) {
        for (const p of opts.pathTiles) {
          const lit = opts.isLit(p);
          const pw = gridToWorld(p.x, p.y);
          const mark = new THREE.Mesh(this.previewMarkGeo, lit ? this.inkSkipMat : this.honeyMarkMat);
          mark.position.set(pw.x, this.getTileTopY(grid, p.x, p.y) + 0.08, pw.z);
          mark.renderOrder = 14;
          mark.userData.sharedGeometry = true;
          mark.userData.sharedMaterial = true;
          mark.userData.sharedTexture = true;
          mark.raycast = () => {};
          this.focusGroup.add(mark);
        }
      } else if (mode === 'boss_lights' && opts.snuffedLanterns?.length) {
        opts.snuffedLanterns.forEach((lp, idx) => addHalo(lp, '#c85b4c', '#e27462', 0.72, 0.92, 0.34, idx * 0.7, 0.11, 15));
      }
    }

    if (mode === 'boss_lights' && opts.snuffedLanterns?.length && !reducedMotion) {
      this.focusSmokeAccum += realDt;
      if (this.focusSmokeAccum >= 0.65) {
        this.focusSmokeAccum = 0;
        for (const lp of opts.snuffedLanterns) {
          const lw = gridToWorld(lp.x, lp.y);
          this.spawnHitSparks({ x: lw.x, y: this.getTileTopY(grid, lp.x, lp.y) + 0.92, z: lw.z }, '#4b5262', 3);
        }
      }
    } else {
      this.focusSmokeAccum = 0;
    }

    const pulse = reducedMotion ? 0 : 1;
    for (const item of this.focusPulseMeshes) {
      const wave = Math.sin(time * 3.0 + item.phase) * pulse;
      item.mat.opacity = item.baseOpacity + 0.22 * wave;
      item.mesh.scale.setScalar(item.baseScale + 0.1 * wave);
    }
    this.focusGroup.visible = this.focusGroup.children.length > 0;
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
    // The wash stops at the edge of the board
    const edge = (grid.length * TILE_SIZE) / 2;
    const geometry = drapedPaint(
      center,
      Math.max(-extent, -edge - center.x), Math.min(extent, edge - center.x),
      Math.max(-extent, -edge - center.z), Math.min(extent, edge - center.z),
      0.047,
    );
    const mark = createWatercolorIndicator(geometry, radius, color, footprint);
    mark.position.set(center.x, 0, center.z);
    parent.add(mark);
  }

  public updateBuildingHover(pos: GridPos | null, grid: TileNode[][]): void {
    const tile = pos ? grid[pos.y]?.[pos.x] : undefined;
    const clearance = structureClearance(tile);
    if (!pos || !tile || clearance === 0) {
      this.buildingHoverGroup.visible = false;
      return;
    }

    const radius = tile.tileId === 'acorn_tower' ? getTowerRange(tile.elevation)
      : tile.tileId === 'beehive' ? getTowerRange(tile.elevation, 'hive')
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

  // ---------------------------------------------------------------------------
  // 4. Acorn Projectiles, each with a dark streak behind it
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

      const streak = new THREE.Mesh(this.streakGeo, this.streakMat);
      streak.userData.sharedGeometry = true;
      streak.userData.sharedMaterial = true;
      streak.raycast = () => {};
      root.add(streak);

      root.visible = false;
      this.projectileLayer.add(root);
      this.projectilePool.push({ root, acorn, streak });
    }
    return this.projectilePool[index];
  }

  public updateProjectiles(projectiles: Projectile[], grid: TileNode[][], _time: number): void {
    let usedCount = 0;

    for (const p of projectiles) {
      // Not launched yet.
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
      entry.acorn.scale.setScalar(1.13);

      // The streak points back along the throw, and is no longer than the acorn has flown
      const bt = Math.max(0, t - 0.3);
      const back = this.streakBack.set(
        fromW.x + (toW.x - fromW.x) * bt - px,
        startY + (endY - startY) * bt + Math.sin(bt * Math.PI) * p.arcHeight - py,
        fromW.z + (toW.z - fromW.z) * bt - pz,
      );
      const long = back.length();
      entry.streak.visible = long > 0.02;
      if (!entry.streak.visible) continue;
      entry.streak.position.set(px, py, pz);
      entry.streak.scale.set(1, long, 1);
      entry.streak.quaternion.setFromUnitVectors(THREE.Object3D.DEFAULT_UP, back.divideScalar(long));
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
    lights: LightSource[]
  ): void {
    // 1. Smoke off the Fire. Kept thin: where it hides the colour, the wood behind it looks unlit
    if (fireSmokeAnchor) {
      this.smokeSpawnAccum += realDt;
      if (this.smokeSpawnAccum >= 0.42 && this.smokePuffs.length < MAX_SMOKE) {
        this.smokeSpawnAccum = 0;
        const mat = new THREE.SpriteMaterial({
          map: this.smokeDabTex,
          color: new THREE.Color(nightFactor > 0.5 ? '#C4BCD0' : '#F8F2E7'),
          transparent: true,
          opacity: 0,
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
      (s.sprite.material as THREE.SpriteMaterial).opacity = 0.15 * (1 - p);
    }

    // 2. Drifting fireflies inside active lights at night
    this.fireflyMat.uniforms.uOpacity.value = Math.max(0, (nightFactor - 0.15) * 0.92);
    const showFlies = nightFactor > 0.18 && lights.length > 0;
    this.fireflyInst.visible = showFlies;
    if (showFlies) {
      for (let i = 0; i < this.fireflies.length; i++) {
        const f = this.fireflies[i];
        const src = lights[f.sourceIdx % lights.length];
        if (src.radius <= 0.2 || src.intensity <= 0.1) {
          this.instScale.setScalar(0);
          this.instMatrix.compose(this.instPos, this.instQuat, this.instScale);
          this.fireflyInst.setMatrixAt(i, this.instMatrix);
          continue;
        }
        const ang = time * f.speed + f.phase;
        this.instPos.set(
          src.x + Math.cos(ang) * f.orbitR,
          f.baseY + Math.sin(time * 1.9 + f.phase) * 0.18,
          src.z + Math.sin(ang * 0.85) * f.orbitR
        );
        const blink = 0.6 + Math.sin(time * 5.2 + f.phase * 2) * 0.4;
        this.instScale.setScalar(blink);
        this.instMatrix.compose(this.instPos, this.instQuat, this.instScale);
        this.fireflyInst.setMatrixAt(i, this.instMatrix);
      }
      this.fireflyInst.instanceMatrix.needsUpdate = true;
    }

    // 2b. Daytime floating pollen motes (fade gently into Night fireflies)
    const pollenAlpha = Math.max(0, 1 - nightFactor * 2.0) * 0.56;
    this.pollenMat.uniforms.uOpacity.value = pollenAlpha;
    this.pollenInst.visible = pollenAlpha > 0.02;

    // 2d. Fluttering Dusk Birds scattering upward as night falls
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
      const flap = Math.sin(time * bird.flapSpeed + bird.phase) * 0.75;
      bird.wingL.rotation.z = flap;
      bird.wingR.rotation.z = -flap;
      const sc = 1 - Math.max(0, (bird.age / bird.life - 0.65) / 0.35);
      bird.group.scale.setScalar(Math.max(0.05, sc));
    }

    // Visual follow-through for each sting already resolved by the simulation: a ragged stream, then a knot round the raider
    let specks = 0;
    for (let i = this.stingFlights.length - 1; i >= 0; i--) {
      const flight = this.stingFlights[i];
      flight.age += realDt;
      const { from, to, life, ember } = flight;
      if (flight.age >= life + SWARM_LINGER) {
        this.stingFlights.splice(i, 1);
        continue;
      }
      const dx = to.x - from.x;
      const dz = to.z - from.z;
      const distance = Math.hypot(dx, dz) || 1;
      const colors = ember ? EMBER_COLORS : SWARM_COLORS;
      const end = Math.max(0, (flight.age - life) / SWARM_LINGER);
      for (let k = 0; k < (ember ? EMBER_SPECKS : SWARM_SPECKS) && specks < MAX_SPECKS; k++) {
        const own = k * 2.39996 + flight.luck;
        // Stragglers leave later, and all of them arrive together
        const late = (k % 8) / 8 * 0.38;
        const t = Math.min(1, flight.age / life);
        const along = Math.max(0, (t - late) / (1 - late));
        if (along <= 0) continue;
        const sway = Math.sin(along * Math.PI) * flight.bend;
        const loose = (0.06 + 0.13 * ((k * 0.618) % 1)) * (ember ? 0.7 : 1);
        const turn = own + flight.age * (ember ? 5 : 15 + (k % 5) * 3);
        this.instPos.lerpVectors(from, to, along);
        this.instPos.x += (dz / distance) * sway + Math.cos(turn) * loose;
        this.instPos.z += -(dx / distance) * sway + Math.sin(turn) * loose;
        this.instPos.y += Math.sin(along * Math.PI) * 0.16 + Math.sin(turn * 1.3 + k) * loose * 0.8 + (ember ? end * 0.2 : 0);
        this.instScale.setScalar((0.65 + 0.5 * ((k * 0.382) % 1)) * (1 - end * end));
        this.instMatrix.compose(this.instPos, this.instQuat.identity(), this.instScale);
        this.speckInst.setMatrixAt(specks, this.instMatrix);
        this.speckInst.setColorAt(specks++, colors[k % colors.length]);
      }
    }
    this.speckInst.count = specks;
    if (specks) {
      this.speckInst.instanceMatrix.needsUpdate = true;
      if (this.speckInst.instanceColor) this.speckInst.instanceColor.needsUpdate = true;
    }

    // 3. Burst particles (single pre-allocated InstancedMesh)
    let sparkCount = 0;
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.age += realDt;
      if (p.age >= p.life) {
        this.particles.splice(i, 1);
        this.sparkFreePool.push(p);
        continue;
      }
      const t = p.age / p.life;
      p.vel.y -= p.gravity * realDt;
      p.pos.addScaledVector(p.vel, realDt);
      p.rot.x += realDt * 4;
      p.rot.y += realDt * 5;
      this.instQuat.setFromEuler(p.rot);
      this.instScale.setScalar(p.startScale + (p.endScale - p.startScale) * t);
      this.instMatrix.compose(p.pos, this.instQuat, this.instScale);
      this.sparkInst.setMatrixAt(sparkCount, this.instMatrix);
      this.sparkInst.setColorAt(sparkCount, p.color);
      sparkCount++;
    }
    this.sparkInst.count = sparkCount;
    if (sparkCount > 0) {
      this.sparkInst.instanceMatrix.needsUpdate = true;
      if (this.sparkInst.instanceColor) this.sparkInst.instanceColor.needsUpdate = true;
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
      (r.mesh.material as THREE.ShaderMaterial).uniforms.uOpacity.value = (r.opacity ?? 0.88) * Math.pow(1 - t, 1.15);
    }

    // 5. Floating canvas-sprite text (cached textures; only dispose if evicted and unused)
    for (let i = this.floatingTexts.length - 1; i >= 0; i--) {
      const ft = this.floatingTexts[i];
      ft.age += realDt;
      if (ft.age >= ft.life) {
        this.textLayer.remove(ft.sprite);
        this.floatingTexts.splice(i, 1);
        if (
          this.evictedFloatingTextures.has(ft.texture)
          && !this.floatingTexts.some((other) => other.texture === ft.texture)
        ) {
          this.evictedFloatingTextures.delete(ft.texture);
          ft.texture.dispose();
        }
        (ft.sprite.material as THREE.Material).dispose();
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
    const mat = createFlatMaterial({
      map: this.bloomTex,
      color,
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

  public spawnSnapSparks(from: GridPos, to: GridPos): void {
    const fw = gridToWorld(from.x, from.y);
    const tw = gridToWorld(to.x, to.y);
    this.spawnHitSparks({ x: (fw.x + tw.x) * 0.5, y: 0.85, z: (fw.z + tw.z) * 0.5 }, '#FF9838', 12);
  }

  public spawnDustPuff(pos: { x: number; y?: number; z: number }): void {
    this.spawnHitSparks({ x: pos.x, y: pos.y ?? 0.2, z: pos.z }, '#D2BC96', 6);
  }

  public spawnDuskBirds(firePos: GridPos = FIRE_POS): void {
    const w = gridToWorld(firePos.x, firePos.y);
    const count = 9;
    for (let i = 0; i < count; i++) {
      const group = new THREE.Group();
      const wingL = new THREE.Mesh(this.birdWingGeo, this.birdMat);
      const wingR = new THREE.Mesh(this.birdWingGeo, this.birdMat);
      wingL.scale.x = -1;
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
        flapSpeed: 13 + Math.random() * 5,
        phase: Math.random() * Math.PI * 2,
      });
    }
  }

  public spawnApiarySting(
    fromPos: GridPos,
    toPos: { x: number; y: number },
    ember = false,
  ): void {
    const fw = gridToWorld(fromPos.x, fromPos.y);
    const tw = gridToWorld(toPos.x, toPos.y);
    const fromY = this.currentGrid ? this.getTileTopY(this.currentGrid, fromPos.x, fromPos.y) : 0.12;
    const toY = this.currentGrid ? this.getTileTopY(this.currentGrid, Math.round(toPos.x), Math.round(toPos.y)) : 0.12;
    const from = new THREE.Vector3(fw.x, fromY + 0.34, fw.z);
    const to = new THREE.Vector3(tw.x, toY + 0.30, tw.z);
    const paired = this.stingFlights.some((flight) => flight.age === 0 && flight.from.equals(from));
    this.stingFlights.push({
      ember,
      from,
      to,
      age: paired ? -0.095 : 0,
      life: 0.24 + Math.min(0.17, from.distanceTo(to) * 0.052),
      bend: paired ? -0.20 : 0.16,
      luck: Math.random() * Math.PI * 2,
    });
  }

  public spawnBreach(path: GridPos[], grid: TileNode[][]): void {
    const stepCount = Math.min(path.length, 16);
    for (let i = 0; i < stepCount; i++) {
      const p = path[i];
      const w = gridToWorld(p.x, p.y);
      const topY = this.getTileTopY(grid, p.x, p.y);
      const isEnd = i === stepCount - 1;
      const mat = createFlatMaterial({
        map: this.bloomTex,
        color: isEnd ? '#FF6B5B' : '#D9534F',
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

  private getSparkColor(color: string): THREE.Color {
    let col = this.sparkColorCache.get(color);
    if (!col) {
      col = new THREE.Color(color);
      this.sparkColorCache.set(color, col);
    }
    return col;
  }

  public spawnHitSparks(
    pos: { x: number; y: number; z: number },
    color = '#FFE6A8',
    count = 7,
    palette?: string[]
  ): void {
    for (let i = 0; i < count; i++) {
      // Ring-buffer eviction of oldest spark when at MAX_SPARKS, reusing slot objects to avoid GC
      let p: BurstParticle;
      if (this.particles.length >= MAX_SPARKS) {
        p = this.particles.shift()!;
      } else {
        p = this.sparkFreePool.pop() ?? {
          pos: new THREE.Vector3(),
          rot: new THREE.Euler(),
          vel: new THREE.Vector3(),
          color: new THREE.Color(),
          age: 0,
          life: 0,
          gravity: 5.5,
          startScale: 1.0,
          endScale: 0.15,
        };
      }
      const pick = palette && palette.length > 0 ? palette[i % palette.length] : color;
      const angle = Math.random() * Math.PI * 2;
      const spd = 0.8 + Math.random() * 1.9;
      p.pos.set(pos.x, pos.y, pos.z);
      p.rot.set(0, 0, 0);
      p.vel.set(Math.cos(angle) * spd, 1.3 + Math.random() * 1.8, Math.sin(angle) * spd);
      p.color.copy(this.getSparkColor(pick));
      p.age = 0;
      p.life = 0.36 + Math.random() * 0.24;
      p.gravity = 5.5;
      p.startScale = 1.0;
      p.endScale = 0.15;
      this.particles.push(p);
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

  private renderFloatingTextTexture(text: string, color: string): CachedFloatingText {
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d')!;
    const font = '600 40px "Crimson Pro", Georgia, serif';
    ctx.font = font;
    const w = Math.min(920, Math.ceil(ctx.measureText(text).width) + 52);
    const h = 80;
    canvas.width = w;
    canvas.height = h;
    ctx.font = font;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    // Brushed lettering: pigment with a wet halo, not a box
    ctx.lineJoin = 'round';
    ctx.shadowColor = this.isNight ? 'rgba(35,36,44,.7)' : 'rgba(255,247,224,1)';
    ctx.shadowBlur = 12;
    ctx.strokeStyle = this.isNight ? 'rgba(35,36,44,.82)' : 'rgba(255,247,224,.96)';
    ctx.lineWidth = 7;
    ctx.strokeText(text, w * 0.5, 42, w - 24);
    ctx.shadowBlur = 0;
    ctx.fillStyle = this.isNight ? `#${new THREE.Color(color).lerp(new THREE.Color('#F2E8D2'), 0.55).getHexString()}` : '#482F22';
    ctx.fillText(text, w * 0.5, 42, w - 24);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.minFilter = THREE.LinearFilter;
    texture.userData.sharedTexture = true;
    return { texture, w, h };
  }

  private evictFloatingTextCache(): void {
    while (this.floatingTextCache.size > MAX_FLOATING_TEXT_CACHE) {
      const oldest = this.floatingTextCache.entries().next().value;
      if (!oldest) break;
      const [oldKey, oldEntry] = oldest;
      this.floatingTextCache.delete(oldKey);
      if (this.floatingTexts.some((ft) => ft.texture === oldEntry.texture)) {
        this.evictedFloatingTextures.add(oldEntry.texture);
      } else {
        oldEntry.texture.dispose();
      }
    }
  }

  public spawnFloatingText(pos: { x: number; y: number; z: number }, text: string, color = '#FFF1C9'): void {
    if (/^lit[!.]?$/i.test(text.trim())) return;
    const key = `${this.isNight ? 1 : 0}|${color}|${text}`;
    let cached = this.floatingTextCache.get(key);
    if (cached) {
      this.floatingTextCache.delete(key);
      this.floatingTextCache.set(key, cached);
    } else {
      cached = this.renderFloatingTextTexture(text, color);
      this.floatingTextCache.set(key, cached);
      this.evictFloatingTextCache();
    }
    const mat = new THREE.SpriteMaterial({
      map: cached.texture, toneMapped: false,
      transparent: true,
      depthTest: false,
      depthWrite: false,
    });
    mat.userData.sharedTexture = true;
    const sprite = new THREE.Sprite(mat);
    sprite.position.set(pos.x, pos.y, pos.z);
    sprite.scale.set(cached.w / 150, cached.h / 150, 1);
    sprite.renderOrder = 40;
    sprite.userData.sharedTexture = true;
    sprite.raycast = () => {};
    this.textLayer.add(sprite);

    this.floatingTexts.push({
      sprite,
      texture: cached.texture,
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
    this.clearGroup(this.previewLayer);
    this.clearGroup(this.waveLayer);
    this.clearGroup(this.projectileLayer);
    this.clearGroup(this.particleLayer);
    this.clearGroup(this.ambientLayer);
    this.clearGroup(this.textLayer);
    this.lastPreviewKey = '';
    this.projectilePool = [];
    this.particles = [];
    this.sparkFreePool = [];
    this.rings = [];
    this.floatingTexts = [];
    for (const entry of this.floatingTextCache.values()) {
      entry.texture.dispose();
    }
    this.floatingTextCache.clear();
    for (const tex of this.evictedFloatingTextures) {
      tex.dispose();
    }
    this.evictedFloatingTextures.clear();
    this.smokePuffs = [];
    this.fireflies = [];
    this.waveRibbonMats = [];
    this.waveRibbonMeta = [];
    this.waveChevrons = [];
    this.previewPulseMats = [];
    this.relicWakeMeshes = [];
    this.focusPulseMeshes = [];
    this.focusCacheKey = '';
    this.clearGroup(this.focusGroup);
    this.duskBirds = [];
    this.stingFlights = [];
    this.currentGrid = null;

    this.sparkColorCache.clear();
    this.streakMat.dispose();

    this.sparkGeo.dispose();
    (this.sparkInst.material as THREE.Material).dispose();
    this.sparkInst.dispose();
    this.bloomRingGeo.dispose();
    this.fireflyGeo.dispose();
    this.pollenGeo.dispose();
    this.birdWingGeo.dispose();
    this.acornBodyGeo.dispose();
    this.acornCapGeo.dispose();
    this.streakGeo.dispose();
    this.speckInst.geometry.dispose();
    (this.speckInst.material as THREE.Material).dispose();
    this.speckInst.dispose();
    this.bloomTex.dispose();
    this.placementBrushTex.dispose();
    this.previewMarkGeo.dispose();
    this.honeyRingTex.dispose();
    this.inkSkipTex.dispose();
    this.thornRingTex.dispose();
    this.honeyMarkMat.dispose();
    this.inkSkipMat.dispose();
    this.thornMarkMat.dispose();
    this.validTileGeo.dispose();
    for (const mat of this.placementMarkMaterials) {
      (mat.uniforms.uMap?.value as THREE.Texture | undefined)?.dispose();
      mat.dispose();
    }
    this.smokeDabTex.dispose();
    for (const tex of [...this.routeDashTexs, ...this.pawTexs]) {
      tex.dispose();
    }
    this.routeChevronTex.dispose();
    this.routeWashStripTex.dispose();
    this.acornBodyMat.dispose();
    this.acornCapMat.dispose();
    this.strings.dispose();
    this.fireflyMat.dispose();
    this.pollenMat.dispose();
    this.birdMat.dispose();
  }
}
