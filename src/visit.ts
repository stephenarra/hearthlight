// What this visit was like: did the game load, and how well does it run here?
// Kept in memory, added to exported runs, and sent by playData.ts if the player shares play data.
export interface Visit {
  id: string;
  build: string;
  touch: boolean;
  screen: [width: number, height: number, pixelRatio: number];
  /** Milliseconds from opening the page until the title could be used, and until every model was in. */
  readyMs: number | null;
  assetsMs: number | null;
  status: 'loading' | 'ready' | 'error';
  contextLost: number;
  /** The lowest picture quality the game fell back to, and the frame time when last checked. */
  quality: string | null;
  frameMs: number | null;
  errors: string[];
}

const TIERS = ['low', 'balanced', 'high'];
const browser = typeof window !== 'undefined';
// randomUUID is missing when a phone opens the dev server over plain http.
export const newId = (): string => Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => b.toString(16).padStart(2, '0')).join('');

export const visit: Visit = {
  id: newId(),
  // Written into the page by vite.config.ts. Names the copy of the rules this page runs.
  build: (browser && document.querySelector<HTMLMetaElement>('meta[name="build"]')?.content) || 'unknown',
  touch: browser && matchMedia('(pointer: coarse)').matches,
  screen: browser ? [innerWidth, innerHeight, devicePixelRatio] : [0, 0, 1],
  readyMs: null,
  assetsMs: null,
  status: 'loading',
  contextLost: 0,
  quality: null,
  frameMs: null,
  errors: [],
};

export function noteError(error: unknown): void {
  const text = (error instanceof Error ? error.message : String(error)).slice(0, 200);
  if (visit.errors.length < 5 && !visit.errors.includes(text)) visit.errors.push(text);
}

export function notePerformance({ quality, frameMs }: { quality: string; frameMs: number }): void {
  if (visit.quality === null || TIERS.indexOf(quality) < TIERS.indexOf(visit.quality)) visit.quality = quality;
  visit.frameMs = Math.round(frameMs * 10) / 10;
}

if (browser) {
  window.addEventListener('error', (e) => noteError(e.error ?? e.message));
  window.addEventListener('unhandledrejection', (e) => noteError(e.reason));
}
