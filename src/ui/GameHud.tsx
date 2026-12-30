import React, { useState } from 'react';
import { ENEMY_SPECS } from '../game/constants';
import {
  RUN_BOSS_ARCS, RUN_KEEPERS,
  RUN_NIGHT_MODIFIERS, RUN_RULE_SPECS, RUN_TONIGHT_EFFECT_SPECS,
} from '../game/rules';
import { getDayOneStoryLine } from '../game/story';
import type { KeeperId, RunRuleId, Snapshot } from '../game/runTypes';
import type { EnemyKind } from '../game/types';
import type { BestRuns } from '../storage';
import { BerryIcon, EnemyGlyph, FireIcon, PauseIcon, PlayIcon, ResetCameraIcon,
  RunRuleIcon, KeeperPortrait, LinkIcon } from './icons';
import { PlanningDock } from './PlanningDock';
import { AfterNight, Menu, Sheet } from './GameSheets';
import { Title, SoundButton } from './Title';
import './GameHud.css';

export interface GameHudProps {
  snap: Snapshot;
  selectedSeed: number | null;
  selectedKeeper: KeeperId;
  onSelectSeed: (seed: number | null) => void;
  onSelectKeeper: (keeperId: KeeperId) => void;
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
  networkVisible: boolean;
  onToggleNetwork: () => void;
  enemyInfo: string;
  onPostcard: () => void;
}

export const ENEMY_NAMES: Record<EnemyKind, string> = {
  weasel: 'Weasels run straight for the Fire.',
  stoat: 'Stoats stop to put out nearby Lanterns.',
  crow: 'Crows fly over paths to raid Berry Patches, then hit the Fire if none are left.',
  stoat_boss: 'The Lantern Thief follows the shortest path and puts out Lanterns.',
  briarback_boss: 'The Pale Stag charges down the shortest path toward the Fire.',
  crow_boss: 'The Crow Matriarch glides toward the Fire with a flock.',
  gale_boss: 'The Gale Warden sweeps over paths toward the Fire.',
  brute_boss: 'The Rootbound Brute marches slowly down the shortest path.',
};

function Forecast({ snap: s }: { snap: Snapshot }) {
  const mod = s.nightModifier && RUN_NIGHT_MODIFIERS[s.nightModifier];
  const arc = RUN_BOSS_ARCS[s.bossArc];
  const entries = (Object.keys(ENEMY_NAMES) as EnemyKind[]).map(kind => ({
    kind, count: s.wavePlan.groups.reduce((sum, group) => sum + (group.enemyCounts[kind] ?? 0), 0),
  })).filter(entry => entry.count > 0);
  return (
    <div className="hud-forecast paper">
      <button className="forecast-toggle" popoverTarget="tonight">
        <span className="section-label">Tonight</span>
        <span className="hud-enemies">{entries.map(({ kind, count }) =>
          <span key={kind}><EnemyGlyph kind={kind} size={30} label={ENEMY_SPECS[kind].name} />×{count}</span>
        )}</span>
        <svg width="14" height="10" viewBox="0 0 14 10" aria-hidden="true">
          <path d="m2 2 5 5 5-5" stroke="currentColor" fill="none" strokeWidth="2" strokeLinecap="round" />
        </svg>
      </button>
      {(s.tonightEffects.length > 0 || s.armedLanterns.length > 0) &&
        <button className="forecast-ready" popoverTarget="tonight">
          {[...s.tonightEffects.map(e => e.name), ...(s.armedLanterns.length ? ['Traps ×' + s.armedLanterns.length] : [])].join(' · ')}
        </button>}
      {(s.bossPath !== null || mod) && <button className="forecast-alert" popoverTarget="tonight">
        {s.bossPath !== null && <strong>Boss on Path {s.bossPath}</strong>}
        {mod && <span>{mod.name} <span className="mod-detail">· {mod.shortDesc}</span></span>}
      </button>}
      <section id="tonight" popover="auto" className="forecast-details paper" aria-label="Tonight’s forecast">
        <button className="close-note" aria-label="Close forecast" popoverTarget="tonight" popoverTargetAction="hide">×</button>
        <h3>{s.wavePlan.nightTitle}</h3>
        {mod && <p><strong>{mod.name}</strong> · {mod.shortDesc}</p>}
        {entries.map(({ kind, count }) => <div key={kind}>
          <EnemyGlyph kind={kind} size={38} /><strong>×{count}</strong><p>{ENEMY_NAMES[kind]}</p>
        </div>)}
        {s.tonightEffects.map((effect, i) => <p key={i}>
          <strong>{effect.name}{effect.chargesLeft ? ' ×' + effect.chargesLeft : ''}</strong> · {RUN_TONIGHT_EFFECT_SPECS[effect.kind].shortDesc}
        </p>)}
        {!!s.armedLanterns.length && <p>Lantern traps armed · {s.armedLanterns.length}</p>}
        {!s.isEndless && <footer>
          {s.day <= 5 && <span>Night 5 · {arc.day5.title}</span>}
          <span>Night {s.maxDays} · {arc.day9.title}</span>
        </footer>}
      </section>
    </div>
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
    <Sheet title="Choose a rule for this run" subtitle={`Day ${snap.day} · ${RUN_KEEPERS[snap.keeperId].name}`}
      className="has-draft hud-rule-sheet" close={() => setViewing(true)}>
      <p className="hud-keeper-note">
        <KeeperPortrait species={snap.keeperId} size={36} />
        <span>“{getDayOneStoryLine(snap.keeperId)}”</span>
      </p>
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
              <span title="Fire health" className={s.fireHp <= s.fireMaxHp / 3 ? 'hud-danger' : ''}>
                <FireIcon size={26} /><span className="sr-only">Fire health </span>{s.fireHp}<small>/{s.fireMaxHp}</small>
              </span>
              <span title="Berries and expected income at dawn">
                <BerryIcon size={25} /><span className="sr-only">Berries </span>{s.berries}
                {day && (s.isEndless || s.day < s.maxDays) && <small className="income">+{s.estimatedIncome}<span className="sr-only"> at dawn</span></small>}
              </span>
              {s.putOutLanternCount > 0 && <span className="hud-danger">{s.putOutLanternCount} out</span>}
            </div>
            {day && <Forecast snap={s} />}
            <div className="hud-tools paper">
              {day && <button className="hud-loops" onClick={props.onToggleNetwork} aria-pressed={props.networkVisible}
                title="Show light links (hold N)" aria-label={`Show light links, ${s.loopCount} loops`}>
                <LinkIcon size={22} /><span>Loops</span> {s.loopCount}
              </button>}
              <button className="ui-stationery-icon-btn" onClick={props.onResetCamera} title="Reset camera" aria-label="Reset camera">
                <ResetCameraIcon size={21} />
              </button>
              <SoundButton {...props} />
              <button className="hud-menu-btn" onClick={() => openMenu(true)} aria-haspopup="dialog" aria-label="Game menu" title="Game menu, Keeper and run rule">
                <KeeperPortrait species={s.keeperId} size={33} /> <span>Menu</span>
              </button>
            </div>
          </header>
          {day ? s.runRuleChoices.length ? <OpeningRule {...props} /> :
            <PlanningDock key={s.day} {...props} /> : <NightStrip {...props} />}
          {menu && <Menu {...props} close={() => openMenu(false)} />}
        </>
      ) : <AfterNight key={s.phase} {...props} />}
    </div>
  );
}
