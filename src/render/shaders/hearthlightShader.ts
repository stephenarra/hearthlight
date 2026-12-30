import * as THREE from 'three';
import { MAX_LIGHTS, PALETTE, SEASON_THEMES } from '../../game/constants';
import type { SeasonTheme } from '../../game/types';
import { LIGHTMAP_WORLD_HALF } from '../lightmap';
import { getPbrMapsForTexture, getParchmentGrainTexture } from '../textures';

/**
 * Color-space note:
 * Hearthlight's custom ShaderMaterials operate directly in perceptual sRGB space
 * (matching `textures.ts` which uses `THREE.NoColorSpace`) and output straight to
 * `gl_FragColor` without `<colorspace_fragment>` or `<tonemapping_fragment>`.
 *
 * `toSrgbColor()` parses hex strings/numbers directly without Three.js r170's
 * automatic sRGB->linear conversion, guaranteeing exact palette hex accuracy
 * regardless of renderer toneMapping or ColorManagement settings.
 */

export interface HearthlightUniforms {
  uLights: { value: THREE.Vector4[] };
  uLightCount: { value: number };
  uLightMap: { value: THREE.Texture };
  uHasLightMap: { value: number };
  uLightMapWorldHalf: { value: number };
  uNightFactor: { value: number };
  uNightSweep: { value: number };
  uTime: { value: number };
  uLightDir: { value: THREE.Vector3 };
  uParchmentGrain: { value: THREE.Texture };
  uParchment: { value: THREE.Color };
  uTwilight: { value: THREE.Color };
  uSeasonGrass: { value: THREE.Color };
  uSeasonFoliage: { value: THREE.Color };
  // AAA HDRI / IBL & Shadow Map uniforms
  uEnvMapDay: { value: THREE.Texture };
  uEnvMapNight: { value: THREE.Texture };
  uHasEnvMap: { value: number };
  uShadowMap: { value: THREE.Texture };
  uShadowMatrix: { value: THREE.Matrix4 };
  uShadowTexelSize: { value: THREE.Vector2 };
  uHasShadowMap: { value: number };
}

export interface HearthlightMaterialOptions {
  color: string | number;
  map?: THREE.Texture;
  uvScale?: [number, number];
  emissive?: string | number;
  emissiveStrength?: number;
  isEnemy?: boolean;
  isWater?: boolean;
  isTerrain?: boolean;
  isFoliage?: boolean;
  isBloomCrown?: boolean;
  alpha?: number;
  doubleSided?: boolean;
  alwaysLit?: boolean;
  unlitTint?: string | number;
  inkBias?: number;
  roughness?: number;
  metalness?: number;
  normalScale?: number;
}

/** Convert hex string (#RGB / #RRGGBB) or number (0xRRGGBB) to raw sRGB THREE.Color. */
export function toSrgbColor(input: string | number): THREE.Color {
  const c = new THREE.Color();
  if (typeof input === 'number') {
    const r = ((input >> 16) & 255) / 255;
    const g = ((input >> 8) & 255) / 255;
    const b = (input & 255) / 255;
    return c.setRGB(r, g, b, THREE.LinearSRGBColorSpace);
  }
  const trimmed = input.trim();
  if (trimmed.startsWith('#')) {
    const hex = trimmed.slice(1);
    if (hex.length === 3) {
      const r = parseInt(hex[0] + hex[0], 16) / 255;
      const g = parseInt(hex[1] + hex[1], 16) / 255;
      const b = parseInt(hex[2] + hex[2], 16) / 255;
      return c.setRGB(r, g, b, THREE.LinearSRGBColorSpace);
    }
    if (hex.length === 6) {
      const r = parseInt(hex.slice(0, 2), 16) / 255;
      const g = parseInt(hex.slice(2, 4), 16) / 255;
      const b = parseInt(hex.slice(4, 6), 16) / 255;
      return c.setRGB(r, g, b, THREE.LinearSRGBColorSpace);
    }
  }
  // Fallback for CSS color names: parse via Three then undo linear conversion.
  return c.set(trimmed).convertLinearToSRGB();
}

