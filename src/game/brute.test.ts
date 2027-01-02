import { describe, expect, it } from 'vitest';
import { LANTERN_LIGHT_RADIUS, sameTile } from './constants';
import { DEFAULT_BOSSES, MAPS, RUN_MAX_DAYS, bruteLine, bruteWalk, buildPlan, type Light, type PlacedBuilding } from './rules';

const STAG_NIGHT = DEFAULT_BOSSES.find((b) => b.kind === 'pale_stag')!.night;
const BRUTE_NIGHT = DEFAULT_BOSSES.find((b) => b.kind === 'root_brute')!.night;
import { Sim } from './sim';

const fire = { x: 9, y: 5 };
const light = (x: number, y: number, r = LANTERN_LIGHT_RADIUS): Light => ({ pos: { x, y }, r, lantern: true });
// A path that goes the long way round: up, across and back down to the Fire
const path = [...[5, 4, 3, 2].map((y) => ({ x: 1, y })), ...Array.from({ length: 8 }, (_, i) => ({ x: 2 + i, y: 2 })), { x: 9, y: 3 }, { x: 9, y: 4 }];
const plan = (b: PlacedBuilding[], lights: Light[]) => buildPlan(path, b, (p) => lights.some((l) => Math.hypot(l.pos.x - p.x, l.pos.y - p.y) <= l.r),
  [{ kind: 'root_brute', count: 1, hp: 100 }, { kind: 'weasel', count: 1, hp: 100 }], 'mole', undefined, null, null, undefined, bruteWalk(path, fire, lights));

describe('the Root Brute', () => {
  it('walks straight from the path’s end to the Fire', () => {
    expect(bruteLine(path, fire)).toEqual([1, 2, 3, 4, 5, 6, 7, 8].map((x) => ({ x, y: 5 })));
  });
  it('is hit from its own line, not from the path', () => {
    const lights = [light(5, 7), light(5, 1)];
    expect(plan([{ pos: { x: 5, y: 1 }, kind: 'hive' }], lights).boss!.hits).toEqual([]);
    expect(plan([{ pos: { x: 5, y: 6 }, kind: 'hive' }], lights).boss!.damage).toBeGreaterThan(0);
    expect(plan([{ pos: { x: 5, y: 1 }, kind: 'hive' }], lights).hits.length).toBe(1);
  });
  it('flattens a building in its way, which still hits it on the way in', () => {
    const tower: PlacedBuilding = { pos: { x: 5, y: 5 }, kind: 'hive' };
    const steps = plan([tower], [light(5, 7)]).boss!.hits.map((h) => h.pos.x);
    expect(steps.every((x) => x < 5)).toBe(true);
    expect(steps.length).toBe(1);
  });
  it('treads out a Lantern in its way', () => {
    const tower: PlacedBuilding[] = [{ pos: { x: 6, y: 6 }, kind: 'hive' }];
    expect(plan(tower, [light(4, 5)]).boss!.hits).toEqual([]);
    expect(plan(tower, [light(4, 6)]).boss!.damage).toBeGreaterThan(0);
  });
  it('updates its preview for the spot being pointed at on its own day', () => {
    const sim = new Sim(14); sim.forceModifier = 'none'; sim.startGame(14);
    sim.day = STAG_NIGHT;
    expect(sim.getBossPreview()?.kind).toBe('pale_stag');
    sim.day = BRUTE_NIGHT;
    const now = sim.getBossPreview()!;
    const spots = sim.grid.flat().map((t) => t.gridPos);
    const path = sim.handCards.concat(sim.pathCard!).find((c) => c.kind === 'path')!;
    sim.selectCard(path.uid);
    const end = spots.find((p) => sim.canPlaceCard(p, path).valid)!;
    sim.setHoveredTile(end);
    expect(sim.getBossPreview()!.entryLabel!.pos).toEqual(end);
    const tower = sim.handCards.find((c) => c.kind === 'hive' || c.kind === 'acorn')!;
    sim.selectCard(tower.uid);
    const changes = spots.filter((p) => { if (!sim.canPlaceCard(p, tower).valid) return false; sim.setHoveredTile(p); return sim.getBossPreview()!.entryLabel!.text !== now.entryLabel!.text && sim.hoverInfo!.hints.some((h) => h.includes('Root Brute')); });
    expect(changes.length).toBeGreaterThan(0);
    sim.setHoveredTile(null);
    expect(sim.getBossPreview()).toEqual(now);
  });
  it('stays quiet on earlier days, signals tomorrow calmly, and shows route only on its night', () => {
    const sim = new Sim(14); sim.forceModifier = 'none'; sim.startGame(14);
    for (let day = STAG_NIGHT + 1; day < BRUTE_NIGHT - 1; day++) {
      sim.day = day;
      expect(sim.getBossPreview()).toBeNull();
    }
    sim.day = BRUTE_NIGHT - 1;
    expect(sim.getBossPreview()).toEqual({ kind: 'root_brute', night: BRUTE_NIGHT, alert: 'tomorrow', affected: [], route: [], entryLabel: null });
    sim.day = BRUTE_NIGHT;
    const today = sim.getBossPreview()!;
    expect(today.route).toEqual(bruteLine(sim.pathheads[0].tiles, sim.firePos));
    expect(today.route.length).toBeGreaterThan(0);
    expect(today.entryLabel?.text).toContain('Root Brute:');
  });
  it.each(MAPS.map((m) => [m.label, m.seed] as const))('%s: comes alone along its line, and what it flattens stands again after', (_, seed) => {
    const sim = new Sim(seed); sim.startGame(seed);
    const tiles = sim.grid.flat();
    expect(sim.getBossPreview()).toBeNull();
    while (sim.phase === 'DAY_PHASE') {
      sim.fireHp = 1e6;
      for (let n = 0; n < 2 && sim.activeCard; n++) {
        const want = bruteLine(sim.pathheads[0].tiles, sim.firePos);
        const spots = tiles.map((t) => t.gridPos).sort((a, b) => Number(want.some((q) => sameTile(q, b))) - Number(want.some((q) => sameTile(q, a))));
        for (const c of [...sim.handCards]) { sim.selectCard(c.uid); const pos = spots.find((p) => sim.canPlaceCard(p, sim.activeCard!).valid); if (pos && sim.handleTileLeftClick(pos)) break; }
      }
      sim.setHoveredTile(null);
      const line = sim.getBossPreview()?.route ?? [];
      const last = sim.day === RUN_MAX_DAYS, before = JSON.stringify(tiles.map((t) => [t.tileId, t.baseLightRadius]));
      sim.ringBell(); sim.drainEvents();
      while ((sim.phase as string) === 'NIGHT_PHASE') {
        sim.step(0.05);
        const brute = sim.enemies.find((e) => e.kind === 'root_brute');
        if (brute) { expect(last).toBe(true); expect(sim.enemies.length).toBe(1); expect(brute.path.slice(0, -1)).toEqual(line); }
        for (const e of sim.drainEvents()) if (e.type === 'FLATTENED') { expect(line.some((p) => sameTile(p, e.pos))).toBe(true); }
      }
      expect(JSON.stringify(tiles.map((t) => [t.tileId, t.baseLightRadius]))).toBe(before);
      if ((sim.phase as string) === 'DAWN_PHASE') sim.continueFromDawn();
    }
    expect(sim.phase).toBe('VICTORY');
  });
});
