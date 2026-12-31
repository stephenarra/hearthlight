/**
 * Pen-and-watercolour brushes for the ground: wet-edged washes and small pen-drawn plants.
 * Every brush works in the units of the canvas transform it is given (world tiles on the
 * ground texture, pixels on plant cards).
 */
type Rng = () => number;
type Ctx = CanvasRenderingContext2D;

const TAU = Math.PI * 2;
const pick = <T,>(rng: Rng, items: readonly T[]): T => items[Math.floor(rng() * items.length)];

/** A lobed puddle outline: never an ellipse, never the same twice. */
function puddle(ctx: Ctx, rng: Rng, x: number, y: number, r: number): void {
  const p = [rng() * TAU, rng() * TAU, rng() * TAU, rng() * TAU];
  const squash = 0.62 + rng() * 0.38;
  const turn = rng() * TAU;
  ctx.beginPath();
  for (let i = 0; i <= 44; i++) {
    const a = (i / 44) * TAU;
    const reach = r * (1 + 0.20 * Math.sin(2 * a + p[0]) + 0.13 * Math.sin(3 * a + p[1])
      + 0.07 * Math.sin(5 * a + p[2]) + 0.035 * Math.sin(11 * a + p[3]));
    const u = Math.cos(a) * reach;
    const v = Math.sin(a) * reach * squash;
    const px = x + u * Math.cos(turn) - v * Math.sin(turn);
    const py = y + u * Math.sin(turn) + v * Math.cos(turn);
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
}

/** One transparent wash. Pigment gathers in a thin dark line just inside its drying edge. */
export function paintWash(
  ctx: Ctx, rng: Rng, x: number, y: number, r: number, color: string, alpha: number, rim = 0.5,
): void {
  ctx.save();
  ctx.globalCompositeOperation = 'multiply';
  puddle(ctx, rng, x, y, r);
  ctx.fillStyle = color;
  ctx.globalAlpha = alpha;
  ctx.fill();
  ctx.clip();
  ctx.strokeStyle = color;
  ctx.lineJoin = 'round';
  // The drying line is broken: some of the edge was still wet and stayed soft
  ctx.setLineDash([r * (0.9 + rng() * 1.6), r * (0.2 + rng() * 0.9), r * (0.5 + rng()), r * (0.1 + rng() * 0.5)]);
  for (const [width, strength] of [[0.34, 0.22], [0.15, 0.30], [0.055, 0.62]] as const) {
    ctx.lineWidth = Math.min(r, 1.1) * width;
    ctx.globalAlpha = alpha * rim * strength * 1.5;
    ctx.stroke();
  }
  ctx.restore();
}

const MEADOW_WASHES = ['#C3CB8C', '#9FB277', '#E2CB8C', '#9DBB9A', '#C2B87A', '#86A472', '#E6D6A4'] as const;

/** Overlapping olive, moss and ochre washes, laid big to small. */
export function paintMeadowWashes(ctx: Ctx, rng: Rng, reach: number): void {
  const spot = (margin: number): [number, number] => [
    (rng() * 2 - 1) * (reach + margin), (rng() * 2 - 1) * (reach + margin),
  ];
  for (let i = 0; i < 40; i++) {
    const [x, y] = spot(0.6);
    paintWash(ctx, rng, x, y, 1.2 + rng() * 1.7, pick(rng, MEADOW_WASHES), 0.24 + rng() * 0.20, 0.30);
  }
  for (let i = 0; i < 90; i++) {
    const [x, y] = spot(0.4);
    paintWash(ctx, rng, x, y, 0.22 + rng() * rng() * 1.1, pick(rng, MEADOW_WASHES), 0.12 + rng() * 0.14, 0.3 + rng() * 0.4);
  }
  // Deep moss gathers in a few big shapes and leaves sunny gaps between them
  for (let i = 0; i < 11; i++) {
    const [x, y] = spot(0.2);
    for (let k = 0; k < 2; k++) {
      paintWash(ctx, rng, x + (rng() - 0.5) * 1.1, y + (rng() - 0.5) * 1.1, 0.55 + rng() * 0.75, pick(rng, ['#8FA96C', '#82A488', '#A0AA62'] as const), 0.12 + rng() * 0.08, 0.4);
    }
  }
  // Dry-brush: short upright flicks that break the washes into grass
  ctx.save();
  ctx.lineCap = 'round';
  for (let i = 0; i < 2600; i++) {
    const [x, y] = spot(0.4);
    const len = 0.06 + rng() * 0.11;
    const lean = (rng() - 0.5) * 0.05;
    const shade = rng() < 0.7;
    ctx.globalAlpha = shade ? 0.16 + rng() * 0.24 : 0.10 + rng() * 0.10;
    ctx.strokeStyle = shade ? '#7C8648' : '#E3DEAE';
    ctx.lineWidth = 0.012 + rng() * 0.014;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x - len * 0.7 + lean, y - len * 0.7 - lean);
    ctx.stroke();
  }
  ctx.restore();
}

