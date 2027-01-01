import { GRID_SIZE, TILE_SPECS, gridDist, sameTile } from './constants';
import { leaveDawn, playAction, type Checkpoint, type JournalEntry } from './journal';
import { RUN_CARD_SPECS, RUN_LINK_RANGE, RUN_MAX_DAYS, RUN_PLAYS_PER_DAY, fireLoss } from './rules';
import { Sim } from './sim';
import type { CardKind } from './runTypes';
import type { GridPos } from './types';
import { buildPlan, buildingReach, getWave, litForStag, bruteWalk, type Light, type PlacedBuilding } from './rules';

type Play = { kind: Exclude<CardKind, 'path'>; pos: GridPos };
/** The night worth playing again, and why. */
export interface Hindsight { day: number; text: string; plays: Play[] | null }

interface Village { buildings: PlacedBuilding[]; lights: Light[]; lanterns: GridPos[] }

function villageOf(sim: Sim): Village {
  const tiles = sim.grid.flat();
  return {
    buildings: tiles.flatMap((t): PlacedBuilding[] => t.tileId === 'acorn_tower' ? [{ pos: t.gridPos, kind: 'acorn' }] : t.tileId === 'beehive' ? [{ pos: t.gridPos, kind: 'hive' }] : []),
    lights: tiles.filter((t) => t.isConnectedToFire && t.baseLightRadius > 0).map((t) => ({ pos: t.gridPos, r: t.baseLightRadius, lantern: t.tileId === 'lantern' })),
    lanterns: [sim.firePos, ...tiles.filter((t) => t.tileId === 'lantern').map((t) => t.gridPos)],
  };
}

/**
 * The least the Fire could have lost tonight on the path that was laid, by playing the day's hand differently.
 * `morning` is the village before any card was played.
 */
function bestPlays(sim: Sim, morning: Village, hand: Play['kind'][], relicAtDawn: Sim['relicAwake']): { lost: number; plays: Play[] } | null {
  const path = sim.pathheads[0].tiles;
  const wave = getWave(sim.day, sim.runRaider, sim.modifier);
  const relics = sim.grid.flat().filter((t) => t.relic);
  const taken = [...path, sim.firePos, ...morning.buildings.map((b) => b.pos), ...morning.lanterns, ...relics.map((t) => t.gridPos)];
  const free = sim.grid.flat().filter((t) => t.terrain !== 'creek' && !t.isBramble && !(sim.modifier === 'goat' && t.isCliff) &&
    !taken.some((p) => sameTile(p, t.gridPos))).map((t) => t.gridPos);
  const glow = { lantern: TILE_SPECS.lantern.baseLightRadius, acorn: TILE_SPECS.acorn_tower.baseLightRadius, hive: TILE_SPECS.beehive.baseLightRadius };
  const reaches = (kind: Play['kind'], p: GridPos) => kind === 'lantern' || path.some((q) => gridDist(p, q) <= buildingReach(kind, sim.groundAt(p) === 'high') + 0.04);
  let best: { lost: number; plays: Play[] } | null = null;
  const look = (v: Village, left: Play['kind'][], plays: Play[], max: number) => {
    const lit = new Set<number>();
    for (const p of path) if (v.lights.some((l) => gridDist(l.pos, p) <= l.r)) lit.add(p.y * GRID_SIZE + p.x);
    const relic = relicAtDawn ?? relics.find((t) => v.lights.some((l) => gridDist(l.pos, t.gridPos) <= l.r))?.relic ?? null;
    const { falls } = buildPlan(path, v.buildings, (p) => lit.has(p.y * GRID_SIZE + p.x), wave, sim.runRaider, sim.groundAt, sim.modifier, relic, litForStag(path, v.lights), bruteWalk(path, sim.firePos, v.lights));
    const lost = fireLoss(falls);
    if (!best || lost < best.lost) best = { lost, plays };
    if (plays.length === max) return;
    for (const kind of new Set(left)) for (const pos of free) {
      if (best.lost === 0) return;
      if (plays.some((x) => sameTile(x.pos, pos)) || !reaches(kind, pos)) continue;
      if (kind === 'lantern' ? !v.lanterns.some((l) => gridDist(l, pos) <= RUN_LINK_RANGE) : !v.lights.some((l) => gridDist(l.pos, pos) <= l.r)) continue;
      const rest = [...left]; rest.splice(rest.indexOf(kind), 1);
      look({
        buildings: kind === 'lantern' ? v.buildings : [...v.buildings, { pos, kind }],
        lights: [...v.lights, { pos, r: glow[kind], lantern: kind === 'lantern' }],
        lanterns: kind === 'lantern' ? [...v.lanterns, pos] : v.lanterns,
      }, rest, [...plays, { kind, pos }], max);
    }
  };
  // One card first, so the lesson is never longer than it has to be
  for (let max = 1; max <= RUN_PLAYS_PER_DAY; max++) look(morning, hand, [], max);
  return best;
}

