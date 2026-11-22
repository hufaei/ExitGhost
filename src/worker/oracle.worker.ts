/// <reference lib="webworker" />
import { sceneById } from '../scenes';
import { evaluate } from '../sim/oracle';
import type { Edits } from '../sim/layout';

export interface OracleJob {
  id: number;
  sceneId: string;
  n: number;
  seed: number;
  edits: Edits;
}

self.onmessage = (e: MessageEvent<OracleJob>) => {
  const job = e.data;
  const scene = sceneById(job.sceneId);
  if (!scene) {
    self.postMessage({ id: job.id, error: `Unknown venue ${job.sceneId}` });
    return;
  }
  const r = evaluate(scene, job.edits, job.n, job.seed);
  self.postMessage(r.ok ? { id: job.id, report: r.value } : { id: job.id, error: r.error });
};
