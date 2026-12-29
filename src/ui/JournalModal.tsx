import React, { useId, useLayoutEffect, useRef, useState } from 'react';
import {
  ALL_BOON_IDS,
  BELFRY_RANGE,
  BEE_HIVE_RANGE,
  BOON_SPECS,
  ENEMY_SPECS,
  FRONTIER_PALETTE_ORDER,
  LANDMARK_SPECS,
  PACT_SPECS,
  SQUAD_SPECS,
  TILE_SPECS,
} from '../game/constants';
import type { BoonId, EnemyKind, HudSnapshot, LandmarkKind, LandmarkNode, SquadSpecies } from '../game/types';
import { getWaveRoutes } from '../game/waves';
import { BoonCardEffects, KeywordGlossaryStrip, TILE_CARD_COPY, TileCardEffects } from './cardCopy';
import {
  BoonIcon,
  CrowIcon,
  JournalIcon,
  LandmarkIcon,
  SquadPortrait,
  StagIcon,
  StoatIcon,
  TileCardArt,
  WeaselIcon,
} from './icons';

export interface JournalModalProps {
  isOpen: boolean;
  focusEnemy?: EnemyKind | null;
  onClose: () => void;
  snapshot?: HudSnapshot;
  discoveredIds?: string[];
  activeBoons?: BoonId[];
}

const TABS = [
  { id: 'tonight', label: 'Tonight' },
  { id: 'squads', label: 'Animals' },
  { id: 'raiders', label: 'Raiders' },
  { id: 'tiles', label: 'Cards' },
  { id: 'landmarks', label: 'Landmarks' },
  { id: 'boons', label: 'Charms' },
] as const;

type JournalTab = typeof TABS[number]['id'];

const SQUAD_ORDER: SquadSpecies[] = ['badger', 'hare', 'otter', 'squirrel'];
const ENEMY_ORDER = Object.keys(ENEMY_SPECS) as EnemyKind[];
const LANDMARK_ORDER = Object.keys(LANDMARK_SPECS) as LandmarkKind[];

const TARGET_NAMES = {
  hearth: 'the Hearth',
  lantern: 'lantern posts',
  berry: 'berry patches',
};

const ENEMY_ICONS = {
  weasel: WeaselIcon,
  stoat: StoatIcon,
  crow: CrowIcon,
  stoat_boss: StoatIcon,
  briarback_boss: StagIcon,
};

type WaveRoute = ReturnType<typeof getWaveRoutes>[number];

function firstTargets(routes: WaveRoute[]): string {
  return Array.from(new Set(routes.map(route => TARGET_NAMES[route.priority]))).join(' or ');
}

