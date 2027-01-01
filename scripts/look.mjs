// Takes the same pictures of the same village every time, so a change to how things are painted can be judged.
//   npm run look -- keep    before a change: take the pictures and keep them
//   npm run look            after it: take them again, and say how far each one moved
//   npm run look -- time    how long a frame takes, alone on the machine
// Pictures go to balance-reports/look/. The clock is held still, so unchanged code moves a picture by less than 0.5.
import { spawn } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { inflateSync } from 'node:zlib';
import { createServer } from 'vite';

const job = process.argv[2] ?? 'now';
const root = fileURLToPath(new URL('..', import.meta.url));
const dir = (name) => join(root, 'balance-reports/look', name);
const APP_PORT = Number(process.env.APP_PORT ?? 5187);

/** A screenshot as rows of bytes. Canvas PNGs are always 8 bits a channel and not interlaced. */
function pixels(file) {
  const b = readFileSync(file), data = [];
  let w = 0, h = 0, n = 4;
  for (let o = 8; o < b.length;) {
    const size = b.readUInt32BE(o), type = b.toString('latin1', o + 4, o + 8), chunk = b.subarray(o + 8, o + 8 + size);
    if (type === 'IHDR') { w = chunk.readUInt32BE(0); h = chunk.readUInt32BE(4); n = chunk[9] === 6 ? 4 : 3; }
    if (type === 'IDAT') data.push(chunk);
    o += 12 + size;
  }
  const raw = inflateSync(Buffer.concat(data)), row = w * n, out = new Uint8Array(row * h);
  for (let y = 0; y < h; y++) {
    const filter = raw[y * (row + 1)];
    for (let x = 0; x < row; x++) {
      const i = y * row + x, left = x >= n ? out[i - n] : 0, up = y ? out[i - row] : 0, corner = x >= n && y ? out[i - row - n] : 0;
      const p = left + up - corner, a = Math.abs(p - left), c = Math.abs(p - up), d = Math.abs(p - corner);
      const guess = [0, left, up, (left + up) >> 1, a <= c && a <= d ? left : c <= d ? up : corner][filter];
      out[i] = raw[y * (row + 1) + 1 + x] + guess;
    }
  }
  return { w, h, n, out };
}

function compare(name) {
  const [a, b] = ['before', 'now'].map((d) => pixels(join(dir(d), name + '.png')));
  if (a.w !== b.w || a.h !== b.h) return 'not the same size';
  let sum = 0, far = 0;
  for (let i = 0; i < a.w * a.h; i++) {
    let d = 0;
    for (let c = 0; c < 3; c++) d = Math.max(d, Math.abs(a.out[i * a.n + c] - b.out[i * b.n + c]));
    sum += d; far += d > 8;
  }
  const mean = sum / a.w / a.h;
  // Ink drips and smoke fall by chance, and alone can move a night by 0.4
  return `${mean < 0.5 ? 'the same' : 'CHANGED '}  moved ${mean.toFixed(2)} of 255, ${(100 * far / a.w / a.h).toFixed(1)}% clearly different`;
}

const shots = (part, port, size, scale) => new Promise((done) => {
  const child = spawn(process.execPath, ['scripts/shots.mjs', './look/tour.mjs'], {
    cwd: root, stdio: ['ignore', 'pipe', 'inherit'],
    env: { ...process.env, APP_PORT, PORT: port, SIZE: size, SCALE: scale, PART: part, OUT: dir(job === 'keep' ? 'before' : job === 'time' ? 'time' : 'now') },
  });
  let said = '';
  child.stdout.on('data', (d) => { said += d; });
  child.on('exit', (code) => done({ said: said.trim(), ok: code === 0 && said.includes('errors: []') }));
});

const server = await createServer({ root, cacheDir: join(tmpdir(), 'unfaded-wood-look'), logLevel: 'error', server: { port: APP_PORT, strictPort: true, watch: null, hmr: false } });
await server.listen();
try {
  if (job === 'time') {
    const { said, ok } = await shots('time', 9441, '1280x720', 2);
    console.log(said); process.exitCode = ok ? 0 : 1;
  } else {
    const parts = await Promise.all([shots('day', 9441, '1280x720', 2), shots('night', 9442, '1280x720', 2), shots('phone', 9443, '390x780', 3)]);
    const names = parts.flatMap((p) => p.said.split('\n').filter((l) => l.startsWith('took ')).map((l) => l.slice(5)));
    for (const p of parts) if (!p.ok) { console.log(p.said); process.exitCode = 1; }
    for (const n of names) console.log(n.padEnd(14), job === 'keep' ? 'kept' : existsSync(join(dir('before'), n + '.png')) ? compare(n) : 'nothing kept to compare with');
    console.log('Pictures: ' + dir(job === 'keep' ? 'before' : 'now'));
  }
} finally { await server.close(); }
