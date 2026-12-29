import { DEFAULT_BERRY_CARD_RULES, resolveBerryCardRules, type BerryCardRules } from './berryCardRules';
import { ALL_CHARTER_IDS, ALL_RUN_MODIFIER_IDS, SEASON_THEMES } from './constants';
import { NIGHT_POLICIES, OPENING_PRIORITIES, STRATEGIES, type NightPolicy, type OpeningPriority, type Strategy } from './holisticMetrics';
import type { CharterId, RunModifierId, SeasonTheme } from './types';

interface Profile {
  name: string;
  rules: BerryCardRules;
  botTowerStartDay?: number;
  botOpeningPriority?: OpeningPriority;
  botPreferStaffedTowerUpgrades?: boolean;
  botPreferPatchGuards?: boolean;
  botNightPolicy?: NightPolicy;
}

export interface ComparisonPlan {
  baseline: Profile;
  candidate: Profile;
  seedSets: { name: string; seeds: number[] }[];
  charters: CharterId[];
  seasons: SeasonTheme[];
  strategies: Strategy[];
}

const MAX_SEED = 0xffffffff;
const SEED_STRIDE = 7919;

function object(value: unknown, path: string, keys: readonly string[]): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error(`${path} must be an object`);
  const fields = value as Record<string, unknown>;
  for (const key of Object.keys(fields)) {
    if (!keys.includes(key)) throw new Error(`Unknown field ${path}.${key}`);
  }
  return fields;
}

function integer(value: unknown, path: string, min: number, max = MAX_SEED): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < min || value > max) {
    throw new Error(`${path} must be an integer from ${min} to ${max}`);
  }
  return value;
}

function name(value: unknown, path: string): string {
  if (typeof value !== 'string' || !value.trim() || /[\r\n]/.test(value)) throw new Error(`${path} must be a single-line name`);
  return value.trim();
}

function choices<T extends string>(value: unknown, allowed: readonly T[], path: string): T[] {
  if (value === undefined) return [...allowed];
  if (!Array.isArray(value) || value.length === 0) throw new Error(`${path} must be a non-empty list`);
  const list = value.map(item => {
    const match = allowed.find(option => option === item);
    if (!match) throw new Error(`Invalid ${path} entry. Choose from ${allowed.join(', ')}`);
    return match;
  });
  if (new Set(list).size !== list.length) throw new Error(`${path} contains duplicates`);
  return list;
}

function prices<T extends string>(value: unknown, defaults: Readonly<Record<T, number>>, path: string): Partial<Record<T, number>> {
  if (value === undefined) return {};
  return Object.fromEntries(Object.entries(object(value, path, Object.keys(defaults))).map(([key, price]) =>
    [key, integer(price, `${path}.${key}`, 1)],
  )) as Partial<Record<T, number>>;
}

