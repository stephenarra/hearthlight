// Takes pictures of the bosses from the game's own board, to compare with their paintings in public/art/portraits/.
//   SIZE=900x900 node scripts/shots.mjs portraits-tour.mjs     writes balance-reports/shots/portraits/<name>.jpg
//   OUT=<folder> writes somewhere else.
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
const here = (p) => fileURLToPath(new URL(p, import.meta.url));
const OUT = process.env.OUT ?? here('../balance-reports/shots/portraits');
// A map with both relics out in the open
const save = JSON.stringify({ version: 5, seed: 9003, day: 1, modifier: null, entries: [] });
/** `wide`: how much of the map fits across, in tiles. `up`: how far up the thing its middle is. `turn`: which way it faces. */
const PICTURES = {
  pale_stag: { wide: 1.75, up: 0.62, turn: 0.95 }, root_brute: { wide: 1.75, up: 0.48, turn: 0.45 },
};

export default async ({ ev, sleep, click }) => {
  mkdirSync(OUT, { recursive: true });
  const until = async (x) => { for (let i = 0; i < 100 && !(await ev(x)); i++) await sleep(200); };
  const has = (t) => `[...document.querySelectorAll('button')].some(b=>b.textContent.includes('${t}'))`;
  await until(has('Play'));
  await ev(`(()=>{localStorage.clear();localStorage.setItem('game.run', ${JSON.stringify(save)}); window.addEventListener('pagehide', e=>e.stopImmediatePropagation(), true); location.reload()})()`);
  await sleep(600); await until(has('Continue')); await sleep(1500); await click('Continue'); await until(has('Start night')); await sleep(2000);
  // An empty field in daylight
  await ev(`(()=>{
    const e=__engine, sim=__sim; window.requestAnimationFrame=()=>0; cancelAnimationFrame(e.rafId); e.updateQualityGovernor=()=>{};
    window.__relics=Object.fromEntries(sim.grid.flat().filter(t=>t.relic).map(t=>[t.relic,{...t.gridPos}]));
    const fire=sim.grid.flat().find(t=>t.tileId==='fire');
    for(const t of sim.grid.flat()) if(t!==fire) t.tileId='meadow';
    fire.baseLightRadius=20;
    const r=Object.values(__relics), G=sim.grid.length;
    const room=sim.grid.flat().filter(t=>t!==fire&&!t.isCliff&&!t.isBramble&&t.terrain!=='creek').map(t=>t.gridPos)
      .map(p=>({p,d:Math.min(p.x+1,p.y+1,G-p.x,G-p.y,...sim.grid.flat().filter(t=>t===fire||t.isCliff||t.isBramble||t.terrain==='creek'||t.relic).map(t=>Math.hypot(t.gridPos.x-p.x,t.gridPos.y-p.y)))})).sort((a,b)=>b.d-a.d);
    window.__at=room[0].p;
    e.pathLabelLayer.visible=false; e.syncPathLabels=()=>{}; if(e.storyCritters) { e.storyCritters.update=()=>{}; for(const k of ['group','root','layer']) if(e.storyCritters[k]) e.storyCritters[k].visible=false; }
    sim.wavePlan={...sim.wavePlan, groups:[]}; sim.phase='NIGHT_PHASE'; sim.isPaused=true; sim.pendingSpawns=[]; sim.enemies=[];
    Object.defineProperty(sim,'nightFactor',{get:()=>0,set(){}}); e.showLight(0); e.turnLight=()=>{};
    sim.recomputePathNetwork(true);
    window.__show=(name)=>{ sim.enemies=[]; sim.relicAwake=__relics[name]?name:null;
      if(!__relics[name]) sim.spawnEnemy({time:0,kind:name,pathheadIndex:0,edge:'west',spawnPos:__at,path:[__at,{x:__at.x+1,y:__at.y}]}); };
    window.__look=(name,wide,up)=>{ const q=__relics[name]??__at, N=sim.grid.length, c=e.camera;
      const y=e.getElevationAtContinuous(q.x,q.y)+up, V=c.position.constructor, mid=new V(q.x-(N-1)/2,y,q.y-(N-1)/2);
      const dir=new V(); c.getWorldDirection(dir); c.clearViewOffset?.(); c.position.copy(mid).addScaledVector(dir,-30); c.fov=2*Math.atan(wide/2/30)*180/Math.PI; c.updateProjectionMatrix(); c.updateMatrixWorld(true); };
    e.updateCameraTransform=()=>{ if(window.__view) __look(...__view); };
    window.__step=(n,turn)=>{ for(let i=0;i<n;i++){ for(const m of sim.enemies){ m.pos={...__at}; m.pathIndex=1; m.hp=m.maxHp; m.facingAngle=turn; } e.loop(e.lastFrameMs+16.6667);} };
  })()`);
  for (const [name, p] of Object.entries(PICTURES)) {
    await ev(`window.__view=['${name}',${p.wide},${p.up}]; __show('${name}'); __step(5,${p.turn ?? 0})`); await sleep(2000);
    await ev(`__step(200,${p.turn ?? 0})`);
    writeFileSync(`${OUT}/${name}.jpg`, Buffer.from(await ev(`(()=>{const c=__engine.renderer.domElement,s=Math.min(c.width,c.height),o=document.createElement('canvas');o.width=o.height=512;__step(1,${p.turn ?? 0});o.getContext('2d').drawImage(c,(c.width-s)/2,(c.height-s)/2,s,s,0,0,512,512);return o.toDataURL('image/jpeg',0.86).slice(23)})()`), 'base64'));
    console.log('took ' + name);
  }
};
