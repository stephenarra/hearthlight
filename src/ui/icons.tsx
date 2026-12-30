import React, { useId } from 'react';
import type { ActionId, RelicId, RunRuleId, SpecialId, TonightEffectKind } from '../game/runTypes';
import type { BoonId, CardTileKind, EnemyKind, LandmarkKind, SeasonTheme, SpecialCardId, SpellCardId, SquadSpecies } from '../game/types';

function useSafeId(prefix: string): string {
  const raw = useId();
  return `${prefix}-${raw.replace(/[^a-zA-Z0-9_-]/g, '')}`;
}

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

const ENEMY_ART_CELLS: Record<EnemyKind, AtlasCell> = {
  weasel: { src: '/art/enemies/enemies.jpg', atlasW: 1344, atlasH: 756, x: 31, y: 54, w: 286, h: 307 },
  stoat: { src: '/art/enemies/enemies.jpg', atlasW: 1344, atlasH: 756, x: 341, y: 66, w: 327, h: 292 },
  crow: { src: '/art/enemies/enemies.jpg', atlasW: 1344, atlasH: 756, x: 685, y: 44, w: 322, h: 308 },
  stoat_boss: { src: '/art/enemies/enemies.jpg', atlasW: 1344, atlasH: 756, x: 1019, y: 45, w: 323, h: 318 },
  briarback_boss: { src: '/art/enemies/enemies.jpg', atlasW: 1344, atlasH: 756, x: 36, y: 387, w: 275, h: 351 },
  crow_boss: { src: '/art/enemies/enemies.jpg', atlasW: 1344, atlasH: 756, x: 341, y: 396, w: 325, h: 337 },
  gale_boss: { src: '/art/enemies/enemies.jpg', atlasW: 1344, atlasH: 756, x: 682, y: 411, w: 321, h: 320 },
  brute_boss: { src: '/art/enemies/enemies.jpg', atlasW: 1344, atlasH: 756, x: 1012, y: 394, w: 321, h: 339 },
};

export const EnemyGlyph: React.FC<EnemyGlyphProps> = ({ kind, size = 28, className, style, label }) => (
  <AtlasCellArt
    cell={ENEMY_ART_CELLS[kind]}
    size={size}
    label={label}
    className={className ? `hud-enemy-glyph ${className}` : 'hud-enemy-glyph'}
    style={{ display: 'inline-block', verticalAlign: 'middle', ...style }}
  />
);

export interface KeeperPortraitProps {
  species: SquadSpecies;
  knockedOut?: boolean;
  active?: boolean;
  size?: number;
  className?: string;
}

const KEEPER_WATERCOLOR_ART: Record<SquadSpecies, string> = {
  badger: '/art/keepers/badger.jpg',
  hare: '/art/keepers/hare.jpg',
  otter: '/art/keepers/otter.jpg',
  squirrel: '/art/keepers/squirrel.jpg',
};

export const KeeperPortrait: React.FC<KeeperPortraitProps> = ({
  species,
  knockedOut = false,
  active = false,
  size = 48,
  className,
}) => {
  const artUrl = KEEPER_WATERCOLOR_ART[species];
  return (
    <span
      aria-hidden="true"
      className={[
        'ui-keeper-watercolor',
        active ? 'is-active' : '',
        knockedOut ? 'is-ko' : '',
        className ?? '',
      ]
        .filter(Boolean)
        .join(' ')}
      style={{ width: size, height: size }}
    >
      <img
        src={artUrl}
        alt=""
        width={size}
        height={size}
        draggable={false}
      />
    </span>
  );
};

