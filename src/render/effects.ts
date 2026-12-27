import * as THREE from 'three';
import {
  BELFRY_RANGE,
  GRID_SIZE,
  LANTERN_LIGHT_RADIUS,
  PALETTE,
  TETHER_RANGE,
  gridDist,
  gridToWorld,
  isInBounds,
} from '../game/constants';
import type {
  CardTileKind,
  GridPos,
  LightSource,
  Projectile,
  TetherEdge,
  TileNode,
  WavePlan,
} from '../game/types';
import { disposeObject3D } from './meshes/tileMeshes';
import { getGlowHaloTexture } from './textures';

interface TetherVisual {
  id: string;
  group: THREE.Group;
  ropeMesh: THREE.Mesh;
  totalIndices: number;
  bulbGeo: THREE.BufferGeometry;
  bulbs: THREE.Mesh[];
  bulbHalos: THREE.Sprite[];
  bulbMat: THREE.MeshBasicMaterial;
  fromWorld: THREE.Vector3;
  toWorld: THREE.Vector3;
  createdAt: number;
  snappedAt: number | null;
  brokenBuilt: boolean;
  halfA?: THREE.Mesh;
  halfB?: THREE.Mesh;
}

interface BurstParticle {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  age: number;
  life: number;
  gravity: number;
  startScale: number;
  endScale: number;
}

interface ProjectilePoolEntry {
  root: THREE.Group;
  acorn: THREE.Group;
  beads: THREE.Mesh[];
}

interface RingEffect {
  mesh: THREE.Mesh;
  age: number;
  life: number;
  startScale: number;
  endScale: number;
}

interface FloatingTextItem {
  sprite: THREE.Sprite;
  texture: THREE.CanvasTexture;
  age: number;
  life: number;
  velY: number;
}

interface FireflyItem {
  mesh: THREE.Mesh;
  phase: number;
  speed: number;
  orbitR: number;
  baseY: number;
  sourceIdx: number;
}

interface EmberItem {
  mesh: THREE.Mesh;
  age: number;
  life: number;
  driftX: number;
  driftZ: number;
  phase: number;
}

const MAX_FIREFLIES = 28;
const MAX_SMOKE = 12;
const MAX_EMBERS = 18;
const MAX_SPARKS = 64;
const ACORN_TRAIL_BEADS = 6;

export class EffectsManager {
  public readonly group = new THREE.Group();

  private tetherLayer = new THREE.Group();
  private previewLayer = new THREE.Group();
  private waveLayer = new THREE.Group();
  private projectileLayer = new THREE.Group();
  private particleLayer = new THREE.Group();
  private textLayer = new THREE.Group();
  private ambientLayer = new THREE.Group();

  private tethers = new Map<string, TetherVisual>();
  private particles: BurstParticle[] = [];
  private sparkMatCache = new Map<string, THREE.MeshBasicMaterial>();
  private projectilePool: ProjectilePoolEntry[] = [];
  private rings: RingEffect[] = [];
  private floatingTexts: FloatingTextItem[] = [];
  private smokePuffs: Array<{ mesh: THREE.Mesh; age: number; life: number; driftX: number; driftZ: number }> = [];
  private smokeSpawnAccum = 0;
  private embers: EmberItem[] = [];
  private emberSpawnAccum = 0;
  private fireflies: FireflyItem[] = [];

  private wavePlanKey = '';
  private waveRibbonMats: THREE.MeshBasicMaterial[] = [];
  private waveRibbonMeta: Array<{ mesh: THREE.Mesh; pathT: number; isCrow: boolean }> = [];
  private waveChevrons: THREE.Mesh[] = [];

  // Shared tiny geometries for burst particles / projectiles
  private sparkGeo = new THREE.OctahedronGeometry(0.055, 0);
  private smokeGeo = new THREE.SphereGeometry(0.085, 7, 6);
  private emberGeo = new THREE.OctahedronGeometry(0.024, 0);
  private fireflyGeo = new THREE.SphereGeometry(0.032, 6, 5);
  private acornBodyGeo = new THREE.SphereGeometry(0.068, 7, 6);
  private acornCapGeo = new THREE.CylinderGeometry(0.072, 0.052, 0.04, 7);
  private trailBeadGeo = new THREE.SphereGeometry(0.026, 5, 4);

