import { COMBAT_STEP_SECONDS, isInBounds } from './constants';
import { TRAIL_KEEPER_IDS, TRAIL_MAX_DAYS } from './trailRules';
import type { TrailSim } from './trailSim';
import type { TrailKeeperId } from './trailTypes';
import type { GridPos } from './types';

// Only player decisions are saved. Replaying them uses the same shuffle, combat,
// and draft rules as a live run. Never persist the renderer or transient inputs.
export type PlanAction =
  | { type: 'tile'; pos: GridPos }
  | { type: 'trail'; index: number | null; redraw: boolean }
  | { type: 'tower'; mode: 'move' | 'priority' | null }
  | { type: 'cancel' | 'pocket' | 'skip' | 'trade' | 'draw' };

type JournalEntry = PlanAction | { type: 'night' } | { type: 'dawn'; reward: number | 'skip' | null };
export interface Checkpoint {
  version: 1;
  keeper: TrailKeeperId;
  seed: number;
  day: number;
  entries: JournalEntry[];
}

export function newCheckpoint(sim: TrailSim): Checkpoint {
  return { version: 1, keeper: sim.keeperId, seed: sim.seed, day: sim.day, entries: [] };
}

export function isCheckpoint(value: unknown): value is Checkpoint {
  const v = value as Partial<Checkpoint> | null;
  return v?.version === 1 && typeof v.seed === 'number' && v.seed === (v.seed >>> 0) &&
    typeof v.day === 'number' && Number.isInteger(v.day) && v.day >= 1 && v.day <= TRAIL_MAX_DAYS &&
    !!v.keeper && TRAIL_KEEPER_IDS.includes(v.keeper) && Array.isArray(v.entries);
}

export function playAction(sim: TrailSim, action: PlanAction): boolean {
  if (sim.phase !== 'DAY_PHASE') return false;
  switch (action.type) {
    case 'tile': {
      const { x, y } = action.pos;
      return Number.isInteger(x) && Number.isInteger(y) && isInBounds(x, y) && sim.handleTileLeftClick({ x, y });
    }
    case 'trail': return sim.selectTrail(action.index, action.redraw);
    case 'tower': return sim.setTowerMode(action.mode);
    case 'pocket': return sim.pocketOrSwapActiveCard();
    case 'draw': return sim.buyExtraCard();
    case 'trade': return sim.tradeActiveCard();
    case 'skip': return sim.isActiveCardUnplaceable() && sim.skipActiveCard();
    case 'cancel': sim.handleEscape(); return true;
    default: return false;
  }
}

export function leaveDawn(sim: TrailSim, reward: number | 'skip' | null): boolean {
  if (sim.phase !== 'DAWN_PHASE') return false;
  if (reward === 'skip' && !sim.skipDraft()) return false;
  if (typeof reward === 'number' && !sim.pickDraft(reward)) return false;
  return sim.continueFromDawn();
}

// The bell commits a day. While a wave is in flight the saved game stays at
// the pre-bell position. Commit the night when the simulator reaches dawn.
export function replayCheckpoint(sim: TrailSim, checkpoint: Checkpoint): boolean {
  if (!isCheckpoint(checkpoint)) return false;
  sim.startGame(checkpoint.seed, checkpoint.keeper);
  for (const entry of checkpoint.entries) {
    if (entry.type === 'night') {
      if (!sim.ringBell()) return false;
      while (sim.phase === 'NIGHT_PHASE') sim.step(COMBAT_STEP_SECONDS);
      if (sim.phase !== 'DAWN_PHASE') return false;
    } else if (entry.type === 'dawn') {
      if (!leaveDawn(sim, entry.reward)) return false;
    } else if (!playAction(sim, entry)) return false;
    sim.drainEvents();
  }
  // Restored pieces have already settled. Do not replay a whole day's bursts.
  for (const row of sim.grid) for (const tile of row) {
    tile.currentLightRadius = tile.isConnectedToHearth && !tile.isSnuffed ? tile.baseLightRadius : 0;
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
    if (entry.type !== 'cancel' && entry.type !== 'trail' && entry.type !== 'tower') return i;
  }
  return -1;
}