export const KeeperPortraitSvgFallback: React.FC<KeeperPortraitProps> = ({
  species,
  knockedOut = false,
  active = false,
  size = 48,
  className,
}) => {
  const id = useSafeId(`sq-${species}`);
  const ink = '#34241B';

  const bgTop = active
    ? '#FFF2C2'
    : knockedOut
      ? '#C9C0B4'
      : species === 'badger'
        ? '#DCE4E8'
        : species === 'hare'
          ? '#F6E8BE'
          : species === 'otter'
            ? '#CBE4E8'
            : '#F5DEC0';
  const bgBot = active
    ? '#F3C669'
    : knockedOut
      ? '#A99E92'
      : species === 'badger'
        ? '#B3C1C9'
        : species === 'hare'
          ? '#DCBE8A'
          : species === 'otter'
            ? '#88BAC4'
            : '#D5B084';

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      className={className}
      aria-hidden="true"
      style={{
        display: 'block',
        filter: knockedOut ? 'saturate(0.32) brightness(0.92)' : undefined,
      }}
    >
      <defs>
        <radialGradient id={`${id}-bg`} cx="50%" cy="40%" r="65%">
          <stop offset="0%" stopColor={bgTop} />
          <stop offset="100%" stopColor={bgBot} />
        </radialGradient>
        <radialGradient id={`${id}-glow`} cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#FFF8D2" stopOpacity="0.95" />
          <stop offset="55%" stopColor="#FFB85C" stopOpacity="0.48" />
          <stop offset="100%" stopColor="#FFB85C" stopOpacity="0" />
        </radialGradient>
        <clipPath id={`${id}-clip`}>
          <circle cx="32" cy="32" r="28" />
        </clipPath>
      </defs>

      {/* Medallion Backdrop */}
      <circle cx="32" cy="32" r="28" fill={`url(#${id}-bg)`} />

      <g clipPath={`url(#${id}-clip)`}>
        {active && (
          <circle cx="32" cy="32" r="28" fill={`url(#${id}-glow)`} />
        )}

        {species === 'badger' && (
          <g strokeLinejoin="round" strokeLinecap="round">
            {/* Blue-grey cloak shoulders */}
            <path
              d="M8 62 C11 45 20 39 32 39 C44 39 53 45 56 62 Z"
              fill="#5D7484"
              stroke={ink}
              strokeWidth="2.4"
            />
            <path
              d="M19 42 C24 46 39 46 45 42 L48 61 L16 61 Z"
              fill="#728B9C"
              stroke={ink}
              strokeWidth="1.6"
            />
            {/* Brass cloak clasp */}
            <circle cx="32" cy="43.5" r="3" fill="#E8B955" stroke={ink} strokeWidth="1.6" />

            {/* Ears */}
            <ellipse cx="19" cy="19" rx="5.5" ry="5" fill="#3B3533" stroke={ink} strokeWidth="2.2" />
            <ellipse cx="19" cy="19" rx="2.6" ry="2.4" fill="#F2EAD9" />
            <ellipse cx="45" cy="19" rx="5.5" ry="5" fill="#3B3533" stroke={ink} strokeWidth="2.2" />
            <ellipse cx="45" cy="19" rx="2.6" ry="2.4" fill="#F2EAD9" />

            {/* Badger head base */}
            <ellipse cx="32" cy="28" rx="16.5" ry="14" fill="#F5EEDB" stroke={ink} strokeWidth="2.4" />

            {/* Iconic dark stripes */}
            <path
              d="M21 16 C17 20 15 27 18 35 C21 37 25 36 27 32 C27 25 26 20 26 15 Z"
              fill="#35302E"
            />
            <path
              d="M43 16 C47 20 49 27 46 35 C43 37 39 36 37 32 C37 25 38 20 38 15 Z"
              fill="#35302E"
            />
            {/* Center cream blaze */}
            <path
              d="M29 14.5 Q32 23 28.5 34 L35.5 34 Q32 23 35 14.5 Z"
              fill="#FAF5E6"
            />

            {/* Snout & nose */}
            <ellipse cx="32" cy="34.5" rx="7" ry="4.8" fill="#EFE4CA" stroke={ink} strokeWidth="1.6" />
            <ellipse cx="32" cy="33.5" rx="3.5" ry="2.4" fill={ink} />
            <ellipse cx="31" cy="32.7" rx="1.1" ry="0.7" fill="#9D8C7F" />

            {/* Eyes */}
            {knockedOut ? (
              <>
                <path d="M21.5 26.5 L25.5 26.5" stroke="#FAF5E6" strokeWidth="2.2" />
                <path d="M38.5 26.5 L42.5 26.5" stroke="#FAF5E6" strokeWidth="2.2" />
              </>
            ) : (
              <>
                <circle cx="23.5" cy="26.5" r="2.2" fill="#FFF8E6" />
                <circle cx="24" cy="26.5" r="1.2" fill={ink} />
                <circle cx="40.5" cy="26.5" r="2.2" fill="#FFF8E6" />
                <circle cx="40" cy="26.5" r="1.2" fill={ink} />
              </>
            )}

            {/* Oak wooden shield (front right) */}
            <g transform="translate(42, 46)">
              <circle cx="0" cy="0" r="12.5" fill="#9A683D" stroke={ink} strokeWidth="2.4" />
              <circle cx="0" cy="0" r="9.2" fill="#B57E4E" stroke="#6E4625" strokeWidth="1.4" />
              <line x1="-6" y1="-6.8" x2="-6" y2="6.8" stroke="#6E4625" strokeWidth="1.1" />
              <line x1="0" y1="-9" x2="0" y2="9" stroke="#6E4625" strokeWidth="1.1" />
              <line x1="6" y1="-6.8" x2="6" y2="6.8" stroke="#6E4625" strokeWidth="1.1" />
              <circle cx="0" cy="0" r="3.4" fill="#A6ADB2" stroke={ink} strokeWidth="1.6" />
              <circle cx="-1" cy="-1" r="1" fill="#E3E7EA" />
            </g>
          </g>
        )}

        {species === 'hare' && (
          <g strokeLinejoin="round" strokeLinecap="round">
            {/* Warm lantern halo behind paw */}
            <circle cx="48" cy="39" r="16" fill={`url(#${id}-glow)`} />

            {/* Moss-green tunic */}
            <path
              d="M11 63 C14 46 21 40 31 40 C40 40 46 46 48 63 Z"
              fill="#628443"
              stroke={ink}
              strokeWidth="2.3"
            />
            <path
              d="M22 41 L31 50 L39 41"
              fill="#84A65B"
              stroke={ink}
              strokeWidth="1.8"
            />
            {/* Leather satchel strap */}
            <line x1="20" y1="43" x2="36" y2="61" stroke="#6F492A" strokeWidth="3.6" />
            <line x1="20" y1="43" x2="36" y2="61" stroke={ink} strokeWidth="1" opacity="0.6" />

            {/* Tall ears */}
            <path
              d="M22 25 C14 14 13 4 19 3 C24 2 27 11 28 22 Z"
              fill="#C99E72"
              stroke={ink}
              strokeWidth="2.2"
            />
            <path
              d="M22 21 C18 14 17 8 19.5 7.5 C21.5 7.2 24 13 24.5 20 Z"
              fill="#E7B3A4"
            />
            <path
              d="M36 22 C37 11 40 2 45 3 C51 4 48 15 41 25 Z"
              fill="#C99E72"
              stroke={ink}
              strokeWidth="2.2"
            />
            <path
              d="M38.5 20 C39 13 41.5 7.2 43.5 7.5 C46 8 43.5 14 40 21 Z"
              fill="#E7B3A4"
            />

            {/* Head */}
            <ellipse cx="30" cy="30" rx="13" ry="11.5" fill="#D4AB80" stroke={ink} strokeWidth="2.3" />
            <ellipse cx="30" cy="34.5" rx="7.5" ry="5.5" fill="#F2E2C8" />
            {/* Nose */}
            <path d="M27.8 33 L32.2 33 L30 35.6 Z" fill="#C47B73" stroke={ink} strokeWidth="1.2" />
            {/* Eyes */}
            {knockedOut ? (
              <>
                <path d="M22.5 28.5 L26.5 28.5" stroke={ink} strokeWidth="2" />
                <path d="M33.5 28.5 L37.5 28.5" stroke={ink} strokeWidth="2" />
              </>
            ) : (
              <>
                <circle cx="24.5" cy="28" r="2.2" fill={ink} />
                <circle cx="23.9" cy="27.3" r="0.8" fill="#FFFDF4" />
                <circle cx="35.5" cy="28" r="2.2" fill={ink} />
                <circle cx="34.9" cy="27.3" r="0.8" fill="#FFFDF4" />
              </>
            )}

            {/* Hanging glowing amber lantern */}
            <g transform="translate(48, 38)">
              <path d="M-4 -9 Q0 -14 4 -9" fill="none" stroke={ink} strokeWidth="2" />
              <path d="M-6 -6 L6 -6 L4.5 -9 L-4.5 -9 Z" fill="#4A382E" stroke={ink} strokeWidth="1.6" />
              <rect x="-5" y="-6" width="10" height="12" rx="2.5" fill="#FFB85C" stroke={ink} strokeWidth="2" />
              <rect x="-2.6" y="-3.5" width="5.2" height="7" rx="1.6" fill="#FFF4C4" />
              <path d="M-6 6 L6 6 L5 8.5 L-5 8.5 Z" fill="#4A382E" stroke={ink} strokeWidth="1.6" />
            </g>
            {/* Tiny paw holding hook */}
            <circle cx="48" cy="25" r="3" fill="#D4AB80" stroke={ink} strokeWidth="1.8" />
            {/* Twinkle sparks */}
            <circle cx="56" cy="28" r="1.2" fill="#FFF8D2" />
            <circle cx="40" cy="48" r="1" fill="#FFF8D2" />
          </g>
        )}

        {species === 'otter' && (
          <g strokeLinejoin="round" strokeLinecap="round">
            {/* Wooden spear diagonally behind */}
            <line x1="12" y1="58" x2="50" y2="11" stroke="#855832" strokeWidth="4" />
            <line x1="12" y1="58" x2="50" y2="11" stroke={ink} strokeWidth="1.3" />
            <path
              d="M46 15 L55 7 L51 19 Z"
              fill="#B9C8CE"
              stroke={ink}
              strokeWidth="2"
            />
            <line x1="48.5" y1="14" x2="53.5" y2="8.5" stroke="#EEF5F7" strokeWidth="1" />

            {/* Shoulders & teal river sash */}
            <path
              d="M11 61 C15 44 22 39 32 39 C43 39 50 45 54 61 Z"
              fill="#7A5236"
              stroke={ink}
              strokeWidth="2.3"
            />
            <path
              d="M18 42 L44 55 L40 61 L14 48 Z"
              fill="#4B8E9B"
              stroke={ink}
              strokeWidth="1.8"
            />

            {/* Small round ears */}
            <circle cx="19" cy="22" r="4.2" fill="#7A5236" stroke={ink} strokeWidth="2.1" />
            <circle cx="44" cy="22" r="4.2" fill="#7A5236" stroke={ink} strokeWidth="2.1" />

            {/* Sleek oval otter head */}
            <ellipse cx="31.5" cy="28" rx="14.5" ry="12" fill="#8B5F3E" stroke={ink} strokeWidth="2.3" />
            {/* Warm cream cheek ruff */}
            <ellipse cx="31.5" cy="32.5" rx="10.5" ry="6.8" fill="#ECD8B9" />
            {/* Whiskers */}
            <path d="M22 32.5 L15 31.5 M22 34.5 L16 35.8 M41 32.5 L48 31.5 M41 34.5 L47 35.8" stroke={ink} strokeWidth="1.2" opacity="0.7" />
            {/* Nose */}
            <ellipse cx="31.5" cy="30.5" rx="3.4" ry="2.3" fill={ink} />
            <ellipse cx="30.6" cy="29.8" rx="1" ry="0.6" fill="#A69589" />
            {/* Eyes */}
            {knockedOut ? (
              <>
                <path d="M23 25 L27 25" stroke={ink} strokeWidth="2" />
                <path d="M36 25 L40 25" stroke={ink} strokeWidth="2" />
              </>
            ) : (
              <>
                <circle cx="25" cy="25" r="2.2" fill={ink} />
                <circle cx="24.4" cy="24.3" r="0.8" fill="#FFFDF4" />
                <circle cx="38" cy="25" r="2.2" fill={ink} />
                <circle cx="37.4" cy="24.3" r="0.8" fill="#FFFDF4" />
              </>
            )}

            {/* Creek splash ripples at bottom */}
            <path
              d="M4 54 Q14 48 24 54 T44 54 T62 52 L62 64 L4 64 Z"
              fill="#62A3B0"
              stroke={ink}
              strokeWidth="1.8"
            />
            <path d="M8 57 Q17 53 26 57" fill="none" stroke="#E2F4F7" strokeWidth="1.8" />
            <path d="M38 58 Q46 54 55 58" fill="none" stroke="#E2F4F7" strokeWidth="1.6" />
            <circle cx="14" cy="46" r="1.8" fill="#E2F4F7" stroke="#39727D" strokeWidth="0.9" />
            <circle cx="52" cy="47" r="1.4" fill="#E2F4F7" stroke="#39727D" strokeWidth="0.9" />
          </g>
        )}

        {species === 'squirrel' && (
          <g strokeLinejoin="round" strokeLinecap="round">
            {/* Fluffy curled russet tail */}
            <path
              d="M19 52 C4 48 4 26 16 14 C23 8 28 14 23 23 C19 29 19 36 26 42 Z"
              fill="#B95D2D"
              stroke={ink}
              strokeWidth="2.3"
            />
            <path
              d="M14 42 C9 36 10 25 17 17"
              fill="none"
              stroke="#DE864E"
              strokeWidth="2.6"
            />

            {/* Forest-green hooded scarf & torso */}
            <path
              d="M14 62 C16 45 23 40 33 40 C42 40 48 45 50 62 Z"
              fill="#4E7342"
              stroke={ink}
              strokeWidth="2.3"
            />
            <path d="M21 42 Q32 49 43 41" fill="none" stroke="#70975B" strokeWidth="3.2" />

            {/* Tufted ears */}
            <path d="M22 22 L20 12 L28 19 Z" fill="#C46733" stroke={ink} strokeWidth="2" />
            <path d="M36 19 L43 11 L43 22 Z" fill="#C46733" stroke={ink} strokeWidth="2" />

            {/* Head */}
            <ellipse cx="32.5" cy="28" rx="12.5" ry="11.2" fill="#CE6E39" stroke={ink} strokeWidth="2.3" />
            <ellipse cx="34" cy="32.5" rx="8.5" ry="5.5" fill="#F2DEC1" />
            <ellipse cx="35.5" cy="30.8" rx="2.4" ry="1.8" fill={ink} />

            {/* Eyes */}
            {knockedOut ? (
              <>
                <path d="M26 26 L30 26" stroke={ink} strokeWidth="2" />
                <path d="M36 26 L40 26" stroke={ink} strokeWidth="2" />
              </>
            ) : (
              <>
                <circle cx="28" cy="25.5" r="2.3" fill={ink} />
                <circle cx="27.3" cy="24.8" r="0.9" fill="#FFFDF4" />
                <circle cx="38" cy="25.5" r="2.1" fill={ink} />
                <circle cx="37.4" cy="24.8" r="0.8" fill="#FFFDF4" />
              </>
            )}

            {/* Curved yew bow & golden acorn arrow */}
            <path
              d="M46 18 C56 26 56 44 46 54"
              fill="none"
              stroke="#7A4C28"
              strokeWidth="3.4"
            />
            <path
              d="M46 18 C56 26 56 44 46 54"
              fill="none"
              stroke={ink}
              strokeWidth="1.2"
            />
            <line x1="46" y1="18" x2="46" y2="54" stroke="#F4E7C9" strokeWidth="1.3" />
            {/* Arrow shaft */}
            <line x1="39" y1="38" x2="57" y2="33" stroke="#7A4C28" strokeWidth="2" />
            {/* Golden acorn arrow tip */}
            <ellipse cx="57" cy="33" rx="3.4" ry="2.6" transform="rotate(-15 57 33)" fill="#F0BE59" stroke={ink} strokeWidth="1.5" />
            <path d="M53.5 31.5 L55.5 35.8" stroke="#6E4625" strokeWidth="1.8" />
          </g>
        )}
      </g>

      {/* Outer ink rim & optional golden active ring */}
      <circle
        cx="32"
        cy="32"
        r="28.5"
        fill="none"
        stroke={active ? '#F0BE59' : ink}
        strokeWidth={active ? '3.4' : '2.6'}
      />
      {active && (
        <circle
          cx="32"
          cy="32"
          r="30.8"
          fill="none"
          stroke={ink}
          strokeWidth="1.4"
          opacity="0.7"
        />
      )}
    </svg>
  );
};

