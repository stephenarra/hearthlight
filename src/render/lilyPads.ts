import * as THREE from 'three';
import { LAND_GLSL, landUniforms } from './groundWash';
import type { PainterlyUniforms } from './shaders/painterlyShader';

/** Lily pads are painted onto the river, not modelled: wet green washes with a dark pooled rim and no pen line. */
const VERTEX = /* glsl */ `
uniform mat4 uShadowMatrix;
varying vec2 vAt;
varying float vLuck;
varying vec3 vWorldPos;
varying vec4 vShadowCoord;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vAt = uv * 2.0 - 1.0;
  vec2 home = modelMatrix[3].xz;
  vLuck = fract(sin(dot(home, vec2(12.9898, 78.233))) * 43758.5453);
  vWorldPos = wp.xyz;
  vShadowCoord = uShadowMatrix * wp;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const FRAGMENT = /* glsl */ `
${LAND_GLSL}
varying vec2 vAt;
varying float vLuck;
varying vec3 vWorldPos;
varying vec4 vShadowCoord;

/** How far inside the pad's loose edge a spot is: 0 at the edge, 1 in the middle. */
float inside(vec2 p) {
  float a = atan(p.y, p.x);
  float reach = 0.74 + (noise(vec2(cos(a), sin(a)) * 1.6 + vLuck * 40.0) - 0.5) * 0.20;
  float d = 1.0 - length(p) / reach;
  // The slit, a little bent, closing just short of the middle
  float slit = p.x < 0.08 ? 1.0 : (abs(p.y - 0.10 * p.x * (vLuck - 0.5)) - 0.30 * (p.x - 0.08)) / reach;
  return min(d, slit);
}

void main() {
  Light l = landLight(vWorldPos);
  vec2 p = vAt;
  float seed = vLuck * 60.0;
  float d = inside(p) + (noise(p * 7.0 + seed) - 0.5) * 0.05;
  float pad = smoothstep(0.0, 0.07, d);

  // Each pad is mixed a little differently: some yellow, some blue, an odd one turning
  vec3 green = mix(vec3(0.60, 0.72, 0.36), vec3(0.42, 0.62, 0.42), vLuck);
  vec3 pigment = mix(green, vec3(0.80, 0.82, 0.50), smoothstep(0.35, 0.75, noise(p * 1.5 + seed)) * 0.55);
  // A second, deeper wash dropped in while the first was wet, and a third that dried with a clear edge
  pigment = mix(pigment, vec3(0.30, 0.50, 0.27), smoothstep(0.40, 0.72, noise(p * 1.3 + seed + 9.0) + p.y * 0.22) * 0.70);
  pigment *= 1.0 - 0.13 * wash(p * 1.2 + seed + 20.0, 0.52);
  if (vLuck > 0.72) pigment = mix(pigment, vec3(0.80, 0.56, 0.32), smoothstep(0.42, 0.05, d) * smoothstep(0.45, 0.70, noise(p * 1.8 + seed + 31.0)) * 0.65);
  // Veins lifted out with a damp brush
  float a = atan(p.y, p.x);
  float vein = smoothstep(0.10, 0.02, abs(fract(a * 1.432 + 0.5) - 0.5) * length(p)) * smoothstep(0.10, 0.30, length(p)) * smoothstep(0.04, 0.24, d);
  pigment = mix(pigment, vec3(0.80, 0.86, 0.60), vein * 0.34);
  // Pigment pools at the rim, heavier on one side
  float rim = smoothstep(0.15, 0.03, d) * (0.25 + 0.75 * smoothstep(0.30, 0.65, noise(p * 2.0 + seed + 50.0)));
  pigment = mix(pigment, vec3(0.17, 0.35, 0.21), rim * 0.55);
  pigment *= mix(vec3(1.0), vec3(0.94, 0.94, 0.80), l.night);

  // Its colour bleeds into the water below
  float under = smoothstep(-0.16, 0.14, inside(p + vec2(-0.05, -0.10)));
  vec3 bleed = vec3(0.20, 0.42, 0.50);
  float alpha = max(pad * 0.94, under * 0.42);
  pigment = mix(bleed, pigment, pad);

#ifdef BLOSSOM
  // A flower of loose petals: pale paper, a rose blush at the heart, a dab of straw
  vec2 q = (p - vec2(-0.16, 0.06)) * 2.5;
  float fa = atan(q.y, q.x) + vLuck * 6.0;
  float petals = 0.56 + 0.30 * abs(cos(fa * 3.0)) + (noise(q * 3.0 + seed) - 0.5) * 0.16;
  float flower = smoothstep(petals, petals - 0.10, length(q));
  float shade = smoothstep(petals + 0.30, petals, length(q));
  pigment *= 1.0 - 0.28 * shade * (1.0 - flower);
  vec3 petal = mix(vec3(0.86, 0.50, 0.50), vec3(0.97, 0.87, 0.82), smoothstep(0.15, 0.80, length(q)));
  petal *= 1.0 - 0.16 * smoothstep(0.35, 0.0, abs(cos(fa * 3.0)));
  petal = mix(petal, vec3(0.94, 0.72, 0.30), smoothstep(0.26, 0.16, length(q)));
  pigment = mix(pigment, petal, flower);
  alpha = max(alpha, flower);
#endif

  // They come and go with the light, like any other paint
  alpha *= smoothstep(0.10, 0.60, l.paint);
  if (alpha < 0.015) discard;
  gl_FragColor = vec4(landColour(uParchment, pigment, l, landSun(vShadowCoord, 0.0012)), alpha);
}
`;

let sheet: THREE.PlaneGeometry | undefined;
const materials = new WeakMap<PainterlyUniforms, THREE.ShaderMaterial[]>();

function padMaterial(shared: PainterlyUniforms, blossom: boolean): THREE.ShaderMaterial {
  let pair = materials.get(shared);
  if (!pair) {
    pair = [false, true].map((flowers) => {
      const mat = new THREE.ShaderMaterial({
        uniforms: landUniforms(shared),
        defines: flowers ? { BLOSSOM: 1 } : {},
        vertexShader: VERTEX,
        fragmentShader: FRAGMENT,
        transparent: true,
        depthWrite: false,
      });
      mat.userData.sharedMaterial = true;
      mat.userData.sharedTexture = true;
      return mat;
    });
    materials.set(shared, pair);
  }
  return pair[Number(blossom)];
}

export function buildLilyPad(shared: PainterlyUniforms, rng: () => number, withBlossom: boolean): THREE.Group {
  sheet ??= new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2) as THREE.PlaneGeometry;
  const paint = new THREE.Mesh(sheet, padMaterial(shared, withBlossom));
  paint.userData.sharedGeometry = true;
  paint.scale.setScalar(0.36 + rng() * 0.12);
  paint.rotation.y = rng() * Math.PI * 2;
  paint.position.y = 0.012;
  paint.renderOrder = 2;
  paint.raycast = () => {};
  const pad = new THREE.Group();
  pad.add(paint);
  return pad;
}
