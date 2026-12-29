import React from 'react';
import { ALL_BOON_IDS, BOON_SPECS, CHARTER_SPECS, SPELL_CARD_IDS, SPELL_CARD_SPECS, TILE_SPECS } from '../game/constants';
import type { BoonId, CardTileKind, CharterId, SpecialCardPillar, SpellCardId } from '../game/types';

export type KeywordTone = 'light' | 'nature' | 'water' | 'dmg' | 'num';

export interface CopyToken {
  text: string;
  tone?: KeywordTone;
  bold?: boolean;
}

export interface TileCardCopySpec {
  typeLabel: string;
  typeClass: 'path' | 'light' | 'tower' | 'harvest' | 'defense';
  benefit: CopyToken[];
  tip: CopyToken[];
}

const needsLight = { text: 'Needs light.', tone: 'light' } as const;

function tileEffects(tileId: CardTileKind, tone: KeywordTone): Pick<TileCardCopySpec, 'benefit' | 'tip'> {
  const [lead, ...details] = TILE_SPECS[tileId].shortDesc.split(/(?<=\.)\s+/);
  const benefit: CopyToken[] = [{ text: lead, tone }];
  const tip: CopyToken[] = [];
  for (const sentence of details) {
    if (sentence === needsLight.text) {
      benefit.push({ text: ' ' }, needsLight);
    } else {
      tip.push({ text: tip.length > 0 ? ` ${sentence}` : sentence });
    }
  }
  return { benefit, tip };
}

export const TILE_CARD_COPY: Record<CardTileKind, TileCardCopySpec> = {
  cobble_path: {
    typeLabel: 'Path',
    typeClass: 'path',
    benefit: [{ text: TILE_SPECS.cobble_path.shortDesc }],
    tip: [],
  },
  lantern_post: {
    typeLabel: 'Light',
    typeClass: 'light',
    ...tileEffects('lantern_post', 'light'),
  },
  squirrel_belfry: {
    typeLabel: 'Attack',
    typeClass: 'tower',
    ...tileEffects('squirrel_belfry', 'dmg'),
  },
  berry_patch: {
    typeLabel: 'Harvest',
    typeClass: 'harvest',
    ...tileEffects('berry_patch', 'nature'),
  },
  bee_hive: {
    typeLabel: 'Attack',
    typeClass: 'tower',
    ...tileEffects('bee_hive', 'dmg'),
  },
};

export interface SpellCardCopySpec {
  typeLabel: 'Spell';
  typeClass: 'spell';
  name: string;
  cost: number;
  pillar: SpecialCardPillar;
  accent: string;
  shortDesc: string;
}

export const SPELL_CARD_COPY: Record<SpellCardId, SpellCardCopySpec> = Object.fromEntries(
  SPELL_CARD_IDS.map((id) => {
    const spec = SPELL_CARD_SPECS[id];
    return [
      id,
      {
        typeLabel: 'Spell',
        typeClass: 'spell',
        name: spec.name,
        cost: spec.cost,
        pillar: spec.pillar,
        accent: spec.accent,
        shortDesc: spec.shortDesc,
      },
    ];
  }),
) as Record<SpellCardId, SpellCardCopySpec>;

function renderTokens(tokens: CopyToken[]): React.ReactNode {
  return tokens.map((tok, ti) => {
    if (!tok.tone && !tok.bold) return <React.Fragment key={ti}>{tok.text}</React.Fragment>;
    return (
      <strong key={ti} className={tok.tone ? `hl-kw hl-kw--${tok.tone}` : 'hl-kw'}>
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
      {spec.tip.length > 0 && <span className="hl-tile-line hl-tile-tip">{renderTokens(spec.tip)}</span>}
    </span>
  );
};

export const BOON_CARD_COPY = Object.fromEntries(
  ALL_BOON_IDS.map(id => [id, [[{ text: BOON_SPECS[id].description }]]]),
) as Record<BoonId, CopyToken[][]>;

export const BoonCardEffects: React.FC<{ boonId: BoonId; className?: string }> = ({
  boonId,
  className,
}) => (
  <span className={className ? `hl-boon-effects ${className}` : 'hl-boon-effects'}>
    {BOON_CARD_COPY[boonId].map((line, li) => (
      <span key={li} className="hl-boon-line">{renderTokens(line)}</span>
    ))}
  </span>
);

export const KEYWORD_GLOSSARY: Array<{ term: string; tone: KeywordTone; def: string }> = [
  { term: 'Connected post', tone: 'light', def: 'A post linked to the Hearth or to another lit post extends the chain.' },
  { term: 'Lit tile', tone: 'light', def: 'A tile in reach of the Hearth, a connected post or temporary Hare light.' },
  { term: 'Hare light', tone: 'light', def: 'Hares carry light as they move. It can power a tower without extending the lantern chain.' },
  { term: 'Dark post', tone: 'dmg', def: 'Use Relight on a snuffed post. Lantern Dash can relight it during battle.' },
  { term: 'Bridge', tone: 'water', def: TILE_SPECS.bridge.shortDesc },
];

export const KeywordGlossaryStrip: React.FC = () => (
  <dl className="hl-keyword-glossary" aria-label="Light and terrain">
    {KEYWORD_GLOSSARY.map((item) => (
      <div key={item.term} className="hl-glossary-chip">
        <dt className={`hl-kw hl-kw--${item.tone}`}>{item.term}</dt>
        <dd>{item.def}</dd>
      </div>
    ))}
  </dl>
);

const CHARTER_FRAME_CLASSES: Record<CharterId, string> = {
  hearthwardens: 'tower',
  riverfolk: 'river',
  foragers: 'defense',
  lampliters: 'light',
};

export const CHARTER_CARD_COPY: Record<CharterId, { frameClass: string; lines: CopyToken[][] }> =
  Object.fromEntries(
    Object.entries(CHARTER_SPECS).map(([id, spec]) => [
      id,
      {
        frameClass: CHARTER_FRAME_CLASSES[spec.id],
        lines: spec.startingBoon ? BOON_CARD_COPY[spec.startingBoon] : [[{ text: spec.description }]],
      },
    ]),
  ) as Record<CharterId, { frameClass: string; lines: CopyToken[][] }>;

export const CharterCardEffects: React.FC<{ charterId: CharterId; className?: string }> = ({
  charterId,
  className,
}) => (
  <span className={className ? `hl-tile-effects ${className}` : 'hl-tile-effects'}>
    {CHARTER_CARD_COPY[charterId].lines.map((line, li) => (
      <span key={li} className="hl-tile-line">{renderTokens(line)}</span>
    ))}
  </span>
);
