import React, { useEffect, useMemo, useRef, useState } from 'react';
import { BOON_SPECS, SEASON_THEMES, SQUAD_SPECS, TILE_SPECS } from '../game/constants';
import type { BoonId, EnemyKind, HudSnapshot, SeasonTheme, SquadSpecies, SquadState } from '../game/types';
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
  StoatIcon,
  TetherIcon,
  TileCardArt,
  WeaselIcon,
} from './icons';

export interface HudProps {
  snapshot: HudSnapshot;
  onSelectCard: (uid: string | null) => void;
  onReroll: () => void;
  onBuyExtraTile: () => void;
  onOfferFeast?: () => void;
  onRingDuskBell: () => void;
  onSelectSquad: (squadId: string | null) => void;
  onTriggerAbility: (squadId: string) => void;
  onRecruitSquad: (species: SquadSpecies) => void;
  onUpgradeSquad: (squadId: string) => void;
  onRepairAll: () => void;
  onTogglePause: () => void;
  onSetSpeed: (speed: 'slow' | 1 | 2) => void;
  onToggleMute: () => void;
  onResetCamera: () => void;
  onSetSeasonTheme?: (theme: SeasonTheme) => void;
  onOpenJournal?: () => void;
}

const SEASON_ORDER: SeasonTheme[] = ['autumn', 'frost', 'spring'];

const ROLE_TAGS: Record<SquadSpecies, string> = {
  badger: 'Tank',
  hare: 'Light',
  otter: 'Creek',
  squirrel: 'Range',
};

function blurIfPointer(e: React.MouseEvent<HTMLButtonElement>): void {
  if (e.detail > 0) {
    e.currentTarget.blur();
  }
}

function formatSquadStatus(squad: SquadState): { text: string; bg: string; color: string } {
  if (squad.isKnockedOut) {
    return { text: 'KO', bg: '#7E3538', color: '#FFEBEB' };
  }
  if (squad.shieldwallActive) {
    return { text: 'SHIELD', bg: '#4E6B80', color: '#F5FAFD' };
  }
  if (squad.abilityActiveRemaining > 0) {
    return {
      text: `ACT ${Math.ceil(squad.abilityActiveRemaining)}s`,
      bg: '#D48324',
      color: '#FFF9E8',
    };
  }
  if (squad.abilityCooldownRemaining > 0) {
    return {
      text: `CD ${Math.ceil(squad.abilityCooldownRemaining)}s`,
      bg: '#BFA98B',
      color: '#3B2B1E',
    };
  }
  return { text: 'READY', bg: '#5B803A', color: '#F6FFE8' };
}

interface TopLeftProps {
  hearthHp: number;
  hearthMaxHp: number;
  berries: number;
  estimatedBerryIncome: number;
  tethersLitCount: number;
  litLandmarksCount: number;
  totalLandmarks: number;
  landmarkSummary: string;
  snuffedLanternCount: number;
  activeBoons: BoonId[];
  day: number;
  maxDays: number;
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
  tethersLitCount,
  litLandmarksCount,
  totalLandmarks,
  landmarkSummary,
  snuffedLanternCount,
  activeBoons,
  day,
  maxDays,
  illuminationStreak,
  illuminationGoal,
  harvestOffered,
  harvestGoal,
  allLandmarksLit,
}) => {
  const hearthPct = Math.max(0, Math.min(100, (hearthHp / Math.max(1, hearthMaxHp)) * 100));

  return (
    <div className="hl-top-left">
      <div style={{ display: 'flex', gap: 7, alignItems: 'center' }}>
        <div
          className="parchment-ribbon hl-interactive hl-resource-pill"
          style={{ display: 'flex', alignItems: 'center', gap: 7, padding: '5px 12px' }}
          title={`Central Hearth HP: ${hearthHp} of ${hearthMaxHp}`}
        >
          <HearthIcon size={21} />
          <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
            <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 4 }}>
              <span style={{ fontFamily: 'var(--font-display)', fontSize: 14, fontWeight: 700, lineHeight: 1 }}>
                {hearthHp}
                <span className="hl-hide-mobile" style={{ fontSize: 10.5, fontWeight: 600, opacity: 0.68 }}>
                  {' '}/ {hearthMaxHp}
                </span>
              </span>
            </div>
            <div
              className="hl-hide-mobile"
              style={{
                width: 64,
                height: 4.5,
                borderRadius: 99,
                background: 'rgba(52, 36, 27, 0.16)',
                border: '1px solid rgba(52, 36, 27, 0.35)',
                overflow: 'hidden',
              }}
            >
              <div
                style={{
                  width: `${hearthPct}%`,
                  height: '100%',
                  borderRadius: 99,
                  background:
                    hearthPct <= 30
                      ? 'linear-gradient(90deg, #c24b4a 0%, #e67855 100%)'
                      : 'linear-gradient(90deg, #d47d44 0%, #ffcf6d 100%)',
                  transition: 'width 0.25s ease',
                }}
              />
            </div>
          </div>
        </div>

        <div
          className="parchment-ribbon hl-interactive hl-resource-pill"
          style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '5px 12px' }}
          title={`Berries: ${berries} (Estimated +${estimatedBerryIncome} at Dawn)`}
        >
          <BerryIcon size={20} />
          <span style={{ fontFamily: 'var(--font-display)', fontSize: 14, fontWeight: 700, lineHeight: 1 }}>
            {berries}
          </span>
          <span
            className="hl-hide-mobile"
            style={{
              fontFamily: 'var(--font-hand)',
              fontSize: 14,
              fontWeight: 700,
              color: '#3f6338',
              background: 'rgba(132, 179, 164, 0.26)',
              border: '1px solid rgba(87, 130, 117, 0.45)',
              borderRadius: 99,
              padding: '0 7px',
              lineHeight: 1.25,
            }}
          >
            +{estimatedBerryIncome} / day
          </span>
        </div>
      </div>

      <div
        className={`hl-interactive hl-status-strip${snuffedLanternCount === 0 ? ' hl-hide-mobile' : ''}`}
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 8,
          padding: '2px 6px',
          fontSize: 12,
          fontWeight: 600,
        }}
      >
        <span
          className="hl-hide-mobile"
          style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}
          title="Glowing String-Light Tethers connected to the Hearth"
        >
          <TetherIcon size={15} />
          <span>{tethersLitCount} Lit</span>
        </span>
        <span className="hl-hide-mobile" style={{ opacity: 0.35 }}>·</span>
        <span
          className="hl-hide-mobile"
          style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}
          title={landmarkSummary}
        >
          <LandmarkIcon size={14} />
          <span>
            Landmarks {litLandmarksCount}/{totalLandmarks}
          </span>
        </span>
        {snuffedLanternCount > 0 && (
          <>
            <span className="hl-hide-mobile" style={{ opacity: 0.35 }}>·</span>
            <span
              className="hl-snuffed-alert"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 3,
                padding: '1px 7px',
                borderRadius: 999,
                fontSize: 10.5,
                fontWeight: 700,
                color: '#FFF9EC',
                border: '1px solid #34241B',
                letterSpacing: '0.02em',
              }}
              title="Snuffed Lantern Posts can be relit with the Relight button or Hares' Kindle Dash!"
            >
              {snuffedLanternCount} Snuffed!
            </span>
          </>
        )}
      </div>

      <div
        className="hl-win-seals hl-interactive hl-hide-mobile"
        role="group"
        aria-label="Victory path progress"
      >
        <span
          className="hl-win-seal"
          title={`Hearthkeeper Victory: Survive until Day ${maxDays} (${day}/${maxDays}).`}
        >
          <HearthIcon size={13} />
          <span>{day}/{maxDays}</span>
        </span>
        <span
          className={`hl-win-seal${allLandmarksLit ? ' is-active is-lit' : ''}`}
          title={`Grand Illumination Victory: Keep all 3 landmarks lit for ${illuminationGoal} unbroken nights (${illuminationStreak}/${illuminationGoal}).`}
        >
          <LandmarkIcon size={13} />
          <span>{illuminationStreak}/{illuminationGoal}</span>
        </span>
        <span
          className={`hl-win-seal${harvestOffered >= harvestGoal ? ' is-active is-lit' : ''}`}
          title={`Bountiful Harvest Victory: Offer ${harvestGoal} berries at the Hearth during the day (${harvestOffered}/${harvestGoal}).`}
        >
          <BerryIcon size={13} />
          <span>{harvestOffered}/{harvestGoal}</span>
        </span>
      </div>

      {activeBoons.length > 0 && (
        <div className="hl-boon-strip hl-interactive hl-hide-mobile" aria-label="Active Hearthlight Boons">
          {activeBoons.map((boonId) => {
            const spec = BOON_SPECS[boonId];
            return (
              <span
                key={boonId}
                className="hl-boon-seal"
                style={{ borderColor: spec.accent }}
                title={`${spec.name} — ${spec.description}`}
              >
                <BoonIcon boonId={boonId} size={16} />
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
          className="parchment-ribbon hl-slowmo-banner"
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            padding: '5px 15px',
          }}
        >
          <span
            style={{
              fontFamily: 'var(--font-display)',
              fontSize: 12,
              fontWeight: 700,
              letterSpacing: '0.04em',
            }}
          >
            Tactical Slow-Mo
          </span>
          <span
            style={{
              fontFamily: 'var(--font-hand)',
              fontSize: 14,
              fontWeight: 700,
              color: '#FFF8EA',
              background: '#7b4c24',
              border: '1px solid #34241B',
              borderRadius: 4,
              padding: '0 7px',
              lineHeight: 1.25,
            }}
          >
            0.2x
          </span>
        </div>
      )}

      {isPaused && (
        <div
          className="parchment-ribbon"
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            padding: '5px 15px',
          }}
        >
          <span
            style={{
              fontFamily: 'var(--font-display)',
              fontSize: 12,
              fontWeight: 700,
              letterSpacing: '0.08em',
            }}
          >
            PAUSED
          </span>
        </div>
      )}
    </div>
  );
});

