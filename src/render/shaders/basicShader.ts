import * as THREE from 'three';

export interface FlatMaterialOptions {
  color?: THREE.ColorRepresentation;
  map?: THREE.Texture | null;
  opacity?: number;
  transparent?: boolean;
  side?: THREE.Side;
  depthTest?: boolean;
  depthWrite?: boolean;
  vertexColors?: boolean;
  polygonOffset?: boolean;
  polygonOffsetFactor?: number;
  polygonOffsetUnits?: number;
}

const FLAT_VERTEX = /* glsl */ `
uniform float uUseMap;
varying vec2 vUv;
varying vec3 vColor;
void main() {
  vUv = uv;
  vec3 col = vec3(1.0);
#ifdef USE_COLOR
  col *= color;
#endif
#ifdef USE_INSTANCING_COLOR
  col *= instanceColor;
#endif
  vColor = col;
  vec4 p = vec4(position, 1.0);
#ifdef USE_INSTANCING
  p = instanceMatrix * p;
#endif
  gl_Position = projectionMatrix * modelViewMatrix * p;
}
`;

const FLAT_FRAGMENT = /* glsl */ `
uniform vec3 uColor;
uniform float uOpacity;
#ifdef USE_MAP
uniform sampler2D uMap;
#endif
varying vec2 vUv;
varying vec3 vColor;
void main() {
  vec4 outCol = vec4(uColor * vColor, uOpacity);
#ifdef USE_MAP
  outCol *= texture2D(uMap, vUv);
#endif
  if (outCol.a < 0.004) discard;
  gl_FragColor = outCol;
}
`;

/**
 * Minimal unlit ShaderMaterial (~350 bytes GLSL vs ~32KB for Three.js MeshBasicMaterial).
 * Supports maps, opacity, vertex colors, InstancedMesh, and instanceColor automatically.
 */
export function createFlatMaterial(opts: FlatMaterialOptions = {}): THREE.ShaderMaterial {
  const uniforms: Record<string, THREE.IUniform> = {
    uColor: { value: new THREE.Color(opts.color ?? '#ffffff') },
    uOpacity: { value: opts.opacity ?? 1.0 },
  };
  const defines: Record<string, number> = {};
  if (opts.map) {
    uniforms.uMap = { value: opts.map };
    defines.USE_MAP = 1;
  }
  const mat = new THREE.ShaderMaterial({
    uniforms,
    defines,
    vertexShader: FLAT_VERTEX,
    fragmentShader: FLAT_FRAGMENT,
    transparent: opts.transparent ?? false,
    side: opts.side ?? THREE.FrontSide,
    depthTest: opts.depthTest ?? true,
    depthWrite: opts.depthWrite ?? !(opts.transparent ?? false),
    vertexColors: opts.vertexColors ?? false,
    polygonOffset: opts.polygonOffset ?? false,
    polygonOffsetFactor: opts.polygonOffsetFactor ?? 0,
    polygonOffsetUnits: opts.polygonOffsetUnits ?? 0,
    toneMapped: false,
  });
  mat.userData.isFlat = true;
  return mat;
}
