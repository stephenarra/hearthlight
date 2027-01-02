import type { RunRecord } from './game/journal';
import { LIVE_HOST, PLAY_DATA_PATH } from './playDataFormat';
import { visit } from './visit';

// Sends runs and visits from the live game to worker/index.ts. Each message holds the whole run so
// far, so a lost one is made good by the next. It must never slow the game down or show an error.

const OWNER_KEY = 'game.owner';
let last = '';

/** Opening the game with ?me=1 marks this device as the owner's, and ?me=0 undoes it. */
export function readOwner(search: string): boolean {
  try {
    const me = new URLSearchParams(search).get('me');
    if (me === '1') localStorage.setItem(OWNER_KEY, '1');
    if (me === '0') localStorage.removeItem(OWNER_KEY);
    return localStorage.getItem(OWNER_KEY) === '1';
  } catch { return false; }
}

/** Returns whether anything was sent. */
export function sendPlayData(run: RunRecord | null, sharing: boolean): boolean {
  try {
    if (!sharing || location.hostname !== LIVE_HOST || navigator.webdriver) return false;
    // Runs saved before runs had an id can't be told apart.
    const known = run?.checkpoint.info ? run : null;
    const body = JSON.stringify({ visit, run: known });
    if (body === last) return false;
    // Build final payload without re-serializing `visit` and `known` a second time.
    const who = readOwner(location.search) ? 'owner' : 'player';
    const payload = `{"sent":${Date.now()},"who":"${who}",${body.slice(1)}`;
    const sent = navigator.sendBeacon(PLAY_DATA_PATH, payload);
    if (sent) last = body;
    return sent;
  } catch { return false; }
}
