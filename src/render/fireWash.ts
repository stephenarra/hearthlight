import * as THREE from 'three';
import { LIGHT_GLSL, PAINT_GLSL, colourFrom, paintUniforms } from './shaders/paint';
import type { PainterlyUniforms } from './shaders/painterlyShader';

/**
 * The flames and coals of the Fire. They are only ever paint: washes laid wet over one another, from rust
 * at the rim to bare paper at the heart. They leave no depth and an alpha of 0, which tells the finishing
 * pass that the paint is wet, so no pen line is drawn round them or through them.
 */
const WIDE = 0.42, TALL = 1.04, FOOT = 0.085, BED = 0.275, AHEAD = 0.045;

const VERTEX = /* glsl */ `
attribute vec3 aMark; // xy = place in the picture, z = 1 for flames, 0 for the coals under them
${LIGHT_GLSL}
varying vec3 vMark;
varying vec2 vHome;
void main() {
  vMark = aMark;
  vHome = lightAt((modelMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xz).rg;
  gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(position, 1.0);
}
`;

const FRAGMENT = /* glsl */ `
${PAINT_GLSL}
varying vec3 vMark;
varying vec2 vHome;

const vec3 RUST = vec3(0.722, 0.251, 0.122);   // #B8401F
const vec3 ORANGE = vec3(0.941, 0.392, 0.094); // #F06418
const vec3 STRAW = vec3(1.0, 0.722, 0.188);    // #FFB830
const vec3 PAPER = vec3(1.0, 0.965, 0.82);

/** One lick of flame: how far inside it p is, as a share of its width. It is fat low down, and its tip curls over. */
float lick(vec2 p, float x, float wide, float tall, float lean, float luck) {
  tall *= 1.0 + 0.07 * sin(uTime * (1.9 + luck) + luck * 21.0);
  float up = p.y / tall;
  float sway = sin(up * 3.6 - uTime * (2.1 + luck * 0.7) + luck * 17.0);
  float mid = x + lean * up * up + wide * 0.42 * sway * up;
  float half_ = wide * 1.9 * sqrt(max(up + 0.06, 0.0)) * pow(max(1.0 - up, 0.0), 0.95);
  return (half_ - abs(p.x - mid)) / wide;
}

/** All the licks together. Thin is how much narrower and shorter this wash is than the one under it. */
float flames(vec2 p, float thin) {
  float w = 1.0 - thin * 0.62, h = 1.0 - thin * 0.52;
  // Small on screen it is one fat flame with a shoulder on each side. Zoomed in, the shoulders part into licks of their own
  float f = lick(p, 0.005, mix(0.265, 0.190, uClose) * w, 0.90 * h, 0.03, 0.10);
  f = max(f, lick(p, mix(-0.150, -0.145, uClose), mix(0.130, 0.110, uClose) * w, mix(0.50, 0.64, uClose) * h, -0.06, 0.55));
  f = max(f, lick(p, mix(0.155, 0.150, uClose), mix(0.130, 0.105, uClose) * w, mix(0.56, 0.69, uClose) * h, 0.07, 0.83));
  if (uClose < 0.02) return f;
  f = max(f, lick(p, -0.245, 0.066 * w, 0.36 * uClose * h, -0.03, 0.31));
  return max(f, lick(p, 0.250, 0.064 * w, 0.38 * uClose * h, 0.02, 0.97));
}

/** Lay one wash over what is there. Where the paper was wet its edge bleeds; elsewhere it dries clear. */
void lay(inout vec4 page, vec3 colour, float inside, float strength, float wet) {
  float soft = mix(0.05, 0.42, wet);
  float a = smoothstep(-soft * 0.5, soft, inside) * strength;
  page = vec4(mix(page.rgb, colour, a / max(a + page.a * (1.0 - a), 0.001)), a + page.a * (1.0 - a));
}

void main() {
  float paint = smoothstep(${colourFrom('built')}, vHome.r);
  vec4 page = vec4(ORANGE, 0.0);
  vec2 p = vMark.xy;
  if (vMark.z > 0.5) {
    // Pigment is carried up with the heat, slower than the flames
    vec2 run = vec2(p.x * 9.0, p.y * 6.0 - uTime * 0.55);
    float drift = noise(run) * 0.65 + noise(run * 2.3 + 9.0) * 0.35;
    float wet = smoothstep(0.42, 0.66, noise(run * 0.8 + 30.0));
    wet *= 1.0 - 0.6 * uNightFactor;
    vec2 q = p + (vec2(noise(run * 1.6 + 3.0), noise(run * 1.6 + 17.0)) - 0.5) * vec2(0.040, 0.030);
    float outer = flames(q, 0.0);
    // The first wash is gold at the foot and orange above. Rust only gathers at the tips and in a few spots along the edge,
    // or the flames would be the colour of the roofs
    float high = p.y + (drift - 0.5) * 0.22;
    vec3 first = mix(mix(STRAW, ORANGE, 0.45), ORANGE, smoothstep(0.10, 0.50, high));
    first = mix(first, RUST, smoothstep(0.56, 0.92, high) * 0.60);
    first = mix(first, mix(ORANGE, RUST, 0.55), smoothstep(0.26, 0.05, outer) * smoothstep(0.34, 0.66, drift) * 0.8);
    // By lamplight the ground is gold too, so the edge is mixed redder and bleeds less
    first = mix(first, mix(ORANGE, RUST, 0.45), uNightFactor * smoothstep(0.75, 0.15, outer) * mix(0.25, 0.75, smoothstep(0.30, 0.62, drift)));
    lay(page, first, outer, mix(0.97, 0.80, wet), wet * 0.6);
    lay(page, mix(STRAW, ORANGE, smoothstep(0.35, 0.95, drift * 0.6 + p.y * 0.8) * 0.6), flames(q, mix(0.30, 0.40, uClose)), 0.95, wet);
    lay(page, mix(STRAW, PAPER, 0.30), flames(q, mix(0.62, 0.78, uClose)), 0.92, wet);
    lay(page, PAPER, flames(q + vec2(0.0, 0.005), mix(0.96, 1.12, uClose)), 0.96, 0.6);
    // A few drops shaken off the brush, rising from the tips
    for (int i = 0; i < 4 && uClose > 0.02; i++) {
      float luck = float(i) * 0.29 + 0.07, age = fract(uTime * (0.22 + luck * 0.10) + luck * 5.3);
      vec2 at = vec2((fract(luck * 7.7) - 0.5) * 0.30 + 0.035 * sin(age * 6.0 + luck * 20.0), 0.54 + age * 0.44);
      vec2 d = (p - at) / vec2(0.019, 0.038);
      lay(page, mix(ORANGE, RUST, luck * 0.6), (1.0 - length(d)) - smoothstep(0.5, 1.0, age) - smoothstep(0.15, 0.0, age), 0.85 * uClose, 0.3);
    }
    // The foot of the flames is lost in the coals
    page.a *= smoothstep(-0.02, 0.07, p.y + (drift - 0.5) * 0.05);
  } else {
    // Coals are blots of rust and straw dropped into a dark wash
    float away = length(p);
    float breath = 0.5 + 0.5 * sin(uTime * 0.9 + noise(p * 5.0) * 9.0);
    float blot = noise(p * 11.0 + 2.0) * 0.6 + noise(p * 23.0) * 0.4;
    float heat = blot + 0.34 * (1.0 - away) + 0.05 * breath;
    // From far off only a dark bed with a glow at the middle of it
    heat = mix(0.40 + 0.24 * (1.0 - away), heat, 0.15 + 0.85 * uClose);
    vec3 coal = mix(vec3(0.27, 0.13, 0.09), RUST, smoothstep(0.46, 0.56, heat));
    coal = mix(coal, ORANGE, smoothstep(0.62, 0.70, heat));
    coal = mix(coal, STRAW, smoothstep(0.76, 0.86, heat));
    page = vec4(coal, smoothstep(1.0, 0.82, away + (blot - 0.5) * 0.25));
  }
  gl_FragColor = vec4(toLight(page.rgb), page.a * paint);
}
`;

