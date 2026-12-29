import React from 'react';
import {
  TRAIL_DEFAULT_SEEDS,
  TRAIL_KEEPERS,
  TRAIL_KEEPER_IDS,
  TRAIL_RELIC_SPECS,
  TRAIL_SPECIAL_SPECS,
} from '../game/trailRules';
import type { TrailKeeperId, TrailSnapshot } from '../game/trailTypes';
import {
  BellIcon,
  BerryIcon,
  HearthIcon,
  PauseIcon,
  PlayIcon,
  ResetCameraIcon,
  SoundOffIcon,
  SoundOnIcon,
  SquadPortrait,
  TileCardArt,
} from './icons';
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
}

const CARD_KIND_LABELS: Record<string, string> = {
  trail: 'Trail',
  lantern: 'Lantern',
  acorn: 'Acorn',
  hive: 'Hive',
  patch: 'Patch',
};

export const TrailcraftHud: React.FC<TrailcraftHudProps> = ({
  snap,
  selectedSeed,
  selectedKeeper,
  onSelectSeed,
  onSelectKeeper,
  onPlay,
  onExit,
  onPocket,
  onSkip,
  onBuyTile,
  onRingBell,
  onContinueDawn,
  onPickDraft,
  onSkipDraft,
  onCancelLanternMove,
  onToggleSpeed,
  onTogglePause,
  onToggleMute,
  onResetCamera,
  onRestart,
  onReplayMap,
  onNewRun,
  onBackToTitle,
}) => {
  const isNight = snap.phase === 'NIGHT_PHASE';
  const isDay = snap.phase === 'DAY_PHASE';
  const isTitle = snap.phase === 'TITLE';
  const isDawn = snap.phase === 'DAWN_PHASE';
  const isVictory = snap.phase === 'VICTORY';
  const isGameOver = snap.phase === 'GAME_OVER';

  const activeKeeper = TRAIL_KEEPERS[snap.keeperId];
  const queueDone = snap.queueRemaining === 0;
  const placedCount = Math.max(0, snap.queueTotal - snap.queueRemaining);
  const canAffordPocket = snap.pocketCard !== null || snap.berries >= snap.pocketCost;
  const canAffordSkip = snap.activeCardUnplaceable || snap.berries >= snap.skipCost;

  const waveTitle = snap.wavePlan.nightTitle ?? snap.wavePlan.forecastTag ?? `Night ${snap.day}`;
  const nightPct = Math.max(0, Math.min(100, Math.round(snap.nightProgress * 100)));

  return (
    <div className={`tc-hud-layer${isNight ? ' is-night' : ''}`}>
      {/* ========================= TITLE OVERLAY ========================= */}
      {isTitle && (
        <div className="tc-title-overlay">
          <div className="tc-title-crest">
            <h1>Trailcraft</h1>
            <p className="tc-title-tagline">Light the woods. Carve the trail.</p>
          </div>

          <div className="tc-title-dock tc-paper">
            <div className="tc-keeper-grid" role="radiogroup" aria-label="Choose a Keeper">
              {TRAIL_KEEPER_IDS.map((id) => {
                const spec = TRAIL_KEEPERS[id];
                const selected = selectedKeeper === id;
                return (
                  <button
                    key={id}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    className={`tc-keeper-card${selected ? ' is-selected' : ''}`}
                    style={{ '--keeper-accent': spec.accent } as React.CSSProperties}
                    onClick={() => onSelectKeeper(id)}
                  >
                    <span className="tc-keeper-portrait">
                      <SquadPortrait species={id} active={selected} size={42} />
                    </span>
                    <span className="tc-keeper-name">{spec.name}</span>
                    <span className="tc-keeper-tag">{spec.tagline}</span>
                    <span className="tc-keeper-desc">{spec.shortDesc}</span>
                  </button>
                );
              })}
            </div>

            <div className="tc-title-row">
              <div className="tc-seed-strip" role="group" aria-label="Choose map">
                <span className="tc-seed-label">Map</span>
                {TRAIL_DEFAULT_SEEDS.map((entry) => (
                  <button
                    key={entry.seed}
                    type="button"
                    className={`tc-seed-btn${selectedSeed === entry.seed ? ' is-selected' : ''}`}
                    onClick={() => onSelectSeed(entry.seed)}
                  >
                    {entry.label}
                  </button>
                ))}
                <button
                  type="button"
                  className={`tc-seed-btn${selectedSeed === null ? ' is-selected' : ''}`}
                  onClick={() => onSelectSeed(null)}
                >
                  Random
                </button>
              </div>

              <div className="tc-title-actions">
                <button type="button" className="tc-btn tc-btn-primary tc-btn-play" onClick={onPlay}>
                  Play
                </button>
                {onExit && (
                  <button type="button" className="tc-btn tc-btn-ghost" onClick={onExit}>
                    Back
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ==================== TOP BAR (DAY & NIGHT) ==================== */}
      {(isDay || isNight || isDawn) && (
        <div className="tc-top-bar">
          <div className="tc-stats-strip tc-paper tc-adaptive">
            <span className="tc-stat tc-stat-day">
              Day {snap.day} / {snap.maxDays}
            </span>
            <span className="tc-stat" title="Hearth HP">
              <HearthIcon size={17} />
              <span>
                {snap.hearthHp}/{snap.hearthMaxHp}
              </span>
            </span>
            <span className="tc-stat" title={isDay ? 'Berries (estimated dawn income)' : 'Berries'}>
              <BerryIcon size={17} />
              <span>{snap.berries}</span>
              {isDay && snap.estimatedIncome > 0 && (
                <span className="tc-stat-income">+{snap.estimatedIncome}</span>
              )}
            </span>
            <span className="tc-stat" title="Total trail length">
              <span className="tc-stat-muted">Trail</span> {snap.totalTrailLength}
            </span>
            <span className="tc-stat" title="Loops closed">
              <span className="tc-stat-muted">Loops</span> {snap.loopCount}
            </span>
            {snap.snuffedLanternCount > 0 && (
              <span
                className="tc-stat tc-stat-warn"
                title={`Click a snuffed lantern to relight (${snap.relightCost} berries)`}
              >
                {snap.snuffedLanternCount} snuffed
              </span>
            )}
          </div>

          <div className="tc-top-right">
            <div className="tc-keeper-chip tc-paper tc-adaptive" title={`${activeKeeper.name}: ${activeKeeper.shortDesc}`}>
              <span className="tc-keeper-chip-portrait">
                <SquadPortrait species={snap.keeperId} size={24} />
              </span>
              <span>{activeKeeper.name}</span>
            </div>

            {snap.relics.map((relicId) => {
              const relic = TRAIL_RELIC_SPECS[relicId];
              return (
                <span key={relicId} className="tc-relic-chip" title={relic.shortDesc}>
                  {relic.name}
                </span>
              );
            })}

            <div className="tc-control-group">
              {isNight && (
                <button
                  type="button"
                  className="tc-btn tc-btn-icon tc-adaptive"
                  onClick={onToggleSpeed}
                  title="Toggle speed (1 or 2)"
                >
                  {snap.speedPreference}×
                </button>
              )}
              <button
                type="button"
                className="tc-btn tc-btn-icon tc-adaptive"
                onClick={onResetCamera}
                title="Reset camera"
                aria-label="Reset camera"
              >
                <ResetCameraIcon size={16} />
              </button>
              <button
                type="button"
                className="tc-btn tc-btn-icon tc-adaptive"
                onClick={onToggleMute}
                title={snap.muted ? 'Unmute audio' : 'Mute audio'}
                aria-label={snap.muted ? 'Unmute audio' : 'Mute audio'}
              >
                {snap.muted ? <SoundOffIcon size={16} /> : <SoundOnIcon size={16} />}
              </button>
              <button
                type="button"
                className="tc-btn tc-btn-icon tc-adaptive"
                onClick={onRestart}
                title="Restart this map"
              >
                Restart
              </button>
              <button
                type="button"
                className="tc-btn tc-btn-icon tc-adaptive"
                onClick={onBackToTitle}
                title="Back to Title"
              >
                Title
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ==================== BOTTOM ZONE (DAY / NIGHT) ==================== */}
      {(isDay || isNight) && (
        <div className="tc-bottom-zone">
          {isDay && (
            <>
              <div className="tc-hint-row">
                {snap.movingLanternFrom && (
                  <div className="tc-hint-pill is-lantern-perk">
                    <span>Moving Lantern — click a lit or tethered tile (Esc cancels)</span>
                    <button type="button" className="tc-hint-cancel" onClick={onCancelLanternMove}>
                      Cancel
                    </button>
                  </div>
                )}
                {!snap.movingLanternFrom && snap.freeLanternMovesLeft > 0 && (
                  <div className="tc-hint-pill is-lantern-perk">
                    Free Lantern move ready
                  </div>
                )}
                {snap.hoverInfo && (
                  <div className={`tc-hint-pill${snap.hoverInfo.valid ? '' : ' is-invalid'}`}>
                    {snap.hoverInfo.valid
                      ? snap.hoverInfo.hints.join(' · ')
                      : snap.hoverInfo.reason ?? 'Cannot place here'}
                  </div>
                )}
              </div>

              <div className="tc-day-dock tc-paper">
                {/* Active Card */}
                {snap.activeCard ? (
                  <div className={`tc-active-card${snap.activeCard.specialId ? ' is-special' : ''}`}>
                    <div className="tc-active-art">
                      <TileCardArt tileId={snap.activeCard.tileId} size={56} />
                    </div>
                    <div className="tc-active-copy">
                      <div className="tc-card-kind-row">
                        <span className={`tc-kind-badge${snap.activeCard.specialId ? ' is-special' : ''}`}>
                          {snap.activeCard.specialId ? 'Special' : CARD_KIND_LABELS[snap.activeCard.kind] ?? snap.activeCard.kind}
                        </span>
                        <span className="tc-queue-pips">
                          {placedCount} / {snap.queueTotal} placed
                        </span>
                      </div>
                      <span className="tc-card-title">{snap.activeCard.name}</span>
                      <span className="tc-card-desc">{snap.activeCard.shortDesc}</span>
                    </div>
                  </div>
                ) : (
                  <div className="tc-active-card is-empty">
                    <span>All tiles placed — Ring the Bell!</span>
                  </div>
                )}

                {/* Upcoming Queue Peek (all remaining cards today) */}
                {snap.upcomingCards.length > 0 && (
                  <div className="tc-upcoming-strip" aria-label="Upcoming cards today">
                    <span className="tc-next-label">Next</span>
                    <div className="tc-upcoming-list">
                      {snap.upcomingCards.map((card, idx) => (
                        <div
                          key={card.uid}
                          className={`tc-next-peek${idx === 0 ? ' is-first' : ''}${card.specialId ? ' is-special' : ''}`}
                          title={`${card.name} — ${card.shortDesc}`}
                        >
                          <div className="tc-active-art is-next">
                            <TileCardArt tileId={card.tileId} size={34} />
                          </div>
                          <span className="tc-next-name">{card.name}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Actions: Pocket, Skip, +1 Tile, Ring Bell */}
                <div className="tc-dock-actions">
                  <div className="tc-action-stack">
                    <button
                      type="button"
                      className={`tc-btn tc-btn-pocket${snap.pocketCard ? ' has-card' : ''}`}
                      onClick={onPocket}
                      disabled={(!snap.activeCard && !snap.pocketCard) || !canAffordPocket}
                      title={
                        snap.pocketCard
                          ? `Swap with ${snap.pocketCard.name} (Free)`
                          : `Reserve active card in pocket (${snap.pocketCost} berry)`
                      }
                    >
                      <span>
                        {snap.pocketCard
                          ? `Swap: ${snap.pocketCard.name}`
                          : `Pocket (${snap.pocketCost})`}
                      </span>
                      <span className="tc-hotkey">P</span>
                    </button>

                    <div className="tc-action-subrow">
                      <button
                        type="button"
                        className={`tc-btn tc-btn-skip${snap.activeCardUnplaceable ? ' is-free' : ''}`}
                        onClick={onSkip}
                        disabled={!snap.activeCard || !canAffordSkip}
                        title={
                          snap.activeCardUnplaceable
                            ? 'No legal tiles — skip for free'
                            : `Skip active card (${snap.skipCost} berries)`
                        }
                      >
                        <span>
                          {snap.activeCardUnplaceable ? 'Skip (Free)' : `Skip (${snap.skipCost})`}
                        </span>
                        <span className="tc-hotkey">S</span>
                      </button>

                      <button
                        type="button"
                        className="tc-btn tc-btn-buy"
                        onClick={onBuyTile}
                        disabled={snap.berries < snap.buyTileCost}
                        title={`Draw 1 extra tile into today's queue (${snap.buyTileCost} berries)`}
                      >
                        <span>+1 Tile ({snap.buyTileCost})</span>
                        <span className="tc-hotkey">B</span>
                      </button>
                    </div>
                  </div>

                  <button
                    type="button"
                    className={`tc-btn tc-btn-primary tc-btn-bell${queueDone ? ' is-ready' : ''}`}
                    onClick={onRingBell}
                    disabled={!queueDone}
                    title={queueDone ? 'Ring the bell to start Night (Space)' : 'Place or skip remaining cards first'}
                  >
                    <BellIcon size={22} />
                    <span>Ring Bell</span>
                    {!queueDone && <span className="tc-bell-sub">{snap.queueRemaining} left</span>}
                  </button>
                </div>
              </div>
            </>
          )}

          {isNight && (
            <div className="tc-night-bar tc-paper tc-adaptive">
              <div className="tc-night-meta">
                <div className="tc-night-title-row">
                  <span className="tc-night-title">{waveTitle}</span>
                  <span className="tc-night-count">
                    {snap.enemiesRemaining} / {snap.enemiesTotal}
                  </span>
                </div>
                <div className="tc-progress-track" aria-label="Night wave progress">
                  <div className="tc-progress-fill" style={{ width: `${nightPct}%` }} />
                </div>
              </div>

              <div className="tc-night-controls">
                <button
                  type="button"
                  className="tc-btn tc-btn-icon tc-adaptive"
                  onClick={onTogglePause}
                  title={snap.isPaused ? 'Resume (Space)' : 'Pause (Space)'}
                  aria-label={snap.isPaused ? 'Resume' : 'Pause'}
                >
                  {snap.isPaused ? <PlayIcon size={14} /> : <PauseIcon size={14} />}
                </button>
                <button
                  type="button"
                  className="tc-btn tc-btn-icon tc-adaptive"
                  onClick={onToggleSpeed}
                  title="Toggle speed (1 or 2)"
                >
                  {snap.speedPreference}×
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ==================== DAWN REPORT & DRAFT ==================== */}
      {isDawn && snap.dawnReport && (
        <div className="tc-overlay-backdrop">
          <div className={`tc-sheet tc-paper${snap.draftChoices.length > 0 ? ' has-draft' : ''}`}>
            <div className="tc-sheet-head">
              <h2>Dawn after Night {snap.dawnReport.dayCompleted}</h2>
              <p>Harvest tallied from lit trails and berry patches.</p>
            </div>

            <div className="tc-ledger">
              <div className="tc-ledger-row">
                <span>Base income</span>
                <strong>+{snap.dawnReport.baseIncome}</strong>
              </div>
              {snap.dawnReport.patchYield > 0 && (
                <div className="tc-ledger-row">
                  <span>Berry patches ({snap.dawnReport.patchCount})</span>
                  <strong>+{snap.dawnReport.patchYield}</strong>
                </div>
              )}
              {snap.dawnReport.creekBonus > 0 && (
                <div className="tc-ledger-row">
                  <span>Creek bonus</span>
                  <strong>+{snap.dawnReport.creekBonus}</strong>
                </div>
              )}
              {snap.dawnReport.richSoilBonus > 0 && (
                <div className="tc-ledger-row">
                  <span>Rich soil bonus</span>
                  <strong>+{snap.dawnReport.richSoilBonus}</strong>
                </div>
              )}
              {snap.dawnReport.loopBonus > 0 && (
                <div className="tc-ledger-row">
                  <span>Loops bonus ({snap.dawnReport.loopsClosed})</span>
                  <strong>+{snap.dawnReport.loopBonus}</strong>
                </div>
              )}
              {(snap.dawnReport.watermillBonus > 0 || snap.dawnReport.millwheelBonus > 0) && (
                <div className="tc-ledger-row">
                  <span>Mill bonus</span>
                  <strong>+{snap.dawnReport.watermillBonus + snap.dawnReport.millwheelBonus}</strong>
                </div>
              )}
              {snap.dawnReport.crowTitheBonus > 0 && (
                <div className="tc-ledger-row">
                  <span>Crow Tithe</span>
                  <strong>+{snap.dawnReport.crowTitheBonus}</strong>
                </div>
              )}
              {snap.dawnReport.patchesRaided > 0 && (
                <div className="tc-ledger-row is-warn">
                  <span>Patches raided</span>
                  <strong>{snap.dawnReport.patchesRaided}</strong>
                </div>
              )}
              {snap.dawnReport.patchesUnlit > 0 && (
                <div className="tc-ledger-row is-warn">
                  <span>Patches unlit</span>
                  <strong>{snap.dawnReport.patchesUnlit}</strong>
                </div>
              )}
              {snap.dawnReport.lanternsSnuffed > 0 && (
                <div className="tc-ledger-row is-warn">
                  <span>Lanterns snuffed</span>
                  <strong>{snap.dawnReport.lanternsSnuffed}</strong>
                </div>
              )}
              <div className="tc-ledger-row is-total">
                <span>Total earned</span>
                <span className="tc-ledger-total-val">
                  <BerryIcon size={17} />+{snap.dawnReport.totalEarned}
                </span>
              </div>
            </div>

            {snap.draftChoices.length > 0 ? (
              <div className="tc-draft-section">
                <h3>Choose a Reward</h3>
                <div className="tc-draft-grid">
                  {snap.draftChoices.map((choice, idx) => {
                    const isRelic = choice.kind === 'relic';
                    const cardSpec = choice.kind === 'card' ? TRAIL_SPECIAL_SPECS[choice.specialId] : null;
                    return (
                      <button
                        key={isRelic ? choice.relicId : choice.specialId}
                        type="button"
                        className={`tc-draft-card${isRelic ? ' is-relic' : ''}`}
                        onClick={() => onPickDraft(idx)}
                      >
                        <div className="tc-card-kind-row">
                          <span className={`tc-kind-badge${isRelic ? ' is-relic' : ' is-special'}`}>
                            {isRelic ? 'Relic' : CARD_KIND_LABELS[choice.cardKind] ?? choice.cardKind}
                          </span>
                        </div>
                        {cardSpec && (
                          <div className="tc-active-art is-draft">
                            <TileCardArt tileId={cardSpec.tileId} size={42} />
                          </div>
                        )}
                        <span className="tc-draft-name">{choice.name}</span>
                        <span className="tc-draft-desc">{choice.shortDesc}</span>
                        <span className="tc-draft-meta">
                          {isRelic
                            ? 'Relic — active all run'
                            : `Adds ${choice.copies} copies (1 tomorrow)`}
                        </span>
                      </button>
                    );
                  })}
                </div>
                <div className="tc-sheet-actions">
                  <button type="button" className="tc-btn tc-btn-ghost" onClick={onSkipDraft}>
                    Skip (+{snap.draftSkipBonus} berries)
                  </button>
                </div>
              </div>
            ) : (
              <div className="tc-sheet-actions">
                <button type="button" className="tc-btn tc-btn-primary" onClick={onContinueDawn}>
                  Next Day
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ==================== VICTORY / GAME OVER ==================== */}
      {(isVictory || isGameOver) && (
        <div className={`tc-overlay-backdrop${isVictory ? ' is-victory' : ' is-defeat'}`}>
          <div className="tc-sheet tc-paper">
            <div className="tc-sheet-head">
              <h2>{isVictory ? 'Hearth Held!' : 'The Hearth Went Dark'}</h2>
              <p>{snap.resultSummary}</p>
            </div>

            <div className="tc-stats-grid">
              <div className="tc-stat-box">
                <strong>
                  {snap.day} / {snap.maxDays}
                </strong>
                <span>Days</span>
              </div>
              <div className="tc-stat-box">
                <strong>{snap.stats.bestTrailLength}</strong>
                <span>Best Trail</span>
              </div>
              <div className="tc-stat-box">
                <strong>{snap.stats.bridgesBuilt}</strong>
                <span>Bridges</span>
              </div>
              <div className="tc-stat-box">
                <strong>{snap.stats.loopsBuilt}</strong>
                <span>Loops Built</span>
              </div>
              <div className="tc-stat-box">
                <strong>{snap.stats.raidersStopped}</strong>
                <span>Raiders Stopped</span>
              </div>
              <div className="tc-stat-box">
                <strong>{snap.stats.crowsStopped}</strong>
                <span>Crows Stopped</span>
              </div>
            </div>

            <div className="tc-sheet-actions">
              <button type="button" className="tc-btn tc-btn-primary" onClick={onReplayMap}>
                Replay Map
              </button>
              <button type="button" className="tc-btn" onClick={onNewRun}>
                New Run
              </button>
              <button type="button" className="tc-btn tc-btn-ghost" onClick={onBackToTitle}>
                Back to Title
              </button>
              {onExit && (
                <button type="button" className="tc-btn tc-btn-ghost" onClick={onExit}>
                  Main Menu
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
