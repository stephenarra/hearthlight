import * as THREE from 'three';

export const selectionPaint = '#FFC979';

// The geometry carries coordinates in ground units so paint grain and the
// pooled edge stay the same size on both small marks and large ranges.
export function createWatercolorIndicator(
  geometry: THREE.BufferGeometry,
  radius: number,
  color: string,
  footprint = false,
): THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial> {
  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    // Lies on the land, so it wins against the slope right under it
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -4,
    side: THREE.DoubleSide,
    uniforms: {
      pigment: { value: new THREE.Color(color) },
      radius: { value: radius },
      footprint: { value: footprint ? 1 : 0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 ground;
      void main() {
        ground = position.xz;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 pigment;
      uniform float radius;
      uniform float footprint;
      varying vec2 ground;

      float hash(vec2 p) {
        vec3 q = fract(vec3(p.xyx) * 0.1031);
        q += dot(q, q.yzx + 33.33);
        return fract((q.x + q.y) * q.z);
      }

      float washNoise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x),
                   mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
      }

      void main() {
        vec2 p = ground;
        vec2 squared = p * p;
        float roundedSquare = sqrt(sqrt(dot(squared, squared)));
        float distanceFromCenter = mix(length(p), roundedSquare, footprint);
        float pools = washNoise(p * 5.5 + vec2(4.7, 7.2));
        float grain = washNoise(p * 53.0);
        float edge = distanceFromCenter - radius + (pools - 0.5) * 0.19 + (grain - 0.5) * 0.033;
        float fill = (1.0 - smoothstep(-0.19, 0.07, edge)) * (0.15 + pools * 0.24);
        float lip = (1.0 - smoothstep(0.018, 0.10, abs(edge + 0.025))) * (0.55 + pools * 0.34);
        float bleed = (1.0 - smoothstep(0.028, 0.16, edge)) * smoothstep(-0.08, 0.06, edge);
        float paper = mix(0.70, 1.0, grain);
        float alpha = clamp(fill + lip + bleed * 0.24, 0.0, 1.0) * paper;
        if (alpha < 0.015) discard;

        // A warm highlight catches the inner edge, with darker pigment
        // collecting where the wet brush meets dry paper.
        vec3 color = mix(pigment * 0.70, mix(pigment, vec3(1.0, 0.94, 0.78), 0.50),
                         lip * (0.8 + 0.2 * pools));
        color = mix(color, pigment * 0.34, bleed * 0.75);
        gl_FragColor = vec4(color, alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
  const mark = new THREE.Mesh(geometry, material);
  mark.renderOrder = footprint ? 10 : 7;
  mark.raycast = () => {};
  return mark;
}

export function createFootprintPaint(radius: number, color = selectionPaint) {
  const size = (radius + 0.25) * 2.4;
  const geometry = new THREE.PlaneGeometry(size, size);
  geometry.rotateX(-Math.PI * 0.5);
  return createWatercolorIndicator(geometry, radius, color, true);
}
