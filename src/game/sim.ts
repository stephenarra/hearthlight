import {
  BEEHIVE_CROW_MULT,
  BEEHIVE_DAMAGE,
  BEEHIVE_INTERVAL,
  BEEHIVE_RANGE,
  ACORN_TOWER_DAMAGE,
  CARDINAL_DIRS,
  COMBAT_STEP_SECONDS,
  ENEMY_SPECS,
  GRID_SIZE,
  HIGH_GROUND_ELEVATION,
  LANTERN_LIGHT_RADIUS,
  NEIGHBOR_8_DIRS,
  OAK_RANGE,
  SHRINE_COOLDOWN,
  SHRINE_DAMAGE,
  SHRINE_STUN_DURATION,
  SHRINE_STUN_RADIUS,
  TILE_SPECS,
  RUN_BOAR_CORNER_SPEED_MULT,
  RUN_BOAR_MAX_SPEED_MULT,
  RUN_BOAR_SPEED_PER_STRAIGHT_TILE,
  RUN_MOLE_SURFACE_TILES,
  RUN_RAIDER_FROM_DAY,
  RUN_RAIDER_INTRO_COUNT,
  RUN_RAIDER_THREAT_SHARE,
  RUN_BOAR_WEASEL_EQUIVALENT,
  RUN_MOLE_WEASEL_EQUIVALENT,
  gridDist,
  isInBounds,
  sameTile,
  tileKey,
  LANDMARK_SPECS,
} from './constants';
import { createRng, generateMap } from './mapGen';
import {
  computeLightSources,
  distPointToSegment,
  getClosedLoopEdgeIds,
  isPointLit,
  isTileLitByPosition,
  previewPlacementLinks,
  recomputeNetwork,
  linkId,
} from './network';
import {
  RUN_RULE_CHOICE_DAY,
  RUN_MIDBOSS_DAY,
  RUN_MIDBOSS_HEAL,
  RUN_TWIN_BOSS_HP_SCALE,
  getEnemyHpScale,
  getEnemyName,
  getEnemyFireDamage,
  getEnemyBlurb,
  RUN_ARC_CONDUIT_BASE_DPS,
  RUN_ARC_CONDUIT_MAX_LOOPS,
  RUN_ARC_CONDUIT_PER_LOOP_DPS,
  RUN_LANTERN_HP_MULT,
  RUN_BARRICADE_DAMAGE,
  RUN_BARRICADE_SPEED_MULT,
  RUN_BASE_DAWN_INCOME,
  RUN_BEEHIVE_GROUND_MULT,
  RUN_BELL_POST_FIRE_RATE_BONUS,
  RUN_BELL_POST_RANGE,
  RUN_BOSS_ARCS,
  RUN_BOSS_MIN_SPEED_MULT,
  RUN_BRAMBLE_GATE_DAMAGE,
  RUN_BRAMBLE_GATE_SPEED_MULT,
  RUN_BRIAR_HIVE_GROUND_MULT,
  RUN_BRIAR_HIVE_SPEED_MULT,
  RUN_BRIDGE_SPEED_MULT,
  RUN_BURNING_ROAD_BASE_DPS,
  RUN_BURNING_ROAD_MAX_RUN,
  RUN_BURNING_ROAD_PER_TILE_DPS,
  RUN_CARD_SPECS,
    RUN_CROSSFIRE_RANGE,
  RUN_DRAFT_DAYS,
  RUN_DRAFT_RARE_BY_DAY,
  RUN_DRAFT_RARE_CHANCE,
  RUN_DRAFT_SKIP_BONUS,
  RUN_EMBER_BERRIES_PER_PUT_OUT,
  RUN_EMPTY_PATH_BRAMBLE_DPS,
  RUN_EMPTY_PATH_BESIDE_PATH_DAMAGE_MULT,
  RUN_RULE_ACORN_DAMAGE_MULT,
  RUN_RULE_HIVE_DAMAGE_MULT,
  describeDamageCut,
  RUN_ENEMY_HP_MULT,
  RUN_ENEMY_SPEED_MULT,
  RUN_FIRST_ENEMY_ARRIVAL,
  RUN_FLARE_BLAST_DAMAGE,
  RUN_FLARE_BLAST_RADIUS,
  RUN_FLARE_BLAST_STUN,
  RUN_FLARE_RELIGHT_DELAY,
  RUN_GOLDEN_LINK_LOOP_BONUS,
  RUN_GOLDEN_LINK_MAX_LOOPS,
  RUN_GREAT_SWARM_DAMAGE_MULT,
  RUN_HAND_SIZE,
  RUN_INTRO_WEASEL_INTERVAL,
  RUN_LAST_LIGHT_BLAST_BERRIES,
  RUN_LAST_LIGHT_BLAST_DAMAGE,
  RUN_LAST_LIGHT_BLAST_RADIUS,
  RUN_LAST_LIGHT_BLAST_STUN,
  RUN_LAST_LIGHT_TRIGGER_RADIUS,
  RUN_LOOP_FIRE_RATE_BONUS,
  RUN_LOOP_PATCH_BONUS,
  RUN_LOOP_RESONANCE_LOOPS_PER_SHOT,
  RUN_LOOP_RESONANCE_MAX_BONUS,
  RUN_LOOKOUT_SHOT_MULT,
  RUN_MAX_DAYS,
  RUN_MILLWHEEL_MAX_BONUS,
  RUN_MIN_SPEED_MULT,
  RUN_OVERGROWTH_FIRE_RATE_BONUS,
  RUN_PATCH_BASE_YIELD,
  RUN_PATCH_CREEK_BONUS,
  RUN_PLAYS_PER_DAY,
  RUN_POCKET_COST,
  RUN_PRISM_WIRE_DPS,
  RUN_RELIC_IDS,
  RUN_RELIC_SPECS,
  RUN_RICOCHET_DAMAGE_MULT,
  RUN_RICOCHET_RANGE,
  RUN_ROYAL_JELLY_BERRY_STEP,
  RUN_ROYAL_JELLY_MAX_STEPS,
  RUN_ROYAL_JELLY_RATE_PER_STEP,
  RUN_RULE_IDS,
  RUN_RULE_SPECS,
  RUN_SPECIAL_IDS,
  RUN_SPECIAL_SPECS,
  RUN_STARTING_BERRIES,
  RUN_STARTING_FIRE_HP,
  RUN_SWITCHBACK_BASE_DAMAGE,
  RUN_SWITCHBACK_MAX_CORNERS,
  RUN_SWITCHBACK_PER_CORNER_DAMAGE,
  RUN_SWITCHBACK_STUN,
  RUN_TARGET_RANGE_EPS,
  RUN_HIGH_GROUND_DAMAGE_MULT,
  RUN_LINK_RANGE,
  RUN_THORN_GARDEN_DAMAGE,
  RUN_THORN_GARDEN_INTERVAL,
  RUN_THORN_GARDEN_RANGE,
  RUN_THORN_GARDEN_YIELD_PENALTY,
  RUN_THORN_ORCHARD_BASE_DAMAGE,
  RUN_THORN_ORCHARD_INTERVAL,
  RUN_THORN_ORCHARD_MAX_PATCHES,
  RUN_THORN_ORCHARD_PER_PATCH_DAMAGE,
  RUN_THORN_ORCHARD_RANGE,
  RUN_TIDEBREAKER_COOLDOWN,
  RUN_TIDEBREAKER_DAMAGE,
  RUN_WATCHFIRE_DAMAGE,
  RUN_WATCHFIRE_INTERVAL,
  RUN_WATCHFIRE_RANGE,
  RUN_WINDING_CORNER_SLOW,
  RUN_WINDING_MAX_SLOW,
  getCardBerryCost,
  getExtraPlayCost,
  getLastLightArmsForDay,
  getSkipCost,
  getTowerRange,
  isWithinTowerRange,
  rollBossArc,
  rollRunRaider,
  rollRunRuleChoices,
  RUN_DRAFT_OPTION_TAGS,
  RUN_ENEMY_ANSWER_TAGS,
  RUN_STARTING_DECK,
  RUN_RULE_DRAFT_TAGS,
  describeDraftFit,
  type BoardFact,
  type DraftTag,
} from './rules';
import type {
  BossArcId,
  BossForecast,
  Breach,
  Card,
  CardKind,
  DawnReport,
  DraftOption,
  DraftRole,
  HoverInfo,
  NetworkPreview,
  RelicId,
  RunRuleId,
  Snapshot,
  SpecialId,
  PathheadState,
  RunRaiderKind,
} from './runTypes';
import type {
  BossEnemyKind,
  CardTileKind,
  DamageSourceId,
  EdgeSide,
  EnemyKind,
  EnemyState,
  GamePhase,
  GridPos,
  HudSnapshot,
  LandmarkNode,
  LightSource,
  MapArchetype,
  Projectile,
  SimEvent,
  SpawnGroupPlan,
  SquadState,
  LightLink,
  TileCard,
  TileNode,
  WavePlan,
} from './types';
import type { DioramaSim } from '../render/DioramaEngine';

interface PendingSpawn {
  time: number;
  kind: EnemyKind;
  pathheadIndex: number; // for ground raiders
  edge: EdgeSide;
  spawnPos: GridPos;
  path: GridPos[];
}

const BELFRY_FIRE_INTERVAL = 1.05;
const OAK_FIRE_INTERVAL = 1.25;
const SHRINE_INTERVAL = 8.0;
const STOAT_LANTERN_SEEK_RANGE = 1.4;
const ENEMY_RADIUS_EPS = RUN_TARGET_RANGE_EPS;

function countCorners(tiles: GridPos[]): number {
  let corners = 0;
  for (let i = 1; i < tiles.length - 1; i++) {
    const prev = tiles[i - 1];
    const curr = tiles[i];
    const next = tiles[i + 1];
    const dx1 = Math.sign(curr.x - prev.x);
    const dy1 = Math.sign(curr.y - prev.y);
    const dx2 = Math.sign(next.x - curr.x);
    const dy2 = Math.sign(next.y - curr.y);
    if (dx1 !== dx2 || dy1 !== dy2) {
      corners++;
    }
  }
  return corners;
}

function edgeForPos(pos: GridPos): EdgeSide {
  const dNorth = pos.y;
  const dSouth = GRID_SIZE - 1 - pos.y;
  const dWest = pos.x;
  const dEast = GRID_SIZE - 1 - pos.x;
  const min = Math.min(dNorth, dSouth, dWest, dEast);
  if (min === dNorth) return 'north';
  if (min === dSouth) return 'south';
  if (min === dWest) return 'west';
  return 'east';
}

function toTileCard(card: Card): TileCard {
  return {
    uid: card.uid,
    tileId: card.tileId,
    name: card.name,
    shortDesc: card.shortDesc,
    cost: getCardBerryCost(card),
  };
}

function oppositeDirScore(a: GridPos, b: GridPos, fire: GridPos): number {
  const ax = a.x - fire.x;
  const ay = a.y - fire.y;
  const bx = b.x - fire.x;
  const by = b.y - fire.y;
  const dot = ax * bx + ay * by;
  const mag = Math.hypot(ax, ay) * Math.hypot(bx, by);
  if (mag < 1e-6) return 0;
  return -dot / mag; // +1 for exact opposite directions
}

export class Sim implements DioramaSim {
  // DioramaSim public fields
  phase: GamePhase = 'DAY_PHASE';
  day = 1;
  seed = 1;
  grid: TileNode[][] = [];
  landmarks: LandmarkNode[] = [];
  links: LightLink[] = [];
  squads: SquadState[] = [];
  enemies: EnemyState[] = [];
  projectiles: Projectile[] = [];
  wavePlan: WavePlan;
  simTime = 0;
  nightFactor = 0;
  timeScale = 1;
  selectedCardUid: string | null = null;
  selectedSquadId: string | null = null;
  selectedTilePos: GridPos | null = null;
  hoveredTile: GridPos | null = null;
  hand: TileCard[] = [];

  // Run state
  mapArchetype: MapArchetype = 'winding_creek';
  firePos: GridPos = { x: 5, y: 5 };
  fireHp = RUN_STARTING_FIRE_HP;
  fireMaxHp = RUN_STARTING_FIRE_HP;
  berries = RUN_STARTING_BERRIES;

  dayQueue: Card[] = [];
  pathCard: Card | null = null;
  handCards: Card[] = [];
  playsLeft = RUN_PLAYS_PER_DAY;
  playsMax = RUN_PLAYS_PER_DAY;
  extraPlaysToday = 0;
  runRule: RunRuleId | null = null;
  runRuleChoices: RunRuleId[] = [];
  bossArc: BossArcId = 'classic';
  runRaider: RunRaiderKind = 'boar';
  isEndless = false;
  armedLanterns = new Set<string>();
  armLanternsLeft = 0;
  armingLantern = false;
  queueTotal = 0;
  pocketCard: Card | null = null;
  deck: Card[] = [];
  discard: Card[] = [];
  pendingDraftedCards: Card[] = [];
  skipsToday = 0;

  pathheads: PathheadState[] = [];
  relics: RelicId[] = [];
  draftChoices: DraftOption[] = [];
  dawnReport: DawnReport | null = null;
  loopCount = 0;
  selectedPathIndex: number | null = null;
  redrawingPath = false;
  breaches: Breach[] = [];
  raidedPatches: GridPos[] = [];
  lostLanterns: GridPos[] = [];
  defenseSummary = '';
  bossOutcome = '';
  bossHealthLeft = '';
  speedPreference: 1 | 2 = 1;
  isPaused = false;
  muted = false;
  hoverInfo: HoverInfo | null = null;
  resultSummary = '';

  stats = {
    bestPathLength: 0,
    loopsBuilt: 0,
    bridgesBuilt: 0,
    raidersStopped: 0,
    crowsStopped: 0,
    lanternsPutOut: 0,
  };

  // Internal state
  private rng = createRng(1);
  private draftRng = createRng(1);
  private rareOffered = false;
  private firstEnemyShown = false;
  private lastCovered = new Map<string, GridPos>();
  private lastTidebreakerAt = new Map<string, number>();
  private fireDamageTonight = 0;
  private uidCounter = 1;
  private events: SimEvent[] = [];
  private combatAccumulator = 0;
  private nightElapsed = 0;
  private pendingSpawns: PendingSpawn[] = [];
  private enemiesTotal = 0;
  private crowsKilledTonight = 0;
  private lanternsPutOutTonight = 0;
  private damageBySourceTonight: Partial<Record<DamageSourceId, number>> = {};
  private usedCausewayTiles = new Set<string>();
  private flarePendingRelights = new Map<string, number>();
  private flareRelightUsed = new Set<string>();
  private armedDetonatedTonight = new Set<string>();
  private pathSpecials = new Map<string, SpecialId>();
  private structureSpecials = new Map<string, SpecialId>();
  private enemySteppedPaths = new Map<string, Set<string>>();
  private enemyPathheadMap = new Map<string, string>();
  private lanternAttackTargets = new Map<string, GridPos>();
  private firedThornPatches = new Set<string>();
  private bestCoverage = { key: '', best: 0 };

  constructor(seed = 1) {
    this.wavePlan = {
      day: 1,
      groups: [],
      totalEnemies: 0,
      flavorText: '',
    };
    this.startNewRun(seed);
  }

  private nextUid(prefix: string): string {
    return `${prefix}_${this.uidCounter++}`;
  }

  private makeCard(kind: CardKind, specialId?: SpecialId): Card {
    if (specialId) {
      const spec = RUN_SPECIAL_SPECS[specialId];
      const card: Card = {
        uid: this.nextUid('card'),
        kind: spec.cardKind,
        specialId,
        rarity: spec.rarity,
        name: spec.name,
        shortDesc: spec.shortDesc,
        tileId: spec.tileId,
      };
      card.cost = getCardBerryCost(card);
      return card;
    }
    const spec = RUN_CARD_SPECS[kind];
    const card: Card = {
      uid: this.nextUid('card'),
      kind,
      name: spec.name,
      shortDesc: spec.shortDesc,
      tileId: spec.tileId,
    };
    card.cost = getCardBerryCost(card);
    return card;
  }

  private shuffle<T>(items: T[], rng = this.rng): T[] {
    const out = items.slice();
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
  }

  private hasRelic(relicId: RelicId): boolean {
    return this.relics.includes(relicId);
  }

  isFrontierMode(): boolean {
    return false;
  }

  private findSelectableCard(uid: string | null): Card | null {
    if (!uid) return null;
    if (this.pathCard && this.pathCard.uid === uid) return this.pathCard;
    return this.handCards.find((c) => c.uid === uid) ?? null;
  }

  get activeCard(): Card | null {
    if (this.phase !== 'DAY_PHASE') return null;
    const found = this.findSelectableCard(this.selectedCardUid);
    if (found) return found;
    return this.pathCard ?? this.handCards[0] ?? null;
  }

  get nextCard(): Card | null {
    if (this.phase !== 'DAY_PHASE') return null;
    const active = this.activeCard;
    return this.dayQueue.find((c) => c.uid !== active?.uid) ?? null;
  }

  startNewRun(seed = 1): void {
    this.seed = seed >>> 0;
    this.rng = createRng(this.seed);
    this.draftRng = createRng((this.seed ^ 0x7fb50d2d) >>> 0);
    this.rareOffered = false;
    this.uidCounter = 1;
    this.events = [];
    this.simTime = 0;
    this.nightFactor = 0;
    this.timeScale = 1;
    this.speedPreference = 1;
    this.isPaused = false;
    this.combatAccumulator = 0;

    this.phase = 'DAY_PHASE';
    this.day = 1;
    this.fireHp = RUN_STARTING_FIRE_HP;
    this.fireMaxHp = RUN_STARTING_FIRE_HP;
    this.berries = RUN_STARTING_BERRIES;
    this.squads = [];
    this.enemies = [];
    this.projectiles = [];
    this.links = [];
    this.relics = [];
    this.draftChoices = [];
    this.dawnReport = null;
    this.pocketCard = null;
    this.dayQueue = [];
    this.pathCard = null;
    this.handCards = [];
    this.playsLeft = RUN_PLAYS_PER_DAY;
    this.playsMax = RUN_PLAYS_PER_DAY;
    this.extraPlaysToday = 0;
    this.runRule = null;
    this.runRuleChoices = [];
    this.bossArc = rollBossArc(this.seed);
    this.runRaider = rollRunRaider(this.seed);
    this.isEndless = false;
    this.armedLanterns.clear();
    this.armLanternsLeft = 0;
    this.armingLantern = false;
    this.pendingDraftedCards = [];
    this.skipsToday = 0;
    this.hoveredTile = null;
    this.hoverInfo = null;
    this.resultSummary = '';
    this.defenseSummary = '';
    this.bossOutcome = '';
    this.bossHealthLeft = '';
    this.breaches = [];
    this.raidedPatches = [];
    this.lostLanterns = [];
    this.lastCovered.clear();
    this.lastTidebreakerAt.clear();
    this.fireDamageTonight = 0;
    this.firstEnemyShown = false;
    this.pathSpecials.clear();
    this.structureSpecials.clear();
    this.enemySteppedPaths.clear();
    this.enemyPathheadMap.clear();
    this.lanternAttackTargets.clear();
    this.firedThornPatches.clear();
    this.crowsKilledTonight = 0;
    this.lanternsPutOutTonight = 0;
    this.damageBySourceTonight = {};
    this.usedCausewayTiles.clear();
    this.flarePendingRelights.clear();
    this.flareRelightUsed.clear();
    this.armedDetonatedTonight.clear();
    this.pendingSpawns = [];
    this.enemiesTotal = 0;
    this.nightElapsed = 0;
    this.loopCount = 0;
    this.stats = {
      bestPathLength: 0,
      loopsBuilt: 0,
      bridgesBuilt: 0,
      raidersStopped: 0,
      crowsStopped: 0,
      lanternsPutOut: 0,
    };

    // 1. Generate base map from mapGen for rich terrain (creeks, cliffs, high ground, landmarks, rich soil).
    const generated = generateMap(this.seed);
    this.grid = generated.grid;
    this.landmarks = generated.landmarks;
    this.mapArchetype = generated.mapArchetype;
    this.firePos = { ...generated.firePos };

    // Reset starter structures. Only the Fire stays.
    for (let y = 0; y < GRID_SIZE; y++) {
      for (let x = 0; x < GRID_SIZE; x++) {
        const tile = this.grid[y][x];
        if (tile.tileId === 'fire') continue;
        if (
          tile.tileId === 'path' ||
          tile.tileId === 'bridge' ||
          tile.tileId === 'lantern' ||
          tile.tileId === 'berry_patch' ||
          tile.tileId === 'acorn_tower' ||
          tile.tileId === 'beehive'
        ) {
          tile.tileId = 'meadow';
          tile.hp = 0;
          tile.maxHp = 0;
          tile.baseLightRadius = 0;
          tile.currentLightRadius = 0;
          tile.isPutOut = false;
          tile.wasDamagedThisNight = false;
          this.applySpecialVisuals(tile, undefined);
          if (tile.terrain === 'wilderness') {
            tile.placed = false;
          }
        }
      }
    }

    // 2. Build 2 opposite-ish Pathheads (each 2 contiguous tiles radiating from Fire).
    this.initPathheads();

    // 3. Ensure Fire is lit and place 1 starter Berry Patch on a valid lit empty dry tile next to Fire.
    this.recomputePathNetwork(true);
    this.placeStarterBerryPatch();
    this.recomputePathNetwork(true);

    // 4. Build the starting deck.
    const starter = RUN_STARTING_DECK.map((id) =>
      id === 'lantern' || id === 'acorn' || id === 'hive' || id === 'patch'
        ? this.makeCard(id)
        : this.makeCard(RUN_SPECIAL_SPECS[id].cardKind, id));
    this.deck = this.shuffle(starter);
    this.discard = [];

    // 5. Start Day 1 queue & wave plan.
    this.beginDay(1);
  }