function Tonight({ snapshot, wavePlan, routes, onInspectEnemy, onInspectLandmarks }: {
  snapshot: HudSnapshot;
  wavePlan: HudSnapshot['wavePlan'];
  routes: WaveRoute[];
  onInspectEnemy: (kind: EnemyKind) => void;
  onInspectLandmarks: () => void;
}) {
  const { landmarks, illuminationGoal, illuminationStreak, endlessMode, activePacts } = snapshot;
  const darkLandmarks = landmarks.filter(landmark => !landmark.isLit);

  return (
    <div className="hl-fg-page hl-fg-tonight">
      <section>
        <h3 className="hl-fg-section-title">{wavePlan.nightTitle ?? `Night ${wavePlan.day}`}</h3>
        {(wavePlan.weather === 'fog' || activePacts.includes('deep_fog')) && (
          <p className="hl-fg-desc">Fog shrinks the reach of your lights.</p>
        )}
        {wavePlan.weather === 'murmuration' && <p className="hl-fg-desc">Crows fly faster tonight.</p>}
        {activePacts.includes('night_swarm') && (
          <p className="hl-fg-desc">Raiders have more health with {PACT_SPECS.night_swarm.name}.</p>
        )}
        {routes.length > 0 && (
          <ul className="hl-fg-threats" aria-label="First targets">
            {ENEMY_ORDER.filter(kind => routes.some(route => route.kind === kind)).map(kind => (
              <li key={kind}>
                <button type="button" className="hl-fg-link" onClick={() => onInspectEnemy(kind)}>
                  {ENEMY_SPECS[kind].name}
                </button>
                <span>First target: {firstTargets(routes.filter(route => route.kind === kind))}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
      {landmarks.length > 0 && (
        <section className="hl-fg-objective">
          {!endlessMode && (
            <p className="hl-fg-desc">
              Have every landmark lit at dawn for {illuminationGoal} {illuminationGoal === 1 ? 'night' : 'nights in a row'} to win.
              {illuminationStreak > 0 && ` ${illuminationStreak} of ${illuminationGoal} dawns complete.`}
            </p>
          )}
          {darkLandmarks.length > 0 && (
            <p className="hl-fg-desc">
              {!endlessMode && illuminationStreak > 0 ? 'Streak at risk. ' : ''}
              Still dark: {darkLandmarks.map(landmark => landmark.name).join(', ')}.
            </p>
          )}
          <button type="button" className="hl-fg-link" onClick={onInspectLandmarks}>Landmarks on this map</button>
        </section>
      )}
    </div>
  );
}

function LandmarkEntry({ id, landmark, seen }: {
  id: LandmarkKind;
  landmark?: LandmarkNode;
  seen: boolean;
}) {
  const spec = LANDMARK_SPECS[id];
  return (
    <article className={`hl-fg-entry${seen ? '' : ' is-unseen'}`}>
      <div className="hl-fg-entry-icon hl-fg-icon-circle" aria-hidden="true">
        {seen ? <LandmarkIcon landmarkId={id} size={26} /> : <span className="hl-fg-silhouette">?</span>}
      </div>
      <div className="hl-fg-entry-content">
        <div className="hl-fg-entry-head">
          <h3>{seen ? (landmark?.name ?? spec.name) : 'Unknown landmark'}</h3>
          {landmark && <span className={`hl-fg-badge${landmark.isLit ? ' is-active' : ''}`}>{landmark.isLit ? 'Lit' : 'Dark'}</span>}
        </div>
        <p className={seen ? 'hl-fg-desc' : 'hl-fg-unseen'}>
          {seen ? (landmark?.description ?? spec.description) : 'Discover on another map.'}
        </p>
      </div>
    </article>
  );
}

function OpenJournal({
  focusEnemy = null,
  onClose,
  snapshot,
  discoveredIds = snapshot?.discoveredIds ?? [],
  activeBoons = snapshot?.activeBoons ?? [],
}: Omit<JournalModalProps, 'isOpen'>) {
  const wavePlan = snapshot?.phase === 'DAWN_PHASE' ? snapshot.nextWave
    : snapshot?.phase === 'DAY_PHASE' || snapshot?.phase === 'NIGHT_PHASE' ? snapshot.wavePlan
    : undefined;
  const hasTonight = Boolean(wavePlan);
  const tabs = hasTonight ? TABS : TABS.filter(section => section.id !== 'tonight');
  const [tab, setTab] = useState<JournalTab>(focusEnemy ? 'raiders' : hasTonight ? 'tonight' : 'squads');
  const selectedTab = tab === 'tonight' && !hasTonight ? 'squads' : tab;
  const [highlightedEnemy, setHighlightedEnemy] = useState<EnemyKind | null>(focusEnemy);
  const id = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const pendingFocus = useRef<EnemyKind | 'panel' | null>(null);
  const routes = wavePlan ? getWaveRoutes(wavePlan, snapshot?.hearthPos) : [];
  const isDiscovered = (entryId: string) => discoveredIds.includes(entryId);

  useLayoutEffect(() => {
    const previousFocus = document.activeElement;
    closeRef.current?.focus();
    return () => {
      if (previousFocus instanceof HTMLElement && previousFocus.isConnected) previousFocus.focus();
    };
  }, []);

  useLayoutEffect(() => {
    if (!focusEnemy) return;
    pendingFocus.current = focusEnemy;
    setHighlightedEnemy(focusEnemy);
    setTab('raiders');
  }, [focusEnemy]);

  useLayoutEffect(() => {
    if (highlightedEnemy && pendingFocus.current === highlightedEnemy && selectedTab === 'raiders') {
      const heading = dialogRef.current?.querySelector<HTMLElement>(`[data-enemy-kind="${highlightedEnemy}"] h3`);
      if (!heading) return;
      pendingFocus.current = null;
      heading.focus();
    } else if (pendingFocus.current === 'panel') {
      pendingFocus.current = null;
      document.getElementById(`${id}-panel-${selectedTab}`)?.focus();
    }
  }, [focusEnemy, highlightedEnemy, id, selectedTab]);

  const onDialogKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      onClose();
      return;
    }
    if (event.key !== 'Tab') return;
    const focusable = Array.from(event.currentTarget.querySelectorAll<HTMLElement>(
      'button:not([disabled]):not([tabindex="-1"]), [tabindex="0"]',
    )).filter(node => !node.closest('[hidden]'));
    const first = focusable[0];
    const last = focusable.at(-1);
    const wrap = event.shiftKey ? document.activeElement === first : document.activeElement === last;
    if (wrap) {
      event.preventDefault();
      (event.shiftKey ? last : first)?.focus();
    }
  };

  function onTabKeyDown(event: React.KeyboardEvent<HTMLButtonElement>, currentIndex: number) {
    let nextIndex: number;
    switch (event.key) {
      case 'ArrowLeft': nextIndex = (currentIndex + tabs.length - 1) % tabs.length; break;
      case 'ArrowRight': nextIndex = (currentIndex + 1) % tabs.length; break;
      case 'Home': nextIndex = 0; break;
      case 'End': nextIndex = tabs.length - 1; break;
      default: return;
    }
    event.preventDefault();
    event.stopPropagation();
    const nextTab = tabs[nextIndex].id;
    setTab(nextTab);
    document.getElementById(`${id}-tab-${nextTab}`)?.focus();
  }

  const panelContent: Record<JournalTab, () => React.ReactNode> = {
    tonight: () => snapshot && wavePlan && (
      <Tonight
        snapshot={snapshot}
        wavePlan={wavePlan}
        routes={routes}
        onInspectEnemy={kind => {
          pendingFocus.current = kind;
          setHighlightedEnemy(kind);
          setTab('raiders');
        }}
        onInspectLandmarks={() => {
          pendingFocus.current = 'panel';
          setTab('landmarks');
        }}
      />
    ),
    squads: () => (
      <div className="hl-fg-grid">
        {SQUAD_ORDER.map(species => {
          const spec = SQUAD_SPECS[species];
          const seen = isDiscovered(species) || snapshot?.squads.some(squad => squad.species === species)
            || species === 'badger' || species === 'hare';
          return (
            <article key={species} className={`hl-fg-entry${seen ? '' : ' is-unseen'}`}>
              <div className="hl-fg-entry-icon" aria-hidden="true">
                {seen ? <SquadPortrait species={species} size={50} /> : <span className="hl-fg-silhouette">?</span>}
              </div>
              <div className="hl-fg-entry-content">
                <div className="hl-fg-entry-head">
                  <h3>{seen ? spec.name : 'Unknown animal'}</h3>
                  {seen && <span className="hl-fg-badge">{spec.role}</span>}
                </div>
                {seen && (
                  <>
                    <p className="hl-fg-desc">{spec.trait}</p>
                    <p className="hl-fg-desc"><strong>{spec.abilityName}.</strong> {spec.abilityDesc.replaceAll(/\bdmg\b/g, 'damage')}</p>
                    <p className="hl-fg-meta hl-tnum">Base HP {spec.hp} · Attack {spec.damage}</p>
                  </>
                )}
              </div>
            </article>
          );
        })}
      </div>
    ),
    raiders: () => (
      <div className="hl-fg-grid">
        {ENEMY_ORDER.map(kind => {
          const spec = ENEMY_SPECS[kind];
          const isBoss = kind === 'stoat_boss' || kind === 'briarback_boss';
          const currentRoutes = routes.filter(route => route.kind === kind);
          const seen = isDiscovered(kind) || kind === highlightedEnemy || currentRoutes.length > 0;
          const EnemyIcon = ENEMY_ICONS[kind];
          return (
            <article
              key={kind}
              data-enemy-kind={kind}
              className={`hl-fg-entry${kind === highlightedEnemy ? ' is-forecast-focus' : ''}${seen && isBoss ? ' is-boss' : ''}${seen ? '' : ' is-unseen'}`}
            >
              <div className="hl-fg-entry-icon hl-fg-icon-circle" aria-hidden="true">
                {seen ? <EnemyIcon size={26} /> : <span className="hl-fg-silhouette">?</span>}
              </div>
              <div className="hl-fg-entry-content">
                <div className="hl-fg-entry-head">
                  <h3 tabIndex={-1}>{seen ? spec.name : 'Unknown raider'}</h3>
                  {seen && <span className="hl-fg-badge">{isBoss ? 'Boss' : spec.isFlying ? 'Flying' : 'Ground'}</span>}
                </div>
                {seen && (
                  <>
                    <p className="hl-fg-desc">Usually targets {TARGET_NAMES[spec.priority]}.</p>
                    {currentRoutes.length > 0 && <p className="hl-fg-desc">Tonight targets {firstTargets(currentRoutes)} first.</p>}
                    <p className="hl-fg-meta hl-tnum">Base HP {spec.hp} · Attack {spec.damage} · Hearth damage {spec.hearthDamage}</p>
                  </>
                )}
              </div>
            </article>
          );
        })}
      </div>
    ),
    tiles: () => (
      <div className="hl-fg-page">
        <div className="hl-fg-grid">
          {FRONTIER_PALETTE_ORDER.map(tileId => {
            const spec = TILE_SPECS[tileId];
            const range = tileId === 'bee_hive' ? BEE_HIVE_RANGE : tileId === 'squirrel_belfry' ? BELFRY_RANGE : null;
            return (
              <article key={tileId} className="hl-fg-entry">
                <div className="hl-fg-entry-icon">
                  <TileCardArt tileId={tileId} size={50} />
                </div>
                <div className="hl-fg-entry-content">
                  <div className="hl-fg-entry-head">
                    <h3>{spec.name}</h3>
                    <span className={`hl-tile-type hl-tile-type--${TILE_CARD_COPY[tileId].typeClass}`}>
                      {TILE_CARD_COPY[tileId].typeLabel}
                    </span>
                  </div>
                  <p className="hl-fg-desc"><TileCardEffects tileId={tileId} className="hl-fg-tile-effects" /></p>
                  <p className="hl-fg-meta hl-tnum">
                    {range !== null && `Base range ${range} tiles · `}
                    {tileId === 'lantern_post' && `Light reach ${spec.baseLightRadius} tiles · `}
                    HP {spec.maxHp}
                  </p>
                </div>
              </article>
            );
          })}
        </div>
        <section>
          <h3 className="hl-fg-section-title">Light and terrain</h3>
          <KeywordGlossaryStrip />
        </section>
      </div>
    ),
    landmarks: () => (
      <div className="hl-fg-page">
        {snapshot && <p className="hl-fg-desc">Light a landmark to activate its benefit.</p>}
        <div className="hl-fg-grid">
          {snapshot
            ? snapshot.landmarks.map(landmark => (
              <LandmarkEntry key={landmark.landmarkId} id={landmark.landmarkId} landmark={landmark} seen />
            ))
            : LANDMARK_ORDER.map(landmarkId => (
              <LandmarkEntry key={landmarkId} id={landmarkId} seen={isDiscovered(landmarkId)} />
            ))}
        </div>
      </div>
    ),
    boons: () => (
      <div className="hl-fg-grid">
        {ALL_BOON_IDS.map(boonId => {
          const spec = BOON_SPECS[boonId];
          const owned = activeBoons.includes(boonId);
          const seen = owned || isDiscovered(boonId);
          return (
            <article key={boonId} className={`hl-fg-entry${owned ? ' is-owned' : ''}${seen ? '' : ' is-unseen'}`}>
              <div className="hl-fg-entry-icon hl-fg-icon-circle" aria-hidden="true">
                {seen ? <BoonIcon boonId={boonId} size={24} /> : <span className="hl-fg-silhouette">?</span>}
              </div>
              <div className="hl-fg-entry-content">
                <div className="hl-fg-entry-head">
                  <h3>{seen ? spec.name : 'Unknown charm'}</h3>
                  {owned && <span className="hl-fg-badge is-active">Active</span>}
                </div>
                {seen && <p className="hl-fg-desc"><BoonCardEffects boonId={boonId} /></p>}
              </div>
            </article>
          );
        })}
      </div>
    ),
  };

  return (
    <div
      className="hl-journal-backdrop"
      onClick={event => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${id}-title`}
        className="parchment-panel hl-field-guide"
        onKeyDown={onDialogKeyDown}
      >
        <div className="hl-fg-header">
          <div className="hl-fg-heading">
            <JournalIcon size={24} />
            <h2 id={`${id}-title`} className="hl-fg-title">Field Guide</h2>
          </div>
          <button type="button" ref={closeRef} className="storybook-btn hl-icon-btn hl-fg-close"
            onClick={onClose} aria-label="Close Field Guide">
            <span aria-hidden="true">×</span>
          </button>
        </div>
        <div className="hl-fg-tabs" role="tablist" aria-label="Field Guide sections">
          {tabs.map((section, index) => {
            const active = section.id === selectedTab;
            return (
              <button
                key={section.id}
                id={`${id}-tab-${section.id}`}
                type="button"
                role="tab"
                aria-selected={active}
                aria-controls={`${id}-panel-${section.id}`}
                tabIndex={active ? 0 : -1}
                className={`hl-fg-tab${active ? ' is-active' : ''}`}
                onClick={() => setTab(section.id)}
                onKeyDown={event => onTabKeyDown(event, index)}
              >
                {section.label}
              </button>
            );
          })}
        </div>
        {tabs.map(section => (
          <div
            key={section.id}
            id={`${id}-panel-${section.id}`}
            className="hl-fg-body"
            role="tabpanel"
            aria-labelledby={`${id}-tab-${section.id}`}
            tabIndex={selectedTab === section.id ? 0 : -1}
            hidden={selectedTab !== section.id}
          >
            {selectedTab === section.id && panelContent[section.id]()}
          </div>
        ))}
      </div>
    </div>
  );
}

export const JournalModal: React.FC<JournalModalProps> = ({ isOpen, ...props }) =>
  isOpen ? <OpenJournal {...props} /> : null;
