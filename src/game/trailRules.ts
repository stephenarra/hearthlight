import {
  BELFRY_RANGE,
  HIGH_GROUND_ELEVATION,
  HIGH_GROUND_SQUIRREL_RANGE_BONUS,
  gridDist,
} from './constants';
import type { GridPos } from './types';
import type {
  TrailCard,
  TrailCardKind,
  TrailKeeperId,
  TrailNightModifierId,
  TrailRarity,
  TrailRelicId,
  TrailSpecialId,
} from './trailTypes';

export const TRAIL_MAX_DAYS = 9;
export const TRAIL_STARTING_HEARTH_HP = 10;
export const TRAIL_STARTING_BERRIES = 4;
export const TRAIL_DRAFT_DAYS: readonly number[] = [2, 4, 6, 8];
export const TRAIL_MODIFIER_DAYS: readonly number[] = [3, 6, 8];
export const TRAIL_FOG_LIGHT_MULT = 0.8;
export const TRAIL_HEAVY_RAIN_BRIDGE_MULT = 0.5;
export const TRAIL_HEAVY_RAIN_DRY_MULT = 1.1;
export const TRAIL_MURMURATION_EXTRA_CROWS = 3;
export const TRAIL_HUNTERS_EXTRA_STOATS = 2;
export const TRAIL_NEW_MOON_PATCH_BONUS = 1;
export const TRAIL_DRAFT_SKIP_BONUS = 4;
export const TRAIL_POCKET_COST = 1;
export const TRAIL_SKIP_BASE_COST = 2;
export const TRAIL_BUY_CARD_BASE_COST = 4;
export const TRAIL_BUY_CARD_STEP = 1;
export const TRAIL_LANTERN_HP_MULT = 1.5;
export const TRAIL_TOWER_MOVE_COST = 4;
export const TRAIL_TARGET_RANGE_EPS = 0.04;
export const TRAIL_FIRST_ENEMY_ARRIVAL = 1.15;
export const TRAIL_INTRO_WEASEL_INTERVAL = 0.85;
export const TRAIL_BASE_DAWN_INCOME = 1;
export const TRAIL_TETHER_RANGE = 2.5;
export const TRAIL_HARE_TETHER_RANGE = 3.1;