  private initPathheads(): void {
    const canBePathStart = (pos: GridPos): boolean => {
      if (!isInBounds(pos.x, pos.y)) return false;
      const t = this.grid[pos.y][pos.x];
      if (t.isCliff || t.landmarkId || t.tileId === 'fire') return false;
      if (t.terrain === 'creek') return false;
      return true;
    };

    // Candidate 2-tile radial stubs from Fire.
    interface Stub {
      tiles: [GridPos, GridPos]; // [head, adjacentToFire]
      dir: GridPos;
      score: number;
    }
    const stubs: Stub[] = [];
    for (const d1 of CARDINAL_DIRS) {
      const p1 = { x: this.firePos.x + d1.x, y: this.firePos.y + d1.y };
      if (!canBePathStart(p1)) continue;
      for (const d2 of CARDINAL_DIRS) {
        const p2 = { x: p1.x + d2.x, y: p1.y + d2.y };
        if (sameTile(p2, this.firePos) || !canBePathStart(p2)) continue;
        // Prefer going outward and having open dry ground ahead.
        const straightBonus = d1.x === d2.x && d1.y === d2.y ? 2 : 0;
        const dryBonus =
          (this.grid[p1.y][p1.x].terrain !== 'creek' ? 2 : 0) +
          (this.grid[p2.y][p2.x].terrain !== 'creek' ? 2 : 0);
        const edgeDist = Math.min(p2.x, GRID_SIZE - 1 - p2.x, p2.y, GRID_SIZE - 1 - p2.y);
        const openNeighbors = CARDINAL_DIRS.filter((d) => {
          const n = { x: p2.x + d.x, y: p2.y + d.y };
          return (
            isInBounds(n.x, n.y) &&
            !sameTile(n, p1) &&
            !sameTile(n, this.firePos) &&
            canBePathStart(n)
          );
        }).length;
        if (openNeighbors === 0) continue;
        // Strongly favor stubs whose head stays off the map edge so every archetype has room to sculpt paths.
        const edgePenalty = edgeDist === 0 ? -24 : edgeDist === 1 ? -4 : 2;
        const roomBonus = openNeighbors >= 2 ? 2.5 : 0;
        stubs.push({
          tiles: [p2, p1],
          dir: d1,
          score: straightBonus + dryBonus + edgeDist * 1.1 + openNeighbors * 0.8 + edgePenalty + roomBonus,
        });
      }
    }

    // Sort deterministically by score desc.
    stubs.sort((a, b) => b.score - a.score);

    const picked1 = stubs[0];
    let picked2: Stub | undefined;
    if (picked1) {
      let bestPairScore = -Infinity;
      for (let i = 1; i < stubs.length; i++) {
        const cand = stubs[i];
        // Disjoint from picked1
        if (
          cand.tiles.some((p) => picked1.tiles.some((q) => sameTile(p, q))) ||
          sameTile(cand.dir, picked1.dir)
        ) {
          continue;
        }
        const opp = oppositeDirScore(picked1.tiles[0], cand.tiles[0], this.firePos);
        const pairScore = opp * 4 + cand.score;
        if (pairScore > bestPairScore) {
          bestPairScore = pairScore;
          picked2 = cand;
        }
      }
    }

    const applyStubTile = (pos: GridPos) => {
      const tile = this.grid[pos.y][pos.x];
      if (tile.terrain === 'creek') {
        tile.tileId = 'bridge';
        tile.maxHp = TILE_SPECS.bridge.maxHp;
        tile.hp = TILE_SPECS.bridge.maxHp;
      } else {
        tile.tileId = 'path';
        tile.maxHp = TILE_SPECS.path.maxHp;
        tile.hp = TILE_SPECS.path.maxHp;
      }
      tile.placed = true;
      tile.baseLightRadius = 0;
    };

    const extendOutward = (tiles: GridPos[], otherTiles: GridPos[], minEdgeDist: number, requireFurther: boolean): void => {
      const head = tiles[0];
      const headDist = Math.hypot(head.x - this.firePos.x, head.y - this.firePos.y);
      const avoid = new Set([tileKey(this.firePos.x, this.firePos.y)]);
      for (const p of tiles) avoid.add(tileKey(p.x, p.y));
      for (const p of otherTiles) avoid.add(tileKey(p.x, p.y));
      let bestExt: GridPos | null = null;
      let bestExtScore = -Infinity;
      for (const d of CARDINAL_DIRS) {
        const cand = { x: head.x + d.x, y: head.y + d.y };
        if (!isInBounds(cand.x, cand.y) || avoid.has(tileKey(cand.x, cand.y))) continue;
        if (!canBePathStart(cand)) continue;
        const edgeDist = Math.min(cand.x, GRID_SIZE - 1 - cand.x, cand.y, GRID_SIZE - 1 - cand.y);
        if (edgeDist < minEdgeDist) continue;
        const distFromFire = Math.hypot(cand.x - this.firePos.x, cand.y - this.firePos.y);
        if (requireFurther && distFromFire <= headDist) continue;
        const openAhead = CARDINAL_DIRS.filter((nd) => {
          const nn = { x: cand.x + nd.x, y: cand.y + nd.y };
          return isInBounds(nn.x, nn.y) && !avoid.has(tileKey(nn.x, nn.y)) && canBePathStart(nn);
        }).length;
        if (openAhead === 0) continue;
        const otherGap = otherTiles.length
          ? Math.hypot(cand.x - otherTiles[0].x, cand.y - otherTiles[0].y)
          : 0;
        const sc = distFromFire * 1.6 + otherGap * 0.6 + openAhead * 0.5 + edgeDist * 0.4;
        if (sc > bestExtScore) {
          bestExtScore = sc;
          bestExt = cand;
        }
      }
      if (bestExt) tiles.unshift(bestExt);
    };

    this.pathheads = [];
    if (picked1) {
      const th1Tiles = picked1.tiles.map((p) => ({ ...p }));
      const otherTiles = picked2 ? picked2.tiles : [];
      // Extend starter Pathhead #1 to 3 tiles, and to 4 when open border room lets it push outward.
      extendOutward(th1Tiles, otherTiles, 0, false);
      extendOutward(th1Tiles, otherTiles, 2, true);
      for (const p of th1Tiles) applyStubTile(p);
      this.pathheads.push({
        id: 'th_1',
        tiles: th1Tiles,
        active: true,
        activatesOnDay: 1,
        sealed: false,
        corners: countCorners(th1Tiles),
      });
    }
    if (picked2) {
      const th2Tiles = picked2.tiles.map((p) => ({ ...p }));
      // Push dormant Pathhead #2 outward to 3 tiles when room permits so starter badges do not crowd the Fire.
      extendOutward(th2Tiles, this.pathheads[0]?.tiles ?? [], 2, true);
      for (const p of th2Tiles) applyStubTile(p);
      this.pathheads.push({
        id: 'th_2',
        tiles: th2Tiles,
        active: false,
        activatesOnDay: 4,
        sealed: false,
        corners: countCorners(th2Tiles),
      });
    }

    if (this.mapArchetype === 'third_path' && picked1 && picked2) {
      const usedTiles = this.pathheads.flatMap((th) => th.tiles);
      let picked3: Stub | undefined;
      let bestThirdScore = -Infinity;
      for (let i = 1; i < stubs.length; i++) {
        const cand = stubs[i];
        if (sameTile(cand.dir, picked1.dir) || sameTile(cand.dir, picked2.dir)) continue;
        if (cand.tiles.some((p) => usedTiles.some((q) => sameTile(p, q)))) continue;
        const opp1 = oppositeDirScore(picked1.tiles[0], cand.tiles[0], this.firePos);
        const opp2 = oppositeDirScore(picked2.tiles[0], cand.tiles[0], this.firePos);
        const pairScore = Math.min(opp1, opp2) * 5 + (opp1 + opp2) * 2 + cand.score;
        if (pairScore > bestThirdScore) {
          bestThirdScore = pairScore;
          picked3 = cand;
        }
      }
      if (picked3) {
        const th3Tiles = picked3.tiles.map((p) => ({ ...p }));
        extendOutward(th3Tiles, usedTiles, 2, true);
        for (const p of th3Tiles) applyStubTile(p);
        this.pathheads.push({
          id: 'th_3',
          tiles: th3Tiles,
          active: false,
          activatesOnDay: 7,
          sealed: false,
          corners: countCorners(th3Tiles),
        });
      }
    }

    this.recomputePathheadStats();
  }

  private placeStarterBerryPatch(): void {
    const candidates: GridPos[] = [];
    for (const d of NEIGHBOR_8_DIRS) {
      const x = this.firePos.x + d.x;
      const y = this.firePos.y + d.y;
      if (!isInBounds(x, y)) continue;
      const t = this.grid[y][x];
      if (
        t.terrain !== 'creek' &&
        !t.isCliff &&
        !t.landmarkId &&
        t.tileId === 'meadow' &&
        !this.isPathTile({ x, y }) &&
        isTileLitByPosition(this.grid, { x, y })
      ) {
        candidates.push({ x, y });
      }
    }
    // Prefer creek-adjacent for juicy synergy!
    candidates.sort((a, b) => {
      const aWater = this.isAdjacentToWater(a) ? 1 : 0;
      const bWater = this.isAdjacentToWater(b) ? 1 : 0;
      return bWater - aWater;
    });
    if (candidates.length > 0) {
      const p = candidates[0];
      const t = this.grid[p.y][p.x];
      t.tileId = 'berry_patch';
      t.placed = true;
      t.hp = TILE_SPECS.berry_patch.maxHp;
      t.maxHp = TILE_SPECS.berry_patch.maxHp;
      t.baseLightRadius = 0;
    }
  }

  private isPathTile(pos: GridPos): boolean {
    if (!isInBounds(pos.x, pos.y)) return false;
    const id = this.grid[pos.y][pos.x].tileId;
    if (id === 'path' || id === 'bridge') return true;
    return this.pathheads.some((th) => th.tiles.some((p) => sameTile(p, pos)));
  }

  private isAdjacentToWater(pos: GridPos): boolean {
    return CARDINAL_DIRS.some((d) => {
      const nx = pos.x + d.x;
      const ny = pos.y + d.y;
      if (!isInBounds(nx, ny)) return false;
      const t = this.grid[ny][nx];
      return t.terrain === 'creek' || t.tileId === 'bridge';
    });
  }

  private isAdjacentToPatch8(pos: GridPos): boolean {
    for (const d of NEIGHBOR_8_DIRS) {
      const nx = pos.x + d.x;
      const ny = pos.y + d.y;
      if (!isInBounds(nx, ny)) continue;
      if (this.grid[ny][nx].tileId === 'berry_patch') return true;
    }
    return false;
  }

  private isAdjacentToPathCorner8(pos: GridPos, pathheads = this.pathheads): boolean {
    const cornerKeys = new Set<string>();
    for (const th of pathheads) {
      for (let i = 1; i < th.tiles.length - 1; i++) {
        const prev = th.tiles[i - 1];
        const curr = th.tiles[i];
        const next = th.tiles[i + 1];
        const dx1 = Math.sign(curr.x - prev.x);
        const dy1 = Math.sign(curr.y - prev.y);
        const dx2 = Math.sign(next.x - curr.x);
        const dy2 = Math.sign(next.y - curr.y);
        if (dx1 !== dx2 || dy1 !== dy2) {
          cornerKeys.add(tileKey(curr.x, curr.y));
        }
      }
    }
    for (const d of NEIGHBOR_8_DIRS) {
      if (cornerKeys.has(tileKey(pos.x + d.x, pos.y + d.y))) return true;
    }
    return false;
  }

  private getBridgeCount(): number {
    let count = 0;
    for (let y = 0; y < GRID_SIZE; y++) {
      for (let x = 0; x < GRID_SIZE; x++) {
        if (this.grid[y][x].tileId === 'bridge') count++;
      }
    }
    return count;
  }

  private getPutOutLanternCount(): number {
    let count = 0;
    for (let y = 0; y < GRID_SIZE; y++) {
      for (let x = 0; x < GRID_SIZE; x++) {
        if (this.grid[y][x].tileId === 'lantern' && this.grid[y][x].isPutOut) count++;
      }
    }
    return count;
  }

  private recomputePathheadStats(): void {
    let bestLen = 0;
    for (const th of this.pathheads) {
      th.corners = countCorners(th.tiles);
      th.sealed = this.getValidHeadExtensions(th.tiles[0]).length === 0;
      if (th.tiles.length > bestLen) bestLen = th.tiles.length;
    }
    if (bestLen > this.stats.bestPathLength) {
      this.stats.bestPathLength = bestLen;
    }
  }

  private getValidHeadExtensions(head: GridPos, removed?: GridPos, occupied?: GridPos): GridPos[] {
    const out: GridPos[] = [];
    for (const d of CARDINAL_DIRS) {
      const p = { x: head.x + d.x, y: head.y + d.y };
      if (!this.isValidPathPlacementRaw(p, removed) || (occupied && sameTile(p, occupied))) continue;
      out.push(p);
    }
    return out;
  }

  private isAdjacentToBridge(pos: GridPos, removed?: GridPos): boolean {
    return NEIGHBOR_8_DIRS.some((d) => {
      const nx = pos.x + d.x;
      const ny = pos.y + d.y;
      return isInBounds(nx, ny) && this.grid[ny][nx].tileId === 'bridge' &&
        !(removed && sameTile(removed, { x: nx, y: ny }));
    });
  }

  /** Only a straight creek tile takes a Bridge. */
  private isBridgeableCreek(pos: GridPos): boolean {
    const isCreekAt = (x: number, y: number): boolean =>
      isInBounds(x, y) && this.grid[y][x].terrain === 'creek';
    const ew = (isCreekAt(pos.x - 1, pos.y) ? 1 : 0) + (isCreekAt(pos.x + 1, pos.y) ? 1 : 0);
    const ns = (isCreekAt(pos.x, pos.y - 1) ? 1 : 0) + (isCreekAt(pos.x, pos.y + 1) ? 1 : 0);
    const borderEW = pos.x === 0 || pos.x === GRID_SIZE - 1;
    const borderNS = pos.y === 0 || pos.y === GRID_SIZE - 1;
    return ((ew === 2 || (ew === 1 && borderEW)) && ns === 0) || ((ns === 2 || (ns === 1 && borderNS)) && ew === 0);
  }

  private isValidPathPlacementRaw(pos: GridPos, removed?: GridPos): boolean {
    if (!isInBounds(pos.x, pos.y)) return false;
    const t = this.grid[pos.y][pos.x];
    if (t.isCliff || t.landmarkId) return false;
    const vacant = removed && sameTile(pos, removed);
    if (!vacant && (
      t.tileId === 'fire' ||
      t.tileId === 'path' ||
      t.tileId === 'bridge' ||
      t.tileId === 'lantern' ||
      t.tileId === 'acorn_tower' ||
      t.tileId === 'beehive' ||
      t.tileId === 'berry_patch'
    )) {
      return false;
    }
    if (t.terrain === 'creek') {
      if (this.isAdjacentToBridge(pos, removed)) return false;
      if (!this.isBridgeableCreek(pos)) return false;
    }
    return !!vacant || !this.isPathTile(pos);
  }

  private allPathheadsSealed(): boolean {
    return this.pathheads.every((th) => th.sealed);
  }

  private findBranchSource(pos: GridPos, selected: number | null): { pathIndex: number; branchFrom: number } | null {
    for (let pathIndex = 0; pathIndex < this.pathheads.length; pathIndex++) {
      if (selected !== null && selected !== pathIndex) continue;
      const th = this.pathheads[pathIndex];
      for (let i = 0; i < th.tiles.length; i++) {
        const t = th.tiles[i];
        if (Math.abs(t.x - pos.x) + Math.abs(t.y - pos.y) === 1) {
          return { pathIndex, branchFrom: i };
        }
      }
    }
    return null;
  }

  private getRedrawPathIndices(): number[] {
    return this.pathheads.flatMap((th, index) => {
      if (th.tiles.length < 2) return [];
      const oldTip = th.tiles[0];
      const shared = this.pathheads.some((other) => other !== th && other.tiles.some((p) => sameTile(p, oldTip)));
      const canRedraw = !shared && this.getValidHeadExtensions(th.tiles[1], oldTip).some((p) => !sameTile(p, oldTip));
      return canRedraw ? [index] : [];
    });
  }

  selectPath(index: number | null, redraw = false): boolean {
    if (this.activeCard?.kind !== 'path') return false;
    if (index !== null && !this.pathheads[index]) return false;
    if (redraw && !this.getRedrawPathIndices().some((available) => index === null || index === available)) return false;
    this.cancelPlanningModes();
    this.selectedPathIndex = index;
    this.redrawingPath = redraw;
    this.updateHoverInfo();
    return true;
  }

  private getPathPlacement(
    pos: GridPos,
    useSelection = true,
  ): { pathIndex: number; removed?: GridPos; branchFrom?: number } | null {
    const redraw = useSelection && this.redrawingPath;
    const selected = useSelection ? this.selectedPathIndex : null;
    const candidates = redraw ? this.getRedrawPathIndices() : this.pathheads.map((_, i) => i);
    for (const pathIndex of candidates) {
      if (selected !== null && selected !== pathIndex) continue;
      const th = this.pathheads[pathIndex];
      const removed = redraw ? th.tiles[0] : undefined;
      if (removed && sameTile(pos, removed)) continue;
      const head = th.tiles[redraw ? 1 : 0];
      if (Math.abs(head.x - pos.x) + Math.abs(head.y - pos.y) !== 1) continue;
      if (this.isValidPathPlacementRaw(pos, removed)) return { pathIndex, removed };
    }
    if (!redraw && this.allPathheadsSealed() && this.isValidPathPlacementRaw(pos)) {
      return this.findBranchSource(pos, selected);
    }
    return null;
  }

  private getProposedPathheads(
    pos: GridPos,
    placement: { pathIndex: number; removed?: GridPos; branchFrom?: number },
  ): PathheadState[] {
    const { pathIndex, removed, branchFrom } = placement;
    const proposed = [...this.pathheads];
    const source = proposed[pathIndex];
    const tiles = [{ ...pos }, ...source.tiles.slice(branchFrom ?? (removed ? 1 : 0))];
    const changed = { ...source, tiles, corners: countCorners(tiles) };
    if (branchFrom !== undefined) proposed.push({ ...changed, id: `branch_${proposed.length}` });
    else proposed[pathIndex] = changed;
    return proposed;
  }

  private clearPlacedTile(tile: TileNode): void {
    tile.tileId = 'meadow';
    tile.placed = tile.terrain === 'village';
    tile.hp = 0;
    tile.maxHp = 0;
    tile.baseLightRadius = 0;
    tile.currentLightRadius = 0;
    tile.fireCooldown = 0;
    tile.isPutOut = false;
    tile.wasDamagedThisNight = false;
    this.applySpecialVisuals(tile, undefined);
  }

  private applySpecialVisuals(tile: TileNode, specialId?: SpecialId): void {
    if (!specialId) {
      tile.specialCardId = undefined;
      tile.pathSpecialId = undefined;
      tile.specialLabel = undefined;
      return;
    }
    tile.pathSpecialId = specialId;
    tile.specialLabel = RUN_SPECIAL_SPECS[specialId].name;
    // Map overlapping specials onto existing DioramaEngine 3D props and prism-wire effects.
    if (specialId === 'prism_post') tile.specialCardId = 'prism_post';
    else if (specialId === 'watchfire') tile.specialCardId = 'watchfire';
    else if (specialId === 'lookout') tile.specialCardId = 'lookout_tower';
    else if (specialId === 'briar_hive') tile.specialCardId = 'briar_hive';
    else if (specialId === 'millwheel') tile.specialCardId = 'riverside_patch';
    else tile.specialCardId = undefined;
  }

  getDormantPathheads(): { pos: GridPos; activatesOnDay: number }[] {
    const out: { pos: GridPos; activatesOnDay: number }[] = [];
    for (const th of this.pathheads) {
      if (!th.active && this.day < th.activatesOnDay && th.tiles.length > 0) {
        out.push({ pos: { ...th.tiles[0] }, activatesOnDay: th.activatesOnDay });
      }
    }
    return out;
  }

  private recomputePathNetwork(snapLight = false): void {
    const res = recomputeNetwork(
      this.grid,
      this.landmarks,
      this.links,
      this.simTime,
      RUN_LINK_RANGE,
      true,
    );

    this.links = res.links;

    // Count independent closed loops in connected relay graph using cycle rank = E - V + 1.
    const litEdges = this.links.filter((e) => e.isLit).length;
    const connectedRelays = res.connectedNodes.length;
    this.loopCount = connectedRelays > 0 ? Math.max(0, litEdges - connectedRelays + 1) : 0;
    if (this.loopCount > this.stats.loopsBuilt) {
      this.stats.loopsBuilt = this.loopCount;
    }

    if (snapLight) {
      for (let y = 0; y < GRID_SIZE; y++) {
        for (let x = 0; x < GRID_SIZE; x++) {
          const tile = this.grid[y][x];
          tile.currentLightRadius =
            tile.isConnectedToFire && !tile.isPutOut ? tile.baseLightRadius : 0;
        }
      }
    }

    for (const e of res.newlyConnectedLinks) {
      this.events.push({ type: 'LINK_CONNECTED', from: e.from, to: e.to });
    }
    for (const e of res.newlySnappedLinks) {
      this.events.push({ type: 'LINK_SNAPPED', from: e.from, to: e.to });
    }
    for (const lm of res.newlyLitLandmarks) {
      this.events.push({
        type: 'LANDMARK_LIT',
        landmarkId: lm.landmarkId,
        gridPos: lm.gridPos,
        name: lm.name,
      });
    }
    for (const lm of res.newlyDarkenedLandmarks) {
      this.events.push({
        type: 'LANDMARK_DARKENED',
        landmarkId: lm.landmarkId,
        gridPos: lm.gridPos,
        name: lm.name,
      });
    }
  }

  private drawFromDeck(): Card {
    if (this.deck.length === 0) {
      if (this.discard.length > 0) {
        this.deck = this.shuffle(this.discard);
        this.discard = [];
      } else {
        // Fallback safety card
        return this.makeCard('lantern');
      }
    }
    return this.deck.shift()!;
  }

  private drawCardForSlot0(): Card {
    // Prefer drafted special path card from pendingDraftedCards first.
    const pendingIdx = this.pendingDraftedCards.findIndex((c) => c.kind === 'path');
    if (pendingIdx !== -1) {
      return this.pendingDraftedCards.splice(pendingIdx, 1)[0];
    }
    // Or prefer a special path card currently in the deck.
    const deckPathIdx = this.deck.findIndex((c) => c.kind === 'path');
    if (deckPathIdx !== -1) {
      return this.deck.splice(deckPathIdx, 1)[0];
    }
    return this.makeCard('path');
  }

