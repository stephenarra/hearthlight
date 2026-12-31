import { describe, expect, it } from 'vitest';
import {
  CARDINAL_DIRS, RUN_BOAR_CORNER_SPEED_MULT, RUN_BOAR_SPEED_PER_STRAIGHT_TILE, RUN_BOAR_WEASEL_EQUIVALENT, RUN_MOLE_SURFACE_TILES, RUN_MOLE_WEASEL_EQUIVALENT,
  RUN_RAIDER_THREAT_SHARE, isInBounds,
} from './constants';
import { WEAVE_DECK, WEAVE_PATH_PER_DAY, WEAVE_SPECIAL_FROM } from './weave';
import {
  describeDraftFit, RUN_DEFAULT_SEEDS, RUN_DRAFT_DAYS, RUN_DRAFT_OPTION_TAGS, RUN_ENEMY_ANSWER_TAGS,
  RUN_MAX_DAYS, rollRunRaider,
} from './rules';
import { Sim } from './sim';
import type { Card, DraftOption, RunRaiderKind } from './runTypes';
import type { EnemyKind, EnemyState, GridPos } from './types';

const deckCards = (sim: Sim): Card[] => [
  ...sim.deck, ...sim.discard, ...sim.handCards, ...sim.pendingDraftedCards,
  ...(sim.pathCard?.specialId ? [sim.pathCard] : []),
  ...(sim.pocketCard ? [sim.pocketCard] : []),
];

const seedFor = (raider: RunRaiderKind) => {
  let seed = 1;
  while (rollRunRaider(seed) !== raider) seed++;
  return seed;
};

function draft(sim: Sim, choice: DraftOption) {
  sim.phase = 'DAWN_PHASE';
  sim.draftChoices = [choice];
  expect(sim.pickDraft(0)).toBe(true);
}

/** An L or straight run of raider path, spawned by hand. */
function spawnOnPath(sim: Sim, kind: EnemyKind, path: GridPos[]): EnemyState {
  (sim as any).spawnEnemy({ time: 0, kind, pathheadIndex: 0, edge: 'west', spawnPos: path[0], path });
  return sim.enemies[sim.enemies.length - 1];
}

/** Seconds a raider takes to reach the given waypoint. */
function timeToWaypoint(sim: Sim, enemy: EnemyState, index: number) {
  let t = 0;
  while (enemy.pathIndex <= index && t < 60) {
    (sim as any).updateEnemies(0.02);
    t += 0.02;
  }
  return t;
}

const row = (y: number, from: number, to: number): GridPos[] =>
  Array.from({ length: to - from + 1 }, (_, i) => ({ x: from + i, y }));

function clearTile(sim: Sim, p: GridPos, terrain: 'village' | 'creek' = 'village') {
  const t = sim.grid[p.y][p.x];
  t.tileId = 'meadow';
  t.terrain = terrain;
  t.isCliff = false;
  t.landmarkId = undefined;
  t.isCauseway = false;
}

/** Turns an empty neighbor of a path end into a creek tile with the given shape. */
function makeCreek(sim: Sim, pathIndex: number, shape: 'straight' | 'bend'): GridPos {
  const head = sim.pathheads[pathIndex].tiles[0];
  const onPath = (p: GridPos) => sim.pathheads.some((th) => th.tiles.some((t) => t.x === p.x && t.y === p.y));
  for (const d of CARDINAL_DIRS) {
    const p = { x: head.x + d.x, y: head.y + d.y };
    if (p.x < 1 || p.y < 1 || !isInBounds(p.x + 1, p.y + 1) || onPath(p)) continue;
    if (sim.grid[p.y][p.x].tileId !== 'meadow') continue;
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
      const q = { x: p.x + dx, y: p.y + dy };
      if (isInBounds(q.x, q.y) && sim.grid[q.y][q.x].terrain === 'creek') sim.grid[q.y][q.x].terrain = 'village';
    }
    // Creek neighbors sit on the two sides away from the path end.
    const away = d.x !== 0 ? [{ x: 0, y: 1 }, { x: 0, y: -1 }] : [{ x: 1, y: 0 }, { x: -1, y: 0 }];
    const sides = shape === 'straight' ? away : [away[0], d];
    clearTile(sim, p, 'creek');
    for (const s of sides) {
      const q = { x: p.x + s.x, y: p.y + s.y };
      if (!onPath(q)) sim.grid[q.y][q.x].terrain = 'creek';
    }
    return p;
  }
  throw new Error('no room for a creek');
}

