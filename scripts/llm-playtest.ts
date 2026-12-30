import { spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { GRID_SIZE, HIGH_GROUND_ELEVATION } from '../src/game/constants';
import { isTileLitByPosition } from '../src/game/network';
import {
  RUN_ACTION_SPECS,
  RUN_BOSS_ARCS,
  RUN_BUILD_COST,
  RUN_KEEPERS,
  RUN_KEEPER_IDS,
  RUN_LANTERN_BUILD_COST,
  RUN_RELIC_SPECS,
  RUN_RULE_IDS,
  RUN_RULE_SPECS,
  RUN_TONIGHT_EFFECT_SPECS,
  formatDamageBreakdown,
  getCardBerryCost,
  getTonightEffectForCard,
} from '../src/game/rules';
import { Sim } from '../src/game/sim';
import type { GridPos } from '../src/game/types';
import type { Card, DraftOption, KeeperId, RunRuleId } from '../src/game/runTypes';

type PersonaId = 'first_timer' | 'greed' | 'combo' | 'vanilla_td';

const PERSONAS: Record<PersonaId, { name: string; prompt: string }> = {
  first_timer: {
    name: 'First-Timer',
    prompt: 'You are a first-time player. Follow the badges and short card text, prioritize staying alive, and flag only real rule clarity gaps.',
  },
  greed: {
    name: 'Economy Greed',
    prompt: 'You love compounding engines: Berry Patches, Light Loops, long paths, Causeway steps, and landmarks. Push your economy hard before committing to pure defense.',
  },
  combo: {
    name: 'Combo Hunter',
    prompt: 'You chase bold rule + Action + Tactic synergies (e.g., Last Light + Snuff & Draw, Crossfire + Shift & Charge, Echo Tactic). Build around the run rule.',
  },
  vanilla_td: {
    name: 'Vanilla TD',
    prompt: 'You prefer straightforward tower defense: Acorn Towers, Beehives, solid coverage, and simple slowing. Only follow the run rule if it clearly outperforms basic towers.',
  },
};

const PERSONA_IDS: PersonaId[] = ['first_timer', 'greed', 'combo', 'vanilla_td'];

interface Args {
  seed: number;
  keeper: KeeperId;
  rule?: RunRuleId;
  persona: PersonaId;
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
  const rawKeeper = (get('--keeper') ?? 'badger') as KeeperId;
  const keeper = RUN_KEEPER_IDS.includes(rawKeeper) ? rawKeeper : 'badger';
  const rawRule = get('--rule') as RunRuleId | undefined;
  if (rawRule && !RUN_RULE_IDS.includes(rawRule)) {
    console.warn(`Unknown --rule "${rawRule}". Valid rules: ${RUN_RULE_IDS.join(', ')}. Falling back to opening choice.`);
  }
  const rule = rawRule && RUN_RULE_IDS.includes(rawRule) ? rawRule : undefined;
  const rawPersona = (get('--persona') ?? 'first_timer') as PersonaId;
  const persona = PERSONA_IDS.includes(rawPersona) ? rawPersona : 'first_timer';
  const model = get('--model') ?? 'opencode-go/claude-haiku-5-5';
  const maxCalls = Number(get('--max-calls') ?? '60');
  return {
    seed: Number.isFinite(seed) ? seed : 1,
    keeper,
    rule,
    persona,
    model,
    maxCalls: Number.isFinite(maxCalls) && maxCalls > 0 ? maxCalls : 60,
    saveDir: resolve('balance-reports'),
  };
}

interface ActionOption {
  id: number;
  label: string;
  kind: 'rule' | 'place' | 'action_cancel' | 'arm_lantern' | 'pocket' | 'extra_play' | 'skip' | 'bell' | 'draft' | 'draft_skip';
  ruleId?: RunRuleId;
  cardUid?: string;
  isTactic?: boolean;
  pos?: GridPos;
  draftIndex?: number;
  isActionCard?: boolean;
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

function formatCardBadge(card: Card): string {
  if (card.kind === 'path') return '[PATH · Bonus]';
  if (card.kind === 'tactic' && card.tacticId) {
    const spec = RUN_TONIGHT_EFFECT_SPECS[card.tacticId];
    return `[TACTIC · Free · ${spec.badge} · ${spec.targetTag}]`;
  }
  if (card.kind === 'action' && card.actionId) {
    const spec = RUN_ACTION_SPECS[card.actionId];
    return `[ACTION · Free · ${spec.badge} · ${spec.targetTag}]`;
  }
  const cost = getCardBerryCost(card);
  return `[BUILDING · ${cost} ${cost === 1 ? 'berry' : 'berries'}]`;
}

function formatDraftBadge(choice: DraftOption): string {
  if (choice.kind === 'relic') return '[RELIC · All run]';
  if (choice.kind === 'tactic') {
    const spec = RUN_TONIGHT_EFFECT_SPECS[choice.tacticId];
    return `[TACTIC · Free · ${spec.badge} · ${spec.targetTag}]`;
  }
  if (choice.kind === 'action') {
    const spec = RUN_ACTION_SPECS[choice.actionId];
    return `[ACTION · Free · ${spec.badge} · ${spec.targetTag}]`;
  }
  if (choice.cardKind === 'path') return '[PATH · Bonus]';
  const cost = choice.cardKind === 'lantern' ? RUN_LANTERN_BUILD_COST : RUN_BUILD_COST;
  return `[BUILDING · ${cost} ${cost === 1 ? 'berry' : 'berries'}]`;
}

function renderAsciiMap(sim: Sim): string {
  const thTips = new Map<string, string>();
  const thBody = new Map<string, string>();
  sim.pathheads.forEach((th, idx) => {
    th.tiles.forEach((p, i) => {
      const k = `${p.x},${p.y}`;
      if (i === 0) thTips.set(k, String(idx + 1));
      else thBody.set(k, idx === 0 ? 'a' : idx === 1 ? 'b' : 't');
    });
  });

  const header = '   ' + Array.from({ length: GRID_SIZE }, (_, x) => x % 10).join(' ');
  const rows: string[] = [header];
  for (let y = 0; y < GRID_SIZE; y++) {
    const cells: string[] = [];
    for (let x = 0; x < GRID_SIZE; x++) {
      const k = `${x},${y}`;
      const t = sim.grid[y][x];
      if (t.tileId === 'fire') cells.push('F');
      else if (thTips.has(k)) cells.push(thTips.get(k)!);
      else if (t.tileId === 'bridge') cells.push('=');
      else if (thBody.has(k)) cells.push(thBody.get(k)!);
      else if (t.tileId === 'lantern') {
        if (t.isPutOut) cells.push('x');
        else if (sim.armedLanterns.has(k)) cells.push('!');
        else cells.push('L');
      } else if (t.tileId === 'acorn_tower') cells.push('A');
      else if (t.tileId === 'beehive') cells.push('B');
      else if (t.tileId === 'berry_patch') cells.push('P');
      else if (t.tileId === 'cottage') cells.push('c');
      else if (t.landmarkId) {
        const lm = sim.landmarks.find((l) => l.gridPos.x === x && l.gridPos.y === y);
        cells.push(lm?.isLit ? '*' : 'M');
      } else if (t.isCliff) cells.push('#');
      else if (t.terrain === 'creek') cells.push('~');
      else if (t.elevation >= HIGH_GROUND_ELEVATION) cells.push(isTileLitByPosition(sim.grid, { x, y }) ? 'G' : '^');
      else if (isTileLitByPosition(sim.grid, { x, y })) cells.push(':');
      else cells.push('.');
    }
    rows.push(`${String(y).padStart(2)} ${cells.join(' ')}`);
  }
  return rows.join('\n');
}

function describeWave(sim: Sim): string {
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

function bestPlacementsFor(
  sim: Sim,
  card: Card,
  maxCount: number,
  preservePending = false,
): { pos: GridPos; hints: string[]; score: number }[] {
  const prevUid = sim.selectedCardUid;
  if (!preservePending) {
    sim.selectCard(card.uid);
  }
  const usedCauseway = (sim as any).usedCausewayTiles as Set<string> | undefined;
  const out: { pos: GridPos; hints: string[]; score: number }[] = [];
  for (let y = 0; y < GRID_SIZE; y++) {
    for (let x = 0; x < GRID_SIZE; x++) {
      const pos = { x, y };
      if (preservePending && sim.pendingActionFrom && pos.x === sim.pendingActionFrom.x && pos.y === sim.pendingActionFrom.y) {
        continue;
      }
      if (!sim.canPlaceCard(pos, card).valid) continue;
      sim.setHoveredTile(pos);
      const hints = [...(sim.hoverInfo?.hints ?? [])];
      if (card.kind === 'path' && sim.grid[y][x].isCauseway && !usedCauseway?.has(`${x},${y}`)) {
        if (!hints.some((h) => h.includes('+1 bonus Path') || h.toLowerCase().includes('causeway'))) {
          hints.push('+1 bonus Path step (Causeway)');
        }
      }
      const score =
        (hints.some((h) => h.includes('+1 bonus Path') || h.toLowerCase().includes('causeway')) ? 6 : 0) +
        (hints.some((h) => h.includes('Lights ')) ? 6 : 0) +
        (hints.some((h) => h.includes('Loop')) ? 4 : 0) +
        (hints.some((h) => h.includes('Bridge')) ? 3 : 0) +
        (hints.some((h) => h.includes('Burning road:')) ? 4 : 0) +
        (hints.some((h) => h.includes('hits raiders for')) ? 5 : 0) +
        (hints.some((h) => h.includes('Replaces 1 bramble')) ? -3 : 0) +
        (hints.some((h) => h.includes('Crossfire hits ')) ? 4 : 0) +
        (hints.some((h) => h.includes('creek')) ? 3 : 0) +
        (hints.some((h) => h.includes('High ground') || h.includes('twice')) ? 3 : 0) +
        hints.length * 0.4;
      out.push({ pos, hints, score });
    }
  }
  sim.setHoveredTile(null);
  if (!preservePending && prevUid) {
    sim.selectCard(prevUid);
  }
  out.sort((a, b) => b.score - a.score || a.pos.y - b.pos.y || a.pos.x - b.pos.x);
  if (out.length <= maxCount) return out;
  const picked: typeof out = [];
  const used = new Set<string>();
  const add = (item: (typeof out)[number] | undefined) => {
    if (!item) return;
    const k = `${item.pos.x},${item.pos.y}`;
    if (used.has(k) || picked.length >= maxCount) return;
    used.add(k);
    picked.push(item);
  };
  add(out[0]);
  add(out.find((o) => o.hints.some((h) => h.includes('Lights ') || h.includes('Loop'))));
  add(out.find((o) => o.hints.some((h) => h.includes('Causeway') || h.includes('Burning road:') || h.includes('Crossfire hits '))));
  add(out.find((o) => o.hints.some((h) => h.includes('Bridge') || h.includes('creek') || h.includes('High ground'))));
  add(out.find((o) => o.hints.some((h) => h.includes('hits raiders for') || h.includes('twice'))));
  if (picked.length < maxCount) add(out[Math.floor(out.length * 0.65)]);
  for (const item of out) add(item);
  return picked;
}

function buildDayOptions(sim: Sim): ActionOption[] {
  const snap = sim.getRunSnapshot();
  const options: ActionOption[] = [];
  let nextId = 1;

  // 0. If a 2-step Action (shift_fire) already picked its source tower, show step-2 destination options or cancel!
  if (sim.pendingActionFrom && sim.activeCard?.kind === 'action' && sim.activeCard.actionId === 'shift_fire') {
    const from = sim.pendingActionFrom;
    const card = sim.activeCard;
    const spots = bestPlacementsFor(sim, card, 6, true);
    const badge = formatCardBadge(card);
    for (const s of spots) {
      const hintStr = s.hints.length > 0 ? ` — ${s.hints.join('; ')}` : '';
      options.push({
        id: nextId++,
        kind: 'place',
        cardUid: card.uid,
        pos: s.pos,
        isActionCard: true,
        label: `${badge} Step 2: Move tower from (${from.x},${from.y}) to (${s.pos.x},${s.pos.y})${hintStr}`,
      });
    }
    options.push({
      id: nextId++,
      kind: 'action_cancel',
      label: `Cancel Shift & Charge (keep tower at (${from.x},${from.y}))`,
    });
    return options;
  }

  // 1. Separate free Path card (if unplayed)
  if (sim.pathCard) {
    const badge = formatCardBadge(sim.pathCard);
    const spots = bestPlacementsFor(sim, sim.pathCard, 6);
    for (const s of spots) {
      const hintStr = s.hints.length > 0 ? ` — ${s.hints.join('; ')}` : '';
      options.push({
        id: nextId++,
        kind: 'place',
        cardUid: sim.pathCard.uid,
        pos: s.pos,
        label: `${badge} Place ${sim.pathCard.name} at (${s.pos.x},${s.pos.y})${hintStr}`,
      });
    }
  }

  // 2. Hand cards: Buildings, Tactics, and Actions (dedupe identical cards).
  if (sim.playsLeft > 0) {
    const seenCards = new Set<string>();
    for (const card of sim.handCards) {
      const dedupeKey = `${card.kind}:${card.specialId ?? card.tacticId ?? card.actionId ?? ''}`;
      if (seenCards.has(dedupeKey)) continue;
      seenCards.add(dedupeKey);
      const badge = formatCardBadge(card);
      if (card.kind === 'tactic') {
        const tacticId = getTonightEffectForCard(card);
        if (!tacticId) continue;
        const spec = RUN_TONIGHT_EFFECT_SPECS[tacticId];
        const spots = bestPlacementsFor(sim, card, 3);
        for (const s of spots) {
          options.push({
            id: nextId++,
            kind: 'place',
            cardUid: card.uid,
            isTactic: true,
            pos: s.pos,
            label: `${badge} ${spec.name} on (${s.pos.x},${s.pos.y}) — ${spec.shortDesc}`,
          });
        }
        if (spots.length === 0) {
          const prevUid = sim.selectedCardUid;
          sim.selectCard(card.uid);
          if (sim.isActiveCardUnplaceable()) {
            options.push({
              id: nextId++,
              kind: 'skip',
              cardUid: card.uid,
              label: `${badge} Skip unplaceable ${spec.name} (free)`,
            });
          }
          if (prevUid) sim.selectCard(prevUid);
        }
      } else if (card.kind === 'action' && card.actionId) {
        const spec = RUN_ACTION_SPECS[card.actionId];
        const spots = bestPlacementsFor(sim, card, 4);
        for (const s of spots) {
          const hintStr = s.hints.length > 0 ? ` — ${s.hints.join('; ')}` : ` — ${spec.shortDesc}`;
          const stepNote = card.actionId === 'shift_fire' ? ' (step 1 of 2: pick tower)' : '';
          options.push({
            id: nextId++,
            kind: 'place',
            cardUid: card.uid,
            pos: s.pos,
            isActionCard: true,
            label: `${badge} ${spec.name}${stepNote} at (${s.pos.x},${s.pos.y})${hintStr}`,
          });
        }
        if (spots.length === 0) {
          const prevUid = sim.selectedCardUid;
          sim.selectCard(card.uid);
          if (sim.isActiveCardUnplaceable()) {
            options.push({
              id: nextId++,
              kind: 'skip',
              cardUid: card.uid,
              label: `${badge} Skip unplaceable ${spec.name} (free)`,
            });
          }
          if (prevUid) sim.selectCard(prevUid);
        }
      } else {
        const spots = bestPlacementsFor(sim, card, 4);
        for (const s of spots) {
          const hintStr = s.hints.length > 0 ? ` — ${s.hints.join('; ')}` : '';
          options.push({
            id: nextId++,
            kind: 'place',
            cardUid: card.uid,
            pos: s.pos,
            label: `${badge} ${card.name} at (${s.pos.x},${s.pos.y})${hintStr}`,
          });
        }
        if (spots.length === 0) {
          const prevUid = sim.selectedCardUid;
          sim.selectCard(card.uid);
          if (sim.isActiveCardUnplaceable()) {
            options.push({
              id: nextId++,
              kind: 'skip',
              cardUid: card.uid,
              label: `${badge} Skip unplaceable ${card.name} (free)`,
            });
          }
          if (prevUid) sim.selectCard(prevUid);
        }
      }
    }
  }

  // 3. Last Light: arm 1 lit Lantern as a trap
  if (sim.runRule === 'last_light' && sim.armLanternsLeft > 0) {
    for (let y = 0; y < GRID_SIZE; y++) {
      for (let x = 0; x < GRID_SIZE; x++) {
        if (!sim.canArmLanternAt({ x, y })) continue;
        options.push({
          id: nextId++,
          kind: 'arm_lantern',
          pos: { x, y },
          label: `[RULE · Free] Arm Lantern at (${x},${y}) as an exploding trap tonight (relights at Dawn)`,
        });
      }
    }
  }

  // 4. Buy +1 extra play
  if (sim.handCards.length > 0 && sim.playsLeft < sim.handCards.length && sim.berries >= snap.extraPlayCost) {
    options.push({
      id: nextId++,
      kind: 'extra_play',
      label: `Buy +1 extra play today (cost ${snap.extraPlayCost} berries)`,
    });
  }

  // 5. Save / Pull saved card
  if (snap.pocketCard === null && sim.handCards.length > 0 && sim.berries >= snap.pocketCost) {
    options.push({
      id: nextId++,
      kind: 'pocket',
      cardUid: sim.handCards[0].uid,
      label: `Save "${sim.handCards[0].name}" for tomorrow (cost ${snap.pocketCost} berry)`,
    });
  } else if (snap.pocketCard !== null && sim.playsLeft > 0) {
    options.push({
      id: nextId++,
      kind: 'pocket',
      label: `Pull saved "${snap.pocketCard.name}" into hand (free)`,
    });
  }

  // 6. Ring Bell (anytime!)
  options.push({
    id: nextId++,
    kind: 'bell',
    label: `Ring Bell to start ${describeWave(sim)}${sim.playsLeft > 0 ? ` (${sim.playsLeft} play(s) unused)` : ''}`,
  });

  return options;
}

function buildRulePrompt(sim: Sim, options: ActionOption[], persona: PersonaId): string {
  const keeper = RUN_KEEPERS[sim.keeperId];
  const bossArc = RUN_BOSS_ARCS[sim.bossArc];
  const p = PERSONAS[persona];
  return [
    'You are playing Painted Light (a 9-night tile-defense deckbuilder roguelite).',
    `PERSONA (${p.name}): ${p.prompt}`,
    'Before Day 1 starts, choose ONE run-defining rule. Do NOT use any tools.',
    'Reply with ONE JSON object ONLY: {"choice":<id>,"reason":"<max 18 words>","confused":null|"<only if a real rule is unclear>"}',
    '',
    `MAP: ${sim.mapArchetype} (seed ${sim.seed}) | Keeper: ${keeper.name} (${keeper.shortDesc}) | Boss Arc: ${bossArc.name} (${bossArc.tagline})`,
    `STARTING HAND: [PATH · Bonus] + ${sim.handCards.map((c) => `${formatCardBadge(c)} ${c.name}`).join(', ')} | Play 2 per day.`,
    'MAP (F=Fire 1/2=Path tip a/b=path ~=creek #=cliff ^=high ground G=lit high ground L=lantern P=Patch M=dark landmark c=cottage :=lit .=unlit):',
    renderAsciiMap(sim),
    '',
    'OPENING RULE OPTIONS:',
    ...options.map((o) => `${o.id}: ${o.label}`),
    '',
    'Pick ONE option id. Output JSON only.',
  ].join('\n');
}

function buildDayPrompt(sim: Sim, options: ActionOption[], persona: PersonaId, recentMemory: string[]): string {
  const snap = sim.getRunSnapshot();
  const keeper = RUN_KEEPERS[sim.keeperId];
  const ruleSpec = snap.runRule ? RUN_RULE_SPECS[snap.runRule] : null;
  const bossArc = RUN_BOSS_ARCS[snap.bossArc];
  const p = PERSONAS[persona];
  const memoryLines = recentMemory.length
    ? ['RECENT HISTORY (your last moves):', ...recentMemory.map((m) => `  ${m}`)]
    : [];
  const thLines = snap.pathheads.map((th, i) => {
    const status = th.active ? 'active' : `dormant, wakes Day ${th.activatesOnDay}`;
    return `Path #${i + 1}: tip=(${th.tiles[0].x},${th.tiles[0].y}), len=${th.tiles.length}, corners=${th.corners}, ${status}${th.sealed ? ', SEALED' : ''}`;
  });
  const relicList = snap.relics.length ? snap.relics.map((id) => RUN_RELIC_SPECS[id].name).join(', ') : 'none';
  const lmList = snap.landmarks
    .map((l) => `${l.name}@(${l.gridPos.x},${l.gridPos.y})[${l.isLit ? 'LIT' : 'dark'}: ${l.description}]`)
    .join(' | ');
  const handList = snap.handCards.map((c) => `${formatCardBadge(c)} ${c.name}`).join(', ') || '(empty)';
  const tonightList = snap.tonightEffects.length
    ? snap.tonightEffects.map((e) => `${e.name}@(${e.pos.x},${e.pos.y})`).join(', ')
    : 'none';
  const lastTacticLine = snap.lastTacticId ? RUN_TONIGHT_EFFECT_SPECS[snap.lastTacticId].name : 'none yet';
  const pendingLine = snap.pendingActionFrom
    ? `2-STEP ACTION IN PROGRESS: Shift & Charge picked tower at (${snap.pendingActionFrom.x},${snap.pendingActionFrom.y}). Pick a valid lit empty tile destination to move & overcharge it (+60% fire rate tonight), or cancel.`
    : null;

  return [
    'You are playing Painted Light (a 9-night tile-defense deckbuilder roguelite). Play to win.',
    `PERSONA (${p.name}): ${p.prompt}`,
    'Do NOT use any tools. Reply with ONE JSON object ONLY: {"choice":<id>,"reason":"<max 18 words>","confused":null|"<only genuine rule ambiguity, else null>"}',
    '',
    `STATE: Day ${snap.day}/${snap.maxDays} | Map: ${snap.mapArchetype} | Keeper: ${keeper.name} | Boss Arc: ${bossArc.name} (${bossArc.tagline})`,
    ruleSpec ? `RULE: ${ruleSpec.name} — ${ruleSpec.shortDesc}` : 'RULE: none',
    `ECONOMY: Buildings are permanent (${RUN_BUILD_COST}b towers/hives/patches, ${RUN_LANTERN_BUILD_COST}b lantern, 1 play). Tactics are Free (0b, 1 play, tonight only). Actions are Free (0b, 1 play, instant/reshape). Path cards (Bonus) & rule traps are free and do not consume a hand play. Unused plays expire at dusk.`,
    `HP: ${snap.fireHp}/${snap.fireMaxHp} | Berries: ${snap.berries} (+${snap.estimatedIncome} est. at Dawn) | Plays left: ${snap.playsLeft}/${snap.playsMax} | Loops: ${snap.loopCount} | Bridges: ${snap.bridgeCount} | Relics: ${relicList}`,
    `WAVE: ${describeWave(sim)}`,
    thLines.join(' | '),
    `Landmarks: ${lmList}`,
    `Path card: ${snap.pathCard ? `${formatCardBadge(snap.pathCard)} ${snap.pathCard.name}` : 'played'} | Saved: ${snap.pocketCard ? snap.pocketCard.name : 'none'} | Last tactic (for Echo): ${lastTacticLine} | Tonight effects armed: ${tonightList}`,
    `Hand: ${handList}`,
    ...memoryLines,
    ...(pendingLine ? ['', pendingLine] : []),
    '',
    'MAP (cols=x 0..9+, rows=y; F=Fire 1/2=Path tip a/b=path ==bridge ~=creek #=cliff ^=high ground G=lit high ground L=lantern !=armed trap x=out A=Acorn B=Hive P=Patch M=dark landmark *=lit landmark c=cottage :=lit .=unlit):',
    renderAsciiMap(sim),
    '',
    'LEGAL ACTIONS:',
    ...options.map((o) => `${o.id}: ${o.label}`),
    '',
    'Pick ONE option id. Output JSON only.',
  ].join('\n');
}

function buildDawnPrompt(sim: Sim, options: ActionOption[], persona: PersonaId, recentMemory: string[]): string {
  const snap = sim.getRunSnapshot();
  const r = snap.dawnReport;
  const ruleSpec = snap.runRule ? RUN_RULE_SPECS[snap.runRule] : null;
  const bossArc = RUN_BOSS_ARCS[snap.bossArc];
  const p = PERSONAS[persona];
  const memoryLines = recentMemory.length
    ? ['RECENT HISTORY:', ...recentMemory.slice(-3).map((m) => `  ${m}`)]
    : [];
  const damageItems = r ? formatDamageBreakdown(r.damageBySource, snap.runRule, 6) : [];
  const damageLine = damageItems.length
    ? `Damage: ${damageItems.map((d) => `${d.label} ${d.amount}`).join(' · ')}`
    : '';
  const reportLine = r
    ? `Earned +${r.totalEarned} berries (base ${r.baseIncome}, patches ${r.patchYield}, creek +${r.creekBonus}, loop +${r.loopBonus}, watermill +${r.watermillBonus}, millwheel +${r.millwheelBonus}, crowTithe +${r.crowTitheBonus}, ember/blast +${r.emberTitheBonus ?? 0}); putOut=${r.lanternsPutOut}, raided=${r.patchesRaided}.${damageLine ? ` ${damageLine}.` : ''}`
    : '';
  return [
    'You are playing Painted Light — DAWN DRAFT. Do NOT use any tools.',
    `PERSONA (${p.name}): ${p.prompt}`,
    'Reply with ONE JSON object ONLY: {"choice":<id>,"reason":"<max 18 words>","confused":null|"<only genuine ambiguity, else null>"}',
    '',
    `STATE: After Night ${snap.day} -> entering Day ${snap.day + 1}/${snap.maxDays} | HP: ${snap.fireHp}/${snap.fireMaxHp} | Berries: ${snap.berries} | Boss Arc: ${bossArc.name} (${bossArc.tagline})`,
    ruleSpec ? `RULE: ${ruleSpec.name}` : '',
    `Next night: ${snap.nextNightTitle}`,
    reportLine,
    `Relics: ${snap.relics.map((id) => RUN_RELIC_SPECS[id].name).join(', ') || 'none'}`,
    ...memoryLines,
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
    { encoding: 'utf8', timeout: 35_000 },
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
          confused: parsed.confused && parsed.confused !== 'null' ? String(parsed.confused).trim() : '',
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

function callDebrief(model: string, sim: Sim, persona: PersonaId, diary: string[]): string {
  const snap = sim.getRunSnapshot();
  const prompt = [
    `You just finished a Painted Light playtest as persona "${PERSONAS[persona].name}".`,
    `Outcome: ${sim.phase} on Day ${snap.day}/${snap.maxDays} (HP ${snap.fireHp}/${snap.fireMaxHp}) | Map=${sim.mapArchetype} | Rule=${sim.runRule} | BossArc=${sim.bossArc} | Berries=${snap.berries}`,
    'Do NOT use any tools. Based ONLY on this run diary, reply with ONE JSON object ONLY:',
    '{"fun_score":<1-10>,"best_moment":"<max 22 words>","biggest_trap":"<max 22 words>","deadest_card":"<max 18 words>","clarity_issues":["<real game-rule/balance issue>","<optional second>"]}',
    '',
    'RUN DIARY:',
    ...diary.slice(-28),
  ].join('\n');
  const res = spawnSync(
    'opencode',
    ['run', '--archived', '--format', 'json', '--model', model, prompt],
    { encoding: 'utf8', timeout: 35_000 },
  );
  let text = '';
  for (const line of (res.stdout || '').split('\n')) {
    if (!line.trim()) continue;
    try {
      const evt = JSON.parse(line);
      if (evt.type === 'text' && typeof evt.part?.text === 'string') text += evt.part.text;
    } catch { /* ignore */ }
  }
  const m = text.match(/\{[\s\S]*\}/);
  if (!m) return '- *(no debrief JSON returned)*';
  try {
    const d = JSON.parse(m[0]);
    const issues = Array.isArray(d.clarity_issues) ? d.clarity_issues.filter(Boolean) : [];
    return [
      `- **Fun score:** ${d.fun_score ?? '?'}/10`,
      `- **Best moment:** ${d.best_moment || '—'}`,
      `- **Biggest trap:** ${d.biggest_trap || '—'}`,
      `- **Deadest card:** ${d.deadest_card || '—'}`,
      `- **Real clarity/balance issues:** ${issues.length ? issues.join(' | ') : 'none'}`,
    ].join('\n');
  } catch {
    return `- *(debrief parse error: ${text.slice(0, 120)})*`;
  }
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  const sim = new Sim(args.seed, args.keeper);
  const diary: string[] = [];
  const recentMemory: string[] = [];
  const remember = (entry: string) => {
    recentMemory.push(entry);
    if (recentMemory.length > 4) recentMemory.shift();
  };
  const confusions: string[] = [];
  let calls = 0;
  let totalIn = 0;
  let totalOut = 0;
  let totalCache = 0;
  let totalMs = 0;
  let parseErrors = 0;
  let pockets = 0;
  let extraPlays = 0;
  let tonightPlays = 0;
  let actionPlays = 0;
  let armedCount = 0;
  let stoppedReason = '';

  if (args.rule) {
    sim.pickRunRule(args.rule);
  }

  const bossArcSpec = RUN_BOSS_ARCS[sim.bossArc];
  console.log(`Painted Light LLM playtest: seed=${args.seed} (${sim.mapArchetype}), keeper=${args.keeper}, persona=${args.persona}, rule=${sim.runRule ?? 'LLM-picks'}, bossArc=${sim.bossArc} (${bossArcSpec.tagline}), model=${args.model}, maxCalls=${args.maxCalls}`);

  let guard = 0;
  while (sim.phase !== 'VICTORY' && sim.phase !== 'GAME_OVER' && guard++ < 140) {
    if (sim.phase === 'NIGHT_PHASE') {
      const hpBefore = sim.fireHp;
      const putOutBefore = sim.stats.lanternsPutOut;
      let elapsed = 0;
      while (sim.phase === 'NIGHT_PHASE' && elapsed < 120) {
        sim.step(0.05);
        elapsed += 0.05;
      }
      const dmg = hpBefore - sim.fireHp;
      const putOut = sim.stats.lanternsPutOut - putOutBefore;
      const line = `- **Night ${sim.day} resolved** in ${elapsed.toFixed(1)}s — HP ${hpBefore}→${sim.fireHp}${dmg > 0 ? ` (-${dmg})` : ''}, putOut=${putOut}, phase=${sim.phase}`;
      diary.push(line);
      remember(`Night ${sim.day}: HP ${hpBefore}→${sim.fireHp}, putOut=${putOut}`);
      console.log(line);
      continue;
    }

    if (calls >= args.maxCalls) {
      stoppedReason = `Stopped early at --max-calls=${args.maxCalls} on Day ${sim.day} (${sim.phase}).`;
      break;
    }

    if (sim.phase === 'DAY_PHASE' && sim.runRuleChoices.length > 0) {
      const options: ActionOption[] = sim.runRuleChoices.map((ruleId, idx) => ({
        id: idx + 1,
        kind: 'rule',
        ruleId,
        label: `${RUN_RULE_SPECS[ruleId].name} (${RUN_RULE_SPECS[ruleId].tagline}) — ${RUN_RULE_SPECS[ruleId].shortDesc}`,
      }));
      const prompt = buildRulePrompt(sim, options, args.persona);
      const validIds = new Set(options.map((o) => o.id));
      const reply = callOpenCode(args.model, prompt, validIds);
      calls++;
      totalIn += reply.tokensIn;
      totalOut += reply.tokensOut;
      totalCache += reply.cacheRead;
      totalMs += reply.ms;
      if (reply.rawError) parseErrors++;

      const picked = options.find((o) => o.id === reply.choice) ?? options[0];
      if (picked.ruleId) sim.pickRunRule(picked.ruleId);
      const confNote = reply.confused ? ` | **Confused:** ${reply.confused}` : '';
      if (reply.confused) confusions.push(`Opening Rule: ${reply.confused}`);
      const errNote = reply.rawError ? ` | *(fallback: ${reply.rawError})*` : '';
      const line = `- Opening RULE \`${picked.ruleId}\` — ${reply.reason || '(no reason)'}${confNote}${errNote}`;
      diary.push(line);
      remember(`Picked rule ${picked.ruleId}`);
      console.log(`[${calls}/${args.maxCalls} ${(reply.ms / 1000).toFixed(1)}s] ${line}`);
      continue;
    }

    if (sim.phase === 'DAY_PHASE') {
      const options = buildDayOptions(sim);
      if (options.length === 0) break;
      const prompt = buildDayPrompt(sim, options, args.persona, recentMemory);
      const validIds = new Set(options.map((o) => o.id));
      const reply = callOpenCode(args.model, prompt, validIds);
      calls++;
      totalIn += reply.tokensIn;
      totalOut += reply.tokensOut;
      totalCache += reply.cacheRead;
      totalMs += reply.ms;
      if (reply.rawError) parseErrors++;

      const picked = options.find((o) => o.id === reply.choice) ?? options[0];
      if (picked.kind === 'place' && picked.pos && picked.cardUid) {
        const hadPending = !!sim.pendingActionFrom;
        if (!hadPending) {
          sim.selectCard(picked.cardUid);
        }
        const ok = sim.placeActiveCardAt(picked.pos);
        if (ok) {
          if (picked.isActionCard) {
            // Only count completed Action card when pendingActionFrom clears.
            if (!sim.pendingActionFrom) actionPlays++;
          } else if (picked.isTactic) {
            tonightPlays++;
          }
        }
      } else if (picked.kind === 'action_cancel') {
        sim.handleEscape();
      } else if (picked.kind === 'arm_lantern' && picked.pos) {
        if (sim.armLanternAt(picked.pos)) armedCount++;
      } else if (picked.kind === 'extra_play') {
        if (sim.buyExtraPlay()) extraPlays++;
      } else if (picked.kind === 'pocket') {
        if (picked.cardUid) sim.selectCard(picked.cardUid);
        if (sim.pocketOrSwapActiveCard()) pockets++;
      } else if (picked.kind === 'skip') {
        if (picked.cardUid) sim.selectCard(picked.cardUid);
        sim.skipActiveCard();
      } else if (picked.kind === 'bell') {
        sim.ringBell();
      }

      const confNote = reply.confused ? ` | **Confused:** ${reply.confused}` : '';
      if (reply.confused) confusions.push(`Day ${sim.day} (${picked.kind}): ${reply.confused}`);
      const errNote = reply.rawError ? ` | *(fallback: ${reply.rawError})*` : '';
      const line = `- D${sim.day} \`${picked.label}\` — ${reply.reason || '(no reason)'}${confNote}${errNote}`;
      diary.push(line);
      remember(`D${sim.day}: ${picked.label.split(' — ')[0]}`);
      console.log(`[${calls}/${args.maxCalls} ${(reply.ms / 1000).toFixed(1)}s] ${line}`);
    } else if (sim.phase === 'DAWN_PHASE') {
      const snap = sim.getRunSnapshot();
      if (snap.dawnReport) {
        const dmg = formatDamageBreakdown(snap.dawnReport.damageBySource, snap.runRule, 6);
        if (dmg.length > 0) {
          diary.push(`- Dawn D${snap.dawnReport.dayCompleted} Damage: ${dmg.map((d) => `${d.label} ${d.amount}`).join(' · ')}`);
        }
      }
      if (snap.draftChoices.length > 0) {
        const options: ActionOption[] = snap.draftChoices.map((c, idx) => ({
          id: idx + 1,
          kind: 'draft',
          draftIndex: idx,
          label: `${formatDraftBadge(c)} ${c.name}${c.kind === 'tactic' && c.copies > 1 ? ` (×${c.copies})` : ''} — ${c.shortDesc}`,
        }));
        options.push({
          id: options.length + 1,
          kind: 'draft_skip',
          label: `Skip draft (+${snap.draftSkipBonus} berries)`,
        });
        const prompt = buildDawnPrompt(sim, options, args.persona, recentMemory);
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
        remember(`Dawn D${snap.day}: drafted ${picked.label.split(' — ')[0]}`);
        console.log(`[${calls}/${args.maxCalls} ${(reply.ms / 1000).toFixed(1)}s] ${line}`);
      }
      sim.continueFromDawn();
    }
  }

  const debriefMd = callDebrief(args.model, sim, args.persona, diary);
  const snap = sim.getRunSnapshot();
  mkdirSync(args.saveDir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const outPath = join(args.saveDir, `llm-playtest-s${args.seed}-${args.keeper}-${args.persona}-${sim.runRule ?? 'norule'}-${stamp}.md`);

  const report = [
    `# Painted Light LLM Playtest — Seed ${args.seed} (${sim.mapArchetype}) · ${RUN_KEEPERS[args.keeper].name} · ${PERSONAS[args.persona].name} · ${sim.runRule ? RUN_RULE_SPECS[sim.runRule].name : 'No Rule'} · ${RUN_BOSS_ARCS[snap.bossArc].name}`,
    '',
    `- **Model:** \`${args.model}\``,
    `- **Persona:** ${PERSONAS[args.persona].name}`,
    `- **Boss Arc:** ${RUN_BOSS_ARCS[snap.bossArc].name} (${RUN_BOSS_ARCS[snap.bossArc].tagline})`,
    `- **Outcome:** **${sim.phase}** on Day ${snap.day}/${snap.maxDays} (HP ${snap.fireHp}/${snap.fireMaxHp})${stoppedReason ? ` — ${stoppedReason}` : ''}`,
    `- **Stats:** Path ${snap.totalPathLength} · Bridges ${snap.stats.bridgesBuilt} · Loops ${snap.stats.loopsBuilt} · Landmarks ${snap.landmarks.filter((l) => l.isLit).length}/3 · PutOut ${snap.stats.lanternsPutOut} · End berries ${snap.berries}`,
    `- **Roguelite Actions:** Tactics ${tonightPlays} · Actions ${actionPlays} · +1 plays ${extraPlays} · Saved ${pockets} · Traps armed ${armedCount}`,
    `- **Relics:** ${snap.relics.map((id) => RUN_RELIC_SPECS[id].name).join(', ') || 'none'}`,
    `- **Calls / Tokens:** ${calls} calls (+1 debrief, ${parseErrors} parse fallbacks) · ${(totalMs / 1000).toFixed(1)}s total · in=${totalIn} (cache=${totalCache}) · out=${totalOut}`,
    '',
    '## End-of-Run Debrief',
    debriefMd,
    '',
    '## In-Run Confusion Points Reported',
    confusions.length ? confusions.map((c) => `- ${c}`).join('\n') : '- *(none reported)*',
    '',
    '## Playtest Diary',
    ...diary,
    '',
  ].join('\n');

  writeFileSync(outPath, report);
  console.log(`\n${debriefMd}`);
  console.log(`\nSaved report -> ${outPath}`);
  console.log(`Outcome: ${sim.phase} D${snap.day} HP=${snap.fireHp}/${snap.fireMaxHp} | Persona=${args.persona} | Rule=${sim.runRule} | BossArc=${snap.bossArc} | Tactics=${tonightPlays} Actions=${actionPlays} +Plays=${extraPlays} Traps=${armedCount} | Path=${snap.totalPathLength} Loops=${snap.stats.loopsBuilt} | Calls=${calls} ParseErr=${parseErrors} Time=${(totalMs / 1000).toFixed(1)}s`);
}

main();
