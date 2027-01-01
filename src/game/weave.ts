import { RUN_MOLE_SURFACE_TILES, gridDist } from './constants';
import type { EnemyKind, GridPos, RunRaiderKind } from './types';

// The rules of the path-weaving prototype. Every number lives here.
export const WEAVE_PATH_PER_DAY = 3;
export const WEAVE_LIFTS_PER_DAY = 3;
export const WEAVE_MIN_PATH = 3;
export const WEAVE_REPEAT_MULT = 0.5;

export type WeaveGround = 'bramble' | 'high';
export type GroundAt = (p: GridPos) => WeaveGround | null;
/** Damage each time a raider walks onto a bramble tile, lit or dark. */
export const WEAVE_BRAMBLE_DAMAGE = 10;
/** Extra reach for a building on high ground. */
export const WEAVE_HIGH_REACH = 1;
export const WEAVE_GROUND_TEXT = {
  bramble: `Brambles hurt raiders each time the path crosses them, even in the dark (−${WEAVE_BRAMBLE_DAMAGE}).`,
  high: 'Buildings on high ground reach 1 tile farther. The path has to go around.',
};

/** A run can change one of the base rules. */
export type WeaveFlip = 'bees' | 'thorn' | 'goat';
/** Extra reach for hits on raiders walking over high ground on Goat Path. */
export const WEAVE_CLIMB_REACH = 1;
export const WEAVE_FLIPS: Record<WeaveFlip, { name: string; text: string }> = {
  bees: { name: 'Night Bees', text: 'Beehives only sting raiders in the dark. Acorn Towers still need light.', },
  thorn: { name: 'Thorn Trail', text: 'Path you pick up grows into brambles. You don’t get the tile back.', },
  goat: { name: 'Goat Path', text: `The path can climb high ground, but buildings can’t. Raiders up there can be hit from ${WEAVE_CLIMB_REACH} tile farther.`, },
};
/** Rules that maps can have. Goat Path is parked: bots do nearly as well ignoring it. */
export const WEAVE_FLIPS_IN_PLAY: readonly WeaveFlip[] = ['bees', 'thorn'];
/** Raider health for each rule, so that every map is about as hard. */
export const WEAVE_FLIP_HEALTH: Record<WeaveFlip | 'none', number> = { none: 1.25, bees: 0.9, thorn: 1.3, goat: 1.22 };

/** Two pieces of the great tree lie in the dark. The first one light reaches wakes for the rest of the run. */
export type WeaveRelic = 'ember' | 'root';
export const WEAVE_RELIC_KINDS: readonly WeaveRelic[] = ['ember', 'root'];
/** Ember Heart: damage on every lit path tile. */
export const WEAVE_EMBER_BURN = 6;
/** Glowroot: buildings hit this much harder while the path is no longer than this. */
export const WEAVE_ROOT = { path: 13, mult: 1.5 };
/** How far relics lie from the Fire. Nearer than this, the first Lantern would wake one by accident. */
export const WEAVE_RELIC_DISTANCE = { min: 5.2, max: 6.8 };
export const WEAVE_RELICS: Record<WeaveRelic, { name: string; text: string }> = {
  ember: { name: 'Ember Heart', text: `Light burns raiders: −${WEAVE_EMBER_BURN} on every lit path tile.` },
  root: { name: 'Glowroot', text: `Buildings do ${WEAVE_ROOT.mult}× damage while your path is ${WEAVE_ROOT.path} tiles or shorter.` },
};
export const WEAVE_RELIC_TEXT = 'Two relics lie in the dark. The first one your light reaches wakes up for the rest of the run. The other stays asleep.';

/** Raiders are tougher once a relic can be awake. */
export const WEAVE_LATE = { from: 4, health: 1.4 };

export type WeaveMap = 'bramble' | 'cliff';
export const weaveMap = (seed: number): WeaveMap => (seed % 2 ? 'cliff' : 'bramble');
/** Patches of each ground on a map, and tiles in each patch. */
export const WEAVE_PATCHES: Record<WeaveMap, Record<WeaveGround, { patches: number; size: number }>> = {
  bramble: { high: { patches: 1, size: 4 }, bramble: { patches: 5, size: 3 } },
  cliff: { high: { patches: 5, size: 4 }, bramble: { patches: 2, size: 3 } },
};
export const weaveReach = (kind: WeaveBuilding, high: boolean) => WEAVE_BUILDINGS[kind].reach + (high ? WEAVE_HIGH_REACH : 0);
export const WEAVE_DECK = ['lantern', 'lantern', 'lantern', 'acorn', 'acorn', 'acorn', 'hive', 'hive', 'hive'] as const;

