// Prints one report per preset. Used while tuning; also handy for the Kiro write-up.
import { SCENES } from '../src/scenes';
import { DT_S } from '../src/sim/params';
import { createRun } from '../src/sim/run';

const seeds = (process.argv[2] ?? '1').split(',').map(Number);
const only = process.argv[3];
for (const scene of SCENES) {
  if (only && scene.id !== only) continue;
  for (const n of [scene.defaultGhosts, 400]) {
    for (const seed of seeds) {
      const t0 = performance.now();
      const r = createRun(scene, scene.layout, n, seed);
      if (!r.ok) {
        console.log(scene.id, n, seed, 'ERROR', r.error);
        continue;
      }
      r.value.advance(15000);
      const rep = r.value.report();
      const st = [...r.value.state.exitStep].sort((p, q) => p - q);
      const t20 = st[Math.floor(n * 0.2)]!;
      const t80 = st[Math.floor(n * 0.8)]!;
      const flow = (0.6 * n) / ((t80 - t20) * DT_S);
      const ms = performance.now() - t0;
      const clear = rep.clearStep === null ? `not cleared (${rep.remaining} left)` : `${(rep.clearStep * DT_S).toFixed(1)} s`;
      console.log(
        `${scene.id.padEnd(8)} n=${n} seed=${seed} clear=${clear} peak=${rep.peakDensity.toFixed(2)} severe=${(rep.severeSteps * DT_S).toFixed(1)}s exits=${rep.exitUsage.join('/')} flow=${flow.toFixed(2)}/s wall=${(ms / 1000).toFixed(1)}s ` +
          `rate=${((n * rep.step) / (ms / 1000) / 1e6).toFixed(2)}M ghost-steps/s`,
      );
    }
  }
}
