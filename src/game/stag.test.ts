import { describe, expect, it } from 'vitest';
import { GRID_SIZE, LANTERN_LIGHT_RADIUS, sameTile } from './constants';
import { DEFAULT_BOSSES, MAPS, SNUFF_REACH, buildPlan, litForStag, isSnuffed, type Light, type PlacedBuilding } from './rules';

const STAG_NIGHT = DEFAULT_BOSSES.find((b) => b.kind === 'pale_stag')!.night;
import { Sim } from './sim';

const line = Array.from({ length: 10 }, (_, x) => ({ x, y: 5 }));
const lantern = (x: number, y: number): Light => ({ pos: { x, y }, r: LANTERN_LIGHT_RADIUS, lantern: true });
const plan = (lights: Light[], b: PlacedBuilding[], modifier: 'bees' | null = null) => buildPlan(line, b, (p) => lights.some((l) => Math.hypot(l.pos.x - p.x, l.pos.y - p.y) <= l.r),
  [{ kind: 'pale_stag', count: 1, hp: 100 }, { kind: 'weasel', count: 1, hp: 100 }], 'mole', undefined, modifier, null, litForStag(line, lights));

describe('the Pale Stag and Lanterns', () => {
  it('puts out a Lantern beside the path, corners included, but not one two tiles away', () => {
    expect(SNUFF_REACH).toBeLessThan(2);
    expect(isSnuffed({ x: 5, y: 6 }, line)).toBe(true);
    expect(isSnuffed({ x: 5, y: 7 }, line)).toBe(false);
  });

  it('is only hit from the light that is left', () => {
    const tower: PlacedBuilding[] = [{ pos: { x: 6, y: 4 }, kind: 'hive' }];
    const near = plan([lantern(6, 6)], tower), far = plan([lantern(6, 7)], tower);
    expect(near.hits.length).toBe(1); // everyone else still gets hit
    expect(near.boss!.hits).toEqual([]);
    expect(far.boss!.damage).toBe(30);
  });

  it('never puts out the Fire', () => {
    const fire: Light = { pos: { x: 9, y: 5 }, r: 1.6, lantern: false };
    expect(plan([fire], [{ pos: { x: 8, y: 6 }, kind: 'hive' }]).boss!.damage).toBe(30);
  });

  it('points to Lantern spots that really do light the path for it', () => {
    const sim = new Sim(14); sim.forceModifier = 'none'; sim.startGame(14);
    sim.day = STAG_NIGHT;
    const card = sim.handCards.find((c) => c.kind === 'lantern')!;
    sim.selectCard(card.uid);
    let spots = 0;
    for (const { gridPos } of sim.grid.flat()) {
      if (!sim.canPlaceCard(gridPos, card).valid || !sim.getBossLanternScore(gridPos)) continue;
      spots++;
      expect(isSnuffed(gridPos, sim.pathheads[0].tiles)).toBe(false);
    }
    expect(spots).toBeGreaterThan(0);
  });

  it('keeps earlier days clear of Lantern warnings and dims only on its night', () => {
    const sim = new Sim(14); sim.forceModifier = 'none'; sim.startGame(14);
    for (let day = 1; day < STAG_NIGHT - 1; day++) {
      sim.day = day;
      expect(sim.getBossPreview()).toBeNull();
      expect(sim.getDimmedLights()).toEqual([]);
      expect(sim.planningForBossLights).toBe(false);
    }
    sim.day = STAG_NIGHT - 1;
    expect(sim.getBossPreview()).toEqual({ kind: 'pale_stag', night: STAG_NIGHT, alert: 'tomorrow', affected: [], route: [], entryLabel: null });
    expect(sim.getDimmedLights()).toEqual([]);
    expect(sim.planningForBossLights).toBe(false);
  });

  it('lets Night Bees sting in the dark it makes', () => {
    const hive: PlacedBuilding[] = [{ pos: { x: 6, y: 4 }, kind: 'hive' }];
    expect(plan([lantern(6, 6)], hive, 'bees').hits).toEqual([]);
    expect(plan([lantern(6, 6)], hive, 'bees').boss!.damage).toBe(30);
  });

  it.each(MAPS.map((m) => [m.label, m.seed] as const))('%s: comes alone, puts out the marked Lanterns, and dawn relights them', (_, seed) => {
    const sim = new Sim(seed); sim.startGame(seed);
    const tiles = sim.grid.flat();
    let out = 0;
    while (sim.phase === 'DAY_PHASE' && sim.day <= STAG_NIGHT) {
      sim.fireHp = sim.fireMaxHp;
      // Lanterns first, as near the path as they go
      for (let n = 0; n < 5 && sim.activeCard; n++) {
        const card = sim.handCards.find((c) => c.kind === 'lantern') ?? sim.activeCard;
        sim.selectCard(card.uid);
        const pos = tiles.map((t) => t.gridPos).filter((p) => sim.canPlaceCard(p, sim.activeCard!).valid)
          .sort((a, b) => Number(isSnuffed(b, sim.pathheads[0].tiles)) - Number(isSnuffed(a, sim.pathheads[0].tiles)))[0];
        if (!pos || !sim.handleTileLeftClick(pos)) break;
      }
      sim.setHoveredTile(null);
      const preview = sim.getBossPreview(), stagNight = sim.day === STAG_NIGHT;
      const marked = preview?.affected.map((a) => a.pos) ?? [];
      if (stagNight) expect(marked.length).toBeGreaterThan(0);
      else expect(marked).toEqual([]);
      sim.ringBell(); sim.drainEvents();
      const gone: { x: number; y: number }[] = [];
      while ((sim.phase as string) === 'NIGHT_PHASE') {
        sim.step(0.05);
        if (sim.enemies.some((e) => e.kind === 'pale_stag')) expect(sim.enemies.length).toBe(1);
        for (const e of sim.drainEvents()) if (e.type === 'LANTERN_OUT') { gone.push(e.pos); expect(sim.grid[e.pos.y][e.pos.x].baseLightRadius).toBe(0); }
      }
      if (!stagNight) expect(gone).toEqual([]);
      for (const p of gone) expect(marked.some((q) => sameTile(p, q))).toBe(true);
      out += gone.length;
      if ((sim.phase as string) === 'DAWN_PHASE') {
        for (const t of tiles) if (t.tileId === 'lantern') expect(t.baseLightRadius).toBe(LANTERN_LIGHT_RADIUS);
        sim.continueFromDawn();
      }
    }
    expect(out).toBeGreaterThan(0);
    expect(tiles.length).toBe(GRID_SIZE ** 2);
  });
});
