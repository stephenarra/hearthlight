// Clarity playtest: an LLM playing someone who doesn't play video games drives
// the real game in headless Chrome. It sees screenshots and visible text only.
//
//   npm run playtest:clarity -- --style jumper|reader [--seed N]
//     [--model provider/model] [--max-calls 90] [--max-days 4] [--no-images]
import { spawn, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { createServer } from 'vite';

const argv = process.argv.slice(2);
const arg = (flag, fallback) => { const i = argv.indexOf(flag); return i >= 0 ? argv[i + 1] : fallback; };
const STYLES = {
  jumper: 'You usually skip instructions and just press the obvious button to get started. You only look for help after you have been stuck for a while.',
  reader: 'You like to understand things first. If you notice instructions or a help option, you read them before or soon after starting.',
};
const style = STYLES[arg('--style')] ? arg('--style') : 'jumper';
const model = arg('--model', 'opencode-go/claude-haiku-5-5');
const maxCalls = Number(arg('--max-calls', '90'));
const maxDays = Number(arg('--max-days', '4'));
const seed = arg('--seed');
const useImages = !argv.includes('--no-images');
const dryRun = argv.includes('--dry-run');

const PERSONA = [
  'You are role-playing a real adult who almost never plays video games. A friend asked you to try a game they made, and left you alone with it.',
  'You have never played tower defense, deck-building, or strategy games. You do not know genre conventions or jargon (words like "tank", "aggro", "DPS", "build", "synergy", "proc", "draft", "run", "passive", "boss", "relic" mean their everyday meanings to you, or nothing).',
  'You are intelligent and good-natured, but you only know what this game has shown you. Do not fill gaps with outside gaming knowledge. If the screen has not explained something, say you are guessing or do not know.',
  'Do not exaggerate confusion either. If something is clear from the screen or from common sense, just use it. Speak in plain everyday words.',
  STYLES[style],
].join(' ');

const QUIZ = [
  ['goal', 'What do you think the goal of this game is?'],
  ['first_step', 'What are you supposed to do right now, step by step?'],
  ['top_numbers', 'What do the numbers at the top left mean?'],
  ['tonight', 'What is going to happen at night, and where will it come from?'],
  ['path', 'What is the point of adding to a path?'],
  ['plays', 'How many things can you do in one day, and what limits that?'],
  ['light', 'Why is part of the map colored and part grey? What are lanterns for?'],
  ['leftover', 'What happens to cards you do not use today?'],
];

const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
const tag = `${style}-${seed ?? 'default'}-${model.split('/').pop()}`;
const outDir = resolve('balance-reports', `clarity-${tag}-${stamp}`);
mkdirSync(outDir, { recursive: true });
// Run the model from an empty folder so project docs can't leak into its context.
const sandbox = mkdtempSync(join(tmpdir(), 'clarity-'));

// ---------- model ----------
let calls = 0, failures = 0;
function ask(prompt, image) {
  for (let attempt = 0; attempt < 3; attempt++) {
    const args = ['run', '--archived', '--format', 'json', '--model', model];
    if (image && useImages) args.push('--file', image);
    args.push(`${prompt}\n\nDo not use any tools. Reply with one JSON object only.`);
    const res = spawnSync('opencode', args, { cwd: sandbox, encoding: 'utf8', timeout: 90_000, maxBuffer: 1 << 24 });
    let text = '';
    for (const line of (res.stdout || '').split('\n')) {
      try { const e = JSON.parse(line); if (e.type === 'text') text += e.part?.text ?? ''; } catch { /* skip */ }
    }
    calls++;
    const m = text.match(/\{[\s\S]*\}/);
    if (m) { try { return JSON.parse(m[0]); } catch { /* retry */ } }
    failures++;
    console.warn(`  (model reply unusable: ${(text || res.stderr || res.stdout || '').slice(0, 200)})`);
  }
  return null;
}

// ---------- browser ----------
class Cdp {
  constructor(url) {
    this.ws = new WebSocket(url); this.id = 0; this.pending = new Map();
    this.ready = new Promise((ok, no) => { this.ws.onopen = ok; this.ws.onerror = no; });
    this.ws.onmessage = (ev) => {
      const msg = JSON.parse(String(ev.data));
      const p = this.pending.get(msg.id);
      if (!p) return;
      this.pending.delete(msg.id);
      msg.error ? p.no(new Error(msg.error.message)) : p.ok(msg.result);
    };
  }
  async send(method, params = {}) {
    await this.ready;
    const id = ++this.id;
    return new Promise((ok, no) => { this.pending.set(id, { ok, no }); this.ws.send(JSON.stringify({ id, method, params })); });
  }
  async eval(expression) {
    const r = await this.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
    return r.result.value;
  }
}
const call = (cdp, fn, ...a) => cdp.eval(`window.__CLARITY__.${fn}(${a.map((x) => JSON.stringify(x)).join(',')})`);
async function move(cdp, p) { await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: p.x, y: p.y }); }
async function click(cdp, p) {
  await move(cdp, p);
  await sleep(60);
  for (const type of ['mousePressed', 'mouseReleased']) {
    await cdp.send('Input.dispatchMouseEvent', { type, x: p.x, y: p.y, button: 'left', clickCount: 1 });
  }
}
async function shot(cdp, name) {
  const { data } = await cdp.send('Page.captureScreenshot', { format: 'jpeg', quality: 80 });
  const file = join(outDir, `${name}.jpg`);
  writeFileSync(file, Buffer.from(data, 'base64'));
  return file;
}
async function waitFor(cdp, expr, ms = 30000) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) { if (await cdp.eval(expr).catch(() => false)) return; await sleep(200); }
  throw new Error(`Timed out waiting for ${expr}`);
}
const clickText = (cdp, sel, txt) => cdp.eval(`[...document.querySelectorAll(${JSON.stringify(sel)})].find(b => b.textContent.includes(${JSON.stringify(txt)}))?.click()`);

