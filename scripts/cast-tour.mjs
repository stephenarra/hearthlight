// Every animal standing still, in the light and in the dark: node scripts/shots.mjs cast-tour.mjs
// Pictures go to balance-reports/look/cast, or to OUT
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
const here = (p) => fileURLToPath(new URL(p, import.meta.url));
const OUT = process.env.OUT ?? here('../balance-reports/look/cast');
const save = readFileSync(here('./look/run.json'), 'utf8').trim();

export default async ({ ev, sleep, click }) => {
  mkdirSync(OUT, { recursive: true });
  const until = async (x) => { for (let i = 0; i < 150 && !(await ev(x)); i++) await sleep(200); };
  const has = (t) => `[...document.querySelectorAll('button')].some(b=>b.textContent.includes('${t}'))`;
  await until(has('Play'));
  await ev(`(()=>{localStorage.clear();localStorage.setItem('game.run', ${JSON.stringify(save)}); window.addEventListener('pagehide', e=>e.stopImmediatePropagation(), true); location.reload()})()`);
  await sleep(600); await until(has('Continue')); await sleep(1500); await click('Continue'); await sleep(2500); await click('Got it'); await sleep(1500);
  await click('Start night'); await sleep(500);
  await ev(`(()=>{
    const e=__engine, sim=__sim; window.requestAnimationFrame=()=>0; cancelAnimationFrame(e.rafId); e.updateQualityGovernor=()=>{};
    const fire=sim.grid.flat().find(t=>t.tileId==='fire');
    // An empty field, with one tower so the Squirrel comes
    let tower=false;
    for(const t of sim.grid.flat()) { if(t===fire||t.isCliff) continue; if(t.tileId==='acorn_tower'&&!tower){tower=true;continue} if(t.tileId!=='meadow') t.tileId='meadow'; }
    const f=fire.gridPos, at=(a,b)=>({x:f.x+a,y:f.y+b});
    const cast=[['weasel',at(-2,1)],['raccoon',at(-3,1)],['boar',at(-4,1)],['mole',at(-3,-1)],['pale_stag',at(-5,0)],['root_brute',at(-6,1)]];
    sim.pendingSpawns=[]; sim.enemies=[];
    for(const [kind,pos] of cast) { sim.spawnEnemy({time:0,kind,pathheadIndex:0,edge:'west',spawnPos:pos,path:[pos,{x:pos.x+1,y:pos.y}]}); const n=sim.enemies.at(-1); n.home=pos; }
    window.__hold=()=>{ for(const n of sim.enemies){ n.pos={...n.home}; n.pathIndex=1; n.burrowed=false; n.surfaceIndex=-1; n.hp=n.maxHp; n.hitFlashTimer=0; n.facingAngle=0.6; }
      const find=(k)=>e.unitGroup.children.find(u=>u.name.endsWith(k))?.position, w=find('weasel'), r=find('raccoon'); if(!w||!r) return;
      const tile=w.x-r.x; e.storyCritters.actors.forEach((a,i)=>{ a.tile=at(1-i,1); a.route=[]; a.wait=99; a.position.set(w.x+tile*(3-i*1.1),w.y,w.z+tile*0.3); }); };
    window.__light=(r)=>{ for(const t of sim.grid.flat()) if(t.tileId==='fire'||t.tileId==='lantern') t.baseLightRadius=r; sim.recomputePathNetwork(true); };
    window.__step=(n)=>{for(let i=0;i<n;i++){__hold(); e.loop(e.lastFrameMs+16.6667);} };
  })()`);
  const shot = async (n) => { writeFileSync(`${OUT}/${n}.png`, Buffer.from(await ev(`(()=>{__step(1); return __engine.renderer.domElement.toDataURL('image/png').slice(22)})()`), 'base64')); console.log('took ' + n); };
  console.log(await ev(`JSON.stringify([__sim.phase, __sim.enemies.map(n=>n.kind)])`));
  await ev('__step(5)'); await sleep(2500); // the models load
  const near = `(()=>{const v=__engine.currentView(), u=__engine.unitGroup.children.find(u=>/raccoon/.test(u.name)).position; __engine.setView({x:u.x,z:u.z,distance:v.distance*0.45})})()`;
  for (const [name, light] of [['light', 12], ['dark', 0]]) {
    if (process.env.PART && process.env.PART !== name) continue;
    await ev(`__light(${light}); __step(200)`); await shot(name);
    await ev(`window.__v={...__engine.currentView()}; ${near}`); await ev('__step(50)'); await shot(name + '-close'); await ev('__engine.setView(__v)');
  }
};
