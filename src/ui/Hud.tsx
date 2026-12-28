import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { BOON_SPECS, SEASON_THEMES, SQUAD_SPECS, TILE_SPECS } from '../game/constants';
import type { BoonId, EnemyKind, HudSnapshot, SeasonTheme, SquadSpecies, SquadState } from '../game/types';
import { TILE_CARD_COPY, TileCardEffects } from './cardCopy';
import {
  AbilityIcon,
  BellIcon,
  BerryIcon,
  BoonIcon,
  BossCrownIcon,
  CompassDotsIcon,
  CrowIcon,
  HearthIcon,
  JournalIcon,
  LandmarkIcon,
  PauseIcon,
  PlayIcon,
  ResetCameraIcon,
  SeasonIcon,
  SoundOffIcon,
  SoundOnIcon,
  SquadPortrait,
  StagIcon,
  StoatIcon,
  TetherIcon,
  TileCardArt,
  WeaselIcon,
} from './icons';

export interface HudProps {
  snapshot: HudSnapshot;
  boardRef: React.RefObject<HTMLDivElement>;
  isDailyRun?: boolean;
  onSelectCard: (uid: string | null) => void;
  onReroll: () => void;
  onOfferFeast?: () => void;
  onRingDuskBell: () => void;
  onSelectSquad: (squadId: string | null) => void;
  onTriggerAbility: (squadId: string) => void;
  onUpgradeSquad: (squadId: string) => void;
  onRepairAll: () => void;
  onTogglePause: () => void;
  onSetSpeed: (speed: 'slow' | 1 | 2) => void;
  onToggleMute: () => void;
  onResetCamera: () => void;
  onSetSeasonTheme?: (theme: SeasonTheme) => void;
  onOpenJournal?: () => void;
  onRestartRun?: () => void;
  onReturnToTitle?: () => void;
  onDismissHover?: () => void;
}

const SEASON_ORDER: SeasonTheme[] = ['autumn', 'frost', 'spring'];

const ROLE_TAGS: Record<SquadSpecies, string> = {
  badger: 'Block',
  hare: 'Lamp',
  otter: 'Swim',
  squirrel: 'Bow',
};

function blurIfPointer(e: React.MouseEvent<HTMLButtonElement>): void {
  if (e.detail > 0) {
    e.currentTarget.blur();
  }
}

/** Tapered hand-painted watercolor brush-stroke progress meter */
const BrushMeter: React.FC<{
  pct: number;
  width?: number;
  height?: number;
  color: string;
  trackColor?: string;
}> = ({ pct, width = 68, height = 8, color, trackColor = 'rgba(56, 37, 26, 0.16)' }) => {
  const clamped = Math.max(0, Math.min(100, pct));
  const fillW = (width * clamped) / 100;
  return (
    <svg
      className="hl-brush-meter"
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      style={{ width: '100%', maxWidth: width, height }}
      aria-hidden="true"
    >
      <path
        d={`M1.5 ${height * 0.56} Q ${width * 0.28} ${height * 0.38}, ${width * 0.52} ${height * 0.52} T ${width - 1.5} ${height * 0.48}`}
        stroke={trackColor}
        strokeWidth={height * 0.58}
        strokeLinecap="round"
        fill="none"
        style={{ filter: 'url(#hl-ink-wobble)' }}
      />
      {clamped > 0 && (
        <path
          d={`M1.5 ${height * 0.54} Q ${width * 0.28} ${height * 0.4}, ${width * 0.52} ${height * 0.52} T ${width - 1.5} ${height * 0.49}`}
          stroke={color}
          strokeWidth={height * 0.54}
          strokeLinecap="round"
          fill="none"
          strokeDasharray={`${width} ${width}`}
          strokeDashoffset={Math.max(0, width - fillW)}
          style={{
            filter: 'url(#hl-ink-wobble)',
            transition: 'stroke-dashoffset 0.24s ease, stroke 0.2s ease',
          }}
        />
      )}
    </svg>
  );
};

function formatSquadStatus(squad: SquadState): { text: string; bg: string; color: string; cls: string } {
  if (squad.isKnockedOut) {
    return { text: 'Resting', bg: '#7E3538', color: '#8f3638', cls: 'is-resting' };
  }
  if (squad.shieldwallActive) {
    return { text: 'Shield', bg: '#4E6B80', color: '#3b5d72', cls: 'is-shield' };
  }
  if (squad.abilityActiveRemaining > 0) {
    return {
      text: `${Math.ceil(squad.abilityActiveRemaining)}s active`,
      bg: '#D48324',
      color: '#a86214',
      cls: 'is-active',
    };
  }
  if (squad.abilityCooldownRemaining > 0) {
    return {
      text: `${Math.ceil(squad.abilityCooldownRemaining)}s`,
      bg: '#BFA98B',
      color: '#6e5a49',
      cls: 'is-cooldown',
    };
  }
  return { text: 'Ready', bg: '#5B803A', color: '#456a2c', cls: 'is-ready' };
}

interface TopLeftProps {
  hearthHp: number;
  hearthMaxHp: number;
  berries: number;
  estimatedBerryIncome: number;
  litLandmarksCount: number;
  totalLandmarks: number;
  landmarkSummary: string;
  snuffedLanternCount: number;
  activeBoons: BoonId[];
  illuminationStreak: number;
  illuminationGoal: number;
  harvestOffered: number;
  harvestGoal: number;
  allLandmarksLit: boolean;
}

const TopLeftCluster = React.memo<TopLeftProps>(({
  hearthHp,
  hearthMaxHp,
  berries,
  estimatedBerryIncome,
  litLandmarksCount,
  totalLandmarks,
  landmarkSummary,
  snuffedLanternCount,
  activeBoons,
  illuminationStreak,
  illuminationGoal,
  harvestOffered,
  harvestGoal,
  allLandmarksLit,
}) => {
  const hearthPct = Math.max(0, Math.min(100, (hearthHp / Math.max(1, hearthMaxHp)) * 100));
  const showFeastNote = harvestOffered > 0 || harvestGoal > 0;

  return (
    <div className="hl-top-left hl-wash-cluster">
      <div className="hl-top-left-row">
        <div
          className="hl-interactive hl-bare-resource hl-resource-pill"
          title={`Central Hearth HP: ${hearthHp} of ${hearthMaxHp}`}
        >
          <HearthIcon size={22} />
          <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
            <span className="hl-resource-val hl-tnum" style={{ fontFamily: 'var(--font-display)', fontSize: 18, fontWeight: 700, lineHeight: 1 }}>
              {hearthHp}
              <span className="hl-hide-mobile" style={{ fontSize: 13.5, fontWeight: 600, opacity: 0.68 }}>
                {' '}/ {hearthMaxHp}
              </span>
            </span>
            <div className="hl-hide-mobile" style={{ width: 68 }}>
              <BrushMeter
                pct={hearthPct}
                width={68}
                height={7}
                color={hearthPct <= 30 ? '#b84244' : '#d48836'}
              />
            </div>
          </div>
        </div>

        <span className="hl-bare-sep" aria-hidden="true" />

        <div
          className="hl-interactive hl-bare-resource hl-resource-pill"
          title={`Berries: ${berries} (Estimated +${estimatedBerryIncome} at Dawn)`}
        >
          <BerryIcon size={21} />
          <span className="hl-resource-val hl-tnum" style={{ fontFamily: 'var(--font-display)', fontSize: 18, fontWeight: 700, lineHeight: 1 }}>
            {berries}
          </span>
          <span className="hl-hide-mobile hl-berry-income hl-tnum">
            +{estimatedBerryIncome}/Dawn
          </span>
        </div>
      </div>

      <div
        className="hl-interactive hl-status-strip hl-hide-mobile"
      >
        <span
          className={`hl-status-item${allLandmarksLit ? ' is-lit' : ''}`}
          title={`${landmarkSummary}\n\nLight Win: Keep all 3 Landmarks lit for ${illuminationGoal} nights (${illuminationStreak}/${illuminationGoal}).`}
        >
          <LandmarkIcon size={15} />
          <span className="hl-tnum">
            {allLandmarksLit
              ? `Landmarks ${litLandmarksCount}/${totalLandmarks} · ${illuminationStreak}/${illuminationGoal} nights`
              : `Landmarks ${litLandmarksCount}/${totalLandmarks}`}
          </span>
        </span>
        {showFeastNote && (
          <>
            <span className="hl-status-dot" aria-hidden="true">·</span>
            <span
              className={`hl-status-item${harvestOffered >= harvestGoal ? ' is-lit' : ''}`}
              title={`Feast Win: Offer ${harvestGoal} berries at the Hearth during the day (${harvestOffered}/${harvestGoal}).`}
            >
              <BerryIcon size={14} />
              <span className="hl-tnum">
                Feast {harvestOffered}/{harvestGoal}
              </span>
            </span>
          </>
        )}
      </div>

      {snuffedLanternCount > 0 && (
        <div className="hl-interactive hl-alert-row">
          <span
            className="hl-snuffed-alert"
            role="alert"
            title="Lanterns went out! Relight them with the Relight button, a Lantern card, or Hares' Lantern Dash."
          >
            {snuffedLanternCount} Lantern{snuffedLanternCount === 1 ? '' : 's'} Out!
          </span>
        </div>
      )}

      {activeBoons.length > 0 && (
        <div className="hl-boon-strip hl-interactive hl-hide-mobile" aria-label="Active Lucky Charms">
          {activeBoons.map((boonId) => {
            const spec = BOON_SPECS[boonId];
            return (
              <span
                key={boonId}
                className="hl-boon-seal"
                style={{ borderColor: spec.accent }}
                title={`${spec.name} — ${spec.description}`}
              >
                <BoonIcon boonId={boonId} size={17} />
                <span className="hl-boon-seal-name">{spec.name}</span>
              </span>
            );
          })}
        </div>
      )}
    </div>
  );
});

