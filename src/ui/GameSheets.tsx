import './runReport.css';
import React, { useContext, useId, useLayoutEffect, useRef, useState } from 'react';
import { RunReportContext } from './runExport';
import { MAPS, RUN_MAX_DAYS, RUN_PLAYS_PER_DAY, getEnemyName, getUnlocks } from '../game/rules';
import { BOSS_SPECS, DEFAULT_BOSSES, RELICS, RELIC_KINDS, RELIC_TEXT, MODIFIERS, MODIFIERS_IN_PLAY, LIFTS_PER_DAY, PATH_PER_DAY, GROUND_TEXT, SPECIAL_RAIDER_ADVICE, damageShort, type BossSlot } from '../game/rules';
import type { Snapshot } from '../game/runTypes';
import { EnemyGlyph } from './icons';
import { BossStamp, ModifierStamp, RelicStamp, SpecialRaiderStamp } from './RuleStamp';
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

/** True for this many milliseconds, or until any key or press. */
function useWait(wait: number) {
  const [waiting, setWaiting] = useState(() => wait > 0 && !window.matchMedia('(prefers-reduced-motion: reduce)').matches);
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
  return waiting;
}

export function Sheet({ title, subtitle, className = '', close, advance, wait = 0, children }: SheetProps) {
  const waiting = useWait(wait);
  const dialog = useRef<HTMLDialogElement>(null);
  const id = useId();
  useLayoutEffect(() => {
    const el = dialog.current!;
    el.showModal();
    el.querySelector('h2')?.focus();
    return () => el.close();
  }, []);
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
  return [
    MAPS.find(map => map.seed === s.seed)?.label ?? 'Woodland',
    s.modifier ? MODIFIERS[s.modifier].name : null,
    `Seed ${s.seed}`,
  ].filter(Boolean).join(' · ');
}

