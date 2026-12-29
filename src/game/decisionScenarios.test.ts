import { describe, expect, it } from 'vitest';
import { runDecisionScenarioComparisons } from './decisionScenarioMetrics';
import { GameSim } from './sim';
import { getWaveRoutes } from './waves';

describe('practice scenarios', () => {
  it('loads the intended threats and presents a real spending trade-off', () => {
    const sim = new GameSim(undefined, 'berry-cards');
    sim.startDecisionScenario('crow-at-the-patch');
    expect(getWaveRoutes(sim.wavePlan)).toContainEqual(expect.objectContaining({ kind: 'crow', priority: 'berry' }));
    expect(sim.hand[0].tileId).toBe('bee_hive');
    expect(sim.hand[0].cost).toBeLessThanOrEqual(sim.berries);
    expect(sim.getTrainingCost()).toBeLessThanOrEqual(sim.berries);
    expect(sim.getTrainingCost() + sim.hand[0].cost).toBeGreaterThan(sim.berries);

    sim.startDecisionScenario('two-fronts');
    expect(new Set(getWaveRoutes(sim.wavePlan).map(route => route.edge)).size).toBe(2);
    expect(sim.getSnapshot().day).toBe(4);
    expect(sim.hand[0].tileId).toBe('squirrel_belfry');
  });

  it('replays a finished wave from the same setup and restores the campaign charter on exit', () => {
    const sim = new GameSim(undefined, 'berry-cards');
    sim.setCharter('riverfolk');
    sim.setPacts(['deep_fog']);
    sim.startDecisionScenario('crow-at-the-patch');
    const fight = () => {
      expect(sim.upgradeSquad(sim.squads[0].id)).toBe(true);
      expect(sim.ringDuskBell()).toBe(true);
      for (let i = 0; i < 2400 && sim.getDecisionOutcome() === null; i++) sim.step(0.05);
      expect(sim.getDecisionOutcome()).not.toBeNull();
      expect(sim.continueFromDawn()).toBe(false);
      return sim.getDecisionOutcome();
    };
    const original = fight();
    sim.replay();
    expect(sim.berries).toBe(5);
    expect(sim.squads[0].level).toBe(1);
    expect(fight()).toEqual(original);

    sim.returnToTitle();
    expect(sim.getSnapshot().decisionScenarioId).toBeNull();
    expect(sim.charterId).toBe('riverfolk');
    expect(sim.activePacts).toEqual(['deep_fog']);
  });

  it('sends the first weasel to the same lantern shown in the forecast', () => {
    const sim = new GameSim(undefined, 'berry-cards');
    sim.startDecisionScenario('lantern-raid');
    const [route] = getWaveRoutes(sim.wavePlan);
    expect(route).toMatchObject({ kind: 'weasel', priority: 'lantern' });
    expect(sim.ringDuskBell()).toBe(true);
    for (let i = 0; i < 20 && sim.enemies.length === 0; i++) sim.step(0.05);
    expect(sim.enemies[0]).toMatchObject({ kind: route.kind, targetTile: route.path.at(-1) });
  });

  it('lets a successful crow exit with a patch harvest instead of hitting the Hearth', () => {
    const sim = new GameSim(undefined, 'berry-cards');
    sim.startDecisionScenario('harvest-raid');
    const group = sim.wavePlan.groups[0];
    sim.wavePlan = { ...sim.wavePlan, groups: [{ ...group, enemyCounts: { crow: 1 } }], totalEnemies: 1 };
    sim.squads = [];
    expect(sim.ringDuskBell()).toBe(true);
    let retreatSeen = false;
    for (let i = 0; i < 1600 && sim.phase === 'NIGHT_PHASE'; i++) {
      retreatSeen ||= sim.enemies.some(enemy => enemy.isRetreating && enemy.targetTile?.x === group.spawnTile.x &&
        enemy.targetTile?.y === group.spawnTile.y);
      sim.step(0.05);
    }
    expect(retreatSeen).toBe(true);
    expect(sim.getDecisionOutcome()).toMatchObject({ survived: true, hearthHp: 10, patchesDamaged: 1 });
    expect(sim.dawnReport).toMatchObject({ berryPatchCount: 1, berryPatchYield: 0, berryPatchBonus: 0 });
  });

  it('plays a single-stat upgrade and preserves it through the next dawn', () => {
    const sim = new GameSim(undefined, 'berry-cards');
    sim.startDecisionScenario('upgrade-two-fronts');
    const [badgers, hares] = sim.squads;
    const original = { ...hares };
    hares.hp -= 20;
    expect(sim.upgradeSquad(hares.id)).toBe(false);
    const startBerries = sim.berries;
    expect(sim.upgradeSquad(hares.id, 'armor')).toBe(true);
    expect(hares).toMatchObject({
      cardUpgrade: 'armor',
      baseMaxHp: Math.round(original.baseMaxHp * 1.4),
      damage: original.damage,
      attackInterval: original.attackInterval,
      anchorTile: original.anchorTile,
    });
    expect(hares.maxHp - hares.hp).toBe(20);
    expect(sim.berries).toBe(startBerries - sim.getTrainingCost(hares.level - 1));
    expect(sim.upgradeSquad(badgers.id, 'attack')).toBe(false);
    expect(sim.ringDuskBell()).toBe(true);
    for (let i = 0; i < 2400 && !sim.getDecisionOutcome(); i++) sim.step(0.05);
    const firstNight = sim.getDecisionOutcome()!;
    expect(firstNight).toMatchObject({ day: 4, survived: true });
    expect(sim.getSnapshot().decisionCanContinue).toBe(true);
    const dawnBank = sim.berries;
    expect(sim.continueFromDawn()).toBe(true);
    expect(sim.getSnapshot()).toMatchObject({ day: 5, decisionOutcome: null, berries: dawnBank, hearthHp: firstNight.hearthHp });
    expect(sim.upgradeSquad(hares.id, 'attack')).toBe(false);
    const beforeAttack = { ...badgers };
    expect(sim.upgradeSquad(badgers.id, 'attack')).toBe(true);
    expect(badgers).toMatchObject({
      cardUpgrade: 'attack',
      damage: Math.round(beforeAttack.damage * 1.5),
      hp: beforeAttack.hp,
      maxHp: beforeAttack.maxHp,
    });
    expect(sim.ringDuskBell()).toBe(true);
    for (let i = 0; i < 2400 && !sim.getDecisionOutcome(); i++) sim.step(0.05);
    expect(sim.getDecisionOutcome()?.day).toBe(5);
    expect(sim.continueFromDawn()).toBe(false);
    sim.replay();
    expect(sim.getSnapshot()).toMatchObject({ day: 4, berries: 5, trainingAvailable: true });
    expect(sim.squads.every(squad => squad.cardUpgrade === undefined)).toBe(true);
  });

  it('resolves each headless purchase using the same scenario budget', () => {
    const report = runDecisionScenarioComparisons();
    const findOutcome = (id: string, decision: string) => report.scenarios.find(({ scenario }) => scenario.id === id)!
      .branches.find(branch => branch.decision.name === decision)!.outcome;
    expect(findOutcome('lantern-raid', 'Acorn Tower · North lane').lanternsSnuffed).toBe(0);
    expect(findOutcome('lantern-raid', 'Beehive · North lane').lanternsSnuffed).toBeLessThanOrEqual(1);
    expect(findOutcome('harvest-raid', 'Acorn Tower · By the patch').patchesDamaged).toBe(1);
    expect(findOutcome('harvest-raid', 'Beehive · By the patch').patchesDamaged).toBeLessThanOrEqual(1);
    for (const { scenario, branches } of report.scenarios) {
      const sim = new GameSim(scenario.seed, 'berry-cards');
      sim.startDecisionScenario(scenario.id);
      for (const { decision, outcome, secondNight } of branches) {
        const cost = decision.kind === 'train' ? sim.getTrainingCost() : decision.kind === 'build' ? sim.hand.find(card => card.tileId === decision.tileId)!.cost : 0;
        expect(outcome.berriesAtDusk).toBe(scenario.berries - cost);
        expect(outcome.berriesEarned !== null).toBe(outcome.survived);
        if (scenario.upgradeTrial && outcome.survived) {
          expect(secondNight?.hold).toMatchObject({
            day: scenario.day + 1,
            berriesAtDusk: outcome.berriesAtDusk + outcome.berriesEarned!,
            placedTiles: outcome.placedTiles,
          });
          expect(secondNight?.responses.map(response => response.towerSite)).toEqual(scenario.upgradeTrial.towerSites);
          for (const response of secondNight!.responses) {
            expect(response.outcome.berriesAtDusk).toBe(
              secondNight!.hold.berriesAtDusk - 3 - response.repairs * sim.getRepairCost(),
            );
          }
        } else {
          expect(secondNight).toBeNull();
        }
      }
    }
    const acornHarvest = report.scenarios.find(({ scenario }) => scenario.id === 'upgrade-harvest-raid')!
      .branches.find(branch => branch.decision.name === 'Acorn Tower · By the patch')!;
    expect(acornHarvest.secondNight?.responses.map(response => response.outcome.hearthHp)).toHaveLength(2);
  });
});
