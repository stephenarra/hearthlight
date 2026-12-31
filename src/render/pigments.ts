import * as THREE from 'three';

/**
 * The paintbox. Every pixel of the finished picture is mixed from these few pigments, so a tree, a roof
 * and a raider always look painted from the same tin. Each pigment is one wash at four strengths:
 * pooled dark, full, half, and barely tinted paper.
 */
type Wash = readonly [string, string, string, string];
interface Paintbox { ink: Wash; moss: Wash; straw: Wash; rust: Wash; slate: Wash; nightInk: Wash; nightSlate: Wash }

const PAINTBOX: Paintbox = {
  ink: ['#3a2c24', '#7d6a58', '#b9a88c', '#f6efdf'],
  moss: ['#35482d', '#658043', '#a2b665', '#e6eab6'],
  straw: ['#5f4020', '#bd8230', '#edb858', '#fbe7ae'],
  rust: ['#5a2618', '#b64d2a', '#e38852', '#f7d3b4'],
  slate: ['#2b4052', '#4a7d90', '#84bac4', '#dcebe6'],
  nightInk: ['#23232c', '#69747f', '#a59d8f', '#f4ebd6'],
  nightSlate: ['#22242f', '#66747f', '#8f9ca3', '#e2e4dc'],
};

const order = ['ink', 'moss', 'straw', 'rust', 'slate', 'nightInk', 'nightSlate'] as const;

export function mixPaintbox(): THREE.Vector3[] {
  return order.flatMap((k) => PAINTBOX[k].map((hex) => {
    const n = parseInt(hex.slice(1), 16);
    return new THREE.Vector3((n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
  }));
}

export const PIGMENT_GLSL = /* glsl */ `
uniform vec3 uPigments[28];

/** Each strength sits near its own lightness, so a dark pen line stays dark. Night is lifted into mist. */
vec3 washAt(int k, float v, float mist) {
  vec3 a = uPigments[k * 4], b = uPigments[k * 4 + 1], c = uPigments[k * 4 + 2], d = uPigments[k * 4 + 3];
  vec3 col = mix(a, b, smoothstep(mix(0.16, 0.08, mist), mix(0.46, 0.28, mist), v));
  col = mix(col, c, smoothstep(mix(0.46, 0.28, mist), mix(0.70, 0.56, mist), v));
  return mix(col, d, smoothstep(mix(0.70, 0.56, mist), 0.93, v)) * (0.55 + 0.45 * smoothstep(0.0, 0.10, v));
}

float nearHue(float h, float at, float width) {
  float d = abs(fract(h - at + 0.5) - 0.5) / width;
  return exp(-d * d);
}

/** Repaint a colour with the paintbox: its lightness picks the strength, its hue picks the pigment. */
vec3 fromPaintbox(vec3 c, float night) {
  float hi = max(c.r, max(c.g, c.b));
  float span = hi - min(c.r, min(c.g, c.b));
  float hue = 0.0;
  if (span > 0.0001) {
    hue = hi == c.r ? (c.g - c.b) / span : hi == c.g ? 2.0 + (c.b - c.r) / span : 4.0 + (c.r - c.g) / span;
    hue = fract(hue / 6.0);
  }
  float v = dot(c, vec3(0.299, 0.587, 0.114));
  float rust = nearHue(hue, 0.025, 0.045) + 0.02 * nearHue(hue, 0.95, 0.06);
  float straw = nearHue(hue, 0.110, 0.038);
  float moss = nearHue(hue, 0.235, 0.090);
  float slate = nearHue(hue, 0.620, 0.150);
  float all = rust + straw + moss + slate + 0.0001;
  vec3 slateWash = mix(washAt(4, v, 0.0), washAt(6, v, 1.0), night);
  vec3 painted = (washAt(3, v, night * 0.45) * rust + washAt(2, v, night * 0.45) * straw + washAt(1, v, night * 0.45) * moss + slateWash * slate) / all;
  painted = mix(slateWash, painted, smoothstep(0.0, 0.02, all));
  vec3 plain = mix(washAt(0, v, 0.0), washAt(5, v, 1.0), night);
  // Cream paper and grey stone are ink on paper; a cold grey has to be properly blue to count as slate
  float cold = slate / all;
  float hued = smoothstep(mix(0.13, 0.28, cold), mix(0.36, 0.56, cold), span / max(hi, 0.05));
  // A dark straw line is only the pen again
  hued *= mix(1.0, smoothstep(0.12, 0.46, v), straw / all * 0.7);
  return mix(c, mix(plain, painted, hued), 0.88);
}
`;
