# Requirements: ExitGhost MVP

## Introduction

ExitGhost is a static web app that simulates crowd evacuation on preset Halloween event venues. The user runs an evacuation, edits the layout, reruns it under identical conditions, and compares the results. Product intent, tone, and boundaries are in `.kiro/steering/product.md`.

## Glossary

- **Cell:** a 0.5 m x 0.5 m square of the navigation grid. Each cell is floor, wall, or exit.
- **Structural wall:** a wall cell that cannot be erased (outer walls, load-bearing walls, structural pillars).
- **Partition:** a connected group of erasable wall cells defined by the scene.
- **Crowd zone:** floor cells where ghosts spawn. Walls cannot be drawn there.
- **Layout:** a scene's base grid plus the user's edits (added walls, removed partition cells, exit widths).
- **Run:** one simulation from spawn until every ghost has evacuated or the timeout is reached.
- **Density cell:** a 1 m x 1 m square (2 x 2 cells) used for density metrics. Its density is the ghost count divided by its floor area, smoothed over about 1 s.
- **Severe cell:** a density cell with smoothed density at least 4 ghosts/m² whose ghosts have a mean speed below 0.3 m/s.
- **Noise band:** the relative spread of clear time across seeds for one layout, measured per preset scene. Differences inside it are not meaningful.

## Requirement 1: Preset scenes

**User story:** As a visitor, I want ready-made Halloween venues, so that I can start a meaningful run without drawing anything.

1. THE app SHALL ship two scenes: **Masquerade Ballroom** (a ballroom and side parlours that funnel into one grand door) and **Haunted Maze** (a haunted-house attraction with winding corridors and two exits at very different distances).
2. Each scene SHALL be authored as an ASCII map plus metadata (name, default ghost count, exit width limits) and SHALL be at most 80 x 50 cells (40 m x 25 m).
3. At its default ghost count, each preset SHALL clear in 60 to 150 s of simulated time. With 400 ghosts it SHALL clear in under 240 s.
4. WHEN a scene is loaded, THE system SHALL validate it and reject an invalid scene with a message that names the failed rule. The rules are:
   - the map is rectangular and uses only known characters;
   - boundary cells are only structural walls or exits;
   - no exit covers a corner cell;
   - no two wall cells touch only diagonally;
   - there is at least one exit and at least one crowd zone;
   - the metadata names exactly the parsed exits, each initial width is within its limits, and each maximum width is achievable;
   - every crowd zone cell is reachable from an exit.

## Requirement 2: Spawning and determinism

**User story:** As a designer, I want the same ghosts to start in the same places, so that a before/after comparison measures my edit and not luck.

1. WHEN a run starts, THE system SHALL place N ghosts (N in {200, 300, 400}, default from the scene) at positions in crowd zone cells, at least 0.6 m apart, derived only from the seed and the base scene. Each ghost starts moving at its preferred speed along the flow field.
2. IF the crowd zones cannot hold N ghosts at that spacing, THEN THE system SHALL refuse to start and say so.
3. THE system SHALL produce bit-identical runs for the same scene, layout, N, and seed, regardless of frame rate, playback speed, host (main thread, worker, Node), or JavaScript engine.
4. THE user SHALL be able to draw a new seed. Reset SHALL keep the current seed.

## Requirement 3: Navigation

**User story:** As a ghost, I want to know the way to an exit from anywhere, so that I head for safety instead of wandering.

1. THE system SHALL compute a flow field over the layout giving every reachable floor cell a travel cost to the nearest exit and a direction of descent. Paths SHALL prefer to keep clear of walls and SHALL NOT cut diagonally past wall corners.
2. WHEN the layout changes, THE system SHALL recompute the flow field before the next run.
3. IF any crowd zone cell cannot reach an exit, THEN THE system SHALL block the start, highlight the unreachable cells, and explain why.
4. THE flow field is static during a run: ghosts do not reroute around congestion. THE UI and README SHALL state this as a model limit.

## Requirement 4: Local motion

