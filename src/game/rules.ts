import {
  ACORN_TOWER_DAMAGE,
  ACORN_TOWER_RANGE,
  BEEHIVE_CROW_MULT,
  BEEHIVE_DAMAGE,
  ENEMY_SPECS,
  HIGH_GROUND_ELEVATION,
  HILL_TOP,
  HIGH_GROUND_RANGE_BONUS,
  RUN_MOLE_SURFACE_TILES,
  gridDist,
} from './constants';
import { WEAVE_BUILDINGS, weaveReach, type WeaveBuilding, WEAVE_FLIPS_IN_PLAY, type WeaveFlip } from './weave';
import type { GridPos } from './types';
import type {
  BossArcId,
  Card,
  CardKind,
  Rarity,
  RelicId,
  RunRuleId,
  SpecialId,
} from './runTypes';
import type { BossEnemyKind, DamageSourceId, EnemyKind, RunRaiderKind } from './types';

export const GAME_TITLE = 'Unfaded Wood';
export const GAME_TAGLINE = 'Shape the paths. Keep the warmth.';
export const RUN_MAX_DAYS = 9;
export const RUN_STARTING_FIRE_HP = 10;
export const RUN_STARTING_BERRIES = 5;
export const RUN_BUILD_COST = 0;
export const RUN_LANTERN_BUILD_COST = 0;
/** Day 1 teaches the basics. The run rule is chosen once the player has seen a night. */
export const RUN_RULE_CHOICE_DAY = 2;
export const RUN_DRAFT_DAYS: readonly number[] = [2, 3, 5, 7];
/** Fire health restored after surviving the mid-run boss. */
export const RUN_MIDBOSS_DAY = 5;
export const RUN_MIDBOSS_HEAL = 3;
/** Each boss in a pair hits the Fire for this much. */
export const RUN_TWIN_BOSS_FIRE_DAMAGE = 2;
export const RUN_TWIN_BOSS_HP_SCALE = 0.54;
export const RUN_HAND_SIZE = 4;
export const RUN_PLAYS_PER_DAY = 2;
export const RUN_EXTRA_PLAY_BASE_COST = 3;
export const RUN_EXTRA_PLAY_STEP = 1;

// Run-defining rule constants (single source of truth).
// Every rule has a gain that rewards its own plan, and a cost that hurts plain Acorn Towers on a long path.
// *_DAMAGE_MULT below 1 is a cost: it scales what that building deals while the rule is active.
export const RUN_EMPTY_PATH_BRAMBLE_DPS = 6;
/** Empty Path: Acorn Towers and Beehives directly beside a path. */
export const RUN_EMPTY_PATH_BESIDE_PATH_DAMAGE_MULT = 0.5;
export const RUN_CROSSFIRE_RANGE = 5.0;
export const RUN_CROSSFIRE_DAMAGE_MULT = 0.88;
export const RUN_CROSSFIRE_HIVE_DAMAGE_MULT = 0.88;
export const RUN_LAST_LIGHT_BLAST_DAMAGE = 120;
export const RUN_LAST_LIGHT_ACORN_DAMAGE_MULT = 0.62;
export const RUN_LAST_LIGHT_BLAST_RADIUS = 2.8;
export const RUN_LAST_LIGHT_BLAST_STUN = 2.5;
export const RUN_LAST_LIGHT_TRIGGER_RADIUS = 1.75;
export const RUN_LAST_LIGHT_ARM_PER_DAY = 1;
export const RUN_LAST_LIGHT_ARM_LATE_PER_DAY = 2;
export const RUN_LAST_LIGHT_BLAST_BERRIES = 4;
export const RUN_BURNING_ROAD_BASE_DPS = 8;
export const RUN_BURNING_ROAD_PER_TILE_DPS = 2;
export const RUN_BURNING_ROAD_MAX_RUN = 5;
export const RUN_BURNING_ROAD_ACORN_DAMAGE_MULT = 0.65;
export const RUN_BURNING_ROAD_HIVE_DAMAGE_MULT = 0.85;
export const RUN_THORN_GARDEN_DAMAGE = 32;
export const RUN_THORN_GARDEN_RANGE = 2.9;
export const RUN_THORN_GARDEN_INTERVAL = 1.05;
export const RUN_THORN_GARDEN_YIELD_PENALTY = 1;
export const RUN_THORN_GARDEN_ACORN_DAMAGE_MULT = 0.55;
export const RUN_GREAT_SWARM_DAMAGE_MULT = 1.7;
export const RUN_GREAT_SWARM_ACORN_DAMAGE_MULT = 0.5;
/** Damage scale for every Acorn Tower under a rule. Rules not listed leave it alone. */
export const RUN_RULE_ACORN_DAMAGE_MULT: Partial<Record<RunRuleId, number>> = {
  burning_road: RUN_BURNING_ROAD_ACORN_DAMAGE_MULT,
  crossfire: RUN_CROSSFIRE_DAMAGE_MULT,
  last_light: RUN_LAST_LIGHT_ACORN_DAMAGE_MULT,
  thorn_garden: RUN_THORN_GARDEN_ACORN_DAMAGE_MULT,
  great_swarm: RUN_GREAT_SWARM_ACORN_DAMAGE_MULT,
};
/** Damage scale for every Beehive under a rule. Great Swarm's boost is separate. */
export const RUN_RULE_HIVE_DAMAGE_MULT: Partial<Record<RunRuleId, number>> = {
  burning_road: RUN_BURNING_ROAD_HIVE_DAMAGE_MULT,
  crossfire: RUN_CROSSFIRE_HIVE_DAMAGE_MULT,
};
/** "35% less damage" for a 0.65 multiplier. */
export function describeDamageCut(mult: number): string {
  return `${Math.round((1 - mult) * 100)}% less damage`;
}
/** The Acorn Tower and Beehive cuts as one sentence, said once when they are equal. */
export function describeBuildingCuts(acorn: number, hive: number): string {
  if (acorn === hive) return `Acorn Towers and Beehives do ${describeDamageCut(acorn)}`;
  return `Acorn Towers do ${describeDamageCut(acorn)} and Beehives ${describeDamageCut(hive)}`;
}
export const RUN_ENEMY_HP_GROWTH = 0.162;

