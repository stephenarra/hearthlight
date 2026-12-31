import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import paletteData from '../../../assets/palette.json';
import { PALETTE } from '../../game/constants';
import {
  addInkOutline,
  createPainterlyMaterial,
  type PainterlyUniforms,
} from '../shaders/painterlyShader';

let glbAttachVersion = 0;

/** Monotonically incremented whenever a GLB replaces a fallback subtree in the scene. */
export function getGlbAttachVersion(): number {
  return glbAttachVersion;
}

/** Notify caches (e.g. ShadowMapPass) that static GLB hierarchy was reorganized or batched. */
export function bumpGlbAttachVersion(): void {
  glbAttachVersion++;
}

export interface ModelManifestEntry {
  file: string;
  class: 'prop' | 'landmark' | 'unit' | 'boss' | 'foliage';
  variant?: number;
  tris: number;
  drawCalls: number;
  sizeKb: number;
  bounds: {
    min: [number, number, number];
    max: [number, number, number];
    size: [number, number, number];
  };
  sockets: Record<string, [number, number, number]>;
  animNodes: string[];
  animations?: string[];
}

export interface ModelManifest {
  version?: number;
  assets: Record<string, ModelManifestEntry>;
}

export interface AttachedGlbHandle {
  root: THREE.Group;
  sockets: Record<string, THREE.Vector3>;
  animNodes: Record<string, THREE.Object3D>;
  animations: THREE.AnimationClip[];
  materials: THREE.ShaderMaterial[];
}

export interface AttachGlbOptions {
  fallbackGroup?: THREE.Group;
  emissiveMat?: THREE.ShaderMaterial;
  scale?: number;
  onAttached?: (handle: AttachedGlbHandle) => void;
  /** Called when the asset cannot be loaded (missing manifest entry or network/parse error). */
  onFailed?: () => void;
  skipCacheClone?: boolean;
  /** Reuse palette-matched ShaderMaterials across static instances (never mutate uniforms per instance). */
  shareMaterials?: boolean;
  /** Override castShadow on attached meshes (default true). */
  castShadow?: boolean;
  /** Skip inverted-hull ink outline meshes (shader pen-rim still draws silhouettes). */
  skipOutline?: boolean;
}

interface PaletteMaterialSpec {
  linear: number[];
  roughness?: number;
  metallic?: number;
  inkBias?: number;
  outline?: number;
  outlineColor?: string;
  isFoliage?: boolean;
  doubleSided?: boolean;
  isEnemy?: boolean;
  alwaysLit?: boolean;
  emissive?: boolean;
  vertexPaint?: boolean;
  emissionLinear?: number[];
  emissionStrength?: number;
}

const MODELS_BASE_URL = './models/';
const MANIFEST_URL = `${MODELS_BASE_URL}manifest.json`;

// Single source of truth from assets/palette.json
const PALETTE_MATERIALS = paletteData.materials as Record<string, PaletteMaterialSpec>;
const PALETTE_KEYS_BY_LENGTH = Object.keys(PALETTE_MATERIALS).sort((a, b) => b.length - a.length);

let sharedLoader: GLTFLoader | null = null;
let manifestPromise: Promise<Record<string, ModelManifestEntry>> | null = null;
let cachedManifest: Record<string, ModelManifestEntry> | null = null;
interface CachedGlbAsset {
  scene: THREE.Group;
  animations: THREE.AnimationClip[];
}

const glbTemplateCache = new Map<string, Promise<CachedGlbAsset | null>>();
const resolvedGlbCache = new Map<string, CachedGlbAsset | null>();
const sharedGlbMatCache = new WeakMap<object, Map<string, THREE.ShaderMaterial>>();
let inFlightAttachCount = 0;
let attachIdleResolvers: Array<() => void> = [];

function notifyAttachSettled(): void {
  inFlightAttachCount = Math.max(0, inFlightAttachCount - 1);
  if (inFlightAttachCount === 0 && attachIdleResolvers.length > 0) {
    const resolvers = attachIdleResolvers;
    attachIdleResolvers = [];
    for (const resolve of resolvers) resolve();
  }
}

