import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import {
  GRID_SIZE,
  FIRE_POS,
  MAX_LIGHTS,
  PALETTE,
  TILE_SIZE,
  gridToWorld,
  isInBounds,
} from '../../game/constants';
import type { GridPos, LandmarkKind, LandmarkNode, TileNode } from '../../game/types';
import { BRIDGE_HALF_LENGTH, FIRE_PROP_OFFSET, FIRE_LINK_ANCHOR, bridgeDeckHeight, getVillageFootpaths } from '../villageLayout';
import { drawFernFrond, drawFlowers, drawGrassTuft, drawStone, paintMeadowWashes } from '../meadowPainting';
import { traceWaterLayout, type CreekPath } from '../waterLayout';
import { attachGlbAsset, bumpGlbAttachVersion, getCachedSockets, mergeStaticColorMeshes } from './glbLoader';
import {
  addInkOutline,
  createFlatInkEdges,
  createPainterlyMaterial,
  toSrgbColor,
  type PainterlyMaterialOptions,
  type PainterlyUniforms,
} from '../shaders/painterlyShader';
import {
  getBarkTexture,
  getBerryLeafWashTexture,
  getBrickTexture,
  getCobbleTexture,
  getGlowHaloTexture,
  getThatchTexture,
  getWaterTexture,
  getWoodTexture,
} from '../textures';

export interface BuiltTileAnimRefs {
  waterwheel?: THREE.Object3D;
  bell?: THREE.Object3D;
  bellPivot?: THREE.Object3D;
  lanternPivot?: THREE.Object3D;
  flameGroup?: THREE.Object3D;
  lanternBulb?: THREE.Mesh;
  lanternGlowMat?: THREE.ShaderMaterial;
  canopy?: THREE.Object3D;
  lilyPads?: THREE.Object3D[];
  acornTowerRing?: THREE.Object3D;
  hitGroup?: THREE.Object3D;
  syncPath?: () => void;
  tileBaseMat?: THREE.ShaderMaterial;
  putOutOverlay?: THREE.Object3D;
  litOverlay?: THREE.Object3D;
  smokeAnchor?: THREE.Vector3;
  waterMat?: THREE.ShaderMaterial;
  glowHalos?: THREE.Sprite[];
  fireGlowHalo?: THREE.Sprite;
  fireFlameScale?: THREE.Vector3;
  bees?: THREE.Object3D[];
  landmarkBadge?: THREE.Sprite;
  landmarkWake?: number;
  landmarkWasLit?: boolean;
  lanternWasLit?: boolean;
  lanternRelitAt?: number;
  lastVisualTime?: number;
}

export interface BuiltTileVisual {
  group: THREE.Group;
  animRefs: BuiltTileAnimRefs;
}

// ---------------------------------------------------------------------------
// Per-key shared static material cache (avoids hundreds of duplicate shaders)
// ---------------------------------------------------------------------------

const tileMatCache = new Map<string, THREE.ShaderMaterial>();
const sprigMatCache = new Map<string, THREE.ShaderMaterial>();
const washMatCache = new Map<string, THREE.ShaderMaterial>();
let cachedSharedUniformsRef: PainterlyUniforms | null = null;
let cachedFoliageSprigTex: THREE.CanvasTexture | null = null;
let cachedPineBoughTex: THREE.CanvasTexture | null = null;
let cachedFernClusterTex: THREE.CanvasTexture | null = null;
let cachedOchreWashTex: THREE.CanvasTexture | null = null;
const creekEdgeMaskCache = new Map<string, THREE.CanvasTexture>();
let lastBuildGrid: TileNode[][] | null = null;
const creekSamplesByGrid = new WeakMap<TileNode[][], Map<TileNode, CreekSplineSample[]>>();

interface CreekSplineSample {
  x: number;
  z: number;
  tx: number;
  tz: number;
  nx: number;
  nz: number;
  arcLen: number;
  halfW: number;
}

type BotanicalKind = 'oak' | 'pine' | 'fern' | 'grass' | 'flower' | 'reed';

function ensureSharedCacheScope(shared: PainterlyUniforms): void {
  if (cachedSharedUniformsRef !== shared) {
    clearTileMaterialCache();
    cachedSharedUniformsRef = shared;
  }
}

function getSharedTileMat(
  shared: PainterlyUniforms,
  opts: PainterlyMaterialOptions
): THREE.ShaderMaterial {
  ensureSharedCacheScope(shared);
  const mapKey = opts.map ? opts.map.uuid : 'none';
  const uvKey = opts.uvScale ? `${opts.uvScale[0]},${opts.uvScale[1]}` : '1,1';
  const key = [
    String(opts.color),
    mapKey,
    uvKey,
    String(opts.emissive ?? 0),
    String(opts.emissiveStrength ?? 0),
    opts.isEnemy ? 1 : 0,
    opts.isWater ? 1 : 0,
    opts.isFoliage ? 1 : 0,
    opts.isBloomCrown ? 1 : 0,
    String(opts.alpha ?? 1),
    opts.doubleSided ? 1 : 0,
    opts.alwaysLit ? 1 : 0,
    String(opts.unlitTint ?? ''),
    String(opts.inkBias ?? 0.1),
    String(opts.normalScale ?? ''),
    String(opts.roughness ?? ''),
    String(opts.metalness ?? ''),
  ].join('|');

  const cached = tileMatCache.get(key);
  if (cached) return cached;
  const mat = createPainterlyMaterial(shared, opts);
  mat.userData.sharedMaterial = true;
  tileMatCache.set(key, mat);
  return mat;
}

/** Dispose cached shared tile, sprig, and wash materials (call on full engine teardown). */
export function clearTileMaterialCache(): void {
  for (const mat of tileMatCache.values()) {
    mat.dispose();
  }
  tileMatCache.clear();
  for (const mat of sprigMatCache.values()) {
    mat.dispose();
  }
  sprigMatCache.clear();
  for (const mat of washMatCache.values()) {
    mat.dispose();
  }
  washMatCache.clear();
  cachedSharedUniformsRef = null;
}

// ---------------------------------------------------------------------------
// Hand-inked geometry wobble & alpha-cutout botanical sprig textures
// ---------------------------------------------------------------------------

/** Deterministic gentle 3D vertex wobble so nothing reads as a ruler-straight CAD primitive. */
function wobbleGeo<T extends THREE.BufferGeometry>(
  geo: T,
  amp = 0.014,
  freq = 9.0,
  seed = 1.0
): T {
  const pos = geo.attributes.position as THREE.BufferAttribute | undefined;
  if (!pos) return geo;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const n1 = Math.sin(x * freq + y * freq * 0.71 + seed * 1.93);
    const n2 = Math.cos(y * freq * 1.17 + z * freq * 0.83 - seed * 2.41);
    const n3 = Math.sin(z * freq * 0.91 - x * freq * 1.11 + seed * 3.17);
    pos.setXYZ(i, x + n1 * amp, y + n2 * amp * 0.72, z + n3 * amp);
  }
  geo.computeVertexNormals();
  return geo;
}

/** Cached hand-painted ink-and-watercolor rounded oak/storybook leaf cluster texture. */
function getFoliageSprigTexture(): THREE.CanvasTexture {
  if (cachedFoliageSprigTex) return cachedFoliageSprigTex;

  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, size, size);

  const drawOakLeaf = (
    cx: number,
    cy: number,
    len: number,
    wid: number,
    angle: number,
    baseHex: string,
    tipHex: string,
    edgeHex: string
  ) => {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(angle);

    // Fuller scalloped storybook oak silhouette (rounded lobes, no spiky tips!)
    const path = new Path2D();
    path.moveTo(0, 2);
    path.bezierCurveTo(-wid * 0.65, -len * 0.08, -wid * 1.15, -len * 0.22, -wid * 0.84, -len * 0.36);
    path.bezierCurveTo(-wid * 1.24, -len * 0.46, -wid * 1.18, -len * 0.68, -wid * 0.72, -len * 0.74);
    path.bezierCurveTo(-wid * 0.92, -len * 0.92, -wid * 0.44, -len * 1.06, 0, -len);
    path.bezierCurveTo(wid * 0.44, -len * 1.06, wid * 0.92, -len * 0.92, wid * 0.72, -len * 0.74);
    path.bezierCurveTo(wid * 1.18, -len * 0.68, wid * 1.24, -len * 0.46, wid * 0.84, -len * 0.36);
    path.bezierCurveTo(wid * 1.15, -len * 0.22, wid * 0.65, -len * 0.08, 0, 2);
    path.closePath();

    const grad = ctx.createLinearGradient(0, 0, 0, -len);
    grad.addColorStop(0, baseHex);
    grad.addColorStop(0.58, tipHex);
    grad.addColorStop(1, edgeHex);
    ctx.fillStyle = grad;
    ctx.fill(path);

    // Subtle stippled shading near base of leaf
    ctx.fillStyle = 'rgba(52, 36, 27, 0.14)';
    for (let d = 0; d < 5; d++) {
      const dx = (d - 2) * wid * 0.24;
      const dy = -len * (0.22 + (d % 2) * 0.16);
      ctx.beginPath();
      ctx.arc(dx, dy, 1.5, 0, Math.PI * 2);
      ctx.fill();
    }

    // Crisp walnut-sepia dip-pen outline
    ctx.strokeStyle = PALETTE.inkBrown;
    ctx.lineWidth = 3.1;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.stroke(path);

    // Delicate midrib & branching lateral veins
    ctx.lineWidth = 1.65;
    ctx.beginPath();
    ctx.moveTo(0, -1);
    ctx.quadraticCurveTo(wid * 0.08, -len * 0.46, 0, -len * 0.88);
    ctx.stroke();

    ctx.lineWidth = 1.2;
    for (const f of [0.28, 0.52, 0.74]) {
      const y0 = -len * f;
      const span = wid * (0.58 + (1 - Math.abs(f - 0.5)) * 0.25);
      ctx.beginPath();
      ctx.moveTo(0, y0);
      ctx.quadraticCurveTo(-span * 0.45, y0 - len * 0.04, -span * 0.72, y0 - len * 0.12);
      ctx.moveTo(0, y0);
      ctx.quadraticCurveTo(span * 0.45, y0 - len * 0.04, span * 0.72, y0 - len * 0.12);
      ctx.stroke();
    }

    ctx.restore();
  };

  // Gnarled short woody twig stem
  ctx.strokeStyle = PALETTE.inkBrown;
  ctx.lineWidth = 4.6;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(64, 120);
  ctx.quadraticCurveTo(60, 94, 65, 68);
  ctx.stroke();

  // Lush rounded storybook cluster of overlapping oak leaves
  drawOakLeaf(54, 102, 50, 22, -1.04, '#56753A', '#7E9F54', '#C5D59B');
  drawOakLeaf(74, 102, 50, 22, 1.02, '#547238', '#7B9B52', '#C2D297');
  drawOakLeaf(48, 86, 56, 24, -0.58, '#5E7F3E', '#8BAE60', '#D0DDB0');
  drawOakLeaf(80, 86, 56, 24, 0.56, '#5D7D3D', '#88AA5D', '#CEDBA8');
  drawOakLeaf(60, 74, 58, 25, -0.22, '#688B45', '#9AB96C', '#DCE5BE');
  drawOakLeaf(70, 74, 56, 24, 0.25, '#668843', '#96B569', '#D9E2BA');
  drawOakLeaf(64, 66, 54, 24, 0.02, '#73974D', '#A7C278', '#E6E9CB');

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.NoColorSpace;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  tex.userData.sharedTexture = true;
  cachedFoliageSprigTex = tex;
  return tex;
}

/** Cached hand-inked tiered evergreen pine/spruce conifer bough texture. */
function getPineBoughTexture(): THREE.CanvasTexture {
  if (cachedPineBoughTex) return cachedPineBoughTex;

  const w = 128;
  const h = 160;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, w, h);

  // Subtle tapered trunk center
  ctx.fillStyle = '#5D4837';
  ctx.strokeStyle = PALETTE.inkBrown;
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.moveTo(59, 152);
  ctx.lineTo(62, 18);
  ctx.lineTo(66, 18);
  ctx.lineTo(69, 152);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  const drawTier = (
    topY: number,
    botY: number,
    halfW: number,
    scallops: number,
    darkHex: string,
    midHex: string,
    tipHex: string
  ) => {
    const cx = w * 0.5;
    const path = new Path2D();
    path.moveTo(cx, topY);
    // Right drooping bough edge
    path.quadraticCurveTo(cx + halfW * 0.55, (topY + botY) * 0.5 - 3, cx + halfW, botY);
    // Scalloped drooping bottom needles from right to left
    const step = (halfW * 2) / scallops;
    for (let i = 0; i < scallops; i++) {
      const x1 = cx + halfW - i * step;
      const x2 = x1 - step;
      const xm = (x1 + x2) * 0.5;
      const dip = i === Math.floor(scallops * 0.5) ? 10 : 6 + (i % 2) * 3;
      const lift = i % 2 === 0 ? -4 : -2;
      path.quadraticCurveTo(xm, botY + dip, x2, botY + lift);
    }
    // Left drooping bough edge back to apex
    path.quadraticCurveTo(cx - halfW * 0.55, (topY + botY) * 0.5 - 3, cx, topY);
    path.closePath();

    const grad = ctx.createLinearGradient(cx, topY, cx, botY + 8);
    grad.addColorStop(0, tipHex);
    grad.addColorStop(0.55, midHex);
    grad.addColorStop(1, darkHex);
    ctx.fillStyle = grad;
    ctx.fill(path);

    // Fine diagonal needle hatching inside tier
    ctx.save();
    ctx.clip(path);
    ctx.strokeStyle = 'rgba(52, 36, 27, 0.34)';
    ctx.lineWidth = 1.25;
    ctx.lineCap = 'round';
    const rows = 3;
    for (let r = 0; r < rows; r++) {
      const ry = topY + ((botY - topY) * (r + 0.55)) / rows;
      const rw = halfW * ((r + 0.7) / rows) * 0.92;
      const count = 5 + r * 3;
      for (let k = 0; k < count; k++) {
        const kx = cx - rw + (k / (count - 1)) * rw * 2;
        const slant = (kx - cx) * 0.14;
        ctx.beginPath();
        ctx.moveTo(kx, ry - 6);
        ctx.lineTo(kx + slant, ry + 8);
        ctx.stroke();
      }
    }
    ctx.restore();

    // Crisp dark walnut-sepia ink contour
    ctx.strokeStyle = PALETTE.inkBrown;
    ctx.lineWidth = 3.0;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.stroke(path);
  };

  // Bottom to top overlapping drooping evergreen spruce tiers
  drawTier(88, 144, 58, 7, '#3D5741', '#547353', '#7A9770');
  drawTier(58, 114, 49, 6, '#435F46', '#5E7E5B', '#86A27B');
  drawTier(32, 84, 38, 5, '#4A684C', '#678863', '#92AC86');
  drawTier(8, 54, 26, 4, '#527153', '#72946D', '#A4BC98');

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.NoColorSpace;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  tex.userData.sharedTexture = true;
  cachedPineBoughTex = tex;
  return tex;
}

/** Cached airy curled woodland fern & wild grass tuft texture. */
function getFernClusterTexture(): THREE.CanvasTexture {
  if (cachedFernClusterTex) return cachedFernClusterTex;

  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, size, size);

  const drawFrond = (
    baseX: number,
    baseY: number,
    angle: number,
    curve: number,
    len: number,
    pinnaePairs: number,
    darkHex: string,
    lightHex: string
  ) => {
    ctx.save();
    ctx.translate(baseX, baseY);
    ctx.rotate(angle);

    // Build stem curve points
    const pts: Array<{ x: number; y: number; tx: number; ty: number }> = [];
    const steps = pinnaePairs + 2;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const x = curve * t * t;
      const y = -len * t;
      const tx = 2 * curve * t;
      const ty = -len;
      const l = Math.hypot(tx, ty) || 1;
      pts.push({ x, y, tx: tx / l, ty: ty / l });
    }

    // Draw paired rounded fern leaflets along frond
    for (let i = 1; i <= pinnaePairs; i++) {
      const t = i / (pinnaePairs + 1);
      const p = pts[i];
      const nx = -p.ty;
      const ny = p.tx;
      const leafLen = (1 - t * 0.65) * 19 + 4;
      const leafWid = (1 - t * 0.55) * 6.2 + 2.2;

      for (const side of [-1, 1]) {
        const lx = p.x + nx * side * leafLen;
        const ly = p.y + ny * side * leafLen - leafLen * 0.18;
        const cx = p.x + nx * side * leafLen * 0.52;
        const cy = p.y + ny * side * leafLen * 0.52 - leafWid;

        const lp = new Path2D();
        lp.moveTo(p.x, p.y);
        lp.quadraticCurveTo(cx, cy - leafWid * 0.55, lx, ly);
        lp.quadraticCurveTo(cx, cy + leafWid * 1.45, p.x, p.y);
        lp.closePath();

        ctx.fillStyle = t > 0.55 ? lightHex : darkHex;
        ctx.fill(lp);
        ctx.strokeStyle = '#718064';
        ctx.lineWidth = 1.15;
        ctx.lineJoin = 'round';
        ctx.stroke(lp);
      }
    }

    // Delicate ink rachis stem
    ctx.strokeStyle = '#798368';
    ctx.lineWidth = 1.4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(0, 2);
    ctx.quadraticCurveTo(curve * 0.28, -len * 0.5, curve, -len);
    ctx.stroke();

    ctx.restore();
  };

  // Wild slender basal grass blades framing the fern crown
  const blades: Array<[number, number, number, number]> = [
    [60, 120, -28, 52],
    [66, 120, 26, 48],
    [62, 120, -14, 62],
    [67, 120, 16, 58],
  ];
  for (const [bx, by, lean, bh] of blades) {
    ctx.fillStyle = '#7C9B52';
    ctx.strokeStyle = '#798368';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(bx - 3, by);
    ctx.quadraticCurveTo(bx + lean * 0.45 - 2, by - bh * 0.55, bx + lean, by - bh);
    ctx.quadraticCurveTo(bx + lean * 0.45 + 3, by - bh * 0.55, bx + 3, by);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  // A few uneven fronds leave space between the painted leaves.
  drawFrond(61, 120, -0.72, -16, 78, 5, '#789064', '#A9BC8D');
  drawFrond(67, 120, 0.67, 14, 88, 5, '#829B6C', '#B0C598');
  drawFrond(63, 120, -0.20, -8, 101, 6, '#819C6D', '#B4C99E');

  // Charming tiny curled fiddlehead sprout in the center
  ctx.strokeStyle = '#798368';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(64, 120);
  ctx.quadraticCurveTo(58, 92, 66, 86);
  ctx.arc(64, 89, 5, -0.3, Math.PI * 1.55);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.NoColorSpace;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  tex.userData.sharedTexture = true;
  cachedFernClusterTex = tex;
  return tex;
}

/** Cached 128x128 smooth organic feathered alpha mask keyed by cardinal creek mask `'nsew'`. */
function getCreekEdgeMaskTexture(
  n: boolean,
  s: boolean,
  e: boolean,
  w: boolean
): THREE.CanvasTexture {
  const key = `${n ? 1 : 0}${s ? 1 : 0}${e ? 1 : 0}${w ? 1 : 0}`;
  const cached = creekEdgeMaskCache.get(key);
  if (cached) return cached;

  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const d = img.data;

  for (let py = 0; py < size; py++) {
    const v = py / (size - 1);
    for (let px = 0; px < size; px++) {
      const u = px / (size - 1);
      const wob =
        Math.sin(u * 13.7 + v * 7.3) * 0.032 + Math.cos(v * 15.1 - u * 6.9) * 0.025;
      const dn = n ? 1.0 : Math.min(1, Math.max(0, (v - 0.09 + wob) / 0.14));
      const ds = s ? 1.0 : Math.min(1, Math.max(0, (0.91 - v + wob) / 0.14));
      const dw = w ? 1.0 : Math.min(1, Math.max(0, (u - 0.09 - wob) / 0.14));
      const de = e ? 1.0 : Math.min(1, Math.max(0, (0.91 - u - wob) / 0.14));
      // Smooth corner rounding when two adjacent edges face land
      let a = Math.min(dn, ds, dw, de);
      if (!n && !w) {
        const cr = Math.hypot(Math.max(0, 0.34 - u), Math.max(0, 0.34 - v));
        a = Math.min(a, Math.min(1, Math.max(0, (0.28 + wob * 0.6 - cr) / 0.1)));
      }
      if (!n && !e) {
        const cr = Math.hypot(Math.max(0, u - 0.66), Math.max(0, 0.34 - v));
        a = Math.min(a, Math.min(1, Math.max(0, (0.28 + wob * 0.6 - cr) / 0.1)));
      }
      if (!s && !w) {
        const cr = Math.hypot(Math.max(0, 0.34 - u), Math.max(0, v - 0.66));
        a = Math.min(a, Math.min(1, Math.max(0, (0.28 + wob * 0.6 - cr) / 0.1)));
      }
      if (!s && !e) {
        const cr = Math.hypot(Math.max(0, u - 0.66), Math.max(0, v - 0.66));
        a = Math.min(a, Math.min(1, Math.max(0, (0.28 + wob * 0.6 - cr) / 0.1)));
      }
      const byte = Math.round(a * 255);
      const idx = (py * size + px) * 4;
      d[idx] = 255;
      d[idx + 1] = 255;
      d[idx + 2] = 255;
      d[idx + 3] = byte;
    }
  }
  ctx.putImageData(img, 0, 0);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.NoColorSpace;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  tex.userData.sharedTexture = true;
  creekEdgeMaskCache.set(key, tex);
  return tex;
}

/** Cached feathered radial ochre earth-wash texture for organic stepping-stone paths. */
function getOchreWashTexture(): THREE.CanvasTexture {
  if (cachedOchreWashTex) return cachedOchreWashTex;

  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, size, size);

  const cx = size * 0.5;
  const cy = size * 0.5;
  const rng = makeRng(0.7171);

  // Overlapping translucent radial watercolor lobes for a soft organic puddle edge
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 + rng() * 0.35;
    const dist = rng() * size * 0.16;
    const r = size * (0.28 + rng() * 0.13);
    const ox = cx + Math.cos(a) * dist;
    const oy = cy + Math.sin(a) * dist;
    const g = ctx.createRadialGradient(ox, oy, r * 0.1, ox, oy, r);
    g.addColorStop(0, 'rgba(202, 174, 130, 0.72)');
    g.addColorStop(0.62, 'rgba(190, 158, 114, 0.44)');
    g.addColorStop(0.86, 'rgba(164, 132, 92, 0.14)');
    g.addColorStop(1, 'rgba(164, 132, 92, 0.0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(ox, oy, r, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.NoColorSpace;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  tex.userData.sharedTexture = true;
  cachedOchreWashTex = tex;
  return tex;
}

// Light-reactive alpha-cutout shader for foliage sprigs (matches the wet-edge folio look)
const SPRIG_VERTEX_SHADER = /* glsl */ `
#define MAX_LIGHTS ${MAX_LIGHTS}
uniform float uTime;
uniform float uIsBloomCrown;
uniform vec4 uLights[MAX_LIGHTS];
uniform int uLightCount;

varying vec2 vUv;
varying vec3 vWorldPos;
varying float vCrownReveal;

void main() {
  vec3 pos = position;
  vec4 originWorld = modelMatrix * vec4(0.0, 0.0, 0.0, 1.0);
  float reveal = 1.0;

  if (uIsBloomCrown > 0.5) {
    float crownLight = 0.0;
    for (int i = 0; i < MAX_LIGHTS; i++) {
      if (i >= uLightCount) break;
      float rBase = uLights[i].w;
      if (rBase <= 0.001) continue;
      float d = length(originWorld.xz - uLights[i].xz);
      float f = 1.0 - smoothstep(max(0.0, rBase - 1.15), rBase + 0.45, d);
      crownLight = max(crownLight, f);
    }
    reveal = smoothstep(0.04, 0.72, crownLight);
    // Keep sketched leaf canopies full & leafy on bare paper (blooming slightly plumper in warm light!)
    pos *= mix(0.88, 1.08, reveal);
  }

  // Gentle storybook flutter pinned softly at base of sprig
  float tipMask = clamp(uv.y, 0.0, 1.0);
  float phase = originWorld.x * 2.1 + originWorld.z * 1.7;
  pos.x += sin(uTime * 1.9 + phase) * 0.03 * tipMask * tipMask;
  pos.z += cos(uTime * 1.5 + phase * 1.3) * 0.02 * tipMask * tipMask;

  vec4 wp = modelMatrix * vec4(pos, 1.0);
  vWorldPos = wp.xyz;
  vUv = uv;
  vCrownReveal = reveal;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const SPRIG_FRAGMENT_SHADER = /* glsl */ `
#define MAX_LIGHTS ${MAX_LIGHTS}
uniform sampler2D uMap;
uniform vec3 uTint;
uniform vec3 uSketchTint;
uniform float uIsBloomCrown;
uniform sampler2D uLightMap;
uniform float uHasLightMap;
uniform float uLightMapWorldHalf;
uniform vec4 uLights[MAX_LIGHTS];
uniform int uLightCount;
uniform float uNightFactor;
uniform float uNightSweep;
uniform vec3 uParchment;
uniform vec3 uTwilight;
uniform vec3 uSeasonFoliage;

varying vec2 vUv;
varying vec3 vWorldPos;
varying float vCrownReveal;

void main() {
  vec4 tex = texture2D(uMap, vUv);
#ifdef PREMULTIPLIED
  // Clear texels hold no colour, so small far-off tufts would otherwise fade to black
  if (tex.a < 0.30) discard;
  tex.rgb /= tex.a;
#else
  if (tex.a < 0.45) discard;
#endif

  float rawPaint = 0.0;
  float colorFactor = 0.0;
  float amberBounce = 0.0;
  float wetRipple = 0.0;
  if (uHasLightMap > 0.5) {
    vec2 lmUv = clamp(vWorldPos.xz / (uLightMapWorldHalf * 2.0) + 0.5, 0.0, 1.0);
    vec4 lm = texture2D(uLightMap, lmUv);
    rawPaint = lm.r;
    colorFactor = smoothstep(0.28, 0.82, rawPaint);
    amberBounce = min(lm.g * 1.15, 1.0);
    wetRipple = lm.b;
  } else {
    for (int i = 0; i < MAX_LIGHTS; i++) {
      if (i >= uLightCount) break;
      float rBase = uLights[i].w;
      if (rBase <= 0.001) continue;
      float dist = length(vWorldPos.xz - uLights[i].xz);
      float f = 1.0 - smoothstep(max(0.0, rBase - 0.82), rBase + 0.72, dist);
      rawPaint = max(rawPaint, f);
      float inner = 1.0 - smoothstep(0.0, rBase * 1.02, dist);
      amberBounce += inner * inner * 0.55;
    }
    colorFactor = smoothstep(0.28, 0.82, rawPaint);
    amberBounce = min(amberBounce, 1.0);
  }

  // Preserve crisp dark walnut-sepia ink outlines in both unlit & lit states
  float luma = dot(tex.rgb, vec3(0.299, 0.587, 0.114));
  float inkMask = 1.0 - smoothstep(0.16, 0.36, luma);
  vec3 inkBrown = vec3(0.1843, 0.1255, 0.0941); // crisp dip-pen walnut
  vec3 inkGraphite = vec3(0.3020, 0.2510, 0.2157); // warm sepia-graphite outline

  // Vertical gouache pigment pooling (brighter sunlit tips, deeper cool-sage bases)
  float tipLift = smoothstep(0.08, 0.92, vUv.y);
#ifdef SMALL_PLANT
  // Low growth belongs to the ground: it keeps its own green and stays quiet on the unlit map
  vec3 leafPigment = mix(tex.rgb * uTint, uSeasonFoliage * (0.42 + luma), 0.08) * 1.08;
#else
  vec3 leafPigment = mix(tex.rgb * uTint, uSeasonFoliage * (0.42 + luma), 0.30);
#endif
  vec3 paintedLeaf = leafPigment * mix(0.86, 1.09, tipLift);

  // Unlit sketch leaf: soft monochrome wash tint with gentle top-to-bottom wash variation
  float shade = mix(0.86, 1.05, smoothstep(0.22, 0.78, luma)) * mix(0.93, 1.04, tipLift);
  vec3 sketchLeaf = mix(uParchment * 0.95, uSketchTint, 0.48) * shade;
  if (uIsBloomCrown > 0.5) {
    sketchLeaf = mix(uParchment * 0.96, uSketchTint * 0.98, 0.44) * shade;
  }

  float localNight = uNightFactor;
  if (uNightSweep > 0.001) {
    float rDist = length(vWorldPos.xz);
    float sweepEdge = mix(12.5, -1.5, clamp(uNightSweep, 0.0, 1.0));
    localNight = max(localNight, smoothstep(sweepEdge - 1.8, sweepEdge + 1.8, rDist));
  }

  vec3 dayCol = mix(sketchLeaf, paintedLeaf, colorFactor);
  // Translucent ochre/teal wet-on-wet bleed tint on foliage standing right at the wash boundary
  float sprigBleed = smoothstep(0.06, 0.28, rawPaint) * (1.0 - smoothstep(0.32, 0.56, rawPaint));
  float tealSide = fract(sin(dot(floor(vWorldPos.xz * 1.4), vec2(12.9898, 78.233))) * 43758.5453);
  vec3 bleedTint = mix(vec3(0.76, 0.78, 0.48), vec3(0.30, 0.66, 0.72), smoothstep(0.35, 0.75, tealSide));
  dayCol = mix(dayCol, bleedTint, sprigBleed * 0.38);
  // Translucent dusty indigo-plum sumi wash at Night (never flat black blobs!)
  vec3 nightUnlit = mix(uTwilight * 1.42, uTwilight * 1.06, smoothstep(0.22, 0.80, luma)) * mix(0.92, 1.08, tipLift);
#ifdef SMALL_PLANT
  nightUnlit = uTwilight * 1.72;
  inkMask *= 1.0 - 0.66 * localNight * (1.0 - colorFactor);
#endif
  vec3 amberGlow = vec3(1.0, 0.7216, 0.3608);
  vec3 nightLit = paintedLeaf * 0.9 + amberGlow * amberBounce * 0.28;
  vec3 nightCol = mix(nightUnlit, nightLit, colorFactor);
  nightCol = mix(nightCol, vec3(0.18, 0.38, 0.46), sprigBleed * 0.22);

  vec3 col = mix(dayCol, nightCol, localNight);
  col += mix(vec3(0.95, 0.82, 0.58), vec3(1.0, 0.78, 0.42), localNight) * wetRipple * 0.22;
  vec3 activeInk = mix(vec3(0.48, 0.42, 0.37), inkGraphite, colorFactor * 0.7);
  vec3 nightInk = mix(vec3(0.16, 0.15, 0.24), activeInk, colorFactor);
  // Soft graphite leaf outlines on the bare map, light accent strokes once painted
  float inkStrength = mix(0.48, 0.42, colorFactor);
  col = mix(col, mix(activeInk, nightInk, localNight), inkMask * inkStrength);

  // Gentle folio horizon dissolve (keeps lush outer forest vividly inked to viewport edge)
  float distFade = smoothstep(13.5, 26.0, length(vWorldPos.xz));
  vec3 pageCol = mix(uParchment, uTwilight * 0.72, localNight);
  col = mix(col, pageCol, distFade * 0.30);

  // Convert sRGB watercolor output -> Linear HDR space
  vec3 linCol = pow(max(col, vec3(0.0)), vec3(2.2));
  // Subtle sunlit warmth on lit foliage & velvety dusk depth at night
  float sunLift = mix(1.00, 0.82, localNight);
  linCol *= mix(sunLift * 0.92, sunLift, colorFactor);
  // Light atmospheric depth haze so outer inked trees retain crisp storybook linework!
  float atmo = smoothstep(9.5, 23.0, length(vWorldPos.xz)) * mix(0.12, 0.24, localNight);
  vec3 atmoCol = pow(mix(vec3(0.96, 0.91, 0.80), vec3(0.15, 0.15, 0.23), localNight), vec3(2.2));
  linCol = mix(linCol, atmoCol, atmo);

  gl_FragColor = vec4(max(vec3(0.0), linCol), 1.0);
}
`;

const meadowPlantTex = new Map<string, THREE.CanvasTexture>();

/** One pen-and-wash tuft, posy or stand of reeds on a clear card. */
function getMeadowPlantTexture(kind: 'grass' | 'flower' | 'reed'): THREE.CanvasTexture {
  const cached = meadowPlantTex.get(kind);
  if (cached) return cached;
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const rng = makeRng(kind === 'grass' ? 0.417 : kind === 'flower' ? 0.683 : 0.231);
  const pen = '#4E4A2C';
  if (kind === 'reed') {
    // Long arching leaves with three slim bulrushes among them
    drawGrassTuft(ctx, rng, 64, 110, 108, 0.8, pen, 1.35);
    ctx.lineCap = 'round';
    for (const [lean, top] of [[-17, 34], [4, 14], [22, 30]]) {
      for (const [color, width] of [[pen, 3.6], ['#97A262', 1.7]] as const) {
        ctx.strokeStyle = color;
        ctx.lineWidth = width;
        ctx.beginPath();
        ctx.moveTo(64 + lean * 0.2, 122);
        ctx.quadraticCurveTo(64 + lean * 0.4, 70, 64 + lean, top);
        ctx.stroke();
      }
      for (const [color, w, h] of [[pen, 4.4, 11.5], ['#96683F', 3, 9.8]] as const) {
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.ellipse(64 + lean * 0.98, top + 8, w, h, lean * 0.012, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  } else {
    drawGrassTuft(ctx, rng, 64, 110, kind === 'grass' ? 104 : 62, kind === 'grass' ? 0.7 : 0.35, pen, 1.6);
    if (kind === 'flower') drawFlowers(ctx, rng, 64, 110, 88, 1, pen);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.NoColorSpace;
  tex.anisotropy = 4;
  tex.premultiplyAlpha = true;
  tex.userData.sharedTexture = true;
  meadowPlantTex.set(kind, tex);
  return tex;
}

function getBotanicalTexture(kind: BotanicalKind): THREE.CanvasTexture {
  if (kind === 'pine') return getPineBoughTexture();
  if (kind === 'fern') return getFernClusterTexture();
  if (kind !== 'oak') return getMeadowPlantTexture(kind);
  return getFoliageSprigTexture();
}

function getBotanicalSketchTint(kind: BotanicalKind): string {
  if (kind === 'pine') return '#C8CFC6'; // soft misty slate-sage evergreen sketch wash
  if (kind === 'fern') return '#CED3C0'; // delicate mossy graphite-sage wash
  return '#DCD5C8'; // warm storybook graphite-parchment wash
}

function getSharedSprigMat(
  shared: PainterlyUniforms,
  tintHex = '#FFFFFF',
  isBloomCrown = false,
  kind: BotanicalKind = 'oak',
  laidOver = false
): THREE.ShaderMaterial {
  ensureSharedCacheScope(shared);
  const key = `${kind}|${tintHex}|${isBloomCrown ? 1 : 0}|${laidOver ? 1 : 0}`;
  const cached = sprigMatCache.get(key);
  if (cached) return cached;

  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uMap: { value: getBotanicalTexture(kind) },
      uTint: { value: toSrgbColor(tintHex) },
      uSketchTint: { value: toSrgbColor(getBotanicalSketchTint(kind)) },
      uIsBloomCrown: { value: isBloomCrown ? 1.0 : 0.0 },
      uLightMap: shared.uLightMap,
      uHasLightMap: shared.uHasLightMap,
      uLightMapWorldHalf: shared.uLightMapWorldHalf,
      uLights: shared.uLights,
      uLightCount: shared.uLightCount,
      uNightFactor: shared.uNightFactor,
      uNightSweep: shared.uNightSweep,
      uTime: shared.uTime,
      uParchment: shared.uParchment,
      uTwilight: shared.uTwilight,
      uSeasonFoliage: shared.uSeasonFoliage,
    },
    vertexShader: SPRIG_VERTEX_SHADER,
    fragmentShader: SPRIG_FRAGMENT_SHADER,
    side: THREE.DoubleSide,
    defines: {
      ...(laidOver ? { SMALL_PLANT: 1 } : {}),
      ...(kind === 'grass' || kind === 'flower' || kind === 'reed' ? { PREMULTIPLIED: 1 } : {}),
    },
    // Small plants skip depth, so the finishing pass doesn't ink round each blade a second time
    depthWrite: !laidOver,
    transparent: false,
  });
  mat.userData.sharedMaterial = true;
  mat.userData.sharedTexture = true;
  sprigMatCache.set(key, mat);
  return mat;
}

// Soft transparent watercolor wash decal shader (zero hard square edge, reacts to light & night!)
const WASH_VERTEX_SHADER = /* glsl */ `
varying vec2 vUv;
varying vec3 vWorldPos;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorldPos = wp.xyz;
  vUv = uv;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const WASH_FRAGMENT_SHADER = /* glsl */ `
#define MAX_LIGHTS ${MAX_LIGHTS}
uniform sampler2D uMap;
uniform vec3 uTint;
uniform float uAlpha;
uniform sampler2D uLightMap;
uniform float uHasLightMap;
uniform float uLightMapWorldHalf;
uniform vec4 uLights[MAX_LIGHTS];
uniform int uLightCount;
uniform float uNightFactor;
uniform float uNightSweep;
uniform vec3 uParchment;
uniform vec3 uTwilight;

varying vec2 vUv;
varying vec3 vWorldPos;

void main() {
  vec4 tex = texture2D(uMap, vUv);
  float a = tex.a * uAlpha;
  if (a < 0.015) discard;

  float rawPaint = 0.0;
  float colorFactor = 0.0;
  float amberBounce = 0.0;
  if (uHasLightMap > 0.5) {
    vec2 lmUv = clamp(vWorldPos.xz / (uLightMapWorldHalf * 2.0) + 0.5, 0.0, 1.0);
    vec4 lm = texture2D(uLightMap, lmUv);
    rawPaint = lm.r;
    colorFactor = smoothstep(0.28, 0.82, rawPaint);
    amberBounce = min(lm.g * 1.15, 1.0);
  } else {
    for (int i = 0; i < MAX_LIGHTS; i++) {
      if (i >= uLightCount) break;
      float rBase = uLights[i].w;
      if (rBase <= 0.001) continue;
      float dist = length(vWorldPos.xz - uLights[i].xz);
      float f = 1.0 - smoothstep(max(0.0, rBase - 0.85), rBase + 0.72, dist);
      rawPaint = max(rawPaint, f);
      float inner = 1.0 - smoothstep(0.0, rBase * 1.04, dist);
      amberBounce += inner * inner * 0.45;
    }
    colorFactor = smoothstep(0.28, 0.82, rawPaint);
    amberBounce = min(amberBounce, 1.0);
  }

  float localNight = uNightFactor;
  if (uNightSweep > 0.001) {
    float rDist = length(vWorldPos.xz);
    float sweepEdge = mix(12.5, -1.5, clamp(uNightSweep, 0.0, 1.0));
    localNight = max(localNight, smoothstep(sweepEdge - 1.8, sweepEdge + 1.8, rDist));
  }

  vec3 base = tex.rgb * uTint;
  // Subtle capillary drying rim around the wash decal silhouette
  float decalRim = smoothstep(0.04, 0.24, tex.a) * (1.0 - smoothstep(0.32, 0.62, tex.a));
  base = mix(base, base * vec3(0.72, 0.70, 0.62), decalRim * 0.42);
  vec3 sketch = mix(uParchment * 0.94, vec3(0.89, 0.86, 0.85), 0.35);
  vec3 dayCol = mix(sketch, base, max(colorFactor, smoothstep(0.06, 0.34, rawPaint) * 0.35));
  vec3 amberGlow = vec3(1.0, 0.7216, 0.3608);
  vec3 nightUnlit = uTwilight * 0.95;
  vec3 nightLit = base * 0.88 + amberGlow * amberBounce * 0.25;
  vec3 col = mix(dayCol, mix(nightUnlit, nightLit, colorFactor), localNight);

  // Output Linear HDR space to match ACES Filmic post-processing pipeline
  vec3 linCol = pow(max(col, vec3(0.0)), vec3(2.2));
  gl_FragColor = vec4(linCol, a);
}
`;

