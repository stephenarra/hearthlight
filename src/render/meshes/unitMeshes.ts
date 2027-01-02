import { ANIMAL_SCALE, AnimalMotion, BOSS_SCALE } from '../animalMotion';
import { LABEL_LAYER } from '../watercolorPass';
import * as THREE from 'three';
import { FIRE_POS, PALETTE } from '../../game/constants';
import type { EnemyKind, EnemyState, SquadSpecies, SquadState, TerrainKind } from '../../game/types';
import { attachGlbAsset } from './glbLoader';
import {
  addInkOutline,
  createPainterlyMaterial,
  toSrgbColor,
  type PainterlyUniforms,
} from '../shaders/painterlyShader';
import { createFlatMaterial } from '../shaders/basicShader';
import { getGlowHaloTexture, getSoftShadowTexture } from '../textures';
import { bridgeDeckHeight } from '../villageLayout';
import { createFootprintPaint } from '../watercolorIndicator';

type GroundPoint = { x: number; z: number };
/** Where a parked squad's members stand when they gather beside a building. */
interface Gathering {
  center: GroundPoint;
  members: Array<GroundPoint & { facing: number; gesture: number }>;
}

export interface CritterVisual {
  group: THREE.Group;
  flashMats: THREE.ShaderMaterial[];
  eyeMats?: THREE.ShaderMaterial[];
  shieldDome?: THREE.Group;
  lanternLightBulb?: THREE.Mesh;
  lanternHalo?: THREE.Sprite;
  critterNodes: THREE.Group[];
  hitBox: THREE.Mesh;
}

export interface SquadVisual extends CritterVisual {
  standingOffset: THREE.Vector2;
  selectionPaint: THREE.Mesh;
  tileMarker: THREE.Mesh;
  rallyMark: THREE.Sprite;
}

const SQUAD_CLOTH = {
  badger: '#5D788D',
  hare: '#6B824E',
  otter: '#4B8593',
  squirrel: '#4F6F42',
} satisfies Record<SquadSpecies, string>;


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

/** Gentle deterministic organic wobble so critters feel hand-sculpted, never CAD-rigid. */
function wobbleGeo<T extends THREE.BufferGeometry>(
  geo: T,
  amp = 0.008,
  freq = 14.0,
  seed = 1.0
): T {
  const pos = geo.attributes.position as THREE.BufferAttribute | undefined;
  if (!pos) return geo;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const n1 = Math.sin(x * freq + y * freq * 0.77 + seed * 1.9);
    const n2 = Math.cos(y * freq * 1.13 + z * freq * 0.89 - seed * 2.3);
    const n3 = Math.sin(z * freq * 0.94 - x * freq * 1.08 + seed * 3.1);
    pos.setXYZ(i, x + n1 * amp, y + n2 * amp * 0.7, z + n3 * amp);
  }
  geo.computeVertexNormals();
  return geo;
}

function makeMesh(
  geo: THREE.BufferGeometry,
  mat: THREE.ShaderMaterial,
  outlineThickness = 0.006,
  outlineColor: string = '#524034'
): THREE.Mesh {
  const m = new THREE.Mesh(geo, mat);
  if (outlineThickness > 0) {
    addInkOutline(m, outlineThickness * 0.38, outlineColor);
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
  texture.colorSpace = THREE.SRGBColorSpace;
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
  sprite.scale.set(isSquad ? 0.74 : 0.64, isSquad ? 0.145 : 0.125, 1);
  sprite.renderOrder = 25;
  sprite.layers.set(LABEL_LAYER);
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

  // A strip of paper with one brush stroke on it: ink for a raider, moss for a neighbour.
  const stroke = (from: number, to: number, half: number, color: string) => {
    const edge = (x: number, side: number) => h / 2 + side * (half + Math.sin(x * 0.31 + side) * 0.7 + Math.sin(x * 0.13) * 0.6);
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(from, h / 2);
    for (let x = from + 2; x <= to - 1; x += 3) ctx.lineTo(x, edge(x, -1));
    ctx.lineTo(to, h / 2 - half * 0.3);
    for (let x = to - 1; x >= from + 2; x -= 3) ctx.lineTo(x, edge(x, 1));
    ctx.closePath();
    ctx.fill();
  };
  stroke(1, w - 1, 6.6, '#F2E8D2');
  if (ratio > 0) stroke(5, 5 + Math.max(5, (w - 10) * ratio), 3.4, refs.lastIsSquad ? (ratio > 0.3 ? '#6F7848' : '#A85A34') : '#33343F');

  refs.texture.needsUpdate = true;
}

function buildRallyMark(): THREE.Sprite {
  const canvas = document.createElement('canvas');
  canvas.width = 48;
  canvas.height = 48;
  const ctx = canvas.getContext('2d')!;
  ctx.beginPath();
  ctx.moveTo(8, 8);
  ctx.quadraticCurveTo(24, 5, 40, 9);
  ctx.lineTo(37, 24);
  ctx.quadraticCurveTo(33, 32, 24, 41);
  ctx.quadraticCurveTo(14, 33, 11, 24);
  ctx.closePath();
  ctx.lineJoin = 'round';
  ctx.strokeStyle = '#FBF0D8';
  ctx.lineWidth = 6;
  ctx.stroke();
  const wash = ctx.createLinearGradient(10, 8, 37, 36);
  wash.addColorStop(0, '#498D9C');
  wash.addColorStop(1, '#205662');
  ctx.fillStyle = wash;
  ctx.fill();
  ctx.strokeStyle = '#2C5A65';
  ctx.lineWidth = 1.6;
  ctx.stroke();

  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  const material = new THREE.SpriteMaterial({
    map,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    opacity: 0,
  });
  const mark = new THREE.Sprite(material);
  mark.position.y = 0.66;
  mark.scale.set(0.22, 0.22, 1);
  mark.renderOrder = 24;
  mark.layers.set(LABEL_LAYER);
  mark.visible = false;
  mark.raycast = () => {};
  return mark;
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

let sharedShadowDiscGeo: THREE.PlaneGeometry | null = null;
const shadowDiscMatCache = new Map<number, THREE.ShaderMaterial>();
/** The pool of shade an animal stands in. It must reach past the body, or the body hides it. */
function buildGroundShadowDisc(radius: number, opacity = 0.3): THREE.Mesh {
  if (!sharedShadowDiscGeo) {
    sharedShadowDiscGeo = new THREE.PlaneGeometry(1, 1);
    sharedShadowDiscGeo.rotateX(-Math.PI * 0.5);
  }
  const op = Math.min(0.85, opacity * 2.4);
  const opKey = Math.round(op * 100);
  let mat = shadowDiscMatCache.get(opKey);
  if (!mat) {
    mat = createFlatMaterial({
      map: getSoftShadowTexture(),
      color: new THREE.Color('#2B3324'),
      transparent: true,
      opacity: op,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -6,
      polygonOffsetUnits: -60,
    });
    mat.userData.sharedTexture = true;
    mat.userData.sharedMaterial = true;
    shadowDiscMatCache.set(opKey, mat);
  }
  const disc = new THREE.Mesh(sharedShadowDiscGeo, mat);
  disc.scale.setScalar(radius * 3.5);
  disc.userData.sharedGeometry = true;
  disc.userData.sharedMaterial = true;
  disc.userData.sharedTexture = true;
  disc.position.y = 0.035;
  disc.renderOrder = 3;
  disc.userData.sharedTexture = true;
  disc.raycast = () => {};
  return disc;
}

interface UnitAnimJitter {
  idlePhase: number;
  walkPhase: number;
  idleSpeed: number;
  walkSpeed: number;
  attackSpeed: number;
  attackDelay: number;
  moveThreshold: number;
  procPhase: number;
}

function hashUnitSeed(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function makeRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

function createSquadAnimJitter(squadId: string, count = 3): UnitAnimJitter[] {
  const rng = makeRng(hashUnitSeed(squadId));
  const shuffled = (arr: number[]): number[] => {
    const copy = arr.slice();
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  };

  const idleBase = rng();
  const walkBase = rng();
  const slots = Array.from({ length: count }, (_, i) => i);
  const idleSlots = shuffled(slots);
  const walkSlots = shuffled(slots);
  const attackSlots = shuffled(slots);
  const moveSlots = shuffled(slots);

  return slots.map((i) => {
    const idlePhase = (idleBase + (idleSlots[i] + 0.15 + rng() * 0.7) / count) % 1;
    const walkPhase = (walkBase + (walkSlots[i] + 0.15 + rng() * 0.7) / count) % 1;
    const attackSlot = attackSlots[i];
    const attackDelay = attackSlot === 0 ? 0 : attackSlot * 0.07 + rng() * 0.05;
    const moveThreshold = 0.15 + (moveSlots[i] + rng() * 0.65) * (0.3 / count);
    return {
      idlePhase,
      walkPhase,
      idleSpeed: 0.82 + rng() * 0.36,
      walkSpeed: 0.88 + rng() * 0.26,
      attackSpeed: 0.88 + rng() * 0.26,
      attackDelay,
      moveThreshold,
      procPhase: idlePhase * Math.PI * 2,
    };
  });
}

interface UnitRigState {
  mixer: THREE.AnimationMixer;
  actions: Partial<Record<'idle' | 'walk' | 'attack', THREE.AnimationAction>>;
  active: 'idle' | 'walk' | 'attack';
  attackTimer: number;
  attackDelayTimer: number;
  jitter?: UnitAnimJitter;
}

function playRigLoop(rig: UnitRigState, want: 'idle' | 'walk', fade: number): void {
  const next = rig.actions[want];
  if (!next) return;
  const duration = Math.max(0.001, next.getClip().duration);
  const resumeTime = next.time % duration;
  const speed = rig.jitter ? (want === 'idle' ? rig.jitter.idleSpeed : rig.jitter.walkSpeed) : 1;
  rig.actions[rig.active]?.fadeOut(fade);
  next.reset();
  next.time = resumeTime;
  next.setEffectiveTimeScale(speed);
  next.fadeIn(fade).play();
  rig.active = want;
}

function createMixerRig(
  root: THREE.Group,
  animations: THREE.AnimationClip[],
  phase: number,
  jitter?: UnitAnimJitter
): UnitRigState | null {
  if (animations.length === 0) return null;
  const mixer = new THREE.AnimationMixer(root);
  const actions: UnitRigState['actions'] = {};
  for (const clip of animations) {
    const key = clip.name.toLowerCase();
    if (key === 'idle' || key === 'walk' || key === 'attack') {
      const act = mixer.clipAction(clip);
      if (key === 'attack') {
        act.setLoop(THREE.LoopOnce, 1);
        act.clampWhenFinished = false;
      } else {
        act.setLoop(THREE.LoopRepeat, Infinity);
      }
      actions[key] = act;
    }
  }

  if (actions.idle) {
    const dur = Math.max(0.1, actions.idle.getClip().duration);
    actions.idle.play();
    actions.idle.time = jitter ? jitter.idlePhase * dur : (phase * 0.35) % dur;
    actions.idle.setEffectiveTimeScale(jitter?.idleSpeed ?? 1);
  }
  if (actions.walk) {
    const dur = Math.max(0.1, actions.walk.getClip().duration);
    actions.walk.time = jitter ? jitter.walkPhase * dur : (phase * 0.16) % dur;
    actions.walk.setEffectiveTimeScale(jitter?.walkSpeed ?? 1);
  }

  return {
    mixer,
    actions,
    active: 'idle',
    attackTimer: 0,
    attackDelayTimer: -1,
    jitter,
  };
}

function attachSquadUnitGlb(
  species: SquadSpecies,
  node: THREE.Group,
  fallback: THREE.Group,
  shared: PainterlyUniforms,
  flashMats: THREE.ShaderMaterial[],
  scale: number,
  jitter: UnitAnimJitter
): void {
  attachGlbAsset(species, node, shared, {
    fallbackGroup: fallback,
    scale,
    skipOutline: true,
    onAttached: ({ root, animations, materials, sockets, animNodes }) => {
      // GLBs now carry exact portrait-matched palette materials from assets/palette.json
      // (CloakBlue, TunicSage, SashTeal, CloakForest) — no blanket blue override.
      for (const m of materials) {
        flashMats.push(m);
      }

      // Attach warm lantern glow halo on Hare's raised lantern (matches portrait & Lantern Dash!)
      if (species === 'hare' && sockets.halo_lantern) {
        const haloMat = new THREE.SpriteMaterial({
          map: getGlowHaloTexture(),
          color: new THREE.Color('#FFC81E'),
          transparent: true,
          opacity: 0.28,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        });
        haloMat.userData.sharedTexture = true;
        const hareHalo = new THREE.Sprite(haloMat);
        hareHalo.scale.set(0.54 / scale, 0.54 / scale, 1);
        hareHalo.raycast = () => {};
        hareHalo.userData.sharedTexture = true;
        const armRNode = animNodes.ANIM_arm_R;
        if (armRNode) {
          root.updateMatrixWorld(true);
          const localWorld = sockets.halo_lantern.clone().divideScalar(scale);
          root.localToWorld(localWorld);
          armRNode.worldToLocal(localWorld);
          hareHalo.position.copy(localWorld);
          armRNode.add(hareHalo);
        } else {
          hareHalo.position.copy(sockets.halo_lantern);
          node.add(hareHalo);
        }
      }

      const rig = createMixerRig(root, animations, jitter.procPhase, jitter);
      if (rig) {
        node.userData.glbRig = rig;
        node.userData.motion = new AnimalMotion(species, animNodes, jitter.idlePhase);
      }
    },
  });
}

function attachEnemyUnitGlb(
  kind: ModelKind,
  holder: THREE.Group,
  onFallback: () => void,
  shared: PainterlyUniforms,
  flashMats: THREE.ShaderMaterial[],
  eyeMats: THREE.ShaderMaterial[],
  phase: number
): void {
  // WATERCOLOR_FRAG already draws crisp ink silhouettes from depth, so skip 63+ duplicate outline meshes on raiders.
  attachGlbAsset(kind, holder, shared, {
    skipOutline: true,
    onFailed: () => {
      onFallback();
    },
    onAttached: ({ root, animations, materials, sockets, animNodes }) => {
      const chillTargets: THREE.ShaderMaterial[] = [];
      for (const m of materials) {
        const key = String(m.userData.paletteKey ?? '');
        if (
          key === 'RaiderEye' ||
          key === 'EnemyEyeRed' ||
          key === 'EnemyEyeGold' ||
          key === 'EnemyEyeAmber' ||
          key === 'EnemyEyeCopper' ||
          key === 'EnemyEyeTeal'
        ) {
          eyeMats.push(m);
        } else {
          flashMats.push(m);
          if (
            key === 'RaiderPainted' ||
            key === 'EnemyCharcoal' ||
            key === 'WeaselFur' ||
            key === 'StoatFur' ||
            key === 'CrowDark' ||
            key === 'BriarFur'
          ) {
            chillTargets.push(m);
          }
        }
      }
      holder.userData.chillTargets = chillTargets;
      holder.userData.mound = animNodes.ANIM_mound;

      // Attach stolen lantern halo on stoat_boss
      if (kind === 'stoat_boss' && sockets.halo_lantern) {
        const haloMat = new THREE.SpriteMaterial({
          map: getGlowHaloTexture(),
          color: new THREE.Color('#FFC81E'),
          transparent: true,
          opacity: 0.28,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        });
        haloMat.userData.sharedTexture = true;
        const cageHalo = new THREE.Sprite(haloMat);
        cageHalo.scale.set(0.68, 0.68, 1);
        cageHalo.raycast = () => {};
        cageHalo.userData.sharedTexture = true;

        const lanternNode = animNodes.ANIM_lantern;
        if (lanternNode) {
          root.updateMatrixWorld(true);
          const localWorld = sockets.halo_lantern.clone();
          root.localToWorld(localWorld);
          lanternNode.worldToLocal(localWorld);
          cageHalo.position.copy(localWorld);
          lanternNode.add(cageHalo);
        } else {
          cageHalo.position.copy(sockets.halo_lantern);
          holder.add(cageHalo);
        }
      }

      const rig = createMixerRig(root, animations, phase);
      if (rig) {
        const motion = new AnimalMotion(kind, animNodes, phase / (Math.PI * 2));
        holder.userData.motion = motion;
        // Wings beat whether or not they get anywhere; everyone else is walked by AnimalMotion
        if (motion.flies && rig.actions.walk) {
          rig.actions.idle?.stop();
          rig.actions.walk.play();
          rig.active = 'walk';
        }
        holder.userData.glbRig = rig;
      }
    },
  });
}

// ---------------------------------------------------------------------------
// Individual woodland critter builders (storybook proportions + bold ink)
// ---------------------------------------------------------------------------

function buildBadgerCritter(
  shared: PainterlyUniforms,
  flashMats: THREE.ShaderMaterial[],
  scale = 1.0
): THREE.Group {
  const g = new THREE.Group();

  const furDark = createPainterlyMaterial(shared, { color: '#3F3834', inkBias: 0.04 });
  const furWhite = createPainterlyMaterial(shared, { color: '#F2E9D8', inkBias: 0.02 });
  const cloakMat = createPainterlyMaterial(shared, { color: SQUAD_CLOTH.badger, inkBias: 0.03 });
  const woodMat = createPainterlyMaterial(shared, { color: '#A67248' });
  const goldMat = createPainterlyMaterial(shared, { color: '#E8B654' });
  const steelMat = createPainterlyMaterial(shared, { color: '#CDD3D6' });
  const eyeMat = createPainterlyMaterial(shared, { color: '#241812', alwaysLit: true });
  const glintMat = createPainterlyMaterial(shared, { color: '#FFF6E6', alwaysLit: true });
  flashMats.push(furDark, furWhite, cloakMat, woodMat, goldMat, steelMat);

  // Cozy stout body + gently draped wobbled slate-blue cloak
  const body = makeMesh(wobbleGeo(new THREE.SphereGeometry(0.118, 12, 9), 0.005, 16, 1.1), furDark, 0.02);
  body.scale.set(1.02, 1.05, 0.94);
  body.position.y = 0.122;
  g.add(body);

  const cloakPts = [
    new THREE.Vector2(0.0, 0.235),
    new THREE.Vector2(0.072, 0.228),
    new THREE.Vector2(0.112, 0.155),
    new THREE.Vector2(0.146, 0.058),
    new THREE.Vector2(0.0, 0.068),
  ];
  const cloak = makeMesh(wobbleGeo(new THREE.LatheGeometry(cloakPts, 12), 0.007, 14, 2.3), cloakMat, 0.019);
  cloak.position.set(0, 0.0, -0.022);
  cloak.rotation.x = 0.14;
  g.add(cloak);

  // Slightly larger expressive storybook head with iconic badger stripes
  const head = makeMesh(wobbleGeo(new THREE.SphereGeometry(0.106, 12, 9), 0.004, 15, 3.1), furWhite, 0.02);
  head.scale.set(1.03, 0.96, 1.02);
  head.position.set(0, 0.268, 0.032);
  g.add(head);

  for (const s of [-1, 1]) {
    const stripe = new THREE.Mesh(new THREE.SphereGeometry(0.036, 7, 5), furDark);
    stripe.scale.set(0.84, 1.08, 1.65);
    stripe.position.set(s * 0.052, 0.292, 0.076);
    g.add(stripe);

    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.017, 6, 5), eyeMat);
    eye.position.set(s * 0.046, 0.28, 0.124);
    g.add(eye);
    const glint = new THREE.Mesh(new THREE.SphereGeometry(0.006, 5, 4), glintMat);
    glint.position.set(s * 0.049, 0.287, 0.136);
    g.add(glint);

    const ear = makeMesh(wobbleGeo(new THREE.SphereGeometry(0.034, 8, 6), 0.003, 20, 4 + s), furDark, 0.017);
    ear.position.set(s * 0.078, 0.354, 0.01);
    g.add(ear);
  }

  // Softly rounded snout + button nose
  const snout = makeMesh(wobbleGeo(new THREE.ConeGeometry(0.048, 0.078, 8), 0.003, 18, 5.2), furWhite, 0.017);
  snout.rotation.x = Math.PI * 0.52;
  snout.position.set(0, 0.252, 0.132);
  g.add(snout);

  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.019, 6, 5), eyeMat);
  nose.position.set(0, 0.253, 0.17);
  g.add(nose);

  // Stubby paws
  for (const s of [-1, 1]) {
    const paw = makeMesh(new THREE.SphereGeometry(0.036, 7, 5), furDark, 0.015);
    paw.scale.set(1.0, 0.78, 1.25);
    paw.position.set(s * 0.058, 0.034, 0.03);
    g.add(paw);
  }

  // Warm rounded oak buckler shield with golden brass rim
  const shieldGroup = new THREE.Group();
  shieldGroup.position.set(-0.136, 0.168, 0.078);
  shieldGroup.rotation.y = 0.28;
  const shieldPts = [
    new THREE.Vector2(0.0, -0.014),
    new THREE.Vector2(0.098, -0.012),
    new THREE.Vector2(0.106, 0.0),
    new THREE.Vector2(0.096, 0.016),
    new THREE.Vector2(0.0, 0.026),
  ];
  const shield = makeMesh(
    wobbleGeo(new THREE.LatheGeometry(shieldPts, 14), 0.003, 20, 6.1),
    woodMat,
    0.018
  );
  shield.rotation.x = Math.PI * 0.5;
  shieldGroup.add(shield);
  const rim = makeMesh(new THREE.TorusGeometry(0.098, 0.014, 7, 16), goldMat, 0.01);
  rim.position.z = 0.008;
  shieldGroup.add(rim);
  const boss = new THREE.Mesh(new THREE.SphereGeometry(0.028, 7, 5), goldMat);
  boss.scale.set(1, 1, 0.62);
  boss.position.z = 0.022;
  shieldGroup.add(boss);
  g.add(shieldGroup);

  // Leaf-bladed little woodland sword
  const swordGroup = new THREE.Group();
  swordGroup.position.set(0.125, 0.16, 0.068);
  swordGroup.rotation.set(0.55, 0, -0.22);
  const blade = makeMesh(
    wobbleGeo(new THREE.ConeGeometry(0.022, 0.175, 4), 0.002, 22, 7.2),
    steelMat,
    0.014
  );
  blade.scale.set(1.0, 1.0, 0.35);
  blade.position.y = 0.095;
  swordGroup.add(blade);
  const guard = new THREE.Mesh(new THREE.BoxGeometry(0.074, 0.018, 0.022), goldMat);
  guard.position.y = 0.015;
  swordGroup.add(guard);
  g.add(swordGroup);

  g.scale.setScalar(scale);
  return g;
}