// Solo-board combat & economy tuning constants (single source of truth).
export const TRAIL_ENEMY_SPEED_MULT = 0.78;
export const TRAIL_MIN_SPEED_MULT = 0.52;
export const TRAIL_BOSS_MIN_SPEED_MULT = 0.72;
export const TRAIL_ENEMY_HP_MULT: Readonly<Record<'weasel' | 'stoat' | 'crow' | 'stoat_boss' | 'briarback_boss', number>> = {
  weasel: 0.75,
  stoat: 0.9,
  crow: 0.8,
  stoat_boss: 0.95,
  briarback_boss: 1.0,
};
export const TRAIL_BEEHIVE_GROUND_MULT = 0.75;
export const TRAIL_BRIDGE_SPEED_MULT = 0.65; // 35% slow
export const TRAIL_BRAMBLE_GATE_SPEED_MULT = 0.75; // 25% slow
export const TRAIL_BRAMBLE_GATE_DAMAGE = 14;
export const TRAIL_BARRICADE_SPEED_MULT = 0.5; // 50% slow
export const TRAIL_BARRICADE_DAMAGE = 8;
export const TRAIL_PRISM_WIRE_DPS = 24;
export const TRAIL_WATCHFIRE_DAMAGE = 18;
export const TRAIL_WATCHFIRE_INTERVAL = 0.9;
export const TRAIL_WATCHFIRE_RANGE = 2.0;
export const TRAIL_RIVER_SPLASH_DPS = 12;
export const TRAIL_SHORT_WICK_DAMAGE = 45;
export const TRAIL_SHORT_WICK_STUN = 2.0;
export const TRAIL_SHORT_WICK_RADIUS = 2.4;
export const TRAIL_FLARE_RELIGHT_DELAY = 3.0;
export const TRAIL_FLARE_BLAST_DAMAGE = 35;
export const TRAIL_FLARE_BLAST_STUN = 1.6;
export const TRAIL_FLARE_BLAST_RADIUS = 2.4;
export const TRAIL_ARC_CONDUIT_BASE_DPS = 18;
export const TRAIL_ARC_CONDUIT_PER_LOOP_DPS = 14;
export const TRAIL_ARC_CONDUIT_MAX_LOOPS = 4;
export const TRAIL_ROYAL_JELLY_BERRY_STEP = 5;
export const TRAIL_ROYAL_JELLY_RATE_PER_STEP = 0.25;
export const TRAIL_ROYAL_JELLY_MAX_STEPS = 4;
export const TRAIL_ROYAL_JELLY_CROW_BERRY = 1;
export const TRAIL_RICOCHET_DAMAGE_MULT = 0.65;
export const TRAIL_RICOCHET_RANGE = 2.6;
export const TRAIL_EMBER_TITHE_PER_SNUFF = 2;
export const TRAIL_LOOP_RESONANCE_LOOPS_PER_SHOT = 2;
export const TRAIL_LOOP_RESONANCE_MAX_BONUS = 2;
export const TRAIL_THORN_ORCHARD_BASE_DAMAGE = 10;
export const TRAIL_THORN_ORCHARD_PER_PATCH_DAMAGE = 7;
export const TRAIL_THORN_ORCHARD_MAX_PATCHES = 5;
export const TRAIL_THORN_ORCHARD_RANGE = 2.4;
export const TRAIL_THORN_ORCHARD_INTERVAL = 1.05;
export const TRAIL_SWITCHBACK_BASE_DAMAGE = 10;
export const TRAIL_SWITCHBACK_PER_CORNER_DAMAGE = 4;
export const TRAIL_SWITCHBACK_MAX_CORNERS = 6;
export const TRAIL_SWITCHBACK_STUN = 0.5;
export const TRAIL_TIDEBREAKER_DAMAGE = 10;
export const TRAIL_TIDEBREAKER_COOLDOWN = 0.6;
export const TRAIL_DRAFT_RARE_CHANCE = 0.45;
export const TRAIL_WINDING_CORNER_SLOW = 0.05;
export const TRAIL_WINDING_MAX_SLOW = 0.4;
export const TRAIL_PATCH_BASE_YIELD = 1;
export const TRAIL_PATCH_CREEK_BONUS = 1;
export const TRAIL_LOOP_PATCH_BONUS = 1;
export const TRAIL_LOOP_FIRE_RATE_BONUS = 0.3;
export const TRAIL_BELL_POST_FIRE_RATE_BONUS = 0.35;
export const TRAIL_BELL_POST_RANGE = 2.0;
export const TRAIL_OVERGROWTH_FIRE_RATE_BONUS = 0.2;
export const TRAIL_GOLDEN_TETHER_LOOP_BONUS = 2;
export const TRAIL_GOLDEN_TETHER_MAX_LOOPS = 3;
export const TRAIL_MILLWHEEL_MAX_BONUS = 4;
export const TRAIL_BRIAR_HIVE_SPEED_MULT = 0.65; // 35% slow
export const TRAIL_BADGER_LANTERN_HP_MULT = 1.4;
export const TRAIL_BADGER_SNUFF_DAMAGE = 25;
export const TRAIL_BADGER_SNUFF_STUN = 1.2;
export const TRAIL_BADGER_SNUFF_RADIUS = 1.8;
export const TRAIL_LOOKOUT_SHOT_MULT = 0.7;
export const TRAIL_SQUIRREL_RANGE_BONUS = 0.4;
export const TRAIL_SQUIRREL_HG_DMG_MULT = 1.25;

