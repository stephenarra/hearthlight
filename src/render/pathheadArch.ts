import * as THREE from 'three';
import {
  addInkOutline,
  createPainterlyMaterial,
  type PainterlyUniforms,
} from './shaders/painterlyShader';

export interface PathheadArchOptions {
  active: boolean;
  accentHex?: string;
  activatesOnDay?: number;
}

/**
 * Dark briar-and-iron enemy gate marking where foes enter the clearing.
 * Styled to match the smoky charcoal enemies rather than cozy village timber:
 * dark, jagged, and void of color except for a single accent on active gates.
 * - Active: open spiked gable gate with one tattered accent banner & ember bead.
 * - Dormant: barred, void-of-color iron-and-charcoal barricade until its opening day.
 */
export function buildPathheadArch(
  shared: PainterlyUniforms,
  { active, accentHex = '#B24232', activatesOnDay }: PathheadArchOptions,
): THREE.Group {
  const isLateDormant = !active && (activatesOnDay ?? 4) >= 7;
  const group = new THREE.Group();
  group.name = active ? 'pathhead_arch_active' : isLateDormant ? 'pathhead_arch_dormant_late' : 'pathhead_arch_dormant';

  // Neutral dark charcoal / weathered ash / forged iron palette (all routed through isEnemy wash).
  // Soften toward surrounding unlit sketch tones outside light so unlit arches stay lower contrast.
  const unlitEnemySoftness = active ? 0.52 : 0.62;
  const woodMat = createPainterlyMaterial(shared, {
    color: active ? '#232022' : isLateDormant ? '#1C1D20' : '#292626',
    isEnemy: true,
    unlitEnemySoftness,
    roughness: 0.94,
    inkBias: 0.14,
  });
  const ironMat = createPainterlyMaterial(shared, {
    color: '#18171A',
    isEnemy: true,
    unlitEnemySoftness,
    roughness: 0.68,
    inkBias: 0.16,
  });
  const barMat = createPainterlyMaterial(shared, {
    color: isLateDormant ? '#343439' : '#3C3938',
    isEnemy: true,
    unlitEnemySoftness,
    roughness: 0.92,
    inkBias: 0.12,
  });
  const boneSealMat = createPainterlyMaterial(shared, {
    color: isLateDormant ? '#605E5C' : '#757069',
    isEnemy: true,
    unlitEnemySoftness,
    roughness: 0.88,
    inkBias: 0.10,
  });
  const outlineColor = '#3B332E';

  const add = (
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    x: number,
    y: number,
    z: number,
    outline = active ? 0.010 : 0.0085,
    shadow = true,
  ) => {
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x, y, z);
    mesh.castShadow = shadow;
    mesh.receiveShadow = shadow;
    mesh.raycast = () => {};
    if (outline > 0) addInkOutline(mesh, outline, outlineColor);
    group.add(mesh);
    return mesh;
  };

  // Asymmetric crooked dark stakes with sharpened iron-tipped finials.
  const posts: Array<{ side: -1 | 1; h: number; lean: number }> = [
    { side: -1, h: 0.90, lean: -0.07 },
    { side: 1, h: 0.84, lean: 0.05 },
  ];
  for (const { side, h, lean } of posts) {
    const post = add(
      new THREE.CylinderGeometry(0.032, 0.064, h, 6),
      woodMat,
      side * 0.36,
      h * 0.5 - 0.04,
      0,
    );
    post.rotation.z = lean;

    // Sharpened dark stake tip jutting above the gable shoulder.
    const tip = add(
      new THREE.ConeGeometry(0.038, 0.17, 5),
      ironMat,
      side * 0.36 - Math.sin(lean) * (h * 0.5 + 0.06),
      h - 0.01,
      0,
      0.010,
    );
    tip.rotation.z = lean;

    // Forged iron strap band gripping the lower post.
    const band = add(
      new THREE.CylinderGeometry(0.052, 0.056, 0.055, 6),
      ironMat,
      side * 0.36 + Math.sin(lean) * 0.12,
      0.28,
      0,
      0.008,
      false,
    );
    band.rotation.z = lean;
  }

  // Jagged peaked gable crossbeams (sharp enemy silhouette instead of a rounded village arch).
  const leftBeam = add(new THREE.BoxGeometry(0.54, 0.062, 0.068), woodMat, -0.19, 0.84, 0, 0.012);
  leftBeam.rotation.z = 0.44;
  const rightBeam = add(new THREE.BoxGeometry(0.54, 0.062, 0.068), woodMat, 0.19, 0.83, 0, 0.012);
  rightBeam.rotation.z = -0.46;

  // Iron outer thorns/spikes crowning the gable ridge.
  for (const sp of [
    { x: -0.22, y: 0.94, rotZ: 0.34, h: 0.16 },
    { x: 0.0, y: 1.04, rotZ: -0.04, h: 0.24 },
    { x: 0.22, y: 0.93, rotZ: -0.36, h: 0.15 },
  ]) {
    const spike = add(new THREE.ConeGeometry(0.028, sp.h, 4), ironMat, sp.x, sp.y, 0, 0.009);
    spike.rotation.z = sp.rotZ;
  }

  // Iron diamond plate binding the gable apex.
  const apexPlate = add(new THREE.BoxGeometry(0.11, 0.11, 0.09), ironMat, 0, 0.91, 0, 0.009);
  apexPlate.rotation.z = Math.PI * 0.25;

  // Hanging dark iron chain & unlit charm (void of color on both active and dormant gates).
  add(new THREE.CylinderGeometry(0.009, 0.009, 0.20, 4), ironMat, 0.22, 0.71, 0, 0.004, false);
  add(new THREE.OctahedronGeometry(0.036, 0), ironMat, 0.22, 0.58, 0, 0.009, false);

  if (active) {
    // One restrained, darkened accent (muted into charcoal so it reads as a hint of route color).
    const accentCol = new THREE.Color(accentHex);
    const hsl = { h: 0, s: 0, l: 0 };
    accentCol.getHSL(hsl);
    accentCol.setHSL(hsl.h, hsl.s * 0.48, Math.min(hsl.l, 0.24));
    const accentMat = createPainterlyMaterial(shared, {
      color: `#${accentCol.getHexString()}`,
      isEnemy: true,
      unlitEnemySoftness,
      roughness: 0.9,
      inkBias: 0.10,
    });
    accentMat.side = THREE.DoubleSide;

    // Small ragged swallowtail pennant hanging from the left gable beam.
    const pennant = new THREE.Shape();
    pennant.moveTo(0, 0);
    pennant.lineTo(0.20, -0.03);
    pennant.lineTo(0.13, -0.11);
    pennant.lineTo(0.19, -0.20);
    pennant.lineTo(0.08, -0.17);
    pennant.lineTo(0.02, -0.23);
    pennant.closePath();
    const flag = add(new THREE.ShapeGeometry(pennant), accentMat, -0.34, 0.78, 0.055, 0.011, false);
    flag.rotation.y = 0.24;
    flag.rotation.z = -0.06;
  } else {
    // Dormant entry: void-of-color spiked barricade closing the gap until its opening day.
    const b1 = add(new THREE.BoxGeometry(0.76, 0.058, 0.044), barMat, 0, 0.40, 0.024, 0.011);
    b1.rotation.z = 0.40;
    const b2 = add(new THREE.BoxGeometry(0.76, 0.058, 0.044), barMat, 0, 0.40, -0.024, 0.011);
    b2.rotation.z = -0.40;
    if (isLateDormant) {
      // Extra low bar and iron spikes for Day 7+ long-sealed gates.
      add(new THREE.BoxGeometry(0.74, 0.046, 0.04), barMat, 0, 0.21, 0, 0.010);
      for (const sx of [-0.18, 0, 0.18]) {
        add(new THREE.ConeGeometry(0.022, 0.10, 4), ironMat, sx, 0.27, 0, 0.007, false);
      }
    }
    // Pale ash-bone binding clasp at the X intersection (neutral, no hue) so the barred gate reads clearly.
    const clasp = add(new THREE.OctahedronGeometry(0.072, 0), boneSealMat, 0, 0.40, 0.025, 0.010, false);
    clasp.scale.set(1, 1, 0.65);
  }

  return group;
}
