#!/usr/bin/env node
/**
 * Zero-dependency asset build runner for the Blender generators.
 *
 * Discovers scripts under assets/blender/{props,landmarks,units,foliage}/*.py,
 * runs them headless via Blender, summarizes public/models/manifest.json,
 * and validates output files against assets/palette.json budgets.
 */

import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(SCRIPT_DIR, '..');
const BLENDER_DIR = path.join(ROOT_DIR, 'assets', 'blender');
const MODELS_DIR = path.join(ROOT_DIR, 'public', 'models');
const MANIFEST_PATH = path.join(MODELS_DIR, 'manifest.json');
const PALETTE_PATH = path.join(ROOT_DIR, 'assets', 'palette.json');
const MACOS_BLENDER_BIN = '/Applications/Blender.app/Contents/MacOS/Blender';

const ASSET_GROUPS = [
  { dir: 'props', assetClass: 'prop' },
  { dir: 'landmarks', assetClass: 'landmark' },
  { dir: 'units', assetClass: 'unit' },
  { dir: 'foliage', assetClass: 'foliage' },
];

function printUsage() {
  console.log(`Usage: node scripts/build-assets.mjs [options]

Options:
  --only <id1,id2>   Build only the specified asset IDs (comma-separated)
  --variant <int>    Forward --variant <int> to Blender generator scripts
  --skip-preview     Forward --skip-preview to Blender generator scripts
  --list             List discovered asset scripts and exit
  --help, -h         Show this help message
`);
}

function parseArgs(argv) {
  const options = {
    only: null,
    variant: null,
    skipPreview: false,
    list: false,
    help: false,
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];

    if (arg === '--help' || arg === '-h') {
      options.help = true;
    } else if (arg === '--list') {
      options.list = true;
    } else if (arg === '--skip-preview') {
      options.skipPreview = true;
    } else if (arg === '--only' || arg.startsWith('--only=')) {
      const raw = arg === '--only' ? argv[++i] : arg.slice('--only='.length);
      if (raw === undefined || raw.trim() === '') {
        throw new Error('Missing value for --only (expected comma-separated asset IDs).');
      }
      const ids = raw
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      if (ids.length === 0) {
        throw new Error('Flag --only did not contain any valid asset IDs.');
      }
      if (!options.only) options.only = new Set();
      for (const id of ids) options.only.add(id);
    } else if (arg === '--variant' || arg.startsWith('--variant=')) {
      const raw = arg === '--variant' ? argv[++i] : arg.slice('--variant='.length);
      if (raw === undefined || !/^-?\d+$/.test(raw.trim())) {
        throw new Error(`Invalid value for --variant: ${raw ?? '(missing)'} (expected an integer).`);
      }
      options.variant = raw.trim();
    } else {
      throw new Error(`Unknown option: ${arg}`);
    }
  }

  return options;
}

function isExecutableFile(filePath) {
  try {
    const stat = fs.statSync(filePath);
    if (!stat.isFile()) return false;
    if (process.platform !== 'win32') {
      fs.accessSync(filePath, fs.constants.X_OK);
    }
    return true;
  } catch {
    return false;
  }
}

function findOnPath(binName) {
  const pathEnv = process.env.PATH || '';
  const dirs = pathEnv.split(path.delimiter).filter(Boolean);
  const candidates = process.platform === 'win32' ? [`${binName}.exe`, binName] : [binName];

  for (const dir of dirs) {
    for (const candidate of candidates) {
      const full = path.join(dir, candidate);
      if (isExecutableFile(full)) return full;
    }
  }
  return null;
}

function discoverBlender() {
  const envBin = process.env.BLENDER_BIN?.trim();
  if (envBin) {
    if (isExecutableFile(envBin)) return envBin;
    const resolvedEnv = !path.isAbsolute(envBin) ? findOnPath(envBin) : null;
    if (resolvedEnv) return resolvedEnv;
    throw new Error(
      `BLENDER_BIN is set to "${envBin}", but it was not found or is not executable.`
    );
  }

  const onPath = findOnPath('blender');
  if (onPath) return onPath;

  if (process.platform === 'darwin' && isExecutableFile(MACOS_BLENDER_BIN)) {
    return MACOS_BLENDER_BIN;
  }

  const checked = [
    'BLENDER_BIN environment variable',
    '"blender" on PATH',
    ...(process.platform === 'darwin' ? [MACOS_BLENDER_BIN] : []),
  ];
  throw new Error(
    `Blender executable not found. Checked: ${checked.join(', ')}.\n` +
      'Install Blender or set BLENDER_BIN=/path/to/blender and retry.'
  );
}

