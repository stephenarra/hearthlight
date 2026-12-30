import * as THREE from 'three';
import {
  BUILDING_UPGRADE_SPECS,
  ENEMY_SPECS,
  GRID_SIZE,
  GUARD_CREW_RADIUS,
  FIRE_POS,
  HIGH_GROUND_ELEVATION,
  MAX_LIGHTS,
  PALETTE,
  PATROL_LEASH_RADIUS,
  SPECIAL_CARD_SPECS,
  SPELL_CARD_SPECS,
  LINK_RANGE,
  TILE_SIZE,
  TILE_SPECS,
  gridToWorld,
  isInBounds,
  sameTile,
  worldToGrid,
} from '../game/constants';
import { isTileLitByPosition } from '../game/network';
import { canPlaceTile, getTileSynergies } from '../game/pathfinding';
import { recomputeWavePreviews } from '../game/waves';
import type {
  CardTileKind,
  EdgeSide,
  EnemyState,
  EnemyKind,
  GamePhase,
  GridPos,
  HudSnapshot,
  LandmarkNode,
  LightSource,
  PactId,
  Projectile,
  SeasonTheme,
  SpecialCardId,
  SimEvent,
  SquadState,
  TemporaryLight,
  LightLink,
  TileCard,
  TileNode,
  WavePlan,
} from '../game/types';
import type { Card, KeeperId, NetworkPreview, PathheadState, TonightEffectKind } from '../game/runTypes';
import {
  RUN_CROSSFIRE_RANGE,
  RUN_LAST_LIGHT_BLAST_RADIUS,
  RUN_TEMP_BELL_RADIUS,
  RUN_TEMP_VOLLEY_RANGE,
  RUN_THORN_GARDEN_RANGE,
} from '../game/rules';
import type { Sim } from '../game/sim';
import { playPerfNight } from './perfScenario';
import { createBoardMark } from './boardMarks';
import { buildPathheadArch } from './pathheadArch';
import { fitBoard, getBoardBounds, getBoardViewport } from './boardView';
import { getLedgeRim, makeWoodlandLedge } from './woodlandLedge';
import { buildPainterlyCliffGroup, getCliffLayoutKey } from './painterlyCliffs';
import { EffectsManager } from './effects';
import { createPainterlyEnvMaps, type PainterlyEnvMaps } from './envMap';
import { LIGHTMAP_WORLD_HALF, LightMapField } from './lightmap';
import { PostProcessPipeline, type QualityTier } from './PostProcessPipeline';
import { ShadowMapPass } from './ShadowMapPass';
import { FIRE_PROP_OFFSET, bridgeDeckHeight, getSquadStandingPoint, getStructureGathering, structureClearance } from './villageLayout';
import { StoryCritters } from './storyCritters';
import { clearSharedGlbMaterials, getGlbAttachVersion, waitForPendingGlbLoads } from './meshes/glbLoader';
import {
  buildDioramaBase,
  buildTileMesh,
  clearTileMaterialCache,
  disposeObject3D,
  getBridgeRotationY,
  updateTileVisualState,
  type BuiltTileVisual,
} from './meshes/tileMeshes';
import {
  buildEnemyVisual,
  buildSquadVisual,
  updateEnemyVisual,
  updateSquadVisual,
  type CritterVisual,
  type SquadVisual,
} from './meshes/unitMeshes';
import {
  addInkOutline,
  applySeasonThemeToUniforms,
  createPainterlyMaterial,
  bindInkLightMap,
  createSharedUniforms,
  disposeOutlineMaterials,
  type PainterlyUniforms,
} from './shaders/painterlyShader';

export interface DioramaSim {
  keeperId?: KeeperId;
  firePos?: GridPos;
  priorityTower?: GridPos | null;
  movingTowerFrom?: GridPos | null;
  movingLanternFrom?: GridPos | null;
  towerMode?: 'move' | 'priority' | null;
  pathheads?: PathheadState[];
  breaches?: { path: GridPos[]; lastCovered?: GridPos | null }[];
  raidedPatches?: GridPos[];
  hoverInfo?: { blockedTips?: GridPos[]; exits?: GridPos[] } | null;
  isPlanningPointLit?(pos: GridPos): boolean;
  runRule?: string | null;
  armingLantern?: boolean;
  canMoveLanternTo?(from: GridPos, to: GridPos): boolean;
  selectedPathIndex?: number | null;
  redrawingPath?: boolean;
  playsLeft?: number;
  berries?: number;
  activeCard?: Card | null;
  pendingActionFrom?: GridPos | null;
  lastTacticId?: TonightEffectKind | null;
  tonightEffects?: { id: string; kind: string; pos: GridPos; tiles: GridPos[]; triggered?: boolean }[];
  armedLanterns?: Set<string>;
  getEmptyPathBrambleTiles?(): GridPos[];
  getBurningRoadTiles?: () => Array<{ pos: GridPos; runLen: number }>;
  getTonightPreviewTiles?(pos: GridPos): GridPos[];
  canArmLanternAt?(pos: GridPos): boolean;
  phase: GamePhase;
  day: number;
  seed: number;
  grid: TileNode[][];
  landmarks: LandmarkNode[];
  links: LightLink[];
  squads: SquadState[];
  enemies: EnemyState[];
  projectiles: Projectile[];
  wavePlan: WavePlan;
  simTime: number;
  nightFactor: number;
  timeScale: number;
  selectedCardUid: string | null;
  selectedSquadId: string | null;
  selectedTilePos?: GridPos | null;
  armedAbilitySquadId?: string | null;
  hoveredTile: GridPos | null;
  hand: TileCard[];
  seasonTheme?: SeasonTheme;
  tempLights?: TemporaryLight[];
  isEnemyLit?: (enemy: EnemyState) => boolean;
  activePacts?: PactId[];
  getLinkRange?(): number;
  isFrontierMode?(): boolean;
  getCardPlacement?(pos: GridPos, card: TileCard): ReturnType<typeof canPlaceTile>;
  getTowerWaveForecast?(tileId: 'acorn_tower' | 'beehive', pos: GridPos): { routes: { kind: EnemyKind }[] };
  getPreviewLinks?(
    pos: GridPos,
    tileId: CardTileKind,
    specialCardId?: SpecialCardId
  ): NetworkPreview;
  getWavePlanPreview?(pos: GridPos, card: TileCard): WavePlan | null;
  getDormantPathheads?(): { pos: GridPos; activatesOnDay: number }[];
  castSpellAt?(pos: GridPos): boolean;
  step(realDt: number): void;
  drainEvents(): SimEvent[];
  getLightSources(): LightSource[];
  getSnapshot(): HudSnapshot;
  selectCard?(uid: string | null): void;
  selectTile?(pos: GridPos | null): void;
  selectSquad(id: string | null): void;
  handleTileLeftClick(pos: GridPos): boolean;
  handleTileRightClick(pos: GridPos): boolean;
  handleEscape(): void;
  setHoveredTile(pos: GridPos | null): void;
}

export interface DioramaCallbacks {
  onSnapshot: (snap: HudSnapshot) => void;
  onAudioEvent: (ev: SimEvent) => void;
  onPreviewEnemy: (kind: EnemyKind) => void;
  onBoardAction?: (pos: GridPos) => boolean;
  onBoardCancel?: () => void;
  onContextLost?: (lost: boolean) => void;
  onAnnounce?: (text: string) => void;
}

interface TileCacheEntry {
  key: string;
  visual: BuiltTileVisual;
  placedAtTime: number;
  baseY: number;
  beaconGlow?: THREE.Mesh;
  smokeAnchor?: THREE.Vector3;
}

const DAY_BG = new THREE.Color(PALETTE.parchment);
const NIGHT_BG = new THREE.Color('#1E1E32');
const DEFAULT_TARGET = new THREE.Vector3(0, 0.12, 0.46);
const ISO_OFFSET_DIR = new THREE.Vector3(0.34, 0.56, 0.42).normalize();
const PORTRAIT_OFFSET_DIR = new THREE.Vector3(0.24, 0.66, 0.34).normalize();
const MIN_ZOOM = 0.68;
const MIN_ZOOM_TOUCH = 0.56;
const MAX_ZOOM = 1.42;
const MAX_PAN = 2.6;
const MAX_PAN_TOUCH = 3.2;
const ENTRY_DURATION = 0.8;
const ARROW_DIRECTIONS: Record<string, readonly [number, number]> = {
  arrowup: [0, -1], arrowdown: [0, 1], arrowleft: [-1, 0], arrowright: [1, 0],
};
const PLAYING_PHASES: ReadonlySet<GamePhase> = new Set(['DAY_PHASE', 'NIGHT_PHASE']);
const BOARD_TOOLS_SELECTOR = 'button, a[href], input, textarea, select, [contenteditable], [role="tab"], [role="menuitem"]';

