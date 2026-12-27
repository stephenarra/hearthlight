import * as THREE from 'three';
import { PALETTE } from '../../game/constants';
import type { EnemyState, SquadState, TerrainKind } from '../../game/types';
import {
  addInkOutline,
  createHearthlightMaterial,
  toSrgbColor,
  type HearthlightUniforms,
} from '../shaders/hearthlightShader';
import { getGlowHaloTexture, getSoftShadowTexture } from '../textures';

export interface CritterVisual {
  group: THREE.Group;
  flashMats: THREE.ShaderMaterial[];
  eyeMats?: THREE.ShaderMaterial[];
  selectionRing?: THREE.Mesh;
  shieldDome?: THREE.Group;
  lanternLightBulb?: THREE.Mesh;
  lanternHalo?: THREE.Sprite;
  critterNodes: THREE.Group[];
  hitBox: THREE.Mesh;
}

interface HpBarRefs {
  sprite: THREE.Sprite;
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  texture: THREE.CanvasTexture;
  lastRatio: number;
  lastIsSquad: boolean;
}

// ---------------------------------------------------------------------------
// Internal helpers
// ---------------------------------------------------------------------------

function makeMesh(
  geo: THREE.BufferGeometry,
  mat: THREE.ShaderMaterial,
  outlineThickness = 0.014,
  outlineColor: string = PALETTE.inkBrown
): THREE.Mesh {
  const m = new THREE.Mesh(geo, mat);
  if (outlineThickness > 0) {
    addInkOutline(m, outlineThickness, outlineColor);
  }
  m.raycast = () => {};
  return m;
}

function makeHpBar(yOffset: number, isSquad: boolean): HpBarRefs {
  const canvas = document.createElement('canvas');
  canvas.width = 96;
  canvas.height = 18;
  const ctx = canvas.getContext('2d')!;
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.NoColorSpace;
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;

  const mat = new THREE.SpriteMaterial({
    map: texture,
    transparent: true,
    depthTest: false,
    depthWrite: false,
  });
  const sprite = new THREE.Sprite(mat);
  sprite.position.y = yOffset;
  sprite.scale.set(isSquad ? 0.72 : 0.62, isSquad ? 0.14 : 0.12, 1);
  sprite.renderOrder = 25;
  sprite.visible = false;
  sprite.raycast = () => {};

  return {
    sprite,
    canvas,
    ctx,
    texture,
    lastRatio: -1,
    lastIsSquad: isSquad,
  };
}

function updateHpBar(refs: HpBarRefs, hp: number, maxHp: number, visible: boolean): void {
  refs.sprite.visible = visible;
  if (!visible) return;
  const ratio = Math.max(0, Math.min(1, maxHp > 0 ? hp / maxHp : 0));
  if (Math.abs(ratio - refs.lastRatio) < 0.01) return;
  refs.lastRatio = ratio;

  const { ctx, canvas } = refs;
  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);

  // Hand-inked pill background
  const r = h * 0.45;
  ctx.fillStyle = '#2B1E16';
  ctx.beginPath();
  ctx.roundRect(1, 1, w - 2, h - 2, r);
  ctx.fill();

  ctx.fillStyle = '#4A382B';
  ctx.beginPath();
  ctx.roundRect(3, 3, w - 6, h - 6, r * 0.78);
  ctx.fill();

  const innerW = (w - 6) * ratio;
  if (innerW > 0.5) {
    let fill = '#6DA35D';
    if (refs.lastIsSquad) {
      fill = ratio > 0.55 ? '#6DA35D' : ratio > 0.28 ? '#E8A83E' : '#C94D3E';
    } else {
      fill = ratio > 0.45 ? '#D4525E' : '#FF7759';
    }
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.roundRect(3, 3, Math.max(4, innerW), h - 6, r * 0.72);
    ctx.fill();

    // Subtle top sheen
    ctx.fillStyle = 'rgba(255, 244, 214, 0.32)';
    ctx.beginPath();
    ctx.roundRect(4, 4, Math.max(2, innerW - 2), (h - 8) * 0.42, r * 0.5);
    ctx.fill();
  }

  refs.texture.needsUpdate = true;
}

function makeHitBox(radius: number, height: number, userData: Record<string, unknown>): THREE.Mesh {
  const geo = new THREE.CylinderGeometry(radius, radius * 1.05, height, 10);
  const mat = new THREE.MeshBasicMaterial({
    transparent: true,
    opacity: 0,
    depthWrite: false,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.y = height * 0.5;
  mesh.userData = { ...userData, isHitBox: true };
  return mesh;
}

function buildSelectionRing(radius: number): THREE.Mesh {
  const geo = new THREE.TorusGeometry(radius, 0.036, 8, 28);
  geo.rotateX(Math.PI * 0.5);
  const mat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(PALETTE.goldHighlight),
    transparent: true,
    opacity: 0.92,
    depthWrite: false,
  });
  const ring = new THREE.Mesh(geo, mat);
  ring.position.y = 0.045;
  ring.visible = false;
  ring.renderOrder = 8;
  ring.raycast = () => {};
  return ring;
}

function buildGroundShadowDisc(radius: number, opacity = 0.48): THREE.Mesh {
  const geo = new THREE.PlaneGeometry(radius * 2.25, radius * 2.25);
  geo.rotateX(-Math.PI * 0.5);
  const mat = new THREE.MeshBasicMaterial({
    map: getSoftShadowTexture(),
    color: new THREE.Color('#241A13'),
    transparent: true,
    opacity,
    depthWrite: false,
  });
  mat.userData.sharedTexture = true;
  const disc = new THREE.Mesh(geo, mat);
  disc.position.y = 0.018;
  disc.renderOrder = 3;
  disc.userData.sharedTexture = true;
  disc.raycast = () => {};
  return disc;
}

// ---------------------------------------------------------------------------
// Individual woodland critter builders
// ---------------------------------------------------------------------------

