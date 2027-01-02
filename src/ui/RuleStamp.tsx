import React from 'react';
import { BRAMBLE_DAMAGE, CLIMB_REACH, EMBER_BURN, GLOWROOT, HIGH_REACH, type Modifier, type Relic, type TerrainMix } from '../game/rules';
import { RUN_MOLE_SURFACE_TILES } from '../game/constants';
import type { BossEnemyKind, RunRaiderKind } from '../game/types';

export function ModifierGlyph({ kind }: { kind: Modifier }) {
  if (kind === 'bees') {
    return (
      <svg className="hud-chip-glyph" width="16" height="16" viewBox="0 0 18 18" aria-hidden="true">
        <ellipse cx="9" cy="10" rx="5.2" ry="3.8" fill="none" stroke="currentColor" strokeWidth="1.5" />
        <path d="M5 9.2 H13 M5.4 11.4 H12.6" stroke="currentColor" strokeWidth="1.2" />
        <path d="M7.2 6.4 C5.5 3.6 3.6 4.4 4.8 6.8 M10.8 6.4 C12.5 3.6 14.4 4.4 13.2 6.8" fill="none" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
      </svg>
    );
  }
  if (kind === 'thorn') {
    return (
      <svg className="hud-chip-glyph" width="16" height="16" viewBox="0 0 18 18" aria-hidden="true">
        <path d="M2.5 13 Q6.5 5 10.5 12 Q13.5 6 16 11" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
        <path d="M6.5 7.5 L5.2 4 M11 9 L12.5 5.2" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
      </svg>
    );
  }
  return (
    <svg className="hud-chip-glyph" width="16" height="16" viewBox="0 0 18 18" aria-hidden="true">
      <path d="M2 14 H7 V8 H16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M4 11.5 L7 8.5 H12.5" fill="none" stroke="currentColor" strokeWidth="1.2" strokeDasharray="2 1.8" />
    </svg>
  );
}

export function GroundStamp({ mix }: { mix: TerrainMix }) {
  return (
    <svg className="rule-stamp" viewBox="0 0 136 42" width="136" height="42" aria-hidden="true">
      {mix === 'cliff' ? (
        <>
          <path d="M10 32 H44 V16 H84 V32" className="rs-ledge-fill" />
          <path d="M10 32 H44 V16 H84" className="rs-ledge" fill="none" />
          <path d="M56 16 V8 L64 3 L72 8 V16" className="rs-straw-fill rs-ink-stroke" />
          <rect x="92" y="11" width="34" height="20" rx="5" className="rs-badge-moss" />
          <text x="109" y="25" textAnchor="middle" className="rs-badge-text-light">+{HIGH_REACH}</text>
        </>
      ) : (
        <>
          <rect x="12" y="10" width="70" height="22" rx="5" className="rs-bramble-bg" />
          <path d="M18 25 Q29 12 43 23 Q57 12 72 24" className="rs-moss-stroke" fill="none" strokeWidth="2.1" />
          <circle cx="33" cy="23" r="2" className="rs-rust-fill" />
          <circle cx="58" cy="22" r="2" className="rs-rust-fill" />
          <rect x="92" y="11" width="34" height="20" rx="5" className="rs-badge-rust" />
          <text x="109" y="25" textAnchor="middle" className="rs-badge-text-light">−{BRAMBLE_DAMAGE}</text>
        </>
      )}
    </svg>
  );
}

