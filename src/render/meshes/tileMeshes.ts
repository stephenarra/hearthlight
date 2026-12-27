import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { GRID_SIZE, PALETTE, TILE_SIZE } from '../../game/constants';
import type { LandmarkNode, TileNode } from '../../game/types';
import {
  addInkOutline,
  createFlatInkEdges,
  createHearthlightMaterial,
  type HearthlightMaterialOptions,
  type HearthlightUniforms,
} from '../shaders/hearthlightShader';
import {
  getBarkTexture,
  getBrickTexture,
  getCobbleTexture,
  getGlowHaloTexture,
  getGrassTexture,
  getSoftShadowTexture,
  getSoilCliffTexture,
  getThatchTexture,
  getWaterTexture,
  getWoodTexture,
} from '../textures';

export interface BuiltTileAnimRefs {
  waterwheel?: THREE.Object3D;
  bell?: THREE.Object3D;
  bellPivot?: THREE.Object3D;
  flameGroup?: THREE.Object3D;
  lanternBulb?: THREE.Mesh;
  lanternGlowMat?: THREE.ShaderMaterial;
  canopy?: THREE.Object3D;
  lilyPads?: THREE.Object3D[];
  belfryRing?: THREE.Object3D;
  hitGroup?: THREE.Object3D;
  tileBaseMat?: THREE.ShaderMaterial;
  snuffedOverlay?: THREE.Object3D;
  litOverlay?: THREE.Object3D;
  smokeAnchor?: THREE.Vector3;
  cottageSmokeAnchor?: THREE.Vector3;
  waterMat?: THREE.ShaderMaterial;
  glowHalos?: THREE.Sprite[];
  hearthGlowHalo?: THREE.Sprite;
  bees?: THREE.Object3D[];
}

export interface BuiltTileVisual {
  group: THREE.Group;
  animRefs: BuiltTileAnimRefs;
}

// ---------------------------------------------------------------------------
// Per-key shared static material cache (avoids hundreds of duplicate shaders)
// ---------------------------------------------------------------------------

const tileMatCache = new Map<string, THREE.ShaderMaterial>();
let cachedSharedUniformsRef: HearthlightUniforms | null = null;

function getSharedTileMat(
  shared: HearthlightUniforms,
  opts: HearthlightMaterialOptions
): THREE.ShaderMaterial {
  if (cachedSharedUniformsRef !== shared) {
    clearTileMaterialCache();
    cachedSharedUniformsRef = shared;
  }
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
  ].join('|');

  const cached = tileMatCache.get(key);
  if (cached) return cached;
  const mat = createHearthlightMaterial(shared, opts);
  mat.userData.sharedMaterial = true;
  tileMatCache.set(key, mat);
  return mat;
}

/** Dispose cached shared tile materials (call on full engine teardown). */
export function clearTileMaterialCache(): void {
  for (const mat of tileMatCache.values()) {
    mat.dispose();
  }
  tileMatCache.clear();
  cachedSharedUniformsRef = null;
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
// Deterministic tiny PRNG for charming per-tile micro variation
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
    m.add(createFlatInkEdges(geo, inkEdgesAngle, PALETTE.inkBrown, 0.55));
  }
  return m;
}

function addTacticalCornerTicks(parent: THREE.Group, y: number): void {
  const half = TILE_SIZE * 0.475;
  const tick = 0.095;
  const pts: number[] = [
    // SW
    -half, y, -half, -half + tick, y, -half,
    -half, y, -half, -half, y, -half + tick,
    // SE
    half, y, -half, half - tick, y, -half,
    half, y, -half, half, y, -half + tick,
    // NW
    -half, y, half, -half + tick, y, half,
    -half, y, half, -half, y, half - tick,
    // NE
    half, y, half, half - tick, y, half,
    half, y, half, half, y, half - tick,
  ];
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
  const mat = new THREE.LineBasicMaterial({
    color: new THREE.Color('#5A4632'),
    transparent: true,
    opacity: 0.14,
  });
  const lines = new THREE.LineSegments(geo, mat);
  lines.raycast = () => {};
  parent.add(lines);
}

function buildTinyFlower(
  shared: HearthlightUniforms,
  petalColor: string,
  rng: () => number
): THREE.Group {
  const g = new THREE.Group();
  const stemMat = getSharedTileMat(shared, { color: '#587A35', isFoliage: true });
  const petalMat = getSharedTileMat(shared, { color: petalColor, isFoliage: true });
  const centerMat = getSharedTileMat(shared, { color: '#E8B84B', isFoliage: true });

  const h = 0.06 + rng() * 0.035;
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.01, h, 5), stemMat);
  stem.position.y = h * 0.5;
  g.add(stem);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.026, 7, 5), petalMat);
  head.scale.set(1.0, 0.55, 1.0);
  head.position.y = h;
  g.add(head);

  const center = new THREE.Mesh(new THREE.SphereGeometry(0.012, 6, 4), centerMat);
  center.position.y = h + 0.01;
  g.add(center);

  g.traverse((o) => {
    o.raycast = () => {};
  });
  return g;
}

function buildLilyPad(
  shared: HearthlightUniforms,
  rng: () => number,
  withBlossom: boolean
): THREE.Group {
  const pad = new THREE.Group();
  const padMat = getSharedTileMat(shared, {
    color: rng() > 0.4 ? '#6B9951' : '#588542',
    doubleSided: true,
    inkBias: 0.08,
  });
  const shape = new THREE.CylinderGeometry(0.11 + rng() * 0.035, 0.11 + rng() * 0.035, 0.014, 12, 1, false, 0.25, Math.PI * 1.82);
  const disc = setMatColorMesh(shape, padMat, 0.009);
  disc.rotation.y = rng() * Math.PI * 2;
  disc.renderOrder = 2;
  pad.add(disc);

  if (withBlossom) {
    const petalMat = getSharedTileMat(shared, { color: '#F2C6CE' });
    const budMat = getSharedTileMat(shared, { color: '#F5D376' });
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      const petal = new THREE.Mesh(new THREE.SphereGeometry(0.022, 6, 4), petalMat);
      petal.scale.set(0.75, 0.5, 1.3);
      petal.position.set(Math.cos(a) * 0.022, 0.022, Math.sin(a) * 0.022);
      petal.rotation.y = -a + Math.PI * 0.5;
      pad.add(petal);
    }
    const bud = new THREE.Mesh(new THREE.SphereGeometry(0.016, 6, 4), budMat);
    bud.position.y = 0.026;
    pad.add(bud);
  }

  pad.traverse((o) => {
    o.raycast = () => {};
  });
  return pad;
}

function buildBarrel(shared: HearthlightUniforms, scale = 1.0): THREE.Group {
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
    new THREE.Vector2(0.095, 0.085),
    new THREE.Vector2(0.098, 0.14),
    new THREE.Vector2(0.078, 0.215),
    new THREE.Vector2(0.0, 0.215),
  ];
  const body = setMatColorMesh(new THREE.LatheGeometry(pts, 10), woodMat, 0.012);
  g.add(body);

  for (const hy of [0.055, 0.165]) {
    const hoop = new THREE.Mesh(new THREE.TorusGeometry(0.089, 0.008, 6, 12), hoopMat);
    hoop.rotation.x = Math.PI * 0.5;
    hoop.position.y = hy;
    g.add(hoop);
  }
  g.scale.setScalar(scale);
  return g;
}

function buildGrassClump(shared: HearthlightUniforms, rng: () => number): THREE.Group {
  const g = new THREE.Group();
  const bladeMat = getSharedTileMat(shared, {
    color: rng() > 0.5 ? '#6B8B47' : '#7E9E55',
    isFoliage: true,
    doubleSided: true,
  });
  const count = 3 + Math.floor(rng() * 2);
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2 + rng() * 0.5;
    const h = 0.075 + rng() * 0.055;
    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.018, h, 4), bladeMat);
    cone.position.set(Math.cos(a) * 0.025, h * 0.45, Math.sin(a) * 0.025);
    cone.rotation.z = Math.cos(a) * 0.28;
    cone.rotation.x = Math.sin(a) * 0.28;
    g.add(cone);
  }
  g.traverse((o) => {
    o.raycast = () => {};
  });
  return g;
}

function buildPebble(shared: HearthlightUniforms, size = 0.05, color = '#9C9082'): THREE.Mesh {
  const mat = getSharedTileMat(shared, { color, inkBias: 0.14 });
  const m = setMatColorMesh(new THREE.IcosahedronGeometry(size, 1), mat, 0.01);
  m.scale.set(1.2, 0.55, 0.95);
  return m;
}

function buildBareTree(
  shared: HearthlightUniforms,
  rng: () => number,
  scale = 1.0,
  tint = '#7D654C'
): THREE.Group {
  const g = new THREE.Group();
  const barkMat = createHearthlightMaterial(shared, {
    color: tint,
    map: getBarkTexture(),
    uvScale: [1, 2],
    unlitTint: '#C8B08F',
    inkBias: 0.16,
  });

  // Layered lush watercolor foliage bloom crowns (hidden as tiny buds when unlit, bloom green in warm light!)
  const crownPalette = ['#6E9648', '#83AC56', '#98B663'];
  const crownMats = crownPalette.map((col) =>
    createHearthlightMaterial(shared, {
      color: col,
      isFoliage: true,
      isBloomCrown: true,
      alpha: 0.94,
      inkBias: 0.08,
    })
  );

  // Tapered organic main trunk (root flare -> slender upper bole)
  const h = 1.58 + rng() * 0.85;
  const leanX = (rng() - 0.5) * 0.36;
  const leanZ = (rng() - 0.5) * 0.36;
  const trunkPts = [
    new THREE.Vector2(0.0, -0.08),
    new THREE.Vector2(0.18, -0.02),
    new THREE.Vector2(0.13, h * 0.18),
    new THREE.Vector2(0.095, h * 0.52),
    new THREE.Vector2(0.058, h * 0.82),
    new THREE.Vector2(0.024, h),
    new THREE.Vector2(0.0, h),
  ];
  const trunk = setMatColorMesh(new THREE.LatheGeometry(trunkPts, 8), barkMat, 0.015);
  trunk.rotation.z = -leanX * 0.28;
  trunk.rotation.x = leanZ * 0.28;
  g.add(trunk);

  // Gnarled tapered branch forks + sub-twigs + bloom leaf clusters
  const branches = 4 + Math.floor(rng() * 2);
  for (let b = 0; b < branches; b++) {
    const t = 0.44 + (b / branches) * 0.44;
    const bx = leanX * t * 0.5;
    const bz = leanZ * t * 0.5;
    const by = h * t;
    const angle = (b / branches) * Math.PI * 2 + rng() * 0.85;
    const len = 0.48 + rng() * 0.42;

    const endX = bx + Math.cos(angle) * len;
    const endY = by + 0.30 + rng() * 0.38;
    const endZ = bz + Math.sin(angle) * len;
    const dir = new THREE.Vector3(endX - bx, endY - by, endZ - bz);
    const branchLen = dir.length();

    const bGeo = new THREE.CylinderGeometry(0.016, 0.052, branchLen, 6);
    bGeo.translate(0, branchLen * 0.5, 0);
    const branch = setMatColorMesh(bGeo, barkMat, 0.009);
    branch.position.set(bx, by, bz);
    branch.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize());
    g.add(branch);

    // Fine ink sub-twig
    const twigDir = new THREE.Vector3(
      Math.cos(angle + (rng() - 0.5) * 1.1) * 0.32,
      0.20 + rng() * 0.22,
      Math.sin(angle + (rng() - 0.5) * 1.1) * 0.32
    );
    const twigGeo = new THREE.CylinderGeometry(0.007, 0.018, twigDir.length(), 5);
    twigGeo.translate(0, twigDir.length() * 0.5, 0);
    const twig = new THREE.Mesh(twigGeo, barkMat);
    twig.position.set((bx + endX) * 0.5, (by + endY) * 0.5, (bz + endZ) * 0.5);
    twig.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), twigDir.normalize());
    g.add(twig);

    // Fluffy watercolor leaf cluster perched on branch tip (blooms when lit!)
    const puffCount = 2;
    for (let p = 0; p < puffCount; p++) {
      const r = 0.24 + rng() * 0.14;
      const puff = new THREE.Mesh(
        new THREE.IcosahedronGeometry(r, 1),
        crownMats[(b + p) % crownMats.length]
      );
      puff.scale.set(1.18, 0.78, 1.08);
      puff.position.set(
        endX + (rng() - 0.5) * 0.22,
        endY + 0.06 + (rng() - 0.5) * 0.14,
        endZ + (rng() - 0.5) * 0.22
      );
      g.add(puff);
    }
  }

  // Crown apex leaf puff
  const topPuff = new THREE.Mesh(new THREE.IcosahedronGeometry(0.32 + rng() * 0.10, 1), crownMats[0]);
  topPuff.scale.set(1.22, 0.82, 1.15);
  topPuff.position.set(leanX * 0.5, h + 0.16, leanZ * 0.5);
  g.add(topPuff);

  g.scale.setScalar(scale);
  g.traverse((o) => {
    o.raycast = () => {};
  });
  return g;
}

// ---------------------------------------------------------------------------
// Diorama Island Base + Sepia Storybook Border Skirt
// ---------------------------------------------------------------------------

