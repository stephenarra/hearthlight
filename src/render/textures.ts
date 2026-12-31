import * as THREE from 'three';

/**
 * Color-space contract:
 * All procedural CanvasTextures in this module are tagged with `THREE.NoColorSpace`
 * so the raw sRGB byte values painted on each canvas are sampled directly inside
 * `painterlyShader.ts` (which operates in perceptual sRGB space and writes
 * `gl_FragColor` straight out without double-gamma or ACESFilmic washout).
 *
 * This guarantees exact palette hex hits (#F3ECE0, #26263D, #FFB85C, #34241B).
 */

type TextureKey =
  | 'grass'
  | 'cobble'
  | 'water'
  | 'soilCliff'
  | 'cliffRock'
  | 'wood'
  | 'brick'
  | 'thatch'
  | 'bark'
  | 'parchmentGrain'
  | 'unitWashMap'
  | 'softShadow'
  | 'glowHalo'
  | 'berry_leaf_wash';

const textureCache = new Map<TextureKey, THREE.Texture>();
const normalCache = new Map<TextureKey, THREE.Texture>();
const roughnessCache = new Map<TextureKey, THREE.Texture>();
const albedoToKey = new WeakMap<THREE.Texture, TextureKey>();

interface PbrProfile {
  normalStrength: number;
  roughMin: number;
  roughMax: number;
  invertHeight?: boolean;
}

const PBR_PROFILES: Partial<Record<TextureKey, PbrProfile>> = {
  grass: { normalStrength: 2.2, roughMin: 0.68, roughMax: 0.94 },
  cobble: { normalStrength: 3.6, roughMin: 0.44, roughMax: 0.88 },
  water: { normalStrength: 3.2, roughMin: 0.04, roughMax: 0.16 },
  soilCliff: { normalStrength: 3.8, roughMin: 0.78, roughMax: 0.96 },
  cliffRock: { normalStrength: 2.6, roughMin: 0.80, roughMax: 0.96 },
  wood: { normalStrength: 2.8, roughMin: 0.50, roughMax: 0.82 },
  brick: { normalStrength: 3.5, roughMin: 0.64, roughMax: 0.92 },
  thatch: { normalStrength: 3.2, roughMin: 0.78, roughMax: 0.96 },
  bark: { normalStrength: 3.9, roughMin: 0.76, roughMax: 0.96 },
  parchmentGrain: { normalStrength: 1.5, roughMin: 0.82, roughMax: 0.98 },
  berry_leaf_wash: { normalStrength: 0.45, roughMin: 0.86, roughMax: 0.98 },
};

function makeFallbackNormalTexture(): THREE.DataTexture {
  const data = new Uint8Array([128, 128, 255, 255]);
  const tex = new THREE.DataTexture(data, 1, 1, THREE.RGBAFormat);
  tex.colorSpace = THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.needsUpdate = true;
  return tex;
}

function makeFallbackRoughnessTexture(val = 0.78): THREE.DataTexture {
  const b = Math.round(Math.max(0, Math.min(1, val)) * 255);
  const data = new Uint8Array([b, b, b, 255]);
  const tex = new THREE.DataTexture(data, 1, 1, THREE.RGBAFormat);
  tex.colorSpace = THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Derive matched seamless tangent-space Normal Map (Sobel filter) & Roughness Map
 * directly from any procedural albedo CanvasTexture so every material in the diorama
 * has true micro-surface relief and physically accurate specular response.
 */
function buildDerivedPbrMaps(
  key: TextureKey,
  albedoTex: THREE.Texture
): { normal: THREE.Texture; roughness: THREE.Texture } {
  const profile = PBR_PROFILES[key] ?? { normalStrength: 2.0, roughMin: 0.6, roughMax: 0.9 };
  const img = albedoTex.image as HTMLCanvasElement | undefined;
  if (typeof document === 'undefined' || !img || !('getContext' in img)) {
    const n = makeFallbackNormalTexture();
    const r = makeFallbackRoughnessTexture((profile.roughMin + profile.roughMax) * 0.5);
    normalCache.set(key, n);
    roughnessCache.set(key, r);
    return { normal: n, roughness: r };
  }

  // Downsample to max 256 for instant startup + ultra-fast mobile memory footprint
  const w = Math.min(256, img.width || 256);
  const h = Math.min(256, img.height || 256);
  const { canvas: srcCanvas, ctx: srcCtx } = makeCanvas(w, h);
  srcCtx.drawImage(img, 0, 0, w, h);
  const srcData = srcCtx.getImageData(0, 0, w, h).data;

  // Height field from perceptual luminance (for parchment, R channel holds tooth height)
  const height = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) {
    const p = i * 4;
    if (key === 'parchmentGrain') {
      height[i] = srcData[p] / 255;
    } else {
      const lum = (0.299 * srcData[p] + 0.587 * srcData[p + 1] + 0.114 * srcData[p + 2]) / 255;
      height[i] = profile.invertHeight ? 1 - lum : lum;
    }
  }

  const normalCanvas = makeCanvas(w, h);
  const nImg = normalCanvas.ctx.createImageData(w, h);
  const nData = nImg.data;

  const roughCanvas = makeCanvas(w, h);
  const rImg = roughCanvas.ctx.createImageData(w, h);
  const rData = rImg.data;

  const sampleH = (x: number, y: number): number => {
    const wx = ((x % w) + w) % w;
    const wy = ((y % h) + h) % h;
    return height[wy * w + wx];
  };

  const str = profile.normalStrength;
  const rRange = profile.roughMax - profile.roughMin;

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      // Seamless 3x3 Sobel gradient
      const tl = sampleH(x - 1, y - 1);
      const t  = sampleH(x,     y - 1);
      const tr = sampleH(x + 1, y - 1);
      const l  = sampleH(x - 1, y);
      const r  = sampleH(x + 1, y);
      const bl = sampleH(x - 1, y + 1);
      const b  = sampleH(x,     y + 1);
      const br = sampleH(x + 1, y + 1);

      const dx = (tr + 2 * r + br) - (tl + 2 * l + bl);
      const dy = (bl + 2 * b + br) - (tl + 2 * t + tr);
      let nx = -dx * str;
      let ny = -dy * str;
      let nz = 1.0;
      const invLen = 1 / Math.sqrt(nx * nx + ny * ny + nz * nz);
      nx *= invLen;
      ny *= invLen;
      nz *= invLen;

      const idx = (y * w + x) * 4;
      nData[idx] = Math.round((nx * 0.5 + 0.5) * 255);
      nData[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      nData[idx + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      nData[idx + 3] = 255;

      // Higher surfaces (polished stone tops, wet crests, sunlit planks) are slightly smoother;
      // recessed mortar, deep bark fissures, and soil cracks are rougher/matte.
      const hv = height[y * w + x];
      const roughVal = Math.max(
        0.04,
        Math.min(1.0, profile.roughMax - hv * rRange)
      );
      const rb = Math.round(roughVal * 255);
      rData[idx] = rb;
      rData[idx + 1] = rb;
      rData[idx + 2] = rb;
      rData[idx + 3] = 255;
    }
  }

  normalCanvas.ctx.putImageData(nImg, 0, 0);
  roughCanvas.ctx.putImageData(rImg, 0, 0);

  const normalTex = finalizeTexture(normalCanvas.canvas, albedoTex.wrapS, albedoTex.wrapT);
  const roughTex = finalizeTexture(roughCanvas.canvas, albedoTex.wrapS, albedoTex.wrapT);
  normalCache.set(key, normalTex);
  roughnessCache.set(key, roughTex);
  return { normal: normalTex, roughness: roughTex };
}

/** Look up matched procedural normal & roughness maps for any albedo texture created here. */
export function getPbrMapsForTexture(
  albedoTex: THREE.Texture | undefined
): { normalMap: THREE.Texture; roughnessMap: THREE.Texture; normalStrength: number } | null {
  if (!albedoTex) return null;
  const key = albedoToKey.get(albedoTex);
  if (!key) return null;
  const profile = PBR_PROFILES[key];
  let normalMap = normalCache.get(key);
  let roughnessMap = roughnessCache.get(key);
  if (!normalMap || !roughnessMap) {
    const built = buildDerivedPbrMaps(key, albedoTex);
    normalMap = built.normal;
    roughnessMap = built.roughness;
  }
  return {
    normalMap,
    roughnessMap,
    normalStrength: profile?.normalStrength ?? 2.0,
  };
}

