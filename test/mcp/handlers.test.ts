import { describe, expect, it } from 'vitest';
import { SCENES } from '../../src/scenes';
import { emptyEdits } from '../../src/sim/layout';
import { DT_S } from '../../src/sim/params';
import { runToEnd } from '../../src/sim/run';
import { encodeShare } from '../../src/sim/share';
import { consultOracle, describe as describeReport, listScenes, runScenario } from '../../tools/mcp/handlers';

type Ran = { ok: true; value: Record<string, unknown> };

describe('MCP handlers', () => {
  it('list_scenes names both venues and their exits', () => {
    const list = listScenes();
    expect(list.map((s) => s.id)).toEqual(['ballroom', 'maze']);
    expect(list[1]!.exits.map((e) => e.id)).toEqual(['A', 'B']);
  });

  it('run_scenario returns exactly what the simulation computes (Requirement 13.4)', () => {
    const scene = SCENES[0]!;
    const direct = runToEnd(scene, scene.layout, 200, 4);
    expect(direct.ok).toBe(true);
    if (!direct.ok) return;
    const via = runScenario({ scene: 'ballroom', n: 200, seed: 4 }) as Ran;
    expect(via.ok).toBe(true);
    expect(via.value).toMatchObject(describeReport(direct.value));
    expect(via.value.clearTimeSeconds).toBe(Number((direct.value.clearStep! * DT_S).toFixed(2)));
  });

  it('a share string reproduces the same run', () => {
    const share = encodeShare({ scene: 'maze', n: 300, seed: 9, edits: emptyEdits() });
    const a = runScenario({ share }) as Ran;
    const b = runScenario({ scene: 'maze', n: 300, seed: 9 }) as Ran;
    expect(a.value.clearTimeSeconds).toBe(b.value.clearTimeSeconds);
    expect(a.value.share).toBe(share);
  });

  it('returns an error instead of throwing on bad input', () => {
    expect(runScenario({ scene: 'castle' }).ok).toBe(false);
    expect(runScenario({ scene: 'ballroom', n: 7 }).ok).toBe(false);
    expect(runScenario({ share: 'garbage' }).ok).toBe(false);
    expect(runScenario({ share: '' }).ok).toBe(false);
    expect(runScenario({ share: '' }).ok).toBe(false);
    expect(runScenario({ scene: 'ballroom', edits: { exitWidths: { A: 99 } } }).ok).toBe(false);
    expect(consultOracle({ scene: 'nowhere' }).ok).toBe(false);
  });
});
