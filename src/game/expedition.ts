import { CARDINAL_DIRS, manhattan, sameTile, tileKey } from './constants';
import {
  EXPEDITION_FIXED_LIGHT_RADIUS,
  EXPEDITION_HEARTH,
  EXPEDITION_JOBS,
  EXPEDITION_MAP,
  EXPEDITION_MAP_TEMPLATES,
  EXPEDITION_MOVE_POST_COST,
  EXPEDITION_OUTINGS,
  EXPEDITION_PATROL,
  EXPEDITION_PATROL_CARGO_PURSUIT_RANGE,
  EXPEDITION_PATROL_PURSUIT_RANGE,
  EXPEDITION_POST_COST,
  EXPEDITION_POST_LINK_RANGE,
  EXPEDITION_SAFE_RADIUS,
  EXPEDITION_SHINE_COST,
  EXPEDITION_STARTING_BERRIES,
  EXPEDITION_STEPS_PER_OUTING,
  EXPEDITION_TOOLS,
} from './expeditionRules';
import { createRng } from './mapGen';
import type { GridPos } from './types';

export type ExpeditionJobId = (typeof EXPEDITION_JOBS)[number]['id'];
export type ExpeditionTool = keyof typeof EXPEDITION_TOOLS;

export interface ExpeditionTile {
  terrain: 'woods' | 'creek' | 'bridge' | 'trail';
  hearth?: true;
}

export interface ExpeditionJob {
  id: ExpeditionJobId;
  name: string;
  pos: GridPos;
  status: 'available' | 'locked' | 'delivered';
  berries: number;
}

export interface ExpeditionState {
  seed: number;
  phase: 'planning' | 'outing' | 'won' | 'lost';
  practice: boolean;
  board: ExpeditionTile[][];
  hearth: GridPos;
  crew: GridPos;
  patrol: GridPos;
  patrolWaypoint: number;
  posts: GridPos[];
  cargo: ExpeditionJobId | null;
  berries: number;
  stepsRemaining: number;
  outingsRemaining: number;
  jobs: ExpeditionJob[];
  tool: ExpeditionTool;
  otterFerriesRemaining: number;
  discoveredTiles: string[];
  notice: string;
}

const MAP_TERRAIN: Record<string, ExpeditionTile['terrain']> = {
  '.': 'woods',
  '~': 'creek',
  t: 'trail',
};

function getLayout(seed: number) {
  const next = createRng(seed);
  return {
    template: EXPEDITION_MAP_TEMPLATES[next() < 0.5 ? 1 : 0],
    reflected: next() >= 0.5,
  };
}

function mapPosition(reflected: boolean, pos: GridPos): GridPos {
  return { x: pos.x, y: reflected ? EXPEDITION_MAP.length - 1 - pos.y : pos.y };
}

function startingPatrol(seed: number): Pick<ExpeditionState, 'patrol' | 'patrolWaypoint'> {
  const { template, reflected } = getLayout(seed);
  return {
    patrol: mapPosition(reflected, EXPEDITION_PATROL[template.patrolStart]),
    patrolWaypoint: (template.patrolStart + 1) % EXPEDITION_PATROL.length,
  };
}

