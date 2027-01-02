import * as THREE from 'three';
import type { RaiderKind } from '../game/rules';
import type { EnemyKind } from '../game/types';
import { buildEnemyVisual, updateEnemyVisual, type CritterVisual } from './meshes/unitMeshes';
import { disposeObject3D } from './meshes/tileMeshes';
import { LABEL_LAYER } from './watercolorPass';
import { woodsView } from './mistyWoods';
import { createFlatMaterial } from './shaders/basicShader';
import type { PainterlyUniforms } from './shaders/painterlyShader';

/**
 * The night before a boss comes, it walks past once behind the trees: huge, slow, and never seen whole.
 * It is the boss's own model, flattened to one shape and painted with the same wet washes as the wood.
 */
const SECONDS = 13;
const PICTURE = 512;
/**
 * `tall` is how high it stands, antlers and all; the tallest trees are about 5.5. `out` is how far past the edge
 * of the board it walks. The walk goes `from` the middle of the screen (0) `to` its side (1).
 * Small and close in enough to stay below the panels in the top corners, most of all on a phone.
 */
const WIDE = { tall: 4.5, out: 1.4, from: 0.44, to: 1 };
const PHONE = { tall: 4.1, out: 1.5, from: 0.46, to: 0.92 };
/** Turned a little towards us, so antlers and shoulders can be told apart. */
const TURN = 0.42;

const VERTEX = /* glsl */ `
uniform float uSize;
varying vec2 vAt;
varying vec3 vWorld;
varying float vViewZ;
void main() {
  vec3 foot = (modelMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
  vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
  vec3 up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
  vWorld = foot + (right * position.x + up * position.y) * uSize;
  vAt = uv;
  vec4 view = viewMatrix * vec4(vWorld, 1.0);
  vViewZ = -view.z;
  gl_Position = projectionMatrix * view;
}
`;

const FRAGMENT = /* glsl */ `
uniform sampler2D uShape;   // red = the animal, green = its eyes
uniform sampler2D uParchmentGrain;
uniform sampler2D uDepth;
uniform vec2 uScreen;
uniform vec2 uNearFar;
uniform float uBoardHalf;
uniform float uNightFactor;
uniform float uShown;
varying vec2 vAt;
varying vec3 vWorld;
varying float vViewZ;
void main() {
  // The board and everything standing on it stays clear, as it does for the trees
  float z = texture2D(uDepth, gl_FragCoord.xy / uScreen).r * 2.0 - 1.0;
  float behind = (2.0 * uNearFar.x * uNearFar.y) / (uNearFar.y + uNearFar.x - z * (uNearFar.y - uNearFar.x));
  vec3 page = cameraPosition + (vWorld - cameraPosition) * (behind / vViewZ);
  vec4 coast = texture2D(uParchmentGrain, page.xz * 0.11 + 0.23);
  float past = length(max(abs(page.xz) - (uBoardHalf - 1.3), 0.0)) - 1.3;
  float clear_ = smoothstep(0.35, 1.5, past + (coast.b - 0.5) * 0.9);

  // The paper stays still while the animal moves over it
  vec4 wet = texture2D(uParchmentGrain, vWorld.xy * 0.07 + vWorld.z * 0.05);
  vec4 tooth = texture2D(uParchmentGrain, vWorld.xy * 0.21 + vWorld.z * 0.15);
  vec2 at = vAt + (tooth.ba - 0.5) * 0.012;
  // Its back dried with an edge; lower down it was painted into wet paper
  float damp = clamp(1.15 - vAt.y * 1.5 + (wet.b - 0.5) * 1.2, 0.0, 1.0);
  float body = smoothstep(0.30 - 0.18 * damp, 0.62 + 0.25 * damp, texture2D(uShape, at, damp * 3.5).r);
  float eyes = texture2D(uShape, vAt).g;
  // Pale mist hangs round it, so a dark shape still shows against dark trees
  vec2 open = smoothstep(vec2(0.0), vec2(0.14), vAt) * smoothstep(vec2(0.0), vec2(0.14), 1.0 - vAt);
  float halo = (texture2D(uShape, at, 4.5).r * 0.5 + texture2D(uShape, at, 6.0).r * 0.7) * open.x * open.y;

  float mist = smoothstep(0.16, 0.66, vAt.y + (wet.b - 0.5) * 0.50);
  float ink = body * mist * (0.50 + 0.55 * wet.a) * (1.0 - (0.84 - tooth.r) * 1.2);
  float pale = halo * (1.0 - body) * 0.55 * mix(0.5, 1.0, mist);
  vec3 tint = mix(vec3(0.50, 0.54, 0.64), vec3(0.075, 0.08, 0.145), ink / max(0.001, ink + pale));
  float a = clamp(ink * 0.92 + pale, 0.0, 0.9);
  tint = mix(tint, vec3(0.96, 0.78, 0.36), eyes);
  a = mix(a, 0.95, eyes);
  gl_FragColor = vec4(tint, a * uShown * clear_ * uNightFactor);
}
`;