// Each vignette keeps its original aspect ratio even in the narrow queue.
const SPECIAL_ART_CELLS: Partial<Record<SpecialId, AtlasCell>> = {
  barricade: { src: '/art/tiles/specials.jpg', atlasW: 1248, atlasH: 832, x: 63, y: 70, w: 288, h: 206 },
  bramble_gate: { src: '/art/tiles/specials.jpg', atlasW: 1248, atlasH: 832, x: 491, y: 25, w: 266, h: 252 },
  lantern_bridge: { src: '/art/tiles/specials.jpg', atlasW: 1248, atlasH: 832, x: 879, y: 48, w: 315, h: 228 },
  bell_post: { src: '/art/tiles/specials.jpg', atlasW: 1248, atlasH: 832, x: 91, y: 295, w: 224, h: 255 },
  watchfire: { src: '/art/tiles/specials.jpg', atlasW: 1248, atlasH: 832, x: 511, y: 282, w: 227, h: 268 },
  prism_post: { src: '/art/tiles/specials.jpg', atlasW: 1248, atlasH: 832, x: 935, y: 292, w: 220, h: 257 },
  lookout: { src: '/art/tiles/specials.jpg', atlasW: 1248, atlasH: 832, x: 100, y: 555, w: 210, h: 266 },
  briar_hive: { src: '/art/tiles/specials.jpg', atlasW: 1248, atlasH: 832, x: 501, y: 559, w: 245, h: 260 },
  millwheel: { src: '/art/tiles/specials.jpg', atlasW: 1248, atlasH: 832, x: 895, y: 562, w: 277, h: 254 },
  flare_post: { src: '/art/tiles/rare_specials.jpg', atlasW: 1248, atlasH: 832, x: 148, y: 35, w: 325, h: 377 },
  spark_lantern: { src: '/art/tiles/rare_specials.jpg', atlasW: 1248, atlasH: 832, x: 760, y: 28, w: 326, h: 386 },
  thorn_orchard: { src: '/art/tiles/rare_specials.jpg', atlasW: 1248, atlasH: 832, x: 100, y: 448, w: 420, h: 372 },
  corner_trap: { src: '/art/tiles/rare_specials.jpg', atlasW: 1248, atlasH: 832, x: 683, y: 497, w: 498, h: 313 },
};

export interface TileCardArtProps {
  specialId?: SpecialId;
  tileId: CardTileKind;
  specialCardId?: SpecialCardId;
  size?: number;
  className?: string;
}

const SPECIAL_CARD_RING_COLORS: Record<SpecialCardId, string> = {
  beacon_lantern: '#E8A838',
  watchfire: '#D95B2B',
  riverside_patch: '#388C9E',
  bramble_patch: '#4F7A38',
  lookout_tower: '#B84244',
  briar_hive: '#7A4D8C',
  prism_post: '#D8A236',
};

const SpecialCardEmblem: React.FC<{ specialCardId: SpecialCardId }> = ({ specialCardId }) => {
  const accent = SPECIAL_CARD_RING_COLORS[specialCardId];
  return (
    <span
      className="ui-special-emblem"
      data-special={specialCardId}
      style={{ '--ui-special-accent': accent } as React.CSSProperties}
      aria-hidden="true"
    >
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none">
        {specialCardId === 'beacon_lantern' && (
          <g strokeLinecap="round" strokeLinejoin="round">
            <circle cx="12" cy="12" r="4.5" fill="#FFF2B8" stroke="#34241B" strokeWidth="1.6" />
            <path d="M12 2.8v2.8M12 18.4v2.8M2.8 12h2.8M18.4 12h2.8M5.5 5.5l2 2M16.5 16.5l2 2M18.5 5.5l-2 2M7.5 16.5l-2 2" stroke="#FFF2B8" strokeWidth="2.1" />
            <path d="M12 2.8v2.8M12 18.4v2.8M2.8 12h2.8M18.4 12h2.8M5.5 5.5l2 2M16.5 16.5l2 2M18.5 5.5l-2 2M7.5 16.5l-2 2" stroke="#34241B" strokeWidth="0.9" />
          </g>
        )}
        {specialCardId === 'watchfire' && (
          <path
            d="M12.4 3.5c.6 3 4.2 4.6 4.2 8.7 0 3.2-2.2 5.9-4.9 5.9-2.8 0-4.9-2.3-4.6-5.2.2-1.8 1.2-3 2-3.9.2 1.2.8 1.9 1.3 2.1.8-2.2 1.6-4.2 2-7.6Z"
            fill="#FFD27D"
            stroke="#34241B"
            strokeWidth="1.7"
            strokeLinejoin="round"
          />
        )}
        {specialCardId === 'riverside_patch' && (
          <g strokeLinecap="round" strokeLinejoin="round">
            <path d="M4.2 9.5c2.2-2 4.4 2 6.6 0s4.4 2 6.6 0 2.4.3 2.4.3" stroke="#D4F1F5" strokeWidth="2.3" />
            <path d="M4.2 15c2.2-2 4.4 2 6.6 0s4.4 2 6.6 0 2.4.3 2.4.3" stroke="#D4F1F5" strokeWidth="2.3" />
          </g>
        )}
        {specialCardId === 'bramble_patch' && (
          <g strokeLinecap="round" strokeLinejoin="round">
            <path d="M4.5 17.5C7 10 11 7 19.5 6.5" stroke="#D9F0C0" strokeWidth="2.3" />
            <path d="M9.5 10.5l-2-3.5M14 8.5l2.5-3M11.5 12l2.5 3.5M16 9.5l3 2.5" stroke="#34241B" strokeWidth="1.6" />
          </g>
        )}
        {specialCardId === 'lookout_tower' && (
          <g strokeLinecap="round" strokeLinejoin="round">
            <path d="M7 4.2v15.6" stroke="#FFF4E6" strokeWidth="2.1" />
            <path d="M7 5.2L19 9.5L7 14Z" fill="#FFE0D8" stroke="#34241B" strokeWidth="1.6" />
          </g>
        )}
        {specialCardId === 'briar_hive' && (
          <g strokeLinecap="round" strokeLinejoin="round">
            <circle cx="12" cy="12" r="5.6" fill="none" stroke="#F0DCF7" strokeWidth="2.2" />
            <path d="M12 3.8v2.6M12 17.6v2.6M3.8 12h2.6M17.6 12h2.6M6.2 6.2l1.8 1.8M16 16l1.8 1.8M17.8 6.2L16 8M8 16l-1.8 1.8" stroke="#34241B" strokeWidth="1.6" />
          </g>
        )}
        {specialCardId === 'prism_post' && (
          <g strokeLinecap="round" strokeLinejoin="round">
            <path d="M12 3.5L19 16.5H5Z" fill="#FFF3C8" stroke="#34241B" strokeWidth="1.6" />
            <path d="M12 3.5L12 16.5M8.5 10L19 16.5" stroke="#D89A30" strokeWidth="1.2" />
            <path d="M2.5 10.5L6.5 11.5M21.5 10.5L17.5 11.5" stroke="#FFF3C8" strokeWidth="1.8" />
          </g>
        )}
      </svg>
    </span>
  );
};

const TILE_ART_CELLS: Partial<Record<CardTileKind, AtlasCell>> = {
  path: { src: '/art/tiles/tiles_and_relics.jpg', atlasW: 1248, atlasH: 832, x: 38, y: 56, w: 338, h: 332 },
  lantern: { src: '/art/tiles/tiles_and_relics.jpg', atlasW: 1248, atlasH: 832, x: 473, y: 31, w: 289, h: 367 },
  beehive: { src: '/art/tiles/tiles_and_relics.jpg', atlasW: 1248, atlasH: 832, x: 876, y: 43, w: 324, h: 345 },
};

const TILE_WATERCOLOR_ART: Partial<Record<CardTileKind, string>> = {
  acorn_tower: '/art/tiles/acorn_tower.jpg',
  berry_patch: '/art/tiles/berry_patch.jpg',
};

