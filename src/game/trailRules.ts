import type {
  TrailCard,
  TrailCardKind,
  TrailKeeperId,
  TrailNightModifierId,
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
export const TRAIL_RELIGHT_COST = 2;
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
export const TRAIL_WINDING_CORNER_SLOW = 0.05;
export const TRAIL_WINDING_MAX_SLOW = 0.4;
export const TRAIL_PATCH_BASE_YIELD = 1;
export const TRAIL_PATCH_CREEK_BONUS = 1;
export const TRAIL_PATCH_RICH_SOIL_BONUS = 2;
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
    shortDesc: 'Lanterns +40% HP, relight costs 1, burst 25 dmg on snuff. Starts with Barricade.',
    accent: '#C97B32',
  },
  hare: {
    id: 'hare',
    name: 'Hare',
    tagline: 'Long Reach',
    shortDesc: 'Tether range 3.1, 1 free Lantern move/day. Starts with Watchfire.',
    accent: '#D8A24A',
  },
  otter: {
    id: 'otter',
    name: 'Otter',
    tagline: 'River Warden',
    shortDesc: 'Bridges splash 12 dmg/s, creek Patches +1 Berry, starts with 1 Lantern Bridge.',
    accent: '#4F9DA6',
  },
  squirrel: {
    id: 'squirrel',
    name: 'Squirrel',
    tagline: 'High Watch',
    shortDesc: 'Acorn Towers +0.4 range, High Ground +25% dmg, starts with 1 Lookout.',
    accent: '#8B9B54',
  },
};

export const TRAIL_RELIC_SPECS: Record<
  TrailRelicId,
  { id: TrailRelicId; name: string; shortDesc: string }
> = {
  short_wick: {
    id: 'short_wick',
    name: 'Short Wick',
    shortDesc: 'Snuffed Lanterns burst for 45 dmg and stun raiders 2s.',
  },
  winding_curse: {
    id: 'winding_curse',
    name: 'Winding Curse',
    shortDesc: 'Each 90° trail corner slows raiders on it by +5% (max 40%).',
  },
  crows_tithe: {
    id: 'crows_tithe',
    name: 'Crow Tithe',
    shortDesc: 'Each Crow defeated earns +1 Berry at Dawn.',
  },
  golden_tether: {
    id: 'golden_tether',
    name: 'Golden Tether',
    shortDesc: 'Closed Light Loops earn +2 Berries each at Dawn (max +6).',
  },
  overgrowth: {
    id: 'overgrowth',
    name: 'Overgrowth',
    shortDesc: 'Berry Patches boost nearby towers +20% fire rate.',
  },
  river_song: {
    id: 'river_song',
    name: 'River Song',
    shortDesc: 'Bridges deal 12 dmg/s splash to raiders crossing them.',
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
    shortDesc: 'Light radius −20% during tonight’s wave.',
  },
  heavy_rain: {
    id: 'heavy_rain',
    name: 'Heavy Rain',
    shortDesc: 'Bridges slow 50%; dry trails +10% faster.',
  },
  murmuration: {
    id: 'murmuration',
    name: 'Murmuration',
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
    shortDesc: `Outer Berry Patches earn +${TRAIL_NEW_MOON_PATCH_BONUS} extra Berry at Dawn.`,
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
  }
> = {
  prism_post: {
    id: 'prism_post',
    cardKind: 'lantern',
    name: 'Prism Post',
    shortDesc: 'Lit wires touching this Lantern burn raiders (24 dmg/s).',
    tileId: 'lantern_post',
  },
  millwheel: {
    id: 'millwheel',
    cardKind: 'patch',
    name: 'Millwheel Patch',
    shortDesc: '+1 Berry per Bridge on the map when lit & safe at Dawn.',
    tileId: 'berry_patch',
  },
  bramble_gate: {
    id: 'bramble_gate',
    cardKind: 'trail',
    name: 'Bramble Gate',
    shortDesc: 'Extends trail. Deals 14 dmg and slows raiders 25%.',
    tileId: 'cobble_path',
  },
  briar_hive: {
    id: 'briar_hive',
    cardKind: 'hive',
    name: 'Briar Hive',
    shortDesc: 'Hits ground & air and slows 35%. Fires twice next to a Patch.',
    tileId: 'bee_hive',
  },
  watchfire: {
    id: 'watchfire',
    cardKind: 'lantern',
    name: 'Watchfire',
    shortDesc: 'Zaps lit ground raiders within 2 tiles while lit.',
    tileId: 'lantern_post',
  },
  lookout: {
    id: 'lookout',
    cardKind: 'acorn',
    name: 'Lookout Tower',
    shortDesc: 'Fires 2 acorns (70% dmg each) on High Ground or beside a trail corner.',
    tileId: 'squirrel_belfry',
  },
  lantern_bridge: {
    id: 'lantern_bridge',
    cardKind: 'trail',
    name: 'Lantern Bridge',
    shortDesc: 'Extends trail and shines as a lit Lantern relay.',
    tileId: 'cobble_path',
  },
  barricade: {
    id: 'barricade',
    cardKind: 'trail',
    name: 'Barricade',
    shortDesc: 'Extends trail. Slows raiders 50% and deals 8 dmg.',
    tileId: 'cobble_path',
  },
  bell_post: {
    id: 'bell_post',
    cardKind: 'lantern',
    name: 'Bell Post',
    shortDesc: 'Boosts lit towers within 2 tiles (+35% fire rate).',
    tileId: 'lantern_post',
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
    shortDesc: 'Extend a Trailhead. Auto-bridges creeks.',
    tileId: 'cobble_path',
  },
  lantern: {
    kind: 'lantern',
    name: 'Lantern',
    shortDesc: 'Connect within reach to light new buildable ground.',
    tileId: 'lantern_post',
  },
  acorn: {
    kind: 'acorn',
    name: 'Acorn Tower',
    shortDesc: 'Shoots lit raiders (ground first). +1 range on high ground.',
    tileId: 'squirrel_belfry',
  },
  hive: {
    kind: 'hive',
    name: 'Beehive',
    shortDesc: 'Hunts Crows first, chips ground raiders. Fires twice next to a Patch.',
    tileId: 'bee_hive',
  },
  patch: {
    kind: 'patch',
    name: 'Berry Patch',
    shortDesc: '+1 Berry at Dawn in light (+1 by creek, +2 rich soil).',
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

export function getTrailRelightCost(keeperId: TrailKeeperId): number {
  return keeperId === 'badger' ? 1 : TRAIL_RELIGHT_COST;
}
