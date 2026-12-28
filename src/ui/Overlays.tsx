import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ALL_CHARTER_IDS,
  ALL_PACT_IDS,
  BOON_SPECS,
  CHARTER_SPECS,
  MAP_ARCHETYPE_LABELS,
  PACT_SPECS,
  SQUAD_SPECS,
} from '../game/constants';
import type { BoonId, CharterId, HudSnapshot, PactId } from '../game/types';
import { BoonCardEffects, CHARTER_CARD_COPY, CharterCardEffects } from './cardCopy';
import { BerryIcon, BoonCardArt, BoonIcon, HearthIcon, LandmarkIcon, SquadPortrait, TetherIcon } from './icons';

export interface BestStats {
  bestDay: number;
  wins: number;
  bestBerries: number;
  bestHearthHp: number;
  charterBestPacts?: Partial<Record<CharterId, number>>;
}

export interface OverlaysProps {
  snapshot: HudSnapshot;
  bestStats?: BestStats;
  onStartGame: () => void;
  onStartDaily?: () => void;
  onContinueFromDawn: () => void;
  onRestart: () => void;
  onPickBoon?: (boonId: BoonId) => void;
  onContinueEndless?: () => void;
  onSelectCharter?: (charterId: CharterId) => void;
  onTogglePact?: (pactId: PactId) => void;
}

/** Delicate Beatrix Potter hand-inked botanical divider rule */
const StationeryFlourish: React.FC<{ width?: number; opacity?: number }> = ({
  width = 164,
  opacity = 0.42,
}) => (
  <svg
    aria-hidden="true"
    width={width}
    height="14"
    viewBox="0 0 164 14"
    fill="none"
    style={{
      display: 'block',
      margin: '0 auto',
      opacity,
      filter: 'url(#hl-ink-wobble)',
    }}
  >
    <path
      d="M4 7 C28 6.4, 52 7.4, 72 7"
      stroke="#4b3425"
      strokeWidth="1"
      strokeLinecap="round"
    />
    <path
      d="M92 7 C112 6.6, 136 7.5, 160 7"
      stroke="#4b3425"
      strokeWidth="1"
      strokeLinecap="round"
    />
    <path
      d="M82 2.2 C85.2 4.8, 85.2 9.2, 82 11.8 C78.8 9.2, 78.8 4.8, 82 2.2 Z"
      stroke="#4b3425"
      strokeWidth="1"
      fill="rgba(134, 166, 118, 0.28)"
    />
    <path
      d="M75.5 7 C77.5 4.8, 79 5.5, 80.2 7"
      stroke="#4b3425"
      strokeWidth="0.9"
      strokeLinecap="round"
    />
    <path
      d="M88.5 7 C86.5 4.8, 85 5.5, 83.8 7"
      stroke="#4b3425"
      strokeWidth="0.9"
      strokeLinecap="round"
    />
  </svg>
);

