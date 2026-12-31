import { TREE_VARIANTS, createTree } from './storybookTrees';
import * as THREE from 'three';
import { GRID_SIZE, MAX_LIGHTS, PALETTE, TILE_SIZE, gridToWorld } from '../game/constants';
import type { TileNode } from '../game/types';
import { attachGlbAsset } from './meshes/glbLoader';
import { addInkOutline, type PainterlyUniforms } from './shaders/painterlyShader';
import {
  getCliffRockTexture,
  getGrassTexture,
  getPbrMapsForTexture,
} from './textures';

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
// Painterly triplanar watercolor & dip-pen cliff shader
// ---------------------------------------------------------------------------

const CLIFF_VERTEX_SHADER = /* glsl */ `
attribute vec3 aCliffMeta; // x = heightNorm, y = plateauMask, z = creviceAO

uniform mat4 uShadowMatrix;

varying vec3 vWorldPos;
varying vec3 vWorldNormal;
varying vec3 vViewDir;
varying vec4 vShadowCoord;
varying vec3 vCliffMeta;

void main() {
  mat4 instModel = modelMatrix;
#ifdef USE_INSTANCING
  instModel = modelMatrix * instanceMatrix;
#endif
  vec4 worldPos = instModel * vec4(position, 1.0);
  vWorldPos = worldPos.xyz;
  vec3 invScaleSq = 1.0 / max(
    vec3(0.0001),
    vec3(
      dot(instModel[0].xyz, instModel[0].xyz),
      dot(instModel[1].xyz, instModel[1].xyz),
      dot(instModel[2].xyz, instModel[2].xyz)
    )
  );
  vWorldNormal = normalize(mat3(instModel) * (normal * invScaleSq));
  vViewDir = normalize(cameraPosition - worldPos.xyz);
  vShadowCoord = uShadowMatrix * worldPos;
  vCliffMeta = aCliffMeta;

  gl_Position = projectionMatrix * viewMatrix * worldPos;
}
`;