export function BossStamp({ kind }: { kind: BossEnemyKind }) {
  if (kind === 'pale_stag') {
    return (
      <svg className="rule-stamp" viewBox="0 0 136 42" width="136" height="42" aria-hidden="true">
        {/* Left: adjacent lantern gets snuffed */}
        <g transform="translate(4, 10)">
          <rect x="0" y="6" width="20" height="14" rx="2.5" className="rs-path" />
          <line x1="4" y1="13" x2="16" y2="13" className="rs-dash" />
          <rect x="22" y="6" width="20" height="14" rx="2.5" className="rs-tile-dim" />
          <path d="M29 17 L32 10 L35 17 Z" className="rs-ink-stroke" fill="none" />
          <line x1="32" y1="8" x2="32" y2="10" className="rs-ink-stroke" />
          <path d="M28 8 L36 16 M36 8 L28 16" className="rs-rust-stroke" strokeWidth="1.8" />
          <text x="21" y="30" textAnchor="middle" className="rs-caption">next to</text>
        </g>

        {/* Arrow between examples */}
        <path d="M51 22 H64 M60 18 L64 22 L60 26" className="rs-ink-stroke" fill="none" strokeWidth="1.5" />

        {/* Right: lantern 2 tiles away stays lit */}
        <g transform="translate(69, 10)">
          <rect x="0" y="6" width="20" height="14" rx="2.5" className="rs-path" />
          <line x1="4" y1="13" x2="16" y2="13" className="rs-dash" />
          <rect x="22" y="6" width="16" height="14" rx="2.5" className="rs-tile-gap" />
          <circle cx="30" cy="13" r="1.4" className="rs-ink-fill" opacity="0.55" />
          <rect x="40" y="6" width="22" height="14" rx="2.5" className="rs-tile-lit" />
          <path d="M47 17 L50 10 L53 17 Z" className="rs-straw-fill rs-ink-stroke" />
          <circle cx="50" cy="12" r="2.2" className="rs-flame" />
          <path d="M55 7.5 L57.2 10 L61 5.5" className="rs-moss-stroke" fill="none" strokeWidth="1.9" />
          <text x="31" y="30" textAnchor="middle" className="rs-caption">2 away</text>
        </g>
      </svg>
    );
  }

  return (
    <svg className="rule-stamp" viewBox="0 0 136 42" width="136" height="42" aria-hidden="true">
      {/* Path end */}
      <rect x="6" y="12" width="26" height="16" rx="3" className="rs-path" />
      <text x="19" y="37" textAnchor="middle" className="rs-caption">path end</text>

      {/* Straight dashed route straight to Fire */}
      <line x1="34" y1="20" x2="96" y2="20" className="rs-brute-line" />
      <path d="M90 15 L98 20 L90 25" className="rs-rust-stroke" fill="none" strokeWidth="1.9" />

      {/* Crushed tower silhouette tilted along route */}
      <g transform="translate(65, 19) rotate(24)">
        <rect x="-6" y="-5" width="12" height="10" rx="1.2" className="rs-slate-fill" opacity="0.5" />
        <path d="M-8 -5 L0 -12 L8 -5 Z" className="rs-slate-fill" opacity="0.6" />
        <line x1="-10" y1="5" x2="10" y2="5" className="rs-rust-stroke" strokeWidth="1.4" />
      </g>
      <text x="66" y="37" textAnchor="middle" className="rs-caption">flattens</text>

      {/* Hearth Fire */}
      <g transform="translate(115, 20)">
        <circle cx="0" cy="1" r="10" className="rs-tile-lit" />
        <path d="M-4.5 6 C-5 1 -2 -3 0 -7 C2 -3 5 1 4.5 6 C2 8.5 -2 8.5 -4.5 6 Z" className="rs-flame" />
        <path d="M-2 5.5 C-2 2.5 -0.8 0.5 0 -1.8 C0.8 0.5 2 2.5 2 5.5 Z" className="rs-paper-fill" />
      </g>
      <text x="115" y="37" textAnchor="middle" className="rs-caption">fire</text>
    </svg>
  );
}

