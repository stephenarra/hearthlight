import React, { useState, useSyncExternalStore } from 'react';
import {
  RUN_BOSS_ARCS,
  RUN_RULE_SPECS, getEnemyBlurb, getEnemyFireDamage, getEnemyName,
} from '../game/rules';
import { RUN_RAIDER_FROM_DAY } from '../game/constants';
import type { RunRuleId, Snapshot } from '../game/runTypes';
import type { EnemyKind } from '../game/types';
import type { BestRuns } from '../storage';
import { BerryIcon, EnemyGlyph, FireIcon, PauseIcon, PlayIcon, ResetCameraIcon,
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
  tips?: boolean;
  seenTips?: string[];
  onDismissTip?: (id: string) => void;
}

const ENEMY_ORDER: EnemyKind[] = ['weasel', 'boar', 'mole', 'stoat', 'crow', 'stoat_boss', 'briarback_boss', 'crow_boss', 'gale_boss', 'brute_boss'];


function Forecast({ snap: s }: { snap: Snapshot }) {
  const arc = RUN_BOSS_ARCS[s.bossArc];
  const boss = s.bossForecast;
  const tonightBoss = boss?.day === s.day ? boss : null;
  const soonBoss = boss && !tonightBoss && boss.day - s.day <= 2 ? boss : null;
  const count = s.wavePlan.bossCount;
  const entries = ENEMY_ORDER.map(kind => ({
    kind, count: s.wavePlan.groups.reduce((sum, group) => sum + (group.enemyCounts[kind] ?? 0), 0),
  })).filter(entry => entry.count > 0);
  const raider = s.runRaider;
  const raiderTonight = entries.some(entry => entry.kind === raider);
  const raiderLater = !raiderTonight && !s.isEndless && s.day < RUN_RAIDER_FROM_DAY;
  return (
    <div className="hud-forecast paper">
      <button className="forecast-toggle" popoverTarget="tonight">
        <span className="section-label">Tonight</span>
        <span className="hud-enemies">{entries.map(({ kind, count }) =>
          <span key={kind}><EnemyGlyph kind={kind} size={30} label={getEnemyName(kind, count)} />×{count}</span>
        )}</span>
        <svg width="14" height="10" viewBox="0 0 14 10" aria-hidden="true">
          <path d="m2 2 5 5 5-5" stroke="currentColor" fill="none" strokeWidth="2" strokeLinecap="round" />
        </svg>
      </button>
      {s.armedLanterns.length > 0 &&
        <button className="forecast-ready" popoverTarget="tonight">Traps ×{s.armedLanterns.length}</button>}
      {raiderLater && <button className="forecast-raider" popoverTarget="tonight">
        {getEnemyName(raider)}s from Night {RUN_RAIDER_FROM_DAY}
      </button>}
      {(tonightBoss || soonBoss) && <button className="forecast-alert" popoverTarget="tonight">
        {tonightBoss && <strong>Boss {tonightBoss.paths.length ? 'on ' : ''}{bossRoute(tonightBoss)} · {bossHit(tonightBoss)}</strong>}
        {soonBoss && <span className="boss-soon">{soonBoss.title} in {soonBoss.day - s.day} {soonBoss.day - s.day === 1 ? 'night' : 'nights'} · {bossRoute(soonBoss)}</span>}
      </button>}
      <section id="tonight" popover="auto" className="forecast-details paper" aria-label="Tonight’s forecast">
        <button className="close-note" aria-label="Close forecast" popoverTarget="tonight" popoverTargetAction="hide">×</button>
        <h3>{s.wavePlan.nightTitle}</h3>
        {entries.map(({ kind: k, count: n }) => <div key={k}>
          <EnemyGlyph kind={k} size={38} /><strong>×{n}</strong>
          <p>{k === raider && <b>This run’s raider. </b>}{getEnemyBlurb(k, count)}{k !== 'crow' && <small> −{getEnemyFireDamage(k, count)} Fire health</small>}</p>
        </div>)}
        {raiderLater && <div className="forecast-raider-note">
          <EnemyGlyph kind={raider} size={38} />
          <p><strong>This run’s raider: {getEnemyName(raider)}s,</strong> first on Night {RUN_RAIDER_FROM_DAY}. {getEnemyBlurb(raider)}</p>
        </div>}
        {!!s.armedLanterns.length && <p>Lantern traps set · {s.armedLanterns.length}</p>}
        {boss && !tonightBoss && <p className="boss-next"><strong>Next boss, Night {boss.day}:</strong> {boss.blurb} {boss.paths.length ? `Now heading for ${bossRoute(boss)}. ` : ''}{bossHit(boss)}.</p>}
        {!!boss?.heal && <p className="hud-heal">Survive Night {boss.day} to restore {boss.heal} Fire health.</p>}
        {!s.isEndless && <footer>
          {s.day <= 5 && <span>Night 5 · {arc.day5.title}</span>}
          <span>Night {s.maxDays} · {arc.day9.title}</span>
        </footer>}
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

  return (
    <div className={'hud-hud-layer' + (night ? ' is-night' : '')}>
      {s.phase === 'TITLE' ? <Title {...props} /> : day || night ? (
        <>
          <header className="hud-top-bar">
            <div className="hud-stats-strip paper ui-tnum">
              <strong>{day ? 'Day' : 'Night'} {s.day}<small>{s.isEndless ? ' ∞' : ' / ' + s.maxDays}</small></strong>
              <span title="Fire health. Raiders that reach the Fire take some away." className={s.fireHp <= s.fireMaxHp / 3 ? 'hud-danger' : ''}>
                <FireIcon size={26} />
                <span className="stat"><span className="stat-label">Fire health</span><span>{s.fireHp}<small>/{s.fireMaxHp}</small></span></span>
              </span>
              <span title="Berries pay for buildings and extra plays">
                <BerryIcon size={25} />
                <span className="stat"><span className="stat-label">Berries</span><span>{s.berries}
                  {day && (s.isEndless || s.day < s.maxDays) && <small className="income">+{s.estimatedIncome}<span className="income-when"> at dawn</span></small>}
                </span></span>
              </span>
              {s.putOutLanternCount > 0 && <span className="hud-danger">{s.putOutLanternCount} out</span>}
            </div>
            {day && <Forecast snap={s} />}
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
