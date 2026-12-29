import type { CharterId, GridPos, SquadSpecies } from './types';

export type DecisionScenarioId = 'crow-at-the-patch' | 'two-fronts' | 'lantern-raid' | 'harvest-raid'
  | 'upgrade-two-fronts' | 'upgrade-harvest-raid';

export interface DecisionScenario {
  id: DecisionScenarioId;
  name: string;
  prompt: string;
  seed: number;
  day: number;
  charter: CharterId;
  berries: number;
  towers: readonly ('bee_hive' | 'squirrel_belfry')[];
  waveObjectives?: boolean;
  upgradeTrial?: {
    towerSites: readonly GridPos[];
    posts?: readonly GridPos[];
    armorDamageReductionPercent?: number;
    armorThornsDamage?: number;
  };
  trialSites: readonly { name: string; position: GridPos }[];
}

export interface DecisionOutcome {
  survived: boolean;
  day: number;
  hearthHp: number;
  hearthMaxHp: number;
  patchesDamaged: number;
  lanternsSnuffed: number;
  berriesAtDusk: number;
  berriesEarned: number | null;
  placedTiles: number;
  animals: { species: SquadSpecies; name: string; hp: number; maxHp: number }[];
}

const singleNightScenarios = [
  {
    id: 'crow-at-the-patch',
    name: 'Crow at the Patch',
    prompt: 'A crow is headed for your berry patch. Build a Beehive, train an animal, or save the berries.',
    seed: 9003,
    day: 1,
    charter: 'hearthwardens',
    berries: 5,
    towers: ['bee_hive'],
    trialSites: [{ name: 'Approach', position: { x: 4, y: 3 } }],
  },
  {
    id: 'two-fronts',
    name: 'Two Fronts',
    prompt: 'Raiders enter from two sides. Decide where to post your animals and whether to build an Acorn Tower, train, or save.',
    seed: 9008,
    day: 4,
    charter: 'hearthwardens',
    berries: 5,
    towers: ['squirrel_belfry'],
    trialSites: [
      { name: 'North approach', position: { x: 6, y: 3 } },
      { name: 'Near the Hearth', position: { x: 5, y: 4 } },
    ],
  },
  {
    id: 'lantern-raid',
    name: 'Lantern Raid',
    prompt: 'Two groups are after the lit lantern. Pick a defense that keeps your lights burning.',
    seed: 9024,
    day: 4,
    charter: 'hearthwardens',
    berries: 5,
    towers: ['squirrel_belfry', 'bee_hive'],
    waveObjectives: true,
    trialSites: [
      { name: 'North lane', position: { x: 4, y: 3 } },
      { name: 'East of the lantern', position: { x: 7, y: 4 } },
    ],
  },
  {
    id: 'harvest-raid',
    name: 'Harvest Raid',
    prompt: 'A flock is headed for your berry patch. A successful raid steals its dawn harvest.',
    seed: 9160,
    day: 5,
    charter: 'hearthwardens',
    berries: 5,
    towers: ['squirrel_belfry', 'bee_hive'],
    waveObjectives: true,
    trialSites: [
      { name: 'By the patch', position: { x: 7, y: 3 } },
      { name: 'By the lantern', position: { x: 4, y: 3 } },
    ],
  },
] as const satisfies readonly DecisionScenario[];

export const DECISION_SCENARIOS: readonly DecisionScenario[] = [
  ...singleNightScenarios,
  {
    ...singleNightScenarios[1],
    id: 'upgrade-two-fronts',
    name: 'Two Fronts · Upgrades',
    prompt: 'Defend two approaches, then hold through the next night. Try Bulwark Armor, Attack, an Acorn Tower, or saving.',
    upgradeTrial: {
      towerSites: [{ x: 4, y: 3 }],
      armorDamageReductionPercent: 25,
      armorThornsDamage: 8,
    },
  },
  {
    ...singleNightScenarios[3],
    id: 'upgrade-harvest-raid',
    name: 'Harvest Raid · Upgrades',
    prompt: 'Protect the harvest tonight and prepare for the next wave. Try Bulwark Armor, Attack, or investing in a tower.',
    upgradeTrial: {
      towerSites: [{ x: 6, y: 6 }, { x: 7, y: 6 }],
      posts: [{ x: 6, y: 4 }, { x: 6, y: 5 }],
      armorDamageReductionPercent: 25,
      armorThornsDamage: 8,
    },
  },
];

export function findDecisionScenario(id: string | null): DecisionScenario | undefined {
  return DECISION_SCENARIOS.find(scenario => scenario.id === id);
}