function buildBadgerCritter(
  shared: HearthlightUniforms,
  flashMats: THREE.ShaderMaterial[],
  scale = 1.0
): THREE.Group {
  const g = new THREE.Group();

  const furDark = createHearthlightMaterial(shared, { color: '#3E3936', inkBias: 0.16 });
  const furWhite = createHearthlightMaterial(shared, { color: '#EFE7D6', inkBias: 0.08 });
  const cloakMat = createHearthlightMaterial(shared, { color: '#4B6780', inkBias: 0.14 });
  const woodMat = createHearthlightMaterial(shared, { color: '#9E6E46' });
  const goldMat = createHearthlightMaterial(shared, { color: '#E2B44F' });
  const steelMat = createHearthlightMaterial(shared, { color: '#C8CFD4' });
  const eyeMat = createHearthlightMaterial(shared, { color: '#211812', alwaysLit: true });
  flashMats.push(furDark, furWhite, cloakMat, woodMat, goldMat, steelMat);

  // Chunky body & slate-blue cloak
  const body = makeMesh(new THREE.SphereGeometry(0.115, 10, 8), furDark, 0.013);
  body.scale.set(1.0, 1.06, 0.92);
  body.position.y = 0.12;
  g.add(body);

  const cloak = makeMesh(new THREE.ConeGeometry(0.135, 0.19, 9), cloakMat, 0.012);
  cloak.position.set(0, 0.145, -0.025);
  cloak.rotation.x = 0.16;
  g.add(cloak);

  // Head with iconic white-and-black badger stripes
  const head = makeMesh(new THREE.SphereGeometry(0.095, 10, 8), furWhite, 0.013);
  head.position.set(0, 0.255, 0.03);
  g.add(head);

  // Dark eye stripes left & right
  for (const s of [-1, 1]) {
    const stripe = new THREE.Mesh(new THREE.SphereGeometry(0.032, 7, 5), furDark);
    stripe.scale.set(0.85, 1.05, 1.7);
    stripe.position.set(s * 0.048, 0.275, 0.068);
    g.add(stripe);

    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.014, 6, 5), eyeMat);
    eye.position.set(s * 0.042, 0.268, 0.112);
    g.add(eye);

    const ear = makeMesh(new THREE.SphereGeometry(0.028, 7, 5), furDark, 0.008);
    ear.position.set(s * 0.068, 0.335, 0.012);
    g.add(ear);
  }

  // Snout + nose
  const snout = makeMesh(new THREE.ConeGeometry(0.044, 0.075, 7), furWhite, 0.009);
  snout.rotation.x = Math.PI * 0.52;
  snout.position.set(0, 0.242, 0.12);
  g.add(snout);

  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.017, 6, 5), eyeMat);
  nose.position.set(0, 0.242, 0.158);
  g.add(nose);

  // Stubby paws
  for (const s of [-1, 1]) {
    const paw = makeMesh(new THREE.SphereGeometry(0.034, 6, 5), furDark, 0.007);
    paw.position.set(s * 0.055, 0.035, 0.025);
    g.add(paw);
  }

  // Oak round shield with golden rim (left hand)
  const shieldGroup = new THREE.Group();
  shieldGroup.position.set(-0.125, 0.165, 0.075);
  shieldGroup.rotation.y = 0.28;
  const shield = makeMesh(new THREE.CylinderGeometry(0.095, 0.095, 0.022, 12), woodMat, 0.01);
  shield.rotation.x = Math.PI * 0.5;
  shieldGroup.add(shield);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.092, 0.012, 6, 14), goldMat);
  rim.position.z = 0.01;
  shieldGroup.add(rim);
  const boss = new THREE.Mesh(new THREE.SphereGeometry(0.025, 7, 5), goldMat);
  boss.scale.set(1, 1, 0.6);
  boss.position.z = 0.016;
  shieldGroup.add(boss);
  g.add(shieldGroup);

  // Stubby sword (right hand)
  const swordGroup = new THREE.Group();
  swordGroup.position.set(0.115, 0.155, 0.065);
  swordGroup.rotation.set(0.55, 0, -0.22);
  const blade = makeMesh(new THREE.BoxGeometry(0.024, 0.145, 0.012), steelMat, 0.007);
  blade.position.y = 0.085;
  swordGroup.add(blade);
  const guard = new THREE.Mesh(new THREE.BoxGeometry(0.068, 0.016, 0.02), goldMat);
  guard.position.y = 0.015;
  swordGroup.add(guard);
  g.add(swordGroup);

  g.scale.setScalar(scale);
  return g;
}

function buildHareCritter(
  shared: HearthlightUniforms,
  flashMats: THREE.ShaderMaterial[],
  scale = 1.0,
  carryLantern = false
): { group: THREE.Group; bulb?: THREE.Mesh; halo?: THREE.Sprite } {
  const g = new THREE.Group();

  const furMat = createHearthlightMaterial(shared, { color: '#DCC6A8', inkBias: 0.1 });
  const earInner = createHearthlightMaterial(shared, { color: '#D8A29C', inkBias: 0.06 });
  const tunicMat = createHearthlightMaterial(shared, { color: '#5E8A4E', inkBias: 0.12 });
  const woodMat = createHearthlightMaterial(shared, { color: '#8A5D3B' });
  const brassMat = createHearthlightMaterial(shared, { color: '#CFA049' });
  const eyeMat = createHearthlightMaterial(shared, { color: '#241811', alwaysLit: true });
  flashMats.push(furMat, earInner, tunicMat, woodMat, brassMat);

  // Slender upright hare body & moss-green tunic
  const tunic = makeMesh(new THREE.ConeGeometry(0.095, 0.21, 9), tunicMat, 0.011);
  tunic.position.y = 0.135;
  g.add(tunic);

  // Fluffy cotton tail
  const tail = makeMesh(new THREE.SphereGeometry(0.036, 7, 5), furMat, 0.008);
  tail.position.set(0, 0.09, -0.085);
  g.add(tail);

  // Head
  const head = makeMesh(new THREE.SphereGeometry(0.075, 9, 7), furMat, 0.011);
  head.position.set(0, 0.275, 0.018);
  g.add(head);

  // Long perky hare ears
  for (const s of [-1, 1]) {
    const ear = makeMesh(new THREE.CapsuleGeometry(0.02, 0.125, 4, 7), furMat, 0.009);
    ear.position.set(s * 0.036, 0.405, -0.006);
    ear.rotation.z = -s * 0.16;
    ear.rotation.x = -0.1;
    g.add(ear);

    const inner = new THREE.Mesh(new THREE.CapsuleGeometry(0.01, 0.085, 3, 5), earInner);
    inner.position.set(s * 0.036, 0.402, 0.009);
    inner.rotation.z = -s * 0.16;
    inner.rotation.x = -0.1;
    g.add(inner);

    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.012, 6, 5), eyeMat);
    eye.position.set(s * 0.032, 0.282, 0.08);
    g.add(eye);
  }

  // Little pink nose
  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.012, 6, 5), earInner);
  nose.position.set(0, 0.268, 0.094);
  g.add(nose);

  // Boots/feet
  for (const s of [-1, 1]) {
    const foot = makeMesh(new THREE.SphereGeometry(0.03, 6, 5), furMat, 0.007);
    foot.scale.set(0.85, 0.6, 1.45);
    foot.position.set(s * 0.04, 0.024, 0.03);
    g.add(foot);
  }

  let bulb: THREE.Mesh | undefined;
  let halo: THREE.Sprite | undefined;
  if (carryLantern) {
    // Brass-framed glowing amber lantern on a curved stick!
    const stick = makeMesh(new THREE.CylinderGeometry(0.012, 0.015, 0.42, 6), woodMat, 0.006);
    stick.position.set(0.11, 0.26, 0.075);
    stick.rotation.z = -0.12;
    g.add(stick);

    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.095, 0.016, 0.016), brassMat);
    arm.position.set(0.14, 0.46, 0.09);
    g.add(arm);

    const bulbMat = createHearthlightMaterial(shared, {
      color: PALETTE.creamLight,
      emissive: PALETTE.amberGlow,
      emissiveStrength: 1.05,
      alwaysLit: true,
    });
    bulb = makeMesh(new THREE.OctahedronGeometry(0.052, 1), bulbMat, 0.008);
    bulb.position.set(0.18, 0.395, 0.09);
    g.add(bulb);

    const haloMat = new THREE.SpriteMaterial({
      map: getGlowHaloTexture(),
      color: new THREE.Color('#FFB14F'),
      transparent: true,
      opacity: 0.21,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    haloMat.userData.sharedTexture = true;
    halo = new THREE.Sprite(haloMat);
    halo.position.set(0.18, 0.395, 0.09);
    halo.scale.set(0.72, 0.72, 1);
    halo.renderOrder = 14;
    halo.userData.sharedTexture = true;
    halo.raycast = () => {};
    g.add(halo);

    const cap = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.038, 6), brassMat);
    cap.position.set(0.18, 0.438, 0.09);
    g.add(cap);
  }

  g.scale.setScalar(scale);
  return { group: g, bulb, halo };
}

