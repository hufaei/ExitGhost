// Slow acceptance runs (pnpm test:accept). They check that the tuned presets behave as designed.
import { describe, expect, it } from 'vitest';
import { SCENES } from '../../src/scenes';
import { DT_S } from '../../src/sim/params';
import { applyEdits } from '../../src/sim/layout';
import { createRun } from '../../src/sim/run';

const [ballroom, maze] = SCENES;

function run(scene: NonNullable<typeof ballroom>, n: number, seed = 1) {
  const r = createRun(scene, scene.layout, n, seed);
  if (!r.ok) throw new Error(r.error);
  r.value.advance(15000);
  return { rep: r.value.report(), run: r.value };
}

describe('preset scenes behave as designed', () => {
  for (const scene of SCENES) {
    it(`${scene.name} clears in 60 to 150 s at its default ghost count`, () => {
      const { rep } = run(scene, scene.defaultGhosts);
      expect(rep.clearStep).not.toBeNull();
      const t = rep.clearStep! * DT_S;
      expect(t).toBeGreaterThanOrEqual(60);
      expect(t).toBeLessThanOrEqual(150);
    });

    it(`${scene.name} clears 400 ghosts in under 240 s`, () => {
      const { rep } = run(scene, 400);
      expect(rep.clearStep).not.toBeNull();
      expect(rep.clearStep! * DT_S).toBeLessThan(240);
    });
  }

  it('the ballroom jams at the grand door with a plausible peak density', () => {
    const { rep } = run(ballroom!, ballroom!.defaultGhosts);
    expect(rep.severeSteps * DT_S).toBeGreaterThan(5);
    expect(rep.peakDensity).toBeGreaterThanOrEqual(4);
    expect(rep.peakDensity).toBeLessThanOrEqual(7);
  });

  it('most of the maze queues for the near exit', () => {
    const { rep } = run(maze!, maze!.defaultGhosts);
    const total = rep.exitUsage.reduce((a, b) => a + b, 0);
    expect(rep.exitUsage[0]! / total).toBeGreaterThan(0.7);
  });
});

describe('the ballroom edit story (honest results)', () => {
  const edit = (removeWall: boolean, width?: number) => {
    const wall: number[] = [];
    for (let c = 0; c < ballroom!.w * ballroom!.h; c++) if (ballroom!.partitionOf[c]! >= 0 && c % ballroom!.w === 47) wall.push(c);
    const layout = applyEdits(ballroom!, { added: [], removed: removeWall ? wall : [], exitWidths: width ? { A: width } : {} });
    if (!layout.ok) throw new Error(layout.error);
    const r = createRun(ballroom!, layout.value, 200, 1);
    if (!r.ok) throw new Error(r.error);
    r.value.advance(15000);
    return r.value.report().clearStep! * DT_S;
  };

  it('removing the grand-door wall is a real improvement', () => {
    expect(edit(true)).toBeLessThan(edit(false) * (1 - ballroom!.noiseBand));
  });

  it('widening the exit alone is not: the wall is the bottleneck', () => {
    expect(Math.abs(edit(false, 6) - edit(false)) / edit(false)).toBeLessThan(ballroom!.noiseBand);
  });
});