/**
 * Resolves once the model manifest and all currently in-flight `attachGlbAsset`
 * calls have finished attaching (or failed). Safe to call repeatedly.
 */
export async function waitForPendingGlbLoads(): Promise<void> {
  if (manifestPromise) {
    await manifestPromise;
  }
  while (inFlightAttachCount > 0) {
    await new Promise<void>((resolve) => {
      attachIdleResolvers.push(resolve);
    });
  }
}

const staticMergedMatCache = new WeakMap<object, Map<string, THREE.ShaderMaterial>>();
interface CachedMergedStaticEntry {
  geometry: THREE.BufferGeometry;
  featKey: string;
  sampleMat: THREE.ShaderMaterial;
  castShadow: boolean;
  receiveShadow: boolean;
  outline?: { thickness: number; color: string; isFoliage: boolean; keepInk: boolean };
}
const mergedStaticGeoCache = new Map<string, CachedMergedStaticEntry[]>();

function getStaticMergedMaterial(
  shared: PainterlyUniforms,
  sampleMat: THREE.ShaderMaterial,
  keySuffix: string,
): THREE.ShaderMaterial {
  let cache = staticMergedMatCache.get(shared.uTime);
  if (!cache) {
    cache = new Map<string, THREE.ShaderMaterial>();
    staticMergedMatCache.set(shared.uTime, cache);
  }
  const existing = cache.get(keySuffix);
  if (existing) return existing;

  const mat = createPainterlyMaterial(shared, {
    color: '#FFFFFF',
    roughness: sampleMat.uniforms?.uRoughness?.value ?? 0.9,
    metalness: sampleMat.uniforms?.uMetalness?.value ?? 0.0,
    inkBias: sampleMat.uniforms?.uInkBias?.value ?? 0.05,
    isFoliage: (sampleMat.uniforms?.uIsFoliage?.value ?? 0) > 0.5,
    doubleSided: sampleMat.side === THREE.DoubleSide,
    isEnemy: (sampleMat.uniforms?.uIsEnemy?.value ?? 0) > 0.5,
    isUnit: (sampleMat.uniforms?.uIsUnit?.value ?? 0) > 0.5,
    alwaysLit: (sampleMat.uniforms?.uAlwaysLit?.value ?? 0) > 0.5,
    staticVertexColor: true,
  });
  mat.userData.sharedMaterial = true;
  mat.userData.isStaticMerged = true;
  cache.set(keySuffix, mat);
  return mat;
}

/**
 * Indexed geometry merge that preserves index buffers (3x smaller than toNonIndexed!)
 * and bakes each mesh's sRGB base color into `aStaticColor`.
 */
