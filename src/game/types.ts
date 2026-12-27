export type GamePhase =
  | 'TITLE'
  | 'DAY_PHASE'
  | 'NIGHT_PHASE'
  | 'DAWN_PHASE'
  | 'VICTORY'
  | 'GAME_OVER';

export type VictoryPath = 'hearthkeeper' | 'illumination' | 'harvest';

export type CharterId = 'hearthwardens' | 'riverfolk' | 'foragers' | 'lampliters';

export type PactId = 'deep_fog' | 'costly_mending' | 'lean_harvest' | 'night_swarm';

export type WaveArchetype =
  | 'runner_pack'
  | 'lantern_raiders'
  | 'creek_flank'
  | 'fog_bank'
  | 'murmuration'
  | 'siege'
  | 'boss_night';

export type TerrainKind = 'wilderness' | 'village' | 'creek';

export type TileKind =
  | 'empty'
  | 'hearth'
  | 'cobble_path'
  | 'bridge'
  | 'lantern_post'
  | 'squirrel_belfry'
  | 'berry_patch'
  | 'bramble_hedge'
  | 'hearth_brazier'
  | 'bee_hive'
  | 'cottage'; // decorative village cottage (also optional light anchor visual)

export type CardTileKind =
  | 'cobble_path'
  | 'lantern_post'
  | 'squirrel_belfry'
  | 'berry_patch'
  | 'bramble_hedge'
  | 'hearth_brazier'
  | 'bee_hive';

export type LandmarkKind =
  | 'abandoned_watermill'
  | 'ancient_hollow_oak'
  | 'wild_blackberry_thicket'
  | 'sunken_bell_shrine'
  | 'old_apiary';

export type SquadSpecies = 'badger' | 'hare' | 'otter' | 'squirrel';

export type EnemyKind = 'weasel' | 'stoat' | 'crow' | 'stoat_boss' | 'briarback_boss';

export type BoonId =
  | 'braided_wick'
  | 'stained_glass'
  | 'briar_apiaries'
  | 'river_current'
  | 'twin_bellringers'
  | 'hearth_embers'
  | 'briar_blood'
  | 'crows_tithe'
  | 'gilded_feast'
  | 'long_ember'
  | 'wayfarers_bell'
  | 'starlit_spire';

export type NightWeather = 'clear' | 'fog' | 'murmuration' | 'boss_night';

export type SeasonTheme = 'autumn' | 'frost' | 'spring';

export type MapArchetype = 'winding_creek' | 'forked_delta' | 'highland_ridge' | 'twin_ponds';

export type SynergyKind =
  | 'irrigated_berry'
  | 'choke_bramble'
  | 'high_watch_belfry'
  | 'lantern_chain'
  | 'berry_beehive'
  | 'brazier_warmth';

export interface SynergyTag {
  id: SynergyKind;
  label: string;
}

export interface BoonSpec {
  id: BoonId;
  name: string;
  tagline: string;
  description: string;
  accent: string;
}

export interface CharterSpec {
  id: CharterId;
  name: string;
  tagline: string;
  description: string;
  starterSquads: [SquadSpecies, SquadSpecies];
  startingBerries: number;
  startingBoon?: BoonId;
  harvestGoalDelta?: number;
  deckBias?: Partial<Record<CardTileKind, number>>;
  accent: string;
}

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
  isConnectedToHearth: boolean;
  isSnuffed: boolean; // Lantern Post destroyed -> stays as dark ruined post, can be relit!
  wasDamagedThisNight: boolean;
  tetheredNeighbors: GridPos[];
  fireCooldown: number; // used by squirrel_belfry
  placedAtTime: number; // simulation/visual timestamp for drop-in bounce
  landmarkId?: LandmarkKind;
  variant: number; // deterministic 0..1 visual seed
  wickSavedThisNight?: boolean; // Braided Wick boon guard per night
}

export interface LandmarkNode {
  gridPos: GridPos;
  landmarkId: LandmarkKind;
  name: string;
  description: string;
  isLit: boolean;
  berryYield: number;
  fireCooldown: number; // Ancient Hollow Oak acts as 3.5-tile Squirrel Belfry while lit
  raidedThisNight?: boolean; // Set when a Crow raids the Abandoned Watermill
  shrineReady?: boolean; // Sunken Bell Shrine tolls once per night while lit
}

export interface TetherEdge {
  id: string; // canonical sorted "x1,y1-x2,y2"
  from: GridPos;
  to: GridPos;
  isLit: boolean;
  snappedAt: number | null; // visual timestamp when snapped
  createdAt: number; // visual timestamp when tethered
}

