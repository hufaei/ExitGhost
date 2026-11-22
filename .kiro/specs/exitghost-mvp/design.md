# Design: ExitGhost MVP

## Overview

ExitGhost has one pure simulation core (`src/sim/`) shared by four hosts: the browser main thread (live runs), Web Workers (the oracle), Node tests, and the MCP server. The core takes a layout, a ghost count, and a seed, and steps a deterministic simulation at a fixed 0.02 s. Everything visual reads simulation state and never writes it.

```
scenes (ASCII) --parse/validate--> Scene --applyEdits--> Layout --build--> FlowField + WallField
                                                                                  |
                                                         spawn(seed, N) --> SimState <- step()
                                                                                  |
                                                                  MetricsAccumulator -> RunReport
```

## Units and parameters

All values live in `src/sim/params.ts`. Values marked *tune* are starting points to be adjusted in task 9 and then frozen here.

| Name | Value | Notes |
|---|---|---|
| `CELL_M` | 0.5 m | navigation cell size |
| `DENSITY_CELL_M` | 1.0 m | 2 x 2 navigation cells |
| `DENSITY_SMOOTHING_S` | 1.0 s | time constant of the density moving average |
| `DT_S` | 0.02 s | fixed step |
| `TIMEOUT_STEPS` | 15000 | 300 s |
| `GHOST_RADIUS_M` | 0.25 m | densest packing is 4.6 ghosts/m². Measured with this value: bodies overlap by under 4 % at the door, and counting centres in a 1 m window peaks at 5 to 6 ghosts/m² |
| `SPAWN_MIN_GAP_M` | 0.6 m | centre-to-centre at spawn; also keeps `SPAWN_WALL_CLEARANCE_M` = 0.3 m from base walls |
| `PREFERRED_SPEED` | mean 1.3 m/s, sd 0.15, clamped to [1.0, 1.6] | per ghost, from seed |
| `MAX_SPEED` | 2.0 m/s | hard cap |
| `RELAX_TIME_S` | 0.5 s | driving force relaxation *tune* |
| `GHOST_A`, `GHOST_B` | 2.0 m/s², 0.3 m | social repulsion *tune* |
| `CONTACT_K` | 1000 s⁻² | body contact with ghosts and walls, frozen in task 9; with 6 contacts, √(6·1000)·0.02 ≈ 1.5 stays inside the explicit stability limit of 2 |
| `NEIGHBOUR_CUTOFF_M` | 1.5 m | social force at 1.5 m is about 0.05 m/s² |
| `HASH_BUCKET_M` | 1.5 m | equal to the cutoff, so a query scans 3 x 3 buckets |
| `WALL_A`, `WALL_B` | 5.0 m/s², 0.2 m | wall repulsion *tune* |
| `WALL_CUTOFF_M` | 1.0 m | walls are searched in a 7 x 7 cell window (`WALL_WINDOW_CELLS` = 3) |
| `WALL_COST_PENALTY` | 2.0 | extra flow-field cost factor for cells next to walls |
| `VORTEX_DENSITY` | 2.5 ghosts/m² | vortex drawing threshold |
| `SEVERE_DENSITY` | 4.0 ghosts/m² | *tune* together with the contact parameters |
| `SEVERE_SPEED` | 0.3 m/s | also the "waiting" threshold for possession |

At `MAX_SPEED` a ghost moves 0.04 m per step, far less than one cell, so the per-step cell check cannot be tunnelled.

## Deterministic math (`src/sim/fmath.ts`)

ECMAScript only guarantees correct rounding for `+ − × ÷` and `Math.sqrt`. `Math.exp`, `log`, `sin`, `cos`, `pow`, and `hypot` may differ between engines and versions, and a chaotic simulation amplifies one-ulp differences. Therefore:

- `fexp(x)`: range reduction by ln 2 and a fixed polynomial using only `+ − × ÷`. Inputs are clamped to [−40, 10]; positive inputs occur when two bodies overlap.
- Normal samples use the sum of 12 uniforms minus 6 (Irwin–Hall). This is enough for preferred speeds, which are clamped anyway.
- Directions for coincident pairs come from a fixed 8-entry unit-vector table `DIR8`.
- `src/sim/` must not call `Math.exp`, `log`, `pow`, `hypot`, or any trigonometric function. A lint test greps for them.
- A golden test fixes the FNV-1a hash of the state arrays after 500 steps of a fixed scenario, so a change to the numerics fails loudly.

## Scenes

Scenes are TypeScript modules in `src/scenes/` that export an ASCII map and metadata.

