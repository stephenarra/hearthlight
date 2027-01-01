// Clarity playtest: an LLM playing someone who doesn't play video games drives
// the real game in headless Chrome. It sees screenshots and visible text only.
//
//   npm run playtest:clarity -- --style jumper|reader [--seed N]
//     [--model provider/model] [--max-calls 90] [--max-days 4] [--no-images] [--dry-run]
//
// The model is called through the `opencode` command. --dry-run plays one fixed
// day and night without a model, and prints what the player would be shown.
// Env: APP_PORT and CDP_PORT pin the dev server and Chrome ports (random otherwise).
// The report goes to balance-reports/clarity-*/.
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
  ['forecast', 'What does the game say will happen tonight, and could you change it?'],
  ['path', 'Why would you care what shape the path takes?'],
  ['lift', 'Can you change the path you already have? How?'],
  ['plays', 'How much can you do in one day?'],
  ['light', 'Why is part of the map colored and part pale? What are lanterns for?'],
  ['repeat', 'Does it matter which buildings you use, or in what order?'],
  ['ground', 'What do the thorny bushes and the raised rocky ground do?'],
  ['raider', 'Is there anything special about who is coming in this game?'],
  ['relics', 'What are the two old pieces of tree with signs for? Would you rather have one than the other?'],
  ['beehive', 'Where is a good place for a Beehive, and where is a bad one?'],
  ['modifier', 'Does this run have a special modifier that changes the rules?'],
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
    server: { port: Number(process.env.APP_PORT) || 5300 + Math.floor(Math.random() * 500), host: '127.0.0.1', hmr: false },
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
  const cdpPort = Number(process.env.CDP_PORT) || 0;
  const chrome = spawn(process.env.CHROME_PATH ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', [
    '--headless=new', `--user-data-dir=${profile}`, `--remote-debugging-port=${cdpPort}`, '--window-size=1280,800',
    '--mute-audio', '--ignore-gpu-blocklist', '--use-gl=angle', '--use-angle=metal', '--enable-unsafe-swiftshader',
    '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--no-first-run', 'about:blank',
  ], { stdio: 'ignore' });
  process.on('exit', () => chrome.kill('SIGTERM'));
  for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => process.exit(1));
  // With a random port, Chrome writes the one it picked into its profile.
  let page;
  for (let i = 0; i < 100 && !page; i++) {
    await sleep(150);
    try {
      const port = cdpPort || readFileSync(join(profile, 'DevToolsActivePort'), 'utf8').split('\n')[0];
      page = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find((t) => t.type === 'page');
    } catch { /* Chrome is still starting */ }
  }
  const cdp = new Cdp(page.webSocketDebuggerUrl);
  await cdp.send('Page.enable');
  await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
  await cdp.send('Page.addScriptToEvaluateOnNewDocument', { source: readFileSync(resolve('scripts/clarity-playtest-page.js'), 'utf8') });
  await cdp.send('Page.navigate', { url });
  await waitFor(cdp, `!!window.__CLARITY_ENGINE__ && !!document.querySelector('.hud-btn-play')`);
  return { server, chrome, cdp };
}

// The answer key is built from the game's own text and numbers so it can't drift from the rules.
async function answerKey(server) {
  const { createElement } = await import('react');
  const { renderToStaticMarkup } = await import('react-dom/server');
  const load = (path) => server.ssrLoadModule(`/src/${path}`);
  const [{ Guide }, rules] = [await load('ui/GameSheets.tsx'), await load('game/rules.ts')];
  const guide = renderToStaticMarkup(createElement(Guide)).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
  const buildings = Object.entries(rules.BUILDINGS).map(([k, b]) => `${k} reaches ${b.reach} tiles and hits for ${b.damage}`).join(', ');
  const key = `${guide} Buildings: ${buildings}. Bosses come mid-run and on the last night. ` +
    'The top of the screen shows the day, the Fire health, which relic is awake, the modifier if the run has one, and a forecast for tonight: who is coming, ' +
    'and for each kind whether they will be stopped or how much more damage they need. Changing the path or buildings changes the forecast.';
  // What was true on the screen at the moment of a quiz.
  const truth = (s) => [
    ...s.falls.map((f) => `${f.count} ${rules.getEnemyName(f.kind, f.count)}: ${f.at ? 'will be stopped' : `will reach the Fire, each needs ${rules.damageShort(f)} more damage`}`),
    `This game's special raider: ${rules.SPECIAL_RAIDER_NAME[s.raider]}. ${rules.SPECIAL_RAIDER_ADVICE[s.raider]}`,
    s.relicAwake ? `The relic awake this run: ${rules.RELICS[s.relicAwake].name}. ${rules.RELICS[s.relicAwake].text}` : 'No relic is awake yet.',
    s.modifier ? `This run's modifier: ${rules.MODIFIERS[s.modifier].name}. ${rules.MODIFIERS[s.modifier].text}` : 'This run uses standard rules.',
  ].join(' ');
  return { key, truth };
}

