import { LAND_GLSL, landUniforms } from '../groundWash';
import { createGroundMaterial } from '../shaders/groundShader';
import { LIGHT_GLSL, PAINT_GLSL, WIND_GLSL, colourFrom, paintUniforms } from '../shaders/paint';
import { createFlames } from '../fireWash';
import { LAMP_HOOK, TREE_VARIANTS, buildingVariant, createBees, createTree } from '../storybookTrees';
import { cliffHeightAt, cliffVersion } from '../painterlyCliffs';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {
  GRID_SIZE,
  FIRE_POS,
  PALETTE,
  TILE_SIZE,
  gridToWorld,
  isInBounds,
} from '../../game/constants';
import type { GridPos, TileNode } from '../../game/types';
import { FIRE_PROP_OFFSET, PATH_SIDES, getPathLinks, getVillageFootpaths } from '../villageLayout';
import { drawFind, placeDrawings } from '../woodlandDrawings';
import { buildMistyWoods } from '../mistyWoods';
import { buildLilyPad } from '../lilyPads';
import { createRiverMaterial } from '../riverWash';
import { drawFernFrond, drawFlowers, drawGrassTuft, paintMeadowWashes } from '../meadowPainting';
import { traceWaterLayout, type CreekPath } from '../waterLayout';
import { attachGlbAsset, getCachedSockets } from './glbLoader';
import {
  addInkOutline,
  createFlatInkEdges,
  createPainterlyMaterial,
  toSrgbColor,
  type PainterlyMaterialOptions,
  type PainterlyUniforms,
} from '../shaders/painterlyShader';
import {
  getCobbleTexture, getGlowHaloTexture,
} from '../textures';

