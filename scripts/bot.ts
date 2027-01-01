// Plays whole runs through the real Sim. Bundled and run by balance.mjs (npm run balance), with
// arguments <policy> <search width> <seed,seed> [-v].
// Env: MODIFIER (none|bees|thorn|goat, default: the map's own), RAIDER (mole|boar), JOURNAL (print the checkpoint at that day and stop).
import { GRID_SIZE, TILE_SPECS, gridDist } from '../src/game/constants';
import { CHECKPOINT_VERSION, RULES_VERSION } from '../src/game/journal';
import { Sim } from '../src/game/sim';
import { buildPlan, terrainMix, getWave, litForStag, bruteWalk, type Light, type PlacedBuilding, type Relic } from '../src/game/rules';
import { getEnemyFireDamage } from '../src/game/rules';
import type { GridPos } from '../src/game/types';

const [policy, widthArg, seedArg, verbose] = process.argv.slice(2);
const W = Number(widthArg);
const k = (p: GridPos) => p.y * GRID_SIZE + p.x;
const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];
type Act = { t: 'tile'; pos: GridPos } | { t: 'card'; kind: string; pos: GridPos };
interface S { path: GridPos[]; b: PlacedBuilding[]; lights: Light[]; thorns: Set<number>; relays: GridPos[]; used: Set<number>; hand: string[]; acts: Act[]; v: number }

