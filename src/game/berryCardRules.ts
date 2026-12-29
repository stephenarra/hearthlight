import { BERRY_CARD_COSTS, BERRY_TRAINING_COST, FEAST_OFFERING_STEP, LANDMARK_SPECS, REPAIR_COST, REPAIR_COST_PER_TILE, SPECIAL_CARD_SPECS } from './constants';
import type { CardTileKind, RunModifierId, SpecialCardId } from './types';

export type SquadUpgradeScaling = 'multiplicative' | 'additive';
export type HarvestWinMode = 'off' | 'feast' | 'dawn_streak';

export interface BerryCardRules {
  shortCampaign: boolean;
  /** Null uses the charter's regular starting berries. */
  startingBerries: number | null;
  buildingCosts: Readonly<Record<CardTileKind, number>>;
  /** Extra berries added for each prior player-built copy of the same building type (0 = flat). */
  buildingCostStep: number;
  specialCardCosts: Readonly<Record<SpecialCardId, number>>;
  trainingCost: number;
  squadUpgradeCards: boolean;
  /** Null preserves the default for the current training card format. */
  squadUpgradeFullHeal: boolean | null;
  squadUpgradeRepeatable: boolean | null;
  /** How repeat squad upgrades scale stats: compound current value or add % of base species spec. */
  squadUpgradeScaling: SquadUpgradeScaling;
  /** Extra berries added per level above 1 when upgrading a squad. */
  squadUpgradeCostStep: number;
  /** Percentage HP bonus granted by the Armor upgrade card (default 40). */
  armorBonusPercent: number;
  /** Flat % damage reduction granted to squads with at least one Armor upgrade (0-75). */
  armorDamageReductionPercent: number;
  /** Melee damage reflected to ground attackers by squads with at least one Armor upgrade. */
  armorThornsDamage: number;
  /** Whether Foragers' morning berry bonus applies before offering Feast berries. */
  gildedFeastAlwaysActive: boolean;
  /** Morning berries granted by Golden Feast (default 2). */
  gildedFeastBonusAmount: number;
  /** Whether Harvest victory uses Feast offerings (live) or consecutive high-yield dawns. */
  harvestWinMode: HarvestWinMode;
  /** Dawn berry yield required per night in dawn_streak mode. */
  harvestDawnThreshold: number;
  /** Consecutive nights meeting harvestDawnThreshold required to win in dawn_streak mode. */
  harvestDawnStreakGoal: number;
  /** Mix Armor / Attack upgrade cards into the 4-card daily hand (max 1 per hand). */
  squadUpgradesInDeck: boolean;
  /** Integer percentage chance (0-100) that a daily hand includes 1 upgrade card instead of a 4th building. */
  squadUpgradeDrawChancePercent: number;
  /** Consecutive dawns with every landmark lit to win Illumination. */
  illuminationGoal: number;
  /** Whether Stone Path / cobble_path is included in the daily draw deck. */
  cobblePathInDeck: boolean;
  /** Whether Repair also restores +1 Hearth HP (false makes Hearth damage persist). */
  repairHealsHearth: boolean;
  /** Lantern Frontier mode: free placement beside the hearth or lit posts, always-available build palette, building upgrades, and per-tile repair. */
  frontierMode: boolean;
  /** Berry cost per broken/snuffed tile when frontierMode uses per-tile repairs. */
  repairCostPerTile: number;
  /** Whether Acorn Towers can shoot flying Crows (false limits them to ground raiders so Beehives own anti-air). */
  acornTargetsFlying: boolean;
  /** Override whether dark/damaged Berry Patches pay 0 even outside Harvest raids (null follows frontierMode). */
  requireLitSafePatchForYield: boolean | null;
  /** Override whether Lookout Belfry requires an awake squad within crew radius for its bonus (null follows frontierMode: flat 1.35× vs staffed 1.5×). */
  lookoutRequiresCrew: boolean | null;
  /** Flat passive berries earned each dawn (null uses legacy escalating 3 + floor(day/2)). */
  baseBerryBonus: number | null;
  /** Bonus Dawn berries when the Hearth took zero damage that night. */
  cleanDefenseBonus: number;
  /** Dawn berries granted by the Old Watermill landmark while lit. */
  watermillYield: number;
  repairCost: number;
  feastOfferingStep: number;
  harvestGoal: number;
  patchBaseYield: number;
  litPatchBonus: number;
  specialCardsEnabled: boolean;
  waveObjectivesEnabled: boolean;
  midgameSpawnCompressionPercent: number;
  runModifiersEnabled: boolean;
  forcedRunModifier: RunModifierId | null;
  /** Depth experiment: closed lantern tether loops boost enclosed tiles (+30% tower speed, 20% ground slow, +1 patch berry). */
  lanternLoopsEnabled: boolean;
  /** Depth experiment: snuffed lanterns burst in embers (35 dmg, 40% slow for 2.5s within 2.2 tiles). */
  snuffedLanternBurst: boolean;
  /** Depth experiment: each paying Berry Patch grants adjacent towers +10% permanent damage at Dawn (max +50%). */
  patchBuffsTowers: boolean;
  /** Hard Darkness: towers and the Hollow Oak can only shoot raiders standing in light. */
  enemiesRequireLight: boolean;
  /** Landmark Heat: each lit landmark adds extra raiders to the nearest gate. */
  landmarkHeatEnabled: boolean;
  /** Optional override for the Central Hearth's base light radius (null uses HEARTH_LIGHT_RADIUS). */
  hearthLightRadius: number | null;
  /** Unified Run Deck mode: pinned Lantern Post + drawn 3-card deck hand + Night Spells + unified Dawn Card Draft (Days 1/3/5/7). */
  runDeckEnabled: boolean;
  /** Draw the drafted card in the next hand instead of waiting for a reshuffle. */
  draftCardNextHand: boolean;
  /** Contested Strongholds: dark/unclaimed landmarks actively empower raiders until claimed by light. */
  contestedStrongholdsEnabled: boolean;
  /** Rich Outer Ground: fertile outer tiles marked with gold flecks earn +2 extra Dawn berries for Berry Patches. */
  richOuterGroundEnabled: boolean;
  /** Generic Tier-2 building upgrades (cut by default for a tighter tactical core). */
  buildingUpgradesEnabled: boolean;
  /** Generic repeatable squad training button (cut by default for a tighter tactical core). */
  trainingEnabled: boolean;
}

