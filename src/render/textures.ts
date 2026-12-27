import * as THREE from 'three';

/**
 * Color-space contract:
 * All procedural CanvasTextures in this module are tagged with `THREE.NoColorSpace`
 * so the raw sRGB byte values painted on each canvas are sampled directly inside
 * `hearthlightShader.ts` (which operates in perceptual sRGB space and writes
 * `gl_FragColor` straight out without double-gamma or ACESFilmic washout).
 *
 * This guarantees exact palette hex hits (#E8D5B7, #2A2E45, #FFB85C, #2B1E16).
 */

type TextureKey =
  | 'grass'
  | 'cobble'
  | 'water'
  | 'soilCliff'
  | 'wood'
  | 'brick'
  | 'thatch'
  | 'bark'
  | 'parchmentGrain'
  | 'softShadow'
  | 'glowHalo';

const textureCache = new Map<TextureKey, THREE.Texture>();

// ---------------------------------------------------------------------------
// Seeded PRNG & smooth periodic helpers (deterministic across reloads)
// ---------------------------------------------------------------------------

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeCanvas(width: number, height: number): {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
} {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not initialize 2D canvas context for procedural texture');
  }
  return { canvas, ctx };
}

function makeFallbackTexture(hex: string): THREE.DataTexture {
  const color = new THREE.Color(hex).convertLinearToSRGB();
  const data = new Uint8Array([
    Math.round(color.r * 255),
    Math.round(color.g * 255),
    Math.round(color.b * 255),
    255,
  ]);
  const tex = new THREE.DataTexture(data, 1, 1, THREE.RGBAFormat);
  tex.colorSpace = THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.needsUpdate = true;
  return tex;
}

