import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {
  addInkOutline,
  createPainterlyMaterial,
  type PainterlyUniforms,
} from './shaders/painterlyShader';
import { getBarkTexture } from './textures';

export interface PathheadArchOptions {
  active: boolean;
  accentHex?: string;
  activatesOnDay?: number;
}

/** A tapering, knuckled branch swept along `points`. Bark runs lengthwise. */
function branch(points: THREE.Vector3[], r0: number, r1: number, seed: number, sides = 6): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(points);
  const segments = Math.max(4, points.length * 3);
  const geo = new THREE.TubeGeometry(curve, segments, 1, sides, false);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const uv = geo.attributes.uv as THREE.BufferAttribute;
  const length = curve.getLength();
  const p = new THREE.Vector3();
  const c = new THREE.Vector3();
  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    curve.getPointAt(t, c);
    const knuckle = 1 + 0.16 * Math.sin(t * 17 + seed * 3.1) + 0.09 * Math.sin(t * 41 + seed);
    const radius = THREE.MathUtils.lerp(r0, r1, Math.pow(t, 0.8)) * knuckle;
    for (let k = 0; k <= sides; k++) {
      const v = i * (sides + 1) + k;
      p.fromBufferAttribute(pos, v).sub(c).multiplyScalar(radius).add(c);
      pos.setXYZ(v, p.x, p.y, p.z);
      uv.setXY(v, (k / sides) * 0.42 + seed * 0.17, t * length * 0.8);
    }
  }
  geo.computeVertexNormals();
  return geo;
}

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** Centre line of the gate, from the left foot (t = 0) over the crown to the right foot (t = 1). */
function archPoint(t: number): THREE.Vector3 {
  const a = Math.PI * (1 - t);
  const c = Math.cos(a);
  const s = Math.sin(a);
  return V(
    Math.sign(c) * Math.pow(Math.abs(c), 0.62) * 0.37,
    Math.pow(s, 0.72) * (0.92 + 0.05 * Math.sin(t * 5)),
    0.02 * Math.sin(t * 9),
  );
}

/** One strand winding round the centre line from `from` to `to`, spreading into a root at its foot. */
function strand(from: number, to: number, phase: number, r: number, seed: number): THREE.BufferGeometry {
  const foot = Math.sign(from - 0.5) * 0.09;
  const points = Array.from({ length: 9 }, (_, i) => {
    const k = i / 8;
    const t = THREE.MathUtils.lerp(from, to, k);
    const p = archPoint(t);
    const wind = phase + k * 5.2;
    const spread = 0.046 + 0.018 * Math.sin(k * 7 + seed) + Math.pow(k, 5) * 0.07;
    const out = p.clone().setY(p.y - 0.25).setZ(0).normalize();
    p.addScaledVector(out, Math.cos(wind) * spread);
    p.z += Math.sin(wind) * spread;
    if (i === 0) p.set(p.x + foot * (1 + Math.cos(phase)), -0.05, Math.sin(phase) * 0.13);
    return p;
  });
  return branch(points, r, r * 0.34, seed);
}

/**
 * Enemy gate: bare branches woven into an arch where foes enter the clearing.
 * - Active: open, with one tattered accent banner.
 * - Dormant: two branches lashed across the gap until its opening day.
 * - Dormant from Day 7: a low bar with thorns as well.
 */
