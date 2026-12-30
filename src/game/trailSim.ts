import {
  BEE_HIVE_CROW_MULT,
  BEE_HIVE_DAMAGE,
  BEE_HIVE_INTERVAL,
  BEE_HIVE_RANGE,
  BELFRY_DAMAGE_VALUE,
  CARDINAL_DIRS,
  COMBAT_STEP_SECONDS,
  ENEMY_SPECS,
  GRID_SIZE,
  HEARTH_LIGHT_RADIUS,
  HIGH_GROUND_ELEVATION,
  LANTERN_LIGHT_RADIUS,
  NEIGHBOR_8_DIRS,
  OAK_RANGE,
  SHRINE_COOLDOWN,
  SHRINE_DAMAGE,
  SHRINE_STUN_DURATION,
  SHRINE_STUN_RADIUS,
  TILE_SPECS,
  gridDist,
  isInBounds,
  sameTile,
  tileKey,
} from './constants';
import { createRng, generateMap } from './mapGen';
import {
  computeLightSources,
  distPointToSegment,
  getClosedLoopEdgeIds,
  isLightSourceNode,
  isPointLit,
  isTileLitByPosition,
  previewPlacementLinks,
  recomputeNetwork,
  tetherId,
} from './network';
import {
  TRAIL_ARC_CONDUIT_BASE_DPS,
  TRAIL_ARC_CONDUIT_MAX_LOOPS,
  TRAIL_ARC_CONDUIT_PER_LOOP_DPS,
  TRAIL_BADGER_LANTERN_HP_MULT,
  TRAIL_LANTERN_HP_MULT,
  TRAIL_BADGER_SNUFF_DAMAGE,
  TRAIL_BADGER_SNUFF_RADIUS,
  TRAIL_BADGER_SNUFF_STUN,
  TRAIL_BARRICADE_DAMAGE,
  TRAIL_BARRICADE_SPEED_MULT,
  TRAIL_BASE_DAWN_INCOME,
  TRAIL_BEEHIVE_GROUND_MULT,
  TRAIL_BELL_POST_FIRE_RATE_BONUS,
  TRAIL_BELL_POST_RANGE,
  TRAIL_BOSS_MIN_SPEED_MULT,
  TRAIL_BRAMBLE_GATE_DAMAGE,
  TRAIL_BRAMBLE_GATE_SPEED_MULT,
  TRAIL_BRIAR_HIVE_SPEED_MULT,
  TRAIL_BRIDGE_SPEED_MULT,
  TRAIL_CARD_SPECS,
  TRAIL_DRAFT_DAYS,
  TRAIL_DRAFT_RARE_CHANCE,
  TRAIL_DRAFT_SKIP_BONUS,
  TRAIL_EMBER_TITHE_PER_SNUFF,
  TRAIL_ENEMY_HP_MULT,
  TRAIL_ENEMY_SPEED_MULT,
  TRAIL_FIRST_ENEMY_ARRIVAL,
  TRAIL_FLARE_BLAST_DAMAGE,
  TRAIL_FLARE_BLAST_RADIUS,
  TRAIL_FLARE_BLAST_STUN,
  TRAIL_FLARE_RELIGHT_DELAY,
  TRAIL_FOG_LIGHT_MULT,
  TRAIL_GOLDEN_TETHER_LOOP_BONUS,
  TRAIL_GOLDEN_TETHER_MAX_LOOPS,
  TRAIL_HARE_TETHER_RANGE,
  TRAIL_HEAVY_RAIN_BRIDGE_MULT,
  TRAIL_HEAVY_RAIN_DRY_MULT,
  TRAIL_HUNTERS_EXTRA_STOATS,
  TRAIL_INTRO_WEASEL_INTERVAL,
  TRAIL_LOOP_FIRE_RATE_BONUS,
  TRAIL_LOOP_PATCH_BONUS,
  TRAIL_LOOP_RESONANCE_LOOPS_PER_SHOT,
  TRAIL_LOOP_RESONANCE_MAX_BONUS,
  TRAIL_LOOKOUT_SHOT_MULT,
  TRAIL_MAX_DAYS,
  TRAIL_MILLWHEEL_MAX_BONUS,
  TRAIL_MIN_SPEED_MULT,
  TRAIL_MURMURATION_EXTRA_CROWS,
  TRAIL_NEW_MOON_PATCH_BONUS,
  TRAIL_NIGHT_MODIFIERS,
  TRAIL_OVERGROWTH_FIRE_RATE_BONUS,
  TRAIL_PATCH_BASE_YIELD,
  TRAIL_PATCH_CREEK_BONUS,
  TRAIL_POCKET_COST,
  TRAIL_PRISM_WIRE_DPS,
  TRAIL_RELIC_IDS,
  TRAIL_RELIC_SPECS,
  TRAIL_RICOCHET_DAMAGE_MULT,
  TRAIL_RICOCHET_RANGE,
  TRAIL_RIVER_SPLASH_DPS,
  TRAIL_ROYAL_JELLY_BERRY_STEP,
  TRAIL_ROYAL_JELLY_CROW_BERRY,
  TRAIL_ROYAL_JELLY_MAX_STEPS,
  TRAIL_ROYAL_JELLY_RATE_PER_STEP,
  TRAIL_SHORT_WICK_DAMAGE,
  TRAIL_SHORT_WICK_RADIUS,
  TRAIL_SHORT_WICK_STUN,
  TRAIL_SPECIAL_IDS,
  TRAIL_SPECIAL_SPECS,
  TRAIL_SQUIRREL_HG_DMG_MULT,
  TRAIL_STARTING_BERRIES,
  TRAIL_STARTING_HEARTH_HP,
  TRAIL_SWITCHBACK_BASE_DAMAGE,
  TRAIL_SWITCHBACK_MAX_CORNERS,
  TRAIL_SWITCHBACK_PER_CORNER_DAMAGE,
  TRAIL_SWITCHBACK_STUN,
  TRAIL_TARGET_RANGE_EPS,
  TRAIL_TETHER_RANGE,
  TRAIL_THORN_ORCHARD_BASE_DAMAGE,
  TRAIL_THORN_ORCHARD_INTERVAL,
  TRAIL_THORN_ORCHARD_MAX_PATCHES,
  TRAIL_THORN_ORCHARD_PER_PATCH_DAMAGE,
  TRAIL_THORN_ORCHARD_RANGE,
  TRAIL_TIDEBREAKER_COOLDOWN,
  TRAIL_TIDEBREAKER_DAMAGE,
  TRAIL_TOWER_MOVE_COST,
  TRAIL_WATCHFIRE_DAMAGE,
  TRAIL_WATCHFIRE_INTERVAL,
  TRAIL_WATCHFIRE_RANGE,
  TRAIL_WINDING_CORNER_SLOW,
  TRAIL_WINDING_MAX_SLOW,
  getTrailBuyCardCost,
  getTrailQueueSize,
  getTrailSkipCost,
  getTrailTowerRange,
  isWithinTrailTowerRange,
  rollTrailNightModifiers,
} from './trailRules';
import type {
  TrailBreach,
  TrailCard,
  TrailCardKind,
  TrailDawnReport,
  TrailDraftOption,
  TrailHoverInfo,
  TrailKeeperId,
  TrailNetworkPreview,
  TrailNightModifierId,
  TrailRelicId,
  TrailSnapshot,
  TrailSpecialId,
  TrailheadState,
} from './trailTypes';
import type {
  CardTileKind,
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
  TetherEdge,
  TileCard,
  TileNode,
  WavePlan,
} from './types';
import type { DioramaSim } from '../render/DioramaEngine';

interface PendingSpawn {
  time: number;
  kind: EnemyKind;
  trailheadIndex: number; // for ground raiders
  edge: EdgeSide;
  spawnPos: GridPos;
  path: GridPos[];
}

const BELFRY_FIRE_INTERVAL = 1.05;
const OAK_FIRE_INTERVAL = 1.25;
const SHRINE_INTERVAL = 8.0;
const STOAT_LANTERN_SEEK_RANGE = 1.4;
const ENEMY_RADIUS_EPS = TRAIL_TARGET_RANGE_EPS;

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

function toTileCard(card: TrailCard): TileCard {
  return {
    uid: card.uid,
    tileId: card.tileId,
    name: card.name,
    shortDesc: card.shortDesc,
    cost: 0,
  };
}

function oppositeDirScore(a: GridPos, b: GridPos, hearth: GridPos): number {
  const ax = a.x - hearth.x;
  const ay = a.y - hearth.y;
  const bx = b.x - hearth.x;
  const by = b.y - hearth.y;
  const dot = ax * bx + ay * by;
  const mag = Math.hypot(ax, ay) * Math.hypot(bx, by);
  if (mag < 1e-6) return 0;
  return -dot / mag; // +1 for exact opposite directions
}

export class TrailSim implements DioramaSim {
  // DioramaSim public fields
  phase: GamePhase = 'DAY_PHASE';
  day = 1;
  seed = 1;
  grid: TileNode[][] = [];
  landmarks: LandmarkNode[] = [];
  tethers: TetherEdge[] = [];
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

  // Trailcraft state
  keeperId: TrailKeeperId = 'badger';
  mapArchetype: MapArchetype = 'winding_creek';
  hearthPos: GridPos = { x: 5, y: 5 };
  hearthHp = TRAIL_STARTING_HEARTH_HP;
  hearthMaxHp = TRAIL_STARTING_HEARTH_HP;
  berries = TRAIL_STARTING_BERRIES;

  dayQueue: TrailCard[] = [];
  queueTotal = 0;
  pocketCard: TrailCard | null = null;
  deck: TrailCard[] = [];
  discard: TrailCard[] = [];
  pendingDraftedCards: TrailCard[] = [];
  skipsToday = 0;
  buysToday = 0;

  trailheads: TrailheadState[] = [];
  relics: TrailRelicId[] = [];
  draftChoices: TrailDraftOption[] = [];
  dawnReport: TrailDawnReport | null = null;
  loopCount = 0;
  freeLanternMovesLeft = 0;
  movingLanternFrom: GridPos | null = null;
  selectedTrailIndex: number | null = null;
  redrawingTrail = false;
  towerMode: 'move' | 'priority' | null = null;
  movingTowerFrom: GridPos | null = null;
  priorityTower: GridPos | null = null;
  breaches: TrailBreach[] = [];
  raidedPatches: GridPos[] = [];
  lostLanterns: GridPos[] = [];
  defenseSummary = '';
  bossOutcome = '';
  speedPreference: 1 | 2 = 1;
  isPaused = false;
  muted = false;
  hoverInfo: TrailHoverInfo | null = null;
  resultSummary = '';

  stats = {
    bestTrailLength: 0,
    loopsBuilt: 0,
    bridgesBuilt: 0,
    raidersStopped: 0,
    crowsStopped: 0,
    lanternsSnuffed: 0,
  };

  // Internal state
  private rng = createRng(1);
  private draftRng = createRng(1);
  private tradedToday = false;
  private movedTowerToday = false;
  private firstEnemyShown = false;
  private lastCovered = new Map<string, GridPos>();
  private lastSplashAt = new Map<string, number>();
  private lastTidebreakerAt = new Map<string, number>();
  private hearthDamageTonight = 0;
  private bossTrailTonight: number | null = null;
  private uidCounter = 1;
  private events: SimEvent[] = [];
  private combatAccumulator = 0;
  private nightElapsed = 0;
  private pendingSpawns: PendingSpawn[] = [];
  private enemiesTotal = 0;
  private crowsKilledTonight = 0;
  private crowsKilledByBeesTonight = 0;
  private lanternsSnuffedTonight = 0;
  private flarePendingRelights = new Map<string, number>();
  private flareRelightUsed = new Set<string>();
  private trailSpecials = new Map<string, TrailSpecialId>();
  private structureSpecials = new Map<string, TrailSpecialId>();
  private enemySteppedTrails = new Map<string, Set<string>>();
  private enemyTrailheadMap = new Map<string, string>();
  private lanternAttackTargets = new Map<string, GridPos>();
  private nightModifiers: Record<number, TrailNightModifierId> = {};

  getNightModifier(day = this.day): TrailNightModifierId | null {
    return this.nightModifiers[day] ?? null;
  }

  private getActiveLightMult(): number {
    return this.phase === 'NIGHT_PHASE' && this.getNightModifier() === 'fog_bank'
      ? TRAIL_FOG_LIGHT_MULT
      : 1.0;
  }

  constructor(seed = 1, keeperId: TrailKeeperId = 'badger') {
    this.wavePlan = {
      day: 1,
      groups: [],
      totalEnemies: 0,
      flavorText: '',
      weather: 'clear',
    };
    this.startNewRun(seed, keeperId);
  }

  private nextUid(prefix: string): string {
    return `${prefix}_${this.uidCounter++}`;
  }

  private makeCard(kind: TrailCardKind, specialId?: TrailSpecialId): TrailCard {
    if (specialId) {
      const spec = TRAIL_SPECIAL_SPECS[specialId];
      return {
        uid: this.nextUid('card'),
        kind: spec.cardKind,
        specialId,
        rarity: spec.rarity,
        name: spec.name,
        shortDesc: spec.shortDesc,
        tileId: spec.tileId,
      };
    }
    const spec = TRAIL_CARD_SPECS[kind];
    return {
      uid: this.nextUid('card'),
      kind,
      name: spec.name,
      shortDesc: spec.shortDesc,
      tileId: spec.tileId,
    };
  }

  private shuffle<T>(items: T[], rng = this.rng): T[] {
    const out = items.slice();
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
  }

  private hasRelic(relicId: TrailRelicId): boolean {
    return this.relics.includes(relicId);
  }

  getTetherRange(): number {
    return this.keeperId === 'hare' ? TRAIL_HARE_TETHER_RANGE : TRAIL_TETHER_RANGE;
  }

  isFrontierMode(): boolean {
    return false;
  }

  get activeCard(): TrailCard | null {
    return this.phase === 'DAY_PHASE' ? (this.dayQueue[0] ?? null) : null;
  }

  get nextCard(): TrailCard | null {
    return this.phase === 'DAY_PHASE' ? (this.dayQueue[1] ?? null) : null;
  }

