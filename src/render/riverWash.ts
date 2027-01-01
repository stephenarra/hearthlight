import * as THREE from 'three';
import { LAND_GLSL, landUniforms } from './groundWash';
import type { PainterlyUniforms } from './shaders/painterlyShader';

/** The river: two blue washes, deeper in the middle, and a few long pale ripples. Never white, so it never looks like mud. */
const VERTEX = /* glsl */ `
#ifdef JOINS
attribute vec2 aWaterBlend;
#endif
uniform mat4 uShadowMatrix;
varying vec2 vUv;
varying vec2 vJoin;
varying vec3 vWorldPos;
varying vec4 vShadowCoord;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vUv = uv;
  vJoin = vec2(1.0);
#ifdef JOINS
  vJoin = aWaterBlend;
#endif
  vWorldPos = wp.xyz;
  vShadowCoord = uShadowMatrix * wp;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

const FRAGMENT = /* glsl */ `
${LAND_GLSL}
varying vec2 vUv;       // x runs downstream, y from bank to bank
varying vec2 vJoin;     // x = how much of a bank this is where streams meet, y = how much covers the stream below
varying vec3 vWorldPos;
varying vec4 vShadowCoord;

/** Long thin strokes lying along the stream. */
float ripple(vec2 p, float w) {
  float row = floor(p.y);
  float along = p.x + hash(vec2(row, 3.0)) * 17.0;
  float cell = floor(along);
  float luck = hash(vec2(cell, row));
  float reach = smoothstep(0.50, 0.20, abs(fract(along) - 0.5) / (0.45 + 0.55 * luck));
  float y = abs(fract(p.y) - 0.5 + (noise(vec2(p.x * 1.7, row)) - 0.5) * 0.5);
  return step(0.68, luck) * (1.0 - smoothstep(w * reach, w * reach + 0.07, y)) * step(0.02, reach);
}

void main() {
  Light l = landLight(vWorldPos);
  vec2 w = vWorldPos.xz;
  float side = vUv.y < 0.5 ? 0.0 : 9.0;
  float bank = abs(vUv.y - 0.5) * 2.0 + (noise(vec2(vUv.x * 5.0, side)) - 0.5) * 0.09 + (noise(vec2(vUv.x * 13.0, side + 4.0)) - 0.5) * 0.04;
  float water = 1.0 - smoothstep(0.865, 0.895, bank);
  float deep = smoothstep(0.90, 0.25, bank);

  // Water only moves where there is light to see it by
  float drift = uTime * 0.05 * l.paint;
  vec2 flow = vec2(vUv.x * 1.5 - drift, vUv.y * 2.6);
  float first = wash(flow + 3.0, 0.50) * smoothstep(0.90, 0.60, bank);
  float second = wash(flow * vec2(1.5, 1.4) + 21.0, 0.57) * smoothstep(0.80, 0.45, bank);
  vec3 pigment = mix(vec3(0.50, 0.73, 0.82), vec3(0.41, 0.65, 0.76), deep);
  pigment *= 1.0 - 0.10 * first - 0.10 * second;
  float pale = ripple(vec2(vUv.x * 2.0 - drift * 1.6, vUv.y * 6.0), 0.045) * smoothstep(0.78, 0.60, bank);
  pigment = mix(pigment, vec3(0.60, 0.82, 0.90), pale * 0.55);
  // Pigment settles against the bank
  float lip = exp(-pow((bank - 0.835) / 0.035, 2.0)) * (0.45 + 0.55 * noise(vec2(vUv.x * 3.0, side + 30.0)));
  pigment = mix(pigment, vec3(0.27, 0.48, 0.56), lip * 0.60);

  // Lamplight is yellow, so the blue has to be stronger to stay blue
  pigment *= mix(vec3(1.0), vec3(0.58, 0.80, 1.02), l.night);

  // Unlit, drawn as on an old map: a soft wash pooled along each bank, two broken lines that
  // follow the shore and thin out toward bare paper in midstream, and a few strokes of current
  float pooled = smoothstep(0.30, 0.86, bank + (noise(w * 1.3) - 0.5) * 0.30);
  float shore = 0.0;
  for (int i = 0; i < 2; i++) {
    float k = float(i);
    float at = 0.72 - 0.17 * k + (noise(vec2(vUv.x * 2.2, side + 90.0 + k * 11.0)) - 0.5) * 0.07;
    float gaps = smoothstep(0.38 + 0.08 * k, 0.56 + 0.08 * k, noise(vec2(vUv.x * 1.5 + k * 5.0, side + 110.0 + k * 7.0)));
    shore = max(shore, (1.0 - smoothstep(0.010, 0.034, abs(bank - at))) * gaps * (1.0 - 0.35 * k));
  }
  float current = ripple(vec2(vUv.x * 1.1, vUv.y * 7.0 + 0.3), 0.035) * smoothstep(0.42, 0.30, bank);
  vec3 sketch = mix(uParchment * 0.985, vec3(0.66, 0.635, 0.59), pooled * 0.62 + second * 0.10);
  sketch = mix(sketch, vec3(0.42, 0.36, 0.31), max(shore * 0.62, current * 0.50) * vJoin.x);

  // One thin pen line follows each bank and lifts now and then
  float lifts = smoothstep(0.22, 0.42, noise(vec2(vUv.x * 2.3, side + 50.0)));
  float pen = exp(-pow((bank - 0.885) / (0.014 + 0.012 * noise(vec2(vUv.x * 6.0, side + 70.0))), 2.0)) * lifts * vJoin.x;
  sketch = mix(sketch, vec3(0.38, 0.31, 0.26), pen * 0.85);
  pigment = mix(pigment, vec3(0.28, 0.25, 0.23), pen * 0.70);

  vec3 col = landColour(sketch, pigment, l, landSun(vShadowCoord, 0.0012));
  float alpha = max(water, pen * 0.9) * vJoin.y;
  if (alpha < 0.015) discard;
  gl_FragColor = vec4(col, alpha);
}
`;

export function createRiverMaterial(shared: PainterlyUniforms, joins: boolean): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: landUniforms(shared),
    defines: joins ? { JOINS: 1 } : {},
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
}
