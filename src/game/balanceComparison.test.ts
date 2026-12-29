import { describe, expect, it } from 'vitest';
import { runBalanceComparison } from './balanceComparison';
import { parseComparisonPlan, parseUpgradeMatrixPlan } from './comparisonPlan';
import { GameSim } from './sim';
import { expandWaveSpawnQueue } from './waves';
import { runUpgradeMatrix } from './upgradeMatrix';
import { runScalingMatrix } from './scalingMatrix';
import { DEFAULT_BERRY_CARD_RULES } from './berryCardRules';
import { BERRY_TRAINING_COST, SQUAD_SPECS } from './constants';

const example = {
  baseline: { name: 'Live', rules: { runDeckEnabled: false, buildingUpgradesEnabled: true, trainingEnabled: true, squadUpgradeCards: false, squadUpgradeScaling: 'multiplicative', armorDamageReductionPercent: 0, armorThornsDamage: 0 } },
  candidate: {
    name: 'Candidate',
    rules: {
      runDeckEnabled: false,
      buildingUpgradesEnabled: true,
      trainingEnabled: true,
      startingBerries: 12,
      trainingCost: 5,
      squadUpgradeCards: false,
      squadUpgradeScaling: 'multiplicative',
      armorDamageReductionPercent: 0,
      armorThornsDamage: 0,
      harvestWinMode: 'feast',
      feastOfferingStep: 3,
      harvestGoal: 80,
      buildingCosts: { lantern_post: 4 },
      specialCardsEnabled: false,
    },
  },
  seedSets: [{ name: 'fixture', seeds: [9001] }],
  charters: ['hearthwardens'],
  strategies: ['balanced'],
};

