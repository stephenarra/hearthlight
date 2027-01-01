// Frame timing in headless Chrome: the title screen, a day, and the last night. npm run perf:browser
// It serves the built game, so run `npm run build` first. The last night's village comes from
// src/render/perfScenario.ts.
// Env: PERF_FRAMES (45), PERF_WARMUP (15), PERF_DPR, PERF_SWIFTSHADER=1 (no GPU),
// APP_PORT (4179), CDP_PORT (9331).
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

const CHROME_PATH = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const PREVIEW_PORT = Number(process.env.APP_PORT ?? 4179);
const CDP_PORT = Number(process.env.CDP_PORT ?? 9331);
const URL = `http://127.0.0.1:${PREVIEW_PORT}/`;
const FRAMES = Number(process.env.PERF_FRAMES ?? '45');
const WARMUP = Number(process.env.PERF_WARMUP ?? '15');

class CdpClient {
  constructor(wsUrl) {
    this.ws = new WebSocket(wsUrl);
    this.id = 0;
    this.pending = new Map();
    this.ready = new Promise((resolve, reject) => {
      this.ws.addEventListener('open', resolve);
      this.ws.addEventListener('error', reject);
    });
    this.ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(String(ev.data));
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(msg.error.message || JSON.stringify(msg.error)));
        else resolve(msg.result);
      }
    });
  }

  async send(method, params = {}) {
    await this.ready;
    const id = ++this.id;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  async eval(expression) {
    const res = await this.send('Runtime.evaluate', {
      expression,
      awaitPromise: true,
      returnByValue: true,
    });
    if (res.exceptionDetails) {
      throw new Error(res.exceptionDetails.text || 'Runtime evaluation error');
    }
    return res.result?.value;
  }

  close() {
    this.ws.close();
  }
}

async function waitForHttp(url, timeoutMs = 15000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return res;
    } catch {
      // retry
    }
    await sleep(150);
  }
  throw new Error(`Timed out waiting for ${url}`);
}

async function collectScenario(cdp, name, warmup, frames) {
  const data = await cdp.eval(`(async () => {
    const p = window.__UNFADED_WOOD_PERF__;
    const rafTimes = [];
    const simMs = [];
    const lightMapMs = [];
    const syncMs = [];
    const effectsMs = [];
    const shadowMs = [];
    const postMs = [];
    const totalCpuMs = [];
    const sceneMs = [];
    const ssaoMs = [];
    const bloomMs = [];
    const motionMs = [];
    const taaMs = [];
    const compositeMs = [];
    const watercolorMs = [];
    const fxaaMs = [];
    const gpuSceneMs = [];
    const gpuSsaoMs = [];
    const gpuBloomMs = [];
    const gpuCompositeMs = [];
    const gpuWatercolorMs = [];
    const gpuFxaaMs = [];
    const gpuLabelsMs = [];
    const gpuTotalMs = [];
    let lastPass = null;

    const waitRaf = () => new Promise(r => requestAnimationFrame(r));
    let last = performance.now();
    for (let i = 0; i < ${warmup}; i++) {
      await waitRaf();
      last = performance.now();
    }
    for (let i = 0; i < ${frames}; i++) {
      await waitRaf();
      const now = performance.now();
      rafTimes.push(now - last);
      last = now;
      simMs.push(p.simMs);
      lightMapMs.push(p.lightMapMs);
      syncMs.push(p.syncMs);
      effectsMs.push(p.effectsMs);
      shadowMs.push(p.shadowMs);
      postMs.push(p.postMs);
      totalCpuMs.push(p.totalCpuMs);
      const ps = p.getPassStats ? p.getPassStats() : null;
      if (ps) {
        lastPass = ps;
        sceneMs.push(ps.sceneMs || 0);
        ssaoMs.push(ps.ssaoMs || 0);
        bloomMs.push(ps.bloomMs || 0);
        motionMs.push(ps.motionMs || 0);
        taaMs.push(ps.taaMs || 0);
        compositeMs.push(ps.compositeMs || 0);
        watercolorMs.push(ps.watercolorMs || 0);
        fxaaMs.push(ps.fxaaMs || 0);
        gpuSceneMs.push(ps.gpuSceneMs || 0);
        gpuSsaoMs.push(ps.gpuSsaoMs || 0);
        gpuBloomMs.push(ps.gpuBloomMs || 0);
        gpuCompositeMs.push(ps.gpuCompositeMs || 0);
        gpuWatercolorMs.push(ps.gpuWatercolorMs || 0);
        gpuFxaaMs.push(ps.gpuFxaaMs || 0);
        gpuLabelsMs.push(ps.gpuLabelsMs || 0);
        gpuTotalMs.push(ps.gpuTotalMs || 0);
      }
    }

    const stats = (arr) => {
      const s = [...arr].sort((a, b) => a - b);
      const mean = s.reduce((a, b) => a + b, 0) / s.length;
      const pct = (q) => s[Math.min(s.length - 1, Math.floor(s.length * q))];
      return { mean, p50: pct(0.5), p95: pct(0.95), max: s[s.length - 1] };
    };

    const mem = performance.memory ? +(performance.memory.usedJSHeapSize / 1048576).toFixed(1) : null;
    return {
      name: ${JSON.stringify(name)},
      phase: p.phase,
      raf: stats(rafTimes),
      sim: stats(simMs),
      lightMap: stats(lightMapMs),
      sync: stats(syncMs),
      effects: stats(effectsMs),
      shadow: stats(shadowMs),
      post: stats(postMs),
      scene: stats(sceneMs),
      ssao: stats(ssaoMs),
      bloom: stats(bloomMs),
      motion: stats(motionMs),
      taa: stats(taaMs),
      composite: stats(compositeMs),
      watercolor: stats(watercolorMs),
      fxaa: stats(fxaaMs),
      gpuScene: stats(gpuSceneMs),
      gpuSsao: stats(gpuSsaoMs),
      gpuBloom: stats(gpuBloomMs),
      gpuComposite: stats(gpuCompositeMs),
      gpuWatercolor: stats(gpuWatercolorMs),
      gpuFxaa: stats(gpuFxaaMs),
      gpuLabels: stats(gpuLabelsMs),
      gpuTotal: stats(gpuTotalMs),
      totalCpu: stats(totalCpuMs),
      sceneCalls: lastPass?.sceneCalls ?? 0,
      sceneTriangles: lastPass?.sceneTriangles ?? 0,
      gpuRenderer: lastPass?.gpuRenderer ?? 'unknown',
      motionSkipped: Boolean(lastPass?.motionSkipped),
      geometries: p.geometries,
      textures: p.textures,
      programs: p.programs,
      enemies: p.enemies,
      squads: p.squads,
      lights: p.lights,
      quality: p.quality ?? 'n/a',
      dpr: p.dpr ?? 0,
      jsHeapMB: mem,
    };
  })()`);
  return data;
}