export type WeaveBuilding = 'acorn' | 'hive';
export const WEAVE_BUILDINGS: Record<WeaveBuilding, { reach: number; damage: number }> = {
  acorn: { reach: 2.5, damage: 20 },
  hive: { reach: 1.5, damage: 30 },
};

export type WeaveRaider = 'weasel' | 'stoat' | RunRaiderKind | 'briarback_boss' | 'brute_boss';
export const WEAVE_RAIDER_TEXT: Record<WeaveRaider, string> = {
  weasel: 'Quick and weak.', stoat: 'Takes more hits.', boar: 'Charges past. Each building can only hit it once.',
  mole: `Can’t be hit until it comes up, ${RUN_MOLE_SURFACE_TILES} tiles from the Fire.`,
  briarback_boss: 'Boss. Takes a lot of hits.', brute_boss: 'Boss. The toughest of all.',
};
export const WEAVE_SPECIAL_NAME: Record<RunRaiderKind, string> = { boar: 'Boar', mole: 'Mole' };
export const WEAVE_SPECIAL_ADVICE: Record<RunRaiderKind, string> = {
  boar: 'Each building can only hit a Boar once.',
  mole: `Moles dig under the path and come up ${RUN_MOLE_SURFACE_TILES} tiles from the Fire. Nothing can hit them before that.`,
};
export interface WeaveGroup { kind: WeaveRaider; count: number; hp: number }

const HP: Record<WeaveRaider, (day: number) => number> = {
  weasel: (d) => 15 + 10 * d,
  stoat: (d) => 20 + 18 * d,
  boar: (d) => 20 + 20 * d,
  mole: (d) => 20 + 16 * d,
  briarback_boss: () => 210,
  brute_boss: () => 420,
};
/** Each run has one special raider, known from Day 1. */
export const WEAVE_SPECIAL_FROM = 3;
const WAVES: readonly (readonly [WeaveRaider | 'special', number][])[] = [
  [['weasel', 2]],
  [['weasel', 3], ['stoat', 1]],
  [['weasel', 3], ['stoat', 1], ['special', 1]],
  [['weasel', 4], ['stoat', 1], ['special', 1]],
  [['weasel', 4], ['special', 1], ['briarback_boss', 1]],
  [['weasel', 5], ['stoat', 2], ['special', 2]],
  [['weasel', 6], ['stoat', 2], ['special', 2]],
  [['weasel', 6], ['stoat', 3], ['special', 3]],
  [['weasel', 6], ['stoat', 2], ['special', 3], ['brute_boss', 1]],
];

export function weaveWave(day: number, special: RunRaiderKind, flip: WeaveFlip | null = null): WeaveGroup[] {
  return WAVES[Math.min(day, WAVES.length) - 1].map(([k, count]) => {
    const kind = k === 'special' ? special : k;
    return { kind, count, hp: Math.round(HP[kind](day) * WEAVE_FLIP_HEALTH[flip ?? 'none'] * (day >= WEAVE_LATE.from ? WEAVE_LATE.health : 1)) };
  });
}

export interface PlacedBuilding { pos: GridPos; kind: WeaveBuilding }
export interface WeaveHit {
  /** Index into the path, 0 = where raiders come in. */
  step: number;
  /** The building, or the path tile itself for brambles and light. */
  from: GridPos;
  kind: WeaveBuilding | 'bramble' | 'light';
  damage: number;
  half: boolean;
}

/** Path tiles where Moles are still underground, counted from where raiders come in. */
export const moleTunnel = (length: number) => Math.max(0, length - RUN_MOLE_SURFACE_TILES);

/**
 * Every hit one raider takes walking the path. A building hits once per visit: at the first
 * lit tile after the path enters its reach. It must leave reach before it can hit again.
 * Brambles hurt first, lit or not, and don't count as a kind of building.
 * On Night Bees, Beehives hit on dark tiles instead of lit ones.
 * With the Ember Heart awake, every lit tile burns. With the Glowroot awake, a short path makes buildings hit harder.
 * A Mole can't be hit until it comes up. A Boar can only be hit once by each building.
 */
