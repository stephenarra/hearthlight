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
  RunModifierId,
  SeasonTheme,
  SpecialCardId,
  SpecialCardPillar,
  SpellCardId,
  SquadSpecies,
  TileKind,
} from './types';

export const GRID_SIZE = 12;
export const TILE_SIZE = 1.0;
export const FIRE_POS: GridPos = { x: 6, y: 6 };
export const MAX_DAYS = 10;
export const MAX_LIGHTS = 32;
export const COMBAT_STEP_SECONDS = 0.05;

export const LINK_RANGE = 2.5;
export const STAINED_GLASS_LINK_RANGE = 3.0;
export const FIRE_LIGHT_RADIUS = 1.6; // small, so reaching new ground takes Lanterns
export const LANTERN_LIGHT_RADIUS = 2.5;
export const ACORN_TOWER_LIGHT_RADIUS = 0;
export const BEEHIVE_LIGHT_RADIUS = 0;
export const BEEHIVE_RANGE = 1.5; // same as WEAVE_BUILDINGS.hive.reach
export const BEEHIVE_DAMAGE = 8;
export const BEEHIVE_CROW_MULT = 3;
export const BEEHIVE_INTERVAL = 1.15;
export const ACORN_TOWER_RANGE = 2.5;
export const OAK_RANGE = 3.5;
export const HARE_PERSONAL_LIGHT = 1.5;
export const SHRINE_STUN_RADIUS = 3.0;
export const SHRINE_STUN_DURATION = 2.6;
export const SHRINE_DAMAGE = 34;
export const SHRINE_COOLDOWN = 10.0;
export const APIARY_DAMAGE_BONUS = 0.2;
export const APIARY_SPEED_BONUS = 0.15;
export const FOG_LIGHT_MULTIPLIER = 0.8;

export const PATROL_LEASH_RADIUS = 1.4;
/** How tall high ground stands, for drawing it and anything on top. */
export const HILL_TOP = 0.6;
export const HIGH_GROUND_ELEVATION = 0.26;
export const HIGH_GROUND_RANGE_BONUS = 1.0;
export const HIGH_GROUND_SQUIRREL_DAMAGE_MULT = 1.2;
export const GUARD_CREW_RADIUS = 1.5;
export const SQUAD_CREW_SPEED_MULT = 1.3;
export const COBBLE_PATH_SQUAD_SPEED_MULT = 1.3;
export const ACORN_TOWER_DAMAGE = 24;
export const CREEK_SPLASH_DMG = 22;
export const CREEK_SPLASH_SLOW_DUR = 2.0;
export const CREEK_SPLASH_SLOW_FAC = 0.55;
export const OTTER_AUTO_KNOCKBACK_CD = 2.2;

export const ILLUMINATION_HOLD_NIGHTS = 3;
export const HARVEST_OFFERING_GOAL = 90;
export const FEAST_OFFERING_STEP = 15;

export const STARTING_BERRIES = 10;
export const LEAN_STARTING_BERRIES = 10;
export const GENEROUS_STARTING_BERRIES = 12;

export function getAlternateOpeningBerries(startingBerries: number): number {
  return startingBerries === STARTING_BERRIES ? GENEROUS_STARTING_BERRIES : STARTING_BERRIES;
}
export const PLACEMENTS_PER_DAY = 2;
export const SHORT_CAMPAIGN_NIGHTS = 6;
export const SHORT_CAMPAIGN_DRAFT_NIGHTS: readonly number[] = [1, 3];
export const SHORT_CAMPAIGN_MAPS = [
  { seed: 9021, archetype: 'twin_bridges' },
  { seed: 9003, archetype: 'open_clearing' },
] as const;
export const SHORT_CAMPAIGN_CHARTERS = ['fire_guards', 'river_friends', 'lamp_keepers'] as const;
export const REROLL_COST = 2;
export const REPAIR_COST = 3;
export const RELOCATION_COST = 1;
export const REPAIR_COST_PER_TILE = 3;
export const UPGRADE_COST = 7;
export const BERRY_TRAINING_COST = 3;
export const BERRY_CARD_COSTS: Record<CardTileKind, number> = {
  path: 1, lantern: 3, berry_patch: 4, acorn_tower: 3, beehive: 3,
};

