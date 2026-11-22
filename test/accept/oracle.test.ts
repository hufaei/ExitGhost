import { describe, expect, it } from 'vitest';
import { SCENES } from '../../src/scenes';
import { emptyEdits } from '../../src/sim/layout';
import { consult, evaluate, improves } from '../../src/sim/oracle';

const [ballroom] = SCENES;

describe('consulting the oracle', () => {
  it('ranks removing the ballroom wall first, and its report equals a direct run', () => {
    const r = consult(ballroom!, emptyEdits(), 200, 1);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const best = r.value.ranked[0]!;
    expect(best.candidate.label).toMatch(/^Remove/);
    expect(improves(r.value.baseline, best.report, ballroom!.noiseBand)).toBe(true);
    const direct = evaluate(ballroom!, best.candidate.edits, 200, 1);
    expect(direct.ok && direct.value).toEqual(best.report);
    const times = r.value.ranked.map((x) => x.report.clearStep ?? Infinity);
    expect([...times].sort((a, b) => a - b)).toEqual(times);
  });
});
