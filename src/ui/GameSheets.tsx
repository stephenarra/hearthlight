import './runReport.css';
import React, { useContext, useId, useLayoutEffect, useRef, useState } from 'react';
import { RunReportContext } from './runExport';
import { RUN_DEFAULT_SEEDS, RUN_MAX_DAYS, RUN_PLAYS_PER_DAY, getEnemyName } from '../game/rules';
import { WEAVE_RELICS, WEAVE_RELIC_KINDS, WEAVE_RELIC_TEXT, WEAVE_FLIPS, WEAVE_FLIPS_IN_PLAY, WEAVE_LIFTS_PER_DAY, WEAVE_PATH_PER_DAY, WEAVE_GROUND_TEXT, WEAVE_SPECIAL_ADVICE } from '../game/weave';
import type { Snapshot } from '../game/runTypes';
import { EnemyGlyph, ResetCameraIcon } from './icons';
import type { GameHudProps } from './GameHud';

interface SheetProps {
  title: string;
  subtitle?: string;
  className?: string;
  close: () => void;
  advance?: () => void;
  /** Hold the page back this many milliseconds so the light can be seen changing. Any key or press brings it at once. */
  wait?: number;
  children: React.ReactNode;
}

const SUNRISE_MS = 2000;
const FIRE_OUT_MS = 3300;

export function Sheet({ title, subtitle, className = '', close, advance, wait = 0, children }: SheetProps) {
  const [waiting, setWaiting] = useState(() => wait > 0 && !window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const dialog = useRef<HTMLDialogElement>(null);
  const id = useId();
  useLayoutEffect(() => {
    const el = dialog.current!;
    el.showModal();
    el.querySelector('h2')?.focus();
    return () => el.close();
  }, []);
  useLayoutEffect(() => {
    if (!waiting) return;
    const show = (e?: Event) => {
      e?.preventDefault();
      e?.stopPropagation();
      setWaiting(false);
    };
    const timer = window.setTimeout(show, wait);
    window.addEventListener('keydown', show, true);
    window.addEventListener('pointerdown', show, true);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('keydown', show, true);
      window.removeEventListener('pointerdown', show, true);
    };
  }, [waiting]);
  return (
    <dialog className={'hud-sheet ' + className + (waiting ? ' is-waiting' : '')} ref={dialog} aria-labelledby={id}
      onCancel={event => { event.preventDefault(); close(); }}
      onKeyDown={e => {
        if (advance && e.key === ' ' && e.target === e.currentTarget.querySelector('h2')) {
          e.preventDefault();
          if (!e.repeat) advance();
        }
      }}>
      <header className="hud-sheet-head">
        {subtitle && <span>{subtitle}</span>}
        <h2 tabIndex={-1} id={id}>{title}</h2>
        <span className="hud-briar-rule" aria-hidden="true" />
      </header>
      {children}
    </dialog>
  );
}

function mapLabel(s: Snapshot) {
  return (RUN_DEFAULT_SEEDS.find(map => map.seed === s.seed)?.label ?? 'Woodland') + ' · Seed ' + s.seed;
}

export function Guide() {
  return <div className="guide">
    <p>Keep the Fire lit for {RUN_MAX_DAYS} nights. Raiders walk your path to reach it.</p>
    <ol>
      <li><strong>Lay {WEAVE_PATH_PER_DAY} path tiles a day.</strong> You can pick up the end of the path and move it, up to {WEAVE_LIFTS_PER_DAY} tiles a day.</li>
      <li><strong>Play {RUN_PLAYS_PER_DAY} cards.</strong> Lanterns light more ground. Buildings go on colored ground and only hit raiders in the light.</li>
      <li><strong>Weave the path in and out.</strong> A building hits each raider once when it walks into reach. To hit again, the path must leave and come back.</li>
      <li><strong>Mix your buildings.</strong> The same kind twice in a row does half damage.</li>
      <li><strong>Use the ground.</strong> {WEAVE_GROUND_TEXT.bramble} {WEAVE_GROUND_TEXT.high}</li>
      <li><strong>Wake a relic.</strong> {WEAVE_RELIC_TEXT} {WEAVE_RELIC_KINDS.map(r => `${WEAVE_RELICS[r].name}: ${WEAVE_RELICS[r].text}`).join(' ')}</li>
      <li><strong>Plan for this run’s raider.</strong> Every run has Moles or Boars. {WEAVE_SPECIAL_ADVICE.mole} {WEAVE_SPECIAL_ADVICE.boar}</li>
      <li><strong>Check the map’s special rule.</strong> Some maps change one rule. {WEAVE_FLIPS_IN_PLAY.map(f => `${WEAVE_FLIPS[f].name}: ${WEAVE_FLIPS[f].text}`).join(' ')}</li>
    </ol>
    <details className="hud-details">
      <summary>Map controls and shortcuts</summary>
      <p>Drag to pan with a mouse. Scroll or pinch to zoom. Use arrow keys to move on the map and Enter to place.</p>
      <dl className="shortcuts">
        <dt>Z</dt><dd>Undo</dd>
        <dt>Esc</dt><dd>Cancel</dd>
        <dt>Space</dt><dd>Start night or pause</dd>
        <dt>1 / 2</dt><dd>Choose night speed</dd>
      </dl>
    </details>
  </div>;
}