export function Guide({ modifiers, bosses = DEFAULT_BOSSES }: { modifiers: boolean; bosses?: readonly BossSlot[] }) {
  return <div className="guide">
    <p>Keep the fire burning for {RUN_MAX_DAYS} nights. Raiders walk your path to reach it.</p>
    <ol>
      <li><strong>Add path.</strong> Lay {PATH_PER_DAY} tiles a day. To move it, tap the ring at its end to take a tile back, up to {LIFTS_PER_DAY} times a day.</li>
      <li><strong>Play {RUN_PLAYS_PER_DAY} cards.</strong> Lanterns light the dark. Towers only go in the light.</li>
      <li><strong>Loop the path.</strong> A tower hits once each time a raider walks into reach. If the path leaves and comes back, it hits again.</li>
      <li><strong>Mix towers.</strong> Two of the same kind in a row do half damage.</li>
      <li><strong>Use the ground.</strong> {GROUND_TEXT.thorn} {GROUND_TEXT.high}</li>
      <li><strong>Relics.</strong> {RELIC_TEXT}
        <div className="guide-stamps">{RELIC_KINDS.map(r => <div key={r} className="guide-stamp-item"><RelicStamp kind={r} /><span><b>{RELICS[r].name}:</b> {RELICS[r].text}</span></div>)}</div>
      </li>
      <li><strong>Special raiders.</strong> Each game has Moles or Boars.
        <div className="guide-stamps">{(['boar', 'mole'] as const).map(k => <div key={k} className="guide-stamp-item"><SpecialRaiderStamp kind={k} /><span>{SPECIAL_RAIDER_ADVICE[k]}</span></div>)}</div>
      </li>
      <li><strong>Bosses.</strong>
        <div className="guide-stamps">{bosses.map(b => <div key={`${b.kind}-${b.night}`} className="guide-stamp-item"><BossStamp kind={b.kind} /><span><b>{getEnemyName(b.kind)}</b> (Night {b.night}): {BOSS_SPECS[b.kind].rule}</span></div>)}</div>
      </li>
      {modifiers && <li><strong>Extra rules.</strong>
        <div className="guide-stamps">{MODIFIERS_IN_PLAY.map(f => <div key={f} className="guide-stamp-item"><ModifierStamp kind={f} /><span><b>{MODIFIERS[f].name}:</b> {MODIFIERS[f].text}</span></div>)}</div>
      </li>}
    </ol>
    <details className="hud-details">
      <summary>Controls</summary>
      <p className="touch-only">Drag to move the map. Pinch to zoom. Tap to place. Undo takes it back.</p>
      <p className="mouse-only">Drag to move. Scroll or pinch to zoom. Arrow keys move, Enter places.</p>
      <dl className="shortcuts mouse-only">
        <dt>Z</dt><dd>Undo</dd>
        <dt>Esc</dt><dd>Cancel</dd>
        <dt>Space</dt><dd>Start night / pause</dd>
        <dt>1 / 2</dt><dd>Speed</dd>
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
      <Sheet key={confirm} title={restart ? 'Restart this map?' : 'Go to title?'} close={() => setConfirm(null)}>
        <p>{restart ? 'You’ll start over at Day 1.' : 'Your game is saved. You can come back anytime.'}</p>
        <div className="hud-sheet-actions">
          <button className="storybook-btn" onClick={() => setConfirm(null)}>Cancel</button>
          <button className={`storybook-btn hud-btn-play ${restart ? '' : 'storybook-btn--bell'}`} onClick={() => {
            close();
            if (restart) props.onRestart();
            else props.onBackToTitle();
          }}>{restart ? 'Restart' : 'Title'}</button>
        </div>
      </Sheet>
    );
  }

  return (
    <Sheet title="Menu" subtitle={mapLabel(s)} close={close}>
      <details className="hud-details">
        <summary>How to play</summary>
        <Guide modifiers={getUnlocks(props.bestRuns).modifiers} bosses={s.bosses} />
      </details>
      <section className="hud-audio" aria-label="Volume">
        {([['Music', 'music'], ['Effects', 'effects'], ['Ambience', 'ambience']] as const).map(([label, key]) =>
          <label key={key}>{label}<input type="range" min="0" max="1" step="0.05" value={props.sound[key]}
            onChange={e => onVolumes({ [key]: Number(e.target.value) })} /></label>)}
        <button className="hud-text" onClick={props.onToggleMute}>{s.muted ? 'Unmute' : 'Mute'}</button>
      </section>
      {props.onShare && <label className="hud-share">
        <input type="checkbox" checked={!!props.sharing} onChange={e => props.onShare?.(e.target.checked)} />
        <span>Share anonymous play data
          <small>Moves, results, and speed only. No name or account.</small></span>
      </label>}
      {exportRun && <div className="hud-sheet-actions">
        <button className="hud-text hud-export" onClick={() => exportRun('all')} title="Save your runs to a file">Export run</button>
      </div>}
      <div className="hud-sheet-actions">
        <button className="storybook-btn storybook-btn--bell hud-btn-play" onClick={close}>Continue</button>
        {props.onOpenRunStamp && s.phase === 'DAY_PHASE' && <button className="storybook-btn" onClick={() => { close(); props.onOpenRunStamp?.(); }}>This clearing</button>}
        <button className="storybook-btn" onClick={() => setConfirm('restart')}>Restart</button>
        <button className="storybook-btn" onClick={() => setConfirm('title')}>Title</button>
      </div>
    </Sheet>
  );
}

