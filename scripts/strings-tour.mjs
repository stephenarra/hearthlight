// Day 1 placing preview, a busy Day 6 and its night: SEED=14 APP_PORT=5195 node scripts/shots.mjs tree-tour.mjs
import { readFileSync } from 'node:fs';
export default async ({ ev, shot, click, sleep, send }) => {
  const d = process.env.SEED ?? '14';
  const until = async (x) => { for (let i = 0; i < 100 && !(await ev(x)); i++) await sleep(250); };
  const has = (t) => `[...document.querySelectorAll('button')].some(b=>b.textContent.includes('${t}'))`;
  await until(has('Start run')); await sleep(1500); await shot('title');
  if (process.env.PART === 'aim') {
  await click('Start run'); await sleep(2500); await click('Got it');
  const lantern = `[...document.querySelectorAll('.hud-hand-card')].find(b=>b.textContent.includes('Lantern'))`;
  for (let i = 0; i < 20 && !(await ev(`${lantern}?.getAttribute('aria-pressed') === 'true'`)); i++) { await ev(`${lantern}?.click()`); await sleep(250); }
  const seen = {};
  for (const [x, y] of [[960,560],[700,390],[690,360],[860,400],[640,470]]) {
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y }); await sleep(600);
    const m = await ev(`document.querySelector('.map-note')?.textContent ?? ''`);
    const k = /closer/.test(m) ? 'far' : /confirm|hits|light|^$/i.test(m) ? 'near' : ''; console.log(x, y, m);
    if (k && !seen[k]) { seen[k] = 1; await shot('aim-' + k); }
    if (seen.far && seen.near) break;
  }
  return;
  }
  await ev(`(()=>{localStorage.clear();localStorage.setItem('game.run', ${JSON.stringify(readFileSync(new URL(`../balance-reports/shots/run-g${d}.json`, import.meta.url), 'utf8').trim())}); window.addEventListener('pagehide', e=>e.stopImmediatePropagation(), true); location.reload()})()`);
  await sleep(500); await until(has('Resume')); await sleep(1500); await click('Resume'); await sleep(3000); await click('Got it'); await sleep(400); await shot('day6'); await ev(`document.querySelector('[aria-label*="oom in"]')?.click()`); await ev(`document.querySelector('[aria-label*="oom in"]')?.click()`); await sleep(900); await shot('day6-near');
  await click('Start night'); await sleep(5000); await shot('night');
};