function buildHareCritter(
  shared: PainterlyUniforms,
  flashMats: THREE.ShaderMaterial[],
  scale = 1.0,
  carryLantern = false
): { group: THREE.Group; bulb?: THREE.Mesh; halo?: THREE.Sprite } {
  const g = new THREE.Group();

  const furMat = createPainterlyMaterial(shared, { color: '#E0C9AA', inkBias: 0.03 });
  const earInner = createPainterlyMaterial(shared, { color: '#DCA49C', inkBias: 0.02 });
  const tunicMat = createPainterlyMaterial(shared, { color: SQUAD_CLOTH.hare, inkBias: 0.03 });
  const woodMat = createPainterlyMaterial(shared, { color: '#8C5F3B' });
  const brassMat = createPainterlyMaterial(shared, { color: '#D4A44C' });
  const eyeMat = createPainterlyMaterial(shared, { color: '#241811', alwaysLit: true });
  const glintMat = createPainterlyMaterial(shared, { color: '#FFF6E6', alwaysLit: true });
  flashMats.push(furMat, earInner, tunicMat, woodMat, brassMat);

  // Softly flared bell-shaped moss-green storybook tunic
  const tunicPts = [
    new THREE.Vector2(0.0, 0.24),
    new THREE.Vector2(0.056, 0.228),
    new THREE.Vector2(0.082, 0.145),
    new THREE.Vector2(0.112, 0.042),
    new THREE.Vector2(0.0, 0.052),
  ];
  const tunic = makeMesh(wobbleGeo(new THREE.LatheGeometry(tunicPts, 12), 0.006, 15, 2.1), tunicMat, 0.018);
  g.add(tunic);

  // Soft collar scarf fold
  const collar = makeMesh(wobbleGeo(new THREE.TorusGeometry(0.062, 0.016, 6, 12), 0.003, 18, 2.9), furMat, 0.012);
  collar.rotation.x = Math.PI * 0.5;
  collar.position.y = 0.225;
  g.add(collar);

  // Fluffy cotton puff tail
  const tail = makeMesh(wobbleGeo(new THREE.SphereGeometry(0.044, 8, 6), 0.005, 19, 3.4), furMat, 0.017);
  tail.position.set(0, 0.088, -0.092);
  g.add(tail);

  // Slightly larger expressive hare head
  const head = makeMesh(wobbleGeo(new THREE.SphereGeometry(0.086, 11, 8), 0.004, 16, 4.1), furMat, 0.019);
  head.scale.set(0.98, 1.02, 1.04);
  head.position.set(0, 0.286, 0.02);
  g.add(head);

  // Long expressive perky hare ears
  for (const s of [-1, 1]) {
    const ear = makeMesh(wobbleGeo(new THREE.CapsuleGeometry(0.025, 0.145, 5, 8), 0.004, 16, 5 + s), furMat, 0.017);
    ear.position.set(s * 0.04, 0.435, -0.006);
    ear.rotation.z = -s * (s === 1 ? 0.14 : 0.24);
    ear.rotation.x = -0.08;
    g.add(ear);

    const inner = new THREE.Mesh(new THREE.CapsuleGeometry(0.012, 0.096, 3, 5), earInner);
    inner.position.set(s * 0.04, 0.43, 0.012);
    inner.rotation.z = -s * (s === 1 ? 0.14 : 0.24);
    inner.rotation.x = -0.08;
    g.add(inner);

    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.014, 6, 5), eyeMat);
    eye.position.set(s * 0.036, 0.295, 0.092);
    g.add(eye);
    const glint = new THREE.Mesh(new THREE.SphereGeometry(0.005, 5, 4), glintMat);
    glint.position.set(s * 0.039, 0.301, 0.102);
    g.add(glint);
  }

  // Little rose nose
  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.015, 6, 5), earInner);
  nose.position.set(0, 0.278, 0.108);
  g.add(nose);

  // Long storybook hare feet
  for (const s of [-1, 1]) {
    const foot = makeMesh(new THREE.SphereGeometry(0.032, 7, 5), furMat, 0.015);
    foot.scale.set(0.84, 0.58, 1.5);
    foot.position.set(s * 0.042, 0.024, 0.034);
    g.add(foot);
  }

  let bulb: THREE.Mesh | undefined;
  let halo: THREE.Sprite | undefined;
  if (carryLantern) {
    // Gently bowed crook staff with brass-framed amber lantern
    const stickCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.10, 0.05, 0.05),
      new THREE.Vector3(0.12, 0.26, 0.075),
      new THREE.Vector3(0.135, 0.44, 0.088),
      new THREE.Vector3(0.195, 0.47, 0.094),
    ]);
    const stick = makeMesh(new THREE.TubeGeometry(stickCurve, 10, 0.014, 6, false), woodMat, 0.012);
    g.add(stick);

    const bulbMat = createPainterlyMaterial(shared, {
      color: PALETTE.creamLight,
      emissive: PALETTE.amberGlow,
      emissiveStrength: 1.05,
      alwaysLit: true,
    });
    bulb = makeMesh(new THREE.OctahedronGeometry(0.058, 1), bulbMat, 0.014);
    bulb.position.set(0.195, 0.398, 0.094);
    g.add(bulb);

    const haloMat = new THREE.SpriteMaterial({
      map: getGlowHaloTexture(),
      color: new THREE.Color('#FFC81E'),
      transparent: true,
      opacity: 0.22,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    haloMat.userData.sharedTexture = true;
    halo = new THREE.Sprite(haloMat);
    halo.position.set(0.195, 0.398, 0.094);
    halo.scale.set(0.76, 0.76, 1);
    halo.renderOrder = 14;
    halo.userData.sharedTexture = true;
    halo.raycast = () => {};
    g.add(halo);

    const cap = makeMesh(new THREE.ConeGeometry(0.068, 0.042, 7), brassMat, 0.012);
    cap.position.set(0.195, 0.444, 0.094);
    g.add(cap);
  }

  g.scale.setScalar(scale);
  return { group: g, bulb, halo };
}