export function ModifierStamp({ kind }: { kind: Modifier }) {
  if (kind === 'bees') {
    return (
      <svg className="rule-stamp" viewBox="0 0 136 42" width="136" height="42" aria-hidden="true">
        {/* Hive silhouette */}
        <g transform="translate(22, 21)">
          <ellipse cx="0" cy="-6" rx="8" ry="4" className="rs-straw-fill rs-ink-stroke" />
          <ellipse cx="0" cy="-1" rx="10" ry="4.5" className="rs-straw-fill rs-ink-stroke" />
          <ellipse cx="0" cy="4.5" rx="9" ry="4.2" className="rs-straw-fill rs-ink-stroke" />
          <circle cx="0" cy="4.5" r="2.2" className="rs-ink-fill" />
        </g>

        <line x1="42" y1="9" x2="42" y2="33" className="rs-rule-line" />

        {/* Dark row: ok */}
        <g transform="translate(50, 5)">
          <circle cx="7" cy="8" r="5" className="rs-slate-fill" />
          <text x="17" y="11.5" className="rs-label">dark</text>
          <path d="M62 8 L66 12 L74 3.5" className="rs-moss-stroke" fill="none" strokeWidth="2.1" />
        </g>

        {/* Lit row: no */}
        <g transform="translate(50, 23)">
          <circle cx="7" cy="8" r="3.4" className="rs-flame" />
          <path d="M7 1.5 V3 M7 13 V14.5 M0.5 8 H2 M12 8 H13.5 M2.6 3.6 L3.7 4.7 M10.3 11.3 L11.4 12.4 M11.4 3.6 L10.3 4.7 M3.7 11.3 L2.6 12.4" className="rs-straw-stroke" strokeWidth="1.2" />
          <text x="17" y="11.5" className="rs-label">lit</text>
          <path d="M63 3.5 L72 12.5 M72 3.5 L63 12.5" className="rs-rust-stroke" strokeWidth="2.1" />
        </g>
      </svg>
    );
  }

  if (kind === 'thorn') {
    return (
      <svg className="rule-stamp" viewBox="0 0 136 42" width="136" height="42" aria-hidden="true">
        {/* Lifted path tile */}
        <g transform="translate(10, 12)">
          <rect x="0" y="6" width="26" height="14" rx="2.5" className="rs-path-dashed" />
          <path d="M13 10 V0 M8.5 4.5 L13 0 L17.5 4.5" className="rs-ink-stroke" fill="none" strokeWidth="1.7" />
          <text x="13" y="28" textAnchor="middle" className="rs-caption">lift tile</text>
        </g>

        <path d="M46 21 H64 M59.5 16.5 L64 21 L59.5 25.5" className="rs-ink-stroke" fill="none" strokeWidth="1.7" />

        {/* Bramble patch */}
        <g transform="translate(74, 8)">
          <rect x="0" y="6" width="50" height="18" rx="4" className="rs-bramble-bg" />
          <path d="M6 19 Q14 8 24 17 Q33 8 43 18" className="rs-moss-stroke" fill="none" strokeWidth="2" />
          <path d="M12 12 L9 8 M20 13 L22 8 M31 12 L29 8 M39 14 L42 9" className="rs-ink-stroke" strokeWidth="1.3" />
          <circle cx="15" cy="17" r="1.8" className="rs-rust-fill" />
          <circle cx="34" cy="16" r="1.8" className="rs-rust-fill" />
          <text x="25" y="32" textAnchor="middle" className="rs-caption">bramble −{BRAMBLE_DAMAGE}</text>
        </g>
      </svg>
    );
  }

  return (
    <svg className="rule-stamp" viewBox="0 0 136 42" width="136" height="42" aria-hidden="true">
      {/* Low ground to stepped ledge */}
      <path d="M8 31 H48 V17 H94" className="rs-ledge" fill="none" />
      <path d="M48 17 V31 H94" className="rs-ledge-fill" />
      {/* Climbing path line */}
      <path d="M12 27 H40 L52 13 H88" className="rs-dash-strong" fill="none" />
      <path d="M83 9 L89 13 L83 17" className="rs-ink-stroke" fill="none" strokeWidth="1.6" />
      <text x="26" y="39" textAnchor="middle" className="rs-caption">path climbs</text>
      <rect x="98" y="10" width="30" height="20" rx="5" className="rs-badge-moss" />
      <text x="113" y="24" textAnchor="middle" className="rs-badge-text-light">+{CLIMB_REACH}</text>
    </svg>
  );
}

