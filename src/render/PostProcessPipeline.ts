import { TURN_FRAG, type LightTurn } from './turnPass';
import * as THREE from 'three';
import { getParchmentGrainTexture } from './textures';
import { GRID_SIZE, TILE_SIZE } from '../game/constants';
import { mixPaintbox } from './pigments';
import { woodsView } from './mistyWoods';
import { LABEL_LAYER, WATERCOLOR_FRAG } from './watercolorPass';

export type QualityTier = 'high' | 'balanced' | 'low';

/**
 * Real-time AAA HDR Post-Processing Pipeline for the diorama.
 *
 * Passes:
 *   1. Scene HDR target (HalfFloat + DepthTexture) with Halton(2,3) TAA jitter
 *   2. Half-res Screen-Space Ambient Occlusion (SSAO / Contact Shadows)
 *   3. Multi-level HDR Bloom (bright-pass soft-knee + separable Gaussian pyramid)
 *   4. Screen-space Velocity-Based Motion Blur (depth-reconstructed prev/curr VP)
 *   5. Temporal Anti-Aliasing (ping-pong history + 3x3 YCoCg neighborhood clamp)
 *   6. Final Cinematic Composite: ACES Filmic tone mapping, split-tone grading,
 *      subtle edge chromatic aberration, vignette, micro-sharpen, sRGB + dither.
 */

const FULLSCREEN_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

// ---------------------------------------------------------------------------
// 1. SSAO (Contact Shadows)
// ---------------------------------------------------------------------------
const SSAO_FRAG = /* glsl */ `
uniform sampler2D uDepth;
uniform vec2 uTexelSize;
uniform float uNear;
uniform float uFar;
uniform float uStrength;
uniform float uRadius;

varying vec2 vUv;

float linearizeDepth(float d) {
  float z = d * 2.0 - 1.0;
  return (2.0 * uNear * uFar) / (uFar + uNear - z * (uFar - uNear));
}

float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

void main() {
  float centerRaw = texture2D(uDepth, vUv).r;
  if (centerRaw >= 0.9999) {
    gl_FragColor = vec4(1.0);
    return;
  }
  float centerZ = linearizeDepth(centerRaw);

  // Clean fixed rotation angle (zero salt-and-pepper pixel noise in contact shadows)
  const float ang = 0.48;
  float ca = cos(ang);
  float sa = sin(ang);
  mat2 rot = mat2(ca, -sa, sa, ca);

  vec2 disk[8];
  disk[0] = vec2(-0.707, -0.707);
  disk[1] = vec2( 0.707, -0.707);
  disk[2] = vec2(-0.707,  0.707);
  disk[3] = vec2( 0.707,  0.707);
  disk[4] = vec2(-1.0,    0.0);
  disk[5] = vec2( 1.0,    0.0);
  disk[6] = vec2( 0.0,   -1.0);
  disk[7] = vec2( 0.0,    1.0);

  // Scale screen radius inversely with depth so contact shadows stay physically sized
  float screenR = clamp((uRadius * 26.0) / max(4.0, centerZ), 2.5, 18.0);
  float occ = 0.0;
  float total = 0.0;

  for (int i = 0; i < 8; i++) {
    vec2 ofs = rot * disk[i] * uTexelSize * screenR;
    vec2 suv = clamp(vUv + ofs, 0.0, 1.0);
    float sRaw = texture2D(uDepth, suv).r;
    if (sRaw >= 0.9999) continue;
    float sZ = linearizeDepth(sRaw);
    float diff = centerZ - sZ;
    // Ignore large depth jumps (background sky) & tiny self-intersection noise
    float rangeCheck = smoothstep(0.0, 1.0, 1.4 / (abs(diff) + 0.08));
    if (diff > 0.035 && diff < 1.8) {
      occ += smoothstep(0.035, 0.42, diff) * rangeCheck;
    }
    total += 1.0;
  }

  float ao = total > 0.0 ? 1.0 - (occ / total) * uStrength : 1.0;
  // Fade AO gently in the far background
  float distFade = smoothstep(55.0, 26.0, centerZ);
  ao = mix(1.0, clamp(ao, 0.25, 1.0), distFade);
  gl_FragColor = vec4(ao, ao, ao, 1.0);
}
`;

// ---------------------------------------------------------------------------
// 2. HDR Bloom Bright-Pass + Separable Gaussian Blur
// ---------------------------------------------------------------------------
const BLOOM_BRIGHT_FRAG = /* glsl */ `
uniform sampler2D uInput;
uniform float uThreshold;
uniform float uKnee;
uniform vec2 uTexelSize;

varying vec2 vUv;

void main() {
  // 4-tap box downsample reduces firefly shimmer into bloom
  vec3 c0 = texture2D(uInput, vUv + uTexelSize * vec2(-0.5, -0.5)).rgb;
  vec3 c1 = texture2D(uInput, vUv + uTexelSize * vec2( 0.5, -0.5)).rgb;
  vec3 c2 = texture2D(uInput, vUv + uTexelSize * vec2(-0.5,  0.5)).rgb;
  vec3 c3 = texture2D(uInput, vUv + uTexelSize * vec2( 0.5,  0.5)).rgb;
  vec3 col = (c0 + c1 + c2 + c3) * 0.25;
  col = min(col, vec3(8.0));

  float brightness = max(col.r, max(col.g, col.b));
  float soft = brightness - uThreshold + uKnee;
  soft = clamp(soft, 0.0, 2.0 * uKnee);
  soft = (soft * soft) / max(0.0001, 4.0 * uKnee);
  float contrib = max(soft, brightness - uThreshold) / max(0.0001, brightness);
  gl_FragColor = vec4(col * max(0.0, contrib), 1.0);
}
`;

