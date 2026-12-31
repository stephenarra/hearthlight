import './runReport.css';
import React, { useContext, useId, useLayoutEffect, useRef, useState } from 'react';
import { RunReportContext } from './runExport';
import {
  RUN_BOSS_ARCS, RUN_BUILD_COST, RUN_DEFAULT_SEEDS,
  RUN_LANTERN_BUILD_COST, RUN_MAX_DAYS, RUN_PLAYS_PER_DAY, RUN_RELIC_SPECS, RUN_RULE_SPECS,
  RUN_SPECIAL_SPECS, RUN_DRAFT_OPTION_TAGS, RUN_ENEMY_ANSWER_TAGS, RUN_EXTRA_PLAY_BASE_COST, RUN_MIDBOSS_DAY, RUN_MIDBOSS_HEAL, RUN_RULE_CHOICE_DAY,
  formatDamageBreakdown, getCardCategoryMeta, getEnemyName,
} from '../game/rules';
import { getDawnStoryLine } from '../game/story';
import type { DawnReport, DraftOption, Snapshot } from '../game/runTypes';
import {
  BerryIcon, BossCrownIcon, ResetCameraIcon, RelicArt, RunRuleIcon, TileCardArt,
} from './icons';
import { CardCostPill, CardMetaBadges, type CardFamily } from './PlanningDock';
import type { GameHudProps } from './GameHud';
import { LOOP_HELP, bossHit, bossRoute } from './tips';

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

export function Guide() {
  return <div className="guide">
    <p>Keep the Fire lit for {RUN_MAX_DAYS} nights. Raiders walk the paths to your Fire and take its health. Crows fly over the paths.</p>
    <ol>
      <li><strong>Lengthen a path.</strong> Each day you get one free path tile. Longer paths give your towers more time to shoot.</li>
      <li><strong>Play {RUN_PLAYS_PER_DAY} cards.</strong> Pick a card, then a marked spot on the map. On touchscreens, tap to preview and tap again to place.</li>
      <li><strong>Light the way.</strong> Colored ground is lit. You build in light, and towers only hit raiders in light.</li>
      <li><strong>Start the night.</strong> Check “Tonight” first. Unplayed cards go back in your deck unless you keep one for tomorrow.</li>
    </ol>
    <details className="hud-details">
      <summary>Buildings and light</summary>
      <p>Lanterns cost {RUN_LANTERN_BUILD_COST} berry and spread light from the Fire or another Lantern. {LOOP_HELP}</p>
      <p>Other buildings cost {RUN_BUILD_COST} berries: Acorn Towers for raiders on foot, Beehives for Crows, and Berry Patches for income.</p>
      <p>Spend {RUN_EXTRA_PLAY_BASE_COST} or more berries to buy an extra play for the day.</p>
      <p>On Day {RUN_RULE_CHOICE_DAY} you choose a rule that changes how you play for the rest of the run.</p>
      <p>Cross a straight creek to build a Bridge that slows raiders. Use Redraw to move the end of a path.</p>
      <p>Most bosses take the shortest path. Survive Night {RUN_MIDBOSS_DAY} to restore {RUN_MIDBOSS_HEAL} Fire health.</p>
    </details>
    <details className="hud-details">
      <summary>Map controls and shortcuts</summary>
      <p>Drag to pan with a mouse. Scroll or pinch to zoom. Use arrow keys to move on the map and Enter to place.</p>
      <dl className="shortcuts">
        <dt>Z</dt><dd>Undo</dd>
        <dt>P</dt><dd>Save or swap a card</dd>
        <dt>E</dt><dd>Buy an extra play</dd>
        <dt>S</dt><dd>Skip a blocked card</dd>
        <dt>Esc</dt><dd>Cancel</dd>
        <dt>Space</dt><dd>Start night or pause</dd>
        <dt>1 / 2</dt><dd>Choose night speed</dd>
      </dl>
    </details>
  </div>;
}