export function Menu(props: GameHudProps & { close: () => void }) {
  const { snap: s, onVolumes, close } = props;
  const [confirm, setConfirm] = useState<'restart' | 'title' | null>(null);
  const { exportRun } = useContext(RunReportContext);
  if (confirm) {
    const restart = confirm === 'restart';
    return (
      <Sheet key={confirm} title={restart ? 'Restart this map?' : 'Return to title?'} close={() => setConfirm(null)}>
        <p>{restart ? 'Your current run will be erased and start over at Day 1.' : 'Choose Resume to return to your saved run. If you leave during a night, you’ll resume just before it started.'}</p>
        <div className="hud-sheet-actions">
          <button className="storybook-btn" onClick={() => setConfirm(null)}>Cancel</button>
          <button className={`storybook-btn hud-btn-play ${restart ? '' : 'storybook-btn--bell'}`} onClick={() => {
            close();
            if (restart) props.onRestart();
            else props.onBackToTitle();
          }}>{restart ? 'Restart map' : 'Return to title'}</button>
        </div>
      </Sheet>
    );
  }

  return (
    <Sheet title="Game menu" subtitle={mapLabel(s)} close={close}>
      <details className="hud-details">
        <summary>How to play</summary>
        <Guide />
      </details>
      <section className="hud-audio" aria-label="Volume">
        {([['Music', 'music'], ['Effects', 'effects'], ['Ambience', 'ambience']] as const).map(([label, key]) =>
          <label key={key}>{label}<input type="range" min="0" max="1" step="0.05" value={props.sound[key]}
            onChange={e => onVolumes({ [key]: Number(e.target.value) })} /></label>)}
        <button className="hud-text" onClick={props.onToggleMute}>{s.muted ? 'Unmute' : 'Mute'}</button>
      </section>
      {props.onShare && <label className="hud-share">
        <input type="checkbox" checked={!!props.sharing} onChange={e => props.onShare?.(e.target.checked)} />
        <span>Share anonymous play data to help improve the game
          <small>Your moves, your results, and how well the game runs on this device. No name or account.</small></span>
      </label>}
      {exportRun && <div className="hud-sheet-actions">
        <button className="hud-text hud-export" onClick={() => exportRun('all')} title="Saves a file of your runs on this device">Export run</button>
      </div>}
      <div className="hud-sheet-actions">
        <button className="storybook-btn storybook-btn--bell hud-btn-play" onClick={close}>Continue</button>
        <button className="storybook-btn" onClick={() => setConfirm('restart')}>Restart</button>
        <button className="storybook-btn" onClick={() => setConfirm('title')}>Title screen</button>
      </div>
    </Sheet>
  );
}

function Dawn({ snap: s, onContinueDawn, view, afterSunrise }: GameHudProps & { view: () => void; afterSunrise: boolean }) {
  const r = s.dawnReport!;
  return (
    <Sheet title={r.fireDamage ? 'Lost ' + r.fireDamage + ' Fire health' : 'Fire safe'}
      subtitle={'Dawn after Night ' + r.dayCompleted} close={view} advance={onContinueDawn}
      wait={afterSunrise ? SUNRISE_MS : 0}>
      {r.fireDamage > 0 && <div className="hud-hits">
        {r.damageByEnemyAndPath.map(b => {
          const fall = s.weavePlan.falls.find(f => f.kind === b.kind);
          return <p key={b.kind}>
            <strong>{b.count > 1 && b.count + ' × '}{getEnemyName(b.kind)} reached the Fire</strong>
            {fall && <small>{b.count > 1 ? 'Each took' : 'It took'} {fall.damage} damage. Stopping {b.count > 1 ? 'one' : 'it'} takes {fall.hp}.</small>}
          </p>;
        })}
        {s.hitNobody > 0 && <p>{s.hitNobody === 1 ? '1 building' : `${s.hitNobody} buildings`} hit nobody.</p>}
      </div>}
      {s.bossOutcome && <p>{s.bossOutcome}</p>}
      <div className="hud-dawn-forecast">
        {s.day + 1 === 5 || s.day + 1 === s.maxDays ? <strong className="hud-danger">Next night · Boss</strong> : null}
      </div>
      <div className="hud-sheet-actions">
        <button className="storybook-btn" onClick={view}>See last night</button>
        <button className="storybook-btn storybook-btn--bell hud-btn-play" onClick={onContinueDawn}>Next day</button>
      </div>
    </Sheet>
  );
}