const BLUR_FRAG = /* glsl */ `
uniform sampler2D uInput;
uniform vec2 uDirection;
uniform vec2 uTexelSize;

varying vec2 vUv;

void main() {
  vec2 stepUv = uDirection * uTexelSize;
  vec3 sum = texture2D(uInput, vUv).rgb * 0.227027;
  sum += texture2D(uInput, vUv + stepUv * 1.384615).rgb * 0.316216;
  sum += texture2D(uInput, vUv - stepUv * 1.384615).rgb * 0.316216;
  sum += texture2D(uInput, vUv + stepUv * 3.230769).rgb * 0.070270;
  sum += texture2D(uInput, vUv - stepUv * 3.230769).rgb * 0.070270;
  gl_FragColor = vec4(sum, 1.0);
}
`;

// ---------------------------------------------------------------------------
// 3. Velocity-Based Motion Blur
// ---------------------------------------------------------------------------
const MOTION_BLUR_FRAG = /* glsl */ `
uniform sampler2D uInput;
uniform sampler2D uDepth;
uniform mat4 uInvCurrVP;
uniform mat4 uPrevVP;
uniform float uIntensity;

varying vec2 vUv;

void main() {
  vec3 centerCol = texture2D(uInput, vUv).rgb;
  float d = texture2D(uDepth, vUv).r;

  vec4 ndcCurr = vec4(vUv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0);
  vec4 worldPos = uInvCurrVP * ndcCurr;
  worldPos /= max(0.00001, worldPos.w);
  vec4 prevClip = uPrevVP * worldPos;
  vec2 prevUv = (prevClip.xy / max(0.00001, prevClip.w)) * 0.5 + 0.5;

  vec2 vel = (vUv - prevUv) * uIntensity;
  float speed = length(vel);
  if (speed < 0.00045) {
    gl_FragColor = vec4(centerCol, 1.0);
    return;
  }
  vel = normalize(vel) * min(speed, 0.016);

  vec3 accum = centerCol;
  float weight = 1.0;
  for (int i = 1; i <= 3; i++) {
    float t = float(i) / 3.0;
    float w = 1.0 - t * 0.45;
    accum += texture2D(uInput, clamp(vUv + vel * t, 0.0, 1.0)).rgb * w;
    accum += texture2D(uInput, clamp(vUv - vel * t, 0.0, 1.0)).rgb * w;
    weight += w * 2.0;
  }
  gl_FragColor = vec4(accum / weight, 1.0);
}
`;

// ---------------------------------------------------------------------------
// 4. Temporal Anti-Aliasing (TAA) with 3x3 YCoCg Neighborhood Clamp
// ---------------------------------------------------------------------------
const TAA_FRAG = /* glsl */ `
uniform sampler2D uCurrent;
uniform sampler2D uHistory;
uniform sampler2D uDepth;
uniform mat4 uInvCurrVP;
uniform mat4 uPrevVP;
uniform vec2 uTexelSize;
uniform float uHasHistory;
uniform float uBlend;

varying vec2 vUv;

vec3 rgbToYCoCg(vec3 c) {
  float y  = dot(c, vec3( 0.25, 0.5,  0.25));
  float co = dot(c, vec3( 0.5,  0.0, -0.5));
  float cg = dot(c, vec3(-0.25, 0.5, -0.25));
  return vec3(y, co, cg);
}

vec3 yCoCgToRgb(vec3 c) {
  float t = c.x - c.z;
  return vec3(t + c.y, c.x + c.z, t - c.y);
}

void main() {
  vec3 curr = texture2D(uCurrent, vUv).rgb;
  if (uHasHistory < 0.5) {
    gl_FragColor = vec4(curr, 1.0);
    return;
  }

  // Reproject using unjittered camera matrices
  float d = texture2D(uDepth, vUv).r;
  vec4 ndcCurr = vec4(vUv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0);
  vec4 worldPos = uInvCurrVP * ndcCurr;
  worldPos /= max(0.00001, worldPos.w);
  vec4 prevClip = uPrevVP * worldPos;
  vec2 prevUv = (prevClip.xy / max(0.00001, prevClip.w)) * 0.5 + 0.5;

  if (prevUv.x < 0.0 || prevUv.x > 1.0 || prevUv.y < 0.0 || prevUv.y > 1.0) {
    gl_FragColor = vec4(curr, 1.0);
    return;
  }

  vec3 hist = texture2D(uHistory, prevUv).rgb;

  // 3x3 YCoCg neighborhood min/max clamp prevents ghosting on moving critters & ink lines
  vec3 cMin = vec3(999.0);
  vec3 cMax = vec3(-999.0);
  for (int y = -1; y <= 1; y++) {
    for (int x = -1; x <= 1; x++) {
      vec3 s = texture2D(uCurrent, vUv + vec2(float(x), float(y)) * uTexelSize).rgb;
      vec3 yc = rgbToYCoCg(s);
      cMin = min(cMin, yc);
      cMax = max(cMax, yc);
    }
  }
  vec3 histYc = clamp(rgbToYCoCg(hist), cMin, cMax);
  hist = max(vec3(0.0), yCoCgToRgb(histYc));

  // Reduce history weight slightly under fast motion for crisp responsiveness
  float velLen = length(vUv - prevUv);
  float alpha = clamp(uBlend - velLen * 14.0, 0.18, uBlend);
  vec3 outCol = mix(curr, hist, alpha);
  gl_FragColor = vec4(outCol, 1.0);
}
`;