export function getEnemyHpScale(day: number): number {
  return day <= RUN_MAX_DAYS
    ? 1 + (day - 1) * RUN_ENEMY_HP_GROWTH
    : (1 + (RUN_MAX_DAYS - 1) * RUN_ENEMY_HP_GROWTH) * Math.pow(1.12, day - RUN_MAX_DAYS);
}

export function getLastLightArmsForDay(day: number): number {
  return day >= 4 ? RUN_LAST_LIGHT_ARM_LATE_PER_DAY : RUN_LAST_LIGHT_ARM_PER_DAY;
}

export const RUN_DRAFT_SKIP_BONUS = 2;
export const RUN_POCKET_COST = 1;
export const RUN_SKIP_BASE_COST = 2;
export const RUN_LANTERN_HP_MULT = 1.5;
export const RUN_TARGET_RANGE_EPS = 0.04;
export const RUN_FIRST_ENEMY_ARRIVAL = 1.15;
export const RUN_INTRO_WEASEL_INTERVAL = 0.85;
export const RUN_BASE_DAWN_INCOME = 2;
export const RUN_LINK_RANGE = 2.5;

// Solo-board combat & economy tuning constants (single source of truth).
export const RUN_ENEMY_SPEED_MULT = 0.78;
export const RUN_MIN_SPEED_MULT = 0.52;
export const RUN_BOSS_MIN_SPEED_MULT = 0.72;
export const RUN_ENEMY_HP_MULT: Readonly<Record<EnemyKind, number>> = {
  boar: 0.6,
  mole: 0.8,
  weasel: 0.75,
  stoat: 0.9,
  crow: 0.8,
  stoat_boss: 0.95,
  briarback_boss: 1.0,
  crow_boss: 0.95,
  gale_boss: 1.0,
  brute_boss: 0.85,
};
export const RUN_BEEHIVE_GROUND_MULT = 0.75;
export const RUN_BRIDGE_SPEED_MULT = 0.65; // 35% slow
export const RUN_BRAMBLE_GATE_SPEED_MULT = 0.75; // 25% slow
export const RUN_BRAMBLE_GATE_DAMAGE = 18;
export const RUN_BARRICADE_SPEED_MULT = 0.5; // 50% slow
export const RUN_BARRICADE_DAMAGE = 8;
export const RUN_PRISM_WIRE_DPS = 40;
export const RUN_WATCHFIRE_DAMAGE = 18;
export const RUN_WATCHFIRE_INTERVAL = 0.9;
export const RUN_WATCHFIRE_RANGE = 2.0;
export const RUN_RIVER_SPLASH_DPS = 12;
export const RUN_SHORT_WICK_DAMAGE = 45;
export const RUN_SHORT_WICK_STUN = 2.0;
export const RUN_SHORT_WICK_RADIUS = 2.4;
export const RUN_FLARE_RELIGHT_DELAY = 5.0;
export const RUN_FLARE_BLAST_DAMAGE = 10;
export const RUN_FLARE_BLAST_STUN = 1.0;
export const RUN_FLARE_BLAST_RADIUS = 2.0;
export const RUN_ARC_CONDUIT_BASE_DPS = 18;
export const RUN_ARC_CONDUIT_PER_LOOP_DPS = 14;
export const RUN_ARC_CONDUIT_MAX_LOOPS = 4;
export const RUN_ROYAL_JELLY_BERRY_STEP = 3;
export const RUN_ROYAL_JELLY_RATE_PER_STEP = 0.25;
export const RUN_ROYAL_JELLY_MAX_STEPS = 4;
export const RUN_ROYAL_JELLY_CROW_BERRY = 1;
export const RUN_RICOCHET_DAMAGE_MULT = 0.65;
export const RUN_RICOCHET_RANGE = 2.6;
export const RUN_EMBER_BERRIES_PER_PUT_OUT = 2;
export const RUN_LOOP_RESONANCE_LOOPS_PER_SHOT = 2;
export const RUN_LOOP_RESONANCE_MAX_BONUS = 2;
export const RUN_THORN_ORCHARD_BASE_DAMAGE = 10;
export const RUN_THORN_ORCHARD_PER_PATCH_DAMAGE = 7;
export const RUN_THORN_ORCHARD_MAX_PATCHES = 5;
export const RUN_THORN_ORCHARD_RANGE = 2.4;
export const RUN_THORN_ORCHARD_INTERVAL = 1.05;
export const RUN_SWITCHBACK_BASE_DAMAGE = 8;
export const RUN_SWITCHBACK_PER_CORNER_DAMAGE = 3;
export const RUN_SWITCHBACK_MAX_CORNERS = 6;
export const RUN_SWITCHBACK_STUN = 0.3;
export const RUN_TIDEBREAKER_DAMAGE = 10;
export const RUN_TIDEBREAKER_COOLDOWN = 0.6;
export const RUN_DRAFT_RARE_CHANCE = 0.45;
/** From this Dawn on, a run that has not been offered a Rare gets one. */
export const RUN_DRAFT_RARE_BY_DAY = 5;
export const RUN_WINDING_CORNER_SLOW = 0.03;
export const RUN_WINDING_MAX_SLOW = 0.24;
export const RUN_PATCH_BASE_YIELD = 1;
export const RUN_PATCH_CREEK_BONUS = 1;
export const RUN_LOOP_PATCH_BONUS = 1;
export const RUN_LOOP_FIRE_RATE_BONUS = 0.3;
export const RUN_BELL_POST_FIRE_RATE_BONUS = 0.55;
export const RUN_BELL_POST_RANGE = 2.0;
export const RUN_OVERGROWTH_FIRE_RATE_BONUS = 0.35;
export const RUN_GOLDEN_LINK_LOOP_BONUS = 2;
export const RUN_GOLDEN_LINK_MAX_LOOPS = 3;
export const RUN_MILLWHEEL_MAX_BONUS = 4;
export const RUN_BRIAR_HIVE_SPEED_MULT = 0.8; // 20% slow
export const RUN_BRIAR_HIVE_GROUND_MULT = 0.8; // vs RUN_BEEHIVE_GROUND_MULT for a plain Beehive
export const RUN_LOOKOUT_SHOT_MULT = 0.7;
/** Acorn Tower damage on high ground. */
export const RUN_HIGH_GROUND_DAMAGE_MULT = 1.15;

