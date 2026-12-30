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
  RUN_DEFAULT_SEEDS,
  RUN_DRAFT_DAYS,
  RUN_DRAFT_SKIP_BONUS,
  RUN_EMBER_BERRIES_PER_PUT_OUT,
  RUN_FLARE_BLAST_DAMAGE,
  RUN_FLARE_RELIGHT_DELAY,
  RUN_GOLDEN_LINK_LOOP_BONUS,
  RUN_GOLDEN_LINK_MAX_LOOPS,
  RUN_HARE_LINK_RANGE,
  RUN_LOOKOUT_SHOT_MULT,
  RUN_MAX_DAYS,
  RUN_POCKET_COST,
  RUN_BADGER_LANTERN_HP_MULT,
  RUN_LANTERN_HP_MULT,
  RUN_RICOCHET_DAMAGE_MULT,
  RUN_ROYAL_JELLY_CROW_BERRY,
  RUN_SKIP_BASE_COST,
  RUN_STARTING_BERRIES,
  RUN_STARTING_FIRE_HP,
  RUN_SWITCHBACK_BASE_DAMAGE,
  RUN_SWITCHBACK_PER_CORNER_DAMAGE,
  RUN_SWITCHBACK_STUN,
  RUN_LINK_RANGE,
  RUN_THORN_ORCHARD_BASE_DAMAGE,
  RUN_THORN_ORCHARD_PER_PATCH_DAMAGE,
  RUN_TIDEBREAKER_DAMAGE,
  getBuyCardCost,
  getQueueSize,
  getSkipCost,
} from './rules';
import { Sim } from './sim';
import type { EnemyState, GridPos } from './types';
import type { Card, KeeperId } from './runTypes';
function readySim(seed = 1, keeper: KeeperId = 'badger') { const sim = new Sim(seed, keeper); sim.pickRunRule('empty_path'); return sim; }
function pushCard(sim: Sim, card: Card) { if (card.kind === 'path') { sim.pathCard = card; } else { sim.handCards.unshift(card); if (sim.playsLeft <= 0) sim.playsLeft = 1; } sim.selectCard(card.uid); }


function findValidPos(sim: Sim, card: Card): GridPos | null {
  for (let y = 0; y < GRID_SIZE; y++) {
    for (let x = 0; x < GRID_SIZE; x++) {
      if (sim.canPlaceCard({ x, y }, card).valid) {
        return { x, y };
      }
    }
  }
  return null;
}

function playDayGreedily(sim: Sim): void {
  if (sim.runRuleChoices.length > 0) sim.pickRunRule('empty_path');
  if (sim.pathCard) {
    sim.selectCard(sim.pathCard.uid);
    const active = sim.activeCard!;
    let pos: GridPos | null = null;
    const sorted = [...sim.pathheads].sort((a, b) => a.tiles.length - b.tiles.length);
    for (const th of sorted) {
      const head = th.tiles[0];
      for (const d of CARDINAL_DIRS) {
        const cand = { x: head.x + d.x, y: head.y + d.y };
        if (sim.canPlaceCard(cand, active).valid) { pos = cand; break; }
      }
      if (pos) break;
    }
    if (!pos) pos = findValidPos(sim, active);
    if (pos) sim.placeActiveCardAt(pos);
  }
  let guard = 6;
  while (sim.phase === 'DAY_PHASE' && sim.playsLeft > 0 && sim.handCards.length > 0 && guard-- > 0) {
    sim.selectCard(sim.handCards[0].uid);
    const pos = findValidPos(sim, sim.activeCard!);
    if (pos) sim.placeActiveCardAt(pos);
    else if (!sim.skipActiveCard()) break;
  }
}

function runNightToEnd(sim: Sim, maxSteps = 2000): void {
  let steps = 0;
  while (sim.phase === 'NIGHT_PHASE' && steps++ < maxSteps) {
    sim.step(0.05);
  }
}

function findDryEmptyTile(sim: Sim, requireLit: boolean): GridPos {
  for (let y = 0; y < GRID_SIZE; y++) {
    for (let x = 0; x < GRID_SIZE; x++) {
      const t = sim.grid[y][x];
      if (
        t.terrain !== 'creek' &&
        !t.isCliff &&
        !t.landmarkId &&
        t.tileId === 'meadow' &&
        t.isConnectedToFire === requireLit
      ) {
        return { x, y };
      }
    }
  }
  throw new Error(`No dry empty tile found with requireLit=${requireLit}`);
}