/** Build the raised soil-cutaway island base and surrounding storybook parchment landscape. */
export function buildDioramaBase(shared: HearthlightUniforms, _grid: TileNode[][]): THREE.Group {
  const root = new THREE.Group();
  root.name = 'diorama_base';
  const rng = makeRng(0.4242);

  const gridSpan = GRID_SIZE * TILE_SIZE; // 10.0
  const islandTop = gridSpan + 0.46; // 10.46
  const islandBot = gridSpan - 0.24; // 9.76
  const cliffDepth = 1.25;

  // 1. Raised soil cutaway cliff block (tapered organic floating island)
  const cliffGeo = new THREE.CylinderGeometry(
    islandTop / Math.SQRT2,
    islandBot / Math.SQRT2,
    cliffDepth,
    4,
    3,
    true
  );
  cliffGeo.rotateY(Math.PI * 0.25);

  // Subtle organic hand-carved scallop ripple along cliff sides
  const cPos = cliffGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < cPos.count; i++) {
    const x = cPos.getX(i);
    const y = cPos.getY(i);
    const z = cPos.getZ(i);
    const t = (y + cliffDepth * 0.5) / cliffDepth; // 0 bottom, 1 top
    const wobble = Math.sin(x * 1.4 + z * 1.1) * 0.08 + Math.cos(z * 1.9 - x * 0.9) * 0.05;
    const scaleOut = 1.0 + wobble * (0.35 + 0.65 * (1 - t)) * 0.04;
    cPos.setXYZ(i, x * scaleOut, y, z * scaleOut);
  }
  cliffGeo.computeVertexNormals();

  const soilMat = createHearthlightMaterial(shared, {
    color: '#A58B73',
    map: getSoilCliffTexture(),
    uvScale: [5.0, 1.0],
    unlitTint: '#B99C7A',
    inkBias: 0.2,
  });
  const cliffMesh = setMatColorMesh(cliffGeo, soilMat, 0.035, 32);
  cliffMesh.position.y = -cliffDepth * 0.5 + 0.04;
  cliffMesh.name = 'island_cliff_skirt';
  cliffMesh.raycast = () => {};
  root.add(cliffMesh);

  // Grassy foundation slab sitting BELOW creek riverbeds (-0.12 top) so creeks never clip!
  const deckGeo = makeRoundedSlab(islandTop + 0.08, 0.22, islandTop + 0.08, 0.10, 2);
  const deckMat = createHearthlightMaterial(shared, {
    color: '#6C5943',
    map: getSoilCliffTexture(),
    uvScale: [4.0, 1.0],
    unlitTint: '#B99C7A',
    inkBias: 0.18,
  });
  const deckMesh = setMatColorMesh(deckGeo, deckMat, 0.02, 38);
  deckMesh.position.y = -0.23;
  deckMesh.raycast = () => {};
  root.add(deckMesh);

  // Raised grassy perimeter rim framing the 10x10 field seamlessly over the cliff lip
  const rimMat = createHearthlightMaterial(shared, {
    color: '#8EA862',
    map: getGrassTexture(),
    uvScale: [3.2, 0.35],
    unlitTint: '#DAC4A0',
    inkBias: 0.14,
  });
  const rimW = 0.28;
  const rimH = 0.22;
  const rimOffset = gridSpan * 0.5 + rimW * 0.5;
  const rimNSGeo = makeRoundedSlab(islandTop + 0.08, rimH, rimW, 0.04, 1);
  const rimEWGeo = makeRoundedSlab(rimW, rimH, gridSpan + 0.04, 0.04, 1);
  for (const sz of [-1, 1]) {
    const rim = setMatColorMesh(rimNSGeo, rimMat, 0.018, 36);
    rim.position.set(0, -0.04, sz * rimOffset);
    rim.raycast = () => {};
    root.add(rim);
  }
  for (const sx of [-1, 1]) {
    const rim = setMatColorMesh(rimEWGeo, rimMat, 0.018, 36);
    rim.position.set(sx * rimOffset, -0.04, 0);
    rim.raycast = () => {};
    root.add(rim);
  }

  // Bottom earthen cap
  const botCapGeo = new THREE.BoxGeometry(islandBot * 0.98, 0.12, islandBot * 0.98);
  const botCapMat = createHearthlightMaterial(shared, { color: '#3B281B', inkBias: 0.28 });
  const botCap = new THREE.Mesh(botCapGeo, botCapMat);
  botCap.position.y = -cliffDepth + 0.02;
  botCap.raycast = () => {};
  root.add(botCap);

  // Protruding cliff pebbles, exposed oak roots & hanging moss tufts on all 4 cliff faces
  const pebbleMat = createHearthlightMaterial(shared, { color: '#8E7C69', inkBias: 0.16 });
  const rootMat = createHearthlightMaterial(shared, { color: '#4B3221', map: getBarkTexture() });
  const mossMat = createHearthlightMaterial(shared, { color: '#78964F', isFoliage: true });

  const edgeHalf = islandTop * 0.495;
  for (let side = 0; side < 4; side++) {
    const faceGroup = new THREE.Group();
    faceGroup.rotation.y = side * (Math.PI * 0.5);

    // Embedded rounded stones
    for (let i = 0; i < 8; i++) {
      const px = (rng() - 0.5) * (islandTop - 1.2);
      const py = -0.22 - rng() * 0.78;
      const r = 0.09 + rng() * 0.11;
      const stone = setMatColorMesh(new THREE.IcosahedronGeometry(r, 1), pebbleMat, 0.015);
      stone.scale.set(1.25, 0.72, 0.65);
      stone.position.set(px, py, edgeHalf - (1.0 - Math.abs(py) / cliffDepth) * 0.05);
      stone.rotation.z = (rng() - 0.5) * 0.5;
      faceGroup.add(stone);
    }

    // Hanging twisted roots
    for (let i = 0; i < 5; i++) {
      const rx = (rng() - 0.5) * (islandTop - 1.5);
      const len = 0.42 + rng() * 0.48;
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(rx, 0.02, edgeHalf + 0.02),
        new THREE.Vector3(rx + (rng() - 0.5) * 0.18, -len * 0.42, edgeHalf + 0.07),
        new THREE.Vector3(rx + (rng() - 0.5) * 0.25, -len, edgeHalf - 0.04),
      ]);
      const rMesh = setMatColorMesh(new THREE.TubeGeometry(curve, 6, 0.026 + rng() * 0.015, 5, false), rootMat, 0.008);
      faceGroup.add(rMesh);
    }

    // Overhanging moss lip puffs
    for (let i = 0; i < 11; i++) {
      const mx = -edgeHalf + 0.6 + (i / 10) * (islandTop - 1.2) + (rng() - 0.5) * 0.25;
      const puff = setMatColorMesh(new THREE.SphereGeometry(0.11 + rng() * 0.06, 7, 5), mossMat, 0.012);
      puff.scale.set(1.35, 0.62, 0.75);
      puff.position.set(mx, 0.01, edgeHalf + 0.03);
      faceGroup.add(puff);
    }

    root.add(faceGroup);
  }

  // Subtle double-inked storybook map border frame around the 10x10 tactical field
  const outerBorderPts = [
    new THREE.Vector3(-5.06, 0.075, -5.06),
    new THREE.Vector3(5.06, 0.075, -5.06),
    new THREE.Vector3(5.06, 0.075, 5.06),
    new THREE.Vector3(-5.06, 0.075, 5.06),
  ];
  const outerLoop = new THREE.LineLoop(
    new THREE.BufferGeometry().setFromPoints(outerBorderPts),
    new THREE.LineBasicMaterial({ color: new THREE.Color('#5A4632'), transparent: true, opacity: 0.26 })
  );
  outerLoop.raycast = () => {};
  root.add(outerLoop);

  // 2. Wide sepia storybook wilderness border skirt (sits cleanly beneath the soil cutaway cliff!)
  const skirtGeo = new THREE.PlaneGeometry(76, 76, 52, 52);
  skirtGeo.rotateX(-Math.PI * 0.5);
  const sPos = skirtGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < sPos.count; i++) {
    const x = sPos.getX(i);
    const z = sPos.getZ(i);
    const distFromOrigin = Math.hypot(x, z);
    const distFromEdge = Math.max(Math.abs(x), Math.abs(z)) - 5.5;
    let y = -1.26;
    if (distFromOrigin > 5.5 && distFromEdge > 0.0) {
      // Gently rise into soft rolling parchment hills well outside the island perimeter,
      // keeping the south/southeast foreground (z > 5.5) low for clear camera sightlines.
      const riseFactor = Math.min(1, Math.max(0, (distFromOrigin - 5.5) / 4.2));
      const hillMask = Math.min(1, distFromEdge / 13.5);
      const southSuppress = z > 4.5 ? Math.max(0.08, 1.0 - (z - 4.5) / 8.0) : 1.0;
      const ridge =
        (Math.sin(x * 0.21) * Math.cos(z * 0.19) * 1.15 +
          Math.sin(x * 0.43 - z * 0.31) * 0.42 +
          0.62) *
        hillMask *
        southSuppress;
      y = -1.26 + riseFactor * 0.74 + Math.max(0, ridge);
    }
    sPos.setY(i, y);
  }
  skirtGeo.computeVertexNormals();

  const skirtMat = createHearthlightMaterial(shared, {
    color: '#DFCBA8',
    map: getGrassTexture(),
    uvScale: [12, 12],
    unlitTint: '#E8D5B7',
    inkBias: 0.05,
  });
  const skirtMesh = new THREE.Mesh(skirtGeo, skirtMat);
  skirtMesh.name = 'parchment_wilderness_skirt';
  skirtMesh.raycast = () => {};
  root.add(skirtMesh);

  // Soft distant silhouette rolling hill mounds (no hard black outline, gentle parchment fade)
  const hillConfigs: Array<{ x: number; z: number; rx: number; ry: number; rz: number; c: string }> = [
    { x: -10.5, z: -9.8, rx: 5.5, ry: 2.0, rz: 3.6, c: '#D6C4A4' },
    { x: -2.2, z: -11.8, rx: 6.4, ry: 2.4, rz: 3.8, c: '#DCCBA9' },
    { x: 6.8, z: -11.0, rx: 5.8, ry: 2.1, rz: 3.6, c: '#D4C1A0' },
    { x: 12.2, z: -4.2, rx: 4.2, ry: 1.7, rz: 5.2, c: '#D7C5A5' },
    { x: -12.6, z: -2.5, rx: 4.4, ry: 1.6, rz: 5.6, c: '#D9C8A8' },
    { x: 11.4, z: 3.6, rx: 3.2, ry: 0.95, rz: 3.8, c: '#DCCBB0' },
    { x: -11.2, z: 3.4, rx: 3.4, ry: 0.9, rz: 3.6, c: '#DCCBB0' },
  ];
  for (const h of hillConfigs) {
    const hMat = createHearthlightMaterial(shared, {
      color: h.c,
      unlitTint: '#E4D3B5',
      inkBias: 0.04,
    });
    const mound = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 10), hMat);
    mound.scale.set(h.rx, h.ry, h.rz);
    mound.position.set(h.x, -0.98, h.z);
    mound.raycast = () => {};
    root.add(mound);
  }

  // Border bare twisted sepia trees (north, west, east perimeters only)
  const treeCoords: Array<[number, number, number]> = [
    [-7.1, -6.2, 1.15],
    [-4.8, -7.4, 1.32],
    [-1.4, -7.6, 1.05],
    [2.6, -7.9, 1.25],
    [6.1, -7.0, 1.18],
    [7.5, -4.4, 1.08],
    [7.9, -0.8, 0.96],
    [7.3, 2.2, 0.85],
    [-7.8, -2.1, 1.12],
    [-7.4, 1.4, 0.92],
    [-9.4, -4.8, 1.35],
    [9.4, -6.0, 1.30],
    [0.5, -9.8, 1.42],
    [-5.8, -9.6, 1.28],
    [5.4, -9.4, 1.22],
  ];
  for (const [tx, tz, sc] of treeCoords) {
    const tree = buildBareTree(shared, rng, sc, rng() > 0.5 ? '#877057' : '#735E49');
    tree.position.set(tx, -0.42, tz);
    tree.rotation.y = rng() * Math.PI * 2;
    root.add(tree);
  }

  // Outer thorny sepia bramble clusters framing north & east edges
  const outerBrambleMat = createHearthlightMaterial(shared, {
    color: '#6E664E',
    unlitTint: '#B9A383',
    isFoliage: true,
    inkBias: 0.24,
  });
  const outerBrambleCoords: Array<[number, number, number]> = [
    [6.4, -5.8, 0.65],
    [6.9, -2.4, 0.55],
    [6.8, 0.8, 0.52],
    [-6.6, -5.2, 0.58],
    [-6.8, -0.4, 0.5],
    [-2.8, -6.6, 0.62],
    [1.1, -6.8, 0.58],
    [4.2, -6.6, 0.64],
  ];
  for (const [bx, bz, s] of outerBrambleCoords) {
    const bush = new THREE.Group();
    for (let k = 0; k < 4; k++) {
      const p = setMatColorMesh(new THREE.IcosahedronGeometry(0.32 * s * (0.8 + rng() * 0.4), 1), outerBrambleMat, 0.018);
      p.position.set((rng() - 0.5) * 0.55, 0.14 * s, (rng() - 0.5) * 0.42);
      p.scale.set(1.2, 0.78, 1.0);
      bush.add(p);
    }
    bush.position.set(bx, -0.46, bz);
    bush.traverse((o) => {
      o.raycast = () => {};
    });
    root.add(bush);
  }

  // Subtle earthy grass tufts, twigs & soft mossy stones blended cleanly onto south rim
  const twigMat = createHearthlightMaterial(shared, { color: '#7D664D', unlitTint: '#BFA789', inkBias: 0.08 });
  const mossyRimMat = createHearthlightMaterial(shared, { color: '#8A9170', unlitTint: '#C8B99D', inkBias: 0.06 });
  for (let i = 0; i < 14; i++) {
    const sx = -5.8 + rng() * 11.6;
    const sz = 6.1 + rng() * 2.4;
    const roll = rng();
    if (roll < 0.5) {
      const tuft = buildGrassClump(shared, rng);
      tuft.scale.setScalar(0.95 + rng() * 0.45);
      tuft.position.set(sx, -0.62, sz);
      root.add(tuft);
    } else if (roll < 0.8) {
      const twig = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.022, 0.34 + rng() * 0.2, 5), twigMat);
      twig.rotation.z = Math.PI * 0.48;
      twig.rotation.y = rng() * Math.PI;
      twig.position.set(sx, -0.60, sz);
      twig.raycast = () => {};
      root.add(twig);
    } else {
      // Soft contourless mossy stone (no flat circular ink ring!)
      const stone = new THREE.Mesh(new THREE.IcosahedronGeometry(0.09 + rng() * 0.06, 1), mossyRimMat);
      stone.scale.set(1.35, 0.42, 0.92);
      stone.position.set(sx, -0.61, sz);
      stone.rotation.y = rng() * Math.PI;
      stone.raycast = () => {};
      root.add(stone);
    }
  }

  // Feathered soft island drop shadow on parchment beneath floating cliff edge
  const shadowGeo = new THREE.PlaneGeometry(13.2, 13.2);
  shadowGeo.rotateX(-Math.PI * 0.5);
  const shadowMat = new THREE.MeshBasicMaterial({
    map: getSoftShadowTexture(),
    color: new THREE.Color('#2B1E16'),
    transparent: true,
    opacity: 0.38,
    depthWrite: false,
  });
  shadowMat.userData.sharedTexture = true;
  const shadowDisc = new THREE.Mesh(shadowGeo, shadowMat);
  shadowDisc.position.y = -1.23;
  shadowDisc.renderOrder = 1;
  shadowDisc.userData.sharedTexture = true;
  shadowDisc.raycast = () => {};
  root.add(shadowDisc);

  return root;
}

