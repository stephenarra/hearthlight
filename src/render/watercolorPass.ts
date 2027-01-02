import { LIGHT_GLSL, STANDS_UP, WET } from './shaders/paint';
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
uniform float uClose;        // 0 at the size the map is played, 1 zoomed in
uniform float uNear;
uniform float uFar;
uniform float uNightFactor;
uniform float uDrowned;      // 1 once a run is lost
uniform mat4 uViewToWorld;   // clip space back to the ground, for the edge of the sheet
uniform float uSheetHalf;    // half the board, in world units
#ifdef FUSE_COMPOSITE
uniform float uExposure;
#endif
${LIGHT_GLSL}
uniform float uTime;
uniform float uDetail;       // 1 = full brushwork, 0 = pigment and ink only

varying vec2 vUv;
${PIGMENT_GLSL}

float lum(vec3 c) { return dot(c, vec3(0.299, 0.587, 0.114)); }

float viewZFromRaw(float d) {
  float z = d * 2.0 - 1.0;
  return (2.0 * uNear * uFar) / (uFar + uNear - z * (uFar - uNear));
}

float viewZ(vec2 uv) {
  return viewZFromRaw(texture2D(uDepth, uv).r);
}

#define HUSH 0.40   // how far unlit ground fades toward paper by day
#define WOODS 0.27  // how much of the woods' night wash is left by day
#define DROWNED vec3(0.149, 0.145, 0.182)   // the ink of a lost run, as it lies on the finished page
// Bousseau pigment density: above 1 deepens a wash, below 1 thins it toward bare paper.
vec3 pigment(vec3 c, float density) {
  return clamp(c - (c - c * c) * (density - 1.0), 0.0, 1.0);
}

// One wash over the board's edge and everything past it, so a lost run's page has no seam
vec3 drown(vec3 col, float past, float mottle) {
  return mix(col, DROWNED * (1.0 + mottle), uDrowned * smoothstep(-3.0, 0.2, past));
}

#ifdef FUSE_COMPOSITE
float _wcHash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
vec3 _wcAces(vec3 x) {
  return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
}
vec3 _wcToSRGB(vec3 c) {
  vec3 s1 = sqrt(max(c, vec3(0.0)));
  vec3 s2 = sqrt(s1);
  vec3 s3 = sqrt(s2);
  return clamp(0.662002687 * s1 + 0.684122060 * s2 - 0.323583601 * s3 - 0.022541147 * c, 0.0, 1.0);
}
vec4 sampleGraded(vec2 uv) {
  vec4 drawn = texture2D(uInput, uv);
  vec3 baseCol = drawn.rgb;
  vec2 sunUv = mix(vec2(0.82, 0.88), vec2(0.24, 0.86), uNightFactor);
  float atmoGlow = exp(-length((uv - sunUv) * vec2(1.2, 1.0)) * 3.2);
  baseCol += mix(vec3(1.0, 0.88, 0.68) * 0.022, vec3(0.26, 0.28, 0.44) * 0.028, uNightFactor) * atmoGlow;
  vec3 mapped = _wcAces(baseCol * uExposure);
  float mLuma = dot(mapped, vec3(0.2126, 0.7152, 0.0722));
  float shadowW = 1.0 - smoothstep(0.06, 0.54, mLuma);
  float highW = smoothstep(0.45, 0.98, mLuma);
  mapped *= mix(vec3(1.0), mix(vec3(1.01, 0.97, 0.91), vec3(0.96, 0.92, 1.02), uNightFactor), shadowW * mix(0.42, 0.48, uNightFactor));
  mapped *= mix(vec3(1.0), mix(vec3(1.03, 1.00, 0.94), vec3(1.02, 0.99, 0.97), uNightFactor), highW * mix(0.26, 0.34, uNightFactor));
  mapped = mix(mapped, mapped * mapped * (3.0 - 2.0 * mapped), mix(0.34, 0.20, uNightFactor));
  float sat = dot(mapped, vec3(0.2126, 0.7152, 0.0722));
  mapped = mix(vec3(sat), mapped, mix(1.05, 1.04, uNightFactor));
  float vig = smoothstep(1.16, 0.36, length((uv - 0.5) * vec2(1.14, 1.04)));
  mapped *= mix(1.0 - mix(0.03, 0.26, uNightFactor), 1.0, vig);
  vec3 srgb = _wcToSRGB(clamp(mapped, 0.0, 1.0));
  float sLuma = dot(srgb, vec3(0.2126, 0.7152, 0.0722));
  float sMax = max(srgb.r, max(srgb.g, srgb.b));
  float sMin = min(srgb.r, min(srgb.g, srgb.b));
  float creamMask = smoothstep(0.68, 0.86, sLuma) * (1.0 - smoothstep(0.10, 0.24, sMax - sMin)) * (1.0 - uNightFactor);
  srgb = clamp(srgb * mix(vec3(1.0), vec3(1.055, 1.022, 0.956), creamMask), 0.0, 1.0);
  float dither = (_wcHash12(gl_FragCoord.xy) - 0.5) / 255.0;
  return vec4(clamp(srgb + dither, 0.0, 1.0), drawn.a);
}
#else
vec4 sampleGraded(vec2 uv) { return texture2D(uInput, uv); }
#endif