export const FRONTIER_PALETTE_ORDER: readonly CardTileKind[] = [
  'lantern',
  'acorn_tower',
  'beehive',
  'berry_patch',
];

export const BUILDING_UPGRADE_SPECS: Record<Exclude<CardTileKind, 'path'>, { name: string; cost: number; desc: string }> = {
  lantern: { name: 'Grand Lantern', cost: 3, desc: '+0.7 light reach and +40% HP.' },
  acorn_tower: { name: 'Tall Acorn Tower', cost: 4, desc: '+35% damage and +0.5 range.' },
  beehive: { name: 'Royal Hive', cost: 4, desc: '+50% damage and +0.5 range.' },
  berry_patch: { name: 'Lush Patch', cost: 4, desc: '+2 Dawn berries beside water, +1 inland.' },
};

export const SPECIAL_CARD_SPECS: Record<SpecialCardId, { name: string; tileId: CardTileKind; cost: number; shortDesc: string; theme: string }> = {
  beacon_lantern: { name: 'Beacon Lantern', tileId: 'lantern', cost: 4, shortDesc: 'Shines 0.7 tiles farther than a Lantern.', theme: 'Light network' },
  watchfire: { name: 'Watchfire Post', tileId: 'lantern', cost: 5, shortDesc: 'Zaps nearby ground raiders while lit.', theme: 'Burning perimeter' },
  riverside_patch: { name: 'Riverside Patch', tileId: 'berry_patch', cost: 6, shortDesc: '+2 extra berries at Dawn when lit, undamaged, and beside a Creek or Bridge.', theme: 'Harvest village' },
  bramble_patch: { name: 'Bramble Patch', tileId: 'berry_patch', cost: 5, shortDesc: 'Shoots thorns at Crows while lit and boosts nearby Beehives.', theme: 'Spiked orchard' },
  lookout_tower: { name: 'Lookout Tower', tileId: 'acorn_tower', cost: 4, shortDesc: '+50% damage while an awake animal is within 1.5 tiles.', theme: 'Animal specialists' },
  briar_hive: { name: 'Briar Hive', tileId: 'beehive', cost: 5, shortDesc: 'Stings ground and air raiders, slowing them.', theme: 'Crowd control' },
  prism_post: { name: 'Prism Post', tileId: 'lantern', cost: 4, shortDesc: 'Its lit link wires burn raiders crossing them.', theme: 'Burning light web' },
};
export const SPECIAL_CARD_PILLAR: Record<SpecialCardId, SpecialCardPillar> = {
  beacon_lantern: 'light',
  watchfire: 'light',
  prism_post: 'light',
  lookout_tower: 'defense',
  briar_hive: 'defense',
  riverside_patch: 'harvest',
  bramble_patch: 'harvest',
};
export const SPECIAL_CARD_IDS: SpecialCardId[] = [
  'beacon_lantern',
  'watchfire',
  'prism_post',
  'riverside_patch',
  'bramble_patch',
  'lookout_tower',
  'briar_hive',
];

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

export const SPELL_CARD_IDS: SpellCardId[] = [
  'signal_flare',
  'bell_shock',
  'creek_surge',
  'kindle',
];

