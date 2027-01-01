// Replays an exported run: each move, then each night's board, forecast, and result. usage: npm run replay -- <file.json>
import { readFileSync } from 'node:fs';
import { Sim } from '../src/game/sim';
import { replayCheckpoint, RULES_VERSION } from '../src/game/journal';
import { planHits } from '../src/game/rules';
import { GRID_SIZE } from '../src/game/constants';
for (const run of JSON.parse(readFileSync(process.argv[2], 'utf8')).runs) {
  const sim = new Sim(run.seed);
  console.log(`seed ${run.seed} rules ${run.rules} (now ${RULES_VERSION}) result`, run.result, 'times', JSON.stringify(run.checkpoint.times));
  const info = run.checkpoint.info;
  if (info) console.log(`run ${info.n} on this device, from ${info.source}, builds ${info.builds}${run.left ? ', left unfinished' : ''}`);
  (run.checkpoint.facts ?? []).forEach((f: any, i: number) => f && console.log(`  day ${i + 1}: ${f.undos} undos, refused ${JSON.stringify(f.refused)}, looked at hits ${f.hitViews}, opened forecast ${f.forecastOpens}; ${f.night ? `forecast -${f.night.forecast}, lost ${f.night.result ? f.night.result.lost : '?'}, plays left ${f.night.playsLeft}` : 'night not started'}`));
  let card = '', fireMatches = true;
  const ok = replayCheckpoint(sim, run.checkpoint, (e: any, stage) => {
    if (stage === 'before' && e.type === 'card') { const c = [...sim.handCards, sim.pathCard].find((x) => x?.uid === e.uid); card = (c as any)?.kind ?? '?'; }
    if (stage === 'before' && e.type === 'tile') console.log(`  D${sim.day} ${card || 'path'} at ${e.pos.x},${e.pos.y} damage ${sim.previewHits().damage}/${sim.previewHits().special.damage}`);
    if (stage === 'after' && e.type === 'tile') card = '';
    if (e.type === 'night' && stage === 'before') {
      const p = sim.previewHits(), path = sim.pathheads[0].tiles.map((t: any) => `${t.x},${t.y}`), fall = new Set(p.falls.filter((f) => f.at).map((f) => `${f.at!.x},${f.at!.y}`));
      console.log(`DAY ${sim.day} relic ${sim.relicAwake ?? 'none'} raider ${sim.runRaider} rule ${sim.modifier ?? 'none'} fire ${sim.fireHp} path ${path.length} hand ${sim.handCards.map((c: any) => c.kind)}`);
      for (const f of p.falls) console.log(`   ${f.count} ${f.kind} hp ${f.hp} takes ${f.damage} ${f.at ? 'falls at ' + f.at.x + ',' + f.at.y : 'REACHES FIRE'}`);
      for (let y = 0; y < GRID_SIZE; y++) console.log('   ' + Array.from({ length: GRID_SIZE }, (_, x) => { const t = sim.grid[y][x], k = `${x},${y}`, lit = sim.isLitForPlanning({ x, y }); const i = path.indexOf(k);
        const s = t.tileId === 'fire' ? 'FF' : t.tileId === 'lantern' ? 'LL' : t.tileId === 'acorn_tower' ? 'AA' : t.tileId === 'beehive' ? 'HH' : i >= 0 ? String(i).padStart(2, '0') : t.terrain === 'creek' ? '~~' : t.tileId !== 'meadow' || t.isCliff ? '##' : ' .';
        return s + (fall.has(k) ? 'x' : lit ? '*' : ' '); }).join(' '));
      const towers = sim.grid.flat().filter((t) => t.tileId === 'acorn_tower' || t.tileId === 'beehive').map((t) => ({ pos: t.gridPos, kind: t.tileId === 'beehive' ? 'hive' as const : 'acorn' as const }));
      const all = planHits(sim.pathheads[0].tiles, towers, (q) => sim.isLitForPlanning(q), undefined, sim.groundAt, sim.modifier, sim.relicAwake), lit = planHits(sim.pathheads[0].tiles, towers, () => true, undefined, sim.groundAt);
      const sum = (h: any[]) => h.reduce((a, b) => a + b.damage, 0);
      console.log(`   damage ${sum(all)} special ${p.special.damage}; if all lit ${sum(lit)}; halved hits ${all.filter((h) => h.half).length}/${all.length}; per tower ${towers.map((t) => `${t.kind}@${t.pos.x},${t.pos.y}:${all.filter((h) => h.from.x === t.pos.x && h.from.y === t.pos.y).reduce((a, h) => a + h.damage, 0)}`).join(' ')}`);
    }
    if (e.type === 'night' && stage === 'after' && e.fireHp !== undefined && e.fireHp !== sim.fireHp) fireMatches = false;
    if (e.type === 'night' && stage === 'after') console.log(`   -> fire ${sim.fireHp} (recorded ${e.fireHp})`);
  });
  if (!fireMatches) console.log('The Fire did not lose what it lost in the real run, so these are not the same rules.');
  console.log('replay ok', ok && fireMatches);
  if (!ok || !fireMatches) process.exitCode = 1;
}