function buildOtterCritter(
  shared: PainterlyUniforms,
  flashMats: THREE.ShaderMaterial[],
  scale = 1.0
): THREE.Group {
  const g = new THREE.Group();

  const furMat = createPainterlyMaterial(shared, { color: '#8A5638', inkBias: 0.04 });
  const bellyMat = createPainterlyMaterial(shared, { color: '#EDE0C8', inkBias: 0.02 });
  const scarfMat = createPainterlyMaterial(shared, { color: SQUAD_CLOTH.otter, inkBias: 0.03 });
  const woodMat = createPainterlyMaterial(shared, { color: '#9E6E46' });
  const steelMat = createPainterlyMaterial(shared, { color: '#D0D6DA' });
  const eyeMat = createPainterlyMaterial(shared, { color: '#211812', alwaysLit: true });
  const glintMat = createPainterlyMaterial(shared, { color: '#FFF6E6', alwaysLit: true });
  flashMats.push(furMat, bellyMat, scarfMat, woodMat, steelMat);

  // Soft sleek otter torso + cream belly
  const body = makeMesh(wobbleGeo(new THREE.CapsuleGeometry(0.076, 0.132, 6, 9), 0.004, 15, 3.3), furMat, 0.019);
  body.position.y = 0.148;
  g.add(body);

  const belly = new THREE.Mesh(new THREE.SphereGeometry(0.06, 7, 6), bellyMat);
  belly.scale.set(0.88, 1.32, 0.56);
  belly.position.set(0, 0.144, 0.054);
  g.add(belly);

  // Flowing teal neckerchief scarf
  const scarf = makeMesh(wobbleGeo(new THREE.TorusGeometry(0.076, 0.024, 6, 14), 0.004, 18, 4.4), scarfMat, 0.015);
  scarf.rotation.x = Math.PI * 0.5;
  scarf.position.y = 0.228;
  g.add(scarf);

  const tailCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.032, 0.22, -0.065),
    new THREE.Vector3(0.06, 0.18, -0.105),
    new THREE.Vector3(0.085, 0.125, -0.125),
  ]);
  const tailScarf = makeMesh(new THREE.TubeGeometry(tailCurve, 6, 0.018, 5, false), scarfMat, 0.012);
  g.add(tailScarf);

  // Slightly larger cheerful round otter head
  const head = makeMesh(wobbleGeo(new THREE.SphereGeometry(0.084, 11, 8), 0.004, 16, 5.1), furMat, 0.019);
  head.scale.set(1.1, 0.92, 1.02);
  head.position.set(0, 0.28, 0.016);
  g.add(head);

  const muzzle = new THREE.Mesh(new THREE.SphereGeometry(0.045, 7, 5), bellyMat);
  muzzle.scale.set(1.22, 0.72, 0.88);
  muzzle.position.set(0, 0.262, 0.082);
  g.add(muzzle);

  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.016, 6, 5), eyeMat);
  nose.position.set(0, 0.272, 0.118);
  g.add(nose);

  for (const s of [-1, 1]) {
    const ear = makeMesh(new THREE.SphereGeometry(0.025, 6, 5), furMat, 0.015);
    ear.position.set(s * 0.076, 0.324, 0.0);
    g.add(ear);

    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.014, 6, 5), eyeMat);
    eye.position.set(s * 0.036, 0.292, 0.084);
    g.add(eye);
    const glint = new THREE.Mesh(new THREE.SphereGeometry(0.005, 5, 4), glintMat);
    glint.position.set(s * 0.039, 0.298, 0.094);
    g.add(glint);
  }

  // Expressive sleek tapered tail
  const otterTail = makeMesh(wobbleGeo(new THREE.ConeGeometry(0.042, 0.21, 8), 0.005, 16, 6.2), furMat, 0.017);
  otterTail.rotation.x = -Math.PI * 0.56;
  otterTail.position.set(0, 0.088, -0.145);
  g.add(otterTail);

  // Leaf-tipped river spear
  const spearGroup = new THREE.Group();
  spearGroup.position.set(0.116, 0.165, 0.042);
  spearGroup.rotation.x = 0.8;
  const shaft = makeMesh(new THREE.CylinderGeometry(0.012, 0.012, 0.38, 6), woodMat, 0.011);
  shaft.position.y = 0.06;
  spearGroup.add(shaft);
  const tip = makeMesh(new THREE.ConeGeometry(0.028, 0.084, 5), steelMat, 0.013);
  tip.scale.set(1.0, 1.0, 0.45);
  tip.position.y = 0.27;
  spearGroup.add(tip);
  g.add(spearGroup);

  g.scale.setScalar(scale);
  return g;
}

function buildSquirrelCritter(
  shared: PainterlyUniforms,
  flashMats: THREE.ShaderMaterial[],
  scale = 1.0
): THREE.Group {
  const g = new THREE.Group();

  const furMat = createPainterlyMaterial(shared, { color: '#C96A36', inkBias: 0.03 });
  const bellyMat = createPainterlyMaterial(shared, { color: '#F2E3C8', inkBias: 0.02 });
  const tunicMat = createPainterlyMaterial(shared, { color: SQUAD_CLOTH.squirrel, inkBias: 0.03 });
  const woodMat = createPainterlyMaterial(shared, { color: '#8C5B35' });
  const goldMat = createPainterlyMaterial(shared, { color: '#E8B849' });
  const eyeMat = createPainterlyMaterial(shared, { color: '#211812', alwaysLit: true });
  const glintMat = createPainterlyMaterial(shared, { color: '#FFF6E6', alwaysLit: true });
  flashMats.push(furMat, bellyMat, tunicMat, woodMat, goldMat);

  // Body + cozy forest-green vest + cream chest
  const body = makeMesh(wobbleGeo(new THREE.SphereGeometry(0.09, 11, 8), 0.005, 16, 1.5), tunicMat, 0.018);
  body.scale.set(0.98, 1.14, 0.92);
  body.position.y = 0.122;
  g.add(body);

  const belly = new THREE.Mesh(new THREE.SphereGeometry(0.056, 7, 5), bellyMat);
  belly.position.set(0, 0.118, 0.056);
  g.add(belly);

  // Big sweeping Beatrix-Potter fluffy curled tail!
  const tailBase = makeMesh(wobbleGeo(new THREE.SphereGeometry(0.082, 9, 7), 0.008, 14, 2.2), furMat, 0.019);
  tailBase.scale.set(0.76, 1.28, 0.92);
  tailBase.position.set(0, 0.17, -0.106);
  tailBase.rotation.x = -0.35;
  g.add(tailBase);
  const tailTip = makeMesh(wobbleGeo(new THREE.SphereGeometry(0.08, 9, 7), 0.009, 15, 3.1), furMat, 0.019);
  tailTip.scale.set(0.82, 1.2, 0.92);
  tailTip.position.set(0, 0.305, -0.142);
  tailTip.rotation.x = 0.42;
  g.add(tailTip);

  // Slightly larger expressive head + perky tufted ears
  const head = makeMesh(wobbleGeo(new THREE.SphereGeometry(0.082, 11, 8), 0.004, 16, 4.0), furMat, 0.019);
  head.position.set(0, 0.258, 0.022);
  g.add(head);

  for (const s of [-1, 1]) {
    const ear = makeMesh(wobbleGeo(new THREE.ConeGeometry(0.03, 0.082, 6), 0.003, 18, 5 + s), furMat, 0.016);
    ear.position.set(s * 0.052, 0.342, 0.008);
    ear.rotation.z = -s * 0.24;
    g.add(ear);

    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.014, 6, 5), eyeMat);
    eye.position.set(s * 0.036, 0.266, 0.09);
    g.add(eye);
    const glint = new THREE.Mesh(new THREE.SphereGeometry(0.005, 5, 4), glintMat);
    glint.position.set(s * 0.039, 0.272, 0.1);
    g.add(glint);
  }

  // Curved wooden longbow + golden acorn arrow
  const bow = makeMesh(new THREE.TorusGeometry(0.118, 0.015, 6, 14, Math.PI * 1.18), woodMat, 0.012);
  bow.position.set(0.102, 0.165, 0.092);
  bow.rotation.y = Math.PI * 0.5;
  bow.rotation.z = -Math.PI * 0.55;
  g.add(bow);

  const arrowShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.19, 5), goldMat);
  arrowShaft.rotation.x = Math.PI * 0.5;
  arrowShaft.position.set(0.102, 0.165, 0.135);
  g.add(arrowShaft);

  const acornTip = makeMesh(new THREE.SphereGeometry(0.023, 6, 5), goldMat, 0.011);
  acornTip.position.set(0.102, 0.165, 0.228);
  g.add(acornTip);

  g.scale.setScalar(scale);
  return g;
}

// ---------------------------------------------------------------------------
// Public Single Critter Builder (reused by the diorama neighbors)
// ---------------------------------------------------------------------------

export interface CritterFigure {
  group: THREE.Group;
  node: THREE.Group;
  species: SquadSpecies;
  flashMats: THREE.ShaderMaterial[];
  lanternLightBulb?: THREE.Mesh;
  lanternHalo?: THREE.Sprite;
  jitter: UnitAnimJitter;
}

export function buildCritterFigure(
  shared: PainterlyUniforms,
  species: SquadSpecies,
  seedKey: string,
  scale = ANIMAL_SCALE,
  carryLantern = species === 'hare',
): CritterFigure {
  const group = new THREE.Group();
  group.name = `story_critter_${species}_${seedKey}`;

  const flashMats: THREE.ShaderMaterial[] = [];
  const jitter = createSquadAnimJitter(seedKey, 1)[0];

  let fallback: THREE.Group;
  let lanternLightBulb: THREE.Mesh | undefined;
  let lanternHalo: THREE.Sprite | undefined;

  if (species === 'badger') {
    fallback = buildBadgerCritter(shared, flashMats, scale);
  } else if (species === 'hare') {
    const built = buildHareCritter(shared, flashMats, scale, carryLantern);
    fallback = built.group;
    lanternLightBulb = built.bulb;
    lanternHalo = built.halo;
  } else if (species === 'otter') {
    fallback = buildOtterCritter(shared, flashMats, scale);
  } else {
    fallback = buildSquirrelCritter(shared, flashMats, scale);
  }

  const node = new THREE.Group();
  node.add(fallback);
  node.userData.phase = jitter.procPhase;
  node.userData.animJitter = jitter;
  node.userData.procAttackTimer = 0;
  group.add(node);

  group.add(buildGroundShadowDisc(0.18 * scale, 0.28));

  attachSquadUnitGlb(species, node, fallback, shared, flashMats, scale, jitter);

  return {
    group,
    node,
    species,
    flashMats,
    lanternLightBulb,
    lanternHalo,
    jitter,
  };
}

