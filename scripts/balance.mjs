// Bots play whole runs under each modifier, and this prints how often each way of playing wins.
//   npm run balance                  every modifier in play, plus none (about a minute)
//   npm run balance -- --quick       fewer maps, for a fast look
//   npm run balance -- <out.json> <maps> <offset> "none|free,alt,third" "bees|free,blindModifier" ...
// Each map is played once with Moles and once with Boars. "menu" as the offset plays the menu maps with their own raiders.
// Policies: free (plans with all it knows), blindModifier (ignores the modifier), alt and habit (fixed card recipes),
// and the others listed in bot.ts.
// Results go to balance-reports/, or to <out.json> when given. Env: W = search width (6), JOBS = bots at once (6).
//   JOURNAL=<day> npm run balance -- <seed> [policy]   prints a run's checkpoint at that day, for replay
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { rolldown } from 'rolldown';

const root = fileURLToPath(new URL('..', import.meta.url));
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'balance-bots-'));
process.on('exit', () => fs.rmSync(tmp, { recursive: true, force: true }));
async function bundle(input, name) {
  const file = path.join(tmp, name);
  const b = await rolldown({ input: path.join(root, input), platform: 'node' });
  await b.write({ file, format: 'esm' });
  await b.close();
  return file;
}
const file = await bundle('scripts/bot.ts', 'bot.mjs');

let args = process.argv.slice(2);
if (process.env.JOURNAL) {
  const [seed = '14', policy = 'free'] = args;
  process.exit(spawnSync(process.execPath, [file, policy, process.env.W ?? '6', seed], { stdio: 'inherit' }).status ?? 1);
}
if (!args.length || (args.length === 1 && args[0] === '--quick')) {
  const { MODIFIERS_IN_PLAY } = await import(pathToFileURL(await bundle('src/game/rules.ts', 'rules.mjs')).href);
  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  args = [path.join(root, 'balance-reports', `balance-${stamp}.json`), args.length ? '16' : '64', '101',
    ...['none', ...MODIFIERS_IN_PLAY].map((modifier) => `${modifier}|free,blindModifier,alt,habit`)];
}
const [out, n, off, ...cfgs] = args;
const menu = off === 'menu';
if (!cfgs.length || (!menu && !(Number(n) > 0 && Number.isFinite(Number(off))))) {
  console.error('Usage: npm run balance [-- --quick]  or  npm run balance -- <out.json> <maps> <offset|menu> "<rule>|<policy>,..." ...');
  process.exit(1);
}
fs.mkdirSync(path.dirname(path.resolve(out)), { recursive: true });

const seeds = menu ? [14, 1, 12, 9003] : Array.from({ length: +n }, (_, i) => +off + i * 37);
const res = [];
const errs = [];
const tasks = cfgs.flatMap((c) => {
  const [label, pol] = c.split('|');
  return pol.split(',').flatMap((p) => (menu ? [''] : ['mole', 'boar']).flatMap((raider) => {
    const S = 8, t = [];
    for (let i = 0; i < seeds.length; i += S) t.push({ label, p, raider, s: seeds.slice(i, i + S) });
    return t;
  }));
});
const one = (t) => new Promise((ok) => {
  const c = spawn(process.execPath, [file, t.p, process.env.W ?? '6', t.s.join()], { env: { ...process.env, MODIFIER: t.label, RAIDER: t.raider } });
  let o = '', e = '';
  c.stdout.on('data', (x) => o += x);
  c.stderr.on('data', (x) => e += x);
  c.on('close', () => {
    try { for (const r of JSON.parse(o).R) res.push({ ...r, label: t.label, policy: t.p, raider: t.raider }); }
    catch { errs.push(`${t.label} ${t.p} ${e.split('\n').find((l) => /Error/.test(l)) ?? e.slice(0, 200)}`); }
    ok();
  });
});
const t0 = Date.now();
await Promise.all(Array.from({ length: +(process.env.JOBS ?? 6) }, async () => { while (tasks.length) await one(tasks.shift()); }));
fs.writeFileSync(out, JSON.stringify(res));

const pc = (R) => R.length ? Math.round(100 * R.filter((r) => r.won).length / R.length) : NaN;
const av = (R, f) => (R.reduce((a, r) => a + f(r), 0) / R.length).toFixed(1);
for (const [g, R] of Object.entries(Object.groupBy(res, (r) => `${r.label.padEnd(16)} ${r.policy.padEnd(10)}`))) {
  const m = {};
  for (const r of R) for (const [x, v] of Object.entries(r.mix)) m[x] = (m[x] ?? 0) + v;
  const T = Object.values(m).reduce((a, b) => a + b, 0);
  console.log(`${g} ${String(pc(R)).padStart(3)}% n${R.length} (mole ${pc(R.filter((r) => r.raider === 'mole'))} boar ${pc(R.filter((r) => r.raider === 'boar'))}) A${av(R, (r) => r.a)} H${av(R, (r) => r.h)} L${av(R, (r) => r.l)} path${av(R, (r) => r.len)} lift${av(R, (r) => r.lifts)} thorn${av(R, (r) => r.thorn)} hill${av(R, (r) => r.hill)} climb${av(R, (r) => r.high)} | ${['BL', 'BB', 'LL', 'B', 'L', '-'].map((x) => `${x} ${Math.round(100 * (m[x] ?? 0) / T)}`).join(' ')}`);
}
console.log(`${((Date.now() - t0) / 1000) | 0}s · ${out}`);
if (errs.length) {
  console.error([...new Set(errs)].slice(0, 6).join('\n'));
  process.exitCode = 1;
}
