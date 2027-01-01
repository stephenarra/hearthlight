// Every screen as a phone shows it, pressed with a finger, with a list of small buttons, small words and things cut off:
//   TOUCH=1 SIZE=390x664 SCALE=2 TAG=p390- node scripts/shots.mjs phone-tour.mjs
// SAFE=47,0,34,0 adds a notch. ONLY=title,day1,day,night,end runs some of it; run the parts side by side, each with its own PORT.
// Needs a saved run first, made with today's rules (RUN picks another file in that folder):
//   mkdir -p balance-reports/shots/phone && JOURNAL=6 npm run -s balance -- 14 > balance-reports/shots/phone/run-14-6.json
import { readFileSync } from 'node:fs';
export default async ({ ev, shot, sleep, send }) => {
  const only = process.env.ONLY?.split(','), want = (part) => !only || only.includes(part);
  const until = async (x) => { for (let i = 0; i < 100; i++) { if (await ev(x)) return true; await sleep(200); } console.log('gave up waiting for', x); };
  const tapAt = async (x, y) => {
    await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] }); await sleep(40);
    await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await sleep(450);
  };
  const find = (text, sel = 'button, summary') => `[...document.querySelectorAll('${sel}')].filter(b=>b.getClientRects().length).find(b=>(b.textContent+' '+(b.getAttribute('aria-label')??'')).includes(${JSON.stringify(text)}))`;
  const tap = async (text, sel) => {
    const at = await ev(`(()=>{const b=${find(text, sel)};if(!b)return null;b.scrollIntoView({block:'nearest'});const r=b.getBoundingClientRect(),x=r.x+r.width/2,y=r.y+r.height/2;const top=document.elementFromPoint(x,y);return {x,y,free:b.contains(top)}})()`);
    if (!at) { console.log('no button:', text); return false; }
    if (!at.free) console.log('covered:', text);
    await tapAt(at.x, at.y); return true;
  };
  /** The middle of a legal spot for the chosen card, where a finger would land. */
  const spot = (kind) => ev(`(()=>{const s=__sim,e=__engine,c=e.canvas??document.querySelector('canvas'),card=s.activeCard;if(!card)return null;
    const all=[];for(let y=0;y<innerHeight;y+=6)for(let x=0;x<innerWidth;x+=6){if(document.elementFromPoint(x,y)!==c)continue;const t=e.raycastGridTile({clientX:x,clientY:y});if(t&&!s.canLiftPath(t)&&s.canPlaceCard(t,card).valid)all.push({x,y,k:t.x+','+t.y})}
    const by={};for(const a of all){(by[a.k]??=[]).push(a)}const list=Object.values(by).map(g=>({x:g.reduce((n,a)=>n+a.x,0)/g.length,y:g.reduce((n,a)=>n+a.y,0)/g.length,n:g.length,tile:g[0].k}));
    ${kind ? `const head=s.pathheads[0].tiles;const near=p=>{const[x,y]=p.tile.split(',').map(Number);return Math.min(...head.map(h=>Math.hypot(h.x-x,h.y-y)))};list.sort((a,b)=>near(a)-near(b));` : 'list.sort((a,b)=>b.n-a.n);'}
    return list[0]??null})()`);
  const look = async (name) => {
    await shot(name);
    const found = await ev(`(()=>{const out=[],W=innerWidth,H=innerHeight;const top=document.querySelector('dialog[open]')??document.querySelector(':popover-open')??document.querySelector('.hud-hud-layer');if(!top)return out;
      const label=e=>(e.getAttribute('aria-label')||e.textContent).trim().slice(0,28);
      for(const b of top.querySelectorAll('button,summary,input')){const r=b.getBoundingClientRect();if(!r.width||b.closest('[popover]:not(:popover-open)'))continue;
        if(b.closest('label')||b.disabled)continue;const x=r.x+r.width/2,y=r.y+r.height/2,on=(dx,dy)=>{const at=document.elementFromPoint(x+dx,y+dy);return at&&(b===at||b.contains(at))};
        if(y>0&&y<H&&!on(0,0)&&!b.closest('dialog'))out.push('covered '+label(b));else if(y>22&&y<H-22){let w=1,h=1;for(const s of [-1,1]){let i=1;while(i<30&&on(s*i,0))i++;w+=i-1;i=1;while(i<30&&on(0,s*i))i++;h+=i-1}if(w<42||h<42)out.push('small '+label(b)+' '+w+'x'+h)}
        if(r.left<-1||r.right>W+1||(!top.matches('dialog,[popover]')&&(r.top<-1||r.bottom>H+1)))out.push('off screen '+label(b));}
      const seen=new Set();const walk=document.createTreeWalker(top,NodeFilter.SHOW_TEXT);while(walk.nextNode()){const e=walk.currentNode.parentElement,t=walk.currentNode.data.trim();if(!t||!e.getClientRects().length||e.closest('.sr-only,[popover]:not(:popover-open)'))continue;const c=getComputedStyle(e);const f=parseFloat(c.fontSize);if(c.clipPath==='inset(50%)')continue;if(f<13&&!seen.has(t)){seen.add(t);out.push('tiny '+f+'px '+t.slice(0,28))}
        const box=e.closest('p,strong');if(box&&(box.scrollHeight>box.clientHeight+3)&&getComputedStyle(box).overflow==='hidden'&&!seen.has(box)){seen.add(box);out.push('cut off '+box.textContent.slice(0,40))}}
      const dock=document.querySelector('.hud-bottom-zone')?.getBoundingClientRect(),bar=document.querySelector('.hud-top-bar')?.getBoundingClientRect();if(dock&&bar)out.unshift('map gets '+Math.round(dock.top-bar.bottom)+' of '+H+'px');
      if(top.matches('dialog,[popover]')&&top.scrollHeight>top.clientHeight+2)out.unshift('scrolls '+top.scrollHeight+' in '+top.clientHeight);
      return out})()`);
    const spots = await ev(`(()=>{const s=__sim,e=__engine,card=s.activeCard;if(s.phase!=='DAY_PHASE'||card?.kind!=='path')return null;const c=document.querySelector('canvas'),seen=new Set();for(let y=0;y<innerHeight;y+=8)for(let x=0;x<innerWidth;x+=8){if(document.elementFromPoint(x,y)!==c)continue;const t=e.raycastGridTile({clientX:x,clientY:y});if(t&&!s.canLiftPath(t)&&s.canPlaceCard(t,card).valid)seen.add(t.x+','+t.y)}return seen.size+' of '+s.grid.flat().filter(t=>!s.canLiftPath(t.gridPos)&&s.canPlaceCard(t.gridPos,card).valid).length+' path spots can be pressed'})()`);
    if (spots) found?.unshift(spots);
    console.log(`\n${name}\n  ` + (found ?? ['?']).join('\n  '));
  };
  const load = async (storage) => {
    await ev(`(()=>{localStorage.clear();for(const[k,v]of Object.entries(${JSON.stringify(storage)}))localStorage.setItem(k,v);for(const t of ['pagehide','visibilitychange'])window.addEventListener(t,e=>e.stopImmediatePropagation(),true);location.reload()})()`);
    await sleep(800); await until(`!!document.querySelector('.hud-title-bar')`); await sleep(1800);
  };
  const closeNotes = () => ev(`document.querySelectorAll('[popover]').forEach(p=>p.matches(':popover-open')&&p.hidePopover())`);
  const run = readFileSync(new URL(`../balance-reports/shots/phone/${process.env.RUN ?? 'run-14-6'}.json`, import.meta.url), 'utf8').trim();
  const best = JSON.stringify({ bestDay: 9, bestFireHp: 12, totalWins: 2, dailyBestDay: {}, mapBestDay: { 14: 9 } });
  await until(`!!document.querySelector('.hud-title-bar')`);
  if (want('title')) {
    await load({}); await look('title-first'); await tap('How to play'); await look('guide'); await tap('Got it');
    await load({ 'game.run': run, 'game.best': best }); await look('title-saved'); await tap('New game'); await look('maps'); await tap('Back'); await tap('Stamp book'); await look('book'); await tap('Back');
  }
  if (want('day1')) {
    await load({}); await tap('Play'); await sleep(3000); await look('day1-path');
    for (let i = 0; i < 8 && await ev(`__sim.getRunSnapshot().pathLeft>0`); i++) { const p = await spot(); if (!p) break; await tapAt(p.x, p.y); if (!i) await look('day1-path-2'); }
    await look('day1-build'); await tap('Beehive', '.hud-hand-card'); await sleep(300); const p = await spot('near');
    const bad = await ev(`(()=>{for(let y=innerHeight*.3;y<innerHeight*.7;y+=8)for(let x=30;x<innerWidth-30;x+=8){if(document.elementFromPoint(x,y)?.tagName!=='CANVAS')continue;const t=__engine.raycastGridTile({clientX:x,clientY:y});if(t&&!__sim.canLiftPath(t)&&!__sim.canPlaceCard(t,__sim.activeCard).valid)return {x,y}}})()`);
    await tapAt(bad.x, bad.y); console.log('\nA bad spot says:', await ev(`document.querySelector('.map-note')?.textContent`), '· plays left', await ev(`__sim.getRunSnapshot().playsLeft`)); await look('day1-refused');
    if (p) { await tapAt(p.x, p.y); await sleep(400); console.log('\nOne tap built something:', await ev(`__sim.getRunSnapshot().playsLeft===1`)); await look('day1-placed'); await tap('Undo'); console.log('\nUndo took it back:', await ev(`__sim.getRunSnapshot().playsLeft===2`)); }
  }
  if (want('day') || want('night')) {
    await load({ 'game.run': run }); await tap('Continue'); await sleep(2600);
    if (await ev(`__sim.phase==='TITLE'`)) throw new Error('The saved run is from older rules. Make it again.'); await look('day-tip'); await tap('Got it'); await sleep(900); await look('day');
    if (want('day')) {
      await ev(`document.querySelector('.raider-row button')?.click()`); await sleep(900); await look('day-hits'); await ev(`document.querySelector('.raider-row button')?.click()`);
      await tap('Tonight'); await look('forecast'); await closeNotes();
      await tap('Menu'); await sleep(300); await look('menu'); await tap('Continue'); await sleep(300);
      await tap('Lantern', '.hud-hand-card'); await sleep(500); await look('day-card'); const p = await spot(); if (p) { await tapAt(p.x, p.y); await look('day-built'); }
      const mid = await ev(`({x:innerWidth/2.5,y:innerHeight*(innerHeight>innerWidth?.45:.6)})`);
      await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [mid] });
      for (let i = 1; i < 8; i++) { await send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: mid.x + i * 9, y: mid.y + i * 5 }] }); await sleep(20); }
      await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await sleep(600); await look('day-moved'); await tap('Reset view');
    }
    if (want('night')) {
      await tap('Start night'); await sleep(5500); await look('night'); await tap('2×'); await until(`__sim.phase!=='NIGHT_PHASE'`); await sleep(3600); await look('after-night');
    }
  }
  if (want('end')) {
    await load({ 'game.best': best }); await tap('Play'); await sleep(1500);
    await ev(`(()=>{const s=__sim;s.ringBell();s.fireHp=1})()`); await ev(`[...document.querySelectorAll('button')].find(b=>b.textContent.includes('Start night'))?.click()`);
    await tap('2×'); await until(`__sim.phase==='GAME_OVER'||__sim.phase==='DAWN_PHASE'`); await sleep(7500); await look('lost');
  }
};
