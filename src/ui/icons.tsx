import React from 'react';
import type { CardTileKind, EnemyKind } from '../game/types';

export interface EnemyGlyphProps extends SmallIconProps {
  kind: EnemyKind;
  label?: string;
}

export type PortraitName = 'pale_stag' | 'root_brute' | 'ember' | 'root';
/** A boss or relic in a round frame. Painted on cream paper, so it works by day and night. */
export const Portrait: React.FC<{ name: PortraitName; size: number; label?: string; className?: string }> = ({ name, size, label = '', className = '' }) =>
  <img className={`hud-portrait ${className}`} src={`/art/portraits/${name}.jpg`} width={size} height={size} alt={label} draggable={false} />;

/** Who or what it is, in a picture and a sentence or two. */
export const PortraitNote: React.FC<{ name: PortraitName; title: string; children: React.ReactNode; className?: string }> = ({ name, title, children, className = '' }) =>
  <div className={`portrait-note ${className}`}><Portrait name={name} size={76} /><div><h3>{title}</h3>{children}</div></div>;

export const EnemyGlyph: React.FC<EnemyGlyphProps> = ({ kind, size = 28, className = '', style, label = '' }) => {
  const cls = `hud-enemy-glyph ${className}`;
  if (kind === 'pale_stag' || kind === 'root_brute') return <Portrait name={kind} size={size} label={label} className={cls} />;
  return <img className={cls} src={`/art/enemies/${kind}.jpg`} width={size} height={size} alt={label} draggable={false}
    style={{ display: 'inline-block', verticalAlign: 'middle', ...style }} />;
};

export interface TileCardArtProps {
  tileId: CardTileKind;
  size?: number;
  className?: string;
}

/** Each picture is a square on white paper, made from its definition in docs/models.md. */
export const TileCardArt: React.FC<TileCardArtProps> = ({ tileId, size = 54, className = '' }) =>
  <img className={`ui-watercolor-art ${className}`} src={`/art/tiles/${tileId}.jpg`} width={size} height={size} alt="" aria-hidden="true" draggable={false} />;

interface SmallIconProps {
  size?: number;
  className?: string;
  style?: React.CSSProperties;
}

export const MoonIcon: React.FC<SmallIconProps> = ({ size = 20, className, style }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} style={style} aria-hidden="true">
    <path d="M14.8 3.4 C9 3.1 4.4 7.3 4.5 12.5 C4.6 17.6 9 21.2 13.9 20.6 C16.9 20.2 19.3 18.5 20.5 16 C15.6 17.4 11.3 14.6 11 10.4 C10.8 7.5 12.3 4.9 14.8 3.4 Z" fill="#E6B865" stroke="#503528" strokeWidth="1.2" strokeLinejoin="round" />
    <path d="M7.1 14.6 Q6.3 10.2 9.3 7" stroke="#FFF2C4" strokeWidth="1" strokeLinecap="round" opacity=".85" />
    <path d="M17.8 5.6 L18.4 7.3 L20.1 7.9 L18.4 8.5 L17.8 10.2 L17.2 8.5 L15.5 7.9 L17.2 7.3 Z" fill="#FFE2A3" />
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
    {/* The corners of the whole map round the Fire. Not a turning arrow: that is Undo */}
    <path d="M4 9 V4.2 H9 M15 4.2 H20 V9 M20 15 V19.8 H15 M9 19.8 H4 V15" stroke="#34241B" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    <circle cx="12" cy="12" r="2.6" fill="#E39D3E" stroke="#34241B" strokeWidth="1.3" />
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

export const FireIcon: React.FC<SmallIconProps> = ({ size = 20, className = '', style }) =>
  <img className={`painted-spot ${className}`} src="/art/tiles/fire.jpg" width={size} height={size} style={style} alt="" aria-hidden="true" draggable={false} />;