export const RUN_DEFAULT_SEEDS: readonly { seed: number; label: string; note: string; flip: WeaveFlip | null }[] = [
  { seed: 14, label: 'Bramble Hollow', note: 'Mostly brambles. Moles raid here.', flip: null },
  { seed: 1, label: 'Stone Ledges', note: 'Mostly high ground. Boars raid here.', flip: null },
  { seed: 12, label: 'Thorny Delta', note: 'Mostly brambles. Boars raid here.', flip: 'thorn' },
  { seed: 9003, label: 'High Clearing', note: 'Mostly high ground. Moles raid here.', flip: 'bees' },
];

/** A starting deck entry: a plain building, or a special card. */
export type StartingCard = 'lantern' | 'acorn' | 'hive' | 'patch' | SpecialId;

/** The deck every run starts with. */
export const RUN_STARTING_DECK: readonly StartingCard[] = [
  'lantern', 'lantern', 'acorn', 'acorn', 'acorn', 'hive', 'patch', 'patch',
];

export const RUN_RELIC_SPECS: Record<
  RelicId,
  { id: RelicId; name: string; shortDesc: string; rarity: Rarity }
> = {
  winding_curse: {
    id: 'winding_curse',
    name: 'Winding Curse',
    shortDesc: `Each corner on a path slows raiders on it by ${Math.round(RUN_WINDING_CORNER_SLOW * 100)}% (up to ${Math.round(RUN_WINDING_MAX_SLOW * 100)}%).`,
    rarity: 'common',
  },
  crow_berries: {
    id: 'crow_berries',
    name: 'Crow Berries',
    shortDesc: 'Each Crow stopped earns +1 berry at Dawn.',
    rarity: 'common',
  },
  golden_link: {
    id: 'golden_link',
    name: 'Golden Link',
    shortDesc: `Each Light Loop earns +${RUN_GOLDEN_LINK_LOOP_BONUS} berries at Dawn (up to +${RUN_GOLDEN_LINK_LOOP_BONUS * RUN_GOLDEN_LINK_MAX_LOOPS}).`,
    rarity: 'common',
  },
  overgrowth: {
    id: 'overgrowth',
    name: 'Overgrowth',
    shortDesc: `Towers next to a Berry Patch shoot ${Math.round(RUN_OVERGROWTH_FIRE_RATE_BONUS * 100)}% faster.`,
    rarity: 'common',
  },
  royal_jelly: {
    id: 'royal_jelly',
    name: 'Royal Jelly',
    shortDesc: `Every ${RUN_ROYAL_JELLY_BERRY_STEP} berries you hold makes Beehives ${Math.round(RUN_ROYAL_JELLY_RATE_PER_STEP * 100)}% faster (up to ${Math.round(RUN_ROYAL_JELLY_MAX_STEPS * RUN_ROYAL_JELLY_RATE_PER_STEP * 100)}%).`,
    rarity: 'rare',
  },
  bouncing_acorns: {
    id: 'bouncing_acorns',
    name: 'Bouncing Acorns',
    shortDesc: `Acorns hitting a slowed raider bounce to another raider in light (${Math.round(RUN_RICOCHET_DAMAGE_MULT * 100)}% damage).`,
    rarity: 'rare',
  },
  ember_berries: {
    id: 'ember_berries',
    name: 'Ember Berries',
    shortDesc: `Each Lantern lost at night earns +${RUN_EMBER_BERRIES_PER_PUT_OUT} berries at Dawn.`,
    rarity: 'rare',
  },
  loop_power: {
    id: 'loop_power',
    name: 'Loop Power',
    shortDesc: `Towers inside a Light Loop fire +1 extra shot per ${RUN_LOOP_RESONANCE_LOOPS_PER_SHOT} Light Loops (up to +${RUN_LOOP_RESONANCE_MAX_BONUS}).`,
    rarity: 'rare',
  },
  tidebreaker: {
    id: 'tidebreaker',
    name: 'Tidebreaker',
    shortDesc: `When a raider crosses a Bridge, raiders on every other Bridge take ${RUN_TIDEBREAKER_DAMAGE} damage.`,
    rarity: 'rare',
  },
};