function getSharedWashMat(
  shared: PainterlyUniforms,
  tintHex = '#FFFFFF',
  alpha = 0.88
): THREE.ShaderMaterial {
  ensureSharedCacheScope(shared);
  const key = `${tintHex}|${alpha.toFixed(2)}`;
  const cached = washMatCache.get(key);
  if (cached) return cached;

  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uMap: { value: getOchreWashTexture() },
      uTint: { value: toSrgbColor(tintHex) },
      uAlpha: { value: alpha },
      uLightMap: shared.uLightMap,
      uHasLightMap: shared.uHasLightMap,
      uLightMapWorldHalf: shared.uLightMapWorldHalf,
      uLights: shared.uLights,
      uLightCount: shared.uLightCount,
      uNightFactor: shared.uNightFactor,
      uNightSweep: shared.uNightSweep,
      uParchment: shared.uParchment,
      uTwilight: shared.uTwilight,
    },
    vertexShader: WASH_VERTEX_SHADER,
    fragmentShader: WASH_FRAGMENT_SHADER,
    transparent: true,
    depthWrite: false,
    side: THREE.FrontSide,
  });
  mat.userData.sharedMaterial = true;
  mat.userData.sharedTexture = true;
  washMatCache.set(key, mat);
  return mat;
}

/** Build a crossed pair of double-sided alpha-cutout ink-and-watercolor botanical cards. */
function buildSprigTuft(
  shared: PainterlyUniforms,
  tintHex: string,
  scale: number,
  rng: () => number,
  isBloomCrown = false,
  cards = 2,
  kind: BotanicalKind = 'oak',
  heightAspect = 1.0
): THREE.Group {
  const g = new THREE.Group();
  const mat = getSharedSprigMat(shared, tintHex, isBloomCrown, kind);
  const h = scale * heightAspect;
  const baseGeo = new THREE.PlaneGeometry(scale, h, 1, 1);
  baseGeo.translate(0, h * 0.44, 0);

  for (let i = 0; i < cards; i++) {
    const card = new THREE.Mesh(baseGeo, mat);
    card.rotation.y = (i / cards) * Math.PI + rng() * 0.35;
    card.rotation.x = (rng() - 0.5) * 0.18;
    card.rotation.z = (rng() - 0.5) * 0.14;
    card.raycast = () => {};
    card.userData.sharedTexture = true;
    g.add(card);
  }
  return g;
}

/** Create a warm additive radial glow halo sprite (never writes depth). */
function makeGlowHaloSprite(scale: number, opacity: number, color = '#FFB85C'): THREE.Sprite {
  const mat = new THREE.SpriteMaterial({
    map: getGlowHaloTexture(),
    color: new THREE.Color(color),
    transparent: true,
    opacity,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  mat.userData.sharedTexture = true;
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(scale, scale, 1);
  sprite.renderOrder = 14;
  sprite.userData.sharedTexture = true;
  sprite.userData.baseScale = scale;
  sprite.userData.baseOpacity = opacity;
  sprite.raycast = () => {};
  return sprite;
}

// ---------------------------------------------------------------------------
// Deterministic tiny PRNG & mesh helpers
// ---------------------------------------------------------------------------

function makeRng(seed: number): () => number {
  let s = Math.floor(seed * 100000) + 17;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function makeRoundedSlab(w: number, h: number, d: number, r = 0.04, segs = 2): RoundedBoxGeometry {
  return new RoundedBoxGeometry(w, h, d, segs, Math.min(r, w * 0.25, h * 0.45, d * 0.25));
}

function setMatColorMesh(
  geo: THREE.BufferGeometry,
  mat: THREE.ShaderMaterial,
  outlineThickness = 0.018,
  inkEdgesAngle?: number
): THREE.Mesh {
  const m = new THREE.Mesh(geo, mat);
  if (outlineThickness > 0) {
    addInkOutline(m, outlineThickness, PALETTE.inkBrown);
  }
  if (inkEdgesAngle !== undefined) {
    m.add(createFlatInkEdges(geo, inkEdgesAngle, PALETTE.inkBrown, 0.48));
  }
  return m;
}

/** One upright card turned to the fixed diagonal camera and leaning back a little to meet it. */
function buildPlantCard(
  shared: PainterlyUniforms,
  kind: 'grass' | 'flower' | 'reed' | 'fern',
  size: number,
  rng: () => number,
  tint = '#E8E8D0'
): THREE.Group {
  const geo = new THREE.PlaneGeometry(size, size);
  geo.translate(0, size * 0.46, 0);
  const card = new THREE.Mesh(geo, getSharedSprigMat(shared, tint, false, kind, true));
  card.renderOrder = 1;
  card.rotation.set(-0.34, Math.PI / 4 + (rng() - 0.5) * 0.3, 0, 'YXZ');
  if (rng() > 0.5) card.scale.x = -1;
  card.raycast = () => {};
  card.userData.sharedTexture = true;
  card.userData.noShadowCaster = true;
  const g = new THREE.Group();
  g.add(card);
  return g;
}

/** A stand of reeds rooted at a world position, marking a fertile bank. */
export function buildReedTuft(shared: PainterlyUniforms, seed: number, x: number, z: number): THREE.Group {
  const rng = makeRng(seed);
  const reeds = buildPlantCard(shared, 'reed', 0.42 + rng() * 0.08, rng);
  reeds.position.set(x, groundHeightAt(x, z) - 0.01, z);
  return reeds;
}

/** Merge sibling meshes sharing the same material inside a static local group. */
function mergeGroupMeshesByMaterial(group: THREE.Group): THREE.Group {
  group.updateMatrixWorld(true);
  const invRoot = new THREE.Matrix4().copy(group.matrixWorld).invert();
  const buckets = new Map<
    string,
    { mat: THREE.Material; geos: THREE.BufferGeometry[]; renderOrder: number; castShadow: boolean; receiveShadow: boolean; name: string }
  >();
  const toRemove: THREE.Mesh[] = [];
  const tempMat = new THREE.Matrix4();

  group.traverse((obj) => {
    if (!(obj as THREE.Mesh).isMesh) return;
    const mesh = obj as THREE.Mesh;
    if (Array.isArray(mesh.material)) return;
    const mat = mesh.material;
    if (!mat || mat.transparent) return;
    const rawGeo = mesh.geometry;
    if (!rawGeo || !rawGeo.attributes.position) return;
    const attrKey = Object.keys(rawGeo.attributes).sort().join(',');
    const key = `${mat.uuid}|${attrKey}|${mesh.renderOrder}|${mesh.name === 'ink_outline' ? 'o' : 'm'}`;
    let bucket = buckets.get(key);
    if (!bucket) {
      bucket = {
        mat,
        geos: [],
        renderOrder: mesh.renderOrder,
        castShadow: mesh.castShadow,
        receiveShadow: mesh.receiveShadow,
        name: mesh.name,
      };
      buckets.set(key, bucket);
    }
    const g = rawGeo.index ? rawGeo.toNonIndexed() : rawGeo.clone();
    tempMat.multiplyMatrices(invRoot, mesh.matrixWorld);
    g.applyMatrix4(tempMat);
    bucket.geos.push(g);
    bucket.castShadow = bucket.castShadow || mesh.castShadow;
    bucket.receiveShadow = bucket.receiveShadow || mesh.receiveShadow;
    toRemove.push(mesh);
  });

  if (toRemove.length <= buckets.size) {
    for (const b of buckets.values()) {
      for (const g of b.geos) g.dispose();
    }
    return group;
  }

  for (const m of toRemove) {
    m.parent?.remove(m);
    if (!m.userData?.sharedGeometry) {
      m.geometry.dispose();
    }
  }

  for (const b of buckets.values()) {
    const merged = b.geos.length === 1 ? b.geos[0] : mergeGeometries(b.geos, false);
    if (b.geos.length > 1) {
      for (const g of b.geos) g.dispose();
    }
    if (!merged) continue;
    const mesh = new THREE.Mesh(merged, b.mat);
    mesh.renderOrder = b.renderOrder;
    mesh.castShadow = b.castShadow;
    mesh.receiveShadow = b.receiveShadow;
    if (b.name) mesh.name = b.name;
    mesh.raycast = () => {};
    group.add(mesh);
  }
  return group;
}

function buildLilyPad(
  shared: PainterlyUniforms,
  rng: () => number,
  withBlossom: boolean
): THREE.Group {
  const pad = new THREE.Group();
  const padMat = getSharedTileMat(shared, {
    color: rng() > 0.4 ? '#6B9951' : '#588542',
    doubleSided: true,
    inkBias: 0.08,
  });
  const shape = wobbleGeo(
    new THREE.CylinderGeometry(
      0.115 + rng() * 0.035,
      0.115 + rng() * 0.035,
      0.014,
      14,
      1,
      false,
      0.26,
      Math.PI * 1.82
    ),
    0.005,
    18,
    rng() * 10
  );
  const disc = setMatColorMesh(shape, padMat, 0.01);
  disc.rotation.y = rng() * Math.PI * 2;
  disc.renderOrder = 2;
  pad.add(disc);

  if (withBlossom) {
    const petalMat = getSharedTileMat(shared, { color: '#F2C6CE' });
    const budMat = getSharedTileMat(shared, { color: '#F5D376' });
    const petalGeos: THREE.BufferGeometry[] = [];
    const dummy = new THREE.Object3D();
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      const g = new THREE.SphereGeometry(0.024, 6, 4);
      dummy.scale.set(0.75, 0.5, 1.32);
      dummy.position.set(Math.cos(a) * 0.024, 0.024, Math.sin(a) * 0.024);
      dummy.rotation.set(0, -a + Math.PI * 0.5, 0);
      dummy.updateMatrix();
      g.applyMatrix4(dummy.matrix);
      petalGeos.push(g);
    }
    const mergedPetals = mergeGeometries(petalGeos, false);
    for (const g of petalGeos) g.dispose();
    if (mergedPetals) {
      pad.add(new THREE.Mesh(mergedPetals, petalMat));
    }
    const bud = new THREE.Mesh(new THREE.SphereGeometry(0.016, 6, 4), budMat);
    bud.position.y = 0.028;
    pad.add(bud);
  }

  pad.traverse((o) => {
    o.raycast = () => {};
  });
  return pad;
}

function buildBarrel(shared: PainterlyUniforms, scale = 1.0): THREE.Group {
  const g = new THREE.Group();
  const woodMat = getSharedTileMat(shared, {
    color: '#A57348',
    map: getWoodTexture(),
    uvScale: [1.5, 1],
  });
  const hoopMat = getSharedTileMat(shared, { color: '#473D38' });

  const pts = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.075, 0.0),
    new THREE.Vector2(0.097, 0.085),
    new THREE.Vector2(0.1, 0.14),
    new THREE.Vector2(0.078, 0.215),
    new THREE.Vector2(0.0, 0.215),
  ];
  const body = setMatColorMesh(wobbleGeo(new THREE.LatheGeometry(pts, 10), 0.004, 16, 2.7), woodMat, 0.012);
  g.add(body);

  for (const hy of [0.055, 0.165]) {
    const hoop = new THREE.Mesh(new THREE.TorusGeometry(0.09, 0.008, 6, 12), hoopMat);
    hoop.rotation.x = Math.PI * 0.5;
    hoop.position.y = hy;
    g.add(hoop);
  }
  g.scale.setScalar(scale);
  return g;
}

function buildGrassClump(shared: PainterlyUniforms, rng: () => number): THREE.Group {
  return buildPlantCard(shared, 'grass', 0.30 + rng() * 0.09, rng, '#E4E2C6');
}

function buildPebble(
  shared: PainterlyUniforms,
  size = 0.05,
  color = '#9C9082',
  seed = 1.0,
  outline = 0.01
): THREE.Mesh {
  const mat = getSharedTileMat(shared, { color, inkBias: 0.14 });
  const m = setMatColorMesh(wobbleGeo(new THREE.IcosahedronGeometry(size, 1), size * 0.26, 0.9 / size, seed), mat, outline);
  m.scale.set(1.24, 0.66, 0.92);
  return m;
}

/** Storybook Oak Tree: broad curving trunk, forked gnarled boughs, rounded oak sprig clusters + basal fern. */
function buildOakTree(
  shared: PainterlyUniforms,
  rng: () => number,
  scale = 1.0,
  tint = '#9E856B'
): THREE.Group {
  const g = new THREE.Group();
  const barkMat = getSharedTileMat(shared, {
    color: tint,
    map: getBarkTexture(),
    uvScale: [1, 2],
    unlitTint: '#D2C0A4',
    inkBias: 0.09,
    normalScale: 0.2,
    roughness: 0.95,
  });

  const crownPalette = ['#84A660', '#96B371', '#769857'];
  const crownMats = crownPalette.map((col) =>
    getSharedTileMat(shared, {
      color: col,
      isFoliage: true,
      isBloomCrown: true,
      alpha: 0.86,
      inkBias: 0.05,
      roughness: 0.94,
    })
  );

  const h = 1.55 + rng() * 0.72;
  const leanX = (rng() - 0.5) * 0.52;
  const leanZ = (rng() - 0.5) * 0.44;
  const trunkPts = [
    new THREE.Vector2(0.0, -0.16),
    new THREE.Vector2(0.24, -0.02),
    new THREE.Vector2(0.15, h * 0.2),
    new THREE.Vector2(0.105, h * 0.52),
    new THREE.Vector2(0.062, h * 0.8),
    new THREE.Vector2(0.024, h),
    new THREE.Vector2(0.0, h),
  ];
  const trunk = setMatColorMesh(
    wobbleGeo(new THREE.LatheGeometry(trunkPts, 10), 0.032, 4.6, rng() * 12),
    barkMat,
    0.009
  );
  trunk.rotation.z = -leanX * 0.24;
  trunk.rotation.x = leanZ * 0.24;
  g.add(trunk);

  // Subtle buttress roots grounding the broad oak trunk
  for (let r = 0; r < 3; r++) {
    const ra = (r / 3) * Math.PI * 2 + rng() * 0.7;
    const rc = new THREE.CatmullRomCurve3([
      new THREE.Vector3(Math.cos(ra) * 0.11, 0.22, Math.sin(ra) * 0.11),
      new THREE.Vector3(Math.cos(ra) * 0.26, 0.06, Math.sin(ra) * 0.26),
      new THREE.Vector3(Math.cos(ra) * 0.36, -0.04, Math.sin(ra) * 0.36),
    ]);
    g.add(setMatColorMesh(new THREE.TubeGeometry(rc, 5, 0.032, 5, false), barkMat, 0.006));
  }

  const branches = 5 + Math.floor(rng() * 2);
  for (let b = 0; b < branches; b++) {
    const t = 0.42 + (b / branches) * 0.44;
    const bx = leanX * t * 0.45;
    const bz = leanZ * t * 0.45;
    const by = h * t;
    const angle = (b / branches) * Math.PI * 2 + rng() * 0.65;
    const len = 0.58 + rng() * 0.44;

    const endX = bx + Math.cos(angle) * len;
    const endY = by + 0.28 + rng() * 0.3;
    const endZ = bz + Math.sin(angle) * len;
    const midX = (bx + endX) * 0.5 + (rng() - 0.5) * 0.2;
    const midY = (by + endY) * 0.5 + 0.12;
    const midZ = (bz + endZ) * 0.5 + (rng() - 0.5) * 0.2;

    const bCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(bx, by, bz),
      new THREE.Vector3(midX, midY, midZ),
      new THREE.Vector3(endX, endY, endZ),
    ]);
    g.add(setMatColorMesh(new THREE.TubeGeometry(bCurve, 6, 0.03, 6, false), barkMat, 0.006));

    const sprig = buildSprigTuft(
      shared,
      b % 2 === 0 ? '#FFFFFF' : '#E5EDD0',
      0.98 + rng() * 0.32,
      rng,
      true,
      2,
      'oak',
      1.0
    );
    sprig.position.set(endX, endY - 0.16, endZ);
    g.add(sprig);

    const puff = new THREE.Mesh(
      wobbleGeo(new THREE.IcosahedronGeometry(0.27 + rng() * 0.1, 1), 0.032, 7.2, b + rng() * 5),
      crownMats[b % crownMats.length]
    );
    puff.scale.set(1.28, 0.82, 1.15);
    puff.position.set(endX, endY + 0.08, endZ);
    g.add(puff);
  }

  const topSprig = buildSprigTuft(shared, '#FFFFFF', 1.18, rng, true, 3, 'oak', 1.0);
  topSprig.position.set(leanX * 0.42, h - 0.1, leanZ * 0.42);
  g.add(topSprig);
  const topPuff = new THREE.Mesh(
    wobbleGeo(new THREE.IcosahedronGeometry(0.32 + rng() * 0.09, 1), 0.036, 6.8, rng() * 9),
    crownMats[0]
  );
  topPuff.scale.set(1.3, 0.84, 1.2);
  topPuff.position.set(leanX * 0.42, h + 0.16, leanZ * 0.42);
  g.add(topPuff);

  // Grounding basal fern tuft & ink root strokes
  const fern = buildSprigTuft(shared, '#DCE5C2', 0.44 + rng() * 0.12, rng, false, 2, 'fern', 0.92);
  const fa = rng() * Math.PI * 2;
  fern.position.set(Math.cos(fa) * 0.24, -0.02, Math.sin(fa) * 0.24);
  g.add(fern);

  const rootSketchMat = getSharedTileMat(shared, { color: '#917F6C', unlitTint: '#C7B8A6', inkBias: 0.11, roughness: 0.96 });
  for (let r = 0; r < 3; r++) {
    const ra = r * 2.1 + rng() * 0.6;
    const stroke = new THREE.Mesh(new THREE.BoxGeometry(0.28 + rng() * 0.12, 0.012, 0.026), rootSketchMat);
    stroke.position.set(Math.cos(ra) * 0.24, 0.014, Math.sin(ra) * 0.24);
    stroke.rotation.y = -ra + 0.4;
    g.add(stroke);
  }

  g.scale.setScalar(scale);
  g.traverse((o) => {
    o.raycast = () => {};
  });
  return g;
}

/** Storybook Pine/Spruce Conifer: slender trunk, 3-4 tiered crossing pine bough cards, drooping spire. */
function buildPineTree(
  shared: PainterlyUniforms,
  rng: () => number,
  scale = 1.0
): THREE.Group {
  const g = new THREE.Group();
  const barkMat = getSharedTileMat(shared, {
    color: '#8E7760',
    map: getBarkTexture(),
    uvScale: [1, 2.4],
    unlitTint: '#CCB8A0',
    inkBias: 0.1,
    normalScale: 0.2,
    roughness: 0.95,
  });
  const pinePuffMat = getSharedTileMat(shared, {
    color: '#638065',
    isFoliage: true,
    isBloomCrown: true,
    alpha: 0.8,
    inkBias: 0.05,
    roughness: 0.95,
  });

  const h = 2.05 + rng() * 0.95;
  const leanX = (rng() - 0.5) * 0.22;
  const leanZ = (rng() - 0.5) * 0.2;

  const trunk = setMatColorMesh(
    wobbleGeo(new THREE.CylinderGeometry(0.026, 0.098, h * 0.92, 7), 0.015, 5.2, rng() * 9),
    barkMat,
    0.008
  );
  trunk.position.set(leanX * 0.2, h * 0.44 - 0.08, leanZ * 0.2);
  trunk.rotation.z = -leanX * 0.14;
  trunk.rotation.x = leanZ * 0.14;
  g.add(trunk);

  // Tiered crossing pine bough cards (bottom lush skirt -> slender drooping storybook apex)
  const tiers = [
    { y: 0.14, w: 1.48 + rng() * 0.2, aspect: 1.25, cards: 3, tint: '#DDE7DC' },
    { y: 0.62, w: 1.22 + rng() * 0.18, aspect: 1.25, cards: 3, tint: '#EBF2EA' },
    { y: 1.08, w: 0.96 + rng() * 0.15, aspect: 1.28, cards: 2, tint: '#FFFFFF' },
    { y: 1.46, w: 0.68 + rng() * 0.12, aspect: 1.32, cards: 2, tint: '#FFFFFF' },
  ];
  tiers.forEach((tier, idx) => {
    const scaleY = tier.y * (h / 2.4);
    const bough = buildSprigTuft(
      shared,
      tier.tint,
      tier.w * (0.92 + (h / 2.4 - 1) * 0.22),
      rng,
      true,
      tier.cards,
      'pine',
      tier.aspect
    );
    bough.position.set(leanX * (idx * 0.18), scaleY, leanZ * (idx * 0.18));
    bough.rotation.y = idx * 0.72 + rng() * 0.5;
    g.add(bough);
  });

  // Subtle soft inner evergreen volume cone for warm rim lighting when illuminated
  const innerCone = new THREE.Mesh(
    wobbleGeo(new THREE.ConeGeometry(0.46, h * 0.68, 7), 0.04, 6.2, rng() * 8),
    pinePuffMat
  );
  innerCone.position.set(leanX * 0.28, h * 0.54, leanZ * 0.28);
  g.add(innerCone);

  // Charming slightly drooping storybook top leader twig
  const spireCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(leanX * 0.42, h * 0.88, leanZ * 0.42),
    new THREE.Vector3(leanX * 0.55 + 0.06, h * 1.04, leanZ * 0.55),
    new THREE.Vector3(leanX * 0.62 + 0.14, h * 1.1, leanZ * 0.62 + 0.04),
  ]);
  g.add(setMatColorMesh(new THREE.TubeGeometry(spireCurve, 6, 0.014, 5, false), barkMat, 0.005));

  // Basal ink strokes + mossy fern tuft grounding trunk
  const rootSketchMat = getSharedTileMat(shared, { color: '#8A7A68', unlitTint: '#C4B6A4', inkBias: 0.11, roughness: 0.96 });
  for (let r = 0; r < 2; r++) {
    const ra = r * 2.6 + rng() * 0.9;
    const stroke = new THREE.Mesh(new THREE.BoxGeometry(0.24 + rng() * 0.1, 0.011, 0.022), rootSketchMat);
    stroke.position.set(Math.cos(ra) * 0.18, 0.014, Math.sin(ra) * 0.18);
    stroke.rotation.y = -ra + 0.3;
    g.add(stroke);
  }
  const fern = buildSprigTuft(shared, '#D4DFBE', 0.38 + rng() * 0.1, rng, false, 2, 'fern', 0.88);
  fern.position.set((rng() - 0.5) * 0.24, -0.02, 0.22 + rng() * 0.08);
  g.add(fern);

  g.scale.setScalar(scale);
  g.traverse((o) => {
    o.raycast = () => {};
  });
  return g;
}

/** Storybook Birch Clump: 2-3 pale-barked curving trunks with dark horizontal lenticel marks & airy top sprigs. */
function buildBirchClump(
  shared: PainterlyUniforms,
  rng: () => number,
  scale = 1.0
): THREE.Group {
  const g = new THREE.Group();
  const birchBarkMat = getSharedTileMat(shared, {
    color: '#EFE7D8',
    unlitTint: '#F2ECE0',
    inkBias: 0.09,
    roughness: 0.94,
  });
  const lenticelMat = getSharedTileMat(shared, {
    color: '#6B584A',
    unlitTint: '#8C7D72',
    inkBias: 0.12,
    roughness: 0.95,
  });
  const twigMat = getSharedTileMat(shared, {
    color: '#8D7A69',
    unlitTint: '#B2A394',
    inkBias: 0.1,
    roughness: 0.95,
  });

  const stemCount = rng() > 0.42 ? 3 : 2;
  for (let s = 0; s < stemCount; s++) {
    const baseAngle = (s / stemCount) * Math.PI * 2 + rng() * 0.5;
    const baseRad = 0.09 + rng() * 0.08;
    const bx = Math.cos(baseAngle) * baseRad;
    const bz = Math.sin(baseAngle) * baseRad;
    const h = 1.75 + rng() * 0.72 - s * 0.18;
    const spread = 0.26 + rng() * 0.22;

    const p0 = new THREE.Vector3(bx, -0.1, bz);
    const p1 = new THREE.Vector3(bx + Math.cos(baseAngle) * spread * 0.42, h * 0.36, bz + Math.sin(baseAngle) * spread * 0.42);
    const p2 = new THREE.Vector3(bx + Math.cos(baseAngle) * spread * 0.88, h * 0.74, bz + Math.sin(baseAngle) * spread * 0.88);
    const p3 = new THREE.Vector3(bx + Math.cos(baseAngle) * spread * 1.15, h, bz + Math.sin(baseAngle) * spread * 1.15);
    const curve = new THREE.CatmullRomCurve3([p0, p1, p2, p3]);
    const stem = setMatColorMesh(new THREE.TubeGeometry(curve, 9, 0.044 - s * 0.005, 7, false), birchBarkMat, 0.008);
    g.add(stem);

    // Signature horizontal dark ink birch lenticel marks along the pale trunk
    const markCount = 5 + Math.floor(rng() * 3);
    for (let m = 0; m < markCount; m++) {
      const t = 0.14 + (m / markCount) * 0.68 + rng() * 0.04;
      const pt = curve.getPoint(Math.min(0.92, t));
      const mark = new THREE.Mesh(
        new THREE.BoxGeometry(0.064 + rng() * 0.028, 0.014, 0.064 + rng() * 0.026),
        lenticelMat
      );
      mark.position.copy(pt);
      mark.rotation.y = rng() * Math.PI;
      mark.rotation.z = (rng() - 0.5) * 0.18;
      g.add(mark);
    }

    // Airy delicate silver-twig fork + light golden-sage leaf cluster near crown
    for (let b = 0; b < 2; b++) {
      const bt = 0.64 + b * 0.22;
      const bp = curve.getPoint(bt);
      const ba = baseAngle + (b === 0 ? -0.9 : 0.9) + (rng() - 0.5) * 0.5;
      const bEnd = new THREE.Vector3(
        bp.x + Math.cos(ba) * (0.34 + rng() * 0.18),
        bp.y + 0.24 + rng() * 0.2,
        bp.z + Math.sin(ba) * (0.34 + rng() * 0.18)
      );
      const tc = new THREE.CatmullRomCurve3([bp, bEnd]);
      g.add(setMatColorMesh(new THREE.TubeGeometry(tc, 4, 0.014, 5, false), twigMat, 0.0045));

      const leaf = buildSprigTuft(
        shared,
        (s + b) % 2 === 0 ? '#F2F5D8' : '#E0EBC5',
        0.72 + rng() * 0.22,
        rng,
        true,
        2,
        'oak',
        1.0
      );
      leaf.position.set(bEnd.x, bEnd.y - 0.16, bEnd.z);
      g.add(leaf);
    }

    const crown = buildSprigTuft(shared, '#F7F9E4', 0.88 + rng() * 0.2, rng, true, 2, 'oak', 1.04);
    crown.position.set(p3.x, p3.y - 0.18, p3.z);
    g.add(crown);
  }

  // Lush basal woodland fern grounding the clump
  const fern = buildSprigTuft(shared, '#DCE6C4', 0.48 + rng() * 0.14, rng, false, 2, 'fern', 0.92);
  fern.position.set((rng() - 0.5) * 0.18, -0.02, 0.2);
  g.add(fern);

  g.scale.setScalar(scale);
  g.traverse((o) => {
    o.raycast = () => {};
  });
  return g;
}

// ---------------------------------------------------------------------------
// Grounded Storytelling Sketch Vignettes
// ---------------------------------------------------------------------------

/** Cross-hatched mossy boulder cluster paired with woodland fern tufts. */
function buildMossyBoulderCluster(
  shared: PainterlyUniforms,
  rng: () => number,
  scale = 1.0
): THREE.Group {
  const g = new THREE.Group();
  const stoneLight = getSharedTileMat(shared, { color: '#C2B9A8', unlitTint: '#DDD6CA', inkBias: 0.08, roughness: 0.94 });
  const stoneDark = getSharedTileMat(shared, { color: '#ACA393', unlitTint: '#CEC6B8', inkBias: 0.1, roughness: 0.95 });
  const mossMat = getSharedTileMat(shared, { color: '#84A063', isFoliage: true, unlitTint: '#D2D8C4', inkBias: 0.06, roughness: 0.95 });
  const hatchMat = getSharedTileMat(shared, { color: '#6E5E52', unlitTint: '#8F8278', inkBias: 0.14, roughness: 0.96 });

  const specs: Array<[number, number, number, number, number, number]> = [
    [0, 0.14, 0, 0.28, 0.22, 0.24],
    [0.26, 0.08, 0.14, 0.19, 0.14, 0.16],
    [-0.22, 0.06, 0.18, 0.14, 0.1, 0.13],
  ];
  specs.forEach(([x, y, z, rx, ry, rz], i) => {
    const rock = setMatColorMesh(
      wobbleGeo(new THREE.IcosahedronGeometry(1, 1), 0.14, 5.5, i * 2.3 + rng() * 6),
      i === 0 ? stoneLight : stoneDark,
      0.016
    );
    rock.scale.set(rx, ry, rz);
    rock.position.set(x, y, z);
    rock.rotation.y = rng() * Math.PI;
    g.add(rock);

    // Soft mossy cap hugging north/top face of boulder
    if (i < 2) {
      const moss = setMatColorMesh(
        wobbleGeo(new THREE.SphereGeometry(rx * 0.72, 7, 5), 0.02, 12, i + rng() * 3),
        mossMat,
        0.008
      );
      moss.scale.set(1.12, 0.34, 0.92);
      moss.position.set(x - rx * 0.12, y + ry * 0.72, z - rz * 0.1);
      g.add(moss);
    }
  });

  // Delicate ink cross-hatch shading dashes tucked along main boulder shadow side
  for (let h = 0; h < 4; h++) {
    const dash = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.012, 0.014), hatchMat);
    dash.position.set(0.16 + h * 0.015, 0.08 + h * 0.038, 0.19 - h * 0.022);
    dash.rotation.set(0.2, 0.4, 0.72);
    g.add(dash);
  }

  // Paired curled woodland fern tufts grounding the stones
  const f1 = buildSprigTuft(shared, '#DCE5C2', 0.46 + rng() * 0.1, rng, false, 2, 'fern', 0.9);
  f1.position.set(-0.28, -0.02, -0.08);
  g.add(f1);
  const f2 = buildSprigTuft(shared, '#CBD8B2', 0.34 + rng() * 0.1, rng, false, 1, 'fern', 0.88);
  f2.position.set(0.32, -0.02, -0.1);
  g.add(f2);

  g.scale.setScalar(scale);
  g.traverse((o) => {
    o.raycast = () => {};
  });
  return g;
}

