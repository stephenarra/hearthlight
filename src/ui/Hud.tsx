import React, { useMemo } from 'react';
import { SQUAD_SPECS, TILE_SPECS } from '../game/constants';
import type { EnemyKind, HudSnapshot, SquadSpecies, SquadState } from '../game/types';
import {
  BellIcon,
  BerryIcon,
  CrowIcon,
  HearthIcon,
  LandmarkIcon,
  ResetCameraIcon,
  ShieldIcon,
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
}

const ROLE_TAGS: Record<SquadSpecies, string> = {
  badger: 'Tank',
  hare: 'Light',
  otter: 'Creek',
  squirrel: 'Range',
};

const HUD_STYLES = `
.hl-hud-root {
  position: fixed;
  inset: 0;
  pointer-events: none;
  z-index: 20;
  font-family: var(--font-body);
  color: var(--ink-brown);
}
.hl-interactive {
  pointer-events: auto;
}
.hl-icon-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 30px;
  height: 30px;
  padding: 0;
  border-radius: 7px;
}
.hl-icon-btn:focus-visible,
.hl-squad-card:focus-visible,
.hl-tile-card:focus-visible,
.storybook-btn:focus-visible {
  outline: 2.5px solid #ffb85c;
  outline-offset: 2px;
}
.hl-tile-card {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  width: 104px;
  padding: 6px 6px 7px;
  background: linear-gradient(180deg, #fcf4e2 0%, #ecd7b2 65%, #dfc292 100%);
  border: 2.3px solid var(--ink-brown);
  border-radius: 9px;
  box-shadow:
    0 3px 0 rgba(43, 30, 22, 0.85),
    0 8px 18px rgba(43, 30, 22, 0.25),
    inset 0 1px 0 rgba(255, 255, 255, 0.82);
  cursor: pointer;
  color: var(--ink-brown);
  text-align: center;
  transition: transform 0.14s cubic-bezier(0.2, 0.85, 0.25, 1.2), box-shadow 0.14s ease, border-color 0.14s ease;
  transform-origin: bottom center;
}
.hl-tile-card:hover:not(:disabled) {
  transform: translateY(-9px) rotate(0deg) scale(1.035) !important;
  box-shadow:
    0 8px 0 rgba(43, 30, 22, 0.78),
    0 14px 24px rgba(43, 30, 22, 0.3),
    0 0 12px rgba(255, 198, 92, 0.45);
  z-index: 6;
}
.hl-tile-card.is-selected {
  transform: translateY(-14px) rotate(0deg) scale(1.055) !important;
  border-color: #c97d1d;
  box-shadow:
    0 0 0 2.5px #ffe28e,
    0 0 18px rgba(255, 184, 92, 0.85),
    0 10px 0 rgba(43, 30, 22, 0.72),
    0 16px 26px rgba(43, 30, 22, 0.36);
  z-index: 8;
}
.hl-tile-card:disabled {
  opacity: 0.56;
  cursor: not-allowed;
  filter: saturate(0.75);
}
.hl-squad-card {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  width: 74px;
  padding: 5px 4px 4px;
  background: linear-gradient(180deg, #faf0da 0%, #e7d1ab 100%);
  border: 2.2px solid var(--ink-brown);
  border-radius: 8px;
  box-shadow:
    0 3px 0 rgba(43, 30, 22, 0.84),
    0 6px 14px rgba(43, 30, 22, 0.25),
    inset 0 1px 0 rgba(255, 255, 255, 0.76);
  cursor: pointer;
  color: var(--ink-brown);
  transition: transform 0.12s ease, box-shadow 0.12s ease, border-color 0.12s ease;
}
.hl-squad-card:hover {
  transform: translateY(-3px);
}
.hl-squad-card.is-selected {
  transform: translateY(-6px);
  border-color: #b87018;
  box-shadow:
    0 0 0 2px #ffe08a,
    0 0 14px rgba(255, 184, 92, 0.72),
    0 6px 0 rgba(43, 30, 22, 0.76);
}
.hl-squad-card.is-ko {
  opacity: 0.72;
  background: linear-gradient(180deg, #e5dac9 0%, #cfc1ab 100%);
}
.hl-snuffed-alert {
  animation: hlSnuffedPulse 1.5s ease-in-out infinite;
}
.hl-slowmo-banner {
  animation: hlSlowMoGlow 2.1s ease-in-out infinite;
}
@keyframes hlSnuffedPulse {
  0%, 100% {
    background: #d96b2e;
    box-shadow: 0 0 0 0 rgba(255, 152, 56, 0.65);
  }
  50% {
    background: #e98a35;
    box-shadow: 0 0 0 6px rgba(255, 152, 56, 0);
  }
}
@keyframes hlSlowMoGlow {
  0%, 100% {
    box-shadow:
      0 0 14px rgba(255, 184, 92, 0.55),
      0 4px 0 rgba(43, 30, 22, 0.8),
      inset 0 1px 0 rgba(255, 255, 255, 0.9);
  }
  50% {
    box-shadow:
      0 0 26px rgba(255, 198, 92, 0.9),
      0 4px 0 rgba(43, 30, 22, 0.8),
      inset 0 1px 0 rgba(255, 255, 255, 0.95);
  }
}
.hl-speed-btn {
  font-family: var(--font-display);
  font-size: 11px;
  font-weight: 700;
  color: var(--ink-brown);
  background: transparent;
  border: 1.5px solid transparent;
  border-radius: 5px;
  padding: 4px 7px;
  cursor: pointer;
  line-height: 1;
  transition: background 0.1s ease, border-color 0.1s ease;
}
.hl-speed-btn:hover {
  background: rgba(255, 210, 128, 0.35);
}
.hl-speed-btn.is-active {
  background: linear-gradient(180deg, #ffd17d 0%, #eb9b38 100%);
  border-color: var(--ink-brown);
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.72);
}
.hl-speed-btn:focus-visible {
  outline: 2px solid #ffb85c;
  outline-offset: 1px;
}
@media (max-width: 1160px) {
  .hl-tile-card {
    width: 92px;
    padding: 5px 5px 6px;
  }
  .hl-squad-card {
    width: 66px;
  }
  .hl-hover-card {
    width: 196px !important;
  }
}
`;

