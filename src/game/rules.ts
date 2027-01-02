import { ENEMY_SPECS, HILL_TOP, RUN_MOLE_SURFACE_TILES, gridDist } from './constants';
import type { BossEnemyKind, EnemyKind, GridPos, RunRaiderKind } from './types';
import type { Card, CardKind, IdleReason } from './runTypes';

// Single source of truth for game rules, numbers, and preset maps.

export const GAME_TITLE = 'Unfaded Wood';
export const GAME_TAGLINE = 'Keep the fire burning for 9 nights.';
export const RUN_MAX_DAYS = 9;
export const RUN_STARTING_FIRE_HP = 10;
/** When the HUD warns about the Fire and the music thins out. */
export const isFireLow = (hp: number, maxHp: number): boolean => hp <= maxHp / 3;
export const RUN_HAND_SIZE = 4;
export const RUN_PLAYS_PER_DAY = 2;

export const RUN_ENEMY_HP_GROWTH = 0.162;

export function getEnemyHpScale(day: number): number {
  return day <= RUN_MAX_DAYS
    ? 1 + (day - 1) * RUN_ENEMY_HP_GROWTH
    : (1 + (RUN_MAX_DAYS - 1) * RUN_ENEMY_HP_GROWTH) * Math.pow(1.12, day - RUN_MAX_DAYS);
}

export const RUN_LANTERN_HP_MULT = 1.5;
export const RUN_TARGET_RANGE_EPS = 0.04;
export const RUN_FIRST_ENEMY_ARRIVAL = 1.15;
export const RUN_INTRO_WEASEL_INTERVAL = 0.85;
export const RUN_LINK_RANGE = 2.5;

// Solo-board combat & economy tuning constants.
export const RUN_ENEMY_SPEED_MULT = 0.78;
export const RUN_ENEMY_HP_MULT: Readonly<Record<EnemyKind, number>> = {
  boar: 0.6,
  mole: 0.8,
  weasel: 0.75,
  raccoon: 0.9,
  pale_stag: 1.0,
  root_brute: 0.85,
};

// Daily path and deck limits.
export const PATH_PER_DAY = 3;
export const LIFTS_PER_DAY = 3;
export const MIN_PATH = 3;
export const REPEAT_MULT = 0.5;
export const STARTER_DECK = ['lantern', 'lantern', 'lantern', 'acorn', 'acorn', 'acorn', 'hive', 'hive', 'hive'] as const;

// Ground and terrain rules.
export type Ground = 'thorn' | 'high';
export type GroundAt = (p: GridPos) => Ground | null;
/** Damage each time a raider walks onto a thorn tile, lit or dark. */
export const THORN_DAMAGE = 10;
/** Extra reach for a building on high ground. */
export const HIGH_REACH = 1;
export const GROUND_TEXT: Record<Ground, string> = {
  thorn: `Thorns hurt raiders (−${THORN_DAMAGE}), even in the dark.`,
  high: `Towers on high ground reach ${HIGH_REACH} tile farther.`,
};

export type TerrainMix = 'thorn' | 'cliff';
export const terrainMix = (seed: number): TerrainMix => (seed % 2 ? 'cliff' : 'thorn');
/** Patches of each ground on a map, and tiles in each patch. */
export const TERRAIN_PATCHES: Record<TerrainMix, Record<Ground, { patches: number; size: number }>> = {
  thorn: { high: { patches: 1, size: 4 }, thorn: { patches: 5, size: 3 } },
  cliff: { high: { patches: 5, size: 4 }, thorn: { patches: 2, size: 3 } },
};