/** Fallen hollow mossy log adorned with a cluster of 3 spotted storybook toadstools & fern tuft. */
function buildFallenMossyLog(
  shared: PainterlyUniforms,
  rng: () => number,
  scale = 1.0
): THREE.Group {
  const g = new THREE.Group();
  const barkMat = getSharedTileMat(shared, {
    color: '#A4886A',
    map: getBarkTexture(),
    uvScale: [2, 1],
    unlitTint: '#D0BEA4',
    inkBias: 0.09,
    normalScale: 0.2,
    roughness: 0.95,
  });
  const hollowMat = getSharedTileMat(shared, { color: '#504136', unlitTint: '#78695F', inkBias: 0.14, roughness: 0.96 });
  const rimMat = getSharedTileMat(shared, { color: '#DED0B4', unlitTint: '#ECE2D0', inkBias: 0.08, roughness: 0.94 });
  const mossMat = getSharedTileMat(shared, { color: '#84A063', isFoliage: true, unlitTint: '#D0D6C0', inkBias: 0.06, roughness: 0.95 });
  const stemMat = getSharedTileMat(shared, { color: '#F0E7D6', unlitTint: '#F4EFE4', inkBias: 0.08, roughness: 0.94 });
  const capMat = getSharedTileMat(shared, { color: '#C97A6A', unlitTint: '#CEB4AC', inkBias: 0.09, roughness: 0.92 });
  const spotMat = getSharedTileMat(shared, { color: '#F6EEE0', unlitTint: '#FAF6EE', inkBias: 0.04, roughness: 0.94 });

  const logCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.48, 0.11, -0.04),
    new THREE.Vector3(-0.08, 0.13, 0.06),
    new THREE.Vector3(0.46, 0.1, -0.02),
  ]);
  const log = setMatColorMesh(
    wobbleGeo(new THREE.TubeGeometry(logCurve, 10, 0.115, 8, false), 0.012, 11, rng() * 5),
    barkMat,
    0.009
  );
  g.add(log);

  // Pale ring + recessed dark hollow interior at front log end
  const endRing = setMatColorMesh(new THREE.CylinderGeometry(0.114, 0.114, 0.032, 9), rimMat, 0.01);
  endRing.rotation.z = Math.PI * 0.5;
  endRing.position.set(0.46, 0.1, -0.02);
  g.add(endRing);
  const hollow = new THREE.Mesh(new THREE.CircleGeometry(0.072, 8), hollowMat);
  hollow.rotation.y = Math.PI * 0.5;
  hollow.position.set(0.478, 0.1, -0.02);
  g.add(hollow);

  // Soft mossy cushions draped along top of log
  for (let m = 0; m < 3; m++) {
    const mp = logCurve.getPoint(0.2 + m * 0.28);
    const moss = setMatColorMesh(
      wobbleGeo(new THREE.SphereGeometry(0.095 - m * 0.01, 7, 5), 0.012, 16, m + rng() * 4),
      mossMat,
      0.009
    );
    moss.scale.set(1.5, 0.42, 0.88);
    moss.position.set(mp.x, mp.y + 0.1, mp.z);
    g.add(moss);
  }

  // Cluster of 3 spotted storybook toadstool mushrooms beside the log
  const shrooms: Array<[number, number, number, number]> = [
    [-0.1, 0.16, 0.16, 0.088],
    [0.02, 0.18, 0.12, 0.066],
    [-0.2, 0.15, 0.1, 0.056],
  ];
  for (const [sx, sz, sh, cr] of shrooms) {
    const sg = new THREE.Group();
    const st = setMatColorMesh(new THREE.CylinderGeometry(cr * 0.26, cr * 0.36, sh, 7), stemMat, 0.009);
    st.position.y = sh * 0.5;
    st.rotation.z = (rng() - 0.5) * 0.16;
    sg.add(st);

    const cap = setMatColorMesh(
      wobbleGeo(new THREE.SphereGeometry(cr, 9, 6, 0, Math.PI * 2, 0, Math.PI * 0.6), 0.005, 18, sx * 10),
      capMat,
      0.011
    );
    cap.scale.set(1.08, 0.72, 1.05);
    cap.position.y = sh * 0.92;
    sg.add(cap);

    // Crisp cream spots on cap
    for (let d = 0; d < 3; d++) {
      const da = d * 2.1 + rng() * 0.5;
      const dot = new THREE.Mesh(new THREE.SphereGeometry(cr * 0.17, 5, 4), spotMat);
      dot.position.set(
        Math.cos(da) * cr * 0.52,
        sh * 0.92 + cr * 0.44,
        Math.sin(da) * cr * 0.52
      );
      sg.add(dot);
    }
    sg.position.set(sx, -0.01, sz);
    g.add(sg);
  }

  // Basal fern tuft curling behind the log
  const fern = buildSprigTuft(shared, '#DCE5C2', 0.44, rng, false, 2, 'fern', 0.9);
  fern.position.set(-0.24, -0.02, -0.16);
  g.add(fern);

  g.scale.setScalar(scale);
  g.traverse((o) => {
    o.raycast = () => {};
  });
  return g;
}

/** Crooked split-rail wooden fence run flanking meandering path exits. */
function buildCrookedFenceRun(
  shared: PainterlyUniforms,
  rng: () => number,
  posts = 4
): THREE.Group {
  const g = new THREE.Group();
  const woodMat = getSharedTileMat(shared, {
    color: '#B09472',
    map: getWoodTexture(),
    uvScale: [1.5, 1],
    unlitTint: '#D2C2AA',
    inkBias: 0.08,
    normalScale: 0.2,
    roughness: 0.94,
  });

  const spacing = 0.46;
  const startX = -((posts - 1) * spacing) * 0.5;
  const postXs: number[] = [];
  const postZs: number[] = [];
  for (let i = 0; i < posts; i++) {
    const px = startX + i * spacing + (rng() - 0.5) * 0.05;
    const pz = (rng() - 0.5) * 0.09;
    const ph = 0.34 + rng() * 0.09;
    postXs.push(px);
    postZs.push(pz);
    const post = setMatColorMesh(
      wobbleGeo(makeRoundedSlab(0.062, ph, 0.062, 0.016), 0.006, 13, i * 2 + rng() * 4),
      woodMat,
      0.007
    );
    post.position.set(px, ph * 0.46, pz);
    post.rotation.set((rng() - 0.5) * 0.14, (rng() - 0.5) * 0.22, (rng() - 0.5) * 0.2);
    g.add(post);
  }

  for (let i = 0; i < posts - 1; i++) {
    for (const ry of [0.13, 0.25]) {
      const rCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(postXs[i], ry + (rng() - 0.5) * 0.03, postZs[i]),
        new THREE.Vector3(
          (postXs[i] + postXs[i + 1]) * 0.5,
          ry - 0.018 + (rng() - 0.5) * 0.025,
          (postZs[i] + postZs[i + 1]) * 0.5 + (rng() - 0.5) * 0.04
        ),
        new THREE.Vector3(postXs[i + 1], ry + (rng() - 0.5) * 0.03, postZs[i + 1]),
      ]);
      const rail = setMatColorMesh(new THREE.TubeGeometry(rCurve, 6, 0.018, 5, false), woodMat, 0.0055);
      g.add(rail);
    }
  }

  const endFern = buildSprigTuft(shared, '#D8E2BF', 0.34, rng, false, 2, 'fern', 0.88);
  endFern.position.set(postXs[0] + 0.08, -0.02, postZs[0] + 0.1);
  g.add(endFern);

  g.traverse((o) => {
    o.raycast = () => {};
  });
  return g;
}

/** Low fern & berry-bramble glade clump grounding tree roots and ridge lines. */
function buildFernBrambleClump(
  shared: PainterlyUniforms,
  rng: () => number,
  scale = 1.0
): THREE.Group {
  const g = new THREE.Group();
  const stemMat = getSharedTileMat(shared, { color: '#786352', unlitTint: '#9C8B7E', inkBias: 0.1, roughness: 0.95 });
  const berryMat = getSharedTileMat(shared, { color: '#A85F68', unlitTint: '#A59396', inkBias: 0.08, roughness: 0.9 });

  const mainFern = buildSprigTuft(shared, '#DCE5C2', 0.58 + rng() * 0.18, rng, false, 3, 'fern', 0.92);
  mainFern.position.set(0, -0.02, 0);
  g.add(mainFern);

  const sideLeaf = buildSprigTuft(shared, '#E8F0D2', 0.44 + rng() * 0.12, rng, true, 2, 'oak', 0.95);
  sideLeaf.position.set((rng() - 0.5) * 0.28, -0.01, (rng() - 0.5) * 0.24);
  g.add(sideLeaf);

  // Arching ink bramble canes dotted with tiny dark berries
  for (let c = 0; c < 2; c++) {
    const a = c * Math.PI + rng() * 0.8;
    const bc = new THREE.CatmullRomCurve3([
      new THREE.Vector3(Math.cos(a) * -0.18, 0.0, Math.sin(a) * -0.18),
      new THREE.Vector3(Math.cos(a) * 0.04, 0.22 + rng() * 0.06, Math.sin(a) * 0.04),
      new THREE.Vector3(Math.cos(a) * 0.26, 0.06, Math.sin(a) * 0.26),
    ]);
    g.add(new THREE.Mesh(new THREE.TubeGeometry(bc, 6, 0.011, 4, false), stemMat));
    for (const bt of [0.42, 0.66]) {
      const bp = bc.getPoint(bt);
      const b = new THREE.Mesh(new THREE.SphereGeometry(0.022, 5, 4), berryMat);
      b.position.copy(bp).add(new THREE.Vector3(0, 0.015, 0));
      g.add(b);
    }
  }

  g.scale.setScalar(scale);
  g.traverse((o) => {
    o.raycast = () => {};
  });
  return g;
}

// ---------------------------------------------------------------------------
// Continuous Painted Paper Canvas Terrain (1024x1024 Illustrated Field Folio Map)
// ---------------------------------------------------------------------------

interface ExitRay {
  x: number;
  z: number;
  dx: number;
  dz: number;
}

/** Derive natural path & creek exit rays directly from the 10x10 grid. */
function computeMapExits(grid: TileNode[][]): { creeks: ExitRay[]; paths: ExitRay[] } {
  const creeks: ExitRay[] = [];
  const paths: ExitRay[] = [];
  const seenCreekEdge = new Set<string>();

  for (let gy = 0; gy < GRID_SIZE; gy++) {
    for (let gx = 0; gx < GRID_SIZE; gx++) {
      const tile = grid[gy]?.[gx];
      if (!tile) continue;
      const isBorder = gx === 0 || gx === GRID_SIZE - 1 || gy === 0 || gy === GRID_SIZE - 1;
      if (!isBorder) continue;
      const w = gridToWorld(gx, gy);
      let dx = 0;
      let dz = 0;
      if (gx === 0) dx = -1;
      else if (gx === GRID_SIZE - 1) dx = 1;
      if (gy === 0) dz = -1;
      else if (gy === GRID_SIZE - 1) dz = 1;
      // Avoid diagonal duplicates on corner tiles
      if (dx !== 0 && dz !== 0) dz = 0;

      if (tile.terrain === 'creek') {
        const key = `${dx},${dz}`;
        if (!seenCreekEdge.has(key)) {
          seenCreekEdge.add(key);
          creeks.push({ x: w.x + dx * 0.48, z: w.z + dz * 0.48, dx, dz });
        }
      } else if (tile.tileId === 'path' || tile.tileId === 'bridge') {
        paths.push({ x: w.x + dx * 0.48, z: w.z + dz * 0.48, dx, dz });
      }
    }
  }

  // Always sketch 4 charming meandering paths exiting N/E/W/S into the wilds
  const edgeMid = (GRID_SIZE - 1) * 0.5;
  const defaultPaths: ExitRay[] = [
    { x: 0.4, z: -edgeMid, dx: 0.08, dz: -1 },
    { x: edgeMid, z: -0.6, dx: 1, dz: -0.1 },
    { x: -edgeMid, z: 0.5, dx: -1, dz: 0.08 },
    { x: 0.5, z: edgeMid, dx: 0.06, dz: 1 },
  ];
  for (const dp of defaultPaths) {
    const hasSide = paths.some((p) => Math.sign(p.dx) === Math.sign(dp.dx) && Math.sign(p.dz) === Math.sign(dp.dz));
    if (!hasSide) paths.push(dp);
  }
  return { creeks, paths };
}

/** Deterministic world-space organic riverbank width modulation. */
function creekWidthWobble(arcLen: number, seed: number): number {
  return (
    Math.sin(arcLen * 0.85 + seed) * 0.048 +
    Math.cos(arcLen * 1.65 - seed * 0.7) * 0.026 +
    Math.sin(arcLen * 2.9 + seed * 1.3) * 0.012
  );
}

/** Round a creek path while keeping it close to its gameplay tiles. */
function buildCreekSplineSamples(
  { cells: ordered, extendStart, extendEnd }: CreekPath,
  grid: TileNode[][],
  junctions: Set<GridPos>
): CreekSplineSample[] {
  // Helper to compute outward direction at an endpoint so extensions leave the board smoothly
  const outwardDir = (
    end: { x: number; y: number },
    adj?: { x: number; y: number }
  ): { dx: number; dz: number } => {
    if (end.x === 0) return { dx: -1, dz: 0 };
    if (end.x === GRID_SIZE - 1) return { dx: 1, dz: 0 };
    if (end.y === 0) return { dx: 0, dz: -1 };
    if (end.y === GRID_SIZE - 1) return { dx: 0, dz: 1 };
    if (adj) {
      const dx = end.x - adj.x;
      const dz = end.y - adj.y;
      const len = Math.hypot(dx, dz) || 1;
      return { dx: dx / len, dz: dz / len };
    }
    return { dx: 1, dz: 0 };
  };

  interface CtrlPt {
    x: number;
    z: number;
  }

  const pts: CtrlPt[] = [];
  const startDir = ordered.length === 1 ? { dx: -1, dz: 0 } : outwardDir(ordered[0], ordered[1]);
  const endDir = outwardDir(ordered[ordered.length - 1], ordered[ordered.length - 2]);

  const buildExtension = (
    cell: { x: number; y: number },
    dir: { dx: number; dz: number },
    phaseSeed: number
  ): CtrlPt[] => {
    const base = gridToWorld(cell.x, cell.y);
    const px = -dir.dz;
    const pz = dir.dx;
    const dists = [1.0, 2.3, 4.1, 6.4, 9.2, 12.6, 16.4, 20.4];
    return dists.map((dist) => {
      const sway =
        Math.sin(dist * 0.34 + phaseSeed) * (0.42 + dist * 0.11) +
        Math.cos(dist * 0.19 - phaseSeed * 0.7) * (0.28 + dist * 0.03);
      return {
        x: base.x + dir.dx * dist + px * sway,
        z: base.z + dir.dz * dist + pz * sway,
      };
    });
  };

  const startExt = extendStart ? buildExtension(ordered[0], startDir, 0.45) : [];
  for (let i = startExt.length - 1; i >= 0; i--) {
    pts.push(startExt[i]);
  }
  for (let i = 0; i < ordered.length; i++) {
    const c = ordered[i];
    const w = gridToWorld(c.x, c.y);
    const prev = ordered[i - 1];
    const next = ordered[i + 1];
    // Ease only corners, keeping straight sections and endpoints on their tiles.
    // The small offset is bounded to one quarter of a tile in each axis.
    const isCorner = prev && next && prev.x !== next.x && prev.y !== next.y &&
      grid[c.y][c.x].tileId !== 'bridge' && !junctions.has(c);
    pts.push({
      x: w.x + (isCorner ? (prev.x + next.x - 2 * c.x) * TILE_SIZE * 0.25 : 0),
      z: w.z + (isCorner ? (prev.y + next.y - 2 * c.y) * TILE_SIZE * 0.25 : 0),
    });
  }
  if (extendEnd) {
    pts.push(...buildExtension(ordered[ordered.length - 1], endDir, 2.35));
  }

  // A slight corner offset softens turns without losing the underlying tile path.
  const curvePts = pts.map((p) => new THREE.Vector3(p.x, 0, p.z));
  const curve = new THREE.CatmullRomCurve3(curvePts, false, 'centripetal', 0.5);
  const sampleCount = Math.max(120, Math.min(260, pts.length * 10));
  const sampled = curve.getPoints(sampleCount);

  const seed = ordered[0].x * 1.37 + ordered[0].y * 2.19;
  const out: CreekSplineSample[] = [];
  let arcLen = 0;

  for (let i = 0; i < sampled.length; i++) {
    const p = sampled[i];
    if (i > 0) {
      const prev = sampled[i - 1];
      arcLen += Math.hypot(p.x - prev.x, p.z - prev.z);
    }
    const pPrev = sampled[Math.max(0, i - 1)];
    const pNext = sampled[Math.min(sampled.length - 1, i + 1)];
    const dx = pNext.x - pPrev.x;
    const dz = pNext.z - pPrev.z;
    const len = Math.hypot(dx, dz) || 1;
    const tx = dx / len;
    const tz = dz / len;
    const nx = -tz;
    const nz = tx;

    // Gentle hand-painted width variation; subtly widens as river meanders into distant hills
    const distFromCenter = Math.hypot(p.x, p.z);
    const farBoost = Math.max(0, distFromCenter - 5.2) * 0.012;
    const halfW = 0.44 + creekWidthWobble(arcLen, seed) + Math.min(0.18, farBoost);

    out.push({ x: p.x, z: p.z, tx, tz, nx, nz, arcLen, halfW });
  }

  return out;
}

/** Find the closest point and signed lateral distance to the smoothed creek spline. */
function queryClosestCreekSample(
  samples: CreekSplineSample[],
  wx: number,
  wz: number
): { sample: CreekSplineSample; dist: number; signedDist: number } | null {
  if (samples.length === 0) return null;
  let best = samples[0];
  let bestD2 = Infinity;
  for (let i = 0; i < samples.length; i++) {
    const s = samples[i];
    const dx = wx - s.x;
    const dz = wz - s.z;
    const d2 = dx * dx + dz * dz;
    if (d2 < bestD2) {
      bestD2 = d2;
      best = s;
    }
  }
  const dx = wx - best.x;
  const dz = wz - best.z;
  const signedDist = dx * best.nx + dz * best.nz;
  return { sample: best, dist: Math.sqrt(bestD2), signedDist };
}