describe('starting deck', () => {
  it('gives every run the same plain cards', () => {
    for (const { seed } of RUN_DEFAULT_SEEDS) {
      const ids = deckCards(new Sim(seed)).map((c) => c.specialId ?? c.kind).sort();
      expect(ids).toEqual([...WEAVE_DECK].sort());
    }
  });

  it('is deterministic per seed, including the raider', () => {
    const a = new Sim(777);
    const b = new Sim(777);
    expect(a.handCards).toEqual(b.handCards);
    expect(a.deck).toEqual(b.deck);
    expect(a.runRaider).toBe(rollRunRaider(777));
    expect(a.getRunSnapshot().runRaider).toBe(a.runRaider);
    const raiders = new Set(Array.from({ length: 40 }, (_, seed) => rollRunRaider(seed)));
    expect([...raiders].sort()).toEqual(['boar', 'mole']);
  });

  it('deals a damaging card that can cover a path on Day 1 for every default map', () => {
    for (const { seed } of RUN_DEFAULT_SEEDS) {
      const sim = new Sim(seed);
      const damaging = sim.handCards.filter((c) => c.kind === 'acorn' || c.kind === 'hive');
      const covers = damaging.some((card) => sim.grid.flat().some((t) =>
        sim.canPlaceCard(t.gridPos, card).valid && sim.getTowerCoverage(card.tileId, t.gridPos, true).length > 0));
      expect(covers, `seed ${seed}`).toBe(true);
    }
  });
});

describe('bridges', () => {
  const plain = (sim: Sim): Card => (sim.pathCard = (sim as any).makeCard('path'));

  it('refuses creek bends', () => {
    const sim = new Sim(9003);
    const bend = makeCreek(sim, 0, 'bend');
    expect(sim.canPlaceCard(bend, plain(sim))).toMatchObject({ valid: false, reason: 'Bridges only fit across a straight creek' });
  });

  it('uses up one of the day’s path tiles, with no bonus step', () => {
    const sim = new Sim(9003);
    const creek = makeCreek(sim, 0, 'straight');
    const card = plain(sim);
    sim.selectCard(card.uid);
    expect(sim.placeActiveCardAt(creek)).toBe(true);
    expect(sim.grid[creek.y][creek.x].tileId).toBe('bridge');
    expect(sim.pathLeft).toBe(WEAVE_PATH_PER_DAY - 1);
  });
});

