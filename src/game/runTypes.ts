import type { BossSlot, Modifier, Hit, Relic } from './rules';
import type { BossEnemyKind, EnemyKind, GamePhase, GridPos, MapArchetype, RunRaiderKind, TileKind, WavePlan } from './types';

export type { RunRaiderKind };

export type CardKind =
  | 'path'
  | 'lantern'
  | 'acorn'
  | 'hive';

export interface Card {
  uid: string;
  kind: CardKind;
  name: string;
  shortDesc: string;
  /** Underlying 3D diorama tile mesh used when placing this card. */
  tileId: Extract<TileKind, 'path' | 'lantern' | 'acorn_tower' | 'beehive'>;
}

export interface PathheadState {
  id: string;
  /** Path grid coordinates ordered from Pathhead (spawn) -> tile adjacent to Fire. */
  tiles: GridPos[];
}

export interface DawnReport {
  dayCompleted: number;
  fireDamage: number;
  damageByEnemyAndPath: Array<{ kind: EnemyKind; damage: number; count: number }>;
}

/** What was wrong with the path near a building that hit nobody. */
export type IdleReason = 'far' | 'dark' | 'light';

/** What one raider went through last night, for the board at dawn or after a loss. */
export interface LookBack {
  hits: { pos: GridPos; hits: Hit[] }[];
  /** Where it was stopped, or null if nothing stopped it. */
  stopped: GridPos | null;
  /** Damage still missing when it got past everything. */
  short: number;
  idle: { pos: GridPos; why: IdleReason }[];
}

export interface Breach {
  kind: EnemyKind;
  damage: number;
  path: GridPos[];
  /** Share of health left when it reached the Fire, 0 to 1. */
  healthLeft: number;
}

export interface NetworkPreview {
  /** Radius of the proposed relay, only when it would connect to the Fire. */
  relayRadius?: number;
  neighborPositions: GridPos[];
}

export interface HoverInfo {
  pos: GridPos;
  valid: boolean;
  reason?: string;
  /** Short plain-English tags shown in the compact hover hint chip. */
  hints: string[];
}

export type HitChoice = 'none' | 'others' | 'special' | 'boss';

/** What the map should show for an upcoming boss (empty until its day). */
export interface BossPreview {
  kind: BossEnemyKind;
  night: number;
  alert: 'tomorrow' | 'tonight';
  /** Board tiles directly affected when this boss arrives. */
  affected: { pos: GridPos; text: string }[];
  /** Custom route line if the boss doesn't follow the main path. */
  route: GridPos[];
  /** Optional sign at the boss's entry point. */
  entryLabel: { pos: GridPos; text: string } | null;
}

export interface Snapshot {
  /** The base rule this run changes. */
  modifier: Modifier | null;
  /** This run's boss schedule, ordered by night. */
  bosses: readonly BossSlot[];
  relicAwake: Relic | null;
  relics: { kind: Relic; pos: GridPos }[];
  pathLeft: number;
  liftsLeft: number;
  hitPlan: import('./rules').HitPlan;
  /** Tonight from what has been placed, without the card being pointed with. */
  placedHits: import('./rules').HitPlan;
  /** Whose hits are marked along the path. Nobody's until the player asks. */
  hitView: HitChoice;
  phase: GamePhase;
  day: number;
  maxDays: number;
  seed: number;
  mapArchetype: MapArchetype;
  fireHp: number;
  fireMaxHp: number;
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
  /** This run's special raider. */
  runRaider: RunRaiderKind;
  /** Free skip unlocked if the active card has zero legal tiles anywhere. */
  activeCardUnplaceable: boolean;
  pathheads: PathheadState[];
  dawnReport: DawnReport | null;
  /** Buildings that hit nobody last night. Counted once the night is over. */
  hitNobody: number;
  defenseSummary: string;
  bossOutcome: string;
  /** How close the player came to stopping the boss that was still up when the Fire went out. */
  bossHealthLeft: string;
  /** Live health of the boss currently on the board during a night, if any. */
  activeBossHp?: { kind: BossEnemyKind; hp: number; maxHp: number } | null;
  wavePlan: WavePlan;
  enemiesRemaining: number;
  enemiesTotal: number;
  speedPreference: 1 | 2;
  isPaused: boolean;
  muted: boolean;
  hoverInfo: HoverInfo | null;
  /** End-of-run telemetry for replay motivation. */
  stats: {
    bestPathLength: number;
    bridgesBuilt: number;
    raidersStopped: number;
  };
  /** Reason string on defeat / summary line on victory. */
  resultSummary: string;
}
