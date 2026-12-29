import { describe, expect, it } from 'vitest';
import { BERRY_CARD_COSTS, BERRY_TRAINING_COST, ENEMY_SPECS, GRID_SIZE, HEARTH_POS, SPECIAL_CARD_PILLAR, SPECIAL_CARD_SPECS, TILE_SPECS } from './constants';
import { GameSim } from './sim';
import { canPlaceTile } from './pathfinding';
import type { EnemyState, SpecialCardId, TileCard } from './types';

function start(seed = 1234, rules: ConstructorParameters<typeof GameSim>[2] = {}): GameSim {
  const sim = new GameSim(seed, 'berry-cards', { frontierMode: false, runDeckEnabled: false, squadUpgradesInDeck: true, runModifiersEnabled: false, ...rules });
  sim.startGame(seed);
  return sim;
}
function make(sim: GameSim, id: SpecialCardId): TileCard {
  return (sim as unknown as { makeSpecialCard: (id: SpecialCardId) => TileCard }).makeSpecialCard(id);
}
function draw(sim: GameSim): TileCard[] { return (sim as unknown as { drawHand: (n: number) => TileCard[] }).drawHand(4); }
function dawn(sim: GameSim): void { (sim as unknown as { enterDawnPhase: () => void }).enterDawnPhase(); }