let geometry: THREE.BufferGeometry | null = null;
function flat(): THREE.BufferGeometry {
  const pos: number[] = [], mark: number[] = [], index: number[] = [];
  const s = Math.SQRT1_2;
  const quad = (corners: Array<[number, number, number, number, number]>, kind: number) => {
    const at = pos.length / 3;
    for (const [x, y, z, u, v] of corners) { pos.push(x, y, z); mark.push(u, v, kind); }
    index.push(at, at + 1, at + 2, at, at + 2, at + 3);
  };
  quad([[-BED, 0.066, -BED, -1, -1], [-BED, 0.066, BED, -1, 1], [BED, 0.066, BED, 1, 1], [BED, 0.066, -BED, 1, -1]], 0);
  // The flames face the player, who never turns
  quad([[-WIDE, 0], [WIDE, 0], [WIDE, TALL], [-WIDE, TALL]].map(([x, y]) => [x * s + AHEAD, FOOT + y, -x * s + AHEAD, x, y]), 1);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('aMark', new THREE.Float32BufferAttribute(mark, 3));
  geo.setIndex(index);
  return geo;
}

const materials = new WeakMap<object, THREE.ShaderMaterial>();
export function createFlames(shared: PainterlyUniforms): THREE.Mesh {
  geometry ??= flat();
  let mat = materials.get(shared);
  if (!mat) {
    mat = new THREE.ShaderMaterial({
      uniforms: paintUniforms(shared), vertexShader: VERTEX, fragmentShader: FRAGMENT,
      side: THREE.DoubleSide, transparent: true, depthWrite: false,
      // Colour is laid over as usual; alpha is wiped to 0 wherever this paint covers
      blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
    });
    mat.userData.sharedMaterial = mat.userData.sharedTexture = true;
    materials.set(shared, mat);
  }
  const mesh = new THREE.Mesh(geometry, mat);
  mesh.name = 'flames';
  mesh.renderOrder = 15; // over the glow, which would bleach it
  mesh.raycast = () => {};
  mesh.userData.sharedGeometry = mesh.userData.sharedMaterial = mesh.userData.noShadowCaster = true;
  return mesh;
}