// ---------------------------------------------------------------------------
// Tile prop & landmark builders
// ---------------------------------------------------------------------------

function buildHearthProp(shared: HearthlightUniforms, animRefs: BuiltTileAnimRefs): THREE.Group {
  const g = new THREE.Group();
  const brickMat = createHearthlightMaterial(shared, {
    color: '#B57B60',
    map: getBrickTexture(),
    uvScale: [2.0, 1.5],
  });
  const stoneMat = createHearthlightMaterial(shared, {
    color: '#C7B69B',
    map: getCobbleTexture(),
    uvScale: [1.5, 1.5],
  });
  const darkSootMat = createHearthlightMaterial(shared, { color: '#3B2B23', alwaysLit: true });
  const woodMat = createHearthlightMaterial(shared, { color: '#9E6E46', map: getWoodTexture() });
  const barkMat = createHearthlightMaterial(shared, { color: '#7D5438', map: getBarkTexture() });
  const cutWoodMat = createHearthlightMaterial(shared, { color: '#E2C99A' });
  const ironMat = createHearthlightMaterial(shared, { color: '#453A36' });

  // Cobblestone hearth patio disc
  const patio = setMatColorMesh(new THREE.CylinderGeometry(0.47, 0.49, 0.045, 14), stoneMat, 0.015, 35);
  patio.position.y = 0.022;
  g.add(patio);

  // Brick plinth base
  const plinth = setMatColorMesh(makeRoundedSlab(0.56, 0.14, 0.48, 0.04, 2), brickMat, 0.018);
  plinth.position.set(0, 0.10, -0.04);
  g.add(plinth);

  // Iconic rounded stone/brick outdoor dome oven (front clears firebox opening cleanly)
  const domeGeo = new THREE.SphereGeometry(0.255, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.62);
  const dome = setMatColorMesh(domeGeo, brickMat, 0.022);
  dome.scale.set(1.06, 1.22, 0.90);
  dome.position.set(0, 0.15, -0.10);
  g.add(dome);

  // Brick arch collar protruding cleanly on +Z face framing the firebox mouth
  const arch = setMatColorMesh(new THREE.TorusGeometry(0.115, 0.038, 8, 14, Math.PI), brickMat, 0.014);
  arch.position.set(0, 0.22, 0.185);
  g.add(arch);

  const leftJamb = setMatColorMesh(makeRoundedSlab(0.072, 0.14, 0.10, 0.018), brickMat, 0.01);
  leftJamb.position.set(-0.115, 0.18, 0.175);
  g.add(leftJamb);
  const rightJamb = leftJamb.clone();
  rightJamb.position.x = 0.115;
  g.add(rightJamb);

  // Dark arched firebox interior recess
  const cavity = new THREE.Mesh(new THREE.CylinderGeometry(0.10, 0.10, 0.12, 12), darkSootMat);
  cavity.rotation.x = Math.PI * 0.5;
  cavity.position.set(0, 0.21, 0.14);
  g.add(cavity);

  // Glowing ember bed + flickering flame tongues (always lit & clearly visible!)
  const emberMat = createHearthlightMaterial(shared, {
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
  const outerFlameMat = createHearthlightMaterial(shared, {
    color: '#FFA53B',
    emissive: '#FF8C24',
    emissiveStrength: 0.85,
    alwaysLit: true,
  });
  const innerFlameMat = createHearthlightMaterial(shared, {
    color: '#FFF3C4',
    emissive: '#FFE48C',
    emissiveStrength: 0.95,
    alwaysLit: true,
  });
  const f1 = new THREE.Mesh(new THREE.ConeGeometry(0.058, 0.15, 7), outerFlameMat);
  f1.position.set(0, 0.065, 0);
  flameGroup.add(f1);
  const f2 = new THREE.Mesh(new THREE.ConeGeometry(0.036, 0.11, 6), outerFlameMat);
  f2.position.set(-0.04, 0.045, 0.01);
  f2.rotation.z = 0.18;
  flameGroup.add(f2);
  const f3 = new THREE.Mesh(new THREE.ConeGeometry(0.034, 0.10, 6), outerFlameMat);
  f3.position.set(0.04, 0.045, 0.01);
  f3.rotation.z = -0.18;
  flameGroup.add(f3);
  const fCore = new THREE.Mesh(new THREE.ConeGeometry(0.032, 0.095, 6), innerFlameMat);
  fCore.position.set(0, 0.042, 0.016);
  flameGroup.add(fCore);
  g.add(flameGroup);
  animRefs.flameGroup = flameGroup;

  // Brick chimney rising neatly off the top-back
  const chimney = setMatColorMesh(makeRoundedSlab(0.16, 0.38, 0.16, 0.028), brickMat, 0.018);
  chimney.position.set(0.0, 0.56, -0.15);
  g.add(chimney);

  const chimCap = setMatColorMesh(makeRoundedSlab(0.21, 0.05, 0.21, 0.018), stoneMat, 0.014);
  chimCap.position.set(0.0, 0.76, -0.15);
  g.add(chimCap);

  const sootPot = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.062, 0.08, 8), darkSootMat);
  sootPot.position.set(0.0, 0.80, -0.15);
  g.add(sootPot);
  animRefs.smokeAnchor = new THREE.Vector3(0.0, 0.88, -0.15);

  // Warm additive glow halos on oven mouth & chimney embers (rich golden-amber, non-blown-out)
  const hearthHalo = makeGlowHaloSprite(1.22, 0.27, '#FFB14F');
  hearthHalo.position.set(0, 0.24, 0.24);
  g.add(hearthHalo);
  const chimneyHalo = makeGlowHaloSprite(0.66, 0.15, '#FF9E3D');
  chimneyHalo.position.set(0, 0.86, -0.15);
  g.add(chimneyHalo);
  animRefs.hearthGlowHalo = hearthHalo;
  animRefs.glowHalos = [hearthHalo, chimneyHalo];

  // Stacked firewood log pile on left side
  const logGeo = new THREE.CylinderGeometry(0.033, 0.034, 0.18, 7);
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
    const log = setMatColorMesh(logGeo, barkMat, 0.008);
    log.position.set(lx, ly, lz);
    g.add(log);
    const endCap = new THREE.Mesh(new THREE.CircleGeometry(0.029, 7), cutWoodMat);
    endCap.rotation.y = Math.PI * 0.5;
    endCap.position.set(lx + 0.091, ly, lz);
    g.add(endCap);
  }

  // Cozy wooden barrel + crate on right side
  const barrel = buildBarrel(shared, 0.92);
  barrel.position.set(0.32, 0.042, 0.05);
  g.add(barrel);

  const crate = setMatColorMesh(makeRoundedSlab(0.14, 0.12, 0.14, 0.015), woodMat, 0.012);
  crate.position.set(0.28, 0.10, 0.22);
  crate.rotation.y = 0.24;
  g.add(crate);

  // Two short corner wooden lantern poles framing the hearth patio
  const lanternGlowMat = createHearthlightMaterial(shared, {
    color: PALETTE.creamLight,
    emissive: PALETTE.amberGlow,
    emissiveStrength: 0.95,
    alwaysLit: true,
  });
  for (const side of [-1, 1]) {
    const pole = setMatColorMesh(new THREE.CylinderGeometry(0.02, 0.025, 0.36, 7), woodMat, 0.009);
    pole.position.set(side * 0.34, 0.22, 0.30);
    g.add(pole);

    const arm = new THREE.Mesh(makeRoundedSlab(0.10, 0.022, 0.024, 0.006), ironMat);
    arm.position.set(side * 0.30, 0.39, 0.30);
    g.add(arm);

    const bulb = setMatColorMesh(new THREE.OctahedronGeometry(0.042, 1), lanternGlowMat, 0.009);
    bulb.position.set(side * 0.265, 0.345, 0.30);
    g.add(bulb);

    const cap = new THREE.Mesh(new THREE.ConeGeometry(0.052, 0.036, 6), ironMat);
    cap.position.set(side * 0.265, 0.382, 0.30);
    g.add(cap);
  }
  animRefs.lanternGlowMat = lanternGlowMat;

  return g;
}

function buildCobblePathProp(shared: HearthlightUniforms, rng: () => number): THREE.Group {
  const g = new THREE.Group();
  const cobbleMat = createHearthlightMaterial(shared, {
    color: '#D2C0A4',
    map: getCobbleTexture(),
    uvScale: [1.35, 1.35],
    inkBias: 0.14,
  });
  const woodMat = createHearthlightMaterial(shared, {
    color: '#A57850',
    map: getWoodTexture(),
    uvScale: [1, 1],
  });

  // Slightly raised rounded cobble slab inlay
  const inlay = setMatColorMesh(makeRoundedSlab(0.84, 0.045, 0.84, 0.06, 2), cobbleMat, 0.012, 34);
  inlay.position.y = 0.018;
  g.add(inlay);

  // Corner stepping stones for natural blended edges
  for (let i = 0; i < 4; i++) {
    const sx = (i % 2 === 0 ? -1 : 1) * (0.37 + rng() * 0.05);
    const sz = (i < 2 ? -1 : 1) * (0.37 + rng() * 0.05);
    const stone = setMatColorMesh(new THREE.CylinderGeometry(0.075, 0.085, 0.036, 8), cobbleMat, 0.008);
    stone.position.set(sx, 0.014, sz);
    g.add(stone);
  }

  // Tiny picket fence accent on one edge (keeps road clear & readable!)
  const fenceSide = Math.floor(rng() * 4);
  const fenceGroup = new THREE.Group();
  fenceGroup.rotation.y = fenceSide * (Math.PI * 0.5);
  const fenceZ = -0.43;
  for (const px of [-0.26, 0.0, 0.26]) {
    const post = setMatColorMesh(makeRoundedSlab(0.045, 0.16, 0.04, 0.01), woodMat, 0.009);
    post.position.set(px, 0.09, fenceZ);
    fenceGroup.add(post);
  }
  const rail = setMatColorMesh(makeRoundedSlab(0.58, 0.028, 0.026, 0.008), woodMat, 0.008);
  rail.position.set(0, 0.125, fenceZ);
  fenceGroup.add(rail);
  const flower = buildTinyFlower(shared, rng() > 0.5 ? '#F6E8C8' : '#E8B7A6', rng);
  flower.position.set(0.14, 0.02, -0.37);
  fenceGroup.add(flower);
  g.add(fenceGroup);

  return g;
}