// ---------------------------------------------------------------------------
// Seeded PRNG & smooth periodic helpers (deterministic across reloads)
// ---------------------------------------------------------------------------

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

function hashPeriodic(ix: number, iy: number, period: number, seed: number): number {
  const px = ((ix % period) + period) % period;
  const py = ((iy % period) + period) % period;
  let h = (px * 374761393 + py * 668265263 + seed * 1442695041) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h = h ^ (h >>> 16);
  return (h >>> 0) / 4294967296;
}

function periodicValueNoise(
  u: number,
  v: number,
  period: number,
  seed: number
): number {
  const x = u * period;
  const y = v * period;
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const a = hashPeriodic(ix, iy, period, seed);
  const b = hashPeriodic(ix + 1, iy, period, seed);
  const c = hashPeriodic(ix, iy + 1, period, seed);
  const d = hashPeriodic(ix + 1, iy + 1, period, seed);
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}

function periodicFbm(
  u: number,
  v: number,
  basePeriod: number,
  octaves: number,
  seed: number
): number {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  let period = basePeriod;
  for (let i = 0; i < octaves; i++) {
    sum += amp * periodicValueNoise(u, v, period, seed + i * 97);
    norm += amp;
    amp *= 0.5;
    period *= 2;
  }
  return sum / norm;
}

function makeCanvas(width: number, height: number): {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
} {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not initialize 2D canvas context for procedural texture');
  }
  return { canvas, ctx };
}

function makeFallbackTexture(hex: string): THREE.DataTexture {
  const color = new THREE.Color(hex).convertLinearToSRGB();
  const data = new Uint8Array([
    Math.round(color.r * 255),
    Math.round(color.g * 255),
    Math.round(color.b * 255),
    255,
  ]);
  const tex = new THREE.DataTexture(data, 1, 1, THREE.RGBAFormat);
  tex.colorSpace = THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.needsUpdate = true;
  return tex;
}