export const TileCardArt: React.FC<TileCardArtProps> = ({
  tileId,
  specialId,
  specialCardId,
  size = 54,
  className,
}) => {
  const artUrl = TILE_WATERCOLOR_ART[tileId];
  const tileCell = TILE_ART_CELLS[tileId];
  const id = useSafeId(`tile-${tileId}`);
  const ink = '#34241B';

  if (specialId) {
    const cell = SPECIAL_ART_CELLS[specialId];
    if (cell) {
      return <AtlasCellArt cell={cell} size={size} className={`ui-watercolor-art ${className ?? ''}`} />;
    }
  }

  const wrapIfSpecial = (node: React.ReactNode) => {
    if (!specialCardId) return node;
    const accent = SPECIAL_CARD_RING_COLORS[specialCardId];
    return (
      <span
        className="ui-tile-art-special"
        data-special={specialCardId}
        style={{ '--ui-special-accent': accent } as React.CSSProperties}
      >
        {node}
        <span className="ui-special-tint-ring" aria-hidden="true" />
        <SpecialCardEmblem specialCardId={specialCardId} />
      </span>
    );
  };

  if (specialCardId === 'prism_post') {
    return wrapIfSpecial(
      <svg
        width={size}
        height={size}
        viewBox="0 0 64 64"
        fill="none"
        className={className}
        aria-hidden="true"
        style={{ display: 'block' }}
      >
        <defs>
          <radialGradient id={`${id}-prism-halo`} cx="50%" cy="44%" r="54%">
            <stop offset="0%" stopColor="#FFF8D2" stopOpacity="0.96" />
            <stop offset="46%" stopColor="#F0BE59" stopOpacity="0.52" />
            <stop offset="100%" stopColor="#F0BE59" stopOpacity="0" />
          </radialGradient>
          <linearGradient id={`${id}-prism-sky`} x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#2E324E" />
            <stop offset="68%" stopColor="#464E6E" />
            <stop offset="100%" stopColor="#6D7D54" />
          </linearGradient>
          <linearGradient id={`${id}-prism-glass-l`} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#FFFDF0" />
            <stop offset="100%" stopColor="#F6D585" />
          </linearGradient>
          <linearGradient id={`${id}-prism-glass-r`} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#CBE7EC" />
            <stop offset="100%" stopColor="#E6B65C" />
          </linearGradient>
          <clipPath id={`${id}-prism-frame`}>
            <rect x="3" y="3" width="58" height="58" rx="9" />
          </clipPath>
        </defs>
        <g clipPath={`url(#${id}-prism-frame)`} strokeLinecap="round" strokeLinejoin="round">
          <rect x="3" y="3" width="58" height="58" fill={`url(#${id}-prism-sky)`} />
          <path d="M3 49 Q22 44 40 48 T61 46 L61 61 L3 61 Z" fill="#6F8C4D" stroke={ink} strokeWidth="1.6" />
          <circle cx="32" cy="27" r="24" fill={`url(#${id}-prism-halo)`} />

          {/* Warm golden light threads shooting outward */}
          <path d="M3 20 L22 25 M3 34 L22 29 M61 18 L42 25 M61 35 L42 29" stroke="#FFD678" strokeWidth="2.8" opacity="0.72" />
          <path d="M3 20 L22 25 M3 34 L22 29 M61 18 L42 25 M61 35 L42 29" stroke="#FFF9D6" strokeWidth="1.2" />

          {/* Timber base post */}
          <path d="M32 53 L32 39" stroke="#7A4F2C" strokeWidth="5" />
          <path d="M32 53 L32 39" stroke={ink} strokeWidth="1.6" />
          <ellipse cx="32" cy="53" rx="7" ry="3" fill="#A6947A" stroke={ink} strokeWidth="1.4" />

          {/* Faceted crystal prism lantern */}
          <path d="M32 10 L44 26 L32 41 L20 26 Z" fill="#FBE5A4" stroke={ink} strokeWidth="2" />
          <path d="M32 10 L20 26 L32 28 Z" fill={`url(#${id}-prism-glass-l)`} stroke={ink} strokeWidth="1.4" />
          <path d="M32 10 L44 26 L32 28 Z" fill={`url(#${id}-prism-glass-r)`} stroke={ink} strokeWidth="1.4" />
          <path d="M20 26 L32 28 L32 41 Z" fill="#F0B85A" stroke={ink} strokeWidth="1.4" />
          <path d="M44 26 L32 28 L32 41 Z" fill="#D48B36" stroke={ink} strokeWidth="1.4" />
          {/* Top & bottom iron caps */}
          <path d="M27 11 L37 11 L35 8 L29 8 Z" fill="#3E3028" stroke={ink} strokeWidth="1.4" />
          <path d="M26 40 L38 40 L36 43 L28 43 Z" fill="#3E3028" stroke={ink} strokeWidth="1.4" />
          {/* Specular spark */}
          <path d="M32 19 L33.2 22 L36 23 L33.2 24 L32 27 L30.8 24 L28 23 L30.8 22 Z" fill="#FFFDF4" />
        </g>
        <rect x="3" y="3" width="58" height="58" rx="9" fill="none" stroke={ink} strokeWidth="2.6" />
      </svg>,
    );
  }

  if (tileCell) {
    return wrapIfSpecial(
      <AtlasCellArt
        cell={tileCell}
        size={size}
        className={className ? `ui-watercolor-art ${className}` : 'ui-watercolor-art'}
      />,
    );
  }

  if (artUrl) {
    return wrapIfSpecial(
      <img
        src={artUrl}
        style={tileId === 'acorn_tower' ? { objectFit: 'contain', transform: 'none' } : undefined}
        alt=""
        width={size}
        height={size}
        aria-hidden="true"
        draggable={false}
        className={className ? `ui-watercolor-art ${className}` : 'ui-watercolor-art'}
      />,
    );
  }

  return wrapIfSpecial(
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      className={className}
      aria-hidden="true"
      style={{ display: 'block' }}
    >
      <defs>
        <radialGradient id={`${id}-halo`} cx="50%" cy="46%" r="52%">
          <stop offset="0%" stopColor="#FFF7C8" stopOpacity="0.95" />
          <stop offset="48%" stopColor="#FFB85C" stopOpacity="0.52" />
          <stop offset="100%" stopColor="#FFB85C" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={`${id}-meadow`} x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#B8CF89" />
          <stop offset="100%" stopColor="#7EA055" />
        </linearGradient>
        <linearGradient id={`${id}-twilight`} x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#2F3552" />
          <stop offset="68%" stopColor="#464E70" />
          <stop offset="100%" stopColor="#6D7D54" />
        </linearGradient>
        <clipPath id={`${id}-frame`}>
          <rect x="3" y="3" width="58" height="58" rx="9" />
        </clipPath>
      </defs>

      <g clipPath={`url(#${id}-frame)`} strokeLinecap="round" strokeLinejoin="round">
        {tileId === 'path' && (
          <>
            <rect x="3" y="3" width="58" height="58" fill={`url(#${id}-meadow)`} />
            {/* Subtle creek corner hinting bridge transform */}
            <path d="M40 3 C46 12 52 16 61 18 L61 3 Z" fill="#6AA8B5" stroke={ink} strokeWidth="1.8" />
            <path d="M47 7 Q53 11 58 11" stroke="#E2F4F7" strokeWidth="1.3" />
            {/* Mini timber plank bridge hint */}
            <rect x="44" y="9" width="12" height="5" rx="1" transform="rotate(28 50 11.5)" fill="#A16E44" stroke={ink} strokeWidth="1.4" />

            {/* Soft path bed */}
            <path
              d="M8 61 C12 43 31 40 35 28 C38 19 44 13 51 11"
              fill="none"
              stroke="#D2BC93"
              strokeWidth="22"
            />
            {/* Rounded flagstones */}
            <ellipse cx="18" cy="52" rx="8.5" ry="5.5" transform="rotate(-14 18 52)" fill="#CBB394" stroke={ink} strokeWidth="1.9" />
            <ellipse cx="26" cy="43" rx="8" ry="5" transform="rotate(-24 26 43)" fill="#DFCBAE" stroke={ink} strokeWidth="1.9" />
            <ellipse cx="14" cy="40" rx="5.2" ry="3.8" transform="rotate(10 14 40)" fill="#BFA88A" stroke={ink} strokeWidth="1.6" />
            <ellipse cx="34" cy="34" rx="7.5" ry="4.8" transform="rotate(-32 34 34)" fill="#C8AF8F" stroke={ink} strokeWidth="1.9" />
            <ellipse cx="40" cy="24" rx="6.8" ry="4.2" transform="rotate(-28 40 24)" fill="#DFCBAE" stroke={ink} strokeWidth="1.8" />
            <ellipse cx="47" cy="16" rx="5" ry="3.2" transform="rotate(-22 47 16)" fill="#CBB394" stroke={ink} strokeWidth="1.5" />

            {/* Tiny wildflowers */}
            <circle cx="15" cy="20" r="2.6" fill="#FFF4D2" stroke={ink} strokeWidth="1.2" />
            <circle cx="15" cy="20" r="1" fill="#F2B84B" />
            <circle cx="48" cy="45" r="2.5" fill="#F7C7C0" stroke={ink} strokeWidth="1.2" />
            <circle cx="48" cy="45" r="1" fill="#F2B84B" />
            <circle cx="40" cy="51" r="2.2" fill="#FFF4D2" stroke={ink} strokeWidth="1.1" />
            {/* Grass tufts */}
            <path d="M12 28 L10 24 M12 28 L14 23 M50 35 L48 31 M50 35 L53 31" stroke="#4F6E32" strokeWidth="1.6" />
          </>
        )}

        {tileId === 'lantern' && (
          <>
            <rect x="3" y="3" width="58" height="58" fill={`url(#${id}-twilight)`} />
            {/* Rolling mossy ground */}
            <path d="M3 49 Q22 44 40 48 T61 46 L61 61 L3 61 Z" fill="#6F8C4D" stroke={ink} strokeWidth="1.6" />
            {/* Warm lantern glow halo */}
            <circle cx="38" cy="27" r="24" fill={`url(#${id}-halo)`} />

            {/* Twinkling stars */}
            <path d="M13 13 L14 16 L17 17 L14 18 L13 21 L12 18 L9 17 L12 16 Z" fill="#FFF4C6" />
            <circle cx="51" cy="14" r="1.4" fill="#FFF4C6" />
            <circle cx="26" cy="9" r="1.1" fill="#FFF4C6" opacity="0.85" />
            <circle cx="53" cy="36" r="1.1" fill="#FFF4C6" opacity="0.7" />

            {/* Curved timber post */}
            <path d="M21 53 L21 17 Q21 11 29 11 L39 11" fill="none" stroke="#7A4F2C" strokeWidth="5.5" />
            <path d="M21 53 L21 17 Q21 11 29 11 L39 11" fill="none" stroke={ink} strokeWidth="1.8" />
            {/* Diagonal wooden brace */}
            <line x1="21" y1="22" x2="30" y2="11" stroke="#6E4424" strokeWidth="2.8" />

            {/* Hanging iron lantern */}
            <line x1="38" y1="11" x2="38" y2="18" stroke={ink} strokeWidth="1.9" />
            <path d="M31 20 L45 20 L42.5 16.5 L33.5 16.5 Z" fill="#3E3028" stroke={ink} strokeWidth="1.8" />
            <rect x="32.5" y="20" width="11" height="14" rx="2.5" fill="#FFB85C" stroke={ink} strokeWidth="2" />
            <rect x="35.3" y="22.8" width="5.4" height="8.5" rx="1.8" fill="#FFF6CA" />
            <path d="M31.5 34 L44.5 34 L43 37 L33 37 Z" fill="#3E3028" stroke={ink} strokeWidth="1.8" />

            {/* Cobble base tufts */}
            <ellipse cx="21" cy="53" rx="6" ry="2.8" fill="#A6947A" stroke={ink} strokeWidth="1.4" />
            <path d="M13 54 L11 49 M29 53 L31 48" stroke="#4D6A2E" strokeWidth="1.7" />
          </>
        )}

        {tileId === 'acorn_tower' && (
          <>
            {/* Sky + meadow wash */}
            <rect x="3" y="3" width="58" height="44" fill="#DCE9EE" />
            <path d="M3 45 Q32 40 61 46 L61 61 L3 61 Z" fill="#89AC60" stroke={ink} strokeWidth="1.6" />

            {/* Arched acorn flight trail */}
            <path
              d="M36 22 Q48 8 56 26"
              fill="none"
              stroke="#B47633"
              strokeWidth="2"
              strokeDasharray="3.2 3.2"
            />
            {/* Spinning golden acorn */}
            <g transform="translate(55, 29) rotate(25)">
              <ellipse cx="0" cy="0" rx="3.8" ry="4.4" fill="#E3A43B" stroke={ink} strokeWidth="1.5" />
              <path d="M-4.3 -2 Q0 -6.5 4.3 -2 Z" fill="#6F492A" stroke={ink} strokeWidth="1.4" />
            </g>

            {/* Timber stilts */}
            <line x1="17" y1="53" x2="20" y2="30" stroke="#7A4F2C" strokeWidth="4" />
            <line x1="37" y1="53" x2="34" y2="30" stroke="#7A4F2C" strokeWidth="4" />
            <line x1="18" y1="45" x2="36" y2="45" stroke="#8C5D34" strokeWidth="2.8" />
            <line x1="17" y1="53" x2="20" y2="30" stroke={ink} strokeWidth="1.4" />
            <line x1="37" y1="53" x2="34" y2="30" stroke={ink} strokeWidth="1.4" />

            {/* Lookout perch deck & railing */}
            <rect x="12" y="29" width="30" height="5" rx="1.5" fill="#A67042" stroke={ink} strokeWidth="2" />
            <line x1="15" y1="29" x2="15" y2="17" stroke="#6E4424" strokeWidth="2.5" />
            <line x1="39" y1="29" x2="39" y2="17" stroke="#6E4424" strokeWidth="2.5" />

            {/* Brass bell hanging under roof */}
            <path d="M23 26 C23 19 31 19 31 26 L33 28 L21 28 Z" fill="#E8B94E" stroke={ink} strokeWidth="1.8" />
            <circle cx="27" cy="28.5" r="1.4" fill={ink} />

            {/* Cozy shingled roof */}
            <path d="M9 19 L27 6 L45 19 Z" fill="#C97E49" stroke={ink} strokeWidth="2.3" />
            <path d="M16 14.5 Q21 16 27 14.5 T38 14.5" fill="none" stroke="#8B4E28" strokeWidth="1.4" />

            {/* Leafy bough */}
            <ellipse cx="11" cy="51" rx="7" ry="4" fill="#5D823E" stroke={ink} strokeWidth="1.5" />
          </>
        )}

        {tileId === 'berry_patch' && (
          <>
            <rect x="3" y="3" width="58" height="58" fill={`url(#${id}-meadow)`} />
            {/* Rich garden soil bed */}
            <rect x="9" y="20" width="46" height="33" rx="6" fill="#7D5838" stroke={ink} strokeWidth="2" />
            {/* Split-rail wooden fence back */}
            <line x1="6" y1="20" x2="58" y2="20" stroke="#A67448" strokeWidth="3.8" />
            <line x1="6" y1="20" x2="58" y2="20" stroke={ink} strokeWidth="1.2" />
            <rect x="9" y="13" width="4.5" height="16" rx="1" fill="#8C5D36" stroke={ink} strokeWidth="1.6" />
            <rect x="30" y="13" width="4.5" height="16" rx="1" fill="#8C5D36" stroke={ink} strokeWidth="1.6" />
            <rect x="50.5" y="13" width="4.5" height="16" rx="1" fill="#8C5D36" stroke={ink} strokeWidth="1.6" />

            {/* Lush berry bush leaves */}
            <circle cx="21" cy="34" r="11" fill="#4F7B38" stroke={ink} strokeWidth="1.8" />
            <circle cx="34" cy="30" r="12" fill="#639144" stroke={ink} strokeWidth="1.8" />
            <circle cx="45" cy="35" r="10.5" fill="#4A7534" stroke={ink} strokeWidth="1.8" />
            <circle cx="28" cy="40" r="10" fill="#5D8B41" stroke={ink} strokeWidth="1.7" />
            <circle cx="40" cy="41" r="9.5" fill="#6A9B49" stroke={ink} strokeWidth="1.7" />

            {/* Rosy crimson berries with highlights */}
            {[
              [19, 31],
              [26, 26],
              [34, 24],
              [42, 30],
              [31, 36],
              [44, 40],
              [22, 41],
              [37, 43],
            ].map(([bx, by], idx) => (
              <g key={idx}>
                <circle cx={bx} cy={by} r="4.2" fill="#C43E44" stroke={ink} strokeWidth="1.6" />
                <circle cx={bx - 1.3} cy={by - 1.3} r="1.2" fill="#F9C1BE" />
              </g>
            ))}

            {/* Low front fence rail */}
            <line x1="7" y1="51" x2="57" y2="51" stroke="#A67448" strokeWidth="3.5" />
            <line x1="7" y1="51" x2="57" y2="51" stroke={ink} strokeWidth="1.2" />
            <rect x="10" y="45" width="4.5" height="12" rx="1" fill="#8C5D36" stroke={ink} strokeWidth="1.5" />
            <rect x="49.5" y="45" width="4.5" height="12" rx="1" fill="#8C5D36" stroke={ink} strokeWidth="1.5" />
          </>
        )}
      </g>

      {/* Hand-inked inner card border */}
      <rect
        x="3"
        y="3"
        width="58"
        height="58"
        rx="9"
        fill="none"
        stroke={ink}
        strokeWidth="2.6"
      />
    </svg>,
  );
};