function buildBridgeProp(shared: HearthlightUniforms): THREE.Group {
  const g = new THREE.Group();
  const woodMat = createHearthlightMaterial(shared, {
    color: '#A5754A',
    map: getWoodTexture(),
    uvScale: [1.5, 1.0],
    inkBias: 0.16,
  });
  const darkWoodMat = createHearthlightMaterial(shared, {
    color: '#765031',
    map: getWoodTexture(),
    uvScale: [1.0, 1.0],
  });
  const ironMat = createHearthlightMaterial(shared, { color: '#473D38' });

  // Vertical pilings planted down into the creek bed + subtle water foam rings
  const foamRingMat = createHearthlightMaterial(shared, {
    color: '#F2EFE6',
    alpha: 0.42,
    doubleSided: true,
    inkBias: 0.0,
  });
  for (const px of [-0.36, 0.36]) {
    for (const pz of [-0.32, 0.32]) {
      const pile = setMatColorMesh(new THREE.CylinderGeometry(0.045, 0.05, 0.38, 7), darkWoodMat, 0.012);
      pile.position.set(px, 0.08, pz);
      g.add(pile);

      const foam = new THREE.Mesh(new THREE.RingGeometry(0.052, 0.105, 10), foamRingMat);
      foam.rotation.x = -Math.PI * 0.5;
      foam.position.set(px, 0.015, pz);
      foam.raycast = () => {};
      g.add(foam);
    }
  }

  // Arched wooden plank deck (9 beveled individual planks!)
  const plankCount = 9;
  const deckHalfLen = 0.54;
  for (let i = 0; i < plankCount; i++) {
    const t = i / (plankCount - 1); // 0..1
    const px = -deckHalfLen + t * deckHalfLen * 2;
    const archH = Math.sin(t * Math.PI) * 0.14;
    const slope = Math.cos(t * Math.PI) * Math.PI * 0.14;
    const plank = setMatColorMesh(makeRoundedSlab(0.115, 0.045, 0.68, 0.012), woodMat, 0.01, 40);
    plank.position.set(px, 0.10 + archH, 0);
    plank.rotation.z = slope * 0.65;
    g.add(plank);
  }

  // Curved side stringers + arched timber handrails
  for (const side of [-1, 1]) {
    const zRail = side * 0.32;
    const railCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.52, 0.32, zRail),
      new THREE.Vector3(-0.24, 0.42, zRail),
      new THREE.Vector3(0.0, 0.45, zRail),
      new THREE.Vector3(0.24, 0.42, zRail),
      new THREE.Vector3(0.52, 0.32, zRail),
    ]);
    const handrail = setMatColorMesh(new THREE.TubeGeometry(railCurve, 14, 0.026, 6, false), darkWoodMat, 0.01);
    g.add(handrail);

    const beamCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.52, 0.09, zRail),
      new THREE.Vector3(0.0, 0.23, zRail),
      new THREE.Vector3(0.52, 0.09, zRail),
    ]);
    const beam = setMatColorMesh(new THREE.TubeGeometry(beamCurve, 12, 0.032, 6, false), darkWoodMat, 0.01);
    g.add(beam);

    // Posts along handrail
    for (const px of [-0.50, -0.25, 0.0, 0.25, 0.50]) {
      const nt = (px + 0.52) / 1.04;
      const baseY = 0.09 + Math.sin(nt * Math.PI) * 0.14;
      const postH = px === -0.50 || px === 0.50 ? 0.26 : 0.23;
      const post = setMatColorMesh(makeRoundedSlab(0.05, postH, 0.05, 0.012), woodMat, 0.01);
      post.position.set(px, baseY + postH * 0.5, zRail);
      g.add(post);

      // Decorative rounded post cap on bridge ends
      if (Math.abs(px) > 0.45) {
        const cap = new THREE.Mesh(new THREE.SphereGeometry(0.032, 7, 5), ironMat);
        cap.position.set(px, baseY + postH + 0.015, zRail);
        g.add(cap);
      }
    }
  }

  return g;
}

function buildLanternPostProp(
  shared: HearthlightUniforms,
  animRefs: BuiltTileAnimRefs
): THREE.Group {
  const g = new THREE.Group();
  const stoneMat = createHearthlightMaterial(shared, {
    color: '#BFA98B',
    map: getCobbleTexture(),
    uvScale: [1.0, 1.0],
  });
  const ironMat = createHearthlightMaterial(shared, { color: '#3E332E', inkBias: 0.2 });
  const woodMat = createHearthlightMaterial(shared, { color: '#7D5638', map: getWoodTexture() });

  // Stone plinth base
  const plinth = setMatColorMesh(new THREE.CylinderGeometry(0.18, 0.22, 0.11, 8), stoneMat, 0.016, 36);
  plinth.position.y = 0.055;
  g.add(plinth);

  // Subtle moss tuft on plinth edge
  const mossMat = createHearthlightMaterial(shared, { color: '#76964B', isFoliage: true });
  const moss = new THREE.Mesh(new THREE.SphereGeometry(0.055, 6, 4), mossMat);
  moss.scale.set(1.3, 0.55, 0.9);
  moss.position.set(-0.14, 0.10, 0.08);
  g.add(moss);

  // Main sturdy timber/iron lamppost
  const post = setMatColorMesh(new THREE.CylinderGeometry(0.032, 0.044, 0.62, 8), woodMat, 0.014);
  post.position.y = 0.40;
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
    new THREE.Vector3(0.04, 0.78, 0),
    new THREE.Vector3(0.18, 0.80, 0),
    new THREE.Vector3(0.24, 0.73, 0),
  ]);
  const arm = setMatColorMesh(new THREE.TubeGeometry(armCurve, 10, 0.018, 6, false), ironMat, 0.008);
  litOverlay.add(arm);

  // Decorative hanging scroll brace
  const brace = new THREE.Mesh(new THREE.TorusGeometry(0.05, 0.009, 5, 10), ironMat);
  brace.position.set(0.06, 0.67, 0);
  litOverlay.add(brace);

  // Lantern housing cap + base + amber glass bulb
  const lCap = setMatColorMesh(new THREE.ConeGeometry(0.088, 0.065, 6), ironMat, 0.012);
  lCap.position.set(0.24, 0.68, 0);
  litOverlay.add(lCap);

  const lanternGlowMat = createHearthlightMaterial(shared, {
    color: PALETTE.creamLight,
    emissive: PALETTE.amberGlow,
    emissiveStrength: 1.05,
    alwaysLit: true,
  });
  const bulb = setMatColorMesh(new THREE.CylinderGeometry(0.064, 0.052, 0.115, 6), lanternGlowMat, 0.012);
  bulb.position.set(0.24, 0.60, 0);
  litOverlay.add(bulb);

  const lFoot = new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.036, 0.03, 6), ironMat);
  lFoot.position.set(0.24, 0.53, 0);
  litOverlay.add(lFoot);

  // Soft additive warm glow halo around lit lantern bulb (hidden automatically when snuffed)
  const postHalo = makeGlowHaloSprite(0.88, 0.22, '#FFB14F');
  postHalo.position.set(0.24, 0.60, 0);
  litOverlay.add(postHalo);
  animRefs.glowHalos = [postHalo];

  // Warm faint ground halo ring when lit
  const haloGeo = new THREE.RingGeometry(0.24, 0.34, 20);
  haloGeo.rotateX(-Math.PI * 0.5);
  const haloMat = createHearthlightMaterial(shared, {
    color: PALETTE.amberGlow,
    emissive: PALETTE.amberGlow,
    emissiveStrength: 0.35,
    alpha: 0.32,
    alwaysLit: true,
  });
  const halo = new THREE.Mesh(haloGeo, haloMat);
  halo.position.y = 0.014;
  halo.raycast = () => {};
  litOverlay.add(halo);

  g.add(litOverlay);

  // --- SNUFFED OVERLAY ---
  const snuffedOverlay = new THREE.Group();
  snuffedOverlay.name = 'lantern_snuffed_overlay';
  snuffedOverlay.visible = false;

  const bentArm = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0.63, 0),
    new THREE.Vector3(0.06, 0.72, 0.02),
    new THREE.Vector3(0.19, 0.67, 0.04),
    new THREE.Vector3(0.23, 0.59, 0.05),
  ]);
  const sArm = setMatColorMesh(new THREE.TubeGeometry(bentArm, 8, 0.018, 6, false), ironMat, 0.008);
  snuffedOverlay.add(sArm);

  const coldGlassMat = createHearthlightMaterial(shared, { color: '#535867', inkBias: 0.25 });
  const deadBulb = setMatColorMesh(new THREE.CylinderGeometry(0.058, 0.048, 0.11, 6), coldGlassMat, 0.012);
  deadBulb.position.set(0.23, 0.49, 0.05);
  deadBulb.rotation.z = -0.22;
  snuffedOverlay.add(deadBulb);

  const deadCap = setMatColorMesh(new THREE.ConeGeometry(0.084, 0.06, 6), ironMat, 0.01);
  deadCap.position.set(0.248, 0.555, 0.05);
  deadCap.rotation.z = -0.32;
  snuffedOverlay.add(deadCap);

  // Subtle ash ring on plinth
  const ashMat = createHearthlightMaterial(shared, { color: '#39373E', alpha: 0.55 });
  const ash = new THREE.Mesh(new THREE.CircleGeometry(0.26, 12), ashMat);
  ash.rotation.x = -Math.PI * 0.5;
  ash.position.y = 0.015;
  snuffedOverlay.add(ash);

  g.add(snuffedOverlay);

  animRefs.litOverlay = litOverlay;
  animRefs.snuffedOverlay = snuffedOverlay;
  animRefs.lanternBulb = bulb;
  animRefs.lanternGlowMat = lanternGlowMat;
  return g;
}

function buildSquirrelBelfryProp(
  shared: HearthlightUniforms,
  animRefs: BuiltTileAnimRefs
): THREE.Group {
  const g = new THREE.Group();
  const woodMat = createHearthlightMaterial(shared, {
    color: '#A17147',
    map: getWoodTexture(),
    uvScale: [1.5, 1.0],
  });
  const thatchMat = createHearthlightMaterial(shared, {
    color: '#DFBE7A',
    map: getThatchTexture(),
    uvScale: [2.2, 1.2],
  });
  const brassMat = createHearthlightMaterial(shared, {
    color: '#D9A744',
    emissive: '#9B6F1C',
    emissiveStrength: 0.16,
  });
  const acornMat = createHearthlightMaterial(shared, { color: '#7D512D' });
  const acornCapMat = createHearthlightMaterial(shared, { color: '#4B3220' });

  // Four angled timber stilts with diagonal cross-braces
  const stiltPts: Array<[number, number]> = [
    [-0.22, -0.22],
    [0.22, -0.22],
    [-0.22, 0.22],
    [0.22, 0.22],
  ];
  for (const [sx, sz] of stiltPts) {
    const leg = setMatColorMesh(new THREE.CylinderGeometry(0.028, 0.036, 0.44, 6), woodMat, 0.01);
    leg.position.set(sx * 0.88, 0.21, sz * 0.88);
    leg.rotation.z = sx > 0 ? 0.14 : -0.14;
    leg.rotation.x = sz > 0 ? -0.14 : 0.14;
    g.add(leg);
  }
  // Cross brace rails
  for (const side of [-1, 1]) {
    const brace = new THREE.Mesh(makeRoundedSlab(0.46, 0.026, 0.026, 0.006), woodMat);
    brace.position.set(0, 0.20, side * 0.20);
    brace.rotation.z = side * 0.48;
    g.add(brace);
  }

  // Lookout platform floor
  const deck = setMatColorMesh(makeRoundedSlab(0.46, 0.055, 0.46, 0.02), woodMat, 0.014, 34);
  deck.position.y = 0.42;
  g.add(deck);

  // Active light ring on lookout platform (glows when connected to Hearth!)
  const ringGeo = new THREE.RingGeometry(0.28, 0.36, 20);
  ringGeo.rotateX(-Math.PI * 0.5);
  const ringMat = createHearthlightMaterial(shared, {
    color: PALETTE.amberGlow,
    emissive: PALETTE.amberGlow,
    emissiveStrength: 0.42,
    alpha: 0.48,
    alwaysLit: true,
  });
  const belfryRing = new THREE.Mesh(ringGeo, ringMat);
  belfryRing.position.y = 0.018;
  belfryRing.raycast = () => {};
  g.add(belfryRing);
  animRefs.belfryRing = belfryRing;

  // Arched perimeter railing + 4 roof corner posts
  for (const [sx, sz] of stiltPts) {
    const post = setMatColorMesh(new THREE.CylinderGeometry(0.022, 0.024, 0.34, 6), woodMat, 0.009);
    post.position.set(sx * 0.86, 0.60, sz * 0.86);
    g.add(post);
  }
  for (let side = 0; side < 4; side++) {
    const railGroup = new THREE.Group();
    railGroup.rotation.y = side * Math.PI * 0.5;
    const topRail = new THREE.Mesh(makeRoundedSlab(0.40, 0.026, 0.026, 0.006), woodMat);
    topRail.position.set(0, 0.56, 0.195);
    railGroup.add(topRail);
    g.add(railGroup);
  }

  // Woven acorn basket sitting on the lookout deck
  const basket = setMatColorMesh(new THREE.CylinderGeometry(0.085, 0.068, 0.08, 8), thatchMat, 0.01);
  basket.position.set(-0.08, 0.49, 0.05);
  g.add(basket);
  for (let a = 0; a < 3; a++) {
    const ox = (a - 1) * 0.032;
    const oz = a === 1 ? -0.022 : 0.02;
    const nut = new THREE.Mesh(new THREE.SphereGeometry(0.026, 6, 5), acornMat);
    nut.position.set(-0.08 + ox, 0.535, 0.05 + oz);
    g.add(nut);
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.028, 6, 4, 0, Math.PI * 2, 0, Math.PI * 0.5), acornCapMat);
    cap.position.set(-0.08 + ox, 0.542, 0.05 + oz);
    g.add(cap);
  }

  // Scalloped golden conical thatch roof
  const roof = setMatColorMesh(new THREE.ConeGeometry(0.36, 0.28, 10), thatchMat, 0.02);
  roof.position.y = 0.88;
  g.add(roof);

  // Cute wooden ridge finial
  const finial = new THREE.Mesh(new THREE.SphereGeometry(0.034, 7, 5), brassMat);
  finial.position.y = 1.03;
  g.add(finial);

  // Swinging miniature brass bell beneath the eave
  const bellPivot = new THREE.Group();
  bellPivot.position.set(0.02, 0.75, 0.06);
  const bellPts = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.018, -0.01),
    new THREE.Vector2(0.032, -0.06),
    new THREE.Vector2(0.055, -0.095),
    new THREE.Vector2(0.0, -0.095),
  ];
  const bellBody = setMatColorMesh(new THREE.LatheGeometry(bellPts, 10), brassMat, 0.009);
  bellPivot.add(bellBody);
  const clapper = new THREE.Mesh(new THREE.SphereGeometry(0.014, 6, 5), acornCapMat);
  clapper.position.y = -0.10;
  bellPivot.add(clapper);
  g.add(bellPivot);
  animRefs.bell = bellPivot;

  // Mini glowing lantern hanging on front corner post
  const lanternGlowMat = createHearthlightMaterial(shared, {
    color: PALETTE.creamLight,
    emissive: PALETTE.amberGlow,
    emissiveStrength: 0.78,
    alwaysLit: true,
  });
  const miniBulb = setMatColorMesh(new THREE.OctahedronGeometry(0.036, 1), lanternGlowMat, 0.008);
  miniBulb.position.set(0.22, 0.65, 0.22);
  g.add(miniBulb);
  const belfryHalo = makeGlowHaloSprite(0.52, 0.15, '#FFB14F');
  belfryHalo.position.set(0.22, 0.65, 0.22);
  g.add(belfryHalo);
  animRefs.lanternBulb = miniBulb;
  animRefs.lanternGlowMat = lanternGlowMat;
  animRefs.glowHalos = [belfryHalo];

  return g;
}

