import { GRID_SIZE, HIGH_GROUND_ELEVATION, CARDINAL_DIRS, NEIGHBOR_8_DIRS, isInBounds, sameTile, tileKey } from '../src/game/constants';
import { TRAIL_KEEPER_IDS, TRAIL_MAX_DAYS, TRAIL_DRAFT_DAYS } from '../src/game/trailRules';
import { TrailSim } from '../src/game/trailSim';
import type { GridPos } from '../src/game/types';
import type { TrailCard, TrailKeeperId, TrailDraftOption } from '../src/game/trailTypes';

type Policy = 'random' | 'greedy_short' | 'turtle' | 'synergy' | 'loop_snake';

const SEEDS = [1, 2, 3, 7, 13, 21, 9001, 9003, 9007, 9016, 9021, 9034];
const POLICIES: Policy[] = ['random', 'greedy_short', 'turtle', 'synergy', 'loop_snake'];

function makeRng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function getAllValid(sim: TrailSim, card: TrailCard): GridPos[] {
  const out: GridPos[] = [];
  for (let y = 0; y < GRID_SIZE; y++) {
    for (let x = 0; x < GRID_SIZE; x++) {
      if (sim.canPlaceTrailCard({ x, y }, card).valid) out.push({ x, y });
    }
  }
  return out;
}

function distToNearestTrail(sim: TrailSim, pos: GridPos): number {
  let best = 99;
  for (const th of sim.trailheads) {
    for (const p of th.tiles) {
      const d = Math.hypot(p.x - pos.x, p.y - pos.y);
      if (d < best) best = d;
    }
  }
  return best;
}

function countAdjacent(sim: TrailSim, pos: GridPos, pred: (x: number, y: number) => boolean, diag = true): number {
  const dirs = diag ? NEIGHBOR_8_DIRS : CARDINAL_DIRS;
  let c = 0;
  for (const d of dirs) {
    const nx = pos.x + d.x, ny = pos.y + d.y;
    if (isInBounds(nx, ny) && pred(nx, ny)) c++;
  }
  return c;
}