describe('run raiders', () => {
  it('gives raiders their share of the Weasels’ threat on later, boss and Endless nights', () => {
    for (const raider of ['boar', 'mole'] as const) {
      const sim = new Sim(seedFor(raider));
      const worth = raider === 'boar' ? RUN_BOAR_WEASEL_EQUIVALENT : RUN_MOLE_WEASEL_EQUIVALENT;
      for (const day of [4, 5, 6, 7, 8, 9, 10, 13, 20, 40]) {
        const { raiders, weasels } = (sim as any).getWaveComposition(day);
        const share = (raiders * worth) / (raiders * worth + weasels);
        // Whole raiders only, so allow for rounding by half of one.
        expect(Math.abs(share - RUN_RAIDER_THREAT_SHARE)).toBeLessThanOrEqual(
          (worth / 2) / (raiders * worth + weasels) + 0.01);
      }
    }
  });

  it('swaps in one raider on Day 3 and keeps them for later and boss nights', () => {
    for (const raider of ['boar', 'mole'] as const) {
      const sim = new Sim(seedFor(raider));
      const comp = (day: number) => (sim as any).getWaveComposition(day);
      expect(comp(WEAVE_SPECIAL_FROM - 1).raiders).toBe(0);
      expect(comp(WEAVE_SPECIAL_FROM).raiders).toBe(1);
      for (let day = WEAVE_SPECIAL_FROM + 1; day <= RUN_MAX_DAYS; day++) expect(comp(day).raiders).toBeGreaterThan(0);
      (sim as any).beginDay(WEAVE_SPECIAL_FROM);
      const counts = sim.wavePlan.groups.reduce((n, g) => n + (g.enemyCounts[raider] ?? 0), 0);
      expect(counts).toBe(1);
      expect(sim.wavePlan.groups.some((g) => g.previewPaths[raider]?.length)).toBe(true);
    }
  });

  it('speeds a Boar up on straight path and resets it at every corner', () => {
    const straight = row(1, 0, 8);
    const zigzag: GridPos[] = [
      { x: 0, y: 1 }, { x: 1, y: 1 }, { x: 1, y: 2 }, { x: 2, y: 2 }, { x: 2, y: 3 },
      { x: 3, y: 3 }, { x: 3, y: 4 }, { x: 4, y: 4 }, { x: 4, y: 5 },
    ];
    const run = (path: GridPos[]) => {
      const sim = new Sim(1);
      return timeToWaypoint(sim, spawnOnPath(sim, 'boar', path), path.length - 1);
    };
    expect(run(zigzag)).toBeGreaterThan(run(straight) * 1.4);

    const sim = new Sim(1);
    // Five straight segments, then a corner.
    const path = [...row(1, 0, 5), { x: 5, y: 2 }, { x: 5, y: 3 }];
    const boar = spawnOnPath(sim, 'boar', path);
    const speedNow = () => {
      const from = { ...boar.pos };
      (sim as any).updateEnemies(0.01);
      return Math.hypot(boar.pos.x - from.x, boar.pos.y - from.y) / 0.01;
    };
    const atStart = speedNow();
    timeToWaypoint(sim, boar, 4);
    const afterFourStraight = speedNow();
    timeToWaypoint(sim, boar, 5);
    const afterCorner = speedNow();
    const expected = (RUN_BOAR_CORNER_SPEED_MULT + 4 * RUN_BOAR_SPEED_PER_STRAIGHT_TILE) / RUN_BOAR_CORNER_SPEED_MULT;
    expect(afterFourStraight).toBeGreaterThan(atStart * expected * 0.95);
    expect(afterCorner).toBeCloseTo(atStart, 1);
    expect(boar.straightTiles).toBe(0);
  });

  it('keeps a Mole untouchable until it comes up near the Fire', () => {
    const sim = new Sim(seedFor('mole'));
    const fire = sim.firePos;
    // A path longer than the surfaced stretch, with a tower at each end of it.
    const tiles = row(1, 0, RUN_MOLE_SURFACE_TILES + 1);
    for (const p of tiles) clearTile(sim, p);
    sim.pathheads[0].tiles = tiles;
    for (const p of [{ x: 0, y: 2 }, { x: fire.x + 2, y: 2 }]) { clearTile(sim, p); sim.grid[p.y][p.x].tileId = 'acorn_tower'; }
    (sim as any).isLitForPlanning = () => true;
    (sim as any).beginDay(WEAVE_SPECIAL_FROM);
    expect(sim.ringBell()).toBe(true);

    let underground = 0;
    let hurt = false;
    while (sim.phase === 'NIGHT_PHASE') {
      sim.step(0.05);
      for (const mole of sim.enemies.filter((e) => e.kind === 'mole')) {
        if (mole.burrowed) { underground++; expect(mole.hp).toBe(mole.maxHp); }
        else if (mole.hp < mole.maxHp) hurt = true;
      }
    }
    expect(underground).toBeGreaterThan(0);
    expect(hurt).toBe(true);
  });

  it('marks where Moles come up only for Mole runs', () => {
    const sim = new Sim(seedFor('mole'));
    sim.setHitView('special');
    sim.setHoveredTile(null);
    // Opening paths are short, so Moles would come up at the far end.
    expect(sim.getRunSnapshot().moleSurfaceTiles).toEqual([sim.pathheads[0].tiles[0]]);
    const short = spawnOnPath(sim, 'mole', [...sim.pathheads[0].tiles, sim.firePos]);
    expect(short.burrowed).toBe(false);
    const boar = new Sim(seedFor('boar'));
    boar.setHitView('special');
    boar.setHoveredTile(null);
    expect(boar.getRunSnapshot().moleSurfaceTiles).toEqual([]);
  });
});

