import { useEffect, useId, useMemo, useRef, useState } from 'react';
import type { CSSProperties, KeyboardEvent } from 'react';
import {
  applyExpeditionStep, departExpedition, getLanternRetreat, getPatrolIntent,
  isExpeditionLit, isExpeditionSafe, moveExpeditionPost, placeExpeditionPost, previewExpeditionWalk,
  returnFromExpedition, shinePastPatrol,
} from '../game/expedition';
import type { ExpeditionState } from '../game/expedition';
import { EXPEDITION_MOVE_POST_COST, EXPEDITION_POST_COST, EXPEDITION_SHINE_COST } from '../game/expeditionRules';
import type { GridPos } from '../game/types';
import { BerryIcon, HearthIcon } from './icons';
import './Expedition.css';

interface ExpeditionProps {
  state: ExpeditionState;
  onChange: (next: ExpeditionState) => void;
  onReplay: () => void;
  onExit: () => void;
}

type PostAction = 'place' | 'move';
type Terrain = ExpeditionState['board'][number][number]['terrain'];

const sameTile = (a: GridPos | null | undefined, b: GridPos | null | undefined) =>
  Boolean(a && b && a.x === b.x && a.y === b.y);
const tileKey = ({ x, y }: GridPos) => `${x},${y}`;
const columnName = (x: number) => String.fromCharCode(65 + x);
const tileName = ({ x, y }: GridPos) => `${columnName(x)}${y + 1}`;
const stepCount = (n: number) => `${n} ${n === 1 ? 'step' : 'steps'}`;
const terrainNames: Record<Terrain, string> = {
  woods: 'Woods', creek: 'Creek', bridge: 'Bridge', trail: 'Trail',
};
const jobStatuses = { available: 'Ready to collect', locked: 'Locked', delivered: 'Delivered' };

function TerrainDrawing({ terrain, variant }: { terrain: Terrain; variant: number }) {
  return (
    <svg className="exp-terrain" viewBox="0 0 72 72" aria-hidden="true" data-variant={variant}>
      {terrain === 'woods' && (
        <>
          <path className="exp-wash" d="M3 53C-3 34 11 18 23 18 36 18 39 7 54 15c15 6 21 23 13 38-7 12-27 15-41 12C14 64 6 61 3 53Z" />
          <path d="m12 50 9-12h-4l8-11h-4l7-11 7 11h-4l8 11h-5l9 12H12Zm16 0v9m11-15 7-10h-4l8-13 8 13h-4l8 10H40m10 0v10M11 60l2-3m2 4 2-3m37 4 2-3m3 4 3-3" />
          <path className="exp-fine-ink" d="m24 34 4-5m-8 15 5-6m8 7-3-4m15-10 4-6m5 15-3-4m-16 20 5-3M7 53l3-4m54 5 2-4" />
        </>
      )}
      {(terrain === 'creek' || terrain === 'bridge') && (
        <>
          <path className="exp-water" d="M22 0c0 20 9 23 7 36C27 51 22 55 22 72h28c1-16 6-23 8-36C60 23 50 16 50 0Z" />
          <path d="M22 0c0 20 9 23 7 36C27 51 22 55 22 72M50 0c0 16 10 23 8 36-2 13-7 20-8 36" />
          <path className="exp-fine-ink" d="M32 5q0 7 4 12m5-12q0 5 3 10m-6 25q-1 9-4 15m12-9-3 9m-11 6-1 5M14 43l-3 4m6 1-3 4m49-32 3 3" />
          {terrain === 'bridge' && (
            <path className="exp-planks" d="m15 26 51 1-1 19-52-2Zm6 0-1 18m7-17-1 17m7-17v18m7-18-1 18m8-18-1 18m7-18-1 19m7-19-1 19" />
          )}
        </>
      )}
      {terrain === 'trail' && (
        <>
          <path className="exp-wash" d="M0 28c14-7 23 0 36 0S56 21 72 25v22c-11-4-24 7-36 7S12 45 0 51Z" />
          <path className="exp-fine-ink" d="M1 29q8-4 17-1m35-1 11-3m-39 27 8 2m-19-7-6 1m47-1 7-2M14 20l2-3m2 4 3-4m34 43 2-4m3 5 3-3m-32-23 3-1m11 9 4-2m-25 0 4 1" />
        </>
      )}
    </svg>
  );
}