// Modifiers: a run can change one of the base rules from Day 1.
export type Modifier = 'bees' | 'thorn' | 'goat';
/** Extra reach for hits on raiders walking over high ground on Goat Path. */
export const CLIMB_REACH = 1;
export const MODIFIERS: Record<Modifier, { name: string; short: string; text: string }> = {
  bees: { name: 'Night Bees', short: 'Beehives need dark', text: 'Beehives only sting in the dark. Acorn Towers need light.' },
  thorn: { name: 'Thorn Trail', short: 'Taken path turns thorny', text: 'Path tiles you take back turn into thorns. You don’t get the tile back.' },
  goat: { name: 'Goat Path', short: 'Path climbs ledges', text: `Path can climb high ground. Nothing else can. Towers reach ${CLIMB_REACH} tile farther onto high ground.` },
};
/** Modifiers in rotation. Goat Path is parked: bots do nearly as well ignoring it. */
export const MODIFIERS_IN_PLAY: readonly Modifier[] = ['bees', 'thorn'];
/** Raider health multiplier for each modifier, so runs stay similarly difficult. */
export const MODIFIER_HEALTH: Record<Modifier | 'none', number> = { none: 1.25, bees: 0.9, thorn: 1.3, goat: 1.22 };

// Relics: two pieces of the great tree lie in the dark. The first one light reaches wakes for the rest of the run.
export type Relic = 'ember' | 'root';
export const RELIC_KINDS: readonly Relic[] = ['ember', 'root'];
/** Ember Heart: damage on every lit path tile. */
export const EMBER_BURN = 6;
/** Glowroot: buildings hit this much harder while the path is no longer than this. */
export const GLOWROOT = { path: 13, mult: 1.5 };
/** How far relics lie from the Fire. Nearer than this, the first Lantern would wake one by accident. */
export const RELIC_DISTANCE = { min: 5.2, max: 6.8 };
/** `short` is what the map says under its name. */
export const RELICS: Record<Relic, { name: string; short: string; text: string }> = {
  ember: { name: 'Ember Heart', short: `Lit path burns for ${EMBER_BURN}`, text: `Every lit path tile burns raiders for ${EMBER_BURN}.` },
  root: { name: 'Glowroot', short: `Short path: ${GLOWROOT.mult}× tower hits`, text: `Towers hit ${GLOWROOT.mult}× harder while the path is ${GLOWROOT.path} tiles or shorter.` },
};
export const RELIC_TEXT = 'Put a Lantern near one relic to wake it. The other stays asleep.';

/** Why a building hit nobody last night, on a tag at its foot. */
export const IDLE_TEXT: Record<IdleReason, string> = {
  far: 'Too far', dark: 'Needs light', light: 'Needs dark',
};

/** Raiders get tougher from Night 4, when a relic can be awake. A step a night, so no night is a wall. */
export const LATE_HEALTH = { from: 4, steps: [1.1, 1.25, 1.4, 1.45, 1.55] };
export const lateHealth = (day: number) => day < LATE_HEALTH.from ? 1 : LATE_HEALTH.steps[Math.min(day - LATE_HEALTH.from, LATE_HEALTH.steps.length - 1)];

// Buildings.
export type BuildingKind = 'acorn' | 'hive';
export const BUILDINGS: Record<BuildingKind, { reach: number; damage: number }> = {
  acorn: { reach: 2.5, damage: 20 },
  hive: { reach: 1.5, damage: 30 },
};
export const buildingReach = (kind: BuildingKind, high: boolean) => BUILDINGS[kind].reach + (high ? HIGH_REACH : 0);

// Preset clearing maps (terrain + raider). Modifiers are chosen or rolled independently.
export const MAPS: readonly { seed: number; label: string; note: string }[] = [
  { seed: 14, label: 'Thorn Hollow', note: 'Thorns and Moles.' },
  { seed: 1, label: 'Stone Ledges', note: 'High ground and Boars.' },
  { seed: 12, label: 'Thorny Delta', note: 'Thorns and Boars.' },
  { seed: 9003, label: 'High Clearing', note: 'High ground and Moles.' },
];

/** The seed (null: a new random map each time) and modifier that Play starts. */
export interface RunChoice { seed: number | null; modifier: Modifier | null }

/** The menu map after this one. Any other map leads to the first. */
export const nextMap = (seed: number | null) => MAPS[(MAPS.findIndex(m => m.seed === seed) + 1) % MAPS.length];