// 3x3 Kuwahara filter (9 fetches vs 25, zero pow()): four overlapping 2x2 quadrants gather flat dabs.
vec3 brush(vec2 uv, vec2 st) {
  vec3 c00 = texture2D(uInput, uv + vec2(-1.0, -1.0) * st).rgb;
  vec3 c10 = texture2D(uInput, uv + vec2( 0.0, -1.0) * st).rgb;
  vec3 c20 = texture2D(uInput, uv + vec2( 1.0, -1.0) * st).rgb;
  vec3 c01 = texture2D(uInput, uv + vec2(-1.0,  0.0) * st).rgb;
  vec3 c11 = texture2D(uInput, uv).rgb;
  vec3 c21 = texture2D(uInput, uv + vec2( 1.0,  0.0) * st).rgb;
  vec3 c02 = texture2D(uInput, uv + vec2(-1.0,  1.0) * st).rgb;
  vec3 c12 = texture2D(uInput, uv + vec2( 0.0,  1.0) * st).rgb;
  vec3 c22 = texture2D(uInput, uv + vec2( 1.0,  1.0) * st).rgb;

  vec3 s0 = c00 + c10 + c01 + c11;
  vec3 s1 = c10 + c20 + c11 + c21;
  vec3 s2 = c01 + c11 + c02 + c12;
  vec3 s3 = c11 + c21 + c12 + c22;

  vec3 m0 = s0 * 0.25;
  vec3 m1 = s1 * 0.25;
  vec3 m2 = s2 * 0.25;
  vec3 m3 = s3 * 0.25;

  vec3 v0 = abs((c00*c00 + c10*c10 + c01*c01 + c11*c11) * 0.25 - m0*m0);
  vec3 v1 = abs((c10*c10 + c20*c20 + c11*c11 + c21*c21) * 0.25 - m1*m1);
  vec3 v2 = abs((c01*c01 + c11*c11 + c02*c02 + c12*c12) * 0.25 - m2*m2);
  vec3 v3 = abs((c11*c11 + c21*c21 + c12*c12 + c22*c22) * 0.25 - m3*m3);

  float d0 = v0.r + v0.g + v0.b;
  float d1 = v1.r + v1.g + v1.b;
  float d2 = v2.r + v2.g + v2.b;
  float d3 = v3.r + v3.g + v3.b;

  float w0 = 1.0 / (0.00002 + d0 * d0 * 40.0);
  float w1 = 1.0 / (0.00002 + d1 * d1 * 40.0);
  float w2 = 1.0 / (0.00002 + d2 * d2 * 40.0);
  float w3 = 1.0 / (0.00002 + d3 * d3 * 40.0);
  return (m0 * w0 + m1 * w1 + m2 * w2 + m3 * w3) / (w0 + w1 + w2 + w3);
}

