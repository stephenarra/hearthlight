import { ENEMY_GLYPHS } from '../render/enemyGlyphs';
import React from 'react';
import type { CardTileKind, EnemyKind } from '../game/types';

export interface EnemyGlyphProps extends SmallIconProps {
  kind: EnemyKind;
  label?: string;
}

interface AtlasCell {
  src: string;
  atlasW: number;
  atlasH: number;
  x: number;
  y: number;
  w: number;
  h: number;
}

function AtlasCellArt({
  cell,
  size,
  className,
  style,
  label,
}: {
  cell: AtlasCell;
  size: number;
  className?: string;
  style?: React.CSSProperties;
  label?: string;
}) {
  return (
    <svg
      className={className}
      width={size}
      height={size}
      viewBox={`0 0 ${cell.w} ${cell.h}`}
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      style={{ display: 'block', transform: 'none', ...style }}
    >
      <svg width={cell.w} height={cell.h} overflow="hidden">
        <image href={cell.src} x={-cell.x} y={-cell.y} width={cell.atlasW} height={cell.atlasH} />
      </svg>
    </svg>
  );
}

const ENEMY_ART_CELLS: Partial<Record<EnemyKind, AtlasCell>> = {
  weasel: { src: '/art/enemies/enemies.jpg', atlasW: 1344, atlasH: 756, x: 31, y: 54, w: 286, h: 307 },
  stoat: { src: '/art/enemies/enemies.jpg', atlasW: 1344, atlasH: 756, x: 341, y: 66, w: 327, h: 292 },
  crow: { src: '/art/enemies/enemies.jpg', atlasW: 1344, atlasH: 756, x: 685, y: 44, w: 322, h: 308 },
  stoat_boss: { src: '/art/enemies/enemies.jpg', atlasW: 1344, atlasH: 756, x: 1019, y: 45, w: 323, h: 318 },
  briarback_boss: { src: '/art/enemies/enemies.jpg', atlasW: 1344, atlasH: 756, x: 36, y: 387, w: 275, h: 351 },
  crow_boss: { src: '/art/enemies/enemies.jpg', atlasW: 1344, atlasH: 756, x: 341, y: 396, w: 325, h: 337 },
  gale_boss: { src: '/art/enemies/enemies.jpg', atlasW: 1344, atlasH: 756, x: 682, y: 411, w: 321, h: 320 },
  brute_boss: { src: '/art/enemies/enemies.jpg', atlasW: 1344, atlasH: 756, x: 1012, y: 394, w: 321, h: 339 },
};

export const EnemyGlyph: React.FC<EnemyGlyphProps> = ({ kind, size = 28, className, style, label }) => {
  const cell = ENEMY_ART_CELLS[kind];
  const cls = className ? `hud-enemy-glyph ${className}` : 'hud-enemy-glyph';
  const box = { display: 'inline-block', verticalAlign: 'middle', ...style };
  if (cell) return <AtlasCellArt cell={cell} size={size} label={label} className={cls} style={box} />;
  const { viewBox, layers } = ENEMY_GLYPHS[kind];
  return (
    <svg className={cls} width={size} height={size} viewBox={viewBox} style={box}
      role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true}>
      {layers.map((l, i) => <path key={i} d={l.d} fill={l.fill} stroke={l.stroke} strokeWidth={l.strokeWidth} strokeLinejoin="round" />)}
    </svg>
  );
};

export interface TileCardArtProps {
  tileId: CardTileKind;
  size?: number;
  className?: string;
}

const TILE_ART_CELLS: Partial<Record<CardTileKind, AtlasCell>> = {
  path: { src: '/art/tiles/tiles_and_relics.jpg', atlasW: 1248, atlasH: 832, x: 38, y: 56, w: 338, h: 332 },
  lantern: { src: '/art/tiles/tiles_and_relics.jpg', atlasW: 1248, atlasH: 832, x: 473, y: 31, w: 289, h: 367 },
  beehive: { src: '/art/tiles/tiles_and_relics.jpg', atlasW: 1248, atlasH: 832, x: 876, y: 43, w: 324, h: 345 },
};

const TILE_WATERCOLOR_ART: Partial<Record<CardTileKind, string>> = {
  acorn_tower: '/art/tiles/acorn_house.jpg',
  berry_patch: '/art/tiles/berry_patch.jpg',
};