function profile(value: unknown, path: string): Profile {
  const fields = object(value, path, ['name', 'rules', 'botTowerStartDay', 'botOpeningPriority',
    'botPreferStaffedTowerUpgrades', 'botPreferPatchGuards', 'botNightPolicy']);
  const rules = object(fields.rules === undefined ? {} : fields.rules, `${path}.rules`, Object.keys(DEFAULT_BERRY_CARD_RULES));
  if (rules.shortCampaign !== undefined && typeof rules.shortCampaign !== 'boolean') {
    throw new Error(`${path}.rules.shortCampaign must be a boolean`);
  }
  const defaults = rules.shortCampaign === true ? resolveBerryCardRules({ shortCampaign: true }) : DEFAULT_BERRY_CARD_RULES;
  const numberRule = (key: 'trainingCost' | 'buildingCostStep' | 'cleanDefenseBonus' | 'repairCost' | 'repairCostPerTile' | 'feastOfferingStep' | 'harvestGoal' | 'patchBaseYield' | 'litPatchBonus' | 'squadUpgradeCostStep' | 'armorBonusPercent' | 'armorDamageReductionPercent' | 'armorThornsDamage' | 'gildedFeastBonusAmount' | 'harvestDawnThreshold' | 'harvestDawnStreakGoal' | 'squadUpgradeDrawChancePercent' | 'illuminationGoal' | 'watermillYield', min: number, max?: number) =>
    rules[key] === undefined ? defaults[key] : integer(rules[key], `${path}.rules.${key}`, min, max);
  const booleanRule = (key: 'specialCardsEnabled' | 'waveObjectivesEnabled' | 'squadUpgradeCards' | 'gildedFeastAlwaysActive' | 'squadUpgradesInDeck' | 'cobblePathInDeck' | 'repairHealsHearth' | 'frontierMode' | 'acornTargetsFlying' | 'runModifiersEnabled' | 'lanternLoopsEnabled' | 'snuffedLanternBurst' | 'patchBuffsTowers' | 'enemiesRequireLight' | 'landmarkHeatEnabled' | 'runDeckEnabled' | 'draftCardNextHand' | 'contestedStrongholdsEnabled' | 'richOuterGroundEnabled' | 'buildingUpgradesEnabled' | 'trainingEnabled') => {
    const value = rules[key];
    if (value === undefined) return defaults[key];
    if (typeof value !== 'boolean') throw new Error(`${path}.rules.${key} must be a boolean`);
    return value;
  };
  const openingPriority = OPENING_PRIORITIES.find(priority => priority === fields.botOpeningPriority);
  if (fields.botOpeningPriority !== undefined && !openingPriority) {
    throw new Error(`Invalid ${path}.botOpeningPriority. Choose from ${OPENING_PRIORITIES.join(', ')}`);
  }
  const nightPolicy = NIGHT_POLICIES.find(policy => policy === fields.botNightPolicy);
  if (fields.botNightPolicy !== undefined && !nightPolicy) {
    throw new Error(`Invalid ${path}.botNightPolicy. Choose from ${NIGHT_POLICIES.join(', ')}`);
  }
  const { botPreferStaffedTowerUpgrades, botPreferPatchGuards } = fields;
  if (botPreferStaffedTowerUpgrades !== undefined && typeof botPreferStaffedTowerUpgrades !== 'boolean') {
    throw new Error(`${path}.botPreferStaffedTowerUpgrades must be a boolean`);
  }
  if (botPreferPatchGuards !== undefined && typeof botPreferPatchGuards !== 'boolean') {
    throw new Error(`${path}.botPreferPatchGuards must be a boolean`);
  }
  const squadUpgradeCards = booleanRule('squadUpgradeCards');
  const optionalUpgradeRule = (key: 'squadUpgradeFullHeal' | 'squadUpgradeRepeatable' | 'requireLitSafePatchForYield' | 'lookoutRequiresCrew') => {
    const value = rules[key];
    if (value === undefined) return defaults[key];
    if (value === null) return null;
    if (typeof value !== 'boolean') throw new Error(`${path}.rules.${key} must be a boolean or null`);
    return value;
  };
  const squadUpgradeScaling = rules.squadUpgradeScaling === undefined ? defaults.squadUpgradeScaling : rules.squadUpgradeScaling;
  if (squadUpgradeScaling !== 'multiplicative' && squadUpgradeScaling !== 'additive') {
    throw new Error(`${path}.rules.squadUpgradeScaling must be "multiplicative" or "additive"`);
  }
  const harvestWinMode = rules.harvestWinMode === undefined ? defaults.harvestWinMode : rules.harvestWinMode;
  if (harvestWinMode !== 'off' && harvestWinMode !== 'feast' && harvestWinMode !== 'dawn_streak') {
    throw new Error(`${path}.rules.harvestWinMode must be "off", "feast", or "dawn_streak"`);
  }
  let forcedRunModifier: RunModifierId | null = defaults.forcedRunModifier;
  if (rules.forcedRunModifier !== undefined) {
    if (rules.forcedRunModifier === null) {
      forcedRunModifier = null;
    } else {
      const match = ALL_RUN_MODIFIER_IDS.find(id => id === rules.forcedRunModifier);
      if (!match) {
        throw new Error(`Invalid ${path}.rules.forcedRunModifier. Choose from ${ALL_RUN_MODIFIER_IDS.join(', ')} or null`);
      }
      forcedRunModifier = match;
    }
  }
  if ((openingPriority === 'armor' || openingPriority === 'attack') && !squadUpgradeCards) {
    throw new Error(`${path}.botOpeningPriority needs squadUpgradeCards for Armor or Attack`);
  }
  return {
    name: name(fields.name, `${path}.name`),
    ...(fields.botTowerStartDay === undefined ? {} : {
      botTowerStartDay: integer(fields.botTowerStartDay, `${path}.botTowerStartDay`, 1, 10),
    }),
    ...(openingPriority ? { botOpeningPriority: openingPriority } : {}),
    ...(botPreferStaffedTowerUpgrades === undefined ? {} : { botPreferStaffedTowerUpgrades }),
    ...(botPreferPatchGuards === undefined ? {} : { botPreferPatchGuards }),
    ...(nightPolicy ? { botNightPolicy: nightPolicy } : {}),
    rules: resolveBerryCardRules({
      shortCampaign: defaults.shortCampaign,
      startingBerries: rules.startingBerries === undefined ? defaults.startingBerries
        : rules.startingBerries === null ? null : integer(rules.startingBerries, `${path}.rules.startingBerries`, 0),
      buildingCosts: prices(rules.buildingCosts, defaults.buildingCosts, `${path}.rules.buildingCosts`),
      buildingCostStep: numberRule('buildingCostStep', 0, 5),
      specialCardCosts: prices(rules.specialCardCosts, defaults.specialCardCosts, `${path}.rules.specialCardCosts`),
      trainingCost: numberRule('trainingCost', 1),
      squadUpgradeCards,
      squadUpgradeFullHeal: optionalUpgradeRule('squadUpgradeFullHeal'),
      squadUpgradeRepeatable: optionalUpgradeRule('squadUpgradeRepeatable'),
      squadUpgradeScaling,
      squadUpgradeCostStep: numberRule('squadUpgradeCostStep', 0),
      armorBonusPercent: numberRule('armorBonusPercent', 0, 200),
      armorDamageReductionPercent: numberRule('armorDamageReductionPercent', 0, 75),
      armorThornsDamage: numberRule('armorThornsDamage', 0, 50),
      gildedFeastAlwaysActive: booleanRule('gildedFeastAlwaysActive'),
      gildedFeastBonusAmount: numberRule('gildedFeastBonusAmount', 0, 10),
      harvestWinMode,
      harvestDawnThreshold: numberRule('harvestDawnThreshold', 1, 100),
      harvestDawnStreakGoal: numberRule('harvestDawnStreakGoal', 1, 10),
      squadUpgradesInDeck: booleanRule('squadUpgradesInDeck'),
      squadUpgradeDrawChancePercent: numberRule('squadUpgradeDrawChancePercent', 0, 100),
      illuminationGoal: numberRule('illuminationGoal', 0, 10),
      cobblePathInDeck: booleanRule('cobblePathInDeck'),
      repairHealsHearth: booleanRule('repairHealsHearth'),
      frontierMode: booleanRule('frontierMode'),
      repairCostPerTile: numberRule('repairCostPerTile', 1, 20),
      acornTargetsFlying: booleanRule('acornTargetsFlying'),
      requireLitSafePatchForYield: optionalUpgradeRule('requireLitSafePatchForYield'),
      lookoutRequiresCrew: optionalUpgradeRule('lookoutRequiresCrew'),
      baseBerryBonus: rules.baseBerryBonus === undefined
        ? defaults.baseBerryBonus
        : rules.baseBerryBonus === null ? null : integer(rules.baseBerryBonus, `${path}.rules.baseBerryBonus`, 0, 20),
      cleanDefenseBonus: numberRule('cleanDefenseBonus', 0, 10),
      watermillYield: numberRule('watermillYield', 0, 20),
      repairCost: numberRule('repairCost', 1),
      feastOfferingStep: numberRule('feastOfferingStep', 1),
      harvestGoal: numberRule('harvestGoal', 45),
      patchBaseYield: numberRule('patchBaseYield', 0),
      litPatchBonus: numberRule('litPatchBonus', 0),
      specialCardsEnabled: booleanRule('specialCardsEnabled'),
      waveObjectivesEnabled: booleanRule('waveObjectivesEnabled'),
      midgameSpawnCompressionPercent: rules.midgameSpawnCompressionPercent === undefined
        ? defaults.midgameSpawnCompressionPercent
        : integer(rules.midgameSpawnCompressionPercent, `${path}.rules.midgameSpawnCompressionPercent`, 0, 50),
      runModifiersEnabled: booleanRule('runModifiersEnabled'),
      forcedRunModifier,
      lanternLoopsEnabled: booleanRule('lanternLoopsEnabled'),
      snuffedLanternBurst: booleanRule('snuffedLanternBurst'),
      patchBuffsTowers: booleanRule('patchBuffsTowers'),
      enemiesRequireLight: booleanRule('enemiesRequireLight'),
      landmarkHeatEnabled: booleanRule('landmarkHeatEnabled'),
      runDeckEnabled: booleanRule('runDeckEnabled'),
      draftCardNextHand: booleanRule('draftCardNextHand'),
      hearthLightRadius: rules.hearthLightRadius === undefined
        ? defaults.hearthLightRadius
        : rules.hearthLightRadius === null
          ? null
          : (() => {
              const v = rules.hearthLightRadius;
              if (typeof v !== 'number' || !Number.isFinite(v) || v < 0.8 || v > 5) {
                throw new Error(`${path}.rules.hearthLightRadius must be a number from 0.8 to 5 or null`);
              }
              return v;
            })(),
      contestedStrongholdsEnabled: booleanRule('contestedStrongholdsEnabled'),
      richOuterGroundEnabled: booleanRule('richOuterGroundEnabled'),
      buildingUpgradesEnabled: booleanRule('buildingUpgradesEnabled'),
      trainingEnabled: booleanRule('trainingEnabled'),
    }),
  };
}

