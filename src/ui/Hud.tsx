import React, { useEffect, useMemo, useRef, useState } from 'react';
import { BOON_SPECS, SEASON_THEMES, SQUAD_SPECS, TILE_SPECS } from '../game/constants';
import type { BoonId, EnemyKind, HudSnapshot, SeasonTheme, SquadSpecies, SquadState } from '../game/types';
import {
  AbilityIcon,
  BellIcon,
  BerryIcon,
  BoonIcon,
  BossCrownIcon,
  CrowIcon,
  HearthIcon,
  JournalIcon,
  LandmarkIcon,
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
  onOpenJournal?: () => void;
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
  onOpenJournal,
}) => {
  const hearthPct = Math.max(0, Math.min(100, (hearthHp / Math.max(1, hearthMaxHp)) * 100));

  return (
    <div
      style={{
        position: 'fixed',
        top: 12,
        left: 14,
        display: 'flex',
        flexDirection: 'column',
        gap: 6,
        alignItems: 'flex-start',
      }}
    >
      <div style={{ display: 'flex', gap: 7, alignItems: 'center' }}>
        <div
          className="parchment-ribbon hl-interactive"
          style={{ display: 'flex', alignItems: 'center', gap: 7, padding: '5px 10px 6px' }}
          title={`Central Hearth HP: ${hearthHp} of ${hearthMaxHp}`}
        >
          <HearthIcon size={22} />
          <div style={{ display: 'flex', flexDirection: 'column', gap: 2, minWidth: 68 }}>
            <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 6 }}>
              <span style={{ fontFamily: 'var(--font-display)', fontSize: 13, fontWeight: 800, lineHeight: 1 }}>
                {hearthHp}
                <span style={{ fontSize: 10.5, fontWeight: 600, opacity: 0.72 }}> / {hearthMaxHp}</span>
              </span>
            </div>
            <div
              style={{
                width: 68,
                height: 5,
                borderRadius: 99,
                background: 'rgba(43, 30, 22, 0.24)',
                border: '1px solid rgba(43, 30, 22, 0.55)',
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
                      ? 'linear-gradient(90deg, #b63d41 0%, #ea6a47 100%)'
                      : 'linear-gradient(90deg, #e07628 0%, #ffcf64 100%)',
                  transition: 'width 0.25s ease',
                }}
              />
            </div>
          </div>
        </div>

        <div
          className="parchment-ribbon hl-interactive"
          style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '5px 10px' }}
          title={`Berries: ${berries} (Estimated +${estimatedBerryIncome} at Dawn)`}
        >
          <BerryIcon size={21} />
          <span style={{ fontFamily: 'var(--font-display)', fontSize: 14, fontWeight: 800, lineHeight: 1 }}>
            {berries}
          </span>
          <span
            style={{
              fontSize: 11,
              fontWeight: 700,
              color: '#3D6725',
              background: 'rgba(117, 162, 68, 0.22)',
              border: '1px solid rgba(71, 109, 39, 0.45)',
              borderRadius: 99,
              padding: '1px 6px',
              lineHeight: 1.2,
            }}
          >
            +{estimatedBerryIncome} / day
          </span>
        </div>

        <button
          type="button"
          className="storybook-btn hl-icon-btn hl-interactive"
          onClick={(e) => {
            blurIfPointer(e);
            onOpenJournal?.();
          }}
          aria-label="Open Field Guide journal"
          title="Open Field Guide & Almanac"
          style={{ width: 32, height: 32 }}
        >
          <JournalIcon size={18} />
        </button>
      </div>

      <div
        className="parchment-panel hl-interactive"
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 8,
          padding: '3px 9px',
          fontSize: 12,
          fontWeight: 700,
          borderRadius: 6,
        }}
      >
        <span
          style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}
          title="Glowing String-Light Tethers connected to the Hearth"
        >
          <TetherIcon size={16} />
          <span>{tethersLitCount} Lit</span>
        </span>
        <span style={{ opacity: 0.4 }}>·</span>
        <span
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
            <span style={{ opacity: 0.4 }}>·</span>
            <span
              className="hl-snuffed-alert"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 3,
                padding: '1px 6px',
                borderRadius: 99,
                fontSize: 10.5,
                fontWeight: 700,
                color: '#FFF9E8',
                border: '1px solid #2B1E16',
                letterSpacing: '0.02em',
              }}
              title="Snuffed Lantern Posts can be relit with the Relight button or Hares' Kindle Dash!"
            >
              {snuffedLanternCount} Snuffed!
            </span>
          </>
        )}
      </div>

      {activeBoons.length > 0 && (
        <div className="hl-boon-strip hl-interactive" aria-label="Active Hearthlight Boons">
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
  isDay: boolean;
  isNight: boolean;
  slowActive: boolean;
  isPaused: boolean;
  objectiveText: string;
}

const TopCenterBanner = React.memo<TopCenterProps>(({
  isDay,
  isNight,
  slowActive,
  isPaused,
  objectiveText,
}) => (
  <div
    style={{
      position: 'fixed',
      top: 12,
      left: '50%',
      transform: 'translateX(-50%)',
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'center',
      maxWidth: '38vw',
    }}
  >
    {isDay && (
      <div
        className="parchment-ribbon"
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 7,
          padding: '5px 14px',
          fontSize: 13.5,
          fontWeight: 600,
          fontStyle: 'italic',
          textAlign: 'center',
          lineHeight: 1.2,
        }}
      >
        <span
          style={{
            width: 7,
            height: 7,
            borderRadius: '50%',
            background: '#EA9B3A',
            border: '1px solid #2B1E16',
            flexShrink: 0,
          }}
        />
        <span>{objectiveText}</span>
      </div>
    )}

    {isNight && slowActive && (
      <div
        className="parchment-ribbon hl-slowmo-banner"
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 9,
          padding: '6px 16px',
          background: 'linear-gradient(180deg, #FFF5D2 0%, #F7D488 100%)',
          borderColor: '#7A4913',
        }}
      >
        <span
          style={{
            fontFamily: 'var(--font-display)',
            fontSize: 13.5,
            fontWeight: 800,
            letterSpacing: '0.07em',
            color: '#2B1E16',
          }}
        >
          TACTICAL SLOW-MO
        </span>
        <span
          style={{
            fontFamily: 'var(--font-display)',
            fontSize: 10.5,
            fontWeight: 700,
            color: '#FFF6DE',
            background: '#6E4117',
            border: '1px solid #2B1E16',
            borderRadius: 99,
            padding: '2px 7px',
          }}
        >
          0.2x TIME
        </span>
      </div>
    )}

    {isNight && isPaused && (
      <div
        className="parchment-ribbon"
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 8,
          padding: '5px 15px',
          background: 'linear-gradient(180deg, #EAE4EE 0%, #CFC7D8 100%)',
          borderColor: '#2A2E45',
        }}
      >
        <span
          style={{
            fontFamily: 'var(--font-display)',
            fontSize: 13,
            fontWeight: 800,
            letterSpacing: '0.08em',
            color: '#2A2E45',
          }}
        >
          PAUSED
        </span>
      </div>
    )}
  </div>
));

