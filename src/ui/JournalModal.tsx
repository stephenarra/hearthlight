import React, { useEffect, useRef, useState } from 'react';
import {
  ALL_BOON_IDS,
  BOON_SPECS,
  ENEMY_SPECS,
  LANDMARK_SPECS,
  SQUAD_SPECS,
} from '../game/constants';
import type { BoonId, EnemyKind, LandmarkKind, SquadSpecies } from '../game/types';
import {
  BoonIcon,
  BossCrownIcon,
  CrowIcon,
  JournalIcon,
  LandmarkIcon,
  SquadPortrait,
  StoatIcon,
  WeaselIcon,
} from './icons';

export interface JournalModalProps {
  isOpen: boolean;
  onClose: () => void;
  discoveredIds: string[];
  activeBoons: BoonId[];
}

type JournalTab = 'squads' | 'raiders' | 'landmarks' | 'boons';

const SQUAD_ORDER: SquadSpecies[] = ['badger', 'hare', 'otter', 'squirrel'];
const ENEMY_ORDER: EnemyKind[] = ['weasel', 'stoat', 'crow', 'stoat_boss', 'briarback_boss'];
const LANDMARK_ORDER: LandmarkKind[] = [
  'abandoned_watermill',
  'ancient_hollow_oak',
  'wild_blackberry_thicket',
  'sunken_bell_shrine',
  'old_apiary',
];

const SYNERGY_ENTRIES = [
  {
    id: 'irrigated_berry',
    name: 'Irrigated Patch',
    tag: '+1 Berry / Dawn',
    rule: 'Place a Berry Patch adjacent to a Creek tile.',
    accent: '#578275',
  },
  {
    id: 'choke_bramble',
    name: 'Choke Bramble',
    tag: '50% Slow',
    rule: 'Place a Bramble Hedge adjacent to a Bridge or Cobble Path.',
    accent: '#7E9A54',
  },
  {
    id: 'high_watch_belfry',
    name: 'High Watch',
    tag: '+0.5 Range',
    rule: 'Place a Squirrel Belfry on elevated ground.',
    accent: '#D47D44',
  },
  {
    id: 'lantern_chain',
    name: 'Landmark Link',
    tag: 'Instant Activation',
    rule: 'Place a Lantern Post within tether range of a dormant Landmark.',
    accent: '#D99B3C',
  },
];

function renderEnemyGlyph(kind: EnemyKind, size = 28) {
  if (kind === 'weasel') return <WeaselIcon size={size} />;
  if (kind === 'stoat') return <StoatIcon size={size} />;
  if (kind === 'crow') return <CrowIcon size={size} />;
  if (kind === 'stoat_boss') return <StoatIcon size={size} />;
  return <BossCrownIcon size={size} />;
}

export const JournalModal: React.FC<JournalModalProps> = ({
  isOpen,
  onClose,
  discoveredIds,
  activeBoons,
}) => {
  const [tab, setTab] = useState<JournalTab>('squads');
  const dialogRef = useRef<HTMLDivElement | null>(null);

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

  const tabs: { id: JournalTab; label: string }[] = [
    { id: 'squads', label: 'Squads' },
    { id: 'raiders', label: 'Raiders' },
    { id: 'landmarks', label: 'Landmarks' },
    { id: 'boons', label: 'Boons & Synergies' },
  ];

  return (
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-label="Hearthlight Field Guide"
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
              <h2 className="hl-fg-title">Field Guide &amp; Almanac</h2>
              <span className="hl-fg-sub">
                {discoveredIds.length} entries recorded in ink
              </span>
            </div>
          </div>

          <button
            type="button"
            className="storybook-btn hl-icon-btn"
            onClick={onClose}
            aria-label="Close Field Guide"
            autoFocus
            style={{ width: 34, height: 34, fontSize: 15, borderRadius: '50%' }}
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
                        <SquadPortrait species={species} size={46} />
                      ) : (
                        <div className="hl-fg-silhouette">?</div>
                      )}
                    </div>
                    <div className="hl-fg-entry-content">
                      <div className="hl-fg-entry-head">
                        <h3>{seen ? spec.name : 'Unknown Kin'}</h3>
                        <span className="hl-fg-badge">{spec.role}</span>
                      </div>
                      {seen ? (
                        <>
                          <p className="hl-fg-desc">{spec.trait}</p>
                          <p className="hl-fg-meta">
                            HP {spec.hp} · DMG {spec.damage} · SPD {spec.moveSpeed} · Ability:{' '}
                            <strong>{spec.abilityName}</strong>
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
                const seen = isDiscovered(kind);
                return (
                  <article
                    key={kind}
                    className={`hl-fg-entry${isBoss ? ' is-boss' : ''}${seen ? '' : ' is-unseen'}`}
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
                            <BossCrownIcon size={11} /> BOSS
                          </span>
                        )}
                      </div>
                      {seen ? (
                        <>
                          <p className="hl-fg-desc">
                            Priority: <strong>{spec.priority}</strong>
                            {spec.isFlying ? ' · Flying' : ' · Ground'}
                          </p>
                          <p className="hl-fg-meta">
                            HP {spec.hp} · DMG {spec.damage} · Hearth Hit {spec.hearthDamage}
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
                        <h3>{seen ? spec.name : 'Dormant Ruin'}</h3>
                        {seen && spec.berryYield > 0 && (
                          <span className="hl-fg-badge">+{spec.berryYield} / day</span>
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
                <h3 className="hl-fg-section-title">Hearthlight Boons</h3>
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
                            <h3>{seen ? spec.name : 'Sealed Boon'}</h3>
                            {owned && <span className="hl-fg-badge is-active">ACTIVE</span>}
                          </div>
                          {seen ? (
                            <>
                              <p className="hl-fg-tagline" style={{ color: spec.accent }}>
                                {spec.tagline}
                              </p>
                              <p className="hl-fg-desc">{spec.description}</p>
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

              <div>
                <h3 className="hl-fg-section-title">Tile Adjacency Synergies</h3>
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
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