export interface BuiltTileAnimRefs {
  lanternPivot?: THREE.Object3D;
  flameGroup?: THREE.Object3D;
  lanternBulb?: THREE.Mesh;
  lanternGlowMat?: THREE.ShaderMaterial;
  lilyPads?: THREE.Object3D[];
  hitGroup?: THREE.Object3D;
  syncPath?: (route: readonly GridPos[]) => void;
  smokeAnchor?: THREE.Vector3;
  glowHalos?: THREE.Sprite[];
  fireGlowHalo?: THREE.Sprite;
  fireFlameScale?: THREE.Vector3;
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
let cachedFernClusterTex: THREE.CanvasTexture | null = null;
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

type BotanicalKind = 'fern' | 'grass' | 'flower' | 'reed';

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
    opts.isFoliage ? 1 : 0,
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

// Light-reactive alpha-cutout shader for foliage sprigs (matches the wet-edge folio look)
const SPRIG_VERTEX_SHADER = /* glsl */ `
uniform float uTime;
${LIGHT_GLSL}${WIND_GLSL}
varying vec2 vUv;
varying vec3 vWorldPos;

void main() {
  mat4 worldMat = modelMatrix;
#ifdef USE_INSTANCING
  worldMat = modelMatrix * instanceMatrix;
#endif
  vec4 wp = worldMat * vec4(position, 1.0);
  // Its foot holds still and its tip leans furthest, dipping a little as it goes
  vec2 foot = (worldMat * vec4(0.0, 0.0, 0.0, 1.0)).xz;
  float lean = windAt(foot) * stirs(lightAt(foot).r) * uv.y * uv.y;
  wp.xz += WIND * lean * 0.055;
  wp.y -= lean * 0.010;
  vWorldPos = wp.xyz;
  vUv = uv;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const SPRIG_FRAGMENT_SHADER = /* glsl */ `
${PAINT_GLSL}
uniform sampler2D uMap;
uniform vec3 uTint;
uniform vec3 uSketchTint;
uniform vec3 uSeasonFoliage;

varying vec2 vUv;
varying vec3 vWorldPos;

void main() {
  vec4 tex = texture2D(uMap, vUv);
#ifdef PREMULTIPLIED
  // Clear texels hold no colour, so small far-off tufts would otherwise fade to black
  // and their shape is taken from a sharper picture, or each would blur into a square
  if (texture2D(uMap, vUv, -1.5).a < 0.35 || tex.a < 0.02) discard;
  tex.rgb /= tex.a;
#else
  if (tex.a < 0.45) discard;
#endif

  vec4 lm = lightAt(vWorldPos.xz);
  float rawPaint = lm.r;
  float colorFactor = smoothstep(${colourFrom('sprig')}, rawPaint);
  float amberBounce = min(amberOf(lm), 1.0);
  float wetRipple = lm.b;

  // Preserve crisp dark walnut-sepia ink outlines in both unlit & lit states
  float luma = dot(tex.rgb, vec3(0.299, 0.587, 0.114));
  float inkMask = 1.0 - smoothstep(0.16, 0.36, luma);
  vec3 inkBrown = vec3(0.1843, 0.1255, 0.0941); // crisp dip-pen walnut
  vec3 inkGraphite = vec3(0.3020, 0.2510, 0.2157); // warm sepia-graphite outline

  // Vertical gouache pigment pooling (brighter sunlit tips, deeper cool-sage bases)
  float tipLift = smoothstep(0.08, 0.92, vUv.y);
  // Low growth belongs to the ground: it keeps its own green and stays quiet on the unlit map
  vec3 leafPigment = mix(tex.rgb * uTint, uSeasonFoliage * (0.42 + luma), 0.08) * 1.08;
#ifdef PREMULTIPLIED
  // In the light the pen line dissolves into the leaf
  vec4 wet = texture2D(uMap, vUv, 2.4);
  leafPigment = mix(leafPigment, wet.rgb / max(wet.a, 0.05) * uTint * 1.08, smoothstep(0.02, 0.14, dot(wet.rgb / max(wet.a, 0.05), vec3(0.299, 0.587, 0.114)) - luma) * 0.85);
#endif
  vec3 paintedLeaf = leafPigment * mix(0.86, 1.09, tipLift);

  // Unlit sketch leaf: soft monochrome wash tint with gentle top-to-bottom wash variation
  float shade = mix(0.86, 1.05, smoothstep(0.22, 0.78, luma)) * mix(0.93, 1.04, tipLift);
  vec3 sketchLeaf = mix(uParchment * 0.95, uSketchTint, 0.48) * shade;

  float localNight = nightAt(vWorldPos.xz);
  vec3 dayCol = mix(sketchLeaf, paintedLeaf, colorFactor);
  // Translucent ochre/teal wet-on-wet bleed tint on foliage standing right at the wash boundary
  float sprigBleed = smoothstep(0.06, 0.28, rawPaint) * (1.0 - smoothstep(0.32, 0.56, rawPaint));
  float tealSide = fract(sin(dot(floor(vWorldPos.xz * 1.4), vec2(12.9898, 78.233))) * 43758.5453);
  vec3 bleedTint = mix(vec3(0.76, 0.78, 0.48), vec3(0.30, 0.66, 0.72), smoothstep(0.35, 0.75, tealSide));
  dayCol = mix(dayCol, bleedTint, sprigBleed * 0.38);
  vec3 nightUnlit = uTwilight * 1.72;
  inkMask *= 1.0 - 0.66 * localNight * (1.0 - colorFactor);
  vec3 amberGlow = vec3(1.0, 0.7216, 0.3608);
  vec3 nightLit = paintedLeaf * 0.9 + amberGlow * amberBounce * 0.28;
  vec3 nightCol = mix(nightUnlit, nightLit, colorFactor);
  nightCol = mix(nightCol, vec3(0.18, 0.38, 0.46), sprigBleed * 0.22);

  vec3 col = mix(dayCol, nightCol, localNight);
  col += mix(vec3(0.95, 0.82, 0.58), vec3(1.0, 0.78, 0.42), localNight) * wetRipple * 0.22;
  vec3 activeInk = mix(mix(inkBrown, inkGraphite, 0.55), inkGraphite, colorFactor * 0.7);
  vec3 nightInk = mix(vec3(0.16, 0.15, 0.24), activeInk, colorFactor);
  // Heavy pen leaf outlines on the bare map, light accent strokes once painted
  float inkStrength = mix(0.74, 0.05, colorFactor);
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
  return kind === 'fern' ? getFernClusterTexture() : getMeadowPlantTexture(kind);
}

function getSharedSprigMat(
  shared: PainterlyUniforms,
  tintHex: string,
  kind: BotanicalKind
): THREE.ShaderMaterial {
  ensureSharedCacheScope(shared);
  const key = `${kind}|${tintHex}`;
  const cached = sprigMatCache.get(key);
  if (cached) return cached;

  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uMap: { value: getBotanicalTexture(kind) },
      uTint: { value: toSrgbColor(tintHex) },
      uSketchTint: { value: toSrgbColor(kind === 'fern' ? '#CED3C0' : '#DCD5C8') },
      ...paintUniforms(shared),
      uSeasonFoliage: shared.uSeasonFoliage,
    },
    vertexShader: SPRIG_VERTEX_SHADER,
    fragmentShader: SPRIG_FRAGMENT_SHADER,
    side: THREE.DoubleSide,
    defines: {
      ...(kind === 'fern' ? {} : { PREMULTIPLIED: 1 }),
    },
    // Small plants skip depth, so the finishing pass doesn't ink round each blade a second time
    depthWrite: false,
    transparent: false,
  });
  mat.userData.sharedMaterial = true;
  mat.userData.sharedTexture = true;
  sprigMatCache.set(key, mat);
  return mat;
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

let sharedPlantCardGeo: THREE.PlaneGeometry | null = null;
function getSharedPlantCardGeo(): THREE.PlaneGeometry {
  if (!sharedPlantCardGeo) {
    sharedPlantCardGeo = new THREE.PlaneGeometry(1, 1);
    sharedPlantCardGeo.translate(0, 0.46, 0);
  }
  return sharedPlantCardGeo;
}

