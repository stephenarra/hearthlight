import React from 'react';
import {
  TRAIL_DEFAULT_SEEDS,
  TRAIL_KEEPERS,
  TRAIL_KEEPER_IDS,
  TRAIL_NIGHT_MODIFIERS,
  TRAIL_RELIC_SPECS,
  TRAIL_SPECIAL_SPECS,
} from '../game/trailRules';
import type {
  TrailCardKind,
  TrailKeeperId,
  TrailRelicId,
  TrailSnapshot,
  TrailSpecialId,
} from '../game/trailTypes';
import type { BoonId } from '../game/types';
import {
  BellIcon,
  BerryIcon,
  BoonCardArt,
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

const CARD_KIND_LABELS: Record<TrailCardKind, string> = {
  trail: 'Trail',
  lantern: 'Lantern',
  acorn: 'Tower',
  hive: 'Hive',
  patch: 'Patch',
};

const RELIC_ART_MAP: Record<TrailRelicId, BoonId> = {
  short_wick: 'hearth_embers',
  winding_curse: 'wayfarers_bell',
  crows_tithe: 'crows_tithe',
  golden_tether: 'braided_wick',
  overgrowth: 'briar_apiaries',
  river_song: 'river_current',
};

function cardFrameClass(kind: TrailCardKind, specialId?: TrailSpecialId): string {
  if (specialId === 'lantern_bridge') return 'hl-card-frame--river';
  if (specialId === 'bramble_gate' || specialId === 'barricade') return 'hl-card-frame--defense';
  if (specialId === 'bell_post') return 'hl-card-frame--support';
  switch (kind) {
    case 'trail':
      return 'hl-card-frame--path';
    case 'lantern':
      return 'hl-card-frame--light';
    case 'acorn':
      return 'hl-card-frame--tower';
    case 'hive':
      return 'hl-card-frame--defense';
    case 'patch':
      return 'hl-card-frame--harvest';
  }
}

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

  const currentSeedIndex = selectedSeed === null
    ? -1
    : TRAIL_DEFAULT_SEEDS.findIndex((entry) => entry.seed === selectedSeed);
  const currentMapLabel = selectedSeed === null
    ? 'Random map'
    : (TRAIL_DEFAULT_SEEDS[currentSeedIndex]?.label ?? 'Custom map');
  const selectedKeeperSpec = TRAIL_KEEPERS[selectedKeeper];

  const cycleMap = (delta: -1 | 1) => {
    const count = TRAIL_DEFAULT_SEEDS.length;
    if (count === 0) return;
    if (currentSeedIndex === -1) {
      const next = delta === 1 ? 0 : count - 1;
      onSelectSeed(TRAIL_DEFAULT_SEEDS[next].seed);
      return;
    }
    const next = (currentSeedIndex + delta + count) % count;
    onSelectSeed(TRAIL_DEFAULT_SEEDS[next].seed);
  };

  return (
    <div className={`tc-hud-layer${isNight ? ' is-night' : ''}`}>
      {/* ========================= TITLE OVERLAY ========================= */}
      {isTitle && (
        <div className="tc-title-overlay">
          <div className="tc-title-crest hl-wash-cluster">
            <span className="tc-title-eyebrow">Hearthlight</span>
            <h1>Trailcraft</h1>
            <span className="tc-briar-rule" aria-hidden="true" />
            <p className="tc-title-tagline">Light the woods. Carve the trail.</p>
          </div>

          <div className="tc-title-footer">
            <div className="tc-title-bar parchment-panel">
              <div className="tc-keeper-row" role="radiogroup" aria-label="Choose a Keeper">
                {TRAIL_KEEPER_IDS.map((id) => {
                  const spec = TRAIL_KEEPERS[id];
                  const selected = selectedKeeper === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      className={`tc-keeper-medallion${selected ? ' is-selected' : ''}`}
                      style={{ '--keeper-accent': spec.accent } as React.CSSProperties}
                      onClick={() => onSelectKeeper(id)}
                    >
                      <SquadPortrait species={id} active={selected} size={44} />
                      <span className="tc-keeper-medallion-name">{spec.name}</span>
                    </button>
                  );
                })}
              </div>

              <span className="tc-title-sep" aria-hidden="true" />

              <div className="tc-map-picker" role="group" aria-label="Choose map">
                <button
                  type="button"
                  className="tc-map-arrow"
                  aria-label="Previous map"
                  onClick={() => cycleMap(-1)}
                >
                  ‹
                </button>
                <span className="tc-map-name" aria-live="polite">
                  {currentMapLabel}
                </span>
                <button
                  type="button"
                  className="tc-map-arrow"
                  aria-label="Next map"
                  onClick={() => cycleMap(1)}
                >
                  ›
                </button>
                <button
                  type="button"
                  className={`tc-map-random${selectedSeed === null ? ' is-selected' : ''}`}
                  aria-pressed={selectedSeed === null}
                  title="Pick a random map on Play"
                  onClick={() => onSelectSeed(selectedSeed === null ? TRAIL_DEFAULT_SEEDS[0].seed : null)}
                >
                  <svg viewBox="0 0 20 20" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <rect x="3" y="3" width="14" height="14" rx="2.5" />
                    <circle cx="7" cy="7" r="1" fill="currentColor" stroke="none" />
                    <circle cx="13" cy="13" r="1" fill="currentColor" stroke="none" />
                    <circle cx="10" cy="10" r="1" fill="currentColor" stroke="none" />
                  </svg>
                  <span>Random</span>
                </button>
              </div>

              <span className="tc-title-sep" aria-hidden="true" />

              <div className="tc-title-actions">
                <button type="button" className="storybook-btn storybook-btn--bell tc-btn-play" onClick={onPlay}>
                  Play
                </button>
                {onExit && (
                  <button type="button" className="storybook-btn tc-btn-slip" onClick={onExit}>
                    Back
                  </button>
                )}
              </div>
            </div>

            <p className="tc-title-perk hl-wash-cluster" aria-live="polite">
              <strong>{selectedKeeperSpec.name} · {selectedKeeperSpec.tagline}:</strong>{' '}
              {selectedKeeperSpec.shortDesc}
            </p>
          </div>
        </div>
      )}

      {/* ==================== TOP BAR (DAY / NIGHT / DAWN) ==================== */}
      {(isDay || isNight || isDawn) && (
        <div className="tc-top-bar">
          <div className="tc-stats-strip hl-wash-cluster">
            <span className="tc-stat tc-stat-day">
              Day {snap.day} / {snap.maxDays}
            </span>
            <span className="tc-stat" title="Hearth HP">
              <HearthIcon size={17} />
              <span className="hl-tnum">
                {snap.hearthHp}/{snap.hearthMaxHp}
              </span>
            </span>
            <span className="tc-stat" title={isDay ? 'Berries (estimated dawn income)' : 'Berries'}>
              <BerryIcon size={17} />
              <span className="hl-tnum">{snap.berries}</span>
              {isDay && snap.estimatedIncome > 0 && (
                <span className="tc-stat-income hl-tnum">+{snap.estimatedIncome}</span>
              )}
            </span>
            <span className="tc-stat" title="Total trail length">
              <span className="tc-stat-muted">Trail</span>{' '}
              <span className="hl-tnum">{snap.totalTrailLength}</span>
            </span>
            <span className="tc-stat" title="Light loops closed">
              <span className="tc-stat-muted">Loops</span>{' '}
              <span className="hl-tnum">{snap.loopCount}</span>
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

          <div className="tc-top-right hl-wash-cluster hl-wash-cluster--right">
            <div
              className="tc-keeper-chip"
              title={`${activeKeeper.name}: ${activeKeeper.shortDesc}`}
            >
              <SquadPortrait species={snap.keeperId} size={28} />
              <span className="tc-keeper-chip-name">{activeKeeper.name}</span>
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
                  className="hl-stationery-icon-btn tc-ctrl-text"
                  onClick={onToggleSpeed}
                  title="Toggle speed (1 or 2)"
                >
                  {snap.speedPreference}×
                </button>
              )}
              <button
                type="button"
                className="hl-stationery-icon-btn"
                onClick={onResetCamera}
                title="Reset camera"
                aria-label="Reset camera"
              >
                <ResetCameraIcon size={17} />
              </button>
              <button
                type="button"
                className="hl-stationery-icon-btn"
                onClick={onToggleMute}
                title={snap.muted ? 'Unmute audio' : 'Mute audio'}
                aria-label={snap.muted ? 'Unmute audio' : 'Mute audio'}
              >
                {snap.muted ? <SoundOffIcon size={17} /> : <SoundOnIcon size={17} />}
              </button>
              <button
                type="button"
                className="hl-stationery-icon-btn tc-ctrl-text"
                onClick={onRestart}
                title="Restart this map"
              >
                Restart
              </button>
              <button
                type="button"
                className="hl-stationery-icon-btn tc-ctrl-text"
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
                {snap.nightModifier && (
                  <div className="tc-hint-pill parchment-ribbon tc-mod-pill">
                    <strong>Tonight · {TRAIL_NIGHT_MODIFIERS[snap.nightModifier].name}:</strong>{' '}
                    {TRAIL_NIGHT_MODIFIERS[snap.nightModifier].shortDesc}
                  </div>
                )}
                {snap.movingLanternFrom && (
                  <div className="tc-hint-pill parchment-ribbon is-lantern-perk">
                    <span>Moving Lantern — click a lit or tethered tile (Esc cancels)</span>
                    <button type="button" className="tc-hint-cancel" onClick={onCancelLanternMove}>
                      Cancel
                    </button>
                  </div>
                )}
                {!snap.movingLanternFrom && snap.freeLanternMovesLeft > 0 && (
                  <div className="tc-hint-pill parchment-ribbon is-lantern-perk">
                    Free Lantern move ready
                  </div>
                )}
                {snap.hoverInfo && (
                  <div
                    className={`tc-hint-pill parchment-ribbon${snap.hoverInfo.valid ? '' : ' is-invalid'}`}
                  >
                    {snap.hoverInfo.valid
                      ? snap.hoverInfo.hints.join(' · ')
                      : snap.hoverInfo.reason ?? 'Cannot place here'}
                  </div>
                )}
              </div>

              <div className="tc-day-dock">
                {/* Active textured storybook card */}
                {snap.activeCard ? (
                  <div
                    className={`hl-tile-card tc-active-card is-selected${snap.activeCard.specialId ? ' is-special' : ''}`}
                  >
                    <div
                      className={`hl-card-frame ${cardFrameClass(snap.activeCard.kind, snap.activeCard.specialId)}`}
                    >
                      <div className="hl-card-art-window tc-active-art">
                        <TileCardArt tileId={snap.activeCard.tileId} size={112} />
                      </div>
                      <div className="tc-active-copy">
                        <span className="hl-card-name-ribbon tc-card-title">
                          {snap.activeCard.name}
                        </span>
                        <span className="tc-card-desc">{snap.activeCard.shortDesc}</span>
                        <div className="tc-card-meta-row">
                          <span
                            className={`tc-stamp${snap.activeCard.specialId ? ' is-special' : ''}`}
                          >
                            {snap.activeCard.specialId
                              ? 'Special'
                              : CARD_KIND_LABELS[snap.activeCard.kind]}
                          </span>
                          <span className="tc-queue-pips hl-tnum">
                            {placedCount} / {snap.queueTotal}
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="parchment-ribbon tc-active-empty">
                    <span className="tc-empty-title">All tiles placed</span>
                    <span className="tc-empty-sub">Ring the bell when ready.</span>
                  </div>
                )}

                {/* Upcoming queue cards (deckled smaller slips) */}
                {snap.upcomingCards.length > 0 && (
                  <div className="tc-upcoming-strip" aria-label="Upcoming cards today">
                    <span className="tc-next-label">Next in hand</span>
                    <div className="tc-upcoming-list">
                      {snap.upcomingCards.map((card, idx) => (
                        <div
                          key={card.uid}
                          className={`hl-tile-card tc-next-peek${idx === 0 ? ' is-first' : ''}${card.specialId ? ' is-special' : ''}`}
                          title={`${card.name} — ${card.shortDesc}`}
                        >
                          <div
                            className={`hl-card-frame ${cardFrameClass(card.kind, card.specialId)}`}
                          >
                            <div className="hl-card-art-window tc-next-art">
                              <TileCardArt tileId={card.tileId} size={64} />
                            </div>
                            <span className="hl-card-name-ribbon tc-next-name">{card.name}</span>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Actions dock (Pocket, Skip, +1 Tile, Bell) */}
                <div className="tc-dock-actions parchment-panel">
                  <div className="tc-action-stack">
                    <button
                      type="button"
                      className={`storybook-btn tc-btn-slip tc-btn-pocket${snap.pocketCard ? ' has-card' : ''}`}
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
                        className={`storybook-btn tc-btn-slip tc-btn-skip${snap.activeCardUnplaceable ? ' is-free' : ''}`}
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
                        className="storybook-btn tc-btn-slip tc-btn-buy"
                        onClick={onBuyTile}
                        disabled={snap.berries < snap.buyTileCost || !snap.canBuyCard}
                        title={
                          !snap.canBuyCard
                            ? 'No legal spots left for cards in your deck'
                            : `Draw 1 extra tile into today's queue (${snap.buyTileCost} berries)`
                        }
                      >
                        <span>+1 Tile ({snap.buyTileCost})</span>
                        <span className="tc-hotkey">B</span>
                      </button>
                    </div>
                  </div>

                  <button
                    type="button"
                    className={`storybook-btn storybook-btn--bell tc-btn-bell${queueDone ? ' is-ready' : ''}`}
                    onClick={onRingBell}
                    disabled={!queueDone}
                    title={
                      queueDone
                        ? 'Ring the bell to start Night (Space)'
                        : 'Place or skip remaining cards first'
                    }
                  >
                    <BellIcon size={21} />
                    <span>Ring Bell</span>
                    {!queueDone && <span className="tc-bell-sub">{snap.queueRemaining} left</span>}
                  </button>
                </div>
              </div>
            </>
          )}

          {isNight && (
            <div className="tc-night-bar parchment-panel">
              <div className="tc-night-meta">
                <div className="tc-night-title-row">
                  <span className="tc-night-title">
                    {waveTitle}
                    {snap.nightModifier && (
                      <span className="tc-night-mod"> · {TRAIL_NIGHT_MODIFIERS[snap.nightModifier].name}</span>
                    )}
                  </span>
                  <span className="tc-night-count hl-tnum">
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
                  className="hl-stationery-icon-btn"
                  onClick={onTogglePause}
                  title={snap.isPaused ? 'Resume (Space)' : 'Pause (Space)'}
                  aria-label={snap.isPaused ? 'Resume' : 'Pause'}
                >
                  {snap.isPaused ? <PlayIcon size={15} /> : <PauseIcon size={15} />}
                </button>
                <button
                  type="button"
                  className="hl-stationery-icon-btn tc-ctrl-text"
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
          <div className={`tc-sheet parchment-panel${snap.draftChoices.length > 0 ? ' has-draft' : ''}`}>
            <div className="tc-sheet-head">
              <h2>Dawn after Night {snap.dawnReport.dayCompleted}</h2>
              <span className="tc-briar-rule" aria-hidden="true" />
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
              {(snap.dawnReport.newMoonBonus ?? 0) > 0 && (
                <div className="tc-ledger-row">
                  <span>New Moon bonus</span>
                  <strong>+{snap.dawnReport.newMoonBonus}</strong>
                </div>
              )}
              {snap.dawnReport.crowTitheBonus > 0 && (
                <div className="tc-ledger-row">
                  <span>Crow Tithe</span>
                  <strong>+{snap.dawnReport.crowTitheBonus}</strong>
                </div>
              )}
              {(snap.dawnReport.hearthHealed ?? 0) > 0 && (
                <div className="tc-ledger-row">
                  <span>Blackberry Bush</span>
                  <strong>+{snap.dawnReport.hearthHealed} HP</strong>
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

            {snap.nextNightModifier && (
              <div className="tc-dawn-forecast">
                <strong>Tomorrow · {TRAIL_NIGHT_MODIFIERS[snap.nextNightModifier].name}:</strong>{' '}
                {TRAIL_NIGHT_MODIFIERS[snap.nextNightModifier].shortDesc}
              </div>
            )}

            {snap.draftChoices.length > 0 ? (
              <div className="tc-draft-section">
                <h3>Choose a Reward</h3>
                <div className="tc-draft-grid">
                  {snap.draftChoices.map((choice, idx) => {
                    const isRelic = choice.kind === 'relic';
                    const cardSpec =
                      choice.kind === 'card' ? TRAIL_SPECIAL_SPECS[choice.specialId] : null;
                    const frameClass =
                      choice.kind === 'card'
                        ? cardFrameClass(choice.cardKind, choice.specialId)
                        : 'hl-card-frame--support';
                    return (
                      <button
                        key={isRelic ? choice.relicId : choice.specialId}
                        type="button"
                        className={`hl-tile-card tc-draft-card${isRelic ? ' is-relic' : ' is-special'}`}
                        onClick={() => onPickDraft(idx)}
                      >
                        <div className={`hl-card-frame ${frameClass}`}>
                          <div className="hl-card-art-window tc-draft-art">
                            {isRelic ? (
                              <BoonCardArt boonId={RELIC_ART_MAP[choice.relicId]} size={96} />
                            ) : (
                              cardSpec && <TileCardArt tileId={cardSpec.tileId} size={96} />
                            )}
                          </div>
                          <span className="hl-card-name-ribbon tc-draft-name">{choice.name}</span>
                          <span className="tc-draft-desc">{choice.shortDesc}</span>
                          <div className="tc-card-meta-row">
                            <span className={`tc-stamp${isRelic ? ' is-relic' : ' is-special'}`}>
                              {isRelic ? 'Relic' : CARD_KIND_LABELS[choice.cardKind]}
                            </span>
                            <span className="tc-draft-meta">
                              {isRelic ? 'All run' : `${choice.copies} copies · 1 next day`}
                            </span>
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
                <div className="tc-sheet-actions">
                  <button
                    type="button"
                    className="storybook-btn tc-btn-slip"
                    onClick={onSkipDraft}
                  >
                    Skip (+{snap.draftSkipBonus} berries)
                  </button>
                </div>
              </div>
            ) : (
              <div className="tc-sheet-actions">
                <button
                  type="button"
                  className="storybook-btn storybook-btn--bell tc-btn-play"
                  onClick={onContinueDawn}
                >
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
          <div className="tc-sheet parchment-panel">
            <div className="tc-sheet-head">
              <h2>{isVictory ? 'Hearth Held!' : 'The Hearth Went Dark'}</h2>
              <span className="tc-briar-rule" aria-hidden="true" />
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
              <button
                type="button"
                className="storybook-btn storybook-btn--bell tc-btn-play"
                onClick={onReplayMap}
              >
                Replay Map
              </button>
              <button type="button" className="storybook-btn tc-btn-slip" onClick={onNewRun}>
                New Run
              </button>
              <button type="button" className="storybook-btn tc-btn-slip" onClick={onBackToTitle}>
                Title
              </button>
              {onExit && (
                <button type="button" className="storybook-btn tc-btn-slip" onClick={onExit}>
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
