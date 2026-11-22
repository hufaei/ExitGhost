---
inclusion: always
---

# Tech

- **Stack:** Vite, TypeScript (strict), Canvas 2D, no UI framework. pnpm. Vitest and fast-check for tests. The MCP server uses `@modelcontextprotocol/sdk` and runs with `tsx`.
- **Deployment:** static site (GitHub Pages) with Vite `base: '/ExitGhost/'`. No service worker. No backend, no network calls at runtime, no external fonts or CDNs; assets are bundled.
- **Commands:** `pnpm dev`, `pnpm build`, `pnpm typecheck`, `pnpm test --run` (fast suite), `pnpm test:accept` (slow scene acceptance runs), `pnpm bench`, `pnpm validate:scenes`, `pnpm mcp`.

## Simulation rules

- `src/sim/` is pure TypeScript. It must not import the DOM, canvas, workers, or anything from `src/render/` or `src/ui/`. It runs unchanged in the browser, a Web Worker, Node tests, and the MCP server.
- Determinism: the same scene, layout, ghost count, and seed produce bit-identical runs on every JavaScript engine. All randomness comes from the seeded RNG in `src/sim/rng.ts`. `Math.random`, `Date.now`, `performance.now`, and frame delta never reach simulation state.
- Only `+ − × ÷` and `Math.sqrt` are correctly rounded everywhere. In `src/sim/`, use `fexp` and the helpers in `src/sim/fmath.ts`, and never call `Math.exp`, `log`, `pow`, `hypot`, or trigonometric functions.
- Fixed time step of 0.02 s. Time is kept as an integer step count; seconds are derived as `steps × DT_S`. Rendering uses an accumulator and never changes the step.
- Hot loops do not allocate. Use typed arrays for ghost state and the spatial hash.
- Physical parameters and thresholds live in one `params.ts` with units in the names or comments. Do not scatter magic numbers.

## Conventions

- Code, identifiers, comments, specs, and commit messages are in English. Conventional commit prefixes (`feat:`, `fix:`, `test:`, `docs:`, `chore:`).
- Prefer small pure functions over classes in `src/sim/`. Add a dependency only when a platform API or a few lines of code cannot do the job.