export function updateCritterFigure(
  fig: CritterFigure,
  time: number,
  dt: number,
  opts: {
    moving: boolean;
    nightFactor: number;
    hop?: number;
    cower?: number;
    pulse?: boolean;
    swimming?: boolean;
    /** Reduced motion. */
    plain?: boolean;
  },
): void {
  const clampedDt = Math.min(0.1, Math.max(0.001, dt));
  const { node, jitter, lanternHalo, species } = fig;
  const moveSmooth = opts.moving ? 1 : 0;
  const hop = opts.hop ?? 0;
  const cower = opts.cower ?? 0;

  if (lanternHalo) {
    lanternHalo.visible = true;
    const flicker = 0.9 + Math.sin(time * 7.8 + jitter.procPhase) * 0.1;
    const strength = (0.34 + opts.nightFactor * 0.66) * flicker;
    (lanternHalo.material as THREE.SpriteMaterial).opacity = 0.24 * strength;
    const sc = (0.58 + opts.nightFactor * 0.24) * (0.94 + flicker * 0.06);
    lanternHalo.scale.set(sc, sc, 1);
  }

  const rig = node.userData.glbRig as {
    mixer: THREE.AnimationMixer;
    actions: Partial<Record<'idle' | 'walk' | 'attack', THREE.AnimationAction>>;
    active: 'idle' | 'walk' | 'attack';
    attackTimer: number;
    attackDelayTimer: number;
  } | undefined;

  if (rig) {
    node.position.set(0, hop, 0);
    node.rotation.set(cower * 0.18, 0, 0);
    const squash = 1 - cower * 0.12;
    node.scale.set(1 + cower * 0.06, squash, 1 + cower * 0.06);

    const atkClip = rig.actions.attack;
    if (opts.pulse && atkClip && rig.attackTimer <= 0) {
      const prev = rig.actions[rig.active];
      if (prev && prev !== atkClip) prev.fadeOut(0.08);
      atkClip.reset();
      atkClip.setEffectiveTimeScale(jitter.attackSpeed);
      atkClip.fadeIn(0.06).play();
      rig.active = 'attack';
      rig.attackTimer = Math.min(0.85, atkClip.getClip().duration / jitter.attackSpeed);
    }
    if (rig.attackTimer > 0) {
      rig.attackTimer = Math.max(0, rig.attackTimer - clampedDt);
    } else if (rig.active !== 'idle' && rig.actions.idle) {
      playRigLoop(rig, 'idle', 0.18);
    }
    const motion = node.userData.motion as AnimalMotion;
    motion.restore();
    rig.mixer.update(clampedDt);
    motion.apply({
      dt: clampedDt, time, x: fig.group.position.x, z: fig.group.position.z, facing: fig.group.rotation.y,
      busy: rig.attackTimer > 0, curious: true, plain: opts.plain,
    });
    return;
  }

  let procAtk = (node.userData.procAttackTimer as number) ?? 0;
  if (opts.pulse) procAtk = 0.28;
  procAtk = Math.max(0, procAtk - clampedDt);
  node.userData.procAttackTimer = procAtk;
  const atk = procAtk > 0 ? Math.sin(Math.min(1, procAtk * 4.5) * Math.PI) : 0;

  if (opts.swimming) {
    const bob = Math.sin(time * 5.2 * jitter.walkSpeed + jitter.procPhase) * 0.022;
    node.position.set(0, -0.04 + bob + hop, 0);
    node.rotation.set(1.0 + Math.sin(time * 4.4 + jitter.procPhase) * 0.08, 0, Math.sin(time * 3.8 + jitter.procPhase) * 0.1);
    node.scale.set(1, 1, 1);
    return;
  }

  const hopRate = (species === 'hare' ? 11.5 : 8.5) * jitter.walkSpeed;
  const walkHop = Math.abs(Math.sin(time * hopRate + jitter.procPhase)) * 0.085 * moveSmooth;
  const breathe = Math.sin(time * 2.7 * jitter.idleSpeed + jitter.procPhase) * 0.012 * (1 - moveSmooth);
  const waddle = Math.sin(time * hopRate + jitter.procPhase) * 0.1 * moveSmooth;
  node.position.set(0, hop + walkHop + breathe, atk * 0.08);
  node.rotation.set(cower * 0.2 + atk * 0.22, Math.sin(time * 0.9 + jitter.procPhase) * 0.14 * (1 - moveSmooth), waddle);
  const squash = 1 - cower * 0.14;
  node.scale.set(1 + cower * 0.06 - atk * 0.06, squash + atk * 0.1, 1 + cower * 0.06 - atk * 0.06);
}

// ---------------------------------------------------------------------------
// Public Squad Builder
// ---------------------------------------------------------------------------

