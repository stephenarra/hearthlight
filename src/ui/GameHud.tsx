import React, { useState } from 'react';
import { ENEMY_SPECS } from '../game/constants';
import {
  GAME_TAGLINE, GAME_TITLE, RUN_BOSS_ARCS, RUN_DEFAULT_SEEDS, RUN_KEEPERS, RUN_KEEPER_IDS, RUN_MAX_DAYS,
  RUN_NIGHT_MODIFIERS, RUN_RULE_SPECS,
} from '../game/rules';
import type { CardPlayMode, KeeperId, RunRuleId, Snapshot } from '../game/runTypes';
import type { EnemyKind } from '../game/types';
import type { BestRuns } from '../storage';
import { BerryIcon, EnemyGlyph, FireIcon, JournalIcon, PauseIcon, PlayIcon, ResetCameraIcon,
  RunRuleIcon, SoundOffIcon, SoundOnIcon, KeeperPortrait, LinkIcon } from './icons';
import { PlanningDock } from './PlanningDock';
import { AfterNight, Menu, Sheet } from './GameSheets';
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
  onTrade: () => void;
  onPickRunRule: (ruleId: RunRuleId) => void;
  onSelectCard: (uid: string) => void;
  onSetPlayMode: (mode: CardPlayMode) => void;
  onBuyExtraPlay: () => void;
  onToggleArmLantern: () => void;
  onSelectPath: (index: number | null, redraw?: boolean) => void;
  onTowerMode: (mode: 'move' | 'priority' | null) => void;
  onBuyTile: () => void;
  onRingBell: () => void;
  onContinueDawn: () => void;
  onPickDraft: (index: number) => void;
  onSkipDraft: () => void;
  onStartEndless: () => void;
  onCancelLanternMove: () => void;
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
  onPlaySeed: (seed: number) => void;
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

function SoundButton({ snap, onToggleMute }: GameHudProps) {
  const label = snap.muted ? 'Unmute audio' : 'Mute audio';
  return (
    <button className="ui-stationery-icon-btn" onClick={onToggleMute} title={label} aria-label={label}>
      {snap.muted ? <SoundOffIcon /> : <SoundOnIcon />}
    </button>
  );
}

