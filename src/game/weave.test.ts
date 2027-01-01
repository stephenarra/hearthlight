import { describe, expect, it } from 'vitest';
import { newCheckpoint, playAction, replayCheckpoint, nightEntry, type PlanAction } from './journal';
import { Sim } from './sim';
import { LANTERN_LIGHT_RADIUS, RUN_MOLE_SURFACE_TILES } from './constants';
import { WEAVE_BRAMBLE_DAMAGE, WEAVE_BUILDINGS, WEAVE_EMBER_BURN, WEAVE_RELIC_KINDS, WEAVE_ROOT, WEAVE_SPECIAL_FROM, planHits, weaveMap, weaveWave, type WeaveRelic } from './weave';
import { RUN_DEFAULT_SEEDS, getEnemyFireDamage, rollRunRaider } from './rules';

const line = (n: number) => Array.from({ length: n }, (_, x) => ({ x, y: 0 }));
const all = () => true;

describe('planHits', () => {
  it('hits once per visit, and again only after the path leaves reach', () => {
    const b = [{ pos: { x: 2, y: 1 }, kind: 'acorn' as const }];
    expect(planHits(line(8), b, all).map((h) => h.step)).toEqual([0]);
    const back = [...line(6), { x: 5, y: 1 }, { x: 4, y: 1 }];
    expect(planHits(back, b, all).map((h) => h.step)).toEqual([0, 7]);
  });
  it('halves the same kind twice in a row', () => {
    const b = [{ pos: { x: 1, y: 1 }, kind: 'hive' as const }, { pos: { x: 5, y: 1 }, kind: 'hive' as const }];
    expect(planHits(line(8), b, all).map((h) => h.damage)).toEqual([30, 15]);
  });
  it('waits for the first lit tile, and a dark tile mid-visit gives no extra hit', () => {
    const b = [{ pos: { x: 2, y: 1 }, kind: 'acorn' as const }];
    expect(planHits(line(8), b, (p) => p.x > 1).map((h) => h.step)).toEqual([2]);
    expect(planHits(line(8), b, (p) => p.x !== 2).map((h) => h.step)).toEqual([0]);
    expect(planHits(line(8), b, (p) => p.x > 5)).toEqual([]);
  });
});

describe('Mole and Boar', () => {
  const back = [...line(6), { x: 5, y: 1 }, { x: 4, y: 1 }];
  const b = [{ pos: { x: 2, y: 1 }, kind: 'acorn' as const }];
  it('lets each building hit a Boar once, however often the path returns', () => {
    expect(planHits(back, b, all).length).toBe(2);
    expect(planHits(back, b, all, 'boar').map((h) => h.step)).toEqual([0]);
  });
  it('protects a Mole until it comes up, even next to a building', () => {
    const long = line(RUN_MOLE_SURFACE_TILES + 2);
    expect(planHits(long, b, all).map((h) => h.step)).toEqual([0]);
    expect(planHits(long, b, all, 'mole').map((h) => h.step)).toEqual([2]);
    expect(planHits(line(4), b, all, 'mole').map((h) => h.step)).toEqual([0]);
  });
  it('picks one per map, brings only that one, and plays the night it forecast', () => {
    const maps = Array.from({ length: 40 }, (_, i) => rollRunRaider(i + 1));
    expect(maps.filter((r) => r === 'mole').length).toBeGreaterThan(10);
    expect(maps.filter((r) => r === 'boar').length).toBeGreaterThan(10);
    for (const kind of ['mole', 'boar'] as const) {
      expect(weaveWave(WEAVE_SPECIAL_FROM - 1, kind).some((g) => g.kind === kind)).toBe(false);
      let nights = 0;
      for (let seed = 1; seed <= 6; seed++) {
        const sim = new Sim(seed); sim.forceRaider = kind; sim.startGame(seed);
        while (sim.phase === 'DAY_PHASE' && sim.day < 6) {
          playDay(sim, []);
          const plan = sim.planWeave(), hp = sim.fireHp;
          expect(plan.falls.every((f) => f.kind === kind || !['mole', 'boar'].includes(f.kind))).toBe(true);
          sim.ringBell(); while ((sim.phase as string) === 'NIGHT_PHASE') sim.step(0.05);
          const lost = plan.falls.reduce((n, f) => n + (f.at ? 0 : f.count * getEnemyFireDamage(f.kind)), 0);
          expect(sim.fireHp).toBe(Math.max(0, hp - lost));
          if (plan.falls.some((f) => f.kind === kind)) nights++;
          if ((sim.phase as string) === 'DAWN_PHASE') sim.continueFromDawn();
        }
      }
      expect(nights).toBeGreaterThan(3);
    }
  });
});

