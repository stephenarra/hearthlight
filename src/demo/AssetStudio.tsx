import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { SeasonTheme } from '../game/types';
import {
  attachGlbAsset,
  loadModelManifest,
  type ModelManifestEntry,
} from '../render/meshes/glbLoader';
import {
  createProceduralTreePreview,
  disposeObject3D,
  type ProceduralTreeKind,
} from '../render/meshes/tileMeshes';
import {
  applySeasonThemeToUniforms,
  createHearthlightMaterial,
  createSharedUniforms,
} from '../render/shaders/hearthlightShader';

type ClipName = 'idle' | 'walk' | 'attack';
type RenderStyle = 'watercolor' | 'raw';
type CameraPreset = 'game' | 'close' | 'side';
type CategoryKey = 'foliage' | 'trees_proc' | 'prop' | 'landmark' | 'squad' | 'enemy';

interface StudioProps {
  initialAsset?: string | null;
  initialLineup?: string | null;
}

const ENEMY_IDS = new Set(['weasel', 'stoat', 'crow', 'stoat_boss', 'briarback_boss']);
const ENEMY_SCALES: Record<string, number> = {
  stoat_boss: 1.32,
  briarback_boss: 1.22,
  crow: 1.22,
};

const PROC_TREES: Array<{
  id: string;
  kind: ProceduralTreeKind;
  label: string;
  note: string;
}> = [
  { id: 'proc:oak', kind: 'oak', label: 'Oak Tree', note: 'Procedural Lathe + Tube + Sprig cards' },
  { id: 'proc:pine', kind: 'pine', label: 'Pine Tree', note: 'Procedural Cone + Tiered bough cards' },
  { id: 'proc:birch', kind: 'birch', label: 'Birch Clump', note: 'Procedural 2-3 stems + lenticels + cards' },
  { id: 'proc:fern_bramble', kind: 'fern_bramble', label: 'Fern & Bramble', note: 'Procedural undergrowth clump' },
];

const CATEGORY_LABELS: Record<CategoryKey, string> = {
  foliage: 'Foliage (GLB)',
  trees_proc: 'Trees (Legacy Proc)',
  prop: 'Props',
  landmark: 'Landmarks',
  squad: 'Squad Units',
  enemy: 'Enemies',
};

const CATEGORY_ORDER: CategoryKey[] = ['foliage', 'trees_proc', 'prop', 'landmark', 'squad', 'enemy'];

const SEASON_BG: Record<SeasonTheme, { day: string; dusk: string; night: string; ground: string }> = {
  autumn: { day: '#F3ECE0', dusk: '#9C8088', night: '#1B2034', ground: '#7D9652' },
  frost: { day: '#EFF2F5', dusk: '#7E8BA0', night: '#171E30', ground: '#85A398' },
  spring: { day: '#F4EDE4', dusk: '#A48791', night: '#1C2038', ground: '#7FB264' },
};

function formatLabel(id: string): string {
  const proc = PROC_TREES.find((t) => t.id === id);
  if (proc) return proc.label;
  return id
    .replace(/^proc:/, '')
    .replace(/_v\d+$/, '')
    .split('_')
    .map((p) => (p ? p[0].toUpperCase() + p.slice(1) : ''))
    .join(' ');
}

function getBaseAssetId(id: string): string {
  return id.replace(/_v\d+$/, '');
}

function getUnitScale(id: string): number {
  return ENEMY_SCALES[id] ?? 1.0;
}

function getAssetCategory(id: string, entry?: ModelManifestEntry): CategoryKey {
  if (id.startsWith('proc:')) return 'trees_proc';
  if (entry?.class === 'foliage') return 'foliage';
  if (entry?.class === 'prop') return 'prop';
  if (entry?.class === 'landmark') return 'landmark';
  if (ENEMY_IDS.has(id)) return 'enemy';
  return 'squad';
}

function getPresetOffset(preset: CameraPreset, radius: number, centerY: number): THREE.Vector3 {
  const r = Math.max(0.55, radius);
  if (preset === 'close') {
    return new THREE.Vector3(r * 1.45, centerY + r * 0.9, r * 1.65);
  }
  if (preset === 'side') {
    return new THREE.Vector3(r * 2.3, centerY + r * 0.55, r * 0.15);
  }
  return new THREE.Vector3(r * 2.05, centerY + r * 1.55, r * 2.25);
}

interface AmbientRig {
  animNodes: Record<string, THREE.Object3D>;
  baseRot: Map<THREE.Object3D, THREE.Euler>;
  baseScale: Map<THREE.Object3D, THREE.Vector3>;
}

interface LoadedUnitMixer {
  mixer: THREE.AnimationMixer;
  actions: Partial<Record<ClipName, THREE.AnimationAction>>;
  active: ClipName;
}

function isCategoryKey(v: string | null | undefined): v is CategoryKey {
  return (
    v === 'foliage' ||
    v === 'prop' ||
    v === 'landmark' ||
    v === 'squad' ||
    v === 'enemy' ||
    v === 'trees_proc'
  );
}

