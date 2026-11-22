import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { SCENES } from '../../src/scenes';
import { buildFlowField } from '../../src/sim/flowField';
import { createRun } from '../../src/sim/run';
import { EXIT, WALL } from '../../src/sim/grid';
import {
  applyEdits,
  drawCell,
  drawCells,
  emptyEdits,
  eraseCell,
  lineCells,
  pillarCells,
  setExitWidth,
} from '../../src/sim/layout';
import { exitWidthProblem } from '../../src/sim/scene';
import { mustParse, opArb, replay, sceneArb } from '../helpers';

const shuffled = <T>(a: T[]): T[] => [...a].reverse();

describe('edit rules (design Property 8)', () => {
  it('any sequence of UI operations yields edits that applyEdits accepts and that keep the rules', () => {
    fc.assert(
      fc.property(sceneArb, fc.array(opArb, { maxLength: 40 }), (scene, ops) => {
        const edits = replay(scene, ops);
        const r = applyEdits(scene, edits);
        expect(r.ok).toBe(true);
        if (!r.ok) return;
        const kind = r.value.kind;
        for (let c = 0; c < kind.length; c++) {
          // Structural walls survive unless they became exit cells of a widened exit.
          if (scene.structural[c]) expect(kind[c] === WALL || kind[c] === EXIT).toBe(true);
          // Crowd cells never hold a wall.
          if (scene.crowd[c]) expect(kind[c]).not.toBe(WALL);
        }
        for (const exit of scene.exits) {
          const n = [...kind].filter((_, c) => r.value.exitOf[c] === exit.index && kind[c] === EXIT).length;
          expect(exitWidthProblem(scene, exit, n)).toBeNull();
        }
      }),
    );
  });

  it('equal edit sets give equal layouts, whatever their order', () => {
    fc.assert(
      fc.property(sceneArb, fc.array(opArb, { maxLength: 30 }), (scene, ops) => {
        const e = replay(scene, ops);
        const a = applyEdits(scene, e);
        const b = applyEdits(scene, { ...e, added: shuffled([...e.added, ...e.added]), removed: shuffled(e.removed) });
        expect(a.ok && b.ok).toBe(true);
        if (a.ok && b.ok) expect(b.value.kind).toEqual(a.value.kind);
      }),
    );
  });
});

describe('edit refusals', () => {
  const ballroom = SCENES[0]!;
  const cellOf = (x: number, y: number) => y * ballroom.w + x;

  it('refuses to erase a structural wall, naming the rule', () => {
    const r = eraseCell(ballroom, emptyEdits(), cellOf(16, 3));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toMatch(/Structural/);
  });

  it('refuses to draw in a crowd zone or on an exit', () => {
    expect(drawCell(ballroom, emptyEdits(), cellOf(5, 15)).ok).toBe(false);
    expect(drawCell(ballroom, emptyEdits(), cellOf(63, 20)).ok).toBe(false);
  });

  it('draws in the foyer, and erasing it restores the original layout', () => {
    const drawn = drawCell(ballroom, emptyEdits(), cellOf(55, 10));
    expect(drawn.ok).toBe(true);
    if (!drawn.ok) return;
    expect(drawn.value.added).toEqual([cellOf(55, 10)]);
    const erased = eraseCell(ballroom, drawn.value, cellOf(55, 10));
    expect(erased.ok && erased.value).toEqual(emptyEdits());
  });

  it('erases a partition and redraws it by drawing on the removed cell', () => {
    const c = cellOf(47, 5);
    const erased = eraseCell(ballroom, emptyEdits(), c);
    expect(erased.ok && erased.value.removed).toEqual([c]);
    if (!erased.ok) return;
    const back = drawCell(ballroom, erased.value, c);
    expect(back.ok && back.value).toEqual(emptyEdits());
  });

  it('widens an exit symmetrically and refuses widths outside its limits', () => {
    const wide = setExitWidth(ballroom, emptyEdits(), 'A', 6);
    expect(wide.ok).toBe(true);
    if (!wide.ok) return;
    const layout = applyEdits(ballroom, wide.value);
    expect(layout.ok).toBe(true);
    if (layout.ok) {
      const exits = [...layout.value.kind].filter((k) => k === EXIT).length;
      expect(exits).toBe(6);
    }
    expect(setExitWidth(ballroom, emptyEdits(), 'A', 9).ok).toBe(false);
    expect(setExitWidth(ballroom, emptyEdits(), 'A', 1).ok).toBe(false);
  });

  it('rejects overlapping or out-of-range edits passed straight to applyEdits', () => {
    const c = cellOf(47, 5);
    expect(applyEdits(ballroom, { added: [c], removed: [c], exitWidths: {} }).ok).toBe(false);
    expect(applyEdits(ballroom, { added: [-1], removed: [], exitWidths: {} }).ok).toBe(false);
    expect(applyEdits(ballroom, { added: [], removed: [cellOf(16, 3)], exitWidths: {} }).ok).toBe(false);
  });
});