function buildBerryPatchProp(shared: HearthlightUniforms, rng: () => number): THREE.Group {
  const g = new THREE.Group();
  const soilMat = createHearthlightMaterial(shared, { color: '#5A3E2A', inkBias: 0.18 });
  const woodMat = createHearthlightMaterial(shared, { color: '#A3774F', map: getWoodTexture() });
  const bushMatA = createHearthlightMaterial(shared, { color: '#6E9546', isFoliage: true });
  const bushMatB = createHearthlightMaterial(shared, { color: '#84AB57', isFoliage: true });
  const berryMat = createHearthlightMaterial(shared, {
    color: PALETTE.berryRed,
    emissive: '#8A1C22',
    emissiveStrength: 0.18,
  });
  const brightBerryMat = createHearthlightMaterial(shared, {
    color: '#D85156',
    emissive: '#9B2226',
    emissiveStrength: 0.22,
  });

  // Low split-rail timber garden fence framing the patch
  const posts: Array<[number, number]> = [
    [-0.41, -0.41],
    [0.41, -0.41],
    [-0.41, 0.41],
    [0.41, 0.41],
  ];
  for (const [px, pz] of posts) {
    const p = setMatColorMesh(makeRoundedSlab(0.055, 0.18, 0.055, 0.012), woodMat, 0.01);
    p.position.set(px, 0.09, pz);
    g.add(p);
  }
  for (const sz of [-0.41, 0.41]) {
    const rail = new THREE.Mesh(makeRoundedSlab(0.84, 0.03, 0.025, 0.008), woodMat);
    rail.position.set(0, 0.11, sz);
    g.add(rail);
  }
  for (const sx of [-0.41, 0.41]) {
    const rail = new THREE.Mesh(makeRoundedSlab(0.025, 0.03, 0.84, 0.008), woodMat);
    rail.position.set(sx, 0.11, 0);
    g.add(rail);
  }

  // Three rounded rich tilled soil mounds
  for (let row = -1; row <= 1; row++) {
    const ridge = setMatColorMesh(makeRoundedSlab(0.68, 0.065, 0.18, 0.03), soilMat, 0.01);
    ridge.position.set(0, 0.032, row * 0.23);
    g.add(ridge);

    // Leafy berry bushes along each row
    for (let col = -1; col <= 1; col++) {
      if (row === 1 && col === 1) continue; // reserve corner for berry basket
      const bx = col * 0.21 + (rng() - 0.5) * 0.04;
      const bz = row * 0.23 + (rng() - 0.5) * 0.03;
      const r = 0.095 + rng() * 0.025;
      const bush = setMatColorMesh(
        new THREE.IcosahedronGeometry(r, 1),
        (row + col) % 2 === 0 ? bushMatA : bushMatB,
        0.014
      );
      bush.scale.set(1.08, 0.85, 1.05);
      bush.position.set(bx, 0.125, bz);
      g.add(bush);

      // Vibrant crimson watercolor berries dotted around the bush!
      const bCount = 4 + Math.floor(rng() * 2);
      for (let b = 0; b < bCount; b++) {
        const ang = rng() * Math.PI * 2;
        const elev = 0.2 + rng() * 0.7;
        const dot = new THREE.Mesh(
          new THREE.SphereGeometry(0.024 + rng() * 0.006, 6, 5),
          b % 2 === 0 ? berryMat : brightBerryMat
        );
        dot.position.set(
          bx + Math.cos(ang) * r * Math.cos(elev) * 1.02,
          0.125 + Math.sin(elev) * r * 0.88,
          bz + Math.sin(ang) * r * Math.cos(elev) * 1.02
        );
        g.add(dot);
      }
    }
  }

  // Cute brimming berry basket tucked in corner
  const basket = setMatColorMesh(
    new THREE.CylinderGeometry(0.085, 0.068, 0.08, 8),
    createHearthlightMaterial(shared, { color: '#D1AC66', map: getThatchTexture() }),
    0.01
  );
  basket.position.set(0.24, 0.055, 0.24);
  g.add(basket);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    const berry = new THREE.Mesh(new THREE.SphereGeometry(0.025, 6, 5), brightBerryMat);
    berry.position.set(0.24 + Math.cos(a) * 0.032, 0.10, 0.24 + Math.sin(a) * 0.032);
    g.add(berry);
  }

  return g;
}

function buildBrambleHedgeProp(shared: HearthlightUniforms, rng: () => number): THREE.Group {
  const g = new THREE.Group();
  const stoneMat = createHearthlightMaterial(shared, { color: '#8A8374', inkBias: 0.18 });
  const hedgeDark = createHearthlightMaterial(shared, { color: '#475C34', isFoliage: true, inkBias: 0.22 });
  const hedgeMid = createHearthlightMaterial(shared, { color: '#394D32', isFoliage: true, inkBias: 0.22 });
  const vineMat = createHearthlightMaterial(shared, { color: '#3F281B', inkBias: 0.25 });
  const budMat = createHearthlightMaterial(shared, { color: '#B488A5' });

  // Mossy anchor stones
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + rng() * 0.5;
    const stone = setMatColorMesh(new THREE.IcosahedronGeometry(0.11 + rng() * 0.04, 1), stoneMat, 0.014);
    stone.scale.set(1.2, 0.65, 1.0);
    stone.position.set(Math.cos(a) * 0.24, 0.045, Math.sin(a) * 0.24);
    g.add(stone);
  }

  // Dense thorny briar puff clusters
  const puffCoords: Array<[number, number, number, number]> = [
    [-0.18, 0.16, 0.06, 0.18],
    [0.16, 0.18, -0.05, 0.19],
    [0.0, 0.22, 0.08, 0.21],
    [-0.08, 0.15, -0.18, 0.16],
    [0.20, 0.14, 0.18, 0.15],
  ];
  for (let i = 0; i < puffCoords.length; i++) {
    const [x, y, z, r] = puffCoords[i];
    const puff = setMatColorMesh(
      new THREE.IcosahedronGeometry(r, 1),
      i % 2 === 0 ? hedgeDark : hedgeMid,
      0.018
    );
    puff.scale.set(1.1, 0.86, 1.04);
    puff.position.set(x, y, z);
    g.add(puff);
  }

  // Dramatic arching dark-brown thorny vines crisscrossing over the hedge
  for (let v = 0; v < 4; v++) {
    const rot = (v / 4) * Math.PI + rng() * 0.35;
    const vCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(Math.cos(rot) * -0.40, 0.02, Math.sin(rot) * -0.40),
      new THREE.Vector3(Math.cos(rot) * -0.16, 0.42 + rng() * 0.08, Math.sin(rot) * -0.16),
      new THREE.Vector3(Math.cos(rot) * 0.18, 0.38 + rng() * 0.08, Math.sin(rot) * 0.18),
      new THREE.Vector3(Math.cos(rot) * 0.40, 0.02, Math.sin(rot) * 0.40),
    ]);
    const vine = setMatColorMesh(new THREE.TubeGeometry(vCurve, 12, 0.02, 5, false), vineMat, 0.008);
    g.add(vine);

    // Sharp little thorns along each vine arc
    for (const t of [0.22, 0.42, 0.62, 0.78]) {
      const pt = vCurve.getPoint(t);
      const thorn = new THREE.Mesh(new THREE.ConeGeometry(0.018, 0.068, 4), vineMat);
      thorn.position.copy(pt).add(new THREE.Vector3(0, 0.028, 0));
      thorn.rotation.z = (rng() - 0.5) * 0.8;
      thorn.rotation.x = (rng() - 0.5) * 0.8;
      g.add(thorn);
    }
  }

  // Sparse tiny pale-violet wildflower buds
  for (let b = 0; b < 4; b++) {
    const bud = new THREE.Mesh(new THREE.SphereGeometry(0.02, 6, 4), budMat);
    bud.position.set((rng() - 0.5) * 0.42, 0.25 + rng() * 0.14, (rng() - 0.5) * 0.36);
    g.add(bud);
  }

  return g;
}

function buildCottageProp(
  shared: HearthlightUniforms,
  animRefs: BuiltTileAnimRefs
): THREE.Group {
  const g = new THREE.Group();
  const plasterMat = createHearthlightMaterial(shared, { color: '#EBE0CC', inkBias: 0.14 });
  const stoneMat = createHearthlightMaterial(shared, {
    color: '#BFA98B',
    map: getCobbleTexture(),
    uvScale: [1.5, 0.8],
  });
  const woodMat = createHearthlightMaterial(shared, { color: '#7D5436', map: getWoodTexture() });
  const thatchMat = createHearthlightMaterial(shared, {
    color: '#DCBA74',
    map: getThatchTexture(),
    uvScale: [2.6, 1.4],
  });
  const brickMat = createHearthlightMaterial(shared, { color: '#A56D56', map: getBrickTexture() });
  const windowGlowMat = createHearthlightMaterial(shared, {
    color: PALETTE.creamLight,
    emissive: PALETTE.amberGlow,
    emissiveStrength: 0.72,
    alwaysLit: true,
  });

  // Rounded stone cottage foundation
  const base = setMatColorMesh(new THREE.CylinderGeometry(0.32, 0.35, 0.11, 14), stoneMat, 0.016);
  base.position.y = 0.055;
  g.add(base);

  // Cozy cylindrical cream plaster wall
  const wall = setMatColorMesh(new THREE.CylinderGeometry(0.285, 0.30, 0.32, 14), plasterMat, 0.018);
  wall.position.y = 0.25;
  g.add(wall);

  // Cute wooden half-timbering band
  const beam = new THREE.Mesh(new THREE.TorusGeometry(0.295, 0.014, 6, 14), woodMat);
  beam.rotation.x = Math.PI * 0.5;
  beam.position.y = 0.37;
  g.add(beam);

  // Overhanging plump conical golden straw roof
  const roof = setMatColorMesh(new THREE.ConeGeometry(0.42, 0.42, 14), thatchMat, 0.022);
  roof.position.y = 0.59;
  g.add(roof);

  // Slight scalloped brim ring under thatch eave
  const brim = setMatColorMesh(new THREE.TorusGeometry(0.38, 0.036, 6, 14), thatchMat, 0.012);
  brim.rotation.x = Math.PI * 0.5;
  brim.position.y = 0.395;
  g.add(brim);

  // Cute crooked brick chimney
  const chim = setMatColorMesh(makeRoundedSlab(0.11, 0.28, 0.11, 0.02), brickMat, 0.012);
  chim.position.set(0.19, 0.62, -0.10);
  chim.rotation.z = -0.06;
  g.add(chim);
  animRefs.smokeAnchor = new THREE.Vector3(0.20, 0.80, -0.10);
  animRefs.cottageSmokeAnchor = animRefs.smokeAnchor;

  // Arched wooden front door + brass knob + doorstep
  const doorFrame = setMatColorMesh(makeRoundedSlab(0.145, 0.21, 0.055, 0.028), woodMat, 0.01);
  doorFrame.position.set(0, 0.18, 0.28);
  g.add(doorFrame);
  const knob = new THREE.Mesh(
    new THREE.SphereGeometry(0.014, 6, 5),
    createHearthlightMaterial(shared, { color: '#E0B24F' })
  );
  knob.position.set(0.038, 0.175, 0.312);
  g.add(knob);
  const step = setMatColorMesh(makeRoundedSlab(0.19, 0.04, 0.12, 0.014), stoneMat, 0.008);
  step.position.set(0, 0.022, 0.34);
  g.add(step);

  // Two glowing amber round windows (pushed slightly outside plaster wall radius ~0.292)
  const winHalos: THREE.Sprite[] = [];
  for (const side of [-1, 1]) {
    const winAng = side * 0.92;
    const wFrame = new THREE.Mesh(new THREE.TorusGeometry(0.058, 0.014, 6, 12), woodMat);
    wFrame.position.set(Math.sin(winAng) * 0.308, 0.26, Math.cos(winAng) * 0.308);
    wFrame.rotation.y = winAng;
    g.add(wFrame);
    const wGlass = new THREE.Mesh(new THREE.CircleGeometry(0.054, 10), windowGlowMat);
    wGlass.position.set(Math.sin(winAng) * 0.302, 0.26, Math.cos(winAng) * 0.302);
    wGlass.rotation.y = winAng;
    g.add(wGlass);

    const wHalo = makeGlowHaloSprite(0.42, 0.14, '#FFB14F');
    wHalo.position.set(Math.sin(winAng) * 0.34, 0.26, Math.cos(winAng) * 0.34);
    g.add(wHalo);
    winHalos.push(wHalo);
  }
  animRefs.lanternGlowMat = windowGlowMat;
  animRefs.glowHalos = winHalos;

  return g;
}