function finalizeTexture(
  canvas: HTMLCanvasElement,
  wrapS: THREE.Wrapping = THREE.RepeatWrapping,
  wrapT: THREE.Wrapping = THREE.RepeatWrapping
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  // Keep raw sRGB bytes for hearthlightShader (avoids double-gamma).
  tex.colorSpace = THREE.NoColorSpace;
  tex.wrapS = wrapS;
  tex.wrapT = wrapT;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

function getOrCreate(
  key: TextureKey,
  fallbackHex: string,
  builder: () => THREE.CanvasTexture
): THREE.Texture {
  const cached = textureCache.get(key);
  if (cached) return cached;
  if (typeof document === 'undefined') {
    const fb = makeFallbackTexture(fallbackHex);
    textureCache.set(key, fb);
    return fb;
  }
  const tex = builder();
  textureCache.set(key, tex);
  return tex;
}

/** Draw callback wrapped across tile borders for seamless RepeatWrapping. */
function drawWrapped(
  sizeW: number,
  sizeH: number,
  x: number,
  y: number,
  margin: number,
  draw: (ox: number, oy: number) => void
): void {
  const oxList = [0];
  const oyList = [0];
  if (x - margin < 0) oxList.push(sizeW);
  if (x + margin > sizeW) oxList.push(-sizeW);
  if (y - margin < 0) oyList.push(sizeH);
  if (y + margin > sizeH) oyList.push(-sizeH);
  for (const ox of oxList) {
    for (const oy of oyList) {
      draw(x + ox, y + oy);
    }
  }
}

function paintWatercolorWash(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  count: number,
  colors: string[],
  rand: () => number,
  minR: number,
  maxR: number,
  alphaMin: number,
  alphaMax: number,
  edgeRingAlpha = 0.06
): void {
  for (let i = 0; i < count; i++) {
    const x = rand() * w;
    const y = rand() * h;
    const rx = minR + rand() * (maxR - minR);
    const ry = rx * (0.68 + rand() * 0.52);
    const rot = rand() * Math.PI * 2;
    const color = colors[Math.floor(rand() * colors.length)];
    const alpha = alphaMin + rand() * (alphaMax - alphaMin);

    drawWrapped(w, h, x, y, Math.max(rx, ry) + 4, (cx, cy) => {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(rot);
      ctx.scale(1, ry / rx);

      const grad = ctx.createRadialGradient(0, 0, rx * 0.12, 0, 0, rx);
      grad.addColorStop(0, color);
      grad.addColorStop(0.72, color);
      grad.addColorStop(1, 'rgba(0,0,0,0)');

      ctx.globalAlpha = alpha;
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(0, 0, rx, 0, Math.PI * 2);
      ctx.fill();

      // Subtle dried watercolor pigment edge ring
      if (edgeRingAlpha > 0) {
        ctx.globalAlpha = edgeRingAlpha;
        ctx.strokeStyle = '#3D2B1D';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.arc(0, 0, rx * 0.86, rand() * 0.5, Math.PI * (1.2 + rand() * 0.6));
        ctx.stroke();
      }
      ctx.restore();
    });
  }
}

// ---------------------------------------------------------------------------
// Public procedural textures
// ---------------------------------------------------------------------------

/** Soft mottled watercolor woodland meadow with brush dabs, blades & clover specks. */
export function getGrassTexture(): THREE.Texture {
  return getOrCreate('grass', '#8FAE62', () => {
    const size = 512;
    const { canvas, ctx } = makeCanvas(size, size);
    const rand = mulberry32(1013);

    ctx.fillStyle = '#8FAE62';
    ctx.fillRect(0, 0, size, size);

    // Broad warm-to-cool meadow washes
    paintWatercolorWash(
      ctx,
      size,
      size,
      85,
      ['#9FBA70', '#7B9B50', '#A4B86B', '#6E8E47', '#94AC60', '#B0C279'],
      rand,
      36,
      98,
      0.16,
      0.34,
      0.032
    );

    // Smaller brush dabs for painterly tooth
    paintWatercolorWash(
      ctx,
      size,
      size,
      140,
      ['#A9C174', '#749449', '#B9C882', '#64833F'],
      rand,
      10,
      28,
      0.14,
      0.28,
      0.0
    );

    // Delicate hand-inked grass blade tufts
    for (let i = 0; i < 160; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const blades = 2 + Math.floor(rand() * 3);
      const isHighlight = rand() > 0.65;
      drawWrapped(size, size, x, y, 16, (cx, cy) => {
        ctx.save();
        ctx.strokeStyle = isHighlight ? '#BED186' : '#4B682F';
        ctx.globalAlpha = isHighlight ? 0.55 : 0.42;
        ctx.lineWidth = isHighlight ? 1.5 : 1.25;
        ctx.lineCap = 'round';
        for (let b = 0; b < blades; b++) {
          const ox = (b - (blades - 1) / 2) * 3.2;
          const h = 6 + rand() * 8;
          const lean = (rand() - 0.5) * 6;
          ctx.beginPath();
          ctx.moveTo(cx + ox, cy);
          ctx.quadraticCurveTo(cx + ox + lean * 0.4, cy - h * 0.55, cx + ox + lean, cy - h);
          ctx.stroke();
        }
        ctx.restore();
      });
    }

    // Tiny clover clusters & pale cream meadow specks
    for (let i = 0; i < 90; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const kind = rand();
      drawWrapped(size, size, x, y, 8, (cx, cy) => {
        ctx.save();
        if (kind < 0.72) {
          // Clover leaf trio
          ctx.fillStyle = rand() > 0.5 ? '#5E803B' : '#7CA04E';
          ctx.globalAlpha = 0.6;
          for (let c = 0; c < 3; c++) {
            const a = c * ((Math.PI * 2) / 3) + rand() * 0.4;
            ctx.beginPath();
            ctx.arc(cx + Math.cos(a) * 2.2, cy + Math.sin(a) * 2.2, 1.9, 0, Math.PI * 2);
            ctx.fill();
          }
        } else {
          // Tiny storybook daisy speck
          ctx.fillStyle = kind > 0.9 ? '#F7E19C' : '#F6EED9';
          ctx.globalAlpha = 0.85;
          ctx.beginPath();
          ctx.arc(cx, cy, 1.9 + rand() * 1.1, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#D9A13B';
          ctx.beginPath();
          ctx.arc(cx, cy, 0.85, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      });
    }

    return finalizeTexture(canvas);
  });
}

/** Warm hand-inked rounded flagstones with mortar lines, bevels & mossy flecks. */
export function getCobbleTexture(): THREE.Texture {
  return getOrCreate('cobble', '#BFA98B', () => {
    const size = 512;
    const { canvas, ctx } = makeCanvas(size, size);
    const rand = mulberry32(2027);

    // Warm sandy mortar base
    ctx.fillStyle = '#8F7A61';
    ctx.fillRect(0, 0, size, size);
    paintWatercolorWash(
      ctx,
      size,
      size,
      40,
      ['#7D6952', '#A28E74', '#6E5C47', '#867A5A'],
      rand,
      20,
      64,
      0.16,
      0.28,
      0
    );

    const rows = 6;
    const rowH = size / rows;
    const stonePalette = [
      '#CFC0A6',
      '#C4B093',
      '#D6C5AA',
      '#B8A284',
      '#C2B097',
      '#BAA98F',
      '#C6B39A',
      '#B5B190',
    ];

    for (let r = 0; r < rows; r++) {
      const cols = 5 + (r % 2);
      const colW = size / cols;
      const offsetX = r % 2 === 0 ? 0 : colW * 0.45;
      for (let c = 0; c < cols; c++) {
        const cxBase = (offsetX + (c + 0.5) * colW) % size;
        const cyBase = (r + 0.5) * rowH;
        const w = colW * (0.80 + rand() * 0.08);
        const h = rowH * (0.76 + rand() * 0.10);
        const fill = stonePalette[Math.floor(rand() * stonePalette.length)];
        const jitterPoints: Array<[number, number]> = [];
        const segs = 12;
        for (let s = 0; s < segs; s++) {
          const ang = (s / segs) * Math.PI * 2;
          // Squircle rounded rectangle shape with subtle hand wobble
          const cos = Math.cos(ang);
          const sin = Math.sin(ang);
          const sqX = Math.sign(cos) * Math.pow(Math.abs(cos), 0.58) * (w * 0.5);
          const sqY = Math.sign(sin) * Math.pow(Math.abs(sin), 0.58) * (h * 0.5);
          const wob = 0.92 + rand() * 0.12;
          jitterPoints.push([sqX * wob, sqY * wob]);
        }

        const drawStone = (cx: number, cy: number) => {
          ctx.save();
          ctx.translate(cx, cy);

          // Soft mortar contact shadow beneath stone
          ctx.beginPath();
          jitterPoints.forEach(([px, py], idx) => {
            if (idx === 0) ctx.moveTo(px + 2, py + 3);
            else ctx.lineTo(px + 2, py + 3);
          });
          ctx.closePath();
          ctx.fillStyle = 'rgba(43, 30, 22, 0.25)';
          ctx.fill();

          // Stone body
          ctx.beginPath();
          jitterPoints.forEach(([px, py], idx) => {
            const next = jitterPoints[(idx + 1) % jitterPoints.length];
            const mx = (px + next[0]) * 0.5;
            const my = (py + next[1]) * 0.5;
            if (idx === 0) {
              const prev = jitterPoints[jitterPoints.length - 1];
              ctx.moveTo((prev[0] + px) * 0.5, (prev[1] + py) * 0.5);
            }
            ctx.quadraticCurveTo(px, py, mx, my);
          });
          ctx.closePath();
          ctx.fillStyle = fill;
          ctx.fill();

          // Inner painterly gradient (warm sunlit top-left)
          const g = ctx.createLinearGradient(-w * 0.4, -h * 0.4, w * 0.4, h * 0.4);
          g.addColorStop(0, 'rgba(255, 245, 222, 0.36)');
          g.addColorStop(0.55, 'rgba(255, 245, 222, 0.0)');
          g.addColorStop(1, 'rgba(65, 45, 30, 0.20)');
          ctx.fillStyle = g;
          ctx.fill();

          // Hand-inked outline
          ctx.strokeStyle = '#3F2D20';
          ctx.lineWidth = 2.4;
          ctx.globalAlpha = 0.72;
          ctx.stroke();

          // Tiny mineral speckle inside stone
          ctx.globalAlpha = 0.2;
          ctx.fillStyle = '#523C2A';
          for (let k = 0; k < 5; k++) {
            const sx = (rand() - 0.5) * w * 0.6;
            const sy = (rand() - 0.5) * h * 0.6;
            ctx.beginPath();
            ctx.arc(sx, sy, 1 + rand() * 1.4, 0, Math.PI * 2);
            ctx.fill();
          }

          ctx.restore();
        };

        drawWrapped(size, size, cxBase, cyBase, Math.max(w, h) * 0.7, drawStone);
      }
    }

    // Occasional soft moss tufts tucked into mortar joints
    for (let i = 0; i < 42; i++) {
      const x = rand() * size;
      const y = rand() * size;
      drawWrapped(size, size, x, y, 10, (cx, cy) => {
        ctx.save();
        ctx.fillStyle = rand() > 0.5 ? '#7A9652' : '#658143';
        ctx.globalAlpha = 0.55;
        for (let d = 0; d < 3; d++) {
          ctx.beginPath();
          ctx.arc(cx + (rand() - 0.5) * 6, cy + (rand() - 0.5) * 6, 2 + rand() * 2.5, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      });
    }

    return finalizeTexture(canvas);
  });
}

/** Cerulean-teal watercolor creek wash with soft pale foam swirls & ripples. */
export function getWaterTexture(): THREE.Texture {
  return getOrCreate('water', '#6CA6B0', () => {
    const size = 512;
    const { canvas, ctx } = makeCanvas(size, size);
    const rand = mulberry32(3037);

    ctx.fillStyle = '#6CA6B0';
    ctx.fillRect(0, 0, size, size);

    // Deeper teal and bright aqua watercolor blooms
    paintWatercolorWash(
      ctx,
      size,
      size,
      75,
      ['#4E8692', '#82BCC4', '#5A96A2', '#95C9CE', '#457A86'],
      rand,
      36,
      96,
      0.18,
      0.34,
      0.0
    );

    // Undulating creek current ribbons (seamless horizontal sin waves)
    for (let i = 0; i < 24; i++) {
      const baseY = (i / 24) * size + (rand() - 0.5) * 14;
      const amp = 6 + rand() * 10;
      const freq = 1 + Math.floor(rand() * 3);
      const phase = rand() * Math.PI * 2;
      const isFoam = i % 3 === 0;
      drawWrapped(size, size, size * 0.5, baseY, amp + 6, (_cx, cy) => {
        ctx.save();
        ctx.strokeStyle = isFoam ? '#E1F4F1' : '#3E7380';
        ctx.globalAlpha = isFoam ? 0.34 : 0.22;
        ctx.lineWidth = isFoam ? 2.5 + rand() * 3.0 : 4 + rand() * 4;
        ctx.lineCap = 'round';
        ctx.beginPath();
        for (let x = 0; x <= size; x += 8) {
          const y = cy + Math.sin((x / size) * Math.PI * 2 * freq + phase) * amp;
          if (x === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
        ctx.restore();
      });
    }

    // Soft pale foam swirls & delicate ripple arcs
    for (let i = 0; i < 55; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const r = 10 + rand() * 24;
      const start = rand() * Math.PI * 2;
      drawWrapped(size, size, x, y, r + 6, (cx, cy) => {
        ctx.save();
        ctx.strokeStyle = rand() > 0.28 ? '#EAF8F5' : '#A9D6D9';
        ctx.globalAlpha = 0.28 + rand() * 0.25;
        ctx.lineWidth = 1.6 + rand() * 1.4;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.ellipse(cx, cy, r * 1.35, r * 0.52, (rand() - 0.5) * 0.35, start, start + Math.PI * 0.85);
        ctx.stroke();
        ctx.restore();
      });
    }

    return finalizeTexture(canvas);
  });
}

/** Layered earthy sepia/umber soil cutaway with pebbles and hanging roots. */
export function getSoilCliffTexture(): THREE.Texture {
  return getOrCreate('soilCliff', '#634631', () => {
    const w = 512;
    const h = 256;
    const { canvas, ctx } = makeCanvas(w, h);
    const rand = mulberry32(4049);

    // Vertical soil strata gradient
    const bg = ctx.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0.0, '#78573E');
    bg.addColorStop(0.28, '#664832');
    bg.addColorStop(0.65, '#4F3524');
    bg.addColorStop(1.0, '#382519');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // Wavy geological earth bands
    const strataColors = ['#7D5A40', '#5E412D', '#4A3122', '#6C4C35', '#3F2A1D'];
    for (let s = 0; s < 5; s++) {
      const yBase = 40 + s * 42;
      const freq = 2 + (s % 2);
      const phase = rand() * Math.PI * 2;
      ctx.save();
      ctx.fillStyle = strataColors[s % strataColors.length];
      ctx.globalAlpha = 0.42;
      ctx.beginPath();
      ctx.moveTo(0, h);
      for (let x = 0; x <= w; x += 8) {
        const y = yBase + Math.sin((x / w) * Math.PI * 2 * freq + phase) * 9;
        ctx.lineTo(x, y);
      }
      ctx.lineTo(w, h);
      ctx.closePath();
      ctx.fill();

      // Delicate sepia stratum ink line
      ctx.strokeStyle = '#2B1E16';
      ctx.globalAlpha = 0.25;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      for (let x = 0; x <= w; x += 8) {
        const y = yBase + Math.sin((x / w) * Math.PI * 2 * freq + phase) * 9;
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
      ctx.restore();
    }

    // Embedded rounded pebbles & clay clods
    const pebblePalette = ['#8E7B68', '#A5927C', '#705F4F', '#9A846D', '#5B493A'];
    for (let i = 0; i < 65; i++) {
      const x = rand() * w;
      const y = 32 + rand() * (h - 48);
      const rx = 5 + rand() * 14;
      const ry = rx * (0.55 + rand() * 0.35);
      const rot = (rand() - 0.5) * 0.6;
      const color = pebblePalette[Math.floor(rand() * pebblePalette.length)];
      drawWrapped(w, h, x, y, rx + 4, (cx, cy) => {
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(rot);
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#2B1E16';
        ctx.globalAlpha = 0.45;
        ctx.lineWidth = 1.4;
        ctx.stroke();
        ctx.restore();
      });
    }

    // Overhanging grassy moss lip along the top edge
    ctx.save();
    ctx.fillStyle = '#6F8D49';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    for (let x = 0; x <= w; x += 8) {
      const drip =
        18 +
        Math.sin((x / w) * Math.PI * 2 * 6) * 6 +
        Math.cos((x / w) * Math.PI * 2 * 13 + 0.9) * 4;
      ctx.lineTo(x, drip);
    }
    ctx.lineTo(w, 0);
    ctx.closePath();
    ctx.fill();

    // Sunlit moss edge stroke
    ctx.strokeStyle = '#97B368';
    ctx.lineWidth = 3;
    ctx.globalAlpha = 0.65;
    ctx.beginPath();
    for (let x = 0; x <= w; x += 8) {
      const drip =
        10 +
        Math.sin((x / w) * Math.PI * 2 * 6) * 4 +
        Math.cos((x / w) * Math.PI * 2 * 13 + 0.9) * 2;
      if (x === 0) ctx.moveTo(x, drip);
      else ctx.lineTo(x, drip);
    }
    ctx.stroke();

    // Crisp brown lip contour under moss overhang
    ctx.strokeStyle = '#2B1E16';
    ctx.globalAlpha = 0.72;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    for (let x = 0; x <= w; x += 8) {
      const drip =
        18 +
        Math.sin((x / w) * Math.PI * 2 * 6) * 6 +
        Math.cos((x / w) * Math.PI * 2 * 13 + 0.9) * 4;
      if (x === 0) ctx.moveTo(x, drip);
      else ctx.lineTo(x, drip);
    }
    ctx.stroke();
    ctx.restore();

    // Crooked hanging sepia roots
    for (let i = 0; i < 16; i++) {
      const startX = rand() * w;
      const len = 38 + rand() * 95;
      drawWrapped(w, h, startX, 20, 22, (cx) => {
        ctx.save();
        ctx.strokeStyle = '#3B2619';
        ctx.lineWidth = 2.2 + rand() * 2.4;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(cx, 12);
        let px = cx;
        let py = 12;
        const steps = 4;
        for (let k = 1; k <= steps; k++) {
          const nx = px + (rand() - 0.5) * 18;
          const ny = 12 + (len * k) / steps;
          ctx.quadraticCurveTo(px + (rand() - 0.5) * 10, (py + ny) * 0.5, nx, ny);
          px = nx;
          py = ny;
        }
        ctx.stroke();
        // Little highlight edge on root
        ctx.strokeStyle = '#8C684C';
        ctx.lineWidth = 0.9;
        ctx.globalAlpha = 0.45;
        ctx.stroke();
        ctx.restore();
      });
    }

    return finalizeTexture(canvas, THREE.RepeatWrapping, THREE.ClampToEdgeWrapping);
  });
}

/** Warm weathered timber planks with subtle woodgrain ink lines & nails. */
export function getWoodTexture(): THREE.Texture {
  return getOrCreate('wood', '#9E6E46', () => {
    const size = 256;
    const { canvas, ctx } = makeCanvas(size, size);
    const rand = mulberry32(5051);

    const planks = 5;
    const pH = size / planks;
    const woodPalette = ['#9E6E46', '#8E603B', '#AB7B50', '#966740', '#835736'];

    for (let i = 0; i < planks; i++) {
      const y0 = i * pH;
      ctx.fillStyle = woodPalette[i % woodPalette.length];
      ctx.fillRect(0, y0, size, pH);

      // Subtle vertical bevel gradient per plank
      const g = ctx.createLinearGradient(0, y0, 0, y0 + pH);
      g.addColorStop(0, 'rgba(255, 234, 198, 0.22)');
      g.addColorStop(0.25, 'rgba(255, 234, 198, 0)');
      g.addColorStop(0.8, 'rgba(43, 30, 22, 0.08)');
      g.addColorStop(1, 'rgba(43, 30, 22, 0.26)');
      ctx.fillStyle = g;
      ctx.fillRect(0, y0, size, pH);

      // Flowing ink woodgrain lines
      ctx.save();
      ctx.strokeStyle = '#3C2517';
      ctx.globalAlpha = 0.28;
      ctx.lineWidth = 1.1;
      for (let line = 0; line < 7; line++) {
        const ly = y0 + 5 + (line / 7) * (pH - 10) + (rand() - 0.5) * 3;
        const amp = 1.2 + rand() * 2.2;
        const phase = rand() * Math.PI * 2;
        ctx.beginPath();
        for (let x = 0; x <= size; x += 8) {
          const y = ly + Math.sin((x / size) * Math.PI * 2 + phase) * amp;
          if (x === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
      }

      // Optional tiny knot
      if (rand() > 0.4) {
        const kx = 36 + rand() * (size - 72);
        const ky = y0 + pH * (0.3 + rand() * 0.4);
        ctx.globalAlpha = 0.35;
        ctx.beginPath();
        ctx.ellipse(kx, ky, 8 + rand() * 5, 3.5 + rand() * 2, 0, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Plank seam
      ctx.globalAlpha = 0.72;
      ctx.strokeStyle = '#2B1E16';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(0, y0);
      ctx.lineTo(size, y0);
      ctx.stroke();

      // Iron nail dots near edges
      const nailX = [16 + (i % 2) * 38, size - 22 - (i % 2) * 32];
      ctx.fillStyle = '#2B1E16';
      ctx.globalAlpha = 0.65;
      for (const nx of nailX) {
        ctx.beginPath();
        ctx.arc(nx, y0 + 10, 2.0, 0, Math.PI * 2);
        ctx.arc(nx, y0 + pH - 10, 2.0, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    return finalizeTexture(canvas);
  });
}

/** Rounded rosy hearthstone/brick masonry with warm sandy mortar. */
export function getBrickTexture(): THREE.Texture {
  return getOrCreate('brick', '#9A634C', () => {
    const size = 256;
    const { canvas, ctx } = makeCanvas(size, size);
    const rand = mulberry32(6067);

    // Mortar base
    ctx.fillStyle = '#C6B59C';
    ctx.fillRect(0, 0, size, size);

    const rows = 8;
    const cols = 4;
    const rowH = size / rows;
    const colW = size / cols;
    const brickPalette = [
      '#9A634C',
      '#A86F56',
      '#8D5642',
      '#B0795E',
      '#965F4A',
      '#B49B82',
      '#9F6850',
    ];

    for (let r = 0; r < rows; r++) {
      const offset = r % 2 === 0 ? 0 : colW * 0.5;
      for (let c = -1; c <= cols; c++) {
        const bx = offset + c * colW + 3;
        const by = r * rowH + 3;
        const bw = colW - 6;
        const bh = rowH - 6;
        const rad = 5;

        ctx.save();
        ctx.fillStyle = brickPalette[Math.floor(rand() * brickPalette.length)];
        ctx.beginPath();
        ctx.roundRect(bx, by, bw, bh, rad);
        ctx.fill();

        const g = ctx.createLinearGradient(bx, by, bx, by + bh);
        g.addColorStop(0, 'rgba(255, 232, 204, 0.28)');
        g.addColorStop(0.6, 'rgba(255, 232, 204, 0.0)');
        g.addColorStop(1, 'rgba(43, 30, 22, 0.25)');
        ctx.fillStyle = g;
        ctx.fill();

        // Hand-inked border
        ctx.strokeStyle = '#3B271C';
        ctx.globalAlpha = 0.68;
        ctx.lineWidth = 1.6;
        ctx.stroke();

        // Fine hearth speckle
        ctx.fillStyle = '#4A2D20';
        ctx.globalAlpha = 0.16;
        for (let k = 0; k < 4; k++) {
          ctx.beginPath();
          ctx.arc(bx + rand() * bw, by + rand() * bh, 0.9 + rand() * 1.1, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }
    }

    return finalizeTexture(canvas);
  });
}

/** Golden straw thatch bundles with dark ink hatching lines. */
export function getThatchTexture(): THREE.Texture {
  return getOrCreate('thatch', '#D1AC66', () => {
    const size = 256;
    const { canvas, ctx } = makeCanvas(size, size);
    const rand = mulberry32(7079);

    ctx.fillStyle = '#D1AC66';
    ctx.fillRect(0, 0, size, size);

    const rows = 5;
    const rowH = size / rows;
    const strawPalette = ['#DFBE7A', '#C8A055', '#D6B16A', '#BA924A', '#E3C688'];

    for (let r = rows - 1; r >= 0; r--) {
      const yTop = r * rowH;
      const yBot = yTop + rowH + 10;

      // Soft bundle shadow underneath
      ctx.save();
      ctx.fillStyle = 'rgba(55, 34, 18, 0.30)';
      ctx.fillRect(0, yBot - 6, size, 12);
      ctx.restore();

      // Draw overlapping scalloped straw tufts
      const tufts = 10;
      const tW = size / tufts;
      for (let t = 0; t < tufts; t++) {
        const cx = (t + 0.5) * tW;
        const jitter = (rand() - 0.5) * 6;
        drawWrapped(size, size, cx, yTop, tW, (ox) => {
          ctx.save();
          ctx.fillStyle = strawPalette[Math.floor(rand() * strawPalette.length)];
          ctx.beginPath();
          ctx.moveTo(ox - tW * 0.62, yTop - 4);
          ctx.lineTo(ox + tW * 0.62, yTop - 4);
          ctx.lineTo(ox + tW * 0.54, yBot + jitter);
          ctx.quadraticCurveTo(ox, yBot + 7 + jitter, ox - tW * 0.54, yBot + jitter);
          ctx.closePath();
          ctx.fill();

          // Ink hatching lines following straw direction
          ctx.strokeStyle = '#5B3E1F';
          ctx.globalAlpha = 0.42;
          ctx.lineWidth = 1.25;
          for (let h = -3; h <= 3; h++) {
            const hx = ox + h * (tW * 0.14);
            ctx.beginPath();
            ctx.moveTo(hx + (rand() - 0.5) * 2, yTop);
            ctx.lineTo(hx + (rand() - 0.5) * 4, yBot + jitter - 1);
            ctx.stroke();
          }

          // Scallop bottom ink edge
          ctx.strokeStyle = '#3B2616';
          ctx.globalAlpha = 0.65;
          ctx.lineWidth = 1.8;
          ctx.beginPath();
          ctx.moveTo(ox - tW * 0.54, yBot + jitter);
          ctx.quadraticCurveTo(ox, yBot + 7 + jitter, ox + tW * 0.54, yBot + jitter);
          ctx.stroke();
          ctx.restore();
        });
      }
    }

    return finalizeTexture(canvas);
  });
}

/** Cozy twisted oak bark with vertical grain & subtle mossy lichen specks. */
export function getBarkTexture(): THREE.Texture {
  return getOrCreate('bark', '#6E4B32', () => {
    const size = 256;
    const { canvas, ctx } = makeCanvas(size, size);
    const rand = mulberry32(8089);

    ctx.fillStyle = '#6E4B32';
    ctx.fillRect(0, 0, size, size);

    paintWatercolorWash(
      ctx,
      size,
      size,
      50,
      ['#593B25', '#7E583D', '#4A301E', '#856044'],
      rand,
      14,
      44,
      0.2,
      0.38,
      0
    );

    // Flowing vertical bark ridges & deep fissures
    const ridges = 22;
    for (let i = 0; i < ridges; i++) {
      const bx = (i / ridges) * size + (rand() - 0.5) * 5;
      const amp = 4 + rand() * 5;
      const phase = rand() * Math.PI * 2;
      const freq = 1 + Math.floor(rand() * 2);
      drawWrapped(size, size, bx, size * 0.5, amp + 6, (cx) => {
        ctx.save();
        // Dark fissure groove
        ctx.strokeStyle = '#332014';
        ctx.globalAlpha = 0.62;
        ctx.lineWidth = 2.0 + rand() * 1.8;
        ctx.beginPath();
        for (let y = 0; y <= size; y += 8) {
          const x = cx + Math.sin((y / size) * Math.PI * 2 * freq + phase) * amp;
          if (y === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();

        // Warm sunlit ridge highlight beside groove
        ctx.strokeStyle = '#9A7250';
        ctx.globalAlpha = 0.34;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        for (let y = 0; y <= size; y += 8) {
          const x = cx + 3 + Math.sin((y / size) * Math.PI * 2 * freq + phase) * amp;
          if (y === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
        ctx.restore();
      });
    }

    // Subtle lichen & moss dabs
    for (let i = 0; i < 20; i++) {
      const x = rand() * size;
      const y = rand() * size;
      drawWrapped(size, size, x, y, 10, (cx, cy) => {
        ctx.save();
        ctx.fillStyle = rand() > 0.4 ? '#788F52' : '#96A670';
        ctx.globalAlpha = 0.38;
        ctx.beginPath();
        ctx.ellipse(cx, cy, 4 + rand() * 6, 3 + rand() * 5, rand() * Math.PI, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      });
    }

    return finalizeTexture(canvas);
  });
}

/**
 * Seamless cotton parchment grain + watercolor tooth map.
 * RGB = subtle paper fibers centered bright (~0.92–1.0) for multiply blending.
 * A   = soft cloud blotch density for organic watercolor bloom edges.
 */
export function getParchmentGrainTexture(): THREE.Texture {
  return getOrCreate('parchmentGrain', '#F4EBDC', () => {
    const size = 512;
    const { canvas, ctx } = makeCanvas(size, size);
    const rand = mulberry32(9091);

    ctx.fillStyle = 'rgb(240, 234, 224)';
    ctx.fillRect(0, 0, size, size);

    // Subtle cotton cloud tooth
    paintWatercolorWash(
      ctx,
      size,
      size,
      90,
      ['rgb(252,248,240)', 'rgb(220,210,192)', 'rgb(236,228,214)', 'rgb(208,196,176)'],
      rand,
      18,
      68,
      0.18,
      0.34,
      0.0
    );

    // Fine crisscrossing paper fibers
    for (let i = 0; i < 650; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const len = 6 + rand() * 18;
      const ang = rand() * Math.PI * 2;
      const dark = rand() > 0.45;
      ctx.save();
      ctx.strokeStyle = dark ? 'rgba(130, 102, 72, 0.12)' : 'rgba(255, 250, 240, 0.18)';
      ctx.lineWidth = 0.8 + rand() * 0.6;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
      ctx.stroke();
      ctx.restore();
    }

    // Subtle pen-grain speckles & foxing dots
    for (let i = 0; i < 420; i++) {
      const x = rand() * size;
      const y = rand() * size;
      ctx.fillStyle =
        rand() > 0.25 ? 'rgba(115, 88, 60, 0.11)' : 'rgba(75, 54, 38, 0.16)';
      ctx.beginPath();
      ctx.arc(x, y, 0.6 + rand() * 1.1, 0, Math.PI * 2);
      ctx.fill();
    }

    // Bake soft low-frequency blotch mask into Alpha for watercolor edge wobble
    const img = ctx.getImageData(0, 0, size, size);
    const data = img.data;
    for (let y = 0; y < size; y++) {
      const ny = (y / size) * Math.PI * 2;
      for (let x = 0; x < size; x++) {
        const nx = (x / size) * Math.PI * 2;
        const idx = (y * size + x) * 4;
        const wave =
          Math.sin(nx * 2.0 + Math.cos(ny * 3.0)) * 0.35 +
          Math.cos(ny * 4.0 - Math.sin(nx * 2.0)) * 0.35 +
          Math.sin((nx + ny) * 5.0) * 0.30;
        const grain = (data[idx] - 220) / 40;
        const blotch = Math.max(0, Math.min(1, 0.5 + wave * 0.32 + grain * 0.18));
        data[idx + 3] = Math.round(blotch * 255);
      }
    }
    ctx.putImageData(img, 0, 0);

    return finalizeTexture(canvas);
  });
}

/** Soft dark-brown ink radial fade for feathered contact shadows. */
export function getSoftShadowTexture(): THREE.Texture {
  return getOrCreate('softShadow', '#241A13', () => {
    const size = 128;
    const { canvas, ctx } = makeCanvas(size, size);
    const half = size * 0.5;
    const grad = ctx.createRadialGradient(half, half, 0, half, half, half);
    grad.addColorStop(0.0, 'rgba(36, 26, 19, 0.88)');
    grad.addColorStop(0.42, 'rgba(36, 26, 19, 0.58)');
    grad.addColorStop(0.72, 'rgba(36, 26, 19, 0.22)');
    grad.addColorStop(1.0, 'rgba(36, 26, 19, 0.0)');
    ctx.clearRect(0, 0, size, size);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
    return finalizeTexture(canvas, THREE.ClampToEdgeWrapping, THREE.ClampToEdgeWrapping);
  });
}

/** Warm cream-to-amber-to-transparent radial bloom for additive glow halo sprites. */
export function getGlowHaloTexture(): THREE.Texture {
  return getOrCreate('glowHalo', '#FFB85C', () => {
    const size = 128;
    const { canvas, ctx } = makeCanvas(size, size);
    const half = size * 0.5;
    const grad = ctx.createRadialGradient(half, half, 0, half, half, half);
    grad.addColorStop(0.0, 'rgba(255, 244, 212, 0.95)');
    grad.addColorStop(0.24, 'rgba(255, 204, 118, 0.62)');
    grad.addColorStop(0.54, 'rgba(255, 160, 68, 0.24)');
    grad.addColorStop(0.82, 'rgba(255, 132, 48, 0.06)');
    grad.addColorStop(1.0, 'rgba(255, 120, 40, 0.0)');
    ctx.clearRect(0, 0, size, size);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
    return finalizeTexture(canvas, THREE.ClampToEdgeWrapping, THREE.ClampToEdgeWrapping);
  });
}

/** Dispose all cached procedural textures and clear the cache. */
export function disposeAllTextures(): void {
  for (const tex of textureCache.values()) {
    tex.dispose();
  }
  textureCache.clear();
}
