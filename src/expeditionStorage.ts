import type { ExpeditionJobId, ExpeditionState } from './game/expedition';
import { EXPEDITION_JOBS } from './game/expeditionRules';
import type { GridPos } from './game/types';

const STORAGE_KEY = 'hearthlight_expedition_v1';
const JOB_IDS = EXPEDITION_JOBS.map(({ id }) => id);

export interface ExpeditionProgress {
  version: 1;
  state: ExpeditionState | null;
  discoveries: ExpeditionJobId[];
}

function isCheckpoint(state: Partial<ExpeditionState>): state is ExpeditionState {
  const { board, crew, hearth } = state;
  if (!board?.length || !Array.isArray(board[0]) || !board[0].length || !board.every(row =>
    Array.isArray(row) && row.length === board[0].length && row.every(tile =>
      ['woods', 'creek', 'bridge', 'trail'].includes(tile?.terrain),
    ),
  )) return false;

  const onBoard = (pos?: GridPos) => Boolean(pos && Number.isInteger(pos.x) &&
    Number.isInteger(pos.y) && board[pos.y]?.[pos.x]);

  return state.practice === false && ['planning', 'won', 'lost'].includes(state.phase ?? '') &&
    typeof state.seed === 'number' && Number.isInteger(state.seed) &&
    onBoard(crew) && onBoard(hearth) && crew?.x === hearth?.x && crew?.y === hearth?.y && onBoard(state.patrol) &&
    Array.isArray(state.posts) && state.posts.every(onBoard) && state.cargo === null &&
    [state.berries, state.stepsRemaining, state.outingsRemaining, state.otterFerriesRemaining, state.patrolWaypoint]
      .every(value => typeof value === 'number' && Number.isInteger(value) && value >= 0) &&
    Array.isArray(state.jobs) && state.jobs.length === JOB_IDS.length &&
    JOB_IDS.every(id => state.jobs?.some(job => job?.id === id && onBoard(job.pos) && typeof job.name === 'string' &&
      ['available', 'locked', 'delivered'].includes(job.status) && Number.isInteger(job.berries) && job.berries >= 0)) &&
    Array.isArray(state.discoveredTiles) && state.discoveredTiles.every(key => typeof key === 'string') &&
    (state.tool === 'lantern' || state.tool === 'otter') && typeof state.notice === 'string';
}

export function readExpeditionProgress(): ExpeditionProgress {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null') as Partial<ExpeditionProgress> | null;
    if (saved?.version === 1) {
      return {
        version: 1,
        state: saved.state && isCheckpoint(saved.state) ? saved.state : null,
        discoveries: JOB_IDS.filter(id => Array.isArray(saved.discoveries) && saved.discoveries.includes(id)),
      };
    }
  } catch { /* A fresh expedition is still available. */ }
  return { version: 1, state: null, discoveries: [] };
}

export function checkpointExpedition(progress: ExpeditionProgress, state: ExpeditionState): ExpeditionProgress {
  if (state.practice || state.phase === 'outing') return progress;
  const previous = readExpeditionProgress();
  return {
    version: 1,
    state,
    discoveries: JOB_IDS.filter(id => progress.discoveries.includes(id) || previous.discoveries.includes(id) ||
      state.jobs.some(job => job.id === id && job.status === 'delivered')),
  };
}

export function writeExpeditionProgress(progress: ExpeditionProgress): boolean {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(progress));
    return true;
  } catch { return false; }
}
