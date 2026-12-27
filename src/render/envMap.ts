import * as THREE from 'three';

/**
 * Procedural HDRI Environment Map generator for Hearthlight.
 *
 * Encodes true HDR radiance (range 0..8.0) into universally filterable RGBM
 * RGBA8 equirectangular textures (zero float-texture extension failures across
 * mobile WebGL2, iOS Safari, and software rasterizers) so both custom PBR
 * shaders and reflections can blend smoothly between Day & Night in real time.
 */

const ENV_WIDTH = 256;
const ENV_HEIGHT = 128;
export const ENV_RGBM_RANGE = 8.0;

export interface HearthlightEnvMaps {
  dayTex: THREE.DataTexture;
  nightTex: THREE.DataTexture;
  sunDirDay: THREE.Vector3;
  moonDirNight: THREE.Vector3;
  dispose: () => void;
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

function mix(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function hash2(x: number, y: number): number {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

function valueNoise(x: number, y: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const a = hash2(ix, iy);
  const b = hash2(ix + 1, iy);
  const c = hash2(ix, iy + 1);
  const d = hash2(ix + 1, iy + 1);
  return mix(mix(a, b, ux), mix(c, d, ux), uy);
}

function fbm(x: number, y: number): number {
  let v = 0;
  let a = 0.5;
  let px = x;
  let py = y;
  for (let i = 0; i < 4; i++) {
    v += a * valueNoise(px, py);
    px = px * 2.02 + 13.7;
    py = py * 2.02 + 7.3;
    a *= 0.5;
  }
  return v;
}

function writeRgbm(
  data: Uint8Array,
  idx: number,
  r: number,
  g: number,
  b: number
): void {
  const cr = Math.max(0, Math.min(ENV_RGBM_RANGE, r)) / ENV_RGBM_RANGE;
  const cg = Math.max(0, Math.min(ENV_RGBM_RANGE, g)) / ENV_RGBM_RANGE;
  const cb = Math.max(0, Math.min(ENV_RGBM_RANGE, b)) / ENV_RGBM_RANGE;
  let m = Math.max(cr, Math.max(cg, cb));
  m = Math.ceil(Math.max(1 / 255, Math.min(1, m)) * 255) / 255;
  data[idx] = Math.min(255, Math.round((cr / m) * 255));
  data[idx + 1] = Math.min(255, Math.round((cg / m) * 255));
  data[idx + 2] = Math.min(255, Math.round((cb / m) * 255));
  data[idx + 3] = Math.min(255, Math.round(m * 255));
}

function buildEnvTexture(
  isNight: boolean,
  lightDir: THREE.Vector3
): THREE.DataTexture {
  const data = new Uint8Array(ENV_WIDTH * ENV_HEIGHT * 4);
  const lx = lightDir.x;
  const ly = lightDir.y;
  const lz = lightDir.z;

  for (let py = 0; py < ENV_HEIGHT; py++) {
    const v = (py + 0.5) / ENV_HEIGHT;
    // Equirectangular latitude: v=1 zenith (+Y), v=0 nadir (-Y)
    const theta = (1 - v) * Math.PI;
    const sinT = Math.sin(theta);
    const dy = Math.cos(theta);

    for (let px = 0; px < ENV_WIDTH; px++) {
      const u = (px + 0.5) / ENV_WIDTH;
      const phi = (u - 0.5) * Math.PI * 2;
      const dx = sinT * Math.cos(phi);
      const dz = sinT * Math.sin(phi);

      const dotL = Math.max(0, dx * lx + dy * ly + dz * lz);
      const up = clamp01(dy);
      const down = clamp01(-dy);
      const horizon = Math.exp(-Math.abs(dy) * 5.2);

      let r = 0;
      let g = 0;
      let b = 0;

      if (!isNight) {
        // Soft sunlit storybook sky HDRI (warm cream-to-dusty-cerulean, watercolor calibrated)
        r = mix(1.06, 0.48, Math.pow(up, 0.58));
        g = mix(0.95, 0.66, Math.pow(up, 0.62));
        b = mix(0.80, 0.96, Math.pow(up, 0.55));

        // Warm parchment horizon scatter band
        r += horizon * 0.34;
        g += horizon * 0.26;
        b += horizon * 0.16;

        // Soft sunlit cumulus clouds drifting across upper hemisphere
        if (dy > 0.02) {
          const cu = dx / (dy + 0.25);
          const cv = dz / (dy + 0.25);
          const cloud = smoothstep(0.46, 0.78, fbm(cu * 1.15 + 3.2, cv * 1.15 - 1.4));
          const cloudMask = cloud * smoothstep(0.02, 0.22, dy) * (1 - smoothstep(0.75, 1.0, dy) * 0.35);
          const cloudSun = 0.85 + 0.75 * Math.pow(dotL, 3.0);
          r = mix(r, 1.38 * cloudSun, cloudMask * 0.68);
          g = mix(g, 1.28 * cloudSun, cloudMask * 0.68);
          b = mix(b, 1.12 * cloudSun, cloudMask * 0.62);
        }

        // Broad warm solar Mie halo + restrained HDR sun disk
        const mieHalo = Math.pow(dotL, 10.0) * 0.85 + Math.pow(dotL, 48.0) * 1.5;
        const sunDisk = Math.pow(dotL, 420.0) * 4.2;
        r += mieHalo * 1.18 + sunDisk * 1.12;
        g += mieHalo * 0.96 + sunDisk * 0.98;
        b += mieHalo * 0.64 + sunDisk * 0.76;

        // Soft warm parchment & mossy ground hemisphere bounce
        if (dy < 0.05) {
          const gBlend = smoothstep(0.05, -0.24, dy);
          const gr = mix(0.42, 0.24, down);
          const gg = mix(0.40, 0.24, down);
          const gb = mix(0.30, 0.17, down);
          r = mix(r, gr, gBlend);
          g = mix(g, gg, gBlend);
          b = mix(b, gb, gBlend);
        }
      } else {
        // Velvety dusty slate-indigo & plum sumi twilight HDRI (less electric cobalt)
        r = mix(0.14, 0.048, Math.pow(up, 0.6));
        g = mix(0.14, 0.052, Math.pow(up, 0.6));
        b = mix(0.24, 0.105, Math.pow(up, 0.55));

        // Muted lavender-plum atmospheric horizon glow
        r += horizon * 0.09;
        g += horizon * 0.07;
        b += horizon * 0.12;

        // Subtle high-altitude wispy twilight clouds lit by moonlight
        if (dy > 0.04) {
          const cu = dx / (dy + 0.3);
          const cv = dz / (dy + 0.3);
          const cloud = smoothstep(0.52, 0.82, fbm(cu * 1.25 - 2.1, cv * 1.25 + 4.3));
          const cMask = cloud * smoothstep(0.04, 0.25, dy);
          const lit = 0.5 + 1.2 * Math.pow(dotL, 4.0);
          r += cMask * 0.055 * lit;
          g += cMask * 0.060 * lit;
          b += cMask * 0.095 * lit;
        }

        // Soft silver-lavender moon halo + restrained HDR moon disk
        const moonHalo = Math.pow(dotL, 14.0) * 0.32 + Math.pow(dotL, 72.0) * 0.72;
        const moonDisk = Math.pow(dotL, 520.0) * 2.6;
        r += moonHalo * 0.76 + moonDisk * 0.94;
        g += moonHalo * 0.78 + moonDisk * 0.96;
        b += moonHalo * 0.96 + moonDisk * 1.08;

        // Faint warm amber hearth bounce from lower hemisphere
        if (dy < 0.05) {
          const gBlend = smoothstep(0.05, -0.25, dy);
          const warmBounce = Math.exp(-Math.abs(dy + 0.35) * 2.4) * 0.5;
          r = mix(r, 0.085 + warmBounce * 0.18, gBlend);
          g = mix(g, 0.065 + warmBounce * 0.085, gBlend);
          b = mix(b, 0.090 + warmBounce * 0.030, gBlend);
        }
      }

      const idx = (py * ENV_WIDTH + px) * 4;
      writeRgbm(data, idx, r, g, b);
    }
  }

  const tex = new THREE.DataTexture(data, ENV_WIDTH, ENV_HEIGHT, THREE.RGBAFormat);
  tex.colorSpace = THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

export function createHearthlightEnvMaps(): HearthlightEnvMaps {
  // Golden-hour afternoon sun slightly left-front-high so buildings cast lush diagonal shadows
  const sunDirDay = new THREE.Vector3(0.48, 0.72, 0.42).normalize();
  // Silver moon tilted slightly opposite for dramatic nocturnal rim & water reflections
  const moonDirNight = new THREE.Vector3(-0.36, 0.78, 0.48).normalize();

  const dayTex = buildEnvTexture(false, sunDirDay);
  const nightTex = buildEnvTexture(true, moonDirNight);

  return {
    dayTex,
    nightTex,
    sunDirDay,
    moonDirNight,
    dispose: () => {
      dayTex.dispose();
      nightTex.dispose();
    },
  };
}