export const TRAIL_DEFAULT_SEEDS: readonly { seed: number; label: string }[] = [
  { seed: 1, label: 'Winding Creek' },
  { seed: 8, label: 'S-Bend Creek' },
  { seed: 6, label: 'North Valley' },
  { seed: 12, label: 'Forked Delta' },
  { seed: 14, label: 'Highland Ridge' },
  { seed: 2, label: 'Corner Refuge' },
  { seed: 9021, label: 'Twin Bridges' },
  { seed: 9003, label: 'Open Clearing' },
];

export const TRAIL_KEEPER_IDS: TrailKeeperId[] = ['badger', 'hare', 'otter', 'squirrel'];

export const TRAIL_KEEPERS: Record<
  TrailKeeperId,
  { id: TrailKeeperId; name: string; tagline: string; shortDesc: string; accent: string }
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
    shortDesc: `Bridges hurt raiders crossing them (${TRAIL_RIVER_SPLASH_DPS} damage/sec), and creekside Berry Patches earn +1 extra berry. Starts with Lantern Bridge in your deck.`,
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

export const TRAIL_RELIC_SPECS: Record<
  TrailRelicId,
  { id: TrailRelicId; name: string; shortDesc: string; rarity: TrailRarity }
> = {
  short_wick: {
    id: 'short_wick',
    name: 'Short Wick',
    shortDesc: `When a Lantern goes out, it bursts for ${TRAIL_SHORT_WICK_DAMAGE} damage and stuns nearby raiders for ${TRAIL_SHORT_WICK_STUN}s.`,
    rarity: 'common',
  },
  winding_curse: {
    id: 'winding_curse',
    name: 'Winding Curse',
    shortDesc: `Each corner on a trail slows raiders on it by ${Math.round(TRAIL_WINDING_CORNER_SLOW * 100)}% (up to ${Math.round(TRAIL_WINDING_MAX_SLOW * 100)}%).`,
    rarity: 'common',
  },
  crows_tithe: {
    id: 'crows_tithe',
    name: 'Crow Berries',
    shortDesc: 'Each Crow stopped earns +1 berry at Dawn.',
    rarity: 'common',
  },
  golden_tether: {
    id: 'golden_tether',
    name: 'Golden Link',
    shortDesc: `Each Light Loop earns +${TRAIL_GOLDEN_TETHER_LOOP_BONUS} berries at Dawn (up to +${TRAIL_GOLDEN_TETHER_LOOP_BONUS * TRAIL_GOLDEN_TETHER_MAX_LOOPS}).`,
    rarity: 'common',
  },
  overgrowth: {
    id: 'overgrowth',
    name: 'Overgrowth',
    shortDesc: `Towers next to a Berry Patch shoot ${Math.round(TRAIL_OVERGROWTH_FIRE_RATE_BONUS * 100)}% faster.`,
    rarity: 'common',
  },
  river_song: {
    id: 'river_song',
    name: 'River Song',
    shortDesc: `Bridges hurt ground raiders crossing them (${TRAIL_RIVER_SPLASH_DPS} damage/sec).`,
    rarity: 'common',
  },
  royal_jelly: {
    id: 'royal_jelly',
    name: 'Royal Jelly',
    shortDesc: `Crows stopped by bees earn +${TRAIL_ROYAL_JELLY_CROW_BERRY} berry at Dawn. Every ${TRAIL_ROYAL_JELLY_BERRY_STEP} berries you hold makes Beehives ${Math.round(TRAIL_ROYAL_JELLY_RATE_PER_STEP * 100)}% faster (up to ${Math.round(TRAIL_ROYAL_JELLY_MAX_STEPS * TRAIL_ROYAL_JELLY_RATE_PER_STEP * 100)}%).`,
    rarity: 'rare',
  },
  ricochet_acorns: {
    id: 'ricochet_acorns',
    name: 'Bouncing Acorns',
    shortDesc: `Acorns hitting a slowed raider bounce to another lit raider (${Math.round(TRAIL_RICOCHET_DAMAGE_MULT * 100)}% damage).`,
    rarity: 'rare',
  },
  ember_tithe: {
    id: 'ember_tithe',
    name: 'Ember Berries',
    shortDesc: `Each Lantern lost at night earns +${TRAIL_EMBER_TITHE_PER_SNUFF} berries at Dawn.`,
    rarity: 'rare',
  },
  loop_resonance: {
    id: 'loop_resonance',
    name: 'Loop Power',
    shortDesc: `Towers inside a Light Loop fire +1 extra shot per ${TRAIL_LOOP_RESONANCE_LOOPS_PER_SHOT} Light Loops (up to +${TRAIL_LOOP_RESONANCE_MAX_BONUS}).`,
    rarity: 'rare',
  },
  tidebreaker: {
    id: 'tidebreaker',
    name: 'Tidebreaker',
    shortDesc: `When a raider crosses a Bridge, raiders on every other Bridge take ${TRAIL_TIDEBREAKER_DAMAGE} damage.`,
    rarity: 'rare',
  },
};