function buildOtterCritter(
  shared: HearthlightUniforms,
  flashMats: THREE.ShaderMaterial[],
  scale = 1.0
): THREE.Group {
  const g = new THREE.Group();

  const furMat = createHearthlightMaterial(shared, { color: '#8A5638', inkBias: 0.14 });
  const bellyMat = createHearthlightMaterial(shared, { color: '#E8D2B2', inkBias: 0.08 });
  const scarfMat = createHearthlightMaterial(shared, { color: '#398A92', inkBias: 0.12 });
  const woodMat = createHearthlightMaterial(shared, { color: '#9E6E46' });
  const steelMat = createHearthlightMaterial(shared, { color: '#D0D6DA' });
  const eyeMat = createHearthlightMaterial(shared, { color: '#211812', alwaysLit: true });
  flashMats.push(furMat, bellyMat, scarfMat, woodMat, steelMat);

  // Sleek torso + cream belly patch
  const body = makeMesh(new THREE.CapsuleGeometry(0.072, 0.13, 5, 8), furMat, 0.011);
  body.position.y = 0.145;
  g.add(body);

  const belly = new THREE.Mesh(new THREE.SphereGeometry(0.056, 7, 6), bellyMat);
  belly.scale.set(0.88, 1.35, 0.55);
  belly.position.set(0, 0.14, 0.052);
  g.add(belly);

  // Teal flowing scarf
  const scarf = makeMesh(new THREE.TorusGeometry(0.07, 0.022, 6, 12), scarfMat, 0.008);
  scarf.rotation.x = Math.PI * 0.5;
  scarf.position.y = 0.22;
  g.add(scarf);

  const tailScarf = makeMesh(new THREE.BoxGeometry(0.036, 0.11, 0.014), scarfMat, 0.006);
  tailScarf.position.set(0.038, 0.185, -0.08);
  tailScarf.rotation.z = 0.35;
  tailScarf.rotation.x = 0.35;
  g.add(tailScarf);

  // Head
  const head = makeMesh(new THREE.SphereGeometry(0.072, 9, 7), furMat, 0.011);
  head.scale.set(1.08, 0.92, 1.0);
  head.position.set(0, 0.268, 0.015);
  g.add(head);

  const muzzle = new THREE.Mesh(new THREE.SphereGeometry(0.038, 7, 5), bellyMat);
  muzzle.scale.set(1.2, 0.72, 0.85);
  muzzle.position.set(0, 0.252, 0.072);
  g.add(muzzle);

  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.014, 6, 5), eyeMat);
  nose.position.set(0, 0.26, 0.104);
  g.add(nose);

  for (const s of [-1, 1]) {
    const ear = makeMesh(new THREE.SphereGeometry(0.021, 6, 5), furMat, 0.006);
    ear.position.set(s * 0.064, 0.308, 0.0);
    g.add(ear);

    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.012, 6, 5), eyeMat);
    eye.position.set(s * 0.032, 0.278, 0.074);
    g.add(eye);
  }

  // Sleek otter tail
  const otterTail = makeMesh(new THREE.ConeGeometry(0.036, 0.18, 7), furMat, 0.009);
  otterTail.rotation.x = -Math.PI * 0.58;
  otterTail.position.set(0, 0.085, -0.13);
  g.add(otterTail);

  // Tiny wooden spear
  const spearGroup = new THREE.Group();
  spearGroup.position.set(0.11, 0.16, 0.04);
  spearGroup.rotation.x = 0.82;
  const shaft = makeMesh(new THREE.CylinderGeometry(0.01, 0.01, 0.36, 6), woodMat, 0.005);
  shaft.position.y = 0.06;
  spearGroup.add(shaft);
  const tip = makeMesh(new THREE.ConeGeometry(0.025, 0.075, 5), steelMat, 0.006);
  tip.position.y = 0.26;
  spearGroup.add(tip);
  g.add(spearGroup);

  g.scale.setScalar(scale);
  return g;
}

function buildSquirrelCritter(
  shared: HearthlightUniforms,
  flashMats: THREE.ShaderMaterial[],
  scale = 1.0
): THREE.Group {
  const g = new THREE.Group();

  const furMat = createHearthlightMaterial(shared, { color: '#C66634', inkBias: 0.12 });
  const bellyMat = createHearthlightMaterial(shared, { color: '#F0DFC2', inkBias: 0.07 });
  const woodMat = createHearthlightMaterial(shared, { color: '#8C5B35' });
  const goldMat = createHearthlightMaterial(shared, { color: '#E8B849' });
  const eyeMat = createHearthlightMaterial(shared, { color: '#211812', alwaysLit: true });
  flashMats.push(furMat, bellyMat, woodMat, goldMat);

  // Body + cream chest
  const body = makeMesh(new THREE.SphereGeometry(0.085, 9, 7), furMat, 0.011);
  body.scale.set(0.95, 1.15, 0.9);
  body.position.y = 0.12;
  g.add(body);

  const belly = new THREE.Mesh(new THREE.SphereGeometry(0.055, 7, 5), bellyMat);
  belly.position.set(0, 0.115, 0.052);
  g.add(belly);

  // Big curled fluffy tail!
  const tailBase = makeMesh(new THREE.SphereGeometry(0.072, 8, 6), furMat, 0.01);
  tailBase.scale.set(0.75, 1.25, 0.9);
  tailBase.position.set(0, 0.16, -0.10);
  tailBase.rotation.x = -0.35;
  g.add(tailBase);
  const tailTip = makeMesh(new THREE.SphereGeometry(0.068, 8, 6), furMat, 0.01);
  tailTip.scale.set(0.8, 1.15, 0.88);
  tailTip.position.set(0, 0.275, -0.13);
  tailTip.rotation.x = 0.35;
  g.add(tailTip);

  // Head + tufted ears
  const head = makeMesh(new THREE.SphereGeometry(0.07, 9, 7), furMat, 0.011);
  head.position.set(0, 0.245, 0.02);
  g.add(head);

  for (const s of [-1, 1]) {
    const ear = makeMesh(new THREE.ConeGeometry(0.026, 0.068, 5), furMat, 0.007);
    ear.position.set(s * 0.044, 0.315, 0.008);
    ear.rotation.z = -s * 0.22;
    g.add(ear);

    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.012, 6, 5), eyeMat);
    eye.position.set(s * 0.032, 0.252, 0.08);
    g.add(eye);
  }

  // Curved wooden bow + golden acorn arrow
  const bow = makeMesh(new THREE.TorusGeometry(0.11, 0.013, 6, 12, Math.PI * 1.15), woodMat, 0.006);
  bow.position.set(0.095, 0.16, 0.09);
  bow.rotation.y = Math.PI * 0.5;
  bow.rotation.z = -Math.PI * 0.55;
  g.add(bow);

  const arrowShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.007, 0.18, 5), goldMat);
  arrowShaft.rotation.x = Math.PI * 0.5;
  arrowShaft.position.set(0.095, 0.16, 0.13);
  g.add(arrowShaft);

  const acornTip = new THREE.Mesh(new THREE.SphereGeometry(0.02, 6, 5), goldMat);
  acornTip.position.set(0.095, 0.16, 0.22);
  g.add(acornTip);

  g.scale.setScalar(scale);
  return g;
}

