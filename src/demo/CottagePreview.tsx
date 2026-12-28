import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

type RenderStyle = 'watercolor' | 'clay';

/**
 * Generates a tileable cold-press watercolor paper grain texture.
 */
function createPaperGrainTexture(): THREE.DataTexture {
  const size = 256;
  const data = new Uint8Array(size * size * 4);
  let seed = 8821;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4;
      const tooth = rand() * 0.55;
      const wave1 = Math.sin(x * 0.31 + Math.sin(y * 0.17) * 2.1) * 0.18 + 0.18;
      const wave2 = Math.cos(y * 0.27 + Math.sin(x * 0.23) * 1.9) * 0.12 + 0.12;
      const v = Math.round((0.72 + (tooth + wave1 + wave2) * 0.28) * 255);
      data[i] = Math.min(255, v);
      data[i + 1] = Math.min(255, Math.round(v * 0.985));
      data[i + 2] = Math.min(255, Math.round(v * 0.95));
      data[i + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}

interface SharedWatercolorUniforms {
  uLightDir: { value: THREE.Vector3 };
  uNight: { value: number };
  uDusk: { value: number };
  uTime: { value: number };
  uInkColor: { value: THREE.Color };
  uResolution: { value: THREE.Vector2 };
  uPaperTex: { value: THREE.Texture };
  uLanternPos: { value: THREE.Vector3 };
  uWinLeftPos: { value: THREE.Vector3 };
  uWinRightPos: { value: THREE.Vector3 };
  uLightGlow: { value: number };
}

/**
 * Custom hand-painted Watercolor & Sepia Dip-Pen Ink shader:
 * - Soft multi-wash pigment shading (not harsh anime cel bands!)
 * - Wet-edge pigment pooling right at the shadow terminator
 * - Warm golden sunlit highlights -> cool lavender-indigo shadows
 * - Procedural pigment granulation & blotchy wash variation in world space
 * - Screen-space cold-press paper grain tooth
 * - Flickering amber candle spill from cottage windows & porch lantern
 */
function createWatercolorMaterial(
  baseColor: THREE.Color,
  shared: SharedWatercolorUniforms,
  opts: { isEmissive?: boolean; isLantern?: boolean } = {}
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uBaseColor: { value: baseColor.clone() },
      uLightDir: shared.uLightDir,
      uNight: shared.uNight,
      uDusk: shared.uDusk,
      uTime: shared.uTime,
      uInkColor: shared.uInkColor,
      uResolution: shared.uResolution,
      uPaperTex: shared.uPaperTex,
      uLanternPos: shared.uLanternPos,
      uWinLeftPos: shared.uWinLeftPos,
      uWinRightPos: shared.uWinRightPos,
      uLightGlow: shared.uLightGlow,
      uIsEmissive: { value: opts.isEmissive ? 1.0 : 0.0 },
      uIsLantern: { value: opts.isLantern ? 1.0 : 0.0 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vNormalW;
      varying vec3 vWorldPos;
      varying vec3 vViewDir;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        vNormalW = normalize(mat3(modelMatrix) * normal);
        vViewDir = normalize(cameraPosition - wp.xyz);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uBaseColor;
      uniform vec3 uLightDir;
      uniform float uNight;
      uniform float uDusk;
      uniform float uTime;
      uniform vec3 uInkColor;
      uniform vec2 uResolution;
      uniform sampler2D uPaperTex;
      uniform vec3 uLanternPos;
      uniform vec3 uWinLeftPos;
      uniform vec3 uWinRightPos;
      uniform float uLightGlow;
      uniform float uIsEmissive;
      uniform float uIsLantern;

      varying vec3 vNormalW;
      varying vec3 vWorldPos;
      varying vec3 vViewDir;

      float hash31(vec3 p) {
        p = fract(p * 0.1031);
        p += dot(p, p.yzx + 33.33);
        return fract((p.x + p.y) * p.z);
      }
      float noise3(vec3 p) {
        vec3 i = floor(p);
        vec3 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(mix(hash31(i), hash31(i + vec3(1,0,0)), f.x),
              mix(hash31(i + vec3(0,1,0)), hash31(i + vec3(1,1,0)), f.x), f.y),
          mix(mix(hash31(i + vec3(0,0,1)), hash31(i + vec3(1,0,1)), f.x),
              mix(hash31(i + vec3(0,1,1)), hash31(i + vec3(1,1,1)), f.x), f.y),
          f.z
        );
      }

      void main() {
        vec3 n = normalize(vNormalW);
        vec3 v = normalize(vViewDir);
        vec2 screenUv = gl_FragCoord.xy / max(vec2(1.0), uResolution);
        vec3 paper = texture2D(uPaperTex, screenUv * vec2(uResolution.x / 260.0, uResolution.y / 260.0)).rgb;

        if (uIsEmissive > 0.5) {
          float flick = 0.94 + 0.06 * sin(uTime * 10.5) * cos(uTime * 6.3);
          vec3 glowCol = mix(vec3(1.0, 0.88, 0.58), vec3(1.0, 0.72, 0.28), uNight * 0.7 + uDusk * 0.4);
          float boost = (0.95 + uNight * 0.8 + uDusk * 0.35 + uIsLantern * 0.35) * flick;
          gl_FragColor = vec4(glowCol * boost * mix(vec3(1.0), paper, 0.12), 1.0);
          return;
        }

        // World-space watercolor wash mottling & granulation
        float wash = noise3(vWorldPos * 3.8);
        float gran = noise3(vWorldPos * 14.5 + 4.1);
        float pigmentShift = (wash - 0.5) * 0.18 + (gran - 0.5) * 0.08;

        // Slightly deepen pigment saturation like matte gouache/watercolor on paper
        vec3 base = uBaseColor * (1.0 + pigmentShift);

        // Soft wrap Lambert light perturbed subtly by brush wash
        float ndl = dot(n, normalize(uLightDir)) + (wash - 0.5) * 0.10;
        float lit1 = smoothstep(-0.18, 0.28, ndl);
        float lit2 = smoothstep(0.22, 0.74, ndl);
        float shade = mix(0.0, 0.55, lit1) + mix(0.0, 0.45, lit2);

        // Signature wet-edge pooling band right along the drying terminator!
        float wetEdge = exp(-pow((ndl - 0.06) / 0.16, 2.0)) * 0.16;

        // Painterly shadow & highlight color temperature (never muddy grey!)
        vec3 dayShadowTint   = vec3(0.56, 0.59, 0.68); // soft dusty slate-lavender
        vec3 dayHighTint     = vec3(1.06, 0.99, 0.87); // warm golden parchment sun
        vec3 duskShadowTint  = vec3(0.42, 0.36, 0.52);
        vec3 duskHighTint    = vec3(1.12, 0.78, 0.54);
        vec3 nightShadowTint = vec3(0.18, 0.23, 0.38);
        vec3 nightHighTint   = vec3(0.46, 0.54, 0.78);

        vec3 shTint = mix(dayShadowTint, duskShadowTint, uDusk * 0.85);
        shTint = mix(shTint, nightShadowTint, uNight);
        vec3 hiTint = mix(dayHighTint, duskHighTint, uDusk * 0.85);
        hiTint = mix(hiTint, nightHighTint, uNight);

        vec3 col = base * mix(shTint, hiTint, shade);

        // Darken softly along wet-edge terminator
        col *= (1.0 - wetEdge);

        // Soft warm gouache bounce from the porch lantern & cottage windows!
        float flick = 0.92 + 0.08 * sin(uTime * 11.2) * cos(uTime * 6.8);
        float dLantern = length(vWorldPos - uLanternPos);
        float dWinL = length(vWorldPos - uWinLeftPos);
        float dWinR = length(vWorldPos - uWinRightPos);
        float candlePool =
          exp(-dLantern * dLantern * 1.45) * 1.35 +
          exp(-dWinL * dWinL * 2.1) * 0.92 +
          exp(-dWinR * dWinR * 2.1) * 0.85;
        col += base * vec3(1.15, 0.68, 0.25) * candlePool * uLightGlow * flick;

        // Subtle upward facing paper highlight lift (keeps roof/sills readable from far away!)
        float topLift = smoothstep(0.4, 0.95, n.y) * (0.09 - uNight * 0.04);
        col = mix(col, col + vec3(0.96, 0.91, 0.78) * topLift, 1.0);

        // Gentle sepia ink Fresnel edge darkening (hand-drawn rim cue)
        float fres = pow(1.0 - clamp(dot(n, v), 0.0, 1.0), 3.4);
        col = mix(col, uInkColor * (1.0 - uNight * 0.35), fres * 0.34);

        // Cold-press watercolor paper tooth bound across the whole painting
        col *= mix(vec3(1.0), paper, 0.52);

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
}

function createInkOutlineMaterial(shared: SharedWatercolorUniforms, thickness = 0.011): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide,
    uniforms: {
      uInkColor: shared.uInkColor,
      uThickness: { value: thickness },
      uNight: shared.uNight,
    },
    vertexShader: /* glsl */ `
      uniform float uThickness;
      void main() {
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        // Scale outline subtly with distance so sepia ink stays crisp at game zoom!
        float distScale = clamp(-mvPos.z / 5.2, 0.55, 1.85);
        vec3 extruded = position + normalize(normal) * (uThickness * distScale);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(extruded, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uInkColor;
      uniform float uNight;
      void main() {
        vec3 ink = mix(uInkColor, vec3(0.08, 0.09, 0.14), uNight * 0.55);
        gl_FragColor = vec4(ink, 1.0);
      }
    `,
  });
}