function scorePos(sim: TrailSim, card: TrailCard, pos: GridPos, policy: Policy, rng: () => number): number {
  const t = sim.grid[pos.y][pos.x];
  const distHearth = Math.hypot(pos.x - sim.hearthPos.x, pos.y - sim.hearthPos.y);
  const distTrail = distToNearestTrail(sim, pos);
  if (policy === 'random') return rng();

  if (card.kind === 'trail') {
    const isBridge = t.terrain === 'creek';
    const matchingTh = sim.trailheads.find(th => Math.abs(th.tiles[0].x - pos.x) + Math.abs(th.tiles[0].y - pos.y) === 1);
    const lenScore = matchingTh ? (policy === 'greedy_short' ? -matchingTh.tiles.length * 3 : -matchingTh.tiles.length * 1.2) : -5;
    if (policy === 'turtle') {
      return -distHearth * 3 + (isBridge ? 2 : 0) + (t.isConnectedToHearth ? 4 : 0);
    }
    if (policy === 'greedy_short') {
      return lenScore + (isBridge ? 2 : 0) + rng() * 0.1;
    }
    // synergy & loop_snake: love bridges, bends, hugging existing towers, staying lit!
    let score = lenScore;
    if (isBridge) score += 6;
    if (t.isConnectedToHearth) score += 3.5;
    // Towers near this tile
    const nearTowers = countAdjacent(sim, pos, (x, y) => sim.grid[y][x].tileId === 'squirrel_belfry' || sim.grid[y][x].tileId === 'bee_hive', true);
    score += nearTowers * (policy === 'loop_snake' ? 5 : 3);
    // Avoid eating high ground!
    if (t.elevation >= HIGH_GROUND_ELEVATION) score -= 2.5;
    // Encourage corners!
    if (matchingTh && matchingTh.tiles.length >= 2) {
      const a = matchingTh.tiles[1];
      const b = matchingTh.tiles[0];
      const dx1 = b.x - a.x, dy1 = b.y - a.y;
      const dx2 = pos.x - b.x, dy2 = pos.y - b.y;
      if (dx1 !== dx2 || dy1 !== dy2) score += policy === 'loop_snake' ? 6 : 3;
    }
    // Prefer not sealing immediately (has >= 2 open neighbors)
    const openNext = countAdjacent(sim, pos, (x, y) => {
      const nt = sim.grid[y][x];
      return !nt.isCliff && !nt.landmarkId && nt.tileId === 'empty';
    }, false);
    if (openNext === 0) score -= 8;
    else if (openNext === 1) score -= 1.5;
    return score + rng() * 0.05;
  }

  if (card.kind === 'lantern') {
    if (policy === 'turtle') return -distHearth * 4;
    const links = sim.getPreviewLinks(pos, 'lantern_post', card.specialId === 'prism_post' ? 'prism_post' : undefined);
    const snap = sim.getTrailSnapshot();
    // Check if lantern closes a loop by temporarily calling hover? Better approximate via tether neighbors count >= 2
    const tethers = links.neighborPositions.length;
    let score = links.wouldLightLandmarks.length * 10;
    if (policy === 'loop_snake' && tethers >= 2) score += 9;
    if (tethers >= 2) score += 3;
    if (card.specialId === 'prism_post') score += (distTrail <= 1.8 ? 8 : 0);
    if (card.specialId === 'arc_conduit') score += (tethers >= 2 ? 12 : -4) + (distTrail <= 2.2 ? 5 : 0);
    if (card.specialId === 'flare_post') score += (distTrail <= 1.8 ? 9 : 0) + (distHearth >= 2.2 ? 3 : 0);
    if (card.specialId === 'watchfire') score += (distTrail <= 2.0 ? 8 : 0);
    if (card.specialId === 'bell_post') {
      const nearTowers = countAdjacent(sim, pos, (x, y) => sim.grid[y][x].tileId === 'squirrel_belfry' || sim.grid[y][x].tileId === 'bee_hive', true);
      score += nearTowers * 6 + (distTrail <= 2.2 ? 3 : 0);
    }
    // Count unlit dry tiles within 2.5
    let unlitGain = 0;
    for (let y = Math.max(0, Math.floor(pos.y - 2)); y <= Math.min(GRID_SIZE - 1, Math.ceil(pos.y + 2)); y++) {
      for (let x = Math.max(0, Math.floor(pos.x - 2)); x <= Math.min(GRID_SIZE - 1, Math.ceil(pos.x + 2)); x++) {
        const nt = sim.grid[y][x];
        if (!nt.isConnectedToHearth && !nt.isCliff && nt.terrain !== 'creek' && Math.hypot(x - pos.x, y - pos.y) <= 2.5) {
          unlitGain += nt.elevation >= HIGH_GROUND_ELEVATION ? 2 : 0.6;
        }
      }
    }
    score += unlitGain;
    // Prefer lighting trailheads
    if (distTrail <= 2.0) score += 2.5;
    if (snap.loopCount < 2 && tethers >= 2) score += 2;
    return score + rng() * 0.05;
  }

  if (card.kind === 'acorn') {
    let score = -distTrail * 3.5;
    if (policy === 'turtle') score -= distHearth * 1.5;
    if (t.elevation >= HIGH_GROUND_ELEVATION) score += 6;
    const adjTrail = countAdjacent(sim, pos, (x, y) => sim.grid[y][x].tileId === 'cobble_path' || sim.grid[y][x].tileId === 'bridge', true);
    score += adjTrail * 3;
    if (t.isInLightLoop) score += 3;
    return score + rng() * 0.05;
  }

  if (card.kind === 'hive') {
    const adjPatch = countAdjacent(sim, pos, (x, y) => sim.grid[y][x].tileId === 'berry_patch', true);
    if (card.specialId === 'briar_hive') {
      return (adjPatch > 0 ? 15 : -20) - distTrail * 2.5 + (t.isInLightLoop ? 3 : 0);
    }
    return adjPatch * 8 - distTrail * 1.5 + (t.isInLightLoop ? 2 : 0) + rng() * 0.05;
  }

  if (card.kind === 'patch') {
    let score = 0;
    const adjCreek = countAdjacent(sim, pos, (x, y) => sim.grid[y][x].terrain === 'creek' || sim.grid[y][x].tileId === 'bridge', false);
    if (adjCreek > 0) score += 5;
    const adjHive = countAdjacent(sim, pos, (x, y) => sim.grid[y][x].tileId === 'bee_hive', true);
    score += adjHive * 4;
    if (card.specialId === 'thorn_orchard') score -= distTrail * 2.2;
    if (t.isInLightLoop) score += 3;
    if (policy === 'turtle') score -= distHearth * 2;
    return score + rng() * 0.05;
  }

  return 0;
}

