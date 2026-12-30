import {
  ACORN_TOWER_RANGE,
  HIGH_GROUND_ELEVATION,
  HIGH_GROUND_SQUIRREL_RANGE_BONUS,
  gridDist,
} from './constants';
import type { GridPos } from './types';
import type {
  Card,
  CardKind,
  KeeperId,
  NightModifierId,
  Rarity,
  RelicId,
  RunRuleId,
  SpecialId,
  TonightEffectKind,
} from './runTypes';

export const GAME_TITLE = 'Painted Light';
export const GAME_TAGLINE = 'Shape the paths. Keep the warmth.';
export const RUN_MAX_DAYS = 9;
export const RUN_STARTING_FIRE_HP = 10;
export const RUN_STARTING_BERRIES = 5;
export const RUN_BUILD_COST = 2;
export const RUN_LANTERN_BUILD_COST = 1;
export const RUN_DRAFT_DAYS: readonly number[] = [1, 3, 5, 7];
export const RUN_MODIFIER_DAYS: readonly number[] = [2, 4, 6, 8];
export const RUN_HAND_SIZE = 4;
export const RUN_PLAYS_PER_DAY = 2;
export const RUN_EXTRA_PLAY_BASE_COST = 3;
export const RUN_EXTRA_PLAY_STEP = 1;

// Run-defining rule constants (single source of truth).
export const RUN_EMPTY_PATH_BRAMBLE_DPS = 6;
export const RUN_CROSSFIRE_RANGE = 5.0;
export const RUN_CROSSFIRE_DAMAGE_MULT = 0.78;
export const RUN_LAST_LIGHT_BLAST_DAMAGE = 70;
export const RUN_LAST_LIGHT_BLAST_RADIUS = 2.8;
export const RUN_LAST_LIGHT_BLAST_STUN = 2.5;
export const RUN_LAST_LIGHT_TRIGGER_RADIUS = 1.75;
export const RUN_LAST_LIGHT_ARM_PER_DAY = 1;
export const RUN_LAST_LIGHT_ARM_LATE_PER_DAY = 2;
export const RUN_LAST_LIGHT_BLAST_BERRIES = 3;

export function getLastLightArmsForDay(day: number): number {
  return day >= 4 ? RUN_LAST_LIGHT_ARM_LATE_PER_DAY : RUN_LAST_LIGHT_ARM_PER_DAY;
}

// Dual-use "Tonight" temporary card effect constants.
export const RUN_TEMP_FIRELINE_DPS = 26;
export const RUN_TEMP_FIRELINE_HALF_LEN = 1; // up to 3 contiguous straight tiles
export const RUN_TEMP_VOLLEY_DAMAGE = 48;
export const RUN_TEMP_VOLLEY_RANGE = 5.5;
export const RUN_TEMP_BAIT_SLOW_MULT = 0.35;
export const RUN_TEMP_BAIT_SLOW_DUR = 3.0;
export const RUN_TEMP_BAIT_RADIUS = 1.05;
export const RUN_TEMP_BAIT_CHARGES = 5;
export const RUN_TEMP_SWARM_DAMAGE = 24;
export const RUN_TEMP_SWARM_INTERVAL = 0.9;
export const RUN_TEMP_BELL_STUN = 2.2;
export const RUN_TEMP_BELL_DAMAGE = 18;
export const RUN_TEMP_BELL_RADIUS = 1.9;
export const RUN_TEMP_BELL_CHARGES = 4;
export const RUN_FOG_LIGHT_MULT = 0.8;
export const RUN_HEAVY_RAIN_BRIDGE_MULT = 0.5;
export const RUN_HEAVY_RAIN_DRY_MULT = 1.1;
export const RUN_CROW_FLOCK_EXTRA_CROWS = 3;
export const RUN_HUNTERS_EXTRA_STOATS = 2;
export const RUN_NEW_MOON_PATCH_BONUS = 1;
export const RUN_DRAFT_SKIP_BONUS = 4;
export const RUN_POCKET_COST = 1;
export const RUN_SKIP_BASE_COST = 2;
export const RUN_BUY_CARD_BASE_COST = 4;
export const RUN_BUY_CARD_STEP = 1;
export const RUN_LANTERN_HP_MULT = 1.5;
export const RUN_TOWER_MOVE_COST = 4;
export const RUN_TARGET_RANGE_EPS = 0.04;
export const RUN_FIRST_ENEMY_ARRIVAL = 1.15;
export const RUN_INTRO_WEASEL_INTERVAL = 0.85;
export const RUN_BASE_DAWN_INCOME = 2;
export const RUN_LINK_RANGE = 2.5;
export const RUN_HARE_LINK_RANGE = 3.1;