export const UNLOCK_NIGHT = 5;

export interface RunUnlocks {
  /** Finish one game, won or lost, to choose a map. */
  maps: boolean;
  /** Reach Night 5 (Pale Stag) for modifiers, and the Daily that can have one. */
  modifiers: boolean;
  /** Win a game for random maps and seeds. */
  custom: boolean;
}

export function getUnlocks(best: { bestDay: number; totalWins: number }): RunUnlocks {
  const won = best.totalWins > 0;
  return { maps: best.bestDay > 0 || won, modifiers: best.bestDay >= UNLOCK_NIGHT || won, custom: won };
}

/** What is still locked, in one line. */
export function nextUnlock(u: RunUnlocks): string | null {
  if (!u.modifiers) return `Reach Night ${UNLOCK_NIGHT} to unlock extra rules and the Daily.`;
  return u.custom ? null : 'Win a game to unlock random maps.';
}

/** What a finished game just unlocked. */
export function unlockNews(before: RunUnlocks, after: RunUnlocks): string | null {
  const news = [
    !before.maps && after.maps && `${MAPS.length - 1} more maps`,
    !before.modifiers && after.modifiers && 'extra rules and the Daily',
    !before.custom && after.custom && 'random maps',
  ].filter(Boolean);
  return news.length ? `Unlocked: ${news.join(', ')}.` : null;
}

export const RUN_CARD_SPECS: Record<
  CardKind,
  { kind: CardKind; name: string; shortDesc: string; tileId: Card['tileId'] }
> = {
  path: {
    kind: 'path',
    name: 'Path',
    shortDesc: 'Steers raiders past your towers.',
    tileId: 'path',
  },
  lantern: {
    kind: 'lantern',
    name: 'Lantern',
    shortDesc: 'Lights the ground so towers can work.',
    tileId: 'lantern',
  },
  acorn: {
    kind: 'acorn',
    name: 'Acorn Tower',
    shortDesc: `Long reach. Hits for ${BUILDINGS.acorn.damage} each time raiders walk in.`,
    tileId: 'acorn_tower',
  },
  hive: {
    kind: 'hive',
    name: 'Beehive',
    shortDesc: `Short reach. Stings for ${BUILDINGS.hive.damage} each time raiders walk in.`,
    tileId: 'beehive',
  },
};

// Raiders and waves.
export type RaiderKind = 'weasel' | 'raccoon' | RunRaiderKind | BossEnemyKind;
export interface BossSlot { kind: BossEnemyKind; night: number }
export type BossAlert = 'far' | 'tomorrow' | 'tonight';
export interface BossSpec {
  /** Very short phrase for compact cards and the Run Stamp. */
  short: string;
  rule: string;
  /** One short line for a calm heads-up the day before. */
  soon: string;
  /** What the player can do about it. */
  plan: string;
  /** Accent color for spawn/route markers. */
  accent: string;
  /** False when the boss walks its own route instead of the main path. */
  startsAtPathHead: boolean;
  /** True when viewing this boss should dim the lights it puts out. */
  dimsLights: boolean;
}
/** The Pale Stag's one rule. */
export const STAG_TEXT = 'Lanterns next to the path go out when it comes.';
/** The Root Brute's one rule. */
export const BRUTE_TEXT = 'It walks straight from the path’s end to the fire, flattening what’s in the way.';
/** Per-boss behavior and presentation metadata, so runs can swap boss slots freely. */
export const BOSS_SPECS: Record<BossEnemyKind, BossSpec> = {
  pale_stag: {
    short: 'Puts out Lanterns',
    rule: STAG_TEXT,
    soon: 'Lanterns next to the path go out.',
    plan: 'Light the path from 2 tiles away. Those Lanterns stay lit.',
    accent: '#5B2B78',
    startsAtPathHead: true,
    dimsLights: true,
  },
  root_brute: {
    short: 'Walks straight to fire',
    rule: BRUTE_TEXT,
    soon: 'It walks straight from the path’s end to the fire.',
    plan: 'End the path where its walk passes your towers.',
    accent: '#4F6A3B',
    startsAtPathHead: false,
    dimsLights: false,
  },
};
export const RAIDER_TEXT: Record<RaiderKind, string> = {
  weasel: 'Fast and weak.',
  raccoon: 'Takes more hits.',
  boar: 'Each tower can only hit it once.',
  mole: `Safe underground until ${RUN_MOLE_SURFACE_TILES} tiles from the fire.`,
  pale_stag: `Boss. ${STAG_TEXT}`,
  root_brute: `Final boss. ${BRUTE_TEXT}`,
};
export const SPECIAL_RAIDER_NAME: Record<RunRaiderKind, string> = { boar: 'Boar', mole: 'Mole' };
export const SPECIAL_RAIDER_SHORT: Record<RunRaiderKind, string> = {
  boar: '1 hit per tower',
  mole: 'Digs underground',
};
export const SPECIAL_RAIDER_ADVICE: Record<RunRaiderKind, string> = {
  boar: 'Each tower can only hit a Boar once.',
  mole: `Moles dig underground. Nothing can hit them until ${RUN_MOLE_SURFACE_TILES} tiles from the fire.`,
};
export interface WaveGroup { kind: RaiderKind; count: number; hp: number }