export function createExpedition(
  seed: number,
  options: { practice?: boolean; tool?: ExpeditionTool } = {},
): ExpeditionState {
  const resolvedSeed = seed >>> 0;
  const { template, reflected } = getLayout(resolvedSeed);
  const hearth = mapPosition(reflected, EXPEDITION_HEARTH);
  const rows = reflected ? [...EXPEDITION_MAP].reverse() : EXPEDITION_MAP;
  const mainBridge = mapPosition(reflected, template.mainBridge);
  const board = rows.map((row, y) =>
    Array.from(row, (symbol, x): ExpeditionTile => {
      const pos = { x, y };
      const terrain = sameTile(pos, mainBridge) ? 'bridge' : MAP_TERRAIN[symbol];
      return sameTile(pos, hearth) ? { terrain, hearth: true } : { terrain };
    }),
  );
  const practice = options.practice ?? false;

  return revealExpedition({
    seed: resolvedSeed,
    phase: 'planning',
    practice,
    board,
    hearth,
    crew: hearth,
    ...startingPatrol(resolvedSeed),
    posts: [],
    cargo: null,
    berries: practice ? 0 : EXPEDITION_STARTING_BERRIES,
    stepsRemaining: 0,
    outingsRemaining: practice ? 0 : EXPEDITION_OUTINGS,
    jobs: EXPEDITION_JOBS.map(({ id, name, pos, berries }) => ({
      id,
      name,
      pos: mapPosition(reflected, pos),
      status: id === 'final' ? 'locked' : 'available',
      berries: practice ? 0 : berries,
    })),
    tool: options.tool ?? 'lantern',
    otterFerriesRemaining: 0,
    discoveredTiles: [],
    notice: practice ? 'Depart and see what happens when your lantern meets the patrol.' : 'Choose the Watermill or Hollow Oak for your first outing.',
  });
}

function tileAt(state: ExpeditionState, pos: GridPos): ExpeditionTile | undefined {
  return state.board[pos.y]?.[pos.x];
}

function neighbors(pos: GridPos): GridPos[] {
  return CARDINAL_DIRS.map(({ x, y }) => ({ x: pos.x + x, y: pos.y + y }));
}

function isGround(state: ExpeditionState, pos: GridPos): boolean {
  const tile = tileAt(state, pos);
  return !!tile && tile.terrain !== 'creek';
}

function isNearFixedLight(state: ExpeditionState, pos: GridPos, radius: number): boolean {
  return manhattan(state.hearth, pos) <= radius || state.posts.some((post) => manhattan(post, pos) <= radius);
}

export function isExpeditionLit(state: ExpeditionState, pos: GridPos): boolean {
  return !!tileAt(state, pos) && (
    isNearFixedLight(state, pos, EXPEDITION_FIXED_LIGHT_RADIUS) ||
    manhattan(state.crew, pos) <= EXPEDITION_TOOLS[state.tool].lightRadius
  );
}

export function isExpeditionSafe(state: ExpeditionState, pos: GridPos): boolean {
  return !!tileAt(state, pos) && isNearFixedLight(state, pos, EXPEDITION_SAFE_RADIUS);
}

function revealExpedition(state: ExpeditionState): ExpeditionState {
  const discovered = new Set(state.discoveredTiles);
  state.board.forEach((row, y) => row.forEach((_, x) => {
    if (isExpeditionLit(state, { x, y })) discovered.add(tileKey(x, y));
  }));
  return discovered.size === state.discoveredTiles.length
    ? state
    : { ...state, discoveredTiles: [...discovered] };
}

// Returns null for an inaccessible target. Paths contain each step after the start.
// A ferry is one creek tile entry. Its next move must be back onto dry ground.
function findRoute(
  state: ExpeditionState,
  start: GridPos,
  goal: GridPos,
  canEnterGround: (pos: GridPos) => boolean,
  ferries = 0,
  maxSteps = Infinity,
): GridPos[] | null {
  const queue = [{ pos: start, route: [] as GridPos[], ferries }];
  const visited = new Set([tileKey(start.x, start.y) + ',' + ferries]);
  for (let index = 0; index < queue.length; index++) {
    const current = queue[index];
    if (sameTile(current.pos, goal)) return current.route;
    if (current.route.length >= maxSteps) continue;
    for (const pos of neighbors(current.pos)) {
      const creek = tileAt(state, pos)?.terrain === 'creek';
      if (creek) {
        if (current.ferries === 0 || !isGround(state, current.pos)) continue;
      } else if (!canEnterGround(pos)) continue;

      const remaining = current.ferries - Number(creek);
      const key = tileKey(pos.x, pos.y) + ',' + remaining;
      if (visited.has(key)) continue;
      visited.add(key);
      queue.push({ pos, route: [...current.route, pos], ferries: remaining });
    }
  }
  return null;
}

