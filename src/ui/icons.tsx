import React, { useId } from 'react';
import type { BoonId, CardTileKind, LandmarkKind, SeasonTheme, SquadSpecies } from '../game/types';

function useSafeId(prefix: string): string {
  const raw = useId();
  return `${prefix}-${raw.replace(/[^a-zA-Z0-9_-]/g, '')}`;
}

export interface SquadPortraitProps {
  species: SquadSpecies;
  knockedOut?: boolean;
  active?: boolean;
  size?: number;
  className?: string;
}

const SQUAD_WATERCOLOR_ART: Record<SquadSpecies, string> = {
  badger: '/art/squads/badger.jpg',
  hare: '/art/squads/hare.jpg',
  otter: '/art/squads/otter.jpg',
  squirrel: '/art/squads/squirrel.jpg',
};

export const SquadPortrait: React.FC<SquadPortraitProps> = ({
  species,
  knockedOut = false,
  active = false,
  size = 48,
  className,
}) => {
  const artUrl = SQUAD_WATERCOLOR_ART[species];
  return (
    <span
      aria-hidden="true"
      className={[
        'hl-squad-watercolor',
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

export const SquadPortraitSvgFallback: React.FC<SquadPortraitProps> = ({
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

export interface TileCardArtProps {
  tileId: CardTileKind;
  size?: number;
  className?: string;
}

const TILE_WATERCOLOR_ART: Record<CardTileKind, string> = {
  cobble_path: '/art/tiles/cobble_path.jpg',
  lantern_post: '/art/tiles/lantern_post.jpg',
  squirrel_belfry: '/art/tiles/squirrel_belfry.jpg',
  berry_patch: '/art/tiles/berry_patch.jpg',
  bramble_hedge: '/art/tiles/bramble_hedge.jpg',
  hearth_brazier: '/art/tiles/hearth_brazier.jpg',
  bee_hive: '/art/tiles/bee_hive.jpg',
};

export const TileCardArt: React.FC<TileCardArtProps> = ({
  tileId,
  size = 54,
  className,
}) => {
  const artUrl = TILE_WATERCOLOR_ART[tileId];
  const id = useSafeId(`tile-${tileId}`);
  const ink = '#34241B';

  if (artUrl) {
    return (
      <img
        src={artUrl}
        alt=""
        width={size}
        height={size}
        aria-hidden="true"
        draggable={false}
        className={className ? `hl-watercolor-art ${className}` : 'hl-watercolor-art'}
      />
    );
  }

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
        {tileId === 'cobble_path' && (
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

        {tileId === 'lantern_post' && (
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

        {tileId === 'squirrel_belfry' && (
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

        {tileId === 'bramble_hedge' && (
          <>
            <rect x="3" y="3" width="58" height="58" fill="#CFDBAE" />
            {/* Meadow band */}
            <path d="M3 46 Q32 42 61 47 L61 61 L3 61 Z" fill="#87A65E" />

            {/* Mossy cobblestones at base */}
            <ellipse cx="16" cy="49" rx="7" ry="4" fill="#9A9A8C" stroke={ink} strokeWidth="1.7" />
            <ellipse cx="32" cy="51" rx="8.5" ry="4.5" fill="#A9A898" stroke={ink} strokeWidth="1.7" />
            <ellipse cx="48" cy="49" rx="7" ry="4" fill="#949486" stroke={ink} strokeWidth="1.7" />
            <path d="M12 46 Q16 44 20 46 M27 48 Q32 46 37 48" stroke="#6E9448" strokeWidth="2.2" />

            {/* Dense tangled briar mass */}
            <path
              d="M9 44 C7 30 16 17 28 19 C36 13 51 17 55 31 C58 40 52 46 44 46 L17 46 C12 46 10 46 9 44 Z"
              fill="#466335"
              stroke={ink}
              strokeWidth="2.3"
            />
            <circle cx="23" cy="33" r="8" fill="#587A40" stroke={ink} strokeWidth="1.5" />
            <circle cx="38" cy="31" r="9" fill="#5D8043" stroke={ink} strokeWidth="1.5" />

            {/* Tangled woody thorny vines */}
            <path d="M11 39 C21 25 35 42 52 24" fill="none" stroke="#6A4A2E" strokeWidth="2.8" />
            <path d="M14 27 C27 43 41 18 54 39" fill="none" stroke="#533822" strokeWidth="2.6" />
            {/* Crisp ink thorns */}
            <path d="M19 30 L17 25 L22 28" fill="#D5C4A2" stroke={ink} strokeWidth="1.2" />
            <path d="M31 28 L33 21 L35 28" fill="#D5C4A2" stroke={ink} strokeWidth="1.2" />
            <path d="M44 29 L48 24 L47 31" fill="#D5C4A2" stroke={ink} strokeWidth="1.2" />
            <path d="M26 39 L24 44 L29 41" fill="#D5C4A2" stroke={ink} strokeWidth="1.2" />
            <path d="M41 37 L44 43 L38 40" fill="#D5C4A2" stroke={ink} strokeWidth="1.2" />

            {/* Subtle dusty rose briar blossoms */}
            <circle cx="20" cy="24" r="2.2" fill="#E39CA0" stroke={ink} strokeWidth="1.1" />
            <circle cx="43" cy="22" r="2.2" fill="#E39CA0" stroke={ink} strokeWidth="1.1" />
            <circle cx="31" cy="36" r="1.8" fill="#E39CA0" stroke={ink} strokeWidth="1" />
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
    </svg>
  );
};

interface SmallIconProps {
  size?: number;
  className?: string;
  style?: React.CSSProperties;
}

export const HearthIcon: React.FC<SmallIconProps> = ({ size = 20, className, style }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} style={style} aria-hidden="true">
    <path d="M4 20 L4 11 C4 6.5 7.6 3 12 3 C16.4 3 20 6.5 20 11 L20 20 Z" fill="#9A634C" stroke="#34241B" strokeWidth="1.8" strokeLinejoin="round" />
    <path d="M7.2 20 L7.2 12.2 C7.2 9.4 9.3 7.2 12 7.2 C14.7 7.2 16.8 9.4 16.8 12.2 L16.8 20 Z" fill="#3A261E" stroke="#34241B" strokeWidth="1.3" />
    <path d="M12 9.2 C13.8 11.4 15.2 13.4 15.2 15.6 C15.2 17.7 13.7 19.2 12 19.2 C10.3 19.2 8.8 17.7 8.8 15.6 C8.8 13.4 10.2 11.4 12 9.2 Z" fill="#FF9838" />
    <path d="M12 12.2 C13.1 13.6 13.8 14.8 13.8 16.2 C13.8 17.5 13 18.4 12 18.4 C11 18.4 10.2 17.5 10.2 16.2 C10.2 14.8 10.9 13.6 12 12.2 Z" fill="#FFF0B8" />
    <rect x="2.5" y="19" width="19" height="2.6" rx="1" fill="#6E4432" stroke="#34241B" strokeWidth="1.4" />
  </svg>
);

export const BerryIcon: React.FC<SmallIconProps> = ({ size = 20, className, style }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} style={style} aria-hidden="true">
    <path d="M11 8 C8 4 4.5 4.2 4.5 7.5 C7 8.6 9.2 8.8 11 8 Z" fill="#7E9A54" stroke="#34241B" strokeWidth="1.4" strokeLinejoin="round" />
    <path d="M12.5 8 C15 4 19 4.5 19.5 7.8 C16.8 8.9 14.3 9 12.5 8 Z" fill="#7CA650" stroke="#34241B" strokeWidth="1.4" strokeLinejoin="round" />
    <circle cx="9.2" cy="14.5" r="5" fill="#C24B4A" stroke="#34241B" strokeWidth="1.6" />
    <circle cx="15.2" cy="15.5" r="4.8" fill="#CF494E" stroke="#34241B" strokeWidth="1.6" />
    <circle cx="7.7" cy="13" r="1.3" fill="#F8C6C3" />
    <circle cx="13.8" cy="14" r="1.3" fill="#F8C6C3" />
  </svg>
);

export const BellIcon: React.FC<SmallIconProps> = ({ size = 20, className, style }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} style={style} aria-hidden="true">
    <path d="M3.5 9.5 Q2 12 3.5 14.5 M20.5 9.5 Q22 12 20.5 14.5" stroke="#FFE2A3" strokeWidth="1.6" strokeLinecap="round" opacity="0.85" />
    <path d="M10.5 4.2 C10.5 3.1 13.5 3.1 13.5 4.2 L13.5 5.6 L10.5 5.6 Z" fill="#D6A13C" stroke="#34241B" strokeWidth="1.4" />
    <path d="M12 5.4 C8.2 5.4 6.5 8.2 6.2 12.8 L4.8 16.5 L19.2 16.5 L17.8 12.8 C17.5 8.2 15.8 5.4 12 5.4 Z" fill="#EFC25C" stroke="#34241B" strokeWidth="1.7" strokeLinejoin="round" />
    <path d="M8.8 14.5 L9.8 9" stroke="#FFF2C4" strokeWidth="1.5" strokeLinecap="round" opacity="0.8" />
    <circle cx="12" cy="18.2" r="2.1" fill="#A87424" stroke="#34241B" strokeWidth="1.5" />
  </svg>
);

export const TetherIcon: React.FC<SmallIconProps> = ({ size = 20, className, style }) => (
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
  if (landmarkId === 'sunken_bell_shrine') {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} style={style} aria-hidden="true">
        <path d="M4 18.5 Q8 16.5 12 18.5 T20 18.5" stroke="#5A97A4" strokeWidth="2" strokeLinecap="round" />
        <path d="M6.5 17 L6.5 9.5 Q12 4.5 17.5 9.5 L17.5 17" fill="none" stroke="#6E6A63" strokeWidth="2" strokeLinecap="round" />
        <path d="M12 7.5 C9.4 7.5 8.5 9.8 8.3 13 L7.2 15.2 L16.8 15.2 L15.7 13 C15.5 9.8 14.6 7.5 12 7.5 Z" fill="#D9AE4E" stroke="#34241B" strokeWidth="1.5" strokeLinejoin="round" />
        <circle cx="12" cy="16.4" r="1.4" fill="#34241B" />
      </svg>
    );
  }
  if (landmarkId === 'old_apiary') {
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
  if (landmarkId === 'abandoned_watermill') {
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
  if (landmarkId === 'ancient_hollow_oak') {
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
  if (landmarkId === 'wild_blackberry_thicket') {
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
      stroke="#34241B"
      strokeWidth="1.8"
      strokeLinejoin="round"
    />
    <path d="M5.5 4.2 C5.5 3.4 6.1 2.8 7.2 2.8 L9.2 2.8 L9.2 21.1 L7.2 21.1 C6.2 21.1 5.5 20.4 5.5 19.4 Z" fill="#E3D4BC" stroke="#34241B" strokeWidth="1.2" />
    <path d="M13.5 2.8 L16.2 2.8 L16.2 10.6 L14.85 9.2 L13.5 10.6 Z" fill="#578275" stroke="#34241B" strokeWidth="1.1" strokeLinejoin="round" />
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
  braided_wick: '/art/boons/braided_wick.jpg',
  stained_glass: '/art/boons/stained_glass.jpg',
  briar_apiaries: '/art/boons/briar_apiaries.jpg',
  river_current: '/art/boons/river_current.jpg',
  twin_bellringers: '/art/boons/twin_bellringers.jpg',
  hearth_embers: '/art/boons/hearth_embers.jpg',
  briar_blood: '/art/boons/briar_blood.jpg',
  crows_tithe: '/art/boons/crows_tithe.jpg',
  gilded_feast: '/art/boons/gilded_feast.jpg',
  long_ember: '/art/boons/long_ember.jpg',
  wayfarers_bell: '/art/boons/wayfarers_bell.jpg',
  starlit_spire: '/art/boons/starlit_spire.jpg',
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
      className={className ? `hl-watercolor-art ${className}` : 'hl-watercolor-art'}
    />
  );
};

export const BoonIcon: React.FC<BoonIconProps> = ({ boonId, size = 20, className, style }) => {
  switch (boonId) {
    case 'braided_wick':
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} style={style} aria-hidden="true">
          <path d="M12 3.2 C15.2 6.8 17.2 9.6 17.2 13.2 C17.2 16.4 14.9 19 12 19 C9.1 19 6.8 16.4 6.8 13.2 C6.8 9.6 8.8 6.8 12 3.2 Z" fill="#F29E38" stroke="#34241B" strokeWidth="1.7" strokeLinejoin="round" />
          <path d="M12 8.2 C13.6 10.2 14.4 11.8 14.4 13.6 C14.4 15.2 13.3 16.4 12 16.4 C10.7 16.4 9.6 15.2 9.6 13.6 C9.6 11.8 10.4 10.2 12 8.2 Z" fill="#FFF3B8" />
          <line x1="9" y1="20.6" x2="15" y2="20.6" stroke="#34241B" strokeWidth="2" strokeLinecap="round" />
        </svg>
      );
    case 'stained_glass':
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} style={style} aria-hidden="true">
          <circle cx="12" cy="11" r="6.8" fill="#6CA6B0" stroke="#34241B" strokeWidth="1.7" />
          <path d="M12 4.2 A6.8 6.8 0 0 1 18.8 11 L12 11 Z" fill="#F0BE59" stroke="#34241B" strokeWidth="1.2" />
          <path d="M12 11 L5.2 11 A6.8 6.8 0 0 0 12 17.8 Z" fill="#E07A5F" stroke="#34241B" strokeWidth="1.2" />
          <rect x="9.6" y="17.8" width="4.8" height="3.2" rx="1" fill="#34241B" stroke="#34241B" strokeWidth="1.2" />
        </svg>
      );
    case 'briar_apiaries':
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} style={style} aria-hidden="true">
          <ellipse cx="9.2" cy="9" rx="3.4" ry="2.2" transform="rotate(-24 9.2 9)" fill="#EFF7FA" stroke="#34241B" strokeWidth="1.3" />
          <ellipse cx="14.8" cy="9" rx="3.4" ry="2.2" transform="rotate(24 14.8 9)" fill="#EFF7FA" stroke="#34241B" strokeWidth="1.3" />
          <ellipse cx="12" cy="14" rx="5.6" ry="4.4" fill="#F2B84B" stroke="#34241B" strokeWidth="1.7" />
          <line x1="9.8" y1="10.2" x2="9.8" y2="17.8" stroke="#34241B" strokeWidth="1.8" />
          <line x1="14.2" y1="10.2" x2="14.2" y2="17.8" stroke="#34241B" strokeWidth="1.8" />
        </svg>
      );
    case 'river_current':
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} style={style} aria-hidden="true">
          <path d="M3 10 Q7.5 6 12 10 T21 10" stroke="#4B96A6" strokeWidth="2.4" strokeLinecap="round" />
          <path d="M3 15 Q7.5 11 12 15 T21 15" stroke="#6FB7C4" strokeWidth="2.4" strokeLinecap="round" />
          <path d="M12 4.5 L12 7.5 M10.5 6 L13.5 6" stroke="#5B803A" strokeWidth="1.8" strokeLinecap="round" />
        </svg>
      );
    case 'twin_bellringers':
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} style={style} aria-hidden="true">
          <path d="M8 6.5 C6 6.5 5 8.5 4.8 12 L3.8 14.5 L12.2 14.5 L11.2 12 C11 8.5 10 6.5 8 6.5 Z" fill="#EFC25C" stroke="#34241B" strokeWidth="1.5" strokeLinejoin="round" />
          <path d="M16 9 C14 9 13 11 12.8 14.5 L11.8 17 L20.2 17 L19.2 14.5 C19 11 18 9 16 9 Z" fill="#E39D3E" stroke="#34241B" strokeWidth="1.5" strokeLinejoin="round" />
          <circle cx="8" cy="15.8" r="1.2" fill="#34241B" />
          <circle cx="16" cy="18.3" r="1.2" fill="#34241B" />
        </svg>
      );
    case 'hearth_embers':
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} style={style} aria-hidden="true">
          <circle cx="12" cy="12" r="7.5" fill="none" stroke="#D96B27" strokeWidth="1.8" strokeDasharray="3 2.5" />
          <circle cx="12" cy="12" r="4.2" fill="#FF9838" stroke="#34241B" strokeWidth="1.6" />
          <circle cx="12" cy="12" r="1.8" fill="#FFF3B8" />
        </svg>
      );
    case 'briar_blood':
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} style={style} aria-hidden="true">
          <path d="M12 3.4 C15.2 7.2 17.8 10.6 17.8 14.2 C17.8 17.6 15.2 20.2 12 20.2 C8.8 20.2 6.2 17.6 6.2 14.2 C6.2 10.6 8.8 7.2 12 3.4 Z" fill="#8D3B43" stroke="#34241B" strokeWidth="1.7" strokeLinejoin="round" />
          <path d="M9.6 13.8 C10.6 11.4 12.6 9.8 14.4 9" stroke="#F4B6BC" strokeWidth="1.4" strokeLinecap="round" opacity="0.85" />
          <path d="M5.5 11.5 L8.2 12.4 L6.4 14.6" fill="#C24B4A" stroke="#34241B" strokeWidth="1.3" strokeLinejoin="round" />
          <path d="M18.5 11.5 L15.8 12.4 L17.6 14.6" fill="#C24B4A" stroke="#34241B" strokeWidth="1.3" strokeLinejoin="round" />
        </svg>
      );
    case 'crows_tithe':
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} style={style} aria-hidden="true">
          <path d="M3.5 11.5 C6.5 6 11 5.5 14.5 9.2 L12.5 13.5 C9.2 12.2 6.2 12.2 3.5 11.5 Z" fill="#4F5D75" stroke="#34241B" strokeWidth="1.6" strokeLinejoin="round" />
          <path d="M7.2 11.2 Q9.8 8.8 12.4 10" stroke="#93A3BE" strokeWidth="1.2" strokeLinecap="round" />
          <circle cx="15.2" cy="15.6" r="4.8" fill="#F0BE59" stroke="#34241B" strokeWidth="1.6" />
          <circle cx="15.2" cy="15.6" r="2.2" fill="#FFF3B8" stroke="#A87424" strokeWidth="1" />
        </svg>
      );
    case 'gilded_feast':
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} style={style} aria-hidden="true">
          <path d="M4.2 14.5 H19.8 C19 17.6 16 19.6 12 19.6 C8 19.6 5 17.6 4.2 14.5 Z" fill="#E8B94E" stroke="#34241B" strokeWidth="1.7" strokeLinejoin="round" />
          <circle cx="9.2" cy="12" r="2.8" fill="#C24B4A" stroke="#34241B" strokeWidth="1.4" />
          <circle cx="14.8" cy="12" r="2.8" fill="#C94F4E" stroke="#34241B" strokeWidth="1.4" />
          <circle cx="12" cy="9.2" r="2.9" fill="#D4574F" stroke="#34241B" strokeWidth="1.4" />
          <path d="M12 6.2 L12 3.6 M10.6 4.8 L13.4 4.8" stroke="#D9A438" strokeWidth="1.5" strokeLinecap="round" />
        </svg>
      );
    case 'long_ember':
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} style={style} aria-hidden="true">
          <path d="M8.5 5.2 H15.5 L14.4 7.4 H9.6 Z" fill="#5E4332" stroke="#34241B" strokeWidth="1.5" strokeLinejoin="round" />
          <rect x="7.8" y="7.4" width="8.4" height="11.2" rx="3" fill="#FFB85C" stroke="#34241B" strokeWidth="1.7" />
          <path d="M12 9.4 C13.4 11.4 14 12.8 14 14.4 C14 15.8 13.1 16.8 12 16.8 C10.9 16.8 10 15.8 10 14.4 C10 12.8 10.6 11.4 12 9.4 Z" fill="#FFF3B8" stroke="#C66B3D" strokeWidth="1" />
          <path d="M7.6 18.6 H16.4 L15.4 20.6 H8.6 Z" fill="#5E4332" stroke="#34241B" strokeWidth="1.5" strokeLinejoin="round" />
        </svg>
      );
    case 'wayfarers_bell':
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} style={style} aria-hidden="true">
          <path d="M4.2 9.2 Q2.4 12 4.2 14.8 M19.8 9.2 Q21.6 12 19.8 14.8" stroke="#578275" strokeWidth="1.8" strokeLinecap="round" />
          <path d="M12 5.4 C8.8 5.4 7.2 8 6.9 12.2 L5.6 15.8 H18.4 L17.1 12.2 C16.8 8 15.2 5.4 12 5.4 Z" fill="#EFC25C" stroke="#34241B" strokeWidth="1.7" strokeLinejoin="round" />
          <circle cx="12" cy="17.8" r="1.9" fill="#578275" stroke="#34241B" strokeWidth="1.4" />
          <circle cx="12" cy="4.2" r="1.2" fill="#578275" stroke="#34241B" strokeWidth="1.1" />
        </svg>
      );
    case 'starlit_spire':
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
