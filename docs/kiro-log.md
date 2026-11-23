# Kiro log

Evidence for the Kiroween write-up. One entry per spec task: which spec sections changed, which hooks fired, the agent brief and review result, and any property-test counterexample found.

## Before task 1 (2026-11-22)

- Pruned 12 unrelated skills and adapted the three custom agents (`dev-planner`, `reviewer`, `test-writer`) from another project.
- Wrote steering (`product`, `tech`, `structure`) and the `exitghost-mvp` spec (requirements, design, tasks).
- Ran a clean-context review of the spec with a separate agent. It found 2 blockers and 11 major issues, all fixed before merging PR #1. The two blockers were physics parameters that made the severe-congestion metric unreachable, and a door width that made runs too long for the demo. Another finding: `Math.exp` is not bit-identical across JS engines, so determinism needs its own `exp`.

## Task 1: scaffold (2026-11-22)

- Vite + TypeScript strict + Vitest + fast-check. Empty canvas page builds.
- Two hooks: fast tests on `src/sim/**` and `test/**` saves, scene validation on `src/scenes/**` saves.
- GitHub Pages workflow runs tests and build, then deploys.

## Tasks 2 to 9: simulation core (2026-11-22)

- Wrote the pure-TypeScript core (`src/sim/`): grid, scene parser and validation, edits, flow field, deterministic `fexp`, RNG, spawning, motion, metrics, run controller. Both preset scenes (Masquerade Ballroom, Haunted Maze) are ASCII maps.
- 50 fast tests plus 6 acceptance tests. Property tests cover determinism (chunked steps equal one call), conservation, walls holding, bounded finite state, flow-field descent and reachability, spawn validity, edit rules under random UI operation sequences, and metric bounds.
- Tuning findings that changed the spec:
  - Ghost radius 0.2 m let the door density reach 7/m2, which was bodies overlapping. Back to 0.25 m with contact stiffness 1000. Measured overlap at the door is under 4 %.
  - A first throughput target of 2M ghost-steps/s was wrong; measured about 1.1M, so the gate is 1M. Still far more than the oracle needs.
  - A hand-drawn test map that sealed an exit violated the "no diagonal-only wall contact" validation rule. The rule forbids exactly the pinch point that map tried to build, so the test uses a different map.
- Noise band measured over seeds 1 to 10: Ballroom 7.6 % (stored 0.08), Maze 5.7 % (stored 0.06).

## Tasks 10 to 17: the app (2026-11-23)

- Renderer, lifecycle, editing, comparison, possession, share links, crystal ball with a worker pool, MCP server, audio and afterimage.
- Verified in headless Chrome with screenshots, not just types: the jam looks like a jam, the oracle lists the wall removal first and marks a 2% change as "within the noise", the compare view shows Before 85.3 s against After 46.8 s with a "Better" verdict.
- axe-core found one contrast failure in the running state (a dimmed card). Fixed; editing and running now report 0 violations.
- Frame rate in a two-run, 400-ghost, 4x comparison: 48 fps in software-rendered headless Chrome. JS time per frame is about 8.5 ms (3.6 ms simulation, 4.9 ms drawing) against a 16.7 ms budget, so real hardware should clear 60. Not measured on a real GPU.
- MCP: verified over a real stdio session. Stdout carries only protocol messages; a bad scene id returns a tool error; `run_scenario` for the Ballroom returns 85.28 s, the same as the browser.
- `.kiro/settings/` is write-protected for agents, so `mcp.json` was not created by the agent.

## Independent review of the app layer (2026-11-23)

A clean-context `reviewer` agent read the app code and returned 1 blocker, 3 major and about a dozen minor findings. All but three were fixed before merge.

- **Blocker, fixed:** `flowFor(l, field = buildFlowField(l))` rebuilt the whole flow field on every frame (about 25 ms), because JavaScript evaluates a default argument on every call. My own earlier profile missed it since I timed only the simulation and the draw call. The cache now builds on a miss only.
- **Fixed:** the frame loop could die on one thrown error (it now schedules the next frame first and resets after three failures); stale crystal-ball results could be applied after the venue changed (results are now invalidated on any change and Apply checks the layout); erasing by dragging rebuilt everything on every pointer move and pushed empty undo entries (now a light refresh during the drag and one undo entry per gesture); a cancelled or late pointer-up could edit the layout while running; the possessed-spirit card survived a reset; Space and letter shortcuts were swallowed after clicking the Compare checkbox; the drone kept sounding while paused or in a hidden tab; evacuated spirits that had faded out could still be picked; flow-line paths were cached per run without eviction.
- **Fixed in tests:** share-link tests now assert the failure reason, and fuzz well-formed encodings of arbitrary JSON so field validation is reached. An empty share string in the MCP tool returned the default venue instead of an error.
- **Not fixed, by decision:** no `hashchange` handler (pasting a second link into the same tab needs a reload); the `app.ts` state machine and the worker pool have no automated tests, only the browser flows I ran by hand; `.kiro/settings/mcp.json` is write-protected for agents, so the owner adds it (content in the PR description).
- **After the fixes:** 79 fast tests, 9 acceptance tests, typecheck and build pass. In headless Chrome with software rendering, a two-run 400-spirit 4x comparison runs at about 50 fps. Not measured on a real GPU, so 60 fps is unverified.

## Frame rate on a real GPU (2026-11-23)

The earlier 48 to 50 fps figure came from headless Chrome, which does not use the graphics card. The `--enable-gpu` flags I tried did not change that, and I wrongly read it as a JavaScript limit. Running the same heaviest case (two 400-spirit runs, 4x, side by side) in a headed Chrome on an NVIDIA GeForce RTX 5070 Laptop GPU (confirmed through the WebGL renderer string) gives an average frame time of 17 ms, about 59 fps, with a 95th percentile of 34.8 ms (an occasional dropped frame). So Requirement 16.4 is met on this machine. It was not tested on integrated graphics.
