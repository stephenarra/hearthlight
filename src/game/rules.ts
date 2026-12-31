import { ENEMY_SPECS, HILL_TOP, RUN_MOLE_SURFACE_TILES, gridDist } from './constants';
import { WEAVE_BUILDINGS, weaveReach, type WeaveBuilding, WEAVE_FLIPS_IN_PLAY, type WeaveFlip } from './weave';
import type { GridPos } from './types';
import type {
  BossArcId,
  Card,
  CardKind,
} from './runTypes';
import type { BossEnemyKind, EnemyKind, RunRaiderKind } from './types';

export const GAME_TITLE = 'Unfaded Wood';
export const GAME_TAGLINE = 'Shape the paths. Keep the warmth.';
export const RUN_MAX_DAYS = 9;
export const RUN_STARTING_FIRE_HP = 10;
export const RUN_STARTING_BERRIES = 5;
export const RUN_BUILD_COST = 0;
export const RUN_LANTERN_BUILD_COST = 0;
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

export const RUN_ENEMY_HP_GROWTH = 0.162;

export function getEnemyHpScale(day: number): number {
  return day <= RUN_MAX_DAYS
    ? 1 + (day - 1) * RUN_ENEMY_HP_GROWTH
    : (1 + (RUN_MAX_DAYS - 1) * RUN_ENEMY_HP_GROWTH) * Math.pow(1.12, day - RUN_MAX_DAYS);
}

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
// 35% slow
// 25% slow
// 50% slow
export const RUN_PATCH_BASE_YIELD = 1;
export const RUN_PATCH_CREEK_BONUS = 1;
export const RUN_LOOP_PATCH_BONUS = 1;
export const RUN_LOOP_FIRE_RATE_BONUS = 0.3;
// 20% slow
// vs RUN_BEEHIVE_GROUND_MULT for a plain Beehive

export const RUN_DEFAULT_SEEDS: readonly { seed: number; label: string; note: string; flip: WeaveFlip | null }[] = [
  { seed: 14, label: 'Bramble Hollow', note: 'Mostly brambles. Moles raid here.', flip: null },
  { seed: 1, label: 'Stone Ledges', note: 'Mostly high ground. Boars raid here.', flip: null },
  { seed: 12, label: 'Thorny Delta', note: 'Mostly brambles. Boars raid here.', flip: 'thorn' },
  { seed: 9003, label: 'High Clearing', note: 'Mostly high ground. Moles raid here.', flip: 'bees' },
];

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
  return RUN_CARD_SPECS[card.kind]?.shortDesc ?? card.shortDesc;
}

export function getCardBerryCost(card: Pick<Card, 'kind'>): number {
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
