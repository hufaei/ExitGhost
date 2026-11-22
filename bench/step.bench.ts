// Throughput gate for the simulation step (design: at least 1 million ghost-steps/s in Node, counting only active ghosts).
import { SCENES } from '../src/scenes';
import { createRun } from '../src/sim/run';

const GATE = 1_000_000;
const scene = SCENES[0]!;
const N = 400;
const STEPS = 2500;

const r = createRun(scene, scene.layout, N, 1);
if (!r.ok) throw new Error(r.error);
r.value.advance(200); // warm up the JIT
const start = r.value.state.step;
const t0 = performance.now();
r.value.advance(STEPS);
const secs = (performance.now() - t0) / 1000;
const stepsDone = r.value.state.step - start;
const rate = (N * stepsDone) / secs;
console.log(`${(rate / 1e6).toFixed(2)}M ghost-steps/s over ${stepsDone} steps (gate ${GATE / 1e6}M)`);
if (rate < GATE) {
  console.error('Below the throughput gate.');
  process.exit(1);
}
