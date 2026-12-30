import type { EnemyKind, GamePhase, GridPos, LandmarkNode, MapArchetype, LightLink, TileKind, WavePlan } from './types';

export type KeeperId = 'badger' | 'hare' | 'otter' | 'squirrel';

export type Rarity = 'common' | 'rare';

export type CardKind =
  | 'path'
  | 'lantern'
  | 'acorn'
  | 'hive'
  | 'patch'
  | 'tactic'
  | 'action';

export type ActionId =
  | 'harvest_patch'
  | 'shift_fire'
  | 'snuff_draw'
  | 'echo_tactic'
  | 'patch_to_hive'
  | 'reclaim_building';

export type BossArcId = 'classic' | 'sky' | 'siege';

export type SpecialId =
  | 'prism_post'
  | 'millwheel'
  | 'bramble_gate'
  | 'briar_hive'
  | 'watchfire'
  | 'lookout'
  | 'lantern_bridge'
  | 'barricade'
  | 'bell_post'
  | 'flare_post'
  | 'spark_lantern'
  | 'thorn_orchard'
  | 'corner_trap';

export type RelicId =
  | 'short_wick'
  | 'winding_curse'
  | 'crow_berries'
  | 'golden_link'
  | 'overgrowth'
  | 'river_song'
  | 'royal_jelly'
  | 'bouncing_acorns'
  | 'ember_berries'
  | 'loop_power'
  | 'tidebreaker';

export type NightModifierId =
  | 'fog_bank'
  | 'heavy_rain'
  | 'crow_flock'
  | 'lantern_hunters'
  | 'new_moon';

export type RunRuleId =
  | 'empty_path'
  | 'crossfire'
  | 'last_light'
  | 'burning_road'
  | 'thorn_garden'
  | 'great_swarm';

export type CardPlayMode = 'build' | 'tonight';

export type TonightEffectKind =
  | 'fireline'
  | 'acorn_volley'
  | 'berry_bait'
  | 'loose_swarm'
  | 'bell_stun';

export interface TonightEffect {
  id: string;
  kind: TonightEffectKind;
  name: string;
  pos: GridPos;
  tiles: GridPos[];
  triggered: boolean;
  cooldown: number;
  chargesLeft?: number;
}

export interface Card {
  uid: string;
  kind: CardKind;
  specialId?: SpecialId;
  tacticId?: TonightEffectKind;
  actionId?: ActionId;
  rarity?: Rarity;
  name: string;
  shortDesc: string;
  /** Berry cost to play this card (0 for Path, Tactic & free Action cards, RUN_BUILD_COST for permanent Buildings). */
  cost?: number;
  /** Underlying 3D diorama tile mesh used when placing this card. */
  tileId: Extract<TileKind, 'path' | 'lantern' | 'acorn_tower' | 'beehive' | 'berry_patch'>;
}

export type DraftOption =
  | { kind: 'card'; specialId: SpecialId; rarity: Rarity; copies: number; name: string; shortDesc: string; cardKind: CardKind }
  | { kind: 'tactic'; tacticId: TonightEffectKind; rarity: Rarity; copies: number; name: string; shortDesc: string }
  | { kind: 'action'; actionId: ActionId; rarity: Rarity; copies: number; name: string; shortDesc: string }
  | { kind: 'relic'; relicId: RelicId; rarity: Rarity; name: string; shortDesc: string };

export interface PathheadState {
  id: string;
  /** Path grid coordinates ordered from Pathhead (spawn) -> tile adjacent to Fire. */
  tiles: GridPos[];
  /** True once raiders actively spawn from this pathhead. */
  active: boolean;
  /** Day on which a dormant pathhead activates (1 if active from start). */
  activatesOnDay: number;
  /** True if the pathhead has zero orthogonal empty tiles to extend into. */
  sealed: boolean;
  /** Number of 90-degree corners along this path. */
  corners: number;
}

export interface DawnReport {
  dayCompleted: number;
  baseIncome: number;
  patchCount: number;
  patchYield: number;
  creekBonus: number;
  loopBonus: number;
  watermillBonus: number;
  millwheelBonus: number;
  crowTitheBonus: number;
  royalJellyBonus?: number;
  emberTitheBonus?: number;
  newMoonBonus?: number;
  patchesRaided: number;
  patchesUnlit: number;
  patchesPaid: number;
  fireDamage: number;
  damageByEnemyAndPath: Array<{ kind: EnemyKind; pathNumber: number | null; damage: number; count: number }>;
  lanternsLost: GridPos[];
  patchesLost: GridPos[];
  fireHealed?: number;
  totalEarned: number;
  lanternsPutOut: number;
  bridgesBuilt: number;
  loopsClosed: number;
  landmarksLit: number;
}

export interface Breach {
  kind: EnemyKind;
  pathNumber: number | null;
  damage: number;
  path: GridPos[];
  lastCovered: GridPos | null;
}

