import React, { useId, useLayoutEffect, useRef, useState } from 'react';
import { ENEMY_SPECS } from '../game/constants';
import {
  TRAIL_DEFAULT_SEEDS, TRAIL_KEEPERS, TRAIL_NIGHT_MODIFIERS, TRAIL_RELIC_SPECS, TRAIL_SPECIAL_SPECS,
} from '../game/trailRules';
import type { TrailDawnReport, TrailSnapshot } from '../game/trailTypes';
import { BerryIcon, ResetCameraIcon, SquadPortrait, TileCardArt, TrailRelicArt } from './icons';
import type { TrailcraftHudProps } from './TrailcraftHud';

interface SheetProps {
  title: string;
  subtitle?: string;
  className?: string;
  close: () => void;
  advance?: () => void;
  children: React.ReactNode;
}

export function Sheet({ title, subtitle, className = '', close, advance, children }: SheetProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const id = useId();
  useLayoutEffect(() => {
    const el = dialog.current!;
    el.showModal();
    el.querySelector('h2')?.focus();
    return () => el.close();
  }, []);
  return (
    <dialog className={'tc-sheet ' + className} ref={dialog} aria-labelledby={id}
      onCancel={event => { event.preventDefault(); close(); }}
      onKeyDown={e => {
        if (advance && e.key === ' ' && e.target === e.currentTarget.querySelector('h2')) {
          e.preventDefault();
          if (!e.repeat) advance();
        }
      }}>
      <header className="tc-sheet-head">
        {subtitle && <span>{subtitle}</span>}
        <h2 tabIndex={-1} id={id}>{title}</h2>
        <span className="tc-briar-rule" aria-hidden="true" />
      </header>
      {children}
    </dialog>
  );
}

function mapLabel(s: TrailSnapshot) {
  return (TRAIL_DEFAULT_SEEDS.find(map => map.seed === s.seed)?.label ?? 'Woodland') + ' · Seed ' + s.seed;
}

export function Menu(props: TrailcraftHudProps & { close: () => void }) {
  const { snap: s, onVolumes, close } = props;
  const [confirm, setConfirm] = useState<'restart' | 'title' | null>(null);
  const keeper = TRAIL_KEEPERS[s.keeperId];
  if (confirm) {
    const restart = confirm === 'restart';
    return (
      <Sheet key={confirm} title={restart ? 'Restart this map?' : 'Return to title?'} close={() => setConfirm(null)}>
        <p>{restart ? 'Your current run will be erased and start over at Day 1.' : 'Your progress is saved. You can press Resume later.'}</p>
        <div className="tc-sheet-actions">
          <button className="storybook-btn tc-btn-slip" onClick={() => setConfirm(null)}>Cancel</button>
          <button className="storybook-btn storybook-btn--bell tc-btn-play" onClick={() => {
            close();
            if (restart) props.onRestart();
            else props.onBackToTitle();
          }}>{restart ? 'Restart map' : 'Return to title'}</button>
        </div>
      </Sheet>
    );
  }

  return (
    <Sheet title="Game menu" subtitle={mapLabel(s)} close={close}>
      <section className="tc-perks">
        <div><SquadPortrait species={s.keeperId} size={44} /><span><strong>{keeper.name} · {keeper.tagline}</strong> {keeper.shortDesc}</span></div>
        {s.relics.map(id => <div key={id}>
          <TrailRelicArt relicId={id} size={40} />
          <span><strong>{TRAIL_RELIC_SPECS[id].name}</strong> {TRAIL_RELIC_SPECS[id].shortDesc}</span>
        </div>)}
      </section>
      <details className="tc-details">
        <summary>How to play</summary>
        <p>Raiders start at the tips of your trails. Extend them through light or unlit ground so raiders stay in range of your towers longer. Pick a trail number to aim at one trail, or use Redraw to move its tip.</p>
        <p>Link Lanterns to light new ground. Close a Light Loop around a tower to make it shoot faster, or around a Berry Patch for more berries. Lanterns put out at night are lost at Dawn.</p>
        <p>Play tiles in order for free. Save one for later or tomorrow, or swap with it. Trade swaps your current tile once a day. Draw adds a tile to the end of your hand.</p>
        <p>Tap to preview and tap again to place. Pinch or scroll to zoom. Use arrow keys and Enter on the board, Z to undo, and Space to start or pause a night. Hold N to show light links.</p>
      </details>
      <section className="tc-audio" aria-label="Volume">
        <label>Effects<input type="range" min="0" max="1" step="0.05" value={props.effectsVolume}
          onChange={e => onVolumes(Number(e.target.value), props.ambienceVolume)} /></label>
        <label>Ambience<input type="range" min="0" max="1" step="0.05" value={props.ambienceVolume}
          onChange={e => onVolumes(props.effectsVolume, Number(e.target.value))} /></label>
        <button className="tc-text" onClick={props.onToggleMute}>{s.muted ? 'Unmute' : 'Mute'}</button>
      </section>
      <div className="tc-sheet-actions">
        <button className="storybook-btn storybook-btn--bell tc-btn-play" onClick={close}>Continue</button>
        <button className="storybook-btn tc-btn-slip" onClick={() => setConfirm('restart')}>Restart</button>
        <button className="storybook-btn tc-btn-slip" onClick={() => setConfirm('title')}>Title</button>
      </div>
    </Sheet>
  );
}