function pickDraftChoice(choices: TrailDraftOption[], policy: Policy, rng: () => number): number | 'skip' {
  if (choices.length === 0) return 'skip';
  if (policy === 'random') return Math.floor(rng() * choices.length);
  const rank = (c: TrailDraftOption): number => {
    if (c.kind === 'relic') {
      if (c.relicId === 'royal_jelly') return 11;
      if (c.relicId === 'ricochet_acorns') return 12;
      if (c.relicId === 'loop_resonance') return policy === 'loop_snake' ? 13 : 11;
      if (c.relicId === 'ember_tithe') return 10;
      if (c.relicId === 'tidebreaker') return 11;
      if (c.relicId === 'golden_tether') return policy === 'loop_snake' ? 12 : 9;
      if (c.relicId === 'overgrowth') return 10;
      if (c.relicId === 'winding_curse') return 10;
      if (c.relicId === 'crows_tithe') return 8;
      if (c.relicId === 'short_wick') return 7;
      if (c.relicId === 'river_song') return 8;
    } else {
      if (c.specialId === 'arc_conduit') return policy === 'loop_snake' ? 13 : 11;
      if (c.specialId === 'flare_post') return 11;
      if (c.specialId === 'thorn_orchard') return 11;
      if (c.specialId === 'switchback_post') return 12;
      if (c.specialId === 'lookout') return 9;
      if (c.specialId === 'prism_post') return policy === 'loop_snake' ? 11 : 8;
      if (c.specialId === 'watchfire') return 9;
      if (c.specialId === 'briar_hive') return 8;
      if (c.specialId === 'lantern_bridge') return 9;
      if (c.specialId === 'bramble_gate') return 8;
      if (c.specialId === 'barricade') return 8;
      if (c.specialId === 'millwheel') return 6;
    }
    return 5;
  };
  let bestIdx = 0;
  let bestScore = -99;
  choices.forEach((c, i) => {
    const s = rank(c);
    if (s > bestScore) { bestScore = s; bestIdx = i; }
  });
  return bestIdx;
}

interface RunResult {
  seed: number;
  keeper: TrailKeeperId;
  policy: Policy;
  won: boolean;
  day: number;
  hearthHp: number;
  berriesEnd: number;
  maxBerries: number;
  trailLen: number;
  bridges: number;
  loops: number;
  landmarksLit: number;
  snuffed: number;
  towersBuilt: number;
  towersInHearthLight: number;
  unplaceableSkips: number;
  paidSkips: number;
  pockets: number;
  waveDurations: number[];
  draftOffers: string[];
  draftPicks: string[];
  tookDmgNights4to7: number;
  tookDmgNights1to6: boolean;
  reachedDay4: boolean;
  reachedDay8: boolean;
  avgCorners: number;
  draftSkipCount: number;
}