/** One upright card turned to the fixed diagonal camera and leaning back a little to meet it. */
function buildPlantCard(
  shared: PainterlyUniforms,
  kind: 'grass' | 'flower' | 'reed' | 'fern',
  size: number,
  rng: () => number,
  tint = '#E8E8D0'
): THREE.Group {
  const card = new THREE.Mesh(getSharedPlantCardGeo(), getSharedSprigMat(shared, tint, kind));
  card.renderOrder = 1;
  card.rotation.set(-0.34, Math.PI / 4 + (rng() - 0.5) * 0.3, 0, 'YXZ');
  card.scale.set(rng() > 0.5 ? -size : size, size, 1);
  card.raycast = () => {};
  card.userData.sharedGeometry = true;
  card.userData.sharedTexture = true;
  card.userData.noShadowCaster = true;
  card.userData.batchKey = `sprig:${kind}:${tint}`;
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

function buildGrassClump(shared: PainterlyUniforms, rng: () => number): THREE.Group {
  return buildPlantCard(shared, 'grass', 0.30 + rng() * 0.09, rng, '#E4E2C6');
}

// ---------------------------------------------------------------------------
// Grounded Storytelling Sketch Vignettes
// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------
// Continuous Painted Paper Canvas Terrain (1024x1024 Illustrated Field Folio Map)
// ---------------------------------------------------------------------------

interface ExitRay {
  x: number;
  z: number;
  dx: number;
  dz: number;
}

/** Where the river leaves the board, and which way it heads. */
function creekExits(grid: TileNode[][]): ExitRay[] {
  const creeks: ExitRay[] = [];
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
      }
    }
  }

  return creeks;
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

/** Small finds at the corners of open tiles, clear of water, ledges and the Fire. */
function paintFinds(ctx: CanvasRenderingContext2D, grid: TileNode[][], creekSamples: CreekSplineSample[]): void {
  const half = GRID_SIZE * 0.5;
  const fire = grid.flat().find((t) => t.tileId === 'fire')?.gridPos ?? FIRE_POS;
  const lie = creekSamples.reduce((sum, s) => sum + s.x * 3.1 + s.z * 7.7, 11 + fire.x * 5 + fire.y * 13);
  const rng = makeRng((Math.abs(lie) % 97) / 97);
  const corners: Array<{ x: number; z: number }> = [];
  for (let gy = 1; gy < GRID_SIZE; gy++) for (let gx = 1; gx < GRID_SIZE; gx++) {
    const around = [grid[gy][gx], grid[gy - 1][gx], grid[gy][gx - 1], grid[gy - 1][gx - 1]];
    if (around.some((t) => t.isCliff || t.terrain === 'creek')) continue;
    if (Math.hypot(gx - 0.5 - fire.x, gy - 0.5 - fire.y) < 2.2) continue;
    const at = { x: gx - half, z: gy - half };
    const creek = queryClosestCreekSample(creekSamples, at.x, at.z);
    if (creek && creek.dist < creek.sample.halfW + 0.45) continue;
    corners.push(at);
  }
  for (const { x, z, kind } of placeDrawings(rng, corners, 16)) {
    ctx.save();
    ctx.translate(x, z);
    ctx.rotate(-Math.PI / 4);
    ctx.scale(1, 1.3);
    drawFind(ctx, rng, kind);
    ctx.restore();
  }
}

/** Heights of the terrain mesh as built, so flat paintings and small plants can sit exactly on it. */
const GROUND_CELLS = 48;
const GROUND_STEP = 58 / GROUND_CELLS;
const WATER_Y = 0.036;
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

/** Top of whatever is drawn here: ground, ledge or water. Flat paint laid on this never sinks into the land. */
export function landHeightAt(x: number, z: number): number {
  return Math.max(groundHeightAt(x, z), cliffHeightAt(x, z), WATER_Y);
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
  creekSamples: CreekSplineSample[],
  clearing = false
): THREE.CanvasTexture {
  const S = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = clearing ? 1024 : 512;
  const ctx = canvas.getContext('2d')!;
  const boardEdge = GRID_SIZE * 0.5;
  if (clearing) {
    const zoom = (canvas.width / (CLEARING_HALF * 2)) / (S / worldSize);
    const corner = (0.5 - CLEARING_HALF / worldSize) * S;
    ctx.scale(zoom, zoom);
    ctx.translate(-corner, -corner);
  } else {
    ctx.scale(canvas.width / S, canvas.height / S);
  }
  const rng = makeRng(0.314159);

  const toPx = (wx: number, wz: number) => ({
    x: ((wx + worldSize * 0.5) / worldSize) * S,
    y: ((wz + worldSize * 0.5) / worldSize) * S,
  });
  const pxPerUnit = S / worldSize;
  // The board's sheet is this picture enlarged, so its pen needs a finer nib
  const nib = clearing ? 0.3 : 1;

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
    paintBloom(Math.cos(a) * rad, Math.sin(a) * rad, 1.9 + rng() * 2.0, 'rgba(150, 168, 92, 0.78)', 'rgba(150, 168, 92, 0.46)', 'rgba(150, 168, 92, 0)');
  }
  for (const tile of grid.flat()) {
    if (tile.terrain === 'creek') continue;
    const w = gridToWorld(tile.gridPos.x, tile.gridPos.y);
    paintBloom(w.x, w.z, 1.5, 'rgba(150, 168, 92, 0.70)', 'rgba(150, 168, 92, 0.36)', 'rgba(150, 168, 92, 0)');
  }
  ctx.save();
  ctx.scale(pxPerUnit, pxPerUnit);
  ctx.translate(worldSize * 0.5, worldSize * 0.5);
  paintMeadowWashes(ctx, makeRng(0.6127), meadowReach);
  ctx.restore();

  // 3. Worn earth at bridge landings (path tiles draw their own track, since paths change during a run)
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

  // Past the board the ground stays bare paper: a drawn path or hill there would look like something to use.
  ctx.save();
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
        ctx.lineWidth = (0.95 + rng() * 0.65) * nib;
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
          ctx.lineWidth = 1.0 * nib;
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

  // 10. Pen-drawn plants
  if (clearing) {
    ctx.save();
    ctx.scale(pxPerUnit, pxPerUnit);
    ctx.translate(worldSize * 0.5, worldSize * 0.5);
    paintMeadowPlants(ctx, grid, creekSamples);
    paintFinds(ctx, grid, creekSamples);
    ctx.restore();
  }

  // Gentle outer dissolve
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