export interface TileCard {
  uid: string;
  tileId: CardTileKind;
  name: string;
  shortDesc: string;
  cost: number; // 0 for free hand card, >0 if extra bought/special
}

export interface SquadState {
  id: string;
  species: SquadSpecies;
  name: string;
  currentTile: GridPos;
  anchorTile: GridPos; // assigned defensive post for smart patrol leash
  isIntercepting?: boolean;
  targetTile: GridPos | null;
  pos: { x: number; y: number }; // continuous grid-space coords (e.g. 5.0, 5.0)
  path: GridPos[];
  hp: number;
  maxHp: number;
  baseMaxHp: number;
  damage: number;
  attackCooldown: number;
  attackInterval: number;
  moveSpeed: number; // tiles per second
  creekSpeedMultiplier: number;
  range: number; // in tiles (Squirrel = 2.5, melee = 0.85)
  level: number;
  isKnockedOut: boolean;
  // Ability state
  abilityName: string;
  abilityDesc: string;
  abilityCooldown: number;
  abilityCooldownRemaining: number;
  abilityActiveRemaining: number; // e.g. Oak Shieldwall 5s
  // Buffs & state
  shieldwallActive: boolean;
  towerBuffRemaining: number; // Hare Kindle Dash aura marker
  personalLightRadius: number; // Hare = 1.5
  facingAngle: number; // radians
  // Animation cues
  attackAnimTimer: number;
  hitFlashTimer: number;
  dashTimer: number;
  critterCount: number;
}

export interface EnemyState {
  id: string;
  kind: EnemyKind;
  pos: { x: number; y: number }; // continuous grid coords
  path: GridPos[];
  pathIndex: number;
  hp: number;
  maxHp: number;
  damage: number;
  moveSpeed: number;
  attackCooldown: number;
  attackInterval: number;
  targetTile: GridPos | null;
  targetSquadId: string | null;
  slowTimer: number;
  slowFactor: number; // 0.35 bramble, 0.5 acorn volley
  facingAngle: number;
  attackAnimTimer: number;
  hitFlashTimer: number;
  isFlying: boolean;
  knockbackTimer: number;
  knockbackVel: { x: number; y: number };
  stunTimer?: number;
  isBoss?: boolean;
  summonTimer?: number;
}

export interface Projectile {
  id: string;
  kind: 'acorn' | 'volley_acorn';
  from: { x: number; y: number };
  to: { x: number; y: number };
  progress: number; // 0..1
  duration: number;
  arcHeight: number;
  damage: number;
  targetEnemyId: string | null;
  slowFactor: number;
  slowDuration: number;
  aoeRadius: number;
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
  totalEnemies: number;
  flavorText: string;
  weather: NightWeather;
  nightTitle?: string;
  bossKind?: 'stoat_boss' | 'briarback_boss';
  archetype?: WaveArchetype;
  forecastTag?: string;
}

export interface DawnReport {
  dayCompleted: number;
  baseBerryBonus: number;
  berryPatchCount: number;
  berryPatchYield: number;
  berryPatchBonus: number;
  watermillYield: number;
  irrigatedBerryBonus: number;
  thicketHealed: boolean;
  recoveredSquads: string[];
  totalBerriesEarned: number;
  tethersLit: number;
  tethersSnapped: number;
  landmarksLit: number;
  boonChoicesOffered?: BoonId[];
}