interface TopCenterProps {
  isNight: boolean;
  slowActive: boolean;
  isPaused: boolean;
}

const TopCenterBanner = React.memo<TopCenterProps>(({
  isNight,
  slowActive,
  isPaused,
}) => {
  if (!isNight || (!slowActive && !isPaused)) return null;
  return (
    <div className="hl-top-center">
      {slowActive && (
        <div
          className="hl-night-whisper"
          style={{
            display: 'flex',
            alignItems: 'baseline',
            gap: 8,
            padding: '2px 12px',
          }}
        >
          <span
            style={{
              fontFamily: 'var(--font-display)',
              fontSize: 13.5,
              fontWeight: 600,
              letterSpacing: '0.03em',
              color: '#faf0da',
            }}
          >
            Slow Motion
          </span>
          <span
            style={{
              fontFamily: 'var(--font-hand)',
              fontSize: 19,
              fontWeight: 700,
              color: '#f4ce7e',
              lineHeight: 1.05,
            }}
          >
            0.2x
          </span>
        </div>
      )}

      {isPaused && (
        <div
          className="hl-night-whisper"
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            padding: '2px 12px',
          }}
        >
          <span
            style={{
              fontFamily: 'var(--font-display)',
              fontSize: 13.5,
              fontWeight: 600,
              letterSpacing: '0.06em',
              color: '#faf0da',
            }}
          >
            Paused
          </span>
        </div>
      )}
    </div>
  );
});

interface TopRightProps {
  isDay: boolean;
  isNight: boolean;
  isDailyRun?: boolean;
  day: number;
  maxDays: number;
  muted: boolean;
  seasonTheme: SeasonTheme;
  estimatedBerryIncome: number;
  tethersLitCount: number;
  litLandmarksCount: number;
  totalLandmarks: number;
  illuminationStreak: number;
  illuminationGoal: number;
  harvestOffered: number;
  harvestGoal: number;
  allLandmarksLit: boolean;
  activeBoons: BoonId[];
  isPaused: boolean;
  slowActive: boolean;
  autoSlowMoActive: boolean;
  speedPreference: 1 | 2;
  enemiesRemaining: number;
  enemiesTotal: number;
  incomingCounts: Record<EnemyKind, number>;
  waveFlavorText: string;
  nightTitle?: string;
  forecastTag?: string;
  weather: HudSnapshot['wavePlan']['weather'];
  bossKind?: HudSnapshot['wavePlan']['bossKind'];
  onToggleMute: () => void;
  onResetCamera: () => void;
  onSetSeasonTheme?: (theme: SeasonTheme) => void;
  onOpenJournal?: () => void;
  onRestartRun?: () => void;
  onReturnToTitle?: () => void;
  onRingDuskBell: () => void;
  onTogglePause: () => void;
  onSetSpeed: (speed: 'slow' | 1 | 2) => void;
}