interface TopRightProps {
  isDay: boolean;
  isNight: boolean;
  day: number;
  maxDays: number;
  muted: boolean;
  seasonTheme: SeasonTheme;
  isPaused: boolean;
  slowActive: boolean;
  autoSlowMoActive: boolean;
  speedPreference: 1 | 2;
  enemiesRemaining: number;
  enemiesTotal: number;
  incomingCounts: Record<EnemyKind, number>;
  waveFlavorText: string;
  nightTitle?: string;
  weather: HudSnapshot['wavePlan']['weather'];
  bossKind?: HudSnapshot['wavePlan']['bossKind'];
  onToggleMute: () => void;
  onResetCamera: () => void;
  onSetSeasonTheme?: (theme: SeasonTheme) => void;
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
  isPaused,
  slowActive,
  autoSlowMoActive,
  speedPreference,
  enemiesRemaining,
  enemiesTotal,
  incomingCounts,
  waveFlavorText,
  nightTitle,
  weather,
  bossKind,
  onToggleMute,
  onResetCamera,
  onSetSeasonTheme,
  onRingDuskBell,
  onTogglePause,
  onSetSpeed,
}) => {
  const [showControls, setShowControls] = useState(false);
  const helpRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!showControls) return;
    const onPointerDown = (e: PointerEvent) => {
      if (helpRef.current && !helpRef.current.contains(e.target as Node)) {
        setShowControls(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowControls(false);
    };
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [showControls]);

  const speed1Active = !isPaused && !slowActive && speedPreference === 1;
  const speed2Active = !isPaused && !slowActive && speedPreference === 2;
  const raiderPct =
    enemiesTotal > 0 ? Math.max(0, Math.min(100, (enemiesRemaining / enemiesTotal) * 100)) : 0;

  return (
    <div
      style={{
        position: 'fixed',
        top: 12,
        right: 14,
        display: 'flex',
        flexDirection: 'column',
        gap: 6,
        alignItems: 'flex-end',
      }}
    >
      {/* Row 1: Utility icons + Day Ribbon */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
        <div ref={helpRef} style={{ position: 'relative' }}>
          <button
            type="button"
            className="storybook-btn hl-icon-btn hl-interactive"
            onClick={(e) => {
              blurIfPointer(e);
              setShowControls((v) => !v);
            }}
            aria-label="Controls guide"
            aria-expanded={showControls}
            title="Controls guide (?)"
          >
            ?
          </button>

          {showControls && (
            <div
              className="parchment-panel hl-controls-popover hl-interactive"
              role="dialog"
              aria-label="Keyboard and mouse controls"
            >
              <div
                style={{
                  fontFamily: 'var(--font-display)',
                  fontSize: 12,
                  fontWeight: 800,
                  letterSpacing: '0.05em',
                  borderBottom: '1px dashed rgba(43, 30, 22, 0.3)',
                  paddingBottom: 4,
                  marginBottom: 2,
                }}
              >
                Field Guide Controls
              </div>
              <div className="hl-controls-row"><span>Select Squads</span><span className="hl-kbd">1–4</span></div>
              <div className="hl-controls-row"><span>Bell / Ability / Slow-Mo</span><span className="hl-kbd">Space</span></div>
              <div className="hl-controls-row"><span>Pause (Night)</span><span className="hl-kbd">P</span></div>
              <div className="hl-controls-row"><span>Mute Audio</span><span className="hl-kbd">M</span></div>
              <div className="hl-controls-row"><span>Reset Camera</span><span className="hl-kbd">R</span></div>
              <div className="hl-controls-row"><span>Pan Camera</span><span className="hl-kbd">WASD / Arrows</span></div>
              <div className="hl-controls-row"><span>Zoom Diorama</span><span className="hl-kbd">Scroll Wheel</span></div>
              <div className="hl-controls-row"><span>Cancel Selection</span><span className="hl-kbd">Esc / R-Click</span></div>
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

        <button
          type="button"
          className="storybook-btn hl-icon-btn hl-interactive"
          onClick={(e) => {
            blurIfPointer(e);
            const nextIdx = (SEASON_ORDER.indexOf(seasonTheme) + 1) % SEASON_ORDER.length;
            onSetSeasonTheme?.(SEASON_ORDER[nextIdx]);
          }}
          aria-label={`Cycle season theme (current: ${SEASON_THEMES[seasonTheme]?.name ?? seasonTheme})`}
          title={`Season: ${SEASON_THEMES[seasonTheme]?.name ?? seasonTheme} (click to cycle)`}
        >
          <SeasonIcon theme={seasonTheme} size={16} />
        </button>

        <button
          type="button"
          className="storybook-btn hl-icon-btn hl-interactive"
          onClick={(e) => {
            blurIfPointer(e);
            onResetCamera();
          }}
          aria-label="Reset camera view"
          title="Reset camera view (R)"
        >
          <ResetCameraIcon size={16} />
        </button>

        <div
          className="parchment-ribbon hl-interactive"
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 7,
            padding: '5px 12px',
            background: isNight
              ? 'linear-gradient(180deg, #3D4363 0%, #2A2E45 100%)'
              : undefined,
            color: isNight ? '#FFF1CF' : '#2B1E16',
          }}
        >
          <span style={{ fontFamily: 'var(--font-display)', fontSize: 13, fontWeight: 800, letterSpacing: '0.06em' }}>
            DAY {day} · {isNight ? 'NIGHT' : 'MORNING'}
          </span>
          <span style={{ fontSize: 10.5, fontWeight: 600, opacity: isNight ? 0.72 : 0.62 }}>
            /{maxDays}
          </span>
        </div>
      </div>

      {/* Row 2 (Day): Dusk Bell + Compact Wave Scout */}
      {isDay && (
        <>
          <button
            type="button"
            className="storybook-btn storybook-btn--bell hl-interactive"
            onClick={(e) => {
              blurIfPointer(e);
              onRingDuskBell();
            }}
            aria-label="Ring Dusk Bell to start the night wave"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 7,
              padding: '7px 14px',
              fontSize: 12.5,
            }}
          >
            <BellIcon size={19} />
            <span>RING DUSK BELL</span>
            <span
              style={{
                fontSize: 10,
                fontWeight: 700,
                background: 'rgba(255, 240, 200, 0.2)',
                border: '1px solid rgba(255, 240, 200, 0.45)',
                borderRadius: 4,
                padding: '1px 4px',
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
              padding: '3px 9px',
              fontSize: 11.5,
              fontWeight: 700,
              borderRadius: 6,
            }}
            title={waveFlavorText}
          >
            <span style={{ fontFamily: 'var(--font-display)', fontSize: 10, opacity: 0.78, letterSpacing: '0.05em' }}>
              DUSK:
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
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 2, color: '#8C2327' }} title="The Lantern Thief (Boss)">
                <BossCrownIcon size={14} />
                <span>{incomingCounts.stoat_boss}</span>
              </span>
            )}
            {incomingCounts.briarback_boss > 0 && (
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 2, color: '#8C2327' }} title="The Pale Stag (Boss)">
                <BossCrownIcon size={14} />
                <span>{incomingCounts.briarback_boss}</span>
              </span>
            )}
          </div>

          {nightTitle && (
            <div
              className={`hl-night-ribbon hl-interactive ${
                bossKind ? 'is-boss' : weather === 'fog' ? 'is-fog' : weather === 'murmuration' ? 'is-murmuration' : ''
              }`}
              title={waveFlavorText}
            >
              {bossKind && <BossCrownIcon size={13} />}
              <span>{nightTitle}</span>
            </div>
          )}
        </>
      )}

      {/* Row 2 (Night): Raiders Remaining + Speed Pill */}
      {isNight && (
        <>
          {nightTitle && (
            <div
              className={`hl-night-ribbon hl-interactive ${
                bossKind ? 'is-boss' : weather === 'fog' ? 'is-fog' : weather === 'murmuration' ? 'is-murmuration' : ''
              }`}
              title={waveFlavorText}
            >
              {bossKind && <BossCrownIcon size={13} />}
              <span>{nightTitle}</span>
            </div>
          )}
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
                background: 'rgba(42, 46, 69, 0.2)',
                border: '1px solid rgba(43, 30, 22, 0.5)',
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
              borderRadius: 7,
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
            >
              ||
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
    {isDay && availableRecruits.length > 0 && (
      <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
        {availableRecruits.map((species) => {
          const cost = recruitCosts[species] ?? SQUAD_SPECS[species].recruitCost;
          const canAfford = berries >= cost;
          return (
            <button
              key={species}
              type="button"
              className="storybook-btn hl-interactive"
              disabled={!canAfford}
              onClick={(e) => {
                blurIfPointer(e);
                onRecruitSquad(species);
              }}
              aria-label={`Recruit ${SQUAD_SPECS[species].name} for ${cost} berries`}
              title={`${SQUAD_SPECS[species].name} (${SQUAD_SPECS[species].role}): ${SQUAD_SPECS[species].trait}`}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 4,
                padding: '3px 8px',
                fontSize: 10.5,
                borderRadius: 99,
              }}
            >
              <span>+ {SQUAD_SPECS[species].name}</span>
              <BerryIcon size={13} />
              <span>{cost}</span>
            </button>
          );
        })}
      </div>
    )}

    <div style={{ display: 'flex', gap: 6, alignItems: 'flex-end' }}>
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
                    background: '#F2C14E',
                    border: '1px solid #2B1E16',
                  }}
                />
              ))}
            </div>

            <span
              style={{
                fontFamily: 'var(--font-display)',
                fontSize: 9.5,
                fontWeight: 700,
                letterSpacing: '0.03em',
                textTransform: 'uppercase',
                color: '#5A402A',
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
              style={{
                fontFamily: 'var(--font-display)',
                fontSize: 10,
                fontWeight: 800,
                lineHeight: 1.15,
                marginTop: 2,
              }}
            >
              {squad.name}
            </span>

            <div
              style={{
                width: '100%',
                height: 4.5,
                borderRadius: 99,
                background: 'rgba(43, 30, 22, 0.25)',
                border: '1px solid rgba(43, 30, 22, 0.55)',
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
                      ? '#679942'
                      : hpPct > 28
                        ? '#E3A13B'
                        : '#C04044',
                  transition: 'width 0.18s ease',
                }}
              />
            </div>

            <span
              style={{
                marginTop: 3,
                width: '100%',
                fontFamily: 'var(--font-display)',
                fontSize: 9,
                fontWeight: 700,
                letterSpacing: '0.02em',
                padding: '1px 2px',
                borderRadius: 4,
                background: status.bg,
                color: status.color,
                textAlign: 'center',
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                border: '1px solid rgba(43, 30, 22, 0.45)',
              }}
            >
              {status.text}
            </span>
          </button>
        );
      })}
    </div>
  </div>
));