function runOne(seed: number, keeper: TrailKeeperId, policy: Policy): RunResult {
  const sim = new TrailSim(seed, keeper);
  const rng = makeRng(seed * 997 + TRAIL_KEEPER_IDS.indexOf(keeper) * 31 + POLICIES.indexOf(policy) * 7);
  let maxBerries = sim.berries;
  let unplaceableSkips = 0, paidSkips = 0, pockets = 0;
  const waveDurations: number[] = [];
  const draftOffers: string[] = [];
  const draftPicks: string[] = [];
  let draftSkipCount = 0;
  let tookDmgNights4to7 = 0;
  let tookDmgNights1to6 = false;
  let prevHp = sim.hearthHp;

  let guard = 0;
  while (sim.phase !== 'VICTORY' && sim.phase !== 'GAME_OVER' && guard++ < 50) {
    if (sim.phase === 'DAY_PHASE') {
      let inner = 0;
      while (sim.phase === 'DAY_PHASE' && sim.activeCard && inner++ < 15) {
        const card = sim.activeCard;
        const valid = getAllValid(sim, card);
        if (valid.length === 0) {
          unplaceableSkips++;
          sim.skipActiveCard();
          continue;
        }
        // Smart pocket check: save Briar Hive without adjacent patch, or Hive/Acorn before a Lantern when lit space is tight
        if (policy === 'synergy' || policy === 'loop_snake') {
          const snapP = sim.getTrailSnapshot();
          const wantPocketBriar =
            card.kind === 'hive' &&
            card.specialId === 'briar_hive' &&
            !valid.some(p => countAdjacent(sim, p, (x, y) => sim.grid[y][x].tileId === 'berry_patch', true) > 0);
          const wantPocketWaitLantern =
            (card.kind === 'acorn' || card.kind === 'patch') &&
            valid.length <= 2 &&
            snapP.upcomingCards.some(u => u.kind === 'lantern');
          if ((wantPocketBriar || wantPocketWaitLantern) && snapP.pocketCard === null && sim.berries >= snapP.pocketCost) {
            if (sim.pocketOrSwapActiveCard()) { pockets++; continue; }
          }
        }
        // Also if synergy/loop_snake has pocketed card that fits better when queue empty, swap handled after
        let bestPos = valid[0];
        let bestS = -1e9;
        for (const p of valid) {
          const s = scorePos(sim, card, p, policy, rng);
          if (s > bestS) { bestS = s; bestPos = p; }
        }
        const ok = sim.placeActiveCardAt(bestPos);
        if (!ok) {
          if (sim.skipActiveCard()) paidSkips++;
          else break;
        }
      }
      // Hare keeper perk: use free daily Lantern move to leapfrog an inner lantern out toward unlit high-value tiles!
      if (
        (policy === 'synergy' || policy === 'loop_snake') &&
        sim.freeLanternMovesLeft > 0
      ) {
        let bestMove: { from: GridPos; to: GridPos; gain: number } | null = null;
        for (let fy = 0; fy < GRID_SIZE; fy++) {
          for (let fx = 0; fx < GRID_SIZE; fx++) {
            const ft = sim.grid[fy][fx];
            if (ft.tileId !== 'lantern_post' || ft.isSnuffed) continue;
            // Only move lanterns that already sit close to Hearth (avoid breaking outer chains carelessly)
            if (Math.hypot(fx - sim.hearthPos.x, fy - sim.hearthPos.y) > 2.2) continue;
            for (let ty = 0; ty < GRID_SIZE; ty++) {
              for (let tx = 0; tx < GRID_SIZE; tx++) {
                if (!sim.canMoveLanternTo({ x: fx, y: fy }, { x: tx, y: ty })) continue;
                const dTo = Math.hypot(tx - sim.hearthPos.x, ty - sim.hearthPos.y);
                if (dTo <= Math.hypot(fx - sim.hearthPos.x, fy - sim.hearthPos.y) + 0.5) continue;
                const gain = scorePos(sim, { uid: 'mv', kind: 'lantern', name: 'Lantern', shortDesc: '', tileId: 'lantern_post' }, { x: tx, y: ty }, policy, rng);
                if (!bestMove || gain > bestMove.gain) bestMove = { from: { x: fx, y: fy }, to: { x: tx, y: ty }, gain };
              }
            }
          }
        }
        if (bestMove && bestMove.gain >= 4) {
          sim.moveLantern(bestMove.from, bestMove.to);
        }
      }
      // Buy extra cards and place them before ringing the bell (smart policies only).
      if (policy === 'synergy' || policy === 'loop_snake') {
        let buyGuard = 0;
        while (sim.phase === 'DAY_PHASE' && buyGuard++ < 4) {
          const s = sim.getTrailSnapshot();
          let hiveCount = 0;
          if (s.relics.includes('royal_jelly')) {
            for (let y = 0; y < GRID_SIZE; y++) {
              for (let x = 0; x < GRID_SIZE; x++) {
                if (sim.grid[y][x].tileId === 'bee_hive') hiveCount++;
              }
            }
          }
          const jellyReserve = hiveCount >= 2 ? 10 : 0;
          const reserve = Math.max(jellyReserve, 3);
          if (sim.berries >= s.buyTileCost + reserve) {
            if (!sim.buyExtraCard()) break;
            // Immediately place the newly bought card(s)
            while (sim.phase === 'DAY_PHASE' && sim.activeCard) {
              const c = sim.activeCard;
              const vs = getAllValid(sim, c);
              if (vs.length === 0) { sim.skipActiveCard(); continue; }
              let bp = vs[0], bs = -1e9;
              for (const p of vs) { const sc = scorePos(sim, c, p, policy, rng); if (sc > bs) { bs = sc; bp = p; } }
              if (!sim.placeActiveCardAt(bp)) { sim.skipActiveCard(); break; }
            }
          } else break;
        }
      }
      if (sim.berries > maxBerries) maxBerries = sim.berries;
      prevHp = sim.hearthHp;
      const rang = sim.ringBell();
      if (!rang) break;
    } else if (sim.phase === 'NIGHT_PHASE') {
      let elapsed = 0;
      while (sim.phase === 'NIGHT_PHASE' && elapsed < 120) {
        sim.step(0.05);
        elapsed += 0.05;
      }
      waveDurations.push(elapsed);
      if (sim.hearthHp < prevHp) {
        if (sim.day >= 4 && sim.day <= 7) tookDmgNights4to7++;
        if (sim.day >= 1 && sim.day <= 6) tookDmgNights1to6 = true;
      }
    } else if (sim.phase === 'DAWN_PHASE') {
      const snap = sim.getTrailSnapshot();
      if (snap.draftChoices.length > 0) {
        for (const ch of snap.draftChoices) {
          draftOffers.push(ch.kind === 'relic' ? ch.relicId : ch.specialId);
        }
        const pick = pickDraftChoice(snap.draftChoices, policy, rng);
        if (pick === 'skip') { sim.skipDraft(); draftSkipCount++; }
        else {
          const ch = snap.draftChoices[pick];
          draftPicks.push(ch.kind === 'relic' ? ch.relicId : ch.specialId);
          sim.pickDraft(pick);
        }
      }
      if (sim.berries > maxBerries) maxBerries = sim.berries;
      sim.continueFromDawn();
    }
  }

  let towersBuilt = 0, towersInHearthLight = 0;
  for (let y = 0; y < GRID_SIZE; y++) {
    for (let x = 0; x < GRID_SIZE; x++) {
      const t = sim.grid[y][x];
      if (t.tileId === 'squirrel_belfry' || t.tileId === 'bee_hive') {
        towersBuilt++;
        if (Math.hypot(x - sim.hearthPos.x, y - sim.hearthPos.y) <= 2.3) towersInHearthLight++;
      }
    }
  }

  const snap = sim.getTrailSnapshot();
  const avgCorners = snap.trailheads.reduce((s, th) => s + th.corners, 0) / Math.max(1, snap.trailheads.length);
  return {
    seed, keeper, policy,
    won: sim.phase === 'VICTORY',
    day: sim.day,
    hearthHp: sim.hearthHp,
    berriesEnd: sim.berries,
    maxBerries,
    trailLen: snap.totalTrailLength,
    bridges: snap.stats.bridgesBuilt,
    loops: snap.stats.loopsBuilt,
    landmarksLit: snap.landmarks.filter(l => l.isLit).length,
    snuffed: snap.stats.lanternsSnuffed,
    towersBuilt,
    towersInHearthLight,
    unplaceableSkips,
    paidSkips,
    pockets,
    waveDurations,
    draftOffers,
    draftPicks,
    tookDmgNights4to7,
    tookDmgNights1to6,
    reachedDay4: sim.day >= 4 || sim.phase === 'VICTORY',
    reachedDay8: sim.day >= 8 || sim.phase === 'VICTORY',
    avgCorners,
    draftSkipCount,
  };
}

