import * as THREE from 'three';
import {
  GRID_SIZE, FIRE_POS, HIGH_GROUND_ELEVATION, HILL_TOP, PALETTE, LINK_RANGE, TILE_SIZE, TILE_SPECS, gridToWorld, isInBounds, sameTile, worldToGrid,
  DUSK_SECONDS,
} from '../game/constants';
import { canPlaceTile } from '../game/pathfinding';
import type {
  CardTileKind, EdgeSide, EnemyState, EnemyKind, GamePhase, GridPos, LightSource, Projectile, SeasonTheme, SimEvent, LightLink, TileCard, TileNode, WavePlan,
} from '../game/types';
import type { Card, HitChoice, LookBack, NetworkPreview, PathheadState } from '../game/runTypes';
import {
  getEnemyName,
} from '../game/rules';
import type { Sim } from '../game/sim';
import { playPerfNight } from './perfScenario';
import { DAWN_SECONDS, DROWN_SECONDS, DUSK_DRY, type LightTurn } from './turnPass';
import { createBoardMark, createFootprints, createMapPin, createPathLabel, type MapPinKind } from './boardMarks';
import { createHitPips, createInkMark } from './hitMarks';
import type { HitPlan } from '../game/rules';
import { buildPathheadArch } from './pathheadArch';
import {
  GROUND_Y,
  MAX_TILE_PX,
  boardUi,
  clampCamera,
  fitBoard,
  getBoardBounds,
  getBoardViewport,
  getDefaultCamera,
  getDistanceForTilePixels,
  getEdgeArrows,
  getMapBounds,
  getMinTilePixels,
  getWheelZoomFactor,
  showPoints,
  toGroundCamera,
  type BoardCamera,
  type BoardControls,
  type Box,
  type SpotlightId,
} from './boardView';
import { getGrassTexture } from './textures';
import { getLedgeRim, makeWoodlandLedge } from './woodlandLedge';
import { addThorns } from './thorns';
import { InkWorld } from './inkworld';
import { buildPainterlyCliffGroup, getCliffLayoutKey, cliffHeightAt } from './painterlyCliffs';
import { EffectsManager } from './effects';
import { createPainterlyEnvMaps, type PainterlyEnvMaps } from './envMap';
import { LightMapField } from './lightmap';
import { PostProcessPipeline, type QualityTier } from './PostProcessPipeline';
import { ShadowMapPass } from './ShadowMapPass';
import { BOSS_SPECS, IDLE_TEXT, bossOn, isBossKind, type BossSlot, type Modifier } from '../game/rules';
import type { BossPreview } from '../game/runTypes';
import { BossInWoods } from './bossInWoods';
import { SpotlightRaiders } from './spotlightRaiders';
import { FIRE_PROP_OFFSET, bridgeDeckHeight, structureClearance } from './villageLayout';
import { StoryCritters } from './storyCritters';
import { between, onRoad, type AnimalMotion, type Trail } from './animalMotion';
import { clearSharedGlbMaterials, getGlbAttachVersion, waitForPendingGlbLoads } from './meshes/glbLoader';
import {
  buildDioramaBase,
  buildReedTuft,
  buildTileMesh,
  clearTileMaterialCache,
  disposeObject3D,
  getBridgeRotationY,
  updateTileVisualState,
  type BuiltTileVisual,
} from './meshes/tileMeshes';
import {
  buildEnemyVisual,
  updateEnemyVisual,
  type CritterVisual,
} from './meshes/unitMeshes';
import {
  addInkOutline,
  applySeasonThemeToUniforms,
  createPainterlyMaterial,
  bindInkDetail,
  bindInkLightMap,
  createSharedUniforms,
  disposeOutlineMaterials,
  type PainterlyUniforms,
} from './shaders/painterlyShader';

export interface DioramaSim {
  relicAwake: import('../game/rules').Relic | null;
  modifier?: Modifier | null;
  hitPlan?: HitPlan;
  hitView?: HitChoice;
  lookBack?(kind: EnemyKind): LookBack | null;
  canLiftPath?(pos: GridPos): boolean;
  firePos?: GridPos;
  pathheads?: PathheadState[];
  breaches?: { path: GridPos[] }[];
  isPlanningPointLit?(pos: GridPos): boolean;
  playsLeft?: number;
  activeCard?: Card | null;
  phase: GamePhase;
  day: number;
  seed: number;
  grid: TileNode[][];
  links: LightLink[];
  enemies: EnemyState[];
  nightStep: { count: number; toNext: number };
  projectiles: Projectile[];
  wavePlan: WavePlan;
  simTime: number;
  nightFactor: number;
  timeScale: number;
  selectedCardUid: string | null;
  hoveredTile: GridPos | null;
  hand: TileCard[];
  seasonTheme?: SeasonTheme;
  isEnemyLit?: (enemy: EnemyState) => boolean;
  isFrontierMode?(): boolean;
  getCardPlacement?(pos: GridPos, card: TileCard): ReturnType<typeof canPlaceTile>;
  getTowerWaveForecast?(tileId: 'acorn_tower' | 'beehive', pos: GridPos): { routes: { kind: EnemyKind }[] };
  getPreviewLinks?(
    pos: GridPos,
    tileId: CardTileKind,
  ): NetworkPreview;
  getWavePlanPreview?(pos: GridPos, card: TileCard): WavePlan | null;
  step(realDt: number, hold?: boolean): void;
  drainEvents(): SimEvent[];
  getLightSources(): LightSource[];
  fireHp: number;
  selectCard?(uid: string | null): void;
  getMoleSurfaceTiles?(always?: boolean): GridPos[];
  bosses?: readonly BossSlot[];
  getBossPreview?(): BossPreview | null;
  getDimmedLights?(includeUpcoming?: boolean): GridPos[];
  getBossLanternScore?(pos: GridPos): number;
  planningForBossLights?: boolean;
  handleTileLeftClick(pos: GridPos): boolean;
  setHoveredTile(pos: GridPos | null): void;
}

export interface DioramaCallbacks {
  onSnapshot: () => void;
  onAudioEvent: (ev: SimEvent) => void;
  onPreviewEnemy: (kind: EnemyKind) => void;
  onBoardAction?: (pos: GridPos) => boolean;
  onContextLost?: (lost: boolean) => void;
  onAnnounce?: (text: string) => void;
}

interface TileCacheEntry {
  key: string;
  visual: BuiltTileVisual;
  placedAtTime: number;
  baseY: number;
}

const DAY_BG = new THREE.Color(PALETTE.parchment);
const NIGHT_BG = new THREE.Color('#1E1E32');
const DEFAULT_TARGET = new THREE.Vector3(0, 0.12, 0.46);
const ISO_OFFSET_DIR = new THREE.Vector3(0.34, 0.56, 0.42).normalize();
const PORTRAIT_OFFSET_DIR = new THREE.Vector3(0.24, 0.66, 0.34).normalize();
const ZOOM_STEP = 1.35;
/** Tiles and wood grain are one wash until a map tile is this big on screen, and fully drawn at the second size. */
const DETAIL_FROM_PX = 75, DETAIL_FULL_PX = 115;
const ENTRY_DURATION = 0.8;
const ARROW_DIRECTIONS: Record<string, readonly [number, number]> = {
  arrowup: [0, -1], arrowdown: [0, 1], arrowleft: [-1, 0], arrowright: [1, 0],
};
const PLAYING_PHASES: ReadonlySet<GamePhase> = new Set(['DAY_PHASE', 'NIGHT_PHASE']);
const BOARD_TOOLS_SELECTOR = 'button, a[href], input, textarea, select, [contenteditable], [role="tab"], [role="menuitem"]';

/** 'out' is a lost run: the Fire is dead and the ink has closed over it. */
type Look = 'day' | 'night' | 'out';

export class DioramaEngine {
  private container: HTMLElement;
  private sim: DioramaSim;
  private callbacks: DioramaCallbacks;

  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private sharedUniforms: PainterlyUniforms;
  private lightMap: LightMapField;
  private envMaps: PainterlyEnvMaps;
  private shadowPass: ShadowMapPass;
  private postProcess: PostProcessPipeline;
  private isCoarsePointer: boolean;
  private qualityTier: QualityTier;
  private lowDprCap = 1.0;
  private frameEmaMs = 16.6;
  private slowFrameStreak = 0;
  private smoothFor = 0;
  private sharpenTries = 2;
  private governorWarmup = 1.0;
  private lastBossPreviewKey = '';
  private cachedBossPreview: ReturnType<NonNullable<DioramaSim['getBossPreview']>> = null;
  private shadowFrameCounter = 0;
  private motionPreference: MediaQueryList | undefined;
  private reducedMotion = false;
  private tempKeyLightDir = new THREE.Vector3();
  private raiderPositions: THREE.Vector3[] = [];