const CLIFF_FRAGMENT_SHADER = /* glsl */ `
#define MAX_LIGHTS ${MAX_LIGHTS}

uniform vec4 uLights[MAX_LIGHTS];
uniform int uLightCount;
uniform sampler2D uLightMap;
uniform float uHasLightMap;
uniform float uLightMapWorldHalf;
uniform float uNightFactor;
uniform float uNightSweep;
uniform float uTime;
uniform vec3 uLightDir;
uniform sampler2D uParchmentGrain;
uniform vec3 uParchment;
uniform vec3 uTwilight;
uniform vec3 uSeasonGrass;
uniform sampler2D uEnvMapDay;
uniform sampler2D uEnvMapNight;
uniform float uHasEnvMap;
uniform sampler2D uShadowMap;
uniform vec2 uShadowTexelSize;
uniform float uHasShadowMap;

uniform sampler2D uRockMap;
uniform sampler2D uRockNormalMap;
uniform float uHasRockNormalMap;
uniform sampler2D uGrassMap;

varying vec3 vWorldPos;
varying vec3 vWorldNormal;
varying vec3 vViewDir;
varying vec4 vShadowCoord;
varying vec3 vCliffMeta;

const float PI = 3.14159265359;
const float ENV_RGBM_RANGE = 8.0;

vec3 srgbToLinear(vec3 c) {
  c = max(c, vec3(0.0));
  return c * (c * (c * 0.305306011 + 0.682171111) + 0.012522878);
}

vec3 decodeRgbm(vec4 rgba) {
  return rgba.rgb * (rgba.a * ENV_RGBM_RANGE);
}

vec2 dirToEquirectUv(vec3 dir) {
  float phi = atan(dir.z, dir.x);
  float theta = acos(clamp(dir.y, -1.0, 1.0));
  return vec2(phi / (2.0 * PI) + 0.5, 1.0 - theta / PI);
}

vec3 sampleEnvSingle(vec3 dir, float nightFactor) {
  vec2 uv = dirToEquirectUv(normalize(dir));
  if (nightFactor <= 0.004) return decodeRgbm(texture2D(uEnvMapDay, uv));
  if (nightFactor >= 0.996) return decodeRgbm(texture2D(uEnvMapNight, uv));
  return mix(
    decodeRgbm(texture2D(uEnvMapDay, uv)),
    decodeRgbm(texture2D(uEnvMapNight, uv)),
    nightFactor
  );
}

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float valueNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = hash21(i);
  float b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0));
  float d = hash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}

float fbm2(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);
  for (int i = 0; i < 3; i++) {
    v += a * valueNoise(p);
    p = rot * p * 2.03 + vec2(13.7, 7.3);
    a *= 0.5;
  }
  return v;
}

float penStroke(float phase, float halfWidth, float liftMask) {
  float fw = max(fwidth(phase), 0.010);
  float nyquistFade = 1.0 - smoothstep(0.18, 0.40, fw);
  if (nyquistFade <= 0.001 || halfWidth <= 0.004) return 0.0;
  float d = abs(fract(phase + 0.5) - 0.5);
  float aa = max(fw * 0.95, 0.028);
  return (1.0 - smoothstep(halfWidth - aa, halfWidth + aa, d)) * nyquistFade * liftMask;
}

float sampleShadowPCF(vec3 N, vec3 L) {
  if (uHasShadowMap < 0.5) return 1.0;
  vec3 sc = vShadowCoord.xyz / max(0.0001, vShadowCoord.w);
  if (sc.x < 0.01 || sc.x > 0.99 || sc.y < 0.01 || sc.y > 0.99 || sc.z < 0.0 || sc.z > 1.0) {
    return 1.0;
  }
  float ndotl = max(dot(N, L), 0.0);
  float bias = max(0.0024 * (1.0 - ndotl), 0.0010);
  const float ang = 0.52;
  mat2 rot = mat2(cos(ang), -sin(ang), sin(ang), cos(ang));
  vec2 stepSz = uShadowTexelSize * 1.95;
  float shadow = (sc.z - bias > texture2D(uShadowMap, sc.xy).r) ? 0.0 : 1.0;
  shadow += (sc.z - bias > texture2D(uShadowMap, sc.xy + rot * vec2(-0.85, -0.55) * stepSz).r) ? 0.0 : 1.0;
  shadow += (sc.z - bias > texture2D(uShadowMap, sc.xy + rot * vec2( 0.85, -0.55) * stepSz).r) ? 0.0 : 1.0;
  shadow += (sc.z - bias > texture2D(uShadowMap, sc.xy + rot * vec2(-0.55,  0.85) * stepSz).r) ? 0.0 : 1.0;
  shadow += (sc.z - bias > texture2D(uShadowMap, sc.xy + rot * vec2( 0.55,  0.85) * stepSz).r) ? 0.0 : 1.0;
  return shadow * 0.2;
}

void main() {
  vec3 N = normalize(vWorldNormal);
  if (!gl_FrontFacing) N = -N;
  vec3 V = normalize(vViewDir);
  vec3 L = normalize(uLightDir);

  float heightNorm = clamp(vCliffMeta.x, 0.0, 1.0);
  float plateauMask = clamp(vCliffMeta.y, 0.0, 1.0);
  float creviceAO = clamp(vCliffMeta.z, 0.35, 1.0);

  // Cold-press cotton watercolor paper tooth locked to world coordinates
  vec2 worldPaperUv = vWorldPos.xz * 0.24 + vWorldPos.yy * 0.16;
  vec4 paperSample = texture2D(uParchmentGrain, worldPaperUv);
  float paperTooth = paperSample.r;
  float paperFiber = paperSample.g;
  float backrunCloud = paperSample.b;
  float blotchMask = paperSample.a;
  float washCloud = clamp(backrunCloud * 0.66 + blotchMask * 0.34, 0.0, 1.0);
  float toothValley = 1.0 - smoothstep(0.66, 0.98, paperTooth);
  float granulation = toothValley * (0.42 + 0.58 * backrunCloud);

  // Palette anchors
  vec3 paperBright  = vec3(0.9843, 0.9529, 0.8863);
  vec3 teaStainWash = vec3(0.9333, 0.8745, 0.7686);
  vec3 lavenderWash = vec3(0.8667, 0.8353, 0.8706);
  vec3 grisailleWash = vec3(0.7529, 0.7490, 0.7882);
  vec3 inkWalnut    = vec3(0.2039, 0.1412, 0.1059);
  vec3 inkGraphite  = vec3(0.4196, 0.3647, 0.3451);
  vec3 inkCoolCross = vec3(0.2353, 0.2549, 0.3294);
  vec3 inkDeep      = vec3(0.1804, 0.1255, 0.0941);
  vec3 amberGlow    = vec3(1.0000, 0.7216, 0.3608);
  vec3 creamGouache = vec3(1.0000, 0.9098, 0.6902);
  vec3 russetEdge   = vec3(0.7333, 0.4157, 0.2588);

  // Triplanar world-space watercolor rock sampling (zero UV stretching on vertical walls)
  vec3 blendW = pow(abs(N), vec3(3.0));
  blendW /= max(dot(blendW, vec3(1.0)), 0.0001);
  vec2 uvX = vWorldPos.zy * vec2(0.56, 0.92) + vec2(0.17, 0.0);
  vec2 uvZ = vWorldPos.xy * vec2(0.56, 0.92);
  vec2 uvY = vWorldPos.xz * 0.48;
  vec3 rockTex =
    texture2D(uRockMap, uvX).rgb * blendW.x +
    texture2D(uRockMap, uvZ).rgb * blendW.z +
    texture2D(uRockMap, uvY).rgb * blendW.y;

  // Painterly sedimentary strata washes wrapping around the cliff horizontally
  float strataWarp = fbm2(vWorldPos.xz * 0.85 + vec2(1.4, -2.1)) * 0.42
                   + (backrunCloud - 0.5) * 0.16;
  float strataCoord = (vWorldPos.y + strataWarp) * 4.4;
  float strataBand = sin(strataCoord * PI) * 0.5 + 0.5;
  float strataSharp = sin(strataCoord * PI * 2.0 + 0.6) * 0.5 + 0.5;
  vec3 warmLimestone = vec3(0.86, 0.80, 0.69); // sunlit buff ochre shelf
  vec3 coolSlateRock = vec3(0.66, 0.59, 0.50); // damp taupe undercut
  vec3 strataTint = mix(coolSlateRock, warmLimestone, smoothstep(0.22, 0.80, strataBand));
  vec3 rockCol = mix(rockTex, rockTex * strataTint * 1.24, 0.58);

  // Subtle upward-facing sunlit cream shelf & cool undercut shading inside rock
  float shelfLight = smoothstep(0.32, 0.78, N.y) * (1.0 - plateauMask);
  rockCol = mix(rockCol, mix(rockCol * 1.12, paperBright, 0.20), shelfLight * 0.55);

  // Soft watercolor moss & grass cap texture with irregular scalloped overhang drips
  vec3 grassTex = texture2D(uGrassMap, vWorldPos.xz * 0.52).rgb;
  float mossMottle = fbm2(vWorldPos.xz * 1.65 + vec2(4.2, -1.8));
  vec3 grassBase = mix(grassTex, uSeasonGrass * (0.48 + dot(grassTex, vec3(0.299, 0.587, 0.114)) * 0.82), 0.46);
  vec3 lushMossLip = mix(vec3(0.38, 0.51, 0.27), uSeasonGrass * 0.78, 0.36);
  vec3 sunlitCrown = mix(grassBase * 1.12, vec3(0.82, 0.86, 0.62), 0.22);
  vec3 grassCol = mix(grassBase, sunlitCrown, smoothstep(0.45, 0.92, heightNorm) * smoothstep(0.35, 0.75, mossMottle));

  // Irregular draping moss fingers overhanging the rounded cliff rim
  float dripNoise = (fbm2(vWorldPos.xz * 2.4 + vec2(-2.3, 3.7)) - 0.5) * 0.34
                  + (blotchMask - 0.5) * 0.14;
  float mossMetric = mix(smoothstep(0.44, 0.78, N.y), plateauMask, 0.52) + dripNoise;
  float mossMask = smoothstep(0.44, 0.62, mossMetric) * smoothstep(0.20, 0.52, heightNorm);
  // Darkened velvety moss shadow right along the draping lip
  float mossLipBand = smoothstep(0.34, 0.52, mossMetric) * (1.0 - smoothstep(0.58, 0.80, mossMetric))
                    * smoothstep(0.20, 0.52, heightNorm);
  grassCol = mix(grassCol, lushMossLip, mossLipBand * 0.55);

  // Subtle damp moss & meadow grass creeping up the bottom concave talus skirt
  float skirtNoise = fbm2(vWorldPos.xz * 2.8 + vec2(0.7, 5.1));
  float baseMoss = (1.0 - smoothstep(0.02, 0.26 + skirtNoise * 0.14, heightNorm)) * (1.0 - mossMask);
  rockCol = mix(rockCol, mix(grassBase * 0.88, vec3(0.56, 0.64, 0.42), 0.38), baseMoss * 0.72);

  // Cool indigo-slate drip shadow directly beneath the overhanging moss brow
  float underBrow = smoothstep(0.18, 0.44, mossMetric) * (1.0 - smoothstep(0.44, 0.58, mossMetric))
                  * smoothstep(0.22, 0.56, heightNorm);
  rockCol = mix(rockCol, vec3(0.42, 0.44, 0.48), underBrow * 0.36);

  // Combine rock wall and moss plateau into one cohesive painted surface
  vec3 paintedAlbedo = mix(rockCol, grassCol, mossMask);
  paintedAlbedo *= mix(0.76, 1.04, creviceAO);

  // Gentle vertical gouache wash (warmer sunlit heights, cool dusty umber base)
  float verticalWash = smoothstep(0.06, 0.88, heightNorm);
  paintedAlbedo *= mix(vec3(0.90, 0.86, 0.82), vec3(1.04, 1.02, 0.96), verticalWash);

  // Dynamic Fire/Lantern light pool bloom (exact same wet-on-wet bleed logic as terrain)
  float rawPaint = 0.0;
  float ochreField = 0.0;
  float tealField = 0.0;
  float colorFactor = 1.0;
  float amberBounce = 0.0;
  float wetRipple = 0.0;

  vec2 warpShift = vec2(backrunCloud - 0.5, blotchMask - 0.5) * 1.75;
  float lobeLow  = valueNoise((vWorldPos.xz + warpShift) * vec2(0.50, 0.64) + vec2(1.9, -2.3));
  float lobeBroad = valueNoise((vWorldPos.xz - warpShift * 0.48) * vec2(0.32, 0.26) + vec2(-4.1, 2.7));
  float lobeMid  = valueNoise((vWorldPos.xz - warpShift * 0.72) * 1.55 + vec2(-3.1, 4.2));
  float edgeNoise = (lobeMid - 0.5) * 0.92 + (blotchMask - 0.5) * 0.80 + (backrunCloud - 0.5) * 0.52;
  float puddleLobe = (lobeLow - 0.5) * 1.38 + (lobeBroad - 0.5) * 0.95 + (backrunCloud - 0.5) * 0.58;
  float paintFadeWidth = mix(0.82, 1.12, lobeBroad);
  float tealLobeField = clamp(
    0.52 + (valueNoise((vWorldPos.xz + vec2(1.6, -0.9)) * 0.46 + warpShift * 0.62) - 0.5) * 1.56
    + (blotchMask - 0.5) * 0.62 - (vWorldPos.x * 0.045),
    0.0,
    1.0
  );

  if (uHasLightMap > 0.5) {
    vec2 lmUv = clamp(vWorldPos.xz / (uLightMapWorldHalf * 2.0) + 0.5, 0.0, 1.0);
    vec4 lm = texture2D(uLightMap, lmUv);
    float lmPaint = lm.r;
    float edgeWindow = smoothstep(0.0, 0.16, lmPaint) * (1.0 - smoothstep(0.76, 1.0, lmPaint));
    float wetWarp = edgeNoise * 0.30 + puddleLobe * mix(0.42, 0.34, uNightFactor);
    rawPaint = clamp(lmPaint + wetWarp * edgeWindow, 0.0, 1.0);
    vec2 ochreUv = clamp(
      lmUv + vec2(backrunCloud - 0.5, blotchMask - 0.5) * 0.064
           + vec2(lobeLow - 0.5, 0.5 - lobeMid) * 0.032,
      0.0,
      1.0
    );
    vec2 tealUv = clamp(
      lmUv + vec2(blotchMask - 0.5, 0.5 - backrunCloud) * 0.056
           + vec2(0.020, -0.012),
      0.0,
      1.0
    );
    float ochreEdge = texture2D(uLightMap, ochreUv).r;
    float tealEdge = texture2D(uLightMap, tealUv).r;
    float connectedOchre = max(lmPaint, ochreEdge);
    ochreField = clamp(connectedOchre + (puddleLobe * 0.42 + edgeNoise * 0.24) * smoothstep(0.0, 0.14, connectedOchre), 0.0, 1.0);
    tealField = clamp(tealEdge + (edgeNoise * 0.30 - puddleLobe * 0.20) * smoothstep(0.0, 0.14, tealEdge), 0.0, 1.0);
    float connectedPaint = max(rawPaint, ochreField * 0.7);
    colorFactor = smoothstep(0.02, mix(0.84, 0.78, uNightFactor) * paintFadeWidth, connectedPaint);
    amberBounce = min(lm.g * 1.15, 1.15);
    wetRipple = lm.b;
  } else {
    for (int i = 0; i < MAX_LIGHTS; i++) {
      if (i >= uLightCount) break;
      float rBase = uLights[i].w;
      if (rBase <= 0.001) continue;
      float dist = length(vWorldPos.xz - uLights[i].xz);
      float r = max(0.02, rBase + edgeNoise * 0.26 + puddleLobe * 0.24);
      float f = 1.0 - smoothstep(max(0.0, r - 0.86), r + 0.82, dist);
      rawPaint = max(rawPaint, f);
      float inner = 1.0 - smoothstep(0.0, r * 1.04, dist);
      amberBounce += inner * inner * 0.60;
    }
    ochreField = rawPaint;
    tealField = rawPaint;
    colorFactor = smoothstep(0.28, 0.82 * paintFadeWidth, rawPaint);
    amberBounce = min(amberBounce, 1.15);
  }

  float localNight = uNightFactor;
  if (uNightSweep > 0.001) {
    float sweepEdge = mix(12.5, -1.5, clamp(uNightSweep, 0.0, 1.0));
    localNight = max(uNightFactor, smoothstep(sweepEdge - 1.8, sweepEdge + 1.8, length(vWorldPos.xz)));
  }

  // Smooth painterly shading terms
  float ndotl = dot(N, L);
  float softStep = smoothstep(-0.26, 0.18, ndotl) * 0.56 + smoothstep(0.30, 0.76, ndotl) * 0.44;
  float upHemisphere = N.y * 0.5 + 0.5;
  float sideMask = 1.0 - smoothstep(0.45, 0.86, abs(N.y));
  float ndotv = clamp(dot(N, V), 0.0, 1.0);
  float rim = pow(max(1.0 - ndotv, 0.0), 2.8);

  // Delicate feathered brow contour line right where moss drapes over rock
  float browDist = (mossMetric - 0.48) / (0.068 + 0.028 * backrunCloud);
  float facingFade = smoothstep(0.14, 0.46, ndotv);
  float browLine = exp(-browDist * browDist) * smoothstep(0.24, 0.54, heightNorm)
                 * smoothstep(0.22, 0.52, valueNoise(vWorldPos.xz * 3.8 + vec2(3.1, -1.7)))
                 * facingFade;

  // Soft painterly sedimentary contour lines wrapping gently around world Y (no aliasing spikes)
  float strataFw = max(fwidth(strataCoord), 0.01);
  float strataNyq = 1.0 - smoothstep(0.18, 0.42, strataFw);
  float strataLinePhase = fract(strataCoord);
  float strataInkBand = exp(-pow((strataLinePhase - 0.5) / 0.125, 2.0)) * sideMask * (1.0 - mossMask) * strataNyq * facingFade;
  float strataBreak = smoothstep(0.34, 0.66, valueNoise(vec2(vWorldPos.x * 2.6 - vWorldPos.z * 2.2, floor(strataCoord) * 2.1)));
  float strataContourInk = strataInkBand * strataBreak * smoothstep(0.10, 0.30, heightNorm);

  // -------------------------------------------------------------------------
  // UNLIT PEN-AND-INK MAP STATE (calm airy sketch, zero moire or zebra rings!)
  // -------------------------------------------------------------------------
  float shadeGate = max(1.0 - smoothstep(0.22, 0.68, ndotl), sideMask * 0.50 + (1.0 - creviceAO) * 0.55);
  float inkTone = clamp(shadeGate * (1.0 - softStep * 0.42 + sideMask * 0.16 + (1.0 - creviceAO) * 0.30), 0.0, 0.88);
  inkTone *= mix(1.0, 0.22, mossMask);

  // Stable triplanar world-space hatching (never rotates with N -> ZERO wood-grain rings or seams!)
  float wobble = (backrunCloud - 0.5) * 0.42 + (blotchMask - 0.5) * 0.28;
  float p0x = (vWorldPos.z * 0.94 + vWorldPos.y * 0.20) * 7.8 + wobble;
  float p0z = (vWorldPos.x * 0.94 + vWorldPos.y * 0.20) * 7.8 + wobble;
  float p1x = (vWorldPos.z * 0.42 - vWorldPos.y * 0.82) * 7.4 - wobble;
  float p1z = (vWorldPos.x * 0.42 - vWorldPos.y * 0.82) * 7.4 - wobble;

  float liftX = smoothstep(0.28, 0.56, valueNoise(vWorldPos.zy * 2.3 + vec2(1.7, 3.3)));
  float liftZ = smoothstep(0.28, 0.56, valueNoise(vWorldPos.xy * 2.3 + vec2(-2.9, 1.1)));
  float w0 = clamp(smoothstep(0.16, 0.68, inkTone) * 0.125, 0.0, 0.14);
  float w1 = clamp(smoothstep(0.42, 0.88, inkTone) * 0.092, 0.0, 0.105);
  float wallVis = sideMask * facingFade;
  float hSet0 = (penStroke(p0x, w0, liftX) * blendW.x + penStroke(p0z, w0, liftZ) * blendW.z) * wallVis;
  float hSet1 = (penStroke(p1x, w1, liftX) * blendW.x + penStroke(p1z, w1, liftZ) * blendW.z) * wallVis;
  float hatchMask = clamp(hSet0 + hSet1 * 0.58, 0.0, 1.0);

  vec3 linenPaper = mix(uParchment, teaStainWash, 0.08 + 0.08 * washCloud);
  vec3 unlitDay = mix(linenPaper, lavenderWash, sideMask * 0.15 * (1.0 - softStep * 0.55));
  unlitDay = mix(unlitDay, grisailleWash, smoothstep(0.26, 0.88, inkTone) * 0.28);
  unlitDay = mix(unlitDay, grisailleWash * 0.88, underBrow * 0.34);
  unlitDay = mix(unlitDay, grisailleWash * 0.84, baseMoss * 0.24);
  // Subtle watercolor hint of rock strata even on unlit parchment for sculptural volume
  unlitDay = mix(unlitDay, vec3(0.84, 0.80, 0.74), (1.0 - strataBand) * sideMask * 0.16);
  // Soft pale sage hint on mossy crest so the ridge silhouette reads effortlessly unlit
  unlitDay = mix(unlitDay, vec3(0.85, 0.86, 0.78), mossMask * 0.22);

  // Delicate ink linework hierarchy (warm walnut contour, cool slate cross-hatch; single BackSide outline owns rim)
  float inkDist = smoothstep(11.0, 23.0, length(vWorldPos.xz));
  vec3 farInk = vec3(0.41, 0.36, 0.32);
  vec3 formInk = mix(mix(inkWalnut, inkGraphite, 0.32), farInk, inkDist * 0.45);
  vec3 crossInk = mix(mix(inkCoolCross, inkWalnut, 0.24), farInk, inkDist * 0.48);
  vec3 edgeInk = mix(mix(inkDeep, inkGraphite, 0.22), farInk, inkDist * 0.42);

  unlitDay = mix(unlitDay, mix(formInk, vec3(0.48, 0.42, 0.37), 0.4), clamp(hSet0 * 0.46, 0.0, 0.46));
  unlitDay = mix(unlitDay, mix(crossInk, vec3(0.46, 0.46, 0.51), 0.36), clamp(hSet1 * 0.36, 0.0, 0.36));
  unlitDay = mix(unlitDay, mix(edgeInk, vec3(0.44, 0.38, 0.33), 0.32), clamp(browLine * 0.46 + strataContourInk * 0.32, 0.0, 0.50));

  // High ground matters to the plan before it is lit: grey wash and strong pen strokes down the wall.
  float across = blendW.x > blendW.z ? vWorldPos.z : vWorldPos.x;
  float loose = valueNoise(vec2(across * 2.1, 4.7));
  float pen = 0.03 + 0.09 * valueNoise(vec2(across * 5.3, 9.1));
  float stroke = smoothstep(pen + 0.12, pen, abs(fract(across * 7.5 + loose * 2.6 + vWorldPos.y * (loose - 0.3) * 1.6) - 0.5));
  stroke *= smoothstep(0.12, 0.40, valueNoise(vec2(across * 3.4, vWorldPos.y * 5.0)) + 0.12);
  float wall = smoothstep(0.25, 0.75, sideMask);
  unlitDay = mix(unlitDay, vec3(0.62, 0.60, 0.58), wall * 0.60);
  unlitDay = mix(unlitDay, vec3(0.36, 0.31, 0.27), wall * stroke * 0.42);

  // -------------------------------------------------------------------------
  // LIT WATERCOLOR STATE (rich layered limestone, moss brow & cool shadows)
  // -------------------------------------------------------------------------
  vec3 litDay = paintedAlbedo;
  float satLuma = dot(litDay, vec3(0.299, 0.587, 0.114));
  litDay = mix(vec3(satLuma), litDay, 1.08);

  // Soft horizontal flat-brush watercolor strokes along rock strata (world-space triplanar, no seam)
  float brushX = valueNoise(vec2(vWorldPos.z * 2.0, vWorldPos.y * 7.2) + vec2(backrunCloud * 0.6, 0.0));
  float brushZ = valueNoise(vec2(vWorldPos.x * 2.0, vWorldPos.y * 7.2) + vec2(backrunCloud * 0.6, 0.0));
  float brushStroke = brushX * blendW.x + brushZ * blendW.z + valueNoise(vWorldPos.xz * 2.4) * blendW.y;
  litDay *= 0.94 + brushStroke * 0.12;

  // Wet-on-wet ochre & cerulean-teal pigment variation across broad cliff faces
  vec3 hueBloom = mix(vec3(0.90, 0.80, 0.50), vec3(0.62, 0.66, 0.50), smoothstep(0.36, 0.78, tealLobeField) * 0.45);
  litDay = mix(litDay, litDay * 0.90 + hueBloom * 0.18, clamp(washCloud * 0.12, 0.0, 0.14));

  // Cold-press granulation concentrates pigment in paper tooth valleys
  vec3 granulated = mix(vec3(satLuma), litDay, 1.22) * 0.87;
  litDay = mix(litDay, granulated, granulation * 0.24);

  // Three painterly value bands: cool slate-indigo shadow | rich midtone | warm cream sunlit crest
  float coolBand = smoothstep(-0.14, 0.24, ndotl);
  float sunBand = smoothstep(0.48, 0.78, ndotl);
  vec3 coolShadowTint = vec3(0.60, 0.55, 0.52);
  vec3 shadowCol = litDay * mix(vec3(0.58), coolShadowTint * 1.12, 0.78);
  vec3 midCol = litDay * mix(0.92, 1.02, upHemisphere);
  vec3 sunCol = mix(midCol * 1.12, paperBright, 0.06 + 0.04 * (1.0 - sideMask));
  litDay = mix(shadowCol, midCol, coolBand);
  litDay = mix(litDay, sunCol, sunBand);

  // Whispered hand-drawn sepia contour lines survive delicately inside the painting
  vec3 litInk = mix(inkWalnut, vec3(0.36, 0.31, 0.27), 0.38);
  litDay = mix(litDay, litInk, clamp(browLine * 0.20 + strataContourInk * 0.10, 0.0, 0.24));

  vec3 dayColor = mix(unlitDay, litDay, colorFactor);

  // -------------------------------------------------------------------------
  // NIGHT TWILIGHT STATE (soft sumi-indigo washes + warm amber lantern bounce)
  // -------------------------------------------------------------------------
  vec3 twilight = uTwilight;
  vec3 unlitNight = mix(twilight * 1.35, twilight * 1.75, mossMask * 0.35 + strataBand * sideMask * 0.25);
  unlitNight *= mix(0.86, 1.14, upHemisphere * 0.60 + softStep * 0.40);
  unlitNight += vec3(0.34, 0.38, 0.54) * rim * 0.48;
  unlitNight = mix(unlitNight, twilight * 0.52, clamp(hatchMask * 0.28 + browLine * 0.32, 0.0, 0.36));

  vec3 litNight = mix(paintedAlbedo * vec3(0.76, 0.70, 0.66), paintedAlbedo * vec3(1.03, 0.98, 0.95), softStep);
  float flameCore = smoothstep(0.30, 1.05, amberBounce);
  litNight *= mix(vec3(1.0), vec3(1.12, 1.05, 0.92), flameCore);
  litNight += mix(amberGlow, creamGouache, 0.58) * (0.04 * amberBounce + 0.09 * flameCore);
  litNight += vec3(0.74, 0.75, 0.84) * rim * (0.08 + 0.08 * flameCore);
  vec3 nightColor = mix(unlitNight, litNight, colorFactor);

  vec3 finalColor = mix(dayColor, nightColor, localNight);

  // Dual-tier wet-on-wet watercolor bleed & capillary drying rings across the cliff face
  vec3 bleedOchreWash = vec3(0.86, 0.80, 0.54);
  vec3 bleedOliveWash = vec3(0.60, 0.76, 0.50);
  vec3 bleedTealWash  = vec3(0.26, 0.68, 0.76);
  vec3 tideOliveRim   = vec3(0.36, 0.44, 0.24);
  vec3 tideTealRim    = vec3(0.11, 0.42, 0.52);
  vec3 tideNightSienna = vec3(0.68, 0.40, 0.20);
  vec3 bleedNightTeal  = vec3(0.16, 0.34, 0.44);

  float pigmentMod = 0.52 + 0.76 * clamp(blotchMask * 0.68 + backrunCloud * 0.46, 0.0, 1.0);
  float granBleed = 0.74 + 0.44 * granulation;
  float outerBleedFill = smoothstep(0.08, 0.24, ochreField) * (1.0 - smoothstep(0.30, 0.48, rawPaint));
  float outerWashAmt = outerBleedFill * (0.22 + 0.20 * backrunCloud) * granBleed;
  vec3 dayOuterTint = mix(bleedOchreWash, bleedOliveWash, smoothstep(0.14, 0.40, ochreField));
  vec3 nightOuterTint = mix(bleedNightTeal, vec3(0.33, 0.34, 0.37), backrunCloud * 0.5);
  finalColor = mix(finalColor, mix(dayOuterTint, nightOuterTint, localNight), clamp(outerWashAmt * mix(0.80, 0.50, localNight), 0.0, 0.44));

  float tealMask = smoothstep(0.38, 0.78, tealLobeField);
  float tealBand = smoothstep(0.10, 0.24, tealField) * (1.0 - smoothstep(0.32, 0.52, rawPaint)) * tealMask;
  finalColor = mix(finalColor, mix(bleedTealWash, bleedNightTeal * 1.18, localNight), clamp(tealBand * (0.34 + 0.26 * blotchMask) * granBleed * mix(0.80, 0.56, localNight), 0.0, 0.50));

  float innerLip = (rawPaint - 0.34) / (0.028 + 0.018 * blotchMask);
  float innerTideLine = exp(-innerLip * innerLip);
  vec3 innerRimCol = mix(mix(russetEdge * 0.86, tideOliveRim, 0.52), finalColor * 0.72, localNight);
  finalColor = mix(finalColor, innerRimCol, clamp(innerTideLine * pigmentMod * mix(0.38, 0.90, 1.0 - sideMask) * mix(0.28, 0.34, localNight), 0.0, 0.46));

  float outerLip = (ochreField - 0.095) / (0.028 + 0.018 * blotchMask);
  float outerTideLine = exp(-outerLip * outerLip) * (1.0 - smoothstep(0.28, 0.48, rawPaint));
  float edgeDeposits = smoothstep(0.40, 0.68, lobeMid * 0.65 + lobeBroad * 0.35);
  finalColor = mix(finalColor, mix(tideOliveRim, bleedNightTeal * 0.75, localNight), clamp(outerTideLine * edgeDeposits * pigmentMod * mix(0.26, 0.20, localNight), 0.0, 0.34));

  float tealLip = (tealField - 0.145) / (0.025 + 0.016 * backrunCloud);
  float tealTideLine = exp(-tealLip * tealLip) * tealMask * (1.0 - smoothstep(0.34, 0.54, rawPaint));
  finalColor = mix(finalColor, mix(tideTealRim, vec3(0.09, 0.28, 0.42), localNight), clamp(tealTideLine * edgeDeposits * pigmentMod * mix(0.28, 0.22, localNight), 0.0, 0.36));

  if (wetRipple > 0.004) {
    float shimmer = 0.80 + 0.20 * sin(uTime * 10.0 + vWorldPos.x * 8.0 + vWorldPos.z * 7.0);
    vec3 rippleCol = mix(mix(vec3(0.96, 0.72, 0.42), paperBright, 0.52), mix(amberGlow, creamGouache, 0.55), localNight);
    finalColor = mix(finalColor, rippleCol, clamp(wetRipple * shimmer, 0.0, 1.0) * mix(0.42, 0.52, localNight));
  }

  // Seamless canvas paper tooth & radial folio fade
  float distFade = mix(
    smoothstep(15.0, 26.0, length(vWorldPos.xz)),
    smoothstep(9.5, 19.5, length(vWorldPos.xz)),
    colorFactor
  );
  vec3 pageFadeCol = mix(uParchment, uTwilight * 0.76, localNight);
  finalColor = mix(finalColor, pageFadeCol, distFade * mix(0.62, 1.0, localNight));

  float toothDelta = paperTooth - 0.84;
  float paintPresence = colorFactor * (1.0 - distFade);
  float toothMult = clamp(1.0 + toothDelta * mix(mix(0.10, 0.34, paintPresence), 0.16, localNight), 0.93, 1.05);
  float fiberMult = 1.0 - clamp((0.97 - paperFiber) * 0.38, 0.0, 0.08) * mix(0.08, 0.18, paintPresence);
  finalColor = finalColor * toothMult * fiberMult;

  // Linear HDR PBR pass (subtle rock normal relief + PCF directional shadows + HDRI bounce)
  vec3 pbrN = N;
  if (uHasRockNormalMap > 0.5 && mossMask < 0.85) {
    vec3 nX = texture2D(uRockNormalMap, uvX).rgb * 2.0 - 1.0;
    vec3 nZ = texture2D(uRockNormalMap, uvZ).rgb * 2.0 - 1.0;
    vec3 nBlend = normalize(vec3(0.0, nX.y, nX.x) * blendW.x + vec3(nZ.x, nZ.y, 0.0) * blendW.z + vec3(0.0, 1.0, 0.0) * blendW.y);
    float nAmt = (1.0 - mossMask) * mix(0.14, 0.28, colorFactor);
    pbrN = normalize(mix(N, normalize(N + nBlend * 0.85), nAmt));
  }

  vec3 albedoLin = srgbToLinear(clamp(finalColor, 0.0, 1.0));
  float shadowVis = sampleShadowPCF(N, L);
  float nearGround = 1.0 - smoothstep(0.04, 0.34, vWorldPos.y);
  float seamAo = mix(1.0, 0.78, nearGround * sideMask * (1.0 - localNight * 0.35));

  float shadowInPaint = mix(0.28, 1.0, colorFactor);
  float shadowStrength = mix(0.48, 0.32, localNight) * shadowInPaint;
  vec3 shadowTintCol = mix(vec3(0.50, 0.54, 0.66), vec3(0.32, 0.30, 0.42), localNight);
  vec3 shadowMul = mix(mix(vec3(1.0), shadowTintCol, shadowStrength), vec3(1.0), shadowVis) * seamAo;

  vec3 litHdr = albedoLin * shadowMul;
  if (uHasEnvMap > 0.5) {
    vec3 envIrrad = sampleEnvSingle(pbrN, localNight);
    float iblAmt = mix(0.18, 0.24, localNight) * (1.0 - distFade * 0.70);
    litHdr = mix(litHdr, litHdr * (0.80 + envIrrad * 0.62), iblAmt);
  }

  // Atmospheric aerial perspective matching main diorama
  float worldRadius = length(vWorldPos.xz);
  float distFog = smoothstep(13.5, 27.0, worldRadius);
  float fogFactor = clamp(distFog * mix(mix(0.08, 0.18, colorFactor), 0.30, localNight), 0.0, 0.34);
  vec3 atmoColor = srgbToLinear(mix(vec3(0.96, 0.91, 0.80), vec3(0.15, 0.15, 0.23), localNight));
  litHdr = mix(litHdr, atmoColor, fogFactor);

  // Subtle strata relief catchlight on upward rock lips (never shiny/plastic!)
  float catchLight = max(dot(pbrN, L), 0.0) * (1.0 - mossMask) * strataSharp * colorFactor * 0.045 * shadowVis;
  litHdr += srgbToLinear(paperBright) * catchLight;

  gl_FragColor = vec4(max(vec3(0.0), litHdr), 1.0);
}
`;