// Solo-board combat & economy tuning constants (single source of truth).
export const RUN_ENEMY_SPEED_MULT = 0.78;
export const RUN_MIN_SPEED_MULT = 0.52;
export const RUN_BOSS_MIN_SPEED_MULT = 0.72;
export const RUN_ENEMY_HP_MULT: Readonly<Record<'weasel' | 'stoat' | 'crow' | 'stoat_boss' | 'briarback_boss', number>> = {
  weasel: 0.75,
  stoat: 0.9,
  crow: 0.8,
  stoat_boss: 0.95,
  briarback_boss: 1.0,
};
export const RUN_BEEHIVE_GROUND_MULT = 0.75;
export const RUN_BRIDGE_SPEED_MULT = 0.65; // 35% slow
export const RUN_BRAMBLE_GATE_SPEED_MULT = 0.75; // 25% slow
export const RUN_BRAMBLE_GATE_DAMAGE = 14;
export const RUN_BARRICADE_SPEED_MULT = 0.5; // 50% slow
export const RUN_BARRICADE_DAMAGE = 8;
export const RUN_PRISM_WIRE_DPS = 24;
export const RUN_WATCHFIRE_DAMAGE = 18;
export const RUN_WATCHFIRE_INTERVAL = 0.9;
export const RUN_WATCHFIRE_RANGE = 2.0;
export const RUN_RIVER_SPLASH_DPS = 12;
export const RUN_SHORT_WICK_DAMAGE = 45;
export const RUN_SHORT_WICK_STUN = 2.0;
export const RUN_SHORT_WICK_RADIUS = 2.4;
export const RUN_FLARE_RELIGHT_DELAY = 3.0;
export const RUN_FLARE_BLAST_DAMAGE = 35;
export const RUN_FLARE_BLAST_STUN = 1.6;
export const RUN_FLARE_BLAST_RADIUS = 2.4;
export const RUN_ARC_CONDUIT_BASE_DPS = 18;
export const RUN_ARC_CONDUIT_PER_LOOP_DPS = 14;
export const RUN_ARC_CONDUIT_MAX_LOOPS = 4;
export const RUN_ROYAL_JELLY_BERRY_STEP = 5;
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
export const RUN_SWITCHBACK_BASE_DAMAGE = 10;
export const RUN_SWITCHBACK_PER_CORNER_DAMAGE = 4;
export const RUN_SWITCHBACK_MAX_CORNERS = 6;
export const RUN_SWITCHBACK_STUN = 0.5;
export const RUN_TIDEBREAKER_DAMAGE = 10;
export const RUN_TIDEBREAKER_COOLDOWN = 0.6;
export const RUN_DRAFT_RARE_CHANCE = 0.45;
export const RUN_WINDING_CORNER_SLOW = 0.05;
export const RUN_WINDING_MAX_SLOW = 0.4;
export const RUN_PATCH_BASE_YIELD = 1;
export const RUN_PATCH_CREEK_BONUS = 1;
export const RUN_LOOP_PATCH_BONUS = 1;
export const RUN_LOOP_FIRE_RATE_BONUS = 0.3;
export const RUN_BELL_POST_FIRE_RATE_BONUS = 0.35;
export const RUN_BELL_POST_RANGE = 2.0;
export const RUN_OVERGROWTH_FIRE_RATE_BONUS = 0.2;
export const RUN_GOLDEN_LINK_LOOP_BONUS = 2;
export const RUN_GOLDEN_LINK_MAX_LOOPS = 3;
export const RUN_MILLWHEEL_MAX_BONUS = 4;
export const RUN_BRIAR_HIVE_SPEED_MULT = 0.65; // 35% slow
export const RUN_BADGER_LANTERN_HP_MULT = 1.4;
export const RUN_BADGER_SNUFF_DAMAGE = 25;
export const RUN_BADGER_SNUFF_STUN = 1.2;
export const RUN_BADGER_SNUFF_RADIUS = 1.8;
export const RUN_LOOKOUT_SHOT_MULT = 0.7;
export const RUN_SQUIRREL_RANGE_BONUS = 0.4;
export const RUN_SQUIRREL_HG_DMG_MULT = 1.25;

