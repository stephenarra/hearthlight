import { describe, expect, it } from 'vitest';
import {
  applyExpeditionStep,
  createExpedition,
  departExpedition,
  getExpeditionRoute,
  getLanternRetreat,
  getPatrolIntent,
  isExpeditionLit,
  isExpeditionSafe,
  moveExpeditionPost,
  placeExpeditionPost,
  previewExpeditionWalk,
  returnFromExpedition,
  shinePastPatrol,
} from './expedition';
import { EXPEDITION_MOVE_POST_COST, EXPEDITION_POST_COST, EXPEDITION_SHINE_COST } from './expeditionRules';
import type { GridPos } from './types';

type Expedition = ReturnType<typeof createExpedition>;
type JobId = Expedition['jobs'][number]['id'];

function sameTile(a: GridPos | null, b: GridPos): boolean {
  return a?.x === b.x && a.y === b.y;
}

function stepTargets(crew: GridPos): GridPos[] {
  return [
    { x: crew.x + 1, y: crew.y },
    { x: crew.x, y: crew.y + 1 },
    { x: crew.x - 1, y: crew.y },
    { x: crew.x, y: crew.y - 1 },
    crew,
  ];
}

function boardTiles(state: Expedition): GridPos[] {
  return state.board.flatMap((row, y) => row.map((_, x) => ({ x, y })));
}

function job(state: Expedition, id: JobId) {
  const found = state.jobs.find(candidate => candidate.id === id);
  if (!found) throw new Error(`Missing expedition job ${id}`);
  return found;
}

// Search only one outing at a time. The public step action enforces both the
// budget and the patrol rules, so each returned route is immediately replayable.
function findOuting(
  start: Expedition,
  goal: (state: Expedition) => boolean,
  accepts: (state: Expedition) => boolean = () => true,
) {
  const queue = [{ state: start, steps: [] as GridPos[] }];
  const visited = new Set<string>();
  for (const entry of queue) {
    const { state, steps } = entry;
    if (goal(state)) return entry;
    if (state.phase !== 'outing' || state.stepsRemaining === 0) continue;
    const { crew, patrol, patrolWaypoint, stepsRemaining, cargo } = state;
    const key = `${crew.x},${crew.y}:${patrol.x},${patrol.y}:${patrolWaypoint}:${stepsRemaining}:${cargo}`;
    if (visited.has(key)) continue;
    visited.add(key);
    for (const target of stepTargets(state.crew)) {
      const next = applyExpeditionStep(state, target);
      if (next !== state && accepts(next)) queue.push({ state: next, steps: [...steps, target] });
    }
  }
  throw new Error(`No matching outing for seed ${start.seed}`);
}

function collectAndReturn(start: Expedition, id: JobId) {
  return findOuting(
    departExpedition(start),
    state => sameTile(state.crew, state.hearth) && state.cargo === id,
    state => state.cargo === null || state.cargo === id,
  );
}

function stepThrough(state: Expedition, steps: GridPos[]): Expedition {
  return steps.reduce(applyExpeditionStep, state);
}