  private syncDayQueueView(): void {
    this.dayQueue = [
      ...(this.pathCard ? [this.pathCard] : []),
      ...this.handCards,
    ];
  }

  private beginDay(day: number): void {
    this.day = day;
    this.phase = 'DAY_PHASE';
    this.nightFactor = 0;
    this.skipsToday = 0;
    this.extraPlaysToday = 0;
    this.playsLeft = RUN_PLAYS_PER_DAY;
    this.playsMax = RUN_PLAYS_PER_DAY;
    if (!this.runRule && day >= RUN_RULE_CHOICE_DAY) this.runRuleChoices = rollRunRuleChoices(this.seed, 3);
    this.armedLanterns.clear();
    this.armLanternsLeft = this.runRule === 'last_light' ? getLastLightArmsForDay(day) : 0;
    this.armingLantern = false;
    this.cancelPlanningModes();
    this.breaches = [];
    this.raidedPatches = [];
    this.lostLanterns = [];
    this.lastCovered.clear();
    this.lastTidebreakerAt.clear();
    this.fireDamageTonight = 0;
    this.firstEnemyShown = false;
    for (const row of this.grid) {
      for (const tile of row) {
        tile.wasDamagedThisNight = false;
      }
    }
    this.firedThornPatches.clear();
    this.enemies = [];
    this.projectiles = [];
    this.pendingSpawns = [];
    this.enemySteppedPaths.clear();
    this.enemyPathheadMap.clear();
    this.lanternAttackTargets.clear();

    // Wake dormant pathheads on their activation day.
    for (let i = 0; i < this.pathheads.length; i++) {
      const th = this.pathheads[i];
      if (!th.active && day >= th.activatesOnDay) {
        th.active = true;
        this.events.push({
          type: 'FLOATING_TEXT',
          pos: { x: th.tiles[0].x, y: th.tiles[0].y },
          text: `Path ${i + 1} opens!`,
          color: '#E8A838',
        });
      }
    }

    // Separate guaranteed Path card (free to play anytime) + 4-card Hand (choose 2 plays).
    this.pathCard = this.drawCardForSlot0();
    const hand: Card[] = [];

    // Put any drafted non-path cards into today's hand first (up to RUN_HAND_SIZE).
    while (hand.length < RUN_HAND_SIZE) {
      const pendingIdx = this.pendingDraftedCards.findIndex((c) => c.kind !== 'path');
      if (pendingIdx === -1) break;
      hand.push(this.pendingDraftedCards.splice(pendingIdx, 1)[0]);
    }
    while (hand.length < RUN_HAND_SIZE) {
      hand.push(this.drawFromDeck());
    }

    // Day 1 has no run rule yet, so always deal an Acorn Tower to defend with.
    if (day === 1 && !hand.some((c) => c.kind === 'acorn')) {
      const idx = this.deck.findIndex((c) => c.kind === 'acorn');
      if (idx !== -1) {
        // Give up a duplicate so the only Lantern or Beehive in hand is kept.
        const slot = Math.max(0, hand.findIndex((c, i) => hand.some((o, j) => j > i && o.kind === c.kind)));
        const [tower] = this.deck.splice(idx, 1);
        this.deck.push(hand[slot]);
        hand[slot] = tower;
      }
    }

    this.handCards = hand;
    this.queueTotal = (this.pathCard ? 1 : 0) + this.handCards.length;
    this.selectedCardUid = this.pathCard?.uid ?? this.handCards[0]?.uid ?? null;
    this.syncDayQueueView();
    this.syncHandAndSelection();
    this.recomputePathheadStats();
    this.wavePlan = this.buildWavePlan(day);
  }

  private syncHandAndSelection(): void {
    this.syncDayQueueView();
    if (this.selectedCardUid && !this.findSelectableCard(this.selectedCardUid)) {
      this.selectedCardUid = this.pathCard?.uid ?? (this.playsLeft > 0 ? (this.handCards[0]?.uid ?? null) : null);
    }
    if (!this.selectedCardUid && this.phase === 'DAY_PHASE') {
      if (this.pathCard) this.selectedCardUid = this.pathCard.uid;
      else if (this.playsLeft > 0 && this.handCards[0]) this.selectedCardUid = this.handCards[0].uid;
    }
    const active = this.activeCard;
    if (active) {
      this.hand = [toTileCard(active)];
      this.selectedCardUid = active.uid;
    } else {
      this.hand = [];
      this.selectedCardUid = null;
    }
    this.updateHoverInfo();
  }

  pickRunRule(ruleId: RunRuleId): boolean {
    if (this.phase !== 'DAY_PHASE') return false;
    // Tests and custom runs may lock in a rule before it is offered.
    if (this.runRule || !RUN_RULE_IDS.includes(ruleId)) return false;
    this.runRule = ruleId;
    this.runRuleChoices = [];
    this.armLanternsLeft = ruleId === 'last_light' ? getLastLightArmsForDay(this.day) : 0;
    this.events.push({
      type: 'FLOATING_TEXT',
      pos: { x: this.firePos.x, y: this.firePos.y },
      text: RUN_RULE_SPECS[ruleId].name,
      color: RUN_RULE_SPECS[ruleId].accent,
    });
    this.updateHoverInfo();
    return true;
  }

  setArmLanternMode(active: boolean): boolean {
    if (this.phase !== 'DAY_PHASE') return false;
    if (active && (this.runRule !== 'last_light' || this.armLanternsLeft <= 0)) return false;
    this.cancelPlanningModes();
    this.armingLantern = active;
    this.updateHoverInfo();
    return true;
  }

  canArmLanternAt(pos: GridPos): boolean {
    if (this.phase !== 'DAY_PHASE' || this.runRule !== 'last_light' || this.armLanternsLeft <= 0) return false;
    if (!isInBounds(pos.x, pos.y)) return false;
    const tile = this.grid[pos.y][pos.x];
    if (tile.tileId !== 'lantern' || tile.isPutOut || !tile.isConnectedToFire) return false;
    return !this.armedLanterns.has(tileKey(pos.x, pos.y));
  }

  armLanternAt(pos: GridPos): boolean {
    if (!this.canArmLanternAt(pos)) return false;
    this.armedLanterns.add(tileKey(pos.x, pos.y));
    this.armLanternsLeft--;
    this.armingLantern = false;
    this.events.push({
      type: 'FLOATING_TEXT',
      pos: { x: pos.x, y: pos.y },
      text: 'Trap set!',
      color: RUN_RULE_SPECS.last_light.accent,
    });
    this.updateHoverInfo();
    return true;
  }

  private nextSelection(): string | null {
    const next = this.playsLeft > 0 ? this.handCards[0] : undefined;
    return next?.uid ?? this.pathCard?.uid ?? null;
  }

  buyExtraPlay(): boolean {
    if (this.phase !== 'DAY_PHASE') return false;
    if (this.runRuleChoices.length > 0) return false;
    if (this.handCards.length === 0 || this.playsLeft >= this.handCards.length) return false;
    const cost = getExtraPlayCost(this.extraPlaysToday);
    if (this.berries < cost) return false;
    this.berries -= cost;
    this.extraPlaysToday++;
    this.playsLeft++;
    this.playsMax++;
    if (!this.selectedCardUid && this.handCards[0]) {
      this.selectedCardUid = this.handCards[0].uid;
    }
    this.events.push({
      type: 'FLOATING_TEXT',
      pos: { x: this.firePos.x, y: this.firePos.y },
      text: '+1 play',
      color: '#F5C469',
    });
    this.syncHandAndSelection();
    return true;
  }

  getEmptyPathBrambleTiles(): GridPos[] {
    if (this.runRule !== 'empty_path') return [];
    const seen = new Set<string>();
    const out: GridPos[] = [];
    for (let y = 0; y < GRID_SIZE; y++) {
      for (let x = 0; x < GRID_SIZE; x++) {
        const t = this.grid[y][x];
        if (t.tileId !== 'path' && t.tileId !== 'bridge') continue;
        for (const d of CARDINAL_DIRS) {
          const nx = x + d.x;
          const ny = y + d.y;
          if (!isInBounds(nx, ny)) continue;
          const nt = this.grid[ny][nx];
          if (nt.tileId !== 'meadow' || nt.terrain === 'creek' || nt.isCliff || nt.landmarkId) continue;
          const k = tileKey(nx, ny);
          if (seen.has(k)) continue;
          seen.add(k);
          out.push({ x: nx, y: ny });
        }
      }
    }
    return out;
  }

  private isEmptyBrambleCandidate(pos: GridPos): boolean {
    if (this.runRule !== 'empty_path' || !isInBounds(pos.x, pos.y)) return false;
    const t = this.grid[pos.y][pos.x];
    if (t.tileId !== 'meadow' || t.terrain === 'creek' || t.isCliff || t.landmarkId) return false;
    return CARDINAL_DIRS.some((d) => {
      const nx = pos.x + d.x;
      const ny = pos.y + d.y;
      if (!isInBounds(nx, ny)) return false;
      const nt = this.grid[ny][nx];
      return nt.tileId === 'path' || nt.tileId === 'bridge';
    });
  }

  private getPathTileBrambleCount(pos: GridPos): number {
    if (this.runRule !== 'empty_path') return 0;
    let count = 0;
    for (const d of CARDINAL_DIRS) {
      const nx = pos.x + d.x;
      const ny = pos.y + d.y;
      if (!isInBounds(nx, ny)) continue;
      const nt = this.grid[ny][nx];
      if (nt.tileId === 'meadow' && nt.terrain !== 'creek' && !nt.isCliff && !nt.landmarkId) {
        count++;
      }
    }
    return count;
  }

  private computeBurningRoadMap(pathheads = this.pathheads): Map<string, number> {
    const map = new Map<string, number>();
    for (const th of pathheads) {
      if (!th.active) continue;
      const tiles = th.tiles;
      const n = tiles.length;
      if (n < 2) continue;
      const isCorner = new Array<boolean>(n).fill(false);
      for (let i = 1; i < n - 1; i++) {
        const dx1 = Math.sign(tiles[i].x - tiles[i - 1].x);
        const dy1 = Math.sign(tiles[i].y - tiles[i - 1].y);
        const dx2 = Math.sign(tiles[i + 1].x - tiles[i].x);
        const dy2 = Math.sign(tiles[i + 1].y - tiles[i].y);
        if (dx1 !== dx2 || dy1 !== dy2) isCorner[i] = true;
      }
      let start = 0;
      while (start < n) {
        if (isCorner[start]) {
          start++;
          continue;
        }
        let end = start;
        while (end < n && !isCorner[end]) end++;
        const runLen = end - start;
        if (runLen >= 2) {
          for (let i = start; i < end; i++) {
            const k = tileKey(tiles[i].x, tiles[i].y);
            const prev = map.get(k) ?? 0;
            if (runLen > prev) map.set(k, runLen);
          }
        }
        start = end;
      }
    }
    return map;
  }

  getBurningRoadTiles(): Array<{ pos: GridPos; runLen: number }> {
    if (this.runRule !== 'burning_road') return [];
    const map = this.computeBurningRoadMap();
    const out: Array<{ pos: GridPos; runLen: number }> = [];
    for (const [k, runLen] of map.entries()) {
      const [x, y] = k.split(',').map(Number);
      out.push({ pos: { x, y }, runLen });
    }
    return out;
  }

  private getBurningRoadDps(runLen: number): number {
    return RUN_BURNING_ROAD_BASE_DPS + (Math.min(runLen, RUN_BURNING_ROAD_MAX_RUN) - 1) * RUN_BURNING_ROAD_PER_TILE_DPS;
  }

  getCrossfireLaneCount(pos: GridPos, range = RUN_CROSSFIRE_RANGE): number {
    let hits = 0;
    for (const d of CARDINAL_DIRS) {
      for (let step = 1; step <= Math.floor(range); step++) {
        const nx = pos.x + d.x * step;
        const ny = pos.y + d.y * step;
        if (!isInBounds(nx, ny)) break;
        const t = this.grid[ny][nx];
        if (t.tileId === 'path' || t.tileId === 'bridge') hits++;
      }
    }
    return hits;
  }

  private isWithinRelayLinkRange(pos: GridPos, removed?: GridPos): boolean {
    const grid = removed ? this.copyNetworkWithout(removed).grid : this.grid;
    return previewPlacementLinks(grid, [], pos, 'lantern', RUN_LINK_RANGE).neighborPositions.length > 0;
  }

  canPlaceCard(pos: GridPos, card: Card): { valid: boolean; reason?: string; willAutoBridge?: boolean } {
    if (!isInBounds(pos.x, pos.y)) {
      return { valid: false, reason: 'Out of bounds' };
    }
    if (this.runRuleChoices.length > 0) {
      return { valid: false, reason: 'Choose a rule first' };
    }
    const isPathSlot = !!this.pathCard && card.uid === this.pathCard.uid;
    if (!isPathSlot && card.kind !== 'path' && this.playsLeft <= 0) {
      return { valid: false, reason: 'No plays left today' };
    }
    const tile = this.grid[pos.y][pos.x];

    const buildCost = getCardBerryCost(card);
    if (buildCost > 0 && this.berries < buildCost) {
      return { valid: false, reason: `Needs ${buildCost} berries` };
    }

    if (card.kind === 'path') {
      const placement = this.getPathPlacement(pos, card.uid === this.activeCard?.uid);
      if (placement) {
        const special = placement.removed
          ? this.pathSpecials.get(tileKey(placement.removed.x, placement.removed.y)) ?? card.specialId
          : card.specialId;
        if (special === 'lantern_bridge' && !this.isWithinRelayLinkRange(pos, placement.removed)) {
          return { valid: false, reason: 'Place closer to the Fire or another Lantern' };
        }
        return { valid: true, willAutoBridge: tile.terrain === 'creek' };
      }
      if (!this.isValidPathPlacementRaw(pos)) {
        if (tile.isCliff) return { valid: false, reason: 'Can’t build on cliffs' };
        if (tile.landmarkId) return { valid: false, reason: 'Can’t build on a landmark' };
        if (this.isPathTile(pos)) return { valid: false, reason: 'Already a path' };
        if (tile.terrain === 'creek') {
          if (this.isAdjacentToBridge(pos)) {
            return { valid: false, reason: 'Can’t build next to another Bridge' };
          }
          if (!this.isBridgeableCreek(pos)) {
            return {
              valid: false,
              reason: 'Bridges only fit across a straight creek',
            };
          }
        }
        return { valid: false, reason: 'Spot already taken' };
      }
      return { valid: false, reason: this.redrawingPath ? 'Pick a marked spot to move the end of the path' : 'Place at the end of a path' };
    }

    // Structures & lanterns cannot go on creeks, cliffs, landmarks, causeways, fire, paths, or occupied tiles.
    if (tile.terrain === 'creek') return { valid: false, reason: 'Can’t build in the creek' };
    if (tile.isCliff) return { valid: false, reason: 'Can’t build on cliffs' };
    if (tile.landmarkId) return { valid: false, reason: 'Can’t build on a landmark' };
    if (tile.isCauseway) return { valid: false, reason: 'Ancient road — build beside it' };
    if (tile.tileId !== 'meadow' || this.isPathTile(pos)) {
      return { valid: false, reason: 'Spot already taken' };
    }

    if (card.kind === 'lantern') {
      if (!this.isWithinRelayLinkRange(pos)) {
        return { valid: false, reason: 'Place closer to the Fire or another Lantern' };
      }
      return { valid: true };
    }

    // Towers, Hives, Patches MUST be on lit watercolor tiles.
    if (!isTileLitByPosition(this.grid, pos)) {
      return { valid: false, reason: 'Too dark. Build on colored ground' };
    }
    return { valid: true };
  }

  getCardPlacement(pos: GridPos, card: TileCard): { valid: boolean; reason?: string; willAutoBridge?: boolean } {
    const active = this.activeCard;
    if (active && active.uid === card.uid) {
      return this.canPlaceCard(pos, active);
    }
    // Fallback by tileId
    const fallbackKind: CardKind =
      card.tileId === 'path'
        ? 'path'
        : card.tileId === 'lantern'
          ? 'lantern'
          : card.tileId === 'acorn_tower'
            ? 'acorn'
            : card.tileId === 'beehive'
              ? 'hive'
              : 'patch';
    return this.canPlaceCard(pos, { ...card, kind: fallbackKind, tileId: RUN_CARD_SPECS[fallbackKind].tileId });
  }

  isActiveCardUnplaceable(): boolean {
    const active = this.activeCard;
    if (!active) return false;
    for (let y = 0; y < GRID_SIZE; y++) {
      for (let x = 0; x < GRID_SIZE; x++) {
        if (this.canPlaceCard({ x, y }, active).valid) return false;
      }
    }
    return true;
  }

  placeActiveCardAt(pos: GridPos): boolean {
    if (this.phase !== 'DAY_PHASE') return false;
    const card = this.activeCard;
    if (!card) return false;

    const check = this.canPlaceCard(pos, card);
    if (!check.valid) return false;

    const tile = this.grid[pos.y][pos.x];
    const key = tileKey(pos.x, pos.y);
    const isPathSlot = !!this.pathCard && card.uid === this.pathCard.uid;
    const handIdx = this.handCards.findIndex((c) => c.uid === card.uid);

    let returnToDeck = false;
    let bonusPathGranted = false;
    if (card.kind === 'path') {
      const placement = this.getPathPlacement(pos);
      if (!placement) return false;
      let special = card.specialId;
      const movedBridge = !!placement.removed && this.grid[placement.removed.y][placement.removed.x].tileId === 'bridge';
      if (placement.removed) {
        const old = placement.removed;
        const oldKey = tileKey(old.x, old.y);
        const existingSpecial = this.pathSpecials.get(oldKey);
        if (existingSpecial) {
          special = existingSpecial;
          returnToDeck = !!card.specialId;
        }
        this.pathSpecials.delete(oldKey);
        this.clearPlacedTile(this.grid[old.y][old.x]);
      }
      const isBridge = tile.terrain === 'creek';
      const newTileId = isBridge ? 'bridge' : 'path';
      tile.tileId = newTileId;
      tile.placed = true;
      tile.maxHp = TILE_SPECS[newTileId].maxHp;
      tile.hp = tile.maxHp;
      tile.baseLightRadius = special === 'lantern_bridge' ? LANTERN_LIGHT_RADIUS : 0;
      tile.placedAtTime = this.simTime;
      tile.wasDamagedThisNight = false;
      if (isBridge) this.stats.bridgesBuilt++;
      if (special) this.pathSpecials.set(key, special);
      this.applySpecialVisuals(tile, special);
      this.pathheads = this.getProposedPathheads(pos, placement);
      this.events.push({ type: 'TILE_PLACED', gridPos: { ...pos }, tileId: newTileId, isAutoBridge: isBridge });
      const causewayStep = !!tile.isCauseway && !this.usedCausewayTiles.has(key);
      if (causewayStep) this.usedCausewayTiles.add(key);
      if (causewayStep) {
        bonusPathGranted = true;
        this.events.push({
          type: 'FLOATING_TEXT',
          pos: { x: pos.x, y: pos.y },
          text: '+1 Path step',
          color: '#E8C56E',
        });
      }
    } else {
      tile.tileId = card.tileId;
      tile.placed = true;
      tile.isPutOut = false;
      tile.wasDamagedThisNight = false;
      tile.placedAtTime = this.simTime;
      tile.fireCooldown = 0;

      const spec = TILE_SPECS[card.tileId];
      let maxHp = spec.maxHp;
      if (card.tileId === 'lantern') {
        maxHp = Math.round(maxHp * RUN_LANTERN_HP_MULT);
      }
      tile.maxHp = maxHp;
      tile.hp = maxHp;
      tile.baseLightRadius = spec.baseLightRadius;
      if (card.specialId) this.structureSpecials.set(key, card.specialId);
      this.applySpecialVisuals(tile, card.specialId);

      this.events.push({ type: 'TILE_PLACED', gridPos: { ...pos }, tileId: card.tileId });
    }

    // Deduct berry cost for permanent Buildings (0 for Path cards).
    const buildCost = getCardBerryCost(card);
    if (buildCost > 0) this.berries -= buildCost;

    // Consume from path slot (free play!) or from hand (spends 1 play).
    if (isPathSlot) {
      this.pathCard = null;
    } else if (handIdx !== -1) {
      this.handCards.splice(handIdx, 1);
      this.playsLeft = Math.max(0, this.playsLeft - 1);
    }
    if (returnToDeck) this.deck.push(card);
    else if (card.kind !== 'path' || card.specialId) this.discard.push(card);

    this.cancelPlanningModes();
    if (bonusPathGranted) {
      if (!this.pathCard) {
        this.pathCard = this.makeCard('path');
        this.selectedCardUid = this.pathCard.uid;
      } else {
        const bonusCard = this.makeCard('path');
        this.handCards.unshift(bonusCard);
        this.playsLeft += 1;
        this.playsMax += 1;
        this.selectedCardUid = bonusCard.uid;
      }
    } else {
      this.selectedCardUid = this.nextSelection();
    }
    this.recomputePathheadStats();
    this.recomputePathNetwork(false);
    this.wavePlan = this.buildWavePlan(this.day);
    this.syncHandAndSelection();
    return true;
  }

  pocketOrSwapActiveCard(): boolean {
    if (this.phase !== 'DAY_PHASE') return false;
    const active = this.activeCard;

    if (this.pocketCard === null) {
      if (!active) return false;
      if (this.pathCard && active.uid === this.pathCard.uid) return false;
      if (this.berries < RUN_POCKET_COST) return false;
      const idx = this.handCards.findIndex((c) => c.uid === active.uid);
      if (idx === -1) return false;
      this.berries -= RUN_POCKET_COST;
      this.pocketCard = this.handCards.splice(idx, 1)[0];
      this.selectedCardUid = this.handCards[0]?.uid ?? this.pathCard?.uid ?? null;
      this.syncHandAndSelection();
      return true;
    }

    // Free pull back into hand (or swap with selected hand card!).
    const handIdx = active ? this.handCards.findIndex((c) => c.uid === active.uid) : -1;
    if (handIdx !== -1) {
      const prevPocket = this.pocketCard;
      this.pocketCard = this.handCards[handIdx];
      this.handCards[handIdx] = prevPocket;
      this.selectedCardUid = prevPocket.uid;
    } else {
      this.handCards.push(this.pocketCard);
      this.selectedCardUid = this.pocketCard.uid;
      this.pocketCard = null;
    }
    this.syncHandAndSelection();
    return true;
  }