const PEN = '#39401E';
const BLADES = ['#7F8F45', '#94A052', '#6D8344', '#A8A556'] as const;

/** A tuft of tapered blades: a dab of shade, leaf pigment, then a pen line down one side. */
export function drawGrassTuft(ctx: Ctx, rng: Rng, x: number, y: number, h: number, ink = 0.8, pen = PEN, broad = 1): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.lineCap = 'round';
  ctx.fillStyle = '#7C8A46';
  ctx.globalAlpha = broad > 1 ? 0 : 0.30; // cut-out cards have hard edges, so no soft shade there
  ctx.beginPath();
  ctx.ellipse(0, 0, h * 0.52, h * 0.15, 0, 0, TAU);
  ctx.fill();
  const count = 6 + Math.floor(rng() * 5);
  for (let i = 0; i < count; i++) {
    const side = (i / (count - 1)) * 2 - 1 + (rng() - 0.5) * 0.3;
    const len = h * (1 - Math.abs(side) * 0.42) * (0.72 + rng() * 0.4);
    const bx = side * h * 0.20;
    const tipX = bx + side * h * 0.46 + (rng() - 0.5) * h * 0.12;
    const bend = bx + side * h * 0.08;
    const w = h * (0.045 + rng() * 0.03) * broad;
    ctx.globalAlpha = 0.92;
    ctx.fillStyle = pick(rng, BLADES);
    ctx.beginPath();
    const root = h * 0.07 * (1 - side * side) + rng() * h * 0.02;
    ctx.moveTo(bx - w, root);
    ctx.quadraticCurveTo(bend - w, -len * 0.62, tipX, -len);
    ctx.quadraticCurveTo(bend + w, -len * 0.55, bx + w, root);
    ctx.fill();
    ctx.globalAlpha = ink * (0.65 + rng() * 0.35);
    ctx.strokeStyle = pen;
    ctx.lineWidth = (h * 0.052) / broad;
    ctx.beginPath();
    ctx.moveTo(bx + w, root);
    ctx.quadraticCurveTo(bend + w, -len * 0.55, tipX, -len);
    ctx.stroke();
  }
  ctx.restore();
}

/** An arching fern frond with paired leaflets, drawn from its root outwards. */
export function drawFernFrond(
  ctx: Ctx, rng: Rng, x: number, y: number, len: number, lean: number, ink = 0.8, pen = PEN,
): void {
  const leaf = pick(rng, ['#7C9150', '#8C9C55', '#6C8449'] as const);
  const at = (t: number) => ({
    x: x + lean * len * (0.25 * t + 0.75 * t * t),
    y: y - len * (t * 1.15 - 0.42 * t * t),
  });
  ctx.save();
  ctx.lineCap = 'round';
  const pairs = 9;
  for (let i = 1; i <= pairs; i++) {
    const t = i / (pairs + 0.6);
    const a = at(t);
    const b = at(t + 0.04);
    const dir = Math.atan2(b.y - a.y, b.x - a.x);
    const size = len * 0.27 * Math.sin(Math.PI * Math.min(1, 0.22 + t * 0.82)) * (0.88 + rng() * 0.2);
    for (const s of [-1, 1]) {
      const d = dir + s * 1.08;
      const tx = a.x + Math.cos(d) * size;
      const ty = a.y + Math.sin(d) * size;
      const nx = -Math.sin(d) * size * 0.27;
      const ny = Math.cos(d) * size * 0.27;
      const mx = (a.x + tx) / 2;
      const my = (a.y + ty) / 2;
      ctx.globalAlpha = 0.9;
      ctx.fillStyle = leaf;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.quadraticCurveTo(mx + nx, my + ny, tx, ty);
      ctx.quadraticCurveTo(mx - nx, my - ny, a.x, a.y);
      ctx.fill();
      ctx.globalAlpha = ink * 0.75;
      ctx.strokeStyle = pen;
      ctx.lineWidth = len * 0.017;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.quadraticCurveTo(mx + nx, my + ny, tx, ty);
      ctx.stroke();
    }
  }
  ctx.globalAlpha = ink;
  ctx.strokeStyle = pen;
  ctx.lineWidth = len * 0.024;
  ctx.beginPath();
  for (let i = 0; i <= 12; i++) {
    const p = at(i / 12);
    if (i === 0) ctx.moveTo(p.x, p.y);
    else ctx.lineTo(p.x, p.y);
  }
  ctx.stroke();
  ctx.restore();
}