export function mergeStaticColorMeshes(
  meshes: THREE.Mesh[],
  invRoot: THREE.Matrix4,
): THREE.BufferGeometry | null {
  if (meshes.length === 0) return null;
  let totalVerts = 0;
  let totalIndices = 0;
  for (let i = 0; i < meshes.length; i++) {
    const g = meshes[i].geometry;
    const pos = g.attributes.position;
    if (!pos) return null;
    totalVerts += pos.count;
    totalIndices += g.index ? g.index.count : pos.count;
  }

  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  const uvs = new Float32Array(totalVerts * 2);
  const colors = new Float32Array(totalVerts * 3);
  const useUint32 = totalVerts > 65535;
  const indices = useUint32 ? new Uint32Array(totalIndices) : new Uint16Array(totalIndices);

  const worldMat = new THREE.Matrix4();
  const normalMat = new THREE.Matrix3();
  const vPos = new THREE.Vector3();
  const vNorm = new THREE.Vector3();

  let vOffset = 0;
  let iOffset = 0;

  for (let mIdx = 0; mIdx < meshes.length; mIdx++) {
    const mesh = meshes[mIdx];
    const g = mesh.geometry;
    const posAttr = g.attributes.position;
    const normAttr = g.attributes.normal;
    const uvAttr = g.attributes.uv;
    const mat = mesh.material as THREE.ShaderMaterial;
    const existingCol = g.attributes.aStaticColor;
    const baseCol = (mat.uniforms?.uBaseColor?.value as THREE.Color | undefined);
    const cr = baseCol ? baseCol.r : 1;
    const cg = baseCol ? baseCol.g : 1;
    const cb = baseCol ? baseCol.b : 1;

    worldMat.multiplyMatrices(invRoot, mesh.matrixWorld);
    normalMat.getNormalMatrix(worldMat);

    const vCount = posAttr.count;
    for (let i = 0; i < vCount; i++) {
      const p3 = (vOffset + i) * 3;
      const p2 = (vOffset + i) * 2;
      vPos.fromBufferAttribute(posAttr, i).applyMatrix4(worldMat);
      positions[p3] = vPos.x;
      positions[p3 + 1] = vPos.y;
      positions[p3 + 2] = vPos.z;

      if (normAttr) {
        vNorm.fromBufferAttribute(normAttr, i).applyMatrix3(normalMat).normalize();
        normals[p3] = vNorm.x;
        normals[p3 + 1] = vNorm.y;
        normals[p3 + 2] = vNorm.z;
      } else {
        normals[p3 + 1] = 1;
      }

      if (uvAttr) {
        uvs[p2] = uvAttr.getX(i);
        uvs[p2 + 1] = uvAttr.getY(i);
      }

      if (existingCol) {
        colors[p3] = existingCol.getX(i) * cr;
        colors[p3 + 1] = existingCol.getY(i) * cg;
        colors[p3 + 2] = existingCol.getZ(i) * cb;
      } else {
        colors[p3] = cr;
        colors[p3 + 1] = cg;
        colors[p3 + 2] = cb;
      }
    }

    if (g.index) {
      const idxArr = g.index.array;
      for (let i = 0; i < idxArr.length; i++) {
        indices[iOffset + i] = idxArr[i] + vOffset;
      }
      iOffset += idxArr.length;
    } else {
      for (let i = 0; i < vCount; i++) {
        indices[iOffset + i] = vOffset + i;
      }
      iOffset += vCount;
    }
    vOffset += vCount;
  }

  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  out.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  out.setAttribute('aStaticColor', new THREE.BufferAttribute(colors, 3));
  out.setIndex(new THREE.BufferAttribute(indices, 1));
  out.computeBoundingSphere();
  return out;
}

/** Dispose all cached shared GLB materials for a given shared uniform bundle. */
export function clearSharedGlbMaterials(shared: PainterlyUniforms): void {
  const cache = sharedGlbMatCache.get(shared.uTime);
  if (cache) {
    for (const mat of cache.values()) {
      mat.dispose();
    }
    cache.clear();
    sharedGlbMatCache.delete(shared.uTime);
  }
  const mergedCache = staticMergedMatCache.get(shared.uTime);
  if (mergedCache) {
    for (const mat of mergedCache.values()) {
      mat.dispose();
    }
    mergedCache.clear();
    staticMergedMatCache.delete(shared.uTime);
  }
}

function getLoader(): GLTFLoader {
  if (!sharedLoader) {
    sharedLoader = new GLTFLoader();
  }
  return sharedLoader;
}

function resolveModelUrl(file: string): string {
  if (
    file.startsWith('./') ||
    file.startsWith('../') ||
    file.startsWith('/') ||
    /^https?:\/\//.test(file)
  ) {
    return file;
  }
  if (file.startsWith('models/')) {
    return `./${file}`;
  }
  return `${MODELS_BASE_URL}${file}`;
}

function stripBlenderSuffix(name: string): string {
  return name.trim().replace(/\.\d+$/, '');
}

function matchPaletteKey(rawName: string): string | null {
  if (!rawName) return null;
  const trimmed = rawName.trim();
  const candidates = [
    trimmed,
    stripBlenderSuffix(trimmed),
    trimmed.replace(/^Static_/, ''),
    stripBlenderSuffix(trimmed.replace(/^Static_/, '')),
  ];

  for (const candidate of candidates) {
    if (candidate && candidate in PALETTE_MATERIALS) {
      return candidate;
    }
  }

  // Handle suffixes like Static_<MaterialName>_01 or <MaterialName>_Wall
  for (const candidate of candidates) {
    if (!candidate) continue;
    for (const key of PALETTE_KEYS_BY_LENGTH) {
      if (candidate.startsWith(`${key}_`) || candidate.startsWith(`${key}.`)) {
        return key;
      }
    }
  }

  return null;
}