describe('Ground', () => {
  const hive = [{ pos: { x: 3, y: 2 }, kind: 'hive' as const }];
  const none = () => false;
  it('hurts raiders on brambles in the dark, but not a Mole underground', () => {
    const at = (p: { x: number }) => (p.x === 1 ? 'bramble' as const : null);
    expect(planHits(line(8), [], none, undefined, at).map((h) => [h.step, h.damage])).toEqual([[1, WEAVE_BRAMBLE_DAMAGE]]);
    expect(planHits(line(8), [], none, 'boar', at).length).toBe(1);
    expect(planHits(line(RUN_MOLE_SURFACE_TILES + 4), [], none, 'mole', at)).toEqual([]);
  });
  it('reaches farther from high ground', () => {
    expect(planHits(line(8), hive, all)).toEqual([]);
    const up = (p: { x: number; y: number }) => (p.x === 3 && p.y === 2 ? 'high' as const : null);
    expect(planHits(line(8), hive, all, undefined, up).map((h) => h.damage)).toEqual([WEAVE_BUILDINGS.hive.damage]);
  });
  it('lays the same ground for a seed, clear of the Fire and the path', () => {
    for (let seed = 1; seed <= 30; seed++) {
      const sim = new Sim(seed); sim.startGame(seed);
      const read = () => sim.grid.flat().filter((t) => sim.groundAt(t.gridPos)).map((t) => `${t.gridPos.x},${t.gridPos.y}${sim.groundAt(t.gridPos)}`).join();
      const first = read();
      for (const p of [...sim.pathheads[0].tiles, sim.firePos]) expect(sim.groundAt(p)).toBe(null);
      const count = (g: string) => sim.grid.flat().filter((t) => sim.groundAt(t.gridPos) === g).length;
      expect(count(weaveMap(seed) === 'cliff' ? 'high' : 'bramble')).toBeGreaterThan(5);
      sim.startGame(seed);
      expect(read()).toBe(first);
    }
  });
  it('keeps the path off high ground and buildings off brambles', () => {
    const sim = new Sim(1); sim.forceFlip = 'none'; sim.startGame(1);
    const spot = (g: string) => sim.grid.flat().find((t) => sim.groundAt(t.gridPos) === g)!.gridPos;
    expect(sim.canPlaceCard(spot('high'), sim.pathCard!).valid).toBe(false);
    for (const c of sim.handCards) expect(sim.canPlaceCard(spot('bramble'), c).valid).toBe(false);
  });
});

/** Lays any legal path, then plays the first cards that fit. */
function playDay(sim: Sim, log: PlanAction[]) {
  const act = (a: PlanAction) => { const ok = playAction(sim, a); if (ok) log.push(a); return ok; };
  const spot = () => { for (let y = 0; y < 12; y++) for (let x = 0; x < 12; x++) if (sim.activeCard && sim.canPlaceCard({ x, y }, sim.activeCard).valid) return { x, y }; return null; };
  while (sim.pathCard) { act({ type: 'card', uid: sim.pathCard.uid }); const pos = spot(); if (!pos) break; act({ type: 'tile', pos }); }
  for (const c of [...sim.handCards]) { if (!sim.playsLeft) break; act({ type: 'card', uid: c.uid }); const pos = spot(); if (pos) act({ type: 'tile', pos }); }
}

describe('Sim', () => {
  it('lays three path tiles a day and lifts up to three', () => {
    const sim = new Sim(1); sim.forceFlip = 'none'; sim.startGame(1);
    const log: PlanAction[] = [];
    playDay(sim, log);
    expect(sim.pathLeft).toBe(0);
    for (let i = 0; i < 3; i++) expect(sim.handleTileLeftClick(sim.pathheads[0].tiles[0])).toBe(true);
    expect(sim.pathLeft).toBe(3);
    expect(sim.canLiftPath(sim.pathheads[0].tiles[0])).toBe(false);
  });
  it('replays to the same board on every menu map', () => {
    for (const { seed, flip } of RUN_DEFAULT_SEEDS) {
      const sim = new Sim(seed);
      sim.startGame(seed);
      expect(sim.flip).toBe(flip);
      const cp = newCheckpoint(sim);
      while (sim.phase === 'DAY_PHASE' && sim.day < 5) {
        const log: PlanAction[] = [];
        // Picking up the path plays differently on Thorn Trail.
        if (sim.day > 2) { const a = { type: 'tile' as const, pos: { ...sim.pathheads[0].tiles[0] } }; if (playAction(sim, a)) log.push(a); }
        playDay(sim, log); cp.entries.push(...log);
        sim.ringBell(); while ((sim.phase as string) === 'NIGHT_PHASE') sim.step(0.05);
        cp.entries.push(nightEntry(sim));
        if ((sim.phase as string) === 'DAWN_PHASE') { sim.continueFromDawn(); cp.entries.push({ type: 'dawn', reward: null }); }
      }
      cp.day = sim.day;
      const again = new Sim(9);
      expect(replayCheckpoint(again, cp)).toBe(true);
      const board = (x: Sim) => [x.fireHp, x.grid.flat().map((t) => `${t.tileId}${t.isBramble}`).join()];
      expect(board(again)).toEqual(board(sim));
    }
  });
});