interface SmallIconProps {
  size?: number;
  className?: string;
  style?: React.CSSProperties;
}

export const FireIcon: React.FC<SmallIconProps> = props => <PaintedSpot id="fire" {...props} />;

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

export const LinkIcon: React.FC<SmallIconProps> = ({ size = 20, className, style }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} style={style} aria-hidden="true">
    <path d="M2 7 Q12 15 22 7" stroke="#34241B" strokeWidth="1.8" strokeLinecap="round" />
    <circle cx="6.5" cy="12" r="4.2" fill="#FFB85C" opacity="0.35" />
    <circle cx="17.5" cy="12" r="4.2" fill="#FFB85C" opacity="0.35" />
    <circle cx="6.5" cy="12" r="2.8" fill="#FFB85C" stroke="#34241B" strokeWidth="1.4" />
    <circle cx="6" cy="11.2" r="0.9" fill="#FFF7CA" />
    <circle cx="17.5" cy="12" r="2.8" fill="#FFB85C" stroke="#34241B" strokeWidth="1.4" />
    <circle cx="17" cy="11.2" r="0.9" fill="#FFF7CA" />
    <circle cx="12" cy="14" r="2.2" fill="#FFE082" stroke="#34241B" strokeWidth="1.3" />
  </svg>
);

export const ShieldIcon: React.FC<SmallIconProps> = ({ size = 20, className, style }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} style={style} aria-hidden="true">
    <path d="M12 2.8 L19.5 5.6 L19.5 11.4 C19.5 16.2 16 19.6 12 21.2 C8 19.6 4.5 16.2 4.5 11.4 L4.5 5.6 Z" fill="#9A683D" stroke="#34241B" strokeWidth="1.8" strokeLinejoin="round" />
    <path d="M12 5.2 L17.2 7.2 L17.2 11.3 C17.2 14.8 14.8 17.3 12 18.7 C9.2 17.3 6.8 14.8 6.8 11.3 L6.8 7.2 Z" fill="#B98454" stroke="#6E4625" strokeWidth="1.1" />
    <circle cx="12" cy="11.5" r="2.2" fill="#D5DCE0" stroke="#34241B" strokeWidth="1.3" />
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

export const WeaselIcon: React.FC<SmallIconProps> = ({ size = 20, className, style }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} style={style} aria-hidden="true">
    <path d="M5 10 L4 4 L9.5 7.5" fill="#4D3562" stroke="#34241B" strokeWidth="1.5" strokeLinejoin="round" />
    <path d="M19 10 L20 4 L14.5 7.5" fill="#4D3562" stroke="#34241B" strokeWidth="1.5" strokeLinejoin="round" />
    <path d="M4.5 12 C4.5 7.5 8 6.5 12 6.5 C16 6.5 19.5 7.5 19.5 12 C19.5 16.8 15.2 20 12 20 C8.8 20 4.5 16.8 4.5 12 Z" fill="#3D2B50" stroke="#34241B" strokeWidth="1.6" />
    <path d="M8.5 14.5 Q12 18.2 15.5 14.5 Q12 13.5 8.5 14.5 Z" fill="#6D547F" />
    <path d="M7.5 11.2 L10.2 12.2" stroke="#FF785A" strokeWidth="1.8" strokeLinecap="round" />
    <path d="M16.5 11.2 L13.8 12.2" stroke="#FF785A" strokeWidth="1.8" strokeLinecap="round" />
    <circle cx="12" cy="15.2" r="1.2" fill="#34241B" />
  </svg>
);

export const StoatIcon: React.FC<SmallIconProps> = ({ size = 20, className, style }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} style={style} aria-hidden="true">
    <circle cx="6.2" cy="7.2" r="3" fill="#2F253D" stroke="#34241B" strokeWidth="1.5" />
    <circle cx="17.8" cy="7.2" r="3" fill="#2F253D" stroke="#34241B" strokeWidth="1.5" />
    <rect x="4" y="6.8" width="16" height="13" rx="6" fill="#2A2136" stroke="#34241B" strokeWidth="1.7" />
    <path d="M7.2 15 C8.5 13 15.5 13 16.8 15 C16.2 18.6 14 19.6 12 19.6 C10 19.6 7.8 18.6 7.2 15 Z" fill="#5D4B6D" />
    <circle cx="8.8" cy="11.6" r="1.5" fill="#FF6B5B" />
    <circle cx="15.2" cy="11.6" r="1.5" fill="#FF6B5B" />
    <rect x="10.2" y="14.5" width="3.6" height="2" rx="0.9" fill="#1C1624" />
  </svg>
);

export const CrowIcon: React.FC<SmallIconProps> = ({ size = 20, className, style }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} style={style} aria-hidden="true">
    <path d="M2 10 C5.5 5 9 6 12 10.5 C15 6 18.5 5 22 10 C19 12 16 12.2 14.2 14.5 L12 19 L9.8 14.5 C8 12.2 5 12 2 10 Z" fill="#26263D" stroke="#34241B" strokeWidth="1.5" strokeLinejoin="round" />
    <path d="M10.5 13.5 L13.5 13.5 L12 17 Z" fill="#C9A258" stroke="#34241B" strokeWidth="1.1" strokeLinejoin="round" />
    <circle cx="10.1" cy="11.2" r="1" fill="#FF6B5B" />
    <circle cx="13.9" cy="11.2" r="1" fill="#FF6B5B" />
  </svg>
);

export interface LandmarkIconProps extends SmallIconProps {
  landmarkId?: LandmarkKind;
}

