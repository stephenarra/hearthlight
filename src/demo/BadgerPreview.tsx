import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { attachGlbAsset } from '../render/meshes/glbLoader';
import { createSharedUniforms } from '../render/shaders/hearthlightShader';

type ClipName = 'idle' | 'walk' | 'attack';
type UnitId = 'badger' | 'hare' | 'otter' | 'squirrel';

const UNITS: { id: UnitId; label: string }[] = [
  { id: 'badger', label: 'Badger' },
  { id: 'hare', label: 'Hare' },
  { id: 'otter', label: 'Otter' },
  { id: 'squirrel', label: 'Squirrel' },
];

export function BadgerPreview() {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const [unit, setUnit] = useState<UnitId>('badger');
  const [clip, setClip] = useState<ClipName>('walk');
  const [speed, setSpeed] = useState(1.0);
  const [night, setNight] = useState(0.0);
  const clipTriggerRef = useRef<{ name: ClipName; seq: number }>({ name: 'walk', seq: 1 });
  const speedRef = useRef(speed);
  const nightRef = useRef(night);
  const unitRef = useRef<UnitId>(unit);
  speedRef.current = speed;
  nightRef.current = night;
  unitRef.current = unit;

  const playClip = (name: ClipName) => {
    setClip(name);
    clipTriggerRef.current = { name, seq: clipTriggerRef.current.seq + 1 };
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
    renderer.toneMappingExposure = 1.05;
    renderer.setSize(el.clientWidth || 1, el.clientHeight || 1, false);
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    el.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#F3ECE0');

    const camera = new THREE.PerspectiveCamera(28, (el.clientWidth || 1) / (el.clientHeight || 1), 0.1, 40);
    camera.position.set(1.25, 0.85, 1.65);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(0, 0.22, 0);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.minDistance = 0.7;
    controls.maxDistance = 4.0;
    controls.maxPolarAngle = Math.PI * 0.48;
    controls.update();

    const shared = createSharedUniforms();
    shared.uLightCount.value = 1;
    shared.uLights.value[0].set(0, 0.6, 0.5, 4.5);
    shared.uHasLightMap.value = 0.0;
    shared.uHasShadowMap.value = 0.0;
    shared.uHasEnvMap.value = 0.0;

    const disc = new THREE.Mesh(
      new THREE.CylinderGeometry(0.58, 0.62, 0.08, 36),
      new THREE.MeshStandardMaterial({ color: '#788E4F', roughness: 0.96, metalness: 0 })
    );
    disc.position.y = -0.04;
    disc.receiveShadow = true;
    scene.add(disc);

    const plinth = new THREE.Mesh(
      new THREE.CylinderGeometry(0.64, 0.66, 0.06, 36),
      new THREE.MeshStandardMaterial({ color: '#4A382B', roughness: 0.88 })
    );
    plinth.position.y = -0.11;
    scene.add(plinth);

    const sun = new THREE.DirectionalLight('#FFF0D4', 2.2);
    sun.position.set(2.4, 3.6, 2.2);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    const sc = 1.0;
    sun.shadow.camera.left = -sc;
    sun.shadow.camera.right = sc;
    sun.shadow.camera.top = sc;
    sun.shadow.camera.bottom = -sc;
    scene.add(sun);
    scene.add(new THREE.HemisphereLight('#FFF8EC', '#506040', 0.9));

    let holder: THREE.Group | null = null;
    let mixer: THREE.AnimationMixer | null = null;
    let actions: Partial<Record<ClipName, THREE.AnimationAction>> = {};
    let active: ClipName = 'walk';
    let lastSeq = 0;
    let loadedUnit: UnitId | null = null;

    const loadUnit = (id: UnitId) => {
      if (holder) {
        scene.remove(holder);
        holder.userData.disposed = true;
      }
      mixer = null;
      actions = {};
      holder = new THREE.Group();
      scene.add(holder);
      loadedUnit = id;

      attachGlbAsset(id, holder, shared, {
        scale: 1.0,
        onAttached: ({ root, animations }) => {
          if (unitRef.current !== id || animations.length === 0) return;
          const m = new THREE.AnimationMixer(root);
          const nextActions: Partial<Record<ClipName, THREE.AnimationAction>> = {};
          for (const c of animations) {
            const k = c.name.toLowerCase();
            if (k === 'idle' || k === 'walk' || k === 'attack') {
              const act = m.clipAction(c);
              if (k === 'attack') {
                act.setLoop(THREE.LoopOnce, 1);
                act.clampWhenFinished = false;
              } else {
                act.setLoop(THREE.LoopRepeat, Infinity);
              }
              nextActions[k] = act;
            }
          }
          m.addEventListener('finished', (ev) => {
            if (ev.action === nextActions.attack && nextActions.idle) {
              nextActions.attack?.fadeOut(0.16);
              nextActions.idle.reset().fadeIn(0.16).play();
              active = 'idle';
              setClip('idle');
            }
          });
          mixer = m;
          actions = nextActions;
          const want = clipTriggerRef.current.name;
          (actions[want] ?? actions.walk ?? actions.idle)?.reset().play();
          active = actions[want] ? want : actions.walk ? 'walk' : 'idle';
          lastSeq = clipTriggerRef.current.seq;
        },
      });
    };

    const dayBg = new THREE.Color('#F3ECE0');
    const nightBg = new THREE.Color('#1B2034');

    const ro = new ResizeObserver(() => {
      const w = Math.max(1, el.clientWidth);
      const h = Math.max(1, el.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h, false);
    });
    ro.observe(el);

    let raf = 0;
    let last = performance.now();
    let elapsed = 0;
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      elapsed += dt;
      shared.uTime.value = elapsed;
      shared.uNightFactor.value = nightRef.current;
      shared.uNightSweep.value = nightRef.current;
      scene.background = dayBg.clone().lerp(nightBg, nightRef.current);

      if (loadedUnit !== unitRef.current) {
        loadUnit(unitRef.current);
      }

      if (mixer) {
        if (clipTriggerRef.current.seq !== lastSeq) {
          lastSeq = clipTriggerRef.current.seq;
          const next = clipTriggerRef.current.name;
          if (actions[next]) {
            if (active !== next) {
              actions[active]?.fadeOut(next === 'attack' ? 0.08 : 0.18);
            }
            actions[next]?.reset().fadeIn(next === 'attack' ? 0.06 : 0.18).play();
            active = next;
          }
        }
        mixer.update(dt * speedRef.current);
      }

      controls.update();
      renderer.render(scene, camera);
    };
    raf = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      controls.dispose();
      renderer.dispose();
      if (renderer.domElement.parentElement === el) el.removeChild(renderer.domElement);
    };
  }, []);

  const isDark = night > 0.5;
  return (
    <div style={{ position: 'fixed', inset: 0, overflow: 'hidden', fontFamily: "'Crimson Pro', Georgia, serif" }}>
      <div ref={hostRef} style={{ position: 'absolute', inset: 0 }} />
      <div
        style={{
          position: 'fixed',
          top: 16,
          left: 18,
          padding: '9px 14px',
          borderRadius: 12,
          background: isDark ? 'rgba(20,26,42,0.82)' : 'rgba(249,243,231,0.9)',
          color: isDark ? '#F4EBD7' : '#3C3028',
          border: isDark ? '1px solid rgba(255,214,148,0.22)' : '1px solid rgba(92,68,48,0.18)',
          backdropFilter: 'blur(10px)',
          display: 'flex',
          alignItems: 'center',
          gap: 10,
        }}
      >
        <div>
          <div style={{ fontFamily: "'Fraunces', serif", fontWeight: 700, fontSize: 16 }}>
            Rigged Squad Viewer
          </div>
          <div style={{ fontSize: 12, opacity: 0.75 }}>
            3 glTF clips · watercolor shader · drag to orbit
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

      {/* Squad selector */}
      <div
        style={{
          position: 'fixed',
          top: 16,
          right: 18,
          padding: '6px 8px',
          borderRadius: 12,
          background: isDark ? 'rgba(20,26,42,0.82)' : 'rgba(249,243,231,0.9)',
          color: isDark ? '#F4EBD7' : '#3C3028',
          border: isDark ? '1px solid rgba(255,214,148,0.22)' : '1px solid rgba(92,68,48,0.18)',
          backdropFilter: 'blur(10px)',
          display: 'flex',
          gap: 4,
        }}
      >
        {UNITS.map((u) => (
          <button key={u.id} type="button" onClick={() => setUnit(u.id)} style={btn(isDark, unit === u.id)}>
            {u.label}
          </button>
        ))}
      </div>

      <div
        style={{
          position: 'fixed',
          bottom: 18,
          left: '50%',
          transform: 'translateX(-50%)',
          padding: '8px 14px',
          borderRadius: 999,
          background: isDark ? 'rgba(20,26,42,0.82)' : 'rgba(249,243,231,0.9)',
          color: isDark ? '#F4EBD7' : '#3C3028',
          border: isDark ? '1px solid rgba(255,214,148,0.22)' : '1px solid rgba(92,68,48,0.18)',
          backdropFilter: 'blur(10px)',
          display: 'flex',
          alignItems: 'center',
          gap: 8,
          fontSize: 13,
          fontWeight: 600,
        }}
      >
        {(['idle', 'walk', 'attack'] as ClipName[]).map((name) => (
          <button key={name} type="button" onClick={() => playClip(name)} style={btn(isDark, clip === name)}>
            {name[0].toUpperCase() + name.slice(1)}
          </button>
        ))}
        <span style={{ opacity: 0.25 }}>|</span>
        <span style={{ fontSize: 11.5, opacity: 0.78 }}>Speed</span>
        <input
          type="range"
          min={0.25}
          max={2.0}
          step={0.05}
          value={speed}
          onChange={(e) => setSpeed(Number(e.target.value))}
          style={{ width: 85, accentColor: isDark ? '#F4B860' : '#8A5D3B' }}
        />
        <span style={{ opacity: 0.25 }}>|</span>
        <button type="button" onClick={() => setNight(night > 0.5 ? 0 : 1)} style={btn(isDark, isDark)}>
          {isDark ? 'Night' : 'Day'}
        </button>
      </div>
    </div>
  );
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
    padding: '4px 10px',
    fontSize: 12,
    fontWeight: active ? 700 : 600,
    cursor: 'pointer',
    fontFamily: 'inherit',
  };
}
