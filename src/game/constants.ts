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
export const MAX_SQUADS = 4;
export const MAX_LIGHTS = 32;

export const TETHER_RANGE = 2.5;
export const STAINED_GLASS_TETHER_RANGE = 3.2;
export const HEARTH_LIGHT_RADIUS = 3.0;
export const LANTERN_LIGHT_RADIUS = 2.5;
export const BELFRY_LIGHT_RADIUS = 1.0;
export const BRAZIER_LIGHT_RADIUS = 1.6;
export const BRAZIER_HEAL_RADIUS = 2.2;
export const BRAZIER_HEAL_PER_SEC = 5;
export const BEE_HIVE_LIGHT_RADIUS = 0.8;
export const BEE_HIVE_RANGE = 2.8;
export const BEE_HIVE_DAMAGE = 16;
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
export const BRAMBLE_THORN_DPS = 4;
export const BELFRY_DAMAGE_VALUE = 21;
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
export const EXTRA_TILE_COST = 4;
export const REPAIR_COST = 3;
export const UPGRADE_COST = 7;

export const SLOW_MO_SCALE = 0.2;
export const BRAMBLE_SLOW_FACTOR = 0.35;
export const ACORN_VOLLEY_SLOW_FACTOR = 0.5;
export const ACORN_VOLLEY_SLOW_DURATION = 3.0;
export const ACORN_VOLLEY_RANGE = 4.0;
export const LIT_SQUAD_ATTACK_SPEED_BONUS = 0.15;
export const WATERMILL_RAID_PENALTY = 2;

export function getUpgradeCostForLevel(currentLevel: number): number {
  if (currentLevel <= 1) return UPGRADE_COST;
  if (currentLevel === 2) return 11;
  return 16 + Math.max(0, currentLevel - 3) * 5;
}

/**
 * Escalates squad recruit cost as the roster grows so the charter's starting
 * pair defines the early game instead of every run hitting 4/4 by Day 2.
 */
export function getRecruitCostForRoster(baseCost: number, currentSquadCount: number): number {
  if (currentSquadCount <= 1) return baseCost;
  if (currentSquadCount === 2) return baseCost + 3;
  return baseCost + 8;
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
    shortDesc: '−20% light radius',
    difficultyWeight: 1,
  },
  costly_mending: {
    id: 'costly_mending',
    name: 'Costly Mending',
    shortDesc: '+2 berry repair cost',
    difficultyWeight: 1,
  },
  lean_harvest: {
    id: 'lean_harvest',
    name: 'Lean Harvest',
    shortDesc: '−1 Dawn base berries',
    difficultyWeight: 1,
  },
  night_swarm: {
    id: 'night_swarm',
    name: 'Night Swarm',
    shortDesc: '+20% raider HP',
    difficultyWeight: 1,
  },
};

