import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { SCENES } from '../../src/scenes';
import { hashFloat64 } from '../../src/sim/fmath';
import { TIMEOUT_STEPS } from '../../src/sim/params';
import { createRun, runToEnd } from '../../src/sim/run';
import { sceneArb, seedArb } from '../helpers';

describe('determinism (design Property 1)', () => {
  it('identical inputs give identical state, however the steps are chunked', () => {
    fc.assert(
      fc.property(sceneArb, seedArb, fc.integer({ min: 2, max: 40 }), (scene, seed, n) => {
        const a = createRun(scene, scene.layout, n, seed);
        const b = createRun(scene, scene.layout, n, seed);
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

const GOLDEN = 1911510974;

describe('metrics (design Property 10)', () => {
  it('stay inside their bounds and agree with each other', () => {
    fc.assert(
      fc.property(sceneArb, seedArb, fc.integer({ min: 2, max: 40 }), (scene, seed, n) => {
        const r = createRun(scene, scene.layout, n, seed);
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
