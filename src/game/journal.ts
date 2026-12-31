import * as constants from './constants';
import { COMBAT_STEP_SECONDS, isInBounds } from './constants';
import * as rules from './rules';
import * as weave from './weave';
import { RUN_RULE_IDS } from './rules';
import type { Sim } from './sim';
import type { RunRuleId } from './runTypes';
import type { GridPos } from './types';

// Only player decisions are saved. Replaying them uses the same shuffle, combat,
// and draft rules as a live run. Never persist the renderer or transient inputs.
export type PlanAction =
  | { type: 'rule'; ruleId: RunRuleId }
  | { type: 'card'; uid: string }
  | { type: 'tile'; pos: GridPos }
  | { type: 'path' | 'trail'; index: number | null; redraw: boolean }
  | { type: 'arm_lantern'; active: boolean }
  | { type: 'cancel' | 'pocket' | 'skip' | 'extra_play' };

export type JournalEntry =
  | PlanAction
  // fireHp and berries after the night let a replay prove it still matches.
  | { type: 'night'; fireHp?: number; berries?: number }
  | { type: 'dawn'; reward: number | 'skip' | null; endless?: boolean };

/** Wall-clock milliseconds spent on one day, by screen. */
export interface DayTime { plan: number; night: number; dawn: number }
/** Bumped when old saves can no longer replay. Older ones still load as records. */
export const CHECKPOINT_VERSION = 3;
export interface Checkpoint {
  version: 1 | 2 | 3;
  seed: number;
  day: number;
  endless?: boolean;
  entries: JournalEntry[];
  /** Index 0 is Day 1. Ignored by replay. */
  times?: (DayTime | null)[];
}

export interface RunRecord {
  rules: string;
  checkpoint: Checkpoint;
  /** null while the run is still in progress. */
  result: { won: boolean; day: number; fireHp: number } | null;
  seed: number;
  rule: RunRuleId | null;
  finishedAt: string | null;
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
export const RULES_VERSION = fingerprint(rules, constants, weave);

export function nightEntry(sim: Sim): JournalEntry {
  return { type: 'night', fireHp: sim.fireHp, berries: sim.berries };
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
  sim: Sim,
  result: RunRecord['result'],
  finishedAt: string | null = result ? new Date().toISOString() : null,
): RunRecord {
  return {
    rules: RULES_VERSION,
    checkpoint,
    result,
    seed: checkpoint.seed,
    rule: sim.runRule,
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
    (v.rule === null || RUN_RULE_IDS.includes(v.rule!)) &&
    (v.finishedAt === null || typeof v.finishedAt === 'string');
}

export function newCheckpoint(sim: Sim): Checkpoint {
  return { version: CHECKPOINT_VERSION, seed: sim.seed, day: sim.day, entries: [] };
}

export function isCheckpoint(value: unknown): value is Checkpoint {
  const v = value as Partial<Checkpoint> | null;
  return (v?.version === 1 || v?.version === 2 || v?.version === CHECKPOINT_VERSION) && typeof v.seed === 'number' && v.seed === (v.seed >>> 0) &&
    typeof v.day === 'number' && Number.isInteger(v.day) && v.day >= 1 && (v.endless === true || v.day <= 99) &&
    Array.isArray(v.entries);
}

export function playAction(sim: Sim, action: PlanAction): boolean {
  if (sim.phase !== 'DAY_PHASE') return false;
  switch (action.type) {
    case 'rule': return RUN_RULE_IDS.includes(action.ruleId) && sim.pickRunRule(action.ruleId);
    case 'card': sim.selectCard(action.uid); return true;
    case 'tile': {
      const { x, y } = action.pos;
      return Number.isInteger(x) && Number.isInteger(y) && isInBounds(x, y) && sim.handleTileLeftClick({ x, y });
    }
    case 'path':
    case 'trail': return sim.selectPath(action.index, action.redraw);
    case 'arm_lantern': return sim.setArmLanternMode(action.active);
    case 'pocket': return sim.pocketOrSwapActiveCard();
    case 'extra_play': return sim.buyExtraPlay();
    case 'skip': return sim.isActiveCardUnplaceable() && sim.skipActiveCard();
    case 'cancel': sim.handleEscape(); return true;
    default: return false;
  }
}

export function leaveDawn(sim: Sim, reward: number | 'skip' | null, endless = false): boolean {
  if (endless && sim.phase === 'VICTORY') return sim.startEndless();
  if (sim.phase !== 'DAWN_PHASE') return false;
  if (reward === 'skip' && !sim.skipDraft()) return false;
  if (typeof reward === 'number' && !sim.pickDraft(reward)) return false;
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
      if (entry.endless && sim.phase === 'VICTORY') {
        if (!sim.startEndless()) return false;
      } else if (!leaveDawn(sim, entry.reward, !!entry.endless)) return false;
    } else if (!playAction(sim, entry)) return false;
    observe?.(entry, 'after');
    sim.drainEvents();
  }
  // Restored pieces have already settled. Do not replay a whole day's bursts.
  for (const row of sim.grid) for (const tile of row) {
    tile.currentLightRadius = tile.isConnectedToFire && !tile.isPutOut ? tile.baseLightRadius : 0;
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
    if (
      entry.type !== 'cancel' &&
      entry.type !== 'path' &&
      entry.type !== 'card' &&
      entry.type !== 'arm_lantern' &&
      entry.type !== 'rule'
    ) return i;
  }
  return -1;
}