  isPlanningPointLit(pos: GridPos): boolean {
    return isInBounds(pos.x, pos.y) && isTileLitByPosition(this.grid, pos);
  }

  private getRemainingThreats(): number {
    return (
      this.pendingSpawns.length +
      this.enemies.filter((e) => e.hp > 0 && !(e.isFlying && e.isRetreating)).length
    );
  }

  private enemyName(kind: EnemyKind): string {
    return getEnemyName(kind, this.wavePlan?.bossCount);
  }

  /** The next boss night at or after `fromDay`, with the paths it would take on today's board. */
  getBossForecast(fromDay = this.day): BossForecast | null {
    const last = this.isEndless ? fromDay + 4 : RUN_MAX_DAYS;
    for (let day = fromDay; day <= last; day++) {
      const comp = this.getWaveComposition(day);
      if (!comp.boss) continue;
      const count = comp.bossCount ?? 1;
      const paths = this.buildSpawnSchedule(day, this.pathheads)
        .filter((s) => s.kind === comp.boss && s.pathheadIndex >= 0)
        .map((s) => s.pathheadIndex + 1)
        .sort((a, b) => a - b);
      return {
        day,
        kind: comp.boss,
        title: comp.title,
        count,
        paths,
        fireDamage: getEnemyFireDamage(comp.boss, count),
        blurb: getEnemyBlurb(comp.boss, count),
        heal: day === RUN_MIDBOSS_DAY ? RUN_MIDBOSS_HEAL : 0,
      };
    }
    return null;
  }

  skipActiveCard(): boolean {
    if (this.phase !== 'DAY_PHASE') return false;
    const active = this.activeCard;
    if (!active) return false;

    const free = this.isActiveCardUnplaceable();
    const cost = free ? 0 : getSkipCost(this.skipsToday);
    if (this.berries < cost) return false;

    this.berries -= cost;
    if (!free) this.skipsToday++;
    if (this.pathCard && active.uid === this.pathCard.uid) {
      if (active.specialId) this.discard.push(active);
      this.pathCard = null;
    } else {
      const idx = this.handCards.findIndex((c) => c.uid === active.uid);
      if (idx !== -1) {
        const popped = this.handCards.splice(idx, 1)[0];
        if (!(popped.kind === 'path' && !popped.specialId)) this.discard.push(popped);
      }
    }
    this.selectedCardUid = this.handCards[0]?.uid ?? this.pathCard?.uid ?? null;
    this.events.push({ type: 'CARD_REROLL' });
    this.syncHandAndSelection();
    return true;
  }

  private clearPutOutLanterns(): void {
    let cleared = 0;
    for (let y = 0; y < GRID_SIZE; y++) {
      for (let x = 0; x < GRID_SIZE; x++) {
        const tile = this.grid[y][x];
        if (tile.tileId !== 'lantern' || !tile.isPutOut) continue;
        const key = tileKey(x, y);
        if (this.runRule === 'last_light' && this.armedDetonatedTonight.has(key)) {
          // Armed Last Light traps relight automatically at Dawn!
          tile.isPutOut = false;
          tile.hp = tile.maxHp;
          cleared++;
          continue;
        }
        this.structureSpecials.delete(key);
        this.clearPlacedTile(tile);
        cleared++;
      }
    }
    if (cleared > 0) this.recomputePathNetwork(false);
  }

  private isEmptyBuildable(pos: GridPos): boolean {
    if (!isInBounds(pos.x, pos.y)) return false;
    const tile = this.grid[pos.y][pos.x];
    return tile.terrain !== 'creek' && !tile.isCliff && !tile.landmarkId && tile.tileId === 'meadow';
  }

  private isTower(tile: TileNode): boolean {
    return tile.tileId === 'acorn_tower' || tile.tileId === 'beehive';
  }

  private copyNetworkWithout(from?: GridPos): { grid: TileNode[][]; landmarks: LandmarkNode[] } {
    const grid = this.grid.map((row) => row.map((tile) => ({ ...tile })));
    const landmarks = this.landmarks.map((landmark) => ({ ...landmark }));
    if (from) {
      this.clearPlacedTile(grid[from.y][from.x]);
      recomputeNetwork(grid, landmarks, [], this.simTime, RUN_LINK_RANGE);
    }
    return { grid, landmarks };
  }

  ringBell(): boolean {
    if (this.phase !== 'DAY_PHASE') return false;
    if (this.runRuleChoices.length > 0) return false;

    // Discard unplayed hand cards (saved pocket card stays tucked away for tomorrow).
    for (const card of this.handCards) {
      if (card.kind !== 'path' || card.specialId) this.discard.push(card);
    }
    if (this.pathCard?.specialId) this.discard.push(this.pathCard);
    this.handCards = [];
    this.pathCard = null;
    this.syncDayQueueView();

    this.phase = 'NIGHT_PHASE';
    this.cancelPlanningModes();
    this.hoverInfo = null;
    this.nightElapsed = 0;
    this.crowsKilledTonight = 0;
    this.lanternsPutOutTonight = 0;
    this.damageBySourceTonight = {};
    this.firedThornPatches.clear();
    this.flarePendingRelights.clear();
    this.flareRelightUsed.clear();
    this.armedDetonatedTonight.clear();
    this.fireDamageTonight = 0;
    this.bossOutcome = '';
    this.bossHealthLeft = '';
    this.defenseSummary = '';
    this.firstEnemyShown = false;
    this.breaches = [];
    this.raidedPatches = [];
    this.lostLanterns = [];
    this.lastCovered.clear();
    this.lastTidebreakerAt.clear();
    this.enemies = [];
    this.projectiles = [];
    this.enemySteppedPaths.clear();
    this.enemyPathheadMap.clear();
    this.lanternAttackTargets.clear();

    for (let y = 0; y < GRID_SIZE; y++) {
      for (let x = 0; x < GRID_SIZE; x++) {
        this.grid[y][x].wasDamagedThisNight = false;
      }
    }
    for (const lm of this.landmarks) {
      lm.fireCooldown = 0;
      if (lm.landmarkId === 'sunken_bell') lm.shrineReady = true;
    }

    this.pendingSpawns = this.buildSpawnSchedule(this.day);
    this.wavePlan = this.buildWavePlan(this.day, this.pathheads, this.pendingSpawns);
    this.enemiesTotal = this.pendingSpawns.length;
    this.events.push({ type: 'DUSK_BELL' });
    this.syncHandAndSelection();
    return true;
  }

  private getWaveComposition(day: number): {
    weasels: number;
    stoats: number;
    crows: number;
    /** This run's special raiders (Boar or Mole). */
    raiders: number;
    boss?: BossEnemyKind;
    bossCount?: number;
    title: string;
    flavor: string;
  } {
    const activeCount = this.pathheads.filter((th) => th.activatesOnDay <= day).length;
    const openingCount = this.pathheads.filter((th) => th.activatesOnDay === day).length;
    const pathsWord = activeCount >= 3 ? `all ${activeCount} paths` : activeCount === 2 ? 'both paths' : 'the path';

    let base: {
      weasels: number;
      stoats: number;
      crows: number;
      boss?: BossEnemyKind;
      bossCount?: number;
      title: string;
      flavor: string;
    };
    if (day > RUN_MAX_DAYS) {
      const extra = day - RUN_MAX_DAYS;
      const isBossNight = extra % 4 === 0;
      const cycle: BossEnemyKind[] = ['stoat_boss', 'crow_boss', 'briarback_boss', 'gale_boss', 'brute_boss'];
      const boss = isBossNight ? cycle[(Math.floor(extra / 4) - 1) % cycle.length] : undefined;
      const title = boss ? ENEMY_SPECS[boss].name : `Endless Night ${day}`;
      base = {
        weasels: 14 + Math.floor(extra * 1.5),
        stoats: 3 + Math.floor(extra * 0.5),
        crows: 5 + Math.floor(extra * 0.6),
        boss,
        bossCount: boss ? 1 : undefined,
        title,
        flavor: boss ? `Endless boss pushes ${pathsWord}!` : `The dark deepens across ${pathsWord}.`,
      };
    } else {
      switch (day) {
        case 1:
          base = { weasels: 2, stoats: 0, crows: 0, title: 'First Footsteps', flavor: 'Weasels test the path.' };
          break;
        case 2:
          base = { weasels: 3, stoats: 0, crows: 2, title: 'Early Wings', flavor: 'Crows fly straight for berries tonight.' };
          break;
        case 3:
          base = { weasels: 4, stoats: 1, crows: 0, title: 'Lantern Scout', flavor: 'A Raccoon hunts your Lanterns tonight.' };
          break;
        case 4:
          base = {
            weasels: 8,
            stoats: 1,
            crows: 3,
            title: openingCount > 0 ? 'Second Path Opens' : 'Crow & Raccoon Pack',
            flavor: openingCount > 0
              ? `Path ${activeCount} opens (${pathsWord} active). Crows and a Raccoon join the pack.`
              : 'Crows and a Raccoon join the pack.',
          };
          break;
        case 5: {
          const b5 = RUN_BOSS_ARCS[this.bossArc].day5;
          base = {
            weasels: 6,
            stoats: 1,
            crows: 3,
            boss: b5.kind,
            bossCount: b5.count,
            title: b5.title,
            flavor: b5.kind === 'crow_boss' ? 'The skies turn dark!' : b5.count > 1 ? 'Twin bosses strike together!' : 'Protect your Lanterns!',
          };
          break;
        }
        case 6:
          base = { weasels: 10, stoats: 3, crows: 4, title: 'Rising Pack', flavor: `Raiders push down ${pathsWord}.` };
          break;
        case 7:
          base = {
            weasels: 14,
            stoats: 3,
            crows: 5,
            title: openingCount > 0 ? 'Third Path Opens' : 'Dark Tide',
            flavor: openingCount > 0
              ? `A new path opens — hold ${pathsWord}!`
              : `Hold the line across ${pathsWord}!`,
          };
          break;
        case 8:
          base = { weasels: 15, stoats: 4, crows: 5, title: 'Before the Finale', flavor: 'One night left after this.' };
          break;
        default: {
          const b9 = RUN_BOSS_ARCS[this.bossArc].day9;
          base = {
            weasels: 13,
            stoats: 3,
            crows: 5,
            boss: b9.kind,
            bossCount: b9.count,
            title: b9.title,
            flavor: 'Final night!',
          };
          break;
        }
      }
    }
    // The run raider takes over a share of the Weasels' threat, so it is the thing to plan for.
    let raiders = 0;
    if (day >= RUN_RAIDER_FROM_DAY) {
      const worth = this.runRaider === 'boar' ? RUN_BOAR_WEASEL_EQUIVALENT : RUN_MOLE_WEASEL_EQUIVALENT;
      raiders = day === RUN_RAIDER_FROM_DAY
        ? RUN_RAIDER_INTRO_COUNT
        : Math.max(1, Math.round((base.weasels * RUN_RAIDER_THREAT_SHARE) / worth));
      base.weasels = Math.max(0, base.weasels - Math.round(raiders * worth));
      base.flavor += this.runRaider === 'boar'
        ? ' Boars charge down straight paths — add corners.'
        : ' Moles tunnel in — defend close to the Fire.';
    }
    if (base.boss) {
      if (ENEMY_SPECS[base.boss].isFlying) base.flavor += ' Flies straight for the Fire.';
      else if ((base.bossCount ?? 1) > 1) base.flavor += ' Splits across paths.';
      else base.flavor += ' Takes the shortest path.';
    }
    return { ...base, raiders };
  }

  private getNextNightComposition() {
    return this.getWaveComposition(this.isEndless ? this.day + 1 : Math.min(RUN_MAX_DAYS, this.day + 1));
  }

  private getNextNightEnemies(): Partial<Record<EnemyKind, number>> {
    const comp = this.getNextNightComposition();
    const counts: Partial<Record<EnemyKind, number>> = {};
    const add = (kind: EnemyKind, count: number) => {
      if (count > 0) counts[kind] = count;
    };
    add('weasel', comp.weasels);
    add('stoat', comp.stoats);
    add('crow', comp.crows);
    add(this.runRaider, comp.raiders);
    if (comp.boss) add(comp.boss, comp.bossCount ?? 1);
    return counts;
  }

  private buildWavePlan(
    day: number,
    pathheads = this.pathheads,
    spawns = this.buildSpawnSchedule(day, pathheads),
  ): WavePlan {
    const comp = this.getWaveComposition(day);
    const terrainGroups = new Map<number, SpawnGroupPlan>();
    const crowGroups = new Map<string, SpawnGroupPlan>();
    for (const spawn of spawns) {
      const { kind, pathheadIndex, edge, spawnPos, path } = spawn;
      const groupKey = tileKey(spawnPos.x, spawnPos.y);
      let group = kind === 'crow' ? crowGroups.get(groupKey) : terrainGroups.get(pathheadIndex);
      if (!group) {
        group = { edge, spawnTile: spawnPos, enemyCounts: {}, previewPaths: {}, previewTargets: {} };
        if (kind === 'crow') {
          crowGroups.set(groupKey, group);
        } else {
          group.pathIndex = pathheadIndex;
          terrainGroups.set(pathheadIndex, group);
        }
      }
      group.enemyCounts[kind] = (group.enemyCounts[kind] ?? 0) + 1;
      if (kind !== 'crow') {
        group.previewPaths[kind] = path;
        group.previewTargets[kind] = this.firePos;
      }
    }

    // Dormant lines remain visible as planning information and carry no current attackers.
    pathheads.forEach((th, pathIndex) => {
      if (th.activatesOnDay <= day || terrainGroups.has(pathIndex)) return;
      const spawnTile = th.tiles[0];
      terrainGroups.set(pathIndex, {
        edge: edgeForPos(spawnTile),
        spawnTile,
        pathIndex,
        dormantUntilDay: th.activatesOnDay,
        enemyCounts: { weasel: 0 },
        previewPaths: { weasel: [...th.tiles, this.firePos] },
        previewTargets: { weasel: this.firePos },
      });
    });

    return {
      day,
      groups: [...terrainGroups.values()].sort((a, b) => (a.pathIndex ?? 0) - (b.pathIndex ?? 0))
        .concat([...crowGroups.values()]),
      totalEnemies: spawns.length,
      flavorText: comp.flavor,
      nightTitle: comp.title,
      bossKind: comp.boss,
      bossCount: comp.bossCount,
      crowTargets: comp.crows > 0
        ? this.grid.flat().filter((tile) => tile.tileId === 'berry_patch').map((tile) => tile.gridPos)
        : [],
    };
  }

  getWavePlanPreview(pos: GridPos, card: TileCard): WavePlan | null {
    const active = this.activeCard;
    if (!active || active.uid !== card.uid || active.kind !== 'path') return null;
    if (!this.canPlaceCard(pos, active).valid) return null;
    const placement = this.getPathPlacement(pos);
    return placement ? this.buildWavePlan(this.day, this.getProposedPathheads(pos, placement)) : null;
  }

  private buildSpawnSchedule(day: number, pathheads = this.pathheads): PendingSpawn[] {
    const comp = this.getWaveComposition(day);
    const activeIndices = pathheads.flatMap((th, i) => th.activatesOnDay <= day ? [i] : []);
    const spawns: PendingSpawn[] = [];
    const addGround = (kind: Exclude<EnemyKind, 'crow'>, pathheadIndex: number, time: number) => {
      const tiles = pathheads[pathheadIndex].tiles;
      spawns.push({
        time, kind, pathheadIndex,
        edge: edgeForPos(tiles[0]),
        spawnPos: tiles[0],
        path: [...tiles, this.firePos],
      });
    };

    if (activeIndices.length > 0) {
      const intro = day <= 2;
      const first = intro ? RUN_FIRST_ENEMY_ARRIVAL : 0.25;
      const interval = intro ? RUN_INTRO_WEASEL_INTERVAL : day < 5 ? 0.36 : 0.28;
      for (let i = 0; i < comp.weasels; i++) {
        addGround('weasel', activeIndices[i % activeIndices.length], first + interval * i);
      }
      for (let i = 0; i < comp.stoats; i++) {
        addGround('stoat', activeIndices[i % activeIndices.length], 0.85 * (i + 1));
      }
      for (let i = 0; i < comp.raiders; i++) {
        // Rotate by day so a lone raider does not always pick the same path.
        addGround(this.runRaider, activeIndices[(day + i) % activeIndices.length], 1.2 + 1.1 * i);
      }
      if (comp.boss && !ENEMY_SPECS[comp.boss].isFlying) {
        const count = comp.bossCount ?? 1;
        const sorted = activeIndices.slice().sort((a, b) => pathheads[a].tiles.length - pathheads[b].tiles.length);
        for (let b = 0; b < count; b++) {
          addGround(comp.boss, sorted[b % sorted.length], 1.5 + b * 1.2);
        }
      }
    }

    const flightRng = createRng((this.seed ^ Math.imul(day, 0x9e3779b9) ^ 0x54796b31) >>> 0);
    const edges: EdgeSide[] = ['north', 'east', 'south', 'west'];
    const randomEdgePos = (): { edge: EdgeSide; spawnPos: GridPos } => {
      const edge = edges[Math.floor(flightRng() * edges.length)];
      const lane = 2 + Math.floor(flightRng() * (GRID_SIZE - 4));
      const spawnPos: GridPos = edge === 'north' ? { x: lane, y: 0 }
        : edge === 'south' ? { x: lane, y: GRID_SIZE - 1 }
        : edge === 'west' ? { x: 0, y: lane }
        : { x: GRID_SIZE - 1, y: lane };
      return { edge, spawnPos };
    };
    for (let i = 0; i < comp.crows; i++) {
      const { edge, spawnPos } = randomEdgePos();
      spawns.push({ time: 1 + 0.65 * i, kind: 'crow', pathheadIndex: -1, edge, spawnPos, path: [] });
    }
    if (comp.boss && ENEMY_SPECS[comp.boss].isFlying) {
      const count = comp.bossCount ?? 1;
      for (let b = 0; b < count; b++) {
        const { edge, spawnPos } = randomEdgePos();
        spawns.push({ time: 1.5 + b * 1.4, kind: comp.boss, pathheadIndex: -1, edge, spawnPos, path: [] });
      }
    }
    return spawns.sort((a, b) => a.time - b.time);
  }

  private findNearestUndamagedPatch(from: GridPos): GridPos | null {
    let best: GridPos | null = null;
    let bestDist = Infinity;
    for (let y = 0; y < GRID_SIZE; y++) {
      for (let x = 0; x < GRID_SIZE; x++) {
        const t = this.grid[y][x];
        if (t.tileId !== 'berry_patch' || t.wasDamagedThisNight) continue;
        const d = gridDist(from, { x, y });
        if (d < bestDist) {
          bestDist = d;
          best = { x, y };
        }
      }
    }
    return best;
  }

  private spawnEnemy(ps: PendingSpawn): void {
    const spec = ENEMY_SPECS[ps.kind];
    const hpScale = getEnemyHpScale(this.day);
    const isBoss =
      ps.kind === 'stoat_boss' ||
      ps.kind === 'briarback_boss' ||
      ps.kind === 'crow_boss' ||
      ps.kind === 'gale_boss' ||
      ps.kind === 'brute_boss';
    const twinScale = isBoss && (this.wavePlan?.bossCount ?? 1) > 1 ? RUN_TWIN_BOSS_HP_SCALE : 1;
    const maxHp = Math.max(12, Math.round(spec.hp * RUN_ENEMY_HP_MULT[ps.kind] * hpScale * twinScale));

    const id = this.nextUid('enemy');
    let path: GridPos[];
    let targetTile: GridPos | null = null;
    if (ps.kind === 'crow') {
      targetTile = this.findNearestUndamagedPatch(ps.spawnPos) ?? { ...this.firePos };
      path = [{ ...ps.spawnPos }, { ...targetTile }];
    } else if (spec.isFlying) {
      targetTile = { ...this.firePos };
      path = [{ ...ps.spawnPos }, { ...this.firePos }];
    } else {
      const th = this.pathheads[ps.pathheadIndex] ?? this.pathheads[0];
      path = ps.path.map((p) => ({ ...p }));
      this.enemyPathheadMap.set(id, th.id);
    }

    const enemy: EnemyState = {
      id,
      kind: ps.kind,
      entryEdge: ps.edge,
      pos: { x: ps.spawnPos.x, y: ps.spawnPos.y },
      path,
      pathIndex: 1,
      hp: maxHp,
      maxHp,
      damage: spec.damage,
      moveSpeed: spec.moveSpeed * RUN_ENEMY_SPEED_MULT, // readable solo-board pace
      attackCooldown: 0,
      attackInterval: spec.attackInterval,
      targetTile,
      targetSquadId: null,
      slowTimer: 0,
      slowFactor: 1,
      facingAngle: 0,
      attackAnimTimer: 0,
      hitFlashTimer: 0,
      isFlying: spec.isFlying,
      knockbackTimer: 0,
      knockbackVel: { x: 0, y: 0 },
      stunTimer: 0,
      isBoss,
      raidExit: ps.kind === 'crow' ? { ...ps.spawnPos } : undefined,
      isRetreating: false,
    };
    if (ps.kind === 'mole') {
      // path ends on the Fire, so the tile N steps out sits at length - 1 - N.
      enemy.surfaceIndex = this.getMoleSurfaceIndex(path.length - 1);
      enemy.burrowed = enemy.pathIndex <= enemy.surfaceIndex;
    }
    if (ps.kind === 'boar') enemy.straightTiles = 0;
    this.enemies.push(enemy);
    if (!this.firstEnemyShown && this.day <= 2) {
      this.firstEnemyShown = true;
      this.events.push({ type: 'ENEMY_REVEALED', kind: enemy.kind, pos: { ...ps.spawnPos } });
    }
    if (enemy.isBoss) {
      if (enemy.kind === 'stoat_boss' || enemy.kind === 'briarback_boss') {
        this.events.push({ type: 'BOSS_SPAWNED', kind: enemy.kind, pos: { ...ps.spawnPos } });
      } else {
        this.events.push({ type: 'ENEMY_REVEALED', kind: enemy.kind, pos: { ...ps.spawnPos } });
        this.events.push({
          type: 'FLOATING_TEXT',
          pos: { x: ps.spawnPos.x, y: ps.spawnPos.y },
          text: ENEMY_SPECS[enemy.kind].name,
          color: '#E07D32',
        });
      }
    }
  }