export const TRAIL_RELIC_IDS: TrailRelicId[] = Object.keys(TRAIL_RELIC_SPECS) as TrailRelicId[];

export const TRAIL_NIGHT_MODIFIERS: Record<
  TrailNightModifierId,
  { id: TrailNightModifierId; name: string; shortDesc: string }
> = {
  fog_bank: {
    id: 'fog_bank',
    name: 'Fog Bank',
    shortDesc: `Lights shrink ${Math.round((1 - TRAIL_FOG_LIGHT_MULT) * 100)}% tonight.`,
  },
  heavy_rain: {
    id: 'heavy_rain',
    name: 'Heavy Rain',
    shortDesc: `Bridges slow raiders ${Math.round((1 - TRAIL_HEAVY_RAIN_BRIDGE_MULT) * 100)}%. Dry trails are ${Math.round((TRAIL_HEAVY_RAIN_DRY_MULT - 1) * 100)}% faster.`,
  },
  murmuration: {
    id: 'murmuration',
    name: 'Crow Flock',
    shortDesc: `+${TRAIL_MURMURATION_EXTRA_CROWS} extra Crows raid tonight.`,
  },
  lantern_hunters: {
    id: 'lantern_hunters',
    name: 'Lantern Hunters',
    shortDesc: `+${TRAIL_HUNTERS_EXTRA_STOATS} extra Stoats hunt Lanterns tonight.`,
  },
  new_moon: {
    id: 'new_moon',
    name: 'New Moon',
    shortDesc: `Berry Patches far from the Hearth earn +${TRAIL_NEW_MOON_PATCH_BONUS} extra berry at Dawn.`,
  },
};

export const TRAIL_NIGHT_MODIFIER_IDS: TrailNightModifierId[] = Object.keys(
  TRAIL_NIGHT_MODIFIERS,
) as TrailNightModifierId[];