function finalizeTexture(
  canvas: HTMLCanvasElement,
  wrapS: THREE.Wrapping = THREE.RepeatWrapping,
  wrapT: THREE.Wrapping = THREE.RepeatWrapping
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  // Keep raw sRGB bytes for painterlyShader (avoids double-gamma).
  tex.colorSpace = THREE.NoColorSpace;
  tex.wrapS = wrapS;
  tex.wrapT = wrapT;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/** Tiling texture from raw bytes. Four-channel data must skip the canvas, which wipes colour wherever alpha is low. */
function finalizeBytes(bytes: Uint8Array, size: number): THREE.DataTexture {
  const tex = new THREE.DataTexture(bytes, size, size, THREE.RGBAFormat);
  tex.colorSpace = THREE.NoColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

function getOrCreate(
  key: TextureKey,
  fallbackHex: string,
  builder: () => THREE.Texture
): THREE.Texture {
  const cached = textureCache.get(key);
  if (cached) return cached;
  if (typeof document === 'undefined') {
    const fb = makeFallbackTexture(fallbackHex);
    textureCache.set(key, fb);
    albedoToKey.set(fb, key);
    return fb;
  }
  const tex = builder();
  textureCache.set(key, tex);
  albedoToKey.set(tex, key);
  return tex;
}

/** Draw callback wrapped across tile borders for seamless RepeatWrapping. */
function drawWrapped(
  sizeW: number,
  sizeH: number,
  x: number,
  y: number,
  margin: number,
  draw: (ox: number, oy: number) => void
): void {
  const oxList = [0];
  const oyList = [0];
  if (x - margin < 0) oxList.push(sizeW);
  if (x + margin > sizeW) oxList.push(-sizeW);
  if (y - margin < 0) oyList.push(sizeH);
  if (y + margin > sizeH) oyList.push(-sizeH);
  for (const ox of oxList) {
    for (const oy of oyList) {
      draw(x + ox, y + oy);
    }
  }
}

function paintWatercolorWash(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  count: number,
  colors: string[],
  rand: () => number,
  minR: number,
  maxR: number,
  alphaMin: number,
  alphaMax: number,
  edgeRingAlpha = 0.032,
  edgeColor = '#34241B'
): void {
  for (let i = 0; i < count; i++) {
    const x = rand() * w;
    const y = rand() * h;
    const rx = minR + rand() * (maxR - minR);
    const ry = rx * (0.68 + rand() * 0.52);
    const rot = rand() * Math.PI * 2;
    const color = colors[Math.floor(rand() * colors.length)];
    const alpha = alphaMin + rand() * (alphaMax - alphaMin);

    drawWrapped(w, h, x, y, Math.max(rx, ry) + 4, (cx, cy) => {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(rot);
      ctx.scale(1, ry / rx);

      const grad = ctx.createRadialGradient(0, 0, rx * 0.12, 0, 0, rx);
      grad.addColorStop(0, color);
      grad.addColorStop(0.72, color);
      grad.addColorStop(1, 'rgba(0,0,0,0)');

      ctx.globalAlpha = alpha;
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(0, 0, rx, 0, Math.PI * 2);
      ctx.fill();

      // Subtle dried watercolor pigment edge ring
      if (edgeRingAlpha > 0) {
        ctx.globalAlpha = edgeRingAlpha;
        ctx.strokeStyle = edgeColor;
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.arc(0, 0, rx * 0.87, rand() * 0.5, Math.PI * (1.2 + rand() * 0.6));
        ctx.stroke();
      }
      ctx.restore();
    });
  }
}

// ---------------------------------------------------------------------------
// Public procedural textures
// ---------------------------------------------------------------------------

/** Airy Beatrix-Potter watercolor woodland meadow with bright highlights, blades & clover specks. */
export function getGrassTexture(): THREE.Texture {
  return getOrCreate('grass', '#7E9A54', () => {
    const size = 512;
    const { canvas, ctx } = makeCanvas(size, size);
    const rand = mulberry32(1013);

    // Light airy sage-moss wash base so bright parchment shines through in the shader
    ctx.fillStyle = '#97AD6E';
    ctx.fillRect(0, 0, size, size);

    // Broad warm-to-cool meadow washes with generous bright breathing spaces
    paintWatercolorWash(
      ctx,
      size,
      size,
      86,
      ['#AFC184', '#7E9A54', '#BCCBA0', '#6E8C4A', '#A1B474', '#CDD8B0'],
      rand,
      36,
      98,
      0.14,
      0.28,
      0.022,
      '#475534'
    );

    // Softer small brush dabs for airy botanical tooth
    paintWatercolorWash(
      ctx,
      size,
      size,
      135,
      ['#BBD094', '#7C9855', '#DCE4C4', '#6A8648'],
      rand,
      10,
      28,
      0.12,
      0.24,
      0.0
    );

    // Delicate hand-inked grass blade tufts + negative-space cream-highlight blades
    for (let i = 0; i < 165; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const blades = 2 + Math.floor(rand() * 3);
      const isHighlight = rand() > 0.56;
      drawWrapped(size, size, x, y, 16, (cx, cy) => {
        ctx.save();
        ctx.strokeStyle = isHighlight ? '#E9EBD6' : '#4E6538';
        ctx.globalAlpha = isHighlight ? 0.56 : 0.34;
        ctx.lineWidth = isHighlight ? 1.35 : 1.1;
        ctx.lineCap = 'round';
        for (let b = 0; b < blades; b++) {
          const ox = (b - (blades - 1) / 2) * 3.1;
          const h = 6 + rand() * 8;
          const lean = (rand() - 0.5) * 6;
          ctx.beginPath();
          ctx.moveTo(cx + ox, cy);
          ctx.quadraticCurveTo(cx + ox + lean * 0.4, cy - h * 0.55, cx + ox + lean, cy - h);
          ctx.stroke();
        }
        ctx.restore();
      });
    }

    // Tiny clover clusters & storybook cream daisy specks
    for (let i = 0; i < 88; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const kind = rand();
      drawWrapped(size, size, x, y, 8, (cx, cy) => {
        ctx.save();
        if (kind < 0.7) {
          ctx.fillStyle = rand() > 0.5 ? '#668443' : '#8BA462';
          ctx.globalAlpha = 0.48;
          for (let c = 0; c < 3; c++) {
            const a = c * ((Math.PI * 2) / 3) + rand() * 0.4;
            ctx.beginPath();
            ctx.arc(cx + Math.cos(a) * 2.1, cy + Math.sin(a) * 2.1, 1.8, 0, Math.PI * 2);
            ctx.fill();
          }
        } else {
          // Tiny Beatrix-Potter cream/buttercup speck
          ctx.fillStyle = kind > 0.89 ? '#F7E3A8' : '#F8F2E7';
          ctx.globalAlpha = 0.88;
          ctx.beginPath();
          ctx.arc(cx, cy, 1.8 + rand() * 1.1, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#D9A74E';
          ctx.beginPath();
          ctx.arc(cx, cy, 0.8, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      });
    }

    return finalizeTexture(canvas);
  });
}

/** Airy hand-inked rounded flagstones with soft sandy mortar, whisper highlights & moss flecks. */
export function getCobbleTexture(): THREE.Texture {
  return getOrCreate('cobble', '#C8B8A2', () => {
    const size = 512;
    const { canvas, ctx } = makeCanvas(size, size);
    const rand = mulberry32(2027);

    // Lighter warm sandy-cream mortar base so flagstones feel storybook, never heavy
    ctx.fillStyle = '#ADA08D';
    ctx.fillRect(0, 0, size, size);
    paintWatercolorWash(
      ctx,
      size,
      size,
      44,
      ['#9E907C', '#C2B49F', '#B6A895', '#A5A88C'],
      rand,
      20,
      64,
      0.14,
      0.24,
      0
    );

    const rows = 6;
    const rowH = size / rows;
    const stonePalette = [
      '#D6C8B4',
      '#C8B8A2',
      '#DED3C3',
      '#C2B3A0',
      '#CFC5B6',
      '#CBC0B0',
      '#D2C4AE',
      '#C1C2AD',
    ];

    for (let r = 0; r < rows; r++) {
      const cols = 5 + (r % 2);
      const colW = size / cols;
      const offsetX = r % 2 === 0 ? 0 : colW * 0.45;
      for (let c = 0; c < cols; c++) {
        const cxBase = (offsetX + (c + 0.5) * colW) % size;
        const cyBase = (r + 0.5) * rowH;
        const w = colW * (0.81 + rand() * 0.08);
        const h = rowH * (0.77 + rand() * 0.1);
        const fill = stonePalette[Math.floor(rand() * stonePalette.length)];
        const jitterPoints: Array<[number, number]> = [];
        const segs = 12;
        for (let s = 0; s < segs; s++) {
          const ang = (s / segs) * Math.PI * 2;
          const cos = Math.cos(ang);
          const sin = Math.sin(ang);
          const sqX = Math.sign(cos) * Math.pow(Math.abs(cos), 0.58) * (w * 0.5);
          const sqY = Math.sign(sin) * Math.pow(Math.abs(sin), 0.58) * (h * 0.5);
          const wob = 0.92 + rand() * 0.12;
          jitterPoints.push([sqX * wob, sqY * wob]);
        }

        const drawStone = (cx: number, cy: number) => {
          ctx.save();
          ctx.translate(cx, cy);

          // Soft warm-walnut mortar contact shadow
          ctx.beginPath();
          jitterPoints.forEach(([px, py], idx) => {
            if (idx === 0) ctx.moveTo(px + 1.5, py + 2.5);
            else ctx.lineTo(px + 1.5, py + 2.5);
          });
          ctx.closePath();
          ctx.fillStyle = 'rgba(52, 36, 27, 0.14)';
          ctx.fill();

          // Stone body
          ctx.beginPath();
          jitterPoints.forEach(([px, py], idx) => {
            const next = jitterPoints[(idx + 1) % jitterPoints.length];
            const mx = (px + next[0]) * 0.5;
            const my = (py + next[1]) * 0.5;
            if (idx === 0) {
              const prev = jitterPoints[jitterPoints.length - 1];
              ctx.moveTo((prev[0] + px) * 0.5, (prev[1] + py) * 0.5);
            }
            ctx.quadraticCurveTo(px, py, mx, my);
          });
          ctx.closePath();
          ctx.fillStyle = fill;
          ctx.fill();

          // Inner painterly gradient (bright cotton paper highlight top-left)
          const g = ctx.createLinearGradient(-w * 0.4, -h * 0.4, w * 0.4, h * 0.4);
          g.addColorStop(0, 'rgba(248, 242, 231, 0.44)');
          g.addColorStop(0.58, 'rgba(248, 242, 231, 0.0)');
          g.addColorStop(1, 'rgba(52, 36, 27, 0.12)');
          ctx.fillStyle = g;
          ctx.fill();

          // Delicate walnut-sepia ink outline
          ctx.strokeStyle = '#34241B';
          ctx.lineWidth = 1.75;
          ctx.globalAlpha = 0.54;
          ctx.stroke();

          // Tiny mineral speckle inside stone
          ctx.globalAlpha = 0.14;
          ctx.fillStyle = '#6B5D58';
          for (let k = 0; k < 5; k++) {
            const sx = (rand() - 0.5) * w * 0.6;
            const sy = (rand() - 0.5) * h * 0.6;
            ctx.beginPath();
            ctx.arc(sx, sy, 0.9 + rand() * 1.2, 0, Math.PI * 2);
            ctx.fill();
          }

          ctx.restore();
        };

        drawWrapped(size, size, cxBase, cyBase, Math.max(w, h) * 0.7, drawStone);
      }
    }

    // Occasional soft sage-moss tufts tucked into mortar joints
    for (let i = 0; i < 40; i++) {
      const x = rand() * size;
      const y = rand() * size;
      drawWrapped(size, size, x, y, 10, (cx, cy) => {
        ctx.save();
        ctx.fillStyle = rand() > 0.5 ? '#8BA663' : '#7E9A54';
        ctx.globalAlpha = 0.46;
        for (let d = 0; d < 3; d++) {
          ctx.beginPath();
          ctx.arc(
            cx + (rand() - 0.5) * 6,
            cy + (rand() - 0.5) * 6,
            2 + rand() * 2.2,
            0,
            Math.PI * 2
          );
          ctx.fill();
        }
        ctx.restore();
      });
    }

    return finalizeTexture(canvas);
  });
}

/** Airy cerulean-teal watercolor creek wash with negative-space foam ribbons & ripples. */
export function getWaterTexture(): THREE.Texture {
  return getOrCreate('water', '#6AA4B0', () => {
    const size = 512;
    const { canvas, ctx } = makeCanvas(size, size);
    const rand = mulberry32(3037);

    ctx.fillStyle = '#75AEB9';
    ctx.fillRect(0, 0, size, size);

    // Soft teal, pale aqua & whisper cream-blue watercolor blooms
    paintWatercolorWash(
      ctx,
      size,
      size,
      78,
      ['#558E9B', '#8AC0C8', '#6AA4B0', '#A4D1D4', '#4B808E', '#C9E1DF'],
      rand,
      36,
      96,
      0.16,
      0.30,
      0.0
    );

    // Undulating creek current ribbons (seamless horizontal sine waves with hand-drawn ink edge)
    for (let i = 0; i < 28; i++) {
      const baseY = (i / 28) * size + (rand() - 0.5) * 12;
      const amp = 6 + rand() * 10;
      const freq = 1 + Math.floor(rand() * 3);
      const phase = rand() * Math.PI * 2;
      const isFoam = i % 3 === 0;
      const isInkRipple = i % 4 === 1;
      const lw = isFoam ? 2.2 + rand() * 2.2 : isInkRipple ? 1.4 + rand() * 1.1 : 3.2 + rand() * 3.0;
      drawWrapped(size, size, size * 0.5, baseY, amp + 8, (_cx, cy) => {
        ctx.save();
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.beginPath();
        for (let x = 0; x <= size; x += 8) {
          const y = cy + Math.sin((x / size) * Math.PI * 2 * freq + phase) * amp;
          if (x === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.strokeStyle = isFoam ? '#FBF7EF' : isInkRipple ? '#2F5563' : '#427582';
        ctx.globalAlpha = isFoam ? 0.62 : isInkRipple ? 0.34 : 0.22;
        ctx.lineWidth = lw;
        ctx.stroke();

        // Companion fine ink contour hugging pale wave crests for a hand-drawn creek look
        if (isFoam) {
          ctx.beginPath();
          for (let x = 0; x <= size; x += 8) {
            const y = cy + 2.4 + Math.sin((x / size) * Math.PI * 2 * freq + phase) * amp;
            if (x === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          }
          ctx.strokeStyle = '#365B68';
          ctx.globalAlpha = 0.24;
          ctx.lineWidth = 1.15;
          ctx.stroke();
        }
        ctx.restore();
      });
    }

    // Crisp negative-space paper foam swirls & delicate hand-inked ripple arcs
    for (let i = 0; i < 66; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const r = 10 + rand() * 24;
      const start = rand() * Math.PI * 2;
      const tilt = (rand() - 0.5) * 0.32;
      const isHighlight = rand() > 0.28;
      drawWrapped(size, size, x, y, r + 6, (cx, cy) => {
        ctx.save();
        ctx.strokeStyle = isHighlight ? '#FBF7EF' : '#355B68';
        ctx.globalAlpha = isHighlight ? 0.48 + rand() * 0.28 : 0.24 + rand() * 0.16;
        ctx.lineWidth = isHighlight ? 1.55 + rand() * 1.15 : 1.15 + rand() * 0.85;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.ellipse(cx, cy, r * 1.35, r * 0.48, tilt, start, start + Math.PI * 0.82);
        ctx.stroke();
        ctx.restore();
      });
    }

    return finalizeTexture(canvas);
  });
}

/** Layered earthy sepia/umber soil cutaway with pebbles and hanging roots. */
export function getSoilCliffTexture(): THREE.Texture {
  return getOrCreate('soilCliff', '#634631', () => {
    const w = 512;
    const h = 256;
    const { canvas, ctx } = makeCanvas(w, h);
    const rand = mulberry32(4049);

    // Vertical soil strata gradient
    const bg = ctx.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0.0, '#7E5D44');
    bg.addColorStop(0.28, '#6B4E37');
    bg.addColorStop(0.65, '#533A28');
    bg.addColorStop(1.0, '#3C281C');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // Wavy geological earth bands
    const strataColors = ['#826047', '#634631', '#4E3525', '#71513A', '#432D20'];
    for (let s = 0; s < 5; s++) {
      const yBase = 40 + s * 42;
      const freq = 2 + (s % 2);
      const phase = rand() * Math.PI * 2;
      ctx.save();
      ctx.fillStyle = strataColors[s % strataColors.length];
      ctx.globalAlpha = 0.4;
      ctx.beginPath();
      ctx.moveTo(0, h);
      for (let x = 0; x <= w; x += 8) {
        const y = yBase + Math.sin((x / w) * Math.PI * 2 * freq + phase) * 9;
        ctx.lineTo(x, y);
      }
      ctx.lineTo(w, h);
      ctx.closePath();
      ctx.fill();

      // Delicate walnut stratum ink line
      ctx.strokeStyle = '#34241B';
      ctx.globalAlpha = 0.22;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      for (let x = 0; x <= w; x += 8) {
        const y = yBase + Math.sin((x / w) * Math.PI * 2 * freq + phase) * 9;
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
      ctx.restore();
    }

    // Embedded rounded pebbles & clay clods
    const pebblePalette = ['#978573', '#AE9C87', '#786757', '#A48E77', '#645243'];
    for (let i = 0; i < 65; i++) {
      const x = rand() * w;
      const y = 32 + rand() * (h - 48);
      const rx = 5 + rand() * 14;
      const ry = rx * (0.55 + rand() * 0.35);
      const rot = (rand() - 0.5) * 0.6;
      const color = pebblePalette[Math.floor(rand() * pebblePalette.length)];
      drawWrapped(w, h, x, y, rx + 4, (cx, cy) => {
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(rot);
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#34241B';
        ctx.globalAlpha = 0.38;
        ctx.lineWidth = 1.25;
        ctx.stroke();
        ctx.restore();
      });
    }

    // Overhanging grassy moss lip along the top edge
    ctx.save();
    ctx.fillStyle = '#7E9A54';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    for (let x = 0; x <= w; x += 8) {
      const drip =
        18 +
        Math.sin((x / w) * Math.PI * 2 * 6) * 6 +
        Math.cos((x / w) * Math.PI * 2 * 13 + 0.9) * 4;
      ctx.lineTo(x, drip);
    }
    ctx.lineTo(w, 0);
    ctx.closePath();
    ctx.fill();

    // Sunlit moss edge stroke
    ctx.strokeStyle = '#ACC280';
    ctx.lineWidth = 2.8;
    ctx.globalAlpha = 0.65;
    ctx.beginPath();
    for (let x = 0; x <= w; x += 8) {
      const drip =
        10 +
        Math.sin((x / w) * Math.PI * 2 * 6) * 4 +
        Math.cos((x / w) * Math.PI * 2 * 13 + 0.9) * 2;
      if (x === 0) ctx.moveTo(x, drip);
      else ctx.lineTo(x, drip);
    }
    ctx.stroke();

    // Walnut lip contour under moss overhang
    ctx.strokeStyle = '#34241B';
    ctx.globalAlpha = 0.62;
    ctx.lineWidth = 2.1;
    ctx.beginPath();
    for (let x = 0; x <= w; x += 8) {
      const drip =
        18 +
        Math.sin((x / w) * Math.PI * 2 * 6) * 6 +
        Math.cos((x / w) * Math.PI * 2 * 13 + 0.9) * 4;
      if (x === 0) ctx.moveTo(x, drip);
      else ctx.lineTo(x, drip);
    }
    ctx.stroke();
    ctx.restore();

    // Crooked hanging walnut roots
    for (let i = 0; i < 16; i++) {
      const startX = rand() * w;
      const len = 38 + rand() * 95;
      drawWrapped(w, h, startX, 20, 22, (cx) => {
        ctx.save();
        ctx.strokeStyle = '#3F2B1E';
        ctx.lineWidth = 2.0 + rand() * 2.2;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(cx, 12);
        let px = cx;
        let py = 12;
        const steps = 4;
        for (let k = 1; k <= steps; k++) {
          const nx = px + (rand() - 0.5) * 18;
          const ny = 12 + (len * k) / steps;
          ctx.quadraticCurveTo(px + (rand() - 0.5) * 10, (py + ny) * 0.5, nx, ny);
          px = nx;
          py = ny;
        }
        ctx.stroke();
        ctx.strokeStyle = '#9A775A';
        ctx.lineWidth = 0.9;
        ctx.globalAlpha = 0.45;
        ctx.stroke();
        ctx.restore();
      });
    }

    return finalizeTexture(canvas, THREE.RepeatWrapping, THREE.ClampToEdgeWrapping);
  });
}

/** Seamless hand-painted limestone/woodland cliff rock watercolor wash with soft strata & ink clefts. */
export function getCliffRockTexture(): THREE.Texture {
  return getOrCreate('cliffRock', '#B9AC96', () => {
    const size = 512;
    const { canvas, ctx } = makeCanvas(size, size);
    const rand = mulberry32(4517);

    // Warm sunlit limestone-parchment wash base
    ctx.fillStyle = '#BEB29D';
    ctx.fillRect(0, 0, size, size);

    // Broad organic watercolor washes balancing warm buff/ochre stone & cool slate-taupe shadows
    paintWatercolorWash(
      ctx,
      size,
      size,
      92,
      ['#CFC3AE', '#ADA08D', '#DBD1BE', '#96938F', '#B8AB94', '#949E7D', '#C5B69C', '#898581'],
      rand,
      40,
      118,
      0.16,
      0.30,
      0.024,
      '#4E4237'
    );

    // Soft undulating horizontal sedimentary rock bands (seamless in X and Y)
    const bandCount = 8;
    const bandColors = ['#D8CEBA', '#A29889', '#8E8E90', '#C9BC9F', '#B4A893', '#96968E'];
    for (let b = 0; b < bandCount; b++) {
      const yBase = (b / bandCount) * size + (rand() - 0.5) * 18;
      const bandH = 22 + rand() * 34;
      const freq = 1 + (b % 3);
      const phase = rand() * Math.PI * 2;
      const col = bandColors[b % bandColors.length];
      const drawBand = (_ox: number, oy: number) => {
        ctx.save();
        ctx.beginPath();
        for (let x = 0; x <= size; x += 8) {
          const wave = Math.sin((x / size) * Math.PI * 2 * freq + phase) * 9
            + Math.cos((x / size) * Math.PI * 2 * (freq + 2) + phase * 1.7) * 4;
          const y = yBase + oy + wave;
          if (x === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        for (let x = size; x >= 0; x -= 8) {
          const wave = Math.sin((x / size) * Math.PI * 2 * freq + phase + 0.5) * 10
            + Math.sin((x / size) * Math.PI * 2 * (freq + 1) - phase) * 4;
          ctx.lineTo(x, yBase + oy + bandH + wave);
        }
        ctx.closePath();
        ctx.fillStyle = col;
        ctx.globalAlpha = 0.24 + rand() * 0.14;
        ctx.fill();

        // Pale cream sunlit dry-brush ledge highlight along top of sedimentary shelf
        ctx.beginPath();
        for (let x = 0; x <= size; x += 8) {
          const wave = Math.sin((x / size) * Math.PI * 2 * freq + phase) * 9
            + Math.cos((x / size) * Math.PI * 2 * (freq + 2) + phase * 1.7) * 4;
          const y = yBase + oy + wave + 2;
          if (x === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.strokeStyle = '#EFE7D6';
        ctx.globalAlpha = 0.34;
        ctx.lineWidth = 2.6 + rand() * 2.2;
        ctx.lineCap = 'round';
        ctx.stroke();

        // Delicate broken walnut-sepia bedding line beneath the ledge
        ctx.beginPath();
        let drawing = false;
        for (let x = 0; x <= size; x += 10) {
          const gap = Math.sin(x * 0.045 + b * 2.1 + phase);
          const wave = Math.sin((x / size) * Math.PI * 2 * freq + phase + 0.5) * 10
            + Math.sin((x / size) * Math.PI * 2 * (freq + 1) - phase) * 4;
          const y = yBase + oy + bandH + wave;
          if (gap > -0.35) {
            if (!drawing) {
              ctx.moveTo(x, y);
              drawing = true;
            } else {
              ctx.lineTo(x, y);
            }
          } else {
            drawing = false;
          }
        }
        ctx.strokeStyle = '#4B3E33';
        ctx.globalAlpha = 0.22;
        ctx.lineWidth = 1.45;
        ctx.lineCap = 'round';
        ctx.stroke();
        ctx.restore();
      };
      drawWrapped(size, size, size * 0.5, yBase, bandH + 24, drawBand);
    }

    // Horizontal dry-brush gouache strokes for painterly rock texture
    for (let i = 0; i < 150; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const len = 18 + rand() * 54;
      const h = 3 + rand() * 9;
      const tilt = (rand() - 0.5) * 0.16;
      const pick = rand();
      const strokeCol = pick > 0.68 ? '#EAE2D2' : pick > 0.34 ? '#7F7972' : '#9E9381';
      drawWrapped(size, size, x, y, len * 0.6 + 6, (cx, cy) => {
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(tilt);
        ctx.fillStyle = strokeCol;
        ctx.globalAlpha = pick > 0.68 ? 0.20 : 0.16;
        ctx.beginPath();
        ctx.ellipse(0, 0, len * 0.5, h * 0.5, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      });
    }

    // Subtle cool-olive vertical weather stains & gentle mineral speckles
    for (let i = 0; i < 42; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const len = 28 + rand() * 76;
      const w = 6 + rand() * 14;
      drawWrapped(size, size, x, y, len * 0.6, (cx, cy) => {
        ctx.save();
        const grad = ctx.createLinearGradient(cx, cy - len * 0.5, cx, cy + len * 0.5);
        grad.addColorStop(0, 'rgba(104, 114, 86, 0.0)');
        grad.addColorStop(0.3, rand() > 0.45 ? 'rgba(98, 108, 82, 0.14)' : 'rgba(86, 86, 98, 0.14)');
        grad.addColorStop(1, 'rgba(86, 86, 98, 0.0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.ellipse(cx, cy, w * 0.5, len * 0.5, (rand() - 0.5) * 0.12, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      });
    }

    // Sparse hand-drawn vertical/diagonal cleft cracks with soft pen lifts
    for (let i = 0; i < 34; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const len = 20 + rand() * 58;
      drawWrapped(size, size, x, y, len * 0.7, (cx, cy) => {
        ctx.save();
        ctx.strokeStyle = rand() > 0.35 ? '#483B31' : '#575A66';
        ctx.globalAlpha = 0.16 + rand() * 0.14;
        ctx.lineWidth = 1.05 + rand() * 0.9;
        ctx.lineCap = 'round';
        ctx.beginPath();
        let px = cx;
        let py = cy - len * 0.5;
        ctx.moveTo(px, py);
        const segs = 3 + Math.floor(rand() * 2);
        for (let s = 1; s <= segs; s++) {
          const nx = px + (rand() - 0.5) * 14;
          const ny = cy - len * 0.5 + (len * s) / segs;
          ctx.quadraticCurveTo(px + (rand() - 0.5) * 8, (py + ny) * 0.5, nx, ny);
          px = nx;
          py = ny;
        }
        ctx.stroke();
        ctx.restore();
      });
    }

    return finalizeTexture(canvas);
  });
}

/** Warm weathered timber planks aligned to #9A6C48 with delicate walnut woodgrain lines. */
export function getWoodTexture(): THREE.Texture {
  return getOrCreate('wood', '#9A6C48', () => {
    const size = 256;
    const { canvas, ctx } = makeCanvas(size, size);
    const rand = mulberry32(5051);

    const planks = 5;
    const pH = size / planks;
    const woodPalette = ['#A97D58', '#9A6C48', '#B68C68', '#A07450', '#916645'];

    for (let i = 0; i < planks; i++) {
      const y0 = i * pH;
      ctx.fillStyle = woodPalette[i % woodPalette.length];
      ctx.fillRect(0, y0, size, pH);

      // Subtle vertical bevel gradient per plank with bright parchment edge catch
      const g = ctx.createLinearGradient(0, y0, 0, y0 + pH);
      g.addColorStop(0, 'rgba(248, 242, 231, 0.28)');
      g.addColorStop(0.28, 'rgba(248, 242, 231, 0)');
      g.addColorStop(0.8, 'rgba(52, 36, 27, 0.06)');
      g.addColorStop(1, 'rgba(52, 36, 27, 0.20)');
      ctx.fillStyle = g;
      ctx.fillRect(0, y0, size, pH);

      // Flowing delicate walnut ink woodgrain lines
      ctx.save();
      ctx.strokeStyle = '#34241B';
      ctx.globalAlpha = 0.22;
      ctx.lineWidth = 1.0;
      for (let line = 0; line < 7; line++) {
        const ly = y0 + 5 + (line / 7) * (pH - 10) + (rand() - 0.5) * 3;
        const amp = 1.2 + rand() * 2.1;
        const phase = rand() * Math.PI * 2;
        ctx.beginPath();
        for (let x = 0; x <= size; x += 8) {
          const y = ly + Math.sin((x / size) * Math.PI * 2 + phase) * amp;
          if (x === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
      }

      // Optional tiny wood knot
      if (rand() > 0.4) {
        const kx = 36 + rand() * (size - 72);
        const ky = y0 + pH * (0.3 + rand() * 0.4);
        ctx.globalAlpha = 0.28;
        ctx.beginPath();
        ctx.ellipse(kx, ky, 8 + rand() * 5, 3.5 + rand() * 2, 0, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Softened plank seam
      ctx.globalAlpha = 0.54;
      ctx.strokeStyle = '#34241B';
      ctx.lineWidth = 1.7;
      ctx.beginPath();
      ctx.moveTo(0, y0);
      ctx.lineTo(size, y0);
      ctx.stroke();

      // Delicate iron nail dots near edges
      const nailX = [16 + (i % 2) * 38, size - 22 - (i % 2) * 32];
      ctx.fillStyle = '#34241B';
      ctx.globalAlpha = 0.52;
      for (const nx of nailX) {
        ctx.beginPath();
        ctx.arc(nx, y0 + 10, 1.8, 0, Math.PI * 2);
        ctx.arc(nx, y0 + pH - 10, 1.8, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    return finalizeTexture(canvas);
  });
}

/** Soft wet-on-wet Beatrix Potter watercolor leaf wash for rounded berry bushes & garden shrubs. */
export function getBerryLeafWashTexture(): THREE.Texture {
  return getOrCreate('berry_leaf_wash', '#9EB47C', () => {
    const size = 256;
    const { canvas, ctx } = makeCanvas(size, size);
    const rand = mulberry32(7331);

    // Bright neutral sage wash so per-tier material colors drive light-to-shadow depth cleanly
    ctx.fillStyle = '#C4D2AC';
    ctx.fillRect(0, 0, size, size);

    // Broad soft wet-on-wet pigment blooms
    paintWatercolorWash(
      ctx,
      size,
      size,
      54,
      ['#DDE6C8', '#A5BA86', '#CBD9B4', '#8AA36C', '#EAF0DA', '#76915A'],
      rand,
      26,
      68,
      0.16,
      0.30,
      0.015,
      '#4E633C'
    );

    // Soft overlapping hand-painted bramble leaf dabs with whisper-light veins
    const leafTones = ['#EAF0DC', '#C8D8AE', '#9AB37A', '#B5C898', '#7F9A62', '#D8E3C2'];
    for (let i = 0; i < 110; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const rx = 10 + rand() * 14;
      const ry = 6 + rand() * 7;
      const ang = rand() * Math.PI * 2;
      const tone = leafTones[Math.floor(rand() * leafTones.length)];
      drawWrapped(size, size, x, y, 28, (cx, cy) => {
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(ang);
        ctx.fillStyle = tone;
        ctx.globalAlpha = 0.28 + rand() * 0.16;
        ctx.beginPath();
        ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
        ctx.fill();

        // Delicate sunlit center vein or subtle sepia leaf edge
        if (i % 3 === 0) {
          ctx.strokeStyle = '#F2F4E6';
          ctx.globalAlpha = 0.22;
          ctx.lineWidth = 0.9;
          ctx.beginPath();
          ctx.moveTo(-rx * 0.72, 0);
          ctx.quadraticCurveTo(0, (rand() - 0.5) * 2.2, rx * 0.72, 0);
          ctx.stroke();
        } else if (i % 5 === 0) {
          ctx.strokeStyle = '#435434';
          ctx.globalAlpha = 0.14;
          ctx.lineWidth = 0.8;
          ctx.beginPath();
          ctx.arc(0, 0, ry * 1.15, 0.25, Math.PI * 0.95);
          ctx.stroke();
        }
        ctx.restore();
      });
    }

    return finalizeTexture(canvas);
  });
}

/** Airy terracotta firestone/brick masonry aligned to #C78259 with cream-parchment mortar. */
export function getBrickTexture(): THREE.Texture {
  return getOrCreate('brick', '#C78259', () => {
    const size = 256;
    const { canvas, ctx } = makeCanvas(size, size);
    const rand = mulberry32(6067);

    // Light warm parchment mortar base
    ctx.fillStyle = '#DFD5C5';
    ctx.fillRect(0, 0, size, size);

    const rows = 8;
    const cols = 4;
    const rowH = size / rows;
    const colW = size / cols;
    const brickPalette = [
      '#C78259',
      '#CE8D66',
      '#BA7651',
      '#D69A75',
      '#C27E57',
      '#CDB8A3',
      '#CC8860',
    ];

    for (let r = 0; r < rows; r++) {
      const offset = r % 2 === 0 ? 0 : colW * 0.5;
      for (let c = -1; c <= cols; c++) {
        const bx = offset + c * colW + 3;
        const by = r * rowH + 3;
        const bw = colW - 6;
        const bh = rowH - 6;
        const rad = 5;

        ctx.save();
        ctx.fillStyle = brickPalette[Math.floor(rand() * brickPalette.length)];
        ctx.beginPath();
        ctx.roundRect(bx, by, bw, bh, rad);
        ctx.fill();

        const g = ctx.createLinearGradient(bx, by, bx, by + bh);
        g.addColorStop(0, 'rgba(248, 242, 231, 0.34)');
        g.addColorStop(0.58, 'rgba(248, 242, 231, 0.0)');
        g.addColorStop(1, 'rgba(52, 36, 27, 0.16)');
        ctx.fillStyle = g;
        ctx.fill();

        // Delicate walnut-sepia ink border
        ctx.strokeStyle = '#34241B';
        ctx.globalAlpha = 0.48;
        ctx.lineWidth = 1.35;
        ctx.stroke();

        // Fine fire speckle
        ctx.fillStyle = '#6B4836';
        ctx.globalAlpha = 0.12;
        for (let k = 0; k < 4; k++) {
          ctx.beginPath();
          ctx.arc(bx + rand() * bw, by + rand() * bh, 0.85 + rand() * 1.0, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }
    }

    return finalizeTexture(canvas);
  });
}

/** Sunlit honey straw thatch bundles aligned to #D7B26A with soft walnut-graphite hatching. */
export function getThatchTexture(): THREE.Texture {
  return getOrCreate('thatch', '#D7B26A', () => {
    const size = 256;
    const { canvas, ctx } = makeCanvas(size, size);
    const rand = mulberry32(7079);

    ctx.fillStyle = '#D2AA5E';
    ctx.fillRect(0, 0, size, size);

    const rows = 5;
    const rowH = size / rows;
    const strawPalette = ['#D2AA5E', '#C4984C', '#DCBA70', '#B78C44', '#E2C886'];

    for (let r = rows - 1; r >= 0; r--) {
      const yTop = r * rowH;
      const yBot = yTop + rowH + 10;

      // Soft warm bundle shadow underneath
      ctx.save();
      ctx.fillStyle = 'rgba(58, 36, 22, 0.22)';
      ctx.fillRect(0, yBot - 6, size, 11);
      ctx.restore();

      // Overlapping scalloped straw tufts
      const tufts = 10;
      const tW = size / tufts;
      for (let t = 0; t < tufts; t++) {
        const cx = (t + 0.5) * tW;
        const jitter = (rand() - 0.5) * 6;
        drawWrapped(size, size, cx, yTop, tW, (ox) => {
          ctx.save();
          ctx.fillStyle = strawPalette[Math.floor(rand() * strawPalette.length)];
          ctx.beginPath();
          ctx.moveTo(ox - tW * 0.62, yTop - 4);
          ctx.lineTo(ox + tW * 0.62, yTop - 4);
          ctx.lineTo(ox + tW * 0.54, yBot + jitter);
          ctx.quadraticCurveTo(ox, yBot + 7 + jitter, ox - tW * 0.54, yBot + jitter);
          ctx.closePath();
          ctx.fill();

          // Soft painterly straw strokes (avoiding dense stipple aliasing)
          ctx.strokeStyle = '#8B6A44';
          ctx.globalAlpha = 0.14;
          ctx.lineWidth = 1.4;
          for (let h = -2; h <= 2; h++) {
            const hx = ox + h * (tW * 0.19);
            ctx.beginPath();
            ctx.moveTo(hx + (rand() - 0.5) * 2, yTop);
            ctx.lineTo(hx + (rand() - 0.5) * 3, yBot + jitter - 1);
            ctx.stroke();
          }

          // Scallop bottom walnut ink edge
          ctx.strokeStyle = '#4A311E';
          ctx.globalAlpha = 0.34;
          ctx.lineWidth = 1.45;
          ctx.beginPath();
          ctx.moveTo(ox - tW * 0.54, yBot + jitter);
          ctx.quadraticCurveTo(ox, yBot + 7 + jitter, ox + tW * 0.54, yBot + jitter);
          ctx.stroke();
          ctx.restore();
        });
      }
    }

    return finalizeTexture(canvas);
  });
}

/** Cozy weathered woodland bark with delicate walnut fissures & pale sage lichen dabs. */
export function getBarkTexture(): THREE.Texture {
  return getOrCreate('bark', '#7B5C45', () => {
    const size = 256;
    const { canvas, ctx } = makeCanvas(size, size);
    const rand = mulberry32(8089);

    ctx.fillStyle = '#7B5C45';
    ctx.fillRect(0, 0, size, size);

    paintWatercolorWash(
      ctx,
      size,
      size,
      50,
      ['#694C38', '#8B6B53', '#5E4433', '#96775E'],
      rand,
      14,
      44,
      0.16,
      0.32,
      0
    );

    // Flowing vertical bark ridges & softer walnut fissures
    const ridges = 22;
    for (let i = 0; i < ridges; i++) {
      const bx = (i / ridges) * size + (rand() - 0.5) * 5;
      const amp = 4 + rand() * 5;
      const phase = rand() * Math.PI * 2;
      const freq = 1 + Math.floor(rand() * 2);
      drawWrapped(size, size, bx, size * 0.5, amp + 6, (cx) => {
        ctx.save();
        ctx.strokeStyle = '#34241B';
        ctx.globalAlpha = 0.46;
        ctx.lineWidth = 1.7 + rand() * 1.5;
        ctx.beginPath();
        for (let y = 0; y <= size; y += 8) {
          const x = cx + Math.sin((y / size) * Math.PI * 2 * freq + phase) * amp;
          if (y === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();

        // Warm sunlit ridge highlight beside groove
        ctx.strokeStyle = '#B89B81';
        ctx.globalAlpha = 0.36;
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        for (let y = 0; y <= size; y += 8) {
          const x = cx + 3 + Math.sin((y / size) * Math.PI * 2 * freq + phase) * amp;
          if (y === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
        ctx.restore();
      });
    }

    // Subtle sage lichen & moss dabs
    for (let i = 0; i < 20; i++) {
      const x = rand() * size;
      const y = rand() * size;
      drawWrapped(size, size, x, y, 10, (cx, cy) => {
        ctx.save();
        ctx.fillStyle = rand() > 0.35 ? '#8BA663' : '#C7CEB2';
        ctx.globalAlpha = 0.36;
        ctx.beginPath();
        ctx.ellipse(cx, cy, 4 + rand() * 6, 3 + rand() * 5, rand() * Math.PI, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      });
    }

    return finalizeTexture(canvas);
  });
}

/**
 * Seamless 512×512 cold-press cotton watercolor paper & linen canvas texture packed per channel:
 *   R — Tactile cold-press cotton dimples + subtle cross-hatched woven linen threads
 *       (centered ~0.84, dipping cleanly down to ~0.64, warm highlights up to 1.0)
 *   G — Visible fine organic cotton fibers & faint sepia foxing specks
 *   B — Soft domain-warped watercolor tea-stain / cloudy pigment wash variation (0.0–1.0)
 *   A — Smooth low-frequency wet-edge blotch mask for ragged watercolor boundaries (0.0–1.0)
 */
export function getParchmentGrainTexture(): THREE.Texture {
  return getOrCreate('parchmentGrain', '#F5EBD6', () => {
    const size = 512;
    const { ctx } = makeCanvas(size, size);
    const rand = mulberry32(9091);

    // Bright rag-paper base (source for G channel: cotton fibers & sepia foxing)
    ctx.fillStyle = 'rgb(246, 246, 246)';
    ctx.fillRect(0, 0, size, size);

    // Whisper-light organic cotton fibers so creamy canvas stays clean and silky
    for (let i = 0; i < 160; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const len = i < 32 ? 12 + rand() * 18 : 5 + rand() * 14;
      const ang = rand() * Math.PI * 2;
      const dx = Math.cos(ang) * len;
      const dy = Math.sin(ang) * len;
      const midJitterX = (rand() - 0.5) * 2.2;
      const midJitterY = (rand() - 0.5) * 2.2;
      const isHighlight = rand() > 0.45;
      const cVal = isHighlight ? 255 : Math.round(212 + rand() * 24);
      const alpha = isHighlight ? 0.18 + rand() * 0.10 : 0.08 + rand() * 0.07;
      const lw = 0.55 + rand() * 0.5;

      drawWrapped(size, size, x, y, len + 3, (ox, oy) => {
        ctx.save();
        ctx.strokeStyle = `rgba(${cVal}, ${cVal}, ${cVal}, ${alpha})`;
        ctx.lineWidth = lw;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(ox, oy);
        ctx.quadraticCurveTo(
          ox + dx * 0.5 + midJitterX,
          oy + dy * 0.5 + midJitterY,
          ox + dx,
          oy + dy
        );
        ctx.stroke();
        ctx.restore();
      });
    }

    // Skip dusty foxing specks so the creamy canvas reads spotless and crisp

    const img = ctx.getImageData(0, 0, size, size);
    const data = img.data;
    const invSize = 1 / size;

    // Pack R (dimple tooth + woven linen), G (fibers/foxing), B (tea-stain clouds), A (blotch mask)
    for (let y = 0; y < size; y++) {
      const v = y * invSize;
      for (let x = 0; x < size; x++) {
        const u = x * invSize;
        const idx = (y * size + x) * 4;

        // R: Smooth low-contrast canvas paper base (minimal dimple noise)
        const dimpleBroad = periodicFbm(u, v, 12, 2, 131);
        const dimpleMid = periodicFbm(u, v, 24, 1, 277);
        const dimpleRaw = dimpleBroad * 0.65 + dimpleMid * 0.35;
        // Stretch gently around 0 so paper stays soft and even
        const dimpleCentered = Math.max(-1, Math.min(1, (dimpleRaw - 0.5) * 2.0));

        // Pure organic broad cotton paper (no periodic sine-wave weave banding)
        const combined = dimpleCentered * 0.24;
        const toothHeight =
          combined < 0
            ? 0.84 + combined * 0.21
            : 0.84 + combined * 0.18;
        const toothClamped = Math.max(0.64, Math.min(1.0, toothHeight));
        const toothByte = Math.round(toothClamped * 255);
        const toothNorm = (toothClamped - 0.64) / 0.36;

        // G: Preserve painted cotton fibers & sepia foxing coupled softly with linen weave
        const fiberBase = data[idx + 1] / 255;
        const gVal = Math.max(0.42, Math.min(1.0, fiberBase * 0.92 + toothNorm * 0.08));
        const gByte = Math.round(gVal * 255);

        // B: Soft domain-warped watercolor tea-stain / cloudy pigment wash variation
        const warpX1 = (periodicValueNoise(u, v, 2, 911) - 0.5) * 0.22;
        const warpY1 = (periodicValueNoise(u, v, 2, 1123) - 0.5) * 0.22;
        const warpX2 = (periodicValueNoise(u + warpX1, v + warpY1, 4, 1297) - 0.5) * 0.11;
        const warpY2 = (periodicValueNoise(u + warpX1, v + warpY1, 4, 1361) - 0.5) * 0.11;
        const teaCloud = periodicFbm(u + warpX1 + warpX2, v + warpY1 + warpY2, 5, 3, 1451);
        const broadBloom = periodicFbm(u - warpY1 * 0.6, v + warpX1 * 0.6, 3, 2, 1597);
        const washRaw = teaCloud * 0.62 + broadBloom * 0.38;
        const backrun = Math.max(0, Math.min(1, (washRaw - 0.22) / 0.56));
        const bByte = Math.round(backrun * 255);

        // A: Smooth low-frequency blotch mask for ragged organic wet-edge boundaries
        const blotchWarpX = periodicValueNoise(u, v, 3, 1789) * 0.16;
        const blotchWarpY = periodicValueNoise(u, v, 3, 2081) * 0.16;
        const blotchRaw = periodicFbm(u + blotchWarpX, v + blotchWarpY, 4, 3, 2371);
        const blotch = Math.max(0, Math.min(1, (blotchRaw - 0.14) / 0.72));
        const aByte = Math.round(blotch * 255);

        data[idx] = toothByte;
        data[idx + 1] = gByte;
        data[idx + 2] = bByte;
        data[idx + 3] = aByte;
      }
    }

    return finalizeBytes(new Uint8Array(data.buffer), size);
  });
}

/**
 * Shared seamless 256x256 RGBA watercolor brush & ink-hatch map for 3D units.
 *   R = broad wet-on-wet pigment blotch (survives tabletop camera distance)
 *   G = directional dry-brush / fur-feather stroke grain with paper-white skips
 *   B = organic hand-drawn diagonal dip-pen hatch lines
 *   A = opposing cross-hatch lines for deep shadows
 */
export function getUnitWashTexture(): THREE.Texture {
  return getOrCreate('unitWashMap', '#FFFFFF', () => {
    const size = 256;
    const d = new Uint8Array(size * size * 4);

    const hash2 = (x: number, y: number): number => {
      const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
      return n - Math.floor(n);
    };

    const periodicNoise = (u: number, v: number, period: number, seed: number): number => {
      const px = u * period;
      const py = v * period;
      const x0 = Math.floor(px) % period;
      const y0 = Math.floor(py) % period;
      const x1 = (x0 + 1) % period;
      const y1 = (y0 + 1) % period;
      const fx = px - Math.floor(px);
      const fy = py - Math.floor(py);
      const sx = fx * fx * (3 - 2 * fx);
      const sy = fy * fy * (3 - 2 * fy);
      const a = hash2(x0 + seed, y0 + seed * 1.7);
      const b = hash2(x1 + seed, y0 + seed * 1.7);
      const c = hash2(x0 + seed, y1 + seed * 1.7);
      const e = hash2(x1 + seed, y1 + seed * 1.7);
      return (a * (1 - sx) + b * sx) * (1 - sy) + (c * (1 - sx) + e * sx) * sy;
    };

    for (let y = 0; y < size; y++) {
      const v = y / size;
      for (let x = 0; x < size; x++) {
        const u = x / size;
        // R: broad cloudy wet-on-wet pigment blotch + subtle capillary ring
        const b1 = periodicNoise(u, v, 3, 1.3);
        const b2 = periodicNoise(u, v, 6, 7.1);
        const b3 = periodicNoise(u, v, 12, 13.7);
        const blotch = b1 * 0.56 + b2 * 0.30 + b3 * 0.14;
        const ring = Math.exp(-Math.pow((blotch - 0.52) / 0.11, 2)) * 0.22;
        const rVal = Math.max(0, Math.min(1, blotch * 0.92 + ring));

        // G: directional dry-brush / fur-feather stroke grain (stretched vertically)
        const f1 = periodicNoise(u, v * 0.5, 16, 23.4);
        const f2 = periodicNoise(u + (b1 - 0.5) * 0.08, v, 8, 37.9);
        const f3 = periodicNoise(u * 2, v, 24, 51.2);
        const brush = Math.max(0, Math.min(1, f1 * 0.48 + f2 * 0.32 + f3 * 0.20));

        // B: fine delicate sketchy graphite strokes (sparse, wispy, organic pen-lifts — NO thick stripes!)
        const wob = (b2 - 0.5) * 0.55 + (b3 - 0.5) * 0.28;
        const p0 = (u * 0.9 + v * 1.1) * 26.0 + wob;
        const d0 = Math.abs((p0 - Math.floor(p0)) - 0.5);
        const clump0 = Math.max(0, Math.min(1, (periodicNoise(u, v, 4, 71.1) - 0.44) * 3.4));
        const h0 = (1.0 - Math.max(0, Math.min(1, (d0 - 0.045) / 0.055))) * clump0;

        // A: short pen ticks laid down the body like fur, staggered so no two rows line up
        const col = u * 34 + (b2 - 0.5) * 0.9;
        const lane = Math.floor(col);
        const row = v * 11 + hash2(((lane % 34) + 34) % 34, 5.3);
        const tick = ((Math.floor(row) % 11) + 11) % 11;
        const along = row - Math.floor(row);
        const roll = hash2((((lane % 34) + 34) % 34) + 3.1, tick + 9.7);
        const lean = (roll - 0.5) * 0.5 * along;
        const across = Math.abs(col - lane - 0.5 - lean);
        const nib = 0.23 * Math.sin(Math.PI * Math.min(1, along / 0.72)) * (along < 0.72 ? 1 : 0);
        const h1 = roll > 0.34 ? Math.max(0, Math.min(1, (nib - across) / 0.09)) * (0.55 + 0.45 * roll) : 0;

        const idx = (y * size + x) * 4;
        d[idx] = Math.round(rVal * 255);
        d[idx + 1] = Math.round(brush * 255);
        d[idx + 2] = Math.round(Math.max(0, Math.min(1, h0)) * 255);
        d[idx + 3] = Math.round(Math.max(0, Math.min(1, h1)) * 255);
      }
    }

    return finalizeBytes(d, size);
  });
}

/** Irregular feathered watercolor paint-puddle contact shadow with subtle capillary drying rim. */
export function getSoftShadowTexture(): THREE.Texture {
  return getOrCreate('softShadow', '#34241B', () => {
    const size = 128;
    const { canvas, ctx } = makeCanvas(size, size);
    const img = ctx.createImageData(size, size);
    const data = img.data;
    const half = size * 0.5;

    for (let y = 0; y < size; y++) {
      const ny = (y + 0.5 - half) / half;
      for (let x = 0; x < size; x++) {
        const nx = (x + 0.5 - half) / half;
        const r = Math.hypot(nx, ny);
        const ang = Math.atan2(ny, nx);
        // Organic irregular scalloped puddle edge (no sterile digital oval!)
        const wobble =
          Math.sin(ang * 3.0 + 0.8) * 0.08 +
          Math.cos(ang * 5.0 - 1.4) * 0.05 +
          Math.sin(ang * 7.0 + 2.2) * 0.025;
        const d = r + wobble;
        const core = Math.max(0, Math.min(1, 1.0 - Math.max(0, (d - 0.10) / 0.72)));
        const soft = core * core * (3 - 2 * core);
        // Subtle darker capillary drying edge right around the outer wash lip
        const rim = Math.exp(-Math.pow((d - 0.64) / 0.11, 2)) * 0.13;
        const alpha = Math.max(0, Math.min(1, soft * 0.38 + rim));
        const idx = (y * size + x) * 4;
        // Soft airy sepia-ash shadow wash matching the cream paper map
        data[idx] = Math.round(92 - rim * 60);
        data[idx + 1] = Math.round(78 - rim * 52);
        data[idx + 2] = Math.round(68 - rim * 44);
        data[idx + 3] = Math.round(alpha * 255);
      }
    }

    ctx.putImageData(img, 0, 0);
    return finalizeTexture(canvas, THREE.ClampToEdgeWrapping, THREE.ClampToEdgeWrapping);
  });
}

/** Warm cream-to-amber-to-transparent radial bloom for additive glow halo sprites. */
export function getGlowHaloTexture(): THREE.Texture {
  return getOrCreate('glowHalo', '#FFB85C', () => {
    const size = 128;
    const { canvas, ctx } = makeCanvas(size, size);
    const half = size * 0.5;
    const grad = ctx.createRadialGradient(half, half, 0, half, half, half);
    grad.addColorStop(0.0, 'rgba(255, 244, 212, 0.95)');
    grad.addColorStop(0.24, 'rgba(255, 204, 118, 0.62)');
    grad.addColorStop(0.54, 'rgba(255, 160, 68, 0.24)');
    grad.addColorStop(0.82, 'rgba(255, 132, 48, 0.06)');
    grad.addColorStop(1.0, 'rgba(255, 120, 40, 0.0)');
    ctx.clearRect(0, 0, size, size);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
    return finalizeTexture(canvas, THREE.ClampToEdgeWrapping, THREE.ClampToEdgeWrapping);
  });
}

/** Dispose all cached procedural textures and clear the cache. */
export function disposeAllTextures(): void {
  for (const tex of textureCache.values()) {
    tex.dispose();
  }
  for (const tex of normalCache.values()) {
    tex.dispose();
  }
  for (const tex of roughnessCache.values()) {
    tex.dispose();
  }
  textureCache.clear();
  normalCache.clear();
  roughnessCache.clear();
}