function Harvest({ report: r }: { report: TrailDawnReport }) {
  const earnings: [string, number][] = [
    ['Base income', r.baseIncome], [r.patchesPaid + ' of ' + r.patchCount + ' Patches paid', r.patchYield],
    ['Creek bonus', r.creekBonus], ['Light loops', r.loopBonus],
    ['Mill bonus', r.watermillBonus + r.millwheelBonus], [TRAIL_NIGHT_MODIFIERS.new_moon.name, r.newMoonBonus ?? 0],
    [TRAIL_RELIC_SPECS.crows_tithe.name, r.crowTitheBonus], [TRAIL_RELIC_SPECS.royal_jelly.name, r.royalJellyBonus ?? 0], [TRAIL_RELIC_SPECS.ember_tithe.name, r.emberTitheBonus ?? 0],
  ];
  return (
    <details className="tc-details">
      <summary><BerryIcon size={16} /> Earned {r.totalEarned} {r.totalEarned === 1 ? 'berry' : 'berries'} · Harvest details</summary>
      {earnings.filter(([, amount], i) => amount || i === 1).map(([label, amount]) =>
        <div key={label} className="tc-ledger-row"><span>{label}</span><strong>+{amount}</strong></div>)}
    </details>
  );
}

function Dawn({ snap: s, onContinueDawn, onPickDraft, onSkipDraft, view }: TrailcraftHudProps & { view: () => void }) {
  const r = s.dawnReport!;
  const draft = s.draftChoices.length > 0;
  const mod = s.nextNightModifier && TRAIL_NIGHT_MODIFIERS[s.nextNightModifier];
  const wakes = s.trailheads.filter(th => th.activatesOnDay === s.day + 1);
  const changes = [
    r.lanternsSnuffed && (r.lanternsSnuffed + (r.lanternsSnuffed === 1 ? ' Lantern lost' : ' Lanterns lost')),
    r.patchesRaided && (r.patchesRaided + (r.patchesRaided === 1 ? ' Patch raided' : ' Patches raided')),
    r.patchesUnlit && (r.patchesUnlit + (r.patchesUnlit === 1 ? ' Patch unlit' : ' Patches unlit')),
  ].filter(Boolean).join(' · ');
  return (
    <Sheet title={r.hearthDamage ? 'Lost ' + r.hearthDamage + ' Hearth health' : 'Hearth safe'}
      subtitle={'Dawn after Night ' + r.dayCompleted} close={view} advance={draft ? undefined : onContinueDawn}
      className={draft ? 'has-draft' : ''}>
      {r.hearthDamage > 0 && <div className="tc-hits">
        {r.damageByEnemyAndTrail.map(b => (
          <span key={b.kind + '-' + b.trail}>
            {b.count > 1 && b.count + ' × '}{ENEMY_SPECS[b.kind].name}
            {b.trail !== null && ' on Trail ' + b.trail} · −{b.damage}
          </span>
        ))}
      </div>}
      {s.bossOutcome && <p>{s.bossOutcome}</p>}
      {changes && <p className="tc-danger">{changes}</p>}
      {!!r.hearthHealed && <p className="tc-heal">Blackberry Bush restored {r.hearthHealed} health.</p>}
      <Harvest report={r} />
      <div className="tc-dawn-forecast">
        <strong>Next night · {s.nextNightTitle}</strong>
        {wakes.length > 0 && <span>Raiders now enter on both trails. Stoats hunt Lanterns.</span>}
        {mod && <span>{mod.name} · {mod.shortDesc.replace(' tonight.', '.').replace(' tonight', '')}</span>}
      </div>
      {draft && (
        <section className="tc-draft-section">
          <h3>Choose a reward</h3>
          <div className="tc-draft-grid">
            {s.draftChoices.map((choice, i) => (
              <button key={choice.name} className={'hl-tile-card tc-draft-card' + (choice.rarity === 'rare' ? ' is-rare' : '')} onClick={() => onPickDraft(i)}>
                <span className="hl-card-art-window tc-draft-art">
                  {choice.kind === 'relic' ? <TrailRelicArt relicId={choice.relicId} size={96} />
                    : <TileCardArt tileId={TRAIL_SPECIAL_SPECS[choice.specialId].tileId} specialId={choice.specialId} size={96} />}
                </span>
                <span className="tc-draft-copy">
                  <span className="hl-card-name-ribbon tc-draft-name">{choice.name}</span>
                  <span className="tc-draft-desc">{choice.shortDesc}</span>
                  <span className="tc-draft-meta">
                    {choice.rarity === 'rare' ? 'Rare · ' : ''}
                    {choice.kind === 'relic' ? 'Relic · Lasts all run' : 'In tomorrow’s hand'}
                  </span>
                </span>
              </button>
            ))}
          </div>
        </section>
      )}
      <div className="tc-sheet-actions">
        <button className="storybook-btn tc-btn-slip" onClick={view}>View board</button>
        {draft ?
          <button className="storybook-btn tc-btn-slip" onClick={onSkipDraft}>Take {s.draftSkipBonus} berries</button> :
          <button className="storybook-btn storybook-btn--bell tc-btn-play" onClick={onContinueDawn}>Next day</button>}
      </div>
    </Sheet>
  );
}