const HP: Record<RaiderKind, (day: number) => number> = {
  weasel: (d) => 15 + 10 * d,
  raccoon: (d) => 20 + 18 * d,
  boar: (d) => 20 + 20 * d,
  mole: (d) => 20 + 16 * d,
  pale_stag: () => 146,
  root_brute: () => 108,
};
/** Each run has one special raider, known from Day 1. */
export const SPECIAL_RAIDER_FROM = 3;
/** Default boss lineup for a run; future runs can pass a different schedule. */
export const DEFAULT_BOSSES: readonly BossSlot[] = [
  { kind: 'pale_stag', night: 5 },
  { kind: 'root_brute', night: 9 },
];
const WAVES: readonly (readonly [RaiderKind | 'special', number][])[] = [
  [['weasel', 2]],
  [['weasel', 3], ['raccoon', 1]],
  [['weasel', 3], ['raccoon', 1], ['special', 1]],
  [['weasel', 4], ['raccoon', 1], ['special', 1]],
  [['weasel', 4], ['special', 1]],
  [['weasel', 5], ['raccoon', 2], ['special', 2]],
  [['weasel', 6], ['raccoon', 2], ['special', 2]],
  [['weasel', 6], ['raccoon', 3], ['special', 3]],
  [['weasel', 6], ['raccoon', 2], ['special', 3]],
];

/** True for boss enemies. */
export const isBossKind = (kind: string): kind is BossEnemyKind => kind in BOSS_SPECS;

/** How close a boss night is from `day`: tonight, tomorrow, or farther away. */
export const bossAlert = (day: number, night: number): BossAlert =>
  night === day ? 'tonight' : night === day + 1 ? 'tomorrow' : 'far';

/** The boss that comes on this night, if there is one. */
export const bossOn = (day: number, bosses: readonly BossSlot[] = DEFAULT_BOSSES): BossEnemyKind | undefined =>
  bosses.find((b) => b.night === day)?.kind;

/** The next boss from this day on, tonight's included. */
export function nextBoss(day: number, bosses: readonly BossSlot[] = DEFAULT_BOSSES): (BossSlot & { alert: BossAlert }) | null {
  const slot = bosses.find((b) => b.night >= day);
  return slot ? { ...slot, alert: bossAlert(day, slot.night) } : null;
}

/** The boss to signal right now: only the day before or the day it comes. */
export function upcomingBoss(day: number, bosses: readonly BossSlot[] = DEFAULT_BOSSES): (BossSlot & { alert: 'tomorrow' | 'tonight' }) | null {
  const next = nextBoss(day, bosses);
  return next && next.alert !== 'far' ? (next as BossSlot & { alert: 'tomorrow' | 'tonight' }) : null;
}

