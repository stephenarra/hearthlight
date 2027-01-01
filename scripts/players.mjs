// What real players do, beside the bots. Downloads play data from the live game's database.
//   npm run players                      the report
//   npm run players -- --since 2027-01-15
//   npm run players -- --who owner       your own runs instead (or "all")
//   npm run players -- --file <export.json> ...   exported runs instead of the live game
//   npm run players -- --run <id>        replay one run, night by night
// The download is kept in balance-reports/players/latest.json. Needs `npx wrangler login` once.
// Env: D1_ARGS (--remote) picks another database, for testing.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { rolldown } from 'rolldown';

const root = fileURLToPath(new URL('..', import.meta.url));
const reports = path.join(root, 'balance-reports');
const PAGE = 400;
const fail = (text) => { console.error(text); process.exit(1); };

let options, files;
try {
  const parsed = parseArgs({ allowPositionals: true, options: { since: { type: 'string', default: '' }, who: { type: 'string', default: 'player' }, file: { type: 'boolean' }, run: { type: 'string' } } });
  options = parsed.values; files = parsed.positionals;
  if (!['player', 'owner', 'all'].includes(options.who)) throw new Error('--who is player, owner or all');
  if (options.since && !/^\d{4}-\d\d-\d\d$/.test(options.since)) throw new Error('--since is a date like 2027-01-15');
  if (options.run && !/^[0-9a-f]{4,16}$/.test(options.run)) throw new Error('--run is an id from the report');
  if (!!options.file !== files.length > 0) throw new Error('--file needs at least one exported file');
} catch (error) { fail(error.message); }

// Anyone can send to the live game, so no text from it may control this terminal.
const clean = (v) => typeof v === 'string' ? v.replace(/[\p{Cc}\p{Cf}]/gu, ' ')
  : Array.isArray(v) ? v.map(clean)
    : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [clean(k), clean(x)])) : v;

function query(sql) {
  const args = ['d1', 'execute', 'DB', ...(process.env.D1_ARGS ?? '--remote').split(' '), '--json', '--command', sql];
  const res = spawnSync(path.join(root, 'node_modules/.bin/wrangler'), args, { cwd: root, encoding: 'utf8', maxBuffer: 1e9, env: { ...process.env, CI: '1', WRANGLER_HIDE_BANNER: 'true' } });
  try { return JSON.parse(res.stdout)[0].results; }
  catch { return fail(`Couldn't read the play data. If you aren't signed in, run: npx wrangler login\n${clean((res.stderr || res.stdout || String(res.error ?? '')).replace(/\x1b\[[\d;]*m/g, '').slice(0, 300))}`); }
}

function download(table) {
  const rows = [];
  for (let last = ''; ;) {
    // Ids are checked before they go back into the query.
    const page = query(`SELECT id, at, seen, who, data FROM ${table} WHERE id > '${last}' ORDER BY id LIMIT ${PAGE}`);
    for (const { id, at, seen, who, data } of page) {
      try { rows.push({ at, seen, who, data: clean(JSON.parse(data)) }); } catch { /* damaged row */ }
      last = /^[0-9a-f]{16}$/.test(id) ? id : fail(`Unexpected id in ${table}`);
    }
    if (page.length < PAGE) return rows;
  }
}

function fromFiles() {
  const visits = new Map(), runs = new Map();
  for (const file of files) {
    const { visit, runs: list } = clean(JSON.parse(fs.readFileSync(file, 'utf8')));
    if (visit) visits.set(visit.id, { at: '', seen: '', who: 'player', data: visit });
    for (const run of list) {
      const info = run.checkpoint.info, at = info?.startedAt ?? run.finishedAt ?? '';
      runs.set(info?.id ?? JSON.stringify(run), { at, seen: run.finishedAt ?? at, who: 'player', data: run });
      // A visit has no time of its own.
      const v = visits.get(info?.visit);
      if (v && at > v.at) v.at = at;
    }
  }
  return { visits: [...visits.values()], runs: [...runs.values()] };
}

const data = options.file ? fromFiles() : { visits: download('visits'), runs: download('runs') };
if (!options.file) {
  const [{ bytes, most }] = query('SELECT bytes, most FROM storage');
  if (bytes > most * 0.8) console.log(`Play data has used ${Math.round(bytes / most * 100)}% of its space. At 100%, nothing new is saved until old data is deleted.\n`);
}
const folder = path.join(reports, 'players');
fs.mkdirSync(folder, { recursive: true });
if (!options.file) fs.writeFileSync(path.join(folder, 'latest.json'), JSON.stringify(data));

if (options.run) {
  const found = data.runs.filter((r) => r.data.checkpoint?.info?.id?.startsWith(options.run));
  if (found.length !== 1) fail(found.length ? 'More than one run starts like that. Give more of the id.' : 'No run with that id.');
  const file = path.join(folder, `${found[0].data.checkpoint.info.id}.json`);
  fs.writeFileSync(file, JSON.stringify({ runs: [found[0].data] }));
  process.exit(spawnSync(process.execPath, [path.join(root, 'scripts/replay-weave.mjs'), file], { cwd: root, stdio: 'inherit' }).status ?? 1);
}

// Every bot result kept from `npm run balance`. The report picks those on the players' rules.
const newest = fs.readdirSync(reports).filter((f) => /^weave-\d{4}-.*\.json$/.test(f)).sort().reverse();
const byRules = new Map();
for (const f of newest) {
  const rows = JSON.parse(fs.readFileSync(path.join(reports, f), 'utf8'));
  if (rows[0]?.rules && !byRules.has(rows[0].rules)) byRules.set(rows[0].rules, rows);
}

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'players-'));
try {
  const bundle = await rolldown({ input: path.join(root, 'scripts/players-report.ts'), platform: 'node' });
  const file = path.join(tmp, 'report.mjs');
  await bundle.write({ file, format: 'esm' });
  await bundle.close();
  const { report } = await import(pathToFileURL(file).href);
  console.log(report(data, [...byRules.values()].flat(), { who: options.file ? 'all' : options.who, since: options.since }));
} finally { fs.rmSync(tmp, { recursive: true, force: true }); }