const TopRightCluster = React.memo<TopRightProps>(({
  isDay,
  isNight,
  isDailyRun,
  day,
  maxDays,
  muted,
  seasonTheme,
  estimatedBerryIncome,
  tethersLitCount,
  litLandmarksCount,
  totalLandmarks,
  illuminationStreak,
  illuminationGoal,
  harvestOffered,
  harvestGoal,
  allLandmarksLit,
  activeBoons,
  isPaused,
  slowActive,
  autoSlowMoActive,
  speedPreference,
  enemiesRemaining,
  enemiesTotal,
  incomingCounts,
  waveFlavorText,
  nightTitle,
  forecastTag,
  weather,
  bossKind,
  onToggleMute,
  onResetCamera,
  onSetSeasonTheme,
  onOpenJournal,
  onRestartRun,
  onReturnToTitle,
  onRingDuskBell,
  onTogglePause,
  onSetSpeed,
}) => {
  const [showMobileMenu, setShowMobileMenu] = useState(false);
  const [showForecastInfo, setShowForecastInfo] = useState(false);
  const mobileMenuRef = useRef<HTMLDivElement | null>(null);
  const forecastRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!showMobileMenu && !showForecastInfo) return;
    const onPointerDown = (e: PointerEvent) => {
      if (showMobileMenu && mobileMenuRef.current && !mobileMenuRef.current.contains(e.target as Node)) {
        setShowMobileMenu(false);
      }
      if (showForecastInfo && forecastRef.current && !forecastRef.current.contains(e.target as Node)) {
        setShowForecastInfo(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setShowMobileMenu(false);
        setShowForecastInfo(false);
      }
    };
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [showMobileMenu, showForecastInfo]);

  const speed1Active = !isPaused && !slowActive && speedPreference === 1;
  const speed2Active = !isPaused && !slowActive && speedPreference === 2;
  const raiderPct =
    enemiesTotal > 0 ? Math.max(0, Math.min(100, (enemiesRemaining / enemiesTotal) * 100)) : 0;

  const renderNightRibbon = () => {
    if (!nightTitle && !forecastTag) return null;
    const label = nightTitle ?? forecastTag;
    const tooltip =
      forecastTag && nightTitle && nightTitle !== forecastTag
        ? `${forecastTag} — ${waveFlavorText}`
        : waveFlavorText;
    const hasSpecialWeather =
      Boolean(bossKind) || weather === 'fog' || weather === 'murmuration';
    if (hasSpecialWeather) {
      return (
        <div
          className={`hl-night-ribbon hl-interactive ${
            bossKind ? 'is-boss' : weather === 'fog' ? 'is-fog' : 'is-murmuration'
          }`}
          title={tooltip}
        >
          {bossKind && <BossCrownIcon size={13} />}
          <span>{label}</span>
        </div>
      );
    }
    return (
      <div className="hl-forecast-tag hl-interactive" title={tooltip}>
        <span>{label}</span>
      </div>
    );
  };

  return (
    <div className="hl-top-right hl-wash-cluster hl-wash-cluster--right">
      {/* Row 1: Day reading | Utility trio (Field Guide, Audio, Menu) */}
      <div className="hl-top-right-row">
        <div
          className={`hl-interactive hl-bare-resource hl-day-pill${isNight ? ' is-night-tab' : ''}`}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 6,
            padding: '2px 6px',
          }}
          title={`Day ${day} of ${maxDays} (${isNight ? 'Night' : 'Morning'})`}
        >
          {isNight ? (
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <path d="M18.5 14.5 A7 7 0 0 1 9.5 5.5 A7 7 0 1 0 18.5 14.5 Z" fill="#FFD98E" stroke="#FFF4D8" strokeWidth="1.2" strokeLinejoin="round" />
            </svg>
          ) : (
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <circle cx="12" cy="12" r="4.8" fill="#FFC85C" stroke="#34241B" strokeWidth="1.5" />
              <path d="M12 3 V5.2 M12 18.8 V21 M3 12 H5.2 M18.8 12 H21 M5.6 5.6 L7.2 7.2 M16.8 16.8 L18.4 18.4 M18.4 5.6 L16.8 7.2 M7.2 16.8 L5.6 18.4" stroke="#34241B" strokeWidth="1.4" strokeLinecap="round" />
            </svg>
          )}
          <span className="hl-hide-mobile hl-tnum hl-day-note">
            Day {day} · {isNight ? 'Night' : 'Morning'}
          </span>
          {isDailyRun && (
            <span className="hl-daily-tag hl-hide-mobile" title="Today's shared daily seed">
              Daily
            </span>
          )}
          <span className="hl-show-mobile hl-tnum hl-day-note">
            D{day}
          </span>
          <span className="hl-hide-mobile hl-tnum" style={{ fontSize: 13.5, fontWeight: 600, opacity: isNight ? 0.78 : 0.68 }}>
            /{maxDays}
          </span>
        </div>

        <span className="hl-bare-sep" aria-hidden="true" />

        <button
          type="button"
          className="storybook-btn hl-icon-btn hl-journal-btn hl-interactive"
          onClick={(e) => {
            blurIfPointer(e);
            onOpenJournal?.();
          }}
          aria-label="Open Field Guide"
          title="Open Field Guide (J)"
          style={{ width: 38, height: 38 }}
        >
          <JournalIcon size={20} />
        </button>

        <button
          type="button"
          className="hl-stationery-icon-btn hl-icon-btn hl-interactive"
          onClick={(e) => {
            blurIfPointer(e);
            onToggleMute();
          }}
          aria-label={muted ? 'Unmute audio' : 'Mute audio'}
          aria-pressed={muted}
          title={muted ? 'Unmute audio (M)' : 'Mute audio (M)'}
        >
          {muted ? <SoundOffIcon size={17} /> : <SoundOnIcon size={17} />}
        </button>

        <div ref={mobileMenuRef} style={{ position: 'relative' }}>
          <button
            type="button"
            className="hl-stationery-icon-btn hl-icon-btn hl-interactive"
            onClick={(e) => {
              blurIfPointer(e);
              setShowMobileMenu((v) => !v);
            }}
            aria-label="Menu: season, reset view, and controls"
            aria-expanded={showMobileMenu}
            title="Menu (Season, Reset View, Controls)"
          >
            <CompassDotsIcon size={17} />
          </button>

          {showMobileMenu && (
            <div
              className="parchment-panel hl-mobile-menu hl-interactive"
              role="dialog"
              aria-label="Menu and view controls"
            >
              <div className="hl-mobile-menu-scroll">
                <div className="hl-mobile-menu-stats hl-show-mobile hl-tnum">
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                    <TetherIcon size={14} /> {tethersLitCount} {tethersLitCount === 1 ? 'Line' : 'Lines'}
                  </span>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                    <LandmarkIcon size={14} /> {litLandmarksCount}/{totalLandmarks}
                  </span>
                  <span className="hl-mobile-menu-income">
                    <BerryIcon size={13} /> +{estimatedBerryIncome}/Dawn
                  </span>
                </div>

                <div
                  className="hl-win-seals hl-show-mobile hl-mobile-menu-goals"
                  role="group"
                  aria-label="Ways to win"
                >
                  <span
                    className="hl-win-seal hl-tnum"
                    title={`Survive until Day ${maxDays} to win.`}
                  >
                    <HearthIcon size={12} />
                    <span>Day {day}/{maxDays}</span>
                  </span>
                  <span
                    className={`hl-win-seal hl-tnum${allLandmarksLit ? ' is-active is-lit' : ''}`}
                    title={`Keep all 3 Landmarks lit for ${illuminationGoal} nights to win.`}
                  >
                    <LandmarkIcon size={12} />
                    <span>Lit {illuminationStreak}/{illuminationGoal}n</span>
                  </span>
                  <span
                    className={`hl-win-seal hl-tnum${harvestOffered >= harvestGoal ? ' is-active is-lit' : ''}`}
                    title={`Offer ${harvestGoal} berries at the Hearth to win.`}
                  >
                    <BerryIcon size={12} />
                    <span>Feast {harvestOffered}/{harvestGoal}</span>
                  </span>
                </div>

                {activeBoons.length > 0 && (
                  <div className="hl-mobile-menu-boons hl-show-mobile" aria-label="Active Lucky Charms">
                    {activeBoons.map((boonId) => {
                      const spec = BOON_SPECS[boonId];
                      return (
                        <span
                          key={boonId}
                          className="hl-boon-seal"
                          style={{ borderColor: spec.accent }}
                          title={`${spec.name} — ${spec.description}`}
                        >
                          <BoonIcon boonId={boonId} size={15} />
                          <span className="hl-boon-seal-name">{spec.name}</span>
                        </span>
                      );
                    })}
                  </div>
                )}

                <div className="hl-menu-section">
                  <div className="hl-menu-section-title">View</div>
                  <button
                    type="button"
                    className="storybook-btn hl-mobile-menu-btn"
                    title={`${SEASON_THEMES[seasonTheme].name}: ${SEASON_THEMES[seasonTheme].twist} (Click to switch)`}
                    onClick={(e) => {
                      blurIfPointer(e);
                      const nextIdx = (SEASON_ORDER.indexOf(seasonTheme) + 1) % SEASON_ORDER.length;
                      onSetSeasonTheme?.(SEASON_ORDER[nextIdx]);
                    }}
                  >
                    <SeasonIcon theme={seasonTheme} size={15} />
                    <span>Season: {SEASON_THEMES[seasonTheme]?.name ?? seasonTheme}</span>
                  </button>

                  <button
                    type="button"
                    className="storybook-btn hl-mobile-menu-btn"
                    onClick={(e) => {
                      blurIfPointer(e);
                      onResetCamera();
                      setShowMobileMenu(false);
                    }}
                  >
                    <ResetCameraIcon size={15} />
                    <span>Reset View (R)</span>
                  </button>
                </div>

                {(onRestartRun || onReturnToTitle) && (
                  <div className="hl-menu-section">
                    <div className="hl-menu-section-title">Run</div>
                    <div style={{ display: 'flex', gap: 6 }}>
                      {onRestartRun && (
                        <button
                          type="button"
                          className="storybook-btn hl-mobile-menu-btn"
                          onClick={(e) => {
                            blurIfPointer(e);
                            setShowMobileMenu(false);
                            onRestartRun();
                          }}
                        >
                          <span>Restart</span>
                        </button>
                      )}
                      {onReturnToTitle && (
                        <button
                          type="button"
                          className="storybook-btn hl-mobile-menu-btn"
                          onClick={(e) => {
                            blurIfPointer(e);
                            setShowMobileMenu(false);
                            onReturnToTitle();
                          }}
                        >
                          <span>Title</span>
                        </button>
                      )}
                    </div>
                  </div>
                )}

                <div className="hl-hide-mobile hl-folio-controls">
                  <div className="hl-folio-controls-title">
                    Controls
                  </div>
                  <div className="hl-controls-row"><span>Animals</span><span className="hl-kbd">1–2</span></div>
                  <div className="hl-controls-row"><span>Bell / Power / Slow</span><span className="hl-kbd">Space</span></div>
                  <div className="hl-controls-row"><span>Pause · Mute · Reset View</span><span className="hl-kbd">P · M · R</span></div>
                  <div className="hl-controls-row"><span>Pan · Zoom</span><span className="hl-kbd">Drag / WASD · Scroll</span></div>
                  <div className="hl-controls-row"><span>Cancel</span><span className="hl-kbd">Esc / Right-click</span></div>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Row 2 (Day): Compact Wave Scout (info first) then Dusk Bell (action) */}
      {isDay && (
        <div className="hl-day-right-wrap">
          <div ref={forecastRef} style={{ position: 'relative', display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 4 }}>
            <button
              type="button"
              className="hl-interactive hl-dusk-scout-btn"
              onClick={(e) => {
                blurIfPointer(e);
                setShowForecastInfo((v) => !v);
              }}
              aria-expanded={showForecastInfo}
              aria-label={`Incoming Dusk wave: ${incomingCounts.weasel} Weasels, ${incomingCounts.stoat} Stoats, ${incomingCounts.crow} Crows${incomingCounts.stoat_boss + incomingCounts.briarback_boss > 0 ? `, ${incomingCounts.stoat_boss + incomingCounts.briarback_boss} bosses` : ''}. ${waveFlavorText}`}
              title={waveFlavorText}
            >
              <span className="hl-hide-mobile" style={{ fontFamily: 'var(--font-hand)', fontSize: 16.5, color: 'var(--ink-soft)' }}>
                Dusk:
              </span>
              {(nightTitle || forecastTag) && (
                <span
                  className={`hl-scout-title${
                    bossKind
                      ? ' is-special is-boss'
                      : weather === 'fog'
                        ? ' is-special is-fog'
                        : weather === 'murmuration'
                          ? ' is-special is-murmuration'
                          : ''
                  }`}
                >
                  {bossKind && <BossCrownIcon size={11} />}
                  <span>{nightTitle ?? forecastTag}</span>
                </span>
              )}
              {incomingCounts.weasel > 0 && (
                <span className="hl-scout-chip" title="Weasel Runners — rush the Hearth">
                  <WeaselIcon size={14} />
                  <span>{incomingCounts.weasel}</span>
                </span>
              )}
              {incomingCounts.stoat > 0 && (
                <span className="hl-scout-chip" title="Stoat Raiders — target Lantern Posts">
                  <StoatIcon size={14} />
                  <span>{incomingCounts.stoat}</span>
                </span>
              )}
              {incomingCounts.crow > 0 && (
                <span className="hl-scout-chip" title="Crow Flyers — fly to Berry Patches">
                  <CrowIcon size={14} />
                  <span>{incomingCounts.crow} {incomingCounts.crow === 1 ? 'Crow' : 'Crows'}</span>
                </span>
              )}
              {incomingCounts.stoat_boss > 0 && (
                <span className="hl-scout-chip" style={{ color: '#9c2d30' }} title="The Lantern Thief (Boss) — targets Lantern Posts">
                  <StoatIcon size={14} />
                  <BossCrownIcon size={11} />
                  <span>{incomingCounts.stoat_boss}</span>
                </span>
              )}
              {incomingCounts.briarback_boss > 0 && (
                <span className="hl-scout-chip" style={{ color: '#9c2d30' }} title="The Pale Stag (Boss) — marches on the Hearth">
                  <StagIcon size={15} />
                  <BossCrownIcon size={11} />
                  <span>{incomingCounts.briarback_boss}</span>
                </span>
              )}
            </button>

            {showForecastInfo && (
              <div className="parchment-panel hl-forecast-popover hl-interactive" role="dialog" aria-label="Dusk Wave Details">
                {(nightTitle || forecastTag) && (
                  <div style={{ fontFamily: 'var(--font-display)', fontSize: 12.5, fontWeight: 800, color: bossKind ? '#9c2d30' : 'var(--ink-brown)' }}>
                    {nightTitle ?? forecastTag}
                  </div>
                )}
                <div style={{ fontSize: 12.5, lineHeight: 1.3, color: 'var(--ink-body)' }}>
                  {waveFlavorText}
                </div>
                <div style={{ fontSize: 12.5, lineHeight: 1.35, color: 'var(--ink-body)', marginTop: 6 }}>
                  Tonight: {incomingCounts.weasel} Weasels, {incomingCounts.stoat} Stoats, {incomingCounts.crow} Crows.
                  {incomingCounts.stoat_boss + incomingCounts.briarback_boss > 0 && ` Plus ${incomingCounts.stoat_boss + incomingCounts.briarback_boss} ${incomingCounts.stoat_boss + incomingCounts.briarback_boss === 1 ? 'boss' : 'bosses'}.`}
                </div>
                <div style={{ fontSize: 12.5, lineHeight: 1.35, color: 'var(--ink-brown)', marginTop: 4 }}>
                  Both hit ground and air. Use Acorn Towers for ground, Beehives for air.
                </div>
              </div>
            )}
          </div>

          <button
            type="button"
            className="storybook-btn storybook-btn--bell hl-dusk-bell-btn hl-desktop-bell-wrap hl-interactive"
            onClick={(e) => {
              blurIfPointer(e);
              onRingDuskBell();
            }}
            aria-label="Ring Dusk Bell to start the night wave"
            title="Start the night wave (Space)"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 9,
              padding: '9px 17px',
              fontSize: 19,
            }}
          >
            <BellIcon size={19} />
            <span>Dusk Bell</span>
            <span
              style={{
                fontFamily: 'var(--font-hand)',
                fontSize: 14,
                fontWeight: 600,
                opacity: 0.78,
                letterSpacing: '0.02em',
              }}
            >
              Space
            </span>
          </button>
        </div>
      )}

      {/* Row 2 (Night): Raiders Remaining + Speed Pill */}
      {isNight && (
        <div className="hl-night-top-stack">
          <div className="hl-night-ribbon-wrap">
            {renderNightRibbon()}
          </div>
          <div className="hl-night-controls-row">
            <div className="hl-interactive hl-raiders-card" style={{ color: '#faf0da' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 8 }}>
                <span style={{ fontFamily: 'var(--font-hand)', fontSize: 17, fontWeight: 600, opacity: 0.9 }}>
                  Raiders
                </span>
                <span className="hl-tnum" style={{ fontFamily: 'var(--font-display)', fontSize: 14, fontWeight: 700 }}>
                  {enemiesRemaining}/{enemiesTotal}
                </span>
              </div>
              <BrushMeter
                pct={raiderPct}
                width={156}
                height={7}
                color="#c95b5d"
                trackColor="rgba(250, 232, 198, 0.2)"
              />
            </div>

            <div
              className="hl-interactive hl-speed-pill"
              role="group"
              aria-label="Simulation speed controls"
            >
              <button
                type="button"
                className={`hl-speed-btn${isPaused ? ' is-active' : ''}`}
                onClick={(e) => {
                  blurIfPointer(e);
                  onTogglePause();
                }}
                aria-label={isPaused ? 'Resume game' : 'Pause game'}
                aria-pressed={isPaused}
                title="Pause / Resume (P)"
                style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', padding: '4px 7px' }}
              >
                {isPaused ? <PlayIcon size={11} /> : <PauseIcon size={11} />}
              </button>
              <button
                type="button"
                className={`hl-speed-btn${slowActive ? ' is-active' : ''}`}
                onClick={(e) => {
                  blurIfPointer(e);
                  onSetSpeed('slow');
                }}
                aria-label="Slow motion 0.2x speed"
                aria-pressed={slowActive}
                title={
                  slowActive
                    ? autoSlowMoActive
                      ? 'Close squad to leave slow motion'
                      : 'Exit slow motion'
                    : 'Slow motion 0.2x (Space)'
                }
                style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}
              >
                <span>0.2x</span>
              </button>
              <button
                type="button"
                className={`hl-speed-btn${speed1Active ? ' is-active' : ''}`}
                onClick={(e) => {
                  blurIfPointer(e);
                  onSetSpeed(1);
                }}
                aria-label="Normal 1x speed"
                aria-pressed={speed1Active}
                title="Normal speed 1x"
              >
                1x
              </button>
              <button
                type="button"
                className={`hl-speed-btn${speed2Active ? ' is-active' : ''}`}
                onClick={(e) => {
                  blurIfPointer(e);
                  onSetSpeed(2);
                }}
                aria-label="Fast 2x speed"
                aria-pressed={speed2Active}
                title="Fast speed 2x"
              >
                2x
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
});

