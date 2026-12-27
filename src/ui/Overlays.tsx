import React, { useEffect, useMemo, useRef } from 'react';
import { BOON_SPECS } from '../game/constants';
import type { BoonId, HudSnapshot } from '../game/types';
import { BerryIcon, BoonIcon, HearthIcon, LandmarkIcon, TetherIcon } from './icons';

export interface BestStats {
  bestDay: number;
  wins: number;
  bestBerries: number;
  bestHearthHp: number;
}

export interface OverlaysProps {
  snapshot: HudSnapshot;
  bestStats?: BestStats;
  onStartGame: () => void;
  onContinueFromDawn: () => void;
  onRestart: () => void;
  onPickBoon?: (boonId: BoonId) => void;
  onContinueEndless?: () => void;
}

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
  onContinueFromDawn,
  onRestart,
  onPickBoon,
  onContinueEndless,
}) => {
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const isModal =
    snapshot.phase === 'DAWN_PHASE' ||
    snapshot.phase === 'VICTORY' ||
    snapshot.phase === 'GAME_OVER';

  useModalFocusTrap(isModal, dialogRef);

  const litLandmarksCount = useMemo(
    () => snapshot.landmarks.filter((lm) => lm.isLit).length,
    [snapshot.landmarks],
  );

  if (snapshot.phase === 'DAY_PHASE' || snapshot.phase === 'NIGHT_PHASE') {
    return null;
  }

  /* ==================== FRAMELESS TITLE OVERLAY ==================== */
  if (snapshot.phase === 'TITLE') {
    return (
      <div
        role="dialog"
        aria-label="Hearthlight Title Screen"
        style={{
          position: 'fixed',
          inset: 0,
          pointerEvents: 'none',
          zIndex: 30,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '3.2vh 20px 18px',
        }}
      >
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: 11,
            animation: 'slowFloat 4.6s ease-in-out infinite',
          }}
        >
          <div className="hl-title-banner">
            <HearthIcon size={34} />
            <h1
              style={{
                fontFamily: 'var(--font-display)',
                fontSize: 'clamp(30px, 5vw, 48px)',
                fontWeight: 800,
                letterSpacing: '0.1em',
                color: '#2B1E16',
                textShadow: '0 2px 0 rgba(255, 240, 198, 0.9), 0 4px 12px rgba(214, 122, 41, 0.28)',
                lineHeight: 1,
                margin: 0,
              }}
            >
              HEARTHLIGHT
            </h1>
            <HearthIcon size={34} />
          </div>

          <p
            style={{
              maxWidth: 480,
              textAlign: 'center',
              fontFamily: 'var(--font-body)',
              fontSize: 'clamp(15px, 1.9vw, 18.5px)',
              fontWeight: 600,
              fontStyle: 'italic',
              color: '#2B1E16',
              background: 'rgba(246, 235, 212, 0.88)',
              border: '1.8px solid rgba(43, 30, 22, 0.72)',
              borderRadius: 99,
              padding: '5px 20px',
              boxShadow: '0 4px 14px rgba(43, 30, 22, 0.2)',
            }}
          >
            Push back the sepia wilds, light the lanterns, guard the Hearth.
          </p>
        </div>

        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: 8,
          }}
        >
          <button
            type="button"
            autoFocus
            data-primary-action="true"
            onClick={onStartGame}
            aria-label="Play Hearthlight"
            className="storybook-btn storybook-btn--amber hl-play-btn hl-overlay-btn"
            style={{
              pointerEvents: 'auto',
              padding: '13px 54px',
              fontSize: 20,
              letterSpacing: '0.12em',
              borderWidth: 2.8,
              borderRadius: 10,
            }}
          >
            PLAY
          </button>

          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              flexWrap: 'wrap',
              justifyContent: 'center',
            }}
          >
            {['Place Tiles', 'Light Landmarks', '0.2x Slow-Mo Tactics'].map((label) => (
              <span
                key={label}
                style={{
                  fontFamily: 'var(--font-display)',
                  fontSize: 11,
                  fontWeight: 700,
                  letterSpacing: '0.04em',
                  color: '#2B1E16',
                  background: 'rgba(246, 235, 212, 0.9)',
                  border: '1.8px solid #2B1E16',
                  borderRadius: 99,
                  padding: '4px 12px',
                  boxShadow: '0 2px 0 rgba(43, 30, 22, 0.65)',
                }}
              >
                {label}
              </span>
            ))}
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
          padding: 18,
          background: 'radial-gradient(circle at center, rgba(255, 232, 178, 0.28) 0%, rgba(43, 30, 22, 0.24) 100%)',
        }}
      >
        <div
          className="parchment-panel hl-journal-card"
          style={{
            width: mustPickBoon ? 'min(620px, 94vw)' : 'min(430px, 92vw)',
            padding: '20px 24px 20px',
            display: 'flex',
            flexDirection: 'column',
            gap: 12,
            borderWidth: 3,
            borderRadius: 12,
          }}
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 9,
              borderBottom: '2px solid rgba(43, 30, 22, 0.22)',
              paddingBottom: 10,
            }}
          >
            <HearthIcon size={24} />
            <h2
              style={{
                fontFamily: 'var(--font-display)',
                fontSize: 22,
                fontWeight: 800,
                letterSpacing: '0.08em',
                color: '#2B1E16',
                margin: 0,
              }}
            >
              DAWN · DAY {dayCompleted}
            </h2>
          </div>

          {report ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
              <div className="hl-ledger-row">
                <span>Base Dawn Harvest</span>
                <span style={{ fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                  +{report.baseBerryBonus}
                  <BerryIcon size={16} />
                </span>
              </div>

              <div className="hl-ledger-row">
                <span>
                  Berry Patches ({report.berryPatchCount} × 2)
                  {report.berryPatchBonus > 0 && (
                    <span style={{ display: 'block', fontSize: 12, color: '#3E6B24', fontStyle: 'italic' }}>
                      Untouched &amp; lit bonus +{report.berryPatchBonus}
                    </span>
                  )}
                </span>
                <span style={{ fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                  +{report.berryPatchYield + report.berryPatchBonus}
                  <BerryIcon size={16} />
                </span>
              </div>

              {(report.irrigatedBerryBonus ?? 0) > 0 && (
                <div className="hl-ledger-row">
                  <span style={{ color: '#2E6873' }}>Irrigated Creek Bonus</span>
                  <span style={{ fontWeight: 700, color: '#2E6873', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                    +{report.irrigatedBerryBonus}
                    <BerryIcon size={16} />
                  </span>
                </div>
              )}

              <div className="hl-ledger-row">
                <span>Lit Watermill</span>
                {report.watermillYield > 0 ? (
                  <span style={{ fontWeight: 700, color: '#3E6B24', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                    +{report.watermillYield}
                    <BerryIcon size={16} />
                  </span>
                ) : (
                  <span style={{ opacity: 0.55, fontStyle: 'italic', fontSize: 14 }}>Dormant</span>
                )}
              </div>

              <div className="hl-ledger-row">
                <span>Wild Blackberry Thicket</span>
                {report.thicketHealed ? (
                  <span style={{ fontWeight: 700, color: '#3E6B24', fontSize: 14 }}>
                    All squads healed!
                  </span>
                ) : (
                  <span style={{ opacity: 0.55, fontStyle: 'italic', fontSize: 14 }}>Dormant</span>
                )}
              </div>

              {report.recoveredSquads.length > 0 && (
                <div className="hl-ledger-row">
                  <span>Recovered Squads</span>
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
                  color: '#543E2D',
                  fontWeight: 600,
                }}
              >
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                  <TetherIcon size={15} /> {report.tethersLit} lit
                </span>
                <span>·</span>
                <span>{report.tethersSnapped} snapped</span>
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
                  padding: '9px 14px',
                  borderRadius: 8,
                  background: 'linear-gradient(180deg, #FFF3C4 0%, #F2CA74 100%)',
                  border: '2px solid #2B1E16',
                  boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.8)',
                }}
              >
                <span style={{ fontFamily: 'var(--font-display)', fontSize: 14, fontWeight: 800, letterSpacing: '0.03em' }}>
                  Total Berries Earned
                </span>
                <span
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
                  fontFamily: 'var(--font-display)',
                  fontSize: 12,
                  fontWeight: 800,
                  letterSpacing: '0.07em',
                  textAlign: 'center',
                  color: '#6E4117',
                }}
              >
                CHOOSE 1 HEARTHLIGHT BOON
              </div>
              <div className="hl-boon-grid">
                {pendingBoons.map((boonId) => {
                  const spec = BOON_SPECS[boonId];
                  return (
                    <button
                      key={boonId}
                      type="button"
                      className="hl-boon-card"
                      onClick={() => onPickBoon?.(boonId)}
                      aria-label={`Choose ${spec.name}: ${spec.description}`}
                    >
                      <BoonIcon boonId={boonId} size={26} />
                      <span
                        style={{
                          fontFamily: 'var(--font-display)',
                          fontSize: 10,
                          fontWeight: 700,
                          color: spec.accent,
                          textTransform: 'uppercase',
                          letterSpacing: '0.05em',
                        }}
                      >
                        {spec.tagline}
                      </span>
                      <span
                        style={{
                          fontFamily: 'var(--font-display)',
                          fontSize: 12,
                          fontWeight: 800,
                          lineHeight: 1.12,
                        }}
                      >
                        {spec.name}
                      </span>
                      <span style={{ fontSize: 11, lineHeight: 1.2, color: '#4B3626' }}>
                        {spec.description}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <button
            type="button"
            autoFocus={!mustPickBoon}
            disabled={mustPickBoon}
            data-primary-action="true"
            onClick={onContinueFromDawn}
            className="storybook-btn storybook-btn--amber hl-overlay-btn"
            style={{
              marginTop: 4,
              padding: '10px 18px',
              fontSize: 15,
              letterSpacing: '0.07em',
              width: '100%',
            }}
          >
            {mustPickBoon ? 'CHOOSE A BOON ABOVE' : `BEGIN DAY ${nextDay}`}
          </button>
        </div>
      </div>
    );
  }

  /* ==================== VICTORY OVERLAY ==================== */
  if (snapshot.phase === 'VICTORY') {
    return (
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label="Victory — The Hearth Endures"
        style={{
          position: 'fixed',
          inset: 0,
          zIndex: 40,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: 18,
          background: 'radial-gradient(circle at center, rgba(255, 224, 145, 0.34) 0%, rgba(43, 30, 22, 0.36) 100%)',
        }}
      >
        <div
          className="parchment-panel hl-journal-card"
          style={{
            width: 'min(450px, 92vw)',
            padding: 8,
            borderRadius: 14,
            borderWidth: 3,
            background: 'linear-gradient(170deg, #FFF7DC 0%, #F2D8A0 55%, #DFBA74 100%)',
          }}
        >
          <div
            style={{
              border: '1.8px solid rgba(122, 73, 19, 0.55)',
              borderRadius: 9,
              padding: '20px 22px 18px',
              display: 'flex',
              flexDirection: 'column',
              gap: 12,
              alignItems: 'center',
              textAlign: 'center',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <LandmarkIcon size={24} />
              <HearthIcon size={38} />
              <LandmarkIcon size={24} />
            </div>

            <h2
              style={{
                fontFamily: 'var(--font-display)',
                fontSize: 26,
                fontWeight: 800,
                letterSpacing: '0.07em',
                margin: 0,
                color: '#2B1E16',
              }}
            >
              THE HEARTH ENDURES
            </h2>

            <p style={{ fontSize: 15.5, fontStyle: 'italic', color: '#4B3626', lineHeight: 1.3 }}>
              Morning sun crowns the woodland. Every lantern glows bright across the meadow.
            </p>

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
                <span>Tethers Glowing</span>
                <strong>{snapshot.tethersLitCount}</strong>
              </div>
              <div className="hl-ledger-row">
                <span>Hearth HP Remaining</span>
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

            {bestStats && (
              <div
                style={{
                  width: '100%',
                  display: 'flex',
                  justifyContent: 'space-around',
                  gap: 8,
                  padding: '6px 10px',
                  borderRadius: 8,
                  background: 'rgba(122, 73, 19, 0.1)',
                  border: '1px solid rgba(122, 73, 19, 0.25)',
                  fontSize: 12,
                  color: '#4B3626',
                }}
              >
                <span><strong>Wins:</strong> {bestStats.wins}</span>
                <span><strong>Best Hearth:</strong> {bestStats.bestHearthHp}/{snapshot.hearthMaxHp}</span>
                <span><strong>Best Berries:</strong> {bestStats.bestBerries}</span>
              </div>
            )}

            <div style={{ display: 'flex', flexDirection: 'column', gap: 7, width: '100%', marginTop: 6 }}>
              <button
                type="button"
                autoFocus
                data-primary-action="true"
                onClick={onRestart}
                className="storybook-btn storybook-btn--amber hl-overlay-btn"
                style={{
                  width: '100%',
                  padding: '11px 20px',
                  fontSize: 15.5,
                  letterSpacing: '0.08em',
                }}
              >
                PLAY AGAIN
              </button>
              {onContinueEndless && (
                <button
                  type="button"
                  onClick={onContinueEndless}
                  className="storybook-btn hl-overlay-btn"
                  style={{
                    width: '100%',
                    padding: '9px 20px',
                    fontSize: 13.5,
                    letterSpacing: '0.07em',
                  }}
                >
                  CONTINUE ENDLESS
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
        padding: 18,
        background: 'radial-gradient(circle at center, rgba(42, 46, 69, 0.36) 0%, rgba(20, 22, 36, 0.56) 100%)',
      }}
    >
      <div
        className="parchment-panel hl-journal-card"
        style={{
          width: 'min(430px, 92vw)',
          padding: 7,
          borderRadius: 13,
          borderWidth: 3,
          borderColor: '#2A2E45',
          background: 'linear-gradient(175deg, #EEE5D4 0%, #DDD0BC 100%)',
        }}
      >
        <div
          style={{
            border: '1.8px solid rgba(42, 46, 69, 0.4)',
            borderRadius: 8,
            padding: '20px 22px 18px',
            display: 'flex',
            flexDirection: 'column',
            gap: 12,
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
              fontWeight: 800,
              letterSpacing: '0.06em',
              color: '#2A2E45',
              margin: 0,
            }}
          >
            THE HEARTH FLICKERED OUT
          </h2>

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

          <p
            style={{
              fontSize: 13.5,
              fontStyle: 'italic',
              lineHeight: 1.35,
              color: '#463C4E',
              background: 'rgba(42, 46, 69, 0.08)',
              borderRadius: 7,
              padding: '7px 12px',
              margin: 0,
            }}
          >
            Tip: Anchor Badgers on creek bridges with Oak Shieldwall, and dash Hares out to relight snuffed Lantern Posts during 0.2x Slow-Mo.
          </p>

          <button
            type="button"
            autoFocus
            data-primary-action="true"
            onClick={onRestart}
            className="storybook-btn storybook-btn--bell hl-overlay-btn"
            style={{
              marginTop: 4,
              width: '100%',
              padding: '11px 20px',
              fontSize: 15,
              letterSpacing: '0.08em',
            }}
          >
            TRY AGAIN
          </button>
        </div>
      </div>
    </div>
  );
};
