import * as constants from './constants';
import { COMBAT_STEP_SECONDS, isInBounds } from './constants';
import * as rules from './rules';
import type { DayFacts, RunInfo } from './dayFacts';
import type { Sim } from './sim';
import type { GridPos } from './types';

// Only player decisions are saved. Replaying them uses the same shuffle, combat,
// and draft rules as a live run. Never persist the renderer or transient inputs.
export type PlanAction =
  | { type: 'card'; uid: string }
  | { type: 'tile'; pos: GridPos }
  | { type: 'skip' };

export type JournalEntry =
  | PlanAction
  // fireHp after the night lets a replay prove it still matches.
  | { type: 'night'; fireHp?: number }
  | { type: 'dawn'; reward: null };

/** Wall-clock milliseconds spent on one day, by screen. */
export interface DayTime { plan: number; night: number; dawn: number }
/** Bumped when old saves can no longer replay. Older ones still load as records. */
export const CHECKPOINT_VERSION = 5;
export interface Checkpoint {
  version: 1 | 2 | 3 | 4 | 5;
  seed: number;
  day: number;
  /** Chosen modifier for this run (null = standard rules). Absent on older saves, which roll from the seed. */
  modifier?: rules.Modifier | null;
  /** Old runs could go on past Night 9. They stay as records and no longer replay. */
  endless?: boolean;
  entries: JournalEntry[];
  /** Index 0 is Day 1. Ignored by replay. */
  times?: (DayTime | null)[];
  /** Undos, refused clicks and how each night went. Index 0 is Day 1. Ignored by replay. */
  facts?: (DayFacts | null)[];
  /** Where this run came from. Ignored by replay. */
  info?: RunInfo;
  /** How many times an earlier day was played again after a loss. Ignored by replay. */
  retries?: number;
}

export interface RunRecord {
  rules: string;
  checkpoint: Checkpoint;
  /** null if the run has no ending: still in progress, or `left`. */
  result: { won: boolean; day: number; fireHp: number } | null;
  seed: number;
  /** Chosen modifier for this run, or null for standard rules. */
  modifier: string | null;
  finishedAt: string | null;
  /** The player started another run instead of finishing this one. */
  left?: true;
}

// Changes whenever a number or table in the rules changes. Code-only changes are
// caught by the replay itself, which checks each night against the record.
function fingerprint(...modules: object[]): string {
  const text = modules.map((m) => JSON.stringify(
    Object.keys(m).sort().map((key) => [key, (m as Record<string, unknown>)[key]]),
  )).join();
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 0x01000193);
  return 'r3-' + (hash >>> 0).toString(16).padStart(8, '0');
}
export const RULES_VERSION = fingerprint(rules, constants);

export function nightEntry(sim: Sim): JournalEntry {
  return { type: 'night', fireHp: sim.fireHp };
}

export function addTime(checkpoint: Checkpoint, day: number, screen: keyof DayTime, ms: number): void {
  if (!(ms > 0) || day < 1) return;
  const times = (checkpoint.times ??= []);
  while (times.length < day) times.push(null);
  const entry = (times[day - 1] ??= { plan: 0, night: 0, dawn: 0 });
  entry[screen] += Math.round(ms);
}

export function runRecord(
  checkpoint: Checkpoint,
  sim: Sim | null,
  result: RunRecord['result'],
  finishedAt: string | null = result ? new Date().toISOString() : null,
): RunRecord {
  return {
    // An unfinished run may be from before the last update.
    rules: checkpoint.info?.rules ?? RULES_VERSION,
    checkpoint,
    result,
    seed: checkpoint.seed,
    modifier: checkpoint.modifier ?? null,
    finishedAt,
  };
}

export function isRunRecord(value: unknown): value is RunRecord {
  const v = value as Partial<RunRecord> | null;
  if (!v || typeof v.rules !== 'string' || !isCheckpoint(v.checkpoint)) return false;
  if (!v.checkpoint.entries.every((e) => !!e && typeof e.type === 'string')) return false;
  const r = v.result;
  if (r !== null && !(r && typeof r.won === 'boolean' && Number.isInteger(r.day) && Number.isFinite(r.fireHp))) return false;
  return v.seed === v.checkpoint.seed &&
    (v.modifier === null || typeof v.modifier === 'string') &&
    (v.finishedAt === null || typeof v.finishedAt === 'string');
}

/** Raiders renamed on 2027-01-01. Saved runs and the play data may still use the old names. */
const OLD_RAIDERS: Readonly<Record<string, string>> = { stoat: 'raccoon', briarback_boss: 'pale_stag', brute_boss: 'root_brute' };

