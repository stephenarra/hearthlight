import React, { useState } from 'react';
import { GAME_TAGLINE, GAME_TITLE, MAPS, MODIFIERS, MODIFIERS_IN_PLAY, RUN_MAX_DAYS, getUnlocks, nextUnlock, type Modifier } from '../game/rules';
import { mapName } from './postcard';
import type { GameHudProps } from './GameHud';
import { Guide, Sheet } from './GameSheets';
import { JournalIcon, PlayIcon, SoundOffIcon, SoundOnIcon } from './icons';

export function SoundButton({ snap, onToggleMute }: GameHudProps) {
  const label = snap.muted ? 'Unmute' : 'Mute';
  return <button className="ui-stationery-icon-btn sound-toggle" onClick={onToggleMute} title={label} aria-label={label}>
    {snap.muted ? <SoundOffIcon size={22} /> : <SoundOnIcon size={22} />}
  </button>;
}

/** One sheet picks the map and modifier. Picks are kept at once, so the title always shows what Play starts. */
function MapPicker(props: GameHudProps & { close: () => void }) {
  const { choice, onChoose, wins, canResume, close } = props;
  const unlocks = getUnlocks(props.bestRuns);
  const locked = nextUnlock(unlocks);
  const ownSeed = choice.seed !== null && !MAPS.some(m => m.seed === choice.seed);
  const [seedText, setSeedText] = useState(ownSeed ? String(choice.seed) : '');
  const pickMap = (seed: number | null) => { setSeedText(''); onChoose({ ...choice, seed }); };
  const typeSeed = (text: string) => {
    setSeedText(text);
    const seed = Number(text);
    if (text && Number.isInteger(seed) && seed >= 0 && seed <= 0xffffffff) onChoose({ ...choice, seed });
  };
  const modifiers: { value: Modifier | null; name: string; text: string }[] = [
    { value: null, name: 'None', text: 'Normal rules.' },
    ...MODIFIERS_IN_PLAY.map(m => ({ value: m, ...MODIFIERS[m] })),
  ];
  return (
    <Sheet title={canResume || unlocks.modifiers ? 'New game' : 'Choose a map'} close={close} className="map-picker">
      <form onSubmit={e => { e.preventDefault(); props.onPlay(); }}>
        {canResume && <p className="hud-danger">This erases your saved game ({props.resumeLabel}).</p>}
        <section aria-label="Map">
          {unlocks.modifiers && <h3 className="section-label">Map</h3>}
          <div className="pick-maps">
            {MAPS.map(map => {
              const count = wins[map.seed] ?? 0;
              const won = `${count} ${count === 1 ? 'win' : 'wins'}`;
              return <button type="button" key={map.seed} className="pick" aria-pressed={choice.seed === map.seed} onClick={() => pickMap(map.seed)}>
                <strong>{map.label}</strong>
                <small>{map.note}</small>
                {count > 0 && <span className="hud-win-mark" title={won} aria-label={won}>{count}</span>}
              </button>;
            })}
          </div>
          {unlocks.custom && <details className="hud-details" open={choice.seed === null || ownSeed || undefined}>
            <summary>More maps</summary>
            <div className="pick-maps">
              <button type="button" className="pick" aria-pressed={choice.seed === null} onClick={() => pickMap(null)}>
                <strong>Random</strong>
                <small>A new map each time.</small>
              </button>
              <label className={'pick' + (ownSeed ? ' is-picked' : '')}>
                <strong>Seed</strong>
                <input name="seed" type="number" min="0" max="4294967295" step="1" inputMode="numeric" placeholder="Type a number"
                  value={seedText} onChange={e => typeSeed(e.target.value)} />
              </label>
            </div>
          </details>}
        </section>
        {unlocks.modifiers && <section aria-label="Extra rule">
          <h3 className="section-label">Extra rule</h3>
          <div className="pick-modifiers">
            {modifiers.map(m => <button type="button" key={m.name} className="pick" aria-pressed={choice.modifier === m.value}
              onClick={() => onChoose({ ...choice, modifier: m.value })}>
              <strong>{m.name}</strong>
              <small>{m.text}</small>
            </button>)}
          </div>
        </section>}
        {locked && <p className="pick-locked">{locked}</p>}
        <div className="hud-sheet-actions">
          <button type="button" className="storybook-btn" onClick={close}>Back</button>
          <button type="submit" className="storybook-btn storybook-btn--bell hud-btn-play"><PlayIcon size={18} /> Play</button>
        </div>
      </form>
    </Sheet>
  );
}