export type BerryCardOverrides = Partial<Omit<BerryCardRules, 'buildingCosts' | 'specialCardCosts'>> & {
  buildingCosts?: Partial<Record<CardTileKind, number>>;
  specialCardCosts?: Partial<Record<SpecialCardId, number>>;
};

export const DEFAULT_BERRY_CARD_RULES: Readonly<BerryCardRules> = Object.freeze({
  shortCampaign: false,
  startingBerries: null,
  buildingCosts: Object.freeze({ ...BERRY_CARD_COSTS }),
  buildingCostStep: 0,
  specialCardCosts: Object.freeze({
    beacon_lantern: SPECIAL_CARD_SPECS.beacon_lantern.cost,
    watchfire_post: SPECIAL_CARD_SPECS.watchfire_post.cost,
    riverside_patch: SPECIAL_CARD_SPECS.riverside_patch.cost,
    bramble_patch: SPECIAL_CARD_SPECS.bramble_patch.cost,
    lookout_belfry: SPECIAL_CARD_SPECS.lookout_belfry.cost,
    briar_hive: SPECIAL_CARD_SPECS.briar_hive.cost,
    prism_post: SPECIAL_CARD_SPECS.prism_post.cost,
  }),
  trainingCost: BERRY_TRAINING_COST,
  squadUpgradeCards: false,
  squadUpgradeFullHeal: true,
  squadUpgradeRepeatable: true,
  squadUpgradeScaling: 'additive',
  squadUpgradeCostStep: 1,
  armorBonusPercent: 40,
  armorDamageReductionPercent: 25,
  armorThornsDamage: 8,
  gildedFeastAlwaysActive: false,
  gildedFeastBonusAmount: 2,
  harvestWinMode: 'dawn_streak',
  harvestDawnThreshold: 20,
  harvestDawnStreakGoal: 3,
  squadUpgradesInDeck: false,
  squadUpgradeDrawChancePercent: 70,
  illuminationGoal: 4,
  cobblePathInDeck: false,
  repairHealsHearth: false,
  frontierMode: true,
  repairCostPerTile: REPAIR_COST_PER_TILE,
  acornTargetsFlying: false,
  requireLitSafePatchForYield: true,
  lookoutRequiresCrew: true,
  baseBerryBonus: 2,
  cleanDefenseBonus: 2,
  watermillYield: LANDMARK_SPECS.abandoned_watermill.berryYield,
  repairCost: REPAIR_COST,
  feastOfferingStep: FEAST_OFFERING_STEP,
  harvestGoal: 75,
  patchBaseYield: 1,
  litPatchBonus: 1,
  specialCardsEnabled: true,
  waveObjectivesEnabled: true,
  midgameSpawnCompressionPercent: 15,
  runModifiersEnabled: true,
  forcedRunModifier: null,
  lanternLoopsEnabled: true,
  snuffedLanternBurst: false,
  patchBuffsTowers: false,
  enemiesRequireLight: true,
  landmarkHeatEnabled: false,
  hearthLightRadius: null,
  runDeckEnabled: true,
  draftCardNextHand: true,
  contestedStrongholdsEnabled: true,
  richOuterGroundEnabled: true,
  buildingUpgradesEnabled: false,
  trainingEnabled: false,
});

const SHORT_CAMPAIGN_DEFAULTS = {
  startingBerries: 6,
  illuminationGoal: 0,
  harvestWinMode: 'off',
  runDeckEnabled: false,
  runModifiersEnabled: false,
} as const satisfies BerryCardOverrides;

export function resolveBerryCardRules(overrides: BerryCardOverrides = {}): BerryCardRules {
  return {
    ...DEFAULT_BERRY_CARD_RULES,
    ...(overrides.shortCampaign ? SHORT_CAMPAIGN_DEFAULTS : {}),
    ...overrides,
    buildingCosts: { ...DEFAULT_BERRY_CARD_RULES.buildingCosts, ...overrides.buildingCosts },
    specialCardCosts: { ...DEFAULT_BERRY_CARD_RULES.specialCardCosts, ...overrides.specialCardCosts },
  };
}