function Title(props: GameHudProps) {
  const { selectedSeed, selectedKeeper, onSelectSeed, onSelectKeeper, dailySeed, dailyLabel, bestRuns, canResume } = props;
  const [page, setPage] = useState<'book' | 'seed' | 'replace' | null>(null);
  const [custom, setCustom] = useState('');
  const [pendingSeed, setPendingSeed] = useState<number | undefined>();
  const maps = RUN_DEFAULT_SEEDS;
  const index = maps.findIndex(entry => entry.seed === selectedSeed);
  const cycleMap = (direction: number) => {
    const offset = index < 0 ? (direction > 0 ? -1 : 0) : index;
    onSelectSeed(maps[(offset + direction + maps.length) % maps.length].seed);
  };
  const play = (seed?: number) => {
    if (canResume) {
      setPendingSeed(seed);
      setPage('replace');
    } else if (seed !== undefined) props.onPlaySeed(seed);
    else props.onPlay();
  };
  const currentMap = index >= 0 ? maps[index] : null;
  const label = selectedSeed === null ? 'Random map' : currentMap?.label ?? 'Custom map';
  const note = currentMap?.note ?? (selectedSeed === null ? 'Discover a new woodland.' : 'Seed ' + selectedSeed);
  const keeper = RUN_KEEPERS[selectedKeeper];
  const dailyBest = bestRuns.dailyBestDay[dailyLabel] ?? 0;

  return (
    <div className="hud-title-overlay">
      <div className="hud-title-top-left">
        <button className="ui-stationery-icon-btn hud-book-link" onClick={() => setPage('book')} aria-label="Stamp book">
          <JournalIcon size={22} /><span>Stamp book</span>
        </button>
        {bestRuns.bestDay > 0 && (
          <span className="hud-best-chip" title={`Best day reached: D${bestRuns.bestDay}${bestRuns.bestFireHp > 0 ? ` · Best win HP: ${bestRuns.bestFireHp}` : ''}`}>
            Best D{bestRuns.bestDay}
            {bestRuns.totalWins > 0 && ` · ${bestRuns.totalWins} ${bestRuns.totalWins === 1 ? 'win' : 'wins'}`}
          </span>
        )}
      </div>
      <div className="hud-title-sound"><SoundButton {...props} /></div>
      <header className="hud-title-crest ui-wash-cluster">
        <h1>{GAME_TITLE}</h1>
        <span className="hud-briar-rule" aria-hidden="true" />
        <p className="hud-title-tagline">{GAME_TAGLINE}</p>
      </header>

      <div className="hud-title-footer">
        <div className="hud-title-bar parchment-panel">
          <section className="hud-keeper-row" aria-label="Choose a Keeper">
            {RUN_KEEPER_IDS.map(id => (
              <button key={id} aria-pressed={id === selectedKeeper}
                className={'hud-keeper-medallion' + (id === selectedKeeper ? ' is-selected' : '')}
                style={{ '--keeper-accent': RUN_KEEPERS[id].accent } as React.CSSProperties}
                title={RUN_KEEPERS[id].shortDesc} onClick={() => onSelectKeeper(id)}>
                <KeeperPortrait species={id} active={id === selectedKeeper} size={46} />
                <span className="hud-keeper-medallion-name">{RUN_KEEPERS[id].name}</span>
              </button>
            ))}
          </section>
          <div className="hud-map-control">
            <div className="hud-map-picker" role="group" aria-label="Choose map">
              <button className="hud-map-arrow" aria-label="Previous map" onClick={() => cycleMap(-1)}>‹</button>
              <span className="hud-map-name" aria-live="polite">{label}</span>
              <button className="hud-map-arrow" aria-label="Next map" onClick={() => cycleMap(1)}>›</button>
            </div>
            <span className="hud-map-note">{note}</span>
            <div className="hud-map-links">
              <button className="hud-map-random" aria-pressed={selectedSeed === null}
                onClick={() => onSelectSeed(selectedSeed === null ? maps[0].seed : null)}>Random</button>
              <button
                className="hud-map-daily"
                onClick={() => play(dailySeed)}
                title={`Daily map (${dailyLabel}) · Seed ${dailySeed}${dailyBest > 0 ? ` · Best D${dailyBest}` : ''}`}
              >
                Daily · {dailyLabel.slice(5)}
              </button>
              <button onClick={() => setPage('seed')}>Seed</button>
            </div>
          </div>
          <div className="hud-title-actions">
            {canResume && <button className="storybook-btn storybook-btn--bell hud-btn-resume" onClick={props.onResume}>
              Resume <small>{props.resumeLabel}</small>
            </button>}
            <button className={'storybook-btn hud-btn-play ' + (canResume ? 'hud-btn-slip' : 'storybook-btn--bell')} onClick={() => play()}>
              {canResume ? 'New run' : 'Play'}
            </button>
            {props.onExit && <button className="storybook-btn hud-btn-slip" onClick={props.onExit}>Back</button>}
          </div>
        </div>
        <p className="hud-title-perk ui-wash-cluster" aria-live="polite">
          <strong>{keeper.name} · {keeper.tagline}</strong> {keeper.titleHint}
        </p>
      </div>

      {page === 'book' && (
        <Sheet title="Stamp book" close={() => setPage(null)}>
          <p>Win all {RUN_MAX_DAYS} nights with each Keeper to earn a stamp.</p>
          <table className="hud-stamps">
            <thead><tr><th scope="col">Map</th>{RUN_KEEPER_IDS.map(id => (
              <th key={id} scope="col"><KeeperPortrait species={id} size={30} /><span className="sr-only">{RUN_KEEPERS[id].name}</span></th>
            ))}</tr></thead>
            <tbody>{maps.map(map => <tr key={map.seed}>
              <th scope="row"><button onClick={() => { onSelectSeed(map.seed); setPage(null); }}>{map.label}</button></th>
              {RUN_KEEPER_IDS.map(id => {
                const count = props.wins[map.seed + ':' + id] ?? 0;
                return <td key={id} title={RUN_KEEPERS[id].name + ' · ' + count + (count === 1 ? ' win' : ' wins')}>
                  {count ? <span className="hud-win-mark">{count}</span> : '–'}
                </td>;
              })}
            </tr>)}</tbody>
          </table>
          <button className="storybook-btn hud-btn-slip" onClick={() => setPage(null)}>Back</button>
        </Sheet>
      )}
      {page === 'seed' && (
        <Sheet title="Play a shared map" close={() => setPage(null)}>
          <p>Enter a seed number to play the same map as a friend.</p>
          <form className="hud-seed" onSubmit={e => { e.preventDefault(); play(Number(custom)); }}>
            <label>Map seed
              <input required type="number" min="0" max="4294967295" step="1" inputMode="numeric"
                value={custom} onChange={e => setCustom(e.target.value)} />
            </label>
            <div className="hud-sheet-actions">
              <button type="button" className="storybook-btn hud-btn-slip" onClick={() => setPage(null)}>Back</button>
              <button type="submit" className="storybook-btn storybook-btn--bell hud-btn-play">Play as {keeper.name}</button>
            </div>
          </form>
        </Sheet>
      )}
      {page === 'replace' && (
        <Sheet title="Replace your saved run?" close={() => setPage(null)}>
          <p>Starting a new run will erase your save: {props.resumeLabel}.</p>
          <div className="hud-sheet-actions">
            <button className="storybook-btn hud-btn-slip" onClick={() => setPage(null)}>Keep save</button>
            <button className="storybook-btn storybook-btn--bell hud-btn-play"
              onClick={() => pendingSeed === undefined ? props.onPlay() : props.onPlaySeed(pendingSeed)}>Start new run</button>
          </div>
        </Sheet>
      )}
    </div>
  );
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

function BossArcChip({ snap }: { snap: Snapshot }) {
  const [open, setOpen] = useState(false);
  const arc = RUN_BOSS_ARCS[snap.bossArc];
  return (
    <div className="hud-arc-wrap">
      <button
        className="hud-arc-chip"
        style={{ '--arc-accent': arc.accent } as React.CSSProperties}
        aria-expanded={open}
        title={`${arc.name}: D5 ${arc.day5.title} · D9 ${arc.day9.title}`}
        onClick={() => setOpen(v => !v)}
      >
        {arc.name}
      </button>
      {open && (
        <div className="hud-arc-popover parchment-panel" role="tooltip">
          <strong>{arc.name}</strong>
          <div className="hud-arc-row">
            <span className="hud-micro-pill is-target">D5</span>
            <span>{arc.day5.title}</span>
          </div>
          <div className="hud-arc-row">
            <span className="hud-micro-pill is-target">D9</span>
            <span>{arc.day9.title}</span>
          </div>
          <button className="hud-text" onClick={() => setOpen(false)}>Close</button>
        </div>
      )}
    </div>
  );
}

function Forecast({ snap }: GameHudProps) {
  const [expanded, setExpanded] = useState(false);
  const mod = snap.nightModifier && RUN_NIGHT_MODIFIERS[snap.nightModifier];
  const plan = snap.wavePlan;
  const entries = (Object.keys(ENEMY_NAMES) as EnemyKind[]).map(kind => ({
    kind, count: plan.groups.reduce((sum, group) => sum + (group.enemyCounts[kind] ?? 0), 0),
  })).filter(entry => entry.count > 0);
  return (
    <div className="hud-forecast ui-wash-cluster">
      <div className="hud-forecast-top-row">
        <button aria-expanded={expanded} className="hud-forecast-label" onClick={() => setExpanded(!expanded)}>
          <span className="hud-forecast-title">{plan.nightTitle}</span>
          <span className="hud-enemies">{entries.map(({ kind, count }) =>
            <span key={kind} title={ENEMY_NAMES[kind]}>
              <EnemyGlyph kind={kind} size={26} label={ENEMY_SPECS[kind].name} />{count}
            </span>
          )}</span>
          <span aria-hidden="true">{expanded ? '▴' : '▾'}</span>
        </button>
        {!snap.isEndless && <BossArcChip snap={snap} />}
      </div>
      {snap.bossPath !== null && <strong className="hud-danger">Boss takes Path {snap.bossPath}</strong>}
      {mod && <button className="hud-mod-note" onClick={() => setExpanded(!expanded)}>{mod.name} · {mod.shortDesc}</button>}
      {expanded && (
        <div className="hud-forecast-details parchment-panel">
          {entries.map(({ kind }) => <p key={kind}>{ENEMY_NAMES[kind]}</p>)}
          <button className="hud-text" onClick={() => setExpanded(false)}>Close</button>
        </div>
      )}
    </div>
  );
}

function NightStrip({ snap, onTogglePause, onToggleSpeed }: GameHudProps) {
  const label = snap.isPaused ? 'Resume' : 'Pause';
  return (
    <div className="hud-bottom-zone">
      <div className="hud-night-bar parchment-panel">
        <div className="hud-night-meta">
          <div className="hud-night-title-row">
            <span className="hud-night-title">{snap.wavePlan.nightTitle}</span>
            <span className="hud-night-count ui-tnum">{snap.isPaused ? 'Paused' : snap.enemiesRemaining + ' left'}</span>
          </div>
          <progress aria-label="Raiders stopped" value={Math.max(0, snap.enemiesTotal - snap.enemiesRemaining)} max={Math.max(1, snap.enemiesTotal)} />
        </div>
        <div className="hud-night-controls">
          <button className="ui-stationery-icon-btn" aria-label={label} title={label + ' (Space)'} onClick={onTogglePause}>
            {snap.isPaused ? <PlayIcon /> : <PauseIcon />}
          </button>
          <button className="ui-stationery-icon-btn hud-ctrl-text" title="Toggle speed (1 or 2)" onClick={onToggleSpeed}>{snap.speedPreference}×</button>
        </div>
      </div>
    </div>
  );
}

export function GameHud(props: GameHudProps) {
  const [menu, setMenu] = useState(false);
  const [viewingRuleBoard, setViewingRuleBoard] = useState(false);
  const [ruleOpen, setRuleOpen] = useState(false);
  const { snap } = props;
  const night = snap.phase === 'NIGHT_PHASE';
  const day = snap.phase === 'DAY_PHASE';
  const final = !snap.isEndless && snap.day === snap.maxDays;
  const pickingRule = day && snap.runRuleChoices.length > 0;
  const activeRuleSpec = snap.runRule ? RUN_RULE_SPECS[snap.runRule] : null;
  const bossArc = RUN_BOSS_ARCS[snap.bossArc];
  const openMenu = (open: boolean) => {
    setMenu(open);
    props.onMenuChange(open);
  };
  const dayLabel = snap.isEndless
    ? `Endless · ${day ? 'Day' : 'Night'} ${snap.day}`
    : final ? 'Final night'
      : `${day ? 'Day' : 'Night'} ${snap.day} / ${snap.maxDays}`;

  return (
    <div className={'hud-hud-layer' + (night ? ' is-night' : '')}>
      {snap.phase === 'TITLE' ? <Title {...props} /> : day || night ? (
        <>
          <header className="hud-top-bar">
            <div className="hud-stats-strip ui-wash-cluster ui-tnum">
              <span className="hud-stat hud-stat-day">{dayLabel}</span>
              <span className="hud-stat" title="Fire health"><FireIcon /><span className="sr-only">Health </span>{snap.fireHp}/{snap.fireMaxHp}</span>
              <span className="hud-stat" title="Berries (+ expected at Dawn)">
                <BerryIcon /><span className="sr-only">Berries </span>{snap.berries}
                {day && !final && <span className="hud-stat-income">+{snap.estimatedIncome}</span>}
              </span>
              {activeRuleSpec && snap.runRule && (
                <div className="hud-rule-wrap">
                  <button
                    className="hud-rule-chip"
                    style={{ '--rule-accent': activeRuleSpec.accent } as React.CSSProperties}
                    aria-expanded={ruleOpen}
                    title={activeRuleSpec.shortDesc}
                    onClick={() => setRuleOpen(v => !v)}
                  >
                    <RunRuleIcon ruleId={snap.runRule} size={15} />
                    <span>{activeRuleSpec.name.replace(/^The /, '')}</span>
                  </button>
                  {ruleOpen && (
                    <div className="hud-rule-popover parchment-panel" role="tooltip">
                      <div className="hud-rule-popover-head">
                        <RunRuleIcon ruleId={snap.runRule} size={18} />
                        <strong>{activeRuleSpec.name}</strong>
                      </div>
                      <div className="hud-rule-pills">
                        {activeRuleSpec.pills.map(pill => (
                          <span key={pill} className="hud-micro-pill is-rule">{pill}</span>
                        ))}
                      </div>
                      <p>{activeRuleSpec.shortDesc}</p>
                      <button className="hud-text" onClick={() => setRuleOpen(false)}>Close</button>
                    </div>
                  )}
                </div>
              )}
              {day && <button className="hud-loops" onClick={props.onToggleNetwork} aria-pressed={props.networkVisible}
                title="Show light links (hold N)" aria-label={'Show light links (' + snap.loopCount + (snap.loopCount === 1 ? ' loop)' : ' loops)')}>
                <LinkIcon /><span>Loops </span>{snap.loopCount}
              </button>}
              {snap.putOutLanternCount > 0 && <span className="hud-stat hud-stat-warn">{snap.putOutLanternCount} out</span>}
            </div>
            {day && <Forecast {...props} />}
            <div className="hud-top-right ui-wash-cluster ui-wash-cluster--right">
              <button className="ui-stationery-icon-btn" onClick={props.onResetCamera} title="Reset camera" aria-label="Reset camera">
                <ResetCameraIcon size={18} />
              </button>
              <SoundButton {...props} />
              <button className="ui-stationery-icon-btn hud-menu-btn" onClick={() => openMenu(true)} aria-haspopup="dialog">
                <KeeperPortrait species={snap.keeperId} size={27} /> Menu
              </button>
            </div>
          </header>
          {day ? (
            pickingRule && !viewingRuleBoard ? (
              <Sheet
                title="Choose this run’s rule"
                subtitle={`Day 1 · ${RUN_KEEPERS[snap.keeperId].name}`}
                className="has-draft hud-rule-sheet"
                close={() => setViewingRuleBoard(true)}
              >
                <div className="hud-boss-arc-strip" style={{ '--arc-accent': bossArc.accent } as React.CSSProperties}>
                  <span className="hud-boss-arc-name">{bossArc.name}</span>
                  <span className="hud-micro-pill is-target">D5 · {bossArc.day5.title}</span>
                  <span className="hud-micro-pill is-target">D9 · {bossArc.day9.title}</span>
                </div>
                <div className="hud-rule-grid">
                  {snap.runRuleChoices.map(ruleId => {
                    const spec = RUN_RULE_SPECS[ruleId];
                    return (
                      <button
                        key={ruleId}
                        className="ui-tile-card hud-rule-card"
                        style={{ '--rule-accent': spec.accent } as React.CSSProperties}
                        onClick={() => {
                          setViewingRuleBoard(false);
                          props.onPickRunRule(ruleId);
                        }}
                      >
                        <span className="hud-rule-card-bar" aria-hidden="true" />
                        <div className="hud-rule-card-head">
                          <span className="hud-rule-icon-badge">
                            <RunRuleIcon ruleId={ruleId} size={22} />
                          </span>
                          <div>
                            <span className="ui-card-name-ribbon hud-rule-card-title">{spec.name}</span>
                            <span className="hud-rule-tagline">{spec.tagline}</span>
                          </div>
                        </div>
                        <div className="hud-rule-pills">
                          {spec.pills.map(pill => (
                            <span key={pill} className="hud-micro-pill is-rule">{pill}</span>
                          ))}
                        </div>
                        <span className="hud-draft-desc">{spec.shortDesc}</span>
                      </button>
                    );
                  })}
                </div>
                <div className="hud-sheet-actions">
                  <button className="storybook-btn hud-btn-slip" onClick={() => setViewingRuleBoard(true)}>View map first</button>
                </div>
              </Sheet>
            ) : pickingRule && viewingRuleBoard ? (
              <div className="hud-inspect-bar parchment-panel">
                <span>Inspect the woodland, then pick your opening rule.</span>
                <button className="storybook-btn storybook-btn--bell hud-btn-play" onClick={() => setViewingRuleBoard(false)}>Choose rule</button>
              </div>
            ) : (
              <PlanningDock key={snap.day} {...props} />
            )
          ) : <NightStrip {...props} />}
          {menu && <Menu {...props} close={() => openMenu(false)} />}
        </>
      ) : <AfterNight key={snap.phase} {...props} />}
    </div>
  );
}

export default GameHud;
