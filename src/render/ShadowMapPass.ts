import * as THREE from 'three';

/**
 * Dedicated orthographic directional Shadow Depth Map pass.
 *
 * Uses a clean DepthTexture + override MeshDepthMaterial so every custom
 * ShaderMaterial in Hearthlight (tiles, cottages, landmarks, trees, bridges,
 * squads, enemies) automatically casts and receives soft PCF contact shadows
 * with zero dependency on Three.js internal shader chunks.
 */

export class ShadowMapPass {
  public renderTarget: THREE.WebGLRenderTarget;
  public depthTexture: THREE.DepthTexture;
  public readonly lightCamera: THREE.OrthographicCamera;
  public readonly shadowMatrix = new THREE.Matrix4();
  public resolution: number;

  private depthOverrideMat: THREE.MeshBasicMaterial;
  private biasMatrix = new THREE.Matrix4().set(
    0.5, 0.0, 0.0, 0.5,
    0.0, 0.5, 0.0, 0.5,
    0.0, 0.0, 0.5, 0.5,
    0.0, 0.0, 0.0, 1.0
  );
  private tempTarget = new THREE.Vector3(0, 0.0, 0.25);
  private prevVis: boolean[] = [];
  private hiddenOutlines: THREE.Object3D[] = [];
  private staticHiddenCache: THREE.Object3D[] = [];
  private staticCacheValid = false;
  private lastLightDir = new THREE.Vector3(99, 99, 99);
  private hasRenderedOnce = false;
  private lastDynamicActive = false;

  constructor(isMobile: boolean) {
    this.resolution = isMobile ? 1024 : 2048;

    this.depthTexture = this.createDepthTexture(this.resolution);
    this.renderTarget = this.createRenderTarget(this.resolution, this.depthTexture);

    // Tight frustum framing the playable island & outer diorama trees cleanly
    const half = 13.2;
    this.lightCamera = new THREE.OrthographicCamera(-half, half, half, -half, 1.0, 52.0);

    // Simple opaque material for depth-only rendering (GPU skips color work nicely)
    this.depthOverrideMat = new THREE.MeshBasicMaterial({
      colorWrite: false,
      side: THREE.FrontSide,
    });
  }

  private createDepthTexture(res: number): THREE.DepthTexture {
    const tex = new THREE.DepthTexture(res, res);
    tex.type = THREE.UnsignedIntType;
    tex.format = THREE.DepthFormat;
    tex.minFilter = THREE.NearestFilter;
    tex.magFilter = THREE.NearestFilter;
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    return tex;
  }

  private createRenderTarget(res: number, depthTexture: THREE.DepthTexture): THREE.WebGLRenderTarget {
    return new THREE.WebGLRenderTarget(res, res, {
      minFilter: THREE.NearestFilter,
      magFilter: THREE.NearestFilter,
      format: THREE.RGBAFormat,
      depthBuffer: true,
      depthTexture,
    });
  }

  /** Dynamically adjust shadow map resolution (e.g. 2048 -> 1024 on slower GPUs). */
  public setResolution(res: number): void {
    const next = Math.max(512, Math.floor(res));
    if (next === this.resolution) return;
    this.resolution = next;
    this.depthTexture.dispose();
    this.renderTarget.dispose();
    this.depthTexture = this.createDepthTexture(next);
    this.renderTarget = this.createRenderTarget(next, this.depthTexture);
    this.hasRenderedOnce = false;
  }

  /** Call when static world geometry (base or tiles) is rebuilt or modified. */
  public invalidateCache(): void {
    this.staticCacheValid = false;
    this.hasRenderedOnce = false;
  }

  private isNonShadowCaster(obj: THREE.Object3D): boolean {
    if (
      obj.name === 'ink_outline' ||
      obj.name === 'ink_edges' ||
      obj.userData?.isHitBox ||
      obj.userData?.noShadowCaster ||
      obj instanceof THREE.Sprite
    ) {
      return true;
    }
    if (obj instanceof THREE.Mesh) {
      const mat = obj.material as THREE.Material & {
        transparent?: boolean;
        uniforms?: { uIsWater?: { value: number } };
      };
      if (mat?.transparent || (mat?.uniforms?.uIsWater && mat.uniforms.uIsWater.value > 0.5)) {
        return true;
      }
    }
    return false;
  }