  private dioramaBase: THREE.Group | null = null;
  private tileGroup = new THREE.Group();
  private unitGroup = new THREE.Group();
  private storyCritters: StoryCritters;
  private nightShown = 0;
  private look: Look = 'day';
  private inspecting = false;
  /** The raider whose night is drawn on the board, at dawn or after a loss. */
  private lookingBackAt: EnemyKind | null = null;
  private lampsOut = false;
  private lamps: THREE.Object3D[] = [];
  private readonly noLight = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1);
  private turn: LightTurn | null = null;
  private victoryWashRadius = 0;
  private effects: EffectsManager;
  private hitMarksLayer = new THREE.Group();
  private hillMarks: ReturnType<typeof createInkMark>[] = [];
  private grip: ReturnType<typeof createInkMark> | null = null;
  private lastHitMarksKey = '';
  private markLayer = new THREE.Group();
  private pathLabelLayer = new THREE.Group();
  private footprints: THREE.InstancedMesh | null = null;
  private footprintKey = '';
  private lastPathLabelKey = '';
  private marks = {
    cursor: createBoardMark('cursor', 1, false),
    lamp: createBoardMark('lamp', GRID_SIZE ** 2),
    temporary: createBoardMark('temporary', GRID_SIZE ** 2),
    route: createBoardMark('route', GRID_SIZE ** 2),
    dark: createBoardMark('dark', GRID_SIZE ** 2),
    help: createBoardMark('help', 2),
    gate: createBoardMark('gate', 1, false),
  };

  private tileCache = new Map<string, TileCacheEntry>();
  private terrainAccents = new THREE.Group();
  private batchGroup = new THREE.Group();
  private staticBatches = new Map<string, THREE.InstancedMesh>();
  private staticBatchDirty = false;
  private hadBouncingTile = false;
  private cliffLayer = new THREE.Group();
  private lastCliffLayoutKey = '';
  private pathheadArchLayer = new THREE.Group();
  private lastPathheadArchKey = '';
  private previewEnemyLayer = new THREE.Group();
  private spotlightRaiders!: SpotlightRaiders;
  private previewEnemyVisuals = new Map<string, CritterVisual>();
  private lastPreviewEnemyKey = '';
  private lastTerrainSeed: number | null = null;
  private enemyVisuals = new Map<string, CritterVisual>();
  private fallen = new Map<string, EnemyState>();
  private inkWorld = new InkWorld(disposeObject3D);
  private renderedGrid: DioramaSim['grid'] | null = null;
  private fireSmokeAnchor: THREE.Vector3 | null = null;
  private lastFireHp = 10;
  private lastSeasonTheme: SeasonTheme | null = null;
  private wasSpotlight: SpotlightId | null = null;

  // Camera shake, and the moment the fight holds still when something heavy lands
  private shakeTimer = 0;
  private shakeDuration = 0;
  private shakeIntensity = 0;
  private hitstopTimer = 0;
  private lastFireJolt = 0;
  private bossInWoods: BossInWoods;

  // Camera controls & multi-touch state
  /** Set once the player zooms or pans; null means automatic framing. */
  private userView: BoardCamera | null = null;
  private autoView: BoardCamera | null = null;
  private mapDistance = 0;
  /** The player's view, set aside while a spotlight frames something. */
  private heldView: BoardCamera | null = null;
  private arrowArea: Box | null = null;
  private arrowBlock: Box | undefined;
  private arrowAreaAge = 0;
  private boardFit: ReturnType<typeof fitBoard> | null = null;
  private coverWindow: { top: number; bottom: number } | null = null;
  private boardWidth = 1;
  private boardHeight = 1;
  private fitRevision = '';
  private networkVisible = false;
  private entryShift = new THREE.Vector2();
  private cameraPhase: GamePhase | null = null;
  private cameraTarget = new THREE.Vector3();
  private entryStart: number | null = null;
  private entryDuration = ENTRY_DURATION;
  private entryPosition = new THREE.Vector3();
  private entryTarget = new THREE.Vector3();
  private cachedRelicKey = '';
  private cachedRelicPositions: GridPos[] = [];
  private firstTowerHelp = true;
  private keysDown = new Set<string>();
  private interactionBlocked = false;
  private keyboardTile: GridPos | null = null;
  private suppressedHover: { pos: GridPos; uid: string } | null = null;
  private activePointers = new Map<number, { x: number; y: number; pointerType: string }>();
  private isPanning = false;
  private panPointerId: number | null = null;
  private panLast = { x: 0, y: 0 };
  private pinchLast = { x: 0, y: 0, distance: 0 };
  private isPinching = false;
  private hadMultiTouch = false;
  private pointerDownPos = { x: 0, y: 0 };
  private pointerMovedDist = 0;
  private tempOffsetDir = new THREE.Vector3();

  // Raycasting
  private raycaster = new THREE.Raycaster();
  private viewProbe = new THREE.Vector3();
  private hoveredBuilding: GridPos | null = null;
  private pointerNdc = new THREE.Vector2();
  private groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.1);
  private tempBg = new THREE.Color();
  private tempIntersect = new THREE.Vector3();

  // Loop & snapshots
  private rafId = 0;
  private lastFrameMs = 0;
  private elapsedTime = 0;
  private snapshotAccum = 0;
  private lastSnapshotPhase: GamePhase | null = null;
  private perfHook: {
    enabled: boolean;
    samples: number;
    simMs: number;
    lightMapMs: number;
    syncMs: number;
    effectsMs: number;
    shadowMs: number;
    postMs: number;
    totalCpuMs: number;
    calls: number;
    triangles: number;
    geometries: number;
    textures: number;
    programs: number;
    phase: GamePhase;
    enemies: number;
    lights: number;
    quality?: QualityTier;
    dpr?: number;
    startGame?: () => void;
    startNight?: (day?: number) => boolean;
    selectFirstCard?: () => void;
    getPassStats?: () => Record<string, unknown>;
    getSceneBreakdown?: () => Record<string, unknown>;
  } | null = null;
  private hoverPreviewKey = '';
  private hoverPreviewSourcePlan: WavePlan | null = null;
  private hoverPreviewPlan: WavePlan | null = null;
  private focusedLane: EdgeSide | null = null;
  private focusedPlanSource: WavePlan | null = null;
  private focusedPlan: WavePlan | null = null;
  private worldRevision = 0;
  private lastGlbAttachVersion = -1;
  private validTilesCacheKey = '';
  private cachedValidTiles: GridPos[] = [];
  private cachedLinkTiles: GridPos[] = [];
  private cachedRouteTiles: GridPos[] = [];
  private forecastKey = '';
  private overlayWavePlan: WavePlan | null = null;
  private disposed = false;
  private contextLost = false;
  private resizeObserver: ResizeObserver | null = null;

  constructor(
    container: HTMLElement,
    sim: DioramaSim,
    callbacks: DioramaCallbacks
  ) {
    this.container = container;
    this.sim = sim;
    this.callbacks = callbacks;

    this.isCoarsePointer =
      typeof window !== 'undefined' && Boolean(window.matchMedia?.('(pointer: coarse)').matches);
    this.qualityTier = this.isCoarsePointer ? 'balanced' : 'high';
    this.motionPreference = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    this.reducedMotion = Boolean(this.motionPreference?.matches);
    const maxDpr = this.getEffectiveMaxDpr();

    this.renderer = new THREE.WebGLRenderer({
      antialias: false,
      alpha: false,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, maxDpr));
    this.renderer.toneMapping = THREE.NoToneMapping;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.style.touchAction = 'none';
    this.renderer.domElement.style.cursor = 'pointer';
    this.renderer.domElement.tabIndex = 0;
    this.renderer.domElement.setAttribute('aria-label', 'Woodland map. Use the arrow keys to choose a tile, Enter to act, and Escape to cancel.');
    this.container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = DAY_BG.clone();

    const width = Math.max(1, container.clientWidth);
    const height = Math.max(1, container.clientHeight);
    this.camera = new THREE.PerspectiveCamera(26, width / height, 0.5, 140);
    this.renderer.setSize(width, height, false);

    this.sharedUniforms = createSharedUniforms();
    this.envMaps = createPainterlyEnvMaps();
    this.shadowPass = new ShadowMapPass(this.isCoarsePointer);

    const drawSize = this.renderer.getDrawingBufferSize(new THREE.Vector2());
    this.postProcess = new PostProcessPipeline(
      this.renderer,
      drawSize.x,
      drawSize.y,
      this.isCoarsePointer
    );
    this.postProcess.followLight(this.sharedUniforms.uLightMap);
    this.postProcess.followDetail(this.sharedUniforms.uClose);

    this.sharedUniforms.uEnvMapDay.value = this.envMaps.dayTex;
    this.sharedUniforms.uEnvMapNight.value = this.envMaps.nightTex;
    this.sharedUniforms.uHasEnvMap.value = 1.0;
    this.sharedUniforms.uShadowMap.value = this.shadowPass.depthTexture;
    this.sharedUniforms.uShadowTexelSize.value.set(
      1 / this.shadowPass.resolution,
      1 / this.shadowPass.resolution
    );
    this.sharedUniforms.uHasShadowMap.value = 1.0;

    this.lightMap = new LightMapField();
    this.sharedUniforms.uLightMap.value = this.lightMap.texture;
    bindInkLightMap(this.lightMap.texture);
    this.effects = new EffectsManager(this.sharedUniforms);
    this.storyCritters = new StoryCritters(this.sharedUniforms);
    this.bossInWoods = new BossInWoods(this.sharedUniforms);

    this.tileGroup.name = 'tile_layer';
    this.unitGroup.name = 'unit_layer';
    this.markLayer.add(...Object.values(this.marks), this.pathLabelLayer, this.hitMarksLayer);
    this.effects.group.add(this.markLayer);
    this.cliffLayer.name = 'painterly_cliff_layer';
    this.pathheadArchLayer.name = 'pathhead_arch_layer';
    this.previewEnemyLayer.name = 'wave_preview_enemy_layer';
    this.spotlightRaiders = new SpotlightRaiders({
      uniforms: this.sharedUniforms,
      place: (pos) => {
        const { x, z } = gridToWorld(pos.x, pos.y);
        return new THREE.Vector3(x, this.getElevationAtContinuous(pos.x, pos.y), z);
      },
      isLit: (enemy) => this.sim.isEnemyLit?.(enemy) ?? true,
      arrive: (at) => this.inkWorld.puff(at),
    });
    this.batchGroup.name = 'static_detail_batches';
    this.scene.add(this.tileGroup, this.terrainAccents, this.batchGroup, this.cliffLayer, this.pathheadArchLayer, this.unitGroup, this.storyCritters.group, this.previewEnemyLayer, this.spotlightRaiders.group, this.inkWorld.root, this.effects.group, this.bossInWoods.card);

    this.rebuildWorld();
    this.updateCameraTransform(0);
    this.bindEvents();
    boardUi.controls = this.boardControls;

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(this.container);

    // Emit initial snapshot immediately
    this.callbacks.onSnapshot();

    if (typeof window !== 'undefined' && (window as unknown as { __UNFADED_WOOD_PERF_ENABLE__?: boolean }).__UNFADED_WOOD_PERF_ENABLE__) {
      const sim = this.sim as Sim;
      this.postProcess.lastPassStats.enabled = true;
      const gl = this.renderer.getContext();
      const dbg = gl.getExtension('WEBGL_debug_renderer_info');
      const gpuRenderer = dbg ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL)) : 'unknown';
      this.perfHook = {
        enabled: true,
        samples: 0,
        simMs: 0,
        lightMapMs: 0,
        syncMs: 0,
        effectsMs: 0,
        shadowMs: 0,
        postMs: 0,
        totalCpuMs: 0,
        calls: 0,
        triangles: 0,
        geometries: 0,
        textures: 0,
        programs: 0,
        phase: this.sim.phase,
        enemies: 0,
        lights: 0,
        startGame: () => sim.startGame(9003),
        startNight: (day) => playPerfNight(sim, day),
        selectFirstCard: () => {
          const first = this.sim.hand[0];
          if (first) sim.selectCard?.(first.uid);
        },
        getPassStats: () => ({
          ...this.postProcess.lastPassStats,
          gpuRenderer,
        }),
        getSceneBreakdown: () => {
          const countGroup = (root: THREE.Object3D | null) => {
            if (!root) return { meshes: 0, outlines: 0, sprites: 0, tris: 0, hidden: 0 };
            let meshes = 0;
            let outlines = 0;
            let sprites = 0;
            let tris = 0;
            let hidden = 0;
            const walk = (o: THREE.Object3D, vis: boolean) => {
              const v = vis && o.visible;
              if ((o as THREE.Mesh).isMesh) {
                if (!v) {
                  hidden++;
                } else {
                  meshes++;
                  if (o.name === 'ink_outline' || o.name === 'ink_edges') outlines++;
                  const g = (o as THREE.Mesh).geometry;
                  if (g) {
                    const cnt = g.index ? g.index.count : (g.attributes.position?.count ?? 0);
                    tris += Math.round(cnt / 3);
                  }
                }
              } else if ((o as THREE.Sprite).isSprite && v) {
                sprites++;
              }
              for (let i = 0; i < o.children.length; i++) walk(o.children[i], v);
            };
            walk(root, true);
            return { meshes, outlines, sprites, tris, hidden };
          };
          return {
            base: countGroup(this.dioramaBase),
            tiles: countGroup(this.tileGroup),
            units: countGroup(this.unitGroup),
            effects: countGroup(this.effects.group),
          };
        },
      };
      (window as unknown as Record<string, unknown>).__UNFADED_WOOD_PERF__ = this.perfHook;
    }

    this.lastFrameMs = performance.now();
    this.rafId = requestAnimationFrame(this.loop);
  }

  public setNetworkVisible(visible: boolean): void {
    this.networkVisible = visible;
  }

  /** Lighting for everything in the scene, from day (0) to night (1). With the Fire out, nothing is lit at all. */
  private showLight(night: number, out = false): number {
    this.nightShown = night;
    this.sharedUniforms.uNightFactor.value = night;
    this.sharedUniforms.uNightSweep.value = night;
    this.scene.background = this.tempBg.copy(DAY_BG).lerp(NIGHT_BG, night);
    if (out !== this.lampsOut) {
      this.lampsOut = out;
      const map = out ? this.noLight : this.lightMap.texture;
      this.sharedUniforms.uLightMap.value = map;
      bindInkLightMap(map);
      this.postProcess.setDrowned(out);
      this.effects.group.visible = !out;
      if (out) this.findLamps();
      for (const lamp of this.lamps) lamp.visible = !out;
    }
    return night;
  }

  /** Flames and bulbs, which glow whatever the light around them. */
  private findLamps(): void {
    this.lamps = [];
    const walk = (node: THREE.Object3D, inAnimal: boolean): void => {
      if (!node.visible || node === this.effects.group) return;
      const mat = (node as THREE.Mesh).material as THREE.ShaderMaterial | undefined;
      // Animals keep their eyes, but not their lamplight
      const alive = node === this.unitGroup || node === this.storyCritters.group || inAnimal;
      if (mat?.blending === THREE.AdditiveBlending || (!alive && mat?.uniforms?.uAlwaysLit?.value > 0.5)) this.lamps.push(node);
      for (const child of node.children) walk(child, alive);
    };
    walk(this.scene, false);
  }

  /** After a loss the board stays drowned in ink, unless the player asks to see it. */
  public setInspecting(inspecting: boolean, raider: EnemyKind | null = null): void {
    this.inspecting = inspecting;
    this.lookingBackAt = inspecting ? raider : null;
  }

  /** At dusk and dawn, let one painting run into the other instead of fading. */
  private turnLight(dt: number): void {
    const { phase } = this.sim;
    if (phase !== 'GAME_OVER') this.inspecting = false;
    const look: Look = phase === 'NIGHT_PHASE' ? 'night' : phase === 'GAME_OVER' && !this.inspecting ? 'out' : 'day';
    const played = look !== 'day' || phase === 'DAWN_PHASE' || phase === 'VICTORY' || phase === 'GAME_OVER';
    const show = (l: Look) => () => this.showLight(l === 'day' ? 0 : 1, l === 'out');
    if (look !== this.look) {
      const from = this.look;
      this.look = look;
      const fire = this.sim.firePos ?? FIRE_POS;
      const { x, z } = gridToWorld(fire.x, fire.y);
      this.turn = played && !this.reducedMotion && this.qualityTier !== 'low'
        ? {
          progress: 0, seconds: look === 'out' ? DROWN_SECONDS : look === 'night' ? DUSK_SECONDS : DAWN_SECONDS,
          ink: look !== 'day', drowns: look === 'out', fireX: x, fireZ: z,
          showBefore: show(from), showAfter: show(look),
        }
        : null;
    }
    if (this.turn) {
      this.turn.progress += Math.min(dt, 0.05) / this.turn.seconds;
      if (this.turn.progress >= (this.turn.ink && !this.turn.drowns ? DUSK_DRY : 1)) this.turn = null;
    }
    if (this.turn) return;
    // Slower devices, reduced motion and leaving a run keep the plain fade
    const target = Number(look !== 'day');
    if (look === 'out' || Math.abs(this.sim.nightFactor - target) < 0.02) show(look)();
    else this.showLight(this.sim.nightFactor);
  }

  /** Raiders wait until the dark has finished coming in, whichever way this device shows it. */
  private nightIsFalling(): boolean {
    return this.sim.phase === 'NIGHT_PHASE' && (this.look !== 'night' || (this.turn ? this.turn.progress < 1 : this.sim.nightFactor < 0.98));
  }

  /** Shadows swing round slowly while the light turns. */
  private keyLightNight(): number {
    if (!this.turn) return this.nightShown;
    const eased = THREE.MathUtils.smoothstep(this.turn.progress, 0, 1);
    return this.turn.drowns ? 1 : this.turn.ink ? eased : 1 - eased;
  }

  public captureBoard(): string {
    const previous = this.markLayer.visible;
    this.markLayer.visible = false;
    // A lost run is remembered as it looked by daylight
    const { nightShown, lampsOut } = this;
    if (this.look === 'out') this.showLight(0);
    try {
      this.postProcess.render(this.scene, this.camera, this.nightShown, this.elapsedTime);
      return this.renderer.domElement.toDataURL('image/png');
    } finally {
      this.markLayer.visible = previous;
      this.showLight(nightShown, lampsOut);
    }
  }

  public resetCamera(): void {
    this.fitRevision = "";
    this.userView = null;
    this.heldView = null;
    this.entryStart = null;
  }

  private readonly boardControls: BoardControls = {
    zoomIn: () => this.zoomBy(1 / ZOOM_STEP),
    zoomOut: () => this.zoomBy(ZOOM_STEP),
    focus: (x, z) => {
      if (this.mapInputBlocked()) return;
      this.setView({ x, z, distance: this.getBaseCameraDistance() });
    },
  };

  private currentView(): BoardCamera {
    return this.userView ?? this.autoView ?? { x: 0, z: 0, distance: this.getBaseCameraDistance() };
  }

  private getZoomRange(): { min: number; max: number } {
    const auto = this.autoView?.distance ?? this.mapDistance;
    const closest = getDistanceForTilePixels(MAX_TILE_PX, this.tempOffsetDir, this.camera.fov, this.boardHeight);
    return { min: Math.min(closest, auto), max: Math.max(this.mapDistance, auto * 1.15) };
  }

  /** Take the camera over from automatic framing. */
  private setView(view: BoardCamera): void {
    if (!PLAYING_PHASES.has(this.sim.phase) || !this.autoView) return;
    const { min, max } = this.getZoomRange();
    this.entryStart = null;
    this.userView = clampCamera(view, min, max);
    this.updateCameraTransform(this.elapsedTime);
  }

  /** Vector from the camera target to the ground under a screen point. */
  private groundOffset(clientX: number, clientY: number): { x: number; z: number } | null {
    const rect = this.renderer.domElement.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;
    this.pointerNdc.set((clientX - rect.left) / rect.width * 2 - 1, 1 - (clientY - rect.top) / rect.height * 2);
    this.raycaster.setFromCamera(this.pointerNdc, this.camera);
    this.groundPlane.constant = -GROUND_Y;
    if (!this.raycaster.ray.intersectPlane(this.groundPlane, this.tempIntersect)) return null;
    return { x: this.tempIntersect.x - this.cameraTarget.x, z: this.tempIntersect.z - this.cameraTarget.z };
  }

  /** Zoom by a distance factor, holding the ground under `at` still. */
  private zoomBy(factor: number, at?: { x: number; y: number }): void {
    if (this.mapInputBlocked()) return;
    const view = this.currentView();
    const { min, max } = this.getZoomRange();
    const distance = THREE.MathUtils.clamp(view.distance * factor, min, max);
    if (Math.abs(distance - view.distance) < 1e-4) return;
    const offset = at ? this.groundOffset(at.x, at.y) : null;
    const keep = 1 - distance / view.distance;
    this.setView({ x: view.x + (offset?.x ?? 0) * keep, z: view.z + (offset?.z ?? 0) * keep, distance });
  }

  /** Move the ground from one screen point to another, optionally zooming. */
  private dragView(from: { x: number; y: number }, to: { x: number; y: number }, factor = 1): void {
    const view = this.currentView();
    const before = this.groundOffset(from.x, from.y);
    const after = this.groundOffset(to.x, to.y);
    if (!before || !after) return;
    const { min, max } = this.getZoomRange();
    const distance = THREE.MathUtils.clamp(view.distance * factor, min, max);
    const scale = distance / view.distance;
    this.setView({ x: view.x + before.x - after.x * scale, z: view.z + before.z - after.z * scale, distance });
  }

  private isCompactScreen(): boolean {
    return this.boardWidth <= 640 || this.boardHeight <= 520;
  }

  private getSleepingRelicPositions(): GridPos[] {
    if (this.sim.relicAwake) return [];
    const key = `${this.worldRevision}|awake:0`;
    if (key !== this.cachedRelicKey) {
      this.cachedRelicKey = key;
      this.cachedRelicPositions = [];
      for (const row of this.sim.grid) {
        for (const tile of row) {
          if (tile.relic) this.cachedRelicPositions.push(tile.gridPos);
        }
      }
    }
    return this.cachedRelicPositions;
  }

  private syncEdgeArrows(): void {
    if (this.sim.phase !== 'DAY_PHASE') {
      boardUi.setArrows([]);
      this.arrowAreaAge = 0;
      return;
    }
    // Measuring the HUD forces layout, so only do it a few times a second.
    if (this.arrowAreaAge-- <= 0 || !this.arrowArea) {
      this.arrowAreaAge = 15;
      const root = this.container.parentElement ?? document;
      const viewport = getBoardViewport(this.boardWidth, this.boardHeight, root);
      const header = root.querySelector('.hud-top-bar')?.getBoundingClientRect();
      const bottomZone = root.querySelector('.hud-bottom-zone')?.getBoundingClientRect();
      const landscape = this.boardWidth > this.boardHeight && this.boardHeight <= 520;
      // Phones show only the reset button, and only once the map has moved
      this.arrowBlock = ['.hud-zoom', '.reset-view'].map((name) => root.querySelector(name)?.getBoundingClientRect()).find((box) => box?.width);
      this.arrowArea = {
        left: viewport.left,
        right: this.boardWidth - viewport.right,
        top: header?.bottom ? header.bottom + 4 : viewport.top,
        bottom: !landscape && bottomZone?.height ? bottomZone.top - 4 : this.boardHeight - viewport.bottom,
      };
    }
    const point = this.viewProbe;
    const area = this.arrowArea;
    const arrows = getEdgeArrows(this.effects.getWavePreviewFigures().map(figure => {
      point.set(figure.x, 1.6, figure.z).project(this.camera);
      return {
        kind: figure.kind,
        count: figure.count,
        x: (1 + point.x) * 0.5 * this.boardWidth,
        y: (1 - point.y) * 0.5 * this.boardHeight,
        worldX: figure.x,
        worldZ: figure.z,
      };
    }), area, this.isCompactScreen(), this.arrowBlock);
    boardUi.setArrows(arrows);
  }

  public forceSnapshot(): void {
    this.callbacks.onSnapshot();
  }

  public whenAssetsReady(): Promise<void> {
    return waitForPendingGlbLoads();
  }

  public setFocusedLane(edge: EdgeSide | null): void {
    if (this.focusedLane === edge) return;
    this.focusedLane = edge;
    this.focusedPlanSource = null;
    this.focusedPlan = null;
  }

  public setInteractionBlocked(blocked: boolean): void {
    if (this.interactionBlocked === blocked) return;
    this.interactionBlocked = blocked;
    this.renderer.domElement.tabIndex = blocked ? -1 : 0;
    if (blocked) this.clearBoardInput();
  }

  public refreshWorld(): void {
    this.clearBoardInput(false);
    this.setFocusedLane(null);
    this.entryStart = null;
    this.rebuildWorld(true);
    this.forceSnapshot();
  }

  public setCoverWindow(top: number, bottom: number): void {
    this.coverWindow = { top, bottom };
  }

  private getBaseCameraDistance(): number {
    if (this.sim.phase !== 'TITLE' && this.autoView) return (this.userView ?? this.autoView).distance;
    const aspect = Math.max(0.42, this.camera.aspect);
    if (this.sim.phase === 'TITLE') {
      // Frame the clearing within the gap, even when a long note wraps.
      const gap = this.coverWindow ? this.coverWindow.bottom - this.coverWindow.top : this.boardHeight;
      const fitHeight = 10 * this.boardHeight / Math.max(1, gap);
      const fitWidth = aspect < 0.85 ? 24 / aspect : 30 / aspect;
      return Math.min(56, Math.max(25, fitWidth, fitHeight));
    }
    if (aspect < 0.85) {
      const desiredWidth = 9.2;
      const tanHalfFov = Math.tan(THREE.MathUtils.degToRad(this.camera.fov * 0.5));
      return Math.min(52, Math.max(30, desiredWidth / (2 * tanHalfFov * aspect)));
    }
    const scale = aspect < 1.55 ? 1.55 / aspect : 1.0;
    return Math.min(48, 33.2 * scale);
  }

  // Selecting a card is not the only thing that changes which tiles are legal.
  private get placementRevision(): string {
    const s = this.sim;
    return [this.worldRevision, s.day, s.selectedCardUid, s.playsLeft].join('|');
  }

  private getSpotlightTargets(id: SpotlightId): { tiles: GridPos[]; pad: number } | null {
    const fire = this.sim.firePos ?? FIRE_POS;
    const pathTiles = this.sim.pathheads?.[0]?.tiles ?? [];
    const archTiles = (this.sim.pathheads ?? []).flatMap((th) => th.tiles[0] ? [th.tiles[0]] : []);
    if (id === 'relics') {
      const tiles = this.getSleepingRelicPositions();
      return tiles.length ? { tiles, pad: 1.45 } : null;
    }
    if (id === 'fire') {
      // The clearing's far side too, so the light isn't cut off by the edge of the screen
      const far = archTiles[0] ? [{ x: 2 * fire.x - archTiles[0].x, y: 2 * fire.y - archTiles[0].y }] : [];
      return { tiles: [fire, ...archTiles, ...far], pad: 0.7 };
    }
    if (id === 'mole') {
      const moles = this.sim.getMoleSurfaceTiles?.(true) ?? [];
      return moles.length ? { tiles: [...moles, ...archTiles.slice(0, 1)], pad: 2.2 } : null;
    }
    if (id === 'boar') {
      return archTiles.length ? { tiles: pathTiles.slice(0, 4), pad: 1.9 } : null;
    }
    if (id === 'pale_stag') {
      const snuffed = this.sim.getDimmedLights?.(true) ?? [];
      if (snuffed.length) return { tiles: [...snuffed, fire], pad: 1.7 };
      const lanterns = this.sim.grid.flat().filter((t) => t.tileId === 'lantern').map((t) => t.gridPos);
      return { tiles: [fire, ...lanterns], pad: 1.8 };
    }
    if (id === 'root_brute') {
      const route = this.cachedBossPreview?.route ?? [];
      return { tiles: [...(route.length ? route : archTiles), fire], pad: 1.5 };
    }
    return null;
  }

  private updateBoardFit(width: number, height: number): void {
    this.boardWidth = width;
    this.boardHeight = height;
    const portraitBlend = THREE.MathUtils.clamp((0.85 - this.camera.aspect) / 0.35, 0, 1);
    this.tempOffsetDir.copy(ISO_OFFSET_DIR).lerp(PORTRAIT_OFFSET_DIR, portraitBlend).normalize();
    const { grid } = this.sim;
    const spotlight = this.sim.phase === 'DAY_PHASE' ? boardUi.getSpotlight() : null;
    const root = this.container.parentElement ?? document;
    const spotlightTarget = spotlight ? this.getSpotlightTargets(spotlight) : null;
    if (spotlightTarget && spotlightTarget.tiles.length > 0) {
      const { pad, tiles } = spotlightTarget;
      const tourPoints = tiles.flatMap((pos) => {
        const { x, z } = gridToWorld(pos.x, pos.y);
        const top = this.getElevationAtContinuous(pos.x, pos.y) + 1.05;
        return [
          new THREE.Vector3(x - pad, 0, z - pad),
          new THREE.Vector3(x + pad, 0, z + pad),
          new THREE.Vector3(x - pad, top, z + pad),
          new THREE.Vector3(x + pad, top, z - pad),
        ];
      });
      const tipBox = root.querySelector('.hud-bottom-zone')?.getBoundingClientRect();
      const viewport = {
        left: 24,
        right: 24,
        top: 24,
        bottom: Math.max(120, tipBox?.height ? tipBox.height + 24 : 180),
      };
      this.boardFit = fitBoard(tourPoints, this.tempOffsetDir, this.camera.fov, width, height, viewport);
      this.autoView = toGroundCamera(this.boardFit, this.tempOffsetDir);
      this.mapDistance = toGroundCamera(
        fitBoard(getMapBounds(), this.tempOffsetDir, this.camera.fov, width, height, viewport), this.tempOffsetDir).distance;
      this.arrowAreaAge = 0;
      return;
    }
    const card = this.sim.phase === 'DAY_PHASE' ? this.getSelectedCard() : undefined;
    // Phones move in on the light, the path and the marked spots, so things are big enough to see
    const close = Math.min(width, height) <= 520;
    const points = getBoardBounds(grid, pos =>
      Boolean((!close && (this.sim.isPlanningPointLit?.(pos) || (grid[pos.y][pos.x].relic && !this.sim.relicAwake))) || (card && this.checkPlacement(pos, card).valid)),
      this.sim.pathheads, close);
    const viewport = getBoardViewport(width, height, root);
    this.boardFit = fitBoard(points, this.tempOffsetDir, this.camera.fov, width, height, viewport);
    const whole = toGroundCamera(this.boardFit, this.tempOffsetDir);
    this.autoView = getDefaultCamera(whole, this.tempOffsetDir, this.camera.fov, height,
      getMinTilePixels(width, height, viewport, this.sim.phase === 'DAY_PHASE'));
    if (close && this.autoView !== whole) {
      // It does not all fit at a size worth looking at: the lit village first, then the Fire, then the next path
      const show = (tiles: TileNode[]) => {
        const corners = [-TILE_SIZE / 2, TILE_SIZE / 2];
        const spots = tiles.flatMap(({ gridPos: p }) => {
          const { x, z } = gridToWorld(p.x, p.y);
          return corners.flatMap(dx => corners.map(dz => new THREE.Vector3(x + dx, 0, z + dz)));
        });
        this.autoView = showPoints(this.autoView!, spots, this.tempOffsetDir, this.camera.fov, width, height, viewport);
      };
      const tiles = grid.flat();
      show(tiles.filter(tile => tile.isConnectedToFire));
      show(tiles.filter(tile => tile.tileId === 'fire'));
      if (card?.tileId === 'path') show(tiles.filter(tile => this.checkPlacement(tile.gridPos, card).valid));
    }
    this.mapDistance = toGroundCamera(
      fitBoard(getMapBounds(), this.tempOffsetDir, this.camera.fov, width, height, viewport), this.tempOffsetDir).distance;
    this.arrowAreaAge = 0;
  }

  /** Only what matters most: a boss stopped, or the Fire hit. If every hit did this, none would feel heavy. */
  private holdStill(seconds: number): void {
    if (!this.reducedMotion) this.hitstopTimer = Math.max(this.hitstopTimer, seconds);
  }

  private triggerShake(intensity: number, duration: number): void {
    if (this.reducedMotion || duration <= 0 || intensity <= 0) return;
    if (intensity >= this.shakeIntensity || this.shakeTimer <= 0) {
      this.shakeIntensity = intensity;
      this.shakeDuration = duration;
      this.shakeTimer = duration;
    }
  }

  private syncPathheadArches(plan: WavePlan): void {
    const heads = this.sim.pathheads ?? [];
    if (!heads.length) {
      if (this.pathheadArchLayer.children.length > 0) {
        disposeObject3D(this.pathheadArchLayer);
        this.pathheadArchLayer.clear();
        this.lastPathheadArchKey = '';
      }
      return;
    }
    const bossByTip = new Map<string, string>();
    for (const grp of plan.groups) {
      const k = `${grp.spawnTile.x},${grp.spawnTile.y}`;
      const bossKind = Object.keys(grp.enemyCounts).find(isBossKind);
      if (bossKind) bossByTip.set(k, BOSS_SPECS[bossKind].accent);
    }
    const key =
      `${this.worldRevision}|` +
      heads
        .map((th) => {
          const t0 = th.tiles[0];
          const t1 = th.tiles[1];
          const accent = t0 ? bossByTip.get(`${t0.x},${t0.y}`) ?? '#B24232' : '#B24232';
          return `${th.id}:${t0?.x ?? -1},${t0?.y ?? -1}:${t1?.x ?? -1},${t1?.y ?? -1}:${accent}`;
        })
        .join('|');
    if (key === this.lastPathheadArchKey) return;
    this.lastPathheadArchKey = key;

    while (this.pathheadArchLayer.children.length > 0) {
      const child = this.pathheadArchLayer.children[0];
      this.pathheadArchLayer.remove(child);
      disposeObject3D(child);
    }

    for (const th of heads) {
      if (!th.tiles.length) continue;
      const tip = th.tiles[0];
      const prev = th.tiles[1] ?? this.sim.firePos;
      const dx = prev.x - tip.x;
      const dy = prev.y - tip.y;
      const len = Math.hypot(dx, dy) || 1;
      const nx = dx / len;
      const ny = dy / len;
      const w = gridToWorld(tip.x, tip.y);
      const groundY = this.getElevationAtContinuous(tip.x, tip.y);
      const accentHex = bossByTip.get(`${tip.x},${tip.y}`) ?? '#B24232';
      const arch = buildPathheadArch(this.sharedUniforms, accentHex);
      // Sit just toward the outer entry side of the tip tile so enemies walk cleanly through it.
      arch.position.set(w.x - nx * 0.24, groundY, w.z - ny * 0.24);
      arch.rotation.y = Math.atan2(nx, ny);
      this.pathheadArchLayer.add(arch);
    }
    this.shadowPass.invalidateCache();
  }

  private updateCameraTransform(time: number): void {
    const isTitle = this.sim.phase === 'TITLE';
    const fromTitle = this.cameraPhase === 'TITLE' && this.sim.phase === 'DAY_PHASE';
    if (fromTitle) {
      this.resetCamera();
    }
    const spotlight = this.sim.phase === 'DAY_PHASE' ? boardUi.getSpotlight() : null;
    const spotlightChanged = spotlight !== this.wasSpotlight;
    if (spotlightChanged) {
      // The spotlight borrows the camera, then hands back the player's zoom and place
      if (!this.wasSpotlight) this.heldView = this.userView;
      this.userView = spotlight ? null : this.heldView;
      this.wasSpotlight = spotlight;
      this.fitRevision = '';
    }
    if (this.sim.phase === 'DAY_PHASE' || this.sim.phase === 'NIGHT_PHASE' || this.lookingBackAt) {
      // The panels arrive a moment after the phase changes, and the map fits the room they leave
      const hud = this.container.parentElement;
      const panels = ['.hud-night-bar', '.hud-inspect-bar', '.is-guide', '.hud-forecast', '.hud-tip'].map((name) => Number(!!hud?.querySelector(name))).join('');
      const revision = (this.sim.phase === 'DAY_PHASE' ? this.placementRevision : 'night') + panels + (spotlight ? `|sp:${spotlight}` : '');
      if (revision !== this.fitRevision && (!this.userView || spotlightChanged)) {
        if ((this.cameraPhase === 'DAY_PHASE' || this.lookingBackAt || spotlightChanged) && !this.reducedMotion) {
          this.entryStart = time;
          this.entryDuration = spotlightChanged ? 0.65 : ENTRY_DURATION;
          this.entryPosition.copy(this.camera.position);
          this.entryTarget.copy(this.cameraTarget);
        }
        this.entryShift.set(this.camera.view?.offsetX ?? 0, this.camera.view?.offsetY ?? 0);
        this.updateBoardFit(this.boardWidth, this.boardHeight);
        if (fromTitle && !this.reducedMotion && this.autoView) {
          // Gently glide in from a wider overview framing the clearing and both sleeping relics.
          const anchors = [this.sim.firePos ?? FIRE_POS, ...this.getSleepingRelicPositions()];
          let sumX = 0;
          let sumZ = 0;
          for (const p of anchors) {
            const w = gridToWorld(p.x, p.y);
            sumX += w.x;
            sumZ += w.z;
          }
          const midX = sumX / anchors.length;
          const midZ = sumZ / anchors.length;
          const startDist = Math.min(52, Math.max(this.autoView.distance * 1.24, this.mapDistance * 0.96));
          this.entryStart = time;
          this.entryDuration = 1.0;
          this.entryTarget.set(midX, GROUND_Y, midZ);
          this.entryPosition.set(
            midX + this.tempOffsetDir.x * startDist,
            GROUND_Y + this.tempOffsetDir.y * startDist,
            midZ + this.tempOffsetDir.z * startDist,
          );
        }
        this.fitRevision = revision;
      }
    }
    this.cameraPhase = this.sim.phase;
    const dist = this.getBaseCameraDistance();
    let swayX = 0;
    let swayZ = 0;
    if (isTitle && !this.reducedMotion) {
      swayX = Math.sin(time * 0.24) * 1.4;
      swayZ = Math.cos(time * 0.19) * 0.7;
    }

    let shakeX = 0;
    let shakeY = 0;
    let shakeZ = 0;
    if (this.shakeTimer > 0 && this.shakeDuration > 0) {
      const decay = this.shakeTimer / this.shakeDuration;
      const amp = this.shakeIntensity * decay * 0.45;
      shakeX = Math.sin(time * 67.0) * amp;
      shakeY = Math.cos(time * 59.0) * amp * 0.6;
      shakeZ = Math.sin(time * 73.0 + 1.2) * amp;
    }

    const view = !isTitle && this.autoView ? this.userView ?? this.autoView : null;
    boardUi.setMoved(!!this.userView);
    if (view) this.cameraTarget.set(view.x, GROUND_Y, view.z);
    else this.cameraTarget.copy(DEFAULT_TARGET);
    this.cameraTarget.x += shakeX;
    this.cameraTarget.y += shakeY;
    this.cameraTarget.z += shakeZ;
    this.camera.position.set(
      this.cameraTarget.x + this.tempOffsetDir.x * dist + swayX,
      this.cameraTarget.y + this.tempOffsetDir.y * dist,
      this.cameraTarget.z + this.tempOffsetDir.z * dist + swayZ
    );
    let entryProgress = 1;
    if (!isTitle && this.entryStart !== null) {
      const t = Math.min(1, (time - this.entryStart) / this.entryDuration);
      entryProgress = 1 - (1 - t) ** 3;
      this.camera.position.lerp(this.entryPosition, 1 - entryProgress);
      this.cameraTarget.lerp(this.entryTarget, 1 - entryProgress);
      if (t === 1) {
        this.entryStart = null;
        this.entryDuration = ENTRY_DURATION;
      }
    }
    const { boardWidth: width, boardHeight: height } = this;
    const shiftX = isTitle ? 0 : THREE.MathUtils.lerp(this.entryShift.x, this.boardFit?.viewShiftX ?? 0, entryProgress);
    // On the cover, center the Fire between the lettering and the title panel.
    const shift = isTitle
      ? (this.coverWindow ? (height - this.coverWindow.top - this.coverWindow.bottom) / 2 : 0)
      : THREE.MathUtils.lerp(this.entryShift.y, this.boardFit?.viewShiftY ?? 0, entryProgress);
    if (shiftX !== (this.camera.view?.offsetX ?? 0) || shift !== (this.camera.view?.offsetY ?? 0) || width !== this.camera.view?.width || height !== this.camera.view?.height) {
      this.camera.setViewOffset(width, height, shiftX, shift, width, height);
    }
    this.camera.lookAt(this.cameraTarget);
    this.camera.updateMatrixWorld();
  }

  getPerformance(): { quality: string; frameMs: number } {
    return { quality: this.qualityTier, frameMs: this.frameEmaMs };
  }

  private getEffectiveMaxDpr(): number {
    if (this.qualityTier === 'low') return this.isCoarsePointer ? this.lowDprCap : 1.0;
    if (this.qualityTier === 'balanced') return this.isCoarsePointer ? 1.25 : 1.5;
    return this.isCoarsePointer ? 1.5 : 2.0;
  }

  private applyQualityTier(next: QualityTier): void {
    this.qualityTier = next;
    this.postProcess.setQuality(next);
    this.smoothFor = 0;
    this.shadowPass.setResolution(1024);
    this.sharedUniforms.uShadowMap.value = this.shadowPass.depthTexture;
    this.sharedUniforms.uShadowTexelSize.value.set(
      1 / this.shadowPass.resolution,
      1 / this.shadowPass.resolution
    );
    this.handleResize();
  }

  private updateQualityGovernor(rawFrameMs: number, realDt: number): void {
    if (this.governorWarmup > 0) {
      this.governorWarmup -= realDt;
      return;
    }
    if (rawFrameMs <= 0 || rawFrameMs > 2500) return;
    const clamped = Math.min(250, rawFrameMs);
    this.frameEmaMs = this.frameEmaMs * 0.85 + clamped * 0.15;
    const downgradeMs = this.isCoarsePointer ? 36 : 42;
    const severeMs = 80;
    const neededStreak = this.frameEmaMs > severeMs ? 8 : this.isCoarsePointer ? 24 : 36;
    // One slow moment must not leave the picture soft for the rest of the run. Twice at most, so it never flickers
    this.smoothFor = this.frameEmaMs < 22 ? this.smoothFor + realDt : 0;
    if (!this.isCoarsePointer && this.qualityTier !== 'high' && this.sharpenTries > 0 && this.smoothFor > 6) {
      this.sharpenTries--;
      this.applyQualityTier('high');
      return;
    }
    if (this.frameEmaMs > downgradeMs) {
      this.slowFrameStreak++;
      if (this.slowFrameStreak >= neededStreak) {
        this.slowFrameStreak = 0;
        if (this.qualityTier === 'high') {
          this.applyQualityTier('balanced');
        } else if (this.qualityTier === 'balanced') {
          this.applyQualityTier('low');
        } else if (this.isCoarsePointer && this.frameEmaMs > 60 && this.lowDprCap > 0.85) {
          this.lowDprCap = 0.85;
          this.handleResize();
        }
      }
    } else {
      this.slowFrameStreak = Math.max(0, this.slowFrameStreak - 1);
    }
  }

  private handleResize(): void {
    if (this.disposed) return;
    const width = Math.max(1, this.container.clientWidth);
    const height = Math.max(1, this.container.clientHeight);
    this.camera.aspect = width / height;
    this.updateBoardFit(width, height);
    this.updateCameraTransform(this.elapsedTime);
    const maxDpr = this.getEffectiveMaxDpr();
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, maxDpr));
    this.renderer.setSize(width, height, false);
    const drawSize = this.renderer.getDrawingBufferSize(new THREE.Vector2());
    this.postProcess.setSize(drawSize.x, drawSize.y);
  }

  private rebuildWorld(force = false): void {
    const alreadyRendered = this.renderedGrid !== null;
    const sameSeedBase = !force && alreadyRendered && this.dioramaBase !== null && this.lastTerrainSeed === this.sim.seed;
    this.renderedGrid = this.sim.grid;
    this.validTilesCacheKey = '';
    this.forecastKey = '';
    this.hoverPreviewKey = '';
    this.hoverPreviewPlan = null;
    this.hoverPreviewSourcePlan = null;
    this.focusedPlanSource = null;
    this.overlayWavePlan = null;
    this.lastBossPreviewKey = '';
    this.cachedBossPreview = null;
    this.lastHitMarksKey = '';
    this.lastPathLabelKey = '';
    this.firstTowerHelp = !this.sim.grid.some((row) => row.some((tile) => TILE_SPECS[tile.tileId].category === 'tower'));
    this.lastFireHp = this.sim.fireHp;
    this.shakeTimer = this.hitstopTimer = 0;

    // Clear units
    for (const vis of this.enemyVisuals.values()) {
      this.unitGroup.remove(vis.group);
      disposeObject3D(vis.group);
    }
    this.enemyVisuals.clear();
    this.fallen.clear();
    this.inkWorld.clear();
    this.clearWavePreviewFigures();
    this.spotlightRaiders.clear();

    if (sameSeedBase) {
      // Same map seed as already built (e.g. clicking Play from the Title screen):
      // diff tiles in place and skip tearing down the base, river, meadow canvas, trees, and cliffs.
      this.updateBoardFit(Math.max(1, this.container.clientWidth), Math.max(1, this.container.clientHeight));
      this.syncTiles(this.elapsedTime);
      return;
    }

    this.lastTerrainSeed = null;
    if (alreadyRendered) {
      this.effects.group.remove(this.markLayer);
      this.scene.remove(this.effects.group);
      this.effects.dispose();
      this.effects = new EffectsManager(this.sharedUniforms);
      this.effects.group.add(this.markLayer);
      this.scene.add(this.effects.group);
      this.lightMap.dispose();
      this.lightMap = new LightMapField();
      this.sharedUniforms.uLightMap.value = this.lightMap.texture;
      bindInkLightMap(this.lightMap.texture);
      this.postProcess.resetHistory();
    }
    this.updateBoardFit(Math.max(1, this.container.clientWidth), Math.max(1, this.container.clientHeight));

    // Clear base
    if (this.dioramaBase) {
      this.scene.remove(this.dioramaBase);
      disposeObject3D(this.dioramaBase);
      this.dioramaBase = null;
    }

    // Clear tiles
    for (const entry of this.tileCache.values()) {
      this.tileGroup.remove(entry.visual.group);
      disposeObject3D(entry.visual.group);
    }
    this.tileCache.clear();

    this.fireSmokeAnchor = null;

    // Rebuild base & tiles
    this.dioramaBase = buildDioramaBase(this.sharedUniforms, this.sim.grid);
    this.dioramaBase.updateMatrixWorld(true);
    this.dioramaBase.matrixAutoUpdate = false;
    this.scene.add(this.dioramaBase);
    this.shadowPass.invalidateCache();
    this.worldRevision++;
    this.syncTiles(0);
  }

  private clearCliffLayer(): void {
    while (this.cliffLayer.children.length > 0) {
      const child = this.cliffLayer.children[0];
      this.cliffLayer.remove(child);
      const disposeMat = child.userData?.disposeCliffMaterial as (() => void) | undefined;
      disposeObject3D(child);
      disposeMat?.();
    }
    this.lastCliffLayoutKey = '';
  }

  private syncTiles(time: number): void {
    const grid = this.sim.grid;
    let geometryChanged = false;
    // The steps raiders walk, from the open end to the Fire
    const route = [...(this.sim.pathheads?.[0]?.tiles ?? []), this.sim.firePos ?? FIRE_POS];
    let anyBouncing = false;
    for (let y = 0; y < GRID_SIZE; y++) {
      const row = grid[y];
      for (let x = 0; x < GRID_SIZE; x++) {
        const tile = row[x];
        const bridgeRotKey =
          tile.tileId === 'bridge' ? Math.round(getBridgeRotationY(x, y, grid) * 100) : 0;
        const key = `${tile.tileId}|${tile.placed ? 1 : 0}|${tile.isCliff ? 1 : 0}${tile.isThorn ? 't' : ''}|${bridgeRotKey}`;
        const cacheId = `${x},${y}`;
        let entry = this.tileCache.get(cacheId);

        if (!entry || entry.key !== key) {
          geometryChanged = true;
          if (entry) {
            this.tileGroup.remove(entry.visual.group);
            disposeObject3D(entry.visual.group);
          }
          const visual = buildTileMesh(this.sharedUniforms, tile, grid, route);
          if (tile.isThorn) addThorns(visual.group, this.sharedUniforms, tile);
          // Keep empty meadow calm like a watercolor painting — matching spots illuminate when a card is selected.
          const world = gridToWorld(x, y);
          visual.group.position.set(world.x, 0, world.z);
          this.tileGroup.add(visual.group);

          entry = {
            key,
            visual,
            placedAtTime: tile.placedAtTime,
            baseY: 0,
          };
          this.tileCache.set(cacheId, entry);

          if (tile.tileId === 'fire') {
            this.sharedUniforms.uHearth.value.set(world.x + FIRE_PROP_OFFSET.x, world.z + FIRE_PROP_OFFSET.z);
          }
          if (tile.tileId === 'fire' && visual.animRefs.smokeAnchor) {
            const topY = Math.max(0.08, tile.elevation || 0.12);
            this.fireSmokeAnchor = new THREE.Vector3(
              world.x + FIRE_PROP_OFFSET.x + visual.animRefs.smokeAnchor.x,
              topY + visual.animRefs.smokeAnchor.y,
              world.z + FIRE_PROP_OFFSET.z + visual.animRefs.smokeAnchor.z
            );
          }
        }

        // Elastic drop-in bounce on newly placed tiles
        const age = this.sim.simTime - tile.placedAtTime;
        if (!this.reducedMotion && tile.placedAtTime > 0 && age >= 0 && age < 0.45) {
          const t = age / 0.45;
          const easeOutBack = 1 + 2.1 * Math.pow(t - 1, 3) + 1.1 * Math.pow(t - 1, 2);
          entry.visual.group.position.y = (1 - Math.min(1, t * 1.4)) * 0.65;
          entry.visual.group.scale.setScalar(0.55 + 0.45 * Math.max(0.1, easeOutBack));
          anyBouncing = true;
        } else {
          entry.visual.group.position.y = 0;
          entry.visual.group.scale.setScalar(1);
        }

        const refs = entry.visual.animRefs;
        if (
          refs.lanternPivot ||
          refs.flameGroup ||
          refs.lilyPads?.length ||
          refs.syncPath ||
          refs.glowHalos?.length ||
          refs.fireGlowHalo ||
          tile.tileId === 'fire' ||
          tile.tileId === 'lantern'
        ) {
          updateTileVisualState(entry.visual, tile, time, this.sim.nightFactor, route);
        }
      }
    }
    if (this.lastTerrainSeed !== this.sim.seed) {
      geometryChanged = true;
      this.lastTerrainSeed = this.sim.seed;
      while (this.terrainAccents.children.length > 0) {
        const child = this.terrainAccents.children[0];
        this.terrainAccents.remove(child);
        disposeObject3D(child);
      }
      // Natural watercolor terrain cues (readable from frame 1 without placeholder boxes)
      const ridgeEdgeMat = createPainterlyMaterial(this.sharedUniforms, {
        color: 0x998e79,
        unlitTint: 0xd8d0c2,
        roughness: 0.94,
        inkBias: 0.14,
      });
      const ridgeGrassMat = createPainterlyMaterial(this.sharedUniforms, {
        color: 0xd8c486,
        map: getGrassTexture(),
        unlitTint: 0xe3dccb,
        roughness: 0.90,
        inkBias: 0.10,
      });
      const sketchGridPts: THREE.Vector3[] = [];
      const cornerHash = (a: number, b: number) => Math.sin(a * 12.9898 + b * 78.233 + this.sim.seed * 0.17) * 43758.5453;
      const jitter = (a: number, b: number) => ((cornerHash(a, b) - Math.floor(cornerHash(a, b))) - 0.5);
      // Hand-drawn sketchy corner '+' ticks across every playable dry tile so unlit areas read clearly
      for (let cy = 0; cy <= GRID_SIZE; cy++) {
        for (let cx = 0; cx <= GRID_SIZE; cx++) {
          const adjTiles = ([[0, 0], [-1, 0], [0, -1], [-1, -1]] as const)
            .map(([dx, dy]) => grid[cy + dy]?.[cx + dx])
            .filter((nt): nt is TileNode => Boolean(nt && nt.terrain !== 'creek' && !nt.isCliff));
          if (adjTiles.length === 0) continue;
          const wx = (cx - GRID_SIZE * 0.5) * TILE_SIZE;
          const wz = (cy - GRID_SIZE * 0.5) * TILE_SIZE;
          const wy = Math.max(...adjTiles.map((nt) => Math.max(0.08, nt.elevation || 0.12))) + 0.014;
          const jx = jitter(cx, cy) * 0.032;
          const jz = jitter(cx + 31, cy + 17) * 0.032;
          const len = 0.075 + Math.abs(jitter(cx + 7, cy + 43)) * 0.055;
          const tilt = jitter(cx + 19, cy + 5) * 0.018;
          sketchGridPts.push(
            new THREE.Vector3(wx - len + jx, wy, wz + jz - tilt),
            new THREE.Vector3(wx + len + jx, wy, wz + jz + tilt),
            new THREE.Vector3(wx + jx - tilt, wy, wz - len + jz),
            new THREE.Vector3(wx + jx + tilt, wy, wz + len + jz),
          );
          // Subtle corner '+' ticks only (drop busy broken edge dashes across the painted clearing)
        }
      }
      if (sketchGridPts.length > 0) {
        const gridLines = new THREE.LineSegments(
          new THREE.BufferGeometry().setFromPoints(sketchGridPts),
          new THREE.LineBasicMaterial({
            color: 0x5c4c3f,
            transparent: true,
            opacity: 0.12,
            depthWrite: false,
          }),
        );
        gridLines.name = 'unlit_sketch_grid';
        gridLines.renderOrder = 1;
        this.terrainAccents.add(gridLines);
      }

      for (let ty = 0; ty < GRID_SIZE; ty++) {
        for (let tx = 0; tx < GRID_SIZE; tx++) {
          const tile = grid[ty][tx];
          if (tile.terrain === 'creek' || tile.isCliff) continue;
          const tw = gridToWorld(tx, ty);
          const baseY = Math.max(0.08, tile.elevation || 0.12);

          // 1) Crisp grassy ridge terrace lip on elevated high-ground tiles (extra range)
          if (tile.elevation >= HIGH_GROUND_ELEVATION) {
            const lowRim = getLedgeRim(tile.variant, 0.57, -0.11, 0.13);
            const highRim = getLedgeRim(tile.variant, 0.50, -0.019, 0.055);
            const lip = new THREE.Mesh(makeWoodlandLedge([lowRim, highRim]), ridgeEdgeMat);
            lip.position.set(tw.x, baseY, tw.z);
            lip.receiveShadow = true;
            addInkOutline(lip, 0.011);
            this.terrainAccents.add(lip);

            const grassRim = highRim.map((point) => new THREE.Vector3(point.x * 0.94, 0.007, point.z * 0.94));
            const capGeo = makeWoodlandLedge([highRim, grassRim]);
            // Neighbouring ledges share one painting, so the seams between them disappear
            const at = capGeo.getAttribute('position');
            const uv = capGeo.getAttribute('uv');
            for (let i = 0; i < at.count; i++) uv.setXY(i, (at.getX(i) + tw.x) * 0.3, (at.getZ(i) + tw.z) * 0.3);
            const cap = new THREE.Mesh(capGeo, ridgeGrassMat);
            cap.position.set(tw.x, baseY, tw.z);
            cap.receiveShadow = true;
            this.terrainAccents.add(cap);
          }

          // 2) Subtle reeds & pale blossoms on fertile creek-side banks (+1 berry bonus)
          const waterDir = ([[1, 0], [-1, 0], [0, 1], [0, -1]] as const).find(([dx, dy]) => {
            const nt = grid[ty + dy]?.[tx + dx];
            return nt && (nt.terrain === 'creek' || nt.tileId === 'bridge');
          });
          if (waterDir && tile.tileId === 'meadow') {
            const [wx, wy] = waterDir;
            this.terrainAccents.add(buildReedTuft(
              this.sharedUniforms, tile.variant, tw.x + wx * 0.36 - wy * 0.1, tw.z + wy * 0.36 + wx * 0.1,
            ));
          }
        }
      }
    }

    const cliffLayoutKey = getCliffLayoutKey(this.sim.seed, grid);
    if (this.lastCliffLayoutKey !== cliffLayoutKey) {
      this.clearCliffLayer();
      this.lastCliffLayoutKey = cliffLayoutKey;
      const cliffs = buildPainterlyCliffGroup(this.sharedUniforms, grid, this.sim.seed);
      this.cliffLayer.add(cliffs);
      geometryChanged = true;
    }

    if (geometryChanged) {
      this.shadowPass.invalidateCache();
      this.worldRevision++;
      this.staticBatchDirty = true;
    }
    if (this.hadBouncingTile && !anyBouncing) {
      this.staticBatchDirty = true;
    }
    this.hadBouncingTile = anyBouncing;
    if (this.staticBatchDirty) {
      this.staticBatchDirty = false;
      this.rebuildStaticBatches();
    }
  }

  private clearStaticBatches(): void {
    for (const inst of this.staticBatches.values()) {
      this.batchGroup.remove(inst);
      inst.dispose();
    }
    this.staticBatches.clear();
  }

  /**
   * Collapse dozens of static 2-triangle foliage cards and foot shades into one InstancedMesh
   * per material key. Rebuilt only when tiles or terrain accents change, never per frame.
   */
  private rebuildStaticBatches(): void {
    this.tileGroup.updateMatrixWorld(true);
    this.terrainAccents.updateMatrixWorld(true);

    const groups = new Map<string, {
      geometry: THREE.BufferGeometry;
      material: THREE.Material;
      renderOrder: number;
      matrices: THREE.Matrix4[];
    }>();

    const collectFrom = (obj: THREE.Object3D, skipBouncing: boolean): void => {
      if (skipBouncing && (obj.position.y !== 0 || Math.abs(obj.scale.x - 1) > 1e-4)) {
        obj.traverse((child) => {
          if ((child as THREE.Mesh).isMesh && child.userData.batchKey && child.userData.batched) {
            child.visible = true;
            child.userData.batched = false;
          }
        });
        return;
      }
      obj.traverse((child) => {
        if (!(child as THREE.Mesh).isMesh) return;
        const key = child.userData.batchKey as string | undefined;
        if (!key) return;
        const mesh = child as THREE.Mesh;
        if (mesh.parent && !mesh.parent.visible) return;
        mesh.visible = false;
        mesh.userData.batched = true;
        let bucket = groups.get(key);
        if (!bucket) {
          bucket = {
            geometry: mesh.geometry,
            material: mesh.material as THREE.Material,
            renderOrder: mesh.renderOrder,
            matrices: [],
          };
          groups.set(key, bucket);
        }
        bucket.matrices.push(mesh.matrixWorld.clone());
      });
    };

    for (const tileObj of this.tileGroup.children) collectFrom(tileObj, true);
    for (const accentObj of this.terrainAccents.children) collectFrom(accentObj, false);

    // Dispose buckets that vanished or shrank/grew beyond capacity
    for (const [key, inst] of this.staticBatches.entries()) {
      const bucket = groups.get(key);
      if (!bucket || bucket.matrices.length > inst.instanceMatrix.count || inst.geometry !== bucket.geometry || inst.material !== bucket.material) {
        this.batchGroup.remove(inst);
        inst.dispose();
        this.staticBatches.delete(key);
      }
    }

    for (const [key, bucket] of groups.entries()) {
      const count = bucket.matrices.length;
      let inst = this.staticBatches.get(key);
      if (!inst) {
        const capacity = Math.max(16, count * 2);
        inst = new THREE.InstancedMesh(bucket.geometry, bucket.material, capacity);
        inst.name = `batch_${key}`;
        inst.renderOrder = bucket.renderOrder;
        inst.frustumCulled = false;
        inst.raycast = () => {};
        inst.userData.noShadowCaster = true;
        inst.userData.sharedGeometry = true;
        inst.userData.sharedMaterial = true;
        this.batchGroup.add(inst);
        this.staticBatches.set(key, inst);
      }
      for (let i = 0; i < count; i++) {
        inst.setMatrixAt(i, bucket.matrices[i]);
      }
      inst.count = count;
      inst.instanceMatrix.needsUpdate = true;
    }
  }

  private getElevationAtContinuous(x: number, y: number): number {
    const gx = Math.max(0, Math.min(GRID_SIZE - 1, Math.round(x)));
    const gy = Math.max(0, Math.min(GRID_SIZE - 1, Math.round(y)));
    const tile = this.sim.grid[gy][gx];
    if (tile.tileId === 'bridge') {
      const center = gridToWorld(gx, gy);
      const world = gridToWorld(x, y);
      const rotation = getBridgeRotationY(gx, gy, this.sim.grid);
      const along = (world.x - center.x) * Math.cos(rotation) - (world.z - center.z) * Math.sin(rotation);
      return 0.03 + bridgeDeckHeight(along);
    }
    if (tile.terrain === 'creek') return 0.03;
    const base = Math.max(0.08, tile.elevation || 0.12);
    if (tile.tileId === 'path' && tile.isCliff) {
      const w = gridToWorld(x, y);
      return Math.max(0.12, cliffHeightAt(w.x, w.z)) + 0.042;
    }
    return tile.tileId === 'path' ? base + 0.042 : base;
  }

  private collectStructureMeshes(x: number, y: number, meshes: THREE.Mesh[]): void {
    if (structureClearance(this.sim.grid[y]?.[x]) === 0) return;
    const prop = this.tileCache.get(`${x},${y}`)?.visual.animRefs.hitGroup;
    if (!prop) return;
    prop.updateWorldMatrix(true, true);
    prop.traverseVisible((object) => {
      if (!(object instanceof THREE.Mesh) || object.name === 'ink_outline') return;
      const material = object.material;
      if (!Array.isArray(material) && material.visible && !material.transparent) meshes.push(object);
    });
  }

  private previewEnemyState(kind: EnemyKind, facingAngle: number): EnemyState {
    return {
      id: `preview_${kind}`,
      kind,
      pos: { x: 0, y: 0 },
      path: [],
      pathIndex: 0,
      hp: 1,
      maxHp: 1,
      moveSpeed: 0,
      facingAngle,
      hitFlashTimer: 0,
    };
  }

  /** Marks the path tiles towers could hit from the hovered spot. */
  private syncPlanMarks(): void {
    // One heap of turned earth where Moles come up; the rest of the road stays clear.
    const exits = this.sim.getMoleSurfaceTiles?.(boardUi.getSpotlight() === 'mole') ?? [];
    const molePulse = this.sim.phase === 'DAY_PHASE' && boardUi.getHudFocus() === 'mole'
      ? 1 + 0.1 * Math.sin(this.elapsedTime * 7)
      : 1;
    while (this.hillMarks.length < exits.length) {
      const mark = createInkMark('hill', this.hillMarks.length);
      mark.scale.setScalar(0.86);
      mark.renderOrder = 11;
      this.markLayer.add(mark);
      this.hillMarks.push(mark);
    }
    this.hillMarks.forEach((mark, i) => {
      mark.visible = i < exits.length;
      if (!mark.visible) return;
      const at = gridToWorld(exits[i].x, exits[i].y);
      mark.position.set(at.x, this.getElevationAtContinuous(exits[i].x, exits[i].y) + 0.15, at.z);
      mark.scale.setScalar(0.86 * molePulse);
    });
    if (!this.grip) {
      this.grip = createInkMark('grip');
      this.grip.material.depthTest = false;
      this.grip.renderOrder = 36;
      this.markLayer.add(this.grip);
    }
    const tip = this.sim.pathheads?.[0]?.tiles[0];
    this.grip.visible = !!tip && !!this.sim.canLiftPath?.(tip) && !boardUi.getSpotlight();
    if (!tip || !this.grip.visible) return;
    const w = gridToWorld(tip.x, tip.y);
    const held = !!this.sim.hoveredTile && sameTile(this.sim.hoveredTile, tip);
    this.grip.material.uniforms.uColor.value.setHex(held && this.sim.modifier === 'thorn' ? 0x9c463c : 0xffffff);
    this.grip.position.set(w.x, this.getElevationAtContinuous(tip.x, tip.y) + 0.12, w.z);
    this.grip.scale.setScalar(held ? 1.02 : 0.8);
  }

  /** Hit order along the path for the raider picked at the top, for the board as it would be after this card. */
  private syncHitMarks(): void {
    const plan = this.sim.hitPlan;
    const back = this.lookingBackAt && this.sim.lookBack?.(this.lookingBackAt);
    this.hitMarksLayer.visible = (this.sim.phase === 'DAY_PHASE' || !!back) && !!plan;
    if (!plan || !this.hitMarksLayer.visible) return;
    const asked = this.sim.hitView ?? 'none';
    // Lit path already shows where light burns. Marking every tile would bury the rest.
    const shown = (back ? back.hits : asked === 'none' ? [] : (asked === 'special' ? plan.special : asked === 'boss' ? plan.boss ?? plan : plan).hits)
      .map(({ pos, hits }) => ({ pos, hits: hits.filter((h) => h.kind !== 'light') })).filter((h) => h.hits.length);
    let key = `${this.worldRevision}|${back ? 1 : 0}|`;
    for (let i = 0; i < shown.length; i++) {
      const h = shown[i];
      key += `${h.pos.x},${h.pos.y}:`;
      for (let j = 0; j < h.hits.length; j++) {
        const x = h.hits[j];
        key += `${x.kind}${x.half ? 'h' : ''}`;
      }
      key += ';';
    }
    if (key !== this.lastHitMarksKey) {
      this.lastHitMarksKey = key;
      for (const child of [...this.hitMarksLayer.children]) {
        this.hitMarksLayer.remove(child);
        disposeObject3D(child);
      }
      const put = (sprite: THREE.Sprite, at: GridPos, lift: number, px: number) => {
        const w = gridToWorld(at.x, at.y);
        sprite.position.set(w.x, this.getElevationAtContinuous(at.x, at.y) + lift, w.z);
        sprite.userData.px = px;
        this.hitMarksLayer.add(sprite);
      };
      const end = this.sim.pathheads?.[0]?.tiles[0];
      // Lifted clear of the handle on the end of the path.
      for (const { pos, hits } of shown) put(createHitPips(hits, !!back), pos, end && sameTile(end, pos) ? 0.5 : 0.16, 23);
    }
    const perPx = (2 * Math.tan(THREE.MathUtils.degToRad(this.camera.fov) / 2)) / Math.max(1, this.boardHeight);
    for (const sprite of this.hitMarksLayer.children) {
      const h = perPx * this.camera.position.distanceTo(sprite.position) * sprite.userData.px * (this.boardWidth < 600 ? 0.8 : 1);
      sprite.scale.set(h * sprite.userData.aspect, h, 1);
    }
  }

  private syncPathLabels(): void {
    const back = this.lookingBackAt && this.sim.lookBack?.(this.lookingBackAt);
    const show = this.sim.phase === 'DAY_PHASE' || !!back;
    this.pathLabelLayer.visible = show;
    if (this.footprints) this.footprints.visible = show;
    if (!show) return;
    type LabelTone = 'boss' | 'open' | 'closed';
    type MarkSpec =
      | { kind: 'pin'; pin: MapPinKind; portrait?: string; tip: GridPos; tone: LabelTone; lift: number; focusKey?: 'mole' }
      | { kind: 'tag'; tip: GridPos; text: string; note?: string; tone: LabelTone; lift: number };

    const { bossKind, groups } = this.sim.wavePlan;
    const hudFocus = this.sim.phase === 'DAY_PHASE' ? boardUi.getHudFocus() : null;
    const spotlight = this.sim.phase === 'DAY_PHASE' ? boardUi.getSpotlight() : null;
    const hover = this.sim.hoveredTile;
    const showMolePins = !back && (hudFocus === 'mole' || spotlight === 'mole' || this.sim.hitView === 'special');

    const marks: MarkSpec[] = back ? [
      back.stopped
        ? { kind: 'tag', tip: back.stopped, text: 'Stopped here', tone: 'open', lift: 0.72 }
        : { kind: 'tag', tip: this.sim.firePos ?? FIRE_POS, text: `${getEnemyName(this.lookingBackAt!)}: needed ${back.short} more`, tone: 'boss', lift: 0.25 },
      // Neighbours' tags sit at different heights so they don't cover each other
      ...back.idle.map(({ pos, why }, i) => ({
        kind: 'tag' as const,
        tip: pos, text: IDLE_TEXT[why], tone: 'closed' as const,
        lift: 0.42 + 0.48 * (back.idle.slice(0, i).filter((b) => Math.hypot(b.pos.x - pos.x, b.pos.y - pos.y) < 3).length % 2),
      })),
    ] : (this.sim.pathheads ?? []).flatMap<MarkSpec>((th) => {
      const tip = th.tiles[0];
      if (!tip) return [];
      const bossHere = !!bossKind && BOSS_SPECS[bossKind].startsAtPathHead && groups.some((g) => g.enemyCounts[bossKind]);
      return bossHere
        ? [{ kind: 'pin', pin: 'boss', portrait: `/art/portraits/${bossKind}.jpg`, tip, tone: 'boss', lift: 0.56 }]
        : [];
    });
    if (!back) {
      // Mole pins are learning/focus aids: show on hover, when inspecting the Mole chip, or viewing Mole hits.
      const named: GridPos[] = [];
      for (const tile of this.sim.getMoleSurfaceTiles?.(spotlight === 'mole') ?? []) {
        if (named.some((p) => Math.abs(p.x - tile.x) + Math.abs(p.y - tile.y) <= 3)) continue;
        named.push(tile);
        if (!showMolePins && !(hover && sameTile(hover, tile))) continue;
        marks.push({
          kind: 'pin',
          pin: 'mole',
          portrait: '/art/enemies/mole.jpg',
          tip: tile,
          tone: 'open',
          lift: 0.26,
          focusKey: 'mole',
        });
      }
    }
    let boss: ReturnType<NonNullable<DioramaSim['getBossPreview']>> = null;
    if (!back) {
      const bossKey = `${this.worldRevision}|${this.sim.day}|${this.sim.selectedCardUid ?? ''}|${hover ? `${hover.x},${hover.y}` : ''}|${this.sim.playsLeft ?? ''}|${this.sim.hitView ?? ''}|${this.sim.pathheads?.map((p) => p.tiles.length).join(',') ?? ''}`;
      if (bossKey !== this.lastBossPreviewKey) {
        this.lastBossPreviewKey = bossKey;
        this.cachedBossPreview = this.sim.getBossPreview?.() ?? null;
      }
      boss = this.cachedBossPreview;
    }
    this.syncFootprints(boss?.route ?? []);
    if (boss) {
      if (boss.entryLabel) marks.push({ kind: 'tag', tip: boss.entryLabel.pos, text: boss.entryLabel.text, tone: 'boss', lift: 1.05 });
      for (const item of boss.affected) marks.push({ kind: 'tag', tip: item.pos, text: item.text, tone: 'boss', lift: boss.route.length ? 0.52 : 0.78 });
    }

    // Keep at most one mark per anchor neighborhood: boss tags win over pins so unrelated notes never stack.
    const toneRank: Record<LabelTone, number> = { boss: 2, open: 1, closed: 0 };
    const bossTags = marks.filter((m) => m.kind === 'tag' && m.tone === 'boss').map((m) => m.tip);
    const filtered = marks.filter((m) =>
      !(m.kind === 'pin' && bossTags.some((p) => Math.hypot(p.x - m.tip.x, p.y - m.tip.y) <= 1.1)),
    );
    const merged: MarkSpec[] = [];
    for (const item of filtered) {
      if (item.kind === 'pin') {
        if (!merged.some((m) => m.kind === 'pin' && Math.hypot(m.tip.x - item.tip.x, m.tip.y - item.tip.y) <= 1.0)) {
          merged.push(item);
        }
        continue;
      }
      const near = merged.find((g): g is Extract<MarkSpec, { kind: 'tag' }> => g.kind === 'tag' && Math.hypot(g.tip.x - item.tip.x, g.tip.y - item.tip.y) <= 1.1);
      if (!near) {
        merged.push({ ...item });
        continue;
      }
      const primary = toneRank[item.tone] > toneRank[near.tone] ? item : near;
      const secondary = primary === item ? near : item;
      const lines: string[] = [];
      for (const line of [primary.text, primary.note, secondary.text, secondary.note]) {
        if (line && !lines.includes(line)) lines.push(line);
      }
      near.tip = primary.tip;
      near.tone = primary.tone;
      near.lift = Math.max(primary.lift, secondary.lift);
      near.text = lines[0] ?? primary.text;
      near.note = lines.length > 1 ? lines.slice(1).join(' · ') : undefined;
    }
    const key = `${this.worldRevision}|` + merged.map((m) =>
      m.kind === 'pin'
        ? `P:${m.pin}:${m.tip.x},${m.tip.y}:${m.tone}:${m.lift}:${m.focusKey ?? ''}`
        : `T:${m.tip.x},${m.tip.y}:${m.text}:${m.note ?? ''}:${m.tone}:${m.lift}`,
    ).join(';');
    if (key !== this.lastPathLabelKey) this.buildPathLabels(key, merged);

    // Hold a readable on-screen size at any zoom, gently lifting hovered/focused pins.
    const perPx = (2 * Math.tan(THREE.MathUtils.degToRad(this.camera.fov) / 2)) / Math.max(1, this.boardHeight);
    for (const label of this.pathLabelLayer.children) {
      const isPin = !!label.userData.isPin;
      const tip: GridPos | undefined = label.userData.tip;
      const focusKey: 'mole' | undefined = label.userData.focusKey;
      const hovered = !!(isPin && tip && hover && sameTile(tip, hover));
      const focused = isPin && !!focusKey && hudFocus === focusKey;
      const pulse = focused && !this.reducedMotion ? 1 + 0.1 * Math.sin(this.elapsedTime * 7) : 1;
      const basePx = isPin ? (this.boardWidth < 600 ? 34 : 40) : (this.boardWidth < 600 ? 22 : 26);
      const px = basePx * (hovered ? 1.16 : 1) * pulse;
      const h = perPx * this.camera.position.distanceTo(label.position) * px * label.userData.tall;
      label.scale.set(h * label.userData.aspect, h, 1);
      // Slide tags that would run off the side back onto the screen; pins stay anchored over their spot.
      if (!isPin) {
        const x = (this.tempIntersect.copy(label.position).project(this.camera).x + 1) / 2 * this.boardWidth;
        const wide = h / (perPx * this.camera.position.distanceTo(label.position)) * label.userData.aspect;
        const center = x < 0 || x > this.boardWidth ? 0.5 : THREE.MathUtils.clamp(0.5, (x + wide + 4 - this.boardWidth) / wide, (x - 4) / wide);
        (label as THREE.Sprite).center.x = THREE.MathUtils.clamp(center, 0, 1);
      }
    }
  }

  private syncFootprints(line: readonly GridPos[]): void {
    const key = line.length ? `${this.worldRevision}|${line.map((p) => `${p.x},${p.y}`).join(';')}` : '';
    if (key === this.footprintKey) return;
    this.footprintKey = key;
    if (this.footprints) { this.markLayer.remove(this.footprints); disposeObject3D(this.footprints); this.footprints = null; }
    if (!line.length) return;
    const points = [...line, this.sim.firePos ?? FIRE_POS].map((p) => { const w = gridToWorld(p.x, p.y); return new THREE.Vector3(w.x, this.getElevationAtContinuous(p.x, p.y), w.z); });
    this.footprints = createFootprints(points);
    this.markLayer.add(this.footprints);
  }

  private buildPathLabels(
    key: string,
    marks: (
      | { kind: 'pin'; pin: MapPinKind; portrait?: string; tip: GridPos; tone: Parameters<typeof createMapPin>[1]; lift: number; focusKey?: 'mole' }
      | { kind: 'tag'; tip: GridPos; text: string; note?: string; tone: Parameters<typeof createPathLabel>[1]; lift: number }
    )[],
  ): void {
    this.lastPathLabelKey = key;
    for (const child of [...this.pathLabelLayer.children]) {
      this.pathLabelLayer.remove(child);
      disposeObject3D(child);
    }
    for (const mark of marks) {
      const sprite = mark.kind === 'pin'
        ? createMapPin(mark.pin, mark.tone, mark.portrait)
        : createPathLabel(mark.text, mark.tone, mark.note);
      sprite.userData.tip = mark.tip;
      if (mark.kind === 'pin' && mark.focusKey) sprite.userData.focusKey = mark.focusKey;
      const w = gridToWorld(mark.tip.x, mark.tip.y);
      sprite.position.set(w.x, this.getElevationAtContinuous(mark.tip.x, mark.tip.y) + mark.lift, w.z);
      this.pathLabelLayer.add(sprite);
    }
  }

  private clearWavePreviewFigures(): void {
    for (const vis of this.previewEnemyVisuals.values()) {
      this.previewEnemyLayer.remove(vis.group);
      disposeObject3D(vis.group);
    }
    this.previewEnemyVisuals.clear();
    this.lastPreviewEnemyKey = '';
  }

  private syncWavePreviewFigures(time: number, dt: number): void {
    const visible = this.sim.phase === 'DAY_PHASE';
    this.previewEnemyLayer.visible = visible;
    if (!visible) {
      if (this.previewEnemyVisuals.size > 0) this.clearWavePreviewFigures();
      return;
    }

    const figures = this.effects.getWavePreviewFigures();
    const key = `${this.effects.getWavePreviewSerial()}|${figures.map((figure) => `${figure.kind}:${figure.count}:${figure.x.toFixed(2)},${figure.z.toFixed(2)}`).join('|')}`;
    if (key !== this.lastPreviewEnemyKey) {
      this.clearWavePreviewFigures();
      this.lastPreviewEnemyKey = key;
      figures.forEach((figure, index) => {
        const vis = buildEnemyVisual(this.sharedUniforms, this.previewEnemyState(figure.kind, figure.facingAngle));
        vis.group.scale.multiplyScalar(1.28);
        vis.hitBox.userData.enemyKind = figure.kind;
        const hpBar = vis.group.userData.hpBar as { sprite?: THREE.Object3D } | undefined;
        if (hpBar?.sprite) hpBar.sprite.visible = false;
        this.previewEnemyVisuals.set(`${figure.kind}:${index}`, vis);
        this.previewEnemyLayer.add(vis.group);
        this.effects.addWavePreviewHitBox(vis.hitBox);
      });
    }

    figures.forEach((figure, index) => {
      const vis = this.previewEnemyVisuals.get(`${figure.kind}:${index}`);
      if (!vis) return;
      const grid = worldToGrid(figure.x, figure.z);
      const groundY = this.getElevationAtContinuous(grid.x, grid.y);
      vis.group.position.set(figure.x, groundY, figure.z);
      this.freezePreviewEnemy(vis, figure.facingAngle);
    });
  }

  private freezePreviewEnemy(vis: CritterVisual, facingAngle: number): void {
    vis.group.rotation.y = facingAngle;
    const glbHolder = vis.group.userData.glbHolder as THREE.Group | undefined;
    const rig = glbHolder?.userData.glbRig as {
      mixer: THREE.AnimationMixer;
      actions: Partial<Record<'idle' | 'walk' | 'attack', THREE.AnimationAction>>;
      active: 'idle' | 'walk' | 'attack';
    } | undefined;
    if (rig) {
      const idle = rig.actions.idle;
      if (idle) {
        if (rig.active !== 'idle' || !idle.isRunning()) {
          rig.actions.walk?.stop();
          rig.actions.attack?.stop();
          idle.reset().play();
          rig.active = 'idle';
        }
        idle.time = 0;
        idle.paused = true;
      } else {
        rig.actions.walk?.stop();
        rig.actions.attack?.stop();
      }
      rig.mixer.timeScale = 0;
      rig.mixer.update(0);
    }
  }

  private syncSpotlightRaiders(time: number, dt: number): void {
    const road = this.sim.phase === 'DAY_PHASE' && boardUi.getSpotlight() === 'fire' ? this.sim.pathheads?.[0]?.tiles : undefined;
    // Whoever really comes first tonight
    const kind = Object.keys(this.sim.wavePlan.groups[0]?.enemyCounts ?? {})[0] as EnemyKind | undefined;
    this.spotlightRaiders.update(road ? [...road, this.sim.firePos ?? FIRE_POS] : null, kind ?? 'weasel', time, dt, this.reducedMotion);
  }

  private syncEnemies(time: number, dt: number): void {
    const activeIds = new Set<string>();
    for (const enemy of this.sim.enemies) {
      activeIds.add(enemy.id);
      this.fallen.set(enemy.id, enemy);
      let vis = this.enemyVisuals.get(enemy.id);
      if (!vis) {
        vis = buildEnemyVisual(this.sharedUniforms, enemy);
        this.enemyVisuals.set(enemy.id, vis);
        this.unitGroup.add(vis.group);
      }
      const { count, toNext } = this.sim.nightStep;
      const trail = vis.group.userData.trail as Trail | undefined;
      if (trail?.count !== count) {
        const to = onRoad(enemy.pos, enemy.path, enemy.pathIndex, enemy.facingAngle);
        vis.group.userData.trail = { count, from: trail?.to ?? to, to };
      }
      const at = between(vis.group.userData.trail as Trail, toNext);
      const w = gridToWorld(at.x, at.y);
      const y = this.getElevationAtContinuous(at.x, at.y);
      vis.group.position.set(w.x, y, w.z);
      const isInLight = this.sim.isEnemyLit ? this.sim.isEnemyLit(enemy) : true;
      updateEnemyVisual(vis, enemy, time, dt, isInLight, at.facing, this.reducedMotion);
      const holder = vis.group.userData.glbHolder as THREE.Group;
      // The last stretch is a leap into the Fire
      const end = enemy.path[enemy.path.length - 1];
      const left = !this.reducedMotion && end && enemy.pathIndex >= enemy.path.length - 1
        ? Math.hypot(end.x - at.x, end.y - at.y) : 1;
      const leap = left < 0.8 ? 1 - left / 0.8 : 0;
      holder.position.y = Math.sin(leap * Math.PI * 0.85) * 0.75;
      holder.rotation.x = leap > 0 ? -Math.cos(leap * Math.PI) * 0.5 * Math.min(1, leap * 5) : 0;
      holder.scale.setScalar(1 - Math.max(0, leap - 0.7) * 1.6);
      const shaking = !!(holder.userData.motion as AnimalMotion | undefined)?.shaking && !enemy.burrowed;
      if (shaking && !holder.userData.shook) this.inkWorld.shakeOff(vis.group.position);
      holder.userData.shook = shaking;
      if (!this.reducedMotion && !enemy.burrowed) this.inkWorld.shed(enemy.id, vis.group.position, isInLight);
    }

    for (const [id, vis] of this.enemyVisuals.entries()) {
      if (!activeIds.has(id)) {
        this.unitGroup.remove(vis.group);
        // Stopped, not slipped past: it goes back to ink
        const stopped = (this.fallen.get(id)?.hp ?? 1) <= 0;
        if (stopped && !this.reducedMotion) this.inkWorld.fall(vis.group, this.fallen.get(id)?.isBoss);
        else {
          if (!this.reducedMotion && this.sim.phase !== 'TITLE') this.inkWorld.puff(vis.group.position);
          disposeObject3D(vis.group);
        }
        this.inkWorld.forget(id);
        this.enemyVisuals.delete(id);
        this.fallen.delete(id);
      }
    }
    const landed = this.inkWorld.update(dt);
    if (landed) {
      this.triggerShake(0.3, 0.35);
      this.effects.spawnInkSplatter({ x: landed.x, y: landed.y + 0.4, z: landed.z }, 26);
    }
  }

  /** Raiders are drawn rounding a bend, a little off their exact spot. What happens to one is shown where it is drawn. */
  private whereDrawn(pos: { x: number; y: number }): { x: number; y: number } {
    let best = pos;
    let nearest = 0.3;
    for (const vis of this.enemyVisuals.values()) {
      const at = (vis.group.userData.trail as Trail | undefined)?.to;
      const away = at ? Math.hypot(at.x - pos.x, at.y - pos.y) : Infinity;
      if (at && away < nearest) {
        nearest = away;
        best = at;
      }
    }
    return best;
  }

  /** The night before a boss comes, it walks past behind the trees, on the side the path starts. */
  private glimpseBoss(): void {
    const boss = bossOn(this.sim.day + 1, this.sim.bosses);
    const tip = this.sim.pathheads?.[0]?.tiles[0];
    if (boss && tip) this.bossInWoods.start(boss, gridToWorld(tip.x, tip.y));
  }

  private handleSimEvents(events: SimEvent[]): void {
    for (const ev of events) {
      switch (ev.type) {
        case 'TILE_PLACED': {
          const w = gridToWorld(ev.gridPos.x, ev.gridPos.y);
          this.effects.spawnDustPuff({ x: w.x, y: 0.2, z: w.z });
          this.lightMap.triggerRipple(w.x, w.z, ev.tileId === 'lantern' ? 2.4 : 1.5, 0.85);
          if (ev.tileId === 'lantern') {
            this.effects.spawnBloomRing(ev.gridPos, 2.5, PALETTE.amberGlow);
            this.storyCritters.notifyLanternAction(ev.gridPos, false);
          } else if (ev.isAutoBridge) {
            this.effects.spawnSplashRing(ev.gridPos);
          }
          break;
        }
        case 'LINK_SNAPPED':
          this.effects.spawnSnapSparks(ev.from, ev.to);
          this.effects.spawnBloomRing(ev.to, 1.15, '#4D3562');
          this.triggerShake(0.08, 0.22);
          break;
        case 'ENEMY_HIT': {
          const at = this.whereDrawn(ev.pos);
          const w = gridToWorld(at.x, at.y);
          this.effects.spawnInkSplatter({ x: w.x, y: 0.35, z: w.z }, ev.killed ? 12 : 6);
          if (ev.killed && ev.boss) this.holdStill(0.2);
          break;
        }
        case 'FIRE_DAMAGED': {
          const hp = this.sim.firePos ?? FIRE_POS;
          const w = gridToWorld(hp.x, hp.y);
          const dmg = Math.max(1, this.lastFireHp - ev.hp);
          this.lastFireHp = ev.hp;
          if (ev.breach?.path && ev.breach.path.length > 1) {
            this.effects.spawnBreach(ev.breach.path, this.sim.grid);
          }
          this.effects.spawnHitSparks({ x: w.x, y: 0.55, z: w.z }, '#FF6B5B', 14);
          if (!this.reducedMotion) this.inkWorld.splash(new THREE.Vector3(w.x, this.getElevationAtContinuous(hp.x, hp.y), w.z), dmg > 2 ? 1.3 : 0.85, 2.6);
          // Raiders often arrive together. Only the first of a bunch stops the clock
          if (this.elapsedTime - this.lastFireJolt > 0.8 || this.elapsedTime < this.lastFireJolt) {
            this.lastFireJolt = this.elapsedTime;
            this.holdStill(dmg > 2 ? 0.14 : 0.07);
          }
          this.effects.spawnFloatingText({ x: w.x, y: 1.25, z: w.z }, `-${dmg}`, '#E7A47E');
          this.storyCritters.notifyFireDamaged();
          break;
        }
        case 'DAWN_CHIME': {
          const hp = this.sim.firePos ?? FIRE_POS;
          const hw = gridToWorld(hp.x, hp.y);
          this.lightMap.triggerRipple(hw.x, hw.z, 8.5, 1.4);
          this.lastFireHp = this.sim.fireHp;
          this.storyCritters.notifyDawn();
          break;
        }
        case 'GAME_VICTORY': {
          const hp = this.sim.firePos ?? FIRE_POS;
          const hw = gridToWorld(hp.x, hp.y);
          this.lightMap.triggerRipple(hw.x, hw.z, 13.0, 2.2);
          this.storyCritters.notifyDawn();
          break;
        }
        case 'NIGHTFALL':
          this.lastFireHp = this.sim.fireHp;
          this.effects.spawnDuskBirds(this.sim.firePos ?? FIRE_POS);
          this.glimpseBoss();
          break;
        case 'CAMERA_SHAKE':
          this.triggerShake(ev.intensity, ev.duration);
          break;
        case 'ENEMY_REVEALED':
          this.effects.spawnBloomRing(ev.pos, 0.72, '#C44538');
          break;
        case 'LANTERN_OUT': {
          const w = gridToWorld(ev.pos.x, ev.pos.y);
          this.effects.spawnBloomRing(ev.pos, 1.5, '#1E1726');
          if (!this.reducedMotion) this.inkWorld.splash(new THREE.Vector3(w.x, this.getElevationAtContinuous(ev.pos.x, ev.pos.y), w.z), 1.3, 2.6);
          break;
        }
        case 'FLATTENED': {
          const w = gridToWorld(ev.pos.x, ev.pos.y);
          this.effects.spawnBloomRing(ev.pos, 1.3, '#1E1726');
          if (!this.reducedMotion) this.inkWorld.splash(new THREE.Vector3(w.x, this.getElevationAtContinuous(ev.pos.x, ev.pos.y), w.z), 1.1, 2.2);
          break;
        }
        case 'RELIC_WOKE':
          this.effects.spawnBloomRing(ev.pos, 2.2, '#F2C14E');
          break;
        case 'APIARY_STING':
          this.effects.spawnApiarySting(ev.from, this.whereDrawn(ev.to), ev.kind === 'ember');
          break;
        case 'BOSS_SPAWNED': {
          const boss = this.sim.enemies.find((enemy) => enemy.kind === ev.kind);
          this.effects.spawnBossShockwave(ev.pos);
          const bossName = getEnemyName(ev.kind);
          const w = gridToWorld(ev.pos.x, ev.pos.y);
          this.effects.spawnFloatingText(
            { x: w.x, y: 1.45, z: w.z },
            bossName,
            '#F2C14E'
          );
          break;
        }
        case 'FLOATING_TEXT': {
          const at = this.whereDrawn(ev.pos);
          const w = gridToWorld(at.x, at.y);
          this.effects.spawnFloatingText({ x: w.x, y: 1.05, z: w.z }, ev.text, ev.color);
          break;
        }
        default:
          break;
      }

      this.callbacks.onAudioEvent(ev);
    }
  }

  private loop = (nowMs: number): void => {
    if (this.disposed) return;
    this.rafId = requestAnimationFrame(this.loop);

    const rawFrameMs = nowMs - this.lastFrameMs;
    const realDt = Math.min(0.05, Math.max(0.001, rawFrameMs / 1000));
    this.lastFrameMs = nowMs;
    this.elapsedTime += realDt;
    // Two paintings at once is slower for a moment; that says nothing about the device
    if (!this.turn) this.updateQualityGovernor(rawFrameMs, realDt);

    // Gentle keyboard pan (WASD / Arrow keys)
    if (this.keysDown.size) {
      const view = this.currentView();
      const step = 4.2 * (view.distance / 24) * realDt;
      const x = Number(this.keysDown.has('d') || this.keysDown.has('arrowright')) - Number(this.keysDown.has('a') || this.keysDown.has('arrowleft'));
      const z = Number(this.keysDown.has('s') || this.keysDown.has('arrowdown')) - Number(this.keysDown.has('w') || this.keysDown.has('arrowup'));
      if (x || z) this.setView({ x: view.x + x * step, z: view.z + z * step, distance: view.distance });
    }

    // A replay creates a fresh grid even when the map seed stays the same.
    if (this.sim.grid !== this.renderedGrid) {
      this.rebuildWorld();
    }

    // Check season theme change
    const theme: SeasonTheme = this.sim.seasonTheme ?? 'autumn';
    if (theme !== this.lastSeasonTheme) {
      this.lastSeasonTheme = theme;
      applySeasonThemeToUniforms(this.sharedUniforms, theme);
    }

    // Decay micro camera shake
    if (this.shakeTimer > 0) {
      this.shakeTimer = Math.max(0, this.shakeTimer - realDt);
    }

    const perf = this.perfHook;
    const tFrameStart = perf ? performance.now() : 0;

    // Step the game, unless the fight is holding still
    if (this.hitstopTimer > 0) {
      this.hitstopTimer = Math.max(0, this.hitstopTimer - realDt);
      this.sim.step(0);
    } else {
      this.sim.step(realDt, this.nightIsFalling());
    }
    const events = this.sim.drainEvents();
    if (events.length > 0) {
      this.handleSimEvents(events);
    }
    const tAfterSim = perf ? performance.now() : 0;

    const selectedCard = this.getSelectedCard() ?? null;

    const hover = this.sim.hoveredTile;
    const placementCheck = this.sim.phase === 'DAY_PHASE' && selectedCard && hover
      ? this.checkPlacement(hover, selectedCard)
      : null;

    // Use the same proposed network for the dotted links and the pale wash.
    const previewLinks = hover && selectedCard && placementCheck?.valid
        ? this.sim.getPreviewLinks?.(hover, selectedCard.tileId)
        : undefined;
    const previewWash = hover && previewLinks?.relayRadius
      ? { ...gridToWorld(hover.x, hover.y), radius: previewLinks.relayRadius }
      : undefined;

    // Update baked 128x128 lightmap & shared shader uniforms ONCE per frame
    const lights = this.sim.getLightSources();
    let lightMapLights = lights;
    // Dim lights that go out when viewing tonight's boss OR hovering a light-snuffing boss pin.
    const hudFocus = this.sim.phase === 'DAY_PHASE' ? boardUi.getHudFocus() : null;
    const bossLightsFocus = this.sim.phase === 'DAY_PHASE' && (this.sim.hitView === 'boss' || hudFocus === 'boss_lights');
    const snuffedLanterns = bossLightsFocus
      ? (this.sim.getDimmedLights?.(hudFocus === 'boss_lights') ?? [])
      : [];
    if (snuffedLanterns.length > 0) {
      const out = snuffedLanterns.map((p) => gridToWorld(p.x, p.y));
      lightMapLights = lights.filter((l) => !out.some((p) => Math.hypot(p.x - l.x, p.z - l.z) < 0.5));
    }
    if (this.sim.phase === 'VICTORY') {
      this.victoryWashRadius = this.reducedMotion
        ? 18
        : Math.min(18, this.victoryWashRadius + realDt * 7.5);
      const fp = this.sim.firePos ?? FIRE_POS;
      const fw = gridToWorld(fp.x, fp.y);
      lightMapLights = [
        ...lights,
        { x: fw.x, y: 0.4, z: fw.z, radius: this.victoryWashRadius, intensity: 1.0 },
      ];
    } else {
      this.victoryWashRadius = 0;
    }
    // A won run paints past the edge of the sheet and colours the whole wood.
    this.postProcess.setSheetSpread(Math.max(0, this.victoryWashRadius - 6) * 2.4);
    this.lightMap.update(lightMapLights, this.elapsedTime, realDt, previewWash, undefined, this.nightShown > 0.005);
    this.turnLight(realDt);
    // With reduced motion the wind drops: leaves, grass and water hold still
    if (!this.reducedMotion) this.sharedUniforms.uTime.value = this.elapsedTime;
    const tAfterLightMap = perf ? performance.now() : 0;

    // Sync world visuals
    this.syncTiles(this.elapsedTime);
    // Held still, the raiders and the ink stop where they are. The wind and the Fire carry on
    const fightDt = this.hitstopTimer > 0 ? 0 : realDt;
    this.syncEnemies(this.elapsedTime, fightDt);
    this.raiderPositions.length = 0;
    for (const v of this.enemyVisuals.values()) {
      this.raiderPositions.push(v.group.position);
    }
    this.storyCritters.update(
      {
        phase: this.sim.phase,
        firePos: this.sim.firePos ?? FIRE_POS,
        grid: this.sim.grid,
        nightFactor: this.sim.nightFactor,
        marked: this.sim.phase === 'DAY_PHASE' && selectedCard ? this.cachedValidTiles : [],
        fireHp: this.lastFireHp,
        fireMaxHp: 10,
        reducedMotion: this.reducedMotion,
        getElevation: (gx, gy) => this.getElevationAtContinuous(gx, gy),
        raiders: this.raiderPositions,
      },
      this.elapsedTime,
      realDt,
    );
    const tAfterSync = perf ? performance.now() : 0;

    // Live path preview when hovering a valid Cobble Path (or auto-bridge) placement
    let displayWavePlan = this.sim.wavePlan;
    if (selectedCard?.tileId === 'path' && hover && placementCheck) {
      if (placementCheck.valid) {
        const previewKey = `${this.placementRevision}|${hover.x},${hover.y}|${placementCheck.willAutoBridge ? 1 : 0}`;
        if (
          this.hoverPreviewSourcePlan !== this.sim.wavePlan ||
          this.hoverPreviewKey !== previewKey ||
          !this.hoverPreviewPlan
        ) {
          this.hoverPreviewSourcePlan = this.sim.wavePlan;
          this.hoverPreviewKey = previewKey;
          this.hoverPreviewPlan = this.sim.getWavePlanPreview?.(hover, selectedCard) ?? null;
        }
        displayWavePlan = this.hoverPreviewPlan ?? this.sim.wavePlan;
      } else {
        this.hoverPreviewKey = '';
        this.hoverPreviewPlan = null;
      }
    } else {
      this.hoverPreviewKey = '';
      this.hoverPreviewPlan = null;
    }

    // Effects layers
    this.effects.updateLinks(this.sim.links, this.sim.grid, this.sim.simTime, this.sim.nightFactor, this.networkVisible);
    this.effects.updateWavePreviews(
      displayWavePlan,
      this.sim.grid,
      this.sim.phase === 'DAY_PHASE',
      this.elapsedTime,
      Boolean(this.sim.getWavePlanPreview)
    );
    this.syncWavePreviewFigures(this.elapsedTime, realDt);
    this.syncSpotlightRaiders(this.elapsedTime, realDt);
    this.syncEdgeArrows();
    this.syncPathLabels();
    this.syncHitMarks();
    this.syncPlanMarks();
    this.syncPathheadArches(displayWavePlan);

    if (this.sim.phase === 'DAY_PHASE' && selectedCard && !boardUi.getSpotlight()) {
      const frontier = Boolean(this.sim.isFrontierMode?.());
      const overlayKey = `${this.placementRevision}|${selectedCard?.tileId}|${this.sim.links.length}|${this.sim.wavePlan.day}|${frontier ? 1 : 0}`;
      if (overlayKey !== this.validTilesCacheKey) {
        this.validTilesCacheKey = overlayKey;
        this.cachedValidTiles.length = 0;
        this.cachedLinkTiles.length = 0;
        const isRunMode = Boolean(this.sim.getWavePlanPreview);
        const forBossLights = selectedCard.tileId === 'lantern' && !!this.sim.planningForBossLights;
        for (let gy = 0; gy < GRID_SIZE; gy++) {
          for (let gx = 0; gx < GRID_SIZE; gx++) {
            const p = { x: gx, y: gy };
            if (!selectedCard || !this.checkPlacement(p, selectedCard).valid) continue;
            const tile = this.sim.grid[gy][gx];
            if (isRunMode && selectedCard.tileId === 'path') {
              // Path extension tips are often in unlit ink — always highlight them boldly.
              this.cachedValidTiles.push(p);
              this.cachedLinkTiles.push(p);
              continue;
            }
            if (frontier || isRunMode) {
              this.cachedValidTiles.push(p);
              if (selectedCard.tileId === 'acorn_tower' || selectedCard.tileId === 'beehive') {
                const forecast = this.sim.getTowerWaveForecast?.(selectedCard.tileId, p);
                if (forecast?.routes.length && tile.isConnectedToFire) this.cachedLinkTiles.push(p);
              } else if (selectedCard.tileId === 'lantern') {
                const links = this.sim.getPreviewLinks?.(p, selectedCard.tileId);
                if (forBossLights ? this.sim.getBossLanternScore!(p) : isRunMode && (links?.neighborPositions.length ?? 0) >= 2) {
                  this.cachedLinkTiles.push(p);
                }
              }
              continue;
            }
            if ((selectedCard.tileId === 'acorn_tower' || selectedCard.tileId === 'beehive') && tile.isConnectedToFire) {
              const forecast = this.sim.getTowerWaveForecast?.(selectedCard.tileId, p);
              this.cachedValidTiles.push(p);
              if (forecast?.routes.length) this.cachedLinkTiles.push(p);
              continue;
            }
            const links = this.sim.getPreviewLinks
              ? this.sim.getPreviewLinks(p, selectedCard.tileId)
              : { neighborPositions: [] };
            const isTactical =
              selectedCard.tileId === 'lantern'
                ? links.neighborPositions.length > 0
                : tile.isConnectedToFire || links.neighborPositions.length > 0;
            if (isTactical) {
              this.cachedValidTiles.push(p);
            }
          }
        }
      }
      this.effects.updateValidTilesOverlay(
        this.cachedValidTiles,
        this.cachedLinkTiles,
        this.sim.grid,
        this.elapsedTime,
        true,
        selectedCard.tileId === 'path',
        selectedCard.tileId === 'lantern' && !!this.sim.planningForBossLights
      );
    } else {
      this.validTilesCacheKey = '';
      this.effects.updateValidTilesOverlay([], [], this.sim.grid, this.elapsedTime, false);
    }

    if (selectedCard && hover && placementCheck && !this.sim.canLiftPath?.(hover)) {
      const relicPositions = selectedCard.tileId === 'lantern' ? this.getSleepingRelicPositions() : undefined;
      const pathTiles = selectedCard.tileId === 'beehive' && this.sim.modifier === 'bees'
        ? this.sim.pathheads?.[0]?.tiles
        : undefined;
      this.effects.updatePlacementPreview(
        hover,
        selectedCard.tileId,
        placementCheck.valid,
        Boolean(placementCheck.willAutoBridge),
        this.sim.grid,
        this.elapsedTime,
        LINK_RANGE,
        previewLinks,
        undefined,
        {
          modifier: this.sim.modifier ?? null,
          relicPositions,
          isHighGround: Boolean(this.sim.grid[hover.y]?.[hover.x]?.isCliff),
          pathTiles,
          isLit: this.sim.isPlanningPointLit
            ? (p) => Boolean(this.sim.isPlanningPointLit!(p))
            : undefined,
        },
      );
    } else {
      this.effects.updatePlacementPreview(null, null, false, false, this.sim.grid, this.elapsedTime);
    }

    const spotlight = this.sim.phase === 'DAY_PHASE' ? boardUi.getSpotlight() : null;
    const relicGlint = this.sim.phase === 'DAY_PHASE' && !this.sim.relicAwake && performance.now() < boardUi.getRelicPulseUntil();
    const archPositions = (this.sim.pathheads ?? []).flatMap((th) => th.tiles[0] ? [th.tiles[0]] : []);
    const molePositions = this.sim.getMoleSurfaceTiles?.(spotlight === 'mole') ?? [];
    const stagSnuffed = spotlight === 'pale_stag' ? (this.sim.getDimmedLights?.(true) ?? []) : [];
    const activeFocus = spotlight === 'fire'
      ? 'fire'
      : spotlight === 'relics'
        ? 'relics'
        : spotlight === 'mole'
          ? 'mole'
          : spotlight === 'boar'
            ? 'boar'
            : spotlight === 'root_brute'
              ? 'root_brute'
              : spotlight === 'pale_stag' && stagSnuffed.length > 0
                ? 'boss_lights'
                : bossLightsFocus && snuffedLanterns.length > 0
                  ? 'boss_lights'
                  : hudFocus === 'relics' || relicGlint
                    ? 'relics'
                    : hudFocus === 'bees' && this.sim.modifier === 'bees'
                      ? 'bees'
                      : null;
    this.effects.updateFocusOverlay(activeFocus, this.sim.grid, this.elapsedTime, realDt, this.reducedMotion, {
      relicPositions: activeFocus === 'relics' ? this.getSleepingRelicPositions() : undefined,
      pathTiles: activeFocus === 'bees' ? this.sim.pathheads?.[0]?.tiles : undefined,
      isLit: activeFocus === 'bees' && this.sim.isPlanningPointLit
        ? (p) => Boolean(this.sim.isPlanningPointLit!(p))
        : undefined,
      snuffedLanterns: activeFocus === 'boss_lights' ? (spotlight === 'pale_stag' ? stagSnuffed : snuffedLanterns) : undefined,
      firePos: activeFocus === 'fire' ? (this.sim.firePos ?? FIRE_POS) : undefined,
      archPositions: activeFocus === 'fire' || activeFocus === 'boar' || activeFocus === 'root_brute' ? archPositions : undefined,
      molePositions: activeFocus === 'mole' ? molePositions : undefined,
    });

    const aiming = selectedCard?.tileId === 'lantern' && hover && (placementCheck?.valid || placementCheck?.tooFar);
    this.effects.strings.aim(
      aiming ? hover : null,
      aiming ? this.sim.grid.flat().filter((t) => t.isConnectedToFire && (t.tileId === 'fire' || t.tileId === 'lantern')).map((t) => t.gridPos) : [],
      this.sim.grid,
      this.elapsedTime,
    );

    this.effects.updateBuildingHover(
      hover && !selectedCard && !this.isPanning && !this.isPinching && this.sim.phase !== 'TITLE'
        ? this.hoveredBuilding ?? hover
        : null,
      this.sim.grid
    );

    this.effects.updateProjectiles(this.sim.projectiles.map((p) => ({ ...p, to: this.whereDrawn(p.to) })), this.sim.grid, this.elapsedTime);
    this.effects.update(
      realDt,
      realDt * this.sim.timeScale,
      this.elapsedTime,
      this.sim.nightFactor,
      this.fireSmokeAnchor,
      lights
    );

    this.updateCameraTransform(this.elapsedTime);
    if (this.sim.phase !== 'NIGHT_PHASE') this.bossInWoods.stop();
    else if (!this.nightIsFalling() && !this.contextLost) {
      this.bossInWoods.update(realDt * Math.min(1, this.sim.timeScale), this.elapsedTime, this.reducedMotion, this.renderer, this.camera);
    }
    const tAfterEffects = perf ? performance.now() : 0;
    let tAfterShadow = tAfterEffects;
    let tAfterPost = tAfterEffects;
    if (!this.contextLost) {
      // Smoothly shift key directional light angle from golden-hour sun to moonlit sky
      this.tempKeyLightDir
        .copy(this.envMaps.sunDirDay)
        .lerp(this.envMaps.moonDirNight, this.keyLightNight())
        .normalize();
      this.sharedUniforms.uLightDir.value.copy(this.tempKeyLightDir);

      // 1. Render dedicated directional Shadow Depth Map (soft PCF contact shadows)
      const glbVer = getGlbAttachVersion();
      if (glbVer !== this.lastGlbAttachVersion) {
        this.lastGlbAttachVersion = glbVer;
        this.shadowPass.invalidateCache();
      }
      const dynamicUnitsActive =
        this.sim.enemies.length > 0 ||
        this.sim.phase === 'NIGHT_PHASE';
      // Throttle dynamic shadow map updates (soft 5-tap PCF shadows stay smooth)
      this.shadowFrameCounter++;
      const shadowThrottle = this.qualityTier === 'low' ? 4 : this.qualityTier === 'balanced' ? 3 : 2;
      const forceShadow = dynamicUnitsActive && this.shadowFrameCounter % shadowThrottle === 0;
      const renderedShadow =
        !dynamicUnitsActive || forceShadow
          ? this.shadowPass.render(
              this.renderer,
              this.scene,
              this.tempKeyLightDir,
              // By day this picture is kept, so an animal's shadow would stay behind when it walks on
              [this.effects.group, this.storyCritters.group],
              [this.unitGroup],
              dynamicUnitsActive,
              forceShadow
            )
          : false;
      this.sharedUniforms.uShadowMatrix.value.copy(this.shadowPass.shadowMatrix);
      tAfterShadow = perf ? performance.now() : 0;

      // 2. Render HDR scene -> SSAO -> Bloom -> Motion Blur -> TAA -> ACES Filmic Composite
      // If ShadowMapPass just ran, all world matrices are fresh; skip redundant full-tree walk.
      const prevMatrixAuto = this.scene.matrixWorldAutoUpdate;
      if (renderedShadow) {
        this.scene.matrixWorldAutoUpdate = false;
      }
      const tilePx = this.boardHeight / (2 * Math.tan(THREE.MathUtils.degToRad(this.camera.fov) / 2) * this.camera.position.length());
      this.sharedUniforms.uClose.value = THREE.MathUtils.smoothstep(tilePx, DETAIL_FROM_PX, DETAIL_FULL_PX);
      bindInkDetail(this.sharedUniforms.uClose.value);
      this.postProcess.render(this.scene, this.camera, this.nightShown, this.elapsedTime, this.turn);
      this.effects.drawLabels(this.renderer, this.camera);
      this.scene.matrixWorldAutoUpdate = prevMatrixAuto;
      tAfterPost = perf ? performance.now() : 0;

      if (perf) {
        perf.samples++;
        perf.simMs = tAfterSim - tFrameStart;
        perf.lightMapMs = tAfterLightMap - tAfterSim;
        perf.syncMs = tAfterSync - tAfterLightMap;
        perf.effectsMs = tAfterEffects - tAfterSync;
        perf.shadowMs = tAfterShadow - tAfterEffects;
        perf.postMs = tAfterPost - tAfterShadow;
        perf.totalCpuMs = tAfterPost - tFrameStart;
        perf.calls = this.renderer.info.render.calls;
        perf.triangles = this.renderer.info.render.triangles;
        perf.geometries = this.renderer.info.memory.geometries;
        perf.textures = this.renderer.info.memory.textures;
        perf.programs = this.renderer.info.programs?.length ?? 0;
        perf.phase = this.sim.phase;
        perf.enemies = this.sim.enemies.length;
        perf.lights = lights.length;
        perf.quality = this.qualityTier;
        perf.dpr = this.renderer.getPixelRatio();
      }
    }

    // Snapshot churn gating: skip 15 Hz churn on static screens unless phase/events change
    this.snapshotAccum += realDt;
    const isStaticPhase =
      this.sim.phase === 'TITLE' ||
      this.sim.phase === 'VICTORY' ||
      this.sim.phase === 'GAME_OVER';
    const phaseChanged = this.sim.phase !== this.lastSnapshotPhase;
    const hasMajorEvent = events.some(
      (ev) =>
        ev.type === 'FIRE_DAMAGED' ||
        ev.type === 'DAWN_CHIME' ||
        ev.type === 'NIGHTFALL' ||
        ev.type === 'BOSS_SPAWNED'
    );

    if (phaseChanged || hasMajorEvent) {
      this.snapshotAccum = 0;
      this.lastSnapshotPhase = this.sim.phase;
      this.callbacks.onSnapshot();
    } else if (!isStaticPhase) {
      const interval = events.length > 0 ? 0.05 : 0.08;
      if (this.snapshotAccum >= interval) {
        this.snapshotAccum = 0;
        this.callbacks.onSnapshot();
      }
    }
  };

  // ---------------------------------------------------------------------------
  // Pointer & keyboard input
  // ---------------------------------------------------------------------------

  private updatePointerNdc(e: PointerEvent, offsetY = 0): void {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointerNdc.y = -((e.clientY + offsetY - rect.top) / rect.height) * 2 + 1;
  }

  private mapInputBlocked(): boolean {
    if (this.interactionBlocked) return true;
    if (this.sim.phase === 'DAY_PHASE' && boardUi.getSpotlight()) return true;
    return Array.from(document.querySelectorAll<HTMLElement>('dialog[open], [role="dialog"], [role="alertdialog"]'))
      .some((dialog) => dialog.getAttribute('aria-hidden') !== 'true' && dialog.getClientRects().length > 0);
  }

  private clearBoardInput(snapshot = true): void {
    this.keysDown.clear();
    const pointers = Array.from(this.activePointers.keys());
    this.activePointers.clear();
    for (const id of pointers) {
      if (this.renderer.domElement.hasPointerCapture(id)) this.renderer.domElement.releasePointerCapture(id);
    }
    this.isPanning = this.isPinching = this.hadMultiTouch = false;
    this.panPointerId = null;
    this.keyboardTile = null;
    this.suppressedHover = null;
    this.clearHover();
    if (snapshot) this.forceSnapshot();
  }

  private clearHover(): void {
    this.hoveredBuilding = null;
    this.sim.setHoveredTile(null);
  }

  private raycastGridTile(e: PointerEvent, offsetY = 0): GridPos | null {
    this.updatePointerNdc(e, offsetY);
    this.raycaster.setFromCamera(this.pointerNdc, this.camera);
    // High ground stands in front of the tiles behind it, so look for it first.
    this.groundPlane.constant = -HILL_TOP;
    if (this.raycaster.ray.intersectPlane(this.groundPlane, this.tempIntersect)) {
      const top = worldToGrid(this.tempIntersect.x, this.tempIntersect.z);
      if (isInBounds(top.x, top.y) && this.sim.grid[top.y][top.x].isCliff) return top;
    }
    // Pass 1: intersect nominal ground plane to pick candidate tile
    this.groundPlane.constant = -0.12;
    if (!this.raycaster.ray.intersectPlane(this.groundPlane, this.tempIntersect)) {
      return null;
    }
    let g = worldToGrid(this.tempIntersect.x, this.tempIntersect.z);
    if (isInBounds(g.x, g.y)) {
      // Pass 2: refine against the candidate tile's actual top surface height (e.g. cobble/creek)
      const elev = this.getElevationAtContinuous(g.x, g.y);
      this.groundPlane.constant = -elev;
      if (this.raycaster.ray.intersectPlane(this.groundPlane, this.tempIntersect)) {
        const refined = worldToGrid(this.tempIntersect.x, this.tempIntersect.z);
        if (isInBounds(refined.x, refined.y)) {
          g = refined;
        }
      }
    }
    return isInBounds(g.x, g.y) ? g : null;
  }

  /** Cast the current pointer ray against nearby props, whose roofs can project over other tiles. */
  private raycastBuilding(ground: GridPos): GridPos | null {
    let nearest: GridPos | null = null;
    let nearestDistance = Infinity;
    const meshes: THREE.Mesh[] = [];
    const hits: THREE.Intersection[] = [];
    for (let y = Math.max(0, ground.y - 3); y <= Math.min(GRID_SIZE - 1, ground.y + 3); y++) {
      for (let x = Math.max(0, ground.x - 3); x <= Math.min(GRID_SIZE - 1, ground.x + 3); x++) {
        meshes.length = 0;
        this.collectStructureMeshes(x, y, meshes);
        if (meshes.length === 0) continue;
        hits.length = 0;
        this.raycaster.intersectObjects(meshes, false, hits);
        if (hits.length > 0 && hits[0].distance < nearestDistance) {
          nearest = { x, y };
          nearestDistance = hits[0].distance;
        }
      }
    }
    return nearest;
  }

  private getPinch(): { x: number; y: number; distance: number } {
    const [a, b] = Array.from(this.activePointers.values());
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, distance: Math.hypot(b.x - a.x, b.y - a.y) };
  }

  private raycastWavePreview(e: PointerEvent): EnemyKind | null {
    this.updatePointerNdc(e);
    this.raycaster.setFromCamera(this.pointerNdc, this.camera);
    return this.effects.hitWavePreview(this.raycaster);
  }

  private onPointerMove = (e: PointerEvent): void => {
    if (this.mapInputBlocked()) return;
    const tracked = this.activePointers.get(e.pointerId);
    if (tracked) {
      tracked.x = e.clientX;
      tracked.y = e.clientY;
    }

    // Two fingers zoom toward their centre and drag the map with it.
    if (this.isPinching && this.activePointers.size >= 2) {
      const next = this.getPinch();
      const last = this.pinchLast;
      if (last.distance > 12 && next.distance > 12) this.dragView(last, next, last.distance / next.distance);
      this.pinchLast = next;
      return;
    }

    const point = { x: e.clientX, y: e.clientY };

    // Touch single-finger drag panning (>10px threshold) vs tap
    if (e.pointerType === 'touch' && tracked && this.activePointers.size === 1) {
      if (this.hadMultiTouch) return;
      const dist = Math.hypot(e.clientX - this.pointerDownPos.x, e.clientY - this.pointerDownPos.y);
      this.pointerMovedDist = Math.max(this.pointerMovedDist, dist);

      if (!this.isPanning && dist > 10) {
        this.isPanning = true;
        this.panPointerId = e.pointerId;
      }

      if (this.isPanning && this.panPointerId === e.pointerId) {
        this.dragView(this.panLast, point);
        this.panLast = point;
      }
      return;
    }

    // A primary-button drag pans, while a small movement remains a click.
    if (tracked && e.pointerType !== 'touch' && (e.buttons & 1) && !this.isPanning) {
      const dx = e.clientX - this.pointerDownPos.x;
      const dy = e.clientY - this.pointerDownPos.y;
      this.pointerMovedDist = Math.max(this.pointerMovedDist, Math.hypot(dx, dy));
      if (this.pointerMovedDist > 5) {
        this.isPanning = true;
        this.panPointerId = e.pointerId;
      }
    }

    if (this.isPanning && (this.panPointerId === null || this.panPointerId === e.pointerId)) {
      this.pointerMovedDist = Math.max(this.pointerMovedDist, Math.hypot(e.clientX - this.pointerDownPos.x, e.clientY - this.pointerDownPos.y));
      this.dragView(this.panLast, point);
      this.panLast = point;
      return;
    }

    if (e.pointerType === 'touch' || !PLAYING_PHASES.has(this.sim.phase)) return;
    this.keyboardTile = null;
    this.renderer.domElement.style.cursor = !this.sim.selectedCardUid && this.raycastWavePreview(e) ? 'pointer' : '';
    const tile = this.raycastGridTile(e);
    if (tile && this.suppressedHover?.uid === this.sim.selectedCardUid && sameTile(tile, this.suppressedHover.pos)) return;
    this.suppressedHover = null;
    this.hoveredBuilding = tile && !this.sim.selectedCardUid ? this.raycastBuilding(tile) : null;
    this.sim.setHoveredTile(tile);
  };

  private onPointerLeave = (event: PointerEvent): void => {
    this.hoveredBuilding = null;
    if (event.pointerType !== 'touch' && !this.keyboardTile && this.sim.hoveredTile) {
      this.sim.setHoveredTile(null);
      this.forceSnapshot();
    }
  };

  private onPointerDown = (e: PointerEvent): void => {
    if (this.mapInputBlocked()) return;
    this.hoveredBuilding = null;
    this.keyboardTile = null;
    this.entryStart = null;
    this.activePointers.set(e.pointerId, {
      x: e.clientX,
      y: e.clientY,
      pointerType: e.pointerType,
    });

    if (this.activePointers.size >= 2) {
      this.isPinching = true;
      this.hadMultiTouch = true;
      this.isPanning = false;
      this.panPointerId = null;
      this.clearHover();
      this.forceSnapshot();
      this.pinchLast = this.getPinch();
      return;
    }

    this.hadMultiTouch = false;
    this.isPinching = false;
    this.pointerDownPos = { x: e.clientX, y: e.clientY };
    this.panLast = { x: e.clientX, y: e.clientY };
    this.pointerMovedDist = 0;
    this.isPanning = false;

    if (e.pointerType === 'touch') {
      try {
        this.renderer.domElement.setPointerCapture(e.pointerId);
      } catch {
        // ignore capture errors on synthetic events
      }
      return;
    }

    if (e.button === 0) {
      if (PLAYING_PHASES.has(this.sim.phase)) this.renderer.domElement.focus({ preventScroll: true });
      try {
        this.renderer.domElement.setPointerCapture(e.pointerId);
      } catch {
        // ignore capture errors on synthetic events
      }
    }

    if (e.button === 1 || (e.button === 0 && e.shiftKey)) {
      this.isPanning = true;
      this.panPointerId = e.pointerId;
      try {
        this.renderer.domElement.setPointerCapture(e.pointerId);
      } catch {
        // ignore capture errors on synthetic events
      }
    }
  };

  private getTileName(pos: GridPos): string {
    const tile = this.sim.grid[pos.y][pos.x];
    if (tile.tileId === 'meadow') {
      if (tile.isCliff) return 'High ground';
      if (tile.isThorn) return 'Thorns';
      if (tile.terrain === 'creek') return 'Creek';
      if (tile.elevation >= HIGH_GROUND_ELEVATION) return 'High ground';
      return 'Meadow';
    }
    return TILE_SPECS[tile.tileId].name;
  }

  private getTilePower(pos: GridPos): string {
    const tile = this.sim.grid[pos.y][pos.x];
    if (tile.isConnectedToFire) return 'Lit';
    return 'Unlit';
  }

  private getSelectedCard(): TileCard | undefined {
    return this.sim.hand.find((card) => card.uid === this.sim.selectedCardUid);
  }

  private checkPlacement(pos: GridPos, card: TileCard): ReturnType<typeof canPlaceTile> {
    return this.sim.getCardPlacement?.(pos, card)
      ?? canPlaceTile(this.sim.grid, pos, card.tileId, Boolean(this.sim.isFrontierMode?.()));
  }

  private actOnBoard(pos: GridPos, input: 'mouse' | 'touch' | 'keyboard'): void {
    const act = () => this.sim.phase === 'DAY_PHASE' &&
      (this.callbacks.onBoardAction ? this.callbacks.onBoardAction(pos) : this.sim.handleTileLeftClick(pos));
    this.sim.setHoveredTile(pos);
    const card = this.sim.phase === 'DAY_PHASE' ? this.getSelectedCard() : undefined;
    const announce = this.callbacks.onAnnounce;
    if (card) {
      const check = this.checkPlacement(pos, card);
      if (act()) {
        this.sim.setHoveredTile(null);
        this.suppressedHover = { pos, uid: card.uid };
        const name = this.getTileName(pos);
        const power = this.getTilePower(pos);
        announce?.(`Placed ${name}. ${power}.`);
      } else {
        announce?.(check.reason ?? `Can’t place ${card.name} here.`);
      }
    } else {
      act();
      if (input === 'keyboard') announce?.(`${this.getTileName(pos)}. ${this.getTilePower(pos)}. No action here.`);
    }
    if (!this.callbacks.onBoardAction) this.forceSnapshot();
  }

  private onPointerUp = (e: PointerEvent): void => {
    const tracked = this.activePointers.delete(e.pointerId);
    if (this.renderer.domElement.hasPointerCapture(e.pointerId)) {
      this.renderer.domElement.releasePointerCapture(e.pointerId);
    }
    if (!tracked || this.mapInputBlocked()) {
      if (tracked) this.clearBoardInput();
      return;
    }

    if (this.isPinching || this.hadMultiTouch) {
      if (this.activePointers.size < 2) this.isPinching = false;
      if (this.activePointers.size === 0) this.hadMultiTouch = false;
      return;
    }
    if (this.isPanning && this.panPointerId === e.pointerId) {
      this.isPanning = false;
      this.panPointerId = null;
      return;
    }
    if (!PLAYING_PHASES.has(this.sim.phase)) return;

    const isTouch = e.pointerType === 'touch';
    if (this.pointerMovedDist > (isTouch ? 10 : 5)) return;

    if (!isTouch && e.button === 2) {
      this.sim.setHoveredTile(null);
      this.forceSnapshot();
      return;
    }
    if (!isTouch && e.button !== 0) return;
    if (document.elementFromPoint(e.clientX, e.clientY) !== this.renderer.domElement) return;

    const aiming = this.sim.selectedCardUid;
    const ground = this.raycastGridTile(e);
    const card = this.getSelectedCard();
    const previewKind = ground && this.sim.canLiftPath?.(ground) ? null : !aiming || !ground || (card && !this.checkPlacement(ground, card).valid) ? this.raycastWavePreview(e) : null;
    if (previewKind) {
      this.callbacks.onPreviewEnemy(previewKind);
      return;
    }
    const building = ground && !aiming ? this.raycastBuilding(ground) : null;
    const inspectable = (pos: GridPos | null): pos is GridPos => {
      if (!pos || this.sim.phase !== 'DAY_PHASE') return false;
      const tile = this.sim.grid[pos.y][pos.x];
      return TILE_SPECS[tile.tileId].placeable && tile.tileId !== 'path';
    };
    const inspect = inspectable(building) ? building : inspectable(ground) ? ground : null;
    const tile = inspect ?? building ?? ground;
    if (tile) this.actOnBoard(tile, isTouch ? 'touch' : 'mouse');
    else if (!aiming) this.forceSnapshot();
  };

  private onPointerCancel = (e: PointerEvent): void => {
    this.activePointers.delete(e.pointerId);
    if (this.panPointerId === e.pointerId) {
      this.isPanning = false;
      this.panPointerId = null;
    }
    if (this.activePointers.size < 2) {
      this.isPinching = false;
    }
    if (this.activePointers.size === 0) {
      this.hadMultiTouch = false;
    }
  };

  private onWheel = (e: WheelEvent): void => {
    if (this.mapInputBlocked()) return;
    e.preventDefault();
    this.zoomBy(getWheelZoomFactor(e.deltaY, e.deltaMode, e.ctrlKey), { x: e.clientX, y: e.clientY });
  };

  private onContextMenu = (e: MouseEvent): void => {
    e.preventDefault();
  };

  private onWebGLContextLost = (e: Event): void => {
    e.preventDefault();
    this.contextLost = true;
    this.callbacks.onContextLost?.(true);
  };

  private onWebGLContextRestored = (): void => {
    this.contextLost = false;
    this.callbacks.onContextLost?.(false);
    this.handleResize();
    this.refreshWorld();
  };

  private onKeyDown = (e: KeyboardEvent): void => {
    if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || this.mapInputBlocked()) return;
    if (!PLAYING_PHASES.has(this.sim.phase) || document.querySelector(':popover-open')) return;
    const target = e.target instanceof HTMLElement ? e.target : null;
    const k = e.key.toLowerCase();
    if (['+', '=', '-', '_', '0'].includes(k) && !target?.closest('input, textarea, select, [contenteditable]')) {
      e.preventDefault();
      if (k === '0') this.resetCamera();
      else this.zoomBy(k === '-' || k === '_' ? ZOOM_STEP : 1 / ZOOM_STEP);
      return;
    }
    if (target?.closest(BOARD_TOOLS_SELECTOR)) return;
    if (e.shiftKey && ['w', 'a', 's', 'd'].includes(k)) {
      this.entryStart = null;
      this.keysDown.add(k);
      return;
    }
    const direction = ARROW_DIRECTIONS[k];
    if (direction || (k === 'enter' && target === this.renderer.domElement)) {
      e.preventDefault();
      e.stopImmediatePropagation();
      this.entryStart = null;
      this.renderer.domElement.focus({ preventScroll: true });
      const focused = this.keyboardTile ?? this.sim.hoveredTile 
        ?? this.sim.firePos ?? FIRE_POS;
      if (direction) {
        const [dx, dy] = direction;
        const next = { x: focused.x + dx, y: focused.y + dy };
        this.keyboardTile = isInBounds(next.x, next.y) ? next : focused;
        this.keepTileInView(this.keyboardTile);
        this.sim.setHoveredTile(this.keyboardTile);
        this.hoveredBuilding = null;
        this.suppressedHover = null;
        this.forceSnapshot();
        this.announceKeyboardTile(this.keyboardTile);
      } else if (!e.repeat) {
        this.keyboardTile = focused;
        this.actOnBoard(focused, 'keyboard');
      }
    } else if (k === 'escape' && this.keyboardTile && !e.repeat) {
      e.preventDefault();
      e.stopImmediatePropagation();
      this.keyboardTile = null;
      this.sim.setHoveredTile(null);
      this.forceSnapshot();
      this.callbacks.onAnnounce?.('Canceled.');
    }
  };

  private keepTileInView(pos: GridPos): void {
    const { x, z } = gridToWorld(pos.x, pos.y);
    const projected = this.viewProbe.set(x, this.getElevationAtContinuous(pos.x, pos.y) + 0.08, z).project(this.camera);
    const { top, bottom, left, right } = getBoardViewport(this.boardWidth, this.boardHeight, this.container.parentElement ?? document);
    const screenX = (1 + projected.x) * 0.5 * this.boardWidth;
    const screenY = (1 - projected.y) * 0.5 * this.boardHeight;
    if (screenX < left || screenX > this.boardWidth - right || screenY < top || screenY > this.boardHeight - bottom) {
      this.setView({ ...this.currentView(), x, z });
    }
  }

  private announceKeyboardTile(pos: GridPos): void {
    const announce = this.callbacks.onAnnounce;
    if (!announce) return;
    const parts = [`Column ${pos.x + 1}, row ${pos.y + 1}`, this.getTileName(pos), this.getTilePower(pos)];
    const card = this.getSelectedCard();
    if (card) {
      const check = this.checkPlacement(pos, card);
      if (check.valid) {
        parts.push(`Enter to place ${card.name}`);
        if (this.cachedRouteTiles.some((route) => sameTile(route, pos))) parts.push('In reach of raiders');
      } else {
        parts.push(check.reason ?? 'Can’t build here');
      }
    }
    announce(`${parts.join('. ')}.`);
  }

  private onKeyUp = (e: KeyboardEvent): void => {
    this.keysDown.delete(e.key.toLowerCase());
  };

  private onWindowBlur = (): void => this.clearBoardInput();

  private onMotionPreference = (event: MediaQueryListEvent): void => {
    this.reducedMotion = event.matches;
    this.shakeTimer = this.hitstopTimer = 0;
    this.entryStart = null;
    this.postProcess.resetHistory();
  };

  private bindEvents(): void {
    const el = this.renderer.domElement;
    el.addEventListener('pointermove', this.onPointerMove);
    el.addEventListener('pointerleave', this.onPointerLeave);
    el.addEventListener('pointerdown', this.onPointerDown);
    el.addEventListener('pointerup', this.onPointerUp);
    el.addEventListener('pointercancel', this.onPointerCancel);
    el.addEventListener('lostpointercapture', this.onPointerCancel);
    el.addEventListener('wheel', this.onWheel, { passive: false });
    el.addEventListener('contextmenu', this.onContextMenu);
    el.addEventListener('webglcontextlost', this.onWebGLContextLost);
    el.addEventListener('webglcontextrestored', this.onWebGLContextRestored);
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onWindowBlur);
    this.motionPreference?.addEventListener('change', this.onMotionPreference);
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.rafId);
    this.resizeObserver?.disconnect();

    const el = this.renderer.domElement;
    if (boardUi.controls === this.boardControls) {
      boardUi.controls = null;
      boardUi.setArrows([]);
      boardUi.setHudFocus(null);
      boardUi.setSpotlight(null);
    }
    el.removeEventListener('pointermove', this.onPointerMove);
    el.removeEventListener('pointerleave', this.onPointerLeave);
    el.removeEventListener('pointerdown', this.onPointerDown);
    el.removeEventListener('pointerup', this.onPointerUp);
    el.removeEventListener('pointercancel', this.onPointerCancel);
    el.removeEventListener('lostpointercapture', this.onPointerCancel);
    el.removeEventListener('wheel', this.onWheel);
    el.removeEventListener('contextmenu', this.onContextMenu);
    el.removeEventListener('webglcontextlost', this.onWebGLContextLost);
    el.removeEventListener('webglcontextrestored', this.onWebGLContextRestored);
    this.bossInWoods.dispose();
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onWindowBlur);
    this.motionPreference?.removeEventListener('change', this.onMotionPreference);

    if (this.dioramaBase) {
      disposeObject3D(this.dioramaBase);
    }
    for (const entry of this.tileCache.values()) {
      disposeObject3D(entry.visual.group);
    }
    for (const vis of this.enemyVisuals.values()) {
      disposeObject3D(vis.group);
    }
    for (const vis of this.previewEnemyVisuals.values()) {
      disposeObject3D(vis.group);
    }
    this.previewEnemyVisuals.clear();
    this.spotlightRaiders.clear();
    this.tileCache.clear();
    this.enemyVisuals.clear();
    this.inkWorld.free();
    this.storyCritters.dispose();
    this.clearStaticBatches();
    disposeObject3D(this.terrainAccents);
    this.clearCliffLayer();
    disposeObject3D(this.pathheadArchLayer);

    this.effects.group.remove(this.markLayer);
    for (const mark of Object.values(this.marks)) mark.dispose();
    disposeObject3D(this.markLayer);
    this.effects.dispose();
    this.lightMap.dispose();
    this.postProcess.dispose();
    this.shadowPass.dispose();
    this.envMaps.dispose();
    clearSharedGlbMaterials(this.sharedUniforms);
    clearTileMaterialCache();
    disposeOutlineMaterials();
    this.renderer.dispose();

    if (el.parentElement === this.container) {
      this.container.removeChild(el);
    }
  }
}