const results: RunResult[] = [];
for (const seed of SEEDS) {
  for (const keeper of TRAIL_KEEPER_IDS) {
    for (const policy of POLICIES) {
      results.push(runOne(seed, keeper, policy));
    }
  }
}

const pct = (n: number, d: number) => d ? `${((n / d) * 100).toFixed(1)}%` : '0.0%';
const avg = (arr: number[]) => arr.length ? (arr.reduce((a, b) => a + b, 0) / arr.length).toFixed(2) : '0';

console.log(`=== TRAILCRAFT METRICS (${results.length} runs: ${SEEDS.length} seeds × ${TRAIL_KEEPER_IDS.length} keepers × ${POLICIES.length} policies) ===\n`);

console.log('--- WIN RATE BY POLICY ---');
for (const p of POLICIES) {
  const rs = results.filter(r => r.policy === p);
  const wins = rs.filter(r => r.won);
  console.log(`  ${p.padEnd(14)}: ${pct(wins.length, rs.length).padStart(6)} (${wins.length}/${rs.length}) | avgDay=${avg(rs.map(r => r.day))} | reachD4=${pct(rs.filter(r => r.reachedDay4).length, rs.length)} | clutch=${pct(wins.filter(r => r.hearthHp <= 3).length, wins.length)} | avgTrail=${avg(rs.map(r => r.trailLen))} | avgLoops=${avg(rs.map(r => r.loops))} | avgLandmarks=${avg(rs.map(r => r.landmarksLit))} | maxBerries=${avg(rs.map(r => r.maxBerries))}`);
}