/** Build the seamless painted paper canvas terrain and richly illustrated unlit sketch woodland. */
export function buildDioramaBase(shared: PainterlyUniforms, grid: TileNode[][]): THREE.Group {
  lastBuildGrid = grid;
  const root = new THREE.Group();
  root.name = 'diorama_base';

  const exits = creekExits(grid);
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
    // A ledge is its own mesh, so the ground stays level under it instead of ramping up over its foot.
    const topY = t.isCliff ? 0.12 : Math.max(0.08, t.elevation || 0.12);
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

  // Keep trees gently nudged away from meandering creek exits so rivers flow cleanly
  const isNearCreekExit = (x: number, z: number): boolean => {
    for (const cr of exits) {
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

  // 1. One continuous painted ground plane
  const worldSize = 58;
  const terrainGeo = new THREE.PlaneGeometry(worldSize, worldSize, GROUND_CELLS, GROUND_CELLS);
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
    const terrainMat = createGroundMaterial(shared, paintWorldSplatTexture(grid, worldSize, creekSamples, clearing));
    const terrainMesh = new THREE.Mesh(geo, terrainMat);
    terrainMesh.renderOrder = 0.5; // after what stands on it, so nothing hidden is painted; before the small plants laid over it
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
      if (creekClear) {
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

  const waterY = WATER_Y;
  const addWater = (geo: THREE.BufferGeometry) => {
    const mat = createRiverMaterial(shared, geo.hasAttribute('aWaterBlend'));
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

  // 3. The wood around the clearing
  root.add(buildMistyWoods(shared, GRID_SIZE * TILE_SIZE * 0.5, sampleTerrainHeight, isNearCreekExit));

  return root;
}

// ---------------------------------------------------------------------------
// Tile prop builders (whimsical, organic, wobbled!)
// ---------------------------------------------------------------------------

let pathAtlasTex: THREE.CanvasTexture | null = null;
const PATH_TUFTS = 3;

/** What grows along a road: three grass tufts, in a row. */
function getPathAtlasTexture(): THREE.CanvasTexture {
  if (pathAtlasTex) return pathAtlasTex;
  const cell = 128;
  const canvas = document.createElement('canvas');
  canvas.width = cell * PATH_TUFTS;
  canvas.height = cell;
  const ctx = canvas.getContext('2d')!;
  const rng = makeRng(0.5512);
  const pen = '#4A3527';
  ctx.lineCap = ctx.lineJoin = 'round';
  for (let i = 0; i < PATH_TUFTS; i++) drawGrassTuft(ctx, rng, (i + 0.5) * cell, cell * 0.9, cell * 0.66, 0.9);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.NoColorSpace;
  tex.anisotropy = 4;
  tex.premultiplyAlpha = true;
  tex.userData.sharedTexture = true;
  pathAtlasTex = tex;
  return tex;
}

const PATH_VERTEX_SHADER = /* glsl */ `
attribute vec3 aCell;   // xy = place in the tile, z = 1 for something lying on the road, 2 for a tip that sways
attribute vec4 aLinks;  // +x, -x, +z, -z neighbours the track runs on to
uniform mat4 uShadowMatrix;
uniform float uTime;
${LIGHT_GLSL}${WIND_GLSL}
varying vec2 vUv;
varying vec3 vCell;
varying vec4 vLinks;
varying vec3 vWorldPos;
varying vec4 vShadowCoord;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  float sway = max(aCell.z - 1.0, 0.0);
  if (sway > 0.0) wp.xz += WIND * sway * windAt(wp.xz) * stirs(lightAt(wp.xz).r) * 0.045;
  vUv = uv;
  vCell = aCell;
  vLinks = aLinks;
  vWorldPos = wp.xyz;
  vShadowCoord = uShadowMatrix * wp;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const PATH_FRAGMENT_SHADER = /* glsl */ `
${LAND_GLSL}
uniform sampler2D uMap;
varying vec2 vUv;
varying vec3 vCell;
varying vec4 vLinks;
varying vec3 vWorldPos;
varying vec4 vShadowCoord;

float smin(float a, float b) { float h = max(0.16 - abs(a - b), 0.0) / 0.16; return min(a, b) - h * h * 0.04; }
float arm(vec2 p, vec2 dir) { return length(p - dir * clamp(dot(p, dir), 0.0, 0.7)); }
/** Distance from the middle of the track, which runs on into every linked neighbour. */
float track(vec2 p) {
  // A bend is a real curve, the way feet would wear it
  vec4 on = step(0.5, vLinks);
  if (on.x + on.y == 1.0 && on.z + on.w == 1.0) return abs(length(p - 0.5 * vec2(on.x - on.y, on.z - on.w)) - 0.5);
  float d = length(p);
  if (vLinks.x > 0.5) d = smin(d, arm(p, vec2(1.0, 0.0)));
  if (vLinks.y > 0.5) d = smin(d, arm(p, vec2(-1.0, 0.0)));
  if (vLinks.z > 0.5) d = smin(d, arm(p, vec2(0.0, 1.0)));
  if (vLinks.w > 0.5) d = smin(d, arm(p, vec2(0.0, -1.0)));
  return d;
}
void main() {
  vec2 w = vWorldPos.xz;
  Light l = landLight(vWorldPos);

  vec3 pigment;
  vec3 sketch;
  float alpha;
  if (vCell.z > 0.5) {
    vec4 t = texture2D(uMap, vUv);
    // Small on screen a tuft blurs into a square, so its shape comes from a sharper picture and it is laid on thinly
    alpha = mix(smoothstep(0.25, 0.75, texture2D(uMap, vUv, -2.0).a) * 0.62, t.a, uClose);
    pigment = t.rgb / max(t.a, 0.01);
    float v = lum(pigment);
    // On the bare map a stone is paper, a grey wash and its pen line
    sketch = mix(vec3(0.36, 0.30, 0.26), uParchment * 0.97, smoothstep(0.22, 0.62, v));
    // In the light the pen line dissolves into the leaf
    vec4 wet = texture2D(uMap, vUv, 2.4);
    vec3 soft = wet.rgb / max(wet.a, 0.05);
    pigment = mix(pigment, soft, smoothstep(0.02, 0.14, lum(soft) - v) * 0.85);
  } else {
    // A slender worn path: well under the river's width, and with no streaks, so it never reads as water. Grass leans over its edges, so it needs no outline
    vec2 p = vCell.xy;
    float ragged = (noise(w * 1.9) - 0.5) * 0.07 + (noise(w * 7.0 + 4.0) - 0.5) * 0.03;
    float along = track(p + (vec2(noise(w * 0.9 + 60.0), noise(w * 0.9 + 90.0)) - 0.5) * 0.16);
    float side = 0.235 + ragged - along;           // tiles inside the bank
    float blades = noise(vec2((w.x - w.y) * 21.0, (w.x + w.y) * 5.0));
    float tufts = noise(w * 3.4 + 31.0);
    vec4 toFire = step(1.5, vLinks) * vec4(p.x, -p.x, p.y, -p.y);
    float ending = 1.0 - smoothstep(0.20, 0.50, max(max(toFire.x, toFire.y), max(toFire.z, toFire.w)) + ragged);
    // The verge grows in clumps: deep soft washes with loose dabs over them, and gaps where road and grass just meet
    float clump = smoothstep(0.30, 0.55, tufts);
    float lean = side - (blades - 0.45) * 0.055 * clump - (noise(w * 5.0 + 15.0) - 0.5) * 0.05;
    // Some of the edge dries crisp, some is lost into the wet ground beside it
    float lost = smoothstep(0.42, 0.68, noise(w * 2.1 + 70.0)) * mix(0.25, 1.0, uClose);   // small on screen a lost edge only looks blurry
    float road = smoothstep(-0.008 - 0.045 * lost, 0.016 + 0.045 * lost, lean);
    float out_ = -side;
    float wet = clump * smoothstep(0.17, 0.0, out_ + (noise(w * 6.0 + 5.0) - 0.5) * 0.10) * 0.45;
    float dab = clump * smoothstep(0.50, 0.58, noise(vec2((w.x - w.y) * 11.0, (w.x + w.y) * 4.5) + 40.0) + (0.05 - out_) * 0.9) * smoothstep(0.12, 0.08, out_);
    float verge = max(wet, dab * 0.50);
    alpha = max(road, verge) * ending;
    if (alpha < 0.01) discard;
    // Bare earth, mixed from the same warm ink and paper as everything around it. Flat washes overlap with
    // clear edges, like the ones in the grass
    float g1 = noise(w * 1.5 + 9.0) * 0.75 + noise(w * 5.0 + 21.0) * 0.25;
    float g2 = noise(w * 2.3 + 55.0) * 0.7 + noise(w * 6.1 + 3.0) * 0.3;
    float glaze = smoothstep(0.50, 0.515, g1) * 0.055 + smoothstep(0.56, 0.575, g2) * 0.05;
    pigment = vec3(0.765, 0.707, 0.615) * (1.02 - glaze);
    pigment *= 1.0 + (l.paper.r - 0.84) * 0.5;
    sketch = vec3(0.665, 0.620, 0.555) * (1.02 - glaze * 1.3);
    // Paint pools along the edge as it dries
    float pooled = smoothstep(0.050, 0.008, lean) * (0.5 + 0.5 * smoothstep(0.3, 0.6, noise(w * 3.0 + 12.0)));
    pigment *= mix(vec3(1.0), vec3(0.76, 0.70, 0.62), pooled);
    sketch *= 1.0 - 0.20 * pooled;
    float deep = mix(0.55, smoothstep(0.35, 0.65, blades), dab);
    vec3 grassy = mix(vec3(0.31, 0.42, 0.19), vec3(0.47, 0.58, 0.27), deep);
    pigment = mix(grassy, pigment, road);
    sketch = mix(mix(vec3(0.34, 0.29, 0.25), vec3(0.58, 0.51, 0.43), deep), sketch, road);
  }
  if (alpha < 0.02) discard;

  float flame = flameOf(l.amber) * (0.94 + 0.06 * sin(uTime * 6.1 + w.x * 2.0) * sin(uTime * 3.7 + w.y * 1.6));
  pigment *= 1.0 + (l.paper.r - 0.84) * 0.5;
  vec3 dark = uTwilight * (vCell.z > 0.5 ? 0.84 + 1.06 * lum(sketch) : 0.85 + 3.0 * lum(sketch));
  vec3 warm = pigment * mix(vec3(0.90, 0.87, 0.85), vec3(1.0, 0.92, 0.80), flame) + vec3(1.0, 0.83, 0.56) * (0.01 * l.amber + 0.02 * flame);
  // Colour arrives after the light does, so earth never turns red where day meets night
  warm = mix(vec3(lum(warm)), warm, smoothstep(0.55, 1.0, l.paint));
  vec3 col = toLight(mix(mix(sketch, firelit(pigment * 1.04, l.pool, 0.0), l.paint), mix(dark, firelit(warm, l.pool, 1.0), l.paint), l.night));
  col = landShade(col, l, landSun(vShadowCoord, 0.0012));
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
      ...landUniforms(shared),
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

/** Goat Path: the road runs over a ledge here, or onto one from the next tile. */
function roadClimbs(tile: TileNode, grid: TileNode[][] | null): boolean {
  const { x, y } = tile.gridPos;
  return !!tile.isCliff || PATH_SIDES.some(([dx, dy]) => { const n = grid?.[y + dy]?.[x + dx]; return !!n?.isCliff && n.tileId === 'path'; });
}

/** One tile of road. The shader lays the stones; this adds what has fallen or grown along it. */
function buildPathGeometry(links: number[], seed: number, center: { x: number; z: number }, topY: number, climbs = false): THREE.BufferGeometry {
  const rng = makeRng(seed);
  const pos: number[] = [];
  const uv: number[] = [];
  const cell: number[] = [];
  const quad = (x: number, z: number, w: number, h: number, turn: number, atlas: number, split = 1, sway = 0) => {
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
      const ground = groundHeightAt(center.x + px, center.z + pz) + 0.014;
      const rock = climbs ? cliffHeightAt(center.x + px, center.z + pz) + 0.035 : -Infinity;
      pos.push(px, Math.max(ground, rock) - topY, pz);
      cell.push(px, pz, atlas < 0 ? 0 : 1 + sway * (1 - v));
      uv.push((Math.max(0, atlas) + 0.01 + u * 0.98) / PATH_TUFTS, 1 - (0.01 + v * 0.98));
    }
  };
  quad(0, 0, TILE_SIZE * 1.05, TILE_SIZE * 1.05, 0, -1, climbs ? 18 : 9);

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
    quad(x - h * 0.2, z - h * 0.2, h, h * 1.3, -Math.PI / 4, Math.floor(rng() * PATH_TUFTS), 1, 1);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setAttribute('aCell', new THREE.Float32BufferAttribute(cell, 3));
  geo.setAttribute('aLinks', new THREE.Float32BufferAttribute(Array.from({ length: pos.length / 3 }, () => links).flat(), 4));
  return geo;
}

function buildPathProp(
  shared: PainterlyUniforms, tile: TileNode, grid: TileNode[][] | null, route: readonly GridPos[], animRefs: BuiltTileAnimRefs,
): THREE.Mesh {
  const seed = tile.variant + tile.gridPos.x * 0.17 + tile.gridPos.y * 0.31;
  const topY = Math.max(0.08, tile.elevation || 0.12);
  const center = gridToWorld(tile.gridPos.x, tile.gridPos.y);
  let links = getPathLinks(tile.gridPos, route);
  let climbs = roadClimbs(tile, grid);
  let version = cliffVersion();
  const mesh = new THREE.Mesh(buildPathGeometry(links, seed, center, topY, climbs), getPathMat(shared));
  mesh.name = 'path_track';
  mesh.renderOrder = 2;
  mesh.raycast = () => {};
  mesh.userData.sharedTexture = true;
  // The route grows and shrinks during a run, so the track follows it
  animRefs.syncPath = (now) => {
    const next = getPathLinks(tile.gridPos, now);
    const climbing = roadClimbs(tile, grid);
    if (next.every((side, i) => side === links[i]) && climbing === climbs && (!climbs || version === cliffVersion())) return;
    links = next;
    climbs = climbing;
    version = cliffVersion();
    mesh.geometry.dispose();
    mesh.geometry = buildPathGeometry(links, seed, center, topY, climbs);
  };
  return mesh;
}

// ---------------------------------------------------------------------------
// Main Tile Builder & Per-Frame State Updater
// ---------------------------------------------------------------------------

/**
 * Compute the Y rotation for a Timber Bridge at `(gx, gy)` so its deck spans
 * perpendicular to the smoothed creek ribbon tangent (falling back to grid
 * neighbors if no spline samples are available).
 * The bridge model spans along local X (`0`) by default.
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
export function buildTileMesh(
  shared: PainterlyUniforms,
  tile: TileNode,
  grid?: TileNode[][],
  route: readonly GridPos[] = [],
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
        pad.userData.phase = rng() * Math.PI * 2;
        group.add(pad);
        lilyPads.push(pad);
      }
      animRefs.lilyPads = lilyPads;
    }
  }

  // 2. Hit group holds all props resting at `topY`
  const hitGroup = new THREE.Group();
  hitGroup.position.y = topY;
  hitGroup.name = 'hit_group';
  group.add(hitGroup);
  animRefs.hitGroup = hitGroup;

  const which = buildingVariant(tile.gridPos.x, tile.gridPos.y);
  switch (tile.tileId) {
    case 'fire': {
      const fire = new THREE.Group();
      const flame = attachHeroGlb('fire', new THREE.Group(), shared, animRefs);
      fire.add(createTree(shared, 'hearth', which, 1), createFlames(shared), flame);
      fire.position.set(FIRE_PROP_OFFSET.x, 0, FIRE_PROP_OFFSET.z);
      hitGroup.add(fire);
      break;
    }
    case 'path':
      hitGroup.add(buildPathProp(shared, tile, activeGrid, route, animRefs));
      break;
    case 'bridge': {
      const bridge = createTree(shared, 'bridge', which, 1);
      bridge.rotation.y = bridgeRotY;
      hitGroup.add(bridge);
      break;
    }
    case 'lantern':
      hitGroup.add(createTree(shared, 'lantern_post', which, 1));
      animRefs.lanternPivot = createTree(shared, 'lantern_lamp', which, 1);
      animRefs.lanternPivot.position.copy(LAMP_HOOK);
      animRefs.glowHalos = [makeGlowHaloSprite(0.95, 0.24, '#FFB85C')];
      animRefs.glowHalos[0].position.copy(LAMP_HOOK).y -= 0.22;
      hitGroup.add(animRefs.lanternPivot, animRefs.glowHalos[0]);
      break;
    case 'acorn_tower':
      hitGroup.add(createTree(shared, 'acorn_tower', which, 0.96));
      break;
    case 'beehive':
      hitGroup.add(createTree(shared, 'beehive', which, 1), createBees(shared));
      break;
    case 'meadow':
    default:
      if (tile.relic) {
        hitGroup.add(createTree(shared, tile.relic === 'ember' ? 'ember_heart' : 'glowroot', 0, 0.95));
      } else if (!isCreek) {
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
  const foot = { acorn_tower: 0.62, beehive: 0.56, lantern: 0.36 }[tile.tileId as string];
  if (foot) hitGroup.add(buildFootShade(shared, foot));
  // Grass grows up round whatever has stood here a while, and now and then a flower. Painted, like the rest of the meadow
  if (tile.tileId === 'acorn_tower' || tile.tileId === 'beehive' || tile.tileId === 'lantern') {
    const spread = { lantern: 0.13, beehive: 0.36, acorn_tower: 0.47 }[tile.tileId];
    for (let i = 0; i < 3; i++) {
      if (i === 1 && tile.tileId === 'acorn_tower') continue; // somebody uses that door
      const a = Math.PI / 4 + (i - 1) * 1.7 + (which % 5) * 0.12;
      const plant = i === which % 3 && which % 2 && tile.tileId !== 'lantern' ? buildPlantCard(shared, 'flower', 0.25, rng) : buildGrassClump(shared, rng);
      plant.position.set(Math.cos(a) * spread, -0.01, Math.sin(a) * spread);
      hitGroup.add(plant);
    }
  }
  return { group, animRefs };
}

const footMats = new WeakMap<PainterlyUniforms, Map<number, THREE.ShaderMaterial>>();
let footSheet: THREE.PlaneGeometry | undefined;
/** A pool of shade under whatever stands here, so it doesn't float, and worn earth if animals use it. Only paint: it comes with the light. */
export function buildFootShade(shared: PainterlyUniforms, reach: number, trodden = 1): THREE.Mesh {
  let mats = footMats.get(shared);
  if (!mats) footMats.set(shared, mats = new Map());
  let mat = mats.get(trodden);
  if (!mat) {
    mat = new THREE.ShaderMaterial({
      uniforms: { ...landUniforms(shared), uTrodden: { value: trodden } },
      vertexShader: /* glsl */ `
varying vec2 vAt; varying vec3 vWorldPos;
void main() {
  vAt = uv * 2.0 - 1.0;
  mat4 worldMat = modelMatrix;
#ifdef USE_INSTANCING
  worldMat = modelMatrix * instanceMatrix;
#endif
  vec4 wp = worldMat * vec4(position, 1.0);
  vWorldPos = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}`,
      fragmentShader: /* glsl */ `
${LAND_GLSL}
uniform float uTrodden;
varying vec2 vAt; varying vec3 vWorldPos;
void main() {
  Light l = landLight(vWorldPos);
  vec2 w = vWorldPos.xz;
  float wander = (noise(w * 3.1) - 0.5) * 0.42 + (noise(w * 8.0 + 9.0) - 0.5) * 0.16;
  float worn = smoothstep(0.96, 0.62, length(vAt) + wander);
  float shade = smoothstep(0.80, 0.28, length(vAt - vec2(-0.05, -0.02)) + wander * 0.8);
  vec3 col = mix(vec3(0.60, 0.56, 0.34), mix(vec3(0.17, 0.27, 0.21), vec3(0.22, 0.25, 0.14), uTrodden), max(shade, 1.0 - uTrodden));
  float alpha = max(worn * 0.42 * uTrodden, shade * 0.80) * smoothstep(0.15, 0.7, l.paint);
  if (alpha < 0.01) discard;
  gl_FragColor = vec4(landColour(uParchment, col, l, 1.0), alpha);
}`,
      transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4,
    });
    mat.userData.sharedMaterial = mat.userData.sharedTexture = true;
    mats.set(trodden, mat);
  }
  footSheet ??= new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2) as THREE.PlaneGeometry;
  const mesh = new THREE.Mesh(footSheet, mat);
  mesh.name = 'foot_shade';
  mesh.scale.setScalar(reach);
  mesh.position.y = 0.006;
  mesh.renderOrder = 1;
  mesh.raycast = () => {};
  mesh.userData.sharedGeometry = mesh.userData.sharedMaterial = mesh.userData.noShadowCaster = true;
  mesh.userData.batchKey = `foot:${trodden}`;
  return mesh;
}

function attachHeroGlb(
  assetId: 'fire',
  fallback: THREE.Group,
  shared: PainterlyUniforms,
  animRefs: BuiltTileAnimRefs
): THREE.Group {
  const holder = new THREE.Group();
  holder.add(fallback);
  for (const halo of animRefs.glowHalos ?? []) holder.add(halo);

  // The hearth draws its own procedural campfire; avoid downloading/parsing fire.glb (132KB, 6k tris)
  // solely for its two static socket coordinates.
  if (assetId === 'fire') {
    animRefs.smokeAnchor = new THREE.Vector3(0, 0.585, 0);
    const halo = animRefs.fireGlowHalo ?? makeGlowHaloSprite(1.35, 0.28, '#FFB85C');
    halo.position.set(0, 0.325, 0);
    animRefs.fireGlowHalo = halo;
    holder.add(halo);
    return holder;
  }

  const cached = getCachedSockets(assetId);
  if (cached?.smoke) {
    animRefs.smokeAnchor = cached.smoke.clone();
  }

  attachGlbAsset(assetId, holder, shared, {
    fallbackGroup: fallback,
    emissiveMat: animRefs.lanternGlowMat,
    scale: 1.0,
    shareMaterials: false,
    onAttached: ({ root, sockets, animNodes, materials }) => {
      if (sockets.smoke) {
        if (animRefs.smokeAnchor) animRefs.smokeAnchor.copy(sockets.smoke);
        else animRefs.smokeAnchor = sockets.smoke.clone();
      }
      if (assetId === 'fire') {
        // The hearth draws its own flame. This model only says where glow and smoke go
        root.visible = false;
        const rimColors = { LanternGlow: '#F0762A', WindowGlow: '#FFC24D' } as const;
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
      }
    },
  });

  return holder;
}

/** Update continuous animations and lit states for a tile visual. */
export function updateTileVisualState(
  visual: BuiltTileVisual,
  tile: TileNode,
  time: number,
  nightFactor: number,
  route: readonly GridPos[] = [],
): void {
  const { animRefs } = visual;
  animRefs.syncPath?.(route);

  if (animRefs.lanternPivot) {
    const phase = tile.gridPos.x * 1.3 + tile.gridPos.y * 0.9;
    animRefs.lanternPivot.rotation.z = Math.sin(time * 1.65 + phase) * 0.042;
    animRefs.lanternPivot.rotation.x = Math.cos(time * 1.15 + phase) * 0.042 * 0.45;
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
    if (tile.tileId === 'lantern') {
      animRefs.lanternGlowMat.uniforms.uEmissiveStrength.value = tile.baseLightRadius ? (0.95 + nightFactor * 0.42) * flicker : 0;
    } else if (tile.tileId === 'fire') {
      animRefs.lanternGlowMat.uniforms.uEmissiveStrength.value = (0.92 + nightFactor * 0.4) * flicker;
    }
  }

  if (animRefs.lilyPads) {
    // Lily pads open in the light. In the dark the river is only a drawing of water.
    const open = tile.isConnectedToFire ? 1 : 0;
    for (const pad of animRefs.lilyPads) {
      const was = (pad.userData.open as number) ?? open;
      const now = Math.abs(open - was) < 0.02 ? open : was + (open - was) * 0.06;
      pad.userData.open = now;
      pad.visible = now > 0;
      pad.scale.setScalar(Math.max(now, 0.01));
      // They lie flat on the water and only turn a little: a tilted pad would dip under the river bed
      const phase = (pad.userData.phase as number) ?? 0;
      pad.rotation.y = Math.sin(time * 0.45 + phase) * 0.10;
    }
  }

  if (animRefs.glowHalos && animRefs.glowHalos.length > 0) {
    const flicker = 0.93 + Math.sin(time * 7.1 + tile.gridPos.x * 1.7 + tile.gridPos.y * 2.3) * 0.07;
    let litFactor = 0.0;
    if (tile.tileId === 'fire') {
      litFactor = 1.0;
    } else if (tile.tileId === 'lantern') {
      litFactor = 1.0;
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

export type ProceduralTreeKind = 'pine';

/** Build an isolated preview copy of the current procedural foliage builders for the Asset Studio. */
export function createProceduralTreePreview(
  kind: ProceduralTreeKind,
  shared: PainterlyUniforms,
  seed = 1337,
  scale = 1.0
): THREE.Group {
  const g = new THREE.Group();
  g.add(createTree(shared, kind, seed % TREE_VARIANTS, scale));
  return g;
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