export const TileCardArt: React.FC<TileCardArtProps> = ({ tileId, size = 54, className }) => {
  const artUrl = TILE_WATERCOLOR_ART[tileId];
  const tileCell = TILE_ART_CELLS[tileId];
  const cls = className ? `ui-watercolor-art ${className}` : 'ui-watercolor-art';
  if (tileCell) return <AtlasCellArt cell={tileCell} size={size} className={cls} />;
  return (
    <img
      src={artUrl}
      style={tileId === 'acorn_tower' ? { objectFit: 'contain', transform: 'none' } : undefined}
      alt=""
      width={size}
      height={size}
      aria-hidden="true"
      draggable={false}
      className={cls}
    />
  );
};

interface SmallIconProps {
  size?: number;
  className?: string;
  style?: React.CSSProperties;
}

export const BerryIcon: React.FC<SmallIconProps> = ({ size = 20, className, style }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} style={style} aria-hidden="true">
    <path d="M11.7 9c-2-3.9-5-5-7.4-3 .8 2.9 4.2 4 7.4 3Zm.3.2c1.4-3.8 4-5.2 7.4-3.7-.9 3.3-3.8 4.3-7.4 3.7Z" fill="#869960" stroke="#503528" strokeWidth="1" strokeLinejoin="round" />
    <path d="M12.2 9.8 11.6 3.7M7 6.9l4 1.7m2.2.1 3.9-1.9" stroke="#503528" strokeWidth=".75" strokeLinecap="round" />
    <path d="M4.3 14.2c.2-2.8 2.2-4.8 4.9-4.8 2.6 0 4.8 2.1 4.8 4.7 0 3-2.4 5.4-5 5.3-2.8-.2-5-2.3-4.7-5.2Z" fill="#A44941" stroke="#503528" strokeWidth="1" />
    <path d="M10.6 15.3c.1-2.7 1.9-4.8 4.8-4.8 2.7 0 4.7 2 4.6 4.8-.1 2.9-2.1 5.1-4.7 5.1-2.8 0-4.8-2.2-4.7-5.1Z" fill="#B6554A" stroke="#503528" strokeWidth="1" />
    <path d="M6.3 13.6q.4-1.3 1.9-1.6m4.6 2.8q.3-1.2 1.7-1.7" stroke="#F5CEB4" strokeWidth="1.1" strokeLinecap="round" opacity=".85" />
  </svg>
);

export const BellIcon: React.FC<SmallIconProps> = ({ size = 20, className, style }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} style={style} aria-hidden="true">
    <path d="M3.5 9.5 Q2 12 3.5 14.5 M20.5 9.5 Q22 12 20.5 14.5" stroke="#FFE2A3" strokeWidth="1.6" strokeLinecap="round" opacity="0.85" />
    <path d="M10.5 4.2 C10.5 3.1 13.5 3.1 13.5 4.2 L13.5 5.6 L10.5 5.6 Z" fill="#CDA151" stroke="#503528" strokeWidth="1" />
    <circle cx="12" cy="18.2" r="2.1" fill="#A87442" stroke="#503528" strokeWidth="1" />
    <path d="M12 5.4c-3.8 0-5.5 2.8-5.8 7.4l-1.6 3.7 14.8.2-1.6-3.9c-.3-4.6-2-7.4-5.8-7.4Z" fill="#E6B865" stroke="#503528" strokeWidth="1.1" strokeLinejoin="round" />
    <path d="M8.7 13.4q.2-3.7 1.5-5M6 15.4l12 .1" stroke="#FFF2C4" strokeWidth=".9" strokeLinecap="round" opacity=".85" />
  </svg>
);

export const SoundOnIcon: React.FC<SmallIconProps> = ({ size = 18, className, style }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} style={style} aria-hidden="true">
    <path d="M4.5 9.2 L8.2 9.2 L13.2 5 L13.2 19 L8.2 14.8 L4.5 14.8 Z" fill="#C99749" stroke="#34241B" strokeWidth="1.8" strokeLinejoin="round" />
    <path d="M16.2 9.2 C17.7 10.6 17.7 13.4 16.2 14.8" stroke="#34241B" strokeWidth="1.8" strokeLinecap="round" />
    <path d="M18.8 6.6 C21.5 9.4 21.5 14.6 18.8 17.4" stroke="#34241B" strokeWidth="1.7" strokeLinecap="round" />
  </svg>
);

export const SoundOffIcon: React.FC<SmallIconProps> = ({ size = 18, className, style }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} style={style} aria-hidden="true">
    <path d="M4.5 9.2 L8.2 9.2 L13.2 5 L13.2 19 L8.2 14.8 L4.5 14.8 Z" fill="#B39F88" stroke="#34241B" strokeWidth="1.8" strokeLinejoin="round" />
    <line x1="16" y1="9" x2="21" y2="15" stroke="#C24B4A" strokeWidth="2.2" strokeLinecap="round" />
    <line x1="21" y1="9" x2="16" y2="15" stroke="#C24B4A" strokeWidth="2.2" strokeLinecap="round" />
  </svg>
);