export const LandmarkIcon: React.FC<LandmarkIconProps> = ({ landmarkId, size = 20, className, style }) => {
  if (landmarkId === 'sunken_bell') {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} style={style} aria-hidden="true">
        <path d="M4 18.5 Q8 16.5 12 18.5 T20 18.5" stroke="#5A97A4" strokeWidth="2" strokeLinecap="round" />
        <path d="M6.5 17 L6.5 9.5 Q12 4.5 17.5 9.5 L17.5 17" fill="none" stroke="#6E6A63" strokeWidth="2" strokeLinecap="round" />
        <path d="M12 7.5 C9.4 7.5 8.5 9.8 8.3 13 L7.2 15.2 L16.8 15.2 L15.7 13 C15.5 9.8 14.6 7.5 12 7.5 Z" fill="#D9AE4E" stroke="#34241B" strokeWidth="1.5" strokeLinejoin="round" />
        <circle cx="12" cy="16.4" r="1.4" fill="#34241B" />
      </svg>
    );
  }
  if (landmarkId === 'old_bee_house') {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} style={style} aria-hidden="true">
        <path d="M7 18 C6.5 11.5 8.5 6 12 6 C15.5 6 17.5 11.5 17 18 Z" fill="#E3B152" stroke="#34241B" strokeWidth="1.7" strokeLinejoin="round" />
        <path d="M7.5 10.5 Q12 9.2 16.5 10.5 M7.2 14 Q12 12.8 16.8 14" stroke="#8C5D23" strokeWidth="1.4" />
        <circle cx="12" cy="16.4" r="2.1" fill="#3B2718" />
        <ellipse cx="19" cy="7.5" rx="2.2" ry="1.4" fill="#FFD166" stroke="#34241B" strokeWidth="1" />
        <line x1="18.6" y1="6.3" x2="18.6" y2="8.7" stroke="#34241B" strokeWidth="0.9" />
      </svg>
    );
  }
  if (landmarkId === 'old_watermill') {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} style={style} aria-hidden="true">
        <circle cx="12" cy="12" r="7.5" fill="#9E6E46" stroke="#34241B" strokeWidth="1.6" />
        <circle cx="12" cy="12" r="3" fill="#E8D5B7" stroke="#34241B" strokeWidth="1.4" />
        <line x1="12" y1="4.5" x2="12" y2="19.5" stroke="#34241B" strokeWidth="1.5" />
        <line x1="4.5" y1="12" x2="19.5" y2="12" stroke="#34241B" strokeWidth="1.5" />
        <path d="M4 19 Q9 16.5 14 19 T22 18.5" stroke="#5A97A4" strokeWidth="1.8" strokeLinecap="round" />
      </svg>
    );
  }
  if (landmarkId === 'hollow_oak') {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} style={style} aria-hidden="true">
        <path d="M9 20 L10 12 L14 12 L15 20 Z" fill="#7A5236" stroke="#34241B" strokeWidth="1.6" strokeLinejoin="round" />
        <ellipse cx="12" cy="15.5" rx="1.6" ry="2.2" fill="#3B2418" />
        <circle cx="12" cy="9.5" r="6" fill="#5D823E" stroke="#34241B" strokeWidth="1.6" />
        <circle cx="8" cy="11" r="3.4" fill="#6F964B" stroke="#34241B" strokeWidth="1.3" />
        <circle cx="16" cy="11" r="3.4" fill="#4D6E32" stroke="#34241B" strokeWidth="1.3" />
      </svg>
    );
  }
  if (landmarkId === 'blackberry_bush') {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} style={style} aria-hidden="true">
        <circle cx="9.5" cy="12" r="5" fill="#4E7534" stroke="#34241B" strokeWidth="1.4" />
        <circle cx="14.5" cy="12" r="5" fill="#5E8B3E" stroke="#34241B" strokeWidth="1.4" />
        <circle cx="10" cy="10.5" r="2.1" fill="#4B2848" stroke="#34241B" strokeWidth="1" />
        <circle cx="14.2" cy="13.2" r="2.1" fill="#683662" stroke="#34241B" strokeWidth="1" />
        <circle cx="11.5" cy="15.5" r="1.9" fill="#4B2848" stroke="#34241B" strokeWidth="1" />
      </svg>
    );
  }
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} style={style} aria-hidden="true">
      {/* Stone archway woodland landmark silhouette */}
      <path d="M4.5 20.5 H19.5" stroke="#34241B" strokeWidth="1.8" strokeLinecap="round" />
      <path d="M6.5 20.2 V11.5 C6.5 7.4 9 4.8 12 4.8 C15 4.8 17.5 7.4 17.5 11.5 V20.2" fill="#D9C7AB" stroke="#34241B" strokeWidth="1.7" strokeLinejoin="round" />
      <path d="M9.4 20.2 V12.5 C9.4 10.6 10.5 9.2 12 9.2 C13.5 9.2 14.6 10.6 14.6 12.5 V20.2" fill="#3E3028" stroke="#34241B" strokeWidth="1.3" />
      <circle cx="12" cy="13.8" r="2.2" fill="#F0BE59" />
      <circle cx="12" cy="13.8" r="1.1" fill="#FFF7D1" />
      <path d="M12 2.4 L13.1 4.2 L12 5.4 L10.9 4.2 Z" fill="#E8A838" stroke="#34241B" strokeWidth="1.1" strokeLinejoin="round" />
    </svg>
  );
};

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

export const BossCrownIcon: React.FC<SmallIconProps> = ({ size = 16, className, style }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} style={style} aria-hidden="true">
    <path
      d="M3.2 18 L4.8 8 L9.5 12.5 L12 5.5 L14.5 12.5 L19.2 8 L20.8 18 Z"
      fill="#E8A838"
      stroke="#34241B"
      strokeWidth="1.8"
      strokeLinejoin="round"
    />
    <rect x="3.8" y="17.8" width="16.4" height="3" rx="1" fill="#C24B4A" stroke="#34241B" strokeWidth="1.4" />
    <circle cx="12" cy="5.2" r="1.4" fill="#FFF3B8" stroke="#34241B" strokeWidth="1" />
  </svg>
);

export const StagIcon: React.FC<SmallIconProps> = ({ size = 20, className, style }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} style={style} aria-hidden="true">
    {/* Branching antlers */}
    <path d="M9.5 9.5 L6.8 5.2 L4 4.2 M6.8 5.2 L7.8 2.8 M5.6 7.5 L3.2 7.2" stroke="#5A4B42" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
    <path d="M14.5 9.5 L17.2 5.2 L20 4.2 M17.2 5.2 L16.2 2.8 M18.4 7.5 L20.8 7.2" stroke="#5A4B42" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
    {/* Pale stag head silhouette */}
    <path d="M8.5 10.2 C8.5 8.2 10.2 7.5 12 7.5 C13.8 7.5 15.5 8.2 15.5 10.2 L14.4 17.5 C14 19.6 13.1 20.6 12 20.6 C10.9 20.6 10 19.6 9.6 17.5 Z" fill="#E8E1D6" stroke="#34241B" strokeWidth="1.6" strokeLinejoin="round" />
    {/* Glowing ember eyes */}
    <circle cx="10.4" cy="12.8" r="1.25" fill="#FF6B5B" />
    <circle cx="13.6" cy="12.8" r="1.25" fill="#FF6B5B" />
    <path d="M11 17.8 L12 19 L13 17.8" stroke="#34241B" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

export interface SeasonIconProps extends SmallIconProps {
  theme: SeasonTheme;
}

export const SeasonIcon: React.FC<SeasonIconProps> = ({ theme, size = 16, className, style }) => {
  if (theme === 'frost') {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} style={style} aria-hidden="true">
        <line x1="12" y1="3" x2="12" y2="21" stroke="#4F869B" strokeWidth="2.1" strokeLinecap="round" />
        <line x1="4.2" y1="7.5" x2="19.8" y2="16.5" stroke="#4F869B" strokeWidth="2.1" strokeLinecap="round" />
        <line x1="19.8" y1="7.5" x2="4.2" y2="16.5" stroke="#4F869B" strokeWidth="2.1" strokeLinecap="round" />
        <circle cx="12" cy="12" r="2.6" fill="#DCECF2" stroke="#34241B" strokeWidth="1.2" />
      </svg>
    );
  }
  if (theme === 'spring') {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} style={style} aria-hidden="true">
        {[0, 72, 144, 216, 288].map((deg) => (
          <ellipse
            key={deg}
            cx="12"
            cy="7"
            rx="3.2"
            ry="4.2"
            fill="#F4B7C2"
            stroke="#34241B"
            strokeWidth="1.1"
            transform={`rotate(${deg} 12 12)`}
          />
        ))}
        <circle cx="12" cy="12" r="2.6" fill="#F0BE59" stroke="#34241B" strokeWidth="1.2" />
      </svg>
    );
  }
  // autumn leaf
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} style={style} aria-hidden="true">
      <path
        d="M12 2.8 L14.5 7.5 L19.2 6.8 L16.8 11.2 L20.2 13.5 L15.5 15.8 L14 19 L12 17.5 L10 19 L8.5 15.8 L3.8 13.5 L7.2 11.2 L4.8 6.8 L9.5 7.5 Z"
        fill="#D47D44"
        stroke="#34241B"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      <line x1="12" y1="17.5" x2="12" y2="21.5" stroke="#34241B" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
};

export interface BoonIconProps extends SmallIconProps {
  boonId: BoonId;
}

const BOON_WATERCOLOR_ART: Record<BoonId, string> = {
  sturdy_flame: '/art/relics/sturdy_flame.jpg',
  long_light: '/art/relics/long_light.jpg',
  berry_bees: '/art/relics/berry_bees.jpg',
  healing_creek: '/art/relics/healing_creek.jpg',
  twin_acorns: '/art/relics/twin_acorns.jpg',
  fire_wave: '/art/relics/fire_wave.jpg',
  crow_berries: '/art/relics/crow_berries.jpg',
  golden_harvest: '/art/relics/golden_harvest.jpg',
  easy_fixes: '/art/relics/easy_fixes.jpg',
  quick_bell: '/art/relics/quick_bell.jpg',
  star_bonus: '/art/relics/star_bonus.jpg',
};

const RELIC_ART_CELLS: Partial<Record<RelicId, AtlasCell>> = {
  winding_curse: { src: '/art/tiles/tiles_and_relics.jpg', atlasW: 1248, atlasH: 832, x: 43, y: 450, w: 330, h: 354 },
  golden_link: { src: '/art/tiles/tiles_and_relics.jpg', atlasW: 1248, atlasH: 832, x: 458, y: 459, w: 332, h: 331 },
  overgrowth: { src: '/art/tiles/tiles_and_relics.jpg', atlasW: 1248, atlasH: 832, x: 910, y: 453, w: 250, h: 359 },
};

const RELIC_ART: Partial<Record<RelicId, string>> = {
  crow_berries: '/art/relics/crow_berries.jpg',
  royal_jelly: '/art/relics/royal_jelly.jpg',
  bouncing_acorns: '/art/relics/bouncing_acorns.jpg',
  ember_berries: '/art/relics/ember_berries.jpg',
  loop_power: '/art/relics/loop_power.jpg',
  tidebreaker: '/art/relics/tidebreaker.jpg',
};

export interface RelicArtProps {
  relicId: RelicId;
  size?: number;
  className?: string;
}

export const RelicArt: React.FC<RelicArtProps> = ({
  relicId,
  size = 96,
  className,
}) => {
  const cell = RELIC_ART_CELLS[relicId];
  const cls = className ? `ui-watercolor-art ${className}` : 'ui-watercolor-art';
  if (cell) {
    return <AtlasCellArt cell={cell} size={size} className={cls} />;
  }
  return (
    <img
      src={RELIC_ART[relicId]}
      alt=""
      width={size}
      height={size}
      aria-hidden="true"
      draggable={false}
      className={cls}
    />
  );
};

export interface BoonCardArtProps {
  boonId: BoonId;
  size?: number;
  className?: string;
}

export const BoonCardArt: React.FC<BoonCardArtProps> = ({
  boonId,
  size = 96,
  className,
}) => {
  const artUrl = BOON_WATERCOLOR_ART[boonId];
  if (!artUrl) {
    return <BoonIcon boonId={boonId} size={38} className={className} />;
  }
  return (
    <img
      src={artUrl}
      alt=""
      width={size}
      height={size}
      aria-hidden="true"
      draggable={false}
      className={className ? `ui-watercolor-art ${className}` : 'ui-watercolor-art'}
    />
  );
};