  public render(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    lightDir: THREE.Vector3,
    hiddenObjects: THREE.Object3D[],
    dynamicSubtrees?: THREE.Object3D[],
    dynamicActive = true,
    forceRender = false
  ): boolean {
    const lightMoved = this.lastLightDir.distanceToSquared(lightDir) > 1e-5;
    if (
      !forceRender &&
      this.hasRenderedOnce &&
      this.staticCacheValid &&
      !lightMoved &&
      !dynamicActive &&
      !this.lastDynamicActive
    ) {
      return false;
    }
    this.lastLightDir.copy(lightDir);
    this.lastDynamicActive = dynamicActive;
    this.hasRenderedOnce = true;
    const dist = 24.0;
    this.lightCamera.position.set(
      this.tempTarget.x + lightDir.x * dist,
      this.tempTarget.y + lightDir.y * dist,
      this.tempTarget.z + lightDir.z * dist
    );
    this.lightCamera.lookAt(this.tempTarget);
    this.lightCamera.updateMatrixWorld();
    this.lightCamera.updateProjectionMatrix();

    // Update shadow transform matrix: worldPos -> [0,1] shadow UV + depth
    this.shadowMatrix.copy(this.biasMatrix);
    this.shadowMatrix.multiply(this.lightCamera.projectionMatrix);
    this.shadowMatrix.multiply(this.lightCamera.matrixWorldInverse);

    // Temporarily hide effects layer (ribbons, fireflies, smoke, preview rings)
    // and any inverted-hull ink outlines so only solid 3D geometry casts shadows
    const prevVis = this.prevVis;
    prevVis.length = hiddenObjects.length;
    for (let i = 0; i < hiddenObjects.length; i++) {
      prevVis[i] = hiddenObjects[i].visible;
      hiddenObjects[i].visible = false;
    }

    const hiddenOutlines = this.hiddenOutlines;
    hiddenOutlines.length = 0;

    if (dynamicSubtrees) {
      // Fast path: cache static non-shadow-casters and only traverse dynamic unit layer
      if (!this.staticCacheValid) {
        this.staticHiddenCache.length = 0;
        const dynamicSet = new Set(dynamicSubtrees);
        const walkStatic = (node: THREE.Object3D): void => {
          if (dynamicSet.has(node) || hiddenObjects.includes(node)) return;
          if (this.isNonShadowCaster(node)) {
            this.staticHiddenCache.push(node);
            return;
          }
          const children = node.children;
          for (let i = 0; i < children.length; i++) {
            walkStatic(children[i]);
          }
        };
        walkStatic(scene);
        this.staticCacheValid = true;
      }

      const staticCache = this.staticHiddenCache;
      for (let i = 0; i < staticCache.length; i++) {
        const obj = staticCache[i];
        if (obj.visible) {
          obj.visible = false;
          hiddenOutlines.push(obj);
        }
      }
      for (let s = 0; s < dynamicSubtrees.length; s++) {
        dynamicSubtrees[s].traverse((obj) => {
          if (obj.visible && this.isNonShadowCaster(obj)) {
            obj.visible = false;
            hiddenOutlines.push(obj);
          }
        });
      }
    } else {
      scene.traverse((obj) => {
        if (obj.visible && this.isNonShadowCaster(obj)) {
          obj.visible = false;
          hiddenOutlines.push(obj);
        }
      });
    }

    const prevOverride = scene.overrideMaterial;
    const prevTarget = renderer.getRenderTarget();
    const prevAutoClear = renderer.autoClear;

    scene.overrideMaterial = this.depthOverrideMat;
    renderer.autoClear = true;
    renderer.setRenderTarget(this.renderTarget);
    renderer.clear(true, true, false);
    renderer.render(scene, this.lightCamera);

    // Restore scene & renderer state cleanly
    scene.overrideMaterial = prevOverride;
    renderer.autoClear = prevAutoClear;
    renderer.setRenderTarget(prevTarget);

    for (let i = 0; i < hiddenObjects.length; i++) {
      hiddenObjects[i].visible = prevVis[i];
    }
    for (let i = 0; i < hiddenOutlines.length; i++) {
      hiddenOutlines[i].visible = true;
    }
    hiddenOutlines.length = 0;
    return true;
  }

  public dispose(): void {
    this.depthTexture.dispose();
    this.renderTarget.dispose();
    this.depthOverrideMat.dispose();
  }
}