// ---------------------------------------------------------------------------
// Heroic Dormant / Lit Landmarks
// ---------------------------------------------------------------------------

function buildWatermillLandmark(
  shared: HearthlightUniforms,
  animRefs: BuiltTileAnimRefs
): THREE.Group {
  const g = new THREE.Group();
  const stoneMat = createHearthlightMaterial(shared, {
    color: '#AEA08A',
    map: getCobbleTexture(),
    uvScale: [1.6, 1.0],
  });
  const plasterMat = createHearthlightMaterial(shared, { color: '#E8DBC3' });
  const woodMat = createHearthlightMaterial(shared, {
    color: '#93643E',
    map: getWoodTexture(),
    uvScale: [1.5, 1.0],
  });
  const roofMat = createHearthlightMaterial(shared, {
    color: '#9E5A44',
    map: getBrickTexture(),
    uvScale: [2.2, 1.8],
  });
  const brickMat = createHearthlightMaterial(shared, { color: '#9A634C', map: getBrickTexture() });
  const ironMat = createHearthlightMaterial(shared, { color: '#423934' });

  // Solid stone foundation base
  const found = setMatColorMesh(makeRoundedSlab(0.68, 0.22, 0.62, 0.04), stoneMat, 0.018, 34);
  found.position.set(-0.08, 0.09, -0.06);
  g.add(found);

  // Main timber-and-plaster mill house
  const house = setMatColorMesh(makeRoundedSlab(0.58, 0.48, 0.50, 0.03), plasterMat, 0.02, 34);
  house.position.set(-0.08, 0.42, -0.08);
  g.add(house);

  // Half-timber corner posts
  for (const sx of [-0.36, 0.20]) {
    for (const sz of [-0.32, 0.16]) {
      const post = new THREE.Mesh(makeRoundedSlab(0.055, 0.50, 0.055, 0.01), woodMat);
      post.position.set(sx, 0.42, sz);
      g.add(post);
    }
  }

  // Steeply pitched red-ochre shingle roof (prism via extruded triangle)
  const tri = new THREE.Shape();
  tri.moveTo(-0.34, 0);
  tri.lineTo(0.34, 0);
  tri.lineTo(0, 0.36);
  tri.closePath();
  const roofGeo = new THREE.ExtrudeGeometry(tri, {
    depth: 0.72,
    bevelEnabled: true,
    bevelThickness: 0.02,
    bevelSize: 0.02,
    bevelSegments: 2,
  });
  roofGeo.translate(0, 0, -0.36);
  roofGeo.rotateY(Math.PI * 0.5);
  const roof = setMatColorMesh(roofGeo, roofMat, 0.02, 30);
  roof.position.set(-0.08, 0.64, -0.08);
  g.add(roof);

  // Brick chimney
  const chim = setMatColorMesh(makeRoundedSlab(0.11, 0.32, 0.11, 0.018), brickMat, 0.012);
  chim.position.set(-0.28, 0.90, -0.20);
  g.add(chim);
  animRefs.smokeAnchor = new THREE.Vector3(-0.28, 1.09, -0.20);

  // Wooden door & dock pier extending forward (+Z)
  const door = setMatColorMesh(makeRoundedSlab(0.15, 0.22, 0.05, 0.015), woodMat, 0.01);
  door.position.set(-0.08, 0.30, 0.18);
  g.add(door);

  const dock = setMatColorMesh(makeRoundedSlab(0.46, 0.055, 0.34, 0.015), woodMat, 0.014, 34);
  dock.position.set(-0.06, 0.05, 0.33);
  g.add(dock);
  for (const bx of [-0.24, 0.12]) {
    const bollard = setMatColorMesh(new THREE.CylinderGeometry(0.032, 0.036, 0.14, 7), woodMat, 0.008);
    bollard.position.set(bx, 0.11, 0.45);
    g.add(bollard);
  }

  // Flour barrel beside the mill door
  const barrel = buildBarrel(shared, 0.95);
  barrel.position.set(-0.30, 0.18, 0.20);
  g.add(barrel);

  // Iconic rotating spoked waterwheel mounted on the east side (+X)
  const wheelPivot = new THREE.Group();
  wheelPivot.position.set(0.32, 0.28, -0.06);

  const rimOuter = setMatColorMesh(new THREE.TorusGeometry(0.27, 0.032, 7, 16), woodMat, 0.012);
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

    const paddle = setMatColorMesh(makeRoundedSlab(0.14, 0.028, 0.085, 0.006), woodMat, 0.008);
    paddle.position.set(0, Math.sin(a) * 0.27, Math.cos(a) * 0.27);
    paddle.rotation.x = -a;
    wheelPivot.add(paddle);
  }
  g.add(wheelPivot);
  animRefs.waterwheel = wheelPivot;

  // Hanging side lantern (cold grey when dormant -> rich amber when lit!)
  const lanternGlowMat = createHearthlightMaterial(shared, {
    color: '#6A6E7B',
    emissive: PALETTE.amberGlow,
    emissiveStrength: 0.0,
    alwaysLit: true,
  });
  const bracket = new THREE.Mesh(makeRoundedSlab(0.02, 0.02, 0.12, 0.005), ironMat);
  bracket.position.set(0.08, 0.52, 0.22);
  g.add(bracket);
  const bulb = setMatColorMesh(new THREE.OctahedronGeometry(0.048, 1), lanternGlowMat, 0.01);
  bulb.position.set(0.08, 0.46, 0.27);
  g.add(bulb);
  const wmHalo = makeGlowHaloSprite(0.70, 0.20, '#FFB14F');
  wmHalo.position.set(0.08, 0.46, 0.27);
  wmHalo.visible = false;
  g.add(wmHalo);
  animRefs.lanternBulb = bulb;
  animRefs.lanternGlowMat = lanternGlowMat;
  animRefs.glowHalos = [wmHalo];

  return g;
}

function buildHollowOakLandmark(
  shared: HearthlightUniforms,
  animRefs: BuiltTileAnimRefs,
  rng: () => number
): THREE.Group {
  const g = new THREE.Group();
  const barkMat = createHearthlightMaterial(shared, {
    color: '#7A5438',
    map: getBarkTexture(),
    uvScale: [2.0, 2.2],
  });
  const woodMat = createHearthlightMaterial(shared, {
    color: '#9F7045',
    map: getWoodTexture(),
    uvScale: [2.0, 1.0],
  });
  const brassMat = createHearthlightMaterial(shared, { color: '#D9A744' });
  const darkHoleMat = createHearthlightMaterial(shared, { color: '#2B1B12', alwaysLit: true });

  // Sweeping gnarled trunk
  const trunkPts = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.30, 0.0),
    new THREE.Vector2(0.24, 0.18),
    new THREE.Vector2(0.20, 0.56),
    new THREE.Vector2(0.23, 0.90),
    new THREE.Vector2(0.14, 1.08),
    new THREE.Vector2(0.0, 1.08),
  ];
  const trunk = setMatColorMesh(new THREE.LatheGeometry(trunkPts, 12), barkMat, 0.022);
  g.add(trunk);

  // Buttress roots gripping the moss
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 + rng() * 0.25;
    const rc = new THREE.CatmullRomCurve3([
      new THREE.Vector3(Math.cos(a) * 0.18, 0.26, Math.sin(a) * 0.18),
      new THREE.Vector3(Math.cos(a) * 0.30, 0.12, Math.sin(a) * 0.30),
      new THREE.Vector3(Math.cos(a) * 0.42, 0.0, Math.sin(a) * 0.42),
    ]);
    const root = setMatColorMesh(new THREE.TubeGeometry(rc, 6, 0.055, 6, false), barkMat, 0.012);
    g.add(root);
  }

  // Hollow arched doorway with warm interior glow bulb (clears flared trunk surface)
  const arch = setMatColorMesh(new THREE.TorusGeometry(0.10, 0.026, 7, 12, Math.PI), barkMat, 0.01);
  arch.position.set(0, 0.16, 0.245);
  g.add(arch);
  const hole = new THREE.Mesh(new THREE.CylinderGeometry(0.088, 0.088, 0.11, 10), darkHoleMat);
  hole.rotation.x = Math.PI * 0.5;
  hole.position.set(0, 0.15, 0.215);
  g.add(hole);

  const lanternGlowMat = createHearthlightMaterial(shared, {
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

  // Wrap-around circular wooden treehouse balcony deck & rustic railing
  const deck = setMatColorMesh(new THREE.CylinderGeometry(0.40, 0.38, 0.05, 14), woodMat, 0.014, 38);
  deck.position.y = 0.62;
  g.add(deck);
  const railRing = setMatColorMesh(new THREE.TorusGeometry(0.37, 0.02, 6, 16), woodMat, 0.01);
  railRing.rotation.x = Math.PI * 0.5;
  railRing.position.y = 0.74;
  g.add(railRing);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.018, 0.14, 5), woodMat);
    post.position.set(Math.cos(a) * 0.37, 0.68, Math.sin(a) * 0.37);
    g.add(post);
  }

  // Stout oak bough extending right with swinging brass bell
  const boughCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.14, 0.84, 0.04),
    new THREE.Vector3(0.36, 0.90, 0.12),
    new THREE.Vector3(0.48, 0.86, 0.18),
  ]);
  const bough = setMatColorMesh(new THREE.TubeGeometry(boughCurve, 7, 0.036, 6, false), barkMat, 0.01);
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
  const bellMesh = setMatColorMesh(new THREE.LatheGeometry(bellPts, 10), brassMat, 0.01);
  bellPivot.add(bellMesh);
  g.add(bellPivot);
  animRefs.bell = bellPivot;

  // Lush multi-puff storybook foliage canopy (gentle shader sway + slow breathing)
  const canopy = new THREE.Group();
  canopy.position.y = 1.12;
  const leafPalette = ['#698E45', '#7DA452', '#95B05A', '#56783A', '#88A653'];
  const puffs: Array<[number, number, number, number]> = [
    [0.0, 0.24, 0.0, 0.36],
    [-0.28, 0.08, 0.14, 0.27],
    [0.30, 0.06, -0.08, 0.28],
    [0.05, 0.02, -0.28, 0.26],
    [-0.10, 0.04, 0.28, 0.25],
    [0.22, 0.22, 0.18, 0.22],
    [-0.24, 0.25, -0.15, 0.23],
  ];
  puffs.forEach(([px, py, pz, r], idx) => {
    const fMat = createHearthlightMaterial(shared, {
      color: leafPalette[idx % leafPalette.length],
      isFoliage: true,
      unlitTint: '#C8B48F',
      inkBias: 0.12,
    });
    const puff = setMatColorMesh(new THREE.IcosahedronGeometry(r, 1), fMat, 0.024);
    puff.scale.set(1.12, 0.84, 1.06);
    puff.position.set(px, py, pz);
    canopy.add(puff);
  });
  g.add(canopy);
  animRefs.canopy = canopy;

  return g;
}