export interface NetworkPreview {
  neighborPositions: GridPos[];
  wouldLightLandmarks: string[];
  loopEdges?: LightLink[];
  loopBeneficiaries?: GridPos[];
  loopGround?: GridPos[];
  darkenedPositions?: GridPos[];
  litPositions?: GridPos[];
}

export interface HoverInfo {
  pos: GridPos;
  valid: boolean;
  reason?: string;
  /** Short plain-English tags shown in the compact hover hint chip. */
  hints: string[];
  /** True when moving a lantern here with the Hare Keeper perk. */
  isLanternMove?: boolean;
  isTowerMove?: boolean;
  blockedTips?: GridPos[];
  exits?: GridPos[];
}

export interface Snapshot {
  phase: GamePhase;
  day: number;
  maxDays: number;
  seed: number;
  mapArchetype: MapArchetype;
  keeperId: KeeperId;
  fireHp: number;
  fireMaxHp: number;
  berries: number;
  estimatedIncome: number;
  skipCost: number;
  pocketCost: number;
  buyTileCost: number;
  canBuyCard: boolean;
  buyCard: Card | null;
  canTrade: boolean;
  tradeCard: Card | null;
  draftSkipBonus: number;
  /** Active card currently being placed (top of today's queue / selected hand card). */
  activeCard: Card | null;
  /** Guaranteed daily path card (playable separately from the hand). */
  pathCard: Card | null;
  /** Playable cards currently in today's hand. */
  handCards: Card[];
  /** UID of the currently selected card (may be pathCard or in handCards). */
  selectedCardUid: string | null;
  /** Whether the selected card builds permanently or triggers a one-night effect. */
  playMode: CardPlayMode;
  /** Plays remaining today for hand cards. */
  playsLeft: number;
  /** Max plays granted today (base + extra plays bought). */
  playsMax: number;
  /** Cost in berries to buy +1 extra play today. */
  extraPlayCost: number;
  /** Chosen run-defining rule (null until chosen before first placement on Day 1). */
  runRule: RunRuleId | null;
  /** Opening rule choices awaiting selection before Day 1 begins. */
  runRuleChoices: RunRuleId[];
  /** Rotating Day 5 / Day 9 boss arc rolled for this run. */
  bossArc: BossArcId;
  /** True after continuing past Night 9 Victory into Endless Nights. */
  isEndless: boolean;
  /** First-click source tile while aiming a 2-step Action card (e.g., Shift & Fire). */
  pendingActionFrom: GridPos | null;
  /** Most recent Tactic played this run (used by Echo Tactic). */
  lastTacticId: TonightEffectKind | null;
  /** One-night path/board effects queued for tonight. */
  tonightEffects: TonightEffect[];
  /** Armed lantern traps (used by Last Light rule). */
  armedLanterns: GridPos[];
  /** Remaining manual lantern arm uses today (Last Light rule). */
  armLanternsLeft: number;
  /** True when currently aiming to arm a Lantern trap. */
  armingLantern: boolean;
  /** Next card peeking behind active card. */
  nextCard: Card | null;
  /** All remaining cards queued after activeCard for today. */
  upcomingCards: Card[];
  /** Number of cards still remaining in today's queue (including activeCard). */
  queueRemaining: number;
  queueTotal: number;
  /** 1-slot reserve pocket. */
  pocketCard: Card | null;
  deckCount: number;
  discardCount: number;
  /** Free skip unlocked if the active card has zero legal tiles anywhere. */
  activeCardUnplaceable: boolean;
  /** Hare Keeper free lantern move available this Day. */
  freeLanternMovesLeft: number;
  /** Currently picked-up lantern pos while using the Hare move perk. */
  movingLanternFrom: GridPos | null;
  selectedPathIndex: number | null;
  redrawingPath: boolean;
  redrawPathIndices: number[];
  towerMode: 'move' | 'priority' | null;
  movingTowerFrom: GridPos | null;
  priorityTower: GridPos | null;
  canMoveTower: boolean;
  towerMoveCost: number;
  hasTowers: boolean;
  pathheads: PathheadState[];
  totalPathLength: number;
  bridgeCount: number;
  loopCount: number;
  loopBeneficiaries: number;
  putOutLanternCount: number;
  relics: RelicId[];
  nightModifier: NightModifierId | null;
  nextNightModifier: NightModifierId | null;
  draftChoices: DraftOption[];
  dawnReport: DawnReport | null;
  defenseSummary: string;
  bossPath: number | null;
  bossOutcome: string;
  nextNightTitle: string;
  landmarks: LandmarkNode[];
  wavePlan: WavePlan;
  enemiesRemaining: number;
  enemiesTotal: number;
  nightProgress: number;
  speedPreference: 1 | 2;
  isPaused: boolean;
  muted: boolean;
  hoverInfo: HoverInfo | null;
  /** End-of-run telemetry for replay motivation. */
  stats: {
    bestPathLength: number;
    loopsBuilt: number;
    bridgesBuilt: number;
    raidersStopped: number;
    crowsStopped: number;
    lanternsPutOut: number;
  };
  /** Reason string on defeat / summary line on victory. */
  resultSummary: string;
}
