import * as THREE from 'three';
import { MAX_LIGHTS, PALETTE } from '../../game/constants';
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
  uTime: { value: number };
  uLightDir: { value: THREE.Vector3 };
  uParchmentGrain: { value: THREE.Texture };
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
    uTime: { value: 0.0 },
    uLightDir: { value: new THREE.Vector3(0.45, 0.85, 0.35).normalize() },
    uParchmentGrain: { value: getParchmentGrainTexture() },
  };
}

const VERTEX_SHADER = /* glsl */ `
uniform float uTime;
uniform float uIsFoliage;

varying vec3 vWorldPos;
varying vec3 vWorldNormal;
varying vec2 vUv;
varying vec3 vViewDir;

void main() {
  vec3 pos = position;
  vec4 baseWorld = modelMatrix * vec4(pos, 1.0);

  // Gentle organic storybook breeze sway for bushes & tree canopies
  if (uIsFoliage > 0.5) {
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
uniform float uTime;
uniform vec3 uLightDir;
uniform sampler2D uParchmentGrain;

uniform vec3 uBaseColor;
uniform sampler2D uMap;
uniform float uHasMap;
uniform vec2 uUvScale;
uniform vec3 uEmissive;
uniform float uEmissiveStrength;
uniform float uIsEnemy;
uniform float uIsWater;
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

  // 4. Subtle painterly cel/stepped diffuse shading + soft hemisphere fill
  float ndotl = dot(N, L);
  float softStep =
    smoothstep(-0.22, 0.18, ndotl) * 0.55 +
    smoothstep(0.28, 0.72, ndotl) * 0.45;
  float celShade = mix(0.70, 1.07, softStep);
  float upHemisphere = N.y * 0.5 + 0.5;
  celShade *= mix(0.90, 1.04, upHemisphere);

  float ndotv = clamp(dot(N, V), 0.0, 1.0);
  float rim = pow(max(1.0 - ndotv, 0.0), 2.8);

  // 5. Delicate world-anchored diagonal ink cross-hatch shading (no swimming on pan/zoom)
  vec2 hatchCoord = (vWorldPos.xz + vec2(vWorldPos.y * 0.65, vWorldPos.y * 0.65)) * 11.5;
  float h1 = sin((hatchCoord.x * 0.78 + hatchCoord.y * 0.62) * 1.05 + paperSample.a * 1.4);
  float h2 = sin((hatchCoord.x * 0.62 - hatchCoord.y * 0.78) * 1.05 - paperSample.a * 1.1);
  float hatchLineA = smoothstep(0.74, 0.96, h1);
  float hatchLineB = smoothstep(0.80, 0.98, h2);
  float shadowDepth = clamp(1.0 - softStep, 0.0, 1.0);
  float hatchMask = (hatchLineA * smoothstep(0.25, 0.85, shadowDepth) +
                     hatchLineB * smoothstep(0.62, 0.95, shadowDepth) * 0.55);
  float inkStrength = clamp(uInkBias + 0.18, 0.05, 0.42);
  vec3 inkBrown = vec3(0.1686, 0.1176, 0.0863); // #2B1E16

  // 6. Daytime blend (uNightFactor = 0): desaturated parchment #E8D5B7 -> lush watercolor
  float luma = dot(baseCol, vec3(0.299, 0.587, 0.114));
  vec3 parchment = vec3(0.9098, 0.8353, 0.7176); // #E8D5B7
  vec3 sepiaTarget = mix(parchment, uUnlitTint, uHasUnlitTint);
  vec3 unlitDay = mix(vec3(luma) * vec3(1.04, 0.96, 0.82), sepiaTarget * (0.72 + 0.34 * luma), 0.62);
  unlitDay *= mix(0.78, 1.05, softStep);
  // Subtle pen cross-hatching across unlit sepia sketchbook region
  float unlitHatch = hatchLineA * (0.14 + 0.24 * shadowDepth) + hatchLineB * 0.10 * shadowDepth;
  unlitDay = mix(unlitDay, inkBrown, clamp(unlitHatch * (0.65 + uInkBias), 0.0, 0.32));

  vec3 litDay = baseCol * celShade;
  litDay += vec3(0.06, 0.045, 0.015) * softStep; // soft warm sunlight kiss
  litDay = mix(litDay, litDay * 0.78 + inkBrown * 0.22, clamp(hatchMask * inkStrength * 0.55, 0.0, 0.16));
  vec3 dayColor = mix(unlitDay, litDay, colorFactor);

  // 7. Nighttime blend (uNightFactor = 1): moody readable #2A2E45 -> warm #FFB85C lantern bloom
  vec3 twilight = vec3(0.1647, 0.1804, 0.2706); // #2A2E45
  vec3 amberGlow = vec3(1.0, 0.7216, 0.3608);  // #FFB85C
  vec3 unlitNight = mix(vec3(luma) * twilight * 2.15, twilight * (0.80 + 0.48 * luma), 0.55);
  unlitNight *= mix(0.84, 1.14, upHemisphere * 0.65 + softStep * 0.35);
  // Preserve clear silhouettes at night with gentle cool moonlight rim
  unlitNight += vec3(0.14, 0.18, 0.30) * rim * 0.36;
  unlitNight = mix(unlitNight, vec3(0.09, 0.10, 0.17), clamp(hatchMask * 0.20, 0.0, 0.20));

  vec3 litNight = baseCol * mix(0.76, 1.06, celShade) * mix(vec3(1.02, 0.90, 0.76), amberGlow, 0.26);
  // Organic flickering lantern warmth pooling onto terrain & props
  litNight += amberGlow * amberBounce * 0.38;
  litNight += vec3(1.0, 0.85, 0.55) * rim * (0.12 + 0.22 * amberBounce);
  vec3 nightColor = mix(unlitNight, litNight, colorFactor);

  vec3 finalColor = mix(dayColor, nightColor, uNightFactor);

  // 8. Watercolor edge pigment pooling ring along the light-to-sepia transition
  if (uAlwaysLit < 0.5) {
    float edgeBand = smoothstep(0.12, 0.28, colorFactor) * (1.0 - smoothstep(0.32, 0.56, colorFactor));
    float pigmentMod = 0.65 + 0.55 * clamp(paperSample.a + edgeNoise * 0.35, 0.0, 1.0);
    vec3 dayRimPigment = vec3(0.49, 0.33, 0.20);   // warm sepia ink wash
    vec3 nightRimPigment = vec3(0.82, 0.46, 0.18); // toasted amber-russet halo
    vec3 rimPigment = mix(dayRimPigment, nightRimPigment, uNightFactor);
    finalColor = mix(finalColor, rimPigment, edgeBand * pigmentMod * mix(0.22, 0.28, uNightFactor));
  }

  // 9. Animated water foam crests & amber night sparkle
  if (uIsWater > 0.5) {
    vec3 dayFoam = mix(vec3(0.88, 0.84, 0.76), vec3(0.92, 0.98, 0.97), colorFactor);
    vec3 nightFoam = mix(vec3(0.36, 0.44, 0.58), vec3(1.0, 0.86, 0.62), colorFactor);
    vec3 foamCol = mix(dayFoam, nightFoam, uNightFactor);
    finalColor = mix(finalColor, foamCol, foamMask * (0.28 + 0.22 * colorFactor));
    float sparkle = pow(foamMask, 3.0) * (0.5 + 0.5 * sin(uTime * 5.2 + vWorldPos.x * 11.0 - vWorldPos.z * 9.0));
    finalColor += amberGlow * sparkle * amberBounce * uNightFactor * 0.55;
  }

  // 10. High-contrast charcoal/violet ink treatment for enemy raiders
  if (uIsEnemy > 0.5) {
    vec3 enemyDark = vec3(0.1412, 0.1137, 0.1804);   // #241D2E
    vec3 enemyViolet = vec3(0.3020, 0.2078, 0.3843); // #4D3562
    vec3 enemyBody = mix(enemyDark, mix(baseCol, enemyViolet, 0.42), 0.36 + 0.28 * softStep);
    // Slight dark velvet silhouette stays readable even in bright amber lantern pools
    finalColor = mix(enemyBody, enemyBody * 1.15 + amberGlow * 0.08 * amberBounce, colorFactor * 0.55);
    // Pale rim silhouette pops cleanly against both amber pools & twilight indigo
    vec3 enemyRim = mix(vec3(0.86, 0.76, 0.92), vec3(0.98, 0.86, 0.92), uNightFactor);
    finalColor += enemyRim * rim * 0.48;
  }

  // 11. Emissive lanterns / embers / glowing eyes stay luminous day & night
  if (uEmissiveStrength > 0.001) {
    float eFlicker = 1.0 + 0.08 * sin(uTime * 8.4 + vWorldPos.x * 4.2 + vWorldPos.z * 3.7);
    float nightBoost = mix(1.0, 1.38, uNightFactor);
    finalColor += uEmissive * uEmissiveStrength * eFlicker * nightBoost;
  }

  // 12. Subtle cotton parchment paper grain (~6–7%) across the entire diorama
  float grainMult = mix(1.0, clamp(0.84 + 0.24 * paperGrain, 0.86, 1.06), 0.52);
  finalColor *= grainMult;

  // 13. Radial parchment / twilight distance fade so far edges dissolve like watercolor
  float distFade = smoothstep(10.5, 25.0, length(vWorldPos.xz));
  vec3 dayPage = vec3(0.9098, 0.8353, 0.7176);   // #E8D5B7
  vec3 nightPage = vec3(0.1059, 0.1176, 0.1804); // #1B1E2E
  vec3 pageFadeCol = mix(dayPage, nightPage, uNightFactor);
  finalColor = mix(finalColor, pageFadeCol, distFade * 0.92);

  // 14. Clean warm ivory hit flash on damage
  vec3 flashIvory = vec3(1.0, 0.96, 0.87);
  finalColor = mix(finalColor, flashIvory, clamp(uFlash, 0.0, 1.0));

  gl_FragColor = vec4(clamp(finalColor, 0.0, 1.0), uAlpha);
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
      uTime: shared.uTime,
      uLightDir: shared.uLightDir,
      uParchmentGrain: shared.uParchmentGrain,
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