/** Build a continuous ribbon BufferGeometry following the smooth creek spline. */
function buildCreekRibbonGeometry(
  samples: CreekSplineSample[],
  waterY: number,
  joiningRibbons: CreekSplineSample[],
  underlyingRibbons: CreekSplineSample[]
): THREE.BufferGeometry {
  const cols = 7; // smooth cross-section across bends (v from 0..1)
  const rows = samples.length;
  const vertCount = rows * cols;
  const positions = new Float32Array(vertCount * 3);
  const normals = new Float32Array(vertCount * 3);
  const uvs = new Float32Array(vertCount * 2);
  const indices: number[] = [];
  const waterBlend = joiningRibbons.length > 0 ? new Float32Array(vertCount * 2) : null;

  for (let r = 0; r < rows; r++) {
    const s = samples[r];
    // Subtle extra bank wobble so the physical edge feels genuinely hand-drawn
    const bankWobL =
      Math.sin(s.arcLen * 1.9 + 0.7) * 0.022 + Math.cos(s.arcLen * 3.7 - 0.5) * 0.011;
    const bankWobR =
      Math.sin(s.arcLen * 2.1 - 1.2) * 0.022 + Math.cos(s.arcLen * 3.3 + 0.9) * 0.011;
    // Slight feather margin outside nominal shoreline so the shader can draw soft wet wash + ink edge
    const pad = 0.065;

    for (let c = 0; c < cols; c++) {
      const vCross = c / (cols - 1); // 0 = left bank, 0.5 = center, 1 = right bank
      const side = vCross * 2 - 1; // -1 .. +1
      const wob = side < 0 ? bankWobL * -side : bankWobR * side;
      const offset = side * (s.halfW + pad) + wob;

      const idx = r * cols + c;
      positions[idx * 3] = s.x + s.nx * offset;
      positions[idx * 3 + 1] = waterY;
      positions[idx * 3 + 2] = s.z + s.nz * offset;

      normals[idx * 3] = 0;
      normals[idx * 3 + 1] = 1;
      normals[idx * 3 + 2] = 0;

      // UV.x = continuous distance along river flow; UV.y = exact cross-channel position (0..1)
      uvs[idx * 2] = s.arcLen * 0.58;
      uvs[idx * 2 + 1] = vCross;

      if (waterBlend) {
        const x = positions[idx * 3];
        const z = positions[idx * 3 + 2];
        const other = queryClosestCreekSample(joiningRibbons, x, z);
        const below = queryClosestCreekSample(underlyingRibbons, x, z);
        // Soften interior banks and blend the tributary into the water already underneath it.
        waterBlend[idx * 2] = other
          ? THREE.MathUtils.smoothstep(other.dist / other.sample.halfW, 0.68, 1.03)
          : 1;
        waterBlend[idx * 2 + 1] = below
          ? THREE.MathUtils.smoothstep(below.dist / below.sample.halfW, 0.32, 0.96)
          : 1;
      }
    }
  }

  for (let r = 0; r < rows - 1; r++) {
    for (let c = 0; c < cols - 1; c++) {
      const a = r * cols + c;
      const b = a + 1;
      const d = (r + 1) * cols + c;
      const e = d + 1;
      indices.push(a, b, d);
      indices.push(b, e, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  if (waterBlend) geo.setAttribute('aWaterBlend', new THREE.BufferAttribute(waterBlend, 2));
  return geo;
}

/**
 * Grass, ferns and flowers drawn flat on the meadow, upright to the fixed diagonal camera.
 * They keep to tile corners so the middle of every tile stays quiet for whatever stands on it.
 */
function paintMeadowPlants(
  ctx: CanvasRenderingContext2D,
  grid: TileNode[][],
  creekSamples: CreekSplineSample[]
): void {
  const rng = makeRng(0.2718);
  const half = GRID_SIZE * 0.5;
  const upright = (x: number, z: number, draw: () => void) => {
    ctx.save();
    ctx.translate(x, z);
    ctx.rotate(-Math.PI / 4);
    ctx.scale(1, 1.3);
    draw();
    ctx.restore();
  };
  const spots: Array<{ x: number; z: number; lush: number }> = [];
  for (let cz = -1; cz <= GRID_SIZE + 1; cz++) {
    for (let cx = -1; cx <= GRID_SIZE + 1; cx++) {
      // Clumps gather in some places and leave others bare
      const lush = 0.5 + 0.5 * Math.sin(cx * 1.7 + cz * 0.9) * Math.cos(cz * 1.3 - cx * 0.6);
      const count = Math.floor(lush * 3.4 + rng() * 1.3);
      for (let i = 0; i < count; i++) {
        spots.push({ x: cx - half + (rng() - 0.5) * 0.52, z: cz - half + (rng() - 0.5) * 0.52, lush });
      }
    }
  }
  // Far to near, so nearer tufts overlap the ones behind
  spots.sort((a, b) => a.x + a.z - (b.x + b.z));
  for (const { x, z, lush } of spots) {
    const tile = grid[Math.round(z + half - 0.5)]?.[Math.round(x + half - 0.5)];
    if (tile?.tileId === 'fire' || tile?.isCliff) continue;
    const creek = queryClosestCreekSample(creekSamples, x, z);
    if (creek && creek.dist < creek.sample.halfW + 0.12) continue;
    const roll = rng();
    const size = 0.17 + rng() * 0.11;
    if (roll < 0.66) upright(x, z, () => drawGrassTuft(ctx, rng, 0, 0, size));
    else if (roll < 0.82) upright(x, z, () => drawFlowers(ctx, rng, 0, 0, size * 0.95));
    else if (lush > 0.45) {
      upright(x, z, () => {
        for (const lean of [-0.95, 0.9, -0.1]) drawFernFrond(ctx, rng, 0, 0, size * 1.7, lean + (rng() - 0.5) * 0.3);
      });
    }
  }
}

/** Heights of the terrain mesh as built, so flat paintings and small plants can sit exactly on it. */
const GROUND_CELLS = 84;
const GROUND_STEP = 58 / GROUND_CELLS;
const groundHeights = new Float32Array((GROUND_CELLS + 1) ** 2);

function groundHeightAt(x: number, z: number): number {
  const fx = THREE.MathUtils.clamp(x / GROUND_STEP + GROUND_CELLS / 2, 0, GROUND_CELLS - 0.001);
  const fz = THREE.MathUtils.clamp(z / GROUND_STEP + GROUND_CELLS / 2, 0, GROUND_CELLS - 0.001);
  const i = Math.floor(fz) * (GROUND_CELLS + 1) + Math.floor(fx);
  const u = fx % 1;
  const v = fz % 1;
  const [a, b, c, d] = [groundHeights[i], groundHeights[i + 1], groundHeights[i + GROUND_CELLS + 1], groundHeights[i + GROUND_CELLS + 2]];
  // PlaneGeometry splits each cell from its far-right to its near-left corner
  return u + v < 1 ? a + (b - a) * u + (c - a) * v : d + (c - d) * (1 - u) + (b - d) * (1 - v);
}

/** Half-width, in tiles, of the finely painted ground around the board (11 terrain cells). */
const CLEARING_HALF = (58 / 84) * 11;

/**
 * Paint the world-space ground directly from `grid`. `clearing` paints the same picture again,
 * zoomed in on the board, and adds pen-drawn plants that would be a blur at map scale.
 */
function paintWorldSplatTexture(
  grid: TileNode[][],
  worldSize: number,
  treeSpots: Array<[number, number, number]>,
  exits: { creeks: ExitRay[]; paths: ExitRay[] },
  creekSamples: CreekSplineSample[],
  clearing = false
): THREE.CanvasTexture {
  const S = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = clearing ? 1536 : S;
  const ctx = canvas.getContext('2d')!;
  const boardEdge = GRID_SIZE * 0.5;
  if (clearing) {
    const zoom = (canvas.width / (CLEARING_HALF * 2)) / (S / worldSize);
    const corner = (0.5 - CLEARING_HALF / worldSize) * S;
    ctx.scale(zoom, zoom);
    ctx.translate(-corner, -corner);
  }
  const rng = makeRng(0.314159);

  const toPx = (wx: number, wz: number) => ({
    x: ((wx + worldSize * 0.5) / worldSize) * S,
    y: ((wz + worldSize * 0.5) / worldSize) * S,
  });
  const pxPerUnit = S / worldSize;

  const paintBloom = (
    wx: number,
    wz: number,
    radiusUnits: number,
    innerRgba: string,
    midRgba: string,
    edgeRgba: string
  ) => {
    const p = toPx(wx, wz);
    const r = radiusUnits * pxPerUnit;
    const g = ctx.createRadialGradient(p.x, p.y, r * 0.06, p.x, p.y, r);
    g.addColorStop(0, innerRgba);
    g.addColorStop(0.58, midRgba);
    g.addColorStop(1, edgeRgba);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
    ctx.fill();
  };

  // 1. Warm creamy canvas paper folio base
  ctx.fillStyle = PALETTE.parchment;
  ctx.fillRect(0, 0, S, S);

  // 1b. Soft warm cream tea-stain blooms so the canvas stays organic without heavy blotching
  const teaBlooms: Array<[number, number, number]> = [
    [-14, -12, 13],
    [13, -11, 12],
    [-15, 7, 11],
    [15, 8, 12],
    [0, -16, 13],
    [-5, 13, 10],
    [7, 12, 10],
  ];
  for (const [bx, bz, br] of teaBlooms) {
    paintBloom(
      bx,
      bz,
      br,
      'rgba(232, 214, 180, 0.22)',
      'rgba(232, 214, 180, 0.11)',
      'rgba(232, 214, 180, 0)'
    );
  }

  // 1c. Gentle warm taupe-linen shadows tucked into rolling north/west/east hill valleys
  const valleyShadows: Array<[number, number, number]> = [
    [-11.2, -10.4, 9.5],
    [-2.4, -12.6, 10.2],
    [7.4, -11.4, 9.8],
    [-13.0, -2.8, 8.8],
    [12.6, -4.0, 9.2],
    [-10.4, 6.2, 6.8],
    [10.8, 6.0, 6.8],
  ];
  for (const [hx, hz, hr] of valleyShadows) {
    paintBloom(
      hx,
      hz,
      hr,
      'rgba(218, 205, 184, 0.22)',
      'rgba(218, 205, 184, 0.11)',
      'rgba(218, 205, 184, 0)'
    );
  }

  // Helper to draw a grounded cool slate-sepia hatched contact shadow oval beneath unlit objects
  const drawHatchedShadow = (wx: number, wz: number, rx: number, rz: number, density = 1.0) => {
    const c = toPx(wx, wz);
    const prx = rx * pxPerUnit;
    const prz = rz * pxPerUnit;
    ctx.save();
    ctx.translate(c.x, c.y);
    // Soft whisper-thin cool slate grisaille wash
    const grad = ctx.createRadialGradient(0, 0, prx * 0.1, 0, 0, Math.max(prx, prz));
    grad.addColorStop(0, 'rgba(92, 92, 106, 0.24)');
    grad.addColorStop(0.65, 'rgba(116, 114, 126, 0.11)');
    grad.addColorStop(1, 'rgba(116, 114, 126, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.ellipse(0, 0, prx, prz, 0.12, 0, Math.PI * 2);
    ctx.fill();

    // Fine diagonal dip-pen shadow hatch lines tucked cleanly inside the ellipse
    ctx.strokeStyle = 'rgba(66, 62, 74, 0.28)';
    ctx.lineWidth = 0.9;
    ctx.lineCap = 'round';
    const spacing = Math.max(6.5, 9.5 / density);
    for (let u = -prx * 0.9; u <= prx * 0.9; u += spacing) {
      const nx = u / Math.max(1, prx);
      if (Math.abs(nx) >= 0.96) continue;
      const halfY = prz * Math.sqrt(Math.max(0, 1 - nx * nx)) * (0.76 + rng() * 0.22);
      const slant = halfY * 0.42;
      ctx.beginPath();
      ctx.moveTo(u - slant, -halfY);
      ctx.lineTo(u + slant, halfY);
      ctx.stroke();
    }
    ctx.restore();
  };

  // 1d. Soft misty sage glade washes under outer tree clusters + grounded hatched shadows
  for (const [tx, tz, sc] of treeSpots) {
    paintBloom(
      tx,
      tz,
      2.3 + sc * 0.9,
      'rgba(210, 214, 198, 0.34)',
      'rgba(210, 214, 198, 0.14)',
      'rgba(210, 214, 198, 0)'
    );
    drawHatchedShadow(tx + 0.24, tz + 0.22, 0.62 + sc * 0.36, 0.42 + sc * 0.24, 1.0);
  }

  // Grounded hatched shadows beneath unlit rock ledges (cliffs) & outer storytelling props
  for (let gy = 0; gy < GRID_SIZE; gy++) {
    for (let gx = 0; gx < GRID_SIZE; gx++) {
      const tile = grid[gy]?.[gx];
      if (!tile?.isCliff) continue;
      const w = gridToWorld(gx, gy);
      drawHatchedShadow(w.x + 0.18, w.z + 0.26, 0.72, 0.56, 1.15);
    }
  }

  // 2. The meadow: a pale moss ground, then transparent olive, moss and ochre washes over it
  const meadowReach = boardEdge;
  for (let i = 0; i < 65; i++) {
    const a = rng() * Math.PI * 2;
    const rad = Math.sqrt(rng()) * (6.2 + (GRID_SIZE - 10) * 0.5);
    paintBloom(Math.cos(a) * rad, Math.sin(a) * rad, 1.9 + rng() * 2.0, 'rgba(172, 184, 122, 0.72)', 'rgba(172, 184, 122, 0.42)', 'rgba(172, 184, 122, 0)');
  }
  for (const tile of grid.flat()) {
    if (tile.terrain === 'creek') continue;
    const w = gridToWorld(tile.gridPos.x, tile.gridPos.y);
    paintBloom(w.x, w.z, 1.5, 'rgba(172, 184, 122, 0.66)', 'rgba(172, 184, 122, 0.32)', 'rgba(172, 184, 122, 0)');
  }
  ctx.save();
  ctx.scale(pxPerUnit, pxPerUnit);
  ctx.translate(worldSize * 0.5, worldSize * 0.5);
  paintMeadowWashes(ctx, makeRng(0.6127), meadowReach);
  ctx.restore();

  // 3. Soft woodland shade washes under landmarks & garden soil wash under berry patches
  for (let gy = 0; gy < GRID_SIZE; gy++) {
    for (let gx = 0; gx < GRID_SIZE; gx++) {
      const tile = grid[gy]?.[gx];
      if (!tile) continue;
      const w = gridToWorld(gx, gy);
      if (tile.landmarkId) {
        paintBloom(w.x, w.z, 1.45, 'rgba(98, 120, 72, 0.46)', 'rgba(110, 132, 82, 0.22)', 'rgba(110,132,82,0)');
      }
      if (tile.tileId === 'berry_patch') {
        paintBloom(w.x, w.z, 1.05, 'rgba(138, 106, 72, 0.42)', 'rgba(138, 106, 72, 0.16)', 'rgba(138,106,72,0)');
      }
    }
  }

  // 4. Worn earth at bridge landings (path tiles draw their own track, since paths change during a run)
  for (let gy = 0; gy < GRID_SIZE; gy++) {
    for (let gx = 0; gx < GRID_SIZE; gx++) {
      const tile = grid[gy]?.[gx];
      if (!tile) continue;
      if (tile.tileId !== 'bridge') continue;
      const w = gridToWorld(gx, gy);
      paintBloom(w.x, w.z, 1.0, 'rgba(198, 170, 126, 0.60)', 'rgba(182, 152, 108, 0.30)', 'rgba(182,152,108,0)');
    }
  }

  let firePos = FIRE_POS;
  for (let gy = 0; gy < GRID_SIZE; gy++) {
    for (let gx = 0; gx < GRID_SIZE; gx++) {
      if (grid[gy]?.[gx]?.tileId === 'fire') firePos = grid[gy][gx].gridPos;
    }
  }
  // 5. Rich golden amber-ochre focal clearing wash anchoring the Fire
  const hWorld = gridToWorld(firePos.x, firePos.y);
  paintBloom(hWorld.x, hWorld.z, 2.5, 'rgba(226, 178, 108, 0.50)', 'rgba(214, 172, 112, 0.24)', 'rgba(218,164,106,0)');
  paintBloom(hWorld.x, hWorld.z, 1.45, 'rgba(210, 146, 88, 0.48)', 'rgba(206, 154, 98, 0.22)', 'rgba(218,156,94,0)');
  // 6. Damp umber-olive mossy bank wash hugging the smooth curved creek spline
  if (creekSamples.length > 0) {
    const step = Math.max(1, Math.floor(creekSamples.length / 80));
    for (let i = 0; i < creekSamples.length; i += step) {
      const s = creekSamples[i];
      if (Math.hypot(s.x, s.z) > 10.5) continue;
      for (let k = 0; k < 2; k++) {
        paintBloom(
          s.x + (rng() - 0.5) * 0.24,
          s.z + (rng() - 0.5) * 0.24,
          0.95 + s.halfW * 0.8 + rng() * 0.24,
          'rgba(122, 138, 78, 0.26)',
          'rgba(122, 138, 78, 0.13)',
          'rgba(122, 138, 78, 0)'
        );
      }
      paintBloom(
        s.x + (rng() - 0.5) * 0.14,
        s.z + (rng() - 0.5) * 0.14,
        0.58 + s.halfW * 0.65 + rng() * 0.14,
        'rgba(104, 116, 72, 0.36)',
        'rgba(110, 124, 74, 0.20)',
        'rgba(110, 124, 74, 0)'
      );
    }
  }

  // Worn earth tapers into the clearing and widens at bridge landings.
  for (const path of getVillageFootpaths(grid, (x, y) => getBridgeRotationY(x, y, grid))) {
    const curve = new THREE.CatmullRomCurve3(path.map(({ x, z }) => new THREE.Vector3(x, 0, z)));
    const points = curve.getSpacedPoints(Math.max(4, Math.ceil(curve.getLength() / 0.11)));
    points.forEach((point, i) => {
      const width = 0.27 + Math.cos(i * 0.65) * 0.045;
      paintBloom(
        point.x, point.z, width,
        'rgba(204, 184, 134, 0.15)', 'rgba(196, 174, 122, 0.09)', 'rgba(196, 174, 122, 0)'
      );
    });
  }

  // Warm, worn clay under the fire and the space where its squad gathers.
  paintBloom(
    hWorld.x - 0.07, hWorld.z - 0.04, 0.93,
    'rgba(178, 138, 96, 0.80)', 'rgba(192, 154, 108, 0.52)', 'rgba(188, 152, 106, 0)'
  );
  paintBloom(
    hWorld.x + 0.25, hWorld.z + 0.24, 0.53,
    'rgba(212, 180, 130, 0.62)', 'rgba(200, 164, 116, 0.34)', 'rgba(200, 164, 116, 0)'
  );

  // Helper inspired by gothic-world/src/outline.blood & hatch.blood:
  // organic dip-pen polyline with variable pressure, subtle wobble, tapered ends & pen lifts.
  const drawPenPath = (
    pathPts: Array<{ x: number; y: number }>,
    baseWidth: number,
    rgbaPrefix: string,
    alphaBase: number,
    seed: number,
    gapChance = 0.0,
    doublePass = false
  ) => {
    if (pathPts.length < 2) return;
    const passes = doublePass ? 2 : 1;
    for (let pass = 0; pass < passes; pass++) {
      const startIdx = pass === 0 ? 0 : Math.floor(pathPts.length * (0.08 + rng() * 0.22));
      const endIdx = pass === 0 ? pathPts.length : Math.min(pathPts.length, Math.floor(pathPts.length * (0.68 + rng() * 0.28)));
      const passScale = pass === 0 ? 1.0 : 0.52;
      const shiftBase = pass === 0 ? 0 : (rng() - 0.5) * 4.2;
      let liftLeft = 0;
      for (let i = startIdx; i < endIdx - 1; i++) {
        if (liftLeft > 0) {
          liftLeft--;
          continue;
        }
        if (gapChance > 0 && rng() < gapChance) {
          liftLeft = 1 + Math.floor(rng() * 2);
          continue;
        }
        const a = pathPts[i];
        const b = pathPts[i + 1];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const segLen = Math.hypot(dx, dy) || 1;
        const nx = -dy / segLen;
        const ny = dx / segLen;
        const t = i / Math.max(1, pathPts.length - 1);
        const taper = Math.min(1, Math.min(t, 1 - t) * 7.5 + 0.32);
        const wobA = Math.sin(i * 0.72 + seed) * 1.15 + shiftBase;
        const wobB = Math.sin((i + 1) * 0.72 + seed) * 1.15 + shiftBase;
        const press = 0.76 + 0.48 * (0.5 + 0.5 * Math.sin(i * 0.55 + seed * 1.9));
        ctx.strokeStyle = `${rgbaPrefix}${(alphaBase * taper * (pass === 0 ? 1.0 : 0.62)).toFixed(3)})`;
        ctx.lineWidth = Math.max(0.55, baseWidth * press * taper * passScale);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(a.x + nx * wobA, a.y + ny * wobA);
        ctx.lineTo(b.x + nx * wobB, b.y + ny * wobB);
        ctx.stroke();
      }
    }
  };

  // 7. Meandering continuous uncolored ink path extensions winding into the wilds
  ctx.save();
  for (let idx = 0; idx < exits.paths.length; idx++) {
    const ex = exits.paths[idx];
    const dLen = Math.hypot(ex.dx, ex.dz) || 1;
    const ux = ex.dx / dLen;
    const uz = ex.dz / dLen;
    const px = -uz;
    const pz = ux;

    const pts: Array<{ x: number; z: number }> = [];
    const steps = 32;
    const totalLen = 17.5;
    for (let k = 0; k <= steps; k++) {
      const dist = (k / steps) * totalLen;
      const sway =
        Math.sin(dist * 0.38 + idx * 1.9) * (0.45 + dist * 0.1) +
        Math.cos(dist * 0.21 - idx * 1.1) * 0.35;
      const pt = { x: ex.x + ux * dist + px * sway, z: ex.z + uz * dist + pz * sway };
      // On the board, path tiles draw the road
      if (Math.max(Math.abs(pt.x), Math.abs(pt.z)) > boardEdge) pts.push(pt);
    }

    // Whisper-light warm tea-ochre path wash
    ctx.strokeStyle = 'rgba(206, 192, 166, 0.34)';
    ctx.lineWidth = 0.70 * pxPerUnit;
    ctx.lineCap = 'round';
    ctx.beginPath();
    pts.forEach((pt, i) => {
      const q = toPx(pt.x, pt.z);
      if (i === 0) ctx.moveTo(q.x, q.y);
      else ctx.lineTo(q.x, q.y);
    });
    ctx.stroke();

    // Organic broken variable-weight dip-pen path borders (no digital dashed lines!)
    for (const side of [-1, 1]) {
      const edgePx = pts.map((pt) => toPx(pt.x + px * side * 0.34, pt.z + pz * side * 0.34));
      drawPenPath(edgePx, 1.85, 'rgba(66, 50, 38, ', 0.48, idx * 4.7 + side * 2.1, 0.16, true);
    }

    // Hand-inked stepping stones with tiny crescent shadow arcs along the uncolored path
    for (let k = 1; k < pts.length - 1; k += 2) {
      const pt = pts[k];
      const q = toPx(pt.x + (rng() - 0.5) * 0.26, pt.z + (rng() - 0.5) * 0.26);
      const rx = 4.0 + rng() * 2.6;
      const ry = 2.6 + rng() * 1.8;
      const ang = rng() * Math.PI;
      ctx.fillStyle = 'rgba(232, 222, 204, 0.58)';
      ctx.strokeStyle = 'rgba(64, 48, 36, 0.42)';
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      ctx.ellipse(q.x, q.y, rx, ry, ang, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = 'rgba(56, 48, 54, 0.36)';
      ctx.lineWidth = 1.0;
      ctx.beginPath();
      ctx.ellipse(q.x + 0.8, q.y + 0.8, rx * 0.9, ry * 0.9, ang, 0.15, Math.PI * 0.85);
      ctx.stroke();
    }
  }

  // 8. Grouped tapered dip-pen bank hachures, ink reeds, cattails & lily-pad rings along the outer creek
  if (creekSamples.length > 0) {
    ctx.lineCap = 'round';
    for (let i = 1; i < creekSamples.length - 1; i++) {
      const s = creekSamples[i];
      if (Math.hypot(s.x, s.z) < 4.5) continue;
      const cluster = 0.5 + 0.5 * Math.sin(i * 0.42);
      for (const side of [-1, 1]) {
        if (rng() > 0.34 + cluster * 0.44) continue;
        const inner = toPx(s.x + s.nx * side * (s.halfW + 0.06), s.z + s.nz * side * (s.halfW + 0.06));
        const len = (0.09 + rng() * 0.17) * (0.7 + cluster * 0.5);
        const slant = (rng() - 0.3) * 0.08;
        const outer = toPx(
          s.x + s.nx * side * (s.halfW + 0.06 + len) + s.tx * slant,
          s.z + s.nz * side * (s.halfW + 0.06 + len) + s.tz * slant
        );
        ctx.strokeStyle = side > 0 ? 'rgba(60, 56, 68, 0.42)' : 'rgba(68, 54, 42, 0.34)';
        ctx.lineWidth = 0.95 + rng() * 0.65;
        ctx.beginPath();
        ctx.moveTo(inner.x, inner.y);
        ctx.quadraticCurveTo(
          (inner.x + outer.x) * 0.5 + (rng() - 0.5) * 1.4,
          (inner.y + outer.y) * 0.5 + (rng() - 0.5) * 1.4,
          outer.x,
          outer.y
        );
        ctx.stroke();

        // Occasional delicate ink reed/cattail tufts along outer creek banks
        if (i % 7 === 0 && rng() < 0.48) {
          const base = toPx(s.x + s.nx * side * (s.halfW + 0.12), s.z + s.nz * side * (s.halfW + 0.12));
          ctx.strokeStyle = 'rgba(64, 52, 44, 0.34)';
          ctx.lineWidth = 1.0;
          for (let r = 0; r < 3; r++) {
            const lean = (r - 1) * 5.0 + (rng() - 0.5) * 2.5;
            const rh = 10 + rng() * 6;
            ctx.beginPath();
            ctx.moveTo(base.x + (r - 1) * 2.2, base.y);
            ctx.quadraticCurveTo(base.x + lean * 0.4, base.y - rh * 0.55, base.x + lean, base.y - rh);
            ctx.stroke();
          }
        }
      }
    }
  }
  ctx.restore();

  // Hill marks stop at the board, where light would show them as smears across the painted meadow
  const onBoard = (wx: number, wz: number) => Math.max(Math.abs(wx), Math.abs(wz)) < meadowReach + 0.9;

  // 9. Expressive cartographic topographic hill contours (variable weight, double-pass & tapered hachures)
  ctx.save();
  const hillCenters: Array<[number, number, number, number]> = [
    [-10.8, -10.2, 5.2, 3.6],
    [-2.0, -12.4, 6.2, 3.8],
    [7.2, -11.4, 5.6, 3.6],
    [12.6, -4.2, 4.2, 5.2],
    [-12.8, -2.6, 4.4, 5.4],
  ];
  for (let hi = 0; hi < hillCenters.length; hi++) {
    const [cx, cz, rx, rz] = hillCenters[hi];
    for (let ring = 1; ring <= 4; ring++) {
      const f = ring * 0.28;
      const segs = 40;
      const ringPts: Array<{ x: number; y: number }> = [];
      for (let k = 0; k <= segs; k++) {
        const a = (k / segs) * Math.PI * 2;
        const wob = Math.sin(a * 4 + hi + ring) * 0.24 + Math.cos(a * 3 - ring * 1.7) * 0.16;
        ringPts.push(toPx(cx + Math.cos(a) * (rx * f + wob), cz + Math.sin(a) * (rz * f + wob)));
      }
      // Double-struck broken contour rings like gothic-world outline.blood
      drawPenPath(ringPts, ring === 1 ? 1.85 : 1.35, 'rgba(70, 56, 46, ', 0.44 - ring * 0.05, hi * 7.3 + ring * 2.1, 0.08, ring <= 2);

      // Lush tapered directional slope hachures clustered on lower-right shaded slope
      const hatchCount = 13 + ring * 2;
      for (let h = 0; h < hatchCount; h++) {
        const ang = 0.05 + (h / hatchCount) * 2.15 + (hi % 2) * 0.18 + (rng() - 0.5) * 0.08;
        const hx = cx + Math.cos(ang) * rx * f;
        const hz = cz + Math.sin(ang) * rz * f;
        if (onBoard(hx, hz)) continue;
        const q = toPx(hx, hz);
        const shadeBias = 0.5 + 0.5 * Math.sin(ang - 0.45);
        const len = (8 + (h % 3) * 4.2) * (0.7 + shadeBias * 0.6);
        ctx.strokeStyle = `rgba(60, 52, 58, ${(0.24 + shadeBias * 0.16).toFixed(3)})`;
        ctx.lineWidth = 0.9 + shadeBias * 0.65;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(q.x - len * 0.36, q.y - len * 0.52);
        ctx.lineTo(q.x + len * 0.42, q.y + len * 0.56);
        ctx.stroke();
      }
    }
  }

  // Sweeping broken contour arcs gently ringing the outer glade
  for (let ring = 0; ring < 6; ring++) {
    const rUnits = 5.4 + ring * 1.65;
    for (let s = 0; s < 4; s++) {
      const a0 = rng() * Math.PI * 2;
      const span = 0.52 + rng() * 0.78;
      const arcPts: Array<{ x: number; y: number }> = [];
      for (let k = 0; k <= 16; k++) {
        const ang = a0 + (k / 16) * span;
        const wob = Math.sin(ang * 5 + ring) * 0.26 + Math.cos(ang * 3 - ring * 2) * 0.16;
        arcPts.push(toPx(Math.cos(ang) * (rUnits + wob), Math.sin(ang) * (rUnits + wob)));
      }
      if (ring === 0) continue;
      drawPenPath(arcPts, 1.35, 'rgba(84, 68, 56, ', 0.30, ring * 5.1 + s * 1.7, 0.10, false);
    }
  }
  ctx.restore();

  // 10. Pen-drawn plants
  if (clearing) {
    ctx.save();
    ctx.scale(pxPerUnit, pxPerUnit);
    ctx.translate(worldSize * 0.5, worldSize * 0.5);
    paintMeadowPlants(ctx, grid, creekSamples);
    ctx.restore();
  }

  ctx.save();
  ctx.lineCap = 'round';
  for (let i = 0; i < 240; i++) {
    const a = rng() * Math.PI * 2;
    const rad = 3.9 + Math.sqrt(rng()) * 13.8;
    const wx = Math.cos(a) * rad;
    const wz = Math.sin(a) * rad;
    // Keep calm space open around the lower-left compass rose
    if (Math.hypot(wx - -7.2, wz - 2.3) < 2.2 || onBoard(wx, wz)) continue;
    const p = toPx(wx, wz);
    const blades = 2 + Math.floor(rng() * 3);
    ctx.strokeStyle = i % 4 === 0 ? 'rgba(56, 56, 68, 0.52)' : 'rgba(64, 48, 36, 0.54)';
    ctx.lineWidth = 1.25 + rng() * 0.45;
    for (let b = 0; b < blades; b++) {
      const ox = (b - (blades - 1) * 0.5) * 4.6;
      const bh = 7.5 + rng() * 9.5;
      const lean = (rng() - 0.5) * 8;
      ctx.beginPath();
      ctx.moveTo(p.x + ox, p.y);
      ctx.quadraticCurveTo(p.x + ox + lean * 0.5, p.y - bh * 0.6, p.x + ox + lean, p.y - bh);
      ctx.stroke();
    }
    // Occasional tiny curved fern-arc motif beside tufts
    if (i % 6 === 0) {
      ctx.strokeStyle = 'rgba(72, 58, 48, 0.34)';
      ctx.lineWidth = 1.0;
      ctx.beginPath();
      ctx.arc(p.x + 12, p.y - 3, 5.0, Math.PI * 1.1, Math.PI * 1.9);
      ctx.stroke();
    }
  }
  ctx.restore();

  // 11. Gentle outer dissolve (max 0.35!) so sketched hills, paths, creeks & washes stay vividly visible
  const edgeDissolve = ctx.createRadialGradient(
    S * 0.5,
    S * 0.5,
    10.0 * pxPerUnit,
    S * 0.5,
    S * 0.5,
    27.5 * pxPerUnit
  );
  edgeDissolve.addColorStop(0, 'rgba(245, 235, 214, 0)');
  edgeDissolve.addColorStop(0.62, 'rgba(245, 235, 214, 0.14)');
  edgeDissolve.addColorStop(1, 'rgba(245, 235, 214, 0.35)');
  ctx.fillStyle = edgeDissolve;
  ctx.fillRect(0, 0, S, S);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.NoColorSpace;
  tex.minFilter = clearing ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = clearing;
  tex.anisotropy = clearing ? 4 : 1;
  tex.needsUpdate = true;
  tex.userData.ownedByObject = true;
  return tex;
}

/**
 * Merge duplicate static meshes sharing the same shader-feature signature inside a container
 * into indexed BufferGeometries with baked `aStaticColor`. Collapses dozens of GLB tree/boulder/
 * log/fence variants from ~160 draw calls down to ~4-6 draw calls with 3x less vertex memory!
 */
function batchStaticMeshesToInstanced(root: THREE.Group, holders: THREE.Group[]): void {
  if (holders.length === 0) return;
  root.updateMatrixWorld(true);
  const invRoot = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const buckets = new Map<
    string,
    {
      sampleMat: THREE.ShaderMaterial;
      name: string;
      castShadow: boolean;
      receiveShadow: boolean;
      noShadowCaster: boolean;
      renderOrder: number;
      meshes: THREE.Mesh[];
    }
  >();

  for (let h = 0; h < holders.length; h++) {
    const holder = holders[h];
    if (!holder.parent) continue;
    holder.traverse((obj) => {
      if (!(obj as THREE.Mesh).isMesh || (obj as THREE.InstancedMesh).isInstancedMesh) return;
      const mesh = obj as THREE.Mesh;
      if (Array.isArray(mesh.material)) return;
      if (!mesh.geometry || !mesh.material) return;
      const shMat = mesh.material as THREE.ShaderMaterial;
      if (shMat.uniforms?.uIsBloomCrown?.value > 0.5) return;
      if ((shMat.uniforms?.uEmissiveStrength?.value ?? 0) > 0.001) return;
      if ((shMat.uniforms?.uHasMap?.value ?? 0) > 0.5) return;
      if (!shMat.uniforms?.uBaseColor || shMat.transparent) return;
      if (shMat.vertexColors || mesh.geometry.attributes.color) return;
      if (!mesh.geometry.attributes.position) return;
      const noShadow = Boolean(mesh.userData?.noShadowCaster);
      const isFoliage = (shMat.uniforms.uIsFoliage?.value ?? 0) > 0.5 ? 1 : 0;
      const isMetal = (shMat.uniforms.uMetalness?.value ?? 0) > 0.15 ? 1 : 0;
      const dbl = shMat.side === THREE.DoubleSide ? 1 : 0;
      const key = `${isFoliage}|${isMetal}|${dbl}|${mesh.name === 'ink_outline' ? 'o' : 'm'}|${mesh.castShadow ? 1 : 0}|${mesh.receiveShadow ? 1 : 0}|${noShadow ? 1 : 0}|${mesh.renderOrder}`;
      let bucket = buckets.get(key);
      if (!bucket) {
        bucket = {
          sampleMat: shMat,
          name: mesh.name,
          castShadow: mesh.castShadow,
          receiveShadow: mesh.receiveShadow,
          noShadowCaster: noShadow,
          renderOrder: mesh.renderOrder,
          meshes: [],
        };
        buckets.set(key, bucket);
      }
      bucket.meshes.push(mesh);
    });
  }

  let batchedAny = false;
  const batchGroup = new THREE.Group();
  batchGroup.name = 'merged_foliage';

  for (const b of buckets.values()) {
    if (b.meshes.length < 2) continue;
    const mergedGeo = mergeStaticColorMeshes(b.meshes, invRoot);
    if (!mergedGeo) continue;

    // Pick a staticVertexColor material matching this bucket's shader features
    const refMat = b.meshes.find((m) => (m.material as THREE.ShaderMaterial).defines?.USE_STATIC_COLOR)?.material as THREE.ShaderMaterial | undefined;
    const outMat = refMat ?? b.sampleMat;
    let finalMat: THREE.ShaderMaterial = outMat;
    if (!outMat.defines?.USE_STATIC_COLOR) {
      finalMat = outMat.clone();
      finalMat.defines = { ...outMat.defines, USE_STATIC_COLOR: 1 };
      finalMat.uniforms = {
        ...outMat.uniforms,
        uBaseColor: { value: new THREE.Color(1, 1, 1) },
      };
      finalMat.needsUpdate = true;
      finalMat.userData.sharedMaterial = false;
    }

    const merged = new THREE.Mesh(mergedGeo, finalMat);
    merged.name = b.name;
    merged.castShadow = b.castShadow;
    merged.receiveShadow = b.receiveShadow;
    merged.renderOrder = b.renderOrder;
    merged.raycast = () => {};
    merged.userData.sharedGeometry = false;
    merged.userData.sharedMaterial = Boolean(refMat);
    if (b.noShadowCaster) merged.userData.noShadowCaster = true;
    batchGroup.add(merged);

    for (const m of b.meshes) {
      m.parent?.remove(m);
    }
    batchedAny = true;
  }

  if (batchedAny) {
    // Prune now-empty foliage holder groups so shadow/scene traversal stays tiny
    for (const holder of holders) {
      let hasRenderable = false;
      holder.traverse((o) => {
        if ((o as THREE.Mesh).isMesh || (o as THREE.LineSegments).isLineSegments || (o as THREE.Sprite).isSprite) {
          hasRenderable = true;
        }
      });
      if (!hasRenderable && holder.parent) {
        holder.parent.remove(holder);
      }
    }
    root.add(batchGroup);
    bumpGlbAttachVersion();
  }
}

/** Build the seamless painted paper canvas terrain and richly illustrated unlit sketch woodland. */
export function buildDioramaBase(shared: PainterlyUniforms, grid: TileNode[][]): THREE.Group {
  lastBuildGrid = grid;
  const root = new THREE.Group();
  root.name = 'diorama_base';
  const rng = makeRng(0.4242);

  const exits = computeMapExits(grid);
  const { paths, junctions } = traceWaterLayout(grid);
  const creekRibbons = paths.map((path) => buildCreekSplineSamples(path, grid, junctions));
  const creekSamples = creekRibbons.flat();
  const samplesByTile = new Map<TileNode, CreekSplineSample[]>();
  for (const [i, { cells }] of paths.entries()) {
    for (const { x, y } of cells) {
      const tile = grid[y][x];
      if (!samplesByTile.has(tile)) samplesByTile.set(tile, creekRibbons[i]);
    }
  }
  creekSamplesByGrid.set(grid, samplesByTile);

  const cellTargetY = (gx: number, gy: number): number => {
    const cx = Math.max(0, Math.min(GRID_SIZE - 1, gx));
    const cy = Math.max(0, Math.min(GRID_SIZE - 1, gy));
    const t = grid[cy]?.[cx];
    if (!t) return 0.08;
    // Keep base grid flat-ish around dry land; the smooth spline carves the actual riverbed!
    const topY = Math.max(0.08, t.elevation || 0.12);
    return Math.max(0.066, topY - 0.009);
  };

  const sampleTerrainHeight = (x: number, z: number): number => {
    const dist = Math.hypot(x, z);
    const organicEdge =
      Math.sin(x * 0.41 + z * 0.33) * 0.45 + Math.cos(z * 0.53 - x * 0.27) * 0.35;

    const fgx = x / TILE_SIZE + (GRID_SIZE - 1) * 0.5;
    const fgy = z / TILE_SIZE + (GRID_SIZE - 1) * 0.5;
    const x0 = Math.floor(fgx);
    const y0 = Math.floor(fgy);
    const tx = fgx - x0;
    const ty = fgy - y0;
    const h00 = cellTargetY(x0, y0);
    const h10 = cellTargetY(x0 + 1, y0);
    const h01 = cellTargetY(x0, y0 + 1);
    const h11 = cellTargetY(x0 + 1, y0 + 1);
    const hx0 = h00 + (h10 - h00) * tx;
    const hx1 = h01 + (h11 - h01) * tx;
    let y = hx0 + (hx1 - hx0) * ty;

    const boardPad = (GRID_SIZE - 10) * 0.5;
    const edgeOut = Math.max(Math.abs(x), Math.abs(z)) - (4.7 + boardPad);
    if (edgeOut > 0) {
      const m = Math.min(1, edgeOut / 1.4);
      const subtleWave =
        Math.sin(x * 0.72 + z * 0.48) * 0.012 + Math.cos(x * 0.43 - z * 0.85) * 0.009;
      y = y + (0.082 + subtleWave - y) * m;
    }

    const hillStart = 6.2 + boardPad + organicEdge * 0.45;
    if (dist > hillStart) {
      const t = Math.min(1, (dist - hillStart) / 14.5);
      const southSuppress = z > 4.2 + boardPad ? Math.max(0.06, 1.0 - (z - (4.2 + boardPad)) / 6.5) : 1.0;
      const ridge =
        0.58 +
        Math.sin(x * 0.23 + 0.4) * Math.cos(z * 0.21 - 0.2) * 0.95 +
        Math.sin(x * 0.45 - z * 0.34) * 0.34;
      y += Math.max(0, ridge) * t * t * (1.85 - 0.45 * t) * southSuppress;
    }

    // Lower the bed under the same channels that the water meshes cover.
    let carve = 0;
    const closest = queryClosestCreekSample(creekSamples, x, z);
    if (closest) {
      const inner = closest.sample.halfW * 0.82;
      const outer = closest.sample.halfW + 0.72;
      carve = THREE.MathUtils.smoothstep(outer - closest.dist, 0, outer - inner);
    }
    y = THREE.MathUtils.lerp(y, -0.095, carve);

    return y;
  };

  // Rich natural layered forest stands: 34 trees across 3 distinct storybook archetypes!
  // Includes a few gentle low framing pines peeking in far bottom corners without blocking dock/sightlines.
  type TreeSpec = [number, number, number, 'oak' | 'pine' | 'birch'];
  const forestSpecs: TreeSpec[] = [
    // Northern Pine Ridge & Elder Oak Backdrop
    [-6.6, -6.4, 1.18, 'oak'],
    [-5.0, -7.8, 1.48, 'pine'],
    [-3.1, -6.9, 0.88, 'birch'],
    [-1.4, -7.9, 1.24, 'oak'],
    [0.6, -8.8, 1.62, 'pine'],
    [2.6, -7.6, 1.12, 'birch'],
    [4.6, -8.2, 1.42, 'pine'],
    [6.3, -6.7, 1.26, 'oak'],
    [-8.4, -8.6, 1.54, 'pine'],
    [-5.8, -10.1, 1.38, 'oak'],
    [-2.4, -10.6, 1.68, 'pine'],
    [1.8, -10.8, 1.32, 'oak'],
    [5.6, -10.0, 1.58, 'pine'],
    [8.8, -8.2, 1.46, 'pine'],
    // Western Birch Glade & Mixed Woods
    [-7.1, -4.4, 1.04, 'birch'],
    [-8.6, -5.6, 1.36, 'oak'],
    [-7.8, -2.0, 1.18, 'birch'],
    [-9.5, -2.8, 1.52, 'pine'],
    [-7.2, 1.2, 0.96, 'oak'],
    [-9.1, 0.6, 1.28, 'birch'],
    [-10.8, -0.8, 1.44, 'pine'],
    [-8.0, 3.6, 0.92, 'birch'],
    // Eastern Oak Hollow & Pine Slope
    [7.4, -4.4, 1.16, 'oak'],
    [9.2, -5.8, 1.48, 'pine'],
    [7.9, -1.2, 1.08, 'oak'],
    [9.6, -1.9, 1.32, 'birch'],
    [7.3, 1.8, 0.94, 'oak'],
    [9.2, 1.4, 1.38, 'pine'],
    [10.8, 0.2, 1.24, 'oak'],
    [8.4, 3.8, 0.86, 'oak'],
    // Soft low framing corners (kept well outside central sightlines & mobile card dock)
    [-8.6, 5.8, 0.84, 'pine'],
    [-10.2, 4.6, 1.02, 'pine'],
    [8.8, 5.9, 0.82, 'pine'],
    [10.4, 4.4, 0.98, 'oak'],
  ];

  // Keep trees gently nudged away from meandering creek exits so rivers flow cleanly
  const isNearCreekExit = (x: number, z: number): boolean => {
    for (const cr of exits.creeks) {
      const rx = x - cr.x;
      const rz = z - cr.z;
      const proj = rx * cr.dx + rz * cr.dz;
      if (proj > -0.6 && proj < 12) {
        const perp = Math.abs(-rx * cr.dz + rz * cr.dx);
        if (perp < 1.35) return true;
      }
    }
    return false;
  };
  const boardPad = (GRID_SIZE - 10) * 0.5;
  const pushOut = (v: number) => (Math.abs(v) > 2.5 ? v + Math.sign(v) * boardPad : v);
  const activeTrees = forestSpecs
    .map(([tx, tz, sc, kind]): TreeSpec => [pushOut(tx), pushOut(tz), sc, kind])
    .filter(([tx, tz]) => !isNearCreekExit(tx, tz));
  const treeSpots: Array<[number, number, number]> = activeTrees.map(([x, z, sc]) => [x, z, sc]);

  // 1. One continuous painted ground plane
  const worldSize = 58;
  const terrainGeo = new THREE.PlaneGeometry(worldSize, worldSize, 64, 64);
  terrainGeo.rotateX(-Math.PI * 0.5);
  const tPos = terrainGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < tPos.count; i++) {
    const x = tPos.getX(i);
    const z = tPos.getZ(i);
    tPos.setY(i, sampleTerrainHeight(x, z));
  }
  terrainGeo.computeVertexNormals();
  groundHeights.set(Float32Array.from({ length: tPos.count }, (_, i) => tPos.getY(i)));

  // The board gets its own finely painted sheet; the rest of the map shares the coarse one
  const indices = terrainGeo.index!.array;
  const nearIdx: number[] = [];
  const farIdx: number[] = [];
  for (let i = 0; i < indices.length; i += 3) {
    const tri = [indices[i], indices[i + 1], indices[i + 2]];
    const inside = tri.every((v) => Math.max(Math.abs(tPos.getX(v)), Math.abs(tPos.getZ(v))) < CLEARING_HALF + 0.01);
    (inside ? nearIdx : farIdx).push(...tri);
  }
  const clearingGeo = terrainGeo.clone();
  clearingGeo.setIndex(nearIdx);
  terrainGeo.setIndex(farIdx);
  const cUv = clearingGeo.attributes.uv as THREE.BufferAttribute;
  for (let i = 0; i < tPos.count; i++) {
    cUv.setXY(i, 0.5 + tPos.getX(i) / (CLEARING_HALF * 2), 0.5 - tPos.getZ(i) / (CLEARING_HALF * 2));
  }
  for (const [geo, clearing] of [[terrainGeo, false], [clearingGeo, true]] as const) {
    const terrainMat = createPainterlyMaterial(shared, {
      color: '#FFFFFF',
      map: paintWorldSplatTexture(grid, worldSize, treeSpots, exits, creekSamples, clearing),
      isTerrain: true,
      unlitTint: PALETTE.parchment,
      inkBias: 0.08,
    });
    const terrainMesh = new THREE.Mesh(geo, terrainMat);
    terrainMesh.name = clearing ? 'painted_paper_terrain_clearing' : 'painted_paper_terrain';
    terrainMesh.userData.noShadowCaster = true;
    terrainMesh.raycast = () => {};
    root.add(terrainMesh);
  }

  // 1b. Crisp high-res (512x512) hand-inked cartographic compass rose decal on the lower-left wing
  const roseCanvas = document.createElement('canvas');
  roseCanvas.width = 512;
  roseCanvas.height = 512;
  const rctx = roseCanvas.getContext('2d');
  if (rctx) {
    rctx.clearRect(0, 0, 512, 512);
    rctx.translate(256, 256);
    rctx.rotate(-0.14);
    const rr = 166;
    // Double broken archival hairline rings
    rctx.strokeStyle = 'rgba(58, 45, 36, 0.62)';
    rctx.lineWidth = 3.2;
    rctx.lineCap = 'round';
    rctx.beginPath();
    rctx.arc(0, 0, rr, 0.1, Math.PI * 1.9);
    rctx.stroke();
    rctx.lineWidth = 1.9;
    rctx.beginPath();
    rctx.arc(0, 0, rr * 0.85, 0.28, Math.PI * 2.12);
    rctx.stroke();
    rctx.strokeStyle = 'rgba(72, 66, 78, 0.42)';
    rctx.lineWidth = 1.5;
    rctx.beginPath();
    rctx.arc(0, 0, rr * 0.56, -0.2, Math.PI * 1.72);
    rctx.stroke();
    // Fine radial ticks around outer ring
    for (let d = 0; d < 32; d++) {
      const ang = (d / 32) * Math.PI * 2;
      const inner = d % 8 === 0 ? rr * 0.78 : d % 4 === 0 ? rr * 0.85 : rr * 0.92;
      rctx.strokeStyle = d % 8 === 0 ? 'rgba(48, 36, 28, 0.74)' : 'rgba(62, 50, 42, 0.44)';
      rctx.lineWidth = d % 8 === 0 ? 2.6 : d % 4 === 0 ? 1.8 : 1.2;
      rctx.beginPath();
      rctx.moveTo(Math.cos(ang) * inner, Math.sin(ang) * inner);
      rctx.lineTo(Math.cos(ang) * rr, Math.sin(ang) * rr);
      rctx.stroke();
    }
    // Delicate diagonal secondary points
    for (let s = 0; s < 4; s++) {
      const ang = s * Math.PI * 0.5 - Math.PI * 0.25;
      const cos = Math.cos(ang);
      const sin = Math.sin(ang);
      const px = -sin;
      const py = cos;
      const tip = rr * 0.56;
      const side = rr * 0.085;
      rctx.fillStyle = 'rgba(64, 62, 76, 0.46)';
      rctx.beginPath();
      rctx.moveTo(0, 0);
      rctx.lineTo(cos * tip, sin * tip);
      rctx.lineTo(px * side, py * side);
      rctx.closePath();
      rctx.fill();
      rctx.strokeStyle = 'rgba(54, 42, 34, 0.58)';
      rctx.lineWidth = 1.9;
      rctx.beginPath();
      rctx.moveTo(-px * side, -py * side);
      rctx.lineTo(cos * tip, sin * tip);
      rctx.lineTo(px * side, py * side);
      rctx.closePath();
      rctx.stroke();
    }
    // 4-point cardinal star with crisp light/dark engraved facets
    for (let s = 0; s < 4; s++) {
      const ang = s * Math.PI * 0.5 - Math.PI * 0.5;
      const cos = Math.cos(ang);
      const sin = Math.sin(ang);
      const px = -sin;
      const py = cos;
      const tip = s === 0 ? rr * 0.98 : rr * 0.78;
      const side = rr * 0.145;
      rctx.fillStyle = s === 0 ? 'rgba(48, 48, 62, 0.72)' : 'rgba(62, 54, 48, 0.56)';
      rctx.beginPath();
      rctx.moveTo(0, 0);
      rctx.lineTo(cos * tip, sin * tip);
      rctx.lineTo(px * side, py * side);
      rctx.closePath();
      rctx.fill();
      rctx.strokeStyle = 'rgba(46, 34, 26, 0.74)';
      rctx.lineWidth = 2.4;
      rctx.beginPath();
      rctx.moveTo(-px * side, -py * side);
      rctx.lineTo(cos * tip, sin * tip);
      rctx.lineTo(px * side, py * side);
      rctx.closePath();
      rctx.stroke();
    }
    // Tiny central pin ring
    rctx.fillStyle = PALETTE.parchment;
    rctx.strokeStyle = 'rgba(46, 34, 26, 0.78)';
    rctx.lineWidth = 2.2;
    rctx.beginPath();
    rctx.arc(0, 0, 10, 0, Math.PI * 2);
    rctx.fill();
    rctx.stroke();
    // Crisp serif 'N' above the north arrow
    rctx.fillStyle = 'rgba(46, 34, 26, 0.78)';
    rctx.font = 'italic 54px Georgia, serif';
    rctx.textAlign = 'center';
    rctx.textBaseline = 'bottom';
    rctx.fillText('N', 0, -rr * 1.07);

    const roseTex = new THREE.CanvasTexture(roseCanvas);
    roseTex.colorSpace = THREE.NoColorSpace;
    roseTex.minFilter = THREE.LinearMipmapLinearFilter;
    roseTex.magFilter = THREE.LinearFilter;
    roseTex.generateMipmaps = true;
    roseTex.anisotropy = 4;
    roseTex.userData.ownedByObject = true;

    const roseGeo = new THREE.PlaneGeometry(2.15, 2.15);
    roseGeo.rotateX(-Math.PI * 0.5);
    const roseMat = new THREE.ShaderMaterial({
      uniforms: {
        uMap: { value: roseTex },
        uNightFactor: shared.uNightFactor,
      },
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform sampler2D uMap;
        uniform float uNightFactor;
        varying vec2 vUv;
        void main() {
          vec4 t = texture2D(uMap, vUv);
          if (t.a < 0.02) discard;
          // Crisp warm-walnut ink on day paper; whisper-soft silver-indigo on night sumi
          vec3 dayCol = vec3(0.08, 0.055, 0.04);
          vec3 nightCol = vec3(0.32, 0.36, 0.50);
          vec3 col = mix(dayCol, nightCol, uNightFactor);
          float alpha = t.a * mix(0.76, 0.24, uNightFactor);
          gl_FragColor = vec4(col, alpha);
        }
      `,
      transparent: true,
      depthWrite: false,
    });

    // Pick a serene, unobstructed dry spot in the lower-left (or right) wing clear of creek & trees
    const roseCandidates: Array<[number, number]> = [
      [-6.8, 5.6],
      [-5.6, 5.9],
      [-8.2, 4.9],
      [7.4, -0.6],
      [7.0, 2.0],
      [-8.6, 1.8],
      [-7.2, -1.6],
    ];
    let rx = -6.8;
    let rz = 5.6;
    for (const [cx, cz] of roseCandidates) {
      const closestCreek = queryClosestCreekSample(creekSamples, cx, cz);
      const creekClear = !closestCreek || closestCreek.dist > 1.85;
      const treeClear = activeTrees.every(([tx, tz]) => Math.hypot(cx - tx, cz - tz) > 1.55);
      if (creekClear && treeClear) {
        rx = cx;
        rz = cz;
        break;
      }
    }
    const roseMesh = new THREE.Mesh(roseGeo, roseMat);
    roseMesh.name = 'cartographic_compass_rose';
    roseMesh.position.set(rx, sampleTerrainHeight(rx, rz) + 0.028, rz);
    roseMesh.renderOrder = 1;
    roseMesh.userData.noShadowCaster = true;
    roseMesh.raycast = () => {};
    root.add(roseMesh);
  }

  const waterY = 0.036;
  const addWater = (geo: THREE.BufferGeometry) => {
    const mat = createPainterlyMaterial(shared, {
      color: '#6BA9B4',
      map: getWaterTexture(),
      isWater: true,
      alpha: 0.94,
      unlitTint: PALETTE.parchment,
      inkBias: 0.14,
      doubleSided: true,
    });
    if (geo.hasAttribute('aWaterBlend')) mat.defines.CREEK_JUNCTION = 1;
    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = 'painted_river_ribbon';
    mesh.renderOrder = 1;
    mesh.raycast = () => {};
    root.add(mesh);
  };
  for (const [i, samples] of creekRibbons.entries()) {
    const pathJunctions = paths[i].cells.filter((cell) => junctions.has(cell));
    const joining = [];
    const underlying = [];
    for (const [j, path] of paths.entries()) {
      if (i === j || !pathJunctions.some((cell) => path.cells.includes(cell))) continue;
      joining.push(creekRibbons[j]);
      if (j < i) underlying.push(creekRibbons[j]);
    }
    const geo = buildCreekRibbonGeometry(samples, waterY, joining.flat(), underlying.flat());
    addWater(geo);
  }

  // 2. Outer rolling hills come directly from sampleTerrainHeight() so the creek bed carves cleanly
  // through them without separate low-poly dome meshes clipping trees or water.

  // 3. Place the 3 distinct storybook tree archetypes across the glades (GLB variants + procedural fallback)
  const foliageHolders: THREE.Group[] = [];
  const foliagePromises: Promise<unknown>[] = [];
  const treeVariantIds: Record<'oak' | 'pine' | 'birch', string[]> = {
    oak: ['tree_oak', 'tree_oak_v1', 'tree_oak_v2'],
    pine: ['tree_pine', 'tree_pine_v1', 'tree_pine_v2'],
    birch: ['tree_birch', 'tree_birch_v1', 'tree_birch_v2'],
  };
  activeTrees.forEach(([tx, tz, sc, archetype], idx) => {
    const holder = new THREE.Group();
    holder.position.set(tx, sampleTerrainHeight(tx, tz) - 0.06, tz);
    holder.rotation.y = rng() * Math.PI * 2;
    root.add(holder);

    const fallback =
      archetype === 'pine'
        ? buildPineTree(shared, rng, sc)
        : archetype === 'birch'
          ? buildBirchClump(shared, rng, sc)
          : buildOakTree(shared, rng, sc, rng() > 0.5 ? '#877057' : '#735E49');
    holder.add(fallback);

    foliageHolders.push(holder);
    const pool = treeVariantIds[archetype];
    const variantId = pool[(idx + Math.floor(rng() * pool.length)) % pool.length];
    foliagePromises.push(
      attachGlbAsset(variantId, holder, shared, {
        fallbackGroup: fallback,
        scale: sc,
        shareMaterials: true,
        skipOutline: true,
        castShadow: Math.hypot(tx, tz) < 12.0,
        onAttached: ({ root: glbRoot }) => {
          glbRoot.traverse((o) => {
            o.raycast = () => {};
          });
        },
      })
    );
  });

  // 4. Grounded Storytelling Vignettes: mossy boulders, hollow logs + toadstools, crooked fences
  const boulderSpots: Array<[number, number, number]> = [
    [-6.2, -4.8, 1.12],
    [6.6, -5.2, 1.05],
    [-6.9, 2.6, 0.92],
    [6.9, 2.9, 0.88],
    [0.9, -6.5, 1.15],
    [-4.1, -8.8, 1.24],
    [7.4, -7.8, 1.18],
  ];
  const boulderVariants = ['boulder_cluster', 'boulder_cluster_v1'];
  boulderSpots.forEach(([bx0, bz0, bs], idx) => {
    const bx = pushOut(bx0);
    const bz = pushOut(bz0);
    if (isNearCreekExit(bx, bz)) return;
    const holder = new THREE.Group();
    holder.position.set(bx, sampleTerrainHeight(bx, bz) - 0.03, bz);
    holder.rotation.y = rng() * Math.PI * 2;
    root.add(holder);

    const fallback = buildMossyBoulderCluster(shared, rng, bs);
    holder.add(fallback);

    foliageHolders.push(holder);
    const variantId = boulderVariants[(idx + Math.floor(rng() * boulderVariants.length)) % boulderVariants.length];
    foliagePromises.push(
      attachGlbAsset(variantId, holder, shared, {
        fallbackGroup: fallback,
        scale: bs,
        shareMaterials: true,
        skipOutline: true,
        castShadow: false,
        onAttached: ({ root: glbRoot }) => {
          glbRoot.traverse((o) => {
            o.raycast = () => {};
          });
        },
      })
    );
  });

  const logSpots: Array<[number, number, number, number]> = [
    [-5.8, -1.8, 1.05, 0.48],
    [6.2, -0.6, 0.98, -0.62],
    [-2.2, -6.1, 1.08, 0.16],
    [4.4, -6.2, 0.96, -0.35],
    [7.6, 4.6, 0.86, 0.72],
  ];
  const logVariants = ['mossy_log', 'mossy_log_v1'];
  logSpots.forEach(([lx0, lz0, ls, rot], idx) => {
    const lx = pushOut(lx0);
    const lz = pushOut(lz0);
    if (isNearCreekExit(lx, lz)) return;
    const holder = new THREE.Group();
    holder.position.set(lx, sampleTerrainHeight(lx, lz) - 0.02, lz);
    holder.rotation.y = rot;
    root.add(holder);

    const fallback = buildFallenMossyLog(shared, rng, ls);
    holder.add(fallback);

    foliageHolders.push(holder);
    const variantId = logVariants[(idx + Math.floor(rng() * logVariants.length)) % logVariants.length];
    foliagePromises.push(
      attachGlbAsset(variantId, holder, shared, {
        fallbackGroup: fallback,
        scale: ls,
        shareMaterials: true,
        skipOutline: true,
        castShadow: false,
        onAttached: ({ root: glbRoot }) => {
          glbRoot.traverse((o) => {
            o.raycast = () => {};
          });
        },
      })
    );
  });

  // Crooked split-rail wooden fences flanking two meandering path exits
  const fenceVariants = ['crooked_fence', 'crooked_fence_v1'];
  for (let i = 0; i < Math.min(2, exits.paths.length); i++) {
    const ex = exits.paths[i];
    const dLen = Math.hypot(ex.dx, ex.dz) || 1;
    const ux = ex.dx / dLen;
    const uz = ex.dz / dLen;
    const px = -uz;
    const pz = ux;
    const fx = ex.x + ux * 1.45 + px * 0.92;
    const fz = ex.z + uz * 1.45 + pz * 0.92;
    if (isNearCreekExit(fx, fz)) continue;
    const holder = new THREE.Group();
    holder.position.set(fx, sampleTerrainHeight(fx, fz) - 0.02, fz);
    holder.rotation.y = Math.atan2(-uz, ux) + (rng() - 0.5) * 0.25;
    root.add(holder);

    const fallback = buildCrookedFenceRun(shared, rng, 4);
    holder.add(fallback);

    foliageHolders.push(holder);
    const variantId = fenceVariants[i % fenceVariants.length];
    foliagePromises.push(
      attachGlbAsset(variantId, holder, shared, {
        fallbackGroup: fallback,
        scale: 1.0,
        shareMaterials: true,
        skipOutline: true,
        castShadow: false,
        onAttached: ({ root: glbRoot }) => {
          glbRoot.traverse((o) => {
            o.raycast = () => {};
          });
        },
      })
    );
  }

  // 5. Low fern & berry-bramble glade clumps grounding tree bases, clearings & hill ridges
  const brambleCoords: Array<[number, number, number]> = [
    [6.1, -5.8, 0.92],
    [6.7, -2.6, 0.86],
    [6.6, 0.7, 0.8],
    [-6.4, -5.3, 0.92],
    [-6.7, -0.4, 0.84],
    [-2.8, -6.6, 0.96],
    [1.3, -6.9, 0.9],
    [4.1, -6.6, 0.94],
    [-7.8, 4.9, 0.78],
    [7.9, 5.1, 0.76],
    [-5.4, 5.7, 0.72],
    [5.6, 5.8, 0.72],
  ];
  const fernVariants = ['fern_bramble', 'fern_bramble_v1'];
  brambleCoords.forEach(([bx0, bz0, s], idx) => {
    const bx = pushOut(bx0);
    const bz = pushOut(bz0);
    if (isNearCreekExit(bx, bz)) return;
    const holder = new THREE.Group();
    holder.position.set(bx, sampleTerrainHeight(bx, bz) - 0.02, bz);
    holder.rotation.y = rng() * Math.PI * 2;
    root.add(holder);

    const fallback = buildFernBrambleClump(shared, rng, s);
    holder.add(fallback);

    foliageHolders.push(holder);
    const variantId = fernVariants[(idx + Math.floor(rng() * fernVariants.length)) % fernVariants.length];
    foliagePromises.push(
      attachGlbAsset(variantId, holder, shared, {
        fallbackGroup: fallback,
        scale: s,
        shareMaterials: true,
        skipOutline: true,
        castShadow: false,
        onAttached: ({ root: glbRoot }) => {
          glbRoot.traverse((o) => {
            o.raycast = () => {};
          });
        },
      })
    );
  });

  if (foliagePromises.length > 0) {
    Promise.allSettled(foliagePromises).then(() => {
      if (!root.parent) return;
      batchStaticMeshesToInstanced(root, foliageHolders);
    });
  }

  // 6. Delicate foreground meadow tufts, ferns, twigs & mossy pebbles softly resting in south grass
  const foregroundGroup = new THREE.Group();
  foregroundGroup.name = 'foreground_scatter';
  const twigMat = getSharedTileMat(shared, { color: '#7D664D', unlitTint: '#C4B094', inkBias: 0.08 });
  const mossyRimMat = getSharedTileMat(shared, { color: '#8F9676', unlitTint: '#D2C5AC', inkBias: 0.06 });
  for (let i = 0; i < 18; i++) {
    const sx = -(6.2 + boardPad) + rng() * (12.4 + boardPad * 2);
    const sz = 5.4 + boardPad + rng() * 2.3;
    const sy = sampleTerrainHeight(sx, sz);
    const roll = rng();
    if (roll < 0.36) {
      const tuft = buildGrassClump(shared, rng);
      tuft.scale.setScalar(0.9 + rng() * 0.45);
      tuft.position.set(sx, sy - 0.01, sz);
      foregroundGroup.add(tuft);
    } else if (roll < 0.62) {
      const fern = buildSprigTuft(shared, '#DCE5C2', 0.36 + rng() * 0.14, rng, false, 2, 'fern', 0.88);
      fern.position.set(sx, sy - 0.02, sz);
      foregroundGroup.add(fern);
    } else if (roll < 0.82) {
      const twig = new THREE.Mesh(
        wobbleGeo(new THREE.CylinderGeometry(0.011, 0.02, 0.34 + rng() * 0.22, 5), 0.01, 14, i),
        twigMat
      );
      twig.rotation.z = Math.PI * 0.48;
      twig.rotation.y = rng() * Math.PI;
      twig.position.set(sx, sy + 0.008, sz);
      twig.raycast = () => {};
      foregroundGroup.add(twig);
    } else {
      const stone = new THREE.Mesh(
        wobbleGeo(new THREE.IcosahedronGeometry(0.085 + rng() * 0.05, 1), 0.016, 16, i * 2),
        mossyRimMat
      );
      stone.scale.set(1.32, 0.4, 0.92);
      stone.position.set(sx, sy + 0.005, sz);
      stone.rotation.y = rng() * Math.PI;
      stone.raycast = () => {};
      foregroundGroup.add(stone);
    }
  }
  foregroundGroup.userData.noShadowCaster = true;
  root.add(mergeGroupMeshesByMaterial(foregroundGroup));

  return root;
}

// ---------------------------------------------------------------------------
// Tile prop & landmark builders (whimsical, organic, wobbled!)
// ---------------------------------------------------------------------------

function addFireLinkPost(fire: THREE.Group, shared: PainterlyUniforms): void {
  const anchor = FIRE_LINK_ANCHOR;
  // Warm weathered honey-oak link post that tucks beside the Fire without cutting its silhouette
  const woodMat = getSharedTileMat(shared, {
    color: '#C2A382',
    inkBias: 0.02,
    roughness: 0.90,
  });
  const postHeight = anchor.y + 0.02;
  const post = setMatColorMesh(
    wobbleGeo(new THREE.CylinderGeometry(0.022, 0.032, postHeight, 7), 0.003, 13, 4),
    woodMat,
    0.0045
  );
  post.position.set(anchor.x, postHeight / 2, anchor.z);
  fire.add(post);

  const brassMat = getSharedTileMat(shared, { color: '#C99A4E', roughness: 0.42, metalness: 0.45 });
  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.03, 0.008, 6, 10), brassMat);
  collar.rotation.x = Math.PI * 0.5;
  collar.position.set(anchor.x, anchor.y, anchor.z);
  fire.add(collar);

  const cap = setMatColorMesh(new THREE.SphereGeometry(0.032, 8, 6), brassMat, 0.003);
  cap.scale.set(1.0, 0.72, 1.0);
  cap.position.set(anchor.x, postHeight + 0.006, anchor.z);
  fire.add(cap);
}

function buildFireProp(shared: PainterlyUniforms, animRefs: BuiltTileAnimRefs): THREE.Group {
  const g = new THREE.Group();
  // Harmonized faded clay-terracotta, warm limestone & weathered driftwood gouache
  const brickMat = getSharedTileMat(shared, {
    color: '#C9987B',
    map: getBrickTexture(),
    uvScale: [1.6, 1.2],
    inkBias: 0.05,
    normalScale: 0.20,
    roughness: 0.92,
  });
  const warmBrickMat = getSharedTileMat(shared, {
    color: '#855846',
    map: getBrickTexture(),
    uvScale: [1.4, 1.1],
    inkBias: 0.05,
    normalScale: 0.20,
    roughness: 0.92,
  });
  const stoneMat = getSharedTileMat(shared, {
    color: '#D2C5AE',
    map: getCobbleTexture(),
    uvScale: [1.2, 1.2],
    inkBias: 0.04,
    normalScale: 0.18,
    roughness: 0.92,
  });
  const darkSootMat = getSharedTileMat(shared, { color: '#463832', alwaysLit: true });
  const woodMat = getSharedTileMat(shared, {
    color: '#B59876',
    map: getWoodTexture(),
    inkBias: 0.04,
    normalScale: 0.18,
    roughness: 0.92,
  });
  const barkMat = getSharedTileMat(shared, {
    color: '#967B62',
    map: getBarkTexture(),
    inkBias: 0.05,
    normalScale: 0.22,
    roughness: 0.94,
  });
  const cutWoodMat = getSharedTileMat(shared, { color: '#E4D2AF', roughness: 0.92 });
  const ironMat = getSharedTileMat(shared, { color: '#635952', roughness: 0.62, metalness: 0.35 });

  // Slightly wobbled cobblestone fire patio disc anchored cleanly into meadow
  const patio = setMatColorMesh(
    wobbleGeo(new THREE.CylinderGeometry(0.47, 0.51, 0.09, 16), 0.014, 7.5, 1.2),
    stoneMat,
    0.0085
  );
  patio.position.y = 0.002;
  g.add(patio);

  // Softly wobbled faded-clay plinth base
  const plinth = setMatColorMesh(
    wobbleGeo(makeRoundedSlab(0.56, 0.145, 0.48, 0.05, 2), 0.01, 9.0, 2.1),
    warmBrickMat,
    0.009
  );
  plinth.position.set(0, 0.10, -0.04);
  g.add(plinth);

  // Whimsical hand-molded stone/clay dome oven (delicate sepia silhouette ink)
  const domeGeo = wobbleGeo(
    new THREE.SphereGeometry(0.26, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.64),
    0.014,
    8.5,
    3.3
  );
  const dome = setMatColorMesh(domeGeo, brickMat, 0.011);
  dome.scale.set(1.06, 1.24, 0.92);
  dome.position.set(0, 0.15, -0.1);
  g.add(dome);

  // Charming arched brick collar protruding on +Z face framing the glowing firebox
  const arch = setMatColorMesh(
    wobbleGeo(new THREE.TorusGeometry(0.118, 0.04, 8, 16, Math.PI), 0.006, 14, 4.1),
    warmBrickMat,
    0.008
  );
  arch.position.set(0, 0.22, 0.185);
  g.add(arch);

  const leftJamb = setMatColorMesh(
    wobbleGeo(makeRoundedSlab(0.074, 0.145, 0.105, 0.022), 0.005, 16, 4.8),
    warmBrickMat,
    0.0065
  );
  leftJamb.position.set(-0.116, 0.18, 0.175);
  g.add(leftJamb);
  const rightJamb = leftJamb.clone();
  rightJamb.position.x = 0.116;
  rightJamb.rotation.z = -0.04;
  g.add(rightJamb);

  // Dark arched firebox interior recess
  const cavity = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.12, 12), darkSootMat);
  cavity.rotation.x = Math.PI * 0.5;
  cavity.position.set(0, 0.21, 0.14);
  g.add(cavity);

  // Glowing ember bed + flickering flame tongues
  const emberMat = getSharedTileMat(shared, {
    color: '#FF7D2E',
    emissive: '#FF6A1A',
    emissiveStrength: 0.72,
    alwaysLit: true,
  });
  const emberBed = new THREE.Mesh(new THREE.SphereGeometry(0.092, 8, 6), emberMat);
  emberBed.scale.set(1.15, 0.36, 0.88);
  emberBed.position.set(0, 0.16, 0.195);
  g.add(emberBed);

  const flameGroup = new THREE.Group();
  flameGroup.position.set(0, 0.175, 0.215);
  const outerFlameMat = getSharedTileMat(shared, {
    color: '#FFA53B',
    emissive: '#FF8C24',
    emissiveStrength: 0.85,
    alwaysLit: true,
  });
  const innerFlameMat = getSharedTileMat(shared, {
    color: '#FFF3C4',
    emissive: '#FFE48C',
    emissiveStrength: 0.95,
    alwaysLit: true,
  });
  const f1 = new THREE.Mesh(new THREE.ConeGeometry(0.058, 0.155, 7), outerFlameMat);
  f1.position.set(0, 0.068, 0);
  flameGroup.add(f1);
  const f2 = new THREE.Mesh(new THREE.ConeGeometry(0.036, 0.112, 6), outerFlameMat);
  f2.position.set(-0.04, 0.046, 0.01);
  f2.rotation.z = 0.18;
  flameGroup.add(f2);
  const f3 = new THREE.Mesh(new THREE.ConeGeometry(0.034, 0.102, 6), outerFlameMat);
  f3.position.set(0.04, 0.046, 0.01);
  f3.rotation.z = -0.18;
  flameGroup.add(f3);
  const fCore = new THREE.Mesh(new THREE.ConeGeometry(0.032, 0.095, 6), innerFlameMat);
  fCore.position.set(0, 0.042, 0.016);
  flameGroup.add(fCore);
  g.add(flameGroup);
  animRefs.flameGroup = flameGroup;
  animRefs.fireFlameScale = new THREE.Vector3(1.22, 1.44, 1.22);

  // Gently crooked brick chimney + flared iron flue cap
  const chimney = setMatColorMesh(
    wobbleGeo(makeRoundedSlab(0.16, 0.37, 0.16, 0.032), 0.008, 11, 5.5),
    brickMat,
    0.0095
  );
  chimney.position.set(0.0, 0.55, -0.15);
  chimney.rotation.z = 0.03;
  g.add(chimney);

  const chimCap = setMatColorMesh(
    wobbleGeo(makeRoundedSlab(0.215, 0.05, 0.215, 0.02), 0.006, 12, 6.2),
    stoneMat,
    0.008
  );
  chimCap.position.set(0.005, 0.74, -0.15);
  g.add(chimCap);

  // Flared iron flue rising playfully from the brick chimney
  const fluePts = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.056, 0.0),
    new THREE.Vector2(0.048, 0.08),
    new THREE.Vector2(0.072, 0.145),
    new THREE.Vector2(0.058, 0.155),
    new THREE.Vector2(0.0, 0.155),
  ];
  const flue = setMatColorMesh(wobbleGeo(new THREE.LatheGeometry(fluePts, 10), 0.004, 18, 7.1), ironMat, 0.012);
  flue.position.set(0.006, 0.76, -0.15);
  g.add(flue);
  const sootHat = setMatColorMesh(new THREE.ConeGeometry(0.088, 0.045, 9), ironMat, 0.009);
  sootHat.position.set(0.006, 0.945, -0.15);
  g.add(sootHat);
  animRefs.smokeAnchor = new THREE.Vector3(0.01, 0.95, -0.15);

  // Warm additive glow halos
  const fireHalo = makeGlowHaloSprite(0.98, 0.20, '#FFAB61');
  fireHalo.position.set(0, 0.24, 0.24);
  g.add(fireHalo);
  const chimneyHalo = makeGlowHaloSprite(0.66, 0.15, '#FF9E3D');
  chimneyHalo.position.set(0.01, 0.92, -0.15);
  g.add(chimneyHalo);
  animRefs.fireGlowHalo = fireHalo;
  animRefs.glowHalos = [fireHalo, chimneyHalo];

  // Cozy stacked firewood log pile on left side
  const logGeo = wobbleGeo(new THREE.CylinderGeometry(0.034, 0.036, 0.185, 7), 0.004, 18, 8.2);
  logGeo.rotateZ(Math.PI * 0.5);
  const logCoords: Array<[number, number, number]> = [
    [-0.31, 0.075, 0.04],
    [-0.31, 0.075, 0.115],
    [-0.31, 0.075, 0.19],
    [-0.31, 0.132, 0.078],
    [-0.31, 0.132, 0.152],
    [-0.31, 0.188, 0.115],
  ];
  for (const [lx, ly, lz] of logCoords) {
    const log = setMatColorMesh(logGeo, barkMat, 0.009);
    log.position.set(lx, ly, lz);
    g.add(log);
    const endCap = new THREE.Mesh(new THREE.CircleGeometry(0.03, 7), cutWoodMat);
    endCap.rotation.y = Math.PI * 0.5;
    endCap.position.set(lx + 0.094, ly, lz);
    g.add(endCap);
  }

  // Cozy wooden barrel + wobbled crate on right side
  const barrel = buildBarrel(shared, 0.92);
  barrel.position.set(0.32, 0.042, 0.05);
  g.add(barrel);

  const crate = setMatColorMesh(
    wobbleGeo(makeRoundedSlab(0.145, 0.125, 0.145, 0.018), 0.006, 15, 9.1),
    woodMat,
    0.012
  );
  crate.position.set(0.28, 0.1, 0.22);
  crate.rotation.y = 0.26;
  g.add(crate);

  // Two slightly bowed corner wooden lantern poles framing the fire patio
  const lanternGlowMat = createPainterlyMaterial(shared, {
    color: PALETTE.creamLight,
    emissive: PALETTE.amberGlow,
    emissiveStrength: 0.95,
    alwaysLit: true,
  });
  for (const side of [-1, 1]) {
    const pole = setMatColorMesh(
      wobbleGeo(new THREE.CylinderGeometry(0.02, 0.026, 0.37, 7), 0.005, 13, 10 + side),
      woodMat,
      0.01
    );
    pole.position.set(side * 0.34, 0.22, 0.3);
    pole.rotation.z = side * -0.04;
    g.add(pole);

    const arm = new THREE.Mesh(makeRoundedSlab(0.105, 0.022, 0.024, 0.006), ironMat);
    arm.position.set(side * 0.3, 0.39, 0.3);
    g.add(arm);

    const bulb = setMatColorMesh(new THREE.OctahedronGeometry(0.044, 1), lanternGlowMat, 0.01);
    bulb.position.set(side * 0.265, 0.345, 0.3);
    g.add(bulb);

    const cap = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.038, 6), ironMat);
    cap.position.set(side * 0.265, 0.382, 0.3);
    g.add(cap);
  }
  animRefs.lanternGlowMat = lanternGlowMat;

  return g;
}

/** Organic cobble path: soft feathered ochre wash decal + 10-12 irregular wobbled stepping stones! */
let pathAtlasTex: THREE.CanvasTexture | null = null;

/** Top row pair: eight stones. Below: three grass tufts and a scatter of crumbs. 4 x 3 cells. */
function getPathAtlasTexture(): THREE.CanvasTexture {
  if (pathAtlasTex) return pathAtlasTex;
  const cell = 128;
  const canvas = document.createElement('canvas');
  canvas.width = cell * 4;
  canvas.height = cell * 3;
  const ctx = canvas.getContext('2d')!;
  const rng = makeRng(0.5512);
  const stones = ['#C9B99C', '#AFA692', '#BBA583', '#9E9B8B', '#D2C3A4', '#A89A80', '#B5AE9B', '#C2AC87'];
  stones.forEach((fill, i) => drawStone(ctx, rng, (i % 4 + 0.5) * cell, (Math.floor(i / 4) + 0.5) * cell, cell * 0.42, fill));
  for (let i = 0; i < 4; i++) {
    const x = (i + 0.5) * cell;
    if (i < 3) drawGrassTuft(ctx, rng, x, cell * 2.9, cell * 0.66, 0.9);
    else {
      for (let k = 0; k < 5; k++) {
        drawStone(ctx, rng, x + (rng() - 0.5) * cell * 0.6, cell * (2.5 + (rng() - 0.5) * 0.6), cell * (0.05 + rng() * 0.05), stones[k]);
      }
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.NoColorSpace;
  tex.anisotropy = 4;
  tex.premultiplyAlpha = true;
  tex.userData.sharedTexture = true;
  pathAtlasTex = tex;
  return tex;
}

const PATH_VERTEX_SHADER = /* glsl */ `
attribute vec3 aCell;   // xy = place in the tile, z = 1 for a painted stone or tuft
attribute vec4 aLinks;  // +x, -x, +z, -z neighbours the track runs on to
uniform mat4 uShadowMatrix;
varying vec2 vUv;
varying vec3 vCell;
varying vec4 vLinks;
varying vec3 vWorldPos;
varying vec4 vShadowCoord;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vUv = uv;
  vCell = aCell;
  vLinks = aLinks;
  vWorldPos = wp.xyz;
  vShadowCoord = uShadowMatrix * wp;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const PATH_FRAGMENT_SHADER = /* glsl */ `
uniform sampler2D uMap;
uniform sampler2D uParchmentGrain;
uniform sampler2D uLightMap;
uniform float uLightMapWorldHalf;
uniform sampler2D uShadowMap;
uniform float uHasShadowMap;
uniform vec2 uShadowTexelSize;
uniform float uNightFactor;
uniform float uNightSweep;
uniform vec3 uParchment;
uniform vec3 uTwilight;
varying vec2 vUv;
varying vec3 vCell;
varying vec4 vLinks;
varying vec3 vWorldPos;
varying vec4 vShadowCoord;

float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + 1.0), f.x), f.y);
}
float smin(float a, float b) { float h = max(0.16 - abs(a - b), 0.0) / 0.16; return min(a, b) - h * h * 0.04; }
float arm(vec2 p, vec2 dir) { return length(p - dir * clamp(dot(p, dir), 0.0, 0.7)); }
float lit(vec2 o) {
  vec3 sc = vShadowCoord.xyz / vShadowCoord.w;
  return sc.z - 0.0012 > texture2D(uShadowMap, sc.xy + o * uShadowTexelSize * 1.8).r ? 0.0 : 0.25;
}

void main() {
  vec2 w = vWorldPos.xz;
  vec4 paper = texture2D(uParchmentGrain, w * 0.24 + vWorldPos.y * 0.16);
  vec4 lm = texture2D(uLightMap, clamp(w / (uLightMapWorldHalf * 2.0) + 0.5, 0.0, 1.0));
  float paint = smoothstep(0.04, 0.62, lm.r + (paper.a - 0.5) * 0.24 * step(0.02, lm.r));
  float night = uNightFactor;
  if (uNightSweep > 0.001) {
    float edge = mix(12.5, -1.5, clamp(uNightSweep, 0.0, 1.0));
    night = max(night, smoothstep(edge - 1.8, edge + 1.8, length(w)));
  }

  vec3 pigment;
  vec3 sketch;
  float alpha;
  if (vCell.z > 0.5) {
    vec4 t = texture2D(uMap, vUv);
    alpha = t.a;
    pigment = t.rgb / max(t.a, 0.01);
    float v = dot(pigment, vec3(0.299, 0.587, 0.114));
    // On the bare map a stone is paper, a grey wash and its pen line
    sketch = mix(vec3(0.36, 0.30, 0.26), uParchment * 0.97, smoothstep(0.22, 0.62, v));
  } else {
    vec2 p = vCell.xy;
    float d = length(p);
    if (vLinks.x > 0.5) d = smin(d, arm(p, vec2(1.0, 0.0)));
    if (vLinks.y > 0.5) d = smin(d, arm(p, vec2(-1.0, 0.0)));
    if (vLinks.z > 0.5) d = smin(d, arm(p, vec2(0.0, 1.0)));
    if (vLinks.w > 0.5) d = smin(d, arm(p, vec2(0.0, -1.0)));
    float ragged = (noise(w * 3.1) - 0.5) * 0.13 + (noise(w * 9.0 + 4.0) - 0.5) * 0.06;
    float side = 0.375 + ragged - d;               // tiles inside the bank
    alpha = smoothstep(-0.012, 0.022, side) * 0.94;
    if (alpha < 0.01) discard;
    vec4 toFire = step(1.5, vLinks) * vec4(p.x, -p.x, p.y, -p.y);
    alpha *= 1.0 - smoothstep(0.12, 0.50, max(max(toFire.x, toFire.y), max(toFire.z, toFire.w)) + ragged);
    float trodden = smoothstep(0.04, 0.26, side);
    float blot = noise(w * 1.7 + 9.0) * 0.6 + paper.b * 0.4;
    // Damp umber at the bank, dry sandy earth where feet have worn it
    pigment = mix(vec3(0.60, 0.47, 0.31), vec3(0.83, 0.71, 0.51), trodden);
    pigment *= 0.90 + 0.20 * blot;
    // A second wash with its own drying edge
    float pool = noise(w * 2.3 + 21.0) - 0.56;
    pigment *= 1.0 - 0.10 * smoothstep(0.0, 0.03, pool) - 0.10 * smoothstep(0.03, 0.0, abs(pool - 0.015));
    // Broken pen line along the bank, and short scuffs in the dirt
    float pen = smoothstep(0.020, 0.008, abs(side - 0.022)) * smoothstep(0.30, 0.46, noise(w * 5.5 + 2.0));
    float scuff = smoothstep(0.80, 0.90, noise(vec2((w.x - w.y) * 5.0, (w.x + w.y) * 26.0))) * trodden * 0.34;
    float ink = max(pen * 0.78, scuff);
    pigment = mix(pigment, vec3(0.30, 0.22, 0.15), ink);
    sketch = mix(uParchment * vec3(0.95, 0.94, 0.92), vec3(0.42, 0.35, 0.30), ink * 0.85);
    alpha = mix(max(alpha * 0.55, pen * 0.8), alpha, paint);
  }
  if (alpha < 0.02) discard;

  float amber = min(lm.g * 1.15, 1.15);
  float flame = smoothstep(0.30, 1.05, amber);
  pigment *= 1.0 + (paper.r - 0.84) * 0.5;
  vec3 day = mix(sketch, pigment * 1.04, paint);
  float v = dot(sketch, vec3(0.299, 0.587, 0.114));
  vec3 dark = uTwilight * (0.72 + 1.02 * v);
  vec3 warm = pigment * mix(vec3(0.98, 0.95, 0.93), vec3(1.10, 1.02, 0.90), flame) + vec3(1.0, 0.83, 0.56) * (0.03 * amber + 0.07 * flame);
  vec3 col = mix(day, mix(dark, warm, paint), night);
  col = pow(max(col, vec3(0.0)), vec3(2.2));
  if (uHasShadowMap > 0.5) {
    float sun = lit(vec2(-0.7, -0.6)) + lit(vec2(0.7, -0.6)) + lit(vec2(-0.6, 0.7)) + lit(vec2(0.6, 0.7));
    vec3 shade = mix(vec3(0.50, 0.54, 0.66), vec3(0.32, 0.30, 0.42), night);
    col *= mix(mix(vec3(1.0), shade, mix(0.52, 0.34, night) * mix(0.26, 1.0, paint)), vec3(1.0), sun);
  }
  gl_FragColor = vec4(col, alpha);
}
`;

function getPathMat(shared: PainterlyUniforms): THREE.ShaderMaterial {
  ensureSharedCacheScope(shared);
  const cached = washMatCache.get('path');
  if (cached) return cached;
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uMap: { value: getPathAtlasTexture() },
      uParchmentGrain: shared.uParchmentGrain,
      uLightMap: shared.uLightMap,
      uLightMapWorldHalf: shared.uLightMapWorldHalf,
      uShadowMap: shared.uShadowMap,
      uShadowMatrix: shared.uShadowMatrix,
      uShadowTexelSize: shared.uShadowTexelSize,
      uHasShadowMap: shared.uHasShadowMap,
      uNightFactor: shared.uNightFactor,
      uNightSweep: shared.uNightSweep,
      uParchment: shared.uParchment,
      uTwilight: shared.uTwilight,
    },
    vertexShader: PATH_VERTEX_SHADER,
    fragmentShader: PATH_FRAGMENT_SHADER,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -4,
  });
  mat.userData.sharedMaterial = true;
  mat.userData.sharedTexture = true;
  washMatCache.set('path', mat);
  return mat;
}

const PATH_SIDES = [[1, 0], [-1, 0], [0, 1], [0, -1]] as const;

/** Per side in PATH_SIDES order: 0 = grass bank, 1 = the track runs on, 2 = it fades into the Fire's clearing. */
function getPathLinks(tile: TileNode, grid: TileNode[][] | null): number[] {
  const { x, y } = tile.gridPos;
  const near = PATH_SIDES.map(([dx, dy]) => grid?.[y + dy]?.[x + dx]?.tileId);
  const links = near.map((id) => (id === 'path' || id === 'bridge' ? 1 : id === 'fire' ? 2 : 0));
  // A lone end at the edge of the board is where the road comes in from the wood
  const outward = PATH_SIDES.findIndex(([dx, dy]) => !isInBounds(x + dx, y + dy));
  if (outward >= 0 && links.filter(Boolean).length < 2) links[outward] = 1;
  return links;
}

/** Worn earth with inset stones and grass creeping over the bank: one flat mesh per tile. */
function buildPathGeometry(links: number[], seed: number, center: { x: number; z: number }, topY: number): THREE.BufferGeometry {
  const rng = makeRng(seed);
  const pos: number[] = [];
  const uv: number[] = [];
  const cell: number[] = [];
  const quad = (x: number, z: number, w: number, h: number, turn: number, atlas: number, split = 1) => {
    const c = Math.cos(turn);
    const s = Math.sin(turn);
    for (let n = 0; n < split * split * 6; n++) {
      const [cu, cv] = [[0, 0], [1, 1], [1, 0], [0, 0], [0, 1], [1, 1]][n % 6];
      const at = Math.floor(n / 6);
      const u = (at % split + cu) / split;
      const v = (Math.floor(at / split) + cv) / split;
      const lx = (u - 0.5) * w;
      const lz = (v - 0.5) * h;
      const px = x + lx * c - lz * s;
      const pz = z + lx * s + lz * c;
      pos.push(px, groundHeightAt(center.x + px, center.z + pz) - topY + 0.014, pz);
      cell.push(px, pz, atlas < 0 ? 0 : 1);
      uv.push((atlas % 4 + 0.01 + u * 0.98) / 4, 1 - (Math.floor(atlas / 4) + 0.01 + v * 0.98) / 3);
    }
  };
  quad(0, 0, TILE_SIZE * 1.05, TILE_SIZE * 1.05, 0, -1, 9);

  const open = PATH_SIDES.filter((_, i) => links[i]);
  const placed: Array<[number, number, number]> = [];
  for (let tries = 0; tries < 60 && placed.length < 7; tries++) {
    const r = placed.length < 3 ? 0.10 + rng() * 0.035 : 0.055 + rng() * 0.035;
    const arm = open.length && rng() < 0.75 ? open[Math.floor(rng() * open.length)] : [0, 0];
    const along = rng() * (0.48 - r);
    const across = (rng() - 0.5) * 0.44;
    const x = arm[0] * along + (arm[0] ? 0 : across);
    const z = arm[1] * along + (arm[1] ? 0 : arm[0] ? across : (rng() - 0.5) * 0.44);
    if (placed.some(([px, pz, pr]) => Math.hypot(px - x, pz - z) < (pr + r) * 1.06)) continue;
    placed.push([x, z, r]);
    quad(x, z, r * 2.3, r * 2.3, -Math.PI / 4 + (rng() - 0.5) * 0.7, Math.floor(rng() * 8));
  }
  quad((rng() - 0.5) * 0.3, (rng() - 0.5) * 0.3, 0.26, 0.26, -Math.PI / 4, 11);

  const tufts: Array<[number, number]> = [];
  PATH_SIDES.forEach(([dx, dz], i) => {
    if (links[i]) return;
    for (const t of [-0.26, 0.04, 0.3]) {
      if (rng() < 0.3) continue;
      const off = t + (rng() - 0.5) * 0.14;
      const out = 0.35 + rng() * 0.05;
      tufts.push([dx * out + (dx ? 0 : off), dz * out + (dz ? 0 : off)]);
    }
  });
  tufts.sort((a, b) => a[0] + a[1] - b[0] - b[1]);
  for (const [x, z] of tufts) {
    const h = 0.17 + rng() * 0.07;
    quad(x - h * 0.2, z - h * 0.2, h, h * 1.3, -Math.PI / 4, 8 + Math.floor(rng() * 3));
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setAttribute('aCell', new THREE.Float32BufferAttribute(cell, 3));
  geo.setAttribute('aLinks', new THREE.Float32BufferAttribute(Array.from({ length: pos.length / 3 }, () => links).flat(), 4));
  return geo;
}

function buildPathProp(
  shared: PainterlyUniforms, tile: TileNode, grid: TileNode[][] | null, animRefs: BuiltTileAnimRefs,
): THREE.Mesh {
  const seed = tile.variant + tile.gridPos.x * 0.17 + tile.gridPos.y * 0.31;
  const topY = Math.max(0.08, tile.elevation || 0.12);
  const center = gridToWorld(tile.gridPos.x, tile.gridPos.y);
  let links = getPathLinks(tile, grid);
  const mesh = new THREE.Mesh(buildPathGeometry(links, seed, center, topY), getPathMat(shared));
  mesh.name = 'path_track';
  mesh.renderOrder = 2;
  mesh.raycast = () => {};
  mesh.userData.sharedTexture = true;
  // Neighbouring tiles come and go during a run, so the track follows them
  animRefs.syncPath = () => {
    const next = getPathLinks(tile, grid);
    if (next.every((side, i) => side === links[i])) return;
    links = next;
    mesh.geometry.dispose();
    mesh.geometry = buildPathGeometry(links, seed, center, topY);
  };
  return mesh;
}

function buildBridgeProp(shared: PainterlyUniforms): THREE.Group {
  const g = new THREE.Group();
  // Harmonized weathered driftwood & honey-birch watercolor palette (sits naturally
  // beside the sage meadow, straw thatch, and dusty teal creek!)
  const woodMat = getSharedTileMat(shared, {
    color: '#C4AE90',
    map: getWoodTexture(),
    uvScale: [1.1, 0.85],
    inkBias: 0.015,
    normalScale: 0.12,
    roughness: 0.90,
  });
  const plankAltMat = getSharedTileMat(shared, {
    color: '#BBA487',
    map: getWoodTexture(),
    uvScale: [0.9, 0.95],
    inkBias: 0.015,
    normalScale: 0.12,
    roughness: 0.92,
  });
  const darkWoodMat = getSharedTileMat(shared, {
    color: '#A18C72',
    map: getWoodTexture(),
    uvScale: [0.85, 0.85],
    inkBias: 0.02,
    normalScale: 0.13,
    roughness: 0.90,
  });
  const ironMat = getSharedTileMat(shared, {
    color: '#91877A',
    roughness: 0.62,
    metalness: 0.35,
  });

  const foamRingMat = getSharedTileMat(shared, {
    color: '#F6F2E8',
    alpha: 0.44,
    doubleSided: true,
    inkBias: 0.0,
  });
  for (const px of [-0.36, 0.36]) {
    for (const pz of [-0.32, 0.32]) {
      const pile = setMatColorMesh(
        wobbleGeo(new THREE.CylinderGeometry(0.044, 0.052, 0.4, 7), 0.008, 12, px * 5 + pz * 3),
        darkWoodMat,
        0.008
      );
      pile.position.set(px, 0.07, pz);
      g.add(pile);

      const foam = new THREE.Mesh(
        wobbleGeo(new THREE.RingGeometry(0.052, 0.115, 12), 0.007, 16, px + pz),
        foamRingMat
      );
      foam.rotation.x = -Math.PI * 0.5;
      foam.position.set(px, 0.014, pz);
      foam.raycast = () => {};
      g.add(foam);
    }
  }

  // Slightly arched hand-painted plank footbridge — zero harsh internal box-crease
  // wires; alternate subtle driftwood washes so planks read as brush strokes!
  const plankCount = 9;
  for (let i = 0; i < plankCount; i++) {
    const t = i / (plankCount - 1);
    const px = (t * 2 - 1) * BRIDGE_HALF_LENGTH;
    const slope = Math.cos(t * Math.PI) * Math.PI * 0.14;
    const plank = setMatColorMesh(
      wobbleGeo(makeRoundedSlab(0.118, 0.048, 0.69 + (i % 2) * 0.02, 0.015), 0.007, 13, i * 1.4),
      i % 2 === 0 ? woodMat : plankAltMat,
      0.0045
    );
    plank.position.set(px, bridgeDeckHeight(px) - 0.025, 0);
    plank.rotation.z = slope * 0.66;
    g.add(plank);
  }

  // Gently bowed hand-railings & arched timber stringers with soft silhouette ink
  for (const side of [-1, 1]) {
    const zRail = side * 0.32;
    const bowOut = side * 0.028;
    const railCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.52, 0.32, zRail),
      new THREE.Vector3(-0.24, 0.435, zRail + bowOut * 0.7),
      new THREE.Vector3(0.0, 0.47, zRail + bowOut),
      new THREE.Vector3(0.24, 0.435, zRail + bowOut * 0.7),
      new THREE.Vector3(0.52, 0.32, zRail),
    ]);
    const handrail = setMatColorMesh(
      wobbleGeo(new THREE.TubeGeometry(railCurve, 14, 0.026, 6, false), 0.004, 15, side + 2),
      darkWoodMat,
      0.0085
    );
    g.add(handrail);

    const beamCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.52, 0.085, zRail),
      new THREE.Vector3(0.0, 0.245, zRail + bowOut * 0.45),
      new THREE.Vector3(0.52, 0.085, zRail),
    ]);
    const beam = setMatColorMesh(
      wobbleGeo(new THREE.TubeGeometry(beamCurve, 12, 0.032, 6, false), 0.004, 15, side + 4),
      darkWoodMat,
      0.008
    );
    g.add(beam);

    for (const px of [-0.5, -0.25, 0.0, 0.25, 0.5]) {
      const nt = (px + 0.52) / 1.04;
      const baseY = 0.085 + Math.sin(nt * Math.PI) * 0.155;
      const postH = px === -0.5 || px === 0.5 ? 0.27 : 0.235;
      const zOff = zRail + bowOut * Math.sin(nt * Math.PI);
      const post = setMatColorMesh(
        wobbleGeo(makeRoundedSlab(0.052, postH, 0.052, 0.015), 0.004, 16, px * 7 + side),
        woodMat,
        Math.abs(px) > 0.45 ? 0.0085 : 0.0055
      );
      post.position.set(px, baseY + postH * 0.5, zOff);
      post.rotation.z = px * 0.06;
      g.add(post);

      if (Math.abs(px) > 0.45) {
        const cap = new THREE.Mesh(new THREE.SphereGeometry(0.034, 7, 5), ironMat);
        cap.position.set(px, baseY + postH + 0.016, zOff);
        g.add(cap);
      }
    }
  }

  // Keep the span reaching both banks while making the footbridge lighter and lower.
  g.scale.set(1, 0.78, 0.74);
  return g;
}