function fmt(n) {
  return n.toFixed(2).padStart(7);
}

function printScenario(r) {
  const fps = r.raf.mean > 0 ? (1000 / r.raf.mean).toFixed(1) : 'inf';
  console.log(`\n[${r.name}] phase=${r.phase}  FPS=${fps}  q=${r.quality} dpr=${r.dpr}  calls=${r.sceneCalls} tris=${r.sceneTriangles} geo=${r.geometries} tex=${r.textures} prog=${r.programs} enemies=${r.enemies} squads=${r.squads} lights=${r.lights} heap=${r.jsHeapMB ?? 'n/a'}MB`);
  console.log(`  GPU: ${r.gpuRenderer}  motionSkipped=${r.motionSkipped}`);
  console.log(`  Metric         |   Mean |    P50 |    P95 |    Max`);
  console.log(`  ---------------+--------+--------+--------+-------`);
  for (const [label, s] of [
    ['rAF (frame)', r.raf],
    ['totalCpu', r.totalCpu],
    ['  sim', r.sim],
    ['  lightMap', r.lightMap],
    ['  sync', r.sync],
    ['  effects', r.effects],
    ['  shadow', r.shadow],
    ['  post (total)', r.post],
    ['    scene3D', r.scene],
    ['    ssao', r.ssao],
    ['    bloom', r.bloom],
    ['    motion', r.motion],
    ['    taa', r.taa],
    ['    composite', r.composite],
    ['    watercol', r.watercolor],
    ['    fxaa', r.fxaa],
    ['  GPU total', r.gpuTotal],
    ['    g:scene3D', r.gpuScene],
    ['    g:ssao', r.gpuSsao],
    ['    g:bloom', r.gpuBloom],
    ['    g:comp', r.gpuComposite],
    ['    g:watercol', r.gpuWatercolor],
    ['    g:fxaa', r.gpuFxaa],
    ['    g:labels', r.gpuLabels],
  ]) {
    console.log(`  ${label.padEnd(14)} |${fmt(s.mean)} |${fmt(s.p50)} |${fmt(s.p95)} |${fmt(s.max)}`);
  }
}