interface TopRightProps {
  isDay: boolean;
  isNight: boolean;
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
  onRingDuskBell: () => void;
  onTogglePause: () => void;
  onSetSpeed: (speed: 'slow' | 1 | 2) => void;
}

const TopRightCluster = React.memo<TopRightProps>(({
  isDay,
  isNight,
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
  onRingDuskBell,
  onTogglePause,
  onSetSpeed,
}) => {
  const [showMobileMenu, setShowMobileMenu] = useState(false);
  const mobileMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!showMobileMenu) return;
    const onPointerDown = (e: PointerEvent) => {
      if (mobileMenuRef.current && !mobileMenuRef.current.contains(e.target as Node)) {
        setShowMobileMenu(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setShowMobileMenu(false);
      }
    };
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [showMobileMenu]);

  const speed1Active = !isPaused && !slowActive && speedPreference === 1;
  const speed2Active = !isPaused && !slowActive && speedPreference === 2;
  const raiderPct =
    enemiesTotal > 0 ? Math.max(0, Math.min(100, (enemiesRemaining / enemiesTotal) * 100)) : 0;

  return (
    <div className="hl-top-right">
      {/* Row 1: Consolidated Folio Menu + Audio + Day Tab + Journal Book */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
        <div ref={mobileMenuRef} style={{ position: 'relative' }}>
          <button
            type="button"
            className="storybook-btn hl-icon-btn hl-interactive"
            onClick={(e) => {
              blurIfPointer(e);
              setShowMobileMenu((v) => !v);
            }}
            aria-label="Folio menu: season, camera reset, and controls"
            aria-expanded={showMobileMenu}
            title="Folio menu (Season, Reset View, Controls)"
          >
            <CompassDotsIcon size={17} />
          </button>

          {showMobileMenu && (
            <div
              className="parchment-panel hl-mobile-menu hl-interactive"
              role="dialog"
              aria-label="Folio overview and view controls"
            >
              <div className="hl-mobile-menu-stats hl-show-mobile">
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                  <TetherIcon size={14} /> {tethersLitCount} Lit
                </span>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                  <LandmarkIcon size={14} /> {litLandmarksCount}/{totalLandmarks}
                </span>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, color: '#3f6338', fontFamily: 'var(--font-hand)', fontSize: 15, fontWeight: 700 }}>
                  <BerryIcon size={13} /> +{estimatedBerryIncome}/day
                </span>
              </div>

              <div
                className="hl-win-seals hl-show-mobile"
                role="group"
                aria-label="Victory path progress"
                style={{ width: '100%', justifyContent: 'space-between' }}
              >
                <span
                  className="hl-win-seal"
                  title={`Hearthkeeper Victory: Survive until Day ${maxDays} (${day}/${maxDays}).`}
                >
                  <HearthIcon size={12} />
                  <span>{day}/{maxDays}</span>
                </span>
                <span
                  className={`hl-win-seal${allLandmarksLit ? ' is-active is-lit' : ''}`}
                  title={`Grand Illumination Victory: Keep all 3 landmarks lit for ${illuminationGoal} unbroken nights (${illuminationStreak}/${illuminationGoal}).`}
                >
                  <LandmarkIcon size={12} />
                  <span>{illuminationStreak}/{illuminationGoal}</span>
                </span>
                <span
                  className={`hl-win-seal${harvestOffered >= harvestGoal ? ' is-active is-lit' : ''}`}
                  title={`Bountiful Harvest Victory: Offer ${harvestGoal} berries at the Hearth during the day (${harvestOffered}/${harvestGoal}).`}
                >
                  <BerryIcon size={12} />
                  <span>{harvestOffered}/{harvestGoal}</span>
                </span>
              </div>

              <div
        className="hl-win-seals hl-interactive hl-hide-mobile"
        role="group"
        aria-label="Victory path progress"
      >
        <span
          className="hl-win-seal"
          title={`Hearthkeeper Victory: Survive until Day ${maxDays} (${day}/${maxDays}).`}
        >
          <HearthIcon size={13} />
          <span>{day}/{maxDays}</span>
        </span>
        <span
          className={`hl-win-seal${allLandmarksLit ? ' is-active is-lit' : ''}`}
          title={`Grand Illumination Victory: Keep all 3 landmarks lit for ${illuminationGoal} unbroken nights (${illuminationStreak}/${illuminationGoal}).`}
        >
          <LandmarkIcon size={13} />
          <span>{illuminationStreak}/{illuminationGoal}</span>
        </span>
        <span
          className={`hl-win-seal${harvestOffered >= harvestGoal ? ' is-active is-lit' : ''}`}
          title={`Bountiful Harvest Victory: Offer ${harvestGoal} berries at the Hearth during the day (${harvestOffered}/${harvestGoal}).`}
        >
          <BerryIcon size={13} />
          <span>{harvestOffered}/{harvestGoal}</span>
        </span>
      </div>

      {activeBoons.length > 0 && (
                <div className="hl-mobile-menu-boons hl-show-mobile" aria-label="Active Hearthlight Boons">
                  {activeBoons.map((boonId) => {
                    const spec = BOON_SPECS[boonId];
                    return (
                      <span
                        key={boonId}
                        className="hl-boon-seal"
                        style={{ borderColor: spec.accent, width: 26, height: 26 }}
                        title={`${spec.name} — ${spec.description}`}
                      >
                        <BoonIcon boonId={boonId} size={15} />
                      </span>
                    );
                  })}
                </div>
              )}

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

              <div className="hl-hide-mobile hl-folio-controls">
                <div
                  style={{
                    fontFamily: 'var(--font-display)',
                    fontSize: 11,
                    fontWeight: 700,
                    borderBottom: '1px dashed rgba(52, 36, 27, 0.25)',
                    paddingBottom: 3,
                    marginBottom: 4,
                  }}
                >
                  Controls
                </div>
                <div className="hl-controls-row"><span>Squads</span><span className="hl-kbd">1–4</span></div>
                <div className="hl-controls-row"><span>Bell / Ability / Slow</span><span className="hl-kbd">Space</span></div>
                <div className="hl-controls-row"><span>Pause · Mute · Reset</span><span className="hl-kbd">P · M · R</span></div>
                <div className="hl-controls-row"><span>Pan · Zoom</span><span className="hl-kbd">WASD · Scroll</span></div>
                <div className="hl-controls-row"><span>Cancel</span><span className="hl-kbd">Esc / R-Click</span></div>
              </div>
            </div>
          )}
        </div>

        <button
          type="button"
          className="storybook-btn hl-icon-btn hl-interactive"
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

        <div
          className={`parchment-ribbon hl-interactive hl-day-pill${isNight ? ' is-night-tab' : ''}`}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 6,
            padding: '5px 12px',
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
          <span className="hl-hide-mobile" style={{ fontFamily: 'var(--font-display)', fontSize: 13, fontWeight: 700, letterSpacing: '0.02em' }}>
            Day {day} · {isNight ? 'Night' : 'Morning'}
          </span>
          <span className="hl-show-mobile" style={{ fontFamily: 'var(--font-display)', fontSize: 14, fontWeight: 700 }}>
            {day}
          </span>
          <span className="hl-hide-mobile" style={{ fontSize: 10.5, fontWeight: 600, opacity: isNight ? 0.72 : 0.6 }}>
            /{maxDays}
          </span>
        </div>

        <button
          type="button"
          className="storybook-btn hl-icon-btn hl-journal-btn hl-interactive"
          onClick={(e) => {
            blurIfPointer(e);
            onOpenJournal?.();
          }}
          aria-label="Open Field Guide journal"
          title="Open Field Guide & Almanac (J)"
          style={{ width: 36, height: 36 }}
        >
          <JournalIcon size={20} />
        </button>
      </div>

      {/* Row 2 (Day): Desktop Dusk Bell + Compact Wave Scout */}
      {isDay && (
        <div className="hl-desktop-bell-wrap" style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 6 }}>
          <button
            type="button"
            className="storybook-btn storybook-btn--bell hl-dusk-bell-btn hl-interactive"
            onClick={(e) => {
              blurIfPointer(e);
              onRingDuskBell();
            }}
            aria-label="Ring Dusk Bell to start the night wave"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 8,
              padding: '8px 16px',
              fontSize: 12.5,
            }}
          >
            <BellIcon size={19} />
            <span>DUSK BELL</span>
            <span
              style={{
                fontSize: 10,
                fontWeight: 700,
                background: 'rgba(255, 244, 214, 0.22)',
                border: '1px solid rgba(255, 244, 214, 0.48)',
                borderRadius: 999,
                padding: '1px 6px',
                letterSpacing: '0.04em',
              }}
            >
              SPACE
            </span>
          </button>

          <div
            className="parchment-panel hl-interactive"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              padding: '3px 10px',
              fontSize: 11.5,
              fontWeight: 700,
              borderRadius: 999,
            }}
            title={waveFlavorText}
          >
            <span style={{ fontFamily: 'var(--font-hand)', fontSize: 14, color: '#6b5d58' }}>
              Dusk:
            </span>
            {incomingCounts.weasel > 0 && (
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 2 }} title="Weasel Runners">
                <WeaselIcon size={15} />
                <span>{incomingCounts.weasel}</span>
              </span>
            )}
            {incomingCounts.stoat > 0 && (
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 2 }} title="Stoat Bruisers">
                <StoatIcon size={15} />
                <span>{incomingCounts.stoat}</span>
              </span>
            )}
            {incomingCounts.crow > 0 && (
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 2 }} title="Crow Swoopers">
                <CrowIcon size={15} />
                <span>{incomingCounts.crow}</span>
              </span>
            )}
            {incomingCounts.stoat_boss > 0 && (
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 2, color: '#9c2d30' }} title="The Lantern Thief (Boss)">
                <BossCrownIcon size={14} />
                <span>{incomingCounts.stoat_boss}</span>
              </span>
            )}
            {incomingCounts.briarback_boss > 0 && (
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 2, color: '#9c2d30' }} title="The Pale Stag (Boss)">
                <BossCrownIcon size={14} />
                <span>{incomingCounts.briarback_boss}</span>
              </span>
            )}
          </div>

          {(nightTitle || forecastTag) && (() => {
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
          })()}
        </div>
      )}

      {/* Row 2 (Night): Raiders Remaining + Speed Pill */}
      {isNight && (
        <>
          {(nightTitle || forecastTag) && (() => {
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
          })()}
          <div
            className="parchment-panel hl-interactive"
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: 3,
              padding: '5px 10px',
              minWidth: 168,
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
              <span style={{ fontFamily: 'var(--font-display)', fontSize: 10, fontWeight: 700, letterSpacing: '0.04em' }}>
                RAIDERS REMAINING
              </span>
              <span style={{ fontFamily: 'var(--font-display)', fontSize: 12, fontWeight: 800 }}>
                {enemiesRemaining} / {enemiesTotal}
              </span>
            </div>
            <div
              style={{
                width: '100%',
                height: 5,
                borderRadius: 99,
                background: 'rgba(38, 38, 61, 0.18)',
                border: '1px solid rgba(52, 36, 27, 0.45)',
                overflow: 'hidden',
              }}
            >
              <div
                style={{
                  width: `${raiderPct}%`,
                  height: '100%',
                  borderRadius: 99,
                  background: 'linear-gradient(90deg, #4D3562 0%, #B63D41 100%)',
                  transition: 'width 0.2s ease',
                }}
              />
            </div>
          </div>

          <div
            className="parchment-panel hl-interactive"
            role="group"
            aria-label="Simulation speed controls"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 2,
              padding: 3,
              borderRadius: 999,
            }}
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
              aria-label="Tactical slow-motion 0.2x speed"
              aria-pressed={slowActive}
              title={
                slowActive
                  ? autoSlowMoActive
                    ? 'Click to deselect squad & leave 0.2x auto slow-mo'
                    : 'Click to exit 0.2x slow-mo'
                  : 'Enter 0.2x Tactical Slow-Mo (Space)'
              }
              style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}
            >
              <span>0.2x</span>
              {slowActive && autoSlowMoActive && (
                <span style={{ fontSize: 9, opacity: 0.85, letterSpacing: '0.02em' }}>[AUTO]</span>
              )}
            </button>
            <button
              type="button"
              className={`hl-speed-btn${speed1Active ? ' is-active' : ''}`}
              onClick={(e) => {
                blurIfPointer(e);
                onSetSpeed(1);
              }}
              aria-label="Normal 1.0x speed"
              aria-pressed={speed1Active}
              title="1.0x speed (resumes time & deselects squad)"
            >
              1.0x
            </button>
            <button
              type="button"
              className={`hl-speed-btn${speed2Active ? ' is-active' : ''}`}
              onClick={(e) => {
                blurIfPointer(e);
                onSetSpeed(2);
              }}
              aria-label="Fast 2.0x speed"
              aria-pressed={speed2Active}
              title="2.0x speed (resumes time & deselects squad)"
            >
              2.0x
            </button>
          </div>
        </>
      )}
    </div>
  );
});

