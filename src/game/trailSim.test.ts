import { describe, expect, it } from 'vitest';
import {
  CARDINAL_DIRS,
  GRID_SIZE,
  HIGH_GROUND_ELEVATION,
  LANTERN_LIGHT_RADIUS,
  TILE_SPECS,
  isInBounds,
  sameTile,
  tileKey,
} from './constants';
import {
  TRAIL_DEFAULT_SEEDS,
  TRAIL_DRAFT_DAYS,
  TRAIL_DRAFT_SKIP_BONUS,
  TRAIL_GOLDEN_TETHER_LOOP_BONUS,
  TRAIL_GOLDEN_TETHER_MAX_LOOPS,
  TRAIL_HARE_TETHER_RANGE,
  TRAIL_LOOKOUT_SHOT_MULT,
  TRAIL_MAX_DAYS,
  TRAIL_POCKET_COST,
  TRAIL_SKIP_BASE_COST,
  TRAIL_STARTING_BERRIES,
  TRAIL_STARTING_HEARTH_HP,
  TRAIL_TETHER_RANGE,
  getTrailBuyCardCost,
  getTrailQueueSize,
  getTrailRelightCost,
  getTrailSkipCost,
} from './trailRules';
import { TrailSim } from './trailSim';
import type { EnemyState, GridPos } from './types';
import type { TrailCard } from './trailTypes';

function findValidPos(sim: TrailSim, card: TrailCard): GridPos | null {
  for (let y = 0; y < GRID_SIZE; y++) {
    for (let x = 0; x < GRID_SIZE; x++) {
      if (sim.canPlaceTrailCard({ x, y }, card).valid) {
        return { x, y };
      }
    }
  }
  return null;
}

function playDayGreedily(sim: TrailSim): void {
  let guard = 20;
  while (sim.phase === 'DAY_PHASE' && sim.dayQueue.length > 0 && guard-- > 0) {
    const active = sim.activeCard!;
    let pos: GridPos | null = null;
    if (active.kind === 'trail') {
      // Extend the shorter trailhead first so both lanes grow into a nice killzone.
      const sorted = [...sim.trailheads].sort((a, b) => a.tiles.length - b.tiles.length);
      for (const th of sorted) {
        const head = th.tiles[0];
        for (const d of CARDINAL_DIRS) {
          const cand = { x: head.x + d.x, y: head.y + d.y };
          if (sim.canPlaceTrailCard(cand, active).valid) {
            pos = cand;
            break;
          }
        }
        if (pos) break;
      }
    }
    if (!pos) pos = findValidPos(sim, active);
    if (pos) {
      sim.placeActiveCardAt(pos);
    } else {
      expect(sim.skipActiveCard()).toBe(true);
    }
  }
}

function runNightToEnd(sim: TrailSim, maxSteps = 2000): void {
  let steps = 0;
  while (sim.phase === 'NIGHT_PHASE' && steps++ < maxSteps) {
    sim.step(0.05);
  }
}

function findDryEmptyTile(sim: TrailSim, requireLit: boolean): GridPos {
  for (let y = 0; y < GRID_SIZE; y++) {
    for (let x = 0; x < GRID_SIZE; x++) {
      const t = sim.grid[y][x];
      if (
        t.terrain !== 'creek' &&
        !t.isCliff &&
        !t.landmarkId &&
        t.tileId === 'empty' &&
        t.isConnectedToHearth === requireLit
      ) {
        return { x, y };
      }
    }
  }
  throw new Error(`No dry empty tile found with requireLit=${requireLit}`);
}