export function buildSquadVisual(shared: PainterlyUniforms, squad: SquadState): SquadVisual {
  const group = new THREE.Group();
  group.name = `squad_${squad.id}_${squad.species}`;

  const flashMats: THREE.ShaderMaterial[] = [];
  const critterNodes: THREE.Group[] = [];

  // Give each squad a slightly different silhouette, stable across frames.
  const variation = Math.sin(squad.pos.x * 3.13 + squad.pos.y * 5.77 + squad.id.length);
  const formation: Array<[number, number, number]> = [
    [0.055 * variation, 0.19, 1.02],
    [-0.23, -0.075 + variation * 0.065, 0.94],
    [0.22, -0.13 - variation * 0.065, 0.96],
  ];

  let lanternLightBulb: THREE.Mesh | undefined;
  let lanternHalo: THREE.Sprite | undefined;
  let shieldDome: THREE.Group | undefined;

  const memberJitters = createSquadAnimJitter(squad.id, 3);

  for (let i = 0; i < 3; i++) {
    const [fx, fz, sc] = formation[i];
    const jitter = memberJitters[i];
    let node: THREE.Group;
    let fallback: THREE.Group;
    if (squad.species === 'badger') {
      fallback = buildBadgerCritter(shared, flashMats, sc);
    } else if (squad.species === 'hare') {
      const built = buildHareCritter(shared, flashMats, sc, i === 0);
      fallback = built.group;
      if (built.bulb) lanternLightBulb = built.bulb;
      if (built.halo) lanternHalo = built.halo;
    } else if (squad.species === 'otter') {
      fallback = buildOtterCritter(shared, flashMats, sc);
    } else {
      fallback = buildSquirrelCritter(shared, flashMats, sc);
    }

    const holder = new THREE.Group();
    holder.add(fallback);
    node = holder;
    node.position.set(fx, 0, fz);
    node.userData.baseX = fx;
    node.userData.baseZ = fz;
    node.userData.phase = jitter.procPhase;
    node.userData.animJitter = jitter;
    node.userData.procAttackTimer = 0;
    node.userData.procAttackDelay = -1;
    group.add(node);
    critterNodes.push(node);

    attachSquadUnitGlb(squad.species, node, fallback, shared, flashMats, sc, jitter);
  }

  // Badger Oak Shieldwall golden aura dome
  if (squad.species === 'badger') {
    shieldDome = new THREE.Group();
    shieldDome.visible = false;
    const domeGeo = new THREE.SphereGeometry(0.46, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.56);
    const domeMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color('#E8A84B'),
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
      opacity: 0.4,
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
        color: new THREE.Color('#E8A84B'),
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
        color: new THREE.Color('#F2EFE6'),
        transparent: true,
        opacity: 0.58,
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

  // Airy warm watercolor contact shadow
  group.add(buildGroundShadowDisc(0.39, 0.28));

  const selectionPaint = createFootprintPaint(0.48);
  selectionPaint.position.y = 0.065;
  selectionPaint.visible = false;
  group.add(selectionPaint);
  const tileMarker = createFootprintPaint(0.46);
  tileMarker.visible = false;
  group.add(tileMarker);
  const rallyMark = buildRallyMark();
  group.add(rallyMark);

  // World-space HP bar
  const hpBar = makeHpBar(0.84, true);
  group.add(hpBar.sprite);
  group.userData.hpBar = hpBar;
  group.userData.species = squad.species;
  group.userData.lastPosX = squad.pos.x;
  group.userData.lastPosY = squad.pos.y;
  group.userData.isMovingSmooth = 0;

  const hitBox = makeHitBox(0.43, 0.85, { squadId: squad.id });
  group.add(hitBox);

  return {
    group,
    standingOffset: new THREE.Vector2(),
    tileMarker,
    rallyMark,
    flashMats,
    selectionPaint,
    shieldDome,
    lanternLightBulb,
    lanternHalo,
    critterNodes,
    hitBox,
  };
}

// ---------------------------------------------------------------------------
// Public Enemy Builder (crisp charcoal/violet silhouettes + walnut-plum ink)
// ---------------------------------------------------------------------------

/** Where the health bar floats and how big the click target is, in tiles, for each raider model. */
/** Raiders the game no longer sends keep their models here. */
export type ModelKind = EnemyKind | 'crow' | 'stoat_boss' | 'crow_boss' | 'gale_boss';
/** The animation timers are optional: nothing in the game slows, stuns or lets raiders attack. */
type ModelSource = Omit<EnemyState, 'kind'> & { kind: ModelKind; slowTimer?: number; stunTimer?: number; attackAnimTimer?: number };

const ENEMY_SIZE: Record<ModelKind, { bar: number; radius: number; height: number }> = {
  weasel: { bar: 0.74, radius: 0.34, height: 0.65 },
  raccoon: { bar: 0.92, radius: 0.42, height: 0.8 },
  boar: { bar: 0.82, radius: 0.44, height: 0.75 },
  mole: { bar: 0.7, radius: 0.34, height: 0.6 },
  crow: { bar: 1.4, radius: 0.42, height: 1.4 },
  stoat_boss: { bar: 1.45, radius: 0.58, height: 1.35 },
  pale_stag: { bar: 2.0, radius: 0.72, height: 1.9 },
  crow_boss: { bar: 2.05, radius: 0.7, height: 1.85 },
  gale_boss: { bar: 1.8, radius: 0.7, height: 1.8 },
  root_brute: { bar: 1.8, radius: 0.72, height: 1.85 },
};

export function buildEnemyVisual(shared: PainterlyUniforms, source: ModelSource): CritterVisual {
  // Stand-in shapes while a model loads: Boar borrows the Raccoon, Mole borrows the Weasel.
  const enemy: ModelSource =
    source.kind === 'boar' ? { ...source, kind: 'raccoon' }
      : source.kind === 'mole' ? { ...source, kind: 'weasel' }
        : source;
  const group = new THREE.Group();
  group.name = `enemy_${enemy.id}_${enemy.kind}`;

  const flashMats: THREE.ShaderMaterial[] = [];
  const eyeMats: THREE.ShaderMaterial[] = [];
  const critterNodes: THREE.Group[] = [];

  const shadowSpec: [number, number] =
    enemy.kind === 'weasel' ? [0.25, 0.3]
      : enemy.kind === 'raccoon' ? [0.37, 0.32]
        : enemy.kind === 'stoat_boss' ? [0.58, 0.34]
          : enemy.kind === 'pale_stag' ? [0.72, 0.36]
            : enemy.kind === 'crow_boss' ? [0.46, 0.28]
              : enemy.kind === 'gale_boss' ? [0.42, 0.26]
                : enemy.kind === 'root_brute' ? [0.76, 0.38]
                  : [0.26, 0.24];
  group.add(buildGroundShadowDisc(shadowSpec[0], shadowSpec[1]));

  let fallbackBuilt = false;
  const ensureFallback = (): void => {
    if (fallbackBuilt) return;
    fallbackBuilt = true;
    const enemyInk = '#20151C';
  const bodyMat = createPainterlyMaterial(shared, {
    color: PALETTE.enemyCharcoal,
    isEnemy: true,
    inkBias: 0.09,
  });
  const cloakMat = createPainterlyMaterial(shared, {
    color: PALETTE.enemyViolet,
    emissive: '#8A5FA8',
    emissiveStrength: 0.28,
    isEnemy: true,
    inkBias: 0.08,
  });
  const woodMat = createPainterlyMaterial(shared, {
    color: '#4E3932',
    isEnemy: true,
  });
  const eyeColor =
    enemy.kind === 'crow'
      ? '#FFD166'
      : enemy.kind === 'crow_boss'
        ? '#FFE285'
        : enemy.kind === 'gale_boss'
          ? '#9FF2F2'
          : enemy.kind === 'root_brute'
            ? '#FFB454'
            : enemy.kind === 'stoat_boss'
              ? '#FF7E3D'
              : enemy.kind === 'pale_stag'
                ? '#FFA94D'
                : PALETTE.enemyEye;
  const eyeMat = createPainterlyMaterial(shared, {
    color: eyeColor,
    emissive: eyeColor,
    emissiveStrength: 2.1,
    alwaysLit: true,
  });
  eyeMats.push(eyeMat);
  flashMats.push(bodyMat, cloakMat, woodMat);

  if (enemy.kind === 'weasel') {
    const unit = new THREE.Group();
    const torso = makeMesh(wobbleGeo(new THREE.CapsuleGeometry(0.092, 0.175, 5, 8), 0.005, 16, 1.4), bodyMat, 0.019, enemyInk);
    torso.position.y = 0.175;
    torso.rotation.x = 0.26;
    unit.add(torso);

    // Tattered wobbled violet cloak
    const cloakPts = [
      new THREE.Vector2(0.0, 0.28),
      new THREE.Vector2(0.068, 0.268),
      new THREE.Vector2(0.118, 0.16),
      new THREE.Vector2(0.158, 0.048),
      new THREE.Vector2(0.0, 0.06),
    ];
    const cloak = makeMesh(wobbleGeo(new THREE.LatheGeometry(cloakPts, 9), 0.01, 14, 2.7), cloakMat, 0.019, enemyInk);
    cloak.position.set(0, 0.01, -0.042);
    cloak.rotation.x = 0.28;
    unit.add(cloak);

    // Sleek hunched head & pointed snout
    const head = makeMesh(wobbleGeo(new THREE.SphereGeometry(0.088, 10, 8), 0.004, 16, 3.3), bodyMat, 0.019, enemyInk);
    head.position.set(0, 0.292, 0.078);
    unit.add(head);

    const snout = makeMesh(wobbleGeo(new THREE.ConeGeometry(0.048, 0.118, 7), 0.004, 18, 4.1), bodyMat, 0.016, enemyInk);
    snout.rotation.x = Math.PI * 0.52;
    snout.position.set(0, 0.275, 0.168);
    unit.add(snout);

    for (const s of [-1, 1]) {
      const ear = makeMesh(new THREE.ConeGeometry(0.028, 0.064, 5), cloakMat, 0.015, enemyInk);
      ear.position.set(s * 0.056, 0.365, 0.05);
      ear.rotation.z = -s * 0.22;
      unit.add(ear);

      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.022, 6, 5), eyeMat);
      eye.position.set(s * 0.042, 0.304, 0.144);
      unit.add(eye);
    }

    // Crooked twig spear
    const spear = makeMesh(wobbleGeo(new THREE.CylinderGeometry(0.01, 0.013, 0.4, 6), 0.004, 14, 5.1), woodMat, 0.011, enemyInk);
    spear.rotation.x = 1.05;
    spear.position.set(0.118, 0.185, 0.125);
    unit.add(spear);

    group.add(unit);
    critterNodes.push(unit);
  } else if (enemy.kind === 'raccoon') {
    const unit = new THREE.Group();
    const torso = makeMesh(wobbleGeo(new THREE.SphereGeometry(0.195, 11, 9), 0.01, 11, 1.8), bodyMat, 0.021, enemyInk);
    torso.scale.set(1.12, 1.18, 0.96);
    torso.position.y = 0.245;
    unit.add(torso);

    const scarf = makeMesh(wobbleGeo(new THREE.TorusGeometry(0.15, 0.046, 7, 13), 0.007, 14, 2.5), cloakMat, 0.018, enemyInk);
    scarf.rotation.x = Math.PI * 0.5;
    scarf.position.y = 0.36;
    unit.add(scarf);

    const head = makeMesh(wobbleGeo(new THREE.SphereGeometry(0.132, 10, 8), 0.007, 13, 3.6), bodyMat, 0.02, enemyInk);
    head.position.set(0, 0.455, 0.048);
    unit.add(head);

    const brow = makeMesh(new THREE.BoxGeometry(0.19, 0.042, 0.062), cloakMat, 0.014, enemyInk);
    brow.position.set(0, 0.492, 0.138);
    unit.add(brow);

    for (const s of [-1, 1]) {
      const ear = makeMesh(new THREE.SphereGeometry(0.04, 7, 5), bodyMat, 0.015, enemyInk);
      ear.position.set(s * 0.102, 0.558, 0.01);
      unit.add(ear);

      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.026, 6, 5), eyeMat);
      eye.position.set(s * 0.056, 0.46, 0.158);
      unit.add(eye);
    }

    // Knobbly spiked club
    const club = new THREE.Group();
    club.position.set(0.228, 0.255, 0.092);
    club.rotation.set(0.55, 0, -0.25);
    const handle = makeMesh(wobbleGeo(new THREE.CylinderGeometry(0.024, 0.046, 0.4, 7), 0.006, 15, 4.7), woodMat, 0.014, enemyInk);
    handle.position.y = 0.145;
    club.add(handle);
    for (let k = 0; k < 4; k++) {
      const a = (k / 4) * Math.PI * 2;
      const spike = new THREE.Mesh(new THREE.ConeGeometry(0.018, 0.056, 5), cloakMat);
      spike.position.set(Math.cos(a) * 0.052, 0.245, Math.sin(a) * 0.052);
      spike.rotation.z = -Math.cos(a) * 1.4;
      spike.rotation.x = Math.sin(a) * 1.4;
      club.add(spike);
    }
    unit.add(club);

    group.add(unit);
    critterNodes.push(unit);
  } else if (enemy.kind === 'stoat_boss') {
    const unit = new THREE.Group();
    const torso = makeMesh(wobbleGeo(new THREE.SphereGeometry(0.225, 12, 9), 0.012, 10, 2.1), bodyMat, 0.023, enemyInk);
    torso.scale.set(1.18, 1.24, 1.0);
    torso.position.set(0, 0.285, -0.02);
    unit.add(torso);

    const cloakPts = [
      new THREE.Vector2(0.0, 0.52),
      new THREE.Vector2(0.14, 0.48),
      new THREE.Vector2(0.25, 0.26),
      new THREE.Vector2(0.34, 0.05),
      new THREE.Vector2(0.0, 0.08),
    ];
    const cloak = makeMesh(wobbleGeo(new THREE.LatheGeometry(cloakPts, 10), 0.018, 12, 3.2), cloakMat, 0.022, enemyInk);
    cloak.position.set(0, 0.02, -0.085);
    cloak.rotation.x = 0.22;
    unit.add(cloak);

    const scarf = makeMesh(wobbleGeo(new THREE.TorusGeometry(0.185, 0.054, 7, 13), 0.008, 14, 4.1), cloakMat, 0.018, enemyInk);
    scarf.rotation.x = Math.PI * 0.5;
    scarf.position.y = 0.465;
    unit.add(scarf);

    const head = makeMesh(wobbleGeo(new THREE.SphereGeometry(0.15, 10, 8), 0.008, 12, 5.2), bodyMat, 0.021, enemyInk);
    head.position.set(0, 0.55, 0.082);
    unit.add(head);
    const hood = makeMesh(wobbleGeo(new THREE.ConeGeometry(0.195, 0.25, 8), 0.012, 13, 6.0), cloakMat, 0.019, enemyInk);
    hood.position.set(0, 0.625, 0.03);
    hood.rotation.x = -0.35;
    unit.add(hood);
    for (const s of [-1, 1]) {
      const ear = makeMesh(new THREE.SphereGeometry(0.044, 6, 5), bodyMat, 0.015, enemyInk);
      ear.position.set(s * 0.122, 0.652, 0.03);
      unit.add(ear);
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.034, 7, 5), eyeMat);
      eye.position.set(s * 0.062, 0.556, 0.205);
      unit.add(eye);
    }

    // Iron hook staff carrying a stolen glowing amber lantern cage
    const ironMat = createPainterlyMaterial(shared, { color: '#2F2C38', isEnemy: true });
    flashMats.push(ironMat);
    const staff = new THREE.Group();
    staff.position.set(0.28, 0.30, 0.12);
    staff.rotation.set(0.32, 0, -0.18);
    const pole = makeMesh(wobbleGeo(new THREE.CylinderGeometry(0.02, 0.028, 0.92, 6), 0.004, 12, 7.1), ironMat, 0.014, enemyInk);
    pole.position.y = 0.22;
    staff.add(pole);
    const hook = makeMesh(new THREE.TorusGeometry(0.11, 0.02, 6, 12, Math.PI * 1.15), ironMat, 0.012, enemyInk);
    hook.position.set(0.08, 0.68, 0);
    hook.rotation.z = -0.3;
    staff.add(hook);

    const stolenGlowMat = createPainterlyMaterial(shared, {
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
        color: new THREE.Color('#FFC81E'),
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
  } else if (enemy.kind === 'pale_stag') {
    const unit = new THREE.Group();
    const boneMat = createPainterlyMaterial(shared, { color: '#DCD4C2', inkBias: 0.08 });
    const briarMat = createPainterlyMaterial(shared, { color: '#2F2138', isEnemy: true, inkBias: 0.10 });
    const runeMat = createPainterlyMaterial(shared, {
      color: '#FF9E44',
      emissive: '#FF6A2B',
      emissiveStrength: 1.6,
      alwaysLit: true,
    });
    flashMats.push(boneMat, briarMat);
    eyeMats.push(runeMat);

    const body = makeMesh(wobbleGeo(new THREE.CapsuleGeometry(0.185, 0.43, 6, 10), 0.01, 10, 1.3), bodyMat, 0.024, enemyInk);
    body.rotation.x = Math.PI * 0.5;
    body.position.set(0, 0.62, -0.02);
    unit.add(body);

    const rune = new THREE.Mesh(new THREE.OctahedronGeometry(0.088, 0), runeMat);
    rune.scale.set(0.75, 1.35, 0.45);
    rune.position.set(0, 0.66, 0.34);
    unit.add(rune);

    const legCoords: Array<[number, number]> = [
      [-0.14, 0.20],
      [0.14, 0.20],
      [-0.15, -0.22],
      [0.15, -0.22],
    ];
    for (let li = 0; li < legCoords.length; li++) {
      const [lx, lz] = legCoords[li];
      const leg = makeMesh(wobbleGeo(new THREE.CylinderGeometry(0.036, 0.024, 0.58, 6), 0.005, 13, 2 + li), bodyMat, 0.016, enemyInk);
      leg.position.set(lx, 0.29, lz);
      unit.add(leg);
    }

    for (let v = 0; v < 3; v++) {
      const vine = makeMesh(
        wobbleGeo(new THREE.TorusGeometry(0.245 + v * 0.02, 0.024, 5, 14, Math.PI * 1.1), 0.008, 12, 4 + v),
        briarMat,
        0.014,
        enemyInk
      );
      vine.position.set(0, 0.65, -0.14 + v * 0.16);
      vine.rotation.z = (v - 1) * 0.25;
      unit.add(vine);
    }

    const neck = makeMesh(wobbleGeo(new THREE.CylinderGeometry(0.086, 0.138, 0.52, 8), 0.007, 11, 5.2), bodyMat, 0.02, enemyInk);
    neck.position.set(0, 0.92, 0.26);
    neck.rotation.x = 0.28;
    unit.add(neck);

    const skull = makeMesh(wobbleGeo(new THREE.ConeGeometry(0.118, 0.31, 7), 0.006, 13, 6.1), boneMat, 0.019, enemyInk);
    skull.rotation.x = Math.PI * 0.55;
    skull.position.set(0, 1.14, 0.42);
    unit.add(skull);

    for (const s of [-1, 1]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.034, 6, 5), eyeMat);
      eye.position.set(s * 0.07, 1.16, 0.42);
      unit.add(eye);

      const mainBeam = makeMesh(wobbleGeo(new THREE.CylinderGeometry(0.019, 0.034, 0.64, 6), 0.006, 12, 7 + s), boneMat, 0.015, enemyInk);
      mainBeam.position.set(s * 0.18, 1.44, 0.30);
      mainBeam.rotation.z = -s * 0.52;
      mainBeam.rotation.x = -0.22;
      unit.add(mainBeam);

      for (const [ty, tx, rz] of [
        [1.42, 0.30, -0.88],
        [1.56, 0.36, -0.45],
        [1.64, 0.22, 0.12],
      ] as Array<[number, number, number]>) {
        const tine = makeMesh(new THREE.ConeGeometry(0.024, 0.27, 5), boneMat, 0.012, enemyInk);
        tine.position.set(s * tx, ty, 0.28);
        tine.rotation.z = s * rz;
        unit.add(tine);
      }
    }

    unit.scale.setScalar(1.22);
    group.add(unit);
    critterNodes.push(unit);
  } else if (enemy.kind === 'crow_boss') {
    // Crow Matriarch: enlarged regal indigo-plum raven with gilded crown plumes.
    const indigoMat = createPainterlyMaterial(shared, {
      color: '#2B223C',
      isEnemy: true,
      inkBias: 0.10,
    });
    const plumMat = createPainterlyMaterial(shared, {
      color: '#51396D',
      emissive: '#704B96',
      emissiveStrength: 0.24,
      isEnemy: true,
      inkBias: 0.09,
    });
    const goldMat = createPainterlyMaterial(shared, {
      color: '#E0B758',
      emissive: '#C99034',
      emissiveStrength: 0.28,
      alwaysLit: true,
    });
    const beakMat = createPainterlyMaterial(shared, { color: '#F0DCB2', alwaysLit: true });
    flashMats.length = 0;
    flashMats.push(indigoMat, plumMat, goldMat, beakMat);

    const bodyGroup = new THREE.Group();
    bodyGroup.position.y = 1.18;

    const torso = makeMesh(wobbleGeo(new THREE.SphereGeometry(0.165, 11, 9), 0.006, 14, 1.7), indigoMat, 0.025, enemyInk);
    torso.scale.set(0.92, 0.86, 1.42);
    bodyGroup.add(torso);

    const collar = makeMesh(wobbleGeo(new THREE.TorusGeometry(0.125, 0.028, 6, 12), 0.004, 16, 2.4), goldMat, 0.017, enemyInk);
    collar.rotation.x = Math.PI * 0.5;
    collar.position.set(0, 0.04, 0.095);
    bodyGroup.add(collar);

    const head = makeMesh(wobbleGeo(new THREE.SphereGeometry(0.118, 10, 8), 0.005, 15, 2.9), indigoMat, 0.023, enemyInk);
    head.position.set(0, 0.088, 0.175);
    bodyGroup.add(head);

    // Gilded crest / crown feathers fanning across the brow
    for (const [cx, cy, rz, h] of [
      [0, 0.215, 0, 0.13],
      [-0.068, 0.195, 0.34, 0.105],
      [0.068, 0.195, -0.34, 0.105],
    ] as Array<[number, number, number, number]>) {
      const plume = makeMesh(new THREE.ConeGeometry(0.028, h, 5), goldMat, 0.016, enemyInk);
      plume.position.set(cx, cy, 0.155);
      plume.rotation.z = rz;
      plume.rotation.x = -0.24;
      bodyGroup.add(plume);
    }

    const beak = makeMesh(new THREE.ConeGeometry(0.042, 0.145, 5), beakMat, 0.018, enemyInk);
    beak.rotation.x = Math.PI * 0.55;
    beak.position.set(0, 0.068, 0.295);
    bodyGroup.add(beak);

    for (const s of [-1, 1]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.026, 6, 5), eyeMat);
      eye.position.set(s * 0.056, 0.11, 0.252);
      bodyGroup.add(eye);
    }

    const tailFan = makeMesh(new THREE.BoxGeometry(0.28, 0.024, 0.26), plumMat, 0.019, enemyInk);
    tailFan.position.set(0, -0.01, -0.26);
    tailFan.rotation.x = 0.22;
    bodyGroup.add(tailFan);

    const makeMatriarchWing = (sign: 1 | -1): THREE.ExtrudeGeometry => {
      const shape = new THREE.Shape();
      shape.moveTo(0, 0.09);
      shape.quadraticCurveTo(sign * 0.22, 0.14, sign * 0.49, 0.05);
      shape.lineTo(sign * 0.55, 0.012);
      shape.lineTo(sign * 0.44, -0.036);
      shape.lineTo(sign * 0.47, -0.088);
      shape.lineTo(sign * 0.34, -0.112);
      shape.lineTo(sign * 0.28, -0.155);
      shape.quadraticCurveTo(sign * 0.13, -0.125, 0, -0.088);
      shape.closePath();
      const geo = new THREE.ExtrudeGeometry(shape, {
        depth: 0.022,
        bevelEnabled: true,
        bevelThickness: 0.004,
        bevelSize: 0.003,
        bevelSegments: 1,
      });
      geo.rotateX(Math.PI * 0.5);
      geo.translate(0, 0.011, 0);
      return geo;
    };

    const leftWing = new THREE.Group();
    leftWing.position.set(0.08, 0.04, 0.02);
    leftWing.add(makeMesh(makeMatriarchWing(1), plumMat, 0.022, enemyInk));
    const lTrim = makeMesh(new THREE.BoxGeometry(0.28, 0.016, 0.032), goldMat, 0.012, enemyInk);
    lTrim.position.set(0.24, 0.018, 0.07);
    lTrim.rotation.y = 0.08;
    leftWing.add(lTrim);
    bodyGroup.add(leftWing);

    const rightWing = new THREE.Group();
    rightWing.position.set(-0.08, 0.04, 0.02);
    rightWing.add(makeMesh(makeMatriarchWing(-1), plumMat, 0.022, enemyInk));
    const rTrim = makeMesh(new THREE.BoxGeometry(0.28, 0.016, 0.032), goldMat, 0.012, enemyInk);
    rTrim.position.set(-0.24, 0.018, 0.07);
    rTrim.rotation.y = -0.08;
    rightWing.add(rTrim);
    bodyGroup.add(rightWing);

    group.add(bodyGroup);
    group.userData.crowBody = bodyGroup;
    critterNodes.push(leftWing, rightWing);
  } else if (enemy.kind === 'gale_boss') {
    // Gale Warden: sleek slate-teal sentinel with pale-cyan wingtips & swirling feather tail.
    const slateMat = createPainterlyMaterial(shared, {
      color: '#2A454E',
      isEnemy: true,
      inkBias: 0.10,
    });
    const tealMat = createPainterlyMaterial(shared, {
      color: '#3F6C75',
      emissive: '#4C8B94',
      emissiveStrength: 0.22,
      isEnemy: true,
      inkBias: 0.09,
    });
    const cyanTipMat = createPainterlyMaterial(shared, {
      color: '#9BE0E3',
      emissive: '#6ED0D6',
      emissiveStrength: 0.34,
      alwaysLit: true,
    });
    flashMats.length = 0;
    flashMats.push(slateMat, tealMat, cyanTipMat);

    const bodyGroup = new THREE.Group();
    bodyGroup.position.y = 1.12;

    const torso = makeMesh(wobbleGeo(new THREE.CapsuleGeometry(0.115, 0.34, 6, 10), 0.005, 13, 2.2), slateMat, 0.024, enemyInk);
    torso.rotation.x = Math.PI * 0.5;
    bodyGroup.add(torso);

    const head = makeMesh(wobbleGeo(new THREE.ConeGeometry(0.102, 0.24, 7), 0.004, 15, 3.1), slateMat, 0.022, enemyInk);
    head.rotation.x = Math.PI * 0.48;
    head.position.set(0, 0.052, 0.24);
    bodyGroup.add(head);

    const crest = makeMesh(new THREE.ConeGeometry(0.032, 0.16, 5), cyanTipMat, 0.014, enemyInk);
    crest.rotation.x = -0.78;
    crest.position.set(0, 0.13, 0.14);
    bodyGroup.add(crest);

    for (const s of [-1, 1]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.024, 6, 5), eyeMat);
      eye.position.set(s * 0.048, 0.072, 0.245);
      bodyGroup.add(eye);
    }

    // Sweeping tapered raptor wings with pale-cyan leading/tip feathers
    const makeGaleWing = (sign: 1 | -1): THREE.ExtrudeGeometry => {
      const shape = new THREE.Shape();
      shape.moveTo(0, 0.08);
      shape.quadraticCurveTo(sign * 0.24, 0.12, sign * 0.54, -0.02);
      shape.lineTo(sign * 0.60, -0.075);
      shape.quadraticCurveTo(sign * 0.34, -0.045, sign * 0.18, -0.11);
      shape.lineTo(0, -0.065);
      shape.closePath();
      const geo = new THREE.ExtrudeGeometry(shape, {
        depth: 0.018,
        bevelEnabled: true,
        bevelThickness: 0.003,
        bevelSize: 0.002,
        bevelSegments: 1,
      });
      geo.rotateX(Math.PI * 0.5);
      geo.translate(0, 0.009, 0);
      return geo;
    };

    const leftWing = new THREE.Group();
    leftWing.position.set(0.07, 0.03, 0.03);
    leftWing.add(makeMesh(makeGaleWing(1), tealMat, 0.021, enemyInk));
    const lTip = makeMesh(new THREE.ConeGeometry(0.048, 0.22, 4), cyanTipMat, 0.014, enemyInk);
    lTip.rotation.z = -Math.PI * 0.52;
    lTip.rotation.y = -0.35;
    lTip.position.set(0.49, 0.01, -0.045);
    leftWing.add(lTip);
    bodyGroup.add(leftWing);

    const rightWing = new THREE.Group();
    rightWing.position.set(-0.07, 0.03, 0.03);
    rightWing.add(makeMesh(makeGaleWing(-1), tealMat, 0.021, enemyInk));
    const rTip = makeMesh(new THREE.ConeGeometry(0.048, 0.22, 4), cyanTipMat, 0.014, enemyInk);
    rTip.rotation.z = Math.PI * 0.52;
    rTip.rotation.y = 0.35;
    rTip.position.set(-0.49, 0.01, -0.045);
    rightWing.add(rTip);
    bodyGroup.add(rightWing);

    // Three swirling trailing ribbon tail feathers
    const tailGroup = new THREE.Group();
    for (let i = -1; i <= 1; i++) {
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(i * 0.045, 0, -0.18),
        new THREE.Vector3(i * 0.11, -0.03 + Math.abs(i) * 0.02, -0.36),
        new THREE.Vector3(i * 0.04, 0.02, -0.56),
      ]);
      const ribbon = makeMesh(new THREE.TubeGeometry(curve, 8, 0.022, 5, false), i === 0 ? cyanTipMat : tealMat, 0.014, enemyInk);
      tailGroup.add(ribbon);
    }
    bodyGroup.add(tailGroup);

    group.add(bodyGroup);
    group.userData.crowBody = bodyGroup;
    group.userData.tailGroup = tailGroup;
    critterNodes.push(leftWing, rightWing);
  } else if (enemy.kind === 'root_brute') {
    // Rootbound Brute: hulking moss-and-bark giant with massive upward shoulder roots/antlers.
    const barkMat = createPainterlyMaterial(shared, {
      color: '#392920',
      isEnemy: true,
      inkBias: 0.11,
    });
    const mossMat = createPainterlyMaterial(shared, {
      color: '#5B7849',
      isEnemy: true,
      inkBias: 0.09,
    });
    const rootMat = createPainterlyMaterial(shared, {
      color: '#4E3727',
      isEnemy: true,
      inkBias: 0.10,
    });
    flashMats.length = 0;
    flashMats.push(barkMat, mossMat, rootMat);

    const unit = new THREE.Group();
    const torso = makeMesh(wobbleGeo(new THREE.SphereGeometry(0.32, 12, 10), 0.018, 9, 1.5), barkMat, 0.028, enemyInk);
    torso.scale.set(1.22, 1.18, 0.96);
    torso.position.set(0, 0.56, 0);
    unit.add(torso);

    // Mossy shoulder mantles & hunched back ridge
    for (const s of [-1, 1]) {
      const pauldron = makeMesh(wobbleGeo(new THREE.SphereGeometry(0.18, 9, 7), 0.014, 11, 2.4 + s), mossMat, 0.024, enemyInk);
      pauldron.scale.set(1.12, 0.72, 1.04);
      pauldron.position.set(s * 0.30, 0.80, -0.02);
      unit.add(pauldron);

      // Massive sweeping upward shoulder root / antler
      const mainRoot = makeMesh(wobbleGeo(new THREE.CylinderGeometry(0.032, 0.068, 0.62, 6), 0.008, 12, 4.1 + s), rootMat, 0.021, enemyInk);
      mainRoot.position.set(s * 0.36, 1.12, -0.06);
      mainRoot.rotation.z = -s * 0.32;
      mainRoot.rotation.x = -0.14;
      unit.add(mainRoot);

      const prong = makeMesh(new THREE.ConeGeometry(0.036, 0.28, 5), mossMat, 0.016, enemyInk);
      prong.position.set(s * 0.48, 1.24, 0.02);
      prong.rotation.z = -s * 0.68;
      unit.add(prong);

      // Heavy pillar-like lumbering arms
      const arm = makeMesh(wobbleGeo(new THREE.CapsuleGeometry(0.095, 0.38, 6, 8), 0.011, 11, 5.2 + s), barkMat, 0.023, enemyInk);
      arm.position.set(s * 0.39, 0.42, 0.10);
      arm.rotation.z = s * 0.12;
      arm.rotation.x = -0.22;
      unit.add(arm);

      // Thick root legs
      const leg = makeMesh(wobbleGeo(new THREE.CylinderGeometry(0.11, 0.14, 0.34, 7), 0.009, 11, 6.2 + s), barkMat, 0.022, enemyInk);
      leg.position.set(s * 0.17, 0.16, -0.02);
      unit.add(leg);
    }

    // Sunken bark head with mossy brow & glowing amber eyes
    const head = makeMesh(wobbleGeo(new THREE.SphereGeometry(0.175, 10, 8), 0.01, 12, 7.1), barkMat, 0.024, enemyInk);
    head.scale.set(1.06, 0.94, 0.98);
    head.position.set(0, 0.80, 0.20);
    unit.add(head);

    const brow = makeMesh(wobbleGeo(new THREE.BoxGeometry(0.28, 0.068, 0.12), 0.008, 14, 7.8), mossMat, 0.018, enemyInk);
    brow.position.set(0, 0.87, 0.30);
    unit.add(brow);

    for (const s of [-1, 1]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.034, 6, 5), eyeMat);
      eye.position.set(s * 0.068, 0.80, 0.345);
      unit.add(eye);
    }

    unit.scale.setScalar(1.24);
    group.add(unit);
    critterNodes.push(unit);
  } else {
    // 'crow' — sweeping raven with articulated left/right feathered wings
    const beakMat = createPainterlyMaterial(shared, { color: '#E2B44E', alwaysLit: true });
    flashMats.push(beakMat);

    const bodyGroup = new THREE.Group();
    bodyGroup.position.y = 1.05;

    const torso = makeMesh(wobbleGeo(new THREE.SphereGeometry(0.114, 10, 8), 0.005, 16, 1.9), bodyMat, 0.019, enemyInk);
    torso.scale.set(0.86, 0.8, 1.38);
    bodyGroup.add(torso);

    const head = makeMesh(wobbleGeo(new THREE.SphereGeometry(0.08, 9, 7), 0.004, 16, 2.8), bodyMat, 0.018, enemyInk);
    head.position.set(0, 0.052, 0.132);
    bodyGroup.add(head);

    const beak = makeMesh(new THREE.ConeGeometry(0.03, 0.1, 5), beakMat, 0.014, enemyInk);
    beak.rotation.x = Math.PI * 0.55;
    beak.position.set(0, 0.042, 0.212);
    bodyGroup.add(beak);

    for (const s of [-1, 1]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.018, 6, 5), eyeMat);
      eye.position.set(s * 0.038, 0.072, 0.184);
      bodyGroup.add(eye);
    }

    const tailFan = makeMesh(new THREE.BoxGeometry(0.15, 0.018, 0.17), cloakMat, 0.014, enemyInk);
    tailFan.position.set(0, -0.01, -0.175);
    tailFan.rotation.x = 0.22;
    bodyGroup.add(tailFan);

    const makeWingGeometry = (sign: 1 | -1): THREE.ExtrudeGeometry => {
      const shape = new THREE.Shape();
      shape.moveTo(0, 0.058);
      shape.quadraticCurveTo(sign * 0.14, 0.094, sign * 0.31, 0.034);
      shape.lineTo(sign * 0.35, 0.008);
      shape.lineTo(sign * 0.28, -0.022);
      shape.lineTo(sign * 0.3, -0.054);
      shape.lineTo(sign * 0.21, -0.072);
      shape.lineTo(sign * 0.17, -0.098);
      shape.quadraticCurveTo(sign * 0.08, -0.078, 0, -0.056);
      shape.closePath();

      const geo = new THREE.ExtrudeGeometry(shape, {
        depth: 0.016,
        bevelEnabled: true,
        bevelThickness: 0.003,
        bevelSize: 0.002,
        bevelSegments: 1,
      });
      geo.rotateX(Math.PI * 0.5);
      geo.translate(0, 0.008, 0);
      return geo;
    };

    const leftWing = new THREE.Group();
    leftWing.position.set(0.05, 0.03, 0.02);
    const lMesh = makeMesh(makeWingGeometry(1), cloakMat, 0.016, enemyInk);
    leftWing.add(lMesh);
    bodyGroup.add(leftWing);

    const rightWing = new THREE.Group();
    rightWing.position.set(-0.05, 0.03, 0.02);
    const rMesh = makeMesh(makeWingGeometry(-1), cloakMat, 0.016, enemyInk);
    rightWing.add(rMesh);
    bodyGroup.add(rightWing);

    group.add(bodyGroup);
    group.userData.crowBody = bodyGroup;
    critterNodes.push(leftWing, rightWing);
  }
  };

  const size = ENEMY_SIZE[source.kind];
  const hpBar = makeHpBar(size.bar, false);
  group.add(hpBar.sprite);
  group.userData.hpBar = hpBar;
  group.userData.kind = enemy.kind;
  // Every raider starts at its own point in the step, or the whole wave marches in time
  group.userData.phase = (hashUnitSeed(enemy.id) % 1000) / 1000 * Math.PI * 2;
  group.userData.slowTinted = false;

  const hitBox = makeHitBox(size.radius, size.height, {
    enemyId: enemy.id,
  });
  group.add(hitBox);

  const glbHolder = new THREE.Group();
  glbHolder.name = `enemy_glb_${enemy.kind}`;
  group.add(glbHolder);
  group.userData.glbHolder = glbHolder;

  // Draw it smaller, but keep the tap target the size it was, and the health bar nearly so
  const drawn = source.isBoss || source.kind === 'pale_stag' || source.kind === 'root_brute' || source.kind.endsWith('_boss') ? BOSS_SCALE : ANIMAL_SCALE;
  group.scale.setScalar(drawn);
  hpBar.sprite.scale.multiplyScalar(0.86 / drawn);
  hitBox.scale.setScalar(1 / drawn);
  hitBox.position.y /= drawn;

  attachEnemyUnitGlb(
    source.kind,
    glbHolder,
    ensureFallback,
    shared,
    flashMats,
    eyeMats,
    group.userData.phase as number
  );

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
const CHILLED_ENEMY_COLOR = toSrgbColor('#5E748C');
/** Painted raiders keep their markings, so slowing washes them blue instead of replacing the colour. */
const CHILLED_PAINT_TINT = toSrgbColor('#8FB4E0');
const CLOAKED_ENEMY_DARKEN = 0.92;