interface SquadStripProps {
  isDay: boolean;
  berries: number;
  squads: SquadState[];
  selectedSquadId: string | null;
  availableRecruits: SquadSpecies[];
  recruitCosts: Record<SquadSpecies, number>;
  onSelectSquad: (id: string | null) => void;
  onRecruitSquad: (species: SquadSpecies) => void;
}

const SquadStrip = React.memo<SquadStripProps>(({
  isDay,
  berries,
  squads,
  selectedSquadId,
  availableRecruits,
  recruitCosts,
  onSelectSquad,
  onRecruitSquad,
}) => (
  <div className="hl-dock-left">
    <div className="hl-squad-dock-row">
      {isDay && availableRecruits.length > 0 && (
        <div className="hl-recruit-strip">
          {availableRecruits.map((species) => {
            const cost = recruitCosts[species] ?? SQUAD_SPECS[species].recruitCost;
            const canAfford = berries >= cost;
            return (
              <button
                key={species}
                type="button"
                className="storybook-btn hl-interactive hl-recruit-btn"
                disabled={!canAfford}
                onClick={(e) => {
                  blurIfPointer(e);
                  onRecruitSquad(species);
                }}
                aria-label={`Recruit ${SQUAD_SPECS[species].name} for ${cost} berries`}
                title={`${SQUAD_SPECS[species].name} (${SQUAD_SPECS[species].role}): ${SQUAD_SPECS[species].trait}`}
              >
                <span>+ {SQUAD_SPECS[species].name}</span>
                <BerryIcon size={13} />
                <span>{cost}</span>
              </button>
            );
          })}
        </div>
      )}

      <div className="hl-squad-tray hl-interactive">
      {squads.map((squad, idx) => {
        const isSelected = squad.id === selectedSquadId;
        const hpPct = Math.max(0, Math.min(100, (squad.hp / Math.max(1, squad.maxHp)) * 100));
        const status = formatSquadStatus(squad);
        return (
          <button
            key={squad.id}
            type="button"
            className={`hl-squad-card hl-interactive${isSelected ? ' is-selected' : ''}${squad.isKnockedOut ? ' is-ko' : ''}`}
            onClick={(e) => {
              blurIfPointer(e);
              onSelectSquad(isSelected ? null : squad.id);
            }}
            aria-label={`${squad.name} squad (hotkey ${idx + 1}), level ${squad.level}, ${Math.ceil(squad.hp)} of ${squad.maxHp} HP, ${status.text}`}
            aria-pressed={isSelected}
            title={`[${idx + 1}] ${squad.name} (${SQUAD_SPECS[squad.species].role}) — ${SQUAD_SPECS[squad.species].trait}`}
          >
            <span className="hl-hotkey-badge" aria-hidden="true">
              {idx + 1}
            </span>

            <div
              className="hl-squad-levels"
              style={{
                position: 'absolute',
                top: -5,
                right: 4,
                display: 'flex',
                gap: 2,
              }}
              aria-hidden="true"
            >
              {Array.from({ length: Math.min(5, squad.level) }).map((_, i) => (
                <span
                  key={i}
                  style={{
                    width: 6,
                    height: 6,
                    borderRadius: '50%',
                    background: '#F0BE59',
                    border: '1px solid #34241B',
                  }}
                />
              ))}
            </div>

            <span
              className="hl-squad-role"
              style={{
                fontFamily: 'var(--font-hand)',
                fontSize: 13,
                fontWeight: 700,
                color: '#6b5d58',
                lineHeight: 1,
                marginBottom: 2,
              }}
            >
              {ROLE_TAGS[squad.species]}
            </span>

            <SquadPortrait
              species={squad.species}
              knockedOut={squad.isKnockedOut}
              active={isSelected}
              size={40}
            />

            <span
              className="hl-squad-name"
              style={{
                fontFamily: 'var(--font-display)',
                fontSize: 10,
                fontWeight: 700,
                lineHeight: 1.15,
                marginTop: 2,
              }}
            >
              {squad.name}
            </span>

            <div
              className="hl-squad-meta"
              style={{
                width: '100%',
                height: 4.5,
                borderRadius: 99,
                background: 'rgba(52, 36, 27, 0.18)',
                border: '1px solid rgba(52, 36, 27, 0.4)',
                overflow: 'hidden',
                marginTop: 2,
              }}
            >
              <div
                style={{
                  width: `${squad.isKnockedOut ? 0 : hpPct}%`,
                  height: '100%',
                  background:
                    hpPct > 55
                      ? '#7E9A54'
                      : hpPct > 28
                        ? '#E3A13B'
                        : '#C24B4A',
                  transition: 'width 0.18s ease',
                }}
              />
            </div>

            <span
              className="hl-squad-status"
              style={{
                marginTop: 3,
                width: '100%',
                fontFamily: 'var(--font-display)',
                fontSize: 8.5,
                fontWeight: 700,
                letterSpacing: '0.02em',
                padding: '1px 3px',
                borderRadius: 999,
                background: status.bg,
                color: status.color,
                textAlign: 'center',
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                border: '1px solid rgba(52, 36, 27, 0.35)',
              }}
            >
              {status.text}
            </span>
          </button>
        );
      })}
      </div>
    </div>
  </div>
));

