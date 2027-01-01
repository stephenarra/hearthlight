import { LIGHTMAP_WORLD_HALF } from './lightmap';
import { PIGMENT_GLSL } from './pigments';

/** Labels and health bars live on this layer: they are laid over the finished painting, never painted. */
export const LABEL_LAYER = 1;

/**
 * The hand-painted finish: turns the lit 3D frame into pen-and-watercolour on paper.
 *
 * 1. Brush: a small Kuwahara filter gathers colour into flat dabs, only where there is pigment.
 * 2. Pigment: washes run thin and thick, pool at their edges and settle in the paper's grain.
 * 3. Ink: a broken walnut pen line follows every form, thinner with distance.
 *
 * Paper and pigment are pinned to the ground rather than the screen, so panning moves the whole
 * sheet instead of sliding the scene underneath it.
 */
export const WATERCOLOR_FRAG = /* glsl */ `
uniform sampler2D uInput;
uniform sampler2D uDepth;
uniform sampler2D uParchmentGrain;
uniform vec2 uTexelSize;
uniform vec2 uPaperOrigin;   // screen pixel under the Fire
uniform float uPxPerTile;    // on-screen size of one tile, in pixels
uniform float uPxScale;      // 1 at 900px tall, so strokes look the same on any display
uniform float uNear;
uniform float uFar;
uniform float uNightFactor;
uniform mat4 uViewToWorld;   // clip space back to the ground, for the edge of the sheet
uniform float uSheetHalf;    // half the board, in world units
uniform sampler2D uLightMap;  // r = painted, a = over half where paint is arriving, under half where ink is
uniform float uTime;
uniform float uDetail;       // 1 = full brushwork, 0 = pigment and ink only

varying vec2 vUv;
${PIGMENT_GLSL}

float lum(vec3 c) { return dot(c, vec3(0.299, 0.587, 0.114)); }

float viewZ(vec2 uv) {
  float z = texture2D(uDepth, uv).r * 2.0 - 1.0;
  return (2.0 * uNear * uFar) / (uFar + uNear - z * (uFar - uNear));
}

#define HUSH 0.40   // how far unlit ground fades toward paper by day
#define WOODS 0.27  // how much of the woods' night wash is left by day
// Bousseau pigment density: above 1 deepens a wash, below 1 thins it toward bare paper.
vec3 pigment(vec3 c, float density) {
  return clamp(c - (c - c * c) * (density - 1.0), 0.0, 1.0);
}

vec3 brush(vec2 uv, vec2 st) {
  vec3 m[4]; vec3 s[4];
  for (int k = 0; k < 4; k++) { m[k] = vec3(0.0); s[k] = vec3(0.0); }
  for (int j = -2; j <= 2; j++) {
    for (int i = -2; i <= 2; i++) {
      vec3 c = texture2D(uInput, uv + vec2(float(i), float(j)) * st).rgb;
      vec3 c2 = c * c;
      if (i <= 0 && j <= 0) { m[0] += c; s[0] += c2; }
      if (i >= 0 && j <= 0) { m[1] += c; s[1] += c2; }
      if (i <= 0 && j >= 0) { m[2] += c; s[2] += c2; }
      if (i >= 0 && j >= 0) { m[3] += c; s[3] += c2; }
    }
  }
  vec3 sum = vec3(0.0); float wsum = 0.0;
  for (int k = 0; k < 4; k++) {
    m[k] /= 9.0;
    vec3 v = abs(s[k] / 9.0 - m[k] * m[k]);
    float w = 1.0 / (0.00002 + pow(v.r + v.g + v.b, 2.0) * 40.0);
    sum += m[k] * w; wsum += w;
  }
  return sum / wsum;
}

void main() {
  vec2 px = gl_FragCoord.xy - uPaperOrigin;
  vec2 world = px / max(uPxPerTile, 1.0);
  // Two sheets at different angles, so no fibre in the paper ever repeats in view
  vec2 sheet = px / (460.0 * uPxScale);
  vec4 grain = 0.5 * (texture2D(uParchmentGrain, sheet) + texture2D(uParchmentGrain, mat2(0.80, 0.60, -0.60, 0.80) * sheet * 0.73 + 0.41));
  vec4 wash = texture2D(uParchmentGrain, world * 0.085);
  vec4 bloom = texture2D(uParchmentGrain, world.yx * 0.23 + 0.37);

  // Buildings and creatures stand up off the page: they are drawn with a fine brush, the ground with a loose one
  vec4 stands = uViewToWorld * vec4(vUv * 2.0 - 1.0, texture2D(uDepth, vUv).r * 2.0 - 1.0, 1.0);
  float fine0 = smoothstep(0.26, 0.40, stands.y / stands.w);

  // A hand never draws the same edge twice
  vec2 waver = (vec2(bloom.b, wash.a) - 0.5) * 1.6 + (grain.rb - vec2(0.84, 0.5)) * 1.4;
  waver *= 1.0 - 0.85 * fine0;
  vec2 uv = clamp(vUv + waver * uTexelSize * uPxScale, vec2(0.001), vec2(0.999));

  vec3 raw = texture2D(uInput, uv).rgb;
  vec2 st = uTexelSize * uPxScale;
  vec3 col = raw;
  float chroma = max(raw.r, max(raw.g, raw.b)) - min(raw.r, min(raw.g, raw.b));
  float painted = smoothstep(0.10, 0.26, chroma - uNightFactor * 0.05);
  if (uDetail > 0.5) col = mix(raw, brush(uv, st * 1.15), (0.22 + 0.40 * painted) * (1.0 - 0.90 * fine0));

  // Pigment gathers just inside the edge of a wash and leaves the outside clean
  float r = 5.0;
  vec3 around = (
    texture2D(uInput, uv + vec2( r, 0.0) * st).rgb + texture2D(uInput, uv + vec2(-r, 0.0) * st).rgb +
    texture2D(uInput, uv + vec2(0.0,  r) * st).rgb + texture2D(uInput, uv + vec2(0.0, -r) * st).rgb +
    texture2D(uInput, uv + vec2( r,  r) * st * 0.7).rgb + texture2D(uInput, uv + vec2(-r,  r) * st * 0.7).rgb +
    texture2D(uInput, uv + vec2( r, -r) * st * 0.7).rgb + texture2D(uInput, uv + vec2(-r, -r) * st * 0.7).rgb
  ) * 0.125;
  float pool = clamp((lum(around) - lum(col)) * 3.2, -0.35, 0.8);

  float flow = (wash.b - 0.5) * 1.5 + (bloom.a - 0.5) * 0.9;
  float ringAt = (bloom.b - 0.56) / 0.035;
  float backrun = exp(-ringAt * ringAt);
  float grit = (0.84 - grain.r) * 3.4 + (0.97 - grain.g) * 0.4;
  float glow = smoothstep(0.80, 0.97, lum(raw)) * mix(0.0, 1.0, uNightFactor) + smoothstep(0.5, 0.75, chroma) * smoothstep(0.62, 0.80, lum(raw));
  float loose = 1.0 - 0.70 * fine0;
  float density = 1.0 + 0.10 * painted + pool * 0.75 + painted * (flow * 0.62 + backrun * 0.16) * loose + grit * mix(0.34, 0.80, painted) * loose;
  // At night the bare map is one quiet indigo wash, so only its value should wander
  float dusk = uNightFactor * smoothstep(0.02, 0.16, raw.b - raw.r);
  col = pigment(col, mix(density, 1.0 + (density - 1.0) * 0.45, dusk));
  col = mix(col, mix(vec3(lum(col)), col, 0.60) * vec3(1.02, 1.0, 0.96), dusk);

  // Ink. A second difference of depth marks silhouettes and folds but ignores sloping ground.
  float near = smoothstep(28.0, 95.0, uPxPerTile / uPxScale);
  float z = viewZ(uv);
  float nib = mix(0.50, 0.80, near) * (0.7 + 0.6 * wash.a) * uPxScale;
  vec2 ox = vec2(uTexelSize.x * nib, 0.0);
  vec2 oy = vec2(0.0, uTexelSize.y * nib);
  float curve = max(
    abs(viewZ(uv + ox) + viewZ(uv - ox) - 2.0 * z),
    abs(viewZ(uv + oy) + viewZ(uv - oy) - 2.0 * z)
  );
  float tile = 60.0 / max(uPxPerTile, 1.0);
  float line = smoothstep(0.035 * tile, 0.16 * tile, curve);
  float lift = mix(0.55, 1.0, smoothstep(0.30, 0.55, bloom.b * 0.6 + grain.b * 0.4));
  vec3 ink = mix(vec3(0.235, 0.165, 0.125), vec3(0.150, 0.120, 0.185), uNightFactor);
  col = mix(col, min(col, ink + col * 0.16), line * mix(lift, 1.0, fine0) * mix(mix(0.58, 0.84, near), 1.0, fine0) * mix(1.0, 0.72, uNightFactor) * (1.0 - clamp(glow, 0.0, 1.0)));

  // The edge of the light is wet. New paint floods out deep and honeyed, then lifts as it dries;
  // when light goes, ink feels its way in along the fibres.
  vec2 floorAt = stands.xz / stands.w;
  vec2 fibres = (vec2(bloom.b, wash.a) - 0.5) * 0.9 + (texture2D(uParchmentGrain, floorAt * 0.42 + uTime * 0.004).ba - 0.5) * 1.1;
  vec4 lm = texture2D(uLightMap, clamp((floorAt + fibres) / ${(LIGHTMAP_WORLD_HALF * 2).toFixed(1)} + 0.5, 0.0, 1.0));
  float change = (lm.a - 0.502) * 2.0;
  float arriving = smoothstep(0.04, 0.60, change);
  float leaving = smoothstep(0.04, 0.60, -change);
  if (arriving > 0.001) {
    col = pigment(col, 1.0 + 1.0 * arriving);
    col *= mix(vec3(1.0), vec3(1.0, 0.86, 0.62), arriving * 0.75);
    float lipAt = (lm.r - 0.20) / 0.10;
    col *= mix(vec3(1.0), vec3(0.62, 0.46, 0.30), exp(-lipAt * lipAt) * arriving * 0.75);
    // Water runs ahead of the pigment and lifts a few pale blooms in it
    col = mix(col, vec3(0.98, 0.92, 0.74), arriving * backrun * 0.45 * smoothstep(0.3, 0.8, lm.r));
  }
  if (leaving > 0.001) {
    float creep = smoothstep(0.92, 0.30, lm.r + (bloom.a - 0.5) * 0.5);
    col = mix(col, mix(vec3(0.20, 0.21, 0.27), vec3(0.085, 0.09, 0.135), uNightFactor), creep * leaving * (0.72 + 0.28 * bloom.b));
  }
  // At night the dark never quite rests: it laps at the edge of the light
  float tide = smoothstep(0.02, 0.16, lm.r) * smoothstep(0.62, 0.22, lm.r + 0.07 * sin(uTime * 0.55 + floorAt.x * 1.3 - floorAt.y * 0.9));
  col = mix(col, col * vec3(0.46, 0.47, 0.58), tide * uNightFactor * 0.62 * (0.55 + 0.9 * bloom.b) * (1.0 - fine0 * 0.6));

  // A sliver of bare paper left round whatever stands in front, the way an illustrator lifts a figure off its background
  float gap = 0.0;
  for (int k = 0; k < 8; k++) {
    float a = float(k) * 0.7854;
    vec2 o = vec2(cos(a), sin(a)) * st * 3.4;
    vec4 q = uViewToWorld * vec4((uv + o) * 2.0 - 1.0, texture2D(uDepth, uv + o).r * 2.0 - 1.0, 1.0);
    gap = max(gap, smoothstep(0.25, 0.60, z - viewZ(uv + o)) * smoothstep(0.30, 0.45, q.y / q.w));
  }
  col = mix(col, mix(vec3(0.97, 0.94, 0.84), vec3(0.96, 0.86, 0.62), uNightFactor), gap * (1.0 - fine0) * painted * mix(0.50, 0.30, uNightFactor));

  // By day the undrawn ground is quiet pencil, so the eye goes to the colour. At night the dark does this by itself.
  float away = (1.0 - smoothstep(0.06, 0.45, lm.r)) * (1.0 - uNightFactor);
  col = mix(col, vec3(0.965, 0.942, 0.890), away * HUSH * (1.0 - 0.5 * painted));

  // The board is the painting. Its wash stops at an uneven dried edge; past that only faint pencil on bare paper.
  vec4 at = uViewToWorld * vec4(uv * 2.0 - 1.0, texture2D(uDepth, uv).r * 2.0 - 1.0, 1.0);
  vec2 ground = at.xz / at.w;
  vec4 rough = texture2D(uParchmentGrain, ground * 0.11 + 0.23);
  vec4 fine = texture2D(uParchmentGrain, ground * 0.47);
  // Two loose washes laid one over the other; the lower one was brushed a little further out
  // It keeps close to the last row of tiles, so ground that looks open can be built on. Corners are rounded, never ruled.
  const float ROUND = 1.3;
  float past = length(max(abs(ground) - (uSheetHalf - ROUND), 0.0)) - ROUND;
  vec4 coast = texture2D(uParchmentGrain, ground * 0.031 + 0.61);
  float edge = past - 0.42 + (coast.b - 0.5) * 0.7;
  float upper = edge + (rough.b - 0.5) * 0.5 + (fine.a - 0.5) * 0.10;
  float lower = edge - 0.20 + (rough.a - 0.5) * 0.6 + (fine.b - 0.5) * 0.12;
  float bareUpper = smoothstep(0.0, 0.07, upper);
  float bareLower = smoothstep(0.0, 0.09, max(lower, upper - 0.05));
  vec3 sheetCol = mix(vec3(0.962, 0.938, 0.888), vec3(0.330, 0.310, 0.400), uNightFactor);
  sheetCol *= 1.0 - grit * 0.10;
  float pencil = clamp((lum(sheetCol) - lum(col)) * 0.30, 0.0, mix(0.11, 0.30, uNightFactor)) * (1.0 - 0.6 * smoothstep(1.0, 7.0, upper));
  vec3 beyond = sheetCol * (1.0 - pencil);
  float broken = 0.25 + 0.75 * smoothstep(0.38, 0.60, fine.b * 0.5 + rough.a * 0.5);
  // The unlit woods: layered ink washes that darken away from the clearing and frame it
  float woods = upper + 0.45 + (coast.a - 0.5) * 1.5 + (rough.b - 0.5) * 0.9 + (fine.b - 0.5) * 0.16;
  float wetA = smoothstep(0.70, 0.86, woods);
  float wetB = smoothstep(2.60, 2.90, woods + (rough.a - 0.5) * 1.4);
  float wetC = smoothstep(5.0, 5.9, woods);
  // Each layer dries with a dark lip, then thins toward its middle
  float lips = exp(-pow((woods - 0.86) / 0.07, 2.0)) * broken * 0.16 + exp(-pow((woods + (rough.a - 0.5) * 1.4 - 2.92) / 0.09, 2.0)) * 0.13;
  float layers = wetA * (0.24 + 0.16 * wash.b) + wetB * (0.20 + 0.14 * bloom.a) + wetC * 0.24 + lips;
  // By day a pale wash is enough to say where the clearing ends
  float settle = clamp(layers + wetA * (grit * 0.34 + backrun * 0.07), 0.0, 1.0) * mix(WOODS, 1.0, uNightFactor);
  vec3 dayInk = mix(vec3(0.40, 0.50, 0.49), vec3(0.47, 0.44, 0.50), smoothstep(0.35, 0.65, coast.b));
  beyond *= mix(vec3(1.0), mix(dayInk, vec3(0.42, 0.42, 0.56), uNightFactor), settle);
  // Whatever watches from the hollows is the only colour out there at night
  beyond = mix(beyond, col, smoothstep(0.58, 0.66, raw.r - raw.b) * uNightFactor);
  // Pigment dries darkest in a thin broken line at the edge of each wash
  float tideUpper = exp(-pow((upper + 0.015) / 0.024, 2.0)) * broken;
  float tideLower = exp(-pow((lower + 0.015) / 0.022, 2.0)) * (1.2 - broken) * bareUpper;
  float thin = smoothstep(-1.6, 0.0, upper) * (1.0 - bareUpper);
  vec3 tint = mix(vec3(0.945, 0.900, 0.815), vec3(0.80, 0.78, 0.90), uNightFactor);
  vec3 rim = mix(vec3(0.84, 0.75, 0.62), vec3(0.76, 0.74, 0.88), uNightFactor);
  vec3 painting = mix(col, col * mix(vec3(1.0), vec3(1.03, 1.03, 1.03), 1.0 - uNightFactor), thin * 0.6);
  painting *= mix(vec3(1.0), rim, tideUpper * 0.8);
  vec3 under = beyond * mix(vec3(1.0), tint, 1.0 - bareLower);
  under *= mix(vec3(1.0), rim, tideLower * 0.5);
  col = mix(painting, under, bareUpper);

  gl_FragColor = vec4(fromPaintbox(col, uNightFactor), 1.0);
}
`;
