import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { BOON_SPECS, BUILDING_UPGRADE_SPECS, HIGH_GROUND_SQUIRREL_RANGE_BONUS, PATROL_LEASH_RADIUS, RELOCATION_COST, RICH_SOIL_BERRY_BONUS, RUN_MODIFIER_SPECS, SPECIAL_CARD_PILLAR, SPECIAL_CARD_SPECS, SPELL_CARD_SPECS, SEASON_THEMES, SQUAD_CARD_UPGRADES, SQUAD_SPECS, TILE_SPECS, getAlternateOpeningBerries } from '../game/constants';
import type { BoonId, EdgeSide, EnemyKind, GridPos, HudSnapshot, RunModifierId, SeasonTheme, SpecialCardId, SquadSpecies, SquadState, SquadUpgrade, TileKind } from '../game/types';
import { getRoutesInRange, getWaveRoutes } from '../game/waves';
import { TILE_CARD_COPY, TileCardEffects } from './cardCopy';
import {
  AbilityIcon,
  BellIcon,
  BerryIcon,
  BoonIcon,
  BossCrownIcon,
  CompassDotsIcon,
  HearthIcon,
  JournalIcon,
  LandmarkIcon,
  PauseIcon,
  PlayIcon,
  ResetCameraIcon,
  SeasonIcon,
  SoundOffIcon,
  SoundOnIcon,
  SpellCardArt,
  SquadPortrait,
  TileCardArt,
} from './icons';
import './Hud.css';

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
  onUpgradeSquad: (squadId: string, upgrade?: SquadUpgrade) => void;
  onRepairAll: () => void;
  onUpgradeBuilding?: (pos: GridPos) => void;
  onRepairTile?: (pos: GridPos) => void;
  onClearTileSelection?: () => void;
  onTogglePause: () => void;
  onSetSpeed: (speed: 'slow' | 1 | 2) => void;
  onToggleMute: () => void;
  onResetCamera: () => void;
  onSetSeasonTheme?: (theme: SeasonTheme) => void;
  onOpenJournal?: () => void;
  onRestartRun?: () => void;
  onCompareOpening?: () => void;
  onReturnToTitle?: () => void;
  onDismissHover?: () => void;
  canUndo?: boolean;
  onUndo?: () => void;
  /** Supplied when the selected building can be moved. */
  onMoveBuilding?: () => void;
  onToggleReserve?: (id: string) => void;
  onMenuOpenChange?: (open: boolean) => void;
  onFocusLane?: (edge: EdgeSide | null) => void;
  effectsVolume?: number;
  ambienceVolume?: number;
  onEffectsVolume?: (volume: number) => void;
  onAmbienceVolume?: (volume: number) => void;
}

type HudViewSnapshot = HudSnapshot & {
  selectedTileInfo?: HudSnapshot['hoveredTileInfo'];
};

const SEASON_ORDER: SeasonTheme[] = ['autumn', 'frost', 'spring'];
type UpgradeCard = 'training' | SquadUpgrade;
const TRAINING_CARDS: readonly UpgradeCard[] = ['training'];
const SPLIT_UPGRADE_CARDS: readonly UpgradeCard[] = ['armor', 'attack'];
const NO_RESERVED_ABILITIES: readonly string[] = [];
const TOWER_CARDS = new Set(['squirrel_belfry', 'bee_hive']);

const ROLE_TAGS: Record<SquadSpecies, string> = {
  badger: 'Block',
  hare: 'Lamp',
  otter: 'Swim',
  squirrel: 'Bow',
};

function getBuildingTitle(tileId?: TileKind, specialCardId?: SpecialCardId, tier?: 1 | 2): string {
  if (specialCardId && tier === 2) return `${SPECIAL_CARD_SPECS[specialCardId].name} · Tier 2`;
  if (specialCardId) return SPECIAL_CARD_SPECS[specialCardId].name;
  if (tier === 2 && tileId && tileId in BUILDING_UPGRADE_SPECS) {
    return BUILDING_UPGRADE_SPECS[tileId as keyof typeof BUILDING_UPGRADE_SPECS].name;
  }
  if (tileId) return TILE_SPECS[tileId]?.name ?? tileId;
  return 'Building';
}

function blurIfPointer(e: React.MouseEvent<HTMLButtonElement>): void {
  if (e.detail > 0) {
    e.currentTarget.blur();
  }
}

function Chevron({ open }: { open: boolean }) {
  return <svg className={`hl-hud-chevron${open ? ' is-open' : ''}`} width="11" height="8" viewBox="0 0 11 8" aria-hidden="true">
    <path d="M1 1.5L5.5 6L10 1.5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
  </svg>;
}

function VolumeControl({ label, value, onChange }: { label: string; value: number; onChange: (value: number) => void }) {
  return <label className="hl-hud-volume">
    <span>{label}</span>
    <input type="range" min={0} max={1} step={0.05} value={value} onChange={event => onChange(event.currentTarget.valueAsNumber)} />
    <span className="hl-tnum" aria-hidden="true">{Math.round(value * 100)}%</span>
  </label>;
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
  contestedStrongholdsEnabled?: boolean;
  darkStrongholdCount?: number;
  snuffedLanternCount: number;
  activeBoons: BoonId[];
  illuminationStreak: number;
  illuminationGoal: number;
  harvestWinMode: 'feast' | 'dawn_streak' | 'off';
  harvestStreak: number;
  harvestDawnThreshold: number;
  harvestDawnStreakGoal: number;
  harvestOffered: number;
  harvestGoal: number;
  allLandmarksLit: boolean;
  endlessMode: boolean;
  isDay: boolean;
  showIncome: boolean;
  onToggleIncome: () => void;
}

