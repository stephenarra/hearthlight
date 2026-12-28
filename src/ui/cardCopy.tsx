import React from 'react';
import type { BoonId, CardTileKind, CharterId } from '../game/types';

export type KeywordTone = 'light' | 'nature' | 'water' | 'dmg' | 'num';

export interface CopyToken {
  text: string;
  tone?: KeywordTone;
  bold?: boolean;
}

export interface TileCardCopySpec {
  typeLabel: string;
  typeClass: 'path' | 'light' | 'tower' | 'harvest' | 'defense';
  /** Short 1-2 word label shown directly on narrow mobile cards. */
  mobileTag: string;
  /** What you get right away (plain kid-friendly language). */
  benefit: CopyToken[];
  /** Where to put it / placement decision. */
  tip: CopyToken[];
}

export const TILE_CARD_COPY: Record<CardTileKind, TileCardCopySpec> = {
  cobble_path: {
    typeLabel: 'Path',
    typeClass: 'path',
    mobileTag: 'Bridge',
    benefit: [
      { text: 'Team runs ' },
      { text: 'faster', tone: 'nature', bold: true },
    ],
    tip: [
      { text: 'Creek → ' },
      { text: 'Bridge', tone: 'water', bold: true },
      { text: ' · Steers foes' },
    ],
  },
  lantern_post: {
    typeLabel: 'Light',
    typeClass: 'light',
    mobileTag: 'Light',
    benefit: [
      { text: 'Powers ' },
      { text: 'towers & goals', tone: 'light', bold: true },
    ],
    tip: [
      { text: 'From Hearth · Fixes ' },
      { text: 'Out', tone: 'dmg', bold: true },
    ],
  },
  squirrel_belfry: {
    typeLabel: 'Tower',
    typeClass: 'tower',
    mobileTag: 'Shoots',
    benefit: [
      { text: 'Shoots ' },
      { text: 'ground & air', tone: 'dmg', bold: true },
    ],
    tip: [
      { text: 'Needs ' },
      { text: 'Light', tone: 'light', bold: true },
      { text: ' · +by Hearth' },
    ],
  },
  berry_patch: {
    typeLabel: 'Berries',
    typeClass: 'harvest',
    mobileTag: '+Berries',
    benefit: [
      { text: '+2 berries', tone: 'nature', bold: true },
      { text: ' every morning' },
    ],
    tip: [
      { text: '+1', tone: 'light', bold: true },
      { text: ' in Light · ' },
      { text: '+1', tone: 'water', bold: true },
      { text: ' by Creek' },
    ],
  },
  bee_hive: {
    typeLabel: 'Swarm',
    typeClass: 'tower',
    mobileTag: 'Anti-Air',
    benefit: [
      { text: 'Extra sting vs. ' },
      { text: 'Crows', tone: 'dmg', bold: true },
    ],
    tip: [
      { text: 'Needs ' },
      { text: 'Light', tone: 'light', bold: true },
      { text: ' · ' },
      { text: '2×', tone: 'nature', bold: true },
      { text: ' by Berry' },
    ],
  },
};

function renderTokens(tokens: CopyToken[]): React.ReactNode {
  return tokens.map((tok, ti) => {
    if (!tok.tone && !tok.bold) return <React.Fragment key={ti}>{tok.text}</React.Fragment>;
    return (
      <strong
        key={ti}
        className={tok.tone ? `hl-kw hl-kw--${tok.tone}` : 'hl-kw'}
      >
        {tok.text}
      </strong>
    );
  });
}

export const TileCardEffects: React.FC<{ tileId: CardTileKind; className?: string }> = ({
  tileId,
  className,
}) => {
  const spec = TILE_CARD_COPY[tileId];
  return (
    <span className={className ? `hl-tile-effects ${className}` : 'hl-tile-effects'}>
      <span className="hl-tile-line hl-tile-benefit">{renderTokens(spec.benefit)}</span>
      <span className="hl-tile-line hl-tile-tip">{renderTokens(spec.tip)}</span>
    </span>
  );
};