function buildBlackberryThicketLandmark(
  shared: HearthlightUniforms,
  animRefs: BuiltTileAnimRefs,
  rng: () => number
): THREE.Group {
  const g = new THREE.Group();
  const stoneMat = createHearthlightMaterial(shared, {
    color: '#91897A',
    map: getCobbleTexture(),
    uvScale: [1.0, 1.0],
    inkBias: 0.2,
  });
  const bushMatA = createHearthlightMaterial(shared, { color: '#4E6B38', isFoliage: true });
  const bushMatB = createHearthlightMaterial(shared, { color: '#648543', isFoliage: true });
  const vineMat = createHearthlightMaterial(shared, { color: '#3E2A1E' });
  const blossomMat = createHearthlightMaterial(shared, { color: '#F2DCE3' });

  // Mossy sanctuary ring mound
  const mound = setMatColorMesh(new THREE.CylinderGeometry(0.42, 0.48, 0.10, 12), bushMatB, 0.014);
  mound.position.y = 0.04;
  g.add(mound);

  // 5 leaning moss-covered standing stones framing the sanctuary
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 + 0.2;
    const h = 0.34 + rng() * 0.20;
    const stone = setMatColorMesh(makeRoundedSlab(0.13, h, 0.085, 0.03), stoneMat, 0.015);
    stone.position.set(Math.cos(a) * 0.36, h * 0.45, Math.sin(a) * 0.36);
    stone.rotation.y = -a + Math.PI * 0.5;
    stone.rotation.x = (rng() - 0.5) * 0.2;
    stone.rotation.z = (rng() - 0.5) * 0.2;
    g.add(stone);
  }

  // Arching blackberry bramble canopy vines
  for (let v = 0; v < 3; v++) {
    const rot = (v / 3) * Math.PI + 0.25;
    const c = new THREE.CatmullRomCurve3([
      new THREE.Vector3(Math.cos(rot) * -0.36, 0.06, Math.sin(rot) * -0.36),
      new THREE.Vector3(Math.cos(rot) * -0.14, 0.56, Math.sin(rot) * -0.14),
      new THREE.Vector3(Math.cos(rot) * 0.14, 0.54, Math.sin(rot) * 0.14),
      new THREE.Vector3(Math.cos(rot) * 0.36, 0.06, Math.sin(rot) * 0.36),
    ]);
    const vine = setMatColorMesh(new THREE.TubeGeometry(c, 12, 0.024, 6, false), vineMat, 0.008);
    g.add(vine);
  }

  // Lush blackberry foliage puffs
  const canopy = new THREE.Group();
  const puffCoords: Array<[number, number, number, number]> = [
    [0.0, 0.32, 0.0, 0.26],
    [-0.18, 0.22, 0.12, 0.19],
    [0.19, 0.24, -0.10, 0.20],
    [-0.08, 0.20, -0.20, 0.18],
    [0.14, 0.21, 0.18, 0.17],
  ];
  puffCoords.forEach(([x, y, z, r], i) => {
    const p = setMatColorMesh(new THREE.IcosahedronGeometry(r, 1), i % 2 === 0 ? bushMatA : bushMatB, 0.016);
    p.scale.set(1.12, 0.82, 1.05);
    p.position.set(x, y, z);
    canopy.add(p);
  });

  // Abundant glowing rosy-magenta & crimson berry clusters
  const berryGlowMat = createHearthlightMaterial(shared, {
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

  // Soft pale blossom tufts
  for (let f = 0; f < 6; f++) {
    const a = (f / 6) * Math.PI * 2 + 0.4;
    const fl = new THREE.Mesh(new THREE.SphereGeometry(0.024, 6, 4), blossomMat);
    fl.position.set(Math.cos(a) * 0.26, 0.30 + rng() * 0.16, Math.sin(a) * 0.26);
    canopy.add(fl);
  }

  g.add(canopy);
  animRefs.canopy = canopy;
  return g;
}

function buildSunkenBellShrineLandmark(
  shared: HearthlightUniforms,
  animRefs: BuiltTileAnimRefs,
  rng: () => number
): THREE.Group {
  const g = new THREE.Group();
  const stoneMat = createHearthlightMaterial(shared, {
    color: '#969184',
    map: getCobbleTexture(),
    uvScale: [1.4, 1.4],
    inkBias: 0.18,
  });
  const mossMat = createHearthlightMaterial(shared, {
    color: '#5F8447',
    isFoliage: true,
    inkBias: 0.12,
  });
  const bronzeMat = createHearthlightMaterial(shared, {
    color: '#B8914A',
    emissive: PALETTE.amberGlow,
    emissiveStrength: 0.0,
    alwaysLit: true,
  });
  const darkClapperMat = createHearthlightMaterial(shared, { color: '#3E3228' });

  // Sunken mossy basin plinth
  const base = setMatColorMesh(new THREE.CylinderGeometry(0.42, 0.46, 0.11, 10), stoneMat, 0.015, 34);
  base.position.y = 0.04;
  g.add(base);

  // Mossy stone archway pillars
  for (const sx of [-0.24, 0.24]) {
    const pillar = setMatColorMesh(makeRoundedSlab(0.13, 0.72, 0.13, 0.025), stoneMat, 0.016, 34);
    pillar.position.set(sx, 0.40, 0);
    pillar.rotation.z = sx * -0.08;
    g.add(pillar);

    // Ivy / moss drape puff wrapping each pillar
    const drape = setMatColorMesh(new THREE.IcosahedronGeometry(0.11, 1), mossMat, 0.01);
    drape.scale.set(1.15, 0.85, 1.0);
    drape.position.set(sx * 1.15, 0.60 + (rng() - 0.5) * 0.1, 0.06);
    g.add(drape);
  }

  // Carved stone arch crown spanning top
  const arch = setMatColorMesh(new THREE.TorusGeometry(0.24, 0.072, 8, 16, Math.PI), stoneMat, 0.018);
  arch.position.set(0, 0.72, 0);
  g.add(arch);
  for (const ax of [-0.18, 0.0, 0.18]) {
    const ivy = setMatColorMesh(new THREE.SphereGeometry(0.085, 7, 5), mossMat, 0.01);
    ivy.scale.set(1.25, 0.65, 1.05);
    ivy.position.set(ax, 0.96 - Math.abs(ax) * 0.45, 0.04);
    g.add(ivy);
  }

  // Hanging tarnished bronze shrine bell (gently swings & glows amber when lit!)
  const bellPivot = new THREE.Group();
  bellPivot.position.set(0, 0.80, 0);
  const chain = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.14, 6), darkClapperMat);
  chain.position.y = -0.07;
  bellPivot.add(chain);
  const bellPts = [
    new THREE.Vector2(0.0, -0.10),
    new THREE.Vector2(0.06, -0.12),
    new THREE.Vector2(0.095, -0.24),
    new THREE.Vector2(0.145, -0.34),
    new THREE.Vector2(0.0, -0.34),
  ];
  const bellMesh = setMatColorMesh(new THREE.LatheGeometry(bellPts, 12), bronzeMat, 0.012);
  bellPivot.add(bellMesh);
  const clapper = new THREE.Mesh(new THREE.SphereGeometry(0.03, 6, 5), darkClapperMat);
  clapper.position.y = -0.355;
  bellPivot.add(clapper);
  g.add(bellPivot);
  animRefs.bell = bellPivot;
  animRefs.bellPivot = bellPivot;

  // Soft shrine glow halo when lit
  const shrineHalo = makeGlowHaloSprite(0.86, 0.22, '#FFB14F');
  shrineHalo.position.set(0, 0.56, 0.10);
  shrineHalo.visible = false;
  g.add(shrineHalo);
  animRefs.lanternGlowMat = bronzeMat;
  animRefs.glowHalos = [shrineHalo];

  return g;
}