function buildLanternProp(
  shared: PainterlyUniforms,
  animRefs: BuiltTileAnimRefs
): THREE.Group {
  const g = new THREE.Group();
  const stoneMat = getSharedTileMat(shared, {
    color: '#CFC3AF',
    map: getCobbleTexture(),
    uvScale: [1.0, 1.0],
    inkBias: 0.04,
    normalScale: 0.18,
    roughness: 0.92,
  });
  const ironMat = getSharedTileMat(shared, {
    color: '#5E544E',
    inkBias: 0.06,
    roughness: 0.62,
    metalness: 0.35,
  });
  const woodMat = getSharedTileMat(shared, {
    color: '#967C62',
    map: getWoodTexture(),
    inkBias: 0.04,
    normalScale: 0.20,
    roughness: 0.92,
  });

  // Slightly wobbled stone plinth anchored into meadow
  const plinth = setMatColorMesh(
    wobbleGeo(new THREE.CylinderGeometry(0.185, 0.23, 0.15, 9), 0.011, 10, 1.7),
    stoneMat,
    0.009
  );
  plinth.position.y = 0.035;
  g.add(plinth);

  // Subtle moss tuft hugging plinth edge
  const mossMat = getSharedTileMat(shared, { color: '#76964B', isFoliage: true });
  const moss = new THREE.Mesh(wobbleGeo(new THREE.SphereGeometry(0.06, 7, 5), 0.008, 16, 2.5), mossMat);
  moss.scale.set(1.3, 0.55, 0.95);
  moss.position.set(-0.14, 0.095, 0.08);
  g.add(moss);

  // Slightly curved hand-adzed timber lamppost
  const postCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0.08, 0),
    new THREE.Vector3(-0.014, 0.32, 0.01),
    new THREE.Vector3(0.008, 0.58, -0.006),
    new THREE.Vector3(0.0, 0.72, 0),
  ]);
  const post = setMatColorMesh(new THREE.TubeGeometry(postCurve, 10, 0.034, 7, false), woodMat, 0.014);
  g.add(post);

  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.046, 0.012, 6, 10), ironMat);
  collar.rotation.x = Math.PI * 0.5;
  collar.position.y = 0.14;
  g.add(collar);

  // --- LIT OVERLAY ---
  const litOverlay = new THREE.Group();
  litOverlay.name = 'lantern_lit_overlay';

  const armCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0.64, 0),
    new THREE.Vector3(0.04, 0.79, 0),
    new THREE.Vector3(0.18, 0.81, 0),
    new THREE.Vector3(0.24, 0.73, 0),
  ]);
  const arm = setMatColorMesh(new THREE.TubeGeometry(armCurve, 10, 0.018, 6, false), ironMat, 0.009);
  litOverlay.add(arm);

  const brace = new THREE.Mesh(new THREE.TorusGeometry(0.052, 0.009, 5, 10), ironMat);
  brace.position.set(0.06, 0.67, 0);
  litOverlay.add(brace);

  const lCap = setMatColorMesh(wobbleGeo(new THREE.ConeGeometry(0.092, 0.068, 7), 0.004, 18, 3.1), ironMat, 0.012);
  lCap.position.set(0.24, 0.68, 0);
  litOverlay.add(lCap);

  const lanternGlowMat = createPainterlyMaterial(shared, {
    color: PALETTE.creamLight,
    emissive: PALETTE.amberGlow,
    emissiveStrength: 1.05,
    alwaysLit: true,
  });
  const bulb = setMatColorMesh(new THREE.CylinderGeometry(0.064, 0.052, 0.115, 6), lanternGlowMat, 0.012);
  bulb.position.set(0.24, 0.6, 0);
  litOverlay.add(bulb);

  const lFoot = new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.036, 0.03, 6), ironMat);
  lFoot.position.set(0.24, 0.53, 0);
  litOverlay.add(lFoot);

  const postHalo = makeGlowHaloSprite(0.88, 0.22, '#FFB14F');
  postHalo.position.set(0.24, 0.6, 0);
  litOverlay.add(postHalo);
  animRefs.glowHalos = [postHalo];

  const haloGeo = new THREE.RingGeometry(0.24, 0.34, 22);
  haloGeo.rotateX(-Math.PI * 0.5);
  const haloMat = getSharedTileMat(shared, {
    color: PALETTE.amberGlow,
    emissive: PALETTE.amberGlow,
    emissiveStrength: 0.35,
    alpha: 0.3,
    alwaysLit: true,
  });
  const halo = new THREE.Mesh(haloGeo, haloMat);
  halo.position.y = 0.012;
  halo.raycast = () => {};
  litOverlay.add(halo);

  g.add(litOverlay);

  // --- PUT_OUT OVERLAY ---
  const putOutOverlay = new THREE.Group();
  putOutOverlay.name = 'lantern_putOut_overlay';
  putOutOverlay.visible = false;

  const bentArm = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0.63, 0),
    new THREE.Vector3(0.06, 0.72, 0.02),
    new THREE.Vector3(0.19, 0.67, 0.04),
    new THREE.Vector3(0.23, 0.59, 0.05),
  ]);
  const sArm = setMatColorMesh(new THREE.TubeGeometry(bentArm, 8, 0.018, 6, false), ironMat, 0.009);
  putOutOverlay.add(sArm);

  const coldGlassMat = getSharedTileMat(shared, { color: '#535867', inkBias: 0.25 });
  const deadBulb = setMatColorMesh(new THREE.CylinderGeometry(0.058, 0.048, 0.11, 6), coldGlassMat, 0.012);
  deadBulb.position.set(0.23, 0.49, 0.05);
  deadBulb.rotation.z = -0.22;
  putOutOverlay.add(deadBulb);

  const deadCap = setMatColorMesh(new THREE.ConeGeometry(0.084, 0.06, 6), ironMat, 0.01);
  deadCap.position.set(0.248, 0.555, 0.05);
  deadCap.rotation.z = -0.32;
  putOutOverlay.add(deadCap);

  const ashMat = getSharedTileMat(shared, { color: '#39373E', alpha: 0.52 });
  const ash = new THREE.Mesh(new THREE.CircleGeometry(0.26, 12), ashMat);
  ash.rotation.x = -Math.PI * 0.5;
  ash.position.y = 0.012;
  putOutOverlay.add(ash);

  g.add(putOutOverlay);

  animRefs.litOverlay = litOverlay;
  animRefs.putOutOverlay = putOutOverlay;
  animRefs.lanternBulb = bulb;
  animRefs.lanternGlowMat = lanternGlowMat;
  return g;
}