export function getWave(day: number, special: RunRaiderKind, modifier: Modifier | null = null, bosses: readonly BossSlot[] = DEFAULT_BOSSES): WaveGroup[] {
  const base = WAVES[Math.min(day, WAVES.length) - 1];
  const boss = bossOn(day, bosses);
  const entries: readonly (readonly [RaiderKind | 'special', number])[] = boss ? [...base, [boss, 1]] : base;
  return entries.map(([k, count]) => {
    const kind = k === 'special' ? special : k;
    return { kind, count, hp: Math.round(HP[kind](day) * MODIFIER_HEALTH[modifier ?? 'none'] * lateHealth(day)) };
  });
}

export function isRaiderKind(kind: EnemyKind): kind is RaiderKind {
  return kind in HP;
}

/** Player-facing enemy name. */
export function getEnemyName(kind: EnemyKind): string {
  return ENEMY_SPECS[kind]?.name ?? kind;
}

export function getEnemyFireDamage(kind: EnemyKind): number {
  return ENEMY_SPECS[kind].fireDamage;
}

/** Fire health tonight's raiders will take, from the forecast. */
export const fireLoss = (falls: readonly { kind: EnemyKind; count: number; at: unknown }[]): number =>
  falls.reduce((sum, f) => sum + (f.at ? 0 : f.count * getEnemyFireDamage(f.kind)), 0);

export const RUN_RAIDER_KINDS: readonly RunRaiderKind[] = ['boar', 'mole'];

/** This run's special raider (does not consume deck RNG). */
export function rollRunRaider(seed: number): RunRaiderKind {
  let s = ((seed >>> 0) ^ 0x6d2b79f5) >>> 0;
  s = Math.imul(s ^ (s >>> 15), 0x2c1b3c6d) >>> 0;
  s = Math.imul(s ^ (s >>> 12), 0x297a2d39) >>> 0;
  return RUN_RAIDER_KINDS[((s ^ (s >>> 15)) >>> 0) % RUN_RAIDER_KINDS.length];
}

const MODIFIER_ROLL: readonly (Modifier | null)[] = [null, ...MODIFIERS_IN_PLAY];
/** The modifier rolled for a seed when none is chosen. */
export function modifierFor(seed: number): Modifier | null {
  return MODIFIER_ROLL[((Math.imul((seed ^ 0x3c6ef372) >>> 0, 0x9e3779b1) >>> 0) >>> 16) % MODIFIER_ROLL.length];
}

// Card metadata.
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
  return { family, familyLabel: 'Building', placement: input.kind === 'lantern' ? 'Near light' : 'In light' };
}

/** What a card does. A modifier or relic can change it. */
export function getCardShortDesc(card: Card, modifier: Modifier | null = null, relic: Relic | null = null): string {
  if (relic === 'ember' && card.kind === 'lantern') return `Lights the ground. Lit path burns raiders for ${EMBER_BURN}.`;
  if (modifier === 'bees' && card.kind === 'hive') return `Short reach. Stings for ${BUILDINGS.hive.damage} — only in the dark.`;
  if (modifier === 'bees' && card.kind === 'lantern') return 'Lights the ground. Acorn Towers need light. Beehives need dark.';
  return RUN_CARD_SPECS[card.kind]?.shortDesc ?? card.shortDesc;
}

export function getTowerRange(elevation: number, kind: BuildingKind = 'acorn'): number {
  return buildingReach(kind, elevation >= HILL_TOP);
}

export function isWithinTowerRange(from: GridPos, to: GridPos, range: number): boolean {
  return gridDist(from, to) <= range + RUN_TARGET_RANGE_EPS;
}

// Hit planning (shared by forecast, combat, and bots).
export interface PlacedBuilding { pos: GridPos; kind: BuildingKind }
export interface Hit {
  /** Index into the path, 0 = where raiders come in. */
  step: number;
  /** The building, or the path tile itself for thorns and light. */
  from: GridPos;
  kind: BuildingKind | 'thorn' | 'light';
  damage: number;
  half: boolean;
}

