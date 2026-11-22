import { SCENES, sceneById } from '../../src/scenes';
import type { Result } from '../../src/sim/grid';
import { applyEdits, emptyEdits, normalizeEdits, type Edits } from '../../src/sim/layout';
import type { RunReport } from '../../src/sim/metrics';
import { consult } from '../../src/sim/oracle';
import { ALLOWED_GHOST_COUNTS, DT_S } from '../../src/sim/params';
import { runToEnd } from '../../src/sim/run';
import { decodeShare, encodeShare } from '../../src/sim/share';

export interface ScenarioInput {
  scene?: string;
  n?: number;
  seed?: number;
  edits?: Partial<Edits>;
  share?: string;
}

const err = (error: string): Result<never> => ({ ok: false, error });

/** Turns tool input into a scene, edits, ghost count and seed. A share string wins over the other fields. */
function resolve(input: ScenarioInput): Result<{ sceneId: string; n: number; seed: number; edits: Edits }> {
  if (input.share !== undefined) {
    const r = decodeShare(input.share.startsWith('#') ? input.share : `#${input.share}`, SCENES);
    if (!r.ok) return r;
    return { ok: true, value: { sceneId: r.value.scene, n: r.value.n, seed: r.value.seed, edits: r.value.edits } };
  }
  const scene = sceneById(input.scene ?? SCENES[0]!.id);
  if (!scene) return err(`Unknown scene "${input.scene}". Use list_scenes.`);
  const n = input.n ?? scene.defaultGhosts;
  if (!ALLOWED_GHOST_COUNTS.some((c) => c === n)) return err(`n must be one of ${ALLOWED_GHOST_COUNTS.join(', ')}`);
  const edits = normalizeEdits({ ...emptyEdits(), ...input.edits });
  return { ok: true, value: { sceneId: scene.id, n, seed: input.seed ?? 1, edits } };
}

/** Human-friendly report: seconds instead of steps. */
export function describe(r: RunReport) {
  return {
    cleared: r.clearStep !== null,
    clearTimeSeconds: r.clearStep === null ? null : Number((r.clearStep * DT_S).toFixed(2)),
    remaining: r.remaining,
    peakDensityPerM2: Number(r.peakDensity.toFixed(2)),
    severeCongestionSeconds: Number((r.severeSteps * DT_S).toFixed(2)),
    exitUsage: r.exitUsage,
  };
}

export function listScenes() {
  return SCENES.map((s) => ({
    id: s.id,
    name: s.name,
    defaultGhosts: s.defaultGhosts,
    noiseBand: s.noiseBand,
    exits: s.exits.map((e) => ({ id: e.id, widthCells: e.w0, minCells: e.min, maxCells: e.max, side: e.side })),
    partitions: s.partitions.length,
  }));
}

export function runScenario(input: ScenarioInput): Result<unknown> {
  const p = resolve(input);
  if (!p.ok) return p;
  const scene = sceneById(p.value.sceneId)!;
  const layout = applyEdits(scene, p.value.edits);
  if (!layout.ok) return layout;
  const report = runToEnd(scene, layout.value, p.value.n, p.value.seed);
  if (!report.ok) return report;
  return {
    ok: true,
    value: {
      scene: scene.id,
      n: p.value.n,
      seed: p.value.seed,
      ...describe(report.value),
      share: encodeShare({ scene: scene.id, n: p.value.n, seed: p.value.seed, edits: p.value.edits }),
    },
  };
}

export function consultOracle(input: ScenarioInput, top = 5): Result<unknown> {
  const p = resolve(input);
  if (!p.ok) return p;
  const scene = sceneById(p.value.sceneId)!;
  const r = consult(scene, p.value.edits, p.value.n, p.value.seed);
  if (!r.ok) return r;
  return {
    ok: true,
    value: {
      scene: scene.id,
      noiseBand: scene.noiseBand,
      baseline: describe(r.value.baseline),
      ranked: r.value.ranked.slice(0, top).map((c) => ({
        label: c.candidate.label,
        ...describe(c.report),
        share: encodeShare({ scene: scene.id, n: p.value.n, seed: p.value.seed, edits: c.candidate.edits }),
      })),
    },
  };
}
