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

/** The Root Brute's big rooty footprints, left and right in turn, along the way it will walk. */
export function createFootprints(points: readonly THREE.Vector3[]): THREE.InstancedMesh {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const foot = new Path2D('M 64 118 C 38 118 34 84 42 66 C 48 52 80 52 86 66 C 94 84 90 118 64 118 Z M 40 54 Q 24 40 22 18 M 64 46 V 10 M 88 54 Q 104 40 106 18');
    ctx.lineCap = ctx.lineJoin = 'round';
    for (const [width, color] of [[26, '#f6ead0'], [14, '#7a2c3a']] as const) {
      ctx.lineWidth = width; ctx.strokeStyle = ctx.fillStyle = color;
      ctx.stroke(foot);
    }
    ctx.fill(new Path2D('M 64 118 C 38 118 34 84 42 66 C 48 52 80 52 86 66 C 94 84 90 118 64 118 Z'));
  }
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  const at: { p: THREE.Vector3; turn: number }[] = [];
  for (let i = 0; i < points.length - 1; i++) for (const t of i === points.length - 2 ? [0.25] : [0.25, 0.75]) {
    const a = points[i], b = points[i + 1], dx = b.x - a.x, dz = b.z - a.z, n = Math.hypot(dx, dz) || 1, side = at.length % 2 ? 0.15 : -0.15;
    const p = a.clone().lerp(b, t);
    p.y = Math.max(a.y, b.y) + 0.06;
    p.x -= (dz / n) * side; p.z += (dx / n) * side;
    at.push({ p, turn: Math.atan2(-dx, -dz) });
  }
  const mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.56, 0.56).rotateX(-Math.PI / 2),
    createFlatMaterial({ map, transparent: true, depthTest: false, depthWrite: false }), Math.max(1, at.length));
  const m = new THREE.Matrix4();
  at.forEach(({ p, turn }, i) => mesh.setMatrixAt(i, m.makeRotationY(turn).setPosition(p)));
  mesh.count = at.length;
  mesh.frustumCulled = false;
  mesh.renderOrder = 35;
  mesh.raycast = () => {};
  return mesh;
}

/** Parchment tag naming a path above its archway, with a second, smaller line if there is more to say. */
export function createPathLabel(text: string, tone: 'open' | 'closed' | 'boss' | 'selected', note = '') {
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d')!;
  const font = '700 46px Caveat, Georgia, serif';
  ctx.font = font;
  const small = '600 38px Caveat, Georgia, serif', wide = ctx.measureText(text).width;
  ctx.font = small;
  const w = Math.ceil(Math.max(wide, note ? ctx.measureText(note).width : 0)) + 56;
  const h = note ? 116 : 72;
  canvas.width = w;
  canvas.height = h;
  const [fill, ink] = {
    open: ['rgba(251, 240, 213, 0.9)', '#2e1d12'],
    closed: ['#f3eadb', '#4a3a2c'],
    boss: ['rgba(122, 44, 58, 0.96)', '#fbeedd'],
    selected: ['rgba(240, 190, 96, 0.98)', '#3d2a1c'],
  }[tone];
  paper(ctx, w, h, fill, text.length);
  ctx.font = font;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = ink;
  ctx.fillText(text, w / 2, note ? 40 : h / 2 + 2);
  if (note) { ctx.font = small; ctx.fillText(note, w / 2, 80); }
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map, transparent: true, depthTest: false, depthWrite: false, toneMapped: false, fog: false }));
  sprite.scale.set((0.46 * w) / h, 0.46, 1);
  sprite.userData.aspect = w / h;
  sprite.userData.tall = h / 72;
  sprite.renderOrder = 37;
  sprite.layers.set(LABEL_LAYER);
  sprite.raycast = () => {};
  return sprite;
}