export const BOON_CARD_COPY: Record<BoonId, CopyToken[][]> = {
  braided_wick: [
    [
      { text: 'Lanterns take ' },
      { text: 'less damage', tone: 'nature', bold: true },
    ],
    [
      { text: 'Survive 1st knockout at ' },
      { text: '1 HP', tone: 'dmg', bold: true },
    ],
  ],
  stained_glass: [
    [
      { text: 'Light lines reach ' },
      { text: 'much farther', tone: 'light', bold: true },
    ],
    [
      { text: 'Lanterns are ' },
      { text: 'easier to break', tone: 'dmg', bold: true },
    ],
  ],
  briar_apiaries: [
    [
      { text: 'Lit', tone: 'light', bold: true },
      { text: ' Berry Patches send bees' },
    ],
    [
      { text: 'to chase nearby ' },
      { text: 'Crows', tone: 'dmg', bold: true },
    ],
  ],
  river_current: [
    [
      { text: 'Otters are ' },
      { text: 'faster & stronger', tone: 'water', bold: true },
    ],
    [
      { text: '+15% HP', tone: 'nature', bold: true },
      { text: ' · Heal fast in ' },
      { text: 'Creek', tone: 'water', bold: true },
    ],
  ],
  twin_bellringers: [
    [
      { text: 'Towers & Oak shoot ' },
      { text: '2 acorns', tone: 'dmg', bold: true },
    ],
    [
      { text: 'inside Hare ' },
      { text: 'Light', tone: 'light', bold: true },
    ],
  ],
  hearth_embers: [
    [
      { text: 'Hearth zaps ' },
      { text: 'nearby foes', tone: 'dmg', bold: true },
    ],
    [
      { text: '& fixes nearby tiles' },
    ],
  ],
  crows_tithe: [
    [
      { text: 'Every ' },
      { text: 'Crow', tone: 'dmg', bold: true },
      { text: ' you stop' },
    ],
    [
      { text: 'gives ' },
      { text: '+2 berries', tone: 'nature', bold: true },
    ],
  ],
  gilded_feast: [
    [
      { text: 'Feast goal is ' },
      { text: '15 lower', tone: 'nature', bold: true },
    ],
    [
      { text: '+2 berries', tone: 'light', bold: true },
      { text: ' each morning after' },
    ],
  ],
  long_ember: [
    [
      { text: 'Fixes & relights cost ' },
      { text: '1 berry', tone: 'nature', bold: true },
    ],
    [
      { text: 'Lanterns are ' },
      { text: 'tougher (+40%)', tone: 'light', bold: true },
    ],
  ],
  wayfarers_bell: [
    [
      { text: 'Animal powers recharge' },
    ],
    [
      { text: '25% faster', tone: 'water', bold: true },
    ],
  ],
  starlit_spire: [
    [
      { text: 'Each ' },
      { text: 'Lit', tone: 'light', bold: true },
      { text: ' Landmark gives' },
    ],
    [
      { text: '+2 berries', tone: 'nature', bold: true },
      { text: ' every morning' },
    ],
  ],
};

export const BoonCardEffects: React.FC<{ boonId: BoonId; className?: string }> = ({
  boonId,
  className,
}) => {
  const lines = BOON_CARD_COPY[boonId];
  return (
    <span className={className ? `hl-boon-effects ${className}` : 'hl-boon-effects'}>
      {lines.map((line, li) => (
        <span key={li} className="hl-boon-line">
          {renderTokens(line)}
        </span>
      ))}
    </span>
  );
};

export const KEYWORD_GLOSSARY: Array<{ term: string; tone: KeywordTone; def: string }> = [
  { term: 'Light / Lit', tone: 'light', def: 'Connected to the Hearth by a light line.' },
  { term: 'Out', tone: 'dmg', def: "Lantern went dark! Relight it with a Lantern card or Hares' dash." },
  { term: 'Bridge', tone: 'water', def: 'Put a Stone Path on a Creek to cross it.' },
  { term: 'Creek', tone: 'water', def: 'Boosts nearby Berry Patches (+1) and heals River Friends Otters.' },
  { term: 'Landmark', tone: 'light', def: 'Special map spots that give big bonuses when Lit.' },
];

export const KeywordGlossaryStrip: React.FC = () => (
  <div className="hl-keyword-glossary" aria-label="Keyword glossary">
    {KEYWORD_GLOSSARY.map((item) => (
      <div key={item.term} className="hl-glossary-chip">
        <strong className={`hl-kw hl-kw--${item.tone}`}>{item.term}</strong>
        <span>{item.def}</span>
      </div>
    ))}
  </div>
);

export const CHARTER_CARD_COPY: Record<CharterId, { frameClass: string; lines: CopyToken[][] }> = {
  hearthwardens: {
    frameClass: 'tower',
    lines: [
      [
        { text: 'Fixes & relights cost ' },
        { text: '1 berry', tone: 'nature', bold: true },
      ],
      [
        { text: 'Lanterns are ' },
        { text: 'tougher (+40%)', tone: 'light', bold: true },
      ],
    ],
  },
  riverfolk: {
    frameClass: 'river',
    lines: [
      [
        { text: 'Otters: ' },
        { text: 'faster, tougher & stronger', tone: 'water', bold: true },
      ],
      [
        { text: 'Heal fast in the ' },
        { text: 'Creek', tone: 'water', bold: true },
      ],
    ],
  },
  foragers: {
    frameClass: 'defense',
    lines: [
      [
        { text: 'Feast goal ' },
        { text: '−15 berries', tone: 'nature', bold: true },
      ],
      [
        { text: '+2 berries', tone: 'light', bold: true },
        { text: ' each morning after' },
      ],
    ],
  },
  lampliters: {
    frameClass: 'light',
    lines: [
      [
        { text: 'Light lines reach ' },
        { text: 'much farther', tone: 'light', bold: true },
      ],
      [
        { text: 'Lanterns are ' },
        { text: 'easier to break', tone: 'dmg', bold: true },
      ],
    ],
  },
};

export const CharterCardEffects: React.FC<{ charterId: CharterId; className?: string }> = ({
  charterId,
  className,
}) => {
  const lines = CHARTER_CARD_COPY[charterId].lines;
  return (
    <span className={className ? `hl-tile-effects ${className}` : 'hl-tile-effects'}>
      {lines.map((line, li) => (
        <span key={li} className="hl-tile-line">
          {renderTokens(line)}
        </span>
      ))}
    </span>
  );
};
