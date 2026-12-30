import React, { useId, useLayoutEffect, useRef, useState } from 'react';
import { ENEMY_SPECS } from '../game/constants';
import {
  RUN_ACTION_SPECS, RUN_BOSS_ARCS, RUN_BUILD_COST, RUN_DEFAULT_SEEDS, RUN_KEEPERS,
  RUN_LANTERN_BUILD_COST, RUN_NIGHT_MODIFIERS, RUN_RELIC_SPECS, RUN_RULE_SPECS,
  RUN_SPECIAL_SPECS, RUN_TONIGHT_EFFECT_SPECS,
} from '../game/rules';
import type { DawnReport, DraftOption, Snapshot } from '../game/runTypes';
import {
  ActionCardArt, BerryIcon, ResetCameraIcon, KeeperPortrait, RelicArt, RunRuleIcon,
  TacticCardArt, TileCardArt,
} from './icons';
import { CardCostPill, CardMetaBadges, getCardFamily, type CardFamily } from './PlanningDock';
import type { GameHudProps } from './GameHud';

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
    <dialog className={'hud-sheet ' + className} ref={dialog} aria-labelledby={id}
      onCancel={event => { event.preventDefault(); close(); }}
      onKeyDown={e => {
        if (advance && e.key === ' ' && e.target === e.currentTarget.querySelector('h2')) {
          e.preventDefault();
          if (!e.repeat) advance();
        }
      }}>
      <header className="hud-sheet-head">
        {subtitle && <span>{subtitle}</span>}
        <h2 tabIndex={-1} id={id}>{title}</h2>
        <span className="hud-briar-rule" aria-hidden="true" />
      </header>
      {children}
    </dialog>
  );
}

function mapLabel(s: Snapshot) {
  return (RUN_DEFAULT_SEEDS.find(map => map.seed === s.seed)?.label ?? 'Woodland') + ' · Seed ' + s.seed;
}