export function AssetStudio({ initialAsset = null, initialLineup = null }: StudioProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const [manifest, setManifest] = useState<Record<string, ModelManifestEntry> | null>(null);
  const [selectedId, setSelectedId] = useState<string>(initialAsset || 'proc:oak');
  const [lineupCategory, setLineupCategory] = useState<CategoryKey | null>(
    isCategoryKey(initialLineup) ? initialLineup : null
  );
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [showSockets, setShowSockets] = useState(false);
  const [style, setStyle] = useState<RenderStyle>('watercolor');
  const [season, setSeason] = useState<SeasonTheme>('autumn');
  const [tod, setTod] = useState(0.14);
  const [isLit, setIsLit] = useState(true);
  const [cameraPreset, setCameraPreset] = useState<CameraPreset>('game');
  const [clip, setClip] = useState<ClipName>('walk');
  const [speed, setSpeed] = useState(1.0);
  const [playing, setPlaying] = useState(true);
  const [availableClips, setAvailableClips] = useState<ClipName[]>([]);
  const [treeSeed, setTreeSeed] = useState(1337);
  const [loading, setLoading] = useState(false);

  const stateRef = useRef({
    manifest,
    selectedId,
    lineupCategory,
    showSockets,
    style,
    season,
    tod,
    isLit,
    speed,
    playing,
    treeSeed,
  });
  stateRef.current = {
    manifest,
    selectedId,
    lineupCategory,
    showSockets,
    style,
    season,
    tod,
    isLit,
    speed,
    playing,
    treeSeed,
  };

  const clipTriggerRef = useRef<{ name: ClipName; seq: number }>({ name: 'walk', seq: 1 });
  const cameraReqRef = useRef<{ preset: CameraPreset; seq: number }>({ preset: 'game', seq: 0 });
  const rebuildReqRef = useRef<number>(0);

  useEffect(() => {
    let alive = true;
    loadModelManifest().then((m) => {
      if (!alive) return;
      setManifest(m);
      // If an initial URL asset isn't found in manifest or proc trees, fall back cleanly
      if (initialAsset && !initialAsset.startsWith('proc:') && !m[initialAsset]) {
        setSelectedId('cottage' in m ? 'cottage' : 'proc:oak');
      }
    });
    return () => {
      alive = false;
    };
  }, [initialAsset]);

  // Sync URL cleanly for bookmarkable asset views
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const url = new URL(window.location.href);
    url.searchParams.set('demo', 'studio');
    if (lineupCategory) {
      url.searchParams.set('lineup', lineupCategory);
      url.searchParams.delete('asset');
    } else {
      url.searchParams.set('asset', selectedId);
      url.searchParams.delete('lineup');
    }
    window.history.replaceState({}, '', url.toString());
  }, [selectedId, lineupCategory]);

  // Trigger scene rebuild when selection, lineup, style, sockets, or seed change
  useEffect(() => {
    rebuildReqRef.current += 1;
  }, [selectedId, lineupCategory, style, showSockets, treeSeed, manifest]);

  const grouped = useMemo(() => {
    const groups: Record<CategoryKey, Array<{ id: string; entry?: ModelManifestEntry; variants: string[] }>> = {
      foliage: [],
      trees_proc: PROC_TREES.map((t) => ({ id: t.id, variants: [t.id] })),
      prop: [],
      landmark: [],
      squad: [],
      enemy: [],
    };
    if (!manifest) return groups;

    const byBase = new Map<string, { cat: CategoryKey; ids: string[] }>();
    const ids = Object.keys(manifest).sort();
    for (const id of ids) {
      const entry = manifest[id];
      const cat = getAssetCategory(id, entry);
      const base = getBaseAssetId(id);
      const key = `${cat}:${base}`;
      const existing = byBase.get(key);
      if (existing) {
        existing.ids.push(id);
      } else {
        byBase.set(key, { cat, ids: [id] });
      }
    }

    for (const { cat, ids: variantIds } of byBase.values()) {
      variantIds.sort();
      const primary = variantIds[0];
      groups[cat].push({ id: primary, entry: manifest[primary], variants: variantIds });
    }
    return groups;
  }, [manifest]);

  const selectedEntry = manifest?.[selectedId] ?? null;
  const selectedProc = PROC_TREES.find((t) => t.id === selectedId) ?? null;
  const activeVariants = useMemo(() => {
    if (!manifest || selectedId.startsWith('proc:')) return [];
    const base = getBaseAssetId(selectedId);
    return Object.keys(manifest)
      .filter((id) => getBaseAssetId(id) === base)
      .sort();
  }, [manifest, selectedId]);

  const requestPreset = (preset: CameraPreset) => {
    setCameraPreset(preset);
    cameraReqRef.current = { preset, seq: cameraReqRef.current.seq + 1 };
  };

  const playClip = (name: ClipName) => {
    setClip(name);
    setPlaying(true);
    clipTriggerRef.current = { name, seq: clipTriggerRef.current.seq + 1 };
  };

  const selectAsset = (id: string) => {
    setLineupCategory(null);
    setSelectedId(id);
    cameraReqRef.current = { preset: cameraPreset, seq: cameraReqRef.current.seq + 1 };
  };

  const selectLineup = (cat: CategoryKey) => {
    setLineupCategory(cat);
    cameraReqRef.current = { preset: 'game', seq: cameraReqRef.current.seq + 1 };
    setCameraPreset('game');
  };

  useEffect(() => {
    const el = hostRef.current;
    if (!el) return;

    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.04;
    renderer.setSize(el.clientWidth || 1, el.clientHeight || 1, false);
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    el.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#F3ECE0');

    const camera = new THREE.PerspectiveCamera(27, (el.clientWidth || 1) / (el.clientHeight || 1), 0.1, 120);
    camera.position.set(3.8, 2.8, 4.2);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(0, 0.7, 0);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.minDistance = 0.45;
    controls.maxDistance = 30.0;
    controls.maxPolarAngle = Math.PI * 0.49;
    controls.update();

    const shared = createSharedUniforms();
    shared.uHasLightMap.value = 0.0;
    shared.uHasShadowMap.value = 0.0;
    shared.uHasEnvMap.value = 0.0;
    applySeasonThemeToUniforms(shared, stateRef.current.season);

    // Meadow stage + wooden diorama plinth
    const stageGroup = new THREE.Group();
    const lawnMat = createHearthlightMaterial(shared, {
      color: SEASON_BG.autumn.ground,
      inkBias: 0.04,
      roughness: 0.96,
    });
    const lawnMesh = new THREE.Mesh(new THREE.CylinderGeometry(1, 1.06, 0.14, 48), lawnMat);
    lawnMesh.position.y = -0.07;
    lawnMesh.receiveShadow = true;
    lawnMesh.userData.sharedMaterial = true;
    stageGroup.add(lawnMesh);

    const plinthMat = createHearthlightMaterial(shared, {
      color: '#4F3C2E',
      inkBias: 0.08,
      roughness: 0.9,
    });
    const plinthMesh = new THREE.Mesh(new THREE.CylinderGeometry(1.07, 1.1, 0.12, 48), plinthMat);
    plinthMesh.position.y = -0.2;
    plinthMesh.userData.sharedMaterial = true;
    stageGroup.add(plinthMesh);

    const shadowPlane = new THREE.Mesh(
      new THREE.CircleGeometry(1.0, 48),
      new THREE.ShadowMaterial({ color: '#2F2D42', opacity: 0.25 })
    );
    shadowPlane.rotation.x = -Math.PI / 2;
    shadowPlane.position.y = 0.003;
    shadowPlane.receiveShadow = true;
    stageGroup.add(shadowPlane);

    // Subtle tile footprint square (1.0 × 1.0 tile reference for single assets!)
    const tileFrameGeo = new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 0.004, 1));
    const tileFrameMat = new THREE.LineBasicMaterial({ color: '#3B2D24', transparent: true, opacity: 0.35 });
    const tileFrame = new THREE.LineSegments(tileFrameGeo, tileFrameMat);
    tileFrame.position.y = 0.006;
    stageGroup.add(tileFrame);

    scene.add(stageGroup);

    const sun = new THREE.DirectionalLight('#FFF0D4', 2.2);
    sun.position.set(5.5, 8.2, 4.2);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.near = 1;
    sun.shadow.camera.far = 30;
    const sc = 4.5;
    sun.shadow.camera.left = -sc;
    sun.shadow.camera.right = sc;
    sun.shadow.camera.top = sc;
    sun.shadow.camera.bottom = -sc;
    sun.shadow.bias = -0.0005;
    scene.add(sun);

    const hemi = new THREE.HemisphereLight('#FFF8EC', '#506040', 0.9);
    scene.add(hemi);

    const rawLoader = new GLTFLoader();
    const contentGroup = new THREE.Group();
    scene.add(contentGroup);

    let activeMixers: LoadedUnitMixer[] = [];
    let activeAmbientRigs: AmbientRig[] = [];
    let lastRebuildSeq = -1;
    let lastClipSeq = 0;
    let lastCameraSeq = -1;
    let currentFrameTarget = new THREE.Vector3(0, 0.65, 0);
    let currentFrameRadius = 1.1;
    let camLerpGoal: THREE.Vector3 | null = null;
    let targetLerpGoal: THREE.Vector3 | null = null;
    let buildToken = 0;

    const addSocketPins = (parent: THREE.Group, sockets: Record<string, THREE.Vector3>) => {
      const entries = Object.entries(sockets);
      if (entries.length === 0) return;
      const pinGeo = new THREE.SphereGeometry(0.028, 10, 10);
      for (const [name, pos] of entries) {
        const col = name.includes('halo')
          ? '#F6B44E'
          : name.includes('smoke')
            ? '#8FA4B8'
            : '#E45A5A';
        const pinMat = new THREE.MeshBasicMaterial({ color: col });
        const pin = new THREE.Mesh(pinGeo, pinMat);
        pin.position.copy(pos);
        parent.add(pin);
      }
    };

    const registerAmbient = (animNodes: Record<string, THREE.Object3D>) => {
      const baseRot = new Map<THREE.Object3D, THREE.Euler>();
      const baseScale = new Map<THREE.Object3D, THREE.Vector3>();
      for (const obj of Object.values(animNodes)) {
        baseRot.set(obj, obj.rotation.clone());
        baseScale.set(obj, obj.scale.clone());
      }
      activeAmbientRigs.push({ animNodes, baseRot, baseScale });
    };

    const fitStageAndCamera = (
      box: THREE.Box3,
      isLineup: boolean,
      preserveManualOrbit: boolean
    ) => {
      const size = new THREE.Vector3();
      const center = new THREE.Vector3();
      if (box.isEmpty()) {
        size.set(1, 1, 1);
        center.set(0, 0.5, 0);
      } else {
        box.getSize(size);
        box.getCenter(center);
      }
      const radius = Math.max(0.45, Math.hypot(size.x, size.y, size.z) * 0.52);
      const stageRadius = isLineup
        ? Math.max(1.8, Math.max(size.x, size.z) * 0.62 + 0.9)
        : Math.max(0.95, Math.max(size.x, size.z) * 0.9 + 0.55);

      stageGroup.scale.set(stageRadius, 1, stageRadius);
      tileFrame.visible = !isLineup;
      if (!isLineup) {
        tileFrame.scale.set(1 / stageRadius, 1, 1 / stageRadius);
      }

      currentFrameRadius = radius;
      currentFrameTarget.set(center.x, Math.max(0.18, center.y), center.z);
      if (!preserveManualOrbit) {
        const offset = getPresetOffset(cameraReqRef.current.preset, radius, currentFrameTarget.y);
        camLerpGoal = offset.clone();
        camLerpGoal.x += currentFrameTarget.x;
        camLerpGoal.z += currentFrameTarget.z;
        targetLerpGoal = currentFrameTarget.clone();
      }
    };

    const loadSingleGlbRaw = (
      assetId: string,
      holder: THREE.Group,
      scale: number,
      onDone: (root: THREE.Group, animations: THREE.AnimationClip[], animNodes: Record<string, THREE.Object3D>) => void
    ) => {
      const entry = stateRef.current.manifest?.[assetId];
      if (!entry) return;
      rawLoader.load(`./models/${entry.file}`, (gltf) => {
        if (holder.userData.disposed || !holder.parent) return;
        const root = gltf.scene;
        root.scale.setScalar(scale);
        const animNodes: Record<string, THREE.Object3D> = {};
        root.traverse((o) => {
          if (o.name?.startsWith('ANIM_')) animNodes[o.name] = o;
          if ((o as THREE.Mesh).isMesh) {
            o.castShadow = true;
            o.receiveShadow = true;
          }
        });
        holder.add(root);
        onDone(root, gltf.animations ?? [], animNodes);
      });
    };

    const clearContent = () => {
      while (contentGroup.children.length > 0) {
        const child = contentGroup.children[0];
        child.userData.disposed = true;
        contentGroup.remove(child);
        disposeObject3D(child);
      }
      activeMixers = [];
      activeAmbientRigs = [];
    };

    const rebuildScene = async () => {
      const token = ++buildToken;
      clearContent();

      const {
        manifest: activeManifest,
        selectedId: id,
        lineupCategory: lineup,
        style: renderStyle,
        showSockets: pins,
        treeSeed: seed,
      } = stateRef.current;

      setAvailableClips([]);
      setLoading(false);

      const handleAttachedUnit = (
        root: THREE.Group,
        animations: THREE.AnimationClip[],
        animNodes: Record<string, THREE.Object3D>,
        exposeClips: boolean
      ) => {
        registerAmbient(animNodes);
        if (animations.length === 0) return;
        const mixer = new THREE.AnimationMixer(root);
        const actions: Partial<Record<ClipName, THREE.AnimationAction>> = {};
        const names: ClipName[] = [];
        for (const c of animations) {
          const k = c.name.toLowerCase();
          if (k === 'idle' || k === 'walk' || k === 'attack') {
            names.push(k);
            const act = mixer.clipAction(c);
            if (k === 'attack') {
              act.setLoop(THREE.LoopOnce, 1);
              act.clampWhenFinished = false;
            } else {
              act.setLoop(THREE.LoopRepeat, Infinity);
            }
            actions[k] = act;
          }
        }
        mixer.addEventListener('finished', (ev) => {
          if (ev.action === actions.attack && actions.idle) {
            actions.attack?.fadeOut(0.14);
            actions.idle.reset().fadeIn(0.14).play();
            const item = activeMixers.find((m) => m.mixer === mixer);
            if (item) item.active = 'idle';
            if (exposeClips) setClip('idle');
          }
        });
        const want = clipTriggerRef.current.name;
        const startKey: ClipName = actions[want] ? want : actions.walk ? 'walk' : 'idle';
        actions[startKey]?.reset().play();
        activeMixers.push({ mixer, actions, active: startKey });
        lastClipSeq = clipTriggerRef.current.seq;
        if (exposeClips) {
          setAvailableClips(Array.from(new Set(names)));
        }
      };

      // --- LINEUP MODE ---
      if (lineup) {
        if (lineup === 'trees_proc') {
          const spacing = 2.6;
          const totalW = (PROC_TREES.length - 1) * spacing;
          PROC_TREES.forEach((t, idx) => {
            const g = createProceduralTreePreview(t.kind, shared, seed + idx * 97, 1.0);
            g.position.set(idx * spacing - totalW * 0.5, 0, 0);
            contentGroup.add(g);
          });
          const box = new THREE.Box3().setFromObject(contentGroup);
          fitStageAndCamera(box, true, false);
          return;
        }

        if (!activeManifest) return;
        const ids = Object.keys(activeManifest)
          .filter((mid) => getAssetCategory(mid, activeManifest[mid]) === lineup)
          .sort();
        if (ids.length === 0) return;

        setLoading(true);
        const isUnits = lineup === 'squad' || lineup === 'enemy';
        const isFoliage = lineup === 'foliage';

        // Group foliage into neat rows by base family so variants sit side-by-side!
        const placements: Array<{ id: string; x: number; z: number; scale: number }> = [];
        if (isFoliage) {
          const families = new Map<string, string[]>();
          for (const mid of ids) {
            const base = getBaseAssetId(mid);
            const list = families.get(base) ?? [];
            list.push(mid);
            families.set(base, list);
          }
          const orderedBases = Array.from(families.keys()).sort((a, b) => {
            const aTree = a.startsWith('tree_') ? 0 : 1;
            const bTree = b.startsWith('tree_') ? 0 : 1;
            if (aTree !== bTree) return aTree - bTree;
            return a.localeCompare(b);
          });
          const rowSpacing = 2.6;
          const colSpacing = 2.45;
          const totalD = (orderedBases.length - 1) * rowSpacing;
          orderedBases.forEach((base, rIdx) => {
            const rowIds = families.get(base)!;
            const totalW = (rowIds.length - 1) * colSpacing;
            const z = rIdx * rowSpacing - totalD * 0.5;
            rowIds.forEach((mid, cIdx) => {
              placements.push({
                id: mid,
                x: cIdx * colSpacing - totalW * 0.5,
                z,
                scale: 1.0,
              });
            });
          });
        } else {
          const spacing = isUnits ? 0.92 : 1.38;
          const totalW = (ids.length - 1) * spacing;
          ids.forEach((mid, idx) => {
            placements.push({
              id: mid,
              x: idx * spacing - totalW * 0.5,
              z: 0,
              scale: isUnits ? getUnitScale(mid) : 1.0,
            });
          });
        }

        await Promise.all(
          placements.map(({ id: mid, x, z, scale }, idx) => {
            const holder = new THREE.Group();
            holder.position.set(x, 0, z);
            contentGroup.add(holder);

            if (renderStyle === 'raw') {
              return new Promise<void>((resolve) => {
                loadSingleGlbRaw(mid, holder, scale, (root, animations, animNodes) => {
                  handleAttachedUnit(root, animations, animNodes, idx === 0);
                  resolve();
                });
              });
            }

            return attachGlbAsset(mid, holder, shared, {
              scale,
              onAttached: ({ root, animations, animNodes, sockets }) => {
                if (pins) addSocketPins(holder, sockets);
                handleAttachedUnit(root, animations, animNodes, idx === 0);
              },
            }).then(() => undefined);
          })
        );
        if (token !== buildToken) return;
        setLoading(false);
        const box = new THREE.Box3().setFromObject(contentGroup);
        fitStageAndCamera(box, true, false);
        return;
      }

      // --- SINGLE PROCEDURAL TREE ---
      if (id.startsWith('proc:')) {
        const spec = PROC_TREES.find((t) => t.id === id) ?? PROC_TREES[0];
        const tree = createProceduralTreePreview(spec.kind, shared, seed, 1.0);
        contentGroup.add(tree);
        const box = new THREE.Box3().setFromObject(contentGroup);
        fitStageAndCamera(box, false, false);
        return;
      }

      // --- SINGLE GLB ASSET ---
      if (!activeManifest || !activeManifest[id]) return;
      setLoading(true);
      const holder = new THREE.Group();
      contentGroup.add(holder);
      const scale = getUnitScale(id);

      if (renderStyle === 'raw') {
        loadSingleGlbRaw(id, holder, scale, (root, animations, animNodes) => {
          if (token !== buildToken) return;
          setLoading(false);
          handleAttachedUnit(root, animations, animNodes, true);
          const box = new THREE.Box3().setFromObject(contentGroup);
          fitStageAndCamera(box, false, false);
        });
        return;
      }

      const handle = await attachGlbAsset(id, holder, shared, {
        scale,
        onAttached: ({ root, animations, animNodes, sockets }) => {
          if (pins) addSocketPins(holder, sockets);
          handleAttachedUnit(root, animations, animNodes, true);
        },
      });
      if (token !== buildToken) return;
      setLoading(false);
      if (handle) {
        const box = new THREE.Box3().setFromObject(contentGroup);
        fitStageAndCamera(box, false, false);
      }
    };

    const ro = new ResizeObserver(() => {
      const w = Math.max(1, el.clientWidth);
      const h = Math.max(1, el.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h, false);
    });
    ro.observe(el);

    const stopLerp = () => {
      camLerpGoal = null;
      targetLerpGoal = null;
    };
    controls.addEventListener('start', stopLerp);

    let raf = 0;
    let last = performance.now();
    let elapsed = 0;
    const bgColor = new THREE.Color();
    const duskCol = new THREE.Color();
    const nightCol = new THREE.Color();
    const daySun = new THREE.Color('#FFF0D4');
    const duskSun = new THREE.Color('#FFB16B');
    const moonCol = new THREE.Color('#7E9ED8');

    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      elapsed += dt;

      const s = stateRef.current;

      if (rebuildReqRef.current !== lastRebuildSeq) {
        lastRebuildSeq = rebuildReqRef.current;
        void rebuildScene();
      }

      if (cameraReqRef.current.seq !== lastCameraSeq) {
        lastCameraSeq = cameraReqRef.current.seq;
        const offset = getPresetOffset(cameraReqRef.current.preset, currentFrameRadius, currentFrameTarget.y);
        camLerpGoal = offset.clone();
        camLerpGoal.x += currentFrameTarget.x;
        camLerpGoal.z += currentFrameTarget.z;
        targetLerpGoal = currentFrameTarget.clone();
      }

      if (camLerpGoal && targetLerpGoal) {
        const alpha = Math.min(1, dt * 6.5);
        camera.position.lerp(camLerpGoal, alpha);
        controls.target.lerp(targetLerpGoal, alpha);
        if (camera.position.distanceTo(camLerpGoal) < 0.03 && controls.target.distanceTo(targetLerpGoal) < 0.02) {
          camLerpGoal = null;
          targetLerpGoal = null;
        }
      }

      // Season & time-of-day updates
      applySeasonThemeToUniforms(shared, s.season);
      const sBg = SEASON_BG[s.season];
      const night = Math.max(0, Math.min(1, (s.tod - 0.36) / 0.64));
      const dusk = Math.exp(-Math.pow((s.tod - 0.44) / 0.24, 2));

      shared.uTime.value = elapsed;
      shared.uNightFactor.value = night;
      shared.uNightSweep.value = night;

      // Toggle light pool reveal so bloom crowns & alwaysLit/unlit contrast are easy to inspect!
      if (s.isLit) {
        shared.uLightCount.value = 1;
        shared.uLights.value[0].set(0, 0.8, 0.4, 14.0);
      } else {
        shared.uLightCount.value = 0;
      }

      bgColor.set(sBg.day);
      duskCol.set(sBg.dusk);
      nightCol.set(sBg.night);
      bgColor.lerp(duskCol, dusk * 0.78).lerp(nightCol, night);
      scene.background = bgColor;

      lawnMat.uniforms.uBaseColor.value.set(sBg.ground);

      const sunAngle = -0.6 + s.tod * 1.1;
      sun.position.set(Math.cos(sunAngle) * 7.2, 5.8 + Math.sin((1 - s.tod) * 1.4) * 2.2, Math.sin(sunAngle) * 4.5 + 3.6);
      shared.uLightDir.value.copy(sun.position).normalize();
      sun.color.copy(daySun).lerp(duskSun, dusk * 0.8).lerp(moonCol, night);
      sun.intensity = THREE.MathUtils.lerp(2.4, 0.6, night);
      hemi.intensity = THREE.MathUtils.lerp(0.95, 0.36, night);

      const sm = shadowPlane.material as THREE.ShadowMaterial;
      sm.opacity = THREE.MathUtils.lerp(0.24, 0.4, night);

      // Clip switching & animation stepping
      if (clipTriggerRef.current.seq !== lastClipSeq) {
        lastClipSeq = clipTriggerRef.current.seq;
        const next = clipTriggerRef.current.name;
        for (const m of activeMixers) {
          if (m.actions[next]) {
            if (m.active !== next) {
              m.actions[m.active]?.fadeOut(next === 'attack' ? 0.08 : 0.16);
            }
            m.actions[next]?.reset().fadeIn(next === 'attack' ? 0.06 : 0.16).play();
            m.active = next;
          }
        }
      }

      const animDt = s.playing ? dt * s.speed : 0;
      for (const m of activeMixers) {
        m.mixer.update(animDt);
      }

      // Gentle ambient motion for non-clip hero props (waterwheel, bells, flames, lantern, canopy)
      if (activeMixers.length === 0 && s.playing) {
        const t = elapsed * s.speed;
        for (const rig of activeAmbientRigs) {
          const wheel = rig.animNodes.ANIM_wheel;
          if (wheel) wheel.rotation.x = t * 1.05;

          const bell = rig.animNodes.ANIM_bell;
          if (bell) {
            const br = rig.baseRot.get(bell);
            bell.rotation.z = (br?.z ?? 0) + Math.sin(t * 2.1) * 0.18;
          }

          const lantern = rig.animNodes.ANIM_lantern;
          if (lantern) {
            const br = rig.baseRot.get(lantern);
            lantern.rotation.z = (br?.z ?? 0) + Math.sin(t * 1.8) * 0.09;
            lantern.rotation.x = (br?.x ?? 0) + Math.cos(t * 1.4) * 0.04;
          }

          const flame = rig.animNodes.ANIM_flame;
          if (flame) {
            const bs = rig.baseScale.get(flame);
            if (bs) {
              const f = 1 + Math.sin(t * 9.2) * 0.08 + Math.cos(t * 5.7) * 0.05;
              flame.scale.set(bs.x * (0.97 + Math.sin(t * 7.1) * 0.04), bs.y * f, bs.z);
            }
          }

          const canopy = rig.animNodes.ANIM_canopy;
          if (canopy) {
            const br = rig.baseRot.get(canopy);
            canopy.rotation.z = (br?.z ?? 0) + Math.sin(t * 0.9) * 0.011;
            canopy.rotation.x = (br?.x ?? 0) + Math.cos(t * 0.72) * 0.007;
          }
        }
      }

      controls.update();
      renderer.render(scene, camera);
    };
    raf = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      controls.removeEventListener('start', stopLerp);
      controls.dispose();
      clearContent();
      tileFrameGeo.dispose();
      tileFrameMat.dispose();
      lawnMat.dispose();
      plinthMat.dispose();
      renderer.dispose();
      if (renderer.domElement.parentElement === el) el.removeChild(renderer.domElement);
    };
  }, []);

  const isDark = tod > 0.48;
  const surfaceStyle: React.CSSProperties = {
    background: isDark ? 'rgba(20, 26, 42, 0.84)' : 'rgba(249, 243, 231, 0.90)',
    color: isDark ? '#F4EBD7' : '#3C3028',
    border: isDark ? '1px solid rgba(255,214,148,0.22)' : '1px solid rgba(92,68,48,0.18)',
    backdropFilter: 'blur(10px)',
  };

  return (
    <div style={{ position: 'fixed', inset: 0, overflow: 'hidden', fontFamily: "'Crimson Pro', Georgia, serif" }}>
      <div ref={hostRef} style={{ position: 'absolute', inset: 0 }} />

      {/* Left Sidebar: All Assets + Lineups */}
      <div
        style={{
          position: 'fixed',
          top: 14,
          left: 14,
          bottom: 14,
          width: sidebarOpen ? 236 : 'auto',
          borderRadius: 14,
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
          ...surfaceStyle,
        }}
      >
        <div
          style={{
            padding: '10px 12px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 8,
            borderBottom: isDark ? '1px solid rgba(255,214,148,0.14)' : '1px solid rgba(92,68,48,0.12)',
          }}
        >
          {sidebarOpen && (
            <div>
              <div style={{ fontFamily: "'Fraunces', serif", fontWeight: 700, fontSize: 15 }}>
                Hearthlight Studio
              </div>
              <div style={{ fontSize: 11.5, opacity: 0.72 }}>
                {manifest ? `${Object.keys(manifest).length} GLBs + ${PROC_TREES.length} proc trees` : 'Loading manifest…'}
              </div>
            </div>
          )}
          <button
            type="button"
            onClick={() => setSidebarOpen((v) => !v)}
            title={sidebarOpen ? 'Collapse list' : 'Expand list'}
            style={btn(isDark, false)}
          >
            {sidebarOpen ? '‹' : 'Assets ›'}
          </button>
        </div>

        {sidebarOpen && (
          <div style={{ flex: 1, overflowY: 'auto', padding: '8px 8px 12px' }}>
            {CATEGORY_ORDER.map((cat) => {
              const items = grouped[cat];
              if (items.length === 0) return null;
              return (
                <div key={cat} style={{ marginBottom: 10 }}>
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      padding: '2px 6px 4px',
                      fontSize: 11,
                      fontWeight: 700,
                      textTransform: 'uppercase',
                      letterSpacing: '0.06em',
                      opacity: 0.68,
                    }}
                  >
                    <span>
                      {CATEGORY_LABELS[cat]} ({items.length})
                    </span>
                    <button
                      type="button"
                      onClick={() => selectLineup(cat)}
                      style={{
                        ...btn(isDark, lineupCategory === cat),
                        padding: '1px 6px',
                        fontSize: 10.5,
                        textTransform: 'none',
                        letterSpacing: 0,
                      }}
                    >
                      Lineup
                    </button>
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                    {items.map(({ id, entry, variants }) => {
                      const active = !lineupCategory && getBaseAssetId(selectedId) === getBaseAssetId(id);
                      return (
                        <button
                          key={id}
                          type="button"
                          onClick={() => selectAsset(id)}
                          style={{
                            ...btn(isDark, active),
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            textAlign: 'left',
                            padding: '4px 8px',
                            width: '100%',
                          }}
                        >
                          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {formatLabel(id)}
                          </span>
                          <span style={{ fontSize: 10.5, opacity: 0.58, flexShrink: 0, marginLeft: 6 }}>
                            {variants.length > 1
                              ? `${variants.length}v`
                              : entry
                                ? `${Math.round(entry.tris / 100) / 10}k`
                                : 'proc'}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {sidebarOpen && (
          <div
            style={{
              padding: '8px 10px',
              borderTop: isDark ? '1px solid rgba(255,214,148,0.14)' : '1px solid rgba(92,68,48,0.12)',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              fontSize: 12,
            }}
          >
            <a
              href="./"
              style={{
                textDecoration: 'none',
                fontWeight: 600,
                color: isDark ? '#FFD892' : '#6A4D36',
              }}
            >
              ← Back to Game
            </a>
            {loading && <span style={{ opacity: 0.7 }}>Loading…</span>}
          </div>
        )}
      </div>

      {/* Top Right Overlay: Toolbar + Non-overlapping Stats Card */}
      <div
        style={{
          position: 'fixed',
          top: 14,
          right: 14,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'flex-end',
          gap: 10,
          pointerEvents: 'none',
          maxWidth: 'calc(100vw - 290px)',
        }}
      >
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            justifyContent: 'flex-end',
            alignItems: 'center',
            gap: 6,
            padding: '6px 8px',
            borderRadius: 12,
            pointerEvents: 'auto',
            ...surfaceStyle,
          }}
        >
          <button type="button" onClick={() => setStyle('watercolor')} style={btn(isDark, style === 'watercolor')}>
            Watercolor
          </button>
          <button type="button" onClick={() => setStyle('raw')} style={btn(isDark, style === 'raw')}>
            Raw GLB
          </button>
          <span style={{ opacity: 0.25 }}>|</span>
          {(['autumn', 'frost', 'spring'] as SeasonTheme[]).map((st) => (
            <button key={st} type="button" onClick={() => setSeason(st)} style={btn(isDark, season === st)}>
              {st[0].toUpperCase() + st.slice(1)}
            </button>
          ))}
          <span style={{ opacity: 0.25 }}>|</span>
          <button type="button" onClick={() => setIsLit((v) => !v)} style={btn(isDark, isLit)}>
            {isLit ? 'Lit' : 'Unlit'}
          </button>
          <button type="button" onClick={() => setShowSockets((v) => !v)} style={btn(isDark, showSockets)}>
            Sockets
          </button>
          <span style={{ opacity: 0.25 }}>|</span>
          {(['game', 'close', 'side'] as CameraPreset[]).map((p) => (
            <button key={p} type="button" onClick={() => requestPreset(p)} style={btn(isDark, cameraPreset === p)}>
              {p === 'game' ? 'Game' : p === 'close' ? 'Close' : 'Side'}
            </button>
          ))}
        </div>

        {/* Stats / Inspector Card */}
        <div
          style={{
            width: 224,
            padding: '10px 12px',
            borderRadius: 12,
            fontSize: 12,
            lineHeight: 1.45,
            pointerEvents: 'auto',
            ...surfaceStyle,
          }}
        >
        <div style={{ fontFamily: "'Fraunces', serif", fontWeight: 700, fontSize: 14, marginBottom: 4 }}>
          {lineupCategory ? `${CATEGORY_LABELS[lineupCategory]} Lineup` : formatLabel(selectedId)}
        </div>

        {lineupCategory ? (
          <div style={{ opacity: 0.78 }}>
            True in-game scale comparison. Click any item in the sidebar to inspect up close.
          </div>
        ) : selectedProc ? (
          <>
            <div style={{ opacity: 0.8, marginBottom: 6 }}>{selectedProc.note}</div>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
              <span style={{ opacity: 0.72 }}>Seed: {treeSeed}</span>
              <button
                type="button"
                onClick={() => setTreeSeed((s) => (s * 1103515245 + 12345) >>> 16)}
                style={btn(isDark, false)}
              >
                Reroll
              </button>
            </div>
            <div style={{ opacity: 0.68, marginTop: 4, fontSize: 11 }}>
              Try <b>Unlit</b> to see bloom-crown collapse, or switch <b>Autumn/Frost/Spring</b>.
            </div>
          </>
        ) : selectedEntry ? (
          <>
            <div style={{ display: 'grid', gridTemplateColumns: 'auto 1fr', gap: '2px 10px', opacity: 0.9 }}>
              <span style={{ opacity: 0.65 }}>Class</span>
              <span>{selectedEntry.class}</span>
              <span style={{ opacity: 0.65 }}>Tris</span>
              <span>{selectedEntry.tris.toLocaleString()}</span>
              <span style={{ opacity: 0.65 }}>Draw</span>
              <span>{selectedEntry.drawCalls} calls</span>
              <span style={{ opacity: 0.65 }}>Size</span>
              <span>{selectedEntry.sizeKb.toFixed(1)} KB</span>
              <span style={{ opacity: 0.65 }}>Bounds</span>
              <span>
                {selectedEntry.bounds.size.map((n) => n.toFixed(2)).join(' × ')}
              </span>
              {getUnitScale(selectedId) !== 1.0 && (
                <>
                  <span style={{ opacity: 0.65 }}>Scale</span>
                  <span>{getUnitScale(selectedId).toFixed(2)}× in-game</span>
                </>
              )}
              {selectedEntry.animNodes.length > 0 && (
                <>
                  <span style={{ opacity: 0.65 }}>Rigs</span>
                  <span>{selectedEntry.animNodes.length} ANIM nodes</span>
                </>
              )}
              {Object.keys(selectedEntry.sockets ?? {}).length > 0 && (
                <>
                  <span style={{ opacity: 0.65 }}>Sockets</span>
                  <span>{Object.keys(selectedEntry.sockets).join(', ')}</span>
                </>
              )}
            </div>

            {activeVariants.length > 1 && (
              <div style={{ marginTop: 8, display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                {activeVariants.map((vid) => (
                  <button
                    key={vid}
                    type="button"
                    onClick={() => selectAsset(vid)}
                    style={{ ...btn(isDark, vid === selectedId), padding: '2px 7px', fontSize: 11 }}
                  >
                    {vid.match(/v\d+$/)?.[0] ?? 'base'}
                  </button>
                ))}
              </div>
            )}
          </>
        ) : null}
        </div>
      </div>

      {/* Bottom Controls: Animation (when rigged) + Time of Day */}
      <div
        style={{
          position: 'fixed',
          bottom: 16,
          left: '50%',
          transform: 'translateX(-50%)',
          padding: '7px 14px',
          borderRadius: 999,
          display: 'flex',
          alignItems: 'center',
          gap: 8,
          fontSize: 12.5,
          fontWeight: 600,
          whiteSpace: 'nowrap',
          ...surfaceStyle,
        }}
      >
        {availableClips.length > 0 && (
          <>
            {availableClips.map((name) => (
              <button key={name} type="button" onClick={() => playClip(name)} style={btn(isDark, clip === name)}>
                {name[0].toUpperCase() + name.slice(1)}
              </button>
            ))}
            <button type="button" onClick={() => setPlaying((p) => !p)} style={btn(isDark, !playing)}>
              {playing ? 'Pause' : 'Play'}
            </button>
            <input
              type="range"
              min={0.25}
              max={2.0}
              step={0.05}
              value={speed}
              onChange={(e) => setSpeed(Number(e.target.value))}
              title={`Speed: ${speed.toFixed(2)}×`}
              style={{ width: 68, accentColor: isDark ? '#F4B860' : '#8A5D3B' }}
            />
            <span style={{ opacity: 0.25 }}>|</span>
          </>
        )}

        <button type="button" onClick={() => setTod(0.14)} style={btn(isDark, tod < 0.3)}>
          Day
        </button>
        <input
          type="range"
          min={0}
          max={1}
          step={0.01}
          value={tod}
          onChange={(e) => setTod(Number(e.target.value))}
          style={{ width: 130, accentColor: isDark ? '#F4B860' : '#8A5D3B' }}
        />
        <button type="button" onClick={() => setTod(0.45)} style={btn(isDark, tod >= 0.3 && tod < 0.65)}>
          Dusk
        </button>
        <button type="button" onClick={() => setTod(0.95)} style={btn(isDark, tod >= 0.65)}>
          Night
        </button>
      </div>
    </div>
  );
}

function btn(isDark: boolean, active: boolean): React.CSSProperties {
  return {
    border: active
      ? isDark
        ? '1px solid rgba(255,200,112,0.72)'
        : '1px solid rgba(138,93,59,0.72)'
      : '1px solid transparent',
    background: active
      ? isDark
        ? 'rgba(244,184,96,0.24)'
        : 'rgba(138,93,59,0.15)'
      : 'transparent',
    color: isDark ? '#F4EBD7' : '#3C3028',
    borderRadius: 8,
    padding: '4px 9px',
    fontSize: 12,
    fontWeight: active ? 700 : 600,
    cursor: 'pointer',
    fontFamily: 'inherit',
  };
}
