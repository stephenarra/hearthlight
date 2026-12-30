import { describe, expect, it } from 'vitest';
import { BEEHIVE_RANGE, CARDINAL_DIRS, GRID_SIZE, isInBounds, tileKey } from './constants';
import {
  RUN_BRIDGE_SPEED_MULT,
  RUN_BUILD_COST,
  RUN_BURNING_ROAD_BASE_DPS,
  RUN_BURNING_ROAD_PER_TILE_DPS,
  RUN_DRAFT_DAYS,
  RUN_EMPTY_PATH_BRAMBLE_DPS,
  RUN_GREAT_SWARM_DAMAGE_MULT,
  RUN_HAND_SIZE,
  RUN_LAST_LIGHT_BLAST_BERRIES,
  RUN_LAST_LIGHT_BLAST_DAMAGE,
  RUN_MAX_DAYS,
  RUN_OTTER_BRIDGE_DPS,
  RUN_OTTER_BRIDGE_EXTRA_SLOW,
  RUN_PATCH_BASE_YIELD,
  RUN_PLAYS_PER_DAY,
  RUN_RULE_IDS,
  RUN_SHIFT_FIRE_RATE_BONUS,
  RUN_THORN_GARDEN_DAMAGE,
  RUN_THORN_GARDEN_YIELD_PENALTY,
  formatDamageBreakdown,
  getCardBerryCost,
  getExtraPlayCost,
  rollBossArc,
  rollRunRuleChoices,
} from './rules';
import { Sim } from './sim';
import type { ActionId } from './runTypes';
import type { EnemyState, GridPos } from './types';

function makeActionCard(uid: string, actionId: ActionId) {
  return { uid, kind: 'action' as const, actionId, name: actionId, shortDesc: '', cost: 0, tileId: 'lantern' as const };
}

function findValidPos(sim: Sim): GridPos | null {
  const card = sim.activeCard;
  if (!card) return null;
  for (let y = 0; y < GRID_SIZE; y++) {
    for (let x = 0; x < GRID_SIZE; x++) {
      if (sim.canPlaceCard({ x, y }, card).valid) return { x, y };
    }
  }
  return null;
}

function makeDummyEnemy(id: string, kind: EnemyState['kind'], pos: GridPos, hp = 200): EnemyState {
  return {
    id,
    kind,
    pos: { x: pos.x, y: pos.y },
    path: [{ x: pos.x, y: pos.y }, { x: 6, y: 6 }],
    pathIndex: 1,
    hp,
    maxHp: hp,
    damage: 10,
    moveSpeed: 0.4,
    attackCooldown: 0,
    attackInterval: 1,
    targetTile: null,
    targetSquadId: null,
    slowTimer: 0,
    slowFactor: 1,
    facingAngle: 0,
    attackAnimTimer: 0,
    hitFlashTimer: 0,
    isFlying: kind === 'crow',
    knockbackTimer: 0,
    knockbackVel: { x: 0, y: 0 },
    stunTimer: 0,
    isBoss: false,
    isRetreating: false,
  };
}

