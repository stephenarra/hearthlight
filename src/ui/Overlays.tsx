import React, { useEffect, useRef, useState } from 'react';
import {
  ALL_CHARTER_IDS,
  ALL_PACT_IDS,
  BOON_SPECS,
  CHARTER_SPECS,
  MAP_ARCHETYPE_LABELS,
  PACT_SPECS,
  SHORT_CAMPAIGN_CHARTERS,
  SHORT_CAMPAIGN_MAPS,
  SQUAD_SPECS,
  getAlternateOpeningBerries,
} from '../game/constants';
import type { BoonId, CharterId, HudSnapshot, PactId, SpecialCardId } from '../game/types';
import { CHARTER_CARD_COPY, CharterCardEffects } from './cardCopy';
import { BerryIcon, BoonIcon, HearthIcon, SquadPortrait } from './icons';
import {
  BreachRoute,
  DailyResult,
  DawnChoices,
  DawnLedger,
  RunMetadata,
  TomorrowPreview,
  VictoryKeepsake,
  defeatDiagnosis,
  victoryResult,
} from './RunOverlayDetails';
import './Overlays.css';

export interface BestStats {
  bestDay: number;
  wins: number;
  attempts?: number;
  bestBerries: number;
  bestHearthHp: number;
  charterBestPacts?: Partial<Record<CharterId, number>>;
}

export interface OverlaysProps {
  snapshot: HudSnapshot;
  bestStats?: BestStats;
  onStartGame: (seed?: number) => void;
  onStartDaily?: () => void;
  onOpenShortCampaign?: () => void;
  onExitShortCampaign?: () => void;
  onOpenTrailcraft?: () => void;
  onResume?: () => void;
  onResumeDaily?: () => void;
  isDailyRun?: boolean;
  dailyDate?: string;
  dailyBest?: string;
  onContinueFromDawn: () => void;
  onRestart: () => void;
  onReplay: () => void;
  onReturnToTitle: () => void;
  onCompareOpening?: () => void;
  onPickBoon?: (boonId: BoonId) => void;
  onPickSpecial?: (id: SpecialCardId) => void;
  onPickDraft?: (index: number) => void;
  onSkipDraft?: () => void;
  onContinueEndless?: () => void;
  onSelectCharter?: (charterId: CharterId) => void;
  onTogglePact?: (pactId: PactId) => void;
}