interface BottomCenterProps {
  snapshot: HudSnapshot;
  selectedSquad: SquadState | null;
  onSelectCard: (uid: string | null) => void;
  onReroll: () => void;
  onBuyExtraTile: () => void;
  onOfferFeast?: () => void;
  onUpgradeSquad: (id: string) => void;
  onRepairAll: () => void;
  onTriggerAbility: (id: string) => void;
  onRingDuskBell: () => void;
}

const BottomCenterDeck = React.memo<BottomCenterProps>(({
  snapshot,
  selectedSquad,
  onSelectCard,
  onReroll,
  onBuyExtraTile,
  onOfferFeast,
  onUpgradeSquad,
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
      ? 'Relight/Mend'
      : snapshot.snuffedLanternCount > 0
        ? 'Relight'
        : 'Mend';

  const shouldNudgeDay1 =
    isDay &&
    snapshot.day === 1 &&
    !snapshot.selectedCardUid &&
    snapshot.placementsLeft === snapshot.maxPlacementsPerDay;

  const firstLanternUid = useMemo(
    () => snapshot.hand.find((c) => c.tileId === 'lantern_post')?.uid ?? null,
    [snapshot.hand],
  );

  const selectedUpgradeCost = selectedSquad
    ? (snapshot.squadUpgradeCosts?.[selectedSquad.id] ?? snapshot.upgradeCost)
    : snapshot.upgradeCost;

  return (
    <div className="hl-dock-center">
      {isDay && (
        <>
          <div className="hl-center-top-chips" style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', justifyContent: 'center', marginBottom: 4 }}>
            <div
              className="hl-placement-pips hl-interactive"
              role="status"
              aria-label={`Placements remaining: ${snapshot.placementsLeft} of ${snapshot.maxPlacementsPerDay}`}
              title={`${snapshot.placementsLeft} of ${snapshot.maxPlacementsPerDay} tile placements left today`}
            >
              <span className="hl-placement-label">Place</span>
              <span className="hl-pips-row" aria-hidden="true">
                {Array.from({ length: snapshot.maxPlacementsPerDay }).map((_, i) => (
                  <span
                    key={i}
                    className={`hl-pip${i < snapshot.placementsLeft ? ' is-lit' : ''}`}
                  />
                ))}
              </span>
            </div>

            {selectedSquad && (
              <div
                className="parchment-panel hl-interactive"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 7,
                  padding: '3px 9px',
                  fontSize: 11.5,
                }}
              >
                <span style={{ fontFamily: 'var(--font-display)', fontWeight: 700, fontSize: 10.5 }}>
                  {selectedSquad.name} Lv.{selectedSquad.level}
                </span>
                <button
                  type="button"
                  className="storybook-btn storybook-btn--amber"
                  disabled={snapshot.berries < selectedUpgradeCost}
                  onClick={(e) => {
                    blurIfPointer(e);
                    onUpgradeSquad(selectedSquad.id);
                  }}
                  aria-label={`Upgrade ${selectedSquad.name} for ${selectedUpgradeCost} berries`}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 4,
                    padding: '2px 8px',
                    fontSize: 10,
                  }}
                >
                  <span>Upgrade</span>
                  <BerryIcon size={12} />
                  <span>{selectedUpgradeCost}</span>
                </button>
              </div>
            )}
          </div>

          <div className="hl-show-mobile hl-day-actions" style={{ display: 'none' }}>
            <button
              type="button"
              className="storybook-btn hl-interactive"
              disabled={snapshot.berries < snapshot.rerollCost}
              onClick={(e) => {
                blurIfPointer(e);
                onReroll();
              }}
              aria-label={`Reroll tile hand for ${snapshot.rerollCost} berries`}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 5,
              }}
            >
              <span>Reroll</span>
              <BerryIcon size={12} />
              <span>{snapshot.rerollCost}</span>
            </button>

            <button
              type="button"
              className="storybook-btn hl-interactive"
              disabled={snapshot.berries < snapshot.extraTileCost}
              onClick={(e) => {
                blurIfPointer(e);
                onBuyExtraTile();
              }}
              aria-label={`Buy extra tile placement for ${snapshot.extraTileCost} berries`}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 5,
              }}
            >
              <span>+Tile</span>
              <BerryIcon size={12} />
              <span>{snapshot.extraTileCost}</span>
            </button>

            <button
              type="button"
              className="storybook-btn hl-feast-btn hl-interactive"
              disabled={feastDisabled}
              onClick={(e) => {
                blurIfPointer(e);
                onOfferFeast?.();
              }}
              aria-label={`Offer ${feastStep} berries toward Bountiful Harvest victory (${snapshot.harvestOffered} of ${snapshot.harvestGoal})`}
              title={`Offer ${feastStep} berries toward Bountiful Harvest victory (${snapshot.harvestOffered}/${snapshot.harvestGoal}).`}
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

            {snapshot.needsRepair && (
              <button
                type="button"
                className={`storybook-btn storybook-btn--amber hl-interactive${snapshot.snuffedLanternCount > 0 && snapshot.berries >= snapshot.repairCost ? ' hl-snuffed-alert' : ''}`}
                disabled={snapshot.berries < snapshot.repairCost}
                onClick={(e) => {
                  blurIfPointer(e);
                  onRepairAll();
                }}
                aria-label={`${repairLabel} lanterns and hearth for ${snapshot.repairCost} berries`}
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
          </div>

          <div className="hl-card-tray">
            <div className="hl-hand-row">
              <div className="hl-cards-fan">
                {snapshot.hand.map((card, idx) => {
                  const isSelected = card.uid === snapshot.selectedCardUid;
                  const canAfford = snapshot.berries >= card.cost;
                  const disabled = !isSelected && (snapshot.placementsLeft <= 0 || !canAfford);
                  const mid = (snapshot.hand.length - 1) / 2;
                  const angle = (idx - mid) * 1.8;
                  const archDrop = Math.abs(idx - mid) * 2.0;
                  const isNudge = shouldNudgeDay1 && card.uid === firstLanternUid && !disabled;

                  return (
                    <button
                      key={card.uid}
                      type="button"
                      className={`hl-tile-card hl-interactive${isSelected ? ' is-selected' : ''}${isNudge ? ' is-onboard-nudge' : ''}`}
                      disabled={disabled}
                      onClick={(e) => {
                        blurIfPointer(e);
                        onSelectCard(isSelected ? null : card.uid);
                      }}
                      aria-label={`${card.name} card, ${card.cost === 0 ? 'free' : `${card.cost} berries`}. ${card.shortDesc}`}
                      aria-pressed={isSelected}
                      style={{
                        transform: `translateY(${archDrop}px) rotate(${angle}deg)`,
                      }}
                    >
                      {isNudge && (
                        <span
                          className="hl-tile-nudge"
                          style={{
                            position: 'absolute',
                            top: -26,
                            left: '50%',
                            transform: 'translateX(-50%)',
                            padding: '1px 8px',
                            borderRadius: 999,
                            fontFamily: 'var(--font-hand)',
                            fontSize: 13,
                            fontWeight: 700,
                            whiteSpace: 'nowrap',
                            background: '#ffe9a8',
                            color: '#34241B',
                            border: '1.3px solid #34241B',
                            boxShadow: '0 2px 6px rgba(52, 36, 27, 0.18)',
                            pointerEvents: 'none',
                          }}
                        >
                          Light a Landmark!
                        </span>
                      )}

                      <span
                        className="hl-tile-cost"
                        style={{
                          position: 'absolute',
                          top: -7,
                          right: 6,
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 2,
                          padding: '1px 6px',
                          borderRadius: 999,
                          fontFamily: 'var(--font-display)',
                          fontSize: 9.5,
                          fontWeight: 700,
                          border: '1.3px solid #34241B',
                          background:
                            card.cost === 0
                              ? '#84B3A4'
                              : canAfford
                                ? '#F5D282'
                                : '#C24B4A',
                          color: !canAfford ? '#FFF8EA' : '#34241B',
                        }}
                      >
                        {card.cost === 0 ? (
                          'FREE'
                        ) : (
                          <>
                            <BerryIcon size={10} />
                            {card.cost}
                          </>
                        )}
                      </span>

                      <TileCardArt tileId={card.tileId} size={48} />

                      <span
                        className="hl-tile-title"
                        style={{
                          fontFamily: 'var(--font-display)',
                          fontSize: 10.5,
                          fontWeight: 700,
                          marginTop: 4,
                          lineHeight: 1.12,
                        }}
                      >
                        {card.name}
                      </span>

                      <span
                        className="hl-tile-desc"
                        style={{
                          fontSize: 10.5,
                          lineHeight: 1.16,
                          marginTop: 2,
                          color: '#5a4638',
                          display: '-webkit-box',
                          WebkitLineClamp: 2,
                          WebkitBoxOrient: 'vertical',
                          overflow: 'hidden',
                        }}
                      >
                        {card.shortDesc}
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="hl-day-actions hl-hide-mobile">
                <button
                  type="button"
                  className="storybook-btn hl-interactive"
                  disabled={snapshot.berries < snapshot.rerollCost}
                  onClick={(e) => {
                    blurIfPointer(e);
                    onReroll();
                  }}
                  aria-label={`Reroll tile hand for ${snapshot.rerollCost} berries`}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 6,
                    padding: '5px 9px',
                    fontSize: 10.5,
                    minWidth: 88,
                    borderRadius: 999,
                  }}
                >
                  <span>Reroll</span>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 2 }}>
                    <BerryIcon size={12} />
                    {snapshot.rerollCost}
                  </span>
                </button>

                <button
                  type="button"
                  className="storybook-btn hl-interactive"
                  disabled={snapshot.berries < snapshot.extraTileCost}
                  onClick={(e) => {
                    blurIfPointer(e);
                    onBuyExtraTile();
                  }}
                  aria-label={`Buy extra tile placement for ${snapshot.extraTileCost} berries`}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 6,
                    padding: '5px 9px',
                    fontSize: 10.5,
                    minWidth: 88,
                    borderRadius: 999,
                  }}
                >
                  <span>+Tile</span>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 2 }}>
                    <BerryIcon size={12} />
                    {snapshot.extraTileCost}
                  </span>
                </button>

                <button
                  type="button"
                  className="storybook-btn hl-feast-btn hl-interactive"
                  disabled={feastDisabled}
                  onClick={(e) => {
                    blurIfPointer(e);
                    onOfferFeast?.();
                  }}
                  aria-label={`Offer ${feastStep} berries toward Bountiful Harvest victory (${snapshot.harvestOffered} of ${snapshot.harvestGoal})`}
                  title={`Offer ${feastStep} berries toward Bountiful Harvest victory (${snapshot.harvestOffered}/${snapshot.harvestGoal}).`}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 6,
                    padding: '5px 9px',
                    fontSize: 10.5,
                    minWidth: 88,
                    borderRadius: 999,
                  }}
                >
                  <span>Feast</span>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 2 }}>
                    <BerryIcon size={12} />
                    {feastStep}
                  </span>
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
                    aria-label={`${repairLabel} lanterns and hearth for ${snapshot.repairCost} berries`}
                    title={`Repair/relight all (${snapshot.repairCost} berries)`}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 5,
                      padding: '5px 9px',
                      fontSize: 10,
                      minWidth: 88,
                    }}
                  >
                    <span>{repairLabel}</span>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 2 }}>
                      <BerryIcon size={12} />
                      {snapshot.repairCost}
                    </span>
                  </button>
                )}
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
        const isArmed = snapshot.armedAbilitySquadId === selectedSquad.id;
        const cdPct =
          selectedSquad.abilityCooldown > 0
            ? Math.max(0, Math.min(100, (selectedSquad.abilityCooldownRemaining / selectedSquad.abilityCooldown) * 100))
            : 0;
        const canTrigger = !selectedSquad.isKnockedOut && !onCooldown && !isActive;

        return (
          <div className="parchment-panel hl-interactive hl-night-command">
            <SquadPortrait
              species={selectedSquad.species}
              knockedOut={selectedSquad.isKnockedOut}
              active={true}
              size={50}
            />

            <div style={{ display: 'flex', flexDirection: 'column', gap: 2, minWidth: 96 }}>
              <div style={{ display: 'flex', alignItems: 'baseline', gap: 6 }}>
                <span style={{ fontFamily: 'var(--font-display)', fontSize: 13.5, fontWeight: 800 }}>
                  {selectedSquad.name}
                </span>
                <span style={{ fontSize: 10.5, fontWeight: 700, opacity: 0.7 }}>
                  Lv.{selectedSquad.level}
                </span>
              </div>
              <span style={{ fontSize: 11.5, fontWeight: 600, color: '#6B5D58' }}>
                HP {Math.ceil(selectedSquad.hp)} / {selectedSquad.maxHp}
              </span>
              {isArmed ? (
                <>
                  <span className="hl-only-pointer" style={{ fontSize: 10.5, fontWeight: 700, color: '#B4601E' }}>
                    Target: L-Click Tile · Cancel: R-Click
                  </span>
                  <span className="hl-only-touch" style={{ fontSize: 10.5, fontWeight: 700, color: '#B4601E' }}>
                    Tap tile to cast
                  </span>
                </>
              ) : (
                <>
                  <span className="hl-only-pointer" style={{ fontSize: 10.5, fontWeight: 700, color: '#578275' }}>
                    Move: L-Click Tile
                  </span>
                  <span className="hl-only-touch" style={{ fontSize: 10.5, fontWeight: 700, color: '#578275' }}>
                    Tap tile to move
                  </span>
                </>
              )}
            </div>

            <div
              className="hl-night-cmd-divider"
              style={{
                width: 1.5,
                height: 44,
                background: 'rgba(52, 36, 27, 0.2)',
                flexShrink: 0,
              }}
            />

            <div style={{ display: 'flex', flexDirection: 'column', gap: 4, flex: 1, minWidth: 0 }}>
              <button
                type="button"
                className={`storybook-btn storybook-btn--amber hl-ability-btn${isArmed ? ' is-armed' : ''}`}
                disabled={!canTrigger}
                onClick={(e) => {
                  blurIfPointer(e);
                  onTriggerAbility(selectedSquad.id);
                }}
                aria-label={isArmed ? `Cancel ${selectedSquad.abilityName} targeting` : `Arm ${selectedSquad.abilityName}`}
                aria-pressed={isArmed}
                style={{
                  position: 'relative',
                  overflow: 'hidden',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 6,
                  padding: '6px 10px',
                  fontSize: 11.5,
                  borderRadius: 12,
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
                  <AbilityIcon species={selectedSquad.species} size={16} />
                  <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {selectedSquad.abilityName}
                  </span>
                </span>
                <span
                  style={{
                    position: 'relative',
                    fontSize: 9.5,
                    fontWeight: 700,
                    padding: '2px 7px',
                    borderRadius: 999,
                    background: isArmed
                      ? '#B85D19'
                      : isActive
                        ? '#5B803A'
                        : onCooldown
                          ? '#34241B'
                          : 'rgba(52, 36, 27, 0.14)',
                    color: isArmed || isActive || onCooldown ? '#FFF8E8' : '#34241B',
                    whiteSpace: 'nowrap',
                    flexShrink: 0,
                  }}
                >
                  {selectedSquad.isKnockedOut
                    ? 'KO'
                    : isActive
                      ? `ACTIVE ${Math.ceil(selectedSquad.abilityActiveRemaining)}s`
                      : onCooldown
                        ? `${selectedSquad.abilityCooldownRemaining.toFixed(1)}s`
                        : isArmed
                          ? (
                            <>
                              <span className="hl-only-pointer">CLICK TILE · ESC</span>
                              <span className="hl-only-touch">TAP TARGET</span>
                            </>
                          )
                          : (
                            <>
                              <span className="hl-only-pointer">ARM (SPACE)</span>
                              <span className="hl-only-touch">AIM</span>
                            </>
                          )}
                </span>
              </button>
              <span style={{ fontSize: 11, lineHeight: 1.15, color: '#6B5D58' }}>
                {selectedSquad.abilityDesc}
              </span>
            </div>
          </div>
        );
      })()}

      {isNight && !selectedSquad && (
        <div className="hl-night-whisper">
          Select a squad (1–4) for 0.2x Slow-Mo
        </div>
      )}
    </div>
  );
});

