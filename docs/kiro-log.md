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

## Session extraction and the custom agents doing real work (2026-11-23)

The app state machine (modes, edits, undo, drag gestures, compare, possession, crystal-ball bookkeeping) moved out of the 900-line view into `src/ui/session.ts`, which has no DOM, sound, canvas or worker in it. `app.ts` is now a view.

This round used the project's own custom agents for the first time:

- **`test-writer`** wrote 100+ Session tests in two rounds from a self-contained brief. Round one found a real bug on its own: ringing the bell in the middle of an erase drag left the erased walls in the venue with no undo step. Round two (after the reviewer's findings) found another: a second pointer-down during a drag overwrote the drag's starting snapshot, so a later undo could leave half the drag applied.
- **`reviewer`** read the extraction against the old code. It found that Ctrl+Z, or any other edit, during an open drag corrupted the undo order (the old code had the same hole, nobody had seen it), that one test was vacuous (the guard it claimed to cover was unreachable), that playback speed was unvalidated, and that `restore` skipped the validation `setCount` and `setSeed` apply.
- I wrote the production refactor and fixes myself, as the agent definitions intend (`test-writer` may only touch `test/`, `reviewer` is read-only).

Result: 197 fast tests (about 100 of them for Session, including a property test that, after every random operation, the layout equals `applyEdits(scene, edits)` and one undo restores the previous edits), 9 acceptance tests, typecheck and build clean. The same browser flow as before (draw, erase, undo, crystal ball, apply, compare) gives the same numbers after the refactor.

Honest note on tooling: `dev-planner` has not been used (the work was small enough that planning it separately would have been ceremony), the two hooks have not been observed firing (they only take effect from a new session), and the MCP server has been verified over stdio but not yet called by an agent to do real work.

## MCP and hooks, observed

**Hook log.** `.kiro/hook-runs.log` does not exist, so no hook run was recorded in this session.

**Tool calls** (MCP server `exitghost`, called from a Kiro session):

1. `list_scenes` returned two scenes: `ballroom` (noiseBand 0.08, 200 default ghosts) and `maze` (noiseBand 0.06, 300 default ghosts).
2. `consult_oracle` with scene `maze`, n 300, seed 1.
   - Baseline: clearTimeSeconds 119.56, peakDensityPerM2 6, severeCongestionSeconds 51.48, exitUsage [300, 0].
   - Top 3 ideas:
     1. "Remove the north wall (17 m)": clearTimeSeconds 66.36
     2. "Remove the north-west wall (4 m)": clearTimeSeconds 71.26
     3. "Remove the central wall (15.5 m)": clearTimeSeconds 108.9
   - The best idea clears 53.2 s faster than the baseline (119.56 - 66.36), which is about 44.5 percent. The maze noiseBand is 0.06 (6 percent), so the best idea beats the baseline by more than the noise band.
3. `run_scenario` with the share string of the best idea returned clearTimeSeconds 66.36, peakDensityPerM2 3.92, severeCongestionSeconds 0, exitUsage [300, 0]. The clearTimeSeconds equals the value `consult_oracle` reported for that idea.

## MCP removed (2026-11-23)

The MCP server (`list_scenes`, `run_scenario`, `consult_oracle`) was built, tested over stdio, and then used once by an agent in a separate session (results above: the best Maze idea cut the clear time from 119.56 s to 66.36 s, and `run_scenario` reproduced the same number). It worked. It was removed anyway, by the owner's decision, because the product does not need it: every tuning and comparison in this project was done with plain scripts, and no step was ever blocked for lack of it. Keeping a feature only so that a checklist item is ticked would make the "how Kiro was used" write-up less honest, not more.

What went with it: `tools/mcp/`, `test/mcp/`, the `mcp` script, the `@modelcontextprotocol/sdk` and `zod` dev dependencies, Requirement 13 (the number is kept, marked removed) and every mention in the spec, steering, README and demo script. `.kiro/settings/mcp.json` is write-protected for agents and has to be deleted by hand.

The earlier entries in this log that mention MCP are left as they were: they are the record of what happened.

Hooks: in the one check so far, `.kiro/hook-runs.log` did not exist, so no hook run was recorded. They are configured but not confirmed.

## First hands-on play, a Halloween look, and an honest README

After the owner played with it for the first time:

- **A behaviour that looked like a bug was a rule I wrote.** Spirits ignored a one-metre channel the owner had built. The cause is the flow field's wall-hugging penalty (cells that touch a wall cost three times as much), my own heuristic, not from the literature. Now documented under "Model limits" in the README.
- **"Is there a paper behind this?"** The motion model is of the social-force family (Helbing and Moln¨¢r 1995; Helbing, Farkas and Vicsek 2000), the route is a static distance map. The constants are hand-tuned, not the published ones. Checked the one number I could: door flow in the model is about 3.3 to 3.4 persons per metre per second, about twice what the literature reports. The README now says absolute times are not realistic and only comparisons are meaningful. Citations were checked by web search where marked in the README; the rest are marked as from memory.
- **"Not Halloween enough."** Agreed. The scene was a cyan blueprint with glowing dots. Redone so every element still carries data: sheet-ghost sprites with eyes that follow their heading (candle yellow, pumpkin orange, then blood red, wide eyes and an open mouth as the crowd squeezes them), bone-white structural walls, orange planks or green hedges for erasable ones, gravestones for pillars, cobwebs, witchfire exits, a candle-flicker vignette that stops under reduced motion. The renderer and CSS changed; the simulation did not.