// ---------------------------------------------------------------------------
// 5. Final Cinematic Composite Pass
// ---------------------------------------------------------------------------
const COMPOSITE_FRAG = /* glsl */ `
uniform sampler2D uScene;
uniform sampler2D uBloom1;
uniform sampler2D uBloom2;
uniform sampler2D uBloom3;
uniform sampler2D uAo;
uniform sampler2D uParchmentGrain;
uniform vec2 uTexelSize;
uniform float uNightFactor;
uniform float uExposure;
uniform float uBloomStrength;
uniform float uAoStrength;
uniform float uTime;

varying vec2 vUv;

vec3 acesFilm(vec3 x) {
  const float a = 2.51;
  const float b = 0.03;
  const float c = 2.43;
  const float d = 0.59;
  const float e = 0.14;
  return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
}

vec3 linearToSRGB(vec3 c) {
  vec3 lo = c * 12.92;
  vec3 hi = 1.055 * pow(max(c, vec3(0.0)), vec3(1.0 / 2.4)) - 0.055;
  return mix(lo, hi, step(vec3(0.0031308), c));
}

float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

float vNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash12(i), hash12(i + vec2(1.0, 0.0)), u.x),
    mix(hash12(i + vec2(0.0, 1.0)), hash12(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}

// Subtle cold-press paper tooth (no cloudy blotch layer over the world-space canvas grain)
float coldPressTooth(vec2 px) {
  vec4 p = texture2D(uParchmentGrain, px * (1.0 / 512.0));
  return (p.r - 0.84) * 0.72;
}

void main() {
  // Subtle damp-paper edge wobble (~0.65 px) so straight low-poly silhouettes soften
  // like watercolor & ink soaking gently into cold-press cotton paper.
  vec2 centered = vUv - 0.5;
  vec2 paperN = texture2D(uParchmentGrain, vUv * 5.2).rb - 0.5;
  vec2 bleedUv = clamp(vUv + paperN * uTexelSize * 1.15, vec2(0.0), vec2(1.0));
  vec3 baseCol = texture2D(uScene, bleedUv).rgb;

  // Cross-neighborhood samples for gentle capillary pigment edge-pooling
  vec3 n = texture2D(uScene, bleedUv + vec2(0.0,  uTexelSize.y)).rgb;
  vec3 s = texture2D(uScene, bleedUv + vec2(0.0, -uTexelSize.y)).rgb;
  vec3 e = texture2D(uScene, bleedUv + vec2( uTexelSize.x, 0.0)).rgb;
  vec3 w = texture2D(uScene, bleedUv + vec2(-uTexelSize.x, 0.0)).rgb;

  // Subtle pigment edge-pooling restricted to colored washes (keeps neutral ink lines razor-sharp)
  float cLum = dot(baseCol, vec3(0.2126, 0.7152, 0.0722));
  float nLum = dot(n, vec3(0.2126, 0.7152, 0.0722));
  float sLum = dot(s, vec3(0.2126, 0.7152, 0.0722));
  float eLum = dot(e, vec3(0.2126, 0.7152, 0.0722));
  float wLum = dot(w, vec3(0.2126, 0.7152, 0.0722));
  float avgLum = (nLum + sLum + eLum + wLum) * 0.25;
  float edgeDrop = clamp((avgLum - cLum) * 4.2, 0.0, 1.0);
  float edgeSpread = clamp(
    (abs(nLum - sLum) + abs(eLum - wLum)) * 1.8,
    0.0,
    1.0
  );
  float midtoneMask = smoothstep(0.05, 0.22, cLum) * (1.0 - smoothstep(0.75, 1.35, cLum));
  float maxC = max(baseCol.r, max(baseCol.g, baseCol.b));
  float minC = min(baseCol.r, min(baseCol.g, baseCol.b));
  float chromaMask = smoothstep(0.08, 0.30, maxC - minC);
  // Allow both colored watercolor washes AND neutral sumi/ash enemy washes to pool gently at edges
  float inkWashMask = smoothstep(0.06, 0.16, cLum) * (1.0 - smoothstep(0.55, 0.78, cLum)) * 0.58;
  float poolAmt = (edgeDrop * 0.65 + edgeSpread * 0.35) * midtoneMask * max(chromaMask, inkWashMask);
  poolAmt *= mix(0.18, 0.12, uNightFactor);
  vec3 pooled = baseCol * baseCol;
  float poolMix = clamp(poolAmt, 0.0, 0.20);
  baseCol = mix(baseCol, max(pooled * 1.15, baseCol * 0.70), poolMix);

  // Warm grounded SSAO contact shadows (protected off bright lantern flames)
  float ao = texture2D(uAo, vUv).r;
  float luma = dot(baseCol, vec3(0.2126, 0.7152, 0.0722));
  float emissiveProtect = smoothstep(0.85, 1.55, luma);
  float aoFactor = mix(1.0, ao, uAoStrength * (1.0 - emissiveProtect));
  vec3 aoTint = mix(vec3(0.60, 0.58, 0.56), vec3(0.66, 0.64, 0.76), uNightFactor);
  baseCol *= mix(aoTint, vec3(1.0), aoFactor);

  // Tight, delicate HDR bloom concentrated on flames & lantern glass
  vec3 b1 = texture2D(uBloom1, vUv).rgb;
  vec3 b2 = texture2D(uBloom2, vUv).rgb;
  vec3 b3 = texture2D(uBloom3, vUv).rgb;
  vec3 bloom = b1 * 0.65 + b2 * 0.24 + b3 * 0.08;
  vec3 bloomTint = mix(vec3(1.04, 0.96, 0.85), vec3(1.02, 0.95, 0.86), uNightFactor);
  baseCol += bloom * bloomTint * uBloomStrength;

  // Barely-there directional atmospheric warmth (no bleached corner wash)
  vec2 sunUv = mix(vec2(0.82, 0.88), vec2(0.24, 0.86), uNightFactor);
  float sunDist = length((vUv - sunUv) * vec2(1.2, 1.0));
  float atmoGlow = exp(-sunDist * 3.2);
  vec3 dayGlow = vec3(1.0, 0.88, 0.68) * 0.022;
  vec3 nightGlow = vec3(0.26, 0.28, 0.44) * 0.028;
  baseCol += mix(dayGlow, nightGlow, uNightFactor) * atmoGlow;

  // Adaptive exposure + ACES Filmic tone mapping
  vec3 mapped = acesFilm(baseCol * uExposure);

  // Watercolor-first split-tone grading:
  //   Day: warm archival parchment & sepia shadows, creamy sunlit highlights
  //   Night: velvety dusty plum-indigo sumi shadows, soft amber lantern highlights
  float mLuma = dot(mapped, vec3(0.2126, 0.7152, 0.0722));
  float shadowW = 1.0 - smoothstep(0.06, 0.54, mLuma);
  float highW = smoothstep(0.45, 0.98, mLuma);
  vec3 dayShadowTint   = vec3(1.01, 0.97, 0.91);
  vec3 dayHighTint     = vec3(1.03, 1.00, 0.94);
  vec3 nightShadowTint = vec3(0.96, 0.92, 1.02);
  vec3 nightHighTint   = vec3(1.02, 0.99, 0.97);
  mapped *= mix(
    vec3(1.0),
    mix(dayShadowTint, nightShadowTint, uNightFactor),
    shadowW * mix(0.42, 0.48, uNightFactor)
  );
  mapped *= mix(
    vec3(1.0),
    mix(dayHighTint, nightHighTint, uNightFactor),
    highW * mix(0.26, 0.34, uNightFactor)
  );

  // Crisp storybook contrast & balanced fresh watercolor saturation (richness from value, not neon chroma)
  mapped = mix(mapped, mapped * mapped * (3.0 - 2.0 * mapped), mix(0.34, 0.20, uNightFactor));
  float sat = dot(mapped, vec3(0.2126, 0.7152, 0.0722));
  mapped = mix(vec3(sat), mapped, mix(1.05, 1.04, uNightFactor));

  // Gentle parchment/storybook edge vignette framing the diorama clearing
  float vig = smoothstep(1.16, 0.36, length(centered * vec2(1.14, 1.04)));
  float vigStrength = mix(0.03, 0.26, uNightFactor);
  mapped *= mix(1.0 - vigStrength, 1.0, vig);

  // Encode Linear HDR -> sRGB
  vec3 srgb = linearToSRGB(clamp(mapped, 0.0, 1.0));

  // Preserve warm creamy canvas paper tone past ACES highlight shoulder compression
  float sLuma = dot(srgb, vec3(0.2126, 0.7152, 0.0722));
  float sMax = max(srgb.r, max(srgb.g, srgb.b));
  float sMin = min(srgb.r, min(srgb.g, srgb.b));
  float creamPaperMask =
    smoothstep(0.68, 0.86, sLuma) *
    (1.0 - smoothstep(0.10, 0.24, sMax - sMin)) *
    (1.0 - uNightFactor);
  srgb = clamp(srgb * mix(vec3(1.0), vec3(1.055, 1.022, 0.956), creamPaperMask), 0.0, 1.0);

  // Clean creamy canvas output without a second screen-space grain overlay
  // Static tiny triangular dither prevents 8-bit banding without shimmer
  float dither = (hash12(gl_FragCoord.xy) - 0.5) / 255.0;
  gl_FragColor = vec4(clamp(srgb + dither, 0.0, 1.0), 1.0);
}
`;

