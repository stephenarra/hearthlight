import { LAND_GLSL, landUniforms } from './groundWash';
import { TREE_VARIANTS, createTree } from './storybookTrees';
import * as THREE from 'three';
import { GRID_SIZE, PALETTE, TILE_SIZE, gridToWorld } from '../game/constants';
import type { TileNode } from '../game/types';
import { addInkOutline, type PainterlyUniforms } from './shaders/painterlyShader';

// ---------------------------------------------------------------------------
// Deterministic noise helpers for organic cliff sculpting
// ---------------------------------------------------------------------------

function hash2(ix: number, iz: number, seed: number): number {
  let h = (ix * 374761393 + iz * 668265263 + seed * 1442695041) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h = h ^ (h >>> 16);
  return (h >>> 0) / 4294967296;
}

function noise2(x: number, z: number, seed: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const sx = fx * fx * (3 - 2 * fx);
  const sz = fz * fz * (3 - 2 * fz);
  const a = hash2(ix, iz, seed);
  const b = hash2(ix + 1, iz, seed);
  const c = hash2(ix, iz + 1, seed);
  const d = hash2(ix + 1, iz + 1, seed);
  return a + (b - a) * sx + (c - a) * sz + (a - b - c + d) * sx * sz;
}

function fbm2(x: number, z: number, seed: number, octaves = 3): number {
  let v = 0;
  let amp = 0.5;
  let norm = 0;
  let freq = 1;
  for (let i = 0; i < octaves; i++) {
    v += amp * noise2(x * freq, z * freq, seed + i * 71);
    norm += amp;
    amp *= 0.5;
    freq *= 2.04;
  }
  return v / norm;
}

