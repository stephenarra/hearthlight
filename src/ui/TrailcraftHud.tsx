import React, { useState } from 'react';
import { ENEMY_SPECS } from '../game/constants';
import {
  TRAIL_DEFAULT_SEEDS, TRAIL_KEEPERS, TRAIL_KEEPER_IDS, TRAIL_MAX_DAYS, TRAIL_NIGHT_MODIFIERS,
} from '../game/trailRules';
import type { TrailKeeperId, TrailSnapshot } from '../game/trailTypes';
import type { EnemyKind } from '../game/types';
import { BerryIcon, EnemyGlyph, HearthIcon, JournalIcon, PauseIcon, PlayIcon, ResetCameraIcon,
  SoundOffIcon, SoundOnIcon, SquadPortrait, TetherIcon } from './icons';
import { PlanningDock } from './TrailcraftPlanning';
import { AfterNight, Menu, Sheet } from './TrailcraftSheets';
import './TrailcraftHud.css';

export interface TrailcraftHudProps {
  snap: TrailSnapshot;
  selectedSeed: number | null;
  selectedKeeper: TrailKeeperId;
  onSelectSeed: (seed: number | null) => void;
  onSelectKeeper: (keeperId: TrailKeeperId) => void;
  onPlay: () => void;
  onExit?: () => void;
  onPocket: () => void;
  onSkip: () => void;
  onTrade: () => void;
  onSelectTrail: (index: number | null, redraw?: boolean) => void;
  onTowerMode: (mode: 'move' | 'priority' | null) => void;
  onBuyTile: () => void;
  onRingBell: () => void;
  onContinueDawn: () => void;
  onPickDraft: (index: number) => void;
  onSkipDraft: () => void;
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

const MAP_NOTES: Record<string, string> = {
  'Winding Creek': 'First walk · Follow the creek to the mill',
  'S-Bend Creek': 'Winding banks · Watch the crossings',
  'North Valley': 'Rich harvest · Plan your first defense',
  'Forked Delta': 'Split rivers · Light the Sunken Bell',
  'Highland Ridge': 'High ground · Claim the ridges',
  'Corner Refuge': 'Tricky · Tight space by the creek',
  'Twin Bridges': 'River crossing · Defend both banks',
  'Open Clearing': 'Gentle · Plenty of room to build',
};

const KEEPER_PLANS: Record<TrailKeeperId, string> = {
  badger: 'Tough Lanterns that burst and stun raiders when put out. Starts with Barricade.',
  hare: 'Longer light links and 1 free Lantern move each day. Starts with Watchfire.',
  otter: 'Bridges hurt raiders, and creekside Patches earn extra berries. Starts with Lantern Bridge.',
  squirrel: 'Acorn Towers reach farther and hit harder on high ground. Starts with Lookout Tower.',
};

function SoundButton({ snap, onToggleMute }: TrailcraftHudProps) {
  const label = snap.muted ? 'Unmute audio' : 'Mute audio';
  return (
    <button className="hl-stationery-icon-btn" onClick={onToggleMute} title={label} aria-label={label}>
      {snap.muted ? <SoundOffIcon /> : <SoundOnIcon />}
    </button>
  );
}

function Title(props: TrailcraftHudProps) {
  const { selectedSeed, selectedKeeper, onSelectSeed, onSelectKeeper, dailySeed, canResume } = props;
  const [page, setPage] = useState<'book' | 'seed' | 'replace' | null>(null);
  const [custom, setCustom] = useState('');
  const [pendingSeed, setPendingSeed] = useState<number | undefined>();
  const maps = TRAIL_DEFAULT_SEEDS;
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
  const label = selectedSeed === null ? 'Random map' : maps[index]?.label ?? 'Custom map';
  const note = MAP_NOTES[label] ?? (selectedSeed === null ? 'Discover a new woodland' : 'Seed ' + selectedSeed);
  const keeper = TRAIL_KEEPERS[selectedKeeper];

  return (
    <div className="tc-title-overlay">
      <button className="hl-stationery-icon-btn tc-book-link" onClick={() => setPage('book')} aria-label="Stamp book">
        <JournalIcon size={22} /><span>Stamp book</span>
      </button>
      <div className="tc-title-sound"><SoundButton {...props} /></div>
      <header className="tc-title-crest hl-wash-cluster">
        <span className="tc-title-eyebrow">Hearthlight</span>
        <h1>Trailcraft</h1>
        <span className="tc-briar-rule" aria-hidden="true" />
        <p className="tc-title-tagline">Shape the paths raiders follow. Keep the Hearth lit for {TRAIL_MAX_DAYS} nights.</p>
      </header>

      <div className="tc-title-footer">
        <div className="tc-title-bar parchment-panel">
          <section className="tc-keeper-row" aria-label="Choose a Keeper">
            {TRAIL_KEEPER_IDS.map(id => (
              <button key={id} aria-pressed={id === selectedKeeper}
                className={'tc-keeper-medallion' + (id === selectedKeeper ? ' is-selected' : '')}
                style={{ '--keeper-accent': TRAIL_KEEPERS[id].accent } as React.CSSProperties}
                title={TRAIL_KEEPERS[id].shortDesc} onClick={() => onSelectKeeper(id)}>
                <SquadPortrait species={id} active={id === selectedKeeper} size={46} />
                <span className="tc-keeper-medallion-name">{TRAIL_KEEPERS[id].name}</span>
              </button>
            ))}
          </section>
          <div className="tc-map-control">
            <div className="tc-map-picker" role="group" aria-label="Choose map">
              <button className="tc-map-arrow" aria-label="Previous map" onClick={() => cycleMap(-1)}>‹</button>
              <span className="tc-map-name" aria-live="polite">{label}</span>
              <button className="tc-map-arrow" aria-label="Next map" onClick={() => cycleMap(1)}>›</button>
            </div>
            <span className="tc-map-note">{note}</span>
            <div className="tc-map-links">
              <button className="tc-map-random" aria-pressed={selectedSeed === null}
                onClick={() => onSelectSeed(selectedSeed === null ? maps[0].seed : null)}>Random</button>
              <button onClick={() => play(dailySeed)} title={'Play seed ' + dailySeed}>Daily map</button>
              <button onClick={() => setPage('seed')}>Enter seed</button>
            </div>
          </div>
          <div className="tc-title-actions">
            {canResume && <button className="storybook-btn storybook-btn--bell tc-btn-resume" onClick={props.onResume}>
              Resume <small>{props.resumeLabel}</small>
            </button>}
            <button className={'storybook-btn tc-btn-play ' + (canResume ? 'tc-btn-slip' : 'storybook-btn--bell')} onClick={() => play()}>
              {canResume ? 'New run' : 'Play'}
            </button>
            {props.onExit && <button className="storybook-btn tc-btn-slip" onClick={props.onExit}>Back</button>}
          </div>
        </div>
        <p className="tc-title-perk hl-wash-cluster" aria-live="polite">
          <strong>{keeper.name} · {keeper.tagline}</strong> {KEEPER_PLANS[selectedKeeper]}
        </p>
      </div>

      {page === 'book' && (
        <Sheet title="Stamp book" close={() => setPage(null)}>
          <p>Win all {TRAIL_MAX_DAYS} nights with each Keeper to earn a stamp.</p>
          <table className="tc-stamps">
            <thead><tr><th scope="col">Map</th>{TRAIL_KEEPER_IDS.map(id => (
              <th key={id} scope="col"><SquadPortrait species={id} size={30} /><span className="sr-only">{TRAIL_KEEPERS[id].name}</span></th>
            ))}</tr></thead>
            <tbody>{maps.map(map => <tr key={map.seed}>
              <th scope="row"><button onClick={() => { onSelectSeed(map.seed); setPage(null); }}>{map.label}</button></th>
              {TRAIL_KEEPER_IDS.map(id => {
                const count = props.wins[map.seed + ':' + id] ?? 0;
                return <td key={id} title={TRAIL_KEEPERS[id].name + ' · ' + count + (count === 1 ? ' win' : ' wins')}>
                  {count ? <span className="tc-win-mark">{count}</span> : '–'}
                </td>;
              })}
            </tr>)}</tbody>
          </table>
          <button className="storybook-btn tc-btn-slip" onClick={() => setPage(null)}>Back</button>
        </Sheet>
      )}
      {page === 'seed' && (
        <Sheet title="Play a shared map" close={() => setPage(null)}>
          <p>Enter a seed number to play the same map as a friend.</p>
          <form className="tc-seed" onSubmit={e => { e.preventDefault(); play(Number(custom)); }}>
            <label>Map seed
              <input required type="number" min="0" max="4294967295" step="1" inputMode="numeric"
                value={custom} onChange={e => setCustom(e.target.value)} />
            </label>
            <div className="tc-sheet-actions">
              <button type="button" className="storybook-btn tc-btn-slip" onClick={() => setPage(null)}>Back</button>
              <button type="submit" className="storybook-btn storybook-btn--bell tc-btn-play">Play as {keeper.name}</button>
            </div>
          </form>
        </Sheet>
      )}
      {page === 'replace' && (
        <Sheet title="Replace your saved run?" close={() => setPage(null)}>
          <p>Starting a new run will erase your save: {props.resumeLabel}.</p>
          <div className="tc-sheet-actions">
            <button className="storybook-btn tc-btn-slip" onClick={() => setPage(null)}>Keep save</button>
            <button className="storybook-btn storybook-btn--bell tc-btn-play"
              onClick={() => pendingSeed === undefined ? props.onPlay() : props.onPlaySeed(pendingSeed)}>Start new run</button>
          </div>
        </Sheet>
      )}
    </div>
  );
}

export const ENEMY_NAMES: Record<EnemyKind, string> = {
  weasel: 'Weasels run straight for the Hearth.',
  stoat: 'Stoats stop to put out nearby Lanterns.',
  crow: 'Crows fly over trails to raid Berry Patches, then hit the Hearth if none are left.',
  stoat_boss: 'The Lantern Thief follows the shortest trail and puts out Lanterns.',
  briarback_boss: 'The Pale Stag charges down the shortest trail toward the Hearth.',
};

function Forecast({ snap }: TrailcraftHudProps) {
  const [expanded, setExpanded] = useState(false);
  const mod = snap.nightModifier && TRAIL_NIGHT_MODIFIERS[snap.nightModifier];
  const plan = snap.wavePlan;
  const entries = (Object.keys(ENEMY_NAMES) as EnemyKind[]).map(kind => ({
    kind, count: plan.groups.reduce((sum, group) => sum + (group.enemyCounts[kind] ?? 0), 0),
  })).filter(entry => entry.count > 0);
  return (
    <div className="tc-forecast hl-wash-cluster">
      <button aria-expanded={expanded} className="tc-forecast-label" onClick={() => setExpanded(!expanded)}>
        <span className="tc-forecast-title">{plan.nightTitle}</span>
        <span className="tc-enemies">{entries.map(({ kind, count }) =>
          <span key={kind} title={ENEMY_NAMES[kind]}>
            <EnemyGlyph kind={kind} size={26} label={ENEMY_SPECS[kind].name} />{count}
          </span>
        )}</span>
        <span aria-hidden="true">{expanded ? '▴' : '▾'}</span>
      </button>
      {snap.bossTrail !== null && <strong className="tc-danger">Boss takes Trail {snap.bossTrail}</strong>}
      {mod && <button className="tc-mod-note" onClick={() => setExpanded(!expanded)}>{mod.name} · {mod.shortDesc}</button>}
      {expanded && (
        <div className="tc-forecast-details parchment-panel">
          {entries.map(({ kind }) => <p key={kind}>{ENEMY_NAMES[kind]}</p>)}
          <button className="tc-text" onClick={() => setExpanded(false)}>Close</button>
        </div>
      )}
    </div>
  );
}

function NightStrip({ snap, onTogglePause, onToggleSpeed }: TrailcraftHudProps) {
  const label = snap.isPaused ? 'Resume' : 'Pause';
  return (
    <div className="tc-bottom-zone">
      <div className="tc-night-bar parchment-panel">
        <div className="tc-night-meta">
          <div className="tc-night-title-row">
            <span className="tc-night-title">{snap.wavePlan.nightTitle}</span>
            <span className="tc-night-count hl-tnum">{snap.isPaused ? 'Paused' : snap.enemiesRemaining + ' left'}</span>
          </div>
          <progress aria-label="Raiders stopped" value={Math.max(0, snap.enemiesTotal - snap.enemiesRemaining)} max={Math.max(1, snap.enemiesTotal)} />
        </div>
        <div className="tc-night-controls">
          <button className="hl-stationery-icon-btn" aria-label={label} title={label + ' (Space)'} onClick={onTogglePause}>
            {snap.isPaused ? <PlayIcon /> : <PauseIcon />}
          </button>
          <button className="hl-stationery-icon-btn tc-ctrl-text" title="Toggle speed (1 or 2)" onClick={onToggleSpeed}>{snap.speedPreference}×</button>
        </div>
      </div>
    </div>
  );
}

export function TrailcraftHud(props: TrailcraftHudProps) {
  const [menu, setMenu] = useState(false);
  const { snap } = props;
  const night = snap.phase === 'NIGHT_PHASE';
  const day = snap.phase === 'DAY_PHASE';
  const final = snap.day === snap.maxDays;
  const openMenu = (open: boolean) => {
    setMenu(open);
    props.onMenuChange(open);
  };

  return (
    <div className={'tc-hud-layer' + (night ? ' is-night' : '')}>
      {snap.phase === 'TITLE' ? <Title {...props} /> : day || night ? (
        <>
          <header className="tc-top-bar">
            <div className="tc-stats-strip hl-wash-cluster hl-tnum">
              <span className="tc-stat tc-stat-day">{final ? 'Final night' : (day ? 'Day ' : 'Night ') + snap.day + ' / ' + snap.maxDays}</span>
              <span className="tc-stat" title="Hearth health"><HearthIcon /><span className="sr-only">Health </span>{snap.hearthHp}/{snap.hearthMaxHp}</span>
              <span className="tc-stat" title="Berries (+ expected at Dawn)">
                <BerryIcon /><span className="sr-only">Berries </span>{snap.berries}
                {day && !final && <span className="tc-stat-income">+{snap.estimatedIncome}</span>}
              </span>
              {day && <button className="tc-loops" onClick={props.onToggleNetwork} aria-pressed={props.networkVisible}
                title="Show light links (hold N)" aria-label={'Show light links (' + snap.loopCount + (snap.loopCount === 1 ? ' loop)' : ' loops)')}>
                <TetherIcon /><span>Loops </span>{snap.loopCount}
              </button>}
              {snap.snuffedLanternCount > 0 && <span className="tc-stat tc-stat-warn">{snap.snuffedLanternCount} out</span>}
            </div>
            {day && <Forecast {...props} />}
            <div className="tc-top-right hl-wash-cluster hl-wash-cluster--right">
              <button className="hl-stationery-icon-btn" onClick={props.onResetCamera} title="Reset camera" aria-label="Reset camera">
                <ResetCameraIcon size={18} />
              </button>
              <SoundButton {...props} />
              <button className="hl-stationery-icon-btn tc-menu-btn" onClick={() => openMenu(true)} aria-haspopup="dialog">
                <SquadPortrait species={snap.keeperId} size={27} /> Menu
              </button>
            </div>
          </header>
          {day ? <PlanningDock key={snap.day} {...props} /> : <NightStrip {...props} />}
          {menu && <Menu {...props} close={() => openMenu(false)} />}
        </>
      ) : <AfterNight key={snap.phase} {...props} />}
    </div>
  );
}

export default TrailcraftHud;