async function launch() {
  const hook = 'this.rafId = requestAnimationFrame(this.loop);';
  const server = await createServer({
    logLevel: 'error',
    cacheDir: join(sandbox, '.vite'),
    server: { port: 5300 + Math.floor(Math.random() * 500), host: '127.0.0.1', hmr: false },
    plugins: [{
      name: 'clarity-hook', enforce: 'pre',
      transform(code, id) {
        if (!id.endsWith('DioramaEngine.ts')) return;
        if (!code.includes(hook)) throw new Error('clarity hook anchor missing in DioramaEngine.ts');
        return code.replace(hook, `window.__CLARITY_ENGINE__ = this; ${hook}`);
      },
    }],
  });
  await server.listen();
  const url = `http://127.0.0.1:${server.httpServer.address().port}/`;
  const profile = join(sandbox, 'chrome');
  const chrome = spawn(process.env.CHROME_PATH ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', [
    '--headless=new', `--user-data-dir=${profile}`, '--remote-debugging-port=0', '--window-size=1280,800',
    '--mute-audio', '--ignore-gpu-blocklist', '--use-gl=angle', '--use-angle=metal', '--enable-unsafe-swiftshader',
    '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--no-first-run', 'about:blank',
  ], { stdio: 'ignore' });
  process.on('exit', () => chrome.kill('SIGTERM'));
  for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => process.exit(1));
  let port;
  for (let i = 0; i < 100 && !port; i++) {
    try { port = readFileSync(join(profile, 'DevToolsActivePort'), 'utf8').split('\n')[0]; } catch { await sleep(150); }
  }
  const page = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find((t) => t.type === 'page');
  const cdp = new Cdp(page.webSocketDebuggerUrl);
  await cdp.send('Page.enable');
  await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
  await cdp.send('Page.addScriptToEvaluateOnNewDocument', { source: readFileSync(resolve('scripts/clarity-playtest-page.js'), 'utf8') });
  await cdp.send('Page.navigate', { url });
  await waitFor(cdp, `!!window.__CLARITY_ENGINE__ && !!document.querySelector('.hud-btn-play')`);
  return { server, chrome, cdp };
}