function smin(a: number, b: number, k: number): number {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function distToSegment(px: number, pz: number, ax: number, az: number, bx: number, bz: number): number {
  const abx = bx - ax;
  const abz = bz - az;
  const lenSq = abx * abx + abz * abz;
  if (lenSq < 1e-6) return Math.hypot(px - ax, pz - az);
  const t = Math.max(0, Math.min(1, ((px - ax) * abx + (pz - az) * abz) / lenSq));
  return Math.hypot(px - (ax + abx * t), pz - (az + abz * t));
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------------------------------------------------------------------------
// A grassy top, a stone wall, and grass hanging over the lip between them
// ---------------------------------------------------------------------------

const CLIFF_VERTEX_SHADER = /* glsl */ `
attribute vec3 aCliffMeta; // x = height from foot to top, y = how flat the top is, z = shade in the hollows
uniform mat4 uShadowMatrix;
varying vec3 vWorldPos;
varying vec3 vWorldNormal;
varying vec4 vShadowCoord;
varying vec3 vCliffMeta;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorldPos = wp.xyz;
  vWorldNormal = normalize(mat3(modelMatrix) * normal);
  vShadowCoord = uShadowMatrix * wp;
  vCliffMeta = aCliffMeta;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const CLIFF_FRAGMENT_SHADER = /* glsl */ `
${LAND_GLSL}
varying vec3 vWorldPos;
varying vec3 vWorldNormal;
varying vec4 vShadowCoord;
varying vec3 vCliffMeta;

/** Cracks drawn from the lip down: bunched, uneven, some long and some short, each thinning to nothing. */
float cracks(float along, float high, float every, float seed) {
  float u = along * every + noise(vec2(along * 1.7, seed)) * 2.2;
  float id = floor(u);
  float luck = hash(vec2(id, seed));
  float bunch = smoothstep(0.34, 0.56, noise(vec2(id * 0.31, seed + 5.0)));
  float low = mix(0.70, 0.08, hash(vec2(id, seed + 9.0)));
  float at = 0.5 + (hash(vec2(id, seed + 2.0)) - 0.5) * 0.5 + (noise(vec2(high * 5.0, id)) - 0.5) * 0.22;
  float thin = 0.060 * smoothstep(low, 1.0, high);
  float f = max(fwidth(u), 0.01);
  return step(0.22, luck) * bunch * (1.0 - smoothstep(thin, thin + f, abs(fract(u) - at))) * step(low, high);
}

void main() {
  Light l = landLight(vWorldPos);
  vec3 N = normalize(vWorldNormal);
  vec2 w = vWorldPos.xz;
  float high = clamp(vCliffMeta.x, 0.0, 1.0);
  // The camera looks along the diagonal, so this runs evenly round every wall in view
  float along = (w.x - w.y) * 0.72;

  // Grass hangs over the lip in clumps
  float hang = (noise(vec2(along * 4.2, 2.0)) - 0.5) * 0.34 + (noise(vec2(along * 11.0, 6.0)) - 0.5) * 0.16;
  float top = mix(smoothstep(0.44, 0.78, N.y), vCliffMeta.y, 0.5) + hang;
  float grass = smoothstep(0.50, 0.55, top) * smoothstep(0.2, 0.5, high);

  // The same washes as the meadow, a little sunnier because it is higher
  vec3 turf = vec3(0.735, 0.765, 0.470);
  turf *= 1.0 - 0.07 * wash(w * 1.2 + 4.0, 0.50) - 0.06 * wash(w * 2.1 + 31.0, 0.56);
  turf *= mix(vec3(1.0), vec3(1.02, 0.87, 0.60), l.night);
  turf = mix(turf, vec3(0.44, 0.54, 0.27), smoothstep(0.80, 0.55, top) * 0.75);

  // Warm stone: a pale wash, a darker one in facets, and shade that gathers at the foot and under the grass
  float sunny = smoothstep(-0.15, 0.75, dot(N, normalize(uLightDir)));
  float facet = wash(vec2(along * 1.5, vWorldPos.y * 4.5 + 8.0), 0.48);
  float facet2 = wash(vec2(along * 2.4 + 12.0, vWorldPos.y * 7.0), 0.54);
  vec3 stone = mix(vec3(0.57, 0.48, 0.38), vec3(0.73, 0.64, 0.49), sunny);
  stone *= 1.0 - 0.10 * facet - 0.09 * facet2;   // any stronger and the gaps shine like glass
  stone *= mix(0.72, 1.0, smoothstep(0.0, 0.34, high)) * mix(0.84, 1.0, vCliffMeta.z);
  float under = smoothstep(0.24, 0.49, top) * (1.0 - grass) * smoothstep(0.3, 0.6, high);
  stone = mix(stone, vec3(0.42, 0.35, 0.31), under * 0.42);

  float wall = (1.0 - grass) * smoothstep(0.92, 0.66, N.y);
  float pen = max(cracks(along, high, 5.2, 1.0), cracks(along, high, 9.0, 40.0) * 0.6) * wall;
  float lip = exp(-pow((top - 0.515) / 0.035, 2.0)) * smoothstep(0.3, 0.6, high) * smoothstep(0.25, 0.45, noise(vec2(along * 2.6, 17.0)));

  vec3 pigment = mix(stone, turf, grass);
  pigment = mix(pigment, vec3(0.33, 0.26, 0.20), pen * 0.42);
  pigment = mix(pigment, vec3(0.25, 0.30, 0.15), lip * 0.45);

  // Unlit: bare paper on top, and a grey wash down the wall that says it is high
  vec3 sketch = mix(uParchment * 0.975, uParchment, grass);
  float greyed = wall * (0.34 + 0.20 * facet + 0.16 * facet2 + 0.20 * under + 0.20 * smoothstep(0.35, 0.0, high));
  sketch = mix(sketch, vec3(0.56, 0.52, 0.47), greyed);
  sketch = mix(sketch, vec3(0.34, 0.28, 0.24), max(pen * 0.62, lip * 0.55));

  gl_FragColor = vec4(landColour(sketch, pigment, l, landSun(vShadowCoord, 0.0024)), 1.0);
}
`;

function createCliffMaterial(shared: PainterlyUniforms): THREE.ShaderMaterial {
  const mat = new THREE.ShaderMaterial({
    uniforms: landUniforms(shared),
    vertexShader: CLIFF_VERTEX_SHADER,
    fragmentShader: CLIFF_FRAGMENT_SHADER,
  });
  mat.userData.sharedTexture = true;
  return mat;
}

// ---------------------------------------------------------------------------
// Cluster heightfield builder
// ---------------------------------------------------------------------------

interface CliffTileInfo {
  gx: number;
  gy: number;
  wx: number;
  wz: number;
  variant: number;
  peakHeight: number;
  radiusX: number;
  radiusZ: number;
}

interface NonCliffGuard {
  wx: number;
  wz: number;
  tightness: number; // higher = keep cliff foot tighter (creek/path/fire)
}

/** Trees and grass make room for whatever stands on top. */
const isBuiltOn = (t: TileNode | undefined): boolean => !!t && t.tileId !== 'meadow';

/** Build a deterministic layout key so DioramaEngine only rebuilds cliffs when layout/seed changes. */
export function getCliffLayoutKey(seed: number, grid: TileNode[][]): string {
  const parts: string[] = [String(seed)];
  for (let y = 0; y < GRID_SIZE; y++) {
    for (let x = 0; x < GRID_SIZE; x++) {
      const t = grid[y]?.[x];
      if (t?.isCliff) {
        parts.push(`${x},${y},${t.elevation.toFixed(2)},${t.variant.toFixed(3)}${isBuiltOn(t) ? 'b' : ''}`);
      }
    }
  }
  return parts.join('|');
}

/** The ledges standing on the map now, so a road over them can follow the rock. */
let surfaces: { minX: number; maxX: number; minZ: number; maxZ: number; height: (x: number, z: number) => number }[] = [];
let surfaceVersion = 0;
/** Changes whenever the ledges are rebuilt. */
export const cliffVersion = () => surfaceVersion;
/** Top of the rock at a world position, or -Infinity away from any ledge. */
export function cliffHeightAt(x: number, z: number): number {
  let top = -Infinity;
  for (const s of surfaces) if (x > s.minX && x < s.maxX && z > s.minZ && z < s.maxZ) top = Math.max(top, s.height(x, z));
  return top;
}

/** Build smooth, fused, hand-painted watercolor & dip-pen cliff ridges for every cliff cluster. */
export function buildPainterlyCliffGroup(
  shared: PainterlyUniforms,
  grid: TileNode[][],
  seed: number
): THREE.Group {
  const root = new THREE.Group();
  root.name = 'painterly_cliffs';
  surfaces = [];
  surfaceVersion++;

  const cliffMap = new Map<string, TileNode>();
  for (let y = 0; y < GRID_SIZE; y++) {
    for (let x = 0; x < GRID_SIZE; x++) {
      const t = grid[y]?.[x];
      if (t?.isCliff) cliffMap.set(`${x},${y}`, t);
    }
  }
  if (cliffMap.size === 0) return root;

  const cliffMat = createCliffMaterial(shared);
  // Mark meshes as sharing the material cleanly; dispose once via root.userData.disposeCliffMaterial
  const sharedMatRef = cliffMat;
  sharedMatRef.userData.sharedMaterial = true;

  // Group cliff tiles into 8-connected clusters so distant ridges stay compact & independent
  const visited = new Set<string>();
  const clusters: TileNode[][] = [];
  for (const [key, startTile] of cliffMap.entries()) {
    if (visited.has(key)) continue;
    const queue: TileNode[] = [startTile];
    visited.add(key);
    const cluster: TileNode[] = [];
    while (queue.length > 0) {
      const cur = queue.shift()!;
      cluster.push(cur);
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (dx === 0 && dy === 0) continue;
          const nk = `${cur.gridPos.x + dx},${cur.gridPos.y + dy}`;
          if (!visited.has(nk) && cliffMap.has(nk)) {
            visited.add(nk);
            queue.push(cliffMap.get(nk)!);
          }
        }
      }
    }
    clusters.push(cluster);
  }

  const baseGroundY = 0.095;
  const step = 0.068; // ~15 vertices per tile edge -> silky smooth organic curves

  clusters.forEach((clusterTiles, clusterIdx) => {
    const clusterSet = new Set(clusterTiles.map((t) => `${t.gridPos.x},${t.gridPos.y}`));
    const tileInfos: CliffTileInfo[] = clusterTiles.map((t) => {
      const w = gridToWorld(t.gridPos.x, t.gridPos.y);
      // Buildings stand at tile.elevation, so the top has to end up there.
      const peakHeight = Math.max(0.3, t.elevation - baseGroundY);
      return {
        gx: t.gridPos.x,
        gy: t.gridPos.y,
        wx: w.x,
        wz: w.z,
        variant: t.variant,
        peakHeight,
        radiusX: 0.45 + (t.variant - 0.5) * 0.08,
        radiusZ: 0.44 + ((t.variant * 3.7) % 1 - 0.5) * 0.08,
      };
    });

    // Shoulder bridge segments fusing adjacent cliff tiles into one continuous ridge
    const bridges: Array<{ ax: number; az: number; bx: number; bz: number; r: number }> = [];
    for (let i = 0; i < tileInfos.length; i++) {
      for (let j = i + 1; j < tileInfos.length; j++) {
        const a = tileInfos[i];
        const b = tileInfos[j];
        const dx = Math.abs(a.gx - b.gx);
        const dy = Math.abs(a.gy - b.gy);
        if (dx <= 1 && dy <= 1) {
          bridges.push({
            ax: a.wx,
            az: a.wz,
            bx: b.wx,
            bz: b.wz,
            r: dx + dy === 1 ? 0.29 : 0.23,
          });
        }
      }
    }

    // Collect neighboring non-cliff tiles to keep paths & creeks cleanly unobstructed
    const guards: NonCliffGuard[] = [];
    const seenGuards = new Set<string>();
    for (const ti of tileInfos) {
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const nx = ti.gx + dx;
          const ny = ti.gy + dy;
          const nk = `${nx},${ny}`;
          if (clusterSet.has(nk) || seenGuards.has(nk)) continue;
          const nt = grid[ny]?.[nx];
          if (!nt) continue;
          seenGuards.add(nk);
          const nw = gridToWorld(nx, ny);
          const tight =
            nt.terrain === 'creek' || nt.tileId === 'bridge' || nt.tileId === 'path' || nt.tileId === 'fire'
              ? 0.22
              : nt.placed
                ? 0.14
                : 0.05;
          guards.push({ wx: nw.x, wz: nw.z, tightness: tight });
        }
      }
    }

    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    for (const ti of tileInfos) {
      minX = Math.min(minX, ti.wx - TILE_SIZE * 0.92);
      maxX = Math.max(maxX, ti.wx + TILE_SIZE * 0.92);
      minZ = Math.min(minZ, ti.wz - TILE_SIZE * 0.92);
      maxZ = Math.max(maxZ, ti.wz + TILE_SIZE * 0.92);
    }

    const noiseSeed = (seed + clusterIdx * 313 + 71) | 0;

    // Evaluate smooth sculpted bluff height, plateau mask, and distance to cliff silhouette
    const evalField = (wx: number, wz: number): { h: number; hNorm: number; plateau: number; sd: number } => {
      // Gentle organic 2-octave domain warp so contours never feel boxy or hexagonal
      const warpX = (fbm2(wx * 1.15 + 3.2, wz * 1.15 - 1.7, noiseSeed, 2) - 0.5) * 0.15;
      const warpZ = (fbm2(wx * 1.15 - 2.4, wz * 1.15 + 4.1, noiseSeed + 19, 2) - 0.5) * 0.15;
      const qx = wx + warpX;
      const qz = wz + warpZ;

      let sd = Infinity;
      let peakSum = 0;
      let wSum = 0;
      for (const ti of tileInfos) {
        const dx = (qx - ti.wx) / (ti.radiusX / 0.44);
        const dz = (qz - ti.wz) / (ti.radiusZ / 0.44);
        const d = Math.hypot(dx, dz) - 0.28;
        sd = sd === Infinity ? d : smin(sd, d, 0.24);

        const rawD = Math.hypot(wx - ti.wx, wz - ti.wz);
        const wt = 1 / (0.14 + rawD * rawD);
        peakSum += ti.peakHeight * wt;
        wSum += wt;
      }

      for (const br of bridges) {
        const dSeg = distToSegment(qx, qz, br.ax, br.az, br.bx, br.bz) - br.r;
        sd = smin(sd, dSeg, 0.22);
      }

      // Gently tuck cliff skirt back from adjacent creeks, paths & placed buildings
      for (const gd of guards) {
        if (gd.tightness <= 0.05) continue;
        const distG = Math.hypot(wx - gd.wx, wz - gd.wz);
        const push = (1 - smoothstep(0.38, 0.72, distG)) * gd.tightness;
        sd += push;
      }

      // Slight rocky contour wobble along vertical wall silhouette
      const rockWobble = (fbm2(wx * 2.6 + 1.1, wz * 2.6 - 0.8, noiseSeed + 53, 2) - 0.5) * 0.055;
      sd += rockWobble;

      const localPeak = wSum > 0 ? peakSum / wSum : 0.68;

      // Cross-section profile: concave talus skirt (<= ~0.54 from tile center) -> steep rock wall -> rounded mossy brow
      const t = smoothstep(0.26, -0.07, sd);
      if (t <= 0.0001) {
        return { h: baseGroundY - 0.055, hNorm: 0, plateau: 0, sd };
      }

      // Sculpted bluff profile with concave skirt and softly stepped rock wall
      const skirt = Math.pow(t, 0.72);
      const steepWall = smoothstep(0.10, 0.74, t);
      const profile = skirt * 0.26 + steepWall * 0.74;

      // Subtle wavy horizontal sedimentary ledge shelf wrapping organically around the cliff
      const shelfWave = Math.sin(t * Math.PI * 3.0 + fbm2(wx * 1.4, wz * 1.4, noiseSeed + 97, 2) * 1.8) * 0.028;
      const shelfMask = smoothstep(0.16, 0.36, t) * (1 - smoothstep(0.76, 0.94, t));

      // Rolling grassy ridge crown instead of a dead-flat table
      const crownHill = (fbm2(wx * 1.7 + 2.3, wz * 1.7 - 3.1, noiseSeed + 131, 3) - 0.45) * 0.045;
      const plateauMask = smoothstep(0.68, 0.94, t);

      // Gentle vertical rock rib sculpting on steep walls for rich light & shadow
      const ribNoise = (fbm2(wx * 4.1 - 1.2, wz * 4.1 + 2.8, noiseSeed + 167, 2) - 0.5) * 0.048;
      const wallMask = smoothstep(0.12, 0.38, t) * (1 - smoothstep(0.78, 0.96, t));

      const heightAboveGround = Math.max(
        -0.055,
        profile * localPeak - 0.055 * (1 - smoothstep(0.0, 0.16, t))
        + shelfWave * shelfMask
        + crownHill * plateauMask
        + ribNoise * wallMask
      );
      const h = baseGroundY + heightAboveGround;
      const hNorm = Math.max(0, Math.min(1, heightAboveGround / Math.max(0.35, localPeak)));
      return { h, hNorm, plateau: plateauMask, sd };
    };

    const nx = Math.ceil((maxX - minX) / step) + 1;
    const nz = Math.ceil((maxZ - minZ) / step) + 1;
    const hGrid = new Float32Array(nx * nz);
    const hNormGrid = new Float32Array(nx * nz);
    const pGrid = new Float32Array(nx * nz);

    for (let iz = 0; iz < nz; iz++) {
      const wz = minZ + iz * step;
      for (let ix = 0; ix < nx; ix++) {
        const wx = minX + ix * step;
        const idx = iz * nx + ix;
        const res = evalField(wx, wz);
        hGrid[idx] = res.h;
        hNormGrid[idx] = res.hNorm;
        pGrid[idx] = res.plateau;
      }
    }

    // Read heights off the mesh itself, split into the same triangles, so what is laid on the rock follows it exactly
    const height = (x: number, z: number): number => {
      const fx = Math.min((x - minX) / step, nx - 1.001);
      const fz = Math.min((z - minZ) / step, nz - 1.001);
      const i = Math.floor(fz) * nx + Math.floor(fx);
      const u = fx % 1;
      const v = fz % 1;
      const [a, b, c, d] = [hGrid[i], hGrid[i + 1], hGrid[i + nx], hGrid[i + nx + 1]];
      return u + v < 1 ? a + (b - a) * u + (c - a) * v : d + (c - d) * (1 - u) + (b - d) * (1 - v);
    };
    surfaces.push({ minX, maxX, minZ, maxZ, height });

    // Emit only active vertices touching at least one visible cliff quad
    const vertIndex = new Int32Array(nx * nz).fill(-1);
    const positions: number[] = [];
    const normals: number[] = [];
    const metas: number[] = [];
    const indices: number[] = [];

    const ensureVert = (ix: number, iz: number): number => {
      const gIdx = iz * nx + ix;
      if (vertIndex[gIdx] !== -1) return vertIndex[gIdx];
      const wx = minX + ix * step;
      const wz = minZ + iz * step;
      const h = hGrid[gIdx];

      // Smooth analytical normal via central finite difference
      const ixL = Math.max(0, ix - 1);
      const ixR = Math.min(nx - 1, ix + 1);
      const izD = Math.max(0, iz - 1);
      const izU = Math.min(nz - 1, iz + 1);
      const hL = hGrid[iz * nx + ixL];
      const hR = hGrid[iz * nx + ixR];
      const hD = hGrid[izD * nx + ix];
      const hU = hGrid[izU * nx + ix];
      const dxSpan = (ixR - ixL) * step;
      const dzSpan = (izU - izD) * step;
      const dHdX = dxSpan > 0 ? (hR - hL) / dxSpan : 0;
      const dHdZ = dzSpan > 0 ? (hU - hD) / dzSpan : 0;
      const invLen = 1 / Math.hypot(-dHdX, 1, -dHdZ);

      // Local concavity AO so ridge gullies & base crevices collect soft painted shadow
      const avgNeighbor = (hL + hR + hD + hU) * 0.25;
      const concavity = Math.max(0, avgNeighbor - h);
      const ao = Math.max(0.42, Math.min(1, 1 - concavity * 9.5));

      const outIdx = positions.length / 3;
      positions.push(wx, h, wz);
      normals.push(-dHdX * invLen, invLen, -dHdZ * invLen);
      metas.push(hNormGrid[gIdx], pGrid[gIdx], ao);
      vertIndex[gIdx] = outIdx;
      return outIdx;
    };

    const cutoffY = baseGroundY - 0.04;
    for (let iz = 0; iz < nz - 1; iz++) {
      for (let ix = 0; ix < nx - 1; ix++) {
        const i00 = iz * nx + ix;
        const i10 = iz * nx + ix + 1;
        const i01 = (iz + 1) * nx + ix;
        const i11 = (iz + 1) * nx + ix + 1;
        if (
          hGrid[i00] <= cutoffY &&
          hGrid[i10] <= cutoffY &&
          hGrid[i01] <= cutoffY &&
          hGrid[i11] <= cutoffY
        ) {
          continue;
        }
        const a = ensureVert(ix, iz);
        const b = ensureVert(ix, iz + 1);
        const c = ensureVert(ix + 1, iz);
        const d = ensureVert(ix + 1, iz + 1);
        // Upward (+Y) FrontSide winding
        indices.push(a, b, c, b, d, c);
      }
    }

    if (positions.length === 0) return;

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    geo.setAttribute('aCliffMeta', new THREE.Float32BufferAttribute(metas, 3));
    geo.setIndex(indices);

    const mesh = new THREE.Mesh(geo, sharedMatRef);
    mesh.name = `cliff_ridge_${clusterIdx}`;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.raycast = () => {};
    mesh.userData.sharedTexture = true;
    // Soft walnut-sepia outer silhouette outline with ZERO inter-tile seams
    addInkOutline(mesh, 0.0075, PALETTE.inkBrown);
    root.add(mesh);

    // -----------------------------------------------------------------------
    // One pine
    // -----------------------------------------------------------------------
    const rng = mulberry32((seed * 733 + clusterIdx * 97 + 19) >>> 0);

    // Sort tiles by height so pine trees perch naturally on highest ridge crests
    const sortedPeaks = [...tileInfos].sort((a, b) => b.peakHeight - a.peakHeight);
    // One leaning pine per ledge, off to a corner: the top is a place to build.
    const maxPines = 1;
    const placedTrees: Array<{ wx: number; wz: number }> = [];
    for (const ti of sortedPeaks) {
      if (placedTrees.length >= maxPines) break;
      if (isBuiltOn(grid[ti.gy]?.[ti.gx])) continue;
      const jx = -0.2 - rng() * 0.08;
      const jz = -0.2 - rng() * 0.08;
      const tx = ti.wx + jx;
      const tz = ti.wz + jz;
      if (placedTrees.some((p) => Math.hypot(p.wx - tx, p.wz - tz) < 0.72)) continue;
      const f = evalField(tx, tz);
      if (f.plateau < 0.58) continue;

      const pineHolder = new THREE.Group();
      pineHolder.position.set(tx, f.h - 0.035, tz);
      pineHolder.rotation.y = rng() * Math.PI * 2;
      root.add(pineHolder);

      pineHolder.add(createTree(shared, 'pine', placedTrees.length + Math.floor(rng() * TREE_VARIANTS), 0.20 + rng() * 0.08));
      placedTrees.push({ wx: tx, wz: tz });
    }
  });

  // Ensure shared custom cliff shader material is disposed cleanly on rebuild/teardown
  root.userData.disposeCliffMaterial = () => {
    sharedMatRef.dispose();
  };

  return root;
}