export const RUN_RELIC_IDS: RelicId[] = Object.keys(RUN_RELIC_SPECS) as RelicId[];

export const RUN_SPECIAL_SPECS: Record<
  SpecialId,
  {
    id: SpecialId;
    cardKind: CardKind;
    name: string;
    shortDesc: string;
    tileId: Card['tileId'];
    rarity: Rarity;
  }
> = {
  prism_post: {
    id: 'prism_post',
    cardKind: 'lantern',
    name: 'Prism Post',
    shortDesc: `A Lantern whose links burn raiders (${RUN_PRISM_WIRE_DPS} damage/sec).`,
    tileId: 'lantern',
    rarity: 'common',
  },
  millwheel: {
    id: 'millwheel',
    cardKind: 'patch',
    name: 'Millwheel Patch',
    shortDesc: `+1 berry per Bridge at Dawn (max +${RUN_MILLWHEEL_MAX_BONUS}) while lit.`,
    tileId: 'berry_patch',
    rarity: 'common',
  },
  bramble_gate: {
    id: 'bramble_gate',
    cardKind: 'path',
    name: 'Bramble Gate',
    shortDesc: `Hurts each raider once (${RUN_BRAMBLE_GATE_DAMAGE} damage) and slows ${Math.round((1 - RUN_BRAMBLE_GATE_SPEED_MULT) * 100)}%.`,
    tileId: 'path',
    rarity: 'common',
  },
  briar_hive: {
    id: 'briar_hive',
    cardKind: 'hive',
    name: 'Briar Hive',
    shortDesc: `Hunts Crows first, slows ${Math.round((1 - RUN_BRIAR_HIVE_SPEED_MULT) * 100)}%, double shot beside a Patch.`,
    tileId: 'beehive',
    rarity: 'common',
  },
  watchfire: {
    id: 'watchfire',
    cardKind: 'lantern',
    name: 'Watchfire',
    shortDesc: `A Lantern that burns nearby raiders (${RUN_WATCHFIRE_DAMAGE} damage).`,
    tileId: 'lantern',
    rarity: 'common',
  },
  lookout: {
    id: 'lookout',
    cardKind: 'acorn',
    name: 'Lookout Tower',
    shortDesc: `Fires 2 acorns (${Math.round(RUN_LOOKOUT_SHOT_MULT * 100)}% damage) on high ground or by a corner.`,
    tileId: 'acorn_tower',
    rarity: 'common',
  },
  lantern_bridge: {
    id: 'lantern_bridge',
    cardKind: 'path',
    name: 'Lantern Bridge',
    shortDesc: 'Extends a path over water or land and shines like a Lantern.',
    tileId: 'path',
    rarity: 'common',
  },
  barricade: {
    id: 'barricade',
    cardKind: 'path',
    name: 'Barricade',
    shortDesc: `Slows raiders ${Math.round((1 - RUN_BARRICADE_SPEED_MULT) * 100)}% and hurts each once (${RUN_BARRICADE_DAMAGE} damage).`,
    tileId: 'path',
    rarity: 'common',
  },
  bell_post: {
    id: 'bell_post',
    cardKind: 'lantern',
    name: 'Bell Post',
    shortDesc: `A Lantern that makes nearby towers shoot ${Math.round(RUN_BELL_POST_FIRE_RATE_BONUS * 100)}% faster.`,
    tileId: 'lantern',
    rarity: 'common',
  },
  flare_post: {
    id: 'flare_post',
    cardKind: 'lantern',
    name: 'Flare Post',
    shortDesc: `Relights once per night after ${RUN_FLARE_RELIGHT_DELAY}s, blasting raiders (${RUN_FLARE_BLAST_DAMAGE} damage, stun).`,
    tileId: 'lantern',
    rarity: 'rare',
  },
  spark_lantern: {
    id: 'spark_lantern',
    cardKind: 'lantern',
    name: 'Spark Lantern',
    shortDesc: `In a Loop, all Loop links burn raiders (${RUN_ARC_CONDUIT_BASE_DPS} + ${RUN_ARC_CONDUIT_PER_LOOP_DPS} damage/sec per Loop, max ${RUN_ARC_CONDUIT_MAX_LOOPS}).`,
    tileId: 'lantern',
    rarity: 'rare',
  },
  thorn_orchard: {
    id: 'thorn_orchard',
    cardKind: 'patch',
    name: 'Thorn Orchard',
    shortDesc: `0 base berries. Fires thorns (${RUN_THORN_ORCHARD_BASE_DAMAGE} + ${RUN_THORN_ORCHARD_PER_PATCH_DAMAGE} damage per lit Patch, max ${RUN_THORN_ORCHARD_MAX_PATCHES}).`,
    tileId: 'berry_patch',
    rarity: 'rare',
  },
  corner_trap: {
    id: 'corner_trap',
    cardKind: 'path',
    name: 'Corner Trap',
    shortDesc: `Hits each raider once (${RUN_SWITCHBACK_BASE_DAMAGE} + ${RUN_SWITCHBACK_PER_CORNER_DAMAGE} per corner, max ${RUN_SWITCHBACK_MAX_CORNERS}) and stuns ${RUN_SWITCHBACK_STUN}s.`,
    tileId: 'path',
    rarity: 'rare',
  },
};