export const PRISM_WIRE_DAMAGE_PER_SEC = 18;
export const UNIFIED_DRAFT_DAYS: readonly number[] = [1, 3, 5, 7];
export const STARTER_DECK_SPECS: ReadonlyArray<{ kind: 'base'; tileId: CardTileKind } | { kind: 'spell'; spellId: SpellCardId }> = [
  { kind: 'base', tileId: 'acorn_tower' },
  { kind: 'base', tileId: 'acorn_tower' },
  { kind: 'base', tileId: 'beehive' },
  { kind: 'base', tileId: 'beehive' },
  { kind: 'base', tileId: 'berry_patch' },
  { kind: 'base', tileId: 'berry_patch' },
  { kind: 'spell', spellId: 'signal_flare' },
];

export const RUN_MODIFIER_SPECS: Record<RunModifierId, { id: RunModifierId; name: string; twist: string; boon: string; accent: string }> = {
  crow_season: {
    id: 'crow_season',
    name: 'Crow Season',
    twist: 'More, tougher crows (+25% HP) from Night 1',
    boon: 'Every crow yields +1 berry',
    accent: '#52627E',
  },
  long_nights: {
    id: 'long_nights',
    name: 'Long Nights',
    twist: 'Light reach −15%',
    boon: 'Lanterns cost −1 berry',
    accent: '#6E5B9A',
  },
  wild_harvest: {
    id: 'wild_harvest',
    name: 'Wild Harvest',
    twist: 'Base towers cost +1 berry',
    boon: 'Water patches yield +1 extra berry',
    accent: '#5C8F55',
  },
  path_pack: {
    id: 'path_pack',
    name: 'Path Pack',
    twist: 'Ground raiders +8% HP',
    boon: 'Training costs −1 berry',
    accent: '#B56B3D',
  },
};

export const ALL_RUN_MODIFIER_IDS: RunModifierId[] = [
  'crow_season',
  'long_nights',
  'wild_harvest',
  'path_pack',
];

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

