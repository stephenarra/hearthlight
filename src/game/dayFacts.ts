import type { Checkpoint } from './journal';
import { fireLoss, flipFor } from './rules';
import type { Sim } from './sim';
import type { EnemyKind } from './types';
import { WEAVE_LIFTS_PER_DAY, weaveMap, type WeaveFlip, type WeaveMap, type WeaveRelic } from './weave';
import type { RunRaiderKind } from './types';

// What the list of moves can't say: moves taken back, clicks the game refused, and how each
// night went in plain numbers. Rules change often, and a run must still make sense when it no
// longer replays. Replay ignores all of this.

/** How the player got to this run. Only 'random' and 'new' are maps the player didn't choose. */
export type RunSource = 'menu' | 'daily' | 'seed' | 'random' | 'restart' | 'replay' | 'new' | 'retry';

export interface RunInfo {
  id: string;
  visit: string;
  /** 1 for the first run on this device. Retries count too. */
  n: number;
  source: RunSource;
  /** The first day played in this run. A retry starts later, and its earlier days are copies. */
  fromDay: number;
  startedAt: string;
  rules: string;
  /** Every build this run was played on. More than one if it was resumed after an update. */
  builds: string[];
  flip: WeaveFlip | null;
  raider: RunRaiderKind;
  ground: WeaveMap;
}

export interface NightFacts {
  fireHp: number;
  /** Fire health the forecast said would go. */
  forecast: number;
  /** Everything on the map, so one day's cards are the difference from the day before. */
  lanterns: number;
  acorns: number;
  hives: number;
  onHighGround: number;
  path: number;
  relic: WeaveRelic | null;
  pickedUp: number;
  pathLeft: number;
  playsLeft: number;
  /** Missing if the player left during the night. */
  result?: { lost: number; through: Partial<Record<EnemyKind, number>> };
}

export interface DayFacts {
  undos: number;
  /** Clicks the game turned down, by the code from `canPlaceCard`. */
  refused: Record<string, number>;
  /** Times the player asked to see a raider's hits on the map. */
  hitViews: number;
  /** Times the player opened the forecast or a raider's note. */
  forecastOpens: number;
  night?: NightFacts;
}

export function factsFor(checkpoint: Checkpoint, day: number): DayFacts {
  const facts = (checkpoint.facts ??= []);
  while (facts.length < day) facts.push(null);
  return (facts[day - 1] ??= { undos: 0, refused: {}, hitViews: 0, forecastOpens: 0 });
}

/** Call before the move: a click that will be refused, and why. Null if it will work or nothing is selected. */
export function refusalCode(sim: Sim, pos: { x: number; y: number }): string | null {
  if (sim.phase !== 'DAY_PHASE' || !sim.activeCard || sim.canLiftPath(pos)) return null;
  return sim.canPlaceCard(pos, sim.activeCard).code ?? null;
}

/** Call just before the night starts. */
export function nightFacts(sim: Sim): NightFacts {
  const tiles = sim.grid.flat();
  const count = (id: string) => tiles.filter((t) => t.tileId === id).length;
  return {
    fireHp: sim.fireHp,
    forecast: fireLoss(sim.planWeave().falls),
    lanterns: count('lantern'),
    acorns: count('acorn_tower'),
    hives: count('beehive'),
    onHighGround: tiles.filter((t) => (t.tileId === 'acorn_tower' || t.tileId === 'beehive') && sim.groundAt(t.gridPos) === 'high').length,
    path: sim.pathheads[0].tiles.length,
    relic: sim.relicAwake,
    pickedUp: WEAVE_LIFTS_PER_DAY - sim.liftsLeft,
    pathLeft: sim.pathLeft,
    playsLeft: sim.playsLeft,
  };
}

/** Call when the night is over, before the next day begins. */
export function addNightResult(night: NightFacts, sim: Sim): void {
  const through: Partial<Record<EnemyKind, number>> = {};
  for (const b of sim.breaches) through[b.kind] = (through[b.kind] ?? 0) + 1;
  night.result = { lost: night.fireHp - sim.fireHp, through };
}

export function mapInfo(sim: Sim): Pick<RunInfo, 'flip' | 'raider' | 'ground'> {
  return { flip: flipFor(sim.seed), raider: sim.runRaider, ground: weaveMap(sim.seed) };
}
