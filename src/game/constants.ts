import type { EnemyKind, GridPos, LandmarkKind, SeasonTheme, SpecialCardPillar, SpellCardId, TileKind } from './types';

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
// same as WEAVE_BUILDINGS.hive.reach
export const OAK_RANGE = 3.5;
export const SHRINE_STUN_RADIUS = 3.0;

export const PATROL_LEASH_RADIUS = 1.4;
/** How tall high ground stands, for drawing it and anything on top. */
export const HILL_TOP = 0.6;
export const HIGH_GROUND_ELEVATION = 0.26;
export const GUARD_CREW_RADIUS = 1.5;

export interface SpellCardSpec {
  id: SpellCardId;
  name: string;
  cost: number;
  radius: number;
  duration?: number;
  shortDesc: string;
  pillar: SpecialCardPillar;
  accent: string;
}

export const SPELL_CARD_SPECS: Record<SpellCardId, SpellCardSpec> = {
  signal_flare: {
    id: 'signal_flare',
    name: 'Signal Flare',
    cost: 2,
    radius: 2.5,
    duration: 6,
    shortDesc: 'Lights a 2.5-tile circle for 6s to reveal cloaked raiders.',
    pillar: 'light',
    accent: '#F0B64B',
  },
  bell_shock: {
    id: 'bell_shock',
    name: 'Bell Shock',
    cost: 2,
    radius: 2.2,
    shortDesc: 'Stuns raiders for 2.5s and deals 22 damage.',
    pillar: 'defense',
    accent: '#C98A42',
  },
  creek_surge: {
    id: 'creek_surge',
    name: 'Creek Surge',
    cost: 2,
    radius: 2.4,
    shortDesc: 'Knocks raiders back and slows them 50% for 3s.',
    pillar: 'defense',
    accent: '#4F9DA6',
  },
  kindle: {
    id: 'kindle',
    name: 'Kindle',
    cost: 2,
    radius: 2.8,
    shortDesc: 'Relights putOut lanterns and restores 50% HP.',
    pillar: 'light',
    accent: '#E07D32',
  },
};

export const ACORN_VOLLEY_RANGE = 4.0;

export const PALETTE = {
  parchment: '#F5EBD6',
  parchmentLight: '#FBF3E2',
  parchmentEdge: '#E2D3B7',
  sketchTint: '#E6E0E3',
  inkBrown: '#34241B',
  inkSoft: '#6B5D58',
  twilightIndigo: '#26263D',
  twilightDeep: '#1B1B2E',
  amberGlow: '#FFB85C',
  amberWarm: '#E07D32',
  creamLight: '#FFE8B0',
  grassLit: '#7E9A54',
  grassDeep: '#4E6E42',
  creekLit: '#6AA4B0',
  creekDeep: '#427582',
  cobbleLit: '#C8B8A2',
  woodBridge: '#9A6C48',
  roofThatch: '#D7B26A',
  brickFire: '#C78259',
  sageUi: '#84B3A4',
  berryRed: '#C24B4A',
  enemyCharcoal: '#1E1726',
  enemyViolet: '#4D3661',
  enemyEye: '#FF6B5B',
  validGreen: '#6DA35D',
  invalidRed: '#C24B4A',
  goldHighlight: '#F0BE59',
};

export interface TileSpec {
  id: TileKind;
  name: string;
  category: 'core' | 'path' | 'terrain' | 'utility' | 'tower' | 'economy' | 'defense' | 'decor';
  shortDesc: string;
  maxHp: number;
  baseLightRadius: number;
  placeable: boolean;
}

