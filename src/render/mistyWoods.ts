import * as THREE from 'three';
import { LABEL_LAYER } from './watercolorPass';
import type { PainterlyUniforms } from './shaders/painterlyShader';

/**
 * The wood around the clearing: loose wet washes in the shape of trees, paler with distance and lost in
 * mist at the foot. They are flat and laid over the finished page, and stop wherever the board begins.
 * Winning a run paints them in.
 */
const CELLS = 8;
const CELL_W = 256;
const CELL_H = 384;

/** Set by the post-process pipeline each frame. */
export const woodsView = {
  uDepth: { value: null as THREE.Texture | null },
  uScreen: { value: new THREE.Vector2(1, 1) },
  uNearFar: { value: new THREE.Vector2(0.5, 140) },
  uBoardHalf: { value: 6 },
  /** How far past the board the painting has spread, in world units. */
  uSpread: { value: 0 },
};

type Rng = () => number;

function makeRng(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

let treeSheet: THREE.Texture | null = null;

/** Eight trees. Red is the first wash, blue the second one over it, green the trunk. The shader gives them wet edges. */
function paintTrees(): THREE.Texture {
  const canvas = document.createElement('canvas');
  canvas.width = CELL_W * CELLS;
  canvas.height = CELL_H;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.globalCompositeOperation = 'lighter';
  ctx.lineCap = 'round';
  const rng = makeRng(4417);

  const dab = (x: number, y: number, rx: number, ry: number, turn: number, wash: 'r' | 'b', strength: number) => {
    const c = wash === 'r' ? '255,0,0' : '0,0,255';
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(turn);
    ctx.scale(rx, ry);
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
    g.addColorStop(0, `rgba(${c},${strength})`);
    g.addColorStop(0.55, `rgba(${c},${strength * 0.62})`);
    g.addColorStop(1, `rgba(${c},0)`);
    ctx.fillStyle = g;
    ctx.fillRect(-1, -1, 2, 2);
    ctx.restore();
  };
  const limb = (x0: number, y0: number, x1: number, y1: number, w0: number, w1: number, bend: number) => {
    for (let i = 0; i <= 24; i++) {
      const t = i / 24;
      const x = x0 + (x1 - x0) * t + Math.sin(t * Math.PI) * bend;
      const y = y0 + (y1 - y0) * t;
      const r = Math.max(1.5, w0 + (w1 - w0) * t);
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, 'rgba(0,255,0,0.5)');
      g.addColorStop(1, 'rgba(0,255,0,0)');
      ctx.fillStyle = g;
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }
  };

  const fir = (cx: number, slim: number) => {
    const top = 22 + rng() * 26;
    const foot = CELL_H - 24;
    limb(cx, foot, cx, top + 30, 9, 2, (rng() - 0.5) * 8);
    dab(cx, top + 14, 9, 26, 0, 'r', 0.9);
    const tiers = 11;
    for (let i = 0; i < tiers; i++) {
      const t = (i + 0.6) / tiers;
      const y = top + t * (foot - top) * 0.90;
      const half = (10 + 104 * Math.pow(t, 0.85)) * slim * (0.66 + rng() * 0.60);
      for (const side of [-1, 1]) {
        // Boughs droop, and now and then one is missing
        if (i > 2 && rng() < 0.16) continue;
        const reach = 0.75 + rng() * 0.5;
        dab(cx + side * half * 0.46 * reach, y + half * 0.12 * reach, half * 0.64 * reach, 16 + t * 12, side * (0.26 + rng() * 0.22), 'r', 0.72);
      }
      dab(cx, y, half * 0.42, 24, 0, 'r', 0.6);
      dab(cx + half * 0.22, y + 8, half * 0.50, 26, 0.3, 'b', 0.42);
    }
  };
  const broad = (cx: number, airy: boolean) => {
    const foot = CELL_H - 22;
    const crown = airy ? 128 : 142;
    const lean = (rng() - 0.5) * 30;
    limb(cx, foot, cx + lean, crown, airy ? 8 : 15, 4, (rng() - 0.5) * 20);
    for (let i = 0; i < 5; i++) {
      const a = -Math.PI / 2 + (i - 2) * 0.48 + (rng() - 0.5) * 0.2;
      const from = crown + 76 - i * 8;
      limb(cx + lean * 0.5, from, cx + lean + Math.cos(a) * 84, crown + 24 + Math.sin(a) * 80, airy ? 4.5 : 7, 2, (rng() - 0.5) * 14);
    }
    // A lopsided crown built from the top down; every row of leaf overlaps the last
    const rows = airy ? 8 : 6;
    const tall = airy ? 210 : 158;
    for (let k = 0; k < rows; k++) {
      const t = (k + 0.5) / rows;
      const y = crown - (airy ? 88 : 74) + t * tall;
      const half = Math.sin(Math.PI * (0.08 + 0.84 * t)) * (airy ? 38 : 60) * (0.78 + rng() * 0.40);
      const mid = cx + lean * (1 - t * 0.5) + (rng() - 0.5) * (airy ? 14 : 24);
      for (let i = 0; i < 5; i++) {
        const x = mid + ((i - 2) / 2) * half * (0.75 + rng() * 0.3);
        const r = (airy ? 16 : 22) * (0.75 + rng() * 0.55);
        dab(x, y + (rng() - 0.5) * 18, r * 1.3, r, (rng() - 0.5) * 0.9, 'r', 0.62);
      }
      dab(mid + half * 0.25, y + 12, half * 0.75, 20, 0.12, 'b', 0.42);
    }
  };
  for (let i = 0; i < CELLS; i++) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(i * CELL_W + 2, 2, CELL_W - 4, CELL_H - 4);
    ctx.clip();
    const cx = (i + 0.5) * CELL_W;
    if (i < 5) fir(cx, 0.70 + i * 0.11);
    else broad(cx, i > 6);
    ctx.restore();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.NoColorSpace;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  return tex;
}