interface SquadStripProps {
  isDay: boolean;
  squads: SquadState[];
  selectedSquadId: string | null;
  berries: number;
  upgradeCost: number;
  squadUpgradeCosts?: Record<string, number>;
  placementsLeft: number;
  maxPlacementsPerDay: number;
  onSelectSquad: (id: string | null) => void;
  onUpgradeSquad: (id: string) => void;
}

const SquadStrip = React.memo<SquadStripProps>(({
  isDay,
  squads,
  selectedSquadId,
  berries,
  upgradeCost,
  squadUpgradeCosts,
  placementsLeft,
  maxPlacementsPerDay,
  onSelectSquad,
  onUpgradeSquad,
}) => {
  const selectedSquad = squads.find((s) => s.id === selectedSquadId) ?? null;
  const selectedUpgradeCost = selectedSquad
    ? (squadUpgradeCosts?.[selectedSquad.id] ?? upgradeCost)
    : upgradeCost;

  return (
    <div className="hl-dock-left">
      {isDay && selectedSquad && (
        <div className="parchment-panel hl-interactive hl-day-squad-bar hl-show-mobile">
          <span className="hl-tnum" style={{ fontFamily: 'var(--font-display)', fontWeight: 700, fontSize: 12.5 }}>
            {selectedSquad.name} Lv.{selectedSquad.level}
          </span>
          <button
            type="button"
            className="storybook-btn storybook-btn--amber hl-tnum"
            disabled={berries < selectedUpgradeCost}
            onClick={(e) => {
              blurIfPointer(e);
              onUpgradeSquad(selectedSquad.id);
            }}
            aria-label={`Upgrade ${selectedSquad.name} for ${selectedUpgradeCost} berries`}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 4,
              padding: '4px 10px',
              fontSize: 12,
            }}
          >
            <span>Upgrade</span>
            <BerryIcon size={12} />
            <span>{selectedUpgradeCost}</span>
          </button>
          <button
            type="button"
            className="storybook-btn hl-inline-close-btn"
            onClick={(e) => {
              blurIfPointer(e);
              onSelectSquad(null);
            }}
            aria-label="Deselect animal"
          >
            ✕
          </button>
        </div>
      )}
      <div className="hl-squad-dock-row">
        <div className="hl-squad-tray-wrap">
          <div className="hl-squad-tray hl-interactive">
      {squads.map((squad, idx) => {
        const isSelected = squad.id === selectedSquadId;
        const hpPct = Math.max(0, Math.min(100, (squad.hp / Math.max(1, squad.maxHp)) * 100));
        const status = formatSquadStatus(squad);
        const cardUpgradeCost = squadUpgradeCosts?.[squad.id] ?? upgradeCost;
        const canUpgrade = berries >= cardUpgradeCost;
        return (
          <div
            key={squad.id}
            data-species={squad.species}
            className={`hl-squad-card hl-squad-card--${squad.species} hl-interactive${isSelected ? ' is-selected' : ''}${squad.isKnockedOut ? ' is-ko' : ''}`}
          >
            <button
              type="button"
              className="hl-squad-card-select"
              onClick={(e) => {
                blurIfPointer(e);
                onSelectSquad(isSelected ? null : squad.id);
              }}
              aria-label={`${squad.name} squad (hotkey ${idx + 1}), level ${squad.level}, ${Math.ceil(squad.hp)} of ${squad.maxHp} HP${isDay ? '' : `, ${status.text}`}`}
              aria-pressed={isSelected}
              title={`[${idx + 1}] ${squad.name} (${SQUAD_SPECS[squad.species].role}) — ${SQUAD_SPECS[squad.species].trait}${
                squad.isKnockedOut
                  ? ' · Resting — wakes at Dawn.'
                  : squad.hp < squad.maxHp
                    ? ' · Heals at a Campfire or lit Blackberry Bush.'
                    : isDay
                      ? ' · Click to select & move on the map.'
                      : ''
              }`}
            >
              <div className="hl-squad-top-row" aria-hidden="true">
                <span className="hl-hotkey-badge">{idx + 1}</span>
                <div className="hl-squad-levels">
                  {Array.from({ length: Math.min(5, squad.level) }).map((_, i) => (
                    <span key={i} className="hl-squad-level-pip" />
                  ))}
                </div>
              </div>

              <div className="hl-squad-portrait-frame">
                <SquadPortrait
                  species={squad.species}
                  knockedOut={squad.isKnockedOut}
                  active={isSelected}
                  size={48}
                />
              </div>

              {/* Mobile-only circular HP ring & ability status dot */}
              <svg
                className="hl-squad-mobile-ring"
                viewBox="0 0 52 52"
                aria-hidden="true"
              >
                <circle
                  cx="26"
                  cy="26"
                  r="23.5"
                  fill="none"
                  stroke="rgba(52, 36, 27, 0.22)"
                  strokeWidth="3.2"
                />
                {!squad.isKnockedOut && (
                  <circle
                    cx="26"
                    cy="26"
                    r="23.5"
                    fill="none"
                    stroke={
                      hpPct > 55
                        ? '#6e8f48'
                        : hpPct > 28
                          ? '#e3a13b'
                          : '#b84244'
                    }
                    strokeWidth="3.2"
                    strokeLinecap="round"
                    strokeDasharray={`${2 * Math.PI * 23.5}`}
                    strokeDashoffset={`${2 * Math.PI * 23.5 * (1 - hpPct / 100)}`}
                    transform="rotate(-90 26 26)"
                  />
                )}
              </svg>
              <span
                className="hl-squad-mobile-dot"
                style={{ background: status.bg }}
                aria-hidden="true"
              />
              {squad.level > 1 && (
                <span className="hl-squad-mobile-lvl hl-tnum" aria-hidden="true">
                  {squad.level}
                </span>
              )}

              <span className="hl-squad-name">
                {squad.name}
              </span>
              <span className="hl-squad-role">
                {ROLE_TAGS[squad.species]}
              </span>
            </button>

            <div className="hl-squad-footer">
              {isDay ? (
                <button
                  type="button"
                  className={`hl-squad-upgrade-btn hl-tnum${canUpgrade ? ' can-afford' : ''}`}
                  disabled={!canUpgrade}
                  onClick={(e) => {
                    blurIfPointer(e);
                    onUpgradeSquad(squad.id);
                  }}
                  aria-label={`Upgrade ${squad.name} from Lv.${squad.level} for ${cardUpgradeCost} berries`}
                  title={
                    canUpgrade
                      ? `Upgrade ${squad.name} to Lv.${squad.level + 1} (${cardUpgradeCost} berries)`
                      : `Need ${cardUpgradeCost} berries to upgrade ${squad.name}`
                  }
                >
                  <span className="hl-squad-upgrade-lvl">Lv.{squad.level}</span>
                  <span className="hl-squad-upgrade-cost">
                    <span aria-hidden="true">↑</span>
                    <BerryIcon size={10} />
                    <span>{cardUpgradeCost}</span>
                  </span>
                </button>
              ) : (
                <div className="hl-squad-night-meta">
                  <div className="hl-squad-meta">
                    <BrushMeter
                      pct={squad.isKnockedOut ? 0 : hpPct}
                      width={74}
                      height={6}
                      color={hpPct > 55 ? '#88b35e' : hpPct > 28 ? '#e5a949' : '#d45d5f'}
                      trackColor="rgba(250, 232, 198, 0.2)"
                    />
                  </div>
                  <span
                    className={`hl-squad-status ${status.cls}`}
                    style={{ color: status.color }}
                  >
                    {status.text}
                  </span>
                </div>
              )}
            </div>
          </div>
        );
      })}
          </div>
        </div>

        {isDay && (
          <div
            className="hl-placement-pips hl-show-mobile hl-interactive hl-mobile-pips"
            role="status"
            aria-label={`Cards left to play today: ${placementsLeft} of ${Math.max(maxPlacementsPerDay, placementsLeft)}`}
          >
            <span className="hl-placement-label">
              {placementsLeft > 0 ? `${placementsLeft} left` : 'Done'}
            </span>
            <span className="hl-pips-row" aria-hidden="true">
              {Array.from({
                length: Math.max(maxPlacementsPerDay, placementsLeft),
              }).map((_, i) => (
                <span
                  key={i}
                  className={`hl-pip${i < placementsLeft ? ' is-lit' : ''}`}
                />
              ))}
            </span>
          </div>
        )}
      </div>
    </div>
  );
});

