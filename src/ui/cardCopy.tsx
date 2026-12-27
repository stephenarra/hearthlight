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
  lines: CopyToken[][];
}

export const TILE_CARD_COPY: Record<CardTileKind, TileCardCopySpec> = {
  cobble_path: {
    typeLabel: 'Path',
    typeClass: 'path',
    lines: [
      [
        { text: '1st/day ' },
        { text: 'free', tone: 'nature', bold: true },
        { text: '.' },
      ],
      [
        { text: 'Creek', tone: 'water', bold: true },
        { text: ' → ' },
        { text: 'Bridge', tone: 'water', bold: true },
        { text: '.' },
      ],
    ],
  },
  lantern_post: {
    typeLabel: 'Light',
    typeClass: 'light',
    lines: [
      [
        { text: 'Light', tone: 'light', bold: true },
        { text: ' radius ' },
        { text: '2.5', tone: 'num', bold: true },
        { text: '.' },
      ],
      [
        { text: 'Relight ' },
        { text: 'Snuffed', tone: 'dmg', bold: true },
        { text: '.' },
      ],
    ],
  },
  squirrel_belfry: {
    typeLabel: 'Tower',
    typeClass: 'tower',
    lines: [
      [
        { text: '21', tone: 'dmg', bold: true },
        { text: ' dmg · ' },
        { text: '2.5', tone: 'num', bold: true },
        { text: ' rng.' },
      ],
      [
        { text: 'Needs ' },
        { text: 'Light', tone: 'light', bold: true },
        { text: '.' },
      ],
    ],
  },
  berry_patch: {
    typeLabel: 'Harvest',
    typeClass: 'harvest',
    lines: [
      [
        { text: '+2', tone: 'nature', bold: true },
        { text: ' at ' },
        { text: 'Dawn', tone: 'light', bold: true },
        { text: '.' },
      ],
      [
        { text: '+1', tone: 'nature', bold: true },
        { text: ' if ' },
        { text: 'Lit', tone: 'light', bold: true },
        { text: ' & safe.' },
      ],
    ],
  },
  bramble_hedge: {
    typeLabel: 'Defense',
    typeClass: 'defense',
    lines: [
      [
        { text: 'Slow', tone: 'nature', bold: true },
        { text: ' ' },
        { text: '35%', tone: 'num', bold: true },
        { text: ' · ' },
        { text: '4', tone: 'dmg', bold: true },
        { text: ' dmg/s' },
      ],
      [
        { text: '50%', tone: 'water', bold: true },
        { text: ' by ' },
        { text: 'Bridge', tone: 'water', bold: true },
        { text: '.' },
      ],
    ],
  },
  hearth_brazier: {
    typeLabel: 'Light',
    typeClass: 'light',
    lines: [
      [
        { text: 'Heals ' },
        { text: '+5 HP/s', tone: 'nature', bold: true },
        { text: ' · ' },
        { text: 'Light', tone: 'light', bold: true },
        { text: ' 1.6.' },
      ],
      [
        { text: 'Towers nearby ' },
        { text: '+25%', tone: 'num', bold: true },
        { text: ' rate.' },
      ],
    ],
  },
  bee_hive: {
    typeLabel: 'Tower',
    typeClass: 'tower',
    lines: [
      [
        { text: '16', tone: 'dmg', bold: true },
        { text: ' dmg · ' },
        { text: '×1.5', tone: 'light', bold: true },
        { text: ' vs. ' },
        { text: 'Crows', tone: 'dmg', bold: true },
        { text: '.' },
      ],
      [
        { text: '×2 bees by ' },
        { text: 'Berry Patch', tone: 'nature', bold: true },
        { text: '.' },
      ],
    ],
  },
};

export const TileCardEffects: React.FC<{ tileId: CardTileKind; className?: string }> = ({
  tileId,
  className,
}) => {
  const spec = TILE_CARD_COPY[tileId];
  return (
    <span className={className ? `hl-tile-effects ${className}` : 'hl-tile-effects'}>
      {spec.lines.map((line, li) => (
        <span key={li} className="hl-tile-line">
          {line.map((tok, ti) => {
            if (!tok.tone && !tok.bold) return <React.Fragment key={ti}>{tok.text}</React.Fragment>;
            return (
              <strong
                key={ti}
                className={tok.tone ? `hl-kw hl-kw--${tok.tone}` : 'hl-kw'}
              >
                {tok.text}
              </strong>
            );
          })}
        </span>
      ))}
    </span>
  );
};

