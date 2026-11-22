// Measures the clear-time spread across seeds 1..10 for each preset (design: "Noise band").
import { SCENES } from '../src/scenes';
import { DT_S } from '../src/sim/params';
import { runToEnd } from '../src/sim/run';

for (const scene of SCENES) {
  const times: number[] = [];
  for (let seed = 1; seed <= 10; seed++) {
    const r = runToEnd(scene, scene.layout, scene.defaultGhosts, seed);
    if (!r.ok) throw new Error(r.error);
    if (r.value.clearStep === null) throw new Error(`${scene.id} seed ${seed} did not clear`);
    times.push(r.value.clearStep * DT_S);
  }
  times.sort((a, b) => a - b);
  const median = (times[4]! + times[5]!) / 2;
  const spread = (times[9]! - times[0]!) / median;
  console.log(`${scene.id}: min=${times[0]!.toFixed(1)} median=${median.toFixed(1)} max=${times[9]!.toFixed(1)} spread=${spread.toFixed(3)}`);
}