export const RUN_DEFAULT_SEEDS: readonly { seed: number; label: string }[] = [
  { seed: 1, label: 'Winding Creek' },
  { seed: 8, label: 'S-Bend Creek' },
  { seed: 6, label: 'North Valley' },
  { seed: 12, label: 'Forked Delta' },
  { seed: 14, label: 'Highland Ridge' },
  { seed: 2, label: 'Corner Refuge' },
  { seed: 9021, label: 'Twin Bridges' },
  { seed: 9003, label: 'Open Clearing' },
];

export const RUN_KEEPER_IDS: KeeperId[] = ['badger', 'hare', 'otter', 'squirrel'];

export const RUN_KEEPERS: Record<
  KeeperId,
  { id: KeeperId; name: string; tagline: string; shortDesc: string; accent: string }
> = {
  badger: {
    id: 'badger',
    name: 'Badger',
    tagline: 'Iron Wick',
    shortDesc: 'Tough Lanterns that burst and stun raiders when put out. Starts with Barricade in your deck.',
    accent: '#C97B32',
  },
  hare: {
    id: 'hare',
    name: 'Hare',
    tagline: 'Long Reach',
    shortDesc: 'Longer light links. Move 1 lit Lantern for free each day. Starts with Watchfire in your deck.',
    accent: '#D8A24A',
  },
  otter: {
    id: 'otter',
    name: 'Otter',
    tagline: 'River Warden',
    shortDesc: `Bridges hurt raiders crossing them (${RUN_RIVER_SPLASH_DPS} damage/sec), and creekside Berry Patches earn +1 extra berry. Starts with Lantern Bridge in your deck.`,
    accent: '#4F9DA6',
  },
  squirrel: {
    id: 'squirrel',
    name: 'Squirrel',
    tagline: 'High Watch',
    shortDesc: 'Acorn Towers reach farther and hit harder on high ground. Starts with Lookout Tower in your deck.',
    accent: '#8B9B54',
  },
};

export const RUN_RELIC_SPECS: Record<
  RelicId,
  { id: RelicId; name: string; shortDesc: string; rarity: Rarity }
