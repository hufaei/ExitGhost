# Tasks: ExitGhost MVP

The dates assume the 2026-12-04 14:00 PT deadline. Tasks 2 to 9 are the simulation core. They must be green before any rendering work depends on them. "Prop" refers to the correctness properties in `design.md`.

After every task, append an entry to `docs/kiro-log.md` covering:
- which spec sections changed;
- which hooks fired;
- the agent brief and the review result;
- any property-test counterexample found.

This log is the evidence for the Kiro usage write-up.

## Day 1 (11-23): Foundation

- [x] 1. Scaffold the project
  - **Toolchain:** Vite with TypeScript strict and `base: '/ExitGhost/'`, pnpm, Vitest, fast-check.
  - **Scripts:** `dev`, `build`, `typecheck`, `test`, `test:accept`, `validate:scenes`. The `bench` script is added in task 6 and `mcp` in task 16, when their files exist.
  - **Layout:** the folder layout from `structure.md`, and an empty canvas page with the blueprint background colour.
  - **Hosting:** a GitHub Pages deploy workflow on pushes to `main`.
  - **Kiro hooks:**
    - when a file in `src/sim/**` or `test/**` is saved, run `pnpm test --run` (the fast suite; acceptance runs are excluded);
    - when a file in `src/scenes/**` is saved, run `pnpm validate:scenes`.
  - **Log:** start `docs/kiro-log.md`.
  - _Requirements: 16.1, 16.2_

## Days 2 to 6 (11-24 to 11-28): Simulation core

- [x] 2. Grid, scene format, parser, validation, and the two preset scenes (11-24)
  - **Files:** `src/sim/grid.ts` (including `legalMoves`), `src/sim/scene.ts`, `src/scenes/ballroom.ts`, `src/scenes/maze.ts`.
  - **Tests:**
    - both presets are valid and meet the authoring rules;
    - each rule in Requirement 1.4 rejects a minimal bad map with the right message.
  - _Requirements: 1.1, 1.2, 1.4_

- [x] 3. Layout edits (11-24)
  - **Files:** `src/sim/layout.ts`, covering `applyEdits`, the edit invariants, the draw and erase operations, exit width legality, the 4-connected line, and the pillar.
  - **Tests:**
    - Prop 8;
    - drawing on crowd and exit cells is rejected, and erasing structural cells is rejected.
  - _Requirements: 7.1–7.3_

- [x] 4. Flow field and wall field (11-25)
  - **Files:** `src/sim/flowField.ts` (with the bilinear direction lookup and `unreachableCrowdCells`) and `src/sim/wallField.ts`.
  - **Tests:**
    - Props 5 and 6;
    - a one-cell doorway;
    - a fully blocked exit;
    - the nearest-wall normal when a ghost sits on a cell edge.
  - _Requirements: 3.1–3.3_

- [x] 5. Deterministic math, RNG, and spawning (11-25)
  - **Files:** `src/sim/params.ts`, `src/sim/fmath.ts`, `src/sim/rng.ts`, `src/sim/spawn.ts`.
  - **Tests:**
    - Prop 7;
    - capacity failure;
    - `fexp` accuracy against `Math.exp`, within a relative error of 1e-12 on [−30, 0];
    - no banned `Math` functions in `src/sim/`.
  - _Requirements: 2.1, 2.2, 2.4_

- [x] 6. Motion, step, and benchmark (11-26)
  - **Files:** `src/sim/spatialHash.ts`, `src/sim/motion.ts`, `src/sim/state.ts`, `bench/step.bench.ts`.
  - **Tests:**
    - Props 2, 3, 4;
    - two ghosts at one point separate;
    - a ghost at a wall corner;
    - a diagonal squeeze between corner-touching walls is blocked.
  - **Bench:** `pnpm bench` reaches at least 1 million active ghost-steps per second.
  - _Requirements: 4.1–4.5_

- [x] 7. Metrics and run controller (11-27)
  - **Files:** `src/sim/metrics.ts`, `src/sim/run.ts` (`createRun`, `runToEnd`).
  - **Tests:** Props 1 and 10, and the golden determinism hash.
  - _Requirements: 2.3, 5.3, 6.1–6.3_

- [x] 8. Debug view (11-27) (replaced by bench/probe.ts, which prints clear time, peak density, severe time, exit split and door flow per run; the real renderer in task 10 is used for visual checks)
  - **Files:** `src/render/debug.ts`, wired into `src/main.ts`.
  - **What it draws:** dots for ghosts, wall cells, and density numbers per density cell.
  - **Controls:** a step-rate slider.
  - **Purpose:** used only for tuning. It is replaced in task 10.
  - _Requirements: none (tuning tool)_

- [x] 9. Tuning (11-28, full day)
  - Adjust the *tune* parameters until `pnpm test:accept` passes and the motion looks like a crowd (queues, arching at the door, no jitter).
  - Measure each preset's noise band over seeds 1 to 10 and store it in the scene metadata.
  - Freeze the values in `params.ts` and update the parameter table in `design.md`.
  - Write a Node script that prints both presets' reports.
  - _Requirements: 1.3, 4.1, 6.1, 8.4, 12.4_