const WATCH_SECTORS = [0, -0.62, 0.70];

export function updateSquadVisual(
  vis: SquadVisual,
  squad: SquadState,
  terrain: TerrainKind,
  time: number,
  isSelected: boolean,
  dt = 1 / 60,
  nightFactor = 0.5,
  bridge?: { rotation: number; along: number },
  gathering?: Gathering,
  allowConversation = false,
  openGround = false,
  showTileMarker = false,
): void {
  const { group, flashMats, selectionPaint, shieldDome, lanternHalo, critterNodes } = vis;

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

  group.rotation.y = squad.facingAngle;

  selectionPaint.visible = isSelected && !squad.isKnockedOut && !showTileMarker;
  selectionPaint.rotation.y = -group.rotation.y;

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

  const isSwimming = squad.species === 'otter' && terrain === 'creek' && !squad.isKnockedOut;
  const swimRipple = group.userData.swimRipple as THREE.Mesh | undefined;
  if (swimRipple) {
    swimRipple.visible = isSwimming;
    if (isSwimming) {
      const s = 0.92 + Math.sin(time * 4.5) * 0.12;
      swimRipple.scale.setScalar(s);
    }
  }

  const flash = Math.min(1, Math.max(0, squad.hitFlashTimer * 6.5));
  for (const m of flashMats) {
    m.uniforms.uFlash.value = flash;
  }

  const prevAttackAnimTimer = (group.userData.prevAttackAnimTimer as number) ?? 0;
  const attackStarted = squad.attackAnimTimer > prevAttackAnimTimer + 0.01;
  group.userData.prevAttackAnimTimer = squad.attackAnimTimer;
  const clampedDt = Math.min(0.05, Math.max(0.0, dt));

  const c = Math.cos(squad.facingAngle);
  const s = Math.sin(squad.facingAngle);
  const canIdle = !squad.isKnockedOut && !squad.shieldwallActive && squad.attackAnimTimer <= 0;
  const chat = gathering && allowConversation && canIdle;
  const watch = openGround && !targetMoving && canIdle && squad.attackCooldown <= 0;
  const fireDx = squad.pos.x - FIRE_POS.x;
  const fireDz = squad.pos.y - FIRE_POS.y;
  const outward = Math.atan2(fireDx, fireDz);
  const watchPhase = squad.pos.x * 1.7 + squad.pos.y * 2.3;
  for (let i = 0; i < critterNodes.length; i++) {
    const node = critterNodes[i];
    const jitter = node.userData.animJitter as UnitAnimJitter | undefined;
    let baseX = (node.userData.baseX as number) ?? 0;
    let baseZ = (node.userData.baseZ as number) ?? 0;
    let deckY = 0;
    if (bridge) {
      const forward = bridge.rotation - squad.facingAngle;
      const spacing = (i - 1) * 0.26;
      baseX = Math.cos(forward) * spacing;
      baseZ = -Math.sin(forward) * spacing;
      deckY = bridgeDeckHeight(bridge.along + spacing) - bridgeDeckHeight(bridge.along);
    } else if (gathering) {
      const member = gathering.members[i];
      const dx = member.x - gathering.center.x;
      const dz = member.z - gathering.center.z;
      baseX = dx * c - dz * s;
      baseZ = dx * s + dz * c;
    }
    const placeAlpha = bridge ? 1 : smoothAlpha;
    baseX = THREE.MathUtils.lerp(node.userData.formationX ?? baseX, baseX, placeAlpha);
    baseZ = THREE.MathUtils.lerp(node.userData.formationZ ?? baseZ, baseZ, placeAlpha);
    node.userData.formationX = baseX;
    node.userData.formationZ = baseZ;

    const phase = (node.userData.phase as number) ?? 0;
    const idleSpeed = jitter?.idleSpeed ?? 1;
    const walkSpeed = jitter?.walkSpeed ?? 1;
    let look = 0;
    let nod = 0;
    if (chat && gathering) {
      const member = gathering.members[i];
      look = member.facing - squad.facingAngle + Math.sin(time * 0.8 * idleSpeed + phase) * 0.15;
      const speaking = Math.pow(Math.max(0, Math.sin(time * 1.05 * idleSpeed + phase)), 5);
      nod = speaking * Math.sin(time * 7.5 * idleSpeed + phase) * 0.065 * member.gesture;
    } else if (watch) {
      const scan = Math.sin(time * (0.37 + i * 0.11) * idleSpeed + phase + watchPhase) * 0.17;
      look = outward - squad.facingAngle + WATCH_SECTORS[i] + scan;
    }
    const prevLook = node.userData.idleLook ?? look;
    const deltaLook = Math.atan2(Math.sin(look - prevLook), Math.cos(look - prevLook));
    const yaw = canIdle
      ? THREE.MathUtils.euclideanModulo(prevLook + deltaLook * smoothAlpha + Math.PI, Math.PI * 2) - Math.PI
      : 0;
    node.userData.idleLook = yaw;
    const rig = node.userData.glbRig as UnitRigState | undefined;

    if (rig) {
      if (squad.isKnockedOut) {
        rig.attackTimer = 0;
        rig.attackDelayTimer = -1;
        node.position.set(baseX, deckY - 0.02, baseZ);
        node.rotation.set(0, 0, i % 2 === 0 ? 1.15 : -1.15);
        node.scale.set(0.88, 0.72, 0.88);
        continue;
      }

      node.position.set(baseX, deckY, baseZ);
      node.rotation.set(nod, yaw, 0);
      node.scale.set(1, 1, 1);

      const atkClip = rig.actions.attack;
      if (attackStarted && rig.attackTimer <= 0 && atkClip) {
        rig.attackDelayTimer = jitter?.attackDelay ?? 0;
      }
      if (rig.attackDelayTimer >= 0 && atkClip) {
        rig.attackDelayTimer -= clampedDt;
        if (rig.attackDelayTimer <= 0) {
          rig.attackDelayTimer = -1;
          const prev = rig.actions[rig.active];
          if (prev && prev !== atkClip) prev.fadeOut(0.08);
          const atkSpeed = jitter?.attackSpeed ?? 1;
          atkClip.reset();
          atkClip.setEffectiveTimeScale(atkSpeed);
          atkClip.fadeIn(0.06).play();
          rig.active = 'attack';
          rig.attackTimer = Math.min(0.9, atkClip.getClip().duration / atkSpeed);
        }
      }
      if (rig.attackTimer > 0) {
        rig.attackTimer = Math.max(0, rig.attackTimer - clampedDt);
      } else if (rig.attackDelayTimer < 0) {
        const want: 'walk' | 'idle' = moveSmooth > (jitter?.moveThreshold ?? 0.22) ? 'walk' : 'idle';
        if (rig.active !== want && rig.actions[want]) {
          playRigLoop(rig, want, 0.18);
        }
      }

      rig.mixer.update(clampedDt);
      continue;
    }

    let procAttackTimer = (node.userData.procAttackTimer as number) ?? 0;
    let procAttackDelay = (node.userData.procAttackDelay as number) ?? -1;
    if (squad.isKnockedOut) {
      procAttackTimer = 0;
      procAttackDelay = -1;
    } else {
      if (attackStarted && procAttackTimer <= 0) {
        procAttackDelay = jitter?.attackDelay ?? 0;
      }
      if (procAttackDelay >= 0) {
        procAttackDelay -= clampedDt;
        if (procAttackDelay <= 0) {
          procAttackDelay = -1;
          procAttackTimer = 0.25;
        }
      }
      procAttackTimer = Math.max(0, procAttackTimer - clampedDt);
    }
    node.userData.procAttackTimer = procAttackTimer;
    node.userData.procAttackDelay = procAttackDelay;
    const atk = procAttackTimer > 0 ? Math.sin(Math.min(1, procAttackTimer * 5.5) * Math.PI) : 0;

    if (squad.isKnockedOut) {
      node.position.set(baseX, deckY - 0.02, baseZ);
      node.rotation.set(0, 0, i % 2 === 0 ? 1.15 : -1.15);
      node.scale.set(0.88, 0.72, 0.88);
    } else if (isSwimming) {
      const bob = Math.sin(time * 6.2 * walkSpeed + phase) * 0.025;
      node.position.set(baseX, -0.055 + bob, baseZ + atk * 0.12);
      node.rotation.set(
        1.18 + Math.sin(time * 5.5 * walkSpeed + phase) * 0.08,
        0,
        Math.sin(time * 4.8 * walkSpeed + phase) * 0.12
      );
      node.scale.set(1, 1, 1);
    } else {
      const hopRate = (squad.species === 'hare' ? 12.0 : 9.0) * walkSpeed;
      const hop = Math.abs(Math.sin(time * hopRate + phase)) * 0.095 * moveSmooth;
      const idleBreath = Math.sin(time * 2.8 * idleSpeed + phase) * 0.012 * (1 - moveSmooth);
      const waddle = Math.sin(time * hopRate + phase) * 0.12 * moveSmooth;

      node.position.set(baseX, deckY + hop + idleBreath, baseZ + atk * 0.14);
      node.rotation.set(atk * 0.28 + nod, yaw, waddle);
      const stretch = 1 + atk * 0.12;
      const squash = 1 - atk * 0.08;
      node.scale.set(squash, stretch, squash);
    }
  }

  const showHp = !squad.isKnockedOut && squad.hp < squad.maxHp - 0.5;
  const hpBar = group.userData.hpBar as HpBarRefs | undefined;
  if (hpBar) updateHpBar(hpBar, squad.hp, squad.maxHp, showHp);

  const { rallyMark } = vis;
  rallyMark.position.y = showHp ? 0.87 : 0.66;
}