// Answer key comes from the game's own guide so it can't drift from the rules.
async function answerKey(server) {
  const { createElement } = await import('react');
  const { renderToStaticMarkup } = await import('react-dom/server');
  const { Guide } = await server.ssrLoadModule('/src/ui/GameSheets.tsx');
  const { getEnemyBlurb } = await server.ssrLoadModule('/src/game/rules.ts');
  const guide = renderToStaticMarkup(createElement(Guide)).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
  return `${guide} Enemies: ${['weasel', 'stoat', 'crow'].map((k) => getEnemyBlurb(k)).join(' ')} Top-left numbers: current day out of total, Fire health, berries held, and berries expected at dawn. The colored area is lit ground where buildings can go. Extra plays can be bought with berries. The free daily path tile uses no play.`;
}

// ---------- session ----------
const screenText = (o) => [...(o.modal ? [o.modal] : []), 'SCREEN TEXT (bracketed numbers are things you can point at):', ...o.lines,
  ...(o.map.length ? ['', 'MAP:', ...o.map] : [])].join('\n');

function diff(a, b) {
  const out = [];
  if (a.phase !== b.phase) return `${a.phase}→${b.phase}`;
  if (a.rule !== b.rule) out.push(`rule=${b.rule}`);
  if (a.pathLen !== b.pathLen || (a.path && !b.path)) out.push(`path ${a.path} placed`);
  if (b.plays < a.plays && a.phase === b.phase) out.push(`played ${a.active}`);
  if (b.plays > a.plays && a.day === b.day && a.phase === b.phase) out.push('gained a play');
  if (a.saved !== b.saved) out.push(`saved=${b.saved}`);
  if (a.armed !== b.armed) out.push('trap armed');
  if (a.mode !== b.mode) out.push(b.mode ? 'entered targeting mode' : 'left targeting mode');
  if (a.berries !== b.berries) out.push(`berries ${a.berries}→${b.berries}`);
  if (a.loops !== b.loops) out.push(`loops ${a.loops}→${b.loops}`);
  if (a.active !== b.active && !out.length) out.push(`selected ${b.active}`);
  if (a.redraw !== b.redraw || a.selPath !== b.selPath) out.push(`path selection ${b.selPath ?? 'none'}${b.redraw ? ' redraw' : ''}`);
  return out.join(', ');
}

// What a person watching the screen would notice after an action.
function visibleChange(a, b) {
  if (a.phase !== b.phase || a.choosingRule !== b.choosingRule) return 'A new screen appeared.';
  const out = [];
  const gone = (a.path && !b.path) ? a.path : a.hand.find((c) => a.hand.filter((x) => x === c).length > b.hand.filter((x) => x === c).length);
  if (a.path && !b.path) out.push(`The trail got longer and "${a.path}" now sits at its end.`);
  else if (b.buildings > a.buildings) out.push(`"${gone ?? a.active}" appeared where you clicked.`);
  else if (b.armed > a.armed) out.push('That lamp post now looks different.');
  if (b.saved !== a.saved && b.saved) out.push(`"${b.saved}" was put aside.`);
  else if (gone) out.push(`The "${gone}" card left your hand.`);
  if (a.berries !== b.berries) out.push(`The berry number went from ${a.berries} to ${b.berries}.`);
  if (a.plays !== b.plays) out.push(`"plays left" went from ${a.plays} to ${b.plays}.`);
  if (b.active && a.active !== b.active) out.push(`The "${b.active}" card is now highlighted.`);
  return out.join(' ') || 'The screen changed.';
}