const BODY = createFlatMaterial({ color: new THREE.Color(1, 0, 0), side: THREE.DoubleSide });
const EYES = createFlatMaterial({ color: new THREE.Color(1, 1, 0), side: THREE.DoubleSide });
BODY.userData.sharedMaterial = EYES.userData.sharedMaterial = true;

export class BossInWoods {
  readonly card: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private readonly picture = new THREE.WebGLRenderTarget(PICTURE, PICTURE, {
    samples: 4, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter,
  });
  private readonly stage = new THREE.Scene();
  private readonly lens = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 40);
  private readonly clearColor = new THREE.Color();
  private readonly right = new THREE.Vector3();
  private readonly spot = new THREE.Vector3();
  private model: { kind: EnemyKind; vis: CritterVisual; tall: number; reach: number; middle: number } | null = null;
  private side: 'left' | 'right' = 'left';
  private age = 0;
  /** Distances along the side of the board, chosen once from what the camera can see. */
  private walk: [number, number] | null = null;
  private view = WIDE;

  constructor(private readonly shared: PainterlyUniforms) {
    const geo = new THREE.PlaneGeometry(1, 1);
    geo.translate(0, 0.5, 0);
    this.card = new THREE.Mesh(geo, new THREE.ShaderMaterial({
      uniforms: {
        ...woodsView,
        uShape: { value: this.picture.texture },
        uParchmentGrain: shared.uParchmentGrain,
        uNightFactor: shared.uNightFactor,
        uShown: { value: 0 },
        uSize: { value: 1 },
      },
      vertexShader: VERTEX, fragmentShader: FRAGMENT, transparent: true, depthTest: false, depthWrite: false,
    }));
    this.card.name = 'boss_in_woods';
    this.card.layers.set(LABEL_LAYER);
    this.card.renderOrder = -11; // just under the trees
    this.card.frustumCulled = false;
    this.card.userData.noShadowCaster = true;
    this.card.raycast = () => {};
    this.card.visible = false;
  }

  /** `from` is where raiders come in. The boss passes on that side of the map. */
  start(kind: RaiderKind, from: { x: number; z: number }): void {
    this.stop();
    const id = kind as EnemyKind;
    const vis = buildEnemyVisual(this.shared, { ...POSE, id: 'boss_in_woods', kind: id });
    for (const part of vis.group.children) part.visible = part === vis.group.userData.glbHolder;
    this.stage.add(vis.group);
    this.model = { kind: id, vis, tall: 0, reach: 0, middle: 0 };
    this.side = from.x < from.z ? 'left' : 'right';
    this.age = 0;
    this.walk = null;
  }

  stop(): void {
    this.card.visible = false;
    if (!this.model) return;
    this.stage.remove(this.model.vis.group);
    disposeObject3D(this.model.vis.group);
    this.model = null;
  }

  private place(along: number): [number, number] {
    const out = -woodsView.uBoardHalf.value - this.view.out;
    return this.side === 'left' ? [out, along] : [along, out];
  }

  /** How far along the side of the board a spot this far across the screen is. */
  private seenAt(across: number, camera: THREE.Camera): number {
    const half = woodsView.uBoardHalf.value;
    let along = -half - 2;
    for (; along < half + 2; along += 0.1) {
      const [x, z] = this.place(along);
      if (this.spot.set(x, 0, z).project(camera).x * (this.side === 'left' ? -1 : 1) >= across) break;
    }
    return along;
  }

  update(dt: number, time: number, still: boolean, renderer: THREE.WebGLRenderer, camera: THREE.Camera): void {
    const { model } = this;
    const holder = model?.vis.group.userData.glbHolder as THREE.Group | undefined;
    if (!model || !holder?.userData.glbRig) return; // the model is still loading
    const { group } = model.vis;
    if (!model.tall) {
      const box = new THREE.Box3().setFromObject(holder);
      model.tall = Math.max(box.max.y, 0.1);
      // The picture is square, with room for the whole length of it and a margin for the paint to run into
      const long = (box.max.z - box.min.z) * Math.cos(TURN) + (box.max.x - box.min.x) * Math.sin(TURN);
      model.reach = Math.max(model.tall, long) * 0.62;
      model.middle = (box.max.z + box.min.z) / 2;
      const eyes = new Set<THREE.Material>(model.vis.eyeMats ?? []);
      holder.traverse((o) => {
        if (o instanceof THREE.Mesh) o.material = eyes.has(o.material as THREE.Material) ? EYES : BODY;
        else if (o instanceof THREE.Sprite) o.visible = false;
      });
    }
    this.age += dt;
    const t = this.age / SECONDS;
    if (t >= 1) return this.stop();

    if (!this.walk) {
      const [, , , , , up] = camera.projectionMatrix.elements;
      this.view = up < camera.projectionMatrix.elements[0] ? PHONE : WIDE;
      this.card.material.uniforms.uSize.value = this.view.tall * 2 * model.reach / model.tall;
      this.walk = [this.seenAt(this.view.from, camera), this.seenAt(this.view.to, camera)];
    }
    const [x, z] = this.place(THREE.MathUtils.lerp(...this.walk, still ? 0.5 : t));
    const lastX = this.card.position.x, lastZ = this.card.position.z;
    this.card.position.set(x, 0, z);
    this.card.material.uniforms.uShown.value = THREE.MathUtils.smoothstep(t, 0, 0.16) * (1 - THREE.MathUtils.smoothstep(t, 0.8, 1));

    // Its feet keep up with the card: the same distance, in the model's own size
    const size = model.tall / this.view.tall;
    this.right.setFromMatrixColumn(camera.matrixWorld, 0);
    const step = this.card.visible ? ((x - lastX) * this.right.x + (z - lastZ) * this.right.z) * size : 0;
    const way = this.side === 'left' ? -1 : 1;
    group.position.x += step;
    updateEnemyVisual(model.vis, { ...POSE, id: 'boss_in_woods', kind: model.kind }, time, dt, false, way * Math.PI / 2, still);

    const { reach } = model;
    const middle = group.position.x + model.middle * way;
    this.lens.left = this.lens.bottom = -reach;
    this.lens.right = this.lens.top = reach;
    this.lens.updateProjectionMatrix();
    this.lens.position.set(middle + Math.sin(TURN) * way * 12, reach * 0.96 + 2.4, Math.cos(TURN) * 12);
    this.lens.lookAt(middle, reach * 0.96, 0);

    const target = renderer.getRenderTarget();
    const alpha = renderer.getClearAlpha();
    renderer.getClearColor(this.clearColor);
    renderer.setRenderTarget(this.picture);
    renderer.setClearColor(0x000000, 0);
    renderer.clear();
    renderer.render(this.stage, this.lens);
    renderer.setRenderTarget(target);
    renderer.setClearColor(this.clearColor, alpha);
    this.card.visible = true;
  }

  dispose(): void {
    this.stop();
    this.picture.dispose();
    this.card.geometry.dispose();
    this.card.material.dispose();
  }
}

const POSE = { pos: { x: 0, y: 0 }, path: [], pathIndex: 0, hp: 1, maxHp: 1, moveSpeed: 0, facingAngle: 0, hitFlashTimer: 0 };