| Char | Meaning |
|---|---|
| `#` | structural wall |
| `+` | partition wall (erasable) |
| `.` | floor |
| `c` | crowd zone floor |
| `E` | exit (on the boundary) |

```ts
interface SceneSource {
  id: 'ballroom' | 'maze';
  name: string;
  map: string;            // rows separated by '\n'
  defaultGhosts: 200 | 300 | 400;
  exits: Record<string, { minCells: number; maxCells: number }>; // keyed by exit id
  noiseBand: number;      // measured in task 9, e.g. 0.05 for 5 %
}
```

Parsing yields a `Scene`: a `Uint8Array` of cell kinds, a structural mask, a crowd mask, partitions (4-connected components of `+`), and exits (connected components of `E`). Exit ids are assigned in reading order (`A`, `B`, ...). Each exit records its boundary side, its axis, its initial width `w0`, and its lowest cell coordinate along the axis `a`. Validation implements Requirement 1.4.

Authoring rules, enforced by tests on the presets:
- Partitions that should be removable separately are separated by structural cells.
- Crowd zones total at least 270 m² (1080 cells), so 400 ghosts fit at the spawn gap. Random spawning saturates at roughly 2 to 2.5 ghosts/m².
- **Masquerade Ballroom:** `defaultGhosts` 200. The hall funnels through a 2-cell (1 m) grand door in an erasable wall into a foyer, then out of exit `A` (3 cells, 1.5 m, limits [2, 8]). The wall is the first bottleneck and the exit the second, so removing the wall helps, widening the exit alone does not, and doing both helps most.
- **Haunted Maze:** `defaultGhosts` 300, two exits of 4 cells (2.0 m), limits [2, 8]. One exit sits close to the crowd zones and one at the far end, so most ghosts choose the near exit.

`grid.ts` exports `legalMoves(layout, cell)`. These are the 8 neighbours that are not walls, and a diagonal counts only if both orthogonal cells it passes are not walls. Validation, the flow field, and Property 6 all use this one definition.

## Layout and edits

```ts
interface Edits {
  added: number[];                    // base floor cells turned into user walls
  removed: number[];                  // base partition cells turned into floor
  exitWidths: Record<string, number>; // cells
}
function applyEdits(scene: Scene, edits: Edits): Result<Layout, EditError>;
```

Invariants, which `applyEdits` checks and rejects with an `EditError` naming the cell and rule:
- `added` contains only base floor cells that are not crowd cells; `removed` contains only base partition cells; the two sets are disjoint.
- Arrays are compared after sorting and deduplication, so equal sets give equal layouts.

The UI turns operations into sets this way:
- **Draw on X:** if X is in `removed`, delete it from there. Otherwise add X to `added`. Drawing on a cell that is already a wall does nothing.
- **Erase X:** if X is in `added`, delete it from there. Otherwise, if X is a base partition cell, add it to `removed`. Otherwise reject it, since X is structural.
- Wall drags are rasterised as 4-connected lines: Bresenham with an extra orthogonal cell at every diagonal step. A pillar is 2 x 2 added cells.
- Undo restores the previous `Edits` snapshot.

**Exit width.** For width `w`, the exit covers `w` cells starting at `a − floor((w − w0) / 2)` along its axis. A width is legal only if every cell it covers is either an original exit cell, or a non-corner structural boundary cell whose inward neighbour is floor or crowd, and it leaves at least one wall cell between it and any other exit. The UI disables the +/− control at the first illegal width. `applyEdits` rejects illegal widths. Scene validation checks that every width from `minCells` to `maxCells` is legal.

## Flow field

Multi-source Dijkstra from all exit cells over `legalMoves`. The cost of a step is `length × CELL_M × (1 + WALL_COST_PENALTY × nearWall(target))`, where `length` is 1 or √2 and `nearWall` is 1 if any of the target's 8 neighbours is a wall. The output is `cost: Float64Array` (Infinity when unreachable) and `next: Int32Array`. For a reachable non-exit cell, `next` is the legal neighbour that minimises `cost[nb] + stepCost`, with ties going to the lowest index. It is −1 for exit and unreachable cells.

Each cell's direction is the unit vector towards `next`. For exit cells it is the outward boundary normal. A ghost's desired direction is the bilinear blend of the directions of the four cells around its position, ignoring unreachable cells, and then normalised. If the blend has zero length, the ghost uses its own cell's direction.

`unreachableCrowdCells(layout, field)` returns crowd cells with infinite cost. A non-empty result blocks the start (Requirement 3.3).

## Wall field