export function buildPathheadArch(
  shared: PainterlyUniforms,
  { active, accentHex = '#B24232', activatesOnDay }: PathheadArchOptions,
): THREE.Group {
  const isLateDormant = !active && (activatesOnDay ?? 4) >= 7;
  const group = new THREE.Group();
  group.name = active ? 'pathhead_arch_active' : isLateDormant ? 'pathhead_arch_dormant_late' : 'pathhead_arch_dormant';

  const barkMat = createPainterlyMaterial(shared, {
    color: '#FFFFFF',
    map: getBarkTexture(),
    roughness: 0.94,
    inkBias: 0.14,
    normalScale: 0.2,
  });
  const barMat = createPainterlyMaterial(shared, {
    color: '#FFFFFF',
    map: getBarkTexture(),
    roughness: 0.94,
    inkBias: 0.12,
    normalScale: 0.2,
  });

  // Weathered, barkless wood: paler and greyer than the living trunks the texture was drawn for
  barkMat.uniforms.uBaseColor.value.setRGB(1.16, 1.18, 1.20);
  barMat.uniforms.uBaseColor.value.setRGB(1.38, 1.42, 1.44).multiplyScalar(isLateDormant ? 0.86 : 1);

  const add = (geo: THREE.BufferGeometry, mat: THREE.Material, outline: number, shadow = true) => {
    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = shadow;
    mesh.receiveShadow = shadow;
    mesh.raycast = () => {};
    addInkOutline(mesh, outline, '#3B2C22');
    group.add(mesh);
    return mesh;
  };
  const addWood = (parts: THREE.BufferGeometry[], mat: THREE.Material, outline: number) => {
    const merged = mergeGeometries(parts, false)!;
    for (const part of parts) part.dispose();
    return add(merged, mat, outline);
  };

  const wood = [
    strand(0.0, 0.70, 0.2, 0.046, 1.3),
    strand(0.02, 0.60, 2.5, 0.036, 2.1),
    strand(0.03, 0.80, 4.4, 0.029, 3.7),
    strand(1.0, 0.34, 0.9, 0.044, 4.9),
    strand(0.98, 0.42, 3.1, 0.035, 5.3),
    strand(0.97, 0.22, 5.0, 0.028, 6.8),
  ];
  // Bare, clawing twigs around the outside
  const twigs: Array<[number, number, number, number]> = [
    [0.20, -0.17, 0.10, 0.05], [0.33, -0.15, 0.17, -0.05], [0.44, -0.07, 0.23, 0.03], [0.55, 0.06, 0.25, -0.03],
    [0.66, 0.15, 0.17, 0.05], [0.79, 0.18, 0.08, -0.04], [0.60, -0.03, 0.17, 0.09],
  ];
  twigs.forEach(([t, dx, dy, dz], i) => {
    const p = archPoint(t);
    wood.push(branch([
      p, V(p.x + dx * 0.55, p.y + dy * 0.35, dz * 0.6), V(p.x + dx * 0.75, p.y + dy, dz),
    ], 0.018, 0.004, i * 1.7, 4));
    wood.push(branch([
      V(p.x + dx * 0.55, p.y + dy * 0.35, dz * 0.6), V(p.x + dx * 0.95, p.y + dy * 0.42, dz * 1.6),
      V(p.x + dx * 1.25, p.y + dy * 0.72, dz * 1.8),
    ], 0.010, 0.003, i * 2.3, 4));
  });
  addWood(wood, barkMat, 0.0085);

  if (active) {
    // One restrained accent, muted so it reads as a hint of route colour.
    const accentCol = new THREE.Color(accentHex);
    const hsl = { h: 0, s: 0, l: 0 };
    accentCol.getHSL(hsl);
    accentCol.setHSL(hsl.h, hsl.s * 0.48, Math.min(hsl.l, 0.24));
    const accentMat = createPainterlyMaterial(shared, {
      color: `#${accentCol.getHexString()}`,
      isEnemy: true,
      unlitEnemySoftness: 0.52,
      roughness: 0.9,
      inkBias: 0.10,
    });
    accentMat.side = THREE.DoubleSide;

    // Small ragged swallowtail pennant hanging from the left of the arch.
    const pennant = new THREE.Shape();
    pennant.moveTo(0, 0);
    pennant.lineTo(0.20, -0.03);
    pennant.lineTo(0.13, -0.11);
    pennant.lineTo(0.19, -0.20);
    pennant.lineTo(0.08, -0.17);
    pennant.lineTo(0.02, -0.23);
    pennant.closePath();
    const flag = add(new THREE.ShapeGeometry(pennant), accentMat, 0.011, false);
    flag.position.set(-0.34, 0.78, 0.085);
    flag.rotation.set(0, 0.24, -0.06);
  } else {
    // Dormant: a crossed barricade closes the gap until its opening day.
    const bars = [
      branch([V(-0.36, 0.23, 0.03), V(-0.1, 0.36, 0.045), V(0.12, 0.44, 0.03), V(0.37, 0.58, 0.02)], 0.042, 0.032, 7.1),
      branch([V(0.36, 0.22, -0.03), V(0.1, 0.35, -0.035), V(-0.12, 0.46, -0.03), V(-0.37, 0.57, -0.02)], 0.042, 0.032, 8.4),
    ];
    if (isLateDormant) {
      bars.push(branch([V(-0.37, 0.20, 0), V(-0.05, 0.225, 0.02), V(0.37, 0.205, 0)], 0.034, 0.028, 9.2));
      for (const x of [-0.18, 0, 0.18]) {
        const thorn = new THREE.ConeGeometry(0.024, 0.12, 5);
        thorn.translate(x, 0.28, 0.005);
        bars.push(thorn);
      }
    }
    addWood(bars, barMat, 0.010);
    // Pale bone clasp where the bars cross, so a closed gate reads at a glance.
    const claspMat = createPainterlyMaterial(shared, {
      color: isLateDormant ? '#B3ABA0' : '#D3C8B4',
      roughness: 0.88,
      inkBias: 0.10,
      metalness: 0,
    });
    const clasp = add(new THREE.OctahedronGeometry(0.072, 0), claspMat, 0.010, false);
    clasp.position.set(0, 0.40, 0.062);
    clasp.scale.set(1, 1, 0.65);
  }

  return group;
}