// ---------------------------------------------------------------------------
// 6. Lightweight Single-Pass FXAA (smooths curved ink outlines without TAA blur)
// ---------------------------------------------------------------------------
const FXAA_FRAG = /* glsl */ `
uniform sampler2D uInput;
uniform vec2 uTexelSize;

varying vec2 vUv;

float luma(vec3 c) {
  return dot(c, vec3(0.299, 0.587, 0.114));
}

void main() {
  vec3 rgbM  = texture2D(uInput, vUv).rgb;
  vec3 rgbNW = texture2D(uInput, vUv + vec2(-1.0, -1.0) * uTexelSize).rgb;
  vec3 rgbNE = texture2D(uInput, vUv + vec2( 1.0, -1.0) * uTexelSize).rgb;
  vec3 rgbSW = texture2D(uInput, vUv + vec2(-1.0,  1.0) * uTexelSize).rgb;
  vec3 rgbSE = texture2D(uInput, vUv + vec2( 1.0,  1.0) * uTexelSize).rgb;

  float lM  = luma(rgbM);
  float lNW = luma(rgbNW);
  float lNE = luma(rgbNE);
  float lSW = luma(rgbSW);
  float lSE = luma(rgbSE);

  float lMin = min(lM, min(min(lNW, lNE), min(lSW, lSE)));
  float lMax = max(lM, max(max(lNW, lNE), max(lSW, lSE)));
  float contrast = lMax - lMin;
  if (contrast < max(0.0312, lMax * 0.125)) {
    gl_FragColor = vec4(rgbM, 1.0);
    return;
  }

  vec2 dir;
  dir.x = -((lNW + lNE) - (lSW + lSE));
  dir.y =  ((lNW + lSW) - (lNE + lSE));
  float dirReduce = max((lNW + lNE + lSW + lSE) * 0.03125, 0.0078125);
  float rcpDirMin = 1.0 / (min(abs(dir.x), abs(dir.y)) + dirReduce);
  dir = clamp(dir * rcpDirMin, vec2(-4.0), vec2(4.0)) * uTexelSize;

  vec3 rgbA = 0.5 * (
    texture2D(uInput, vUv + dir * (1.0 / 3.0 - 0.5)).rgb +
    texture2D(uInput, vUv + dir * (2.0 / 3.0 - 0.5)).rgb
  );
  vec3 rgbB = rgbA * 0.5 + 0.25 * (
    texture2D(uInput, vUv + dir * -0.5).rgb +
    texture2D(uInput, vUv + dir *  0.5).rgb
  );
  float lB = luma(rgbB);
  vec3 outCol = (lB < lMin || lB > lMax) ? rgbA : rgbB;
  gl_FragColor = vec4(outCol, 1.0);
}
`;

