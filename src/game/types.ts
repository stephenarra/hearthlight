import type { Relic } from './rules';

export type GamePhase =
  | 'TITLE'
  | 'DAY_PHASE'
  | 'NIGHT_PHASE'
  | 'DAWN_PHASE'
  | 'VICTORY'
  | 'GAME_OVER';

export type TerrainKind = 'wilderness' | 'village' | 'creek';

export type TileKind =
  | 'meadow'
  | 'fire'
  | 'path'
  | 'bridge'
  | 'lantern'
  | 'acorn_tower'
  | 'beehive';

export type CardTileKind =
  | 'path'
  | 'lantern'
  | 'acorn_tower'
  | 'beehive';

export type SquadSpecies = 'badger' | 'hare' | 'otter' | 'squirrel';
export type BossEnemyKind = 'pale_stag' | 'root_brute';

/** One of these is rolled per run and replaces part of the Weasels from day 3. */
export type RunRaiderKind = 'boar' | 'mole';

export type EnemyKind = 'weasel' | 'raccoon' | RunRaiderKind | BossEnemyKind;

export type SeasonTheme = 'autumn' | 'frost' | 'spring';

export type MapArchetype =
  | 'winding_creek'
  | 'forked_river'
  | 'high_hill'
  | 'corner_refuge'
  | 'twin_bridges'
  | 'open_clearing'
  | 'twin_isles'
  | 'stone_gorge'
  | 'ancient_causeway'
  | 'mire_pools'
  | 'third_path';

export type EdgeSide = 'north' | 'south' | 'east' | 'west';

export interface GridPos {
  x: number;
  y: number;
}

export interface TileNode {
  gridPos: GridPos;
  terrain: TerrainKind;
  tileId: TileKind;
  placed: boolean; // part of the cleared/built village footprint
  elevation: number; // subtle height variation (0 for water, 0.08–0.32 for land/high ground)
  hp: number;
  maxHp: number;
  baseLightRadius: number;
  currentLightRadius: number; // smoothly tweened for shader bloom/drain
  isConnectedToFire: boolean;
  linkedNeighbors: GridPos[];
  placedAtTime: number; // simulation/visual timestamp for drop-in bounce
  /** High ground: the path goes around it, buildings can stand on it. */
  isCliff?: boolean;
  /** A piece of the great tree. Nothing can be built here. */
  relic?: Relic;
  /** Thorns. Only the path can cross them. */
  isBramble?: boolean;
  variant: number; // deterministic 0..1 visual seed
}

export interface LightLink {
  id: string; // canonical sorted "x1,y1-x2,y2"
  from: GridPos;
  to: GridPos;
  isLit: boolean;
  snappedAt: number | null; // visual timestamp when snapped
  createdAt: number; // visual timestamp when linked
}

export interface TileCard {
  uid: string;
  tileId: CardTileKind;
  name: string;
  shortDesc: string;
}

/** Only the parked squad models in `unitMeshes.ts` use this. */
export interface SquadState {
  id: string;
  species: SquadSpecies;
  pos: { x: number; y: number }; // continuous grid-space coords (e.g. 5.0, 5.0)
  path: GridPos[];
  hp: number;
  maxHp: number;
  attackCooldown: number;
  isKnockedOut: boolean;
  shieldwallActive: boolean;
  facingAngle: number; // radians
  attackAnimTimer: number;
  hitFlashTimer: number;
}

export interface EnemyState {
  id: string;
  kind: EnemyKind;
  pos: { x: number; y: number }; // continuous grid coords
  path: GridPos[];
  pathIndex: number;
  hp: number;
  maxHp: number;
  moveSpeed: number;
  facingAngle: number;
  hitFlashTimer: number;
  isBoss?: boolean;
  /** Mole only: true while tunnelling (cannot be targeted, hurt, slowed or trapped). */
  burrowed?: boolean;
  /** Mole only: index into `path` of the tile where it comes up. */
  surfaceIndex?: number;
}


export interface Projectile {
  id: string;
  kind: 'acorn';
  from: { x: number; y: number };
  to: { x: number; y: number };
  progress: number; // 0..1
  duration: number;
  arcHeight: number;
  targetEnemyId: string | null;
}

export interface SpawnGroupPlan {
  edge: EdgeSide;
  spawnTile: GridPos;
  enemyCounts: Partial<Record<EnemyKind, number>>;
  previewPaths: Partial<Record<EnemyKind, GridPos[]>>;
}

export interface WavePlan {
  day: number;
  groups: SpawnGroupPlan[];
  nightTitle?: string;
  bossKind?: BossEnemyKind;
}

export interface NightBreach {
  kind: EnemyKind;
  edge: EdgeSide;
  path: GridPos[];
  damage?: number;
}

export type SimEvent =
  | { type: 'TILE_PLACED'; gridPos: GridPos; tileId: TileKind; isAutoBridge?: boolean }
  | { type: 'LINK_CONNECTED'; from: GridPos; to: GridPos }
  | { type: 'LINK_SNAPPED'; from: GridPos; to: GridPos }
  | { type: 'NIGHTFALL' }
  | { type: 'DAWN_CHIME'; day: number }
  | { type: 'PROJECTILE_FIRED'; kind: 'acorn'; from: GridPos; to: GridPos }
  | { type: 'ENEMY_HIT'; pos: { x: number; y: number }; damage: number; killed: boolean; boss?: boolean }
  | { type: 'FIRE_DAMAGED'; hp: number; maxHp: number; pos: { x: number; y: number }; breach?: NightBreach }
  | { type: 'CARD_REROLL' }
  | { type: 'LANTERN_OUT'; pos: GridPos }
  | { type: 'FLATTENED'; pos: GridPos }
  | { type: 'RELIC_WOKE'; pos: GridPos; relic: Relic }
  | { type: 'FLOATING_TEXT'; pos: { x: number; y: number }; text: string; color: string }
  | { type: 'CAMERA_SHAKE'; intensity: number; duration: number }
  | { type: 'BOSS_SPAWNED'; kind: 'pale_stag'; pos: GridPos }
  | { type: 'ENEMY_REVEALED'; kind: EnemyKind; pos: GridPos }
  | { type: 'APIARY_STING'; from: GridPos; to: { x: number; y: number }; kind: 'bee' | 'ember' }
  | { type: 'GAME_VICTORY' }
  | { type: 'GAME_OVER' };

export interface LightSource {
  x: number;
  y: number; // height offset in world units
  z: number;
  radius: number;
  intensity: number; // 1.0 full warm glow, 0.0 off
}