function MapMark({ kind }: { kind: 'post' | 'job' | 'cargo' | 'patrol' | 'intent' }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className="exp-mark">
      {kind === 'post' && <><path d="M12 3v3m-5 3h10l-1 10H8L7 9Zm2-3h6l2 3H7l2-3Zm3 13v3" /><path d="M12 16c-2 0-2-2 0-4 2 2 2 4 0 4Z" /></>}
      {kind === 'job' && <><path d="M6 3.5h10l3 3V21H6Z" /><path d="M15 3.5V8h4M9 12h7m-7 4h5" /></>}
      {kind === 'cargo' && <><path d="M4 8h16v12H4ZM3 5h18v4H3Z" /><path d="M10 5v15m4-15v15" /></>}
      {kind === 'patrol' && <><path d="M3 5c3 0 5 2 6 4a5 5 0 0 1 6 0c1-2 3-4 6-4l-2 10-7 6-7-6Z" /><path d="m7 12 2 1m8-1-2 1m-4 4h2" /></>}
      {kind === 'intent' && <><circle cx="12" cy="12" r="7" /><path d="M12 2v5m0 10v5M2 12h5m10 0h5" /></>}
    </svg>
  );
}

function RouteStroke({ path, index }: { path: GridPos[]; index: number }) {
  if (index < 0) return null;
  const center = path[index];
  const neighbors = [path[index - 1], path[index + 1]].filter(Boolean);
  return (
    <svg className="exp-route-stroke" viewBox="0 0 100 100" aria-hidden="true">
      {neighbors.map(pos => (
        <path key={tileKey(pos)} d={`M50 50L${50 + (pos.x - center.x) * 50} ${50 + (pos.y - center.y) * 50}`} />
      ))}
      <circle cx="50" cy="50" r={index === path.length - 1 ? 9 : 4} />
    </svg>
  );
}