describe('drafts', () => {
  it('offers three choices on every draft night, all run and deep into Endless', () => {
    const endless = Array.from({ length: 16 }, (_, i) => RUN_MAX_DAYS + 2 + i * 2);
    for (let seed = 1; seed <= 6; seed++) {
      const sim = new Sim(seed);
      sim.pickRunRule('thorn_garden');
      for (const day of [...RUN_DRAFT_DAYS, ...endless]) {
        sim.day = day;
        sim.isEndless = day > RUN_MAX_DAYS;
        const choices = (sim as any).rollDraftChoices() as DraftOption[];
        expect(choices, `seed ${seed} day ${day}`).toHaveLength(3);
        // Take a relic whenever one is offered, so the pool runs as low as it can.
        const relic = choices.findIndex((c) => c.kind === 'relic');
        draft(sim, choices[Math.max(0, relic)]);
      }
    }
  });

  it('claims no reason for an option that matched none', () => {
    const sim = new Sim(1);
    sim.pickRunRule('crossfire');
    sim.day = 3;
    (sim as any).getDraftNeeds = () => new Map();
    const choices = (sim as any).rollDraftChoices() as DraftOption[];
    expect(choices).toHaveLength(3);
    expect(choices.map((c) => c.role)).toEqual(['fits', undefined, 'new']);
    expect('role' in choices[1]).toBe(false);
  });

  it('offers one fitting, one answering and one new option, deterministically', () => {
    for (let seed = 1; seed <= 30; seed++) {
      const roll = () => {
        const sim = new Sim(seed);
        sim.pickRunRule('crossfire');
        sim.day = 3;
        return { sim, choices: (sim as any).rollDraftChoices() as DraftOption[] };
      };
      const { sim, choices } = roll();
      expect(roll().choices).toEqual(choices);
      expect(choices.map((c) => c.role)).toEqual(['fits', 'answers', 'new']);
      expect(new Set(choices.map((c) => c.name)).size).toBe(3);
      expect(choices.filter((c) => c.rarity === 'rare').length).toBeLessThanOrEqual(1);

      const tags = (c: DraftOption) => RUN_DRAFT_OPTION_TAGS[
        c.kind === 'card' ? c.specialId : c.relicId];
      const needs = (sim as any).getDraftNeeds() as Map<string, number>;
      const fit = (sim as any).getDraftFitTags() as Set<string>;
      expect(RUN_ENEMY_ANSWER_TAGS[sim.runRaider].every((t) => needs.has(t))).toBe(true);
      expect(tags(choices[0]).some((t) => fit.has(t))).toBe(true);
      expect(tags(choices[1]).some((t) => needs.has(t))).toBe(true);
      expect(tags(choices[2]).some((t) => fit.has(t))).toBe(false);
      for (const c of choices) {
        if (c.kind === 'relic') expect(c.replaces).toBeNull();
        else expect(c.replaces).toBe(c.cardKind === 'path' ? null : (sim as any).findPlainCard(c.cardKind)?.name ?? null);
      }
    }
  });

  it('names only things that are on the board or in play', () => {
    const none = { towers: 0, hives: 0, patches: 0, bridges: 0, loops: 0, corners: 0 };
    expect(describeDraftFit('bell_post', { ...none, towers: 3 }, null)).toBe('Works with your 3 Acorn Towers');
    expect(describeDraftFit('golden_link', { ...none, loops: 1 }, null)).toBe('Works with your 1 Light Loop');
    // These do nothing until there are two.
    expect(describeDraftFit('tidebreaker', { ...none, bridges: 1 }, null)).toBeNull();
    expect(describeDraftFit('loop_power', { ...none, loops: 1 }, null)).toBeNull();
    expect(describeDraftFit('briar_hive', none, 'great_swarm')).toBe('Works with The Great Swarm');
    expect(describeDraftFit('crow_berries', { ...none, patches: 5 }, 'thorn_garden')).toBeNull();
  });
});