function resolvePaletteMaterial(
  matName: string,
  meshName: string
): { key: string; spec: PaletteMaterialSpec } | null {
  const key = matchPaletteKey(matName) ?? matchPaletteKey(meshName);
  if (!key) return null;
  return { key, spec: PALETTE_MATERIALS[key] };
}

function linearTupleToHex(linear: number[] | undefined): string {
  if (!linear || linear.length < 3) return '#D8C8AE';
  // THREE.Color.getHexString() converts linear -> sRGB once automatically.
  const c = new THREE.Color().setRGB(
    linear[0],
    linear[1],
    linear[2],
    THREE.LinearSRGBColorSpace
  );
  return `#${c.getHexString()}`;
}

function loadGlbRaw(url: string): Promise<CachedGlbAsset | null> {
  return new Promise((resolve) => {
    getLoader().load(
      url,
      (gltf) => resolve({ scene: gltf.scene, animations: gltf.animations ?? [] }),
      undefined,
      () => resolve(null)
    );
  });
}

function loadGlbTemplate(url: string): Promise<CachedGlbAsset | null> {
  let promise = glbTemplateCache.get(url);
  if (!promise) {
    promise = loadGlbRaw(url).then((asset) => {
      resolvedGlbCache.set(url, asset);
      return asset;
    });
    glbTemplateCache.set(url, promise);
  }
  return promise;
}

function normalizeManifest(raw: unknown): Record<string, ModelManifestEntry> {
  if (!raw || typeof raw !== 'object') return {};
  const obj = raw as Record<string, unknown>;
  if ('assets' in obj && obj.assets && typeof obj.assets === 'object' && !Array.isArray(obj.assets)) {
    return obj.assets as Record<string, ModelManifestEntry>;
  }
  return obj as Record<string, ModelManifestEntry>;
}

/**
 * Loads and caches `./models/manifest.json` once.
 * Supports both `{ version?, assets: Record<...> }` and flat `Record<string, ModelManifestEntry>`.
 */
export function loadModelManifest(): Promise<Record<string, ModelManifestEntry>> {
  if (!manifestPromise) {
    manifestPromise = fetch(MANIFEST_URL)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        const normalized = normalizeManifest(data);
        cachedManifest = normalized;
        return normalized;
      })
      .catch(() => {
        cachedManifest = {};
        return {};
      });
  }
  return manifestPromise;
}

/**
 * Synchronous lookup for cached manifest socket tuples converted to `THREE.Vector3`.
 * Returns `null` if the manifest has not loaded yet or the asset has no sockets.
 */
export function getCachedSockets(
  assetId: string,
  scale = 1.0
): Record<string, THREE.Vector3> | null {
  const entry = cachedManifest?.[assetId];
  if (!entry?.sockets) return null;
  const result: Record<string, THREE.Vector3> = {};
  for (const [name, tuple] of Object.entries(entry.sockets)) {
    if (Array.isArray(tuple) && tuple.length >= 3) {
      result[name] = new THREE.Vector3(
        tuple[0] * scale,
        tuple[1] * scale,
        tuple[2] * scale
      );
    }
  }
  return result;
}

function isTargetAlive(targetGroup: THREE.Group): boolean {
  return Boolean(targetGroup.parent) && !targetGroup.userData.disposed;
}