export function RelicStamp({ kind }: { kind: Relic }) {
  if (kind === 'ember') {
    return (
      <svg className="rule-stamp" viewBox="0 0 136 42" width="136" height="42" aria-hidden="true">
        {/* Three lit path tiles with ember sparks */}
        <g transform="translate(8, 13)">
          <rect x="0" y="0" width="18" height="16" rx="2.5" className="rs-tile-lit" />
          <rect x="21" y="0" width="18" height="16" rx="2.5" className="rs-tile-lit" />
          <rect x="42" y="0" width="18" height="16" rx="2.5" className="rs-tile-lit" />
          <circle cx="9" cy="8" r="2.6" className="rs-flame" />
          <circle cx="30" cy="8" r="2.6" className="rs-flame" />
          <circle cx="51" cy="8" r="2.6" className="rs-flame" />
          <text x="30" y="25" textAnchor="middle" className="rs-caption">lit path</text>
        </g>

        <path d="M74 21 H88 M84 17 L88 21 L84 25" className="rs-ink-stroke" fill="none" strokeWidth="1.7" />

        <rect x="93" y="11" width="35" height="20" rx="5" className="rs-badge-rust" />
        <text x="110.5" y="25" textAnchor="middle" className="rs-badge-text-light">−{EMBER_BURN}</text>
      </svg>
    );
  }

  return (
    <svg className="rule-stamp" viewBox="0 0 136 42" width="136" height="42" aria-hidden="true">
      {/* Short path badge */}
      <g transform="translate(8, 7)">
        <path d="M4 17 H20 Q28 17 28 10 Q28 4 38 4 H56" className="rs-dash-strong" fill="none" strokeWidth="2.4" />
        <circle cx="4" cy="17" r="2.5" className="rs-ink-fill" />
        <circle cx="56" cy="4" r="2.8" className="rs-flame" />
        <text x="31" y="30" textAnchor="middle" className="rs-label">path ≤{GLOWROOT.path}</text>
      </g>

      <path d="M73 21 H87 M83 17 L87 21 L83 25" className="rs-ink-stroke" fill="none" strokeWidth="1.7" />

      <rect x="92" y="11" width="36" height="20" rx="5" className="rs-badge-moss" />
      <text x="110" y="25" textAnchor="middle" className="rs-badge-text-light">×{GLOWROOT.mult}</text>
    </svg>
  );
}

export function SpecialRaiderStamp({ kind }: { kind: RunRaiderKind }) {
  if (kind === 'mole') {
    return (
      <svg className="rule-stamp" viewBox="0 0 136 42" width="136" height="42" aria-hidden="true">
        {/* Surface line */}
        <line x1="8" y1="22" x2="128" y2="22" className="rs-ground-line" />
        {/* Underground dashed tunnel */}
        <path d="M14 24 C22 36 56 36 64 22" className="rs-dash-strong" fill="none" />
        <text x="38" y="15" textAnchor="middle" className="rs-label">hidden</text>
        {/* Dirt mound where it surfaces */}
        <path d="M53 22 Q64 9 75 22 Z" className="rs-mound" />
        <line x1="64" y1="22" x2="106" y2="22" className="rs-ink-stroke" strokeWidth="2.1" />
        <text x="89" y="15" textAnchor="middle" className="rs-label">{RUN_MOLE_SURFACE_TILES}</text>
        {/* Small fire at the end */}
        <g transform="translate(117, 19)">
          <path d="M-4.5 4.5 C-5 0 -2 -3.5 0 -7 C2 -3.5 5 0 4.5 4.5 C2 6.5 -2 6.5 -4.5 4.5 Z" className="rs-flame" />
        </g>
      </svg>
    );
  }

  return (
    <svg className="rule-stamp" viewBox="0 0 136 42" width="136" height="42" aria-hidden="true">
      {/* Acorn tower silhouette */}
      <g transform="translate(36, 22)">
        <rect x="-8" y="-2" width="16" height="12" rx="2" className="rs-straw-fill rs-ink-stroke" />
        <path d="M-12 -2 L0 -14 L12 -2 Z" className="rs-rust-fill rs-ink-stroke" />
      </g>

      {/* First hit connects, second crossed out */}
      <path d="M54 14 Q65 9 76 14" className="rs-moss-stroke" fill="none" strokeWidth="1.8" />
      <path d="M54 27 Q65 32 76 27" className="rs-dash" fill="none" />
      <path d="M61 24 L69 31 M69 24 L61 31" className="rs-rust-stroke" strokeWidth="1.7" />

      {/* x1 cap tag */}
      <rect x="84" y="11" width="40" height="20" rx="5" className="rs-badge-slate" />
      <text x="104" y="25" textAnchor="middle" className="rs-badge-text-light">×1 hit</text>
    </svg>
  );
}
