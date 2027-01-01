import React, { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { fireLoss, getEnemyFireDamage, getEnemyName, isFireLow } from '../game/rules';
import { WEAVE_FLIPS, WEAVE_RELICS, WEAVE_RELIC_TEXT, WEAVE_RAIDER_TEXT, WEAVE_SPECIAL_ADVICE, WEAVE_SPECIAL_FROM, WEAVE_SPECIAL_NAME, weaveShort } from '../game/weave';
import type { HitChoice, Snapshot } from '../game/runTypes';
import type { EnemyKind } from '../game/types';
import type { BestRuns, SoundSettings } from '../storage';
import { EnemyGlyph, FireIcon, PauseIcon, PlayIcon, ResetCameraIcon, CompassDotsIcon } from './icons';
import { PlanningDock } from './PlanningDock';
import { AfterNight, Menu } from './GameSheets';
import { Title, SoundButton } from './Title';
import { boardUi } from '../render/boardView';
import './GameHud.css';

export interface GameHudProps {
  snap: Snapshot;
  selectedSeed: number | null;
  onSelectSeed: (seed: number | null) => void;
  onPlay: () => void;
  onExit?: () => void;
  onSelectCard: (uid: string) => void;
  onLiftPath: () => void;
  onHitView: (view: HitChoice) => void;
  onForecastOpen?: () => void;
  onRingBell: () => void;
  onContinueDawn: () => void;
  onToggleSpeed: () => void;
  onTogglePause: () => void;
  onToggleMute: () => void;
  onResetCamera: () => void;
  onRestart: () => void;
  onReplayMap: () => void;
  onNewRun: () => void;
  onBackToTitle: () => void;
  canResume: boolean;
  resumeLabel: string;
  onResume: () => void;
  canUndo: boolean;
  onUndo: () => void;
  dailySeed: number;
  dailyLabel: string;
  bestRuns: BestRuns;
  wins: Record<string, number>;
  sound: SoundSettings;
  onVolumes: (change: Partial<SoundSettings>) => void;
  onMenuChange: (open: boolean) => void;
  /** `raider` is the one whose night to draw on the board. */
  onViewBoard: (viewing: boolean, raider?: EnemyKind | null) => void;
  enemyInfo: string;
  onPostcard: () => void;
  postcardImage: string | null;
  /** Whether play data is shared, and whether the title still has to say so. */
  sharing?: boolean;
  tellSharing?: boolean;
  onShare?: (share: boolean) => void;
  tips?: boolean;
  seenTips?: string[];
  onDismissTip?: (id: string) => void;
}


function Forecast({ snap: s, onHitView, onForecastOpen }: GameHudProps) {
  const { falls, special } = s.weavePlan;
  const [asked, setAsked] = useState<EnemyKind | null>(null);
  const name = WEAVE_SPECIAL_NAME[special.kind];
  const coming = s.day < WEAVE_SPECIAL_FROM;
  const through = falls.filter(f => !f.at);
  const loss = fireLoss(through);
  return (
    <div className="hud-forecast paper">
      <button className="forecast-toggle" popoverTarget="tonight">
        <span className="section-label">Tonight</span>
        <svg width="14" height="10" viewBox="0 0 14 10" aria-hidden="true">
          <path d="m2 2 5 5 5-5" stroke="currentColor" fill="none" strokeWidth="2" strokeLinecap="round" />
        </svg>
      </button>
      <span className={'forecast-outcome' + (loss ? ' hud-danger' : ' hud-heal')}>{loss ? `Fire will lose ${loss} health` : 'All raiders stopped'}</span>
      <div className="raider-row">{falls.map(f => {
        const view = f.kind === special.kind ? 'special' : 'others';
        const short = weaveShort(f);
        return <button key={f.kind} aria-pressed={s.hitView === view && asked === f.kind}
          onClick={() => { if (s.hitView !== view || asked === f.kind) onHitView(view); setAsked(f.kind); }}
          title={`${getEnemyName(f.kind)}: show every hit on the map`}>
          <span><EnemyGlyph kind={f.kind} size={30} label={getEnemyName(f.kind)} />×{f.count}</span>
          <small className={short ? 'hud-danger' : 'hud-heal'}>{short ? `Needs ${short} damage` : 'Stopped'}</small>
        </button>;
      })}</div>
      <section id="tonight" popover="auto" onToggle={e => { if (e.newState === 'open') onForecastOpen?.(); }} className="forecast-details paper" aria-label="Tonight’s forecast">
        <button className="close-note" aria-label="Close forecast" popoverTarget="tonight" popoverTargetAction="hide">×</button>
        <h3>{name}s {coming ? `come from Night ${WEAVE_SPECIAL_FROM}` : 'raid this run'}</h3>
        <p>{WEAVE_SPECIAL_ADVICE[special.kind]}</p>
        {falls.map(f => <div key={f.kind}>
          <EnemyGlyph kind={f.kind} size={38} /><strong>×{f.count}</strong>
          <p><b>{f.hp} health, takes {f.damage}.</b> {WEAVE_RAIDER_TEXT[f.kind]} {f.at ? 'Stopped tonight.' : <span className="hud-danger">Reaches the Fire: −{getEnemyFireDamage(f.kind)} each.</span>}</p>
        </div>)}
        <footer><span>Bosses on Nights 5 and 9</span></footer>
      </section>
    </div>
  );
}

/** Zoom buttons, plus arrows to raiders waiting outside the current view. */
function MapControls({ onFit }: { onFit: () => void }) {
  const arrows = useSyncExternalStore(boardUi.subscribe, boardUi.getArrows, boardUi.getArrows);
  return (
    <>
      {arrows.map((arrow, i) => {
        const names = arrow.enemies.map(e => `${e.count} ${getEnemyName(e.kind)}`).join(', ');
        return (
          <button key={i} className="board-arrow paper" style={{ left: arrow.x, top: arrow.y }}
            onClick={() => boardUi.controls?.focus(arrow.worldX, arrow.worldZ)}
            aria-label={`Show ${names} off screen`} title={`Show ${names}`}>
            <svg className="board-arrow-head" width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"
              style={{ transform: `rotate(${arrow.angle}deg)` }}>
              <path d="M2 2 14 8 2 14 5 8Z" fill="currentColor" />
            </svg>
            {arrow.enemies.map(e => <span key={e.kind}><EnemyGlyph kind={e.kind} size={26} />×{e.count}</span>)}
          </button>
        );
      })}
      <div className="hud-zoom paper" role="group" aria-label="Map view">
        <button aria-label="Zoom in" title="Zoom in (+)" onClick={() => boardUi.controls?.zoomIn()}>+</button>
        <button aria-label="Zoom out" title="Zoom out (-)" onClick={() => boardUi.controls?.zoomOut()}>−</button>
        <button aria-label="Fit map" title="Fit map (0)" onClick={onFit}><ResetCameraIcon size={21} /></button>
      </div>
    </>
  );
}

function NightStrip({ snap, onTogglePause, onToggleSpeed }: GameHudProps) {
  const label = snap.isPaused ? 'Resume' : 'Pause';
  return (
    <div className="hud-bottom-zone">
      <div className="hud-night-bar paper">
        <div className="night-progress">
          <strong>{snap.wavePlan.nightTitle}</strong>
          <span>{snap.enemiesRemaining} left</span>
          <progress aria-label="Night progress" value={Math.max(0, snap.enemiesTotal - snap.enemiesRemaining)} max={Math.max(1, snap.enemiesTotal)} />
        </div>
        <button className="pause-button" title={label + ' (Space)'} onClick={onTogglePause}>
          {snap.isPaused ? <PlayIcon size={20} /> : <PauseIcon size={20} />} {label}
        </button>
        <div className="speed" role="group" aria-label="Night speed">
          {([1, 2] as const).map(value =>
            <button key={value} aria-pressed={snap.speedPreference === value}
              onClick={() => { if (snap.speedPreference !== value) onToggleSpeed(); }}>{value}×</button>)}
        </div>
      </div>
    </div>
  );
}

export function GameHud(props: GameHudProps) {
  const [menu, setMenu] = useState(false);
  const { snap: s } = props;
  const night = s.phase === 'NIGHT_PHASE';
  const day = s.phase === 'DAY_PHASE';
  const openMenu = (open: boolean) => {
    setMenu(open);
    props.onMenuChange(open);
  };

  // While the map is being dragged, everything laid over the painting steps aside.
  const layer = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let from: { x: number; y: number } | null = null;
    const set = (looking: boolean) => layer.current?.toggleAttribute('data-looking', looking);
    const down = (e: PointerEvent) => { from = e.target instanceof HTMLCanvasElement ? { x: e.clientX, y: e.clientY } : null; };
    const move = (e: PointerEvent) => { if (from && Math.hypot(e.clientX - from.x, e.clientY - from.y) > 14) set(true); };
    const up = () => { from = null; set(false); };
    const all = [['pointerdown', down], ['pointermove', move], ['pointerup', up], ['pointercancel', up], ['blur', up]] as const;
    for (const [type, on] of all) window.addEventListener(type, on as EventListener, true);
    return () => { for (const [type, on] of all) window.removeEventListener(type, on as EventListener, true); };
  }, []);

  return (
    <div ref={layer} className={'hud-hud-layer' + (night ? ' is-night' : '')}>
      {s.phase === 'TITLE' ? <Title {...props} /> : day || night ? (
        <>
          <header className="hud-top-bar">
            <div className="hud-stats-strip paper ui-tnum">
              <strong>{day ? 'Day' : 'Night'} {s.day}<small>{' / ' + s.maxDays}</small></strong>
              <span title="Fire health. Raiders that reach the Fire take some away." className={isFireLow(s.fireHp, s.fireMaxHp) ? 'hud-danger' : ''}>
                <FireIcon size={26} />
                <span className="stat"><span className="stat-label">Fire health</span><span>{s.fireHp}<small>/{s.fireMaxHp}</small></span></span>
              </span>
              {s.flip && <button className="rule-name" popoverTarget="map-rule" title={WEAVE_FLIPS[s.flip].text}>
                  <span className="stat"><span className="stat-label">Map rule</span><span>{WEAVE_FLIPS[s.flip].name}</span></span>
              </button>}
              {s.relics.length > 0 && <button className="rule-name" popoverTarget="relics" title={s.relicAwake ? WEAVE_RELICS[s.relicAwake].text : WEAVE_RELIC_TEXT}>
                  <span className="stat"><span className="stat-label">Relic</span><span>{s.relicAwake ? WEAVE_RELICS[s.relicAwake].name : <><span className="wide-only">Asleep</span><span className="narrow-only">Relics</span></>}</span></span>
              </button>}
            </div>
            {s.relics.length > 0 && <section id="relics" popover="auto" className="forecast-details paper" aria-label="Relics">
              <button className="close-note" aria-label="Close relics" popoverTarget="relics" popoverTargetAction="hide">×</button>
              {s.relicAwake
                ? <><h3>{WEAVE_RELICS[s.relicAwake].name}</h3><p>{WEAVE_RELICS[s.relicAwake].text}</p></>
                : <><h3>Wake one relic</h3><p>{WEAVE_RELIC_TEXT}</p>
                  {s.relics.map(r => <p key={r.kind}><b>{WEAVE_RELICS[r.kind].name}.</b> {WEAVE_RELICS[r.kind].text}</p>)}</>}
            </section>}
            {s.flip && <section id="map-rule" popover="auto" className="forecast-details paper" aria-label="Map rule">
              <button className="close-note" aria-label="Close map rule" popoverTarget="map-rule" popoverTargetAction="hide">×</button>
              <h3>{WEAVE_FLIPS[s.flip].name}</h3>
              <p>{WEAVE_FLIPS[s.flip].text}</p>
            </section>}
            {day && <Forecast {...props} />}
            <div className="hud-tools paper">
              <SoundButton {...props} />
              <button className="hud-menu-btn" onClick={() => openMenu(true)} aria-haspopup="dialog" aria-label="Game menu" title="Game menu">
                <CompassDotsIcon size={26} /> <span>Menu</span>
              </button>
            </div>
          </header>
          <MapControls onFit={props.onResetCamera} />
          {day ? <PlanningDock key={s.day} {...props} /> : <NightStrip {...props} />}
          {menu && <Menu {...props} close={() => openMenu(false)} />}
        </>
      ) : <AfterNight key={s.phase} {...props} />}
    </div>
  );
}
