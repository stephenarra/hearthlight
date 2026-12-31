/**
 * Small finds hidden in the wood. In the dark only their pen lines show; their colour arrives with the light.
 * The pen is a neutral grey-brown on purpose: the ground shader keeps neutral darks as ink on unlit
 * paper and drops everything coloured. Units are tiles, drawn upward (-y) from the root.
 */
type Rng = () => number;
type Ctx = CanvasRenderingContext2D;
type Trace = (ctx: Ctx) => void;

const TAU = Math.PI * 2;
const PEN = '#2f2a28';

/** A wash that misses its outline a little, a shaded lower side, then a pen line of uneven weight. */
function shape(ctx: Ctx, trace: Trace, fill: string, line = 0.016, shade = 0.28): void {
  ctx.save();
  ctx.translate(0.008, 0.006);
  ctx.beginPath(); trace(ctx);
  ctx.fillStyle = fill;
  ctx.globalAlpha = 0.92;
  ctx.fill();
  ctx.clip();
  // Pigment settles down and to the right, away from the sun
  ctx.translate(-0.03, -0.03);
  ctx.beginPath(); trace(ctx);
  ctx.globalCompositeOperation = 'multiply';
  ctx.strokeStyle = fill;
  ctx.globalAlpha = shade * 2;
  ctx.lineWidth = 0.05;
  ctx.stroke();
  ctx.restore();
  ctx.beginPath(); trace(ctx);
  pen(ctx, line);
}

function pen(ctx: Ctx, width = 0.016, alpha = 0.95): void {
  ctx.save();
  ctx.lineCap = ctx.lineJoin = 'round';
  ctx.strokeStyle = PEN;
  ctx.globalAlpha = alpha * 0.86;
  ctx.lineWidth = width * 1.15;
  ctx.stroke();
  ctx.restore();
}

const line = (ctx: Ctx, points: number[], width = 0.014) => {
  ctx.beginPath();
  ctx.moveTo(points[0], points[1]);
  for (let i = 2; i < points.length; i += 4) ctx.quadraticCurveTo(points[i], points[i + 1], points[i + 2], points[i + 3]);
  pen(ctx, width);
};

const oval = (x: number, y: number, rx: number, ry: number, turn = 0): Trace => (c) => c.ellipse(x, y, rx, ry, turn, 0, TAU);

function leaf(ctx: Ctx, x: number, y: number, len: number, angle: number, fill: string, fat = 0.24): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  shape(ctx, (c) => {
    c.moveTo(0, 0);
    c.quadraticCurveTo(-len * fat, -len * 0.5, 0, -len);
    c.quadraticCurveTo(len * fat, -len * 0.5, 0, 0);
  }, fill, 0.008);
  line(ctx, [0, -len * 0.08, len * 0.03, -len * 0.4, 0, -len * 0.8], 0.004);
  ctx.restore();
}

function toadstool(ctx: Ctx, x: number, y: number, s: number, cap: string, spots: boolean, tilt = 0): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(tilt);
  ctx.scale(s, s);
  shape(ctx, (c) => {
    c.moveTo(-0.06, 0); c.quadraticCurveTo(-0.035, -0.14, -0.05, -0.27);
    c.lineTo(0.05, -0.27); c.quadraticCurveTo(0.03, -0.14, 0.08, 0); c.quadraticCurveTo(0, 0.035, -0.06, 0);
  }, '#efe3cb', 0.017);
  shape(ctx, (c) => {
    c.moveTo(-0.22, -0.25); c.bezierCurveTo(-0.21, -0.45, -0.09, -0.52, 0, -0.52);
    c.bezierCurveTo(0.12, -0.52, 0.22, -0.42, 0.23, -0.25); c.quadraticCurveTo(0, -0.17, -0.22, -0.25);
  }, cap, 0.02);
  for (let i = -3; i <= 3; i++) line(ctx, [i * 0.055, -0.225, i * 0.04, -0.24, i * 0.03, -0.262], 0.008);
  if (spots) for (const [a, b, r] of [[-0.09, -0.36, 0.034], [0.04, -0.43, 0.03], [0.12, -0.33, 0.036], [0, -0.32, 0.022]]) {
    shape(ctx, oval(a, b, r, r * 0.8), '#fbf2df', 0.008, 0);
  }
  ctx.restore();
}