const VERTEX = /* glsl */ `
attribute vec4 aTree;   // cell, luck, distance into the wood, has eyes
varying vec2 vAt;
varying vec4 vTree;
varying vec3 vWorld;
varying float vViewZ;
varying float vFoot;    // how far this tree stands from the middle of the board
void main() {
  vec3 foot = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
  float size = length(instanceMatrix[1].xyz);
  vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
  vec3 up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
  float flip = aTree.y > 0.5 ? 1.0 : -1.0;
  vWorld = foot + right * position.x * size * flip + up * position.y * size;
  vAt = uv;
  vTree = aTree;
  vFoot = max(abs(foot.x), abs(foot.z));
  vec4 view = viewMatrix * vec4(vWorld, 1.0);
  vViewZ = -view.z;
  gl_Position = projectionMatrix * view;
}
`;

const FRAGMENT = /* glsl */ `
uniform sampler2D uTrees;
uniform sampler2D uParchmentGrain;
uniform sampler2D uDepth;
uniform vec2 uScreen;
uniform vec2 uNearFar;
uniform float uBoardHalf;
uniform float uSpread;
uniform float uNightFactor;
uniform float uTime;
varying vec2 vAt;
varying vec4 vTree;
varying vec3 vWorld;
varying float vViewZ;
varying float vFoot;

#define DAY 0.34     // how strong the woods are by day
#define NIGHT 0.50   // and at night

void main() {
  // What the page shows behind this spot. The board and everything standing on it stays clear.
  float z = texture2D(uDepth, gl_FragCoord.xy / uScreen).r * 2.0 - 1.0;
  float behind = (2.0 * uNearFar.x * uNearFar.y) / (uNearFar.y + uNearFar.x - z * (uNearFar.y - uNearFar.x));
  vec3 page = cameraPosition + (vWorld - cameraPosition) * (behind / vViewZ);
  vec4 coast = texture2D(uParchmentGrain, page.xz * 0.11 + 0.23);
  float past = length(max(abs(page.xz) - (uBoardHalf - 1.3), 0.0)) - 1.3;
  float clear_ = smoothstep(0.35, 1.5, past + (coast.b - 0.5) * 0.9);
  if (clear_ < 0.004) discard;

  float luck = vTree.y;
  vec4 wet = texture2D(uParchmentGrain, vAt * vec2(0.30, 0.45) + luck * 7.0);
  vec4 tooth = texture2D(uParchmentGrain, vAt * vec2(0.9, 1.35) + luck * 3.0);
  vec4 bleed = texture2D(uParchmentGrain, vAt * vec2(0.62, 0.93) + luck * 5.0);
  vec2 drift = (vec2(wet.b, wet.a) - 0.5) * vec2(0.14, 0.09) + (vec2(bleed.a, bleed.b) - 0.5) * vec2(0.09, 0.06) + (tooth.ba - 0.5) * 0.02;
  // Every wash runs out before the edge of its card
  vec2 open = smoothstep(vec2(0.0), vec2(0.16, 0.05), vAt) * smoothstep(vec2(0.0), vec2(0.16, 0.05), 1.0 - vAt);
  vec2 at = clamp(vAt + drift, vec2(0.012), vec2(0.988));
  vec3 t = texture2D(uTrees, vec2((vTree.x + at.x) / ${CELLS}.0, at.y)).rgb * open.x * open.y;

  // Near trees dried with an edge. Far ones were painted into wet paper.
  float far_ = vTree.z;
  float soft = mix(0.10, 0.55, clamp(far_ + (wet.a - 0.5) * 0.9, 0.0, 1.0));
  float field = t.r + (tooth.b - 0.5) * 0.22 * open.x * open.y;
  float first = smoothstep(0.24, 0.24 + soft, field);
  float second = smoothstep(0.22, 0.34 + soft, t.b + (bleed.b - 0.5) * 0.7) * first;
  float lipAt = (field - 0.29) / 0.05;
  float lip = exp(-lipAt * lipAt) * (1.0 - smoothstep(0.12, 0.35, soft)) * smoothstep(0.40, 0.60, wet.a);
  float trunk = smoothstep(0.30, 0.62, t.g) * (1.0 - 0.55 * first);
  // Mist lies between the trunks
  float mist = smoothstep(0.04, 0.62, vAt.y + (wet.b - 0.5) * 0.30);
  float wash = first * (0.42 + 0.50 * wet.b) + second * 0.30 + lip * 0.30;
  float a = wash * mist + trunk * 0.50 * mix(mist, 1.0, 0.35) * smoothstep(0.03, 0.16, vAt.y);
  a *= 1.0 - (0.84 - tooth.r) * 1.6;
  a *= mix(1.0, 0.50, far_) * clear_;

  // Grey moss in one place, faded plum brown in another
  vec3 day = mix(vec3(0.41, 0.48, 0.40), vec3(0.51, 0.43, 0.44), smoothstep(0.35, 0.70, luck + (wet.b - 0.5) * 0.6));
  vec3 night = mix(vec3(0.10, 0.125, 0.20), vec3(0.14, 0.12, 0.22), luck);
  vec3 tint = mix(day, night, uNightFactor);
  float strength = mix(DAY, NIGHT, uNightFactor);

  // A won run reaches them one by one
  float won = smoothstep(0.0, 1.6, uSpread - (vFoot - uBoardHalf) + (wet.b - 0.5) * 1.5) * step(0.01, uSpread);
  vec3 leaf = mix(vec3(0.37, 0.50, 0.25), vec3(0.72, 0.52, 0.20), smoothstep(0.66, 0.90, luck + (wet.a - 0.5) * 0.4));
  leaf = mix(leaf * 1.12, leaf * 0.80, second);
  leaf = mix(leaf, vec3(0.40, 0.29, 0.20), trunk * (1.0 - first));
  tint = mix(tint, leaf, won);
  strength = mix(strength, 0.92, won);
  a = clamp(a * strength, 0.0, 0.95);

  // Someone is home at night. They blink now and then, and are sometimes out.
  if (vTree.w > 0.5 && uNightFactor > 0.5) {
    vec2 face = (vAt - vec2(0.5, 0.42)) * vec2(1.0, 1.5);
    vec2 eye = vec2(abs(face.x) - 0.042, face.y) / vec2(0.024, 0.028);
    float clock = uTime * 0.23 + luck * 40.0;
    float lid = smoothstep(0.0, 0.012, abs(fract(clock) - 0.5));
    float home = smoothstep(-0.25, 0.05, sin(clock * 0.61)) * (uNightFactor * 2.0 - 1.0) * (1.0 - won);
    eye.y /= max(lid, 0.05);
    float glow = (1.0 - smoothstep(0.75, 1.1, length(eye))) * home * clear_;
    glow *= 1.0 - 0.7 * (1.0 - smoothstep(0.10, 0.32, length(eye * vec2(1.6, 0.7))));
    tint = mix(tint, vec3(0.96, 0.78, 0.36), glow);
    a = mix(a, 0.85, glow);
  }
  gl_FragColor = vec4(tint, a);
}
`;