const byPolicyRate = POLICIES.map(p => {
  const rs = results.filter(r => r.policy === p);
  return rs.filter(r => r.won).length / rs.length;
});
console.log(`\nAgency spread (best - random): ${((Math.max(...byPolicyRate) - byPolicyRate[0]) * 100).toFixed(1)}pp`);

console.log('\n--- WIN RATE BY KEEPER (excl. random) ---');
const nonRand = results.filter(r => r.policy !== 'random');
const keeperRates: number[] = [];
for (const k of TRAIL_KEEPER_IDS) {
  const rs = nonRand.filter(r => r.keeper === k);
  const w = rs.filter(r => r.won).length;
  keeperRates.push(w / rs.length);
  console.log(`  ${k.padEnd(10)}: ${pct(w, rs.length).padStart(6)} (${w}/${rs.length}) | avgHP_on_win=${avg(rs.filter(r => r.won).map(r => r.hearthHp))} | avgSnuffed=${avg(rs.map(r => r.snuffed))}`);
}
console.log(`Keeper spread (max - min): ${((Math.max(...keeperRates) - Math.min(...keeperRates)) * 100).toFixed(1)}pp`);

console.log('\n--- CORE HEALTH INDICATORS (synergy + loop_snake) ---');
const smart = results.filter(r => r.policy === 'synergy' || r.policy === 'loop_snake');
const smartWins = smart.filter(r => r.won);
const smartLosses = smart.filter(r => !r.won);
const dmgHits = smart.filter(r => r.tookDmgNights1to6);
const allWaves = smart.flatMap(r => r.waveDurations);
const totalTowers = smart.reduce((s, r) => s + r.towersBuilt, 0);
const hearthTowers = smart.reduce((s, r) => s + r.towersInHearthLight, 0);
console.log(`  Towers inside Hearth light: ${pct(hearthTowers, totalTowers)} (target <= 60%)`);
console.log(`  Reach Day 4: ${pct(smart.filter(r => r.reachedDay4).length, smart.length)} (target >= 85%)`);
console.log(`  Clutch wins (<=3 HP): ${pct(smartWins.filter(r => r.hearthHp <= 3).length, smartWins.length)} (target >= 15%)`);
console.log(`  Near-miss losses (Day 7+): ${pct(smartLosses.filter(r => r.day >= 7).length, smartLosses.length)} (target >= 35%)`);
console.log(`  Recovery rate (hit D1-6 -> D8+): ${pct(dmgHits.filter(r => r.reachedDay8).length, dmgHits.length)} (target >= 35%)`);
console.log(`  Avg wave duration: ${avg(allWaves)}s (min=${Math.min(...allWaves).toFixed(1)}s, max=${Math.max(...allWaves).toFixed(1)}s)`);
console.log(`  Nights 4-7 with Hearth dmg (per run): ${avg(smart.map(r => r.tookDmgNights4to7))}`);
console.log(`  Avg max berries held: ${avg(smart.map(r => r.maxBerries))} | End berries (wins): ${avg(smartWins.map(r => r.berriesEnd))}`);
console.log(`  Avg bridges built: ${avg(smart.map(r => r.bridges))} | Avg corners/trail: ${avg(smart.map(r => r.avgCorners))}`);
console.log(`  Avg loops built: ${avg(smart.map(r => r.loops))} | Avg landmarks lit: ${avg(smart.map(r => r.landmarksLit))}`);
console.log(`  Unplaceable skips total: ${smart.reduce((s, r) => s + r.unplaceableSkips, 0)} | Pockets: ${smart.reduce((s, r) => s + r.pockets, 0)}`);
console.log(`  Zero-damage victories: ${smartWins.filter(r => r.hearthHp === 10).length}/${smartWins.length} (${pct(smartWins.filter(r => r.hearthHp === 10).length, smartWins.length)})`);

