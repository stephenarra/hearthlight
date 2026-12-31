import { describe, expect, it } from 'vitest';
import { BEEHIVE_RANGE, CARDINAL_DIRS, GRID_SIZE, isInBounds, tileKey } from './constants';
import {
  
  RUN_BURNING_ROAD_BASE_DPS,
  RUN_BURNING_ROAD_PER_TILE_DPS,
  RUN_EMPTY_PATH_BRAMBLE_DPS,
  RUN_GREAT_SWARM_DAMAGE_MULT,
  RUN_HAND_SIZE,
  RUN_LAST_LIGHT_BLAST_BERRIES,
  RUN_LAST_LIGHT_BLAST_DAMAGE,
  RUN_MAX_DAYS,
  RUN_PLAYS_PER_DAY,
  formatDamageBreakdown,
} from './rules';
import { Sim } from './sim';
import type { EnemyState, GridPos } from './types';
import { WEAVE_PATH_PER_DAY } from './weave';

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

describe('Roguelite redesign: opening rules, hand & early drafts', () => {
  it('gives a free Path card plus a 4-card hand with 2 plays', () => {
    const sim = new Sim(1);
    expect(sim.pathCard?.kind).toBe('path');
    expect(sim.handCards).toHaveLength(RUN_HAND_SIZE);
    expect(sim.playsLeft).toBe(RUN_PLAYS_PER_DAY);

    // Laying path costs no plays, however many tiles of it there are.
    for (let i = 0; i < WEAVE_PATH_PER_DAY; i++) {
      sim.selectCard(sim.pathCard!.uid);
      expect(sim.placeActiveCardAt(findValidPos(sim)!)).toBe(true);
    }
    expect(sim.pathCard).toBeNull();
    expect(sim.playsLeft).toBe(RUN_PLAYS_PER_DAY);

    // Lanterns go first, so the second play has lit ground.
    for (let i = 0; i < RUN_PLAYS_PER_DAY; i++) {
      const card = sim.handCards.find((c) => c.kind === 'lantern') ?? sim.handCards[0];
      sim.selectCard(card.uid);
      expect(sim.placeActiveCardAt(findValidPos(sim)!)).toBe(true);
    }
    expect(sim.playsLeft).toBe(0);
    expect(sim.handCards).toHaveLength(RUN_HAND_SIZE - RUN_PLAYS_PER_DAY);
    sim.selectCard(sim.handCards[0].uid);
    expect(findValidPos(sim)).toBeNull();
  });

  it('deals bramble DPS on empty dry tiles beside paths under The Empty Path and drops when built over', () => {
    const sim = new Sim(1);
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
    const sim = new Sim(9003);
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
    const sim = new Sim(9003);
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

  it('burns ground raiders along straight path runs under The Burning Road and stops at corners', () => {
    const sim = new Sim(1);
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

  it('lets a lit Beehive strike a lit raider across the connected light network under The Great Swarm', () => {
    const sim = new Sim(9003);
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

  it('advances past Day 9 Victory into Endless Nights with scaled HP', () => {
    const sim = new Sim(9003);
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

  it('excludes thorn_orchard from draft choices under The Thorn Garden rule', () => {
    const sim = new Sim(9003);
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
    const sim = new Sim(9003);
    sim.pickRunRule('last_light');
    const e = makeDummyEnemy('dm1', 'weasel', { x: sim.firePos.x, y: sim.firePos.y }, 10);
    sim.enemies = [e];
    (sim as any).damageEnemy(e, 25, 'rule');
    expect(e.hp).toBe(-15);

    const e2 = makeDummyEnemy('dm2', 'weasel', { x: sim.firePos.x, y: sim.firePos.y }, 100);
    sim.enemies = [e2];
    (sim as any).damageEnemy(e2, 40, 'towers');
    (sim as any).damageEnemy(e2, 20, 'hives');
    (sim as any).damageEnemy(e2, 15, 'traps');

    (sim as any).damageEnemy(e2, 5, 'other');

    // The Last Light blast counts as the rule's damage, clamped to the health left.
    const pos = { x: sim.firePos.x + 1, y: sim.firePos.y };
    const tile = sim.grid[pos.y][pos.x];
    tile.tileId = 'lantern';
    tile.isPutOut = false;
    tile.hp = 10;
    const e3 = makeDummyEnemy('dm3', 'weasel', pos, RUN_LAST_LIGHT_BLAST_DAMAGE - 5);
    sim.enemies = [e3];
    (sim as any).putOutLanternAt(pos);

    sim.enemies = [];
    (sim as any).pendingSpawns = [];
    (sim as any).resolveDawn();
    const bySource = sim.dawnReport?.damageBySource;
    expect(bySource?.rule).toBe(10 + RUN_LAST_LIGHT_BLAST_DAMAGE - 5);
    expect(bySource?.towers).toBe(40);
    expect(bySource?.hives).toBe(20);
    expect(bySource?.traps).toBe(15);
    expect(bySource?.other).toBe(5);

    expect(formatDamageBreakdown(bySource, 'last_light', 3)).toEqual([
      { label: 'Last Light', amount: 10 + RUN_LAST_LIGHT_BLAST_DAMAGE - 5 },
      { label: 'Towers', amount: 60 },
      { label: 'Traps', amount: 15 },
    ]);
    expect(formatDamageBreakdown({ towers: 80, hives: 30, traps: 50 }, 'crossfire', 3)).toEqual([
      { label: 'Crossfire', amount: 80 },
      { label: 'Traps', amount: 50 },
      { label: 'Beehives', amount: 30 },
    ]);
    expect(formatDamageBreakdown({ towers: 40, hives: 90, traps: 50 }, 'great_swarm', 3)).toEqual([
      { label: 'Great Swarm', amount: 90 },
      { label: 'Traps', amount: 50 },
      { label: 'Towers', amount: 40 },
    ]);

    // Per-night reset clears the tally when the next night starts.
    if (sim.draftChoices.length > 0) sim.skipDraft();
    expect(sim.continueFromDawn()).toBe(true);
    expect(sim.ringBell()).toBe(true);
    expect((sim as any).damageBySourceTonight).toEqual({});
  });
});
