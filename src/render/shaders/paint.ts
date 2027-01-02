import { LIGHTMAP_WORLD_HALF } from '../lightmap';
import type { PainterlyUniforms } from './painterlyShader';

/**
 * The rules of the painting, in one place: where light turns ink into colour, how dark it is, where
 * shadows fall, and the few brush marks everything shares. Every surface is painted with these, so a
 * change here changes the whole picture. What is special about one surface stays in its own shader.
 */

/**
 * Where colour starts as light grows from 0 to 1, and where it is full. The gap between is how soft the
 * edge of the light looks: closer together is crisper.
 */
const COLOUR = {
  /** Road, river, ledges, lily pads. */
  land: [0.12, 0.50],
  /** The meadow. Its outer washes are hand-wandered, so it ends wider than the land lying on it. */
  ground: [0.14, 0.60],
  /** The meadow by lamplight. */
  groundNight: [0.14, 0.56],
  /** Leaves and trunks, which draw colour up from their roots. */
  grown: [0.06, 0.56],
  /** Buildings, judged at the middle of their own tile. They turn all at once. */
  built: [0.30, 0.48],
  /** Grass, flowers and reeds. */
  sprig: [0.28, 0.82],
  /** Pen outlines, which thin as colour arrives. */
  pen: [0.05, 0.72],
  /** Where the wind is let in: nothing in the dark moves. */
  wind: [0.10, 0.60],
} as const;

/** The two ends of a surface's edge of light, ready to drop into smoothstep(). */
export const colourFrom = (surface: keyof typeof COLOUR): string => COLOUR[surface].map((n) => n.toFixed(3)).join(', ');

/** The light falling on a spot of the map: r = how painted, g = lamplight, b = a wet ring passing,
 * a = over half where paint is arriving and under half where ink is. For any stage. */
export const LIGHT_GLSL = /* glsl */ `
uniform sampler2D uLightMap;
vec2 lightUv(vec2 ground) { return clamp(ground / ${(LIGHTMAP_WORLD_HALF * 2).toFixed(1)} + 0.5, 0.0, 1.0); }
vec4 lightAt(vec2 ground) { return texture2D(uLightMap, lightUv(ground)); }
`;

/**
 * The alpha an animal, a building or a relic leaves behind. It tells the finishing pass to draw all of it with
 * a fine brush and one firm line, right down to its feet. Ground, plants and everything else leave 1.
 */
export const STANDS_UP = '0.5';
/** The alpha left by paint that is still wet, such as a flame. The finishing pass draws no line there. */
export const WET = '0.0';

/** Loose, repeatable randomness for brush and paper. */
export const NOISE_GLSL = /* glsl */ `
float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + 1.0), f.x), f.y);
}
`;

/** Which way it blows, along x and z: left to right on screen, and a little away from the player. */
export const WIND = [0.857, -0.515] as const;

/**
 * One wind for the whole picture. Broad gusts cross the map from left to right, and everything that bends asks
 * here how far, so a gust runs over the meadow, through the grass and into the pines. For a vertex shader with
 * uTime. Whoever uses it multiplies by the light: nothing in the dark moves.
 */
export const WIND_GLSL = /* glsl */ `
${NOISE_GLSL}
const vec2 WIND = vec2(${WIND.join(', ')});
/** How far things lean downwind here: about 0.1 in a lull, 1 as a gust passes. */
float windAt(vec2 ground) {
  vec2 p = ground * 0.24 - WIND * uTime * 0.27;
  float gust = smoothstep(0.34, 0.76, noise(p) * 0.75 + noise(p * 2.1 + 5.0) * 0.25);
  return mix(0.16, 0.84, gust) * (1.0 + 0.20 * sin(uTime * 2.3 - dot(ground, WIND) * 1.6));
}
/** The light that lets the wind in, 0 to 1. */
float stirs(float light) { return smoothstep(${colourFrom('wind')}, light); }
`;

