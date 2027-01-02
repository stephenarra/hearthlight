import React, { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { fireLoss, getEnemyFireDamage, getEnemyName, isFireLow } from '../game/rules';
import { BOSS_TEXT, nextBoss, isBossKind, MODIFIERS, RELICS, RELIC_TEXT, RAIDER_TEXT, GLOWROOT, SPECIAL_RAIDER_ADVICE, SPECIAL_RAIDER_FROM, SPECIAL_RAIDER_NAME, damageShort, type Modifier, type RunChoice } from '../game/rules';
import type { HitChoice, Snapshot } from '../game/runTypes';
import type { BossEnemyKind, EnemyKind } from '../game/types';
import type { BestRuns, SoundSettings } from '../storage';
import { EnemyGlyph, Portrait, PortraitNote, FireIcon, PauseIcon, PlayIcon, ResetCameraIcon, CompassDotsIcon } from './icons';
import { PlanningDock, ResetView } from './PlanningDock';
import { guideStep } from './tips';
import { AfterNight, Menu } from './GameSheets';
import { Title, SoundButton } from './Title';
import { boardUi } from '../render/boardView';
import './GameHud.css';

export interface GameHudProps {
  snap: Snapshot;
  /** What Play starts. */
  choice: RunChoice;
  onChoose: (choice: RunChoice) => void;
  onMapPickerOpen?: (open: boolean) => void;
  onPlay: () => void;
  onDaily: () => void;
  dailyModifier: Modifier | null;
  onExit?: () => void;
  onSelectCard: (uid: string) => void;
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
  onNextMap: () => void;
  nextMapLabel: string;
  /** What the game that just ended unlocked. */
  unlockedNow: string | null;
  onBackToTitle: () => void;
  canResume: boolean;
  resumeLabel: string;
  onResume: () => void;
  canUndo: boolean;
  onUndo: () => void;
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


/** A boss, its one rule, and what to do about it. */
export function BossNote({ kind, night, today }: { kind: BossEnemyKind; night: number; today?: boolean }) {
  return <PortraitNote name={kind} title={getEnemyName(kind)}>
    <p><b className="hud-danger">Boss {today ? 'tonight' : `on Night ${night}`}.</b> {BOSS_TEXT[kind].rule}</p>
    <p><b>To stop it:</b> {BOSS_TEXT[kind].plan}</p>
  </PortraitNote>;
}

function Forecast({ snap: s, onHitView, onForecastOpen }: GameHudProps) {
  const { falls, special } = s.hitPlan;
  const [asked, setAsked] = useState<EnemyKind | null>(null);
  const name = SPECIAL_RAIDER_NAME[special.kind];
  const coming = s.day < SPECIAL_RAIDER_FROM;
  const through = falls.filter(f => !f.at);
  const loss = fireLoss(through);
  const next = nextBoss(s.day);
  const later = next && next.night > s.day ? next : null;
  return (
    <div className="hud-forecast paper">
      <button className="forecast-toggle" popoverTarget="tonight">
        <span className="section-label">Tonight</span>
        <svg width="14" height="10" viewBox="0 0 14 10" aria-hidden="true">
          <path d="m2 2 5 5 5-5" stroke="currentColor" fill="none" strokeWidth="2" strokeLinecap="round" />
        </svg>
      </button>
      <span className={'forecast-outcome' + (loss ? ' hud-danger' : ' hud-heal')}>{loss
        ? <><span className="roomy-only">Fire loses {loss} health</span><span className="phone-only">Fire −{loss}</span></>
        : <><span className="roomy-only">Fire is safe</span><span className="phone-only">Fire safe</span></>}</span>
      <div className="raider-row">{falls.map(f => {
        const view = f.kind === special.kind ? 'special' : isBossKind(f.kind) ? 'boss' : 'others';
        const short = damageShort(f);
        return <button key={f.kind} aria-pressed={s.hitView === view && asked === f.kind}
          onClick={() => { if (s.hitView !== view || asked === f.kind) onHitView(view); setAsked(f.kind); }}
          title={`${getEnemyName(f.kind)}: show hits on map`}>
          <span><EnemyGlyph kind={f.kind} size={30} label={getEnemyName(f.kind)} />×{f.count}</span>
          <small className={short ? 'hud-danger' : 'hud-heal'}>{short ? <>Needs {short}<span className="roomy-only"> more</span></> : 'Stopped'}</small>
        </button>;
      })}
        {later && <button className="next-boss" popoverTarget="next-boss" title={`${getEnemyName(later.kind)} comes Night ${later.night}`}>
          <span><Portrait name={later.kind} size={30} label={getEnemyName(later.kind)} /></span>
          <small>Night {later.night}</small>
        </button>}
      </div>
      {later && <section id="next-boss" popover="auto" onToggle={e => { if (e.newState === 'open') onForecastOpen?.(); }} className="forecast-details paper" aria-label="Next boss">
        <button className="close-note" aria-label="Close boss" popoverTarget="next-boss" popoverTargetAction="hide">×</button>
        <BossNote kind={later.kind} night={later.night} />
      </section>}
      <section id="tonight" popover="auto" onToggle={e => { if (e.newState === 'open') onForecastOpen?.(); }} className="forecast-details paper" aria-label="Tonight’s forecast">
        <button className="close-note" aria-label="Close forecast" popoverTarget="tonight" popoverTargetAction="hide">×</button>
        <h3>{name}s {coming ? `start Night ${SPECIAL_RAIDER_FROM}` : 'are in this game'}</h3>
        <p>{SPECIAL_RAIDER_ADVICE[special.kind]}</p>
        {falls.map(f => <div key={f.kind}>
          <EnemyGlyph kind={f.kind} size={38} /><strong>×{f.count}</strong>
          <p><b>{f.hp} health · takes {f.damage}.</b> {RAIDER_TEXT[f.kind]} {f.at ? 'Stopped.' : <span className="hud-danger">−{getEnemyFireDamage(f.kind)} fire each.</span>}</p>
        </div>)}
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
        <button aria-label="Reset view" title="Reset view (0)" onClick={onFit}><ResetCameraIcon size={21} /></button>
      </div>
    </>
  );
}

function NightStrip({ snap, onTogglePause, onToggleSpeed, onResetCamera }: GameHudProps) {
  const label = snap.isPaused ? 'Resume' : 'Pause';
  return (
    <div className="hud-bottom-zone">
      <ResetView onResetCamera={onResetCamera} />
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
  const pathLen = s.pathheads[0]?.tiles.length ?? 0;
  const rootOff = s.relicAwake === 'root' && pathLen > GLOWROOT.path;
  // On the first day the forecast, modifier and relics wait until there is something to read in them
  const guided = day && !!guideStep(s, props.tips, props.seenTips);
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
              <span title="Lose all fire health and you lose." className={isFireLow(s.fireHp, s.fireMaxHp) ? 'hud-danger' : ''}>
                <FireIcon size={26} />
                <span className="stat"><span className="stat-label">Fire</span><span>{s.fireHp}<small>/{s.fireMaxHp}</small></span></span>
              </span>
              {!guided && s.modifier && <button className="rule-name" popoverTarget="modifier" title={MODIFIERS[s.modifier].text}>
                  <span className="stat"><span className="stat-label">Modifier</span><span>{MODIFIERS[s.modifier].name}</span></span>
              </button>}
              {!guided && s.relics.length > 0 && <button className={'rule-name' + (rootOff ? ' hud-danger' : '')} popoverTarget="relics" title={s.relicAwake ? (rootOff ? `Off: path is ${pathLen} tiles. ${RELICS.root.text}` : RELICS[s.relicAwake].text) : RELIC_TEXT}>
                  <span className="stat"><span className="stat-label">Relic</span><span>{s.relicAwake ? `${RELICS[s.relicAwake].name}${s.relicAwake === 'root' ? ` ${pathLen}/${GLOWROOT.path}` : ''}` : <><span className="wide-only">Asleep</span><span className="narrow-only">Relics</span></>}</span></span>
              </button>}
            </div>
            {s.relics.length > 0 && <section id="relics" popover="auto" className="forecast-details paper" aria-label="Relics">
              <button className="close-note" aria-label="Close relics" popoverTarget="relics" popoverTargetAction="hide">×</button>
              {s.relicAwake
                ? <PortraitNote name={s.relicAwake} title={RELICS[s.relicAwake].name}><p>{RELICS[s.relicAwake].text}</p>
                  {s.relicAwake === 'root' && <p className={rootOff ? 'hud-danger' : 'target-note'}>{rootOff ? `Off: path is ${pathLen} tiles (max ${GLOWROOT.path}).` : `On: path is ${pathLen}/${GLOWROOT.path} tiles.`}</p>}</PortraitNote>
                : <><h3>Relics</h3><p>{RELIC_TEXT}</p>
                  {s.relics.map(r => <PortraitNote key={r.kind} name={r.kind} title={RELICS[r.kind].name}><p>{RELICS[r.kind].text}</p></PortraitNote>)}</>}
            </section>}
            {s.modifier && <section id="modifier" popover="auto" className="forecast-details paper" aria-label="Modifier">
              <button className="close-note" aria-label="Close modifier" popoverTarget="modifier" popoverTargetAction="hide">×</button>
              <h3>{MODIFIERS[s.modifier].name}</h3>
              <p>{MODIFIERS[s.modifier].text}</p>
            </section>}
            {day && !guided && <Forecast {...props} />}
            <div className="hud-tools paper">
              <SoundButton {...props} />
              <button className="hud-menu-btn" onClick={() => openMenu(true)} aria-haspopup="dialog" aria-label="Menu" title="Menu">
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
