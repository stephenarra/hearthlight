import type {
  BoonId,
  BoonSpec,
  CardTileKind,
  CharterId,
  CharterSpec,
  EnemyKind,
  GridPos,
  LandmarkKind,
  PactId,
  SeasonTheme,
  SquadSpecies,
  TileKind,
} from './types';

export const GRID_SIZE = 10;
export const TILE_SIZE = 1.0;
export const HEARTH_POS: GridPos = { x: 5, y: 5 };
export const MAX_DAYS = 10;
export const MAX_LIGHTS = 32;

export const TETHER_RANGE = 2.5;
export const STAINED_GLASS_TETHER_RANGE = 3.0;
export const HEARTH_LIGHT_RADIUS = 3.0;
export const LANTERN_LIGHT_RADIUS = 2.5;
export const BELFRY_LIGHT_RADIUS = 1.0;
export const BEE_HIVE_LIGHT_RADIUS = 0.8;
export const BEE_HIVE_RANGE = 2.8;
export const BEE_HIVE_DAMAGE = 18;
export const BEE_HIVE_CROW_MULT = 1.5;
export const BEE_HIVE_INTERVAL = 1.15;
export const BELFRY_RANGE = 2.5;
export const OAK_RANGE = 3.5;
export const HARE_PERSONAL_LIGHT = 1.5;
export const SHRINE_STUN_RADIUS = 3.0;
export const SHRINE_STUN_DURATION = 2.6;
export const SHRINE_DAMAGE = 34;
export const SHRINE_COOLDOWN = 14.0;
export const APIARY_DAMAGE_BONUS = 0.2;
export const APIARY_SPEED_BONUS = 0.15;
export const FOG_LIGHT_MULTIPLIER = 0.8;

export const PATROL_LEASH_RADIUS = 2.0;
export const COBBLE_PATH_SQUAD_SPEED_MULT = 1.3;
export const BELFRY_DAMAGE_VALUE = 24;
export const CREEK_SPLASH_DMG = 22;
export const CREEK_SPLASH_SLOW_DUR = 2.0;
export const CREEK_SPLASH_SLOW_FAC = 0.55;
export const OTTER_AUTO_KNOCKBACK_CD = 2.2;

export const ILLUMINATION_HOLD_NIGHTS = 3;
export const HARVEST_OFFERING_GOAL = 90;
export const FEAST_OFFERING_STEP = 15;

export const STARTING_BERRIES = 12;
export const PLACEMENTS_PER_DAY = 2;
export const REROLL_COST = 2;
export const REPAIR_COST = 3;
export const UPGRADE_COST = 7;

export const SLOW_MO_SCALE = 0.2;
export const ACORN_VOLLEY_SLOW_FACTOR = 0.5;
export const ACORN_VOLLEY_SLOW_DURATION = 3.0;
export const ACORN_VOLLEY_RANGE = 4.0;
export const LIT_SQUAD_ATTACK_SPEED_BONUS = 0.15;

export function getUpgradeCostForLevel(currentLevel: number): number {
  if (currentLevel <= 1) return UPGRADE_COST;
  if (currentLevel === 2) return 11;
  return 16 + Math.max(0, currentLevel - 3) * 5;
}

export interface PactSpec {
  id: PactId;
  name: string;
  shortDesc: string;
  difficultyWeight: number;
}

export const PACT_SPECS: Record<PactId, PactSpec> = {
  deep_fog: {
    id: 'deep_fog',
    name: 'Deep Fog',
    shortDesc: '−20% light size',
    difficultyWeight: 1,
  },
  night_swarm: {
    id: 'night_swarm',
    name: 'Tough Raiders',
    shortDesc: '+20% raider HP',
    difficultyWeight: 1,
  },
};

export const ALL_PACT_IDS: PactId[] = [
  'deep_fog',
  'night_swarm',
];

