import * as THREE from 'three';
import { MAX_LIGHTS, PALETTE, SEASON_THEMES } from '../../game/constants';
import type { SeasonTheme } from '../../game/types';
import { LIGHTMAP_WORLD_HALF } from '../lightmap';
import { getPbrMapsForTexture, getParchmentGrainTexture, getUnitWashTexture } from '../textures';

/**
 * Color-space note:
 * The game's custom ShaderMaterials operate directly in perceptual sRGB space
 * (matching `textures.ts` which uses `THREE.NoColorSpace`) and output straight to
 * `gl_FragColor` without `<colorspace_fragment>` or `<tonemapping_fragment>`.
 *
 * `toSrgbColor()` parses hex strings/numbers directly without Three.js r170's
 * automatic sRGB->linear conversion, guaranteeing exact palette hex accuracy
 * regardless of renderer toneMapping or ColorManagement settings.
 */

export interface PainterlyUniforms {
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
  uUnitWashMap: { value: THREE.Texture };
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

export interface PainterlyMaterialOptions {
  color: string | number;
  map?: THREE.Texture;
  uvScale?: [number, number];
  emissive?: string | number;
  emissiveStrength?: number;
  isEnemy?: boolean;
  /** Soften dark enemy ink-wash toward surrounding unlit sketch tones when outside light (0..1). */
  unlitEnemySoftness?: number;
  isUnit?: boolean;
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
  /** Multiply the base colour by painted per-vertex sRGB pigment. */
  vertexPaint?: boolean;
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
 * Shared global uniform bundle referenced directly by every painterly material.
 * Updating `uLights`, `uLightCount`, `uLightMap`, `uNightFactor`, or `uTime` once per frame
 * updates the entire diorama in sync.
 */
export function createSharedUniforms(): PainterlyUniforms {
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
    uUnitWashMap: { value: getUnitWashTexture() },
    uParchment: { value: toSrgbColor('#F8ECD2') },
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
  shared: PainterlyUniforms,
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
varying vec3 vLocalPos;
varying vec3 vLocalNormal;
varying vec2 vUv;
#ifdef CREEK_JUNCTION
varying vec2 vWaterBlend;
#endif
varying vec3 vViewDir;
varying vec4 vShadowCoord;
#ifdef USE_COLOR
varying vec4 vPaint;
#endif

void main() {
#ifdef USE_COLOR
#ifdef USE_COLOR_ALPHA
  vPaint = color;
#else
  vPaint = vec4(color, 1.0);
#endif
#endif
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
  vLocalPos = pos;
  vLocalNormal = normalize(normal);
  vUv = uv;
#ifdef CREEK_JUNCTION
  vWaterBlend = aWaterBlend;
#endif
  vViewDir = normalize(cameraPosition - worldPos.xyz);
  vShadowCoord = uShadowMatrix * worldPos;

  gl_Position = projectionMatrix * viewMatrix * worldPos;
}
`;

/** About a sixtieth of a tile on the finely painted board, in texture space. */
const GROUND_SWAY = 0.0011;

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
uniform sampler2D uUnitWashMap;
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
uniform float uUnlitEnemySoftness;
uniform float uIsUnit;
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
varying vec3 vLocalPos;
varying vec3 vLocalNormal;
varying vec2 vUv;
#ifdef CREEK_JUNCTION
varying vec2 vWaterBlend;
#endif
varying vec3 vViewDir;
varying vec4 vShadowCoord;
#ifdef USE_COLOR
varying vec4 vPaint;
#endif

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

// Anti-aliased dip-pen stroke line with variable width, irregular spacing & pen lifts
// (inspired by gothic-world/src/hatch.blood). Fades cleanly past Nyquist to avoid moire.
float penStroke(float phase, float halfWidth, float liftMask) {
  float fw = max(fwidth(phase), 0.008);
  // Gracefully thin & drop dense hatching when lines compress smaller than ~2 px
  float nyquistFade = 1.0 - smoothstep(0.32, 0.56, fw);
  if (nyquistFade <= 0.001 || halfWidth <= 0.004) return 0.0;
  float d = abs(fract(phase + 0.5) - 0.5);
  float aa = max(fw * 0.65, 0.015);
  return (1.0 - smoothstep(halfWidth - aa, halfWidth + aa, d)) * nyquistFade * liftMask;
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

  // Clean fixed Poisson disk orientation (zero per-pixel shadow speckle)
  const float ang = 0.52;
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

// Seam-free object-space triplanar lookup into the shared watercolor wash & hatch atlas
// (locked to vLocalPos so fur/cloth strokes & hatching never swim as critters animate).
vec4 sampleTriplanarWash(vec3 localPos, vec3 localNorm, float freq) {
  vec3 w = pow(abs(localNorm), vec3(3.0));
  w /= max(0.0001, w.x + w.y + w.z);
  vec4 sx = texture2D(uUnitWashMap, localPos.zy * freq);
  vec4 sy = texture2D(uUnitWashMap, localPos.xz * freq);
  vec4 sz = texture2D(uUnitWashMap, localPos.xy * freq);
  return sx * w.x + sy * w.y + sz * w.z;
}

// Fur ticks run down the body: projected from the front, back and sides, never from above.
float penFur(vec3 localPos, vec3 localNorm) {
  float side = smoothstep(0.35, 0.65, abs(localNorm.x) / max(0.001, abs(localNorm.x) + abs(localNorm.z)));
  float a = texture2D(uUnitWashMap, localPos.xy * 1.9).a;
  float b = texture2D(uUnitWashMap, localPos.zy * 1.9 + 0.31).a;
  return mix(a, b, side) * (1.0 - smoothstep(0.80, 0.97, abs(localNorm.y)));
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
  // Lock paper tooth strictly to world coordinates so TAA/camera sway never smears screen noise.
  vec2 worldPaperUv = vWorldPos.xz * 0.24 + vWorldPos.yy * 0.16;
  vec4 paperSample = texture2D(uParchmentGrain, worldPaperUv);
  float paperTooth = paperSample.r;
  float paperFiber = paperSample.g;
  float backrunCloud = paperSample.b;
  float blotchMask = paperSample.a;

  // Palette anchors in perceptual sRGB
  vec3 paperBright  = vec3(0.9843, 0.9529, 0.8863); // #FBF3E2 warm creamy cotton highlight
  vec3 lavenderWash = vec3(0.8667, 0.8353, 0.8706); // #DDD5DE Cozy-Grove pale cool lavender-grey wash
  vec3 teaStainWash = vec3(0.9333, 0.8745, 0.7686); // #EEDFC4 warm creamy canvas wash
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
#ifdef USE_COLOR
  baseCol *= vPaint.rgb;
  // The paint's alpha says what a surface is: 1 fur, 0.7 plain wood or metal, 0.4 the garment that keeps its colour
  float drawn = 1.0;
  float furry = smoothstep(0.80, 0.92, vPaint.a);
  float garment = 1.0 - smoothstep(0.48, 0.60, vPaint.a);
#else
  float drawn = uIsEnemy;
  float furry = 0.0;
  float garment = 0.0;
#endif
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

    // Fresh watercolor depth: airy aqua shallows -> clear cerulean-teal channel
    vec3 shallowCol = vec3(0.34, 0.60, 0.80);
    vec3 deepCol = mix(baseCol, vec3(0.20, 0.47, 0.66), 0.72);
    baseCol = mix(shallowCol, deepCol, smoothstep(0.06, 0.78, waterDepthT));

    // Hand-drawn variable-weight dip-pen ink shoreline + broken double-pass echo
    float penWeight = 0.019 + 0.013 * valueNoise(vec2(vUv.x * 6.8, sign(vUv.y - 0.5) * 4.3));
    float shoreDist = (waterBankDistWob - waterShoreEdge) / penWeight;
    float rawShore = exp(-shoreDist * shoreDist);
    float nibBreak = smoothstep(0.04, 0.24, valueNoise(vec2(vUv.x * 4.1 + 7.2, vUv.y * 2.0)));
    float secondShift = 0.026 + 0.016 * (valueNoise(vec2(vUv.x * 2.7 - 1.3, sign(vUv.y - 0.5) * 3.1)) - 0.5);
    float secondDist = (waterBankDistWob - (waterShoreEdge + secondShift)) / 0.011;
    float secondEcho = exp(-secondDist * secondDist)
                     * smoothstep(0.42, 0.72, valueNoise(vec2(vUv.x * 1.9 + 4.4, sign(vUv.y - 0.5) * 2.7)));
    waterShoreLine = clamp(rawShore * (0.78 + 0.22 * nibBreak) + secondEcho * 0.55, 0.0, 1.0);

    // Delicate broken secondary contour line just inside the shoreline
    float innerDist = waterShoreEdge - 0.115 - 0.022 * sin(vUv.x * 3.7 + backrunCloud * 1.5);
    float innerOffset = (waterBankDistWob - innerDist) / 0.013;
    float rawInner = exp(-innerOffset * innerOffset);
    float innerBreak = smoothstep(0.28, 0.62, valueNoise(vec2(vUv.x * 3.4 - 2.1, vUv.y * 5.1)));
    waterInnerLine = rawInner * innerBreak;

    // Crisp anti-aliased grouped ink bank hatch ticks tucked along the outside bank
    float hatchZone = smoothstep(waterShoreEdge - 0.002, waterShoreEdge + 0.012, waterBankDistWob)
                    * (1.0 - smoothstep(waterShoreEdge + 0.055, waterShoreEdge + 0.135, waterBankDistWob));
    float bankPhase = vUv.x * 11.5 + (vUv.y - 0.5) * 4.2 + (valueNoise(vec2(vUv.x * 2.5, vUv.y * 3.0)) - 0.5) * 0.45;
    float hatchCluster = smoothstep(0.32, 0.64, valueNoise(vec2(vUv.x * 2.2 + 5.1, sign(vUv.y - 0.5) * 2.9)));
    waterBankHatch = hatchZone * penStroke(bankPhase, 0.105 + 0.035 * backrunCloud, hatchCluster);

    // Flowing hand-drawn ink current & ripple strokes curving along the river's tangent:
    // - Static (frozen ink drawing) where unlit on bare parchment
    // - Gently animated downstream where lit with lit watercolor!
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
    vec2 drawnUv = scaledUv;
    if (uIsTerrain > 0.5) {
      // Grass and flowers painted on lit ground bow as the wind passes; in the dark the drawing is still
      float alive = smoothstep(0.15, 0.7, texture2D(uLightMap, clamp(vWorldPos.xz / (uLightMapWorldHalf * 2.0) + 0.5, 0.0, 1.0)).r);
      float gust = sin(uTime * 1.2 + vWorldPos.x * 2.9 + vWorldPos.z * 2.1) * 0.6 + sin(uTime * 2.1 + vWorldPos.x * 5.3 - vWorldPos.z * 3.7) * 0.4;
      drawnUv += vec2(1.0, 1.0) * gust * alive * ${GROUND_SWAY.toFixed(5)};
    }
    vec3 texCol = texture2D(uMap, drawnUv).rgb;
    baseCol = uBaseColor * texCol;
  } else if (uIsUnit > 0.5 && uAlwaysLit < 0.5) {
    // Soft translucent watercolor blotch & dry-brush breakup (no harsh stripes!)
    vec4 uWash = sampleTriplanarWash(vLocalPos, vLocalNormal, 2.2);
    vec4 uFine = sampleTriplanarWash(vLocalPos + vec3(0.37, 0.19, -0.23), vLocalNormal, 4.1);
    float blotch = uWash.r;           // broad wet-on-wet pigment blotch
    float stroke = uFine.g;           // gentle fur/feather/cloth grain
    float washMod = (blotch - 0.5) * 0.24 + (stroke - 0.5) * 0.14;
    baseCol = clamp(baseCol * (1.0 + washMod), 0.0, 1.0);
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
    float washStrength = mix(0.22, 0.44, smoothstep(0.24, 0.76, washCloud));
    paintedAlbedo = mix(baseCol, uSeasonGrass * (0.35 + luma), meadowMask * washStrength);
  }

  if (uIsFoliage > 0.5 || uIsBloomCrown > 0.5) {
    paintedAlbedo = mix(baseCol, uSeasonFoliage * (0.42 + luma), 0.26);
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

    // 3. Dynamic Fire/Lantern light pool bloom (single baked fetch on mobile!)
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

  // Optional radial twilight sweep (edge-inward Dusk / Fire-outward Dawn)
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

  // 5. Fine three-tier engraved dip-pen hatching & curvature creases (inspired by gothic-world)
  float undersideMask = clamp((1.0 - N.y) * 0.30, 0.0, 0.24);
  float shadeGate = max(1.0 - smoothstep(0.26, 0.68, ndotl), sideMask * 0.50 + undersideMask);
  float shadowDepth = clamp((1.0 - softStep) * 0.92 + sideMask * 0.22 + undersideMask, 0.0, 1.0) * shadeGate;
  // Airy tone curve leaving plenty of bare cream paper between fine pen lines
  float inkTone = clamp(shadowDepth * (1.06 + uInkBias * 0.55) - 0.10 * smoothstep(0.66, 1.0, shadowDepth), 0.0, 0.94);
  // Unlit objects always carry some pen shading, even on faces the sun reaches (the bare map is mostly linework)
  inkTone = max(inkTone, 0.28 * (1.0 - uIsTerrain) * (1.0 - uIsWater));
  if (uIsTerrain > 0.5) {
    // Keep gentle rolling unlit meadow spotless; hatch only crisp slopes & riverbanks
    inkTone *= smoothstep(0.14, 0.48, sideMask);
  }

  // Local plane-aligned coordinates so primary lines & brushwork wrap naturally around forms
  vec2 horizTang = normalize(vec2(-N.z, N.x) + vec2(0.0001, 0.0));
  float uWall = dot(vWorldPos.xz, horizTang);
  float vWall = vWorldPos.y;
  float isFlatPlane = smoothstep(0.66, 0.88, abs(N.y));
  vec2 planeUv = mix(vec2(uWall, vWall), vWorldPos.xz * vec2(1.0, 0.88), isFlatPlane);

  // Keep derivatives outside branches so derivative evaluation stays well-defined on all GPUs
  vec3 dNx = dFdx(N);
  vec3 dNy = dFdy(N);
  float fwStip = max(fwidth(vWorldPos.x) + fwidth(vWorldPos.z), 0.008);

  // Gate unlit hatching, curvature creases & botanical stippling: skip on fully lit pixels,
  // water, and flat meadow terrain where these strokes have zero contribution.
  float hSet0 = 0.0;
  float hSet1 = 0.0;
  float hSet2 = 0.0;
  float hatchMask = 0.0;
  float creaseInk = 0.0;
  float canopyArcInk = 0.0;
  bool needsUnlitInk = (colorFactor < 0.995) && (uIsWater < 0.5) && (inkTone > 0.005);

  if (needsUnlitInk) {
    // Delicate, airy hand-sketched spacing with organic wobble & generous pen-lift breaks
    float wobbleLow = (backrunCloud - 0.5) * 0.88 + (blotchMask - 0.5) * 0.54;
    float strokePitch = uIsFoliage > 0.5 ? 14.0 : 12.0;
    // Set 0: expressive primary form strokes following local plane tangent
    float p0 = (mix(uWall * 0.68 + vWall * 0.46, planeUv.y * 0.90 + planeUv.x * 0.08, isFlatPlane)) * strokePitch + wobbleLow * 1.65;
    // Set 1: loose diagonal shadow cross-hatch (flatter on level ground, curved softly over rock forms)
    float p1AngleX = mix(0.55, 0.12, isFlatPlane);
    float p1AngleY = mix(0.84, 0.99, isFlatPlane);
    float p1 = (vWorldPos.x * p1AngleX + (vWorldPos.y * (1.0 - isFlatPlane) + vWorldPos.z * isFlatPlane) * p1AngleY) * (strokePitch * 1.04)
             - wobbleLow * 1.45 + (vWorldPos.z * 0.42 * (1.0 - isFlatPlane));
    // Set 2: sparse opposing deep-crevice cross-hatch (only in darkest shadows)
    float p2 = ((vWorldPos.x * 0.939 - vWorldPos.z * 0.342) * 0.78 - vWorldPos.y * 0.62) * (strokePitch * 1.12) + wobbleLow * 1.15;

    // Generous organic pen-lift gaps so strokes breathe like delicate storybook dip-pen shading
    float lift0 = smoothstep(0.16, 0.38, valueNoise(planeUv * 2.5 + vec2(1.3, 4.1)));
    float lift1 = smoothstep(0.22, 0.46, valueNoise(vWorldPos.xz * 2.9 + vec2(-2.7, vWorldPos.y * 2.0)));
    float lift2 = inkTone > 0.62
      ? smoothstep(0.34, 0.58, valueNoise(vWorldPos.xz * 3.3 + vec2(5.1, -vWorldPos.y * 2.4)))
      : 0.0;

    // Fine dip-pen nib width tracks tone cleanly without heavy ruler-stripe bars
    float w0 = clamp(smoothstep(0.10, 0.66, inkTone) * 0.165 + 0.028 * (blotchMask - 0.5), 0.0, 0.185);
    float w1 = clamp(smoothstep(0.38, 0.88, inkTone) * 0.122 + 0.022 * (backrunCloud - 0.5), 0.0, 0.14);
    float w2 = clamp(smoothstep(0.60, 0.96, inkTone) * 0.092, 0.0, 0.108);

    hSet0 = penStroke(p0, w0, lift0);
    hSet1 = w1 > 0.001 ? penStroke(p1, w1, lift1) : 0.0;
    hSet2 = w2 > 0.001 ? penStroke(p2, w2, lift2) : 0.0;
    hatchMask = clamp(hSet0 + hSet1 * 0.78 + hSet2 * 0.64, 0.0, 1.0);

    if (uIsTerrain < 0.5) {
      // Screen-space normal curvature creases for ledges, trunks & foliage lobes
      float normalCurve = length(dNx) + length(dNy);
      float creaseWob = (blotchMask - 0.5) * 0.08 + (backrunCloud - 0.5) * 0.04;
      float creaseWeight = mix(0.62, 0.96, inkTone);
      float creaseLine = smoothstep(0.18, 0.42, normalCurve * creaseWeight + creaseWob)
                       * (1.0 - smoothstep(0.85, 1.55, normalCurve));
      if (creaseLine > 0.005) {
        float creaseBreak = smoothstep(0.10, 0.28, valueNoise(vWorldPos.xz * 4.5 + vWorldPos.yy * 3.6));
        creaseInk = creaseLine * mix(0.54, 0.92, inkTone) * mix(creaseBreak, 1.0, smoothstep(0.36, 0.74, inkTone));
      }
    }

    // Subtle fine botanical stippling inside shaded lower/underside foliage faces
    if (uIsFoliage > 0.5 && inkTone > 0.24) {
      float nyquistStip = 1.0 - smoothstep(0.06, 0.16, fwStip);
      if (nyquistStip > 0.01) {
        float dotField = valueNoise(vWorldPos.xz * 22.0 + vec2(vWorldPos.y * 17.0, -vWorldPos.y * 13.0));
        float stipple = smoothstep(0.84, 0.94, dotField) * smoothstep(0.24, 0.78, inkTone) * nyquistStip;
        float edgeShade = smoothstep(0.18, 0.62, 1.0 - softStep + undersideMask * 0.8);
        canopyArcInk = clamp(stipple * edgeShade * 0.58, 0.0, 0.42);
      }
    }
  }

  // Open unlit meadow: loose clumps of diagonal pen hatching with bare paper left between them.
  // Paths and other non-green ground are skipped so paths stay readable.
  float groundHatch = 0.0;
  if (uIsTerrain > 0.5 && uIsWater < 0.5 && colorFactor < 0.995) {
    float meadowGate = smoothstep(0.00, 0.12, baseCol.g - baseCol.r)
                     * smoothstep(0.05, 0.18, baseCol.g - baseCol.b);
    vec2 gp = vWorldPos.xz;
    float gWob = (backrunCloud - 0.5) * 0.9 + (blotchMask - 0.5) * 0.5;
    float gp0 = (gp.x * 0.62 + gp.y * 0.78) * 9.5 + gWob * 1.6;
    float gp1 = (gp.x * 0.62 - gp.y * 0.78) * 9.5 - gWob * 1.4;
    float gClump = smoothstep(0.44, 0.64, valueNoise(gp * 0.85 + vec2(7.3, -2.1)));
    float gDense = smoothstep(0.62, 0.82, valueNoise(gp * 1.15 + vec2(-5.2, 3.7)));
    float gLift = smoothstep(0.22, 0.46, valueNoise(gp * 3.1 + vec2(2.2, 9.1)));
    groundHatch = penStroke(gp0, 0.062, gLift) * gClump;
    groundHatch = max(groundHatch, penStroke(gp1, 0.050, gLift) * gDense);
    groundHatch *= meadowGate;
    hatchMask = max(hatchMask, groundHatch);
  }

  // Palette anchors for authentic storybook dip-pen hierarchy (warm contour + cool indigo-slate shadow)
  vec3 inkDeep = vec3(0.1804, 0.1255, 0.0941);       // #2E2018 rich warm walnut-espresso nib
  vec3 inkCoolCross = vec3(0.2353, 0.2549, 0.3294);  // #3C4154 cool archival slate-indigo cross-hatch (gothic-world hand.cross)
  vec3 grisailleWash = vec3(0.7529, 0.7490, 0.7882); // #C0BFC9 whisper-thin cool shadow wash under unlit hatches
  vec3 sketchInk = mix(inkWalnut, inkGraphite, 0.26 * (1.0 - inkTone));
  vec3 crossInk = mix(inkCoolCross, inkWalnut, 0.18);

  // Cold-press cotton granulation inside paper tooth valleys (~0.64..1.0 range)
  float toothValley = 1.0 - smoothstep(0.66, 0.98, paperTooth);
  float granulation = toothValley * (0.42 + 0.58 * backrunCloud);

  // 6. Daytime blend (uNightFactor = 0): warm creamy canvas paper + crisp dip-pen sketch -> lush watercolor
  vec3 parchmentBase = uParchment;
  // Keep bare canvas luminous & creamy warm instead of cooling toward grey-lavender
  vec3 linenCreamWash = vec3(0.9451, 0.8980, 0.8039); // #F1E5CD soft warm linen-cream wash
  vec3 terrainCloudWash = mix(teaStainWash, linenCreamWash, smoothstep(0.32, 0.78, washCloud));
  vec3 objectCloudWash = mix(teaStainWash, lavenderWash, smoothstep(0.34, 0.78, washCloud));
  vec3 mistyCloudWash = mix(objectCloudWash, terrainCloudWash, uIsTerrain);
  vec3 washedParchment = mix(
    parchmentBase,
    mistyCloudWash,
    0.025 + 0.03 * (1.0 - flatMask) + 0.02 * (1.0 - softStep)
  );
  // Subtle cool slate-indigo grisaille shadow wash tucked into deeper recesses (gives volume beneath hatching)
  float grisailleAmt = smoothstep(0.28, 0.88, inkTone) * (1.0 - uIsTerrain * 0.72);
  float coolTintGate = 1.0 - uIsTerrain * 0.84;
  vec3 sketchPaper = mix(washedParchment, lavenderWash, ((1.0 - softStep) * 0.12 + sideMask * 0.08 + undersideMask * 0.10) * coolTintGate);
  sketchPaper = mix(sketchPaper, grisailleWash, grisailleAmt * 0.34);
  vec3 sketchTarget = mix(sketchPaper, uUnlitTint, uHasUnlitTint * 0.20);
  // Ground-contact ink wash seam where unlit trunks, ledges, logs & walls sit on the paper
  float baseGroundAo = (1.0 - smoothstep(0.05, 0.30, vWorldPos.y)) * sideMask * (1.0 - uIsTerrain) * (1.0 - uIsFoliage * 0.6);
  sketchTarget = mix(sketchTarget, grisailleWash * 0.78, baseGroundAo * 0.42);
  // Preserve clear monochrome sepia-graphite tonal separation on unlit objects/props/landmarks
  // (so wood, stone, roofs, paths, pines & birch read clearly for gameplay before lighting!),
  // while keeping open unlit meadow ground airy bare cream paper.
  float texChroma = max(baseCol.r, max(baseCol.g, baseCol.b)) - min(baseCol.r, min(baseCol.g, baseCol.b));
  float isNeutralInk = 1.0 - smoothstep(0.05, 0.12, texChroma);
  float terrainInk = (1.0 - smoothstep(0.32, 0.66, luma)) * isNeutralInk * uIsTerrain;
  float objValue = mix(0.62, 1.0, smoothstep(0.08, 0.82, luma));
  float sketchLuma = mix(objValue, 0.94, uIsTerrain * 0.86);
  float toneWeight = mix(0.66 + sideMask * 0.24, 0.30 + sideMask * 0.16, uIsTerrain);
  // Subtle warm-sepia vs cool-slate sketch wash based on object value so roofs, trunks & stone pop
  vec3 graphiteTone = mix(sketchTarget * 0.72, sketchTarget, sketchLuma);
  vec3 unlitDay = mix(sketchTarget, graphiteTone, toneWeight);
  if (uIsTerrain > 0.5) {
    float inkDistTerrain = smoothstep(11.5, 23.0, length(vWorldPos.xz));
    vec3 mapInkCol = mix(mix(inkWalnut, inkCoolCross, 0.25), vec3(0.46, 0.42, 0.39), inkDistTerrain * 0.48);
    unlitDay = mix(unlitDay, mapInkCol, clamp(terrainInk * 0.24 + (1.0 - smoothstep(0.30, 0.56, luma)) * (1.0 - smoothstep(0.12, 0.20, texChroma)) * 0.60, 0.0, 0.78));
  }
  // Water reads as crisp monochrome dip-pen ink linework with a whisper-light slate-graphite channel wash
  if (uIsWater > 0.5) {
    vec3 riverInkCol = mix(mix(inkDeep, inkWalnut, 0.32), vec3(0.44, 0.40, 0.38), 0.36);
    vec3 riverTint = mix(sketchTarget, vec3(0.72, 0.84, 0.90), smoothstep(0.0, 0.40, waterDepthT) * 0.85);
    float inkMaskUnlit = clamp(
      waterShoreLine * 0.96 +
      waterInnerLine * 0.66 +
      waterBankHatch * 0.78 +
      waterInkCurrentStatic * 0.84,
      0.0,
      0.98
    );
    unlitDay = mix(riverTint, riverInkCol, inkMaskUnlit);
  } else if (colorFactor < 0.995) {
    // Distant aerial ink perspective: stay razor-crisp, shifting walnut -> refined sepia-graphite far out
    float inkDist = smoothstep(11.0, 23.0, length(vWorldPos.xz));
    vec3 farInk = vec3(0.3843, 0.3333, 0.2980); // #62554C airy folio graphite-sepia
    vec3 formInkCol = mix(sketchInk, farInk, inkDist * 0.48);
    vec3 crossInkCol = mix(crossInk, farInk, inkDist * 0.50);
    vec3 edgeInkCol = mix(inkDeep, farInk, inkDist * 0.42);
    // Soft graphite-pencil tone so the bare map reads as a sketch rather than heavy dip-pen ink
    formInkCol = mix(formInkCol, vec3(0.47, 0.41, 0.36), 0.40);
    crossInkCol = mix(crossInkCol, vec3(0.45, 0.45, 0.50), 0.36);
    edgeInkCol = mix(edgeInkCol, vec3(0.42, 0.36, 0.31), 0.34);

    // Apply delicate storybook pen hatching: gentle form strokes, whispered slate cross-hatch in recesses
    float hatchGain = uIsTerrain > 0.5 ? 0.42 : (uIsFoliage > 0.5 ? 0.74 : 0.70);
    unlitDay = mix(unlitDay, formInkCol, clamp(hSet0 * (0.64 + 0.22 * inkTone) * hatchGain, 0.0, 0.66));
    unlitDay = mix(unlitDay, crossInkCol, clamp((hSet1 * 0.56 + hSet2 * 0.42) * hatchGain, 0.0, 0.54));
    // Loose pen hatching on open unlit meadow so the bare map reads as inked ground, not blank paper
    if (uIsTerrain > 0.5) {
      unlitDay = mix(unlitDay, mix(formInkCol, crossInkCol, 0.3), clamp(groundHatch * 0.50, 0.0, 0.50));
    }
    // Subtle fine stippling inside shaded foliage lobes
    if (uIsFoliage > 0.5) {
      unlitDay = mix(unlitDay, mix(formInkCol, crossInkCol, 0.45), canopyArcInk * 0.85);
    }

    // Keep shader rim subtle so the BackSide addInkOutline hull cleanly owns crisp outer silhouettes
    // (skip echo noise on flat terrain where terrainMute zeroes it out).
    if (uIsTerrain < 0.5) {
      float penBreak = (blotchMask - 0.5) * 0.08 + (backrunCloud - 0.5) * 0.04;
      float silWeight = mix(0.42, 0.72, inkTone);
      float rimScale = uIsFoliage > 0.5 ? 0.50 : 0.66;
      float primaryRim = smoothstep(0.62, 0.80, rim + penBreak) * (1.0 - flatMask * 0.62) * silWeight * rimScale;
      float echoRim = 0.0;
      if (rim > 0.42) {
        float echoBreak = smoothstep(0.54, 0.80, valueNoise(vWorldPos.xz * 2.3 + vec2(-1.7, vWorldPos.y * 2.1)));
        echoRim = smoothstep(0.48, 0.60, rim + penBreak * 1.2) * (1.0 - flatMask * 0.76) * echoBreak * 0.18 * (uIsFoliage > 0.5 ? 0.5 : 1.0);
      }
      float unlitEdgeAmt = clamp(max(primaryRim, echoRim), 0.0, 0.50);
      float unlitCreaseAmt = clamp(creaseInk * (uIsFoliage > 0.5 ? 0.56 : 0.70), 0.0, 0.66);
      unlitDay = mix(unlitDay, edgeInkCol, max(unlitEdgeAmt, unlitCreaseAmt));
    }
  }

  // Lit watercolor clearing: Beatrix Potter jewel-box pigment range, fresh brushwork,
  // warm sunlit cream crests, and grounded cool indigo-slate shadows.
  vec3 litDay = paintedAlbedo;
  float satLuma = dot(litDay, vec3(0.299, 0.587, 0.114));
  // Fresh storybook watercolor chroma: rich enough to sing against cream paper without acrylic heaviness
  litDay = mix(vec3(satLuma), litDay, 1.16);

  // Smooth directional flat-brush stroke variation (zero high-frequency noise)
  vec2 brushUv = mix(
    vec2(uWall * 1.8, vWall * 7.0),
    vec2(vWorldPos.x * 1.6, vWorldPos.z * 5.0),
    isFlatPlane
  );
  float brushStroke = valueNoise(brushUv + vec2(backrunCloud * 0.55, 0.0));
  float brushGain = uIsTerrain > 0.5 ? 0.06 : 0.10;
  litDay *= (1.0 - brushGain * 0.5) + brushStroke * brushGain;

  // Fresh wet-on-wet chromatic bloom (warm honey-ochre & cool cerulean-teal)
  vec3 wetOchrePool = vec3(0.88, 0.78, 0.44);
  vec3 wetTealPool  = vec3(0.28, 0.62, 0.66);
  vec3 hueBloom = mix(wetOchrePool, wetTealPool, smoothstep(0.38, 0.78, tealLobeField) * 0.50);
  litDay = mix(litDay, litDay * 0.89 + hueBloom * 0.20, clamp(washCloud * 0.11, 0.0, 0.13));

  // Whisper of paper translucency so washes stay luminous without bleaching darks into oatmeal
  litDay = mix(litDay, paperBright, 0.02 + 0.015 * flatMask);

  vec3 granulated = mix(vec3(satLuma), litDay, 1.20) * 0.88;
  litDay = mix(litDay, granulated, granulation * 0.22);

  // Three crisp storybook watercolor bands: grounded slate-indigo shadow | rich midtone | sunlit warm crest
  float coolBand = smoothstep(-0.10, 0.22, ndotl);
  float sunBand  = smoothstep(0.50, 0.78, ndotl);
  vec3 coolShadowTint = mix(vec3(0.46, 0.53, 0.66), vec3(0.53, 0.56, 0.64), 0.30);
  vec3 shadowCol = litDay * mix(vec3(0.58), coolShadowTint * 1.12, 0.78);
  vec3 midCol = litDay * mix(0.92, 1.02, upHemisphere);
  vec3 sunCol = mix(midCol * 1.12, paperBright, 0.05 + 0.03 * flatMask);
  litDay = mix(shadowCol, midCol, coolBand);
  litDay = mix(litDay, sunCol, sunBand);

  // Painted watercolor 3D unit finish on animals and raiders: stepped 2-band gouache wash, bold
  // capillary backrun edge pooling, reserved cream-paper highlight & triplanar sepia hatching.
  if ((uIsUnit > 0.5 || uIsEnemy > 0.5) && uAlwaysLit < 0.5) {
    vec4 uTex = sampleTriplanarWash(vLocalPos, vLocalNormal, 2.9);
    float uBlotch = uTex.r;
    float uBrush = uTex.g;
    float uHatch = uTex.b;

    // Crisp 2-step watercolor wash (soft wobbly transition breaks smooth 3D shading!)
    float wobbleNdotl = ndotl + (uBlotch - 0.5) * 0.34;
    float washStep = smoothstep(0.02, 0.26, wobbleNdotl);
    float paperCrest = smoothstep(0.62, 0.84, wobbleNdotl) * smoothstep(0.50, 0.78, uBrush);
    vec3 uDeepPigment = mix(vec3(satLuma), baseCol, 1.38) * 0.64;
    vec3 uShadowWash = mix(uDeepPigment, coolShadowTint * 0.92, 0.34);
    // Thin and thick pigment: the wash itself carries the light, so it stays rich instead of chalky
    vec3 uRich = baseCol - (baseCol - baseCol * baseCol) * (0.30 + (0.5 - uBlotch) * 0.55);
    vec3 uMidWash = mix(vec3(dot(uRich, vec3(0.299, 0.587, 0.114))), uRich, 1.14);
    litDay = mix(uShadowWash, uMidWash, washStep);
    // Reserved cream-paper highlight (signature English storybook watercolor look!)
    litDay = mix(litDay, mix(paperBright, litDay * 1.24, 0.38), paperCrest * 0.34);

    // Bold capillary pigment backrun ring hugging silhouette & downward rims
    float uRimPool = smoothstep(0.24, 0.80, rim + (uBlotch - 0.5) * 0.24);
    float uUnderPool = (1.0 - upHemisphere) * 0.38;
    litDay = mix(litDay, mix(uDeepPigment, inkWalnut * 1.08, 0.34), clamp(uRimPool * 0.48 + uUnderPool * 0.32, 0.0, 0.58));

    // Fur and shadow are drawn with the pen, over the wash
    float uShade = smoothstep(0.30, -0.22, wobbleNdotl);
    vec3 penCol = mix(inkWalnut, uDeepPigment * 0.62, 0.55);
    float fur = penFur(vLocalPos, vLocalNormal) * furry;
    litDay = mix(litDay, penCol, fur * mix(0.62, 0.80, uShade));
    litDay = mix(litDay, penCol, uHatch * uShade * 0.42);
  }
  // Keep engraved cross-hatching strictly in unlit ink areas so colored washes stay clean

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
      waterShoreLine * 0.36 +
      waterInnerLine * 0.12 +
      waterBankHatch * 0.10 +
      waterInkCurrent * 0.12,
      0.0,
      0.42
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
  litNight = mix(litNight, litNight * 0.92, granulation * 0.14);

  // Lamplight mutes green to a deep moss
  float leafy = max(0.0, litNight.g - max(litNight.r, litNight.b));
  litNight += vec3(-0.02, -0.16, 0.02) * leafy;
  litNight.g -= 0.03 * smoothstep(0.10, 0.30, litNight.g - litNight.b);

  vec3 nightColor = mix(unlitNight, litNight, colorFactor);
  vec3 finalColor = mix(dayColor, nightColor, localNight);

  // 8. Dual-tier wet-on-wet watercolor bleed & crisp capillary backrun drying rings
  if (uAlwaysLit < 0.5) {
    // Palette anchors inspired by classic hand-painted book watercolor washes:
    // cool cerulean-teal fringe bleeding alongside warm olive-ochre pools onto cream paper
    vec3 bleedOchreWash   = vec3(0.86, 0.80, 0.54); // translucent pale ochre-honey outer wash
    vec3 bleedOliveWash   = vec3(0.60, 0.76, 0.50); // fresh spring-moss bleed transition (no muddy olive)
    vec3 bleedTealWash    = vec3(0.26, 0.68, 0.76); // luminous cerulean-turquoise bleed fringe
    vec3 tideOliveRim     = vec3(0.36, 0.44, 0.24); // crisp deep-moss capillary drying ring
    vec3 tideTealRim      = vec3(0.11, 0.42, 0.52); // crisp deep teal capillary drying ring
    vec3 tideNightSienna  = vec3(0.68, 0.40, 0.20); // grounded burnt-sienna night edge (no neon glow!)
    vec3 bleedNightTeal   = vec3(0.16, 0.34, 0.44); // moody translucent night teal bleed into indigo

    float pigmentMod = 0.52 + 0.76 * clamp(blotchMask * 0.68 + backrunCloud * 0.46, 0.0, 1.0);
    float granBleed = 0.74 + 0.44 * granulation;

    // --- Tier A: Cleaner scalloped outer honey/spring-moss bleed wash beyond the core clearing ---
    float outerBleedFill =
      smoothstep(0.08, 0.24, ochreField) *
      (1.0 - smoothstep(0.30, 0.48, rawPaint));
    float outerWashAmt = outerBleedFill * (0.22 + 0.20 * backrunCloud) * granBleed;
    vec3 dayOuterTint = mix(bleedOchreWash, bleedOliveWash, smoothstep(0.14, 0.40, ochreField));
    vec3 nightOuterTint = mix(bleedNightTeal, vec3(0.33, 0.34, 0.37), backrunCloud * 0.5);
    finalColor = mix(
      finalColor,
      mix(dayOuterTint, nightOuterTint, localNight) * mix(0.95, 1.0, 1.0 - granulation * 0.18),
      clamp(outerWashAmt * mix(0.82, 0.52, localNight), 0.0, 0.48)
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
    vec3 nightInnerPigment = mix(finalColor * 0.72, vec3(0.62, 0.46, 0.27), 0.34);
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
    float washAlpha = waterBankMask * mix(0.62, 1.0, colorFactor) * mix(0.72, 0.94, waterDepthT);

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

  // 11. Creatures are drawn on the map in pen until light paints them. Raiders live out there, so outside
  // it they are pen and a grey wash with one garment left in faded colour; crossing into the light soaks pigment up from the feet.
  if (drawn > 0.5) {
    float tone = smoothstep(0.10, 0.88, luma);
    vec3 dayWash = mix(vec3(0.36, 0.30, 0.27), vec3(0.95, 0.90, 0.80), tone);
    vec3 nightWash = mix(vec3(0.20, 0.20, 0.29), vec3(0.71, 0.70, 0.79), tone);
    vec3 sketch = mix(dayWash, nightWash, localNight);
    vec3 faded = mix(vec3(luma), baseCol, 0.92) * mix(0.96, 0.76, localNight);
    sketch = mix(sketch, faded, garment * 0.88);
    float form = smoothstep(-0.08, 0.34, ndotl + (blotchMask - 0.5) * 0.3);
    sketch *= mix(mix(0.72, 0.76, localNight), 1.04, form);
    // Raiders are ink themselves: wet and black where it pools, dry and grey where the brush ran out
    float pooled = 1.0 - smoothstep(0.02, 0.62, vWorldPos.y + (blotchMask - 0.5) * 0.4);
    vec3 wetInk = mix(vec3(0.060, 0.062, 0.095), vec3(0.27, 0.28, 0.35), tone * tone * (1.0 - pooled * 0.7));
    wetInk = mix(wetInk, faded * 0.45, garment * 0.30) * mix(0.80, 1.06, form);
    // Old brush marks drift over the body, thin and cold: something is written there
    vec3 q = vLocalPos * 9.0;
    float flowing = sin(q.y * 2.1 + sin(q.z * 1.3 + uTime * 0.7) * 1.9 + sin(q.x * 1.7 - uTime * 0.4) * 1.4);
    float written = smoothstep(0.965, 1.0, flowing) * smoothstep(0.42, 0.70, blotchMask + 0.18 * sin(uTime * 0.9 + q.z));
    wetInk = mix(wetInk, vec3(0.62, 0.71, 0.80), written * mix(0.22, 0.40, localNight));
    // The edge of the body thins into the dark
    wetInk = mix(wetInk, vec3(0.30, 0.36, 0.47), rim * 0.16 * localNight);
    sketch = mix(sketch, wetInk, uIsEnemy);
    vec4 penTex = sampleTriplanarWash(vLocalPos, vLocalNormal, 2.4);
    vec3 pen = mix(vec3(0.24, 0.18, 0.15), vec3(0.13, 0.12, 0.20), localNight);
    float penMark = max(penFur(vLocalPos, vLocalNormal) * furry * mix(0.66, 0.38, form), penTex.b * (1.0 - form) * 0.55);
    sketch = mix(sketch, pen, penMark);
    sketch += vec3(0.50, 0.50, 0.62) * rim * localNight * mix(0.34, 0.16, uIsEnemy);

    // The bleed climbs the figure, with a dark tide line where the wet edge stops
    float height = clamp(vWorldPos.y * 1.15 + (sampleTriplanarWash(vLocalPos, vLocalNormal, 1.6).r - 0.5) * 0.55, 0.0, 1.2);
    float soak = smoothstep(0.04, 0.62, colorFactor) * 1.5;
    float wet = smoothstep(height - 0.05, height + 0.09, soak);
    float tide = wet * (1.0 - smoothstep(height + 0.07, height + 0.22, soak)) * step(0.02, colorFactor) * (1.0 - smoothstep(0.90, 1.0, colorFactor));
    // By lamplight it is the same paint, a little warmer and lower
    vec3 painted = mix(litDay, mix(litDay, litNight, 0.22) * vec3(0.97, 0.90, 0.84), localNight);
    painted = mix(painted, painted * vec3(0.62, 0.52, 0.50), tide * 0.7);
    finalColor = mix(finalColor, mix(sketch, painted, wet), 1.0 - uUnlitEnemySoftness);
  }

  // 12. Emissive lanterns / embers / glowing eyes stay luminous day & night
  if (uEmissiveStrength > 0.001) {
    float eFlicker = 1.0 + 0.08 * sin(uTime * 8.4 + vWorldPos.x * 4.2 + vWorldPos.z * 3.7);
    float nightBoost = mix(1.0, 1.40, localNight);
    finalColor += uEmissive * uEmissiveStrength * eFlicker * nightBoost;
  }

  // 13. Seamless radial dissolve into softly hand-washed cloudy watercolor margin (day) or sumi twilight (night)
  // Keep outer unlit pen-and-ink trees, hills & creek crisp well past the clearing before gently softening!
  float marginRadius = length(vWorldPos.xz);
  float distFade = mix(
    smoothstep(15.0, 26.0, marginRadius),
    smoothstep(9.5, 19.5, marginRadius),
    colorFactor
  );
  vec3 dayMarginWash = mix(parchmentBase, teaStainWash, 0.25 + 0.25 * smoothstep(0.28, 0.78, washCloud));
  vec3 dayPage = mix(uParchment, dayMarginWash, 0.14);
  vec3 nightPage = mix(uTwilight * 0.66, uTwilight * 0.84, smoothstep(0.24, 0.80, washCloud));
  vec3 pageFadeCol = mix(dayPage, nightPage, localNight);
  finalColor = mix(finalColor, pageFadeCol, distFade * mix(0.62, 1.0, localNight));

  // 14. Clean, subtle canvas paper tooth (whisper-light on open cream, richer on painted washes)
  float toothDelta = paperTooth - 0.84;
  float paintPresence = colorFactor * (1.0 - distFade);
  float toothStrength = mix(mix(0.08, 0.34, paintPresence), 0.16, localNight);
  float toothMult = clamp(1.0 + toothDelta * toothStrength, 0.93, 1.05);
  float valleyWarmth = clamp(-toothDelta * 1.6, 0.0, 0.12) * (1.0 - localNight) * mix(0.10, 0.40, paintPresence);
  vec3 toothTint = mix(vec3(1.0), vec3(0.96, 0.91, 0.82), valleyWarmth);
  float fiberDip = clamp((0.97 - paperFiber) * 0.38, 0.0, 0.08);
  float fiberMult = 1.0 - fiberDip * mix(mix(0.05, 0.18, paintPresence), 0.10, localNight);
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
    // Keep gouache/watercolor surfaces flatter and more painterly than bumpy 3D reliefs
    float normAmt = uNormalScale * mix(0.30, 0.56, colorFactor);
    pbrN = perturbNormal(N, vWorldPos, scaledUv, mapN, normAmt);
    if (uHasRoughnessMap > 0.5) {
      float rTex = texture2D(uRoughnessMap, scaledUv).r;
      roughness = clamp(mix(roughness, rTex, 0.82), 0.06, 0.98);
    }
  } else if (uIsFoliage < 0.5 && dot(vWorldPos.xz, vWorldPos.xz) < 81.0) {
    // Keep untextured props/critters/roofs smooth without high-frequency normal noise
  }

  // Illuminated Field-Journal Gouache: subtle top-to-bottom pigment pooling
  // (sunlit cream paper peeks through high edges; dusty umber/plum settles near bases)
  float verticalWash = smoothstep(0.02, 0.62, vWorldPos.y);
  vec3 basePoolTint = mix(vec3(0.84, 0.78, 0.74), vec3(1.06, 1.03, 0.96), verticalWash);
  if (uIsWater < 0.5 && uAlwaysLit < 0.5) {
    float gouachePoolAmt = mix(0.28, 0.16, localNight) * (1.0 - distFade * 0.65);
    finalColor = mix(finalColor, finalColor * basePoolTint, gouachePoolAmt);
    // Soft matte highlight letting a hint of paper breathe through upward faces
    float topWash = smoothstep(0.45, 0.95, N.y) * colorFactor * (1.0 - localNight * 0.55);
    finalColor = mix(finalColor, paperBright, topWash * 0.03);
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
    float nearGround = 1.0 - smoothstep(0.04, 0.36, vWorldPos.y);
    seamAo = mix(1.0, 0.72, nearGround * sideMask * (1.0 - localNight * 0.35));
  }

  // Direct Key Light (Golden-hour Sun in Day / Silver Crescent Moon in Night)
  float pbrNdotL = max(dot(pbrN, L), 0.0);
  float pbrNdotV = max(dot(pbrN, V), 0.001);
  vec3 H = normalize(L + V);
  float pbrNdotH = max(dot(pbrN, H), 0.0);
  float pbrVdotH = max(dot(V, H), 0.0);

  vec3 dayKeyRadiance   = vec3(1.38, 1.24, 1.03); // Crisp golden-afternoon storybook sunlight
  vec3 nightKeyRadiance = vec3(0.30, 0.33, 0.48); // Muted silver-lavender moonlight
  vec3 keyRadiance = mix(dayKeyRadiance, nightKeyRadiance, localNight);

  // Cook-Torrance GGX specular BRDF for key light
  float D = distributionGGX(pbrNdotH, roughness);
  float G = geometrySmith(pbrNdotV, pbrNdotL, roughness);
  vec3 F = fresnelSchlick(pbrVdotH, F0);
  vec3 keySpec = (D * G * F) / max(4.0 * pbrNdotV * pbrNdotL, 0.001);
  float keySpecAtten = mix(0.18, 0.85, colorFactor);

  // Grounded diorama shadows inside the painted pool; rich cool slate-indigo cast shadow tone
  float shadowInPaint = mix(0.26, 1.0, colorFactor);
  float shadowStrength = mix(0.92, 0.44, localNight) * shadowInPaint;
  vec3 dayShadowWash = vec3(0.36, 0.44, 0.52);   // Cool slate-indigo watercolor shadow tint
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

  // Matte paper on wood/stone/thatch; real glint only on water, brass/steel & fire magic
  float specScale = uIsWater > 0.5 ? 2.1 * colorFactor : mix(0.06, 1.02, metalness) * keySpecAtten;
  litHdr += keySpec * keyRadiance * pbrNdotL * shadowVis * specScale;

  // Dynamic point-light GGX specular sheen from nearest warm Fire / Lanterns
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

  // HDR Emissive boost keeps lantern glass & fire flame luminous without blowing out thatch
  if (uEmissiveStrength > 0.001) {
    float eFlicker = 1.0 + 0.08 * sin(uTime * 8.4 + vWorldPos.x * 4.2 + vWorldPos.z * 3.7);
    vec3 emLin = srgbToLinear(uEmissive);
    litHdr += emLin * uEmissiveStrength * eFlicker * mix(1.08, 1.48, localNight);
    // Flames and lamps are washes too: bare paper at the heart, amber around it, a deep orange edge
    float lick = valueNoise(vLocalPos.xy * 9.0 + vec2(vLocalPos.z * 7.0, -uTime * 2.6));
    float heart = clamp(ndotv + (lick - 0.5) * 0.55, 0.0, 1.0);
    vec3 flameEdge = emLin * emLin * vec3(0.92, 0.62, 0.40);
    vec3 flameWash = mix(flameEdge, emLin * vec3(1.02, 0.96, 0.80), smoothstep(0.18, 0.56, heart));
    flameWash = mix(flameWash, srgbToLinear(vec3(1.0, 0.93, 0.70)), smoothstep(0.74, 1.02, heart));
    float isFlame = smoothstep(0.55, 0.70, uEmissiveStrength) * smoothstep(0.20, 0.45, emLin.r) * smoothstep(0.02, 0.08, emLin.g);
    litHdr = mix(litHdr, flameWash * mix(1.0, 1.12, localNight) * eFlicker, isFlame);
  }

  // Gentle World-space Atmospheric Depth / Aerial Perspective (preserves crisp outer dip-pen ink!)
  float worldRadius = length(vWorldPos.xz);
  float distFog = smoothstep(13.5, 27.0, worldRadius);
  float heightMist = (1.0 - smoothstep(-0.35, 1.25, vWorldPos.y)) * 0.10 * smoothstep(10.0, 21.0, worldRadius);
  float fogAmtDay = mix(0.08, 0.18, colorFactor);
  float fogFactor = clamp(distFog * mix(fogAmtDay, 0.30, localNight) + heightMist * mix(0.45, 1.0, localNight), 0.0, 0.34);
  vec3 dayAtmoColor   = srgbToLinear(vec3(0.96, 0.91, 0.80));
  vec3 nightAtmoColor = srgbToLinear(vec3(0.15, 0.15, 0.23));
  litHdr = mix(litHdr, mix(dayAtmoColor, nightAtmoColor, localNight), fogFactor);

  // Clean warm ivory hit flash on damage
  vec3 flashLin = srgbToLinear(vec3(1.0, 0.96, 0.87));
  litHdr = mix(litHdr, flashLin * 1.4, clamp(uFlash, 0.0, 1.0));

  // Output linear HDR radiance (PostProcessPipeline applies ACES Filmic + Linear->sRGB!)
  gl_FragColor = vec4(max(vec3(0.0), litHdr), finalAlpha);
}
`;

/** Build a painterly PBR ShaderMaterial bound to the shared global uniforms. */
export function createPainterlyMaterial(
  shared: PainterlyUniforms,
  opts: PainterlyMaterialOptions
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
      uUnitWashMap: shared.uUnitWashMap,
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
      uUnlitEnemySoftness: { value: opts.unlitEnemySoftness ?? 0.0 },
      uIsUnit: { value: opts.isUnit ? 1.0 : 0.0 },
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
    vertexColors: opts.vertexPaint ?? false,
  });
  return mat;
}

// ---------------------------------------------------------------------------
// Ink outlines (BackSide inverted hull) & architectural crease lines
// ---------------------------------------------------------------------------

// Ink lines read the baked light map so linework is heavy on the unlit pen-and-ink map
// and thins into a few broken accent strokes once watercolor light arrives.
const INK_LIT_GLSL = /* glsl */ `
uniform sampler2D uLightMap;
uniform float uHasLightMap;
uniform float uLightMapWorldHalf;

float inkLitAmount(vec3 worldPos) {
  if (uHasLightMap < 0.5) return 0.0;
  vec2 lmUv = clamp(worldPos.xz / (uLightMapWorldHalf * 2.0) + 0.5, 0.0, 1.0);
  return smoothstep(0.05, 0.72, texture2D(uLightMap, lmUv).r);
}
`;

const OUTLINE_VERTEX_SHADER = /* glsl */ `
uniform float uThickness;
uniform float uTime;
uniform float uIsFoliage;
uniform float uKeepInk;
uniform float uIsUnit;
${INK_LIT_GLSL}
varying float vWorldDist;
varying vec3 vWorldPos;
varying vec3 vLocalPos;
varying float vLit;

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
  vLocalPos = pos;
  vWorldDist = length(worldPos.xz);
  float lit = inkLitAmount(worldPos.xyz);
  vLit = lit;
  // Bold nib on the bare map, fine accent nib inside the painted clearing.
  // Enemies belong to the ink world, so keep a crisp fine dip-pen contour inside firelight too.
  float litThickness = mix(0.96, 0.34, lit * (1.0 - uKeepInk * 0.68));

  // Subtle dip-pen nib thickness wobble (+/- 12%) so borders read hand-inked, not uniform plastic.
  float wobble =
    sin(position.x * 11.3 + position.y * 9.7 + worldPos.z * 5.1) * 0.08 +
    cos(position.z * 13.1 - position.y * 7.9 + worldPos.x * 4.3) * 0.045;
  float nibWeight = 1.0 + clamp(wobble, -0.12, 0.14);

  // View-space normal extrusion avoids distortion on non-uniformly scaled meshes.
  vec4 baseMv = viewMatrix * worldPos;
  vec4 baseClip = projectionMatrix * baseMv;
  vec3 mvNormal = normalize(normalMatrix * instNormal);
  float distScale = clamp(-baseMv.z / 20.0, 0.72, 1.18);
  vec4 extMv = baseMv;
  extMv.xyz += mvNormal * (uThickness * litThickness * distScale * nibWeight);
  // Subtle storybook misregistered pen line nudge on critters (breaks robotic dead-center hull feel)
  if (uIsUnit > 0.5) {
    float nudge = 0.0028 * distScale;
    extMv.xy += vec2(nudge, -nudge * 0.65);
  }
  vec4 extClip = projectionMatrix * extMv;

  // Enforce a subtle minimum screen-space stroke width so thin/distant silhouettes
  // (lily pads, creek pebbles, cobbles, watermill wheel) stay continuous dip-pen ink
  // instead of breaking into sub-pixel dotted specks.
  float minNdc = 0.00145 * mix(1.0, 0.45, lit) * smoothstep(0.0018, 0.0055, uThickness) * nibWeight;
  if (minNdc > 0.0 && baseClip.w > 0.001 && extClip.w > 0.001) {
    vec2 deltaNdc = extClip.xy / extClip.w - baseClip.xy / baseClip.w;
    float lenNdc = length(deltaNdc);
    if (lenNdc > 1e-5 && lenNdc < minNdc) {
      extClip.xy += (deltaNdc / lenNdc) * (minNdc - lenNdc) * extClip.w;
    }
  }
  gl_Position = extClip;
}
`;

const OUTLINE_FRAGMENT_SHADER = /* glsl */ `
uniform vec3 uColor;
uniform float uKeepInk;

varying float vWorldDist;
varying vec3 vWorldPos;
varying vec3 vLocalPos;
varying float vLit;

void main() {
  // Pen lifts: the contour breaks up a little on bare map, and a lot inside lit watercolor.
  // Keep enemy sumi-ink contours crisp & continuous (anchored in local space so gaps never flicker).
  {
    vec3 cell = uKeepInk > 0.5 ? floor(vLocalPos * 18.0) : floor(vWorldPos * 6.5);
    float gap = fract(sin(dot(cell, vec3(12.9898, 78.233, 37.719))) * 43758.5453);
    float liftThresh = uKeepInk > 0.5 ? 0.08 : (0.12 + vLit * 0.40);
    if (gap < liftThresh) discard;
  }
  // Rich warm walnut-espresso dip-pen ink at the Fire focal center, lifting gracefully
  // toward finer warm sepia-graphite on distant/unlit arches, cliffs & river margins.
  float nibPressure =
    sin(vWorldPos.x * 17.3 + vWorldPos.z * 13.7 + vWorldPos.y * 9.1) * 0.5 +
    cos(vWorldPos.x * 7.1 - vWorldPos.z * 19.3) * 0.5;
  vec3 warmSepiaLift = uKeepInk > 0.5 ? vec3(0.34, 0.30, 0.27) : vec3(0.46, 0.38, 0.31);
  vec3 col = mix(uColor, warmSepiaLift, 0.14 + smoothstep(0.24, 0.92, nibPressure) * 0.28);

  // Clear aerial line hierarchy: hero clearing leads the eye; outer ink recedes gently
  vec3 graphiteUmber = uKeepInk > 0.5 ? vec3(0.34, 0.30, 0.27) : vec3(0.44, 0.38, 0.33);
  float distLift = smoothstep(4.8, 13.5, vWorldDist);
  col = mix(col, graphiteUmber, distLift * mix(0.62, 0.32, uKeepInk));
  // Unlit map ink is soft graphite-sepia; lit accents are softer still (enemies stay crisp sepia-charcoal!).
  col = mix(col, vec3(0.50, 0.43, 0.37), 0.34 * (1.0 - vLit) * (1.0 - uKeepInk));
  col = mix(col, mix(col, vec3(0.40, 0.31, 0.24), 0.45), vLit * (1.0 - uKeepInk));
  // Output linear HDR space to match the ACES Filmic post-processing pipeline
  gl_FragColor = vec4(pow(max(col, vec3(0.0)), vec3(2.2)), 1.0);
}
`;

/** Light-map uniforms shared by every ink outline / edge material (bound once by the engine). */
const inkLightUniforms = {
  uLightMap: { value: createZeroLightMapTexture() as THREE.Texture },
  uHasLightMap: { value: 0.0 },
  uLightMapWorldHalf: { value: LIGHTMAP_WORLD_HALF },
};

/** Point all ink linework at the live light map so it thins out inside lit areas. */
export function bindInkLightMap(texture: THREE.Texture): void {
  inkLightUniforms.uLightMap.value = texture;
  inkLightUniforms.uHasLightMap.value = 1.0;
  inkLightUniforms.uLightMapWorldHalf.value = LIGHTMAP_WORLD_HALF;
}

const outlineMaterialCache = new Map<string, THREE.ShaderMaterial>();
const flatEdgeMaterialCache = new Map<string, THREE.ShaderMaterial>();
const foliageOutlineCache = new WeakMap<object, Map<string, THREE.ShaderMaterial>>();

export interface InkOutlineOptions {
  isFoliage?: boolean;
  keepInk?: boolean;
  isUnit?: boolean;
  shared?: PainterlyUniforms;
}

/** Create (or reuse cached) BackSide inverted-hull ink outline ShaderMaterial. */
export function createInkOutlineMaterial(
  thickness = 0.022,
  color: string | number = PALETTE.inkBrown,
  opts?: InkOutlineOptions
): THREE.ShaderMaterial {
  const srgb = toSrgbColor(color);
  const isFoliage = Boolean(opts?.isFoliage && opts?.shared);
  const keepInk = Boolean(opts?.keepInk);
  const isUnit = Boolean(opts?.isUnit);
  const key = `${thickness.toFixed(4)}|${srgb.r.toFixed(3)},${srgb.g.toFixed(3)},${srgb.b.toFixed(3)}|${isFoliage ? 'F' : 'S'}|${keepInk ? 'K' : 'N'}|${isUnit ? 'U' : 'P'}`;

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
      uKeepInk: { value: keepInk ? 1.0 : 0.0 },
      uIsUnit: { value: isUnit ? 1.0 : 0.0 },
      ...inkLightUniforms,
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
  const srgb = toSrgbColor(color);
  const key = `${srgb.r.toFixed(3)},${srgb.g.toFixed(3)},${srgb.b.toFixed(3)}|${opacity.toFixed(3)}`;
  let lineMat = flatEdgeMaterialCache.get(key);
  if (!lineMat) {
    // Crease lines fade to faint accents inside lit watercolor, full strength on the bare map.
    lineMat = new THREE.ShaderMaterial({
      uniforms: {
        uColor: { value: srgb },
        uOpacity: { value: opacity },
        ...inkLightUniforms,
      },
      vertexShader: /* glsl */ `
varying vec3 vWorldPos;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorldPos = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`,
      fragmentShader: /* glsl */ `
uniform vec3 uColor;
uniform float uOpacity;
${INK_LIT_GLSL}
varying vec3 vWorldPos;
void main() {
  float lit = inkLitAmount(vWorldPos);
  float alpha = uOpacity * mix(0.80, 0.52, lit);
  gl_FragColor = vec4(pow(max(uColor, vec3(0.0)), vec3(2.2)), alpha);
}
`,
      transparent: true,
      depthWrite: false,
    });
    lineMat.userData.isOutlineShared = true;
    flatEdgeMaterialCache.set(key, lineMat);
  }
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
  for (const mat of flatEdgeMaterialCache.values()) {
    mat.dispose();
  }
  flatEdgeMaterialCache.clear();
}