export default function Expedition({ state, onChange, onReplay, onExit }: ExpeditionProps) {
  const headingId = useId();
  const mapHelpId = useId();
  const boardRef = useRef<HTMLDivElement>(null);
  const outcomeRef = useRef<HTMLHeadingElement>(null);
  const focusAfterPhaseChange = useRef(false);
  const [focusTile, setFocusTile] = useState(state.crew);
  const [selection, setSelection] = useState<GridPos | null>(null);
  const [postAction, setPostAction] = useState<PostAction | null>(null);
  const [postSource, setPostSource] = useState<GridPos | null>(null);
  const [feedback, setFeedback] = useState('');

  const planning = state.phase === 'planning';
  const outing = state.phase === 'outing';
  const finished = !planning && !outing;
  const atHearth = sameTile(state.crew, state.hearth);
  const discovered = useMemo(() => new Set(state.discoveredTiles), [state.discoveredTiles]);
  const cargo = state.jobs.find(job => job.id === state.cargo);
  const selectedJob = state.jobs.find(job => sameTile(job.pos, selection));
  const intent = outing ? getPatrolIntent(state) : null;
  const walk = useMemo(() => outing && selection ? previewExpeditionWalk(state, selection) : null,
    [outing, selection, state]);
  const route = walk?.route ?? [];
  const nextStep = route[0];
  const path = route.length ? [state.crew, ...route] : [];
  const walkSteps = walk?.steps ?? [];
  const walkEnd = walkSteps.at(-1);
  const blockedStep = !walkEnd ? walk?.blockedByPatrol : null;
  const retreat = blockedStep ? getLanternRetreat(state, blockedStep) : null;
  const postCost = postAction === 'move' ? EXPEDITION_MOVE_POST_COST : EXPEDITION_POST_COST;
  const legalPosts = useMemo(() => {
    const legal = new Set<string>();
    if (!planning || !postAction || (postAction === 'move' && !postSource)) return legal;
    state.board.forEach((row, y) => row.forEach((_, x) => {
      const pos = { x, y };
      const next = postSource
        ? moveExpeditionPost(state, postSource, pos)
        : placeExpeditionPost(state, pos);
      if (next !== state) legal.add(tileKey(pos));
    }));
    return legal;
  }, [planning, postAction, postSource, state]);

  useEffect(() => {
    if (!focusAfterPhaseChange.current) return;
    focusAfterPhaseChange.current = false;
    if (finished) outcomeRef.current?.focus();
    else boardRef.current?.querySelector<HTMLButtonElement>(`[data-tile="${tileKey(state.crew)}"]`)?.focus();
  }, [finished, state.phase, state.crew]);

  function clearSelection() {
    setSelection(null);
    setPostAction(null);
    setPostSource(null);
    setFeedback('');
  }

  function commit(next: ExpeditionState) {
    if (next === state) return false;
    if (next.phase !== state.phase) {
      focusAfterPhaseChange.current = true;
      setFocusTile(next.crew);
      clearSelection();
    }
    setFeedback('');
    onChange(next);
    return true;
  }

  function choosePost(action: PostAction) {
    clearSelection();
    setPostAction(action);
    boardRef.current?.querySelector<HTMLButtonElement>(`[data-tile="${tileKey(focusTile)}"]`)?.focus();
  }

  function chooseTile(pos: GridPos) {
    setFeedback('');
    if (finished) return;
    if (planning && postAction) {
      if (postAction === 'move' && !postSource) {
        if (state.posts.some(post => sameTile(post, pos))) setPostSource(pos);
        else setFeedback('Choose an existing lantern post to move.');
        return;
      }
      if (!legalPosts.has(tileKey(pos))) {
        setFeedback(state.berries < postCost
          ? 'You need more berries.'
          : 'Choose a marked tile for the post.');
        return;
      }
      const next = postSource
        ? moveExpeditionPost(state, postSource, pos)
        : placeExpeditionPost(state, pos);
      if (commit(next)) clearSelection();
      return;
    }
    if (walk && walkEnd && sameTile(pos, selection)) {
      moveCrew(walk.arrival);
      return;
    }
    setSelection(pos);
  }

  function moveCrew(next: ExpeditionState) {
    if (!commit(next)) {
      setFeedback('That step is unavailable.');
      return;
    }
    if (sameTile(next.crew, selection) || next.cargo !== state.cargo ||
      (sameTile(next.crew, state.hearth) && !atHearth)) {
      setSelection(null);
      if (next.phase === state.phase) {
        setFocusTile(next.crew);
        boardRef.current?.querySelector<HTMLButtonElement>(`[data-tile="${tileKey(next.crew)}"]`)
          ?.focus({ preventScroll: true });
      }
    }
  }

  function handleTileKey(event: KeyboardEvent<HTMLButtonElement>, pos: GridPos) {
    if (event.key === 'Enter' && walk && walkEnd && sameTile(pos, selection)) {
      event.preventDefault();
      if (!event.repeat) moveCrew(walk.arrival);
      return;
    }
    const deltas: Record<string, number[]> = {
      ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0],
    };
    const delta = deltas[event.key];
    if (!delta) return;
    event.preventDefault();
    const next = { x: pos.x + delta[0], y: pos.y + delta[1] };
    boardRef.current?.querySelector<HTMLButtonElement>(`[data-tile="${tileKey(next)}"]`)?.focus();
  }

  const columns = state.board[0]?.length ?? 0;
  const deliveredJobs = state.jobs.filter(job => job.status === 'delivered').length;
  const selectedTile = selection && state.board[selection.y]?.[selection.x];
  let instructions = 'Select a destination to preview the route. Select it again or use Walk to follow the path until a decision.';
  if (planning) {
    instructions = state.practice ? 'Depart to move the crew.' : 'Inspect the map or prepare your lantern posts before you depart.';
    if (postAction === 'place') instructions = 'Choose a marked tile to place a lantern post.';
    if (postAction === 'move') instructions = postSource
      ? `Choose a marked destination for the post at ${tileName(postSource)}.`
      : 'Choose a lantern post to move.';
    if (postAction && (postAction === 'place' || postSource) && legalPosts.size === 0) {
      instructions = state.berries < postCost ? 'You need more berries.' : 'There are no legal destinations for this post.';
    }
  }
  if (finished) instructions = 'Explore the map with the arrow keys.';
  else instructions += ' On the map, use arrow keys to move focus and Enter to select.';
  if (outing) instructions += ' Press Enter again on the selected destination to walk.';

  return (
    <main
      className="exp-page" aria-labelledby={headingId}
      onKeyDown={event => {
        if (event.key === 'Escape' && (selection || postAction)) {
          event.preventDefault();
          event.stopPropagation();
          clearSelection();
        }
      }}
    >
      <div className="exp-folio">
        <header className="exp-heading">
          <div>
            <p className="exp-mode">{state.practice ? 'Practice' : 'Lantern expedition'}</p>
            <h1 id={headingId}>{state.practice ? 'Lead the lantern' : 'The woodland trails'}</h1>
          </div>
          <button type="button" className="exp-button exp-quiet" onClick={onExit}>Back to title</button>
        </header>

        <div className="exp-layout">
          <section className="exp-map-sheet" aria-label="Expedition map">
            <div className="exp-map-scroll">
              <div
                className="exp-map" role="grid" aria-label="Woodland tiles" aria-describedby={mapHelpId}
                ref={boardRef} style={{ '--exp-cols': columns } as CSSProperties}
              >
                <div className="exp-map-row exp-coordinates" role="row">
                  <span aria-hidden="true" />
                  {Array.from({ length: columns }, (_, x) => <span role="columnheader" key={x}>{columnName(x)}</span>)}
                </div>
                {state.board.map((row, y) => (
                  <div className="exp-map-row" role="row" key={y}>
                    <span className="exp-coordinate" role="rowheader">{y + 1}</span>
                    {row.map(({ terrain }, x) => {
                      const pos = { x, y };
                      const key = tileKey(pos);
                      const lit = isExpeditionLit(state, pos);
                      const safe = isExpeditionSafe(state, pos);
                      const hearth = sameTile(state.hearth, pos);
                      const crew = sameTile(state.crew, pos);
                      const post = state.posts.some(item => sameTile(item, pos));
                      const job = !state.practice && state.jobs.find(item => sameTile(item.pos, pos));
                      const patrol = outing && sameTile(state.patrol, pos);
                      const target = sameTile(intent, pos);
                      const selected = sameTile(selection, pos);
                      const source = sameTile(postSource, pos);
                      const legal = legalPosts.has(key) || Boolean(postAction === 'move' && !postSource && post);
                      const pathIndex = path.findIndex(item => sameTile(item, pos));
                      const label = [
                        tileName(pos), terrainNames[terrain], lit ? 'lit' : 'unlit', safe && 'safe',
                        hearth && 'Hearth', post && 'lantern post', crew && 'crew',
                        crew && cargo && `carrying ${cargo.name} cargo`,
                        job && `${job.name}, ${jobStatuses[job.status]}`, patrol && 'patrol',
                        target && 'patrol’s next target', legal && 'legal post tile',
                        source && 'post to move', pathIndex > 0 && `route step ${pathIndex}`,
                      ].filter(Boolean).join(', ');
                      return (
                        <div role="gridcell" aria-selected={selected || source} className="exp-gridcell" key={key}>
                          <button
                            type="button" className="exp-tile" aria-label={label}
                            data-tile={key} data-row={y} data-col={x} data-x={x} data-y={y} data-terrain={terrain}
                            data-lit={lit} data-safe={safe} data-hearth={hearth} data-crew={crew} data-post={post}
                            data-discovered={discovered.has(key)}
                            data-job={job ? job.status : undefined} data-patrol={patrol} data-intent={target}
                            data-legal={legal} data-source={source} data-selected={selected}
                            data-next={sameTile(nextStep, pos)}
                            tabIndex={sameTile(focusTile, pos) ? 0 : -1}
                            onFocus={() => setFocusTile(pos)}
                            onClick={() => chooseTile(pos)}
                            onKeyDown={event => handleTileKey(event, pos)}
                          >
                            <TerrainDrawing terrain={terrain} variant={(x * 7 + y * 11) % 5} />
                            <RouteStroke path={path} index={pathIndex} />
                            {hearth && <span className="exp-pin exp-pin-hearth"><HearthIcon size={27} /></span>}
                            {post && <span className="exp-pin exp-pin-post"><MapMark kind="post" /></span>}
                            {job && <span className="exp-pin exp-pin-job"><MapMark kind="job" /></span>}
                            {target && <span className="exp-pin exp-pin-intent"><MapMark kind="intent" /></span>}
                            {patrol && <span className="exp-pin exp-pin-patrol"><MapMark kind="patrol" /></span>}
                            {crew && (
                              <span className="exp-crew">
                                <img src={`/art/squads/${state.tool === 'otter' ? 'otter' : 'hare'}.jpg`} alt="" draggable={false} />
                                {cargo && <span className="exp-pin exp-pin-cargo"><MapMark kind="cargo" /></span>}
                              </span>
                            )}
                            <span className="exp-tile-outline" aria-hidden="true" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                ))}
              </div>
            </div>
            <ul className="exp-legend" aria-label="Map legend">
              <li><span className="exp-legend-hearth"><HearthIcon size={15} /></span> Hearth</li>
              {!state.practice && <li><span className="exp-legend-post"><MapMark kind="post" /></span> Lantern post</li>}
              {!state.practice && <li><span className="exp-legend-job"><MapMark kind="job" /></span> Job</li>}
              <li><span className="exp-legend-safe" aria-hidden="true" /> Safe</li>
              {outing && <li><span className="exp-legend-intent"><MapMark kind="patrol" /></span> Patrol</li>}
              {outing && <li><span className="exp-legend-intent"><MapMark kind="intent" /></span> Patrol target</li>}
            </ul>
            {outing && <p className="exp-map-hint">Select a destination. Select it again to walk until the patrol blocks the route.</p>}
          </section>

          <aside className="exp-panel" aria-label="Expedition controls">
            <div className="exp-panel-top">
              <h2 ref={outcomeRef} tabIndex={finished ? -1 : undefined}>
                {state.phase === 'won' ? 'Expedition complete' : state.phase === 'lost'
                  ? 'Expedition ended' : planning ? 'At the Hearth' : 'On the trail'}
              </h2>
              <dl className="exp-stats">
                {!state.practice && !finished && <div><dt>Berries</dt><dd><BerryIcon size={17} /> {state.berries}</dd></div>}
                {!finished && !state.practice && <div><dt>Outings left</dt><dd>{state.outingsRemaining}</dd></div>}
                {outing && !state.practice && <div><dt>Steps left</dt><dd>{state.stepsRemaining}</dd></div>}
                {outing && state.tool === 'otter' && <div><dt>Ferry</dt><dd>{state.otterFerriesRemaining ? 'Ready' : 'Used'}</dd></div>}
                {finished && !state.practice && <div><dt>Jobs delivered</dt><dd>{deliveredJobs}</dd></div>}
              </dl>
            </div>

            {!state.practice && !finished && (
              <section className="exp-jobs" aria-label="Jobs">
                <h3>Jobs</h3>
                <ul>
                  {state.jobs.map(job => (
                    <li key={job.id}>
                      <button
                        type="button" className="exp-job" aria-pressed={sameTile(selection, job.pos)}
                        onClick={() => {
                          clearSelection();
                          setSelection(job.pos);
                          setFocusTile(job.pos);
                          boardRef.current?.querySelector<HTMLButtonElement>(`[data-tile="${tileKey(job.pos)}"]`)
                            ?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
                        }}
                      >
                        <span className="exp-job-coordinate">{tileName(job.pos)}</span>
                        <span><strong>{job.name}</strong><small>{state.cargo === job.id ? 'Cargo aboard' : jobStatuses[job.status]}</small></span>
                        {job.status === 'available' && state.cargo !== job.id && job.berries > 0 &&
                          <span className="exp-job-berries" aria-label={`${job.berries} berries`}><BerryIcon size={14} />{job.berries}</span>}
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            <div className="exp-readout" aria-live="polite" aria-atomic="true">
              {outing && cargo && <p className="exp-cargo"><MapMark kind="cargo" /> Carrying cargo from {cargo.name}. Bring it to the Hearth.</p>}
              {state.notice && <p>{state.notice}</p>}
              {outing && (
                <p className="exp-forecast" data-on-route={Boolean(walk?.blockedByPatrol)}>
                  Patrol at <strong>{tileName(state.patrol)}</strong>{intent && <>, targets <strong>{tileName(intent)}</strong> next</>}.
                </p>
              )}
              {outing && selection && (
                route.length > 0
                  ? <p className="exp-route-info">
                    {walkEnd && <>Walk to <strong>{tileName(walkEnd)}</strong> · {stepCount(walkSteps.length)}. </>}
                    {walk?.blockedByPatrol && <>Patrol blocks <strong>{tileName(walk.blockedByPatrol)}</strong>. </>}
                    {walk?.outOfSteps && 'Save a step to get home. '}
                    {retreat && (sameTile(retreat, state.patrol) ? 'Shining will stop the patrol for this move.' :
                      `Shining will send the patrol to ${tileName(retreat)}.`)}
                  </p>
                  : <p>{sameTile(selection, state.crew) ? 'The crew is already here.' : `No route to ${tileName(selection)}.`}</p>
              )}
              {planning && selection && selectedTile && !postAction && (
                <p><strong>{tileName(selection)} · {selectedJob?.name ?? terrainNames[selectedTile.terrain]}</strong>
                  {selectedJob ? ` · ${jobStatuses[selectedJob.status]}` : isExpeditionLit(state, selection) ? ' · Lit' : ' · Unlit'}</p>
              )}
              {feedback && <p className="exp-feedback">{feedback}</p>}
            </div>

            <div className="exp-actions">
              {planning && (
                <>
                  {postAction ? (
                    <>
                      <p className="exp-action-help">{instructions.split(' On the map,')[0]}</p>
                      <button type="button" className="exp-button" onClick={() => {
                        clearSelection();
                        boardRef.current?.querySelector<HTMLButtonElement>(`[data-tile="${tileKey(focusTile)}"]`)?.focus();
                      }}>Cancel</button>
                    </>
                  ) : (
                    <>
                      <button type="button" className="exp-button exp-primary"
                        onClick={() => { if (!commit(departExpedition(state))) setFeedback('You can’t depart yet.'); }}>Depart</button>
                      {!state.practice && <div className="exp-post-actions">
                        <button type="button" className="exp-button" disabled={state.berries < EXPEDITION_POST_COST} onClick={() => choosePost('place')}
                          aria-label={`Place post for ${EXPEDITION_POST_COST} berries`}>
                          Place post {EXPEDITION_POST_COST > 0 && <span className="exp-price"><BerryIcon size={15} />{EXPEDITION_POST_COST}</span>}
                        </button>
                        <button type="button" className="exp-button"
                          disabled={state.posts.length === 0 || state.berries < EXPEDITION_MOVE_POST_COST} onClick={() => choosePost('move')}
                          aria-label={`Move post for ${EXPEDITION_MOVE_POST_COST} ${EXPEDITION_MOVE_POST_COST === 1 ? 'berry' : 'berries'}`}>
                          Move post {EXPEDITION_MOVE_POST_COST > 0 && <span className="exp-price"><BerryIcon size={15} />{EXPEDITION_MOVE_POST_COST}</span>}
                        </button>
                      </div>}
                    </>
                  )}
                </>
              )}
              {outing && (
                <>
                  {walk && walkEnd && <button type="button" className="exp-button exp-primary"
                    onClick={() => moveCrew(walk.arrival)}>Walk to {tileName(walkEnd)}</button>}
                  {blockedStep && retreat && <button type="button" className="exp-button exp-primary"
                    onClick={() => moveCrew(shinePastPatrol(state, blockedStep))}>
                    Shine past{!state.practice && ` · ${stepCount(EXPEDITION_SHINE_COST)}`}
                  </button>}
                  <div className="exp-post-actions">
                    <button type="button" className="exp-button" onClick={() => moveCrew(applyExpeditionStep(state, state.crew))}>Wait</button>
                    {(atHearth || state.practice) && <button type="button" className="exp-button" onClick={() => {
                      if (!commit(returnFromExpedition(state))) setFeedback('You can’t end the outing yet.');
                    }}>{state.practice ? 'Reset practice' : cargo ? 'Deliver cargo' : 'Return empty'}</button>}
                    {selection && <button type="button" className="exp-button" onClick={clearSelection}>Clear route</button>}
                  </div>
                </>
              )}
              {finished && <button type="button" className="exp-button exp-primary" onClick={() => {
                clearSelection();
                setFocusTile(state.hearth);
                onReplay();
              }}>Play again</button>}
            </div>
            <p id={mapHelpId} className="sr-only">{instructions}</p>
          </aside>
        </div>
      </div>
    </main>
  );
}