function formatSquadStatus(squad: SquadState): { text: string; bg: string; color: string } {
  if (squad.isKnockedOut) {
    return { text: 'KO', bg: '#7E3538', color: '#FFEBEB' };
  }
  if (squad.shieldwallActive) {
    return { text: 'SHIELDWALL', bg: '#4E6B80', color: '#F5FAFD' };
  }
  if (squad.abilityActiveRemaining > 0) {
    return {
      text: `ACTIVE ${Math.ceil(squad.abilityActiveRemaining)}s`,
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
}) => {
  const isDay = snapshot.phase === 'DAY_PHASE';
  const isNight = snapshot.phase === 'NIGHT_PHASE';

  const litLandmarksCount = useMemo(
    () => snapshot.landmarks.filter((lm) => lm.isLit).length,
    [snapshot.landmarks],
  );

  const selectedSquad = useMemo(
    () => snapshot.squads.find((s) => s.id === snapshot.selectedSquadId) ?? null,
    [snapshot.squads, snapshot.selectedSquadId],
  );

  const incomingCounts = useMemo(() => {
    const totals: Record<EnemyKind, number> = { weasel: 0, stoat: 0, crow: 0 };
    for (const grp of snapshot.wavePlan.groups) {
      totals.weasel += grp.enemyCounts.weasel ?? 0;
      totals.stoat += grp.enemyCounts.stoat ?? 0;
      totals.crow += grp.enemyCounts.crow ?? 0;
    }
    return totals;
  }, [snapshot.wavePlan.groups]);

  const hoveredLandmarkDesc = useMemo(() => {
    const name = snapshot.hoveredTileInfo?.landmarkName;
    if (!name) return undefined;
    return snapshot.landmarks.find((l) => l.name === name)?.description;
  }, [snapshot.hoveredTileInfo, snapshot.landmarks]);

  if (!isDay && !isNight) {
    return null;
  }

  const hearthPct = Math.max(0, Math.min(100, (snapshot.hearthHp / Math.max(1, snapshot.hearthMaxHp)) * 100));
  const needsRepair = snapshot.snuffedLanternCount > 0 || snapshot.hearthHp < snapshot.hearthMaxHp;
  const repairLabel =
    snapshot.snuffedLanternCount > 0 && snapshot.hearthHp < snapshot.hearthMaxHp
      ? 'Relight/Mend'
      : snapshot.snuffedLanternCount > 0
        ? 'Relight'
        : 'Mend';

  const slowActive = !snapshot.isPaused && snapshot.isSlowMo;
  const speed1Active = !snapshot.isPaused && !snapshot.isSlowMo && snapshot.speedPreference === 1;
  const speed2Active = !snapshot.isPaused && !snapshot.isSlowMo && snapshot.speedPreference === 2;

  const raiderPct =
    snapshot.enemiesTotal > 0
      ? Math.max(0, Math.min(100, (snapshot.enemiesRemaining / snapshot.enemiesTotal) * 100))
      : 0;

  return (
    <div className="hl-hud-root" role="region" aria-label="Hearthlight HUD">
      <style>{HUD_STYLES}</style>

      {/* ==================== TOP-LEFT RIBBON STACK ==================== */}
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
        {/* Row 1: Hearth HP + Berries */}
        <div style={{ display: 'flex', gap: 7, alignItems: 'center' }}>
          {/* Hearth HP Pill */}
          <div
            className="parchment-ribbon hl-interactive"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 7,
              padding: '5px 10px 6px',
            }}
            title={`Central Hearth HP: ${snapshot.hearthHp} of ${snapshot.hearthMaxHp}`}
          >
            <HearthIcon size={22} />
            <div style={{ display: 'flex', flexDirection: 'column', gap: 2, minWidth: 68 }}>
              <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 6 }}>
                <span style={{ fontFamily: 'var(--font-display)', fontSize: 13, fontWeight: 800, lineHeight: 1 }}>
                  {snapshot.hearthHp}
                  <span style={{ fontSize: 10.5, fontWeight: 600, opacity: 0.72 }}> / {snapshot.hearthMaxHp}</span>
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

          {/* Berries Pill */}
          <div
            className="parchment-ribbon hl-interactive"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              padding: '5px 10px',
            }}
            title={`Berries: ${snapshot.berries} (Estimated +${snapshot.estimatedBerryIncome} at Dawn)`}
          >
            <BerryIcon size={21} />
            <span style={{ fontFamily: 'var(--font-display)', fontSize: 14, fontWeight: 800, lineHeight: 1 }}>
              {snapshot.berries}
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
              +{snapshot.estimatedBerryIncome} / day
            </span>
          </div>
        </div>

        {/* Row 2: Network Status Strip */}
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
            <span>{snapshot.tethersLitCount} Lit</span>
          </span>
          <span style={{ opacity: 0.4 }}>·</span>
          <span
            style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}
            title={snapshot.landmarks.map((l) => `${l.name}: ${l.isLit ? 'Lit' : 'Dark'}`).join('\n')}
          >
            <LandmarkIcon size={14} />
            <span>
              Landmarks {litLandmarksCount}/{snapshot.landmarks.length}
            </span>
          </span>
          {snapshot.snuffedLanternCount > 0 && (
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
                title="Snuffed Lantern Posts can be relit with the Repair button or Hares' Kindle Dash!"
              >
                {snapshot.snuffedLanternCount} Snuffed!
              </span>
            </>
          )}
        </div>
      </div>

      {/* ==================== TOP-CENTER BANNER ==================== */}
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
            <span>{snapshot.objectiveText}</span>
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

        {isNight && snapshot.isPaused && (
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

      {/* ==================== TOP-RIGHT RIBBON STACK ==================== */}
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
        {/* Row 1: Day Ribbon + mute + reset camera */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <button
            type="button"
            className="storybook-btn hl-icon-btn hl-interactive"
            onClick={onToggleMute}
            aria-label={snapshot.muted ? 'Unmute audio' : 'Mute audio'}
            aria-pressed={snapshot.muted}
            title={snapshot.muted ? 'Unmute audio' : 'Mute audio'}
          >
            {snapshot.muted ? <SoundOffIcon size={17} /> : <SoundOnIcon size={17} />}
          </button>

          <button
            type="button"
            className="storybook-btn hl-icon-btn hl-interactive"
            onClick={onResetCamera}
            aria-label="Reset camera view"
            title="Reset camera view"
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
            <span
              style={{
                fontFamily: 'var(--font-display)',
                fontSize: 13,
                fontWeight: 800,
                letterSpacing: '0.06em',
              }}
            >
              DAY {snapshot.day} · {isNight ? 'NIGHT' : 'MORNING'}
            </span>
            <span
              style={{
                fontSize: 10.5,
                fontWeight: 600,
                opacity: isNight ? 0.72 : 0.62,
              }}
            >
              /{snapshot.maxDays}
            </span>
          </div>
        </div>

        {/* Row 2 (Day): Dusk Bell + Compact Wave Scout */}
        {isDay && (
          <>
            <button
              type="button"
              className="storybook-btn storybook-btn--bell hl-interactive"
              onClick={onRingDuskBell}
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
                  fontSize: 9.5,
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
              title={snapshot.wavePlan.flavorText}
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
            </div>
          </>
        )}

        {/* Row 2 (Night): Raiders Remaining + Speed Pill */}
        {isNight && (
          <>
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
                  {snapshot.enemiesRemaining} / {snapshot.enemiesTotal}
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
                className={`hl-speed-btn${snapshot.isPaused ? ' is-active' : ''}`}
                onClick={onTogglePause}
                aria-label={snapshot.isPaused ? 'Resume game' : 'Pause game'}
                aria-pressed={snapshot.isPaused}
                title="Pause / Resume"
              >
                ||
              </button>
              <button
                type="button"
                className={`hl-speed-btn${slowActive ? ' is-active' : ''}`}
                onClick={() => onSetSpeed('slow')}
                aria-label="Tactical slow-motion 0.2x speed"
                aria-pressed={slowActive}
                title="Tactical Slow-Mo (auto-engages when a squad is selected)"
                style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}
              >
                <span>0.2x</span>
                {slowActive && snapshot.selectedSquadId !== null && (
                  <span style={{ fontSize: 8, opacity: 0.85, letterSpacing: '0.02em' }}>[AUTO]</span>
                )}
              </button>
              <button
                type="button"
                className={`hl-speed-btn${speed1Active ? ' is-active' : ''}`}
                onClick={() => onSetSpeed(1)}
                aria-label="Normal 1.0x speed"
                aria-pressed={speed1Active}
              >
                1.0x
              </button>
              <button
                type="button"
                className={`hl-speed-btn${speed2Active ? ' is-active' : ''}`}
                onClick={() => onSetSpeed(2)}
                aria-label="Fast 2.0x speed"
                aria-pressed={speed2Active}
              >
                2.0x
              </button>
            </div>
          </>
        )}
      </div>

      {/* ==================== BOTTOM-LEFT SQUAD PORTRAIT STRIP ==================== */}
      <div
        style={{
          position: 'fixed',
          bottom: 12,
          left: 14,
          display: 'flex',
          flexDirection: 'column',
          gap: 6,
          alignItems: 'flex-start',
        }}
      >
        {/* Day-Phase Recruit Chips (stacked neatly above portraits so width stays slim!) */}
        {isDay && snapshot.availableRecruits.length > 0 && (
          <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
            {snapshot.availableRecruits.map((species) => {
              const cost = snapshot.recruitCosts[species] ?? SQUAD_SPECS[species].recruitCost;
              const canAfford = snapshot.berries >= cost;
              return (
                <button
                  key={species}
                  type="button"
                  className="storybook-btn hl-interactive"
                  disabled={!canAfford}
                  onClick={() => onRecruitSquad(species)}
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

        {/* Recruited Squad Cards Row */}
        <div style={{ display: 'flex', gap: 6, alignItems: 'flex-end' }}>
          {snapshot.squads.map((squad) => {
            const isSelected = squad.id === snapshot.selectedSquadId;
            const hpPct = Math.max(0, Math.min(100, (squad.hp / Math.max(1, squad.maxHp)) * 100));
            const status = formatSquadStatus(squad);
            return (
              <button
                key={squad.id}
                type="button"
                className={`hl-squad-card hl-interactive${isSelected ? ' is-selected' : ''}${squad.isKnockedOut ? ' is-ko' : ''}`}
                onClick={() => onSelectSquad(isSelected ? null : squad.id)}
                aria-label={`${squad.name} squad, level ${squad.level}, ${Math.ceil(squad.hp)} of ${squad.maxHp} HP, ${status.text}`}
                aria-pressed={isSelected}
                title={`${squad.name} (${SQUAD_SPECS[squad.species].role}) — ${SQUAD_SPECS[squad.species].trait}`}
              >
                {/* Level Pips */}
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

                {/* Role Micro-Tag */}
                <span
                  style={{
                    fontFamily: 'var(--font-display)',
                    fontSize: 8.5,
                    fontWeight: 700,
                    letterSpacing: '0.04em',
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
                    fontSize: 9.5,
                    fontWeight: 800,
                    lineHeight: 1.15,
                    marginTop: 2,
                  }}
                >
                  {squad.name}
                </span>

                {/* Thin HP Bar */}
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

                {/* Status Badge */}
                <span
                  style={{
                    marginTop: 3,
                    width: '100%',
                    fontFamily: 'var(--font-display)',
                    fontSize: 7.5,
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

      {/* ==================== BOTTOM-CENTER ACTION DECK ==================== */}
      <div
        style={{
          position: 'fixed',
          bottom: 12,
          left: '50%',
          transform: 'translateX(-50%)',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: 6,
        }}
      >
        {/* DAY PHASE: Placements Pill + Selected Squad Upgrade Chip + Tile Hand */}
        {isDay && (
          <>
            <div style={{ display: 'flex', alignItems: 'center', gap: 7, flexWrap: 'wrap', justifyContent: 'center' }}>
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
                    disabled={snapshot.berries < snapshot.upgradeCost}
                    onClick={() => onUpgradeSquad(selectedSquad.id)}
                    aria-label={`Upgrade ${selectedSquad.name} for ${snapshot.upgradeCost} berries`}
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
                    <span>{snapshot.upgradeCost}</span>
                  </button>
                </div>
              )}
            </div>

            <div style={{ display: 'flex', alignItems: 'flex-end', gap: 8 }}>
              {/* Fan of Tile Cards */}
              <div style={{ display: 'flex', alignItems: 'flex-end', gap: 6 }}>
                {snapshot.hand.map((card, idx) => {
                  const isSelected = card.uid === snapshot.selectedCardUid;
                  const canAfford = snapshot.berries >= card.cost;
                  const disabled = !isSelected && (snapshot.placementsLeft <= 0 || !canAfford);
                  const mid = (snapshot.hand.length - 1) / 2;
                  const angle = (idx - mid) * 2.2;
                  const archDrop = Math.abs(idx - mid) * 2.5;

                  return (
                    <button
                      key={card.uid}
                      type="button"
                      className={`hl-tile-card hl-interactive${isSelected ? ' is-selected' : ''}`}
                      disabled={disabled}
                      onClick={() => onSelectCard(isSelected ? null : card.uid)}
                      aria-label={`${card.name} card, ${card.cost === 0 ? 'free' : `${card.cost} berries`}. ${card.shortDesc}`}
                      aria-pressed={isSelected}
                      style={{
                        transform: `translateY(${archDrop}px) rotate(${angle}deg)`,
                      }}
                    >
                      {/* Cost / Free badge */}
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
                          fontSize: 9,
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

                      <TileCardArt tileId={card.tileId} size={50} />

                      <span
                        style={{
                          fontFamily: 'var(--font-display)',
                          fontSize: 9.8,
                          fontWeight: 800,
                          marginTop: 4,
                          lineHeight: 1.1,
                        }}
                      >
                        {card.name}
                      </span>

                      <span
                        style={{
                          fontSize: 9.5,
                          lineHeight: 1.15,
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

              {/* Deck Utility Buttons */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 5, marginBottom: 4 }}>
                <button
                  type="button"
                  className="storybook-btn hl-interactive"
                  disabled={snapshot.berries < snapshot.rerollCost}
                  onClick={onReroll}
                  aria-label={`Reroll tile hand for ${snapshot.rerollCost} berries`}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 6,
                    padding: '5px 8px',
                    fontSize: 10,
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
                  onClick={onBuyExtraTile}
                  aria-label={`Buy extra tile placement for ${snapshot.extraTileCost} berries`}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 6,
                    padding: '5px 8px',
                    fontSize: 10,
                    minWidth: 88,
                  }}
                >
                  <span>+Tile</span>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 2 }}>
                    <BerryIcon size={12} />
                    {snapshot.extraTileCost}
                  </span>
                </button>

                {needsRepair && (
                  <button
                    type="button"
                    className={`storybook-btn storybook-btn--amber hl-interactive${snapshot.snuffedLanternCount > 0 && snapshot.berries >= snapshot.repairCost ? ' hl-snuffed-alert' : ''}`}
                    disabled={snapshot.berries < snapshot.repairCost}
                    onClick={onRepairAll}
                    aria-label={`${repairLabel} lanterns and hearth for ${snapshot.repairCost} berries`}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 5,
                      padding: '5px 8px',
                      fontSize: 9.5,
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
          </>
        )}

        {/* NIGHT PHASE: Selected Squad Command Bar */}
        {isNight && selectedSquad && (() => {
          const onCooldown = selectedSquad.abilityCooldownRemaining > 0;
          const isActive = selectedSquad.abilityActiveRemaining > 0;
          const cdPct =
            selectedSquad.abilityCooldown > 0
              ? Math.max(0, Math.min(100, (selectedSquad.abilityCooldownRemaining / selectedSquad.abilityCooldown) * 100))
              : 0;
          const canTrigger = !selectedSquad.isKnockedOut && !onCooldown && !isActive;

          return (
            <div
              className="parchment-panel hl-interactive"
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 11,
                padding: '7px 12px',
                maxWidth: '46vw',
                minWidth: 380,
                borderRadius: 10,
              }}
            >
              <SquadPortrait
                species={selectedSquad.species}
                knockedOut={selectedSquad.isKnockedOut}
                active={true}
                size={52}
              />

              <div style={{ display: 'flex', flexDirection: 'column', gap: 2, minWidth: 112 }}>
                <div style={{ display: 'flex', alignItems: 'baseline', gap: 6 }}>
                  <span style={{ fontFamily: 'var(--font-display)', fontSize: 13.5, fontWeight: 800 }}>
                    {selectedSquad.name}
                  </span>
                  <span style={{ fontSize: 10.5, fontWeight: 700, opacity: 0.7 }}>
                    Lv.{selectedSquad.level}
                  </span>
                </div>
                <span style={{ fontSize: 11, fontWeight: 600, color: '#4B3626' }}>
                  HP {Math.ceil(selectedSquad.hp)} / {selectedSquad.maxHp}
                </span>
                <span
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 4,
                    fontSize: 10.5,
                    fontWeight: 700,
                    color: '#3F5D2B',
                  }}
                >
                  Move: <span style={{ opacity: 0.85, fontWeight: 600 }}>Left-Click Tile</span>
                </span>
              </div>

              <div
                style={{
                  width: 1.5,
                  height: 46,
                  background: 'rgba(43, 30, 22, 0.2)',
                  flexShrink: 0,
                }}
              />

              <div style={{ display: 'flex', flexDirection: 'column', gap: 4, flex: 1 }}>
                <button
                  type="button"
                  className="storybook-btn storybook-btn--amber"
                  disabled={!canTrigger}
                  onClick={() => onTriggerAbility(selectedSquad.id)}
                  aria-label={`Activate ${selectedSquad.abilityName}`}
                  style={{
                    position: 'relative',
                    overflow: 'hidden',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 10,
                    padding: '6px 11px',
                    fontSize: 11.5,
                  }}
                >
                  {/* Cooldown fill overlay */}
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
                    <ShieldIcon size={15} />
                    {selectedSquad.abilityName}
                  </span>
                  <span
                    style={{
                      position: 'relative',
                      fontSize: 9.5,
                      fontWeight: 700,
                      padding: '1px 6px',
                      borderRadius: 4,
                      background: isActive
                        ? '#5B803A'
                        : onCooldown
                          ? '#4B3626'
                          : 'rgba(43, 30, 22, 0.14)',
                      color: isActive || onCooldown ? '#FFF8E8' : '#2B1E16',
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
            Select a squad to trigger 0.2x Tactical Slow-Mo &amp; abilities
          </div>
        )}
      </div>

      {/* ==================== BOTTOM-RIGHT HOVER TOOLTIP & HINT ==================== */}
      <div
        style={{
          position: 'fixed',
          bottom: 12,
          right: 14,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'flex-end',
          gap: 5,
        }}
      >
        {snapshot.hoveredTileInfo && snapshot.hoveredTile && (() => {
          const info = snapshot.hoveredTileInfo;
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
            <div
              className="parchment-panel hl-hover-card"
              style={{
                width: 224,
                padding: '7px 9px',
                display: 'flex',
                flexDirection: 'column',
                gap: 4,
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 6 }}>
                <span style={{ fontFamily: 'var(--font-display)', fontSize: 12, fontWeight: 800 }}>
                  {tileName}
                </span>
                <span style={{ fontSize: 10, opacity: 0.6, fontWeight: 600 }}>
                  ({snapshot.hoveredTile.x},{snapshot.hoveredTile.y})
                </span>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: 5, flexWrap: 'wrap' }}>
                <span
                  style={{
                    fontFamily: 'var(--font-display)',
                    fontSize: 9,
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
                      fontSize: 9,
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
                      <LandmarkIcon size={12} />
                      {info.landmarkName}
                    </span>
                    <span
                      style={{
                        fontFamily: 'var(--font-display)',
                        fontSize: 8.5,
                        fontWeight: 800,
                        color: info.landmarkLit ? '#4E752B' : '#6A5847',
                      }}
                    >
                      {info.landmarkLit ? 'ACTIVE' : 'DORMANT'}
                    </span>
                  </div>
                  {hoveredLandmarkDesc && (
                    <div style={{ fontSize: 10, opacity: 0.85, marginTop: 1, lineHeight: 1.15 }}>
                      {hoveredLandmarkDesc}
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

              {isDay && snapshot.selectedCardUid && (
                <div
                  style={{
                    marginTop: 2,
                    padding: '2px 7px',
                    borderRadius: 5,
                    fontFamily: 'var(--font-display)',
                    fontSize: 9.5,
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

        {/* Ultra-compact 1-line controls hint */}
        <div
          style={{
            padding: '2px 8px',
            borderRadius: 5,
            background: 'rgba(246, 235, 212, 0.82)',
            border: '1px solid rgba(43, 30, 22, 0.45)',
            fontSize: 9.5,
            fontWeight: 600,
            color: '#3B2B1E',
            whiteSpace: 'nowrap',
          }}
        >
          L-Click: Select/Place · R-Click/Space: Ability · Esc: Cancel
        </div>
      </div>
    </div>
  );
};
