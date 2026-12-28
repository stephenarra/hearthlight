import React, { useEffect, useRef, useState } from 'react';
import {
  ALL_BOON_IDS,
  BOON_SPECS,
  ENEMY_SPECS,
  LANDMARK_SPECS,
  SQUAD_SPECS,
  TILE_SPECS,
} from '../game/constants';
import type { BoonId, CardTileKind, EnemyKind, LandmarkKind, SquadSpecies } from '../game/types';
import { BoonCardEffects, KeywordGlossaryStrip, TILE_CARD_COPY, TileCardEffects } from './cardCopy';
import {
  BoonIcon,
  BossCrownIcon,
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
  discoveredIds: string[];
  activeBoons: BoonId[];
}

type JournalTab = 'squads' | 'raiders' | 'tiles' | 'landmarks' | 'boons';

const SQUAD_ORDER: SquadSpecies[] = ['badger', 'hare', 'otter', 'squirrel'];
const ENEMY_ORDER: EnemyKind[] = ['weasel', 'stoat', 'crow', 'stoat_boss', 'briarback_boss'];
const TILE_CARD_ORDER: CardTileKind[] = [
  'cobble_path',
  'lantern_post',
  'squirrel_belfry',
  'berry_patch',
  'bee_hive',
];
const LANDMARK_ORDER: LandmarkKind[] = [
  'abandoned_watermill',
  'ancient_hollow_oak',
  'wild_blackberry_thicket',
  'sunken_bell_shrine',
  'old_apiary',
];

const PRIORITY_LABELS: Record<'hearth' | 'lantern' | 'berry', string> = {
  hearth: 'Central Hearth',
  lantern: 'Lantern Posts',
  berry: 'Berry Patches',
};

function formatMoveSpeed(speed: number): string {
  if (speed >= 2.1) return 'Swift';
  if (speed >= 1.6) return 'Brisk';
  if (speed >= 1.35) return 'Steady';
  return 'Sturdy';
}

const SYNERGY_ENTRIES = [
  {
    id: 'irrigated_berry',
    name: 'Wet Berry Patch',
    tag: '+1 Berry · Creek',
    rule: 'Put a Berry Patch next to a Creek or Bridge for +1 extra berry every morning.',
    accent: '#578275',
  },
  {
    id: 'high_watch_belfry',
    name: 'High Tower',
    tag: '+Reach',
    rule: 'Put an Acorn Tower near the Hearth or Hollow Oak so it shoots farther.',
    accent: '#D47D44',
  },
  {
    id: 'lantern_chain',
    name: 'Landmark Link',
    tag: 'Lights It Up',
    rule: 'Put a Lantern Post near an unlit Landmark to power it up.',
    accent: '#D99B3C',
  },
  {
    id: 'berry_beehive',
    name: 'Berry Beehive',
    tag: '2× Bees',
    rule: 'Put a Beehive next to a Berry Patch for two stings. Corners count too!',
    accent: '#C98B2E',
  },
];

function renderEnemyGlyph(kind: EnemyKind, size = 28) {
  if (kind === 'weasel') return <WeaselIcon size={size} />;
  if (kind === 'stoat') return <StoatIcon size={size} />;
  if (kind === 'crow') return <CrowIcon size={size} />;
  if (kind === 'stoat_boss') return <StoatIcon size={size} />;
  return <StagIcon size={size} />;
}