async function main() {
  const server = spawn(
    'npx',
    ['vite', 'preview', '--port', String(PREVIEW_PORT), '--strictPort', '--host', '127.0.0.1'],
    { stdio: 'pipe' }
  );

  const userDataDir = mkdtempSync(join(tmpdir(), 'game-cdp-'));
  const useSwiftShader = process.env.PERF_SWIFTSHADER === '1';
  const dpr = process.env.PERF_DPR || '';
  const glArgs = useSwiftShader
    ? ['--use-gl=angle', '--use-angle=swiftshader-webgl', '--enable-unsafe-swiftshader']
    : ['--use-gl=angle', '--use-angle=metal', '--enable-unsafe-swiftshader'];
  const chrome = spawn(
    CHROME_PATH,
    [
      '--headless=new',
      `--user-data-dir=${userDataDir}`,
      `--remote-debugging-port=${CDP_PORT}`,
      '--window-size=1280,720',
      ...(dpr ? [`--force-device-scale-factor=${dpr}`] : []),
      '--disable-gpu-sandbox',
      '--ignore-gpu-blocklist',
      ...glArgs,
      '--no-first-run',
      '--no-default-browser-check',
      'about:blank',
    ],
    { stdio: 'pipe' }
  );

  let cdp = null;
  try {
    await waitForHttp(URL);
    await waitForHttp(`http://127.0.0.1:${CDP_PORT}/json/version`);

    let target = null;
    for (let attempt = 0; attempt < 20; attempt++) {
      const listRes = await fetch(`http://127.0.0.1:${CDP_PORT}/json/list`);
      const list = await listRes.json();
      target = list.find((t) => t.type === 'page' && t.webSocketDebuggerUrl);
      if (target) break;
      await sleep(150);
    }
    if (!target) {
      throw new Error('Timed out waiting for CDP page target');
    }
    cdp = new CdpClient(target.webSocketDebuggerUrl);

    await cdp.send('Page.enable');
    await cdp.send('Runtime.enable');
    await cdp.send('Page.addScriptToEvaluateOnNewDocument', {
      source: 'window.__UNFADED_WOOD_PERF_ENABLE__ = true;',
    });
    await cdp.send('Page.navigate', { url: URL });

    // Wait for DioramaEngine perf hook to appear
    const start = Date.now();
    let ready = false;
    while (Date.now() - start < 20000) {
      ready = await cdp.eval('Boolean(window.__UNFADED_WOOD_PERF__)');
      if (ready) break;
      await sleep(200);
    }
    if (!ready) throw new Error('Timed out waiting for window.__UNFADED_WOOD_PERF__');

    // Scenario 1: Title screen
    const titleRes = await collectScenario(cdp, 'Title', WARMUP, FRAMES);
    printScenario(titleRes);

    // Scenario 2: Day phase with first card selected (stationary camera)
    await cdp.eval('window.__UNFADED_WOOD_PERF__.startGame(); window.__UNFADED_WOOD_PERF__.selectFirstCard();');
    await sleep(300);
    const breakdown = await cdp.eval('window.__UNFADED_WOOD_PERF__.getSceneBreakdown ? window.__UNFADED_WOOD_PERF__.getSceneBreakdown() : null');
    if (breakdown) {
      console.log('\n[Scene Breakdown (Day)]');
      for (const [k, v] of Object.entries(breakdown)) {
        console.log(`  ${k.padEnd(8)}: meshes=${v.meshes} (outlines=${v.outlines}, inst=${v.instanced ?? 0}) sprites=${v.sprites} hidden=${v.hidden} tris=${v.tris}`);
      }
    }
    const dayRes = await collectScenario(cdp, 'Day (card selected)', WARMUP, FRAMES);
    printScenario(dayRes);

    // Scenario 3: the last night, the biggest wave against the most built-up village
    const started = await cdp.eval('window.__UNFADED_WOOD_PERF__.startNight(9);');
    if (!started) throw new Error('playPerfNight(9) failed to enter active NIGHT_PHASE');
    const nightRes = await collectScenario(cdp, 'Night 9 (active wave)', WARMUP, FRAMES);
    printScenario(nightRes);
    const nightBreakdown = await cdp.eval('window.__UNFADED_WOOD_PERF__.getSceneBreakdown ? window.__UNFADED_WOOD_PERF__.getSceneBreakdown() : null');
    if (nightBreakdown) {
      console.log('\n[Scene Breakdown (Night 9)]');
      for (const [k, v] of Object.entries(nightBreakdown)) {
        console.log(`  ${k.padEnd(8)}: meshes=${v.meshes} (outlines=${v.outlines}, inst=${v.instanced ?? 0}) sprites=${v.sprites} hidden=${v.hidden} tris=${v.tris}`);
      }
    }
    if (nightRes.phase !== 'NIGHT_PHASE' || nightRes.enemies === 0) {
      throw new Error(`Expected active NIGHT_PHASE with enemies, got phase=${nightRes.phase} enemies=${nightRes.enemies}`);
    }
  } finally {
    cdp?.close();
    chrome.kill('SIGTERM');
    server.kill('SIGTERM');
    try {
      rmSync(userDataDir, { recursive: true, force: true });
    } catch {
      // ignore cleanup errors
    }
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
