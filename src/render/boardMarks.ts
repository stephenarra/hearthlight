import { LABEL_LAYER } from './watercolorPass';
import { paper } from './hitMarks';
import { createFlatMaterial } from './shaders/basicShader';
import * as THREE from 'three';

const drawMark = {
  cursor: 'M 7 21 V 7 H 21 M 43 7 H 57 V 21 M 57 43 V 57 H 43 M 21 57 H 7 V 43',
  lamp: 'M 28 19 V 12 Q 32 6 36 12 V 19 M 19 23 H 45 L 40 48 H 24 Z M 21 52 H 43',
  temporary: 'M 32 8 V 17 M 32 47 V 56 M 8 32 H 17 M 47 32 H 56 M 32 20 L 44 32 L 32 44 L 20 32 Z',
  route: 'M 12 35 L 25 47 L 53 17',
  dark: 'M 27 17 V 10 Q 32 4 37 10 V 17 M 17 21 H 47 L 42 48 H 22 Z M 11 52 L 53 10',
  help: 'M 32 5 L 53 18 V 46 L 32 59 L 11 46 V 18 Z M 18 34 L 28 43 L 46 23',
  gate: 'M 13 16 L 32 32 L 51 16 M 13 32 L 32 48 L 51 32',
} satisfies Record<string, string>;

export type BoardMark = keyof typeof drawMark;

const MARK_COLORS: Record<BoardMark, string> = {
  cursor: '#fff3cd',
  lamp: '#f9d179',
  temporary: '#bfe5e0',
  route: '#f9d179',
  dark: '#f2d6cd',
  help: '#fff1bd',
  gate: '#ffdda2',
};

export function createBoardMark(kind: BoardMark, capacity: number, depthTest = true) {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const path = new Path2D(drawMark[kind]);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 9;
    ctx.strokeStyle = '#493629';
    ctx.stroke(path);
    ctx.lineWidth = 4.5;
    ctx.strokeStyle = MARK_COLORS[kind];
    ctx.stroke(path);
  }
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  const geometry = new THREE.PlaneGeometry(1, 1);
  const material = createFlatMaterial({
    map, transparent: true, depthTest, depthWrite: false, side: THREE.DoubleSide,
  });
  const mesh = new THREE.InstancedMesh(geometry, material, capacity);
  mesh.name = `board_mark_${kind}`;
  mesh.count = 0;
  mesh.frustumCulled = false;
  mesh.renderOrder = 36;
  mesh.raycast = () => {};
  return mesh;
}