export type SimEvent =
  | { type: 'TILE_PLACED'; gridPos: GridPos; tileId: TileKind; isAutoBridge?: boolean }
  | { type: 'TETHER_CONNECTED'; from: GridPos; to: GridPos }
  | { type: 'TETHER_SNAPPED'; from: GridPos; to: GridPos }
  | { type: 'LANTERN_SNUFFED'; gridPos: GridPos }
  | { type: 'LANTERN_RELIT'; gridPos: GridPos }
  | { type: 'LANDMARK_LIT'; landmarkId: LandmarkKind; gridPos: GridPos; name: string }
  | { type: 'LANDMARK_DARKENED'; landmarkId: LandmarkKind; gridPos: GridPos; name: string }
  | { type: 'DUSK_BELL' }
  | { type: 'DAWN_CHIME'; day: number }
  | { type: 'SQUAD_SELECTED'; squadId: string | null }
  | { type: 'SQUAD_MOVE'; squadId: string; to: GridPos }
  | { type: 'ABILITY_SHIELDWALL'; gridPos: GridPos; squadId: string }
  | { type: 'ABILITY_KINDLE_DASH'; from: GridPos; to: GridPos; relit: boolean }
  | { type: 'ABILITY_RIVER_AMBUSH'; from: GridPos; to: GridPos; hitCount: number }
  | { type: 'ABILITY_ACORN_VOLLEY'; to: GridPos; count: number }
  | { type: 'PROJECTILE_FIRED'; kind: 'acorn' | 'volley_acorn'; from: GridPos; to: GridPos }
  | { type: 'PROJECTILE_HIT'; pos: { x: number; y: number }; isVolley: boolean }
  | { type: 'ENEMY_HIT'; pos: { x: number; y: number }; damage: number; killed: boolean }
  | { type: 'ENEMY_BLOCKED'; pos: { x: number; y: number } }
  | { type: 'HEARTH_DAMAGED'; hp: number; maxHp: number; pos: { x: number; y: number } }
  | { type: 'SQUAD_DAMAGED'; squadId: string; pos: { x: number; y: number }; damage: number; knockedOut: boolean }
  | { type: 'BERRY_TRAMPLED'; gridPos: GridPos }
  | { type: 'CARD_REROLL' }
  | { type: 'SQUAD_RECRUITED'; species: SquadSpecies }
  | { type: 'SQUAD_UPGRADED'; species: SquadSpecies; level: number }
  | { type: 'FLOATING_TEXT'; pos: { x: number; y: number }; text: string; color: string }
  | { type: 'CAMERA_SHAKE'; intensity: number; duration: number }
  | { type: 'HITSTOP'; duration: number }
  | { type: 'BERRY_ORB'; from: GridPos; count: number }
  | { type: 'BELL_TOLL'; gridPos: GridPos; radius: number }
  | { type: 'BOON_CHOSEN'; boonId: BoonId }
  | { type: 'BOSS_SPAWNED'; kind: 'stoat_boss' | 'briarback_boss'; pos: GridPos }
  | { type: 'HEARTH_PULSE'; radius: number }
  | { type: 'APIARY_STING'; from: GridPos; to: { x: number; y: number } }
  | { type: 'FEAST_OFFERED'; amount: number; total: number; goal: number }
  | { type: 'GAME_VICTORY'; path?: VictoryPath }
  | { type: 'GAME_OVER' };

export interface LightSource {
  x: number;
  y: number; // height offset in world units
  z: number;
  radius: number;
  intensity: number; // 1.0 full warm glow, 0.0 off
}

export interface HudSnapshot {
  phase: GamePhase;
  day: number;
  maxDays: number;
  hearthHp: number;
  hearthMaxHp: number;
  berries: number;
  estimatedBerryIncome: number;
  placementsLeft: number;
  maxPlacementsPerDay: number;
  hand: TileCard[];
  selectedCardUid: string | null;
  selectedSquadId: string | null;
  armedAbilitySquadId: string | null;
  charterId: CharterId;
  victoryPath: VictoryPath | null;
  illuminationStreak: number;
  illuminationGoal: number;
  harvestOffered: number;
  harvestGoal: number;
  feastOfferingStep: number;
  allLandmarksLit: boolean;
  squads: SquadState[];
  enemiesRemaining: number;
  enemiesTotal: number;
  wavePlan: WavePlan;
  landmarks: LandmarkNode[];
  tethersLitCount: number;
  snuffedLanternCount: number;
  timeScale: number;
  speedPreference: 1 | 2;
  isPaused: boolean;
  isSlowMo: boolean;
  hoveredTile: GridPos | null;
  hoveredTileInfo: {
    tileId: TileKind;
    terrain: TerrainKind;
    isConnected: boolean;
    isSnuffed: boolean;
    hp: number;
    maxHp: number;
    landmarkName?: string;
    landmarkLit?: boolean;
    canPlaceSelectedCard: boolean;
    placeReason?: string;
    willAutoBridge?: boolean;
    synergies?: SynergyTag[];
    wouldLightLandmarks?: string[];
  } | null;
  dawnReport: DawnReport | null;
  activeBoons: BoonId[];
  activePacts: PactId[];
  pendingBoonChoices: BoonId[];
  seasonTheme: SeasonTheme;
  mapArchetype?: MapArchetype;
  seed?: number;
  endlessMode: boolean;
  discoveredIds: string[];
  rerollCost: number;
  extraTileCost: number;
  repairCost: number;
  needsRepair: boolean;
  availableRecruits: SquadSpecies[];
  recruitCosts: Record<SquadSpecies, number>;
  upgradeCost: number;
  squadUpgradeCosts: Record<string, number>;
  objectiveText: string;
  nightProgress: number; // 0..1
  muted: boolean;
}