// ---------------------------------------------------------------------------
// Public Squad Builder
// ---------------------------------------------------------------------------

export function buildSquadVisual(shared: HearthlightUniforms, squad: SquadState): CritterVisual {
  const group = new THREE.Group();
  group.name = `squad_${squad.id}_${squad.species}`;

  const flashMats: THREE.ShaderMaterial[] = [];
  const critterNodes: THREE.Group[] = [];

  // Tight cozy triangle formation around squad center
  const formation: Array<[number, number, number]> = [
    [0, 0.17, 1.04],
    [-0.19, -0.13, 0.92],
    [0.19, -0.13, 0.92],
  ];

  let lanternLightBulb: THREE.Mesh | undefined;
  let lanternHalo: THREE.Sprite | undefined;
  let shieldDome: THREE.Group | undefined;

  for (let i = 0; i < 3; i++) {
    const [fx, fz, sc] = formation[i];
    let node: THREE.Group;
    if (squad.species === 'badger') {
      node = buildBadgerCritter(shared, flashMats, sc);
    } else if (squad.species === 'hare') {
      const built = buildHareCritter(shared, flashMats, sc, i === 0);
      node = built.group;
      if (built.bulb) lanternLightBulb = built.bulb;
      if (built.halo) lanternHalo = built.halo;
    } else if (squad.species === 'otter') {
      node = buildOtterCritter(shared, flashMats, sc);
    } else {
      node = buildSquirrelCritter(shared, flashMats, sc);
    }

    node.position.set(fx, 0, fz);
    node.userData.baseX = fx;
    node.userData.baseZ = fz;
    node.userData.phase = i * 2.09;
    group.add(node);
    critterNodes.push(node);
  }

  // Badger Oak Shieldwall golden aura dome
  if (squad.species === 'badger') {
    shieldDome = new THREE.Group();
    shieldDome.visible = false;
    const domeGeo = new THREE.SphereGeometry(0.46, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.56);
    const domeMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(PALETTE.goldHighlight),
      transparent: true,
      opacity: 0.24,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const dome = new THREE.Mesh(domeGeo, domeMat);
    dome.position.y = 0.04;
    dome.raycast = () => {};
    shieldDome.add(dome);

    const wireMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color('#FFF1C9'),
      wireframe: true,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
    });
    const wire = new THREE.Mesh(new THREE.IcosahedronGeometry(0.465, 1), wireMat);
    wire.position.y = 0.14;
    wire.scale.y = 0.78;
    wire.raycast = () => {};
    shieldDome.add(wire);

    const baseRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.45, 0.025, 6, 24),
      new THREE.MeshBasicMaterial({
        color: new THREE.Color('#FFB85C'),
        transparent: true,
        opacity: 0.85,
        depthWrite: false,
      })
    );
    baseRing.rotation.x = Math.PI * 0.5;
    baseRing.position.y = 0.05;
    baseRing.raycast = () => {};
    shieldDome.add(baseRing);

    group.add(shieldDome);
  }

  // Otter creek swim ripple ring
  if (squad.species === 'otter') {
    const ripple = new THREE.Mesh(
      new THREE.RingGeometry(0.28, 0.42, 22),
      new THREE.MeshBasicMaterial({
        color: new THREE.Color('#E3F6F4'),
        transparent: true,
        opacity: 0.55,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    ripple.rotation.x = -Math.PI * 0.5;
    ripple.position.y = 0.03;
    ripple.visible = false;
    ripple.raycast = () => {};
    group.add(ripple);
    group.userData.swimRipple = ripple;
  }

  // Soft ground contact shadow
  group.add(buildGroundShadowDisc(0.38, 0.28));

  // Selection ring
  const selectionRing = buildSelectionRing(0.45);
  group.add(selectionRing);

  // World-space HP bar
  const hpBar = makeHpBar(0.68, true);
  group.add(hpBar.sprite);
  group.userData.hpBar = hpBar;
  group.userData.species = squad.species;
  group.userData.lastPosX = squad.pos.x;
  group.userData.lastPosY = squad.pos.y;
  group.userData.isMovingSmooth = 0;

  // Generous raycast hitBox (radius 0.56) for effortless slow-mo selection!
  const hitBox = makeHitBox(0.56, 0.85, { squadId: squad.id });
  group.add(hitBox);

  return {
    group,
    flashMats,
    selectionRing,
    shieldDome,
    lanternLightBulb,
    lanternHalo,
    critterNodes,
    hitBox,
  };
}

// ---------------------------------------------------------------------------
// Public Enemy Builder (high-contrast charcoal/violet + glowing eyes)
// ---------------------------------------------------------------------------

export function buildEnemyVisual(shared: HearthlightUniforms, enemy: EnemyState): CritterVisual {
  const group = new THREE.Group();
  group.name = `enemy_${enemy.id}_${enemy.kind}`;

  const flashMats: THREE.ShaderMaterial[] = [];
  const eyeMats: THREE.ShaderMaterial[] = [];
  const critterNodes: THREE.Group[] = [];

  const bodyMat = createHearthlightMaterial(shared, {
    color: PALETTE.enemyCharcoal,
    isEnemy: true,
    inkBias: 0.24,
  });
  const cloakMat = createHearthlightMaterial(shared, {
    color: PALETTE.enemyViolet,
    isEnemy: true,
    inkBias: 0.22,
  });
  const woodMat = createHearthlightMaterial(shared, {
    color: '#46332D',
    isEnemy: true,
  });
  const eyeColor =
    enemy.kind === 'crow'
      ? '#FFD166'
      : enemy.kind === 'stoat_boss'
        ? '#FF7E3D'
        : enemy.kind === 'briarback_boss'
          ? '#FFA94D'
          : PALETTE.enemyEye;
  const eyeMat = createHearthlightMaterial(shared, {
    color: eyeColor,
    emissive: eyeColor,
    emissiveStrength: 1.55,
    alwaysLit: true,
  });
  eyeMats.push(eyeMat);
  flashMats.push(bodyMat, cloakMat, woodMat);

  if (enemy.kind === 'weasel') {
    const unit = new THREE.Group();
    const torso = makeMesh(new THREE.CapsuleGeometry(0.088, 0.17, 5, 8), bodyMat, 0.014, '#16101E');
    torso.position.y = 0.17;
    torso.rotation.x = 0.28;
    unit.add(torso);

    // Tattered violet cloak
    const cloak = makeMesh(new THREE.ConeGeometry(0.145, 0.24, 7), cloakMat, 0.013, '#16101E');
    cloak.position.set(0, 0.16, -0.04);
    cloak.rotation.x = 0.32;
    unit.add(cloak);

    // Sleek hunched head & pointed snout
    const head = makeMesh(new THREE.SphereGeometry(0.082, 8, 7), bodyMat, 0.013, '#16101E');
    head.position.set(0, 0.28, 0.075);
    unit.add(head);

    const snout = makeMesh(new THREE.ConeGeometry(0.045, 0.11, 6), bodyMat, 0.01, '#16101E');
    snout.rotation.x = Math.PI * 0.52;
    snout.position.set(0, 0.265, 0.16);
    unit.add(snout);

    for (const s of [-1, 1]) {
      const ear = makeMesh(new THREE.ConeGeometry(0.025, 0.055, 5), cloakMat, 0.008, '#16101E');
      ear.position.set(s * 0.052, 0.35, 0.05);
      ear.rotation.z = -s * 0.2;
      unit.add(ear);

      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.02, 6, 5), eyeMat);
      eye.position.set(s * 0.038, 0.292, 0.135);
      unit.add(eye);
    }

    // Tiny twig spear
    const spear = makeMesh(new THREE.CylinderGeometry(0.01, 0.012, 0.38, 5), woodMat, 0.006, '#16101E');
    spear.rotation.x = 1.05;
    spear.position.set(0.11, 0.18, 0.12);
    unit.add(spear);

    group.add(unit);
    critterNodes.push(unit);
    group.add(buildGroundShadowDisc(0.24, 0.35));
  } else if (enemy.kind === 'stoat') {
    // Larger broad-shouldered bruiser with dark spiked club!
    const unit = new THREE.Group();
    const torso = makeMesh(new THREE.SphereGeometry(0.19, 10, 8), bodyMat, 0.018, '#140F1C');
    torso.scale.set(1.12, 1.18, 0.96);
    torso.position.y = 0.24;
    unit.add(torso);

    const scarf = makeMesh(new THREE.TorusGeometry(0.145, 0.042, 7, 12), cloakMat, 0.014, '#140F1C');
    scarf.rotation.x = Math.PI * 0.5;
    scarf.position.y = 0.35;
    unit.add(scarf);

    // Broad head & heavy furrowed brow
    const head = makeMesh(new THREE.SphereGeometry(0.125, 9, 8), bodyMat, 0.016, '#140F1C');
    head.position.set(0, 0.44, 0.045);
    unit.add(head);

    const brow = makeMesh(new THREE.BoxGeometry(0.18, 0.04, 0.06), cloakMat, 0.01, '#140F1C');
    brow.position.set(0, 0.475, 0.13);
    unit.add(brow);

    for (const s of [-1, 1]) {
      const ear = makeMesh(new THREE.SphereGeometry(0.036, 6, 5), bodyMat, 0.009, '#140F1C');
      ear.position.set(s * 0.095, 0.535, 0.01);
      unit.add(ear);

      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.025, 6, 5), eyeMat);
      eye.position.set(s * 0.052, 0.445, 0.15);
      unit.add(eye);
    }

    // Spiked club
    const club = new THREE.Group();
    club.position.set(0.22, 0.25, 0.09);
    club.rotation.set(0.55, 0, -0.25);
    const handle = makeMesh(new THREE.CylinderGeometry(0.022, 0.042, 0.38, 7), woodMat, 0.01, '#140F1C');
    handle.position.y = 0.14;
    club.add(handle);
    for (let k = 0; k < 4; k++) {
      const a = (k / 4) * Math.PI * 2;
      const spike = new THREE.Mesh(new THREE.ConeGeometry(0.016, 0.05, 5), cloakMat);
      spike.position.set(Math.cos(a) * 0.048, 0.24, Math.sin(a) * 0.048);
      spike.rotation.z = -Math.cos(a) * 1.4;
      spike.rotation.x = Math.sin(a) * 1.4;
      club.add(spike);
    }
    unit.add(club);

    group.add(unit);
    critterNodes.push(unit);
    group.add(buildGroundShadowDisc(0.36, 0.4));
  } else if (enemy.kind === 'stoat_boss') {
    // THE LANTERN THIEF (~1.65x hulking hunched Stoat Sapper with tattered cloak & iron cage staff)
    const unit = new THREE.Group();
    const torso = makeMesh(new THREE.SphereGeometry(0.22, 12, 9), bodyMat, 0.022, '#120C1A');
    torso.scale.set(1.18, 1.24, 1.0);
    torso.position.set(0, 0.28, -0.02);
    unit.add(torso);

    // Tattered charcoal-violet mantle & ragged collar
    const cloak = makeMesh(new THREE.ConeGeometry(0.32, 0.48, 8), cloakMat, 0.02, '#120C1A');
    cloak.position.set(0, 0.28, -0.08);
    cloak.rotation.x = 0.24;
    unit.add(cloak);
    const scarf = makeMesh(new THREE.TorusGeometry(0.18, 0.052, 7, 12), cloakMat, 0.016, '#120C1A');
    scarf.rotation.x = Math.PI * 0.5;
    scarf.position.y = 0.46;
    unit.add(scarf);

    // Hunched scarred head & fierce red-amber eyes
    const head = makeMesh(new THREE.SphereGeometry(0.145, 10, 8), bodyMat, 0.018, '#120C1A');
    head.position.set(0, 0.54, 0.08);
    unit.add(head);
    const hood = makeMesh(new THREE.ConeGeometry(0.185, 0.24, 7), cloakMat, 0.015, '#120C1A');
    hood.position.set(0, 0.61, 0.03);
    hood.rotation.x = -0.35;
    unit.add(hood);
    for (const s of [-1, 1]) {
      const ear = makeMesh(new THREE.SphereGeometry(0.04, 6, 5), bodyMat, 0.01, '#120C1A');
      ear.position.set(s * 0.115, 0.64, 0.03);
      unit.add(ear);
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.032, 7, 5), eyeMat);
      eye.position.set(s * 0.06, 0.545, 0.195);
      unit.add(eye);
    }

    // Iron hook staff carrying a stolen glowing amber lantern cage!
    const ironMat = createHearthlightMaterial(shared, { color: '#2F2C38', isEnemy: true });
    flashMats.push(ironMat);
    const staff = new THREE.Group();
    staff.position.set(0.28, 0.30, 0.12);
    staff.rotation.set(0.32, 0, -0.18);
    const pole = makeMesh(new THREE.CylinderGeometry(0.02, 0.028, 0.92, 6), ironMat, 0.01, '#120C1A');
    pole.position.y = 0.22;
    staff.add(pole);
    const hook = makeMesh(new THREE.TorusGeometry(0.11, 0.02, 6, 12, Math.PI * 1.15), ironMat, 0.008, '#120C1A');
    hook.position.set(0.08, 0.68, 0);
    hook.rotation.z = -0.3;
    staff.add(hook);

    // Dangling captured ember cage
    const stolenGlowMat = createHearthlightMaterial(shared, {
      color: '#FFD07B',
      emissive: '#FF8C2E',
      emissiveStrength: 1.45,
      alwaysLit: true,
    });
    const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.075, 1), stolenGlowMat);
    core.position.set(0.17, 0.54, 0);
    staff.add(core);
    const cage = new THREE.Mesh(
      new THREE.CylinderGeometry(0.095, 0.09, 0.16, 6, 1, true),
      new THREE.MeshBasicMaterial({ color: new THREE.Color('#22192B'), wireframe: true })
    );
    cage.position.set(0.17, 0.54, 0);
    cage.raycast = () => {};
    staff.add(cage);
    const cageHalo = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: getGlowHaloTexture(),
        color: new THREE.Color('#FFB14F'),
        transparent: true,
        opacity: 0.28,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    cageHalo.position.set(0.17, 0.54, 0);
    cageHalo.scale.set(0.68, 0.68, 1);
    cageHalo.raycast = () => {};
    cageHalo.userData.sharedTexture = true;
    (cageHalo.material as THREE.SpriteMaterial).userData.sharedTexture = true;
    staff.add(cageHalo);

    unit.add(staff);
    unit.scale.setScalar(1.32);
    group.add(unit);
    critterNodes.push(unit);
    group.add(buildGroundShadowDisc(0.58, 0.48));
  } else if (enemy.kind === 'briarback_boss') {
    // THE PALE STAG (~1.95x towering skeletal-antlered woodland stag woven with dark bramble vines)
    const unit = new THREE.Group();
    const boneMat = createHearthlightMaterial(shared, { color: '#D9D1C0', inkBias: 0.22 });
    const briarMat = createHearthlightMaterial(shared, { color: '#2F2138', isEnemy: true, inkBias: 0.26 });
    const runeMat = createHearthlightMaterial(shared, {
      color: '#FF9E44',
      emissive: '#FF6A2B',
      emissiveStrength: 1.6,
      alwaysLit: true,
    });
    flashMats.push(boneMat, briarMat);
    eyeMats.push(runeMat);

    // Tall gaunt stag body
    const body = makeMesh(new THREE.CapsuleGeometry(0.18, 0.42, 6, 10), bodyMat, 0.022, '#120C1A');
    body.rotation.x = Math.PI * 0.5;
    body.position.set(0, 0.62, -0.02);
    unit.add(body);

    // Glowing ember chest rune
    const rune = new THREE.Mesh(new THREE.OctahedronGeometry(0.085, 0), runeMat);
    rune.scale.set(0.75, 1.35, 0.45);
    rune.position.set(0, 0.66, 0.34);
    unit.add(rune);

    // Four spindly hooved legs
    const legCoords: Array<[number, number]> = [
      [-0.14, 0.20],
      [0.14, 0.20],
      [-0.15, -0.22],
      [0.15, -0.22],
    ];
    for (const [lx, lz] of legCoords) {
      const leg = makeMesh(new THREE.CylinderGeometry(0.036, 0.024, 0.58, 6), bodyMat, 0.014, '#120C1A');
      leg.position.set(lx, 0.29, lz);
      unit.add(leg);
    }

    // Arching briar vines wrapped across its back
    for (let v = 0; v < 3; v++) {
      const vine = makeMesh(new THREE.TorusGeometry(0.24 + v * 0.02, 0.022, 5, 14, Math.PI * 1.1), briarMat, 0.01, '#120C1A');
      vine.position.set(0, 0.65, -0.14 + v * 0.16);
      vine.rotation.z = (v - 1) * 0.25;
      unit.add(vine);
    }

    // Graceful tall neck & pale skull head
    const neck = makeMesh(new THREE.CylinderGeometry(0.085, 0.135, 0.52, 8), bodyMat, 0.018, '#120C1A');
    neck.position.set(0, 0.92, 0.26);
    neck.rotation.x = 0.28;
    unit.add(neck);

    const skull = makeMesh(new THREE.ConeGeometry(0.115, 0.30, 7), boneMat, 0.016, '#120C1A');
    skull.rotation.x = Math.PI * 0.55;
    skull.position.set(0, 1.14, 0.42);
    unit.add(skull);

    for (const s of [-1, 1]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.032, 6, 5), eyeMat);
      eye.position.set(s * 0.068, 1.16, 0.42);
      unit.add(eye);

      // Towering branching skeletal antlers
      const mainBeam = makeMesh(new THREE.CylinderGeometry(0.018, 0.032, 0.62, 6), boneMat, 0.012, '#120C1A');
      mainBeam.position.set(s * 0.18, 1.44, 0.30);
      mainBeam.rotation.z = -s * 0.52;
      mainBeam.rotation.x = -0.22;
      unit.add(mainBeam);

      for (const [ty, tx, rz] of [
        [1.42, 0.30, -0.88],
        [1.56, 0.36, -0.45],
        [1.64, 0.22, 0.12],
      ] as Array<[number, number, number]>) {
        const tine = makeMesh(new THREE.ConeGeometry(0.022, 0.26, 5), boneMat, 0.009, '#120C1A');
        tine.position.set(s * tx, ty, 0.28);
        tine.rotation.z = s * rz;
        unit.add(tine);
      }
    }

    unit.scale.setScalar(1.22);
    group.add(unit);
    critterNodes.push(unit);
    group.add(buildGroundShadowDisc(0.72, 0.52));
  } else {
    // 'crow' — sweeping raven with articulated left/right wings!
    const beakMat = createHearthlightMaterial(shared, { color: '#E0B24C', alwaysLit: true });
    flashMats.push(beakMat);

    const bodyGroup = new THREE.Group();
    bodyGroup.position.y = 1.05;

    const torso = makeMesh(new THREE.SphereGeometry(0.11, 9, 7), bodyMat, 0.014, '#140F1C');
    torso.scale.set(0.85, 0.78, 1.38);
    bodyGroup.add(torso);

    const head = makeMesh(new THREE.SphereGeometry(0.075, 8, 6), bodyMat, 0.012, '#140F1C');
    head.position.set(0, 0.05, 0.13);
    bodyGroup.add(head);

    const beak = makeMesh(new THREE.ConeGeometry(0.028, 0.095, 5), beakMat, 0.008, '#140F1C');
    beak.rotation.x = Math.PI * 0.55;
    beak.position.set(0, 0.04, 0.205);
    bodyGroup.add(beak);

    for (const s of [-1, 1]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.016, 6, 5), eyeMat);
      eye.position.set(s * 0.036, 0.068, 0.18);
      bodyGroup.add(eye);
    }

    const tailFan = makeMesh(new THREE.BoxGeometry(0.14, 0.018, 0.16), cloakMat, 0.009, '#140F1C');
    tailFan.position.set(0, -0.01, -0.17);
    tailFan.rotation.x = 0.22;
    bodyGroup.add(tailFan);

    // Tapered feathered left & right wing silhouettes (primary feather tips)
    const makeWingGeometry = (sign: 1 | -1): THREE.ExtrudeGeometry => {
      const shape = new THREE.Shape();
      shape.moveTo(0, 0.055);
      shape.quadraticCurveTo(sign * 0.14, 0.088, sign * 0.30, 0.032);
      shape.lineTo(sign * 0.34, 0.008);
      shape.lineTo(sign * 0.27, -0.022);
      shape.lineTo(sign * 0.29, -0.052);
      shape.lineTo(sign * 0.21, -0.068);
      shape.lineTo(sign * 0.17, -0.095);
      shape.quadraticCurveTo(sign * 0.08, -0.075, 0, -0.055);
      shape.closePath();

      const geo = new THREE.ExtrudeGeometry(shape, {
        depth: 0.014,
        bevelEnabled: true,
        bevelThickness: 0.003,
        bevelSize: 0.002,
        bevelSegments: 1,
      });
      geo.rotateX(Math.PI * 0.5);
      geo.translate(0, 0.007, 0);
      return geo;
    };

    const leftWing = new THREE.Group();
    leftWing.position.set(0.05, 0.03, 0.02);
    const lMesh = makeMesh(makeWingGeometry(1), cloakMat, 0.011, '#140F1C');
    leftWing.add(lMesh);
    bodyGroup.add(leftWing);

    const rightWing = new THREE.Group();
    rightWing.position.set(-0.05, 0.03, 0.02);
    const rMesh = makeMesh(makeWingGeometry(-1), cloakMat, 0.011, '#140F1C');
    rightWing.add(rMesh);
    bodyGroup.add(rightWing);

    group.add(bodyGroup);
    group.userData.crowBody = bodyGroup;
    critterNodes.push(leftWing, rightWing);

    // Subtle ground shadow directly underneath hovering crow
    group.add(buildGroundShadowDisc(0.26, 0.3));
  }

  const hpBarY =
    enemy.kind === 'briarback_boss'
      ? 2.25
      : enemy.kind === 'stoat_boss'
        ? 1.25
        : enemy.kind === 'stoat'
          ? 0.78
          : enemy.kind === 'crow'
            ? 1.38
            : 0.56;
  const hpBar = makeHpBar(hpBarY, false);
  group.add(hpBar.sprite);
  group.userData.hpBar = hpBar;
  group.userData.kind = enemy.kind;
  group.userData.phase = (enemy.id.charCodeAt(0) * 1.37 + enemy.id.length * 0.83) % (Math.PI * 2);
  group.userData.slowTinted = false;

  const hitR =
    enemy.kind === 'briarback_boss'
      ? 0.72
      : enemy.kind === 'stoat_boss'
        ? 0.58
        : enemy.kind === 'stoat'
          ? 0.42
          : 0.34;
  const hitH =
    enemy.kind === 'briarback_boss'
      ? 2.1
      : enemy.kind === 'stoat_boss'
        ? 1.25
        : enemy.kind === 'crow'
          ? 1.35
          : 0.65;
  const hitBox = makeHitBox(hitR, hitH, {
    enemyId: enemy.id,
  });
  group.add(hitBox);

  return {
    group,
    flashMats,
    eyeMats,
    critterNodes,
    hitBox,
  };
}

