// A crowded board, to compare the buildings with each other: node scripts/shots.mjs lineup-tour.mjs
export default async ({ ev, shot, click, sleep }) => {
  const until = async (x) => { for (let i = 0; i < 80 && !(await ev(x)); i++) await sleep(250); };
  await until(`[...document.querySelectorAll('button')].some(b=>b.textContent.includes('Start run'))`); await sleep(1000);
  await click('Start run'); await sleep(2500); await click('Got it');
  console.log(await ev(`(()=>{const g=__sim.grid; let n=0; const f=g.flat().find(t=>t.tileId==='fire').gridPos;
    for (const t of g.flat()) { const {x,y}=t.gridPos, d=Math.hypot(x-f.x,y-f.y);
      if (t.terrain==='creek' && (x+y)%2 && d<5) { t.tileId='bridge'; t.placed=true; continue; }
      if (t.tileId!=='meadow'||t.terrain==='creek'||t.isBramble||t.relic||d>4.3) continue;
      t.tileId=['acorn_tower','beehive','lantern'][(x+2*y)%3]; t.baseLightRadius=1.6; n++; }
    __sim.recomputePathNetwork(true); return n})()`));
  await sleep(2500); await shot('lineup');
  await ev(`document.querySelector('[aria-label*="oom in"]')?.click()`); await ev(`document.querySelector('[aria-label*="oom in"]')?.click()`); await sleep(1000); await shot('lineup-near');
};