  private towerCovers(tileId: TileNode['tileId'], from: GridPos, to: GridPos): boolean {
    if (tileId === 'beehive') {
      return this.runRule === 'great_swarm' || isWithinTowerRange(from, to, BEEHIVE_RANGE);
    }
    const elevation = this.grid[from.y][from.x].elevation;
    if (this.runRule === 'crossfire') {
      const range = RUN_CROSSFIRE_RANGE + (elevation >= HIGH_GROUND_ELEVATION ? 1 : 0);
      return (from.x === to.x || from.y === to.y) && gridDist(from, to) <= range + RUN_TARGET_RANGE_EPS;
    }
    return isWithinTowerRange(from, to, getTowerRange(elevation));
  }

  private isLitForPlanning(p: GridPos): boolean {
    return isPointLit(this.grid, this.landmarks, undefined, p.x, p.y);
  }

  /** Path tiles a tower at `from` could hit: inside its range and inside light. */
  getTowerCoverage(tileId: TileNode['tileId'], from: GridPos, activeOnly = false): GridPos[] {
    return this.uniquePathTiles(activeOnly).filter((p) => this.isLitForPlanning(p) && this.towerCovers(tileId, from, p));
  }

  private uniquePathTiles(activeOnly = false): GridPos[] {
    const seen = new Map<string, GridPos>();
    for (const th of this.pathheads) {
      if (activeOnly && !th.active) continue;
      for (const p of th.tiles) seen.set(tileKey(p.x, p.y), p);
    }
    return [...seen.values()];
  }

  /** How many built towers could hit `p` once it is lit. */
  countTowersCovering(p: GridPos): number {
    let n = 0;
    for (const row of this.grid) for (const t of row) {
      if (this.isTower(t) && t.isConnectedToFire && !t.isPutOut && this.towerCovers(t.tileId, t.gridPos, p)) n++;
    }
    return n;
  }

  /** Dark path tiles that a Lantern at `pos` would bring under tower fire. */
  getLanternCoverageGain(pos: GridPos): GridPos[] {
    return this.uniquePathTiles().filter((p) =>
      gridDist(pos, p) <= LANTERN_LIGHT_RADIUS && !this.isLitForPlanning(p) && this.countTowersCovering(p) > 0);
  }

  /** Flags the tower spots that cover the most of tonight's paths. */
  getTowerWaveForecast(tileId: 'acorn_tower' | 'beehive', pos: GridPos): { routes: { kind: EnemyKind }[] } {
    const card = this.activeCard;
    if (!card || (card.kind !== 'acorn' && card.kind !== 'hive')) return { routes: [] };
    const key = [tileId, this.day, this.runRule, this.links.length, this.pathheads.map((t) => t.tiles.length).join(), card.uid].join('|');
    if (this.bestCoverage.key !== key) {
      let best = 0;
      for (const row of this.grid) for (const t of row) {
        if (t.isConnectedToFire && this.isEmptyBuildable(t.gridPos)) best = Math.max(best, this.getTowerCoverage(tileId, t.gridPos, true).length);
      }
      this.bestCoverage = { key, best };
    }
    const n = this.getTowerCoverage(tileId, pos, true).length;
    return { routes: n >= 2 && n >= this.bestCoverage.best * 0.8 ? [{ kind: 'weasel' }] : [] };
  }

  /** Index on a path of `length` tiles where Moles come up (0 = the whole path is exposed). */
  private getMoleSurfaceIndex(length: number): number {
    return Math.max(0, length - RUN_MOLE_SURFACE_TILES);
  }

  /** Alive, still attacking and above ground. */
  private isHittable(enemy: EnemyState): boolean {
    return enemy.hp > 0 && !enemy.isRetreating && !enemy.burrowed;
  }

  /** Path tiles straight behind a raider heading for path[index]; 0 right after a corner. */
  private getStraightRun(path: GridPos[], index: number): number {
    const to = path[index];
    const from = path[index - 1];
    if (!to || !from) return 0;
    let run = 0;
    for (let i = index - 1; i > 0; i--) {
      if (path[i].x - path[i - 1].x !== to.x - from.x || path[i].y - path[i - 1].y !== to.y - from.y) break;
      run++;
    }
    return run;
  }

  isEnemyLit = (enemy: EnemyState): boolean => {
    if (enemy.burrowed) return false;
    return isPointLit(this.grid, this.landmarks, undefined, enemy.pos.x, enemy.pos.y);
  };

  step(realDt: number): void {
    const dt = Math.max(0, Math.min(0.1, realDt));
    const effectiveDt = this.isPaused ? 0 : dt * this.speedPreference;
    this.timeScale = this.isPaused ? 0 : this.speedPreference;
    this.simTime += effectiveDt;

    // Smooth visual night factor & light radius tweening.
    const targetNight = this.phase === 'NIGHT_PHASE' ? 1 : 0;
    this.nightFactor += (targetNight - this.nightFactor) * Math.min(1, dt * 3.5);

    for (let y = 0; y < GRID_SIZE; y++) {
      for (let x = 0; x < GRID_SIZE; x++) {
        const tile = this.grid[y][x];
        const targetR = tile.isConnectedToFire && !tile.isPutOut ? tile.baseLightRadius : 0;
        tile.currentLightRadius += (targetR - tile.currentLightRadius) * Math.min(1, dt * 5.0);
      }
    }

    if (this.phase !== 'NIGHT_PHASE' || this.isPaused) return;

    this.combatAccumulator += effectiveDt;
    while (this.combatAccumulator >= COMBAT_STEP_SECONDS && this.phase === 'NIGHT_PHASE') {
      this.combatAccumulator -= COMBAT_STEP_SECONDS;
      this.stepCombatFixed(COMBAT_STEP_SECONDS);
    }
  }

  private stepCombatFixed(dt: number): void {
    this.nightElapsed += dt;

    // 1. Spawn scheduled enemies.
    while (this.pendingSpawns.length > 0 && this.pendingSpawns[0].time <= this.nightElapsed) {
      this.spawnEnemy(this.pendingSpawns.shift()!);
    }

    // 1b. Tick down Flare Post automatic relights.
    this.updateFlareRelights(dt);

    // 1c. Trigger armed Last Light lantern traps.
    this.updateArmedLanterns();

    // 2. Prism & Arc Conduit wire burn along lit link edges.
    this.updatePrismWires(dt);

    // 3. Towers, Watchfires, and Landmarks attack lit enemies.
    this.updateDefenses(dt);

    // 4. Advance projectiles.
    this.updateProjectiles(dt);

    // 5. Move & resolve enemies.
    this.updateEnemies(dt);

    // 6. Check Night end / Victory / Defeat.
    if (this.fireHp <= 0) {
      this.fireHp = 0;
      this.phase = 'GAME_OVER';
      const last = this.breaches[this.breaches.length - 1];
      const cause = last
        ? `${this.enemyName(last.kind)}${last.pathNumber !== null ? ` on Path ${last.pathNumber}` : ''} broke the Fire on Night ${this.day}.`
        : `The Fire went out on Night ${this.day}.`;
      this.defenseSummary = cause;
      this.resultSummary = cause;
      this.bossHealthLeft = this.describeBossHealthLeft();
      this.events.push({ type: 'GAME_OVER' });
      return;
    }

    if (this.pendingSpawns.length === 0 && this.enemies.every((e) => e.hp <= 0 || (e.isFlying && e.isRetreating))) {
      this.resolveDawn();
    }
  }

  private updateFlareRelights(dt: number): void {
    if (this.flarePendingRelights.size === 0) return;
    for (const [key, remaining] of Array.from(this.flarePendingRelights.entries())) {
      const next = remaining - dt;
      if (next > 0) {
        this.flarePendingRelights.set(key, next);
        continue;
      }
      this.flarePendingRelights.delete(key);
      const [x, y] = key.split(',').map(Number);
      const tile = this.grid[y]?.[x];
      if (!tile || tile.tileId !== 'lantern' || !tile.isPutOut) continue;
      tile.isPutOut = false;
      tile.hp = tile.maxHp;
      this.recomputePathNetwork(false);
      for (const e of this.enemies) {
        if (e.hp <= 0 || e.burrowed) continue;
        if (Math.hypot(e.pos.x - x, e.pos.y - y) <= RUN_FLARE_BLAST_RADIUS) {
          this.damageEnemy(e, RUN_FLARE_BLAST_DAMAGE, 'other');
          e.stunTimer = Math.max(e.stunTimer ?? 0, RUN_FLARE_BLAST_STUN);
        }
      }
      this.events.push({ type: 'LANTERN_RELIT', gridPos: { x, y } });
      this.events.push({ type: 'FIRE_PULSE', radius: RUN_FLARE_BLAST_RADIUS, pos: { x, y } });
      this.events.push({ type: 'CAMERA_SHAKE', intensity: 0.22, duration: 0.25 });
    }
  }

  private updatePrismWires(dt: number): void {
    const prismKeys = new Set<string>();
    let arcConduitActive = false;
    for (const [key, sp] of this.structureSpecials.entries()) {
      const [x, y] = key.split(',').map(Number);
      const t = this.grid[y]?.[x];
      if (!t || t.tileId !== 'lantern' || !t.isConnectedToFire || t.isPutOut) continue;
      if (sp === 'prism_post') prismKeys.add(key);
      if (sp === 'spark_lantern' && t.isInLightLoop) arcConduitActive = true;
    }
    const useArc = arcConduitActive && this.loopCount > 0;
    if (prismKeys.size === 0 && !useArc) return;

    const loopEdgeIds = useArc ? getClosedLoopEdgeIds(this.links) : null;
    const arcDps = useArc
      ? RUN_ARC_CONDUIT_BASE_DPS + Math.min(this.loopCount, RUN_ARC_CONDUIT_MAX_LOOPS) * RUN_ARC_CONDUIT_PER_LOOP_DPS
      : 0;

    const maxDpsByEnemy = new Map<EnemyState, number>();
    for (const edge of this.links) {
      if (!edge.isLit) continue;
      const isPrismEdge = prismKeys.has(tileKey(edge.from.x, edge.from.y)) || prismKeys.has(tileKey(edge.to.x, edge.to.y));
      const isArcEdge = !!loopEdgeIds && loopEdgeIds.has(edge.id);
      if (!isPrismEdge && !isArcEdge) continue;
      const edgeDps = (isPrismEdge ? RUN_PRISM_WIRE_DPS : 0) + (isArcEdge ? arcDps : 0);
      for (const enemy of this.enemies) {
        if (enemy.hp <= 0 || enemy.isFlying || enemy.burrowed) continue;
        const dist = distPointToSegment(
          enemy.pos.x,
          enemy.pos.y,
          edge.from.x,
          edge.from.y,
          edge.to.x,
          edge.to.y,
        );
        if (dist <= 0.35 + ENEMY_RADIUS_EPS) {
          const prev = maxDpsByEnemy.get(enemy) ?? 0;
          if (edgeDps > prev) maxDpsByEnemy.set(enemy, edgeDps);
        }
      }
    }
    for (const [enemy, dps] of maxDpsByEnemy.entries()) {
      this.lastCovered.set(enemy.id, { x: enemy.pos.x, y: enemy.pos.y });
      this.damageEnemy(enemy, dps * dt, 'other');
    }
  }

  private getFireRateMultiplier(pos: GridPos): number {
    const tile = this.grid[pos.y][pos.x];
    let mult = 1.0;
    if (tile.isInLightLoop) mult += RUN_LOOP_FIRE_RATE_BONUS;
    if (this.hasRelic('overgrowth') && this.isAdjacentToPatch8(pos)) {
      mult += RUN_OVERGROWTH_FIRE_RATE_BONUS;
    }
    for (const [key, sp] of this.structureSpecials.entries()) {
      if (sp !== 'bell_post') continue;
      const [bx, by] = key.split(',').map(Number);
      const bt = this.grid[by]?.[bx];
      if (!bt || bt.tileId !== 'lantern' || !bt.isConnectedToFire || bt.isPutOut) continue;
      if (Math.hypot(pos.x - bx, pos.y - by) <= RUN_BELL_POST_RANGE + ENEMY_RADIUS_EPS) {
        mult += RUN_BELL_POST_FIRE_RATE_BONUS;
      }
    }
    if (tile.tileId === 'beehive' && this.hasRelic('royal_jelly')) {
      const steps = Math.min(
        RUN_ROYAL_JELLY_MAX_STEPS,
        Math.floor(this.berries / RUN_ROYAL_JELLY_BERRY_STEP),
      );
      mult += steps * RUN_ROYAL_JELLY_RATE_PER_STEP;
    }
    if (this.landmarks.some((lm) => lm.landmarkId === 'old_bee_house' && lm.isLit)) {
      mult += 0.15;
    }
    return mult;
  }

  private getDamageMultiplier(): number {
    let mult = 1.0;
    if (this.landmarks.some((lm) => lm.landmarkId === 'old_bee_house' && lm.isLit)) {
      mult += 0.2;
    }
    return mult;
  }

  /** What the active rule costs this building. Gains are applied where each rule acts. */
  private getRuleDamageMult(pos: GridPos, tileId: 'acorn_tower' | 'beehive'): number {
    if (!this.runRule) return 1;
    const byRule = tileId === 'acorn_tower' ? RUN_RULE_ACORN_DAMAGE_MULT : RUN_RULE_HIVE_DAMAGE_MULT;
    const mult = byRule[this.runRule] ?? 1;
    return this.runRule === 'empty_path' && this.isBesidePath(pos)
      ? mult * RUN_EMPTY_PATH_BESIDE_PATH_DAMAGE_MULT
      : mult;
  }

  private isBesidePath(pos: GridPos): boolean {
    return CARDINAL_DIRS.some((d) => {
      const x = pos.x + d.x;
      const y = pos.y + d.y;
      return isInBounds(x, y) && (this.grid[y][x].tileId === 'path' || this.grid[y][x].tileId === 'bridge');
    });
  }

  private getLoopResonanceExtraShots(tile: TileNode): number {
    if (!tile.isInLightLoop || !this.hasRelic('loop_power')) return 0;
    return Math.min(
      RUN_LOOP_RESONANCE_MAX_BONUS,
      Math.floor(this.loopCount / RUN_LOOP_RESONANCE_LOOPS_PER_SHOT),
    );
  }

  private countSafeLitPatches(): number {
    let count = 0;
    for (let y = 0; y < GRID_SIZE; y++) {
      for (let x = 0; x < GRID_SIZE; x++) {
        const t = this.grid[y][x];
        if (t.tileId === 'berry_patch' && t.isConnectedToFire && !t.wasDamagedThisNight) {
          count++;
        }
      }
    }
    return count;
  }

  private updateArmedLanterns(): void {
    if (this.runRule !== 'last_light' || this.armedLanterns.size === 0) return;
    for (const key of Array.from(this.armedLanterns)) {
      const [lx, ly] = key.split(',').map(Number);
      const tile = this.grid[ly]?.[lx];
      if (!tile || tile.tileId !== 'lantern' || tile.isPutOut) {
        this.armedLanterns.delete(key);
        continue;
      }
      const triggered = this.enemies.some(
        (e) => this.isHittable(e) && Math.hypot(e.pos.x - lx, e.pos.y - ly) <= RUN_LAST_LIGHT_TRIGGER_RADIUS,
      );
      if (triggered) {
        this.armedLanterns.delete(key);
        this.armedDetonatedTonight.add(key);
        this.putOutLanternAt({ x: lx, y: ly });
      }
    }
  }

  private firePiercingLine(from: GridPos, dir: GridPos, range: number, damage: number): number {
    let hits = 0;
    const endPos = {
      x: Math.max(0, Math.min(GRID_SIZE - 1, from.x + dir.x * range)),
      y: Math.max(0, Math.min(GRID_SIZE - 1, from.y + dir.y * range)),
    };
    this.projectiles.push({
      id: this.nextUid('proj'),
      kind: 'acorn',
      from: { x: from.x, y: from.y },
      to: endPos,
      progress: 0,
      duration: 0.22,
      arcHeight: 0.14,
      damage: 0,
      targetEnemyId: null,
      slowFactor: 1,
      slowDuration: 0,
      aoeRadius: 0,
    });
    this.events.push({
      type: 'PROJECTILE_FIRED',
      kind: 'acorn',
      from: { x: Math.round(from.x), y: Math.round(from.y) },
      to: { x: Math.round(endPos.x), y: Math.round(endPos.y) },
    });
    for (const e of this.enemies) {
      if (e.hp <= 0 || e.isRetreating) continue;
      if (!this.isEnemyLit(e)) continue;
      const dx = e.pos.x - from.x;
      const dy = e.pos.y - from.y;
      const forward = dx * dir.x + dy * dir.y;
      const perp = Math.abs(dx * -dir.y + dy * dir.x);
      if (forward > 0.1 && forward <= range + RUN_TARGET_RANGE_EPS && perp <= 0.62) {
        this.lastCovered.set(e.id, { x: e.pos.x, y: e.pos.y });
        this.damageEnemy(e, damage, 'towers');
        hits++;
      }
    }
    return hits;
  }

  private pickBestCrossfireDir(from: GridPos, range: number): GridPos | null {
    let bestDir: GridPos | null = null;
    let bestCount = 0;
    let bestClosest = Infinity;
    for (const dir of CARDINAL_DIRS) {
      let count = 0;
      let closest = Infinity;
      for (const e of this.enemies) {
        if (e.hp <= 0 || e.isRetreating) continue;
        if (!this.isEnemyLit(e)) continue;
        const dx = e.pos.x - from.x;
        const dy = e.pos.y - from.y;
        const forward = dx * dir.x + dy * dir.y;
        const perp = Math.abs(dx * -dir.y + dy * dir.x);
        if (forward > 0.1 && forward <= range + RUN_TARGET_RANGE_EPS && perp <= 0.62) {
          count++;
          if (forward < closest) closest = forward;
        }
      }
      if (count > bestCount || (count === bestCount && count > 0 && closest < bestClosest)) {
        bestCount = count;
        bestClosest = closest;
        bestDir = dir;
      }
    }
    return bestDir;
  }