export const BOON_CARD_COPY: Record<BoonId, CopyToken[][]> = {
  braided_wick: [
    [
      { text: 'Lanterns survive ' },
      { text: '1', tone: 'num', bold: true },
      { text: ' lethal hit/night' },
    ],
    [
      { text: 'at ' },
      { text: '1 HP', tone: 'dmg', bold: true },
      { text: ' with a flash.' },
    ],
  ],
  stained_glass: [
    [
      { text: 'Light line reach ' },
      { text: '2.5', tone: 'num', bold: true },
      { text: ' → ' },
      { text: '3.2', tone: 'light', bold: true },
      { text: ' tiles.' },
    ],
  ],
  briar_apiaries: [
    [
      { text: 'Lit', tone: 'light', bold: true },
      { text: ' Berry Patches send bees' },
    ],
    [
      { text: 'to sting nearby ' },
      { text: 'Crows', tone: 'dmg', bold: true },
      { text: '.' },
    ],
  ],
  river_current: [
    [
      { text: 'Otters heal ' },
      { text: '+9 HP/s', tone: 'nature', bold: true },
    ],
    [
      { text: 'while in ' },
      { text: 'Creek', tone: 'water', bold: true },
      { text: ' tiles.' },
    ],
  ],
  twin_bellringers: [
    [
      { text: 'Towers & Oak fire ' },
      { text: '2', tone: 'dmg', bold: true },
      { text: ' acorns' },
    ],
    [
      { text: 'in Hare ' },
      { text: 'Light', tone: 'light', bold: true },
      { text: ' aura.' },
    ],
  ],
  hearth_embers: [
    [
      { text: 'Hearth pulses ' },
      { text: 'dmg', tone: 'dmg', bold: true },
      { text: ' to raiders' },
    ],
    [
      { text: '& heals nearby tiles.' },
    ],
  ],
  briar_blood: [
    [
      { text: 'Hedges: ' },
      { text: '2×', tone: 'dmg', bold: true },
      { text: ' dmg & ' },
      { text: '50% Slow', tone: 'nature', bold: true },
      { text: '.' },
    ],
    [
      { text: 'Rerolls cost ' },
      { text: '+1', tone: 'dmg', bold: true },
      { text: ' Berry.' },
    ],
  ],
  crows_tithe: [
    [
      { text: 'Defeating a ' },
      { text: 'Crow', tone: 'dmg', bold: true },
      { text: ' gives ' },
      { text: '+2', tone: 'nature', bold: true },
      { text: ' Berries.' },
    ],
  ],
  gilded_feast: [
    [
      { text: 'Goal needs ' },
      { text: '-15', tone: 'nature', bold: true },
      { text: ' Berries.' },
    ],
    [
      { text: 'Offerings give ' },
      { text: '+2', tone: 'light', bold: true },
      { text: ' at ' },
      { text: 'Dawn', tone: 'light', bold: true },
      { text: '.' },
    ],
  ],
  long_ember: [
    [
      { text: 'Repairs & relights cost ' },
      { text: '1', tone: 'nature', bold: true },
      { text: '.' },
    ],
    [
      { text: 'Lanterns gain ' },
      { text: '+25% HP', tone: 'light', bold: true },
      { text: '.' },
    ],
  ],
  wayfarers_bell: [
    [
      { text: 'Squad abilities recharge ' },
      { text: '25%', tone: 'water', bold: true },
      { text: ' faster.' },
    ],
  ],
  starlit_spire: [
    [
      { text: 'Each ' },
      { text: 'Lit', tone: 'light', bold: true },
      { text: ' Landmark grants ' },
      { text: '+2', tone: 'nature', bold: true },
      { text: ' at ' },
      { text: 'Dawn', tone: 'light', bold: true },
      { text: '.' },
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
          {line.map((tok, ti) => {
            if (!tok.tone && !tok.bold) return <React.Fragment key={ti}>{tok.text}</React.Fragment>;
            return (
              <strong
                key={ti}
                className={tok.tone ? `hl-kw hl-kw--${tok.tone}` : 'hl-kw'}
              >
                {tok.text}
              </strong>
            );
          })}
        </span>
      ))}
    </span>
  );
};

export const KEYWORD_GLOSSARY: Array<{ term: string; tone: KeywordTone; def: string }> = [
  { term: 'Light / Lit', tone: 'light', def: 'Connected to the Hearth by a light line.' },
  { term: 'Snuffed', tone: 'dmg', def: 'Darkened Lantern Post; relight with a card or Hare.' },
  { term: 'Bridge', tone: 'water', def: 'Cobble Path placed onto a Creek tile.' },
  { term: 'Slow', tone: 'nature', def: 'Reduces raider movement speed.' },
  { term: 'Dawn', tone: 'light', def: 'End-of-night harvest, healing & recovery.' },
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
        { text: '1-Berry', tone: 'nature', bold: true },
        { text: ' repairs.' },
      ],
      [
        { text: '+25% HP', tone: 'light', bold: true },
        { text: ' lanterns.' },
      ],
    ],
  },
  riverfolk: {
    frameClass: 'river',
    lines: [
      [
        { text: 'Otters mend in ' },
        { text: 'Creek', tone: 'water', bold: true },
        { text: '.' },
      ],
      [
        { text: 'More ' },
        { text: 'Paths', tone: 'num', bold: true },
        { text: ' & Towers.' },
      ],
    ],
  },
  foragers: {
    frameClass: 'defense',
    lines: [
      [
        { text: '-15', tone: 'nature', bold: true },
        { text: ' Harvest goal.' },
      ],
      [
        { text: 'More ' },
        { text: 'Berries', tone: 'dmg', bold: true },
        { text: ' & Hedges.' },
      ],
    ],
  },
  lampliters: {
    frameClass: 'light',
    lines: [
      [
        { text: 'Tethers ' },
        { text: '3.2', tone: 'light', bold: true },
        { text: ' tiles.' },
      ],
      [
        { text: 'More ' },
        { text: 'Lantern', tone: 'light', bold: true },
        { text: ' cards.' },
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
          {line.map((tok, ti) => {
            if (!tok.tone && !tok.bold) return <React.Fragment key={ti}>{tok.text}</React.Fragment>;
            return (
              <strong
                key={ti}
                className={tok.tone ? `hl-kw hl-kw--${tok.tone}` : 'hl-kw'}
              >
                {tok.text}
              </strong>
            );
          })}
        </span>
      ))}
    </span>
  );
};