function useModalFocusTrap(active: boolean, containerRef: React.RefObject<HTMLDivElement | null>): void {
  useEffect(() => {
    if (!active) return;
    const node = containerRef.current;
    if (!node) return;

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Tab') return;
      const focusable = Array.from(
        node.querySelectorAll<HTMLElement>(
          'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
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

export const Overlays: React.FC<OverlaysProps> = ({
  snapshot,
  bestStats,
  onStartGame,
  onStartDaily,
  onContinueFromDawn,
  onRestart,
  onPickBoon,
  onContinueEndless,
  onSelectCharter,
  onTogglePact,
}) => {
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const [titleStep, setTitleStep] = useState<'menu' | 'charter'>('menu');
  const hasWon = (bestStats?.wins ?? 0) > 0;
  const isModal =
    snapshot.phase === 'DAWN_PHASE' ||
    snapshot.phase === 'VICTORY' ||
    snapshot.phase === 'GAME_OVER' ||
    (snapshot.phase === 'TITLE' && titleStep === 'charter');

  useModalFocusTrap(isModal, dialogRef);

  useEffect(() => {
    if (snapshot.phase !== 'TITLE') {
      setTitleStep('menu');
    }
  }, [snapshot.phase]);

  useEffect(() => {
    if (snapshot.phase !== 'TITLE' || titleStep !== 'charter') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setTitleStep('menu');
      } else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        e.preventDefault();
        const idx = ALL_CHARTER_IDS.indexOf(snapshot.charterId);
        const delta = e.key === 'ArrowRight' ? 1 : -1;
        const nextIdx = (idx + delta + ALL_CHARTER_IDS.length) % ALL_CHARTER_IDS.length;
        onSelectCharter?.(ALL_CHARTER_IDS[nextIdx]);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [snapshot.phase, snapshot.charterId, titleStep, onSelectCharter]);

  const litLandmarksCount = useMemo(
    () => snapshot.landmarks.filter((lm) => lm.isLit).length,
    [snapshot.landmarks],
  );

  if (snapshot.phase === 'DAY_PHASE' || snapshot.phase === 'NIGHT_PHASE') {
    return null;
  }

  /* ==================== FRAMELESS STORYBOOK TITLE ==================== */
  if (snapshot.phase === 'TITLE') {
    if (titleStep === 'charter') {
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
                    onDoubleClick={() => {
                      onSelectCharter?.(id);
                      onStartGame();
                    }}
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

                      <span className="hl-tile-type hl-charter-tagline-stamp">
                        {firstAnimal.role} + {secondAnimal.role}
                      </span>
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
                onClick={onStartGame}
                aria-label={`Start with ${CHARTER_SPECS[snapshot.charterId].name}${
                  snapshot.activePacts.length > 0
                    ? ` and ${snapshot.activePacts.length} challenge${snapshot.activePacts.length === 1 ? '' : 's'}`
                    : ''
                }`}
                className="storybook-btn storybook-btn--bell hl-play-btn hl-overlay-btn hl-title-play-btn"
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
            <span className="hl-title-wordmark-the">THE</span> UNFADED WOOD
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
              onClick={() => (hasWon ? setTitleStep('charter') : onStartGame())}
              aria-label="Play The Unfaded Wood"
              className="storybook-btn storybook-btn--bell hl-play-btn hl-overlay-btn hl-title-play-btn"
            >
              Play
            </button>
            <button
              type="button"
              onClick={onStartDaily}
              title="Play today's shared daily map"
              className="storybook-btn hl-daily-btn"
            >
              Daily Map
            </button>
          </div>
        </div>
      </div>
    );
  }

  /* ==================== DAWN PAYOUT JOURNAL CARD ==================== */
  if (snapshot.phase === 'DAWN_PHASE') {
    const report = snapshot.dawnReport;
    const dayCompleted = report?.dayCompleted ?? snapshot.day;
    const nextDay = dayCompleted + 1;
    const pendingBoons = snapshot.pendingBoonChoices ?? [];
    const mustPickBoon = pendingBoons.length > 0;

    return (
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label={`Dawn Day ${dayCompleted} Payout Journal`}
        style={{
          position: 'fixed',
          inset: 0,
          zIndex: 35,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          overflowY: 'auto',
          overscrollBehavior: 'contain',
          WebkitOverflowScrolling: 'touch',
          padding:
            'max(18px, env(safe-area-inset-top)) max(14px, env(safe-area-inset-right)) max(18px, env(safe-area-inset-bottom)) max(14px, env(safe-area-inset-left))',
          background: 'radial-gradient(ellipse at center, rgba(248, 238, 218, 0.36) 0%, rgba(58, 40, 26, 0.28) 100%)',
        }}
      >
          <div
            className="parchment-panel hl-journal-card hl-dawn-card"
            style={{
              width: mustPickBoon ? 'min(660px, 95vw)' : 'min(450px, 94vw)',
              display: 'flex',
              flexDirection: 'column',
              gap: 10,
            }}
          >
          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: 6,
              paddingBottom: 2,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 9 }}>
              <HearthIcon size={24} />
              <h2
                style={{
                  fontFamily: 'var(--font-display)',
                  fontSize: 22,
                  fontWeight: 700,
                  letterSpacing: '0.03em',
                  color: '#34241B',
                  margin: 0,
                }}
              >
                Morning of Day {nextDay}
              </h2>
            </div>
            <StationeryFlourish width={180} opacity={0.4} />
          </div>

          {report ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
              <div className="hl-ledger-row">
                <span>Morning Harvest</span>
                <span className="hl-tnum" style={{ fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                  +{report.baseBerryBonus}
                  <BerryIcon size={16} />
                </span>
              </div>

              {(report.gildedFeastBonus ?? 0) > 0 && (
                <div className="hl-ledger-row">
                  <span style={{ color: '#9a6814' }}>Golden Feast Charm</span>
                  <span className="hl-tnum" style={{ fontWeight: 700, color: '#9a6814', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                    +{report.gildedFeastBonus}
                    <BerryIcon size={16} />
                  </span>
                </div>
              )}

              {(report.starlitSpireBonus ?? 0) > 0 && (
                <div className="hl-ledger-row">
                  <span style={{ color: '#465892' }}>Star Bonus Charm</span>
                  <span className="hl-tnum" style={{ fontWeight: 700, color: '#465892', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                    +{report.starlitSpireBonus}
                    <BerryIcon size={16} />
                  </span>
                </div>
              )}

              <div className="hl-ledger-row">
                <span>
                  Berry Patches ({report.berryPatchCount})
                  {report.berryPatchBonus > 0 && (
                    <span style={{ display: 'block', fontSize: 12, color: '#3E6B24', fontStyle: 'italic' }}>
                      Lit &amp; safe bonus +{report.berryPatchBonus}
                    </span>
                  )}
                </span>
                <span className="hl-tnum" style={{ fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                  +{report.berryPatchYield + report.berryPatchBonus}
                  <BerryIcon size={16} />
                </span>
              </div>

              {(report.irrigatedBerryBonus ?? 0) > 0 && (
                <div className="hl-ledger-row">
                  <span style={{ color: '#2E6873' }}>Wet Berry Patch Bonus</span>
                  <span className="hl-tnum" style={{ fontWeight: 700, color: '#2E6873', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                    +{report.irrigatedBerryBonus}
                    <BerryIcon size={16} />
                  </span>
                </div>
              )}

              <div className="hl-ledger-row">
                <span>Watermill</span>
                {report.watermillYield > 0 ? (
                  <span className="hl-tnum" style={{ fontWeight: 700, color: '#3E6B24', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                    +{report.watermillYield}
                    <BerryIcon size={16} />
                  </span>
                ) : (
                  <span style={{ opacity: 0.55, fontStyle: 'italic', fontSize: 14 }}>Unlit</span>
                )}
              </div>

              <div className="hl-ledger-row">
                <span>Blackberry Bush</span>
                {report.thicketHealed ? (
                  <span style={{ fontWeight: 700, color: '#3E6B24', fontSize: 14 }}>
                    All animals healed!
                  </span>
                ) : (
                  <span style={{ opacity: 0.55, fontStyle: 'italic', fontSize: 14 }}>Unlit</span>
                )}
              </div>

              {report.recoveredSquads.length > 0 && (
                <div className="hl-ledger-row">
                  <span>Back at Hearth</span>
                  <span style={{ fontWeight: 700, fontSize: 13.5, color: '#476A73', textAlign: 'right' }}>
                    {report.recoveredSquads.join(', ')}
                  </span>
                </div>
              )}

              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 12,
                  padding: '8px 0 4px',
                  fontSize: 12.5,
                  color: '#6B5D58',
                  fontWeight: 600,
                }}
              >
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                  <TetherIcon size={15} /> {report.tethersLit} light {report.tethersLit === 1 ? 'line' : 'lines'}
                </span>
                <span>·</span>
                <span>{report.tethersSnapped} broken</span>
                <span>·</span>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                  <LandmarkIcon size={14} /> {report.landmarksLit}/{snapshot.landmarks.length}
                </span>
              </div>

              <div
                style={{
                  marginTop: 4,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '9px 12px',
                  background: 'linear-gradient(90deg, rgba(242, 206, 126, 0.28) 0%, rgba(235, 186, 94, 0.18) 100%)',
                  borderTop: '1px solid rgba(154, 102, 34, 0.36)',
                  borderBottom: '1px solid rgba(154, 102, 34, 0.36)',
                  borderRadius: 2,
                }}
              >
                <span style={{ fontFamily: 'var(--font-display)', fontSize: 15, fontWeight: 800, letterSpacing: '0.02em' }}>
                  Total Earned
                </span>
                <span
                  className="hl-tnum"
                  style={{
                    fontFamily: 'var(--font-display)',
                    fontSize: 19,
                    fontWeight: 800,
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 5,
                  }}
                >
                  +{report.totalBerriesEarned}
                  <BerryIcon size={20} />
                </span>
              </div>
            </div>
          ) : (
            <p style={{ textAlign: 'center', fontSize: 15, fontStyle: 'italic' }}>
              Morning mist clears over the Hearth. Prepare for the coming day.
            </p>
          )}

          {mustPickBoon && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 2 }}>
              <div
                style={{
                  fontFamily: 'var(--font-hand)',
                  fontSize: 20,
                  fontWeight: 700,
                  textAlign: 'center',
                  color: '#578275',
                }}
              >
                Choose a Lucky Charm
              </div>
              <div className="hl-boon-grid">
                {pendingBoons.map((boonId, idx) => {
                  const spec = BOON_SPECS[boonId];
                  const tilt = idx === 0 ? -1.1 : idx === 1 ? 0.35 : 1.05;
                  return (
                    <button
                      key={boonId}
                      type="button"
                      className="hl-boon-card"
                      style={{ transform: `rotate(${tilt}deg)` }}
                      onClick={() => onPickBoon?.(boonId)}
                      aria-label={`Choose ${spec.name}: ${spec.description}`}
                    >
                      <div
                        className="hl-card-frame hl-boon-frame"
                        style={{
                          backgroundImage: `linear-gradient(180deg, color-mix(in srgb, ${spec.accent} 24%, transparent) 0%, color-mix(in srgb, ${spec.accent} 8%, transparent) 58%, transparent 80%)`,
                        }}
                      >
                        <div className="hl-card-art-window hl-boon-art-window">
                          <BoonCardArt boonId={boonId} size={112} />
                        </div>

                        <span className="hl-card-name-ribbon hl-boon-name-ribbon">
                          {spec.name}
                        </span>

                        <div className="hl-card-text-box hl-boon-text-box">
                          <BoonCardEffects boonId={boonId} className="hl-boon-card-desc" />
                        </div>

                        <span className="hl-tile-type hl-boon-tagline-stamp">
                          {spec.tagline}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div style={{ display: 'flex', justifyContent: 'center', marginTop: 6 }}>
            <button
              type="button"
              autoFocus={!mustPickBoon}
              disabled={mustPickBoon}
              data-primary-action="true"
              onClick={onContinueFromDawn}
              className="storybook-btn storybook-btn--amber hl-overlay-btn hl-modal-cta"
            >
              {mustPickBoon ? 'Pick a charm above' : `Begin Day ${nextDay}`}
            </button>
          </div>
        </div>
      </div>
    );
  }

  /* ==================== VICTORY OVERLAY ==================== */
  if (snapshot.phase === 'VICTORY') {
    const victoryMeta =
      snapshot.victoryPath === 'illumination'
        ? {
            badge: 'All Lights On',
            title: 'The Woods Shine Bright',
            subtitle: 'All three Landmarks stayed lit for three nights in a row!',
          }
        : snapshot.victoryPath === 'harvest'
          ? {
              badge: 'Big Feast',
              title: 'The Great Feast',
              subtitle: 'Your village has berries to last all winter!',
            }
          : {
              badge: 'Safe & Sound',
              title: 'The Hearth Shines On',
              subtitle: 'Morning sun warms the woods. Every lantern glows bright!',
            };

    return (
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label={`Victory — ${victoryMeta.title}`}
        style={{
          position: 'fixed',
          inset: 0,
          zIndex: 40,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          overflowY: 'auto',
          overscrollBehavior: 'contain',
          WebkitOverflowScrolling: 'touch',
          padding:
            'max(18px, env(safe-area-inset-top)) max(14px, env(safe-area-inset-right)) max(18px, env(safe-area-inset-bottom)) max(14px, env(safe-area-inset-left))',
          background: 'radial-gradient(ellipse at center, rgba(250, 232, 184, 0.38) 0%, rgba(58, 40, 26, 0.34) 100%)',
        }}
      >
        <div
          className="parchment-panel hl-journal-card"
          style={{
            width: 'min(470px, 94vw)',
            padding: 6,
          }}
        >
          <div
            style={{
              padding: '22px 24px 20px',
              display: 'flex',
              flexDirection: 'column',
              gap: 13,
              alignItems: 'center',
              textAlign: 'center',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <LandmarkIcon size={24} />
              <HearthIcon size={38} />
              <LandmarkIcon size={24} />
            </div>

            <span
              style={{
                fontFamily: 'var(--font-display)',
                fontSize: 10.5,
                fontWeight: 700,
                letterSpacing: '0.12em',
                textTransform: 'uppercase',
                padding: '2px 8px',
                borderTop: '1px solid rgba(73, 114, 101, 0.45)',
                borderBottom: '1px solid rgba(73, 114, 101, 0.45)',
                color: '#34584c',
              }}
            >
              {victoryMeta.badge}
            </span>

            <h2
              style={{
                fontFamily: 'var(--font-display)',
                fontSize: 25,
                fontWeight: 700,
                letterSpacing: '0.03em',
                margin: 0,
                color: '#34241B',
              }}
            >
              {victoryMeta.title}
            </h2>

            <p style={{ fontFamily: 'var(--font-hand)', fontSize: 19, color: '#578275', lineHeight: 1.2, margin: 0 }}>
              {victoryMeta.subtitle}
            </p>
            <StationeryFlourish width={168} opacity={0.44} />

            <div style={{ width: '100%', textAlign: 'left', marginTop: 2 }}>
              <div className="hl-ledger-row">
                <span>Days Survived</span>
                <strong>{snapshot.day} / {snapshot.maxDays}</strong>
              </div>
              <div className="hl-ledger-row">
                <span>Landmarks Lit</span>
                <strong>{litLandmarksCount} / {snapshot.landmarks.length}</strong>
              </div>
              <div className="hl-ledger-row">
                <span>All-Lit Streak</span>
                <strong>{snapshot.illuminationStreak} / {snapshot.illuminationGoal} nights</strong>
              </div>
              <div className="hl-ledger-row">
                <span>Feast Offered</span>
                <strong style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                  {snapshot.harvestOffered} / {snapshot.harvestGoal}
                  <BerryIcon size={15} />
                </strong>
              </div>
              <div className="hl-ledger-row">
                <span>Light Lines Lit</span>
                <strong>{snapshot.tethersLitCount}</strong>
              </div>
              <div className="hl-ledger-row">
                <span>Hearth HP Left</span>
                <strong>{snapshot.hearthHp} / {snapshot.hearthMaxHp}</strong>
              </div>
              <div className="hl-ledger-row">
                <span>Final Berries</span>
                <strong style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                  {snapshot.berries}
                  <BerryIcon size={16} />
                </strong>
              </div>
            </div>

            {snapshot.mapArchetype && (
              <div className="hl-run-meta">
                {MAP_ARCHETYPE_LABELS[snapshot.mapArchetype]}
                {snapshot.seed !== undefined ? ` · Seed #${snapshot.seed}` : ''}
              </div>
            )}

            {bestStats && (
              <div className="hl-best-stats hl-tnum">
                <span><strong>Wins</strong> {bestStats.wins}</span>
                <span aria-hidden="true">·</span>
                <span><strong>Best Hearth</strong> {bestStats.bestHearthHp}/{snapshot.hearthMaxHp}</span>
                <span aria-hidden="true">·</span>
                <span><strong>Best Berries</strong> {bestStats.bestBerries}</span>
              </div>
            )}

            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 9, width: '100%', marginTop: 8 }}>
              <button
                type="button"
                autoFocus
                data-primary-action="true"
                onClick={onRestart}
                className="storybook-btn storybook-btn--bell hl-overlay-btn hl-modal-cta"
              >
                Play Again
              </button>
              {onContinueEndless && (
                <button
                  type="button"
                  onClick={onContinueEndless}
                  className="storybook-btn hl-journal-btn hl-overlay-btn"
                  style={{
                    padding: '9px 24px',
                    fontSize: 13.5,
                    letterSpacing: '0.03em',
                  }}
                >
                  Continue Endless
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  }

  /* ==================== GAME OVER OVERLAY ==================== */
  return (
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-label="Game Over — The Hearth Flickered Out"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 40,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        overflowY: 'auto',
        overscrollBehavior: 'contain',
        WebkitOverflowScrolling: 'touch',
        padding:
          'max(18px, env(safe-area-inset-top)) max(14px, env(safe-area-inset-right)) max(18px, env(safe-area-inset-bottom)) max(14px, env(safe-area-inset-left))',
        background: 'radial-gradient(ellipse at center, rgba(42, 36, 56, 0.42) 0%, rgba(22, 18, 32, 0.58) 100%)',
      }}
    >
      <div
        className="parchment-panel hl-journal-card"
        style={{
          width: 'min(450px, 94vw)',
          padding: 6,
        }}
      >
        <div
          style={{
            padding: '22px 24px 20px',
            display: 'flex',
            flexDirection: 'column',
            gap: 13,
            alignItems: 'center',
            textAlign: 'center',
          }}
        >
          <div style={{ opacity: 0.55, filter: 'grayscale(0.55)' }}>
            <HearthIcon size={36} />
          </div>

          <h2
            style={{
              fontFamily: 'var(--font-display)',
              fontSize: 22,
              fontWeight: 700,
              letterSpacing: '0.02em',
              color: '#26263D',
              margin: 0,
            }}
          >
            The Hearth Flickered Out
          </h2>
          <StationeryFlourish width={156} opacity={0.34} />

          <div style={{ width: '100%', textAlign: 'left' }}>
            <div className="hl-ledger-row">
              <span>Day Reached</span>
              <strong>{snapshot.day} / {snapshot.maxDays}</strong>
            </div>
            <div className="hl-ledger-row">
              <span>Landmarks Lit</span>
              <strong>{litLandmarksCount} / {snapshot.landmarks.length}</strong>
            </div>
            {bestStats && (
              <div className="hl-ledger-row">
                <span>Best Day Reached</span>
                <strong>Day {bestStats.bestDay}{bestStats.wins > 0 ? ` (${bestStats.wins} win${bestStats.wins === 1 ? '' : 's'})` : ''}</strong>
              </div>
            )}
          </div>

          {snapshot.mapArchetype && (
            <div className="hl-run-meta">
              {MAP_ARCHETYPE_LABELS[snapshot.mapArchetype]}
              {snapshot.seed !== undefined ? ` · Seed #${snapshot.seed}` : ''}
            </div>
          )}

          <p className="hl-gameover-tip">
            Put Badgers on bridges with Shield Wall, and dash Hares to relight lanterns that went out.
          </p>

          <button
            type="button"
            autoFocus
            data-primary-action="true"
            onClick={onRestart}
            className="storybook-btn storybook-btn--bell hl-overlay-btn hl-modal-cta"
            style={{ marginTop: 6 }}
          >
            Try Again
          </button>
        </div>
      </div>
    </div>
  );
};
