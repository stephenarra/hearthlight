import type { PainterlyUniforms } from './shaders/painterlyShader';

/**
 * How everything that is part of the land is painted: river, ledges. Flat washes laid one over another
 * with clear edges, one thin broken pen line, and bare paper with a little ink where no light falls.
 * Share these so the land always looks like it came from one hand.
 */
export const LAND_GLSL = /* glsl */ `
uniform sampler2D uParchmentGrain;
uniform sampler2D uLightMap;
uniform float uLightMapWorldHalf;
uniform sampler2D uShadowMap;
uniform float uHasShadowMap;
uniform vec2 uShadowTexelSize;
uniform float uNightFactor;
uniform float uNightSweep;
uniform float uTime;
uniform vec3 uLightDir;
uniform vec3 uParchment;
uniform vec3 uTwilight;

float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + 1.0), f.x), f.y);
}
/** How much of this spot a loose wash covers, with an edge that dried clear. */
float wash(vec2 p, float from) { return smoothstep(from, from + 0.02, noise(p) * 0.72 + noise(p * 3.3 + 7.0) * 0.28); }

struct Light { float paint; float amber; float night; vec4 paper; };
Light landLight(vec3 at) {
  Light l;
  l.paper = texture2D(uParchmentGrain, at.xz * 0.24 + at.y * 0.16);
  vec4 lm = texture2D(uLightMap, clamp(at.xz / (uLightMapWorldHalf * 2.0) + 0.5, 0.0, 1.0));
  l.paint = smoothstep(0.04, 0.62, lm.r + (l.paper.a - 0.5) * 0.24 * step(0.02, lm.r));
  l.amber = min(lm.g * 1.15, 1.15);
  l.night = uNightFactor;
  if (uNightSweep > 0.001) {
    float edge = mix(12.5, -1.5, clamp(uNightSweep, 0.0, 1.0));
    l.night = max(l.night, smoothstep(edge - 1.8, edge + 1.8, length(at.xz)));
  }
  return l;
}
/** Sunlight left after shadows, 0 to 1. */
float landSun(vec4 coord, float bias) {
  if (uHasShadowMap < 0.5) return 1.0;
  vec3 sc = coord.xyz / coord.w;
  float sum = 0.0;
  for (int i = 0; i < 4; i++) {
    vec2 o = vec2(i < 2 ? -0.7 : 0.7, i == 0 || i == 2 ? -0.6 : 0.7);
    sum += sc.z - bias > texture2D(uShadowMap, sc.xy + o * uShadowTexelSize * 1.8).r ? 0.0 : 0.25;
  }
  return sum;
}
/** Sketch where it is dark, pigment where it is lit, by day and by lamplight. Returns linear colour. */
vec3 landColour(vec3 sketch, vec3 pigment, Light l, float sun) {
  pigment *= 1.0 + (l.paper.r - 0.84) * 0.5;
  float flame = smoothstep(0.30, 1.05, l.amber);
  float v = dot(sketch, vec3(0.299, 0.587, 0.114));
  vec3 dark = uTwilight * (0.84 + 1.06 * v);
  vec3 warm = pigment * mix(vec3(0.88, 0.88, 0.92), vec3(1.0, 0.94, 0.82), flame) + vec3(1.0, 0.83, 0.56) * 0.02 * flame;
  vec3 col = mix(mix(sketch, pigment, l.paint), mix(dark, warm, l.paint), l.night);
  col = pow(max(col, vec3(0.0)), vec3(2.2));
  vec3 shade = mix(vec3(0.50, 0.54, 0.66), vec3(0.32, 0.30, 0.42), l.night);
  return col * mix(mix(vec3(1.0), shade, mix(0.52, 0.34, l.night) * mix(0.26, 1.0, l.paint)), vec3(1.0), sun);
}
`;

export function landUniforms(shared: PainterlyUniforms) {
  return {
    uParchmentGrain: shared.uParchmentGrain,
    uLightMap: shared.uLightMap,
    uLightMapWorldHalf: shared.uLightMapWorldHalf,
    uShadowMap: shared.uShadowMap,
    uShadowMatrix: shared.uShadowMatrix,
    uShadowTexelSize: shared.uShadowTexelSize,
    uHasShadowMap: shared.uHasShadowMap,
    uNightFactor: shared.uNightFactor,
    uNightSweep: shared.uNightSweep,
    uTime: shared.uTime,
    uLightDir: shared.uLightDir,
    uParchment: shared.uParchment,
    uTwilight: shared.uTwilight,
  };
}
