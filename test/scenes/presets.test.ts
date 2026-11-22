import { describe, expect, it } from 'vitest';
import { SCENES } from '../../src/scenes';
import { buildFlowField, unreachableCrowdCells } from '../../src/sim/flowField';
import { parseScene } from '../../src/sim/scene';
import { spawnGhosts } from '../../src/sim/spawn';
import { source } from '../helpers';

describe('preset scenes', () => {
  it('ship exactly two, both valid', () => {
    expect(SCENES.map((s) => s.id)).toEqual(['ballroom', 'maze']);
  });

  for (const scene of SCENES) {
    describe(scene.name, () => {
      it('fits the size limit and every crowd cell reaches an exit', () => {
        expect(scene.w).toBeLessThanOrEqual(80);
        expect(scene.h).toBeLessThanOrEqual(50);
        expect(unreachableCrowdCells(buildFlowField(scene.layout), scene.crowd)).toEqual([]);
      });

      it('has at least 270 m² of crowd zone and holds 400 ghosts', () => {
        const cells = scene.crowd.reduce((a, b) => a + b, 0);
        expect(cells * 0.25).toBeGreaterThanOrEqual(270);
        expect(spawnGhosts(scene, 400, 1).ok).toBe(true);
      });

      it('has a measured noise band', () => {
        expect(scene.noiseBand).toBeGreaterThan(0);
        expect(scene.noiseBand).toBeLessThan(0.3);
      });
    });
  }
});

describe('scene validation', () => {
  const one = { A: { minCells: 1, maxCells: 1 } };
  const room = (rows: string[], exits: Record<string, { minCells: number; maxCells: number }> = one) =>
    parseScene(source(rows.join('\n'), { exits }));

  it('accepts a minimal valid room', () => {
    expect(room(['#######', '#c...c#', '#.....#', '#c...c#', '###E###']).ok).toBe(true);
  });

  const bad: [string, string[], RegExp][] = [
    ['ragged rows', ['#####', '#c.E#', '####'], /rectangular/],
    ['an unknown character', ['#####', '#c?.#', '##E##'], /unknown character/],
    ['floor on the boundary', ['#####', '.c..#', '##E##'], /boundary/],
    ['a partition on the boundary', ['#####', '#c..#', '+#E##'], /boundary/],
    ['an exit in a corner', ['E####', '#c..#', '##E##'], /corner/],
    ['walls touching only diagonally', ['#######', '#c.+..#', '#...#.#', '#.....#', '###E###'], /diagonally/],
    ['no exit', ['#####', '#c..#', '#####'], /no exit/],
    ['no crowd zone', ['#####', '#...#', '##E##'], /no crowd/],
    ['a width limit the exit cannot reach', ['#######', '#c...c#', '#.....#', '#c+.+c#', '###E###'], /width/],
  ];
  for (const [name, rows, msg] of bad) {
    it(`rejects ${name}`, () => {
      const exits = name.includes('width') ? { A: { minCells: 1, maxCells: 3 } } : one;
      const r = room(rows, exits);
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.error).toMatch(msg);
    });
  }

  it('rejects a crowd cell sealed off from the exit by structural walls', () => {
    const r = room(['########', '#c.#...#', '#..#...#', '#..#...#', '####E###']);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toMatch(/cannot reach/);
  });

  it('rejects an exit missing from the metadata, and metadata for a missing exit', () => {
    const rows = ['#####', '#c..#', '##E##'];
    expect(room(rows, {}).ok).toBe(false);
    expect(room(rows, { ...one, B: { minCells: 1, maxCells: 1 } }).ok).toBe(false);
  });
});