export function CottagePreview() {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const [tod, setTod] = useState(0.18); // Start on warm sunlit watercolor day!
  const [style, setStyle] = useState<RenderStyle>('watercolor');
  const [viewMode, setViewMode] = useState<'game' | 'close'>('game');

  const todRef = useRef(tod);
  const styleRef = useRef(style);
  const viewReqRef = useRef<'game' | 'close' | null>(null);
  todRef.current = tod;
  styleRef.current = style;

  const setView = (mode: 'game' | 'close') => {
    setViewMode(mode);
    viewReqRef.current = mode;
  };

  useEffect(() => {
    const el = hostRef.current;
    if (!el) return;

    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.NoToneMapping;
    renderer.setSize(el.clientWidth || 1, el.clientHeight || 1, false);
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    el.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#F2EADF');

    const camera = new THREE.PerspectiveCamera(26, (el.clientWidth || 1) / (el.clientHeight || 1), 0.2, 80);
    // Real Hearthlight diorama viewing distance!
    const GAME_POS = new THREE.Vector3(6.2, 5.2, 6.8);
    const CLOSE_POS = new THREE.Vector3(2.8, 2.25, 3.15);
    camera.position.copy(GAME_POS);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(0, 0.55, 0);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.minDistance = 2.6;
    controls.maxDistance = 15.0;
    controls.maxPolarAngle = Math.PI * 0.46;
    controls.update();

    const paperTex = createPaperGrainTexture();
    const shared: SharedWatercolorUniforms = {
      uLightDir: { value: new THREE.Vector3(0.58, 0.72, 0.42).normalize() },
      uNight: { value: 0 },
      uDusk: { value: 0 },
      uTime: { value: 0 },
      uInkColor: { value: new THREE.Color('#3B2D24') },
      uResolution: { value: new THREE.Vector2(el.clientWidth || 1, el.clientHeight || 1) },
      uPaperTex: { value: paperTex },
      uLanternPos: { value: new THREE.Vector3(0.24, 0.56, 0.65) },
      uWinLeftPos: { value: new THREE.Vector3(-0.36, 0.52, 0.55) },
      uWinRightPos: { value: new THREE.Vector3(0.36, 0.52, 0.55) },
      uLightGlow: { value: 0.15 },
    };

    const outlineMeshes: THREE.Mesh[] = [];
    const wcPairs: { mesh: THREE.Mesh; wcMat: THREE.Material; clayMat: THREE.Material }[] = [];
    const outlineMat = createInkOutlineMaterial(shared, 0.011);

    // Meadow island base disc (so we judge the cottage at true Hearthlight board scale!)
    const lawnGeo = new THREE.CylinderGeometry(2.4, 2.65, 0.24, 48);
    const lawnClayMat = new THREE.MeshStandardMaterial({ color: '#6E8248', roughness: 0.96, metalness: 0 });
    const lawnWcMat = createWatercolorMaterial(new THREE.Color('#8BA060'), shared);
    const lawn = new THREE.Mesh(lawnGeo, lawnWcMat);
    lawn.position.y = -0.12;
    lawn.receiveShadow = true;
    scene.add(lawn);
    wcPairs.push({ mesh: lawn, wcMat: lawnWcMat, clayMat: lawnClayMat });

    // Soft cast ground shadow receiver plane (so watercolor cottage casts a real translucent sepia shadow!)
    const shadowPlane = new THREE.Mesh(
      new THREE.CircleGeometry(2.42, 48),
      new THREE.ShadowMaterial({ color: '#3A3A52', opacity: 0.28 })
    );
    shadowPlane.rotation.x = -Math.PI / 2;
    shadowPlane.position.y = 0.004;
    shadowPlane.receiveShadow = true;
    scene.add(shadowPlane);

    const plinth = new THREE.Mesh(
      new THREE.CylinderGeometry(2.68, 2.75, 0.18, 48),
      createWatercolorMaterial(new THREE.Color('#5A4637'), shared)
    );
    plinth.position.y = -0.32;
    scene.add(plinth);

    // Lights (used for Clay mode AND real directional ShadowMaterial on Watercolor mode!)
    const hemi = new THREE.HemisphereLight('#FFF6E6', '#4D5C3B', 0.9);
    scene.add(hemi);
    const sun = new THREE.DirectionalLight('#FFEED0', 2.4);
    sun.position.set(5.5, 7.2, 4.2);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.near = 1;
    sun.shadow.camera.far = 20;
    const sc = 3.2;
    sun.shadow.camera.left = -sc;
    sun.shadow.camera.right = sc;
    sun.shadow.camera.top = sc;
    sun.shadow.camera.bottom = -sc;
    sun.shadow.bias = -0.0005;
    sun.shadow.normalBias = 0.025;
    scene.add(sun);

    const porchLight = new THREE.PointLight('#FFB04E', 2.8, 4.5, 2.0);
    porchLight.position.set(0.24, 0.56, 0.72);
    scene.add(porchLight);

    const winLeftLight = new THREE.PointLight('#FFA540', 1.8, 3.5, 2.0);
    winLeftLight.position.set(-0.36, 0.52, 0.62);
    scene.add(winLeftLight);

    const winRightLight = new THREE.PointLight('#FFA540', 1.5, 3.5, 2.0);
    winRightLight.position.set(0.36, 0.52, 0.62);
    scene.add(winRightLight);

    // Load Blender GLB and build matched Watercolor + Sepia Ink Outline materials!
    const emissiveClayMats: THREE.MeshStandardMaterial[] = [];
    const loader = new GLTFLoader();
    loader.load('./models/cottage.glb', (gltf) => {
      const root = gltf.scene;
      const toOutline: THREE.Mesh[] = [];
      root.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const m = obj as THREE.Mesh;
          m.castShadow = true;
          m.receiveShadow = true;
          const clayMat = m.material as THREE.MeshStandardMaterial;
          const isWindow = clayMat.name === 'WindowGlow';
          const isLantern = clayMat.name === 'LanternGlow';
          if (isWindow || isLantern) emissiveClayMats.push(clayMat);

          // Lift linear color slightly into vivid warm watercolor pigment range
          const col = clayMat.color ? clayMat.color.clone() : new THREE.Color('#C8B496');
          col.convertLinearToSRGB();
          col.multiplyScalar(1.0);
          // Richer watercolor pigment values for distance readability
          const wcMat = createWatercolorMaterial(col, shared, {
            isEmissive: isWindow || isLantern,
            isLantern,
          });
          m.material = styleRef.current === 'watercolor' ? wcMat : clayMat;
          wcPairs.push({ mesh: m, wcMat, clayMat });

          // Add sepia dip-pen outline on main architectural silhouettes (skip tiny glass/glow!)
          if (!isWindow && !isLantern && !m.name.includes('BoxBloom') && !m.name.includes('WildBloom')) {
            toOutline.push(m);
          }
        }
      });

      for (const m of toOutline) {
        const om = new THREE.Mesh(m.geometry, outlineMat);
        om.visible = styleRef.current === 'watercolor';
        om.castShadow = false;
        om.receiveShadow = false;
        m.add(om);
        outlineMeshes.push(om);
      }

      scene.add(root);
    });

    // Soft curling watercolor chimney smoke
    const smokeTexCanvas = document.createElement('canvas');
    smokeTexCanvas.width = 64;
    smokeTexCanvas.height = 64;
    const sctx = smokeTexCanvas.getContext('2d')!;
    const grad = sctx.createRadialGradient(32, 32, 4, 32, 32, 30);
    grad.addColorStop(0, 'rgba(248,242,230,0.9)');
    grad.addColorStop(0.55, 'rgba(248,242,230,0.45)');
    grad.addColorStop(1, 'rgba(248,242,230,0)');
    sctx.fillStyle = grad;
    sctx.fillRect(0, 0, 64, 64);
    const smokeTex = new THREE.CanvasTexture(smokeTexCanvas);

    type Puff = { mesh: THREE.Mesh; age: number; life: number; vx: number; vy: number; phase: number };
    const puffs: Puff[] = [];
    let puffTimer = 0;

    const dayBg = new THREE.Color('#F3ECE0');
    const duskBg = new THREE.Color('#9E818B');
    const nightBg = new THREE.Color('#1B2034');
    const daySun = new THREE.Color('#FFF0D4');
    const duskSun = new THREE.Color('#FFB16B');
    const moonCol = new THREE.Color('#7E9ED8');

    const ro = new ResizeObserver(() => {
      const w = Math.max(1, el.clientWidth);
      const h = Math.max(1, el.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h, false);
      shared.uResolution.value.set(w * renderer.getPixelRatio(), h * renderer.getPixelRatio());
    });
    ro.observe(el);
    shared.uResolution.value.set(
      (el.clientWidth || 1) * renderer.getPixelRatio(),
      (el.clientHeight || 1) * renderer.getPixelRatio()
    );

    let lastStyle = styleRef.current;
    let raf = 0;
    let last = performance.now();
    let elapsed = 0;
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      elapsed += dt;
      shared.uTime.value = elapsed;

      // Smooth preset camera transitions
      if (viewReqRef.current) {
        const goal = viewReqRef.current === 'game' ? GAME_POS : CLOSE_POS;
        camera.position.lerp(goal, Math.min(1, dt * 6));
        if (camera.position.distanceTo(goal) < 0.04) {
          viewReqRef.current = null;
        }
      }

      // Live toggle between Watercolor + Sepia Ink vs raw PBR Clay
      if (styleRef.current !== lastStyle) {
        lastStyle = styleRef.current;
        const isWc = lastStyle === 'watercolor';
        renderer.toneMapping = isWc ? THREE.NoToneMapping : THREE.ACESFilmicToneMapping;
        for (const p of wcPairs) p.mesh.material = isWc ? p.wcMat : p.clayMat;
        for (const om of outlineMeshes) om.visible = isWc;
        shadowPlane.visible = isWc;
      }

      const t = todRef.current; // 0=day, 0.5=dusk, 1=night
      const night = Math.max(0, Math.min(1, (t - 0.36) / 0.64));
      const dusk = Math.exp(-Math.pow((t - 0.44) / 0.24, 2));
      shared.uNight.value = night;
      shared.uDusk.value = dusk;
      shared.uLightGlow.value = 0.14 + night * 1.15 + dusk * 0.48;

      scene.background = dayBg.clone().lerp(duskBg, dusk * 0.78).lerp(nightBg, night);
      sun.color.copy(daySun).lerp(duskSun, dusk * 0.8).lerp(moonCol, night);
      sun.intensity = THREE.MathUtils.lerp(2.5, 0.55, night);
      hemi.intensity = THREE.MathUtils.lerp(0.92, 0.35, night);

      // Slowly sweep sun angle as user drags day->night
      const sunAngle = -0.6 + t * 1.1;
      sun.position.set(Math.cos(sunAngle) * 6.8, 5.2 + Math.sin((1 - t) * 1.4) * 2.2, Math.sin(sunAngle) * 4.5 + 3.2);
      shared.uLightDir.value.copy(sun.position).normalize();

      const flick = 0.92 + 0.08 * Math.sin(elapsed * 9.5) * Math.cos(elapsed * 5.7);
      const glowFactor = (0.18 + night * 1.15 + dusk * 0.45) * flickerOr(flick);
      porchLight.intensity = 3.2 * glowFactor;
      winLeftLight.intensity = 2.0 * glowFactor;
      winRightLight.intensity = 1.7 * glowFactor;
      for (const m of emissiveClayMats) {
        m.emissiveIntensity = (m.name === 'LanternGlow' ? 3.8 : 2.6) * (0.25 + night * 1.2 + dusk * 0.4) * flick;
      }

      // Shadow opacity adapts smoothly from sunlit sepia to deep moonlit indigo
      const sm = shadowPlane.material as THREE.ShadowMaterial;
      sm.opacity = THREE.MathUtils.lerp(0.24, 0.42, night);

      puffTimer -= dt;
      if (puffTimer <= 0) {
        puffTimer = 0.30;
        const m = new THREE.Mesh(
          new THREE.PlaneGeometry(0.18, 0.18),
          new THREE.MeshBasicMaterial({
            map: smokeTex,
            transparent: true,
            opacity: 0.55,
            depthWrite: false,
            color: night > 0.5 ? '#B8C2D8' : '#F6F0E4',
          })
        );
        m.position.set(0.41, 1.92, 0.02);
        scene.add(m);
        puffs.push({
          mesh: m,
          age: 0,
          life: 2.8,
          vx: 0.14 + Math.random() * 0.06,
          vy: 0.36 + Math.random() * 0.1,
          phase: Math.random() * 6.28,
        });
      }
      for (let i = puffs.length - 1; i >= 0; i--) {
        const p = puffs[i];
        p.age += dt;
        if (p.age >= p.life) {
          scene.remove(p.mesh);
          p.mesh.geometry.dispose();
          (p.mesh.material as THREE.Material).dispose();
          puffs.splice(i, 1);
          continue;
        }
        const u = p.age / p.life;
        p.mesh.position.x += (p.vx + Math.sin(elapsed * 2 + p.phase) * 0.07) * dt;
        p.mesh.position.y += p.vy * dt;
        p.mesh.scale.setScalar(0.65 + u * 2.1);
        (p.mesh.material as THREE.MeshBasicMaterial).opacity = Math.sin(u * Math.PI) * 0.42;
        p.mesh.quaternion.copy(camera.quaternion);
      }

      controls.update();
      renderer.render(scene, camera);
    };
    raf = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      controls.dispose();
      smokeTex.dispose();
      paperTex.dispose();
      renderer.dispose();
      if (renderer.domElement.parentElement === el) el.removeChild(renderer.domElement);
    };
  }, []);

  const isDark = tod > 0.48;
  return (
    <div style={{ position: 'fixed', inset: 0, overflow: 'hidden', fontFamily: "'Crimson Pro', Georgia, serif" }}>
      <div ref={hostRef} style={{ position: 'absolute', inset: 0 }} />

      {/* Title card */}
      <div
        style={{
          position: 'fixed',
          top: 16,
          left: 18,
          padding: '9px 14px',
          borderRadius: 12,
          background: isDark ? 'rgba(20, 26, 42, 0.80)' : 'rgba(249, 243, 231, 0.88)',
          color: isDark ? '#F4EBD7' : '#3C3028',
          border: isDark ? '1px solid rgba(255,214,148,0.22)' : '1px solid rgba(92,68,48,0.18)',
          backdropFilter: 'blur(10px)',
          display: 'flex',
          alignItems: 'center',
          gap: 12,
        }}
      >
        <div>
          <div style={{ fontFamily: "'Fraunces', serif", fontWeight: 700, fontSize: 16 }}>
            Watercolor 3D Cottage
          </div>
          <div style={{ fontSize: 12, opacity: 0.75 }}>
            Blender GLB · sepia ink · paper grain · wet-edge wash
          </div>
        </div>
        <a
          href="./"
          style={{
            padding: '4px 9px',
            borderRadius: 8,
            fontSize: 12,
            fontWeight: 600,
            textDecoration: 'none',
            color: isDark ? '#FFD892' : '#6A4D36',
            border: isDark ? '1px solid rgba(255,216,146,0.35)' : '1px solid rgba(106,77,54,0.28)',
          }}
        >
          ← Game
        </a>
      </div>

      {/* Style & Distance toggles */}
      <div
        style={{
          position: 'fixed',
          top: 16,
          right: 18,
          display: 'flex',
          gap: 8,
          padding: '6px 8px',
          borderRadius: 12,
          background: isDark ? 'rgba(20, 26, 42, 0.80)' : 'rgba(249, 243, 231, 0.88)',
          color: isDark ? '#F4EBD7' : '#3C3028',
          border: isDark ? '1px solid rgba(255,214,148,0.22)' : '1px solid rgba(92,68,48,0.18)',
          backdropFilter: 'blur(10px)',
        }}
      >
        <button type="button" onClick={() => setStyle('watercolor')} style={btn(isDark, style === 'watercolor')}>
          Watercolor
        </button>
        <button type="button" onClick={() => setStyle('clay')} style={btn(isDark, style === 'clay')}>
          Raw Clay
        </button>
        <span style={{ opacity: 0.25 }}>|</span>
        <button type="button" onClick={() => setView('game')} style={btn(isDark, viewMode === 'game')}>
          Game View
        </button>
        <button type="button" onClick={() => setView('close')} style={btn(isDark, viewMode === 'close')}>
          Close-Up
        </button>
      </div>

      {/* Day -> Night scrubber */}
      <div
        style={{
          position: 'fixed',
          bottom: 18,
          left: '50%',
          transform: 'translateX(-50%)',
          padding: '8px 16px',
          borderRadius: 999,
          background: isDark ? 'rgba(20, 26, 42, 0.80)' : 'rgba(249, 243, 231, 0.88)',
          color: isDark ? '#F4EBD7' : '#3C3028',
          border: isDark ? '1px solid rgba(255,214,148,0.22)' : '1px solid rgba(92,68,48,0.18)',
          backdropFilter: 'blur(10px)',
          display: 'flex',
          alignItems: 'center',
          gap: 10,
          fontSize: 13,
          fontWeight: 600,
        }}
      >
        <button type="button" onClick={() => setTod(0.12)} style={btn(isDark, tod < 0.3)}>Day</button>
        <input
          type="range"
          min={0}
          max={1}
          step={0.01}
          value={tod}
          onChange={(e) => setTod(Number(e.target.value))}
          style={{ width: 170, accentColor: isDark ? '#F4B860' : '#8A5D3B' }}
        />
        <button type="button" onClick={() => setTod(0.45)} style={btn(isDark, tod >= 0.3 && tod < 0.65)}>Dusk</button>
        <button type="button" onClick={() => setTod(0.95)} style={btn(isDark, tod >= 0.65)}>Night</button>
      </div>
    </div>
  );
}

function flickerOr(v: number): number {
  return v;
}

function btn(isDark: boolean, active: boolean): React.CSSProperties {
  return {
    border: active
      ? isDark ? '1px solid rgba(255,200,112,0.72)' : '1px solid rgba(138,93,59,0.72)'
      : '1px solid transparent',
    background: active
      ? isDark ? 'rgba(244,184,96,0.24)' : 'rgba(138,93,59,0.15)'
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
