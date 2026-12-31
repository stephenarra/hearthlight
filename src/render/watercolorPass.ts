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
uniform float uDetail;       // 1 = full brushwork, 0 = pigment and ink only

varying vec2 vUv;

float lum(vec3 c) { return dot(c, vec3(0.299, 0.587, 0.114)); }

float viewZ(vec2 uv) {
  float z = texture2D(uDepth, uv).r * 2.0 - 1.0;
  return (2.0 * uNear * uFar) / (uFar + uNear - z * (uFar - uNear));
}

// Bousseau pigment density: above 1 deepens a wash, below 1 thins it toward bare paper.
vec3 pigment(vec3 c, float density) {
  return clamp(c - (c - c * c) * (density - 1.0), 0.0, 1.0);
}

// Fast 3x3 (9-tap) Kuwahara filter: 4 overlapping 2x2 quadrants gather colour into soft flat
// dabs with 64% fewer texture fetches than 5x5 (9 vs 25) and zero pow() calls.
vec3 brush(vec2 uv, vec2 st) {
  vec3 c00 = texture2D(uInput, uv + vec2(-st.x, -st.y)).rgb;
  vec3 c10 = texture2D(uInput, uv + vec2( 0.0,  -st.y)).rgb;
  vec3 c20 = texture2D(uInput, uv + vec2( st.x, -st.y)).rgb;
  vec3 c01 = texture2D(uInput, uv + vec2(-st.x,  0.0)).rgb;
  vec3 c11 = texture2D(uInput, uv).rgb;
  vec3 c21 = texture2D(uInput, uv + vec2( st.x,  0.0)).rgb;
  vec3 c02 = texture2D(uInput, uv + vec2(-st.x,  st.y)).rgb;
  vec3 c12 = texture2D(uInput, uv + vec2( 0.0,   st.y)).rgb;
  vec3 c22 = texture2D(uInput, uv + vec2( st.x,  st.y)).rgb;

  vec3 m0 = (c00 + c10 + c01 + c11) * 0.25;
  vec3 m1 = (c10 + c20 + c11 + c21) * 0.25;
  vec3 m2 = (c01 + c11 + c02 + c12) * 0.25;
  vec3 m3 = (c11 + c21 + c12 + c22) * 0.25;

  vec3 s0 = (c00 * c00 + c10 * c10 + c01 * c01 + c11 * c11) * 0.25 - m0 * m0;
  vec3 s1 = (c10 * c10 + c20 * c20 + c11 * c11 + c21 * c21) * 0.25 - m1 * m1;
  vec3 s2 = (c01 * c01 + c11 * c11 + c02 * c02 + c12 * c12) * 0.25 - m2 * m2;
  vec3 s3 = (c11 * c11 + c21 * c21 + c12 * c12 + c22 * c22) * 0.25 - m3 * m3;

  float v0 = abs(s0.r) + abs(s0.g) + abs(s0.b);
  float v1 = abs(s1.r) + abs(s1.g) + abs(s1.b);
  float v2 = abs(s2.r) + abs(s2.g) + abs(s2.b);
  float v3 = abs(s3.r) + abs(s3.g) + abs(s3.b);

  float w0 = 1.0 / (0.00002 + v0 * v0 * 40.0);
  float w1 = 1.0 / (0.00002 + v1 * v1 * 40.0);
  float w2 = 1.0 / (0.00002 + v2 * v2 * 40.0);
  float w3 = 1.0 / (0.00002 + v3 * v3 * 40.0);

  return (m0 * w0 + m1 * w1 + m2 * w2 + m3 * w3) / (w0 + w1 + w2 + w3);
}

void main() {
  vec2 px = gl_FragCoord.xy - uPaperOrigin;
  vec2 world = px / max(uPxPerTile, 1.0);
  // Two sheets at different angles, so no fibre in the paper ever repeats in view
  vec2 sheet = px / (460.0 * uPxScale);
  vec4 grain = 0.5 * (texture2D(uParchmentGrain, sheet) + texture2D(uParchmentGrain, mat2(0.80, 0.60, -0.60, 0.80) * sheet * 0.73 + 0.41));
  vec4 wash = texture2D(uParchmentGrain, world * 0.085);
  vec4 bloom = texture2D(uParchmentGrain, world.yx * 0.23 + 0.37);

  // A hand never draws the same edge twice
  vec2 waver = (vec2(bloom.b, wash.a) - 0.5) * 1.6 + (grain.rb - vec2(0.84, 0.5)) * 1.4;
  vec2 uv = clamp(vUv + waver * uTexelSize * uPxScale, vec2(0.001), vec2(0.999));

  vec3 raw = texture2D(uInput, uv).rgb;
  vec2 st = uTexelSize * uPxScale;
  vec3 col = raw;
  float chroma = max(raw.r, max(raw.g, raw.b)) - min(raw.r, min(raw.g, raw.b));
  float painted = smoothstep(0.10, 0.26, chroma - uNightFactor * 0.05);
  if (uDetail > 0.5) col = mix(raw, brush(uv, st * 1.25), 0.22 + 0.40 * painted);

  // Pigment gathers just inside the edge of a wash and leaves the outside clean (4-tap rotated cross)
  vec2 rOff = st * 5.0;
  vec2 rDiag = rOff * 0.707;
  vec3 around = (
    texture2D(uInput, uv + vec2( rDiag.x,  rDiag.y)).rgb +
    texture2D(uInput, uv + vec2(-rDiag.x,  rDiag.y)).rgb +
    texture2D(uInput, uv + vec2( rDiag.x, -rDiag.y)).rgb +
    texture2D(uInput, uv + vec2(-rDiag.x, -rDiag.y)).rgb
  ) * 0.25;
  float pool = clamp((lum(around) - lum(col)) * 3.2, -0.35, 0.8);

  float flow = (wash.b - 0.5) * 1.5 + (bloom.a - 0.5) * 0.9;
  float ringAt = (bloom.b - 0.56) / 0.035;
  float backrun = exp(-ringAt * ringAt);
  float grit = (0.84 - grain.r) * 3.4 + (0.97 - grain.g) * 0.4;
  float glow = smoothstep(0.80, 0.97, lum(raw)) * mix(0.0, 1.0, uNightFactor) + smoothstep(0.5, 0.75, chroma) * smoothstep(0.62, 0.80, lum(raw));
  float density = 1.0 + 0.10 * painted + pool * 0.75 + painted * (flow * 0.62 + backrun * 0.16) + grit * mix(0.34, 0.80, painted);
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
  col = mix(col, min(col, ink + col * 0.16), line * lift * mix(0.58, 0.84, near) * mix(1.0, 0.72, uNightFactor) * (1.0 - clamp(glow, 0.0, 1.0)));

  gl_FragColor = vec4(col, 1.0);
}
`;