/** Two or three daisies or buttercups on bent stems. */
export function drawFlowers(ctx: Ctx, rng: Rng, x: number, y: number, h: number, ink = 0.8, pen = PEN): void {
  const petal = rng() < 0.65 ? '#F6EEDC' : '#E9C765';
  ctx.save();
  ctx.lineCap = 'round';
  const count = 2 + Math.floor(rng() * 2);
  for (let i = 0; i < count; i++) {
    const side = i - (count - 1) / 2;
    const len = h * (0.66 + rng() * 0.36);
    const hx = x + side * h * 0.44;
    const hy = y - len;
    ctx.globalAlpha = ink;
    ctx.strokeStyle = pen;
    ctx.lineWidth = h * 0.045;
    ctx.beginPath();
    ctx.moveTo(x + side * h * 0.10, y);
    ctx.quadraticCurveTo(x + side * h * 0.18, y - len * 0.6, hx, hy);
    ctx.stroke();
    const r = h * 0.15;
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * TAU + rng() * 0.3;
      ctx.globalAlpha = 1;
      ctx.fillStyle = petal;
      ctx.beginPath();
      ctx.ellipse(hx + Math.cos(a) * r * 0.7, hy + Math.sin(a) * r * 0.5, r * 0.55, r * 0.36, a, 0, TAU);
      ctx.fill();
      ctx.globalAlpha = ink * 0.6;
      ctx.lineWidth = h * 0.020;
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    ctx.fillStyle = '#C08A35';
    ctx.beginPath();
    ctx.ellipse(hx, hy, r * 0.32, r * 0.25, 0, 0, TAU);
    ctx.fill();
  }
  ctx.restore();
}

/** An uneven, slightly domed stone seen from above: wash, lit top, shaded lip and a broken pen contour. */
export function drawStone(ctx: Ctx, rng: Rng, x: number, y: number, r: number, fill: string): void {
  const points = Array.from({ length: 9 }, (_, i) => {
    const a = (i / 9) * TAU + (rng() - 0.5) * 0.34;
    const reach = r * (0.80 + rng() * 0.22);
    return [x + Math.cos(a) * reach, y + Math.sin(a) * reach * 0.84] as const;
  });
  const trace = (ox: number, oy: number) => {
    ctx.beginPath();
    points.forEach(([px, py], i) => {
      const [nx, ny] = points[(i + 1) % points.length];
      if (i === 0) {
        const [lx, ly] = points[points.length - 1];
        ctx.moveTo((lx + px) / 2 + ox, (ly + py) / 2 + oy);
      }
      ctx.quadraticCurveTo(px + ox, py + oy, (px + nx) / 2 + ox, (py + ny) / 2 + oy);
    });
    ctx.closePath();
  };
  ctx.save();
  ctx.lineJoin = 'round';
  // Damp earth pressed up against the lower edge
  trace(r * 0.03, r * 0.13);
  ctx.fillStyle = 'rgba(84, 62, 40, 0.55)';
  ctx.fill();
  trace(0, 0);
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.save();
  ctx.clip();
  const light = ctx.createLinearGradient(x - r * 0.5, y - r * 0.8, x + r * 0.4, y + r * 0.8);
  light.addColorStop(0, 'rgba(250, 243, 224, 0.42)');
  light.addColorStop(0.45, 'rgba(250, 243, 224, 0)');
  light.addColorStop(1, 'rgba(78, 66, 58, 0.36)');
  ctx.fillStyle = light;
  ctx.fillRect(x - r * 1.2, y - r * 1.2, r * 2.4, r * 2.4);
  // Pen shading on the turned-away side
  ctx.strokeStyle = 'rgba(66, 52, 42, 0.55)';
  ctx.lineWidth = r * 0.045;
  for (let i = 0; i < 4; i++) {
    const o = r * (0.18 + i * 0.17);
    ctx.beginPath();
    ctx.moveTo(x + o, y + r * 0.86);
    ctx.lineTo(x + o + r * 0.26, y + r * (0.42 - i * 0.07));
    ctx.stroke();
  }
  ctx.restore();
  ctx.strokeStyle = '#46362B';
  ctx.globalAlpha = 0.85;
  ctx.lineWidth = r * 0.085;
  trace(0, 0);
  ctx.setLineDash([r * (1.3 + rng()), r * 0.16, r * (2.0 + rng()), r * 0.12]);
  ctx.stroke();
  ctx.restore();
}
