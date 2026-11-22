import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { SCENES } from '../../src/scenes';
import { hashFloat64 } from '../../src/sim/fmath';
import { TIMEOUT_STEPS } from '../../src/sim/params';
import { createRun, runToEnd } from '../../src/sim/run';
import { editedArb, mustParse, seedArb } from '../helpers';

describe('determinism (design Property 1)', () => {
  it('identical inputs give identical state, however the steps are chunked', () => {
    fc.assert(
      fc.property(editedArb, seedArb, fc.integer({ min: 2, max: 40 }), ({ scene, layout }, seed, n) => {
        const a = createRun(scene, layout, n, seed);
        const b = createRun(scene, layout, n, seed);
        fc.pre(a.ok && b.ok);
        if (!a.ok || !b.ok) return;
        a.value.advance(120);
        for (const k of [1, 7, 3, 50, 59]) b.value.advance(k);
        expect(b.value.state.step).toBe(a.value.state.step);
        for (const key of ['x', 'y', 'vx', 'vy'] as const) expect(b.value.state[key]).toEqual(a.value.state[key]);
        expect(b.value.report()).toEqual(a.value.report());
      }),
      { numRuns: 40 },
    );
  });

  it('matches a recorded golden hash, so any numeric change is noticed', () => {
    const scene = SCENES[0]!;
    const r = createRun(scene, scene.layout, 100, 1);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    r.value.advance(500);
    const s = r.value.state;
    // Recorded after tuning. If you changed physics on purpose, update this value.
    expect(hashFloat64([s.x, s.y, s.vx, s.vy])).toBe(GOLDEN);
  });
});

// Depends on src/sim numerics and on the ballroom map. Update both together on purpose.`nconst GOLDEN = 871133723;

// Depends on the src/sim numerics and on the ballroom map. Update it on purpose when either changes.
const GOLDEN = 871133723;

describe('metrics (design Property 10)', () => {
  it('stay inside their bounds and agree with each other', () => {
    fc.assert(
      fc.property(editedArb, seedArb, fc.integer({ min: 2, max: 40 }), ({ scene, layout }, seed, n) => {
        const r = createRun(scene, layout, n, seed);
        fc.pre(r.ok);
        if (!r.ok) return;
        r.value.advance(TIMEOUT_STEPS);
        const rep = r.value.report();
        expect(rep.severeSteps).toBeLessThanOrEqual(rep.step);
        expect(rep.peakDensity).toBeGreaterThanOrEqual(0);
        expect(rep.exitUsage.reduce((p, q) => p + q, 0)).toBe(n - rep.remaining);
        if (rep.clearStep === null) {
          expect(rep.remaining).toBeGreaterThan(0);
          expect(rep.step).toBe(TIMEOUT_STEPS);
        } else {
          expect(rep.remaining).toBe(0);
          expect(rep.clearStep).toBeLessThanOrEqual(TIMEOUT_STEPS);
          expect(rep.clearStep).toBe(Math.max(...r.value.state.exitStep));
        }
      }),
      { numRuns: 30 },
    );
  });

  it('runToEnd equals stepping a run to the end', () => {
    const scene = SCENES[0]!;
    const direct = runToEnd(scene, scene.layout, 200, 3);
    const stepped = createRun(scene, scene.layout, 200, 3);
    expect(direct.ok && stepped.ok).toBe(true);
    if (!direct.ok || !stepped.ok) return;
    stepped.value.advance(TIMEOUT_STEPS);
    expect(stepped.value.report()).toEqual(direct.value);
  });
});

describe('metrics on a known crowd', () => {
  it('measures density, speed and severe congestion in one density cell', () => {
    const scene = mustParse(['########', '#cccccc#', '#cccccc#', '#cccccc#', '###E####'].join('\n'));
    const r = createRun(scene, scene.layout, 5, 1);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const { state, metrics } = r.value;
    // Put five stationary ghosts inside the density cell covering x 2..3, y 1..2 (area 1 m2).
    const xs = [2.2, 2.7, 2.2, 2.7, 2.45];
    const ys = [1.2, 1.2, 1.7, 1.7, 1.45];
    for (let i = 0; i < 5; i++) {
      state.x[i] = xs[i]!;
      state.y[i] = ys[i]!;
      state.vx[i] = 0;
      state.vy[i] = 0;
    }
    const dc = 1 * metrics.dw + 2;
    // Hold them still for 5 smoothing time constants so the moving average settles.
    for (let k = 0; k < 250; k++) {
      for (let i = 0; i < 5; i++) {
        state.vx[i] = 0;
        state.vy[i] = 0;
      }
      metrics.update(state);
    }
    expect(metrics.area[dc]).toBeCloseTo(1, 9);
    expect(metrics.density(dc)).toBeCloseTo(5, 1);
    expect(metrics.meanSpeed(dc)).toBeCloseTo(0, 6);
    expect(metrics.isSevere(dc)).toBe(true);
    expect(metrics.severeSteps).toBeGreaterThan(150);
    expect(metrics.peakDensity).toBeCloseTo(5, 1);
    // Moving fast: still dense, no longer severe.
    for (let k = 0; k < 250; k++) {
      for (let i = 0; i < 5; i++) state.vx[i] = 1.2;
      metrics.update(state);
    }
    expect(metrics.isSevere(dc)).toBe(false);
  });
});