export function planHits(
  path: readonly GridPos[], buildings: readonly PlacedBuilding[], isLit: (p: GridPos) => boolean, special?: RunRaiderKind, at: GroundAt = () => null, flip: WeaveFlip | null = null, relic: WeaveRelic | null = null,
): WeaveHit[] {
  const hits: WeaveHit[] = [];
  const done = buildings.map(() => false);
  const surface = special === 'mole' ? moleTunnel(path.length) : 0;
  const strength = relic === 'root' && path.length <= WEAVE_ROOT.path ? WEAVE_ROOT.mult : 1;
  let last: WeaveBuilding | null = null;
  path.forEach((tile, step) => {
    if (at(tile) === 'bramble' && step >= surface) hits.push({ step, from: tile, kind: 'bramble', half: false, damage: WEAVE_BRAMBLE_DAMAGE });
    const lit = isLit(tile);
    if (relic === 'ember' && lit && step >= surface) hits.push({ step, from: tile, kind: 'light', half: false, damage: WEAVE_EMBER_BURN });
    const climb = at(tile) === 'high' ? WEAVE_CLIMB_REACH : 0;
    const now: { i: number; d: number }[] = [];
    buildings.forEach((b, i) => {
      const d = gridDist(b.pos, tile);
      if (d > weaveReach(b.kind, at(b.pos) === 'high') + climb + 0.04) done[i] &&= special === 'boar';
      else if (step >= surface && !done[i] && lit !== (flip === 'bees' && b.kind === 'hive')) now.push({ i, d });
    });
    // Closest first when several reach the same tile.
    now.sort((a, b) => a.d - b.d || buildings[a.i].pos.y - buildings[b.i].pos.y || buildings[a.i].pos.x - buildings[b.i].pos.x);
    for (const { i } of now) {
      const { kind, pos } = buildings[i];
      const half = kind === last;
      hits.push({ step, from: pos, kind, half, damage: Math.round(WEAVE_BUILDINGS[kind].damage * (half ? WEAVE_REPEAT_MULT : 1) * strength) });
      done[i] = true;
      last = kind;
    }
  });
  return hits;
}

export interface WeaveFall { kind: WeaveRaider; count: number; hp: number; damage: number; step: number | null; at: GridPos | null }
/** Damage still missing before this raider is stopped; 0 if it already is. */
export const weaveShort = (f: WeaveFall) => f.at ? 0 : Math.max(1, f.hp - f.damage);
const total = (hits: readonly WeaveHit[]) => hits.reduce((sum, h) => sum + h.damage, 0);

function planFall(path: readonly GridPos[], hits: readonly WeaveHit[], group: WeaveGroup): WeaveFall {
  let left = group.hp;
  const hit = hits.find((h) => (left -= h.damage) <= 0);
  return { ...group, damage: total(hits), step: hit?.step ?? null, at: hit ? path[hit.step] : null };
}

export interface HitView { hits: { pos: GridPos; hits: WeaveHit[] }[]; damage: number }
/** `damage` and `hits` are for ordinary raiders. `special` is the same for this run's Mole or Boar. */
export interface WeavePlan extends HitView { falls: WeaveFall[]; special: HitView & { kind: RunRaiderKind } }

function view(path: readonly GridPos[], hits: readonly WeaveHit[]): HitView {
  const byStep = new Map<number, WeaveHit[]>();
  for (const h of hits) byStep.set(h.step, [...(byStep.get(h.step) ?? []), h]);
  return { hits: [...byStep].map(([step, list]) => ({ pos: path[step], hits: list })), damage: total(hits) };
}

export function buildPlan(
  path: readonly GridPos[], buildings: readonly PlacedBuilding[], isLit: (p: GridPos) => boolean, groups: readonly WeaveGroup[], special: RunRaiderKind, at: GroundAt = () => null, flip: WeaveFlip | null = null, relic: WeaveRelic | null = null,
): WeavePlan {
  const hits = planHits(path, buildings, isLit, undefined, at, flip, relic);
  const specialHits = planHits(path, buildings, isLit, special, at, flip, relic);
  return {
    ...view(path, hits),
    falls: groups.map((g) => planFall(path, g.kind === special ? specialHits : hits, g)),
    special: { kind: special, ...view(path, specialHits) },
  };
}

export function isWeaveRaider(kind: EnemyKind): kind is WeaveRaider {
  return kind in HP;
}