export const DECK_WEIGHTS: Record<CardTileKind, number> = {
  path: 18,
  lantern: 24,
  acorn_tower: 16,
  berry_patch: 16,
  beehive: 12,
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

export const BOON_SPECS: Record<BoonId, BoonSpec> = {
  sturdy_flame: {
    id: 'sturdy_flame',
    name: 'Sturdy Flame',
    tagline: 'Lasts Longer',
    description: 'Lanterns take less damage & survive their first knockout hit at 1 HP.',
    accent: '#E8A838',
  },
  long_light: {
    id: 'long_light',
    name: 'Long Light',
    tagline: 'Longer Reach',
    description: 'Light lines reach much farther (3 tiles), but Lanterns break easier (−25% HP).',
    accent: '#6CA6B0',
  },
  berry_bees: {
    id: 'berry_bees',
    name: 'Berry Bees',
    tagline: 'Chases Crows',
    description: 'Lit Berry Patches send bees to chase nearby Crows.',
    accent: '#C97B32',
  },
  healing_creek: {
    id: 'healing_creek',
    name: 'Healing Creek',
    tagline: 'Swift in Water',
    description: 'Otters are faster, tougher & stronger, and heal fast in Creeks.',
    accent: '#4F9DA6',
  },
  twin_acorns: {
    id: 'twin_acorns',
    name: 'Twin Acorns',
    tagline: 'Double Shot',
    description: 'Acorn Towers and the Hollow Oak fire twice when supported by animals.',
    accent: '#9A634C',
  },
  fire_wave: {
    id: 'fire_wave',
    name: 'Fire Wave',
    tagline: 'Hits & Fixes',
    description: 'Fire zaps nearby raiders and fixes nearby tiles.',
    accent: '#D96B27',
  },
  crow_berries: {
    id: 'crow_berries',
    name: 'Crow Berries',
    tagline: 'Bonus Berries',
    description: 'Every Crow you stop gives +2 berries.',
    accent: '#4F5D75',
  },
  golden_harvest: {
    id: 'golden_harvest',
    name: 'Golden Harvest',
    tagline: 'Protects Berries',
    description: 'Protects a Berry Patch from the first raid each night and lowers the Harvest goal by 4.',
    accent: '#C99A2E',
  },
  easy_fixes: {
    id: 'easy_fixes',
    name: 'Easy Fixes',
    tagline: 'Cheap Fix',
    description: 'Fixes & relights cost 1 less berry. Lanterns are tougher (+40% HP).',
    accent: '#C66B3D',
  },
  quick_bell: {
    id: 'quick_bell',
    name: 'Quick Bell',
    tagline: 'Fast Powers',
    description: 'All animal powers recharge 25% faster.',
    accent: '#578275',
  },
  star_bonus: {
    id: 'star_bonus',
    name: 'Star Bonus',
    tagline: 'Landmark Gift',
    description: 'Each lit Landmark gives +2 berries every morning.',
    accent: '#6376B5',
  },
};

export const ALL_BOON_IDS: BoonId[] = Object.keys(BOON_SPECS) as BoonId[];

export const CHARTER_SPECS: Record<CharterId, CharterSpec> = {
  fire_guards: {
    id: 'fire_guards',
    name: 'Fire Guards',
    tagline: 'Safe & Steady',
    description: 'Fixes & relights cost 1 less berry; tougher Lanterns.',
    starterSquads: ['badger', 'hare'],
    startingBerries: STARTING_BERRIES,
    startingBoon: 'easy_fixes',
    accent: '#D97A32',
  },
  river_friends: {
    id: 'river_friends',
    name: 'River Friends',
    tagline: 'Fast in Water',
    description: 'Stronger, faster Otters that heal fast in Creeks.',
    starterSquads: ['otter', 'squirrel'],
    startingBerries: STARTING_BERRIES,
    startingBoon: 'healing_creek',
    accent: '#4F9DA6',
  },
  berry_pickers: {
    id: 'berry_pickers',
    name: 'Berry Pickers',
    tagline: 'Guard the Harvest',
    description: BOON_SPECS.golden_harvest.description,
    starterSquads: ['badger', 'squirrel'],
    startingBerries: STARTING_BERRIES,
    startingBoon: 'golden_harvest',
    accent: '#7FA352',
  },
  lamp_keepers: {
    id: 'lamp_keepers',
    name: 'Lamp Keepers',
    tagline: 'Longer Light',
    description: 'Light lines reach much farther; Lanterns break easier.',
    starterSquads: ['hare', 'otter'],
    startingBerries: STARTING_BERRIES,
    startingBoon: 'long_light',
    accent: '#E8A838',
  },
};

export const ALL_CHARTER_IDS: CharterId[] = [
  'fire_guards',
  'river_friends',
  'berry_pickers',
  'lamp_keepers',
];

/** Starting Charms are exclusive to their team and excluded from Dawn offers. */
export const CHARTER_EXCLUSIVE_BOON_IDS: BoonId[] = ALL_CHARTER_IDS.map(
  (id) => CHARTER_SPECS[id].startingBoon,
).filter((id): id is BoonId => id !== undefined);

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

export const MAP_ARCHETYPE_LABELS: Record<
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
  | 'third_path',
  string
> = {
  winding_creek: 'Winding Creek',
  forked_river: 'Forked River',
  high_hill: 'High Hill',
  corner_refuge: 'Corner Refuge',
  twin_bridges: 'Twin Bridges',
  open_clearing: 'Open Clearing',
  twin_isles: 'Twin Isles',
  stone_gorge: 'Stone Gorge',
  ancient_causeway: 'Ancient Causeway',
  mire_pools: 'Mire Pools',
  third_path: 'Third Path',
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

export const SQUAD_CARD_UPGRADES = {
  armor: { name: 'Armor', bonus: 40, stat: 'max HP' },
  attack: { name: 'Attack', bonus: 50, stat: 'basic attack damage' },
} as const;

export const SQUAD_SPECS: Record<SquadSpecies, SquadSpec> = {
  badger: {
    species: 'badger',
    name: 'Badgers',
    role: 'Blocker',
    hp: 270,
    damage: 33,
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
    hp: 225,
    damage: 29,
    attackInterval: 0.82,
    moveSpeed: 2.35,
    creekSpeedMultiplier: 0.95,
    range: 0.85,
    personalLightRadius: HARE_PERSONAL_LIGHT,
    critterCount: 3,
    trait: 'Carries light to reveal raiders',
    abilityName: 'Lantern Dash',
    abilityDesc: 'Dash & relight Lanterns that went out.',
    abilityCooldown: 9,
  },
  otter: {
    species: 'otter',
    name: 'Otters',
    role: 'Swimmer',
    hp: 180,
    damage: 29,
    attackInterval: 0.88,
    moveSpeed: 1.7,
    creekSpeedMultiplier: 1.5,
    range: 0.9,
    personalLightRadius: 0,
    critterCount: 3,
    trait: 'Swims fast & splashes raiders into creeks',
    abilityName: 'Splash Jump',
    abilityDesc: 'Jump in for big dmg & push raiders back.',
    abilityCooldown: 14,
  },
  squirrel: {
    species: 'squirrel',
    name: 'Squirrels',
    role: 'Archer',
    hp: 145,
    damage: 24,
    attackInterval: 1.12,
    moveSpeed: 1.55,
    creekSpeedMultiplier: 0.85,
    range: 2.0,
    personalLightRadius: 0,
    critterCount: 3,
    trait: 'Shoots farther from high ground',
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
  fireDamage: number;
  isFlying: boolean;
  priority: 'fire' | 'lantern' | 'berry';
}

/** Day the run raider first appears (exactly one that night). */
export const RUN_RAIDER_FROM_DAY = 3;
/** Raiders that night. The day they are introduced is deliberately small. */
export const RUN_RAIDER_INTRO_COUNT = 1;
/**
 * From the next day on, raiders take this share of the night's Weasel budget.
 * Raiders = round(budget × share / the raider's Weasel equivalent), and that many
 * Weasels' worth leave the budget. Applies to boss nights and Endless too.
 */
export const RUN_RAIDER_THREAT_SHARE = 0.5;
/** How many Weasels one raider is worth. */
export const RUN_BOAR_WEASEL_EQUIVALENT = 2;
export const RUN_MOLE_WEASEL_EQUIVALENT = 2;
/** Boar speed multiplier: just after a corner, plus a step for each straight tile, up to the max. */
export const RUN_BOAR_CORNER_SPEED_MULT = 0.7;
export const RUN_BOAR_SPEED_PER_STRAIGHT_TILE = 0.22;
export const RUN_BOAR_MAX_SPEED_MULT = 2.2;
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
    isFlying: false,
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
    fireDamage: 1,
    isFlying: true,
    priority: 'berry',
  },
  boar: {
    kind: 'boar',
    name: 'Bristle Boar',
    hp: 110,
    damage: 18,
    attackInterval: 1.1,
    moveSpeed: 0.8,
    fireDamage: 2,
    isFlying: false,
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
    isFlying: false,
    priority: 'fire',
  },
  stoat_boss: {
    kind: 'stoat_boss',
    name: 'The Lantern Thief',
    hp: 480,
    damage: 26,
    attackInterval: 1.05,
    moveSpeed: 0.56,
    fireDamage: 3,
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
    fireDamage: 4,
    isFlying: false,
    priority: 'fire',
  },
  crow_boss: {
    kind: 'crow_boss',
    name: 'Crow Matriarch',
    hp: 360,
    damage: 22,
    attackInterval: 1.0,
    moveSpeed: 0.88,
    fireDamage: 2,
    isFlying: true,
    priority: 'fire',
  },
  gale_boss: {
    kind: 'gale_boss',
    name: 'Gale Warden',
    hp: 620,
    damage: 28,
    attackInterval: 1.05,
    moveSpeed: 0.72,
    fireDamage: 3,
    isFlying: true,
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
    isFlying: false,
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