const DRAWINGS: Array<{ single?: boolean; draw: (ctx: Ctx, rng: Rng) => void }> = [
  { draw: function toadstools(ctx) {
    toadstool(ctx, -0.16, -0.03, 0.72, '#a94a35', true, -0.1);
    toadstool(ctx, 0.17, 0.0, 0.5, '#b65a40', true, 0.14);
    toadstool(ctx, 0.02, 0.05, 1.0, '#a24230', true);
  } },
  { draw: function foxgloves(ctx) {
    for (const [x, h, lean] of [[-0.14, 0.62, -0.10], [0.12, 0.76, 0.07]] as const) {
      leaf(ctx, x, 0.02, 0.24, -1.05, '#7f9a4e');
      leaf(ctx, x, 0.02, 0.22, 1.0, '#6f8c49');
      line(ctx, [x, 0.02, x, -h * 0.5, x + lean, -h], 0.018);
      for (let i = 0; i < 9; i++) {
        const t = 0.32 + i * 0.075;
        const r = 0.066 * (1.12 - t * 0.72);
        const side = i % 2 ? 1 : -1;
        const px = x + lean * t * t;
        const py = -h * t;
        shape(ctx, (c) => {
          c.moveTo(px, py - r * 0.5);
          c.quadraticCurveTo(px + side * r * 1.5, py - r * 0.6, px + side * r * 2, py + r * 1.25);
          c.quadraticCurveTo(px + side * r * 1.1, py + r * 1.7, px + side * r * 0.35, py + r * 1.05);
          c.closePath();
        }, i % 3 ? '#99637f' : '#b48a9c', 0.007);
      }
    }
  } },
  { draw: function bluebells(ctx) {
    for (const a of [-0.9, -0.35, 0.4, 0.95]) leaf(ctx, 0, 0.03, 0.34, a, '#6f9152', 0.11);
    for (const [x, h, bend] of [[-0.12, 0.42, -0.19], [0.02, 0.55, 0.16], [0.13, 0.38, 0.22]] as const) {
      line(ctx, [x * 0.4, 0, x, -h * 1.05, x + bend, -h * 0.86], 0.014);
      for (let i = 0; i < 4; i++) {
        const t = 0.62 + i * 0.12;
        const px = x * 0.4 * (1 - t) ** 2 + 2 * t * (1 - t) * x + t * t * (x + bend);
        const py = -2 * t * (1 - t) * h * 1.05 - t * t * h * 0.86;
        shape(ctx, (c) => {
          c.moveTo(px, py); c.quadraticCurveTo(px - 0.05, py + 0.03, px - 0.042, py + 0.105);
          c.lineTo(px - 0.015, py + 0.085); c.lineTo(px, py + 0.112); c.lineTo(px + 0.017, py + 0.085); c.lineTo(px + 0.044, py + 0.105);
          c.quadraticCurveTo(px + 0.05, py + 0.03, px, py);
        }, i % 2 ? '#65739c' : '#8390b3', 0.006);
      }
    }
  } },
  { draw: function poppies(ctx) {
    for (const [x, h, r] of [[-0.18, 0.34, 0.09], [0.03, 0.52, 0.115], [0.21, 0.38, 0.085]] as const) {
      line(ctx, [x * 0.3, 0.02, x * 0.5, -h * 0.6, x, -h], 0.013);
      shape(ctx, oval(x - r * 0.45, -h, r * 0.8, r * 0.74), '#c0603e', 0.012);
      shape(ctx, oval(x + r * 0.5, -h - r * 0.08, r * 0.8, r * 0.7), '#b5523a', 0.012);
      shape(ctx, oval(x, -h + r * 0.3, r * 0.95, r * 0.6), '#cb7549', 0.012);
      shape(ctx, oval(x, -h, r * 0.24, r * 0.2), '#37322e', 0.008, 0);
    }
    leaf(ctx, 0, 0.03, 0.2, -1.2, '#7b9450'); leaf(ctx, 0.02, 0.03, 0.18, 1.2, '#7b9450');
  } },
  { single: true, draw: function snail(ctx) {
    shape(ctx, (c) => {
      c.moveTo(-0.27, 0); c.quadraticCurveTo(-0.05, -0.1, 0.13, -0.08);
      c.quadraticCurveTo(0.17, -0.25, 0.25, -0.22); c.quadraticCurveTo(0.33, -0.18, 0.25, -0.04); c.quadraticCurveTo(0.2, 0.03, -0.27, 0);
    }, '#d9bd8b', 0.014);
    shape(ctx, oval(-0.03, -0.17, 0.165, 0.155), '#a9774f', 0.018);
    ctx.beginPath();
    for (let i = 0; i <= 40; i++) {
      const a = i / 40 * 4.4 * Math.PI;
      const r = 0.135 * (1 - i / 44);
      ctx[i ? 'lineTo' : 'moveTo'](-0.03 + Math.cos(a) * r, -0.17 + Math.sin(a) * r * 0.94);
    }
    pen(ctx, 0.012);
    line(ctx, [0.24, -0.21, 0.24, -0.28, 0.21, -0.32], 0.011);
    line(ctx, [0.28, -0.2, 0.31, -0.27, 0.32, -0.31], 0.011);
  } },
  { single: true, draw: function nest(ctx, rng) {
    shape(ctx, oval(0, -0.05, 0.3, 0.15), '#a8825a', 0.016);
    shape(ctx, oval(0, -0.09, 0.2, 0.09), '#6b4d37', 0.012);
    for (const [x, y, t] of [[-0.09, -0.12, -0.3], [0.08, -0.12, 0.3], [0, -0.09, 0]]) shape(ctx, oval(x, y, 0.06, 0.075, t), '#8fc0c4', 0.011);
    for (let i = 0; i < 26; i++) {
      const a = rng() * TAU;
      const x = Math.cos(a) * 0.25;
      const y = -0.05 + Math.sin(a) * 0.12;
      const d = a + 1.4 + rng() * 0.5;
      line(ctx, [x, y, x + Math.cos(d) * 0.05, y + Math.sin(d) * 0.04, x + Math.cos(d) * 0.12, y + Math.sin(d) * 0.05], 0.008);
    }
  } },
  { draw: function strawberries(ctx) {
    leaf(ctx, 0, -0.1, 0.24, -1.2, '#6d8f49', 0.42); leaf(ctx, 0, -0.1, 0.26, 0, '#7c9b50', 0.42); leaf(ctx, 0, -0.1, 0.24, 1.2, '#6d8f49', 0.42);
    for (const [x, y, s] of [[-0.21, 0.03, 0.9], [0.03, 0.09, 1.1], [0.24, 0.02, 0.85]]) {
      line(ctx, [0, -0.1, x * 0.8, -0.14, x, y - 0.07 * s], 0.010);
      shape(ctx, (c) => {
        c.moveTo(x - 0.065 * s, y - 0.05 * s); c.quadraticCurveTo(x, y - 0.11 * s, x + 0.065 * s, y - 0.05 * s);
        c.quadraticCurveTo(x + 0.06 * s, y + 0.05 * s, x, y + 0.1 * s); c.quadraticCurveTo(x - 0.06 * s, y + 0.05 * s, x - 0.065 * s, y - 0.05 * s);
      }, '#aa4436', 0.012);
      for (const [a, b] of [[-0.025, -0.02], [0.025, -0.015], [0, 0.03]]) shape(ctx, oval(x + a * s, y + b * s, 0.007, 0.01), '#f3d58a', 0.004, 0);
    }
  } },
  { draw: function chanterelles(ctx) {
    for (const [x, y, s] of [[-0.17, -0.02, 0.8], [0.16, -0.01, 0.68], [0, 0.05, 1.05]]) {
      ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
      shape(ctx, (c) => {
        c.moveTo(-0.04, 0); c.quadraticCurveTo(-0.05, -0.15, -0.19, -0.3);
        c.quadraticCurveTo(-0.1, -0.36, 0, -0.33); c.quadraticCurveTo(0.12, -0.38, 0.2, -0.29);
        c.quadraticCurveTo(0.06, -0.15, 0.05, 0); c.quadraticCurveTo(0, 0.025, -0.04, 0);
      }, '#cf9a4a', 0.017);
      for (const k of [-0.1, -0.04, 0.03, 0.1]) line(ctx, [k * 0.3, -0.06, k * 0.5, -0.17, k, -0.28], 0.008);
      ctx.restore();
    }
  } },
  { single: true, draw: function butterflies(ctx) {
    leaf(ctx, 0.02, 0.05, 0.28, -0.5, '#7f9a4e', 0.16); leaf(ctx, 0.02, 0.05, 0.3, 0.45, '#7f9a4e', 0.16);
    for (const [x, y, turn, s, fill] of [[-0.12, -0.34, -0.4, 1, '#8ba3b5'], [0.2, -0.26, 0.5, 0.8, '#cda35a']] as const) {
      ctx.save(); ctx.translate(x, y); ctx.rotate(turn); ctx.scale(s, s);
      for (const k of [-1, 1]) {
        shape(ctx, (c) => { c.moveTo(0, 0); c.bezierCurveTo(k * 0.05, -0.17, k * 0.2, -0.17, k * 0.18, -0.03); c.quadraticCurveTo(k * 0.12, 0.02, 0, 0); }, fill, 0.012);
        shape(ctx, (c) => { c.moveTo(0, 0); c.bezierCurveTo(k * 0.14, 0, k * 0.15, 0.1, k * 0.08, 0.12); c.quadraticCurveTo(k * 0.02, 0.1, 0, 0); }, fill, 0.011);
        line(ctx, [0, -0.05, k * 0.02, -0.11, k * 0.05, -0.13], 0.008);
      }
      line(ctx, [0, -0.06, 0, 0, 0, 0.08], 0.024);
      ctx.restore();
    }
  } },
];

