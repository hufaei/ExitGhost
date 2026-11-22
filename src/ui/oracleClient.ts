import type { Edits } from '../sim/layout';
import type { RunReport } from '../sim/metrics';
import { candidates, rankCandidates, type Candidate, type Evaluated } from '../sim/oracle';
import type { Scene } from '../sim/scene';
import type { OracleJob } from '../worker/oracle.worker';

export interface OracleResult {
  baseline: RunReport;
  ranked: Evaluated[];
}

export interface OracleHandle {
  promise: Promise<OracleResult>;
  cancel(): void;
}

/** Runs the baseline and every candidate on a small pool of module workers. */
export function consultOracle(
  scene: Scene,
  edits: Edits,
  n: number,
  seed: number,
  onProgress: (done: number, total: number) => void,
): OracleHandle {
  const list: Candidate[] = candidates(scene, edits);
  const jobs: { edits: Edits; candidate: Candidate | null }[] = [{ edits, candidate: null }, ...list.map((c) => ({ edits: c.edits, candidate: c }))];
  const reports: (RunReport | undefined)[] = new Array(jobs.length).fill(undefined);
  const size = Math.max(1, Math.min(4, navigator.hardwareConcurrency || 2, jobs.length));
  const workers: Worker[] = [];
  let next = 0;
  let done = 0;
  let cancelled = false;
  let rejectAll: (e: Error) => void = () => undefined;

  const promise = new Promise<OracleResult>((resolve, reject) => {
    rejectAll = reject;
    const finish = () => {
      for (const w of workers) w.terminate();
      const baseline = reports[0];
      if (!baseline) return reject(new Error('The baseline run failed'));
      const evaluated: Evaluated[] = [];
      jobs.forEach((j, i) => {
        const report = reports[i];
        if (j.candidate && report) evaluated.push({ candidate: j.candidate, report });
      });
      resolve({ baseline, ranked: rankCandidates(evaluated) });
    };
    const feed = (w: Worker) => {
      if (cancelled) return;
      if (next >= jobs.length) return;
      const index = next++;
      const job: OracleJob = { id: index, sceneId: scene.id, n, seed, edits: jobs[index]!.edits };
      w.postMessage(job);
    };
    for (let k = 0; k < size; k++) {
      let w: Worker;
      try {
        w = new Worker(new URL('../worker/oracle.worker.ts', import.meta.url), { type: 'module' });
      } catch (e) {
        cancelled = true;
        for (const x of workers) x.terminate();
        return reject(e instanceof Error ? e : new Error('Could not start a worker'));
      }
      w.onmessage = (e: MessageEvent<{ id: number; report?: RunReport; error?: string }>) => {
        const { id, report, error } = e.data;
        if (error && id === 0) {
          cancelled = true;
          for (const x of workers) x.terminate();
          return reject(new Error(error));
        }
        reports[id] = report;
        done++;
        onProgress(done, jobs.length);
        if (done === jobs.length) finish();
        else feed(w);
      };
      w.onerror = (ev) => {
        cancelled = true;
        for (const x of workers) x.terminate();
        reject(new Error(ev.message || 'The crystal ball clouded over'));
      };
      workers.push(w);
      feed(w);
    }
  });

  return {
    promise,
    cancel() {
      cancelled = true;
      for (const w of workers) w.terminate();
      rejectAll(new Error('cancelled'));
    },
  };
}