describe('Roguelite redesign: opening rules, hand, dual-use cards & early drafts', () => {
  it('requires choosing an opening rule before placing cards or ringing the bell', () => {
    const sim = new Sim(1, 'badger');
    expect(sim.runRule).toBeNull();
    const expectedChoices = rollRunRuleChoices(1, 3);
    expect(sim.runRuleChoices).toEqual(expectedChoices);
    expect(sim.runRuleChoices).toHaveLength(3);
    for (const id of sim.runRuleChoices) expect(RUN_RULE_IDS).toContain(id);
    expect(sim.ringBell()).toBe(false);
    expect(findValidPos(sim)).toBeNull();

    // Override outside the 3 offered choices is still accepted (e.g., tests/custom runs).
    const overrideRule = RUN_RULE_IDS.find((id) => !sim.runRuleChoices.includes(id))!;
    expect(overrideRule).toBeDefined();
    expect(sim.pickRunRule(overrideRule)).toBe(true);
    expect(sim.runRule).toBe(overrideRule);
    expect(sim.runRuleChoices).toEqual([]);
    expect(sim.pickRunRule('crossfire')).toBe(false);
    expect(findValidPos(sim)).not.toBeNull();
  });

  it('gives a separate free Path card plus a 4-card hand with 2 plays and +1 extra play sink', () => {
    const sim = new Sim(1, 'badger');
    sim.pickRunRule('empty_path');
    expect(sim.pathCard?.kind).toBe('path');
    expect(sim.handCards).toHaveLength(RUN_HAND_SIZE);
    expect(sim.playsLeft).toBe(RUN_PLAYS_PER_DAY);

    // Playing the separate path card costs 0 plays!
    const pathPos = findValidPos(sim)!;
    expect(sim.placeActiveCardAt(pathPos)).toBe(true);
    expect(sim.pathCard).toBeNull();
    expect(sim.playsLeft).toBe(RUN_PLAYS_PER_DAY);

    // Play 2 hand cards (order-independent, give berries so Building cards are affordable)
    sim.berries = 10;
    for (let i = 0; i < 2; i++) {
      sim.selectCard(sim.handCards[0].uid);
      const pos = findValidPos(sim)!;
      expect(pos).not.toBeNull();
      expect(sim.placeActiveCardAt(pos)).toBe(true);
    }
    expect(sim.playsLeft).toBe(0);
    expect(sim.handCards).toHaveLength(RUN_HAND_SIZE - 2);

    // Cannot play a 3rd hand card without buying +1 play
    const nextHand = sim.handCards[0];
    sim.selectCard(nextHand.uid);
    expect(findValidPos(sim)).toBeNull();

    // Spend berries to buy +1 play (and keep enough for a Building card)!
    const cost = getExtraPlayCost(0);
    sim.berries = cost + RUN_BUILD_COST;
    expect(sim.buyExtraPlay()).toBe(true);
    expect(sim.playsLeft).toBe(1);
    expect(sim.berries).toBe(RUN_BUILD_COST);
    expect(findValidPos(sim)).not.toBeNull();

    // Cannot buy extra plays beyond remaining hand size.
    sim.berries = 20;
    sim.playsLeft = sim.handCards.length;
    expect(sim.buyExtraPlay()).toBe(false);
  });

  it('separates paid Buildings from free one-night Tactic cards', () => {
    const sim = new Sim(1, 'badger');
    sim.pickRunRule('empty_path');
    const pathTile = sim.pathheads[0].tiles[0];

    // Building card costs RUN_BUILD_COST berries and cannot be built when broke
    const patchCard = { uid: 't_patch', kind: 'patch' as const, name: 'Berry Patch', shortDesc: '', cost: RUN_BUILD_COST, tileId: 'berry_patch' as const };
    expect(getCardBerryCost(patchCard)).toBe(RUN_BUILD_COST);
    sim.berries = 0;
    sim.handCards[0] = patchCard;
    sim.selectCard(patchCard.uid);
    expect(findValidPos(sim)).toBeNull();

    // Free Tactic card costs 0 berries and plays directly onto an active path tile!
    const baitCard = { uid: 't_bait', kind: 'tactic' as const, tacticId: 'berry_bait' as const, name: 'Berry Bait', shortDesc: '', cost: 0, tileId: 'berry_patch' as const };
    expect(getCardBerryCost(baitCard)).toBe(0);
    sim.handCards[0] = baitCard;
    sim.selectCard(baitCard.uid);
    expect(sim.canPlaceCard(pathTile, baitCard).valid).toBe(true);
    expect(sim.placeActiveCardAt(pathTile)).toBe(true);
    expect(sim.berries).toBe(0);
    expect(sim.tonightEffects).toHaveLength(1);
    expect(sim.tonightEffects[0].kind).toBe('berry_bait');
    expect(sim.grid[pathTile.y][pathTile.x].tileId).toBe('path');

    // Dormant Path #2 tiles reject Tactic effects until active (Day 4).
    const dormantTile = sim.pathheads[1].tiles[0];
    const firelineCard = { uid: 't_fire', kind: 'tactic' as const, tacticId: 'fireline' as const, name: 'Fireline', shortDesc: '', cost: 0, tileId: 'lantern' as const };
    const dormantCheck = sim.canPlaceCard(dormantTile, firelineCard);
    expect(dormantCheck.valid).toBe(false);
    expect(dormantCheck.reason).toContain('Day 4');
  });

  it('deals bramble DPS on empty dry tiles beside paths under The Empty Path and drops when built over', () => {
    const sim = new Sim(1, 'badger');
    sim.pickRunRule('empty_path');
    const brambles = sim.getEmptyPathBrambleTiles();
    expect(brambles.length).toBeGreaterThan(0);

    const pathPos = sim.pathheads[0].tiles[0];
    const brambleNeighbors = CARDINAL_DIRS.filter((d) => {
      const nx = pathPos.x + d.x;
      const ny = pathPos.y + d.y;
      if (!isInBounds(nx, ny)) return false;
      const t = sim.grid[ny][nx];
      return t.tileId === 'meadow' && t.terrain !== 'creek' && !t.isCliff && !t.landmarkId;
    });
    expect(brambleNeighbors.length).toBeGreaterThan(0);

    const enemy = makeDummyEnemy('e1', 'weasel', pathPos, 200);
    sim.enemies = [enemy];
    (sim as any).updateEnemies(0.5);
    const expectedDmg = brambleNeighbors.length * RUN_EMPTY_PATH_BRAMBLE_DPS * 0.5;
    expect(200 - enemy.hp).toBeCloseTo(expectedDmg, 2);

    // Building on one of those adjacent dry tiles removes its bramble DPS!
    const cover = { x: pathPos.x + brambleNeighbors[0].x, y: pathPos.y + brambleNeighbors[0].y };
    sim.grid[cover.y][cover.x].tileId = 'lantern';
    const enemy2 = makeDummyEnemy('e2', 'weasel', pathPos, 200);
    sim.enemies = [enemy2];
    (sim as any).updateEnemies(0.5);
    expect(200 - enemy2.hp).toBeCloseTo((brambleNeighbors.length - 1) * RUN_EMPTY_PATH_BRAMBLE_DPS * 0.5, 2);
  });

  it('fires piercing cardinal shots hitting multiple lit raiders under The Crossfire', () => {
    const sim = new Sim(9003, 'squirrel');
    sim.pickRunRule('crossfire');
    const towerPos = { x: 6, y: 5 };
    const t = sim.grid[towerPos.y][towerPos.x];
    t.tileId = 'acorn_tower';
    t.placed = true;
    t.isConnectedToFire = true;
    t.isPutOut = false;
    t.fireCooldown = 0;

    // Place a lantern down the line so both raiders are lit
    const lt = sim.grid[5][8];
    lt.tileId = 'lantern';
    lt.placed = true;
    lt.isPutOut = false;
    lt.baseLightRadius = 2.5;
    (sim as any).recomputePathNetwork(true);

    const e1 = makeDummyEnemy('c1', 'weasel', { x: 8, y: 5 }, 200);
    const e2 = makeDummyEnemy('c2', 'weasel', { x: 10, y: 5 }, 200);
    sim.enemies = [e1, e2];
    (sim as any).updateDefenses(0.05);
    expect(e1.hp).toBeLessThan(200);
    expect(e2.hp).toBeLessThan(200);
  });

  it('lets players arm and detonate Lantern traps under The Last Light', () => {
    const sim = new Sim(9003, 'hare');
    sim.pickRunRule('last_light');
    expect(sim.armLanternsLeft).toBe(1);

    const lPos = { x: 5, y: 5 };
    const lt = sim.grid[lPos.y][lPos.x];
    lt.tileId = 'lantern';
    lt.placed = true;
    lt.isPutOut = false;
    lt.hp = 80;
    lt.maxHp = 80;
    lt.baseLightRadius = 2.5;
    (sim as any).recomputePathNetwork(true);

    expect(sim.armLanternAt(lPos)).toBe(true);
    expect(sim.armedLanterns.has(tileKey(lPos.x, lPos.y))).toBe(true);
    expect(sim.armLanternsLeft).toBe(0);

    const e = makeDummyEnemy('ll1', 'weasel', { x: 5, y: 6 }, 200);
    sim.enemies = [e];
    (sim as any).updateArmedLanterns();
    expect(sim.grid[lPos.y][lPos.x].isPutOut).toBe(true);
    expect(200 - e.hp).toBeGreaterThanOrEqual(RUN_LAST_LIGHT_BLAST_DAMAGE);
    expect((e.stunTimer ?? 0)).toBeGreaterThan(0);

    // At Dawn, the armed trap relights automatically and pays Last Light berries.
    const berriesBefore = sim.berries;
    sim.enemies = [];
    (sim as any).pendingSpawns = [];
    (sim as any).resolveDawn();
    expect(sim.grid[lPos.y][lPos.x].tileId).toBe('lantern');
    expect(sim.grid[lPos.y][lPos.x].isPutOut).toBe(false);
    expect(sim.dawnReport?.emberTitheBonus).toBe(RUN_LAST_LIGHT_BLAST_BERRIES);
    expect(sim.berries).toBeGreaterThanOrEqual(berriesBefore + RUN_LAST_LIGHT_BLAST_BERRIES);

    // Day 4+ grants 2 armed traps per day when Path 2 opens.
    (sim as any).beginDay(4);
    expect(sim.armLanternsLeft).toBe(2);
  });

  it('offers the first draft after Night 1 and introduces Crows on Night 2 and Stoats on Night 3', () => {
    expect(RUN_DRAFT_DAYS).toEqual([1, 3, 5, 7]);
    const sim = new Sim(9003, 'badger');
    sim.pickRunRule('empty_path');

    // Night 2 has Crows; Night 3 has Stoat
    const w2 = (sim as any).getWaveComposition(2);
    const w3 = (sim as any).getWaveComposition(3);
    expect(w2.crows).toBeGreaterThan(0);
    expect(w3.stoats).toBeGreaterThan(0);

    expect(sim.ringBell()).toBe(true);
    for (let i = 0; i < 600 && sim.phase === 'NIGHT_PHASE'; i++) sim.step(0.05);
    expect(sim.phase).toBe('DAWN_PHASE');
    expect(sim.draftChoices).toHaveLength(3);
  });

  it('burns ground raiders along straight path runs under The Burning Road and stops at corners', () => {
    const sim = new Sim(1, 'badger');
    sim.pickRunRule('burning_road');
    // Set up path with a 3-tile straight run, a 90° corner, and a 2-tile straight run.
    // (2,6)->(3,6)->(4,6) [length 3, wait (4,6) is corner], so straight run is (2,6),(3,6) [len 2]
    // then (4,6) corner, (4,5) corner, then (5,5),(6,5) [len 2].
    // Use 4 tiles east first: (1,6),(2,6),(3,6) [len 3], corner (4,6), corner (4,5), (5,5),(6,5) [len 2].
    sim.pathheads[0].active = true;
    sim.pathheads[0].tiles = [
      { x: 1, y: 6 },
      { x: 2, y: 6 },
      { x: 3, y: 6 },
      { x: 4, y: 6 },
      { x: 4, y: 5 },
      { x: 5, y: 5 },
      { x: 6, y: 5 },
    ];
    for (const p of sim.pathheads[0].tiles) {
      sim.grid[p.y][p.x].tileId = 'path';
      sim.grid[p.y][p.x].isCliff = false;
    }
    const burning = sim.getBurningRoadTiles();
    const keySet = new Map(burning.map((b) => [tileKey(b.pos.x, b.pos.y), b.runLen]));
    expect(keySet.get('1,6')).toBe(3);
    expect(keySet.get('2,6')).toBe(3);
    expect(keySet.get('3,6')).toBe(3);
    // Corner tiles break straight runs and are excluded.
    expect(keySet.has('4,6')).toBe(false);
    expect(keySet.has('4,5')).toBe(false);
    expect(keySet.get('5,5')).toBe(2);
    expect(keySet.get('6,5')).toBe(2);

    const onRun3 = makeDummyEnemy('br3', 'weasel', { x: 2, y: 6 }, 200);
    onRun3.path = [{ x: 2, y: 6 }, { x: 3, y: 6 }];
    const onCorner = makeDummyEnemy('brc', 'weasel', { x: 4, y: 6 }, 200);
    onCorner.path = [{ x: 4, y: 6 }, { x: 4, y: 5 }];
    const onRun2 = makeDummyEnemy('br2', 'weasel', { x: 5, y: 5 }, 200);
    onRun2.path = [{ x: 5, y: 5 }, { x: 6, y: 5 }];
    sim.enemies = [onRun3, onCorner, onRun2];
    (sim as any).updateEnemies(0.5);

    const expectedLen3 = (RUN_BURNING_ROAD_BASE_DPS + 2 * RUN_BURNING_ROAD_PER_TILE_DPS) * 0.5;
    const expectedLen2 = (RUN_BURNING_ROAD_BASE_DPS + 1 * RUN_BURNING_ROAD_PER_TILE_DPS) * 0.5;
    expect(200 - onRun3.hp).toBeCloseTo(expectedLen3, 2);
    expect(200 - onRun2.hp).toBeCloseTo(expectedLen2, 2);
    expect(onCorner.hp).toBe(200);
  });

  it('fires thorns from lit Berry Patches under The Thorn Garden and deducts yield penalty at Dawn', () => {
    const sim = new Sim(9003, 'badger');
    sim.pickRunRule('thorn_garden');
    // Isolate a single lit dry Berry Patch adjacent to Fire.
    for (let y = 0; y < GRID_SIZE; y++) {
      for (let x = 0; x < GRID_SIZE; x++) {
        const t = sim.grid[y][x];
        if (t.tileId === 'berry_patch') {
          t.tileId = 'meadow';
          t.placed = false;
        }
      }
    }
    const patchPos = { x: sim.firePos.x + 1, y: sim.firePos.y };
    const pt = sim.grid[patchPos.y][patchPos.x];
    pt.tileId = 'berry_patch';
    pt.terrain = 'meadow' as any;
    pt.placed = true;
    pt.isPutOut = false;
    pt.wasDamagedThisNight = false;
    pt.exhaustedThisNight = false;
    pt.fireCooldown = 0;
    // Ensure it isn't beside water so expected base yield is clean.
    for (const d of CARDINAL_DIRS) {
      const nx = patchPos.x + d.x;
      const ny = patchPos.y + d.y;
      if (isInBounds(nx, ny)) sim.grid[ny][nx].terrain = 'village';
    }
    (sim as any).recomputePathNetwork(true);
    expect(sim.grid[patchPos.y][patchPos.x].isConnectedToFire).toBe(true);

    const e = makeDummyEnemy('tg1', 'weasel', { x: patchPos.x + 1, y: patchPos.y }, 200);
    sim.enemies = [e];
    (sim as any).updateDefenses(0.05);
    expect(200 - e.hp).toBeCloseTo(RUN_THORN_GARDEN_DAMAGE, 2);
    expect((sim as any).firedThornPatches.has(tileKey(patchPos.x, patchPos.y))).toBe(true);

    // At Dawn, firing deducted RUN_THORN_GARDEN_YIELD_PENALTY from this patch's yield.
    sim.enemies = [];
    (sim as any).pendingSpawns = [];
    (sim as any).resolveDawn();
    expect(sim.dawnReport?.patchYield).toBe(Math.max(0, RUN_PATCH_BASE_YIELD - RUN_THORN_GARDEN_YIELD_PENALTY));
  });

  it('lets a lit Beehive strike a lit raider across the connected light network under The Great Swarm', () => {
    const sim = new Sim(9003, 'badger');
    sim.pickRunRule('great_swarm');
    // Place beehive on west side, relay lanterns eastward, target far outside BEEHIVE_RANGE.
    const hivePos = { x: sim.firePos.x - 1, y: sim.firePos.y };
    const hiveTile = sim.grid[hivePos.y][hivePos.x];
    hiveTile.tileId = 'beehive';
    hiveTile.placed = true;
    hiveTile.isPutOut = false;
    hiveTile.fireCooldown = 0;

    // Clear any starter Berry Patch adjacent to the hive so it fires a single shot (no double-sting bonus).
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const nx = hivePos.x + dx;
        const ny = hivePos.y + dy;
        if (isInBounds(nx, ny) && sim.grid[ny][nx].tileId === 'berry_patch') {
          sim.grid[ny][nx].tileId = 'meadow';
          sim.grid[ny][nx].placed = false;
        }
      }
    }
    const r1 = { x: sim.firePos.x + 2, y: sim.firePos.y };
    const r2 = { x: sim.firePos.x + 4, y: sim.firePos.y };
    for (const p of [r1, r2]) {
      const lt = sim.grid[p.y][p.x];
      lt.tileId = 'lantern';
      lt.placed = true;
      lt.isPutOut = false;
      lt.baseLightRadius = 2.5;
      lt.isCliff = false;
    }
    (sim as any).recomputePathNetwork(true);

    const farTarget = { x: sim.firePos.x + 5, y: sim.firePos.y };
    expect(Math.hypot(farTarget.x - hivePos.x, farTarget.y - hivePos.y)).toBeGreaterThan(BEEHIVE_RANGE + 2);
    const e = makeDummyEnemy('gs1', 'crow', farTarget, 200);
    sim.enemies = [e];
    (sim as any).updateDefenses(0.05);
    expect(e.hp).toBeLessThan(200);
    expect(200 - e.hp).toBeCloseTo(24 * RUN_GREAT_SWARM_DAMAGE_MULT, 1);
  });

  it('supports all 4 Action cards deterministically', () => {
    const sim = new Sim(9003, 'badger');
    sim.pickRunRule('empty_path');
    sim.playsLeft = 10;
    sim.playsMax = 10;

    // 1. harvest_patch: pays at least 2 berries and marks exhaustedThisNight
    const patchPos = { x: sim.firePos.x - 1, y: sim.firePos.y };
    const patchTile = sim.grid[patchPos.y][patchPos.x];
    patchTile.tileId = 'berry_patch';
    patchTile.placed = true;
    patchTile.isPutOut = false;
    patchTile.exhaustedThisNight = false;
    (sim as any).recomputePathNetwork(true);
    const berriesBeforeHarvest = sim.berries;
    const harvestCard = makeActionCard('a_harvest', 'harvest_patch');
    sim.handCards[0] = harvestCard;
    sim.selectCard(harvestCard.uid);
    expect(sim.placeActiveCardAt(patchPos)).toBe(true);
    expect(sim.berries).toBeGreaterThanOrEqual(berriesBeforeHarvest + 2);
    expect(sim.grid[patchPos.y][patchPos.x].exhaustedThisNight).toBe(true);

    // 2. shift_fire: 2-click move + cancel + isOverchargedTonight + fire-rate boost
    const towerFrom = { x: sim.firePos.x, y: sim.firePos.y - 1 };
    const towerTo = { x: sim.firePos.x + 1, y: sim.firePos.y - 1 };
    const tf = sim.grid[towerFrom.y][towerFrom.x];
    tf.tileId = 'acorn_tower';
    tf.placed = true;
    tf.isPutOut = false;
    sim.grid[towerTo.y][towerTo.x].tileId = 'meadow';
    sim.grid[towerTo.y][towerTo.x].terrain = 'village';
    sim.grid[towerTo.y][towerTo.x].isCliff = false;
    (sim as any).recomputePathNetwork(true);
    const shiftCard = makeActionCard('a_shift', 'shift_fire');
    sim.handCards[0] = shiftCard;
    sim.selectCard(shiftCard.uid);
    // First click selects source; clicking same tile cancels.
    expect(sim.placeActiveCardAt(towerFrom)).toBe(true);
    expect(sim.pendingActionFrom).toEqual(towerFrom);
    expect(sim.placeActiveCardAt(towerFrom)).toBe(true);
    expect(sim.pendingActionFrom).toBeNull();
    // Complete 2-click move.
    expect(sim.placeActiveCardAt(towerFrom)).toBe(true);
    expect(sim.placeActiveCardAt(towerTo)).toBe(true);
    expect(sim.grid[towerFrom.y][towerFrom.x].tileId).toBe('meadow');
    expect(sim.grid[towerTo.y][towerTo.x].tileId).toBe('acorn_tower');
    expect(sim.grid[towerTo.y][towerTo.x].isOverchargedTonight).toBe(true);
    expect((sim as any).getFireRateMultiplier(towerTo)).toBeGreaterThanOrEqual(1 + RUN_SHIFT_FIRE_RATE_BONUS - 0.01);

    // 3. snuff_draw: extinguishes lit Lantern, draws up to 2 cards, grants +1 play
    const lanternPos = { x: sim.firePos.x, y: sim.firePos.y + 1 };
    const lt = sim.grid[lanternPos.y][lanternPos.x];
    lt.tileId = 'lantern';
    lt.placed = true;
    lt.isPutOut = false;
    lt.baseLightRadius = 2.5;
    (sim as any).recomputePathNetwork(true);
    const playsBeforeSnuff = sim.playsLeft;
    const handBeforeSnuff = sim.handCards.length;
    const snuffCard = makeActionCard('a_snuff', 'snuff_draw');
    sim.handCards[0] = snuffCard;
    sim.selectCard(snuffCard.uid);
    expect(sim.placeActiveCardAt(lanternPos)).toBe(true);
    expect(sim.grid[lanternPos.y][lanternPos.x].isPutOut).toBe(true);
    // Consumes 1 play and refunds +1 => net 0 change; removes 1 card and draws 2 => net +1 hand card.
    expect(sim.playsLeft).toBe(playsBeforeSnuff);
    expect(sim.handCards.length).toBe(handBeforeSnuff + 1);

    // 4. echo_tactic: requires lastTacticId, then replays it onto an active path tile
    const pathTile = sim.pathheads[0].tiles[0];
    const echoCard = makeActionCard('a_echo', 'echo_tactic');
    sim.handCards[0] = echoCard;
    sim.selectCard(echoCard.uid);
    expect(sim.lastTacticId).toBeNull();
    expect(sim.canPlaceCard(pathTile, echoCard).valid).toBe(false);
    // Play a tactic first on tile 1 (so tile 0 is free for echo).
    const baitTile = sim.pathheads[0].tiles[1];
    const baitCard = { uid: 't_bait_echo', kind: 'tactic' as const, tacticId: 'berry_bait' as const, name: 'Berry Bait', shortDesc: '', cost: 0, tileId: 'berry_patch' as const };
    sim.handCards[1] = baitCard;
    sim.selectCard(baitCard.uid);
    expect(sim.placeActiveCardAt(baitTile)).toBe(true);
    expect(sim.lastTacticId).toBe('berry_bait');
    sim.selectCard(echoCard.uid);
    expect(sim.placeActiveCardAt(pathTile)).toBe(true);
    expect(sim.tonightEffects.filter((ef) => ef.kind === 'berry_bait')).toHaveLength(2);
  });

  it('applies Keeper parity for Hare put-out Lantern relight and Otter bridge DPS/slow', () => {
    // Hare free move relights a put-out Lantern.
    const hare = new Sim(9003, 'hare');
    hare.pickRunRule('empty_path');
    const from = { x: hare.firePos.x + 1, y: hare.firePos.y };
    const to = { x: hare.firePos.x - 1, y: hare.firePos.y };
    hare.grid[from.y][from.x].tileId = 'lantern';
    hare.grid[from.y][from.x].placed = true;
    hare.grid[from.y][from.x].isPutOut = true;
    hare.grid[from.y][from.x].hp = 0;
    hare.grid[from.y][from.x].maxHp = 80;
    hare.grid[from.y][from.x].baseLightRadius = 2.5;
    hare.grid[to.y][to.x].tileId = 'meadow';
    hare.grid[to.y][to.x].terrain = 'village';
    hare.grid[to.y][to.x].isCliff = false;
    expect(hare.freeLanternMovesLeft).toBe(1);
    expect(hare.moveLantern(from, to)).toBe(true);
    expect(hare.freeLanternMovesLeft).toBe(0);
    expect(hare.grid[to.y][to.x].tileId).toBe('lantern');
    expect(hare.grid[to.y][to.x].isPutOut).toBe(false);
    expect(hare.grid[to.y][to.x].hp).toBe(80);
    expect(hare.grid[to.y][to.x].isConnectedToFire).toBe(true);

    // Otter bridge deals RUN_OTTER_BRIDGE_DPS and slows more than base bridge slow.
    const otter = new Sim(9003, 'otter');
    otter.pickRunRule('crossfire');
    const badger = new Sim(9003, 'badger');
    badger.pickRunRule('crossfire');
    const bPos = { x: 4, y: 6 };
    otter.grid[bPos.y][bPos.x].tileId = 'bridge';
    badger.grid[bPos.y][bPos.x].tileId = 'bridge';
    const eOtter = makeDummyEnemy('eo', 'weasel', bPos, 200);
    eOtter.path = [{ x: 4, y: 6 }, { x: 5, y: 6 }];
    const eBadger = makeDummyEnemy('eb', 'weasel', bPos, 200);
    eBadger.path = [{ x: 4, y: 6 }, { x: 5, y: 6 }];
    otter.enemies = [eOtter];
    badger.enemies = [eBadger];
    (otter as any).updateEnemies(0.5);
    (badger as any).updateEnemies(0.5);
    expect(200 - eOtter.hp).toBeCloseTo(RUN_OTTER_BRIDGE_DPS * 0.5, 2);
    expect(eOtter.pos.x).toBeLessThan(eBadger.pos.x);
    expect(RUN_BRIDGE_SPEED_MULT - RUN_OTTER_BRIDGE_EXTRA_SLOW).toBeLessThan(RUN_BRIDGE_SPEED_MULT);
  });

  it('spawns classic, sky, and siege boss arcs and makes flying bosses damage Fire instead of retreating', () => {
    const classicSeed = 7;
    const skySeed = 3;
    const siegeSeed = 1;
    expect(rollBossArc(classicSeed)).toBe('classic');
    expect(rollBossArc(skySeed)).toBe('sky');
    expect(rollBossArc(siegeSeed)).toBe('siege');

    const classic = new Sim(classicSeed, 'badger');
    classic.pickRunRule('empty_path');
    expect((classic as any).getWaveComposition(5).boss).toBe('stoat_boss');
    expect((classic as any).getWaveComposition(5).bossCount).toBe(1);
    expect((classic as any).getWaveComposition(9).boss).toBe('briarback_boss');

    const sky = new Sim(skySeed, 'badger');
    sky.pickRunRule('empty_path');
    expect((sky as any).getWaveComposition(5).boss).toBe('crow_boss');
    expect((sky as any).getWaveComposition(9).boss).toBe('gale_boss');
    // Both crow_boss and gale_boss must damage Fire instead of retreating on arrival.
    for (const kind of ['crow_boss', 'gale_boss'] as const) {
      sky.fireHp = 10;
      (sky as any).spawnEnemy({
        time: 0,
        kind,
        pathheadIndex: -1,
        edge: 'west',
        spawnPos: { x: sky.firePos.x, y: sky.firePos.y },
        path: [],
      });
      const boss = sky.enemies[sky.enemies.length - 1];
      expect(boss.isFlying).toBe(true);
      expect(boss.targetTile).toEqual(sky.firePos);
      boss.pathIndex = boss.path.length; // simulate reaching destination
      (sky as any).updateEnemies(0.05);
      expect(boss.isRetreating).toBe(false);
      expect(sky.fireHp).toBeLessThan(10);
    }

    const siege = new Sim(siegeSeed, 'badger');
    siege.pickRunRule('empty_path');
    expect((siege as any).getWaveComposition(5).boss).toBe('stoat_boss');
    expect((siege as any).getWaveComposition(5).bossCount).toBe(2);
    expect((siege as any).getWaveComposition(9).boss).toBe('brute_boss');
  });

  it('wakes th_3 on Day 7 on the third_path map (seed 705) and spawns raiders on it', () => {
    const sim = new Sim(705, 'badger');
    sim.pickRunRule('empty_path');
    expect(sim.mapArchetype).toBe('third_path');
    expect(sim.pathheads).toHaveLength(3);
    expect(sim.pathheads[2].id).toBe('th_3');
    expect(sim.pathheads[2].activatesOnDay).toBe(7);
    expect(sim.pathheads[2].active).toBe(false);

    (sim as any).beginDay(7);
    expect(sim.pathheads[2].active).toBe(true);
    const plan = (sim as any).buildWavePlan(7);
    const th3Group = plan.groups.find((g: any) => g.pathIndex === 2);
    expect(th3Group).toBeDefined();
    expect(th3Group.dormantUntilDay).toBeUndefined();
    const th3Count = Object.values(th3Group.enemyCounts as Record<string, number>).reduce((a, b) => a + b, 0);
    expect(th3Count).toBeGreaterThan(0);
  });

  it('advances past Day 9 Victory into Endless Nights with scaled HP', () => {
    const sim = new Sim(9003, 'badger');
    sim.pickRunRule('empty_path');
    sim.day = RUN_MAX_DAYS;
    sim.phase = 'NIGHT_PHASE';
    sim.enemies = [];
    (sim as any).pendingSpawns = [];
    (sim as any).resolveDawn();
    expect(sim.phase).toBe('VICTORY');

    expect(sim.startEndless()).toBe(true);
    expect(sim.isEndless).toBe(true);
    expect(sim.phase).toBe('DAY_PHASE');
    expect(sim.day).toBe(RUN_MAX_DAYS + 1);

    // Enemy HP scales past Day 9.
    (sim as any).spawnEnemy({
      time: 0,
      kind: 'weasel',
      pathheadIndex: 0,
      edge: 'west',
      spawnPos: sim.pathheads[0].tiles[0],
      path: [...sim.pathheads[0].tiles, sim.firePos],
    });
    const d10Hp = sim.enemies[0].maxHp;
    sim.enemies = [];
    sim.day = RUN_MAX_DAYS;
    (sim as any).spawnEnemy({
      time: 0,
      kind: 'weasel',
      pathheadIndex: 0,
      edge: 'west',
      spawnPos: sim.pathheads[0].tiles[0],
      path: [...sim.pathheads[0].tiles, sim.firePos],
    });
    const d9Hp = sim.enemies[0].maxHp;
    expect(d10Hp).toBeGreaterThan(d9Hp);

    // Completing Day 10 goes to DAWN_PHASE instead of ending in VICTORY.
    sim.day = RUN_MAX_DAYS + 1;
    sim.enemies = [];
    (sim as any).pendingSpawns = [];
    (sim as any).resolveDawn();
    expect(sim.phase).toBe('DAWN_PHASE');
    expect(sim.day).toBe(RUN_MAX_DAYS + 1);
  });

  it('blocks Buildings on Ancient Causeway tiles and grants a bonus free Path card on unused causeway steps', () => {
    const sim = new Sim(703, 'badger');
    sim.pickRunRule('empty_path');
    expect(sim.mapArchetype).toBe('ancient_causeway');

    // Find an empty isCauseway tile.
    let causewayPos: GridPos | null = null;
    for (let y = 0; y < GRID_SIZE && !causewayPos; y++) {
      for (let x = 0; x < GRID_SIZE && !causewayPos; x++) {
        const t = sim.grid[y][x];
        if (t.isCauseway && t.tileId === 'meadow' && !t.isCliff && t.terrain !== 'creek') {
          causewayPos = { x, y };
        }
      }
    }
    expect(causewayPos).not.toBeNull();

    // Buildings cannot be placed on isCauseway tiles, even when lit and affordable.
    sim.berries = 20;
    sim.grid[causewayPos!.y][causewayPos!.x].isConnectedToFire = true;
    const buildingCards = [
      { uid: 'cw_l', kind: 'lantern' as const, name: 'Lantern', shortDesc: '', tileId: 'lantern' as const },
      { uid: 'cw_a', kind: 'acorn' as const, name: 'Acorn Tower', shortDesc: '', tileId: 'acorn_tower' as const },
      { uid: 'cw_h', kind: 'hive' as const, name: 'Beehive', shortDesc: '', tileId: 'beehive' as const },
      { uid: 'cw_p', kind: 'patch' as const, name: 'Berry Patch', shortDesc: '', tileId: 'berry_patch' as const },
    ];
    for (const card of buildingCards) {
      expect(sim.canPlaceCard(causewayPos!, card).valid).toBe(false);
    }

    // Attach pathhead #1 tip adjacent to an unused isCauseway tile and extend onto it.
    const neighbor = CARDINAL_DIRS
      .map((d) => ({ x: causewayPos!.x + d.x, y: causewayPos!.y + d.y }))
      .find((p) => isInBounds(p.x, p.y) && !sim.grid[p.y][p.x].isCliff && sim.grid[p.y][p.x].terrain !== 'creek' && !sim.grid[p.y][p.x].isCauseway)!;
    expect(neighbor).toBeDefined();
    sim.grid[neighbor.y][neighbor.x].tileId = 'path';
    sim.pathheads[0].tiles = [neighbor, { ...sim.firePos }];

    const pathCard = sim.pathCard!;
    expect(pathCard.kind).toBe('path');
    sim.selectCard(pathCard.uid);
    expect(sim.canPlaceCard(causewayPos!, pathCard).valid).toBe(true);
    expect(sim.placeActiveCardAt(causewayPos!)).toBe(true);
    expect((sim as any).usedCausewayTiles.has(tileKey(causewayPos!.x, causewayPos!.y))).toBe(true);
    expect(sim.pathCard).not.toBeNull();
    expect(sim.pathCard?.kind).toBe('path');
    expect(sim.playsLeft).toBe(RUN_PLAYS_PER_DAY);
  });

  it('excludes thorn_orchard from draft choices under The Thorn Garden rule', () => {
    const sim = new Sim(9003, 'badger');
    sim.pickRunRule('thorn_garden');
    for (const day of [1, 3, 4, 5, 7]) {
      sim.day = day;
      for (let i = 0; i < 40; i++) {
        const choices = (sim as any).rollDraftChoices();
        for (const c of choices) {
          if (c.kind === 'card') {
            expect(c.specialId).not.toBe('thorn_orchard');
          }
        }
      }
    }
  });

  it('tracks non-overkill damage by source per night and formats rule buckets', () => {
    const sim = new Sim(9003, 'badger');
    sim.pickRunRule('last_light');
    const e = makeDummyEnemy('dm1', 'weasel', { x: sim.firePos.x, y: sim.firePos.y }, 10);
    sim.enemies = [e];
    (sim as any).damageEnemy(e, 25, 'rule');
    expect(e.hp).toBe(-15);

    const e2 = makeDummyEnemy('dm2', 'weasel', { x: sim.firePos.x, y: sim.firePos.y }, 100);
    sim.enemies = [e2];
    (sim as any).damageEnemy(e2, 40, 'towers');
    (sim as any).damageEnemy(e2, 20, 'hives');
    (sim as any).damageEnemy(e2, 15, 'tactics');

    // Split blast: Badger + Last Light attribute separately and clamp overkill to remaining hp.
    const pos = { x: sim.firePos.x + 1, y: sim.firePos.y };
    const tile = sim.grid[pos.y][pos.x];
    tile.tileId = 'lantern';
    tile.isPutOut = false;
    tile.hp = 10;
    const e3 = makeDummyEnemy('dm3', 'weasel', pos, RUN_LAST_LIGHT_BLAST_DAMAGE + 5);
    sim.enemies = [e3];
    (sim as any).putOutLanternAt(pos);

    sim.enemies = [];
    (sim as any).pendingSpawns = [];
    (sim as any).resolveDawn();
    const bySource = sim.dawnReport?.damageBySource;
    expect(bySource?.rule).toBe(10 + RUN_LAST_LIGHT_BLAST_DAMAGE);
    expect(bySource?.towers).toBe(40);
    expect(bySource?.hives).toBe(20);
    expect(bySource?.tactics).toBe(15);
    expect(bySource?.other).toBe(5);

    expect(formatDamageBreakdown(bySource, 'last_light', 3)).toEqual([
      { label: 'Last Light', amount: 10 + RUN_LAST_LIGHT_BLAST_DAMAGE },
      { label: 'Towers', amount: 60 },
      { label: 'Tactics', amount: 15 },
    ]);
    expect(formatDamageBreakdown({ towers: 80, hives: 30, tactics: 50 }, 'crossfire', 3)).toEqual([
      { label: 'Crossfire', amount: 80 },
      { label: 'Tactics', amount: 50 },
      { label: 'Beehives', amount: 30 },
    ]);
    expect(formatDamageBreakdown({ towers: 40, hives: 90, tactics: 50 }, 'great_swarm', 3)).toEqual([
      { label: 'Great Swarm', amount: 90 },
      { label: 'Tactics', amount: 50 },
      { label: 'Towers', amount: 40 },
    ]);

    // Per-night reset clears the tally when the next night starts.
    if (sim.draftChoices.length > 0) sim.skipDraft();
    expect(sim.continueFromDawn()).toBe(true);
    expect(sim.ringBell()).toBe(true);
    expect((sim as any).damageBySourceTonight).toEqual({});
  });
});
