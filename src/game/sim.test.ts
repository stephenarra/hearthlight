import { describe, expect, it } from 'vitest';
import {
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
  RUN_DRAFT_RARE_BY_DAY,
  RUN_ROYAL_JELLY_BERRY_STEP,
  RUN_ROYAL_JELLY_MAX_STEPS,
  RUN_ROYAL_JELLY_RATE_PER_STEP,
  RUN_EMBER_BERRIES_PER_PUT_OUT,
  RUN_GOLDEN_LINK_LOOP_BONUS,
  RUN_GOLDEN_LINK_MAX_LOOPS,
  RUN_LOOKOUT_SHOT_MULT,
  RUN_MAX_DAYS,
  RUN_LANTERN_HP_MULT,
  RUN_LAST_LIGHT_BLAST_DAMAGE,
  RUN_RICOCHET_DAMAGE_MULT,
  RUN_STARTING_FIRE_HP,
  RUN_HAND_SIZE,
  RUN_SWITCHBACK_BASE_DAMAGE,
  RUN_SWITCHBACK_PER_CORNER_DAMAGE,
  RUN_SWITCHBACK_STUN,
  RUN_THORN_ORCHARD_BASE_DAMAGE,
  RUN_THORN_ORCHARD_PER_PATCH_DAMAGE,
  RUN_TIDEBREAKER_DAMAGE,
  RUN_PATCH_CREEK_BONUS,
} from './rules';
import { Sim } from './sim';
import type { EnemyState, GridPos } from './types';
import type { Card } from './runTypes';
import { WEAVE_MIN_PATH } from './weave';
function readySim(seed = 1) { const sim = new Sim(seed); sim.pickRunRule('empty_path'); return sim; }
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
  it('initializes deterministically with one contiguous path and ink/lit separation', () => {
    const a = new Sim(1);
    const b = new Sim(1);
    expect(a.getRunSnapshot().pathheads).toEqual(b.getRunSnapshot().pathheads);
    expect(a.day).toBe(1);
    expect(a.fireHp).toBe(RUN_STARTING_FIRE_HP);
    expect(a.berries).toBe(0);
    expect(a.squads).toEqual([]);
    expect(a.isFrontierMode()).toBe(false);

    expect(a.pathheads).toHaveLength(1);
    const [th] = a.pathheads;
    expect(th.active).toBe(true);
    expect(th.tiles.length).toBeGreaterThanOrEqual(WEAVE_MIN_PATH);
    expect(th.tiles.length).toBeLessThanOrEqual(4);
    const last = th.tiles[th.tiles.length - 1];
    expect(Math.abs(last.x - a.firePos.x) + Math.abs(last.y - a.firePos.y)).toBe(1);
    for (let i = 0; i < th.tiles.length - 1; i++) {
      const cur = th.tiles[i];
      const nxt = th.tiles[i + 1];
      expect(Math.abs(cur.x - nxt.x) + Math.abs(cur.y - nxt.y)).toBe(1);
    }
    expect(a.grid.flat().filter((t) => !t.isConnectedToFire).length).toBeGreaterThan(20);
  });

  it('starts every menu map cleanly', () => {
    for (const { seed } of RUN_DEFAULT_SEEDS) {
      const sim = new Sim(seed);
      expect(sim.pathheads).toHaveLength(1);
      expect(sim.handCards).toHaveLength(RUN_HAND_SIZE);
      expect(sim.pathCard?.kind).toBe('path');
      expect(sim.activeCard?.kind).toBe('path');
      expect(sim.isActiveCardUnplaceable()).toBe(false);
      expect(sim.getRunSnapshot().day).toBe(1);
    }
  });

  it('enforces Light = Buildable for towers/patches and link range for lanterns', () => {
    const sim = readySim(9003);
    const unlit = findDryEmptyTile(sim, false);
    const lit = findDryEmptyTile(sim, true);

    const acornCard = { uid: 't_acorn', kind: 'acorn' as const, name: 'Acorn Tower', shortDesc: '', tileId: 'acorn_tower' as const };
    const patchCard = { uid: 't_patch', kind: 'patch' as const, name: 'Berry Patch', shortDesc: '', tileId: 'berry_patch' as const };
    const lanternCard = { uid: 't_lantern', kind: 'lantern' as const, name: 'Lantern', shortDesc: '', tileId: 'lantern' as const };

    expect(sim.canPlaceCard(unlit, acornCard).valid).toBe(false);
    expect(sim.canPlaceCard(unlit, acornCard).reason).toBe('Too dark. Build on colored ground');
    expect(sim.canPlaceCard(unlit, patchCard).valid).toBe(false);
    expect(sim.canPlaceCard(lit, acornCard).valid).toBe(true);
    expect(sim.canPlaceCard(lit, patchCard).valid).toBe(true);

    // Far corner is outside link range
    const farTile = { x: 0, y: 0 };
    expect(sim.canPlaceCard(farTile, lanternCard).valid).toBe(false);
    expect(sim.canPlaceCard(farTile, lanternCard).reason).toBe('Place closer to the Fire or another Lantern');
  });

  it('extends pathhead, auto-bridges creeks, counts corners, and provides wave plan preview', () => {
    const sim = readySim(1);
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
      const sim = readySim(seed);
      for (const th of sim.pathheads) {
        for (const p of th.tiles) {
          expect(sim.grid[p.y][p.x].terrain, `seed ${seed} pathhead tile (${p.x},${p.y})`).not.toBe('creek');
          expect(sim.grid[p.y][p.x].tileId, `seed ${seed} pathhead tile (${p.x},${p.y})`).not.toBe('bridge');
        }
      }
    }

    // Seed 1's creek bends at (fire+2, fire) with creek to the east and south.
    const sim = readySim(1);
    const hp = sim.firePos;
    sim.pathheads[0].tiles = [{ x: hp.x + 1, y: hp.y }, { x: hp.x, y: hp.y }];
    sim.grid[hp.y][hp.x + 1].tileId = 'path';
    const card: Card = { uid: 'bend_test', kind: 'path', name: 'Path', shortDesc: '', tileId: 'path' };
    expect(sim.canPlaceCard({ x: hp.x + 2, y: hp.y }, card)).toEqual({
      valid: false,
      reason: 'Bridges only fit across a straight creek',
    });
  });

  it('sets special visual metadata on placement', () => {
    const sim = readySim(1);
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
  });

  it('fires two scaled acorns from Lookout Tower beside a path corner', () => {
    const sim = readySim(1);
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
    sim.runRule = null; // Empty Path would weaken a tower beside the path
    (sim as any).updateDefenses(0.05);
    expect(sim.projectiles.length).toBe(2);
    const expectedBase = sim.grid[pos!.y][pos!.x].elevation >= HIGH_GROUND_ELEVATION
      ? 24 * 1.25
      : 24;
    expect(sim.projectiles[0].damage).toBeCloseTo(expectedBase * RUN_LOOKOUT_SHOT_MULT, 2);
  });
});