describe('Map rules', () => {
  it('Night Bees: Beehives hit only in the dark, Acorn Towers only in the light', () => {
    const lit = (p: { x: number }) => p.x < 4;
    const b = [{ pos: { x: 1, y: 1 }, kind: 'acorn' as const }, { pos: { x: 6, y: 1 }, kind: 'hive' as const }];
    expect(planHits(line(9), b, lit).map((h) => h.kind)).toEqual(['acorn']);
    expect(planHits(line(9), b, lit, undefined, () => null, 'bees').map((h) => [h.kind, h.step])).toEqual([['acorn', 0], ['hive', 5]]);
  });
  it('Thorn Trail: a lifted tile becomes brambles and is not given back', () => {
    const sim = new Sim(12); sim.startGame(12);
    playDay(sim, []);
    const tip = { ...sim.pathheads[0].tiles[0] };
    expect(sim.handleTileLeftClick(tip)).toBe(true);
    expect(sim.pathLeft).toBe(0);
    expect(sim.pathCard).toBe(null);
    expect(sim.groundAt(tip)).toBe('bramble');
  });
  it('Goat Path: the path can climb, buildings can’t, and raiders up there are hit from farther', () => {
    const sim = new Sim(1); sim.forceFlip = 'goat'; sim.startGame(1);
    const high = sim.grid.flat().find((t) => t.isCliff)!;
    for (const c of sim.handCards.filter((h) => h.kind !== 'path')) expect(sim.canPlaceCard(high.gridPos, c).reason).toContain('only the path');
    sim.pathheads[0].tiles.unshift({ x: high.gridPos.x + 1, y: high.gridPos.y });
    expect(sim.canPlaceCard(high.gridPos, sim.pathCard!).valid).toBe(true);
    const hive = [{ pos: { x: 3, y: 2 }, kind: 'hive' as const }];
    expect(planHits(line(8), hive, all)).toEqual([]);
    expect(planHits(line(8), hive, all, undefined, (p) => (p.y === 0 ? 'high' : null)).length).toBe(1);
  });
});