// ---------- session ----------
const screenText = (o) => [...(o.modal ? [o.modal] : []), 'SCREEN TEXT (bracketed numbers are things you can point at):', ...o.lines,
  ...(o.map.length ? ['', 'MAP:', ...o.map] : [])].join('\n');

// A short note for the log of what an action did.
function diff(a, b) {
  if (a.phase !== b.phase) return `${a.phase}→${b.phase}`;
  const out = [];
  if (b.pathLen > a.pathLen) out.push('path laid');
  if (b.pathLen < a.pathLen) out.push('path end picked up');
  if (b.plays < a.plays) out.push(`played ${a.active}`);
  if (a.hitView !== b.hitView) out.push(`hit marks: ${b.hitView}`);
  if (a.active !== b.active && !out.length) out.push(`selected ${b.active}`);
  return out.join(', ');
}

// What a person watching the screen would notice after an action.
function visibleChange(a, b) {
  if (a.phase !== b.phase) return 'A new screen appeared.';
  const out = [];
  if (b.pathLen > a.pathLen) out.push('The path got one tile longer.');
  if (b.pathLen < a.pathLen) out.push('The end of the path was picked up, so it got shorter.');
  if (b.buildings > a.buildings) out.push(`"${a.active}" appeared where you clicked.`);
  if (b.plays < a.plays) out.push(`"plays left" went from ${a.plays} to ${b.plays}, and the card left your hand.`);
  if (a.hitView !== b.hitView) out.push('Marks on the path changed.');
  if (b.active && a.active !== b.active) out.push(`The "${b.active}" card is now highlighted.`);
  return out.join(' ') || 'The screen changed.';
}

