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
 * Storybook timber pathhead gate marking where enemies enter the clearing.
 * - Active: open archway with a glowing signal lantern and warning pennant.
 * - Dormant: barred/closed archway with an unlit lantern until its opening day.
 */
export function buildPathheadArch(
  shared: PainterlyUniforms,
  { active, accentHex = '#B24232', activatesOnDay }: PathheadArchOptions,
): THREE.Group {
  const isLateDormant = !active && (activatesOnDay ?? 4) >= 7;
  const group = new THREE.Group();
  group.name = active ? 'pathhead_arch_active' : isLateDormant ? 'pathhead_arch_dormant_late' : 'pathhead_arch_dormant';

  const woodMat = createPainterlyMaterial(shared, {
    color: active ? 0x6b472d : isLateDormant ? 0x625f58 : 0x76685d,
    unlitTint: active ? 0xa38b74 : isLateDormant ? 0xa2a09a : 0xb5aa9e,
    roughness: 0.9,
    inkBias: active ? 0.11 : isLateDormant ? 0.11 : 0.07,
  });
  const stoneMat = createPainterlyMaterial(shared, {
    color: 0x878177,
    unlitTint: 0xbcb4a8,
    roughness: 0.92,
    inkBias: 0.07,
  });

  const add = (
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    x: number,
    y: number,
    z: number,
    outline = active ? 0.011 : 0.0085,
    shadow = true,
  ) => {
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x, y, z);
    mesh.castShadow = shadow;
    mesh.receiveShadow = shadow;
    mesh.raycast = () => {};
    if (outline > 0) addInkOutline(mesh, outline);
    group.add(mesh);
    return mesh;
  };

  // Slightly bowed timber posts anchored straight into the painted dirt (no stone footing blocks).
  for (const side of [-1, 1]) {
    const post = add(
      new THREE.CylinderGeometry(0.044, 0.058, 0.78, 7),
      woodMat,
      side * 0.35,
      0.36,
      0,
      active ? 0.011 : 0.0085,
    );
    post.rotation.z = side * 0.06;

    // Small diagonal corner brace tying each post into the arch.
    const brace = add(
      new THREE.BoxGeometry(0.16, 0.042, 0.044),
      woodMat,
      side * 0.27,
      0.69,
      0,
      active ? 0.009 : 0.0075,
    );
    brace.rotation.z = side * -0.78;
  }

  // Curved arched timber lintel spanning overhead.
  add(new THREE.TorusGeometry(0.35, 0.048, 6, 16, Math.PI), woodMat, 0, 0.62, 0, active ? 0.012 : 0.009);

  // Small cap beam seated across the crown for a crisp storybook silhouette from above.
  const crown = add(new THREE.BoxGeometry(0.34, 0.065, 0.12), woodMat, 0, 0.99, 0, active ? 0.010 : 0.008);
  crown.rotation.z = 0.02;

  // Hanging lantern suspended from the right post.
  const hook = add(new THREE.BoxGeometry(0.13, 0.022, 0.022), woodMat, 0.26, 0.64, 0, 0.006, false);
  hook.rotation.z = 0.05;
  const bulbMat = active
    ? createPainterlyMaterial(shared, {
        color: '#FFD796',
        emissive: accentHex,
        emissiveStrength: 0.92,
        alwaysLit: true,
        roughness: 0.25,
      })
    : createPainterlyMaterial(shared, {
        color: isLateDormant ? 0x4f565d : 0x5c534c,
        unlitTint: isLateDormant ? 0x82898f : 0x8d857d,
        roughness: 0.85,
        inkBias: isLateDormant ? 0.14 : 0.12,
      });
  add(new THREE.CylinderGeometry(0.036, 0.030, 0.075, 6), bulbMat, 0.21, 0.56, 0, isLateDormant ? 0.012 : 0.010, false);

  if (active) {
    // Open entry: cloth warning pennant fluttering slightly on the left post.
    const clothMat = createPainterlyMaterial(shared, {
      color: accentHex,
      unlitTint: `#${new THREE.Color(accentHex).lerp(new THREE.Color('#D8CFC2'), 0.35).getHexString()}`,
      roughness: 0.82,
      inkBias: 0.12,
    });
    clothMat.side = THREE.DoubleSide;
    const pennant = new THREE.Shape();
    pennant.moveTo(0, 0);
    pennant.lineTo(0.24, -0.02);
    pennant.lineTo(0.18, -0.09);
    pennant.lineTo(0.24, -0.16);
    pennant.lineTo(0, -0.14);
    pennant.closePath();
    const flag = add(new THREE.ShapeGeometry(pennant), clothMat, -0.34, 0.84, 0.055, 0.011, false);
    flag.rotation.y = 0.22;
  } else {
    // Dormant entry: crossed wooden bars closing the gap until its opening day.
    const barMat = createPainterlyMaterial(shared, {
      color: isLateDormant ? 0x67645e : 0x827164,
      unlitTint: isLateDormant ? 0xa3a098 : 0xbab0a4,
      roughness: 0.92,
      inkBias: isLateDormant ? 0.11 : 0.07,
    });
    const b1 = add(new THREE.BoxGeometry(0.74, 0.055, 0.04), barMat, 0, 0.38, 0.024, isLateDormant ? 0.010 : 0.008);
    b1.rotation.z = 0.38;
    const b2 = add(new THREE.BoxGeometry(0.74, 0.055, 0.04), barMat, 0, 0.38, -0.024, isLateDormant ? 0.010 : 0.008);
    b2.rotation.z = -0.38;
    if (isLateDormant) {
      // Extra slate-ochre cross brace for Day 7+ long-sealed gates.
      add(new THREE.BoxGeometry(0.72, 0.042, 0.036), barMat, 0, 0.22, 0.0, 0.009);
    }
  }

  return group;
}