export function AfterNight(props: GameHudProps) {
  const { snap: s, onViewBoard } = props;
  const victory = s.phase === 'VICTORY';
  const dawn = s.phase === 'DAWN_PHASE';
  const [viewing, setViewing] = useState(false);
  // Opens on a raider that got through, if one did
  const { falls } = s.weavePlan;
  const [raider, setRaider] = useState(() => (falls.find(f => !f.at) ?? falls[0])?.kind ?? null);
  const idle = s.hitNobody;
  const lookAt = (kind: typeof raider) => { setRaider(kind); onViewBoard(true, kind); };
  const returnButton = useRef<HTMLButtonElement>(null);
  const { exportRun, mapBest, hindsight, retryDay } = useContext(RunReportContext);
  // Coming back from a look at the board, the sun is already up
  const seenDay = useRef<number | null>(null);
  const afterSunrise = seenDay.current !== s.day;
  const setView = (view: boolean) => { seenDay.current = s.day; setViewing(view); onViewBoard(view, victory ? null : raider); };
  useLayoutEffect(() => {
    if (!viewing) return;
    returnButton.current?.focus();
    const back = (e: KeyboardEvent) => { if (e.key === 'Escape') setView(false); };
    window.addEventListener('keydown', back);
    return () => window.removeEventListener('keydown', back);
  }, [viewing, onViewBoard]);

  if (viewing) {
    return <div className="hud-inspect-bar paper">
      {!victory && <p>Damage each raider took{idle ? `. ${idle === 1 ? '1 building' : `${idle} buildings`} hit nobody` : ''}.</p>}
      <div className="inspect-row">
        {!victory && <div className="raider-row" role="group" aria-label="Raiders last night">{falls.map(f =>
          <button key={f.kind} aria-pressed={raider === f.kind} onClick={() => lookAt(f.kind)} title={`${getEnemyName(f.kind)}: show every hit it took`}>
            <span><EnemyGlyph kind={f.kind} size={30} label={getEnemyName(f.kind)} />×{f.count}</span>
            <small className={f.at ? 'hud-heal' : 'hud-danger'}>{f.at ? 'Stopped' : `Took ${f.damage} of ${f.hp}`}</small>
          </button>)}
        </div>}
        <button className="ui-stationery-icon-btn" onClick={props.onResetCamera} aria-label="Reset camera" title="Reset camera"><ResetCameraIcon /></button>
        {!dawn && <button className="hud-text" onClick={props.onPostcard}>Save painting</button>}
        <button ref={returnButton} className="storybook-btn" onClick={() => setView(false)}>
          {dawn ? 'Back to dawn' : 'Back to results'}
        </button>
      </div>
    </div>;
  }
  if (dawn && s.dawnReport) return <Dawn {...props} view={() => setView(true)} afterSunrise={afterSunrise} />;

  return (
    <Sheet title={victory ? 'The Fire stayed lit!' : 'The Fire went out'}
      subtitle={mapLabel(s)} className={victory ? 'is-victory' : 'is-defeat'} close={() => setView(true)} wait={afterSunrise ? (victory ? SUNRISE_MS : FIRE_OUT_MS) : 0}>
      <div className="hud-result">
        <div>
          <strong>
            Night {s.day} / {s.maxDays}
          </strong>
          <p>{s.resultSummary}</p>
          {s.bossOutcome && s.bossOutcome !== s.resultSummary && <p>{s.bossOutcome}</p>}
          {!victory && s.defenseSummary !== s.resultSummary && <p>{s.defenseSummary}</p>}
          {!victory && s.bossHealthLeft && <p><strong>{s.bossHealthLeft}</strong></p>}
          {!victory && mapBest && <p>{mapBest}</p>}
          {!victory && hindsight && <p className="hud-hindsight">{hindsight.text}</p>}
        </div>
      </div>
      <figure className="run-painting">
        {props.postcardImage && <img src={props.postcardImage} alt="Your painting: the wood as you left it" />}
      </figure>
      <div className="hud-stats-grid">
        <span><strong>{s.stats.bestPathLength}</strong>Longest path</span>
        <span><strong>{s.stats.raidersStopped}</strong>Raiders stopped</span>
      </div>
      <div className="hud-sheet-actions">
        <button className="storybook-btn" onClick={() => setView(true)}>{victory ? 'View village' : 'See last night'}</button>
        <button className="storybook-btn" onClick={props.onPostcard}>Save painting</button>
        {exportRun && <button className="storybook-btn" onClick={() => exportRun('finished')}>Export run</button>}
      </div>
      <div className="hud-sheet-actions">
        {!victory && retryDay && <button className="storybook-btn storybook-btn--bell hud-btn-play" onClick={() => retryDay(hindsight?.day ?? s.day)}>
          Retry Day {hindsight?.day ?? s.day}
        </button>}
        <button className="storybook-btn" onClick={props.onReplayMap}>
          Replay map
        </button>
        <button className="storybook-btn" onClick={props.onNewRun}>New run</button>
        <button className="storybook-btn" onClick={props.onBackToTitle}>Title screen</button>
        {props.onExit && <button className="storybook-btn" onClick={props.onExit}>Main menu</button>}
      </div>
    </Sheet>
  );
}