export const BoonIcon: React.FC<BoonIconProps> = ({ boonId, size = 20, className, style }) => {
  switch (boonId) {
    case 'sturdy_flame':
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} style={style} aria-hidden="true">
          <path d="M12 3.2 C15.2 6.8 17.2 9.6 17.2 13.2 C17.2 16.4 14.9 19 12 19 C9.1 19 6.8 16.4 6.8 13.2 C6.8 9.6 8.8 6.8 12 3.2 Z" fill="#F29E38" stroke="#34241B" strokeWidth="1.7" strokeLinejoin="round" />
          <path d="M12 8.2 C13.6 10.2 14.4 11.8 14.4 13.6 C14.4 15.2 13.3 16.4 12 16.4 C10.7 16.4 9.6 15.2 9.6 13.6 C9.6 11.8 10.4 10.2 12 8.2 Z" fill="#FFF3B8" />
          <line x1="9" y1="20.6" x2="15" y2="20.6" stroke="#34241B" strokeWidth="2" strokeLinecap="round" />
        </svg>
      );
    case 'long_light':
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} style={style} aria-hidden="true">
          <circle cx="12" cy="11" r="6.8" fill="#6CA6B0" stroke="#34241B" strokeWidth="1.7" />
          <path d="M12 4.2 A6.8 6.8 0 0 1 18.8 11 L12 11 Z" fill="#F0BE59" stroke="#34241B" strokeWidth="1.2" />
          <path d="M12 11 L5.2 11 A6.8 6.8 0 0 0 12 17.8 Z" fill="#E07A5F" stroke="#34241B" strokeWidth="1.2" />
          <rect x="9.6" y="17.8" width="4.8" height="3.2" rx="1" fill="#34241B" stroke="#34241B" strokeWidth="1.2" />
        </svg>
      );
    case 'berry_bees':
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} style={style} aria-hidden="true">
          <ellipse cx="9.2" cy="9" rx="3.4" ry="2.2" transform="rotate(-24 9.2 9)" fill="#EFF7FA" stroke="#34241B" strokeWidth="1.3" />
          <ellipse cx="14.8" cy="9" rx="3.4" ry="2.2" transform="rotate(24 14.8 9)" fill="#EFF7FA" stroke="#34241B" strokeWidth="1.3" />
          <ellipse cx="12" cy="14" rx="5.6" ry="4.4" fill="#F2B84B" stroke="#34241B" strokeWidth="1.7" />
          <line x1="9.8" y1="10.2" x2="9.8" y2="17.8" stroke="#34241B" strokeWidth="1.8" />
          <line x1="14.2" y1="10.2" x2="14.2" y2="17.8" stroke="#34241B" strokeWidth="1.8" />
        </svg>
      );
    case 'healing_creek':
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} style={style} aria-hidden="true">
          <path d="M3 10 Q7.5 6 12 10 T21 10" stroke="#4B96A6" strokeWidth="2.4" strokeLinecap="round" />
          <path d="M3 15 Q7.5 11 12 15 T21 15" stroke="#6FB7C4" strokeWidth="2.4" strokeLinecap="round" />
          <path d="M12 4.5 L12 7.5 M10.5 6 L13.5 6" stroke="#5B803A" strokeWidth="1.8" strokeLinecap="round" />
        </svg>
      );
    case 'twin_acorns':
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} style={style} aria-hidden="true">
          <path d="M8 6.5 C6 6.5 5 8.5 4.8 12 L3.8 14.5 L12.2 14.5 L11.2 12 C11 8.5 10 6.5 8 6.5 Z" fill="#EFC25C" stroke="#34241B" strokeWidth="1.5" strokeLinejoin="round" />
          <path d="M16 9 C14 9 13 11 12.8 14.5 L11.8 17 L20.2 17 L19.2 14.5 C19 11 18 9 16 9 Z" fill="#E39D3E" stroke="#34241B" strokeWidth="1.5" strokeLinejoin="round" />
          <circle cx="8" cy="15.8" r="1.2" fill="#34241B" />
          <circle cx="16" cy="18.3" r="1.2" fill="#34241B" />
        </svg>
      );
    case 'fire_wave':
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} style={style} aria-hidden="true">
          <circle cx="12" cy="12" r="7.5" fill="none" stroke="#D96B27" strokeWidth="1.8" strokeDasharray="3 2.5" />
          <circle cx="12" cy="12" r="4.2" fill="#FF9838" stroke="#34241B" strokeWidth="1.6" />
          <circle cx="12" cy="12" r="1.8" fill="#FFF3B8" />
        </svg>
      );
    case 'crow_berries':
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} style={style} aria-hidden="true">
          <path d="M3.5 11.5 C6.5 6 11 5.5 14.5 9.2 L12.5 13.5 C9.2 12.2 6.2 12.2 3.5 11.5 Z" fill="#4F5D75" stroke="#34241B" strokeWidth="1.6" strokeLinejoin="round" />
          <path d="M7.2 11.2 Q9.8 8.8 12.4 10" stroke="#93A3BE" strokeWidth="1.2" strokeLinecap="round" />
          <circle cx="15.2" cy="15.6" r="4.8" fill="#F0BE59" stroke="#34241B" strokeWidth="1.6" />
          <circle cx="15.2" cy="15.6" r="2.2" fill="#FFF3B8" stroke="#A87424" strokeWidth="1" />
        </svg>
      );
    case 'golden_harvest':
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} style={style} aria-hidden="true">
          <path d="M4.2 14.5 H19.8 C19 17.6 16 19.6 12 19.6 C8 19.6 5 17.6 4.2 14.5 Z" fill="#E8B94E" stroke="#34241B" strokeWidth="1.7" strokeLinejoin="round" />
          <circle cx="9.2" cy="12" r="2.8" fill="#C24B4A" stroke="#34241B" strokeWidth="1.4" />
          <circle cx="14.8" cy="12" r="2.8" fill="#C94F4E" stroke="#34241B" strokeWidth="1.4" />
          <circle cx="12" cy="9.2" r="2.9" fill="#D4574F" stroke="#34241B" strokeWidth="1.4" />
          <path d="M12 6.2 L12 3.6 M10.6 4.8 L13.4 4.8" stroke="#D9A438" strokeWidth="1.5" strokeLinecap="round" />
        </svg>
      );
    case 'easy_fixes':
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} style={style} aria-hidden="true">
          <path d="M8.5 5.2 H15.5 L14.4 7.4 H9.6 Z" fill="#5E4332" stroke="#34241B" strokeWidth="1.5" strokeLinejoin="round" />
          <rect x="7.8" y="7.4" width="8.4" height="11.2" rx="3" fill="#FFB85C" stroke="#34241B" strokeWidth="1.7" />
          <path d="M12 9.4 C13.4 11.4 14 12.8 14 14.4 C14 15.8 13.1 16.8 12 16.8 C10.9 16.8 10 15.8 10 14.4 C10 12.8 10.6 11.4 12 9.4 Z" fill="#FFF3B8" stroke="#C66B3D" strokeWidth="1" />
          <path d="M7.6 18.6 H16.4 L15.4 20.6 H8.6 Z" fill="#5E4332" stroke="#34241B" strokeWidth="1.5" strokeLinejoin="round" />
        </svg>
      );
    case 'quick_bell':
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} style={style} aria-hidden="true">
          <path d="M4.2 9.2 Q2.4 12 4.2 14.8 M19.8 9.2 Q21.6 12 19.8 14.8" stroke="#578275" strokeWidth="1.8" strokeLinecap="round" />
          <path d="M12 5.4 C8.8 5.4 7.2 8 6.9 12.2 L5.6 15.8 H18.4 L17.1 12.2 C16.8 8 15.2 5.4 12 5.4 Z" fill="#EFC25C" stroke="#34241B" strokeWidth="1.7" strokeLinejoin="round" />
          <circle cx="12" cy="17.8" r="1.9" fill="#578275" stroke="#34241B" strokeWidth="1.4" />
          <circle cx="12" cy="4.2" r="1.2" fill="#578275" stroke="#34241B" strokeWidth="1.1" />
        </svg>
      );
    case 'star_bonus':
    default:
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} style={style} aria-hidden="true">
          <path d="M8.2 20.4 L10.2 10.6 H13.8 L15.8 20.4 Z" fill="#6376B5" stroke="#34241B" strokeWidth="1.6" strokeLinejoin="round" />
          <path d="M12 3.2 L13.1 6.4 L16.3 7.5 L13.1 8.6 L12 11.8 L10.9 8.6 L7.7 7.5 L10.9 6.4 Z" fill="#FFF3B8" stroke="#34241B" strokeWidth="1.3" strokeLinejoin="round" />
          <line x1="6.8" y1="20.4" x2="17.2" y2="20.4" stroke="#34241B" strokeWidth="1.8" strokeLinecap="round" />
        </svg>
      );
  }
};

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

export interface AbilityIconProps extends SmallIconProps {
  species: SquadSpecies;
}

export const AbilityIcon: React.FC<AbilityIconProps> = ({ species, size = 16, className, style }) => {
  if (species === 'badger') {
    return <ShieldIcon size={size} className={className} style={style} />;
  }

  if (species === 'hare') {
    // Kindle Dash: warm lantern flame sweeping forward on motion trails
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} style={style} aria-hidden="true">
        <path d="M3 10 H8.5 M2.5 14 H7.5 M4 17.5 H8.5" stroke="#B56E28" strokeWidth="1.8" strokeLinecap="round" />
        <path
          d="M14.2 3.2 C16.4 6.6 19.6 9.4 19.6 13.6 C19.6 17.2 17 19.8 13.8 19.8 C10.6 19.8 8.2 17.4 8.2 14 C8.2 10.6 10.6 8.2 12.2 6.8 C12.4 8.6 13.2 9.4 13.8 9.6 C13.2 7.2 13.6 5.2 14.2 3.2 Z"
          fill="#FFB84D"
          stroke="#34241B"
          strokeWidth="1.7"
          strokeLinejoin="round"
        />
        <path
          d="M14.2 10.6 C15.4 12.1 16.4 13.4 16.4 15 C16.4 16.6 15.2 17.8 13.8 17.8 C12.4 17.8 11.4 16.6 11.4 15 C11.4 13.4 12.6 12.1 14.2 10.6 Z"
          fill="#FFF6C8"
        />
        <circle cx="20.4" cy="6.6" r="1.4" fill="#FFF3B0" stroke="#34241B" strokeWidth="0.9" />
      </svg>
    );
  }

  if (species === 'otter') {
    // Spear & Creek Ripple Wave
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} style={style} aria-hidden="true">
        <line x1="4" y1="19" x2="17" y2="6" stroke="#7A4F2C" strokeWidth="2.6" strokeLinecap="round" />
        <path d="M14.5 6.5 L20.5 3.5 L17.5 9.5 Z" fill="#C4D4DB" stroke="#34241B" strokeWidth="1.5" strokeLinejoin="round" />
        <path d="M3 16.5 Q7 13.2 11 16.5 T19 16.5" stroke="#4B96A6" strokeWidth="2.2" strokeLinecap="round" />
        <path d="M5.5 20 Q9.5 17.4 13.5 20 T20.5 20" stroke="#7EC4D1" strokeWidth="1.6" strokeLinecap="round" />
      </svg>
    );
  }

  // Squirrel Acorn Volley
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} style={style} aria-hidden="true">
      <g transform="translate(8, 13) rotate(-24)">
        <ellipse cx="0" cy="1.2" rx="3.4" ry="4.2" fill="#E3A43B" stroke="#34241B" strokeWidth="1.5" />
        <path d="M-3.9 -1.2 Q0 -4.8 3.9 -1.2 Z" fill="#6F492A" stroke="#34241B" strokeWidth="1.3" />
      </g>
      <g transform="translate(15.5, 8.5) rotate(18)">
        <ellipse cx="0" cy="1.2" rx="3.2" ry="3.8" fill="#F0BE59" stroke="#34241B" strokeWidth="1.4" />
        <path d="M-3.7 -1 Q0 -4.3 3.7 -1 Z" fill="#6F492A" stroke="#34241B" strokeWidth="1.2" />
      </g>
      <path d="M4 6 Q7.5 3.5 10.5 5" stroke="#B47633" strokeWidth="1.4" strokeLinecap="round" strokeDasharray="2 2" />
      <path d="M12.5 18 Q16.5 16 19.5 13" stroke="#B47633" strokeWidth="1.4" strokeLinecap="round" strokeDasharray="2 2" />
    </svg>
  );
};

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

