import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { buildFlowField } from '../../src/sim/flowField';
import { WALL } from '../../src/sim/grid';
import { stepState } from '../../src/sim/motion';
import { CELL_M, MAX_SPEED } from '../../src/sim/params';
import { createRun } from '../../src/sim/run';
import { SpatialHash } from '../../src/sim/spatialHash';
import { createState } from '../../src/sim/state';
import { editedArb, mustParse, seedArb } from '../helpers';

const cellOf = (scene: { w: number }, x: number, y: number) => Math.floor(y / CELL_M) * scene.w + Math.floor(x / CELL_M);

describe('motion invariants over random scenes', () => {
  // The 60 generated scenarios can exceed the default timeout on CI runners.
  it('conserves ghosts, keeps them out of walls and finite and below the speed cap (Properties 2, 3, 4)', { timeout: 15_000 }, () => {
    fc.assert(
      fc.property(editedArb, seedArb, fc.integer({ min: 2, max: 50 }), ({ scene, layout }, seed, n) => {
        const r = createRun(scene, layout, n, seed);
        fc.pre(r.ok);
        if (!r.ok) return;
        const run = r.value;
        const s = run.state;
        const evacuated = new Uint8Array(n);
        for (let step = 0; step < 300 && !run.finished(); step++) {
          const px = s.x.slice();
          const py = s.y.slice();
          run.advance(1);
          let done = 0;
          for (let i = 0; i < n; i++) {
            if (evacuated[i]) expect(s.status[i]).toBe(1);
            if (s.status[i]) {
              evacuated[i] = 1;
              done++;
              continue;
            }
            const x = s.x[i]!;
            const y = s.y[i]!;
            expect(Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(s.vx[i]!) && Number.isFinite(s.vy[i]!)).toBe(true);
            expect(Math.sqrt(s.vx[i]! ** 2 + s.vy[i]! ** 2)).toBeLessThanOrEqual(MAX_SPEED + 1e-9);
            expect(x).toBeGreaterThan(0);
            expect(y).toBeGreaterThan(0);
            expect(x).toBeLessThan(scene.w * CELL_M);
            expect(y).toBeLessThan(scene.h * CELL_M);
            expect(layout.kind[cellOf(scene, x, y)]).not.toBe(WALL);
            // No diagonal slip between two wall cells that share a corner.
            const ocx = Math.floor(px[i]! / CELL_M);
            const ocy = Math.floor(py[i]! / CELL_M);
            const ncx = Math.floor(x / CELL_M);
            const ncy = Math.floor(y / CELL_M);
            if (ocx !== ncx && ocy !== ncy) {
              const a = layout.kind[ocy * scene.w + ncx] === WALL;
              const b = layout.kind[ncy * scene.w + ocx] === WALL;
              expect(a && b).toBe(false);
            }
          }
          expect(s.active + done).toBe(n);
        }
      }),
      { numRuns: 60 },
    );
  });
});

describe('edge cases', () => {
  const scene = mustParse(['#########', '#ccccccc#', '#ccccccc#', '#ccccccc#', '####E####'].join('\n'));
  const field = buildFlowField(scene.layout);
  const world = (xs: number[], ys: number[]) => {
    const n = xs.length;
    const state = createState(n, Float64Array.from(xs), Float64Array.from(ys), new Float64Array(n).fill(1.3));
    return { state, hash: new SpatialHash(scene.w * CELL_M, scene.h * CELL_M, n) };
  };

  it('separates two ghosts that start at exactly the same point, without NaN', () => {
    const { state, hash } = world([2, 2], [1, 1]);
    for (let i = 0; i < 100; i++) stepState(state, scene.layout, field, hash);
    expect(Number.isFinite(state.x[0]! + state.y[0]! + state.x[1]! + state.y[1]!)).toBe(true);
    const d = Math.hypot(state.x[0]! - state.x[1]!, state.y[0]! - state.y[1]!);
    expect(d).toBeGreaterThan(0.3);
  });

  it('keeps a ghost standing exactly on a wall edge or in a corner finite and out of the wall', () => {
    const { state, hash } = world([0.5, 0.5, 3.99], [0.5, 1.0, 1.0]);
    for (let i = 0; i < 200; i++) stepState(state, scene.layout, field, hash);
    for (let i = 0; i < 3; i++) {
      expect(Number.isFinite(state.x[i]! + state.y[i]!)).toBe(true);
      if (!state.status[i]) expect(scene.layout.kind[cellOf(scene, state.x[i]!, state.y[i]!)]).not.toBe(WALL);
    }
  });
});