export function getExpeditionRoute(state: ExpeditionState, to: GridPos): GridPos[] {
  if (!tileAt(state, to) || (state.phase !== 'planning' && state.phase !== 'outing')) return [];
  const ferries = state.phase === 'planning'
    ? EXPEDITION_TOOLS[state.tool].ferriesPerOuting
    : state.otterFerriesRemaining;
  return findRoute(state, state.crew, to, (pos) => isGround(state, pos), ferries) ?? [];
}

function planPatrolStep(state: ExpeditionState): { pos: GridPos; waypoint: number } {
  const canEnter = (pos: GridPos) => isGround(state, pos) && !isExpeditionSafe(state, pos);
  const { template, reflected } = getLayout(state.seed);
  const mainBridge = mapPosition(reflected, template.mainBridge);
  const carryingLookoutCargo = state.cargo === 'final';
  const crewDistance = manhattan(state.patrol, state.crew);
  // The patrol cuts off the main bridge after the pickup, unless the crew
  // comes within striking distance. Posts can make the approach unreachable.
  if (carryingLookoutCargo && state.crew.x > mainBridge.x && crewDistance > 1) {
    const bridgeApproach = { x: mainBridge.x + 1, y: mainBridge.y };
    const intercept = findRoute(state, state.patrol, bridgeApproach, canEnter);
    if (intercept) return { pos: intercept[0] ?? state.patrol, waypoint: state.patrolWaypoint };
  }

  const range = carryingLookoutCargo ? EXPEDITION_PATROL_CARGO_PURSUIT_RANGE : EXPEDITION_PATROL_PURSUIT_RANGE;
  if (crewDistance <= range && canEnter(state.crew)) {
    const pursuit = findRoute(state, state.patrol, state.crew, canEnter, 0, range);
    if (pursuit?.length) return { pos: pursuit[0], waypoint: state.patrolWaypoint };
  }

  for (let offset = 0; offset < EXPEDITION_PATROL.length; offset++) {
    const waypoint = (state.patrolWaypoint + offset) % EXPEDITION_PATROL.length;
    const target = mapPosition(reflected, EXPEDITION_PATROL[waypoint]);
    const route = findRoute(state, state.patrol, target, canEnter);
    if (!route?.length) continue;
    return { pos: route[0], waypoint: route.length === 1 ? (waypoint + 1) % EXPEDITION_PATROL.length : waypoint };
  }
  return { pos: state.patrol, waypoint: state.patrolWaypoint };
}

export function getPatrolIntent(state: ExpeditionState): GridPos | null {
  return state.phase === 'outing' ? planPatrolStep(state).pos : null;
}

export function departExpedition(state: ExpeditionState): ExpeditionState {
  if (state.phase !== 'planning' || (!state.practice && state.outingsRemaining === 0)) return state;
  return {
    ...state,
    phase: 'outing',
    stepsRemaining: state.practice ? 0 : EXPEDITION_STEPS_PER_OUTING,
    otterFerriesRemaining: EXPEDITION_TOOLS[state.tool].ferriesPerOuting,
    notice: state.practice ? 'Choose a destination. Try shining past the patrol when it blocks the way.' : 'Bring your cargo back to the Hearth.',
  };
}

function resetToHearth(state: ExpeditionState): ExpeditionState {
  return {
    ...state,
    crew: state.hearth,
    ...startingPatrol(state.seed),
    cargo: null,
    stepsRemaining: 0,
    otterFerriesRemaining: 0,
  };
}