export function AfterNight(props: TrailcraftHudProps) {
  const { snap: s, onViewBoard } = props;
  const victory = s.phase === 'VICTORY';
  const dawn = s.phase === 'DAWN_PHASE';
  const [viewing, setViewing] = useState(false);
  const returnButton = useRef<HTMLButtonElement>(null);
  const setView = (view: boolean) => { setViewing(view); onViewBoard(view); };
  useLayoutEffect(() => {
    if (!viewing) return;
    returnButton.current?.focus();
    const back = (e: KeyboardEvent) => { if (e.key === 'Escape') setView(false); };
    window.addEventListener('keydown', back);
    return () => window.removeEventListener('keydown', back);
  }, [viewing, onViewBoard]);

  if (viewing) {
    return <div className="tc-inspect-bar parchment-panel">
      <button className="hl-stationery-icon-btn" onClick={props.onResetCamera} aria-label="Reset camera"><ResetCameraIcon /></button>
      {victory && <button className="tc-text" onClick={props.onPostcard}>Save postcard</button>}
      <button ref={returnButton} className="storybook-btn tc-btn-slip" onClick={() => setView(false)}>
        {dawn ? 'Back to dawn' : 'Back to results'}
      </button>
    </div>;
  }
  if (dawn && s.dawnReport) return <Dawn {...props} view={() => setView(true)} />;

  return (
    <Sheet title={victory ? 'The Hearth stayed lit!' : 'The Hearth went out'}
      subtitle={mapLabel(s)} className={victory ? 'is-victory' : 'is-defeat'} close={() => setView(true)}>
      <div className="tc-result">
        <SquadPortrait species={s.keeperId} size={64} />
        <div>
          <strong>{TRAIL_KEEPERS[s.keeperId].name} · Night {s.day} / {s.maxDays}</strong>
          <p>{s.resultSummary}</p>
          {s.bossOutcome && s.bossOutcome !== s.resultSummary && <p>{s.bossOutcome}</p>}
          {!victory && s.defenseSummary !== s.resultSummary && <p>{s.defenseSummary}</p>}
        </div>
      </div>
      <div className="tc-stats-grid">
        <span><strong>{s.stats.bestTrailLength}</strong>Longest trail</span>
        <span><strong>{s.stats.loopsBuilt}</strong>Most loops at once</span>
        <span><strong>{s.stats.raidersStopped + s.stats.crowsStopped}</strong>Raiders stopped</span>
      </div>
      <div className="tc-sheet-actions">
        <button className="storybook-btn tc-btn-slip" onClick={() => setView(true)}>{victory ? 'View village' : 'View breach'}</button>
        {victory && <button className="storybook-btn tc-btn-slip" onClick={props.onPostcard}>Save postcard</button>}
      </div>
      <div className="tc-sheet-actions">
        <button className="storybook-btn storybook-btn--bell tc-btn-play" onClick={props.onReplayMap}>Replay map</button>
        <button className="storybook-btn tc-btn-slip" onClick={props.onNewRun}>New run</button>
        <button className="storybook-btn tc-btn-slip" onClick={props.onBackToTitle}>Title</button>
        {props.onExit && <button className="storybook-btn tc-btn-slip" onClick={props.onExit}>Main menu</button>}
      </div>
    </Sheet>
  );
}
