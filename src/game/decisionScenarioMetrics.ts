import { DECISION_SCENARIOS, type DecisionScenario } from './decisionScenarios';
import { SQUAD_CARD_UPGRADES, SQUAD_SPECS, TILE_SPECS } from './constants';
import { GameSim } from './sim';
import { getWaveRoutes } from './waves';
import type { GridPos, SquadSpecies, SquadUpgrade } from './types';

type Decision =
  | { kind: 'save'; name: string }
  | { kind: 'train'; name: string; species: SquadSpecies; upgrade?: SquadUpgrade }
  | { kind: 'build'; name: string; tileId: DecisionScenario['towers'][number]; position: GridPos };

function playNight(sim: GameSim, label: string) {
  if (!sim.ringDuskBell()) throw new Error(`${label}: could not ring the bell on day ${sim.day}`);
  // Leave the live combat and automatic abilities in charge. Neither branch
  // receives manual orders after the spending decision.
  for (let i = 0; i < 2400 && sim.getDecisionOutcome() === null; i++) {
    sim.step(0.05);
    if (i % 20 === 0) sim.drainEvents();
  }
  const outcome = sim.getDecisionOutcome();
  if (!outcome) throw new Error(`${label}: day ${sim.day} did not finish`);
  return outcome;
}

function playOpening(scenario: DecisionScenario, decision: Decision) {
  const sim = new GameSim(scenario.seed, 'berry-cards');
  sim.startDecisionScenario(scenario.id);
  let applied = true;
  if (decision.kind === 'train') {
    const squad = sim.squads.find(member => member.species === decision.species);
    applied = squad !== undefined && sim.upgradeSquad(squad.id, decision.upgrade);
  } else if (decision.kind === 'build') {
    const card = sim.hand.find(card => card.tileId === decision.tileId);
    if (!card) throw new Error(`${scenario.name}: missing card for ${decision.name}`);
    sim.selectCard(card.uid);
    applied = sim.placeCardAt(decision.position);
  }
  const label = `${scenario.name}: ${decision.name}`;
  if (!applied) throw new Error(`${label} could not be played`);
  return { sim, label, outcome: playNight(sim, label) };
}

function playDecision(scenario: DecisionScenario, decision: Decision) {
  const { sim, label, outcome } = playOpening(scenario, decision);
  const trial = scenario.upgradeTrial;
  if (!trial || !outcome.survived) return { decision, outcome, secondNight: null };
  if (!sim.continueFromDawn()) throw new Error(`${label}: could not continue to the second night`);
  const forecast = sim.wavePlan.flavorText;
  const hold = playNight(sim, label);

  const responses = trial.towerSites.map(towerSite => {
    const response = playOpening(scenario, decision).sim;
    if (!response.continueFromDawn()) throw new Error(`${label}: could not replay the opening`);
    const card = response.hand.find(card => card.tileId === 'squirrel_belfry');
    if (!card) throw new Error(`${label}: missing follow-up Acorn Tower`);
    response.selectCard(card.uid);
    if (!response.placeCardAt(towerSite)) throw new Error(`${label}: could not place follow-up tower at (${towerSite.x}, ${towerSite.y})`);
    let repairs = 0;
    while (repairs < 2 && response.repairAll()) repairs++;
    trial.posts?.forEach((pos, index) => {
      if (!response.issueSquadMove(response.squads[index].id, pos)) throw new Error(`${label}: could not set follow-up posts`);
    });
    return { towerSite, repairs, outcome: playNight(response, label) };
  });
  return { decision, outcome, secondNight: { forecast, hold, responses } };
}

export function runDecisionScenarioComparisons() {
  return {
    schemaVersion: 3,
    scenarios: DECISION_SCENARIOS.map(scenario => {
      const sim = new GameSim(scenario.seed, 'berry-cards');
      sim.startDecisionScenario(scenario.id);
      const decisions: Decision[] = [
        { kind: 'save', name: 'Save berries' },
        ...sim.squads.flatMap(squad => {
          const kinds: readonly (SquadUpgrade | undefined)[] = scenario.upgradeTrial ? ['armor', 'attack'] : [undefined];
          return kinds.map((upgrade): Decision => ({
            kind: 'train',
            name: `${upgrade ? SQUAD_CARD_UPGRADES[upgrade].name : 'Train'} ${SQUAD_SPECS[squad.species].name}`,
            species: squad.species,
            upgrade,
          }));
        }),
        ...scenario.towers.flatMap(tileId => scenario.trialSites.map((site): Decision => ({
          kind: 'build',
          name: `${TILE_SPECS[tileId].name} · ${site.name}`,
          tileId,
          position: site.position,
        }))),
      ];
      return {
        scenario,
        routes: getWaveRoutes(sim.wavePlan),
        branches: decisions.map(decision => playDecision(scenario, decision)),
      };
    }),
  };
}

export function formatDecisionScenarioComparisons(report: ReturnType<typeof runDecisionScenarioComparisons>): string {
  const output = [
    '# Practice scenario comparisons',
    '',
    'Each branch starts from the same authored setup. The two-night trials carry the board, animals and berries forward. Hold makes no changes. Each tower response builds an Acorn Tower at the listed coordinates, plays Repair up to twice while useful and affordable, and uses any authored posts. Combat uses automatic orders.',
    '',
  ];
  for (const { scenario, routes, branches } of report.scenarios) {
    output.push(
      `## ${scenario.name}`,
      '',
      `Seed ${scenario.seed}, day ${scenario.day}, ${scenario.berries} berries. ${scenario.prompt}`,
      '',
      '| Decision | Night | Response | Hearth HP | Patches damaged | Lanterns snuffed | Berries at dusk | Dawn harvest | Placed tiles | Animal HP at end |',
      '| --- | ---: | --- | ---: | ---: | ---: | ---: | ---: | ---: | --- |',
    );
    for (const { decision, outcome, secondNight } of branches) {
      const nights = [{ result: outcome, response: 'Opening' }];
      if (secondNight) {
        nights.push({ result: secondNight.hold, response: 'Hold' });
        for (const { towerSite, repairs, outcome: result } of secondNight.responses) {
          const repair = repairs ? ` + Repair ×${repairs}` : '';
          nights.push({ result, response: `Tower (${towerSite.x}, ${towerSite.y})${repair}` });
        }
      }
      for (const { result, response } of nights) {
        const animals = result.animals.map(animal => `${animal.name} ${animal.hp}/${animal.maxHp}`).join(', ');
        output.push(`| ${decision.name} | ${result.day} | ${response} | ${result.hearthHp}/${result.hearthMaxHp} | ${result.patchesDamaged} | ${result.lanternsSnuffed} | ${result.berriesAtDusk} | ${result.berriesEarned ?? '—'} | ${result.placedTiles} | ${animals} |`);
      }
    }
    const edges = [...new Set(routes.map(route => route.edge))];
    output.push('', `Entry edges shown in the opening forecast: ${edges.join(', ')}.`, '');
    const followUp = branches.find(branch => branch.secondNight)?.secondNight;
    if (followUp && scenario.upgradeTrial) {
      const { posts } = scenario.upgradeTrial;
      output.push(`Second wave forecast: ${followUp.forecast}`, '',
        posts ? `Follow-up animal posts in roster order: ${posts.map(pos => `(${pos.x}, ${pos.y})`).join(', ')}.` : 'Follow-up responses keep the animals at their current posts.', '');
    }
  }
  return output.join('\n');
}