**User story:** As a viewer, I want ghosts to push, queue, and jam like a crowd, so that bottlenecks look and behave like real ones.

1. EACH ghost SHALL move under a social force model: attraction along the flow field at its preferred speed, repulsion and body contact with nearby ghosts, and repulsion and body contact with the nearest wall.
2. Neighbour queries SHALL use a spatial hash, not all pairs.
3. Ghost speed SHALL never exceed 2.0 m/s. Positions and velocities SHALL stay finite, including when two ghosts occupy the same point or a ghost touches a wall edge.
4. A ghost centre SHALL never be inside a wall cell and SHALL never pass diagonally between two wall cells that share a corner.
5. WHEN a ghost centre enters an exit cell, THE ghost SHALL be marked evacuated, record its exit and time, and stop interacting.

## Requirement 5: Run lifecycle

**User story:** As a presenter, I want simple controls, so that I can run a live demo without fumbling.

1. THE app SHALL have the states Editing, Running, Paused, and Finished, with controls **Ring the Bell** (start), **Pause/Resume**, **Reset**, and playback speed 1x/2x/4x/8x.
2. Layout edits SHALL be allowed only in Editing. Reset SHALL return to Editing with the same seed and layout.
3. A run SHALL finish when every ghost has evacuated or when simulated time reaches 300 s.
4. THE simulation SHALL step at a fixed 0.02 s and cap catch-up work per frame, discarding any excess, so a slow frame or a hidden tab cannot freeze the page.

## Requirement 6: Metrics

**User story:** As a designer, I want numbers derived from the simulation, so that I can judge a layout honestly.

1. THE system SHALL report for each run:
   - **Clear time:** simulated time when the last ghost evacuated, or "not cleared, K remain" at timeout.
   - **Peak local density:** the maximum smoothed density in ghosts/m² over all density cells and steps.
   - **Severe congestion time:** simulated seconds during which at least one severe cell existed.
   - **Exit usage:** the share of ghosts that left through each exit.
2. Metrics SHALL update live during a run and be final when it finishes.
3. Metrics SHALL be computed only from simulation state.

## Requirement 7: Layout editing

**User story:** As a designer, I want to change walls and exits, so that I can test my own ideas.

1. In Editing, THE user SHALL be able to draw walls by dragging (one cell thick, 4-connected), erase partition cells and user-drawn walls, place a 1 m x 1 m pillar, and change each exit's width within the scene's limits in 0.5 m steps.
2. THE system SHALL refuse to erase structural walls, and refuse to draw on crowd zone cells or exit cells, with a visible reason.
3. THE layout SHALL be a pure function of the base scene and the edit set, and SHALL support undo of the last edit.

## Requirement 8: Before/after comparison

**User story:** As a designer, I want to see both layouts evacuate at once, so that the difference is obvious.

1. THE user SHALL be able to pin the current layout as **Before**. By default Before is the scene's original layout.
2. WHEN the user starts a comparison, THE system SHALL run Before and the current layout (**After**) at the same time with the same N and seed.
3. THE view SHALL show the two runs in side-by-side viewports, each showing the whole venue, labelled Before and After.
4. THE metrics panel SHALL show Before, After, and the difference for each metric. A clear-time difference larger than the scene's noise band SHALL be marked better or worse; a smaller one SHALL be shown as "about the same".

## Requirement 9: Haunted visual encoding

**User story:** As a judge, I want the spooky look to carry the data, so that one glance tells me where the crowd jams.

1. THE background SHALL be a dark architectural blueprint: grid lines, ink-style walls with structural walls drawn heavier, dashed crowd zones, and exits drawn as glowing portals.
2. Ghosts SHALL be drawn as glowing wisps with a short tail opposite their velocity. Slow ghosts in dense cells SHALL shift towards crimson.
3. Density cells at or above 2.5 ghosts/m² SHALL show a crimson vortex whose intensity grows with density. Severe cells SHALL also pulse and carry a hatch pattern so congestion is not shown by colour alone.
4. Cyan flow lines SHALL trace the flow field in clear areas.
5. WHEN a run finishes, THE user SHALL be able to show an **Afterimage**: a long-exposure map of every position ghosts occupied during the run.
6. Evacuated ghosts SHALL fade into the exit portal.