/** Which corners hold a find. Depends only on the lie of the land, so it never shifts during a run. */
export function placeDrawings(rng: Rng, corners: Array<{ x: number; z: number }>, count: number): Array<{ x: number; z: number; kind: number }> {
  const shuffled = <T,>(items: T[]) => {
    const out = [...items];
    for (let i = out.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [out[i], out[j]] = [out[j], out[i]]; }
    return out;
  };
  const kinds = shuffled(DRAWINGS.map((_, i) => i));
  const placed: Array<{ x: number; z: number; kind: number }> = [];
  for (const at of shuffled(corners)) {
    if (placed.length >= count) break;
    if (placed.some((p) => Math.hypot(p.x - at.x, p.z - at.z) < 2.2)) continue;
    placed.push({ ...at, kind: kinds[placed.length % kinds.length] });
  }
  return placed.sort((a, b) => a.x + a.z - (b.x + b.z));
}

/** Plants grow in drifts of uneven size; creatures and nests are met singly, and small. */
export function drawFind(ctx: Ctx, rng: Rng, kind: number): void {
  const single = DRAWINGS[kind].single;
  const count = single ? 1 : 3 + Math.floor(rng() * 3);
  const spots = Array.from({ length: count }, (_, i) => {
    const a = i * 2.4 + rng();
    const d = i ? 0.24 + rng() * 0.26 : 0;
    return { x: Math.cos(a) * d * 1.3, y: Math.sin(a) * d * 0.7, size: single ? 0.66 : i ? 0.46 + rng() * 0.30 : 0.86 };
  }).sort((p, q) => p.y - q.y);
  for (const { x, y, size } of spots) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(rng() < 0.5 ? -size : size, size);
    // A dab of shade so it sits on the ground
    ctx.fillStyle = '#6f7d42';
    ctx.globalAlpha = 0.38;
    ctx.beginPath(); ctx.ellipse(0.03, 0.03, 0.34, 0.10, 0, 0, TAU); ctx.fill();
    ctx.globalAlpha = 1;
    DRAWINGS[kind].draw(ctx, rng);
    ctx.restore();
  }
}
