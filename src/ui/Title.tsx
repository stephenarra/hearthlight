import React, { useState } from 'react';
import { GAME_TAGLINE, GAME_TITLE, RUN_DEFAULT_SEEDS, RUN_KEEPERS, RUN_KEEPER_IDS, RUN_MAX_DAYS } from '../game/rules';
import type { GameHudProps } from './GameHud';
import { Guide, Sheet } from './GameSheets';
import { JournalIcon, KeeperPortrait, PlayIcon, SoundOffIcon, SoundOnIcon } from './icons';

export function SoundButton({ snap, onToggleMute }: GameHudProps) {
  const label = snap.muted ? 'Unmute audio' : 'Mute audio';
  return <button className="ui-stationery-icon-btn sound-toggle" onClick={onToggleMute} title={label} aria-label={label}>
    {snap.muted ? <SoundOffIcon size={22} /> : <SoundOnIcon size={22} />}
  </button>;
}

export function Title(props: GameHudProps) {
  const { selectedSeed, selectedKeeper, onSelectSeed, onSelectKeeper, dailySeed, dailyLabel, bestRuns, canResume } = props;
  const [page, setPage] = useState<'guide' | 'book' | 'seed' | 'replace' | null>(null);
  const maps = RUN_DEFAULT_SEEDS;
  const index = maps.findIndex(entry => entry.seed === selectedSeed);
  const cycleMap = (direction: number) => {
    const offset = index < 0 ? (direction > 0 ? -1 : 0) : index;
    onSelectSeed(maps[(offset + direction + maps.length) % maps.length].seed);
  };
  const daily = selectedSeed === dailySeed;
  const dailyBest = bestRuns.dailyBestDay[dailyLabel] ?? 0;
  const label = daily ? 'Daily map' : selectedSeed === null ? 'Random map' : maps[index]?.label ?? 'Shared map';
  const note = daily ? dailyLabel + (dailyBest ? ' · Best day ' + dailyBest : '') :
    maps[index]?.note ?? (selectedSeed === null ? 'A surprise woodland.' : 'Seed ' + selectedSeed);
  const keeper = RUN_KEEPERS[selectedKeeper];
  const close = () => setPage(null);

  return (
    <div className="hud-title-overlay">
      <header className="hud-title-crest">
        <h1>The {GAME_TITLE}</h1>
        <p>{GAME_TAGLINE}</p>
      </header>
      <div className="hud-title-bar paper">
        <section className="title-keepers" aria-label="Choose a Keeper">
          <h2 className="section-label">Keeper</h2>
          <div className="keeper-list">
            {RUN_KEEPER_IDS.map(id => (
              <button key={id} aria-pressed={id === selectedKeeper} title={RUN_KEEPERS[id].shortDesc}
                onClick={() => onSelectKeeper(id)}>
                <KeeperPortrait species={id} active={id === selectedKeeper} size={68} />
                <span>{RUN_KEEPERS[id].name}</span>
              </button>
            ))}
          </div>
          <p aria-live="polite">{keeper.titleHint}</p>
        </section>
        <section className="title-maps" aria-label="Choose a map">
          <h2 className="section-label">Woodland</h2>
          <div className="map-picker">
            <button aria-label="Previous map" onClick={() => cycleMap(-1)}>‹</button>
            <button className="map-name" aria-live="polite" title="Browse all maps" onClick={() => setPage('book')}>{label}</button>
            <button aria-label="Next map" onClick={() => cycleMap(1)}>›</button>
          </div>
          <p>{note}</p>
          <div className="map-links">
            <button aria-pressed={selectedSeed === null} onClick={() => onSelectSeed(null)}>Random</button>
            <button aria-pressed={daily} onClick={() => onSelectSeed(dailySeed)}>Daily</button>
            <button aria-pressed={!daily && selectedSeed !== null && index < 0} onClick={() => setPage('seed')}>Seed</button>
          </div>
        </section>
        <div className="title-actions">
          {canResume && <>
            <button className="storybook-btn storybook-btn--bell hud-btn-play" onClick={props.onResume}>
              <PlayIcon size={20} /> Resume
            </button>
            <small>{props.resumeLabel}</small>
          </>}
          <button className={canResume ? 'hud-text' : 'storybook-btn storybook-btn--bell hud-btn-play'}
            onClick={() => canResume ? setPage('replace') : props.onPlay()}>
            {canResume ? 'Start new run' : <><PlayIcon size={20} /> Start run</>}
          </button>
          {props.onExit && <button className="hud-text" onClick={props.onExit}>Back</button>}
        </div>
      </div>
      <nav className="title-tools" aria-label="Game options">
        <button className="paper-tab" onClick={() => setPage('book')}>
          <JournalIcon size={22} /> Stamp book
        </button>
        <div className="paper-tab">
          <button onClick={() => setPage('guide')}>How to play</button>
          <SoundButton {...props} />
        </div>
      </nav>
      {page === 'guide' && <Sheet title="How to play" close={close}>
        <Guide />
        <div className="hud-sheet-actions"><button className="storybook-btn storybook-btn--bell" onClick={close}>Got it</button></div>
      </Sheet>}
      {page === 'book' && (
        <Sheet title="Stamp book" close={close} className="stamp-sheet">
          {bestRuns.bestDay > 0 && <p>Best day {bestRuns.bestDay} · {bestRuns.totalWins} {bestRuns.totalWins === 1 ? 'win' : 'wins'}
            {bestRuns.totalWins > 0 && ' · Best finish ' + bestRuns.bestFireHp + ' Fire health'}</p>}
          <p>Survive {RUN_MAX_DAYS} nights to earn a stamp. Pick a map to preview it.</p>
          <table className="hud-stamps">
            <thead><tr><th scope="col">Map</th>{RUN_KEEPER_IDS.map(id => (
              <th key={id} scope="col" title={RUN_KEEPERS[id].name}><KeeperPortrait species={id} size={32} /><span className="sr-only">{RUN_KEEPERS[id].name}</span></th>
            ))}</tr></thead>
            <tbody>{maps.map(map => <tr key={map.seed}>
              <th scope="row"><button aria-pressed={selectedSeed === map.seed} onClick={() => { onSelectSeed(map.seed); close(); }}>{map.label}</button></th>
              {RUN_KEEPER_IDS.map(id => {
                const count = props.wins[map.seed + ':' + id] ?? 0;
                return <td key={id} title={RUN_KEEPERS[id].name + ' · ' + count + (count === 1 ? ' win' : ' wins')}>
                  {count ? <span className="hud-win-mark">{count}</span> : '–'}
                </td>;
              })}
            </tr>)}</tbody>
          </table>
          <div className="hud-sheet-actions"><button className="storybook-btn" onClick={close}>Back</button></div>
        </Sheet>
      )}
      {page === 'seed' && (
        <Sheet title="Play a shared map" close={close}>
          <form className="hud-seed" onSubmit={e => {
            e.preventDefault();
            onSelectSeed(Number(new FormData(e.currentTarget).get('seed')));
            close();
          }}>
            <label>Map seed
              <input name="seed" required type="number" min="0" max="4294967295" step="1" inputMode="numeric" />
            </label>
            <div className="hud-sheet-actions">
              <button type="button" className="storybook-btn" onClick={close}>Back</button>
              <button className="storybook-btn storybook-btn--bell">Preview map</button>
            </div>
          </form>
        </Sheet>
      )}
      {page === 'replace' && (
        <Sheet title="Replace your saved run?" close={close}>
          <p>Starting over will erase your progress with {props.resumeLabel}.</p>
          <div className="hud-sheet-actions">
            <button className="storybook-btn" onClick={close}>Keep save</button>
            <button className="storybook-btn storybook-btn--bell" onClick={props.onPlay}>Start new run</button>
          </div>
        </Sheet>
      )}
    </div>
  );
}
