import React, { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import {
  RUN_BOSS_ARCS,
  RUN_RULE_SPECS, getEnemyBlurb, getEnemyFireDamage, getEnemyName,
} from '../game/rules';
import { RUN_RAIDER_FROM_DAY } from '../game/constants';
import { WEAVE_FLIPS, WEAVE_RAIDER_TEXT, WEAVE_SPECIAL_ADVICE, WEAVE_SPECIAL_FROM, WEAVE_SPECIAL_NAME, weaveShort } from '../game/weave';
import type { HitChoice, RunRuleId, Snapshot } from '../game/runTypes';
import type { EnemyKind } from '../game/types';
import type { BestRuns } from '../storage';
import { EnemyGlyph, FireIcon, PauseIcon, PlayIcon, ResetCameraIcon,
  RunRuleIcon, CompassDotsIcon } from './icons';
import { PlanningDock } from './PlanningDock';
import { bossHit, bossRoute } from './tips';
import { AfterNight, Menu, Sheet } from './GameSheets';
import { Title, SoundButton } from './Title';
import { boardUi } from '../render/boardView';
import './GameHud.css';

export interface GameHudProps {
  snap: Snapshot;
  selectedSeed: number | null;
  onSelectSeed: (seed: number | null) => void;
  onPlay: () => void;
  onExit?: () => void;
  onPocket: () => void;
  onSkip: () => void;
  onPickRunRule: (ruleId: RunRuleId) => void;
  onSelectCard: (uid: string) => void;
  onBuyExtraPlay: () => void;
  onToggleArmLantern: () => void;
  onSelectPath: (index: number | null, redraw?: boolean) => void;
  onLiftPath: () => void;
  onHitView: (view: HitChoice) => void;
  onRingBell: () => void;
  onContinueDawn: () => void;
  onPickDraft: (index: number) => void;
  onSkipDraft: () => void;
  onStartEndless: () => void;
  onCancelPlan: () => void;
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
  effectsVolume: number;
  ambienceVolume: number;
  onVolumes: (effects: number, ambience: number) => void;
  onMenuChange: (open: boolean) => void;
  onViewBoard: (viewing: boolean) => void;
  enemyInfo: string;
  onPostcard: () => void;
  postcardImage: string | null;
  tips?: boolean;
  seenTips?: string[];
  onDismissTip?: (id: string) => void;
}

const ENEMY_ORDER: EnemyKind[] = ['weasel', 'boar', 'mole', 'stoat', 'crow', 'stoat_boss', 'briarback_boss', 'crow_boss', 'gale_boss', 'brute_boss'];


function Forecast({ snap: s, onHitView }: GameHudProps) {
  const { falls, special } = s.weavePlan;
  const [asked, setAsked] = useState<EnemyKind | null>(null);
  const name = WEAVE_SPECIAL_NAME[special.kind];
  const coming = s.day < WEAVE_SPECIAL_FROM;
  const through = falls.filter(f => !f.at);
  const loss = through.reduce((sum, f) => sum + f.count * getEnemyFireDamage(f.kind), 0);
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
          title={`${getEnemyName(f.kind, f.count)}: show every hit on the map`}>
          <span><EnemyGlyph kind={f.kind} size={30} label={getEnemyName(f.kind, f.count)} />×{f.count}</span>
          <small className={short ? 'hud-danger' : 'hud-heal'}>{short ? `Needs ${short} damage` : 'Stopped'}</small>
        </button>;
      })}</div>
      <section id="tonight" popover="auto" className="forecast-details paper" aria-label="Tonight’s forecast">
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
        const names = arrow.enemies.map(e => `${e.count} ${getEnemyName(e.kind, e.count)}`).join(', ');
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

function OpeningRule({ snap, onPickRunRule }: GameHudProps) {
  const [viewing, setViewing] = useState(false);
  const arc = RUN_BOSS_ARCS[snap.bossArc];
  if (viewing) return (
    <div className="hud-inspect-bar paper">
      <button className="storybook-btn storybook-btn--bell" onClick={() => setViewing(false)}>Choose a rule</button>
    </div>
  );
  return (
    <Sheet title="Choose a rule for this run" subtitle={`Day ${snap.day}`}
      className="has-draft hud-rule-sheet" close={() => setViewing(true)}>
      <p>This power lasts for the rest of the run.</p>
      <div className="hud-rule-grid">
        {snap.runRuleChoices.map(ruleId => {
          const spec = RUN_RULE_SPECS[ruleId];
          return (
            <button key={ruleId} className="ui-tile-card hud-rule-card"
              style={{ '--accent': spec.accent } as React.CSSProperties} onClick={() => onPickRunRule(ruleId)}>
              <span className="rule-seal"><RunRuleIcon ruleId={ruleId} size={106} /></span>
              <strong>{spec.name}</strong>
              <span>{spec.shortDesc}</span>
              <small>{spec.pills.join(' · ')}</small>
            </button>
          );
        })}
      </div>
      <p className="boss-schedule">
        <span>Night 5 · {arc.day5.title}</span><span>Night {snap.maxDays} · {arc.day9.title}</span>
      </p>
      <div className="hud-sheet-actions">
        <button className="storybook-btn" onClick={() => setViewing(true)}>View map first</button>
      </div>
    </Sheet>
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
              <strong>{day ? 'Day' : 'Night'} {s.day}<small>{s.isEndless ? ' ∞' : ' / ' + s.maxDays}</small></strong>
              <span title="Fire health. Raiders that reach the Fire take some away." className={s.fireHp <= s.fireMaxHp / 3 ? 'hud-danger' : ''}>
                <FireIcon size={26} />
                <span className="stat"><span className="stat-label">Fire health</span><span>{s.fireHp}<small>/{s.fireMaxHp}</small></span></span>
              </span>
              {s.flip && <button className="rule-name" popoverTarget="map-rule" title={WEAVE_FLIPS[s.flip].text}>
                  <span className="stat"><span className="stat-label">Map rule</span><span>{WEAVE_FLIPS[s.flip].name}</span></span>
              </button>}
              {s.putOutLanternCount > 0 && <span className="hud-danger">{s.putOutLanternCount} out</span>}
            </div>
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
          {!(day && s.runRuleChoices.length) && <MapControls onFit={props.onResetCamera} />}
          {day ? s.runRuleChoices.length ? <OpeningRule {...props} /> :
            <PlanningDock key={s.day} {...props} /> : <NightStrip {...props} />}
          {menu && <Menu {...props} close={() => openMenu(false)} />}
        </>
      ) : <AfterNight key={s.phase} {...props} />}
    </div>
  );
}