// Halton (2,3) 8-sample sub-pixel jitter sequence centered around (0, 0)
const HALTON_JITTER: Array<[number, number]> = [
  [0.0, -0.1667],
  [-0.25, 0.1667],
  [0.25, -0.3889],
  [-0.375, -0.0556],
  [0.125, 0.2778],
  [-0.125, -0.2778],
  [0.375, 0.0556],
  [-0.4375, 0.3889],
];

export class PostProcessPipeline {
  private renderer: THREE.WebGLRenderer;
  private quadScene = new THREE.Scene();
  private quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private quadGeo = new THREE.PlaneGeometry(2, 2);
  private quadMesh: THREE.Mesh;

  private sceneRT: THREE.WebGLRenderTarget;
  // Lightweight RGBA8 target for post-sRGB composite -> FXAA handoff (half the bandwidth of HalfFloat)
  private fxaaInputRT: THREE.WebGLRenderTarget;
  private gradedRT: THREE.WebGLRenderTarget;
  private hasHistory = false;
  private frameIndex = 0;

  private aoRT: THREE.WebGLRenderTarget;
  private aoBlurRT: THREE.WebGLRenderTarget;
  private bloomBrightRT: THREE.WebGLRenderTarget;
  private bloomBlurA: THREE.WebGLRenderTarget[];
  private bloomBlurB: THREE.WebGLRenderTarget[];

  private ssaoMat: THREE.ShaderMaterial;
  private bloomBrightMat: THREE.ShaderMaterial;
  private blurMat: THREE.ShaderMaterial;
  private motionBlurMat: THREE.ShaderMaterial;
  private taaMat: THREE.ShaderMaterial;
  private compositeMat: THREE.ShaderMaterial;
  private watercolorMat: THREE.ShaderMaterial;
  private fxaaMat: THREE.ShaderMaterial;
  private turnMat: THREE.ShaderMaterial;
  /** Holds the painting being left behind; only exists while the light turns. */
  private turnRT: THREE.WebGLRenderTarget | null = null;

  private paperPoint = new THREE.Vector3();
  private prevVP = new THREE.Matrix4();
  private currVP = new THREE.Matrix4();
  private invCurrVP = new THREE.Matrix4();
  private hasPrevVP = false;

  private width = 1;
  private height = 1;
  private isMobile = false;
  private quality: QualityTier = 'high';