function useModalFocusTrap(active: boolean, containerRef: React.RefObject<HTMLDivElement | null>): void {
  useEffect(() => {
    if (!active) return;
    const node = containerRef.current;
    if (!node) return;

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Tab') return;
      const activeDialog = document.activeElement?.closest('[aria-modal="true"]');
      if (activeDialog && activeDialog !== node) return;
      const focusable = Array.from(
        node.querySelectorAll<HTMLElement>(
          'button:not([disabled]), summary, [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ),
      );
      if (focusable.length === 0) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (e.shiftKey) {
        if (document.activeElement === first || !node.contains(document.activeElement)) {
          e.preventDefault();
          last.focus();
        }
      } else if (document.activeElement === last || !node.contains(document.activeElement)) {
        e.preventDefault();
        first.focus();
      }
    };

    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [active, containerRef]);
}

const teamStrategy: Record<CharterId, string> = {
  hearthwardens: 'Hold a crossing with Badgers and send Hares to relight posts.',
  riverfolk: 'Set Otters at a creek crossing and cover it with Squirrels.',
  foragers: 'Invest in berry patches while your animals cover the approaches.',
  lampliters: 'Reach landmarks early and post Hares near vulnerable lanterns.',
};

export function Overlays(props: OverlaysProps) {
  const {
    snapshot, bestStats, onStartGame, onStartDaily, onResume, onResumeDaily, dailyDate, dailyBest,
    onReturnToTitle, onSelectCharter, onTogglePact, onOpenShortCampaign, onExitShortCampaign, onOpenTrailcraft,
  } = props;
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const [titleStep, setTitleStep] = useState<'menu' | 'charter'>('menu');
  const hasWon = (bestStats?.wins ?? 0) > 0;
  const canChooseTeam = hasWon || (bestStats?.attempts ?? 0) > 0 || (bestStats?.bestDay ?? 1) > 1;
  const choosingTeam = !snapshot.shortCampaign && snapshot.phase === 'TITLE' && titleStep === 'charter';
  useModalFocusTrap(choosingTeam, dialogRef);

  function startTeamRun() {
    setTitleStep('menu');
    onStartGame();
  }

  function chooseTeamFromEnding() {
    setTitleStep(snapshot.shortCampaign ? 'menu' : 'charter');
    onReturnToTitle();
  }

  useEffect(() => {
    if (!choosingTeam) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setTitleStep('menu');
      } else if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
        event.preventDefault();
        const index = ALL_CHARTER_IDS.indexOf(snapshot.charterId);
        const delta = event.key === 'ArrowRight' ? 1 : -1;
        const nextIndex = (index + delta + ALL_CHARTER_IDS.length) % ALL_CHARTER_IDS.length;
        onSelectCharter?.(ALL_CHARTER_IDS[nextIndex]);
        dialogRef.current?.querySelectorAll<HTMLButtonElement>('.hl-charter-card')[nextIndex]?.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [choosingTeam, snapshot.charterId, onSelectCharter]);

  if (snapshot.phase === 'DAY_PHASE' || snapshot.phase === 'NIGHT_PHASE') return null;

  /* ==================== FRAMELESS STORYBOOK TITLE ==================== */
  if (snapshot.phase === 'TITLE') {
    if (snapshot.shortCampaign) {
      return (
        <div role="dialog" aria-label="Short Campaign" className="hl-title-overlay">
          <div className="hl-title-crest">
            <div className="hl-title-ornament" aria-hidden="true"><HearthIcon size={34} /></div>
            <h1 className="hl-title-wordmark">Short Campaign</h1>
            <p className="hl-title-tagline">Hold the Hearth for {snapshot.maxDays} nights.</p>
          </div>
          <div className="hl-title-bottom">
            {hasWon && <div className="hl-title-actions" role="group" aria-label="Starting team">
              {SHORT_CAMPAIGN_CHARTERS.map(id => (
                <button type="button" key={id}
                  className={`storybook-btn hl-daily-btn${snapshot.charterId === id ? ' storybook-btn--amber' : ''}`}
                  aria-pressed={snapshot.charterId === id} title={CHARTER_SPECS[id].description}
                  onClick={() => onSelectCharter?.(id)}>
                  {CHARTER_SPECS[id].name}
                </button>
              ))}
            </div>}
            <div className="hl-title-actions">
              {onResume && <button type="button" autoFocus className="storybook-btn hl-daily-btn" onClick={onResume}>Resume</button>}
              {SHORT_CAMPAIGN_MAPS.map(({ seed, archetype }, index) => (
                <button type="button" autoFocus={!onResume && index === 0} key={seed}
                  className="storybook-btn hl-daily-btn" onClick={() => onStartGame(seed)}>
                  {MAP_ARCHETYPE_LABELS[archetype]}
                </button>
              ))}
              <button type="button" className="storybook-btn hl-daily-btn" onClick={() => onStartGame()}>Random map</button>
              {onExitShortCampaign && <button type="button" className="storybook-btn hl-daily-btn" onClick={onExitShortCampaign}>Back</button>}
            </div>
          </div>
        </div>
      );
    }
    if (choosingTeam) {
      return (
        <div
          ref={dialogRef}
          role="dialog"
          aria-modal="true"
          aria-label="Choose Your Team"
          className="hl-charter-overlay"
        >
          <div className="hl-charter-sheet">
            <div className="hl-charter-header">
              <h2 className="hl-charter-heading">Choose Your Team</h2>
              <p className="hl-charter-sub">
                Start with two pairs of animals and a unique Charm for the run.
              </p>
            </div>

            <div className="hl-charter-grid" role="group" aria-label="Starting Team">
              {ALL_CHARTER_IDS.map((id, idx) => {
                const spec = CHARTER_SPECS[id];
                const boon = spec.startingBoon ? BOON_SPECS[spec.startingBoon] : undefined;
                const firstAnimal = SQUAD_SPECS[spec.starterSquads[0]];
                const secondAnimal = SQUAD_SPECS[spec.starterSquads[1]];
                const selected = snapshot.charterId === id;
                const frameClass = CHARTER_CARD_COPY[id].frameClass;
                const bestPact = bestStats?.charterBestPacts?.[id];
                const tilt = [-1.1, 0.45, -0.4, 1.05][idx % 4];
                return (
                  <button
                    key={id}
                    type="button"
                    aria-pressed={selected}
                    style={selected ? undefined : { transform: `rotate(${tilt}deg)` }}
                    className={`hl-charter-card${selected ? ' is-selected' : ''}`}
                    onClick={() => onSelectCharter?.(id)}

                  >
                    {bestPact !== undefined && (
                      <span
                        className="hl-charter-crown hl-tnum"
                        title={
                          bestPact > 0
                            ? `Won with ${bestPact} Challenge${bestPact === 1 ? '' : 's'}`
                            : 'Team won!'
                        }
                        aria-label={
                          bestPact > 0
                            ? `Won with ${bestPact} challenges`
                            : 'Won'
                        }
                      >
                        <HearthIcon size={11} />
                        {bestPact > 0 && <span>+{bestPact}</span>}
                      </span>
                    )}
                    {selected && (
                      <span className="hl-charter-selected-mark" aria-hidden="true">
                        ✓
                      </span>
                    )}

                    <div className={`hl-card-frame hl-card-frame--${frameClass}`}>
                      <div className="hl-card-art-window hl-charter-art-window" aria-hidden="true">
                        <span className="hl-charter-portrait is-back">
                          <SquadPortrait species={spec.starterSquads[0]} size={88} />
                        </span>
                        <span className="hl-charter-portrait is-front">
                          <SquadPortrait species={spec.starterSquads[1]} size={88} />
                        </span>
                      </div>

                      <span className="hl-card-name-ribbon hl-charter-name-ribbon">
                        {spec.name}
                      </span>

                      <span
                        className="hl-charter-pair-roles"
                        title={`${firstAnimal.name} (${firstAnimal.role}) + ${secondAnimal.name} (${secondAnimal.role})`}
                      >
                        {firstAnimal.name} · {secondAnimal.name}
                      </span>

                      {boon && (
                        <span className="hl-charter-blessing" title={boon.description}>
                          <BoonIcon boonId={boon.id} size={13} />
                          <span>{boon.name}</span>
                        </span>
                      )}

                      <div className="hl-card-text-box hl-charter-text-box">
                        <CharterCardEffects charterId={id} className="hl-charter-desc" />
                      </div>

                      <span className="hl-team-strategy">{teamStrategy[id]}</span>
                    </div>
                  </button>
                );
              })}
            </div>

            {hasWon && (
              <div className="hl-pact-bar" role="group" aria-label="Optional Hard Mode Challenges">
                <span className="hl-pact-label">Challenges</span>
                {ALL_PACT_IDS.map((pactId) => {
                  const pact = PACT_SPECS[pactId];
                  const active = snapshot.activePacts.includes(pactId);
                  return (
                    <button
                      key={pactId}
                      type="button"
                      aria-pressed={active}
                      title={pact.shortDesc}
                      className={`hl-pact-chip${active ? ' is-active' : ''}`}
                      onClick={() => onTogglePact?.(pactId)}
                    >
                      <span className="hl-pact-name">{pact.name}</span>
                      <span className="hl-pact-desc">{pact.shortDesc}</span>
                    </button>
                  );
                })}
              </div>
            )}

            <div className="hl-title-actions">
              <button
                type="button"
                onClick={() => setTitleStep('menu')}
                className="storybook-btn hl-daily-btn"
              >
                Back
              </button>
              <button
                type="button"
                autoFocus
                data-primary-action="true"
                onClick={startTeamRun}
                aria-label={`Start with ${CHARTER_SPECS[snapshot.charterId].name}${
                  snapshot.activePacts.length > 0
                    ? ` and ${snapshot.activePacts.length} challenge${snapshot.activePacts.length === 1 ? '' : 's'}`
                    : ''
                }`}
                className="storybook-btn storybook-btn--bell hl-overlay-btn hl-title-play-btn"
              >
                {snapshot.activePacts.length > 0
                  ? `Start · +${snapshot.activePacts.length} Challenge${snapshot.activePacts.length === 1 ? '' : 's'}`
                  : 'Start'}
              </button>
            </div>
          </div>
        </div>
      );
    }

    return (
      <div
        role="dialog"
        aria-label="The Unfaded Wood Title Screen"
        className="hl-title-overlay"
      >
        <div className="hl-title-crest">
          <div className="hl-title-ornament" aria-hidden="true">
            <span className="hl-title-rule" />
            <HearthIcon size={34} />
            <span className="hl-title-rule is-right" />
          </div>
          <h1 className="hl-title-wordmark">
            <span className="hl-title-wordmark-the">The</span>{' '}Unfaded Wood
          </h1>
          <p className="hl-title-tagline">
            Light the lanterns. Hold the night.
          </p>
        </div>

        <div className="hl-title-bottom">
          <div className="hl-title-actions">
            <button
              type="button"
              autoFocus
              data-primary-action="true"
              onClick={onResume ?? (canChooseTeam ? () => setTitleStep('charter') : startTeamRun)}
              className="storybook-btn storybook-btn--bell hl-overlay-btn hl-title-play-btn"
            >
              {onResume ? 'Resume' : 'Play'}
            </button>
            {onResume && (
              <button type="button" className="storybook-btn hl-daily-btn" onClick={canChooseTeam ? () => setTitleStep('charter') : startTeamRun}>
                New run
              </button>
            )}
            {onStartDaily && (
              <button type="button" className="storybook-btn hl-daily-btn" onClick={onResumeDaily ?? onStartDaily}>
                {onResumeDaily ? 'Resume Daily Map' : 'Daily Map'}
              </button>
            )}
            {onOpenTrailcraft && (
              <button type="button" className="storybook-btn storybook-btn--amber hl-daily-btn" onClick={onOpenTrailcraft}>
                Trailcraft
              </button>
            )}
            {onOpenShortCampaign && (
              <button type="button" className="storybook-btn hl-daily-btn" onClick={onOpenShortCampaign}>
                Short Campaign
              </button>
            )}
          </div>
          {onStartDaily && dailyDate && (
            <div className="hl-title-daily-info">
              <span><time dateTime={dailyDate}>{dailyDate} UTC</time> · {CHARTER_SPECS.hearthwardens.name} · No challenges</span>
              {dailyBest && <span>Best today · {dailyBest}</span>}
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <RunOverlay
      key={`${snapshot.phase}-${snapshot.day}`}
      {...props}
      onChooseTeam={onSelectCharter && (!snapshot.shortCampaign || hasWon) ? chooseTeamFromEnding : undefined}
      onReturnToTitle={() => {
        setTitleStep('menu');
        onReturnToTitle();
      }}
    />
  );
}

function RunOverlay({
  snapshot, bestStats, onContinueFromDawn, onRestart, onReplay, onReturnToTitle, onCompareOpening,
  onPickBoon, onPickSpecial, onPickDraft, onSkipDraft, onContinueEndless, onChooseTeam, isDailyRun, dailyDate, dailyBest,
}: OverlaysProps & { onChooseTeam?: () => void }) {
  const isDawn = snapshot.phase === 'DAWN_PHASE';
  const isVictory = snapshot.phase === 'VICTORY';
  const [mode, setMode] = useState<'intro' | 'panel' | 'board'>(isVictory ? 'intro' : 'panel');
  const [restoreFocus, setRestoreFocus] = useState(false);
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const viewButtonRef = useRef<HTMLButtonElement | null>(null);
  const returnButtonRef = useRef<HTMLButtonElement | null>(null);
  const inspectLabel = isDawn ? 'View board' : isVictory ? 'View village' : 'Review last night';
  const returnLabel = isDawn ? 'Back to dawn' : 'Back to results';
  const breach = snapshot.lastBreach;
  const showBreach = !isDawn && !isVictory && breach && breach.path.length > 1;

  useModalFocusTrap(mode === 'panel', dialogRef);

  useEffect(() => {
    if (mode !== 'intro') return;
    const delay = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 1200;
    const timer = window.setTimeout(() => setMode('panel'), delay);
    return () => window.clearTimeout(timer);
  }, [mode]);

  useEffect(() => {
    if (mode === 'board') returnButtonRef.current?.focus();
    if (mode === 'panel') {
      if (restoreFocus) viewButtonRef.current?.focus();
      else dialogRef.current?.focus();
    }
  }, [mode, restoreFocus]);

  function showBoard() {
    setRestoreFocus(true);
    setMode('board');
  }

  function handleOverlayKey(event: React.KeyboardEvent) {
    if (event.key === 'Enter' || event.key === ' ') event.stopPropagation();
    if (event.key !== 'Escape') return;
    event.preventDefault();
    event.stopPropagation();
    setMode(mode === 'board' ? 'panel' : 'board');
    setRestoreFocus(true);
  }

  if (mode !== 'panel') {
    return (
      <div className="hl-board-review" onKeyDown={handleOverlayKey}>
        {showBreach && (
          <figure className="hl-breach-card">
            <BreachRoute path={breach.path} landmarks={snapshot.landmarks} hearthPos={snapshot.hearthPos} />
            <figcaption>{breach.edge[0].toUpperCase() + breach.edge.slice(1)} approach to the Hearth</figcaption>
          </figure>
        )}
        <button
          type="button"
          ref={returnButtonRef}
          className="storybook-btn hl-board-return"
          onClick={() => setMode('panel')}
        >
          {mode === 'intro' ? 'See victory' : returnLabel}
        </button>
      </div>
    );
  }

  const viewButton = (
    <button ref={viewButtonRef} type="button" className="storybook-btn hl-replay-option" onClick={showBoard}>
      {inspectLabel}
    </button>
  );
  const litCount = snapshot.landmarks.filter((landmark) => landmark.isLit).length;
  const nightDamage = snapshot.nightHearthDamage;
  const damageText = nightDamage === undefined ? null : nightDamage === 0 ? 'Hearth untouched' : `Hearth lost ${nightDamage} HP`;
  const campaign = snapshot.campaignVictoryPath;
  const diagnosis = isDawn || isVictory ? null : defeatDiagnosis(snapshot);
  const report = snapshot.dawnReport;
  const nextDay = (report?.dayCompleted ?? snapshot.day) + 1;
  const mustPickCharm = snapshot.pendingBoonChoices.length > 0;
  const mustPickCard = snapshot.pendingSpecialChoices.length > 0;
  const mustPickDraft = (snapshot.pendingDraftChoices?.length ?? 0) > 0;
  const hasChoices = mustPickCharm || mustPickCard || mustPickDraft;
  const extraBerries = getAlternateOpeningBerries(snapshot.startingBerries);
  const allowExtra = !isVictory && !isDailyRun && onCompareOpening && extraBerries > snapshot.startingBerries;
  const heading = snapshot.endlessMode ? `Endless · Day ${nextDay}` : `Morning of Day ${nextDay}`;

  return (
    <div className={`hl-run-overlay${isDawn ? ' is-dawn' : isVictory ? ' is-victory' : ' is-defeat'}`}>
      <div
        className={`parchment-panel hl-journal-card hl-run-sheet${isDawn ? ' hl-dawn-card' : ''}${isDawn && hasChoices ? ' has-choices' : ''}`}
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="hl-run-overlay-title"
        tabIndex={-1}
        onKeyDown={handleOverlayKey}
      >
        {isDawn ? (
          <>
            <header className="hl-run-heading">
              <h2 id="hl-run-overlay-title">{heading}</h2>
              {snapshot.nightSummary && <p>{snapshot.nightSummary}</p>}
            </header>
            <div className="hl-dawn-totals">
              {damageText && <span>{damageText}</span>}
              <span><HearthIcon size={18} /> <span className="hl-tnum">{snapshot.hearthHp}/{snapshot.hearthMaxHp} HP</span></span>
              {report && <span><BerryIcon size={18} /> <strong>+{report.totalBerriesEarned} earned</strong></span>}
            </div>
            <div className="hl-run-actions">{viewButton}</div>
            {snapshot.nextWave && <TomorrowPreview plan={snapshot.nextWave} hearthPos={snapshot.hearthPos} />}
            <DawnLedger snapshot={snapshot} />
            <DawnChoices
              snapshot={snapshot}
              onPickBoon={onPickBoon}
              onPickSpecial={onPickSpecial}
              onPickDraft={onPickDraft}
              onSkipDraft={onSkipDraft}
            />
            <div className="hl-run-actions">
              <button
                type="button"
                disabled={hasChoices}
                data-primary-action="true"
                onClick={onContinueFromDawn}
                className="storybook-btn storybook-btn--amber hl-overlay-btn hl-modal-cta"
              >
                {mustPickCharm ? 'Pick a charm above' : mustPickDraft ? 'Pick or skip a card above' : mustPickCard ? 'Pick a card above' : `Begin Day ${nextDay}`}
              </button>
            </div>
          </>
        ) : (
          <>
            {isVictory ? <VictoryKeepsake snapshot={snapshot} /> : (
              <header className="hl-run-heading">
                <h2 id="hl-run-overlay-title">The Hearth Went Out</h2>
                <p>{diagnosis?.sentence}</p>
              </header>
            )}
            <div className="hl-ending-stats">
              <span>{snapshot.endlessMode ? 'Endless Night' : isVictory ? 'Victory on Day' : 'Night'} {snapshot.day}</span>
              {isVictory && <span><HearthIcon size={18} /> {snapshot.hearthHp}/{snapshot.hearthMaxHp} Hearth HP</span>}
              {isVictory && <span><BerryIcon size={18} /> {snapshot.berries} berries</span>}
              {!isVictory && nightDamage !== undefined && <span>{nightDamage} Hearth damage that night</span>}
              {snapshot.landmarks.length > 0 && <span>{litCount}/{snapshot.landmarks.length} landmarks lit</span>}
            </div>
            {snapshot.endlessMode && campaign && <p className="hl-campaign-result">Campaign won · {victoryResult[campaign]}</p>}
            {diagnosis && <p className="hl-gameover-tip">{diagnosis.tip}</p>}
            <div className="hl-run-actions">
              {isVictory ? viewButton : (
                <button
                  type="button"
                  data-primary-action="true"
                  onClick={onReplay}
                  className="storybook-btn storybook-btn--bell hl-overlay-btn hl-modal-cta"
                >
                  Retry same map
                </button>
              )}
            </div>
            <div className="hl-replay-options">
              {!isVictory && viewButton}
              {isVictory && <button type="button" className="storybook-btn hl-replay-option" onClick={onReplay}>Replay same map</button>}
              {onChooseTeam ? (
                <button type="button" className="storybook-btn hl-replay-option" onClick={onChooseTeam}>Choose team</button>
              ) : (
                <button type="button" className="storybook-btn hl-replay-option" onClick={onRestart}>New map</button>
              )}
              <button type="button" className="storybook-btn hl-replay-option" onClick={onReturnToTitle}>Title</button>
            </div>
            {allowExtra && (
              <div className="hl-extra-retry">
                <button type="button" className="storybook-btn hl-replay-option" onClick={onCompareOpening}>
                  Retry with extra berries
                </button>
                <small>Start with {extraBerries} berries. Counts toward your regular records.</small>
              </div>
            )}
            {isVictory && onContinueEndless && (
              <div className="hl-extra-retry">
                <button type="button" className="storybook-btn hl-replay-option" onClick={onContinueEndless}>
                  Continue in Endless
                </button>
                <small>Keep building in this village and face waves until the Hearth falls.</small>
              </div>
            )}
            {isDailyRun ? <DailyResult snapshot={snapshot} dailyDate={dailyDate} dailyBest={dailyBest} /> : (
              <>
                <RunMetadata snapshot={snapshot} />
                {!isVictory && bestStats && bestStats.bestDay > 1 && !snapshot.endlessMode && (
                  <p className="hl-run-meta">Best day reached · Day {bestStats.bestDay}</p>
                )}
              </>
            )}
          </>
        )}
      </div>
    </div>
  );
}