export const RUN_SPECIAL_IDS: SpecialId[] = Object.keys(RUN_SPECIAL_SPECS) as SpecialId[];

export const RUN_CARD_SPECS: Record<
  CardKind,
  { kind: CardKind; name: string; shortDesc: string; tileId: Card['tileId'] }
> = {
  path: {
    kind: 'path',
    name: 'Path',
    shortDesc: 'Weave it in and out of reach so buildings hit more than once.',
    tileId: 'path',
  },
  lantern: {
    kind: 'lantern',
    name: 'Lantern',
    shortDesc: 'Lights more ground. Buildings only hit raiders in light.',
    tileId: 'lantern',
  },
  acorn: {
    kind: 'acorn',
    name: 'Acorn Tower',
    shortDesc: `Long reach. Hits for ${WEAVE_BUILDINGS.acorn.damage} each time raiders walk into reach.`,
    tileId: 'acorn_tower',
  },
  hive: {
    kind: 'hive',
    name: 'Beehive',
    shortDesc: `Short reach. Hits for ${WEAVE_BUILDINGS.hive.damage} each time raiders walk into reach.`,
    tileId: 'beehive',
  },
  patch: {
    kind: 'patch',
    name: 'Berry Patch',
    shortDesc: `Earns ${RUN_PATCH_BASE_YIELD} berry at Dawn. +${RUN_PATCH_CREEK_BONUS} by a creek, +${RUN_LOOP_PATCH_BONUS} in a Loop.`,
    tileId: 'berry_patch',
  },
};

export interface RunRuleSpec {
  id: RunRuleId;
  name: string;
  tagline: string;
  shortDesc: string;
  pills: readonly string[];
  accent: string;
}

export const RUN_RULE_SPECS: Record<RunRuleId, RunRuleSpec> = {
  empty_path: {
    id: 'empty_path',
    name: 'The Empty Path',
    tagline: 'Wild brambles',
    shortDesc: `Brambles on empty ground beside paths hurt raiders. Towers and Beehives right beside a path do ${describeDamageCut(RUN_EMPTY_PATH_BESIDE_PATH_DAMAGE_MULT)}.`,
    pills: ['Leave space beside paths'],
    accent: '#6E9A54',
  },
  crossfire: {
    id: 'crossfire',
    name: 'The Crossfire',
    tagline: 'Piercing lanes',
    shortDesc: `Acorn Towers shoot through every raider in line, but only along rows and columns. ${describeBuildingCuts(RUN_CROSSFIRE_DAMAGE_MULT, RUN_CROSSFIRE_HIVE_DAMAGE_MULT)}.`,
    pills: ['Line towers up with paths'],
    accent: '#D8963C',
  },
  last_light: {
    id: 'last_light',
    name: 'The Last Light',
    tagline: 'Trap lanterns',
    shortDesc: `Turn Lanterns into traps that blast raiders, pay berries and relight at Dawn. Acorn Towers do ${describeDamageCut(RUN_LAST_LIGHT_ACORN_DAMAGE_MULT)}.`,
    pills: [`Set Lantern traps for +${RUN_LAST_LIGHT_BLAST_BERRIES} berries`],
    accent: '#C95A3A',
  },
  burning_road: {
    id: 'burning_road',
    name: 'The Burning Road',
    tagline: 'Straight flames',
    shortDesc: `Straight stretches of path burn raiders, hotter the longer they are. ${describeBuildingCuts(RUN_BURNING_ROAD_ACORN_DAMAGE_MULT, RUN_BURNING_ROAD_HIVE_DAMAGE_MULT)}.`,
    pills: ['Build long, straight paths'],
    accent: '#D4622C',
  },
  thorn_garden: {
    id: 'thorn_garden',
    name: 'The Thorn Garden',
    tagline: 'Armed harvest',
    shortDesc: `Berry Patches shoot thorns at raiders. Acorn Towers do ${describeDamageCut(RUN_THORN_GARDEN_ACORN_DAMAGE_MULT)}, and a Patch that shoots earns ${RUN_THORN_GARDEN_YIELD_PENALTY} less berry.`,
    pills: ['Plant Patches near paths'],
    accent: '#8C5B6E',
  },
  great_swarm: {
    id: 'great_swarm',
    name: 'The Great Swarm',
    tagline: 'Shared light net',
    shortDesc: `Beehives hit harder and reach any raider in your light. Acorn Towers do ${describeDamageCut(RUN_GREAT_SWARM_ACORN_DAMAGE_MULT)}.`,
    pills: ['Build Beehives and spread light'],
    accent: '#C79B2E',
  },
};