interface HoverTooltipProps {
  isDay: boolean;
  selectedCardUid: string | null;
  hoveredTile: HudSnapshot['hoveredTile'];
  hoveredTileInfo: HudSnapshot['hoveredTileInfo'];
  hoveredLandmark: HudSnapshot['landmarks'][number] | null;
}

const HoverTooltip = React.memo<HoverTooltipProps>(({
  isDay,
  selectedCardUid,
  hoveredTile,
  hoveredTileInfo,
  hoveredLandmark,
}) => (
    <div className="hl-dock-right">
      {hoveredTileInfo && hoveredTile && (() => {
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

        return (
          <div className="parchment-panel hl-hover-card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 6 }}>
              <span style={{ fontFamily: 'var(--font-display)', fontSize: 12, fontWeight: 800 }}>
                {tileName}
              </span>
              <span style={{ fontSize: 10, opacity: 0.6, fontWeight: 600 }}>
                ({hoveredTile.x},{hoveredTile.y})
              </span>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 5, flexWrap: 'wrap' }}>
              <span
                style={{
                  fontFamily: 'var(--font-display)',
                  fontSize: 9.5,
                  fontWeight: 700,
                  padding: '1px 6px',
                  borderRadius: 99,
                  border: '1px solid #34241B',
                  background: statusBg,
                  color: statusLabel === 'LIT' ? '#34241B' : '#FFF8EA',
                }}
              >
                {statusLabel}
              </span>
              {info.terrain === 'creek' && (
                <span
                  style={{
                    fontFamily: 'var(--font-display)',
                    fontSize: 9.5,
                    fontWeight: 700,
                    padding: '1px 6px',
                    borderRadius: 99,
                    border: '1px solid #34241B',
                    background: '#6CA6B0',
                    color: '#F4FDFF',
                  }}
                >
                  CREEK
                </span>
              )}
              {hoveredLandmark?.raidedThisNight && (
                <span
                  style={{
                    fontFamily: 'var(--font-display)',
                    fontSize: 9.5,
                    fontWeight: 700,
                    padding: '1px 6px',
                    borderRadius: 99,
                    border: '1px solid #34241B',
                    background: '#9B3A42',
                    color: '#FFF5F5',
                  }}
                >
                  RAIDED
                </span>
              )}
            </div>

            {info.landmarkName && (
              <div
                style={{
                  marginTop: 1,
                  padding: '4px 7px',
                  borderRadius: 10,
                  background: info.landmarkLit
                    ? 'rgba(240, 190, 89, 0.26)'
                    : 'rgba(52, 36, 27, 0.07)',
                  border: '1px solid rgba(52, 36, 27, 0.22)',
                  fontSize: 10.5,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 4 }}>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3, fontWeight: 700 }}>
                    <LandmarkIcon landmarkId={hoveredLandmark?.landmarkId} size={12} />
                    {info.landmarkName}
                  </span>
                  <span
                    style={{
                      fontFamily: 'var(--font-display)',
                      fontSize: 9,
                      fontWeight: 800,
                      color: info.landmarkLit ? '#4E752B' : '#6A5847',
                    }}
                  >
                    {info.landmarkLit ? 'ACTIVE' : 'DORMANT'}
                  </span>
                </div>
                {hoveredLandmark?.description && (
                  <div style={{ fontSize: 10.5, opacity: 0.85, marginTop: 1, lineHeight: 1.15 }}>
                    {hoveredLandmark.description}
                  </div>
                )}
              </div>
            )}

            {showHp && (
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 1 }}>
                <span style={{ fontSize: 10, fontWeight: 700 }}>HP {Math.ceil(info.hp)}/{info.maxHp}</span>
                <div
                  style={{
                    flex: 1,
                    height: 4,
                    borderRadius: 99,
                    background: 'rgba(52, 36, 27, 0.18)',
                    overflow: 'hidden',
                    border: '1px solid rgba(52, 36, 27, 0.36)',
                  }}
                >
                  <div
                    style={{
                      width: `${hpPct}%`,
                      height: '100%',
                      background: hpPct > 50 ? '#6DA35D' : hpPct > 25 ? '#E3A13B' : '#C24B4A',
                    }}
                  />
                </div>
              </div>
            )}

            {((info.synergies && info.synergies.length > 0) ||
              (info.wouldLightLandmarks && info.wouldLightLandmarks.length > 0)) && (
              <div style={{ display: 'flex', alignItems: 'center', gap: 4, flexWrap: 'wrap', marginTop: 2 }}>
                {info.synergies?.map((syn) => (
                  <span key={syn.id} className="hl-synergy-pill">
                    {syn.label}
                  </span>
                ))}
                {info.wouldLightLandmarks?.map((lmName) => (
                  <span key={lmName} className="hl-synergy-pill is-link">
                    ✦ Lights: {lmName}
                  </span>
                ))}
              </div>
            )}

            {isDay && selectedCardUid && (
              <div
                style={{
                  marginTop: 2,
                  padding: '2px 8px',
                  borderRadius: 999,
                  fontFamily: 'var(--font-display)',
                  fontSize: 10,
                  fontWeight: 800,
                  border: '1.5px solid #34241B',
                  background: info.canPlaceSelectedCard
                    ? info.willAutoBridge
                      ? '#5C98A4'
                      : '#6B9443'
                    : '#C24B4A',
                  color: '#FFF9ED',
                  textAlign: 'center',
                }}
              >
                {info.canPlaceSelectedCard
                  ? info.willAutoBridge
                    ? 'AUTO-BRIDGE'
                    : '✓ VALID'
                  : `✗ ${info.placeReason ?? 'Invalid tile'}`}
              </div>
            )}
          </div>
        );
      })()}
    </div>
  ));