describe('Relics', () => {
  const relics = (sim: Sim) => sim.grid.flat().filter((t) => t.relic);
  /** Lights a relic as if a Lantern stood beside it, linked to the Fire by more Lanterns. */
  const reach = (sim: Sim, kind: string) => {
    const goal = relics(sim).find((t) => t.relic === kind)!.gridPos, f = sim.firePos;
    const steps = Math.ceil(Math.hypot(goal.x - f.x, goal.y - f.y));
    for (let i = 1; i < steps; i++) {
      const t = sim.grid[Math.round(f.y + (goal.y - f.y) * i / steps)][Math.round(f.x + (goal.x - f.x) * i / steps)];
      t.tileId = 'lantern'; t.baseLightRadius = LANTERN_LIGHT_RADIUS;
    }
    (sim as unknown as { recomputePathNetwork(): void }).recomputePathNetwork();
  };
  it('stands two in the dark, on opposite sides of the Fire', () => {
    for (let seed = 1; seed <= 300; seed++) {
      const sim = new Sim(seed); sim.startGame(seed);
      const f = sim.firePos, [a, b] = relics(sim);
      expect(relics(sim).map((t) => t.relic).sort()).toEqual([...WEAVE_RELIC_KINDS].sort());
      expect((a.gridPos.x - f.x) * (b.gridPos.x - f.x) + (a.gridPos.y - f.y) * (b.gridPos.y - f.y)).toBeLessThan(0);
      for (const t of [a, b]) {
        expect(t.isConnectedToFire).toBe(false);
        expect(sim.canPlaceCard(t.gridPos, sim.pathCard!).valid).toBe(false);
      }
    }
  });
  it('wakes the first one light reaches, and the other stays asleep', () => {
    for (const [first, second] of [WEAVE_RELIC_KINDS, [...WEAVE_RELIC_KINDS].reverse()]) {
      const sim = new Sim(1); sim.startGame(1);
      expect(sim.relicAwake).toBe(null);
      reach(sim, first); expect(sim.relicAwake).toBe(first);
      reach(sim, second); expect(sim.relicAwake).toBe(first);
    }
  });
  it('Ember Heart burns raiders on lit path only, once the raider can be hit', () => {
    const burns = (special?: 'mole') => planHits(line(RUN_MOLE_SURFACE_TILES + 4), [], (p) => p.x < 6, special, () => null, null, 'ember');
    expect(burns().map((h) => [h.step, h.kind, h.damage])).toEqual([0, 1, 2, 3, 4, 5].map((step) => [step, 'light', WEAVE_EMBER_BURN]));
    expect(burns('mole').map((h) => h.step)).toEqual([4, 5]);
  });
  it('Glowroot makes buildings hit harder until the path gets too long', () => {
    const b = [{ pos: { x: 1, y: 1 }, kind: 'hive' as const }];
    const damage = (length: number, relic: WeaveRelic | null) => planHits(line(length), b, () => true, undefined, () => null, null, relic)[0].damage;
    expect(damage(WEAVE_ROOT.path, 'root')).toBe(WEAVE_BUILDINGS.hive.damage * WEAVE_ROOT.mult);
    expect(damage(WEAVE_ROOT.path + 1, 'root')).toBe(WEAVE_BUILDINGS.hive.damage);
    expect(damage(WEAVE_ROOT.path, null)).toBe(WEAVE_BUILDINGS.hive.damage);
  });
  it('plays the night it forecast with either one awake', () => {
    for (const kind of WEAVE_RELIC_KINDS) for (let seed = 1; seed <= 4; seed++) {
      const sim = new Sim(seed); sim.startGame(seed); reach(sim, kind);
      while (sim.phase === 'DAY_PHASE') {
        playDay(sim, []);
        const plan = sim.planWeave(), hp = sim.fireHp;
        sim.ringBell(); while ((sim.phase as string) === 'NIGHT_PHASE') sim.step(0.05);
        const lost = plan.falls.reduce((n, f) => n + (f.at ? 0 : f.count * getEnemyFireDamage(f.kind)), 0);
        expect(sim.fireHp).toBe(Math.max(0, hp - lost));
        if ((sim.phase as string) === 'DAWN_PHASE') sim.continueFromDawn();
      }
    }
  });
});

describe('What a card says before it is placed', () => {
  const hover = (sim: Sim, kind: 'lantern' | 'acorn' | 'hive', pos: { x: number; y: number }) => {
    if (!sim.handCards.some((c) => c.kind === kind)) sim.handCards.push((sim as unknown as { makeCard(k: string): (typeof sim.handCards)[0] }).makeCard(kind));
    sim.selectCard(sim.handCards.find((c) => c.kind === kind)!.uid); sim.setHoveredTile(pos);
    const hits = [...sim.weavePlan.hits, ...sim.weavePlan.special.hits].some((h) => h.hits.some((x) => x.from.x === pos.x && x.from.y === pos.y));
    return { ...sim.hoverInfo!, hits };
  };
  const everywhere = (sim: Sim, kind: 'lantern' | 'acorn' | 'hive') => sim.grid.flat().map((t) => ({ pos: t.gridPos, info: hover(sim, kind, t.gridPos) })).filter((x) => x.info.valid && !sim.pathheads[0].tiles.some((p) => p.x === x.pos.x && p.y === x.pos.y));
  it('warns exactly when a building would hit nobody', () => {
    for (const { seed } of RUN_DEFAULT_SEEDS) {
      const sim = new Sim(seed); sim.startGame(seed);
      for (const kind of ['acorn', 'hive'] as const) {
        for (const { pos, info } of everywhere(sim, kind)) {
          expect(info.hints.some((h) => h.startsWith('Won’t')), `${seed} ${kind} ${pos.x},${pos.y}`).toBe(!info.hits);
        }
      }
    }
  });
  it('says what a Lantern lights, and when it puts a Beehive out of work on Night Bees', () => {
    const sim = new Sim(9003); sim.startGame(9003);
    expect(sim.flip).toBe('bees');
    for (const { info } of everywhere(sim, 'lantern')) expect(info.hints.length).toBeGreaterThan(0);
    const before = sim.planWeave().damage;
    const spot = everywhere(sim, 'hive').find((x) => !x.info.hints.some((h) => h.startsWith('Won’t')))!;
    hover(sim, 'hive', spot.pos); expect(sim.handleTileLeftClick(spot.pos)).toBe(true);
    expect(sim.planWeave().damage).toBeGreaterThan(before);
    expect(everywhere(sim, 'lantern').some((x) => x.info.hints.includes('A Beehive stops stinging: its path is lit'))).toBe(true);
  });
});
