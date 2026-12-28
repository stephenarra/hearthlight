import * as THREE from 'three';
import {
  ENEMY_SPECS,
  GRID_SIZE,
  HEARTH_POS,
  MAX_LIGHTS,
  PALETTE,
  PATROL_LEASH_RADIUS,
  TETHER_RANGE,
  TILE_SIZE,
  gridToWorld,
  isInBounds,
  worldToGrid,
} from '../game/constants';
import { canPlaceTile } from '../game/pathfinding';
import { recomputeWavePreviews } from '../game/waves';
import type {
  CardTileKind,
  EnemyState,
  EnemyKind,
  GamePhase,
  GridPos,
  HudSnapshot,
  LandmarkNode,
  LightSource,
  Projectile,
  SeasonTheme,
  SimEvent,
  SquadState,
  TetherEdge,
  TileCard,
  TileNode,
  WavePlan,
} from '../game/types';
import { EffectsManager } from './effects';
import { createHearthlightEnvMaps, type HearthlightEnvMaps } from './envMap';
import { LIGHTMAP_WORLD_HALF, LightMapField } from './lightmap';
import { PostProcessPipeline } from './PostProcessPipeline';
import { ShadowMapPass } from './ShadowMapPass';
import { HEARTH_PROP_OFFSET, bridgeDeckHeight, getSquadStandingPoint, getStructureGathering, structureClearance } from './villageLayout';
import { getGlbAttachVersion } from './meshes/glbLoader';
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
  applySeasonThemeToUniforms,
  createSharedUniforms,
  disposeOutlineMaterials,
  type HearthlightUniforms,
} from './shaders/hearthlightShader';

export interface DioramaSim {
  phase: GamePhase;
  day: number;
  seed: number;
  grid: TileNode[][];
  landmarks: LandmarkNode[];
  tethers: TetherEdge[];
  squads: SquadState[];
  enemies: EnemyState[];
  projectiles: Projectile[];
  wavePlan: WavePlan;
  simTime: number;
  nightFactor: number;
  timeScale: number;
  selectedCardUid: string | null;
  selectedSquadId: string | null;
  armedAbilitySquadId?: string | null;
  hoveredTile: GridPos | null;
  hand: TileCard[];
  seasonTheme?: SeasonTheme;
  getTetherRange?(): number;
  getCardPlacement?(pos: GridPos, card: TileCard): ReturnType<typeof canPlaceTile>;
  getPreviewLinks?(
    pos: GridPos,
    tileId: CardTileKind
  ): { neighborPositions: GridPos[]; wouldLightLandmarks: string[] };
  step(realDt: number): void;
  drainEvents(): SimEvent[];
  getLightSources(): LightSource[];
  getSnapshot(): HudSnapshot;
  selectSquad(id: string | null): void;
  handleTileLeftClick(pos: GridPos): boolean;
  handleTileRightClick(pos: GridPos): boolean;
  handleEscape(): void;
  setHoveredTile(pos: GridPos | null): void;
}

interface TileCacheEntry {
  key: string;
  visual: BuiltTileVisual;
  placedAtTime: number;
  baseY: number;
  smokeAnchor?: THREE.Vector3;
}

const DAY_BG = new THREE.Color('#F3ECE0');
const NIGHT_BG = new THREE.Color('#1E1E32');
const DEFAULT_TARGET = new THREE.Vector3(0, 0.12, 0.46);
const ISO_OFFSET_DIR = new THREE.Vector3(0.34, 0.56, 0.42).normalize();
const PORTRAIT_OFFSET_DIR = new THREE.Vector3(0.24, 0.66, 0.34).normalize();
const MIN_ZOOM = 0.68;
const MIN_ZOOM_TOUCH = 0.56;
const MAX_ZOOM = 1.42;
const MAX_PAN = 2.6;
const MAX_PAN_TOUCH = 3.2;

type LightMapUniforms = HearthlightUniforms & {
  uLightMap?: { value: THREE.Texture };
  uHasLightMap?: { value: number };
  uLightMapWorldHalf?: { value: number };
};