async function main() {
  const { server, chrome, cdp } = await launch();
  const diary = [], memory = [], quizzes = [], unclear = [], days = [];
  const stats = { clicks: 0, hovers: 0, failedMapClicks: 0, deadClicks: 0, surprises: 0, openedGuide: false, openedForecast: false, confidence: [] };
  let beliefs = '(nothing yet)', last = '', outcome = '', s;
  const remember = (m) => { memory.push(m); if (memory.length > 16) memory.shift(); };
  // Instructions and hints a person would still roughly remember.
  const read = [];
  const note = (t) => { if (t && t.length > 25 && !read.includes(t)) { read.push(t); if (read.length > 24) read.shift(); } };
  const log = (l) => { diary.push(l); console.log(l); };
  const context = () => [PERSONA, '', `WHAT YOU CURRENTLY BELIEVE: ${beliefs}`, ...(read.length ? ['THINGS YOU READ EARLIER:', ...read] : []), 'WHAT HAS HAPPENED SO FAR:', ...(memory.length ? memory : ['(you just opened the game)']), ''].join('\n');

  const quiz = async (when, o, img) => {
    const shape = Object.fromEntries(QUIZ.map(([k]) => [k, '<max 30 words, or "no idea">']));
    const a = ask(`${context()}\n${screenText(o)}\n\nSomeone pauses you and asks these questions. Answer only from what you have seen or figured out. Guessing is fine if you say so.\n${QUIZ.map(([k, q]) => `${k}: ${q}`).join('\n')}\nReply: ${JSON.stringify(shape)}`, img);
    quizzes.push({ when, answers: a ?? {} });
  };

  try {
    if (seed) {
      await clickText(cdp, '.map-links button', 'Seed');
      await waitFor(cdp, `!!document.querySelector('.hud-seed input')`);
      await cdp.eval(`(() => { const f = document.querySelector('.hud-seed'); f.querySelector('input').value = ${JSON.stringify(seed)}; f.requestSubmit(); })()`);
    }
    await sleep(800);
    s = await call(cdp, 'state');
    console.log(`Clarity playtest: style=${style} seed=${s.seed} model=${model}`);

    if (dryRun) {
      const dump = async (n) => { await sleep(1200); const o = await call(cdp, 'observe', 1); console.log(screenText(o)); await shot(cdp, n); return o; };
      await dump('title');
      await clickText(cdp, 'button', 'Start run');
      const o = await dump('day');
      for (const t of [o.targets.find((t) => t.marked), o.targets.find((t) => t.kind === 'figure'), o.targets.find((t) => t.kind === 'tile' && !t.marked)]) {
        if (!t) continue;
        await move(cdp, t); await sleep(400);
        console.log('HOVER', t.label, '=>', await call(cdp, 'note'));
      }
      const fig = o.targets.find((t) => t.kind === 'figure');
      if (fig) { await click(cdp, fig); await sleep(400); console.log('FIG CLICK =>', await call(cdp, 'note')); }
      const m = o.targets.find((t) => t.marked);
      await click(cdp, m); await sleep(500);
      console.log(await call(cdp, 'state'));
      await dump('day2');
      await cdp.eval(`document.querySelector('.forecast-toggle').click()`);
      await dump('forecast');
      await call(cdp, 'closePopover');
      await cdp.eval(`document.querySelector('.hud-btn-bell').click()`);
      await sleep(500); await call(cdp, 'finishNight');
      await dump('dawn');
      console.log(await answerKey(server));
      return;
    }

    let stepsToday = 0, lastDay = '', quizzed = new Set(), started = false;
    for (let step = 1; ; step++) {
      s = await call(cdp, 'state');
      if (s.phase === 'TITLE' && started) { outcome = 'Quit to the title screen'; break; }
      if (s.phase !== 'TITLE') started = true;
      if (s.phase === 'VICTORY' || s.phase === 'GAME_OVER') {
        await sleep(1200);
        const o = await call(cdp, 'observe', step);
        await shot(cdp, 'end');
        remember(`The game ended. The screen said: ${o.lines.join(' / ')}`);
        outcome = `${s.phase} on night ${s.day}: ${[...new Set([s.result, s.defense])].join(' ')}`;
        break;
      }
      if (s.phase === 'DAY_PHASE' && s.day > maxDays) { outcome = `Reached the day limit (survived ${maxDays} nights, ${s.hp}/${s.maxHp} health)`; break; }
      if (calls >= maxCalls) { outcome = `Hit the call limit on day ${s.day} (${s.hp}/${s.maxHp} health)`; break; }
      const progress = `${s.phase}:${s.day}:${s.choosingRule}:${s.plays}:${s.path}`;
      if (progress !== lastDay) { lastDay = progress; stepsToday = 0; }
      if (++stepsToday > 30) { outcome = `Stuck on day ${s.day} after 30 actions without progress`; break; }

      const o = await call(cdp, 'observe', step * 7919 + s.day);
      if (o.modal) {
        for (const l of o.lines) if (!l.startsWith('[')) note(l.slice(0, 400));
      }
      const img = await shot(cdp, `step-${String(step).padStart(3, '0')}`);
      const planning = s.phase === 'DAY_PHASE' && !s.choosingRule && !o.modal;
      const q = planning && (s.day === 1 ? 'First look at the board' : s.day === 2 ? 'Start of day 2' : s.day === 4 ? 'Start of day 4' : '');
      if (q && !quizzed.has(q)) { quizzed.add(q); await quiz(q, o, img); }

      const extra = o.popover ? o.targets.length + 1 : 0;
      const r = ask([
        context(),
        last && `YOUR LAST ACTION: ${last}`,
        useImages ? 'The attached image is the current screen.' : '',
        screenText(o),
        extra ? `[${extra}] click outside this panel to close it` : '',
        '',
        'Choose your next single action. "click" presses it. "hover" rests the mouse on it to see if a hint appears.',
        'Reply: {"action":"click"|"hover"|"quit","target":<number>,"expect":"<what you think will happen, max 15 words>",' +
        '"confidence":<1=no idea what to do, 3=guessing, 5=sure>,"unclear":null|"<the one on-screen thing that is actually getting in your way right now>",' +
        '"surprised":null|"<only if your last action clearly contradicted what you expected>",' +
        '"beliefs":"<updated summary of everything you think you know about how this game works, max 90 words>"}',
        'Leave "unclear" and "surprised" as null on most turns. Do not repeat something you already mentioned.',
        unclear.length ? `Already mentioned: ${unclear.slice(-8).join(' | ')}` : '',
        stepsToday > 10 ? 'You have been poking around here for a while. Like most people, you would now just try something and move on.' : '',
        'Only use "quit" if a real person would give up here.',
      ].filter(Boolean).join('\n'), img);
      if (!r) { outcome = 'Model stopped responding'; break; }

      const val = (v) => (v && v !== 'null' && v !== 'none' ? String(v) : '');
      if (val(r.beliefs)) beliefs = r.beliefs;
      const conf = Number(r.confidence) || 0;
      if (conf) stats.confidence.push(conf);
      const when = s.phase === 'TITLE' ? 'Title' : s.phase === 'DAWN_PHASE' ? `Dawn ${s.day}` : s.choosingRule ? 'Rule pick' : `D${s.day}`;
      if (val(r.unclear)) unclear.push(`${when}: ${r.unclear}`);
      if (val(r.surprised)) { stats.surprises++; log(`  - Surprised: ${r.surprised}`); }
      if (r.action === 'quit') { outcome = `Player gave up (${when}): ${r.expect}`; log(`- **${when}** gave up: ${r.expect}`); break; }

      const id = Number(r.target);
      const t = o.targets.find((t) => t.id === id);
      let seen = '', actual = '', nightNote = '';
      if (extra && id === extra) { await call(cdp, 'closePopover'); seen = 'The panel closed.'; actual = 'closed panel'; }
      else if (!t) { seen = 'Nothing happened.'; actual = `invalid target ${r.target}`; }
      else {
        const p = await call(cdp, 'locate', id);
        const onMap = t.kind === 'tile' || t.kind === 'figure';
        if (r.action === 'hover') {
          stats.hovers++;
          await move(cdp, p); await sleep(450);
          const hint = onMap ? await call(cdp, 'note') : t.title;
          seen = hint ? `A hint appeared: "${hint}"` : 'No hint appeared.';
          note(hint);
          actual = hint ? `hint "${hint}"` : 'no hint';
        } else {
          stats.clicks++;
          let hint = '';
          if (onMap) { await move(cdp, p); await sleep(350); hint = await call(cdp, 'note'); }
          const stoppedBefore = await call(cdp, 'stopped');
          await click(cdp, p); await sleep(600);
          const after = await call(cdp, 'state');
          actual = diff(s, after);
          if (/How to play/.test(t.label)) stats.openedGuide = true;
          if (/^Tonight/i.test(t.label)) stats.openedForecast = true;
          if (onMap) {
            const note = await call(cdp, 'note');
            if (actual) seen = `${visibleChange(s, after)}${hint ? ` (Just before clicking, a hint said "${hint}".)` : ''}`;
            else if (note && note !== hint) { seen = `A note appeared: "${note}"`; actual = `note "${note}"`; }
            else {
              stats.failedMapClicks++;
              seen = hint ? `It didn't work. The message shown was: "${hint}"` : 'Nothing happened except a small error sound.';
              actual = `REJECTED with ${s.active ?? 'no card'}${hint ? ` ("${hint}")` : ' (no message)'}`;
            }
            await move(cdp, { x: 5, y: 400 });
          } else if (!actual) {
            const o2 = await call(cdp, 'observe', 0);
            if (t.disabled || o2.lines.join() === o.lines.join()) {
              stats.deadClicks++; seen = 'Nothing happened.'; actual = t.disabled ? 'disabled button' : 'no visible change';
            } else { seen = 'The screen changed.'; actual = 'UI changed'; }
          } else seen = visibleChange(s, after);

          if (after.phase === 'NIGHT_PHASE') {
            const unused = { day: s.day, plays: s.plays, path: !!s.path, berries: s.berries, hand: s.hand };
            await sleep(2500);
            const nightImg = await shot(cdp, `night-${s.day}`);
            const defenses = await call(cdp, 'finishNight'); await sleep(1500);
            const stopped = (await call(cdp, 'stopped')) - stoppedBefore;
            const end = await call(cdp, 'state');
            days.push({ ...unused, lost: s.hp - end.hp });
            const watch = ask(`${context()}\nYou just watched the night play out. ${useImages ? 'The attached image is one early moment from it.' : ''} Creatures moved across the map. ${defenses.length ? `You saw these hurting them, most effective first: ${defenses.join(', ')}.` : 'Nothing seemed to hurt them.'} About ${stopped} were stopped. By the end, the number next to the flame icon went from ${s.hp} to ${end.hp}. Reply: {"saw":"<what you think happened and why, max 35 words>"}`, nightImg);
            seen = `Night played out on its own. You watched: ${watch?.saw ?? 'creatures moved across the map'}`;
            actual += `; unused plays=${unused.plays}, unused path=${unused.path}, health ${s.hp}→${end.hp}`;
            nightNote = `- **Night ${s.day}** — player: ${watch?.saw ?? '—'}`;
          }
          if (after.phase !== s.phase || s.choosingRule !== after.choosingRule) await sleep(1200);
        }
      }
      const label = t ? t.label.slice(0, 160) : extra && id === extra ? 'outside panel' : '?';
      last = `You ${r.action === 'hover' ? 'hovered over' : 'clicked'} "${label}" expecting: ${r.expect}. Result: ${seen}`;
      remember(`${when}: ${r.action} "${label.slice(0, 70)}" → ${seen}`);
      log(`- **${when}** (${conf}/5) ${r.action} \`${label}\` — expects: ${r.expect} → _${actual}_${val(r.unclear) ? ` | Unclear: ${r.unclear}` : ''}`);
      if (nightNote) log(nightNote);
    }

    const debrief = ask(`${context()}\nThe session is over. Your friend asks for honest feedback. Base it only on what happened.\nFull log:\n${diary.join('\n').replace(/→ _[^_]*_/g, '')}\n` +
      'Reply: {"would_keep_playing":"yes"|"maybe"|"no","why":"<max 25 words>","hardest_moment":"<max 30 words>","unexplained_words":["..."],"wished_i_was_told":["<max 20 words>","...","..."],"what_was_clear":"<max 25 words>"}');

    let grades = null;
    if (quizzes.length) {
      grades = ask(`Grade a new player's understanding of a game.\nANSWER KEY: ${await answerKey(server)}\nQuestions: ${JSON.stringify(Object.fromEntries(QUIZ))}\n` +
        `Answers: ${JSON.stringify(quizzes)}\nFor each quiz and question give 0 (wrong or no idea), 1 (partly right) or 2 (right). Be fair to plain wording. ` +
        'Reply: {"scores":[{"goal":0,...}, ...one per quiz in order]}');
    }

    s = await call(cdp, 'state');
    const avg = stats.confidence.length ? (stats.confidence.reduce((a, b) => a + b, 0) / stats.confidence.length).toFixed(1) : '–';
    const list = (a) => (Array.isArray(a) && a.length ? a.map((x) => `- ${x}`).join('\n') : '- none');
    const report = [
      `# Clarity playtest — ${style} · seed ${s.seed} · ${s.rule ?? 'no rule'}`, '',
      `- **Model:** \`${model}\``,
      `- **Outcome:** ${outcome}`,
      `- **Actions:** ${stats.clicks} clicks, ${stats.hovers} hovers, ${stats.failedMapClicks} rejected map clicks, ${stats.deadClicks} clicks with no effect, ${stats.surprises} surprises`,
      `- **Average confidence:** ${avg}/5 · Opened How to play: ${stats.openedGuide ? 'yes' : 'no'} · Opened forecast: ${stats.openedForecast ? 'yes' : 'no'}`,
      `- **Calls:** ${calls} (${failures} failed)`, '',
      '| Day | Unused plays | Path unused | Berries left | Health lost |', '| --- | --- | --- | --- | --- |',
      ...days.map((d) => `| ${d.day} | ${d.plays} | ${d.path ? 'yes' : 'no'} | ${d.berries} | ${d.lost} |`), '',
      '## Debrief',
      debrief ? `- **Keep playing:** ${debrief.would_keep_playing} — ${debrief.why}\n- **Hardest moment:** ${debrief.hardest_moment}\n- **Unexplained words:** ${(debrief.unexplained_words ?? []).join(', ')}\n- **Clear:** ${debrief.what_was_clear}\n\nWished they were told:\n${list(debrief.wished_i_was_told)}` : '- no debrief', '',
      '## Understanding checks',
      ...quizzes.flatMap((q, i) => {
        const sc = grades?.scores?.[i] ?? {};
        const total = Object.values(sc).reduce((a, b) => a + Number(b || 0), 0);
        return [`### ${q.when} (${total}/${QUIZ.length * 2})`, ...QUIZ.map(([k]) => `- **${k}** [${sc[k] ?? '?'}]: ${q.answers[k] ?? '—'}`), ''];
      }),
      '## Unclear moments', list(unclear), '',
      '## Diary', ...diary, '',
    ].join('\n');
    writeFileSync(join(outDir, 'report.md'), report);
    writeFileSync(join(outDir, 'data.json'), JSON.stringify({ style, model, outcome, stats, days, debrief, quizzes, grades, unclear }, null, 2));
    console.log(`\nOutcome: ${outcome}\nSaved ${join(outDir, 'report.md')}`);
  } finally {
    cdp.ws.close();
    chrome.kill('SIGTERM');
    await server.close();
    await sleep(500);
    rmSync(sandbox, { recursive: true, force: true });
  }
}

main().catch((e) => { console.error(e); process.exit(1); });