  private acornBodyMat = new THREE.MeshBasicMaterial({ color: new THREE.Color('#8F5A2B') });
  private acornCapMat = new THREE.MeshBasicMaterial({ color: new THREE.Color('#4B3019') });
  private trailBeadMats: THREE.MeshBasicMaterial[] = [];
  private emberMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color('#FFC663'),
    transparent: true,
    opacity: 0.9,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  private ropeMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(PALETTE.inkBrown) });
  private fireflyMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color('#FFD985'),
    transparent: true,
    opacity: 0.0,
    depthWrite: false,
  });

  // Reusable placement preview objects
  private ghostGroup = new THREE.Group();
  private ghostOutline: THREE.LineSegments;
  private ghostFill: THREE.Mesh;
  private radiusRingGroup = new THREE.Group();
  private previewTetherGroup = new THREE.Group();
  private moveHoverRing: THREE.Mesh;

  private lastPreviewKey = '';

  constructor() {
    this.group.name = 'effects_manager';
    this.group.add(
      this.waveLayer,
      this.previewLayer,
      this.tetherLayer,
      this.projectileLayer,
      this.particleLayer,
      this.ambientLayer,
      this.textLayer
    );

    // Build reusable placement ghost
    const gGeo = new THREE.EdgesGeometry(new THREE.BoxGeometry(0.94, 0.06, 0.94));
    this.ghostOutline = new THREE.LineSegments(
      gGeo,
      new THREE.LineBasicMaterial({ color: new THREE.Color(PALETTE.validGreen), transparent: true, opacity: 0.95 })
    );
    this.ghostOutline.raycast = () => {};
    this.ghostFill = new THREE.Mesh(
      new THREE.PlaneGeometry(0.92, 0.92),
      new THREE.MeshBasicMaterial({
        color: new THREE.Color(PALETTE.validGreen),
        transparent: true,
        opacity: 0.24,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    this.ghostFill.rotation.x = -Math.PI * 0.5;
    this.ghostFill.position.y = 0.005;
    this.ghostFill.raycast = () => {};
    this.ghostGroup.add(this.ghostOutline, this.ghostFill);
    this.ghostGroup.visible = false;

    this.radiusRingGroup.visible = false;
    this.previewTetherGroup.visible = false;

    // Soft cream/gold move ring when hovering with a squad selected
    this.moveHoverRing = new THREE.Mesh(
      new THREE.RingGeometry(0.32, 0.42, 24),
      new THREE.MeshBasicMaterial({
        color: new THREE.Color('#FFF1C9'),
        transparent: true,
        opacity: 0.72,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    this.moveHoverRing.rotation.x = -Math.PI * 0.5;
    this.moveHoverRing.visible = false;
    this.moveHoverRing.raycast = () => {};

    this.previewLayer.add(this.ghostGroup, this.radiusRingGroup, this.previewTetherGroup, this.moveHoverRing);

    // Build per-bead fading cream trail materials for acorn arcs
    for (let i = 0; i < ACORN_TRAIL_BEADS; i++) {
      const fade = 1 - i / (ACORN_TRAIL_BEADS + 0.6);
      this.trailBeadMats.push(
        new THREE.MeshBasicMaterial({
          color: new THREE.Color('#FFF1C9'),
          transparent: true,
          opacity: 0.78 * fade,
          depthWrite: false,
        })
      );
    }

    // Pre-allocate fireflies
    for (let i = 0; i < MAX_FIREFLIES; i++) {
      const m = new THREE.Mesh(this.fireflyGeo, this.fireflyMat);
      m.visible = false;
      m.raycast = () => {};
      this.ambientLayer.add(m);
      this.fireflies.push({
        mesh: m,
        phase: (i / MAX_FIREFLIES) * Math.PI * 2 + i * 0.37,
        speed: 0.55 + (i % 5) * 0.14,
        orbitR: 0.35 + (i % 4) * 0.32,
        baseY: 0.45 + (i % 3) * 0.18,
        sourceIdx: i,
      });
    }
  }

  private getTileTopY(grid: TileNode[][], gx: number, gy: number): number {
    if (!isInBounds(gx, gy)) return 0.12;
    const t = grid[gy][gx];
    if (t.terrain === 'creek') return 0.03;
    const base = Math.max(0.08, t.elevation || 0.12);
    return t.tileId === 'cobble_path' ? base + 0.042 : base;
  }

  private getAnchorWorld(grid: TileNode[][], pos: GridPos): THREE.Vector3 {
    const w = gridToWorld(pos.x, pos.y);
    const tile = isInBounds(pos.x, pos.y) ? grid[pos.y][pos.x] : undefined;
    const baseY = this.getTileTopY(grid, pos.x, pos.y);
    const anchorOffset = tile?.tileId === 'hearth' ? 1.05 : 0.92;
    return new THREE.Vector3(w.x, baseY + anchorOffset, w.z);
  }

  // ---------------------------------------------------------------------------
  // 1. Catenary String Lights
  // ---------------------------------------------------------------------------

  public updateTethers(tethers: TetherEdge[], grid: TileNode[][], simTime: number, nightFactor: number): void {
    const activeIds = new Set<string>();

    for (const edge of tethers) {
      activeIds.add(edge.id);
      let vis = this.tethers.get(edge.id);
      const fromW = this.getAnchorWorld(grid, edge.from);
      const toW = this.getAnchorWorld(grid, edge.to);

      if (!vis) {
        vis = this.createTetherVisual(edge, fromW, toW);
        this.tethers.set(edge.id, vis);
        this.tetherLayer.add(vis.group);
      }

      vis.snappedAt = edge.snappedAt;

      if (edge.snappedAt !== null) {
        const snapAge = Math.max(0, simTime - edge.snappedAt);
        if (!vis.brokenBuilt) {
          this.convertTetherToBroken(vis);
        }
        const droop = Math.min(1, snapAge * 2.4);
        if (vis.halfA && vis.halfB) {
          vis.halfA.rotation.x = droop * 0.65;
          vis.halfB.rotation.x = -droop * 0.65;
          vis.halfA.position.y = -droop * 0.08;
          vis.halfB.position.y = -droop * 0.08;
        }
        const fade = Math.max(0, 1 - snapAge / 2.4);
        vis.bulbMat.opacity = fade * 0.35;
        for (const halo of vis.bulbHalos) {
          halo.visible = false;
        }
        vis.group.visible = fade > 0.01;
      } else {
        // Spawn draw-in tween (0.45s) using drawRange so rope grows cleanly from fromW -> toW
        const age = Math.max(0, simTime - edge.createdAt);
        const t = Math.min(1, age / 0.45);
        const ease = 1 - Math.pow(1 - t, 3);
        vis.group.visible = true;
        vis.ropeMesh.geometry.setDrawRange(0, Math.max(6, Math.floor(ease * vis.totalIndices)));

        const glowColor = edge.isLit
          ? nightFactor > 0.3
            ? '#FFB85C'
            : '#FFF1C9'
          : '#7B746B';
        vis.bulbMat.color.set(glowColor);
        vis.bulbMat.opacity = edge.isLit ? 0.96 : 0.45;

        const haloStrength = edge.isLit ? 0.14 + nightFactor * 0.44 : 0.0;
        for (let i = 0; i < vis.bulbs.length; i++) {
          const bulbStart = i * 0.08;
          const bt = Math.max(0, Math.min(1, (t - bulbStart) / 0.35));
          const pop = bt < 0.7 ? (bt / 0.7) * 1.2 : 1.2 - ((bt - 0.7) / 0.3) * 0.2;
          const pulse = edge.isLit ? 1 + Math.sin(simTime * 3.8 + i * 1.1) * 0.08 : 0.85;
          vis.bulbs[i].scale.setScalar(Math.max(0.01, pop * pulse));

          const halo = vis.bulbHalos[i];
          if (halo) {
            halo.visible = haloStrength > 0.02 && bt > 0.25;
            if (halo.visible) {
              (halo.material as THREE.SpriteMaterial).opacity = haloStrength * Math.min(1, bt * 1.4);
              const hScale = (0.34 + nightFactor * 0.18) * pulse * Math.min(1, bt * 1.2);
              halo.scale.set(hScale, hScale, 1);
            }
          }
        }
      }
    }

    // Remove stale tethers no longer in simulation list
    for (const [id, vis] of this.tethers.entries()) {
      if (!activeIds.has(id)) {
        this.disposeTetherVisual(vis);
        this.tethers.delete(id);
      }
    }
  }

  private disposeTetherVisual(vis: TetherVisual): void {
    this.tetherLayer.remove(vis.group);
    disposeObject3D(vis.group);
    vis.bulbGeo.dispose();
    vis.bulbMat.dispose();
  }

  private createTetherVisual(edge: TetherEdge, fromW: THREE.Vector3, toW: THREE.Vector3): TetherVisual {
    const group = new THREE.Group();
    const mid = fromW.clone().lerp(toW, 0.5);
    const dist = fromW.distanceTo(toW);
    mid.y -= Math.min(0.42, 0.14 + dist * 0.11);

    const curve = new THREE.QuadraticBezierCurve3(fromW, mid, toW);
    const ropeGeo = new THREE.TubeGeometry(curve, 18, 0.016, 6, false);
    const totalIndices = ropeGeo.index ? ropeGeo.index.count : ropeGeo.attributes.position.count;
    const ropeMesh = new THREE.Mesh(ropeGeo, this.ropeMat);
    ropeMesh.raycast = () => {};
    ropeMesh.userData.sharedMaterial = true;
    group.add(ropeMesh);

    const bulbMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color('#FFF1C9'),
      transparent: true,
      opacity: 0.95,
    });
    const bulbs: THREE.Mesh[] = [];
    const bulbHalos: THREE.Sprite[] = [];
    const bulbGeo = new THREE.SphereGeometry(0.044, 7, 6);
    for (let i = 1; i <= 5; i++) {
      const p = curve.getPoint(i / 6);
      const bulb = new THREE.Mesh(bulbGeo, bulbMat);
      bulb.position.set(p.x, p.y - 0.032, p.z);
      bulb.userData.sharedGeometry = true;
      bulb.userData.sharedMaterial = true;
      bulb.raycast = () => {};
      group.add(bulb);
      bulbs.push(bulb);

      const haloMat = new THREE.SpriteMaterial({
        map: getGlowHaloTexture(),
        color: new THREE.Color('#FFB85C'),
        transparent: true,
        opacity: 0.32,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      haloMat.userData.sharedTexture = true;
      const halo = new THREE.Sprite(haloMat);
      halo.position.set(p.x, p.y - 0.032, p.z);
      halo.scale.set(0.36, 0.36, 1);
      halo.renderOrder = 14;
      halo.userData.sharedTexture = true;
      halo.raycast = () => {};
      group.add(halo);
      bulbHalos.push(halo);
    }

    return {
      id: edge.id,
      group,
      ropeMesh,
      totalIndices,
      bulbGeo,
      bulbs,
      bulbHalos,
      bulbMat,
      fromWorld: fromW.clone(),
      toWorld: toW.clone(),
      createdAt: edge.createdAt,
      snappedAt: edge.snappedAt,
      brokenBuilt: false,
    };
  }

  private convertTetherToBroken(vis: TetherVisual): void {
    vis.brokenBuilt = true;
    vis.ropeMesh.visible = false;

    const mid = vis.fromWorld.clone().lerp(vis.toWorld, 0.5);
    const dropA = new THREE.Vector3(mid.x - (mid.x - vis.fromWorld.x) * 0.35, vis.fromWorld.y - 0.55, mid.z - (mid.z - vis.fromWorld.z) * 0.35);
    const dropB = new THREE.Vector3(mid.x + (vis.toWorld.x - mid.x) * 0.35, vis.toWorld.y - 0.55, mid.z + (vis.toWorld.z - mid.z) * 0.35);

    const curveA = new THREE.QuadraticBezierCurve3(
      vis.fromWorld,
      vis.fromWorld.clone().lerp(dropA, 0.5).add(new THREE.Vector3(0, -0.08, 0)),
      dropA
    );
    const curveB = new THREE.QuadraticBezierCurve3(
      vis.toWorld,
      vis.toWorld.clone().lerp(dropB, 0.5).add(new THREE.Vector3(0, -0.08, 0)),
      dropB
    );

    const halfA = new THREE.Mesh(new THREE.TubeGeometry(curveA, 8, 0.015, 5, false), this.ropeMat);
    const halfB = new THREE.Mesh(new THREE.TubeGeometry(curveB, 8, 0.015, 5, false), this.ropeMat);
    halfA.userData.sharedMaterial = true;
    halfB.userData.sharedMaterial = true;
    halfA.raycast = () => {};
    halfB.raycast = () => {};
    vis.group.add(halfA, halfB);
    vis.halfA = halfA;
    vis.halfB = halfB;
  }

  // ---------------------------------------------------------------------------
  // 2. Incoming Wave Preview Trails (Ribbon Dashes + Chevrons, DAY_PHASE)
  // ---------------------------------------------------------------------------

  public updateWavePreviews(plan: WavePlan, grid: TileNode[][], visible: boolean, time: number): void {
    this.waveLayer.visible = visible;
    if (!visible) return;

    const key = `${plan.day}|${plan.groups.map((g) => `${g.spawnTile.x},${g.spawnTile.y}:${Object.keys(g.enemyCounts).join('')}`).join(';')}`;
    if (key !== this.wavePlanKey) {
      this.wavePlanKey = key;
      this.clearGroup(this.waveLayer);
      this.waveRibbonMats = [];
      this.waveRibbonMeta = [];
      this.waveChevrons = [];

      const chevronShape = new THREE.Shape();
      chevronShape.moveTo(0, 0.22);
      chevronShape.lineTo(0.18, -0.08);
      chevronShape.lineTo(0.09, -0.14);
      chevronShape.lineTo(0, 0.02);
      chevronShape.lineTo(-0.09, -0.14);
      chevronShape.lineTo(-0.18, -0.08);
      chevronShape.closePath();

      for (const grp of plan.groups) {
        const spawnW = gridToWorld(grp.spawnTile.x, grp.spawnTile.y);
        const spawnY = this.getTileTopY(grid, grp.spawnTile.x, grp.spawnTile.y);

        // Flat bold red chevron arrowhead on spawn edge tile
        const spawnArrowMat = new THREE.MeshBasicMaterial({
          color: new THREE.Color('#B84A39'),
          transparent: true,
          opacity: 0.92,
          side: THREE.DoubleSide,
          depthWrite: false,
        });
        const chevron = new THREE.Mesh(new THREE.ShapeGeometry(chevronShape), spawnArrowMat);
        const dx = -spawnW.x;
        const dz = -spawnW.z;
        const len = Math.hypot(dx, dz) || 1;
        chevron.position.set(spawnW.x, spawnY + 0.09, spawnW.z);
        chevron.rotation.x = -Math.PI * 0.5;
        chevron.rotation.z = -Math.atan2(dx / len, dz / len) + Math.PI;
        chevron.scale.setScalar(1.35);
        chevron.renderOrder = 11;
        chevron.raycast = () => {};
        this.waveLayer.add(chevron);
        this.waveChevrons.push(chevron);

        // Ground-hugging quad ribbon dashes per enemy kind
        const kinds = Object.keys(grp.previewPaths) as Array<keyof typeof grp.previewPaths>;
        for (const kind of kinds) {
          const path = grp.previewPaths[kind];
          if (!path || path.length < 2) continue;

          const isCrow = kind === 'crow';
          const pts = path.map((p, idx) => {
            const w = gridToWorld(p.x, p.y);
            const t = idx / (path.length - 1);
            const y = isCrow
              ? 0.92 + Math.sin(t * Math.PI) * 0.34
              : this.getTileTopY(grid, p.x, p.y) + 0.065;
            return new THREE.Vector3(w.x, y, w.z);
          });

          const curve = new THREE.CatmullRomCurve3(pts);
          const totalLen = Math.max(0.5, curve.getLength());
          const dashStep = 0.58;
          const dashCount = Math.max(2, Math.floor(totalLen / dashStep));
          const fillHex = isCrow ? '#7D4D8A' : '#B84A39';
          const dashW = isCrow ? 0.09 : 0.12;
          const dashL = isCrow ? 0.28 : 0.32;

          for (let i = 0; i < dashCount; i++) {
            const u = Math.min(0.96, (i + 0.35) / dashCount);
            const pt = curve.getPointAt(u);
            const tan = curve.getTangentAt(u);
            const yaw = Math.atan2(tan.x, tan.z);

            // Crisp cream/ink outline border plate slightly underneath
            const borderMat = new THREE.MeshBasicMaterial({
              color: new THREE.Color('#2B1E16'),
              transparent: true,
              opacity: isCrow ? 0.36 : 0.44,
              side: THREE.DoubleSide,
              depthWrite: false,
            });
            const borderMesh = new THREE.Mesh(
              new THREE.PlaneGeometry(dashW + 0.045, dashL + 0.045),
              borderMat
            );
            borderMesh.position.set(pt.x, pt.y - 0.004, pt.z);
            borderMesh.rotation.order = 'YXZ';
            borderMesh.rotation.y = yaw;
            borderMesh.rotation.x = -Math.PI * 0.5;
            borderMesh.renderOrder = 9;
            borderMesh.raycast = () => {};
            this.waveLayer.add(borderMesh);

            // Main colored ribbon dash (or small chevron arrowhead every 3rd dash / final dash)
            const fillMat = new THREE.MeshBasicMaterial({
              color: new THREE.Color(fillHex),
              transparent: true,
              opacity: isCrow ? 0.68 : 0.86,
              side: THREE.DoubleSide,
              depthWrite: false,
            });
            const isArrow = i === dashCount - 1 || (i > 0 && i % 3 === 0);
            const dashGeo = isArrow
              ? new THREE.ShapeGeometry(chevronShape)
              : new THREE.PlaneGeometry(dashW, dashL);
            const dashMesh = new THREE.Mesh(dashGeo, fillMat);
            dashMesh.position.set(pt.x, pt.y, pt.z);
            dashMesh.rotation.order = 'YXZ';
            dashMesh.rotation.y = yaw;
            dashMesh.rotation.x = -Math.PI * 0.5;
            if (isArrow) {
              dashMesh.scale.setScalar(isCrow ? 0.72 : 0.88);
              borderMesh.visible = false;
            }
            dashMesh.renderOrder = 10;
            dashMesh.raycast = () => {};
            this.waveLayer.add(dashMesh);
            this.waveRibbonMats.push(fillMat);
            this.waveRibbonMeta.push({ mesh: dashMesh, pathT: u, isCrow });
          }
        }
      }
    }

    // Animate traveling pulse along the wave path toward the Hearth
    for (let i = 0; i < this.waveRibbonMeta.length; i++) {
      const meta = this.waveRibbonMeta[i];
      const mat = this.waveRibbonMats[i];
      const wave = 0.5 + 0.5 * Math.sin(time * 4.4 - meta.pathT * 10.5);
      const baseOp = meta.isCrow ? 0.5 : 0.66;
      mat.opacity = baseOp + wave * 0.28;
    }
    for (let i = 0; i < this.waveChevrons.length; i++) {
      const c = this.waveChevrons[i];
      const base = 1.24 + Math.sin(time * 4.2 + i) * 0.14;
      c.scale.setScalar(base);
    }
  }

  // ---------------------------------------------------------------------------
  // 3. Tile Placement Ghost, Radius Ring & Preview Tethers
  // ---------------------------------------------------------------------------

  public updatePlacementPreview(
    pos: GridPos | null,
    cardTileId: CardTileKind | null,
    valid: boolean,
    _willAutoBridge: boolean,
    grid: TileNode[][],
    time: number
  ): void {
    if (!pos || !cardTileId || !isInBounds(pos.x, pos.y)) {
      this.ghostGroup.visible = false;
      this.radiusRingGroup.visible = false;
      this.previewTetherGroup.visible = false;
      this.lastPreviewKey = '';
      return;
    }

    const w = gridToWorld(pos.x, pos.y);
    const y = this.getTileTopY(grid, pos.x, pos.y) + 0.04;
    const colorHex = valid ? PALETTE.validGreen : PALETTE.invalidRed;

    this.ghostGroup.visible = true;
    this.ghostGroup.position.set(w.x, y, w.z);
    const outlineMat = this.ghostOutline.material as THREE.LineBasicMaterial;
    const fillMat = this.ghostFill.material as THREE.MeshBasicMaterial;
    outlineMat.color.set(colorHex);
    fillMat.color.set(colorHex);
    fillMat.opacity = (valid ? 0.24 : 0.28) + Math.sin(time * 6.0) * 0.06;

    const key = `${pos.x},${pos.y}|${cardTileId}|${valid ? 1 : 0}`;
    if (key !== this.lastPreviewKey) {
      this.lastPreviewKey = key;
      this.clearGroup(this.radiusRingGroup);
      this.clearGroup(this.previewTetherGroup);

      // Radius ring for Lantern Post (2.5) or Squirrel Belfry (2.5 range)
      if (cardTileId === 'lantern_post' || cardTileId === 'squirrel_belfry') {
        const radius = cardTileId === 'lantern_post' ? LANTERN_LIGHT_RADIUS : BELFRY_RANGE;
        const pts: THREE.Vector3[] = [];
        const segs = 48;
        for (let i = 0; i <= segs; i++) {
          const a = (i / segs) * Math.PI * 2;
          pts.push(new THREE.Vector3(Math.cos(a) * radius, 0, Math.sin(a) * radius));
        }
        const geo = new THREE.BufferGeometry().setFromPoints(pts);
        const line = new THREE.Line(
          geo,
          new THREE.LineDashedMaterial({
            color: new THREE.Color(valid ? PALETTE.goldHighlight : PALETTE.invalidRed),
            dashSize: 0.22,
            gapSize: 0.14,
            transparent: true,
            opacity: 0.9,
          })
        );
        line.computeLineDistances();
        line.raycast = () => {};
        this.radiusRingGroup.add(line);
      }

      // Preview catenary tether arcs for valid Lantern Post placement
      if (valid && cardTileId === 'lantern_post') {
        const fromW = this.getAnchorWorld(grid, pos);
        for (let gy = 0; gy < GRID_SIZE; gy++) {
          for (let gx = 0; gx < GRID_SIZE; gx++) {
            const tile = grid[gy][gx];
            if (tile.gridPos.x === pos.x && tile.gridPos.y === pos.y) continue;
            const isAnchor =
              tile.tileId === 'hearth' ||
              (tile.tileId === 'lantern_post' && !tile.isSnuffed && tile.isConnectedToHearth);
            if (!isAnchor) continue;
            if (gridDist(pos, tile.gridPos) > TETHER_RANGE + 0.01) continue;

            const toW = this.getAnchorWorld(grid, tile.gridPos);
            const mid = fromW.clone().lerp(toW, 0.5);
            mid.y -= Math.min(0.4, 0.14 + fromW.distanceTo(toW) * 0.1);
            const curve = new THREE.QuadraticBezierCurve3(fromW, mid, toW);
            const geo = new THREE.BufferGeometry().setFromPoints(curve.getPoints(16));
            const arc = new THREE.Line(
              geo,
              new THREE.LineBasicMaterial({
                color: new THREE.Color('#FFE094'),
                transparent: true,
                opacity: 0.9,
              })
            );
            arc.raycast = () => {};
            this.previewTetherGroup.add(arc);
          }
        }
      }
    }

    this.radiusRingGroup.visible = this.radiusRingGroup.children.length > 0;
    this.radiusRingGroup.position.set(w.x, y + 0.06, w.z);
    this.radiusRingGroup.rotation.y = time * 0.2;

    this.previewTetherGroup.visible = this.previewTetherGroup.children.length > 0;
  }

  public updateMoveHover(pos: GridPos | null, visible: boolean, grid: TileNode[][], time: number): void {
    if (!visible || !pos || !isInBounds(pos.x, pos.y)) {
      this.moveHoverRing.visible = false;
      return;
    }
    const w = gridToWorld(pos.x, pos.y);
    const y = this.getTileTopY(grid, pos.x, pos.y) + 0.05;
    this.moveHoverRing.visible = true;
    this.moveHoverRing.position.set(w.x, y, w.z);
    const pulse = 0.94 + Math.sin(time * 5.0) * 0.06;
    this.moveHoverRing.scale.setScalar(pulse);
  }

  // ---------------------------------------------------------------------------
  // 4. Acorn Projectiles & Pooled Dashed Trail Beads
  // ---------------------------------------------------------------------------

  private acquireProjectilePoolEntry(index: number): ProjectilePoolEntry {
    while (this.projectilePool.length <= index) {
      const root = new THREE.Group();
      const acorn = new THREE.Group();
      const body = new THREE.Mesh(this.acornBodyGeo, this.acornBodyMat);
      const cap = new THREE.Mesh(this.acornCapGeo, this.acornCapMat);
      cap.position.y = 0.042;
      body.userData.sharedGeometry = true;
      body.userData.sharedMaterial = true;
      cap.userData.sharedGeometry = true;
      cap.userData.sharedMaterial = true;
      body.raycast = () => {};
      cap.raycast = () => {};
      acorn.add(body, cap);
      root.add(acorn);

      const beads: THREE.Mesh[] = [];
      for (let b = 0; b < ACORN_TRAIL_BEADS; b++) {
        const bead = new THREE.Mesh(this.trailBeadGeo, this.trailBeadMats[b]);
        bead.userData.sharedGeometry = true;
        bead.userData.sharedMaterial = true;
        bead.raycast = () => {};
        root.add(bead);
        beads.push(bead);
      }

      root.visible = false;
      this.projectileLayer.add(root);
      this.projectilePool.push({ root, acorn, beads });
    }
    return this.projectilePool[index];
  }

  public updateProjectiles(projectiles: Projectile[], grid: TileNode[][], _time: number): void {
    let usedCount = 0;

    for (const p of projectiles) {
      // Hide staggered volley acorns before launch so they don't hover behind the squirrel
      if (p.progress < 0) continue;

      const entry = this.acquireProjectilePoolEntry(usedCount++);
      entry.root.visible = true;

      const fromW = gridToWorld(p.from.x, p.from.y);
      const toW = gridToWorld(p.to.x, p.to.y);
      const startY = this.getTileTopY(grid, Math.round(p.from.x), Math.round(p.from.y)) + 0.58;
      const endY = this.getTileTopY(grid, Math.round(p.to.x), Math.round(p.to.y)) + 0.22;

      const t = Math.max(0, Math.min(1, p.progress));
      const px = fromW.x + (toW.x - fromW.x) * t;
      const pz = fromW.z + (toW.z - fromW.z) * t;
      const py = startY + (endY - startY) * t + Math.sin(t * Math.PI) * p.arcHeight;

      entry.acorn.position.set(px, py, pz);
      entry.acorn.rotation.x = t * Math.PI * 3.5;
      entry.acorn.scale.setScalar(p.kind === 'volley_acorn' ? 1.15 : 0.95);

      // 6 fading cream dotted beads along the arc
      for (let b = 0; b < ACORN_TRAIL_BEADS; b++) {
        const bead = entry.beads[b];
        const bt = t - (b + 1) * 0.055;
        if (bt <= 0.01) {
          bead.visible = false;
          continue;
        }
        bead.visible = true;
        const bx = fromW.x + (toW.x - fromW.x) * bt;
        const bz = fromW.z + (toW.z - fromW.z) * bt;
        const by = startY + (endY - startY) * bt + Math.sin(bt * Math.PI) * p.arcHeight;
        bead.position.set(bx, by, bz);
        bead.scale.setScalar(Math.max(0.25, 1.05 - b * 0.14));
      }
    }

    for (let i = usedCount; i < this.projectilePool.length; i++) {
      this.projectilePool[i].root.visible = false;
    }
  }

  // ---------------------------------------------------------------------------
  // 5. Continuous Smoke, Fireflies & Burst Updates
  // ---------------------------------------------------------------------------

  public update(
    realDt: number,
    _simDt: number,
    time: number,
    nightFactor: number,
    hearthSmokeAnchor: THREE.Vector3 | null,
    lights: LightSource[]
  ): void {
    // 1. Hearth chimney smoke puffs
    if (hearthSmokeAnchor) {
      this.smokeSpawnAccum += realDt;
      if (this.smokeSpawnAccum >= 0.42 && this.smokePuffs.length < MAX_SMOKE) {
        this.smokeSpawnAccum = 0;
        const mat = new THREE.MeshBasicMaterial({
          color: new THREE.Color(nightFactor > 0.5 ? '#B8B0C2' : '#EFE7D8'),
          transparent: true,
          opacity: 0.42,
          depthWrite: false,
        });
        const puff = new THREE.Mesh(this.smokeGeo, mat);
        puff.position.copy(hearthSmokeAnchor);
        puff.userData.sharedGeometry = true;
        puff.raycast = () => {};
        this.ambientLayer.add(puff);
        this.smokePuffs.push({
          mesh: puff,
          age: 0,
          life: 2.6 + Math.random() * 0.7,
          driftX: 0.14 + Math.random() * 0.12,
          driftZ: -0.06 + (Math.random() - 0.5) * 0.12,
        });
      }
    }

    for (let i = this.smokePuffs.length - 1; i >= 0; i--) {
      const s = this.smokePuffs[i];
      s.age += realDt;
      if (s.age >= s.life) {
        this.ambientLayer.remove(s.mesh);
        (s.mesh.material as THREE.Material).dispose();
        this.smokePuffs.splice(i, 1);
        continue;
      }
      const p = s.age / s.life;
      s.mesh.position.y += realDt * 0.46;
      s.mesh.position.x += realDt * s.driftX;
      s.mesh.position.z += realDt * s.driftZ;
      s.mesh.scale.setScalar(0.65 + p * 1.65);
      (s.mesh.material as THREE.MeshBasicMaterial).opacity = 0.42 * (1 - p);
    }

    // 1b. Gentle rising golden Hearth embers (more vivid at night)
    if (hearthSmokeAnchor) {
      this.emberSpawnAccum += realDt;
      const spawnInterval = 0.28 - nightFactor * 0.1;
      if (this.emberSpawnAccum >= spawnInterval && this.embers.length < MAX_EMBERS) {
        this.emberSpawnAccum = 0;
        const ember = new THREE.Mesh(this.emberGeo, this.emberMat);
        ember.position.set(
          hearthSmokeAnchor.x + (Math.random() - 0.5) * 0.14,
          hearthSmokeAnchor.y - 0.04,
          hearthSmokeAnchor.z + (Math.random() - 0.5) * 0.14
        );
        ember.userData.sharedGeometry = true;
        ember.userData.sharedMaterial = true;
        ember.raycast = () => {};
        this.ambientLayer.add(ember);
        this.embers.push({
          mesh: ember,
          age: 0,
          life: 1.8 + Math.random() * 1.1,
          driftX: 0.08 + (Math.random() - 0.35) * 0.16,
          driftZ: -0.04 + (Math.random() - 0.5) * 0.14,
          phase: Math.random() * Math.PI * 2,
        });
      }
    }
    this.emberMat.opacity = 0.42 + nightFactor * 0.52;
    for (let i = this.embers.length - 1; i >= 0; i--) {
      const e = this.embers[i];
      e.age += realDt;
      if (e.age >= e.life) {
        this.ambientLayer.remove(e.mesh);
        this.embers.splice(i, 1);
        continue;
      }
      const p = e.age / e.life;
      e.mesh.position.y += realDt * (0.58 + Math.sin(time * 3 + e.phase) * 0.08);
      e.mesh.position.x += realDt * (e.driftX + Math.sin(time * 4.5 + e.phase) * 0.12);
      e.mesh.position.z += realDt * e.driftZ;
      const sc = (1 - p) * (0.75 + nightFactor * 0.45);
      e.mesh.scale.setScalar(Math.max(0.05, sc));
    }

    // 2. Drifting fireflies inside active lights at night
    this.fireflyMat.opacity = Math.max(0, (nightFactor - 0.15) * 0.92);
    const showFlies = nightFactor > 0.18 && lights.length > 0;
    for (let i = 0; i < this.fireflies.length; i++) {
      const f = this.fireflies[i];
      if (!showFlies) {
        f.mesh.visible = false;
        continue;
      }
      const src = lights[f.sourceIdx % lights.length];
      if (src.radius <= 0.2 || src.intensity <= 0.1) {
        f.mesh.visible = false;
        continue;
      }
      f.mesh.visible = true;
      const ang = time * f.speed + f.phase;
      f.mesh.position.set(
        src.x + Math.cos(ang) * f.orbitR,
        f.baseY + Math.sin(time * 1.9 + f.phase) * 0.18,
        src.z + Math.sin(ang * 0.85) * f.orbitR
      );
      const blink = 0.6 + Math.sin(time * 5.2 + f.phase * 2) * 0.4;
      f.mesh.scale.setScalar(blink);
    }

    // 3. Burst particles (shared material per color — do not dispose on expiry)
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.age += realDt;
      if (p.age >= p.life) {
        this.particleLayer.remove(p.mesh);
        this.particles.splice(i, 1);
        continue;
      }
      const t = p.age / p.life;
      p.vel.y -= p.gravity * realDt;
      p.mesh.position.addScaledVector(p.vel, realDt);
      p.mesh.rotation.x += realDt * 4;
      p.mesh.rotation.y += realDt * 5;
      p.mesh.scale.setScalar(p.startScale + (p.endScale - p.startScale) * t);
    }

    // 4. Expanding ring effects
    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i];
      r.age += realDt;
      if (r.age >= r.life) {
        this.particleLayer.remove(r.mesh);
        r.mesh.geometry.dispose();
        (r.mesh.material as THREE.Material).dispose();
        this.rings.splice(i, 1);
        continue;
      }
      const t = r.age / r.life;
      const ease = 1 - Math.pow(1 - t, 3);
      r.mesh.scale.setScalar(r.startScale + (r.endScale - r.startScale) * ease);
      (r.mesh.material as THREE.MeshBasicMaterial).opacity = 0.85 * (1 - t);
    }

    // 5. Floating canvas-sprite text
    for (let i = this.floatingTexts.length - 1; i >= 0; i--) {
      const ft = this.floatingTexts[i];
      ft.age += realDt;
      if (ft.age >= ft.life) {
        this.textLayer.remove(ft.sprite);
        ft.texture.dispose();
        (ft.sprite.material as THREE.Material).dispose();
        this.floatingTexts.splice(i, 1);
        continue;
      }
      const t = ft.age / ft.life;
      ft.sprite.position.y += ft.velY * realDt;
      (ft.sprite.material as THREE.SpriteMaterial).opacity = t < 0.65 ? 1 : (1 - t) / 0.35;
    }
  }

  // ---------------------------------------------------------------------------
  // One-shot VFX bursts
  // ---------------------------------------------------------------------------

  public spawnBloomRing(gridPos: GridPos, radius: number, color = PALETTE.amberGlow): void {
    const w = gridToWorld(gridPos.x, gridPos.y);
    const geo = new THREE.RingGeometry(0.75, 1.0, 32);
    geo.rotateX(-Math.PI * 0.5);
    const mat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(color),
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(w.x, 0.22, w.z);
    mesh.raycast = () => {};
    this.particleLayer.add(mesh);
    this.rings.push({ mesh, age: 0, life: 0.65, startScale: 0.25, endScale: Math.max(1.0, radius) });
  }

  public spawnSplashRing(gridPos: GridPos): void {
    this.spawnBloomRing(gridPos, 1.05, '#BFE6EB');
    const w = gridToWorld(gridPos.x, gridPos.y);
    this.spawnHitSparks({ x: w.x, y: 0.2, z: w.z }, '#E6F8FA', 8);
  }

  public spawnRelightBurst(gridPos: GridPos): void {
    this.spawnBloomRing(gridPos, 2.4, '#FFB85C');
    const w = gridToWorld(gridPos.x, gridPos.y);
    this.spawnHitSparks({ x: w.x, y: 0.65, z: w.z }, '#FFF1C9', 14);
  }

  public spawnSnapSparks(from: GridPos, to: GridPos): void {
    const fw = gridToWorld(from.x, from.y);
    const tw = gridToWorld(to.x, to.y);
    this.spawnHitSparks({ x: (fw.x + tw.x) * 0.5, y: 0.85, z: (fw.z + tw.z) * 0.5 }, '#FF9838', 12);
  }

  public spawnDustPuff(pos: { x: number; y?: number; z: number }): void {
    this.spawnHitSparks({ x: pos.x, y: pos.y ?? 0.2, z: pos.z }, '#D2BC96', 6);
  }

  private getSparkMaterial(color: string): THREE.MeshBasicMaterial {
    let mat = this.sparkMatCache.get(color);
    if (!mat) {
      mat = new THREE.MeshBasicMaterial({
        color: new THREE.Color(color),
        transparent: true,
        opacity: 0.9,
        depthWrite: false,
      });
      mat.userData.sharedMaterial = true;
      this.sparkMatCache.set(color, mat);
    }
    return mat;
  }

  public spawnHitSparks(pos: { x: number; y: number; z: number }, color = '#FFE6A8', count = 7): void {
    const mat = this.getSparkMaterial(color);
    for (let i = 0; i < count; i++) {
      if (this.particles.length >= MAX_SPARKS) {
        const oldest = this.particles.shift();
        if (oldest) this.particleLayer.remove(oldest.mesh);
      }
      const mesh = new THREE.Mesh(this.sparkGeo, mat);
      mesh.position.set(pos.x, pos.y, pos.z);
      mesh.userData.sharedGeometry = true;
      mesh.userData.sharedMaterial = true;
      mesh.raycast = () => {};
      const angle = Math.random() * Math.PI * 2;
      const spd = 0.8 + Math.random() * 1.9;
      this.particleLayer.add(mesh);
      this.particles.push({
        mesh,
        vel: new THREE.Vector3(Math.cos(angle) * spd, 1.3 + Math.random() * 1.8, Math.sin(angle) * spd),
        age: 0,
        life: 0.36 + Math.random() * 0.24,
        gravity: 5.5,
        startScale: 1.0,
        endScale: 0.15,
      });
    }
  }

  public spawnFloatingText(pos: { x: number; y: number; z: number }, text: string, color = '#FFF1C9'): void {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 64;
    const ctx = canvas.getContext('2d')!;
    ctx.clearRect(0, 0, 256, 64);
    ctx.font = 'bold 34px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 7;
    ctx.strokeStyle = '#2B1E16';
    ctx.strokeText(text, 128, 32);
    ctx.fillStyle = color;
    ctx.fillText(text, 128, 32);

    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.NoColorSpace;
    texture.minFilter = THREE.LinearFilter;
    const mat = new THREE.SpriteMaterial({
      map: texture,
      transparent: true,
      depthTest: false,
      depthWrite: false,
    });
    const sprite = new THREE.Sprite(mat);
    sprite.position.set(pos.x, pos.y, pos.z);
    sprite.scale.set(1.65, 0.42, 1);
    sprite.renderOrder = 40;
    sprite.raycast = () => {};
    this.textLayer.add(sprite);

    this.floatingTexts.push({
      sprite,
      texture,
      age: 0,
      life: 1.1,
      velY: 0.85,
    });
  }

  // ---------------------------------------------------------------------------
  // Cleanup
  // ---------------------------------------------------------------------------

  private clearGroup(g: THREE.Group): void {
    while (g.children.length > 0) {
      const child = g.children[0];
      g.remove(child);
      disposeObject3D(child);
    }
  }

  public dispose(): void {
    for (const vis of this.tethers.values()) {
      this.disposeTetherVisual(vis);
    }
    this.tethers.clear();
    this.clearGroup(this.tetherLayer);
    this.clearGroup(this.previewLayer);
    this.clearGroup(this.waveLayer);
    this.clearGroup(this.projectileLayer);
    this.clearGroup(this.particleLayer);
    this.clearGroup(this.ambientLayer);
    this.clearGroup(this.textLayer);
    this.projectilePool = [];
    this.particles = [];
    this.rings = [];
    this.floatingTexts = [];
    this.smokePuffs = [];
    this.embers = [];
    this.fireflies = [];
    this.waveRibbonMats = [];
    this.waveRibbonMeta = [];
    this.waveChevrons = [];

    for (const mat of this.sparkMatCache.values()) {
      mat.dispose();
    }
    this.sparkMatCache.clear();
    for (const mat of this.trailBeadMats) {
      mat.dispose();
    }
    this.trailBeadMats = [];

    this.sparkGeo.dispose();
    this.smokeGeo.dispose();
    this.emberGeo.dispose();
    this.fireflyGeo.dispose();
    this.acornBodyGeo.dispose();
    this.acornCapGeo.dispose();
    this.trailBeadGeo.dispose();
    this.acornBodyMat.dispose();
    this.acornCapMat.dispose();
    this.emberMat.dispose();
    this.ropeMat.dispose();
    this.fireflyMat.dispose();
  }
}