function createCliffMaterial(shared: PainterlyUniforms): THREE.ShaderMaterial {
  const rockTex = getCliffRockTexture();
  const rockPbr = getPbrMapsForTexture(rockTex);
  const grassTex = getGrassTexture();
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uLights: shared.uLights,
      uLightCount: shared.uLightCount,
      uLightMap: shared.uLightMap,
      uHasLightMap: shared.uHasLightMap,
      uLightMapWorldHalf: shared.uLightMapWorldHalf,
      uNightFactor: shared.uNightFactor,
      uNightSweep: shared.uNightSweep,
      uTime: shared.uTime,
      uLightDir: shared.uLightDir,
      uParchmentGrain: shared.uParchmentGrain,
      uParchment: shared.uParchment,
      uTwilight: shared.uTwilight,
      uSeasonGrass: shared.uSeasonGrass,
      uEnvMapDay: shared.uEnvMapDay,
      uEnvMapNight: shared.uEnvMapNight,
      uHasEnvMap: shared.uHasEnvMap,
      uShadowMap: shared.uShadowMap,
      uShadowMatrix: shared.uShadowMatrix,
      uShadowTexelSize: shared.uShadowTexelSize,
      uHasShadowMap: shared.uHasShadowMap,
      uRockMap: { value: rockTex },
      uRockNormalMap: { value: rockPbr?.normalMap ?? null },
      uHasRockNormalMap: { value: rockPbr ? 1.0 : 0.0 },
      uGrassMap: { value: grassTex },
    },
    vertexShader: CLIFF_VERTEX_SHADER,
    fragmentShader: CLIFF_FRAGMENT_SHADER,
    side: THREE.FrontSide,
    depthWrite: true,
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

