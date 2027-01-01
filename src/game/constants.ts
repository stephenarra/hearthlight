import type { EnemyKind, GridPos, SeasonTheme, TileKind } from './types';

export const GRID_SIZE = 12;
export const TILE_SIZE = 1.0;
export const FIRE_POS: GridPos = { x: 6, y: 6 };
export const MAX_LIGHTS = 32;
export const COMBAT_STEP_SECONDS = 0.05;

export const LINK_RANGE = 2.5;
export const FIRE_LIGHT_RADIUS = 1.6; // small, so reaching new ground takes Lanterns
export const LANTERN_LIGHT_RADIUS = 2.5;
export const ACORN_TOWER_LIGHT_RADIUS = 0;
export const BEEHIVE_LIGHT_RADIUS = 0;

/** How tall high ground stands, for drawing it and anything on top. */
export const HILL_TOP = 0.6;
export const HIGH_GROUND_ELEVATION = 0.26;

export const PALETTE = {
  parchment: '#F5EBD6',
  inkBrown: '#34241B',
  twilightIndigo: '#26263D',
  amberGlow: '#FFB85C',
  creamLight: '#FFE8B0',
  grassLit: '#7E9A54',
  enemyCharcoal: '#1E1726',
  enemyViolet: '#4D3661',
  enemyEye: '#FF6B5B',
};

export interface TileSpec {
  id: TileKind;
  name: string;
  category: 'core' | 'path' | 'terrain' | 'utility' | 'tower' | 'economy' | 'defense' | 'decor';
  maxHp: number;
  baseLightRadius: number;
  placeable: boolean;
}

export const TILE_SPECS: Record<TileKind, TileSpec> = {
  meadow: {
    id: 'meadow',
    name: 'Meadow',
    category: 'terrain',
    maxHp: 0,
    baseLightRadius: 0,
    placeable: false,
  },
  fire: {
    id: 'fire',
    name: 'Fire',
    category: 'core',
    maxHp: 10,
    baseLightRadius: FIRE_LIGHT_RADIUS,
    placeable: false,
  },
  path: {
    id: 'path',
    name: 'Path',
    category: 'path',
    maxHp: 999,
    baseLightRadius: 0,
    placeable: true,
  },
  bridge: {
    id: 'bridge',
    name: 'Bridge',
    category: 'terrain',
    maxHp: 999,
    baseLightRadius: 0,
    placeable: false,
  },
  lantern: {
    id: 'lantern',
    name: 'Lantern',
    category: 'utility',
    maxHp: 65,
    baseLightRadius: LANTERN_LIGHT_RADIUS,
    placeable: true,
  },
  acorn_tower: {
    id: 'acorn_tower',
    name: 'Acorn Tower',
    category: 'tower',
    maxHp: 50,
    baseLightRadius: ACORN_TOWER_LIGHT_RADIUS,
    placeable: true,
  },
  beehive: {
    id: 'beehive',
    name: 'Beehive',
    category: 'tower',
    maxHp: 45,
    baseLightRadius: BEEHIVE_LIGHT_RADIUS,
    placeable: true,
  },
};

export const SEASON_THEMES: Record<
  SeasonTheme,
  { name: string; twist: string; grassLit: string; foliageTint: string }
> = {
  autumn: {
    name: 'Golden Autumn',
    twist: 'Visual theme — amber leaves and ochre meadows.',
    grassLit: '#B59952',
    foliageTint: '#D48B32',
  },
  frost: {
    name: 'First Frost',
    twist: 'Visual theme — frost-pale meadows and blue woodland.',
    grassLit: '#C5DDE8',
    foliageTint: '#ABCBDD',
  },
  spring: {
    name: 'Spring Blossom',
    twist: 'Visual theme — pink blossoms and fresh green meadows.',
    grassLit: '#78B670',
    foliageTint: '#E692AE',
  },
};

export function getDailySeed(date = new Date()): number {
  const y = date.getUTCFullYear();
  const m = date.getUTCMonth() + 1;
  const d = date.getUTCDate();
  return ((y * 10000 + m * 100 + d) ^ 0x484c4954) >>> 0;
}

export function getDailyLabel(date = new Date()): string {
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}-${String(date.getUTCDate()).padStart(2, '0')}`;
}

export interface EnemySpec {
  kind: EnemyKind;
  name: string;
  hp: number;
  moveSpeed: number;
  fireDamage: number;
}

/** Moles come up this many path tiles from the Fire. */
export const RUN_MOLE_SURFACE_TILES = 10;

export const ENEMY_SPECS: Record<EnemyKind, EnemySpec> = {
  weasel: {
    kind: 'weasel',
    name: 'Weasel',
    hp: 46,
    moveSpeed: 1.12,
    fireDamage: 1,
  },
  raccoon: {
    kind: 'raccoon',
    name: 'Raccoon',
    hp: 135,
    moveSpeed: 0.68,
    fireDamage: 2,
  },
  boar: {
    kind: 'boar',
    name: 'Boar',
    hp: 110,
    moveSpeed: 0.8,
    fireDamage: 2,
  },
  mole: {
    kind: 'mole',
    name: 'Mole',
    hp: 80,
    moveSpeed: 0.8,
    fireDamage: 2,
  },
  pale_stag: {
    kind: 'pale_stag',
    name: 'Pale Stag',
    hp: 820,
    moveSpeed: 0.42,
    fireDamage: 4,
  },
  root_brute: {
    kind: 'root_brute',
    name: 'Root Brute',
    hp: 1080,
    moveSpeed: 0.34,
    fireDamage: 5,
  },
};

export function gridToWorld(gx: number, gy: number): { x: number; z: number } {
  return {
    x: (gx - (GRID_SIZE - 1) / 2) * TILE_SIZE,
    z: (gy - (GRID_SIZE - 1) / 2) * TILE_SIZE,
  };
}

export function worldToGrid(wx: number, wz: number): GridPos {
  return {
    x: Math.floor(wx / TILE_SIZE + GRID_SIZE / 2),
    y: Math.floor(wz / TILE_SIZE + GRID_SIZE / 2),
  };
}

export function isInBounds(x: number, y: number): boolean {
  return x >= 0 && x < GRID_SIZE && y >= 0 && y < GRID_SIZE;
}

export function tileKey(x: number, y: number): string {
  return `${x},${y}`;
}

export function gridDist(a: GridPos, b: GridPos): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

export function sameTile(a: GridPos | null | undefined, b: GridPos | null | undefined): boolean {
  if (!a || !b) return false;
  return a.x === b.x && a.y === b.y;
}

export const CARDINAL_DIRS: GridPos[] = [
  { x: 1, y: 0 },
  { x: -1, y: 0 },
  { x: 0, y: 1 },
  { x: 0, y: -1 },
];

export const NEIGHBOR_8_DIRS: GridPos[] = [
  { x: 1, y: 0 },
  { x: -1, y: 0 },
  { x: 0, y: 1 },
  { x: 0, y: -1 },
  { x: 1, y: 1 },
  { x: 1, y: -1 },
  { x: -1, y: 1 },
  { x: -1, y: -1 },
];

/** How long nightfall takes, in seconds. Raiders wait for it, and the sound and music land on its end. */
export const DUSK_SECONDS = 1.6;

/** How long the night lasts after a boss is stopped, so its fall is seen before sunrise. */
export const BOSS_FALL_SECONDS = 1.5;