// ---------------------------------------------------------------------------
// Per-frame procedural animation updates
// ---------------------------------------------------------------------------

const NORMAL_ENEMY_COLOR = toSrgbColor(PALETTE.enemyCharcoal);
const CHILLED_ENEMY_COLOR = toSrgbColor('#4A689C');

export function updateSquadVisual(
  vis: CritterVisual,
  squad: SquadState,
  terrain: TerrainKind,
  time: number,
  isSelected: boolean,
  dt = 1 / 60,
  nightFactor = 0.5
): void {
  const { group, flashMats, selectionRing, shieldDome, lanternHalo, critterNodes } = vis;

  // Detect movement smoothly from position delta (frame-rate independent dt-normalized smoothing)
  const lastX = (group.userData.lastPosX as number) ?? squad.pos.x;
  const lastY = (group.userData.lastPosY as number) ?? squad.pos.y;
  const movedDist = Math.hypot(squad.pos.x - lastX, squad.pos.y - lastY);
  group.userData.lastPosX = squad.pos.x;
  group.userData.lastPosY = squad.pos.y;

  const targetMoving = movedDist > 0.0025 || squad.path.length > 0 ? 1 : 0;
  const smoothAlpha = 1 - Math.exp(-10.5 * Math.min(0.1, Math.max(0.001, dt)));
  const prevSmooth = (group.userData.isMovingSmooth as number) ?? 0;
  const moveSmooth = prevSmooth + (targetMoving - prevSmooth) * smoothAlpha;
  group.userData.isMovingSmooth = moveSmooth;

  // Hare personal lantern additive glow halo
  if (lanternHalo) {
    lanternHalo.visible = !squad.isKnockedOut;
    if (lanternHalo.visible) {
      const flicker = 0.92 + Math.sin(time * 7.8 + squad.pos.x * 2.1) * 0.08;
      const strength = (0.28 + nightFactor * 0.72) * flicker;
      (lanternHalo.material as THREE.SpriteMaterial).opacity = 0.22 * strength;
      const sc = (0.62 + nightFactor * 0.24) * (0.95 + flicker * 0.05);
      lanternHalo.scale.set(sc, sc, 1);
    }
  }

  // Face direction
  group.rotation.y = squad.facingAngle;

  // Selection ring pulse
  if (selectionRing) {
    selectionRing.visible = isSelected && !squad.isKnockedOut;
    if (selectionRing.visible) {
      const pulse = 1.0 + Math.sin(time * 5.2) * 0.065;
      selectionRing.scale.set(pulse, 1, pulse);
      const rMat = selectionRing.material as THREE.MeshBasicMaterial;
      rMat.opacity = 0.72 + Math.sin(time * 5.2) * 0.22;
    }
  }

  // Badger Oak Shieldwall dome (smooth pop-in)
  if (shieldDome) {
    const active = squad.shieldwallActive && !squad.isKnockedOut;
    const prevScale = (shieldDome.userData.popScale as number) ?? 0;
    const targetScale = active ? 1 : 0;
    const popAlpha = 1 - Math.exp(-14 * Math.min(0.1, Math.max(0.001, dt)));
    const nextScale = prevScale + (targetScale - prevScale) * popAlpha;
    shieldDome.userData.popScale = nextScale;
    shieldDome.visible = nextScale > 0.03;
    if (shieldDome.visible) {
      shieldDome.rotation.y = time * 0.85;
      const pulse = nextScale * (0.96 + Math.sin(time * 6.0) * 0.04);
      shieldDome.scale.setScalar(pulse);
    }
  }

  // Otter creek swimming pose
  const isSwimming = squad.species === 'otter' && terrain === 'creek' && !squad.isKnockedOut;
  const swimRipple = group.userData.swimRipple as THREE.Mesh | undefined;
  if (swimRipple) {
    swimRipple.visible = isSwimming;
    if (isSwimming) {
      const s = 0.92 + Math.sin(time * 4.5) * 0.12;
      swimRipple.scale.setScalar(s);
    }
  }

  // Hit flash intensity
  const flash = Math.min(1, Math.max(0, squad.hitFlashTimer * 6.5));
  for (const m of flashMats) {
    m.uniforms.uFlash.value = flash;
  }

  // Attack lunge + squash-and-stretch
  const atk = squad.attackAnimTimer > 0 ? Math.sin(Math.min(1, squad.attackAnimTimer * 5.5) * Math.PI) : 0;

  // Animate each critter in the squad cluster
  for (let i = 0; i < critterNodes.length; i++) {
    const node = critterNodes[i];
    const baseX = (node.userData.baseX as number) ?? 0;
    const baseZ = (node.userData.baseZ as number) ?? 0;
    const phase = (node.userData.phase as number) ?? 0;

    if (squad.isKnockedOut) {
      node.position.set(baseX, -0.02, baseZ);
      node.rotation.set(0, 0, i % 2 === 0 ? 1.15 : -1.15);
      node.scale.set(0.88, 0.72, 0.88);
    } else if (isSwimming) {
      const bob = Math.sin(time * 6.2 + phase) * 0.025;
      node.position.set(baseX, -0.055 + bob, baseZ + atk * 0.12);
      node.rotation.set(1.18 + Math.sin(time * 5.5 + phase) * 0.08, 0, Math.sin(time * 4.8 + phase) * 0.12);
      node.scale.set(1, 1, 1);
    } else {
      const hopRate = squad.species === 'hare' ? 12.0 : 9.0;
      const hop = Math.abs(Math.sin(time * hopRate + phase)) * 0.095 * moveSmooth;
      const idleBreath = Math.sin(time * 2.8 + phase) * 0.012 * (1 - moveSmooth);
      const waddle = Math.sin(time * hopRate + phase) * 0.12 * moveSmooth;

      node.position.set(baseX, hop + idleBreath, baseZ + atk * 0.14);
      node.rotation.set(atk * 0.28, 0, waddle);
      const stretch = 1 + atk * 0.12;
      const squash = 1 - atk * 0.08;
      node.scale.set(squash, stretch, squash);
    }
  }

  // Diegetic mini HP bar (visible when damaged or selected during combat)
  const hpBar = group.userData.hpBar as HpBarRefs | undefined;
  if (hpBar) {
    const showHp = !squad.isKnockedOut && squad.hp < squad.maxHp - 0.5;
    updateHpBar(hpBar, squad.hp, squad.maxHp, showHp);
  }
}

