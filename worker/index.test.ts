import { expect, it } from 'vitest';
import { mapInfo } from '../src/game/dayFacts';
import { newCheckpoint, runRecord } from '../src/game/journal';
import { Sim } from '../src/game/sim';
import { LIVE_HOST, PLAY_DATA_MAX_BYTES, PLAY_DATA_PATH } from '../src/playDataFormat';
import { newId, visit } from '../src/visit';
import worker from './index';

const sim = new Sim(1);
const info = { id: newId(), visit: visit.id, n: 1, source: 'menu' as const, fromDay: 1, startedAt: '', rules: 'r', builds: [], ...mapInfo(sim) };
const good = { sent: 5, who: 'player', visit, run: runRecord({ ...newCheckpoint(sim), info }, sim, null) };

async function post(body: unknown, { origin = `https://${LIVE_HOST}`, path = PLAY_DATA_PATH, allowed = true, broken = false } = {}) {
  const rows: unknown[][] = [];
  const statement = { bind: (...v: unknown[]) => { rows.push(v); return statement; } };
  const env = {
    DB: { prepare: () => statement, batch: async () => { if (broken) throw new Error('full'); } },
    LIMIT: { limit: async () => ({ success: allowed }) },
  };
  const text = typeof body === 'string' ? body : JSON.stringify(body);
  const request = new Request(`https://${LIVE_HOST}${path}`, { method: 'POST', body: text, headers: { origin, 'cf-connecting-ip': '203.0.113.9' } });
  return { status: (await worker.fetch(request, env)).status, rows };
}

it('stores a visit and its run, and never the address it came from', async () => {
  const { status, rows } = await post(good);
  expect(status).toBe(204);
  expect(rows.map((r) => r[0])).toEqual([visit.id, info.id]);
  expect(JSON.stringify(rows)).not.toContain('203.0.113.9');
  expect((await post({ ...good, run: null })).rows).toHaveLength(1);
});

it('turns down anything else', async () => {
  const status = async (...args: Parameters<typeof post>) => (await post(...args)).status;
  expect(await status(good, { origin: 'https://elsewhere.example' })).toBe(403);
  expect(await status(good, { path: '/api/other' })).toBe(404);
  expect(await status(good, { allowed: false })).toBe(429);
  expect(await status(good, { broken: true })).toBe(503);
  expect(await status('x'.repeat(PLAY_DATA_MAX_BYTES + 1))).toBe(413);
  for (const bad of ['{', 'null', '[]', { ...good, who: 'me' }, { ...good, visit: { id: 'x' } }, { ...good, run: {} }, { ...good, run: { ...good.run, checkpoint: newCheckpoint(sim) } }]) {
    expect(await status(bad), JSON.stringify(bad).slice(0, 60)).toBe(400);
  }
});