/** Stands trees all round the board, thin at the edge of the clearing and thicker behind. */
export function buildMistyWoods(
  shared: PainterlyUniforms,
  boardHalf: number,
  height: (x: number, z: number) => number,
  blocked: (x: number, z: number) => boolean,
): THREE.InstancedMesh {
  const rng = makeRng(90210);
  const spots: { x: number; z: number; size: number; far: number }[] = [];
  for (let tries = 0; tries < 1600 && spots.length < 130; tries++) {
    const x = (rng() * 2 - 1) * (boardHalf + 10);
    const z = (rng() * 2 - 1) * (boardHalf + 10);
    const out = Math.max(Math.abs(x), Math.abs(z)) - boardHalf;
    if (out < 1.3 || blocked(x, z)) continue;
    // The camera looks from +x +z: trees on that side stand back, so their crowns stay off the board
    if (x + z > boardHalf && out < 3.2) continue;
    const far = Math.min(1, (out - 1.3) / 7);
    if (spots.some((s) => Math.hypot(s.x - x, s.z - z) < 1.05 + far * 0.35)) continue;
    spots.push({ x, z, size: 2.5 + far * 1.7 + rng() * 1.4, far });
  }
  // Furthest first, so nearer washes dry on top
  spots.sort((a, b) => a.x + a.z - b.x - b.z);

  const card = new THREE.PlaneGeometry(CELL_W / CELL_H, 1);
  card.translate(0, 0.5, 0);
  const tree = new Float32Array(spots.length * 4);
  const material = new THREE.ShaderMaterial({
    uniforms: {
      ...woodsView,
      uTrees: { value: treeSheet ??= paintTrees() },
      uParchmentGrain: shared.uParchmentGrain,
      uNightFactor: shared.uNightFactor,
      uTime: shared.uTime,
    },
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const mesh = new THREE.InstancedMesh(card, material, spots.length);
  const m = new THREE.Matrix4();
  spots.forEach(({ x, z, size, far }, i) => {
    m.makeScale(size, size, size).setPosition(x, height(x, z) - 0.1, z);
    mesh.setMatrixAt(i, m);
    tree.set([Math.floor(rng() * CELLS), rng(), far, far < 0.7 && rng() < 0.28 ? 1 : 0], i * 4);
  });
  card.setAttribute('aTree', new THREE.InstancedBufferAttribute(tree, 4));
  mesh.name = 'misty_woods';
  mesh.layers.set(LABEL_LAYER);
  mesh.renderOrder = -10;
  mesh.frustumCulled = false;
  mesh.userData.noShadowCaster = true;
  mesh.raycast = () => {};
  return mesh;
}
