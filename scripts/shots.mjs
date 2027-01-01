// Drives a running dev server in headless Chrome and saves screenshots to balance-reports/shots/.
//   SEED=14 node scripts/shots.mjs tour9.mjs     (the second name is a tour in scripts/)
// Env: APP_PORT (dev server, 5173), PORT (Chrome debugging, 9377), SIZE (1440x900), SCALE (pixels per point, 1), TAG (file name prefix),
// TOUCH=1 (a phone: fingers, phone page width), SAFE=47,0,34,0 (notch and home bar: top,right,bottom,left).
import { spawn } from 'node:child_process'; import { mkdtempSync, writeFileSync, mkdirSync } from 'node:fs'; import { tmpdir } from 'node:os'; import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)); const PORT = Number(process.env.PORT ?? 9377); const APP_PORT = Number(process.env.APP_PORT ?? 5173);
const OUT = fileURLToPath(new URL('../balance-reports/shots/', import.meta.url)); mkdirSync(OUT, { recursive: true });
const [w, h] = (process.env.SIZE ?? '1440x900').split('x').map(Number), tag = process.env.TAG ?? '';
const c = spawn('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', ['--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${mkdtempSync(join(tmpdir(), 'wv-'))}`, `--window-size=${w},${h}`, '--use-angle=metal', '--mute-audio', `http://localhost:${APP_PORT}/${process.env.QUERY ?? ''}`], { stdio: 'ignore' });
try {
  let t; for (let i = 0; i < 40 && !t; i++) { await sleep(250); try { t = (await (await fetch(`http://127.0.0.1:${PORT}/json`)).json()).find((x) => x.type === 'page'); } catch {} }
  const ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise((r) => ws.addEventListener('open', r)); let id = 0; const pend = new Map(), errs = [];
  ws.addEventListener('message', (e) => { const m = JSON.parse(e.data); if (m.id) { pend.get(m.id)(m.result ?? m); } else if (m.method === 'Runtime.exceptionThrown') errs.push(m.params.exceptionDetails.exception?.description?.slice(0, 300)); else if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') errs.push(m.params.args.map((a) => a.value ?? a.description).join(' ').slice(0, 300)); });
  const send = (method, params = {}) => new Promise((r) => { pend.set(++id, r); ws.send(JSON.stringify({ id, method, params })); });
  await send('Runtime.enable'); await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: Number(process.env.SCALE ?? 1), mobile: !!process.env.TOUCH });
  if (process.env.TOUCH) await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  if (process.env.SAFE) { const [top, right, bottom, left] = process.env.SAFE.split(',').map(Number); await send('Emulation.setSafeAreaInsetsOverride', { insets: { top, right, bottom, left } }); }
  const ev = async (x) => (await send('Runtime.evaluate', { expression: x, returnByValue: true, awaitPromise: true })).result?.value;
  const shot = async (n) => writeFileSync(`${OUT}${tag}${n}.png`, Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).data, 'base64'));
  const click = (txt) => ev(`(()=>{const b=[...document.querySelectorAll('button')].find(b=>b.textContent.includes(${JSON.stringify(txt)}));b?.click();return !!b})()`);
  await (await import(new URL(process.argv[2], import.meta.url))).default({ ev, shot, click, sleep, send });
  console.log('errors:', errs);
} finally { c.kill(); }
