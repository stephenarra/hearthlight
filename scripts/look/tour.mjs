// The moments scripts/look.mjs takes. PART = day, night, phone or time.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
const save = readFileSync(new URL('./run.json', import.meta.url), 'utf8').trim();

export default async ({ ev, sleep, click }) => {
  const { OUT, PART } = process.env;
  mkdirSync(OUT, { recursive: true });
  const until = async (x) => { for (let i = 0; i < 150 && !(await ev(x)); i++) await sleep(200); if (!(await ev(x))) throw new Error('never saw ' + x); };
  const has = (t) => `[...document.querySelectorAll('button')].some(b=>b.textContent.includes('${t}'))`;
  await until(has('Play'));
  await ev(`(()=>{localStorage.clear();localStorage.setItem('game.run', ${JSON.stringify(save)}); window.addEventListener('pagehide', e=>e.stopImmediatePropagation(), true); location.reload()})()`);
  await sleep(600); await until(has('Continue')); await sleep(1500); await click('Continue'); await sleep(2500); await click('Got it'); await sleep(2500);
  // From here the clock and the dice are ours, and nothing that wanders is shown
  await ev(`(()=>{const e=__engine; window.requestAnimationFrame=()=>0; cancelAnimationFrame(e.rafId);
    let s=1; Math.random=()=>{s=(s*16807)%2147483647; return s/2147483647};
    e.updateQualityGovernor=()=>{}; e.elapsedTime=50; const gl=e.renderer.getContext();
    window.__step=(n)=>{for(let i=0;i<n;i++){ e.storyCritters.group.visible=false; e.loop(e.lastFrameMs+16.6667);} };
    window.__shot=()=>{__step(1); return e.renderer.domElement.toDataURL('image/png').slice(22)};
    window.__time=(n)=>{const t=[],px=new Uint8Array(4); for(let i=0;i<n;i++){const a=performance.now(); __step(1); gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,px); t.push(performance.now()-a);} t.sort((a,b)=>a-b); return 'half under '+t[n>>1].toFixed(1)+' ms, 9 in 10 under '+t[Math.floor(n*.9)].toFixed(1)+' ms'};
  })()`);
  const step = (n) => ev(`__step(${n})`);
  const at = async (name, frames = 60) => {
    if (PART === 'time') return console.log(name.padEnd(12), await ev(`__time(${frames})`));
    const n = PART === 'phone' ? 'phone-' + name : name;
    writeFileSync(`${OUT}/${n}.png`, Buffer.from(await ev('__shot()'), 'base64')); console.log('took ' + n);
  };
  await step(90);
  if (PART !== 'night') await at('day');
  if (PART === 'day') {
    await ev(`(()=>{const v=__engine.currentView(); window.__view={...v}; __engine.setView({x:0,z:0,distance:v.distance*0.5})})()`);
    await step(60); await at('zoomed-in');
    await ev(`(()=>{__engine.setView(__view); for(const t of __sim.grid.flat()) if(['lantern','acorn_tower','beehive','fire'].includes(t.tileId)) t.baseLightRadius=9; __sim.recomputePathNetwork(true)})()`);
    await step(200); return at('all-lit');
  }
  await click('Start night'); await sleep(300);
  await step(45); if (PART !== 'phone') await at('nightfall', 45);
  await step(300); await at('night');
  // The run is lost: every light goes out and the ink closes over the map
  await ev(`__sim.phase='GAME_OVER'`); await step(300); await at('lost');
};