function createZeroLightMapTexture(): THREE.DataTexture {
  const data = new Uint8Array([0, 0, 0, 255]);
  const tex = new THREE.DataTexture(data, 1, 1, THREE.RGBAFormat);
  tex.colorSpace = THREE.NoColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Shared global uniform bundle referenced directly by every Hearthlight material.
 * Updating `uLights`, `uLightCount`, `uLightMap`, `uNightFactor`, or `uTime` once per frame
 * updates the entire diorama in sync.
 */
export function createSharedUniforms(): HearthlightUniforms {
  const lights: THREE.Vector4[] = [];
  for (let i = 0; i < MAX_LIGHTS; i++) {
    lights.push(new THREE.Vector4(0, 0, 0, 0));
  }
  return {
    uLights: { value: lights },
    uLightCount: { value: 0 },
    uLightMap: { value: createZeroLightMapTexture() },
    uHasLightMap: { value: 0.0 },
    uLightMapWorldHalf: { value: LIGHTMAP_WORLD_HALF },
    uNightFactor: { value: 0.0 },
    uNightSweep: { value: 0.0 },
    uTime: { value: 0.0 },
    uLightDir: { value: new THREE.Vector3(0.45, 0.85, 0.35).normalize() },
    uParchmentGrain: { value: getParchmentGrainTexture() },
    uParchment: { value: toSrgbColor('#F8EFDC') },
    uTwilight: { value: toSrgbColor(PALETTE.twilightIndigo) },
    uSeasonGrass: { value: toSrgbColor(PALETTE.grassLit) },
    uSeasonFoliage: { value: toSrgbColor(PALETTE.grassLit) },
    uEnvMapDay: { value: createZeroLightMapTexture() },
    uEnvMapNight: { value: createZeroLightMapTexture() },
    uHasEnvMap: { value: 0.0 },
    uShadowMap: { value: createZeroLightMapTexture() },
    uShadowMatrix: { value: new THREE.Matrix4() },
    uShadowTexelSize: { value: new THREE.Vector2(1 / 2048, 1 / 2048) },
    uHasShadowMap: { value: 0.0 },
  };
}

/** Update shared seasonal tint uniforms instantly using SEASON_THEMES. */
export function applySeasonThemeToUniforms(
  shared: HearthlightUniforms,
  theme: SeasonTheme
): void {
  const spec = SEASON_THEMES[theme] ?? SEASON_THEMES.autumn;
  shared.uSeasonGrass.value.copy(toSrgbColor(spec.grassLit));
  shared.uSeasonFoliage.value.copy(toSrgbColor(spec.foliageTint));
}

const VERTEX_SHADER = /* glsl */ `
#ifdef CREEK_JUNCTION
attribute vec2 aWaterBlend;
#endif
#define MAX_LIGHTS ${MAX_LIGHTS}

uniform vec4 uLights[MAX_LIGHTS];
uniform int uLightCount;
uniform float uTime;
uniform float uIsFoliage;
uniform float uIsBloomCrown;
uniform mat4 uShadowMatrix;

varying vec3 vWorldPos;
varying vec3 vWorldNormal;
varying vec2 vUv;
#ifdef CREEK_JUNCTION
varying vec2 vWaterBlend;
#endif
varying vec3 vViewDir;
varying vec4 vShadowCoord;

void main() {
  mat4 instModel = modelMatrix;
#ifdef USE_INSTANCING
  instModel = modelMatrix * instanceMatrix;
#endif
  vec3 pos = position;
  vec4 baseWorld = instModel * vec4(pos, 1.0);

  // Bloom crown scales gently from hidden bare-branch bud into lush canopy as warm light arrives.
  // Keep vertex light loop here (safe across older mobile GPUs without vertex texture fetches).
  if (uIsBloomCrown > 0.5) {
    float crownLight = 0.0;
    vec3 originWorld = (instModel * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
    for (int i = 0; i < MAX_LIGHTS; i++) {
      if (i >= uLightCount) break;
      float rBase = uLights[i].w;
      if (rBase <= 0.001) continue;
      float d = length(originWorld.xz - uLights[i].xz);
      float f = 1.0 - smoothstep(max(0.0, rBase - 1.15), rBase + 0.45, d);
      crownLight = max(crownLight, f);
    }
    float bloomScale = mix(0.28, 1.0, smoothstep(0.05, 0.75, crownLight));
    pos *= bloomScale;
  }

  // Gentle cohesive storybook breeze sway for bushes & tree canopies.
  // Locked at ground level (y <= 0.08) and low spatial frequency so crowns breathe calmly without shearing.
  if (uIsFoliage > 0.5 || uIsBloomCrown > 0.5) {
    float heightMask = smoothstep(0.08, 1.35, pos.y) * 0.65;
    float phase = baseWorld.x * 0.34 + baseWorld.z * 0.27;
    float gust = sin(uTime * 1.15 + phase) * 0.72 + sin(uTime * 1.95 + phase * 1.3) * 0.28;
    pos.x += gust * 0.016 * heightMask;
    pos.z += cos(uTime * 0.95 + phase * 1.1) * 0.011 * heightMask;
    pos.y += sin(uTime * 1.45 + phase * 0.7) * 0.003 * heightMask;
  }

  vec4 worldPos = instModel * vec4(pos, 1.0);
  vWorldPos = worldPos.xyz;
  // Safe inverse-transpose normal transform for diagonal non-uniform scales (GLSL ES 1.00 & 3.00)
  vec3 invScaleSq = 1.0 / max(
    vec3(0.0001),
    vec3(
      dot(instModel[0].xyz, instModel[0].xyz),
      dot(instModel[1].xyz, instModel[1].xyz),
      dot(instModel[2].xyz, instModel[2].xyz)
    )
  );
  vWorldNormal = normalize(mat3(instModel) * (normal * invScaleSq));
  vUv = uv;
#ifdef CREEK_JUNCTION
  vWaterBlend = aWaterBlend;
#endif
  vViewDir = normalize(cameraPosition - worldPos.xyz);
  vShadowCoord = uShadowMatrix * worldPos;

  gl_Position = projectionMatrix * viewMatrix * worldPos;
}
`;

const FRAGMENT_SHADER = /* glsl */ `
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
uniform vec3 uSeasonFoliage;
// AAA HDRI / IBL & Shadow Map uniforms
uniform sampler2D uEnvMapDay;
uniform sampler2D uEnvMapNight;
uniform float uHasEnvMap;
uniform sampler2D uShadowMap;
uniform vec2 uShadowTexelSize;
uniform float uHasShadowMap;

uniform vec3 uBaseColor;
uniform sampler2D uMap;
uniform float uHasMap;
uniform sampler2D uNormalMap;
uniform float uHasNormalMap;
uniform sampler2D uRoughnessMap;
uniform float uHasRoughnessMap;
uniform float uNormalScale;
uniform float uRoughness;
uniform float uMetalness;
uniform vec2 uUvScale;
uniform vec3 uEmissive;
uniform float uEmissiveStrength;
uniform float uIsEnemy;
uniform float uIsWater;
uniform float uIsTerrain;
uniform float uIsFoliage;
uniform float uIsBloomCrown;
uniform float uAlpha;
uniform float uAlwaysLit;
uniform vec3 uUnlitTint;
uniform float uHasUnlitTint;
uniform float uInkBias;
uniform float uFlash;

varying vec3 vWorldPos;
varying vec3 vWorldNormal;
varying vec2 vUv;
#ifdef CREEK_JUNCTION
varying vec2 vWaterBlend;
#endif
varying vec3 vViewDir;
varying vec4 vShadowCoord;

const float PI = 3.14159265359;
const float ENV_RGBM_RANGE = 8.0;

// Fast polynomial sRGB -> Linear approximation (< 0.002 error, zero pow() cost)
vec3 srgbToLinear(vec3 c) {
  c = max(c, vec3(0.0));
  return c * (c * (c * 0.305306011 + 0.682171111) + 0.012522878);
}

// Decode equirectangular RGBM HDRI texture sample to linear HDR radiance
vec3 decodeRgbm(vec4 rgba) {
  return rgba.rgb * (rgba.a * ENV_RGBM_RANGE);
}

vec2 dirToEquirectUv(vec3 dir) {
  float phi = atan(dir.z, dir.x);
  float theta = acos(clamp(dir.y, -1.0, 1.0));
  return vec2(phi / (2.0 * PI) + 0.5, 1.0 - theta / PI);
}

// Fast single-tap HDRI lookup (skips inactive day/night texture completely)
vec3 sampleEnvSingle(vec3 dir, float nightFactor) {
  vec2 uv = dirToEquirectUv(normalize(dir));
  if (nightFactor <= 0.004) return decodeRgbm(texture2D(uEnvMapDay, uv));
  if (nightFactor >= 0.996) return decodeRgbm(texture2D(uEnvMapNight, uv));
  vec3 dCol = decodeRgbm(texture2D(uEnvMapDay, uv));
  vec3 nCol = decodeRgbm(texture2D(uEnvMapNight, uv));
  return mix(dCol, nCol, nightFactor);
}

// Roughness-aware HDRI radiance lookup with multi-tap cone softening (skips inactive texture)
vec3 sampleEnvRadiance(vec3 dir, float roughness, float nightFactor) {
  vec2 uv = dirToEquirectUv(normalize(dir));
  bool doBlur = roughness > 0.14;
  float r = roughness * 0.085;
  vec2 o1 = vec2(r, 0.0);
  vec2 o2 = vec2(-r, 0.0);
  vec2 o3 = vec2(0.0, r * 0.72);
  vec2 o4 = vec2(0.0, -r * 0.72);

  vec3 dCol = vec3(0.0);
  if (nightFactor < 0.996) {
    dCol = decodeRgbm(texture2D(uEnvMapDay, uv));
    if (doBlur) {
      dCol = (
        dCol * 2.0 +
        decodeRgbm(texture2D(uEnvMapDay, uv + o1)) +
        decodeRgbm(texture2D(uEnvMapDay, uv + o2)) +
        decodeRgbm(texture2D(uEnvMapDay, clamp(uv + o3, 0.0, 1.0))) +
        decodeRgbm(texture2D(uEnvMapDay, clamp(uv + o4, 0.0, 1.0)))
      ) * (1.0 / 6.0);
    }
  }
  if (nightFactor <= 0.004) return dCol;

  vec3 nCol = decodeRgbm(texture2D(uEnvMapNight, uv));
  if (doBlur) {
    nCol = (
      nCol * 2.0 +
      decodeRgbm(texture2D(uEnvMapNight, uv + o1)) +
      decodeRgbm(texture2D(uEnvMapNight, uv + o2)) +
      decodeRgbm(texture2D(uEnvMapNight, clamp(uv + o3, 0.0, 1.0))) +
      decodeRgbm(texture2D(uEnvMapNight, clamp(uv + o4, 0.0, 1.0)))
    ) * (1.0 / 6.0);
  }
  if (nightFactor >= 0.996) return nCol;
  return mix(dCol, nCol, nightFactor);
}

// Screen-space derivative cotangent-frame TBN normal mapping (no vertex tangents needed)
vec3 perturbNormal(vec3 N, vec3 worldPos, vec2 uv, vec3 mapN, float strength) {
  vec3 dp1 = dFdx(worldPos);
  vec3 dp2 = dFdy(worldPos);
  vec2 duv1 = dFdx(uv);
  vec2 duv2 = dFdy(uv);
  vec3 dp2perp = cross(dp2, N);
  vec3 dp1perp = cross(N, dp1);
  vec3 T = dp2perp * duv1.x + dp1perp * duv2.x;
  vec3 B = dp2perp * duv1.y + dp1perp * duv2.y;
  float invMax = inversesqrt(max(dot(T, T), max(dot(B, B), 0.000001)));
  vec3 nPert = normalize(T * (mapN.x * strength * invMax) + B * (mapN.y * strength * invMax) + N * mapN.z);
  return nPert;
}

// Cook-Torrance GGX microfacet BRDF helpers
float distributionGGX(float ndoth, float roughness) {
  float a = roughness * roughness;
  float a2 = a * a;
  float denom = ndoth * ndoth * (a2 - 1.0) + 1.0;
  return a2 / max(PI * denom * denom, 0.0001);
}

float geometrySmith(float ndotv, float ndotl, float roughness) {
  float r = roughness + 1.0;
  float k = (r * r) / 8.0;
  float ggxV = ndotv / (ndotv * (1.0 - k) + k);
  float ggxL = ndotl / (ndotl * (1.0 - k) + k);
  return ggxV * ggxL;
}

vec3 fresnelSchlick(float cosTheta, vec3 F0) {
  return F0 + (1.0 - F0) * pow(clamp(1.0 - cosTheta, 0.0, 1.0), 5.0);
}

vec3 fresnelSchlickRoughness(float cosTheta, vec3 F0, float roughness) {
  return F0 + (max(vec3(1.0 - roughness), F0) - F0) * pow(clamp(1.0 - cosTheta, 0.0, 1.0), 5.0);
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

// 5-tap rotated Poisson PCF soft directional contact shadows (44% less bandwidth; TAA smooths)
float sampleShadowPCF(vec3 N, vec3 L) {
  if (uHasShadowMap < 0.5) return 1.0;
  vec3 sc = vShadowCoord.xyz / max(0.0001, vShadowCoord.w);
  if (sc.x < 0.01 || sc.x > 0.99 || sc.y < 0.01 || sc.y > 0.99 || sc.z < 0.0 || sc.z > 1.0) {
    return 1.0;
  }
  float ndotl = max(dot(N, L), 0.0);
  float bias = max(0.0022 * (1.0 - ndotl), 0.00095);

  float ang = hash21(floor(gl_FragCoord.xy)) * 6.2831853;
  float ca = cos(ang);
  float sa = sin(ang);
  mat2 rot = mat2(ca, -sa, sa, ca);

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
  if (!gl_FrontFacing) {
    N = -N;
  }
  vec3 V = normalize(vViewDir);
  vec3 L = normalize(uLightDir);

  // Sample packed cold-press cotton watercolor paper & woven linen canvas texture:
  //   R = dimple tooth + woven linen thread height (~0.64..1.0, centered ~0.84)
  //   G = organic cotton fibers & faint sepia foxing specks
  //   B = domain-warped tea-stain / cloudy watercolor wash variation
  //   A = smooth low-frequency wet-edge blotch mask
  vec2 worldPaperUv = vWorldPos.xz * 0.21 + vWorldPos.yy * 0.16;
  vec4 paperSample = texture2D(uParchmentGrain, worldPaperUv);
  vec2 screenPaperRg = texture2D(uParchmentGrain, gl_FragCoord.xy / 320.0).rg;
  float paperTooth = mix(paperSample.r, screenPaperRg.x, 0.56);
  float paperFiber = mix(paperSample.g, screenPaperRg.y, 0.58);
  float backrunCloud = paperSample.b;
  float blotchMask = paperSample.a;

  // Palette anchors in perceptual sRGB
  vec3 paperBright  = vec3(0.9725, 0.9490, 0.9059); // #F8F2E7 bare bright paper highlight
  vec3 lavenderWash = vec3(0.8667, 0.8353, 0.8706); // #DDD5DE Cozy-Grove pale cool lavender-grey wash
  vec3 teaStainWash = vec3(0.9020, 0.8549, 0.7804); // #E6DAC7 warm misty tea-stain wash
  vec3 slateInk     = vec3(0.3216, 0.3804, 0.4235); // organic slate-ink for creek ripples
  vec3 inkWalnut    = vec3(0.2039, 0.1412, 0.1059); // #34241B walnut dip-pen ink
  vec3 inkGraphite  = vec3(0.4196, 0.3647, 0.3451); // #6B5D58 soft graphite ink
  vec3 amberGlow    = vec3(1.0000, 0.7216, 0.3608); // #FFB85C gouache amber
  vec3 creamGouache = vec3(1.0000, 0.9098, 0.6902); // #FFE8B0 warm cream lantern core
  vec3 russetEdge   = vec3(0.7333, 0.4157, 0.2588); // warm russet-terracotta drying edge

  // Soft cloudy watercolor wash field using pre-baked seamless tea-stain & blotch masks
  // (eliminates 3-octave fbm2 / 12 hash evaluations per pixel)
  float washCloud = clamp(backrunCloud * 0.66 + blotchMask * 0.34, 0.0, 1.0);

  // 1. Base albedo (+ animated spline-following watercolor & ink when water)
  vec2 scaledUv = vUv * uUvScale;
  vec3 baseCol = uBaseColor;
  float foamMask = 0.0;
  float waterShoreLine = 0.0;
  float waterInnerLine = 0.0;
  float waterBankHatch = 0.0;
  float waterInkCurrent = 0.0;
  float waterInkCurrentStatic = 0.0;
  float waterDepthT = 0.0;
  float waterBankMask = 1.0;
  float waterShoreEdge = 0.86;
  float waterBankDistWob = 0.0;

  if (uIsWater > 0.5) {
    // Ribbon UV.x = continuous arc-length along river flow; UV.y = cross-channel 0..1
    float bankDist = abs(vUv.y - 0.5) * 2.0;
    float bankNoise =
      (valueNoise(vec2(vUv.x * 5.2, vUv.y * 3.1 + 1.7)) - 0.5) * 0.085 +
      (valueNoise(vec2(vUv.x * 11.4 - 3.2, vUv.y * 6.0)) - 0.5) * 0.045;
    waterBankDistWob = clamp(bankDist + bankNoise, 0.0, 1.25);
    waterDepthT = clamp(1.0 - waterBankDistWob / waterShoreEdge, 0.0, 1.0);
    waterBankMask = 1.0 - smoothstep(waterShoreEdge - 0.05, waterShoreEdge + 0.04, waterBankDistWob);

    // Sample water wash strictly along the curved ribbon flow so ripples bend naturally
    vec2 wUv1 = vec2(vUv.x * 0.92 - uTime * 0.058, vUv.y * 0.82 + sin(uTime * 0.45 + vUv.x * 2.2) * 0.025);
    vec2 wUv2 = vec2(vUv.x * 1.35 - uTime * 0.036 + 0.37, vUv.y * 1.15 + 0.19);
    vec3 tex1 = uHasMap > 0.5 ? texture2D(uMap, wUv1).rgb : uBaseColor;
    vec3 tex2 = uHasMap > 0.5 ? texture2D(uMap, wUv2).rgb : uBaseColor;
    vec3 waterMix = mix(tex1, tex2, 0.46);
    if (uHasMap > 0.5) {
      baseCol = mix(waterMix, waterMix * uBaseColor * 1.34, 0.42);
    }

    // Layered watercolor depth: pale airy aqua-cream shallows -> richer cerulean-teal channel
    vec3 shallowCol = mix(vec3(0.77, 0.86, 0.83), vec3(0.86, 0.82, 0.72), 0.28);
    vec3 deepCol = mix(baseCol, vec3(0.28, 0.53, 0.61), 0.38);
    baseCol = mix(shallowCol, deepCol, smoothstep(0.06, 0.78, waterDepthT));

    // Hand-drawn variable-weight dip-pen ink shoreline along both banks
    float penWeight = 0.021 + 0.014 * valueNoise(vec2(vUv.x * 6.8, sign(vUv.y - 0.5) * 4.3));
    float shoreDist = (waterBankDistWob - waterShoreEdge) / penWeight;
    float rawShore = exp(-shoreDist * shoreDist);
    float nibBreak = smoothstep(0.06, 0.28, valueNoise(vec2(vUv.x * 4.1 + 7.2, vUv.y * 2.0)));
    waterShoreLine = rawShore * (0.74 + 0.26 * nibBreak);

    // Delicate broken secondary contour line just inside the shoreline
    float innerDist = waterShoreEdge - 0.12 - 0.022 * sin(vUv.x * 3.7 + backrunCloud * 1.5);
    float innerOffset = (waterBankDistWob - innerDist) / 0.016;
    float rawInner = exp(-innerOffset * innerOffset);
    float innerBreak = smoothstep(0.32, 0.66, valueNoise(vec2(vUv.x * 3.4 - 2.1, vUv.y * 5.1)));
    waterInnerLine = rawInner * innerBreak;

    // Fine ink bank hatch ticks tucked gently along the outside bank
    float hatchZone = smoothstep(waterShoreEdge - 0.005, waterShoreEdge + 0.015, waterBankDistWob)
                    * (1.0 - smoothstep(waterShoreEdge + 0.055, waterShoreEdge + 0.115, waterBankDistWob));
    float hatchStroke = smoothstep(0.42, 0.84, sin(vUv.x * 34.0 + (vUv.y - 0.5) * 14.0 + backrunCloud * 2.2));
    float hatchCluster = smoothstep(0.30, 0.64, valueNoise(vec2(vUv.x * 2.6 + 5.1, sign(vUv.y - 0.5) * 2.9)));
    waterBankHatch = hatchZone * hatchStroke * hatchCluster;

    // Flowing hand-drawn ink current & ripple strokes curving along the river's tangent:
    // - Static (frozen ink drawing) where unlit on bare parchment
    // - Gently animated downstream where lit with hearthlight watercolor!
    float channelMask = 1.0 - smoothstep(0.54, waterShoreEdge - 0.07, waterBankDistWob);
    float flowCoordAnim = vUv.x * 3.8 - uTime * 0.20;
    float stream1 = sin((vUv.y - 0.5) * 22.0 + sin(flowCoordAnim * 1.45 + backrunCloud * 2.0) * 1.35);
    float stream2 = sin((vUv.y - 0.5) * 13.0 + sin(flowCoordAnim * 0.92 + 1.8) * 1.15);
    float dash1 = smoothstep(0.16, 0.56, sin(flowCoordAnim * 2.5 + vUv.y * 19.0 + backrunCloud * 3.2));
    float dash2 = smoothstep(0.26, 0.66, sin(flowCoordAnim * 1.85 - vUv.y * 14.0 + 1.4));
    waterInkCurrent = clamp(
      (smoothstep(0.82, 0.96, stream1) * dash1 * 0.88 +
       smoothstep(0.85, 0.97, stream2) * dash2 * 0.72) * channelMask,
      0.0,
      1.0
    );

    float flowCoordStatic = vUv.x * 3.8;
    float sStream1 = sin((vUv.y - 0.5) * 22.0 + sin(flowCoordStatic * 1.45 + backrunCloud * 2.0) * 1.35);
    float sStream2 = sin((vUv.y - 0.5) * 13.0 + sin(flowCoordStatic * 0.92 + 1.8) * 1.15);
    float sDash1 = smoothstep(0.16, 0.56, sin(flowCoordStatic * 2.5 + vUv.y * 19.0 + backrunCloud * 3.2));
    float sDash2 = smoothstep(0.26, 0.66, sin(flowCoordStatic * 1.85 - vUv.y * 14.0 + 1.4));
    waterInkCurrentStatic = clamp(
      (smoothstep(0.82, 0.96, sStream1) * sDash1 * 0.88 +
       smoothstep(0.85, 0.97, sStream2) * sDash2 * 0.72) * channelMask,
      0.0,
      1.0
    );

    // Subtle flowing watercolor foam highlights inside the channel
    float rippleWave =
      sin(vUv.x * 11.0 - uTime * 1.9 + valueNoise(vec2(vUv.x * 4.0, vUv.y * 6.0)) * 3.0) * 0.5 +
      sin(vUv.y * 14.0 - uTime * 1.1 + vUv.x * 5.0) * 0.5;
    foamMask = smoothstep(0.58, 0.92, rippleWave) * channelMask;
    float texFoam = smoothstep(0.74, 0.92, (tex1.r + tex1.g) * 0.5) * channelMask;
    foamMask = clamp(foamMask * 0.62 + texFoam * 0.52, 0.0, 1.0);
#ifdef CREEK_JUNCTION
    waterShoreLine *= vWaterBlend.x;
    waterInnerLine *= vWaterBlend.x;
    waterBankHatch *= vWaterBlend.x;
#endif
  } else if (uHasMap > 0.5) {
    vec3 texCol = texture2D(uMap, scaledUv).rgb;
    baseCol = uBaseColor * texCol;
  } else {
    // Subtle watercolor wash variation on untextured props using paper cloud + noise
    float mottle = backrunCloud * 0.6 + valueNoise(vWorldPos.xz * 3.2 + vWorldPos.y * 1.8) * 0.4;
    baseCol *= 0.92 + 0.16 * mottle;
  }

  // Recolor green meadow pigment while retaining the texture's ink, paths and creek banks.
  float luma = dot(baseCol, vec3(0.299, 0.587, 0.114));
  vec3 paintedAlbedo = baseCol;
  if (uIsTerrain > 0.5) {
    float meadowMask = smoothstep(0.00, 0.12, baseCol.g - baseCol.r)
                     * smoothstep(0.05, 0.18, baseCol.g - baseCol.b);
    float washStrength = mix(0.56, 0.88, smoothstep(0.24, 0.76, washCloud));
    paintedAlbedo = mix(baseCol, uSeasonGrass * (0.35 + luma), meadowMask * washStrength);
  }

  if (uIsFoliage > 0.5 || uIsBloomCrown > 0.5) {
    paintedAlbedo = mix(baseCol, uSeasonFoliage * (0.34 + luma), 0.76);
  }

  // 2. Organic domain-warped brush-edge noise (skip entirely on always-lit eyes/flames/UI)
  float rawPaint = 0.0;
  float ochreField = 0.0;
  float tealField = 0.0;
  float colorFactor = 1.0;
  float amberBounce = 0.0;
  float wetRipple = 0.0;
  float lobeMid = 0.5;
  float lobeBroad = 0.5;
  float tealLobeField = 0.5;

  if (uAlwaysLit < 0.5) {
    vec2 warpShift = vec2(backrunCloud - 0.5, blotchMask - 0.5) * 1.75;
    float lobeLow  = valueNoise((vWorldPos.xz + warpShift) * vec2(0.50, 0.64) + vec2(1.9, -2.3));
    lobeBroad = valueNoise((vWorldPos.xz - warpShift * 0.48) * vec2(0.32, 0.26) + vec2(-4.1, 2.7));
    lobeMid  = valueNoise((vWorldPos.xz - warpShift * 0.72) * 1.55 + vec2(-3.1, 4.2));
    float edgeNoise = (lobeMid - 0.5) * 0.92
                    + (blotchMask - 0.5) * 0.80
                    + (backrunCloud - 0.5) * 0.52;
    float puddleLobe = (lobeLow - 0.5) * 1.38 + (lobeBroad - 0.5) * 0.95 + (backrunCloud - 0.5) * 0.58;
    float paintFadeWidth = mix(0.82, 1.12, lobeBroad);
    tealLobeField = clamp(
      0.52 + (valueNoise((vWorldPos.xz + vec2(1.6, -0.9)) * 0.46 + warpShift * 0.62) - 0.5) * 1.56
      + (blotchMask - 0.5) * 0.62 - (vWorldPos.x * 0.045),
      0.0,
      1.0
    );

    // 3. Dynamic Hearth/Lantern light pool bloom (single baked fetch on mobile!)
    if (uHasLightMap > 0.5) {
    vec2 lmUv = clamp(vWorldPos.xz / (uLightMapWorldHalf * 2.0) + 0.5, 0.0, 1.0);
    vec4 lm = texture2D(uLightMap, lmUv);
    float lmPaint = lm.r;
    // Domain-warped wet-on-wet puddle offset pushes pigment into irregular painted bays & fingers
    float edgeWindow = smoothstep(0.0, 0.16, lmPaint) * (1.0 - smoothstep(0.76, 1.0, lmPaint));
    float wetWarp = edgeNoise * 0.30 + puddleLobe * mix(0.42, 0.34, uNightFactor);
    rawPaint = clamp(lmPaint + wetWarp * edgeWindow, 0.0, 1.0);
    // Offset bleed fields independently so outer ochre wash & cool teal fringe form natural hand-poured lobes
    vec2 ochreUv = clamp(
      lmUv + vec2(backrunCloud - 0.5, blotchMask - 0.5) * 0.064
           + vec2(lobeLow - 0.5, 0.5 - lobeMid) * 0.032,
      0.0, 1.0
    );
    vec2 tealUv  = clamp(
      lmUv + vec2(blotchMask - 0.5, 0.5 - backrunCloud) * 0.056
           + vec2(0.020, -0.012),
      0.0, 1.0
    );
    float ochreEdge = texture2D(uLightMap, ochreUv).r;
    float tealEdge  = texture2D(uLightMap, tealUv).r;
    // Keep the outer wash connected to the core even when the offset sample
    // shifts its irregular edge away from the unshifted light pool.
    float connectedOchre = max(lmPaint, ochreEdge);
    ochreField = clamp(connectedOchre + (puddleLobe * 0.42 + edgeNoise * 0.24) * smoothstep(0.0, 0.14, connectedOchre), 0.0, 1.0);
    tealField  = clamp(tealEdge  + (edgeNoise * 0.30 - puddleLobe * 0.20) * smoothstep(0.0, 0.14, tealEdge), 0.0, 1.0);

    // Carry terrain pigment into the same irregular field as the outer wash.
    // Otherwise the core reaches bare paper well before the drying edge.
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
      float heightAtten = 1.0 - clamp(abs(vWorldPos.y - uLights[i].y) * 0.12, 0.0, 0.42);
      float flicker =
        0.94 +
        0.045 * sin(uTime * 7.0 + uLights[i].x * 3.1 + uLights[i].z * 2.3) +
        0.025 * sin(uTime * 13.3 + uLights[i].x * 5.7 - uLights[i].z * 4.1);
      amberBounce += inner * inner * heightAtten * flicker * 0.62;
    }
    ochreField = rawPaint;
    tealField = rawPaint;
    colorFactor = smoothstep(mix(0.32, 0.28, uNightFactor), mix(0.84, 0.78, uNightFactor) * paintFadeWidth, rawPaint);
    amberBounce = min(amberBounce, 1.15);
    }
  }

  // Softly fade bloom crowns out when completely unlit so bare ink twigs read cleanly
  float finalAlpha = uAlpha;
  if (uIsBloomCrown > 0.5) {
    float crownReveal = smoothstep(0.08, 0.62, colorFactor);
    finalAlpha *= crownReveal;
    if (finalAlpha < 0.02) discard;
  }

  // Optional radial twilight sweep (edge-inward Dusk / Hearth-outward Dawn)
  float localNight = uNightFactor;
  if (uNightSweep > 0.001) {
    float rDist = length(vWorldPos.xz);
    float sweepEdge = mix(12.5, -1.5, clamp(uNightSweep, 0.0, 1.0));
    float radialMask = smoothstep(sweepEdge - 1.8, sweepEdge + 1.8, rDist);
    localNight = max(uNightFactor, radialMask);
  }

  // 4. Subtle painterly cel/stepped diffuse shading + soft hemisphere fill
  float ndotl = dot(N, L);
  float softStep =
    smoothstep(-0.24, 0.16, ndotl) * 0.55 +
    smoothstep(0.28, 0.72, ndotl) * 0.45;
  float upHemisphere = N.y * 0.5 + 0.5;
  float flatMask = smoothstep(0.38, 0.88, abs(N.y));
  float sideMask = 1.0 - smoothstep(0.50, 0.90, abs(N.y));

  float ndotv = clamp(dot(N, V), 0.0, 1.0);
  float rim = pow(max(1.0 - ndotv, 0.0), 2.75);

  // 5. Crisper dip-pen walnut/graphite diagonal cross-hatching in shaded hills, bark, stones & undersides
  vec2 hatchCoord = (vWorldPos.xz + vec2(vWorldPos.y * 0.48, -vWorldPos.y * 0.40)) * 25.0;
  float h1 = sin((hatchCoord.x * 0.819 + hatchCoord.y * 0.574) + blotchMask * 1.35);
  float h2 = sin((hatchCoord.x * 0.574 - hatchCoord.y * 0.819) - backrunCloud * 1.15);
  float hatchLineA = smoothstep(0.71, 0.92, h1);
  float hatchLineB = smoothstep(0.77, 0.95, h2);
  float undersideMask = clamp((1.0 - N.y) * 0.28, 0.0, 0.22);
  float shadeGate = max(1.0 - smoothstep(0.24, 0.66, ndotl), sideMask * 0.52 + undersideMask);
  float shadowDepth = clamp((1.0 - softStep) * 0.92 + sideMask * 0.26 + undersideMask, 0.0, 1.0) * shadeGate;
  float hatchMask =
    hatchLineA * smoothstep(0.12, 0.68, shadowDepth) +
    hatchLineB * smoothstep(0.42, 0.90, shadowDepth) * 0.58;
  vec3 sketchInk = mix(inkWalnut, inkGraphite, 0.36 * (1.0 - shadowDepth));
  float inkStrength = clamp(uInkBias * 0.85 + 0.04, 0.03, 0.34);

  // Cold-press cotton granulation inside paper tooth valleys (~0.64..1.0 range)
  float toothValley = 1.0 - smoothstep(0.66, 0.98, paperTooth);
  float granulation = toothValley * (0.42 + 0.58 * backrunCloud);

  // 6. Daytime blend (uNightFactor = 0): hand-washed cloudy cotton paper + dip-pen sketch -> lush watercolor
  vec3 parchmentBase = uParchment;
  // Keep the cotton field pale, reserving the cooler wash for modeled shadows.
  vec3 mistyCloudWash = mix(teaStainWash, lavenderWash, smoothstep(0.28, 0.74, washCloud));
  vec3 washedParchment = mix(
    parchmentBase,
    mistyCloudWash,
    0.10 + 0.12 * (1.0 - flatMask) + 0.07 * (1.0 - softStep)
  );
  // Cool lavender-grey shadow valleys on bare paper keep unlit hills, trunks & undersides airy and dimensional
  vec3 sketchPaper = mix(washedParchment, lavenderWash, (1.0 - softStep) * 0.26 + sideMask * 0.16 + undersideMask * 0.20);
  vec3 sketchTarget = mix(sketchPaper, uUnlitTint, uHasUnlitTint * 0.28);
  // On bare terrain, let the paper dominate rather than showing the full
  // contrast of the grass texture; the lit blend brings that detail back.
  float sketchLuma = mix(luma, 0.88, uIsTerrain * 0.84);
  // Crisp graphite contour wash so ridges, bridges, trees & landmarks read clearly as an ink blueprint on bare paper
  vec3 unlitDay = mix(sketchTarget, sketchTarget * (0.72 + 0.28 * sketchLuma), 0.54 + sideMask * 0.28);
  // Water reads as crisp monochrome dip-pen ink linework on untouched bare parchment (zero color wash!)
  if (uIsWater > 0.5) {
    vec3 riverInkCol = mix(inkWalnut, inkGraphite, 0.22);
    float inkMaskUnlit = clamp(
      waterShoreLine * 0.94 +
      waterInnerLine * 0.56 +
      waterBankHatch * 0.56 +
      waterInkCurrentStatic * 0.70,
      0.0,
      0.95
    );
    unlitDay = mix(sketchTarget, riverInkCol, inkMaskUnlit);
  } else {
    // Crisp dip-pen silhouette contour + subtle cross-hatching on unlit 3D forms
    float penBreak = (blotchMask - 0.5) * 0.12 + (backrunCloud - 0.5) * 0.06;
    float penRim = smoothstep(0.45, 0.78, rim + penBreak) * (1.0 - flatMask * 0.50);
    float foliageBoost = mix(1.0, 0.70, uIsFoliage);
    float distantCanopy = mix(1.0, 0.55, smoothstep(6.5, 14.0, length(vWorldPos.xz)) * uIsFoliage);
    float unlitHatchAmt = clamp(hatchMask * (0.46 + uInkBias * 0.90) * foliageBoost, 0.0, 0.46);
    float penLineAmt = clamp(penRim * (uIsFoliage > 0.5 ? 0.38 : 0.36 + uInkBias * 0.48), 0.0, 0.48);
    unlitDay = mix(unlitDay, sketchInk, unlitHatchAmt * distantCanopy);
    unlitDay = mix(unlitDay, inkWalnut, penLineAmt * distantCanopy);
  }

  // Lit watercolor wash: pronounced pigment granulation, wet-on-wet hue separation & bright paper highlights
  vec3 litDay = paintedAlbedo;
  float satLuma = dot(litDay, vec3(0.299, 0.587, 0.114));
  vec3 granulated = mix(vec3(satLuma), litDay, 1.32) * 0.82;
  // Subtle wet-on-wet chromatic bloom inside painted washes:
  // warm golden-ochre pools <-> cool cerulean/olive-teal settling in paper valleys
  vec3 wetOchrePool = vec3(0.84, 0.78, 0.46);
  vec3 wetTealPool  = vec3(0.32, 0.64, 0.66);
  vec3 hueBloom = mix(wetOchrePool, wetTealPool, smoothstep(0.35, 0.78, tealLobeField) * 0.58);
  litDay = mix(litDay, litDay * 0.78 + hueBloom * 0.34, clamp(washCloud * 0.20, 0.0, 0.22));
  litDay = mix(litDay, granulated, granulation * 0.68);
  // Chromatic cool shadow shift toward dusty cerulean-slate/olive rather than pure black
  vec3 coolShadowTint = mix(vec3(0.38, 0.52, 0.58), vec3(0.46, 0.48, 0.46), 0.42);
  vec3 shadowCol = litDay * mix(vec3(0.68), coolShadowTint * 1.36, 0.72);
  litDay = mix(shadowCol, litDay * mix(0.98, 1.09, upHemisphere), softStep);
  // Negative-space highlight: bright raw cotton paper gleams through flat sunlit washes
  float negHighlight = smoothstep(0.42, 0.86, ndotl) * (0.45 + 0.55 * flatMask);
  litDay = mix(litDay, paperBright, negHighlight * 0.26);
  // Delicate ink hatching tucked lightly inside deep watercolor crevices
  litDay = mix(litDay, inkWalnut, clamp(hatchMask * inkStrength * 0.38, 0.0, 0.14));

  // Harmonized hand-drawn bank contour, dried pigment backrun rim & delicate ink current inside color
  if (uIsWater > 0.5) {
    float backrunDist = (waterBankDistWob - (waterShoreEdge - 0.04)) / 0.045;
    float backrunBank = exp(-backrunDist * backrunDist);
#ifdef CREEK_JUNCTION
    backrunBank *= vWaterBlend.x;
#endif
    vec3 bankPigment = mix(vec3(0.18, 0.52, 0.60), inkWalnut, 0.22);
    litDay = mix(litDay, bankPigment, backrunBank * (0.38 + 0.28 * backrunCloud));
    vec3 litRiverInk = mix(inkWalnut, slateInk, 0.48);
    float inkMaskLit = clamp(
      waterShoreLine * 0.62 +
      waterInnerLine * 0.28 +
      waterBankHatch * 0.28 +
      waterInkCurrent * 0.28,
      0.0,
      0.72
    );
    litDay = mix(litDay, litRiverInk, inkMaskLit);
  }

  vec3 dayColor = mix(unlitDay, litDay, colorFactor);

  // 7. Preserve local pigment under moonlight, with a warm wash at each flame.
  vec3 twilight = uTwilight;
  vec3 sumiInk = twilight * 0.56;
  vec3 unlitNight = mix(twilight * (0.86 + 0.42 * sketchLuma), vec3(sketchLuma) * twilight * 1.95, 0.42);
  if (uIsWater > 0.5) {
    vec3 unlitWaterNight = vec3(0.175, 0.215, 0.325); // soft sumi slate creek blending into twilight wash
    float riverNightWave = smoothstep(0.38, 0.80, foamMask);
    unlitNight = mix(twilight, unlitWaterNight, 0.28);
    unlitNight += vec3(0.24, 0.29, 0.44) * riverNightWave * 0.20;
  }
  unlitNight *= mix(0.88, 1.15, upHemisphere * 0.62 + softStep * 0.38);
  // Crisp delicate pale moonlight rim readability on twilight silhouettes (slightly bolder on foliage)
  unlitNight += vec3(0.36, 0.40, 0.56) * rim * (uIsFoliage > 0.5 ? 0.72 : 0.58);
  unlitNight = mix(unlitNight, sumiInk, clamp(hatchMask * (uIsFoliage > 0.5 ? 0.32 : 0.24), 0.0, 0.24));

  vec3 gouacheShade = paintedAlbedo * vec3(0.73, 0.76, 0.84);
  vec3 gouacheLit = paintedAlbedo * vec3(1.02, 0.98, 0.96);
  vec3 litNight = mix(gouacheShade, gouacheLit, softStep);
  float flameCore = smoothstep(0.30, 1.05, amberBounce);
  litNight *= mix(vec3(1.0), vec3(1.12, 1.06, 0.94), flameCore);
  litNight += mix(amberGlow, creamGouache, 0.60) * (0.04 * amberBounce + 0.09 * flameCore);
  litNight += vec3(0.77, 0.76, 0.83) * rim * (0.07 + 0.09 * flameCore);
  litNight = mix(litNight, inkWalnut, min(0.15, hatchMask * inkStrength * 0.42));
  litNight = mix(litNight, litNight * 0.89, granulation * 0.30);

  vec3 nightColor = mix(unlitNight, litNight, colorFactor);
  vec3 finalColor = mix(dayColor, nightColor, localNight);

  // 8. Dual-tier wet-on-wet watercolor bleed & crisp capillary backrun drying rings
  if (uAlwaysLit < 0.5) {
    // Palette anchors inspired by classic hand-painted book watercolor washes:
    // cool cerulean-teal fringe bleeding alongside warm olive-ochre pools onto cream paper
    vec3 bleedOchreWash   = vec3(0.84, 0.80, 0.56); // translucent pale ochre-yellow outer wash
    vec3 bleedOliveWash   = vec3(0.68, 0.75, 0.50); // soft wet olive-green bleed transition
    vec3 bleedTealWash    = vec3(0.28, 0.68, 0.76); // luminous cerulean-turquoise bleed fringe
    vec3 tideOliveRim     = vec3(0.46, 0.49, 0.28); // darker olive-umber capillary drying ring
    vec3 tideTealRim      = vec3(0.11, 0.42, 0.52); // crisp deep teal capillary drying ring
    vec3 tideNightSienna  = vec3(0.68, 0.40, 0.20); // grounded burnt-sienna night edge (no neon glow!)
    vec3 bleedNightTeal   = vec3(0.16, 0.34, 0.44); // moody translucent night teal bleed into indigo

    float pigmentMod = 0.52 + 0.76 * clamp(blotchMask * 0.68 + backrunCloud * 0.46, 0.0, 1.0);
    float granBleed = 0.74 + 0.44 * granulation;

    // --- Tier A: Wide translucent outer ochre/olive bleed wash beyond the core clearing ---
    float outerBleedFill =
      smoothstep(0.05, 0.20, ochreField) *
      (1.0 - smoothstep(0.30, 0.50, rawPaint));
    float outerWashAmt = outerBleedFill * (0.28 + 0.24 * backrunCloud) * granBleed;
    vec3 dayOuterTint = mix(bleedOchreWash, bleedOliveWash, smoothstep(0.14, 0.40, ochreField));
    vec3 nightOuterTint = mix(bleedNightTeal, vec3(0.36, 0.28, 0.38), backrunCloud * 0.5);
    finalColor = mix(
      finalColor,
      mix(dayOuterTint, nightOuterTint, localNight) * mix(0.95, 1.0, 1.0 - granulation * 0.18),
      clamp(outerWashAmt * mix(0.92, 0.52, localNight), 0.0, 0.58)
    );

    // --- Tier B: Asymmetric cerulean-turquoise wet-on-wet fringe along shadow/cool lobes ---
    float tealMask = smoothstep(0.38, 0.78, tealLobeField);
    float tealBand =
      smoothstep(0.10, 0.24, tealField) *
      (1.0 - smoothstep(0.32, 0.52, rawPaint)) *
      tealMask;
    float tealWashAmt = tealBand * (0.34 + 0.28 * blotchMask) * granBleed;
    finalColor = mix(
      finalColor,
      mix(bleedTealWash, bleedNightTeal * 1.18, localNight),
      clamp(tealWashAmt * mix(0.84, 0.58, localNight), 0.0, 0.56)
    );

    // Broken, soft pigment deposits at the edge of the wash.
    float edgeDeposits = smoothstep(0.40, 0.68, lobeMid * 0.65 + lobeBroad * 0.35);
    float outerLip = (ochreField - 0.095) / (0.028 + 0.018 * blotchMask);
    float outerTideLine = exp(-outerLip * outerLip) * (1.0 - smoothstep(0.28, 0.48, rawPaint));
    float tideTerrainW = mix(0.55, 1.0, flatMask);
    finalColor = mix(
      finalColor,
      mix(tideOliveRim, mix(bleedNightTeal * 0.72, tideNightSienna * 0.85, 0.42), localNight),
      clamp(outerTideLine * edgeDeposits * pigmentMod * tideTerrainW * mix(0.28, 0.22, localNight), 0.0, 0.38)
    );

    // --- Teal capillary drying tide-line (crisp turquoise-indigo rim on cool bleed lobes) ---
    float tealLip = (tealField - 0.145) / (0.025 + 0.016 * backrunCloud);
    float tealTideLine = exp(-tealLip * tealLip) * tealMask * (1.0 - smoothstep(0.34, 0.54, rawPaint));
    finalColor = mix(
      finalColor,
      mix(tideTealRim, vec3(0.09, 0.28, 0.42), localNight),
      clamp(tealTideLine * edgeDeposits * pigmentMod * tideTerrainW * mix(0.32, 0.25, localNight), 0.0, 0.40)
    );

    // --- Inner capillary backrun ring hugging the core saturated clearing edge ---
    float innerLip = (rawPaint - 0.34) / (0.028 + 0.018 * blotchMask);
    float innerTideLine = exp(-innerLip * innerLip);
    vec3 baseDeepSat = mix(vec3(luma), baseCol, 1.42) * 0.66;
    vec3 dayInnerPigment = mix(russetEdge * 0.88, mix(baseDeepSat, tideOliveRim, 0.42), 0.56);
    vec3 nightInnerPigment = mix(tideNightSienna, vec3(0.86, 0.54, 0.24), 0.34);
    vec3 innerRimCol = mix(dayInnerPigment, nightInnerPigment, localNight);
    finalColor = mix(
      finalColor,
      innerRimCol,
      clamp(innerTideLine * pigmentMod * mix(0.38, 1.0, flatMask) * mix(0.28, 0.36, localNight), 0.0, 0.52)
    );
  }

  // 9. Transient shimmering wet-bloom ripple ring (from LightMap B channel)
  if (wetRipple > 0.004) {
    float shimmer = 0.80 + 0.20 * sin(uTime * 10.0 + vWorldPos.x * 8.0 + vWorldPos.z * 7.0 + blotchMask * 4.0);
    float rStrength = clamp(wetRipple * (0.75 + 0.35 * blotchMask) * shimmer, 0.0, 1.0);
    vec3 dayRippleCol = mix(vec3(0.96, 0.72, 0.42), paperBright, 0.52);
    vec3 nightRippleCol = mix(amberGlow, creamGouache, 0.55);
    vec3 rippleCol = mix(dayRippleCol, nightRippleCol, localNight);
    finalColor = mix(finalColor, rippleCol, rStrength * mix(0.46, 0.58, localNight));
    finalColor += rippleCol * rStrength * mix(0.08, 0.18, localNight);
  }

  // 10. Animated water foam crests, amber night sparkle & soft feathered ink-bank alpha
  if (uIsWater > 0.5) {
    vec3 dayFoam = mix(vec3(0.88, 0.87, 0.85), paperBright, colorFactor);
    vec3 nightFoam = mix(vec3(0.38, 0.47, 0.62), creamGouache, colorFactor);
    vec3 foamCol = mix(dayFoam, nightFoam, localNight);
    finalColor = mix(finalColor, foamCol, foamMask * colorFactor * (0.34 + 0.20 * localNight));
    float sparkle = pow(foamMask, 3.0) * (0.5 + 0.5 * sin(uTime * 5.2 + vWorldPos.x * 11.0 - vWorldPos.z * 9.0));
    finalColor += amberGlow * sparkle * amberBounce * localNight * 0.56;

    // Where unlit (colorFactor = 0), keep the water background clean so pure static ink
    // lines sit directly on the parchment canvas, while painted banks bleed cerulean/ochre pigment!
    float inkCurrentAlpha = mix(waterInkCurrentStatic, waterInkCurrent, smoothstep(0.05, 0.45, colorFactor));
    float inkAlphaBoost = clamp(waterShoreLine * 0.96 + waterBankHatch * 0.74 + waterInnerLine * 0.62 + inkCurrentAlpha * 0.66, 0.0, 1.0);
    float washAlpha = waterBankMask * colorFactor * mix(0.72, 0.94, waterDepthT);

    // Subtle translucent cerulean-teal & ochre watercolor bleed overflowing past the creek ink line
    float paintReach = smoothstep(0.06, 0.36, max(rawPaint, max(ochreField, tealField)));
    float bankBleedZone =
      smoothstep(waterShoreEdge - 0.02, waterShoreEdge + 0.03, waterBankDistWob) *
      (1.0 - smoothstep(waterShoreEdge + 0.07, 0.985, waterBankDistWob)) *
      paintReach;
    float bankBleedRimDist = (waterBankDistWob - (waterShoreEdge + 0.085)) / 0.020;
    float bankBleedRim = exp(-bankBleedRimDist * bankBleedRimDist) * (0.45 + 0.55 * blotchMask) * paintReach;
#ifdef CREEK_JUNCTION
    bankBleedZone *= vWaterBlend.x;
    bankBleedRim *= vWaterBlend.x;
#endif
    vec3 bankBleedCol = mix(vec3(0.28, 0.66, 0.74), vec3(0.76, 0.78, 0.52), smoothstep(waterShoreEdge + 0.04, 0.96, waterBankDistWob) * (0.45 + 0.55 * backrunCloud));
    vec3 bankBleedNight = mix(vec3(0.18, 0.36, 0.48), vec3(0.24, 0.28, 0.42), backrunCloud);
    float bleedAmt = clamp(bankBleedZone * (0.34 + 0.26 * blotchMask) + bankBleedRim * 0.28, 0.0, 0.52);
    finalColor = mix(finalColor, mix(bankBleedCol, bankBleedNight, localNight), bleedAmt * mix(0.78, 0.46, localNight));
    finalColor = mix(finalColor, mix(vec3(0.14, 0.44, 0.54), vec3(0.12, 0.28, 0.40), localNight), bankBleedRim * 0.42);
    float bleedAlpha = bankBleedZone * mix(0.42, 0.28, localNight) + bankBleedRim * mix(0.32, 0.20, localNight);

    finalAlpha = clamp(max(max(washAlpha, bleedAlpha), inkAlphaBoost * (1.0 - 0.18 * localNight)), 0.0, 1.0) * uAlpha;
#ifdef CREEK_JUNCTION
    finalAlpha *= vWaterBlend.y;
#endif
    if (finalAlpha < 0.015) discard;
  }

  // 11. High-contrast deep sumi-charcoal/plum ink treatment for enemy raiders
  if (uIsEnemy > 0.5) {
    vec3 enemyDark = vec3(0.1176, 0.0902, 0.1490); // #1E1726 crisp sumi-charcoal
    vec3 enemyPlum = vec3(0.3020, 0.2118, 0.3804); // #4D3661 rich plum ink
    vec3 enemyBody = mix(enemyDark, mix(baseCol, enemyPlum, 0.46), 0.34 + 0.26 * softStep);
    finalColor = mix(enemyBody, enemyBody * 1.12 + amberGlow * 0.07 * amberBounce, colorFactor * 0.48);
    // Crisp pale silhouette rim pops cleanly over both bright cotton paper & dark twilight sumi
    vec3 enemyRim = mix(vec3(0.95, 0.90, 0.93), vec3(0.98, 0.88, 0.92), localNight);
    finalColor += enemyRim * rim * 0.52;
  }

  // 12. Emissive lanterns / embers / glowing eyes stay luminous day & night
  if (uEmissiveStrength > 0.001) {
    float eFlicker = 1.0 + 0.08 * sin(uTime * 8.4 + vWorldPos.x * 4.2 + vWorldPos.z * 3.7);
    float nightBoost = mix(1.0, 1.40, localNight);
    finalColor += uEmissive * uEmissiveStrength * eFlicker * nightBoost;
  }

  // 13. Seamless radial dissolve into softly hand-washed cloudy watercolor margin (day) or sumi twilight (night)
  float distFade = smoothstep(9.5, 19.5, length(vWorldPos.xz));
  vec3 dayMarginWash = mix(teaStainWash, lavenderWash, smoothstep(0.28, 0.78, washCloud));
  vec3 dayPage = mix(uParchment, dayMarginWash, 0.13);
  vec3 nightPage = mix(uTwilight * 0.66, uTwilight * 0.84, smoothstep(0.24, 0.80, washCloud));
  vec3 pageFadeCol = mix(dayPage, nightPage, localNight);
  finalColor = mix(finalColor, pageFadeCol, distFade);

  // 14. Tactile cold-press cotton tooth, subtle linen weave & organic fibers/foxing
  //     APPLIED AFTER distFade so the ENTIRE viewport (even far outer corners!) reads as real paper/canvas.
  float toothDelta = paperTooth - 0.84; // centered ~0.0 (3-sample blend gives smooth cotton variance)
  float paintPresence = colorFactor * (1.0 - distFade);
  float toothStrength = mix(mix(0.24, 1.10, paintPresence), 0.54, localNight);
  float toothMult = clamp(1.0 + toothDelta * toothStrength, 0.80, 1.12);
  // Subtle warm cotton dimple tint inside deeper paper valleys (daytime)
  float valleyWarmth = clamp(-toothDelta * 2.2, 0.0, 0.30) * (1.0 - localNight) * mix(0.25, 1.0, paintPresence);
  vec3 toothTint = mix(vec3(1.0), vec3(0.95, 0.91, 0.84), valleyWarmth);
  // Organic cotton fibers & faint sepia foxing specks anchored around neutral paper brightness
  float fiberDip = clamp((0.95 - paperFiber) * 0.62, 0.0, 0.24);
  float fiberMult = 1.0 - fiberDip * mix(mix(0.19, 0.65, paintPresence), 0.32, localNight);
  finalColor = finalColor * toothTint * toothMult * fiberMult;
  // Gentle moonlight tooth highlight keeps woven cotton texture softly readable across dark twilight sumi
  finalColor += vec3(0.055, 0.062, 0.095) * toothDelta * localNight;

  // =========================================================================
  // 15. AAA Physically Based Rendering Upgrade (Linear HDR Space)
  //     - Tangent-space normal mapping (matched procedural maps + animated water waves)
  //     - Roughness/metalness calibrated Cook-Torrance GGX specular BRDF
  //     - HDRI Image-Based Lighting (diffuse irradiance + Fresnel reflections)
  //     - 9-tap soft PCF directional contact shadows + ground seam AO
  //     - Foliage subsurface scattering & atmospheric aerial perspective
  // =========================================================================

  // Surface normal perturbation via matched procedural normal map or animated water waves
  vec3 pbrN = N;
  float roughness = clamp(uRoughness, 0.045, 0.98);
  float metalness = clamp(uMetalness, 0.0, 1.0);

  if (uIsWater > 0.5) {
    // Crisp animated dual-scroll water wave normal perturbation
    vec2 wn1 = vec2(vUv.x * 1.4 - uTime * 0.12, vUv.y * 1.3 + sin(uTime * 0.5 + vUv.x * 2.5) * 0.06);
    vec2 wn2 = vec2(vUv.x * 2.3 + uTime * 0.07, vUv.y * 2.1 - uTime * 0.05);
    vec3 wMap1 = uHasNormalMap > 0.5 ? texture2D(uNormalMap, wn1).rgb * 2.0 - 1.0 : vec3(0.0, 0.0, 1.0);
    vec3 wMap2 = uHasNormalMap > 0.5 ? texture2D(uNormalMap, wn2).rgb * 2.0 - 1.0 : vec3(0.0, 0.0, 1.0);
    vec3 waterN = normalize(vec3((wMap1.xy + wMap2.xy) * 0.5, 1.0));
    float ripStr = mix(0.25, 0.85, colorFactor);
    pbrN = perturbNormal(N, vWorldPos, vUv, waterN, ripStr);
    roughness = mix(0.32, 0.055, colorFactor);
  } else if (uHasNormalMap > 0.5) {
    vec3 mapN = texture2D(uNormalMap, scaledUv).rgb * 2.0 - 1.0;
    float normAmt = uNormalScale * mix(0.45, 1.0, colorFactor);
    pbrN = perturbNormal(N, vWorldPos, scaledUv, mapN, normAmt);
    if (uHasRoughnessMap > 0.5) {
      float rTex = texture2D(uRoughnessMap, scaledUv).r;
      roughness = clamp(mix(roughness, rTex, 0.82), 0.06, 0.98);
    }
  } else if (uIsFoliage < 0.5 && dot(vWorldPos.xz, vWorldPos.xz) < 81.0) {
    // Subtle micro-tooth normal relief on close untextured props/critters/roofs
    vec3 toothBump = vec3(
      (valueNoise(vWorldPos.xz * 18.0 + 1.3) - 0.5) * 0.28,
      (valueNoise(vWorldPos.xz * 18.0 - 2.7) - 0.5) * 0.28,
      1.0
    );
    pbrN = normalize(pbrN + toothBump * 0.14 * mix(0.4, 1.0, colorFactor));
  }

  // Illuminated Field-Journal Gouache: subtle top-to-bottom pigment pooling
  // (sunlit cream paper peeks through high edges; dusty umber/plum settles near bases)
  float verticalWash = smoothstep(0.02, 0.62, vWorldPos.y);
  vec3 basePoolTint = mix(vec3(0.84, 0.78, 0.74), vec3(1.06, 1.03, 0.96), verticalWash);
  if (uIsWater < 0.5 && uAlwaysLit < 0.5) {
    float gouachePoolAmt = mix(0.28, 0.16, localNight) * (1.0 - distFade * 0.65);
    finalColor = mix(finalColor, finalColor * basePoolTint, gouachePoolAmt);
    // Gentle matte highlight wash on upward-facing painted planes
    float topWash = smoothstep(0.45, 0.95, N.y) * colorFactor * (1.0 - localNight * 0.55);
    finalColor = mix(finalColor, paperBright, topWash * 0.08);
  }

  // Convert stylized sRGB albedo base to Linear HDR space for physically accurate shading
  vec3 albedoLin = srgbToLinear(clamp(finalColor, 0.0, 1.0));
  vec3 F0 = mix(vec3(0.04), albedoLin, metalness);

  // Soft 9-tap PCF directional contact shadow (cast cleanly on both lit watercolor & bare parchment!)
  float shadowVis = 1.0;
  if (uAlwaysLit < 0.5 && uIsWater < 0.5) {
    shadowVis = sampleShadowPCF(N, L);
  }

  // Ground-contact AO darkening where trunks, walls, rocks, bridges & critters meet terrain
  float seamAo = 1.0;
  if (uAlwaysLit < 0.5 && uIsWater < 0.5 && uIsFoliage < 0.5) {
    float nearGround = 1.0 - smoothstep(0.04, 0.34, vWorldPos.y);
    seamAo = mix(1.0, 0.82, nearGround * sideMask * (1.0 - localNight * 0.35));
  }

  // Direct Key Light (Golden-hour Sun in Day / Silver Crescent Moon in Night)
  float pbrNdotL = max(dot(pbrN, L), 0.0);
  float pbrNdotV = max(dot(pbrN, V), 0.001);
  vec3 H = normalize(L + V);
  float pbrNdotH = max(dot(pbrN, H), 0.0);
  float pbrVdotH = max(dot(V, H), 0.0);

  vec3 dayKeyRadiance   = vec3(1.28, 1.18, 1.02); // Soft golden storybook sunlight
  vec3 nightKeyRadiance = vec3(0.30, 0.33, 0.48); // Muted silver-lavender moonlight
  vec3 keyRadiance = mix(dayKeyRadiance, nightKeyRadiance, localNight);

  // Cook-Torrance GGX specular BRDF for key light
  float D = distributionGGX(pbrNdotH, roughness);
  float G = geometrySmith(pbrNdotV, pbrNdotL, roughness);
  vec3 F = fresnelSchlick(pbrVdotH, F0);
  vec3 keySpec = (D * G * F) / max(4.0 * pbrNdotV * pbrNdotL, 0.001);
  float keySpecAtten = mix(0.18, 0.85, colorFactor);

  // Grounded diorama shadows inside the painted pool; faint pencil-wash shadow outside on bare parchment!
  float shadowInPaint = mix(0.24, 1.0, colorFactor);
  float shadowStrength = mix(0.46, 0.32, localNight) * shadowInPaint;
  vec3 dayShadowWash = vec3(0.56, 0.50, 0.44);   // Warm sepia-umber shadow tint
  vec3 nightShadowWash = vec3(0.32, 0.30, 0.42); // Soft plum-indigo shadow tint
  vec3 shadowTintCol = mix(dayShadowWash, nightShadowWash, localNight);
  vec3 shadowMul = mix(mix(vec3(1.0), shadowTintCol, shadowStrength), vec3(1.0), shadowVis) * seamAo;

  // Base diffuse + HDRI Image-Based Lighting (IBL)
  vec3 litHdr = albedoLin * shadowMul;
  if (uHasEnvMap > 0.5) {
    // Single-tap diffuse HDRI bounce saves 10+ equirectangular texture fetches per pixel
    vec3 envIrrad = sampleEnvSingle(pbrN, localNight);
    vec3 kS = fresnelSchlickRoughness(pbrNdotV, F0, roughness);
    vec3 kD = (1.0 - kS) * (1.0 - metalness);

    // Subtle colored HDRI sky/ground bounce enriches shadow tones without bleaching paper
    float iblDiffAmt = mix(0.18, 0.24, localNight) * (1.0 - distFade * 0.70);
    litHdr = mix(litHdr, litHdr * (0.80 + envIrrad * 0.62), iblDiffAmt * (0.5 + 0.5 * kD.r));

    // Specular HDRI reflection lobe: skip multi-tap fetch on matte non-metallic dry surfaces
    // where contribution (<0.003) is invisible!
    if (uIsWater > 0.5) {
      vec3 R = reflect(-V, pbrN);
      vec3 envPrefilt = sampleEnvRadiance(R, roughness, localNight);
      float wFresnel = fresnelSchlick(pbrNdotV, vec3(0.035)).r;
      vec3 skyRefl = envPrefilt * mix(0.60, 0.88, localNight);
      litHdr = mix(litHdr, skyRefl, clamp((0.08 + wFresnel * 0.42) * colorFactor, 0.0, 0.46));
      vec3 lanternRefl = srgbToLinear(amberGlow) * amberBounce * (0.65 + 0.35 * sin(uTime * 6.0 + vWorldPos.x * 9.0 + pbrN.x * 12.0));
      litHdr += lanternRefl * (0.17 + 0.17 * localNight) * (0.40 + wFresnel);
    } else if (metalness > 0.15) {
      vec3 R = reflect(-V, pbrN);
      vec3 envPrefilt = sampleEnvRadiance(R, roughness, localNight);
      float reflBoost = mix(0.06, 0.85, metalness) * mix(0.18, 0.88, colorFactor);
      litHdr += envPrefilt * kS * reflBoost * mix(0.60, 1.0, shadowVis);
    }
  }

  // Matte paper on wood/stone/thatch; real glint only on water, brass/steel & hearth magic
  float specScale = uIsWater > 0.5 ? 2.1 * colorFactor : mix(0.06, 1.02, metalness) * keySpecAtten;
  litHdr += keySpec * keyRadiance * pbrNdotL * shadowVis * specScale;

  // Dynamic point-light GGX specular sheen from nearest warm Hearth / Lanterns
  if (uLightCount > 0 && (metalness > 0.25 || uIsWater > 0.5 || roughness < 0.52)) {
    vec3 lanternSpecCol = vec3(1.38, 1.04, 0.72) * mix(0.42, 0.68, localNight);
    float sheen = pow(max(pbrNdotV, 0.0), mix(16.0, 3.5, roughness));
    litHdr += lanternSpecCol * amberBounce * sheen * (uIsWater > 0.5 ? 0.65 : metalness * 0.55);
  }

  // Warm golden-green subsurface scattering (SSS) through backlit tree canopies & bushes
  if ((uIsFoliage > 0.5 || uIsBloomCrown > 0.5) && colorFactor > 0.05) {
    vec3 backDir = normalize(L + pbrN * 0.35);
    float sss = pow(clamp(dot(V, -backDir), 0.0, 1.0), 3.0) * (1.0 - localNight * 0.72);
    vec3 sssTint = vec3(0.88, 1.02, 0.38);
    litHdr += albedoLin * sssTint * sss * 0.45 * colorFactor;
  }

  // HDR Emissive boost keeps lantern glass & hearth flame luminous without blowing out thatch
  if (uEmissiveStrength > 0.001) {
    float eFlicker = 1.0 + 0.08 * sin(uTime * 8.4 + vWorldPos.x * 4.2 + vWorldPos.z * 3.7);
    vec3 emLin = srgbToLinear(uEmissive);
    litHdr += emLin * uEmissiveStrength * eFlicker * mix(1.08, 1.48, localNight);
  }

  // Gentle World-space Atmospheric Depth / Aerial Perspective (preserves outer dip-pen ink!)
  float worldRadius = length(vWorldPos.xz);
  float distFog = smoothstep(9.0, 23.0, worldRadius);
  float heightMist = (1.0 - smoothstep(-0.35, 1.25, vWorldPos.y)) * 0.14 * smoothstep(8.0, 18.0, worldRadius);
  float fogFactor = clamp(distFog * mix(0.22, 0.32, localNight) + heightMist, 0.0, 0.38);
  vec3 dayAtmoColor   = srgbToLinear(vec3(0.94, 0.90, 0.82));
  vec3 nightAtmoColor = srgbToLinear(vec3(0.15, 0.15, 0.23));
  litHdr = mix(litHdr, mix(dayAtmoColor, nightAtmoColor, localNight), fogFactor);

  // Clean warm ivory hit flash on damage
  vec3 flashLin = srgbToLinear(vec3(1.0, 0.96, 0.87));
  litHdr = mix(litHdr, flashLin * 1.4, clamp(uFlash, 0.0, 1.0));

  // Output linear HDR radiance (PostProcessPipeline applies ACES Filmic + Linear->sRGB!)
  gl_FragColor = vec4(max(vec3(0.0), litHdr), finalAlpha);
}
`;

/** Build a Hearthlight painterly PBR ShaderMaterial bound to the shared global uniforms. */
export function createHearthlightMaterial(
  shared: HearthlightUniforms,
  opts: HearthlightMaterialOptions
): THREE.ShaderMaterial {
  const alpha = opts.alpha ?? 1.0;
  const isTransparent = alpha < 0.999;

  // Automatically resolve matched procedural Normal & Roughness PBR maps
  const pbrMaps = getPbrMapsForTexture(opts.map);

  // Smartly infer physical metalness & roughness across every object in the scene
  // (brass/gold/bronze/steel trim automatically gleam with HDRI Fresnel reflections!)
  const baseSrgb = toSrgbColor(opts.color);
  const maxC = Math.max(baseSrgb.r, baseSrgb.g, baseSrgb.b);
  const minC = Math.min(baseSrgb.r, baseSrgb.g, baseSrgb.b);
  const sat = maxC > 0.01 ? (maxC - minC) / maxC : 0;
  const isGoldBrassHue =
    baseSrgb.r > 0.62 && baseSrgb.g > 0.45 && baseSrgb.b < 0.45 && sat > 0.35;
  const isSteelSilver =
    !opts.map && maxC > 0.68 && sat < 0.14 && !opts.isFoliage && !opts.isBloomCrown;

  const autoMetalness =
    opts.metalness ??
    (opts.isWater || opts.isFoliage || opts.isBloomCrown || opts.isEnemy
      ? 0.0
      : isGoldBrassHue
        ? 0.78
        : isSteelSilver
          ? 0.68
          : 0.0);

  const autoRoughness =
    opts.roughness ??
    (opts.isWater
      ? 0.06
      : autoMetalness > 0.5
        ? 0.26
        : opts.isFoliage || opts.isBloomCrown
          ? 0.64
          : opts.map
            ? 0.72
            : 0.76);

  const mat = new THREE.ShaderMaterial({
    uniforms: {
      // Shared references (updated once per frame by DioramaEngine)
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
      uSeasonFoliage: shared.uSeasonFoliage,
      // AAA HDRI / IBL & Shadow Map references
      uEnvMapDay: shared.uEnvMapDay,
      uEnvMapNight: shared.uEnvMapNight,
      uHasEnvMap: shared.uHasEnvMap,
      uShadowMap: shared.uShadowMap,
      uShadowMatrix: shared.uShadowMatrix,
      uShadowTexelSize: shared.uShadowTexelSize,
      uHasShadowMap: shared.uHasShadowMap,
      // Per-material parameters
      uBaseColor: { value: baseSrgb },
      uMap: { value: opts.map ?? null },
      uHasMap: { value: opts.map ? 1.0 : 0.0 },
      uNormalMap: { value: pbrMaps?.normalMap ?? null },
      uHasNormalMap: { value: pbrMaps ? 1.0 : 0.0 },
      uRoughnessMap: { value: pbrMaps?.roughnessMap ?? null },
      uHasRoughnessMap: { value: pbrMaps ? 1.0 : 0.0 },
      uNormalScale: { value: opts.normalScale ?? (pbrMaps ? Math.min(0.42, pbrMaps.normalStrength * 0.14) : 0.24) },
      uRoughness: { value: autoRoughness },
      uMetalness: { value: autoMetalness },
      uUvScale: { value: new THREE.Vector2(opts.uvScale?.[0] ?? 1.0, opts.uvScale?.[1] ?? 1.0) },
      uEmissive: { value: toSrgbColor(opts.emissive ?? 0x000000) },
      uEmissiveStrength: { value: opts.emissiveStrength ?? 0.0 },
      uIsEnemy: { value: opts.isEnemy ? 1.0 : 0.0 },
      uIsWater: { value: opts.isWater ? 1.0 : 0.0 },
      uIsTerrain: { value: opts.isTerrain ? 1.0 : 0.0 },
      uIsFoliage: { value: opts.isFoliage ? 1.0 : 0.0 },
      uIsBloomCrown: { value: opts.isBloomCrown ? 1.0 : 0.0 },
      uAlpha: { value: alpha },
      uAlwaysLit: { value: opts.alwaysLit ? 1.0 : 0.0 },
      uUnlitTint: { value: toSrgbColor(opts.unlitTint ?? PALETTE.parchment) },
      uHasUnlitTint: { value: opts.unlitTint !== undefined ? 1.0 : 0.0 },
      uInkBias: { value: opts.inkBias ?? 0.1 },
      uFlash: { value: 0.0 },
    },
    vertexShader: VERTEX_SHADER,
    fragmentShader: FRAGMENT_SHADER,
    transparent: isTransparent,
    depthWrite: !isTransparent && opts.isWater !== true,
    side: opts.doubleSided ? THREE.DoubleSide : THREE.FrontSide,
  });
  return mat;
}

// ---------------------------------------------------------------------------
// Ink outlines (BackSide inverted hull) & architectural crease lines
// ---------------------------------------------------------------------------

const OUTLINE_VERTEX_SHADER = /* glsl */ `
uniform float uThickness;
uniform float uTime;
uniform float uIsFoliage;

varying float vWorldDist;
varying vec3 vWorldPos;

void main() {
  mat4 instModel = modelMatrix;
  vec3 instNormal = normal;
#ifdef USE_INSTANCING
  instModel = modelMatrix * instanceMatrix;
  instNormal = mat3(instanceMatrix) * normal;
#endif
  vec3 pos = position;
  vec4 baseWorld = instModel * vec4(pos, 1.0);

  // Keep ink outline locked in exact sync with the gentle foliage breeze sway in VERTEX_SHADER.
  if (uIsFoliage > 0.5) {
    float heightMask = smoothstep(0.08, 1.35, pos.y) * 0.65;
    float phase = baseWorld.x * 0.34 + baseWorld.z * 0.27;
    float gust = sin(uTime * 1.15 + phase) * 0.72 + sin(uTime * 1.95 + phase * 1.3) * 0.28;
    pos.x += gust * 0.016 * heightMask;
    pos.z += cos(uTime * 0.95 + phase * 1.1) * 0.011 * heightMask;
    pos.y += sin(uTime * 1.45 + phase * 0.7) * 0.003 * heightMask;
  }

  vec4 worldPos = instModel * vec4(pos, 1.0);
  vWorldPos = worldPos.xyz;
  vWorldDist = length(worldPos.xz);

  // Subtle dip-pen nib thickness wobble (+/- 10%) so borders stay even and crisp.
  float wobble =
    sin(position.x * 11.3 + position.y * 9.7 + worldPos.z * 5.1) * 0.065 +
    cos(position.z * 13.1 - position.y * 7.9 + worldPos.x * 4.3) * 0.035;
  float nibWeight = 1.0 + clamp(wobble, -0.10, 0.10);

  // View-space normal extrusion avoids distortion on non-uniformly scaled meshes.
  vec4 mvPosition = viewMatrix * worldPos;
  vec3 mvNormal = normalize(normalMatrix * instNormal);
  float distScale = clamp(-mvPosition.z / 20.0, 0.72, 1.22);
  mvPosition.xyz += mvNormal * (uThickness * distScale * nibWeight);
  gl_Position = projectionMatrix * mvPosition;
}
`;

const OUTLINE_FRAGMENT_SHADER = /* glsl */ `
uniform vec3 uColor;

varying float vWorldDist;
varying vec3 vWorldPos;

void main() {
  // Soft hand-drawn sepia-graphite variation: ink lifts warmer & gentler like fine watercolor pencil
  float nibPressure =
    sin(vWorldPos.x * 17.3 + vWorldPos.z * 13.7 + vWorldPos.y * 9.1) * 0.5 +
    cos(vWorldPos.x * 7.1 - vWorldPos.z * 19.3) * 0.5;
  vec3 warmSepiaLift = vec3(0.54, 0.46, 0.39);
  vec3 col = mix(uColor, warmSepiaLift, 0.18 + smoothstep(0.20, 0.92, nibPressure) * 0.36);

  // Softly shift walnut ink toward sepia-graphite with distance
  vec3 graphiteUmber = vec3(0.42, 0.36, 0.32);
  float distLift = smoothstep(5.5, 16.5, vWorldDist);
  col = mix(col, graphiteUmber, distLift * 0.48);
  // Output linear HDR space to match the ACES Filmic post-processing pipeline
  gl_FragColor = vec4(pow(max(col, vec3(0.0)), vec3(2.2)), 1.0);
}
`;

const outlineMaterialCache = new Map<string, THREE.ShaderMaterial>();
const foliageOutlineCache = new WeakMap<object, Map<string, THREE.ShaderMaterial>>();

export interface InkOutlineOptions {
  isFoliage?: boolean;
  shared?: HearthlightUniforms;
}

/** Create (or reuse cached) BackSide inverted-hull ink outline ShaderMaterial. */
export function createInkOutlineMaterial(
  thickness = 0.022,
  color: string | number = PALETTE.inkBrown,
  opts?: InkOutlineOptions
): THREE.ShaderMaterial {
  const srgb = toSrgbColor(color);
  const isFoliage = Boolean(opts?.isFoliage && opts?.shared);
  const key = `${thickness.toFixed(4)}|${srgb.r.toFixed(3)},${srgb.g.toFixed(3)},${srgb.b.toFixed(3)}|${isFoliage ? 'F' : 'S'}`;

  let cache = outlineMaterialCache;
  if (isFoliage && opts?.shared) {
    let scoped = foliageOutlineCache.get(opts.shared.uTime);
    if (!scoped) {
      scoped = new Map<string, THREE.ShaderMaterial>();
      foliageOutlineCache.set(opts.shared.uTime, scoped);
    }
    cache = scoped;
  }

  const cached = cache.get(key);
  if (cached) return cached;

  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uThickness: { value: thickness },
      uColor: { value: srgb },
      uTime: opts?.shared ? opts.shared.uTime : { value: 0.0 },
      uIsFoliage: { value: isFoliage ? 1.0 : 0.0 },
    },
    vertexShader: OUTLINE_VERTEX_SHADER,
    fragmentShader: OUTLINE_FRAGMENT_SHADER,
    side: THREE.BackSide,
    depthWrite: true,
  });
  mat.userData.isOutlineShared = true;
  cache.set(key, mat);
  return mat;
}