const SPOT = ['at the start', 'in the middle', 'near the fire'];
/** "a Beehive halfway along and a Lantern near the Fire" */
function describePlays(plays: Play[], path: readonly GridPos[]): string {
  const named = plays.map(({ kind, pos }) => {
    const near = path.reduce((a, p, i) => gridDist(p, pos) < gridDist(path[a], pos) ? i : a, 0);
    const { name } = RUN_CARD_SPECS[kind];
    return { card: `${/^[AEIOU]/.test(name) ? 'an' : 'a'} ${name}`, spot: SPOT[Math.min(2, Math.floor((near / path.length) * 3))] };
  });
  return named.map(({ card, spot }, i) => spot === named[i + 1]?.spot ? card : `${card} ${spot}`).join(' and ');
}

/**
 * Replays a lost run and finds the night where other plays would have saved the most.
 * Only nights the Fire could have lived through count, so a retry can always be held.
 */
export function findHindsight(checkpoint: Checkpoint): Hindsight {
  const sim = new Sim(checkpoint.seed);
  sim.forceModifier = 'modifier' in checkpoint ? (checkpoint.modifier ?? 'none') : null;
  sim.startGame(checkpoint.seed);
  const kinds = () => sim.handCards.map((c) => c.kind as Play['kind']);
  let morning = villageOf(sim), hand = kinds(), relic = sim.relicAwake;
  let pick: { day: number; cost: number; saved: number; plays: Play[]; path: GridPos[]; unused: number } | null = null;
  let firstLeak = 0;
  for (const entry of checkpoint.entries) {
    if (entry.type === 'night') {
      const day = sim.day, before = sim.fireHp;
      const cost = fireLoss(sim.previewHits().falls);
      const best = cost ? bestPlays(sim, morning, hand, relic) : null;
      const saved = best ? cost - best.lost : 0;
      if (cost) firstLeak ||= day;
      // Holding the very last night wins the run, so that one comes first
      if (best && saved > 0 && best.lost < before && (!pick || day === RUN_MAX_DAYS || saved >= pick.saved)) {
        pick = { day, cost, saved, plays: best.plays, path: [...sim.pathheads[0].tiles], unused: sim.playsLeft };
      }
      if (!sim.ringBell()) break;
      while (sim.phase === 'NIGHT_PHASE') sim.step(0.05);
    } else if (entry.type === 'dawn') {
      if (!leaveDawn(sim, entry.reward)) break;
      morning = villageOf(sim); hand = kinds(); relic = sim.relicAwake;
    } else if (!playAction(sim, entry)) break;
    sim.drainEvents();
  }
  if (!pick) {
    const day = firstLeak || checkpoint.day;
    return { day, plays: null, text: `Try a different path from Day ${day}.` };
  }
  const { day, cost, saved, plays, path, unused } = pick;
  return {
    day, plays,
    text: `Day ${day}${unused ? ` (${unused} ${unused === 1 ? 'play' : 'plays'} left)` : ''}: ${describePlays(plays, path)} would have ${saved === cost ? 'stopped everyone' : `saved ${saved} fire health`}.`,
  };
}

/** The run as it stood on the morning of `day`. */
export function rewindTo(checkpoint: Checkpoint, day: number): Checkpoint {
  const entries: JournalEntry[] = [];
  let dawns = 0;
  for (const entry of checkpoint.entries) {
    if (dawns === day - 1) break;
    entries.push(entry);
    if (entry.type === 'dawn') dawns++;
  }
  return { ...checkpoint, day, entries, times: checkpoint.times?.slice(0, day - 1), facts: checkpoint.facts?.slice(0, day - 1), retries: (checkpoint.retries ?? 0) + 1 };
}
