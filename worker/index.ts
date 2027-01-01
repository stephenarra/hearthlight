// Receives play data from the live game and stores it. Everything else is served as static files.
// Cloudflare won't start it if this file exports anything but the handlers and types.
// Never store or log the sender's IP address. It is only used to limit how often one address can send.
import { readRunRecord } from '../src/game/journal';
import { KEEP_DAYS, PLAY_DATA_MAX_BYTES, PLAY_DATA_PATH, type PlayData } from '../src/playDataFormat';

interface Statement { bind(...values: unknown[]): Statement }
export interface Env {
  DB?: { prepare(sql: string): Statement; batch(statements: Statement[]): Promise<unknown> };
  LIMIT?: { limit(options: { key: string }): Promise<{ success: boolean }> };
}

const isId = (id: unknown): id is string => typeof id === 'string' && /^[0-9a-f]{16}$/.test(id);

function parse(text: string): PlayData | null {
  let body: Partial<PlayData> | null;
  try { body = JSON.parse(text); } catch { return null; }
  if (!body || typeof body !== 'object' || !Number.isSafeInteger(body.sent) || (body.who !== 'player' && body.who !== 'owner')) return null;
  if (!isId(body.visit?.id)) return null;
  if (body.run !== null) {
    // A page left open during an update still sends the old names.
    const run = readRunRecord(body.run);
    if (!run || !isId(run.checkpoint.info?.id)) return null;
    body.run = run;
  }
  return body as PlayData;
}

// Saves nothing once the space set aside in migrations/0002_storage_cap.sql is used up.
const save = (table: 'visits' | 'runs') => `INSERT INTO ${table} (id, at, seen, sent, who, data)
  SELECT ?1, ?2, ?2, ?3, ?4, ?5 WHERE (SELECT bytes < most FROM storage)
  ON CONFLICT (id) DO UPDATE SET seen = excluded.seen, sent = excluded.sent, who = excluded.who, data = excluded.data WHERE excluded.sent >= sent`;

const reply = (status: number) => new Response(null, { status });

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname !== PLAY_DATA_PATH) return reply(404);
    if (request.method !== 'POST') return reply(405);
    if (request.headers.get('origin') !== url.origin) return reply(403);
    if (Number(request.headers.get('content-length')) > PLAY_DATA_MAX_BYTES) return reply(413);
    if (!env.DB) return reply(503);
    if (env.LIMIT && !(await env.LIMIT.limit({ key: request.headers.get('cf-connecting-ip') ?? 'unknown' })).success) return reply(429);
    const bytes = await request.arrayBuffer();
    if (bytes.byteLength > PLAY_DATA_MAX_BYTES) return reply(413);
    const data = parse(new TextDecoder().decode(bytes));
    if (!data) return reply(400);
    const now = new Date().toISOString();
    const { visit, run, sent, who } = data;
    const writes = [env.DB.prepare(save('visits')).bind(visit.id, now, sent, who, JSON.stringify(visit))];
    if (run) writes.push(env.DB.prepare(save('runs')).bind(run.checkpoint.info!.id, now, sent, who, JSON.stringify(run)));
    try { await env.DB.batch(writes); } catch { return reply(503); }
    return reply(204);
  },

  /** Runs once a day, set in wrangler.jsonc. */
  async scheduled(_event: unknown, env: Env): Promise<void> {
    if (!env.DB) return;
    const { DB } = env, before = new Date(Date.now() - KEEP_DAYS * 86_400_000).toISOString();
    await DB.batch(['visits', 'runs'].map((table) => DB.prepare(`DELETE FROM ${table} WHERE seen < ?1`).bind(before)));
  },
};