function finishOuting(state: ExpeditionState, failure?: string): ExpeditionState {
  const delivery = failure ? undefined : state.jobs.find(({ id }) => id === state.cargo);
  const outingsRemaining = state.outingsRemaining - 1;
  const reset = resetToHearth(state);
  if (delivery?.id === 'final') {
    return { ...reset, phase: 'won', outingsRemaining, jobs: markDelivered(state.jobs, delivery.id),
      berries: state.berries + delivery.berries, notice: 'The Lookout supplies made it home.' };
  }

  let board = state.board;
  let jobs = state.jobs;
  let berries = state.berries;
  let notice = failure ?? 'The crew returned to the Hearth.';
  if (delivery) {
    jobs = markDelivered(jobs, delivery.id);
    berries += delivery.berries;
    const job = EXPEDITION_JOBS.find(({ id }) => id === delivery.id);
    if (job?.crossing) {
      const crossing = mapPosition(getLayout(state.seed).reflected, job.crossing);
      board = board.map((row, y) => y === crossing.y
        ? row.map((tile, x) => x === crossing.x ? { ...tile, terrain: 'bridge' } : tile)
        : row);
    }
    notice = `${delivery.name} cargo delivered. A new crossing is open.`;
  }

  return revealExpedition({
    ...reset,
    board,
    jobs,
    berries,
    outingsRemaining,
    phase: outingsRemaining === 0 ? 'lost' : 'planning',
    notice: outingsRemaining === 0 ? `${notice} No outings remain.` : notice,
  });
}

function markDelivered(jobs: ExpeditionJob[], delivered: ExpeditionJobId): ExpeditionJob[] {
  return jobs.map((job) => {
    if (job.id === delivered) return { ...job, status: 'delivered' };
    if (job.id === 'final' && job.status === 'locked') return { ...job, status: 'available' };
    return job;
  });
}

export function returnFromExpedition(state: ExpeditionState): ExpeditionState {
  if (state.phase !== 'outing') return state;
  if (state.practice) {
    return { ...resetToHearth(state), phase: 'planning', notice: 'Practice reset. Depart to try again.' };
  }
  if (!sameTile(state.crew, state.hearth)) return state;
  return finishOuting(state);
}

function canStep(state: ExpeditionState, to: GridPos): boolean {
  return state.phase === 'outing' && !!tileAt(state, to) && manhattan(state.crew, to) <= 1 &&
    (sameTile(state.crew, to) || isGround(state, to) ||
      (state.otterFerriesRemaining > 0 && isGround(state, state.crew)));
}

function patrolThreatens(state: ExpeditionState, to: GridPos, intent: GridPos): boolean {
  return !isExpeditionSafe(state, to) && (sameTile(to, state.patrol) || sameTile(to, intent));
}

function advanceStep(
  state: ExpeditionState,
  to: GridPos,
  patrol: ReturnType<typeof planPatrolStep>,
  pushingPast = false,
): ExpeditionState {
  const ferry = !sameTile(state.crew, to) && !isGround(state, to);
  const stepCost = pushingPast ? EXPEDITION_SHINE_COST : 1;
  const stepsRemaining = state.practice ? state.stepsRemaining : state.stepsRemaining - stepCost;
  const moved = revealExpedition({
    ...state,
    crew: { ...to },
    patrol: patrol.pos,
    patrolWaypoint: patrol.waypoint,
    stepsRemaining,
    otterFerriesRemaining: state.otterFerriesRemaining - Number(ferry),
    notice: pushingPast ? 'The patrol shied from the light. The crew slipped past.' :
      ferry ? 'The Otter ferried the crew. Step onto the bank to continue.' : '',
  });

  if (!pushingPast && patrolThreatens(state, to, patrol.pos)) {
    if (state.practice) {
      return { ...resetToHearth(moved), otterFerriesRemaining: EXPEDITION_TOOLS[state.tool].ferriesPerOuting,
        notice: 'The patrol caught the crew. Try again from the Hearth.' };
    }
    return finishOuting(moved, 'The patrol caught the crew. Any cargo was lost.');
  }
  if (state.practice) return moved;

  const job = moved.cargo === null
    ? moved.jobs.find(({ pos, status }) => status === 'available' && sameTile(pos, to))
    : undefined;
  const carrying = job ? {
    ...moved,
    cargo: job.id,
    notice: job.id === 'final'
      ? 'Lookout cargo picked up. The patrol will watch the main bridge.'
      : `Picked up ${job.name} cargo. Bring it to the Hearth.`,
  } : moved;

  if (stepsRemaining === 0) {
    return sameTile(to, state.hearth)
      ? finishOuting(carrying)
      : finishOuting(carrying, 'The crew ran out of steps away from the Hearth. Any cargo was lost.');
  }
  if (carrying.cargo !== null && sameTile(to, state.hearth)) {
    return { ...carrying, notice: 'Return to bank your cargo.' };
  }
  return carrying;
}

