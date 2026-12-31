import type { WeaveFlip } from './weave';
import type {
  BossEnemyKind, EnemyKind, GamePhase, GridPos, LandmarkNode, MapArchetype, LightLink, RunRaiderKind, TileKind, WavePlan,
} from './types';

export type { RunRaiderKind };


export type CardKind =
  | 'path'
  | 'lantern'
  | 'acorn'
  | 'hive'
  | 'patch';

export type BossArcId = 'classic' | 'sky' | 'siege';

export interface Card {
  uid: string;
  kind: CardKind;
  name: string;
  shortDesc: string;
  /** Berry cost to play this card (0 for Path). */
  cost?: number;
  /** Underlying 3D diorama tile mesh used when placing this card. */
  tileId: Extract<TileKind, 'path' | 'lantern' | 'acorn_tower' | 'beehive' | 'berry_patch'>;
}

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
  patchesRaided: number;
  patchesUnlit: number;
  patchesPaid: number;
  fireDamage: number;
  damageByEnemyAndPath: Array<{ kind: EnemyKind; pathNumber: number | null; damage: number; count: number }>;
  lanternsLost: GridPos[];
  patchesLost: GridPos[];
  fireHealed?: number;
  /** Fire health restored for surviving the mid-run boss. */
  bossHealed?: number;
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
  /** Share of health left when it reached the Fire, 0 to 1. */
  healthLeft: number;
}

export interface NetworkPreview {
  /** Radius of the proposed relay, only when it would connect to the Fire. */
  relayRadius?: number;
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
  blockedTips?: GridPos[];
  exits?: GridPos[];
  /** Path tiles your towers could hit if this card is placed here. */
  covered?: GridPos[];
}

export interface BossForecast {
  day: number;
  kind: BossEnemyKind;
  title: string;
  count: number;
  /** 1-based path numbers. Empty for flying bosses. */
  paths: number[];
  /** Fire health each boss takes on arrival. */
  fireDamage: number;
  blurb: string;
  heal: number;
}

export type HitChoice = 'none' | 'others' | 'special';

export interface Snapshot {
  /** The base rule this run changes. */
  flip: WeaveFlip | null;
  /** Tiles that raiders darkened last night. */
  pathLeft: number;
  liftsLeft: number;
  weavePlan: import('./weave').WeavePlan;
  /** Whose hits are marked along the path. Nobody's until the player asks. */
  hitView: HitChoice;
  phase: GamePhase;
  day: number;
  maxDays: number;
  seed: number;
  mapArchetype: MapArchetype;
  fireHp: number;
  fireMaxHp: number;
  berries: number;
  estimatedIncome: number;
  skipCost: number;
  pocketCost: number;
  /** Active card currently being placed (top of today's queue / selected hand card). */
  activeCard: Card | null;
  /** Guaranteed daily path card (playable separately from the hand). */
  pathCard: Card | null;
  /** Playable cards currently in today's hand. */
  handCards: Card[];
  /** UID of the currently selected card (may be pathCard or in handCards). */
  selectedCardUid: string | null;
  /** Plays remaining today for hand cards. */
  playsLeft: number;
  /** Max plays granted today (base + extra plays bought). */
  playsMax: number;
  /** Cost in berries to buy +1 extra play today. */
  extraPlayCost: number;
  /** Rotating Day 5 / Day 9 boss arc rolled for this run. */
  bossArc: BossArcId;
  /** This run's special raider. */
  runRaider: RunRaiderKind;
  /** Tiles where Moles come up, one per active ground path (empty unless the run raider is the Mole). */
  moleSurfaceTiles: GridPos[];
  /** True after continuing past Night 9 Victory into Endless Nights. */
  isEndless: boolean;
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
  selectedPathIndex: number | null;
  redrawingPath: boolean;
  redrawPathIndices: number[];
  pathheads: PathheadState[];
  totalPathLength: number;
  bridgeCount: number;
  loopCount: number;
  loopBeneficiaries: number;
  putOutLanternCount: number;
  dawnReport: DawnReport | null;
  defenseSummary: string;
  bossForecast: BossForecast | null;
  /** Connected light sources, including the Fire. */
  lightCount: number;
  bossOutcome: string;
  /** How close the player came to stopping the boss that was still up when the Fire went out. */
  bossHealthLeft: string;
  nextNightTitle: string;
  /** Enemies on the night after this one, by kind. */
  nextNightEnemies: Partial<Record<EnemyKind, number>>;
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