describe('balance comparison', () => {
  it('pairs the live baseline and candidate and can rerun the saved plan', () => {
    const plan = parseComparisonPlan(example);
    const report = runBalanceComparison(plan);
    expect(report.failures).toEqual([]);
    expect(report.pairs).toHaveLength(1);
    const [{ baseline, candidate }] = report.pairs;
    expect(candidate.result).toMatchObject({
      seed: baseline.seed, charterId: baseline.charterId, seasonTheme: baseline.result.seasonTheme, mapArchetype: baseline.result.mapArchetype,
    });
    expect(baseline.days[0].startBerries).toBe(10);
    expect(candidate.days[0].startBerries).toBe(12);
    expect(candidate.specialChoices).toEqual([]);
    expect(baseline.days[0]).toMatchObject({
      boardPlacements: expect.any(Number),
      hearthBeforeNight: expect.any(Number),
      nightOutcome: { hearthHp: expect.any(Number) },
    });
    expect(runBalanceComparison(parseComparisonPlan(JSON.parse(JSON.stringify(plan))))).toEqual(report);
  });

  it('charges the configured prices through the simulation that the game plays', () => {
    const sim = new GameSim(9001, 'berry-cards', parseComparisonPlan(example).candidate.rules);
    sim.startGame(9001);
    expect(sim.hand.find(card => card.tileId === 'lantern_post')?.cost).toBe(4);
    expect(sim.getSnapshot().upgradeCost).toBe(5);
    expect(sim.upgradeSquad(sim.squads[0].id)).toBe(true);
    expect(sim.berries).toBe(7);
    expect(sim.getSnapshot().harvestGoal).toBe(80);
    expect(sim.getFeastOfferingAmount()).toBe(3);
    expect(sim.offerFeastBerries()).toBe(true);
    expect(sim.berries).toBe(4);
    expect(sim.harvestOffered).toBe(3);
  });

  it('can delay bot tower purchases without changing prices or the reusable palette', () => {
    const plan = parseComparisonPlan({
      ...example,
      candidate: { name: 'Wait until day four', rules: example.baseline.rules, botTowerStartDay: 4 },
      strategies: ['defend'],
    });
    const report = runBalanceComparison(plan);
    const [{ baseline, candidate }] = report.pairs;
    const isTower = (kind: string) => ['squirrel_belfry', 'bee_hive', 'lookout_belfry'].includes(kind);
    expect(report.failures).toEqual([]);
    expect(report.plan.baseline.rules).toEqual(report.plan.candidate.rules);
    expect(baseline.days[0].deck).toBeUndefined();
    expect(candidate.days[0].deck).toBeUndefined();
    expect(baseline.days.slice(0, 3).some(day => day.chosenKinds.some(isTower))).toBe(true);
    expect(candidate.days.slice(0, 3).some(day => day.chosenKinds.some(isTower))).toBe(false);
  });

  it('uses the configured squad upgrade in the opening and resumes the common policy', () => {
    const rules = { trainingEnabled: true, squadUpgradeCards: true, squadUpgradesInDeck: false };
    const plan = parseComparisonPlan({
      ...example,
      baseline: { name: 'Armor first', rules, botOpeningPriority: 'armor' },
      candidate: { name: 'Attack first', rules, botOpeningPriority: 'attack' },
    });
    const report = runBalanceComparison(plan);
    const [{ baseline, candidate }] = report.pairs;
    expect(report.failures).toEqual([]);
    expect(baseline.days[0]).toMatchObject({ openingPriorityPlayed: 'armor', squadUpgradePlayed: 'armor', spendTrain: BERRY_TRAINING_COST });
    expect(candidate.days[0]).toMatchObject({ openingPriorityPlayed: 'attack', squadUpgradePlayed: 'attack', spendTrain: BERRY_TRAINING_COST });
    expect([baseline, candidate].every(run => run.days.slice(3).every(day => !day.openingPriorityPlayed))).toBe(true);
    expect(() => parseComparisonPlan({
      ...example, candidate: { name: 'Attack with Training', rules: { squadUpgradeCards: false }, botOpeningPriority: 'attack' },
    })).toThrow('needs squadUpgradeCards');
  });

  it('can vary healing and repeatability independently of the stat package', () => {
    const capped = new GameSim(9001, 'berry-cards', {
      trainingEnabled: true, squadUpgradeCards: false, squadUpgradeFullHeal: false, squadUpgradeRepeatable: false,
    });
    const repeatable = new GameSim(9001, 'berry-cards', {
      trainingEnabled: true, squadUpgradeCards: true, squadUpgradesInDeck: false, squadUpgradeFullHeal: true, squadUpgradeRepeatable: true,
    });
    for (const sim of [capped, repeatable]) {
      sim.startGame(9001);
      sim.squads[0].hp -= 30;
    }
    const [combinedSquad] = capped.squads;
    const [splitSquad] = repeatable.squads;
    expect(capped.upgradeSquad(combinedSquad.id)).toBe(true);
    expect(combinedSquad.maxHp - combinedSquad.hp).toBe(30);
    expect(capped.canEquipSquadUpgrade(combinedSquad)).toBe(false);
    const attackBefore = splitSquad.damage;
    expect(repeatable.upgradeSquad(splitSquad.id, 'armor')).toBe(true);
    expect(splitSquad.hp).toBe(splitSquad.maxHp);
    expect(splitSquad.damage).toBe(attackBefore);
    expect(repeatable.canEquipSquadUpgrade(splitSquad)).toBe(true);
    expect(repeatable.upgradeSquad(splitSquad.id, 'attack')).toBe(false);
    repeatable.wavePlan = { ...repeatable.wavePlan, groups: [], totalEnemies: 0 };
    expect(repeatable.ringDuskBell()).toBe(true);
    repeatable.step(0.05);
    if (repeatable.pendingBoonChoices.length > 0) expect(repeatable.pickBoon(repeatable.pendingBoonChoices[0])).toBe(true);
    else if (repeatable.pendingDraftChoices.length > 0) expect(repeatable.skipDraft()).toBe(true);
    expect(repeatable.continueFromDawn()).toBe(true);
    expect(repeatable.upgradeSquad(splitSquad.id, 'attack')).toBe(true);
  });

  it('covers the eight matrix variants and matches all twelve single-factor comparisons', () => {
    const { seedSets, charters, strategies } = example;
    const plan = parseUpgradeMatrixPlan({ seedSets, charters, strategies });
    const report = runUpgradeMatrix(plan);
    expect(report.failures).toEqual([]);
    expect(report.cases).toHaveLength(1);
    expect(report.variants).toHaveLength(8);
    expect(report.effects).toHaveLength(12);
    expect(runUpgradeMatrix(parseUpgradeMatrixPlan(JSON.parse(JSON.stringify(plan))))).toEqual(report);
  });

  it('supports additive base-stat scaling and per-level upgrade cost steps', () => {
    const sim = new GameSim(9001, 'berry-cards', {
      runDeckEnabled: false,
      trainingEnabled: true,
      trainingCost: 4,
      squadUpgradeCards: true,
      squadUpgradesInDeck: false,
      squadUpgradeFullHeal: true,
      squadUpgradeRepeatable: true,
      squadUpgradeScaling: 'additive',
      squadUpgradeCostStep: 1,
    });
    sim.startGame(9001);
    const squad = sim.squads[0];
    const spec = SQUAD_SPECS[squad.species];
    const expectedStep = Math.round(spec.damage * 0.5);
    expect(sim.getTrainingCost(squad.level)).toBe(4);
    expect(sim.upgradeSquad(squad.id, 'attack')).toBe(true);
    expect(sim.berries).toBe(6);
    expect(squad.damage).toBe(spec.damage + expectedStep);
    expect(sim.getTrainingCost(squad.level)).toBe(5);
    sim.wavePlan = { ...sim.wavePlan, groups: [], totalEnemies: 0 };
    expect(sim.ringDuskBell()).toBe(true);
    sim.step(0.05);
    expect(sim.pickBoon(sim.pendingBoonChoices[0])).toBe(true);
    expect(sim.continueFromDawn()).toBe(true);
    const beforeSecond = sim.berries;
    expect(sim.upgradeSquad(squad.id, 'attack')).toBe(true);
    expect(beforeSecond - sim.berries).toBe(5);
    expect(squad.damage).toBe(spec.damage + expectedStep * 2);
  });

  it('runs the scaling matrix across both bot policies with zero failures', () => {
    const { seedSets, charters, strategies } = example;
    const plan = parseUpgradeMatrixPlan({ seedSets, charters, strategies });
    const report = runScalingMatrix(plan);
    expect(report.failures).toEqual([]);
    expect(report.variants).toHaveLength(10);
    expect(report.comparisons).toHaveLength(16);
    expect(report.policyShifts).toHaveLength(5);
  });

  it('applies optional Armor damage reduction, thorns, and always-active Golden Feast', () => {
    const sim = new GameSim(9001, 'berry-cards', {
      squadUpgradeCards: true,
      trainingEnabled: true,
      squadUpgradesInDeck: false,
      armorBonusPercent: 60,
      armorDamageReductionPercent: 25,
      armorThornsDamage: 8,
      gildedFeastAlwaysActive: true,
    });
    sim.startGame(9001);
    sim.activeBoons = ['gilded_feast'];
    expect(sim.harvestOffered).toBe(0);
    const estimateWithFeast = sim.getSnapshot().estimatedBerryIncome;
    sim.activeBoons = [];
    expect(estimateWithFeast - sim.getSnapshot().estimatedBerryIncome).toBe(2);

    const squad = sim.squads[0];
    const baseHp = SQUAD_SPECS[squad.species].hp;
    expect(sim.upgradeSquad(squad.id, 'armor')).toBe(true);
    expect(squad.hasArmorUpgrade).toBe(true);
    expect(squad.baseMaxHp).toBe(Math.round(baseHp * 1.6));
  });

  it('supports winning via consecutive high-yield dawns in dawn_streak mode without Feast offerings', () => {
    const sim = new GameSim(9001, 'berry-cards', {
      runDeckEnabled: false,
      harvestWinMode: 'dawn_streak',
      harvestDawnThreshold: 1,
      harvestDawnStreakGoal: 2,
    });
    sim.startGame(9001);
    expect(sim.getFeastOfferingAmount()).toBe(0);
    expect(sim.offerFeastBerries()).toBe(false);
    // Complete dawn 1 (streak 1/2)
    sim.phase = 'NIGHT_PHASE';
    sim.step(0.05);
    expect(sim.phase).toBe('DAWN_PHASE');
    expect(sim.harvestStreak).toBe(1);
    expect(sim.pickBoon(sim.pendingBoonChoices[0])).toBe(true);
    expect(sim.continueFromDawn()).toBe(true);
    // Complete dawn 2 (streak 2/2 -> Harvest victory)
    sim.phase = 'NIGHT_PHASE';
    sim.step(0.05);
    expect(sim.phase).toBe('VICTORY');
    expect(sim.victoryPath).toBe('harvest');
    expect(sim.harvestStreak).toBe(2);
  });

  it('mixes at most one upgrade card into the 4-card hand and rejects the un-drawn upgrade', () => {
    const sim = new GameSim(9001, 'berry-cards', {
      frontierMode: false,
      runDeckEnabled: false,
      trainingEnabled: true,
      squadUpgradeCards: true,
      squadUpgradesInDeck: true,
      squadUpgradeDrawChancePercent: 100,
    });
    sim.startGame(9001);
    const snap = sim.getSnapshot();
    expect(snap.squadUpgradesInDeck).toBe(true);
    expect(snap.deckUpgradeCard === 'armor' || snap.deckUpgradeCard === 'attack').toBe(true);
    expect(sim.hand.length + 1).toBe(4);
    const other = snap.deckUpgradeCard === 'armor' ? 'attack' : 'armor';
    expect(sim.upgradeSquad(sim.squads[0].id, other)).toBe(false);
    expect(sim.upgradeSquad(sim.squads[0].id, snap.deckUpgradeCard!)).toBe(true);
    expect(sim.deckUpgradeCard).toBe(null);

    const noUpgrade = new GameSim(9001, 'berry-cards', {
      frontierMode: false,
      trainingEnabled: true,
      squadUpgradeCards: true,
      squadUpgradesInDeck: true,
      squadUpgradeDrawChancePercent: 0,
    });
    noUpgrade.startGame(9001);
    expect(noUpgrade.deckUpgradeCard).toBe(null);
    expect(noUpgrade.hand).toHaveLength(4);
    expect(noUpgrade.upgradeSquad(noUpgrade.squads[0].id, 'armor')).toBe(false);
    expect(noUpgrade.upgradeSquad(noUpgrade.squads[0].id, 'attack')).toBe(false);
  });

  it('inherits omitted rule fields from DEFAULT_BERRY_CARD_RULES without coercing them to null', () => {
    const omitted = parseComparisonPlan({
      ...example,
      baseline: { name: 'Defaults' },
      candidate: { name: 'Empty rules', rules: {} },
    });
    expect(omitted.baseline.rules).toEqual(DEFAULT_BERRY_CARD_RULES);
    expect(omitted.candidate.rules).toEqual(DEFAULT_BERRY_CARD_RULES);

    const explicitNull = parseComparisonPlan({
      ...example,
      candidate: {
        name: 'Explicit nulls',
        rules: { squadUpgradeFullHeal: null, squadUpgradeRepeatable: null },
      },
    });
    expect(explicitNull.candidate.rules.squadUpgradeFullHeal).toBeNull();
    expect(explicitNull.candidate.rules.squadUpgradeRepeatable).toBeNull();
  });

  it('rejects misspelled rules, invalid prices and repeated seeds', () => {
    const withRules = (rules: unknown) => ({ ...example, candidate: { name: 'Candidate', rules } });
    expect(() => parseComparisonPlan(withRules({ trainCost: 4 }))).toThrow('Unknown field');
    expect(() => parseComparisonPlan(withRules({ buildingCosts: { lantern_post: 0 } }))).toThrow('must be an integer');
    expect(() => parseComparisonPlan({ ...example, seedSets: [{ name: 'shared', seeds: [1, 1] }] })).toThrow('Seed sets overlap');
  });

  it('compresses arrivals while preserving the first spawn and the forecasted enemies', () => {
    const sim = new GameSim(9001, 'berry-cards');
    sim.startGame(9001);
    const normal = expandWaveSpawnQueue(sim.wavePlan);
    const compressed = expandWaveSpawnQueue(sim.wavePlan, 25);
    expect(compressed[0]).toEqual(normal[0]);
    expect(compressed.map(({ kind, edge, spawnTile }) => ({ kind, edge, spawnTile })))
      .toEqual(normal.map(({ kind, edge, spawnTile }) => ({ kind, edge, spawnTile })));
    expect(compressed.at(-1)!.delay).toBeLessThan(normal.at(-1)!.delay);
    expect(() => parseComparisonPlan({ ...example, candidate: {
      name: 'Too fast', rules: { midgameSpawnCompressionPercent: 51 },
    } })).toThrow('must be an integer');
  });

  it('applies patch income to both the dawn estimate and the actual payout', () => {
    const sim = new GameSim(9001, 'berry-cards', { patchBaseYield: 4, litPatchBonus: 3 });
    sim.startGame(9001);
    const estimate = sim.getSnapshot().estimatedBerryIncome;
    const before = sim.berries;
    // End the night without a raid so the estimate and actual payout see the same board.
    sim.phase = 'NIGHT_PHASE';
    sim.step(0.05);
    const dawn = sim.getSnapshot().dawnReport;
    expect(dawn?.berryPatchYield).toBe(4);
    expect(dawn?.berryPatchBonus).toBe(3);
    expect(dawn?.totalBerriesEarned).toBe(estimate);
    expect(sim.berries - before).toBe(estimate);
  });

  it('applies baseBerryBonus and watermillYield and runs the synergy strategy cleanly', () => {
    const sim = new GameSim(9001, 'berry-cards', { baseBerryBonus: 1, watermillYield: 3 });
    sim.startGame(9001);
    const estimate = sim.getSnapshot().estimatedBerryIncome;
    const before = sim.berries;
    sim.phase = 'NIGHT_PHASE';
    sim.step(0.05);
    const dawn = sim.getSnapshot().dawnReport;
    expect(dawn?.baseBerryBonus).toBe(1);
    expect(dawn?.totalBerriesEarned).toBe(estimate);
    expect(sim.berries - before).toBe(estimate);

    const report = runBalanceComparison(parseComparisonPlan({
      ...example,
      strategies: ['synergy'],
    }));
    expect(report.failures).toEqual([]);
    expect(report.overall.baseline.unspentWithoutUsefulPurchaseRate).toBeTypeOf('number');
    expect(report.overall.baseline.zeroActionDays).toBeTypeOf('number');
  });
});