/** The Root Brute's bear prints, left and right in turn, along the way it will walk. */
export function createFootprints(points: readonly THREE.Vector3[]): THREE.InstancedMesh {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    // Draw the cream halo for every part first so neighboring halos never cut across red pads.
    const palm = new Path2D('M 64 66 C 41 66 22 73 23 89 C 24 103 39 107 53 102 Q 64 98 75 102 C 89 107 104 103 105 89 C 106 73 87 66 64 66 Z');
    const toes: readonly [number, number, number, number, number][] = [
      [24, 55, 6.8, 8.2, -0.16],
      [44, 48, 7.0, 8.8, -0.08],
      [64, 45, 7.2, 9.0, 0],
      [84, 48, 7.0, 8.8, 0.08],
      [104, 55, 6.8, 8.2, 0.16],
    ];
    const claws = new Path2D(toes.map(([x, y, , ry, a]) => {
      const s = Math.sin(a), c = Math.cos(a);
      const x1 = x + s * (ry + 3.5), y1 = y - c * (ry + 3.5);
      const x2 = x + s * (ry + 8.0), y2 = y - c * (ry + 8.0);
      return `M ${x1.toFixed(1)} ${y1.toFixed(1)} L ${x2.toFixed(1)} ${y2.toFixed(1)}`;
    }).join(' '));
    const paint = (color: string, halo: number) => {
      ctx.fillStyle = ctx.strokeStyle = color;
      ctx.lineCap = ctx.lineJoin = 'round';
      if (halo > 0) {
        ctx.lineWidth = halo * 2;
        ctx.stroke(palm);
      }
      ctx.fill(palm);
      for (const [x, y, rx, ry, a] of toes) {
        ctx.beginPath();
        ctx.ellipse(x, y, rx + halo, ry + halo, a, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.lineWidth = 4.0 + halo * 2;
      ctx.stroke(claws);
    };
    paint('#f6ead0', 4.5);
    paint('#7a2c3a', 0);
  }
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  const at: { p: THREE.Vector3; turn: number }[] = [];
  for (let i = 0; i < points.length - 1; i++) for (const t of i === points.length - 2 ? [0.25] : [0.25, 0.75]) {
    const a = points[i], b = points[i + 1], dx = b.x - a.x, dz = b.z - a.z, n = Math.hypot(dx, dz) || 1;
    const right = at.length % 2 === 1, side = right ? 0.09 : -0.09;
    const p = a.clone().lerp(b, t);
    p.y = Math.max(a.y, b.y) + 0.06;
    p.x -= (dz / n) * side; p.z += (dx / n) * side;
    at.push({ p, turn: Math.atan2(-dx, -dz) + (right ? 0.08 : -0.08) });
  }
  const mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.38, 0.38).rotateX(-Math.PI / 2),
    createFlatMaterial({ map, transparent: true, depthTest: false, depthWrite: false }), Math.max(1, at.length));
  const m = new THREE.Matrix4();
  at.forEach(({ p, turn }, i) => mesh.setMatrixAt(i, m.makeRotationY(turn).setPosition(p)));
  mesh.count = at.length;
  mesh.frustumCulled = false;
  mesh.renderOrder = 35;
  mesh.raycast = () => {};
  return mesh;
}

const TAU = Math.PI * 2;
const portraitCache = new Map<string, HTMLImageElement>();
const portraitPending = new Map<string, Set<(img: HTMLImageElement) => void>>();

function loadPortrait(url: string, onLoad: (img: HTMLImageElement) => void): void {
  const cached = portraitCache.get(url);
  if (cached) {
    onLoad(cached);
    return;
  }
  const listeners = portraitPending.get(url);
  if (listeners) {
    listeners.add(onLoad);
    return;
  }
  const set = new Set<(img: HTMLImageElement) => void>([onLoad]);
  portraitPending.set(url, set);
  const img = new Image();
  img.decoding = 'async';
  img.onload = () => {
    portraitCache.set(url, img);
    portraitPending.delete(url);
    for (const cb of set) cb(img);
  };
  img.onerror = () => {
    portraitPending.delete(url);
  };
  img.src = url;
}

const seedNoise = (n: number) => {
  const v = Math.sin(n * 127.1 + 31.7) * 43758.5453;
  return v - Math.floor(v);
};

/** Hand-inked parchment slip with a downward pointer tail anchored at bottom center. */
function drawLedgerTag(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  tailH: number,
  fill: string,
  stroke: string,
  seed: number,
): void {
  const pad = 6;
  const r = 14;
  const top = pad;
  const bottom = h - tailH - pad;
  const left = pad;
  const right = w - pad;
  const cx = w / 2;
  const tailHalf = 11;
  const jit = (k: number) => (seedNoise(seed + k) - 0.5) * 2.4;

  ctx.save();
  ctx.beginPath();
  ctx.moveTo(left + r, top + jit(1));
  ctx.quadraticCurveTo(cx, top + jit(2), right - r, top + jit(3));
  ctx.quadraticCurveTo(right, top, right + jit(4), top + r);
  ctx.lineTo(right + jit(5), bottom - r);
  ctx.quadraticCurveTo(right, bottom, right - r, bottom + jit(6));
  ctx.lineTo(cx + tailHalf, bottom + jit(7));
  ctx.lineTo(cx, h - pad + 1);
  ctx.lineTo(cx - tailHalf, bottom + jit(8));
  ctx.lineTo(left + r, bottom + jit(9));
  ctx.quadraticCurveTo(left, bottom, left + jit(10), bottom - r);
  ctx.lineTo(left + jit(11), top + r);
  ctx.quadraticCurveTo(left, top, left + r, top + jit(1));
  ctx.closePath();

  // Crisp subtle contact shadow instead of a wide blurred halo so it holds up on bare white paper.
  ctx.shadowColor = 'rgba(52, 37, 29, 0.24)';
  ctx.shadowBlur = 4;
  ctx.shadowOffsetY = 2;
  ctx.fillStyle = fill;
  ctx.fill();

  ctx.shadowColor = 'transparent';
  ctx.lineWidth = 3.2;
  ctx.lineJoin = 'round';
  ctx.strokeStyle = stroke;
  ctx.stroke();
  ctx.restore();
}