> = {
  short_wick: {
    id: 'short_wick',
    name: 'Short Wick',
    shortDesc: `When a Lantern goes out, it bursts for ${RUN_SHORT_WICK_DAMAGE} damage and stuns nearby raiders for ${RUN_SHORT_WICK_STUN}s.`,
    rarity: 'common',
  },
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
  river_song: {
    id: 'river_song',
    name: 'River Song',
    shortDesc: `Bridges hurt ground raiders crossing them (${RUN_RIVER_SPLASH_DPS} damage/sec).`,
    rarity: 'common',
  },
  royal_jelly: {
    id: 'royal_jelly',
    name: 'Royal Jelly',
    shortDesc: `Crows stopped by bees earn +${RUN_ROYAL_JELLY_CROW_BERRY} berry at Dawn. Every ${RUN_ROYAL_JELLY_BERRY_STEP} berries you hold makes Beehives ${Math.round(RUN_ROYAL_JELLY_RATE_PER_STEP * 100)}% faster (up to ${Math.round(RUN_ROYAL_JELLY_MAX_STEPS * RUN_ROYAL_JELLY_RATE_PER_STEP * 100)}%).`,
    rarity: 'rare',
  },
  bouncing_acorns: {
    id: 'bouncing_acorns',
    name: 'Bouncing Acorns',
    shortDesc: `Acorns hitting a slowed raider bounce to another lit raider (${Math.round(RUN_RICOCHET_DAMAGE_MULT * 100)}% damage).`,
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

export const RUN_NIGHT_MODIFIERS: Record<
  NightModifierId,
  { id: NightModifierId; name: string; shortDesc: string }
> = {
  fog_bank: {
    id: 'fog_bank',
    name: 'Fog Bank',
    shortDesc: `Lights shrink ${Math.round((1 - RUN_FOG_LIGHT_MULT) * 100)}% tonight.`,
  },
  heavy_rain: {
    id: 'heavy_rain',
    name: 'Heavy Rain',
    shortDesc: `Bridges slow raiders ${Math.round((1 - RUN_HEAVY_RAIN_BRIDGE_MULT) * 100)}%. Dry paths are ${Math.round((RUN_HEAVY_RAIN_DRY_MULT - 1) * 100)}% faster.`,
  },
  crow_flock: {
    id: 'crow_flock',
    name: 'Crow Flock',
    shortDesc: `+${RUN_CROW_FLOCK_EXTRA_CROWS} extra Crows raid tonight.`,
  },
  lantern_hunters: {
    id: 'lantern_hunters',
    name: 'Lantern Hunters',
    shortDesc: `+${RUN_HUNTERS_EXTRA_STOATS} extra Stoats hunt Lanterns tonight.`,
  },
  new_moon: {
    id: 'new_moon',
    name: 'New Moon',
    shortDesc: `Berry Patches far from the Fire earn +${RUN_NEW_MOON_PATCH_BONUS} extra berry at Dawn.`,
  },
};

export const RUN_NIGHT_MODIFIER_IDS: NightModifierId[] = Object.keys(
  RUN_NIGHT_MODIFIERS,
) as NightModifierId[];

/** Deterministic per-seed schedule for built-in Night modifiers (does not consume gameplay RNG). */
export function rollPathNightModifiers(seed: number): Record<number, NightModifierId> {
  const pool = RUN_NIGHT_MODIFIER_IDS.slice();
  let s = ((seed >>> 0) ^ 0x9e3779b9) >>> 0;
  const next = () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(next() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  const out: Record<number, NightModifierId> = {};
  RUN_MODIFIER_DAYS.forEach((day, idx) => {
    if (pool[idx]) out[day] = pool[idx];
  });
  return out;
}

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
    shortDesc: `Lit links touching this Lantern burn ground raiders (${RUN_PRISM_WIRE_DPS} damage/sec).`,
    tileId: 'lantern',
    rarity: 'common',
  },
  millwheel: {
    id: 'millwheel',
    cardKind: 'patch',
    name: 'Millwheel Patch',
    shortDesc: `Extra +1 berry per Bridge on the map at Dawn (up to +${RUN_MILLWHEEL_MAX_BONUS}) while lit and not raided.`,
    tileId: 'berry_patch',
    rarity: 'common',
  },
  bramble_gate: {
    id: 'bramble_gate',
    cardKind: 'path',
    name: 'Bramble Gate',
    shortDesc: `Extends a path. Hurts each raider once (${RUN_BRAMBLE_GATE_DAMAGE} damage) and slows them ${Math.round((1 - RUN_BRAMBLE_GATE_SPEED_MULT) * 100)}%.`,
    tileId: 'path',
    rarity: 'common',
  },
  briar_hive: {
    id: 'briar_hive',
    cardKind: 'hive',
    name: 'Briar Hive',
    shortDesc: `Hunts Crows first, hits harder, slows raiders ${Math.round((1 - RUN_BRIAR_HIVE_SPEED_MULT) * 100)}%, and stings twice next to a Berry Patch.`,
    tileId: 'beehive',
    rarity: 'common',
  },
  watchfire: {
    id: 'watchfire',
    cardKind: 'lantern',
    name: 'Watchfire',
    shortDesc: `Burns lit ground raiders within ${RUN_WATCHFIRE_RANGE} tiles while lit (${RUN_WATCHFIRE_DAMAGE} damage).`,
    tileId: 'lantern',
    rarity: 'common',
  },
  lookout: {
    id: 'lookout',
    cardKind: 'acorn',
    name: 'Lookout Tower',
    shortDesc: `Shoots 2 acorns (${Math.round(RUN_LOOKOUT_SHOT_MULT * 100)}% damage each) on high ground or next to a path corner.`,
    tileId: 'acorn_tower',
    rarity: 'common',
  },
  lantern_bridge: {
    id: 'lantern_bridge',
    cardKind: 'path',
    name: 'Lantern Bridge',
    shortDesc: 'Extends a path on water or dry ground. Must link to your light, and lights new ground like a Lantern.',
    tileId: 'path',
    rarity: 'common',
  },
  barricade: {
    id: 'barricade',
    cardKind: 'path',
    name: 'Barricade',
    shortDesc: `Extends a path. Slows raiders ${Math.round((1 - RUN_BARRICADE_SPEED_MULT) * 100)}% and hurts each once (${RUN_BARRICADE_DAMAGE} damage).`,
    tileId: 'path',
    rarity: 'common',
  },
  bell_post: {
    id: 'bell_post',
    cardKind: 'lantern',
    name: 'Bell Post',
    shortDesc: `Lit towers within ${RUN_BELL_POST_RANGE} tiles shoot ${Math.round(RUN_BELL_POST_FIRE_RATE_BONUS * 100)}% faster.`,
    tileId: 'lantern',
    rarity: 'common',
  },
  flare_post: {
    id: 'flare_post',
    cardKind: 'lantern',
    name: 'Flare Post',
    shortDesc: `Relights itself once per night ${RUN_FLARE_RELIGHT_DELAY}s after going out, dealing ${RUN_FLARE_BLAST_DAMAGE} damage and stunning nearby raiders.`,
    tileId: 'lantern',
    rarity: 'rare',
  },
  spark_lantern: {
    id: 'spark_lantern',
    cardKind: 'lantern',
    name: 'Spark Lantern',
    shortDesc: `When inside a Light Loop, all Loop links burn ground raiders (${RUN_ARC_CONDUIT_BASE_DPS} + ${RUN_ARC_CONDUIT_PER_LOOP_DPS} damage/sec per Loop, up to ${RUN_ARC_CONDUIT_MAX_LOOPS}).`,
    tileId: 'lantern',
    rarity: 'rare',
  },
  thorn_orchard: {
    id: 'thorn_orchard',
    cardKind: 'patch',
    name: 'Thorn Orchard',
    shortDesc: `Gives 0 base berries. Fires thorns while lit and not raided (${RUN_THORN_ORCHARD_BASE_DAMAGE} + ${RUN_THORN_ORCHARD_PER_PATCH_DAMAGE} damage per lit safe Patch, up to ${RUN_THORN_ORCHARD_MAX_PATCHES}).`,
    tileId: 'berry_patch',
    rarity: 'rare',
  },
  corner_trap: {
    id: 'corner_trap',
    cardKind: 'path',
    name: 'Corner Trap',
    shortDesc: `Extends a path. Hits each raider once (${RUN_SWITCHBACK_BASE_DAMAGE} + ${RUN_SWITCHBACK_PER_CORNER_DAMAGE} per corner on this path, up to ${RUN_SWITCHBACK_MAX_CORNERS}) and stuns ${RUN_SWITCHBACK_STUN}s.`,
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
    shortDesc: 'Extend a path for free. Cross a straight creek to build a Bridge.',
    tileId: 'path',
  },
  lantern: {
    kind: 'lantern',
    name: 'Lantern',
    shortDesc: 'Permanent. Link to light new ground and close Light Loops.',
    tileId: 'lantern',
  },
  acorn: {
    kind: 'acorn',
    name: 'Acorn Tower',
    shortDesc: 'Permanent. Shoots lit ground raiders (24 dmg/shot, ~23 DPS).',
    tileId: 'acorn_tower',
  },
  hive: {
    kind: 'hive',
    name: 'Beehive',
    shortDesc: 'Permanent. Hunts Crows first (24 dmg) and chips ground (6 dmg). Twice beside a Patch.',
    tileId: 'beehive',
  },
  patch: {
    kind: 'patch',
    name: 'Berry Patch',
    shortDesc: 'Permanent. Earns +1 berry/Dawn (+2 by creek, +1 in a Light Loop).',
    tileId: 'berry_patch',
  },
  tactic: {
    kind: 'tactic',
    name: 'Tactic',
    shortDesc: 'Free one-night effect played onto an active path tile.',
    tileId: 'path',
  },
};

export const RUN_RULE_SPECS: Record<
  RunRuleId,
  { id: RunRuleId; name: string; tagline: string; shortDesc: string; accent: string }
> = {
  empty_path: {
    id: 'empty_path',
    name: 'The Empty Path',
    tagline: 'Wild brambles',
    shortDesc: `Empty dry tiles beside a path grow brambles each night (${RUN_EMPTY_PATH_BRAMBLE_DPS} damage/sec per empty tile). Buildings prevent growth.`,
    accent: '#6E9A54',
  },
  crossfire: {
    id: 'crossfire',
    name: 'The Crossfire',
    tagline: 'Piercing lanes',
    shortDesc: `Acorn Towers fire piercing shots straight down rows and columns (${RUN_CROSSFIRE_RANGE} tiles), hitting every lit raider in the line.`,
    accent: '#D8963C',
  },
  last_light: {
    id: 'last_light',
    name: 'The Last Light',
    tagline: 'Exploding lanterns',
    shortDesc: `Lanterns explode when put out (${RUN_LAST_LIGHT_BLAST_DAMAGE} damage, ${RUN_LAST_LIGHT_BLAST_STUN}s stun, +${RUN_LAST_LIGHT_BLAST_BERRIES} berries at Dawn). Arm ${RUN_LAST_LIGHT_ARM_PER_DAY} lit Lantern/day (${RUN_LAST_LIGHT_ARM_LATE_PER_DAY} on Day 4+) as a trap that relights at Dawn.`,
    accent: '#C95A3A',
  },
};

export const RUN_RULE_IDS: RunRuleId[] = ['empty_path', 'crossfire', 'last_light'];

export const RUN_TONIGHT_EFFECT_SPECS: Record<
  TonightEffectKind,
  { kind: TonightEffectKind; name: string; shortDesc: string; color: string; tileId: Card['tileId']; badge: string }
> = {
  fireline: {
    kind: 'fireline',
    name: 'Fireline',
    shortDesc: `All night · Ground only. Burns up to 3 straight path tiles (${RUN_TEMP_FIRELINE_DPS} DPS).`,
    color: '#E07D32',
    tileId: 'lantern',
    badge: 'All night',
  },
  acorn_volley: {
    kind: 'acorn_volley',
    name: 'Acorn Volley',
    shortDesc: `1× trigger · Ground & air. First raider fires a piercing line down ${RUN_TEMP_VOLLEY_RANGE} tiles (${RUN_TEMP_VOLLEY_DAMAGE} dmg).`,
    color: '#C78F42',
    tileId: 'acorn_tower',
    badge: '1× trigger',
  },
  berry_bait: {
    kind: 'berry_bait',
    name: 'Berry Bait',
    shortDesc: `${RUN_TEMP_BAIT_CHARGES} raiders · Ground only. Slows raiders crossing this tile ${Math.round((1 - RUN_TEMP_BAIT_SLOW_MULT) * 100)}% for ${RUN_TEMP_BAIT_SLOW_DUR}s.`,
    color: '#B84A5E',
    tileId: 'berry_patch',
    badge: `${RUN_TEMP_BAIT_CHARGES} raiders`,
  },
  loose_swarm: {
    kind: 'loose_swarm',
    name: 'Loose Swarm',
    shortDesc: `All night · Air first. Chases lit raiders anywhere in your light (${RUN_TEMP_SWARM_DAMAGE} dmg).`,
    color: '#D8B43C',
    tileId: 'beehive',
    badge: 'All night',
  },
  bell_stun: {
    kind: 'bell_stun',
    name: 'Stun Bell',
    shortDesc: `${RUN_TEMP_BELL_CHARGES} tolls · Ground & air. Stuns nearby raiders ${RUN_TEMP_BELL_STUN}s (${RUN_TEMP_BELL_DAMAGE} dmg).`,
    color: '#6CA6B0',
    tileId: 'lantern',
    badge: `${RUN_TEMP_BELL_CHARGES} tolls`,
  },
};

export const RUN_TACTIC_IDS: TonightEffectKind[] = [
  'fireline',
  'acorn_volley',
  'berry_bait',
  'loose_swarm',
  'bell_stun',
];

export function getCardBerryCost(card: Card): number {
  if (card.kind === 'path' || card.kind === 'tactic') return 0;
  if (card.kind === 'lantern') return RUN_LANTERN_BUILD_COST;
  return RUN_BUILD_COST;
}

export function getTonightEffectForCard(card: Card): TonightEffectKind | null {
  if (card.kind === 'tactic' && card.tacticId) return card.tacticId;
  return null;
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

export function getBuyCardCost(buysToday: number): number {
  return RUN_BUY_CARD_BASE_COST + Math.max(0, buysToday) * RUN_BUY_CARD_STEP;
}

export function getTowerRange(elevation: number, keeperId: KeeperId): number {
  return ACORN_TOWER_RANGE +
    (elevation >= HIGH_GROUND_ELEVATION ? HIGH_GROUND_SQUIRREL_RANGE_BONUS : 0) +
    (keeperId === 'squirrel' ? RUN_SQUIRREL_RANGE_BONUS : 0);
}

export function isWithinTowerRange(from: GridPos, to: GridPos, range: number): boolean {
  return gridDist(from, to) <= range + RUN_TARGET_RANGE_EPS;
}