type LightMapUniforms = PainterlyUniforms & {
  uLightMap?: { value: THREE.Texture };
  uHasLightMap?: { value: number };
  uLightMapWorldHalf?: { value: number };
};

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
  private governorWarmup = 4.0;
  private shadowFrameCounter = 0;
  private motionPreference: MediaQueryList | undefined;
  private reducedMotion = false;
  private tempKeyLightDir = new THREE.Vector3();

  private dioramaBase: THREE.Group | null = null;
  private tileGroup = new THREE.Group();
  private unitGroup = new THREE.Group();
  private storyCritters: StoryCritters;
  private victoryWashRadius = 0;
  private effects: EffectsManager;
  private markLayer = new THREE.Group();
  private marks = {
    cursor: createBoardMark('cursor', 1, false),
    lamp: createBoardMark('lamp', GRID_SIZE ** 2),
    temporary: createBoardMark('temporary', GRID_SIZE ** 2),
    route: createBoardMark('route', GRID_SIZE ** 2),
    dark: createBoardMark('dark', GRID_SIZE ** 2),
    help: createBoardMark('help', 2),
    gate: createBoardMark('gate', 1, false),
  };
  private markTransform = new THREE.Object3D();

  private tileCache = new Map<string, TileCacheEntry>();
  private crewRings = new Map<string, THREE.Mesh>();
  private statusRings = new Map<string, THREE.Mesh>();
  private terrainAccents = new THREE.Group();
  private cliffLayer = new THREE.Group();
  private lastCliffLayoutKey = '';
  private pathheadArchLayer = new THREE.Group();
  private lastPathheadArchKey = '';
  private ruleOverlayGroup = new THREE.Group();
  private lastRuleOverlayKey = '';
  private previewEnemyLayer = new THREE.Group();
  private previewEnemyVisuals = new Map<string, CritterVisual>();
  private lastPreviewEnemyKey = '';
  private lastTerrainSeed: number | null = null;
  private squadVisuals = new Map<string, SquadVisual>();
  private enemyVisuals = new Map<string, CritterVisual>();
  private renderedGrid: DioramaSim['grid'] | null = null;
  private fireSmokeAnchor: THREE.Vector3 | null = null;
  private cottageSmokeAnchors: THREE.Vector3[] = [];
  private lastFireHp = 10;
  private lastSeasonTheme: SeasonTheme | null = null;

  // Micro camera shake & hitstop
  private shakeTimer = 0;
  private shakeDuration = 0;
  private shakeIntensity = 0;
  private hitstopTimer = 0;

  // Camera controls & multi-touch state
  private camZoom = 1.0;
  private camPan = new THREE.Vector2(0, 0);
  private boardFit: ReturnType<typeof fitBoard> | null = null;
  private coverWindow: { top: number; bottom: number } | null = null;
  private boardWidth = 1;
  private boardHeight = 1;
  private fitRevision = '';
  private networkVisible = false;
  private entryShift = new THREE.Vector2();
  private pendingTouch: { pos: GridPos; uid: string | null; mode: string | null } | null = null;
  private cameraPhase: GamePhase | null = null;
  private cameraTarget = new THREE.Vector3();
  private entryStart: number | null = null;
  private entryPosition = new THREE.Vector3();
  private entryTarget = new THREE.Vector3();
  private firstTowerHelp = true;
  private keysDown = new Set<string>();
  private interactionBlocked = false;
  private keyboardTile: GridPos | null = null;
  private suppressedHover: { pos: GridPos; uid: string } | null = null;
  private touchPlacement = false;
  private touchTarget: GridPos | null = null;
  private touchDragged = false;
  private activePointers = new Map<number, { x: number; y: number; pointerType: string }>();
  private isPanning = false;
  private panPointerId: number | null = null;
  private panStart = { x: 0, y: 0 };
  private panOrigin = new THREE.Vector2(0, 0);
  private pinchStartDist = 0;
  private pinchStartZoom = 1.0;
  private isPinching = false;
  private hadMultiTouch = false;
  private pointerDownPos = { x: 0, y: 0 };
  private pointerMovedDist = 0;
  private tempOffsetDir = new THREE.Vector3();

  // Raycasting
  private raycaster = new THREE.Raycaster();
  private squadSightRay = new THREE.Raycaster();
  private squadSightTarget = new THREE.Vector3();
  private squadSightHits: THREE.Intersection[] = [];
  private nextSquadSightCheck = 0;
  private revealedSquadId: string | null = null;
  private fadedRoof: {
    mesh: THREE.Mesh;
    material: THREE.Material;
    wasCastingShadow: boolean;
    details: THREE.Object3D[];
  } | null = null;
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
    squads: number;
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
  private cachedLampTiles: GridPos[] = [];
  private cachedRouteTiles: GridPos[] = [];
  private cachedOpeningSite: GridPos | null = null;
  private forecastGrid: TileNode[][] | null = null;
  private forecastLandmarks: LandmarkNode[] | null = null;
  private forecastKey = '';
  private overlayWavePlan: WavePlan | null = null;
  private landmarkLookup = new Map<number, LandmarkNode>();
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
    const lmUniforms = this.sharedUniforms as LightMapUniforms;
    if (lmUniforms.uLightMap) {
      lmUniforms.uLightMap.value = this.lightMap.texture;
    }
    if (lmUniforms.uHasLightMap) {
      lmUniforms.uHasLightMap.value = 1.0;
    }
    if (lmUniforms.uLightMapWorldHalf) {
      lmUniforms.uLightMapWorldHalf.value = LIGHTMAP_WORLD_HALF;
    }
    bindInkLightMap(this.lightMap.texture);
    this.effects = new EffectsManager();
    this.storyCritters = new StoryCritters(this.sharedUniforms);

    this.tileGroup.name = 'tile_layer';
    this.unitGroup.name = 'unit_layer';
    this.markLayer.add(...Object.values(this.marks));
    this.effects.group.add(this.markLayer);
    this.ruleOverlayGroup.name = 'rule_overlay_group';
    this.effects.group.add(this.ruleOverlayGroup);
    this.cliffLayer.name = 'painterly_cliff_layer';
    this.pathheadArchLayer.name = 'pathhead_arch_layer';
    this.previewEnemyLayer.name = 'wave_preview_enemy_layer';
    this.scene.add(this.tileGroup, this.terrainAccents, this.cliffLayer, this.pathheadArchLayer, this.unitGroup, this.storyCritters.group, this.previewEnemyLayer, this.effects.group);

    this.rebuildWorld();
    this.updateCameraTransform(0);
    this.bindEvents();

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(this.container);

    // Emit initial snapshot immediately
    this.callbacks.onSnapshot(this.sim.getSnapshot());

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
        squads: 0,
        lights: 0,
        startGame: () => sim.startGame(9003, 'squirrel'),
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

  public captureBoard(): string {
    const previous = this.markLayer.visible;
    this.markLayer.visible = false;
    try {
      this.postProcess.render(this.scene, this.camera, this.sim.nightFactor, this.elapsedTime);
      return this.renderer.domElement.toDataURL('image/png');
    } finally {
      this.markLayer.visible = previous;
    }
  }

  public resetCamera(): void {
    this.fitRevision = "";
    this.camZoom = 1.0;
    this.camPan.set(0, 0);
    this.entryStart = null;
  }

  public forceSnapshot(): void {
    this.callbacks.onSnapshot(this.sim.getSnapshot());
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
    this.rebuildWorld();
    this.forceSnapshot();
  }

  public setCoverWindow(top: number, bottom: number): void {
    this.coverWindow = { top, bottom };
  }

  private getBaseCameraDistance(): number {
    if (this.sim.phase !== 'TITLE' && this.boardFit) return this.boardFit.distance;
    const aspect = Math.max(0.42, this.camera.aspect);
    if (this.sim.phase === 'TITLE') {
      // Frame the clearing within the gap, even when a long Keeper note wraps.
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

  // Selection alone doesn't change when choosing a rule, redrawing, buying a
  // play, or picking up a tower. All of these change which tiles are legal.
  private get placementRevision(): string {
    const s = this.sim;
    const from = s.pendingActionFrom ?? s.movingLanternFrom;
    return [this.worldRevision, s.day, s.selectedCardUid, s.runRule, s.playsLeft, s.berries,
      s.selectedPathIndex, s.redrawingPath, s.armingLantern, s.towerMode, from?.x, from?.y].join('|');
  }

  private updateBoardFit(width: number, height: number): void {
    this.boardWidth = width;
    this.boardHeight = height;
    const portraitBlend = THREE.MathUtils.clamp((0.85 - this.camera.aspect) / 0.35, 0, 1);
    this.tempOffsetDir.copy(ISO_OFFSET_DIR).lerp(PORTRAIT_OFFSET_DIR, portraitBlend).normalize();
    const { grid, wavePlan } = this.sim;
    const card = this.sim.phase === 'DAY_PHASE' ? this.getSelectedCard() : undefined;
    const points = getBoardBounds(grid, wavePlan, pos =>
      Boolean(this.sim.isPlanningPointLit?.(pos) || (card && this.checkPlacement(pos, card).valid)));
    const viewport = getBoardViewport(width, height, this.container.parentElement ?? document);
    this.boardFit = fitBoard(points, this.tempOffsetDir, this.camera.fov, width, height, viewport);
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
      if (grp.enemyCounts.briarback_boss) bossByTip.set(k, '#5B2B78');
      else if (grp.enemyCounts.stoat_boss) bossByTip.set(k, '#8E2B4E');
      else if (grp.enemyCounts.crow_boss) bossByTip.set(k, '#3E2E68');
      else if (grp.enemyCounts.gale_boss) bossByTip.set(k, '#2E6E78');
      else if (grp.enemyCounts.brute_boss) bossByTip.set(k, '#4F6A3B');
    }
    const key =
      `${this.worldRevision}|` +
      heads
        .map((th) => {
          const t0 = th.tiles[0];
          const t1 = th.tiles[1];
          const accent = t0 ? bossByTip.get(`${t0.x},${t0.y}`) ?? '#B24232' : '#B24232';
          return `${th.id}:${th.active ? 1 : 0}:${th.activatesOnDay}:${t0?.x ?? -1},${t0?.y ?? -1}:${t1?.x ?? -1},${t1?.y ?? -1}:${accent}`;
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
      const arch = buildPathheadArch(this.sharedUniforms, {
        active: th.active,
        accentHex,
        activatesOnDay: th.activatesOnDay,
      });
      // Sit just toward the outer entry side of the tip tile so enemies walk cleanly through it.
      arch.position.set(w.x - nx * 0.24, groundY, w.z - ny * 0.24);
      arch.rotation.y = Math.atan2(nx, ny);
      this.pathheadArchLayer.add(arch);
    }
    this.shadowPass.invalidateCache();
  }

  private updateCameraTransform(time: number): void {
    const isTitle = this.sim.phase === 'TITLE';
    if (this.cameraPhase === 'TITLE' && this.sim.phase === 'DAY_PHASE') {
      this.resetCamera();
      if (!this.reducedMotion) {
        this.entryStart = time;
        this.entryPosition.copy(this.camera.position);
        this.entryTarget.copy(this.cameraTarget);
      }
    }
    if (this.sim.phase === 'DAY_PHASE' || this.sim.phase === 'NIGHT_PHASE') {
      const revision = this.sim.phase === 'DAY_PHASE' ? this.placementRevision : 'night';
      if (revision !== this.fitRevision && this.camZoom === 1 && this.camPan.lengthSq() === 0) {
        if (this.cameraPhase === 'DAY_PHASE' && !this.reducedMotion) {
          this.entryStart = time;
          this.entryPosition.copy(this.camera.position);
          this.entryTarget.copy(this.cameraTarget);
        }
        this.entryShift.set(this.camera.view?.offsetX ?? 0, this.camera.view?.offsetY ?? 0);
        this.updateBoardFit(this.boardWidth, this.boardHeight);
        this.fitRevision = revision;
      }
    }
    this.cameraPhase = this.sim.phase;
    const dist = this.getBaseCameraDistance() * this.camZoom;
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

    this.cameraTarget.copy(!isTitle && this.boardFit ? this.boardFit.target : DEFAULT_TARGET);
    this.cameraTarget.x += this.camPan.x + shakeX;
    this.cameraTarget.y += shakeY;
    this.cameraTarget.z += this.camPan.y + shakeZ;
    this.camera.position.set(
      this.cameraTarget.x + this.tempOffsetDir.x * dist + swayX,
      this.cameraTarget.y + this.tempOffsetDir.y * dist,
      this.cameraTarget.z + this.tempOffsetDir.z * dist + swayZ
    );
    let entryProgress = 1;
    if (!isTitle && this.entryStart !== null) {
      const t = Math.min(1, (time - this.entryStart) / ENTRY_DURATION);
      entryProgress = 1 - (1 - t) ** 3;
      this.camera.position.lerp(this.entryPosition, 1 - entryProgress);
      this.cameraTarget.lerp(this.entryTarget, 1 - entryProgress);
      if (t === 1) this.entryStart = null;
    }
    const { boardWidth: width, boardHeight: height } = this;
    const shiftX = isTitle ? 0 : THREE.MathUtils.lerp(this.entryShift.x, this.boardFit?.viewShiftX ?? 0, entryProgress);
    // On the cover, center the Fire between the lettering and the Keeper panel.
    const shift = isTitle
      ? (this.coverWindow ? (height - this.coverWindow.top - this.coverWindow.bottom) / 2 : 0)
      : THREE.MathUtils.lerp(this.entryShift.y, this.boardFit?.viewShiftY ?? 0, entryProgress);
    if (shiftX !== (this.camera.view?.offsetX ?? 0) || shift !== (this.camera.view?.offsetY ?? 0) || width !== this.camera.view?.width || height !== this.camera.view?.height) {
      this.camera.setViewOffset(width, height, shiftX, shift, width, height);
    }
    this.camera.lookAt(this.cameraTarget);
    this.camera.updateMatrixWorld();
  }

  private getEffectiveMaxDpr(): number {
    if (this.qualityTier === 'low') return this.isCoarsePointer ? this.lowDprCap : 1.25;
    if (this.qualityTier === 'balanced') return this.isCoarsePointer ? 1.25 : 1.5;
    return this.isCoarsePointer ? 1.5 : 2.0;
  }

  private applyQualityTier(next: QualityTier): void {
    this.qualityTier = next;
    this.postProcess.setQuality(next);
    if (next !== 'high') {
      this.shadowPass.setResolution(1024);
      this.sharedUniforms.uShadowMap.value = this.shadowPass.depthTexture;
      this.sharedUniforms.uShadowTexelSize.value.set(
        1 / this.shadowPass.resolution,
        1 / this.shadowPass.resolution
      );
    }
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
    const downgradeMs = this.isCoarsePointer ? 32 : 42;
    const neededStreak = this.isCoarsePointer ? 24 : 45;
    if (this.frameEmaMs > downgradeMs) {
      this.slowFrameStreak++;
      if (this.slowFrameStreak >= neededStreak) {
        this.slowFrameStreak = 0;
        if (this.qualityTier === 'high') {
          this.applyQualityTier('balanced');
        } else if (this.qualityTier === 'balanced') {
          this.applyQualityTier('low');
        } else if (this.isCoarsePointer && this.frameEmaMs > 55 && this.lowDprCap > 0.85) {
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

  private rebuildWorld(): void {
    const alreadyRendered = this.renderedGrid !== null;
    this.restoreRoof();
    this.renderedGrid = this.sim.grid;
    this.nextSquadSightCheck = 0;
    this.revealedSquadId = null;
    this.validTilesCacheKey = '';
    this.forecastKey = '';
    this.hoverPreviewKey = '';
    this.hoverPreviewPlan = null;
    this.hoverPreviewSourcePlan = null;
    this.focusedPlanSource = null;
    this.overlayWavePlan = null;
    this.lastTerrainSeed = null;
    this.firstTowerHelp = !this.sim.grid.some((row) => row.some((tile) => TILE_SPECS[tile.tileId].category === 'tower'));
    this.lastFireHp = this.sim.getSnapshot().fireHp;
    this.shakeTimer = 0;
    if (alreadyRendered) {
      this.effects.group.remove(this.markLayer);
      this.scene.remove(this.effects.group);
      this.effects.dispose();
      this.effects = new EffectsManager();
      this.effects.group.add(this.markLayer);
      this.scene.add(this.effects.group);
      this.lightMap.dispose();
      this.lightMap = new LightMapField();
      const lmUniforms = this.sharedUniforms as LightMapUniforms;
      if (lmUniforms.uLightMap) lmUniforms.uLightMap.value = this.lightMap.texture;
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
    for (const ring of this.crewRings.values()) {
      this.tileGroup.remove(ring);
      disposeObject3D(ring);
    }
    this.crewRings.clear();
    for (const ring of this.statusRings.values()) {
      this.tileGroup.remove(ring);
      disposeObject3D(ring);
    }
    this.statusRings.clear();

    // Clear units
    for (const vis of this.squadVisuals.values()) {
      this.unitGroup.remove(vis.group);
      disposeObject3D(vis.group);
    }
    this.squadVisuals.clear();

    for (const vis of this.enemyVisuals.values()) {
      this.unitGroup.remove(vis.group);
      disposeObject3D(vis.group);
    }
    this.enemyVisuals.clear();
    this.clearWavePreviewFigures();

    this.fireSmokeAnchor = null;
    this.cottageSmokeAnchors = [];

    // Rebuild base & tiles
    this.landmarkLookup.clear();
    for (let i = 0; i < this.sim.landmarks.length; i++) {
      const lm = this.sim.landmarks[i];
      this.landmarkLookup.set(lm.gridPos.y * GRID_SIZE + lm.gridPos.x, lm);
    }
    this.dioramaBase = buildDioramaBase(this.sharedUniforms, this.sim.grid);
    this.dioramaBase.updateMatrixWorld(true);
    this.dioramaBase.matrixAutoUpdate = false;
    this.scene.add(this.dioramaBase);
    this.shadowPass.invalidateCache();
    this.worldRevision++;
    this.syncTiles(0);
  }

  private getLandmarkAt(x: number, y: number): LandmarkNode | undefined {
    return this.landmarkLookup.get(y * GRID_SIZE + x);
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

  private addUpgradeSilhouette(tile: TileNode, group: THREE.Object3D): THREE.Mesh | undefined {
    const wood = createPainterlyMaterial(this.sharedUniforms, {
      color: 0x846346, unlitTint: 0xbba893, roughness: 0.88, inkBias: 0.12,
    });
    const add = (geometry: THREE.BufferGeometry, material: THREE.Material, x: number, y: number, z: number) => {
      const mesh = new THREE.Mesh(geometry, material);
      mesh.position.set(x, y, z);
      mesh.castShadow = mesh.receiveShadow = true;
      addInkOutline(mesh, 0.009);
      group.add(mesh);
      return mesh;
    };
    const topY = Math.max(0.08, tile.elevation || 0.12);
    let beacon: THREE.Mesh | undefined;

    // Special Card silhouettes (distinct per card id, designed to stack cleanly with Tier 2)
    if (tile.specialCardId === 'beacon_lantern') {
      const brass = createPainterlyMaterial(this.sharedUniforms, {
        color: 0xc29342, unlitTint: 0xc8b28d, roughness: 0.45, metalness: 0.35, inkBias: 0.12,
      });
      add(new THREE.CylinderGeometry(0.036, 0.044, 0.38, 7), brass, 0, 0.86, 0);
      add(new THREE.CylinderGeometry(0.122, 0.086, 0.055, 8), brass, 0, 0.94, 0);
      add(new THREE.ConeGeometry(0.155, 0.14, 8), brass, 0, 1.21, 0);
      const glass = createPainterlyMaterial(this.sharedUniforms, {
        color: 0xf0c97e, unlitTint: 0xc9b9a2, roughness: 0.32, inkBias: 0.1,
      });
      add(new THREE.SphereGeometry(0.105, 10, 8), glass, 0, 1.06, 0);
      const glow = createPainterlyMaterial(this.sharedUniforms, {
        color: 0xffe49c, emissive: PALETTE.amberGlow, emissiveStrength: 0.72, alwaysLit: true,
      });
      beacon = add(new THREE.SphereGeometry(0.108, 10, 8), glow, 0, 1.06, 0);
      beacon.castShadow = false;
    } else if (tile.specialCardId === 'watchfire') {
      const iron = createPainterlyMaterial(this.sharedUniforms, {
        color: 0x453d3b, unlitTint: 0x857a75, roughness: 0.76, metalness: 0.45, inkBias: 0.16,
      });
      add(new THREE.CylinderGeometry(0.04, 0.046, 0.20, 7), iron, 0, 0.74, 0);
      const bowl = add(new THREE.CylinderGeometry(0.185, 0.105, 0.12, 8), iron, 0, 0.84, 0);
      bowl.rotation.y = 0.2;
      const rim = add(new THREE.TorusGeometry(0.185, 0.02, 6, 12), iron, 0, 0.90, 0);
      rim.rotation.x = Math.PI / 2;
      const flameMat = createPainterlyMaterial(this.sharedUniforms, {
        color: 0xff6e2b, emissive: '#ff7a2f', emissiveStrength: 0.88, alwaysLit: true,
      });
      const flameRing = add(new THREE.TorusGeometry(0.125, 0.036, 7, 10), flameMat, 0, 0.92, 0);
      flameRing.rotation.x = Math.PI / 2;
      flameRing.castShadow = false;
      const core = add(new THREE.ConeGeometry(0.095, 0.19, 7), flameMat, 0, 1.02, 0);
      core.castShadow = false;
      beacon = flameRing;
    } else if (tile.specialCardId === 'lookout_tower') {
      add(new THREE.CylinderGeometry(0.016, 0.022, 0.44, 6), wood, 0.02, 1.21, 0);
      const shape = new THREE.Shape();
      shape.moveTo(0, 0);
      shape.quadraticCurveTo(0.21, 0.045, 0.42, -0.025);
      shape.lineTo(0.31, -0.082);
      shape.lineTo(0.41, -0.148);
      shape.quadraticCurveTo(0.19, -0.108, 0, -0.132);
      shape.closePath();
      const cloth = createPainterlyMaterial(this.sharedUniforms, {
        color: 0x9e342f, unlitTint: 0xc29e93, doubleSided: true, inkBias: 0.1,
      });
      const flag = add(new THREE.ShapeGeometry(shape), cloth, 0.02, 1.40, 0);
      flag.rotation.y = -0.45;
    } else if (tile.specialCardId === 'briar_hive') {
      const plum = createPainterlyMaterial(this.sharedUniforms, {
        color: 0x6e3b7e, unlitTint: 0x9c82a3, roughness: 0.85, inkBias: 0.14,
      });
      const thorn = createPainterlyMaterial(this.sharedUniforms, {
        color: 0x3b2a3f, unlitTint: 0x7d6e82, roughness: 0.88, inkBias: 0.16,
      });
      const band = add(new THREE.TorusGeometry(0.215, 0.028, 6, 12), plum, 0, 0.30, 0);
      band.rotation.x = Math.PI / 2;
      const collar = add(new THREE.TorusGeometry(0.195, 0.016, 5, 10), thorn, 0, 0.37, 0);
      collar.rotation.x = Math.PI / 2;
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        const spike = add(new THREE.ConeGeometry(0.022, 0.085, 5), thorn, Math.cos(a) * 0.225, 0.37, Math.sin(a) * 0.225);
        spike.rotation.z = -Math.PI / 2;
        spike.rotation.y = -a;
      }
    } else if (tile.specialCardId === 'riverside_patch') {
      const teal = createPainterlyMaterial(this.sharedUniforms, {
        color: 0x4b99a3, unlitTint: 0x8fb0b5, roughness: 0.42, inkBias: 0.1,
      });
      const trough = new THREE.Group();
      trough.position.set(-0.08, topY + 0.05, -0.24);
      trough.rotation.y = 0.22;
      const outer = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.11, 0.18), wood);
      outer.position.y = 0.055;
      outer.castShadow = outer.receiveShadow = true;
      addInkOutline(outer, 0.008);
      trough.add(outer);
      const water = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.025, 0.12), teal);
      water.position.y = 0.105;
      trough.add(water);
      for (const x of [-0.23, 0.23]) {
        const reed = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.015, 0.32, 5), teal);
        reed.position.set(x, 0.20, -0.05);
        reed.rotation.z = x * 0.3;
        trough.add(reed);
      }
      group.add(trough);
    } else if (tile.specialCardId === 'bramble_patch') {
      const vine = createPainterlyMaterial(this.sharedUniforms, {
        color: 0x3b5c42, unlitTint: 0x7b8c7e, roughness: 0.9, inkBias: 0.14,
      });
      const bud = createPainterlyMaterial(this.sharedUniforms, {
        color: 0xb83c42, unlitTint: 0xb88b8d, roughness: 0.65, inkBias: 0.08,
      });
      for (const ry of [0.35, -0.35]) {
        const arch = add(new THREE.TorusGeometry(0.28, 0.022, 5, 12, Math.PI), vine, 0, topY + 0.08, -0.02);
        arch.rotation.y = ry;
      }
      for (let i = 0; i < 6; i++) {
        const t = 0.18 + (i / 5) * 0.64;
        const a = t * Math.PI;
        const side = i % 2 === 0 ? 1 : -1;
        const r = 0.285;
        add(new THREE.SphereGeometry(0.026, 6, 5), bud, Math.cos(a) * r, topY + 0.08 + Math.sin(a) * r, side * 0.08);
      }
    }

    // Run-specific silhouettes
    if (tile.pathSpecialId === 'prism_post') {
      const crystal = createPainterlyMaterial(this.sharedUniforms, {
        color: 0xffd27a, emissive: '#ffbe55', emissiveStrength: 0.78, alwaysLit: true,
      });
      const brass = createPainterlyMaterial(this.sharedUniforms, {
        color: 0xc29342, unlitTint: 0xc8b28d, roughness: 0.42, metalness: 0.45, inkBias: 0.1,
      });
      const collar = add(new THREE.TorusGeometry(0.125, 0.018, 6, 12), brass, 0, 0.72, 0);
      collar.rotation.x = Math.PI / 2;
      const prism = add(new THREE.OctahedronGeometry(0.135, 0), crystal, 0, 0.90, 0);
      prism.scale.set(0.95, 1.35, 0.95);
      prism.castShadow = false;
      beacon = prism;
    } else if (tile.pathSpecialId === 'bell_post') {
      const brass = createPainterlyMaterial(this.sharedUniforms, {
        color: 0xd9ab4c, unlitTint: 0xc8b48c, roughness: 0.38, metalness: 0.5, inkBias: 0.1,
      });
      const arm = add(new THREE.BoxGeometry(0.28, 0.038, 0.038), wood, 0.11, 0.84, 0);
      arm.rotation.z = 0.08;
      add(new THREE.ConeGeometry(0.105, 0.135, 10), brass, 0.21, 0.74, 0);
      add(new THREE.SphereGeometry(0.032, 6, 6), brass, 0.21, 0.65, 0);
    } else if (tile.pathSpecialId === 'flare_post') {
      const flare = createPainterlyMaterial(this.sharedUniforms, {
        color: 0xff9f45, emissive: '#ff6f28', emissiveStrength: 0.9, alwaysLit: true,
      });
      const brass = createPainterlyMaterial(this.sharedUniforms, {
        color: 0xc98d36, unlitTint: 0xc8b08a, roughness: 0.4, metalness: 0.48, inkBias: 0.1,
      });
      add(new THREE.CylinderGeometry(0.11, 0.075, 0.16, 8), brass, 0, 0.78, 0);
      const flame = add(new THREE.ConeGeometry(0.095, 0.24, 8), flare, 0, 0.96, 0);
      flame.castShadow = false;
      const halo = add(new THREE.TorusGeometry(0.15, 0.014, 6, 12), brass, 0, 0.84, 0);
      halo.rotation.x = Math.PI / 2;
      beacon = flame;
    } else if (tile.pathSpecialId === 'spark_lantern') {
      const arcGlow = createPainterlyMaterial(this.sharedUniforms, {
        color: 0xffe69a, emissive: '#6ad2d8', emissiveStrength: 0.88, alwaysLit: true,
      });
      const copper = createPainterlyMaterial(this.sharedUniforms, {
        color: 0xb8753e, unlitTint: 0xb8a38d, roughness: 0.36, metalness: 0.55, inkBias: 0.1,
      });
      for (const y of [0.68, 0.79]) {
        const coil = add(new THREE.TorusGeometry(0.125, 0.018, 6, 12), copper, 0, y, 0);
        coil.rotation.x = Math.PI / 2;
      }
      const orb = add(new THREE.SphereGeometry(0.105, 10, 8), arcGlow, 0, 0.92, 0);
      orb.castShadow = false;
      beacon = orb;
    } else if (tile.pathSpecialId === 'barricade') {
      const stakeMat = createPainterlyMaterial(this.sharedUniforms, {
        color: 0x6e4d33, unlitTint: 0xa8927c, roughness: 0.9, inkBias: 0.16,
      });
      for (const sx of [-0.24, 0.24]) {
        const post = add(new THREE.CylinderGeometry(0.034, 0.044, 0.34, 6), stakeMat, sx, topY + 0.15, 0);
        post.rotation.z = sx < 0 ? 0.16 : -0.16;
      }
      const beam1 = add(new THREE.BoxGeometry(0.68, 0.06, 0.048), stakeMat, 0, topY + 0.18, 0.05);
      beam1.rotation.z = 0.22;
      const beam2 = add(new THREE.BoxGeometry(0.68, 0.06, 0.048), stakeMat, 0, topY + 0.18, -0.05);
      beam2.rotation.z = -0.22;
    } else if (tile.pathSpecialId === 'bramble_gate') {
      const vine = createPainterlyMaterial(this.sharedUniforms, {
        color: 0x3b5c42, unlitTint: 0x7b8c7e, roughness: 0.9, inkBias: 0.16,
      });
      const thorn = createPainterlyMaterial(this.sharedUniforms, {
        color: 0x3b2a3f, unlitTint: 0x7d6e82, roughness: 0.88, inkBias: 0.16,
      });
      add(new THREE.TorusGeometry(0.30, 0.036, 6, 14, Math.PI), vine, 0, topY + 0.06, 0);
      for (let i = 0; i < 5; i++) {
        const a = Math.PI * (0.16 + i * 0.17);
        const spk = add(new THREE.ConeGeometry(0.024, 0.10, 5), thorn, Math.cos(a) * 0.31, topY + 0.06 + Math.sin(a) * 0.31, 0);
        spk.rotation.z = a - Math.PI / 2;
      }
    } else if (tile.pathSpecialId === 'lantern_bridge') {
      const glow = createPainterlyMaterial(this.sharedUniforms, {
        color: 0xffe49c, emissive: PALETTE.amberGlow, emissiveStrength: 0.78, alwaysLit: true,
      });
      for (const side of [-0.31, 0.31]) {
        add(new THREE.CylinderGeometry(0.024, 0.032, 0.42, 6), wood, side, topY + 0.21, side * 0.45);
        const bulb = add(new THREE.SphereGeometry(0.062, 8, 6), glow, side, topY + 0.44, side * 0.45);
        bulb.castShadow = false;
        beacon = bulb;
      }
    } else if (tile.pathSpecialId === 'thorn_orchard') {
      const thorn = createPainterlyMaterial(this.sharedUniforms, {
        color: 0x4f324d, unlitTint: 0x7d6b7c, roughness: 0.85, inkBias: 0.14,
      });
      const tip = createPainterlyMaterial(this.sharedUniforms, {
        color: 0xd99242, unlitTint: 0xb99d7a, roughness: 0.55, inkBias: 0.1,
      });
      for (const angle of [0, (Math.PI * 2) / 3, (Math.PI * 4) / 3]) {
        const px = Math.cos(angle) * 0.28;
        const pz = Math.sin(angle) * 0.28;
        const spike = add(new THREE.ConeGeometry(0.048, 0.32, 5), thorn, px, topY + 0.18, pz);
        spike.rotation.z = -Math.cos(angle) * 0.28;
        spike.rotation.x = Math.sin(angle) * 0.28;
      }
      add(new THREE.TorusGeometry(0.24, 0.022, 6, 12), tip, 0, topY + 0.28, 0).rotation.x = Math.PI / 2;
    } else if (tile.pathSpecialId === 'corner_trap') {
      const brass = createPainterlyMaterial(this.sharedUniforms, {
        color: 0xcf9b42, unlitTint: 0xbba47d, roughness: 0.4, metalness: 0.48, inkBias: 0.1,
      });
      for (const side of [-0.26, 0.26]) {
        add(new THREE.CylinderGeometry(0.036, 0.046, 0.38, 6), wood, side, topY + 0.19, 0);
        add(new THREE.ConeGeometry(0.055, 0.09, 6), brass, side, topY + 0.41, 0);
      }
      const chevL = add(new THREE.BoxGeometry(0.32, 0.055, 0.042), brass, -0.09, topY + 0.26, 0);
      chevL.rotation.z = 0.42;
      const chevR = add(new THREE.BoxGeometry(0.32, 0.055, 0.042), brass, 0.09, topY + 0.26, 0);
      chevR.rotation.z = -0.42;
    }

    // Tier 2 vertical upgrade language (shared crisp gold trim + raised crown, stacks with Special Cards)
    if (tile.tier === 2) {
      const gold = createPainterlyMaterial(this.sharedUniforms, {
        color: 0xebba4f, unlitTint: 0xcab98c, roughness: 0.38, metalness: 0.45, inkBias: 0.08,
      });
      const baseRing = add(new THREE.TorusGeometry(0.32, 0.017, 5, 16), gold, 0, topY + 0.028, 0);
      baseRing.rotation.x = Math.PI / 2;
      baseRing.castShadow = false;

      if (tile.tileId === 'lantern') {
        const crown = add(new THREE.TorusGeometry(0.115, 0.017, 5, 12), gold, 0, 0.66, 0);
        crown.rotation.x = Math.PI / 2;
      } else if (tile.tileId === 'acorn_tower') {
        const eaves = add(new THREE.TorusGeometry(0.175, 0.018, 5, 12), gold, 0, 0.96, 0);
        eaves.rotation.x = Math.PI / 2;
      } else if (tile.tileId === 'beehive') {
        const crown = add(new THREE.TorusGeometry(0.155, 0.016, 5, 12), gold, 0, 0.45, 0);
        crown.rotation.x = Math.PI / 2;
        const finial = add(new THREE.SphereGeometry(0.032, 7, 6), gold, 0, 0.56, 0);
        finial.castShadow = false;
      } else if (tile.tileId === 'berry_patch') {
        for (const [cx, cz] of [[-0.27, -0.27], [0.27, -0.27], [-0.27, 0.27], [0.27, 0.27]]) {
          const cap = add(new THREE.CylinderGeometry(0.024, 0.018, 0.14, 6), gold, cx, topY + 0.07, cz);
          cap.castShadow = false;
        }
      }
    }

    return beacon;
  }

  private addCausewayOverlay(tile: TileNode, parent: THREE.Group): void {
    const topY = Math.max(0.08, tile.elevation || 0.12) + 0.008;
    const stoneMat = createPainterlyMaterial(this.sharedUniforms, {
      color: 0xa69b88,
      unlitTint: 0x8e8d88,
      roughness: 0.94,
      inkBias: 0.14,
    });
    const edgeMat = createPainterlyMaterial(this.sharedUniforms, {
      color: 0x8a8172,
      unlitTint: 0x777671,
      roughness: 0.95,
      inkBias: 0.16,
    });
    const group = new THREE.Group();
    group.name = 'causeway_slabs';
    const seed = tile.gridPos.x * 13 + tile.gridPos.y * 29;
    const jitter = (n: number) => Math.sin(seed + n * 7.3) * 0.022;
    const slabs: Array<[number, number, number, number, number]> = [
      [-0.22, -0.21, 0.34, 0.28, 0.03],
      [0.18, -0.20, 0.36, 0.26, -0.04],
      [-0.18, 0.13, 0.38, 0.29, -0.03],
      [0.21, 0.17, 0.32, 0.27, 0.04],
      [0.01, -0.02, 0.24, 0.22, 0.06],
    ];
    slabs.forEach(([sx, sz, w, d, rot], idx) => {
      const slab = new THREE.Mesh(
        new THREE.BoxGeometry(w, 0.024, d),
        idx % 2 === 0 ? stoneMat : edgeMat,
      );
      slab.position.set(sx + jitter(idx), topY, sz + jitter(idx + 5));
      slab.rotation.y = rot + jitter(idx + 11) * 1.4;
      slab.receiveShadow = true;
      slab.castShadow = false;
      slab.raycast = () => {};
      addInkOutline(slab, 0.0085, '#3b352d');
      group.add(slab);
    });
    parent.add(group);
  }

  private syncTiles(time: number): void {
    const grid = this.sim.grid;
    let geometryChanged = false;
    for (let y = 0; y < GRID_SIZE; y++) {
      const row = grid[y];
      for (let x = 0; x < GRID_SIZE; x++) {
        const tile = row[x];
        const lm = this.getLandmarkAt(x, y);
        const bridgeRotKey =
          tile.tileId === 'bridge' ? Math.round(getBridgeRotationY(x, y, grid) * 100) : 0;
        const key = `${tile.tileId}|${tile.placed ? 1 : 0}|${tile.landmarkId ?? ''}|${tile.specialCardId ?? ''}|${tile.pathSpecialId ?? ''}|${tile.isCliff ? 1 : 0}|${tile.isCauseway ? 1 : 0}|${tile.tier ?? 1}|${bridgeRotKey}`;
        const cacheId = `${x},${y}`;
        let entry = this.tileCache.get(cacheId);

        if (!entry || entry.key !== key) {
          geometryChanged = true;
          if (entry) {
            if (this.fadedRoof && entry.visual.group.getObjectById(this.fadedRoof.mesh.id)) this.restoreRoof();
            this.tileGroup.remove(entry.visual.group);
            disposeObject3D(entry.visual.group);
            const smokeAnchor = entry.smokeAnchor;
            if (smokeAnchor) {
              this.cottageSmokeAnchors = this.cottageSmokeAnchors.filter((anchor) => anchor !== smokeAnchor);
            }
          }
          const visual = buildTileMesh(this.sharedUniforms, tile, lm, grid);
          if (tile.isCauseway) {
            this.addCausewayOverlay(tile, visual.group);
          }
          const beaconGlow = tile.tier === 2 || tile.specialCardId || tile.pathSpecialId
            ? this.addUpgradeSilhouette(tile, visual.animRefs.hitGroup ?? visual.group)
            : undefined;
          // Keep empty meadow calm like a watercolor painting — matching spots illuminate when a card is selected.
          if (tile.tier === 2) {
            const marker = new THREE.Mesh(
              new THREE.RingGeometry(0.10, 0.16, 16),
              new THREE.MeshBasicMaterial({ color: 0xf0be59, side: THREE.DoubleSide, depthWrite: false }),
            );
            marker.rotation.x = -Math.PI / 2;
            marker.position.set(0.30, Math.max(0.08, tile.elevation || 0.12) + 0.035, 0.30);
            marker.renderOrder = 2;
            visual.group.add(marker);
          }
          const world = gridToWorld(x, y);
          visual.group.position.set(world.x, 0, world.z);
          this.tileGroup.add(visual.group);

          entry = {
            key,
            visual,
            placedAtTime: tile.placedAtTime,
            baseY: 0,
            beaconGlow,
          };
          this.tileCache.set(cacheId, entry);

          if (tile.tileId === 'fire' && visual.animRefs.smokeAnchor) {
            const topY = Math.max(0.08, tile.elevation || 0.12);
            this.fireSmokeAnchor = new THREE.Vector3(
              world.x + FIRE_PROP_OFFSET.x + visual.animRefs.smokeAnchor.x,
              topY + visual.animRefs.smokeAnchor.y,
              world.z + FIRE_PROP_OFFSET.z + visual.animRefs.smokeAnchor.z
            );
          } else if (visual.animRefs.cottageSmokeAnchor) {
            entry.smokeAnchor = new THREE.Vector3();
            this.cottageSmokeAnchors.push(entry.smokeAnchor);
          }
        }

        // Elastic drop-in bounce on newly placed tiles
        const age = this.sim.simTime - tile.placedAtTime;
        if (!this.reducedMotion && tile.placedAtTime > 0 && age >= 0 && age < 0.45) {
          const t = age / 0.45;
          const easeOutBack = 1 + 2.1 * Math.pow(t - 1, 3) + 1.1 * Math.pow(t - 1, 2);
          entry.visual.group.position.y = (1 - Math.min(1, t * 1.4)) * 0.65;
          entry.visual.group.scale.setScalar(0.55 + 0.45 * Math.max(0.1, easeOutBack));
        } else {
          entry.visual.group.position.y = 0;
          entry.visual.group.scale.setScalar(1);
        }

        updateTileVisualState(entry.visual, tile, lm, time, this.sim.nightFactor);
        if (entry.beaconGlow) entry.beaconGlow.visible = tile.isConnectedToFire && !tile.isPutOut;

        // Gentle golden halo beneath manned/guarded tiles, or red/amber warning ring beneath broken patches & putOut lanterns during Day Phase
        const isBrokenWarning =
          this.sim.phase === 'DAY_PHASE' &&
          ((tile.tileId === 'berry_patch' && tile.wasDamagedThisNight) ||
            (tile.tileId === 'lantern' && tile.isPutOut));
        const crewable =
          (tile.tileId === 'acorn_tower' || tile.tileId === 'beehive' || tile.tileId === 'berry_patch') &&
          tile.isConnectedToFire && !tile.isPutOut;
        const isCrewed = crewable && this.sim.squads.some(
          (s) => !s.isKnockedOut && Math.hypot(s.pos.x - x, s.pos.y - y) <= GUARD_CREW_RADIUS,
        );
        let crewRing = this.crewRings.get(cacheId);
        if (isBrokenWarning || isCrewed) {
          if (!crewRing) {
            crewRing = new THREE.Mesh(
              new THREE.RingGeometry(0.39, 0.46, 24),
              new THREE.MeshBasicMaterial({
                color: 0xf4c25e,
                transparent: true,
                opacity: 0.65,
                side: THREE.DoubleSide,
                depthWrite: false,
              }),
            );
            crewRing.rotation.x = -Math.PI / 2;
            const world = gridToWorld(x, y);
            crewRing.position.set(world.x, Math.max(0.08, tile.elevation || 0.12) + 0.028, world.z);
            crewRing.renderOrder = 3;
            this.tileGroup.add(crewRing);
            this.crewRings.set(cacheId, crewRing);
          }
          crewRing.visible = true;
          crewRing.position.y = Math.max(0.08, tile.elevation || 0.12) + 0.028;
          const pulse = isBrokenWarning
            ? 0.94 + Math.sin(time * 5.2 + x + y) * 0.07
            : 0.96 + Math.sin(time * 3.8 + x + y) * 0.04;
          crewRing.scale.setScalar(this.reducedMotion ? 1 : pulse);
          (crewRing.material as THREE.MeshBasicMaterial).color.setHex(
            isBrokenWarning ? 0xd94c3d : tile.tileId === 'berry_patch' ? 0x8bbf68 : 0xf4c25e,
          );
          (crewRing.material as THREE.MeshBasicMaterial).opacity = this.reducedMotion ? 0.68 : isBrokenWarning
            ? 0.58 + Math.sin(time * 5.2 + x + y) * 0.24
            : 0.45 + Math.sin(time * 3.8 + x + y) * 0.18;
        } else if (crewRing) {
          crewRing.visible = false;
        }

        // Subtle status badges for temporary tonight buffs / resting patches
        const isOvercharged = Boolean(tile.isOverchargedTonight) && !tile.isPutOut;
        const isExhausted = Boolean(tile.exhaustedThisNight) && tile.tileId === 'berry_patch';
        let statusRing = this.statusRings.get(cacheId);
        if (isOvercharged || isExhausted) {
          if (!statusRing) {
            statusRing = new THREE.Mesh(
              new THREE.RingGeometry(0.30, 0.37, 24),
              new THREE.MeshBasicMaterial({
                color: 0x3ea3a8,
                transparent: true,
                opacity: 0.65,
                side: THREE.DoubleSide,
                depthWrite: false,
                toneMapped: false,
              }),
            );
            statusRing.rotation.x = -Math.PI / 2;
            const world = gridToWorld(x, y);
            statusRing.position.set(world.x, Math.max(0.08, tile.elevation || 0.12) + 0.036, world.z);
            statusRing.renderOrder = 4;
            statusRing.raycast = () => {};
            this.tileGroup.add(statusRing);
            this.statusRings.set(cacheId, statusRing);
          }
          statusRing.visible = true;
          statusRing.position.y = Math.max(0.08, tile.elevation || 0.12) + 0.036;
          const mat = statusRing.material as THREE.MeshBasicMaterial;
          if (isOvercharged) {
            const blend = 0.5 + 0.5 * Math.sin(time * 4.8 + x * 0.8 + y * 0.5);
            mat.color.setHex(blend > 0.5 ? 0x3ea3a8 : 0xf0b84e);
            mat.opacity = this.reducedMotion ? 0.72 : 0.54 + blend * 0.32;
            statusRing.scale.setScalar(this.reducedMotion ? 1 : 0.96 + blend * 0.07);
          } else {
            mat.color.setHex(0x7c7469);
            mat.opacity = 0.42;
            statusRing.scale.setScalar(0.95);
          }
        } else if (statusRing) {
          statusRing.visible = false;
        }
        const { cottageProp, cottageSmokeAnchor } = entry.visual.animRefs;
        if (entry.smokeAnchor && cottageProp && cottageSmokeAnchor) {
          cottageProp.localToWorld(entry.smokeAnchor.copy(cottageSmokeAnchor));
        }
      }
    }
    if (this.lastTerrainSeed !== this.sim.seed) {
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
        color: 0x8ea35a,
        unlitTint: 0xe3dccb,
        roughness: 0.90,
        inkBias: 0.10,
      });
      const reedMat = createPainterlyMaterial(this.sharedUniforms, {
        color: 0x5d8d78,
        unlitTint: 0xc8cdc0,
        isFoliage: true,
        inkBias: 0.10,
      });
      const blossomMat = createPainterlyMaterial(this.sharedUniforms, {
        color: 0xf0e6c8,
        unlitTint: 0xe6dfd0,
        roughness: 0.85,
        inkBias: 0.06,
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
          if (tile.terrain === 'creek' || tile.isCliff || tile.landmarkId) continue;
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
            const cap = new THREE.Mesh(makeWoodlandLedge([highRim, grassRim]), ridgeGrassMat);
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
            const perpX = -wy;
            const perpZ = wx;
            for (const s of [-0.22, 0.18]) {
              const reed = new THREE.Mesh(new THREE.ConeGeometry(0.028, 0.13, 5), reedMat);
              reed.position.set(tw.x + wx * 0.36 + perpX * s, baseY + 0.06, tw.z + wy * 0.36 + perpZ * s);
              reed.rotation.z = s * 0.45;
              this.terrainAccents.add(reed);
            }
            const flower = new THREE.Mesh(new THREE.SphereGeometry(0.032, 6, 5), blossomMat);
            flower.position.set(tw.x + wx * 0.32 - perpX * 0.04, baseY + 0.04, tw.z + wy * 0.32 - perpZ * 0.04);
            this.terrainAccents.add(flower);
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
    return tile.tileId === 'path' ? base + 0.042 : base;
  }

  private syncSquads(time: number, dt: number): void {
    const activeIds = new Set<string>();
    const reserved: Array<{ x: number; z: number }> = [];
    const restingCritters: Array<{ x: number; z: number }> = [];
    const bridgeOccupants = new Map<TileNode, number>();
    const grid = this.sim.grid;
    for (const squad of this.sim.squads) {
      activeIds.add(squad.id);
      let vis = this.squadVisuals.get(squad.id);
      const isNew = !vis;
      if (!vis) {
        vis = buildSquadVisual(this.sharedUniforms, squad);
        this.squadVisuals.set(squad.id, vis);
        this.unitGroup.add(vis.group);
      }

      const w = gridToWorld(squad.pos.x, squad.pos.y);
      const gx = Math.max(0, Math.min(GRID_SIZE - 1, Math.round(squad.pos.x)));
      const gy = Math.max(0, Math.min(GRID_SIZE - 1, Math.round(squad.pos.y)));
      const tile = grid[gy][gx];
      const hasStructure = structureClearance(tile) > 0 && tile.terrain !== 'creek';
      const gathering = hasStructure && squad.path.length === 0
        ? getStructureGathering(grid, tile, restingCritters)
        : undefined;
      let standing = gathering?.center ?? getSquadStandingPoint(grid, squad.pos, reserved);
      let bridge: { rotation: number; along: number } | undefined;
      if (tile.tileId === 'bridge') {
        const center = gridToWorld(gx, gy);
        const rotation = getBridgeRotationY(gx, gy, grid);
        const dx = Math.cos(rotation);
        const dz = -Math.sin(rotation);
        const count = bridgeOccupants.get(tile) ?? 0;
        bridgeOccupants.set(tile, count + 1);
        const along = THREE.MathUtils.clamp((w.x - center.x) * dx + (w.z - center.z) * dz, -0.49, 0.49);
        const across = count === 0 ? 0 : (count % 2 === 1 ? 0.17 : -0.17);
        const shift = count > 2 ? (count % 2 === 1 ? 0.23 : -0.23) : 0;
        bridge = { rotation, along: THREE.MathUtils.clamp(along + shift, -0.49, 0.49) };
        standing = {
          x: center.x + dx * bridge.along - dz * across,
          z: center.z + dz * bridge.along + dx * across,
        };
      }

      reserved.push(standing);
      if (gathering) restingCritters.push(...gathering.members);
      else restingCritters.push(standing);
      const visualX = squad.pos.x + (standing.x - w.x) / TILE_SIZE;
      const visualY = squad.pos.y + (standing.z - w.z) / TILE_SIZE;
      const y = this.getElevationAtContinuous(visualX, visualY);
      const amount = isNew ? 1 : 1 - Math.exp(-18 * Math.min(dt, 0.1));
      vis.standingOffset.x = THREE.MathUtils.lerp(vis.standingOffset.x, standing.x - w.x, amount);
      vis.standingOffset.y = THREE.MathUtils.lerp(vis.standingOffset.y, standing.z - w.z, amount);
      vis.group.position.set(
        w.x + vis.standingOffset.x,
        bridge ? y : isNew ? y : THREE.MathUtils.lerp(vis.group.position.y, y, amount),
        w.z + vis.standingOffset.y
      );

      const isSelected = squad.id === this.sim.selectedSquadId;
      const renderedTile = worldToGrid(vis.group.position.x, vis.group.position.z);
      const currentTile = squad.currentTile;
      const showTileMarker = isSelected && !squad.isKnockedOut &&
        (hasStructure || renderedTile.x !== currentTile.x || renderedTile.y !== currentTile.y);

      updateSquadVisual(
        vis,
        squad,
        tile.tileId === 'bridge' ? 'village' : tile.terrain,
        time,
        isSelected,
        dt,
        this.sim.nightFactor,
        bridge,
        gathering,
        this.sim.phase === 'DAY_PHASE',
        tile.terrain !== 'creek' && !hasStructure,
        showTileMarker,
      );

      vis.tileMarker.visible = showTileMarker;
      if (showTileMarker) {
        const tileCenter = gridToWorld(currentTile.x, currentTile.y);
        const ground = this.getElevationAtContinuous(currentTile.x, currentTile.y);
        vis.tileMarker.position.set(tileCenter.x, ground + 0.05, tileCenter.z);
        vis.group.worldToLocal(vis.tileMarker.position);
        vis.tileMarker.rotation.y = -vis.group.rotation.y;
      }
    }

    for (const [id, vis] of this.squadVisuals.entries()) {
      if (!activeIds.has(id)) {
        this.unitGroup.remove(vis.group);
        disposeObject3D(vis.group);
        this.squadVisuals.delete(id);
      }
    }
  }

  /** Reserve the rally mark for squads whose critters are hidden by scenery. */
  private updateSquadRallyMarks(time: number, dt: number): void {
    const selectedId = this.sim.selectedSquadId;
    const changed = selectedId !== this.revealedSquadId;
    this.revealedSquadId = selectedId;
    if (changed) {
      this.restoreRoof();
      const visual = selectedId ? this.squadVisuals.get(selectedId) : null;
      if (visual && this.camZoom < 1) {
        const projected = this.squadSightTarget.copy(visual.group.position).project(this.camera);
        const { top, bottom } = getBoardViewport(this.boardWidth, this.boardHeight);
        const screenY = (1 - projected.y) * 0.5 * this.boardHeight;
        if (Math.abs(projected.x) > 0.93 || screenY < top || screenY > this.boardHeight - bottom) {
          this.resetCamera();
          this.updateCameraTransform(time);
        }
      }
    }
    const sample = changed || time >= this.nextSquadSightCheck;
    if (sample) this.nextSquadSightCheck = time + 0.1;

    for (const squad of this.sim.squads) {
      const visual = this.squadVisuals.get(squad.id);
      if (!visual) continue;
      const mark = visual.rallyMark;
      if (squad.isKnockedOut) {
        mark.visible = false;
        mark.material.opacity = 0;
        continue;
      }

      if (sample) {
        const { hidden, roof } = this.getSquadOcclusion(visual);
        mark.userData.behindScenery = hidden;
        if (squad.id === selectedId) this.revealThroughRoof(hidden ? roof : null);
      }
      const opacity = squad.id === selectedId || mark.userData.behindScenery ? 0.9 : 0;
      mark.material.opacity = this.reducedMotion ? opacity : THREE.MathUtils.damp(mark.material.opacity, opacity, 17, dt);
      mark.visible = mark.material.opacity > 0.035;
    }
  }

  private restoreRoof(): void {
    if (!this.fadedRoof) return;
    const { mesh, material, wasCastingShadow, details } = this.fadedRoof;
    (mesh.material as THREE.Material).dispose();
    mesh.material = material;
    mesh.castShadow = wasCastingShadow;
    for (const detail of details) detail.visible = true;
    this.fadedRoof = null;
    this.shadowPass.invalidateCache();
  }

  private revealThroughRoof(mesh: THREE.Mesh | null): void {
    if (mesh === this.fadedRoof?.mesh) return;
    this.restoreRoof();
    if (!mesh || Array.isArray(mesh.material)) return;
    const original = mesh.material;
    const faded = original.clone();
    faded.transparent = true;
    faded.depthWrite = false;
    faded.opacity = 0.28;
    if (original instanceof THREE.ShaderMaterial && faded instanceof THREE.ShaderMaterial) {
      faded.uniforms = { ...original.uniforms, uAlpha: { value: 0.28 } };
    }
    const details = mesh.children.filter((child) => child.visible && /^ink_/.test(child.name));
    for (const detail of details) detail.visible = false;
    this.fadedRoof = { mesh, material: original, details, wasCastingShadow: mesh.castShadow };
    mesh.material = faded;
    mesh.castShadow = false;
    this.shadowPass.invalidateCache();
  }

  private collectStructureMeshes(x: number, y: number, meshes: THREE.Mesh[]): void {
    if (structureClearance(this.sim.grid[y]?.[x]) === 0) return;
    const prop = this.tileCache.get(`${x},${y}`)?.visual.animRefs.hitGroup;
    if (!prop) return;
    prop.updateWorldMatrix(true, true);
    prop.traverseVisible((object) => {
      if (!(object instanceof THREE.Mesh) || object.name === 'ink_outline') return;
      const material = this.fadedRoof?.mesh === object ? this.fadedRoof.material : object.material;
      if (!Array.isArray(material) && material.visible && !material.transparent) meshes.push(object);
    });
  }

  private getSquadOcclusion(visual: SquadVisual): { hidden: boolean; roof: THREE.Mesh | null } {
    const { x, y } = worldToGrid(visual.group.position.x, visual.group.position.z);
    const blockers: THREE.Mesh[] = [];
    for (let gy = Math.max(0, y - 3); gy <= Math.min(GRID_SIZE - 1, y + 3); gy++) {
      for (let gx = Math.max(0, x - 3); gx <= Math.min(GRID_SIZE - 1, x + 3); gx++) {
        this.collectStructureMeshes(gx, gy, blockers);
      }
    }
    if (blockers.length === 0) return { hidden: false, roof: null };

    const raycaster = this.squadSightRay;
    const direction = this.squadSightTarget;
    const hits = this.squadSightHits;
    let hidden = 0;
    let roof: THREE.Mesh | null = null;
    for (const critter of visual.critterNodes) {
      // Aim between the shoulders and head so a fence obscuring only their
      // feet doesn't put a marker over an otherwise readable squad.
      critter.localToWorld(direction.set(0, 0.32, 0));
      direction.sub(this.camera.position);
      raycaster.far = direction.length() - 0.02;
      raycaster.set(this.camera.position, direction.normalize());
      hits.length = 0;
      raycaster.intersectObjects(blockers, false, hits);
      if (hits.length > 0) {
        hidden++;
        const hit = hits[0];
        const mesh = hit.object as THREE.Mesh;
        if (!roof && (mesh.name.toLowerCase().includes('roof') || this.isRoofSurface(hit, visual))) roof = mesh;
      }
    }
    return { hidden: hidden > visual.critterNodes.length / 2, roof };
  }

  private isRoofSurface(hit: THREE.Intersection, visual: SquadVisual): boolean {
    if (!hit.face || hit.point.y < visual.group.position.y + 0.45) return false;
    const normal = hit.face.normal.clone().transformDirection(hit.object.matrixWorld);
    return normal.y > 0.43;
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
      damage: 0,
      moveSpeed: 0,
      attackCooldown: 0,
      attackInterval: 1,
      targetTile: null,
      targetSquadId: null,
      slowTimer: 0,
      slowFactor: 1,
      facingAngle,
      attackAnimTimer: 0,
      hitFlashTimer: 0,
      isFlying: kind === 'crow',
      knockbackTimer: 0,
      knockbackVel: { x: 0, y: 0 },
    };
  }

  private clearRuleOverlays(): void {
    while (this.ruleOverlayGroup.children.length > 0) {
      const child = this.ruleOverlayGroup.children[0];
      this.ruleOverlayGroup.remove(child);
      disposeObject3D(child);
    }
  }

  private syncRuleOverlays(
    time: number,
    selectedCard: TileCard | null,
    hover: GridPos | null,
    hoverValid: boolean,
  ): void {
    const show = this.sim.phase === 'DAY_PHASE' || this.sim.phase === 'NIGHT_PHASE';
    this.ruleOverlayGroup.visible = show;
    if (!show) return;

    const brambles = this.sim.getEmptyPathBrambleTiles?.() ?? [];
    const burningRoad = this.sim.runRule === 'burning_road' ? (this.sim.getBurningRoadTiles?.() ?? []) : [];
    const tonight = this.sim.tonightEffects ?? [];
    const armedKeys = this.sim.armedLanterns ? Array.from(this.sim.armedLanterns).sort() : [];
    const hoveredTile = hover && isInBounds(hover.x, hover.y) ? this.sim.grid[hover.y][hover.x] : null;
    const activeRunCard = this.sim.activeCard ?? null;
    const isActionCard = activeRunCard?.kind === 'action';
    const isBuildingCard = activeRunCard
      ? activeRunCard.kind !== 'path' && activeRunCard.kind !== 'tactic' && activeRunCard.kind !== 'action'
      : Boolean(selectedCard && selectedCard.tileId !== 'path');
    const isAcornCard = activeRunCard ? activeRunCard.kind === 'acorn' : selectedCard?.tileId === 'acorn_tower';
    const isPatchCard = activeRunCard ? activeRunCard.kind === 'patch' : selectedCard?.tileId === 'berry_patch';
    const pendingFrom = this.sim.pendingActionFrom ?? null;

    const tacticId: TonightEffectKind | undefined =
      activeRunCard?.kind === 'tactic' ? activeRunCard.tacticId : undefined;

    const isCrossfireRule = this.sim.phase === 'DAY_PHASE' && this.sim.runRule === 'crossfire';
    const showCrossfireNew =
      isCrossfireRule &&
      !tacticId &&
      isAcornCard &&
      Boolean(hover && hoverValid);
    const showCrossfirePlaced =
      isCrossfireRule &&
      !selectedCard &&
      !activeRunCard &&
      Boolean(hover && hoveredTile?.tileId === 'acorn_tower' && hoveredTile.isConnectedToFire && !hoveredTile.isPutOut);
    const showCrossfire = showCrossfireNew || showCrossfirePlaced;

    const previewTonight =
      this.sim.phase === 'DAY_PHASE' && Boolean(tacticId) && hover && hoverValid
        ? (this.sim.getTonightPreviewTiles?.(hover) ?? [])
        : [];
    const showArmBlast =
      this.sim.phase === 'DAY_PHASE' &&
      this.sim.runRule === 'last_light' &&
      Boolean(
        hover &&
          ((this.sim.armingLantern && this.sim.canArmLanternAt?.(hover)) ||
            (!this.sim.armingLantern &&
              !activeRunCard &&
              !selectedCard &&
              hoveredTile?.tileId === 'lantern' &&
              hoveredTile.isConnectedToFire &&
              !hoveredTile.isPutOut)),
      );
    const hoverBuildingOnBramble =
      this.sim.phase === 'DAY_PHASE' &&
      this.sim.runRule === 'empty_path' &&
      !tacticId &&
      isBuildingCard &&
      Boolean(hover && hoverValid) &&
      Boolean(hover && brambles.some((b) => b.x === hover.x && b.y === hover.y));

    const thornPatches: GridPos[] = [];
    const greatSwarmHives: GridPos[] = [];
    if (this.sim.runRule === 'thorn_garden' || this.sim.runRule === 'great_swarm') {
      for (let gy = 0; gy < GRID_SIZE; gy++) {
        for (let gx = 0; gx < GRID_SIZE; gx++) {
          const t = this.sim.grid[gy][gx];
          if (!t.isConnectedToFire || t.isPutOut) continue;
          if (
            this.sim.runRule === 'thorn_garden' &&
            t.tileId === 'berry_patch' &&
            !t.wasDamagedThisNight &&
            !t.exhaustedThisNight
          ) {
            thornPatches.push({ x: gx, y: gy });
          } else if (this.sim.runRule === 'great_swarm' && t.tileId === 'beehive') {
            greatSwarmHives.push({ x: gx, y: gy });
          }
        }
      }
    }
    const showThornRange =
      this.sim.phase === 'DAY_PHASE' &&
      this.sim.runRule === 'thorn_garden' &&
      Boolean(
        hover &&
          ((!tacticId && isPatchCard && hoverValid) ||
            (!activeRunCard &&
              !selectedCard &&
              hoveredTile?.tileId === 'berry_patch' &&
              hoveredTile.isConnectedToFire &&
              !hoveredTile.isPutOut &&
              !hoveredTile.wasDamagedThisNight)),
      );

    const key = [
      this.sim.phase,
      this.sim.runRule ?? '',
      brambles.map((p) => `${p.x},${p.y}`).join(';'),
      burningRoad.map((b) => `${b.pos.x},${b.pos.y}:${b.runLen}`).join(';'),
      thornPatches.map((p) => `${p.x},${p.y}`).join(';'),
      greatSwarmHives.map((p) => `${p.x},${p.y}`).join(';'),
      tonight.filter((e) => !e.triggered).map((e) => `${e.id}:${e.tiles.map((p) => `${p.x},${p.y}`).join('.')}`).join(';'),
      armedKeys.join(';'),
      showCrossfire && hover ? `cf:${hover.x},${hover.y}` : '',
      showThornRange && hover ? `tg:${hover.x},${hover.y}` : '',
      tacticId && hover && hoverValid ? `tac:${tacticId}:${hover.x},${hover.y}` : '',
      previewTonight.length ? `tp:${previewTonight.map((p) => `${p.x},${p.y}`).join('.')}` : '',
      showArmBlast && hover ? `ab:${hover.x},${hover.y}` : '',
      hoverBuildingOnBramble && hover ? `hb:${hover.x},${hover.y}` : '',
      isActionCard ? `act:${pendingFrom ? `${pendingFrom.x},${pendingFrom.y}` : ''}:${hover && hoverValid ? `${hover.x},${hover.y}` : ''}` : '',
    ].join('|');

    if (key !== this.lastRuleOverlayKey) {
      this.lastRuleOverlayKey = key;
      this.clearRuleOverlays();

      const tileY = (pos: GridPos, offset = 0.042) =>
        Math.max(0.08, this.sim.grid[pos.y]?.[pos.x]?.elevation || 0.12) + offset;

      const addRing = (
        pos: GridPos,
        inner: number,
        outer: number,
        color: number,
        opacity: number,
        tag: string,
        yOffset = 0.042,
        segs = 28,
      ) => {
        const w = gridToWorld(pos.x, pos.y);
        const mesh = new THREE.Mesh(
          new THREE.RingGeometry(inner, outer, segs),
          new THREE.MeshBasicMaterial({
            color,
            transparent: true,
            opacity,
            side: THREE.DoubleSide,
            depthWrite: false,
            toneMapped: false,
          }),
        );
        mesh.rotation.x = -Math.PI / 2;
        mesh.position.set(w.x, tileY(pos, yOffset), w.z);
        mesh.renderOrder = 6;
        mesh.raycast = () => {};
        mesh.userData = { tag, baseOpacity: opacity, phase: pos.x * 0.7 + pos.y * 0.9 };
        this.ruleOverlayGroup.add(mesh);
      };

      const addDashedRing = (
        pos: GridPos,
        radius: number,
        thickness: number,
        color: number,
        opacity: number,
        tag: string,
        dashes = 28,
        yOffset = 0.048,
      ) => {
        const w = gridToWorld(pos.x, pos.y);
        const y = tileY(pos, yOffset);
        const inner = Math.max(0.05, radius - thickness * 0.5);
        const outer = radius + thickness * 0.5;
        const step = (Math.PI * 2) / dashes;
        const arc = step * 0.58;
        const group = new THREE.Group();
        const mat = new THREE.MeshBasicMaterial({
          color,
          transparent: true,
          opacity,
          side: THREE.DoubleSide,
          depthWrite: false,
          toneMapped: false,
        });
        for (let i = 0; i < dashes; i++) {
          const seg = new THREE.Mesh(new THREE.RingGeometry(inner, outer, 3, 1, i * step, arc), mat);
          seg.rotation.x = -Math.PI / 2;
          seg.position.set(w.x, y, w.z);
          seg.renderOrder = 6;
          seg.raycast = () => {};
          group.add(seg);
        }
        group.userData = { tag, baseOpacity: opacity, phase: pos.x * 0.5 + pos.y * 0.8, sharedMat: mat };
        this.ruleOverlayGroup.add(group);
      };

      const addCrossOut = (pos: GridPos, size: number, color: number, opacity: number, tag: string) => {
        const w = gridToWorld(pos.x, pos.y);
        const y = tileY(pos, 0.052);
        const mat = new THREE.MeshBasicMaterial({
          color,
          transparent: true,
          opacity,
          side: THREE.DoubleSide,
          depthWrite: false,
          toneMapped: false,
        });
        for (const rot of [Math.PI / 4, -Math.PI / 4]) {
          const bar = new THREE.Mesh(new THREE.PlaneGeometry(size, 0.075), mat);
          bar.rotation.x = -Math.PI / 2;
          bar.rotation.z = rot;
          bar.position.set(w.x, y, w.z);
          bar.renderOrder = 7;
          bar.raycast = () => {};
          bar.userData = { tag, baseOpacity: opacity, phase: pos.x * 0.7 + pos.y * 0.9 };
          this.ruleOverlayGroup.add(bar);
        }
      };

      const addCardinalStrip = (
        origin: GridPos,
        maxRange: number,
        color: number,
        opacity: number,
        highlightPaths: boolean,
        tag: string,
      ) => {
        const hw = gridToWorld(origin.x, origin.y);
        const hy = tileY(origin, 0.055);
        for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
          const maxSteps =
            dx > 0 ? Math.min(maxRange, GRID_SIZE - 1 - origin.x + 0.45)
              : dx < 0 ? Math.min(maxRange, origin.x + 0.45)
                : dz > 0 ? Math.min(maxRange, GRID_SIZE - 1 - origin.y + 0.45)
                  : Math.min(maxRange, origin.y + 0.45);
          if (maxSteps <= 0.3) continue;
          // Soft feathered outer watercolor strip
          const outerBar = new THREE.Mesh(
            new THREE.PlaneGeometry(dx !== 0 ? maxSteps : 0.42, dz !== 0 ? maxSteps : 0.42),
            new THREE.MeshBasicMaterial({
              color,
              transparent: true,
              opacity: opacity * 0.42,
              side: THREE.DoubleSide,
              depthWrite: false,
              toneMapped: false,
            }),
          );
          outerBar.rotation.x = -Math.PI / 2;
          outerBar.position.set(hw.x + dx * (maxSteps * 0.5), hy - 0.004, hw.z + dz * (maxSteps * 0.5));
          outerBar.renderOrder = 6;
          outerBar.raycast = () => {};
          outerBar.userData = { tag, baseOpacity: opacity * 0.42, phase: 0 };
          this.ruleOverlayGroup.add(outerBar);

          // Crisp inner lane beam
          const innerBar = new THREE.Mesh(
            new THREE.PlaneGeometry(dx !== 0 ? maxSteps : 0.14, dz !== 0 ? maxSteps : 0.14),
            new THREE.MeshBasicMaterial({
              color,
              transparent: true,
              opacity,
              side: THREE.DoubleSide,
              depthWrite: false,
              toneMapped: false,
            }),
          );
          innerBar.rotation.x = -Math.PI / 2;
          innerBar.position.set(hw.x + dx * (maxSteps * 0.5), hy, hw.z + dz * (maxSteps * 0.5));
          innerBar.renderOrder = 7;
          innerBar.raycast = () => {};
          innerBar.userData = { tag, baseOpacity: opacity, phase: 0 };
          this.ruleOverlayGroup.add(innerBar);

          if (highlightPaths) {
            const tileSteps = Math.floor(maxRange);
            for (let s = 1; s <= tileSteps; s++) {
              const px = origin.x + dx * s;
              const py = origin.y + dz * s;
              if (!isInBounds(px, py)) break;
              const pt = this.sim.grid[py][px];
              if (pt.tileId === 'path' || pt.tileId === 'bridge') {
                addRing({ x: px, y: py }, 0.16, 0.34, 0xf8d78e, 0.62, tag, 0.056);
              }
            }
          }
        }
      };

      const addBeaconArc = (from: GridPos, to: GridPos, color: number, opacity: number, tag: string, lift = 0.55) => {
        const fw = gridToWorld(from.x, from.y);
        const tw = gridToWorld(to.x, to.y);
        const start = new THREE.Vector3(fw.x, tileY(from, 0.36), fw.z);
        const end = new THREE.Vector3(tw.x, tileY(to, 0.36), tw.z);
        const mid = start.clone().lerp(end, 0.5);
        mid.y = Math.max(start.y, end.y) + lift;
        const curve = new THREE.QuadraticBezierCurve3(start, mid, end);
        const geo = new THREE.BufferGeometry().setFromPoints(curve.getPoints(24));
        const mat = new THREE.LineDashedMaterial({
          color,
          transparent: true,
          opacity,
          dashSize: 0.16,
          gapSize: 0.1,
          depthWrite: false,
        });
        const line = new THREE.Line(geo, mat);
        line.computeLineDistances();
        line.renderOrder = 8;
        line.raycast = () => {};
        line.userData = { tag, baseOpacity: opacity, phase: from.x + to.y };
        this.ruleOverlayGroup.add(line);
      };

      // 1. Empty Path: inked moss/bramble rings; warm rust cross-out when hovering a Building over one
      for (const p of brambles) {
        const replacing = hoverBuildingOnBramble && hover && p.x === hover.x && p.y === hover.y;
        if (replacing) {
          addRing(p, 0.22, 0.42, 0xc95532, 0.78, 'armed', 0.044);
          addCrossOut(p, 0.52, 0xb84324, 0.86, 'armed');
        } else {
          addRing(p, 0.25, 0.36, 0x628c4b, 0.46, 'bramble', 0.04);
        }
      }

      // 2. Burning Road: subtle ember-char indicator brightening softly on longer straight path runs
      for (const { pos, runLen } of burningRoad) {
        const heat = Math.min(1, Math.max(0, (runLen - 2) / 3));
        const col = new THREE.Color(0x9e5028).lerp(new THREE.Color(0xe88635), heat).getHex();
        const op = 0.28 + heat * 0.34;
        addRing(pos, 0.14, 0.32 + heat * 0.06, col, op, 'burning', 0.032, 16);
      }

      // 3. Thorn Garden: muted sage/plum briar ring on lit undamaged Berry Patches + dashed range on hover
      for (const p of thornPatches) {
        addRing(p, 0.30, 0.38, 0x7c5b70, 0.52, 'thorn', 0.038);
        addDashedRing(p, 0.44, 0.035, 0x668452, 0.44, 'thorn', 16, 0.036);
      }
      if (showThornRange && hover) {
        addDashedRing(hover, RUN_THORN_GARDEN_RANGE, 0.075, 0x7c5b70, 0.62, 'thorn', 32, 0.048);
      }

      // 4. Great Swarm: soft golden hive-halo rings + subtle shared connected-light beacon arcs
      for (const p of greatSwarmHives) {
        addRing(p, 0.28, 0.39, 0xd9a93c, 0.58, 'swarm', 0.04);
        addDashedRing(p, 0.49, 0.035, 0xe8c468, 0.46, 'swarm', 18, 0.042);
      }
      if (greatSwarmHives.length >= 2) {
        for (let i = 0; i < greatSwarmHives.length - 1; i++) {
          const a = greatSwarmHives[i];
          const b = greatSwarmHives[i + 1];
          const dist = Math.hypot(b.x - a.x, b.y - a.y);
          addBeaconArc(a, b, 0xe5bc54, 0.38, 'swarm', Math.min(0.9, 0.28 + dist * 0.1));
        }
      }

      // 5. Last Light: pulsing ember ring on armed lanterns + thin dashed blast circle
      for (const k of armedKeys) {
        const [lx, ly] = k.split(',').map(Number);
        if (isInBounds(lx, ly)) {
          addRing({ x: lx, y: ly }, 0.34, 0.47, 0xd9532f, 0.84, 'armed', 0.045);
        }
      }
      if (showArmBlast && hover) {
        addDashedRing(hover, RUN_LAST_LIGHT_BLAST_RADIUS, 0.09, 0xd9532f, 0.66, 'armed', 36, 0.05);
      }

      // 6. Crossfire: feathered cardinal lane bars clipped to board bounds + highlighted path intersections
      if (showCrossfire && hover) {
        addCardinalStrip(hover, RUN_CROSSFIRE_RANGE, 0xeab04c, 0.56, true, 'crossfire');
      }

      // Active Tonight temporary effect markers
      const colorMap: Record<string, number> = {
        fireline: 0xe87b2e,
        acorn_volley: 0xd8a24a,
        berry_bait: 0xc24b62,
        loose_swarm: 0xe0c044,
        bell_stun: 0x5d9fa8,
      };
      for (const ef of tonight) {
        if (ef.triggered) continue;
        const col = colorMap[ef.kind] ?? 0xf4c25e;
        for (const p of ef.tiles) {
          addRing(p, 0.2, 0.38, col, 0.76, 'tonight', 0.044);
        }
      }

      // Tactic hover previews
      if (this.sim.phase === 'DAY_PHASE' && tacticId && hover && hoverValid) {
        if (tacticId === 'acorn_volley') {
          addCardinalStrip(hover, RUN_TEMP_VOLLEY_RANGE, 0xd89f42, 0.62, true, 'tonight');
        } else if (tacticId === 'fireline') {
          const lineTiles = previewTonight.length > 0 ? previewTonight : [hover];
          if (lineTiles.length >= 2) {
            const first = lineTiles[0];
            const last = lineTiles[lineTiles.length - 1];
            const fw = gridToWorld(first.x, first.y);
            const lw = gridToWorld(last.x, last.y);
            const horiz = Math.abs(lw.x - fw.x) >= Math.abs(lw.z - fw.z);
            const span = Math.hypot(lw.x - fw.x, lw.z - fw.z) + 0.72;
            const ribbon = new THREE.Mesh(
              new THREE.PlaneGeometry(horiz ? span : 0.44, horiz ? 0.44 : span),
              new THREE.MeshBasicMaterial({
                color: 0xe88232,
                transparent: true,
                opacity: 0.46,
                side: THREE.DoubleSide,
                depthWrite: false,
                toneMapped: false,
              }),
            );
            ribbon.rotation.x = -Math.PI / 2;
            ribbon.position.set((fw.x + lw.x) * 0.5, tileY(hover, 0.048), (fw.z + lw.z) * 0.5);
            ribbon.renderOrder = 6;
            ribbon.raycast = () => {};
            ribbon.userData = { tag: 'tonight', baseOpacity: 0.46, phase: 0 };
            this.ruleOverlayGroup.add(ribbon);
          }
          for (const p of lineTiles) {
            addRing(p, 0.24, 0.40, 0xe87b2e, 0.78, 'tonight', 0.052);
          }
        } else if (tacticId === 'bell_stun') {
          addRing(hover, 0.22, 0.36, 0x5d9fa8, 0.7, 'tonight', 0.048);
          addDashedRing(hover, RUN_TEMP_BELL_RADIUS, 0.085, 0x5d9fa8, 0.72, 'tonight', 28, 0.05);
        } else if (tacticId === 'berry_bait') {
          const w = gridToWorld(hover.x, hover.y);
          const fill = new THREE.Mesh(
            new THREE.CircleGeometry(0.32, 24),
            new THREE.MeshBasicMaterial({
              color: 0xc24b62,
              transparent: true,
              opacity: 0.24,
              side: THREE.DoubleSide,
              depthWrite: false,
              toneMapped: false,
            }),
          );
          fill.rotation.x = -Math.PI / 2;
          fill.position.set(w.x, tileY(hover, 0.042), w.z);
          fill.renderOrder = 6;
          fill.raycast = () => {};
          fill.userData = { tag: 'tonight', baseOpacity: 0.24, phase: 0 };
          this.ruleOverlayGroup.add(fill);
          addRing(hover, 0.26, 0.42, 0xc24b62, 0.84, 'tonight', 0.048);
        } else if (tacticId === 'loose_swarm') {
          addRing(hover, 0.26, 0.42, 0xe0b94a, 0.82, 'tonight', 0.048);
          addDashedRing(hover, 0.56, 0.045, 0xebd078, 0.62, 'tonight', 18, 0.05);
        } else {
          for (const p of previewTonight) {
            addRing(p, 0.26, 0.44, 0xf4b956, 0.78, 'tonight', 0.046);
          }
        }
      }

      // Action card hover previews (selection ring for shift_fire source + target ring + dashed arc)
      if (this.sim.phase === 'DAY_PHASE' && isActionCard) {
        if (pendingFrom && isInBounds(pendingFrom.x, pendingFrom.y)) {
          addRing(pendingFrom, 0.31, 0.44, 0x2f9aa6, 0.88, 'action', 0.052);
          addDashedRing(pendingFrom, 0.54, 0.038, 0x4eb3ba, 0.62, 'action', 18, 0.052);
        }
        if (hover && hoverValid) {
          addRing(hover, 0.27, 0.41, 0x4eb3ba, 0.76, 'action', 0.048);
          if (pendingFrom && (pendingFrom.x !== hover.x || pendingFrom.y !== hover.y)) {
            const dist = Math.hypot(hover.x - pendingFrom.x, hover.y - pendingFrom.y);
            addBeaconArc(pendingFrom, hover, 0x3ea3a8, 0.72, 'action', Math.min(0.85, 0.25 + dist * 0.1));
          }
        }
      }
    }

    // Subtle pulse on armed traps, active Tonight effects, burning road embers & action cues
    if (!this.reducedMotion) {
      for (const child of this.ruleOverlayGroup.children) {
        const { tag, baseOpacity, phase, sharedMat } = child.userData as {
          tag?: string;
          baseOpacity?: number;
          phase?: number;
          sharedMat?: THREE.Material;
        };
        const mat = (sharedMat ?? (child as THREE.Mesh).material) as
          | THREE.MeshBasicMaterial
          | THREE.LineDashedMaterial
          | undefined;
        if (!mat) continue;
        if (tag === 'armed' || tag === 'tonight' || tag === 'action') {
          const speed = tag === 'armed' ? 5.6 : tag === 'action' ? 4.2 : 3.4;
          const pulse = 0.74 + Math.sin(time * speed + (phase ?? 0)) * 0.24;
          mat.opacity = (baseOpacity ?? 0.6) * pulse;
        } else if (tag === 'burning' && this.sim.phase === 'NIGHT_PHASE') {
          const flicker = 0.8 + Math.sin(time * 4.4 + (phase ?? 0)) * 0.2;
          mat.opacity = (baseOpacity ?? 0.4) * flicker;
        }
      }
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
        vis.group.scale.setScalar(1.28);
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
    const crowBody = vis.group.userData.crowBody as THREE.Group | undefined;
    if (crowBody) {
      crowBody.position.y = 1.05;
      crowBody.rotation.set(0.12, 0, 0);
    }
  }

  private syncEnemies(time: number, dt: number): void {
    const activeIds = new Set<string>();
    for (const enemy of this.sim.enemies) {
      activeIds.add(enemy.id);
      let vis = this.enemyVisuals.get(enemy.id);
      if (!vis) {
        vis = buildEnemyVisual(this.sharedUniforms, enemy);
        this.enemyVisuals.set(enemy.id, vis);
        this.unitGroup.add(vis.group);
      }
      const w = gridToWorld(enemy.pos.x, enemy.pos.y);
      const enemyTile = this.sim.grid[Math.max(0, Math.min(GRID_SIZE - 1, Math.round(enemy.pos.y)))][Math.max(0, Math.min(GRID_SIZE - 1, Math.round(enemy.pos.x)))];
      const y = enemy.isFlying && enemyTile.tileId === 'bridge'
        ? 0.03
        : this.getElevationAtContinuous(enemy.pos.x, enemy.pos.y);
      vis.group.position.set(w.x, y, w.z);
      const isInLight = this.sim.isEnemyLit ? this.sim.isEnemyLit(enemy) : true;
      updateEnemyVisual(vis, enemy, time, dt, isInLight);
    }

    for (const [id, vis] of this.enemyVisuals.entries()) {
      if (!activeIds.has(id)) {
        this.unitGroup.remove(vis.group);
        disposeObject3D(vis.group);
        this.enemyVisuals.delete(id);
      }
    }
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
        case 'LANTERN_RELIT': {
          const w = gridToWorld(ev.gridPos.x, ev.gridPos.y);
          this.lightMap.triggerRipple(w.x, w.z, 3.2, 0.95);
          this.effects.spawnRelightBurst(ev.gridPos);
          this.storyCritters.notifyLanternAction(ev.gridPos, true);
          this.effects.spawnFloatingText(
            { ...w, y: 1.05 },
            'Relit!',
            '#FFB85C'
          );
          break;
        }
        case 'LANTERN_PUT_OUT': {
          const w = gridToWorld(ev.gridPos.x, ev.gridPos.y);
          this.effects.spawnBloomRing(ev.gridPos, 2.2, PALETTE.amberGlow);
          this.effects.spawnHitSparks({ x: w.x, y: 0.72, z: w.z }, PALETTE.amberWarm, 16, [PALETTE.amberGlow, PALETTE.amberWarm, '#FFE8B0']);
          this.effects.spawnInkSplatter({ x: w.x, y: 0.85, z: w.z }, 12);
          this.storyCritters.notifyLanternPutOut();
          break;
        }
        case 'LANDMARK_LIT': {
          const w = gridToWorld(ev.gridPos.x, ev.gridPos.y);
          this.lightMap.triggerRipple(w.x, w.z, 3.8, 1.1);
          this.effects.spawnBloomRing(ev.gridPos, 3.0, PALETTE.goldHighlight);
          this.storyCritters.notifyLandmarkLit();
          this.effects.spawnFloatingText(
            { ...w, y: 1.25 },
            ev.name,
            '#FFF1C9'
          );
          break;
        }
        case 'ABILITY_SHIELDWALL':
          this.effects.spawnBloomRing(ev.gridPos, 1.4, PALETTE.goldHighlight);
          break;
        case 'ABILITY_KINDLE_DASH': {
          const w = gridToWorld(ev.to.x, ev.to.y);
          this.lightMap.triggerRipple(w.x, w.z, 2.6, 0.85);
          if (ev.relit) this.effects.spawnRelightBurst(ev.to);
          else this.effects.spawnBloomRing(ev.to, 1.8, PALETTE.amberGlow);
          break;
        }
        case 'ABILITY_RIVER_AMBUSH':
          this.effects.spawnSplashRing(ev.to);
          break;
        case 'ABILITY_ACORN_VOLLEY':
          this.effects.spawnBloomRing(ev.to, 1.6, '#E8B849');
          break;
        case 'PROJECTILE_HIT': {
          const w = gridToWorld(ev.pos.x, ev.pos.y);
          this.effects.spawnAcornImpact({ x: w.x, y: 0.4, z: w.z }, ev.isVolley);
          break;
        }
        case 'ENEMY_HIT': {
          const w = gridToWorld(ev.pos.x, ev.pos.y);
          this.effects.spawnInkSplatter({ x: w.x, y: 0.35, z: w.z }, ev.killed ? 12 : 6);
          break;
        }
        case 'FIRE_DAMAGED': {
          const hp = this.sim.getSnapshot().firePos ?? FIRE_POS;
          const w = gridToWorld(hp.x, hp.y);
          const dmg = Math.max(1, this.lastFireHp - ev.hp);
          this.lastFireHp = ev.hp;
          if (ev.breach?.path && ev.breach.path.length > 1) {
            this.effects.spawnBreach(ev.breach.path, this.sim.grid);
          }
          this.effects.spawnHitSparks({ x: w.x, y: 0.55, z: w.z }, '#FF6B5B', 14);
          this.effects.spawnFloatingText({ x: w.x, y: 1.25, z: w.z }, `-${dmg}`, '#FF6B5B');
          this.storyCritters.notifyFireDamaged();
          break;
        }
        case 'DAWN_CHIME': {
          const hp = this.sim.getSnapshot().firePos ?? FIRE_POS;
          const hw = gridToWorld(hp.x, hp.y);
          this.lightMap.triggerRipple(hw.x, hw.z, 8.5, 1.4);
          this.lastFireHp = this.sim.getSnapshot().fireHp;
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
        case 'DUSK_BELL':
          this.lastFireHp = this.sim.getSnapshot().fireHp;
          this.effects.spawnDuskBirds(this.sim.getSnapshot().firePos ?? FIRE_POS);
          break;
        case 'CAMERA_SHAKE':
          this.triggerShake(ev.intensity, ev.duration);
          break;
        case 'HITSTOP':
          if (!this.reducedMotion) {
            this.hitstopTimer = Math.max(this.hitstopTimer, Math.min(0.12, ev.duration));
          }
          break;
        case 'BERRY_ORB':
          this.effects.spawnBerryOrb(ev.from, this.sim.getSnapshot().firePos ?? FIRE_POS, ev.count);
          break;
        case 'BELL_TOLL': {
          this.effects.spawnBellTollRing(ev.gridPos, ev.radius);
          const w = gridToWorld(ev.gridPos.x, ev.gridPos.y);
          this.effects.spawnFloatingText({ x: w.x, y: 1.4, z: w.z }, 'GONNNG!', '#F2C14E');
          break;
        }
        case 'FIRE_PULSE':
          this.effects.spawnFirePulse(ev.radius, ev.pos ?? this.sim.firePos);
          break;
        case 'RIVER_SPLASH': {
          const w = gridToWorld(ev.pos.x, ev.pos.y);
          this.effects.spawnBloomRing(ev.pos, 0.8, '#57ACD5');
          this.effects.spawnHitSparks({ ...w, y: 0.36 }, '#9AD8FA', 8);
          break;
        }
        case 'ENEMY_REVEALED':
          this.effects.spawnBloomRing(ev.pos, 0.72, '#C44538');
          break;
        case 'APIARY_STING':
          this.effects.spawnApiarySting(ev.from, ev.to, ev.kind);
          break;
        case 'BOSS_SPAWNED': {
          const boss = this.sim.enemies.find((enemy) => enemy.kind === ev.kind);
          this.effects.spawnBossShockwave(ev.pos, boss?.targetTile ?? undefined);
          const bossSpec = ENEMY_SPECS[ev.kind];
          const w = gridToWorld(ev.pos.x, ev.pos.y);
          this.effects.spawnFloatingText(
            { x: w.x, y: 1.45, z: w.z },
            bossSpec?.name ?? 'BOSS!',
            '#F2C14E'
          );
          break;
        }
        case 'BOON_CHOSEN':
          this.effects.spawnBloomRing(this.sim.getSnapshot().firePos ?? FIRE_POS, 3.2, PALETTE.goldHighlight);
          break;
        case 'SPELL_CAST': {
          const w = gridToWorld(ev.gridPos.x, ev.gridPos.y);
          if (ev.spellId === 'signal_flare') {
            this.effects.spawnBloomRing(ev.gridPos, ev.radius, PALETTE.amberGlow);
            this.effects.spawnHitSparks({ x: w.x, y: 0.65, z: w.z }, PALETTE.amberGlow, 16, [
              PALETTE.amberGlow,
              '#FFE8B0',
              PALETTE.amberWarm,
            ]);
            this.lightMap.triggerRipple(w.x, w.z, ev.radius, 1.05);
            this.effects.spawnFloatingText({ x: w.x, y: 1.15, z: w.z }, 'Flare!', PALETTE.amberGlow);
          } else if (ev.spellId === 'bell_shock') {
            this.effects.spawnBloomRing(ev.gridPos, ev.radius, '#E8C56E');
            this.triggerShake(0.14, 0.24);
            this.effects.spawnFloatingText({ x: w.x, y: 1.15, z: w.z }, 'Shock!', '#E8C56E');
          } else if (ev.spellId === 'creek_surge') {
            this.effects.spawnSplashRing(ev.gridPos);
            this.effects.spawnBloomRing(ev.gridPos, ev.radius, PALETTE.creekLit);
            this.effects.spawnFloatingText({ x: w.x, y: 1.15, z: w.z }, 'Surge!', PALETTE.creekLit);
          } else if (ev.spellId === 'kindle') {
            this.effects.spawnRelightBurst(ev.gridPos);
            this.effects.spawnBloomRing(ev.gridPos, ev.radius, PALETTE.amberWarm);
            this.effects.spawnFloatingText({ x: w.x, y: 1.15, z: w.z }, 'Kindled!', PALETTE.amberWarm);
          }
          break;
        }
        case 'FLOATING_TEXT': {
          const w = gridToWorld(ev.pos.x, ev.pos.y);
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
    this.updateQualityGovernor(rawFrameMs, realDt);

    // Gentle keyboard pan (WASD / Arrow keys)
    const panSpeed = 4.2 * this.camZoom * realDt;
    if (this.keysDown.has('w') || this.keysDown.has('arrowup')) this.camPan.y -= panSpeed;
    if (this.keysDown.has('s') || this.keysDown.has('arrowdown')) this.camPan.y += panSpeed;
    if (this.keysDown.has('a') || this.keysDown.has('arrowleft')) this.camPan.x -= panSpeed;
    if (this.keysDown.has('d') || this.keysDown.has('arrowright')) this.camPan.x += panSpeed;
    const maxPan = this.isCoarsePointer ? MAX_PAN_TOUCH : MAX_PAN;
    this.camPan.x = Math.max(-maxPan, Math.min(maxPan, this.camPan.x));
    this.camPan.y = Math.max(-maxPan, Math.min(maxPan, this.camPan.y));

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

    // Step simulation (with crisp hitstop freeze-frame support)
    if (this.hitstopTimer > 0) {
      this.hitstopTimer = Math.max(0, this.hitstopTimer - realDt);
      this.sim.step(0);
    } else {
      this.sim.step(realDt);
    }
    const events = this.sim.drainEvents();
    if (events.length > 0) {
      this.handleSimEvents(events);
    }
    const tAfterSim = perf ? performance.now() : 0;

    const selectedCard = this.getSelectedCard() ?? null;
    const activeSpell = this.sim.phase === 'NIGHT_PHASE' && selectedCard?.spellCardId ? selectedCard : null;

    const hover = this.sim.hoveredTile;
    const lanternMode = this.sim.armingLantern || this.sim.movingLanternFrom;
    const placementCheck = !lanternMode && this.sim.phase === 'DAY_PHASE' && selectedCard && hover
      ? this.checkPlacement(hover, selectedCard)
      : null;

    // Use the same proposed network for the dotted links and the pale wash.
    const previewLinks = hover && this.sim.phase === 'DAY_PHASE' && this.sim.movingLanternFrom
      ? this.sim.getPreviewLinks?.(hover, 'lantern')
      : hover && selectedCard && placementCheck?.valid
        ? this.sim.getPreviewLinks?.(hover, selectedCard.tileId, selectedCard.specialCardId)
        : undefined;
    const previewWash = hover && previewLinks?.relayRadius
      ? { ...gridToWorld(hover.x, hover.y), radius: previewLinks.relayRadius }
      : undefined;

    // Update baked 128x128 lightmap & shared shader uniforms ONCE per frame
    const lights = this.sim.getLightSources();
    let lightMapLights = lights;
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
    this.lightMap.update(lightMapLights, this.elapsedTime, realDt, previewWash);
    const uLights = this.sharedUniforms.uLights.value;
    const count = Math.min(MAX_LIGHTS, lights.length);
    for (let i = 0; i < MAX_LIGHTS; i++) {
      if (i < count) {
        const l = lights[i];
        uLights[i].set(l.x, l.y, l.z, l.radius * l.intensity);
      } else {
        uLights[i].set(0, 0, 0, 0);
      }
    }
    this.sharedUniforms.uLightCount.value = count;
    this.sharedUniforms.uNightFactor.value = this.sim.nightFactor;
    this.sharedUniforms.uNightSweep.value = this.sim.nightFactor;
    this.sharedUniforms.uTime.value = this.elapsedTime;
    const tAfterLightMap = perf ? performance.now() : 0;

    // Smoothly lerp background clear color between Day parchment & Night twilight
    this.tempBg.copy(DAY_BG).lerp(NIGHT_BG, this.sim.nightFactor);
    this.scene.background = this.tempBg;

    // Sync world visuals
    this.syncTiles(this.elapsedTime);
    this.syncSquads(this.elapsedTime, realDt);
    this.syncEnemies(this.elapsedTime, realDt);
    this.storyCritters.update(
      {
        keeperId: this.sim.keeperId ?? 'badger',
        phase: this.sim.phase,
        firePos: this.sim.firePos ?? FIRE_POS,
        grid: this.sim.grid,
        landmarks: this.sim.landmarks,
        links: this.sim.links,
        nightFactor: this.sim.nightFactor,
        fireHp: this.lastFireHp,
        fireMaxHp: 10,
        reducedMotion: this.reducedMotion,
        getElevation: (gx, gy) => this.getElevationAtContinuous(gx, gy),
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
          const customPreview = this.sim.getWavePlanPreview?.(hover, selectedCard);
          if (customPreview) {
            this.hoverPreviewPlan = customPreview;
          } else {
            const nextTileId: TileNode['tileId'] = placementCheck.willAutoBridge
              ? 'bridge'
              : 'path';
            const previewGrid = this.sim.grid.map((row, y) =>
              y === hover.y
                ? row.map((cell, x) =>
                    x === hover.x ? { ...cell, tileId: nextTileId, placed: true } : cell
                  )
                : row
            );
            this.hoverPreviewPlan = recomputeWavePreviews(
              this.sim.wavePlan,
              previewGrid,
              this.sim.landmarks
            );
          }
        }
        displayWavePlan = this.hoverPreviewPlan;
      } else {
        this.hoverPreviewKey = '';
        this.hoverPreviewPlan = null;
      }
    } else {
      this.hoverPreviewKey = '';
      this.hoverPreviewPlan = null;
    }

    // Effects layers
    const revealedDormantPathIndices: number[] = [];
    if (selectedCard?.tileId === 'path' && hover && placementCheck?.valid) {
      for (const grp of displayWavePlan.groups) {
        if (
          grp.dormantUntilDay !== undefined &&
          grp.pathIndex !== undefined &&
          grp.spawnTile.x === hover.x &&
          grp.spawnTile.y === hover.y
        ) {
          revealedDormantPathIndices.push(grp.pathIndex);
        }
      }
    }
    this.effects.updateLinks(this.sim.links, this.sim.grid, this.sim.simTime, this.sim.nightFactor, this.networkVisible);
    this.effects.updateDarkStrongholds(
      this.sim.landmarks,
      this.sim.grid,
      this.elapsedTime,
      false
    );
    this.effects.updateWavePreviews(
      displayWavePlan,
      this.sim.grid,
      this.sim.phase === 'DAY_PHASE',
      this.elapsedTime,
      Boolean(this.sim.getWavePlanPreview),
      revealedDormantPathIndices
    );
    this.syncWavePreviewFigures(this.elapsedTime, realDt);
    this.effects.updateDormantPathheads(
      this.sim.getDormantPathheads?.() ?? [],
      this.sim.grid,
      this.sim.phase === 'DAY_PHASE',
      this.elapsedTime
    );
    this.syncPathheadArches(displayWavePlan);
    this.syncRuleOverlays(this.elapsedTime, selectedCard, hover, Boolean(placementCheck?.valid));

    const selectedSquad = this.sim.squads.find((s) => s.id === this.sim.selectedSquadId) ?? null;
    const isArmed = Boolean(selectedSquad && this.sim.armedAbilitySquadId === selectedSquad.id);
    if (this.sim.phase === 'DAY_PHASE' && (selectedCard || lanternMode)) {
      const frontier = Boolean(this.sim.isFrontierMode?.());
      const overlayKey = `${this.placementRevision}|${selectedCard?.tileId}|${this.sim.links.length}|${this.sim.wavePlan.day}|${frontier ? 1 : 0}`;
      if (overlayKey !== this.validTilesCacheKey) {
        this.validTilesCacheKey = overlayKey;
        this.cachedValidTiles.length = 0;
        this.cachedLinkTiles.length = 0;
        const isRunMode = Boolean(this.sim.getWavePlanPreview);
        for (let gy = 0; gy < GRID_SIZE; gy++) {
          for (let gx = 0; gx < GRID_SIZE; gx++) {
            const p = { x: gx, y: gy };
            if (lanternMode) {
              const from = this.sim.movingLanternFrom;
              if (from ? this.sim.canMoveLanternTo?.(from, p) : this.sim.canArmLanternAt?.(p)) {
                this.cachedValidTiles.push(p);
              }
              continue;
            }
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
                const links = this.sim.getPreviewLinks?.(p, selectedCard.tileId, selectedCard.specialCardId);
                if (
                  links?.wouldLightLandmarks.length ||
                  (isRunMode && (links?.neighborPositions.length ?? 0) >= 2)
                ) {
                  this.cachedLinkTiles.push(p);
                }
              } else if (selectedCard.tileId === 'berry_patch') {
                const syns = getTileSynergies(this.sim.grid, this.sim.landmarks, p, selectedCard.tileId);
                if (syns.length > 0 && tile.isConnectedToFire) this.cachedLinkTiles.push(p);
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
              ? this.sim.getPreviewLinks(p, selectedCard.tileId, selectedCard.specialCardId)
              : { neighborPositions: [], wouldLightLandmarks: [] };
            const isTactical =
              selectedCard.tileId === 'lantern'
                ? links.neighborPositions.length > 0 || links.wouldLightLandmarks.length > 0
                : tile.isConnectedToFire || links.neighborPositions.length > 0;
            if (isTactical) {
              this.cachedValidTiles.push(p);
              if (links.wouldLightLandmarks.length > 0) {
                this.cachedLinkTiles.push(p);
              }
            }
          }
        }
      }
      this.effects.updateValidTilesOverlay(
        this.cachedValidTiles,
        this.cachedLinkTiles,
        this.sim.grid,
        this.elapsedTime,
        true
      );
    } else {
      this.validTilesCacheKey = '';
      this.effects.updateValidTilesOverlay([], [], this.sim.grid, this.elapsedTime, false);
    }

    if (activeSpell && activeSpell.spellCardId && hover) {
      const spec = SPELL_CARD_SPECS[activeSpell.spellCardId];
      this.effects.updateSpellPreview(hover, spec.radius, spec.accent, this.sim.grid, this.elapsedTime);
    } else {
      this.effects.updateSpellPreview(null, 0, '#F0B64B', this.sim.grid, this.elapsedTime);
    }

    if (selectedCard && !selectedCard.spellCardId && this.sim.activeCard?.kind !== 'tactic' && hover && placementCheck) {
      const linkRange = this.sim.getLinkRange ? this.sim.getLinkRange() : LINK_RANGE;
      this.effects.updatePlacementPreview(
        hover,
        selectedCard.tileId,
        placementCheck.valid,
        Boolean(placementCheck.willAutoBridge),
        this.sim.grid,
        this.elapsedTime,
        linkRange,
        previewLinks,
        this.sim.landmarks,
        selectedCard.specialCardId === 'beacon_lantern' ? 3.2 : undefined,
        this.sim.keeperId
      );
      this.effects.updateMoveHover(null, false, this.sim.grid, this.elapsedTime);
    } else {
      this.effects.updatePlacementPreview(null, null, false, false, this.sim.grid, this.elapsedTime);
      this.effects.updateMoveHover(
        this.sim.hoveredTile,
        Boolean(!activeSpell && this.sim.selectedSquadId && this.sim.phase !== 'TITLE'),
        this.sim.grid,
        this.elapsedTime,
        this.sim.phase === 'NIGHT_PHASE' && isArmed
      );
    }

    this.effects.updateBuildingHover(
      hover && !selectedCard && !isArmed && !this.isPanning && !this.isPinching && this.sim.phase !== 'TITLE'
        ? this.hoveredBuilding ?? hover
        : null,
      this.sim.grid,
      this.sim.keeperId
    );

    this.effects.updateAbilityArc(
      this.sim.phase,
      selectedSquad,
      this.sim.hoveredTile,
      this.sim.grid,
      this.elapsedTime,
      isArmed
    );
    this.effects.updatePatrolRange(
      selectedSquad,
      this.sim.grid,
      Boolean(selectedSquad && !isArmed && this.sim.phase !== 'TITLE'),
      this.elapsedTime,
      PATROL_LEASH_RADIUS
    );

    this.effects.updateProjectiles(this.sim.projectiles, this.sim.grid, this.elapsedTime);
    this.effects.update(
      realDt,
      realDt * this.sim.timeScale,
      this.elapsedTime,
      this.sim.nightFactor,
      this.fireSmokeAnchor,
      lights,
      this.cottageSmokeAnchors
    );

    this.updateCameraTransform(this.elapsedTime);
    this.updateSquadRallyMarks(this.elapsedTime, realDt);
    const tAfterEffects = perf ? performance.now() : 0;
    let tAfterShadow = tAfterEffects;
    let tAfterPost = tAfterEffects;
    if (!this.contextLost) {
      // Smoothly shift key directional light angle from golden-hour sun to moonlit sky
      this.tempKeyLightDir
        .copy(this.envMaps.sunDirDay)
        .lerp(this.envMaps.moonDirNight, this.sim.nightFactor)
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
        this.sim.squads.length > 0 ||
        this.sim.phase === 'NIGHT_PHASE';
      // Throttle dynamic shadow map updates on balanced (1/2) & low (1/3) quality tiers
      this.shadowFrameCounter++;
      const shadowThrottle = this.qualityTier === 'low' ? 3 : this.qualityTier === 'balanced' ? 2 : 1;
      const forceShadow = dynamicUnitsActive && this.shadowFrameCounter % shadowThrottle === 0;
      const renderedShadow =
        !dynamicUnitsActive || forceShadow
          ? this.shadowPass.render(
              this.renderer,
              this.scene,
              this.tempKeyLightDir,
              [this.effects.group],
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
      this.postProcess.render(this.scene, this.camera, this.sim.nightFactor, this.elapsedTime);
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
        perf.squads = this.sim.squads.length;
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
        ev.type === 'TILE_PLACED' ||
        ev.type === 'LANTERN_RELIT' ||
        ev.type === 'LANTERN_PUT_OUT' ||
        ev.type === 'LANDMARK_LIT' ||
        ev.type === 'FIRE_DAMAGED' ||
        ev.type === 'DAWN_CHIME' ||
        ev.type === 'DUSK_BELL' ||
        ev.type === 'BOON_CHOSEN' ||
        ev.type === 'FEAST_OFFERED' ||
        ev.type === 'SPELL_CAST' ||
        ev.type === 'BOSS_SPAWNED'
    );

    if (phaseChanged || hasMajorEvent) {
      this.snapshotAccum = 0;
      this.lastSnapshotPhase = this.sim.phase;
      this.callbacks.onSnapshot(this.sim.getSnapshot());
    } else if (!isStaticPhase) {
      const interval = events.length > 0 ? 0.05 : 0.08;
      if (this.snapshotAccum >= interval) {
        this.snapshotAccum = 0;
        this.callbacks.onSnapshot(this.sim.getSnapshot());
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
    this.clearTouchPreview();
    if (snapshot) this.forceSnapshot();
  }

  private clearTouchPreview(): void {
    this.pendingTouch = null;
    this.touchPlacement = this.touchDragged = false;
    this.touchTarget = null;
    this.hoveredBuilding = null;
    this.sim.setHoveredTile(null);
  }

  private previewTouchPlacement(e: PointerEvent): void {
    const distance = Math.hypot(e.clientX - this.pointerDownPos.x, e.clientY - this.pointerDownPos.y);
    if (distance > 10) this.touchDragged = true;
    const offset = -Math.min(30, Math.max(0, distance - 10) * 1.4);
    // A captured finger can leave the canvas or cross over the HUD.
    const overBoard = document.elementFromPoint(e.clientX, e.clientY) === this.renderer.domElement;
    const tile = overBoard && !(this.touchDragged && distance <= 8) ? this.raycastGridTile(e, offset) : null;
    if (tile === this.touchTarget || (tile && this.touchTarget && sameTile(tile, this.touchTarget))) return;
    this.touchTarget = tile;
    this.sim.setHoveredTile(tile);
    this.forceSnapshot();
  }

  private raycastGridTile(e: PointerEvent, offsetY = 0): GridPos | null {
    this.updatePointerNdc(e, offsetY);
    this.raycaster.setFromCamera(this.pointerNdc, this.camera);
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

  private raycastSquadHitBox(e: PointerEvent): string | null {
    this.updatePointerNdc(e);
    this.raycaster.setFromCamera(this.pointerNdc, this.camera);
    const hitBoxes: THREE.Object3D[] = [];
    for (const vis of this.squadVisuals.values()) {
      hitBoxes.push(vis.hitBox);
    }
    const hits = this.raycaster.intersectObjects(hitBoxes, false);
    if (hits.length > 0) {
      return (hits[0].object.userData.squadId as string) ?? null;
    }
    // Generous world-space pickup radius (~0.65) on touch / coarse pointers
    if (e.pointerType === 'touch' || this.isCoarsePointer) {
      this.groundPlane.constant = -0.35;
      if (this.raycaster.ray.intersectPlane(this.groundPlane, this.tempIntersect)) {
        let bestId: string | null = null;
        let bestDist = 0.65;
        for (const sq of this.sim.squads) {
          if (sq.isKnockedOut) continue;
          const sw = this.squadVisuals.get(sq.id)?.group.position;
          if (!sw) continue;
          const d = Math.hypot(this.tempIntersect.x - sw.x, this.tempIntersect.z - sw.z);
          if (d <= bestDist) {
            bestDist = d;
            bestId = sq.id;
          }
        }
        if (bestId) return bestId;
      }
    }
    return null;
  }

  private getTwoPointerDistance(): number {
    const pts = Array.from(this.activePointers.values());
    if (pts.length < 2) return 0;
    return Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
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

    // Two-finger pinch-to-zoom
    if (this.isPinching && this.activePointers.size >= 2) {
      const dist = this.getTwoPointerDistance();
      if (this.pinchStartDist > 12 && dist > 12) {
        const ratio = this.pinchStartDist / dist;
        const minZoom = this.isCoarsePointer ? MIN_ZOOM_TOUCH : MIN_ZOOM;
        this.camZoom = Math.max(minZoom, Math.min(MAX_ZOOM, this.pinchStartZoom * ratio));
      }
      return;
    }

    const maxPan = this.isCoarsePointer ? MAX_PAN_TOUCH : MAX_PAN;
    const distScale = Math.max(1, this.getBaseCameraDistance() / 33.2);

    // Touch single-finger drag panning (>10px threshold) vs tap
    if (e.pointerType === 'touch' && tracked && this.activePointers.size === 1) {
      if (this.hadMultiTouch) return;
      if (this.touchPlacement) {
        this.previewTouchPlacement(e);
        return;
      }
      const dx = e.clientX - this.pointerDownPos.x;
      const dy = e.clientY - this.pointerDownPos.y;
      const dist = Math.hypot(dx, dy);
      this.pointerMovedDist = Math.max(this.pointerMovedDist, dist);

      if (!this.isPanning && dist > 10) {
        this.isPanning = true;
        this.panPointerId = e.pointerId;
        this.panStart = { x: e.clientX, y: e.clientY };
        this.panOrigin.copy(this.camPan);
      }

      if (this.isPanning && this.panPointerId === e.pointerId) {
        const panDx = e.clientX - this.panStart.x;
        const panDy = e.clientY - this.panStart.y;
        const panFactor = 0.015 * this.camZoom * distScale;
        this.camPan.x = Math.max(-maxPan, Math.min(maxPan, this.panOrigin.x - panDx * panFactor));
        this.camPan.y = Math.max(-maxPan, Math.min(maxPan, this.panOrigin.y - panDy * panFactor));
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
      const dx = e.clientX - this.panStart.x;
      const dy = e.clientY - this.panStart.y;
      this.pointerMovedDist = Math.max(this.pointerMovedDist, Math.hypot(dx, dy));
      const panFactor = 0.015 * this.camZoom * distScale;
      this.camPan.x = Math.max(-maxPan, Math.min(maxPan, this.panOrigin.x - dx * panFactor));
      this.camPan.y = Math.max(-maxPan, Math.min(maxPan, this.panOrigin.y - dy * panFactor));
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
      this.clearTouchPreview();
      this.forceSnapshot();
      this.pinchStartDist = this.getTwoPointerDistance();
      this.pinchStartZoom = this.camZoom;
      return;
    }

    this.hadMultiTouch = false;
    this.isPinching = false;
    this.pointerDownPos = { x: e.clientX, y: e.clientY };
    this.pointerMovedDist = 0;

    if (e.pointerType === 'touch') {
      try {
        this.renderer.domElement.setPointerCapture(e.pointerId);
      } catch {
        // ignore capture errors on synthetic events
      }
      this.touchPlacement = this.sim.phase === 'DAY_PHASE' && Boolean(this.sim.selectedCardUid || this.sim.armingLantern || this.sim.towerMode || this.sim.movingLanternFrom || this.sim.movingTowerFrom);
      this.touchDragged = false;
      this.touchTarget = null;
      if (this.touchPlacement) this.previewTouchPlacement(e);
      return;
    }

    if (e.button === 0) {
      if (PLAYING_PHASES.has(this.sim.phase)) this.renderer.domElement.focus({ preventScroll: true });
      this.panStart = { x: e.clientX, y: e.clientY };
      this.panOrigin.copy(this.camPan);
      try {
        this.renderer.domElement.setPointerCapture(e.pointerId);
      } catch {
        // ignore capture errors on synthetic events
      }
    }

    if (e.button === 1 || (e.button === 0 && e.shiftKey)) {
      this.isPanning = true;
      this.panPointerId = e.pointerId;
      this.panStart = { x: e.clientX, y: e.clientY };
      this.panOrigin.copy(this.camPan);
      try {
        this.renderer.domElement.setPointerCapture(e.pointerId);
      } catch {
        // ignore capture errors on synthetic events
      }
    }
  };

  private getTileName(pos: GridPos): string {
    const tile = this.sim.grid[pos.y][pos.x];
    const landmark = this.getLandmarkAt(pos.x, pos.y);
    if (landmark) return landmark.name;
    if (tile.tileId === 'meadow') {
      if (tile.isCliff) return 'Cliff';
      if (tile.terrain === 'creek') return 'Creek';
      if (tile.elevation >= HIGH_GROUND_ELEVATION) return 'High ground';
      return 'Meadow';
    }
    if (tile.specialLabel) return tile.specialLabel;
    if (tile.specialCardId) {
      const specialName = SPECIAL_CARD_SPECS[tile.specialCardId].name;
      return tile.tier === 2 ? `${specialName} · Tier 2` : specialName;
    }
    const upgrade = tile.tier === 2 && tile.tileId !== 'path'
      ? BUILDING_UPGRADE_SPECS[tile.tileId as keyof typeof BUILDING_UPGRADE_SPECS]?.name
      : undefined;
    return upgrade ?? TILE_SPECS[tile.tileId].name;
  }

  private getTilePower(pos: GridPos): string {
    const tile = this.sim.grid[pos.y][pos.x];
    if (tile.isPutOut) return 'Light out';
    if (tile.isConnectedToFire) return 'Lit';
    if (isTileLitByPosition(this.sim.grid, pos, this.sim.squads)) return 'Temporarily lit by a squad';
    return 'Unlit';
  }

  private getSelectedCard(): TileCard | undefined {
    return this.sim.hand.find((card) => card.uid === this.sim.selectedCardUid);
  }

  private getActiveSpellCard(): TileCard | undefined {
    if (this.sim.phase !== 'NIGHT_PHASE') return undefined;
    const card = this.getSelectedCard();
    return card?.spellCardId ? card : undefined;
  }

  private checkPlacement(pos: GridPos, card: TileCard): ReturnType<typeof canPlaceTile> {
    return this.sim.getCardPlacement?.(pos, card)
      ?? canPlaceTile(this.sim.grid, pos, card.tileId, Boolean(this.sim.isFrontierMode?.()));
  }

  private selectBuildingAt(pos: GridPos): boolean {
    if (this.sim.phase !== 'DAY_PHASE' || this.sim.selectedSquadId || !this.sim.isFrontierMode?.() || !this.sim.selectTile) return false;
    const tile = this.sim.grid[pos.y][pos.x];
    if (!tile.landmarkId && !TILE_SPECS[tile.tileId].placeable) return false;
    if (tile.tileId === 'path') return false;
    const previous = this.sim.selectedTilePos;
    this.sim.selectTile(previous && sameTile(previous, pos) ? null : pos);
    return Boolean(previous && sameTile(previous, pos) || this.sim.selectedTilePos);
  }

  private actOnBoard(pos: GridPos, pointerSquadId: string | null, input: 'mouse' | 'touch' | 'keyboard'): void {
    const act = () => this.sim.phase === 'DAY_PHASE' &&
      (this.callbacks.onBoardAction ? this.callbacks.onBoardAction(pos) : this.sim.handleTileLeftClick(pos));
    this.sim.setHoveredTile(pos);
    const spellCard = this.getActiveSpellCard();
    if (spellCard?.spellCardId) {
      const cast = this.sim.castSpellAt?.(pos) ?? false;
      if (cast) {
        this.sim.setHoveredTile(null);
        this.callbacks.onAnnounce?.(`Cast ${spellCard.name}.`);
      } else {
        this.callbacks.onAnnounce?.(`Could not cast ${spellCard.name} here.`);
      }
      this.forceSnapshot();
      return;
    }
    const card = this.sim.phase === 'DAY_PHASE' ? this.getSelectedCard() : undefined;
    const announce = this.callbacks.onAnnounce;
    if (card) {
      const check = this.checkPlacement(pos, card);
      if (act()) {
        this.sim.setHoveredTile(null);
        this.suppressedHover = { pos, uid: card.uid };
        const name = this.getTileName(pos);
        const power = this.getTilePower(pos);
        announce?.(`Built ${name}. ${power}.`);
      } else {
        announce?.(check.reason ?? `Could not place ${card.name} here.`);
      }
    } else {
      const previousSquad = this.sim.selectedSquadId;
      const squad = this.sim.squads.find((candidate) => candidate.id === previousSquad);
      const wasAiming = Boolean(this.sim.armedAbilitySquadId);
      let result = '';
      if (!this.callbacks.onBoardAction && this.selectBuildingAt(pos)) {
        result = this.sim.selectedTilePos ? `Selected ${this.getTileName(pos)}.` : 'Building deselected.';
      } else if (pointerSquadId && !wasAiming) {
        this.sim.selectSquad(previousSquad === pointerSquadId ? null : pointerSquadId);
      } else {
        const acted = act();
        if (acted && wasAiming) result = this.sim.armedAbilitySquadId ? 'Power cannot target this tile.' : `${squad?.name ?? 'Squad'} used its power.`;
        else if (acted && squad && previousSquad === this.sim.selectedSquadId) result = `${squad.name} moving to ${this.getTileName(pos)}.`;
        else if (!acted && squad) result = `${squad.name} cannot reach this tile.`;
      }
      if (previousSquad !== this.sim.selectedSquadId) {
        const selected = this.sim.squads.find((candidate) => candidate.id === this.sim.selectedSquadId);
        result = selected ? `Selected ${selected.name}.` : 'Squad deselected.';
      }
      if (result) announce?.(result);
      else if (input === 'keyboard') announce?.(`${this.getTileName(pos)}. ${this.getTilePower(pos)}. No action here.`);
    }
    this.forceSnapshot();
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
    if (isTouch && this.touchPlacement) {
      this.previewTouchPlacement(e);
      const tile = this.touchTarget;
      const uid = this.sim.selectedCardUid;
      const mode = this.placementRevision;
      const previous = this.pendingTouch;
      const commit = this.touchDragged || Boolean(tile && previous && previous.uid === uid &&
        previous.mode === mode && sameTile(previous.pos, tile));
      const marker = !this.touchDragged && this.raycastWavePreview(e);
      const card = this.getSelectedCard();
      this.touchPlacement = this.touchDragged = false;
      this.touchTarget = null;
      this.pendingTouch = null;
      if (marker && (!tile || !card || !this.checkPlacement(tile, card).valid)) {
        this.callbacks.onPreviewEnemy(marker);
      } else if (tile && commit) {
        this.actOnBoard(tile, null, 'touch');
      } else if (tile) {
        this.pendingTouch = { pos: tile, uid, mode };
        this.announceKeyboardTile(tile);
      } else {
        this.sim.setHoveredTile(null);
        this.forceSnapshot();
      }
      return;
    }
    if (this.pointerMovedDist > (isTouch ? 10 : 5)) return;

    if (!isTouch && e.button === 2) {
      const tile = this.raycastGridTile(e);
      if (this.callbacks.onBoardCancel) this.callbacks.onBoardCancel();
      else if (tile) this.sim.handleTileRightClick(tile);
      else this.sim.handleEscape();
      this.sim.setHoveredTile(null);
      this.forceSnapshot();
      return;
    }
    if (!isTouch && e.button !== 0) return;
    if (document.elementFromPoint(e.clientX, e.clientY) !== this.renderer.domElement) return;

    const aiming = this.sim.selectedCardUid || this.sim.armedAbilitySquadId;
    const ground = this.raycastGridTile(e);
    const card = this.getSelectedCard();
    const previewKind = !aiming || !ground || (card && !this.checkPlacement(ground, card).valid) ? this.raycastWavePreview(e) : null;
    if (previewKind) {
      this.callbacks.onPreviewEnemy(previewKind);
      return;
    }
    const building = ground && !aiming ? this.raycastBuilding(ground) : null;
    const squadId = !aiming ? this.raycastSquadHitBox(e) : null;
    const squadTile = this.sim.squads.find((squad) => squad.id === squadId)?.currentTile;
    // Building footprints and roofs win over generous squad hit areas during planning.
    const inspectable = (pos: GridPos | null): pos is GridPos => {
      if (!pos || this.sim.phase !== 'DAY_PHASE' || this.sim.selectedSquadId) return false;
      const tile = this.sim.grid[pos.y][pos.x];
      return Boolean(tile.landmarkId || (TILE_SPECS[tile.tileId].placeable && tile.tileId !== 'path'));
    };
    const inspect = inspectable(building) ? building : inspectable(ground) ? ground : null;
    const tile = inspect ?? squadTile ?? building ?? ground;
    if (tile) this.actOnBoard(tile, inspect ? null : squadId, isTouch ? 'touch' : 'mouse');
    else if (!aiming) {
      this.sim.handleEscape();
      this.forceSnapshot();
    }
  };

  private onPointerCancel = (e: PointerEvent): void => {
    this.activePointers.delete(e.pointerId);
    if (e.pointerType === 'touch' && this.touchPlacement) {
      this.clearTouchPreview();
      this.forceSnapshot();
    }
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
    this.entryStart = null;
    const delta = e.deltaY > 0 ? 0.08 : -0.08;
    this.camZoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, this.camZoom + delta));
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
    if (target?.closest(BOARD_TOOLS_SELECTOR)) return;
    const k = e.key.toLowerCase();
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
      const focused = this.keyboardTile ?? this.sim.hoveredTile ?? this.sim.selectedTilePos
        ?? this.sim.squads.find((squad) => squad.id === this.sim.selectedSquadId)?.currentTile
        ?? this.sim.getSnapshot().firePos ?? FIRE_POS;
      if (direction) {
        const [dx, dy] = direction;
        const next = { x: focused.x + dx, y: focused.y + dy };
        this.keyboardTile = isInBounds(next.x, next.y) ? next : focused;
        if (this.camZoom < 1 || this.camPan.lengthSq() > 0) this.keepTileInView(this.keyboardTile);
        this.sim.setHoveredTile(this.keyboardTile);
        this.hoveredBuilding = null;
        this.suppressedHover = null;
        this.forceSnapshot();
        this.announceKeyboardTile(this.keyboardTile);
      } else if (!e.repeat) {
        this.keyboardTile = focused;
        this.actOnBoard(focused, null, 'keyboard');
      }
    } else if (k === 'escape' && this.keyboardTile && !e.repeat) {
      e.preventDefault();
      e.stopImmediatePropagation();
      this.keyboardTile = null;
      if (this.callbacks.onBoardCancel) this.callbacks.onBoardCancel();
      else this.sim.handleEscape();
      this.sim.setHoveredTile(null);
      this.forceSnapshot();
      this.callbacks.onAnnounce?.('Map action canceled.');
    }
  };

  private keepTileInView(pos: GridPos): void {
    const { x, z } = gridToWorld(pos.x, pos.y);
    const projected = this.squadSightTarget.set(x, this.getElevationAtContinuous(pos.x, pos.y) + 0.08, z).project(this.camera);
    const { top, bottom, left, right } = getBoardViewport(this.boardWidth, this.boardHeight, this.container.parentElement ?? document);
    const screenX = (1 + projected.x) * 0.5 * this.boardWidth;
    const screenY = (1 - projected.y) * 0.5 * this.boardHeight;
    if (screenX < left || screenX > this.boardWidth - right || screenY < top || screenY > this.boardHeight - bottom) {
      this.resetCamera();
      this.updateCameraTransform(this.elapsedTime);
    }
  }

  private announceKeyboardTile(pos: GridPos): void {
    const announce = this.callbacks.onAnnounce;
    if (!announce) return;
    const parts = [`Column ${pos.x + 1}, row ${pos.y + 1}`, this.getTileName(pos), this.getTilePower(pos)];
    const squad = this.sim.squads.find((candidate) => !candidate.isKnockedOut && sameTile(candidate.currentTile, pos));
    if (squad) parts.push(squad.name);
    const card = this.getSelectedCard();
    if (card) {
      const check = this.checkPlacement(pos, card);
      if (check.valid) {
        parts.push(`Enter to place ${card.name}`);
        if (this.cachedRouteTiles.some((route) => sameTile(route, pos))) parts.push('In range of tonight’s approach');
        if (this.sim.wavePlan.weather === 'fog' && this.forecastGrid && !this.forecastGrid[pos.y][pos.x].isConnectedToFire &&
          (card.tileId === 'acorn_tower' || card.tileId === 'beehive')) parts.push('Outside lantern reach in fog');
      } else {
        parts.push(check.reason ?? 'Cannot build here');
      }
    } else if (this.sim.armedAbilitySquadId) {
      parts.push('Enter to aim here');
    } else if (this.sim.selectedSquadId) {
      parts.push('Enter to give a move order');
    }
    announce(`${parts.join('. ')}.`);
  }

  private onKeyUp = (e: KeyboardEvent): void => {
    this.keysDown.delete(e.key.toLowerCase());
  };

  private onWindowBlur = (): void => this.clearBoardInput();

  private onMotionPreference = (event: MediaQueryListEvent): void => {
    this.reducedMotion = event.matches;
    this.shakeTimer = 0;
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
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onWindowBlur);
    this.motionPreference?.removeEventListener('change', this.onMotionPreference);

    this.restoreRoof();
    if (this.dioramaBase) {
      disposeObject3D(this.dioramaBase);
    }
    for (const entry of this.tileCache.values()) {
      disposeObject3D(entry.visual.group);
    }
    for (const vis of this.squadVisuals.values()) {
      disposeObject3D(vis.group);
    }
    for (const vis of this.enemyVisuals.values()) {
      disposeObject3D(vis.group);
    }
    for (const vis of this.previewEnemyVisuals.values()) {
      disposeObject3D(vis.group);
    }
    this.previewEnemyVisuals.clear();
    this.tileCache.clear();
    this.squadVisuals.clear();
    this.enemyVisuals.clear();
    this.storyCritters.dispose();
    disposeObject3D(this.terrainAccents);
    this.clearCliffLayer();
    disposeObject3D(this.pathheadArchLayer);
    for (const ring of this.crewRings.values()) disposeObject3D(ring);
    this.crewRings.clear();
    for (const ring of this.statusRings.values()) disposeObject3D(ring);
    this.statusRings.clear();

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
