import {
  BEE_HIVE_CROW_MULT,
  BEE_HIVE_DAMAGE,
  BEE_HIVE_INTERVAL,
  BEE_HIVE_LIGHT_RADIUS,
  BEE_HIVE_RANGE,
  BELFRY_DAMAGE_VALUE,
  BELFRY_LIGHT_RADIUS,
  BELFRY_RANGE,
  CARDINAL_DIRS,
  COMBAT_STEP_SECONDS,
  ENEMY_SPECS,
  GRID_SIZE,
  HEARTH_LIGHT_RADIUS,
  HIGH_GROUND_ELEVATION,
  HIGH_GROUND_SQUIRREL_DAMAGE_MULT,
  HIGH_GROUND_SQUIRREL_RANGE_BONUS,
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
  isPointLit,
  isTileLitByPosition,
  previewPlacementLinks,
  recomputeNetwork,
} from './network';
import {
  TRAIL_BADGER_LANTERN_HP_MULT,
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
  TRAIL_DRAFT_SKIP_BONUS,
  TRAIL_ENEMY_HP_MULT,
  TRAIL_ENEMY_SPEED_MULT,
  TRAIL_FOG_LIGHT_MULT,
  TRAIL_GOLDEN_TETHER_LOOP_BONUS,
  TRAIL_GOLDEN_TETHER_MAX_LOOPS,
  TRAIL_HARE_TETHER_RANGE,
  TRAIL_HEAVY_RAIN_BRIDGE_MULT,
  TRAIL_HEAVY_RAIN_DRY_MULT,
  TRAIL_HUNTERS_EXTRA_STOATS,
  TRAIL_LOOP_FIRE_RATE_BONUS,
  TRAIL_LOOP_PATCH_BONUS,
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
  TRAIL_PATCH_RICH_SOIL_BONUS,
  TRAIL_POCKET_COST,
  TRAIL_PRISM_WIRE_DPS,
  TRAIL_RELIC_IDS,
  TRAIL_RELIC_SPECS,
  TRAIL_RIVER_SPLASH_DPS,
  TRAIL_SHORT_WICK_DAMAGE,
  TRAIL_SHORT_WICK_RADIUS,
  TRAIL_SHORT_WICK_STUN,
  TRAIL_SPECIAL_IDS,
  TRAIL_SPECIAL_SPECS,
  TRAIL_SQUIRREL_HG_DMG_MULT,
  TRAIL_SQUIRREL_RANGE_BONUS,
  TRAIL_STARTING_BERRIES,
  TRAIL_STARTING_HEARTH_HP,
  TRAIL_TETHER_RANGE,
  TRAIL_WATCHFIRE_DAMAGE,
  TRAIL_WATCHFIRE_INTERVAL,
  TRAIL_WATCHFIRE_RANGE,
  TRAIL_WINDING_CORNER_SLOW,
  TRAIL_WINDING_MAX_SLOW,
  getTrailBuyCardCost,
  getTrailQueueSize,
  getTrailRelightCost,
  getTrailSkipCost,
  rollTrailNightModifiers,
} from './trailRules';
import type {
  TrailCard,
  TrailCardKind,
  TrailDawnReport,
  TrailDraftOption,
  TrailHoverInfo,
  TrailKeeperId,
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
  targetPatch?: GridPos;
}