export interface SpellCardArtProps {
  spellId: SpellCardId;
  size?: number;
  className?: string;
}

export const SpellCardArt: React.FC<SpellCardArtProps> = ({
  spellId,
  size = 54,
  className,
}) => {
  const id = useSafeId(`spell-${spellId}`);
  const ink = '#34241B';

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      className={className}
      aria-hidden="true"
      style={{ display: 'block' }}
    >
      <defs>
        <linearGradient id={`${id}-night`} x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#1F2238" />
          <stop offset="100%" stopColor="#383E62" />
        </linearGradient>
        <radialGradient id={`${id}-flare`} cx="50%" cy="44%" r="52%">
          <stop offset="0%" stopColor="#FFFCE0" />
          <stop offset="38%" stopColor="#FFD26A" stopOpacity="0.9" />
          <stop offset="72%" stopColor="#E07D32" stopOpacity="0.42" />
          <stop offset="100%" stopColor="#E07D32" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={`${id}-creek`} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#9ED5DF" />
          <stop offset="52%" stopColor="#4F9DA6" />
          <stop offset="100%" stopColor="#2B6773" />
        </linearGradient>
        <linearGradient id={`${id}-bell-bg`} x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#F8E7C2" />
          <stop offset="100%" stopColor="#DCC08E" />
        </linearGradient>
        <linearGradient id={`${id}-ember-bg`} x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#3A2724" />
          <stop offset="100%" stopColor="#6D3D24" />
        </linearGradient>
        <clipPath id={`${id}-frame`}>
          <rect x="3" y="3" width="58" height="58" rx="9" />
        </clipPath>
      </defs>

      <g clipPath={`url(#${id}-frame)`} strokeLinecap="round" strokeLinejoin="round">
        {spellId === 'signal_flare' && (
          <>
            <rect x="3" y="3" width="58" height="58" fill={`url(#${id}-night)`} />
            <circle cx="32" cy="27" r="24" fill={`url(#${id}-flare)`} />
            {/* Rising trail */}
            <path d="M22 57 Q27 42 32 29" stroke="#F6C86E" strokeWidth="2.8" strokeDasharray="3.2 2.4" />
            {/* Starburst rays */}
            <path d="M32 7 L34.5 22 L49 16 L38 26 L53 31 L37 32 L43 46 L32 35 L21 46 L27 32 L11 31 L26 26 L15 16 L29.5 22 Z" fill="#FFE692" stroke={ink} strokeWidth="1.7" />
            <circle cx="32" cy="27" r="6" fill="#FFFDF0" stroke="#C96F34" strokeWidth="1.4" />
            {/* Pine silhouette horizon */}
            <path d="M3 54 L11 45 L17 53 L26 47 L35 55 L46 44 L55 52 L61 47 L61 61 L3 61 Z" fill="#1C1A2A" />
          </>
        )}

        {spellId === 'bell_shock' && (
          <>
            <rect x="3" y="3" width="58" height="58" fill={`url(#${id}-bell-bg)`} />
            {/* Golden shockwave arcs */}
            <path d="M12 22 C7 30 7 40 13 48" stroke="#E07D32" strokeWidth="3.2" fill="none" opacity="0.85" />
            <path d="M52 22 C57 30 57 40 51 48" stroke="#E07D32" strokeWidth="3.2" fill="none" opacity="0.85" />
            <path d="M17 26 C13.5 31.5 13.5 38.5 18 44" stroke="#F6C453" strokeWidth="2.6" fill="none" />
            <path d="M47 26 C50.5 31.5 50.5 38.5 46 44" stroke="#F6C453" strokeWidth="2.6" fill="none" />
            {/* Brass woodland bell */}
            <path d="M27 14 C27 9 37 9 37 14" stroke={ink} strokeWidth="2.4" fill="none" />
            <path d="M32 14 C22 14 20 23 19 36 L14 44 L50 44 L45 36 C44 23 42 14 32 14 Z" fill="#E8B955" stroke={ink} strokeWidth="2.3" />
            <path d="M25 19 C23 23 22 30 21.5 37" stroke="#FFF4CC" strokeWidth="2.2" fill="none" opacity="0.85" />
            <ellipse cx="32" cy="44" rx="18" ry="3.6" fill="#C48F35" stroke={ink} strokeWidth="2" />
            <circle cx="32" cy="48.5" r="4.5" fill="#9A683D" stroke={ink} strokeWidth="2" />
            {/* Impact sparks */}
            <path d="M21 53 L24 51 M43 53 L40 51 M32 56 L32 58.5" stroke="#B85C24" strokeWidth="2" />
          </>
        )}

        {spellId === 'creek_surge' && (
          <>
            <rect x="3" y="3" width="58" height="58" fill="#D5ECEF" />
            {/* Distant reeds */}
            <path d="M12 46 L9 24 M15 46 L14 29 M52 46 L55 26" stroke="#4D784B" strokeWidth="2.2" />
            {/* Curling teal wave */}
            <path
              d="M3 50 C10 38 19 20 35 17 C45 15 51 22 46 31 C42 38 33 34 34 27 C34.5 23 39 22 40 25 C46 21 54 29 61 38 L61 61 L3 61 Z"
              fill={`url(#${id}-creek)`}
              stroke={ink}
              strokeWidth="2.1"
            />
            {/* Foam crest highlights */}
            <path d="M18 33 C24 23 34 19 42 20" stroke="#F4FCFD" strokeWidth="2.8" fill="none" />
            <path d="M8 50 Q20 43 34 50 T58 49" stroke="#E4F7FA" strokeWidth="2" fill="none" />
            <circle cx="48" cy="18" r="3" fill="#F4FCFD" stroke="#2B6773" strokeWidth="1.2" />
            <circle cx="53" cy="24" r="2.2" fill="#F4FCFD" stroke="#2B6773" strokeWidth="1.1" />
            <circle cx="41" cy="13" r="1.8" fill="#F4FCFD" stroke="#2B6773" strokeWidth="1" />
          </>
        )}

        {spellId === 'kindle' && (
          <>
            <rect x="3" y="3" width="58" height="58" fill={`url(#${id}-ember-bg)`} />
            <circle cx="32" cy="30" r="22" fill={`url(#${id}-flare)`} />
            {/* Rising amber sparks */}
            <circle cx="20" cy="17" r="2.4" fill="#FFE8A3" />
            <circle cx="45" cy="14" r="2" fill="#FFB85C" />
            <circle cx="38" cy="9" r="1.5" fill="#FFF8D2" />
            <circle cx="16" cy="28" r="1.6" fill="#FFB85C" />
            <circle cx="48" cy="26" r="2.1" fill="#FFE8A3" />
            {/* Lantern brass saucer & wick */}
            <rect x="18" y="45" width="28" height="7" rx="3" fill="#9A683D" stroke={ink} strokeWidth="2" />
            <path d="M29 45 L35 45 L34 39 L30 39 Z" fill="#4A382E" stroke={ink} strokeWidth="1.8" />
            {/* Bright flame */}
            <path d="M32 14 C34 22 43 26 42 35 C41.5 41 37 44 32 44 C27 44 22.5 41 22 35 C21 26 28 22 32 14 Z" fill="#E07D32" stroke={ink} strokeWidth="2" />
            <path d="M32 22 C33.5 27 38 30 37.5 35.5 C37 39.5 34.8 41.5 32 41.5 C29.2 41.5 27 39.5 26.5 35.5 C26 30 30.5 27 32 22 Z" fill="#FFE8A3" />
            <ellipse cx="32" cy="36.5" rx="3" ry="4" fill="#FFFDF2" />
          </>
        )}
      </g>

      <rect x="3" y="3" width="58" height="58" rx="9" fill="none" stroke={ink} strokeWidth="2.6" />
    </svg>
  );
};

// The atlas is painted on white paper. Clip the square inside the outer SVG
// so a wide card window can never reveal a neighboring illustration.
const SPOTS = {
  fireline: 0, acorn_volley: 1, berry_bait: 2, loose_swarm: 3,
  bell_stun: 4, harvest_patch: 5, shift_fire: 6, snuff_draw: 7,
  echo_tactic: 8, empty_path: 9, crossfire: 10, last_light: 11,
  burning_road: 12, thorn_garden: 13, great_swarm: 14, fire: 15,
} satisfies Record<TonightEffectKind | ActionId | RunRuleId | 'fire', number>;

function PaintedSpot({ id, size = 20, className = '', style }: SmallIconProps & { id: keyof typeof SPOTS }) {
  const index = SPOTS[id];
  return (
    <svg width={size} height={size} viewBox="0 0 1 1" aria-hidden="true"
      className={`painted-spot ${className}`} style={style}>
      <svg width="1" height="1" overflow="hidden">
        <image href="/art/storybook/spots.jpg" width="4" height="4" x={-(index % 4)} y={-Math.floor(index / 4)} />
      </svg>
    </svg>
  );
}

export interface TacticCardArtProps extends SmallIconProps {
  tacticId: TonightEffectKind;
}

export const TacticCardArt: React.FC<TacticCardArtProps> = ({ tacticId, ...props }) =>
  <PaintedSpot id={tacticId} size={54} {...props} />;

export interface ActionCardArtProps extends SmallIconProps {
  actionId: ActionId;
}

export const ActionCardArt: React.FC<ActionCardArtProps> = ({ actionId, ...props }) =>
  <PaintedSpot id={actionId} size={54} {...props} />;

export interface RunRuleIconProps extends SmallIconProps {
  ruleId: RunRuleId;
}

export const RunRuleIcon: React.FC<RunRuleIconProps> = ({ ruleId, ...props }) =>
  <PaintedSpot id={ruleId} {...props} />;
