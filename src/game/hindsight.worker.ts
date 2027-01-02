import { findHindsight, type Hindsight } from './hindsight';
import type { Checkpoint } from './journal';

export interface HindsightRequest {
  id: number;
  checkpoint: Checkpoint;
}

export interface HindsightResponse {
  id: number;
  result: Hindsight | null;
}

interface WorkerScope {
  onmessage: ((event: MessageEvent<HindsightRequest>) => void) | null;
  postMessage: (message: HindsightResponse) => void;
}

const workerSelf = self as unknown as WorkerScope;

workerSelf.onmessage = (event: MessageEvent<HindsightRequest>) => {
  const { id, checkpoint } = event.data;
  try {
    workerSelf.postMessage({ id, result: findHindsight(checkpoint) });
  } catch {
    workerSelf.postMessage({ id, result: null });
  }
};