export const ALL_PACT_IDS: PactId[] = [
  'deep_fog',
  'costly_mending',
  'lean_harvest',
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
    shortDesc: 'Root of the Color Network. Keep it lit!',
    maxHp: 10,
    baseLightRadius: HEARTH_LIGHT_RADIUS,
    placeable: false,
  },
  cobble_path: {
    id: 'cobble_path',
    name: 'Cobble Path',
    category: 'path',
    shortDesc: 'Guides raiders, +30% squad speed. Place on Creek for a bridge.',
    maxHp: 999,
    baseLightRadius: 0,
    placeable: true,
  },
  bridge: {
    id: 'bridge',
    name: 'Timber Bridge',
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
    shortDesc: 'Extends light lines and lights nearby tiles (2.5).',
    maxHp: 45,
    baseLightRadius: LANTERN_LIGHT_RADIUS,
    placeable: true,
  },
  squirrel_belfry: {
    id: 'squirrel_belfry',
    name: 'Acorn Tower',
    category: 'tower',
    shortDesc: 'Shoots acorns in 2.5 range. Needs Light.',
    maxHp: 50,
    baseLightRadius: BELFRY_LIGHT_RADIUS,
    placeable: true,
  },
  berry_patch: {
    id: 'berry_patch',
    name: 'Berry Patch',
    category: 'economy',
    shortDesc: '+2 Berries at Dawn (+1 bonus if undamaged & lit).',
    maxHp: 35,
    baseLightRadius: 0,
    placeable: true,
  },
  bramble_hedge: {
    id: 'bramble_hedge',
    name: 'Bramble Hedge',
    category: 'defense',
    shortDesc: 'Thorns slow raiders 35% (50% by bridge) & deal 4 DPS.',
    maxHp: 60,
    baseLightRadius: 0,
    placeable: true,
  },
  hearth_brazier: {
    id: 'hearth_brazier',
    name: 'Hearth Brazier',
    category: 'utility',
    shortDesc: 'Sheds warm light (1.6) & mends nearby squads +5 HP/s while lit.',
    maxHp: 45,
    baseLightRadius: BRAZIER_LIGHT_RADIUS,
    placeable: true,
  },
  bee_hive: {
    id: 'bee_hive',
    name: 'Beehive',
    category: 'tower',
    shortDesc: 'Stings raiders in 2.8 range (×1.5 dmg vs. Crows). Needs light.',
    maxHp: 45,
    baseLightRadius: BEE_HIVE_LIGHT_RADIUS,
    placeable: true,
  },
  cottage: {
    id: 'cottage',
    name: 'Thatch Cottage',
    category: 'decor',
    shortDesc: 'Cozy village home with a warm hearth window.',
    maxHp: 60,
    baseLightRadius: 1.1,
    placeable: false,
  },
};

export const DECK_WEIGHTS: Record<CardTileKind, number> = {
  cobble_path: 24,
  lantern_post: 22,
  squirrel_belfry: 14,
  berry_patch: 15,
  bramble_hedge: 13,
  hearth_brazier: 8,
  bee_hive: 10,
};

export const LANDMARK_SPECS: Record<
  LandmarkKind,
  { name: string; description: string; berryYield: number; lightRange?: number }
> = {
  abandoned_watermill: {
    name: 'Abandoned Watermill',
    description: '+5 Berries/day while lit by the network.',
    berryYield: 5,
  },
  ancient_hollow_oak: {
    name: 'Ancient Hollow Oak',
    description: 'Long-range 3.5-tile Acorn Tower while lit.',
    berryYield: 0,
    lightRange: OAK_RANGE,
  },
  wild_blackberry_thicket: {
    name: 'Wild Blackberry Thicket',
    description: 'Heals all squads at Dawn & +15% max HP while lit.',
    berryYield: 0,
  },
  sunken_bell_shrine: {
    name: 'Sunken Bell Shrine',
    description: 'Tolls once per night while lit, stunning nearby raiders.',
    berryYield: 0,
    lightRange: SHRINE_STUN_RADIUS,
  },
  old_apiary: {
    name: 'Old Apiary',
    description: 'Grants +20% squad damage & +15% attack speed while lit.',
    berryYield: 0,
  },
};