describe('wall tools', () => {
  it('draws 4-connected lines that include both ends', () => {
    fc.assert(
      fc.property(fc.nat(19), fc.nat(19), fc.nat(19), fc.nat(19), (x0, y0, x1, y1) => {
        const w = 20;
        const cells = lineCells(w, y0 * w + x0, y1 * w + x1);
        expect(cells[0]).toBe(y0 * w + x0);
        expect(cells[cells.length - 1]).toBe(y1 * w + x1);
        for (let i = 1; i < cells.length; i++) {
          const dx = Math.abs((cells[i]! % w) - (cells[i - 1]! % w));
          const dy = Math.abs(Math.floor(cells[i]! / w) - Math.floor(cells[i - 1]! / w));
          expect(dx + dy).toBe(1);
        }
      }),
    );
  });

  it('a pillar is 2 x 2 and is refused as a whole if any cell is illegal', () => {
    const scene = mustParse(['########', '#c.....#', '#......#', '#......#', '###E####'].join('\n'));
    expect(pillarCells(scene, 3 * scene.w + 3)).toHaveLength(4);
    expect(drawCells(scene, emptyEdits(), pillarCells(scene, 2 * scene.w + 3)).ok).toBe(true);
    expect(drawCells(scene, emptyEdits(), pillarCells(scene, 1 * scene.w + 1)).ok).toBe(false);
  });
});

describe('one-cell gaps', () => {
  it('are treated as closed, so erasing a single partition cell never strands the crowd', () => {
    const maze = SCENES[1]!;
    // A hedge row is one cell thick: erasing one cell leaves a 1-cell gap between two walls.
    const gap = 14 * maze.w + 16;
    const erased = eraseCell(maze, emptyEdits(), gap);
    expect(erased.ok).toBe(true);
    if (!erased.ok) return;
    const layout = applyEdits(maze, erased.value);
    expect(layout.ok).toBe(true);
    if (!layout.ok) return;
    const run = createRun(maze, layout.value, 300, 1);
    expect(run.ok).toBe(true);
    if (!run.ok) return;
    run.value.advance(15000);
    expect(run.value.report().remaining).toBe(0);
  });

  it('count as impassable for routing, so a ghost never chooses a gap it cannot use', () => {
    const scene = mustParse(['#########', '#c...#..#', '#....+..#', '#c...#..#', '####E####'].join('\n'), {
      exits: { A: { minCells: 1, maxCells: 1 } },
    });
    const erased = eraseCell(scene, emptyEdits(), 2 * scene.w + 5);
    expect(erased.ok).toBe(true);
    if (!erased.ok) return;
    const layout = applyEdits(scene, erased.value);
    expect(layout.ok).toBe(true);
    if (!layout.ok) return;
    const f = buildFlowField(layout.value);
    expect(f.cost[2 * scene.w + 5]).toBe(Infinity);
  });
});