export function Menu(props: GameHudProps & { close: () => void }) {
  const { snap: s, onVolumes, close } = props;
  const [confirm, setConfirm] = useState<'restart' | 'title' | null>(null);
  const rule = s.runRule ? RUN_RULE_SPECS[s.runRule] : null;
  const bossArc = RUN_BOSS_ARCS[s.bossArc];
  const { exportRun } = useContext(RunReportContext);
  if (confirm) {
    const restart = confirm === 'restart';
    return (
      <Sheet key={confirm} title={restart ? 'Restart this map?' : 'Return to title?'} close={() => setConfirm(null)}>
        <p>{restart ? 'Your current run will be erased and start over at Day 1.' : 'Choose Resume to return to your saved run. If you leave during a night, you’ll resume just before it started.'}</p>
        <div className="hud-sheet-actions">
          <button className="storybook-btn" onClick={() => setConfirm(null)}>Cancel</button>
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
        {rule && s.runRule && (
          <div>
            <span className="hud-rule-icon-badge"><RunRuleIcon ruleId={s.runRule} size={36} /></span>
            <span><strong>{rule.name}</strong> {rule.shortDesc} <small>{rule.pills.join(' · ')}</small></span>
          </div>
        )}
        {!s.isEndless && <div>
          <span className="hud-arc-menu-badge"><BossCrownIcon size={26} /></span>
          <span><strong>{bossArc.name}</strong> Night 5 · {bossArc.day5.title} · Night {s.maxDays} · {bossArc.day9.title}</span>
        </div>}
        {s.relics.map(id => <div key={id}>
          <RelicArt relicId={id} size={40} />
          <span><strong>{RUN_RELIC_SPECS[id].name}</strong> {RUN_RELIC_SPECS[id].shortDesc}</span>
        </div>)}
      </section>
      <details className="hud-details">
        <summary>How to play</summary>
        <Guide />
      </details>
      <section className="hud-audio" aria-label="Volume">
        <label>Effects<input type="range" min="0" max="1" step="0.05" value={props.effectsVolume}
          onChange={e => onVolumes(Number(e.target.value), props.ambienceVolume)} /></label>
        <label>Ambience<input type="range" min="0" max="1" step="0.05" value={props.ambienceVolume}
          onChange={e => onVolumes(props.effectsVolume, Number(e.target.value))} /></label>
        <button className="hud-text" onClick={props.onToggleMute}>{s.muted ? 'Unmute' : 'Mute'}</button>
      </section>
      {exportRun && <div className="hud-sheet-actions">
        <button className="hud-text hud-export" onClick={() => exportRun('all')} title="Saves a file of your runs on this device">Export run</button>
      </div>}
      <div className="hud-sheet-actions">
        <button className="storybook-btn storybook-btn--bell hud-btn-play" onClick={close}>Continue</button>
        <button className="storybook-btn" onClick={() => setConfirm('restart')}>Restart</button>
        <button className="storybook-btn" onClick={() => setConfirm('title')}>Title screen</button>
      </div>
    </Sheet>
  );
}

function Harvest({ report: r }: { report: DawnReport }) {
  const earnings: [string, number][] = [
    ['Base income', r.baseIncome], [r.patchesPaid + ' of ' + r.patchCount + ' Patches paid', r.patchYield],
    ['Creek bonus', r.creekBonus], ['Light loops', r.loopBonus],
    ['Mill bonus', r.watermillBonus + r.millwheelBonus],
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
  placement?: string;
} {
  if (choice.kind === 'relic') {
    return { family: 'relic', cost: null, placement: 'Always on' };
  }
  const meta = getCardCategoryMeta({ kind: choice.cardKind });
  const cost = meta.family === 'path' ? 0 : choice.cardKind === 'lantern' ? RUN_LANTERN_BUILD_COST : RUN_BUILD_COST;
  return { family: meta.family, cost, placement: meta.placement };
}

const ROLE_LABEL = { answers: 'Helps with what’s coming', new: 'Something new' } as const;

/** Names what an option works with, or the boss or raider it is good against. */
function roleLabel(s: Snapshot, choice: DraftOption): string | null {
  if (!choice.role) return null;
  if (choice.role === 'fits') return choice.worksWith ?? null;
  if (choice.role !== 'answers') return ROLE_LABEL[choice.role];
  const id = choice.kind === 'card' ? choice.specialId : choice.relicId;
  const tags = RUN_DRAFT_OPTION_TAGS[id];
  const helps = (kind: keyof typeof RUN_ENEMY_ANSWER_TAGS) => RUN_ENEMY_ANSWER_TAGS[kind].some(tag => tags.includes(tag));
  const boss = s.bossForecast;
  if (boss && boss.day - s.day <= 2 && helps(boss.kind)) {
    const name = getEnemyName(boss.kind, boss.count);
    return 'Helps against ' + (name.startsWith('The ') ? 'the ' + name.slice(4) : boss.count > 1 ? name + 's' : 'the ' + name);
  }
  const coming = ([s.runRaider, 'stoat', 'crow'] as const).find(kind => s.nextNightEnemies[kind] && helps(kind));
  return coming ? `Helps against ${getEnemyName(coming)}s` : ROLE_LABEL.answers;
}

function Dawn({ snap: s, onContinueDawn, onPickDraft, onSkipDraft, view }: GameHudProps & { view: () => void }) {
  const r = s.dawnReport!;
  const { lossAdvice } = useContext(RunReportContext);
  // The list above already names a lone breach, so go straight to the advice.
  const dawnAdvice = lossAdvice?.hits.length === 1
    ? lossAdvice.suggestion?.replace(lossAdvice.hits[0], '').trim()
    : lossAdvice?.suggestion;
  const draft = s.draftChoices.length > 0;
  const nextBossDay = s.isEndless ? null : s.day + 1;
  const quote = getDawnStoryLine(s.day, {
    fireDamage: r.fireDamage,
    nextBossKind: nextBossDay === 5 ? RUN_BOSS_ARCS[s.bossArc].day5.kind
      : nextBossDay === 9 ? RUN_BOSS_ARCS[s.bossArc].day9.kind : null,
    lanternsPutOut: r.lanternsPutOut,
  });
  const damageItems = formatDamageBreakdown(r.damageBySource, s.runRule, 3);
  const boss = s.bossForecast;
  const wakes = s.pathheads.filter(th => th.activatesOnDay === s.day + 1);
  const changes = [
    r.lanternsPutOut && (r.lanternsPutOut + (r.lanternsPutOut === 1 ? ' Lantern put out' : ' Lanterns put out')),
    r.patchesRaided && (r.patchesRaided + (r.patchesRaided === 1 ? ' Berry Patch raided' : ' Berry Patches raided')),
    r.patchesUnlit && (r.patchesUnlit + (r.patchesUnlit === 1 ? ' Berry Patch in the dark' : ' Berry Patches in the dark')),
  ].filter(Boolean).join(' · ');
  return (
    <Sheet title={r.fireDamage ? 'Lost ' + r.fireDamage + ' Fire health' : 'Fire safe'}
      subtitle={(s.isEndless ? 'Endless Dawn after Night ' : 'Dawn after Night ') + r.dayCompleted} close={view} advance={draft ? undefined : onContinueDawn}
      className={draft ? 'has-draft' : ''}>
      {r.fireDamage > 0 && <div className="hud-hits">
        {r.damageByEnemyAndPath.map(b => (
          <span key={b.kind + '-' + b.pathNumber}>
            {b.count > 1 && b.count + ' × '}{getEnemyName(b.kind, s.wavePlan.bossCount)}
            {b.pathNumber !== null && ' on Path ' + b.pathNumber} · −{b.damage}
          </span>
        ))}
      </div>}
      {r.fireDamage > 0 && dawnAdvice && <p className="hud-loss-advice">{dawnAdvice}</p>}
      {s.bossOutcome && <p>{s.bossOutcome}</p>}
      {changes && <p className="hud-danger">{changes}</p>}
      {!!r.bossHealed && <p className="hud-heal">Surviving the boss restored {r.bossHealed} Fire health.</p>}
      {!!r.fireHealed && <p className="hud-heal">Blackberry Bush restored {r.fireHealed} health.</p>}
      {damageItems.length > 0 && (
        <p className="hud-damage-line">
          <strong>Damage dealt:</strong>{' '}
          {damageItems.map((item, i) => (
            <span key={item.label}>{i > 0 ? ' · ' : ''}{item.label} {item.amount}</span>
          ))}
        </p>
      )}
      <Harvest report={r} />
      <div className="hud-dawn-forecast">
        <strong>Next night · {s.nextNightTitle}</strong>
        {wakes.length > 0 && <span>Path {s.pathheads.indexOf(wakes[0]) + 1} opens tomorrow.</span>}
        {boss && boss.day - s.day <= 2 && <span className="hud-danger">
          {boss.day > s.day + 1 && `Boss on Night ${boss.day}: `}{boss.blurb} {boss.paths.length ? `Heading for ${bossRoute(boss)}. ` : ''}{bossHit(boss)}.
        </span>}
        {!s.runRule && s.day + 1 === RUN_RULE_CHOICE_DAY && <span>Unplayed cards went back in your deck. Next, choose a special rule for this run.</span>}
        <span className="hud-dawn-quote">{quote.speaker}: “{quote.line}”</span>
      </div>
      {draft && (
        <section className="hud-draft-section">
          <h3>Choose a reward</h3>
          {s.day <= 2 && <p className="draft-note">Buildings join your deck and cost berries when played.</p>}
          <div className="hud-draft-grid">
            {s.draftChoices.map((choice, i) => {
              const info = getDraftCardInfo(choice);
              const role = roleLabel(s, choice);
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
                    <CardCostPill family={info.family} cost={info.cost} />
                  )}
                  <span className="ui-card-art-window hud-draft-art">
                    {choice.kind === 'relic' ? (
                      <RelicArt relicId={choice.relicId} size={96} />
                    ) : (
                      <TileCardArt tileId={RUN_SPECIAL_SPECS[choice.specialId].tileId} specialId={choice.specialId} size={96} />
                    )}
                  </span>
                  <span className="hud-draft-copy">
                    {role && <span className="hud-draft-role">{role}</span>}
                    <span className="ui-card-name-ribbon hud-draft-name">{choice.name}</span>
                    <CardMetaBadges
                      family={info.family}
                      placement={info.placement}
                      rare={choice.rarity === 'rare'}
                    />
                    <span className="hud-draft-desc">{choice.shortDesc}</span>
                    {choice.replaces && <span className="hud-draft-replaces">Replaces {choice.replaces}</span>}
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      )}
      <div className="hud-sheet-actions">
        <button className="storybook-btn" onClick={view}>View board</button>
        {draft ?
          <button className="storybook-btn" onClick={onSkipDraft}>Take {s.draftSkipBonus} berries instead</button> :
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
  const { lossAdvice, exportRun, mapBest } = useContext(RunReportContext);
  const setView = (view: boolean) => { setViewing(view); onViewBoard(view); };
  useLayoutEffect(() => {
    if (!viewing) return;
    returnButton.current?.focus();
    const back = (e: KeyboardEvent) => { if (e.key === 'Escape') setView(false); };
    window.addEventListener('keydown', back);
    return () => window.removeEventListener('keydown', back);
  }, [viewing, onViewBoard]);

  if (viewing) {
    return <div className="hud-inspect-bar paper">
      <button className="ui-stationery-icon-btn" onClick={props.onResetCamera} aria-label="Reset camera" title="Reset camera"><ResetCameraIcon /></button>
      {victory && <button className="hud-text" onClick={props.onPostcard}>Save postcard</button>}
      <button ref={returnButton} className="storybook-btn" onClick={() => setView(false)}>
        {dawn ? 'Back to dawn' : 'Back to results'}
      </button>
    </div>;
  }
  if (dawn && s.dawnReport) return <Dawn {...props} view={() => setView(true)} />;

  return (
    <Sheet title={victory ? 'The Fire stayed lit!' : 'The Fire went out'}
      subtitle={mapLabel(s)} className={victory ? 'is-victory' : 'is-defeat'} close={() => setView(true)}>
      <div className="hud-result">
        <div>
          <strong>
            {s.isEndless ? `Endless Night ${s.day}` : `Night ${s.day} / ${s.maxDays}`}
          </strong>
          <p>{s.resultSummary}</p>
          {s.bossOutcome && s.bossOutcome !== s.resultSummary && <p>{s.bossOutcome}</p>}
          {!victory && s.defenseSummary !== s.resultSummary && <p>{s.defenseSummary}</p>}
          {!victory && s.bossHealthLeft && <p><strong>{s.bossHealthLeft}</strong></p>}
          {!victory && mapBest && <p>{mapBest}</p>}
        </div>
      </div>
      {!victory && lossAdvice && <div className="hud-loss-hits">
        {lossAdvice.suggestion && <p className="hud-loss-advice">{lossAdvice.suggestion}</p>}
        {lossAdvice.hits.filter(hit => !lossAdvice.suggestion?.startsWith(hit)).map(hit => <span key={hit}>{hit}</span>)}
      </div>}
      <div className="hud-stats-grid">
        <span><strong>{s.stats.bestPathLength}</strong>Longest path</span>
        <span><strong>{s.stats.loopsBuilt}</strong>Most loops at once</span>
        <span><strong>{s.stats.raidersStopped + s.stats.crowsStopped}</strong>Raiders stopped</span>
      </div>
      <div className="hud-sheet-actions">
        <button className="storybook-btn" onClick={() => setView(true)}>{victory ? 'View village' : 'View breach'}</button>
        {victory && <button className="storybook-btn" onClick={props.onPostcard}>Save postcard</button>}
        {exportRun && <button className="storybook-btn" onClick={() => exportRun('finished')}>Export run</button>}
      </div>
      <div className="hud-sheet-actions">
        {victory && !s.isEndless && (
          <button className="storybook-btn storybook-btn--bell hud-btn-play" onClick={props.onStartEndless}>
            Continue in Endless
          </button>
        )}
        <button className={victory && !s.isEndless ? 'storybook-btn' : 'storybook-btn storybook-btn--bell hud-btn-play'} onClick={props.onReplayMap}>
          Replay map
        </button>
        <button className="storybook-btn" onClick={props.onNewRun}>New run</button>
        <button className="storybook-btn" onClick={props.onBackToTitle}>Title screen</button>
        {props.onExit && <button className="storybook-btn" onClick={props.onExit}>Main menu</button>}
      </div>
    </Sheet>
  );
}