export function Title(props: GameHudProps) {
  const { choice, dailyLabel, dailyModifier, bestRuns, canResume, wins, onMapPickerOpen } = props;
  const [page, setPageState] = useState<'maps' | 'guide' | 'book' | 'replace' | 'daily' | null>(null);
  const setPage = (next: typeof page) => {
    if ((page === 'maps') !== (next === 'maps')) onMapPickerOpen?.(next === 'maps');
    setPageState(next);
  };
  const unlocks = getUnlocks(bestRuns);
  const dailyBest = bestRuns.dailyBestDay[dailyLabel] ?? 0;
  const close = () => setPage(null);
  const chosen = [
    choice.seed === null ? 'Random map' : MAPS.some(m => m.seed === choice.seed) ? mapName(choice.seed) : `Seed ${choice.seed}`,
    choice.modifier && MODIFIERS[choice.modifier].name,
  ].filter(Boolean).join(' · ');

  return (
    <div className="hud-title-overlay">
      <header className="hud-title-crest">
        <h1>The {GAME_TITLE}</h1>
        <p>{GAME_TAGLINE}</p>
      </header>
      <div className="hud-title-bar paper">
        <div className="title-actions">
          {canResume ? <>
            <button className="storybook-btn storybook-btn--bell hud-btn-play" onClick={props.onResume}>
              <PlayIcon size={20} /> Continue
            </button>
            <small>{props.resumeLabel}</small>
          </> : <>
            <button className="storybook-btn storybook-btn--bell hud-btn-play" onClick={props.onPlay}>
              <PlayIcon size={20} /> Play
            </button>
            {unlocks.maps && <small>{chosen}</small>}
          </>}
          {(canResume || unlocks.maps) && <div className="title-more">
            {canResume
              ? <button className="storybook-btn" onClick={() => setPage(unlocks.maps ? 'maps' : 'replace')}>New game</button>
              : <button className="storybook-btn" onClick={() => setPage('maps')}>{unlocks.modifiers ? 'Change' : 'Change map'}</button>}
            {unlocks.modifiers && <button className="storybook-btn" onClick={() => setPage('daily')}>Daily</button>}
          </div>}
          {props.onExit && <button className="hud-text" onClick={props.onExit}>Back</button>}
        </div>
        {props.tellSharing && <p className="title-share">
          {props.sharing ? 'Shares anonymous play data.' : 'Play data is off.'}{' '}
          <button className="hud-text" onClick={() => props.onShare?.(!props.sharing)}>{props.sharing ? 'Turn off' : 'Turn on'}</button>
        </p>}
      </div>
      <nav className="title-tools" aria-label="Game options">
        {unlocks.maps && (
          <button className="paper-tab" onClick={() => setPage('book')}>
            <JournalIcon size={22} /> Stamp book
          </button>
        )}
        <div className="paper-tab">
          <button onClick={() => setPage('guide')}>How to play</button>
          <SoundButton {...props} />
        </div>
      </nav>
      {page === 'maps' && <MapPicker {...props} close={close} />}
      {page === 'daily' && <Sheet title="Daily" subtitle={dailyLabel} close={close}>
        <p>One map a day, the same for everyone.</p>
        <p>{dailyModifier ? <><strong>{MODIFIERS[dailyModifier].name}.</strong> {MODIFIERS[dailyModifier].text}</> : 'Normal rules today.'}</p>
        {dailyBest > 0 && <p>Your best today: Night {dailyBest}.</p>}
        {canResume && <p className="hud-danger">This erases your saved game ({props.resumeLabel}).</p>}
        <div className="hud-sheet-actions">
          <button className="storybook-btn" onClick={close}>Back</button>
          <button className="storybook-btn storybook-btn--bell hud-btn-play" onClick={props.onDaily}><PlayIcon size={18} /> Play</button>
        </div>
      </Sheet>}
      {page === 'guide' && <Sheet title="How to play" close={close}>
        <Guide modifiers={unlocks.modifiers} />
        <div className="hud-sheet-actions"><button className="storybook-btn storybook-btn--bell" onClick={close}>Got it</button></div>
      </Sheet>}
      {page === 'book' && (
        <Sheet title="Stamp book" close={close} className="stamp-sheet">
          {bestRuns.bestDay > 0 && <p>Best night {bestRuns.bestDay} · {bestRuns.totalWins} {bestRuns.totalWins === 1 ? 'win' : 'wins'}
            {bestRuns.totalWins > 0 && ' · Best Fire ' + bestRuns.bestFireHp}</p>}
          <p>Beat {RUN_MAX_DAYS} nights to earn a stamp.</p>
          <table className="hud-stamps">
            <thead><tr><th scope="col">Map</th><th scope="col">Wins</th></tr></thead>
            <tbody>{MAPS.map(map => {
              const count = wins[map.seed] ?? 0;
              return <tr key={map.seed}>
                <th scope="row">{map.label}</th>
                <td>{count ? <span className="hud-win-mark">{count}</span> : '–'}</td>
              </tr>;
            })}</tbody>
          </table>
          <div className="hud-sheet-actions"><button className="storybook-btn" onClick={close}>Back</button></div>
        </Sheet>
      )}
      {page === 'replace' && (
        <Sheet title="Start a new game?" close={close}>
          <p>This erases your saved game ({props.resumeLabel}).</p>
          <div className="hud-sheet-actions">
            <button className="storybook-btn" onClick={close}>Cancel</button>
            <button className="storybook-btn storybook-btn--bell" onClick={props.onPlay}>Start over</button>
          </div>
        </Sheet>
      )}
    </div>
  );
}