## Days 7 to 9 (11-29 to 12-01): The app

- [x] 10. Renderer (11-29)
  - **Files:** `src/render/`.
  - **Contents:**
    - viewports;
    - blueprint cache;
    - flow lines;
    - vortices with hatch;
    - ghost sprites and tails;
    - the exit fade;
    - the reduced-motion switch.
  - _Requirements: 9.1–9.4, 9.6, 14.3_

- [x] 11. Lifecycle, frame loop, and metrics panel (11-30)
  - **Files:** `src/ui/`, `src/main.ts`.
  - **Contents:**
    - the state machine;
    - the frame loop with the catch-up cap;
    - speeds 1x to 8x;
    - seed and ghost count;
    - the unreachable-cell highlight;
    - live metrics;
    - the live-region announcement;
    - the model-limit note and the disclaimer.
  - _Requirements: 2.4, 3.3, 3.4, 5.1–5.4, 6.2, 14.2, 14.4, 16.3_

- [x] 12. Editing tools (11-30)
  - **Contents:**
    - the Wall, Erase, and Pillar tools;
    - exit width controls;
    - undo;
    - rejection toasts;
    - keyboard shortcuts and focus styles.
  - _Requirements: 7.1–7.3, 14.1_

- [x] 13. Comparison and possession (12-01)
  - **Comparison:** Pin as Before, Compare with side-by-side viewports, and a difference panel that applies the noise band.
  - **Possession:** across both viewports.
  - _Requirements: 8.1–8.4, 10.1–10.3_

- [x] 14. Share links (12-01)
  - **Files:** `src/sim/share.ts`, plus hash syncing in the UI.
  - **Tests:**
    - Prop 9;
    - an unknown scene;
    - an illegal edit in the hash.
  - _Requirements: 11.1–11.3_

## Day 10 (12-02): Crystal ball and MCP

- [x] 15. Oracle
  - **Files:** `src/sim/oracle.ts` (candidates and ranking) and `src/worker/oracle.worker.ts` (a worker pool).
  - **Panel:** the crystal ball panel shows progress and offers cancel, the top three, and apply.
  - **Tests:** Prop 11, and the worker result equals the Node result.
  - **Check:** the full consultation takes at most 15 s on the Ballroom with 400 ghosts.
  - _Requirements: 12.1–12.5_

- [x] 16. MCP server (the server and tests are done; registering it in `.kiro/settings/mcp.json` is left to the owner because that folder is write-protected for agents)
  - **Files:** `tools/mcp/server.ts`, `.kiro/settings/mcp.json` (which launches `tsx` directly).
  - **Test:** `run_scenario` equals `runToEnd` for the same inputs.
  - Use the server once from Kiro to find a better Ballroom layout, and log it in `docs/kiro-log.md`.
  - _Requirements: 13.1–13.4_

## Day 11 (12-03): Polish, ship, record

- [x] 17. Afterimage and audio
  - **Afterimage:** the afterimage toggle.
  - **Audio:** `src/audio/` (the bell, the density drone, and the mute toggle).
  - _Requirements: 9.5, 15.1, 15.2_

- [ ] 18. Release
  - **Deploy:** deploy to GitHub Pages, confirm in DevTools that there are no runtime requests beyond the app's own assets, and check 60 fps in a 400-ghost comparison at 4x.
  - **Manual checklist:**
    - every criterion in Requirements 9, 10, and 14;
    - a keyboard-only pass;
    - a reduced-motion pass.
  - **README:** rewrite `README.md` in English for the judges. It covers:
    - the pitch;
    - the live link;
    - screenshots;
    - how to run it;
    - the model limits;
    - the disclaimer;
    - how Kiro was used.
  - **Video:** write `docs/demo-script.md`, then record a demo video under 3 minutes. The script follows the Ballroom jam, the crystal ball, the side-by-side rerun, possession, and the afterimage.
  - _Requirements: 14.1–14.4, 16.1–16.4_

## Day 12 (12-04, before 14:00 PT): Buffer and submit

- [ ] 19. Submission
  - **Devpost:** the project text and the Kiro usage write-up, drawn from `docs/kiro-log.md`. It covers specs, steering, hooks, custom agents, MCP, and property tests.
  - **Optional:** a blog post and a `#KiroweenHackathon26` social post, for the bonus prizes.

## Cut order if behind

Cut from the top first:
1. The density drone (keep the bell).
2. The afterimage.
3. Syncing the URL hash. Keep the codec, because MCP returns share strings.
4. Possession.
5. The `consult_oracle` MCP tool (keep `run_scenario`).

Never cut the core loop: jam, edit, side-by-side rerun with honest metrics, and the crystal ball.

## Definition of done

- `pnpm typecheck`, `pnpm test --run`, `pnpm test:accept`, and `pnpm build` pass.
- Every correctness property has a passing property test.
- The demo script runs end to end on the deployed site.
