import { describe, expect, it } from 'vitest';
import { CHARTER_EXCLUSIVE_BOON_IDS, COMBAT_STEP_SECONDS, ENEMY_SPECS } from './constants';
import { GameSim } from './sim';
import type { CharterId, EnemyState, SimEvent } from './types';

function start(seed = 9001, charter: CharterId = 'hearthwardens') {
  const sim = new GameSim(seed, 'berry-cards', { runDeckEnabled: false });
  sim.setCharter(charter);
  sim.startGame(seed);
  return sim;
}

function startQuietNight(sim: GameSim) {
  sim.wavePlan = { ...sim.wavePlan, weather: 'clear', groups: [], totalEnemies: 0 };
  expect(sim.ringDuskBell()).toBe(true);
}

function injectEnemy(sim: GameSim, details: Pick<EnemyState, 'kind' | 'pos'> & Partial<EnemyState>) {
  const spec = ENEMY_SPECS[details.kind];
  sim.enemies.push({
    id: 'test-enemy', path: [], pathIndex: 0, hp: spec.hp, maxHp: spec.hp,
    damage: spec.damage, moveSpeed: 0, attackCooldown: 0, attackInterval: spec.attackInterval,
    targetTile: { ...sim.hearthPos }, targetSquadId: null, slowTimer: 0, slowFactor: 0,
    facingAngle: 0, attackAnimTimer: 0, hitFlashTimer: 0, isFlying: spec.isFlying,
    knockbackTimer: 0, knockbackVel: { x: 0, y: 0 }, ...details,
  });
}

function leaveDawn(sim: GameSim) {
  const choice = sim.pendingBoonChoices[0];
  if (choice) expect(sim.pickBoon(choice)).toBe(true);
  expect(sim.continueFromDawn()).toBe(true);
}