  startNewRun(seed = 1, keeperId: TrailKeeperId = 'badger'): void {
    this.seed = seed >>> 0;
    this.keeperId = keeperId;
    this.rng = createRng(this.seed);
    this.draftRng = createRng((this.seed ^ 0x7fb50d2d) >>> 0);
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
    this.hearthHp = TRAIL_STARTING_HEARTH_HP;
    this.hearthMaxHp = TRAIL_STARTING_HEARTH_HP;
    this.berries = TRAIL_STARTING_BERRIES;
    this.squads = [];
    this.enemies = [];
    this.projectiles = [];
    this.tethers = [];
    this.relics = [];
    this.nightModifiers = rollTrailNightModifiers(this.seed);
    this.draftChoices = [];
    this.dawnReport = null;
    this.pocketCard = null;
    this.dayQueue = [];
    this.pendingDraftedCards = [];
    this.skipsToday = 0;
    this.buysToday = 0;
    this.movingLanternFrom = null;
    this.hoveredTile = null;
    this.hoverInfo = null;
    this.resultSummary = '';
    this.defenseSummary = '';
    this.bossOutcome = '';
    this.breaches = [];
    this.raidedPatches = [];
    this.lostLanterns = [];
    this.lastCovered.clear();
    this.lastSplashAt.clear();
    this.lastTidebreakerAt.clear();
    this.hearthDamageTonight = 0;
    this.bossTrailTonight = null;
    this.firstEnemyShown = false;
    this.trailSpecials.clear();
    this.structureSpecials.clear();
    this.enemySteppedTrails.clear();
    this.enemyTrailheadMap.clear();
    this.lanternAttackTargets.clear();
    this.crowsKilledTonight = 0;
    this.crowsKilledByBeesTonight = 0;
    this.lanternsSnuffedTonight = 0;
    this.flarePendingRelights.clear();
    this.flareRelightUsed.clear();
    this.pendingSpawns = [];
    this.enemiesTotal = 0;
    this.nightElapsed = 0;
    this.loopCount = 0;
    this.stats = {
      bestTrailLength: 0,
      loopsBuilt: 0,
      bridgesBuilt: 0,
      raidersStopped: 0,
      crowsStopped: 0,
      lanternsSnuffed: 0,
    };

    // 1. Generate base map from mapGen for rich terrain (creeks, cliffs, high ground, landmarks, rich soil).
    const generated = generateMap(this.seed);
    this.grid = generated.grid;
    this.landmarks = generated.landmarks;
    this.mapArchetype = generated.mapArchetype;
    this.hearthPos = { ...generated.hearthPos };

    // Reset starter structures (keep Hearth and at most 1 cozy cottage).
    let keptCottage = false;
    for (let y = 0; y < GRID_SIZE; y++) {
      for (let x = 0; x < GRID_SIZE; x++) {
        const tile = this.grid[y][x];
        if (tile.tileId === 'hearth') continue;
        if (tile.tileId === 'cottage' && !keptCottage) {
          keptCottage = true;
          continue;
        }
        if (
          tile.tileId === 'cobble_path' ||
          tile.tileId === 'bridge' ||
          tile.tileId === 'lantern_post' ||
          tile.tileId === 'berry_patch' ||
          tile.tileId === 'squirrel_belfry' ||
          tile.tileId === 'bee_hive' ||
          tile.tileId === 'cottage'
        ) {
          tile.tileId = 'empty';
          tile.hp = 0;
          tile.maxHp = 0;
          tile.baseLightRadius = 0;
          tile.currentLightRadius = 0;
          tile.isSnuffed = false;
          tile.wasDamagedThisNight = false;
          this.applySpecialVisuals(tile, undefined);
          if (tile.terrain === 'wilderness') {
            tile.placed = false;
          }
        }
      }
    }

    // 2. Build 2 opposite-ish Trailheads (each 2 contiguous tiles radiating from Hearth).
    this.initTrailheads();

    // 3. Ensure Hearth is lit and place 1 starter Berry Patch on a valid lit empty dry tile next to Hearth.
    this.recomputeTrailNetwork(true);
    this.placeStarterBerryPatch();
    this.recomputeTrailNetwork(true);

    // 4. Build starter deck (8 cards: balanced 3 towers / 3 relays / 2 economy + Keeper starter bonus).
    // Trail · Lantern · Acorn · Berry Patch · Bell Post (mirrors Path / Flag / Tower / Garden / Support).
    const starter: TrailCard[] = [
      this.makeCard('lantern'),
      this.makeCard('lantern'),
      this.makeCard('acorn'),
      this.makeCard('acorn'),
      this.makeCard('acorn'),
      this.makeCard('patch'),
      this.makeCard('patch'),
      this.makeCard('lantern', 'bell_post'),
    ];
    if (this.keeperId === 'badger') starter.push(this.makeCard('trail', 'barricade'));
    if (this.keeperId === 'hare') starter.push(this.makeCard('lantern', 'watchfire'));
    if (this.keeperId === 'otter') starter.push(this.makeCard('trail', 'lantern_bridge'));
    if (this.keeperId === 'squirrel') starter.push(this.makeCard('acorn', 'lookout'));
    this.deck = this.shuffle(starter);
    this.discard = [];

    // 5. Start Day 1 queue & wave plan.
    this.beginDay(1);
  }

