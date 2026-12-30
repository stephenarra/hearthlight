import {
  ACORN_TOWER_RANGE,
  HIGH_GROUND_ELEVATION,
  HIGH_GROUND_SQUIRREL_RANGE_BONUS,
  gridDist,
} from './constants';
import type { GridPos } from './types';
import type {
  ActionId,
  BossArcId,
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
import type { BossEnemyKind, DamageSourceId } from './types';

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
export const RUN_EMPTY_PATH_BRAMBLE_DPS = 5;
export const RUN_CROSSFIRE_RANGE = 5.0;
export const RUN_CROSSFIRE_DAMAGE_MULT = 0.9;
export const RUN_LAST_LIGHT_BLAST_DAMAGE = 80;
export const RUN_LAST_LIGHT_BLAST_RADIUS = 2.8;
export const RUN_LAST_LIGHT_BLAST_STUN = 2.5;
export const RUN_LAST_LIGHT_TRIGGER_RADIUS = 1.75;
export const RUN_LAST_LIGHT_ARM_PER_DAY = 1;
export const RUN_LAST_LIGHT_ARM_LATE_PER_DAY = 2;
export const RUN_LAST_LIGHT_BLAST_BERRIES = 4;
export const RUN_BURNING_ROAD_BASE_DPS = 5;
export const RUN_BURNING_ROAD_PER_TILE_DPS = 1;
export const RUN_BURNING_ROAD_MAX_RUN = 5;
export const RUN_THORN_GARDEN_DAMAGE = 26;
export const RUN_THORN_GARDEN_RANGE = 2.9;
export const RUN_THORN_GARDEN_INTERVAL = 1.05;
export const RUN_THORN_GARDEN_YIELD_PENALTY = 1;
export const RUN_GREAT_SWARM_DAMAGE_MULT = 1.45;
export const RUN_SHIFT_FIRE_RATE_BONUS = 0.6;
export const RUN_OTTER_BRIDGE_DPS = 16;
export const RUN_OTTER_BRIDGE_EXTRA_SLOW = 0.1;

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
export const RUN_ENEMY_HP_MULT: Readonly<Record<'weasel' | 'stoat' | 'crow' | BossEnemyKind, number>> = {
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
export const RUN_BADGER_LANTERN_HP_MULT = 1.2;
export const RUN_BADGER_SNUFF_DAMAGE = 18;
export const RUN_BADGER_SNUFF_STUN = 1.2;
export const RUN_BADGER_SNUFF_RADIUS = 1.8;
export const RUN_LOOKOUT_SHOT_MULT = 0.7;
export const RUN_SQUIRREL_RANGE_BONUS = 0.25;
export const RUN_SQUIRREL_HG_DMG_MULT = 1.25;

export const RUN_DEFAULT_SEEDS: readonly { seed: number; label: string; note: string }[] = [
  { seed: 1, label: 'Winding Creek', note: 'One bending creek.' },
  { seed: 12, label: 'Forked Delta', note: 'Bridges & rich mud.' },
  { seed: 14, label: 'Highland Ridge', note: 'High ground sniper cliffs.' },
  { seed: 2, label: 'Corner Refuge', note: 'Tight corner bastion.' },
  { seed: 9021, label: 'Twin Bridges', note: 'Dual river crossings.' },
  { seed: 9003, label: 'Open Clearing', note: 'Space for big loops.' },
  { seed: 701, label: 'Twin Isles', note: 'Three bands, scarce bridges.' },
  { seed: 702, label: 'Stone Gorge', note: 'Narrow cliff firing lanes.' },
  { seed: 703, label: 'Ancient Causeway', note: 'Stone road grants +1 path step.' },
  { seed: 704, label: 'Mire Pools', note: 'Interior ponds & islands.' },
  { seed: 705, label: 'Third Path', note: 'Path 3 wakes on Day 7.' },
];

export const RUN_KEEPER_IDS: KeeperId[] = ['badger', 'hare', 'otter', 'squirrel'];

export const RUN_KEEPERS: Record<
  KeeperId,
  { id: KeeperId; name: string; tagline: string; shortDesc: string; titleHint: string; accent: string }
> = {
  badger: {
    id: 'badger',
    name: 'Badger',
    tagline: 'Iron Wick',
    shortDesc: 'Tough Lanterns burst and stun raiders when put out. Starts with Barricade.',
    titleHint: 'Tough bursting Lanterns + Barricade.',
    accent: '#C97B32',
  },
  hare: {
    id: 'hare',
    name: 'Hare',
    tagline: 'Long Reach',
    shortDesc: 'Longer links. Move 1 Lantern/day for free (even put out, relights it). Starts with Watchfire.',
    titleHint: 'Wide links, free Lantern move/relight + Watchfire.',
    accent: '#D8A24A',
  },
  otter: {
    id: 'otter',
    name: 'Otter',
    tagline: 'River Warden',
    shortDesc: `Bridges slow more and deal ${RUN_OTTER_BRIDGE_DPS} DPS. Creek Patches earn +1 berry. Starts with Lantern Bridge.`,
    titleHint: 'Deadly slowing Bridges, richer creek Patches + Lantern Bridge.',
    accent: '#4F9DA6',
  },
  squirrel: {
    id: 'squirrel',
    name: 'Squirrel',
    tagline: 'High Watch',
    shortDesc: 'Acorn Towers reach farther and hit harder on high ground. Starts with Lookout Tower.',
    titleHint: 'High-ground snipers + Lookout Tower.',
    accent: '#8B9B54',
  },
};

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
    shortDesc: `+${RUN_HUNTERS_EXTRA_STOATS} extra Raccoons hunt Lanterns tonight.`,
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
    shortDesc: `Its lit links burn ground raiders (${RUN_PRISM_WIRE_DPS} DPS).`,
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
    shortDesc: `Hurts each raider once (${RUN_BRAMBLE_GATE_DAMAGE} dmg) and slows ${Math.round((1 - RUN_BRAMBLE_GATE_SPEED_MULT) * 100)}%.`,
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
    shortDesc: `Burns nearby lit ground raiders (${RUN_WATCHFIRE_DAMAGE} dmg).`,
    tileId: 'lantern',
    rarity: 'common',
  },
  lookout: {
    id: 'lookout',
    cardKind: 'acorn',
    name: 'Lookout Tower',
    shortDesc: `Fires 2 acorns (${Math.round(RUN_LOOKOUT_SHOT_MULT * 100)}% dmg) on high ground or by a corner.`,
    tileId: 'acorn_tower',
    rarity: 'common',
  },
  lantern_bridge: {
    id: 'lantern_bridge',
    cardKind: 'path',
    name: 'Lantern Bridge',
    shortDesc: 'Crosses water or land. Links to light and shines like a Lantern.',
    tileId: 'path',
    rarity: 'common',
  },
  barricade: {
    id: 'barricade',
    cardKind: 'path',
    name: 'Barricade',
    shortDesc: `Slows raiders ${Math.round((1 - RUN_BARRICADE_SPEED_MULT) * 100)}% and hurts each once (${RUN_BARRICADE_DAMAGE} dmg).`,
    tileId: 'path',
    rarity: 'common',
  },
  bell_post: {
    id: 'bell_post',
    cardKind: 'lantern',
    name: 'Bell Post',
    shortDesc: `Nearby lit towers shoot ${Math.round(RUN_BELL_POST_FIRE_RATE_BONUS * 100)}% faster.`,
    tileId: 'lantern',
    rarity: 'common',
  },
  flare_post: {
    id: 'flare_post',
    cardKind: 'lantern',
    name: 'Flare Post',
    shortDesc: `Relights once per night after ${RUN_FLARE_RELIGHT_DELAY}s, blasting raiders (${RUN_FLARE_BLAST_DAMAGE} dmg, stun).`,
    tileId: 'lantern',
    rarity: 'rare',
  },
  spark_lantern: {
    id: 'spark_lantern',
    cardKind: 'lantern',
    name: 'Spark Lantern',
    shortDesc: `In a Loop, all Loop links burn raiders (${RUN_ARC_CONDUIT_BASE_DPS} + ${RUN_ARC_CONDUIT_PER_LOOP_DPS} DPS per Loop, max ${RUN_ARC_CONDUIT_MAX_LOOPS}).`,
    tileId: 'lantern',
    rarity: 'rare',
  },
  thorn_orchard: {
    id: 'thorn_orchard',
    cardKind: 'patch',
    name: 'Thorn Orchard',
    shortDesc: `0 base berries. Fires thorns (${RUN_THORN_ORCHARD_BASE_DAMAGE} + ${RUN_THORN_ORCHARD_PER_PATCH_DAMAGE} dmg per lit Patch, max ${RUN_THORN_ORCHARD_MAX_PATCHES}).`,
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
    shortDesc: 'Cross a straight creek to build a Bridge.',
    tileId: 'path',
  },
  lantern: {
    kind: 'lantern',
    name: 'Lantern',
    shortDesc: 'Lights new ground and closes Light Loops.',
    tileId: 'lantern',
  },
  acorn: {
    kind: 'acorn',
    name: 'Acorn Tower',
    shortDesc: 'Shoots lit ground raiders (24 dmg).',
    tileId: 'acorn_tower',
  },
  hive: {
    kind: 'hive',
    name: 'Beehive',
    shortDesc: 'Hunts Crows (24 dmg) and ground (6 dmg). Double shot beside a Patch.',
    tileId: 'beehive',
  },
  patch: {
    kind: 'patch',
    name: 'Berry Patch',
    shortDesc: 'Earns +1 berry at Dawn (+1 by creek, +1 in a Loop).',
    tileId: 'berry_patch',
  },
  tactic: {
    kind: 'tactic',
    name: 'Tactic',
    shortDesc: 'One-night effect on a path tile.',
    tileId: 'path',
  },
  action: {
    kind: 'action',
    name: 'Action',
    shortDesc: 'Modify a tile you already built.',
    tileId: 'lantern',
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
    shortDesc: 'Empty dry tiles beside paths grow brambles at night. Buildings clear them.',
    pills: ['Bramble', `+${RUN_EMPTY_PATH_BRAMBLE_DPS} DPS/tile`],
    accent: '#6E9A54',
  },
  crossfire: {
    id: 'crossfire',
    name: 'The Crossfire',
    tagline: 'Piercing lanes',
    shortDesc: 'Acorn Towers pierce straight down rows and columns through lit raiders.',
    pills: ['Pierce', `${RUN_CROSSFIRE_RANGE} tiles`],
    accent: '#D8963C',
  },
  last_light: {
    id: 'last_light',
    name: 'The Last Light',
    tagline: 'Trap lanterns',
    shortDesc: 'Lost Lanterns burst, stun, and pay berries. Arm lit Lanterns to relight at Dawn.',
    pills: [`Blast ${RUN_LAST_LIGHT_BLAST_DAMAGE}`, `+${RUN_LAST_LIGHT_BLAST_BERRIES} berries`, `Arm ${RUN_LAST_LIGHT_ARM_PER_DAY}/day`],
    accent: '#C95A3A',
  },
  burning_road: {
    id: 'burning_road',
    name: 'The Burning Road',
    tagline: 'Straight flames',
    shortDesc: 'Straight stretches of path carry fire between corners. Longer runs hit harder.',
    pills: [`Burn ${RUN_BURNING_ROAD_BASE_DPS}+ DPS`, 'Straight runs'],
    accent: '#D4622C',
  },
  thorn_garden: {
    id: 'thorn_garden',
    name: 'The Thorn Garden',
    tagline: 'Armed harvest',
    shortDesc: 'Lit Berry Patches fire thorns at raiders. Each firing Patch yields −1 berry at Dawn.',
    pills: [`Thorn ${RUN_THORN_GARDEN_DAMAGE}`, '−1 berry if fired'],
    accent: '#8C5B6E',
  },
  great_swarm: {
    id: 'great_swarm',
    name: 'The Great Swarm',
    tagline: 'Shared light net',
    shortDesc: 'All Beehives pool into one swarm attacking lit raiders anywhere in connected light.',
    pills: ['Shared swarm', 'Whole light net'],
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

export const RUN_BOSS_ARC_IDS: BossArcId[] = ['classic', 'sky', 'siege'];

export function rollBossArc(seed: number): BossArcId {
  const s = ((seed >>> 0) ^ 0x2c1b3c6d) >>> 0;
  return RUN_BOSS_ARC_IDS[s % RUN_BOSS_ARC_IDS.length];
}

export interface TonightEffectSpec {
  kind: TonightEffectKind;
  name: string;
  shortDesc: string;
  color: string;
  tileId: Card['tileId'];
  badge: string;
  targetTag: string;
}

export const RUN_TONIGHT_EFFECT_SPECS: Record<TonightEffectKind, TonightEffectSpec> = {
  fireline: {
    kind: 'fireline',
    name: 'Fireline',
    shortDesc: `Burns up to 3 straight path tiles (${RUN_TEMP_FIRELINE_DPS} DPS).`,
    color: '#E07D32',
    tileId: 'lantern',
    badge: 'All night',
    targetTag: 'Ground',
  },
  acorn_volley: {
    kind: 'acorn_volley',
    name: 'Acorn Volley',
    shortDesc: `First raider triggers a piercing shot (${RUN_TEMP_VOLLEY_DAMAGE} dmg).`,
    color: '#C78F42',
    tileId: 'acorn_tower',
    badge: '1×',
    targetTag: 'Ground + Air',
  },
  berry_bait: {
    kind: 'berry_bait',
    name: 'Berry Bait',
    shortDesc: `Slows crossing raiders ${Math.round((1 - RUN_TEMP_BAIT_SLOW_MULT) * 100)}% for ${RUN_TEMP_BAIT_SLOW_DUR}s.`,
    color: '#B84A5E',
    tileId: 'berry_patch',
    badge: `${RUN_TEMP_BAIT_CHARGES} hits`,
    targetTag: 'Ground',
  },
  loose_swarm: {
    kind: 'loose_swarm',
    name: 'Loose Swarm',
    shortDesc: `Chases lit raiders anywhere in your light (${RUN_TEMP_SWARM_DAMAGE} dmg).`,
    color: '#D8B43C',
    tileId: 'beehive',
    badge: 'All night',
    targetTag: 'Air first',
  },
  bell_stun: {
    kind: 'bell_stun',
    name: 'Stun Bell',
    shortDesc: `Stuns nearby raiders ${RUN_TEMP_BELL_STUN}s (${RUN_TEMP_BELL_DAMAGE} dmg).`,
    color: '#6CA6B0',
    tileId: 'lantern',
    badge: `${RUN_TEMP_BELL_CHARGES} tolls`,
    targetTag: 'Ground + Air',
  },
};

export const RUN_TACTIC_IDS: TonightEffectKind[] = [
  'fireline',
  'acorn_volley',
  'berry_bait',
  'loose_swarm',
  'bell_stun',
];

export interface ActionSpec {
  id: ActionId;
  name: string;
  shortDesc: string;
  badge: string;
  targetTag: string;
  color: string;
  tileId: Card['tileId'];
  rarity: Rarity;
}

export const RUN_ACTION_SPECS: Record<ActionId, ActionSpec> = {
  harvest_patch: {
    id: 'harvest_patch',
    name: 'Early Harvest',
    shortDesc: 'Harvest a lit Patch now (min +2). Skips Dawn yield.',
    badge: 'Instant',
    targetTag: 'Patch',
    color: '#3F8B8A',
    tileId: 'berry_patch',
    rarity: 'common',
  },
  shift_fire: {
    id: 'shift_fire',
    name: 'Shift & Charge',
    shortDesc: `Move a Tower free and boost fire rate +${Math.round(RUN_SHIFT_FIRE_RATE_BONUS * 100)}% tonight.`,
    badge: 'Tonight',
    targetTag: 'Tower',
    color: '#4B7FA3',
    tileId: 'acorn_tower',
    rarity: 'common',
  },
  snuff_draw: {
    id: 'snuff_draw',
    name: 'Snuff & Draw',
    shortDesc: 'Put out a lit Lantern to draw 2 cards and gain +1 play.',
    badge: 'Instant',
    targetTag: 'Lantern',
    color: '#8E5A4C',
    tileId: 'lantern',
    rarity: 'common',
  },
  echo_tactic: {
    id: 'echo_tactic',
    name: 'Echo Tactic',
    shortDesc: 'Replay your last Tactic on a path tile.',
    badge: 'Tonight',
    targetTag: 'Path',
    color: '#5D7D94',
    tileId: 'path',
    rarity: 'rare',
  },
};

export const RUN_ACTION_IDS: ActionId[] = [
  'harvest_patch',
  'shift_fire',
  'snuff_draw',
  'echo_tactic',
];

export type CardFamily = 'path' | 'building' | 'tactic' | 'action';

export interface CardCategoryMeta {
  family: CardFamily;
  familyLabel: string;
  duration: string;
  placement: string;
  isTemporary: boolean;
}

export function getCardFamily(kind: CardKind): CardFamily {
  if (kind === 'path') return 'path';
  if (kind === 'tactic') return 'tactic';
  if (kind === 'action') return 'action';
  return 'building';
}

export function getCardCategoryMeta(input: {
  kind: CardKind;
  tacticId?: TonightEffectKind;
  actionId?: ActionId;
}): CardCategoryMeta {
  const family = getCardFamily(input.kind);
  if (family === 'path') {
    return {
      family,
      familyLabel: 'Path',
      duration: 'Permanent',
      placement: 'Path tip',
      isTemporary: false,
    };
  }
  if (family === 'tactic') {
    const spec = input.tacticId ? RUN_TONIGHT_EFFECT_SPECS[input.tacticId] : null;
    const duration = spec && spec.badge !== 'All night' ? `Tonight (${spec.badge})` : 'Tonight';
    const placement = input.tacticId === 'loose_swarm' ? 'Path or lit' : 'On path';
    return {
      family,
      familyLabel: 'Tactic',
      duration,
      placement,
      isTemporary: true,
    };
  }
  if (family === 'action') {
    const spec = input.actionId ? RUN_ACTION_SPECS[input.actionId] : null;
    const placement =
      input.actionId === 'harvest_patch' ? 'On Patch'
        : input.actionId === 'shift_fire' ? 'On Tower'
          : input.actionId === 'snuff_draw' ? 'On Lantern'
            : 'On path';
    return {
      family,
      familyLabel: 'Action',
      duration: spec?.badge ?? 'Instant',
      placement,
      isTemporary: true,
    };
  }
  return {
    family: 'building',
    familyLabel: 'Building',
    duration: 'Permanent',
    placement: input.kind === 'lantern' ? 'Links to light' : 'Lit tile',
    isTemporary: false,
  };
}

export function getCardShortDesc(card: Card): string {
  if (card.specialId && RUN_SPECIAL_SPECS[card.specialId]) {
    return RUN_SPECIAL_SPECS[card.specialId].shortDesc;
  }
  if (card.tacticId && RUN_TONIGHT_EFFECT_SPECS[card.tacticId]) {
    return RUN_TONIGHT_EFFECT_SPECS[card.tacticId].shortDesc;
  }
  if (card.actionId && RUN_ACTION_SPECS[card.actionId]) {
    return RUN_ACTION_SPECS[card.actionId].shortDesc;
  }
  return RUN_CARD_SPECS[card.kind]?.shortDesc ?? card.shortDesc;
}

export function getCardBerryCost(card: Card): number {
  if (card.kind === 'path' || card.kind === 'tactic' || card.kind === 'action') return 0;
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
  add('Tactics', damageBySource.tactics);
  add('Traps', damageBySource.traps);
  add('Other', damageBySource.other);

  return Array.from(buckets.entries())
    .map(([label, total]) => ({ label, amount: Math.round(total) }))
    .filter((entry) => entry.amount > 0)
    .sort((a, b) => b.amount - a.amount)
    .slice(0, maxItems);
}
