import { spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { GRID_SIZE, HIGH_GROUND_ELEVATION } from '../src/game/constants';
import { isTileLitByPosition } from '../src/game/network';
import { TRAIL_KEEPERS, TRAIL_KEEPER_IDS, TRAIL_RELIC_SPECS } from '../src/game/trailRules';
import { TrailSim } from '../src/game/trailSim';
import type { GridPos } from '../src/game/types';
import type { TrailKeeperId } from '../src/game/trailTypes';

interface Args {
  seed: number;
  keeper: TrailKeeperId;
  model: string;
  maxCalls: number;
  saveDir: string;
}

function parseArgs(argv: string[]): Args {
  const get = (flag: string): string | undefined => {
    const idx = argv.indexOf(flag);
    return idx >= 0 ? argv[idx + 1] : undefined;
  };
  const seed = Number(get('--seed') ?? '1');
  const rawKeeper = (get('--keeper') ?? 'badger') as TrailKeeperId;
  const keeper = TRAIL_KEEPER_IDS.includes(rawKeeper) ? rawKeeper : 'badger';
  const model = get('--model') ?? 'opencode-go/claude-haiku-5-5';
  const maxCalls = Number(get('--max-calls') ?? '75');
  return {
    seed: Number.isFinite(seed) ? seed : 1,
    keeper,
    model,
    maxCalls: Number.isFinite(maxCalls) && maxCalls > 0 ? maxCalls : 75,
    saveDir: resolve('balance-reports'),
  };
}

interface ActionOption {
  id: number;
  label: string;
  kind: 'place' | 'pocket' | 'skip' | 'buy' | 'relight' | 'bell' | 'draft' | 'draft_skip';
  pos?: GridPos;
  draftIndex?: number;
}

interface LlmReply {
  choice: number;
  reason: string;
  confused: string;
  tokensIn: number;
  tokensOut: number;
  cacheRead: number;
  ms: number;
  rawError?: string;
}

function renderAsciiMap(sim: TrailSim): string {
  const thTips = new Map<string, string>();
  const thBody = new Map<string, string>();
  sim.trailheads.forEach((th, idx) => {
    th.tiles.forEach((p, i) => {
      const k = `${p.x},${p.y}`;
      if (i === 0) thTips.set(k, String(idx + 1));
      else thBody.set(k, idx === 0 ? 'a' : idx === 1 ? 'b' : 't');
    });
  });

  const header = '   ' + Array.from({ length: GRID_SIZE }, (_, x) => x).join(' ');
  const rows: string[] = [header];
  for (let y = 0; y < GRID_SIZE; y++) {
    const cells: string[] = [];
    for (let x = 0; x < GRID_SIZE; x++) {
      const k = `${x},${y}`;
      const t = sim.grid[y][x];
      if (t.tileId === 'hearth') cells.push('H');
      else if (thTips.has(k)) cells.push(thTips.get(k)!);
      else if (t.tileId === 'bridge') cells.push('=');
      else if (thBody.has(k)) cells.push(thBody.get(k)!);
      else if (t.tileId === 'lantern_post') cells.push(t.isSnuffed ? 'x' : 'L');
      else if (t.tileId === 'squirrel_belfry') cells.push('A');
      else if (t.tileId === 'bee_hive') cells.push('B');
      else if (t.tileId === 'berry_patch') cells.push('P');
      else if (t.tileId === 'cottage') cells.push('c');
      else if (t.landmarkId) {
        const lm = sim.landmarks.find((l) => l.gridPos.x === x && l.gridPos.y === y);
        cells.push(lm?.isLit ? '*' : 'M');
      } else if (t.isCliff) cells.push('#');
      else if (t.terrain === 'creek') cells.push('~');
      else if (t.elevation >= HIGH_GROUND_ELEVATION) cells.push(isTileLitByPosition(sim.grid, { x, y }) ? 'G' : '^');
      else if (t.isRichSoil) cells.push('r');
      else if (isTileLitByPosition(sim.grid, { x, y })) cells.push(':');
      else cells.push('.');
    }
    rows.push(`${String(y).padStart(2)} ${cells.join(' ')}`);
  }
  return rows.join('\n');
}

function describeWave(sim: TrailSim): string {
  const counts: Record<string, number> = {};
  for (const g of sim.wavePlan.groups) {
    for (const [k, v] of Object.entries(g.enemyCounts)) {
      if ((v ?? 0) > 0) counts[k] = (counts[k] ?? 0) + (v ?? 0);
    }
  }
  const list = Object.entries(counts)
    .map(([k, v]) => `${k}×${v}`)
    .join(', ');
  const title = sim.wavePlan.nightTitle ? ` (${sim.wavePlan.nightTitle})` : '';
  return `Night ${sim.day}${title}: ${list || 'none'}`;
}

function buildDayOptions(sim: TrailSim): ActionOption[] {
  const snap = sim.getTrailSnapshot();
  const options: ActionOption[] = [];
  let nextId = 1;

  // 1. Legal placements for active card, with actual hover hints!
  const card = sim.activeCard;
  if (card) {
    const rawPlaces: { pos: GridPos; hints: string[]; score: number }[] = [];
    for (let y = 0; y < GRID_SIZE; y++) {
      for (let x = 0; x < GRID_SIZE; x++) {
        const pos = { x, y };
        const check = sim.canPlaceTrailCard(pos, card);
        if (!check.valid) continue;
        sim.setHoveredTile(pos);
        const hints = sim.hoverInfo?.hints ?? [];
        const score =
          (hints.some((h) => h.includes('Lights ')) ? 5 : 0) +
          (hints.some((h) => h.includes('Loop')) ? 4 : 0) +
          (hints.some((h) => h.includes('Bridge')) ? 3 : 0) +
          (hints.some((h) => h.includes('Corner')) ? 3 : 0) +
          (hints.some((h) => h.includes('Rich Soil') || h.includes('Creek')) ? 3 : 0) +
          (hints.some((h) => h.includes('High Ground') || h.includes('double')) ? 3 : 0) +
          hints.length * 0.5;
        rawPlaces.push({ pos, hints, score });
      }
    }
    sim.setHoveredTile(null);
    rawPlaces.sort((a, b) => b.score - a.score || a.pos.y - b.pos.y || a.pos.x - b.pos.x);
    for (const p of rawPlaces.slice(0, 18)) {
      const hintStr = p.hints.length > 0 ? ` — ${p.hints.join('; ')}` : '';
      options.push({
        id: nextId++,
        kind: 'place',
        pos: p.pos,
        label: `Place ${card.name} at (${p.pos.x},${p.pos.y})${hintStr}`,
      });
    }
  }

  // 2. Relight any snuffed lantern if affordable.
  for (let y = 0; y < GRID_SIZE; y++) {
    for (let x = 0; x < GRID_SIZE; x++) {
      const t = sim.grid[y][x];
      if (t.tileId === 'lantern_post' && t.isSnuffed && sim.berries >= snap.relightCost) {
        options.push({
          id: nextId++,
          kind: 'relight',
          pos: { x, y },
          label: `Relight snuffed Lantern at (${x},${y}) (cost ${snap.relightCost} berries)`,
        });
      }
    }
  }

  // 3. Pocket / Swap (label unplaceable pocket state clearly to avoid ping-pong swaps).
  if (snap.pocketCard === null && card && sim.berries >= snap.pocketCost && !snap.activeCardUnplaceable) {
    options.push({
      id: nextId++,
      kind: 'pocket',
      label: `Pocket "${card.name}" for later (cost ${snap.pocketCost} berry)`,
    });
  } else if (snap.pocketCard !== null) {
    const pocketHasSpot = (() => {
      for (let y = 0; y < GRID_SIZE; y++) {
        for (let x = 0; x < GRID_SIZE; x++) {
          if (sim.canPlaceTrailCard({ x, y }, snap.pocketCard!).valid) return true;
        }
      }
      return false;
    })();
    if (pocketHasSpot) {
      options.push({
        id: nextId++,
        kind: 'pocket',
        label: `Swap active card with pocketed "${snap.pocketCard.name}" (free)`,
      });
    }
  }

  // 4. Skip active card.
  if (card && (snap.activeCardUnplaceable || sim.berries >= snap.skipCost)) {
    const costText = snap.activeCardUnplaceable ? 'FREE — unplaceable' : `cost ${snap.skipCost} berries`;
    options.push({
      id: nextId++,
      kind: 'skip',
      label: `Skip "${card.name}" (${costText})`,
    });
  }

  // 5. Buy extra card (available when queue is empty or player has berries).
  if (sim.berries >= snap.buyTileCost && !card) {
    options.push({
      id: nextId++,
      kind: 'buy',
      label: `Buy +1 extra card to place today (cost ${snap.buyTileCost} berries)`,
    });
  }

  // 6. Ring Bell once queue is empty.
  if (!card) {
    options.push({
      id: nextId++,
      kind: 'bell',
      label: `Ring Bell to start ${describeWave(sim)}`,
    });
  }

  return options;
}

function buildDayPrompt(sim: TrailSim, options: ActionOption[]): string {
  const snap = sim.getTrailSnapshot();
  const keeper = TRAIL_KEEPERS[sim.keeperId];
  const thLines = snap.trailheads.map((th, i) => {
    const status = th.active ? 'active' : `dormant, wakes Day ${th.activatesOnDay}`;
    return `Trail #${i + 1}: tip=(${th.tiles[0].x},${th.tiles[0].y}), len=${th.tiles.length}, corners=${th.corners}, ${status}${th.sealed ? ', SEALED' : ''}`;
  });
  const relicList = snap.relics.length
    ? snap.relics.map((id) => TRAIL_RELIC_SPECS[id].name).join(', ')
    : 'none';
  const lmList = snap.landmarks
    .map((l) => `${l.name}@(${l.gridPos.x},${l.gridPos.y})[${l.isLit ? 'LIT' : 'dark'}: ${l.description}]`)
    .join(' | ');
  const activeText = snap.activeCard
    ? `Active card (${snap.queueRemaining}/${snap.queueTotal} left): ${snap.activeCard.name} — ${snap.activeCard.shortDesc}`
    : `Queue done (${snap.queueTotal}/${snap.queueTotal} placed): buy +1 tile or Ring Bell`;
  const upcoming = snap.upcomingCards.map((c) => c.name).join(', ') || 'none';
  const pocket = snap.pocketCard ? snap.pocketCard.name : 'empty';

  return [
    'You are playing Trailcraft (a cozy 9-night tile-defense roguelite). Play to win, and note anything confusing about rules/hints.',
    'Do NOT use any tools. Reply with ONE JSON object ONLY: {"choice":<id>,"reason":"<max 18 words>","confused":"<max 18 words or empty string>"}',
    '',
    `STATE: Day ${snap.day}/${snap.maxDays} | Map: ${snap.mapArchetype} | Keeper: ${keeper.name} (${keeper.shortDesc})`,
    `HP: ${snap.hearthHp}/${snap.hearthMaxHp} | Berries: ${snap.berries} (+${snap.estimatedIncome} est. at Dawn) | Loops: ${snap.loopCount} | Bridges: ${snap.bridgeCount} | Relics: ${relicList}`,
    `WAVE: ${describeWave(sim)}`,
    thLines.join(' | '),
    `Landmarks: ${lmList}`,
    activeText,
    `Next in queue: ${upcoming} | Pocket: ${pocket}`,
    '',
    'MAP (H=Hearth 1/2=Trailhead tip a/b=trail ==bridge ~=creek #=cliff ^=high ground G=lit high ground L=lantern x=snuffed A=Acorn B=Hive P=Patch M=dark landmark *=lit landmark r=rich soil c=cottage :=lit empty .=unlit empty):',
    renderAsciiMap(sim),
    '',
    'LEGAL ACTIONS:',
    ...options.map((o) => `${o.id}: ${o.label}`),
    '',
    'Pick ONE option id. Output JSON only.',
  ].join('\n');
}

function buildDawnPrompt(sim: TrailSim, options: ActionOption[]): string {
  const snap = sim.getTrailSnapshot();
  const r = snap.dawnReport;
  const reportLine = r
    ? `Earned +${r.totalEarned} berries (base ${r.baseIncome}, patches ${r.patchYield}, creek +${r.creekBonus}, rich +${r.richSoilBonus}, loop +${r.loopBonus}, watermill +${r.watermillBonus}, millwheel +${r.millwheelBonus}, crowTithe +${r.crowTitheBonus}); snuffed=${r.lanternsSnuffed}, raided=${r.patchesRaided}.`
    : '';
  return [
    'You are playing Trailcraft — DAWN DRAFT. Do NOT use any tools.',
    'Reply with ONE JSON object ONLY: {"choice":<id>,"reason":"<max 18 words>","confused":"<max 18 words or empty string>"}',
    '',
    `STATE: After Day ${snap.day - 1} -> entering Day ${snap.day}/${snap.maxDays} | HP: ${snap.hearthHp}/${snap.hearthMaxHp} | Berries: ${snap.berries}`,
    `Next Wave: ${describeWave(sim)}`,
    reportLine,
    `Relics: ${snap.relics.map((id) => TRAIL_RELIC_SPECS[id].name).join(', ') || 'none'}`,
    '',
    'DRAFT OPTIONS:',
    ...options.map((o) => `${o.id}: ${o.label}`),
    '',
    'Pick ONE option id. Output JSON only.',
  ].join('\n');
}

function callOpenCode(model: string, prompt: string, validIds: Set<number>): LlmReply {
  const t0 = Date.now();
  const res = spawnSync(
    'opencode',
    ['run', '--archived', '--format', 'json', '--model', model, prompt],
    { encoding: 'utf8', timeout: 30_000 },
  );
  const ms = Date.now() - t0;
  let text = '';
  let tokensIn = 0;
  let tokensOut = 0;
  let cacheRead = 0;
  for (const line of (res.stdout || '').split('\n')) {
    if (!line.trim()) continue;
    try {
      const evt = JSON.parse(line);
      if (evt.type === 'text' && typeof evt.part?.text === 'string') {
        text += evt.part.text;
      } else if (evt.type === 'step_finish' && evt.part?.tokens) {
        tokensIn += Number(evt.part.tokens.input ?? 0);
        tokensOut += Number(evt.part.tokens.output ?? 0);
        cacheRead += Number(evt.part.tokens.cache?.read ?? 0);
      }
    } catch {
      // ignore non-JSON lines
    }
  }

  const jsonMatch = text.match(/\{[\s\S]*?\}/);
  if (jsonMatch) {
    try {
      const parsed = JSON.parse(jsonMatch[0]);
      const choice = Number(parsed.choice);
      if (validIds.has(choice)) {
        return {
          choice,
          reason: String(parsed.reason ?? '').trim(),
          confused: String(parsed.confused ?? '').trim(),
          tokensIn,
          tokensOut,
          cacheRead,
          ms,
        };
      }
      return {
        choice: [...validIds][0],
        reason: String(parsed.reason ?? ''),
        confused: String(parsed.confused ?? ''),
        tokensIn,
        tokensOut,
        cacheRead,
        ms,
        rawError: `Invalid choice ${parsed.choice} from: ${text.slice(0, 140)}`,
      };
    } catch (e) {
      return {
        choice: [...validIds][0],
        reason: '',
        confused: '',
        tokensIn,
        tokensOut,
        cacheRead,
        ms,
        rawError: `JSON parse error: ${(e as Error).message} | raw=${text.slice(0, 140)}`,
      };
    }
  }

  return {
    choice: [...validIds][0],
    reason: '',
    confused: '',
    tokensIn,
    tokensOut,
    cacheRead,
    ms,
    rawError: `No JSON found (exit=${res.status}): ${(text || res.stderr || '').slice(0, 180)}`,
  };
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  const sim = new TrailSim(args.seed, args.keeper);
  const diary: string[] = [];
  const confusions: string[] = [];
  let calls = 0;
  let totalIn = 0;
  let totalOut = 0;
  let totalCache = 0;
  let totalMs = 0;
  let parseErrors = 0;
  let pockets = 0;
  let skips = 0;
  let buys = 0;
  let relights = 0;
  let stoppedReason = '';

  console.log(`Trailcraft LLM playtest: seed=${args.seed} (${sim.mapArchetype}), keeper=${args.keeper}, model=${args.model}, maxCalls=${args.maxCalls}`);

  let guard = 0;
  while (sim.phase !== 'VICTORY' && sim.phase !== 'GAME_OVER' && guard++ < 120) {
    if (sim.phase === 'NIGHT_PHASE') {
      const hpBefore = sim.hearthHp;
      const snuffedBefore = sim.stats.lanternsSnuffed;
      let elapsed = 0;
      while (sim.phase === 'NIGHT_PHASE' && elapsed < 120) {
        sim.step(0.05);
        elapsed += 0.05;
      }
      const dmg = hpBefore - sim.hearthHp;
      const snuffed = sim.stats.lanternsSnuffed - snuffedBefore;
      const line = `- **Night ${sim.day} resolved** in ${elapsed.toFixed(1)}s — HP ${hpBefore}→${sim.hearthHp}${dmg > 0 ? ` (-${dmg})` : ''}, snuffed=${snuffed}, phase=${sim.phase}`;
      diary.push(line);
      console.log(line);
      continue;
    }

    if (calls >= args.maxCalls) {
      stoppedReason = `Stopped early at --max-calls=${args.maxCalls} on Day ${sim.day} (${sim.phase}).`;
      break;
    }

    if (sim.phase === 'DAY_PHASE') {
      const options = buildDayOptions(sim);
      if (options.length === 0) break;
      const prompt = buildDayPrompt(sim, options);
      const validIds = new Set(options.map((o) => o.id));
      const reply = callOpenCode(args.model, prompt, validIds);
      calls++;
      totalIn += reply.tokensIn;
      totalOut += reply.tokensOut;
      totalCache += reply.cacheRead;
      totalMs += reply.ms;
      if (reply.rawError) parseErrors++;

      const picked = options.find((o) => o.id === reply.choice) ?? options[0];
      if (picked.kind === 'place' && picked.pos) sim.placeActiveCardAt(picked.pos);
      else if (picked.kind === 'relight' && picked.pos) { if (sim.relightLantern(picked.pos)) relights++; }
      else if (picked.kind === 'pocket') { if (sim.pocketOrSwapActiveCard()) pockets++; }
      else if (picked.kind === 'skip') { if (sim.skipActiveCard()) skips++; }
      else if (picked.kind === 'buy') { if (sim.buyExtraCard()) buys++; }
      else if (picked.kind === 'bell') sim.ringBell();

      const confNote = reply.confused ? ` | **Confused:** ${reply.confused}` : '';
      if (reply.confused) confusions.push(`Day ${sim.day} (${picked.kind}): ${reply.confused}`);
      const errNote = reply.rawError ? ` | *(fallback: ${reply.rawError})*` : '';
      const line = `- D${sim.day} \`${picked.label}\` — ${reply.reason || '(no reason)'}${confNote}${errNote}`;
      diary.push(line);
      console.log(`[${calls}/${args.maxCalls} ${(reply.ms / 1000).toFixed(1)}s] ${line}`);
    } else if (sim.phase === 'DAWN_PHASE') {
      const snap = sim.getTrailSnapshot();
      if (snap.draftChoices.length > 0) {
        const options: ActionOption[] = snap.draftChoices.map((c, idx) => ({
          id: idx + 1,
          kind: 'draft',
          draftIndex: idx,
          label:
            c.kind === 'relic'
              ? `Relic: ${c.name} — ${c.shortDesc}`
              : `Card (×${c.copies} ${c.cardKind}): ${c.name} — ${c.shortDesc}`,
        }));
        options.push({
          id: options.length + 1,
          kind: 'draft_skip',
          label: `Skip draft (+${snap.draftSkipBonus} berries)`,
        });
        const prompt = buildDawnPrompt(sim, options);
        const validIds = new Set(options.map((o) => o.id));
        const reply = callOpenCode(args.model, prompt, validIds);
        calls++;
        totalIn += reply.tokensIn;
        totalOut += reply.tokensOut;
        totalCache += reply.cacheRead;
        totalMs += reply.ms;
        if (reply.rawError) parseErrors++;

        const picked = options.find((o) => o.id === reply.choice) ?? options[0];
        if (picked.kind === 'draft' && picked.draftIndex !== undefined) sim.pickDraft(picked.draftIndex);
        else sim.skipDraft();

        const confNote = reply.confused ? ` | **Confused:** ${reply.confused}` : '';
        if (reply.confused) confusions.push(`Dawn D${snap.day}: ${reply.confused}`);
        const line = `- Dawn D${snap.day} DRAFT \`${picked.label}\` — ${reply.reason || '(no reason)'}${confNote}`;
        diary.push(line);
        console.log(`[${calls}/${args.maxCalls} ${(reply.ms / 1000).toFixed(1)}s] ${line}`);
      }
      sim.continueFromDawn();
    }
  }

  const snap = sim.getTrailSnapshot();
  mkdirSync(args.saveDir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const outPath = join(args.saveDir, `llm-playtest-s${args.seed}-${args.keeper}-${stamp}.md`);

  const report = [
    `# Trailcraft LLM Playtest — Seed ${args.seed} (${sim.mapArchetype}) · ${TRAIL_KEEPERS[args.keeper].name}`,
    '',
    `- **Model:** \`${args.model}\``,
    `- **Outcome:** **${sim.phase}** on Day ${snap.day}/${snap.maxDays} (HP ${snap.hearthHp}/${snap.hearthMaxHp})${stoppedReason ? ` — ${stoppedReason}` : ''}`,
    `- **Stats:** Trail ${snap.totalTrailLength} · Bridges ${snap.stats.bridgesBuilt} · Loops ${snap.stats.loopsBuilt} · Landmarks ${snap.landmarks.filter((l) => l.isLit).length}/3 · Snuffed ${snap.stats.lanternsSnuffed} · End berries ${snap.berries}`,
    `- **Actions:** Pockets ${pockets} · Skips ${skips} · Buys ${buys} · Relights ${relights}`,
    `- **Relics:** ${snap.relics.map((id) => TRAIL_RELIC_SPECS[id].name).join(', ') || 'none'}`,
    `- **Calls / Tokens:** ${calls} calls (${parseErrors} parse fallbacks) · ${(totalMs / 1000).toFixed(1)}s total · in=${totalIn} (cache=${totalCache}) · out=${totalOut}`,
    '',
    '## Confusion Points Reported',
    confusions.length ? confusions.map((c) => `- ${c}`).join('\n') : '- *(none reported)*',
    '',
    '## Playtest Diary',
    ...diary,
    '',
  ].join('\n');

  writeFileSync(outPath, report);
  console.log(`\nSaved report -> ${outPath}`);
  console.log(`Outcome: ${sim.phase} D${snap.day} HP=${snap.hearthHp}/${snap.hearthMaxHp} | Trail=${snap.totalTrailLength} Loops=${snap.stats.loopsBuilt} Bridges=${snap.stats.bridgesBuilt} | Calls=${calls} ParseErr=${parseErrors} Time=${(totalMs / 1000).toFixed(1)}s`);
}

main();