Each layout precomputes `nearWallCells`: for each floor cell, the wall cells within `WALL_CUTOFF_M + CELL_M` (a 5 x 5 window), stored as flat offset arrays. Most open-floor cells have an empty list. Per step, a ghost looks only at the nearest wall cell in its list. It computes the closest point on that cell's square, the distance `d`, and the normal `n` pointing away from the wall. If `d` is 0, `n` points from the wall cell's centre to the ghost. Using only the nearest wall keeps the force independent of wall thickness and of the ghost's position along the wall. The hard constraint in the step handles concave corners.

## RNG and spawning

`mulberry32(seed)` is the only RNG. Spawning draws candidate points uniformly in crowd cells, rejects those closer than `SPAWN_MIN_GAP_M` to an accepted ghost (checked with a spatial hash), and stops after N acceptances or `50 × N` attempts (then fails per Requirement 2.2). Preferred speeds are drawn afterwards from the same stream. The initial velocity is `v0 × direction(x)` from the flow field, so ghosts do not count as waiting at t = 0. Positions depend only on the base scene's crowd mask, N, and seed. Edits cannot touch crowd cells, so Before and After spawn identically.

## Simulation state and step

```ts
interface SimState {
  step: number;                 // integer; t = step × DT_S
  n: number;
  x: Float64Array; y: Float64Array; vx: Float64Array; vy: Float64Array;
  ax: Float64Array; ay: Float64Array;   // scratch, filled before any ghost moves
  v0: Float64Array;
  status: Uint8Array;           // 0 active, 1 evacuated
  exitId: Int8Array; exitStep: Int32Array; waitSteps: Int32Array;
}
```

All times are integer step counts. Seconds are derived as `steps × DT_S` only for display and reports. `step(sim)`:

1. Rebuild the spatial hash from active ghosts, using `HASH_BUCKET_M` buckets and a counting sort into preallocated arrays.
2. For every active ghost, compute the acceleration into `ax`, `ay` from the current positions:
   - **Driving:** `(v0 · e − v) / RELAX_TIME_S`.
   - **Ghosts within the cutoff:** `GHOST_A · fexp((2r − d) / GHOST_B) · n + CONTACT_K · max(0, 2r − d) · n`. If `d < 1e-9`, let `lo = min(i, j)` and `hi = max(i, j)`, and let `u = DIR8[(lo · 7 + hi) mod 8]`. Ghost `lo` uses `n = u` and ghost `hi` uses `n = −u`.
   - **Nearest wall:** `WALL_A · fexp((r − d) / WALL_B) · n + CONTACT_K · max(0, r − d) · n`.
3. For every active ghost, apply semi-implicit Euler (`v += a·dt`, clamp speed to `MAX_SPEED`, then `x += v·dt`).
4. Resolve walls. Let the move go from cell `c` to cell `c'`. It is blocked if `c'` is a wall, or if it is diagonal and both orthogonal cells are walls. If it is blocked, try the x-only move, then the y-only move, then stay. Zero the velocity component that was blocked.
5. If the new cell is an exit, mark the ghost evacuated and record `exitId` and `exitStep`.
6. If the ghost's speed is below `SEVERE_SPEED`, increment its `waitSteps`.
7. Feed the metrics accumulator and increment `step`.

## Metrics

`MetricsAccumulator` updates every step.

- **Density.** For each density cell, the floor area is the count of non-wall cells × 0.25 m², but at least 0.5 m². The raw density is the count of active ghost centres divided by that area. The smoothed density is a moving average: `ema += (raw − ema) × DT_S / DENSITY_SMOOTHING_S`. The cell's mean speed uses the same average.
- **Peak density.** `peakDensity = max(peakDensity, max smoothed density)`.
- **Severe congestion.** If any cell has a smoothed density of at least `SEVERE_DENSITY` and a smoothed mean speed below `SEVERE_SPEED`, increment `severeSteps`.
- **Clear time.** `clearStep` is the step at which the last active ghost evacuates. Exit usage is counted from `exitId`.
- **Grids.** The accumulator keeps the smoothed density grid for rendering. An optional afterimage grid at 0.25 m resolution (`Uint32Array` of visit counts) is turned off in headless runs.

`RunReport = { clearStep | null, remaining, peakDensity, severeSteps, exitUsage }`. Helpers convert step counts to seconds for display.

## Run controller (`src/sim/run.ts`)

`createRun(layout, n, seed, opts)` returns `{ state, field, metrics, advance(steps) }`. The UI, workers, and MCP all share it. `runToEnd(layout, n, seed)` runs headless and returns a `RunReport`.

## Noise band

For each preset, task 9 runs the default layout with seeds 1 to 10 and measures the clear-time spread `(max − min) / median`, then stores it as the scene's `noiseBand`. The comparison panel and the oracle use it as the threshold for "better", "worse", and "improves" (Requirements 8.4 and 12.4).