export class DioramaEngine {
  private container: HTMLElement;
  private sim: DioramaSim;
  private callbacks: {
    onSnapshot: (snap: HudSnapshot) => void;
    onAudioEvent: (ev: SimEvent) => void;
    onPreviewEnemy: (kind: EnemyKind) => void;
  };

  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private sharedUniforms: HearthlightUniforms;
  private lightMap: LightMapField;
  private envMaps: HearthlightEnvMaps;
  private shadowPass: ShadowMapPass;
  private postProcess: PostProcessPipeline;
  private isCoarsePointer: boolean;
  private tempKeyLightDir = new THREE.Vector3();

  private dioramaBase: THREE.Group | null = null;
  private tileGroup = new THREE.Group();
  private unitGroup = new THREE.Group();
  private effects: EffectsManager;

  private tileCache = new Map<string, TileCacheEntry>();
  private squadVisuals = new Map<string, SquadVisual>();
  private enemyVisuals = new Map<string, CritterVisual>();
  private currentSeed = -1;
  private hearthSmokeAnchor: THREE.Vector3 | null = null;
  private cottageSmokeAnchors: THREE.Vector3[] = [];
  private lastHearthHp = 10;
  private lastSeasonTheme: SeasonTheme | null = null;

  // Hitstop & micro camera shake
  private hitstopTimer = 0;
  private shakeTimer = 0;
  private shakeDuration = 0;
  private shakeIntensity = 0;