export const TILE_SPECS: Record<TileKind, TileSpec> = {
  meadow: {
    id: 'meadow',
    name: 'Meadow',
    category: 'terrain',
    shortDesc: 'Open woodland clearing.',
    maxHp: 0,
    baseLightRadius: 0,
    placeable: false,
  },
  fire: {
    id: 'fire',
    name: 'Fire',
    category: 'core',
    shortDesc: 'Your village fire. Keep it lit!',
    maxHp: 10,
    baseLightRadius: FIRE_LIGHT_RADIUS,
    placeable: false,
  },
  path: {
    id: 'path',
    name: 'Path',
    category: 'path',
    shortDesc: 'Team runs faster. Put on a Creek to build a Bridge, or guide raiders past your towers.',
    maxHp: 999,
    baseLightRadius: 0,
    placeable: true,
  },
  bridge: {
    id: 'bridge',
    name: 'Bridge',
    category: 'terrain',
    shortDesc: 'Crosses the creek. Great spot to block raiders.',
    maxHp: 999,
    baseLightRadius: 0,
    placeable: false,
  },
  lantern: {
    id: 'lantern',
    name: 'Lantern',
    category: 'utility',
    shortDesc: 'Connect to the Fire. Light reveals raiders for towers.',
    maxHp: 65,
    baseLightRadius: LANTERN_LIGHT_RADIUS,
    placeable: true,
  },
  acorn_tower: {
    id: 'acorn_tower',
    name: 'Acorn Tower',
    category: 'tower',
    shortDesc: 'Shoots lit ground raiders. Longer range on high ground or near the Oak. Needs light.',
    maxHp: 50,
    baseLightRadius: ACORN_TOWER_LIGHT_RADIUS,
    placeable: true,
  },
  berry_patch: {
    id: 'berry_patch',
    name: 'Berry Patch',
    category: 'economy',
    shortDesc: 'Earns +2 in Light (+1 beside water). Dark or raided patches pay 0.',
    maxHp: 35,
    baseLightRadius: 0,
    placeable: true,
  },
  beehive: {
    id: 'beehive',
    name: 'Beehive',
    category: 'tower',
    shortDesc: 'Hunts lit crows. Stings twice next to a Berry Patch, including corners. Needs light.',
    maxHp: 45,
    baseLightRadius: BEEHIVE_LIGHT_RADIUS,
    placeable: true,
  },
};

export const LANDMARK_SPECS: Record<
  LandmarkKind,
  { name: string; description: string; /** Exact effect, for hints. */ benefit: string; /** A few words, for the map. */ reward: string; berryYield: number; lightRange?: number }
> = {
  old_watermill: {
    name: 'Old Watermill',
    description: '+2 Berries at Dawn while Lit.',
    benefit: '+2 berries at Dawn',
    reward: '+2 berries at Dawn',
    berryYield: 2,
  },
  hollow_oak: {
    name: 'Hollow Oak',
    description: 'Fires acorns up to 3.5 tiles while Lit.',
    benefit: 'shoots acorns',
    reward: 'shoots acorns',
    berryYield: 0,
    lightRange: OAK_RANGE,
  },
  blackberry_bush: {
    name: 'Blackberry Bush',
    description: 'Restores +1 Fire HP on even Dawns (Days 2, 4, 6, 8) while Lit.',
    benefit: '+1 Fire health on even Dawns',
    reward: 'heals the Fire',
    berryYield: 0,
  },
  sunken_bell: {
    name: 'Sunken Bell',
    description: 'Rings every 10s while Lit, stunning nearby raiders.',
    benefit: 'stuns raiders',
    reward: 'stuns raiders',
    berryYield: 0,
    lightRange: SHRINE_STUN_RADIUS,
  },
  old_bee_house: {
    name: 'Old Bee House',
    description: 'Animals deal +20% damage & attack 15% faster while Lit.',
    benefit: 'towers +20% damage, 15% faster',
    reward: 'stronger towers',
    berryYield: 0,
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
  damage: number;
  attackInterval: number;
  moveSpeed: number;
  fireDamage: number;
  priority: 'fire' | 'lantern' | 'berry';
}

/** Moles come up this many path tiles from the Fire. */
export const RUN_MOLE_SURFACE_TILES = 10;

export const ENEMY_SPECS: Record<EnemyKind, EnemySpec> = {
  weasel: {
    kind: 'weasel',
    name: 'Weasel Runner',
    hp: 46,
    damage: 11,
    attackInterval: 0.95,
    moveSpeed: 1.12,
    fireDamage: 1,
    priority: 'fire',
  },
  stoat: {
    kind: 'stoat',
    name: 'Raccoon Raider',
    hp: 135,
    damage: 19,
    attackInterval: 1.15,
    moveSpeed: 0.68,
    fireDamage: 2,
    priority: 'lantern',
  },
  boar: {
    kind: 'boar',
    name: 'Bristle Boar',
    hp: 110,
    damage: 18,
    attackInterval: 1.1,
    moveSpeed: 0.8,
    fireDamage: 2,
    priority: 'fire',
  },
  mole: {
    kind: 'mole',
    name: 'Tunnel Mole',
    hp: 80,
    damage: 14,
    attackInterval: 1.05,
    moveSpeed: 0.8,
    fireDamage: 2,
    priority: 'fire',
  },
  briarback_boss: {
    kind: 'briarback_boss',
    name: 'The Pale Stag',
    hp: 820,
    damage: 34,
    attackInterval: 1.25,
    moveSpeed: 0.42,
    fireDamage: 4,
    priority: 'fire',
  },
  brute_boss: {
    kind: 'brute_boss',
    name: 'Rootbound Brute',
    hp: 1080,
    damage: 38,
    attackInterval: 1.35,
    moveSpeed: 0.34,
    fireDamage: 5,
    priority: 'fire',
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