/** Deterministic per-seed schedule for built-in Night modifiers (does not consume gameplay RNG). */
export function rollTrailNightModifiers(seed: number): Record<number, TrailNightModifierId> {
  const pool = TRAIL_NIGHT_MODIFIER_IDS.slice();
  let s = ((seed >>> 0) ^ 0x9e3779b9) >>> 0;
  const next = () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(next() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  const out: Record<number, TrailNightModifierId> = {};
  TRAIL_MODIFIER_DAYS.forEach((day, idx) => {
    if (pool[idx]) out[day] = pool[idx];
  });
  return out;
}

export const TRAIL_SPECIAL_SPECS: Record<
  TrailSpecialId,
  {
    id: TrailSpecialId;
    cardKind: TrailCardKind;
    name: string;
    shortDesc: string;
    tileId: TrailCard['tileId'];
    rarity: TrailRarity;
  }
> = {
  prism_post: {
    id: 'prism_post',
    cardKind: 'lantern',
    name: 'Prism Post',
    shortDesc: `Lit links touching this Lantern burn ground raiders (${TRAIL_PRISM_WIRE_DPS} damage/sec).`,
    tileId: 'lantern_post',
    rarity: 'common',
  },
  millwheel: {
    id: 'millwheel',
    cardKind: 'patch',
    name: 'Millwheel Patch',
    shortDesc: `Extra +1 berry per Bridge on the map at Dawn (up to +${TRAIL_MILLWHEEL_MAX_BONUS}) while lit and not raided.`,
    tileId: 'berry_patch',
    rarity: 'common',
  },
  bramble_gate: {
    id: 'bramble_gate',
    cardKind: 'trail',
    name: 'Bramble Gate',
    shortDesc: `Extends a trail. Hurts each raider once (${TRAIL_BRAMBLE_GATE_DAMAGE} damage) and slows them ${Math.round((1 - TRAIL_BRAMBLE_GATE_SPEED_MULT) * 100)}%.`,
    tileId: 'cobble_path',
    rarity: 'common',
  },
  briar_hive: {
    id: 'briar_hive',
    cardKind: 'hive',
    name: 'Briar Hive',
    shortDesc: `Hunts Crows first, hits harder, slows raiders ${Math.round((1 - TRAIL_BRIAR_HIVE_SPEED_MULT) * 100)}%, and stings twice next to a Berry Patch.`,
    tileId: 'bee_hive',
    rarity: 'common',
  },
  watchfire: {
    id: 'watchfire',
    cardKind: 'lantern',
    name: 'Watchfire',
    shortDesc: `Burns lit ground raiders within ${TRAIL_WATCHFIRE_RANGE} tiles while lit (${TRAIL_WATCHFIRE_DAMAGE} damage).`,
    tileId: 'lantern_post',
    rarity: 'common',
  },
  lookout: {
    id: 'lookout',
    cardKind: 'acorn',
    name: 'Lookout Tower',
    shortDesc: `Shoots 2 acorns (${Math.round(TRAIL_LOOKOUT_SHOT_MULT * 100)}% damage each) on high ground or next to a trail corner.`,
    tileId: 'squirrel_belfry',
    rarity: 'common',
  },
  lantern_bridge: {
    id: 'lantern_bridge',
    cardKind: 'trail',
    name: 'Lantern Bridge',
    shortDesc: 'Extends a trail on water or dry ground. Must link to your light, and lights new ground like a Lantern.',
    tileId: 'cobble_path',
    rarity: 'common',
  },
  barricade: {
    id: 'barricade',
    cardKind: 'trail',
    name: 'Barricade',
    shortDesc: `Extends a trail. Slows raiders ${Math.round((1 - TRAIL_BARRICADE_SPEED_MULT) * 100)}% and hurts each once (${TRAIL_BARRICADE_DAMAGE} damage).`,
    tileId: 'cobble_path',
    rarity: 'common',
  },
  bell_post: {
    id: 'bell_post',
    cardKind: 'lantern',
    name: 'Bell Post',
    shortDesc: `Lit towers within ${TRAIL_BELL_POST_RANGE} tiles shoot ${Math.round(TRAIL_BELL_POST_FIRE_RATE_BONUS * 100)}% faster.`,
    tileId: 'lantern_post',
    rarity: 'common',
  },
  flare_post: {
    id: 'flare_post',
    cardKind: 'lantern',
    name: 'Flare Post',
    shortDesc: `Relights itself once per night ${TRAIL_FLARE_RELIGHT_DELAY}s after going out, dealing ${TRAIL_FLARE_BLAST_DAMAGE} damage and stunning nearby raiders.`,
    tileId: 'lantern_post',
    rarity: 'rare',
  },
  arc_conduit: {
    id: 'arc_conduit',
    cardKind: 'lantern',
    name: 'Spark Lantern',
    shortDesc: `When inside a Light Loop, all Loop links burn ground raiders (${TRAIL_ARC_CONDUIT_BASE_DPS} + ${TRAIL_ARC_CONDUIT_PER_LOOP_DPS} damage/sec per Loop, up to ${TRAIL_ARC_CONDUIT_MAX_LOOPS}).`,
    tileId: 'lantern_post',
    rarity: 'rare',
  },
  thorn_orchard: {
    id: 'thorn_orchard',
    cardKind: 'patch',
    name: 'Thorn Orchard',
    shortDesc: `Gives 0 base berries. Fires thorns while lit and not raided (${TRAIL_THORN_ORCHARD_BASE_DAMAGE} + ${TRAIL_THORN_ORCHARD_PER_PATCH_DAMAGE} damage per lit safe Patch, up to ${TRAIL_THORN_ORCHARD_MAX_PATCHES}).`,
    tileId: 'berry_patch',
    rarity: 'rare',
  },
  switchback_post: {
    id: 'switchback_post',
    cardKind: 'trail',
    name: 'Corner Trap',
    shortDesc: `Extends a trail. Hits each raider once (${TRAIL_SWITCHBACK_BASE_DAMAGE} + ${TRAIL_SWITCHBACK_PER_CORNER_DAMAGE} per corner on this trail, up to ${TRAIL_SWITCHBACK_MAX_CORNERS}) and stuns ${TRAIL_SWITCHBACK_STUN}s.`,
    tileId: 'cobble_path',
    rarity: 'rare',
  },
};

export const TRAIL_SPECIAL_IDS: TrailSpecialId[] = Object.keys(TRAIL_SPECIAL_SPECS) as TrailSpecialId[];

export const TRAIL_CARD_SPECS: Record<
  TrailCardKind,
  { kind: TrailCardKind; name: string; shortDesc: string; tileId: TrailCard['tileId'] }
> = {
  trail: {
    kind: 'trail',
    name: 'Trail',
    shortDesc: 'Extend a trail into light or unlit ground. Cross a straight creek to build a Bridge.',
    tileId: 'cobble_path',
  },
  lantern: {
    kind: 'lantern',
    name: 'Lantern',
    shortDesc: 'Place in reach of the Hearth or a lit Lantern to light new ground.',
    tileId: 'lantern_post',
  },
  acorn: {
    kind: 'acorn',
    name: 'Acorn Tower',
    shortDesc: 'Place in light to shoot lit raiders. Reaches farther on high ground.',
    tileId: 'squirrel_belfry',
  },
  hive: {
    kind: 'hive',
    name: 'Beehive',
    shortDesc: 'Hunts Crows first and chips ground raiders. Stings twice next to a Berry Patch.',
    tileId: 'bee_hive',
  },
  patch: {
    kind: 'patch',
    name: 'Berry Patch',
    shortDesc: 'Place in light to earn berries at Dawn. Earns more by the creek or in a Light Loop.',
    tileId: 'berry_patch',
  },
};

export function getTrailQueueSize(day: number): number {
  return day <= 3 ? 3 : 4;
}

export function getTrailSkipCost(skipsToday: number): number {
  return TRAIL_SKIP_BASE_COST + Math.max(0, skipsToday);
}

export function getTrailBuyCardCost(buysToday: number): number {
  return TRAIL_BUY_CARD_BASE_COST + Math.max(0, buysToday) * TRAIL_BUY_CARD_STEP;
}

export function getTrailTowerRange(elevation: number, keeperId: TrailKeeperId): number {
  return BELFRY_RANGE +
    (elevation >= HIGH_GROUND_ELEVATION ? HIGH_GROUND_SQUIRREL_RANGE_BONUS : 0) +
    (keeperId === 'squirrel' ? TRAIL_SQUIRREL_RANGE_BONUS : 0);
}

export function isWithinTrailTowerRange(from: GridPos, to: GridPos, range: number): boolean {
  return gridDist(from, to) <= range + TRAIL_TARGET_RANGE_EPS;
}