  // Camera controls & multi-touch state
  private camZoom = 1.0;
  private camPan = new THREE.Vector2(0, 0);
  private keysDown = new Set<string>();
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
    startGame?: () => void;
    startNight?: () => void;
    selectFirstCard?: () => void;
    getPassStats?: () => Record<string, unknown>;
    getSceneBreakdown?: () => Record<string, unknown>;
  } | null = null;
  private hoverPreviewKey = '';
  private hoverPreviewSourcePlan: WavePlan | null = null;
  private hoverPreviewPlan: WavePlan | null = null;
  private worldRevision = 0;
  private lastGlbAttachVersion = -1;
  private validTilesCacheKey = '';
  private cachedValidTiles: GridPos[] = [];
  private cachedLinkTiles: GridPos[] = [];
  private landmarkLookup = new Map<number, LandmarkNode>();
  private disposed = false;
  private contextLost = false;
  private resizeObserver: ResizeObserver | null = null;

  constructor(
    container: HTMLElement,
    sim: DioramaSim,
    callbacks: {
      onSnapshot: (snap: HudSnapshot) => void;
      onAudioEvent: (ev: SimEvent) => void;
      onPreviewEnemy: (kind: EnemyKind) => void;
    }
  ) {
    this.container = container;
    this.sim = sim;
    this.callbacks = callbacks;

    this.isCoarsePointer =
      typeof window !== 'undefined' && Boolean(window.matchMedia?.('(pointer: coarse)').matches);
    const maxDpr = this.isCoarsePointer ? 1.5 : 2.0;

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
    this.container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = DAY_BG.clone();

    const width = Math.max(1, container.clientWidth);
    const height = Math.max(1, container.clientHeight);
    this.camera = new THREE.PerspectiveCamera(26, width / height, 0.5, 140);
    this.renderer.setSize(width, height, false);
    this.updateCameraTransform(0);

    this.sharedUniforms = createSharedUniforms();
    this.envMaps = createHearthlightEnvMaps();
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
    this.effects = new EffectsManager();

    this.tileGroup.name = 'tile_layer';
    this.unitGroup.name = 'unit_layer';
    this.scene.add(this.tileGroup, this.unitGroup, this.effects.group);

    this.rebuildWorld();
    this.bindEvents();

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(this.container);

    // Emit initial snapshot immediately
    this.callbacks.onSnapshot(this.sim.getSnapshot());

    if (typeof window !== 'undefined' && (window as unknown as { __HEARTHLIGHT_PERF_ENABLE__?: boolean }).__HEARTHLIGHT_PERF_ENABLE__) {
      const simAny = this.sim as unknown as {
        startGame?: () => void;
        ringDuskBell?: () => void;
        selectCard?: (uid: string | null) => void;
      };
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
        startGame: () => simAny.startGame?.(),
        startNight: () => simAny.ringDuskBell?.(),
        selectFirstCard: () => {
          const first = this.sim.hand[0];
          if (first) simAny.selectCard?.(first.uid);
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
      (window as unknown as Record<string, unknown>).__HEARTHLIGHT_PERF__ = this.perfHook;
    }

    this.lastFrameMs = performance.now();
    this.rafId = requestAnimationFrame(this.loop);
  }

  public resetCamera(): void {
    this.camZoom = 1.0;
    this.camPan.set(0, 0);
  }

  public forceSnapshot(): void {
    this.callbacks.onSnapshot(this.sim.getSnapshot());
  }

  private getBaseCameraDistance(): number {
    const aspect = Math.max(0.42, this.camera.aspect);
    if (aspect < 0.85) {
      // Frame the 10x10 island comfortably across narrow portrait phone viewports
      const desiredWidth = 9.2;
      const tanHalfFov = Math.tan(THREE.MathUtils.degToRad(this.camera.fov * 0.5));
      return Math.min(52, Math.max(30, desiredWidth / (2 * tanHalfFov * aspect)));
    }
    // Widescreen 16:9 uses ~33.2 so the entire 10x10 island breathes cleanly above the card dock
    const scale = aspect < 1.55 ? 1.55 / aspect : 1.0;
    return Math.min(48, 33.2 * scale);
  }

  private triggerShake(intensity: number, duration: number): void {
    if (duration <= 0 || intensity <= 0) return;
    if (intensity >= this.shakeIntensity || this.shakeTimer <= 0) {
      this.shakeIntensity = intensity;
      this.shakeDuration = duration;
      this.shakeTimer = duration;
    }
  }

  private updateCameraTransform(time: number): void {
    const dist = this.getBaseCameraDistance() * this.camZoom;
    let swayX = 0;
    let swayZ = 0;
    if (this.sim.phase === 'TITLE') {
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

    const portraitBlend =
      this.camera.aspect < 0.85
        ? Math.min(1, (0.85 - this.camera.aspect) / 0.35)
        : 0;
    this.tempOffsetDir.copy(ISO_OFFSET_DIR).lerp(PORTRAIT_OFFSET_DIR, portraitBlend).normalize();

    const targetX = DEFAULT_TARGET.x + this.camPan.x + shakeX + portraitBlend * 0.18;
    const targetY = DEFAULT_TARGET.y + shakeY;
    // Shift target slightly +Z on portrait so the Hearth sits cleanly above the compact card tray
    const targetZ = DEFAULT_TARGET.z + this.camPan.y + shakeZ + portraitBlend * 0.72;
    this.camera.position.set(
      targetX + this.tempOffsetDir.x * dist + swayX,
      targetY + this.tempOffsetDir.y * dist,
      targetZ + this.tempOffsetDir.z * dist + swayZ
    );
    this.camera.lookAt(targetX, targetY, targetZ);
  }

  private handleResize(): void {
    if (this.disposed) return;
    const width = Math.max(1, this.container.clientWidth);
    const height = Math.max(1, this.container.clientHeight);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    const maxDpr = this.isCoarsePointer ? 1.5 : 2.0;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, maxDpr));
    this.renderer.setSize(width, height, false);
    const drawSize = this.renderer.getDrawingBufferSize(new THREE.Vector2());
    this.postProcess.setSize(drawSize.x, drawSize.y);
  }

  private rebuildWorld(): void {
    this.currentSeed = this.sim.seed;
    this.nextSquadSightCheck = 0;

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

    this.hearthSmokeAnchor = null;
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
        const key = `${tile.tileId}|${tile.placed ? 1 : 0}|${tile.landmarkId ?? ''}|${bridgeRotKey}`;
        const cacheId = `${x},${y}`;
        let entry = this.tileCache.get(cacheId);

        if (!entry || entry.key !== key) {
          geometryChanged = true;
          if (entry) {
            this.tileGroup.remove(entry.visual.group);
            disposeObject3D(entry.visual.group);
            const smokeAnchor = entry.smokeAnchor;
            if (smokeAnchor) {
              this.cottageSmokeAnchors = this.cottageSmokeAnchors.filter((anchor) => anchor !== smokeAnchor);
            }
          }
          const visual = buildTileMesh(this.sharedUniforms, tile, lm, grid);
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

          if (tile.tileId === 'hearth' && visual.animRefs.smokeAnchor) {
            const topY = Math.max(0.08, tile.elevation || 0.12);
            this.hearthSmokeAnchor = new THREE.Vector3(
              world.x + HEARTH_PROP_OFFSET.x + visual.animRefs.smokeAnchor.x,
              topY + visual.animRefs.smokeAnchor.y,
              world.z + HEARTH_PROP_OFFSET.z + visual.animRefs.smokeAnchor.z
            );
          } else if (visual.animRefs.cottageSmokeAnchor) {
            entry.smokeAnchor = new THREE.Vector3();
            this.cottageSmokeAnchors.push(entry.smokeAnchor);
          }
        }

        // Elastic drop-in bounce on newly placed tiles
        const age = this.sim.simTime - tile.placedAtTime;
        if (tile.placedAtTime > 0 && age >= 0 && age < 0.45) {
          const t = age / 0.45;
          const easeOutBack = 1 + 2.1 * Math.pow(t - 1, 3) + 1.1 * Math.pow(t - 1, 2);
          entry.visual.group.position.y = (1 - Math.min(1, t * 1.4)) * 0.65;
          entry.visual.group.scale.setScalar(0.55 + 0.45 * Math.max(0.1, easeOutBack));
        } else {
          entry.visual.group.position.y = 0;
          entry.visual.group.scale.setScalar(1);
        }

        updateTileVisualState(entry.visual, tile, lm, time, this.sim.nightFactor);
        const { cottageProp, cottageSmokeAnchor } = entry.visual.animRefs;
        if (entry.smokeAnchor && cottageProp && cottageSmokeAnchor) {
          cottageProp.localToWorld(entry.smokeAnchor.copy(cottageSmokeAnchor));
        }
      }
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
    return tile.tileId === 'cobble_path' ? base + 0.042 : base;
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
    const sample = time >= this.nextSquadSightCheck;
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
        mark.userData.behindScenery = this.isSquadBehindScenery(visual);
      }
      const opacity = mark.userData.behindScenery ? 0.9 : 0;
      mark.material.opacity = THREE.MathUtils.damp(mark.material.opacity, opacity, 17, dt);
      mark.visible = mark.material.opacity > 0.035;
    }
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

  private isSquadBehindScenery(visual: SquadVisual): boolean {
    const { x, y } = worldToGrid(visual.group.position.x, visual.group.position.z);
    const blockers: THREE.Mesh[] = [];
    for (let gy = Math.max(0, y - 3); gy <= Math.min(GRID_SIZE - 1, y + 3); gy++) {
      for (let gx = Math.max(0, x - 3); gx <= Math.min(GRID_SIZE - 1, x + 3); gx++) {
        this.collectStructureMeshes(gx, gy, blockers);
      }
    }
    if (blockers.length === 0) return false;

    const raycaster = this.squadSightRay;
    const direction = this.squadSightTarget;
    const hits = this.squadSightHits;
    let hidden = 0;
    for (const critter of visual.critterNodes) {
      // Aim between the shoulders and head so a fence obscuring only their
      // feet doesn't put a marker over an otherwise readable squad.
      critter.localToWorld(direction.set(0, 0.32, 0));
      direction.sub(this.camera.position);
      raycaster.far = direction.length() - 0.02;
      raycaster.set(this.camera.position, direction.normalize());
      hits.length = 0;
      raycaster.intersectObjects(blockers, false, hits);
      if (hits.length > 0) hidden++;
    }
    return hidden > visual.critterNodes.length / 2;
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
      updateEnemyVisual(vis, enemy, time, dt);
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
          this.lightMap.triggerRipple(w.x, w.z, ev.tileId === 'lantern_post' ? 2.4 : 1.5, 0.85);
          if (ev.tileId === 'lantern_post') {
            this.effects.spawnBloomRing(ev.gridPos, 2.5, PALETTE.amberGlow);
          } else if (ev.isAutoBridge) {
            this.effects.spawnSplashRing(ev.gridPos);
          }
          break;
        }
        case 'TETHER_SNAPPED':
          this.effects.spawnSnapSparks(ev.from, ev.to);
          this.effects.spawnBloomRing(ev.to, 1.15, '#4D3562');
          this.triggerShake(0.08, 0.22);
          break;
        case 'LANTERN_RELIT': {
          const w = gridToWorld(ev.gridPos.x, ev.gridPos.y);
          this.lightMap.triggerRipple(w.x, w.z, 3.2, 0.95);
          this.effects.spawnRelightBurst(ev.gridPos);
          this.effects.spawnFloatingText(
            { ...w, y: 1.05 },
            'Relit!',
            '#FFB85C'
          );
          break;
        }
        case 'LANTERN_SNUFFED': {
          const w = gridToWorld(ev.gridPos.x, ev.gridPos.y);
          this.effects.spawnInkSplatter({ x: w.x, y: 0.85, z: w.z }, 12);
          break;
        }
        case 'LANDMARK_LIT': {
          const w = gridToWorld(ev.gridPos.x, ev.gridPos.y);
          this.lightMap.triggerRipple(w.x, w.z, 3.8, 1.1);
          this.effects.spawnBloomRing(ev.gridPos, 3.0, PALETTE.goldHighlight);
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
          this.effects.spawnHitSparks({ x: w.x, y: 0.4, z: w.z }, ev.isVolley ? '#FFD166' : '#E5C69A', ev.isVolley ? 10 : 6);
          break;
        }
        case 'ENEMY_HIT': {
          const w = gridToWorld(ev.pos.x, ev.pos.y);
          this.effects.spawnInkSplatter({ x: w.x, y: 0.35, z: w.z }, ev.killed ? 12 : 6);
          break;
        }
        case 'HEARTH_DAMAGED': {
          const w = gridToWorld(HEARTH_POS.x, HEARTH_POS.y);
          const dmg = Math.max(1, this.lastHearthHp - ev.hp);
          this.lastHearthHp = ev.hp;
          this.effects.spawnHitSparks({ x: w.x, y: 0.55, z: w.z }, '#FF6B5B', 14);
          this.effects.spawnFloatingText({ x: w.x, y: 1.25, z: w.z }, `-${dmg}`, '#FF6B5B');
          break;
        }
        case 'DAWN_CHIME': {
          const hw = gridToWorld(HEARTH_POS.x, HEARTH_POS.y);
          this.lightMap.triggerRipple(hw.x, hw.z, 8.5, 1.4);
          this.lastHearthHp = this.sim.getSnapshot().hearthHp;
          break;
        }
        case 'DUSK_BELL':
          this.lastHearthHp = this.sim.getSnapshot().hearthHp;
          this.effects.spawnDuskBirds(HEARTH_POS);
          break;
        case 'CAMERA_SHAKE':
          this.triggerShake(ev.intensity, ev.duration);
          break;
        case 'HITSTOP':
          this.hitstopTimer = Math.max(this.hitstopTimer, Math.min(0.12, ev.duration));
          break;
        case 'BERRY_ORB':
          this.effects.spawnBerryOrb(ev.from, HEARTH_POS, ev.count);
          break;
        case 'BELL_TOLL': {
          this.effects.spawnBellTollRing(ev.gridPos, ev.radius);
          const w = gridToWorld(ev.gridPos.x, ev.gridPos.y);
          this.effects.spawnFloatingText({ x: w.x, y: 1.4, z: w.z }, 'GONNNG!', '#F2C14E');
          break;
        }
        case 'HEARTH_PULSE':
          this.effects.spawnHearthPulse(ev.radius);
          break;
        case 'APIARY_STING':
          this.effects.spawnApiarySting(ev.from, ev.to);
          break;
        case 'BOSS_SPAWNED': {
          this.effects.spawnBossShockwave(ev.pos);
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
          this.effects.spawnBloomRing(HEARTH_POS, 3.2, PALETTE.goldHighlight);
          break;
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

    const realDt = Math.min(0.05, Math.max(0.001, (nowMs - this.lastFrameMs) / 1000));
    this.lastFrameMs = nowMs;
    this.elapsedTime += realDt;

    // Gentle keyboard pan (WASD / Arrow keys)
    const panSpeed = 4.2 * this.camZoom * realDt;
    if (this.keysDown.has('w') || this.keysDown.has('arrowup')) this.camPan.y -= panSpeed;
    if (this.keysDown.has('s') || this.keysDown.has('arrowdown')) this.camPan.y += panSpeed;
    if (this.keysDown.has('a') || this.keysDown.has('arrowleft')) this.camPan.x -= panSpeed;
    if (this.keysDown.has('d') || this.keysDown.has('arrowright')) this.camPan.x += panSpeed;
    const maxPan = this.isCoarsePointer ? MAX_PAN_TOUCH : MAX_PAN;
    this.camPan.x = Math.max(-maxPan, Math.min(maxPan, this.camPan.x));
    this.camPan.y = Math.max(-maxPan, Math.min(maxPan, this.camPan.y));

    // Check seed change (new game / restart)
    if (this.sim.seed !== this.currentSeed) {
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

    // Update baked 128x128 lightmap & shared shader uniforms ONCE per frame
    const lights = this.sim.getLightSources();
    this.lightMap.update(lights, this.elapsedTime, realDt);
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
    const tAfterSync = perf ? performance.now() : 0;

    const selectedCard = this.sim.hand.find((c) => c.uid === this.sim.selectedCardUid) ?? null;

    const hover = this.sim.hoveredTile;
    const placementCheck = this.sim.phase === 'DAY_PHASE' && selectedCard && hover
      ? this.sim.getCardPlacement?.(hover, selectedCard) ?? canPlaceTile(this.sim.grid, hover, selectedCard.tileId)
      : null;

    // Live path preview when hovering a valid Cobble Path (or auto-bridge) placement
    let displayWavePlan = this.sim.wavePlan;
    if (selectedCard?.tileId === 'cobble_path' && hover && placementCheck) {
      if (placementCheck.valid) {
        const previewKey = `${this.sim.wavePlan.day}|${hover.x},${hover.y}|${placementCheck.willAutoBridge ? 1 : 0}`;
        if (
          this.hoverPreviewSourcePlan !== this.sim.wavePlan ||
          this.hoverPreviewKey !== previewKey ||
          !this.hoverPreviewPlan
        ) {
          this.hoverPreviewSourcePlan = this.sim.wavePlan;
          this.hoverPreviewKey = previewKey;
          const nextTileId: TileNode['tileId'] = placementCheck.willAutoBridge
            ? 'bridge'
            : 'cobble_path';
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
    this.effects.updateTethers(this.sim.tethers, this.sim.grid, this.sim.simTime, this.sim.nightFactor);
    this.effects.updateWavePreviews(
      displayWavePlan,
      this.sim.grid,
      this.sim.phase === 'DAY_PHASE',
      this.elapsedTime
    );

    const selectedSquad = this.sim.squads.find((s) => s.id === this.sim.selectedSquadId) ?? null;
    const isArmed = Boolean(selectedSquad && this.sim.armedAbilitySquadId === selectedSquad.id);
    if (this.sim.phase === 'DAY_PHASE' && selectedCard) {
      const overlayKey = `${this.worldRevision}|${selectedCard.uid}|${selectedCard.tileId}|${this.sim.tethers.length}|${this.sim.wavePlan.day}`;
      if (overlayKey !== this.validTilesCacheKey) {
        this.validTilesCacheKey = overlayKey;
        this.cachedValidTiles.length = 0;
        this.cachedLinkTiles.length = 0;
        for (let gy = 0; gy < GRID_SIZE; gy++) {
          for (let gx = 0; gx < GRID_SIZE; gx++) {
            const p = { x: gx, y: gy };
            const check = canPlaceTile(this.sim.grid, p, selectedCard.tileId);
            if (!check.valid) continue;
            const tile = this.sim.grid[gy][gx];
            const links = this.sim.getPreviewLinks
              ? this.sim.getPreviewLinks(p, selectedCard.tileId)
              : { neighborPositions: [], wouldLightLandmarks: [] };
            const isTactical =
              selectedCard.tileId === 'lantern_post'
                ? links.neighborPositions.length > 0 || links.wouldLightLandmarks.length > 0
                : tile.isConnectedToHearth || links.neighborPositions.length > 0;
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

    if (selectedCard && hover && placementCheck) {
      const tetherRange = this.sim.getTetherRange ? this.sim.getTetherRange() : TETHER_RANGE;
      const previewLinks = placementCheck.valid
        ? this.sim.getPreviewLinks?.(hover, selectedCard.tileId)
        : undefined;
      this.effects.updatePlacementPreview(
        hover,
        selectedCard.tileId,
        placementCheck.valid,
        Boolean(placementCheck.willAutoBridge),
        this.sim.grid,
        this.elapsedTime,
        tetherRange,
        previewLinks,
        this.sim.landmarks
      );
      this.effects.updateMoveHover(null, false, this.sim.grid, this.elapsedTime);
    } else {
      this.effects.updatePlacementPreview(null, null, false, false, this.sim.grid, this.elapsedTime);
      this.effects.updateMoveHover(
        this.sim.hoveredTile,
        Boolean(this.sim.selectedSquadId && this.sim.phase !== 'TITLE'),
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
      this.sim.landmarks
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
      this.hearthSmokeAnchor,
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
      this.shadowPass.render(
        this.renderer,
        this.scene,
        this.tempKeyLightDir,
        [this.effects.group],
        [this.unitGroup]
      );
      this.sharedUniforms.uShadowMatrix.value.copy(this.shadowPass.shadowMatrix);
      tAfterShadow = perf ? performance.now() : 0;

      // 2. Render HDR scene -> SSAO -> Bloom -> Motion Blur -> TAA -> ACES Filmic Composite
      // ShadowMapPass just updated all world matrices this frame; skip redundant full-tree matrix walk.
      const prevMatrixAuto = this.scene.matrixWorldAutoUpdate;
      this.scene.matrixWorldAutoUpdate = false;
      this.postProcess.render(this.scene, this.camera, this.sim.nightFactor, this.elapsedTime);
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
        ev.type === 'LANTERN_SNUFFED' ||
        ev.type === 'LANDMARK_LIT' ||
        ev.type === 'HEARTH_DAMAGED' ||
        ev.type === 'DAWN_CHIME' ||
        ev.type === 'DUSK_BELL' ||
        ev.type === 'BOON_CHOSEN' ||
        ev.type === 'FEAST_OFFERED' ||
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

  private getPointerCardOffsetY(_e: PointerEvent): number {
    // Keep touch raycasts 1:1 with the tapped tile so card placement and inspection
    // always hit exactly where the player touches.
    return 0;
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

    const offsetY = this.getPointerCardOffsetY(e);
    const maxPan = this.isCoarsePointer ? MAX_PAN_TOUCH : MAX_PAN;
    const distScale = Math.max(1, this.getBaseCameraDistance() / 33.2);

    // Touch single-finger drag panning (>10px threshold) vs tap
    if (e.pointerType === 'touch' && tracked && this.activePointers.size === 1) {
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

    this.pointerMovedDist = Math.max(
      this.pointerMovedDist,
      Math.hypot(e.clientX - this.pointerDownPos.x, e.clientY - this.pointerDownPos.y)
    );
    this.renderer.domElement.style.cursor = this.raycastWavePreview(e) ? 'pointer' : '';
    const tile = this.raycastGridTile(e, offsetY);
    this.hoveredBuilding = tile && !this.sim.selectedCardUid ? this.raycastBuilding(tile) : null;
    this.sim.setHoveredTile(tile);
  };

  private onPointerLeave = (event: PointerEvent): void => {
    this.hoveredBuilding = null;
    if (event.pointerType !== 'touch' && this.sim.hoveredTile) {
      this.sim.setHoveredTile(null);
      this.forceSnapshot();
    }
  };

  private onPointerDown = (e: PointerEvent): void => {
    this.hoveredBuilding = null;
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
      return;
    }

    if (e.button === 0) {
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

  private onPointerUp = (e: PointerEvent): void => {
    const isTouch = e.pointerType === 'touch';
    const tapThreshold = isTouch ? 10 : 5;
    const offsetY = this.getPointerCardOffsetY(e);

    this.activePointers.delete(e.pointerId);
    try {
      this.renderer.domElement.releasePointerCapture(e.pointerId);
    } catch {
      // ignore if already released
    }

    if (this.isPinching || this.hadMultiTouch) {
      if (this.activePointers.size < 2) {
        this.isPinching = false;
      }
      if (this.activePointers.size === 0) {
        this.hadMultiTouch = false;
        this.isPanning = false;
        this.panPointerId = null;
      }
      return;
    }

    if (this.isPanning && this.panPointerId === e.pointerId) {
      this.isPanning = false;
      this.panPointerId = null;
      if (this.pointerMovedDist > tapThreshold) return;
    }

    if (this.pointerMovedDist > tapThreshold) return;

    if (!isTouch && e.button === 2) {
      const tile = this.raycastGridTile(e);
      if (tile) {
        this.sim.handleTileRightClick(tile);
      } else {
        this.sim.handleEscape();
      }
      this.forceSnapshot();
      return;
    }

    if (isTouch || e.button === 0) {
      const previewKind = this.raycastWavePreview(e);
      if (previewKind) {
        this.callbacks.onPreviewEnemy(previewKind);
        return;
      }
      // In DAY_PHASE with a selected card, prioritize tile placement (using finger offset on touch)
      if (this.sim.phase === 'DAY_PHASE' && this.sim.selectedCardUid) {
        const tile = this.raycastGridTile(e, offsetY);
        if (tile) {
          this.sim.setHoveredTile(tile);
          this.sim.handleTileLeftClick(tile);
          this.forceSnapshot();
          return;
        }
      }

      // Otherwise raycast squad hitBoxes FIRST (with generous coarse-pointer fallback radius)
      const squadId = this.raycastSquadHitBox(e);
      if (squadId) {
        this.sim.selectSquad(this.sim.selectedSquadId === squadId ? null : squadId);
        this.forceSnapshot();
        return;
      }

      const tile = this.raycastGridTile(e, offsetY);
      this.sim.setHoveredTile(tile);
      if (tile) {
        this.sim.handleTileLeftClick(tile);
      } else {
        this.sim.handleEscape();
      }
      this.forceSnapshot();
    }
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
    e.preventDefault();
    const delta = e.deltaY > 0 ? 0.08 : -0.08;
    this.camZoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, this.camZoom + delta));
  };

  private onContextMenu = (e: MouseEvent): void => {
    e.preventDefault();
  };

  private onWebGLContextLost = (e: Event): void => {
    e.preventDefault();
    this.contextLost = true;
  };

  private onWebGLContextRestored = (): void => {
    this.contextLost = false;
    this.handleResize();
    this.postProcess.resetHistory();
    this.rebuildWorld();
  };

  private onKeyDown = (e: KeyboardEvent): void => {
    const k = e.key.toLowerCase();
    if (['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k)) {
      this.keysDown.add(k);
    }
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    this.keysDown.delete(e.key.toLowerCase());
  };

  private bindEvents(): void {
    const el = this.renderer.domElement;
    el.addEventListener('pointermove', this.onPointerMove);
    el.addEventListener('pointerleave', this.onPointerLeave);
    el.addEventListener('pointerdown', this.onPointerDown);
    el.addEventListener('pointerup', this.onPointerUp);
    el.addEventListener('pointercancel', this.onPointerCancel);
    el.addEventListener('wheel', this.onWheel, { passive: false });
    el.addEventListener('contextmenu', this.onContextMenu);
    el.addEventListener('webglcontextlost', this.onWebGLContextLost);
    el.addEventListener('webglcontextrestored', this.onWebGLContextRestored);
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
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
    el.removeEventListener('wheel', this.onWheel);
    el.removeEventListener('contextmenu', this.onContextMenu);
    el.removeEventListener('webglcontextlost', this.onWebGLContextLost);
    el.removeEventListener('webglcontextrestored', this.onWebGLContextRestored);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);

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
    this.tileCache.clear();
    this.squadVisuals.clear();
    this.enemyVisuals.clear();

    this.effects.dispose();
    this.lightMap.dispose();
    this.postProcess.dispose();
    this.shadowPass.dispose();
    this.envMaps.dispose();
    clearTileMaterialCache();
    disposeOutlineMaterials();
    this.renderer.dispose();

    if (el.parentElement === this.container) {
      this.container.removeChild(el);
    }
  }
}
