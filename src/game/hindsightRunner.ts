import { findHindsight, type Hindsight } from './hindsight';
import type { Checkpoint } from './journal';
import type { HindsightRequest, HindsightResponse } from './hindsight.worker';

export interface HindsightJob {
  promise: Promise<Hindsight | null>;
  cancel: () => void;
}

let worker: Worker | null = null;
let nextId = 1;
const pending = new Map<number, (result: Hindsight | null) => void>();

function resetWorker(): void {
  if (worker) {
    worker.onmessage = null;
    worker.onerror = null;
    worker.onmessageerror = null;
    worker.terminate();
    worker = null;
  }
  const resolvers = Array.from(pending.values());
  pending.clear();
  for (const resolve of resolvers) resolve(null);
}

function getWorker(): Worker | null {
  if (typeof Worker === 'undefined') return null;
  if (worker) return worker;
  try {
    const instance = new Worker(new URL('./hindsight.worker.ts', import.meta.url), { type: 'module' });
    instance.onmessage = (event: MessageEvent<HindsightResponse>) => {
      const { id, result } = event.data;
      const resolve = pending.get(id);
      if (!resolve) return;
      pending.delete(id);
      resolve(result);
    };
    instance.onerror = () => {
      resetWorker();
    };
    instance.onmessageerror = () => {
      resetWorker();
    };
    worker = instance;
    return instance;
  } catch {
    return null;
  }
}

export function runHindsightAsync(checkpoint: Checkpoint): HindsightJob {
  const instance = getWorker();
  if (!instance) {
    let result: Hindsight | null = null;
    try {
      result = findHindsight(checkpoint);
    } catch {
      result = null;
    }
    return {
      promise: Promise.resolve(result),
      cancel: () => {},
    };
  }

  const id = nextId++;
  let resolveJob!: (result: Hindsight | null) => void;
  const promise = new Promise<Hindsight | null>((resolve) => {
    resolveJob = resolve;
  });
  pending.set(id, resolveJob);

  const cancel = () => {
    if (!pending.has(id)) return;
    const isActivelyRunning = pending.keys().next().value === id;
    if (isActivelyRunning) {
      // Stop the in-flight brute-force search immediately rather than burning CPU.
      resetWorker();
      return;
    }
    pending.delete(id);
    resolveJob(null);
  };

  try {
    const request: HindsightRequest = { id, checkpoint };
    instance.postMessage(request);
  } catch {
    pending.delete(id);
    resolveJob(null);
  }

  return { promise, cancel };
}

export function disposeHindsightWorker(): void {
  resetWorker();
}