const BELFRY_FIRE_INTERVAL = 1.05;
const OAK_FIRE_INTERVAL = 1.25;
const SHRINE_INTERVAL = 8.0;
const STOAT_LANTERN_SEEK_RANGE = 1.4;
const LANDMARK_LIGHT_RADIUS = 1.85;
const ENEMY_RADIUS_EPS = 0.04;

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
  private uidCounter = 1;
  private events: SimEvent[] = [];
  private combatAccumulator = 0;
  private nightElapsed = 0;
  private nightTotalDuration = 12;
  private pendingSpawns: PendingSpawn[] = [];
  private enemiesTotal = 0;
  private crowsKilledTonight = 0;
  private lanternsSnuffedTonight = 0;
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

  private shuffle<T>(items: T[]): T[] {
    const out = items.slice();
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(this.rng() * (i + 1));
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
    this.trailSpecials.clear();
    this.structureSpecials.clear();
    this.enemySteppedTrails.clear();
    this.enemyTrailheadMap.clear();
    this.lanternAttackTargets.clear();
    this.crowsKilledTonight = 0;
    this.lanternsSnuffedTonight = 0;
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

    this.trailheads = [];
    if (picked1) {
      const th1Tiles = picked1.tiles.map((p) => ({ ...p }));
      // Try extending starter Trailhead #1 to 3 tiles for a readable Day 1 combat lane.
      const head = th1Tiles[0];
      const avoid = new Set([tileKey(this.hearthPos.x, this.hearthPos.y)]);
      for (const p of th1Tiles) avoid.add(tileKey(p.x, p.y));
      if (picked2) for (const p of picked2.tiles) avoid.add(tileKey(p.x, p.y));
      let bestExt: GridPos | null = null;
      let bestExtScore = -Infinity;
      for (const d of CARDINAL_DIRS) {
        const cand = { x: head.x + d.x, y: head.y + d.y };
        if (!isInBounds(cand.x, cand.y) || avoid.has(tileKey(cand.x, cand.y))) continue;
        if (!canBeTrailStart(cand)) continue;
        const dryBonus = this.grid[cand.y][cand.x].terrain !== 'creek' ? 2 : 0;
        const openAhead = CARDINAL_DIRS.filter((nd) => {
          const nn = { x: cand.x + nd.x, y: cand.y + nd.y };
          return isInBounds(nn.x, nn.y) && !avoid.has(tileKey(nn.x, nn.y)) && canBeTrailStart(nn);
        }).length;
        if (openAhead === 0) continue;
        const edgeDist = Math.min(cand.x, GRID_SIZE - 1 - cand.x, cand.y, GRID_SIZE - 1 - cand.y);
        const sc = dryBonus + openAhead * 0.5 + edgeDist * 0.4;
        if (sc > bestExtScore) {
          bestExtScore = sc;
          bestExt = cand;
        }
      }
      if (bestExt) th1Tiles.unshift(bestExt);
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
      for (const p of picked2.tiles) applyStubTile(p);
      this.trailheads.push({
        id: 'th_2',
        tiles: picked2.tiles.map((p) => ({ ...p })),
        active: false,
        activatesOnDay: 4,
        sealed: false,
        corners: countCorners(picked2.tiles),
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

  private isAdjacentToTrailCorner8(pos: GridPos): boolean {
    const cornerKeys = new Set<string>();
    for (const th of this.trailheads) {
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

  private getValidHeadExtensions(head: GridPos): GridPos[] {
    const out: GridPos[] = [];
    for (const d of CARDINAL_DIRS) {
      const p = { x: head.x + d.x, y: head.y + d.y };
      if (!this.isValidTrailPlacementRaw(p)) continue;
      out.push(p);
    }
    return out;
  }

  private isAdjacentToBridge(pos: GridPos): boolean {
    return NEIGHBOR_8_DIRS.some((d) => {
      const nx = pos.x + d.x;
      const ny = pos.y + d.y;
      return isInBounds(nx, ny) && this.grid[ny][nx].tileId === 'bridge';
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

  private isValidTrailPlacementRaw(pos: GridPos): boolean {
    if (!isInBounds(pos.x, pos.y)) return false;
    const t = this.grid[pos.y][pos.x];
    if (t.isCliff || t.landmarkId) return false;
    if (
      t.tileId === 'hearth' ||
      t.tileId === 'cottage' ||
      t.tileId === 'cobble_path' ||
      t.tileId === 'bridge' ||
      t.tileId === 'lantern_post' ||
      t.tileId === 'squirrel_belfry' ||
      t.tileId === 'bee_hive' ||
      t.tileId === 'berry_patch'
    ) {
      return false;
    }
    if (t.terrain === 'creek') {
      if (this.isAdjacentToBridge(pos)) return false;
      if (!this.isStraightCreekCrossing(pos)) return false;
    }
    return !this.isTrailTile(pos);
  }

  private allTrailheadsSealed(): boolean {
    return this.trailheads.every((th) => th.sealed);
  }

  private findBranchSource(pos: GridPos): { trailhead: TrailheadState; index: number } | null {
    for (const th of this.trailheads) {
      for (let i = 0; i < th.tiles.length; i++) {
        const t = th.tiles[i];
        if (Math.abs(t.x - pos.x) + Math.abs(t.y - pos.y) === 1) {
          return { trailhead: th, index: i };
        }
      }
    }
    return null;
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
    // Temporarily expose lantern_bridge tiles as lantern_post so network.ts handles BFS, tethers, loops, and landmarks.
    const savedBridges: { tile: TileNode; prevId: TileNode['tileId']; prevRadius: number }[] = [];
    for (const [key, sp] of this.trailSpecials.entries()) {
      if (sp !== 'lantern_bridge') continue;
      const [xs, ys] = key.split(',').map(Number);
      if (!isInBounds(xs, ys)) continue;
      const tile = this.grid[ys][xs];
      savedBridges.push({ tile, prevId: tile.tileId, prevRadius: tile.baseLightRadius });
      tile.tileId = 'lantern_post';
      tile.baseLightRadius = LANTERN_LIGHT_RADIUS;
      tile.isSnuffed = false;
    }

    const res = recomputeNetwork(
      this.grid,
      this.landmarks,
      this.tethers,
      this.simTime,
      this.getTetherRange(),
      1.0,
      true,
    );

    // Restore lantern_bridge visual tileId while keeping its light radius & connection.
    for (const b of savedBridges) {
      b.tile.tileId = b.prevId;
      b.tile.baseLightRadius = LANTERN_LIGHT_RADIUS;
    }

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
    this.movingLanternFrom = null;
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
          text: 'Trail #2 Opens!',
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

  private isWithinRelayTetherRange(pos: GridPos): boolean {
    const range = this.getTetherRange() + 0.01;
    const rangeSq = range * range;
    for (let y = 0; y < GRID_SIZE; y++) {
      for (let x = 0; x < GRID_SIZE; x++) {
        const t = this.grid[y][x];
        const isRelay =
          t.tileId === 'hearth' ||
          (t.tileId === 'lantern_post' && !t.isSnuffed && t.isConnectedToHearth) ||
          (this.trailSpecials.get(tileKey(x, y)) === 'lantern_bridge' && t.isConnectedToHearth);
        if (!isRelay) continue;
        const dx = pos.x - x;
        const dy = pos.y - y;
        if (dx * dx + dy * dy <= rangeSq) return true;
      }
    }
    return false;
  }

  canPlaceTrailCard(pos: GridPos, card: TrailCard): { valid: boolean; reason?: string; willAutoBridge?: boolean } {
    if (!isInBounds(pos.x, pos.y)) {
      return { valid: false, reason: 'Out of bounds' };
    }
    const tile = this.grid[pos.y][pos.x];

    if (card.kind === 'trail') {
      if (!this.isValidTrailPlacementRaw(pos)) {
        if (tile.isCliff) return { valid: false, reason: 'Rocky cliff' };
        if (tile.landmarkId) return { valid: false, reason: "Can't build on a Landmark" };
        if (this.isTrailTile(pos)) return { valid: false, reason: 'Already a trail' };
        if (tile.terrain === 'creek') {
          if (this.isAdjacentToBridge(pos)) {
            return { valid: false, reason: "Can't build beside another bridge" };
          }
          if (!this.isStraightCreekCrossing(pos)) {
            return { valid: false, reason: 'Bridge needs a straight creek' };
          }
        }
        return { valid: false, reason: 'Tile occupied' };
      }
      const adjHead = this.trailheads.some(
        (th) => Math.abs(th.tiles[0].x - pos.x) + Math.abs(th.tiles[0].y - pos.y) === 1,
      );
      if (adjHead) {
        return { valid: true, willAutoBridge: tile.terrain === 'creek' };
      }
      if (this.allTrailheadsSealed() && this.findBranchSource(pos)) {
        return { valid: true, willAutoBridge: tile.terrain === 'creek' };
      }
      return { valid: false, reason: 'Extend from a Trailhead' };
    }

    // Structures & lanterns cannot go on creeks, cliffs, landmarks, hearth, cottages, trails, or occupied tiles.
    if (tile.terrain === 'creek') return { valid: false, reason: "Can't build in creek" };
    if (tile.isCliff) return { valid: false, reason: 'Rocky cliff' };
    if (tile.landmarkId) return { valid: false, reason: "Can't build on a Landmark" };
    if (tile.tileId !== 'empty' || this.isTrailTile(pos)) {
      return { valid: false, reason: 'Tile occupied' };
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
    return this.canPlaceTrailCard(pos, this.makeCard(fallbackKind));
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

    if (card.kind === 'trail') {
      const isBridge = tile.terrain === 'creek';
      const newTileId = isBridge ? 'bridge' : 'cobble_path';
      tile.tileId = newTileId;
      tile.placed = true;
      tile.maxHp = TILE_SPECS[newTileId].maxHp;
      tile.hp = tile.maxHp;
      tile.baseLightRadius = card.specialId === 'lantern_bridge' ? LANTERN_LIGHT_RADIUS : 0;
      tile.placedAtTime = this.simTime;
      tile.wasDamagedThisNight = false;
      if (isBridge) this.stats.bridgesBuilt++;
      if (card.specialId) this.trailSpecials.set(key, card.specialId);
      this.applySpecialVisuals(tile, card.specialId);

      // Attach to matching trailhead (prefer active/first head adjacent to pos).
      const matchingHead = this.trailheads.find(
        (th) => Math.abs(th.tiles[0].x - pos.x) + Math.abs(th.tiles[0].y - pos.y) === 1,
      );
      if (matchingHead) {
        matchingHead.tiles.unshift({ x: pos.x, y: pos.y });
      } else {
        // Anti-softlock branch off an existing trail tile; preserve its active/dormant schedule.
        const branch = this.findBranchSource(pos);
        if (branch) {
          const rest = branch.trailhead.tiles.slice(branch.index).map((p) => ({ ...p }));
          this.trailheads.push({
            id: this.nextUid('th'),
            tiles: [{ x: pos.x, y: pos.y }, ...rest],
            active: branch.trailhead.active,
            activatesOnDay: branch.trailhead.activatesOnDay,
            sealed: false,
            corners: 0,
          });
        }
      }
      this.recomputeTrailheadStats();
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
      if (card.tileId === 'lantern_post' && this.keeperId === 'badger') {
        maxHp = Math.round(maxHp * TRAIL_BADGER_LANTERN_HP_MULT);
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
    if (!(popped.kind === 'trail' && !popped.specialId)) {
      this.discard.push(popped);
    }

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

  relightLantern(pos: GridPos): boolean {
    if (this.phase !== 'DAY_PHASE') return false;
    if (!isInBounds(pos.x, pos.y)) return false;
    const tile = this.grid[pos.y][pos.x];
    if (tile.tileId !== 'lantern_post' || !tile.isSnuffed) return false;

    const cost = getTrailRelightCost(this.keeperId);
    if (this.berries < cost) return false;

    this.berries -= cost;
    tile.isSnuffed = false;
    tile.hp = tile.maxHp;
    tile.wasDamagedThisNight = false;
    this.recomputeTrailNetwork(false);
    this.events.push({ type: 'LANTERN_RELIT', gridPos: { ...pos } });
    this.updateHoverInfo();
    return true;
  }

  canMoveLanternTo(from: GridPos, to: GridPos): boolean {
    if (this.phase !== 'DAY_PHASE') return false;
    if (this.freeLanternMovesLeft <= 0) return false;
    if (!isInBounds(from.x, from.y) || !isInBounds(to.x, to.y)) return false;
    if (sameTile(from, to)) return false;
    const src = this.grid[from.y][from.x];
    if (src.tileId !== 'lantern_post' || src.isSnuffed) return false;
    const dst = this.grid[to.y][to.x];
    if (dst.terrain === 'creek' || dst.isCliff || dst.landmarkId || dst.tileId !== 'empty' || this.isTrailTile(to)) {
      return false;
    }
    // Check tether range excluding `from` itself.
    const range = this.getTetherRange() + 0.01;
    const rangeSq = range * range;
    for (let y = 0; y < GRID_SIZE; y++) {
      for (let x = 0; x < GRID_SIZE; x++) {
        if (x === from.x && y === from.y) continue;
        const t = this.grid[y][x];
        const isRelay =
          t.tileId === 'hearth' ||
          (t.tileId === 'lantern_post' && !t.isSnuffed && t.isConnectedToHearth) ||
          (this.trailSpecials.get(tileKey(x, y)) === 'lantern_bridge' && t.isConnectedToHearth);
        if (!isRelay) continue;
        const dx = to.x - x;
        const dy = to.y - y;
        if (dx * dx + dy * dy <= rangeSq) return true;
      }
    }
    return false;
  }

  moveLantern(from: GridPos, to: GridPos): boolean {
    if (!this.canMoveLanternTo(from, to)) return false;
    const src = this.grid[from.y][from.x];
    const dst = this.grid[to.y][to.x];
    const fromKey = tileKey(from.x, from.y);
    const toKey = tileKey(to.x, to.y);

    dst.tileId = 'lantern_post';
    dst.placed = true;
    dst.isSnuffed = false;
    dst.hp = src.hp;
    dst.maxHp = src.maxHp;
    dst.baseLightRadius = src.baseLightRadius;
    dst.placedAtTime = this.simTime;
    dst.fireCooldown = 0;

    const sp = this.structureSpecials.get(fromKey);
    if (sp) {
      this.structureSpecials.delete(fromKey);
      this.structureSpecials.set(toKey, sp);
    }
    this.applySpecialVisuals(dst, sp);
    this.applySpecialVisuals(src, undefined);

    src.tileId = 'empty';
    src.placed = src.terrain === 'village';
    src.hp = 0;
    src.maxHp = 0;
    src.baseLightRadius = 0;
    src.currentLightRadius = 0;
    src.isSnuffed = false;

    this.freeLanternMovesLeft--;
    this.movingLanternFrom = null;
    this.recomputeTrailNetwork(false);
    this.events.push({ type: 'TILE_PLACED', gridPos: { ...to }, tileId: 'lantern_post' });
    this.updateHoverInfo();
    return true;
  }

  ringBell(): boolean {
    if (this.phase !== 'DAY_PHASE') return false;
    if (this.dayQueue.length > 0) return false;

    this.phase = 'NIGHT_PHASE';
    this.movingLanternFrom = null;
    this.hoverInfo = null;
    this.nightElapsed = 0;
    this.crowsKilledTonight = 0;
    this.lanternsSnuffedTonight = 0;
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

    this.wavePlan = this.buildWavePlan(this.day);
    this.pendingSpawns = this.buildSpawnSchedule(this.day);
    this.enemiesTotal = this.pendingSpawns.length;
    this.nightTotalDuration = Math.max(
      8,
      (this.pendingSpawns[this.pendingSpawns.length - 1]?.time ?? 6) + 6,
    );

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
        base = { weasels: 10, stoats: 1, crows: 3, title: 'Second Trail Opens', flavor: 'Both trails wake. A Stoat hunts lanterns.' };
        break;
      case 5:
        base = { weasels: 8, stoats: 2, crows: 3, boss: 'stoat_boss', title: 'The Lantern Thief', flavor: 'Protect your light!' };
        break;
      case 6:
        base = { weasels: 14, stoats: 3, crows: 4, title: 'Rising Pack', flavor: 'Raiders push hard on both trails.' };
        break;
      case 7:
        base = { weasels: 16, stoats: 4, crows: 5, title: 'Dark Tide', flavor: 'Hold the line.' };
        break;
      case 8:
        base = { weasels: 16, stoats: 4, crows: 6, title: 'Before the Stag', flavor: 'Almost dawn.' };
        break;
      default:
        base = { weasels: 14, stoats: 3, crows: 5, boss: 'briarback_boss', title: 'The Pale Stag', flavor: 'Final night!' };
        break;
    }
    const mod = this.getNightModifier(day);
    if (mod === 'murmuration') base.crows += TRAIL_MURMURATION_EXTRA_CROWS;
    if (mod === 'lantern_hunters') base.stoats += TRAIL_HUNTERS_EXTRA_STOATS;
    if (mod) base.flavor = `${TRAIL_NIGHT_MODIFIERS[mod].name}: ${TRAIL_NIGHT_MODIFIERS[mod].shortDesc}`;
    return base;
  }

  private getActiveTrailheadIndices(day: number): number[] {
    const out: number[] = [];
    for (let i = 0; i < this.trailheads.length; i++) {
      if (this.trailheads[i].active || day >= this.trailheads[i].activatesOnDay) {
        out.push(i);
      }
    }
    if (out.length === 0 && this.trailheads.length > 0) out.push(0);
    return out;
  }

  private buildWavePlan(day: number): WavePlan {
    const comp = this.getWaveComposition(day);
    const activeIndices = this.getActiveTrailheadIndices(day);
    const groups: SpawnGroupPlan[] = [];

    for (let i = 0; i < activeIndices.length; i++) {
      const th = this.trailheads[activeIndices[i]];
      const spawnTile = { ...th.tiles[0] };
      const counts: Partial<Record<EnemyKind, number>> = {};
      const wShare = Math.floor(comp.weasels / activeIndices.length) + (i < comp.weasels % activeIndices.length ? 1 : 0);
      if (wShare > 0) counts.weasel = wShare;
      const sShare = Math.floor(comp.stoats / activeIndices.length) + (i < comp.stoats % activeIndices.length ? 1 : 0);
      if (sShare > 0) counts.stoat = sShare;
      if (comp.boss && i === 0) {
        counts[comp.boss] = 1;
      }
      const path = [...th.tiles.map((p) => ({ ...p })), { ...this.hearthPos }];
      groups.push({
        edge: edgeForPos(spawnTile),
        spawnTile,
        enemyCounts: counts,
        previewPaths: {
          ...(counts.weasel ? { weasel: path } : {}),
          ...(counts.stoat ? { stoat: path } : {}),
          ...(comp.boss && i === 0 ? { [comp.boss]: path } : {}),
        },
        previewTargets: {
          weasel: { ...this.hearthPos },
        },
      });
    }

    if (comp.crows > 0) {
      const crowSpawn: GridPos = { x: 0, y: Math.min(GRID_SIZE - 1, Math.max(0, this.hearthPos.y - 2)) };
      const target = this.findNearestUndamagedPatch(crowSpawn) ?? { ...this.hearthPos };
      groups.push({
        edge: edgeForPos(crowSpawn),
        spawnTile: crowSpawn,
        enemyCounts: { crow: comp.crows },
        previewPaths: { crow: [crowSpawn, target] },
        previewTargets: { crow: target },
      });
    }

    const total = comp.weasels + comp.stoats + comp.crows + (comp.boss ? 1 : 0);
    return {
      day,
      groups,
      totalEnemies: total,
      flavorText: comp.flavor,
      weather: comp.boss ? 'boss_night' : comp.crows >= 4 ? 'murmuration' : 'clear',
      nightTitle: comp.title,
      bossKind: comp.boss,
    };
  }

  getWavePlanPreview(pos: GridPos, card: TileCard): WavePlan | null {
    if (this.phase !== 'DAY_PHASE') return null;
    const active = this.activeCard;
    if (!active || active.uid !== card.uid || active.kind !== 'trail') return null;
    if (!this.canPlaceTrailCard(pos, active).valid) return null;

    const matchingIdx = this.trailheads.findIndex(
      (th) => Math.abs(th.tiles[0].x - pos.x) + Math.abs(th.tiles[0].y - pos.y) === 1,
    );
    if (matchingIdx === -1) return null;

    const plan = this.buildWavePlan(this.day);
    const th = this.trailheads[matchingIdx];
    const extendedPath = [{ ...pos }, ...th.tiles.map((p) => ({ ...p })), { ...this.hearthPos }];
    let matchedGroup = false;
    for (const g of plan.groups) {
      if (sameTile(g.spawnTile, th.tiles[0])) {
        matchedGroup = true;
        g.spawnTile = { ...pos };
        g.edge = edgeForPos(pos);
        for (const k of Object.keys(g.previewPaths) as EnemyKind[]) {
          g.previewPaths[k] = extendedPath;
        }
      }
    }
    // Also preview dormant Trailhead #2 when hovering a Trail card beside it before Day 4.
    if (!matchedGroup) {
      plan.groups.push({
        edge: edgeForPos(pos),
        spawnTile: { ...pos },
        enemyCounts: { weasel: 0 },
        previewPaths: { weasel: extendedPath },
        previewTargets: { weasel: { ...this.hearthPos } },
      });
    }
    return plan;
  }

  private buildSpawnSchedule(day: number): PendingSpawn[] {
    const comp = this.getWaveComposition(day);
    const activeIndices = this.getActiveTrailheadIndices(day);
    const spawns: PendingSpawn[] = [];
    let t = 0.25;

    // Interleave weasels across active trailheads
    for (let i = 0; i < comp.weasels; i++) {
      const thIdx = activeIndices[i % activeIndices.length];
      const spawnPos = { ...this.trailheads[thIdx].tiles[0] };
      spawns.push({
        time: t,
        kind: 'weasel',
        trailheadIndex: thIdx,
        edge: edgeForPos(spawnPos),
        spawnPos,
      });
      t += day >= 5 ? 0.28 : 0.36;
    }

    // Stoats arrive slightly staggered
    let st = 0.85;
    for (let i = 0; i < comp.stoats; i++) {
      const thIdx = activeIndices[i % activeIndices.length];
      const spawnPos = { ...this.trailheads[thIdx].tiles[0] };
      spawns.push({
        time: st,
        kind: 'stoat',
        trailheadIndex: thIdx,
        edge: edgeForPos(spawnPos),
        spawnPos,
      });
      st += 0.85;
    }

    // Crows fly from edges toward Berry Patches
    let ct = 1.0;
    const edges: EdgeSide[] = ['north', 'east', 'south', 'west'];
    for (let i = 0; i < comp.crows; i++) {
      const edge = edges[Math.floor(this.rng() * edges.length)];
      const lane = 2 + Math.floor(this.rng() * (GRID_SIZE - 4));
      const spawnPos: GridPos =
        edge === 'north'
          ? { x: lane, y: 0 }
          : edge === 'south'
            ? { x: lane, y: GRID_SIZE - 1 }
            : edge === 'west'
              ? { x: 0, y: lane }
              : { x: GRID_SIZE - 1, y: lane };
      spawns.push({
        time: ct,
        kind: 'crow',
        trailheadIndex: -1,
        edge,
        spawnPos,
      });
      ct += 0.65;
    }

    // Boss spawns on the shortest active trailhead
    if (comp.boss) {
      let shortestIdx = activeIndices[0];
      for (const idx of activeIndices) {
        if (this.trailheads[idx].tiles.length < this.trailheads[shortestIdx].tiles.length) {
          shortestIdx = idx;
        }
      }
      const spawnPos = { ...this.trailheads[shortestIdx].tiles[0] };
      spawns.push({
        time: 1.5,
        kind: comp.boss,
        trailheadIndex: shortestIdx,
        edge: edgeForPos(spawnPos),
        spawnPos,
      });
    }

    spawns.sort((a, b) => a.time - b.time);
    return spawns;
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
      path = [...th.tiles.map((p) => ({ ...p })), { ...this.hearthPos }];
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
    if (enemy.isBoss) {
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

    // 2. Prism wire burn along lit tether edges connected to any prism_post.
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
      this.resultSummary = `The Hearth went out on Night ${this.day}.`;
      this.events.push({ type: 'GAME_OVER' });
      return;
    }

    if (this.pendingSpawns.length === 0 && this.enemies.length === 0) {
      this.resolveDawn();
    }
  }

  private updatePrismWires(dt: number): void {
    const prismKeys = new Set<string>();
    for (const [key, sp] of this.structureSpecials.entries()) {
      if (sp === 'prism_post') {
        const [x, y] = key.split(',').map(Number);
        const t = this.grid[y]?.[x];
        if (t && t.tileId === 'lantern_post' && t.isConnectedToHearth && !t.isSnuffed) {
          prismKeys.add(key);
        }
      }
    }
    if (prismKeys.size === 0) return;

    for (const edge of this.tethers) {
      if (!edge.isLit) continue;
      if (!prismKeys.has(tileKey(edge.from.x, edge.from.y)) && !prismKeys.has(tileKey(edge.to.x, edge.to.y))) {
        continue;
      }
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
          this.damageEnemy(enemy, TRAIL_PRISM_WIRE_DPS * dt);
        }
      }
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
          const range =
            BELFRY_RANGE +
            (onHighGround ? HIGH_GROUND_SQUIRREL_RANGE_BONUS : 0) +
            (this.keeperId === 'squirrel' ? TRAIL_SQUIRREL_RANGE_BONUS : 0);
          // Ground priority; fall back to flying Crows so the core 5-card deck can always answer Crows.
          const target = this.pickTarget({ x, y }, range, false) ?? this.pickTarget({ x, y }, range, 'flying');
          if (!target) continue;

          let dmg = BELFRY_DAMAGE_VALUE * dmgMult;
          if (onHighGround) {
            dmg *= this.keeperId === 'squirrel' ? TRAIL_SQUIRREL_HG_DMG_MULT : 1.15;
          }
          const isDouble = sp === 'lookout' && (onHighGround || this.isAdjacentToTrailCorner8({ x, y }));
          const shots = isDouble ? 2 : 1;
          const shotDmg = isDouble ? dmg * TRAIL_LOOKOUT_SHOT_MULT : dmg;
          for (let s = 0; s < shots; s++) {
            this.fireAcorn({ x, y }, target, shotDmg);
          }
          tile.fireCooldown = BELFRY_FIRE_INTERVAL / this.getFireRateMultiplier({ x, y });
        } else if (tile.tileId === 'bee_hive') {
          const nearPatch = this.isAdjacentToPatch8({ x, y });
          const isBriar = sp === 'briar_hive';

          // Prioritize flying Crows; fall back to chipping ground raiders so Beehives are never dead early.
          const crowTarget = this.pickTarget({ x, y }, BEE_HIVE_RANGE, 'flying');
          const target = crowTarget ?? this.pickTarget({ x, y }, BEE_HIVE_RANGE, false);
          if (!target) continue;

          const groundMult = isBriar ? 1.5 : TRAIL_BEEHIVE_GROUND_MULT;
          const baseDmg =
            BEE_HIVE_DAMAGE *
            dmgMult *
            (target.isFlying ? BEE_HIVE_CROW_MULT : groundMult);
          const shots = nearPatch ? 2 : 1;
          for (let s = 0; s < shots; s++) {
            this.damageEnemy(target, baseDmg);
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
          this.damageEnemy(target, TRAIL_WATCHFIRE_DAMAGE * dmgMult);
          this.events.push({
            type: 'APIARY_STING',
            from: { x, y },
            to: { x: target.pos.x, y: target.pos.y },
            kind: 'ember',
          });
          tile.fireCooldown = TRAIL_WATCHFIRE_INTERVAL / this.getFireRateMultiplier({ x, y });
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

  private pickTarget(from: GridPos, range: number, flyingMode: boolean | 'both' | 'flying'): EnemyState | null {
    let best: EnemyState | null = null;
    let bestDist = Infinity;
    for (const e of this.enemies) {
      if (e.hp <= 0 || e.isRetreating) continue;
      if (flyingMode === true && !e.isFlying) continue;
      if (flyingMode === 'flying' && !e.isFlying) continue;
      if (flyingMode === false && e.isFlying) continue;
      if (!this.isEnemyLit(e)) continue;
      const d = Math.hypot(e.pos.x - from.x, e.pos.y - from.y);
      if (d <= range + ENEMY_RADIUS_EPS && d < bestDist) {
        bestDist = d;
        best = e;
      }
    }
    return best;
  }

  private fireAcorn(from: GridPos, target: EnemyState, damage: number): void {
    this.projectiles.push({
      id: this.nextUid('proj'),
      kind: 'acorn',
      from: { x: from.x, y: from.y },
      to: { x: target.pos.x, y: target.pos.y },
      progress: 0,
      duration: 0.28,
      arcHeight: 0.55,
      damage,
      targetEnemyId: target.id,
      slowFactor: 1,
      slowDuration: 0,
      aoeRadius: 0,
    });
    this.events.push({
      type: 'PROJECTILE_FIRED',
      kind: 'acorn',
      from: { ...from },
      to: { x: Math.round(target.pos.x), y: Math.round(target.pos.y) },
    });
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
        const target = p.targetEnemyId ? this.enemies.find((e) => e.id === p.targetEnemyId && e.hp > 0) : null;
        if (target) {
          this.damageEnemy(target, p.damage);
        }
        this.events.push({ type: 'PROJECTILE_HIT', pos: { ...p.to }, isVolley: p.kind === 'volley_acorn' });
        this.projectiles.splice(i, 1);
      }
    }
  }

  private damageEnemy(enemy: EnemyState, amount: number): void {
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
    this.stats.lanternsSnuffed++;
    this.events.push({ type: 'LANTERN_SNUFFED', gridPos: { ...pos } });
    this.events.push({ type: 'CAMERA_SHAKE', intensity: 0.2, duration: 0.25 });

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
      this.events.push({ type: 'HEARTH_PULSE', radius });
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
            this.damageEnemy(e, TRAIL_RIVER_SPLASH_DPS * dt);
            if (e.hp <= 0) {
              this.enemies.splice(i, 1);
              continue;
            }
          }
        }
        if (sp === 'bramble_gate') {
          speedMult = Math.min(speedMult, TRAIL_BRAMBLE_GATE_SPEED_MULT);
          this.triggerOncePerTile(e, key, TRAIL_BRAMBLE_GATE_DAMAGE);
        } else if (sp === 'barricade') {
          speedMult = Math.min(speedMult, TRAIL_BARRICADE_SPEED_MULT);
          this.triggerOncePerTile(e, key, TRAIL_BARRICADE_DAMAGE);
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
        this.hearthHp = Math.max(0, this.hearthHp - hDmg);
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

  private triggerOncePerTile(enemy: EnemyState, key: string, damage: number): void {
    let set = this.enemySteppedTrails.get(enemy.id);
    if (!set) {
      set = new Set();
      this.enemySteppedTrails.set(enemy.id, set);
    }
    if (set.has(key)) return;
    set.add(key);
    this.damageEnemy(enemy, damage);
  }

  computeIncomeBreakdown(): Omit<TrailDawnReport, 'dayCompleted' | 'lanternsSnuffed' | 'bridgesBuilt' | 'loopsClosed' | 'landmarksLit' | 'crowTitheBonus'> {
    let patchCount = 0;
    let patchYield = 0;
    let creekBonus = 0;
    let richSoilBonus = 0;
    let loopBonus = 0;
    let millwheelBonus = 0;
    let newMoonBonus = 0;
    let patchesRaided = 0;
    let patchesUnlit = 0;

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
        patchYield += TRAIL_PATCH_BASE_YIELD;
        if (this.isAdjacentToWater({ x, y })) {
          creekBonus += TRAIL_PATCH_CREEK_BONUS + (this.keeperId === 'otter' ? 1 : 0);
        }
        if (t.isRichSoil) {
          richSoilBonus += TRAIL_PATCH_RICH_SOIL_BONUS;
        }
        if (t.isInLightLoop) {
          loopBonus += TRAIL_LOOP_PATCH_BONUS;
        }
        if (this.structureSpecials.get(tileKey(x, y)) === 'millwheel') {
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

    const baseIncome = TRAIL_BASE_DAWN_INCOME;
    const totalEarned =
      baseIncome + patchYield + creekBonus + richSoilBonus + loopBonus + watermillBonus + millwheelBonus + newMoonBonus;

    return {
      baseIncome,
      patchCount,
      patchYield,
      creekBonus,
      richSoilBonus,
      loopBonus,
      watermillBonus,
      millwheelBonus,
      newMoonBonus,
      patchesRaided,
      patchesUnlit,
      totalEarned,
    };
  }

  private resolveDawn(): void {
    if (this.day >= TRAIL_MAX_DAYS) {
      this.phase = 'VICTORY';
      this.resultSummary = `Survived all ${TRAIL_MAX_DAYS} nights with ${this.hearthHp}/${this.hearthMaxHp} Hearth HP.`;
      this.events.push({ type: 'GAME_VICTORY', path: 'hearthkeeper' });
      return;
    }

    const breakdown = this.computeIncomeBreakdown();
    const crowTitheBonus = this.hasRelic('crows_tithe') ? this.crowsKilledTonight : 0;
    const totalEarned = breakdown.totalEarned + crowTitheBonus;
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
      hearthHealed,
      totalEarned,
      lanternsSnuffed: this.lanternsSnuffedTonight,
      bridgesBuilt: this.getTrailBridgeCount(),
      loopsClosed: this.loopCount,
      landmarksLit,
    };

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
    const pool: TrailDraftOption[] = [];
    const unownedRelics = TRAIL_RELIC_IDS.filter((id) => !this.relics.includes(id));
    for (const relicId of unownedRelics) {
      const spec = TRAIL_RELIC_SPECS[relicId];
      pool.push({
        kind: 'relic',
        relicId,
        name: spec.name,
        shortDesc: spec.shortDesc,
      });
    }
    for (const specialId of TRAIL_SPECIAL_IDS) {
      const spec = TRAIL_SPECIAL_SPECS[specialId];
      pool.push({
        kind: 'card',
        specialId,
        copies: 1,
        name: spec.name,
        shortDesc: spec.shortDesc,
        cardKind: spec.cardKind,
      });
    }
    const shuffled = this.shuffle(pool);
    return shuffled.slice(0, 3);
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

  getPreviewLinks(
    pos: GridPos,
    tileId: CardTileKind,
    _specialCardId?: unknown,
  ): { neighborPositions: GridPos[]; wouldLightLandmarks: string[] } {
    return previewPlacementLinks(
      this.grid,
      this.landmarks,
      pos,
      tileId,
      this.getTetherRange(),
      LANTERN_LIGHT_RADIUS,
    );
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

    // 1. If Hare is currently holding a lantern, attempt to drop it here.
    if (this.movingLanternFrom) {
      if (sameTile(pos, this.movingLanternFrom)) {
        this.movingLanternFrom = null;
        this.updateHoverInfo();
        return true;
      }
      if (this.moveLantern(this.movingLanternFrom, pos)) {
        return true;
      }
    }

    const tile = this.grid[pos.y][pos.x];
    const active = this.activeCard;

    // 2. Relight snuffed lantern if active card isn't valid here.
    if (
      tile.tileId === 'lantern_post' &&
      tile.isSnuffed &&
      (!active || !this.canPlaceTrailCard(pos, active).valid)
    ) {
      if (this.relightLantern(pos)) return true;
    }

    // 3. Place active card if valid.
    if (active && this.placeActiveCardAt(pos)) {
      return true;
    }

    // 4. Hare keeper perk: pick up a placed lit lantern to move it.
    if (
      this.freeLanternMovesLeft > 0 &&
      tile.tileId === 'lantern_post' &&
      !tile.isSnuffed
    ) {
      this.movingLanternFrom = { ...pos };
      this.updateHoverInfo();
      return true;
    }

    return false;
  }

  handleTileRightClick(_pos: GridPos): boolean {
    if (this.movingLanternFrom) {
      this.movingLanternFrom = null;
      this.updateHoverInfo();
      return true;
    }
    return false;
  }

  handleEscape(): void {
    if (this.movingLanternFrom) {
      this.movingLanternFrom = null;
      this.updateHoverInfo();
    }
  }

  setHoveredTile(pos: GridPos | null): void {
    this.hoveredTile = pos ? { x: pos.x, y: pos.y } : null;
    this.updateHoverInfo();
  }

  private landmarkHoverBenefit(name: string): string {
    const lm = this.landmarks.find((l) => l.name === name);
    if (!lm) return '';
    if (lm.landmarkId === 'abandoned_watermill') return '+2 Berries/Dawn';
    if (lm.landmarkId === 'ancient_hollow_oak') return 'fires acorns';
    if (lm.landmarkId === 'sunken_bell_shrine') return 'stuns raiders';
    if (lm.landmarkId === 'old_apiary') return '+20% dmg, +15% fire rate';
    if (lm.landmarkId === 'wild_blackberry_thicket') return '+1 HP even Dawns';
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
        reason: valid ? undefined : 'Pick an empty tile in reach',
        hints: valid ? ['Move Lantern (free)'] : [],
        isLanternMove: valid,
      };
      return;
    }

    if (tile.tileId === 'lantern_post' && tile.isSnuffed) {
      const cost = getTrailRelightCost(this.keeperId);
      this.hoverInfo = {
        pos: { ...pos },
        valid: this.berries >= cost,
        reason: this.berries >= cost ? undefined : `Need ${cost} Berries`,
        hints: [`Relight (${cost})`],
        isRelight: true,
        relightCost: cost,
      };
      return;
    }

    const active = this.activeCard;
    if (!active) {
      if (this.freeLanternMovesLeft > 0 && tile.tileId === 'lantern_post' && !tile.isSnuffed) {
        hints.push('Click to move Lantern');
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
            hints.push(`Trail #${thIdx + 1} (wakes Day ${th.activatesOnDay})`);
          } else {
            hints.push(`Extends Trail #${thIdx + 1}`);
          }
          if (th.tiles.length >= 2) {
            const a = th.tiles[1];
            const b = th.tiles[0];
            if (b.x - a.x !== pos.x - b.x || b.y - a.y !== pos.y - b.y) {
              hints.push(this.hasRelic('winding_curse') ? '+1 Corner (+5% slow)' : '+1 Corner');
            }
          }
        } else if (this.allTrailheadsSealed()) {
          const branch = this.findBranchSource(pos);
          if (branch) {
            hints.push('All tips blocked — starts a new branch');
            if (!branch.trailhead.active && this.day < branch.trailhead.activatesOnDay) {
              hints.push(`Wakes Day ${branch.trailhead.activatesOnDay}`);
            }
          }
        }
      }
      if (check.willAutoBridge) hints.push('Builds Bridge (35% slow)');
      if (active.kind === 'patch') {
        if (this.isAdjacentToWater(pos)) {
          const bonus = TRAIL_PATCH_CREEK_BONUS + (this.keeperId === 'otter' ? 1 : 0);
          const source = this.keeperId === 'otter' ? 'Creek + Otter' : 'Creek';
          hints.push(`+${bonus} extra ${bonus === 1 ? 'Berry' : 'Berries'} · ${source}`);
        }
        if (tile.isRichSoil) {
          hints.push(`+${TRAIL_PATCH_RICH_SOIL_BONUS} extra Berries · Rich Soil`);
        }
        if (tile.isInLightLoop) {
          hints.push(`+${TRAIL_LOOP_PATCH_BONUS} extra Berry · Light Loop`);
        }
      } else if (active.kind === 'hive') {
        if (this.isAdjacentToPatch8(pos)) hints.push('By Patch: double stings');
      } else if (active.kind === 'acorn') {
        if (tile.elevation >= HIGH_GROUND_ELEVATION) hints.push('High Ground: +1 range');
        if (active.specialId === 'lookout' && this.isAdjacentToTrailCorner8(pos)) {
          hints.push('By corner: double shot');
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
          hints.push(
            newLoops === 1
              ? 'Closes a Light Loop (+30% fire rate, +1 Berry)'
              : `Closes ${newLoops} Light Loops (+30% fire rate, +1 Berry)`,
          );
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
            hints.push(`Boosts ${nearbyTowers} tower${nearbyTowers === 1 ? '' : 's'} +35% fire rate`);
          }
        }
      }
    }

    this.hoverInfo = {
      pos: { ...pos },
      valid: check.valid,
      reason: check.reason,
      hints,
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
      relightCost: getTrailRelightCost(this.keeperId),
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
      trailheads: this.trailheads.map((th) => ({
        ...th,
        tiles: th.tiles.map((p) => ({ ...p })),
      })),
      totalTrailLength,
      bridgeCount: this.getTrailBridgeCount(),
      loopCount: this.loopCount,
      snuffedLanternCount: this.getSnuffedLanternCount(),
      relics: [...this.relics],
      nightModifier: this.getNightModifier(),
      nextNightModifier: this.getNightModifier(this.day + 1),
      draftChoices: [...this.draftChoices],
      dawnReport: this.dawnReport ? { ...this.dawnReport } : null,
      landmarks: this.landmarks.map((lm) => ({ ...lm })),
      wavePlan: this.wavePlan,
      enemiesRemaining: this.enemies.length + this.pendingSpawns.length,
      enemiesTotal: this.enemiesTotal,
      nightProgress:
        this.phase === 'NIGHT_PHASE'
          ? Math.min(1, this.nightElapsed / Math.max(1, this.nightTotalDuration))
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
      enemiesRemaining: this.enemies.length + this.pendingSpawns.length,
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
            isRichSoil: hTile.isRichSoil,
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
      repairCost: getTrailRelightCost(this.keeperId),
      needsRepair: this.getSnuffedLanternCount() > 0,
      upgradeCost: 0,
      squadUpgradeCosts: {},
      squadTrainingPreviews: {},
      objectiveText: active ? `Place ${active.name}` : 'Ring the bell for night.',
      nightProgress:
        this.phase === 'NIGHT_PHASE'
          ? Math.min(1, this.nightElapsed / Math.max(1, this.nightTotalDuration))
          : 0,
      muted: this.muted,
    };
  }
}
