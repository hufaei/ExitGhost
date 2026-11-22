import { describe, expect, it } from 'vitest';
import { SCENES } from '../../src/scenes';
import { buildFlowField, unreachableCrowdCells } from '../../src/sim/flowField';
import { applyEdits, emptyEdits } from '../../src/sim/layout';
import type { RunReport } from '../../src/sim/metrics';
import { candidates, improves, rankCandidates, type Evaluated } from '../../src/sim/oracle';

const [ballroom, maze] = SCENES;

const rep = (over: Partial<RunReport>): RunReport => ({
  n: 10,
  step: 100,
  clearStep: 100,
  remaining: 0,
  peakDensity: 1,
  severeSteps: 0,
  exitUsage: [10],
  ...over,
});

describe('oracle candidates (design Property 11)', () => {
  for (const scene of SCENES) {
    it(`${scene.name}: every candidate is a legal edit that keeps the crowd connected`, () => {
      const list = candidates(scene, emptyEdits());
      expect(list.length).toBeGreaterThan(scene.exits.length);
      for (const c of list) {
        const layout = applyEdits(scene, c.edits);
        expect(layout.ok).toBe(true);
        if (layout.ok) expect(unreachableCrowdCells(buildFlowField(layout.value), scene.crowd)).toEqual([]);
      }
    });

    it(`${scene.name}: offers one removal per partition, one widening and one pillar per exit`, () => {
      const list = candidates(scene, emptyEdits());
      expect(list.filter((c) => c.label.startsWith('Remove')).length).toBe(scene.partitions.length);
      expect(list.filter((c) => c.label.startsWith('Widen')).length).toBe(scene.exits.length);
      expect(list.filter((c) => c.label.startsWith('Pillar')).length).toBe(scene.exits.length);
    });
  }

  it('does not offer to remove a partition that is already gone', () => {
    const first = candidates(ballroom!, emptyEdits()).find((c) => c.label.startsWith('Remove'))!;
    const after = candidates(ballroom!, first.edits);
    expect(after.length).toBe(candidates(ballroom!, emptyEdits()).length - 1);
  });

  it('labels are unique so the UI can list them', () => {
    const labels = candidates(maze!, emptyEdits()).map((c) => c.label);
    expect(new Set(labels).size).toBe(labels.length);
  });
});

describe('ranking', () => {
  const item = (label: string, report: RunReport): Evaluated => ({ candidate: { label, edits: emptyEdits() }, report });

  it('puts cleared runs first, then by clear time, then severe time, then generation order', () => {
    const ranked = rankCandidates([
      item('stuck', rep({ clearStep: null, remaining: 5 })),
      item('slow', rep({ clearStep: 300 })),
      item('tie-a', rep({ clearStep: 200, severeSteps: 9 })),
      item('tie-b', rep({ clearStep: 200, severeSteps: 4 })),
      item('tie-c', rep({ clearStep: 200, severeSteps: 4 })),
      item('stuck-less', rep({ clearStep: null, remaining: 2 })),
    ]);
    expect(ranked.map((r) => r.candidate.label)).toEqual(['tie-b', 'tie-c', 'tie-a', 'slow', 'stuck-less', 'stuck']);
  });

  it('only counts a candidate as an improvement beyond the noise band', () => {
    expect(improves(rep({ clearStep: 1000 }), rep({ clearStep: 900 }), 0.05)).toBe(true);
    expect(improves(rep({ clearStep: 1000 }), rep({ clearStep: 960 }), 0.05)).toBe(false);
    expect(improves(rep({ clearStep: 1000 }), rep({ clearStep: null, remaining: 1 }), 0.05)).toBe(false);
    expect(improves(rep({ clearStep: null, remaining: 9 }), rep({ clearStep: null, remaining: 4 }), 0.05)).toBe(true);
    expect(improves(rep({ clearStep: null, remaining: 9 }), rep({ clearStep: 500 }), 0.05)).toBe(true);
  });
});