export const BOON_SPECS: Record<BoonId, BoonSpec> = {
  braided_wick: {
    id: 'braided_wick',
    name: 'Braided Wick',
    tagline: 'Lasting Flame',
    description: 'Each Lantern Post survives its first lethal hit per night at 1 HP with a flash.',
    accent: '#E8A838',
  },
  stained_glass: {
    id: 'stained_glass',
    name: 'Stained Glass',
    tagline: 'Longer Light',
    description: 'Light lines reach farther (2.5 → 3.2 tiles).',
    accent: '#6CA6B0',
  },
  briar_apiaries: {
    id: 'briar_apiaries',
    name: 'Berry Bees',
    tagline: 'Anti-Crow',
    description: 'Lit Berry Patches send bees to sting nearby Crows.',
    accent: '#C97B32',
  },
  river_current: {
    id: 'river_current',
    name: 'River Current',
    tagline: 'Creek Healing',
    description: 'Otters heal +9 HP/s while in Creek tiles.',
    accent: '#4F9DA6',
  },
  twin_bellringers: {
    id: 'twin_bellringers',
    name: 'Twin Acorns',
    tagline: 'Double Shot',
    description: 'Towers and Hollow Oak fire 2 acorns inside the Hare light aura.',
    accent: '#9A634C',
  },
  hearth_embers: {
    id: 'hearth_embers',
    name: 'Hearth Embers',
    tagline: 'Pulse & Mend',
    description: 'Hearth pulses to hurt nearby raiders and heal nearby tiles.',
    accent: '#D96B27',
  },
  briar_blood: {
    id: 'briar_blood',
    name: 'Sharp Thorns',
    tagline: 'Stronger Hedge',
    description: 'Hedges deal 2× damage & slow 50%, but rerolls cost +1 berry.',
    accent: '#8D3B43',
  },
  crows_tithe: {
    id: 'crows_tithe',
    name: "Crow's Bounty",
    tagline: 'Extra Berries',
    description: 'Defeating a Crow gives +2 Berries.',
    accent: '#4F5D75',
  },
  gilded_feast: {
    id: 'gilded_feast',
    name: 'Gilded Feast',
    tagline: 'Easier Goal',
    description: 'Harvest goal needs 15 fewer berries. Offerings give +2 at Dawn.',
    accent: '#C99A2E',
  },
  long_ember: {
    id: 'long_ember',
    name: 'Long Ember',
    tagline: 'Cheap Repairs',
    description: 'Repairs & relights cost 1 berry. Lanterns gain +25% HP.',
    accent: '#C66B3D',
  },
  wayfarers_bell: {
    id: 'wayfarers_bell',
    name: "Quick Bell",
    tagline: 'Fast Cooldown',
    description: 'All squad abilities recharge 25% faster.',
    accent: '#578275',
  },
  starlit_spire: {
    id: 'starlit_spire',
    name: 'Starlit Spire',
    tagline: 'Landmark Bonus',
    description: 'Each lit Landmark gives +2 Berries at Dawn.',
    accent: '#6376B5',
  },
};

export const ALL_BOON_IDS: BoonId[] = Object.keys(BOON_SPECS) as BoonId[];

export const CHARTER_SPECS: Record<CharterId, CharterSpec> = {
  hearthwardens: {
    id: 'hearthwardens',
    name: 'Hearthwardens',
    tagline: 'Steady & True',
    description: '1-berry repairs & relights, +25% lantern HP.',
    starterSquads: ['badger', 'hare'],
    startingBerries: 13,
    startingBoon: 'long_ember',
    accent: '#D97A32',
  },
  riverfolk: {
    id: 'riverfolk',
    name: 'Riverfolk',
    tagline: 'Creek & Current',
    description: 'Otters mend in creeks; more paths & belfries.',
    starterSquads: ['otter', 'squirrel'],
    startingBerries: 11,
    startingBoon: 'river_current',
    deckBias: { cobble_path: 8, squirrel_belfry: 8 },
    accent: '#4F9DA6',
  },
  foragers: {
    id: 'foragers',
    name: 'Foragers',
    tagline: 'Feast & Briar',
    description: 'Smaller Harvest goal; more berries & brambles.',
    starterSquads: ['badger', 'squirrel'],
    startingBerries: 16,
    startingBoon: 'gilded_feast',
    deckBias: { berry_patch: 10, bramble_hedge: 8 },
    accent: '#7FA352',
  },
  lampliters: {
    id: 'lampliters',
    name: 'Lamplighters',
    tagline: 'Long Flame',
    description: 'Longer tethers (3.2 tiles); more lanterns.',
    starterSquads: ['hare', 'otter'],
    startingBerries: 12,
    startingBoon: 'stained_glass',
    deckBias: { lantern_post: 12 },
    accent: '#E8A838',
  },
};

export const ALL_CHARTER_IDS: CharterId[] = [
  'hearthwardens',
  'riverfolk',
  'foragers',
  'lampliters',
];

export const RECRUITABLE_SPECIES_POOL: SquadSpecies[] = [
  'badger',
  'hare',
  'otter',
  'squirrel',
];