const TopLeftCluster = React.memo<TopLeftProps>(({
  hearthHp,
  hearthMaxHp,
  berries,
  estimatedBerryIncome,
  litLandmarksCount,
  totalLandmarks,
  landmarkSummary,
  contestedStrongholdsEnabled,
  darkStrongholdCount = 0,
  snuffedLanternCount,
  activeBoons,
  illuminationStreak,
  illuminationGoal,
  harvestWinMode,
  harvestStreak,
  harvestDawnThreshold,
  harvestDawnStreakGoal,
  harvestOffered,
  harvestGoal,
  allLandmarksLit,
  endlessMode,
  isDay,
  showIncome,
  onToggleIncome,
}) => {
  const hearthPct = Math.max(0, Math.min(100, (hearthHp / Math.max(1, hearthMaxHp)) * 100));
  const isDawnHarvest = harvestWinMode === 'dawn_streak';
  const showFeastNote = harvestWinMode !== 'off' && (isDawnHarvest || harvestOffered > 0 || harvestGoal > 0);
  const harvestReady = isDawnHarvest ? estimatedBerryIncome >= harvestDawnThreshold : harvestOffered >= harvestGoal;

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

        <button
          type="button"
          className="hl-interactive hl-bare-resource hl-resource-pill hl-income-toggle"
          onClick={onToggleIncome}
          aria-label={`${berries} berries. Show income details`}
          aria-expanded={showIncome}
          aria-controls={showIncome ? 'hud-income' : undefined}
        >
          <BerryIcon size={21} />
          <span className="hl-resource-val hl-tnum" style={{ fontFamily: 'var(--font-display)', fontSize: 18, fontWeight: 700, lineHeight: 1 }}>
            {berries}
          </span>
          {isDay && <span className="hl-hide-mobile hl-berry-income hl-tnum">+{estimatedBerryIncome} if safe</span>}
        </button>
      </div>

      {showIncome && (
        <div id="hud-income" className="parchment-panel hl-hud-popover hl-income-panel hl-interactive">
          <strong>Berries</strong>
          {isDay && <p>Estimated at dawn: {estimatedBerryIncome} if the Hearth and patches stay safe.</p>}
          <p>Lit, safe patches earn berries. Patches by water earn more. Unspent berries carry over.</p>
        </div>
      )}

      <div
        className="hl-interactive hl-status-strip hl-hide-mobile"
      >
        <span
          className={`hl-status-item${allLandmarksLit ? ' is-lit' : ''}${contestedStrongholdsEnabled && darkStrongholdCount > 0 ? ' has-dark' : ''}`}
          title={
            [
              landmarkSummary,
              contestedStrongholdsEnabled && darkStrongholdCount > 0
                ? `${darkStrongholdCount} dark stronghold${darkStrongholdCount === 1 ? '' : 's'} empower raiders until lit.`
                : null,
              !endlessMode && illuminationGoal > 0
                ? `Have every landmark lit at dawn for ${illuminationGoal} dawns in a row to win.`
                : null,
            ].filter(Boolean).join('\n\n')
          }
        >
          <LandmarkIcon size={15} />
          <span className="hl-tnum">
            {!endlessMode && illuminationGoal > 0 && (allLandmarksLit || illuminationStreak > 0)
              ? `Landmarks ${litLandmarksCount}/${totalLandmarks} · ${illuminationStreak}/${illuminationGoal} dawns`
              : `Landmarks ${litLandmarksCount}/${totalLandmarks}`}
          </span>
        </span>
        {!endlessMode && showFeastNote && (
          <>
            <span className="hl-status-dot" aria-hidden="true">·</span>
            <span
              className={`hl-status-item${harvestReady ? ' is-lit' : ''}`}
              title={
                isDawnHarvest
                  ? `Harvest Win: Earn ${harvestDawnThreshold}+ berries at dawn for ${harvestDawnStreakGoal} nights in a row (est. ${estimatedBerryIncome}/${harvestDawnThreshold}, streak ${harvestStreak}/${harvestDawnStreakGoal}).`
                  : `Feast Win: Offer ${harvestGoal} berries at the Hearth during the day (${harvestOffered}/${harvestGoal}).`
              }
            >
              <BerryIcon size={14} />
              <span className="hl-tnum">
                {isDawnHarvest
                  ? harvestStreak > 0
                    ? `Harvest ${estimatedBerryIncome}/${harvestDawnThreshold} · ${harvestStreak}/${harvestDawnStreakGoal} dawns`
                    : `Harvest ${estimatedBerryIncome}/${harvestDawnThreshold}`
                  : `Feast ${harvestOffered}/${harvestGoal}`}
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
            title={isDay ? 'Select a dark lantern and choose Relight.' : 'A Hare can relight a lantern with Lantern Dash.'}
          >
            {snuffedLanternCount} lantern{snuffedLanternCount === 1 ? '' : 's'} out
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

const EDGE_LABELS: Record<EdgeSide, string> = { north: 'North', east: 'East', south: 'South', west: 'West' };
const ENEMY_LABELS: Record<EnemyKind, [string, string]> = {
  weasel: ['Weasel', 'Weasels'],
  stoat: ['Stoat', 'Stoats'],
  crow: ['Crow', 'Crows'],
  stoat_boss: ['Lantern Thief', 'Lantern Thieves'],
  briarback_boss: ['Pale Stag', 'Pale Stags'],
};
const TARGET_LABELS = { hearth: 'Hearth', lantern: 'Lit lantern', berry: 'Berry patch' };

function postForecast(wavePlan: HudSnapshot['wavePlan'], squad: SquadState, pos: GridPos, hoveredInfo?: HudSnapshot['hoveredTileInfo']): string {
  if (squad.isKnockedOut) return 'Resting';
  const highGround = Boolean(hoveredInfo?.isHighGround);
  const range = squad.species === 'squirrel' && highGround ? squad.range + HIGH_GROUND_SQUIRREL_RANGE_BONUS : squad.range;
  const direct = new Set(getRoutesInRange(wavePlan, pos, range)
    .filter(route => route.kind !== 'crow' || squad.species === 'squirrel')
    .map(route => route.edge));
  const patrol = new Set<EdgeSide>();
  if (squad.species !== 'squirrel') {
    for (const route of getRoutesInRange(wavePlan, pos, PATROL_LEASH_RADIUS)) {
      if (route.kind !== 'crow' && !direct.has(route.edge)) patrol.add(route.edge);
    }
  }
  const notes = [];
  if (squad.species === 'squirrel' && highGround) notes.push('High ground improves range and damage');
  if (hoveredInfo?.tileId === 'squirrel_belfry' || hoveredInfo?.tileId === 'bee_hive') notes.push('Helps this tower shoot faster');
  if (hoveredInfo?.tileId === 'berry_patch' && squad.species !== 'squirrel') notes.push('Guards this berry patch');
  if (direct.size) notes.push(`In attack range · ${[...direct].map(edge => EDGE_LABELS[edge]).join(', ')}`);
  if (patrol.size) notes.push(`Within patrol reach · ${[...patrol].map(edge => EDGE_LABELS[edge]).join(', ')}`);
  return notes.join(' · ') || 'No forecast routes near this post';
}

interface DuskForecastProps {
  wavePlan: HudSnapshot['wavePlan'];
  squads: HudSnapshot['squads'];
  selectedSquadId: string | null;
  onInspectPost: (id: string | null) => void;
  hearthPos?: GridPos;
  onFocusLane?: HudProps['onFocusLane'];
}

function DuskForecast({ wavePlan, squads, selectedSquadId, onInspectPost, hearthPos, onFocusLane }: DuskForecastProps) {
  const [activeLane, setActiveLane] = useState<EdgeSide | null>(null);
  const focusLaneRef = useRef(onFocusLane);
  useLayoutEffect(() => { focusLaneRef.current = onFocusLane; }, [onFocusLane]);
  useEffect(() => {
    if (!activeLane) return;
    focusLaneRef.current?.(activeLane);
    const timer = window.setTimeout(() => setActiveLane(null), 3000);
    return () => {
      window.clearTimeout(timer);
      focusLaneRef.current?.(null);
    };
  }, [activeLane]);

  const routes = getWaveRoutes(wavePlan, hearthPos);
  const hasCrows = routes.some(route => route.kind === 'crow');
  const hasGround = routes.some(route => route.kind !== 'crow');
  return (
    <div id="dusk-forecast" className="parchment-panel hl-forecast-popover hl-interactive" role="region" aria-label="Dusk forecast">
      <div className="hl-forecast-heading">
        <strong>Entry lanes</strong>
        <span>First targets</span>
      </div>
      <ul className="hl-forecast-lanes">
        {wavePlan.groups.map(group => {
          const lane = routes.filter(route => route.edge === group.edge);
          if (lane.length === 0) return null;
          return (
            <li key={group.edge}>
              {onFocusLane ? (
                <button
                  type="button"
                  className="storybook-btn hl-lane-button"
                  aria-label={`Trace the ${EDGE_LABELS[group.edge].toLowerCase()} lane on the map`}
                  aria-pressed={activeLane === group.edge}
                  onClick={() => setActiveLane(activeLane === group.edge ? null : group.edge)}
                >
                  {EDGE_LABELS[group.edge]} <span aria-hidden="true">↗</span>
                </button>
              ) : <strong>{EDGE_LABELS[group.edge]}</strong>}
              <ul>
                {lane.map(route => (
                  <li key={route.kind}>
                    <span>{route.count} {ENEMY_LABELS[route.kind][route.count === 1 ? 0 : 1]}</span>
                    <span>{TARGET_LABELS[route.priority]}</span>
                  </li>
                ))}
              </ul>
            </li>
          );
        })}
      </ul>
      {wavePlan.objective && <p>{wavePlan.flavorText}</p>}
      {wavePlan.weather === 'fog' && <p>Fog shrinks light. Towers need light to fire.</p>}
      {hasGround && squads.some(squad => squad.species === 'badger') && <p>Shield Wall holds ground raiders at a choke point.</p>}
      {hasCrows && <p>Crows fly past blockers. Lit Beehives target them first.</p>}
      <div className="hl-forecast-posts">
        <strong>Animal posts</strong>
        <ul>
          {squads.map(squad => {
            const isSelected = squad.id === selectedSquadId;
            return (
              <li key={squad.id}>
                <button
                  type="button"
                  className="storybook-btn hl-forecast-post"
                  aria-pressed={isSelected}
                  onClick={() => onInspectPost(isSelected ? null : squad.id)}
                >
                  <strong>{squad.name}</strong>
                  <span>{postForecast(wavePlan, squad, squad.anchorTile)}</span>
                </button>
              </li>
            );
          })}
        </ul>
      </div>
      <p className="hl-forecast-footnote">Select an animal, then choose its post on the map. Post animals by towers to help them fire faster or by patches to intercept ground raiders.</p>
    </div>
  );
}

interface TopRightProps {
  isDay: boolean;
  isNight: boolean;
  isDailyRun?: boolean;
  startingBerries: number;
  day: number;
  maxDays: number;
  endlessMode: boolean;
  runModifier: RunModifierId | null;
  showIntro: boolean;
  onDismissIntro: () => void;
  muted: boolean;
  seasonTheme: SeasonTheme;
  litLandmarksCount: number;
  totalLandmarks: number;
  illuminationStreak: number;
  illuminationGoal: number;
  harvestWinMode: 'feast' | 'dawn_streak' | 'off';
  harvestStreak: number;
  harvestDawnThreshold: number;
  harvestDawnStreakGoal: number;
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
  wavePlan: HudSnapshot['wavePlan'];
  hearthPos?: GridPos;
  squads: DuskForecastProps['squads'];
  selectedSquadId: DuskForecastProps['selectedSquadId'];
  onInspectPost: DuskForecastProps['onInspectPost'];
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
  onCompareOpening?: () => void;
  onReturnToTitle?: () => void;
  onRingDuskBell: () => void;
  onTogglePause: () => void;
  onSetSpeed: (speed: 'slow' | 1 | 2) => void;
  onMenuOpenChange?: HudProps['onMenuOpenChange'];
  onFocusLane?: HudProps['onFocusLane'];
  effectsVolume?: number;
  ambienceVolume?: number;
  onEffectsVolume?: HudProps['onEffectsVolume'];
  onAmbienceVolume?: HudProps['onAmbienceVolume'];
}

const TopRightCluster = React.memo<TopRightProps>(({
  isDay,
  isNight,
  isDailyRun,
  startingBerries,
  day,
  maxDays,
  endlessMode,
  runModifier,
  showIntro,
  onDismissIntro,
  muted,
  seasonTheme,
  litLandmarksCount,
  totalLandmarks,
  illuminationStreak,
  illuminationGoal,
  harvestWinMode,
  harvestStreak,
  harvestDawnThreshold,
  harvestDawnStreakGoal,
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
  wavePlan,
  hearthPos,
  squads,
  selectedSquadId,
  onInspectPost,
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
  onCompareOpening,
  onReturnToTitle,
  onRingDuskBell,
  onTogglePause,
  onSetSpeed,
  onMenuOpenChange,
  onFocusLane,
  effectsVolume,
  ambienceVolume,
  onEffectsVolume,
  onAmbienceVolume,
}) => {
  const [showMobileMenu, setShowMobileMenu] = useState(false);
  const [showForecastInfo, setShowForecastInfo] = useState(false);
  const [showObjectives, setShowObjectives] = useState(false);
  const [showModifier, setShowModifier] = useState(false);
  const mobileMenuRef = useRef<HTMLDivElement | null>(null);
  const modifierRef = useRef<HTMLDivElement | null>(null);
  const menuTriggerRef = useRef<HTMLButtonElement>(null);
  const menuChangeRef = useRef(onMenuOpenChange);
  useLayoutEffect(() => { menuChangeRef.current = onMenuOpenChange; }, [onMenuOpenChange]);
  useLayoutEffect(() => {
    if (!showMobileMenu) return;
    menuChangeRef.current?.(true);
    return () => menuChangeRef.current?.(false);
  }, [showMobileMenu]);

  useEffect(() => {
    if (!isDay) setShowForecastInfo(false);
  }, [isDay]);

  useEffect(() => {
    if (!showMobileMenu && !showForecastInfo && !showObjectives && !showModifier) return;
    const onPointerDown = (e: PointerEvent) => {
      if (showMobileMenu && mobileMenuRef.current && !mobileMenuRef.current.contains(e.target as Node)) {
        setShowMobileMenu(false);
      }
      if (showModifier && modifierRef.current && !modifierRef.current.contains(e.target as Node)) {
        setShowModifier(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (showMobileMenu) menuTriggerRef.current?.focus();
        setShowMobileMenu(false);
        setShowForecastInfo(false);
        setShowObjectives(false);
        setShowModifier(false);
      }
    };
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [showMobileMenu, showForecastInfo, showObjectives, showModifier]);

  const lanes = getWaveRoutes(wavePlan, hearthPos);
  const threat = bossKind ? ENEMY_LABELS[bossKind][0]
    : weather === 'fog' ? 'Fog dims lantern light'
      : lanes.some(lane => lane.priority === 'lantern') ? 'Raiders target lanterns'
        : lanes.some(lane => lane.priority === 'berry') ? 'Raiders target berry patches'
          : weather === 'murmuration' ? 'Crow flock' : 'Raiders target the Hearth';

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
        <button
          type="button"
          className={`hl-interactive hl-bare-resource hl-day-pill hl-objectives-toggle${isNight ? ' is-night-tab' : ''}`}
          onClick={() => {
            onDismissIntro();
            setShowMobileMenu(false);
            setShowForecastInfo(false);
            setShowModifier(false);
            setShowObjectives(open => !open);
          }}
          aria-label={`${endlessMode ? 'Endless, ' : ''}${isNight ? 'Night' : 'Day'} ${day}. Show objectives`}
          aria-expanded={showObjectives}
          aria-controls={showObjectives ? 'hud-objectives' : undefined}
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
          <span className="hl-tnum hl-day-note">
            {endlessMode ? <><span className="hl-hide-mobile">Endless · </span><span className="hl-show-mobile">∞ </span>{day}</>
              : <>{isNight ? 'Night' : 'Day'} {day}<span className="hl-hide-mobile">/{maxDays}</span></>}
          </span>
          {isDailyRun && <span className="hl-daily-tag hl-hide-mobile">Daily</span>}
          <Chevron open={showObjectives} />
        </button>
        {showObjectives && (
          <div id="hud-objectives" className="parchment-panel hl-hud-popover hl-objectives-panel hl-interactive">
            <div className="hl-hud-panel-heading">
              <strong>{endlessMode ? 'Endless' : 'Objectives'}</strong>
              <button type="button" className="storybook-btn hl-hud-close" aria-label="Close objectives" onClick={() => setShowObjectives(false)}>×</button>
            </div>
            {endlessMode ? <p>Keep the Hearth standing for as many nights as you can.</p> : (
              <>
                <p>Protect the Hearth through Night {maxDays}.</p>
                {illuminationGoal > 0 && totalLandmarks > 0 && (
                  <p>Or have all {totalLandmarks} landmarks lit at dawn for {illuminationGoal} dawns in a row.
                    {' '}{litLandmarksCount}/{totalLandmarks} lit, {illuminationStreak}/{illuminationGoal} dawns.
                    {!allLandmarksLit && illuminationStreak > 0 && ' Relight the dark landmarks before dawn to keep the streak.'}
                  </p>
                )}
                {harvestWinMode === 'dawn_streak' && <p>Or earn {harvestDawnThreshold} berries at dawn for {harvestDawnStreakGoal} dawns in a row.{' '}{harvestStreak}/{harvestDawnStreakGoal} dawns.</p>}
                {harvestWinMode === 'feast' && <p>Or offer {harvestGoal} berries at the Hearth.{' '}{harvestOffered}/{harvestGoal} offered.</p>}
              </>
            )}
          </div>
        )}

        {runModifier && (() => {
          const spec = RUN_MODIFIER_SPECS[runModifier];
          return (
            <div ref={modifierRef} className="hl-modifier-wrap">
              <button
                type="button"
                className="hl-interactive hl-modifier-pill"
                style={{ '--hl-modifier-accent': spec.accent } as React.CSSProperties}
                onClick={() => {
                  onDismissIntro();
                  setShowMobileMenu(false);
                  setShowForecastInfo(false);
                  setShowObjectives(false);
                  setShowModifier(open => !open);
                }}
                aria-expanded={showModifier}
                aria-controls={showModifier ? 'hud-modifier' : undefined}
                title={`${spec.name}: ${spec.twist}`}
              >
                <span className="hl-modifier-dot" aria-hidden="true" />
                <span className="hl-modifier-name">{spec.name}</span>
              </button>
              {showModifier && (
                <div id="hud-modifier" className="parchment-panel hl-hud-popover hl-modifier-popover hl-interactive">
                  <div className="hl-hud-panel-heading">
                    <strong>{spec.name}</strong>
                    <button type="button" className="storybook-btn hl-hud-close" aria-label="Close run modifier" onClick={() => setShowModifier(false)}>×</button>
                  </div>
                  <p><strong>Twist:</strong> {spec.twist}</p>
                  <p><strong>Bonus:</strong> {spec.boon}</p>
                </div>
              )}
            </div>
          );
        })()}

        <span className="hl-bare-sep" aria-hidden="true" />

        <button
          type="button"
          className="storybook-btn hl-icon-btn hl-journal-btn hl-interactive"
          onClick={(e) => {
            blurIfPointer(e);
            setShowMobileMenu(false);
            setShowForecastInfo(false);
            setShowObjectives(false);
            setShowModifier(false);
            onDismissIntro();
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
            ref={menuTriggerRef}
            className="hl-stationery-icon-btn hl-icon-btn hl-interactive"
            onClick={() => {
              onDismissIntro();
              setShowObjectives(false);
              setShowForecastInfo(false);
              setShowModifier(false);
              setShowMobileMenu((v) => !v);
            }}
            aria-label="Game menu"
            aria-expanded={showMobileMenu}
            aria-controls={showMobileMenu ? 'hud-menu' : undefined}
            title="Game menu"
          >
            <CompassDotsIcon size={17} />
          </button>

          {showMobileMenu && (
            <div
              id="hud-menu"
              className="parchment-panel hl-mobile-menu hl-interactive"
              role="dialog"
              aria-label="Menu and view controls"
            >
              <div className="hl-mobile-menu-scroll">
                <div className="hl-hud-panel-heading">
                  <strong>Game menu</strong>
                  <button type="button" className="storybook-btn hl-hud-close" aria-label="Close game menu" onClick={() => {
                    setShowMobileMenu(false);
                    menuTriggerRef.current?.focus();
                  }}>×</button>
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

                {(onEffectsVolume || onAmbienceVolume) && (
                  <div className="hl-menu-section">
                    <div className="hl-menu-section-title">Audio</div>
                    {onEffectsVolume && <VolumeControl label="Effects" value={effectsVolume ?? 1} onChange={onEffectsVolume} />}
                    {onAmbienceVolume && <VolumeControl label="Ambience" value={ambienceVolume ?? 1} onChange={onAmbienceVolume} />}
                  </div>
                )}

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
                          <span>Replay Same Map</span>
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
                    {onCompareOpening && (
                      <button
                        type="button"
                        className="storybook-btn hl-mobile-menu-btn"
                        onClick={(e) => {
                          blurIfPointer(e);
                          setShowMobileMenu(false);
                          onCompareOpening();
                        }}
                      >
                        <span>Replay with {getAlternateOpeningBerries(startingBerries)} Berries</span>
                      </button>
                    )}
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
          <div className="hl-forecast-wrap">
            <button
              type="button"
              className="hl-interactive hl-dusk-scout-btn"
              onClick={() => {
                onDismissIntro();
                setShowMobileMenu(false);
                setShowObjectives(false);
                setShowModifier(false);
                setShowForecastInfo((v) => !v);
              }}
              aria-expanded={showForecastInfo}
              aria-controls={showForecastInfo ? 'dusk-forecast' : undefined}
              title={waveFlavorText}
            >
              <span className="hl-scout-label">Forecast</span>
              <span className={`hl-scout-title${bossKind ? ' is-special is-boss' : weather === 'fog' ? ' is-special is-fog' : ''}`}>
                {bossKind && <BossCrownIcon size={12} />}
                {threat}
              </span>
              <Chevron open={showForecastInfo} />
            </button>

            {showForecastInfo && (
              <DuskForecast
                wavePlan={wavePlan}
                hearthPos={hearthPos}
                squads={squads}
                selectedSquadId={selectedSquadId}
                onInspectPost={id => {
                  setShowForecastInfo(false);
                  onInspectPost(id);
                }}
                onFocusLane={onFocusLane}
              />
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

      {showIntro && (
        <div className="parchment-panel hl-first-objective hl-interactive">
          <p>Protect the Hearth through Night {maxDays}{illuminationGoal > 0 && totalLandmarks > 0
            ? `, or win early by lighting all ${totalLandmarks} landmarks at ${illuminationGoal} consecutive dawns.`
            : '.'}</p>
          <button type="button" className="storybook-btn hl-hud-close" aria-label="Dismiss opening objective" onClick={onDismissIntro}>×</button>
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
  snapshot: HudViewSnapshot;
  onSelectSquad: HudProps['onSelectSquad'];
  onUpgradeSquad: HudProps['onUpgradeSquad'];
  onToggleReserve?: HudProps['onToggleReserve'];
  teachPosts: boolean;
  onInspectSquad: () => void;
}

const SquadStrip = React.memo<SquadStripProps>(({
  snapshot,
  onSelectSquad,
  onUpgradeSquad,
  onToggleReserve,
  teachPosts,
  onInspectSquad,
}) => {
  const {
    squads, selectedSquadId, berries, upgradeCost, squadUpgradeCosts, placementsLeft,
    maxPlacementsPerDay, berryCardMode, wavePlan, armedAbilitySquadId,
  } = snapshot;
  const isDay = snapshot.phase === 'DAY_PHASE';
  const [restingTargetId, setRestingTargetId] = useState<string | null>(null);
  const [choosingTraining, setChoosingTraining] = useState(false);
  const selectedSquad = squads.find(squad => squad.id === (restingTargetId ?? selectedSquadId)) ?? null;
  const upgradeCards = snapshot.squadUpgradesInDeck
    ? (snapshot.deckUpgradeCard ? [snapshot.deckUpgradeCard] : [])
    : snapshot.splitUpgrades ? SPLIT_UPGRADE_CARDS : TRAINING_CARDS;
  const eligible = squads.filter(squad => snapshot.upgradeableSquadIds.includes(squad.id));
  const trainingEnabled = snapshot.trainingEnabled !== false;
  const trainingAvailable = trainingEnabled && (!berryCardMode || snapshot.trainingAvailable) && upgradeCards.length > 0;
  const anotherToolSelected = Boolean(snapshot.selectedCardUid || snapshot.selectedTilePos);
  const reservedIds = snapshot.reservedAbilityIds ?? NO_RESERVED_ABILITIES;

  useEffect(() => {
    if (!isDay || anotherToolSelected || selectedSquadId) setRestingTargetId(null);
    if (!isDay || anotherToolSelected || selectedSquadId || !trainingAvailable) setChoosingTraining(false);
  }, [isDay, anotherToolSelected, selectedSquadId, trainingAvailable]);

  const selectPortrait = (squad: SquadState) => {
    onInspectSquad();
    setChoosingTraining(false);
    if (isDay && squad.isKnockedOut) {
      onSelectSquad(null);
      setRestingTargetId(restingTargetId === squad.id ? null : squad.id);
      return;
    }
    setRestingTargetId(null);
    onSelectSquad(selectedSquadId === squad.id ? null : squad.id);
  };

  const showPost = isDay && selectedSquad && !anotherToolSelected;
  return (
    <div className="hl-dock-left">
      {showPost && (
        <div className="parchment-panel hl-squad-post-panel hl-interactive" aria-label={`${selectedSquad.name} post and training`}>
          <div className="hl-hud-panel-heading">
            <strong>{selectedSquad.name} <span className="hl-squad-post-level">Lv. {selectedSquad.level}</span></strong>
            <button type="button" className="storybook-btn hl-hud-close" onClick={() => selectPortrait(selectedSquad)} aria-label="Close animal details">×</button>
          </div>
          <p>{postForecast(wavePlan, selectedSquad, selectedSquad.anchorTile)}</p>
          {!selectedSquad.isKnockedOut && <p>Choose a tile to move this post.</p>}
          {onToggleReserve && !selectedSquad.isKnockedOut && (
            <ReserveButton squad={selectedSquad} reserved={reservedIds.includes(selectedSquad.id)} onToggleReserve={onToggleReserve} />
          )}
          {trainingAvailable && eligible.some(squad => squad.id === selectedSquad.id) && (
            <div className="hl-training-controls">
              <p>{snapshot.splitUpgrades ? 'Choose more health or stronger attacks.' : 'Heal and strengthen.'}{berryCardMode && ' One training per day.'}</p>
              <div className="hl-hud-actions">
                {upgradeCards.map(card => {
                  const name = card === 'training' ? 'Train' : SQUAD_CARD_UPGRADES[card].name;
                  const cost = squadUpgradeCosts[selectedSquad.id] ?? upgradeCost;
                  return (
                    <button
                      key={card}
                      type="button"
                      className="storybook-btn storybook-btn--sage hl-hud-action"
                      onClick={() => onUpgradeSquad(selectedSquad.id, card === 'training' ? undefined : card)}
                      disabled={berries < cost}
                      aria-label={`${name} ${selectedSquad.name} for ${cost} berries`}
                    >
                      {name} <BerryCost cost={cost} />
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}
      {isDay && !showPost && !anotherToolSelected && (choosingTraining || teachPosts) && (
        <div className="parchment-panel hl-squad-post-panel hl-interactive hl-post-tip" role="status">
          {choosingTraining ? 'Choose an animal to train.' : 'Select an animal to see which lanes it can guard.'}
          <button type="button" className="storybook-btn hl-hud-close" aria-label="Dismiss animal tip" onClick={() => {
            setChoosingTraining(false);
            onInspectSquad();
          }}>×</button>
        </div>
      )}
      <div className="hl-squad-dock-row">
        <div className="hl-squad-tray-wrap">
          <div className="hl-squad-tray hl-interactive">
      {squads.map((squad, idx) => {
        const isSelected = squad.id === (restingTargetId ?? selectedSquadId);
        const hpPct = Math.max(0, Math.min(100, (squad.hp / Math.max(1, squad.maxHp)) * 100));
        const status = formatSquadStatus(squad);
        const powerMode = squad.isKnockedOut ? 'Resting'
          : armedAbilitySquadId === squad.id ? 'Aiming'
            : reservedIds.includes(squad.id) ? 'Reserved'
              : isSelected ? 'Manual' : 'Auto';
        const usingPower = !squad.isKnockedOut && !isSelected
          && (squad.shieldwallActive || squad.abilityActiveRemaining > 0);
        return (
          <div
            key={squad.id}
            data-species={squad.species}
            className={`hl-squad-card hl-squad-card--${squad.species} hl-interactive${isSelected ? ' is-selected' : ''}${squad.isKnockedOut ? ' is-ko' : ''}`}
          >
            <button
              type="button"
              className="hl-squad-card-select"
              onClick={() => selectPortrait(squad)}
              disabled={(!isDay && squad.isKnockedOut) || (isDay && choosingTraining && !eligible.includes(squad))}
              aria-label={`${squad.name} squad (hotkey ${idx + 1}), level ${squad.level}, ${Math.ceil(squad.hp)} of ${squad.maxHp} HP${isDay ? ', post and training' : `, power ${powerMode.toLowerCase()}, ${status.text}`}`}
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
              {isDay ? (
                <span className="hl-squad-role">
                  {squad.cardUpgrade ? SQUAD_CARD_UPGRADES[squad.cardUpgrade].name : ROLE_TAGS[squad.species]}
                </span>
              ) : (
                <span className={`hl-squad-power-state${usingPower ? ' is-using-power' : ''}`}>
                  {usingPower ? '✦ ' : ''}{powerMode}
                </span>
              )}
            </button>

            {!isDay && (
              <div className="hl-squad-footer">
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
              </div>
            )}
          </div>
        );
      })}
          </div>
        </div>

        {isDay && trainingAvailable && eligible.length > 0 && !selectedSquad && !anotherToolSelected && (
          <button
            type="button"
            className="storybook-btn hl-hud-action hl-train-launch hl-interactive"
            aria-pressed={choosingTraining}
            onClick={() => {
              if (eligible.length === 1) selectPortrait(eligible[0]);
              else setChoosingTraining(open => !open);
            }}
          >
            {choosingTraining ? 'Cancel' : 'Train'}
          </button>
        )}

        {isDay && !berryCardMode && (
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

function BerryCost({ cost }: { cost: number }) {
  return <span className="hl-hud-cost hl-tnum"><BerryIcon size={12} /> {cost}</span>;
}

function CardDetails({ card }: { card: HudSnapshot['hand'][number] }) {
  if (card.spellCardId) {
    return <span>{SPELL_CARD_SPECS[card.spellCardId].shortDesc}</span>;
  }
  return card.specialCardId
    ? <span>{card.shortDesc}</span>
    : <TileCardEffects tileId={card.tileId} />;
}

function BuildingActions({
  snapshot, pos, onUpgradeBuilding, onRepairTile, onMoveBuilding, onClearTileSelection,
}: Pick<HudProps, 'onUpgradeBuilding' | 'onRepairTile' | 'onMoveBuilding' | 'onClearTileSelection'> & {
  snapshot: HudViewSnapshot;
  pos: GridPos;
}) {
  const { selectedTileRepairCost: repairCost, hoveredTile, hoveredTileInfo } = snapshot;
  const upgrade = snapshot.buildingUpgradesEnabled === false ? null : snapshot.selectedTileUpgrade;
  const matchingHover = hoveredTile?.x === pos.x && hoveredTile.y === pos.y ? hoveredTileInfo : null;
  const selectedInfo = snapshot.selectedTileInfo ?? matchingHover;
  const [lastInfo, setLastInfo] = useState(selectedInfo);
  useLayoutEffect(() => {
    if (selectedInfo) setLastInfo(selectedInfo);
  }, [selectedInfo]);
  const info = selectedInfo ?? lastInfo;
  const tileId = info?.tileId ?? upgrade?.tileId;
  const name = getBuildingTitle(tileId, info?.specialCardId, info?.tier);
  const repairLabel = info?.isSnuffed ? 'Relight' : 'Repair';

  return (
    <div className="parchment-panel hl-building-actions hl-interactive" role="region" aria-label="Selected building actions">
      <div className="hl-hud-panel-heading">
        <strong>{name}</strong>
        {info && <span>{info.isSnuffed ? 'Out' : info.isConnected ? 'Lit' : 'Unlit'}</span>}
        {onClearTileSelection && (
          <button type="button" className="storybook-btn hl-hud-close" aria-label="Close building actions" onClick={onClearTileSelection}>×</button>
        )}
      </div>
      {info?.specialCardId && <p>{SPECIAL_CARD_SPECS[info.specialCardId].shortDesc}</p>}
      {upgrade && <p><strong>{upgrade.name}.</strong> {upgrade.desc}</p>}
      <div className="hl-hud-actions">
        {repairCost !== null && onRepairTile && (
          <button
            type="button"
            className="storybook-btn storybook-btn--amber hl-hud-action"
            disabled={snapshot.berries < repairCost}
            onClick={() => onRepairTile(pos)}
            aria-label={`${repairLabel} ${name} for ${repairCost} berries`}
          >
            {repairLabel} <BerryCost cost={repairCost} />
          </button>
        )}
        {upgrade && onUpgradeBuilding && (
          <button
            type="button"
            className="storybook-btn storybook-btn--sage hl-hud-action"
            disabled={snapshot.berries < upgrade.cost}
            onClick={() => onUpgradeBuilding(pos)}
            aria-label={`Upgrade ${name} to ${upgrade.name} for ${upgrade.cost} berries`}
          >
            Upgrade <BerryCost cost={upgrade.cost} />
          </button>
        )}
        {onMoveBuilding && (
          <button type="button" className="storybook-btn hl-hud-action" onClick={onMoveBuilding} aria-label={`Move ${name} for ${RELOCATION_COST} berry`}>
            Move <BerryCost cost={RELOCATION_COST} />
          </button>
        )}
      </div>
    </div>
  );
}

interface BottomCenterProps extends Pick<HudProps,
  'onSelectCard' | 'onSelectSquad' | 'onReroll' | 'onOfferFeast' | 'onRepairAll' | 'onUpgradeBuilding' |
  'onRepairTile' | 'onClearTileSelection' | 'onTriggerAbility' | 'onRingDuskBell' | 'canUndo' | 'onUndo' |
  'onMoveBuilding' | 'onToggleReserve'
> {
  snapshot: HudViewSnapshot;
  selectedSquad: SquadState | null;
  placement: PlacementFeedback | null;
  teachTower: boolean;
  showTrayTip: boolean;
  onDismissTrayTip: () => void;
}

const BottomCenterDeck = React.memo<BottomCenterProps>(({
  snapshot,
  selectedSquad,
  placement,
  teachTower,
  showTrayTip,
  onDismissTrayTip,
  onSelectCard,
  onSelectSquad,
  onReroll,
  onOfferFeast,
  onRepairAll,
  onUpgradeBuilding,
  onRepairTile,
  onClearTileSelection,
  onTriggerAbility,
  onRingDuskBell,
  canUndo,
  onUndo,
  onMoveBuilding,
  onToggleReserve,
}) => {
  const isDay = snapshot.phase === 'DAY_PHASE';
  const isNight = snapshot.phase === 'NIGHT_PHASE';
  const feastStep = Math.min(snapshot.feastOfferingStep, Math.max(0, snapshot.harvestGoal - snapshot.harvestOffered));
  const feastDisabled = feastStep <= 0 || snapshot.berries < feastStep || (snapshot.berryCardMode && !snapshot.feastAvailable);
  const selectedCard = snapshot.hand.find(card => card.uid === snapshot.selectedCardUid);
  const selectedIsSpell = Boolean(selectedCard?.spellCardId);
  const activeSpellUid = snapshot.activeSpellCardUid ?? snapshot.selectedCardUid;
  const nightSpells = isNight ? snapshot.hand.filter(card => card.spellCardId) : [];
  const activeNightSpell = isNight
    ? nightSpells.find(card => card.uid === activeSpellUid) ?? null
    : null;
  const hasDayActions = Boolean(onUndo || snapshot.needsRepair || !snapshot.berryCardMode
    || (!snapshot.endlessMode && snapshot.harvestWinMode === 'feast' && onOfferFeast));
  const selectedPos = snapshot.selectedTilePos;

  return (
    <div className="hl-dock-center">
      {isDay && (
        <>
          {selectedCard && (
            <div className="parchment-panel hl-armed-tool hl-interactive" role="region" aria-label={selectedIsSpell ? 'Selected spell' : 'Armed card'}>
              <div className="hl-hud-panel-heading">
                <strong>{selectedIsSpell ? `${selectedCard.name} · Night Spell` : `Place ${selectedCard.name}`}</strong>
                <button type="button" className="storybook-btn hl-hud-close" onClick={() => onSelectCard(null)} aria-label="Cancel card selection">×</button>
              </div>
              {selectedIsSpell ? (
                <div className="hl-armed-result">
                  <CardDetails card={selectedCard} />
                  <span>Cast during Night phase.</span>
                </div>
              ) : placement ? (
                <div className={`hl-armed-result ${placement.tone}`} role="status">
                  <strong>{placement.label}</strong>
                  {placement.detail && <span>{placement.detail}</span>}
                </div>
              ) : (
                <div className="hl-armed-result">
                  {teachTower && !selectedCard.spellCardId && TOWER_CARDS.has(selectedCard.tileId) && !selectedCard.specialCardId
                    ? <span>Choose a lit tile near the approach. Gold marks a spot in range.</span>
                    : <CardDetails card={selectedCard} />}
                </div>
              )}
            </div>
          )}

          {!selectedCard && selectedPos && (
            <BuildingActions
              key={`${selectedPos.x},${selectedPos.y}`}
              snapshot={snapshot}
              pos={selectedPos}
              onUpgradeBuilding={onUpgradeBuilding}
              onRepairTile={onRepairTile}
              onClearTileSelection={onClearTileSelection}
              onMoveBuilding={onMoveBuilding}
            />
          )}

          {showTrayTip && !selectedCard && !selectedSquad && !selectedPos && (
            <div className="parchment-panel hl-tray-tip hl-interactive">
              <span>{snapshot.deckCount !== undefined
                ? 'Lanterns stay ready. Drawn cards cycle through your deck.'
                : 'Build cards are reusable. Unspent berries carry over.'}</span>
              <button type="button" className="storybook-btn hl-hud-close" aria-label="Dismiss card tip" onClick={onDismissTrayTip}>×</button>
            </div>
          )}

          {(!snapshot.berryCardMode || snapshot.shortCampaign) && (
            <span className={`hl-placement-label${snapshot.shortCampaign ? '' : ' hl-hide-mobile'}`}>
              {snapshot.placementsLeft} {snapshot.shortCampaign
                ? snapshot.placementsLeft === 1 ? 'build left' : 'builds left'
                : snapshot.placementsLeft === 1 ? 'card play left' : 'card plays left'}
            </span>
          )}

          <div className="hl-card-tray">
            {snapshot.deckCount !== undefined && (
              <div
                className="hl-deck-counter hl-tnum"
                aria-label={`Deck ${snapshot.deckCount}, Discard ${snapshot.discardCount ?? 0}`}
                title="Cards left in your draw pile and discard pile"
              >
                <span className="hl-deck-counter-item">
                  <svg width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                    <rect x="2" y="4" width="9" height="10" rx="1.6" fill="#E8D8BC" stroke="#34241B" strokeWidth="1.2" />
                    <rect x="5" y="2" width="9" height="10" rx="1.6" fill="#FBF4E4" stroke="#34241B" strokeWidth="1.2" />
                  </svg>
                  Deck {snapshot.deckCount}
                </span>
                <span className="hl-deck-counter-dot" aria-hidden="true">·</span>
                <span className="hl-deck-counter-item">Discard {snapshot.discardCount ?? 0}</span>
              </div>
            )}

            <div className="hl-hand-row">
              <div className="hl-cards-fan">
                {snapshot.hand.map(card => {
                  const spellSpec = card.spellCardId ? SPELL_CARD_SPECS[card.spellCardId] : null;
                  const tileCopy = spellSpec ? null : TILE_CARD_COPY[card.tileId];
                  const isSelected = card.uid === snapshot.selectedCardUid;
                  const canAfford = snapshot.berries >= card.cost;
                  const canRelight = card.tileId === 'lantern_post' && snapshot.snuffedLanternCount > 0;
                  const noBuilds = snapshot.placementsLeft <= 0 &&
                    (!snapshot.berryCardMode || (snapshot.shortCampaign && !canRelight));
                  const disabled = spellSpec
                    ? false
                    : !isSelected && (noBuilds || !canAfford);
                  const detailsId = `hud-card-${card.uid}`;
                  const pillar = spellSpec
                    ? spellSpec.pillar
                    : card.specialCardId ? SPECIAL_CARD_PILLAR[card.specialCardId] : undefined;
                  const frameClass = spellSpec
                    ? 'hl-card-frame--spell'
                    : `hl-card-frame--${tileCopy!.typeClass}${card.specialCardId ? ' hl-card-frame--special' : ''}`;
                  return (
                    <div className="hl-hud-card-slot" key={card.uid}>
                      <button
                        type="button"
                        data-tile-kind={spellSpec ? undefined : card.tileId}
                        data-spell-kind={spellSpec?.id}
                        className={`hl-tile-card hl-hud-tool hl-interactive${isSelected ? ' is-selected' : ''}${card.isPinned ? ' is-pinned' : ''}${spellSpec ? ' is-spell-card' : ''}`}
                        disabled={disabled}
                        onClick={() => onSelectCard(isSelected ? null : card.uid)}
                        aria-label={`${card.name}${spellSpec ? ', night spell' : ''}${card.isPinned ? ', always available' : ''}${card.cost > 0 ? `, ${card.cost} berries` : ''}`}
                        aria-describedby={detailsId}
                        aria-pressed={isSelected}
                      >
                        <div
                          className={`hl-card-frame ${frameClass}`}
                          data-pillar={pillar}
                        >
                          {pillar && <span className="hl-card-pillar-dot" data-pillar={pillar} aria-hidden="true" />}
                          {card.isPinned && (
                            <span className="hl-card-pin-badge" aria-hidden="true">Always</span>
                          )}
                          {spellSpec && (
                            <span className="hl-card-spell-badge" data-pillar={spellSpec.pillar} aria-hidden="true">Spell</span>
                          )}
                          <div className="hl-card-art-window" aria-hidden="true">
                            {spellSpec ? (
                              <SpellCardArt spellId={spellSpec.id} size={78} className="hl-card-art-svg" />
                            ) : (
                              <TileCardArt tileId={card.tileId} specialCardId={card.specialCardId} size={78} className="hl-card-art-svg" />
                            )}
                          </div>
                          <span className="hl-card-name-ribbon">{card.name}</span>
                          {spellSpec ? (
                            <span className="hl-card-night-tag">
                              Night{card.cost > 0 ? ` · ${card.cost}` : ''}
                            </span>
                          ) : (
                            card.cost > 0 && <span className={`hl-tool-price${canAfford ? '' : ' is-unaffordable'}`}><BerryCost cost={card.cost} /></span>
                          )}
                        </div>
                      </button>
                      <div id={detailsId} className={`parchment-panel hl-hud-card-details${selectedCard ? ' is-tool-armed' : ''}`}>
                        <CardDetails card={card} />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <button
              type="button"
              className="storybook-btn storybook-btn--bell hl-dusk-bell-fab hl-dusk-bell-btn hl-interactive"
              onClick={onRingDuskBell}
              aria-label="Ring Dusk Bell to start the night wave"
              title="Start the night wave (Space)"
            >
              <BellIcon size={22} />
              <span className="hl-dusk-bell-fab-label">Dusk</span>
            </button>
          </div>

          {hasDayActions && (
            <div className="hl-hud-actions hl-day-utilities">
              {onUndo && (
                <button type="button" className="storybook-btn hl-hud-action hl-interactive" disabled={!canUndo} onClick={onUndo}>Undo</button>
              )}
              {!snapshot.berryCardMode && (
                <button type="button" className="storybook-btn hl-hud-action hl-interactive" disabled={snapshot.berries < snapshot.rerollCost} onClick={onReroll}>
                  Shuffle <BerryCost cost={snapshot.rerollCost} />
                </button>
              )}
              {snapshot.needsRepair && (
                <button
                  type="button"
                  className="storybook-btn storybook-btn--amber hl-hud-action hl-interactive"
                  disabled={snapshot.berries < snapshot.repairCost}
                  onClick={onRepairAll}
                  aria-label={`Fix all damaged tiles and relight lanterns for ${snapshot.repairCost} berries`}
                >
                  Fix all <BerryCost cost={snapshot.repairCost} />
                </button>
              )}
              {!snapshot.endlessMode && snapshot.harvestWinMode === 'feast' && onOfferFeast && (
                <button type="button" className="storybook-btn hl-hud-action hl-interactive" disabled={feastDisabled} onClick={onOfferFeast}>
                  {snapshot.berryCardMode && !snapshot.feastAvailable ? 'Feast used' : 'Feast'} <BerryCost cost={feastStep} />
                </button>
              )}
            </div>
          )}
        </>
      )}

      {isNight && activeNightSpell && (
        <div className="parchment-panel hl-night-spell-prompt hl-interactive" role="status">
          <span>Click board to cast <strong>{activeNightSpell.name}</strong></span>
          <button
            type="button"
            className="storybook-btn hl-hud-close"
            onClick={() => onSelectCard(null)}
            aria-label="Cancel spell cast"
          >
            ×
          </button>
        </div>
      )}

      {isNight && selectedSquad && (
        <NightCommand
          squad={selectedSquad}
          isArmed={snapshot.armedAbilitySquadId === selectedSquad.id}
          reserved={Boolean(snapshot.reservedAbilityIds?.includes(selectedSquad.id))}
          onTriggerAbility={onTriggerAbility}
          onToggleReserve={onToggleReserve}
          onClose={() => onSelectSquad(null)}
        />
      )}

      {isNight && nightSpells.length > 0 && (
        <div className="hl-night-spells hl-interactive" role="group" aria-label="Night spells">
          {nightSpells.map(card => {
            const spellSpec = SPELL_CARD_SPECS[card.spellCardId!];
            const isActive = card.uid === activeSpellUid;
            const canAfford = snapshot.berries >= card.cost;
            return (
              <button
                key={card.uid}
                type="button"
                className={`hl-night-spell-card${isActive ? ' is-active' : ''}`}
                data-pillar={spellSpec.pillar}
                disabled={!isActive && !canAfford}
                aria-pressed={isActive}
                title={spellSpec.shortDesc}
                aria-label={`${spellSpec.name} spell, ${card.cost} berries. ${spellSpec.shortDesc}`}
                onClick={() => onSelectCard(isActive ? null : card.uid)}
              >
                <span className="hl-night-spell-art" aria-hidden="true">
                  <SpellCardArt spellId={spellSpec.id} size={34} />
                </span>
                <span className="hl-night-spell-info">
                  <span className="hl-night-spell-name">{spellSpec.name}</span>
                  <span className={`hl-night-spell-cost${canAfford ? '' : ' is-unaffordable'}`}>
                    <BerryCost cost={card.cost} />
                  </span>
                </span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
});

function ReserveButton({ squad, reserved, onToggleReserve }: {
  squad: SquadState;
  reserved: boolean;
  onToggleReserve: NonNullable<HudProps['onToggleReserve']>;
}) {
  return (
    <button
      type="button"
      className="storybook-btn hl-hud-action hl-reserve-button"
      aria-label={`Reserve ${squad.abilityName} for manual use`}
      aria-pressed={reserved}
      disabled={squad.isKnockedOut}
      onClick={() => onToggleReserve(squad.id)}
    >
      {reserved ? 'Reserved' : 'Reserve power'}
    </button>
  );
}

function NightCommand({ squad, isArmed, reserved, onTriggerAbility, onToggleReserve, onClose }: {
  squad: SquadState;
  isArmed: boolean;
  reserved: boolean;
  onTriggerAbility: HudProps['onTriggerAbility'];
  onToggleReserve?: HudProps['onToggleReserve'];
  onClose: () => void;
}) {
  const isInstant = squad.species === 'badger';
  const isReady = squad.abilityCooldownRemaining <= 0 && squad.abilityActiveRemaining <= 0 && !squad.isKnockedOut;
  const status = formatSquadStatus(squad);
  const action = isArmed ? 'Cancel aim' : isReady ? (isInstant ? 'Use' : 'Aim') : status.text;

  return (
    <div className="parchment-panel hl-interactive hl-night-command hl-squad-command" role="region" aria-label={`${squad.name} commands`}>
      <div className="hl-hud-panel-heading">
        <strong>{squad.name}</strong>
        <span className="hl-tnum">{Math.ceil(squad.hp)}/{squad.maxHp} HP</span>
        <button type="button" className="storybook-btn hl-hud-close" onClick={onClose} aria-label="Close squad commands">×</button>
      </div>
      <div className="hl-hud-actions">
        <button
          type="button"
          className={`storybook-btn storybook-btn--amber hl-ability-btn${isArmed ? ' is-armed' : ''}`}
          disabled={!isReady && !isArmed}
          onClick={() => onTriggerAbility(squad.id)}
          aria-pressed={isInstant ? undefined : isArmed}
          aria-label={`${action} · ${squad.abilityName}`}
          title={squad.abilityDesc}
        >
          <AbilityIcon species={squad.species} size={16} />
          {squad.abilityName} <span className="hl-power-action">{action}</span>
        </button>
        {onToggleReserve && <ReserveButton squad={squad} reserved={reserved} onToggleReserve={onToggleReserve} />}
      </div>
      <p className="hl-night-cmd-sub">
        {isArmed ? 'Choose a tile to use this power.' : reserved
          ? 'Attacks are automatic. You choose when to use the power.'
          : 'Choose a tile to move. Powers return to Auto when you close this panel.'}
      </p>
    </div>
  );
}

type PlacementFeedback = { tone: string; label: string; detail?: string };

function getPlacementFeedback(info: NonNullable<HudSnapshot['hoveredTileInfo']>): PlacementFeedback {
  if (!info.canPlaceSelectedCard) {
    return { tone: 'is-invalid', label: `✗ ${info.placeReason ?? 'Invalid tile'}` };
  }

  const links = info.wouldLightLandmarks ?? [];
  const lightDetail = links.length
    ? `✦ Lights ${links[0]}${links.length > 1 ? ` +${links.length - 1}` : ''}`
    : undefined;
  const loopDetail = info.wouldCloseLoop ? '◎ Closes Ring of Light' : undefined;
  const tower = info.towerForecast;
  let towerDetail: string | undefined;
  if (tower && !tower.lit) towerDetail = 'Needs light to fire';
  else if (tower && tower.edges.length === 0) towerDetail = 'No forecast routes in range';
  else if (tower) {
    const routes = tower.edges.map(edge => EDGE_LABELS[edge]).join(', ');
    const crows = tower.crowEdges.map(edge => EDGE_LABELS[edge]).join(', ');
    towerDetail = crows ? `In range: ${routes} · Crows: ${crows}` : `Routes in range: ${routes}`;
  }
  const detail = [loopDetail, lightDetail, towerDetail ?? info.synergies?.[0]?.label].filter(Boolean).join(' · ') || undefined;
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
  contestedStrongholdsEnabled?: boolean;
  placement: PlacementFeedback | null;
  hoveredTileInfo: HudSnapshot['hoveredTileInfo'];
  hoveredLandmark: HudSnapshot['landmarks'][number] | null;
  hoveredPostForecast?: string;
  onDismissHover?: () => void;
}

const FieldNote = React.memo<FieldNoteProps>(({
  selectedSquad,
  isArmedAbility,
  hasHealingCreek,
  contestedStrongholdsEnabled,
  placement,
  hoveredTileInfo,
  hoveredLandmark,
  hoveredPostForecast,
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
      const plotLabel =
        info.isCliff
          ? 'Rocky cliff'
          : null;
      const tileName = plotLabel ?? getBuildingTitle(info.tileId, info.specialCardId, info.tier);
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

          {info.specialCardId && <div className="hl-field-note-trait">{SPECIAL_CARD_SPECS[info.specialCardId].shortDesc}</div>}
          {info.isInLightLoop && (
            <div className="hl-field-note-trait" style={{ color: '#9a6418', fontWeight: 700 }}>
              Ring of Light · +30% speed, 20% slow, +1 berry
            </div>
          )}
          {info.isRichSoil && (
            <div className="hl-field-note-rich-soil">
              Rich Soil · +{RICH_SOIL_BERRY_BONUS} berries at Dawn (lit &amp; safe)
            </div>
          )}
          {hoveredPostForecast && <div className="hl-field-note-trait">{hoveredPostForecast}</div>}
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
              {!info.landmarkLit && contestedStrongholdsEnabled && hoveredLandmark?.darkEffect && (
                <div className="hl-hover-landmark-dark">
                  Dark: {hoveredLandmark.darkEffect}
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
  onUpgradeBuilding,
  onRepairTile,
  onClearTileSelection,
  onTogglePause,
  onSetSpeed,
  onToggleMute,
  onResetCamera,
  onSetSeasonTheme,
  onOpenJournal,
  onRestartRun,
  onCompareOpening,
  onReturnToTitle,
  onDismissHover,
  canUndo,
  onUndo,
  onMoveBuilding,
  onToggleReserve,
  onMenuOpenChange,
  onFocusLane,
  effectsVolume,
  ambienceVolume,
  onEffectsVolume,
  onAmbienceVolume,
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
  const [introDismissed, setIntroDismissed] = useState(false);
  const [trayTipDismissed, setTrayTipDismissed] = useState(false);
  const [postsInspected, setPostsInspected] = useState(false);
  const [towerBuilt, setTowerBuilt] = useState(false);
  const [showIncome, setShowIncome] = useState(false);
  const [showHearthAlert, setShowHearthAlert] = useState(false);
  const hasShownHearthAlert = useRef(false);
  const previousHearthHp = useRef(snapshot.hearthHp);
  const previousBuild = useRef({ towerSelected: false, berries: snapshot.berries });
  const selectedCard = snapshot.hand.find(card => card.uid === snapshot.selectedCardUid);
  const towerSelected = Boolean(selectedCard && !selectedCard.spellCardId && TOWER_CARDS.has(selectedCard.tileId));

  const resetTeaching = useCallback(() => {
    setIntroDismissed(false);
    setTrayTipDismissed(false);
    setPostsInspected(false);
    setTowerBuilt(false);
    setShowHearthAlert(false);
    hasShownHearthAlert.current = false;
    previousBuild.current.towerSelected = false;
  }, []);
  const dismissIntro = useCallback(() => setIntroDismissed(true), []);
  const dismissTrayTip = useCallback(() => setTrayTipDismissed(true), []);
  const inspectSquad = useCallback(() => setPostsInspected(true), []);
  const inspectPost = useCallback((id: string | null) => {
    if (isDay) {
      if (id) setPostsInspected(true);
      onClearTileSelection?.();
      if (!id && snapshot.selectedCardUid) onSelectCard(null);
    }
    onSelectSquad(id);
  }, [isDay, onClearTileSelection, onSelectCard, onSelectSquad, snapshot.selectedCardUid]);

  useEffect(() => {
    if (snapshot.phase === 'TITLE') resetTeaching();
    setShowIncome(false);
  }, [snapshot.phase, resetTeaching]);
  useEffect(() => {
    const previous = previousBuild.current;
    if (isDay && previous.towerSelected && snapshot.berries < previous.berries) {
      setTowerBuilt(true);
    }
    previousBuild.current = { towerSelected: isDay && towerSelected, berries: snapshot.berries };
  }, [isDay, towerSelected, snapshot.berries]);
  useEffect(() => {
    if (isNight && !hasShownHearthAlert.current && snapshot.hearthHp < previousHearthHp.current) {
      hasShownHearthAlert.current = true;
      setShowHearthAlert(true);
    }
    if (!isNight) setShowHearthAlert(false);
    previousHearthHp.current = snapshot.hearthHp;
  }, [isNight, snapshot.hearthHp]);
  useEffect(() => {
    if (!showHearthAlert) return;
    const timeout = window.setTimeout(() => setShowHearthAlert(false), 5500);
    return () => window.clearTimeout(timeout);
  }, [showHearthAlert]);
  useEffect(() => {
    if (!showIncome) return;
    const dismiss = (event: Event) => {
      if (event instanceof KeyboardEvent && event.key !== 'Escape') return;
      if (event instanceof PointerEvent && event.target instanceof Element
        && event.target.closest('.hl-income-toggle, .hl-income-panel')) return;
      setShowIncome(false);
    };
    window.addEventListener('keydown', dismiss);
    window.addEventListener('pointerdown', dismiss);
    return () => {
      window.removeEventListener('keydown', dismiss);
      window.removeEventListener('pointerdown', dismiss);
    };
  }, [showIncome]);

  const hoveredLandmark = useMemo(() => {
    const name = snapshot.hoveredTileInfo?.landmarkName;
    if (!name) return null;
    return snapshot.landmarks.find((l) => l.name === name) ?? null;
  }, [snapshot.hoveredTileInfo, snapshot.landmarks]);

  if (!isDay && !isNight) {
    return null;
  }

  const placement = isDay && snapshot.selectedCardUid && !selectedCard?.spellCardId && snapshot.hoveredTileInfo
    ? getPlacementFeedback(snapshot.hoveredTileInfo)
    : null;
  const hoveredPostForecast = isDay && selectedSquad && !selectedSquad.isKnockedOut && snapshot.hoveredTile && snapshot.hoveredTileInfo?.tileId !== 'cottage'
    ? postForecast(snapshot.wavePlan, selectedSquad, snapshot.hoveredTile, snapshot.hoveredTileInfo)
    : undefined;

  const slowActive = !snapshot.isPaused && snapshot.isSlowMo;
  const autoSlowMoActive = slowActive && snapshot.selectedSquadId !== null;

  return (
    <div className={`hl-hud-root hl-wood-hud${isNight ? ' is-night' : ''}${isDay && snapshot.day === 1 ? ' is-opening-tray' : ''}${selectedCard ? ' has-armed-tool' : ''}`} role="region" aria-label="The Unfaded Wood HUD">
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
        contestedStrongholdsEnabled={snapshot.contestedStrongholdsEnabled}
        darkStrongholdCount={snapshot.darkStrongholdCount}
        snuffedLanternCount={snapshot.snuffedLanternCount}
        activeBoons={snapshot.activeBoons ?? []}
        illuminationStreak={snapshot.illuminationStreak}
        illuminationGoal={snapshot.illuminationGoal}
        harvestWinMode={snapshot.harvestWinMode}
        harvestStreak={snapshot.harvestStreak}
        harvestDawnThreshold={snapshot.harvestDawnThreshold}
        harvestDawnStreakGoal={snapshot.harvestDawnStreakGoal}
        harvestOffered={snapshot.harvestOffered}
        harvestGoal={snapshot.harvestGoal}
        allLandmarksLit={snapshot.allLandmarksLit}
        endlessMode={snapshot.endlessMode}
        isDay={isDay}
        showIncome={showIncome}
        onToggleIncome={() => setShowIncome(open => !open)}
      />

      {showHearthAlert && isNight && (
        <div className="parchment-panel hl-hearth-alert" role="status">
          The Hearth took damage. Its lost health carries over.
        </div>
      )}

      <TopCenterBanner
        isNight={isNight}
        slowActive={slowActive}
        isPaused={snapshot.isPaused}
      />

      <TopRightCluster
        isDay={isDay}
        isNight={isNight}
        isDailyRun={isDailyRun}
        startingBerries={snapshot.startingBerries}
        day={snapshot.day}
        maxDays={snapshot.maxDays}
        endlessMode={snapshot.endlessMode}
        runModifier={snapshot.runModifier ?? null}
        showIntro={isDay && snapshot.day === 1 && !snapshot.endlessMode && !introDismissed && !selectedCard && !selectedSquad && !snapshot.selectedTilePos}
        onDismissIntro={dismissIntro}
        muted={snapshot.muted}
        seasonTheme={snapshot.seasonTheme ?? 'autumn'}
        litLandmarksCount={litLandmarksCount}
        totalLandmarks={snapshot.landmarks.length}
        illuminationStreak={snapshot.illuminationStreak}
        illuminationGoal={snapshot.illuminationGoal}
        harvestWinMode={snapshot.harvestWinMode}
        harvestStreak={snapshot.harvestStreak}
        harvestDawnThreshold={snapshot.harvestDawnThreshold}
        harvestDawnStreakGoal={snapshot.harvestDawnStreakGoal}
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
        wavePlan={snapshot.wavePlan}
        hearthPos={snapshot.hearthPos}
        squads={snapshot.squads}
        selectedSquadId={snapshot.selectedSquadId}
        onInspectPost={inspectPost}
        waveFlavorText={snapshot.wavePlan.flavorText}
        nightTitle={snapshot.wavePlan.nightTitle}
        forecastTag={snapshot.wavePlan.forecastTag}
        weather={snapshot.wavePlan.weather}
        bossKind={snapshot.wavePlan.bossKind}
        onToggleMute={onToggleMute}
        onResetCamera={onResetCamera}
        onSetSeasonTheme={onSetSeasonTheme}
        onOpenJournal={onOpenJournal}
        onRestartRun={onRestartRun && (() => { resetTeaching(); onRestartRun(); })}
        onCompareOpening={onCompareOpening && (() => { resetTeaching(); onCompareOpening(); })}
        onReturnToTitle={onReturnToTitle}
        onRingDuskBell={onRingDuskBell}
        onTogglePause={onTogglePause}
        onSetSpeed={onSetSpeed}
        onFocusLane={onFocusLane}
        onMenuOpenChange={onMenuOpenChange}
        effectsVolume={effectsVolume}
        ambienceVolume={ambienceVolume}
        onEffectsVolume={onEffectsVolume}
        onAmbienceVolume={onAmbienceVolume}
      />

      <div className="hl-bottom-dock">
        <SquadStrip
          snapshot={snapshot}
          onSelectSquad={inspectPost}
          onUpgradeSquad={onUpgradeSquad}
          onToggleReserve={onToggleReserve}
          teachPosts={isDay && snapshot.day === 2 && !postsInspected && snapshot.squads.some(squad => !squad.isKnockedOut)}
          onInspectSquad={inspectSquad}
        />

        <BottomCenterDeck
          snapshot={snapshot}
          selectedSquad={selectedSquad}
          placement={placement}
          teachTower={!towerBuilt}
          showTrayTip={isDay && snapshot.day === 1 && snapshot.berryCardMode && !trayTipDismissed}
          onDismissTrayTip={dismissTrayTip}
          onSelectCard={uid => {
            if (uid) dismissIntro();
            onSelectCard(uid);
          }}
          onSelectSquad={onSelectSquad}
          onReroll={onReroll}
          onOfferFeast={onOfferFeast}
          onRepairAll={onRepairAll}
          onUpgradeBuilding={onUpgradeBuilding}
          onRepairTile={onRepairTile}
          onClearTileSelection={onClearTileSelection}
          onTriggerAbility={onTriggerAbility}
          onRingDuskBell={onRingDuskBell}
          canUndo={canUndo}
          onUndo={onUndo}
          onMoveBuilding={onMoveBuilding}
          onToggleReserve={onToggleReserve}
        />

        {!selectedCard && !snapshot.selectedTilePos && <FieldNote
          placement={placement}
          selectedSquad={selectedSquad}
          isArmedAbility={Boolean(selectedSquad && snapshot.armedAbilitySquadId === selectedSquad.id)}
          hasHealingCreek={snapshot.activeBoons.includes('river_current')}
          contestedStrongholdsEnabled={snapshot.contestedStrongholdsEnabled}
          hoveredTileInfo={snapshot.hoveredTileInfo}
          hoveredLandmark={hoveredLandmark}
          hoveredPostForecast={hoveredPostForecast}
          onDismissHover={onDismissHover}
        />}
      </div>

      <CursorPlacementTag boardRef={boardRef} feedback={placement} />
    </div>
  );
};
