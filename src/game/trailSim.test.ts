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
  TRAIL_EMBER_TITHE_PER_SNUFF,
  TRAIL_FLARE_BLAST_DAMAGE,
  TRAIL_FLARE_RELIGHT_DELAY,
  TRAIL_GOLDEN_TETHER_LOOP_BONUS,
  TRAIL_GOLDEN_TETHER_MAX_LOOPS,
  TRAIL_HARE_TETHER_RANGE,
  TRAIL_LOOKOUT_SHOT_MULT,
  TRAIL_MAX_DAYS,
  TRAIL_POCKET_COST,
  TRAIL_BADGER_LANTERN_HP_MULT,
  TRAIL_LANTERN_HP_MULT,
  TRAIL_RICOCHET_DAMAGE_MULT,
  TRAIL_ROYAL_JELLY_CROW_BERRY,
  TRAIL_SKIP_BASE_COST,
  TRAIL_STARTING_BERRIES,
  TRAIL_STARTING_HEARTH_HP,
  TRAIL_SWITCHBACK_BASE_DAMAGE,
  TRAIL_SWITCHBACK_PER_CORNER_DAMAGE,
  TRAIL_SWITCHBACK_STUN,
  TRAIL_TETHER_RANGE,
  TRAIL_THORN_ORCHARD_BASE_DAMAGE,
  TRAIL_THORN_ORCHARD_PER_PATCH_DAMAGE,
  TRAIL_TIDEBREAKER_DAMAGE,
  getTrailBuyCardCost,
  getTrailQueueSize,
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

    // Each trailhead is contiguous (length 2-4) and connects to Hearth
    for (const th of a.trailheads) {
      expect(th.tiles.length).toBeGreaterThanOrEqual(2);
      expect(th.tiles.length).toBeLessThanOrEqual(4);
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
    const hp = sim.hearthPos;
    const creekTile = { x: hp.x - 1, y: hp.y + 2 };
    sim.grid[creekTile.y][creekTile.x].terrain = 'creek';
    sim.grid[creekTile.y][creekTile.x].tileId = 'empty';
    // Force head next to creekTile
    sim.trailheads[0].tiles = [{ x: hp.x - 1, y: hp.y + 1 }, { x: hp.x, y: hp.y + 1 }];
    sim.grid[hp.y + 1][hp.x - 1].tileId = 'cobble_path';
    sim.grid[hp.y + 1][hp.x].tileId = 'cobble_path';
    const bridgeCard: TrailCard = { uid: 'b1', kind: 'trail', name: 'Trail', shortDesc: '', tileId: 'cobble_path' };
    sim.dayQueue.unshift(bridgeCard);
    const check = sim.canPlaceTrailCard(creekTile, bridgeCard);
    expect(check.valid).toBe(true);
    expect(check.willAutoBridge).toBe(true);
    sim.placeActiveCardAt(creekTile);
    expect(sim.grid[creekTile.y][creekTile.x].tileId).toBe('bridge');
    expect(sim.stats.bridgesBuilt).toBeGreaterThanOrEqual(1);

    // Adjacent creek tiles cannot become a second bridge beside the first.
    const adjCreekPos = { x: hp.x, y: hp.y + 2 };
    sim.grid[adjCreekPos.y][adjCreekPos.x].terrain = 'creek';
    expect(sim.grid[adjCreekPos.y][adjCreekPos.x].terrain).toBe('creek');
    const adjBridgeCard: TrailCard = { uid: 'b2', kind: 'trail', name: 'Trail', shortDesc: '', tileId: 'cobble_path' };
    sim.dayQueue.unshift(adjBridgeCard);
    expect(sim.canPlaceTrailCard(adjCreekPos, adjBridgeCard)).toEqual({
      valid: false,
      reason: 'Can’t build next to another Bridge',
    });
    expect(sim.placeActiveCardAt(adjCreekPos)).toBe(false);
    sim.dayQueue.shift();

    // Diagonal creek tiles touching a bridge corner are also blocked.
    const diagCreekPos = { x: hp.x - 2, y: hp.y + 3 };
    const diagOrigTerrain = sim.grid[diagCreekPos.y][diagCreekPos.x].terrain;
    const diagOrigLandmark = sim.grid[diagCreekPos.y][diagCreekPos.x].landmarkId;
    sim.grid[diagCreekPos.y][diagCreekPos.x].terrain = 'creek';
    sim.grid[diagCreekPos.y][diagCreekPos.x].tileId = 'empty';
    sim.grid[diagCreekPos.y][diagCreekPos.x].landmarkId = undefined;
    expect(sim.canPlaceTrailCard(diagCreekPos, adjBridgeCard)).toEqual({
      valid: false,
      reason: 'Can’t build next to another Bridge',
    });
    sim.grid[diagCreekPos.y][diagCreekPos.x].terrain = diagOrigTerrain;
    sim.grid[diagCreekPos.y][diagCreekPos.x].landmarkId = diagOrigLandmark;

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

    // Seed 1's creek bends at (hearth+2, hearth) with creek to the east and south.
    const sim = new TrailSim(1, 'badger');
    const hp = sim.hearthPos;
    sim.trailheads[0].tiles = [{ x: hp.x + 1, y: hp.y }, { x: hp.x, y: hp.y }];
    sim.grid[hp.y][hp.x + 1].tileId = 'cobble_path';
    const card: TrailCard = { uid: 'bend_test', kind: 'trail', name: 'Trail', shortDesc: '', tileId: 'cobble_path' };
    expect(sim.canPlaceTrailCard({ x: hp.x + 2, y: hp.y }, card)).toEqual({
      valid: false,
      reason: 'Bridges only fit across a straight creek',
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
      const turns = [
        { x: tip.x - dy, y: tip.y + dx },
        { x: tip.x + dy, y: tip.y - dx },
      ];
      const trailCard: TrailCard = { uid: 'tr_c', kind: 'trail', name: 'Trail', shortDesc: '', tileId: 'cobble_path' };
      const legalTurn = turns.find((t) => isInBounds(t.x, t.y) && sim.canPlaceTrailCard(t, trailCard).valid);
      if (legalTurn) {
        sim.dayQueue.unshift(trailCard);
        sim.placeActiveCardAt(legalTurn);
      }
      // On 12x12 maps the extended starter tip can sit beyond Hearth light, so chain a Lantern toward the bend.
      const lanternCard: TrailCard = { uid: 'ln_c', kind: 'lantern', name: 'Lantern', shortDesc: '', tileId: 'lantern_post' };
      const bestLantern = Array.from({ length: GRID_SIZE * GRID_SIZE }, (_, idx) => ({
        x: idx % GRID_SIZE,
        y: Math.floor(idx / GRID_SIZE),
      }))
        .filter((c) => sim.canPlaceTrailCard(c, lanternCard).valid)
        .sort((a, b) =>
          Math.hypot(a.x - tip.x, a.y - tip.y) - Math.hypot(b.x - tip.x, b.y - tip.y),
        )[0];
      if (bestLantern) {
        sim.dayQueue.unshift(lanternCard);
        sim.placeActiveCardAt(bestLantern);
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
    // Badger: tougher lanterns (1.5x base * 1.4x Badger), +1 barricade in deck
    const badger = new TrailSim(9003, 'badger');
    const bPos = findDryEmptyTile(badger, true);
    badger.dayQueue.unshift({ uid: 'bl', kind: 'lantern', name: 'Lantern', shortDesc: '', tileId: 'lantern_post' });
    expect(badger.placeActiveCardAt(bPos)).toBe(true);
    expect(badger.grid[bPos.y][bPos.x].maxHp).toBe(
      Math.round(Math.round(TILE_SPECS.lantern_post.maxHp * TRAIL_LANTERN_HP_MULT) * TRAIL_BADGER_LANTERN_HP_MULT),
    );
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
    // Build a triangle loop around Hearth: (hx, hy-2) <-> (hx+2, hy) <-> (hx, hy)
    const hp = sim.hearthPos;
    const p1 = { x: hp.x, y: hp.y - 2 };
    const p2 = { x: hp.x + 2, y: hp.y };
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
    const hp = sim.hearthPos;
    const lPos = { x: hp.x, y: hp.y - 2 };
    sim.grid[lPos.y][lPos.x].tileId = 'lantern_post';
    sim.grid[lPos.y][lPos.x].placed = true;
    sim.grid[lPos.y][lPos.x].baseLightRadius = LANTERN_LIGHT_RADIUS;
    sim.grid[lPos.y][lPos.x].isSnuffed = false;
    (sim as any).structureSpecials.set(tileKey(lPos.x, lPos.y), 'prism_post');
    (sim as any).recomputeTrailNetwork(true);

    sim.enemies.push({
      id: 'e_prism',
      kind: 'weasel',
      entryEdge: 'west',
      pos: { x: hp.x, y: hp.y - 1 }, // directly on wire (hx,hy-2)-(hx,hy)
      path: [{ x: hp.x, y: hp.y - 1 }, { x: hp.x, y: hp.y }],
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
    const wf = { x: hp.x - 1, y: hp.y - 1 };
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
    const bh = { x: hp.x + 1, y: hp.y - 1 };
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
    expect(sim.getTrailSnapshot().hoverInfo?.hints.some((h) => h.includes('opens Day 4'))).toBe(true);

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
    expect(sim.getTrailSnapshot().hoverInfo?.hints.some((h) => h.includes('35% faster'))).toBe(true);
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
    expect(sim.getTrailSnapshot().hoverInfo?.hints.some((h) => h.includes('Light Loop'))).toBe(true);
  });

  it('matches boss forecast to shortest active trail, supports trade/redraw/tower move, and drops income rewards on Day 8 draft', () => {
    const sim = new TrailSim(1, 'badger');
    sim.day = 5;
    sim.trailheads[0].active = true;
    sim.trailheads[0].activatesOnDay = 1;
    sim.trailheads[1].active = true;
    sim.trailheads[1].activatesOnDay = 4;
    // Make Trail #2 shorter than Trail #1 and confirm forecast + spawn agree.
    while (sim.trailheads[0].tiles.length <= sim.trailheads[1].tiles.length) {
      sim.trailheads[0].tiles.push({ ...sim.trailheads[0].tiles[sim.trailheads[0].tiles.length - 1] });
    }
    const plan = (sim as any).buildWavePlan(5);
    const bossGroup = plan.groups.find((g: any) => g.enemyCounts.stoat_boss);
    expect(bossGroup?.trailIndex).toBe(1);

    // Trade once per day
    sim.berries = 20;
    expect(sim.canTradeActiveCard()).toBe(true);
    expect(sim.tradeActiveCard()).toBe(true);
    expect(sim.canTradeActiveCard()).toBe(false);

    // Day 8 draft excludes pure-income rewards
    sim.day = 8;
    for (let i = 0; i < 30; i++) {
      const choices = (sim as any).rollDraftChoices();
      for (const c of choices) {
        if (c.kind === 'relic') expect(['golden_tether', 'crows_tithe']).not.toContain(c.relicId);
        if (c.kind === 'card') expect(c.specialId).not.toBe('millwheel');
      }
    }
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

  it('weights draft rarity deterministically, guarantees a Rare on Day 4, and caps Rares at 1 per draft', () => {
    for (let seed = 1; seed <= 12; seed++) {
      const a = new TrailSim(seed, 'badger');
      const b = new TrailSim(seed, 'badger');
      a.day = 4;
      b.day = 4;
      const choicesA = (a as any).rollDraftChoices();
      const choicesB = (b as any).rollDraftChoices();
      expect(choicesA).toEqual(choicesB);
      expect(choicesA).toHaveLength(3);
      const rares = choicesA.filter((c: { rarity: string }) => c.rarity === 'rare');
      expect(rares).toHaveLength(1);
    }
  });

  it('auto-relights Flare Post once per night with a burst and stun', () => {
    const sim = new TrailSim(1, 'squirrel');
    const pos = findValidPos(sim, {
      uid: 'fp1',
      kind: 'lantern',
      specialId: 'flare_post',
      name: 'Flare Post',
      shortDesc: '',
      tileId: 'lantern_post',
    })!;
    expect(pos).toBeTruthy();
    sim.dayQueue = [{
      uid: 'fp1',
      kind: 'lantern',
      specialId: 'flare_post',
      name: 'Flare Post',
      shortDesc: '',
      tileId: 'lantern_post',
    }];
    expect(sim.placeActiveCardAt(pos)).toBe(true);
    expect(sim.ringBell()).toBe(true);
    // Keep night alive so wave doesn't end before relight timer.
    (sim as any).pendingSpawns = [{ time: 99, kind: 'weasel', trailheadIndex: 0 }];
    const e: EnemyState = {
      id: 'st_test',
      kind: 'stoat',
      entryEdge: 'west',
      pos: { x: pos.x + 0.5, y: pos.y },
      hp: 100,
      maxHp: 100,
      damage: 10,
      attackInterval: 1,
      attackCooldown: 0,
      moveSpeed: 0,
      isFlying: false,
      targetTile: null,
      targetSquadId: null,
      path: [{ x: pos.x + 0.5, y: pos.y }, { x: pos.x + 3.5, y: pos.y }],
      pathIndex: 1,
      slowFactor: 1,
      slowTimer: 0,
      hitFlashTimer: 0,
      attackAnimTimer: 0,
      facingAngle: 0,
      knockbackTimer: 0,
      knockbackVel: { x: 0, y: 0 },
      stunTimer: 0,
      isRetreating: false,
    };
    sim.enemies = [e];

    (sim as any).snuffLanternAt(pos);
    expect(sim.grid[pos.y][pos.x].isSnuffed).toBe(true);
    // Advance just past flare relight delay.
    for (let i = 0; i < Math.ceil((TRAIL_FLARE_RELIGHT_DELAY + 0.2) / 0.05); i++) {
      (sim as any).stepCombatFixed(0.05);
    }
    expect(sim.grid[pos.y][pos.x].isSnuffed).toBe(false);
    expect(e.hp).toBe(100 - TRAIL_FLARE_BLAST_DAMAGE);
    expect(e.stunTimer).toBeGreaterThan(0);

    // Second snuff in the same night does NOT auto-relight, and Dawn destroys it.
    (sim as any).snuffLanternAt(pos);
    for (let i = 0; i < Math.ceil((TRAIL_FLARE_RELIGHT_DELAY + 0.2) / 0.05); i++) {
      (sim as any).stepCombatFixed(0.05);
    }
    expect(sim.grid[pos.y][pos.x].isSnuffed).toBe(true);
    (sim as any).resolveDawn();
    expect(sim.grid[pos.y][pos.x].tileId).toBe('empty');
    expect(sim.grid[pos.y][pos.x].trailSpecialId).toBeUndefined();
    expect((sim as any).structureSpecials.has(tileKey(pos.x, pos.y))).toBe(false);
  });

  it('destroys snuffed lanterns at Dawn while preserving Ember Tithe payout', () => {
    const sim = new TrailSim(1, 'squirrel');
    sim.relics.push('ember_tithe');
    const pos = findDryEmptyTile(sim, true);
    sim.dayQueue.unshift({ uid: 'wf_d', kind: 'lantern', specialId: 'watchfire', name: 'Watchfire', shortDesc: '', tileId: 'lantern_post' });
    expect(sim.placeActiveCardAt(pos)).toBe(true);
    expect(sim.grid[pos.y][pos.x].maxHp).toBe(Math.round(TILE_SPECS.lantern_post.maxHp * TRAIL_LANTERN_HP_MULT));
    sim.berries = 0;
    (sim as any).snuffLanternAt(pos);
    expect(sim.grid[pos.y][pos.x].isSnuffed).toBe(true);
    (sim as any).resolveDawn();
    expect(sim.grid[pos.y][pos.x].tileId).toBe('empty');
    expect(sim.grid[pos.y][pos.x].trailSpecialId).toBeUndefined();
    expect((sim as any).structureSpecials.has(tileKey(pos.x, pos.y))).toBe(false);
    expect(sim.dawnReport?.lanternsSnuffed).toBe(1);
    expect(sim.dawnReport?.emberTitheBonus).toBe(TRAIL_EMBER_TITHE_PER_SNUFF);
    expect(sim.phase).toBe('DAWN_PHASE');
    sim.continueFromDawn();
    expect(sim.getTrailSnapshot().snuffedLanternCount).toBe(0);
    expect(sim.canPlaceTrailCard(pos, { uid: 'l2', kind: 'lantern', name: 'Lantern', shortDesc: '', tileId: 'lantern_post' }).valid).toBe(true);
  });

  it('burns raiders on closed Loop wires with Arc Conduit scaling by loop count', () => {
    const sim = new TrailSim(1, 'badger');
    const hp = sim.hearthPos;
    const p1 = { x: hp.x + 1, y: hp.y };
    const p2 = { x: hp.x, y: hp.y + 1 };
    const p3 = { x: hp.x + 1, y: hp.y + 1 };
    for (const p of [p1, p2, p3]) {
      const t = sim.grid[p.y][p.x];
      t.tileId = 'lantern_post';
      t.placed = true;
      t.isSnuffed = false;
      t.baseLightRadius = LANTERN_LIGHT_RADIUS;
      t.hp = 60;
      t.maxHp = 60;
      t.terrain = 'village';
      t.isCliff = false;
    }
    (sim as any).structureSpecials.set(tileKey(p3.x, p3.y), 'arc_conduit');
    (sim as any).applySpecialVisuals(sim.grid[p3.y][p3.y === hp.y + 1 ? p3.x : p3.x], 'arc_conduit');
    (sim as any).recomputeTrailNetwork(false);
    expect(sim.loopCount).toBeGreaterThanOrEqual(1);
    expect(sim.grid[p3.y][p3.x].isInLightLoop).toBe(true);

    const enemy1: EnemyState = {
      id: 'arc_e1',
      kind: 'weasel',
      entryEdge: 'west',
      pos: { x: hp.x + 0.5, y: hp.y + 1 },
      hp: 200,
      maxHp: 200,
      damage: 5,
      attackInterval: 1,
      attackCooldown: 0,
      moveSpeed: 0,
      isFlying: false,
      targetTile: null,
      targetSquadId: null,
      path: [{ x: hp.x + 0.5, y: hp.y + 1 }],
      pathIndex: 0,
      slowFactor: 1,
      slowTimer: 0,
      hitFlashTimer: 0,
      attackAnimTimer: 0,
      facingAngle: 0,
      knockbackTimer: 0,
      knockbackVel: { x: 0, y: 0 },
      stunTimer: 0,
      isRetreating: false,
    };
    sim.loopCount = 1;
    sim.enemies = [enemy1];
    (sim as any).updatePrismWires(0.5);
    const dmgOneLoop = 200 - enemy1.hp;
    expect(dmgOneLoop).toBeCloseTo((18 + 14) * 0.5, 2);

    // Higher loopCount increases Arc Conduit DPS.
    sim.loopCount = 3;
    const enemy2: EnemyState = { ...enemy1, id: 'arc_e2', hp: 200 };
    sim.enemies = [enemy2];
    (sim as any).updatePrismWires(0.5);
    const dmgThreeLoops = 200 - enemy2.hp;
    expect(dmgThreeLoops).toBeCloseTo((18 + 42) * 0.5, 2);
    expect(dmgThreeLoops).toBeGreaterThan(dmgOneLoop);
  });

  it('scales Beehive fire rate with held Berries and awards bee-killed Crow berries under Royal Jelly', () => {
    const sim = new TrailSim(1, 'badger');
    const hivePos = findDryEmptyTile(sim, true);
    const ht = sim.grid[hivePos.y][hivePos.x];
    ht.tileId = 'bee_hive';
    ht.placed = true;
    ht.isConnectedToHearth = true;
    ht.isSnuffed = false;

    const baseRate = (sim as any).getFireRateMultiplier(hivePos);
    sim.relics.push('royal_jelly');
    sim.berries = 20;
    const boostedRate = (sim as any).getFireRateMultiplier(hivePos);
    expect(boostedRate).toBeCloseTo(baseRate + 1.0, 2);

    // Bee-killed Crow yields bonus Berry at Dawn.
    const crow: EnemyState = {
      id: 'rj_crow',
      kind: 'crow',
      entryEdge: 'west',
      pos: { x: hivePos.x, y: hivePos.y },
      hp: 10,
      maxHp: 10,
      damage: 5,
      attackInterval: 1,
      attackCooldown: 0,
      moveSpeed: 0,
      isFlying: true,
      targetTile: null,
      targetSquadId: null,
      path: [{ x: hivePos.x, y: hivePos.y }],
      pathIndex: 0,
      slowFactor: 1,
      slowTimer: 0,
      hitFlashTimer: 0,
      attackAnimTimer: 0,
      facingAngle: 0,
      knockbackTimer: 0,
      knockbackVel: { x: 0, y: 0 },
      stunTimer: 0,
      isRetreating: false,
    };
    sim.day = 1;
    (sim as any).damageEnemy(crow, 20, 'bee');
    (sim as any).resolveDawn();
    expect(sim.dawnReport?.royalJellyBonus).toBe(TRAIL_ROYAL_JELLY_CROW_BERRY);
  });

  it('bounces Acorn shots off slowed raiders only when Ricochet Acorns is owned', () => {
    const sim = new TrailSim(1, 'squirrel');
    sim.relics.push('ricochet_acorns');
    const a: EnemyState = {
      id: 'rc_a',
      kind: 'stoat',
      entryEdge: 'west',
      pos: { x: sim.hearthPos.x + 1, y: sim.hearthPos.y },
      hp: 100,
      maxHp: 100,
      damage: 5,
      attackInterval: 1,
      attackCooldown: 0,
      moveSpeed: 0,
      isFlying: false,
      targetTile: null,
      targetSquadId: null,
      path: [],
      pathIndex: 0,
      slowFactor: 0.65,
      slowTimer: 2,
      hitFlashTimer: 0,
      attackAnimTimer: 0,
      facingAngle: 0,
      knockbackTimer: 0,
      knockbackVel: { x: 0, y: 0 },
      stunTimer: 0,
      isRetreating: false,
    };
    const b: EnemyState = {
      ...a,
      id: 'rc_b',
      pos: { x: sim.hearthPos.x + 1.5, y: sim.hearthPos.y + 0.5 },
      slowFactor: 1,
      slowTimer: 0,
    };
    sim.enemies = [a, b];
    (sim as any).fireAcorn(sim.hearthPos, a, 20, false);
    sim.projectiles[0].progress = 1;
    (sim as any).updateProjectiles(0.05);
    expect(a.hp).toBe(80);
    expect(sim.projectiles).toHaveLength(1);
    expect(sim.projectiles[0].bounced).toBe(true);
    expect(sim.projectiles[0].damage).toBeCloseTo(20 * TRAIL_RICOCHET_DAMAGE_MULT, 2);

    // Unslowed hit does NOT spawn another bounce.
    sim.projectiles[0].progress = 1;
    (sim as any).updateProjectiles(0.05);
    expect(sim.projectiles).toHaveLength(0);
    expect(b.hp).toBeCloseTo(100 - 20 * TRAIL_RICOCHET_DAMAGE_MULT, 2);
  });

  it('earns Ember Tithe berries per snuffed Lantern at Dawn', () => {
    const sim = new TrailSim(1, 'badger');
    sim.relics.push('ember_tithe');
    sim.day = 1;
    (sim as any).lanternsSnuffedTonight = 2;
    (sim as any).resolveDawn();
    expect(sim.dawnReport?.emberTitheBonus).toBe(2 * TRAIL_EMBER_TITHE_PER_SNUFF);
  });

  it('fires extra shots from towers inside a Loop with Loop Resonance', () => {
    const sim = new TrailSim(1, 'squirrel');
    const tPos = findDryEmptyTile(sim, true);
    const tile = sim.grid[tPos.y][tPos.x];
    tile.tileId = 'squirrel_belfry';
    tile.placed = true;
    tile.isConnectedToHearth = true;
    tile.isSnuffed = false;
    tile.isInLightLoop = true;
    tile.fireCooldown = 0;

    const e: EnemyState = {
      id: 'lr_e',
      kind: 'stoat',
      entryEdge: 'west',
      pos: { x: tPos.x + 1, y: tPos.y },
      hp: 200,
      maxHp: 200,
      damage: 5,
      attackInterval: 1,
      attackCooldown: 0,
      moveSpeed: 0,
      isFlying: false,
      targetTile: null,
      targetSquadId: null,
      path: [],
      pathIndex: 0,
      slowFactor: 1,
      slowTimer: 0,
      hitFlashTimer: 0,
      attackAnimTimer: 0,
      facingAngle: 0,
      knockbackTimer: 0,
      knockbackVel: { x: 0, y: 0 },
      stunTimer: 0,
    };
    sim.enemies = [e];
    sim.relics.push('loop_resonance');
    sim.loopCount = 4;
    (sim as any).updateDefenses(0.05);
    expect(sim.projectiles).toHaveLength(3);
  });

  it('skips base yield and fires scaling thorns from Thorn Orchard', () => {
    const sim = new TrailSim(1, 'badger');
    const pPos = findDryEmptyTile(sim, true);
    const pt = sim.grid[pPos.y][pPos.x];
    pt.tileId = 'berry_patch';
    pt.placed = true;
    pt.isConnectedToHearth = true;
    pt.wasDamagedThisNight = false;
    pt.fireCooldown = 0;
    (sim as any).structureSpecials.set(tileKey(pPos.x, pPos.y), 'thorn_orchard');
    const baseIncomeBefore = sim.computeIncomeBreakdown().patchYield;
    // Compare against a normal patch placed in the same slot.
    (sim as any).structureSpecials.delete(tileKey(pPos.x, pPos.y));
    const normalIncome = sim.computeIncomeBreakdown().patchYield;
    expect(normalIncome - baseIncomeBefore).toBe(1);

    (sim as any).structureSpecials.set(tileKey(pPos.x, pPos.y), 'thorn_orchard');
    const safeCount = (sim as any).countSafeLitPatches();
    const e: EnemyState = {
      id: 'to_e',
      kind: 'stoat',
      entryEdge: 'west',
      pos: { x: pPos.x + 1, y: pPos.y },
      hp: 100,
      maxHp: 100,
      damage: 5,
      attackInterval: 1,
      attackCooldown: 0,
      moveSpeed: 0,
      isFlying: false,
      targetTile: null,
      targetSquadId: null,
      path: [],
      pathIndex: 0,
      slowFactor: 1,
      slowTimer: 0,
      hitFlashTimer: 0,
      attackAnimTimer: 0,
      facingAngle: 0,
      knockbackTimer: 0,
      knockbackVel: { x: 0, y: 0 },
      stunTimer: 0,
    };
    sim.enemies = [e];
    (sim as any).updateDefenses(0.05);
    expect(e.hp).toBe(100 - (TRAIL_THORN_ORCHARD_BASE_DAMAGE + Math.min(safeCount, 5) * TRAIL_THORN_ORCHARD_PER_PATCH_DAMAGE));
  });

  it('snaps and stuns raiders on Switchback Post scaling by trail corners', () => {
    const sim = new TrailSim(1, 'badger');
    const th = sim.trailheads[0];
    th.corners = 3;
    const p = th.tiles[0];
    sim.grid[p.y][p.x].tileId = 'cobble_path';
    (sim as any).trailSpecials.set(tileKey(p.x, p.y), 'switchback_post');
    const e: EnemyState = {
      id: 'sb_e',
      kind: 'stoat',
      entryEdge: 'west',
      pos: { x: p.x, y: p.y },
      hp: 100,
      maxHp: 100,
      damage: 5,
      attackInterval: 1,
      attackCooldown: 0,
      moveSpeed: 0,
      isFlying: false,
      targetTile: null,
      targetSquadId: null,
      path: [{ x: p.x, y: p.y }, { x: p.x + 1, y: p.y }],
      pathIndex: 1,
      slowFactor: 1,
      slowTimer: 0,
      hitFlashTimer: 0,
      attackAnimTimer: 0,
      facingAngle: 0,
      knockbackTimer: 0,
      knockbackVel: { x: 0, y: 0 },
      stunTimer: 0,
    };
    sim.enemies = [e];
    (sim as any).enemyTrailheadMap.set(e.id, th.id);
    (sim as any).updateEnemies(0.05);
    expect(e.hp).toBe(100 - (TRAIL_SWITCHBACK_BASE_DAMAGE + 3 * TRAIL_SWITCHBACK_PER_CORNER_DAMAGE));
    expect(e.stunTimer).toBeCloseTo(TRAIL_SWITCHBACK_STUN, 2);
    // Does not re-trigger on the same tile.
    (sim as any).updateEnemies(0.05);
    expect(e.hp).toBe(100 - (TRAIL_SWITCHBACK_BASE_DAMAGE + 3 * TRAIL_SWITCHBACK_PER_CORNER_DAMAGE));
  });

  it('splashes raiders on other Bridges under Tidebreaker', () => {
    const sim = new TrailSim(1, 'badger');
    sim.relics.push('tidebreaker');
    const b1 = { x: 2, y: 2 };
    const b2 = { x: 6, y: 6 };
    sim.grid[b1.y][b1.x].tileId = 'bridge';
    sim.grid[b2.y][b2.x].tileId = 'bridge';
    const e1: EnemyState = {
      id: 'tb_1',
      kind: 'stoat',
      entryEdge: 'west',
      pos: { x: b1.x, y: b1.y },
      hp: 100,
      maxHp: 100,
      damage: 5,
      attackInterval: 1,
      attackCooldown: 0,
      moveSpeed: 0,
      isFlying: false,
      targetTile: null,
      targetSquadId: null,
      path: [{ x: b1.x, y: b1.y }, { x: b1.x + 1, y: b1.y }],
      pathIndex: 1,
      slowFactor: 1,
      slowTimer: 0,
      hitFlashTimer: 0,
      attackAnimTimer: 0,
      facingAngle: 0,
      knockbackTimer: 0,
      knockbackVel: { x: 0, y: 0 },
      stunTimer: 0,
    };
    const e2: EnemyState = { ...e1, id: 'tb_2', pos: { x: b2.x, y: b2.y }, path: [{ x: b2.x, y: b2.y }, { x: b2.x + 1, y: b2.y }] };
    sim.enemies = [e1, e2];
    (sim as any).updateEnemies(0.05);
    expect(e1.hp).toBe(100 - TRAIL_TIDEBREAKER_DAMAGE);
    expect(e2.hp).toBe(100 - TRAIL_TIDEBREAKER_DAMAGE);
  });
});