export const PALETTE = {
  parchment: '#F3ECE0',
  parchmentLight: '#F8F2E7',
  parchmentEdge: '#DFD1BA',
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
  brickHearth: '#C78259',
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
  empty: {
    id: 'empty',
    name: 'Meadow',
    category: 'terrain',
    shortDesc: 'Open woodland clearing.',
    maxHp: 0,
    baseLightRadius: 0,
    placeable: false,
  },
  hearth: {
    id: 'hearth',
    name: 'Central Hearth',
    category: 'core',
    shortDesc: 'Your village fire. Keep it lit!',
    maxHp: 10,
    baseLightRadius: HEARTH_LIGHT_RADIUS,
    placeable: false,
  },
  cobble_path: {
    id: 'cobble_path',
    name: 'Stone Path',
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
  lantern_post: {
    id: 'lantern_post',
    name: 'Lantern Post',
    category: 'utility',
    shortDesc: 'Powers nearby towers and lights Landmarks. Chain it from the Hearth, or place on a dark lamp to relight it.',
    maxHp: 45,
    baseLightRadius: LANTERN_LIGHT_RADIUS,
    placeable: true,
  },
  squirrel_belfry: {
    id: 'squirrel_belfry',
    name: 'Acorn Tower',
    category: 'tower',
    shortDesc: 'Shoots ground and air raiders. Needs Light. Extra reach near the Hearth or Hollow Oak.',
    maxHp: 50,
    baseLightRadius: BELFRY_LIGHT_RADIUS,
    placeable: true,
  },
  berry_patch: {
    id: 'berry_patch',
    name: 'Berry Patch',
    category: 'economy',
    shortDesc: '+2 berries every morning. +1 in Light (safe) and +1 next to a Creek.',
    maxHp: 35,
    baseLightRadius: 0,
    placeable: true,
  },
  bee_hive: {
    id: 'bee_hive',
    name: 'Beehive',
    category: 'tower',
    shortDesc: 'Stings raiders with extra damage vs. Crows. Needs Light. Place next to a Berry Patch for 2× bees.',
    maxHp: 45,
    baseLightRadius: BEE_HIVE_LIGHT_RADIUS,
    placeable: true,
  },
  cottage: {
    id: 'cottage',
    name: 'Cottage',
    category: 'decor',
    shortDesc: 'Cozy village home with a glowing window.',
    maxHp: 60,
    baseLightRadius: 1.1,
    placeable: false,
  },
};

export const DECK_WEIGHTS: Record<CardTileKind, number> = {
  cobble_path: 18,
  lantern_post: 24,
  squirrel_belfry: 16,
  berry_patch: 16,
  bee_hive: 12,
};

export const LANDMARK_SPECS: Record<
  LandmarkKind,
  { name: string; description: string; berryYield: number; lightRange?: number }
> = {
  abandoned_watermill: {
    name: 'Old Watermill',
    description: '+8 Berries at Dawn while Lit.',
    berryYield: 8,
  },
  ancient_hollow_oak: {
    name: 'Hollow Oak',
    description: 'Fires acorns up to 3.5 tiles while Lit.',
    berryYield: 0,
    lightRange: OAK_RANGE,
  },
  wild_blackberry_thicket: {
    name: 'Blackberry Bush',
    description: 'Heals all animals at Dawn & +8% max HP while Lit.',
    berryYield: 0,
  },
  sunken_bell_shrine: {
    name: 'Sunken Bell',
    description: 'Rings every 14s while Lit, stunning nearby raiders.',
    berryYield: 0,
    lightRange: SHRINE_STUN_RADIUS,
  },
  old_apiary: {
    name: 'Old Bee House',
    description: 'Animals deal +20% damage & attack 15% faster while Lit.',
    berryYield: 0,
  },
};

export const BOON_SPECS: Record<BoonId, BoonSpec> = {
  braided_wick: {
    id: 'braided_wick',
    name: 'Sturdy Flame',
    tagline: 'Lasts Longer',
    description: 'Lanterns take less damage & survive their first knockout hit at 1 HP.',
    accent: '#E8A838',
  },
  stained_glass: {
    id: 'stained_glass',
    name: 'Long Light',
    tagline: 'Longer Reach',
    description: 'Light lines reach much farther (3 tiles), but Lanterns break easier (−55% HP).',
    accent: '#6CA6B0',
  },
  briar_apiaries: {
    id: 'briar_apiaries',
    name: 'Berry Bees',
    tagline: 'Chases Crows',
    description: 'Lit Berry Patches send bees to chase nearby Crows.',
    accent: '#C97B32',
  },
  river_current: {
    id: 'river_current',
    name: 'Healing Creek',
    tagline: 'Swift in Water',
    description: 'Otters are faster, tougher & stronger, and heal fast in Creeks.',
    accent: '#4F9DA6',
  },
  twin_bellringers: {
    id: 'twin_bellringers',
    name: 'Twin Acorns',
    tagline: 'Double Shot',
    description: 'Towers and Hollow Oak shoot 2 acorns while inside Hare Light.',
    accent: '#9A634C',
  },
  hearth_embers: {
    id: 'hearth_embers',
    name: 'Fire Wave',
    tagline: 'Hits & Fixes',
    description: 'Hearth zaps nearby raiders and fixes nearby tiles.',
    accent: '#D96B27',
  },
  crows_tithe: {
    id: 'crows_tithe',
    name: 'Crow Berries',
    tagline: 'Bonus Berries',
    description: 'Every Crow you stop gives +2 berries.',
    accent: '#4F5D75',
  },
  gilded_feast: {
    id: 'gilded_feast',
    name: 'Golden Feast',
    tagline: 'Easier Feast',
    description: 'Feast goal is 15 berries lower. +2 every morning once you offer.',
    accent: '#C99A2E',
  },
  long_ember: {
    id: 'long_ember',
    name: 'Easy Fixes',
    tagline: 'Cheap Fix',
    description: 'Fixes & relights cost 1 berry. Lanterns are tougher (+40% HP).',
    accent: '#C66B3D',
  },
  wayfarers_bell: {
    id: 'wayfarers_bell',
    name: 'Quick Bell',
    tagline: 'Fast Powers',
    description: 'All animal powers recharge 25% faster.',
    accent: '#578275',
  },
  starlit_spire: {
    id: 'starlit_spire',
    name: 'Star Bonus',
    tagline: 'Landmark Gift',
    description: 'Each lit Landmark gives +2 berries every morning.',
    accent: '#6376B5',
  },
};

export const ALL_BOON_IDS: BoonId[] = Object.keys(BOON_SPECS) as BoonId[];

export const CHARTER_SPECS: Record<CharterId, CharterSpec> = {
  hearthwardens: {
    id: 'hearthwardens',
    name: 'Fire Guards',
    tagline: 'Safe & Steady',
    description: 'Fixes & relights cost 1 berry; tougher Lanterns.',
    starterSquads: ['badger', 'hare'],
    startingBerries: STARTING_BERRIES,
    startingBoon: 'long_ember',
    accent: '#D97A32',
  },
  riverfolk: {
    id: 'riverfolk',
    name: 'River Friends',
    tagline: 'Fast in Water',
    description: 'Stronger, faster Otters that heal fast in Creeks.',
    starterSquads: ['otter', 'squirrel'],
    startingBerries: STARTING_BERRIES,
    startingBoon: 'river_current',
    accent: '#4F9DA6',
  },
  foragers: {
    id: 'foragers',
    name: 'Berry Pickers',
    tagline: 'Extra Berries',
    description: 'Easier Feast goal & bonus morning berries.',
    starterSquads: ['badger', 'squirrel'],
    startingBerries: STARTING_BERRIES,
    startingBoon: 'gilded_feast',
    accent: '#7FA352',
  },
  lampliters: {
    id: 'lampliters',
    name: 'Lamp Keepers',
    tagline: 'Longer Light',
    description: 'Light lines reach much farther; Lanterns break easier.',
    starterSquads: ['hare', 'otter'],
    startingBerries: STARTING_BERRIES,
    startingBoon: 'stained_glass',
    accent: '#E8A838',
  },
};

export const ALL_CHARTER_IDS: CharterId[] = [
  'hearthwardens',
  'riverfolk',
  'foragers',
  'lampliters',
];

/** Starting Charms are exclusive to their team and excluded from Dawn offers. */
export const CHARTER_EXCLUSIVE_BOON_IDS: BoonId[] = ALL_CHARTER_IDS.map(
  (id) => CHARTER_SPECS[id].startingBoon,
).filter((id): id is BoonId => id !== undefined);

export const SEASON_THEMES: Record<
  SeasonTheme,
  { name: string; twist: string; parchment: string; twilight: string; grassLit: string; foliageTint: string }
> = {
  autumn: {
    name: 'Golden Autumn',
    twist: 'Visual theme — warm golden leaves.',
    parchment: '#F3ECE0',
    twilight: '#26263D',
    grassLit: '#7E9A54',
    foliageTint: '#D8A24A',
  },
  frost: {
    name: 'First Frost',
    twist: 'Visual theme — crisp snowy air.',
    parchment: '#EFF2F5',
    twilight: '#1F273B',
    grassLit: '#84A398',
    foliageTint: '#ADC3D4',
  },
  spring: {
    name: 'Spring Blossom',
    twist: 'Visual theme — soft blossom light.',
    parchment: '#F4EDE4',
    twilight: '#262A44',
    grassLit: '#7FB264',
    foliageTint: '#F2B8C2',
  },
};

export function getDailySeed(date = new Date()): number {
  const y = date.getUTCFullYear();
  const m = date.getUTCMonth() + 1;
  const d = date.getUTCDate();
  return ((y * 10000 + m * 100 + d) ^ 0x484c4954) >>> 0;
}

export const MAP_ARCHETYPE_LABELS: Record<
  'winding_creek' | 'forked_delta' | 'highland_ridge' | 'twin_ponds',
  string
> = {
  winding_creek: 'Winding Creek',
  forked_delta: 'Forked River',
  highland_ridge: 'High Hill',
  twin_ponds: 'Twin Ponds',
};

export interface SquadSpec {
  species: SquadSpecies;
  name: string;
  role: string;
  hp: number;
  damage: number;
  attackInterval: number;
  moveSpeed: number;
  creekSpeedMultiplier: number;
  range: number;
  personalLightRadius: number;
  critterCount: number;
  trait: string;
  abilityName: string;
  abilityDesc: string;
  abilityCooldown: number;
}

export const SQUAD_SPECS: Record<SquadSpecies, SquadSpec> = {
  badger: {
    species: 'badger',
    name: 'Badgers',
    role: 'Blocker',
    hp: 145,
    damage: 18,
    attackInterval: 0.9,
    moveSpeed: 1.25,
    creekSpeedMultiplier: 0.75,
    range: 0.85,
    personalLightRadius: 0,
    critterCount: 3,
    trait: 'Takes 20% less close damage',
    abilityName: 'Shield Wall',
    abilityDesc: 'Block raiders 5s. Take less dmg & poke back.',
    abilityCooldown: 13,
  },
  hare: {
    species: 'hare',
    name: 'Hares',
    role: 'Fast Runner',
    hp: 120,
    damage: 16,
    attackInterval: 0.82,
    moveSpeed: 2.35,
    creekSpeedMultiplier: 0.95,
    range: 0.85,
    personalLightRadius: HARE_PERSONAL_LIGHT,
    critterCount: 3,
    trait: 'Carries a lantern light circle',
    abilityName: 'Lantern Dash',
    abilityDesc: 'Dash & relight Lanterns that went out.',
    abilityCooldown: 12,
  },
  otter: {
    species: 'otter',
    name: 'Otters',
    role: 'Swimmer',
    hp: 95,
    damage: 16,
    attackInterval: 0.88,
    moveSpeed: 1.7,
    creekSpeedMultiplier: 1.5,
    range: 0.9,
    personalLightRadius: 0,
    critterCount: 3,
    trait: 'Swims fast & splashes foes into creeks',
    abilityName: 'Splash Jump',
    abilityDesc: 'Jump in for big dmg & push raiders back.',
    abilityCooldown: 14,
  },
  squirrel: {
    species: 'squirrel',
    name: 'Squirrels',
    role: 'Archer',
    hp: 78,
    damage: 13,
    attackInterval: 1.12,
    moveSpeed: 1.55,
    creekSpeedMultiplier: 0.85,
    range: 2.5,
    personalLightRadius: 0,
    critterCount: 3,
    trait: 'Shoots acorns over Creeks & Bridges',
    abilityName: 'Acorn Rain',
    abilityDesc: 'Rain 8 acorns to slow raiders (50%, 3s).',
    abilityCooldown: 16,
  },
};

export interface EnemySpec {
  kind: EnemyKind;
  name: string;
  hp: number;
  damage: number;
  attackInterval: number;
  moveSpeed: number;
  hearthDamage: number;
  isFlying: boolean;
  priority: 'hearth' | 'lantern' | 'berry';
}

export const ENEMY_SPECS: Record<EnemyKind, EnemySpec> = {
  weasel: {
    kind: 'weasel',
    name: 'Weasel Runner',
    hp: 46,
    damage: 11,
    attackInterval: 0.95,
    moveSpeed: 1.12,
    hearthDamage: 1,
    isFlying: false,
    priority: 'hearth',
  },
  stoat: {
    kind: 'stoat',
    name: 'Stoat Raider',
    hp: 135,
    damage: 19,
    attackInterval: 1.15,
    moveSpeed: 0.68,
    hearthDamage: 2,
    isFlying: false,
    priority: 'lantern',
  },
  crow: {
    kind: 'crow',
    name: 'Crow Flyer',
    hp: 50,
    damage: 12,
    attackInterval: 0.95,
    moveSpeed: 1.08,
    hearthDamage: 1,
    isFlying: true,
    priority: 'berry',
  },
  stoat_boss: {
    kind: 'stoat_boss',
    name: 'The Lantern Thief',
    hp: 480,
    damage: 26,
    attackInterval: 1.05,
    moveSpeed: 0.56,
    hearthDamage: 3,
    isFlying: false,
    priority: 'lantern',
  },
  briarback_boss: {
    kind: 'briarback_boss',
    name: 'The Pale Stag',
    hp: 820,
    damage: 34,
    attackInterval: 1.25,
    moveSpeed: 0.42,
    hearthDamage: 4,
    isFlying: false,
    priority: 'hearth',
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

export function manhattan(a: GridPos, b: GridPos): number {
  return Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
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