/** Path tiles where Moles are still underground, counted from where raiders come in. */
export const moleTunnel = (length: number) => Math.max(0, length - RUN_MOLE_SURFACE_TILES);

/** When the Pale Stag comes, every Lantern this close to the path goes out until dawn: the tiles beside it, corners included. */
export const SNUFF_REACH = 1.5;
export const isSnuffed = (lantern: GridPos, path: readonly GridPos[]) => path.some((p) => gridDist(p, lantern) <= SNUFF_REACH);
export interface Light { pos: GridPos; r: number; lantern: boolean }
/** What is still lit when the Pale Stag walks. */
export function litForStag(path: readonly GridPos[], lights: readonly Light[]): (p: GridPos) => boolean {
  const left = lights.filter((l) => !l.lantern || !isSnuffed(l.pos, path));
  return (p) => left.some((l) => gridDist(l.pos, p) <= l.r);
}

/** The Root Brute's way: a straight line of tiles from the path's end to the Fire, leaving out the Fire. */
export function bruteLine(path: readonly GridPos[], fire: GridPos): GridPos[] {
  const from = path[0], n = Math.max(Math.abs(fire.x - from.x), Math.abs(fire.y - from.y));
  return Array.from({ length: n }, (_, i) => ({ x: Math.round(from.x + (fire.x - from.x) * i / n), y: Math.round(from.y + (fire.y - from.y) * i / n) }));
}
/** Where the Root Brute walks, and what is left standing and lit at each step. It flattens a building or Lantern by stepping on it. */
export interface BruteWalk { line: GridPos[]; isLit: (p: GridPos, step: number) => boolean; flat: (p: GridPos, step: number) => boolean }
export function bruteWalk(path: readonly GridPos[], fire: GridPos, lights: readonly Light[]): BruteWalk {
  const line = bruteLine(path, fire);
  const flat = (p: GridPos, step: number) => { const at = line.findIndex((q) => q.x === p.x && q.y === p.y); return at >= 0 && at <= step; };
  return { line, flat, isLit: (p, step) => lights.some((l) => gridDist(l.pos, p) <= l.r && !(l.lantern && flat(l.pos, step))) };
}

/**
 * Every hit one raider takes walking the path. A building hits once per visit: at the first
 * lit tile after the path enters its reach. It must leave reach before it can hit again.
 * Thorns hurt first, lit or not, and don't count as a kind of building.
 * On Night Bees, Beehives hit on dark tiles instead of lit ones.
 * With the Ember Heart awake, every lit tile burns. With the Glowroot awake, a short path makes buildings hit harder.
 * A Mole can't be hit until it comes up. A Boar can only be hit once by each building.
 */
export function planHits(
  path: readonly GridPos[], buildings: readonly PlacedBuilding[], isLit: (p: GridPos, step: number) => boolean, special?: RunRaiderKind, at: GroundAt = () => null, modifier: Modifier | null = null, relic: Relic | null = null,
  /** The Root Brute walks its own line: how long the real path is, and what it has flattened. */
  own: { length: number; flat: BruteWalk['flat'] } | null = null,
): Hit[] {
  const hits: Hit[] = [];
  const done = buildings.map(() => false);
  const surface = special === 'mole' ? moleTunnel(path.length) : 0;
  const strength = relic === 'root' && (own?.length ?? path.length) <= GLOWROOT.path ? GLOWROOT.mult : 1;
  let last: BuildingKind | null = null;
  path.forEach((tile, step) => {
    if (at(tile) === 'thorn' && step >= surface) hits.push({ step, from: tile, kind: 'thorn', half: false, damage: THORN_DAMAGE });
    const lit = isLit(tile, step);
    if (relic === 'ember' && lit && step >= surface) hits.push({ step, from: tile, kind: 'light', half: false, damage: EMBER_BURN });
    const climb = at(tile) === 'high' ? CLIMB_REACH : 0;
    const now: { i: number; d: number }[] = [];
    buildings.forEach((b, i) => {
      const d = gridDist(b.pos, tile);
      if (d > buildingReach(b.kind, at(b.pos) === 'high') + climb + 0.04) done[i] &&= special === 'boar';
      else if (step >= surface && !done[i] && !own?.flat(b.pos, step) && lit !== (modifier === 'bees' && b.kind === 'hive')) now.push({ i, d });
    });
    // Closest first when several reach the same tile.
    now.sort((a, b) => a.d - b.d || buildings[a.i].pos.y - buildings[b.i].pos.y || buildings[a.i].pos.x - buildings[b.i].pos.x);
    for (const { i } of now) {
      const { kind, pos } = buildings[i];
      const half = kind === last;
      hits.push({ step, from: pos, kind, half, damage: Math.round(BUILDINGS[kind].damage * (half ? REPEAT_MULT : 1) * strength) });
      done[i] = true;
      last = kind;
    }
  });
  return hits;
}