describe('TrailSim rules & initialization', () => {
  it('initializes deterministically with 2 contiguous trailheads and ink/lit separation', () => {
    const a = new TrailSim(1, 'badger');
    const b = new TrailSim(1, 'badger');
    expect(a.getTrailSnapshot().trailheads).toEqual(b.getTrailSnapshot().trailheads);
    expect(a.day).toBe(1);
    expect(a.hearthHp).toBe(TRAIL_STARTING_HEARTH_HP);
    expect(a.berries).toBe(TRAIL_STARTING_BERRIES);
    expect(a.squads).toEqual([]);
    expect(a.isFrontierMode()).toBe(false);

    // 2 trailheads: #1 active Day 1, #2 wakes Day 4
    expect(a.trailheads).toHaveLength(2);
    expect(a.trailheads[0].active).toBe(true);
    expect(a.trailheads[0].activatesOnDay).toBe(1);
    expect(a.trailheads[1].active).toBe(false);
    expect(a.trailheads[1].activatesOnDay).toBe(4);

    // Each trailhead is contiguous (length 2-3) and connects to Hearth
    for (const th of a.trailheads) {
      expect(th.tiles.length).toBeGreaterThanOrEqual(2);
      expect(th.tiles.length).toBeLessThanOrEqual(3);
      const last = th.tiles[th.tiles.length - 1];
      expect(Math.abs(last.x - a.hearthPos.x) + Math.abs(last.y - a.hearthPos.y)).toBe(1);
      for (let i = 0; i < th.tiles.length - 1; i++) {
        const cur = th.tiles[i];
        const nxt = th.tiles[i + 1];
        expect(Math.abs(cur.x - nxt.x) + Math.abs(cur.y - nxt.y)).toBe(1);
      }
    }

    // Starter Berry Patch is placed on a lit tile
    let litPatches = 0;
    let unlitTiles = 0;
    for (let y = 0; y < GRID_SIZE; y++) {
      for (let x = 0; x < GRID_SIZE; x++) {
        const t = a.grid[y][x];
        if (t.tileId === 'berry_patch' && t.isConnectedToHearth) litPatches++;
        if (!t.isConnectedToHearth) unlitTiles++;
      }
    }
    expect(litPatches).toBe(1);
    expect(unlitTiles).toBeGreaterThan(20);
  });

  it('supports all TRAIL_DEFAULT_SEEDS cleanly', () => {
    for (const entry of TRAIL_DEFAULT_SEEDS) {
      const sim = new TrailSim(entry.seed, 'badger');
      expect(sim.trailheads).toHaveLength(2);
      expect(sim.dayQueue).toHaveLength(getTrailQueueSize(1));
      expect(sim.activeCard?.kind).toBe('trail');
      expect(sim.isActiveCardUnplaceable()).toBe(false);
      expect(sim.getSnapshot().day).toBe(1);
    }
  });

  it('enforces Light = Buildable for towers/patches and tether range for lanterns', () => {
    const sim = new TrailSim(9003, 'badger');
    const unlit = findDryEmptyTile(sim, false);
    const lit = findDryEmptyTile(sim, true);

    const acornCard = { uid: 't_acorn', kind: 'acorn' as const, name: 'Acorn Tower', shortDesc: '', tileId: 'squirrel_belfry' as const };
    const patchCard = { uid: 't_patch', kind: 'patch' as const, name: 'Berry Patch', shortDesc: '', tileId: 'berry_patch' as const };
    const lanternCard = { uid: 't_lantern', kind: 'lantern' as const, name: 'Lantern', shortDesc: '', tileId: 'lantern_post' as const };

    expect(sim.canPlaceTrailCard(unlit, acornCard).valid).toBe(false);
    expect(sim.canPlaceTrailCard(unlit, acornCard).reason).toBe('Needs light');
    expect(sim.canPlaceTrailCard(unlit, patchCard).valid).toBe(false);
    expect(sim.canPlaceTrailCard(lit, acornCard).valid).toBe(true);
    expect(sim.canPlaceTrailCard(lit, patchCard).valid).toBe(true);

    // Far corner is outside tether range
    const farTile = { x: 0, y: 0 };
    expect(sim.canPlaceTrailCard(farTile, lanternCard).valid).toBe(false);
    expect(sim.canPlaceTrailCard(farTile, lanternCard).reason).toBe('Too far from light network');
  });

  it('extends trailhead, auto-bridges creeks, counts corners, and provides wave plan preview', () => {
    const sim = new TrailSim(1, 'badger');
    const head = sim.trailheads[0].tiles[0];
    const active = sim.activeCard!;
    expect(active.kind).toBe('trail');

    const validExt = findValidPos(sim, active)!;
    expect(Math.abs(validExt.x - head.x) + Math.abs(validExt.y - head.y)).toBeLessThanOrEqual(
      Math.max(...sim.trailheads.map((th) => Math.abs(th.tiles[0].x - validExt.x) + Math.abs(th.tiles[0].y - validExt.y))),
    );

    // Wave plan preview returns extended path
    const preview = sim.getWavePlanPreview(validExt, sim.hand[0]);
    expect(preview).not.toBeNull();

    sim.placeActiveCardAt(validExt);
    expect(sim.trailheads.some((th) => sameTile(th.tiles[0], validExt))).toBe(true);

    // Auto-bridge check on a creek tile adjacent to a trailhead head
    const creekTile = { x: 4, y: 7 };
    sim.grid[creekTile.y][creekTile.x].terrain = 'creek';
    sim.grid[creekTile.y][creekTile.x].tileId = 'empty';
    // Force head next to creekTile
    sim.trailheads[0].tiles = [{ x: 4, y: 6 }, { x: 5, y: 6 }];
    sim.grid[6][4].tileId = 'cobble_path';
    sim.grid[6][5].tileId = 'cobble_path';
    const bridgeCard: TrailCard = { uid: 'b1', kind: 'trail', name: 'Trail', shortDesc: '', tileId: 'cobble_path' };
    sim.dayQueue.unshift(bridgeCard);
    const check = sim.canPlaceTrailCard(creekTile, bridgeCard);
    expect(check.valid).toBe(true);
    expect(check.willAutoBridge).toBe(true);
    sim.placeActiveCardAt(creekTile);
    expect(sim.grid[creekTile.y][creekTile.x].tileId).toBe('bridge');
    expect(sim.stats.bridgesBuilt).toBeGreaterThanOrEqual(1);

    // Adjacent creek tiles cannot become a second bridge beside the first.
    const adjCreekPos = { x: 5, y: 7 };
    expect(sim.grid[adjCreekPos.y][adjCreekPos.x].terrain).toBe('creek');
    const adjBridgeCard: TrailCard = { uid: 'b2', kind: 'trail', name: 'Trail', shortDesc: '', tileId: 'cobble_path' };
    sim.dayQueue.unshift(adjBridgeCard);
    expect(sim.canPlaceTrailCard(adjCreekPos, adjBridgeCard)).toEqual({
      valid: false,
      reason: "Can't build beside another bridge",
    });
    expect(sim.placeActiveCardAt(adjCreekPos)).toBe(false);
    sim.dayQueue.shift();

    // Diagonal creek tiles touching a bridge corner are also blocked.
    const diagCreekPos = { x: 3, y: 8 };
    const diagOrigTerrain = sim.grid[diagCreekPos.y][diagCreekPos.x].terrain;
    sim.grid[diagCreekPos.y][diagCreekPos.x].terrain = 'creek';
    sim.grid[diagCreekPos.y][diagCreekPos.x].tileId = 'empty';
    expect(sim.canPlaceTrailCard(diagCreekPos, adjBridgeCard)).toEqual({
      valid: false,
      reason: "Can't build beside another bridge",
    });
    sim.grid[diagCreekPos.y][diagCreekPos.x].terrain = diagOrigTerrain;

    // Corner counting: add a 90° turn onto dry ground.
    const turnPos = { x: 5, y: 7 };
    sim.grid[turnPos.y][turnPos.x].terrain = 'wilderness';
    sim.grid[turnPos.y][turnPos.x].tileId = 'empty';
    sim.dayQueue.unshift({ uid: 't_turn', kind: 'trail', name: 'Trail', shortDesc: '', tileId: 'cobble_path' });
    sim.placeActiveCardAt(turnPos);
    expect(sim.trailheads[0].corners).toBeGreaterThanOrEqual(1);
  });

  it('starts trailheads on dry land and rejects bridges on creek bends', () => {
    for (const seed of [1, 2, 6, 14, 20, 44, 9003, 9021]) {
      const sim = new TrailSim(seed, 'badger');
      for (const th of sim.trailheads) {
        for (const p of th.tiles) {
          expect(sim.grid[p.y][p.x].terrain, `seed ${seed} trailhead tile (${p.x},${p.y})`).not.toBe('creek');
          expect(sim.grid[p.y][p.x].tileId, `seed ${seed} trailhead tile (${p.x},${p.y})`).not.toBe('bridge');
        }
      }
    }

    // Seed 1's creek bends at (7,5) with creek to the east (8,5) and south (7,6).
    const sim = new TrailSim(1, 'badger');
    sim.trailheads[0].tiles = [{ x: 6, y: 5 }, { x: 5, y: 5 }];
    sim.grid[5][6].tileId = 'cobble_path';
    const card: TrailCard = { uid: 'bend_test', kind: 'trail', name: 'Trail', shortDesc: '', tileId: 'cobble_path' };
    expect(sim.canPlaceTrailCard({ x: 7, y: 5 }, card)).toEqual({
      valid: false,
      reason: 'Bridge needs a straight creek',
    });
  });

  it('supports anti-softlock branching when all trailheads are sealed', () => {
    const sim = new TrailSim(9003, 'badger');
    // Seal every orthogonal neighbor of every trailhead head by placing cliffs.
    for (const th of sim.trailheads) {
      const head = th.tiles[0];
      for (const d of CARDINAL_DIRS) {
        const nx = head.x + d.x;
        const ny = head.y + d.y;
        if (!isInBounds(nx, ny)) continue;
        if (sameTile({ x: nx, y: ny }, th.tiles[1]) || sameTile({ x: nx, y: ny }, sim.hearthPos)) continue;
        sim.grid[ny][nx].isCliff = true;
      }
    }
    (sim as any).recomputeTrailheadStats();
    expect(sim.trailheads.every((th) => th.sealed)).toBe(true);

    // Anti-softlock: player can still branch off an interior trail tile!
    const trailCard = sim.activeCard!;
    const branchPos = findValidPos(sim, trailCard);
    expect(branchPos).not.toBeNull();
    const prevCount = sim.trailheads.length;
    expect(sim.placeActiveCardAt(branchPos!)).toBe(true);
    expect(sim.trailheads.length).toBe(prevCount + 1);
  });

  it('preserves dormant schedule on anti-softlock branches and reports dormant trailheads', () => {
    const sim = new TrailSim(9003, 'badger');
    const dormant = sim.trailheads.find((th) => !th.active)!;
    expect(dormant).toBeDefined();
    expect(sim.getDormantTrailheads()).toEqual([
      { pos: dormant.tiles[0], activatesOnDay: dormant.activatesOnDay },
    ]);

    // Seal all trailheads so only anti-softlock branching is legal.
    for (const th of sim.trailheads) {
      const head = th.tiles[0];
      for (const d of CARDINAL_DIRS) {
        const nx = head.x + d.x;
        const ny = head.y + d.y;
        if (!isInBounds(nx, ny)) continue;
        if (sameTile({ x: nx, y: ny }, th.tiles[1]) || sameTile({ x: nx, y: ny }, sim.hearthPos)) continue;
        sim.grid[ny][nx].isCliff = true;
      }
    }
    (sim as any).recomputeTrailheadStats();

    // Find a branch tile adjacent ONLY to the dormant trailhead's interior tile.
    const activeSet = new Set(
      sim.trailheads.filter((th) => th.active).flatMap((th) => th.tiles.map((p) => `${p.x},${p.y}`)),
    );
    let dormantBranchPos: GridPos | null = null;
    for (const t of dormant.tiles) {
      for (const d of CARDINAL_DIRS) {
        const p = { x: t.x + d.x, y: t.y + d.y };
        if (!sim.canPlaceTrailCard(p, sim.activeCard!).valid) continue;
        const adjActive = CARDINAL_DIRS.some((nd) => activeSet.has(`${p.x + nd.x},${p.y + nd.y}`));
        if (!adjActive) {
          dormantBranchPos = p;
          break;
        }
      }
      if (dormantBranchPos) break;
    }
    if (dormantBranchPos) {
      const prevCount = sim.trailheads.length;
      expect(sim.placeActiveCardAt(dormantBranchPos)).toBe(true);
      expect(sim.trailheads.length).toBe(prevCount + 1);
      const spawned = sim.trailheads[sim.trailheads.length - 1];
      expect(spawned.active).toBe(false);
      expect(spawned.activatesOnDay).toBe(dormant.activatesOnDay);
    }
  });

  it('sets special visual metadata on placement and carries it on Hare lantern move', () => {
    const sim = new TrailSim(1, 'hare');
    const prismCard: TrailCard = {
      uid: 'sp_prism',
      kind: 'lantern',
      specialId: 'prism_post',
      name: 'Prism Post',
      shortDesc: '',
      tileId: 'lantern_post',
    };
    sim.dayQueue.unshift(prismCard);
    const pos = findValidPos(sim, prismCard)!;
    expect(sim.placeActiveCardAt(pos)).toBe(true);
    expect(sim.grid[pos.y][pos.x].specialCardId).toBe('prism_post');
    expect(sim.grid[pos.y][pos.x].trailSpecialId).toBe('prism_post');
    expect(sim.grid[pos.y][pos.x].specialLabel).toBe('Prism Post');

    // Move lantern with Hare perk and verify metadata transfers cleanly.
    let target: GridPos | null = null;
    for (let y = 0; y < GRID_SIZE && !target; y++) {
      for (let x = 0; x < GRID_SIZE && !target; x++) {
        if (!sameTile({ x, y }, pos) && sim.canMoveLanternTo(pos, { x, y })) {
          target = { x, y };
        }
      }
    }
    expect(target).not.toBeNull();
    expect(sim.moveLantern(pos, target!)).toBe(true);
    expect(sim.grid[pos.y][pos.x].trailSpecialId).toBeUndefined();
    expect(sim.grid[target!.y][target!.x].specialCardId).toBe('prism_post');
    expect(sim.grid[target!.y][target!.x].trailSpecialId).toBe('prism_post');
    expect(sim.grid[target!.y][target!.x].specialLabel).toBe('Prism Post');
  });

  it('gives Hare a starter Watchfire and Badger an Iron Wick burst on snuff', () => {
    const hare = new TrailSim(1, 'hare');
    const allHareCards = [...hare.dayQueue, ...hare.deck];
    expect(allHareCards.some((c) => c.specialId === 'watchfire')).toBe(true);

    const badger = new TrailSim(1, 'badger');
    const lanternCard: TrailCard = {
      uid: 'b_l',
      kind: 'lantern',
      name: 'Lantern',
      shortDesc: '',
      tileId: 'lantern_post',
    };
    badger.dayQueue.unshift(lanternCard);
    const lPos = findValidPos(badger, lanternCard)!;
    expect(badger.placeActiveCardAt(lPos)).toBe(true);
    const enemy: EnemyState = {
      id: 'stoat_test',
      kind: 'stoat',
      entryEdge: 'west',
      pos: { x: lPos.x + 0.5, y: lPos.y },
      path: [{ ...lPos }],
      pathIndex: 0,
      hp: 60,
      maxHp: 60,
      damage: 10,
      moveSpeed: 1,
      attackCooldown: 0,
      attackInterval: 1,
      targetTile: null,
      targetSquadId: null,
      slowTimer: 0,
      slowFactor: 1,
      facingAngle: 0,
      attackAnimTimer: 0,
      hitFlashTimer: 0,
      isFlying: false,
      knockbackTimer: 0,
      knockbackVel: { x: 0, y: 0 },
      stunTimer: 0,
    };
    badger.enemies.push(enemy);
    (badger as any).snuffLanternAt(lPos);
    expect(badger.grid[lPos.y][lPos.x].isSnuffed).toBe(true);
    expect(enemy.hp).toBeLessThan(60);
    expect(enemy.stunTimer).toBeGreaterThan(0);
  });

  it('fires two scaled acorns from Lookout Tower beside a trail corner', () => {
    const sim = new TrailSim(1, 'squirrel');
    const lookoutCard: TrailCard = {
      uid: 'lk_test',
      kind: 'acorn',
      specialId: 'lookout',
      name: 'Lookout Tower',
      shortDesc: '',
      tileId: 'squirrel_belfry',
    };
    sim.dayQueue.unshift(lookoutCard);
    // Find a valid lit tile adjacent to a trail corner or on high ground.
    let pos: GridPos | null = null;
    for (let y = 0; y < GRID_SIZE && !pos; y++) {
      for (let x = 0; x < GRID_SIZE && !pos; x++) {
        if (!sim.canPlaceTrailCard({ x, y }, lookoutCard).valid) continue;
        if (
          sim.grid[y][x].elevation >= HIGH_GROUND_ELEVATION ||
          (sim as any).isAdjacentToTrailCorner8({ x, y })
        ) {
          pos = { x, y };
        }
      }
    }
    if (!pos) {
      // Extend trail once with a 90° bend so a corner exists inside Hearth light.
      const th = sim.trailheads[0];
      const [tip, prev] = th.tiles;
      const dx = tip.x - prev.x;
      const dy = tip.y - prev.y;
      const turn = { x: tip.x - dy, y: tip.y + dx };
      if (isInBounds(turn.x, turn.y)) {
        sim.dayQueue.unshift({ uid: 'tr_c', kind: 'trail', name: 'Trail', shortDesc: '', tileId: 'cobble_path' });
        sim.placeActiveCardAt(turn);
      }
      for (let y = 0; y < GRID_SIZE && !pos; y++) {
        for (let x = 0; x < GRID_SIZE && !pos; x++) {
          if (sim.canPlaceTrailCard({ x, y }, lookoutCard).valid && (sim as any).isAdjacentToTrailCorner8({ x, y })) {
            pos = { x, y };
          }
        }
      }
    }
    expect(pos).not.toBeNull();
    expect(sim.placeActiveCardAt(pos!)).toBe(true);
    const tile = sim.grid[pos!.y][pos!.x];
    tile.fireCooldown = 0;
    const enemy: EnemyState = {
      id: 'w_test',
      kind: 'weasel',
      entryEdge: 'west',
      pos: { x: pos!.x + 0.8, y: pos!.y },
      path: [{ ...pos! }],
      pathIndex: 0,
      hp: 200,
      maxHp: 200,
      damage: 1,
      moveSpeed: 0,
      attackCooldown: 0,
      attackInterval: 1,
      targetTile: null,
      targetSquadId: null,
      slowTimer: 0,
      slowFactor: 1,
      facingAngle: 0,
      attackAnimTimer: 0,
      hitFlashTimer: 0,
      isFlying: false,
      knockbackTimer: 0,
      knockbackVel: { x: 0, y: 0 },
    };
    sim.enemies.push(enemy);
    (sim as any).updateDefenses(0.05);
    expect(sim.projectiles.length).toBe(2);
    const expectedBase = sim.grid[pos!.y][pos!.x].elevation >= HIGH_GROUND_ELEVATION
      ? 24 * 1.25
      : 24;
    expect(sim.projectiles[0].damage).toBeCloseTo(expectedBase * TRAIL_LOOKOUT_SHOT_MULT, 2);
  });

  it('handles pocket/swap, escalating skip costs, and free skip when unplaceable', () => {
    const sim = new TrailSim(1, 'badger');
    const startBerries = sim.berries;
    const first = sim.activeCard!;
    const second = sim.nextCard!;

    // Pocket costs TRAIL_POCKET_COST
    expect(sim.pocketOrSwapActiveCard()).toBe(true);
    expect(sim.berries).toBe(startBerries - TRAIL_POCKET_COST);
    expect(sim.pocketCard?.uid).toBe(first.uid);
    expect(sim.activeCard?.uid).toBe(second.uid);

    // Swap is free
    const beforeSwap = sim.berries;
    expect(sim.pocketOrSwapActiveCard()).toBe(true);
    expect(sim.berries).toBe(beforeSwap);
    expect(sim.activeCard?.uid).toBe(first.uid);
    expect(sim.pocketCard?.uid).toBe(second.uid);

    // Skip escalates cost
    expect(getTrailSkipCost(0)).toBe(TRAIL_SKIP_BASE_COST);
    expect(getTrailSkipCost(1)).toBe(TRAIL_SKIP_BASE_COST + 1);
    const beforeSkip = sim.berries;
    expect(sim.skipActiveCard()).toBe(true);
    expect(sim.berries).toBe(beforeSkip - TRAIL_SKIP_BASE_COST);

    // Free skip when unplaceable
    sim.berries = 0;
    const blocker: TrailCard = { uid: 'u1', kind: 'acorn', name: 'Acorn', shortDesc: '', tileId: 'squirrel_belfry' };
    // Occupy all lit tiles
    for (let y = 0; y < GRID_SIZE; y++) {
      for (let x = 0; x < GRID_SIZE; x++) {
        if (sim.grid[y][x].isConnectedToHearth && sim.grid[y][x].tileId === 'empty') {
          sim.grid[y][x].tileId = 'cottage';
        }
      }
    }
    sim.dayQueue.unshift(blocker);
    expect(sim.isActiveCardUnplaceable()).toBe(true);
    expect(sim.skipActiveCard()).toBe(true);
    expect(sim.berries).toBe(0);
  });
});