interface BottomCenterProps {
  snapshot: HudSnapshot;
  selectedSquad: SquadState | null;
  onSelectCard: (uid: string | null) => void;
  onSelectSquad: (id: string | null) => void;
  onReroll: () => void;
  onOfferFeast?: () => void;
  onRepairAll: () => void;
  onTriggerAbility: (id: string) => void;
  onRingDuskBell: () => void;
}

const BottomCenterDeck = React.memo<BottomCenterProps>(({
  snapshot,
  selectedSquad,
  onSelectCard,
  onSelectSquad,
  onReroll,
  onOfferFeast,
  onRepairAll,
  onTriggerAbility,
  onRingDuskBell,
}) => {
  const isDay = snapshot.phase === 'DAY_PHASE';
  const isNight = snapshot.phase === 'NIGHT_PHASE';

  const feastStep = Math.min(
    snapshot.feastOfferingStep,
    Math.max(0, snapshot.harvestGoal - snapshot.harvestOffered),
  );
  const feastComplete = snapshot.harvestOffered >= snapshot.harvestGoal;
  const feastDisabled = feastComplete || feastStep <= 0 || snapshot.berries < feastStep;

  const repairLabel =
    snapshot.snuffedLanternCount > 0 && snapshot.hearthHp < snapshot.hearthMaxHp
      ? 'Relight/Fix'
      : snapshot.snuffedLanternCount > 0
        ? 'Relight'
        : 'Fix';

  const shouldNudgeDay1 =
    isDay &&
    snapshot.day === 1 &&
    !snapshot.selectedCardUid &&
    snapshot.placementsLeft === snapshot.maxPlacementsPerDay;

  const firstLanternUid = useMemo(
    () => snapshot.hand.find((c) => c.tileId === 'lantern_post')?.uid ?? null,
    [snapshot.hand],
  );

  const selectedCard = useMemo(
    () => snapshot.hand.find((c) => c.uid === snapshot.selectedCardUid) ?? null,
    [snapshot.hand, snapshot.selectedCardUid],
  );

  return (
    <div className="hl-dock-center">
      {isDay && (
        <>
          {selectedCard && (
            <div className="parchment-panel hl-selected-card-strip hl-interactive" role="region" aria-label="Selected card details">
              <div className="hl-selected-card-info">
                <div className="hl-selected-card-head">
                  <span className="hl-selected-card-name">{selectedCard.name}</span>
                  <span className={`hl-tile-type hl-tile-type--${TILE_CARD_COPY[selectedCard.tileId].typeClass}`}>
                    {TILE_CARD_COPY[selectedCard.tileId].typeLabel}
                  </span>
                  {selectedCard.cost > 0 ? (
                    <span className="hl-selected-card-cost hl-tnum">
                      <BerryIcon size={11} /> {selectedCard.cost}
                    </span>
                  ) : null}
                </div>
                <TileCardEffects tileId={selectedCard.tileId} className="hl-selected-card-effects" />
              </div>
              <button
                type="button"
                className="storybook-btn hl-selected-card-cancel"
                onClick={(e) => {
                  blurIfPointer(e);
                  onSelectCard(null);
                }}
                aria-label="Cancel card selection"
              >
                ✕
              </button>
            </div>
          )}

          <div className="hl-center-top-chips" style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', justifyContent: 'center' }}>
            <div
              className="hl-placement-pips hl-interactive hl-hide-mobile"
              role="status"
              aria-label={`Cards left to play today: ${snapshot.placementsLeft} of ${Math.max(snapshot.maxPlacementsPerDay, snapshot.placementsLeft)}`}
              title={`${snapshot.placementsLeft} of ${Math.max(snapshot.maxPlacementsPerDay, snapshot.placementsLeft)} card plays left today`}
            >
              <span className="hl-placement-label">
                {snapshot.placementsLeft > 0
                  ? `${snapshot.placementsLeft} ${snapshot.placementsLeft === 1 ? 'card' : 'cards'} left`
                  : 'No cards left'}
              </span>
              <span className="hl-pips-row" aria-hidden="true">
                {Array.from({
                  length: Math.max(snapshot.maxPlacementsPerDay, snapshot.placementsLeft),
                }).map((_, i) => (
                  <span
                    key={i}
                    className={`hl-pip${i < snapshot.placementsLeft ? ' is-lit' : ''}`}
                  />
                ))}
              </span>
            </div>
          </div>

          {!selectedCard && (
          <div className="hl-show-mobile hl-day-actions" style={{ display: 'none' }}>
            <button
              type="button"
              className="storybook-btn hl-interactive"
              disabled={snapshot.berries < snapshot.rerollCost}
              onClick={(e) => {
                blurIfPointer(e);
                onReroll();
              }}
              aria-label={`Shuffle cards for ${snapshot.rerollCost} berries`}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 5,
              }}
            >
              <span>Shuffle</span>
              <BerryIcon size={12} />
              <span>{snapshot.rerollCost}</span>
            </button>

            {snapshot.needsRepair && (
              <button
                type="button"
                className={`storybook-btn storybook-btn--amber hl-interactive${snapshot.snuffedLanternCount > 0 && snapshot.berries >= snapshot.repairCost ? ' hl-snuffed-alert' : ''}`}
                disabled={snapshot.berries < snapshot.repairCost}
                onClick={(e) => {
                  blurIfPointer(e);
                  onRepairAll();
                }}
                aria-label={`${repairLabel} lanterns and hearth for ${snapshot.repairCost} ${snapshot.repairCost === 1 ? 'berry' : 'berries'}`}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 5,
                }}
              >
                <span>{repairLabel}</span>
                <BerryIcon size={12} />
                <span>{snapshot.repairCost}</span>
              </button>
            )}

            <button
              type="button"
              className="storybook-btn hl-feast-btn hl-interactive"
              disabled={feastDisabled}
              onClick={(e) => {
                blurIfPointer(e);
                onOfferFeast?.();
              }}
              aria-label={`Offer ${feastStep} berries toward the Harvest win (${snapshot.harvestOffered} of ${snapshot.harvestGoal})`}
              title={`Offer ${feastStep} berries toward the Harvest win (${snapshot.harvestOffered}/${snapshot.harvestGoal}).`}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 5,
              }}
            >
              <span>Feast</span>
              <BerryIcon size={12} />
              <span>{feastStep}</span>
            </button>
          </div>
          )}

          <div className="hl-card-tray">
            <div className="hl-hand-row">
              <div className="hl-cards-fan">
                {snapshot.hand.map((card, idx) => {
                  const tileCopy = TILE_CARD_COPY[card.tileId];
                  const isSelected = card.uid === snapshot.selectedCardUid;
                  const canAfford = snapshot.berries >= card.cost;
                  const disabled =
                    !isSelected &&
                    (snapshot.placementsLeft <= 0 || !canAfford);
                  const mid = (snapshot.hand.length - 1) / 2;
                  const angle = (idx - mid) * 1.8;
                  const archDrop = Math.abs(idx - mid) * 2.0;
                  const isNudge = shouldNudgeDay1 && card.uid === firstLanternUid && !disabled;

                  return (
                    <button
                      key={card.uid}
                      type="button"
                      data-tile-kind={card.tileId}
                      className={`hl-tile-card hl-interactive${isSelected ? ' is-selected' : ''}${isNudge ? ' is-onboard-nudge' : ''}`}
                      disabled={disabled}
                      onClick={(e) => {
                        blurIfPointer(e);
                        onSelectCard(isSelected ? null : card.uid);
                      }}
                      aria-label={`${card.name} card${card.cost > 0 ? `, ${card.cost} berries` : ''}. ${card.shortDesc}`}
                      aria-pressed={isSelected}
                      style={{
                        transform: `translateY(${archDrop}px) rotate(${angle}deg)`,
                      }}
                    >
                      {card.cost > 0 ? (
                        <span
                          className={`hl-tile-cost hl-tnum${canAfford ? '' : ' is-unaffordable'}`}
                        >
                          <BerryIcon size={11} />
                          <span>{card.cost}</span>
                        </span>
                      ) : null}

                      <div className={`hl-card-frame hl-card-frame--${tileCopy.typeClass}`}>
                        <span className={`hl-tile-badge hl-tile-type--${tileCopy.typeClass}`}>
                          {tileCopy.typeLabel}
                        </span>

                        <div className="hl-card-art-window">
                          <TileCardArt tileId={card.tileId} size={78} className="hl-card-art-svg" />
                        </div>

                        <span className="hl-card-name-ribbon">
                          {card.name}
                        </span>

                        <div className="hl-card-text-box">
                          <TileCardEffects tileId={card.tileId} className="hl-tile-desc" />
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>

              <div className="hl-day-actions hl-hide-mobile">
                <button
                  type="button"
                  className="storybook-btn hl-action-slip hl-interactive"
                  disabled={snapshot.berries < snapshot.rerollCost}
                  onClick={(e) => {
                    blurIfPointer(e);
                    onReroll();
                  }}
                  aria-label={`Shuffle cards for ${snapshot.rerollCost} berries`}
                  title={`Draw a fresh hand of cards (${snapshot.rerollCost} berries)`}
                >
                  <span>Shuffle</span>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                    <BerryIcon size={13} />
                    {snapshot.rerollCost}
                  </span>
                </button>

                {snapshot.needsRepair && (
                  <button
                    type="button"
                    className={`storybook-btn storybook-btn--amber hl-action-slip hl-interactive${snapshot.snuffedLanternCount > 0 && snapshot.berries >= snapshot.repairCost ? ' hl-snuffed-alert' : ''}`}
                    disabled={snapshot.berries < snapshot.repairCost}
                    onClick={(e) => {
                      blurIfPointer(e);
                      onRepairAll();
                    }}
                    aria-label={`${repairLabel} lanterns and hearth for ${snapshot.repairCost} ${snapshot.repairCost === 1 ? 'berry' : 'berries'}`}
                    title={`Fix all tiles, relight lanterns & heal Hearth +2 HP (${snapshot.repairCost} ${snapshot.repairCost === 1 ? 'berry' : 'berries'})`}
                  >
                    <span>{repairLabel}</span>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                      <BerryIcon size={13} />
                      {snapshot.repairCost}
                    </span>
                  </button>
                )}

                <button
                  type="button"
                  className="storybook-btn hl-feast-btn hl-action-slip hl-interactive"
                  disabled={feastDisabled}
                  onClick={(e) => {
                    blurIfPointer(e);
                    onOfferFeast?.();
                  }}
                  aria-label={`Offer ${feastStep} berries toward Bountiful Harvest victory (${snapshot.harvestOffered} of ${snapshot.harvestGoal})`}
                  title={`Offer ${feastStep} berries toward Bountiful Harvest victory (${snapshot.harvestOffered}/${snapshot.harvestGoal}).`}
                >
                  <span>Feast</span>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                    <BerryIcon size={13} />
                    {feastStep}
                  </span>
                </button>
              </div>
            </div>

            <button
              type="button"
              className="storybook-btn storybook-btn--bell hl-dusk-bell-fab hl-dusk-bell-btn hl-interactive"
              onClick={(e) => {
                blurIfPointer(e);
                onRingDuskBell();
              }}
              aria-label="Ring Dusk Bell to start the night wave"
            title="Start the night wave (Space)"
            >
              <BellIcon size={24} />
              <span className="hl-dusk-bell-fab-label">DUSK</span>
            </button>
          </div>
        </>
      )}

      {isNight && selectedSquad && (() => {
        const onCooldown = selectedSquad.abilityCooldownRemaining > 0;
        const isActive = selectedSquad.abilityActiveRemaining > 0;
        const isInstant = selectedSquad.species === 'badger';
        const isArmed = !isInstant && snapshot.armedAbilitySquadId === selectedSquad.id;
        const cdPct =
          selectedSquad.abilityCooldown > 0
            ? Math.max(0, Math.min(100, (selectedSquad.abilityCooldownRemaining / selectedSquad.abilityCooldown) * 100))
            : 0;
        const hpPct = Math.max(0, Math.min(100, (selectedSquad.hp / Math.max(1, selectedSquad.maxHp)) * 100));
        const canTrigger = !selectedSquad.isKnockedOut && !onCooldown && !isActive;

        return (
          <div className="parchment-panel hl-interactive hl-night-command">
            <div className="hl-night-cmd-head">
              <SquadPortrait
                species={selectedSquad.species}
                knockedOut={selectedSquad.isKnockedOut}
                active={true}
                size={46}
              />

              <div className="hl-night-cmd-info">
                <div style={{ display: 'flex', alignItems: 'baseline', gap: 6, flexWrap: 'wrap' }}>
                  <span style={{ fontFamily: 'var(--font-display)', fontSize: 16, fontWeight: 800 }}>
                    {selectedSquad.name}
                  </span>
                  <span className="hl-tnum" style={{ fontSize: 12.5, fontWeight: 700, opacity: 0.82 }}>
                    Lv.{selectedSquad.level}
                  </span>
                  <span className="hl-night-cmd-sub hl-show-mobile hl-tnum" style={{ fontSize: 12.5, fontWeight: 600, marginLeft: 'auto' }}>
                    {Math.ceil(selectedSquad.hp)}/{selectedSquad.maxHp}
                  </span>
                </div>
                <div className="hl-hide-mobile" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <BrushMeter
                    pct={selectedSquad.isKnockedOut ? 0 : hpPct}
                    width={64}
                    height={6}
                    color={hpPct > 55 ? '#88b35e' : hpPct > 28 ? '#e5a949' : '#d45d5f'}
                    trackColor="rgba(250, 232, 198, 0.22)"
                  />
                  <span className="hl-night-cmd-sub hl-tnum" style={{ fontSize: 12.5, fontWeight: 600, whiteSpace: 'nowrap' }}>
                    {Math.ceil(selectedSquad.hp)}/{selectedSquad.maxHp}
                  </span>
                </div>
                {isArmed ? (
                  <>
                    <span className="hl-only-pointer" style={{ fontSize: 12.5, fontWeight: 700, color: '#f0b264' }}>
                      Click tile to use · Right-click cancels
                    </span>
                    <span className="hl-only-touch" style={{ fontSize: 12.5, fontWeight: 700, color: '#f0b264' }}>
                      Tap tile to use
                    </span>
                  </>
                ) : (
                  <>
                    <span className="hl-only-pointer" style={{ fontFamily: 'var(--font-hand)', fontSize: 15, fontWeight: 700, color: '#cbd9c2' }}>
                      Click tile to move
                    </span>
                    <span className="hl-only-touch" style={{ fontFamily: 'var(--font-hand)', fontSize: 15, fontWeight: 700, color: '#cbd9c2' }}>
                      Tap tile to move
                    </span>
                  </>
                )}
              </div>

              <button
                type="button"
                className="storybook-btn hl-show-mobile hl-selected-card-cancel"
                onClick={(e) => {
                  blurIfPointer(e);
                  onSelectSquad(null);
                }}
                aria-label="Close squad command and exit slow-mo"
              >
                ✕
              </button>
            </div>

            <div
              className="hl-night-cmd-divider"
              style={{
                width: 1,
                height: 40,
                background: 'linear-gradient(180deg, rgba(232,196,134,0) 0%, rgba(232,196,134,0.34) 22%, rgba(232,196,134,0.34) 78%, rgba(232,196,134,0) 100%)',
                flexShrink: 0,
              }}
            />

            <div className="hl-night-cmd-ability">
              <button
                type="button"
                className={`storybook-btn storybook-btn--amber hl-ability-btn${isArmed ? ' is-armed' : ''}`}
                disabled={!canTrigger}
                onClick={(e) => {
                  blurIfPointer(e);
                  onTriggerAbility(selectedSquad.id);
                }}
                aria-label={
                  isInstant
                    ? `Activate ${selectedSquad.abilityName}`
                    : isArmed
                      ? `Cancel ${selectedSquad.abilityName} targeting`
                      : `Arm ${selectedSquad.abilityName}`
                }
                aria-pressed={isArmed}
                style={{
                  position: 'relative',
                  overflow: 'hidden',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 6,
                  padding: '7px 11px',
                  fontSize: 12.5,
                  borderRadius: 'var(--radius-stamp)',
                }}
              >
                {onCooldown && (
                  <span
                    aria-hidden="true"
                    style={{
                      position: 'absolute',
                      inset: 0,
                      width: `${cdPct}%`,
                      background: 'rgba(52, 36, 27, 0.22)',
                      pointerEvents: 'none',
                    }}
                  />
                )}
                <span style={{ position: 'relative', display: 'inline-flex', alignItems: 'center', gap: 5, minWidth: 0 }}>
                  <AbilityIcon species={selectedSquad.species} size={17} />
                  <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {selectedSquad.abilityName}
                  </span>
                </span>
                <span
                  className="hl-tnum"
                  style={{
                    position: 'relative',
                    fontFamily: 'var(--font-hand)',
                    fontSize: 14.5,
                    fontWeight: 700,
                    padding: '0 4px',
                    color: isArmed
                      ? '#8a3e10'
                      : isActive
                        ? '#3a6226'
                        : onCooldown
                          ? '#4a3628'
                          : '#3a281c',
                    whiteSpace: 'nowrap',
                    flexShrink: 0,
                  }}
                >
                  {selectedSquad.isKnockedOut
                    ? 'Resting'
                    : isActive
                      ? `Active ${Math.ceil(selectedSquad.abilityActiveRemaining)}s`
                      : onCooldown
                        ? `${selectedSquad.abilityCooldownRemaining.toFixed(1)}s`
                        : isArmed
                          ? (
                            <>
                              <span className="hl-only-pointer">Click · Esc</span>
                              <span className="hl-only-touch">Cancel</span>
                            </>
                          )
                          : isInstant
                            ? (
                              <>
                                <span className="hl-only-pointer">Use · Space</span>
                                <span className="hl-only-touch">Use</span>
                              </>
                            )
                            : (
                              <>
                                <span className="hl-only-pointer">Aim · Space</span>
                                <span className="hl-only-touch">Aim</span>
                              </>
                            )}
                </span>
              </button>
              <span className="hl-night-cmd-sub" style={{ fontSize: 13.5, lineHeight: 1.24, color: '#6B5D58' }}>
                {selectedSquad.abilityDesc}
              </span>
            </div>

            <button
              type="button"
              className="storybook-btn hl-hide-mobile hl-inline-close-btn hl-night-close-btn"
              onClick={(e) => {
                blurIfPointer(e);
                onSelectSquad(null);
              }}
              aria-label="Close squad command and exit slow-mo"
              title="Close (Esc)"
            >
              ✕
            </button>
          </div>
        );
      })()}

      {isNight && !selectedSquad && (
        <div className="hl-night-whisper">
          <span className="hl-only-pointer">Select an animal (1–2) to slow time</span>
          <span className="hl-only-touch">Tap an animal to slow time</span>
        </div>
      )}
    </div>
  );
});

