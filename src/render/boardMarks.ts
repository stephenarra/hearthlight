import { LABEL_LAYER } from './watercolorPass';
import * as THREE from 'three';

const drawMark = {
  cursor: 'M 7 21 V 7 H 21 M 43 7 H 57 V 21 M 57 43 V 57 H 43 M 21 57 H 7 V 43',
  lamp: 'M 28 19 V 12 Q 32 6 36 12 V 19 M 19 23 H 45 L 40 48 H 24 Z M 21 52 H 43',
  temporary: 'M 32 8 V 17 M 32 47 V 56 M 8 32 H 17 M 47 32 H 56 M 32 20 L 44 32 L 32 44 L 20 32 Z',
  route: 'M 12 35 L 25 47 L 53 17',
  dark: 'M 27 17 V 10 Q 32 4 37 10 V 17 M 17 21 H 47 L 42 48 H 22 Z M 11 52 L 53 10',
  help: 'M 32 5 L 53 18 V 46 L 32 59 L 11 46 V 18 Z M 18 34 L 28 43 L 46 23',
  cover: 'M 32 12 A 20 20 0 1 0 32.1 12 Z M 30 32 A 2 2 0 1 0 34 32 A 2 2 0 1 0 30 32 Z',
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
  cover: '#ffc23d',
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
  const material = new THREE.MeshBasicMaterial({
    map, transparent: true, depthTest, depthWrite: false, side: THREE.DoubleSide, toneMapped: false,
  });
  const mesh = new THREE.InstancedMesh(geometry, material, capacity);
  mesh.name = `board_mark_${kind}`;
  mesh.count = 0;
  mesh.frustumCulled = false;
  mesh.renderOrder = 36;
  mesh.raycast = () => {};
  return mesh;
}

/** Parchment tag naming a path above its archway. */
export function createPathLabel(text: string, tone: 'open' | 'closed' | 'boss' | 'selected') {
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d')!;
  const font = 'bold 40px Georgia, serif';
  ctx.font = font;
  const w = Math.ceil(ctx.measureText(text).width) + 56;
  const h = 72;
  canvas.width = w;
  canvas.height = h;
  const [fill, ink] = {
    open: ['#fbf1dc', '#2e1d12'],
    closed: ['#f3eadb', '#4a3a2c'],
    boss: ['rgba(122, 44, 58, 0.96)', '#fbeedd'],
    selected: ['rgba(240, 190, 96, 0.98)', '#3d2a1c'],
  }[tone];
  ctx.beginPath();
  ctx.roundRect(5, 5, w - 10, h - 10, 18);
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.strokeStyle = ink;
  ctx.lineWidth = 4;
  if (tone === 'closed') ctx.setLineDash([10, 7]);
  ctx.stroke();
  ctx.font = font;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = ink;
  ctx.fillText(text, w / 2, h / 2 + 2);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map, transparent: true, depthTest: false, depthWrite: false, toneMapped: false, fog: false }));
  sprite.scale.set((0.46 * w) / h, 0.46, 1);
  sprite.userData.aspect = w / h;
  sprite.renderOrder = 37;
  sprite.layers.set(LABEL_LAYER);
  sprite.raycast = () => {};
  return sprite;
}