function buildOldApiaryLandmark(
  shared: HearthlightUniforms,
  animRefs: BuiltTileAnimRefs,
  rng: () => number
): THREE.Group {
  const g = new THREE.Group();
  const woodMat = createHearthlightMaterial(shared, {
    color: '#8E623C',
    map: getWoodTexture(),
    uvScale: [1.5, 1.0],
  });
  const strawMat = createHearthlightMaterial(shared, {
    color: '#D8B465',
    map: getThatchTexture(),
    uvScale: [2.2, 1.4],
  });
  const strawDarkMat = createHearthlightMaterial(shared, {
    color: '#B68C44',
    map: getThatchTexture(),
    uvScale: [2.0, 1.2],
  });
  const beeHoleMat = createHearthlightMaterial(shared, { color: '#2B1B12', alwaysLit: true });
  const beeGlowMat = createHearthlightMaterial(shared, {
    color: '#FFD966',
    emissive: '#FFB14F',
    emissiveStrength: 0.95,
    alwaysLit: true,
  });

  // Low timber apiary bench
  const bench = setMatColorMesh(makeRoundedSlab(0.76, 0.06, 0.36, 0.016), woodMat, 0.014, 34);
  bench.position.set(0, 0.16, -0.04);
  g.add(bench);
  for (const lx of [-0.28, 0.28]) {
    for (const lz of [-0.14, 0.06]) {
      const leg = setMatColorMesh(new THREE.CylinderGeometry(0.026, 0.03, 0.17, 6), woodMat, 0.008);
      leg.position.set(lx, 0.08, lz);
      g.add(leg);
    }
  }

  // Two woven straw skep beehives (coiled dome silhouettes!)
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
        new THREE.TorusGeometry(Math.max(0.025, rad), 0.034, 7, 14),
        r % 2 === 0 ? strawMat : strawDarkMat,
        0.008
      );
      coil.rotation.x = Math.PI * 0.5;
      coil.position.y = r * 0.056 + 0.03;
      skep.add(coil);
    }
    const topCap = new THREE.Mesh(new THREE.SphereGeometry(0.045, 7, 5), strawMat);
    topCap.position.y = 0.29;
    skep.add(topCap);
    // Dark entrance hole
    const hole = new THREE.Mesh(new THREE.CircleGeometry(0.032, 8), beeHoleMat);
    hole.position.set(0, 0.065, 0.165);
    skep.add(hole);
    skep.scale.setScalar(sk.sc);
    g.add(skep);
  }

  // Golden wildflowers framing the hives
  const flowerPalette = ['#F4C94E', '#F7DE80', '#E9A93B'];
  for (let i = 0; i < 6; i++) {
    const fl = buildTinyFlower(shared, flowerPalette[i % flowerPalette.length], rng);
    fl.position.set((rng() - 0.5) * 0.68, 0.01, 0.18 + rng() * 0.22);
    g.add(fl);
  }

  // Tiny fluttering amber bee dots (orbit gently when lit!)
  const bees: THREE.Object3D[] = [];
  for (let b = 0; b < 5; b++) {
    const bee = new THREE.Mesh(new THREE.SphereGeometry(0.024, 6, 5), beeGlowMat);
    bee.userData.phase = (b / 5) * Math.PI * 2;
    bee.userData.radius = 0.22 + rng() * 0.16;
    bee.userData.height = 0.36 + rng() * 0.24;
    bee.position.set(Math.cos(bee.userData.phase) * 0.28, bee.userData.height, Math.sin(bee.userData.phase) * 0.28);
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

/** Build a complete handcrafted tile visual group centered at local (0, 0, 0). */
export function buildTileMesh(
  shared: HearthlightUniforms,
  tile: TileNode,
  landmark?: LandmarkNode
): BuiltTileVisual {
  const group = new THREE.Group();
  group.name = `tile_${tile.gridPos.x}_${tile.gridPos.y}_${tile.tileId}`;
  const animRefs: BuiltTileAnimRefs = {};
  const rng = makeRng(tile.variant + tile.gridPos.x * 0.17 + tile.gridPos.y * 0.31);

  const isCreek = tile.terrain === 'creek';
  const topY = isCreek ? 0.03 : Math.max(0.08, tile.elevation || 0.12);

  // 1. Ground slab / Creek channel
  if (isCreek) {
    // Recessed pebble riverbed
    const bedGeo = new THREE.BoxGeometry(TILE_SIZE + 0.01, 0.12, TILE_SIZE + 0.01);
    const bedMat = createHearthlightMaterial(shared, {
      color: '#6C6453',
      map: getCobbleTexture(),
      uvScale: [1.5, 1.5],
      inkBias: 0.2,
    });
    const bed = new THREE.Mesh(bedGeo, bedMat);
    bed.position.y = -0.14;
    bed.userData.tilePos = tile.gridPos;
    group.add(bed);

    // Animated translucent watercolor creek surface (slightly inset to eliminate z-fighting across tiles)
    const waterGeo = new THREE.PlaneGeometry(TILE_SIZE - 0.002, TILE_SIZE - 0.002, 1, 1);
    waterGeo.rotateX(-Math.PI * 0.5);
    const waterMat = createHearthlightMaterial(shared, {
      color: '#72B0BA',
      map: getWaterTexture(),
      uvScale: [0.95, 0.95],
      isWater: true,
      alpha: 0.92,
      unlitTint: '#C8B99E',
      inkBias: 0.06,
    });
    const waterMesh = new THREE.Mesh(waterGeo, waterMat);
    waterMesh.position.y = topY;
    waterMesh.renderOrder = 1;
    waterMesh.userData.tilePos = tile.gridPos;
    group.add(waterMesh);
    animRefs.waterMat = waterMat;
    animRefs.tileBaseMat = waterMat;

    // Charming lily pads (1-2 per creek tile, pushed slightly aside when bridged)
    const lilyPads: THREE.Object3D[] = [];
    const padCount = tile.tileId === 'bridge' ? 1 : rng() > 0.35 ? 2 : 1;
    for (let i = 0; i < padCount; i++) {
      const pad = buildLilyPad(shared, rng, i === 0 && rng() > 0.45);
      const px = tile.tileId === 'bridge' ? -0.30 : (rng() - 0.5) * 0.52;
      const pz = tile.tileId === 'bridge' ? 0.36 : (rng() - 0.5) * 0.52;
      pad.position.set(px, topY + 0.012, pz);
      pad.userData.baseY = topY + 0.012;
      pad.userData.phase = rng() * Math.PI * 2;
      group.add(pad);
      lilyPads.push(pad);
    }
    animRefs.lilyPads = lilyPads;

    addTacticalCornerTicks(group, topY + 0.01);
  } else {
    // Solid beveled grass tile slab descending neatly into the island deck
    const slabH = topY + 0.16;
    const slabGeo = makeRoundedSlab(TILE_SIZE - 0.012, slabH, TILE_SIZE - 0.012, 0.032, 1);
    const grassColor = tile.placed ? '#9BB86A' : '#8AA75E';
    const baseMat = createHearthlightMaterial(shared, {
      color: grassColor,
      map: getGrassTexture(),
      uvScale: [0.95, 0.95],
      unlitTint: '#DDD0B3',
      inkBias: 0.10,
    });
    const slab = new THREE.Mesh(slabGeo, baseMat);
    slab.position.y = topY - slabH * 0.5;
    slab.userData.tilePos = tile.gridPos;
    group.add(slab);
    animRefs.tileBaseMat = baseMat;

    // Subtle crisp corner markers for effortless tactical clarity
    addTacticalCornerTicks(group, topY + 0.008);
  }

  // 2. Hit group holds all props / landmarks resting at `topY`
  const hitGroup = new THREE.Group();
  hitGroup.position.y = topY;
  hitGroup.name = 'hit_group';
  group.add(hitGroup);
  animRefs.hitGroup = hitGroup;

  // Landmark takes hero priority when present
  const landmarkId = tile.landmarkId ?? landmark?.landmarkId;
  if (landmarkId === 'abandoned_watermill') {
    hitGroup.add(buildWatermillLandmark(shared, animRefs));
  } else if (landmarkId === 'ancient_hollow_oak') {
    hitGroup.add(buildHollowOakLandmark(shared, animRefs, rng));
  } else if (landmarkId === 'wild_blackberry_thicket') {
    hitGroup.add(buildBlackberryThicketLandmark(shared, animRefs, rng));
  } else if (landmarkId === 'sunken_bell_shrine') {
    hitGroup.add(buildSunkenBellShrineLandmark(shared, animRefs, rng));
  } else if (landmarkId === 'old_apiary') {
    hitGroup.add(buildOldApiaryLandmark(shared, animRefs, rng));
  } else {
    // Tile-specific handcrafted props
    switch (tile.tileId) {
      case 'hearth':
        hitGroup.add(buildHearthProp(shared, animRefs));
        break;
      case 'cobble_path':
        hitGroup.add(buildCobblePathProp(shared, rng));
        break;
      case 'bridge':
        hitGroup.add(buildBridgeProp(shared));
        break;
      case 'lantern_post':
        hitGroup.add(buildLanternPostProp(shared, animRefs));
        break;
      case 'squirrel_belfry':
        hitGroup.add(buildSquirrelBelfryProp(shared, animRefs));
        break;
      case 'berry_patch':
        hitGroup.add(buildBerryPatchProp(shared, rng));
        break;
      case 'bramble_hedge':
        hitGroup.add(buildBrambleHedgeProp(shared, rng));
        break;
      case 'cottage':
        hitGroup.add(buildCottageProp(shared, animRefs));
        break;
      case 'empty':
      default:
        if (!isCreek) {
          // Delicate meadow micro-detail so empty ground feels lovingly illustrated
          const roll = rng();
          if (roll < 0.35) {
            const clump = buildGrassClump(shared, rng);
            clump.position.set((rng() - 0.5) * 0.55, 0, (rng() - 0.5) * 0.55);
            hitGroup.add(clump);
          } else if (roll < 0.62) {
            const f1 = buildTinyFlower(shared, rng() > 0.5 ? '#F7EED5' : '#F4DF99', rng);
            f1.position.set((rng() - 0.5) * 0.5, 0, (rng() - 0.5) * 0.5);
            hitGroup.add(f1);
          } else if (roll < 0.80) {
            const peb = buildPebble(shared, 0.04 + rng() * 0.025, '#9F9382');
            peb.position.set((rng() - 0.5) * 0.55, 0.014, (rng() - 0.5) * 0.55);
            peb.raycast = () => {};
            hitGroup.add(peb);
          }
        }
        break;
    }
  }

  return { group, animRefs };
}

/** Update continuous animations & lit/snuffed states for a tile visual. */
export function updateTileVisualState(
  visual: BuiltTileVisual,
  tile: TileNode,
  landmark: LandmarkNode | undefined,
  time: number,
  nightFactor: number
): void {
  const { animRefs } = visual;
  const isLandmarkLit = Boolean(landmark?.isLit);

  // Lantern Post lit vs snuffed instant toggle
  if (animRefs.litOverlay) {
    animRefs.litOverlay.visible = !tile.isSnuffed;
  }
  if (animRefs.snuffedOverlay) {
    animRefs.snuffedOverlay.visible = tile.isSnuffed;
  }

  // Waterwheel rotates gently when dormant, briskly when lit!
  if (animRefs.waterwheel) {
    const speed = isLandmarkLit ? 1.55 : 0.35;
    animRefs.waterwheel.rotation.x = time * speed;
  }

  // Gentle brass bell breeze sway (livelier when connected/lit)
  const bellNode = animRefs.bellPivot ?? animRefs.bell;
  if (bellNode) {
    const active = tile.isConnectedToHearth || isLandmarkLit;
    const amp = active ? 0.16 : 0.05;
    const freq = active ? 2.4 : 1.1;
    bellNode.rotation.z = Math.sin(time * freq + tile.gridPos.x) * amp;
    bellNode.rotation.x = Math.cos(time * (freq * 0.7) + tile.gridPos.y) * amp * 0.4;
  }

  // Orbiting golden bees on Old Apiary when lit
  if (animRefs.bees && animRefs.bees.length > 0) {
    for (const bee of animRefs.bees) {
      bee.visible = isLandmarkLit;
      if (!isLandmarkLit) continue;
      const p = (bee.userData.phase as number) ?? 0;
      const r = (bee.userData.radius as number) ?? 0.28;
      const h = (bee.userData.height as number) ?? 0.42;
      const ang = time * 2.1 + p;
      bee.position.set(Math.cos(ang) * r, h + Math.sin(time * 5.2 + p) * 0.07, Math.sin(ang) * r * 0.85);
    }
  }

  // Hearth flame flicker
  if (animRefs.flameGroup) {
    const flicker =
      0.92 +
      Math.sin(time * 9.5) * 0.09 +
      Math.sin(time * 16.2 + 1.3) * 0.05;
    animRefs.flameGroup.scale.set(
      0.95 + Math.sin(time * 7.3) * 0.06,
      flicker,
      0.95 + Math.cos(time * 8.1) * 0.05
    );
    animRefs.flameGroup.rotation.z = Math.sin(time * 5.8) * 0.07;
  }

  // Lantern / window / landmark berry emissive warmth
  if (animRefs.lanternGlowMat) {
    const flicker = 0.94 + Math.sin(time * 6.8 + tile.gridPos.x * 2.1 + tile.gridPos.y * 1.7) * 0.06;
    if (tile.landmarkId === 'wild_blackberry_thicket') {
      const target = isLandmarkLit ? 0.58 + nightFactor * 0.25 : 0.04;
      animRefs.lanternGlowMat.uniforms.uEmissiveStrength.value = target * flicker;
      animRefs.lanternGlowMat.uniforms.uBaseColor.value.setRGB(
        isLandmarkLit ? 0.85 : 0.52,
        isLandmarkLit ? 0.24 : 0.22,
        isLandmarkLit ? 0.44 : 0.34,
        THREE.LinearSRGBColorSpace
      );
    } else if (
      tile.landmarkId === 'abandoned_watermill' ||
      tile.landmarkId === 'ancient_hollow_oak' ||
      tile.landmarkId === 'sunken_bell_shrine' ||
      tile.landmarkId === 'old_apiary'
    ) {
      const target = isLandmarkLit ? 0.85 + nightFactor * 0.35 : 0.0;
      animRefs.lanternGlowMat.uniforms.uEmissiveStrength.value = target * flicker;
      if (tile.landmarkId === 'abandoned_watermill' || tile.landmarkId === 'ancient_hollow_oak') {
        if (isLandmarkLit) {
          animRefs.lanternGlowMat.uniforms.uBaseColor.value.setRGB(1.0, 0.94, 0.78, THREE.LinearSRGBColorSpace);
        } else {
          animRefs.lanternGlowMat.uniforms.uBaseColor.value.setRGB(0.38, 0.40, 0.46, THREE.LinearSRGBColorSpace);
        }
      }
    } else if (tile.tileId === 'lantern_post') {
      const lit = !tile.isSnuffed;
      animRefs.lanternGlowMat.uniforms.uEmissiveStrength.value = lit
        ? (0.95 + nightFactor * 0.42) * flicker
        : 0.0;
    } else if (tile.tileId === 'squirrel_belfry') {
      const active = tile.isConnectedToHearth;
      animRefs.lanternGlowMat.uniforms.uEmissiveStrength.value = active
        ? (0.85 + nightFactor * 0.38) * flicker
        : 0.06;
    } else if (tile.tileId === 'cottage') {
      const active = tile.isConnectedToHearth || tile.currentLightRadius > 0.2;
      animRefs.lanternGlowMat.uniforms.uEmissiveStrength.value = active
        ? (0.68 + nightFactor * 0.45) * flicker
        : 0.08;
    } else if (tile.tileId === 'hearth') {
      animRefs.lanternGlowMat.uniforms.uEmissiveStrength.value = (0.92 + nightFactor * 0.4) * flicker;
    }
  }

  // Squirrel belfry active connection ring pulse
  if (animRefs.belfryRing) {
    const active = tile.isConnectedToHearth;
    animRefs.belfryRing.visible = active;
    if (active) {
      const s = 0.98 + Math.sin(time * 3.1 + tile.gridPos.x) * 0.04;
      animRefs.belfryRing.scale.set(s, 1, s);
    }
  }

  // Gentle canopy breathing sway
  if (animRefs.canopy) {
    animRefs.canopy.rotation.z = Math.sin(time * 1.15 + tile.gridPos.x * 0.9) * 0.025;
    animRefs.canopy.rotation.x = Math.cos(time * 0.95 + tile.gridPos.y * 0.9) * 0.02;
  }

  // Lily pad gentle bob & yaw drift on the water ripples
  if (animRefs.lilyPads) {
    for (const pad of animRefs.lilyPads) {
      const baseY = (pad.userData.baseY as number) ?? 0.04;
      const phase = (pad.userData.phase as number) ?? 0;
      pad.position.y = baseY + Math.sin(time * 1.9 + phase) * 0.008;
      pad.rotation.z = Math.sin(time * 1.4 + phase) * 0.035;
    }
  }

  // Additive warm glow halos scale smoothly with nightFactor & lit state
  if (animRefs.glowHalos && animRefs.glowHalos.length > 0) {
    const flicker = 0.93 + Math.sin(time * 7.1 + tile.gridPos.x * 1.7 + tile.gridPos.y * 2.3) * 0.07;
    let litFactor = 0.0;
    if (tile.tileId === 'hearth') {
      litFactor = 1.0;
    } else if (tile.tileId === 'lantern_post') {
      litFactor = tile.isSnuffed ? 0.0 : 1.0;
    } else if (tile.tileId === 'cottage') {
      litFactor = tile.isConnectedToHearth || tile.currentLightRadius > 0.2 ? 1.0 : 0.0;
    } else if (tile.tileId === 'squirrel_belfry') {
      litFactor = tile.isConnectedToHearth ? 0.85 : 0.0;
    } else if (
      tile.landmarkId === 'abandoned_watermill' ||
      tile.landmarkId === 'ancient_hollow_oak' ||
      tile.landmarkId === 'sunken_bell_shrine' ||
      tile.landmarkId === 'old_apiary'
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

/** Safely dispose geometries, non-shared materials, and unique Sprite/Material maps inside an Object3D subtree. */
export function disposeObject3D(obj: THREE.Object3D): void {
  obj.traverse((child) => {
    const meshLike = child as THREE.Mesh | THREE.LineSegments;
    if (meshLike.geometry && !child.userData.sharedGeometry) {
      meshLike.geometry.dispose();
    }
    const mat = (meshLike as { material?: THREE.Material | THREE.Material[] }).material;
    if (!mat) return;
    const list = Array.isArray(mat) ? mat : [mat];
    for (const m of list) {
      if (!m.userData?.sharedMaterial && !m.userData?.isOutlineShared) {
        const mapped = m as THREE.Material & { map?: THREE.Texture | null };
        if (mapped.map && !m.userData?.sharedTexture && !child.userData?.sharedTexture) {
          mapped.map.dispose();
        }
        m.dispose();
      }
    }
  });
}
