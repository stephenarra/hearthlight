import { COMBAT_STEP_SECONDS, isInBounds } from './constants';
import { RUN_KEEPER_IDS, RUN_RULE_IDS } from './rules';
import type { Sim } from './sim';
import type { CardPlayMode, KeeperId, RunRuleId } from './runTypes';
import type { GridPos } from './types';

// Only player decisions are saved. Replaying them uses the same shuffle, combat,
// and draft rules as a live run. Never persist the renderer or transient inputs.
export type PlanAction =
  | { type: 'rule'; ruleId: RunRuleId }
  | { type: 'card'; uid: string }
  | { type: 'mode'; mode: CardPlayMode }
  | { type: 'tile'; pos: GridPos }
  | { type: 'path' | 'trail'; index: number | null; redraw: boolean }
  | { type: 'tower'; mode: 'move' | 'priority' | null }
  | { type: 'arm_lantern'; active: boolean }
  | { type: 'cancel' | 'pocket' | 'skip' | 'trade' | 'draw' | 'extra_play' };

type JournalEntry =
  | PlanAction
  | { type: 'night' }
  | { type: 'dawn'; reward: number | 'skip' | null; endless?: boolean };
export interface Checkpoint {
  version: 1;
  keeper: KeeperId;
  seed: number;
  day: number;
  endless?: boolean;
  entries: JournalEntry[];
}

export function newCheckpoint(sim: Sim): Checkpoint {
  return { version: 1, keeper: sim.keeperId, seed: sim.seed, day: sim.day, entries: [] };
}

export function isCheckpoint(value: unknown): value is Checkpoint {
  const v = value as Partial<Checkpoint> | null;
  return v?.version === 1 && typeof v.seed === 'number' && v.seed === (v.seed >>> 0) &&
    typeof v.day === 'number' && Number.isInteger(v.day) && v.day >= 1 && (v.endless === true || v.day <= 99) &&
    !!v.keeper && RUN_KEEPER_IDS.includes(v.keeper) && Array.isArray(v.entries);
}

export function playAction(sim: Sim, action: PlanAction): boolean {
  if (sim.phase !== 'DAY_PHASE') return false;
  switch (action.type) {
    case 'rule': return RUN_RULE_IDS.includes(action.ruleId) && sim.pickRunRule(action.ruleId);
    case 'card': sim.selectCard(action.uid); return true;
    case 'mode': return sim.setPlayMode(action.mode);
    case 'tile': {
      const { x, y } = action.pos;
      return Number.isInteger(x) && Number.isInteger(y) && isInBounds(x, y) && sim.handleTileLeftClick({ x, y });
    }
    case 'path':
    case 'trail': return sim.selectPath(action.index, action.redraw);
    case 'tower': return sim.setTowerMode(action.mode);
    case 'arm_lantern': return sim.setArmLanternMode(action.active);
    case 'pocket': return sim.pocketOrSwapActiveCard();
    case 'draw': return sim.buyExtraCard();
    case 'extra_play': return sim.buyExtraPlay();
    case 'trade': return sim.tradeActiveCard();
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
export function replayCheckpoint(sim: Sim, checkpoint: Checkpoint): boolean {
  if (!isCheckpoint(checkpoint)) return false;
  sim.startGame(checkpoint.seed, checkpoint.keeper);
  for (const entry of checkpoint.entries) {
    if (entry.type === 'night') {
      if (!sim.ringBell()) return false;
      while (sim.phase === 'NIGHT_PHASE') sim.step(COMBAT_STEP_SECONDS);
      if (sim.phase !== 'DAWN_PHASE' && !(entry.type === 'night' && sim.phase === 'VICTORY')) return false;
    } else if (entry.type === 'dawn') {
      if (entry.endless && sim.phase === 'VICTORY') {
        if (!sim.startEndless()) return false;
      } else if (!leaveDawn(sim, entry.reward, !!entry.endless)) return false;
    } else if (!playAction(sim, entry)) return false;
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
      entry.type !== 'tower' &&
      entry.type !== 'card' &&
      entry.type !== 'mode' &&
      entry.type !== 'arm_lantern' &&
      entry.type !== 'rule'
    ) return i;
  }
  return -1;
}