describe('Sim synergies and combat', () => {
  it('toughens Lanterns and pays extra for a creek-side Berry Patch', () => {
    const sim = readySim(9003);
    const lPos = findDryEmptyTile(sim, true);
    pushCard(sim, { uid: 'bl', kind: 'lantern', name: 'Lantern', shortDesc: '', tileId: 'lantern' });
    expect(sim.placeActiveCardAt(lPos)).toBe(true);
    expect(sim.grid[lPos.y][lPos.x].maxHp).toBe(Math.round(TILE_SPECS.lantern.maxHp * RUN_LANTERN_HP_MULT));

    const patchPos = findDryEmptyTile(sim, true);
    sim.grid[patchPos.y][patchPos.x].tileId = 'berry_patch';
    sim.grid[patchPos.y][patchPos.x].isConnectedToFire = true;
    const before = sim.computeIncomeBreakdown().creekBonus;
    sim.grid[patchPos.y][Math.min(GRID_SIZE - 1, patchPos.x + 1)].terrain = 'creek';
    expect(sim.computeIncomeBreakdown().creekBonus - before).toBe(RUN_PATCH_CREEK_BONUS);
  });

  it('activates Closed Light Loops and Golden Link bonus', () => {
    const sim = readySim(9003);
    // Build a triangle loop around Fire: (hx, hy-2) <-> (hx+2, hy-1) <-> (hx, hy)
    const hp = sim.firePos;
    const p1 = { x: hp.x, y: hp.y - 2 };
    const p2 = { x: hp.x + 2, y: hp.y - 1 };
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

  it('lets a Beehive chip a ground Weasel when no Crow is in range', () => {
    const sim = readySim(9003);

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

  it('activates Prism wire burn, Millwheel income, Briar Hive requirement, Watchfire zap, and Last Light burst', () => {
    const sim = readySim(9003);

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

    // Last Light bursts when lantern is put out
    sim.runRule = 'last_light';
    const hpBeforePutOut = sim.enemies[0].hp;
    (sim as any).putOutLanternAt(lPos);
    expect(sim.grid[lPos.y][lPos.x].isPutOut).toBe(true);
    expect(hpBeforePutOut - sim.enemies[0].hp).toBeGreaterThanOrEqual(RUN_LAST_LIGHT_BLAST_DAMAGE);
    expect(sim.enemies[0].stunTimer).toBeGreaterThan(0);
    sim.runRule = 'empty_path';
    sim.enemies[0].hp = sim.enemies[0].maxHp;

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

  it('loses with no defenses and wins on Night 9 with a strong one', () => {
    const finish = (sim: Sim) => {
      while (sim.phase !== 'GAME_OVER' && sim.phase !== 'VICTORY') {
        if (sim.phase === 'DAY_PHASE') sim.ringBell();
        else if (sim.phase === 'NIGHT_PHASE') runNightToEnd(sim);
        else sim.continueFromDawn();
      }
    };
    const loseSim = new Sim(9003);
    finish(loseSim);
    expect(loseSim.phase).toBe('GAME_OVER');
    expect(loseSim.fireHp).toBe(0);

    // Acorn Towers and Beehives in turn on every free tile, all lit.
    const winSim = new Sim(9003);
    winSim.grid.flat()
      .filter((t) => t.tileId === 'meadow' && t.terrain !== 'creek')
      .forEach((t) => { t.tileId = (t.gridPos.x + t.gridPos.y) % 2 ? 'acorn_tower' : 'beehive'; });
    (winSim as any).isLitForPlanning = () => true;
    finish(winSim);
    expect(winSim.phase, `Lost on day ${winSim.day}`).toBe('VICTORY');
    expect(winSim.day).toBe(RUN_MAX_DAYS);
    expect(winSim.fireHp).toBeGreaterThan(0);
  });

  it('offers every run a Rare by the third draft, and never two at once', () => {
    let late = 0;
    for (let seed = 1; seed <= 200; seed++) {
      const roll = () => {
        const sim = readySim(seed);
        return RUN_DRAFT_DAYS.filter((day) => day <= RUN_DRAFT_RARE_BY_DAY).map((day) => {
          sim.day = day;
          return (sim as any).rollDraftChoices() as { rarity: string }[];
        });
      };
      const drafts = roll();
      expect(roll()).toEqual(drafts);
      const rares = drafts.map((d) => d.filter((c) => c.rarity === 'rare').length);
      expect(drafts.every((d) => d.length === 3)).toBe(true);
      expect(Math.max(...rares)).toBe(1);
      if (!rares[0] && !rares[1]) late++;
    }
    // The guarantee has to matter for this test to mean anything.
    expect(late).toBeGreaterThan(20);
  });

  it('destroys putOut lanterns at Dawn while preserving Ember Tithe payout', () => {
    const sim = readySim(1);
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
    const sim = readySim(1);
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

  it('scales Beehive fire rate with held Berries under Royal Jelly (capped at +100%)', () => {
    const sim = readySim(1);
    const hivePos = findDryEmptyTile(sim, true);
    const ht = sim.grid[hivePos.y][hivePos.x];
    ht.tileId = 'beehive';
    ht.placed = true;
    ht.isConnectedToFire = true;
    ht.isPutOut = false;

    const baseRate = (sim as any).getFireRateMultiplier(hivePos);
    sim.relics.push('royal_jelly');
    sim.berries = 0;
    expect((sim as any).getFireRateMultiplier(hivePos)).toBeCloseTo(baseRate, 2);
    const cap = RUN_ROYAL_JELLY_MAX_STEPS * RUN_ROYAL_JELLY_RATE_PER_STEP;
    sim.berries = RUN_ROYAL_JELLY_BERRY_STEP * 2;
    expect((sim as any).getFireRateMultiplier(hivePos)).toBeCloseTo(baseRate + 2 * RUN_ROYAL_JELLY_RATE_PER_STEP, 2);
    sim.berries = RUN_ROYAL_JELLY_BERRY_STEP * RUN_ROYAL_JELLY_MAX_STEPS;
    expect((sim as any).getFireRateMultiplier(hivePos)).toBeCloseTo(baseRate + cap, 2);
    sim.berries = RUN_ROYAL_JELLY_BERRY_STEP * (RUN_ROYAL_JELLY_MAX_STEPS + 3);
    expect((sim as any).getFireRateMultiplier(hivePos)).toBeCloseTo(baseRate + cap, 2);
  });

  it('bounces Acorn shots off slowed raiders only when Ricochet Acorns is owned', () => {
    const sim = readySim(1);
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
    const sim = readySim(1);
    sim.relics.push('ember_berries');
    sim.day = 1;
    (sim as any).lanternsPutOutTonight = 2;
    (sim as any).resolveDawn();
    expect(sim.dawnReport?.emberTitheBonus).toBe(2 * RUN_EMBER_BERRIES_PER_PUT_OUT);
  });

  it('fires extra shots from towers inside a Loop with Loop Resonance', () => {
    const sim = readySim(1);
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
    const sim = readySim(1);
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
    const sim = readySim(1);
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
    const sim = readySim(1);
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