export type MapPinKind = 'mole' | 'boss';

function drawPinFallback(ctx: CanvasRenderingContext2D, kind: MapPinKind, cx: number, cy: number, r: number, ink: string): void {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  if (kind === 'mole') {
    // Turned-earth burrow mound with a small upward notch.
    ctx.fillStyle = '#7c6248';
    ctx.beginPath();
    ctx.arc(0, r * 0.28, r * 0.56, Math.PI, 0);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = ink;
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, -r * 0.02);
    ctx.lineTo(0, -r * 0.44);
    ctx.moveTo(-r * 0.22, -r * 0.24);
    ctx.lineTo(0, -r * 0.44);
    ctx.lineTo(r * 0.22, -r * 0.24);
    ctx.stroke();
  } else {
    // Simple crowned/antlered boss mark.
    ctx.fillStyle = ink;
    ctx.beginPath();
    ctx.moveTo(-r * 0.38, r * 0.24);
    ctx.lineTo(-r * 0.42, -r * 0.24);
    ctx.lineTo(-r * 0.14, -r * 0.02);
    ctx.lineTo(0, -r * 0.38);
    ctx.lineTo(r * 0.14, -r * 0.02);
    ctx.lineTo(r * 0.42, -r * 0.24);
    ctx.lineTo(r * 0.38, r * 0.24);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

function paintPinCanvas(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  kind: MapPinKind,
  tone: 'open' | 'closed' | 'boss' | 'selected',
  img: HTMLImageElement | null,
): void {
  ctx.clearRect(0, 0, w, h);
  const cx = w / 2;
  const r = 33;
  const cy = 42;
  const [fill, ring, ink] = {
    open: ['#fbf0d5', '#3d2a1c', '#3d2a1c'],
    closed: ['#f3eadb', '#5a4635', '#4a3a2c'],
    boss: ['#7a2c3a', '#fbeedd', '#fbeedd'],
    selected: ['#f0be60', '#3d2a1c', '#3d2a1c'],
  }[tone];

  ctx.save();
  // Soft tight contact shadow on the tip.
  ctx.fillStyle = 'rgba(52, 37, 29, 0.25)';
  ctx.beginPath();
  ctx.ellipse(cx, h - 7, 10, 4, 0, 0, TAU);
  ctx.fill();

  // Teardrop pin silhouette: circular head + tapered pointer down to ground anchor.
  ctx.beginPath();
  ctx.arc(cx, cy, r, Math.PI * 0.22, Math.PI * 0.78, true);
  ctx.lineTo(cx, h - 7);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.lineWidth = 4;
  ctx.lineJoin = 'round';
  ctx.strokeStyle = ring;
  ctx.stroke();

  // Inner circular medallion clipped for portrait art.
  const ir = r - 6;
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, ir, 0, TAU);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.clip();
  if (img) {
    const scale = Math.max((ir * 2) / img.naturalWidth, (ir * 2) / img.naturalHeight);
    const dw = img.naturalWidth * scale;
    const dh = img.naturalHeight * scale;
    ctx.drawImage(img, cx - dw / 2, cy - dh / 2, dw, dh);
  } else {
    drawPinFallback(ctx, kind, cx, cy, ir, ink);
  }
  ctx.restore();

  // Crisp inner ink rim framing the portrait.
  ctx.beginPath();
  ctx.arc(cx, cy, ir, 0, TAU);
  ctx.lineWidth = 2.4;
  ctx.strokeStyle = ring;
  ctx.stroke();

  // Small upward emerge badge on Mole pins so "comes up here" reads without prose.
  if (kind === 'mole') {
    const bx = cx + r - 6;
    const by = cy - r + 10;
    ctx.beginPath();
    ctx.arc(bx, by, 12, 0, TAU);
    ctx.fillStyle = '#fbf0d5';
    ctx.fill();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = '#3d2a1c';
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(bx, by + 5.5);
    ctx.lineTo(bx, by - 5.5);
    ctx.moveTo(bx - 4.5, by - 1);
    ctx.lineTo(bx, by - 5.5);
    ctx.lineTo(bx + 4.5, by - 1);
    ctx.lineWidth = 2.6;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = '#7a2c3a';
    ctx.stroke();
  }
  ctx.restore();
}

