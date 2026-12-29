import { describe, expect, it } from 'vitest';
import { BERRY_CARD_COSTS, BERRY_TRAINING_COST, GENEROUS_STARTING_BERRIES, GRID_SIZE, HEARTH_POS, STARTING_BERRIES, TILE_SPECS } from './constants';
import { GameSim } from './sim';
import { previewPlacementLinks, recomputeNetwork } from './network';
import { canPlaceTile } from './pathfinding';
import { getWaveRoutes, recomputeWavePreviews } from './waves';
import type { TileCard } from './types';

function start(): GameSim {
  const sim = new GameSim(1234, 'berry-cards');
  sim.startGame(1234);
  return sim;
}

describe('playable berry cards', () => {
  it('updates the first crow target and forecast path when a berry patch is built', () => {
    const sim = start();
    for (const tile of sim.grid.flat()) {
      if (tile.tileId === 'berry_patch') tile.wasDamagedThisNight = true;
    }
    const [firstGroup] = sim.wavePlan.groups;
    sim.wavePlan = recomputeWavePreviews({
      ...sim.wavePlan,
      totalEnemies: 1,
      groups: [{ ...firstGroup, enemyCounts: { crow: 1 } }],
    }, sim.grid, sim.landmarks);
    expect(sim.wavePlan.groups[0].previewTargets.crow).toEqual(HEARTH_POS);
    const card: TileCard = { uid: 'patch', tileId: 'berry_patch', name: 'Berry Patch', shortDesc: '', cost: BERRY_CARD_COSTS.berry_patch };
    sim.hand = [card];
    const pos = sim.grid.flat().find(t => sim.getCardPlacement(t.gridPos, card).valid)!.gridPos;
    sim.selectCard(card.uid);
    expect(sim.placeCardAt(pos)).toBe(true);
    const [route] = getWaveRoutes(sim.getSnapshot().wavePlan);
    expect(route.priority).toBe('berry');
    expect(route.path.at(-1)).toEqual(pos);
    expect(sim.getTowerWaveForecast('bee_hive', pos).routes).toContainEqual(route);
  });
  it('replays the same opening with only the starting budget changed', () => {
    const sim = new GameSim(1234, 'berry-cards');
    sim.setCharter('riverfolk');
    sim.setSeasonTheme('frost');
    sim.startGame();
    const original = sim.getSnapshot();
    const originalGrid = structuredClone(sim.grid);
    expect(original.berries).toBe(STARTING_BERRIES);
    if (original.deckUpgradeCard) {
      expect(sim.upgradeSquad(sim.squads[0].id, original.deckUpgradeCard)).toBe(true);
    }

    sim.replay(GENEROUS_STARTING_BERRIES);
    const replay = sim.getSnapshot();
    expect(sim.grid).toEqual(originalGrid);
    expect(replay.hand.map(card => card.tileId)).toEqual(original.hand.map(card => card.tileId));
    expect(replay.wavePlan).toEqual(original.wavePlan);
    expect(replay.seed).toBe(original.seed);
    expect(replay.charterId).toBe(original.charterId);
    expect(replay.seasonTheme).toBe(original.seasonTheme);
    expect(replay.berries).toBe(GENEROUS_STARTING_BERRIES);
    sim.berries = 0;
    sim.replay();
    expect(sim.berries).toBe(GENEROUS_STARTING_BERRIES);
    sim.startGame(4567);
    expect(sim.berries).toBe(STARTING_BERRIES);
  });
  it('prices drawn cards and allows more than two affordable plays in legacy deck mode', () => {
    const sim = new GameSim(9001, 'berry-cards', { frontierMode: false, runDeckEnabled: false, squadUpgradesInDeck: true, runModifiersEnabled: false });
    sim.startGame(9001);
    expect(sim.hand.every(card => card.cost === BERRY_CARD_COSTS[card.tileId])).toBe(true);
    const cards: TileCard[] = Array.from({ length: 3 }, (_, i) => ({ uid: `path-${i}`, tileId: 'cobble_path', name: 'Path', shortDesc: '', cost: BERRY_CARD_COSTS.cobble_path }));
    sim.hand = cards;
    const before = sim.berries;
    for (const card of [...cards]) {
      let target: { x: number; y: number } | undefined;
      for (let y = 0; y < GRID_SIZE && !target; y++) for (let x = 0; x < GRID_SIZE; x++) {
        if (canPlaceTile(sim.grid, { x, y }, card.tileId).valid) { target = { x, y }; break; }
      }
      expect(target).toBeDefined();
      sim.selectCard(card.uid);
      expect(sim.placeCardAt(target!)).toBe(true);
    }
    expect(sim.berries).toBe(before - 3);
    expect(sim.hand).toHaveLength(0);
  });
  it('rejects unaffordable cards without consuming them or berries', () => {
    const sim = start();
    const card = sim.hand[0];
    sim.berries = 0;
    sim.selectCard(card.uid);
    expect(sim.placeCardAt({ x: 0, y: 0 })).toBe(false);
    expect(sim.berries).toBe(0);
    expect(sim.hand.some(c => c.uid === card.uid)).toBe(true);
    expect(sim.getCardPlacement({ x: 0, y: 0 }, card).reason).toBe('Not enough berries');
  });
  it('spends one daily training card, restores it at dawn, and carries berries', () => {
    const sim = new GameSim(9001, 'berry-cards', { trainingEnabled: true, squadUpgradeCards: false, squadUpgradeScaling: 'multiplicative' });
    sim.startGame(9001);
    const squad = sim.squads[0];
    const before = sim.berries;
    const preview = sim.getSnapshot().squadTrainingPreviews[squad.id];
    expect(sim.upgradeSquad(squad.id)).toBe(true);
    expect(squad.hp).toBe(preview.maxHp);
    expect(squad.damage).toBe(preview.damage);
    expect(sim.berries).toBe(before - BERRY_TRAINING_COST);
    expect(sim.upgradeSquad(squad.id)).toBe(false);
    expect(sim.getSnapshot().trainingAvailable).toBe(false);
    sim.phase = 'DAWN_PHASE'; sim.pendingBoonChoices = [];
    expect(sim.continueFromDawn()).toBe(true);
    expect(sim.berries).toBe(before - BERRY_TRAINING_COST);
    expect(sim.getSnapshot().trainingAvailable).toBe(true);
    expect(sim.upgradeSquad(squad.id)).toBe(true);
    expect(sim.berries).toBe(before - BERRY_TRAINING_COST - (BERRY_TRAINING_COST + 1));
  });
  it('allows one Feast per day in feast mode and resets it at dawn', () => {
    const sim = new GameSim(9001, 'berry-cards', { harvestWinMode: 'feast' });
    sim.startGame(9001);
    sim.berries = 90;
    expect(sim.offerFeastBerries()).toBe(true);
    expect(sim.offerFeastBerries()).toBe(false);
    expect(sim.getSnapshot().feastAvailable).toBe(false);
    sim.phase = 'DAWN_PHASE'; sim.pendingBoonChoices = [];
    expect(sim.continueFromDawn()).toBe(true);
    expect(sim.getSnapshot().feastAvailable).toBe(true);
    expect(sim.offerFeastBerries()).toBe(true);
  });
  it('deals distinct building types in the day-1 opening hand', () => {
    for (const seed of [1482344477, 9001, 1234, 50001]) {
      const sim = new GameSim(seed, 'berry-cards', { runDeckEnabled: false });
      sim.startGame(seed);
      const kinds = sim.hand.map(card => card.tileId);
      expect(new Set(kinds).size).toBe(kinds.length);
      expect(kinds.filter(kind => kind === 'lantern_post')).toHaveLength(1);
    }
  });
  it('applies unified High Ground range/damage to Squirrels and Guard/Crew bonuses to all squads', () => {
    const sim = start();
    const squirrel = sim.squads.find(s => s.species === 'squirrel') ?? (() => {
      sim.setCharter('riverfolk');
      sim.startGame(9001);
      return sim.squads.find(s => s.species === 'squirrel')!;
    })();
    expect(squirrel.range).toBe(2.0);
    // Flat tile vs elevated ridge
    const flatTile = sim.grid[5][5];
    flatTile.elevation = 0.12;
    squirrel.currentTile = { x: 5, y: 5 };
    squirrel.pos = { x: 5, y: 5 };
    expect((sim as unknown as { getSquadEffectiveRange: (s: typeof squirrel) => number }).getSquadEffectiveRange(squirrel)).toBeCloseTo(2.0);
    flatTile.elevation = 0.28;
    expect((sim as unknown as { getSquadEffectiveRange: (s: typeof squirrel) => number }).getSquadEffectiveRange(squirrel)).toBeCloseTo(3.0);

    // Awake squad within 1.5 tiles crews a Tier-1 tower (+30% speed)
    const towerPos = { x: 4, y: 5 };
    const mult = (sim as unknown as { getTowerBuffMultiplier: (p: { x: number; y: number }) => number }).getTowerBuffMultiplier(towerPos);
    expect(mult).toBeCloseTo(1.3);
    squirrel.pos = { x: 0, y: 0 };
    sim.squads.forEach(s => { s.pos = { x: 0, y: 0 }; });
    const uncrewed = (sim as unknown as { getTowerBuffMultiplier: (p: { x: number; y: number }) => number }).getTowerBuffMultiplier(towerPos);
    expect(uncrewed).toBe(1.0);
  });

  it('defaults berry-cards mode to Lantern Frontier with a reusable palette and per-tile repair', () => {
    const sim = new GameSim(9001, 'berry-cards', { runDeckEnabled: false, buildingUpgradesEnabled: true, trainingEnabled: true });
    sim.setCharter('riverfolk');
    sim.startGame(9001);
    const snap = sim.getSnapshot();
    expect(snap.frontierMode).toBe(true);
    expect(snap.squadUpgradesInDeck).toBe(false);
    expect(snap.splitUpgrades).toBe(false);
    expect(snap.squadUpgradesRepeatable).toBe(true);
    expect(snap.hand.map(c => c.tileId)).toEqual(['lantern_post', 'squirrel_belfry', 'bee_hive', 'berry_patch']);
    expect(snap.armorDamageReductionPercent).toBe(25);
    expect(snap.armorThornsDamage).toBe(8);
    expect(snap.illuminationGoal).toBe(4);
    expect(snap.repairCostPerTile).toBe(3);

    // Fire Guards (long_ember) reduce repair cost by 1 berry per tile
    const fg = start();
    expect(fg.getRepairCostPerTile()).toBe(2);

    // Can build on any valid connected dry tile, keep palette button, and upgrade to Tier 2
    const towerCard = sim.hand.find(c => c.tileId === 'squirrel_belfry')!;
    const targetTile = sim.grid.flat().find(t => t.tileId === 'empty' && t.terrain !== 'creek' && !t.isCliff && !t.landmarkId && canPlaceTile(sim.grid, t.gridPos, 'squirrel_belfry', true).valid)!;
    sim.berries = 20;
    sim.selectCard(towerCard.uid);
    expect(sim.placeCardAt(targetTile.gridPos)).toBe(true);
    expect(sim.hand.some(c => c.tileId === 'squirrel_belfry')).toBe(true);
    expect(sim.upgradeBuildingAt(targetTile.gridPos)).toBe(true);
    expect(targetTile.tier).toBe(2);
    expect(targetTile.specialCardId).toBeUndefined();

    // Per-tile repair scales with broken tile count and supports fixing one tile
    const starterLantern = sim.grid.flat().find(t => t.tileId === 'lantern_post')!;
    const lanternCard = sim.hand.find(c => c.tileId === 'lantern_post')!;
    const nextLantern = sim.grid.flat().find(tile => sim.getCardPlacement(tile.gridPos, lanternCard).valid)!;
    sim.selectCard(lanternCard.uid);
    expect(sim.placeCardAt(nextLantern.gridPos)).toBe(true);
    nextLantern.isSnuffed = true;
    const starterPatch = sim.grid.flat().find(t => t.tileId === 'berry_patch')!;
    starterLantern.isSnuffed = true;
    starterPatch.wasDamagedThisNight = true;
    expect(sim.getTileRepairCost(starterPatch.gridPos)).toBeNull();
    expect(sim.countBrokenTiles()).toBe(2);
    expect(sim.getRepairCost()).toBe(6);
    const beforeFix = sim.berries;
    expect(sim.repairTileAt(starterLantern.gridPos)).toBe(true);
    expect(starterLantern.isSnuffed).toBe(false);
    expect(sim.berries).toBe(beforeFix - 3);
    expect(sim.countBrokenTiles()).toBe(1);
  });

  it('offers multiple useful Day 1 placements and can reach every landmark by legal expansion across 1000 seeds', () => {
    for (let seed = 1; seed <= 1000; seed++) {
      const sim = new GameSim(seed, 'berry-cards', { runDeckEnabled: false });
      sim.startGame(seed);
      const tiles = sim.grid.flat();
      const lantern = sim.hand.find(card => card.tileId === 'lantern_post')!;
      for (const card of sim.hand) {
        const useful = tiles.filter(tile => sim.getCardPlacement(tile.gridPos, card).valid &&
          (card.tileId === 'lantern_post'
            ? sim.getPreviewLinks(tile.gridPos, card.tileId).neighborPositions.length > 0
            : tile.isConnectedToHearth));
        expect(useful.length, `seed ${seed}: ${card.tileId} Day 1 sites`).toBeGreaterThan(1);
      }

      // Explore terrain reach independently of the berry budget. Each relay must pass
      // the same adjacency and tether checks as a real continuation from the opening.
      while (sim.landmarks.some(landmark => !landmark.isLit)) {
        const next = tiles.find(tile => canPlaceTile(sim.grid, tile.gridPos, lantern.tileId, true).valid &&
          previewPlacementLinks(sim.grid, sim.landmarks, tile.gridPos, lantern.tileId, sim.getTetherRange()).neighborPositions.length > 0);
        if (!next) break;
        next.tileId = 'lantern_post';
        next.placed = true;
        next.baseLightRadius = TILE_SPECS.lantern_post.baseLightRadius;
        recomputeNetwork(sim.grid, sim.landmarks, [], 0, sim.getTetherRange());
      }
      expect(sim.landmarks.filter(landmark => !landmark.isLit), `seed ${seed}: unreachable landmarks`).toEqual([]);
    }
  });

  it('buys a lantern followed by a newly legal powered tower with the normal opening budget', () => {
    const sim = new GameSim(9001, 'berry-cards');
    sim.startGame(9001);
    const lantern = sim.hand.find(card => card.tileId === 'lantern_post')!;
    const tower = sim.hand.find(card => card.tileId === 'squirrel_belfry')!;
    const tiles = sim.grid.flat();
    const initiallyIllegal = tiles.filter(tile => !sim.getCardPlacement(tile.gridPos, tower).valid);
    const candidates = tiles.filter(tile => sim.getCardPlacement(tile.gridPos, lantern).valid &&
      sim.getPreviewLinks(tile.gridPos, lantern.tileId).neighborPositions.length > 0);
    const relay = candidates.find(tile => initiallyIllegal.some(other =>
      canPlaceTile(sim.grid, other.gridPos, tower.tileId, true).reason === 'Place next to your village' &&
      Math.abs(other.gridPos.x - tile.gridPos.x) + Math.abs(other.gridPos.y - tile.gridPos.y) === 1));
    expect(relay).toBeDefined();
    const openingBerries = sim.berries;
    const openingCosts = lantern.cost + tower.cost;
    sim.selectCard(lantern.uid);
    expect(sim.placeCardAt(relay!.gridPos)).toBe(true);
    const site = initiallyIllegal.find(tile => tile.isConnectedToHearth && sim.getCardPlacement(tile.gridPos, tower).valid);
    expect(site).toBeDefined();
    sim.selectCard(tower.uid);
    expect(sim.placeCardAt(site!.gridPos)).toBe(true);
    expect(site).toMatchObject({ tileId: 'squirrel_belfry', isConnectedToHearth: true });
    expect(sim.berries).toBe(openingBerries - openingCosts);
  });
  it('does not let the old shuffle action replace the tested daily hand', () => {
    const sim = start();
    const berries = sim.berries;
    const hand = sim.hand.map(card => card.uid);
    expect(sim.rerollHand()).toBe(false);
    expect(sim.berries).toBe(berries);
    expect(sim.hand.map(card => card.uid)).toEqual(hand);
  });
});