  constructor(renderer: THREE.WebGLRenderer, width: number, height: number, isMobile = false) {
    this.renderer = renderer;
    this.width = Math.max(1, width);
    this.height = Math.max(1, height);
    this.isMobile = isMobile;
    this.quality = isMobile ? 'balanced' : 'high';

    const rtOpts: THREE.RenderTargetOptions = {
      type: THREE.HalfFloatType,
      format: THREE.RGBAFormat,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: false,
      stencilBuffer: false,
    };

    const depthTex = new THREE.DepthTexture(this.width, this.height);
    depthTex.type = THREE.UnsignedIntType;
    depthTex.format = THREE.DepthFormat;

    this.sceneRT = new THREE.WebGLRenderTarget(this.width, this.height, {
      ...rtOpts,
      depthBuffer: true,
      depthTexture: depthTex,
    });
    this.fxaaInputRT = new THREE.WebGLRenderTarget(this.width, this.height, {
      type: THREE.UnsignedByteType,
      format: THREE.RGBAFormat,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: false,
      stencilBuffer: false,
    });

    this.gradedRT = this.fxaaInputRT.clone();

    const halfW = Math.max(1, Math.floor(this.width * 0.5));
    const halfH = Math.max(1, Math.floor(this.height * 0.5));
    this.aoRT = new THREE.WebGLRenderTarget(halfW, halfH, rtOpts);
    this.aoBlurRT = new THREE.WebGLRenderTarget(halfW, halfH, rtOpts);

    this.bloomBrightRT = new THREE.WebGLRenderTarget(halfW, halfH, rtOpts);
    this.bloomBlurA = [];
    this.bloomBlurB = [];
    for (let i = 0; i < 3; i++) {
      const div = Math.pow(2, i + 1);
      const bw = Math.max(1, Math.floor(this.width / div));
      const bh = Math.max(1, Math.floor(this.height / div));
      this.bloomBlurA.push(new THREE.WebGLRenderTarget(bw, bh, rtOpts));
      this.bloomBlurB.push(new THREE.WebGLRenderTarget(bw, bh, rtOpts));
    }

    this.ssaoMat = new THREE.ShaderMaterial({
      uniforms: {
        uDepth: { value: depthTex },
        uTexelSize: { value: new THREE.Vector2(1 / halfW, 1 / halfH) },
        uNear: { value: 0.5 },
        uFar: { value: 140.0 },
        uStrength: { value: 0.85 },
        uRadius: { value: 0.65 },
      },
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: SSAO_FRAG,
      depthTest: false,
      depthWrite: false,
    });

    this.bloomBrightMat = new THREE.ShaderMaterial({
      uniforms: {
        uInput: { value: this.sceneRT.texture },
        uThreshold: { value: 0.88 },
        uKnee: { value: 0.36 },
        uTexelSize: { value: new THREE.Vector2(1 / this.width, 1 / this.height) },
      },
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: BLOOM_BRIGHT_FRAG,
      depthTest: false,
      depthWrite: false,
    });

    this.blurMat = new THREE.ShaderMaterial({
      uniforms: {
        uInput: { value: null },
        uDirection: { value: new THREE.Vector2(1, 0) },
        uTexelSize: { value: new THREE.Vector2(1 / halfW, 1 / halfH) },
      },
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: BLUR_FRAG,
      depthTest: false,
      depthWrite: false,
    });

    this.motionBlurMat = new THREE.ShaderMaterial({
      uniforms: {
        uInput: { value: this.sceneRT.texture },
        uDepth: { value: depthTex },
        uInvCurrVP: { value: this.invCurrVP },
        uPrevVP: { value: this.prevVP },
        uIntensity: { value: 0.22 },
      },
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: MOTION_BLUR_FRAG,
      depthTest: false,
      depthWrite: false,
    });

    this.taaMat = new THREE.ShaderMaterial({
      uniforms: {
        uCurrent: { value: this.sceneRT.texture },
        uHistory: { value: this.sceneRT.texture },
        uDepth: { value: depthTex },
        uInvCurrVP: { value: this.invCurrVP },
        uPrevVP: { value: this.prevVP },
        uTexelSize: { value: new THREE.Vector2(1 / this.width, 1 / this.height) },
        uHasHistory: { value: 0.0 },
        uBlend: { value: 0.56 },
      },
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: TAA_FRAG,
      depthTest: false,
      depthWrite: false,
    });

    this.compositeMat = new THREE.ShaderMaterial({
      uniforms: {
        uScene: { value: this.sceneRT.texture },
        uBloom1: { value: this.bloomBlurB[0].texture },
        uBloom2: { value: this.bloomBlurB[1].texture },
        uBloom3: { value: this.bloomBlurB[2].texture },
        uAo: { value: this.aoBlurRT.texture },
        uParchmentGrain: { value: getParchmentGrainTexture() },
        uTexelSize: { value: new THREE.Vector2(1 / this.width, 1 / this.height) },
        uNightFactor: { value: 0.0 },
        uExposure: { value: 1.04 },
        uBloomStrength: { value: 0.42 },
        uAoStrength: { value: 0.58 },
        uTime: { value: 0.0 },
      },
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: COMPOSITE_FRAG,
      depthTest: false,
      depthWrite: false,
    });

    this.watercolorMat = new THREE.ShaderMaterial({
      uniforms: {
        uInput: { value: this.gradedRT.texture },
        uDepth: { value: depthTex },
        uParchmentGrain: { value: getParchmentGrainTexture() },
        uTexelSize: { value: new THREE.Vector2(1 / this.width, 1 / this.height) },
        uPaperOrigin: { value: new THREE.Vector2() },
        uPxPerTile: { value: 60 },
        uPxScale: { value: 1 },
        uNear: { value: 0.5 },
        uFar: { value: 140 },
        uViewToWorld: { value: new THREE.Matrix4() },
        uSheetHalf: { value: GRID_SIZE * TILE_SIZE * 0.5 },
        uNightFactor: { value: 0 },
        uDetail: { value: 1 },
        uLightMap: { value: null as THREE.Texture | null },
        uTime: { value: 0 },
        uPigments: { value: mixPaintbox() },
      },
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: WATERCOLOR_FRAG,
      depthTest: false,
      depthWrite: false,
    });

    this.fxaaMat = new THREE.ShaderMaterial({
      uniforms: {
        uInput: { value: this.fxaaInputRT.texture },
        uTexelSize: { value: new THREE.Vector2(1 / this.width, 1 / this.height) },
      },
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: FXAA_FRAG,
      depthTest: false,
      depthWrite: false,
    });

    this.turnMat = new THREE.ShaderMaterial({
      uniforms: {
        uFrom: { value: null },
        uTo: { value: null },
        uDepth: { value: depthTex },
        uParchmentGrain: { value: getParchmentGrainTexture() },
        uLightMap: { value: null as THREE.Texture | null },
        uViewToWorld: { value: new THREE.Matrix4() },
        uFire: { value: new THREE.Vector2() },
        uProgress: { value: 0 },
        uToNight: { value: 0 },
        uDrowns: { value: 0 },
      },
      vertexShader: FULLSCREEN_VERT,
      fragmentShader: TURN_FRAG,
      depthTest: false,
      depthWrite: false,
    });

    this.quadMesh = new THREE.Mesh(this.quadGeo, this.compositeMat);
    this.quadScene.add(this.quadMesh);
  }

  public setSize(width: number, height: number): void {
    const w = Math.max(1, Math.floor(width));
    const h = Math.max(1, Math.floor(height));
    if (w === this.width && h === this.height) return;
    this.width = w;
    this.height = h;

    this.sceneRT.setSize(w, h);
    this.fxaaInputRT.setSize(w, h);
    this.gradedRT.setSize(w, h);
    this.turnRT?.setSize(w, h);

    const halfW = Math.max(1, Math.floor(w * 0.5));
    const halfH = Math.max(1, Math.floor(h * 0.5));
    this.aoRT.setSize(halfW, halfH);
    this.aoBlurRT.setSize(halfW, halfH);
    this.bloomBrightRT.setSize(halfW, halfH);
    for (let i = 0; i < 3; i++) {
      const div = Math.pow(2, i + 1);
      this.bloomBlurA[i].setSize(Math.max(1, Math.floor(w / div)), Math.max(1, Math.floor(h / div)));
      this.bloomBlurB[i].setSize(Math.max(1, Math.floor(w / div)), Math.max(1, Math.floor(h / div)));
    }

    this.ssaoMat.uniforms.uTexelSize.value.set(1 / halfW, 1 / halfH);
    this.bloomBrightMat.uniforms.uTexelSize.value.set(1 / w, 1 / h);
    this.taaMat.uniforms.uTexelSize.value.set(1 / w, 1 / h);
    this.compositeMat.uniforms.uTexelSize.value.set(1 / w, 1 / h);
    this.watercolorMat.uniforms.uTexelSize.value.set(1 / w, 1 / h);
    this.fxaaMat.uniforms.uTexelSize.value.set(1 / w, 1 / h);
    this.hasHistory = false;
    this.hasPrevVP = false;
  }

  public readonly lastPassStats = {
    enabled: false,
    sceneMs: 0,
    sceneCalls: 0,
    sceneTriangles: 0,
    ssaoMs: 0,
    bloomMs: 0,
    motionMs: 0,
    taaMs: 0,
    compositeMs: 0,
    motionSkipped: false,
  };

  public setQuality(tier: QualityTier): void {
    if (this.quality === tier) return;
    this.quality = tier;
    this.hasHistory = false;
    this.hasPrevVP = false;
  }