type PlacementFeedback = { tone: string; label: string; detail?: string };

function getPlacementFeedback(info: NonNullable<HudSnapshot['hoveredTileInfo']>): PlacementFeedback {
  if (!info.canPlaceSelectedCard) {
    return { tone: 'is-invalid', label: `✗ ${info.placeReason ?? 'Invalid tile'}` };
  }

  const links = info.wouldLightLandmarks ?? [];
  const lightDetail = links.length
    ? `✦ Lights ${links[0]}${links.length > 1 ? ` +${links.length - 1}` : ''}`
    : undefined;
  const detail = [lightDetail, info.synergies?.[0]?.label].filter(Boolean).join(' · ') || undefined;
  return {
    tone: info.willAutoBridge ? 'is-bridge' : 'is-valid',
    label: info.placeReason ?? '✓ Good spot!',
    detail,
  };
}

function positionPlacementTag(tag: HTMLDivElement, x: number, y: number): void {
  const margin = 12;
  const gap = 12;
  const width = tag.offsetWidth;
  const height = tag.offsetHeight;
  const right = x + gap + width <= window.innerWidth - margin;
  const above = y - height - gap >= margin;
  const left = Math.max(margin, Math.min(right ? x + gap : x - width - gap, window.innerWidth - width - margin));
  const top = Math.max(margin, Math.min(above ? y - height - gap : y + gap, window.innerHeight - height - margin));
  tag.style.transform = `translate3d(${left}px, ${top}px, 0)`;
  tag.classList.add('is-visible');
}