describe('expedition', () => {
  it('walks a clear route in one command and stops before stepping into the patrol', () => {
    const start = departExpedition(createExpedition(137));
    const outbound = previewExpeditionWalk(start, job(start, 'watermill').pos);
    expect(outbound.steps.length).toBeGreaterThan(1);
    expect(outbound.arrival.cargo).toBe('watermill');
    expect(outbound.arrival).toEqual(stepThrough(start, outbound.steps));
    const returned = previewExpeditionWalk(outbound.arrival, start.hearth);
    const funded = returnFromExpedition(returned.arrival);
    const lookout = departExpedition(funded);
    const towardPatrol = previewExpeditionWalk(lookout, job(lookout, 'final').pos);
    expect(towardPatrol.steps.length).toBeGreaterThan(0);
    expect(towardPatrol.arrival).toEqual(stepThrough(lookout, towardPatrol.steps));
    const blocked = towardPatrol.blockedByPatrol;
    expect(blocked).not.toBeNull();
    expect(applyExpeditionStep(towardPatrol.arrival, blocked!).phase).toBe('planning');
    expect(previewExpeditionWalk(towardPatrol.arrival, blocked!).steps).toEqual([]);
  });

  it('can shine through the blocked crossing at the cost of more steps, including in practice', () => {
    for (const practice of [false, true]) {
      const start = createExpedition(137, { practice });
      const target = job(start, 'final').pos;
      const approach = previewExpeditionWalk(departExpedition(start), target);
      const { arrival, blockedByPatrol } = approach;
      if (!blockedByPatrol) throw new Error('The Lookout route should meet a patrol');
      const retreat = getLanternRetreat(arrival, blockedByPatrol);
      expect(retreat).not.toEqual(arrival.patrol);
      const result = shinePastPatrol(arrival, blockedByPatrol);
      expect(result.phase).toBe('outing');
      expect(result.crew).toEqual(blockedByPatrol);
      expect(result.patrol).toEqual(retreat);
      expect(result.stepsRemaining).toBe(practice ? 0 : arrival.stepsRemaining - EXPEDITION_SHINE_COST);
      expect(result.berries).toBe(arrival.berries);
    }
  });

  it('rejects invalid steps and spends one turn per legal step or wait', () => {
    const start = createExpedition(1);
    expect(applyExpeditionStep(start, start.crew)).toBe(start);
    const outing = departExpedition(start);
    expect(departExpedition(outing)).toBe(outing);
    const { crew } = outing;
    for (const invalid of [
      { x: -1, y: crew.y },
      { x: crew.x + 1, y: crew.y + 1 },
      { x: crew.x + 2, y: crew.y },
    ]) {
      expect(applyExpeditionStep(outing, invalid)).toBe(outing);
    }
    expect(getExpeditionRoute(outing, { x: -1, y: crew.y })).toEqual([]);

    const target = stepTargets(outing.crew).slice(0, -1).find(candidate =>
      getExpeditionRoute(outing, candidate).length === 1 && isExpeditionSafe(outing, candidate),
    );
    if (!target) throw new Error('No safe step adjacent to the Hearth');
    expect(getExpeditionRoute(outing, target)).toEqual([target]);
    const moved = applyExpeditionStep(outing, target);
    expect(moved.crew).toEqual(target);
    expect(moved.stepsRemaining).toBe(outing.stepsRemaining - 1);
    expect(returnFromExpedition(moved)).toBe(moved);
    const waited = applyExpeditionStep(moved, target);
    expect(waited.crew).toEqual(target);
    expect(waited.stepsRemaining).toBe(moved.stepsRemaining - 1);
    expect(outing.crew).toEqual(start.hearth);
  });

  it('blocks a creek step for the lantern but lets the otter ferry once', () => {
    const lantern = departExpedition(createExpedition(1));
    const otter = departExpedition(createExpedition(lantern.seed, { tool: 'otter' }));
    const bank = job(lantern, 'watermill').pos;
    const creek = stepTargets(bank).find(({ x, y }) => lantern.board[y][x].terrain === 'creek');
    if (!creek) throw new Error('No creek beside the Watermill');
    const onBank = stepThrough(lantern, getExpeditionRoute(lantern, bank));
    expect(onBank.crew).toEqual(bank);
    expect(getExpeditionRoute(onBank, creek)).toEqual([]);
    expect(applyExpeditionStep(onBank, creek)).toBe(onBank);

    const otterOnBank = stepThrough(otter, getExpeditionRoute(otter, bank));
    expect(otterOnBank.crew).toEqual(bank);
    expect(getExpeditionRoute(otterOnBank, creek)).toEqual([creek]);
    const afloat = applyExpeditionStep(otterOnBank, creek);
    expect(afloat.crew).toEqual(creek);
    expect(afloat.stepsRemaining).toBe(otterOnBank.stepsRemaining - 1);
    expect(afloat.otterFerriesRemaining).toBe(0);
    const backOnBank = applyExpeditionStep(afloat, bank);
    expect(backOnBank.crew).toEqual(bank);
    expect(applyExpeditionStep(backOnBank, creek)).toBe(backOnBank);
  });

  it.each([
    [137, 'watermill'], [137, 'hollow_oak'], [7, 'watermill'], [8, 'hollow_oak'],
  ] as const)('wins fresh seed %i after delivering %s first', (seed, opening) => {
    const start = createExpedition(seed);
    expect(start.phase).toBe('planning');
    expect(job(start, opening).status).toBe('available');
    expect(job(start, 'final').status).toBe('locked');
    const original = structuredClone(start);

    const first = collectAndReturn(start, opening);
    expect(first.state.berries).toBe(start.berries);
    expect(job(first.state, opening).status).toBe('available');
    const delivered = returnFromExpedition(first.state);
    expect(delivered.phase).toBe('planning');
    expect(delivered.cargo).toBeNull();
    expect(delivered.berries).toBe(start.berries + job(start, opening).berries);
    expect(job(delivered, opening).status).toBe('delivered');
    expect(job(delivered, 'final').status).toBe('available');
    const changed = boardTiles(start).filter(({ x, y }) => start.board[y][x].terrain !== delivered.board[y][x].terrain);
    expect(changed).toHaveLength(1);
    const [crossing] = changed;
    expect(start.board[crossing.y][crossing.x].terrain).toBe('creek');
    expect(delivered.board[crossing.y][crossing.x].terrain).toBe('bridge');
    expect(returnFromExpedition(delivered)).toBe(delivered);

    const last = collectAndReturn(delivered, 'final');
    const won = returnFromExpedition(last.state);
    expect(won.phase).toBe('won');
    expect(job(won, 'final').status).toBe('delivered');
    expect(departExpedition(won)).toBe(won);

    const replay = createExpedition(start.seed);
    expect(replay).toEqual(original);
    const firstReplay = stepThrough(departExpedition(replay), first.steps);
    expect(firstReplay).toEqual(first.state);
    const lastReplay = stepThrough(departExpedition(returnFromExpedition(firstReplay)), last.steps);
    expect(returnFromExpedition(lastReplay)).toEqual(won);
    expect(start).toEqual(original);
  });

  it('does not restock a delivered job on a subsequent outing', () => {
    const start = createExpedition(1);
    const delivered = returnFromExpedition(collectAndReturn(start, 'watermill').state);
    const revisit = findOuting(
      departExpedition(delivered),
      state => sameTile(state.crew, job(state, 'watermill').pos),
      state => state.cargo === null,
    );
    expect(revisit.state.cargo).toBeNull();
    const returned = findOuting(
      revisit.state,
      state => sameTile(state.crew, state.hearth),
      state => state.cargo === null,
    );
    const emptyReturn = returnFromExpedition(returned.state);
    expect(emptyReturn.berries).toBe(delivered.berries);
    expect(job(emptyReturn, 'watermill').status).toBe('delivered');
  });

  it('invests a delivery payout in a lantern post that extends refuge', () => {
    const start = createExpedition(1);
    const funded = returnFromExpedition(collectAndReturn(start, 'watermill').state);
    const tiles = boardTiles(funded);
    expect(tiles.every(tile => placeExpeditionPost(start, tile) === start)).toBe(true);
    const investment = tiles.map(tile => ({ tile, placed: placeExpeditionPost(funded, tile) }))
      .find(({ placed }) => placed !== funded && tiles.some(tile =>
        !isExpeditionLit(funded, tile) && isExpeditionLit(placed, tile) && isExpeditionSafe(placed, tile),
      ));
    if (!investment) throw new Error('Watermill delivery did not fund an extension to Hearth light');
    const { tile, placed } = investment;
    expect(placed.berries).toBe(funded.berries - EXPEDITION_POST_COST);
    expect(placed.posts).toHaveLength(funded.posts.length + 1);
    expect(tiles.every(candidate => placeExpeditionPost(placed, candidate) === placed)).toBe(true);
    const alternate = tiles.find(candidate => moveExpeditionPost(placed, tile, candidate) !== placed);
    if (!alternate) throw new Error('No valid site to relocate the lantern post');
    const moved = moveExpeditionPost(placed, tile, alternate);
    expect(moved.posts).toContainEqual(alternate);
    expect(moved.posts).not.toContainEqual(tile);
    expect(moved.berries).toBe(placed.berries - EXPEDITION_MOVE_POST_COST);
    const outing = departExpedition(placed);
    expect(moveExpeditionPost(outing, tile, alternate)).toBe(outing);
  });

  it('recovers at the Hearth after a patrol catches the crew with cargo', () => {
    const start = createExpedition(1);
    const funded = returnFromExpedition(collectAndReturn(start, 'watermill').state);
    const catchTarget = (state: Expedition) => stepTargets(state.crew).find(tile =>
      sameTile(getPatrolIntent(state), tile) && !isExpeditionSafe(state, tile),
    );
    const exposed = findOuting(
      departExpedition(funded),
      state => state.cargo === 'final' && !!catchTarget(state),
      state => state.cargo === null || state.cargo === 'final',
    ).state;
    const threat = catchTarget(exposed);
    if (!threat) throw new Error('No patrol intent within a step of the crew');
    expect(isExpeditionLit(exposed, threat)).toBe(true);
    expect(isExpeditionSafe(exposed, threat)).toBe(false);
    const caught = applyExpeditionStep(exposed, threat);
    expect(caught.phase).toBe('planning');
    expect(caught.crew).toEqual(start.hearth);
    expect(caught.cargo).toBeNull();
    expect(caught.berries).toBe(funded.berries);
    expect(caught.outingsRemaining).toBe(funded.outingsRemaining - 1);
    expect(caught.jobs).toEqual(funded.jobs);
    expect(caught.notice).toMatch(/patrol caught/i);

    const lastOuting = collectAndReturn(caught, 'final');
    expect(returnFromExpedition(lastOuting.state).phase).toBe('won');
  });

  it('advances the patrol while the crew waits in refuge, then ends an exhausted outing', () => {
    const start = createExpedition(1);
    const outing = departExpedition(start);
    const refuge = stepTargets(outing.crew).find(tile =>
      tile.x > outing.hearth.x && isExpeditionSafe(outing, tile),
    );
    if (!refuge) throw new Error('No Hearth refuge toward the patrol');
    let state = applyExpeditionStep(outing, refuge);
    const patience = state.stepsRemaining;
    for (let waits = 0; waits < patience; waits++) {
      expect(state.phase).toBe('outing');
      expect(state.crew).toEqual(refuge);
      const intent = getPatrolIntent(state);
      expect(intent).not.toBeNull();
      if (intent) expect(isExpeditionSafe(state, intent)).toBe(false);
      state = applyExpeditionStep(state, refuge);
      if (waits + 1 < patience) expect(state.patrol).toEqual(intent);
    }
    expect(state.phase).toBe('planning');
    expect(state.stepsRemaining).toBe(0);
    expect(state.outingsRemaining).toBe(start.outingsRemaining - 1);
    expect(state.crew).toEqual(start.hearth);
    expect(state.notice).toMatch(/ran out of steps/i);
    expect(applyExpeditionStep(state, refuge)).toBe(state);
  });

  it('uses up outings and lets the crew recover after an empty return', () => {
    const start = createExpedition(1);
    let state = start;
    for (let remaining = start.outingsRemaining - 1; remaining >= 0; remaining--) {
      const outing = departExpedition(state);
      expect(outing.phase).toBe('outing');
      state = returnFromExpedition(outing);
      expect(state.phase).toBe(remaining === 0 ? 'lost' : 'planning');
      expect(state.outingsRemaining).toBe(remaining);
      expect(state.crew).toEqual(start.hearth);
      expect(state.cargo).toBeNull();
      expect(state.berries).toBe(start.berries);
      expect(state.jobs).toEqual(start.jobs);
    }
    expect(departExpedition(state)).toBe(state);
  });

  it('keeps practice playable without budgets, cargo, or payout', () => {
    const practice = createExpedition(1, { practice: true });
    expect(practice.practice).toBe(true);
    expect(practice.jobs.every(({ berries }) => berries === 0)).toBe(true);
    expect(practice.berries).toBe(0);
    const normal = createExpedition(practice.seed);
    const waitingLimit = departExpedition(normal).stepsRemaining;
    let state = departExpedition(practice);
    for (let turn = 0; turn <= waitingLimit; turn++) {
      state = applyExpeditionStep(state, state.hearth);
      expect(state.phase).toBe('outing');
      expect(state.stepsRemaining).toBe(0);
      expect(state.outingsRemaining).toBe(0);
    }
    const destination = job(state, 'watermill').pos;
    const [firstStep] = getExpeditionRoute(state, destination);
    expect(firstStep).toBeDefined();
    state = applyExpeditionStep(state, firstStep);
    expect(state.crew).toEqual(firstStep);
    const redirected = getExpeditionRoute(state, state.hearth);
    expect(redirected).toEqual([state.hearth]);
    state = stepThrough(state, redirected);
    state = stepThrough(state, getExpeditionRoute(state, destination));
    expect(state.crew).toEqual(job(state, 'watermill').pos);
    expect(state.cargo).toBeNull();
    const reset = returnFromExpedition(state);
    expect(reset.crew).toEqual(practice.hearth);
    expect(reset.berries).toBe(practice.berries);
    expect(reset.jobs).toEqual(practice.jobs);
    expect(departExpedition(reset).phase).toBe('outing');
  });
});