describe('Wood review simulation fixes', () => {
  it('replays combat ticks, events, Hearth damage and victory across frame rates and speeds', () => {
    const play = (fps: number, speed: 1 | 2, slow = false) => {
      const sim = start();
      sim.maxDays = 2;
      const badger = sim.squads[0];
      sim.toggleReserve(badger.id);
      sim.setSpeedPreference(speed);
      const events: SimEvent[] = [];
      const nights = [];
      for (let day = 1; day <= 2; day++) {
        sim.ringDuskBell();
        if (slow) sim.toggleSlowMo();
        let spentPower = false;
        for (let frame = 0; frame < 400 * fps && sim.phase === 'NIGHT_PHASE'; frame++) {
          if (!spentPower && sim.nightTick === 80) {
            expect(sim.triggerSquadAbility(badger.id)).toBe(true);
            spentPower = true;
          }
          sim.step(1 / fps);
          events.push(...sim.drainEvents());
        }
        expect(spentPower).toBe(true);
        expect(sim.phase).not.toBe('NIGHT_PHASE');
        nights.push({ hp: sim.hearthHp, tick: sim.nightTick, report: sim.dawnReport, victoryPath: sim.victoryPath });
        if (sim.phase === 'DAWN_PHASE') leaveDawn(sim);
      }
      expect(sim.phase).toBe('VICTORY');
      expect(sim.victoryPath).toBe('hearthkeeper');
      return { events, nights };
    };

    const normal = play(60, 1);
    expect(play(60, 2)).toEqual(normal);
    expect(play(30, 1)).toEqual(normal);
    expect(play(10, 2)).toEqual(normal);
    expect(play(30, 1, true)).toEqual(normal);
  });

  it('keeps a reserved power ready for a manual cast and clears reserves on restart', () => {
    const sim = start();
    const badger = sim.squads[0];
    expect(sim.toggleReserve('missing')).toBe(false);
    expect(sim.toggleReserve(badger.id)).toBe(true);
    expect(sim.getSnapshot().reservedAbilityIds).toEqual([badger.id]);
    startQuietNight(sim);
    badger.hp = Math.round(badger.maxHp / 2);
    injectEnemy(sim, { kind: 'weasel', pos: { ...badger.pos }, hp: 500, damage: 0 });
    sim.step(0.4);
    expect(badger.abilityCooldownRemaining).toBe(0);
    expect(sim.triggerSquadAbility(badger.id)).toBe(true);
    expect(badger.abilityCooldownRemaining).toBeGreaterThan(0);
    expect(sim.getSnapshot().reservedAbilityIds).toEqual([badger.id]);
    sim.startGame(9001);
    expect(sim.getSnapshot().reservedAbilityIds).toEqual([]);
  });

  it('charges the same relight price from a Lantern card and individual repair', () => {
    for (const charter of ['hearthwardens', 'foragers'] as const) {
      const results = [true, false].map(useCard => {
        const sim = start(9001, charter);
        const post = sim.grid.flat().find(tile => tile.tileId === 'lantern_post')!;
        post.isSnuffed = true;
        post.hp = 0;
        const card = sim.hand.find(candidate => candidate.tileId === 'lantern_post')!;
        const cost = sim.getTileRepairCost(post.gridPos)!;
        expect(cost).toBeLessThanOrEqual(card.cost);
        sim.berries = cost - 1;
        expect(sim.getCardPlacement(post.gridPos, card).valid).toBe(false);
        expect(sim.repairTileAt(post.gridPos)).toBe(false);
        sim.berries = cost;
        sim.setHoveredTile(post.gridPos);
        sim.selectCard(card.uid);
        if (useCard) expect(sim.getCardPlacement(post.gridPos, card).valid).toBe(true);
        expect(useCard ? sim.placeCardAt(post.gridPos) : sim.repairTileAt(post.gridPos)).toBe(true);
        if (useCard) expect(sim.getSnapshot().hoveredTile).toBeNull();
        return { berries: sim.berries, post: { ...post }, events: sim.drainEvents() };
      });
      expect(results[0]).toEqual(results[1]);
    }
  });

  it('protects the first patch raid each night only for Berry Pickers', () => {
    for (const charter of ['hearthwardens', 'riverfolk', 'foragers', 'lampliters'] as const) {
      const sim = start(9001, charter);
      const patch = sim.grid.flat().find(tile => tile.tileId === 'berry_patch')!;
      sim.squads = [];
      const raid = () => {
        injectEnemy(sim, { kind: 'crow', pos: { ...patch.gridPos }, targetTile: { ...patch.gridPos }, raidExit: { x: 0, y: 0 } });
        sim.step(COMBAT_STEP_SECONDS);
        sim.enemies = [];
      };
      startQuietNight(sim);
      raid();
      expect(patch.wasDamagedThisNight).toBe(charter !== 'foragers');
      raid();
      expect(patch.wasDamagedThisNight).toBe(true);
      sim.step(COMBAT_STEP_SECONDS);
      expect(sim.dawnReport?.berryPatchesRaided).toBe(1);
      expect(patch.hp).toBe(patch.maxHp);
      leaveDawn(sim);
      startQuietNight(sim);
      raid();
      expect(patch.wasDamagedThisNight).toBe(charter !== 'foragers');
    }
  });

  it('regrows patches for free and forecasts clean-defense and patch income for the new night', () => {
    const sim = start();
    const patch = sim.grid.flat().find(tile => tile.tileId === 'berry_patch')!;
    const estimate = sim.getSnapshot().estimatedBerryIncome;
    startQuietNight(sim);
    sim.wavePlan = { ...sim.wavePlan, objective: 'harvest' };
    sim.squads = [];
    patch.hp -= 12;
    patch.wasDamagedThisNight = true;
    injectEnemy(sim, { kind: 'weasel', pos: { ...sim.hearthPos } });
    sim.step(COMBAT_STEP_SECONDS);

    expect(sim.dawnReport?.cleanDefenseBonus).toBe(0);
    expect(sim.dawnReport?.berryPatchesRaided).toBe(1);
    expect(sim.dawnReport?.berryPatchYield).toBe(0);
    expect(patch.hp).toBe(patch.maxHp);
    leaveDawn(sim);
    expect(sim.getSnapshot().estimatedBerryIncome).toBe(estimate);
    expect(patch.wasDamagedThisNight).toBe(false);
    patch.wasDamagedThisNight = true;
    patch.hp -= 12;
    expect(sim.getTileRepairCost(patch.gridPos)).toBeNull();
    expect(sim.countBrokenTiles()).toBe(0);
    expect(sim.repairTileAt(patch.gridPos)).toBe(false);
    expect(sim.repairAll()).toBe(false);
  });

  it('counts lines that broke before dawn and recognizes a post the Hares relit', () => {
    const sim = start();
    const post = sim.grid.flat().find(tile => tile.tileId === 'lantern_post' && tile.isConnectedToHearth)!;
    const hare = sim.squads.find(squad => squad.species === 'hare')!;
    startQuietNight(sim);
    sim.squads = [hare];
    sim.toggleReserve(hare.id);
    post.hp = 1;
    injectEnemy(sim, { kind: 'stoat', pos: { ...post.gridPos }, targetTile: { ...post.gridPos }, hp: 500 });
    sim.step(COMBAT_STEP_SECONDS);
    const breaks = sim.drainEvents().filter(event => event.type === 'TETHER_SNAPPED').length;
    expect(breaks).toBeGreaterThan(0);
    sim.step(3);
    expect(sim.tethers.every(tether => tether.isLit)).toBe(true);
    expect(sim.triggerSquadAbility(hare.id, post.gridPos)).toBe(true);
    sim.enemies = [];
    sim.step(COMBAT_STEP_SECONDS);
    expect(sim.dawnReport?.tethersSnapped).toBe(breaks);
    expect(sim.getSnapshot().nightSummary).toBe('The Hares relit a Lantern Post that held until dawn.');
  });

  it('reports the actual breach route and damage when the Hearth falls', () => {
    const sim = start();
    startQuietNight(sim);
    sim.squads = [];
    sim.hearthHp = 1;
    const path = [{ x: sim.hearthPos.x, y: 0 }, { x: sim.hearthPos.x, y: sim.hearthPos.y - 1 }];
    injectEnemy(sim, { kind: 'weasel', pos: { ...sim.hearthPos }, entryEdge: 'north', routeTaken: path });
    sim.step(COMBAT_STEP_SECONDS);
    expect(sim.phase).toBe('GAME_OVER');
    const snapshot = sim.getSnapshot();
    expect(snapshot.nightSummary).toBe('Raiders from the north dealt 1 damage to the Hearth.');
    expect(snapshot.nightHearthDamage).toBe(1);
    expect(snapshot.lastBreach).toEqual({ kind: 'weasel', edge: 'north', damage: 1, path: [...path, sim.hearthPos] });
  });

  it('forecasts the next night before offering useful charms', () => {
    for (const seed of [9001, 16920, 24839, 32758]) {
      const sim = start(seed);
      startQuietNight(sim);
      sim.step(COMBAT_STEP_SECONDS);
      const snapshot = sim.getSnapshot();
      expect(snapshot.nextWave?.day).toBe(2);
      expect(snapshot.pendingBoonChoices).toHaveLength(3);
      expect(new Set(snapshot.pendingBoonChoices).size).toBe(3);
      expect(snapshot.pendingBoonChoices.some(id => CHARTER_EXCLUSIVE_BOON_IDS.includes(id))).toBe(false);
      const crowsComing = snapshot.nextWave?.groups.some(group => (group.enemyCounts.crow ?? 0) > 0);
      if (!crowsComing) {
        expect(snapshot.pendingBoonChoices).not.toContain('crows_tithe');
        expect(snapshot.pendingBoonChoices).not.toContain('briar_apiaries');
      }
      expect(snapshot.pendingBoonChoices.some(id => id === 'hearth_embers' || id === 'wayfarers_bell' || id === 'braided_wick')).toBe(true);
      leaveDawn(sim);
      expect(sim.wavePlan).toEqual(snapshot.nextWave);
    }
  });

  it.each(['hearthkeeper', 'illumination'] as const)('settles %s victory through the normal morning before Endless', path => {
    const sim = start();
    if (path === 'hearthkeeper') sim.maxDays = 1;
    startQuietNight(sim);
    if (path === 'illumination') {
      sim.illuminationStreak = sim.getSnapshot().illuminationGoal - 1;
      for (const landmark of sim.landmarks) landmark.isLit = true;
    }
    const squad = sim.squads[0];
    squad.hp = 0;
    squad.isKnockedOut = true;
    squad.abilityCooldownRemaining = 5;
    const before = sim.berries;
    sim.step(COMBAT_STEP_SECONDS);
    expect(sim.phase).toBe('VICTORY');
    expect(sim.victoryPath).toBe(path);
    expect(sim.dawnReport?.recoveredSquads).toContain(squad.name);
    expect(sim.berries).toBe(before + sim.dawnReport!.totalBerriesEarned);
    expect(squad.hp).toBeGreaterThan(0);
    expect(squad.abilityCooldownRemaining).toBe(0);
    const payout = sim.berries;
    expect(sim.continueEndless()).toBe(true);
    expect(sim.phase).toBe('DAY_PHASE');
    expect(sim.day).toBe(2);
    expect(sim.berries).toBe(payout);
    expect(sim.pendingBoonChoices).toEqual([]);
    startQuietNight(sim);
    sim.squads = [];
    sim.hearthHp = 1;
    injectEnemy(sim, { kind: 'weasel', pos: { ...sim.hearthPos } });
    sim.step(COMBAT_STEP_SECONDS);
    expect(sim.phase).toBe('GAME_OVER');
    expect(sim.getSnapshot().campaignVictoryPath).toBe(path);
  });

  it('restores RNG streams for the same future draws', () => {
    const sim = new GameSim(9001);
    sim.startGame(9001, 100);
    const state = sim.getRngState();
    expect(sim.rerollHand()).toBe(true);
    const draw = sim.hand.map(card => card.tileId);
    expect(sim.getRngState()).not.toEqual(state);
    sim.setRngState(state);
    expect(sim.rerollHand()).toBe(true);
    expect(sim.hand.map(card => card.tileId)).toEqual(draw);
  });
});