  public resetHistory(): void {
    this.hasHistory = false;
    this.hasPrevVP = false;
  }

  private renderPass(mat: THREE.ShaderMaterial, target: THREE.WebGLRenderTarget | null): void {
    this.quadMesh.material = mat;
    this.renderer.setRenderTarget(target);
    this.renderer.render(this.quadScene, this.quadCam);
  }

  /** Text and health bars go on top of the finished page, so ink and pigment never blur them. */
  private drawLabels(scene: THREE.Scene, camera: THREE.PerspectiveCamera): void {
    const layers = camera.layers.mask;
    const { background } = scene;
    const { autoClear } = this.renderer;
    camera.layers.set(LABEL_LAYER);
    scene.background = null;
    this.renderer.autoClear = false;
    this.renderer.render(scene, camera);
    this.renderer.autoClear = autoClear;
    scene.background = background;
    camera.layers.mask = layers;
  }

  /** The painting pass watches the same light as everything else, to wet the page where it is moving. */
  public followLight(light: { value: THREE.Texture | null }): void {
    this.watercolorMat.uniforms.uLightMap = light;
    this.turnMat.uniforms.uLightMap = light;
  }

  /** Tell the watercolour pass where the ground sits on screen, so its paper grain travels with it. */
  private pinPaperToGround(camera: THREE.PerspectiveCamera): void {
    const u = this.watercolorMat.uniforms;
    const at = this.paperPoint.set(0, 0, 0).project(camera);
    const x = (at.x * 0.5 + 0.5) * this.width;
    const y = (at.y * 0.5 + 0.5) * this.height;
    u.uPaperOrigin.value.set(x, y);
    const viewHeight = 2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2) * this.paperPoint.copy(camera.position).length();
    u.uPxPerTile.value = this.height / viewHeight;
    u.uPxScale.value = Math.max(0.75, this.height / 900);
    u.uNear.value = camera.near;
    u.uFar.value = camera.far;
  }

  public render(
    scene: THREE.Scene,
    camera: THREE.PerspectiveCamera,
    nightFactor: number,
    time: number,
    turn: LightTurn | null = null,
  ): void {
    let page = this.fxaaInputRT;
    if (turn) {
      // The painting we are leaving, then the one arriving, then the wet front between them
      this.turnRT ??= this.fxaaInputRT.clone();
      this.paint(scene, camera, turn.showBefore(), time, this.turnRT);
      this.paint(scene, camera, turn.showAfter(), time, this.fxaaInputRT);
      const u = this.turnMat.uniforms;
      u.uFrom.value = this.turnRT.texture;
      u.uTo.value = this.fxaaInputRT.texture;
      u.uViewToWorld.value.copy(this.watercolorMat.uniforms.uViewToWorld.value);
      u.uFire.value.set(turn.fireX, turn.fireZ);
      u.uProgress.value = turn.progress;
      u.uToNight.value = Number(turn.ink);
      u.uDrowns.value = Number(turn.drowns);
      this.renderPass(this.turnMat, this.gradedRT);
      page = this.gradedRT;
    } else {
      if (this.turnRT) {
        this.turnRT.dispose();
        this.turnRT = null;
      }
      this.paint(scene, camera, nightFactor, time, this.fxaaInputRT);
    }
    this.fxaaMat.uniforms.uInput.value = page.texture;
    this.renderPass(this.fxaaMat, null);
    this.drawLabels(scene, camera);
  }

  /** One finished painting of the scene, before its labels. */
  private paint(
    scene: THREE.Scene,
    camera: THREE.PerspectiveCamera,
    nightFactor: number,
    time: number,
    target: THREE.WebGLRenderTarget,
  ): void {
    const q = this.quality;
    // Keep hand-inked linework and creamy canvas crisp without TAA jitter blur or motion smear
    const useTaa = false;
    const useSsao = q !== 'low';
    const useMotion = false;
    const bloomLevels = q === 'low' ? 1 : 2;

    // Capture unjittered view-projection matrix for exact velocity & TAA reprojection
    if (useTaa || useMotion) {
      camera.updateMatrixWorld();
      camera.updateProjectionMatrix();
      this.currVP.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      this.invCurrVP.copy(this.currVP).invert();
      if (!this.hasPrevVP) {
        this.prevVP.copy(this.currVP);
        this.hasPrevVP = true;
      }
    }

    // Apply Halton(2,3) sub-pixel projection jitter for Temporal Anti-Aliasing
    let origM8 = 0;
    let origM9 = 0;
    if (useTaa) {
      const [jx, jy] = HALTON_JITTER[this.frameIndex % HALTON_JITTER.length];
      this.frameIndex++;
      origM8 = camera.projectionMatrix.elements[8];
      origM9 = camera.projectionMatrix.elements[9];
      camera.projectionMatrix.elements[8] += (jx * 2.0) / this.width;
      camera.projectionMatrix.elements[9] += (jy * 2.0) / this.height;
    }

    const stats = this.lastPassStats;
    const t0 = stats.enabled ? performance.now() : 0;

    // 1. Render main scene into HDR HalfFloat target + DepthTexture
    this.renderer.setRenderTarget(this.sceneRT);
    this.renderer.clear();
    this.renderer.render(scene, camera);

    if (stats.enabled) {
      stats.sceneCalls = this.renderer.info.render.calls;
      stats.sceneTriangles = this.renderer.info.render.triangles;
    }
    const t1 = stats.enabled ? performance.now() : 0;

    // Restore unjittered projection matrix immediately so raycasting stays exact
    if (useTaa) {
      camera.projectionMatrix.elements[8] = origM8;
      camera.projectionMatrix.elements[9] = origM9;
    }

    // 2. Half-res SSAO contact shadow pass + bilateral-style soft blur
    if (useSsao) {
      this.ssaoMat.uniforms.uNear.value = camera.near;
      this.ssaoMat.uniforms.uFar.value = camera.far;
      this.renderPass(this.ssaoMat, this.aoRT);

      this.blurMat.uniforms.uInput.value = this.aoRT.texture;
      this.blurMat.uniforms.uTexelSize.value.set(1 / this.aoRT.width, 1 / this.aoRT.height);
      this.blurMat.uniforms.uDirection.value.set(1, 0);
      this.renderPass(this.blurMat, this.aoBlurRT);
      this.blurMat.uniforms.uInput.value = this.aoBlurRT.texture;
      this.blurMat.uniforms.uDirection.value.set(0, 1);
      this.renderPass(this.blurMat, this.aoRT);
    }
    const t2 = stats.enabled ? performance.now() : 0;

    // 3. Multi-level HDR Bloom pyramid (tight soft-knee hugs only flames & lantern glass)
    this.bloomBrightMat.uniforms.uThreshold.value = THREE.MathUtils.lerp(1.08, 1.00, nightFactor);
    this.renderPass(this.bloomBrightMat, this.bloomBrightRT);

    let prevTex: THREE.Texture = this.bloomBrightRT.texture;
    for (let i = 0; i < bloomLevels; i++) {
      const rtA = this.bloomBlurA[i];
      const rtB = this.bloomBlurB[i];
      this.blurMat.uniforms.uTexelSize.value.set(1 / rtA.width, 1 / rtA.height);
      this.blurMat.uniforms.uInput.value = prevTex;
      this.blurMat.uniforms.uDirection.value.set(1.25, 0);
      this.renderPass(this.blurMat, rtA);

      this.blurMat.uniforms.uInput.value = rtA.texture;
      this.blurMat.uniforms.uDirection.value.set(0, 1.25);
      this.renderPass(this.blurMat, rtB);
      prevTex = rtB.texture;
    }
    const t3 = stats.enabled ? performance.now() : 0;

    // 4. Composite -> FXAA (TAA & motion blur stay disabled to preserve crisp inkwork)
    const compositeSceneTex: THREE.Texture = this.sceneRT.texture;
    const t4 = stats.enabled ? performance.now() : 0;
    const t5 = t4;

    // 5. Final Watercolor-Cinematic Composite -> RGBA8 -> Single-pass FXAA -> Screen
    this.compositeMat.uniforms.uScene.value = compositeSceneTex;
    this.compositeMat.uniforms.uBloom2.value = bloomLevels >= 2 ? this.bloomBlurB[1].texture : this.bloomBlurB[0].texture;
    this.compositeMat.uniforms.uBloom3.value = bloomLevels >= 3 ? this.bloomBlurB[2].texture : this.bloomBlurB[Math.max(0, bloomLevels - 1)].texture;
    this.compositeMat.uniforms.uAo.value = this.aoRT.texture;
    this.compositeMat.uniforms.uNightFactor.value = nightFactor;
    this.compositeMat.uniforms.uExposure.value = THREE.MathUtils.lerp(0.95, 1.00, nightFactor);
    this.compositeMat.uniforms.uBloomStrength.value = THREE.MathUtils.lerp(0.16, 0.28, nightFactor);
    this.compositeMat.uniforms.uAoStrength.value = useSsao ? THREE.MathUtils.lerp(0.56, 0.40, nightFactor) : 0.0;
    this.compositeMat.uniforms.uTime.value = time;
    this.renderPass(this.compositeMat, this.gradedRT);
    this.pinPaperToGround(camera);
    this.watercolorMat.uniforms.uViewToWorld.value.multiplyMatrices(camera.matrixWorld, camera.projectionMatrixInverse);
    this.watercolorMat.uniforms.uNightFactor.value = nightFactor;
    this.watercolorMat.uniforms.uTime.value = time;
    woodsView.uDepth.value = this.sceneRT.depthTexture;
    woodsView.uScreen.value.set(this.width, this.height);
    woodsView.uNearFar.value.set(camera.near, camera.far);
    this.watercolorMat.uniforms.uDetail.value = q === 'low' ? 0 : 1;
    this.renderPass(this.watercolorMat, target);
    const t6 = stats.enabled ? performance.now() : 0;

    if (stats.enabled) {
      stats.sceneMs = t1 - t0;
      stats.ssaoMs = t2 - t1;
      stats.bloomMs = t3 - t2;
      stats.motionMs = t4 - t3;
      stats.taaMs = t5 - t4;
      stats.compositeMs = t6 - t5;
      stats.motionSkipped = !useMotion;
    }

    // Advance previous matrix for next frame
    if (useTaa || useMotion) {
      this.prevVP.copy(this.currVP);
    }
  }

  /** How far past the board the painting has spread, in world units. */
  public setSheetSpread(spread: number): void {
    this.watercolorMat.uniforms.uSheetHalf.value = GRID_SIZE * TILE_SIZE * 0.5 + spread;
    woodsView.uBoardHalf.value = GRID_SIZE * TILE_SIZE * 0.5;
    woodsView.uSpread.value = spread;
  }

  public dispose(): void {
    this.sceneRT.depthTexture?.dispose();
    this.sceneRT.dispose();
    this.fxaaInputRT.dispose();
    this.gradedRT.dispose();
    this.aoRT.dispose();
    this.aoBlurRT.dispose();
    this.bloomBrightRT.dispose();
    for (let i = 0; i < 3; i++) {
      this.bloomBlurA[i].dispose();
      this.bloomBlurB[i].dispose();
    }
    this.ssaoMat.dispose();
    this.bloomBrightMat.dispose();
    this.blurMat.dispose();
    this.motionBlurMat.dispose();
    this.taaMat.dispose();
    this.compositeMat.dispose();
    this.watercolorMat.dispose();
    this.fxaaMat.dispose();
    this.turnMat.dispose();
    this.turnRT?.dispose();
    this.quadGeo.dispose();
  }
}