function buildAcornTowerProp(
  shared: PainterlyUniforms,
  animRefs: BuiltTileAnimRefs
): THREE.Group {
  const g = new THREE.Group();
  const woodMat = getSharedTileMat(shared, {
    color: '#B59876',
    map: getWoodTexture(),
    uvScale: [1.2, 0.9],
    inkBias: 0.04,
    normalScale: 0.18,
    roughness: 0.92,
  });
  const thatchMat = getSharedTileMat(shared, {
    color: '#DFCA94',
    map: getThatchTexture(),
    uvScale: [1.8, 1.1],
    inkBias: 0.04,
    normalScale: 0.18,
    roughness: 0.94,
  });
  const brassMat = getSharedTileMat(shared, {
    color: '#D9A744',
    emissive: '#9B6F1C',
    emissiveStrength: 0.16,
  });
  const acornMat = getSharedTileMat(shared, { color: '#7D512D' });
  const acornCapMat = getSharedTileMat(shared, { color: '#4B3220' });

  const stiltPts: Array<[number, number]> = [
    [-0.22, -0.22],
    [0.22, -0.22],
    [-0.22, 0.22],
    [0.22, 0.22],
  ];
  for (let i = 0; i < stiltPts.length; i++) {
    const [sx, sz] = stiltPts[i];
    const leg = setMatColorMesh(
      wobbleGeo(new THREE.CylinderGeometry(0.028, 0.036, 0.48, 6), 0.006, 12, i + 1),
      woodMat,
      0.011
    );
    leg.position.set(sx * 0.88, 0.19, sz * 0.88);
    leg.rotation.z = sx > 0 ? 0.14 : -0.14;
    leg.rotation.x = sz > 0 ? -0.14 : 0.14;
    g.add(leg);
  }
  for (const side of [-1, 1]) {
    const brace = new THREE.Mesh(
      wobbleGeo(makeRoundedSlab(0.46, 0.026, 0.026, 0.006), 0.004, 15, side),
      woodMat
    );
    brace.position.set(0, 0.2, side * 0.2);
    brace.rotation.z = side * 0.48;
    g.add(brace);
  }

  const deck = setMatColorMesh(
    wobbleGeo(makeRoundedSlab(0.47, 0.056, 0.47, 0.025), 0.008, 11, 2.3),
    woodMat,
    0.014,
    38
  );
  deck.position.y = 0.42;
  g.add(deck);

  const ringGeo = new THREE.RingGeometry(0.28, 0.36, 22);
  ringGeo.rotateX(-Math.PI * 0.5);
  const ringMat = getSharedTileMat(shared, {
    color: PALETTE.amberGlow,
    emissive: PALETTE.amberGlow,
    emissiveStrength: 0.42,
    alpha: 0.46,
    alwaysLit: true,
  });
  const acornTowerRing = new THREE.Mesh(ringGeo, ringMat);
  acornTowerRing.position.y = 0.014;
  acornTowerRing.raycast = () => {};
  g.add(acornTowerRing);
  animRefs.acornTowerRing = acornTowerRing;

  for (const [sx, sz] of stiltPts) {
    const post = setMatColorMesh(
      wobbleGeo(new THREE.CylinderGeometry(0.022, 0.024, 0.35, 6), 0.004, 14, sx + sz),
      woodMat,
      0.01
    );
    post.position.set(sx * 0.86, 0.6, sz * 0.86);
    g.add(post);
  }
  for (let side = 0; side < 4; side++) {
    const railGroup = new THREE.Group();
    railGroup.rotation.y = side * Math.PI * 0.5;
    const topRail = new THREE.Mesh(
      wobbleGeo(makeRoundedSlab(0.4, 0.026, 0.026, 0.006), 0.004, 14, side),
      woodMat
    );
    topRail.position.set(0, 0.56, 0.195);
    railGroup.add(topRail);
    g.add(railGroup);
  }

  const basket = setMatColorMesh(
    wobbleGeo(new THREE.CylinderGeometry(0.086, 0.068, 0.08, 9), 0.005, 16, 4.1),
    thatchMat,
    0.01
  );
  basket.position.set(-0.08, 0.49, 0.05);
  g.add(basket);
  for (let a = 0; a < 3; a++) {
    const ox = (a - 1) * 0.032;
    const oz = a === 1 ? -0.022 : 0.02;
    const nut = new THREE.Mesh(new THREE.SphereGeometry(0.026, 6, 5), acornMat);
    nut.position.set(-0.08 + ox, 0.535, 0.05 + oz);
    g.add(nut);
    const cap = new THREE.Mesh(
      new THREE.SphereGeometry(0.028, 6, 4, 0, Math.PI * 2, 0, Math.PI * 0.5),
      acornCapMat
    );
    cap.position.set(-0.08 + ox, 0.542, 0.05 + oz);
    g.add(cap);
  }

  // Flared scalloped golden conical thatch roof
  const roofGeo = new THREE.ConeGeometry(0.37, 0.3, 14, 3);
  const rPos = roofGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < rPos.count; i++) {
    const ry = rPos.getY(i);
    const rx = rPos.getX(i);
    const rz = rPos.getZ(i);
    const flare = ry < 0 ? 1.0 + Math.pow(-ry / 0.15, 2) * 0.16 : 1.0;
    const scallop = ry < -0.08 ? Math.sin(Math.atan2(rz, rx) * 7.0) * 0.018 : 0.0;
    rPos.setXYZ(i, rx * flare, ry + scallop, rz * flare);
  }
  wobbleGeo(roofGeo, 0.01, 10, 5.2);
  const roof = setMatColorMesh(roofGeo, thatchMat, 0.02);
  roof.position.y = 0.89;
  g.add(roof);

  const finial = new THREE.Mesh(new THREE.SphereGeometry(0.034, 7, 5), brassMat);
  finial.position.y = 1.05;
  g.add(finial);

  const bellPivot = new THREE.Group();
  bellPivot.position.set(0.02, 0.75, 0.06);
  const bellPts = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.018, -0.01),
    new THREE.Vector2(0.032, -0.06),
    new THREE.Vector2(0.056, -0.095),
    new THREE.Vector2(0.0, -0.095),
  ];
  const bellBody = setMatColorMesh(new THREE.LatheGeometry(bellPts, 10), brassMat, 0.01);
  bellPivot.add(bellBody);
  const clapper = new THREE.Mesh(new THREE.SphereGeometry(0.014, 6, 5), acornCapMat);
  clapper.position.y = -0.1;
  bellPivot.add(clapper);
  g.add(bellPivot);
  animRefs.bell = bellPivot;

  const lanternGlowMat = createPainterlyMaterial(shared, {
    color: PALETTE.creamLight,
    emissive: PALETTE.amberGlow,
    emissiveStrength: 0.78,
    alwaysLit: true,
  });
  const miniBulb = setMatColorMesh(new THREE.OctahedronGeometry(0.036, 1), lanternGlowMat, 0.009);
  miniBulb.position.set(0.22, 0.65, 0.22);
  g.add(miniBulb);
  const acornTowerHalo = makeGlowHaloSprite(0.52, 0.15, '#FFB14F');
  acornTowerHalo.position.set(0.22, 0.65, 0.22);
  g.add(acornTowerHalo);
  animRefs.lanternBulb = miniBulb;
  animRefs.lanternGlowMat = lanternGlowMat;
  animRefs.glowHalos = [acornTowerHalo];

  return g;
}

function buildBerryPatchProp(shared: PainterlyUniforms, rng: () => number): THREE.Group {
  const g = new THREE.Group();
  const leafTex = getBerryLeafWashTexture();
  // Soft wet-on-wet watercolor leaf wash + smooth normals (zero faceted low-poly triangles)
  const leafDark = getSharedTileMat(shared, {
    color: '#4E6B3C', map: leafTex, uvScale: [1.35, 1.35], normalScale: 0.08, inkBias: 0.01, roughness: 0.96,
  });
  const leafMid = getSharedTileMat(shared, {
    color: '#67864E', map: leafTex, uvScale: [1.45, 1.45], normalScale: 0.08, inkBias: 0.01, roughness: 0.95,
  });
  const leafLight = getSharedTileMat(shared, {
    color: '#82A062', map: leafTex, uvScale: [1.25, 1.25], normalScale: 0.06, inkBias: 0.0, roughness: 0.94,
  });
  const berryDeep = getSharedTileMat(shared, { color: '#942830', roughness: 0.56, inkBias: 0.01 });
  const berryBright = getSharedTileMat(shared, { color: '#C64044', roughness: 0.36 });
  const petalMat = getSharedTileMat(shared, { color: '#F6EFE0', roughness: 0.85 });
  const pollenMat = getSharedTileMat(shared, { color: '#DFB65C', roughness: 0.8 });
  const oakMat = getSharedTileMat(shared, { color: '#8F6B4A', inkBias: 0.02, roughness: 0.92 });
  const basketMat = getSharedTileMat(shared, { color: '#C9A86C', map: getThatchTexture(), inkBias: 0.02, roughness: 0.92 });

  // Compact wild-berry bush cluster with front-facing basket (never rotated out of sight)
  const patch = new THREE.Group();
  patch.rotation.y = (rng() - 0.5) * 0.28;
  g.add(patch);

  // Soft feathered warm-earth wash + tighter dark-olive grounding shadow right beneath the bush
  const washGeo = new THREE.PlaneGeometry(0.86, 0.86, 1, 1);
  washGeo.rotateX(-Math.PI * 0.5);
  const washMesh = new THREE.Mesh(washGeo, getSharedWashMat(shared, '#9C8A62', 0.38));
  washMesh.position.y = 0.005;
  washMesh.renderOrder = 2;
  washMesh.raycast = () => {};
  washMesh.userData.sharedTexture = true;
  patch.add(washMesh);

  const shadowGeo = new THREE.PlaneGeometry(0.66, 0.58, 1, 1);
  shadowGeo.rotateX(-Math.PI * 0.5);
  const shadowMesh = new THREE.Mesh(shadowGeo, getSharedWashMat(shared, '#3B4B2A', 0.48));
  shadowMesh.position.set(0.01, 0.007, 0.02);
  shadowMesh.renderOrder = 2;
  shadowMesh.raycast = () => {};
  shadowMesh.userData.sharedTexture = true;
  patch.add(shadowMesh);

  // Layered smooth-shaded watercolor mounds (lower shaded skirt, mid scalloped lobes, sunlit crown)
  // Indexed SphereGeometry keeps vertex normals silky-smooth after gentle wobble.
  const bushSpecs: Array<{
    x: number; y: number; z: number; r: number; sy: number;
    mat: THREE.ShaderMaterial; outline: number; berries: number; blossom?: boolean;
  }> = [
    // Deep-moss lower skirt puffs grounding the bramble into the meadow shadow
    { x: -0.15, y: 0.056, z: -0.05, r: 0.125, sy: 0.56, mat: leafDark, outline: 0.0038, berries: 1 },
    { x: 0.13,  y: 0.062, z: -0.08, r: 0.122, sy: 0.58, mat: leafDark, outline: 0.0038, berries: 1 },
    { x: -0.02, y: 0.052, z: 0.13,  r: 0.118, sy: 0.52, mat: leafDark, outline: 0.0035, berries: 1 },
    { x: -0.19, y: 0.044, z: 0.09,  r: 0.092, sy: 0.50, mat: leafDark, outline: 0.0035, berries: 1 },
    // Plush mid-canopy rounded lobes
    { x: -0.08, y: 0.088, z: -0.05, r: 0.132, sy: 0.68, mat: leafMid,  outline: 0.003,  berries: 2, blossom: true },
    { x: 0.09,  y: 0.094, z: -0.01, r: 0.136, sy: 0.72, mat: leafMid,  outline: 0.003,  berries: 2, blossom: true },
    { x: 0.01,  y: 0.076, z: 0.08,  r: 0.112, sy: 0.62, mat: leafMid,  outline: 0.0,    berries: 1 },
    { x: -0.12, y: 0.072, z: 0.06,  r: 0.098, sy: 0.60, mat: leafMid,  outline: 0.0,    berries: 1, blossom: true },
    // Soft sunlit watercolor crown puffs (no outline so tops feel velvety & painted)
    { x: -0.04, y: 0.124, z: -0.02, r: 0.098, sy: 0.66, mat: leafLight, outline: 0.0,   berries: 0, blossom: true },
    { x: 0.06,  y: 0.128, z: 0.02,  r: 0.082, sy: 0.64, mat: leafLight, outline: 0.0,   berries: 0 },
  ];

  bushSpecs.forEach((spec, i) => {
    const geo = wobbleGeo(
      new THREE.SphereGeometry(spec.r, 16, 12),
      spec.r * 0.09,
      7.5,
      i * 3.1 + rng() * 2
    );
    const bush = setMatColorMesh(geo, spec.mat, spec.outline);
    bush.scale.set(1.06 + (rng() - 0.5) * 0.12, spec.sy, 1.02 + (rng() - 0.5) * 0.12);
    bush.position.set(spec.x, spec.y, spec.z);
    bush.rotation.y = rng() * Math.PI * 2;
    patch.add(bush);

    // Plump ruby berry triplets tucked along the rounded shoulders
    for (let c = 0; c < spec.berries; c++) {
      const ca = i * 1.2 + c * 2.15 + (rng() - 0.5) * 0.4;
      const cx = spec.x + Math.cos(ca) * spec.r * 0.72;
      const cz = spec.z + Math.sin(ca) * spec.r * 0.68;
      const cy = spec.y + spec.r * spec.sy * 0.36;
      for (let b = 0; b < 3; b++) {
        const ba = ca + (b - 1) * 1.05;
        const br = b === 1 ? 0.022 : 0.017;
        const berry = new THREE.Mesh(
          new THREE.SphereGeometry(br, 8, 7),
          b === 1 ? berryBright : berryDeep
        );
        berry.position.set(
          cx + Math.cos(ba) * 0.018,
          cy + (b === 1 ? 0.011 : -0.005),
          cz + Math.sin(ba) * 0.018
        );
        patch.add(berry);
      }
    }

    // Dainty cream bramble blossoms echoing the creek lily-pad flowers
    if (spec.blossom) {
      const fa = 1.6 + i * 1.9;
      const fx = spec.x + Math.cos(fa) * spec.r * 0.48;
      const fz = spec.z + Math.sin(fa) * spec.r * 0.46;
      const fy = spec.y + spec.r * spec.sy * 0.78;
      const fl = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.014, 0.008, 6), petalMat);
      fl.position.set(fx, fy, fz);
      fl.rotation.x = 0.24;
      patch.add(fl);
      const center = new THREE.Mesh(new THREE.SphereGeometry(0.009, 6, 5), pollenMat);
      center.position.set(fx, fy + 0.005, fz + 0.002);
      patch.add(center);
    }
  });

  // Two soft curved bramble leaf sprigs tucked beside the basket
  for (const [lx, lz, rotY] of [[0.10, 0.22, 0.6], [0.24, 0.10, -0.7]] as Array<[number, number, number]>) {
    const sprig = new THREE.Mesh(new THREE.SphereGeometry(0.042, 10, 7), leafMid);
    sprig.scale.set(1.45, 0.22, 0.75);
    sprig.position.set(lx, 0.014, lz);
    sprig.rotation.set(0.14, rotY, -0.08);
    patch.add(sprig);
  }

  // Smooth woven harvest basket pinned toward the camera-facing front-right
  const bx = 0.175;
  const bz = 0.165;
  const basket = setMatColorMesh(
    wobbleGeo(new THREE.CylinderGeometry(0.072, 0.052, 0.064, 14), 0.002, 10, 7.2),
    basketMat,
    0.0035
  );
  basket.position.set(bx, 0.035, bz);
  patch.add(basket);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.070, 0.009, 7, 16), oakMat);
  rim.rotation.x = Math.PI * 0.5;
  rim.position.set(bx, 0.065, bz);
  patch.add(rim);
  const handle = new THREE.Mesh(new THREE.TorusGeometry(0.058, 0.008, 6, 14, Math.PI), oakMat);
  handle.position.set(bx, 0.066, bz);
  handle.rotation.y = 0.45;
  patch.add(handle);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const rad = i === 0 ? 0.0 : 0.028;
    const b = new THREE.Mesh(
      new THREE.SphereGeometry(0.019, 8, 7),
      i % 2 === 0 ? berryBright : berryDeep
    );
    b.position.set(bx + Math.cos(a) * rad, 0.068 + (i === 0 ? 0.011 : 0.0), bz + Math.sin(a) * rad);
    patch.add(b);
  }

  return mergeGroupMeshesByMaterial(g);
}

