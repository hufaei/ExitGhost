import { unreachableCrowdCells, buildFlowField } from './flowField';
import { err, ok, type Result } from './grid';
import { applyEdits, drawCells, normalizeEdits, type Edits } from './layout';
import type { RunReport } from './metrics';
import { runToEnd } from './run';
import { exitWidthProblem, type Scene } from './scene';

export interface Candidate {
  label: string;
  edits: Edits;
}

export interface Evaluated {
  candidate: Candidate;
  report: RunReport;
}

/** Whole-venue direction of a partition, for labels. */
function placeName(scene: Scene, cells: number[]): string {
  let sx = 0;
  let sy = 0;
  for (const c of cells) {
    sx += (c % scene.w) / scene.w;
    sy += Math.floor(c / scene.w) / scene.h;
  }
  const fx = sx / cells.length;
  const fy = sy / cells.length;
  const v = fy < 0.34 ? 'north' : fy > 0.66 ? 'south' : '';
  const h = fx < 0.34 ? 'west' : fx > 0.66 ? 'east' : '';
  return [v, h].filter(Boolean).join('-') || 'central';
}

/** Cells of a 2 x 2 pillar centred in front of an exit, near edge 3 cells inside the boundary. */
function pillarInFront(scene: Scene, edits: Edits, exitId: string): number[] {
  const exit = scene.exits.find((e) => e.id === exitId)!;
  const width = edits.exitWidths[exitId] ?? exit.w0;
  const start = exit.a - Math.floor((width - exit.w0) / 2);
  const u0 = start + Math.floor((width - 1) / 2);
  const out: number[] = [];
  for (const depth of [3, 4]) {
    for (const du of [0, 1]) {
      const u = u0 + du;
      switch (exit.side) {
        case 'N':
          out.push(depth * scene.w + u);
          break;
        case 'S':
          out.push((scene.h - 1 - depth) * scene.w + u);
          break;
        case 'W':
          out.push(u * scene.w + depth);
          break;
        case 'E':
          out.push(u * scene.w + (scene.w - 1 - depth));
          break;
      }
    }
  }
  return out;
}

/** Every edit the crystal ball tries, in a fixed order. */
export function candidates(scene: Scene, edits: Edits): Candidate[] {
  const base = normalizeEdits(edits);
  const out: Candidate[] = [];
  const removed = new Set(base.removed);

  // 1. Remove each partition that is still standing.
  const seen = new Map<string, number>();
  scene.partitions.forEach((cells) => {
    const standing = cells.filter((c) => !removed.has(c));
    if (standing.length === 0) return;
    const place = placeName(scene, cells);
    const metres = cells.length * 0.5;
    const key = `${place} ${metres}`;
    const count = (seen.get(key) ?? 0) + 1;
    seen.set(key, count);
    const label = `Remove the ${place} wall (${metres} m)${count > 1 ? ` #${count}` : ''}`;
    out.push({ label, edits: normalizeEdits({ ...base, removed: [...base.removed, ...cells] }) });
  });

  // 2. Widen each exit by 1 m.
  for (const exit of scene.exits) {
    const width = base.exitWidths[exit.id] ?? exit.w0;
    const target = width + 2;
    if (exitWidthProblem(scene, exit, target) !== null) continue;
    out.push({
      label: `Widen Exit ${exit.id} to ${target * 0.5} m`,
      edits: normalizeEdits({ ...base, exitWidths: { ...base.exitWidths, [exit.id]: target } }),
    });
  }

  // 3. A pillar in front of each exit.
  for (const exit of scene.exits) {
    const r = drawCells(scene, base, pillarInFront(scene, base, exit.id));
    if (!r.ok) continue;
    out.push({ label: `Pillar in front of Exit ${exit.id}`, edits: r.value });
  }

  // Keep only candidates that really change the layout and keep every crowd cell connected.
  const current = JSON.stringify(base);
  return out.filter((c) => {
    if (JSON.stringify(normalizeEdits(c.edits)) === current) return false;
    const layout = applyEdits(scene, c.edits);
    if (!layout.ok) return false;
    return unreachableCrowdCells(buildFlowField(layout.value), scene.crowd).length === 0;
  });
}

/** Headless evaluation of one edit set. */
export function evaluate(scene: Scene, edits: Edits, n: number, seed: number): Result<RunReport> {
  const layout = applyEdits(scene, edits);
  if (!layout.ok) return err(layout.error);
  return runToEnd(scene, layout.value, n, seed);
}

const key = (r: RunReport): [number, number, number] => [
  r.clearStep !== null ? 0 : 1,
  r.clearStep !== null ? r.clearStep : r.remaining,
  r.severeSteps,
];

/** Best first. Cleared runs beat uncleared; ties fall back to generation order (stable sort). */
export function rankCandidates(items: Evaluated[]): Evaluated[] {
  return [...items].sort((a, b) => {
    const ka = key(a.report);
    const kb = key(b.report);
    return ka[0] - kb[0] || ka[1] - kb[1] || ka[2] - kb[2];
  });
}

/** Whether a candidate beats the current layout by more than the scene's noise band. */
export function improves(current: RunReport, cand: RunReport, noiseBand: number): boolean {
  if (current.clearStep === null) {
    return cand.clearStep !== null || cand.remaining < current.remaining;
  }
  if (cand.clearStep === null) return false;
  return cand.clearStep < current.clearStep * (1 - noiseBand);
}

/** Sequential oracle, used by tests and the MCP server. The browser spreads the same work over workers. */
export function consult(scene: Scene, edits: Edits, n: number, seed: number): Result<{ baseline: RunReport; ranked: Evaluated[] }> {
  const baseline = evaluate(scene, edits, n, seed);
  if (!baseline.ok) return baseline;
  const items: Evaluated[] = [];
  for (const candidate of candidates(scene, edits)) {
    const r = evaluate(scene, candidate.edits, n, seed);
    if (r.ok) items.push({ candidate, report: r.value });
  }
  return ok({ baseline: baseline.value, ranked: rankCandidates(items) });
}
