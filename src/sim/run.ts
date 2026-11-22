import { buildFlowField, desiredDirection, unreachableCrowdCells, type FlowField } from './flowField';
import { err, ok, type Layout, type Result } from './grid';
import { Metrics, type RunReport } from './metrics';
import { stepState } from './motion';
import { CELL_M, TIMEOUT_STEPS } from './params';
import type { Scene } from './scene';
import { spawnGhosts } from './spawn';
import { SpatialHash } from './spatialHash';
import { createState, type SimState } from './state';

const dir = new Float64Array(2);

export interface Run {
  scene: Scene;
  layout: Layout;
  field: FlowField;
  state: SimState;
  hash: SpatialHash;
  metrics: Metrics;
  finished(): boolean;
  advance(steps: number): void;
  report(): RunReport;
}

export interface RunOptions {
  afterimage?: boolean;
  /** Skip the reachability check so the editor can still show the crowd on a broken layout. Never advance such a run. */
  preview?: boolean;
}

/** Everything that stops a run from starting, before any simulation work is done. */
export function checkStartable(scene: Scene, field: FlowField): Result<true> {
  const stuck = unreachableCrowdCells(field, scene.crowd);
  if (stuck.length > 0) {
    return err(`${stuck.length} crowd cells cannot reach any exit. Open a path before ringing the bell.`);
  }
  return ok(true);
}

export function createRun(scene: Scene, layout: Layout, n: number, seed: number, opts: RunOptions = {}): Result<Run> {
  const field = buildFlowField(layout);
  const startable = checkStartable(scene, field);
  if (!startable.ok && !opts.preview) return startable;
  const spawn = spawnGhosts(scene, n, seed);
  if (!spawn.ok) return spawn;

  const state = createState(n, spawn.value.x, spawn.value.y, spawn.value.v0);
  for (let i = 0; i < n; i++) {
    desiredDirection(field, state.x[i]!, state.y[i]!, dir);
    state.vx[i] = state.v0[i]! * dir[0]!;
    state.vy[i] = state.v0[i]! * dir[1]!;
  }
  const hash = new SpatialHash(layout.w * CELL_M, layout.h * CELL_M, n);
  const metrics = new Metrics(layout, opts.afterimage === true);

  const run: Run = {
    scene,
    layout,
    field,
    state,
    hash,
    metrics,
    finished: () => state.active === 0 || state.step >= TIMEOUT_STEPS,
    advance(steps: number) {
      for (let k = 0; k < steps && !run.finished(); k++) {
        stepState(state, layout, field, hash);
        metrics.update(state);
      }
    },
    report(): RunReport {
      const exitUsage = new Array<number>(scene.exits.length).fill(0);
      for (let i = 0; i < state.n; i++) if (state.status[i]) exitUsage[state.exitId[i]!]!++;
      return {
        n: state.n,
        step: state.step,
        clearStep: state.active === 0 ? metrics.clearStep : null,
        remaining: state.active,
        peakDensity: metrics.peakDensity,
        severeSteps: metrics.severeSteps,
        exitUsage,
      };
    },
  };
  return ok(run);
}

/** Headless run to completion (or timeout). Shared by tests, workers, and MCP. */
export function runToEnd(scene: Scene, layout: Layout, n: number, seed: number): Result<RunReport> {
  const r = createRun(scene, layout, n, seed);
  if (!r.ok) return r;
  r.value.advance(TIMEOUT_STEPS);
  return ok(r.value.report());
}