const CursorPlacementTag: React.FC<{
  boardRef: HudProps['boardRef'];
  feedback: PlacementFeedback | null;
}> = ({ boardRef, feedback }) => {
  const tagRef = useRef<HTMLDivElement>(null);
  const pointerRef = useRef<{ x: number; y: number } | null>(null);

  useLayoutEffect(() => {
    const board = boardRef.current;
    if (!board) return;
    const clear = () => {
      pointerRef.current = null;
      tagRef.current?.classList.remove('is-visible');
    };
    const move = (event: PointerEvent) => {
      if (event.pointerType === 'touch' || event.buttons !== 0) {
        clear();
        return;
      }
      const { clientX: x, clientY: y } = event;
      pointerRef.current = { x, y };
      if (tagRef.current) positionPlacementTag(tagRef.current, x, y);
    };
    const down = (event: PointerEvent) => {
      if (event.pointerType === 'touch' || event.button !== 0) clear();
    };
    board.addEventListener('pointermove', move, { passive: true });
    board.addEventListener('pointerleave', clear);
    board.addEventListener('pointerdown', down);
    board.addEventListener('pointercancel', clear);
    window.addEventListener('blur', clear);
    return () => {
      board.removeEventListener('pointermove', move);
      board.removeEventListener('pointerleave', clear);
      board.removeEventListener('pointerdown', down);
      board.removeEventListener('pointercancel', clear);
      window.removeEventListener('blur', clear);
    };
  }, [boardRef]);

  useLayoutEffect(() => {
    const pointer = pointerRef.current;
    if (tagRef.current && pointer) positionPlacementTag(tagRef.current, pointer.x, pointer.y);
  }, [feedback]);

  if (!feedback) return null;
  return (
    <div ref={tagRef} className={`hl-cursor-tag ${feedback.tone}`} aria-hidden="true">
      <span>{feedback.label}</span>
      {feedback.detail && <span className="hl-cursor-tag-link">{feedback.detail}</span>}
    </div>
  );
};

interface FieldNoteProps {
  selectedSquad: SquadState | null;
  isArmedAbility: boolean;
  hasHealingCreek: boolean;
  placement: PlacementFeedback | null;
  hoveredTileInfo: HudSnapshot['hoveredTileInfo'];
  hoveredLandmark: HudSnapshot['landmarks'][number] | null;
  onDismissHover?: () => void;
}

const FieldNote = React.memo<FieldNoteProps>(({
  selectedSquad,
  isArmedAbility,
  hasHealingCreek,
  placement,
  hoveredTileInfo,
  hoveredLandmark,
  onDismissHover,
}) => (
  <div className="hl-dock-right">
    {!hoveredTileInfo && selectedSquad && (
      <div className="parchment-panel hl-hover-card hl-squad-field-note">
        <div className="hl-field-note-heading">
          <strong>{selectedSquad.name}</strong>
          <span className="hl-tnum">Lv.{selectedSquad.level} · {SQUAD_SPECS[selectedSquad.species].role}</span>
        </div>
        <div className="hl-field-note-trait">{SQUAD_SPECS[selectedSquad.species].trait}</div>
      </div>
    )}

    {hoveredTileInfo && (() => {
      const info = hoveredTileInfo;
      const tileName = TILE_SPECS[info.tileId]?.name ?? info.tileId;
      const statusLabel = info.isSnuffed
        ? 'SNUFFED'
        : info.isConnected
          ? 'LIT'
          : 'UNLIT';
      const statusBg = info.isSnuffed
        ? '#D96B2E'
        : info.isConnected
          ? '#E8A838'
          : '#9B8A76';
      const showHp = info.maxHp > 0 && info.maxHp < 900;
      const hpPct = showHp ? Math.max(0, Math.min(100, (info.hp / info.maxHp) * 100)) : 100;
      let squadTileNote: string | null = null;
      if (selectedSquad) {
        if (isArmedAbility && selectedSquad.species === 'hare' && info.tileId === 'lantern_post' && info.isSnuffed) {
          squadTileNote = 'Lantern Dash relights this lantern';
        } else if (!isArmedAbility && info.tileId === 'cottage') {
          squadTileNote = `${selectedSquad.name} can’t move onto a cottage`;
        } else if (info.terrain === 'creek') {
          const notes: string[] = [];
          if (info.tileId !== 'bridge') {
            if (selectedSquad.creekSpeedMultiplier > 1) notes.push(`${selectedSquad.name} swim faster here`);
            if (selectedSquad.creekSpeedMultiplier < 1) notes.push(`Slows ${selectedSquad.name}`);
          }
          if (selectedSquad.species === 'otter' && hasHealingCreek) notes.push('Otters recover HP here at night');
          squadTileNote = notes.join(' · ') || null;
        }
      }

      return (
        <div className="parchment-panel hl-hover-card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
            <span style={{ fontFamily: 'var(--font-display)', fontSize: 13.5, fontWeight: 800 }}>
              {tileName}
            </span>
            {onDismissHover && (
              <button
                type="button"
                className="storybook-btn hl-field-note-dismiss hl-inline-close-btn hl-interactive"
                onClick={(e) => {
                  blurIfPointer(e);
                  onDismissHover();
                }}
                aria-label="Dismiss tile details"
              >
                ✕
              </button>
            )}
          </div>

          {placement && (
            <div className="hl-field-placement">
              <div className={`hl-hover-validity ${placement.tone}`}>{placement.label}</div>
              {placement.detail && (info.wouldLightLandmarks?.length ?? 0) <= 1 && (
                <span className="hl-synergy-pill">{placement.detail}</span>
              )}
            </div>
          )}

          <div style={{ display: 'flex', alignItems: 'center', gap: 9, flexWrap: 'wrap' }}>
            <span
              className={`hl-hover-status ${info.isSnuffed ? 'is-snuffed' : info.isConnected ? 'is-lit' : 'is-unlit'}`}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 4,
                fontFamily: 'var(--font-hand)',
                fontSize: 15,
                fontWeight: 700,
                color: info.isSnuffed ? '#a64a1c' : info.isConnected ? '#9a6418' : '#6c5d50',
              }}
            >
              <span
                aria-hidden="true"
                style={{
                  width: 7,
                  height: 7,
                  borderRadius: '50%',
                  background: statusBg,
                }}
              />
              {statusLabel === 'SNUFFED' ? 'Out' : statusLabel === 'LIT' ? 'Lit' : 'Unlit'}
            </span>
            {info.terrain === 'creek' && (
              <span
                className="hl-hover-creek"
                style={{
                  fontFamily: 'var(--font-hand)',
                  fontSize: 15,
                  fontWeight: 700,
                  color: '#346978',
                }}
              >
                · Creek
              </span>
            )}
          </div>

          {info.landmarkName && (
            <div className={`hl-hover-landmark${info.landmarkLit ? ' is-lit' : ''}`}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 4 }}>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3, fontWeight: 700 }}>
                  <LandmarkIcon landmarkId={hoveredLandmark?.landmarkId} size={13} />
                  {info.landmarkName}
                </span>
                <span
                  className={`hl-hover-lm-state ${info.landmarkLit ? 'is-active' : 'is-dormant'}`}
                  style={{
                    fontFamily: 'var(--font-hand)',
                    fontSize: 14,
                    fontWeight: 700,
                    color: info.landmarkLit ? '#446b24' : '#635147',
                  }}
                >
                  {info.landmarkLit ? 'Lit' : 'Unlit'}
                </span>
              </div>
              {hoveredLandmark?.description && (
                <div style={{ fontSize: 12.5, opacity: 0.9, marginTop: 2, lineHeight: 1.24 }}>
                  {hoveredLandmark.description}
                </div>
              )}
            </div>
          )}

          {showHp && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 2 }}>
              <span className="hl-tnum" style={{ fontSize: 12.5, fontWeight: 700, whiteSpace: 'nowrap' }}>HP {Math.ceil(info.hp)}/{info.maxHp}</span>
              <div style={{ flex: 1 }}>
                <BrushMeter
                  pct={hpPct}
                  width={110}
                  height={6}
                  color={hpPct > 50 ? '#6e8f48' : hpPct > 25 ? '#df9f42' : '#b84244'}
                />
              </div>
            </div>
          )}

          {placement && (info.wouldLightLandmarks?.length ?? 0) > 1 && (
            <div className="hl-field-links">
              {info.wouldLightLandmarks?.map((lmName) => (
                <span key={lmName} className="hl-synergy-pill is-link">
                  ✦ Lights: {lmName}
                </span>
              ))}
            </div>
          )}

          {squadTileNote && (
            <div className="hl-hover-squad-note">
              {squadTileNote}
            </div>
          )}
        </div>
      );
    })()}
  </div>
));