export function updateEnemyVisual(vis: CritterVisual, enemy: EnemyState, time: number): void {
  const { group, flashMats, eyeMats, critterNodes } = vis;
  const phase = (group.userData.phase as number) ?? 0;

  group.rotation.y = enemy.facingAngle;

  // Hit flash + chill slow tint
  const flash = Math.min(1, Math.max(0, enemy.hitFlashTimer * 6.5));
  const isSlowed = enemy.slowTimer > 0;
  const isStunned = Boolean(enemy.stunTimer && enemy.stunTimer > 0);
  for (let i = 0; i < flashMats.length; i++) {
    const m = flashMats[i];
    m.uniforms.uFlash.value = flash;
    if (i === 0 && group.userData.slowTinted !== isSlowed) {
      m.uniforms.uBaseColor.value.copy(isSlowed ? CHILLED_ENEMY_COLOR : NORMAL_ENEMY_COLOR);
    }
  }
  group.userData.slowTinted = isSlowed;

  // Dim & pulse enemy eyes while stunned
  if (eyeMats) {
    const eyeGlow = isStunned ? 0.55 + Math.sin(time * 12.0 + phase) * 0.35 : 1.55;
    for (const em of eyeMats) {
      em.uniforms.uEmissiveStrength.value = eyeGlow;
    }
  }

  const atk = enemy.attackAnimTimer > 0 ? Math.sin(Math.min(1, enemy.attackAnimTimer * 5.0) * Math.PI) : 0;
  const dizzyZ = isStunned ? Math.sin(time * 11.0 + phase) * 0.24 : 0;
  const dizzyX = isStunned ? Math.cos(time * 9.0 + phase) * 0.14 : 0;

  if (enemy.kind === 'crow') {
    const crowBody = group.userData.crowBody as THREE.Group | undefined;
    if (crowBody) {
      crowBody.position.y = 1.05 + Math.sin(time * 4.8 + phase) * 0.09 - atk * 0.18;
      crowBody.rotation.set(0.12 + atk * 0.35 + dizzyX, 0, dizzyZ);
    }
    if (critterNodes.length >= 2) {
      const flap = isStunned ? Math.sin(time * 4.5 + phase) * 0.2 : Math.sin(time * 13.5 + phase) * 0.62;
      critterNodes[0].rotation.z = flap;
      critterNodes[1].rotation.z = -flap;
    }
  } else if (enemy.kind === 'stoat' || enemy.kind === 'stoat_boss') {
    const unit = critterNodes[0];
    if (unit) {
      const rate = isStunned ? 0 : isSlowed ? 3.5 : enemy.kind === 'stoat_boss' ? 4.6 : 5.5;
      const stomp = isStunned ? 0 : Math.abs(Math.sin(time * rate + phase)) * 0.065;
      const lumber = isStunned ? 0 : Math.sin(time * rate + phase) * 0.1;
      unit.position.set(0, stomp, atk * 0.18);
      unit.rotation.set(atk * 0.25 + dizzyX, 0, lumber + dizzyZ);
    }
  } else if (enemy.kind === 'briarback_boss') {
    const unit = critterNodes[0];
    if (unit) {
      const rate = isStunned ? 0 : isSlowed ? 2.4 : 3.4;
      const stride = isStunned ? 0 : Math.abs(Math.sin(time * rate + phase)) * 0.055;
      const sway = isStunned ? 0 : Math.sin(time * rate + phase) * 0.06;
      unit.position.set(0, stride, atk * 0.22);
      unit.rotation.set(atk * 0.18 + dizzyX * 0.6, 0, sway + dizzyZ * 0.6);
    }
  } else {
    // Weasel brisk hop & waddle
    const unit = critterNodes[0];
    if (unit) {
      const rate = isStunned ? 0 : isSlowed ? 6.0 : 10.5;
      const hop = isStunned ? 0 : Math.abs(Math.sin(time * rate + phase)) * 0.09;
      const waddle = isStunned ? 0 : Math.sin(time * rate + phase) * 0.14;
      unit.position.set(0, hop, atk * 0.16);
      unit.rotation.set(atk * 0.28 + dizzyX, 0, waddle + dizzyZ);
    }
  }

  // Enemy HP bar when damaged
  const hpBar = group.userData.hpBar as HpBarRefs | undefined;
  if (hpBar) {
    updateHpBar(hpBar, enemy.hp, enemy.maxHp, enemy.hp < enemy.maxHp - 0.5);
  }
}