function buildBrambleHedgeProp(shared: PainterlyUniforms, rng: () => number): THREE.Group {
  const g = new THREE.Group();
  const stoneMat = getSharedTileMat(shared, { color: '#B8B0A0', inkBias: 0.06, normalScale: 0.18, roughness: 0.94 });
  const hedgeDark = getSharedTileMat(shared, { color: '#688055', isFoliage: true, inkBias: 0.06, roughness: 0.94 });
  const hedgeMid = getSharedTileMat(shared, { color: '#768E5E', isFoliage: true, inkBias: 0.06, roughness: 0.94 });
  const vineMat = getSharedTileMat(shared, { color: '#7A6350', inkBias: 0.07, roughness: 0.95 });
  const budMat = getSharedTileMat(shared, { color: '#C7A0B4', roughness: 0.9 });

  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + rng() * 0.5;
    const stone = setMatColorMesh(
      wobbleGeo(new THREE.IcosahedronGeometry(0.11 + rng() * 0.04, 1), 0.018, 13, i + 1),
      stoneMat,
      0.008
    );
    stone.scale.set(1.2, 0.65, 1.0);
    stone.position.set(Math.cos(a) * 0.24, 0.04, Math.sin(a) * 0.24);
    g.add(stone);
  }

  const puffCoords: Array<[number, number, number, number]> = [
    [-0.18, 0.16, 0.06, 0.18],
    [0.16, 0.18, -0.05, 0.19],
    [0.0, 0.22, 0.08, 0.21],
    [-0.08, 0.15, -0.18, 0.16],
    [0.2, 0.14, 0.18, 0.15],
  ];
  for (let i = 0; i < puffCoords.length; i++) {
    const [x, y, z, r] = puffCoords[i];
    const puff = setMatColorMesh(
      wobbleGeo(new THREE.IcosahedronGeometry(r, 1), 0.022, 11, i * 2.1),
      i % 2 === 0 ? hedgeDark : hedgeMid,
      0.009
    );
    puff.scale.set(1.12, 0.85, 1.04);
    puff.position.set(x, y, z);
    g.add(puff);
  }

  // Layer feathery thorny-sage leaf sprigs into the bramble silhouette
  for (let s = 0; s < 3; s++) {
    const sp = buildSprigTuft(shared, '#A6BC8E', 0.36 + rng() * 0.12, rng, false, 2);
    sp.position.set((rng() - 0.5) * 0.36, 0.18, (rng() - 0.5) * 0.32);
    g.add(sp);
  }

  for (let v = 0; v < 4; v++) {
    const rot = (v / 4) * Math.PI + rng() * 0.35;
    const vCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(Math.cos(rot) * -0.4, 0.01, Math.sin(rot) * -0.4),
      new THREE.Vector3(Math.cos(rot) * -0.16, 0.42 + rng() * 0.08, Math.sin(rot) * -0.16),
      new THREE.Vector3(Math.cos(rot) * 0.18, 0.38 + rng() * 0.08, Math.sin(rot) * 0.18),
      new THREE.Vector3(Math.cos(rot) * 0.4, 0.01, Math.sin(rot) * 0.4),
    ]);
    const vine = setMatColorMesh(
      wobbleGeo(new THREE.TubeGeometry(vCurve, 12, 0.02, 5, false), 0.004, 15, v + 3),
      vineMat,
      0.006
    );
    g.add(vine);

    for (const t of [0.22, 0.42, 0.62, 0.78]) {
      const pt = vCurve.getPoint(t);
      const thorn = new THREE.Mesh(new THREE.ConeGeometry(0.018, 0.068, 4), vineMat);
      thorn.position.copy(pt).add(new THREE.Vector3(0, 0.028, 0));
      thorn.rotation.z = (rng() - 0.5) * 0.8;
      thorn.rotation.x = (rng() - 0.5) * 0.8;
      g.add(thorn);
    }
  }

  for (let b = 0; b < 4; b++) {
    const bud = new THREE.Mesh(new THREE.SphereGeometry(0.022, 6, 4), budMat);
    bud.position.set((rng() - 0.5) * 0.42, 0.25 + rng() * 0.14, (rng() - 0.5) * 0.36);
    g.add(bud);
  }

  return g;
}

// ---------------------------------------------------------------------------
// Heroic Dormant / Lit Landmarks
// ---------------------------------------------------------------------------

function buildOldWatermillLandmark(
  shared: PainterlyUniforms,
  animRefs: BuiltTileAnimRefs
): THREE.Group {
  const g = new THREE.Group();
  const stoneMat = getSharedTileMat(shared, {
    color: '#C2B7A4',
    map: getCobbleTexture(),
    uvScale: [1.4, 0.9],
    inkBias: 0.04,
    normalScale: 0.18,
    roughness: 0.92,
  });
  const plasterMat = getSharedTileMat(shared, { color: '#ECE1CE', inkBias: 0.05, roughness: 0.94 });
  const woodMat = getSharedTileMat(shared, {
    color: '#AF9070',
    map: getWoodTexture(),
    uvScale: [1.2, 0.9],
    inkBias: 0.04,
    normalScale: 0.18,
    roughness: 0.92,
  });
  const roofMat = getSharedTileMat(shared, {
    color: '#B8846D',
    map: getBrickTexture(),
    uvScale: [1.8, 1.4],
    inkBias: 0.05,
    normalScale: 0.18,
    roughness: 0.92,
  });
  const brickMat = getSharedTileMat(shared, {
    color: '#B5836C',
    map: getBrickTexture(),
    inkBias: 0.05,
    normalScale: 0.18,
    roughness: 0.92,
  });
  const ironMat = getSharedTileMat(shared, { color: '#635952', roughness: 0.62, metalness: 0.35 });

  const found = setMatColorMesh(
    wobbleGeo(makeRoundedSlab(0.68, 0.26, 0.62, 0.045), 0.012, 8, 1.1),
    stoneMat,
    0.0095
  );
  found.position.set(-0.08, 0.07, -0.06);
  g.add(found);

  const house = setMatColorMesh(
    wobbleGeo(makeRoundedSlab(0.58, 0.48, 0.5, 0.036), 0.01, 7.5, 2.2),
    plasterMat,
    0.0105
  );
  house.position.set(-0.08, 0.42, -0.08);
  g.add(house);

  for (const sx of [-0.36, 0.2]) {
    for (const sz of [-0.32, 0.16]) {
      const post = new THREE.Mesh(
        wobbleGeo(makeRoundedSlab(0.056, 0.5, 0.056, 0.012), 0.004, 12, sx + sz),
        woodMat
      );
      post.position.set(sx, 0.42, sz);
      g.add(post);
    }
  }

  const tri = new THREE.Shape();
  tri.moveTo(-0.35, 0);
  tri.lineTo(0.35, 0);
  tri.lineTo(0, 0.37);
  tri.closePath();
  const roofGeo = new THREE.ExtrudeGeometry(tri, {
    depth: 0.74,
    bevelEnabled: true,
    bevelThickness: 0.022,
    bevelSize: 0.022,
    bevelSegments: 2,
  });
  roofGeo.translate(0, 0, -0.37);
  roofGeo.rotateY(Math.PI * 0.5);
  wobbleGeo(roofGeo, 0.012, 7.0, 3.3);
  const roof = setMatColorMesh(roofGeo, roofMat, 0.02, 34);
  roof.position.set(-0.08, 0.64, -0.08);
  g.add(roof);

  const chim = setMatColorMesh(
    wobbleGeo(makeRoundedSlab(0.115, 0.33, 0.115, 0.02), 0.007, 12, 4.4),
    brickMat,
    0.013
  );
  chim.position.set(-0.28, 0.9, -0.2);
  chim.rotation.z = 0.05;
  g.add(chim);
  animRefs.smokeAnchor = new THREE.Vector3(-0.285, 1.09, -0.2);

  const door = setMatColorMesh(
    wobbleGeo(makeRoundedSlab(0.15, 0.225, 0.05, 0.02), 0.005, 14, 5.1),
    woodMat,
    0.01
  );
  door.position.set(-0.08, 0.3, 0.18);
  g.add(door);

  const dock = setMatColorMesh(
    wobbleGeo(makeRoundedSlab(0.46, 0.056, 0.34, 0.016), 0.007, 12, 6.2),
    woodMat,
    0.014,
    38
  );
  dock.position.set(-0.06, 0.048, 0.33);
  g.add(dock);
  for (const bx of [-0.24, 0.12]) {
    const bollard = setMatColorMesh(new THREE.CylinderGeometry(0.032, 0.036, 0.14, 7), woodMat, 0.009);
    bollard.position.set(bx, 0.11, 0.45);
    g.add(bollard);
  }

  const barrel = buildBarrel(shared, 0.95);
  barrel.position.set(-0.3, 0.18, 0.2);
  g.add(barrel);

  // Rotating spoked waterwheel mounted on the east side (+X)
  const wheelPivot = new THREE.Group();
  wheelPivot.position.set(0.32, 0.28, -0.06);

  const rimOuter = setMatColorMesh(
    wobbleGeo(new THREE.TorusGeometry(0.27, 0.033, 7, 16), 0.006, 12, 7.3),
    woodMat,
    0.013
  );
  rimOuter.rotation.y = Math.PI * 0.5;
  wheelPivot.add(rimOuter);

  const hub = setMatColorMesh(new THREE.CylinderGeometry(0.065, 0.065, 0.18, 8), ironMat, 0.01);
  hub.rotation.z = Math.PI * 0.5;
  wheelPivot.add(hub);

  const paddles = 8;
  for (let i = 0; i < paddles; i++) {
    const a = (i / paddles) * Math.PI * 2;
    const spoke = new THREE.Mesh(makeRoundedSlab(0.03, 0.52, 0.028, 0.006), woodMat);
    spoke.rotation.x = a;
    wheelPivot.add(spoke);

    const paddle = setMatColorMesh(makeRoundedSlab(0.14, 0.028, 0.085, 0.006), woodMat, 0.009);
    paddle.position.set(0, Math.sin(a) * 0.27, Math.cos(a) * 0.27);
    paddle.rotation.x = -a;
    wheelPivot.add(paddle);
  }
  g.add(wheelPivot);
  animRefs.waterwheel = wheelPivot;

  // Delicate moss/ivy sprig on foundation corner
  const rng = makeRng(0.55);
  const ivy = buildSprigTuft(shared, '#DCE5C2', 0.3, rng, false, 1);
  ivy.position.set(-0.36, 0.04, 0.18);
  g.add(ivy);

  const lanternGlowMat = createPainterlyMaterial(shared, {
    color: '#6A6E7B',
    emissive: PALETTE.amberGlow,
    emissiveStrength: 0.0,
    alwaysLit: true,
  });
  const bracket = new THREE.Mesh(makeRoundedSlab(0.02, 0.02, 0.12, 0.005), ironMat);
  bracket.position.set(0.08, 0.52, 0.22);
  g.add(bracket);
  const bulb = setMatColorMesh(new THREE.OctahedronGeometry(0.048, 1), lanternGlowMat, 0.011);
  bulb.position.set(0.08, 0.46, 0.27);
  g.add(bulb);
  const wmHalo = makeGlowHaloSprite(0.7, 0.2, '#FFB14F');
  wmHalo.position.set(0.08, 0.46, 0.27);
  wmHalo.visible = false;
  g.add(wmHalo);
  animRefs.lanternBulb = bulb;
  animRefs.lanternGlowMat = lanternGlowMat;
  animRefs.glowHalos = [wmHalo];

  return g;
}

function buildHollowOakLandmark(
  shared: PainterlyUniforms,
  animRefs: BuiltTileAnimRefs,
  rng: () => number
): THREE.Group {
  const g = new THREE.Group();
  const barkMat = getSharedTileMat(shared, {
    color: '#A08568',
    map: getBarkTexture(),
    uvScale: [2.0, 2.2],
    inkBias: 0.06,
    normalScale: 0.2,
    roughness: 0.94,
  });
  const woodMat = getSharedTileMat(shared, {
    color: '#B99C7A',
    map: getWoodTexture(),
    uvScale: [2.0, 1.0],
    inkBias: 0.05,
    normalScale: 0.2,
    roughness: 0.93,
  });
  const brassMat = getSharedTileMat(shared, { color: '#D6AE68', metalness: 0.35, roughness: 0.55 });
  const darkHoleMat = getSharedTileMat(shared, { color: '#47362A', alwaysLit: true });

  const trunkPts = [
    new THREE.Vector2(0.0, -0.05),
    new THREE.Vector2(0.31, -0.02),
    new THREE.Vector2(0.24, 0.18),
    new THREE.Vector2(0.2, 0.56),
    new THREE.Vector2(0.23, 0.9),
    new THREE.Vector2(0.14, 1.08),
    new THREE.Vector2(0.0, 1.08),
  ];
  const trunk = setMatColorMesh(
    wobbleGeo(new THREE.LatheGeometry(trunkPts, 12), 0.02, 5.5, 1.9),
    barkMat,
    0.011
  );
  g.add(trunk);

  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 + rng() * 0.25;
    const rc = new THREE.CatmullRomCurve3([
      new THREE.Vector3(Math.cos(a) * 0.18, 0.26, Math.sin(a) * 0.18),
      new THREE.Vector3(Math.cos(a) * 0.3, 0.12, Math.sin(a) * 0.3),
      new THREE.Vector3(Math.cos(a) * 0.43, -0.03, Math.sin(a) * 0.43),
    ]);
    const root = setMatColorMesh(
      wobbleGeo(new THREE.TubeGeometry(rc, 6, 0.056, 6, false), 0.008, 12, i + 2),
      barkMat,
      0.008
    );
    g.add(root);
  }

  const arch = setMatColorMesh(
    wobbleGeo(new THREE.TorusGeometry(0.102, 0.027, 7, 12, Math.PI), 0.005, 15, 3.2),
    barkMat,
    0.007
  );
  arch.position.set(0, 0.16, 0.245);
  g.add(arch);
  const hole = new THREE.Mesh(new THREE.CylinderGeometry(0.088, 0.088, 0.11, 10), darkHoleMat);
  hole.rotation.x = Math.PI * 0.5;
  hole.position.set(0, 0.15, 0.215);
  g.add(hole);

  const lanternGlowMat = createPainterlyMaterial(shared, {
    color: '#6E7280',
    emissive: PALETTE.amberGlow,
    emissiveStrength: 0.0,
    alwaysLit: true,
  });
  const doorGlow = new THREE.Mesh(new THREE.SphereGeometry(0.058, 8, 6), lanternGlowMat);
  doorGlow.position.set(0, 0.145, 0.258);
  g.add(doorGlow);
  const oakHalo = makeGlowHaloSprite(0.74, 0.19, '#FFB14F');
  oakHalo.position.set(0, 0.145, 0.29);
  oakHalo.visible = false;
  g.add(oakHalo);
  animRefs.lanternBulb = doorGlow;
  animRefs.lanternGlowMat = lanternGlowMat;
  animRefs.glowHalos = [oakHalo];

  const deck = setMatColorMesh(
    wobbleGeo(new THREE.CylinderGeometry(0.4, 0.38, 0.052, 14), 0.01, 9, 4.1),
    woodMat,
    0.008
  );
  deck.position.y = 0.62;
  g.add(deck);
  const railRing = setMatColorMesh(
    wobbleGeo(new THREE.TorusGeometry(0.37, 0.02, 6, 16), 0.006, 12, 4.7),
    woodMat,
    0.0065
  );
  railRing.rotation.x = Math.PI * 0.5;
  railRing.position.y = 0.74;
  g.add(railRing);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.018, 0.14, 5), woodMat);
    post.position.set(Math.cos(a) * 0.37, 0.68, Math.sin(a) * 0.37);
    g.add(post);
  }

  const boughCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.14, 0.84, 0.04),
    new THREE.Vector3(0.36, 0.9, 0.12),
    new THREE.Vector3(0.48, 0.86, 0.18),
  ]);
  const bough = setMatColorMesh(new THREE.TubeGeometry(boughCurve, 7, 0.036, 6, false), barkMat, 0.007);
  g.add(bough);

  const bellPivot = new THREE.Group();
  bellPivot.position.set(0.42, 0.86, 0.15);
  const bellPts = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.02, -0.02),
    new THREE.Vector2(0.036, -0.08),
    new THREE.Vector2(0.068, -0.12),
    new THREE.Vector2(0.0, -0.12),
  ];
  const bellMesh = setMatColorMesh(new THREE.LatheGeometry(bellPts, 10), brassMat, 0.008);
  bellPivot.add(bellMesh);
  g.add(bellPivot);
  animRefs.bell = bellPivot;

  // Lush wobbled canopy puffs layered with crisp alpha-cutout leaf sprig cards!
  const canopy = new THREE.Group();
  canopy.position.y = 1.12;
  const leafPalette = ['#7F9E5D', '#91AE6C', '#A2BA7A', '#728F55', '#8DA968'];
  const puffs: Array<[number, number, number, number]> = [
    [0.0, 0.24, 0.0, 0.36],
    [-0.28, 0.08, 0.14, 0.27],
    [0.3, 0.06, -0.08, 0.28],
    [0.05, 0.02, -0.28, 0.26],
    [-0.1, 0.04, 0.28, 0.25],
    [0.22, 0.22, 0.18, 0.22],
    [-0.24, 0.25, -0.15, 0.23],
  ];
  puffs.forEach(([px, py, pz, r], idx) => {
    const fMat = getSharedTileMat(shared, {
      color: leafPalette[idx % leafPalette.length],
      isFoliage: true,
      unlitTint: '#D2C2A4',
      inkBias: 0.05,
      roughness: 0.94,
    });
    const puff = setMatColorMesh(
      wobbleGeo(new THREE.IcosahedronGeometry(r, 1), r * 0.12, 7.5, idx + 1.5),
      fMat,
      0.011
    );
    puff.scale.set(1.12, 0.84, 1.06);
    puff.position.set(px, py, pz);
    canopy.add(puff);

    if (idx < 5) {
      const sp = buildSprigTuft(shared, idx % 2 === 0 ? '#FFFFFF' : '#E3ECC8', 0.44, rng, false, 2);
      sp.position.set(px * 1.18, py + r * 0.42, pz * 1.18);
      canopy.add(sp);
    }
  });
  g.add(canopy);
  animRefs.canopy = canopy;

  return g;
}

function buildBlackberryBushLandmark(
  shared: PainterlyUniforms,
  animRefs: BuiltTileAnimRefs,
  rng: () => number
): THREE.Group {
  const g = new THREE.Group();
  const stoneMat = getSharedTileMat(shared, {
    color: '#C3BAAB',
    map: getCobbleTexture(),
    uvScale: [1.0, 1.0],
    inkBias: 0.06,
    normalScale: 0.2,
    roughness: 0.94,
  });
  const bushMatA = getSharedTileMat(shared, { color: '#708A58', isFoliage: true, inkBias: 0.05, roughness: 0.94 });
  const bushMatB = getSharedTileMat(shared, { color: '#839D68', isFoliage: true, inkBias: 0.05, roughness: 0.94 });
  const vineMat = getSharedTileMat(shared, { color: '#79624F', inkBias: 0.07, roughness: 0.95 });
  const blossomMat = getSharedTileMat(shared, { color: '#F2DCE3', roughness: 0.92 });

  const mound = setMatColorMesh(
    wobbleGeo(new THREE.CylinderGeometry(0.42, 0.49, 0.14, 14), 0.018, 7.5, 1.1),
    bushMatB,
    0.008
  );
  mound.position.y = 0.02;
  g.add(mound);

  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 + 0.2;
    const h = 0.34 + rng() * 0.2;
    const stone = setMatColorMesh(
      wobbleGeo(makeRoundedSlab(0.13, h, 0.088, 0.032), 0.012, 10, i + 2),
      stoneMat,
      0.009
    );
    stone.position.set(Math.cos(a) * 0.36, h * 0.45, Math.sin(a) * 0.36);
    stone.rotation.y = -a + Math.PI * 0.5;
    stone.rotation.x = (rng() - 0.5) * 0.2;
    stone.rotation.z = (rng() - 0.5) * 0.2;
    g.add(stone);
  }

  for (let v = 0; v < 3; v++) {
    const rot = (v / 3) * Math.PI + 0.25;
    const c = new THREE.CatmullRomCurve3([
      new THREE.Vector3(Math.cos(rot) * -0.36, 0.04, Math.sin(rot) * -0.36),
      new THREE.Vector3(Math.cos(rot) * -0.14, 0.56, Math.sin(rot) * -0.14),
      new THREE.Vector3(Math.cos(rot) * 0.14, 0.54, Math.sin(rot) * 0.14),
      new THREE.Vector3(Math.cos(rot) * 0.36, 0.04, Math.sin(rot) * 0.36),
    ]);
    const vine = setMatColorMesh(
      wobbleGeo(new THREE.TubeGeometry(c, 12, 0.024, 6, false), 0.005, 13, v + 5),
      vineMat,
      0.006
    );
    g.add(vine);
  }

  const canopy = new THREE.Group();
  const puffCoords: Array<[number, number, number, number]> = [
    [0.0, 0.32, 0.0, 0.26],
    [-0.18, 0.22, 0.12, 0.19],
    [0.19, 0.24, -0.1, 0.2],
    [-0.08, 0.2, -0.2, 0.18],
    [0.14, 0.21, 0.18, 0.17],
  ];
  puffCoords.forEach(([x, y, z, r], i) => {
    const p = setMatColorMesh(
      wobbleGeo(new THREE.IcosahedronGeometry(r, 1), r * 0.13, 9, i * 2.1),
      i % 2 === 0 ? bushMatA : bushMatB,
      0.009
    );
    p.scale.set(1.12, 0.82, 1.05);
    p.position.set(x, y, z);
    canopy.add(p);
  });

  // Feathery bramble sprigs layered over thicket crown
  for (let s = 0; s < 3; s++) {
    const sp = buildSprigTuft(shared, '#DCE6C4', 0.44, rng, false, 2);
    sp.position.set((s - 1) * 0.18, 0.28 + (s % 2) * 0.06, (rng() - 0.5) * 0.2);
    canopy.add(sp);
  }

  const berryGlowMat = createPainterlyMaterial(shared, {
    color: '#A5355B',
    emissive: '#D64572',
    emissiveStrength: 0.08,
    alwaysLit: true,
  });
  for (let b = 0; b < 14; b++) {
    const a = (b / 14) * Math.PI * 2 + rng() * 0.2;
    const rad = 0.14 + rng() * 0.19;
    const berry = new THREE.Mesh(new THREE.SphereGeometry(0.032 + rng() * 0.01, 6, 5), berryGlowMat);
    berry.position.set(Math.cos(a) * rad, 0.22 + rng() * 0.24, Math.sin(a) * rad);
    canopy.add(berry);
  }
  animRefs.lanternGlowMat = berryGlowMat;

  for (let f = 0; f < 6; f++) {
    const a = (f / 6) * Math.PI * 2 + 0.4;
    const fl = new THREE.Mesh(new THREE.SphereGeometry(0.024, 6, 4), blossomMat);
    fl.position.set(Math.cos(a) * 0.26, 0.3 + rng() * 0.16, Math.sin(a) * 0.26);
    canopy.add(fl);
  }

  g.add(canopy);
  animRefs.canopy = canopy;
  return g;
}

function buildSunkenBellLandmark(
  shared: PainterlyUniforms,
  animRefs: BuiltTileAnimRefs,
  rng: () => number
): THREE.Group {
  const g = new THREE.Group();
  const stoneMat = getSharedTileMat(shared, {
    color: '#C8C0B0',
    map: getCobbleTexture(),
    uvScale: [1.4, 1.4],
    inkBias: 0.05,
    normalScale: 0.2,
    roughness: 0.92,
  });
  const mossMat = getSharedTileMat(shared, {
    color: '#7A995E',
    isFoliage: true,
    inkBias: 0.05,
    roughness: 0.94,
  });
  const bronzeMat = createPainterlyMaterial(shared, {
    color: '#C4A262',
    emissive: PALETTE.amberGlow,
    emissiveStrength: 0.0,
    alwaysLit: true,
  });
  const darkClapperMat = getSharedTileMat(shared, { color: '#5E5146', roughness: 0.9 });

  const base = setMatColorMesh(
    wobbleGeo(new THREE.CylinderGeometry(0.42, 0.47, 0.14, 12), 0.015, 7.5, 1.4),
    stoneMat,
    0.009
  );
  base.position.y = 0.02;
  g.add(base);

  for (const sx of [-0.24, 0.24]) {
    const pillar = setMatColorMesh(
      wobbleGeo(makeRoundedSlab(0.132, 0.72, 0.132, 0.028), 0.01, 9, sx * 10),
      stoneMat,
      0.009
    );
    pillar.position.set(sx, 0.4, 0);
    pillar.rotation.z = sx * -0.09;
    g.add(pillar);

    const drape = setMatColorMesh(
      wobbleGeo(new THREE.IcosahedronGeometry(0.11, 1), 0.016, 13, sx * 7),
      mossMat,
      0.007
    );
    drape.scale.set(1.15, 0.85, 1.0);
    drape.position.set(sx * 1.15, 0.6 + (rng() - 0.5) * 0.1, 0.06);
    g.add(drape);
  }

  const arch = setMatColorMesh(
    wobbleGeo(new THREE.TorusGeometry(0.24, 0.072, 8, 16, Math.PI), 0.01, 9, 4.1),
    stoneMat,
    0.01
  );
  arch.position.set(0, 0.72, 0);
  g.add(arch);
  for (const ax of [-0.18, 0.0, 0.18]) {
    const ivy = setMatColorMesh(
      wobbleGeo(new THREE.SphereGeometry(0.085, 7, 5), 0.012, 14, ax * 10),
      mossMat,
      0.0065
    );
    ivy.scale.set(1.25, 0.65, 1.05);
    ivy.position.set(ax, 0.96 - Math.abs(ax) * 0.45, 0.04);
    g.add(ivy);
  }
  const crownSprig = buildSprigTuft(shared, '#DCE5C2', 0.36, rng, false, 2);
  crownSprig.position.set(0.04, 0.95, 0.03);
  g.add(crownSprig);

  const bellPivot = new THREE.Group();
  bellPivot.position.set(0, 0.8, 0);
  const chain = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.14, 6), darkClapperMat);
  chain.position.y = -0.07;
  bellPivot.add(chain);
  const bellPts = [
    new THREE.Vector2(0.0, -0.1),
    new THREE.Vector2(0.06, -0.12),
    new THREE.Vector2(0.095, -0.24),
    new THREE.Vector2(0.145, -0.34),
    new THREE.Vector2(0.0, -0.34),
  ];
  const bellMesh = setMatColorMesh(new THREE.LatheGeometry(bellPts, 12), bronzeMat, 0.008);
  bellPivot.add(bellMesh);
  const clapper = new THREE.Mesh(new THREE.SphereGeometry(0.03, 6, 5), darkClapperMat);
  clapper.position.y = -0.355;
  bellPivot.add(clapper);
  g.add(bellPivot);
  animRefs.bell = bellPivot;
  animRefs.bellPivot = bellPivot;

  const shrineHalo = makeGlowHaloSprite(0.86, 0.22, '#FFB14F');
  shrineHalo.position.set(0, 0.56, 0.1);
  shrineHalo.visible = false;
  g.add(shrineHalo);
  animRefs.lanternGlowMat = bronzeMat;
  animRefs.glowHalos = [shrineHalo];

  return g;
}

function buildOldBeeHouseLandmark(
  shared: PainterlyUniforms,
  animRefs: BuiltTileAnimRefs,
  rng: () => number
): THREE.Group {
  const g = new THREE.Group();
  const woodMat = getSharedTileMat(shared, {
    color: '#B49876',
    map: getWoodTexture(),
    uvScale: [1.5, 1.0],
    inkBias: 0.05,
    normalScale: 0.18,
    roughness: 0.94,
  });
  const strawMat = getSharedTileMat(shared, {
    color: '#E0C98E',
    map: getThatchTexture(),
    uvScale: [2.2, 1.4],
    inkBias: 0.05,
    normalScale: 0.18,
    roughness: 0.94,
  });
  const strawDarkMat = getSharedTileMat(shared, {
    color: '#CDB06E',
    map: getThatchTexture(),
    uvScale: [2.0, 1.2],
    inkBias: 0.05,
    normalScale: 0.18,
    roughness: 0.94,
  });
  const beeHoleMat = getSharedTileMat(shared, { color: '#47362A', alwaysLit: true });
  const beeGlowMat = createPainterlyMaterial(shared, {
    color: '#FFD966',
    emissive: '#FFB14F',
    emissiveStrength: 0.95,
    alwaysLit: true,
  });

  const bench = setMatColorMesh(
    wobbleGeo(makeRoundedSlab(0.76, 0.06, 0.36, 0.018), 0.008, 10, 1.3),
    woodMat,
    0.008
  );
  bench.position.set(0, 0.16, -0.04);
  g.add(bench);
  for (const lx of [-0.28, 0.28]) {
    for (const lz of [-0.14, 0.06]) {
      const leg = setMatColorMesh(
        wobbleGeo(new THREE.CylinderGeometry(0.026, 0.032, 0.2, 6), 0.004, 14, lx + lz),
        woodMat,
        0.006
      );
      leg.position.set(lx, 0.065, lz);
      g.add(leg);
    }
  }

  const skepConfigs: Array<{ x: number; z: number; sc: number }> = [
    { x: -0.18, z: -0.04, sc: 1.05 },
    { x: 0.18, z: -0.02, sc: 0.88 },
  ];
  for (const sk of skepConfigs) {
    const skep = new THREE.Group();
    skep.position.set(sk.x, 0.19, sk.z);
    for (let r = 0; r < 5; r++) {
      const rad = 0.145 - r * 0.024;
      const coil = setMatColorMesh(
        wobbleGeo(new THREE.TorusGeometry(Math.max(0.025, rad), 0.034, 7, 14), 0.005, 16, r + sk.x * 5),
        r % 2 === 0 ? strawMat : strawDarkMat,
        0.0055
      );
      coil.rotation.x = Math.PI * 0.5;
      coil.position.y = r * 0.056 + 0.03;
      skep.add(coil);
    }
    const topCap = new THREE.Mesh(new THREE.SphereGeometry(0.046, 7, 5), strawMat);
    topCap.position.y = 0.29;
    skep.add(topCap);
    const hole = new THREE.Mesh(new THREE.CircleGeometry(0.032, 8), beeHoleMat);
    hole.position.set(0, 0.065, 0.165);
    skep.add(hole);
    skep.scale.setScalar(sk.sc);
    g.add(skep);
  }

  // Golden wildflowers + airy leaf sprig framing the hives
  const flowerPalette = ['#F4C94E', '#F7DE80', '#E9A93B'];
  for (let i = 0; i < 6; i++) {
    const fl = buildPlantCard(shared, 'flower', 0.2, rng);
    fl.position.set((rng() - 0.5) * 0.68, 0.008, 0.18 + rng() * 0.22);
    g.add(fl);
  }
  const apiarySprig = buildSprigTuft(shared, '#FFFFFF', 0.3, rng, false, 1);
  apiarySprig.position.set(-0.34, 0.01, -0.18);
  g.add(apiarySprig);

  const bees: THREE.Object3D[] = [];
  for (let b = 0; b < 5; b++) {
    const bee = new THREE.Mesh(new THREE.SphereGeometry(0.024, 6, 5), beeGlowMat);
    bee.userData.phase = (b / 5) * Math.PI * 2;
    bee.userData.radius = 0.22 + rng() * 0.16;
    bee.userData.height = 0.36 + rng() * 0.24;
    bee.position.set(
      Math.cos(bee.userData.phase) * 0.28,
      bee.userData.height,
      Math.sin(bee.userData.phase) * 0.28
    );
    bee.raycast = () => {};
    bee.visible = false;
    g.add(bee);
    bees.push(bee);
  }
  animRefs.bees = bees;

  const apiaryHalo = makeGlowHaloSprite(0.76, 0.18, '#FFB14F');
  apiaryHalo.position.set(0, 0.36, 0.06);
  apiaryHalo.visible = false;
  g.add(apiaryHalo);
  animRefs.lanternGlowMat = beeGlowMat;
  animRefs.glowHalos = [apiaryHalo];

  return g;
}

// ---------------------------------------------------------------------------
// Main Tile Builder & Per-Frame State Updater
// ---------------------------------------------------------------------------

/** Deterministic world-space organic riverbank wobble so adjacent creek tiles match seamlessly. */
function creekBankWobble(wx: number, wz: number): number {
  return Math.sin(wx * 2.85 + wz * 1.72) * 0.042 + Math.cos(wz * 3.65 - wx * 2.15) * 0.028;
}

interface BuiltCreekWater {
  geo: THREE.ShapeGeometry;
  landDirs: Array<{ dx: number; dz: number }>;
  edgeMaskKey: string;
}

/**
 * Build a smooth neighbor-aware organic `THREE.ShapeGeometry` rotated onto XZ for creek water.
 * - Creek-facing edges extend slightly past `TILE_SIZE * 0.5` for zero-seam continuity.
 * - Land-facing edges wobble gently inward and round generously at corners (zero 90° cuts!).
 * - UVs map continuously in world space so `getWaterTexture()` flows smoothly across tiles.
 */