void main() {
  vec2 px = gl_FragCoord.xy - uPaperOrigin;
  vec2 world = px / max(uPxPerTile, 1.0);
  // Two sheets at different angles inside the board when detail is on; single sheet outside and on low quality.
  vec2 sheet = px / (460.0 * uPxScale);
  vec4 grain = texture2D(uParchmentGrain, sheet);
  vec4 wash = texture2D(uParchmentGrain, world * 0.085);
  vec4 bloom = texture2D(uParchmentGrain, world.yx * 0.23 + 0.37);
  float grit = (0.84 - grain.r) * 3.4 + (0.97 - grain.g) * 0.4;
  float ringAt = (bloom.b - 0.56) / 0.035;
  float backrun = exp(-ringAt * ringAt);
  float mottle = (wash.b - 0.5) * 0.14 + (bloom.a - 0.5) * 0.08;

  // Single depth fetch + unprojection for both board-edge bounds and standing-object check
  float centerDepthRaw = texture2D(uDepth, vUv).r;
  vec4 stands = uViewToWorld * vec4(vUv * 2.0 - 1.0, centerDepthRaw * 2.0 - 1.0, 1.0);
  vec2 ground = stands.xz / stands.w;
  vec4 rawVSample = sampleGraded(vUv);
  vec3 rawV = rawVSample.rgb;
  float fine0 = max(smoothstep(0.26, 0.40, stands.y / stands.w), 1.0 - smoothstep(0.10, 0.30, abs(rawVSample.a - ${STANDS_UP})));

  // Fast-path: pixels well outside the rounded board skip brushwork, pooling, ink and wet-edge work.
  // Pixels well inside the board skip coast/rough/fine edge-wash lookups completely.
  const float ROUND = 1.3;
  float past = length(max(abs(ground) - (uSheetHalf - ROUND), 0.0)) - ROUND;
  bool nearEdge = past > -1.8;
  float upper = past - 0.42;
  float bareUpper = 0.0;
  float bareLower = 0.0;
  float settle = 0.0;
  vec3 dayInk = vec3(0.435, 0.47, 0.495);
  vec3 sheetCol = mix(vec3(0.962, 0.938, 0.888), vec3(0.330, 0.310, 0.400), uNightFactor) * (1.0 - grit * 0.10);
  if (nearEdge) {
    vec4 coast = texture2D(uParchmentGrain, ground * 0.031 + 0.61);
    float edge = past - 0.42 + (coast.b - 0.5) * 0.7;
    vec4 rough = texture2D(uParchmentGrain, ground * 0.11 + 0.23);
    vec4 fine = texture2D(uParchmentGrain, ground * 0.47);
    upper = edge + (rough.b - 0.5) * 0.5 + (fine.a - 0.5) * 0.10;
    float lower = edge - 0.20 + (rough.a - 0.5) * 0.6 + (fine.b - 0.5) * 0.12;
    float damp = (bloom.b - 0.5) * 0.9 + (fine.b - 0.5) * 0.7 + grit * 0.14;
    float soft = mix(0.22, 0.60, smoothstep(0.35, 0.65, rough.a));
    bareUpper = smoothstep(-soft, soft, upper - 0.10 + damp * 0.8);
    bareLower = smoothstep(-soft, soft * 1.8, lower - 0.25 + damp);
    float woods = upper + 0.45 + (coast.a - 0.5) * 1.5 + (rough.b - 0.5) * 0.9 + (fine.b - 0.5) * 0.16;
    float wetA = smoothstep(0.55 - soft * 0.5, 0.85 + soft, woods + damp * 0.5);
    float wetB = smoothstep(2.30, 3.30, woods + (rough.a - 0.5) * 1.4);
    float wetC = smoothstep(5.0, 5.9, woods);
    float layers = wetA * (0.24 + 0.16 * wash.b) + wetB * (0.20 + 0.14 * bloom.a) + wetC * 0.24;
    settle = clamp(layers + wetA * (grit * 0.34 + backrun * 0.07), 0.0, 1.0) * mix(WOODS, 1.0, uNightFactor);
    dayInk = mix(vec3(0.40, 0.50, 0.49), vec3(0.47, 0.44, 0.50), smoothstep(0.35, 0.65, coast.b));
    if (bareUpper >= 0.999) {
      float pencil = clamp((lum(sheetCol) - lum(rawV)) * 0.30, 0.0, mix(0.11, 0.30, uNightFactor)) * (1.0 - 0.6 * smoothstep(1.0, 7.0, upper));
      vec3 beyond = sheetCol * (1.0 - pencil) * mix(vec3(1.0), mix(dayInk, vec3(0.42, 0.42, 0.56), uNightFactor), settle);
      beyond = mix(beyond, rawV, smoothstep(0.58, 0.66, rawV.r - rawV.b) * uNightFactor);
      gl_FragColor = vec4(drown(fromPaintbox(beyond, uNightFactor), past, mottle), 1.0);
      return;
    }
  }
  if (uDetail > 0.5) {
    grain = 0.5 * (grain + texture2D(uParchmentGrain, mat2(0.80, 0.60, -0.60, 0.80) * sheet * 0.73 + 0.41));
    grit = (0.84 - grain.r) * 3.4 + (0.97 - grain.g) * 0.4;
    sheetCol = mix(vec3(0.962, 0.938, 0.888), vec3(0.330, 0.310, 0.400), uNightFactor) * (1.0 - grit * 0.10);
  }
  vec3 beyondBase = sheetCol;

  // A hand never draws the same edge twice
  vec2 waver = (vec2(bloom.b, wash.a) - 0.5) * 1.6 + (grain.rb - vec2(0.84, 0.5)) * 1.4;
  waver *= 1.0 - 0.85 * fine0;
  vec2 uv = clamp(vUv + waver * uTexelSize * uPxScale, vec2(0.001), vec2(0.999));

#ifdef FUSE_COMPOSITE
  vec4 rawSample = rawVSample;
#else
  vec4 rawSample = fine0 > 0.85 ? rawVSample : sampleGraded(uv);
#endif
  vec3 raw = rawSample.rgb;
  vec2 st = uTexelSize * uPxScale;
  vec3 col = raw;
  float chroma = max(raw.r, max(raw.g, raw.b)) - min(raw.r, min(raw.g, raw.b));
  float painted = smoothstep(0.10, 0.26, chroma - uNightFactor * 0.05);
  float brushAmt = (0.22 + 0.40 * painted) * mix(0.55, 1.0, uClose) * (1.0 - mix(0.92, 0.62, uClose) * fine0);   // small things blur if the brush is loose
  if (uDetail > 0.5 && brushAmt > 0.14) col = mix(raw, brush(uv, st * 1.45), brushAmt);

  // Pigment gathers just inside the edge of a wash and leaves the outside clean (4 diagonal taps)
  float pool = 0.0;
  if (uDetail > 0.5) {
    float rd = 3.5;
    vec3 around = (
      texture2D(uInput, uv + vec2( rd,  rd) * st).rgb +
      texture2D(uInput, uv + vec2(-rd,  rd) * st).rgb +
      texture2D(uInput, uv + vec2( rd, -rd) * st).rgb +
      texture2D(uInput, uv + vec2(-rd, -rd) * st).rgb
    ) * 0.25;
    pool = clamp((lum(around) - lum(col)) * 3.2, -0.35, 0.8);
  }

  float flow = (wash.b - 0.5) * 1.5 + (bloom.a - 0.5) * 0.9;
  float glow = smoothstep(0.80, 0.97, lum(raw)) * uNightFactor + smoothstep(0.5, 0.75, chroma) * smoothstep(0.62, 0.80, lum(raw));
  float loose = 1.0 - 0.30 * fine0 * uClose;
  float density = 1.0 + 0.10 * painted + pool * 0.75 + painted * (flow * 0.62 + backrun * 0.16) * loose + grit * mix(0.34, 0.80, painted) * loose;
  // At night the bare map is one quiet indigo wash, so only its value should wander
  float dusk = uNightFactor * smoothstep(0.02, 0.16, raw.b - raw.r);
  col = pigment(col, mix(density, 1.0 + (density - 1.0) * 0.45, dusk));
  col = mix(col, mix(vec3(lum(col)), col, 0.60) * vec3(1.02, 1.0, 0.96), dusk);

  // Ink. A second difference of depth marks silhouettes and folds but ignores sloping ground.
  float near = smoothstep(28.0, 95.0, uPxPerTile / uPxScale);
  float z = fine0 > 0.85 ? viewZFromRaw(centerDepthRaw) : viewZ(uv);
  float nib = mix(0.50, 0.80, near) * (0.7 + 0.6 * wash.a) * uPxScale;
  vec2 ox = vec2(uTexelSize.x * nib, 0.0);
  vec2 oy = vec2(0.0, uTexelSize.y * nib);
  float curve = max(
    abs(viewZ(uv + ox) + viewZ(uv - ox) - 2.0 * z),
    abs(viewZ(uv + oy) + viewZ(uv - oy) - 2.0 * z)
  );
  float tile = 60.0 / max(uPxPerTile, 1.0);
  // Small on screen, only the outside of a building is drawn: a line round every board would fill it with black
  float outer = fine0 * mix(0.75, 1.0, painted) * (1.0 - uClose);
  float line = smoothstep(mix(0.035, 0.11, outer) * tile, mix(0.16, 0.24, outer) * tile, curve);
  line *= smoothstep(0.10, 0.35, abs(rawSample.a - ${WET}));
  float lift = mix(0.55, 1.0, smoothstep(0.30, 0.55, bloom.b * 0.6 + grain.b * 0.4));
  vec3 ink = mix(vec3(0.235, 0.165, 0.125), vec3(0.150, 0.120, 0.185), uNightFactor);
  // On lit things the line is the same paint, mixed stronger, and it lifts off the page here and there
  ink = mix(ink, col * col * 0.50, mix(0.18, 0.30, uClose) * fine0 * painted);
  // Round leaves the same line is a deep green, or it turns red
  ink = mix(ink, vec3(0.13, 0.17, 0.11), 0.85 * painted * fine0 * smoothstep(0.0, 0.07, col.g - col.r));
  float press = mix(lift, mix(0.66, 1.0, smoothstep(0.34, 0.62, bloom.a * 0.6 + grain.b * 0.4)), fine0 * painted);
  // Small on screen the line doesn't break, or it would look smudged
  press = mix(press, 1.0, fine0 * max(1.0 - painted, 1.0 - uClose));
  col = mix(col, min(col, ink + col * 0.16), line * press * mix(mix(0.58, 0.84, near), mix(1.0, 0.95, painted), fine0) * mix(1.0, 0.72, uNightFactor) * (1.0 - clamp(glow, 0.0, 1.0)));

  // The edge of the light is wet. New paint floods out deep and honeyed, then lifts as it dries;
  // when light goes, ink feels its way in along the fibres.
  vec2 floorAt = ground;
  vec2 fibres = (vec2(bloom.b, wash.a) - 0.5) * 0.9;
  if (uDetail > 0.5) {
    fibres += (texture2D(uParchmentGrain, floorAt * 0.42 + uTime * 0.004).ba - 0.5) * 1.1;
  }
  vec4 lm = lightAt(floorAt + fibres);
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

  // The wash behind runs a little thin where something stands in front of it. Only sample on detail + painted ground.
  if (uDetail > 0.5 && fine0 < 0.99 && painted > 0.01) {
    float gap = 0.0;
    float rGap = 3.4;
    vec2 gOff0 = vec2(rGap, 0.0) * st;
    vec2 gOff1 = vec2(-rGap, 0.0) * st;
    vec2 gOff2 = vec2(0.0, rGap) * st;
    vec2 gOff3 = vec2(0.0, -rGap) * st;
    float d0 = texture2D(uDepth, uv + gOff0).r;
    float dz0 = z - viewZFromRaw(d0);
    if (dz0 > 0.25) { vec4 q = uViewToWorld * vec4((uv + gOff0) * 2.0 - 1.0, d0 * 2.0 - 1.0, 1.0); gap = max(gap, smoothstep(0.25, 0.60, dz0) * smoothstep(0.30, 0.45, q.y / q.w)); }
    float d1 = texture2D(uDepth, uv + gOff1).r;
    float dz1 = z - viewZFromRaw(d1);
    if (dz1 > 0.25) { vec4 q = uViewToWorld * vec4((uv + gOff1) * 2.0 - 1.0, d1 * 2.0 - 1.0, 1.0); gap = max(gap, smoothstep(0.25, 0.60, dz1) * smoothstep(0.30, 0.45, q.y / q.w)); }
    float d2 = texture2D(uDepth, uv + gOff2).r;
    float dz2 = z - viewZFromRaw(d2);
    if (dz2 > 0.25) { vec4 q = uViewToWorld * vec4((uv + gOff2) * 2.0 - 1.0, d2 * 2.0 - 1.0, 1.0); gap = max(gap, smoothstep(0.25, 0.60, dz2) * smoothstep(0.30, 0.45, q.y / q.w)); }
    float d3 = texture2D(uDepth, uv + gOff3).r;
    float dz3 = z - viewZFromRaw(d3);
    if (dz3 > 0.25) { vec4 q = uViewToWorld * vec4((uv + gOff3) * 2.0 - 1.0, d3 * 2.0 - 1.0, 1.0); gap = max(gap, smoothstep(0.25, 0.60, dz3) * smoothstep(0.30, 0.45, q.y / q.w)); }
    col = mix(col, mix(vec3(0.97, 0.94, 0.84), vec3(0.96, 0.86, 0.62), uNightFactor), gap * (1.0 - fine0) * painted * mix(0.16, 0.12, uNightFactor));
  }

  // By day the undrawn ground is quiet pencil, so the eye goes to the colour. At night the dark does this by itself.
  float away = (1.0 - smoothstep(0.06, 0.45, lm.r)) * (1.0 - uNightFactor);
  col = mix(col, vec3(0.965, 0.942, 0.890), away * HUSH * (1.0 - 0.5 * painted));

  if (nearEdge) {
    float pencil = clamp((lum(beyondBase) - lum(col)) * 0.30, 0.0, mix(0.11, 0.30, uNightFactor)) * (1.0 - 0.6 * smoothstep(1.0, 7.0, upper));
    vec3 beyond = beyondBase * (1.0 - pencil) * mix(vec3(1.0), mix(dayInk, vec3(0.42, 0.42, 0.56), uNightFactor), settle);
    // Whatever watches from the hollows is the only colour out there at night
    beyond = mix(beyond, col, smoothstep(0.58, 0.66, raw.r - raw.b) * uNightFactor);
    float thin = smoothstep(-1.6, 0.0, upper);
    vec3 tint = mix(vec3(0.965, 0.940, 0.895), vec3(0.80, 0.78, 0.90), uNightFactor);
    vec3 painting = mix(col, col * mix(vec3(1.0), vec3(1.03, 1.03, 1.03), 1.0 - uNightFactor), thin * 0.6);
    vec3 under = beyond * mix(vec3(1.0), tint, 1.0 - bareLower);
    col = mix(painting, under, bareUpper);
  }

  gl_FragColor = vec4(drown(fromPaintbox(col, uNightFactor), past, mottle), 1.0);
}
`;
