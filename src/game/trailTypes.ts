import type { GamePhase, GridPos, LandmarkNode, MapArchetype, TileKind, WavePlan } from './types';

export type TrailKeeperId = 'badger' | 'hare' | 'otter' | 'squirrel';

export type TrailCardKind =
  | 'trail'
  | 'lantern'
  | 'acorn'
  | 'hive'
  | 'patch';

export type TrailSpecialId =
  | 'prism_post'
  | 'millwheel'
  | 'bramble_gate'
  | 'briar_hive'
  | 'watchfire'
  | 'lookout'
  | 'lantern_bridge'
  | 'barricade'
  | 'bell_post';

export type TrailRelicId =
  | 'short_wick'
  | 'winding_curse'
  | 'crows_tithe'
  | 'golden_tether'
  | 'overgrowth'
  | 'river_song';

export type TrailNightModifierId =
  | 'fog_bank'
  | 'heavy_rain'
  | 'murmuration'
  | 'lantern_hunters'
  | 'new_moon';

export interface TrailCard {
  uid: string;
  kind: TrailCardKind;
  specialId?: TrailSpecialId;
  name: string;
  shortDesc: string;
  /** Underlying 3D diorama tile mesh used when placing this card. */
  tileId: Extract<TileKind, 'cobble_path' | 'lantern_post' | 'squirrel_belfry' | 'bee_hive' | 'berry_patch'>;
}

export type TrailDraftOption =
  | { kind: 'card'; specialId: TrailSpecialId; copies: number; name: string; shortDesc: string; cardKind: TrailCardKind }
  | { kind: 'relic'; relicId: TrailRelicId; name: string; shortDesc: string };

export interface TrailheadState {
  id: string;
  /** Trail grid coordinates ordered from Trailhead (spawn) -> tile adjacent to Hearth. */
  tiles: GridPos[];
  /** True once raiders actively spawn from this trailhead. */
  active: boolean;
  /** Day on which a dormant trailhead activates (1 if active from start). */
  activatesOnDay: number;
  /** True if the trailhead has zero orthogonal empty tiles to extend into. */
  sealed: boolean;
  /** Number of 90-degree corners along this trail. */
  corners: number;
}

export interface TrailDawnReport {
  dayCompleted: number;
  baseIncome: number;
  patchCount: number;
  patchYield: number;
  creekBonus: number;
  richSoilBonus: number;
  loopBonus: number;
  watermillBonus: number;
  millwheelBonus: number;
  crowTitheBonus: number;
  newMoonBonus?: number;
  patchesRaided: number;
  patchesUnlit: number;
  hearthHealed?: number;
  totalEarned: number;
  lanternsSnuffed: number;
  bridgesBuilt: number;
  loopsClosed: number;
  landmarksLit: number;
}

export interface TrailHoverInfo {
  pos: GridPos;
  valid: boolean;
  reason?: string;
  /** Short plain-English tags shown in the compact hover hint chip. */
  hints: string[];
  /** True when clicking this tile relights a snuffed lantern. */
  isRelight?: boolean;
  /** True when moving a lantern here with the Hare Keeper perk. */
  isLanternMove?: boolean;
  relightCost?: number;
}

export interface TrailSnapshot {
  phase: GamePhase;
  day: number;
  maxDays: number;
  seed: number;
  mapArchetype: MapArchetype;
  keeperId: TrailKeeperId;
  hearthHp: number;
  hearthMaxHp: number;
  berries: number;
  estimatedIncome: number;
  skipCost: number;
  pocketCost: number;
  buyTileCost: number;
  canBuyCard: boolean;
  relightCost: number;
  draftSkipBonus: number;
  /** Active card currently being placed (top of today's queue). */
  activeCard: TrailCard | null;
  /** Next card peeking behind active card. */
  nextCard: TrailCard | null;
  /** All remaining cards queued after activeCard for today. */
  upcomingCards: TrailCard[];
  /** Number of cards still remaining in today's queue (including activeCard). */
  queueRemaining: number;
  queueTotal: number;
  /** 1-slot reserve pocket. */
  pocketCard: TrailCard | null;
  deckCount: number;
  discardCount: number;
  /** Free skip unlocked if the active card has zero legal tiles anywhere. */
  activeCardUnplaceable: boolean;
  /** Hare Keeper free lantern move available this Day. */
  freeLanternMovesLeft: number;
  /** Currently picked-up lantern pos while using the Hare move perk. */
  movingLanternFrom: GridPos | null;
  trailheads: TrailheadState[];
  totalTrailLength: number;
  bridgeCount: number;
  loopCount: number;
  snuffedLanternCount: number;
  relics: TrailRelicId[];
  nightModifier: TrailNightModifierId | null;
  nextNightModifier: TrailNightModifierId | null;
  draftChoices: TrailDraftOption[];
  dawnReport: TrailDawnReport | null;
  landmarks: LandmarkNode[];
  wavePlan: WavePlan;
  enemiesRemaining: number;
  enemiesTotal: number;
  nightProgress: number;
  speedPreference: 1 | 2;
  isPaused: boolean;
  muted: boolean;
  hoverInfo: TrailHoverInfo | null;
  /** End-of-run telemetry for replay motivation. */
  stats: {
    bestTrailLength: number;
    loopsBuilt: number;
    bridgesBuilt: number;
    raidersStopped: number;
    crowsStopped: number;
    lanternsSnuffed: number;
  };
  /** Reason string on defeat / summary line on victory. */
  resultSummary: string;
}