  private updateDefenses(dt: number): void {
    const dmgMult = this.getDamageMultiplier();

    for (let y = 0; y < GRID_SIZE; y++) {
      for (let x = 0; x < GRID_SIZE; x++) {
        const tile = this.grid[y][x];
        if (!tile.isConnectedToFire || tile.isPutOut) continue;
        const key = tileKey(x, y);
        const sp = this.structureSpecials.get(key);

        if (tile.fireCooldown > 0) tile.fireCooldown -= dt;
        if (tile.fireCooldown > 0) continue;

        if (tile.tileId === 'acorn_tower') {
          const onHighGround = tile.elevation >= HIGH_GROUND_ELEVATION;
          const pos = { x, y };
          if (this.runRule === 'crossfire') {
            const cfRange = RUN_CROSSFIRE_RANGE + (onHighGround ? 1 : 0);
            const dir = this.pickBestCrossfireDir(pos, cfRange);
            if (!dir) continue;
            let dmg = ACORN_TOWER_DAMAGE * dmgMult * this.getRuleDamageMult(pos, 'acorn_tower');
            if (onHighGround) {
              dmg *= RUN_HIGH_GROUND_DAMAGE_MULT;
            }
            const isDouble = sp === 'lookout' && (onHighGround || this.isAdjacentToPathCorner8(pos));
            const shots = (isDouble ? 2 : 1) + this.getLoopResonanceExtraShots(tile);
            const shotDmg = isDouble ? dmg * RUN_LOOKOUT_SHOT_MULT : dmg;
            for (let s = 0; s < shots; s++) {
              this.firePiercingLine(pos, dir, cfRange, shotDmg);
            }
            tile.fireCooldown = BELFRY_FIRE_INTERVAL / this.getFireRateMultiplier(pos);
            continue;
          }
          const range = getTowerRange(tile.elevation);
          const target = this.pickTarget(pos, range, false) ?? this.pickTarget(pos, range, true);
          if (!target) continue;
          this.lastCovered.set(target.id, { x: target.pos.x, y: target.pos.y });

          let dmg = ACORN_TOWER_DAMAGE * dmgMult * this.getRuleDamageMult(pos, 'acorn_tower');
          if (onHighGround) {
            dmg *= RUN_HIGH_GROUND_DAMAGE_MULT;
          }
          const isDouble = sp === 'lookout' && (onHighGround || this.isAdjacentToPathCorner8({ x, y }));
          const shots = (isDouble ? 2 : 1) + this.getLoopResonanceExtraShots(tile);
          const shotDmg = isDouble ? dmg * RUN_LOOKOUT_SHOT_MULT : dmg;
          for (let s = 0; s < shots; s++) {
            this.fireAcorn({ x, y }, target, shotDmg, false, 'towers');
          }
          tile.fireCooldown = BELFRY_FIRE_INTERVAL / this.getFireRateMultiplier({ x, y });
        } else if (tile.tileId === 'beehive') {
          const nearPatch = this.isAdjacentToPatch8({ x, y });
          const isBriar = sp === 'briar_hive';
          const isGreatSwarm = this.runRule === 'great_swarm';
          const hiveRange = isGreatSwarm ? GRID_SIZE * 2 : BEEHIVE_RANGE;

          // Prioritize flying Crows; fall back to chipping ground raiders so Beehives are never dead early.
          const crowTarget = this.pickTarget({ x, y }, hiveRange, true);
          const target = crowTarget ?? this.pickTarget({ x, y }, hiveRange, false);
          if (!target) continue;
          this.lastCovered.set(target.id, { x: target.pos.x, y: target.pos.y });

          const groundMult = isBriar ? RUN_BRIAR_HIVE_GROUND_MULT : isGreatSwarm ? 1.0 : RUN_BEEHIVE_GROUND_MULT;
          const baseDmg =
            BEEHIVE_DAMAGE *
            dmgMult *
            this.getRuleDamageMult({ x, y }, 'beehive') *
            (isGreatSwarm ? RUN_GREAT_SWARM_DAMAGE_MULT : 1) *
            (target.isFlying ? BEEHIVE_CROW_MULT : groundMult);
          const shots = (nearPatch ? 2 : 1) + this.getLoopResonanceExtraShots(tile);
          for (let s = 0; s < shots; s++) {
            this.damageEnemy(target, baseDmg, 'hives');
            if (isBriar) {
              target.slowFactor = Math.min(target.slowFactor, RUN_BRIAR_HIVE_SPEED_MULT);
              target.slowTimer = Math.max(target.slowTimer, 2.0);
            }
            this.events.push({
              type: 'APIARY_STING',
              from: { x, y },
              to: { x: target.pos.x, y: target.pos.y },
              kind: isBriar ? 'briar' : 'bee',
            });
          }
          tile.fireCooldown = BEEHIVE_INTERVAL / this.getFireRateMultiplier({ x, y });
        } else if (tile.tileId === 'lantern' && sp === 'watchfire') {
          const target = this.pickTarget({ x, y }, RUN_WATCHFIRE_RANGE, false);
          if (!target) continue;
          this.lastCovered.set(target.id, { x: target.pos.x, y: target.pos.y });
          this.damageEnemy(target, RUN_WATCHFIRE_DAMAGE * dmgMult, 'other');
          this.events.push({
            type: 'APIARY_STING',
            from: { x, y },
            to: { x: target.pos.x, y: target.pos.y },
            kind: 'ember',
          });
          tile.fireCooldown = RUN_WATCHFIRE_INTERVAL / this.getFireRateMultiplier({ x, y });
        } else if (tile.tileId === 'berry_patch' && sp === 'thorn_orchard' && !tile.wasDamagedThisNight) {
          const target =
            this.pickTarget({ x, y }, RUN_THORN_ORCHARD_RANGE, false) ??
            this.pickTarget({ x, y }, RUN_THORN_ORCHARD_RANGE, true);
          if (!target) continue;
          this.lastCovered.set(target.id, { x: target.pos.x, y: target.pos.y });
          const safePatches = Math.min(this.countSafeLitPatches(), RUN_THORN_ORCHARD_MAX_PATCHES);
          const thornDmg =
            (RUN_THORN_ORCHARD_BASE_DAMAGE + safePatches * RUN_THORN_ORCHARD_PER_PATCH_DAMAGE) * dmgMult;
          this.damageEnemy(target, thornDmg, 'other');
          this.events.push({
            type: 'APIARY_STING',
            from: { x, y },
            to: { x: target.pos.x, y: target.pos.y },
            kind: 'briar',
          });
          tile.fireCooldown = RUN_THORN_ORCHARD_INTERVAL / this.getFireRateMultiplier({ x, y });
        } else if (
          tile.tileId === 'berry_patch' &&
          this.runRule === 'thorn_garden' &&
          !tile.wasDamagedThisNight
        ) {
          const target =
            this.pickTarget({ x, y }, RUN_THORN_GARDEN_RANGE, false) ??
            this.pickTarget({ x, y }, RUN_THORN_GARDEN_RANGE, true);
          if (!target) continue;
          this.lastCovered.set(target.id, { x: target.pos.x, y: target.pos.y });
          this.damageEnemy(target, RUN_THORN_GARDEN_DAMAGE * dmgMult, 'rule');
          this.firedThornPatches.add(key);
          this.events.push({
            type: 'APIARY_STING',
            from: { x, y },
            to: { x: target.pos.x, y: target.pos.y },
            kind: 'thorn',
          });
          tile.fireCooldown = RUN_THORN_GARDEN_INTERVAL / this.getFireRateMultiplier({ x, y });
        }
      }
    }

    // Lit Landmarks
    for (const lm of this.landmarks) {
      if (!lm.isLit) continue;
      if (lm.fireCooldown > 0) lm.fireCooldown -= dt;
      if (lm.landmarkId === 'hollow_oak' && lm.fireCooldown <= 0) {
        const target = this.pickTarget(lm.gridPos, OAK_RANGE, false);
        if (target) {
          this.fireAcorn(lm.gridPos, target, ACORN_TOWER_DAMAGE * dmgMult, false, 'other');
          lm.fireCooldown = OAK_FIRE_INTERVAL;
        }
      } else if (lm.landmarkId === 'sunken_bell' && lm.fireCooldown <= 0) {
        const hits = this.enemies.filter(
          (e) => e.hp > 0 && !e.burrowed && Math.hypot(e.pos.x - lm.gridPos.x, e.pos.y - lm.gridPos.y) <= SHRINE_STUN_RADIUS,
        );
        if (hits.length > 0) {
          for (const e of hits) {
            this.damageEnemy(e, SHRINE_DAMAGE, 'other');
            e.stunTimer = Math.max(e.stunTimer ?? 0, SHRINE_STUN_DURATION);
          }
          this.events.push({ type: 'BELL_TOLL', gridPos: lm.gridPos, radius: SHRINE_STUN_RADIUS });
          lm.fireCooldown = Math.min(SHRINE_INTERVAL, SHRINE_COOLDOWN);
        }
      }
    }
  }

  private pickTarget(from: GridPos, range: number, flying: boolean): EnemyState | null {
    let best: EnemyState | null = null;
    let bestDist = Infinity;
    for (const e of this.enemies) {
      if (!this.isHittable(e)) continue;
      if (e.isFlying !== flying) continue;
      if (!this.isEnemyLit(e)) continue;
      const d = gridDist(from, e.pos);
      if (d < bestDist && isWithinTowerRange(from, e.pos, range)) {
        bestDist = d;
        best = e;
      }
    }
    return best;
  }

  private isEnemySlowed(enemy: EnemyState): boolean {
    if (enemy.slowTimer > 0 && enemy.slowFactor < 0.99) return true;
    if (enemy.isFlying) return false;
    const gx = Math.max(0, Math.min(GRID_SIZE - 1, Math.round(enemy.pos.x)));
    const gy = Math.max(0, Math.min(GRID_SIZE - 1, Math.round(enemy.pos.y)));
    const tile = this.grid[gy][gx];
    if (tile.tileId === 'bridge') return true;
    const sp = this.pathSpecials.get(tileKey(gx, gy));
    if (sp === 'bramble_gate' || sp === 'barricade') return true;
    if (this.hasRelic('winding_curse')) {
      const thId = this.enemyPathheadMap.get(enemy.id);
      const th = thId ? this.pathheads.find((t) => t.id === thId) : undefined;
      if (th && th.corners > 0) return true;
    }
    return false;
  }

  private fireAcorn(
    from: GridPos,
    target: EnemyState,
    damage: number,
    bounced = false,
    damageSource: DamageSourceId = 'towers',
  ): void {
    this.projectiles.push({
      id: this.nextUid('proj'),
      kind: 'acorn',
      from: { x: from.x, y: from.y },
      to: { x: target.pos.x, y: target.pos.y },
      progress: 0,
      duration: bounced ? 0.18 : 0.28,
      arcHeight: bounced ? 0.35 : 0.55,
      damage,
      damageSource,
      targetEnemyId: target.id,
      slowFactor: 1,
      slowDuration: 0,
      aoeRadius: 0,
      bounced,
    });
    this.events.push({
      type: 'PROJECTILE_FIRED',
      kind: 'acorn',
      from: { x: Math.round(from.x), y: Math.round(from.y) },
      to: { x: Math.round(target.pos.x), y: Math.round(target.pos.y) },
    });
  }

  private findRicochetTarget(origin: EnemyState): EnemyState | null {
    let best: EnemyState | null = null;
    let bestDist = Infinity;
    for (const e of this.enemies) {
      if (e.id === origin.id || e.hp <= 0 || e.isRetreating) continue;
      if (!this.isEnemyLit(e)) continue;
      const d = Math.hypot(e.pos.x - origin.pos.x, e.pos.y - origin.pos.y);
      if (d > RUN_RICOCHET_RANGE + RUN_TARGET_RANGE_EPS) continue;
      const score = d + (e.isFlying ? 1.0 : 0);
      if (score < bestDist) {
        bestDist = score;
        best = e;
      }
    }
    return best;
  }