function buildCreekWaterGeometry(
  gx: number,
  gy: number,
  grid: TileNode[][] | null
): BuiltCreekWater {
  const isCreekAt = (cx: number, cy: number): boolean => {
    if (!grid) return false;
    // Treat out-of-bounds border edges as creek so streams flow smoothly off the clearing
    if (cx < 0 || cx >= GRID_SIZE || cy < 0 || cy >= GRID_SIZE) return true;
    return grid[cy]?.[cx]?.terrain === 'creek';
  };

  const n = isCreekAt(gx, gy - 1); // local -Z, shape +Y
  const s = isCreekAt(gx, gy + 1); // local +Z, shape -Y
  const e = isCreekAt(gx + 1, gy); // local +X, shape +X
  const w = isCreekAt(gx - 1, gy); // local -X, shape -X
  const edgeMaskKey = `${n ? 1 : 0}${s ? 1 : 0}${e ? 1 : 0}${w ? 1 : 0}`;

  const landDirs: Array<{ dx: number; dz: number }> = [];
  if (!n) landDirs.push({ dx: 0, dz: -1 });
  if (!s) landDirs.push({ dx: 0, dz: 1 });
  if (!e) landDirs.push({ dx: 1, dz: 0 });
  if (!w) landDirs.push({ dx: -1, dz: 0 });

  const center = gridToWorld(gx, gy);
  const wx = center.x;
  const wz = center.z;
  const hw = TILE_SIZE * 0.535;
  const bw = TILE_SIZE * 0.445;
  const rCorner = TILE_SIZE * 0.29;
  const segs = 6;

  // Helper returning wobbled world-consistent bank coordinate along a land-facing edge
  const sampleBankX = (sxSign: number, sy: number) =>
    sxSign * (bw + creekBankWobble(wx + sxSign * bw, wz - sy));
  const sampleBankY = (sySign: number, sx: number) =>
    sySign * (bw + creekBankWobble(wx + sx, wz - sySign * bw));

  const pts: Array<{ x: number; y: number }> = [];
  const pushPt = (x: number, y: number) => {
    const prev = pts[pts.length - 1];
    if (!prev || Math.hypot(prev.x - x, prev.y - y) > 0.004) {
      pts.push({ x, y });
    }
  };
  const pushQuad = (
    p0: { x: number; y: number },
    cp: { x: number; y: number },
    p1: { x: number; y: number },
    steps = 6
  ) => {
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const omt = 1 - t;
      pushPt(
        omt * omt * p0.x + 2 * omt * t * cp.x + t * t * p1.x,
        omt * omt * p0.y + 2 * omt * t * cp.y + t * t * p1.y
      );
    }
  };

  const seConcave = s && e && !isCreekAt(gx + 1, gy + 1);
  const neConcave = e && n && !isCreekAt(gx + 1, gy - 1);
  const nwConcave = n && w && !isCreekAt(gx - 1, gy - 1);
  const swConcave = w && s && !isCreekAt(gx - 1, gy + 1);
  const rConcave = 0.15;

  // Start & end trim along each edge so both convex AND concave corners turn smoothly with zero backtracking
  const sLeftX = !s && !w ? -bw + rCorner : swConcave ? -hw + rConcave : w ? -hw : sampleBankX(-1, -bw);
  const sRightX = !s && !e ? bw - rCorner : seConcave ? hw - rConcave : e ? hw : sampleBankX(1, -bw);
  const eBotY = !e && !s ? -bw + rCorner : seConcave ? -hw + rConcave : s ? -hw : sampleBankY(-1, bw);
  const eTopY = !e && !n ? bw - rCorner : neConcave ? hw - rConcave : n ? hw : sampleBankY(1, bw);
  const nRightX = !n && !e ? bw - rCorner : neConcave ? hw - rConcave : e ? hw : sampleBankX(1, bw);
  const nLeftX = !n && !w ? -bw + rCorner : nwConcave ? -hw + rConcave : w ? -hw : sampleBankX(-1, bw);
  const wTopY = !w && !n ? bw - rCorner : nwConcave ? hw - rConcave : n ? hw : sampleBankY(1, -bw);
  const wBotY = !w && !s ? -bw + rCorner : swConcave ? -hw + rConcave : s ? -hw : sampleBankY(-1, -bw);

  // 1. South edge (left -> right)
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const sx = sLeftX + (sRightX - sLeftX) * t;
    const sy = s ? -hw : sampleBankY(-1, sx);
    pushPt(sx, sy);
  }
  // SE corner
  if (!s && !e) {
    pushQuad(
      { x: sRightX, y: sampleBankY(-1, sRightX) },
      { x: bw * 0.96, y: -bw * 0.96 },
      { x: sampleBankX(1, eBotY), y: eBotY }
    );
  } else if (seConcave) {
    pushQuad(
      { x: sRightX, y: -hw },
      { x: bw * 0.84, y: -bw * 0.84 },
      { x: hw, y: eBotY }
    );
  }

  // 2. East edge (bottom -> top)
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const sy = eBotY + (eTopY - eBotY) * t;
    const sx = e ? hw : sampleBankX(1, sy);
    pushPt(sx, sy);
  }
  // NE corner
  if (!e && !n) {
    pushQuad(
      { x: sampleBankX(1, eTopY), y: eTopY },
      { x: bw * 0.96, y: bw * 0.96 },
      { x: nRightX, y: sampleBankY(1, nRightX) }
    );
  } else if (neConcave) {
    pushQuad(
      { x: hw, y: eTopY },
      { x: bw * 0.84, y: bw * 0.84 },
      { x: nRightX, y: hw }
    );
  }

  // 3. North edge (right -> left)
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const sx = nRightX + (nLeftX - nRightX) * t;
    const sy = n ? hw : sampleBankY(1, sx);
    pushPt(sx, sy);
  }
  // NW corner
  if (!n && !w) {
    pushQuad(
      { x: nLeftX, y: sampleBankY(1, nLeftX) },
      { x: -bw * 0.96, y: bw * 0.96 },
      { x: sampleBankX(-1, wTopY), y: wTopY }
    );
  } else if (nwConcave) {
    pushQuad(
      { x: nLeftX, y: hw },
      { x: -bw * 0.84, y: bw * 0.84 },
      { x: -hw, y: wTopY }
    );
  }

  // 4. West edge (top -> bottom)
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const sy = wTopY + (wBotY - wTopY) * t;
    const sx = w ? -hw : sampleBankX(-1, sy);
    pushPt(sx, sy);
  }
  // SW corner
  if (!w && !s) {
    pushQuad(
      { x: sampleBankX(-1, wBotY), y: wBotY },
      { x: -bw * 0.96, y: -bw * 0.96 },
      { x: sLeftX, y: sampleBankY(-1, sLeftX) }
    );
  } else if (swConcave) {
    pushQuad(
      { x: -hw, y: wBotY },
      { x: -bw * 0.84, y: -bw * 0.84 },
      { x: sLeftX, y: -hw }
    );
  }

  const shape = new THREE.Shape();
  if (pts.length > 2) {
    shape.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i++) {
      shape.lineTo(pts[i].x, pts[i].y);
    }
    shape.closePath();
  }

  const geo = new THREE.ShapeGeometry(shape, 1);
  geo.rotateX(-Math.PI * 0.5);

  // Normalize UVs continuously in world space so ripples flow across connected creek tiles
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const uv = geo.attributes.uv as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const lx = pos.getX(i);
    const lz = pos.getZ(i);
    uv.setXY(i, (wx + lx) / (TILE_SIZE * 1.4) + 0.5, (wz + lz) / (TILE_SIZE * 1.4) + 0.5);
  }
  uv.needsUpdate = true;
  geo.computeVertexNormals();

  return { geo, landDirs, edgeMaskKey };
}

/**
 * Compute the Y rotation for a Timber Bridge at `(gx, gy)` so its deck spans
 * perpendicular to the smoothed creek ribbon tangent (falling back to grid
 * neighbors if no spline samples are available).
 * `buildBridgeProp` spans along local X (`0`) by default.
 */
export function getBridgeRotationY(
  gx: number,
  gy: number,
  grid: TileNode[][] | null | undefined
): number {
  // Align directly with the rendered spline-smoothed river ribbon when available
  const tile = grid?.[gy]?.[gx];
  const samples = grid && tile ? creekSamplesByGrid.get(grid)?.get(tile) : undefined;
  if (samples) {
    const tileWorld = gridToWorld(gx, gy);
    const closest = queryClosestCreekSample(samples, tileWorld.x, tileWorld.z);
    if (closest) {
      const { nx, nz } = closest.sample;
      return Math.atan2(-nz, nx);
    }
  }

  if (!grid) return 0;

  const isCreekAt = (cx: number, cy: number): boolean =>
    isInBounds(cx, cy) && grid[cy]?.[cx]?.terrain === 'creek';
  const isPathAt = (cx: number, cy: number): boolean => {
    if (!isInBounds(cx, cy)) return false;
    const t = grid[cy]?.[cx];
    return Boolean(t && (t.tileId === 'path' || t.tileId === 'fire'));
  };

  const creekEW = (isCreekAt(gx - 1, gy) ? 1 : 0) + (isCreekAt(gx + 1, gy) ? 1 : 0);
  const creekNS = (isCreekAt(gx, gy - 1) ? 1 : 0) + (isCreekAt(gx, gy + 1) ? 1 : 0);

  // Bridge deck spans perpendicular to the creek direction
  if (creekEW > creekNS) return Math.PI * 0.5;
  if (creekNS > creekEW) return 0;

  // On creek bends or isolated creek cells, align with adjacent cobble paths / Fire
  const pathEW = (isPathAt(gx - 1, gy) ? 1 : 0) + (isPathAt(gx + 1, gy) ? 1 : 0);
  const pathNS = (isPathAt(gx, gy - 1) ? 1 : 0) + (isPathAt(gx, gy + 1) ? 1 : 0);
  if (pathNS > pathEW) return Math.PI * 0.5;

  return 0;
}

/** Build a complete handcrafted tile visual group centered at local (0, 0, 0). */
function makeLandmarkBadge(kind: LandmarkKind): THREE.Sprite {
  const canvas = document.createElement('canvas');
  canvas.width = 80;
  canvas.height = 80;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#F8EFDC';
  ctx.strokeStyle = '#49372E';
  ctx.lineWidth = 4;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.arc(40, 40, 34, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  switch (kind) {
    case 'old_watermill':
      ctx.arc(40, 40, 17, 0, Math.PI * 2);
      for (let i = 0; i < 4; i++) {
        const angle = i * Math.PI / 4;
        ctx.moveTo(40 - 18 * Math.cos(angle), 40 - 18 * Math.sin(angle));
        ctx.lineTo(40 + 18 * Math.cos(angle), 40 + 18 * Math.sin(angle));
      }
      break;
    case 'hollow_oak':
      ctx.moveTo(40, 58);
      ctx.lineTo(40, 35);
      ctx.moveTo(31, 52);
      ctx.bezierCurveTo(12, 45, 24, 30, 29, 30);
      ctx.bezierCurveTo(29, 12, 55, 14, 53, 30);
      ctx.bezierCurveTo(70, 38, 61, 52, 49, 52);
      break;
    case 'blackberry_bush':
      for (const [x, y] of [[32, 38], [48, 38], [40, 52]]) {
        ctx.moveTo(x + 8, y);
        ctx.arc(x, y, 8, 0, Math.PI * 2);
      }
      ctx.moveTo(40, 30);
      ctx.quadraticCurveTo(40, 22, 48, 20);
      break;
    case 'sunken_bell':
      ctx.moveTo(23, 52);
      ctx.quadraticCurveTo(30, 47, 30, 36);
      ctx.bezierCurveTo(30, 22, 50, 22, 50, 36);
      ctx.quadraticCurveTo(50, 47, 57, 52);
      ctx.closePath();
      ctx.moveTo(36, 58);
      ctx.lineTo(44, 58);
      break;
    case 'old_bee_house':
      ctx.ellipse(40, 43, 10, 15, 0, 0, Math.PI * 2);
      for (const side of [-1, 1]) {
        ctx.moveTo(40 + side * 8, 37);
        ctx.bezierCurveTo(40 + side * 36, 11, 40 + side * 26, 50, 40 + side * 10, 47);
      }
      ctx.moveTo(31, 43);
      ctx.lineTo(49, 43);
      ctx.moveTo(32, 50);
      ctx.lineTo(48, 50);
      break;
  }
  ctx.stroke();

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const badge = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, depthWrite: false }));
  badge.position.set(0.25, 0.62, 0.42);
  badge.scale.set(0.36, 0.36, 1);
  badge.renderOrder = 13;
  badge.raycast = () => {};
  return badge;
}

export function buildTileMesh(
  shared: PainterlyUniforms,
  tile: TileNode,
  landmark?: LandmarkNode,
  grid?: TileNode[][]
): BuiltTileVisual {
  const group = new THREE.Group();
  group.name = `tile_${tile.gridPos.x}_${tile.gridPos.y}_${tile.tileId}`;
  const animRefs: BuiltTileAnimRefs = {};
  const rng = makeRng(tile.variant + tile.gridPos.x * 0.17 + tile.gridPos.y * 0.31);

  const activeGrid = grid ?? lastBuildGrid;
  const isCreek = tile.terrain === 'creek';
  const topY = isCreek ? 0.03 : Math.max(0.08, tile.elevation || 0.12);
  const bridgeRotY =
    tile.tileId === 'bridge'
      ? getBridgeRotationY(tile.gridPos.x, tile.gridPos.y, activeGrid)
      : 0;

  // 1. Creek shoreline pebbles, fern tufts & bobbing lily pads (raycasting uses mathematical ground plane)
  if (isCreek) {
    // Align mossy bank pebbles, delicate fern tufts & bobbing lily pads to the smooth curved spline
    const tileWorld = gridToWorld(tile.gridPos.x, tile.gridPos.y);
    const samples = activeGrid && creekSamplesByGrid.get(activeGrid)?.get(tile);
    const closest = samples ? queryClosestCreekSample(samples, tileWorld.x, tileWorld.z) : null;

    if (closest) {
      const s = closest.sample;
      const pebbleCount = rng() < 0.45 ? 1 : 0;
      for (let p = 0; p < pebbleCount; p++) {
        const side = rng() < 0.5 ? -1 : 1;
        const along = (rng() - 0.5) * 0.65;
        const lateral = side * (s.halfW + 0.03 + rng() * 0.12);
        const wx = s.x + s.tx * along + s.nx * lateral;
        const wz = s.z + s.tz * along + s.nz * lateral;
        const peb = buildPebble(
          shared,
          0.075 + rng() * 0.045,
          rng() < 0.5 ? '#8B8472' : '#7A8064',
          tile.gridPos.x * 3 + tile.gridPos.y * 7 + p,
          0.011
        );
        peb.position.set(wx - tileWorld.x, topY + 0.008, wz - tileWorld.z);
        peb.rotation.y = rng() * Math.PI * 2;
        peb.raycast = () => {};
        group.add(peb);
      }

      if (tile.tileId !== 'bridge' && rng() > 0.30) {
        const side = rng() > 0.5 ? 1 : -1;
        const along = (rng() - 0.5) * 0.55;
        const lateral = side * (s.halfW + 0.14 + rng() * 0.12);
        const wx = s.x + s.tx * along + s.nx * lateral;
        const wz = s.z + s.tz * along + s.nz * lateral;
        const bankPlant = buildGrassClump(shared, rng);
        bankPlant.rotation.y = rng() * Math.PI * 2;
        bankPlant.position.set(wx - tileWorld.x, topY + 0.008, wz - tileWorld.z);
        group.add(bankPlant);
      }

      // Charming lily pads & blossoms gently bobbing inside the smooth curved channel
      const lilyPads: THREE.Object3D[] = [];
      const padCount = tile.tileId === 'bridge' ? 1 : rng() > 0.35 ? 2 : 1;
      for (let i = 0; i < padCount; i++) {
        const pad = buildLilyPad(shared, rng, i === 0 && rng() > 0.45);
        const along = tile.tileId === 'bridge' ? 0.34 * (rng() > 0.5 ? 1 : -1) : (rng() - 0.5) * 0.48;
        const lateral = (rng() - 0.5) * (s.halfW * 0.95);
        const wx = s.x + s.tx * along + s.nx * lateral;
        const wz = s.z + s.tz * along + s.nz * lateral;
        pad.position.set(wx - tileWorld.x, topY + 0.016, wz - tileWorld.z);
        pad.userData.baseY = topY + 0.016;
        pad.userData.phase = rng() * Math.PI * 2;
        group.add(pad);
        lilyPads.push(pad);
      }
      animRefs.lilyPads = lilyPads;
    }
  }

  // 2. Hit group holds all props / landmarks resting at `topY`
  const hitGroup = new THREE.Group();
  hitGroup.position.y = topY;
  hitGroup.name = 'hit_group';
  group.add(hitGroup);
  animRefs.hitGroup = hitGroup;

  const landmarkId = tile.landmarkId ?? landmark?.landmarkId;
  if (landmarkId === 'old_watermill') {
    hitGroup.add(attachHeroGlb('old_watermill', buildOldWatermillLandmark(shared, animRefs), shared, animRefs));
  } else if (landmarkId === 'hollow_oak') {
    hitGroup.add(attachHeroGlb('hollow_oak', buildHollowOakLandmark(shared, animRefs, rng), shared, animRefs));
  } else if (landmarkId === 'blackberry_bush') {
    hitGroup.add(attachHeroGlb('blackberry_bush', buildBlackberryBushLandmark(shared, animRefs, rng), shared, animRefs));
  } else if (landmarkId === 'sunken_bell') {
    hitGroup.add(attachHeroGlb('sunken_bell', buildSunkenBellLandmark(shared, animRefs, rng), shared, animRefs));
  } else if (landmarkId === 'old_bee_house') {
    hitGroup.add(attachHeroGlb('old_bee_house', buildOldBeeHouseLandmark(shared, animRefs, rng), shared, animRefs));
  } else {
    switch (tile.tileId) {
      case 'fire': {
        const fire = attachHeroGlb('fire', buildFireProp(shared, animRefs), shared, animRefs);
        addFireLinkPost(fire, shared);
        fire.position.set(FIRE_PROP_OFFSET.x, 0, FIRE_PROP_OFFSET.z);
        hitGroup.add(fire);
        break;
      }
      case 'path':
        hitGroup.add(buildPathProp(shared, tile, activeGrid, animRefs));
        break;
      case 'bridge': {
        const bridge = buildBridgeProp(shared);
        bridge.rotation.y = bridgeRotY;
        hitGroup.add(bridge);
        break;
      }
      case 'lantern':
        hitGroup.add(attachHeroGlb('lantern', buildLanternProp(shared, animRefs), shared, animRefs));
        break;
      case 'acorn_tower':
        hitGroup.add(attachHeroGlb('acorn_tower', buildAcornTowerProp(shared, animRefs), shared, animRefs));
        break;
      case 'berry_patch':
        hitGroup.add(attachHeroGlb('berry_patch', buildBerryPatchProp(shared, rng), shared, animRefs));
        break;
      case 'beehive': {
        const hive = new THREE.Group();
        const postMat = getSharedTileMat(shared, {
          color: '#7A4F2C',
          map: getWoodTexture(),
          uvScale: [1.5, 1.0],
          inkBias: 0.05,
          normalScale: 0.18,
          roughness: 0.9,
        });
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, 0.14, 7), postMat);
        post.position.y = 0.07;
        hive.add(post);
        const skepMat = getSharedTileMat(shared, {
          color: '#E0AA42',
          map: getThatchTexture(),
          uvScale: [2.2, 1.4],
          inkBias: 0.05,
          normalScale: 0.18,
          roughness: 0.78,
        });
        const skepDarkMat = getSharedTileMat(shared, {
          color: '#CDB06E',
          map: getThatchTexture(),
          uvScale: [2.0, 1.2],
          inkBias: 0.05,
          normalScale: 0.18,
          roughness: 0.82,
        });
        const skepColors = [0.22, 0.18, 0.13];
        skepColors.forEach((r, idx) => {
          const ring = new THREE.Mesh(
            new THREE.CylinderGeometry(r * 0.86, r, 0.12, 9),
            idx % 2 === 0 ? skepMat : skepDarkMat,
          );
          ring.position.y = 0.18 + idx * 0.11;
          ring.castShadow = true;
          hive.add(ring);
        });
        const hole = new THREE.Mesh(
          new THREE.SphereGeometry(0.045, 7, 7),
          getSharedTileMat(shared, { color: '#2B1D14', alwaysLit: true }),
        );
        hole.position.set(0, 0.24, 0.19);
        hive.add(hole);
        hitGroup.add(attachHeroGlb('beehive', hive, shared, animRefs));
        break;
      }
      case 'meadow':
      default:
        if (!isCreek) {
          const roll = rng();
          // Growth keeps to the corners, so an empty tile still reads as empty
          const plant = roll < 0.20 ? buildGrassClump(shared, rng)
            : roll < 0.30 ? buildPlantCard(shared, 'flower', 0.27 + rng() * 0.06, rng)
              : roll < 0.38 ? buildPlantCard(shared, 'fern', 0.30 + rng() * 0.08, rng, '#D5DAB0')
                : null;
          if (plant) {
            const corner = Math.floor(rng() * 4);
            const px = (corner % 2 ? 1 : -1) * (0.28 + rng() * 0.12);
            const pz = (corner > 1 ? 1 : -1) * (0.28 + rng() * 0.12);
            const w = gridToWorld(tile.gridPos.x, tile.gridPos.y);
            plant.position.set(px, groundHeightAt(w.x + px, w.z + pz) - topY - 0.01, pz);
            hitGroup.add(plant);
          }
        }
        break;
    }
  }

  if (landmarkId) {
    const badge = makeLandmarkBadge(landmarkId);
    badge.visible = !landmark?.isLit;
    hitGroup.add(badge);
    animRefs.landmarkBadge = badge;
  }
  return { group, animRefs };
}

function attachHeroGlb(
  assetId:
    | 'fire'
    | 'lantern'
    | 'acorn_tower'
    | 'berry_patch'
    | 'old_watermill'
    | 'beehive'
    | 'sunken_bell'
    | 'hollow_oak'
    | 'blackberry_bush'
    | 'old_bee_house',
  fallback: THREE.Group,
  shared: PainterlyUniforms,
  animRefs: BuiltTileAnimRefs
): THREE.Group {
  const holder = new THREE.Group();
  holder.add(fallback);
  for (const halo of animRefs.glowHalos ?? []) holder.add(halo);
  for (const bee of animRefs.bees ?? []) holder.add(bee);

  const cached = getCachedSockets(assetId);
  if (cached?.smoke) {
    animRefs.smokeAnchor = cached.smoke.clone();
  }

  attachGlbAsset(assetId, holder, shared, {
    fallbackGroup: fallback,
    emissiveMat: animRefs.lanternGlowMat,
    scale: 1.0,
    shareMaterials: assetId !== 'fire',
    onAttached: ({ sockets, animNodes, materials }) => {
      if (sockets.smoke) {
        if (animRefs.smokeAnchor) animRefs.smokeAnchor.copy(sockets.smoke);
        else animRefs.smokeAnchor = sockets.smoke.clone();
      }
      if (assetId === 'fire') {
        const rimColors = { BrickA: '#785347', BrickB: '#926B54' } as const;
        for (const mat of materials) {
          const key = mat.userData.paletteKey as keyof typeof rimColors;
          if (rimColors[key]) mat.uniforms.uBaseColor.value.copy(toSrgbColor(rimColors[key]));
        }
        if (animNodes.ANIM_flame) {
          animRefs.flameGroup = animNodes.ANIM_flame;
          animRefs.fireFlameScale = new THREE.Vector3(1.16, 1.64, 1.16);
        }
        if (sockets.halo_fire) {
          const halo = animRefs.fireGlowHalo ?? makeGlowHaloSprite(1.35, 0.28, '#FFB85C');
          halo.position.copy(sockets.halo_fire);
          if (!halo.parent) {
            holder.add(halo);
            animRefs.fireGlowHalo = halo;
          }
        }
      } else if (assetId === 'lantern') {
        // Keep the sculpted GLB post visible whether lit or putOut; glow/halos toggle via state
        animRefs.litOverlay = undefined;
        animRefs.putOutOverlay = undefined;
        if (animNodes.ANIM_lantern) {
          animRefs.lanternPivot = animNodes.ANIM_lantern;
        }
        if (sockets.halo_lamp) {
          const halo = animRefs.glowHalos?.[0] ?? makeGlowHaloSprite(0.95, 0.24, '#FFB85C');
          halo.position.copy(sockets.halo_lamp);
          if (!halo.parent) {
            holder.add(halo);
            animRefs.glowHalos = [halo];
          }
        }
      } else if (assetId === 'acorn_tower') {
        if (animNodes.ANIM_bell) {
          animRefs.bellPivot = animNodes.ANIM_bell;
        }
        if (sockets.halo_bell && animRefs.glowHalos?.[0]) {
          animRefs.glowHalos[0].position.copy(sockets.halo_bell);
        }
      } else if (assetId === 'old_watermill') {
        if (animNodes.ANIM_wheel) {
          animRefs.waterwheel = animNodes.ANIM_wheel;
        }
        if (sockets.halo_door && animRefs.glowHalos?.[0]) {
          animRefs.glowHalos[0].position.copy(sockets.halo_door);
        }
      } else if (assetId === 'sunken_bell') {
        if (animNodes.ANIM_bell) {
          animRefs.bellPivot = animNodes.ANIM_bell;
        }
        if (sockets.halo_shrine && animRefs.glowHalos?.[0]) {
          animRefs.glowHalos[0].position.copy(sockets.halo_shrine);
        }
      } else if (assetId === 'hollow_oak') {
        if (animNodes.ANIM_canopy) {
          animRefs.canopy = animNodes.ANIM_canopy;
        }
        if (sockets.halo_oak && animRefs.glowHalos?.[0]) {
          animRefs.glowHalos[0].position.copy(sockets.halo_oak);
        }
      } else if (assetId === 'blackberry_bush') {
        if (animNodes.ANIM_canopy) {
          animRefs.canopy = animNodes.ANIM_canopy;
        }
        if (sockets.halo_thicket) {
          const halo = animRefs.glowHalos?.[0] ?? makeGlowHaloSprite(0.95, 0.24, '#D64572');
          halo.position.copy(sockets.halo_thicket);
          if (!halo.parent) {
            holder.add(halo);
            animRefs.glowHalos = [halo];
          }
        }
      } else if (assetId === 'old_bee_house') {
        if (sockets.halo_apiary && animRefs.glowHalos?.[0]) {
          animRefs.glowHalos[0].position.copy(sockets.halo_apiary);
        }
      }
    },
  });

  return holder;
}

/** Update continuous animations & lit/putOut states for a tile visual. */
export function updateTileVisualState(
  visual: BuiltTileVisual,
  tile: TileNode,
  landmark: LandmarkNode | undefined,
  time: number,
  nightFactor: number
): void {
  const { animRefs } = visual;
  const isLandmarkLit = Boolean(landmark?.isLit);
  const dt = Math.max(0, Math.min(0.1, time - (animRefs.lastVisualTime ?? time)));
  animRefs.lastVisualTime = time;
  if (isLandmarkLit && animRefs.landmarkWasLit === false) animRefs.landmarkWake = time;
  animRefs.landmarkWasLit = isLandmarkLit;
  const wakeAge = time - (animRefs.landmarkWake ?? -10);
  const wake = isLandmarkLit ? Math.max(0, 1 - wakeAge / 1.25) : 0;

  if (animRefs.landmarkBadge) animRefs.landmarkBadge.visible = !isLandmarkLit;
  animRefs.syncPath?.();

  if (animRefs.litOverlay) {
    animRefs.litOverlay.visible = !tile.isPutOut;
  }
  if (animRefs.putOutOverlay) {
    animRefs.putOutOverlay.visible = tile.isPutOut;
  }

  if (animRefs.waterwheel) {
    const speed = isLandmarkLit ? THREE.MathUtils.lerp(0.28, 1.9, 1 - wake) : 0;
    animRefs.waterwheel.rotateX(speed * dt);
  }

  const bellNode = animRefs.bellPivot ?? animRefs.bell;
  if (bellNode) {
    const active = tile.isConnectedToFire || isLandmarkLit;
    const amp = active ? 0.16 : 0.05;
    const freq = active ? 2.4 : 1.1;
    bellNode.rotation.z = Math.sin(time * freq + tile.gridPos.x) * amp;
    bellNode.rotation.x = Math.cos(time * (freq * 0.7) + tile.gridPos.y) * amp * 0.4;
  }

  if (animRefs.lanternPivot) {
    const lit = !tile.isPutOut;
    if (lit && animRefs.lanternWasLit === false) animRefs.lanternRelitAt = time;
    animRefs.lanternWasLit = lit;
    const phase = tile.gridPos.x * 1.3 + tile.gridPos.y * 0.9;
    const age = time - (animRefs.lanternRelitAt ?? -10);
    const swing = lit && age < 1.55 ? Math.sin(age * 10) * Math.exp(-age * 3.1) * 0.38 : 0;
    const amp = lit ? 0.042 : 0.019;
    animRefs.lanternPivot.rotation.z = Math.sin(time * 1.65 + phase) * amp + swing;
    animRefs.lanternPivot.rotation.x = Math.cos(time * 1.15 + phase) * amp * 0.45;
  }

  if (animRefs.bees && animRefs.bees.length > 0) {
    for (const bee of animRefs.bees) {
      bee.visible = isLandmarkLit;
      if (!isLandmarkLit) continue;
      const p = (bee.userData.phase as number) ?? 0;
      const r = (bee.userData.radius as number) ?? 0.28;
      const h = (bee.userData.height as number) ?? 0.42;
      const ang = time * 2.1 + p;
      const flightRadius = r * (1 - 0.65 * wake);
      bee.position.set(Math.cos(ang) * flightRadius, h - 0.16 * wake + Math.sin(time * 5.2 + p) * 0.07, Math.sin(ang) * flightRadius * 0.85);
    }
  }

  if (animRefs.flameGroup && animRefs.fireFlameScale) {
    const base = animRefs.fireFlameScale;
    const flicker = 0.92 + Math.sin(time * 9.5) * 0.09 + Math.sin(time * 16.2 + 1.3) * 0.05;
    animRefs.flameGroup.scale.set(
      base.x * (0.95 + Math.sin(time * 7.3) * 0.06),
      base.y * flicker,
      base.z * (0.95 + Math.cos(time * 8.1) * 0.05)
    );
    animRefs.flameGroup.rotation.z = Math.sin(time * 5.8) * 0.07;
  }

  if (animRefs.lanternGlowMat) {
    const flicker = 0.94 + Math.sin(time * 6.8 + tile.gridPos.x * 2.1 + tile.gridPos.y * 1.7) * 0.06;
    if (tile.landmarkId === 'blackberry_bush') {
      const target = isLandmarkLit ? 0.58 + nightFactor * 0.25 : 0.04;
      animRefs.lanternGlowMat.uniforms.uEmissiveStrength.value = target * flicker;
      animRefs.lanternGlowMat.uniforms.uBaseColor.value.setRGB(
        isLandmarkLit ? 0.85 : 0.52,
        isLandmarkLit ? 0.24 : 0.22,
        isLandmarkLit ? 0.44 : 0.34,
        THREE.LinearSRGBColorSpace
      );
    } else if (
      tile.landmarkId === 'old_watermill' ||
      tile.landmarkId === 'hollow_oak' ||
      tile.landmarkId === 'sunken_bell' ||
      tile.landmarkId === 'old_bee_house'
    ) {
      const target = isLandmarkLit ? 0.85 + nightFactor * 0.35 : 0.0;
      animRefs.lanternGlowMat.uniforms.uEmissiveStrength.value = target * flicker;
      if (tile.landmarkId === 'old_watermill' || tile.landmarkId === 'hollow_oak') {
        if (isLandmarkLit) {
          animRefs.lanternGlowMat.uniforms.uBaseColor.value.setRGB(1.0, 0.94, 0.78, THREE.LinearSRGBColorSpace);
        } else {
          animRefs.lanternGlowMat.uniforms.uBaseColor.value.setRGB(0.38, 0.4, 0.46, THREE.LinearSRGBColorSpace);
        }
      }
    } else if (tile.tileId === 'lantern') {
      const lit = !tile.isPutOut;
      animRefs.lanternGlowMat.uniforms.uEmissiveStrength.value = lit
        ? (0.95 + nightFactor * 0.42) * flicker
        : 0.0;
    } else if (tile.tileId === 'acorn_tower') {
      const active = tile.isConnectedToFire;
      animRefs.lanternGlowMat.uniforms.uEmissiveStrength.value = active
        ? (0.85 + nightFactor * 0.38) * flicker
        : 0.06;
    } else if (tile.tileId === 'fire') {
      animRefs.lanternGlowMat.uniforms.uEmissiveStrength.value = (0.92 + nightFactor * 0.4) * flicker;
    }
  }

  if (animRefs.acornTowerRing) {
    const active = tile.isConnectedToFire;
    animRefs.acornTowerRing.visible = active;
    if (active) {
      const s = 0.98 + Math.sin(time * 3.1 + tile.gridPos.x) * 0.04;
      animRefs.acornTowerRing.scale.set(s, 1, s);
    }
  }

  if (animRefs.canopy) {
    const sway = isLandmarkLit ? 0.024 : 0.006;
    animRefs.canopy.rotation.z = Math.sin(time * 1.15 + tile.gridPos.x * 0.9) * sway + Math.sin(wakeAge * 14) * wake * 0.10;
    animRefs.canopy.rotation.x = Math.cos(time * 0.95 + tile.gridPos.y * 0.9) * sway * 0.8;
  }

  if (animRefs.lilyPads) {
    for (const pad of animRefs.lilyPads) {
      const baseY = (pad.userData.baseY as number) ?? 0.04;
      const phase = (pad.userData.phase as number) ?? 0;
      pad.position.y = baseY + Math.sin(time * 1.9 + phase) * 0.008;
      pad.rotation.z = Math.sin(time * 1.4 + phase) * 0.035;
    }
  }

  if (animRefs.glowHalos && animRefs.glowHalos.length > 0) {
    const flicker = 0.93 + Math.sin(time * 7.1 + tile.gridPos.x * 1.7 + tile.gridPos.y * 2.3) * 0.07;
    let litFactor = 0.0;
    if (tile.tileId === 'fire') {
      litFactor = 1.0;
    } else if (tile.tileId === 'lantern') {
      litFactor = tile.isPutOut ? 0.0 : 1.0;
    } else if (tile.tileId === 'acorn_tower') {
      litFactor = tile.isConnectedToFire ? 0.85 : 0.0;
    } else if (
      tile.landmarkId === 'old_watermill' ||
      tile.landmarkId === 'hollow_oak' ||
      tile.landmarkId === 'blackberry_bush' ||
      tile.landmarkId === 'sunken_bell' ||
      tile.landmarkId === 'old_bee_house'
    ) {
      litFactor = isLandmarkLit ? 1.0 : 0.0;
    }
    const nightBoost = 0.22 + nightFactor * 0.78;
    const strength = litFactor * nightBoost * flicker;
    for (const halo of animRefs.glowHalos) {
      halo.visible = strength > 0.02;
      if (!halo.visible) continue;
      const baseOp = (halo.userData.baseOpacity as number) ?? 0.35;
      const baseSc = (halo.userData.baseScale as number) ?? 0.8;
      (halo.material as THREE.SpriteMaterial).opacity = baseOp * strength;
      const sc = baseSc * (0.78 + nightFactor * 0.32) * (0.96 + flicker * 0.04);
      halo.scale.set(sc, sc, 1);
    }
  }
}

export type ProceduralTreeKind = 'oak' | 'pine' | 'birch' | 'fern_bramble';

/** Build an isolated preview copy of the current procedural foliage builders for the Asset Studio. */
export function createProceduralTreePreview(
  kind: ProceduralTreeKind,
  shared: PainterlyUniforms,
  seed = 1337,
  scale = 1.0
): THREE.Group {
  let state = seed >>> 0;
  const rng = () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
  if (kind === 'pine') return buildPineTree(shared, rng, scale);
  if (kind === 'birch') return buildBirchClump(shared, rng, scale);
  if (kind === 'fern_bramble') return buildFernBrambleClump(shared, rng, scale);
  return buildOakTree(shared, rng, scale, rng() > 0.5 ? '#877057' : '#735E49');
}

/** Safely dispose geometries, non-shared materials, and unique maps (including owned splat CanvasTextures). */
export function disposeObject3D(obj: THREE.Object3D): void {
  const disposedGeos = new Set<THREE.BufferGeometry>();
  obj.traverse((child) => {
    const meshLike = child as THREE.Mesh | THREE.LineSegments;
    if (meshLike.geometry && !child.userData.sharedGeometry && !disposedGeos.has(meshLike.geometry)) {
      disposedGeos.add(meshLike.geometry);
      meshLike.geometry.dispose();
    }
    const mat = (meshLike as { material?: THREE.Material | THREE.Material[] }).material;
    if (!mat) return;
    const list = Array.isArray(mat) ? mat : [mat];
    for (const m of list) {
      if (!m.userData?.sharedMaterial && !m.userData?.isOutlineShared) {
        const mapped = m as THREE.Material & { map?: THREE.Texture | null };
        if (
          mapped.map &&
          !mapped.map.userData?.sharedTexture &&
          !m.userData?.sharedTexture &&
          !child.userData?.sharedTexture
        ) {
          mapped.map.dispose();
        }
        const shaderMat = m as THREE.ShaderMaterial;
        const uMap = shaderMat.uniforms?.uMap?.value as THREE.Texture | null | undefined;
        if (
          uMap &&
          uMap.userData?.ownedByObject &&
          !uMap.userData?.sharedTexture &&
          !m.userData?.sharedTexture &&
          !child.userData?.sharedTexture
        ) {
          uMap.dispose();
        }
        m.dispose();
      }
    }
  });
}