/**
 * Attach a matching BackSide ink outline child mesh with raycasting disabled.
 * Marks geometry & outline material as shared so `disposeObject3D()` stays safe.
 */
export function addInkOutline(
  mesh: THREE.Mesh,
  thickness = 0.022,
  color: string | number = PALETTE.inkBrown,
  opts?: InkOutlineOptions
): THREE.Mesh {
  const outlineMat = createInkOutlineMaterial(thickness, color, opts);
  const outline = new THREE.Mesh(mesh.geometry, outlineMat);
  outline.name = 'ink_outline';
  outline.raycast = () => {};
  outline.userData.sharedGeometry = true;
  outline.userData.isOutlineShared = true;
  outline.castShadow = false;
  outline.receiveShadow = false;
  mesh.add(outline);
  return outline;
}

/** Crisp hand-inked architectural crease lines for tiles, roofs & timber bridges. */
export function createFlatInkEdges(
  geometry: THREE.BufferGeometry,
  thresholdAngle = 28,
  color: string | number = PALETTE.inkBrown,
  opacity = 0.72
): THREE.LineSegments {
  const edges = new THREE.EdgesGeometry(geometry, thresholdAngle);
  // LineBasicMaterial is a built-in material governed by Three.js ColorManagement,
  // so standard THREE.Color(color) renders at the exact intended hex.
  const lineMat = new THREE.LineBasicMaterial({
    color: new THREE.Color(color),
    transparent: opacity < 0.999,
    opacity,
  });
  const segs = new THREE.LineSegments(edges, lineMat);
  segs.name = 'ink_edges';
  segs.raycast = () => {};
  return segs;
}

/** Dispose all cached shared ink outline materials (call on full engine teardown). */
export function disposeOutlineMaterials(): void {
  for (const mat of outlineMaterialCache.values()) {
    mat.dispose();
  }
  outlineMaterialCache.clear();
}