export const JournalIcon: React.FC<SmallIconProps> = ({ size = 18, className, style }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} style={style} aria-hidden="true">
    <path
      d="M5.5 4.2 C5.5 3.3 6.2 2.8 7.2 2.8 L17.6 2.8 C18.6 2.8 19.3 3.5 19.3 4.5 L19.3 19.4 C19.3 20.4 18.6 21.1 17.6 21.1 L7.2 21.1 C6.2 21.1 5.5 20.4 5.5 19.4 Z"
      fill="#F8F2E7"
      stroke="#503528"
      strokeWidth="1.15"
      strokeLinejoin="round"
    />
    <path d="M5.5 4.2 C5.5 3.4 6.1 2.8 7.2 2.8 L9.2 2.8 L9.2 21.1 L7.2 21.1 C6.2 21.1 5.5 20.4 5.5 19.4 Z" fill="#DDC9AD" stroke="#503528" strokeWidth=".85" />
    <path d="M13.5 2.8 L16.2 2.8 L16.2 10.6 L14.85 9.2 L13.5 10.6 Z" fill="#709384" stroke="#503528" strokeWidth=".85" strokeLinejoin="round" />
    <line x1="11" y1="13.5" x2="17" y2="13.5" stroke="#6B5D58" strokeWidth="1.3" strokeLinecap="round" opacity="0.7" />
    <line x1="11" y1="16.5" x2="15.5" y2="16.5" stroke="#6B5D58" strokeWidth="1.3" strokeLinecap="round" opacity="0.55" />
  </svg>
);

export const ResetCameraIcon: React.FC<SmallIconProps> = ({ size = 18, className, style }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} style={style} aria-hidden="true">
    <path
      d="M4.8 12 A7.2 7.2 0 1 1 7.2 17.4"
      stroke="#34241B"
      strokeWidth="2"
      strokeLinecap="round"
    />
    <path d="M4.2 7.4 L4.8 12.2 L9.4 10.6" stroke="#34241B" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    <circle cx="12" cy="12" r="2.2" fill="#E39D3E" stroke="#34241B" strokeWidth="1.3" />
  </svg>
);

export const PauseIcon: React.FC<SmallIconProps> = ({ size = 14, className, style }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} style={style} aria-hidden="true">
    <rect x="6" y="4.5" width="4.4" height="15" rx="1.6" fill="#34241B" />
    <rect x="13.6" y="4.5" width="4.4" height="15" rx="1.6" fill="#34241B" />
  </svg>
);

export const PlayIcon: React.FC<SmallIconProps> = ({ size = 14, className, style }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} style={style} aria-hidden="true">
    <path d="M7.5 5.2 L19 12 L7.5 18.8 Z" fill="#34241B" stroke="#34241B" strokeWidth="1.5" strokeLinejoin="round" />
  </svg>
);

export const CompassDotsIcon: React.FC<SmallIconProps> = ({ size = 18, className, style }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} style={style} aria-hidden="true">
    {/* Hand-inked storybook compass rose */}
    <circle cx="12" cy="12" r="8.8" stroke="#34241B" strokeWidth="1.8" />
    <path d="M12 2.4 V4.8 M12 19.2 V21.6 M2.4 12 H4.8 M19.2 12 H21.6" stroke="#34241B" strokeWidth="1.6" strokeLinecap="round" />
    <path d="M12 5.4 L14.4 12 L12 10.6 L9.6 12 Z" fill="#C96F34" stroke="#34241B" strokeWidth="1.2" strokeLinejoin="round" />
    <path d="M12 18.6 L9.6 12 L12 13.4 L14.4 12 Z" fill="#E8D7B9" stroke="#34241B" strokeWidth="1.2" strokeLinejoin="round" />
    <circle cx="12" cy="12" r="1.4" fill="#34241B" />
  </svg>
);

// The atlas is painted on white paper. Clip the square inside the outer SVG
// so a wide card window can never reveal a neighboring illustration.
// The Fire is cell 15 of the 4×4 atlas.
export const FireIcon: React.FC<SmallIconProps> = ({ size = 20, className = '', style }) => (
  <svg width={size} height={size} viewBox="0 0 1 1" aria-hidden="true"
    className={`painted-spot ${className}`} style={style}>
    <svg width="1" height="1" overflow="hidden">
      <image href="/art/storybook/spots.jpg" width="4" height="4" x={-3} y={-3} />
    </svg>
  </svg>
);