/** A saved run with today's names, or null if it is damaged. Before 2027-01-01 a modifier was called a `rule` or `flip`. */
export function readRunRecord(value: unknown): RunRecord | null {
  if (!value || typeof value !== 'object') return null;
  const record = structuredClone(value) as Record<string, any>;
  if (!('modifier' in record) && 'rule' in record) { record.modifier = record.rule; delete record.rule; }
  const info = record.checkpoint?.info;
  if (info && typeof info === 'object' && !('modifier' in info) && 'flip' in info) { info.modifier = info.flip; delete info.flip; }
  const facts = record.checkpoint?.facts;
  if (Array.isArray(facts)) for (const day of facts) {
    const result = day?.night?.result;
    if (!result?.through || typeof result.through !== 'object') continue;
    result.through = Object.fromEntries(Object.entries(result.through).map(([kind, n]) => [Object.hasOwn(OLD_RAIDERS, kind) ? OLD_RAIDERS[kind] : kind, n]));
  }
  return isRunRecord(record) ? record : null;
}

export function newCheckpoint(sim: Sim): Checkpoint {
  return { version: CHECKPOINT_VERSION, seed: sim.seed, day: sim.day, modifier: sim.modifier, entries: [] };
}

export function isCheckpoint(value: unknown): value is Checkpoint {
  const v = value as Partial<Checkpoint> | null;
  const validModifier = v?.modifier === undefined || v.modifier === null || (typeof v.modifier === 'string' && v.modifier in rules.MODIFIERS);
  return !!v && validModifier && [1, 2, 3, 4, CHECKPOINT_VERSION].includes(v.version as number) && typeof v.seed === 'number' && v.seed === (v.seed >>> 0) &&
    typeof v.day === 'number' && Number.isInteger(v.day) && v.day >= 1 && (v.endless === true || v.day <= 99) &&
    Array.isArray(v.entries);
}

export function playAction(sim: Sim, action: PlanAction): boolean {
  if (sim.phase !== 'DAY_PHASE') return false;
  switch (action.type) {
    case 'card': sim.selectCard(action.uid); return true;
    case 'tile': {
      const { x, y } = action.pos;
      return Number.isInteger(x) && Number.isInteger(y) && isInBounds(x, y) && sim.handleTileLeftClick({ x, y });
    }
    case 'skip': return sim.skipActiveCard();
    default: return false;
  }
}

export function leaveDawn(sim: Sim, reward: null): boolean {
  // Older saves could name a reward. Those no longer replay.
  if (reward !== null || sim.phase !== 'DAWN_PHASE') return false;
  return sim.continueFromDawn();
}

// The bell commits a day. While a wave is in flight the saved game stays at
// the pre-bell position. Commit the night when the simulator reaches dawn.
export function replayCheckpoint(
  sim: Sim,
  checkpoint: Checkpoint,
  observe?: (entry: JournalEntry, stage: 'before' | 'after') => void,
): boolean {
  if (!isCheckpoint(checkpoint) || checkpoint.version !== CHECKPOINT_VERSION) return false;
  sim.forceModifier = 'modifier' in checkpoint ? (checkpoint.modifier ?? 'none') : null;
  sim.startGame(checkpoint.seed);
  for (const [index, entry] of checkpoint.entries.entries()) {
    observe?.(entry, 'before');
    if (entry.type === 'night') {
      if (!sim.ringBell()) return false;
      while (sim.phase === 'NIGHT_PHASE') sim.step(COMBAT_STEP_SECONDS);
      // A lost run ends on its last night.
      const lost = sim.phase === 'GAME_OVER' && index === checkpoint.entries.length - 1;
      if (sim.phase !== 'DAWN_PHASE' && sim.phase !== 'VICTORY' && !lost) return false;
    } else if (entry.type === 'dawn') {
      if (!leaveDawn(sim, entry.reward)) return false;
    } else if (!playAction(sim, entry)) return false;
    observe?.(entry, 'after');
    sim.drainEvents();
  }
  // Restored pieces have already settled. Do not replay a whole day's bursts.
  for (const row of sim.grid) for (const tile of row) {
    tile.currentLightRadius = tile.isConnectedToFire ? tile.baseLightRadius : 0;
    tile.placedAtTime = Math.min(tile.placedAtTime, sim.simTime - 1);
  }
  sim.nightFactor = 0;
  sim.setHoveredTile(null);
  return sim.day === checkpoint.day;
}

export function undoIndex(entries: JournalEntry[]): number {
  for (let i = entries.length - 1; i >= 0; i--) {
    const entry = entries[i];
    if (entry.type === 'night' || entry.type === 'dawn') break;
    if (entry.type !== 'card') return i;
  }
  return -1;
}