export const Hud: React.FC<HudProps> = ({
  snapshot,
  onSelectCard,
  onReroll,
  onBuyExtraTile,
  onOfferFeast,
  onRingDuskBell,
  onSelectSquad,
  onTriggerAbility,
  onRecruitSquad,
  onUpgradeSquad,
  onRepairAll,
  onTogglePause,
  onSetSpeed,
  onToggleMute,
  onResetCamera,
  onSetSeasonTheme,
  onOpenJournal,
}) => {
  const isDay = snapshot.phase === 'DAY_PHASE';
  const isNight = snapshot.phase === 'NIGHT_PHASE';

  const litLandmarksCount = useMemo(
    () => snapshot.landmarks.filter((lm) => lm.isLit).length,
    [snapshot.landmarks],
  );

  const landmarkSummary = useMemo(
    () => snapshot.landmarks.map((l) => `${l.name}: ${l.isLit ? 'Lit' : 'Dark'}`).join('\n'),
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

  const slowActive = !snapshot.isPaused && snapshot.isSlowMo;
  const autoSlowMoActive = slowActive && snapshot.selectedSquadId !== null;

  return (
    <div className={`hl-hud-root${isNight ? ' is-night' : ''}`} role="region" aria-label="Hearthlight HUD">
      <div
        className={`hl-slowmo-vignette${isNight && slowActive ? ' is-active' : ''}`}
        aria-hidden="true"
      />

      <TopLeftCluster
        hearthHp={snapshot.hearthHp}
        hearthMaxHp={snapshot.hearthMaxHp}
        berries={snapshot.berries}
        estimatedBerryIncome={snapshot.estimatedBerryIncome}
        tethersLitCount={snapshot.tethersLitCount}
        litLandmarksCount={litLandmarksCount}
        totalLandmarks={snapshot.landmarks.length}
        landmarkSummary={landmarkSummary}
        snuffedLanternCount={snapshot.snuffedLanternCount}
        activeBoons={snapshot.activeBoons ?? []}
        day={snapshot.day}
        maxDays={snapshot.maxDays}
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
        onRingDuskBell={onRingDuskBell}
        onTogglePause={onTogglePause}
        onSetSpeed={onSetSpeed}
      />

      <div className="hl-bottom-dock">
        <SquadStrip
          isDay={isDay}
          berries={snapshot.berries}
          squads={snapshot.squads}
          selectedSquadId={snapshot.selectedSquadId}
          availableRecruits={snapshot.availableRecruits}
          recruitCosts={snapshot.recruitCosts}
          onSelectSquad={onSelectSquad}
          onRecruitSquad={onRecruitSquad}
        />

        <BottomCenterDeck
          snapshot={snapshot}
          selectedSquad={selectedSquad}
          onSelectCard={onSelectCard}
          onReroll={onReroll}
          onBuyExtraTile={onBuyExtraTile}
          onOfferFeast={onOfferFeast}
          onUpgradeSquad={onUpgradeSquad}
          onRepairAll={onRepairAll}
          onTriggerAbility={onTriggerAbility}
          onRingDuskBell={onRingDuskBell}
        />

        <HoverTooltip
          isDay={isDay}
          selectedCardUid={snapshot.selectedCardUid}
          hoveredTile={snapshot.hoveredTile}
          hoveredTileInfo={snapshot.hoveredTileInfo}
          hoveredLandmark={hoveredLandmark}
        />
      </div>
    </div>
  );
};