export function parseUpgradeMatrixPlan(value: unknown) {
  const { rules, ...cases } = object(value, 'matrix', ['rules', 'seedSets', 'charters', 'seasons', 'strategies']);
  const profile = { name: 'Matrix base', rules };
  const plan = parseComparisonPlan({ ...cases, baseline: profile, candidate: profile });
  return {
    rules: plan.baseline.rules,
    seedSets: plan.seedSets,
    charters: plan.charters,
    seasons: plan.seasons,
    strategies: plan.strategies,
  };
}

export function parseComparisonPlan(value: unknown): ComparisonPlan {
  const plan = object(value, 'plan', ['baseline', 'candidate', 'seedSets', 'charters', 'seasons', 'strategies']);
  if (!Array.isArray(plan.seedSets) || plan.seedSets.length === 0) throw new Error('plan.seedSets must be a non-empty list');
  const seedSets = plan.seedSets.map((entry, index) => {
    const path = `plan.seedSets[${index}]`;
    const fields = object(entry, path, ['name', 'baseSeed', 'count', 'seeds']);
    const label = name(fields.name, `${path}.name`);
    if (fields.seeds !== undefined) {
      if (!Array.isArray(fields.seeds) || fields.seeds.length === 0 || fields.baseSeed !== undefined || fields.count !== undefined) {
        throw new Error(`${path} must supply either a non-empty seeds list or baseSeed and count`);
      }
      return { name: label, seeds: fields.seeds.map((seed, i) => integer(seed, `${path}.seeds[${i}]`, 0)) };
    }
    const base = integer(fields.baseSeed, `${path}.baseSeed`, 0);
    const count = integer(fields.count, `${path}.count`, 1, Math.floor((MAX_SEED - base) / SEED_STRIDE) + 1);
    return { name: label, seeds: Array.from({ length: count }, (_, i) => base + SEED_STRIDE * i) };
  });
  if (new Set(seedSets.map(set => set.name)).size !== seedSets.length) throw new Error('Seed set names must be unique');
  const seeds = seedSets.flatMap(set => set.seeds);
  if (new Set(seeds).size !== seeds.length) throw new Error('Seed sets overlap');
  return {
    baseline: profile(plan.baseline, 'plan.baseline'),
    candidate: profile(plan.candidate, 'plan.candidate'),
    seedSets,
    charters: choices(plan.charters, ALL_CHARTER_IDS, 'plan.charters'),
    seasons: choices(plan.seasons ?? ['autumn'], Object.keys(SEASON_THEMES) as SeasonTheme[], 'plan.seasons'),
    strategies: choices(plan.strategies, STRATEGIES, 'plan.strategies'),
  };
}