export function updateEnemyVisual(
  vis: CritterVisual,
  enemy: ModelSource,
  time: number,
  dt = 1 / 60,
  isInLight = true,
  facing = enemy.facingAngle,
  plain = false,
): void {
  const { group, flashMats, eyeMats, critterNodes } = vis;
  const phase = (group.userData.phase as number) ?? 0;

  group.rotation.y = facing;

  // A pale wash, not a white-out: the flinch has to show through it
  const flash = Math.min(1, Math.max(0, enemy.hitFlashTimer * 2));
  const isSlowed = (enemy.slowTimer ?? 0) > 0;
  const attackTime = enemy.attackAnimTimer ?? 0;
  const isCloaked = !isInLight;
  const isStunned = Boolean(enemy.stunTimer && enemy.stunTimer > 0);
  const glbHolder = group.userData.glbHolder as THREE.Group | undefined;
  const chillTargets = glbHolder?.userData.chillTargets as THREE.ShaderMaterial[] | undefined;
  const tintDirty = group.userData.slowTinted !== isSlowed || group.userData.cloakedInDark !== isCloaked;

  for (let i = 0; i < flashMats.length; i++) {
    const m = flashMats[i];
    m.uniforms.uFlash.value = flash;
    if (!chillTargets && i === 0 && tintDirty) {
      if (!m.userData.baseColorCopy) {
        m.userData.baseColorCopy = m.uniforms.uBaseColor.value.clone();
      }
      const baseCopy = (m.userData.baseColorCopy as THREE.Color) ?? NORMAL_ENEMY_COLOR;
      if (isSlowed) {
        m.uniforms.uBaseColor.value.copy(CHILLED_ENEMY_COLOR);
      } else {
        m.uniforms.uBaseColor.value.copy(baseCopy).multiplyScalar(isCloaked ? CLOAKED_ENEMY_DARKEN : 1.0);
      }
    }
  }
  if (chillTargets && tintDirty) {
    for (const cm of chillTargets) {
      if (!cm.userData.baseColorCopy) {
        cm.userData.baseColorCopy = cm.uniforms.uBaseColor.value.clone();
      }
      const baseCopy = (cm.userData.baseColorCopy as THREE.Color) ?? NORMAL_ENEMY_COLOR;
      if (isSlowed) {
        cm.uniforms.uBaseColor.value.copy(
          cm.userData.paletteKey === 'RaiderPainted' ? CHILLED_PAINT_TINT : CHILLED_ENEMY_COLOR
        );
      } else {
        cm.uniforms.uBaseColor.value
          .copy(baseCopy)
          .multiplyScalar(isCloaked && cm.userData.paletteKey !== 'RaiderPainted' ? CLOAKED_ENEMY_DARKEN : 1.0);
      }
    }
  }
  group.userData.slowTinted = isSlowed;
  group.userData.cloakedInDark = isCloaked;

  if (eyeMats) {
    const eyeGlow = isStunned
      ? 0.55 + Math.sin(time * 12.0 + phase) * 0.35
      : isCloaked
        ? 2.15
        : 1.55;
    for (const em of eyeMats) {
      em.uniforms.uEmissiveStrength.value = eyeGlow;
    }
  }

  const rig = glbHolder?.userData.glbRig as UnitRigState | undefined;
  const mound = glbHolder?.userData.mound as THREE.Object3D | undefined;
  if (mound && glbHolder) {
    // Underground, only the travelling mound shows; the digger rises out of it at the surface.
    const diving = enemy.burrowed ? 1 : 0;
    const dive = THREE.MathUtils.damp((glbHolder.userData.dive as number) ?? diving, diving, 7, dt);
    glbHolder.userData.dive = dive;
    mound.scale.setScalar(Math.max(0.001, dive));
    for (const part of mound.parent?.children ?? []) if (part !== mound) part.visible = dive < 0.6;
  }
  if (rig && glbHolder) {
    const clampedDt = Math.min(0.05, Math.max(0.0, dt));
    const motion = glbHolder.userData.motion as AnimalMotion;
    const lastFlash = (group.userData.lastFlash as number) ?? 0;
    const hit = enemy.hitFlashTimer > lastFlash + 0.001;
    group.userData.lastFlash = enemy.hitFlashTimer;

    const atkClip = rig.actions.attack;
    if (attackTime > 0 && rig.attackTimer <= 0 && atkClip) {
      const prev = rig.actions[rig.active];
      if (prev && prev !== atkClip) prev.fadeOut(0.08);
      atkClip.reset().fadeIn(0.06).play();
      rig.active = 'attack';
      rig.attackTimer = Math.min(0.95, atkClip.getClip().duration);
    } else if (rig.attackTimer > 0) {
      rig.attackTimer = Math.max(0, rig.attackTimer - clampedDt);
    } else {
      const want: 'walk' | 'idle' = motion.flies && !isStunned ? 'walk' : 'idle';
      if (rig.active !== want && rig.actions[want]) {
        rig.actions[rig.active]?.fadeOut(0.18);
        rig.actions[want]?.reset().fadeIn(0.18).play();
        rig.active = want;
      }
    }

    rig.mixer.timeScale = isStunned ? 0.35 : isSlowed ? 0.62 : 1.0;
    motion.restore();
    rig.mixer.update(clampedDt);
    motion.apply({
      dt: clampedDt, time: time + phase, x: group.position.x, z: group.position.z, facing, hit,
      stunned: isStunned, underground: enemy.burrowed, inLight: isInLight, busy: rig.attackTimer > 0, plain,
    });

    const hpBar = group.userData.hpBar as HpBarRefs | undefined;
    if (hpBar) {
      updateHpBar(hpBar, enemy.hp, enemy.maxHp, enemy.hp < enemy.maxHp - 0.5);
    }
    return;
  }

  const atk = attackTime > 0 ? Math.sin(Math.min(1, attackTime * 5.0) * Math.PI) : 0;
  const dizzyZ = isStunned ? Math.sin(time * 11.0 + phase) * 0.24 : 0;
  const dizzyX = isStunned ? Math.cos(time * 9.0 + phase) * 0.14 : 0;

  if (enemy.kind === 'crow' || enemy.kind === 'crow_boss' || enemy.kind === 'gale_boss') {
    const crowBody = group.userData.crowBody as THREE.Group | undefined;
    const baseY = enemy.kind === 'crow_boss' ? 1.18 : enemy.kind === 'gale_boss' ? 1.12 : 1.05;
    const bobRate = enemy.kind === 'crow_boss' ? 3.8 : enemy.kind === 'gale_boss' ? 4.4 : 4.8;
    const bank = enemy.kind === 'gale_boss' && !isStunned ? Math.sin(time * 3.1 + phase) * 0.14 : 0;
    if (crowBody) {
      crowBody.position.y = baseY + Math.sin(time * bobRate + phase) * 0.09 - atk * 0.18;
      crowBody.rotation.set(0.12 + atk * 0.35 + dizzyX, 0, bank + dizzyZ);
    }
    const tailGroup = group.userData.tailGroup as THREE.Group | undefined;
    if (tailGroup) {
      tailGroup.rotation.y = Math.sin(time * 5.2 + phase) * 0.14;
      tailGroup.rotation.x = Math.cos(time * 3.9 + phase) * 0.08;
    }
    if (critterNodes.length >= 2) {
      const flapSpeed = enemy.kind === 'crow_boss' ? 9.2 : enemy.kind === 'gale_boss' ? 11.4 : 13.5;
      const flapAmp = enemy.kind === 'crow_boss' ? 0.68 : enemy.kind === 'gale_boss' ? 0.44 : 0.62;
      const flap = isStunned ? Math.sin(time * 4.5 + phase) * 0.2 : Math.sin(time * flapSpeed + phase) * flapAmp;
      critterNodes[0].rotation.z = flap;
      critterNodes[1].rotation.z = -flap;
    }
  } else if (enemy.kind === 'root_brute') {
    const unit = critterNodes[0];
    if (unit) {
      const rate = isStunned ? 0 : isSlowed ? 1.8 : 2.6;
      const stomp = isStunned ? 0 : Math.abs(Math.sin(time * rate + phase)) * 0.048;
      const sway = isStunned ? 0 : Math.sin(time * rate + phase) * 0.085;
      unit.position.set(0, stomp, atk * 0.24);
      unit.rotation.set(atk * 0.22 + dizzyX * 0.5, 0, sway + dizzyZ * 0.5);
    }
  } else if (enemy.kind === 'raccoon' || enemy.kind === 'stoat_boss') {
    const unit = critterNodes[0];
    if (unit) {
      const rate = isStunned ? 0 : isSlowed ? 3.5 : enemy.kind === 'stoat_boss' ? 4.6 : 5.5;
      const stomp = isStunned ? 0 : Math.abs(Math.sin(time * rate + phase)) * 0.065;
      const lumber = isStunned ? 0 : Math.sin(time * rate + phase) * 0.1;
      unit.position.set(0, stomp, atk * 0.18);
      unit.rotation.set(atk * 0.25 + dizzyX, 0, lumber + dizzyZ);
    }
  } else if (enemy.kind === 'pale_stag') {
    const unit = critterNodes[0];
    if (unit) {
      const rate = isStunned ? 0 : isSlowed ? 2.4 : 3.4;
      const stride = isStunned ? 0 : Math.abs(Math.sin(time * rate + phase)) * 0.055;
      const sway = isStunned ? 0 : Math.sin(time * rate + phase) * 0.06;
      unit.position.set(0, stride, atk * 0.22);
      unit.rotation.set(atk * 0.18 + dizzyX * 0.6, 0, sway + dizzyZ * 0.6);
    }
  } else {
    const unit = critterNodes[0];
    if (unit) {
      const rate = isStunned ? 0 : isSlowed ? 6.0 : 10.5;
      const hop = isStunned ? 0 : Math.abs(Math.sin(time * rate + phase)) * 0.09;
      const waddle = isStunned ? 0 : Math.sin(time * rate + phase) * 0.14;
      unit.position.set(0, hop, atk * 0.16);
      unit.rotation.set(atk * 0.28 + dizzyX, 0, waddle + dizzyZ);
    }
  }

  const hpBar = group.userData.hpBar as HpBarRefs | undefined;
  if (hpBar) {
    updateHpBar(hpBar, enemy.hp, enemy.maxHp, enemy.hp < enemy.maxHp - 0.5);
  }
}
