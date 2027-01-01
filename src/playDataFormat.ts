import type { RunRecord } from './game/journal';
import type { Visit } from './visit';

// What the game and worker/index.ts agree on. Keep browser code out: the Worker loads this file.

/** Only the live site sends, so development, previews and automated playtests stay out of the data. */
export const LIVE_HOST = 'unfaded-wood.arraworld.workers.dev';
export const PLAY_DATA_PATH = '/api/play';
export const PLAY_DATA_MAX_BYTES = 48_000;
/** Play data is deleted this long after it was last updated. */
export const KEEP_DAYS = 180;

export interface PlayData {
  /** The player's clock, so versions that arrive out of order can be ignored. */
  sent: number;
  /** 'owner' for anyone who opened the game with ?me=1 on this device. Left out of reports. */
  who: 'player' | 'owner';
  visit: Visit;
  run: RunRecord | null;
}
