import * as THREE from 'three';
import { MAX_LIGHTS, PALETTE, SEASON_THEMES } from '../../game/constants';
import type { SeasonTheme } from '../../game/types';
import { getParchmentGrainTexture } from '../textures';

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
  uNightFactor: { value: number };
  uNightSweep: { value: number };
  uTime: { value: number };
  uLightDir: { value: THREE.Vector3 };
  uParchmentGrain: { value: THREE.Texture };
  uSeasonParchment: { value: THREE.Color };
  uSeasonTwilight: { value: THREE.Color };
  uSeasonFoliage: { value: THREE.Color };
}

export interface HearthlightMaterialOptions {
  color: string | number;
  map?: THREE.Texture;
  uvScale?: [number, number];
  emissive?: string | number;
  emissiveStrength?: number;
  isEnemy?: boolean;
  isWater?: boolean;
  isFoliage?: boolean;
  isBloomCrown?: boolean;
  alpha?: number;
  doubleSided?: boolean;
  alwaysLit?: boolean;
  unlitTint?: string | number;
  inkBias?: number;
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

/**
 * Shared global uniform bundle referenced directly by every Hearthlight material.
 * Updating `uLights`, `uLightCount`, `uNightFactor`, or `uTime` once per frame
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
    uNightFactor: { value: 0.0 },
    uNightSweep: { value: 0.0 },
    uTime: { value: 0.0 },
    uLightDir: { value: new THREE.Vector3(0.45, 0.85, 0.35).normalize() },
    uParchmentGrain: { value: getParchmentGrainTexture() },
    uSeasonParchment: { value: toSrgbColor('#E8D5B7') },
    uSeasonTwilight: { value: toSrgbColor('#2A2E45') },
    uSeasonFoliage: { value: toSrgbColor('#8FAE62') },
  };
}

/** Update shared seasonal tint uniforms instantly using SEASON_THEMES. */
export function applySeasonThemeToUniforms(
  shared: HearthlightUniforms,
  theme: SeasonTheme
): void {
  const spec = SEASON_THEMES[theme] ?? SEASON_THEMES.autumn;
  shared.uSeasonParchment.value.copy(toSrgbColor(spec.parchment));
  shared.uSeasonTwilight.value.copy(toSrgbColor(spec.twilight));
  shared.uSeasonFoliage.value.copy(toSrgbColor(spec.foliageTint));
}

const VERTEX_SHADER = /* glsl */ `
#define MAX_LIGHTS ${MAX_LIGHTS}

uniform vec4 uLights[MAX_LIGHTS];
uniform int uLightCount;
uniform float uTime;
uniform float uIsFoliage;
uniform float uIsBloomCrown;

varying vec3 vWorldPos;
varying vec3 vWorldNormal;
varying vec2 vUv;
varying vec3 vViewDir;

void main() {
  vec3 pos = position;
  vec4 baseWorld = modelMatrix * vec4(pos, 1.0);

  // Bloom crown scales gently from hidden bare-branch bud into lush canopy as warm light arrives
  if (uIsBloomCrown > 0.5) {
    float crownLight = 0.0;
    vec3 originWorld = (modelMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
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

  // Gentle organic storybook breeze sway for bushes & tree canopies
  if (uIsFoliage > 0.5 || uIsBloomCrown > 0.5) {
    float heightMask = clamp((pos.y + 0.35) * 0.85, 0.15, 1.25);
    float phase = baseWorld.x * 1.9 + baseWorld.z * 1.45;
    float gust = sin(uTime * 1.65 + phase) * 0.65 + sin(uTime * 2.85 + phase * 1.7) * 0.35;
    pos.x += gust * 0.032 * heightMask;
    pos.z += cos(uTime * 1.35 + phase * 1.25) * 0.022 * heightMask;
    pos.y += sin(uTime * 2.1 + phase * 0.8) * 0.008 * heightMask;
  }

  vec4 worldPos = modelMatrix * vec4(pos, 1.0);
  vWorldPos = worldPos.xyz;
  // Safe inverse-transpose normal transform for diagonal non-uniform scales (GLSL ES 1.00 & 3.00)
  vec3 invScaleSq = 1.0 / max(
    vec3(0.0001),
    vec3(
      dot(modelMatrix[0].xyz, modelMatrix[0].xyz),
      dot(modelMatrix[1].xyz, modelMatrix[1].xyz),
      dot(modelMatrix[2].xyz, modelMatrix[2].xyz)
    )
  );
  vWorldNormal = normalize(mat3(modelMatrix) * (normal * invScaleSq));
  vUv = uv;
  vViewDir = normalize(cameraPosition - worldPos.xyz);

  gl_Position = projectionMatrix * viewMatrix * worldPos;
}
`;

const FRAGMENT_SHADER = /* glsl */ `
#define MAX_LIGHTS ${MAX_LIGHTS}

uniform vec4 uLights[MAX_LIGHTS];
uniform int uLightCount;
uniform float uNightFactor;
uniform float uNightSweep;
uniform float uTime;
uniform vec3 uLightDir;
uniform sampler2D uParchmentGrain;
uniform vec3 uSeasonParchment;
uniform vec3 uSeasonTwilight;
uniform vec3 uSeasonFoliage;

uniform vec3 uBaseColor;
uniform sampler2D uMap;
uniform float uHasMap;
uniform vec2 uUvScale;
uniform vec3 uEmissive;
uniform float uEmissiveStrength;
uniform float uIsEnemy;
uniform float uIsWater;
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
varying vec3 vViewDir;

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

float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 3; i++) {
    v += a * valueNoise(p);
    p = p * 2.03 + vec2(17.1, 31.7);
    a *= 0.5;
  }
  return v;
}

void main() {
  vec3 N = normalize(vWorldNormal);
  if (!gl_FrontFacing) {
    N = -N;
  }
  vec3 V = normalize(vViewDir);
  vec3 L = normalize(uLightDir);

  // Sample procedural paper texture (RGB = fibers, A = watercolor blotch)
  vec2 worldPaperUv = vWorldPos.xz * 0.24 + vWorldPos.yy * 0.16;
  vec4 paperSample = texture2D(uParchmentGrain, worldPaperUv);
  float screenPaper = texture2D(uParchmentGrain, gl_FragCoord.xy / 380.0).r;
  float paperGrain = mix(paperSample.r, screenPaper, 0.45);

  // 1. Base albedo (+ animated dual-layer ripples when water)
  vec2 scaledUv = vUv * uUvScale;
  vec3 baseCol = uBaseColor;
  float foamMask = 0.0;

  if (uIsWater > 0.5) {
    vec2 wUv1 = scaledUv + vec2(uTime * 0.065, sin(uTime * 0.45 + vWorldPos.x * 1.4) * 0.03);
    vec2 wUv2 = scaledUv * 1.18 + vec2(-uTime * 0.042 + 0.37, uTime * 0.025 + 0.19);
    vec3 tex1 = uHasMap > 0.5 ? texture2D(uMap, wUv1).rgb : uBaseColor;
    vec3 tex2 = uHasMap > 0.5 ? texture2D(uMap, wUv2).rgb : uBaseColor;
    vec3 waterMix = mix(tex1, tex2, 0.46);
    if (uHasMap > 0.5) {
      baseCol = mix(waterMix, waterMix * uBaseColor * 1.38, 0.42);
    }
    float rippleWave =
      sin(vWorldPos.x * 6.5 + uTime * 2.2 + valueNoise(vWorldPos.xz * 3.0) * 3.2) * 0.5 +
      sin(vWorldPos.z * 8.0 - uTime * 1.7 + vWorldPos.x * 2.2) * 0.5;
    foamMask = smoothstep(0.58, 0.92, rippleWave);
    float texFoam = smoothstep(0.72, 0.90, (tex1.r + tex1.g) * 0.5);
    foamMask = clamp(foamMask * 0.65 + texFoam * 0.55, 0.0, 1.0);
  } else if (uHasMap > 0.5) {
    vec3 texCol = texture2D(uMap, scaledUv).rgb;
    baseCol = uBaseColor * texCol;
  } else {
    // Subtle hand-painted watercolor pigment variation on untextured props
    float mottle = fbm(vWorldPos.xz * 3.6 + vWorldPos.y * 2.1);
    baseCol *= 0.91 + 0.18 * mottle;
  }

  // Apply seasonal foliage pigment tint subtly so switching Autumn / Frost / Spring feels alive
  if (uIsFoliage > 0.5 || uIsBloomCrown > 0.5) {
    baseCol = mix(baseCol, baseCol * 0.52 + uSeasonFoliage * 0.56, 0.34);
  }

  // 2. Organic brush-edge noise so light pools look painted with watercolors
  float edgeNoise = (fbm(vWorldPos.xz * 1.45) - 0.5) * 1.35 + (paperSample.a - 0.5) * 0.55;

  // 3. Dynamic Hearth/Lantern light pool bloom
  float colorFactor = 0.0;
  float amberBounce = 0.0;
  for (int i = 0; i < MAX_LIGHTS; i++) {
    if (i >= uLightCount) break;
    float rBase = uLights[i].w;
    if (rBase <= 0.001) continue;

    float dist = length(vWorldPos.xz - uLights[i].xz);
    float r = max(0.02, rBase + edgeNoise * 0.24);
    float f = 1.0 - smoothstep(max(0.0, r - 0.78), r, dist);
    colorFactor = max(colorFactor, f);

    // Soft warm amber pool & gentle per-lantern candle flicker
    float inner = 1.0 - smoothstep(0.0, r * 1.04, dist);
    float heightAtten = 1.0 - clamp(abs(vWorldPos.y - uLights[i].y) * 0.12, 0.0, 0.42);
    float flicker =
      0.94 +
      0.045 * sin(uTime * 7.0 + uLights[i].x * 3.1 + uLights[i].z * 2.3) +
      0.025 * sin(uTime * 13.3 + uLights[i].x * 5.7 - uLights[i].z * 4.1);
    amberBounce += inner * inner * heightAtten * flicker * 0.62;
  }
  amberBounce = min(amberBounce, 1.15);

  if (uAlwaysLit > 0.5) {
    colorFactor = 1.0;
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
    smoothstep(-0.22, 0.18, ndotl) * 0.55 +
    smoothstep(0.28, 0.72, ndotl) * 0.45;
  float celShade = mix(0.72, 1.06, softStep);
  float upHemisphere = N.y * 0.5 + 0.5;
  celShade *= mix(0.91, 1.04, upHemisphere);

  float ndotv = clamp(dot(N, V), 0.0, 1.0);
  float rim = pow(max(1.0 - ndotv, 0.0), 2.8);

  // 5. Delicate pen-and-ink diagonal cross-hatch ONLY in genuinely shaded crevices / low NdotL
  vec2 hatchCoord = (vWorldPos.xz + vec2(vWorldPos.y * 0.42, -vWorldPos.y * 0.36)) * 22.0;
  float h1 = sin((hatchCoord.x * 0.819 + hatchCoord.y * 0.574) + paperSample.a * 1.15);
  float h2 = sin((hatchCoord.x * 0.574 - hatchCoord.y * 0.819) - paperSample.a * 0.95);
  float hatchLineA = smoothstep(0.80, 0.97, h1);
  float hatchLineB = smoothstep(0.84, 0.98, h2);
  // Strictly gate out bright flat/gentle-slope parchment (edge0 < edge1!)
  float shadeGate = 1.0 - smoothstep(0.25, 0.62, ndotl);
  float shadowDepth = clamp(1.0 - softStep, 0.0, 1.0) * shadeGate;
  float hatchMask = (hatchLineA * smoothstep(0.18, 0.78, shadowDepth) +
                     hatchLineB * smoothstep(0.55, 0.95, shadowDepth) * 0.45);
  float inkStrength = clamp(uInkBias * 0.75 + 0.08, 0.03, 0.28);
  vec3 inkBrown = vec3(0.1686, 0.1176, 0.0863); // #2B1E16

  // 6. Daytime blend (uNightFactor = 0): warm sun-washed sketchbook sepia -> lush watercolor
  float luma = dot(baseCol, vec3(0.299, 0.587, 0.114));
  vec3 parchment = uSeasonParchment;
  vec3 warmMeadowSepia = vec3(0.8667, 0.8157, 0.7020); // #DDD0B3 sun-washed sepia
  vec3 sepiaTarget = mix(mix(parchment, warmMeadowSepia, 0.42), uUnlitTint, uHasUnlitTint * 0.58);
  vec3 unlitDay = mix(vec3(luma) * vec3(1.06, 0.96, 0.80), sepiaTarget * (0.78 + 0.30 * luma), 0.66);
  // Recognizable dusty teal-sepia creek tint even when unlit during Day
  if (uIsWater > 0.5) {
    vec3 unlitWaterDay = vec3(0.6078, 0.6627, 0.6588); // #9BA9A8
    unlitDay = mix(unlitWaterDay * (0.86 + 0.24 * luma), sepiaTarget * 0.92, 0.22);
  }
  unlitDay *= mix(0.84, 1.04, softStep);
  // Delicate pen cross-hatching ONLY in shaded crevices of unlit region
  float unlitHatch = hatchMask * (0.35 + 0.65 * shadowDepth);
  unlitDay = mix(unlitDay, inkBrown, clamp(unlitHatch * (0.32 + uInkBias * 0.55), 0.0, 0.16));

  vec3 litDay = baseCol * celShade;
  litDay += vec3(0.06, 0.045, 0.015) * softStep; // soft warm sunlight kiss
  litDay = mix(litDay, litDay * 0.84 + inkBrown * 0.16, clamp(hatchMask * inkStrength * 0.45, 0.0, 0.12));
  vec3 dayColor = mix(unlitDay, litDay, colorFactor);

  // 7. Nighttime blend (uNightFactor = 1): moody seasonal twilight -> warm #FFB85C lantern bloom
  vec3 twilight = uSeasonTwilight;
  vec3 amberGlow = vec3(1.0, 0.7216, 0.3608);  // #FFB85C
  vec3 unlitNight = mix(vec3(luma) * twilight * 2.15, twilight * (0.80 + 0.48 * luma), 0.55);
  if (uIsWater > 0.5) {
    vec3 unlitWaterNight = vec3(0.1725, 0.2275, 0.3216); // #2C3A52 moody indigo-slate
    unlitNight = mix(unlitWaterNight * (0.88 + 0.28 * luma), twilight, 0.25);
  }
  unlitNight *= mix(0.84, 1.14, upHemisphere * 0.65 + softStep * 0.35);
  // Preserve clear silhouettes at night with gentle cool moonlight rim
  unlitNight += vec3(0.14, 0.18, 0.30) * rim * 0.36;
  unlitNight = mix(unlitNight, vec3(0.09, 0.10, 0.17), clamp(hatchMask * 0.16, 0.0, 0.14));

  vec3 litNight = baseCol * mix(0.76, 1.06, celShade) * mix(vec3(1.02, 0.90, 0.76), amberGlow, 0.26);
  // Organic flickering lantern warmth pooling onto terrain & props
  litNight += amberGlow * amberBounce * 0.36;
  litNight += vec3(1.0, 0.85, 0.55) * rim * (0.12 + 0.20 * amberBounce);
  vec3 nightColor = mix(unlitNight, litNight, colorFactor);

  vec3 finalColor = mix(dayColor, nightColor, localNight);

  // 8. Watercolor edge pigment pooling ring along the light-to-sepia transition
  if (uAlwaysLit < 0.5) {
    float edgeBand = smoothstep(0.12, 0.28, colorFactor) * (1.0 - smoothstep(0.32, 0.56, colorFactor));
    float pigmentMod = 0.65 + 0.55 * clamp(paperSample.a + edgeNoise * 0.35, 0.0, 1.0);
    vec3 dayRimPigment = vec3(0.49, 0.33, 0.20);   // warm sepia ink wash
    vec3 nightRimPigment = vec3(0.82, 0.46, 0.18); // toasted amber-russet halo
    vec3 rimPigment = mix(dayRimPigment, nightRimPigment, localNight);
    finalColor = mix(finalColor, rimPigment, edgeBand * pigmentMod * mix(0.20, 0.26, localNight));
  }

  // 9. Animated water foam crests & amber night sparkle
  if (uIsWater > 0.5) {
    vec3 dayFoam = mix(vec3(0.84, 0.84, 0.80), vec3(0.92, 0.98, 0.97), colorFactor);
    vec3 nightFoam = mix(vec3(0.36, 0.46, 0.60), vec3(1.0, 0.86, 0.62), colorFactor);
    vec3 foamCol = mix(dayFoam, nightFoam, localNight);
    finalColor = mix(finalColor, foamCol, foamMask * (0.28 + 0.22 * colorFactor));
    float sparkle = pow(foamMask, 3.0) * (0.5 + 0.5 * sin(uTime * 5.2 + vWorldPos.x * 11.0 - vWorldPos.z * 9.0));
    finalColor += amberGlow * sparkle * amberBounce * localNight * 0.52;
  }

  // 10. High-contrast charcoal/violet ink treatment for enemy raiders
  if (uIsEnemy > 0.5) {
    vec3 enemyDark = vec3(0.1412, 0.1137, 0.1804);   // #241D2E
    vec3 enemyViolet = vec3(0.3020, 0.2078, 0.3843); // #4D3562
    vec3 enemyBody = mix(enemyDark, mix(baseCol, enemyViolet, 0.42), 0.36 + 0.28 * softStep);
    // Slight dark velvet silhouette stays readable even in bright amber lantern pools
    finalColor = mix(enemyBody, enemyBody * 1.15 + amberGlow * 0.08 * amberBounce, colorFactor * 0.55);
    // Pale rim silhouette pops cleanly against both amber pools & twilight indigo
    vec3 enemyRim = mix(vec3(0.86, 0.76, 0.92), vec3(0.98, 0.86, 0.92), localNight);
    finalColor += enemyRim * rim * 0.48;
  }

  // 11. Emissive lanterns / embers / glowing eyes stay luminous day & night
  if (uEmissiveStrength > 0.001) {
    float eFlicker = 1.0 + 0.08 * sin(uTime * 8.4 + vWorldPos.x * 4.2 + vWorldPos.z * 3.7);
    float nightBoost = mix(1.0, 1.38, localNight);
    finalColor += uEmissive * uEmissiveStrength * eFlicker * nightBoost;
  }

  // 12. Subtle cotton parchment paper grain (~6–7%) across the entire diorama
  float grainMult = mix(1.0, clamp(0.84 + 0.24 * paperGrain, 0.86, 1.06), 0.50);
  finalColor *= grainMult;

  // 13. Radial parchment / twilight distance fade so far hills dissolve seamlessly
  float distFade = smoothstep(10.0, 21.0, length(vWorldPos.xz));
  vec3 dayPage = uSeasonParchment;
  vec3 nightPage = uSeasonTwilight * 0.65;
  vec3 pageFadeCol = mix(dayPage, nightPage, localNight);
  finalColor = mix(finalColor, pageFadeCol, distFade * 0.94);

  // 14. Clean warm ivory hit flash on damage
  vec3 flashIvory = vec3(1.0, 0.96, 0.87);
  finalColor = mix(finalColor, flashIvory, clamp(uFlash, 0.0, 1.0));

  gl_FragColor = vec4(clamp(finalColor, 0.0, 1.0), finalAlpha);
}
`;

/** Build a Hearthlight painterly ShaderMaterial bound to the shared global uniforms. */
export function createHearthlightMaterial(
  shared: HearthlightUniforms,
  opts: HearthlightMaterialOptions
): THREE.ShaderMaterial {
  const alpha = opts.alpha ?? 1.0;
  const isTransparent = alpha < 0.999;

  const mat = new THREE.ShaderMaterial({
    uniforms: {
      // Shared references (updated once per frame by DioramaEngine)
      uLights: shared.uLights,
      uLightCount: shared.uLightCount,
      uNightFactor: shared.uNightFactor,
      uNightSweep: shared.uNightSweep,
      uTime: shared.uTime,
      uLightDir: shared.uLightDir,
      uParchmentGrain: shared.uParchmentGrain,
      uSeasonParchment: shared.uSeasonParchment,
      uSeasonTwilight: shared.uSeasonTwilight,
      uSeasonFoliage: shared.uSeasonFoliage,
      // Per-material parameters
      uBaseColor: { value: toSrgbColor(opts.color) },
      uMap: { value: opts.map ?? null },
      uHasMap: { value: opts.map ? 1.0 : 0.0 },
      uUvScale: { value: new THREE.Vector2(opts.uvScale?.[0] ?? 1.0, opts.uvScale?.[1] ?? 1.0) },
      uEmissive: { value: toSrgbColor(opts.emissive ?? 0x000000) },
      uEmissiveStrength: { value: opts.emissiveStrength ?? 0.0 },
      uIsEnemy: { value: opts.isEnemy ? 1.0 : 0.0 },
      uIsWater: { value: opts.isWater ? 1.0 : 0.0 },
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

void main() {
  // View-space normal extrusion avoids distortion on non-uniformly scaled meshes.
  // Scale gently with distance so hand-inked contours hold consistent visual weight across zoom levels.
  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
  vec3 mvNormal = normalize(normalMatrix * normal);
  float distScale = clamp(-mvPosition.z / 20.0, 0.72, 1.45);
  mvPosition.xyz += mvNormal * (uThickness * distScale);
  gl_Position = projectionMatrix * mvPosition;
}
`;

const OUTLINE_FRAGMENT_SHADER = /* glsl */ `
uniform vec3 uColor;

void main() {
  gl_FragColor = vec4(uColor, 1.0);
}
`;

const outlineMaterialCache = new Map<string, THREE.ShaderMaterial>();

/** Create (or reuse cached) BackSide inverted-hull ink outline ShaderMaterial. */
export function createInkOutlineMaterial(
  thickness = 0.022,
  color: string | number = PALETTE.inkBrown
): THREE.ShaderMaterial {
  const srgb = toSrgbColor(color);
  const key = `${thickness.toFixed(4)}|${srgb.r.toFixed(3)},${srgb.g.toFixed(3)},${srgb.b.toFixed(3)}`;
  const cached = outlineMaterialCache.get(key);
  if (cached) return cached;

  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uThickness: { value: thickness },
      uColor: { value: srgb },
    },
    vertexShader: OUTLINE_VERTEX_SHADER,
    fragmentShader: OUTLINE_FRAGMENT_SHADER,
    side: THREE.BackSide,
    depthWrite: true,
  });
  mat.userData.isOutlineShared = true;
  outlineMaterialCache.set(key, mat);
  return mat;
}

/**
 * Attach a matching BackSide ink outline child mesh with raycasting disabled.
 * Marks geometry & outline material as shared so `disposeObject3D()` stays safe.
 */
export function addInkOutline(
  mesh: THREE.Mesh,
  thickness = 0.022,
  color: string | number = PALETTE.inkBrown
): THREE.Mesh {
  const outlineMat = createInkOutlineMaterial(thickness, color);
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