## Oracle

`candidates(scene, edits)` enumerates candidates in a fixed order:
1. Remove each whole partition that is still present.
2. For each exit, widen it by 2 cells, if that width is legal.
3. For each exit, add a 2 x 2 pillar. Its near edge is 3 cells (1.5 m) inside the exit, and it starts at the exit's centre cell, rounded down along the axis.

Each candidate has a label, for example "Remove the west parlour partition", "Widen Exit A to 2.5 m", or "Pillar inside Exit A". A candidate that fails `applyEdits` or leaves crowd cells unreachable is skipped. `rankCandidates` sorts with a stable sort by the key `(cleared ? 0 : 1, cleared ? clearStep : remaining, severeSteps)`, so generation order breaks ties.

The browser splits the baseline and the candidates across `min(4, navigator.hardwareConcurrency)` module workers, created with `new Worker(new URL('./oracle.worker.ts', import.meta.url), { type: 'module' })`. Each worker posts progress after every run and stops on cancel. Task 6 measures throughput in ghost-steps per second. The 15 s budget in Requirement 12.2 is checked in task 15.

## Share codec

The hash format is `#v1.` followed by base64url(JSON) of `{ s: sceneId, n, seed, a: added, r: removed, w: exitWidths }`. `decodeShare(hash, scenes)` returns a `Result` and never throws. It rejects unknown versions, unknown scenes, bad types, and out-of-range indices, and it rejects any edits that `applyEdits` rejects. The codec lives in `src/sim/share.ts` so that MCP can use it.

## Rendering

All drawing uses one Canvas 2D context, scaled for `devicePixelRatio`. A viewport maps venue metres to a canvas rectangle. A single run uses one viewport. A comparison uses two side-by-side viewports, each showing the whole venue: a 40 m wide venue in a 960 px half gets 24 px/m. Each viewport draws these layers, back to front:

1. **Blueprint:** a cached offscreen canvas, redrawn when the layout changes. Navy `#0b1220` background, faint grid lines every 0.5 m and bold ones every 5 m, walls in pale cyan ink with structural walls thicker, dashed crowd zones, and exit portals with a green glow.
2. **Flow lines:** streamlines seeded on a coarse grid and traced along the field. They are drawn in cyan with an animated dash offset and fade out where density is at or above `VORTEX_DENSITY`.
3. **Vortices:** a crimson radial gradient with a rotating swirl on each density cell at or above `VORTEX_DENSITY`. Alpha scales with density. Severe cells pulse and get a diagonal hatch.
4. **Ghosts:** a pre-rendered glow sprite drawn with `drawImage`, plus a tail opposite the velocity. The colour moves from pale cyan to crimson as local density rises and speed falls. An evacuated ghost fades over 0.5 s at the portal; the fade is render-only.
5. **Afterimage (toggle):** the occupancy grid drawn as a heat glow with `globalCompositeOperation = 'lighter'`.
6. **Possession:** a ring around the chosen ghost index, drawn in every viewport.

Under reduced motion, swirl rotation, pulsing, and dash animation stop. The static vortex and hatch remain.

Fonts: one bundled OFL display font for headings (for example IM Fell English), shipped with its `OFL.txt`. Numbers use the system monospace font.

## UI

A full-window canvas with:
- **Top bar:** scene picker, ghost count, seed, Ring the Bell, Pause, Reset, speed, Pin as Before, Compare, Crystal Ball, mute.
- **Right panel:** metrics, the Before/After differences, the possession card, the model-limit note, and the disclaimer.

Edit tools (Wall, Erase, Pillar, and +/− width controls on each exit) appear only in Editing. A rejected edit shows a short toast near the cursor with the reason.

**Frame loop:** `requestAnimationFrame` with an accumulator of simulated time. Each frame it runs at most `ceil(2 × speed × (1/60) / DT_S)` steps per run and discards any excess, which also covers returning to a hidden tab. The loop cancels its frame on pause, reset, and scene switch.

## Audio

Web Audio only, created on the first user gesture.
- **Bell:** three detuned sine partials with exponential decay, struck 12 times over about 4 s at the start of a run.
- **Drone:** a low-passed sawtooth whose gain follows `currentPeak / SEVERE_DENSITY`, clamped.
- **Mute:** the state is stored in `localStorage`.

## MCP server

