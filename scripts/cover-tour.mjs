// Pictures of raiders walking into the light, to choose public/cover.jpg from (link previews and the loading screen).
//   JOURNAL=7 MODIFIER=none npm run --silent balance -- 1 habit > save.json
//   SIZE=1200x630 SAVE=save.json OUT=<folder> node scripts/shots.mjs ./cover-tour.mjs
// Env: ZOOM (1 is the game's own view, smaller is closer), AT (x,z on the board), FROM (frames before the first picture), EVERY (frames between pictures), COUNT.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';

export default async ({ ev, sleep, click }) => {
  const { OUT, SAVE, ZOOM = 1, AT = '0,0', FROM = 60, EVERY = 20, COUNT = 12 } = process.env, [x, z] = AT.split(',').map(Number);
  const save = readFileSync(SAVE, 'utf8').trim();
  mkdirSync(OUT, { recursive: true });
  const until = async (test) => { for (let i = 0; i < 100; i++) { if (await ev(test)) return; await sleep(200); } throw new Error('never saw ' + test); };
  const button = (text) => `[...document.querySelectorAll('button')].some(b=>b.textContent.includes('${text}'))`;
  await until(button('Play'));
  await ev(`(()=>{localStorage.clear();localStorage.setItem('game.run', ${JSON.stringify(save)}); window.addEventListener('pagehide', e=>e.stopImmediatePropagation(), true); location.reload()})()`);
  await sleep(600); await until(button('Continue')); await click('Continue');
  await until(`__sim.phase==='DAY_PHASE'`); await sleep(1500); await click('Got it');
  await click('Start night'); await until(`__sim.phase==='NIGHT_PHASE'`);
  // The clock is ours from here. Health bars and numbers are for playing, not for a picture
  await ev(`(()=>{const e=__engine; window.requestAnimationFrame=()=>0; cancelAnimationFrame(e.rafId); e.updateQualityGovernor=()=>{};
    e.effects.spawnFloatingText=()=>{};
    window.__step=(n)=>{for(let i=0;i<n;i++) e.loop(e.lastFrameMs+16.6667)};
    __step(${FROM}); __engine.setView({x:${x},z:${z},distance:e.currentView().distance*${ZOOM}})})()`);
  for (let i = 0; i < COUNT; i++) {
    await ev(`__step(${EVERY})`);
    writeFileSync(`${OUT}/${String(i).padStart(2, '0')}.png`, Buffer.from(await ev(`(()=>{const e=__engine; e.scene.traverse(o=>{const s=o.userData.hpBar?.sprite; if(s) Object.defineProperty(s,'visible',{get:()=>false,set(){},configurable:true})}); e.loop(e.lastFrameMs+.01); return e.renderer.domElement.toDataURL('image/png').slice(22)})()`), 'base64'));
    console.log(i, await ev(`JSON.stringify(__sim.enemies.map(r=>[r.kind,Math.round(r.hp),r.gridPos??r.pos??[r.x,r.y]])).slice(0,300)`));
  }
};
