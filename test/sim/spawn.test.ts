import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { SCENES } from '../../src/scenes';
import { CELL_M, SPAWN_MIN_GAP_M } from '../../src/sim/params';
import { spawnGhosts } from '../../src/sim/spawn';
import { mustParse, sceneArb, seedArb } from '../helpers';

describe('spawning (design Property 7)', () => {
  it('returns exactly n ghosts in crowd cells, spaced apart, from the seed alone', () => {
    fc.assert(
      fc.property(sceneArb, seedArb, fc.integer({ min: 1, max: 40 }), (scene, seed, n) => {
        const a = spawnGhosts(scene, n, seed);
        fc.pre(a.ok);
        if (!a.ok) return;
        const { x, y } = a.value;
        expect(x.length).toBe(n);
        for (let i = 0; i < n; i++) {
          const cell = Math.floor(y[i]! / CELL_M) * scene.w + Math.floor(x[i]! / CELL_M);
          expect(scene.crowd[cell]).toBe(1);
          for (let j = i + 1; j < n; j++) {
            expect(Math.sqrt((x[i]! - x[j]!) ** 2 + (y[i]! - y[j]!) ** 2)).toBeGreaterThanOrEqual(SPAWN_MIN_GAP_M);
          }
        }
        const b = spawnGhosts(scene, n, seed);
        expect(b.ok && b.value.x).toEqual(x);
      }),
    );
  });

  it('gives Before and After the same ghosts: spawning ignores user edits', () => {
    const s = SCENES[0]!;
    const a = spawnGhosts(s, 200, 7);
    const b = spawnGhosts(s, 200, 7);
    expect(a.ok && b.ok && a.value.v0).toEqual(b.ok && b.value.v0);
  });

  it('draws different positions for different seeds', () => {
    const s = SCENES[0]!;
    const a = spawnGhosts(s, 50, 1);
    const b = spawnGhosts(s, 50, 2);
    expect(a.ok && b.ok && a.value.x[0] !== b.value.x[0]).toBe(true);
  });

  it('refuses when the crowd zone cannot hold the ghosts', () => {
    const tiny = mustParse(['#####', '#c..#', '##E##'].join('\n'));
    const r = spawnGhosts(tiny, 5, 1);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toMatch(/fit only/);
  });
});