  private initTrailheads(): void {
    const canBeTrailStart = (pos: GridPos): boolean => {
      if (!isInBounds(pos.x, pos.y)) return false;
      const t = this.grid[pos.y][pos.x];
      if (t.isCliff || t.landmarkId || t.tileId === 'hearth' || t.tileId === 'cottage') return false;
      if (t.terrain === 'creek') return false;
      return true;
    };

    // Candidate 2-tile radial stubs from Hearth.
    interface Stub {
      tiles: [GridPos, GridPos]; // [head, adjacentToHearth]
      dir: GridPos;
      score: number;
    }
    const stubs: Stub[] = [];
    for (const d1 of CARDINAL_DIRS) {
      const p1 = { x: this.hearthPos.x + d1.x, y: this.hearthPos.y + d1.y };
      if (!canBeTrailStart(p1)) continue;
      for (const d2 of CARDINAL_DIRS) {
        const p2 = { x: p1.x + d2.x, y: p1.y + d2.y };
        if (sameTile(p2, this.hearthPos) || !canBeTrailStart(p2)) continue;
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
            !sameTile(n, this.hearthPos) &&
            canBeTrailStart(n)
          );
        }).length;
        if (openNeighbors === 0) continue;
        // Strongly favor stubs whose head stays off the map edge so every archetype has room to sculpt trails.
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
        const opp = oppositeDirScore(picked1.tiles[0], cand.tiles[0], this.hearthPos);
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
        tile.tileId = 'cobble_path';
        tile.maxHp = TILE_SPECS.cobble_path.maxHp;
        tile.hp = TILE_SPECS.cobble_path.maxHp;
      }
      tile.placed = true;
      tile.baseLightRadius = 0;
    };

    const extendOutward = (tiles: GridPos[], otherTiles: GridPos[], minEdgeDist: number, requireFurther: boolean): void => {
      const head = tiles[0];
      const headDist = Math.hypot(head.x - this.hearthPos.x, head.y - this.hearthPos.y);
      const avoid = new Set([tileKey(this.hearthPos.x, this.hearthPos.y)]);
      for (const p of tiles) avoid.add(tileKey(p.x, p.y));
      for (const p of otherTiles) avoid.add(tileKey(p.x, p.y));
      let bestExt: GridPos | null = null;
      let bestExtScore = -Infinity;
      for (const d of CARDINAL_DIRS) {
        const cand = { x: head.x + d.x, y: head.y + d.y };
        if (!isInBounds(cand.x, cand.y) || avoid.has(tileKey(cand.x, cand.y))) continue;
        if (!canBeTrailStart(cand)) continue;
        const edgeDist = Math.min(cand.x, GRID_SIZE - 1 - cand.x, cand.y, GRID_SIZE - 1 - cand.y);
        if (edgeDist < minEdgeDist) continue;
        const distFromHearth = Math.hypot(cand.x - this.hearthPos.x, cand.y - this.hearthPos.y);
        if (requireFurther && distFromHearth <= headDist) continue;
        const openAhead = CARDINAL_DIRS.filter((nd) => {
          const nn = { x: cand.x + nd.x, y: cand.y + nd.y };
          return isInBounds(nn.x, nn.y) && !avoid.has(tileKey(nn.x, nn.y)) && canBeTrailStart(nn);
        }).length;
        if (openAhead === 0) continue;
        const otherGap = otherTiles.length
          ? Math.hypot(cand.x - otherTiles[0].x, cand.y - otherTiles[0].y)
          : 0;
        const sc = distFromHearth * 1.6 + otherGap * 0.6 + openAhead * 0.5 + edgeDist * 0.4;
        if (sc > bestExtScore) {
          bestExtScore = sc;
          bestExt = cand;
        }
      }
      if (bestExt) tiles.unshift(bestExt);
    };

    this.trailheads = [];
    if (picked1) {
      const th1Tiles = picked1.tiles.map((p) => ({ ...p }));
      const otherTiles = picked2 ? picked2.tiles : [];
      // Extend starter Trailhead #1 to 3 tiles, and to 4 when open border room lets it push outward.
      extendOutward(th1Tiles, otherTiles, 0, false);
      extendOutward(th1Tiles, otherTiles, 2, true);
      for (const p of th1Tiles) applyStubTile(p);
      this.trailheads.push({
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
      // Push dormant Trailhead #2 outward to 3 tiles when room permits so starter badges do not crowd the Hearth.
      extendOutward(th2Tiles, this.trailheads[0]?.tiles ?? [], 2, true);
      for (const p of th2Tiles) applyStubTile(p);
      this.trailheads.push({
        id: 'th_2',
        tiles: th2Tiles,
        active: false,
        activatesOnDay: 4,
        sealed: false,
        corners: countCorners(th2Tiles),
      });
    }

    this.recomputeTrailheadStats();
  }

  private placeStarterBerryPatch(): void {
    const candidates: GridPos[] = [];
    for (const d of NEIGHBOR_8_DIRS) {
      const x = this.hearthPos.x + d.x;
      const y = this.hearthPos.y + d.y;
      if (!isInBounds(x, y)) continue;
      const t = this.grid[y][x];
      if (
        t.terrain !== 'creek' &&
        !t.isCliff &&
        !t.landmarkId &&
        t.tileId === 'empty' &&
        !this.isTrailTile({ x, y }) &&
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

  private isTrailTile(pos: GridPos): boolean {
    if (!isInBounds(pos.x, pos.y)) return false;
    const id = this.grid[pos.y][pos.x].tileId;
    if (id === 'cobble_path' || id === 'bridge') return true;
    return this.trailheads.some((th) => th.tiles.some((p) => sameTile(p, pos)));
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

  private isAdjacentToTrailCorner8(pos: GridPos, trailheads = this.trailheads): boolean {
    const cornerKeys = new Set<string>();
    for (const th of trailheads) {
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

  private getTrailBridgeCount(): number {
    let count = 0;
    for (let y = 0; y < GRID_SIZE; y++) {
      for (let x = 0; x < GRID_SIZE; x++) {
        if (this.grid[y][x].tileId === 'bridge') count++;
      }
    }
    return count;
  }

  private getSnuffedLanternCount(): number {
    let count = 0;
    for (let y = 0; y < GRID_SIZE; y++) {
      for (let x = 0; x < GRID_SIZE; x++) {
        if (this.grid[y][x].tileId === 'lantern_post' && this.grid[y][x].isSnuffed) count++;
      }
    }
    return count;
  }

  private recomputeTrailheadStats(): void {
    let bestLen = 0;
    for (const th of this.trailheads) {
      th.corners = countCorners(th.tiles);
      th.sealed = this.getValidHeadExtensions(th.tiles[0]).length === 0;
      if (th.tiles.length > bestLen) bestLen = th.tiles.length;
    }
    if (bestLen > this.stats.bestTrailLength) {
      this.stats.bestTrailLength = bestLen;
    }
  }

  private getValidHeadExtensions(head: GridPos, removed?: GridPos, occupied?: GridPos): GridPos[] {
    const out: GridPos[] = [];
    for (const d of CARDINAL_DIRS) {
      const p = { x: head.x + d.x, y: head.y + d.y };
      if (!this.isValidTrailPlacementRaw(p, removed) || (occupied && sameTile(p, occupied))) continue;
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

  private isStraightCreekCrossing(pos: GridPos): boolean {
    const isCreekAt = (x: number, y: number): boolean =>
      isInBounds(x, y) && this.grid[y][x].terrain === 'creek';
    const ew = (isCreekAt(pos.x - 1, pos.y) ? 1 : 0) + (isCreekAt(pos.x + 1, pos.y) ? 1 : 0);
    const ns = (isCreekAt(pos.x, pos.y - 1) ? 1 : 0) + (isCreekAt(pos.x, pos.y + 1) ? 1 : 0);
    const borderEW = pos.x === 0 || pos.x === GRID_SIZE - 1;
    const borderNS = pos.y === 0 || pos.y === GRID_SIZE - 1;
    return (
      ((ew === 2 || (ew === 1 && borderEW)) && ns === 0) ||
      ((ns === 2 || (ns === 1 && borderNS)) && ew === 0)
    );
  }

  private isValidTrailPlacementRaw(pos: GridPos, removed?: GridPos): boolean {
    if (!isInBounds(pos.x, pos.y)) return false;
    const t = this.grid[pos.y][pos.x];
    if (t.isCliff || t.landmarkId) return false;
    const vacant = removed && sameTile(pos, removed);
    if (!vacant && (
      t.tileId === 'hearth' ||
      t.tileId === 'cottage' ||
      t.tileId === 'cobble_path' ||
      t.tileId === 'bridge' ||
      t.tileId === 'lantern_post' ||
      t.tileId === 'squirrel_belfry' ||
      t.tileId === 'bee_hive' ||
      t.tileId === 'berry_patch'
    )) {
      return false;
    }
    if (t.terrain === 'creek') {
      if (this.isAdjacentToBridge(pos, removed)) return false;
      if (!this.isStraightCreekCrossing(pos)) return false;
    }
    return !!vacant || !this.isTrailTile(pos);
  }

  private allTrailheadsSealed(): boolean {
    return this.trailheads.every((th) => th.sealed);
  }

  private findBranchSource(pos: GridPos, selected: number | null): { trailIndex: number; branchFrom: number } | null {
    for (let trailIndex = 0; trailIndex < this.trailheads.length; trailIndex++) {
      if (selected !== null && selected !== trailIndex) continue;
      const th = this.trailheads[trailIndex];
      for (let i = 0; i < th.tiles.length; i++) {
        const t = th.tiles[i];
        if (Math.abs(t.x - pos.x) + Math.abs(t.y - pos.y) === 1) {
          return { trailIndex, branchFrom: i };
        }
      }
    }
    return null;
  }

  private getRedrawTrailIndices(): number[] {
    return this.trailheads.flatMap((th, index) => {
      if (th.tiles.length < 2) return [];
      const oldTip = th.tiles[0];
      const shared = this.trailheads.some((other) => other !== th && other.tiles.some((p) => sameTile(p, oldTip)));
      const canRedraw = !shared && this.getValidHeadExtensions(th.tiles[1], oldTip).some((p) => !sameTile(p, oldTip));
      return canRedraw ? [index] : [];
    });
  }

  selectTrail(index: number | null, redraw = false): boolean {
    if (this.activeCard?.kind !== 'trail') return false;
    if (index !== null && !this.trailheads[index]) return false;
    if (redraw && !this.getRedrawTrailIndices().some((available) => index === null || index === available)) return false;
    this.cancelPlanningModes();
    this.selectedTrailIndex = index;
    this.redrawingTrail = redraw;
    this.updateHoverInfo();
    return true;
  }

  private getTrailPlacement(
    pos: GridPos,
    useSelection = true,
  ): { trailIndex: number; removed?: GridPos; branchFrom?: number } | null {
    const redraw = useSelection && this.redrawingTrail;
    const selected = useSelection ? this.selectedTrailIndex : null;
    const candidates = redraw ? this.getRedrawTrailIndices() : this.trailheads.map((_, i) => i);
    for (const trailIndex of candidates) {
      if (selected !== null && selected !== trailIndex) continue;
      const th = this.trailheads[trailIndex];
      const removed = redraw ? th.tiles[0] : undefined;
      if (removed && sameTile(pos, removed)) continue;
      const head = th.tiles[redraw ? 1 : 0];
      if (Math.abs(head.x - pos.x) + Math.abs(head.y - pos.y) !== 1) continue;
      if (this.isValidTrailPlacementRaw(pos, removed)) return { trailIndex, removed };
    }
    if (!redraw && this.allTrailheadsSealed() && this.isValidTrailPlacementRaw(pos)) {
      return this.findBranchSource(pos, selected);
    }
    return null;
  }

  private getProposedTrailheads(
    pos: GridPos,
    placement: { trailIndex: number; removed?: GridPos; branchFrom?: number },
  ): TrailheadState[] {
    const { trailIndex, removed, branchFrom } = placement;
    const proposed = [...this.trailheads];
    const source = proposed[trailIndex];
    const tiles = [{ ...pos }, ...source.tiles.slice(branchFrom ?? (removed ? 1 : 0))];
    const changed = { ...source, tiles, corners: countCorners(tiles) };
    if (branchFrom !== undefined) proposed.push({ ...changed, id: `branch_${proposed.length}` });
    else proposed[trailIndex] = changed;
    return proposed;
  }

  private clearPlacedTile(tile: TileNode): void {
    tile.tileId = 'empty';
    tile.placed = tile.terrain === 'village';
    tile.hp = 0;
    tile.maxHp = 0;
    tile.baseLightRadius = 0;
    tile.currentLightRadius = 0;
    tile.fireCooldown = 0;
    tile.isSnuffed = false;
    tile.wasDamagedThisNight = false;
    this.applySpecialVisuals(tile, undefined);
  }

  private applySpecialVisuals(tile: TileNode, specialId?: TrailSpecialId): void {
    if (!specialId) {
      tile.specialCardId = undefined;
      tile.trailSpecialId = undefined;
      tile.specialLabel = undefined;
      return;
    }
    tile.trailSpecialId = specialId;
    tile.specialLabel = TRAIL_SPECIAL_SPECS[specialId].name;
    // Map overlapping specials onto existing DioramaEngine 3D props and prism-wire effects.
    if (specialId === 'prism_post') tile.specialCardId = 'prism_post';
    else if (specialId === 'watchfire') tile.specialCardId = 'watchfire_post';
    else if (specialId === 'lookout') tile.specialCardId = 'lookout_belfry';
    else if (specialId === 'briar_hive') tile.specialCardId = 'briar_hive';
    else if (specialId === 'millwheel') tile.specialCardId = 'riverside_patch';
    else tile.specialCardId = undefined;
  }

  getDormantTrailheads(): { pos: GridPos; activatesOnDay: number }[] {
    const out: { pos: GridPos; activatesOnDay: number }[] = [];
    for (const th of this.trailheads) {
      if (!th.active && this.day < th.activatesOnDay && th.tiles.length > 0) {
        out.push({ pos: { ...th.tiles[0] }, activatesOnDay: th.activatesOnDay });
      }
    }
    return out;
  }

  private recomputeTrailNetwork(snapLight = false): void {
    const res = recomputeNetwork(
      this.grid,
      this.landmarks,
      this.tethers,
      this.simTime,
      this.getTetherRange(),
      1.0,
      true,
    );

    this.tethers = res.tethers;

    // Count independent closed loops in connected relay graph using cycle rank = E - V + 1.
    const litEdges = this.tethers.filter((e) => e.isLit).length;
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
            tile.isConnectedToHearth && !tile.isSnuffed ? tile.baseLightRadius : 0;
        }
      }
    }

    for (const e of res.newlyConnectedTethers) {
      this.events.push({ type: 'TETHER_CONNECTED', from: e.from, to: e.to });
    }
    for (const e of res.newlySnappedTethers) {
      this.events.push({ type: 'TETHER_SNAPPED', from: e.from, to: e.to });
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

  private drawFromDeck(): TrailCard {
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

  private drawTrailCardForSlot0(): TrailCard {
    // Prefer drafted special trail card from pendingDraftedCards first.
    const pendingIdx = this.pendingDraftedCards.findIndex((c) => c.kind === 'trail');
    if (pendingIdx !== -1) {
      return this.pendingDraftedCards.splice(pendingIdx, 1)[0];
    }
    // Or prefer a special trail card currently in the deck.
    const deckTrailIdx = this.deck.findIndex((c) => c.kind === 'trail');
    if (deckTrailIdx !== -1) {
      return this.deck.splice(deckTrailIdx, 1)[0];
    }
    return this.makeCard('trail');
  }

  private beginDay(day: number): void {
    this.day = day;
    this.phase = 'DAY_PHASE';
    this.nightFactor = 0;
    this.skipsToday = 0;
    this.buysToday = 0;
    this.tradedToday = false;
    this.movedTowerToday = false;
    this.priorityTower = null;
    this.cancelPlanningModes();
    this.breaches = [];
    this.raidedPatches = [];
    this.lostLanterns = [];
    this.lastCovered.clear();
    this.lastSplashAt.clear();
    this.lastTidebreakerAt.clear();
    this.hearthDamageTonight = 0;
    this.bossTrailTonight = null;
    this.firstEnemyShown = false;
    for (const row of this.grid) {
      for (const tile of row) tile.wasDamagedThisNight = false;
    }
    this.freeLanternMovesLeft = this.keeperId === 'hare' ? 1 : 0;
    this.enemies = [];
    this.projectiles = [];
    this.pendingSpawns = [];
    this.enemySteppedTrails.clear();
    this.enemyTrailheadMap.clear();
    this.lanternAttackTargets.clear();

    // Wake Trailhead #2 on Day 4!
    for (const th of this.trailheads) {
      if (!th.active && day >= th.activatesOnDay) {
        th.active = true;
        this.events.push({
          type: 'FLOATING_TEXT',
          pos: { x: th.tiles[0].x, y: th.tiles[0].y },
          text: 'Trail 2 opens!',
          color: '#E8A838',
        });
      }
    }

    // Build daily queue
    const size = getTrailQueueSize(day);
    const queue: TrailCard[] = [];
    queue.push(this.drawTrailCardForSlot0());

    // Put 1 drafted non-trail card into slot 1 if available.
    const pendingNonTrailIdx = this.pendingDraftedCards.findIndex((c) => c.kind !== 'trail');
    if (pendingNonTrailIdx !== -1 && queue.length < size) {
      queue.push(this.pendingDraftedCards.splice(pendingNonTrailIdx, 1)[0]);
    }

    while (queue.length < size) {
      queue.push(this.drawFromDeck());
    }

    this.dayQueue = queue;
    this.queueTotal = queue.length;
    this.syncHandAndSelection();
    this.recomputeTrailheadStats();
    this.wavePlan = this.buildWavePlan(day);
  }

  private syncHandAndSelection(): void {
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

  private isWithinRelayTetherRange(pos: GridPos, removed?: GridPos): boolean {
    const grid = removed ? this.copyNetworkWithout(removed).grid : this.grid;
    return previewPlacementLinks(grid, [], pos, 'lantern_post', this.getTetherRange()).neighborPositions.length > 0;
  }

  canPlaceTrailCard(pos: GridPos, card: TrailCard): { valid: boolean; reason?: string; willAutoBridge?: boolean } {
    if (!isInBounds(pos.x, pos.y)) {
      return { valid: false, reason: 'Out of bounds' };
    }
    const tile = this.grid[pos.y][pos.x];

    if (card.kind === 'trail') {
      const placement = this.getTrailPlacement(pos, card.uid === this.activeCard?.uid);
      if (placement) {
        const special = placement.removed
          ? this.trailSpecials.get(tileKey(placement.removed.x, placement.removed.y)) ?? card.specialId
          : card.specialId;
        if (special === 'lantern_bridge' && !this.isWithinRelayTetherRange(pos, placement.removed)) {
          return { valid: false, reason: 'Place within reach of your light links' };
        }
        return { valid: true, willAutoBridge: tile.terrain === 'creek' };
      }
      if (!this.isValidTrailPlacementRaw(pos)) {
        if (tile.isCliff) return { valid: false, reason: 'Can’t build on cliffs' };
        if (tile.landmarkId) return { valid: false, reason: 'Can’t build on a landmark' };
        if (this.isTrailTile(pos)) return { valid: false, reason: 'Already a trail' };
        if (tile.terrain === 'creek') {
          if (this.isAdjacentToBridge(pos)) {
            return { valid: false, reason: 'Can’t build next to another Bridge' };
          }
          if (!this.isStraightCreekCrossing(pos)) {
            return { valid: false, reason: 'Bridges only fit across a straight creek' };
          }
        }
        return { valid: false, reason: 'Spot already taken' };
      }
      return { valid: false, reason: this.redrawingTrail ? 'Pick a spot next to the tile behind the trail tip' : 'Place next to a trail tip' };
    }

    // Structures & lanterns cannot go on creeks, cliffs, landmarks, hearth, cottages, trails, or occupied tiles.
    if (tile.terrain === 'creek') return { valid: false, reason: 'Can’t build in the creek' };
    if (tile.isCliff) return { valid: false, reason: 'Can’t build on cliffs' };
    if (tile.landmarkId) return { valid: false, reason: 'Can’t build on a landmark' };
    if (tile.tileId !== 'empty' || this.isTrailTile(pos)) {
      return { valid: false, reason: 'Spot already taken' };
    }

    if (card.kind === 'lantern') {
      if (!this.isWithinRelayTetherRange(pos)) {
        return { valid: false, reason: 'Too far from light network' };
      }
      return { valid: true };
    }

    // Towers, Hives, Patches MUST be on lit watercolor tiles.
    if (!isTileLitByPosition(this.grid, pos)) {
      return { valid: false, reason: 'Needs light' };
    }
    return { valid: true };
  }

  getCardPlacement(pos: GridPos, card: TileCard): { valid: boolean; reason?: string; willAutoBridge?: boolean } {
    const active = this.activeCard;
    if (active && active.uid === card.uid) {
      return this.canPlaceTrailCard(pos, active);
    }
    // Fallback by tileId
    const fallbackKind: TrailCardKind =
      card.tileId === 'cobble_path'
        ? 'trail'
        : card.tileId === 'lantern_post'
          ? 'lantern'
          : card.tileId === 'squirrel_belfry'
            ? 'acorn'
            : card.tileId === 'bee_hive'
              ? 'hive'
              : 'patch';
    return this.canPlaceTrailCard(pos, { ...card, kind: fallbackKind, tileId: TRAIL_CARD_SPECS[fallbackKind].tileId });
  }

  isActiveCardUnplaceable(): boolean {
    const active = this.activeCard;
    if (!active) return false;
    for (let y = 0; y < GRID_SIZE; y++) {
      for (let x = 0; x < GRID_SIZE; x++) {
        if (this.canPlaceTrailCard({ x, y }, active).valid) return false;
      }
    }
    return true;
  }

  placeActiveCardAt(pos: GridPos): boolean {
    if (this.phase !== 'DAY_PHASE') return false;
    const card = this.activeCard;
    if (!card) return false;

    const check = this.canPlaceTrailCard(pos, card);
    if (!check.valid) return false;

    const tile = this.grid[pos.y][pos.x];
    const key = tileKey(pos.x, pos.y);

    let returnToDeck = false;
    if (card.kind === 'trail') {
      const placement = this.getTrailPlacement(pos);
      if (!placement) return false;
      let special = card.specialId;
      if (placement.removed) {
        const old = placement.removed;
        const oldKey = tileKey(old.x, old.y);
        const existingSpecial = this.trailSpecials.get(oldKey);
        if (existingSpecial) {
          special = existingSpecial;
          returnToDeck = !!card.specialId;
        }
        this.trailSpecials.delete(oldKey);
        this.clearPlacedTile(this.grid[old.y][old.x]);
      }
      const isBridge = tile.terrain === 'creek';
      const newTileId = isBridge ? 'bridge' : 'cobble_path';
      tile.tileId = newTileId;
      tile.placed = true;
      tile.maxHp = TILE_SPECS[newTileId].maxHp;
      tile.hp = tile.maxHp;
      tile.baseLightRadius = special === 'lantern_bridge' ? LANTERN_LIGHT_RADIUS : 0;
      tile.placedAtTime = this.simTime;
      tile.wasDamagedThisNight = false;
      if (isBridge) this.stats.bridgesBuilt++;
      if (special) this.trailSpecials.set(key, special);
      this.applySpecialVisuals(tile, special);
      this.trailheads = this.getProposedTrailheads(pos, placement);
      this.events.push({ type: 'TILE_PLACED', gridPos: { ...pos }, tileId: newTileId, isAutoBridge: isBridge });
    } else {
      tile.tileId = card.tileId;
      tile.placed = true;
      tile.isSnuffed = false;
      tile.wasDamagedThisNight = false;
      tile.placedAtTime = this.simTime;
      tile.fireCooldown = 0;

      const spec = TILE_SPECS[card.tileId];
      let maxHp = spec.maxHp;
      if (card.tileId === 'lantern_post') {
        maxHp = Math.round(maxHp * TRAIL_LANTERN_HP_MULT);
        if (this.keeperId === 'badger') {
          maxHp = Math.round(maxHp * TRAIL_BADGER_LANTERN_HP_MULT);
        }
      }
      tile.maxHp = maxHp;
      tile.hp = maxHp;
      tile.baseLightRadius = spec.baseLightRadius;
      if (card.specialId) this.structureSpecials.set(key, card.specialId);
      this.applySpecialVisuals(tile, card.specialId);

      this.events.push({ type: 'TILE_PLACED', gridPos: { ...pos }, tileId: card.tileId });
    }

    // Pop placed card from queue. Non-base-trail cards go to discard for deck cycling.
    const popped = this.dayQueue.shift()!;
    if (returnToDeck) this.deck.push(popped);
    else if (popped.kind !== 'trail' || popped.specialId) this.discard.push(popped);

    this.cancelPlanningModes();
    this.recomputeTrailheadStats();
    this.recomputeTrailNetwork(false);
    this.wavePlan = this.buildWavePlan(this.day);
    this.syncHandAndSelection();
    return true;
  }

  pocketOrSwapActiveCard(): boolean {
    if (this.phase !== 'DAY_PHASE') return false;
    const active = this.activeCard;

    if (this.pocketCard === null) {
      if (!active) return false;
      if (this.berries < TRAIL_POCKET_COST) return false;
      this.berries -= TRAIL_POCKET_COST;
      this.pocketCard = this.dayQueue.shift()!;
      this.syncHandAndSelection();
      return true;
    }

    // Free swap (even if queue is empty — pulls pocketCard into active slot!).
    if (active) {
      const prevPocket = this.pocketCard;
      this.pocketCard = this.dayQueue[0];
      this.dayQueue[0] = prevPocket;
    } else {
      this.dayQueue.push(this.pocketCard);
      this.pocketCard = null;
    }
    this.syncHandAndSelection();
    return true;
  }

  private getTradeCandidate(): { card: TrailCard; index: number } | null {
    for (let i = this.deck.length - 1; i >= 0; i--) {
      const card = this.deck[i];
      if (this.isCardPlaceable(card)) return { card, index: i };
    }
    return null;
  }

  private getNextBuyCard(): TrailCard | null {
    return this.deck.find((c) => this.isCardPlaceable(c)) ?? null;
  }

  canTradeActiveCard(): boolean {
    if (this.phase !== 'DAY_PHASE' || this.tradedToday) return false;
    const active = this.activeCard;
    if (!active || this.isActiveCardUnplaceable()) return false;
    const cost = getTrailSkipCost(this.skipsToday);
    return this.berries >= cost && this.getTradeCandidate() !== null;
  }

  tradeActiveCard(): boolean {
    if (!this.canTradeActiveCard()) return false;
    const candidate = this.getTradeCandidate();
    if (!candidate) return false;
    const cost = getTrailSkipCost(this.skipsToday);
    this.berries -= cost;
    this.tradedToday = true;
    const [drawn] = this.deck.splice(candidate.index, 1);
    const popped = this.dayQueue[0];
    if (popped.kind !== 'trail' || popped.specialId) {
      this.discard.push(popped);
    }
    this.dayQueue[0] = drawn;
    this.cancelPlanningModes();
    this.events.push({ type: 'CARD_REROLL' });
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

  private getBossTrailIndex(): number | null {
    for (const g of this.wavePlan.groups) {
      if (g.trailIndex === undefined) continue;
      if (g.enemyCounts.stoat_boss || g.enemyCounts.briarback_boss) {
        return g.trailIndex + 1;
      }
    }
    return null;
  }

  skipActiveCard(): boolean {
    if (this.phase !== 'DAY_PHASE') return false;
    const active = this.activeCard;
    if (!active) return false;

    const free = this.isActiveCardUnplaceable();
    const cost = free ? 0 : getTrailSkipCost(this.skipsToday);
    if (this.berries < cost) return false;

    this.berries -= cost;
    if (!free) this.skipsToday++;
    const popped = this.dayQueue.shift()!;
    if (!(popped.kind === 'trail' && !popped.specialId)) {
      this.discard.push(popped);
    }
    this.events.push({ type: 'CARD_REROLL' });
    this.syncHandAndSelection();
    return true;
  }

  private isCardPlaceable(card: TrailCard): boolean {
    for (let y = 0; y < GRID_SIZE; y++) {
      for (let x = 0; x < GRID_SIZE; x++) {
        if (this.canPlaceTrailCard({ x, y }, card).valid) return true;
      }
    }
    return false;
  }

  hasPlaceableDeckCard(): boolean {
    const pool = this.deck.length > 0 ? this.deck : this.discard;
    if (pool.some((c) => this.isCardPlaceable(c))) return true;
    // Also check discard in case deck only held unplaceable cards.
    if (this.deck.length > 0 && this.discard.some((c) => this.isCardPlaceable(c))) return true;
    return false;
  }

  buyExtraCard(): boolean {
    if (this.phase !== 'DAY_PHASE') return false;
    const cost = getTrailBuyCardCost(this.buysToday);
    if (this.berries < cost) return false;
    if (!this.hasPlaceableDeckCard()) return false;

    // Draw the first placeable card so players never burn berries on a dead draw.
    let drawn: TrailCard | null = null;
    const pickFromDeck = (): TrailCard | null => {
      const idx = this.deck.findIndex((c) => this.isCardPlaceable(c));
      if (idx === -1) return null;
      return this.deck.splice(idx, 1)[0];
    };
    drawn = pickFromDeck();
    if (!drawn && this.discard.length > 0) {
      this.deck.push(...this.shuffle(this.discard));
      this.discard = [];
      drawn = pickFromDeck();
    }
    if (!drawn) return false;

    this.berries -= cost;
    this.buysToday++;
    this.dayQueue.push(drawn);
    this.queueTotal += 1;
    this.events.push({
      type: 'FLOATING_TEXT',
      pos: { x: this.hearthPos.x, y: this.hearthPos.y },
      text: `+1 ${drawn.name}`,
      color: '#F5C469',
    });
    this.syncHandAndSelection();
    return true;
  }

  private clearSnuffedLanterns(): void {
    let cleared = 0;
    for (let y = 0; y < GRID_SIZE; y++) {
      for (let x = 0; x < GRID_SIZE; x++) {
        const tile = this.grid[y][x];
        if (tile.tileId !== 'lantern_post' || !tile.isSnuffed) continue;
        this.structureSpecials.delete(tileKey(x, y));
        this.clearPlacedTile(tile);
        cleared++;
      }
    }
    if (cleared > 0) this.recomputeTrailNetwork(false);
  }

  private isEmptyBuildable(pos: GridPos): boolean {
    if (!isInBounds(pos.x, pos.y)) return false;
    const tile = this.grid[pos.y][pos.x];
    return tile.terrain !== 'creek' && !tile.isCliff && !tile.landmarkId && tile.tileId === 'empty';
  }

  private isTower(tile: TileNode): boolean {
    return tile.tileId === 'squirrel_belfry' || tile.tileId === 'bee_hive';
  }

  private copyNetworkWithout(from?: GridPos): { grid: TileNode[][]; landmarks: LandmarkNode[] } {
    const grid = this.grid.map((row) => row.map((tile) => ({ ...tile })));
    const landmarks = this.landmarks.map((landmark) => ({ ...landmark }));
    if (from) {
      this.clearPlacedTile(grid[from.y][from.x]);
      recomputeNetwork(grid, landmarks, [], this.simTime, this.getTetherRange());
    }
    return { grid, landmarks };
  }

  canMoveLanternTo(from: GridPos, to: GridPos): boolean {
    if (this.phase !== 'DAY_PHASE' || this.freeLanternMovesLeft <= 0) return false;
    if (!isInBounds(from.x, from.y) || !this.isEmptyBuildable(to)) return false;
    const src = this.grid[from.y][from.x];
    if (src.tileId !== 'lantern_post' || src.isSnuffed) return false;
    const { grid, landmarks } = this.copyNetworkWithout(from);
    return previewPlacementLinks(grid, landmarks, to, 'lantern_post', this.getTetherRange()).neighborPositions.length > 0;
  }

  private moveStructure(from: GridPos, to: GridPos): void {
    const src = this.grid[from.y][from.x];
    const dst = this.grid[to.y][to.x];
    const fromKey = tileKey(from.x, from.y);
    const toKey = tileKey(to.x, to.y);
    const special = this.structureSpecials.get(fromKey);

    dst.tileId = src.tileId;
    dst.placed = true;
    dst.isSnuffed = src.isSnuffed;
    dst.hp = src.hp;
    dst.maxHp = src.maxHp;
    dst.baseLightRadius = src.baseLightRadius;
    dst.placedAtTime = this.simTime;
    dst.fireCooldown = 0;
    if (special) {
      this.structureSpecials.delete(fromKey);
      this.structureSpecials.set(toKey, special);
    }
    this.applySpecialVisuals(dst, special);
    this.clearPlacedTile(src);
    this.recomputeTrailheadStats();
    this.recomputeTrailNetwork(false);
    this.events.push({ type: 'TILE_PLACED', gridPos: { ...to }, tileId: dst.tileId });
  }

  moveLantern(from: GridPos, to: GridPos): boolean {
    if (!this.canMoveLanternTo(from, to)) return false;
    this.freeLanternMovesLeft--;
    this.movingLanternFrom = null;
    this.moveStructure(from, to);
    this.updateHoverInfo();
    return true;
  }

  private canMoveTower(): boolean {
    return this.phase === 'DAY_PHASE' && !this.movedTowerToday &&
      this.berries >= TRAIL_TOWER_MOVE_COST && this.grid.some((row) => row.some((tile) => this.isTower(tile)));
  }

  canMoveTowerTo(from: GridPos, to: GridPos): boolean {
    return this.canMoveTower() && isInBounds(from.x, from.y) &&
      this.isTower(this.grid[from.y][from.x]) &&
      this.isEmptyBuildable(to) && isTileLitByPosition(this.grid, to);
  }

  setTowerMode(mode: 'move' | 'priority' | null): boolean {
    if (this.phase !== 'DAY_PHASE') return false;
    if (mode === 'move' && !this.canMoveTower()) return false;
    if (mode === 'priority' && !this.grid.some((row) => row.some((tile) => tile.tileId === 'squirrel_belfry'))) return false;
    this.cancelPlanningModes();
    this.towerMode = mode;
    this.updateHoverInfo();
    return true;
  }

  private moveTower(from: GridPos, to: GridPos): boolean {
    if (!this.canMoveTowerTo(from, to)) return false;
    this.berries -= TRAIL_TOWER_MOVE_COST;
    this.movedTowerToday = true;
    if (this.priorityTower && sameTile(from, this.priorityTower)) this.priorityTower = { ...to };
    this.cancelPlanningModes();
    this.moveStructure(from, to);
    this.updateHoverInfo();
    return true;
  }

  ringBell(): boolean {
    if (this.phase !== 'DAY_PHASE') return false;
    if (this.dayQueue.length > 0) return false;

    this.phase = 'NIGHT_PHASE';
    this.cancelPlanningModes();
    this.hoverInfo = null;
    this.nightElapsed = 0;
    this.crowsKilledTonight = 0;
    this.crowsKilledByBeesTonight = 0;
    this.lanternsSnuffedTonight = 0;
    this.flarePendingRelights.clear();
    this.flareRelightUsed.clear();
    this.hearthDamageTonight = 0;
    this.bossTrailTonight = null;
    this.bossOutcome = '';
    this.defenseSummary = '';
    this.firstEnemyShown = false;
    this.breaches = [];
    this.raidedPatches = [];
    this.lostLanterns = [];
    this.lastCovered.clear();
    this.lastSplashAt.clear();
    this.lastTidebreakerAt.clear();
    this.enemies = [];
    this.projectiles = [];
    this.enemySteppedTrails.clear();
    this.enemyTrailheadMap.clear();
    this.lanternAttackTargets.clear();

    for (let y = 0; y < GRID_SIZE; y++) {
      for (let x = 0; x < GRID_SIZE; x++) {
        this.grid[y][x].wasDamagedThisNight = false;
      }
    }
    for (const lm of this.landmarks) {
      lm.fireCooldown = 0;
      if (lm.landmarkId === 'sunken_bell_shrine') lm.shrineReady = true;
    }

    this.pendingSpawns = this.buildSpawnSchedule(this.day);
    this.wavePlan = this.buildWavePlan(this.day, this.trailheads, this.pendingSpawns);
    this.enemiesTotal = this.pendingSpawns.length;
    this.events.push({ type: 'DUSK_BELL' });
    this.syncHandAndSelection();
    return true;
  }

  private getWaveComposition(day: number): {
    weasels: number;
    stoats: number;
    crows: number;
    boss?: 'stoat_boss' | 'briarback_boss';
    title: string;
    flavor: string;
  } {
    let base: {
      weasels: number;
      stoats: number;
      crows: number;
      boss?: 'stoat_boss' | 'briarback_boss';
      title: string;
      flavor: string;
    };
    switch (day) {
      case 1:
        base = { weasels: 2, stoats: 0, crows: 0, title: 'First Footsteps', flavor: 'Weasels test the trail.' };
        break;
      case 2:
        base = { weasels: 4, stoats: 0, crows: 0, title: 'Busy Trail', flavor: 'More Weasels on the path.' };
        break;
      case 3:
        base = { weasels: 7, stoats: 0, crows: 3, title: 'Crow Dusk', flavor: 'Crows fly straight for berries.' };
        break;
      case 4:
        base = { weasels: 10, stoats: 1, crows: 3, title: 'Second Trail Opens', flavor: 'Both trails open. A Stoat hunts Lanterns.' };
        break;
      case 5:
        base = { weasels: 8, stoats: 2, crows: 3, boss: 'stoat_boss', title: 'The Lantern Thief', flavor: 'Protect your Lanterns!' };
        break;
      case 6:
        base = { weasels: 14, stoats: 3, crows: 4, title: 'Rising Pack', flavor: 'Raiders push down both trails.' };
        break;
      case 7:
        base = { weasels: 16, stoats: 4, crows: 5, title: 'Dark Tide', flavor: 'Hold the line!' };
        break;
      case 8:
        base = { weasels: 16, stoats: 4, crows: 6, title: 'Before the Stag', flavor: 'One night left after this.' };
        break;
      default:
        base = { weasels: 14, stoats: 3, crows: 5, boss: 'briarback_boss', title: 'The Pale Stag', flavor: 'Final night!' };
        break;
    }
    const mod = this.getNightModifier(day);
    if (mod === 'murmuration') base.crows += TRAIL_MURMURATION_EXTRA_CROWS;
    if (mod === 'lantern_hunters') base.stoats += TRAIL_HUNTERS_EXTRA_STOATS;
    if (mod) base.flavor = `${base.flavor} ${TRAIL_NIGHT_MODIFIERS[mod].shortDesc}`;
    if (base.boss) base.flavor += ' Takes the shortest trail.';
    return base;
  }

  private buildWavePlan(
    day: number,
    trailheads = this.trailheads,
    spawns = this.buildSpawnSchedule(day, trailheads),
  ): WavePlan {
    const comp = this.getWaveComposition(day);
    const terrainGroups = new Map<number, SpawnGroupPlan>();
    const crowGroups = new Map<string, SpawnGroupPlan>();
    for (const spawn of spawns) {
      const { kind, trailheadIndex, edge, spawnPos, path } = spawn;
      const groupKey = tileKey(spawnPos.x, spawnPos.y);
      let group = kind === 'crow' ? crowGroups.get(groupKey) : terrainGroups.get(trailheadIndex);
      if (!group) {
        group = { edge, spawnTile: spawnPos, enemyCounts: {}, previewPaths: {}, previewTargets: {} };
        if (kind === 'crow') {
          crowGroups.set(groupKey, group);
        } else {
          group.trailIndex = trailheadIndex;
          terrainGroups.set(trailheadIndex, group);
        }
      }
      group.enemyCounts[kind] = (group.enemyCounts[kind] ?? 0) + 1;
      if (kind !== 'crow') {
        group.previewPaths[kind] = path;
        group.previewTargets[kind] = this.hearthPos;
      }
    }

    // Dormant lines remain visible as planning information and carry no current attackers.
    trailheads.forEach((th, trailIndex) => {
      if (th.activatesOnDay <= day || terrainGroups.has(trailIndex)) return;
      const spawnTile = th.tiles[0];
      terrainGroups.set(trailIndex, {
        edge: edgeForPos(spawnTile),
        spawnTile,
        trailIndex,
        dormantUntilDay: th.activatesOnDay,
        enemyCounts: { weasel: 0 },
        previewPaths: { weasel: [...th.tiles, this.hearthPos] },
        previewTargets: { weasel: this.hearthPos },
      });
    });

    return {
      day,
      groups: [...terrainGroups.values()].sort((a, b) => (a.trailIndex ?? 0) - (b.trailIndex ?? 0))
        .concat([...crowGroups.values()]),
      totalEnemies: spawns.length,
      flavorText: comp.flavor,
      weather: comp.boss ? 'boss_night' : comp.crows >= 4 ? 'murmuration' : 'clear',
      nightTitle: comp.title,
      bossKind: comp.boss,
      crowTargets: comp.crows > 0
        ? this.grid.flat().filter((tile) => tile.tileId === 'berry_patch').map((tile) => tile.gridPos)
        : [],
    };
  }

  getWavePlanPreview(pos: GridPos, card: TileCard): WavePlan | null {
    const active = this.activeCard;
    if (!active || active.uid !== card.uid || active.kind !== 'trail') return null;
    if (!this.canPlaceTrailCard(pos, active).valid) return null;
    const placement = this.getTrailPlacement(pos);
    return placement ? this.buildWavePlan(this.day, this.getProposedTrailheads(pos, placement)) : null;
  }

  private buildSpawnSchedule(day: number, trailheads = this.trailheads): PendingSpawn[] {
    const comp = this.getWaveComposition(day);
    const activeIndices = trailheads.flatMap((th, i) => th.activatesOnDay <= day ? [i] : []);
    const spawns: PendingSpawn[] = [];
    const addGround = (kind: Exclude<EnemyKind, 'crow'>, trailheadIndex: number, time: number) => {
      const tiles = trailheads[trailheadIndex].tiles;
      spawns.push({
        time, kind, trailheadIndex,
        edge: edgeForPos(tiles[0]),
        spawnPos: tiles[0],
        path: [...tiles, this.hearthPos],
      });
    };

    if (activeIndices.length > 0) {
      const intro = day <= 2;
      const first = intro ? TRAIL_FIRST_ENEMY_ARRIVAL : 0.25;
      const interval = intro ? TRAIL_INTRO_WEASEL_INTERVAL : day < 5 ? 0.36 : 0.28;
      for (let i = 0; i < comp.weasels; i++) {
        addGround('weasel', activeIndices[i % activeIndices.length], first + interval * i);
      }
      for (let i = 0; i < comp.stoats; i++) {
        addGround('stoat', activeIndices[i % activeIndices.length], 0.85 * (i + 1));
      }
      if (comp.boss) {
        const shortest = activeIndices.reduce((best, next) =>
          trailheads[next].tiles.length < trailheads[best].tiles.length ? next : best,
        );
        addGround(comp.boss, shortest, 1.5);
      }
    }

    const flightRng = createRng((this.seed ^ Math.imul(day, 0x9e3779b9) ^ 0x54796b31) >>> 0);
    const edges: EdgeSide[] = ['north', 'east', 'south', 'west'];
    for (let i = 0; i < comp.crows; i++) {
      const edge = edges[Math.floor(flightRng() * edges.length)];
      const lane = 2 + Math.floor(flightRng() * (GRID_SIZE - 4));
      const spawnPos: GridPos = edge === 'north' ? { x: lane, y: 0 }
        : edge === 'south' ? { x: lane, y: GRID_SIZE - 1 }
        : edge === 'west' ? { x: 0, y: lane }
        : { x: GRID_SIZE - 1, y: lane };
      spawns.push({ time: 1 + 0.65 * i, kind: 'crow', trailheadIndex: -1, edge, spawnPos, path: [] });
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
    const hpScale = 1 + (this.day - 1) * 0.17;
    const maxHp = Math.max(12, Math.round(spec.hp * TRAIL_ENEMY_HP_MULT[ps.kind] * hpScale));
    const id = this.nextUid('enemy');

    let path: GridPos[];
    let targetTile: GridPos | null = null;
    if (ps.kind === 'crow') {
      targetTile = this.findNearestUndamagedPatch(ps.spawnPos) ?? { ...this.hearthPos };
      path = [{ ...ps.spawnPos }, { ...targetTile }];
    } else {
      const th = this.trailheads[ps.trailheadIndex] ?? this.trailheads[0];
      path = ps.path.map((p) => ({ ...p }));
      this.enemyTrailheadMap.set(id, th.id);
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
      moveSpeed: spec.moveSpeed * TRAIL_ENEMY_SPEED_MULT, // readable solo-board Trailcraft pace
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
      isBoss: ps.kind === 'stoat_boss' || ps.kind === 'briarback_boss',
      raidExit: ps.kind === 'crow' ? { ...ps.spawnPos } : undefined,
      isRetreating: false,
    };
    this.enemies.push(enemy);
    if (!this.firstEnemyShown && this.day <= 2) {
      this.firstEnemyShown = true;
      this.events.push({ type: 'ENEMY_REVEALED', kind: enemy.kind, pos: { ...ps.spawnPos } });
    }
    if (enemy.isBoss) {
      this.bossTrailTonight = ps.trailheadIndex;
      this.events.push({ type: 'BOSS_SPAWNED', kind: enemy.kind as 'stoat_boss' | 'briarback_boss', pos: { ...ps.spawnPos } });
    }
  }

  isEnemyLit = (enemy: EnemyState): boolean => {
    return isPointLit(this.grid, this.landmarks, undefined, enemy.pos.x, enemy.pos.y, this.getActiveLightMult());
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
        const targetR = tile.isConnectedToHearth && !tile.isSnuffed ? tile.baseLightRadius : 0;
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

    // 2. Prism & Arc Conduit wire burn along lit tether edges.
    this.updatePrismWires(dt);

    // 3. Towers, Watchfires, and Landmarks attack lit enemies.
    this.updateDefenses(dt);

    // 4. Advance projectiles.
    this.updateProjectiles(dt);

    // 5. Move & resolve enemies.
    this.updateEnemies(dt);

    // 6. Check Night end / Victory / Defeat.
    if (this.hearthHp <= 0) {
      this.hearthHp = 0;
      this.phase = 'GAME_OVER';
      const last = this.breaches[this.breaches.length - 1];
      const cause = last
        ? `${ENEMY_SPECS[last.kind].name}${last.trail !== null ? ` on Trail ${last.trail}` : ''} broke the Hearth on Night ${this.day}.`
        : `The Hearth went out on Night ${this.day}.`;
      this.defenseSummary = cause;
      this.resultSummary = cause;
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
      if (!tile || tile.tileId !== 'lantern_post' || !tile.isSnuffed) continue;
      tile.isSnuffed = false;
      tile.hp = tile.maxHp;
      this.recomputeTrailNetwork(false);
      for (const e of this.enemies) {
        if (e.hp <= 0) continue;
        if (Math.hypot(e.pos.x - x, e.pos.y - y) <= TRAIL_FLARE_BLAST_RADIUS) {
          this.damageEnemy(e, TRAIL_FLARE_BLAST_DAMAGE);
          e.stunTimer = Math.max(e.stunTimer ?? 0, TRAIL_FLARE_BLAST_STUN);
        }
      }
      this.events.push({ type: 'LANTERN_RELIT', gridPos: { x, y } });
      this.events.push({ type: 'HEARTH_PULSE', radius: TRAIL_FLARE_BLAST_RADIUS, pos: { x, y } });
      this.events.push({ type: 'CAMERA_SHAKE', intensity: 0.22, duration: 0.25 });
    }
  }

  private updatePrismWires(dt: number): void {
    const prismKeys = new Set<string>();
    let arcConduitActive = false;
    for (const [key, sp] of this.structureSpecials.entries()) {
      const [x, y] = key.split(',').map(Number);
      const t = this.grid[y]?.[x];
      if (!t || t.tileId !== 'lantern_post' || !t.isConnectedToHearth || t.isSnuffed) continue;
      if (sp === 'prism_post') prismKeys.add(key);
      if (sp === 'arc_conduit' && t.isInLightLoop) arcConduitActive = true;
    }
    const useArc = arcConduitActive && this.loopCount > 0;
    if (prismKeys.size === 0 && !useArc) return;

    const loopEdgeIds = useArc ? getClosedLoopEdgeIds(this.tethers) : null;
    const arcDps = useArc
      ? TRAIL_ARC_CONDUIT_BASE_DPS + Math.min(this.loopCount, TRAIL_ARC_CONDUIT_MAX_LOOPS) * TRAIL_ARC_CONDUIT_PER_LOOP_DPS
      : 0;

    const maxDpsByEnemy = new Map<EnemyState, number>();
    for (const edge of this.tethers) {
      if (!edge.isLit) continue;
      const isPrismEdge = prismKeys.has(tileKey(edge.from.x, edge.from.y)) || prismKeys.has(tileKey(edge.to.x, edge.to.y));
      const isArcEdge = !!loopEdgeIds && loopEdgeIds.has(edge.id);
      if (!isPrismEdge && !isArcEdge) continue;
      const edgeDps = (isPrismEdge ? TRAIL_PRISM_WIRE_DPS : 0) + (isArcEdge ? arcDps : 0);
      for (const enemy of this.enemies) {
        if (enemy.hp <= 0 || enemy.isFlying) continue;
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
      this.damageEnemy(enemy, dps * dt);
    }
  }

  private getFireRateMultiplier(pos: GridPos): number {
    const tile = this.grid[pos.y][pos.x];
    let mult = 1.0;
    if (tile.isInLightLoop) mult += TRAIL_LOOP_FIRE_RATE_BONUS;
    if (this.hasRelic('overgrowth') && this.isAdjacentToPatch8(pos)) {
      mult += TRAIL_OVERGROWTH_FIRE_RATE_BONUS;
    }
    for (const [key, sp] of this.structureSpecials.entries()) {
      if (sp !== 'bell_post') continue;
      const [bx, by] = key.split(',').map(Number);
      const bt = this.grid[by]?.[bx];
      if (!bt || bt.tileId !== 'lantern_post' || !bt.isConnectedToHearth || bt.isSnuffed) continue;
      if (Math.hypot(pos.x - bx, pos.y - by) <= TRAIL_BELL_POST_RANGE + ENEMY_RADIUS_EPS) {
        mult += TRAIL_BELL_POST_FIRE_RATE_BONUS;
      }
    }
    if (tile.tileId === 'bee_hive' && this.hasRelic('royal_jelly')) {
      const steps = Math.min(
        TRAIL_ROYAL_JELLY_MAX_STEPS,
        Math.floor(this.berries / TRAIL_ROYAL_JELLY_BERRY_STEP),
      );
      mult += steps * TRAIL_ROYAL_JELLY_RATE_PER_STEP;
    }
    if (this.landmarks.some((lm) => lm.landmarkId === 'old_apiary' && lm.isLit)) {
      mult += 0.15;
    }
    return mult;
  }

  private getDamageMultiplier(): number {
    let mult = 1.0;
    if (this.landmarks.some((lm) => lm.landmarkId === 'old_apiary' && lm.isLit)) {
      mult += 0.2;
    }
    return mult;
  }

  private getLoopResonanceExtraShots(tile: TileNode): number {
    if (!tile.isInLightLoop || !this.hasRelic('loop_resonance')) return 0;
    return Math.min(
      TRAIL_LOOP_RESONANCE_MAX_BONUS,
      Math.floor(this.loopCount / TRAIL_LOOP_RESONANCE_LOOPS_PER_SHOT),
    );
  }

  private countSafeLitPatches(): number {
    let count = 0;
    for (let y = 0; y < GRID_SIZE; y++) {
      for (let x = 0; x < GRID_SIZE; x++) {
        const t = this.grid[y][x];
        if (t.tileId === 'berry_patch' && t.isConnectedToHearth && !t.wasDamagedThisNight) {
          count++;
        }
      }
    }
    return count;
  }

  private updateDefenses(dt: number): void {
    const dmgMult = this.getDamageMultiplier();

    for (let y = 0; y < GRID_SIZE; y++) {
      for (let x = 0; x < GRID_SIZE; x++) {
        const tile = this.grid[y][x];
        if (!tile.isConnectedToHearth || tile.isSnuffed) continue;
        const key = tileKey(x, y);
        const sp = this.structureSpecials.get(key);

        if (tile.fireCooldown > 0) tile.fireCooldown -= dt;
        if (tile.fireCooldown > 0) continue;

        if (tile.tileId === 'squirrel_belfry') {
          const onHighGround = tile.elevation >= HIGH_GROUND_ELEVATION;
          const pos = { x, y };
          const range = getTrailTowerRange(tile.elevation, this.keeperId);
          const crowFirst = !!this.priorityTower && sameTile(pos, this.priorityTower);
          const target = this.pickTarget(pos, range, crowFirst) ?? this.pickTarget(pos, range, !crowFirst);
          if (!target) continue;
          this.lastCovered.set(target.id, { x: target.pos.x, y: target.pos.y });

          let dmg = BELFRY_DAMAGE_VALUE * dmgMult;
          if (onHighGround) {
            dmg *= this.keeperId === 'squirrel' ? TRAIL_SQUIRREL_HG_DMG_MULT : 1.15;
          }
          const isDouble = sp === 'lookout' && (onHighGround || this.isAdjacentToTrailCorner8({ x, y }));
          const shots = (isDouble ? 2 : 1) + this.getLoopResonanceExtraShots(tile);
          const shotDmg = isDouble ? dmg * TRAIL_LOOKOUT_SHOT_MULT : dmg;
          for (let s = 0; s < shots; s++) {
            this.fireAcorn({ x, y }, target, shotDmg);
          }
          tile.fireCooldown = BELFRY_FIRE_INTERVAL / this.getFireRateMultiplier({ x, y });
        } else if (tile.tileId === 'bee_hive') {
          const nearPatch = this.isAdjacentToPatch8({ x, y });
          const isBriar = sp === 'briar_hive';

          // Prioritize flying Crows; fall back to chipping ground raiders so Beehives are never dead early.
          const crowTarget = this.pickTarget({ x, y }, BEE_HIVE_RANGE, true);
          const target = crowTarget ?? this.pickTarget({ x, y }, BEE_HIVE_RANGE, false);
          if (!target) continue;
          this.lastCovered.set(target.id, { x: target.pos.x, y: target.pos.y });

          const groundMult = isBriar ? 1.5 : TRAIL_BEEHIVE_GROUND_MULT;
          const baseDmg =
            BEE_HIVE_DAMAGE *
            dmgMult *
            (target.isFlying ? BEE_HIVE_CROW_MULT : groundMult);
          const shots = (nearPatch ? 2 : 1) + this.getLoopResonanceExtraShots(tile);
          for (let s = 0; s < shots; s++) {
            this.damageEnemy(target, baseDmg, 'bee');
            if (isBriar) {
              target.slowFactor = Math.min(target.slowFactor, TRAIL_BRIAR_HIVE_SPEED_MULT);
              target.slowTimer = Math.max(target.slowTimer, 2.0);
            }
            this.events.push({
              type: 'APIARY_STING',
              from: { x, y },
              to: { x: target.pos.x, y: target.pos.y },
              kind: isBriar ? 'briar' : 'bee',
            });
          }
          tile.fireCooldown = BEE_HIVE_INTERVAL / this.getFireRateMultiplier({ x, y });
        } else if (tile.tileId === 'lantern_post' && sp === 'watchfire') {
          const target = this.pickTarget({ x, y }, TRAIL_WATCHFIRE_RANGE, false);
          if (!target) continue;
          this.lastCovered.set(target.id, { x: target.pos.x, y: target.pos.y });
          this.damageEnemy(target, TRAIL_WATCHFIRE_DAMAGE * dmgMult);
          this.events.push({
            type: 'APIARY_STING',
            from: { x, y },
            to: { x: target.pos.x, y: target.pos.y },
            kind: 'ember',
          });
          tile.fireCooldown = TRAIL_WATCHFIRE_INTERVAL / this.getFireRateMultiplier({ x, y });
        } else if (tile.tileId === 'berry_patch' && sp === 'thorn_orchard' && !tile.wasDamagedThisNight) {
          const target =
            this.pickTarget({ x, y }, TRAIL_THORN_ORCHARD_RANGE, false) ??
            this.pickTarget({ x, y }, TRAIL_THORN_ORCHARD_RANGE, true);
          if (!target) continue;
          this.lastCovered.set(target.id, { x: target.pos.x, y: target.pos.y });
          const safePatches = Math.min(this.countSafeLitPatches(), TRAIL_THORN_ORCHARD_MAX_PATCHES);
          const thornDmg =
            (TRAIL_THORN_ORCHARD_BASE_DAMAGE + safePatches * TRAIL_THORN_ORCHARD_PER_PATCH_DAMAGE) * dmgMult;
          this.damageEnemy(target, thornDmg);
          this.events.push({
            type: 'APIARY_STING',
            from: { x, y },
            to: { x: target.pos.x, y: target.pos.y },
            kind: 'briar',
          });
          tile.fireCooldown = TRAIL_THORN_ORCHARD_INTERVAL / this.getFireRateMultiplier({ x, y });
        }
      }
    }

    // Lit Landmarks
    for (const lm of this.landmarks) {
      if (!lm.isLit) continue;
      if (lm.fireCooldown > 0) lm.fireCooldown -= dt;
      if (lm.landmarkId === 'ancient_hollow_oak' && lm.fireCooldown <= 0) {
        const target = this.pickTarget(lm.gridPos, OAK_RANGE, false);
        if (target) {
          this.fireAcorn(lm.gridPos, target, BELFRY_DAMAGE_VALUE * dmgMult);
          lm.fireCooldown = OAK_FIRE_INTERVAL;
        }
      } else if (lm.landmarkId === 'sunken_bell_shrine' && lm.fireCooldown <= 0) {
        const hits = this.enemies.filter(
          (e) => e.hp > 0 && Math.hypot(e.pos.x - lm.gridPos.x, e.pos.y - lm.gridPos.y) <= SHRINE_STUN_RADIUS,
        );
        if (hits.length > 0) {
          for (const e of hits) {
            this.damageEnemy(e, SHRINE_DAMAGE);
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
      if (e.hp <= 0 || e.isRetreating) continue;
      if (e.isFlying !== flying) continue;
      if (!this.isEnemyLit(e)) continue;
      const d = gridDist(from, e.pos);
      if (d < bestDist && isWithinTrailTowerRange(from, e.pos, range)) {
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
    const sp = this.trailSpecials.get(tileKey(gx, gy));
    if (sp === 'bramble_gate' || sp === 'barricade') return true;
    if (this.hasRelic('winding_curse')) {
      const thId = this.enemyTrailheadMap.get(enemy.id);
      const th = thId ? this.trailheads.find((t) => t.id === thId) : undefined;
      if (th && th.corners > 0) return true;
    }
    return false;
  }

  private fireAcorn(from: GridPos, target: EnemyState, damage: number, bounced = false): void {
    this.projectiles.push({
      id: this.nextUid('proj'),
      kind: 'acorn',
      from: { x: from.x, y: from.y },
      to: { x: target.pos.x, y: target.pos.y },
      progress: 0,
      duration: bounced ? 0.18 : 0.28,
      arcHeight: bounced ? 0.35 : 0.55,
      damage,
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
      if (d > TRAIL_RICOCHET_RANGE + TRAIL_TARGET_RANGE_EPS) continue;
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
          const wasSlowed = !p.bounced && this.hasRelic('ricochet_acorns') && this.isEnemySlowed(target);
          this.damageEnemy(target, p.damage);
          if (wasSlowed) {
            const bounce = this.findRicochetTarget(target);
            if (bounce) {
              this.fireAcorn(target.pos, bounce, p.damage * TRAIL_RICOCHET_DAMAGE_MULT, true);
            }
          }
        }
        this.events.push({ type: 'PROJECTILE_HIT', pos: { ...p.to }, isVolley: p.kind === 'volley_acorn' });
        this.projectiles.splice(i, 1);
      }
    }
  }

  private damageEnemy(enemy: EnemyState, amount: number, source?: 'bee'): void {
    if (enemy.hp <= 0 || amount <= 0) return;
    enemy.hp -= amount;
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
        const trailLabel = this.bossTrailTonight !== null ? ` on Trail ${this.bossTrailTonight + 1}` : '';
        this.bossOutcome = `${ENEMY_SPECS[enemy.kind].name} stopped${trailLabel}.`;
      }
      if (enemy.isFlying) {
        this.crowsKilledTonight++;
        if (source === 'bee') this.crowsKilledByBeesTonight++;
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
        if (t.tileId !== 'lantern_post' || t.isSnuffed) continue;
        const d = Math.hypot(enemy.pos.x - x, enemy.pos.y - y);
        if (d <= bestDist) {
          bestDist = d;
          best = { x, y };
        }
      }
    }
    return best;
  }

  private snuffLanternAt(pos: GridPos): void {
    const tile = this.grid[pos.y][pos.x];
    if (tile.tileId !== 'lantern_post' || tile.isSnuffed) return;
    tile.isSnuffed = true;
    tile.hp = 0;
    tile.wasDamagedThisNight = true;
    this.lanternsSnuffedTonight++;
    this.lostLanterns.push({ ...pos });
    this.stats.lanternsSnuffed++;
    this.events.push({ type: 'LANTERN_SNUFFED', gridPos: { ...pos } });
    this.events.push({ type: 'CAMERA_SHAKE', intensity: 0.2, duration: 0.25 });

    const key = tileKey(pos.x, pos.y);
    if (this.structureSpecials.get(key) === 'flare_post' && !this.flareRelightUsed.has(key)) {
      this.flareRelightUsed.add(key);
      this.flarePendingRelights.set(key, TRAIL_FLARE_RELIGHT_DELAY);
    }

    // Badger Iron Wick & Short Wick relic: burst dmg + stun nearby enemies on snuff.
    const shortWick = this.hasRelic('short_wick');
    if (shortWick || this.keeperId === 'badger') {
      const radius = shortWick ? TRAIL_SHORT_WICK_RADIUS : TRAIL_BADGER_SNUFF_RADIUS;
      const dmg =
        (shortWick ? TRAIL_SHORT_WICK_DAMAGE : 0) +
        (this.keeperId === 'badger' ? TRAIL_BADGER_SNUFF_DAMAGE : 0);
      const stun = Math.max(
        shortWick ? TRAIL_SHORT_WICK_STUN : 0,
        this.keeperId === 'badger' ? TRAIL_BADGER_SNUFF_STUN : 0,
      );
      for (const e of this.enemies) {
        if (e.hp <= 0) continue;
        if (Math.hypot(e.pos.x - pos.x, e.pos.y - pos.y) <= radius) {
          this.damageEnemy(e, dmg);
          e.stunTimer = Math.max(e.stunTimer ?? 0, stun);
        }
      }
      this.events.push({ type: 'HEARTH_PULSE', radius, pos: { ...pos } });
    }

    this.recomputeTrailNetwork(false);
  }

  private updateEnemies(dt: number): void {
    const bridgeSplashActive = this.keeperId === 'otter' || this.hasRelic('river_song');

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

      // Ground raiders: check trail special tiles & bridges beneath feet.
      const heavyRain = this.getNightModifier() === 'heavy_rain';
      let speedMult = e.slowFactor;
      if (!e.isFlying) {
        const gx = Math.max(0, Math.min(GRID_SIZE - 1, Math.round(e.pos.x)));
        const gy = Math.max(0, Math.min(GRID_SIZE - 1, Math.round(e.pos.y)));
        const tile = this.grid[gy][gx];
        const key = tileKey(gx, gy);
        const sp = this.trailSpecials.get(key);

        if (tile.tileId === 'bridge') {
          speedMult = Math.min(speedMult, heavyRain ? TRAIL_HEAVY_RAIN_BRIDGE_MULT : TRAIL_BRIDGE_SPEED_MULT);
          if (bridgeSplashActive) {
            this.lastCovered.set(e.id, { x: e.pos.x, y: e.pos.y });
            this.damageEnemy(e, TRAIL_RIVER_SPLASH_DPS * dt);
            const lastSplash = this.lastSplashAt.get(key) ?? -10;
            if (this.simTime - lastSplash >= 0.35) {
              this.lastSplashAt.set(key, this.simTime);
              this.events.push({ type: 'RIVER_SPLASH', pos: { x: e.pos.x, y: e.pos.y } });
            }
            if (e.hp <= 0) {
              this.enemies.splice(i, 1);
              continue;
            }
          }
          if (this.hasRelic('tidebreaker')) {
            const lastTb = this.lastTidebreakerAt.get(key) ?? -10;
            if (this.nightElapsed - lastTb >= TRAIL_TIDEBREAKER_COOLDOWN) {
              let triggered = false;
              for (const other of this.enemies) {
                if (other.hp <= 0 || other.isFlying) continue;
                const ox = Math.max(0, Math.min(GRID_SIZE - 1, Math.round(other.pos.x)));
                const oy = Math.max(0, Math.min(GRID_SIZE - 1, Math.round(other.pos.y)));
                if (ox === gx && oy === gy) continue;
                if (this.grid[oy][ox].tileId === 'bridge') {
                  triggered = true;
                  this.lastCovered.set(other.id, { x: other.pos.x, y: other.pos.y });
                  this.damageEnemy(other, TRAIL_TIDEBREAKER_DAMAGE);
                  this.events.push({ type: 'RIVER_SPLASH', pos: { x: other.pos.x, y: other.pos.y } });
                }
              }
              if (triggered) this.lastTidebreakerAt.set(key, this.nightElapsed);
            }
          }
        }
        if (sp === 'bramble_gate') {
          speedMult = Math.min(speedMult, TRAIL_BRAMBLE_GATE_SPEED_MULT);
          this.triggerOncePerTile(e, key, TRAIL_BRAMBLE_GATE_DAMAGE);
        } else if (sp === 'barricade') {
          speedMult = Math.min(speedMult, TRAIL_BARRICADE_SPEED_MULT);
          this.triggerOncePerTile(e, key, TRAIL_BARRICADE_DAMAGE);
        } else if (sp === 'switchback_post') {
          const thId = this.enemyTrailheadMap.get(e.id);
          const th = thId ? this.trailheads.find((t) => t.id === thId) : undefined;
          const corners = Math.min(th?.corners ?? 0, TRAIL_SWITCHBACK_MAX_CORNERS);
          const snapDmg = TRAIL_SWITCHBACK_BASE_DAMAGE + corners * TRAIL_SWITCHBACK_PER_CORNER_DAMAGE;
          if (this.triggerOncePerTile(e, key, snapDmg)) {
            e.stunTimer = Math.max(e.stunTimer ?? 0, TRAIL_SWITCHBACK_STUN);
          }
        } else if (heavyRain && tile.tileId === 'cobble_path') {
          speedMult *= TRAIL_HEAVY_RAIN_DRY_MULT;
        }
        if (e.hp <= 0) {
          this.enemies.splice(i, 1);
          continue;
        }

        // Winding Curse relic: each 90° corner on this enemy's trail slows by +5% (max 40%).
        if (this.hasRelic('winding_curse')) {
          const thId = this.enemyTrailheadMap.get(e.id);
          const th = thId ? this.trailheads.find((t) => t.id === thId) : undefined;
          if (th && th.corners > 0) {
            const slowPct = Math.min(TRAIL_WINDING_MAX_SLOW, th.corners * TRAIL_WINDING_CORNER_SLOW);
            speedMult = Math.min(speedMult, 1 - slowPct);
          }
        }

        // Prevent stacked slows from stalling waves to a crawl (bosses keep higher momentum).
        const speedFloor =
          e.kind === 'stoat_boss' || e.kind === 'briarback_boss'
            ? TRAIL_BOSS_MIN_SPEED_MULT
            : TRAIL_MIN_SPEED_MULT;
        speedMult = Math.max(speedFloor, speedMult);

        // Stoat & Lantern Thief pause to snuff nearby lit lanterns!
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
                this.snuffLanternAt(targetLantern);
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
        if (e.isFlying && e.targetTile && !sameTile(e.targetTile, this.hearthPos)) {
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
        // Damage Hearth!
        const hDmg = ENEMY_SPECS[e.kind].hearthDamage;
        const thId = this.enemyTrailheadMap.get(e.id);
        const thIdx = thId ? this.trailheads.findIndex((t) => t.id === thId) : -1;
        const trailNumber = thIdx >= 0 ? thIdx + 1 : null;
        this.hearthHp = Math.max(0, this.hearthHp - hDmg);
        this.hearthDamageTonight += hDmg;
        this.breaches.push({
          kind: e.kind,
          trail: trailNumber,
          damage: hDmg,
          path: e.path.map((p) => ({ ...p })),
          lastCovered: this.lastCovered.get(e.id) ?? null,
        });
        if (e.isBoss) {
          this.bossOutcome = `${ENEMY_SPECS[e.kind].name} reached the Hearth${trailNumber !== null ? ` on Trail ${trailNumber}` : ''}.`;
        }
        this.events.push({
          type: 'HEARTH_DAMAGED',
          hp: this.hearthHp,
          maxHp: this.hearthMaxHp,
          pos: { ...this.hearthPos },
        });
        this.events.push({ type: 'CAMERA_SHAKE', intensity: 0.3, duration: 0.25 });
        this.enemies.splice(i, 1);
        continue;
      }

      const dx = wp.x - e.pos.x;
      const dy = wp.y - e.pos.y;
      const dist = Math.hypot(dx, dy);
      const stepDist = e.moveSpeed * speedMult * dt;
      if (dist > 1e-4) {
        e.facingAngle = Math.atan2(dx, dy);
      }
      if (dist <= stepDist) {
        e.pos.x = wp.x;
        e.pos.y = wp.y;
        e.pathIndex++;
      } else {
        e.pos.x += (dx / dist) * stepDist;
        e.pos.y += (dy / dist) * stepDist;
      }
    }
  }

  private triggerOncePerTile(enemy: EnemyState, key: string, damage: number): boolean {
    let set = this.enemySteppedTrails.get(enemy.id);
    if (!set) {
      set = new Set();
      this.enemySteppedTrails.set(enemy.id, set);
    }
    if (set.has(key)) return false;
    set.add(key);
    this.damageEnemy(enemy, damage);
    return true;
  }

  computeIncomeBreakdown(): Omit<TrailDawnReport, 'dayCompleted' | 'lanternsSnuffed' | 'bridgesBuilt' | 'loopsClosed' | 'landmarksLit' | 'crowTitheBonus'> {
    let patchCount = 0;
    let patchYield = 0;
    let creekBonus = 0;
    let loopBonus = 0;
    let millwheelBonus = 0;
    let newMoonBonus = 0;
    let patchesRaided = 0;
    let patchesUnlit = 0;
    let patchesPaid = 0;

    const bridges = this.getTrailBridgeCount();
    const newMoon = this.getNightModifier() === 'new_moon';

    for (let y = 0; y < GRID_SIZE; y++) {
      for (let x = 0; x < GRID_SIZE; x++) {
        const t = this.grid[y][x];
        if (t.tileId !== 'berry_patch') continue;
        patchCount++;
        if (t.wasDamagedThisNight) {
          patchesRaided++;
          continue;
        }
        if (!t.isConnectedToHearth) {
          patchesUnlit++;
          continue;
        }
        patchesPaid++;
        const patchSpecial = this.structureSpecials.get(tileKey(x, y));
        if (patchSpecial !== 'thorn_orchard') {
          patchYield += TRAIL_PATCH_BASE_YIELD;
        }
        if (this.isAdjacentToWater({ x, y })) {
          creekBonus += TRAIL_PATCH_CREEK_BONUS + (this.keeperId === 'otter' ? 1 : 0);
        }
        if (t.isInLightLoop) {
          loopBonus += TRAIL_LOOP_PATCH_BONUS;
        }
        if (patchSpecial === 'millwheel') {
          millwheelBonus += Math.min(bridges, TRAIL_MILLWHEEL_MAX_BONUS);
        }
        if (newMoon && Math.hypot(x - this.hearthPos.x, y - this.hearthPos.y) > HEARTH_LIGHT_RADIUS) {
          newMoonBonus += TRAIL_NEW_MOON_PATCH_BONUS;
        }
      }
    }

    if (this.hasRelic('golden_tether')) {
      loopBonus += Math.min(this.loopCount, TRAIL_GOLDEN_TETHER_MAX_LOOPS) * TRAIL_GOLDEN_TETHER_LOOP_BONUS;
    }

    const watermillBonus = this.landmarks.some(
      (lm) => lm.landmarkId === 'abandoned_watermill' && lm.isLit,
    )
      ? 2
      : 0;

    const damageByEnemyAndTrail = Array.from(
      this.breaches.reduce((map, breach) => {
        const key = `${breach.kind}:${breach.trail ?? 'air'}`;
        const prev = map.get(key);
        if (prev) {
          prev.damage += breach.damage;
          prev.count += 1;
        } else {
          map.set(key, { kind: breach.kind, trail: breach.trail, damage: breach.damage, count: 1 });
        }
        return map;
      }, new Map<string, { kind: EnemyKind; trail: number | null; damage: number; count: number }>()).values(),
    );

    const baseIncome = TRAIL_BASE_DAWN_INCOME;
    const totalEarned =
      baseIncome + patchYield + creekBonus + loopBonus + watermillBonus + millwheelBonus + newMoonBonus;

    return {
      baseIncome,
      patchCount,
      patchYield,
      creekBonus,
      loopBonus,
      watermillBonus,
      millwheelBonus,
      newMoonBonus,
      patchesRaided,
      patchesUnlit,
      patchesPaid,
      hearthDamage: this.hearthDamageTonight,
      damageByEnemyAndTrail,
      lanternsLost: this.lostLanterns.map((p) => ({ ...p })),
      patchesLost: this.raidedPatches.map((p) => ({ ...p })),
      totalEarned,
    };
  }

  private resolveDawn(): void {
    if (this.day >= TRAIL_MAX_DAYS) {
      this.phase = 'VICTORY';
      this.defenseSummary = this.bossOutcome || `Survived all ${TRAIL_MAX_DAYS} nights with ${this.hearthHp}/${this.hearthMaxHp} Hearth health.`;
      this.resultSummary = `Survived all ${TRAIL_MAX_DAYS} nights with ${this.hearthHp}/${this.hearthMaxHp} Hearth health.`;
      this.events.push({ type: 'GAME_VICTORY', path: 'hearthkeeper' });
      return;
    }

    this.clearSnuffedLanterns();
    const breakdown = this.computeIncomeBreakdown();
    const crowTitheBonus = this.hasRelic('crows_tithe') ? this.crowsKilledTonight : 0;
    const royalJellyBonus = this.hasRelic('royal_jelly')
      ? this.crowsKilledByBeesTonight * TRAIL_ROYAL_JELLY_CROW_BERRY
      : 0;
    const emberTitheBonus = this.hasRelic('ember_tithe')
      ? this.lanternsSnuffedTonight * TRAIL_EMBER_TITHE_PER_SNUFF
      : 0;
    const totalEarned = breakdown.totalEarned + crowTitheBonus + royalJellyBonus + emberTitheBonus;
    this.berries += totalEarned;

    const blackberryLit = this.landmarks.some(
      (lm) => lm.landmarkId === 'wild_blackberry_thicket' && lm.isLit,
    );
    let hearthHealed = 0;
    if (blackberryLit && this.day % 2 === 0 && this.hearthHp < this.hearthMaxHp) {
      this.hearthHp = Math.min(this.hearthMaxHp, this.hearthHp + 1);
      hearthHealed = 1;
    }

    const landmarksLit = this.landmarks.filter((lm) => lm.isLit).length;
    this.dawnReport = {
      dayCompleted: this.day,
      ...breakdown,
      crowTitheBonus,
      royalJellyBonus,
      emberTitheBonus,
      hearthHealed,
      totalEarned,
      lanternsSnuffed: this.lanternsSnuffedTonight,
      bridgesBuilt: this.getTrailBridgeCount(),
      loopsClosed: this.loopCount,
      landmarksLit,
    };

    if (breakdown.hearthDamage > 0) {
      const firstHit = breakdown.damageByEnemyAndTrail[0];
      this.defenseSummary = `Lost ${breakdown.hearthDamage} Hearth health${firstHit ? ` (${ENEMY_SPECS[firstHit.kind].name}${firstHit.trail !== null ? ` on Trail ${firstHit.trail}` : ''})` : ''}.`;
    } else if (this.lanternsSnuffedTonight > 0) {
      this.defenseSummary = `Hearth safe · ${this.lanternsSnuffedTonight} Lantern${this.lanternsSnuffedTonight === 1 ? '' : 's'} lost.`;
    } else {
      this.defenseSummary = `Hearth safe · Earned ${totalEarned} ${totalEarned === 1 ? 'berry' : 'berries'}.`;
    }

    // Clear per-night damage flags AFTER capturing report
    for (let y = 0; y < GRID_SIZE; y++) {
      for (let x = 0; x < GRID_SIZE; x++) {
        this.grid[y][x].wasDamagedThisNight = false;
      }
    }

    // Populate 3 draft choices on draft days [2, 4, 6, 8]
    if (TRAIL_DRAFT_DAYS.includes(this.day)) {
      this.draftChoices = this.rollDraftChoices();
    } else {
      this.draftChoices = [];
    }

    this.phase = 'DAWN_PHASE';
    this.events.push({ type: 'DAWN_CHIME', day: this.day });
  }

  private rollDraftChoices(): TrailDraftOption[] {
    const finalDraft = this.day >= TRAIL_MAX_DAYS - 1;
    const commons: TrailDraftOption[] = [];
    const rares: TrailDraftOption[] = [];
    const unownedRelics = TRAIL_RELIC_IDS.filter((id) => !this.relics.includes(id));
    for (const relicId of unownedRelics) {
      if (finalDraft && (relicId === 'golden_tether' || relicId === 'crows_tithe')) continue;
      if (relicId === 'river_song' && this.keeperId === 'otter') continue;
      const spec = TRAIL_RELIC_SPECS[relicId];
      const option: TrailDraftOption = {
        kind: 'relic',
        relicId,
        rarity: spec.rarity,
        name: spec.name,
        shortDesc: spec.shortDesc,
      };
      (spec.rarity === 'rare' ? rares : commons).push(option);
    }
    for (const specialId of TRAIL_SPECIAL_IDS) {
      if (finalDraft && specialId === 'millwheel') continue;
      const spec = TRAIL_SPECIAL_SPECS[specialId];
      const option: TrailDraftOption = {
        kind: 'card',
        specialId,
        rarity: spec.rarity,
        copies: 1,
        name: spec.name,
        shortDesc: spec.shortDesc,
        cardKind: spec.cardKind,
      };
      (spec.rarity === 'rare' ? rares : commons).push(option);
    }
    const shuffledCommons = this.shuffle(commons, this.draftRng);
    const shuffledRares = this.shuffle(rares, this.draftRng);
    const includeRare =
      shuffledRares.length > 0 &&
      (this.day === 4 || this.draftRng() < TRAIL_DRAFT_RARE_CHANCE);
    const picks: TrailDraftOption[] = [];
    if (includeRare) picks.push(shuffledRares.shift()!);
    while (picks.length < 3 && shuffledCommons.length > 0) {
      picks.push(shuffledCommons.shift()!);
    }
    while (picks.length < 3 && shuffledRares.length > 0) {
      picks.push(shuffledRares.shift()!);
    }
    return this.shuffle(picks, this.draftRng);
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
      for (let i = 0; i < choice.copies; i++) {
        this.pendingDraftedCards.push(this.makeCard(choice.cardKind, choice.specialId));
      }
    }

    this.draftChoices = [];
    return true;
  }

  skipDraft(): boolean {
    if (this.phase !== 'DAWN_PHASE') return false;
    if (this.draftChoices.length === 0) return false;
    this.berries += TRAIL_DRAFT_SKIP_BONUS;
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

  setKeeper(keeperId: TrailKeeperId): void {
    this.keeperId = keeperId;
  }

  startGame(seed?: number, keeperId?: TrailKeeperId): void {
    this.startNewRun(seed ?? this.seed, keeperId ?? this.keeperId);
  }

  restart(): void {
    this.startNewRun(this.seed, this.keeperId);
  }

  returnToTitle(): void {
    this.phase = 'TITLE';
    this.movingLanternFrom = null;
    this.hoverInfo = null;
    this.syncHandAndSelection();
  }

  cancelMoveLantern(): void {
    if (this.movingLanternFrom) {
      this.movingLanternFrom = null;
      this.updateHoverInfo();
    }
  }

  drainEvents(): SimEvent[] {
    if (this.events.length === 0) return [];
    const out = this.events;
    this.events = [];
    return out;
  }

  getLightSources(): LightSource[] {
    return computeLightSources(this.grid, this.squads, this.landmarks, this.getActiveLightMult());
  }

  getLoopBeneficiaries(grid = this.grid): GridPos[] {
    return grid.flat().filter((tile) => tile.isConnectedToHearth && tile.isInLightLoop &&
      (this.isTower(tile) || tile.tileId === 'berry_patch')).map((tile) => tile.gridPos);
  }

  getPreviewLinks(pos: GridPos, tileId: CardTileKind, _specialCardId?: unknown): TrailNetworkPreview {
    const empty: TrailNetworkPreview = { neighborPositions: [], wouldLightLandmarks: [] };
    const from = this.movingLanternFrom;
    const active = this.activeCard;
    const redraw = active?.kind === 'trail' ? this.getTrailPlacement(pos)?.removed : undefined;
    const oldSpecial = redraw ? this.trailSpecials.get(tileKey(redraw.x, redraw.y)) : undefined;
    const bridge = tileId === 'cobble_path' && (oldSpecial ?? active?.specialId) === 'lantern_bridge';
    if (!from && tileId !== 'lantern_post' && !bridge) return empty;
    if (!isInBounds(pos.x, pos.y)) return empty;
    if (from ? !this.canMoveLanternTo(from, pos) : active && !this.canPlaceTrailCard(pos, active).valid) return empty;

    const { grid, landmarks } = this.copyNetworkWithout(from ?? redraw);
    const tile = grid[pos.y][pos.x];
    tile.tileId = bridge ? 'cobble_path' : 'lantern_post';
    tile.trailSpecialId = bridge ? 'lantern_bridge' : undefined;
    tile.baseLightRadius = LANTERN_LIGHT_RADIUS;
    tile.isSnuffed = false;
    const preview = recomputeNetwork(grid, landmarks, [], this.simTime, this.getTetherRange(), 1, true);
    const neighbors = tile.tetheredNeighbors;
    const cycle = new Set<string>();
    // Follow existing links between each pair of neighbors, excluding the lantern being placed.
    const adjacency = (p: GridPos) => grid[p.y][p.x].tetheredNeighbors;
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
        cycle.add(tetherId(pos, start));
        cycle.add(tetherId(pos, end));
        let node = end;
        let prev = visited.get(tileKey(node.x, node.y));
        while (prev) {
          cycle.add(tetherId(node, prev));
          node = prev;
          prev = visited.get(tileKey(node.x, node.y));
        }
      }
    }
    const newlyLooped = (p: GridPos) => {
      const old = this.grid[p.y][p.x];
      return !old.isConnectedToHearth || !old.isInLightLoop;
    };
    return {
      neighborPositions: neighbors,
      wouldLightLandmarks: landmarks.filter((landmark, i) => landmark.isLit && !this.landmarks[i].isLit)
        .map((landmark) => landmark.name),
      loopEdges: preview.tethers.filter((edge) => cycle.has(edge.id)),
      loopBeneficiaries: this.getLoopBeneficiaries(grid).filter(newlyLooped),
      loopGround: grid.flat().filter((t) => t.isConnectedToHearth && t.isInLightLoop && t.tileId === 'empty' &&
        !t.landmarkId && !t.isCliff && t.terrain !== 'creek' && newlyLooped(t.gridPos)).map((t) => t.gridPos),
      darkenedPositions: grid.flat().filter((t) => !t.isConnectedToHearth &&
        this.grid[t.gridPos.y][t.gridPos.x].isConnectedToHearth).map((t) => t.gridPos),
      litPositions: grid.flat().filter((t) => t.isConnectedToHearth &&
        !this.grid[t.gridPos.y][t.gridPos.x].isConnectedToHearth).map((t) => t.gridPos),
    };
  }

  selectCard(_uid: string | null): void {
    // Trailcraft uses a strict queue; activeCard is always selected.
    this.syncHandAndSelection();
  }

  selectTile(pos: GridPos | null): void {
    this.selectedTilePos = pos;
  }

  selectSquad(_id: string | null): void {
    // No squads in Trailcraft.
  }

  handleTileLeftClick(pos: GridPos): boolean {
    if (this.phase !== 'DAY_PHASE' || !isInBounds(pos.x, pos.y)) return false;

    if (this.movingLanternFrom) {
      if (!sameTile(pos, this.movingLanternFrom)) return this.moveLantern(this.movingLanternFrom, pos);
      this.handleEscape();
      return true;
    }

    const tile = this.grid[pos.y][pos.x];
    if (this.towerMode === 'move') {
      if (this.movingTowerFrom) {
        if (!sameTile(pos, this.movingTowerFrom)) return this.moveTower(this.movingTowerFrom, pos);
        this.movingTowerFrom = null;
      } else {
        if (!this.isTower(tile)) return false;
        this.movingTowerFrom = { ...pos };
      }
      this.updateHoverInfo();
      return true;
    }
    if (this.towerMode === 'priority') {
      if (tile.tileId !== 'squirrel_belfry') return false;
      this.priorityTower = this.priorityTower && sameTile(this.priorityTower, pos) ? null : { ...pos };
      this.cancelPlanningModes();
      this.updateHoverInfo();
      return true;
    }
    if (this.redrawingTrail) return this.placeActiveCardAt(pos);
    if (this.activeCard && this.placeActiveCardAt(pos)) return true;
    if (this.freeLanternMovesLeft > 0 && tile.tileId === 'lantern_post') {
      this.cancelPlanningModes();
      this.movingLanternFrom = { ...pos };
      this.updateHoverInfo();
      return true;
    }
    this.selectTile(pos);
    return false;
  }

  handleTileRightClick(_pos: GridPos): boolean {
    const wasAiming = !!(this.movingLanternFrom || this.towerMode || this.redrawingTrail || this.selectedTrailIndex !== null);
    this.handleEscape();
    return wasAiming;
  }

  private cancelPlanningModes(): void {
    this.movingLanternFrom = null;
    this.movingTowerFrom = null;
    this.towerMode = null;
    this.redrawingTrail = false;
    this.selectedTrailIndex = null;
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
    if (!lm) return '';
    if (lm.landmarkId === 'abandoned_watermill') return '+2 berries at Dawn';
    if (lm.landmarkId === 'ancient_hollow_oak') return 'shoots acorns';
    if (lm.landmarkId === 'sunken_bell_shrine') return 'stuns raiders';
    if (lm.landmarkId === 'old_apiary') return 'towers +20% damage, 15% faster';
    if (lm.landmarkId === 'wild_blackberry_thicket') return '+1 Hearth health on even Dawns';
    return '';
  }

  private updateHoverInfo(): void {
    const pos = this.hoveredTile;
    if (!pos || !isInBounds(pos.x, pos.y) || this.phase !== 'DAY_PHASE') {
      this.hoverInfo = null;
      return;
    }

    const tile = this.grid[pos.y][pos.x];
    const hints: string[] = [];

    if (this.movingLanternFrom) {
      const valid = this.canMoveLanternTo(this.movingLanternFrom, pos);
      this.hoverInfo = {
        pos: { ...pos },
        valid,
        reason: valid ? undefined : 'Pick an empty spot in reach of light',
        hints: valid ? ['Move Lantern (free)'] : [],
        isLanternMove: valid,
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
      } else if (this.freeLanternMovesLeft > 0 && tile.tileId === 'lantern_post' && !tile.isSnuffed) {
        hints.push('Click to move this Lantern (free)');
      } else if (tile.tileId === 'squirrel_belfry' || tile.tileId === 'bee_hive') {
        const range = getTrailTowerRange(tile.elevation, this.keeperId);
        hints.push(`${tile.tileId === 'bee_hive' ? 'Beehive' : 'Acorn Tower'} · Range ${range.toFixed(1)}${tile.isInLightLoop ? ' · Loop bonus' : ''}`);
      } else if (tile.tileId === 'berry_patch') {
        hints.push(`Berry Patch${tile.isConnectedToHearth ? '' : ' (unlit)'}${tile.isInLightLoop ? ' · Loop bonus' : ''}`);
      }
      this.hoverInfo = { pos: { ...pos }, valid: false, hints };
      return;
    }

    const check = this.canPlaceTrailCard(pos, active);
    if (check.valid) {
      if (active.kind === 'trail') {
        const thIdx = this.trailheads.findIndex(
          (th) => Math.abs(th.tiles[0].x - pos.x) + Math.abs(th.tiles[0].y - pos.y) === 1,
        );
        if (thIdx >= 0) {
          const th = this.trailheads[thIdx];
          if (!th.active && this.day < th.activatesOnDay) {
            hints.push(`Trail ${thIdx + 1} (opens Day ${th.activatesOnDay})`);
          } else {
            hints.push(`Extends Trail ${thIdx + 1}`);
          }
          if (th.tiles.length >= 2) {
            const a = th.tiles[1];
            const b = th.tiles[0];
            if (b.x - a.x !== pos.x - b.x || b.y - a.y !== pos.y - b.y) {
              hints.push(this.hasRelic('winding_curse') ? `+1 corner (slows raiders ${Math.round(TRAIL_WINDING_CORNER_SLOW * 100)}%)` : '+1 corner');
            }
          }
        } else if (this.allTrailheadsSealed()) {
          const branch = this.findBranchSource(pos, this.selectedTrailIndex);
          if (branch) {
            const th = this.trailheads[branch.trailIndex];
            hints.push('All trail tips blocked. Starts a new branch');
            if (!th.active && this.day < th.activatesOnDay) {
              hints.push(`Opens Day ${th.activatesOnDay}`);
            }
          }
        }
      }
      if (check.willAutoBridge) hints.push(`Builds Bridge (slows raiders ${Math.round((1 - TRAIL_BRIDGE_SPEED_MULT) * 100)}%)`);
      if (active.kind === 'patch') {
        if (this.isAdjacentToWater(pos)) {
          const bonus = TRAIL_PATCH_CREEK_BONUS + (this.keeperId === 'otter' ? 1 : 0);
          const source = this.keeperId === 'otter' ? 'creek + Otter' : 'creek';
          hints.push(`+${bonus} extra ${bonus === 1 ? 'berry' : 'berries'} (${source})`);
        }
        if (tile.isInLightLoop) {
          hints.push(`+${TRAIL_LOOP_PATCH_BONUS} extra berry (Light Loop)`);
        }
      } else if (active.kind === 'hive') {
        if (this.isAdjacentToPatch8(pos)) hints.push('Next to Patch: stings twice');
      } else if (active.kind === 'acorn') {
        if (tile.elevation >= HIGH_GROUND_ELEVATION) {
          hints.push(`High ground: range ${getTrailTowerRange(tile.elevation, this.keeperId).toFixed(1)}`);
        }
        if (active.specialId === 'lookout' && this.isAdjacentToTrailCorner8(pos)) {
          hints.push('Next to corner: shoots twice');
        }
      } else if (active.kind === 'lantern') {
        const preview = this.getPreviewLinks(pos, 'lantern_post');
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
                ? `Closes a Light Loop (${beneficiaries} boosted)`
                : `Closes ${newLoops} Light Loops (${beneficiaries} boosted)`,
            );
          } else {
            hints.push('Closes a Light Loop (no towers or Patches inside yet)');
          }
        }
        if (active.specialId === 'bell_post') {
          let nearbyTowers = 0;
          for (let ty = 0; ty < GRID_SIZE; ty++) {
            for (let tx = 0; tx < GRID_SIZE; tx++) {
              const tt = this.grid[ty][tx];
              if (
                (tt.tileId === 'squirrel_belfry' || tt.tileId === 'bee_hive') &&
                Math.hypot(tx - pos.x, ty - pos.y) <= TRAIL_BELL_POST_RANGE + ENEMY_RADIUS_EPS
              ) {
                nearbyTowers++;
              }
            }
          }
          if (nearbyTowers > 0) {
            hints.push(`${nearbyTowers} ${nearbyTowers === 1 ? 'tower shoots' : 'towers shoot'} ${Math.round(TRAIL_BELL_POST_FIRE_RATE_BONUS * 100)}% faster`);
          }
        }
      }
    }

    const blockedTips: GridPos[] = [];
    let exits: GridPos[] | undefined;
    if (check.valid && active.kind === 'trail') {
      const placement = this.getTrailPlacement(pos);
      if (placement) {
        exits = this.getValidHeadExtensions(pos, placement.removed).filter((p) => !sameTile(p, pos));
      }
    } else if (check.valid && active.kind !== 'trail') {
      for (const th of this.trailheads) {
        const before = this.getValidHeadExtensions(th.tiles[0]);
        if (before.length === 1 && sameTile(before[0], pos)) {
          blockedTips.push({ ...th.tiles[0] });
        }
      }
      if (blockedTips.length > 0) hints.push('Blocks the last spot to extend this trail');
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
    };
  }

  getTrailSnapshot(): TrailSnapshot {
    const active = this.activeCard;
    const totalTrailLength = this.trailheads.reduce((acc, th) => acc + th.tiles.length, 0);
    const est = this.computeIncomeBreakdown();
    const unplaceable = this.isActiveCardUnplaceable();

    return {
      phase: this.phase,
      day: this.day,
      maxDays: TRAIL_MAX_DAYS,
      seed: this.seed,
      mapArchetype: this.mapArchetype,
      keeperId: this.keeperId,
      hearthHp: this.hearthHp,
      hearthMaxHp: this.hearthMaxHp,
      berries: this.berries,
      estimatedIncome: est.totalEarned,
      skipCost: unplaceable ? 0 : getTrailSkipCost(this.skipsToday),
      pocketCost: TRAIL_POCKET_COST,
      buyTileCost: getTrailBuyCardCost(this.buysToday),
      canBuyCard: this.hasPlaceableDeckCard(),
      buyCard: this.getNextBuyCard(),
      canTrade: this.canTradeActiveCard(),
      tradeCard: this.getTradeCandidate()?.card ?? null,
      draftSkipBonus: TRAIL_DRAFT_SKIP_BONUS,
      activeCard: active,
      nextCard: this.nextCard,
      upcomingCards: this.dayQueue.slice(1).map((c) => ({ ...c })),
      queueRemaining: this.dayQueue.length,
      queueTotal: this.queueTotal,
      pocketCard: this.pocketCard,
      deckCount: this.deck.length,
      discardCount: this.discard.length,
      activeCardUnplaceable: unplaceable,
      freeLanternMovesLeft: this.freeLanternMovesLeft,
      movingLanternFrom: this.movingLanternFrom ? { ...this.movingLanternFrom } : null,
      selectedTrailIndex: this.selectedTrailIndex,
      redrawingTrail: this.redrawingTrail,
      redrawTrailIndices: this.getRedrawTrailIndices(),
      towerMode: this.towerMode,
      movingTowerFrom: this.movingTowerFrom ? { ...this.movingTowerFrom } : null,
      priorityTower: this.priorityTower ? { ...this.priorityTower } : null,
      canMoveTower: this.canMoveTower(),
      towerMoveCost: TRAIL_TOWER_MOVE_COST,
      hasTowers: this.grid.some((row) => row.some((tile) => this.isTower(tile))),
      trailheads: this.trailheads.map((th) => ({
        ...th,
        tiles: th.tiles.map((p) => ({ ...p })),
      })),
      totalTrailLength,
      bridgeCount: this.getTrailBridgeCount(),
      loopCount: this.loopCount,
      loopBeneficiaries: this.getLoopBeneficiaries().length,
      snuffedLanternCount: this.getSnuffedLanternCount(),
      relics: [...this.relics],
      nightModifier: this.getNightModifier(),
      nextNightModifier: this.getNightModifier(this.day + 1),
      draftChoices: [...this.draftChoices],
      dawnReport: this.dawnReport ? { ...this.dawnReport } : null,
      defenseSummary: this.defenseSummary,
      bossTrail: this.getBossTrailIndex(),
      bossOutcome: this.bossOutcome,
      nextNightTitle: this.getWaveComposition(Math.min(TRAIL_MAX_DAYS, this.day + 1)).title,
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
      maxDays: TRAIL_MAX_DAYS,
      hearthHp: this.hearthHp,
      hearthMaxHp: this.hearthMaxHp,
      berries: this.berries,
      startingBerries: TRAIL_STARTING_BERRIES,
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
      brokenTileCount: this.getSnuffedLanternCount(),
      selectedSquadId: null,
      armedAbilitySquadId: null,
      charterId: 'hearthwardens',
      victoryPath: this.phase === 'VICTORY' ? 'hearthkeeper' : null,
      illuminationStreak: 0,
      illuminationGoal: 3,
      harvestWinMode: 'off',
      harvestStreak: 0,
      harvestDawnThreshold: 99,
      harvestDawnStreakGoal: 3,
      hearthPos: { ...this.hearthPos },
      harvestOffered: 0,
      harvestGoal: 90,
      feastOfferingStep: 15,
      allLandmarksLit: this.landmarks.every((lm) => lm.isLit),
      squads: [],
      enemiesRemaining: this.getRemainingThreats(),
      enemiesTotal: this.enemiesTotal,
      wavePlan: this.wavePlan,
      landmarks: this.landmarks,
      tethersLitCount: this.tethers.filter((t) => t.isLit).length,
      snuffedLanternCount: this.getSnuffedLanternCount(),
      timeScale: this.timeScale,
      speedPreference: this.speedPreference,
      isPaused: this.isPaused,
      isSlowMo: false,
      hoveredTile: this.hoveredTile,
      hoveredTileInfo: hTile
        ? {
            tileId: hTile.tileId,
            terrain: hTile.terrain,
            isConnected: hTile.isConnectedToHearth,
            isSnuffed: hTile.isSnuffed,
            hp: hTile.hp,
            maxHp: hTile.maxHp,
            isCliff: hTile.isCliff,
            isHighGround: hTile.elevation >= HIGH_GROUND_ELEVATION,
            canPlaceSelectedCard: hInfo?.valid ?? false,
            placeReason: hInfo?.reason,
            willAutoBridge:
              active?.kind === 'trail' && hTile.terrain === 'creek' && (hInfo?.valid ?? false),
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
        watchfire_post: 0,
        riverside_patch: 0,
        bramble_patch: 0,
        lookout_belfry: 0,
        briar_hive: 0,
        prism_post: 0,
      },
      unlockedSpecialCards: [],
      seasonTheme: 'autumn',
      mapArchetype: this.mapArchetype,
      seed: this.seed,
      endlessMode: false,
      discoveredIds: [],
      rerollCost: getTrailSkipCost(this.skipsToday),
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