function finalizeGlbAttachment(
  entry: ModelManifestEntry,
  template: CachedGlbAsset,
  targetGroup: THREE.Group,
  shared: PainterlyUniforms,
  opts?: AttachGlbOptions
): AttachedGlbHandle {
  const root = opts?.skipCacheClone ? template.scene : template.scene.clone(true);
  const scale = opts?.scale ?? 1.0;
  const isUnitAsset = entry.class === 'unit' || entry.class === 'boss';
  root.scale.setScalar(scale);

  // Cache one painterly ShaderMaterial per resolved material key (globally shared if opts.shareMaterials)
  const shareMats = Boolean(opts?.shareMaterials);
  let globalMatCache: Map<string, THREE.ShaderMaterial> | undefined;
  if (shareMats) {
    globalMatCache = sharedGlbMatCache.get(shared.uTime);
    if (!globalMatCache) {
      globalMatCache = new Map<string, THREE.ShaderMaterial>();
      sharedGlbMatCache.set(shared.uTime, globalMatCache);
    }
  }
  const matCache = new Map<string, THREE.ShaderMaterial>();
  const getMaterial = (
    src: THREE.Material | undefined,
    paletteMatch: { key: string; spec: PaletteMaterialSpec } | null
  ): THREE.ShaderMaterial => {
    const spec = paletteMatch?.spec;

    if (spec?.emissive && opts?.emissiveMat) {
      return opts.emissiveMat;
    }

    const cacheKey = paletteMatch?.key ?? (src?.name ? stripBlenderSuffix(src.name) : '__default');
    const cachedLocal = matCache.get(cacheKey);
    if (cachedLocal) return cachedLocal;

    if (globalMatCache) {
      const globalKey = paletteMatch ? `p:${paletteMatch.key}` : `r:${cacheKey}|${(src as THREE.MeshStandardMaterial | undefined)?.color?.getHexString() ?? ''}`;
      const cachedGlobal = globalMatCache.get(globalKey);
      if (cachedGlobal) {
        matCache.set(cacheKey, cachedGlobal);
        return cachedGlobal;
      }
    }

    const std = src as THREE.MeshStandardMaterial | undefined;
    // GLTFLoader stores `src.color` in linear space; `getHexString()` converts linear -> sRGB once.
    // Never call `.convertLinearToSRGB()` before `.getHexString()` (causes double-gamma).
    const hexColor = std?.color
      ? `#${std.color.getHexString()}`
      : linearTupleToHex(spec?.linear);

    const emissiveHex = spec?.emissive
      ? linearTupleToHex(spec.emissionLinear ?? spec.linear)
      : undefined;

    const hlMat = createPainterlyMaterial(shared, {
      color: hexColor,
      inkBias: spec?.inkBias ?? 0.05,
      roughness: spec?.roughness ?? 0.9,
      metalness: spec?.metallic ?? 0.0,
      isFoliage: spec?.isFoliage ?? false,
      doubleSided: spec?.doubleSided ?? spec?.isFoliage ?? false,
      isEnemy: spec?.isEnemy ?? false,
      isUnit: isUnitAsset,
      vertexPaint: spec?.vertexPaint ?? false,
      alwaysLit: spec?.alwaysLit ?? false,
      ...(spec?.emissive
        ? {
            emissive: emissiveHex,
            emissiveStrength: spec.emissionStrength ?? 2.0,
          }
        : {}),
    });
    hlMat.userData.sharedMaterial = shareMats;
    hlMat.userData.paletteKey = paletteMatch?.key ?? '';
    matCache.set(cacheKey, hlMat);
    if (globalMatCache) {
      const globalKey = paletteMatch ? `p:${paletteMatch.key}` : `r:${cacheKey}|${(src as THREE.MeshStandardMaterial | undefined)?.color?.getHexString() ?? ''}`;
      globalMatCache.set(globalKey, hlMat);
    }
    return hlMat;
  };

  const animNodeNames = new Set(entry.animNodes ?? []);
  const animNodes: Record<string, THREE.Object3D> = {};
  const toOutline: {
    mesh: THREE.Mesh;
    thickness: number;
    color: string;
    isFoliage: boolean;
    keepInk: boolean;
  }[] = [];
  const castShadow = opts?.castShadow ?? true;

  root.traverse((obj) => {
    if (obj.name && (obj.name.startsWith('ANIM_') || animNodeNames.has(obj.name))) {
      animNodes[obj.name] = obj;
    }

    if (!(obj as THREE.Mesh).isMesh) return;
    const mesh = obj as THREE.Mesh;
    mesh.userData.sharedGeometry = true; // protect cached GLB template geometry from tile disposal
    mesh.castShadow = castShadow;
    mesh.receiveShadow = true;
    if (!castShadow) mesh.userData.noShadowCaster = true;

    const srcMat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
    const paletteMatch = resolvePaletteMaterial(srcMat?.name ?? '', mesh.name);
    mesh.material = getMaterial(srcMat, paletteMatch);

    const outlineThickness = opts?.skipOutline ? 0 : (paletteMatch?.spec.outline ?? 0);
    if (outlineThickness > 0) {
      toOutline.push({
        mesh,
        thickness: outlineThickness,
        color: paletteMatch?.spec.outlineColor ?? PALETTE.inkBrown,
        isFoliage: paletteMatch?.spec.isFoliage ?? false,
        keepInk: Boolean(paletteMatch?.spec.isEnemy),
      });
    }
  });

  // Merge static (non-ANIM, non-roof, non-emissive, non-vertexPaint) GLB primitives
  // sharing the same shader-feature signature into ONE indexed BufferGeometry with baked
  // `aStaticColor`! Collapses 21-prim buildings (42 draw calls) down to 2-4 draw calls!
  const animSet = new Set<THREE.Object3D>(Object.values(animNodes));
  const isInsideAnim = (obj: THREE.Object3D): boolean => {
    let cur: THREE.Object3D | null = obj;
    while (cur && cur !== root) {
      if (animSet.has(cur) || cur.name.startsWith('ANIM_')) return true;
      cur = cur.parent;
    }
    return false;
  };
  const outlineByMesh = new Map<
    THREE.Mesh,
    { thickness: number; color: string; isFoliage: boolean; keepInk: boolean }
  >();
  for (const item of toOutline) {
    outlineByMesh.set(item.mesh, item);
  }

  root.updateMatrixWorld(true);
  const invRoot = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const staticBuckets = new Map<
    string,
    {
      sampleMat: THREE.ShaderMaterial;
      outline?: { thickness: number; color: string; isFoliage: boolean; keepInk: boolean };
      meshes: THREE.Mesh[];
      castShadow: boolean;
      receiveShadow: boolean;
    }
  >();

  root.traverse((obj) => {
    if (!(obj as THREE.Mesh).isMesh) return;
    const mesh = obj as THREE.Mesh;
    if (!mesh.geometry || Array.isArray(mesh.material)) return;
    if (isInsideAnim(mesh)) return;
    if (mesh.name.toLowerCase().includes('roof')) return;
    const mat = mesh.material as THREE.ShaderMaterial;
    if (!mat.uniforms?.uBaseColor) return;
    if (mat === opts?.emissiveMat) return;
    if ((mat.uniforms.uEmissiveStrength?.value ?? 0) > 0.001) return;
    if ((mat.uniforms.uIsBloomCrown?.value ?? 0) > 0.5) return;
    if ((mat.uniforms.uHasMap?.value ?? 0) > 0.5) return;
    if (mat.transparent) return;
    // Skip creature vertex-paint meshes (USE_COLOR already groups critters by 3 mats)
    if (mat.vertexColors || mesh.geometry.attributes.color) return;
    if (!mesh.geometry.attributes.position) return;

    const ol = outlineByMesh.get(mesh);
    const olKey = ol ? `${ol.thickness.toFixed(4)}|${ol.color}|${ol.isFoliage ? 1 : 0}|${ol.keepInk ? 1 : 0}` : 'none';
    const isFoliage = (mat.uniforms.uIsFoliage?.value ?? 0) > 0.5 ? 1 : 0;
    const isEnemy = (mat.uniforms.uIsEnemy?.value ?? 0) > 0.5 ? 1 : 0;
    const isUnit = (mat.uniforms.uIsUnit?.value ?? 0) > 0.5 ? 1 : 0;
    const alwaysLit = (mat.uniforms.uAlwaysLit?.value ?? 0) > 0.5 ? 1 : 0;
    const isMetal = (mat.uniforms.uMetalness?.value ?? 0) > 0.15 ? 1 : 0;
    const dbl = mat.side === THREE.DoubleSide ? 1 : 0;
    const featKey = `${isFoliage}|${isEnemy}|${isUnit}|${alwaysLit}|${isMetal}|${dbl}|${olKey}|${mesh.castShadow ? 1 : 0}|${mesh.receiveShadow ? 1 : 0}`;
    let b = staticBuckets.get(featKey);
    if (!b) {
      b = {
        sampleMat: mat,
        outline: ol,
        meshes: [],
        castShadow: mesh.castShadow,
        receiveShadow: mesh.receiveShadow,
      };
      staticBuckets.set(featKey, b);
    }
    b.meshes.push(mesh);
  });

  const mergedOutlines: {
    mesh: THREE.Mesh;
    thickness: number;
    color: string;
    isFoliage: boolean;
    keepInk: boolean;
  }[] = [];
  const mergedMeshes = new Set<THREE.Mesh>();

  // `invRoot` transforms vertices into unscaled template-local space, so all scales share one cached geometry!
  const mergeCacheKey = `${entry.file}|${castShadow ? 1 : 0}|${opts?.skipOutline ? 1 : 0}|${opts?.emissiveMat ? 'E' : 'N'}`;
  const cachedMerged = mergedStaticGeoCache.get(mergeCacheKey);

  if (cachedMerged) {
    // Fast path: reuse cached indexed merged geometries (zero CPU merge, zero GPU buffer dupes!)
    for (const [, b] of staticBuckets.entries()) {
      if (b.meshes.length < 2) continue;
      for (const m of b.meshes) {
        mergedMeshes.add(m);
        m.parent?.remove(m);
      }
    }
    for (const item of cachedMerged) {
      const mergedMat = getStaticMergedMaterial(shared, item.sampleMat, item.featKey);
      const mergedMesh = new THREE.Mesh(item.geometry, mergedMat);
      mergedMesh.name = `merged_${entry.file}`;
      mergedMesh.castShadow = item.castShadow;
      mergedMesh.receiveShadow = item.receiveShadow;
      mergedMesh.userData.sharedGeometry = true;
      mergedMesh.userData.sharedMaterial = true;
      if (!item.castShadow) mergedMesh.userData.noShadowCaster = true;
      root.add(mergedMesh);
      if (item.outline) {
        mergedOutlines.push({
          mesh: mergedMesh,
          thickness: item.outline.thickness,
          color: item.outline.color,
          isFoliage: item.outline.isFoliage,
          keepInk: item.outline.keepInk,
        });
      }
    }
  } else {
    const newCacheEntries: CachedMergedStaticEntry[] = [];
    for (const [featKey, b] of staticBuckets.entries()) {
      if (b.meshes.length < 2) continue;
      const mergedGeo = mergeStaticColorMeshes(b.meshes, invRoot);
      if (!mergedGeo) continue;

      const mergedMat = getStaticMergedMaterial(shared, b.sampleMat, featKey);
      const mergedMesh = new THREE.Mesh(mergedGeo, mergedMat);
      mergedMesh.name = `merged_${entry.file}`;
      mergedMesh.castShadow = b.castShadow;
      mergedMesh.receiveShadow = b.receiveShadow;
      mergedMesh.userData.sharedGeometry = true;
      mergedMesh.userData.sharedMaterial = true;
      if (!b.castShadow) mergedMesh.userData.noShadowCaster = true;
      root.add(mergedMesh);

      newCacheEntries.push({
        geometry: mergedGeo,
        featKey,
        sampleMat: b.sampleMat,
        castShadow: b.castShadow,
        receiveShadow: b.receiveShadow,
        outline: b.outline,
      });

      if (b.outline) {
        mergedOutlines.push({
          mesh: mergedMesh,
          thickness: b.outline.thickness,
          color: b.outline.color,
          isFoliage: b.outline.isFoliage,
          keepInk: b.outline.keepInk,
        });
      }
      for (const m of b.meshes) {
        mergedMeshes.add(m);
        m.parent?.remove(m);
      }
    }
    mergedStaticGeoCache.set(mergeCacheKey, newCacheEntries);
  }

  for (const item of toOutline) {
    if (mergedMeshes.has(item.mesh)) continue;
    addInkOutline(item.mesh, item.thickness, item.color, {
      isFoliage: item.isFoliage,
      keepInk: item.keepInk,
      isUnit: isUnitAsset,
      shared,
    });
  }
  for (const item of mergedOutlines) {
    addInkOutline(item.mesh, item.thickness, item.color, {
      isFoliage: item.isFoliage,
      keepInk: item.keepInk,
      isUnit: isUnitAsset,
      shared,
    });
  }

  const sockets: Record<string, THREE.Vector3> = {};
  if (entry.sockets) {
    for (const [name, tuple] of Object.entries(entry.sockets)) {
      if (Array.isArray(tuple) && tuple.length >= 3) {
        sockets[name] = new THREE.Vector3(
          tuple[0] * scale,
          tuple[1] * scale,
          tuple[2] * scale
        );
      }
    }
  }

  if (opts?.fallbackGroup) {
    const fb = opts.fallbackGroup;
    if (fb.parent) {
      fb.parent.remove(fb);
    } else {
      fb.visible = false;
    }
    fb.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh && m.geometry && !m.userData?.sharedGeometry) {
        m.geometry.dispose();
      }
      if (m.isMesh && m.material) {
        const mats = Array.isArray(m.material) ? m.material : [m.material];
        for (let i = 0; i < mats.length; i++) {
          const mat = mats[i];
          if (mat && mat.userData?.sharedMaterial === false) {
            mat.dispose();
          }
        }
      }
    });
  }
  targetGroup.add(root);
  glbAttachVersion++;

  const materials = Array.from(matCache.values());
  const handle: AttachedGlbHandle = {
    root,
    sockets,
    animNodes,
    animations: template.animations,
    materials,
  };
  opts?.onAttached?.(handle);
  return handle;
}