export const JournalModal: React.FC<JournalModalProps> = ({
  isOpen,
  focusEnemy = null,
  onClose,
  discoveredIds,
  activeBoons,
}) => {
  const [tab, setTab] = useState<JournalTab>('squads');
  const dialogRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (isOpen && focusEnemy) setTab('raiders');
  }, [isOpen, focusEnemy]);

  useEffect(() => {
    if (!isOpen || !focusEnemy || tab !== 'raiders') return;
    dialogRef.current?.querySelector(`[data-enemy-kind="${focusEnemy}"]`)
      ?.scrollIntoView({ block: 'nearest' });
  }, [isOpen, focusEnemy, tab]);

  useEffect(() => {
    if (!isOpen) return;
    const node = dialogRef.current;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
        return;
      }
      if (e.key !== 'Tab' || !node) return;
      const focusable = Array.from(
        node.querySelectorAll<HTMLElement>(
          'button:not([disabled]), [href], input:not([disabled]), [tabindex]:not([tabindex="-1"])',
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
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const isDiscovered = (id: string) => discoveredIds.includes(id);

  const totalEntries =
    SQUAD_ORDER.length +
    ENEMY_ORDER.length +
    LANDMARK_ORDER.length +
    ALL_BOON_IDS.length;
  const discoveredCount =
    SQUAD_ORDER.filter((s) => isDiscovered(s) || s === 'badger' || s === 'hare').length +
    ENEMY_ORDER.filter((e) => isDiscovered(e)).length +
    LANDMARK_ORDER.filter((l) => isDiscovered(l)).length +
    ALL_BOON_IDS.filter((b) => activeBoons.includes(b) || isDiscovered(b)).length;

  const tabs: { id: JournalTab; label: string }[] = [
    { id: 'squads', label: 'Animals' },
    { id: 'raiders', label: 'Raiders' },
    { id: 'tiles', label: 'Cards' },
    { id: 'landmarks', label: 'Landmarks' },
    { id: 'boons', label: 'Charms' },
  ];

  return (
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-label="The Unfaded Wood Field Guide"
      className="hl-journal-backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="parchment-panel hl-field-guide">
        {/* Book Header */}
        <div className="hl-fg-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <span
              className="hl-journal-btn"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                width: 38,
                height: 38,
                flexShrink: 0,
              }}
              aria-hidden="true"
            >
              <JournalIcon size={22} />
            </span>
            <div>
              <h2 className="hl-fg-title">Field Guide</h2>
              <span className="hl-fg-sub hl-tnum">
                {discoveredCount} of {totalEntries} discovered
                <span className="hl-only-pointer" style={{ opacity: 0.7 }}> · J to toggle</span>
              </span>
            </div>
          </div>

          <button
            type="button"
            className="storybook-btn hl-icon-btn"
            onClick={onClose}
            aria-label="Close Field Guide"
            autoFocus
            style={{ fontSize: 16 }}
          >
            ✕
          </button>
        </div>

        {/* Tabs */}
        <div className="hl-fg-tabs" role="tablist" aria-label="Field guide sections">
          {tabs.map((t) => {
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={active}
                className={`hl-fg-tab${active ? ' is-active' : ''}`}
                onClick={() => setTab(t.id)}
              >
                {t.label}
              </button>
            );
          })}
        </div>

        {/* Scrollable Parchment Page Body */}
        <div className="hl-fg-body" role="tabpanel">
          {tab === 'squads' && (
            <div className="hl-fg-grid">
              {SQUAD_ORDER.map((species) => {
                const spec = SQUAD_SPECS[species];
                const seen = isDiscovered(species) || species === 'badger' || species === 'hare';
                return (
                  <article key={species} className={`hl-fg-entry${seen ? '' : ' is-unseen'}`}>
                    <div className="hl-fg-entry-icon">
                      {seen ? (
                        <SquadPortrait species={species} size={50} />
                      ) : (
                        <div className="hl-fg-silhouette">?</div>
                      )}
                    </div>
                    <div className="hl-fg-entry-content">
                      <div className="hl-fg-entry-head">
                        <h3>{seen ? spec.name : 'Unknown Kin'}</h3>
                        <span className="hl-fg-badge">{seen ? spec.role : 'Unseen'}</span>
                      </div>
                      {seen ? (
                        <>
                          <p className="hl-fg-desc">{spec.trait}</p>
                          <p className="hl-fg-desc" style={{ marginTop: 2 }}>
                            <strong>{spec.abilityName}:</strong> {spec.abilityDesc}
                          </p>
                          <p className="hl-fg-meta hl-tnum">
                            HP {spec.hp} · Attack {spec.damage} · {formatMoveSpeed(spec.moveSpeed)}
                          </p>
                        </>
                      ) : (
                        <p className="hl-fg-unseen">Unseen in the wilds</p>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}

          {tab === 'raiders' && (
            <div className="hl-fg-grid">
              {ENEMY_ORDER.map((kind) => {
                const spec = ENEMY_SPECS[kind];
                const isBoss = kind === 'stoat_boss' || kind === 'briarback_boss';
                const seen = isDiscovered(kind) || kind === focusEnemy;
                return (
                  <article
                    key={kind}
                    data-enemy-kind={kind}
                    className={`hl-fg-entry${kind === focusEnemy ? ' is-forecast-focus' : ''}${isBoss ? ' is-boss' : ''}${seen ? '' : ' is-unseen'}`}
                  >
                    <div className="hl-fg-entry-icon hl-fg-icon-circle">
                      {seen ? (
                        renderEnemyGlyph(kind, isBoss ? 28 : 26)
                      ) : (
                        <div className="hl-fg-silhouette">?</div>
                      )}
                    </div>
                    <div className="hl-fg-entry-content">
                      <div className="hl-fg-entry-head">
                        <h3>{seen ? spec.name : isBoss ? 'Ancient Threat' : 'Unseen Raider'}</h3>
                        {isBoss && (
                          <span className="hl-fg-badge is-boss">
                            <BossCrownIcon size={11} /> Boss
                          </span>
                        )}
                      </div>
                      {seen ? (
                        <>
                          <p className="hl-fg-desc">
                            Targets: <strong>{PRIORITY_LABELS[spec.priority]}</strong>
                            {spec.isFlying ? ' · Flying' : ' · Ground'}
                          </p>
                          <p className="hl-fg-meta hl-tnum">
                            HP {spec.hp} · Attack {spec.damage} · Hearth −{spec.hearthDamage}
                          </p>
                        </>
                      ) : (
                        <p className="hl-fg-unseen">Unseen in the wilds</p>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}

          {tab === 'tiles' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div className="hl-fg-grid">
                {TILE_CARD_ORDER.map((tileId) => {
                  const spec = TILE_SPECS[tileId];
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
                        <p className="hl-fg-desc">
                          <TileCardEffects tileId={tileId} className="hl-fg-tile-effects" />
                        </p>
                        <p className="hl-fg-meta hl-tnum">
                          {spec.baseLightRadius > 0 ? `Light ${spec.baseLightRadius} tiles` : ''}
                          {spec.baseLightRadius > 0 && spec.maxHp > 0 && spec.maxHp < 900 ? ' · ' : ''}
                          {spec.maxHp > 0 && spec.maxHp < 900 ? `HP ${spec.maxHp}` : ''}
                        </p>
                      </div>
                    </article>
                  );
                })}
              </div>
              <div>
                <h3 className="hl-fg-section-title">Card Combos</h3>
                <div className="hl-fg-grid">
                  {SYNERGY_ENTRIES.map((syn) => (
                    <article key={syn.id} className="hl-fg-entry">
                      <div className="hl-fg-entry-content">
                        <div className="hl-fg-entry-head">
                          <h3>{syn.name}</h3>
                          <span
                            className="hl-fg-badge"
                            style={{ background: syn.accent, color: '#FFFDF7' }}
                          >
                            {syn.tag}
                          </span>
                        </div>
                        <p className="hl-fg-desc">{syn.rule}</p>
                      </div>
                    </article>
                  ))}
                </div>
              </div>
              <div>
                <h3 className="hl-fg-section-title">Word Guide</h3>
                <KeywordGlossaryStrip />
              </div>
            </div>
          )}

          {tab === 'landmarks' && (
            <div className="hl-fg-grid">
              {LANDMARK_ORDER.map((id) => {
                const spec = LANDMARK_SPECS[id];
                const seen = isDiscovered(id);
                return (
                  <article key={id} className={`hl-fg-entry${seen ? '' : ' is-unseen'}`}>
                    <div className="hl-fg-entry-icon hl-fg-icon-circle">
                      {seen ? (
                        <LandmarkIcon landmarkId={id} size={26} />
                      ) : (
                        <div className="hl-fg-silhouette">?</div>
                      )}
                    </div>
                    <div className="hl-fg-entry-content">
                      <div className="hl-fg-entry-head">
                        <h3>{seen ? spec.name : 'Unlit Ruin'}</h3>
                        {seen && spec.berryYield > 0 && (
                          <span className="hl-fg-badge">+{spec.berryYield} / Dawn</span>
                        )}
                      </div>
                      {seen ? (
                        <p className="hl-fg-desc">{spec.description}</p>
                      ) : (
                        <p className="hl-fg-unseen">Unseen in the wilds</p>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}

          {tab === 'boons' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div>
                <h3 className="hl-fg-section-title">Lucky Charms</h3>
                <div className="hl-fg-grid">
                  {ALL_BOON_IDS.map((boonId) => {
                    const spec = BOON_SPECS[boonId];
                    const owned = activeBoons.includes(boonId);
                    const seen = owned || isDiscovered(boonId);
                    return (
                      <article
                        key={boonId}
                        className={`hl-fg-entry${owned ? ' is-owned' : ''}${seen ? '' : ' is-unseen'}`}
                      >
                        <div
                          className="hl-fg-entry-icon hl-fg-icon-circle"
                          style={{
                            borderColor: seen ? spec.accent : undefined,
                          }}
                        >
                          {seen ? (
                            <BoonIcon boonId={boonId} size={24} />
                          ) : (
                            <div className="hl-fg-silhouette">?</div>
                          )}
                        </div>
                        <div className="hl-fg-entry-content">
                          <div className="hl-fg-entry-head">
                            <h3>{seen ? spec.name : 'Locked Charm'}</h3>
                            {owned && <span className="hl-fg-badge is-active">Active</span>}
                          </div>
                          {seen ? (
                            <>
                              <p className="hl-fg-tagline" style={{ color: spec.accent }}>
                                {spec.tagline}
                              </p>
                              <p className="hl-fg-desc">
                                <BoonCardEffects boonId={boonId} className="hl-fg-boon-effects" />
                              </p>
                            </>
                          ) : (
                            <p className="hl-fg-unseen">Unseen in the wilds</p>
                          )}
                        </div>
                      </article>
                    );
                  })}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