async function main() {
  const { server, chrome, cdp } = await launch();
  const diary = [], memory = [], losses = [], quizzes = [], unclear = [], days = [];
  const stats = { clicks: 0, hovers: 0, failedMapClicks: 0, deadClicks: 0, surprises: 0, openedGuide: false, openedForecast: false, confidence: [] };
  const rules = await answerKey(server);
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
    quizzes.push({ when, truth: rules.truth(s), answers: a ?? {} });
  };

  try {
    if (seed) {
      // Random maps and seeds open after a win, and Play starts the last pick.
      await cdp.eval(`localStorage.setItem('game.best', JSON.stringify({ bestDay: 9, bestFireHp: 5, totalWins: 1, dailyBestDay: {}, mapBestDay: {} })); localStorage.setItem('game.choice', JSON.stringify({ seed: ${Number(seed)}, modifier: null })); location.reload();`);
      await waitFor(cdp, `[...document.querySelectorAll('button')].some(b => b.textContent.trim() === 'Play')`);
      await clickText(cdp, 'button', 'Play');
    }
    await sleep(800);
    s = await call(cdp, 'state');
    console.log(`Clarity playtest: style=${style} seed=${s.seed} model=${model}`);

    if (dryRun) {
      const dump = async (n) => { await sleep(1200); const o = await call(cdp, 'observe', 1); console.log(`\n=== ${n} ===\n${screenText(o)}`); await shot(cdp, n); return o; };
      const press = async (find) => {
        const o = await call(cdp, 'observe', 1);
        const t = o.targets.find(find);
        if (!t) throw new Error(`dry run: nothing to click for ${find}`);
        await click(cdp, await call(cdp, 'locate', t.id));
        await sleep(600);
        console.log(`CLICK ${t.label} => ${diff(s, s = await call(cdp, 'state')) || 'no change'}`);
      };
      if (s.phase === 'TITLE') {
        await dump('title');
        await press((t) => t.label.trim() === 'Play');
      }
      await dump('day');
      while (/"?1 of 3/.test((await call(cdp, 'observe', 1)).lines.join(' '))) await press((t) => t.marked);
      await press((t) => /^\(picture\) (?!Path)/.test(t.label)); // any card but the path
      await press((t) => t.marked);
      await press((t) => /×\d/.test(t.label));
      await press((t) => /^Tonight/.test(t.label));
      await dump('forecast');
      await call(cdp, 'closePopover');
      await press((t) => t.label.includes('Start night'));
      await sleep(1500);
      await call(cdp, 'finishNight');
      s = await call(cdp, 'state');
      await sleep(4000); // the dawn window ignores clicks until the sun is up
      await dump('dawn');
      await press((t) => t.label.includes('Next day'));
      console.log(`\nANSWER KEY: ${rules.key}\nNOW: ${rules.truth(s)}`);
      return;
    }

    let stepsToday = 0, lastDay = '', quizzed = new Set(), started = false;
    for (let step = 1; ; step++) {
      s = await call(cdp, 'state');
      if (s.phase === 'TITLE' && started) { outcome = 'Quit to the title screen'; break; }
      if (s.phase !== 'TITLE') started = true;
      // The first loss is a screen like any other, so the player can read it and choose to retry.
      if (s.phase === 'GAME_OVER' && !losses.length) {
        await sleep(1500);
        const o = await call(cdp, 'observe', step);
        losses.push({ day: s.day, screen: o.lines });
        await shot(cdp, 'loss');
        const a = ask(`${context()}\n${screenText(o)}\n\nYou just lost. Reply: {"why_lost":"<in your own words, why did you lose? max 35 words>","differently":"<what would you do differently, if anything? max 35 words>","feeling":"<max 12 words>"}`, join(outDir, 'loss.jpg'));
        losses[0].answers = a;
      } else if (losses.length && s.phase === 'DAY_PHASE' && !losses[0].wentTo) losses[0].wentTo = `day ${s.day}`;
      if (s.phase === 'VICTORY' || (s.phase === 'GAME_OVER' && losses[0].left)) {
        await sleep(1200);
        const o = await call(cdp, 'observe', step);
        await shot(cdp, 'end');
        remember(`The game ended. The screen said: ${o.lines.join(' / ')}`);
        outcome = `${s.phase} on night ${s.day}: ${[...new Set([s.result, s.defense])].join(' ')}`;
        break;
      }
      if (losses.length && s.phase !== 'GAME_OVER') losses[0].left = true;
      if (s.phase === 'DAY_PHASE' && s.day > maxDays) { outcome = `Reached the day limit (survived ${maxDays} nights, ${s.hp}/${s.maxHp} health)`; break; }
      if (calls >= maxCalls) { outcome = `Hit the call limit on day ${s.day} (${s.hp}/${s.maxHp} health)`; break; }
      const progress = `${s.phase}:${s.day}:${s.plays}:${s.pathLeft}:${s.liftsLeft}`;
      if (progress !== lastDay) { lastDay = progress; stepsToday = 0; }
      if (++stepsToday > 30) { outcome = `Stuck on day ${s.day} after 30 actions without progress`; break; }

      const o = await call(cdp, 'observe', step * 7919 + s.day);
      if (o.modal) {
        for (const l of o.lines) if (!l.startsWith('[')) note(l.slice(0, 400));
      }
      const img = await shot(cdp, `step-${String(step).padStart(3, '0')}`);
      const planning = s.phase === 'DAY_PHASE' && !o.modal;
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
      const when = s.phase === 'TITLE' ? 'Title' : s.phase === 'DAWN_PHASE' ? `Dawn ${s.day}` : `D${s.day}`;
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
        const onMap = t.kind === 'tile';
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
            const unused = { day: s.day, plays: s.plays, pathLeft: s.pathLeft, hand: s.hand, pathLen: s.pathLen, litPath: s.litPath, relic: s.relicAwake, buildings: s.buildings };
            await sleep(2500);
            const nightImg = await shot(cdp, `night-${s.day}`);
            await call(cdp, 'finishNight'); await sleep(1500);
            const seenHurting = { acorn: 'wooden towers throwing acorns', hive: 'bees stinging', bramble: 'thorny bushes on the path', light: 'small flames where the path is lit' };
            const defenses = s.hurts.map((k) => seenHurting[k]);
            const stopped = (await call(cdp, 'stopped')) - stoppedBefore;
            const end = await call(cdp, 'state');
            days.push({ ...unused, lost: s.hp - end.hp });
            const watch = ask(`${context()}\nYou just watched the night play out. ${useImages ? 'The attached image is one early moment from it.' : ''} Creatures moved across the map. ${defenses.length ? `You saw these hurting them: ${defenses.join(', ')}.` : 'Nothing seemed to hurt them.'} About ${stopped} were stopped. By the end, the number next to the flame icon went from ${s.hp} to ${end.hp}. Reply: {"saw":"<what you think happened and why, max 35 words>"}`, nightImg);
            seen = `Night played out on its own. You watched: ${watch?.saw ?? 'creatures moved across the map'}`;
            actual += `; unused plays=${unused.plays}, unused path=${unused.pathLeft}, health ${s.hp}→${end.hp}`;
            nightNote = `- **Night ${s.day}** — player: ${watch?.saw ?? '—'}`;
          }
          if (after.phase !== s.phase) await sleep(1200);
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
      grades = ask(`Grade a new player's understanding of a game.\nANSWER KEY: ${rules.key}\nQuestions: ${JSON.stringify(Object.fromEntries(QUIZ))}\n` +
        `Answers, each with what was true on screen at that moment ("truth"): ${JSON.stringify(quizzes)}\nFor each quiz and question give 0 (wrong or no idea), 1 (partly right) or 2 (right). Be fair to plain wording. ` +
        'Reply: {"scores":[{"goal":0,...}, ...one per quiz in order]}');
    }

    s = await call(cdp, 'state');
    const avg = stats.confidence.length ? (stats.confidence.reduce((a, b) => a + b, 0) / stats.confidence.length).toFixed(1) : '–';
    const list = (a) => (Array.isArray(a) && a.length ? a.map((x) => `- ${x}`).join('\n') : '- none');
    const report = [
      `# Clarity playtest: ${style} · seed ${s.seed} · ${s.raider} · ${s.modifier ?? 'no modifier'}`, '',
      `- **Model:** \`${model}\``,
      `- **Outcome:** ${outcome}`,
      `- **Actions:** ${stats.clicks} clicks, ${stats.hovers} hovers, ${stats.failedMapClicks} rejected map clicks, ${stats.deadClicks} clicks with no effect, ${stats.surprises} surprises`,
      `- **Average confidence:** ${avg}/5 · Opened How to play: ${stats.openedGuide ? 'yes' : 'no'} · Opened forecast: ${stats.openedForecast ? 'yes' : 'no'}`,
      `- **Calls:** ${calls} (${failures} failed)`, '',
      '| Day | Unused plays | Path tiles not laid | Path length | Lit | Relic | Health lost |', '| --- | --- | --- | --- | --- | --- | --- |',
      ...days.map((d) => `| ${d.day} | ${d.plays} | ${d.pathLeft} | ${d.pathLen} | ${d.litPath} | ${d.relic ?? '–'} | ${d.lost} |`), '',
      '## Debrief',
      debrief ? `- **Keep playing:** ${debrief.would_keep_playing} — ${debrief.why}\n- **Hardest moment:** ${debrief.hardest_moment}\n- **Unexplained words:** ${(debrief.unexplained_words ?? []).join(', ')}\n- **Clear:** ${debrief.what_was_clear}\n\nWished they were told:\n${list(debrief.wished_i_was_told)}` : '- no debrief', '',
      ...losses.flatMap((l) => ['## First loss', `- **Day:** ${l.day} · **Then went to:** ${l.wentTo ?? 'nowhere'}`, `- **Why they lost:** ${l.answers?.why_lost ?? '—'}`, `- **Next time:** ${l.answers?.differently ?? '—'}`, `- **Feeling:** ${l.answers?.feeling ?? '—'}`, `- **Screen:** ${l.screen.join(' / ')}`, '']),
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
    writeFileSync(join(outDir, 'data.json'), JSON.stringify({ style, model, outcome, stats, days, debrief, quizzes, grades, unclear, losses }, null, 2));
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