describe('special card choices and effects', () => {
  it('offers one new card per pillar after nights two and five, blocking dawn until picked', () => {
    const sim = start(); sim.day = 2; dawn(sim);
    expect(sim.pendingSpecialChoices).toHaveLength(3);
    expect(new Set(sim.pendingSpecialChoices.map(id => SPECIAL_CARD_PILLAR[id]))).toEqual(new Set(['light', 'defense', 'harvest']));
    const first = sim.pendingSpecialChoices[0];
    expect(sim.continueFromDawn()).toBe(false);
    expect(sim.pickSpecialCard(first)).toBe(true);
    expect(sim.pickSpecialCard(first)).toBe(false);
    expect(sim.continueFromDawn()).toBe(true);
    expect(sim.hand.some(card => card.specialCardId === first)).toBe(true);
    sim.day = 5; dawn(sim);
    expect(sim.pendingSpecialChoices).toHaveLength(3);
    expect(sim.pendingSpecialChoices).not.toContain(first);
    expect(new Set(sim.pendingSpecialChoices.map(id => SPECIAL_CARD_PILLAR[id]))).toEqual(new Set(['light', 'defense', 'harvest']));
  });
  it('draws unlocked specials deterministically while limiting lantern droughts', () => {
    const a = start(), b = start();
    a.unlockedSpecialCards = ['riverside_patch']; b.unlockedSpecialCards = ['riverside_patch'];
    let specialDraws = 0, dry = 0;
    for (let i = 0; i < 60; i++) {
      const hand = draw(a), mirror = draw(b);
      expect(hand.map(c => c.specialCardId ?? c.tileId)).toEqual(mirror.map(c => c.specialCardId ?? c.tileId));
      specialDraws += hand.filter(c => c.specialCardId === 'riverside_patch').length;
      dry = hand.some(c => c.tileId === 'lantern_post') ? 0 : dry + 1;
      expect(dry).toBeLessThanOrEqual(2);
    }
    expect(specialDraws).toBeGreaterThan(0);
  });
  it('places a beacon with its extended light and charges its printed cost', () => {
    const sim = start(); const card = make(sim, 'beacon_lantern'); sim.hand = [card];
    let target: { x: number; y: number } | undefined;
    for (let y = 0; y < GRID_SIZE && !target; y++) for (let x = 0; x < GRID_SIZE; x++) if (canPlaceTile(sim.grid, { x, y }, card.tileId).valid) { target = { x, y }; break; }
    const before = sim.berries; sim.selectCard(card.uid);
    expect(sim.placeCardAt(target!)).toBe(true);
    const tile = sim.grid[target!.y][target!.x];
    expect(tile.specialCardId).toBe('beacon_lantern');
    expect(tile.baseLightRadius).toBeCloseTo(TILE_SPECS.lantern_post.baseLightRadius + 0.7);
    expect(sim.berries).toBe(before - SPECIAL_CARD_SPECS.beacon_lantern.cost);
  });
  it('previews the beacon’s extended landmark coverage', () => {
    const sim = start();
    const landmark = sim.landmarks[0];
    landmark.gridPos = { x: HEARTH_POS.x + 3, y: HEARTH_POS.y + 1 };
    landmark.isLit = false;
    sim.landmarks = [landmark];
    const position = { x: HEARTH_POS.x, y: HEARTH_POS.y + 1 };
    expect(sim.getPreviewLinks(position, 'lantern_post').wouldLightLandmarks).not.toContain(landmark.name);
    expect(sim.getPreviewLinks(position, 'lantern_post', 'beacon_lantern').wouldLightLandmarks).toContain(landmark.name);
  });
  it('adds riverside income only when the patch is lit, safe and irrigated', () => {
    const payout = (special: boolean, lit: boolean, irrigated: boolean, damaged: boolean) => {
      const sim = start(); sim.day = 1;
      const tile = sim.grid[HEARTH_POS.y][HEARTH_POS.x + 1];
      tile.tileId = 'berry_patch'; tile.placed = true; tile.specialCardId = special ? 'riverside_patch' : undefined;
      tile.isConnectedToHearth = lit; tile.wasDamagedThisNight = damaged;
      // Place the synthetic patch well outside personal light if testing darkness.
      if (!lit) { tile.gridPos = { x: 0, y: 0 }; sim.squads.forEach(s => { s.pos = { x: 5, y: 5 }; }); }
      const neighbor = sim.grid[HEARTH_POS.y][HEARTH_POS.x + 2];
      neighbor.terrain = irrigated ? 'creek' : 'wilderness';
      neighbor.tileId = 'empty';
      // Clear other cardinal water sources for an isolated comparison.
      for (const [dx,dy] of [[-1,0],[0,1],[0,-1]] as const) {
        const adj = sim.grid[HEARTH_POS.y + dy][HEARTH_POS.x + 1 + dx];
        adj.terrain = 'village';
        if (adj.tileId === 'bridge') adj.tileId = 'empty';
      }
      dawn(sim); return sim.dawnReport!.berryPatchYield;
    };
    expect(payout(true, true, true, false) - payout(false, true, true, false)).toBe(2);
    expect(payout(true, true, false, false) - payout(false, true, false, false)).toBe(0);
    expect(payout(true, true, true, true) - payout(false, true, true, true)).toBe(0);
    expect(payout(true, false, true, false) - payout(false, false, true, false)).toBe(0);
  });
  it('boosts a lookout belfry only with an awake nearby animal', () => {
    const damage = (special: boolean, nearby: boolean) => {
      const sim = start(); const pos = { x: HEARTH_POS.x + 1, y: HEARTH_POS.y };
      const tile = sim.grid[pos.y][pos.x]; tile.tileId = 'squirrel_belfry'; tile.fireCooldown = 0;
      tile.specialCardId = special ? 'lookout_belfry' : undefined;
      sim.squads.forEach(s => { s.pos = nearby ? { ...pos } : { x: 0, y: 0 }; });
      const enemy: EnemyState = { id: 'test', kind: 'weasel', pos: { ...pos }, path: [], pathIndex: 0, hp: 1000, maxHp: 1000, damage: 1, moveSpeed: 1, attackCooldown: 0, attackInterval: 1, targetTile: null, targetSquadId: null, slowTimer: 0, slowFactor: 0, facingAngle: 0, attackAnimTimer: 0, hitFlashTimer: 0, isFlying: false, knockbackTimer: 0, knockbackVel: { x: 0, y: 0 } };
      sim.enemies = [enemy]; (sim as unknown as { stepTowers: (dt: number) => void }).stepTowers(0.05);
      return sim.projectiles[0].damage;
    };
    expect(damage(true, true)).toBe(Math.round(damage(false, true) * 1.5));
    expect(damage(true, false)).toBe(damage(false, false));
  });

  it('emits distinct sting kinds for watchfire_post, bramble_patch, and briar_hive with 30% slow', () => {
    const makeEnemy = (id: string, kind: 'weasel' | 'crow', pos: { x: number; y: number }): EnemyState => ({
      id, kind, pos: { ...pos }, path: [], pathIndex: 0, hp: 500, maxHp: 500, damage: 1, moveSpeed: 1,
      attackCooldown: 0, attackInterval: 1, targetTile: null, targetSquadId: null, slowTimer: 0, slowFactor: 0,
      facingAngle: 0, attackAnimTimer: 0, hitFlashTimer: 0, isFlying: kind === 'crow',
      knockbackTimer: 0, knockbackVel: { x: 0, y: 0 },
    });

    const sim = start();
    const watchPos = { x: HEARTH_POS.x + 1, y: HEARTH_POS.y };
    const bramblePos = { x: HEARTH_POS.x - 1, y: HEARTH_POS.y };
    const briarPos = { x: HEARTH_POS.x, y: HEARTH_POS.y + 1 };

    const watchTile = sim.grid[watchPos.y][watchPos.x];
    watchTile.tileId = 'lantern_post'; watchTile.specialCardId = 'watchfire_post'; watchTile.fireCooldown = 0; watchTile.isConnectedToHearth = true;
    const brambleTile = sim.grid[bramblePos.y][bramblePos.x];
    brambleTile.tileId = 'berry_patch'; brambleTile.specialCardId = 'bramble_patch'; brambleTile.fireCooldown = 0; brambleTile.isConnectedToHearth = true;
    const briarTile = sim.grid[briarPos.y][briarPos.x];
    briarTile.tileId = 'bee_hive'; briarTile.specialCardId = 'briar_hive'; briarTile.fireCooldown = 0; briarTile.isConnectedToHearth = true;

    const briarTarget = makeEnemy('briar-target', 'weasel', { x: briarPos.x, y: briarPos.y + 1 });
    sim.enemies = [
      makeEnemy('watch-target', 'weasel', watchPos),
      makeEnemy('bramble-target', 'crow', bramblePos),
      briarTarget,
    ];

    sim.drainEvents();
    (sim as unknown as { stepTowers: (dt: number) => void }).stepTowers(0.05);
    const stings = sim.drainEvents().filter(e => e.type === 'APIARY_STING');
    expect(new Set(stings.map(e => e.kind))).toEqual(new Set(['briar', 'ember', 'thorn']));
    expect(briarTarget.slowFactor).toBeCloseTo(0.3);
    expect(briarTarget.slowTimer).toBeCloseTo(2.0);
  });

  it('applies run modifier rules deterministically for all four modifiers', () => {
    // crow_season: crows from Day 1, +1 berry per crow kill
    const crowSim = start(1234, { runModifiersEnabled: true, forcedRunModifier: 'crow_season' });
    expect(crowSim.getSnapshot().runModifier).toBe('crow_season');
    expect(crowSim.wavePlan.groups.reduce((s, g) => s + (g.enemyCounts.crow ?? 0), 0)).toBeGreaterThanOrEqual(1);
    const crowEnemy: EnemyState = {
      id: 'c1', kind: 'crow', pos: { ...HEARTH_POS }, path: [], pathIndex: 0, hp: 10, maxHp: 10, damage: 1,
      moveSpeed: 1, attackCooldown: 0, attackInterval: 1, targetTile: null, targetSquadId: null, slowTimer: 0,
      slowFactor: 0, facingAngle: 0, attackAnimTimer: 0, hitFlashTimer: 0, isFlying: true,
      knockbackTimer: 0, knockbackVel: { x: 0, y: 0 },
    };
    crowSim.enemies = [crowEnemy];
    const berriesBefore = crowSim.berries;
    (crowSim as unknown as { damageEnemy: (e: EnemyState, amt: number) => void }).damageEnemy(crowEnemy, 10);
    expect(crowSim.berries).toBe(berriesBefore + 1);

    // long_nights: light radius -15%, lantern & light-pillar specials -1 berry (min 2)
    const nightSim = start(1234, { runModifiersEnabled: true, forcedRunModifier: 'long_nights' });
    expect((nightSim as unknown as { getLightRadiusMultiplier: () => number }).getLightRadiusMultiplier()).toBeCloseTo(0.85);
    expect(nightSim.getSnapshot().specialCardCosts.beacon_lantern).toBe(SPECIAL_CARD_SPECS.beacon_lantern.cost - 1);
    expect(nightSim.getSnapshot().specialCardCosts.watchfire_post).toBe(SPECIAL_CARD_SPECS.watchfire_post.cost - 1);
    expect(nightSim.getSnapshot().specialCardCosts.briar_hive).toBe(SPECIAL_CARD_SPECS.briar_hive.cost);
    expect((nightSim as unknown as { makeCard: (k: 'lantern_post') => TileCard }).makeCard('lantern_post').cost)
      .toBe(Math.max(2, BERRY_CARD_COSTS.lantern_post - 1));

    // wild_harvest: base towers +1 berry, irrigated berry patch +1 extra dawn berry
    const harvestSim = start(1234, { runModifiersEnabled: true, forcedRunModifier: 'wild_harvest' });
    const baseHarvestSim = start(1234, { runModifiersEnabled: false });
    expect((harvestSim as unknown as { makeCard: (k: 'squirrel_belfry') => TileCard }).makeCard('squirrel_belfry').cost)
      .toBe(BERRY_CARD_COSTS.squirrel_belfry + 1);
    expect((harvestSim as unknown as { makeCard: (k: 'bee_hive') => TileCard }).makeCard('bee_hive').cost)
      .toBe(BERRY_CARD_COSTS.bee_hive + 1);
    for (const s of [harvestSim, baseHarvestSim]) {
      const patch = s.grid[HEARTH_POS.y][HEARTH_POS.x + 1];
      patch.tileId = 'berry_patch'; patch.placed = true; patch.isConnectedToHearth = true;
      s.grid[HEARTH_POS.y][HEARTH_POS.x + 2].terrain = 'creek';
      s.grid[HEARTH_POS.y][HEARTH_POS.x + 2].tileId = 'empty';
      dawn(s);
    }
    const irrigatedCount = baseHarvestSim.dawnReport!.irrigatedBerryBonus;
    expect(irrigatedCount).toBeGreaterThanOrEqual(1);
    expect(harvestSim.dawnReport!.irrigatedBerryBonus).toBe(irrigatedCount * 2);

    // trail_pack: ground raiders +15% HP, training -1 berry (min 2)
    const trailSim = start(1234, { runModifiersEnabled: true, forcedRunModifier: 'trail_pack' });
    expect(trailSim.getTrainingCost(1)).toBe(Math.max(2, BERRY_TRAINING_COST - 1));
    (trailSim as unknown as { spawnEnemy: (k: 'weasel' | 'crow', p: { x: number; y: number }) => void }).spawnEnemy('weasel', { x: 0, y: 0 });
    (trailSim as unknown as { spawnEnemy: (k: 'weasel' | 'crow', p: { x: number; y: number }) => void }).spawnEnemy('crow', { x: 0, y: 0 });
    const weasel = trailSim.enemies.find(e => e.kind === 'weasel')!;
    const crow = trailSim.enemies.find(e => e.kind === 'crow')!;
    expect(weasel.maxHp).toBe(Math.round(ENEMY_SPECS.weasel.hp * 1.08));
    expect(crow.maxHp).toBe(ENEMY_SPECS.crow.hp);
  });
});