/** Crisp ink-rimmed atlas pin anchored by its tip (`center.y = 0`) right above a board landmark. */
export function createMapPin(
  kind: MapPinKind,
  tone: 'open' | 'closed' | 'boss' | 'selected',
  portraitUrl?: string,
) {
  const canvas = document.createElement('canvas');
  const w = 96;
  const h = 108;
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  paintPinCanvas(ctx, w, h, kind, tone, null);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  if (portraitUrl) {
    loadPortrait(portraitUrl, (img) => {
      paintPinCanvas(ctx, w, h, kind, tone, img);
      map.needsUpdate = true;
    });
  }
  const sprite = new THREE.Sprite(
    new THREE.SpriteMaterial({ map, transparent: true, depthTest: false, depthWrite: false, toneMapped: false, fog: false }),
  );
  sprite.center.set(0.5, 0);
  sprite.scale.set((0.5 * w) / h, 0.5, 1);
  sprite.userData.aspect = w / h;
  sprite.userData.tall = 1;
  sprite.userData.isPin = true;
  sprite.renderOrder = 37;
  sprite.layers.set(LABEL_LAYER);
  sprite.raycast = () => {};
  return sprite;
}

/** Inked parchment tag with a short pointer tail anchored at its tip (`center.y = 0`). */
export function createPathLabel(text: string, tone: 'open' | 'closed' | 'boss' | 'selected', note = '') {
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d')!;
  const font = '700 44px Caveat, Georgia, serif';
  ctx.font = font;
  const small = '600 34px Caveat, Georgia, serif', wide = ctx.measureText(text).width;
  ctx.font = small;
  const w = Math.ceil(Math.max(wide, note ? ctx.measureText(note).width : 0)) + 48;
  const tailH = 14;
  const bodyH = note ? 104 : 62;
  const h = bodyH + tailH;
  canvas.width = w;
  canvas.height = h;
  const [fill, ink, border] = {
    open: ['#fbf2dc', '#2e1d12', '#5b3f28'],
    closed: ['#f5ecdc', '#433325', '#6b533e'],
    boss: ['#7a2c3a', '#fbeedd', '#fbeedd'],
    selected: ['#f0be60', '#3d2a1c', '#3d2a1c'],
  }[tone];
  drawLedgerTag(ctx, w, h, tailH, fill, border, text.length);
  ctx.font = font;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = ink;
  ctx.fillText(text, w / 2, note ? 34 : bodyH / 2 + 1);
  if (note) { ctx.font = small; ctx.fillText(note, w / 2, 72); }
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map, transparent: true, depthTest: false, depthWrite: false, toneMapped: false, fog: false }));
  sprite.center.set(0.5, 0);
  sprite.scale.set((0.46 * w) / h, 0.46, 1);
  sprite.userData.aspect = w / h;
  sprite.userData.tall = h / 76;
  sprite.userData.isPin = false;
  sprite.renderOrder = 37;
  sprite.layers.set(LABEL_LAYER);
  sprite.raycast = () => {};
  return sprite;
}