`tools/mcp/server.ts` uses `@modelcontextprotocol/sdk` over stdio and provides `list_scenes`, `run_scenario`, and `consult_oracle`.
- **Inputs:** zod input schemas, with `n` limited to {200, 300, 400}. Edits are accepted as a share string or as `{ added, removed, exitWidths }`.
- **Oracle:** runs candidates sequentially in-process.
- **Errors:** returned as tool errors.
- **Logging:** all logging goes to stderr.
- **Registration:** `.kiro/settings/mcp.json` launches the server with the local `tsx` binary directly. Going through `pnpm mcp` would print a script banner to stdout and corrupt the protocol stream.

## Delivery

- Vite `base: '/ExitGhost/'` for GitHub project Pages.
- There is no service worker. The app makes no runtime requests beyond its own bundled assets.

## Error handling

| Situation | Behaviour |
|---|---|
| Invalid preset scene | `parseScene` returns an error, and a test fails |
| Unreachable crowd cells | Start disabled, cells highlighted, message shown |
| Spawn capacity exceeded | Start refused, message suggests fewer ghosts |
| Rejected edit | Edit not applied, toast with reason |
| Illegal exit width | +/− control disabled |
| Bad share link | Default scene loaded, notice shown |
| Timeout | Report "not cleared, K remain" |
| Worker error | Oracle panel shows the error; the page keeps working |

## Correctness properties

Each property is a fast-check test in `test/`.

1. **Determinism:** for any valid generated layout, N, and seed, two runs advanced the same number of steps have identical state arrays and reports. Advancing in chunks (for example 1 + 7 + 3) equals advancing in one call.
2. **Conservation:** at every step, active count + evacuated count = N, and an evacuated ghost never becomes active again.
3. **Walls hold:** no active ghost centre is ever inside a wall cell, and no step moves a ghost diagonally between two wall cells that share a corner.
4. **Bounded and finite:** every position and velocity is finite, every speed is at most `MAX_SPEED`, and every ghost stays inside the grid.
5. **Flow field descent:** for every reachable non-exit cell, `cost[next] < cost[cell]`, and `next` is in `legalMoves(cell)`.
6. **Reachability:** a floor cell has finite cost if and only if a breadth-first search over `legalMoves` reaches it from an exit.
7. **Spawn validity:** spawning returns exactly N ghosts, all in crowd cells and pairwise at least `SPAWN_MIN_GAP_M` apart, and it depends only on the crowd mask, N, and seed.
8. **Edit rules:** every `Edits` accepted by `applyEdits` satisfies the invariants. The layout never loses a structural cell or gains a wall on a crowd or exit cell. Every exit width is legal. Equal sets give equal layouts. Applying a random sequence of UI draw and erase operations always produces an accepted `Edits`.
9. **Share round trip:** `decodeShare(encodeShare(x)) = x` for valid inputs, and `decodeShare` returns a result without throwing for arbitrary strings.
10. **Metric bounds:** `severeSteps ≤ step`. `clearStep` is non-null exactly when every ghost has evacuated, and then it is at most `TIMEOUT_STEPS`. Exit usage sums to the evacuated count.
11. **Oracle candidates:** every generated candidate passes `applyEdits` and reachability. The candidate list equals the enumeration above for the layout. The ranking is sorted by the key, with ties in generation order.

Property tests use generated layouts of up to 24 x 16 cells (closed boundary, random partitions, one or two exits, a crowd zone, filtered to valid ones), up to 60 ghosts, and up to 300 steps, so the suite stays fast.

## Testing strategy

- **`pnpm test`:** property and example tests. The save hook runs this fast suite. It must stay under about 20 s.
- **Example tests:**
  - both preset scenes parse and pass every authoring rule;
  - each validation rule rejects a minimal bad map;
  - two ghosts at the same point separate;
  - a ghost on a wall edge and a ghost at a wall corner;
  - a one-cell doorway;
  - a fully blocked exit;
  - drawing on a crowd zone is rejected;
  - a malformed share hash is rejected;
  - the golden determinism hash;
  - no banned `Math` functions in `src/sim/`;
  - `run_scenario` over MCP equals `runToEnd`.
- **`pnpm test:accept`:** slow checks, not run by hooks.
  - At their default N and seed 1, both presets clear in 60 to 150 s.
  - With 400 ghosts, both presets clear in under 240 s.
  - In the Ballroom, severe congestion appears at the grand door, and the smoothed peak density there is between 4 and 7 ghosts/m².
  - In the Maze, more than 70 % of ghosts use the near exit.
- **`pnpm bench`:** ghost-steps per second in Node. The gate is at least 1 million active ghost-steps per second (measured: about 1.1 million on the Ballroom with 400 ghosts; the oracle and a two-run comparison at 8x need far less).
- **Out of scope:** canvas pixel tests. Rendering and UI are checked manually against the checklist in task 18.