export interface RaiderOutcome { kind: RaiderKind; count: number; hp: number; damage: number; step: number | null; at: GridPos | null }
/** Damage still missing before this raider is stopped; 0 if it already is. */
export const damageShort = (f: RaiderOutcome) => f.at ? 0 : Math.max(1, f.hp - f.damage);
const total = (hits: readonly Hit[]) => hits.reduce((sum, h) => sum + h.damage, 0);

function planOutcome(path: readonly GridPos[], hits: readonly Hit[], group: WaveGroup): RaiderOutcome {
  let left = group.hp;
  const hit = hits.find((h) => (left -= h.damage) <= 0);
  return { ...group, damage: total(hits), step: hit?.step ?? null, at: hit ? path[hit.step] : null };
}

export interface HitView { hits: { pos: GridPos; hits: Hit[] }[]; damage: number }
/** `damage` and `hits` are for ordinary raiders. `special` is the same for this run's Mole or Boar. */
export interface HitPlan extends HitView { falls: RaiderOutcome[]; special: HitView & { kind: RunRaiderKind }; boss: HitView | null }
/** The hits this kind of raider takes. */
export const hitsOn = (plan: HitPlan, kind: EnemyKind): HitView => kind === plan.special.kind ? plan.special : isBossKind(kind) && plan.boss ? plan.boss : plan;

function view(path: readonly GridPos[], hits: readonly Hit[]): HitView {
  const byStep = new Map<number, Hit[]>();
  for (const h of hits) byStep.set(h.step, [...(byStep.get(h.step) ?? []), h]);
  return { hits: [...byStep].map(([step, list]) => ({ pos: path[step], hits: list })), damage: total(hits) };
}

export function buildPlan(
  path: readonly GridPos[], buildings: readonly PlacedBuilding[], isLit: (p: GridPos) => boolean, groups: readonly WaveGroup[], special: RunRaiderKind, at: GroundAt = () => null, modifier: Modifier | null = null, relic: Relic | null = null, stagLit: (p: GridPos) => boolean = isLit, brute: BruteWalk | null = null,
): HitPlan {
  const hits = planHits(path, buildings, isLit, undefined, at, modifier, relic);
  const specialHits = planHits(path, buildings, isLit, special, at, modifier, relic);
  const comes = (kind: RaiderKind) => groups.some((g) => g.kind === kind);
  const walk = brute && comes('root_brute') ? brute.line : path;
  const bossHits = comes('pale_stag') ? planHits(path, buildings, stagLit, undefined, at, modifier, relic)
    : walk !== path ? planHits(walk, buildings, brute!.isLit, undefined, at, modifier, relic, { length: path.length, flat: brute!.flat }) : null;
  return {
    ...view(path, hits),
    falls: groups.map((g) => bossHits && isBossKind(g.kind) ? planOutcome(walk, bossHits, g) : planOutcome(path, g.kind === special ? specialHits : hits, g)),
    special: { kind: special, ...view(path, specialHits) },
    boss: bossHits && view(walk, bossHits),
  };
}
