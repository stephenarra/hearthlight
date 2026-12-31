// Title, a saved Day 6, a raider's hits, and the night, for one menu map: SEED=14 node scripts/shots.mjs tour9.mjs
// Needs that map's saved run first:
//   mkdir -p balance-reports/shots && JOURNAL=6 npm run -s balance -- 14 > balance-reports/shots/run-g14.json
import { readFileSync } from 'node:fs';
export default async ({ ev, shot, click, sleep }) => {
  const d = process.env.SEED;
  const until = async (x) => { for (let i = 0; i < 100 && !(await ev(x)); i++) await sleep(250); };
  const has = (t) => `[...document.querySelectorAll('button')].some(b=>b.textContent.includes('${t}'))`;
  await until(has('Start run'));
  await ev(`(()=>{localStorage.clear();localStorage.setItem('game.run', ${JSON.stringify(readFileSync(new URL(`../balance-reports/shots/run-g${d}.json`, import.meta.url), 'utf8').trim())}); window.addEventListener('pagehide', e=>e.stopImmediatePropagation(), true); location.reload()})()`);
  await sleep(500); await until(has('Resume')); await sleep(2500); await shot(`f${d}-title`); await click('Resume'); await sleep(3500); await click('Got it'); await sleep(300); await shot(`f${d}-day6`);
  await ev(`document.querySelector('.raider-row button')?.click()`); await sleep(900); await shot(`f${d}-hits`);
  await ev(`document.querySelector('.raider-row button')?.click()`); if (process.env.RULE) { await click('Map rule'); await sleep(400); await shot(`f${d}-rule`); await ev(`document.querySelector('#map-rule')?.hidePopover()`); }
  await ev(`document.querySelectorAll('[popover]').forEach(p=>p.matches(':popover-open')&&p.hidePopover())`); await click('Start night'); await sleep(5500); await shot(`f${d}-night`);
  await ev(`__sim.startGame(${d})`); await sleep(3000); await shot(`f${d}-day1`);
};