  private updateProjectiles(dt: number): void {
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.progress += dt / p.duration;
      if (p.targetEnemyId) {
        const target = this.enemies.find((e) => e.id === p.targetEnemyId && e.hp > 0);
        if (target) {
          p.to = { x: target.pos.x, y: target.pos.y };
        }
      }
      if (p.progress >= 1) {
        const target = p.targetEnemyId ? this.enemies.find((e) => e.id === p.targetEnemyId) : null;
        if (target && target.hp > 0) {
          const wasSlowed = !p.bounced && this.hasRelic('bouncing_acorns') && this.isEnemySlowed(target);
          const source = p.damageSource ?? 'towers';
          this.damageEnemy(target, p.damage, source);
          if (wasSlowed) {
            const bounce = this.findRicochetTarget(target);
            if (bounce) {
              this.fireAcorn(target.pos, bounce, p.damage * RUN_RICOCHET_DAMAGE_MULT, true, source);
            }
          }
        }
        this.events.push({ type: 'PROJECTILE_HIT', pos: { ...p.to } });
        this.projectiles.splice(i, 1);
      }
    }
  }

  private damageEnemy(enemy: EnemyState, amount: number, source: DamageSourceId = 'other'): void {
    if (enemy.hp <= 0 || enemy.burrowed || amount <= 0) return;
    const applied = Math.min(enemy.hp, amount);
    enemy.hp -= amount;
    if (applied > 0) {
      this.damageBySourceTonight[source] = (this.damageBySourceTonight[source] ?? 0) + applied;
    }
    enemy.hitFlashTimer = 0.12;
    const killed = enemy.hp <= 0;
    this.events.push({
      type: 'ENEMY_HIT',
      pos: { x: enemy.pos.x, y: enemy.pos.y },
      damage: Math.round(amount),
      killed,
    });
    if (killed) {
      if (enemy.isBoss) {
        const thIdx = this.pathheads.findIndex((t) => t.id === this.enemyPathheadMap.get(enemy.id));
        const pathLabel = thIdx >= 0 ? ` on Path ${thIdx + 1}` : '';
        this.bossOutcome = `${this.enemyName(enemy.kind)} stopped${pathLabel}.`;
      }
      if (enemy.isFlying) {
        this.crowsKilledTonight++;
        this.stats.crowsStopped++;
      } else {
        this.stats.raidersStopped++;
      }
    }
  }

  private findNearbyLitLanternForStoat(enemy: EnemyState): GridPos | null {
    let best: GridPos | null = null;
    let bestDist = STOAT_LANTERN_SEEK_RANGE;
    for (let y = 0; y < GRID_SIZE; y++) {
      for (let x = 0; x < GRID_SIZE; x++) {
        const t = this.grid[y][x];
        if (t.tileId !== 'lantern' || t.isPutOut) continue;
        const d = Math.hypot(enemy.pos.x - x, enemy.pos.y - y);
        if (d <= bestDist) {
          bestDist = d;
          best = { x, y };
        }
      }
    }
    return best;
  }

  private putOutLanternAt(pos: GridPos): void {
    const tile = this.grid[pos.y][pos.x];
    if (tile.tileId !== 'lantern' || tile.isPutOut) return;
    tile.isPutOut = true;
    tile.hp = 0;
    tile.wasDamagedThisNight = true;
    this.lanternsPutOutTonight++;
    this.lostLanterns.push({ ...pos });
    this.stats.lanternsPutOut++;
    this.events.push({ type: 'LANTERN_PUT_OUT', gridPos: { ...pos } });
    this.events.push({ type: 'CAMERA_SHAKE', intensity: 0.2, duration: 0.25 });

    const key = tileKey(pos.x, pos.y);
    if (this.structureSpecials.get(key) === 'flare_post' && !this.flareRelightUsed.has(key)) {
      this.flareRelightUsed.add(key);
      this.flarePendingRelights.set(key, RUN_FLARE_RELIGHT_DELAY);
    }

    // Last Light: putting a Lantern out hurts and stuns nearby raiders.
    if (this.runRule === 'last_light') {
      for (const e of this.enemies) {
        if (e.hp <= 0 || e.burrowed) continue;
        if (Math.hypot(e.pos.x - pos.x, e.pos.y - pos.y) <= RUN_LAST_LIGHT_BLAST_RADIUS) {
          this.damageEnemy(e, RUN_LAST_LIGHT_BLAST_DAMAGE, 'rule');
          e.stunTimer = Math.max(e.stunTimer ?? 0, RUN_LAST_LIGHT_BLAST_STUN);
        }
      }
      this.events.push({ type: 'FIRE_PULSE', radius: RUN_LAST_LIGHT_BLAST_RADIUS, pos: { ...pos } });
    }

    this.recomputePathNetwork(false);
  }

  private updateEnemies(dt: number): void {
    const burningMap = this.runRule === 'burning_road' ? this.computeBurningRoadMap() : null;

    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];
      if (e.hp <= 0) {
        this.enemies.splice(i, 1);
        continue;
      }

      if (e.hitFlashTimer > 0) e.hitFlashTimer -= dt;
      if (e.attackAnimTimer > 0) e.attackAnimTimer -= dt;
      if (e.slowTimer > 0) {
        e.slowTimer -= dt;
        if (e.slowTimer <= 0) e.slowFactor = 1;
      }
      if (e.stunTimer && e.stunTimer > 0) {
        e.stunTimer -= dt;
        continue;
      }

      // Ground raiders: check path special tiles & bridges beneath feet.
      let speedMult = e.burrowed ? 1 : e.slowFactor;
      if (!e.isFlying && !e.burrowed) {
        const gx = Math.max(0, Math.min(GRID_SIZE - 1, Math.round(e.pos.x)));
        const gy = Math.max(0, Math.min(GRID_SIZE - 1, Math.round(e.pos.y)));
        const tile = this.grid[gy][gx];
        const key = tileKey(gx, gy);
        const sp = this.pathSpecials.get(key);

        // The Empty Path rule: each empty dry orthogonal neighbor grows damaging brambles!
        if (this.runRule === 'empty_path' && (tile.tileId === 'path' || tile.tileId === 'bridge')) {
          const brambles = this.getPathTileBrambleCount({ x: gx, y: gy });
          if (brambles > 0) {
            this.lastCovered.set(e.id, { x: e.pos.x, y: e.pos.y });
            this.damageEnemy(e, brambles * RUN_EMPTY_PATH_BRAMBLE_DPS * dt, 'rule');
            if (e.hp <= 0) {
              this.enemies.splice(i, 1);
              continue;
            }
          }
        }

        // The Burning Road rule: contiguous straight stretches of path burn ground raiders!
        if (burningMap) {
          const runLen = burningMap.get(key) ?? 0;
          if (runLen >= 2) {
            this.lastCovered.set(e.id, { x: e.pos.x, y: e.pos.y });
            this.damageEnemy(e, this.getBurningRoadDps(runLen) * dt, 'rule');
            if (e.hp <= 0) {
              this.enemies.splice(i, 1);
              continue;
            }
          }
        }

        if (tile.tileId === 'bridge') {
          speedMult = Math.min(speedMult, RUN_BRIDGE_SPEED_MULT);
          if (this.hasRelic('tidebreaker')) {
            const lastTb = this.lastTidebreakerAt.get(key) ?? -10;
            if (this.nightElapsed - lastTb >= RUN_TIDEBREAKER_COOLDOWN) {
              let triggered = false;
              for (const other of this.enemies) {
                if (other.hp <= 0 || other.isFlying || other.burrowed) continue;
                const ox = Math.max(0, Math.min(GRID_SIZE - 1, Math.round(other.pos.x)));
                const oy = Math.max(0, Math.min(GRID_SIZE - 1, Math.round(other.pos.y)));
                if (ox === gx && oy === gy) continue;
                if (this.grid[oy][ox].tileId === 'bridge') {
                  triggered = true;
                  this.lastCovered.set(other.id, { x: other.pos.x, y: other.pos.y });
                  this.damageEnemy(other, RUN_TIDEBREAKER_DAMAGE, 'other');
                  this.events.push({ type: 'RIVER_SPLASH', pos: { x: other.pos.x, y: other.pos.y } });
                }
              }
              if (triggered) this.lastTidebreakerAt.set(key, this.nightElapsed);
            }
          }
        }
        if (sp === 'bramble_gate') {
          speedMult = Math.min(speedMult, RUN_BRAMBLE_GATE_SPEED_MULT);
          this.triggerOncePerTile(e, key, RUN_BRAMBLE_GATE_DAMAGE, 'traps');
        } else if (sp === 'barricade') {
          speedMult = Math.min(speedMult, RUN_BARRICADE_SPEED_MULT);
          this.triggerOncePerTile(e, key, RUN_BARRICADE_DAMAGE, 'traps');
        } else if (sp === 'corner_trap') {
          const thId = this.enemyPathheadMap.get(e.id);
          const th = thId ? this.pathheads.find((t) => t.id === thId) : undefined;
          const corners = Math.min(th?.corners ?? 0, RUN_SWITCHBACK_MAX_CORNERS);
          const snapDmg = RUN_SWITCHBACK_BASE_DAMAGE + corners * RUN_SWITCHBACK_PER_CORNER_DAMAGE;
          if (this.triggerOncePerTile(e, key, snapDmg, 'traps')) {
            e.stunTimer = Math.max(e.stunTimer ?? 0, RUN_SWITCHBACK_STUN);
          }
        }
        if (e.hp <= 0) {
          this.enemies.splice(i, 1);
          continue;
        }

        // Winding Curse relic: each 90° corner on this enemy's path slows by +5% (max 40%).
        if (this.hasRelic('winding_curse')) {
          const thId = this.enemyPathheadMap.get(e.id);
          const th = thId ? this.pathheads.find((t) => t.id === thId) : undefined;
          if (th && th.corners > 0) {
            const slowPct = Math.min(RUN_WINDING_MAX_SLOW, th.corners * RUN_WINDING_CORNER_SLOW);
            speedMult = Math.min(speedMult, 1 - slowPct);
          }
        }

        // Prevent stacked slows from stalling waves to a crawl (bosses keep higher momentum).
        const speedFloor = e.isBoss ? RUN_BOSS_MIN_SPEED_MULT : RUN_MIN_SPEED_MULT;
        speedMult = Math.max(speedFloor, speedMult);

        // Stoat & Lantern Thief pause to put out nearby lit lanterns!
        if (e.kind === 'stoat' || e.kind === 'stoat_boss') {
          const targetLantern = this.findNearbyLitLanternForStoat(e);
          if (targetLantern) {
            e.attackCooldown -= dt;
            if (e.attackCooldown <= 0) {
              e.attackCooldown = e.attackInterval;
              e.attackAnimTimer = 0.25;
              const lt = this.grid[targetLantern.y][targetLantern.x];
              lt.hp -= e.damage;
              lt.wasDamagedThisNight = true;
              if (lt.hp <= 0) {
                this.putOutLanternAt(targetLantern);
              }
            }
            continue;
          }
        }
      }

      // Move toward next waypoint.
      const wp = e.path[e.pathIndex];
      if (!wp) {
        if (e.isFlying && e.isRetreating) {
          this.enemies.splice(i, 1);
          continue;
        }
        // Reached destination
        if (e.isFlying && e.targetTile && !sameTile(e.targetTile, this.firePos)) {
          const pt = this.grid[e.targetTile.y][e.targetTile.x];
          if (pt.tileId === 'berry_patch' && !pt.wasDamagedThisNight) {
            pt.wasDamagedThisNight = true;
            this.raidedPatches.push({ ...e.targetTile });
            this.events.push({ type: 'BERRY_TRAMPLED', gridPos: { ...e.targetTile } });
          }
          // Retreat off the map!
          e.isRetreating = true;
          e.path = [{ x: e.pos.x, y: e.pos.y }, e.raidExit ?? { x: 0, y: 0 }];
          e.pathIndex = 1;
          continue;
        }
        // Damage Fire!
        const hDmg = getEnemyFireDamage(e.kind, this.wavePlan?.bossCount);
        const thId = this.enemyPathheadMap.get(e.id);
        const thIdx = thId ? this.pathheads.findIndex((t) => t.id === thId) : -1;
        const pathNumber = thIdx >= 0 ? thIdx + 1 : null;
        this.fireHp = Math.max(0, this.fireHp - hDmg);
        this.fireDamageTonight += hDmg;
        this.breaches.push({
          kind: e.kind,
          pathNumber,
          damage: hDmg,
          path: e.path.map((p) => ({ ...p })),
          lastCovered: this.lastCovered.get(e.id) ?? null,
          healthLeft: Math.max(0, e.hp / e.maxHp),
        });
        if (e.isBoss) {
          this.bossOutcome = `${this.enemyName(e.kind)} reached the Fire${pathNumber !== null ? ` on Path ${pathNumber}` : ''}.`;
        }
        this.events.push({
          type: 'FIRE_DAMAGED',
          hp: this.fireHp,
          maxHp: this.fireMaxHp,
          pos: { ...this.firePos },
        });
        this.events.push({ type: 'CAMERA_SHAKE', intensity: 0.3, duration: 0.25 });
        this.enemies.splice(i, 1);
        continue;
      }

      const dx = wp.x - e.pos.x;
      const dy = wp.y - e.pos.y;
      const dist = Math.hypot(dx, dy);
      // Boars build speed on straight path; slows still apply on top.
      if (e.kind === 'boar') {
        e.straightTiles = this.getStraightRun(e.path, e.pathIndex);
        speedMult *= Math.min(
          RUN_BOAR_MAX_SPEED_MULT,
          RUN_BOAR_CORNER_SPEED_MULT + e.straightTiles * RUN_BOAR_SPEED_PER_STRAIGHT_TILE,
        );
      }
      const stepDist = e.moveSpeed * speedMult * dt;
      if (dist > 1e-4) {
        e.facingAngle = Math.atan2(dx, dy);
      }
      if (dist <= stepDist) {
        e.pos.x = wp.x;
        e.pos.y = wp.y;
        e.pathIndex++;
        if (e.burrowed) e.burrowed = e.pathIndex <= (e.surfaceIndex ?? 0);
      } else {
        e.pos.x += (dx / dist) * stepDist;
        e.pos.y += (dy / dist) * stepDist;
      }
    }
  }

  private triggerOncePerTile(
    enemy: EnemyState,
    key: string,
    damage: number,
    source: DamageSourceId = 'traps',
  ): boolean {
    let set = this.enemySteppedPaths.get(enemy.id);
    if (!set) {
      set = new Set();
      this.enemySteppedPaths.set(enemy.id, set);
    }
    if (set.has(key)) return false;
    set.add(key);
    this.damageEnemy(enemy, damage, source);
    return true;
  }

  computeIncomeBreakdown(): Omit<DawnReport, 'dayCompleted' | 'lanternsPutOut' | 'bridgesBuilt' | 'loopsClosed' | 'landmarksLit' | 'crowTitheBonus'> {
    let patchCount = 0;
    let patchYield = 0;
    let creekBonus = 0;
    let loopBonus = 0;
    let millwheelBonus = 0;
    let patchesRaided = 0;
    let patchesUnlit = 0;
    let patchesPaid = 0;

    const bridges = this.getBridgeCount();

    for (let y = 0; y < GRID_SIZE; y++) {
      for (let x = 0; x < GRID_SIZE; x++) {
        const t = this.grid[y][x];
        if (t.tileId !== 'berry_patch') continue;
        patchCount++;
        if (t.wasDamagedThisNight) {
          patchesRaided++;
          continue;
        }
        if (!t.isConnectedToFire) {
          patchesUnlit++;
          continue;
        }
        patchesPaid++;
        const patchSpecial = this.structureSpecials.get(tileKey(x, y));
        let pBase = patchSpecial !== 'thorn_orchard' ? RUN_PATCH_BASE_YIELD : 0;
        let pCreek = this.isAdjacentToWater({ x, y })
          ? RUN_PATCH_CREEK_BONUS
          : 0;
        let pLoop = t.isInLightLoop ? RUN_LOOP_PATCH_BONUS : 0;
        let pMill = patchSpecial === 'millwheel' ? Math.min(bridges, RUN_MILLWHEEL_MAX_BONUS) : 0;
        if (this.runRule === 'thorn_garden' && this.firedThornPatches.has(tileKey(x, y))) {
          let rem = RUN_THORN_GARDEN_YIELD_PENALTY;
          const take = (v: number) => {
            const d = Math.min(v, rem);
            rem -= d;
            return v - d;
          };
          pBase = take(pBase);
          pCreek = take(pCreek);
          pLoop = take(pLoop);
          pMill = take(pMill);
        }
        patchYield += pBase;
        creekBonus += pCreek;
        loopBonus += pLoop;
        millwheelBonus += pMill;
      }
    }

    if (this.hasRelic('golden_link')) {
      loopBonus += Math.min(this.loopCount, RUN_GOLDEN_LINK_MAX_LOOPS) * RUN_GOLDEN_LINK_LOOP_BONUS;
    }

    const watermillBonus = this.landmarks.some(
      (lm) => lm.landmarkId === 'old_watermill' && lm.isLit,
    )
      ? 2
      : 0;

    const damageByEnemyAndPath = Array.from(
      this.breaches.reduce((map, breach) => {
        const key = `${breach.kind}:${breach.pathNumber ?? 'air'}`;
        const prev = map.get(key);
        if (prev) {
          prev.damage += breach.damage;
          prev.count += 1;
        } else {
          map.set(key, { kind: breach.kind, pathNumber: breach.pathNumber, damage: breach.damage, count: 1 });
        }
        return map;
      }, new Map<string, { kind: EnemyKind; pathNumber: number | null; damage: number; count: number }>()).values(),
    );

    const baseIncome = RUN_BASE_DAWN_INCOME;
    const totalEarned =
      baseIncome + patchYield + creekBonus + loopBonus + watermillBonus + millwheelBonus;

    return {
      baseIncome,
      patchCount,
      patchYield,
      creekBonus,
      loopBonus,
      watermillBonus,
      millwheelBonus,
      patchesRaided,
      patchesUnlit,
      patchesPaid,
      fireDamage: this.fireDamageTonight,
      damageByEnemyAndPath,
      lanternsLost: this.lostLanterns.map((p) => ({ ...p })),
      patchesLost: this.raidedPatches.map((p) => ({ ...p })),
      totalEarned,
    };
  }

  private resolveDawn(): void {
    if (!this.isEndless && this.day >= RUN_MAX_DAYS) {
      this.phase = 'VICTORY';
      this.defenseSummary = this.bossOutcome || `Survived all ${RUN_MAX_DAYS} nights with ${this.fireHp}/${this.fireMaxHp} Fire health.`;
      this.resultSummary = `Survived all ${RUN_MAX_DAYS} nights with ${this.fireHp}/${this.fireMaxHp} Fire health.`;
      this.events.push({ type: 'GAME_VICTORY', path: 'firekeeper' });
      return;
    }

    this.clearPutOutLanterns();
    const breakdown = this.computeIncomeBreakdown();
    const crowTitheBonus = this.hasRelic('crow_berries') ? this.crowsKilledTonight : 0;
    const emberTitheBonus =
      (this.hasRelic('ember_berries') ? this.lanternsPutOutTonight * RUN_EMBER_BERRIES_PER_PUT_OUT : 0) +
      (this.runRule === 'last_light' ? this.lanternsPutOutTonight * RUN_LAST_LIGHT_BLAST_BERRIES : 0);
    const totalEarned = breakdown.totalEarned + crowTitheBonus + emberTitheBonus;
    this.berries += totalEarned;

    const blackberryLit = this.landmarks.some(
      (lm) => lm.landmarkId === 'blackberry_bush' && lm.isLit,
    );
    let fireHealed = 0;
    if (blackberryLit && this.day % 2 === 0 && this.fireHp < this.fireMaxHp) {
      this.fireHp = Math.min(this.fireMaxHp, this.fireHp + 1);
      fireHealed = 1;
    }
    let bossHealed = 0;
    if (this.day === RUN_MIDBOSS_DAY) {
      bossHealed = Math.min(RUN_MIDBOSS_HEAL, this.fireMaxHp - this.fireHp);
      this.fireHp += bossHealed;
    }

    const landmarksLit = this.landmarks.filter((lm) => lm.isLit).length;
    this.dawnReport = {
      dayCompleted: this.day,
      ...breakdown,
      damageBySource: { ...this.damageBySourceTonight },
      crowTitheBonus,
      emberTitheBonus,
      fireHealed,
      bossHealed,
      totalEarned,
      lanternsPutOut: this.lanternsPutOutTonight,
      bridgesBuilt: this.getBridgeCount(),
      loopsClosed: this.loopCount,
      landmarksLit,
    };

    if (breakdown.fireDamage > 0) {
      const firstHit = breakdown.damageByEnemyAndPath[0];
      this.defenseSummary = `Lost ${breakdown.fireDamage} Fire health${firstHit ? ` (${this.enemyName(firstHit.kind)}${firstHit.pathNumber !== null ? ` on Path ${firstHit.pathNumber}` : ''})` : ''}.`;
    } else if (this.lanternsPutOutTonight > 0) {
      this.defenseSummary = `Fire safe · ${this.lanternsPutOutTonight} Lantern${this.lanternsPutOutTonight === 1 ? '' : 's'} lost.`;
    } else {
      this.defenseSummary = `Fire safe · Earned ${totalEarned} ${totalEarned === 1 ? 'berry' : 'berries'}.`;
    }

    // Clear per-night damage flags AFTER capturing report
    for (let y = 0; y < GRID_SIZE; y++) {
      for (let x = 0; x < GRID_SIZE; x++) {
        this.grid[y][x].wasDamagedThisNight = false;
      }
    }

    // Populate 3 draft choices on draft days [1, 3, 5, 7], or every odd day in Endless Nights.
    const shouldDraft = this.isEndless ? this.day % 2 === 1 : RUN_DRAFT_DAYS.includes(this.day);
    if (shouldDraft) {
      this.draftChoices = this.rollDraftChoices();
    } else {
      this.draftChoices = [];
    }

    this.phase = 'DAWN_PHASE';
    this.events.push({ type: 'DAWN_CHIME', day: this.day });
  }

  public startEndless(): boolean {
    if (this.phase !== 'VICTORY') return false;
    this.isEndless = true;
    this.dawnReport = null;
    this.draftChoices = [];
    this.clearPutOutLanterns();
    this.beginDay(RUN_MAX_DAYS + 1);
    return true;
  }

  /** Every boss that reached the Fire or was still walking. Says nothing if one had yet to arrive. */
  private describeBossHealthLeft(): string {
    const kind = this.wavePlan.bossKind;
    if (!kind || this.pendingSpawns.some((p) => p.kind === kind)) return '';
    const left = [
      ...this.breaches.filter((b) => b.kind === kind).map((b) => b.healthLeft),
      ...this.enemies.filter((e) => e.kind === kind && e.hp > 0).map((e) => e.hp / e.maxHp),
    ].sort((a, b) => a - b).map((share) => `${Math.ceil(share * 100)}%`);
    if (!left.length) return '';
    if (left.length === 1 && (this.wavePlan.bossCount ?? 1) > 1) return `The other ${this.enemyName(kind)} had ${left[0]} health left.`;
    if (left.length === 1) return `${this.enemyName(kind)} had ${left[0]} health left.`;
    return `The ${this.enemyName(kind)}s had ${left.join(' and ')} health left.`;
  }

  private isPlainBuilding(card: Card, kind: CardKind): boolean {
    return kind !== 'path' && card.kind === kind && !card.specialId;
  }

  /** The plain card a drafted building of this kind would take the place of. */
  private findPlainCard(kind: CardKind): Card | null {
    return [...this.deck, ...this.discard, ...this.handCards, ...(this.pocketCard ? [this.pocketCard] : [])]
      .find((c) => this.isPlainBuilding(c, kind)) ?? null;
  }

  private removeCard(card: Card): void {
    this.deck = this.deck.filter((c) => c.uid !== card.uid);
    this.discard = this.discard.filter((c) => c.uid !== card.uid);
    this.handCards = this.handCards.filter((c) => c.uid !== card.uid);
    if (this.pocketCard?.uid === card.uid) this.pocketCard = null;
  }

  /** Every option that could be offered right now, with its tags. */
  private getDraftPool(): Array<{ option: DraftOption; tags: readonly DraftTag[] }> {
    const finalDraft = !this.isEndless && this.day >= RUN_MAX_DAYS - 1;
    const pool: Array<{ option: DraftOption; tags: readonly DraftTag[] }> = [];

    for (const relicId of RUN_RELIC_IDS) {
      if (this.relics.includes(relicId)) continue;
      if (finalDraft && (relicId === 'golden_link' || relicId === 'crow_berries')) continue;
      const spec = RUN_RELIC_SPECS[relicId];
      pool.push({
        option: { replaces: null, kind: 'relic', relicId, rarity: spec.rarity, name: spec.name, shortDesc: spec.shortDesc },
        tags: RUN_DRAFT_OPTION_TAGS[relicId],
      });
    }
    for (const specialId of RUN_SPECIAL_IDS) {
      if (finalDraft && specialId === 'millwheel') continue;
      if (specialId === 'thorn_orchard' && this.runRule === 'thorn_garden') continue;
      const spec = RUN_SPECIAL_SPECS[specialId];
      pool.push({
        option: {
          replaces: this.findPlainCard(spec.cardKind)?.name ?? null,
          kind: 'card',
          specialId,
          rarity: spec.rarity,
          name: spec.name,
          shortDesc: spec.shortDesc,
          cardKind: spec.cardKind,
        },
        tags: RUN_DRAFT_OPTION_TAGS[specialId],
      });
    }
    return pool;
  }

  private getBoardFacts(): Record<BoardFact, number> {
    const count = (id: TileNode['tileId']) => this.grid.flat().filter((t) => t.tileId === id).length;
    return {
      towers: count('acorn_tower'),
      hives: count('beehive'),
      patches: count('berry_patch'),
      bridges: this.getBridgeCount(),
      loops: this.loopCount,
      corners: this.pathheads.reduce((sum, th) => sum + th.corners, 0),
    };
  }

  /** Tags that suit this rule and board. */
  private getDraftFitTags(): Set<DraftTag> {
    const tags = new Set<DraftTag>();
    if (this.runRule) for (const tag of RUN_RULE_DRAFT_TAGS[this.runRule]) tags.add(tag);
    const tiles = this.grid.flat();
    if (this.loopCount > 0) tags.add('loops');
    if (this.getBridgeCount() > 0) tags.add('bridges');
    if (tiles.filter((t) => t.tileId === 'berry_patch').length >= 2) tags.add('berries');
    if (tiles.filter((t) => t.tileId === 'beehive').length >= 2) tags.add('hives');
    if (tiles.filter((t) => t.tileId === 'acorn_tower').length >= 3) tags.add('towers');
    return tags;
  }

  /** How much each tag helps against the next night, the coming boss and the run raider. */
  private getDraftNeeds(): Map<DraftTag, number> {
    const needs = new Map<DraftTag, number>();
    const add = (kind: EnemyKind, weight: number) => {
      for (const tag of RUN_ENEMY_ANSWER_TAGS[kind]) needs.set(tag, Math.max(needs.get(tag) ?? 0, weight));
    };
    const next = this.getWaveComposition(this.day + 1);
    if (next.stoats > 0) add('stoat', 1);
    if (next.crows >= 2) add('crow', 1);
    if (next.raiders > 0) add(this.runRaider, 2);
    const boss = next.boss ?? this.getWaveComposition(this.day + 2).boss;
    if (boss) add(boss, 2);
    return needs;
  }

  private rollDraftChoices(): DraftOption[] {
    const pool = this.getDraftPool();
    const fitTags = this.getDraftFitTags();
    const board = this.getBoardFacts();
    const needs = this.getDraftNeeds();
    const fit = (tags: readonly DraftTag[]) => tags.filter((t) => fitTags.has(t)).length;
    const score: Record<DraftRole, (tags: readonly DraftTag[]) => number> = {
      fits: fit,
      answers: (tags) => tags.reduce((sum, t) => sum + (needs.get(t) ?? 0), 0),
      new: (tags) => (fit(tags) === 0 ? 1 : 0),
    };

    // At most one Rare per draft. Every run is offered one by RUN_DRAFT_RARE_BY_DAY.
    const rolledRare = this.draftRng() < RUN_DRAFT_RARE_CHANCE;
    const includeRare = rolledRare || (this.day >= RUN_DRAFT_RARE_BY_DAY && !this.rareOffered);
    const rareRole = includeRare
      ? this.shuffle<DraftRole>(['fits', 'answers', 'new'], this.draftRng)
        .find((role) => pool.some((c) => c.option.rarity === 'rare' && score[role](c.tags) > 0))
      : undefined;

    const picks: Array<{ slot: DraftRole; option: DraftOption }> = [];
    const taken = new Set<typeof pool[number]>();
    const pickFor = (role: DraftRole) => {
      const rarity = role === rareRole ? 'rare' : 'common';
      const open = pool.filter((c) => !taken.has(c) && c.option.rarity === rarity);
      let candidates = open.filter((c) => score[role](c.tags) > 0);
      // Nothing matches: still offer something, but don't claim a reason for it.
      const matched = candidates.length > 0;
      if (!matched) candidates = open;
      if (candidates.length === 0) return;
      let roll = this.draftRng() * candidates.reduce((sum, c) => sum + Math.max(1, score[role](c.tags)), 0);
      const chosen = candidates.find((c) => (roll -= Math.max(1, score[role](c.tags))) < 0) ?? candidates[candidates.length - 1];
      taken.add(chosen);
      if (rarity === 'rare') this.rareOffered = true;
      const option: DraftOption = matched ? { ...chosen.option, role } : { ...chosen.option };
      const worksWith = role === 'fits' && matched
        ? describeDraftFit(option.kind === 'card' ? option.specialId : option.relicId, board, this.runRule)
        : null;
      if (worksWith) option.worksWith = worksWith;
      picks.push({ slot: role, option });
    };
    // 'answers' has the fewest candidates, so it picks first.
    pickFor('answers');
    pickFor('fits');
    pickFor('new');
    const order: DraftRole[] = ['fits', 'answers', 'new'];
    return picks.sort((a, b) => order.indexOf(a.slot) - order.indexOf(b.slot)).map((p) => p.option);
  }

  pickDraft(index: number): boolean {
    if (this.phase !== 'DAWN_PHASE') return false;
    const choice = this.draftChoices[index];
    if (!choice) return false;

    if (choice.kind === 'relic') {
      if (!this.relics.includes(choice.relicId)) {
        this.relics.push(choice.relicId);
      }
    } else {
      // The new building takes a plain card's place so the deck stays small.
      const replaced = this.findPlainCard(choice.cardKind);
      if (replaced) this.removeCard(replaced);
      this.pendingDraftedCards.push(this.makeCard(choice.cardKind, choice.specialId));
    }

    this.draftChoices = [];
    return true;
  }

  skipDraft(): boolean {
    if (this.phase !== 'DAWN_PHASE') return false;
    if (this.draftChoices.length === 0) return false;
    this.berries += RUN_DRAFT_SKIP_BONUS;
    this.draftChoices = [];
    return true;
  }

  continueFromDawn(): boolean {
    if (this.phase !== 'DAWN_PHASE') return false;
    if (this.draftChoices.length > 0) return false;
    this.dawnReport = null;
    this.beginDay(this.day + 1);
    return true;
  }

  toggleSpeed(): void {
    this.speedPreference = this.speedPreference === 1 ? 2 : 1;
  }

  togglePause(): void {
    this.isPaused = !this.isPaused;
  }

  toggleMute(): void {
    this.muted = !this.muted;
  }

  getAudioMuted(): boolean {
    return this.muted;
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
  }

  setSpeedPreference(speed: 1 | 2): void {
    this.speedPreference = speed;
  }

  startGame(seed?: number): void {
    this.startNewRun(seed ?? this.seed);
  }

  restart(): void {
    this.startNewRun(this.seed);
  }

  returnToTitle(): void {
    this.phase = 'TITLE';
    this.hoverInfo = null;
    this.syncHandAndSelection();
  }

  drainEvents(): SimEvent[] {
    if (this.events.length === 0) return [];
    const out = this.events;
    this.events = [];
    return out;
  }

  getLightSources(): LightSource[] {
    return computeLightSources(this.grid, this.squads, this.landmarks);
  }

  getLoopBeneficiaries(grid = this.grid): GridPos[] {
    return grid.flat().filter((tile) => tile.isConnectedToFire && tile.isInLightLoop &&
      (this.isTower(tile) || tile.tileId === 'berry_patch')).map((tile) => tile.gridPos);
  }

  getPreviewLinks(pos: GridPos, tileId: CardTileKind, _specialCardId?: unknown): NetworkPreview {
    const empty: NetworkPreview = { neighborPositions: [], wouldLightLandmarks: [] };
    const active = this.activeCard;
    const redraw = active?.kind === 'path' ? this.getPathPlacement(pos)?.removed : undefined;
    const oldSpecial = redraw ? this.pathSpecials.get(tileKey(redraw.x, redraw.y)) : undefined;
    const bridge = tileId === 'path' && (oldSpecial ?? active?.specialId) === 'lantern_bridge';
    if (tileId !== 'lantern' && !bridge) return empty;
    if (!isInBounds(pos.x, pos.y)) return empty;
    if (active && !this.canPlaceCard(pos, active).valid) return empty;

    const { grid, landmarks } = this.copyNetworkWithout(redraw);
    const tile = grid[pos.y][pos.x];
    tile.tileId = bridge ? 'path' : 'lantern';
    tile.pathSpecialId = bridge ? 'lantern_bridge' : undefined;
    tile.baseLightRadius = LANTERN_LIGHT_RADIUS;
    tile.isPutOut = false;
    const preview = recomputeNetwork(grid, landmarks, [], this.simTime, RUN_LINK_RANGE, true);
    const neighbors = tile.linkedNeighbors;
    const cycle = new Set<string>();
    // Follow existing links between each pair of neighbors, excluding the lantern being placed.
    const adjacency = (p: GridPos) => grid[p.y][p.x].linkedNeighbors;
    for (let i = 0; i < neighbors.length; i++) {
      const start = neighbors[i];
      const queue = [start];
      const visited = new Map<string, GridPos | null>([[tileKey(start.x, start.y), null]]);
      for (let j = 0; j < queue.length; j++) {
        for (const next of adjacency(queue[j])) {
          const key = tileKey(next.x, next.y);
          if (sameTile(next, pos) || visited.has(key)) continue;
          visited.set(key, queue[j]);
          queue.push(next);
        }
      }
      for (const end of neighbors.slice(i + 1)) {
        if (!visited.has(tileKey(end.x, end.y))) continue;
        cycle.add(linkId(pos, start));
        cycle.add(linkId(pos, end));
        let node = end;
        let prev = visited.get(tileKey(node.x, node.y));
        while (prev) {
          cycle.add(linkId(node, prev));
          node = prev;
          prev = visited.get(tileKey(node.x, node.y));
        }
      }
    }
    const newlyLooped = (p: GridPos) => {
      const old = this.grid[p.y][p.x];
      return !old.isConnectedToFire || !old.isInLightLoop;
    };
    return {
      relayRadius: tile.isConnectedToFire ? tile.baseLightRadius : undefined,
      neighborPositions: neighbors,
      wouldLightLandmarks: landmarks.filter((landmark, i) => landmark.isLit && !this.landmarks[i].isLit)
        .map((landmark) => landmark.name),
      loopEdges: preview.links.filter((edge) => cycle.has(edge.id)),
      loopBeneficiaries: this.getLoopBeneficiaries(grid).filter(newlyLooped),
      loopGround: grid.flat().filter((t) => t.isConnectedToFire && t.isInLightLoop && t.tileId === 'meadow' &&
        !t.landmarkId && !t.isCliff && t.terrain !== 'creek' && newlyLooped(t.gridPos)).map((t) => t.gridPos),
      darkenedPositions: grid.flat().filter((t) => !t.isConnectedToFire &&
        this.grid[t.gridPos.y][t.gridPos.x].isConnectedToFire).map((t) => t.gridPos),
      litPositions: grid.flat().filter((t) => t.isConnectedToFire &&
        !this.grid[t.gridPos.y][t.gridPos.x].isConnectedToFire).map((t) => t.gridPos),
    };
  }

  selectCard(uid: string | null): void {
    if (this.phase !== 'DAY_PHASE') return;
    if (uid === null) {
      this.syncHandAndSelection();
      return;
    }
    const found = this.findSelectableCard(uid);
    if (!found) return;
    this.selectedCardUid = found.uid;
    this.cancelPlanningModes();
    this.syncHandAndSelection();
  }

  selectTile(pos: GridPos | null): void {
    this.selectedTilePos = pos;
  }

  selectSquad(_id: string | null): void {
    // No squads in this run.
  }

  handleTileLeftClick(pos: GridPos): boolean {
    if (this.phase !== 'DAY_PHASE' || !isInBounds(pos.x, pos.y)) return false;

    if (this.armingLantern) {
      return this.armLanternAt(pos);
    }

    if (this.redrawingPath) return this.placeActiveCardAt(pos);
    if (this.activeCard && this.placeActiveCardAt(pos)) return true;
    this.selectTile(pos);
    return false;
  }

  handleTileRightClick(_pos: GridPos): boolean {
    const wasAiming = !!(this.redrawingPath || this.selectedPathIndex !== null);
    this.handleEscape();
    return wasAiming;
  }

  private cancelPlanningModes(): void {
    this.armingLantern = false;
    this.redrawingPath = false;
    this.selectedPathIndex = null;
  }

  handleEscape(): void {
    this.cancelPlanningModes();
    this.updateHoverInfo();
  }

  setHoveredTile(pos: GridPos | null): void {
    this.hoveredTile = pos ? { x: pos.x, y: pos.y } : null;
    this.updateHoverInfo();
  }

  private landmarkHoverBenefit(name: string): string {
    const lm = this.landmarks.find((l) => l.name === name);
    return lm ? LANDMARK_SPECS[lm.landmarkId].benefit : '';
  }

  /** What each unlit Landmark would give, shown on the map while a Lantern is in hand. */
  getLandmarkRewards(): { pos: GridPos; text: string }[] {
    if (this.phase !== 'DAY_PHASE' || this.activeCard?.kind !== 'lantern' ||
      this.playsLeft <= 0 || this.redrawingPath || this.armingLantern) return [];
    return this.landmarks.filter((lm) => !lm.isLit)
      .map((lm) => ({ pos: { ...lm.gridPos }, text: LANDMARK_SPECS[lm.landmarkId].reward }));
  }

  private updateHoverInfo(): void {
    const pos = this.hoveredTile;
    if (!pos || !isInBounds(pos.x, pos.y) || this.phase !== 'DAY_PHASE') {
      this.hoverInfo = null;
      return;
    }

    const tile = this.grid[pos.y][pos.x];
    const hints: string[] = [];

    if (this.armingLantern) {
      const valid = this.canArmLanternAt(pos);
      this.hoverInfo = {
        pos: { ...pos },
        valid,
        reason: valid ? undefined : 'Pick a Lantern to turn into a trap',
        hints: valid ? [`Set trap: explodes for ${RUN_LAST_LIGHT_BLAST_DAMAGE} damage tonight`] : [],
      };
      return;
    }

    const active = this.activeCard;
    if (!active) {
      if (tile.landmarkId) {
        const lm = this.landmarks.find((l) => l.landmarkId === tile.landmarkId);
        if (lm) {
          const benefit = this.landmarkHoverBenefit(lm.name);
          hints.push(`${lm.name} (${lm.isLit ? 'lit' : 'unlit'})${benefit ? ` · ${benefit}` : ''}`);
        }
      } else if (tile.tileId === 'acorn_tower' || tile.tileId === 'beehive') {
        const range = getTowerRange(tile.elevation);
        hints.push(`${tile.tileId === 'beehive' ? 'Beehive' : 'Acorn Tower'} · Range ${range.toFixed(1)}${tile.isInLightLoop ? ' · Loop bonus' : ''}`);
      } else if (tile.tileId === 'berry_patch') {
        hints.push(`Berry Patch${tile.isConnectedToFire ? '' : ' (unlit)'}${tile.isInLightLoop ? ' · Loop bonus' : ''}`);
      }
      this.hoverInfo = { pos: { ...pos }, valid: false, hints };
      return;
    }

    const check = this.canPlaceCard(pos, active);
    if (check.valid) {
      if (active.kind === 'path') {
        if (tile.isCauseway && !this.usedCausewayTiles.has(tileKey(pos.x, pos.y))) {
          hints.push('Ancient road: +1 bonus Path step');
        }
        const thIdx = this.pathheads.findIndex(
          (th) => Math.abs(th.tiles[0].x - pos.x) + Math.abs(th.tiles[0].y - pos.y) === 1,
        );
        if (thIdx >= 0) {
          const th = this.pathheads[thIdx];
          if (!th.active && this.day < th.activatesOnDay) {
            hints.push(`Path ${thIdx + 1} (opens Day ${th.activatesOnDay})`);
          } else {
            hints.push(`Extends Path ${thIdx + 1}`);
          }
          if (th.tiles.length >= 2) {
            const a = th.tiles[1];
            const b = th.tiles[0];
            if (b.x - a.x !== pos.x - b.x || b.y - a.y !== pos.y - b.y) {
              if (this.hasRelic('winding_curse')) hints.push(`Corner slows raiders ${Math.round(RUN_WINDING_CORNER_SLOW * 100)}%`);
              else if ([...this.pathSpecials.values(), active.specialId].includes('corner_trap')) hints.push('Corner powers up Corner Trap');
            }
          }
        } else if (this.allPathheadsSealed()) {
          const branch = this.findBranchSource(pos, this.selectedPathIndex);
          if (branch) {
            const th = this.pathheads[branch.pathIndex];
            hints.push('All path ends blocked. Starts a new branch');
            if (!th.active && this.day < th.activatesOnDay) {
              hints.push(`Opens Day ${th.activatesOnDay}`);
            }
          }
        }
        if (this.runRule === 'empty_path') {
          const brambles = this.getPathTileBrambleCount(pos);
          if (brambles > 0) hints.push(`Brambles hit raiders for ${brambles * RUN_EMPTY_PATH_BRAMBLE_DPS} damage/sec`);
          const weakened = CARDINAL_DIRS.filter((d) => {
            const x = pos.x + d.x;
            const y = pos.y + d.y;
            if (!isInBounds(x, y)) return false;
            const tileId = this.grid[y][x].tileId;
            return (tileId === 'acorn_tower' || tileId === 'beehive') && !this.isBesidePath({ x, y });
          }).length;
          if (weakened > 0) {
            hints.push(`${weakened} ${weakened === 1 ? 'tower' : 'towers'} beside it: ${describeDamageCut(RUN_EMPTY_PATH_BESIDE_PATH_DAMAGE_MULT)}`);
          }
        }
        if (this.runRule === 'burning_road') {
          const placement = this.getPathPlacement(pos);
          if (placement) {
            const proposedMap = this.computeBurningRoadMap(this.getProposedPathheads(pos, placement));
            const runLen = proposedMap.get(tileKey(pos.x, pos.y)) ?? 0;
            if (runLen >= 2) {
              hints.push(`Burning road: ${this.getBurningRoadDps(runLen)} damage/sec`);
            } else {
              hints.push('This spot won’t burn');
            }
          }
        }
      }
      if (check.willAutoBridge) hints.push(`Builds Bridge (slows raiders ${Math.round((1 - RUN_BRIDGE_SPEED_MULT) * 100)}%)`);
      if (active.kind !== 'path' && this.runRule === 'empty_path' && this.isEmptyBrambleCandidate(pos)) {
        hints.push('Replaces 1 bramble');
      }
      if ((active.kind === 'acorn' || active.kind === 'hive') && this.runRule === 'empty_path' && this.isBesidePath(pos)) {
        hints.push(`Beside a path: ${describeDamageCut(RUN_EMPTY_PATH_BESIDE_PATH_DAMAGE_MULT)}`);
      }
      if (active.kind === 'patch') {
        if (this.isAdjacentToWater(pos)) {
          const bonus: number = RUN_PATCH_CREEK_BONUS;
          hints.push(`+${bonus} extra ${bonus === 1 ? 'berry' : 'berries'} (creek)`);
        }
        if (tile.isInLightLoop) {
          hints.push(`+${RUN_LOOP_PATCH_BONUS} extra berry (Light Loop)`);
        }
        if (this.runRule === 'thorn_garden') {
          hints.push(`Shoots thorns (${RUN_THORN_GARDEN_DAMAGE} damage, −${RUN_THORN_GARDEN_YIELD_PENALTY} berry if it shoots)`);
        }
      } else if (active.kind === 'hive') {
        if (this.isAdjacentToPatch8(pos)) hints.push('Next to Patch: stings twice');
        if (this.runRule === 'great_swarm') hints.push('Great Swarm: hits any raider in light');
      } else if (active.kind === 'acorn') {
        if (this.runRule === 'crossfire') {
          const laneHits = this.getCrossfireLaneCount(pos);
          hints.push(`Crossfire hits ${laneHits} path ${laneHits === 1 ? 'tile' : 'tiles'} in line`);
        } else if (tile.elevation >= HIGH_GROUND_ELEVATION) {
          hints.push('High ground: shoots farther');
        }
        if (active.specialId === 'lookout' && this.isAdjacentToPathCorner8(pos)) {
          hints.push('Next to corner: shoots twice');
        }
      } else if (active.kind === 'lantern') {
        const preview = this.getPreviewLinks(pos, 'lantern');
        if (preview.wouldLightLandmarks.length > 0) {
          const labels = preview.wouldLightLandmarks.map((name) => {
            const benefit = this.landmarkHoverBenefit(name);
            return benefit ? `${name} (${benefit})` : name;
          });
          hints.push(`Lights ${labels.join(', ')}`);
        }
        if (preview.neighborPositions.length >= 2) {
          const newLoops = preview.neighborPositions.length - 1;
          const beneficiaries = preview.loopBeneficiaries?.length ?? 0;
          if (beneficiaries > 0) {
            hints.push(
              newLoops === 1
                ? `Closes a Light Loop (boosts ${beneficiaries})`
                : `Closes ${newLoops} Light Loops (boosts ${beneficiaries})`,
            );
          } else {
            hints.push('Closes a Light Loop (no towers or Patches inside yet)');
          }
        }
        if (this.runRule === 'last_light') {
          hints.push(`Explodes if lost (${RUN_LAST_LIGHT_BLAST_DAMAGE} damage)`);
        }
        if (active.specialId === 'bell_post') {
          let nearbyTowers = 0;
          for (let ty = 0; ty < GRID_SIZE; ty++) {
            for (let tx = 0; tx < GRID_SIZE; tx++) {
              const tt = this.grid[ty][tx];
              if (
                (tt.tileId === 'acorn_tower' || tt.tileId === 'beehive') &&
                Math.hypot(tx - pos.x, ty - pos.y) <= RUN_BELL_POST_RANGE + ENEMY_RADIUS_EPS
              ) {
                nearbyTowers++;
              }
            }
          }
          if (nearbyTowers > 0) {
            hints.push(`${nearbyTowers} ${nearbyTowers === 1 ? 'tower shoots' : 'towers shoot'} ${Math.round(RUN_BELL_POST_FIRE_RATE_BONUS * 100)}% faster`);
          }
        }
      }
    }

    let covered: GridPos[] = [];
    if (check.valid) {
      const tiles = (n: number) => `${n} path ${n === 1 ? 'tile' : 'tiles'}`;
      if (active.kind === 'acorn' || active.kind === 'hive') {
        covered = this.getTowerCoverage(active.tileId, pos);
        const shown = (active.kind === 'acorn' && this.runRule === 'crossfire') || (active.kind === 'hive' && this.runRule === 'great_swarm');
        if (!shown) hints.unshift(covered.length ? `Covers ${tiles(covered.length)}` : 'Covers no path');
      } else if (active.kind === 'lantern') {
        covered = this.getLanternCoverageGain(pos);
        if (covered.length) hints.unshift(`Towers cover ${covered.length} more path ${covered.length === 1 ? 'tile' : 'tiles'}`);
      } else if (active.kind === 'path' && this.grid.some((row) => row.some((t) => this.isTower(t)))) {
        const towers = this.isLitForPlanning(pos) ? this.countTowersCovering(pos) : 0;
        if (towers) {
          covered = [{ ...pos }];
          hints.push(`In range of ${towers} ${towers === 1 ? 'tower' : 'towers'}`);
        }
      }
    }

    const blockedTips: GridPos[] = [];
    let exits: GridPos[] | undefined;
    if (check.valid && active.kind === 'path') {
      const placement = this.getPathPlacement(pos);
      if (placement) {
        exits = this.getValidHeadExtensions(pos, placement.removed).filter((p) => !sameTile(p, pos));
      }
    } else if (check.valid && active.kind !== 'path') {
      for (const th of this.pathheads) {
        const before = this.getValidHeadExtensions(th.tiles[0]);
        if (before.length === 1 && sameTile(before[0], pos)) {
          blockedTips.push({ ...th.tiles[0] });
        }
      }
      if (blockedTips.length > 0) hints.push('Blocks the last spot to extend this path');
    }

    if (!check.valid && tile.landmarkId) {
      const lm = this.landmarks.find((l) => l.landmarkId === tile.landmarkId);
      if (lm) {
        const benefit = this.landmarkHoverBenefit(lm.name);
        hints.push(`${lm.name} (${lm.isLit ? 'lit' : 'unlit'})${benefit ? ` · ${benefit}` : ''}`);
      }
    }

    this.hoverInfo = {
      pos: { ...pos },
      valid: check.valid,
      reason: check.reason,
      hints,
      ...(blockedTips.length > 0 ? { blockedTips } : {}),
      ...(exits && exits.length > 0 ? { exits } : {}),
      ...(covered.length > 0 ? { covered } : {}),
    };
  }

  /** Where Moles come up on each open path; empty unless the run raider is the Mole. */
  getMoleSurfaceTiles(): GridPos[] {
    if (this.runRaider !== 'mole') return [];
    const seen = new Map<string, GridPos>();
    for (const th of this.pathheads) {
      if (th.activatesOnDay > this.day) continue;
      const tile = th.tiles[this.getMoleSurfaceIndex(th.tiles.length)];
      seen.set(tileKey(tile.x, tile.y), { ...tile });
    }
    return [...seen.values()];
  }

  getRunSnapshot(): Snapshot {
    const active = this.activeCard;
    const totalPathLength = this.pathheads.reduce((acc, th) => acc + th.tiles.length, 0);
    const est = this.computeIncomeBreakdown();
    const unplaceable = this.isActiveCardUnplaceable();

    const armedLanterns: GridPos[] = [];
    for (const k of this.armedLanterns) {
      const [lx, ly] = k.split(',').map(Number);
      armedLanterns.push({ x: lx, y: ly });
    }
    return {
      phase: this.phase,
      day: this.day,
      maxDays: RUN_MAX_DAYS,
      seed: this.seed,
      mapArchetype: this.mapArchetype,
      fireHp: this.fireHp,
      fireMaxHp: this.fireMaxHp,
      berries: this.berries,
      estimatedIncome: est.totalEarned,
      skipCost: unplaceable ? 0 : getSkipCost(this.skipsToday),
      pocketCost: RUN_POCKET_COST,
      draftSkipBonus: RUN_DRAFT_SKIP_BONUS,
      activeCard: active,
      pathCard: this.pathCard ? { ...this.pathCard } : null,
      handCards: this.handCards.map((c) => ({ ...c })),
      selectedCardUid: this.selectedCardUid,
      playsLeft: this.playsLeft,
      playsMax: this.playsMax,
      extraPlayCost: getExtraPlayCost(this.extraPlaysToday),
      runRule: this.runRule,
      runRuleChoices: [...this.runRuleChoices],
      bossArc: this.bossArc,
      runRaider: this.runRaider,
      moleSurfaceTiles: this.getMoleSurfaceTiles(),
      isEndless: this.isEndless,
      armedLanterns,
      armLanternsLeft: this.armLanternsLeft,
      armingLantern: this.armingLantern,
      nextCard: this.nextCard,
      upcomingCards: this.handCards.filter((c) => c.uid !== active?.uid).map((c) => ({ ...c })),
      queueRemaining: (this.pathCard ? 1 : 0) + Math.min(this.playsLeft, this.handCards.length),
      queueTotal: this.queueTotal,
      pocketCard: this.pocketCard,
      deckCount: this.deck.length,
      discardCount: this.discard.length,
      activeCardUnplaceable: unplaceable,
      selectedPathIndex: this.selectedPathIndex,
      redrawingPath: this.redrawingPath,
      redrawPathIndices: this.getRedrawPathIndices(),
      pathheads: this.pathheads.map((th) => ({
        ...th,
        tiles: th.tiles.map((p) => ({ ...p })),
      })),
      totalPathLength,
      bridgeCount: this.getBridgeCount(),
      loopCount: this.loopCount,
      loopBeneficiaries: this.getLoopBeneficiaries().length,
      putOutLanternCount: this.getPutOutLanternCount(),
      relics: [...this.relics],
      draftChoices: [...this.draftChoices],
      dawnReport: this.dawnReport
        ? {
            ...this.dawnReport,
            ...(this.dawnReport.damageBySource
              ? { damageBySource: { ...this.dawnReport.damageBySource } }
              : {}),
          }
        : null,
      defenseSummary: this.defenseSummary,
      bossForecast: this.getBossForecast(this.phase === 'DAWN_PHASE' ? this.day + 1 : this.day),
      lightCount: this.links.length ? new Set(this.links.filter((l) => l.isLit).flatMap((l) => [tileKey(l.from.x, l.from.y), tileKey(l.to.x, l.to.y)])).size : 1,
      bossOutcome: this.bossOutcome,
      bossHealthLeft: this.bossHealthLeft,
      nextNightTitle: this.getNextNightComposition().title,
      nextNightEnemies: this.getNextNightEnemies(),
      landmarks: this.landmarks.map((lm) => ({ ...lm })),
      wavePlan: this.wavePlan,
      enemiesRemaining: this.getRemainingThreats(),
      enemiesTotal: this.enemiesTotal,
      nightProgress:
        this.phase === 'NIGHT_PHASE'
          ? Math.max(0, Math.min(1, (this.enemiesTotal - this.getRemainingThreats()) / Math.max(1, this.enemiesTotal)))
          : 0,
      speedPreference: this.speedPreference,
      isPaused: this.isPaused,
      muted: this.muted,
      hoverInfo: this.hoverInfo ? { ...this.hoverInfo, hints: [...this.hoverInfo.hints] } : null,
      stats: { ...this.stats },
      resultSummary: this.resultSummary,
    };
  }

  getSnapshot(): HudSnapshot {
    const active = this.activeCard;
    const hInfo = this.hoverInfo;
    const hTile =
      this.hoveredTile && isInBounds(this.hoveredTile.x, this.hoveredTile.y)
        ? this.grid[this.hoveredTile.y][this.hoveredTile.x]
        : null;

    return {
      phase: this.phase,
      frontierMode: false,
      splitUpgrades: false,
      squadUpgradesInDeck: false,
      deckUpgradeCard: null,
      upgradeableSquadIds: [],
      squadUpgradesRepeatable: false,
      day: this.day,
      maxDays: RUN_MAX_DAYS,
      fireHp: this.fireHp,
      fireMaxHp: this.fireMaxHp,
      berries: this.berries,
      startingBerries: RUN_STARTING_BERRIES,
      estimatedBerryIncome: this.computeIncomeBreakdown().totalEarned,
      berryCardMode: true,
      trainingAvailable: false,
      feastAvailable: false,
      placementsLeft: this.dayQueue.length,
      maxPlacementsPerDay: this.queueTotal,
      hand: this.hand,
      selectedCardUid: this.selectedCardUid,
      selectedTilePos: this.selectedTilePos,
      selectedTileUpgrade: null,
      selectedTileRepairCost: null,
      repairCostPerTile: 0,
      brokenTileCount: this.getPutOutLanternCount(),
      selectedSquadId: null,
      armedAbilitySquadId: null,
      charterId: 'fire_guards',
      victoryPath: this.phase === 'VICTORY' ? 'firekeeper' : null,
      illuminationStreak: 0,
      illuminationGoal: 3,
      harvestWinMode: 'off',
      harvestStreak: 0,
      harvestDawnThreshold: 99,
      harvestDawnStreakGoal: 3,
      firePos: { ...this.firePos },
      harvestOffered: 0,
      harvestGoal: 90,
      feastOfferingStep: 15,
      allLandmarksLit: this.landmarks.every((lm) => lm.isLit),
      squads: [],
      enemiesRemaining: this.getRemainingThreats(),
      enemiesTotal: this.enemiesTotal,
      wavePlan: this.wavePlan,
      landmarks: this.landmarks,
      linksLitCount: this.links.filter((t) => t.isLit).length,
      putOutLanternCount: this.getPutOutLanternCount(),
      timeScale: this.timeScale,
      speedPreference: this.speedPreference,
      isPaused: this.isPaused,
      isSlowMo: false,
      hoveredTile: this.hoveredTile,
      hoveredTileInfo: hTile
        ? {
            tileId: hTile.tileId,
            terrain: hTile.terrain,
            isConnected: hTile.isConnectedToFire,
            isPutOut: hTile.isPutOut,
            hp: hTile.hp,
            maxHp: hTile.maxHp,
            isCliff: hTile.isCliff,
            isHighGround: hTile.elevation >= HIGH_GROUND_ELEVATION,
            canPlaceSelectedCard: hInfo?.valid ?? false,
            placeReason: hInfo?.reason,
            willAutoBridge:
              active?.kind === 'path' && hTile.terrain === 'creek' && (hInfo?.valid ?? false),
            isInLightLoop: hTile.isInLightLoop,
          }
        : null,
      dawnReport: null,
      activeBoons: [],
      activePacts: [],
      runModifier: null,
      pendingBoonChoices: [],
      pendingSpecialChoices: [],
      specialCardCosts: {
        beacon_lantern: 0,
        watchfire: 0,
        riverside_patch: 0,
        bramble_patch: 0,
        lookout_tower: 0,
        briar_hive: 0,
        prism_post: 0,
      },
      unlockedSpecialCards: [],
      seasonTheme: 'autumn',
      mapArchetype: this.mapArchetype,
      seed: this.seed,
      endlessMode: this.isEndless,
      discoveredIds: [],
      rerollCost: getSkipCost(this.skipsToday),
      repairCost: 0,
      needsRepair: false,
      upgradeCost: 0,
      squadUpgradeCosts: {},
      squadTrainingPreviews: {},
      objectiveText: active ? `Place ${active.name}` : 'Ring the bell for night.',
      nightProgress:
        this.phase === 'NIGHT_PHASE'
          ? Math.max(0, Math.min(1, (this.enemiesTotal - this.getRemainingThreats()) / Math.max(1, this.enemiesTotal)))
          : 0,
      muted: this.muted,
    };
  }
}