export function Menu(props: GameHudProps & { close: () => void }) {
  const { snap: s, onVolumes, close } = props;
  const [confirm, setConfirm] = useState<'restart' | 'title' | null>(null);
  const keeper = RUN_KEEPERS[s.keeperId];
  const rule = s.runRule ? RUN_RULE_SPECS[s.runRule] : null;
  const bossArc = RUN_BOSS_ARCS[s.bossArc];
  if (confirm) {
    const restart = confirm === 'restart';
    return (
      <Sheet key={confirm} title={restart ? 'Restart this map?' : 'Return to title?'} close={() => setConfirm(null)}>
        <p>{restart ? 'Your current run will be erased and start over at Day 1.' : 'Your progress is saved. You can press Resume later.'}</p>
        <div className="hud-sheet-actions">
          <button className="storybook-btn hud-btn-slip" onClick={() => setConfirm(null)}>Cancel</button>
          <button className="storybook-btn storybook-btn--bell hud-btn-play" onClick={() => {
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
      <section className="hud-perks">
        <div><KeeperPortrait species={s.keeperId} size={44} /><span><strong>{keeper.name} · {keeper.tagline}</strong> {keeper.shortDesc}</span></div>
        {rule && s.runRule && (
          <div>
            <span className="hud-rule-icon-badge"><RunRuleIcon ruleId={s.runRule} size={22} /></span>
            <span><strong>{rule.name}</strong> {rule.shortDesc}</span>
          </div>
        )}
        <div>
          <span className="hud-arc-menu-badge" style={{ '--arc-accent': bossArc.accent } as React.CSSProperties}>Arc</span>
          <span><strong>{bossArc.name}</strong> D5 {bossArc.day5.title} · D9 {bossArc.day9.title}.</span>
        </div>
        {s.relics.map(id => <div key={id}>
          <RelicArt relicId={id} size={40} />
          <span><strong>{RUN_RELIC_SPECS[id].name}</strong> {RUN_RELIC_SPECS[id].shortDesc}</span>
        </div>)}
      </section>
      <details className="hud-details">
        <summary>How to play</summary>
        <p><strong>Paths (Bonus):</strong> Free daily extension — doesn’t use a play. Cross a straight creek for a Bridge. Use Redraw to shift a tip.</p>
        <p><strong>Buildings (paid, forever):</strong> Lanterns cost {RUN_LANTERN_BUILD_COST} berry; Towers, Hives, and Patches cost {RUN_BUILD_COST} berries. Close a Light Loop around a building to boost it.</p>
        <p><strong>Tactics &amp; Actions (free):</strong> Tactics affect tonight’s fight on a path tile. Actions reshape or cash in what you already built.</p>
        <p><strong>Rule &amp; Boss Arc:</strong> Your chosen rule lasts all run. Check the forecast badge to plan for the Day 5 and Day 9 bosses.</p>
        <p>Tap to preview and tap again to place. Z to undo, Space for bell/pause, hold N for light links.</p>
      </details>
      <section className="hud-audio" aria-label="Volume">
        <label>Effects<input type="range" min="0" max="1" step="0.05" value={props.effectsVolume}
          onChange={e => onVolumes(Number(e.target.value), props.ambienceVolume)} /></label>
        <label>Ambience<input type="range" min="0" max="1" step="0.05" value={props.ambienceVolume}
          onChange={e => onVolumes(props.effectsVolume, Number(e.target.value))} /></label>
        <button className="hud-text" onClick={props.onToggleMute}>{s.muted ? 'Unmute' : 'Mute'}</button>
      </section>
      <div className="hud-sheet-actions">
        <button className="storybook-btn storybook-btn--bell hud-btn-play" onClick={close}>Continue</button>
        <button className="storybook-btn hud-btn-slip" onClick={() => setConfirm('restart')}>Restart</button>
        <button className="storybook-btn hud-btn-slip" onClick={() => setConfirm('title')}>Title</button>
      </div>
    </Sheet>
  );
}

function Harvest({ report: r }: { report: DawnReport }) {
  const earnings: [string, number][] = [
    ['Base income', r.baseIncome], [r.patchesPaid + ' of ' + r.patchCount + ' Patches paid', r.patchYield],
    ['Creek bonus', r.creekBonus], ['Light loops', r.loopBonus],
    ['Mill bonus', r.watermillBonus + r.millwheelBonus], [RUN_NIGHT_MODIFIERS.new_moon.name, r.newMoonBonus ?? 0],
    [RUN_RELIC_SPECS.crow_berries.name, r.crowTitheBonus], [RUN_RELIC_SPECS.royal_jelly.name, r.royalJellyBonus ?? 0], [RUN_RELIC_SPECS.ember_berries.name, r.emberTitheBonus ?? 0],
  ];
  return (
    <details className="hud-details">
      <summary><BerryIcon size={16} /> Earned {r.totalEarned} {r.totalEarned === 1 ? 'berry' : 'berries'} · Harvest details</summary>
      {earnings.filter(([, amount], i) => amount || i === 1).map(([label, amount]) =>
        <div key={label} className="hud-ledger-row"><span>{label}</span><strong>+{amount}</strong></div>)}
    </details>
  );
}

function getDraftCardInfo(choice: DraftOption): {
  family: CardFamily | 'relic';
  cost: number | null;
  duration: string;
  targetTag?: string;
} {
  if (choice.kind === 'relic') {
    return { family: 'relic', cost: null, duration: 'All run' };
  }
  if (choice.kind === 'tactic') {
    const spec = RUN_TONIGHT_EFFECT_SPECS[choice.tacticId];
    return { family: 'tactic', cost: 0, duration: spec.badge, targetTag: spec.targetTag };
  }
  if (choice.kind === 'action') {
    const spec = RUN_ACTION_SPECS[choice.actionId];
    return { family: 'action', cost: 0, duration: spec.badge, targetTag: spec.targetTag };
  }
  const family = getCardFamily(choice.cardKind);
  const cost = family === 'path' ? 0 : choice.cardKind === 'lantern' ? RUN_LANTERN_BUILD_COST : RUN_BUILD_COST;
  return { family, cost, duration: 'Forever' };
}

function Dawn({ snap: s, onContinueDawn, onPickDraft, onSkipDraft, view }: GameHudProps & { view: () => void }) {
  const r = s.dawnReport!;
  const draft = s.draftChoices.length > 0;
  const mod = s.nextNightModifier && RUN_NIGHT_MODIFIERS[s.nextNightModifier];
  const wakes = s.pathheads.filter(th => th.activatesOnDay === s.day + 1);
  const changes = [
    r.lanternsPutOut && (r.lanternsPutOut + (r.lanternsPutOut === 1 ? ' Lantern lost' : ' Lanterns lost')),
    r.patchesRaided && (r.patchesRaided + (r.patchesRaided === 1 ? ' Patch raided' : ' Patches raided')),
    r.patchesUnlit && (r.patchesUnlit + (r.patchesUnlit === 1 ? ' Patch unlit' : ' Patches unlit')),
  ].filter(Boolean).join(' · ');
  return (
    <Sheet title={r.fireDamage ? 'Lost ' + r.fireDamage + ' Fire health' : 'Fire safe'}
      subtitle={(s.isEndless ? 'Endless Dawn after Night ' : 'Dawn after Night ') + r.dayCompleted} close={view} advance={draft ? undefined : onContinueDawn}
      className={draft ? 'has-draft' : ''}>
      {r.fireDamage > 0 && <div className="hud-hits">
        {r.damageByEnemyAndPath.map(b => (
          <span key={b.kind + '-' + b.pathNumber}>
            {b.count > 1 && b.count + ' × '}{ENEMY_SPECS[b.kind].name}
            {b.pathNumber !== null && ' on Path ' + b.pathNumber} · −{b.damage}
          </span>
        ))}
      </div>}
      {s.bossOutcome && <p>{s.bossOutcome}</p>}
      {changes && <p className="hud-danger">{changes}</p>}
      {!!r.fireHealed && <p className="hud-heal">Blackberry Bush restored {r.fireHealed} health.</p>}
      <Harvest report={r} />
      <div className="hud-dawn-forecast">
        <strong>Next night · {s.nextNightTitle}</strong>
        {wakes.length > 0 && <span>Raiders now enter on both paths. Stoats hunt Lanterns.</span>}
        {mod && <span>{mod.name} · {mod.shortDesc.replace(' tonight.', '.').replace(' tonight', '')}</span>}
      </div>
      {draft && (
        <section className="hud-draft-section">
          <h3>Choose a reward</h3>
          <div className="hud-draft-grid">
            {s.draftChoices.map((choice, i) => {
              const info = getDraftCardInfo(choice);
              const copies = choice.kind !== 'relic' && choice.copies > 1 ? ` ×${choice.copies}` : '';
              return (
                <button
                  key={choice.name + '-' + i}
                  className={
                    `ui-tile-card hud-draft-card is-${info.family}` +
                    (choice.rarity === 'rare' ? ' is-rare' : '')
                  }
                  onClick={() => onPickDraft(i)}
                >
                  {info.family !== 'relic' && info.cost !== null && (
                    <CardCostPill family={info.family} cost={info.cost} floating />
                  )}
                  <span className="ui-card-art-window hud-draft-art">
                    {choice.kind === 'relic' ? (
                      <RelicArt relicId={choice.relicId} size={96} />
                    ) : choice.kind === 'tactic' ? (
                      <TacticCardArt tacticId={choice.tacticId} size={96} />
                    ) : choice.kind === 'action' ? (
                      <ActionCardArt actionId={choice.actionId} size={96} />
                    ) : (
                      <TileCardArt tileId={RUN_SPECIAL_SPECS[choice.specialId].tileId} specialId={choice.specialId} size={96} />
                    )}
                  </span>
                  <span className="hud-draft-copy">
                    <span className="ui-card-name-ribbon hud-draft-name">{choice.name}{copies}</span>
                    <CardMetaBadges
                      family={info.family}
                      duration={info.duration}
                      targetTag={info.targetTag}
                      rare={choice.rarity === 'rare'}
                    />
                    <span className="hud-draft-desc">{choice.shortDesc}</span>
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      )}
      <div className="hud-sheet-actions">
        <button className="storybook-btn hud-btn-slip" onClick={view}>View board</button>
        {draft ?
          <button className="storybook-btn hud-btn-slip" onClick={onSkipDraft}>Take {s.draftSkipBonus} berries</button> :
          <button className="storybook-btn storybook-btn--bell hud-btn-play" onClick={onContinueDawn}>Next day</button>}
      </div>
    </Sheet>
  );
}

export function AfterNight(props: GameHudProps) {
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
    return <div className="hud-inspect-bar parchment-panel">
      <button className="ui-stationery-icon-btn" onClick={props.onResetCamera} aria-label="Reset camera"><ResetCameraIcon /></button>
      {victory && <button className="hud-text" onClick={props.onPostcard}>Save postcard</button>}
      <button ref={returnButton} className="storybook-btn hud-btn-slip" onClick={() => setView(false)}>
        {dawn ? 'Back to dawn' : 'Back to results'}
      </button>
    </div>;
  }
  if (dawn && s.dawnReport) return <Dawn {...props} view={() => setView(true)} />;

  return (
    <Sheet title={victory ? 'The Fire stayed lit!' : 'The Fire went out'}
      subtitle={mapLabel(s)} className={victory ? 'is-victory' : 'is-defeat'} close={() => setView(true)}>
      <div className="hud-result">
        <KeeperPortrait species={s.keeperId} size={64} />
        <div>
          <strong>
            {RUN_KEEPERS[s.keeperId].name} · {s.isEndless ? `Endless Night ${s.day}` : `Night ${s.day} / ${s.maxDays}`}
          </strong>
          <p>{s.resultSummary}</p>
          {s.bossOutcome && s.bossOutcome !== s.resultSummary && <p>{s.bossOutcome}</p>}
          {!victory && s.defenseSummary !== s.resultSummary && <p>{s.defenseSummary}</p>}
        </div>
      </div>
      <div className="hud-stats-grid">
        <span><strong>{s.stats.bestPathLength}</strong>Longest path</span>
        <span><strong>{s.stats.loopsBuilt}</strong>Most loops at once</span>
        <span><strong>{s.stats.raidersStopped + s.stats.crowsStopped}</strong>Raiders stopped</span>
      </div>
      <div className="hud-sheet-actions">
        <button className="storybook-btn hud-btn-slip" onClick={() => setView(true)}>{victory ? 'View village' : 'View breach'}</button>
        {victory && <button className="storybook-btn hud-btn-slip" onClick={props.onPostcard}>Save postcard</button>}
      </div>
      <div className="hud-sheet-actions">
        {victory && !s.isEndless && (
          <button className="storybook-btn storybook-btn--bell hud-btn-play" onClick={props.onStartEndless}>
            Continue Endless (Day 10+)
          </button>
        )}
        <button className={victory && !s.isEndless ? 'storybook-btn hud-btn-slip' : 'storybook-btn storybook-btn--bell hud-btn-play'} onClick={props.onReplayMap}>
          Replay map
        </button>
        <button className="storybook-btn hud-btn-slip" onClick={props.onNewRun}>New run</button>
        <button className="storybook-btn hud-btn-slip" onClick={props.onBackToTitle}>Title</button>
        {props.onExit && <button className="storybook-btn hud-btn-slip" onClick={props.onExit}>Main menu</button>}
      </div>
    </Sheet>
  );
}