/**
 * Loads a manifest-registered GLB asset, remaps every mesh to the game's
 * storybook shader + palette-driven sepia ink outlines, attaches it to `targetGroup`,
 * and returns a handle exposing scaled sockets and `ANIM_*` object references.
 *
 * When the manifest and template are already cached, attachment happens synchronously
 * to avoid a single-frame fallback flash. While loading asynchronously, any provided
 * `fallbackGroup` is kept hidden and only revealed if loading actually fails.
 */
export function attachGlbAsset(
  assetId: string,
  targetGroup: THREE.Group,
  shared: PainterlyUniforms,
  opts?: AttachGlbOptions
): Promise<AttachedGlbHandle | null> {
  // Synchronous fast-path when manifest & template are already resident in memory.
  // Check only `disposed` (not `.parent`) because builders may attach before parenting.
  if (!opts?.skipCacheClone && cachedManifest !== null) {
    if (targetGroup.userData.disposed) return Promise.resolve(null);
    const entry = cachedManifest[assetId];
    if (!entry?.file) {
      if (opts?.fallbackGroup) opts.fallbackGroup.visible = true;
      opts?.onFailed?.();
      return Promise.resolve(null);
    }
    const url = resolveModelUrl(entry.file);
    if (resolvedGlbCache.has(url)) {
      const template = resolvedGlbCache.get(url) ?? null;
      if (!template) {
        if (opts?.fallbackGroup) opts.fallbackGroup.visible = true;
        opts?.onFailed?.();
        return Promise.resolve(null);
      }
      return Promise.resolve(finalizeGlbAttachment(entry, template, targetGroup, shared, opts));
    }
  }

  // Hide procedural fallback while GLB loads so old models never flash before swap-in.
  if (opts?.fallbackGroup) {
    opts.fallbackGroup.visible = false;
  }

  inFlightAttachCount++;
  return (async () => {
    try {
      const manifest = await loadModelManifest();
      if (!isTargetAlive(targetGroup)) return null;

      const entry = manifest[assetId];
      if (!entry?.file) {
        if (opts?.fallbackGroup) opts.fallbackGroup.visible = true;
        opts?.onFailed?.();
        return null;
      }

      const url = resolveModelUrl(entry.file);
      const template = opts?.skipCacheClone ? await loadGlbRaw(url) : await loadGlbTemplate(url);
      if (!isTargetAlive(targetGroup)) return null;
      if (!template) {
        if (opts?.fallbackGroup) opts.fallbackGroup.visible = true;
        opts?.onFailed?.();
        return null;
      }

      return finalizeGlbAttachment(entry, template, targetGroup, shared, opts);
    } finally {
      notifyAttachSettled();
    }
  })();
}