describe('TrailSim keepers, synergies, and combat', () => {
  it('applies Keeper perks (Badger, Hare, Otter, Squirrel)', () => {
    // Badger: relight cost 1, +1 barricade in deck
    const badger = new TrailSim(9003, 'badger');
    expect(getTrailRelightCost('badger')).toBe(1);
    expect(badger.getTetherRange()).toBe(TRAIL_TETHER_RANGE);
    const badgerHasBarricade = [...badger.deck, ...badger.dayQueue].some((c) => c.specialId === 'barricade');
    expect(badgerHasBarricade).toBe(true);

    // Hare: tether range 3.1, 1 free lantern move per Day
    const hare = new TrailSim(9003, 'hare');
    expect(hare.getTetherRange()).toBe(TRAIL_HARE_TETHER_RANGE);
    expect(hare.freeLanternMovesLeft).toBe(1);
    const lPos = findDryEmptyTile(hare, true);
    hare.dayQueue.unshift({ uid: 'hl', kind: 'lantern', name: 'Lantern', shortDesc: '', tileId: 'lantern_post' });
    expect(hare.placeActiveCardAt(lPos)).toBe(true);
    const moveTarget = (() => {
      for (let y = 0; y < GRID_SIZE; y++) {
        for (let x = 0; x < GRID_SIZE; x++) {
          const p = { x, y };
          if (hare.canMoveLanternTo(lPos, p)) return p;
        }
      }
      throw new Error('No valid move target for Hare lantern');
    })();
    expect(hare.moveLantern(lPos, moveTarget)).toBe(true);
    expect(hare.grid[moveTarget.y][moveTarget.x].tileId).toBe('lantern_post');
    expect(hare.grid[lPos.y][lPos.x].tileId).toBe('empty');
    expect(hare.freeLanternMovesLeft).toBe(0);

    // Otter: extra creek patch berry & lantern_bridge in deck
    const otter = new TrailSim(9003, 'otter');
    expect([...otter.deck, ...otter.dayQueue].some((c) => c.specialId === 'lantern_bridge')).toBe(true);
    const patchPos = findDryEmptyTile(otter, true);
    otter.grid[patchPos.y][patchPos.x].tileId = 'berry_patch';
    otter.grid[patchPos.y][patchPos.x].isConnectedToHearth = true;
    const adjX = Math.min(GRID_SIZE - 1, patchPos.x + 1);
    otter.grid[patchPos.y][adjX].terrain = 'creek';
    const otterInc = otter.computeIncomeBreakdown();
    expect(otterInc.creekBonus).toBeGreaterThanOrEqual(2);

    // Squirrel: lookout in deck
    const squirrel = new TrailSim(9003, 'squirrel');
    expect([...squirrel.deck, ...squirrel.dayQueue].some((c) => c.specialId === 'lookout')).toBe(true);
  });

  it('activates Closed Light Loops and Golden Tether bonus', () => {
    const sim = new TrailSim(9003, 'hare');
    // Build a triangle loop around Hearth (5,5): (5,3) <-> (7,5) <-> (5,5)
    const p1 = { x: 5, y: 3 };
    const p2 = { x: 7, y: 5 };
    for (const p of [p1, p2]) {
      const t = sim.grid[p.y][p.x];
      t.tileId = 'lantern_post';
      t.placed = true;
      t.hp = TILE_SPECS.lantern_post.maxHp;
      t.maxHp = TILE_SPECS.lantern_post.maxHp;
      t.baseLightRadius = LANTERN_LIGHT_RADIUS;
      t.isSnuffed = false;
    }
    (sim as any).recomputeTrailNetwork(true);
    expect(sim.loopCount).toBeGreaterThanOrEqual(1);

    const beforeRelic = sim.computeIncomeBreakdown().loopBonus;
    sim.relics.push('golden_tether');
    const afterRelic = sim.computeIncomeBreakdown().loopBonus;
    expect(afterRelic).toBe(
      beforeRelic + Math.min(sim.loopCount, TRAIL_GOLDEN_TETHER_MAX_LOOPS) * TRAIL_GOLDEN_TETHER_LOOP_BONUS,
    );
  });

  it('supports buyExtraCard Berry sink with escalating cost, upcomingCards peek, and Beehive ground-chip fallback', () => {
    const sim = new TrailSim(9003, 'badger');
    sim.berries = 20;
    const beforeTotal = sim.getTrailSnapshot().queueTotal;
    const beforeUpcoming = sim.getTrailSnapshot().upcomingCards.length;
    expect(beforeUpcoming).toBe(beforeTotal - 1);

    const cost0 = getTrailBuyCardCost(0);
    const cost1 = getTrailBuyCardCost(1);
    expect(sim.getTrailSnapshot().buyTileCost).toBe(cost0);
    expect(sim.buyExtraCard()).toBe(true);
    expect(sim.berries).toBe(20 - cost0);
    expect(sim.getTrailSnapshot().queueTotal).toBe(beforeTotal + 1);
    expect(sim.getTrailSnapshot().upcomingCards.length).toBe(beforeUpcoming + 1);
    expect(sim.getTrailSnapshot().buyTileCost).toBe(cost1);
    expect(sim.buyExtraCard()).toBe(true);
    expect(sim.berries).toBe(20 - cost0 - cost1);

    // Regular Beehive should sting a lit ground Weasel when no flying Crow is in range
    const hivePos = findDryEmptyTile(sim, true);
    const hiveTile = sim.grid[hivePos.y][hivePos.x];
    hiveTile.tileId = 'bee_hive';
    hiveTile.placed = true;
    hiveTile.isConnectedToHearth = true;
    hiveTile.fireCooldown = 0;
    sim.phase = 'NIGHT_PHASE';
    sim.enemies = [{
      id: 'weasel_chip',
      kind: 'weasel',
      pos: { x: hivePos.x, y: hivePos.y },
      path: [{ x: hivePos.x, y: hivePos.y }, { ...sim.hearthPos }],
      pathIndex: 1,
      hp: 40,
      maxHp: 40,
      damage: 10,
      moveSpeed: 0.7,
      attackCooldown: 0,
      attackInterval: 1,
      targetTile: null,
      targetSquadId: null,
      slowTimer: 0,
      slowFactor: 1,
      facingAngle: 0,
      attackAnimTimer: 0,
      hitFlashTimer: 0,
      isFlying: false,
      knockbackTimer: 0,
      knockbackVel: { x: 0, y: 0 },
      stunTimer: 0,
    }];
    (sim as any).updateDefenses(0.1);
    expect(sim.enemies[0].hp).toBeLessThan(40);
  });

  it('activates Prism wire burn, Millwheel income, Briar Hive requirement, Watchfire zap, and Short Wick burst', () => {
    const sim = new TrailSim(9003, 'hare');

    // Millwheel patch income scales with bridges
    const mp = findDryEmptyTile(sim, true);
    sim.grid[mp.y][mp.x].tileId = 'berry_patch';
    sim.grid[mp.y][mp.x].isConnectedToHearth = true;
    (sim as any).structureSpecials.set(tileKey(mp.x, mp.y), 'millwheel');
    sim.grid[0][0].tileId = 'bridge';
    sim.grid[0][1].tileId = 'bridge';
    expect(sim.computeIncomeBreakdown().millwheelBonus).toBe(2);

    // Prism post burns ground enemy near its lit tether wire
    const lPos = { x: 5, y: 3 };
    sim.grid[lPos.y][lPos.x].tileId = 'lantern_post';
    sim.grid[lPos.y][lPos.x].placed = true;
    sim.grid[lPos.y][lPos.x].baseLightRadius = LANTERN_LIGHT_RADIUS;
    sim.grid[lPos.y][lPos.x].isSnuffed = false;
    (sim as any).structureSpecials.set(tileKey(lPos.x, lPos.y), 'prism_post');
    (sim as any).recomputeTrailNetwork(true);

    sim.enemies.push({
      id: 'e_prism',
      kind: 'weasel',
      pos: { x: 5, y: 4 }, // directly on wire (5,3)-(5,5)
      path: [{ x: 5, y: 4 }, { x: 5, y: 5 }],
      pathIndex: 1,
      hp: 100,
      maxHp: 100,
      damage: 10,
      moveSpeed: 0,
      attackCooldown: 0,
      attackInterval: 1,
      targetTile: null,
      targetSquadId: null,
      slowTimer: 0,
      slowFactor: 1,
      facingAngle: 0,
      attackAnimTimer: 0,
      hitFlashTimer: 0,
      isFlying: false,
      knockbackTimer: 0,
      knockbackVel: { x: 0, y: 0 },
    });
    (sim as any).updatePrismWires(0.5);
    expect(sim.enemies[0].hp).toBeLessThan(100);

    // Short Wick bursts when lantern snuffs
    sim.relics.push('short_wick');
    const hpBeforeSnuff = sim.enemies[0].hp;
    (sim as any).snuffLanternAt(lPos);
    expect(sim.grid[lPos.y][lPos.x].isSnuffed).toBe(true);
    expect(sim.enemies[0].hp).toBeLessThan(hpBeforeSnuff);
    expect(sim.enemies[0].stunTimer).toBeGreaterThan(0);

    // Watchfire zaps lit ground enemy
    const wf = { x: 4, y: 4 };
    sim.grid[wf.y][wf.x].tileId = 'lantern_post';
    sim.grid[wf.y][wf.x].isConnectedToHearth = true;
    sim.grid[wf.y][wf.x].isSnuffed = false;
    sim.grid[wf.y][wf.x].baseLightRadius = LANTERN_LIGHT_RADIUS;
    sim.grid[wf.y][wf.x].fireCooldown = 0;
    (sim as any).structureSpecials.set(tileKey(wf.x, wf.y), 'watchfire');
    const hpBeforeWf = sim.enemies[0].hp;
    (sim as any).updateDefenses(0.05);
    expect(sim.enemies[0].hp).toBeLessThan(hpBeforeWf);

    // Briar Hive fires anywhere in light (slows) and fires TWICE when 8-adjacent to a Berry Patch
    const bh = { x: 6, y: 4 };
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (dx === 0 && dy === 0) continue;
        const t = sim.grid[bh.y + dy]?.[bh.x + dx];
        if (t && t.tileId === 'berry_patch') t.tileId = 'empty';
      }
    }
    sim.grid[bh.y][bh.x].tileId = 'bee_hive';
    sim.grid[bh.y][bh.x].isConnectedToHearth = true;
    sim.grid[bh.y][bh.x].fireCooldown = 0;
    (sim as any).structureSpecials.set(tileKey(bh.x, bh.y), 'briar_hive');
    sim.enemies[0].pos = { x: 6, y: 5 };
    sim.enemies[0].hp = 100;
    sim.enemies[0].slowFactor = 1;
    (sim as any).updateDefenses(0.05);
    const hpAfterSingle = sim.enemies[0].hp;
    expect(hpAfterSingle).toBeLessThan(100); // fires even without adjacent patch!
    expect(sim.enemies[0].slowFactor).toBeLessThan(1);
    const singleDmg = 100 - hpAfterSingle;

    // Add adjacent patch -> fires twice for double damage!
    sim.grid[bh.y - 1][bh.x - 1].tileId = 'berry_patch';
    sim.grid[bh.y][bh.x].fireCooldown = 0;
    sim.enemies[0].hp = 100;
    (sim as any).updateDefenses(0.05);
    const doubleDmg = 100 - sim.enemies[0].hp;
    expect(doubleDmg).toBeCloseTo(singleDmg * 2, 1);
  });

  it('handles drafts on Days 2/4/6/8 and skip draft bonus', () => {
    const sim = new TrailSim(9003, 'badger');
    expect(TRAIL_DRAFT_DAYS).toEqual([2, 4, 6, 8]);

    // Finish Day 1
    playDayGreedily(sim);
    expect(sim.ringBell()).toBe(true);
    runNightToEnd(sim);
    expect(sim.phase).toBe('DAWN_PHASE');
    expect(sim.draftChoices).toHaveLength(0);
    expect(sim.continueFromDawn()).toBe(true);
    expect(sim.day).toBe(2);

    // Finish Day 2 -> Draft offered!
    playDayGreedily(sim);
    expect(sim.ringBell()).toBe(true);
    runNightToEnd(sim);
    expect(sim.phase).toBe('DAWN_PHASE');
    expect(sim.draftChoices).toHaveLength(3);
    // Cannot continue until draft picked or skipped
    expect(sim.continueFromDawn()).toBe(false);

    const berriesBefore = sim.berries;
    expect(sim.skipDraft()).toBe(true);
    expect(sim.berries).toBe(berriesBefore + TRAIL_DRAFT_SKIP_BONUS);
    expect(sim.continueFromDawn()).toBe(true);
    expect(sim.day).toBe(3);
  });

  it('reaches Day 4 waking Trailhead #2, supports Victory on Night 9, and Defeat with zero defenses', () => {
    // 1. Defeat test: play without placing defenses
    const loseSim = new TrailSim(9003, 'badger');
    while (loseSim.phase !== 'GAME_OVER' && loseSim.day <= TRAIL_MAX_DAYS) {
      if (loseSim.phase === 'DAY_PHASE') {
        playDayGreedily(loseSim);
        loseSim.ringBell();
      } else if (loseSim.phase === 'NIGHT_PHASE') {
        runNightToEnd(loseSim);
      } else if (loseSim.phase === 'DAWN_PHASE') {
        if (loseSim.draftChoices.length > 0) loseSim.skipDraft();
        loseSim.continueFromDawn();
      }
      if (loseSim.day === 4 && loseSim.phase === 'DAY_PHASE') {
        // Trailhead #2 wakes on Day 4!
        expect(loseSim.trailheads[1].active).toBe(true);
      }
    }
    expect(loseSim.phase).toBe('GAME_OVER');
    expect(loseSim.hearthHp).toBe(0);

    // 2. Victory test: strong defended village survives all 9 nights including The Pale Stag
    const winSim = new TrailSim(9003, 'squirrel');
    // Build a strong ring of High Ground Lookout Towers & Berry+Hive pairs
    const towerSpots = [
      { x: 4, y: 4 }, { x: 6, y: 4 }, { x: 4, y: 6 }, { x: 6, y: 6 },
      { x: 5, y: 3 }, { x: 5, y: 7 }, { x: 3, y: 5 }, { x: 7, y: 5 },
      { x: 3, y: 4 }, { x: 7, y: 4 }, { x: 3, y: 6 }, { x: 7, y: 6 },
    ];
    for (const p of towerSpots) {
      const t = winSim.grid[p.y][p.x];
      if (t.terrain === 'creek' || winSim.trailheads.some((th) => th.tiles.some((q) => sameTile(q, p)))) continue;
      if (t.tileId === 'hearth') continue;
      t.tileId = 'squirrel_belfry';
      t.placed = true;
      t.elevation = HIGH_GROUND_ELEVATION + 0.02;
      t.baseLightRadius = 1.2;
      t.hp = 50;
      t.maxHp = 50;
      (winSim as any).structureSpecials.set(tileKey(p.x, p.y), 'lookout');
    }
    const hiveSpot = findDryEmptyTile(winSim, true);
    winSim.grid[hiveSpot.y][hiveSpot.x].tileId = 'bee_hive';
    winSim.grid[hiveSpot.y][hiveSpot.x].placed = true;
    winSim.grid[hiveSpot.y][hiveSpot.x].hp = 45;
    winSim.grid[hiveSpot.y][hiveSpot.x].maxHp = 45;
    (winSim as any).recomputeTrailNetwork(true);

    let day4Woke = false;
    while (winSim.phase !== 'VICTORY' && winSim.phase !== 'GAME_OVER') {
      if (winSim.phase === 'DAY_PHASE') {
        if (winSim.day >= 4 && winSim.trailheads[1].active) day4Woke = true;
        playDayGreedily(winSim);
        winSim.ringBell();
      } else if (winSim.phase === 'NIGHT_PHASE') {
        runNightToEnd(winSim);
      } else if (winSim.phase === 'DAWN_PHASE') {
        if (winSim.draftChoices.length > 0) winSim.pickDraft(0);
        winSim.continueFromDawn();
      }
    }
    expect(day4Woke).toBe(true);
    expect(winSim.phase, `Lost on day ${winSim.day}, hp=${winSim.hearthHp}, trailheads=${JSON.stringify(winSim.trailheads.map((t) => t.tiles.length))}`).toBe('VICTORY');
    expect(winSim.hearthHp).toBeGreaterThan(0);
  });

  it('supports Bell Post fire-rate aura and dormant Trailhead #2 hover preview', () => {
    const sim = new TrailSim(9003, 'badger');
    // Dormant Trailhead #2 preview on Day 1
    const th2 = sim.trailheads[1];
    const th2Ext = [
      { x: th2.tiles[0].x + 1, y: th2.tiles[0].y },
      { x: th2.tiles[0].x - 1, y: th2.tiles[0].y },
      { x: th2.tiles[0].x, y: th2.tiles[0].y + 1 },
      { x: th2.tiles[0].x, y: th2.tiles[0].y - 1 },
    ].find((p) => sim.canPlaceTrailCard(p, sim.activeCard!).valid);
    expect(th2Ext).toBeDefined();
    const preview = sim.getWavePlanPreview(th2Ext!, {
      uid: sim.activeCard!.uid,
      tileId: 'cobble_path',
      name: 'Trail',
      shortDesc: '',
      cost: 0,
    });
    expect(preview?.groups.some((g) => sameTile(g.spawnTile, th2Ext!))).toBe(true);
    sim.setHoveredTile(th2Ext!);
    expect(sim.getTrailSnapshot().hoverInfo?.hints.some((h) => h.includes('wakes Day 4'))).toBe(true);

    // Bell Post support Lantern aura boosts nearby tower fire rate
    const towerPos = findDryEmptyTile(sim, true);
    sim.grid[towerPos.y][towerPos.x].tileId = 'squirrel_belfry';
    sim.grid[towerPos.y][towerPos.x].placed = true;
    const baseRate = (sim as any).getFireRateMultiplier(towerPos);

    const bellPos = findDryEmptyTile(sim, true);
    sim.dayQueue.unshift({
      uid: 'bp_1',
      kind: 'lantern',
      specialId: 'bell_post',
      name: 'Bell Post',
      shortDesc: '',
      tileId: 'lantern_post',
    });
    sim.setHoveredTile(bellPos);
    expect(sim.getTrailSnapshot().hoverInfo?.hints.some((h) => h.includes('+35% fire rate'))).toBe(true);
    expect(sim.placeActiveCardAt(bellPos)).toBe(true);
    const boostedRate = (sim as any).getFireRateMultiplier(towerPos);
    expect(boostedRate).toBeCloseTo(baseRate + 0.35, 2);

    // Lantern closing a Light Loop surfaces clear hover hint
    const loopCard: TrailCard = {
      uid: 'lp_loop',
      kind: 'lantern',
      name: 'Lantern',
      shortDesc: '',
      tileId: 'lantern_post',
    };
    sim.dayQueue.unshift(loopCard);
    // Find a valid lantern placement touching >= 2 connected relays (Hearth + Bell Post)
    let loopSpot: GridPos | null = null;
    for (let y = 0; y < GRID_SIZE && !loopSpot; y++) {
      for (let x = 0; x < GRID_SIZE && !loopSpot; x++) {
        const p = { x, y };
        if (!sim.canPlaceTrailCard(p, loopCard).valid) continue;
        if (sim.getPreviewLinks(p, 'lantern_post').neighborPositions.length >= 2) loopSpot = p;
      }
    }
    expect(loopSpot).not.toBeNull();
    sim.setHoveredTile(loopSpot!);
    expect(sim.getTrailSnapshot().hoverInfo?.hints.some((h) => h.includes('Light Loop') && h.includes('+30% fire rate'))).toBe(true);
  });

  it('guards buyExtraCard when no deck card is placeable and heals Hearth with lit Blackberry Bush', () => {
    const sim = new TrailSim(1, 'badger');
    sim.berries = 20;
    // Block every empty tile with cliffs so no card in deck/discard is placeable.
    for (let y = 0; y < GRID_SIZE; y++) {
      for (let x = 0; x < GRID_SIZE; x++) {
        const t = sim.grid[y][x];
        if (t.tileId === 'empty' && !t.landmarkId && t.terrain !== 'creek') {
          t.isCliff = true;
        }
      }
    }
    expect(sim.hasPlaceableDeckCard()).toBe(false);
    expect(sim.getTrailSnapshot().canBuyCard).toBe(false);
    expect(sim.buyExtraCard()).toBe(false);
    expect(sim.berries).toBe(20);

    // Blackberry Bush heals +1 Hearth HP on even Dawns while lit (capped at max HP).
    const bushSim = new TrailSim(1, 'badger');
    const bush = bushSim.landmarks.find((l) => l.landmarkId === 'wild_blackberry_thicket')!;
    expect(bush).toBeDefined();
    bush.isLit = true;
    bushSim.hearthHp = 8;
    bushSim.day = 1;
    (bushSim as any).resolveDawn();
    expect(bushSim.hearthHp).toBe(8);
    expect(bushSim.dawnReport?.hearthHealed).toBe(0);
    bushSim.day = 2;
    (bushSim as any).resolveDawn();
    expect(bushSim.hearthHp).toBe(9);
    expect(bushSim.dawnReport?.hearthHealed).toBe(1);
  });

  it('rolls deterministic Night modifiers on Days 3, 6, 8 and applies their effects', () => {
    const a = new TrailSim(42, 'badger');
    const b = new TrailSim(42, 'otter');
    for (const day of [3, 6, 8]) {
      expect(a.getNightModifier(day)).not.toBeNull();
      expect(a.getNightModifier(day)).toBe(b.getNightModifier(day));
    }
    expect(a.getNightModifier(1)).toBeNull();
    expect(a.getNightModifier(5)).toBeNull();
    // Unique modifiers within one run
    const picked = new Set([a.getNightModifier(3), a.getNightModifier(6), a.getNightModifier(8)]);
    expect(picked.size).toBe(3);

    // Forecast exposed on Dawn before Day 3
    a.day = 2;
    expect(a.getTrailSnapshot().nextNightModifier).toBe(a.getNightModifier(3));

    // Fog Bank shrinks light source radius during Night
    (a as any).nightModifiers[3] = 'fog_bank';
    a.day = 3;
    a.phase = 'DAY_PHASE';
    const dayRadii = a.getLightSources().map((l) => l.radius);
    a.phase = 'NIGHT_PHASE';
    const fogRadii = a.getLightSources().map((l) => l.radius);
    expect(fogRadii[0]).toBeLessThan(dayRadii[0]);

    // New Moon boosts lit outer Berry Patches
    (a as any).nightModifiers[3] = 'new_moon';
    const outer = findDryEmptyTile(a, false);
    const t = a.grid[outer.y][outer.x];
    t.tileId = 'berry_patch';
    t.placed = true;
    t.isConnectedToHearth = true;
    t.wasDamagedThisNight = false;
    const withMoon = a.computeIncomeBreakdown().newMoonBonus ?? 0;
    expect(withMoon).toBeGreaterThanOrEqual(1);
  });
});
