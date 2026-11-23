---
inclusion: always
---

# Structure

```
src/
  sim/        pure simulation core: grid, scene parsing, layout edits, flow field,
              rng, spawning, motion, metrics, simulation loop, oracle, share codec
  scenes/     preset scenes as ASCII maps plus metadata
  render/     Canvas 2D drawing: blueprint, flow lines, vortices, ghosts, afterimage
  ui/         controls, editing tools, metrics panel, split view, keyboard
  audio/      Web Audio cues (bell, density drone)
  worker/     Web Worker entry for the oracle
  main.ts     wires sim, render, and ui together
test/         Vitest tests for src/sim, src/scenes, and src/ui (mirrors source paths);
              slow acceptance tests in test/accept/
bench/        Node benchmarks for the simulation step
docs/         kiro-log.md (Kiro usage evidence), demo-script.md
public/       static assets (bundled font, icons)
```

Dependency direction: `ui` -> `render` -> `sim`; `worker` -> `sim`. Nothing imports `ui` except `main.ts`.