console.log('\n--- WIN RATE BY SEED (smart policies) ---');
const seedRates: number[] = [];
for (const seed of SEEDS) {
  const rs = smart.filter(r => r.seed === seed);
  const w = rs.filter(r => r.won).length;
  seedRates.push(w / rs.length);
  const arch = new TrailSim(seed, 'badger').mapArchetype;
  console.log(`  seed ${String(seed).padEnd(5)} (${arch.padEnd(15)}): ${pct(w, rs.length).padStart(6)} (${w}/${rs.length}) | avgHP=${avg(rs.map(r => r.hearthHp))} | avgDay=${avg(rs.map(r => r.day))}`);
}
console.log(`Seed win-rate spread: ${((Math.max(...seedRates) - Math.min(...seedRates)) * 100).toFixed(1)}pp`);

console.log('\n--- LOSS DAY DISTRIBUTION (all non-random) ---');
const lossesByDay: Record<number, number> = {};
for (const r of nonRand.filter(x => !x.won)) {
  lossesByDay[r.day] = (lossesByDay[r.day] ?? 0) + 1;
}
console.log(' ', Object.entries(lossesByDay).sort((a, b) => Number(a[0]) - Number(b[0])).map(([d, c]) => `D${d}:${c}`).join('  '));

console.log('\n--- DRAFT OFFERS / PICKS / WIN RATE (smart policies) ---');
const smartBaseRate = smartWins.length / Math.max(1, smart.length);
const offerCounts = new Map<string, number>();
const pickCounts = new Map<string, number>();
const winWhenPicked = new Map<string, number>();
for (const r of smart) {
  for (const id of r.draftOffers) offerCounts.set(id, (offerCounts.get(id) ?? 0) + 1);
  for (const id of new Set(r.draftPicks)) {
    pickCounts.set(id, (pickCounts.get(id) ?? 0) + 1);
    if (r.won) winWhenPicked.set(id, (winWhenPicked.get(id) ?? 0) + 1);
  }
}
const rareIds = new Set([
  'flare_post', 'arc_conduit', 'royal_jelly', 'ricochet_acorns',
  'ember_tithe', 'loop_resonance', 'thorn_orchard', 'switchback_post', 'tidebreaker',
]);
for (const id of Array.from(offerCounts.keys()).sort((a, b) => (pickCounts.get(b) ?? 0) - (pickCounts.get(a) ?? 0))) {
  const offers = offerCounts.get(id) ?? 0;
  const picks = pickCounts.get(id) ?? 0;
  const wins = winWhenPicked.get(id) ?? 0;
  const delta = picks ? (((wins / picks) - smartBaseRate) * 100).toFixed(1) : '0.0';
  const tag = rareIds.has(id) ? ' [RARE]' : '';
  console.log(`  ${(id + tag).padEnd(24)} offers=${String(offers).padStart(3)} | picks=${String(picks).padStart(2)} (${pct(picks, offers).padStart(5)}) | win=${pct(wins, picks).padStart(6)} (${delta.startsWith('-') ? '' : '+'}${delta}pp)`);
}

console.log('\n--- ECONOMY CHECK (end berries across all runs) ---');
const endBerriesSorted = smart.map(r => r.berriesEnd).sort((a, b) => a - b);
const p90 = endBerriesSorted[Math.floor(endBerriesSorted.length * 0.9)];
console.log(`  p50 end berries: ${endBerriesSorted[Math.floor(endBerriesSorted.length * 0.5)]} | p90 end berries: ${p90} | max end berries: ${endBerriesSorted[endBerriesSorted.length - 1]}`);
console.log(`  Zero-lantern-snuffed runs (smart): ${pct(smart.filter(r => r.snuffed === 0).length, smart.length)}`);