export const Hud: React.FC<HudProps> = ({
  snapshot,
  boardRef,
  isDailyRun,
  onSelectCard,
  onReroll,
  onOfferFeast,
  onRingDuskBell,
  onSelectSquad,
  onTriggerAbility,
  onUpgradeSquad,
  onRepairAll,
  onTogglePause,
  onSetSpeed,
  onToggleMute,
  onResetCamera,
  onSetSeasonTheme,
  onOpenJournal,
  onRestartRun,
  onReturnToTitle,
  onDismissHover,
}) => {
  const isDay = snapshot.phase === 'DAY_PHASE';
  const isNight = snapshot.phase === 'NIGHT_PHASE';

  const litLandmarksCount = useMemo(
    () => snapshot.landmarks.filter((lm) => lm.isLit).length,
    [snapshot.landmarks],
  );

  const landmarkSummary = useMemo(
    () => snapshot.landmarks.map((l) => `${l.name}: ${l.isLit ? 'Lit' : 'Unlit'}`).join('\n'),
    [snapshot.landmarks],
  );

  const selectedSquad = useMemo(
    () => snapshot.squads.find((s) => s.id === snapshot.selectedSquadId) ?? null,
    [snapshot.squads, snapshot.selectedSquadId],
  );

  const incomingCounts = useMemo(() => {
    const totals: Record<EnemyKind, number> = {
      weasel: 0,
      stoat: 0,
      crow: 0,
      stoat_boss: 0,
      briarback_boss: 0,
    };
    for (const grp of snapshot.wavePlan.groups) {
      totals.weasel += grp.enemyCounts.weasel ?? 0;
      totals.stoat += grp.enemyCounts.stoat ?? 0;
      totals.crow += grp.enemyCounts.crow ?? 0;
      totals.stoat_boss += grp.enemyCounts.stoat_boss ?? 0;
      totals.briarback_boss += grp.enemyCounts.briarback_boss ?? 0;
    }
    return totals;
  }, [snapshot.wavePlan.groups]);

  const hoveredLandmark = useMemo(() => {
    const name = snapshot.hoveredTileInfo?.landmarkName;
    if (!name) return null;
    return snapshot.landmarks.find((l) => l.name === name) ?? null;
  }, [snapshot.hoveredTileInfo, snapshot.landmarks]);

  if (!isDay && !isNight) {
    return null;
  }

  const placement = isDay && snapshot.selectedCardUid && snapshot.hoveredTileInfo
    ? getPlacementFeedback(snapshot.hoveredTileInfo)
    : null;

  const slowActive = !snapshot.isPaused && snapshot.isSlowMo;
  const autoSlowMoActive = slowActive && snapshot.selectedSquadId !== null;

  return (
    <div className={`hl-hud-root${isNight ? ' is-night' : ''}`} role="region" aria-label="The Unfaded Wood HUD">
      <div
        className={`hl-slowmo-vignette${isNight && slowActive ? ' is-active' : ''}`}
        aria-hidden="true"
      />

      <TopLeftCluster
        hearthHp={snapshot.hearthHp}
        hearthMaxHp={snapshot.hearthMaxHp}
        berries={snapshot.berries}
        estimatedBerryIncome={snapshot.estimatedBerryIncome}
        litLandmarksCount={litLandmarksCount}
        totalLandmarks={snapshot.landmarks.length}
        landmarkSummary={landmarkSummary}
        snuffedLanternCount={snapshot.snuffedLanternCount}
        activeBoons={snapshot.activeBoons ?? []}
        illuminationStreak={snapshot.illuminationStreak}
        illuminationGoal={snapshot.illuminationGoal}
        harvestOffered={snapshot.harvestOffered}
        harvestGoal={snapshot.harvestGoal}
        allLandmarksLit={snapshot.allLandmarksLit}
      />

      <TopCenterBanner
        isNight={isNight}
        slowActive={slowActive}
        isPaused={snapshot.isPaused}
      />

      <TopRightCluster
        isDay={isDay}
        isNight={isNight}
        isDailyRun={isDailyRun}
        day={snapshot.day}
        maxDays={snapshot.maxDays}
        muted={snapshot.muted}
        seasonTheme={snapshot.seasonTheme ?? 'autumn'}
        estimatedBerryIncome={snapshot.estimatedBerryIncome}
        tethersLitCount={snapshot.tethersLitCount}
        litLandmarksCount={litLandmarksCount}
        totalLandmarks={snapshot.landmarks.length}
        illuminationStreak={snapshot.illuminationStreak}
        illuminationGoal={snapshot.illuminationGoal}
        harvestOffered={snapshot.harvestOffered}
        harvestGoal={snapshot.harvestGoal}
        allLandmarksLit={snapshot.allLandmarksLit}
        activeBoons={snapshot.activeBoons ?? []}
        isPaused={snapshot.isPaused}
        slowActive={slowActive}
        autoSlowMoActive={autoSlowMoActive}
        speedPreference={snapshot.speedPreference}
        enemiesRemaining={snapshot.enemiesRemaining}
        enemiesTotal={snapshot.enemiesTotal}
        incomingCounts={incomingCounts}
        waveFlavorText={snapshot.wavePlan.flavorText}
        nightTitle={snapshot.wavePlan.nightTitle}
        forecastTag={snapshot.wavePlan.forecastTag}
        weather={snapshot.wavePlan.weather}
        bossKind={snapshot.wavePlan.bossKind}
        onToggleMute={onToggleMute}
        onResetCamera={onResetCamera}
        onSetSeasonTheme={onSetSeasonTheme}
        onOpenJournal={onOpenJournal}
        onRestartRun={onRestartRun}
        onReturnToTitle={onReturnToTitle}
        onRingDuskBell={onRingDuskBell}
        onTogglePause={onTogglePause}
        onSetSpeed={onSetSpeed}
      />

      <div className="hl-bottom-dock">
        <SquadStrip
          isDay={isDay}
          squads={snapshot.squads}
          selectedSquadId={snapshot.selectedSquadId}
          berries={snapshot.berries}
          upgradeCost={snapshot.upgradeCost}
          squadUpgradeCosts={snapshot.squadUpgradeCosts}
          placementsLeft={snapshot.placementsLeft}
          maxPlacementsPerDay={snapshot.maxPlacementsPerDay}
          onSelectSquad={onSelectSquad}
          onUpgradeSquad={onUpgradeSquad}
        />

        <BottomCenterDeck
          snapshot={snapshot}
          selectedSquad={selectedSquad}
          onSelectCard={onSelectCard}
          onSelectSquad={onSelectSquad}
          onReroll={onReroll}
          onOfferFeast={onOfferFeast}
          onRepairAll={onRepairAll}
          onTriggerAbility={onTriggerAbility}
          onRingDuskBell={onRingDuskBell}
        />

        <FieldNote
          placement={placement}
          selectedSquad={selectedSquad}
          isArmedAbility={Boolean(selectedSquad && snapshot.armedAbilitySquadId === selectedSquad.id)}
          hasHealingCreek={snapshot.activeBoons.includes('river_current')}
          hoveredTileInfo={snapshot.hoveredTileInfo}
          hoveredLandmark={hoveredLandmark}
          onDismissHover={onDismissHover}
        />
      </div>

      <CursorPlacementTag boardRef={boardRef} feedback={placement} />
    </div>
  );
};
