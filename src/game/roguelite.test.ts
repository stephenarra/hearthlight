import { describe, expect, it } from 'vitest';
import { CARDINAL_DIRS, GRID_SIZE, isInBounds, tileKey } from './constants';
import {
  RUN_BUILD_COST,
  RUN_DRAFT_DAYS,
  RUN_EMPTY_PATH_BRAMBLE_DPS,
  RUN_HAND_SIZE,
  RUN_LAST_LIGHT_BLAST_BERRIES,
  RUN_LAST_LIGHT_BLAST_DAMAGE,
  RUN_PLAYS_PER_DAY,
  RUN_RULE_IDS,
  getCardBerryCost,
  getExtraPlayCost,
} from './rules';
import { Sim } from './sim';
import type { EnemyState, GridPos } from './types';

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
    expect(sim.runRuleChoices).toEqual(RUN_RULE_IDS);
    expect(sim.ringBell()).toBe(false);
    expect(findValidPos(sim)).toBeNull();

    expect(sim.pickRunRule('empty_path')).toBe(true);
    expect(sim.runRule).toBe('empty_path');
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
    expect(sim.playMode).toBe('build');
    expect(findValidPos(sim)).toBeNull();

    // Free Tactic card costs 0 berries and plays directly onto an active path tile!
    const baitCard = { uid: 't_bait', kind: 'tactic' as const, tacticId: 'berry_bait' as const, name: 'Berry Bait', shortDesc: '', cost: 0, tileId: 'berry_patch' as const };
    expect(getCardBerryCost(baitCard)).toBe(0);
    sim.handCards[0] = baitCard;
    sim.selectCard(baitCard.uid);
    expect(sim.playMode).toBe('tonight');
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
});