interface BottomCenterProps {
  snapshot: HudSnapshot;
  selectedSquad: SquadState | null;
  onSelectCard: (uid: string | null) => void;
  onReroll: () => void;
  onBuyExtraTile: () => void;
  onUpgradeSquad: (id: string) => void;
  onRepairAll: () => void;
  onTriggerAbility: (id: string) => void;
}

const BottomCenterDeck = React.memo<BottomCenterProps>(({
  snapshot,
  selectedSquad,
  onSelectCard,
  onReroll,
  onBuyExtraTile,
  onUpgradeSquad,
  onRepairAll,
  onTriggerAbility,
}) => {
  const isDay = snapshot.phase === 'DAY_PHASE';
  const isNight = snapshot.phase === 'NIGHT_PHASE';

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
          <div style={{ display: 'flex', alignItems: 'center', gap: 7, flexWrap: 'wrap', justifyContent: 'center', marginBottom: 4 }}>
            <div
              className="parchment-panel hl-interactive"
              style={{
                padding: '2px 10px',
                fontFamily: 'var(--font-display)',
                fontSize: 11,
                fontWeight: 700,
                borderRadius: 99,
                background:
                  snapshot.placementsLeft > 0
                    ? 'linear-gradient(180deg, #FFF5D2 0%, #F1D392 100%)'
                    : undefined,
              }}
            >
              Placements: {snapshot.placementsLeft} / {snapshot.maxPlacementsPerDay}
            </div>

            {selectedSquad && (
              <div
                className="parchment-panel hl-interactive"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 8,
                  padding: '2px 8px',
                  borderRadius: 99,
                  fontSize: 11.5,
                }}
              >
                <span style={{ fontFamily: 'var(--font-display)', fontWeight: 800, fontSize: 10.5 }}>
                  {selectedSquad.name} Lv.{selectedSquad.level}
                </span>
                <span style={{ fontSize: 10.5, opacity: 0.78 }}>Move: L-Click Tile</span>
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
                    borderRadius: 99,
                  }}
                >
                  <span>Upgrade</span>
                  <BerryIcon size={12} />
                  <span>{selectedUpgradeCost}</span>
                </button>
              </div>
            )}
          </div>

          <div className="hl-hand-row">
            <div className="hl-cards-fan">
              {snapshot.hand.map((card, idx) => {
                const isSelected = card.uid === snapshot.selectedCardUid;
                const canAfford = snapshot.berries >= card.cost;
                const disabled = !isSelected && (snapshot.placementsLeft <= 0 || !canAfford);
                const mid = (snapshot.hand.length - 1) / 2;
                const angle = (idx - mid) * 2.0;
                const archDrop = Math.abs(idx - mid) * 2.2;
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
                        style={{
                          position: 'absolute',
                          top: -22,
                          left: '50%',
                          transform: 'translateX(-50%)',
                          padding: '2px 7px',
                          borderRadius: 99,
                          fontFamily: 'var(--font-display)',
                          fontSize: 9.5,
                          fontWeight: 800,
                          whiteSpace: 'nowrap',
                          background: '#FFE79A',
                          color: '#2B1E16',
                          border: '1.5px solid #2B1E16',
                          boxShadow: '0 2px 6px rgba(43, 30, 22, 0.25)',
                          pointerEvents: 'none',
                        }}
                      >
                        Light a Landmark!
                      </span>
                    )}

                    <span
                      style={{
                        position: 'absolute',
                        top: -7,
                        right: 6,
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 2,
                        padding: '1px 6px',
                        borderRadius: 99,
                        fontFamily: 'var(--font-display)',
                        fontSize: 9.5,
                        fontWeight: 800,
                        border: '1.5px solid #2B1E16',
                        background:
                          card.cost === 0
                            ? '#6B9443'
                            : canAfford
                              ? '#F2C14E'
                              : '#B63D41',
                        color: card.cost === 0 || !canAfford ? '#FFF8E8' : '#2B1E16',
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
                      style={{
                        fontFamily: 'var(--font-display)',
                        fontSize: 10.5,
                        fontWeight: 800,
                        marginTop: 4,
                        lineHeight: 1.12,
                      }}
                    >
                      {card.name}
                    </span>

                    <span
                      style={{
                        fontSize: 10.5,
                        lineHeight: 1.16,
                        marginTop: 2,
                        color: '#4B3626',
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

            <div style={{ display: 'flex', flexDirection: 'column', gap: 5, marginBottom: 4 }}>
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
                  padding: '5px 8px',
                  fontSize: 10.5,
                  minWidth: 88,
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
                  padding: '5px 8px',
                  fontSize: 10.5,
                  minWidth: 88,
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
                className={`storybook-btn storybook-btn--amber hl-interactive${snapshot.needsRepair && snapshot.snuffedLanternCount > 0 && snapshot.berries >= snapshot.repairCost ? ' hl-snuffed-alert' : ''}`}
                disabled={!snapshot.needsRepair || snapshot.berries < snapshot.repairCost}
                onClick={(e) => {
                  blurIfPointer(e);
                  onRepairAll();
                }}
                aria-label={
                  snapshot.needsRepair
                    ? `${repairLabel} lanterns and hearth for ${snapshot.repairCost} berries`
                    : 'Nothing needs repair'
                }
                title={snapshot.needsRepair ? `Repair/relight all (${snapshot.repairCost} berries)` : 'All lanterns & Hearth are intact'}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 5,
                  padding: '5px 8px',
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
            </div>
          </div>
        </>
      )}

      {isNight && selectedSquad && (() => {
        const onCooldown = selectedSquad.abilityCooldownRemaining > 0;
        const isActive = selectedSquad.abilityActiveRemaining > 0;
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
              <span style={{ fontSize: 11.5, fontWeight: 600, color: '#4B3626' }}>
                HP {Math.ceil(selectedSquad.hp)} / {selectedSquad.maxHp}
              </span>
              <span style={{ fontSize: 10.5, fontWeight: 700, color: '#3F5D2B' }}>
                Move: L-Click Tile
              </span>
            </div>

            <div
              style={{
                width: 1.5,
                height: 44,
                background: 'rgba(43, 30, 22, 0.2)',
                flexShrink: 0,
              }}
            />

            <div style={{ display: 'flex', flexDirection: 'column', gap: 4, flex: 1, minWidth: 0 }}>
              <button
                type="button"
                className="storybook-btn storybook-btn--amber"
                disabled={!canTrigger}
                onClick={(e) => {
                  blurIfPointer(e);
                  onTriggerAbility(selectedSquad.id);
                }}
                aria-label={`Activate ${selectedSquad.abilityName}`}
                style={{
                  position: 'relative',
                  overflow: 'hidden',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 8,
                  padding: '6px 10px',
                  fontSize: 11.5,
                }}
              >
                {onCooldown && (
                  <span
                    aria-hidden="true"
                    style={{
                      position: 'absolute',
                      inset: 0,
                      width: `${cdPct}%`,
                      background: 'rgba(43, 30, 22, 0.26)',
                      pointerEvents: 'none',
                    }}
                  />
                )}
                <span style={{ position: 'relative', display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                  <AbilityIcon species={selectedSquad.species} size={16} />
                  {selectedSquad.abilityName}
                </span>
                <span
                  style={{
                    position: 'relative',
                    fontSize: 10,
                    fontWeight: 700,
                    padding: '1px 6px',
                    borderRadius: 4,
                    background: isActive
                      ? '#5B803A'
                      : onCooldown
                        ? '#4B3626'
                        : 'rgba(43, 30, 22, 0.14)',
                    color: isActive || onCooldown ? '#FFF8E8' : '#2B1E16',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {selectedSquad.isKnockedOut
                    ? 'KO'
                    : isActive
                      ? `ACTIVE ${Math.ceil(selectedSquad.abilityActiveRemaining)}s`
                      : onCooldown
                        ? `${selectedSquad.abilityCooldownRemaining.toFixed(1)}s`
                        : 'SPACE / R-CLICK'}
                </span>
              </button>
              <span style={{ fontSize: 11, lineHeight: 1.15, color: '#4B3626' }}>
                {selectedSquad.abilityDesc}
              </span>
            </div>
          </div>
        );
      })()}

      {isNight && !selectedSquad && (
        <div
          className="parchment-panel"
          style={{
            padding: '4px 12px',
            fontSize: 12,
            fontStyle: 'italic',
            fontWeight: 600,
            borderRadius: 99,
            opacity: 0.92,
          }}
        >
          Select a squad (1–4) for 0.2x Tactical Slow-Mo &amp; abilities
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
}) => {
  const hintText = isDay
    ? 'L-Click: Place / Select · R-Click: Cancel · Space: Dusk Bell'
    : 'L-Click Squad: Slow-Mo · R-Click/Space: Ability · P: Pause';

  return (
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
                  border: '1px solid #2B1E16',
                  background: statusBg,
                  color: statusLabel === 'LIT' ? '#2B1E16' : '#FFF8EA',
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
                    border: '1px solid #2B1E16',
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
                    border: '1px solid #2B1E16',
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
                  padding: '3px 6px',
                  borderRadius: 5,
                  background: info.landmarkLit
                    ? 'rgba(242, 193, 78, 0.28)'
                    : 'rgba(43, 30, 22, 0.08)',
                  border: '1px solid rgba(43, 30, 22, 0.25)',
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
                    background: 'rgba(43, 30, 22, 0.2)',
                    overflow: 'hidden',
                    border: '1px solid rgba(43, 30, 22, 0.4)',
                  }}
                >
                  <div
                    style={{
                      width: `${hpPct}%`,
                      height: '100%',
                      background: hpPct > 50 ? '#6DA35D' : hpPct > 25 ? '#E3A13B' : '#B84A39',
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
                  padding: '2px 7px',
                  borderRadius: 5,
                  fontFamily: 'var(--font-display)',
                  fontSize: 10,
                  fontWeight: 800,
                  border: '1.5px solid #2B1E16',
                  background: info.canPlaceSelectedCard
                    ? info.willAutoBridge
                      ? '#5C98A4'
                      : '#6B9443'
                    : '#B84A39',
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

      <div className="hl-control-hint" title={hintText}>
        {hintText}
      </div>
    </div>
  );
});

export const Hud: React.FC<HudProps> = ({
  snapshot,
  onSelectCard,
  onReroll,
  onBuyExtraTile,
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
    <div className="hl-hud-root" role="region" aria-label="Hearthlight HUD">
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
        onOpenJournal={onOpenJournal}
      />

      <TopCenterBanner
        isDay={isDay}
        isNight={isNight}
        slowActive={slowActive}
        isPaused={snapshot.isPaused}
        objectiveText={snapshot.objectiveText}
      />

      <TopRightCluster
        isDay={isDay}
        isNight={isNight}
        day={snapshot.day}
        maxDays={snapshot.maxDays}
        muted={snapshot.muted}
        seasonTheme={snapshot.seasonTheme ?? 'autumn'}
        isPaused={snapshot.isPaused}
        slowActive={slowActive}
        autoSlowMoActive={autoSlowMoActive}
        speedPreference={snapshot.speedPreference}
        enemiesRemaining={snapshot.enemiesRemaining}
        enemiesTotal={snapshot.enemiesTotal}
        incomingCounts={incomingCounts}
        waveFlavorText={snapshot.wavePlan.flavorText}
        nightTitle={snapshot.wavePlan.nightTitle}
        weather={snapshot.wavePlan.weather}
        bossKind={snapshot.wavePlan.bossKind}
        onToggleMute={onToggleMute}
        onResetCamera={onResetCamera}
        onSetSeasonTheme={onSetSeasonTheme}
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
          onUpgradeSquad={onUpgradeSquad}
          onRepairAll={onRepairAll}
          onTriggerAbility={onTriggerAbility}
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