## Requirement 10: Possession

**User story:** As a viewer, I want to follow one ghost, so that the metrics become one person's story.

1. WHEN the user clicks a ghost during or after a run, THE view SHALL highlight it and show its travel time, time spent waiting (speed below 0.3 m/s), and exit used.
2. In a comparison, THE click SHALL select that ghost in the viewport under the cursor, highlight the same ghost (same index, same spawn) in both runs, and show both sets of numbers.
3. Clicking empty space or pressing Escape SHALL release the ghost.

## Requirement 11: Share links

**User story:** As a user, I want to send my layout to someone, so that they can see exactly what I saw.

1. THE URL hash SHALL encode the scene, edits, N, and seed, and update as the layout changes.
2. Opening a link SHALL restore that layout and seed.
3. IF the hash is malformed, refers to an unknown scene, or contains an edit that breaks the rules of Requirement 7, THEN THE app SHALL load the default scene and say the link could not be restored. Decoding SHALL never throw.

## Requirement 12: Crystal ball (oracle)

**User story:** As a designer, I want the app to try the obvious edits for me, so that I find the best idea without guessing.

1. WHEN the user consults the crystal ball, THE system SHALL generate candidate edits of the current layout: remove each whole partition, widen each exit by 1 m (within limits), and place a 1 m pillar inside each exit.
2. THE system SHALL run every candidate headless with the current N and seed in a Web Worker, without blocking the page, show progress, and allow cancelling. The full consultation SHALL take at most 15 s on a mid-range laptop.
3. THE system SHALL rank candidates by clear time (uncleared runs last, by ghosts remaining), then by severe congestion time, then by generation order, and show the top three with their metrics and the change from the current layout.
4. A candidate improves on the current layout if its clear time is lower by more than the noise band, or, when the current layout does not clear, if fewer ghosts remain. IF no candidate improves, THEN THE system SHALL say so.
5. THE user SHALL be able to apply a candidate, which makes it the current layout and keeps the previous layout as Before.

## Requirement 13: MCP server

**User story:** As a developer using Kiro, I want the simulation available as tools, so that an agent can run experiments.

1. THE repository SHALL include a stdio MCP server, registered in `.kiro/settings/mcp.json`, that writes nothing but protocol messages to stdout.
2. THE server SHALL expose `list_scenes`, `run_scenario` (scene, optional edits or share string, N, seed; returns metrics and a share string), and `consult_oracle` (same inputs; returns ranked candidates).
3. THE server SHALL validate inputs and return tool errors instead of crashing.
4. Results SHALL equal what the browser computes for the same inputs.

## Requirement 14: Accessibility and motion

1. Every control SHALL be reachable and usable by keyboard with visible focus. Shortcuts: Space start/pause, R reset, W wall, E erase, P pillar, Escape release.
2. WHEN a run finishes, THE final metrics SHALL be announced through a live region.
3. WHEN `prefers-reduced-motion` is set, vortex rotation, pulsing, and flow-line animation SHALL stop. Ghost movement, which is the data, SHALL remain.
4. Text SHALL meet WCAG AA contrast against the background.

## Requirement 15: Audio

1. Ringing the bell SHALL play a synthesized midnight bell. During a run, a low drone SHALL follow the current peak density.
2. THE audio context SHALL be created only in response to a user gesture, and a mute toggle SHALL be visible and remembered.

## Requirement 16: Delivery

1. `pnpm build` SHALL produce a static site deployed to GitHub Pages that makes no network requests at runtime beyond loading its own assets.
2. THE repository SHALL be public with an MIT license and keep `.kiro/` committed.
3. THE UI and README SHALL state that ExitGhost is not a certified egress or fire safety analysis.
4. THE app SHALL hold 60 fps on a mid-range laptop during a comparison of two 400-ghost runs at 4x.