export const SEASON_THEMES: Record<
  SeasonTheme,
  { name: string; twist: string; parchment: string; twilight: string; grassLit: string; foliageTint: string }
> = {
  autumn: {
    name: 'Golden Autumn',
    twist: 'Balanced harvests, tethers, and raiding packs.',
    parchment: '#F3ECE0',
    twilight: '#26263D',
    grassLit: '#7E9A54',
    foliageTint: '#D8A24A',
  },
  frost: {
    name: 'First Frost',
    twist: 'Creeks & bridges chill raiders (−20% speed); +10% Stoat HP.',
    parchment: '#EFF2F5',
    twilight: '#1F273B',
    grassLit: '#84A398',
    foliageTint: '#ADC3D4',
  },
  spring: {
    name: 'Spring Blossom',
    twist: 'Lit Berry Patches yield +1 extra berry at Dawn; +15% Weasel spawns.',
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
  forked_delta: 'Forked Delta',
  highland_ridge: 'Highland Ridge',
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
  recruitCost: number;
}

export const SQUAD_SPECS: Record<SquadSpecies, SquadSpec> = {
  badger: {
    species: 'badger',
    name: 'Badgers',
    role: 'Frontline Tank',
    hp: 140,
    damage: 14,
    attackInterval: 0.95,
    moveSpeed: 1.25,
    creekSpeedMultiplier: 0.75,
    range: 0.85,
    personalLightRadius: 0,
    critterCount: 3,
    trait: '-20% melee damage taken',
    abilityName: 'Oak Shieldwall',
    abilityDesc: 'Block all raiders 5s. -60% dmg taken & thorns.',
    abilityCooldown: 16,
    recruitCost: 8,
  },
  hare: {
    species: 'hare',
    name: 'Hares',
    role: 'Runner / Support',
    hp: 75,
    damage: 9,
    attackInterval: 0.85,
    moveSpeed: 2.35,
    creekSpeedMultiplier: 0.95,
    range: 0.85,
    personalLightRadius: HARE_PERSONAL_LIGHT,
    critterCount: 3,
    trait: 'Carries 1.5-tile lantern aura',
    abilityName: 'Kindle Dash',
    abilityDesc: 'Dash to tile or Lantern. Stun & +35% tower rate.',
    abilityCooldown: 14,
    recruitCost: 8,
  },
  otter: {
    species: 'otter',
    name: 'Otters',
    role: 'Creek Skirmisher',
    hp: 95,
    damage: 19,
    attackInterval: 0.82,
    moveSpeed: 1.7,
    creekSpeedMultiplier: 1.5,
    range: 0.9,
    personalLightRadius: 0,
    critterCount: 3,
    trait: 'Swims Creeks 150% speed; knocks foes into water',
    abilityName: 'River Ambush',
    abilityDesc: 'Lunge for burst dmg. Knock raiders back 1.2.',
    abilityCooldown: 14,
    recruitCost: 8,
  },
  squirrel: {
    species: 'squirrel',
    name: 'Squirrels',
    role: 'Ranged Archers',
    hp: 68,
    damage: 16,
    attackInterval: 1.05,
    moveSpeed: 1.55,
    creekSpeedMultiplier: 0.85,
    range: 2.5,
    personalLightRadius: 0,
    critterCount: 3,
    trait: 'Fires over Creeks & Bridges (2.5)',
    abilityName: 'Acorn Volley',
    abilityDesc: 'Rain 8 acorns. Slow 50% for 3.0s.',
    abilityCooldown: 16,
    recruitCost: 10,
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
    hp: 38,
    damage: 10,
    attackInterval: 0.95,
    moveSpeed: 1.12,
    hearthDamage: 1,
    isFlying: false,
    priority: 'hearth',
  },
  stoat: {
    kind: 'stoat',
    name: 'Stoat Bruiser',
    hp: 118,
    damage: 17,
    attackInterval: 1.15,
    moveSpeed: 0.68,
    hearthDamage: 2,
    isFlying: false,
    priority: 'lantern',
  },
  crow: {
    kind: 'crow',
    name: 'Crow Swooper',
    hp: 42,
    damage: 11,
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