function compareStrings(a, b) {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

function discoverScripts() {
  const scripts = [];

  for (const { dir, assetClass } of ASSET_GROUPS) {
    const groupDir = path.join(BLENDER_DIR, dir);
    let entries;
    try {
      entries = fs.readdirSync(groupDir, { withFileTypes: true });
    } catch (err) {
      if (err && err.code === 'ENOENT') continue;
      throw err;
    }

    const files = entries
      .filter((entry) => entry.isFile() && entry.name.endsWith('.py') && !entry.name.startsWith('_'))
      .map((entry) => entry.name)
      .sort(compareStrings);

    for (const file of files) {
      const fullPath = path.join(groupDir, file);
      scripts.push({
        id: path.basename(file, '.py'),
        assetClass,
        group: dir,
        path: fullPath,
        relPath: path.relative(ROOT_DIR, fullPath),
      });
    }
  }

  return scripts.sort(
    (a, b) => compareStrings(a.group, b.group) || compareStrings(a.id, b.id)
  );
}

function extractManifestEntries(manifest) {
  if (Array.isArray(manifest)) {
    return manifest
      .filter((item) => item && typeof item === 'object')
      .map((item, idx) => ({ id: String(item.id ?? idx), ...item }));
  }

  if (!manifest || typeof manifest !== 'object') {
    return [];
  }

  if (Array.isArray(manifest.assets)) {
    return manifest.assets
      .filter((item) => item && typeof item === 'object')
      .map((item, idx) => ({ id: String(item.id ?? idx), ...item }));
  }

  if (manifest.assets && typeof manifest.assets === 'object') {
    return Object.entries(manifest.assets)
      .filter(([, value]) => value && typeof value === 'object' && !Array.isArray(value))
      .map(([key, value]) => ({ id: String(value.id ?? key), ...value }));
  }

  return Object.entries(manifest)
    .filter(([, value]) => value && typeof value === 'object' && !Array.isArray(value))
    .map(([key, value]) => ({ id: String(value.id ?? key), ...value }));
}

function resolveModelPath(id, entry) {
  const raw = entry.file ?? entry.path ?? entry.glb ?? `${id}.glb`;
  if (typeof raw !== 'string' || raw.trim() === '') {
    return null;
  }

  let normalized = raw.trim().replaceAll('\\', '/');
  for (const prefix of ['public/models/', '/models/', 'models/', './']) {
    if (normalized.startsWith(prefix)) {
      normalized = normalized.slice(prefix.length);
    }
  }

  const resolved = path.resolve(MODELS_DIR, normalized);
  const rel = path.relative(MODELS_DIR, resolved);
  if (rel.startsWith('..') || path.isAbsolute(rel)) {
    return null;
  }
  return { raw, resolved, rel };
}

function countItems(value) {
  if (Array.isArray(value)) return value.length;
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (value && typeof value === 'object') return Object.keys(value).length;
  return 0;
}

function normalizeEntryMetrics(entry, diskPath) {
  const assetClass = String(entry.class ?? entry.assetClass ?? entry.type ?? '-');
  const tris = entry.tris ?? entry.triangles ?? entry.stats?.tris ?? null;
  const drawCalls = entry.drawCalls ?? entry.draw_calls ?? entry.stats?.drawCalls ?? null;

  let sizeKb =
    entry.sizeKb ??
    entry.sizeKB ??
    entry.fileSizeKb ??
    entry.stats?.sizeKb ??
    (typeof entry.bytes === 'number' ? entry.bytes / 1024 : null) ??
    (typeof entry.sizeBytes === 'number' ? entry.sizeBytes / 1024 : null);

  if (sizeKb === null && diskPath) {
    try {
      sizeKb = fs.statSync(diskPath).size / 1024;
    } catch {
      sizeKb = null;
    }
  }

  const sizeVec = Array.isArray(entry.size)
    ? entry.size
    : Array.isArray(entry.bounds?.size)
      ? entry.bounds.size
      : Array.isArray(entry.dimensions)
        ? entry.dimensions
        : Array.isArray(entry.bbox?.size)
          ? entry.bbox.size
          : null;

  let footprint = null;
  if (sizeVec && sizeVec.length >= 3 && Number.isFinite(sizeVec[0]) && Number.isFinite(sizeVec[2])) {
    footprint = Math.max(Math.abs(sizeVec[0]), Math.abs(sizeVec[2]));
  } else if (typeof entry.footprint === 'number' && Number.isFinite(entry.footprint)) {
    footprint = entry.footprint;
  }

  const sockets = countItems(entry.sockets ?? entry.socketCount ?? 0);
  const animNodes = countItems(
    entry.animNodes ?? entry.anim_nodes ?? entry.animNodeCount ?? entry.animations ?? 0
  );

  return {
    id: String(entry.id),
    assetClass,
    tris: typeof tris === 'number' && Number.isFinite(tris) ? tris : null,
    drawCalls: typeof drawCalls === 'number' && Number.isFinite(drawCalls) ? drawCalls : null,
    sizeKb: typeof sizeKb === 'number' && Number.isFinite(sizeKb) ? sizeKb : null,
    footprint,
    sockets,
    animNodes,
  };
}

function formatTable(rows) {
  const columns = [
    { key: 'id', label: 'id', align: 'left' },
    { key: 'assetClass', label: 'class', align: 'left' },
    { key: 'tris', label: 'tris', align: 'right' },
    { key: 'drawCalls', label: 'drawCalls', align: 'right' },
    { key: 'sizeKb', label: 'sizeKb', align: 'right' },
    { key: 'footprint', label: 'footprint', align: 'right' },
    { key: 'sockets', label: 'sockets', align: 'right' },
    { key: 'animNodes', label: 'animNodes', align: 'right' },
  ];

  const stringRows = rows.map((row) => ({
    id: row.id,
    assetClass: row.assetClass,
    tris: row.tris === null ? '-' : String(Math.round(row.tris)),
    drawCalls: row.drawCalls === null ? '-' : String(Math.round(row.drawCalls)),
    sizeKb: row.sizeKb === null ? '-' : row.sizeKb.toFixed(1),
    footprint: row.footprint === null ? '-' : row.footprint.toFixed(3),
    sockets: String(row.sockets),
    animNodes: String(row.animNodes),
  }));

  const widths = columns.map((col) =>
    Math.max(col.label.length, ...stringRows.map((r) => r[col.key].length))
  );

  const renderRow = (record) =>
    columns
      .map((col, idx) =>
        col.align === 'right'
          ? record[col.key].padStart(widths[idx])
          : record[col.key].padEnd(widths[idx])
      )
      .join('  ');

  const header = renderRow(Object.fromEntries(columns.map((c) => [c.key, c.label])));
  const divider = widths.map((w) => '-'.repeat(w)).join('  ');
  const body = stringRows.map(renderRow);
  return [header, divider, ...body].join('\n');
}

function loadBudgets() {
  if (!fs.existsSync(PALETTE_PATH)) return null;
  const palette = JSON.parse(fs.readFileSync(PALETTE_PATH, 'utf8'));
  return palette && typeof palette.budgets === 'object' ? palette.budgets : null;
}

function summarizeAndValidateManifest() {
  if (!fs.existsSync(MANIFEST_PATH)) {
    console.log(`\n[build-assets] No manifest found at ${path.relative(ROOT_DIR, MANIFEST_PATH)}; skipping summary.`);
    return true;
  }

  let manifest;
  try {
    manifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8'));
  } catch (err) {
    console.error(`[build-assets] Failed to parse ${path.relative(ROOT_DIR, MANIFEST_PATH)}: ${err.message}`);
    return false;
  }

  const entries = extractManifestEntries(manifest).sort((a, b) =>
    compareStrings(String(a.id), String(b.id))
  );

  if (entries.length === 0) {
    console.log(`\n[build-assets] Manifest at ${path.relative(ROOT_DIR, MANIFEST_PATH)} contains no asset entries.`);
    return true;
  }

  let budgets = null;
  try {
    budgets = loadBudgets();
  } catch (err) {
    console.error(`[build-assets] Failed to parse ${path.relative(ROOT_DIR, PALETTE_PATH)}: ${err.message}`);
    return false;
  }

  const rows = [];
  const errors = [];

  for (const entry of entries) {
    const id = String(entry.id);
    const modelLoc = resolveModelPath(id, entry);
    let diskExists = false;

    if (!modelLoc) {
      errors.push(`${id}: invalid model path outside public/models/`);
    } else {
      try {
        diskExists = fs.statSync(modelLoc.resolved).isFile();
      } catch {
        diskExists = false;
      }
      if (!diskExists) {
        errors.push(`${id}: missing model file at public/models/${modelLoc.rel}`);
      }
    }

    const metrics = normalizeEntryMetrics(entry, diskExists ? modelLoc.resolved : null);
    rows.push(metrics);

    const budget = budgets?.[metrics.assetClass];
    if (budget) {
      if (metrics.tris !== null && typeof budget.maxTris === 'number' && metrics.tris > budget.maxTris) {
        errors.push(`${id} (${metrics.assetClass}): tris ${metrics.tris} exceeds budget ${budget.maxTris}`);
      }
      if (metrics.sizeKb !== null && typeof budget.maxKb === 'number' && metrics.sizeKb > budget.maxKb) {
        errors.push(
          `${id} (${metrics.assetClass}): sizeKb ${metrics.sizeKb.toFixed(1)} exceeds budget ${budget.maxKb}`
        );
      }
      if (
        metrics.footprint !== null &&
        typeof budget.maxFootprint === 'number' &&
        metrics.footprint > budget.maxFootprint
      ) {
        errors.push(
          `${id} (${metrics.assetClass}): footprint ${metrics.footprint.toFixed(3)} exceeds budget ${budget.maxFootprint}`
        );
      }
    }
  }

  console.log('\n[build-assets] Manifest Summary');
  console.log(formatTable(rows));

  if (errors.length > 0) {
    console.error('\n[build-assets] Validation failed:');
    for (const msg of errors) {
      console.error(`  - ${msg}`);
    }
    return false;
  }

  console.log(`\n[build-assets] Validated ${entries.length} asset(s) against disk and palette budgets.`);
  return true;
}

function main() {
  let options;
  try {
    options = parseArgs(process.argv.slice(2));
  } catch (err) {
    console.error(`[build-assets] ${err.message}`);
    printUsage();
    process.exit(1);
  }

  if (options.help) {
    printUsage();
    return;
  }

  const allScripts = discoverScripts();

  if (options.list) {
    if (allScripts.length === 0) {
      console.log('No asset scripts found under assets/blender/{props,landmarks,units,foliage}/*.py');
      return;
    }
    const idWidth = Math.max(...allScripts.map((s) => s.id.length));
    const classWidth = Math.max(...allScripts.map((s) => s.assetClass.length));
    for (const script of allScripts) {
      console.log(
        `${script.id.padEnd(idWidth)}  ${script.assetClass.padEnd(classWidth)}  ${script.relPath}`
      );
    }
    return;
  }

  let selected = allScripts;
  if (options.only) {
    const discoveredIds = new Set(allScripts.map((s) => s.id));
    const missing = [...options.only].filter((id) => !discoveredIds.has(id)).sort(compareStrings);
    if (missing.length > 0) {
      const available = allScripts.map((s) => s.id).join(', ') || '(none)';
      console.error(
        `[build-assets] Unknown asset ID(s) in --only: ${missing.join(', ')}. Available: ${available}`
      );
      process.exit(1);
    }
    selected = allScripts.filter((s) => options.only.has(s.id));
  }

  if (selected.length === 0) {
    console.log('[build-assets] No asset scripts found under assets/blender/{props,landmarks,units,foliage}/*.py');
    if (!summarizeAndValidateManifest()) {
      process.exit(1);
    }
    return;
  }

  let blenderBin;
  try {
    blenderBin = discoverBlender();
  } catch (err) {
    console.error(`[build-assets] ${err.message}`);
    process.exit(1);
  }

  const forwardedArgs = [];
  if (options.variant !== null) {
    forwardedArgs.push('--variant', options.variant);
  }
  if (options.skipPreview) {
    forwardedArgs.push('--skip-preview');
  }

  console.log(`[build-assets] Using Blender: ${blenderBin}`);
  console.log(`[build-assets] Building ${selected.length} asset(s)...`);

  for (let i = 0; i < selected.length; i++) {
    const script = selected[i];
    console.log(
      `\n[build-assets] (${i + 1}/${selected.length}) ${script.id} [${script.assetClass}] -> ${script.relPath}`
    );

    const result = spawnSync(
      blenderBin,
      ['--background', '--python', script.path, '--', ...forwardedArgs],
      { stdio: 'inherit' }
    );

    if (result.error) {
      console.error(`[build-assets] Failed to start Blender for ${script.id}: ${result.error.message}`);
      process.exit(1);
    }
    if (result.status !== 0) {
      const reason = result.signal ? `signal ${result.signal}` : `exit code ${result.status}`;
      console.error(`[build-assets] Blender failed for ${script.id} (${reason}). Aborting.`);
      process.exit(result.status || 1);
    }
  }

  if (!summarizeAndValidateManifest()) {
    process.exit(1);
  }
}

main();