export const PAINT_GLSL = /* glsl */ `
uniform sampler2D uParchmentGrain;
uniform sampler2D uShadowMap;
uniform float uHasShadowMap;
uniform vec2 uShadowTexelSize;
uniform float uNightFactor;
uniform float uNightSweep;
uniform float uTime;
uniform float uClose; // 0 at the size the map is played, where a roof is one wash; 1 zoomed in, where its tiles show
uniform vec3 uLightDir;
uniform vec3 uParchment;
uniform vec3 uTwilight;
uniform vec2 uHearth; // where the Fire stands
${LIGHT_GLSL}${NOISE_GLSL}
float lum(vec3 c) { return dot(c, vec3(0.299, 0.587, 0.114)); }
/** Colours are mixed as they look, and handed on as light (polynomial sRGB->Linear, zero pow()). */
vec3 toLight(vec3 c) { c = max(c, vec3(0.0)); return c * (c * (c * 0.305306011 + 0.682171111) + 0.012522878); }
/** How much of this spot a loose wash covers, with an edge that dried clear. */
float wash(vec2 p, float from) { return smoothstep(from, from + 0.02, noise(p) * 0.72 + noise(p * 3.3 + 7.0) * 0.28); }
/** A pen line at whole numbers of x, dropped once lines would crowd together. */
float pen(float x, float w) {
  float f = max(fwidth(x), 0.0001);
  float d = abs(fract(x + 0.5) - 0.5);
  return (1.0 - smoothstep(w, w + f, d)) * (1.0 - smoothstep(0.22, 0.45, f));
}
/** How dark it is here. On devices that fade into night, dark closes in from the woods. */
float nightAt(vec2 ground) {
  if (uNightSweep <= 0.001) return uNightFactor;
  float edge = mix(12.5, -1.5, clamp(uNightSweep, 0.0, 1.0));
  return max(uNightFactor, smoothstep(edge - 1.8, edge + 1.8, length(ground)));
}
/** Lamplight falling here, from the light map. */
float amberOf(vec4 light) { return min(light.g * 1.15, 1.15); }
/** The warm heart of that lamplight, close to a flame. */
float flameOf(float amber) { return smoothstep(0.30, 1.05, amber); }
/**
 * The pool of firelight on the land round the Fire, 1 at its stones and 0 a tile and a half out: two warm
 * washes with wandering edges, over a soft one. It breathes very slowly.
 */
float hearthAt(vec2 ground) {
  float away = length(ground - uHearth);
  if (away > 2.6) return 0.0;
  away += (noise(ground * 2.1 + 31.0) - 0.5) * 0.55 + 0.03 * sin(uTime * 0.9);
  return 0.40 * smoothstep(2.1, 0.4, away) + 0.34 * smoothstep(0.98, 0.90, away) + 0.26 * smoothstep(1.62, 1.50, away);
}
/** Land with that pool laid over it: paler and more golden, as if the paper were warmed from beneath. */
vec3 firelit(vec3 c, float pool, float night) {
  return mix(c, c * mix(vec3(1.10, 1.02, 0.86), vec3(1.14, 0.97, 0.70), night) + vec3(0.13, 0.075, 0.03), pool * mix(0.60, 0.80, night));
}
/** Sunlight left after shadows, 0 to 1. Spread is how soft their edge is. */
float sunAt(vec4 coord, float bias, float spread) {
  if (uHasShadowMap < 0.5) return 1.0;
  vec3 sc = coord.xyz / coord.w;
  if (sc.x < 0.01 || sc.x > 0.99 || sc.y < 0.01 || sc.y > 0.99 || sc.z < 0.0 || sc.z > 1.0) return 1.0;
  vec2 o = uShadowTexelSize * spread;
  return 0.25 * (step(sc.z - bias, texture2D(uShadowMap, sc.xy + vec2(-0.7, -0.6) * o).r)
    + step(sc.z - bias, texture2D(uShadowMap, sc.xy + vec2(0.7, -0.6) * o).r)
    + step(sc.z - bias, texture2D(uShadowMap, sc.xy + vec2(-0.6, 0.7) * o).r)
    + step(sc.z - bias, texture2D(uShadowMap, sc.xy + vec2(0.6, 0.7) * o).r));
}
`;

/** Everything PAINT_GLSL needs, and the shadow matrix a vertex shader needs to go with it. */
export function paintUniforms(shared: PainterlyUniforms) {
  const { uParchmentGrain, uShadowMap, uHasShadowMap, uShadowTexelSize, uShadowMatrix, uNightFactor, uNightSweep, uTime, uClose, uLightDir, uParchment, uTwilight, uLightMap, uHearth } = shared;
  return { uParchmentGrain, uShadowMap, uHasShadowMap, uShadowTexelSize, uShadowMatrix, uNightFactor, uNightSweep, uTime, uClose, uLightDir, uParchment, uTwilight, uLightMap, uHearth };
}