export const RUN_RULE_IDS: RunRuleId[] = [
  'empty_path',
  'crossfire',
  'last_light',
  'burning_road',
  'thorn_garden',
  'great_swarm',
];

/** Deterministic 3-of-6 opening rule offer for a run seed (does not consume deck RNG). */
export function rollRunRuleChoices(seed: number, count = 3): RunRuleId[] {
  const pool = RUN_RULE_IDS.slice();
  let s = ((seed >>> 0) ^ 0x51a7c3d1) >>> 0;
  const next = () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(next() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool.slice(0, Math.min(count, pool.length));
}

export interface BossArcSpec {
  id: BossArcId;
  name: string;
  tagline: string;
  day5: { kind: BossEnemyKind; count: number; title: string };
  day9: { kind: BossEnemyKind; count: number; title: string };
  accent: string;
}

export const RUN_BOSS_ARCS: Record<BossArcId, BossArcSpec> = {
  classic: {
    id: 'classic',
    name: 'Classic Arc',
    tagline: 'Lantern Thief → Pale Stag',
    day5: { kind: 'stoat_boss', count: 1, title: 'The Lantern Thief' },
    day9: { kind: 'briarback_boss', count: 1, title: 'The Pale Stag' },
    accent: '#8E2B4E',
  },
  sky: {
    id: 'sky',
    name: 'Sky Arc',
    tagline: 'Crow Matriarch → Gale Warden',
    day5: { kind: 'crow_boss', count: 1, title: 'Crow Matriarch' },
    day9: { kind: 'gale_boss', count: 1, title: 'Gale Warden' },
    accent: '#4E7B9C',
  },
  siege: {
    id: 'siege',
    name: 'Siege Arc',
    tagline: 'Twin Raccoons → Rootbound Brute',
    day5: { kind: 'stoat_boss', count: 2, title: 'Twin Raccoons' },
    day9: { kind: 'brute_boss', count: 1, title: 'Rootbound Brute' },
    accent: '#6F5842',
  },
};

/** Player-facing enemy name. Bosses that come in pairs share a name with their wave. */
export function getEnemyName(kind: EnemyKind, bossCount = 1): string {
  return kind === 'stoat_boss' && bossCount > 1 ? 'Twin Raccoon' : ENEMY_SPECS[kind].name;
}

export function getEnemyFireDamage(kind: EnemyKind, bossCount = 1): number {
  return kind.endsWith('_boss') && bossCount > 1 ? RUN_TWIN_BOSS_FIRE_DAMAGE : ENEMY_SPECS[kind].fireDamage;
}

export function getEnemyBlurb(kind: EnemyKind, bossCount = 1): string {
  switch (kind) {
    case 'weasel': return 'Weasels follow the path to the Fire.';
    case 'boar': return 'Boars speed up on straight path. Every corner slows them down.';
    case 'mole': return `Moles tunnel under the path and come up ${RUN_MOLE_SURFACE_TILES} tiles from the Fire. Defend close to the Fire.`;
    case 'stoat': return 'Raccoons stop to put out nearby Lanterns.';
    case 'crow': return 'Crows fly over paths to raid Berry Patches. With none left, they hit the Fire.';
    case 'stoat_boss': return bossCount > 1
      ? 'Twin Raccoons split up across your paths and put out Lanterns.'
      : 'The Lantern Thief follows the shortest path and puts out Lanterns.';
    case 'briarback_boss': return 'The Pale Stag charges down the shortest path to the Fire.';
    case 'crow_boss': return 'The Crow Matriarch flies straight over paths to the Fire.';
    case 'gale_boss': return 'The Gale Warden flies straight over paths to the Fire.';
    case 'brute_boss': return 'The Rootbound Brute marches slowly down the shortest path.';
  }
}

export const RUN_RAIDER_KINDS: readonly RunRaiderKind[] = ['boar', 'mole'];

/** This run's special raider (does not consume deck RNG). */
export function rollRunRaider(seed: number): RunRaiderKind {
  let s = ((seed >>> 0) ^ 0x6d2b79f5) >>> 0;
  s = Math.imul(s ^ (s >>> 15), 0x2c1b3c6d) >>> 0;
  s = Math.imul(s ^ (s >>> 12), 0x297a2d39) >>> 0;
  return RUN_RAIDER_KINDS[((s ^ (s >>> 15)) >>> 0) % RUN_RAIDER_KINDS.length];
}

const FLIP_ROLL: readonly (WeaveFlip | null)[] = [null, ...WEAVE_FLIPS_IN_PLAY];
/** The rule a map changes, if any. */
export function flipFor(seed: number): WeaveFlip | null {
  const known = RUN_DEFAULT_SEEDS.find((m) => m.seed === seed);
  if (known) return known.flip;
  return FLIP_ROLL[((Math.imul((seed ^ 0x3c6ef372) >>> 0, 0x9e3779b1) >>> 0) >>> 16) % FLIP_ROLL.length];
}

export const RUN_BOSS_ARC_IDS: BossArcId[] = ['classic', 'sky', 'siege'];

export function rollBossArc(seed: number): BossArcId {
  const s = ((seed >>> 0) ^ 0x2c1b3c6d) >>> 0;
  return RUN_BOSS_ARC_IDS[s % RUN_BOSS_ARC_IDS.length];
}

/** What a draft option is good for. Drafts offer one that fits, one that answers and one that is new. */
export type DraftTag =
  | 'towers'
  | 'hives'
  | 'light'
  | 'berries'
  | 'bridges'
  | 'loops'
  | 'traps'
  | 'slow'
  | 'corners'
  | 'anti_air'
  | 'near_fire'
  | 'guard_light'
  | 'boss';

export const RUN_DRAFT_OPTION_TAGS: Record<SpecialId | RelicId, readonly DraftTag[]> = {
  prism_post: ['light', 'loops'],
  millwheel: ['berries', 'bridges'],
  bramble_gate: ['traps', 'slow'],
  briar_hive: ['hives', 'anti_air', 'slow'],
  watchfire: ['light', 'near_fire'],
  lookout: ['towers', 'corners', 'near_fire', 'boss'],
  lantern_bridge: ['bridges', 'light'],
  barricade: ['traps', 'slow'],
  bell_post: ['light', 'towers', 'near_fire', 'boss'],
  flare_post: ['light', 'guard_light'],
  spark_lantern: ['light', 'loops'],
  thorn_orchard: ['berries'],
  corner_trap: ['traps', 'corners', 'slow'],
  winding_curse: ['corners', 'slow'],
  crow_berries: ['anti_air', 'berries'],
  golden_link: ['loops', 'berries'],
  overgrowth: ['towers', 'berries'],
  royal_jelly: ['hives', 'berries'],
  bouncing_acorns: ['towers', 'bridges'],
  ember_berries: ['guard_light', 'light', 'berries'],
  loop_power: ['loops', 'towers'],
  tidebreaker: ['bridges'],
};

export const RUN_RULE_DRAFT_TAGS: Record<RunRuleId, readonly DraftTag[]> = {
  empty_path: ['corners', 'slow'],
  crossfire: ['towers'],
  last_light: ['light', 'traps', 'guard_light'],
  burning_road: ['slow'],
  thorn_garden: ['berries'],
  great_swarm: ['hives', 'light'],
};

/** Something on the board that a draft option can build on. */
export type BoardFact = 'towers' | 'hives' | 'patches' | 'bridges' | 'loops' | 'corners';

/**
 * What each draft option really acts on, so its card can name it. Tags decide what is
 * offered; this only explains an offer. Leave an option out when nothing on the board changes it.
 */
export const RUN_DRAFT_WORKS_WITH: Partial<Record<SpecialId | RelicId, {
  /** First match is shown. `min` is how many it takes before the option does anything. */
  board?: readonly { fact: BoardFact; min?: number }[];
  rules?: readonly RunRuleId[];
}>> = {
  prism_post: { rules: ['last_light', 'great_swarm'] },
  millwheel: { board: [{ fact: 'bridges' }], rules: ['thorn_garden'] },
  bramble_gate: { rules: ['empty_path', 'burning_road'] },
  briar_hive: { board: [{ fact: 'patches' }], rules: ['great_swarm', 'empty_path', 'burning_road'] },
  watchfire: { rules: ['last_light', 'great_swarm'] },
  lookout: { board: [{ fact: 'corners' }], rules: ['crossfire'] },
  lantern_bridge: { rules: ['great_swarm'] },
  barricade: { rules: ['empty_path', 'burning_road'] },
  bell_post: { board: [{ fact: 'towers' }, { fact: 'hives' }], rules: ['last_light', 'great_swarm'] },
  flare_post: { rules: ['last_light', 'great_swarm'] },
  spark_lantern: { board: [{ fact: 'loops' }], rules: ['last_light', 'great_swarm'] },
  thorn_orchard: { board: [{ fact: 'patches' }] },
  corner_trap: { board: [{ fact: 'corners' }] },
  winding_curse: { board: [{ fact: 'corners' }] },
  golden_link: { board: [{ fact: 'loops' }] },
  overgrowth: { board: [{ fact: 'patches' }], rules: ['thorn_garden'] },
  royal_jelly: { board: [{ fact: 'hives' }], rules: ['great_swarm'] },
  bouncing_acorns: { board: [{ fact: 'bridges' }, { fact: 'towers' }] },
  ember_berries: { rules: ['last_light'] },
  loop_power: { board: [{ fact: 'loops', min: RUN_LOOP_RESONANCE_LOOPS_PER_SHOT }] },
  tidebreaker: { board: [{ fact: 'bridges', min: 2 }] },
};

const BOARD_FACT_NAMES: Record<BoardFact, readonly [string, string]> = {
  towers: ['Acorn Tower', 'Acorn Towers'],
  hives: ['Beehive', 'Beehives'],
  patches: ['Berry Patch', 'Berry Patches'],
  bridges: ['Bridge', 'Bridges'],
  loops: ['Light Loop', 'Light Loops'],
  corners: ['path corner', 'path corners'],
};

/** "Works with your 3 Acorn Towers", or null when nothing true can be said. */
export function describeDraftFit(
  id: SpecialId | RelicId, board: Record<BoardFact, number>, runRule: RunRuleId | null,
): string | null {
  const works = RUN_DRAFT_WORKS_WITH[id];
  const match = works?.board?.find(({ fact, min = 1 }) => board[fact] >= min);
  if (match) {
    const n = board[match.fact];
    return `Works with your ${n} ${BOARD_FACT_NAMES[match.fact][n === 1 ? 0 : 1]}`;
  }
  return runRule && works?.rules?.includes(runRule) ? `Works with ${RUN_RULE_SPECS[runRule].name}` : null;
}

/** What helps against each raider. */
export const RUN_ENEMY_ANSWER_TAGS: Record<EnemyKind, readonly DraftTag[]> = {
  weasel: [],
  stoat: ['guard_light'],
  crow: ['anti_air'],
  boar: ['corners', 'slow'],
  mole: ['near_fire'],
  stoat_boss: ['boss', 'guard_light'],
  briarback_boss: ['boss', 'slow'],
  crow_boss: ['boss', 'anti_air'],
  gale_boss: ['boss', 'anti_air'],
  brute_boss: ['boss'],
};

export type CardFamily = 'path' | 'building';

export interface CardCategoryMeta {
  family: CardFamily;
  familyLabel: string;
  placement: string;
}

export function getCardFamily(kind: CardKind): CardFamily {
  return kind === 'path' ? 'path' : 'building';
}

export function getCardCategoryMeta(input: { kind: CardKind }): CardCategoryMeta {
  const family = getCardFamily(input.kind);
  if (family === 'path') return { family, familyLabel: 'Path', placement: 'End of path' };
  return { family, familyLabel: 'Building', placement: input.kind === 'lantern' ? 'Near your light' : 'In light' };
}

/** What a card does. A map's rule can change it. */
export function getCardShortDesc(card: Card, flip: WeaveFlip | null = null): string {
  if (flip === 'bees' && card.kind === 'hive') return `Short reach. Only stings in the dark, for ${WEAVE_BUILDINGS.hive.damage} each time raiders walk into reach.`;
  if (flip === 'bees' && card.kind === 'lantern') return 'Lights more ground. Acorn Towers need light. Beehives need the dark.';
  if (card.specialId && RUN_SPECIAL_SPECS[card.specialId]) {
    return RUN_SPECIAL_SPECS[card.specialId].shortDesc;
  }
  return RUN_CARD_SPECS[card.kind]?.shortDesc ?? card.shortDesc;
}

export function getCardBerryCost(card: Card): number {
  if (card.kind === 'path') return 0;
  if (card.kind === 'lantern') return RUN_LANTERN_BUILD_COST;
  return RUN_BUILD_COST;
}

export function getExtraPlayCost(extraPlaysToday: number): number {
  return RUN_EXTRA_PLAY_BASE_COST + Math.max(0, extraPlaysToday) * RUN_EXTRA_PLAY_STEP;
}

export function getQueueSize(day: number): number {
  return day <= 3 ? 3 : 4;
}

export function getSkipCost(skipsToday: number): number {
  return RUN_SKIP_BASE_COST + Math.max(0, skipsToday);
}

export function getTowerRange(elevation: number, kind: WeaveBuilding = 'acorn'): number {
  return weaveReach(kind, elevation >= HILL_TOP);
}

export function isWithinTowerRange(from: GridPos, to: GridPos, range: number): boolean {
  return gridDist(from, to) <= range + RUN_TARGET_RANGE_EPS;
}

export function formatDamageBreakdown(
  damageBySource: Partial<Record<DamageSourceId, number>> | undefined,
  runRule: RunRuleId | null,
  maxItems = 3,
): Array<{ label: string; amount: number }> {
  if (!damageBySource) return [];
  const buckets = new Map<string, number>();
  const add = (label: string, raw: number | undefined) => {
    const val = raw ?? 0;
    if (val <= 0) return;
    buckets.set(label, (buckets.get(label) ?? 0) + val);
  };

  if (runRule === 'crossfire') {
    add('Crossfire', damageBySource.towers);
    add('Beehives', damageBySource.hives);
  } else if (runRule === 'great_swarm') {
    add('Great Swarm', damageBySource.hives);
    add('Towers', damageBySource.towers);
  } else {
    add('Towers', (damageBySource.towers ?? 0) + (damageBySource.hives ?? 0));
  }

  const ruleLabel = runRule ? RUN_RULE_SPECS[runRule].name.replace(/^The\s+/, '') : 'Rule';
  add(ruleLabel, damageBySource.rule);
  add('Traps', damageBySource.traps);
  add('Other', damageBySource.other);

  return Array.from(buckets.entries())
    .map(([label, total]) => ({ label, amount: Math.round(total) }))
    .filter((entry) => entry.amount > 0)
    .sort((a, b) => b.amount - a.amount)
    .slice(0, maxItems);
}
