// @ts-expect-error the project has no Node types
import { readdirSync, readFileSync } from 'node:fs';
// @ts-expect-error the project has no Node types
import { DatabaseSync } from 'node:sqlite';
import { expect, it } from 'vitest';
import { KEEP_DAYS, LIVE_HOST, PLAY_DATA_PATH } from '../src/playDataFormat';
import { newId, visit } from '../src/visit';
import worker, { type Env } from './index';

/** The real tables in a real SQLite, standing in for D1. */
function setUp() {
  const db = new DatabaseSync(':memory:');
  const folder = new URL('../migrations/', import.meta.url);
  for (const file of readdirSync(folder).sort()) db.exec(readFileSync(new URL(file, folder), 'utf8'));
  const DB = {
    prepare: (sql: string) => { const s = { run: () => {}, bind: (...v: any[]) => { s.run = () => { db.prepare(sql).run(...v); }; return s; } }; return s; },
    batch: async (list: any[]) => list.forEach((s) => s.run()),
  };
  const send = (id: string, sent = 1, extra = '') => worker.fetch(new Request(`https://${LIVE_HOST}${PLAY_DATA_PATH}`, {
    method: 'POST', headers: { origin: `https://${LIVE_HOST}` }, body: JSON.stringify({ sent, who: 'player', visit: { ...visit, id, extra }, run: null }),
  }), { DB } as Env);
  const one = (sql: string) => Object.values(db.prepare(sql).get()!)[0];
  const counted = () => one('SELECT bytes FROM storage');
  const real = () => one('SELECT coalesce(sum(length(CAST(data AS BLOB)) + 4096), 0) FROM visits');
  return { db, DB, send, one, counted, real };
}

it('counts the space used as rows are added, changed and deleted', async () => {
  const { DB, db, send, one, counted, real } = setUp();
  const id = newId();
  await send(id); await send(newId(), 1, 'é'.repeat(500));
  expect(counted()).toBe(real());
  await send(id, 2, 'longer'); await send(id, 1, 'an old version that arrives late');
  expect(one(`SELECT json_extract(data, '$.extra') FROM visits WHERE id = '${id}'`)).toBe('longer');
  expect(counted()).toBe(real());
  db.prepare('UPDATE visits SET seen = ? WHERE id = ?').run(new Date(Date.now() - (KEEP_DAYS + 1) * 86_400_000).toISOString(), id);
  await worker.scheduled(null, { DB } as Env);
  expect(one('SELECT count(*) FROM visits')).toBe(1);
  expect(counted()).toBe(real());
});

it('saves nothing once the space is used up, and starts again after a clear-out', async () => {
  const { db, send, one } = setUp();
  const id = newId();
  await send(id);
  db.exec('UPDATE storage SET most = bytes');
  expect((await send(newId())).status).toBe(204);
  await send(id, 2, 'more');
  expect(one('SELECT count(*) FROM visits')).toBe(1);
  expect(one('SELECT data FROM visits')).not.toContain('more');
  db.exec('DELETE FROM visits');
  await send(newId());
  expect(one('SELECT count(*) FROM visits')).toBe(1);
});