export function applyExpeditionStep(state: ExpeditionState, to: GridPos): ExpeditionState {
  return canStep(state, to) ? advanceStep(state, to, planPatrolStep(state)) : state;
}

export function getLanternRetreat(state: ExpeditionState, to: GridPos): GridPos | null {
  if (!canStep(state, to) || !isGround(state, to) || sameTile(state.crew, to) ||
      (!state.practice && state.stepsRemaining <= EXPEDITION_SHINE_COST) ||
      !patrolThreatens(state, to, planPatrolStep(state).pos)) return null;

  const distance = manhattan(state.patrol, to);
  return neighbors(state.patrol).find(pos => isGround(state, pos) && !isExpeditionSafe(state, pos) &&
    !sameTile(state.crew, pos) && manhattan(pos, to) > distance) ??
    (distance > 0 ? state.patrol : null);
}

export function shinePastPatrol(state: ExpeditionState, to: GridPos): ExpeditionState {
  const retreat = getLanternRetreat(state, to);
  return retreat ? advanceStep(state, to, { pos: retreat, waypoint: state.patrolWaypoint }, true) : state;
}

export function previewExpeditionWalk(state: ExpeditionState, destination: GridPos) {
  const route = getExpeditionRoute(state, destination);
  let arrival = state;
  const steps: GridPos[] = [];
  for (const step of route) {
    if (arrival.phase !== 'outing') break;
    const patrol = planPatrolStep(arrival);
    if (patrolThreatens(arrival, step, patrol.pos)) {
      return { route, arrival, steps, blockedByPatrol: step, outOfSteps: false };
    }
    if (!state.practice && arrival.stepsRemaining === 1 && !sameTile(step, state.hearth)) {
      return { route, arrival, steps, blockedByPatrol: null, outOfSteps: true };
    }
    arrival = advanceStep(arrival, step, patrol);
    steps.push(step);
    if (arrival.cargo !== state.cargo || sameTile(step, state.hearth)) break;
  }
  return { route, arrival, steps, blockedByPatrol: null, outOfSteps: false };
}

function canUsePostSite(state: ExpeditionState, to: GridPos): boolean {
  return state.phase === 'planning' && !state.practice && isGround(state, to)
    && !sameTile(state.hearth, to)
    && !state.jobs.some(({ pos }) => sameTile(pos, to))
    && !state.posts.some((post) => sameTile(post, to));
}

function postsReachHearth(state: ExpeditionState, posts: GridPos[]): boolean {
  const connected = [state.hearth];
  const unconnected = new Set(posts);
  const canEnter = (pos: GridPos) => isGround(state, pos);
  for (let index = 0; index < connected.length; index++) {
    for (const post of unconnected) {
      if (findRoute(state, connected[index], post, canEnter, 0, EXPEDITION_POST_LINK_RANGE)) {
        connected.push(post);
        unconnected.delete(post);
      }
    }
  }
  return unconnected.size === 0;
}

export function placeExpeditionPost(state: ExpeditionState, to: GridPos): ExpeditionState {
  if (state.berries < EXPEDITION_POST_COST || !canUsePostSite(state, to)) return state;
  const posts = [...state.posts, { ...to }];
  if (!postsReachHearth(state, posts)) return state;
  return revealExpedition({ ...state, posts, berries: state.berries - EXPEDITION_POST_COST, notice: 'Lantern post placed.' });
}

export function moveExpeditionPost(state: ExpeditionState, from: GridPos, to: GridPos): ExpeditionState {
  if (state.berries < EXPEDITION_MOVE_POST_COST || !canUsePostSite(state, to)
    || !state.posts.some((post) => sameTile(post, from))) return state;
  const posts = state.posts.map((post) => sameTile(post, from) ? { ...to } : post);
  if (!postsReachHearth(state, posts)) return state;
  return revealExpedition({ ...state, posts, berries: state.berries - EXPEDITION_MOVE_POST_COST, notice: 'Lantern post moved.' });
}