function play(seed: number, relicGoal: string) {
  const sim = new Sim(seed); sim.forceRaider = (process.env.RAIDER as 'mole') || null; sim.forceModifier = (process.env.MODIFIER as 'bees') || null; sim.startGame(seed);
  // 'noGround' plans as if the ground did nothing. 'only-high' and 'only-bramble' see one kind.
  const seen = (p: GridPos) => { const g = sim.groundAt(p); return policy === 'noGround' || (policy.startsWith('only-') && g !== policy.slice(5)) ? null : g; };
  // 'blindModifier' plans as if the run used standard rules.
  // 'blindrelic' wakes a relic but plans as if it did nothing.
  const seenModifier = policy === 'blindModifier' ? null : sim.modifier;
  // 'free' heads for whichever relic RELIC names (ember, root or none). Without RELIC it plays all three ways and keeps the best.
  const relics = sim.grid.flat().filter((t) => t.relic), goal = relics.find((t) => t.relic === relicGoal)?.gridPos ?? null;
  let woke = 0;
  const mix: Record<string, number> = {}; let lifts = 0;
  const entries: object[] = []; const journal = policy && process.env.JOURNAL;
  let stuck = 0; const fire: number[] = []; const near: number[] = [];
  const isCreek = (x: number, y: number) => sim.grid[y]?.[x]?.terrain === 'creek';
  const straight = (p: GridPos) => {
    const e = +isCreek(p.x - 1, p.y) + +isCreek(p.x + 1, p.y), n = +isCreek(p.x, p.y - 1) + +isCreek(p.x, p.y + 1), G = GRID_SIZE - 1;
    return ((e === 2 || (e === 1 && (p.x === 0 || p.x === G))) && !n) || ((n === 2 || (n === 1 && (p.y === 0 || p.y === G))) && !e);
  };
  while (sim.phase === 'DAY_PHASE') {
    const day = sim.day, tiles = sim.grid.flat();
    // The relic these lights have woken, if any. A Lantern wakes the one it reaches first.
    const awake = (s: S): Relic | null => sim.relicAwake ?? relics.find((t) => s.lights.some((l) => gridDist(l.pos, t.gridPos) <= l.r))?.relic ?? null;
    const isLit = (s: S, p: GridPos) => s.lights.some((l) => gridDist(l.pos, p) <= l.r);
    const plan = (s: S, d = day, real = false) => {
      const believed = real ? sim.runRaider : policy === 'asMole' ? 'mole' : policy === 'asBoar' ? 'boar' : sim.runRaider;
      const lit = (p: GridPos) => isLit(s, p), wave = getWave(d, believed, sim.modifier);
      // 'plain' knows how tough the Mole or Boar is, but not what makes it special.
      return buildPlan(s.path, s.b, lit, wave, (policy === 'plain' && !real ? 'none' : believed) as 'mole', (p) => (real || seenModifier) && s.thorns.has(k(p)) ? 'bramble' : (real ? sim.groundAt : seen)(p), real ? sim.modifier : seenModifier, !real && policy === 'blindrelic' ? null : awake(s),
        // 'blindstag' plans as if the Pale Stag were only tough.
        !real && policy === 'blindstag' ? undefined : litForStag(s.path, s.lights),
        // 'blindbrute' plans as if the Root Brute kept to the path.
        !real && policy === 'blindbrute' ? null : bruteWalk(s.path, sim.firePos, s.lights));
    };
    const leak = (f: ReturnType<typeof plan>) => f.falls.reduce((a, g) => a + (g.at ? 0 : g.count * getEnemyFireDamage(g.kind) * (0.35 + 0.65 * Math.min(1, (g.hp - g.damage) / g.hp + 0.3))), 0);
    const value = (s: S) => {
      const a = plan(s), b = day < 9 ? plan(s, day + 1) : a;
      let v = -10 * leak(a) - 3 * leak(b) + 0.01 * (a.damage + a.special.damage) + 0.015 * (b.damage + b.special.damage) + 0.1 * s.path.length;
      if (goal && !awake(s)) v -= 3 + 2 * Math.min(...s.relays.map((q) => gridDist(q, goal)));
      if (policy === 'cover') v = s.path.reduce((n, p) => n + (isLit(s, p) ? s.b.filter((x) => gridDist(x.pos, p) <= 2.5).length : 0), 0) + 0.1 * s.path.length;
      return v;
    };
    const start: S = {
      path: sim.pathheads[0].tiles.map((p) => ({ ...p })),
      b: tiles.filter((t) => t.tileId === 'acorn_tower' || t.tileId === 'beehive').map((t) => ({ pos: t.gridPos, kind: t.tileId === 'acorn_tower' ? 'acorn' : 'hive' })),
      thorns: new Set(),
      lights: tiles.filter((t) => t.isConnectedToFire && t.baseLightRadius > 0).map((t) => ({ pos: t.gridPos, r: t.baseLightRadius, lantern: t.tileId === 'lantern' })),
      relays: [sim.firePos, ...tiles.filter((t) => t.tileId === 'lantern').map((t) => t.gridPos)],
      used: new Set(tiles.filter((t) => t.tileId !== 'meadow' || t.relic).map((t) => k(t.gridPos))),
      hand: sim.handCards.map((c) => c.kind), acts: [], v: 0,
    };
    const recipe = policy.startsWith('habit') ? 'lb' : policy === 'alt' ? (day % 2 ? 'lb' : 'bb') : policy === 'third' ? (day % 3 === 1 ? 'lb' : 'bb') : null;
    let beam = [start];
    if (policy !== 'nolift' && policy !== 'habit') for (let i = 1, s = start; i <= 3 && s.path.length > 3; i++) {
      const [tip, ...rest] = s.path; const used = new Set(s.used); used.delete(k(tip));
      s = { ...s, path: rest, used, thorns: sim.modifier === 'thorn' && !sim.grid[tip.y][tip.x].isCliff && sim.grid[tip.y][tip.x].terrain !== 'creek' ? new Set(s.thorns).add(k(tip)) : s.thorns, acts: [...s.acts, { t: 'tile', pos: tip }] }; beam.push(s);
    }
    if (policy === 'lift3') beam = [beam[beam.length - 1]];
    const base = start.path.length;
    const step = (gen: (s: S) => S[], width = W) => {
      const seen = new Set<string>(), out: S[] = [];
      for (const s of beam) for (const c of gen(s)) {
        const key = c.path.map(k).join() + '|' + c.b.map((x) => k(x.pos) + x.kind).sort() + '|' + c.relays.map(k).sort() ;
        if (seen.has(key)) continue; seen.add(key); c.v = value(c); out.push(c);
      }
      out.sort((a, b) => b.v - a.v); beam = out.slice(0, width); return out;
    };
    for (let i = 0; i < 6; i++) step((s) => {
      if (s.path.length >= base + 3 - (sim.modifier === 'thorn' ? s.acts.filter((a, i) => i < 3 && a.t === 'tile' && start.path.slice(0, 3).some((q, j) => j === i && k(q) === k(a.pos))).length : 0)) return [s];
      const out = DIRS.map(([x, y]) => ({ x: s.path[0].x + x, y: s.path[0].y + y })).filter((p) => p.x >= 0 && p.y >= 0 && p.x < GRID_SIZE && p.y < GRID_SIZE && !s.used.has(k(p)) && (seenModifier === 'goat' || !sim.grid[p.y][p.x].isCliff) &&
        (!isCreek(p.x, p.y) || (straight(p) && ![-1, 0, 1].some((a) => [-1, 0, 1].some((b) => isCreek(p.x + a, p.y + b) && s.path.some((q) => q.x === p.x + a && q.y === p.y + b))))))
        .map((p) => ({ ...s, path: [p, ...s.path], used: new Set(s.used).add(k(p)), acts: [...s.acts, { t: 'tile', pos: p } as Act] }));
      return [s, ...out];
    }, Math.max(W, 4));
    for (let n = 0; n < 2; n++) step((s) => {
      const out: S[] = [s];
      for (const t of tiles) {
        const p = t.gridPos; if (s.used.has(k(p)) || t.terrain === 'creek' || t.isBramble || s.thorns.has(k(p)) || (sim.modifier === 'goat' && t.isCliff)) continue;
        for (const kind of new Set(s.hand)) {
          // 'habit' plays one Lantern and one building a day, as the owner did.
          if (recipe === 'lb' && s.acts.some((a) => a.t === 'card' && (a.kind === 'lantern') === (kind === 'lantern'))) continue;
          if (policy === 'acornOnly' && kind === 'hive') continue;
          if (recipe === 'bb' && kind === 'lantern') continue;
          if (policy === 'noLantern' && kind === 'lantern') continue;
          if (policy === 'hiveOnly' && kind === 'acorn') continue;
          const hand = s.hand.slice(); hand.splice(hand.indexOf(kind), 1);
          const nx = { hand, used: new Set(s.used).add(k(p)), acts: [...s.acts, { t: 'card', kind, pos: p } as Act] };
          if (kind === 'lantern') {
            if (!s.relays.some((r) => gridDist(r, p) <= 2.5)) continue;
            out.push({ ...s, ...nx, lights: [...s.lights, { pos: p, r: TILE_SPECS.lantern.baseLightRadius, lantern: true }], relays: [...s.relays, p] });
          } else if (isLit(s, p) && s.path.some((q) => gridDist(q, p) <= 2.6)) {
            const kd = kind as 'acorn' | 'hive';
            out.push({ ...s, ...nx, b: [...s.b, { pos: p, kind: kd }], lights: [...s.lights, { pos: p, r: TILE_SPECS[kd === 'acorn' ? 'acorn_tower' : 'beehive'].baseLightRadius, lantern: false }] });
          }
        }
      }
      return out;
    });
    const lit1 = recipe === 'lb' ? beam.find((s) => s.acts.some((a) => a.t === 'card' && a.kind === 'lantern')) : null;
    const best = lit1 ?? beam[0]; stuck += base + 3 - best.path.length;
    for (const a of best.acts) {
      const uid = a.t === 'card' ? sim.handCards.find((c) => c.kind === a.kind)!.uid : sim.pathCard?.uid;
      if (uid) { sim.selectCard(uid); entries.push({ type: 'card', uid }); }
      entries.push({ type: 'tile', pos: a.pos });
      if (!sim.handleTileLeftClick(a.pos)) throw new Error(`seed ${seed} day ${day}: sim refused ${JSON.stringify(a)} ${sim.canPlaceCard(a.pos, sim.activeCard!).reason}`);
    }
    if (sim.relicAwake && !woke) woke = day;
    if (journal && Number(journal) === day) { console.log(JSON.stringify({ version: CHECKPOINT_VERSION, seed, day, entries })); process.exit(0); }
    const cards = best.acts.flatMap((a) => a.t === 'card' ? [a.kind === 'lantern' ? 'L' : 'B'] : []).sort().join('') || '-'; mix[cards] = (mix[cards] ?? 0) + 1;
    for (let i = 0; i < 3 && best.acts[i]?.t === 'tile' && k(best.acts[i].pos) === k(start.path[i] ?? { x: -1, y: -1 }); i++) lifts++;
    const forecast = sim.previewHits(), want = plan(best, day, true);
    if (JSON.stringify(forecast) !== JSON.stringify(want)) throw new Error(`seed ${seed} day ${day}: plans differ`);
    const hp = sim.fireHp;
    sim.ringBell(); let steps = 0; while (sim.phase === 'NIGHT_PHASE') { sim.step(0.05); sim.drainEvents(); if (++steps > 20000) throw new Error('night never ends'); }
    const expect = forecast.falls.reduce((a, f) => a + (f.at ? 0 : f.count * getEnemyFireDamage(f.kind)), 0);
    if (Math.max(0, hp - expect) !== sim.fireHp) throw new Error(`seed ${seed} day ${day}: forecast ${expect} got ${hp - sim.fireHp}`);
    fire.push(hp - sim.fireHp); near.push(Math.round(steps * 0.05));
    if (verbose) console.log(`d${day} dmg ${want.damage} path ${best.path.length} b ${best.b.length} l ${best.relays.length - 1} fire ${sim.fireHp} night ${steps * 0.05 | 0}s`);
    entries.push({ type: 'night' });
    if ((sim.phase as string) === 'DAWN_PHASE') { sim.continueFromDawn(); entries.push({ type: 'dawn', reward: null }); }
  }
  const count = (id: string) => sim.grid.flat().filter((t) => t.tileId === id).length;
  const end = sim.pathheads[0].tiles, fp = sim.firePos;
  const towers = sim.grid.flat().filter((t) => t.tileId === 'acorn_tower' || t.tileId === 'beehive');
  const plain = buildPlan(end, towers.map((t) => ({ pos: t.gridPos, kind: t.tileId === 'beehive' ? 'hive' : 'acorn' })), (p) => sim.isLitForPlanning(p), [], 'mole');
  const visits = plain.hits.reduce((n, h) => n + h.hits.length, 0) / Math.max(1, towers.length);
  const close = towers.reduce((n, t) => n + gridDist(t.gridPos, fp), 0) / Math.max(1, towers.length);
  const places = towers.map((t) => k(t.gridPos)), pathKeys = end.map(k);
  const brs = end.filter((p) => sim.groundAt(p) === 'bramble');
  return { rules: RULES_VERSION, relic: sim.relicAwake ?? 'none', woke, mix, lifts, thorns: sim.grid.flat().filter((t) => t.isBramble).length, high: end.filter((p) => sim.groundAt(p) === 'high').length, map: terrainMix(seed), br: brs.length, brDark: brs.filter((p) => !sim.isLitForPlanning(p)).length, hill: towers.filter((t) => t.isCliff).length, seed, visits, near: plain.special.damage, close, places, pathKeys, won: sim.phase as string === 'VICTORY', day: sim.day, hp: sim.fireHp, a: count('acorn_tower'), h: count('beehive'), l: count('lantern'), stuck, len: sim.pathheads[0].tiles.length, secs: Math.max(...near), fire, nightSecs: near };
}
const goals = process.env.RELIC ? [process.env.RELIC] : policy === 'free' || policy === 'blindModifier' || policy === 'blindstag' || policy === 'blindbrute' ? ['none', 'ember', 'root'] : policy === 'blindrelic' ? ['ember', 'root'] : ['none'];
const R = seedArg.split(',').map(Number).map((seed) => goals.map((g) => play(seed, g)).sort((a, b) => Number(b.won) - Number(a.won) || b.day - a.day || b.hp - a.hp)[0]);
console.log(JSON.stringify({ policy, R }));

