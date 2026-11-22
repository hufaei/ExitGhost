import type { RunReport } from '../sim/metrics';
import { DT_S } from '../sim/params';
import type { Scene } from '../sim/scene';

export const seconds = (steps: number): string => `${(steps * DT_S).toFixed(1)} s`;

export function clearText(r: RunReport, finished: boolean): string {
  if (r.clearStep !== null) return seconds(r.clearStep);
  if (finished) return `not cleared, ${r.remaining} remain`;
  return seconds(r.step);
}

export function exitShare(r: RunReport, scene: Scene): string {
  const total = r.exitUsage.reduce((a, b) => a + b, 0);
  if (total === 0) return '–';
  return scene.exits.map((e, i) => `${e.id} ${Math.round((r.exitUsage[i]! / total) * 100)}%`).join(' · ');
}

export type Verdict = { kind: 'better' | 'worse' | 'same'; text: string };

/** Compares two finished runs on clear time, using the scene's noise band. */
export function verdict(before: RunReport, after: RunReport, noiseBand: number): Verdict {
  if (before.clearStep === null && after.clearStep === null) {
    const d = before.remaining - after.remaining;
    if (d > 0) return { kind: 'better', text: `Better: ${d} fewer spirits left inside` };
    if (d < 0) return { kind: 'worse', text: `Worse: ${-d} more spirits left inside` };
    return { kind: 'same', text: 'About the same: neither run cleared the venue' };
  }
  if (before.clearStep === null) return { kind: 'better', text: 'Better: the venue now clears, and before it did not' };
  if (after.clearStep === null) return { kind: 'worse', text: 'Worse: the venue no longer clears' };
  const rel = (after.clearStep - before.clearStep) / before.clearStep;
  const pct = Math.round(Math.abs(rel) * 100);
  const band = Math.round(noiseBand * 100);
  if (rel < -noiseBand) return { kind: 'better', text: `Better: clears ${pct}% faster (${seconds(before.clearStep - after.clearStep)})` };
  if (rel > noiseBand) return { kind: 'worse', text: `Worse: clears ${pct}% slower (${seconds(after.clearStep - before.clearStep)})` };
  return { kind: 'same', text: `About the same: within the ±${band}% that seeds alone can change` };
}

export const signed = (n: number, digits = 1, unit = ''): string => `${n > 0 ? '+' : n < 0 ? '−' : ''}${Math.abs(n).toFixed(digits)}${unit}`;