function Dawn({ snap: s, onContinueDawn, view, afterSunrise }: GameHudProps & { view: () => void; afterSunrise: boolean }) {
  const r = s.dawnReport!;
  return (
    <Sheet title="Fire safe"
      subtitle={'Night ' + r.dayCompleted + ' done'} close={view} advance={onContinueDawn}
      wait={afterSunrise ? SUNRISE_MS : 0}>
      {s.bossOutcome && <p>{s.bossOutcome}</p>}
      <div className="hud-sheet-actions">
        <button className="storybook-btn" onClick={view}>See hits</button>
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
  // After a night that hurt the Fire, the map itself shows why once the sun is up
  const hurt = dawn ? s.dawnReport?.fireDamage ?? 0 : 0;
  const sunrise = useWait(hurt ? SUNRISE_MS : 0);
  // Opens on a raider that got through, if one did
  const { falls } = s.hitPlan;
  const [raider, setRaider] = useState(() => (falls.find(f => !f.at) ?? falls[0])?.kind ?? null);
  const idle = s.hitNobody;
  const lookAt = (kind: typeof raider) => { setRaider(kind); onViewBoard(true, kind); };
  const returnButton = useRef<HTMLButtonElement>(null);
  const { exportRun, mapBest, hindsight, retryDay } = useContext(RunReportContext);
  // Coming back from a look at the board, the sun is already up
  const seenDay = useRef<number | null>(null);
  const afterSunrise = seenDay.current !== s.day;
  const setView = (view: boolean) => { seenDay.current = s.day; setViewing(view); onViewBoard(view, victory ? null : raider); };
  useLayoutEffect(() => { if (hurt && !sunrise) setView(true); }, [hurt, sunrise]);
  useLayoutEffect(() => {
    if (!viewing) return;
    returnButton.current?.focus();
    const back = (e: KeyboardEvent) => { if (e.key === 'Escape' && !hurt) setView(false); };
    window.addEventListener('keydown', back);
    return () => window.removeEventListener('keydown', back);
  }, [viewing, onViewBoard]);

  if (viewing) {
    return <div className="hud-inspect-bar paper">
      {hurt > 0 && <h2>Night {s.day}: −{hurt} fire</h2>}
      {hurt > 0 && s.bossOutcome && <p>{s.bossOutcome}</p>}
      {!victory && <p>{idle ? `${idle === 1 ? '1 tower' : `${idle} towers`} hit nobody.` : 'Tap a raider to see its hits.'}</p>}
      <div className="inspect-row">
        {!victory && <div className="raider-row" role="group" aria-label="Raiders last night">{falls.map(f =>
          <button key={f.kind} aria-pressed={raider === f.kind} onClick={() => lookAt(f.kind)} title={`${getEnemyName(f.kind)}: show hits`}>
            <span><EnemyGlyph kind={f.kind} size={30} label={getEnemyName(f.kind)} />×{f.count}</span>
            <small className={f.at ? 'hud-heal' : 'hud-danger'}>{f.at ? 'Stopped' : `Needed ${damageShort(f)} more`}</small>
          </button>)}
        </div>}
        {!dawn && <button className="hud-text" onClick={props.onPostcard}>Save picture</button>}
        {hurt
          ? <button ref={returnButton} className="storybook-btn storybook-btn--bell hud-btn-play" onClick={props.onContinueDawn}>Next day</button>
          : <button ref={returnButton} className="storybook-btn" onClick={() => setView(false)}>Back</button>}
      </div>
    </div>;
  }
  if (hurt) return null;
  if (dawn && s.dawnReport) return <Dawn {...props} view={() => setView(true)} afterSunrise={afterSunrise} />;

  return (
    <Sheet title={victory ? 'The fire kept burning!' : 'The fire went out'}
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
      {props.unlockedNow && <p className="unlock-news">{props.unlockedNow}</p>}
      <figure className="run-painting">
        {props.postcardImage && <img src={props.postcardImage} alt="Your painting: the wood as you left it" />}
      </figure>
      <div className="hud-stats-grid">
        <span><strong>{s.stats.bestPathLength}</strong>Longest path</span>
        <span><strong>{s.stats.raidersStopped}</strong>Stopped</span>
      </div>
      <div className="hud-sheet-actions">
        <button className="storybook-btn" onClick={() => setView(true)}>{victory ? 'See village' : 'See hits'}</button>
        <button className="storybook-btn" onClick={props.onPostcard}>Save picture</button>
        {exportRun && <button className="hud-text" onClick={() => exportRun('finished')}>Export run</button>}
      </div>
      <div className="hud-sheet-actions">
        {victory && <button className="storybook-btn storybook-btn--bell hud-btn-play" onClick={props.onNextMap}>{props.nextMapLabel}</button>}
        {!victory && retryDay && <button className="storybook-btn storybook-btn--bell hud-btn-play" onClick={() => retryDay(hindsight?.day ?? s.day)}>
          Retry Day {hindsight?.day ?? s.day}
        </button>}
        <button className={'storybook-btn' + (victory || retryDay ? '' : ' storybook-btn--bell hud-btn-play')} onClick={props.onReplayMap}>
          Replay map
        </button>
        {!victory && <button className="storybook-btn" onClick={props.onNextMap}>{props.nextMapLabel}</button>}
        <button className="storybook-btn" onClick={props.onBackToTitle}>Title</button>
        {props.onExit && <button className="storybook-btn" onClick={props.onExit}>Main menu</button>}
      </div>
    </Sheet>
  );
}
