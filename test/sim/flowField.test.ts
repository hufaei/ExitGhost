import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { buildFlowField, desiredDirection, unreachableCrowdCells } from '../../src/sim/flowField';
import { EXIT, WALL, legalMoves } from '../../src/sim/grid';
import { applyEdits, drawCells } from '../../src/sim/layout';
import { editedArb, mustParse } from '../helpers';

describe('flow field', () => {
  it('descends strictly towards an exit along legal moves (design Property 5)', () => {
    fc.assert(
      fc.property(editedArb, ({ scene, layout }) => {
        const f = buildFlowField(layout);
        for (let c = 0; c < scene.w * scene.h; c++) {
          if (layout.kind[c] === EXIT || f.cost[c] === Infinity) continue;
          const nx = f.next[c]!;
          expect(nx).toBeGreaterThanOrEqual(0);
          expect(f.cost[nx]!).toBeLessThan(f.cost[c]!);
          expect(legalMoves(layout, c)).toContain(nx);
        }
      }),
    );
  });

  it('reaches exactly the cells a breadth-first search over legal moves reaches (Property 6)', () => {
    fc.assert(
      fc.property(editedArb, ({ scene, layout }) => {
        const f = buildFlowField(layout);
        const seen = new Uint8Array(scene.w * scene.h);
        const queue: number[] = [];
        layout.kind.forEach((k, c) => {
          if (k === EXIT) {
            seen[c] = 1;
            queue.push(c);
          }
        });
        // Legal moves are symmetric, so searching outwards from the exits is enough.
        for (let q = 0; q < queue.length; q++) {
          for (const nb of legalMoves(layout, queue[q]!)) {
            if (!seen[nb]) {
              seen[nb] = 1;
              queue.push(nb);
            }
          }
        }
        for (let c = 0; c < seen.length; c++) {
          if (layout.kind[c] === WALL) continue;
          expect(Number.isFinite(f.cost[c]!)).toBe(seen[c] === 1);
        }
      }),
    );
  });

  const room = mustParse(['#########', '#c......#', '#.......#', '#.......#', '####E####'].join('\n'));

  it('never cuts a wall corner: a diagonal step needs both orthogonal cells open', () => {
    const scene = mustParse(['#######', '#c..#.#', '#...#.#', '#.....#', '###E###'].join('\n'));
    const f = buildFlowField(scene.layout);
    for (let c = 0; c < scene.w * scene.h; c++) {
      const nx = f.next[c]!;
      if (nx < 0) continue;
      const dx = (nx % scene.w) - (c % scene.w);
      const dy = Math.floor(nx / scene.w) - Math.floor(c / scene.w);
      if (dx !== 0 && dy !== 0) {
        expect(scene.kind[Math.floor(c / scene.w) * scene.w + (nx % scene.w)]).not.toBe(WALL);
        expect(scene.kind[Math.floor(nx / scene.w) * scene.w + (c % scene.w)]).not.toBe(WALL);
      }
    }
  });

  it('routes through a one-cell doorway', () => {
    const scene = mustParse(['#######', '#c.#..#', '#..#..#', '#.....#', '###E###'].join('\n'));
    const f = buildFlowField(scene.layout);
    expect(unreachableCrowdCells(f, scene.crowd)).toEqual([]);
  });

  it('flags crowd cells when an edit seals the only exit', () => {
    const scene = mustParse(['#######', '#c....#', '#.....#', '#.....#', '###E###'].join('\n'));
    // The cell just inside the exit is plain floor, so the user may wall it.
    const sealed = drawCells(scene, { added: [], removed: [], exitWidths: {} }, [3 * scene.w + 3]);
    expect(sealed.ok).toBe(true);
    if (!sealed.ok) return;
    const layout = applyEdits(scene, sealed.value);
    expect(layout.ok).toBe(true);
    if (layout.ok) expect(unreachableCrowdCells(buildFlowField(layout.value), scene.crowd).length).toBeGreaterThan(0);
  });
  it('blends the direction smoothly and falls back to the cell direction', () => {
    const f = buildFlowField(room.layout);
    const out = new Float64Array(2);
    desiredDirection(f, 1.25, 0.75, out);
    expect(Math.hypot(out[0]!, out[1]!)).toBeCloseTo(1, 9);
    expect(out[1]!).toBeGreaterThan(0); // towards the exit at the bottom
  });
});
