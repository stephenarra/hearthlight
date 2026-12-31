import * as THREE from 'three';
import type { WeaveFall, WeaveHit } from '../game/weave';
import { drawEnemyGlyph } from './enemyGlyphs';
import { LABEL_LAYER } from './watercolorPass';

const INK = '#2e1d12';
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

/** The hits a raider takes on one tile, in order. Small and pale means half damage. */
export function createHitPips(hits: readonly WeaveHit[]): THREE.Sprite {
  const step = 42;
  const canvas = document.createElement('canvas');
  canvas.width = hits.length * step + 26;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  paper(ctx, canvas.width, canvas.height, 'rgba(251, 240, 213, 0.84)', hits.length);
  hits.forEach((h, i) => {
    const x = 13 + step * (i + 0.5);
    const r = h.half ? 9.5 : 16;
    if (h.kind === 'bramble') {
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
    } else if (h.kind === 'lantern') {
      // A spark: a flame-shaped lick with a pale heart
      dab(ctx, x, 37, r * 0.80, r * 0.78, '#d9552b', '#7e2614', i + 4, h.half ? 0.62 : 1);
      dab(ctx, x + r * 0.10, 35 - r * 0.66, r * 0.36, r * 0.62, '#d9552b', '#7e2614', i + 6, h.half ? 0.62 : 1);
      dab(ctx, x, 40, r * 0.36, r * 0.40, '#ffd98a', '#f0a23c', i + 8, h.half ? 0.62 : 1);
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
  });
  return toSprite(canvas);
}

/** Which raiders stop here tonight, or which ones reach the Fire, in words. */
export function createFallTag(falls: readonly WeaveFall[], safe: boolean): THREE.Sprite {
  const cell = 104;
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(falls.length * cell, safe ? 122 : 178) + 28;
  canvas.height = 116;
  const ctx = canvas.getContext('2d')!;
  paper(ctx, canvas.width, canvas.height, safe ? 'rgba(251, 240, 213, 0.94)' : 'rgba(255, 241, 222, 0.97)', falls.length + 7);
  ctx.textBaseline = 'middle';
  const left = (canvas.width - falls.length * cell) / 2;
  ctx.fillStyle = safe ? INK : '#8f4527';
  ctx.font = '700 34px Fraunces, Georgia, serif';
  falls.forEach((f, i) => {
    drawEnemyGlyph(ctx, f.kind, left + cell * i + 32, 40, 52);
    ctx.fillText(`×${f.count}`, left + cell * i + 60, 42);
  });
  ctx.textAlign = 'center';
  ctx.font = '700 27px Fraunces, Georgia, serif';
  ctx.fillText(safe ? 'stopped' : 'get through', canvas.width / 2, 86);
  const tag = toSprite(canvas);
  if (safe) tag.center.set(0.5, 0);
  return tag;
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
    // A molehill: a heap of turned earth with a few crumbs.
    dab(ctx, 128, 146, 72, 40, '#7a5636', '#3f2917', 21, 0.92);
    dab(ctx, 124, 122, 46, 32, '#94693f', '#4d331d', 25, 0.95);
    ctx.fillStyle = '#4d331d';
    for (let i = 0; i < 9; i++) {
      const a = wobble(i + 110) * TAU;
      blob(ctx, 128 + Math.cos(a) * 88, 146 + Math.sin(a) * 52, 4 + wobble(i + 120) * 6, 3 + wobble(i + 130) * 5, i, 0.2);
      ctx.globalAlpha = 0.7;
      ctx.fill();
    }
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

export function createInkMark(kind: InkMark, seed = 0): THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial> {
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ map: inkTexture(kind), transparent: true, depthWrite: false, toneMapped: false, fog: false }),
  );
  mesh.material.userData.sharedTexture = true;
  mesh.renderOrder = 5;
  mesh.raycast = () => {};
  return mesh;
}