describe('Sim rules & initialization', () => {
  it('initializes deterministically with 2 contiguous pathheads and ink/lit separation', () => {
    const a = readySim(1, 'badger');
    const b = readySim(1, 'badger');
    expect(a.getRunSnapshot().pathheads).toEqual(b.getRunSnapshot().pathheads);
    expect(a.day).toBe(1);
    expect(a.fireHp).toBe(RUN_STARTING_FIRE_HP);
    expect(a.berries).toBe(RUN_STARTING_BERRIES);
    expect(a.squads).toEqual([]);
    expect(a.isFrontierMode()).toBe(false);

    // 2 pathheads: #1 active Day 1, #2 wakes Day 4
    expect(a.pathheads).toHaveLength(2);
    expect(a.pathheads[0].active).toBe(true);
    expect(a.pathheads[0].activatesOnDay).toBe(1);
    expect(a.pathheads[1].active).toBe(false);
    expect(a.pathheads[1].activatesOnDay).toBe(4);

    // Each pathhead is contiguous (length 2-4) and connects to Fire
    for (const th of a.pathheads) {
      expect(th.tiles.length).toBeGreaterThanOrEqual(2);
      expect(th.tiles.length).toBeLessThanOrEqual(4);
      const last = th.tiles[th.tiles.length - 1];
      expect(Math.abs(last.x - a.firePos.x) + Math.abs(last.y - a.firePos.y)).toBe(1);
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
        if (t.tileId === 'berry_patch' && t.isConnectedToFire) litPatches++;
        if (!t.isConnectedToFire) unlitTiles++;
      }
    }
    expect(litPatches).toBe(1);
    expect(unlitTiles).toBeGreaterThan(20);
  });

  it('supports all RUN_DEFAULT_SEEDS cleanly', () => {
    for (const entry of RUN_DEFAULT_SEEDS) {
      const sim = readySim(entry.seed, 'badger');
      if (entry.seed === 705) {
        expect(sim.pathheads).toHaveLength(3);
        expect(sim.pathheads.map((th) => th.activatesOnDay)).toEqual([1, 4, 7]);
        expect(sim.pathheads[2].id).toBe('th_3');
        expect(sim.pathheads[2].active).toBe(false);
      } else {
        expect(sim.pathheads).toHaveLength(2);
      }
      expect(sim.handCards).toHaveLength(4);
      expect(sim.pathCard?.kind).toBe('path');
      expect(sim.activeCard?.kind).toBe('path');
      expect(sim.isActiveCardUnplaceable()).toBe(false);
      expect(sim.getRunSnapshot().day).toBe(1);
    }
  });

  it('enforces Light = Buildable for towers/patches and link range for lanterns', () => {
    const sim = readySim(9003, 'badger');
    const unlit = findDryEmptyTile(sim, false);
    const lit = findDryEmptyTile(sim, true);

    const acornCard = { uid: 't_acorn', kind: 'acorn' as const, name: 'Acorn Tower', shortDesc: '', tileId: 'acorn_tower' as const };
    const patchCard = { uid: 't_patch', kind: 'patch' as const, name: 'Berry Patch', shortDesc: '', tileId: 'berry_patch' as const };
    const lanternCard = { uid: 't_lantern', kind: 'lantern' as const, name: 'Lantern', shortDesc: '', tileId: 'lantern' as const };

    expect(sim.canPlaceCard(unlit, acornCard).valid).toBe(false);
    expect(sim.canPlaceCard(unlit, acornCard).reason).toBe('Needs light');
    expect(sim.canPlaceCard(unlit, patchCard).valid).toBe(false);
    expect(sim.canPlaceCard(lit, acornCard).valid).toBe(true);
    expect(sim.canPlaceCard(lit, patchCard).valid).toBe(true);

    // Far corner is outside link range
    const farTile = { x: 0, y: 0 };
    expect(sim.canPlaceCard(farTile, lanternCard).valid).toBe(false);
    expect(sim.canPlaceCard(farTile, lanternCard).reason).toBe('Place within reach of your light links');
  });

  it('extends pathhead, auto-bridges creeks, counts corners, and provides wave plan preview', () => {
    const sim = readySim(1, 'badger');
    const head = sim.pathheads[0].tiles[0];
    const active = sim.activeCard!;
    expect(active.kind).toBe('path');

    const validExt = findValidPos(sim, active)!;
    expect(Math.abs(validExt.x - head.x) + Math.abs(validExt.y - head.y)).toBeLessThanOrEqual(
      Math.max(...sim.pathheads.map((th) => Math.abs(th.tiles[0].x - validExt.x) + Math.abs(th.tiles[0].y - validExt.y))),
    );

    // Wave plan preview returns extended path
    const preview = sim.getWavePlanPreview(validExt, sim.hand[0]);
    expect(preview).not.toBeNull();

    sim.placeActiveCardAt(validExt);
    expect(sim.pathheads.some((th) => sameTile(th.tiles[0], validExt))).toBe(true);

    // Auto-bridge check on a creek tile adjacent to a pathhead head
    const hp = sim.firePos;
    const creekTile = { x: hp.x - 1, y: hp.y + 2 };
    sim.grid[creekTile.y][creekTile.x].terrain = 'creek';
    sim.grid[creekTile.y][creekTile.x].tileId = 'meadow';
    // Force head next to creekTile
    sim.pathheads[0].tiles = [{ x: hp.x - 1, y: hp.y + 1 }, { x: hp.x, y: hp.y + 1 }];
    sim.grid[hp.y + 1][hp.x - 1].tileId = 'path';
    sim.grid[hp.y + 1][hp.x].tileId = 'path';
    const bridgeCard: Card = { uid: 'b1', kind: 'path', name: 'Path', shortDesc: '', tileId: 'path' };
    pushCard(sim, bridgeCard);
    const check = sim.canPlaceCard(creekTile, bridgeCard);
    expect(check.valid).toBe(true);
    expect(check.willAutoBridge).toBe(true);
    sim.placeActiveCardAt(creekTile);
    expect(sim.grid[creekTile.y][creekTile.x].tileId).toBe('bridge');
    expect(sim.stats.bridgesBuilt).toBeGreaterThanOrEqual(1);

    // Adjacent creek tiles cannot become a second bridge beside the first.
    const adjCreekPos = { x: hp.x, y: hp.y + 2 };
    sim.grid[adjCreekPos.y][adjCreekPos.x].terrain = 'creek';
    expect(sim.grid[adjCreekPos.y][adjCreekPos.x].terrain).toBe('creek');
    const adjBridgeCard: Card = { uid: 'b2', kind: 'path', name: 'Path', shortDesc: '', tileId: 'path' };
    pushCard(sim, adjBridgeCard);
    expect(sim.canPlaceCard(adjCreekPos, adjBridgeCard)).toEqual({
      valid: false,
      reason: 'Can’t build next to another Bridge',
    });
    expect(sim.placeActiveCardAt(adjCreekPos)).toBe(false);
    sim.pathCard = null;

    // Diagonal creek tiles touching a bridge corner are also blocked.
    const diagCreekPos = { x: hp.x - 2, y: hp.y + 3 };
    const diagOrigTerrain = sim.grid[diagCreekPos.y][diagCreekPos.x].terrain;
    const diagOrigLandmark = sim.grid[diagCreekPos.y][diagCreekPos.x].landmarkId;
    sim.grid[diagCreekPos.y][diagCreekPos.x].terrain = 'creek';
    sim.grid[diagCreekPos.y][diagCreekPos.x].tileId = 'meadow';
    sim.grid[diagCreekPos.y][diagCreekPos.x].landmarkId = undefined;
    expect(sim.canPlaceCard(diagCreekPos, adjBridgeCard)).toEqual({
      valid: false,
      reason: 'Can’t build next to another Bridge',
    });
    sim.grid[diagCreekPos.y][diagCreekPos.x].terrain = diagOrigTerrain;
    sim.grid[diagCreekPos.y][diagCreekPos.x].landmarkId = diagOrigLandmark;

    // Corner counting: add a 90° turn onto dry ground.
    const turnPos = { x: 5, y: 7 };
    sim.grid[turnPos.y][turnPos.x].terrain = 'wilderness';
    sim.grid[turnPos.y][turnPos.x].tileId = 'meadow';
    pushCard(sim, { uid: 't_turn', kind: 'path', name: 'Path', shortDesc: '', tileId: 'path' });
    sim.placeActiveCardAt(turnPos);
    expect(sim.pathheads[0].corners).toBeGreaterThanOrEqual(1);
  });

  it('starts pathheads on dry land and rejects bridges on creek bends', () => {
    for (const seed of [1, 2, 6, 14, 20, 44, 9003, 9021]) {
      const sim = readySim(seed, 'badger');
      for (const th of sim.pathheads) {
        for (const p of th.tiles) {
          expect(sim.grid[p.y][p.x].terrain, `seed ${seed} pathhead tile (${p.x},${p.y})`).not.toBe('creek');
          expect(sim.grid[p.y][p.x].tileId, `seed ${seed} pathhead tile (${p.x},${p.y})`).not.toBe('bridge');
        }
      }
    }

    // Seed 1's creek bends at (fire+2, fire) with creek to the east and south.
    const sim = readySim(1, 'badger');
    const hp = sim.firePos;
    sim.pathheads[0].tiles = [{ x: hp.x + 1, y: hp.y }, { x: hp.x, y: hp.y }];
    sim.grid[hp.y][hp.x + 1].tileId = 'path';
    const card: Card = { uid: 'bend_test', kind: 'path', name: 'Path', shortDesc: '', tileId: 'path' };
    expect(sim.canPlaceCard({ x: hp.x + 2, y: hp.y }, card)).toEqual({
      valid: false,
      reason: 'Bridges only fit across a straight creek',
    });
  });

  it('supports anti-softlock branching when all pathheads are sealed', () => {
    const sim = readySim(9003, 'badger');
    // Seal every orthogonal neighbor of every pathhead head by placing cliffs.
    for (const th of sim.pathheads) {
      const head = th.tiles[0];
      for (const d of CARDINAL_DIRS) {
        const nx = head.x + d.x;
        const ny = head.y + d.y;
        if (!isInBounds(nx, ny)) continue;
        if (sameTile({ x: nx, y: ny }, th.tiles[1]) || sameTile({ x: nx, y: ny }, sim.firePos)) continue;
        sim.grid[ny][nx].isCliff = true;
      }
    }
    (sim as any).recomputePathheadStats();
    expect(sim.pathheads.every((th) => th.sealed)).toBe(true);

    // Anti-softlock: player can still branch off an interior path tile!
    const pathCard = sim.activeCard!;
    const branchPos = findValidPos(sim, pathCard);
    expect(branchPos).not.toBeNull();
    const prevCount = sim.pathheads.length;
    expect(sim.placeActiveCardAt(branchPos!)).toBe(true);
    expect(sim.pathheads.length).toBe(prevCount + 1);
  });

  it('preserves dormant schedule on anti-softlock branches and reports dormant pathheads', () => {
    const sim = readySim(9003, 'badger');
    const dormant = sim.pathheads.find((th) => !th.active)!;
    expect(dormant).toBeDefined();
    expect(sim.getDormantPathheads()).toEqual([
      { pos: dormant.tiles[0], activatesOnDay: dormant.activatesOnDay },
    ]);

    // Seal all pathheads so only anti-softlock branching is legal.
    for (const th of sim.pathheads) {
      const head = th.tiles[0];
      for (const d of CARDINAL_DIRS) {
        const nx = head.x + d.x;
        const ny = head.y + d.y;
        if (!isInBounds(nx, ny)) continue;
        if (sameTile({ x: nx, y: ny }, th.tiles[1]) || sameTile({ x: nx, y: ny }, sim.firePos)) continue;
        sim.grid[ny][nx].isCliff = true;
      }
    }
    (sim as any).recomputePathheadStats();

    // Find a branch tile adjacent ONLY to the dormant pathhead's interior tile.
    const activeSet = new Set(
      sim.pathheads.filter((th) => th.active).flatMap((th) => th.tiles.map((p) => `${p.x},${p.y}`)),
    );
    let dormantBranchPos: GridPos | null = null;
    for (const t of dormant.tiles) {
      for (const d of CARDINAL_DIRS) {
        const p = { x: t.x + d.x, y: t.y + d.y };
        if (!sim.canPlaceCard(p, sim.activeCard!).valid) continue;
        const adjActive = CARDINAL_DIRS.some((nd) => activeSet.has(`${p.x + nd.x},${p.y + nd.y}`));
        if (!adjActive) {
          dormantBranchPos = p;
          break;
        }
      }
      if (dormantBranchPos) break;
    }
    if (dormantBranchPos) {
      const prevCount = sim.pathheads.length;
      expect(sim.placeActiveCardAt(dormantBranchPos)).toBe(true);
      expect(sim.pathheads.length).toBe(prevCount + 1);
      const spawned = sim.pathheads[sim.pathheads.length - 1];
      expect(spawned.active).toBe(false);
      expect(spawned.activatesOnDay).toBe(dormant.activatesOnDay);
    }
  });

  it('sets special visual metadata on placement and carries it on Hare lantern move', () => {
    const sim = readySim(1, 'hare');
    const prismCard: Card = {
      uid: 'sp_prism',
      kind: 'lantern',
      specialId: 'prism_post',
      name: 'Prism Post',
      shortDesc: '',
      tileId: 'lantern',
    };
    pushCard(sim, prismCard);
    const pos = findValidPos(sim, prismCard)!;
    expect(sim.placeActiveCardAt(pos)).toBe(true);
    expect(sim.grid[pos.y][pos.x].specialCardId).toBe('prism_post');
    expect(sim.grid[pos.y][pos.x].pathSpecialId).toBe('prism_post');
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
    expect(sim.grid[pos.y][pos.x].pathSpecialId).toBeUndefined();
    expect(sim.grid[target!.y][target!.x].specialCardId).toBe('prism_post');
    expect(sim.grid[target!.y][target!.x].pathSpecialId).toBe('prism_post');
    expect(sim.grid[target!.y][target!.x].specialLabel).toBe('Prism Post');
  });

  it('gives Hare a starter Watchfire and Badger an Iron Wick burst on put out', () => {
    const hare = readySim(1, 'hare');
    const allHareCards = [...hare.dayQueue, ...hare.deck];
    expect(allHareCards.some((c) => c.specialId === 'watchfire')).toBe(true);

    const badger = readySim(1, 'badger');
    const lanternCard: Card = {
      uid: 'b_l',
      kind: 'lantern',
      name: 'Lantern',
      shortDesc: '',
      tileId: 'lantern',
    };
    pushCard(badger, lanternCard);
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
    (badger as any).putOutLanternAt(lPos);
    expect(badger.grid[lPos.y][lPos.x].isPutOut).toBe(true);
    expect(enemy.hp).toBeLessThan(60);
    expect(enemy.stunTimer).toBeGreaterThan(0);
  });

  it('fires two scaled acorns from Lookout Tower beside a path corner', () => {
    const sim = readySim(1, 'squirrel');
    const lookoutCard: Card = {
      uid: 'lk_test',
      kind: 'acorn',
      specialId: 'lookout',
      name: 'Lookout Tower',
      shortDesc: '',
      tileId: 'acorn_tower',
    };
    pushCard(sim, lookoutCard);
    // Find a valid lit tile adjacent to a path corner or on high ground.
    let pos: GridPos | null = null;
    for (let y = 0; y < GRID_SIZE && !pos; y++) {
      for (let x = 0; x < GRID_SIZE && !pos; x++) {
        if (!sim.canPlaceCard({ x, y }, lookoutCard).valid) continue;
        if (
          sim.grid[y][x].elevation >= HIGH_GROUND_ELEVATION ||
          (sim as any).isAdjacentToPathCorner8({ x, y })
        ) {
          pos = { x, y };
        }
      }
    }
    if (!pos) {
      // Extend path once with a 90° bend so a corner exists inside Fire light.
      const th = sim.pathheads[0];
      const [tip, prev] = th.tiles;
      const dx = tip.x - prev.x;
      const dy = tip.y - prev.y;
      const turns = [
        { x: tip.x - dy, y: tip.y + dx },
        { x: tip.x + dy, y: tip.y - dx },
      ];
      const pathCard: Card = { uid: 'tr_c', kind: 'path', name: 'Path', shortDesc: '', tileId: 'path' };
      const legalTurn = turns.find((t) => isInBounds(t.x, t.y) && sim.canPlaceCard(t, pathCard).valid);
      if (legalTurn) {
        pushCard(sim, pathCard);
        sim.placeActiveCardAt(legalTurn);
      }
      // On 12x12 maps the extended starter tip can sit beyond Fire light, so chain a Lantern toward the bend.
      const lanternCard: Card = { uid: 'ln_c', kind: 'lantern', name: 'Lantern', shortDesc: '', tileId: 'lantern' };
      const bestLantern = Array.from({ length: GRID_SIZE * GRID_SIZE }, (_, idx) => ({
        x: idx % GRID_SIZE,
        y: Math.floor(idx / GRID_SIZE),
      }))
        .filter((c) => sim.canPlaceCard(c, lanternCard).valid)
        .sort((a, b) =>
          Math.hypot(a.x - tip.x, a.y - tip.y) - Math.hypot(b.x - tip.x, b.y - tip.y),
        )[0];
      if (bestLantern) {
        pushCard(sim, lanternCard);
        sim.placeActiveCardAt(bestLantern);
      }
      for (let y = 0; y < GRID_SIZE && !pos; y++) {
        for (let x = 0; x < GRID_SIZE && !pos; x++) {
          if (sim.canPlaceCard({ x, y }, lookoutCard).valid && (sim as any).isAdjacentToPathCorner8({ x, y })) {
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
    expect(sim.projectiles[0].damage).toBeCloseTo(expectedBase * RUN_LOOKOUT_SHOT_MULT, 2);
  });

  it('handles pocket/swap, escalating skip costs, and free skip when unplaceable', () => {
    const sim = readySim(1, 'badger');
    const startBerries = sim.berries;
    const first = sim.handCards[0];
    const second = sim.handCards[1];
    sim.selectCard(first.uid);

    // Pocket costs RUN_POCKET_COST
    expect(sim.pocketOrSwapActiveCard()).toBe(true);
    expect(sim.berries).toBe(startBerries - RUN_POCKET_COST);
    expect(sim.pocketCard?.uid).toBe(first.uid);
    expect(sim.activeCard?.uid).toBe(second.uid);

    // Swap is free
    const beforeSwap = sim.berries;
    expect(sim.pocketOrSwapActiveCard()).toBe(true);
    expect(sim.berries).toBe(beforeSwap);
    expect(sim.activeCard?.uid).toBe(first.uid);
    expect(sim.pocketCard?.uid).toBe(second.uid);

    // Skip escalates cost
    expect(getSkipCost(0)).toBe(RUN_SKIP_BASE_COST);
    expect(getSkipCost(1)).toBe(RUN_SKIP_BASE_COST + 1);
    const beforeSkip = sim.berries;
    expect(sim.skipActiveCard()).toBe(true);
    expect(sim.berries).toBe(beforeSkip - RUN_SKIP_BASE_COST);

    // Free skip when unplaceable
    sim.berries = 0;
    const blocker: Card = { uid: 'u1', kind: 'acorn', name: 'Acorn', shortDesc: '', tileId: 'acorn_tower' };
    // Occupy all lit tiles
    for (let y = 0; y < GRID_SIZE; y++) {
      for (let x = 0; x < GRID_SIZE; x++) {
        if (sim.grid[y][x].isConnectedToFire && sim.grid[y][x].tileId === 'meadow') {
          sim.grid[y][x].tileId = 'cottage';
        }
      }
    }
    pushCard(sim, blocker);
    expect(sim.isActiveCardUnplaceable()).toBe(true);
    expect(sim.skipActiveCard()).toBe(true);
    expect(sim.berries).toBe(0);
  });
});

describe('Sim keepers, synergies, and combat', () => {
  it('applies Keeper perks (Badger, Hare, Otter, Squirrel)', () => {
    // Badger: tougher lanterns (1.5x base * 1.4x Badger), +1 barricade in deck
    const badger = readySim(9003, 'badger');
    const bPos = findDryEmptyTile(badger, true);
    pushCard(badger, { uid: 'bl', kind: 'lantern', name: 'Lantern', shortDesc: '', tileId: 'lantern' });
    expect(badger.placeActiveCardAt(bPos)).toBe(true);
    expect(badger.grid[bPos.y][bPos.x].maxHp).toBe(
      Math.round(Math.round(TILE_SPECS.lantern.maxHp * RUN_LANTERN_HP_MULT) * RUN_BADGER_LANTERN_HP_MULT),
    );
    expect(badger.getLinkRange()).toBe(RUN_LINK_RANGE);
    const badgerHasBarricade = [...badger.deck, ...badger.dayQueue].some((c) => c.specialId === 'barricade');
    expect(badgerHasBarricade).toBe(true);

    // Hare: link range 3.1, 1 free lantern move per Day
    const hare = readySim(9003, 'hare');
    expect(hare.getLinkRange()).toBe(RUN_HARE_LINK_RANGE);
    expect(hare.freeLanternMovesLeft).toBe(1);
    const lPos = findDryEmptyTile(hare, true);
    pushCard(hare, { uid: 'hl', kind: 'lantern', name: 'Lantern', shortDesc: '', tileId: 'lantern' });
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
    expect(hare.grid[moveTarget.y][moveTarget.x].tileId).toBe('lantern');
    expect(hare.grid[lPos.y][lPos.x].tileId).toBe('meadow');
    expect(hare.freeLanternMovesLeft).toBe(0);

    // Otter: extra creek patch berry & lantern_bridge in deck
    const otter = readySim(9003, 'otter');
    expect([...otter.deck, ...otter.dayQueue].some((c) => c.specialId === 'lantern_bridge')).toBe(true);
    const patchPos = findDryEmptyTile(otter, true);
    otter.grid[patchPos.y][patchPos.x].tileId = 'berry_patch';
    otter.grid[patchPos.y][patchPos.x].isConnectedToFire = true;
    const adjX = Math.min(GRID_SIZE - 1, patchPos.x + 1);
    otter.grid[patchPos.y][adjX].terrain = 'creek';
    const otterInc = otter.computeIncomeBreakdown();
    expect(otterInc.creekBonus).toBeGreaterThanOrEqual(2);

    // Squirrel: lookout in deck
    const squirrel = readySim(9003, 'squirrel');
    expect([...squirrel.deck, ...squirrel.dayQueue].some((c) => c.specialId === 'lookout')).toBe(true);
  });

  it('activates Closed Light Loops and Golden Link bonus', () => {
    const sim = readySim(9003, 'hare');
    // Build a triangle loop around Fire: (hx, hy-2) <-> (hx+2, hy) <-> (hx, hy)
    const hp = sim.firePos;
    const p1 = { x: hp.x, y: hp.y - 2 };
    const p2 = { x: hp.x + 2, y: hp.y };
    for (const p of [p1, p2]) {
      const t = sim.grid[p.y][p.x];
      t.tileId = 'lantern';
      t.placed = true;
      t.hp = TILE_SPECS.lantern.maxHp;
      t.maxHp = TILE_SPECS.lantern.maxHp;
      t.baseLightRadius = LANTERN_LIGHT_RADIUS;
      t.isPutOut = false;
    }
    (sim as any).recomputePathNetwork(true);
    expect(sim.loopCount).toBeGreaterThanOrEqual(1);

    const beforeRelic = sim.computeIncomeBreakdown().loopBonus;
    sim.relics.push('golden_link');
    const afterRelic = sim.computeIncomeBreakdown().loopBonus;
    expect(afterRelic).toBe(
      beforeRelic + Math.min(sim.loopCount, RUN_GOLDEN_LINK_MAX_LOOPS) * RUN_GOLDEN_LINK_LOOP_BONUS,
    );
  });

  it('supports buyExtraCard Berry sink with escalating cost, upcomingCards peek, and Beehive ground-chip fallback', () => {
    const sim = readySim(9003, 'badger');
    sim.berries = 20;
    const beforeTotal = sim.getRunSnapshot().queueTotal;
    const beforeHand = sim.handCards.length;
    const cost0 = getBuyCardCost(0);
    const cost1 = getBuyCardCost(1);
    expect(sim.getRunSnapshot().buyTileCost).toBe(cost0);
    expect(sim.buyExtraCard()).toBe(true);
    expect(sim.berries).toBe(20 - cost0);
    expect(sim.getRunSnapshot().queueTotal).toBe(beforeTotal + 1);
    expect(sim.handCards.length).toBe(beforeHand + 1);
    expect(sim.getRunSnapshot().buyTileCost).toBe(cost1);
    expect(sim.buyExtraCard()).toBe(true);
    expect(sim.berries).toBe(20 - cost0 - cost1);

    // Regular Beehive should sting a lit ground Weasel when no flying Crow is in range
    const hivePos = findDryEmptyTile(sim, true);
    const hiveTile = sim.grid[hivePos.y][hivePos.x];
    hiveTile.tileId = 'beehive';
    hiveTile.placed = true;
    hiveTile.isConnectedToFire = true;
    hiveTile.fireCooldown = 0;
    sim.phase = 'NIGHT_PHASE';
    sim.enemies = [{
      id: 'weasel_chip',
      kind: 'weasel',
      pos: { x: hivePos.x, y: hivePos.y },
      path: [{ x: hivePos.x, y: hivePos.y }, { ...sim.firePos }],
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
    const sim = readySim(9003, 'hare');

    // Millwheel patch income scales with bridges
    const mp = findDryEmptyTile(sim, true);
    sim.grid[mp.y][mp.x].tileId = 'berry_patch';
    sim.grid[mp.y][mp.x].isConnectedToFire = true;
    (sim as any).structureSpecials.set(tileKey(mp.x, mp.y), 'millwheel');
    sim.grid[0][0].tileId = 'bridge';
    sim.grid[0][1].tileId = 'bridge';
    expect(sim.computeIncomeBreakdown().millwheelBonus).toBe(2);

    // Prism post burns ground enemy near its lit link wire
    const hp = sim.firePos;
    const lPos = { x: hp.x, y: hp.y - 2 };
    sim.grid[lPos.y][lPos.x].tileId = 'lantern';
    sim.grid[lPos.y][lPos.x].placed = true;
    sim.grid[lPos.y][lPos.x].baseLightRadius = LANTERN_LIGHT_RADIUS;
    sim.grid[lPos.y][lPos.x].isPutOut = false;
    (sim as any).structureSpecials.set(tileKey(lPos.x, lPos.y), 'prism_post');
    (sim as any).recomputePathNetwork(true);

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

    // Short Wick bursts when lantern put outs
    sim.relics.push('short_wick');
    const hpBeforePutOut = sim.enemies[0].hp;
    (sim as any).putOutLanternAt(lPos);
    expect(sim.grid[lPos.y][lPos.x].isPutOut).toBe(true);
    expect(sim.enemies[0].hp).toBeLessThan(hpBeforePutOut);
    expect(sim.enemies[0].stunTimer).toBeGreaterThan(0);

    // Watchfire zaps lit ground enemy
    const wf = { x: hp.x - 1, y: hp.y - 1 };
    sim.grid[wf.y][wf.x].tileId = 'lantern';
    sim.grid[wf.y][wf.x].isConnectedToFire = true;
    sim.grid[wf.y][wf.x].isPutOut = false;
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
        if (t && t.tileId === 'berry_patch') t.tileId = 'meadow';
      }
    }
    sim.grid[bh.y][bh.x].tileId = 'beehive';
    sim.grid[bh.y][bh.x].isConnectedToFire = true;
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
    const sim = readySim(9003, 'badger');
    expect(RUN_DRAFT_DAYS).toEqual([1, 3, 5, 7]);

    // Finish Day 1
    playDayGreedily(sim);
    expect(sim.ringBell()).toBe(true);
    runNightToEnd(sim);
    expect(sim.phase).toBe('DAWN_PHASE');
    expect(sim.draftChoices).toHaveLength(3);
    // Cannot continue until draft picked or skipped
    expect(sim.continueFromDawn()).toBe(false);

    const berriesBefore = sim.berries;
    expect(sim.skipDraft()).toBe(true);
    expect(sim.berries).toBe(berriesBefore + RUN_DRAFT_SKIP_BONUS);
    expect(sim.continueFromDawn()).toBe(true);
    expect(sim.day).toBe(2);
  });

  it('reaches Day 4 waking Pathhead #2, supports Victory on Night 9, and Defeat with zero defenses', () => {
    // 1. Defeat test: play without placing defenses
    const loseSim = readySim(9003, 'badger');
    loseSim.runRule = 'last_light';
    while (loseSim.phase !== 'GAME_OVER' && loseSim.phase !== 'VICTORY' && loseSim.day <= RUN_MAX_DAYS) {
      if (loseSim.phase === 'DAY_PHASE') {
        loseSim.ringBell();
      } else if (loseSim.phase === 'NIGHT_PHASE') {
        runNightToEnd(loseSim);
      } else if (loseSim.phase === 'DAWN_PHASE') {
        if (loseSim.draftChoices.length > 0) loseSim.skipDraft();
        loseSim.continueFromDawn();
      }
      if (loseSim.day === 4 && loseSim.phase === 'DAY_PHASE') {
        // Pathhead #2 wakes on Day 4!
        expect(loseSim.pathheads[1].active).toBe(true);
      }
    }
    expect(loseSim.phase).toBe('GAME_OVER');
    expect(loseSim.fireHp).toBe(0);

    // 2. Victory test: strong defended village survives all 9 nights including The Pale Stag
    const winSim = readySim(9003, 'squirrel');
    // Build a strong ring of High Ground Lookout Towers & Berry+Hive pairs
    const towerSpots = [
      { x: 4, y: 4 }, { x: 6, y: 4 }, { x: 4, y: 6 }, { x: 6, y: 6 },
      { x: 5, y: 3 }, { x: 5, y: 7 }, { x: 3, y: 5 }, { x: 7, y: 5 },
      { x: 3, y: 4 }, { x: 7, y: 4 }, { x: 3, y: 6 }, { x: 7, y: 6 },
    ];
    for (const p of towerSpots) {
      const t = winSim.grid[p.y][p.x];
      if (t.terrain === 'creek' || winSim.pathheads.some((th) => th.tiles.some((q) => sameTile(q, p)))) continue;
      if (t.tileId === 'fire') continue;
      t.tileId = 'acorn_tower';
      t.placed = true;
      t.elevation = HIGH_GROUND_ELEVATION + 0.02;
      t.baseLightRadius = 1.2;
      t.hp = 50;
      t.maxHp = 50;
      (winSim as any).structureSpecials.set(tileKey(p.x, p.y), 'lookout');
    }
    const hiveSpot = findDryEmptyTile(winSim, true);
    winSim.grid[hiveSpot.y][hiveSpot.x].tileId = 'beehive';
    winSim.grid[hiveSpot.y][hiveSpot.x].placed = true;
    winSim.grid[hiveSpot.y][hiveSpot.x].hp = 45;
    winSim.grid[hiveSpot.y][hiveSpot.x].maxHp = 45;
    (winSim as any).recomputePathNetwork(true);

    let day4Woke = false;
    while (winSim.phase !== 'VICTORY' && winSim.phase !== 'GAME_OVER') {
      if (winSim.phase === 'DAY_PHASE') {
        if (winSim.day >= 4 && winSim.pathheads[1].active) day4Woke = true;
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
    expect(winSim.phase, `Lost on day ${winSim.day}, hp=${winSim.fireHp}, pathheads=${JSON.stringify(winSim.pathheads.map((t) => t.tiles.length))}`).toBe('VICTORY');
    expect(winSim.fireHp).toBeGreaterThan(0);
  });

  it('supports Bell Post fire-rate aura and dormant Pathhead #2 hover preview', () => {
    const sim = readySim(9003, 'badger');
    // Dormant Pathhead #2 preview on Day 1
    const th2 = sim.pathheads[1];
    const th2Ext = [
      { x: th2.tiles[0].x + 1, y: th2.tiles[0].y },
      { x: th2.tiles[0].x - 1, y: th2.tiles[0].y },
      { x: th2.tiles[0].x, y: th2.tiles[0].y + 1 },
      { x: th2.tiles[0].x, y: th2.tiles[0].y - 1 },
    ].find((p) => sim.canPlaceCard(p, sim.activeCard!).valid);
    expect(th2Ext).toBeDefined();
    const preview = sim.getWavePlanPreview(th2Ext!, {
      uid: sim.activeCard!.uid,
      tileId: 'path',
      name: 'Path',
      shortDesc: '',
      cost: 0,
    });
    expect(preview?.groups.some((g) => sameTile(g.spawnTile, th2Ext!))).toBe(true);
    sim.setHoveredTile(th2Ext!);
    expect(sim.getRunSnapshot().hoverInfo?.hints.some((h) => h.includes('opens Day 4'))).toBe(true);

    // Bell Post support Lantern aura boosts nearby tower fire rate
    const towerPos = findDryEmptyTile(sim, true);
    sim.grid[towerPos.y][towerPos.x].tileId = 'acorn_tower';
    sim.grid[towerPos.y][towerPos.x].placed = true;
    const baseRate = (sim as any).getFireRateMultiplier(towerPos);

    const bellPos = findDryEmptyTile(sim, true);
    pushCard(sim, {
      uid: 'bp_1',
      kind: 'lantern',
      specialId: 'bell_post',
      name: 'Bell Post',
      shortDesc: '',
      tileId: 'lantern',
    });
    sim.setHoveredTile(bellPos);
    expect(sim.getRunSnapshot().hoverInfo?.hints.some((h) => h.includes('35% faster'))).toBe(true);
    expect(sim.placeActiveCardAt(bellPos)).toBe(true);
    const boostedRate = (sim as any).getFireRateMultiplier(towerPos);
    expect(boostedRate).toBeCloseTo(baseRate + 0.35, 2);

    // Lantern closing a Light Loop surfaces clear hover hint
    const loopCard: Card = {
      uid: 'lp_loop',
      kind: 'lantern',
      name: 'Lantern',
      shortDesc: '',
      tileId: 'lantern',
    };
    pushCard(sim, loopCard);
    // Find a valid lantern placement touching >= 2 connected relays (Fire + Bell Post)
    let loopSpot: GridPos | null = null;
    for (let y = 0; y < GRID_SIZE && !loopSpot; y++) {
      for (let x = 0; x < GRID_SIZE && !loopSpot; x++) {
        const p = { x, y };
        if (!sim.canPlaceCard(p, loopCard).valid) continue;
        if (sim.getPreviewLinks(p, 'lantern').neighborPositions.length >= 2) loopSpot = p;
      }
    }
    expect(loopSpot).not.toBeNull();
    sim.setHoveredTile(loopSpot!);
    expect(sim.getRunSnapshot().hoverInfo?.hints.some((h) => h.includes('Light Loop'))).toBe(true);
  });

  it('matches boss forecast to shortest active path, supports trade/redraw/tower move, and drops income rewards on Day 8 draft', () => {
    // Siege arc (seed 1): Twin Stoats split across both active paths.
    const siegeSim = readySim(1, 'badger');
    siegeSim.day = 5;
    siegeSim.pathheads[0].active = true;
    siegeSim.pathheads[0].activatesOnDay = 1;
    siegeSim.pathheads[1].active = true;
    siegeSim.pathheads[1].activatesOnDay = 4;
    while (siegeSim.pathheads[0].tiles.length <= siegeSim.pathheads[1].tiles.length) {
      siegeSim.pathheads[0].tiles.push({ ...siegeSim.pathheads[0].tiles[siegeSim.pathheads[0].tiles.length - 1] });
    }
    const siegePlan = (siegeSim as any).buildWavePlan(5);
    const twinBossGroups = siegePlan.groups.filter((g: any) => g.enemyCounts.stoat_boss);
    expect(siegeSim.bossArc).toBe('siege');
    expect(twinBossGroups).toHaveLength(2);
    expect(new Set(twinBossGroups.map((g: any) => g.pathIndex))).toEqual(new Set([0, 1]));

    // Classic arc (seed 7): single Lantern Thief takes the shortest active path.
    const sim = readySim(7, 'badger');
    expect(sim.bossArc).toBe('classic');
    sim.day = 5;
    sim.pathheads[0].active = true;
    sim.pathheads[0].activatesOnDay = 1;
    sim.pathheads[1].active = true;
    sim.pathheads[1].activatesOnDay = 4;
    // Make Path #2 shorter than Path #1 and confirm forecast + spawn agree.
    while (sim.pathheads[0].tiles.length <= sim.pathheads[1].tiles.length) {
      sim.pathheads[0].tiles.push({ ...sim.pathheads[0].tiles[sim.pathheads[0].tiles.length - 1] });
    }
    const plan = (sim as any).buildWavePlan(5);
    const bossGroups = plan.groups.filter((g: any) => g.enemyCounts.stoat_boss);
    expect(bossGroups).toHaveLength(1);
    expect(bossGroups[0].pathIndex).toBe(1);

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
        if (c.kind === 'relic') expect(['golden_link', 'crow_berries']).not.toContain(c.relicId);
        if (c.kind === 'card') expect(c.specialId).not.toBe('millwheel');
      }
    }
  });

  it('guards buyExtraCard when no deck card is placeable and heals Fire with lit Blackberry Bush', () => {
    const sim = readySim(1, 'badger');
    sim.berries = 20;
    sim.deck = sim.deck.filter((c) => c.kind !== 'tactic');
    sim.discard = sim.discard.filter((c) => c.kind !== 'tactic');
    // Block every empty tile with cliffs so no card in deck/discard is placeable.
    for (let y = 0; y < GRID_SIZE; y++) {
      for (let x = 0; x < GRID_SIZE; x++) {
        const t = sim.grid[y][x];
        if (t.tileId === 'meadow' && !t.landmarkId && t.terrain !== 'creek') {
          t.isCliff = true;
        }
      }
    }
    expect(sim.hasPlaceableDeckCard()).toBe(false);
    expect(sim.getRunSnapshot().canBuyCard).toBe(false);
    expect(sim.buyExtraCard()).toBe(false);
    expect(sim.berries).toBe(20);

    // Blackberry Bush heals +1 Fire HP on even Dawns while lit (capped at max HP).
    const bushSim = readySim(1, 'badger');
    const bush = bushSim.landmarks.find((l) => l.landmarkId === 'blackberry_bush')!;
    expect(bush).toBeDefined();
    bush.isLit = true;
    bushSim.fireHp = 8;
    bushSim.day = 1;
    (bushSim as any).resolveDawn();
    expect(bushSim.fireHp).toBe(8);
    expect(bushSim.dawnReport?.fireHealed).toBe(0);
    bushSim.day = 2;
    (bushSim as any).resolveDawn();
    expect(bushSim.fireHp).toBe(9);
    expect(bushSim.dawnReport?.fireHealed).toBe(1);
  });

  it('rolls deterministic Night modifiers on Days 3, 6, 8 and applies their effects', () => {
    const a = readySim(42, 'badger');
    const b = readySim(42, 'otter');
    for (const day of [2, 4, 6, 8]) {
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
    expect(a.getRunSnapshot().nextNightModifier).toBe(a.getNightModifier(3));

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
    t.isConnectedToFire = true;
    t.wasDamagedThisNight = false;
    const withMoon = a.computeIncomeBreakdown().newMoonBonus ?? 0;
    expect(withMoon).toBeGreaterThanOrEqual(1);
  });

  it('weights draft rarity deterministically, guarantees a Rare on Day 4, and caps Rares at 1 per draft', () => {
    for (let seed = 1; seed <= 12; seed++) {
      const a = readySim(seed, 'badger');
      const b = readySim(seed, 'badger');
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
    const sim = readySim(1, 'squirrel');
    sim.runRule = null;
    const pos = findValidPos(sim, {
      uid: 'fp1',
      kind: 'lantern',
      specialId: 'flare_post',
      name: 'Flare Post',
      shortDesc: '',
      tileId: 'lantern',
    })!;
    expect(pos).toBeTruthy();
    pushCard(sim, {
      uid: 'fp1',
      kind: 'lantern',
      specialId: 'flare_post',
      name: 'Flare Post',
      shortDesc: '',
      tileId: 'lantern',
    });
    expect(sim.placeActiveCardAt(pos)).toBe(true);
    expect(sim.ringBell()).toBe(true);
    // Keep night alive so wave doesn't end before relight timer.
    (sim as any).pendingSpawns = [{ time: 99, kind: 'weasel', pathheadIndex: 0 }];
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

    (sim as any).putOutLanternAt(pos);
    expect(sim.grid[pos.y][pos.x].isPutOut).toBe(true);
    // Advance just past flare relight delay.
    for (let i = 0; i < Math.ceil((RUN_FLARE_RELIGHT_DELAY + 0.2) / 0.05); i++) {
      (sim as any).stepCombatFixed(0.05);
    }
    expect(sim.grid[pos.y][pos.x].isPutOut).toBe(false);
    expect(e.hp).toBe(100 - RUN_FLARE_BLAST_DAMAGE);
    expect(e.stunTimer).toBeGreaterThan(0);

    // Second put out in the same night does NOT auto-relight, and Dawn destroys it.
    (sim as any).putOutLanternAt(pos);
    for (let i = 0; i < Math.ceil((RUN_FLARE_RELIGHT_DELAY + 0.2) / 0.05); i++) {
      (sim as any).stepCombatFixed(0.05);
    }
    expect(sim.grid[pos.y][pos.x].isPutOut).toBe(true);
    (sim as any).resolveDawn();
    expect(sim.grid[pos.y][pos.x].tileId).toBe('meadow');
    expect(sim.grid[pos.y][pos.x].pathSpecialId).toBeUndefined();
    expect((sim as any).structureSpecials.has(tileKey(pos.x, pos.y))).toBe(false);
  });

  it('destroys putOut lanterns at Dawn while preserving Ember Tithe payout', () => {
    const sim = readySim(1, 'squirrel');
    sim.relics.push('ember_berries');
    const pos = findDryEmptyTile(sim, true);
    pushCard(sim, { uid: 'wf_d', kind: 'lantern', specialId: 'watchfire', name: 'Watchfire', shortDesc: '', tileId: 'lantern' });
    expect(sim.placeActiveCardAt(pos)).toBe(true);
    expect(sim.grid[pos.y][pos.x].maxHp).toBe(Math.round(TILE_SPECS.lantern.maxHp * RUN_LANTERN_HP_MULT));
    sim.berries = 0;
    (sim as any).putOutLanternAt(pos);
    expect(sim.grid[pos.y][pos.x].isPutOut).toBe(true);
    (sim as any).resolveDawn();
    expect(sim.grid[pos.y][pos.x].tileId).toBe('meadow');
    expect(sim.grid[pos.y][pos.x].pathSpecialId).toBeUndefined();
    expect((sim as any).structureSpecials.has(tileKey(pos.x, pos.y))).toBe(false);
    expect(sim.dawnReport?.lanternsPutOut).toBe(1);
    expect(sim.dawnReport?.emberTitheBonus).toBe(RUN_EMBER_BERRIES_PER_PUT_OUT);
    expect(sim.phase).toBe('DAWN_PHASE');
    sim.continueFromDawn();
    expect(sim.getRunSnapshot().putOutLanternCount).toBe(0);
    expect(sim.canPlaceCard(pos, { uid: 'l2', kind: 'lantern', name: 'Lantern', shortDesc: '', tileId: 'lantern' }).valid).toBe(true);
  });

  it('burns raiders on closed Loop wires with Arc Conduit scaling by loop count', () => {
    const sim = readySim(1, 'badger');
    const hp = sim.firePos;
    const p1 = { x: hp.x + 1, y: hp.y };
    const p2 = { x: hp.x, y: hp.y + 1 };
    const p3 = { x: hp.x + 1, y: hp.y + 1 };
    for (const p of [p1, p2, p3]) {
      const t = sim.grid[p.y][p.x];
      t.tileId = 'lantern';
      t.placed = true;
      t.isPutOut = false;
      t.baseLightRadius = LANTERN_LIGHT_RADIUS;
      t.hp = 60;
      t.maxHp = 60;
      t.terrain = 'village';
      t.isCliff = false;
    }
    (sim as any).structureSpecials.set(tileKey(p3.x, p3.y), 'spark_lantern');
    (sim as any).applySpecialVisuals(sim.grid[p3.y][p3.y === hp.y + 1 ? p3.x : p3.x], 'spark_lantern');
    (sim as any).recomputePathNetwork(false);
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
    const sim = readySim(1, 'badger');
    const hivePos = findDryEmptyTile(sim, true);
    const ht = sim.grid[hivePos.y][hivePos.x];
    ht.tileId = 'beehive';
    ht.placed = true;
    ht.isConnectedToFire = true;
    ht.isPutOut = false;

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
    expect(sim.dawnReport?.royalJellyBonus).toBe(RUN_ROYAL_JELLY_CROW_BERRY);
  });

  it('bounces Acorn shots off slowed raiders only when Ricochet Acorns is owned', () => {
    const sim = readySim(1, 'squirrel');
    sim.relics.push('bouncing_acorns');
    const a: EnemyState = {
      id: 'rc_a',
      kind: 'stoat',
      entryEdge: 'west',
      pos: { x: sim.firePos.x + 1, y: sim.firePos.y },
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
      pos: { x: sim.firePos.x + 1.5, y: sim.firePos.y + 0.5 },
      slowFactor: 1,
      slowTimer: 0,
    };
    sim.enemies = [a, b];
    (sim as any).fireAcorn(sim.firePos, a, 20, false);
    sim.projectiles[0].progress = 1;
    (sim as any).updateProjectiles(0.05);
    expect(a.hp).toBe(80);
    expect(sim.projectiles).toHaveLength(1);
    expect(sim.projectiles[0].bounced).toBe(true);
    expect(sim.projectiles[0].damage).toBeCloseTo(20 * RUN_RICOCHET_DAMAGE_MULT, 2);

    // Unslowed hit does NOT spawn another bounce.
    sim.projectiles[0].progress = 1;
    (sim as any).updateProjectiles(0.05);
    expect(sim.projectiles).toHaveLength(0);
    expect(b.hp).toBeCloseTo(100 - 20 * RUN_RICOCHET_DAMAGE_MULT, 2);
  });

  it('earns Ember Tithe berries per putOut Lantern at Dawn', () => {
    const sim = readySim(1, 'badger');
    sim.relics.push('ember_berries');
    sim.day = 1;
    (sim as any).lanternsPutOutTonight = 2;
    (sim as any).resolveDawn();
    expect(sim.dawnReport?.emberTitheBonus).toBe(2 * RUN_EMBER_BERRIES_PER_PUT_OUT);
  });

  it('fires extra shots from towers inside a Loop with Loop Resonance', () => {
    const sim = readySim(1, 'squirrel');
    const tPos = findDryEmptyTile(sim, true);
    const tile = sim.grid[tPos.y][tPos.x];
    tile.tileId = 'acorn_tower';
    tile.placed = true;
    tile.isConnectedToFire = true;
    tile.isPutOut = false;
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
    sim.relics.push('loop_power');
    sim.loopCount = 4;
    (sim as any).updateDefenses(0.05);
    expect(sim.projectiles).toHaveLength(3);
  });

  it('skips base yield and fires scaling thorns from Thorn Orchard', () => {
    const sim = readySim(1, 'badger');
    const pPos = findDryEmptyTile(sim, true);
    const pt = sim.grid[pPos.y][pPos.x];
    pt.tileId = 'berry_patch';
    pt.placed = true;
    pt.isConnectedToFire = true;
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
    expect(e.hp).toBe(100 - (RUN_THORN_ORCHARD_BASE_DAMAGE + Math.min(safeCount, 5) * RUN_THORN_ORCHARD_PER_PATCH_DAMAGE));
  });

  it('snaps and stuns raiders on Switchback Post scaling by path corners', () => {
    const sim = readySim(1, 'badger');
    sim.runRule = null;
    const th = sim.pathheads[0];
    th.corners = 3;
    const p = th.tiles[0];
    sim.grid[p.y][p.x].tileId = 'path';
    (sim as any).pathSpecials.set(tileKey(p.x, p.y), 'corner_trap');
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
    (sim as any).enemyPathheadMap.set(e.id, th.id);
    (sim as any).updateEnemies(0.05);
    expect(e.hp).toBe(100 - (RUN_SWITCHBACK_BASE_DAMAGE + 3 * RUN_SWITCHBACK_PER_CORNER_DAMAGE));
    expect(e.stunTimer).toBeCloseTo(RUN_SWITCHBACK_STUN, 2);
    // Does not re-trigger on the same tile.
    (sim as any).updateEnemies(0.05);
    expect(e.hp).toBe(100 - (RUN_SWITCHBACK_BASE_DAMAGE + 3 * RUN_SWITCHBACK_PER_CORNER_DAMAGE));
  });

  it('splashes raiders on other Bridges under Tidebreaker', () => {
    const sim = readySim(1, 'badger');
    sim.runRule = null;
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
    expect(e1.hp).toBe(100 - RUN_TIDEBREAKER_DAMAGE);
    expect(e2.hp).toBe(100 - RUN_TIDEBREAKER_DAMAGE);
  });
});
