import * as THREE from 'three';
import { createFlatMaterial } from './shaders/basicShader';
import type { Hit } from '../game/rules';
import { LABEL_LAYER } from './watercolorPass';

const TAU = Math.PI * 2;

/** Small fixed-seed noise, so a mark keeps its shape every time it is redrawn. */
const wobble = (n: number) => { const v = Math.sin(n * 127.1 + 11.7) * 43758.5453; return v - Math.floor(v); };

/** A closed brush shape: never a clean circle. */
function blob(ctx: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number, seed: number, rough = 0.1): void {
  const p = [wobble(seed) * TAU, wobble(seed + 1) * TAU, wobble(seed + 2) * TAU];
  ctx.beginPath();
  for (let i = 0; i <= 48; i++) {
    const a = (i / 48) * TAU;
    const k = 1 + rough * (Math.sin(2 * a + p[0]) + 0.7 * Math.sin(3 * a + p[1]) + 0.4 * Math.sin(7 * a + p[2]));
    ctx[i ? 'lineTo' : 'moveTo'](x + Math.cos(a) * rx * k, y + Math.sin(a) * ry * k);
  }
  ctx.closePath();
}

/** A dab of pigment that dried with a darker rim. */
function dab(ctx: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number, color: string, rim: string, seed: number, alpha = 1): void {
  ctx.save();
  blob(ctx, x, y, rx, ry, seed, 0.07);
  ctx.globalAlpha = alpha;
  ctx.fillStyle = color;
  ctx.fill();
  ctx.clip();
  ctx.strokeStyle = rim;
  for (const [w, a] of [[0.55, 0.22], [0.26, 0.45]] as const) {
    ctx.lineWidth = Math.min(rx, ry) * w;
    ctx.globalAlpha = alpha * a;
    ctx.stroke();
  }
  ctx.restore();
}

/** Bare paper left around a mark, with a soft torn edge. */
export function paper(ctx: CanvasRenderingContext2D, w: number, h: number, color: string, seed: number): void {
  ctx.save();
  const pad = 12;
  const edge = (t: number, k: number) => (wobble(seed + k + Math.round(t * 9)) - 0.5) * 5;
  ctx.beginPath();
  for (let i = 0; i <= 9; i++) ctx.lineTo(pad + (w - pad * 2) * (i / 9), pad + edge(i / 9, 0));
  for (let i = 1; i <= 3; i++) ctx.lineTo(w - pad + edge(i / 3, 20), pad + (h - pad * 2) * (i / 3));
  for (let i = 1; i <= 9; i++) ctx.lineTo(w - pad - (w - pad * 2) * (i / 9), h - pad + edge(i / 9, 40));
  ctx.closePath();
  ctx.lineJoin = 'round';
  ctx.shadowColor = color;
  ctx.shadowBlur = 12;
  ctx.fillStyle = color;
  ctx.fill();
  ctx.restore();
}

function toSprite(canvas: HTMLCanvasElement): THREE.Sprite {
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map, transparent: true, depthTest: false, depthWrite: false, toneMapped: false, fog: false }));
  sprite.userData.aspect = canvas.width / canvas.height;
  sprite.renderOrder = 38;
  sprite.layers.set(LABEL_LAYER);
  sprite.raycast = () => {};
  return sprite;
}