const CLIFF_FERN_VARIANTS = ['fern_bramble', 'fern_bramble_v1'] as const;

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
  let alive = true;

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

    surfaces.push({ minX, maxX, minZ, maxZ, height: (x, z) => evalField(x, z).h });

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
    // Painterly dressing: real Blender sculptural pine GLBs & fern brambles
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

      // Tuck a sculptural fern bramble clump near the pine's roots
      const fx = tx + (rng() - 0.5) * 0.26;
      const fz = tz + 0.15 + rng() * 0.12;
      const ff = evalField(fx, fz);
      if (ff.plateau > 0.38) {
        const fernHolder = new THREE.Group();
        fernHolder.position.set(fx, ff.h - 0.025, fz);
        fernHolder.rotation.y = rng() * Math.PI * 2;
        root.add(fernHolder);
        const fernVariant = CLIFF_FERN_VARIANTS[placedTrees.length % CLIFF_FERN_VARIANTS.length];
        void attachGlbAsset(fernVariant, fernHolder, shared, {
          scale: 0.34 + rng() * 0.14,
          shareMaterials: true,
          castShadow: false,
          onAttached: ({ root: glbRoot }) => {
            if (!alive) {
              fernHolder.remove(glbRoot);
              return;
            }
            glbRoot.traverse((o) => {
              o.raycast = () => {};
            });
          },
        });
      }
    }

    // Grass and small stones, so the top of the ledge is a place and not a lid
    for (let i = 0; i < tileInfos.length * 2; i++) {
      const ti = tileInfos[i % tileInfos.length];
      if (rng() < 0.75) continue; // sparse: the top is a place to build
      const x = ti.wx + (rng() - 0.5) * 0.95;
      const z = ti.wz + (rng() - 0.5) * 0.95;
      const f = evalField(x, z);
      if (f.plateau < 0.72 || isBuiltOn(grid[ti.gy]?.[ti.gx])) continue;
      const blade = createTree(shared, 'tuft', Math.floor(rng() * TREE_VARIANTS), 0.38 + rng() * 0.3);
      blade.position.set(x, f.h - 0.01, z);
      blade.rotation.y = rng() * Math.PI * 2;
      blade.castShadow = false;
      root.add(blade);
    }

    // Soft fern brambles grounding the flat meadow skirt around the cliff base
    const placedFerns: Array<{ wx: number; wz: number }> = [];
    for (let i = 0; i < tileInfos.length * 2; i++) {
      const ti = tileInfos[i % tileInfos.length];
      const ang = rng() * Math.PI * 2;
      const dist = 0.48 + rng() * 0.14;
      const bx = ti.wx + Math.cos(ang) * dist;
      const bz = ti.wz + Math.sin(ang) * dist;
      if (guards.some((g) => g.tightness >= 0.14 && Math.hypot(g.wx - bx, g.wz - bz) < 0.62)) continue;
      const bf = evalField(bx, bz);
      if (bf.sd < 0.16 || bf.sd > 0.30 || bf.h > baseGroundY + 0.09) continue;
      if (placedFerns.some((p) => Math.hypot(p.wx - bx, p.wz - bz) < 0.52)) continue;

      const fernHolder = new THREE.Group();
      fernHolder.position.set(bx, baseGroundY - 0.015, bz);
      fernHolder.rotation.y = rng() * Math.PI * 2;
      root.add(fernHolder);
      const fernVariant = CLIFF_FERN_VARIANTS[i % CLIFF_FERN_VARIANTS.length];
      void attachGlbAsset(fernVariant, fernHolder, shared, {
        scale: 0.38 + rng() * 0.16,
        shareMaterials: true,
        castShadow: false,
        onAttached: ({ root: glbRoot }) => {
          if (!alive) {
            fernHolder.remove(glbRoot);
            return;
          }
          glbRoot.traverse((o) => {
            o.raycast = () => {};
          });
        },
      });
      placedFerns.push({ wx: bx, wz: bz });
    }
  });

  // Ensure shared custom cliff shader material is disposed cleanly on rebuild/teardown
  root.userData.disposeCliffMaterial = () => {
    alive = false;
    sharedMatRef.dispose();
  };

  return root;
}