/** The hits a raider takes on one tile, in order. Small and pale means half damage. `numbered` writes the damage beside each. */
export function createHitPips(hits: readonly Hit[], numbered = false): THREE.Sprite {
  const step = numbered ? 84 : 42;
  const canvas = document.createElement('canvas');
  canvas.width = hits.length * step + 26;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  paper(ctx, canvas.width, canvas.height, 'rgba(251, 240, 213, 0.84)', hits.length);
  hits.forEach((h, i) => {
    const x = 13 + step * i + 21;
    if (numbered) {
      ctx.font = '700 40px Caveat, Georgia, serif';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#3d2413';
      ctx.fillText(String(h.damage), x + 21, 33);
    }
    const r = h.half ? 9.5 : 16;
    if (h.kind === 'thorn') {
      // A cane with three thorns.
      ctx.save();
      ctx.strokeStyle = ctx.fillStyle = '#8c3a32';
      ctx.lineCap = 'round';
      ctx.lineWidth = 5;
      ctx.beginPath(); ctx.moveTo(x - 15, 44); ctx.quadraticCurveTo(x - 2, 14, x + 15, 30); ctx.stroke();
      for (const [tx, ty, a] of [[-9, 32, -2.5], [0, 23, -1.5], [9, 25, -0.9]]) {
        ctx.beginPath();
        ctx.moveTo(x + tx - Math.sin(a) * 4, ty + Math.cos(a) * 4);
        ctx.lineTo(x + tx + Math.cos(a) * 12, ty + Math.sin(a) * 12);
        ctx.lineTo(x + tx + Math.sin(a) * 4, ty - Math.cos(a) * 4);
        ctx.fill();
      }
      ctx.restore();
    } else if (h.kind === 'acorn') {
      dab(ctx, x, 34, r * 0.86, r, '#a5623a', '#5b2d17', i + 3, h.half ? 0.62 : 1);
      dab(ctx, x, 34 - r * 0.62, r * 0.98, r * 0.42, '#6f4a2c', '#3d2413', i + 9, h.half ? 0.62 : 1);
    } else {
      dab(ctx, x, 32, r * 1.08, r, '#f0b52c', '#b06f12', i + 5, h.half ? 0.62 : 1);
      ctx.save();
      ctx.globalAlpha = h.half ? 0.4 : 0.75;
      ctx.strokeStyle = '#6b4313';
      ctx.lineCap = 'round';
      ctx.lineWidth = r * 0.2;
      for (const k of [-0.3, 0.25]) {
        ctx.beginPath();
        ctx.moveTo(x + r * k, 32 - r * 0.55);
        ctx.quadraticCurveTo(x + r * (k + 0.16), 32, x + r * k, 32 + r * 0.55);
        ctx.stroke();
      }
      ctx.restore();
    }
    if (h.half) {
      // Tiny cream badge stamped over the corner so repeat-tower half damage reads at a glance.
      const bx = x + 10;
      const by = 22;
      ctx.save();
      ctx.beginPath();
      ctx.arc(bx, by, 9.5, 0, TAU);
      ctx.fillStyle = '#fbf0d5';
      ctx.fill();
      ctx.strokeStyle = '#5b2d17';
      ctx.lineWidth = 1.8;
      ctx.stroke();
      ctx.font = '700 14px Georgia, serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#3d2413';
      ctx.fillText('½', bx, by + 0.5);
      ctx.restore();
    }
  });
  return toSprite(canvas);
}

export type InkMark = 'grip' | 'hill';

const inkTextures = new Map<InkMark, THREE.Texture>();

/** Flat marks painted onto the ground itself, so the paper grain and brushwork run through them. */
function inkTexture(kind: InkMark): THREE.Texture {
  const known = inkTextures.get(kind);
  if (known) return known;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.lineCap = 'round';
  if (kind === 'hill') {
    // Turned-earth mole mound with a darker rim and shallow burrow opening so it reads clearly on bare paper too.
    const clods: readonly [number, number, number, number][] = [
      [128, 152, 62, 27],
      [92, 148, 28, 19],
      [166, 150, 26, 18],
      [122, 122, 43, 25],
      [148, 132, 23, 17],
      [104, 127, 19, 13],
    ];
    clods.forEach(([x, y, rx, ry], i) => {
      dab(ctx, x, y, rx, ry, i % 2 ? '#988570' : '#85705b', '#433325', 21 + i * 4, 0.96);
      ctx.save();
      blob(ctx, x, y, rx, ry, 21 + i * 4, 0.07);
      ctx.strokeStyle = '#4a3829';
      ctx.lineWidth = 4;
      ctx.globalAlpha = 0.72;
      ctx.stroke();
      ctx.restore();
    });
    // Dark burrow dip on the top face.
    ctx.save();
    blob(ctx, 128, 134, 22, 11, 51, 0.08);
    ctx.fillStyle = '#33251b';
    ctx.globalAlpha = 0.85;
    ctx.fill();
    ctx.restore();
  } else {
    // A loose brushed ring with a curl: take hold of the path here.
    ctx.strokeStyle = '#fff6de';
    ctx.lineWidth = 30;
    ctx.globalAlpha = 0.9;
    ctx.beginPath(); ctx.arc(128, 128, 78, 0.5, 5.7); ctx.stroke();
    ctx.strokeStyle = '#4b5262';
    ctx.lineWidth = 14;
    ctx.globalAlpha = 1;
    ctx.beginPath(); ctx.arc(128, 128, 78, 0.5, 5.7); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(158, 78); ctx.lineTo(194, 85); ctx.lineTo(202, 46); ctx.stroke();
  }
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  inkTextures.set(kind, map);
  return map;
}

export function createInkMark(kind: InkMark, seed = 0): THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial> {
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
    createFlatMaterial({ map: inkTexture(kind), transparent: true, depthWrite: false }),
  );
  mesh.material.userData.sharedTexture = true;
  mesh.renderOrder = 5;
  mesh.raycast = () => {};
  return mesh;
}
