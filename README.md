# ExitGhost

> Ring the midnight bell. Watch a few hundred rehearsal spirits find the way out of a haunted venue. Redraw the walls, rerun the same spirits, and see what changed.

ExitGhost is a browser sandbox for rehearsing crowd evacuation of Halloween event venues. It is a static page: no backend, no network calls, no account.

Built for **Kiroween 2026, Costume Contest**: every spooky element carries data. Ghosts are people, crimson vortices are jams, cyan flow lines are the open way out, and the afterimage is where everyone actually walked.

![Spirits jam at the grand door of the Masquerade Ballroom](docs/img/jam.png)

## What you can do

1. **Pick a venue.** *Masquerade Ballroom*: six parlours and a hall funnel through one narrow door. *Haunted Maze*: hedges, a vestibule door, and two exits, one near and one at the end of a long winding corridor.
2. **Ring the bell.** 200 to 400 spirits run for the exit. Where they bunch up, a crimson vortex grows. Hatching marks a severe jam, so colour is never the only signal.
3. **Edit the venue.** Draw walls, erase amber (erasable) walls, drop 1 m pillars, widen or narrow an exit in 0.5 m steps. Structural walls stay.
4. **Rerun under identical conditions.** The same spirits start in the same places with the same seed. Before and After play side by side.
5. **Ask the crystal ball.** It tries every wall removal, every wider exit and a pillar in front of every exit, then ranks the best three.
6. **Read the story.** Click any spirit to follow it, then switch on the afterimage to see the long-exposure map of everyone's path.

![Crystal ball ranking in the Ballroom](docs/img/crystal-ball.png)

![Before and after, side by side](docs/img/compare.png)

![Afterimage: where the crowd actually walked](docs/img/afterimage.png)

## Honest by construction

- Every number on screen is computed from the simulation state. Nothing is decorative.
- Chaotic crowds vary from seed to seed. Each venue has a measured **noise band** (Ballroom ±8 %, Maze ±6 %). A difference inside the band is shown as "about the same", and the crystal ball refuses to call it an improvement.
- Edits can make things worse, and the verdict says so.
- In the Ballroom, removing the grand-door wall cuts the clear time from about 85 s to about 46 s. Widening the exit alone changes nothing, because the wall is the bottleneck. The simulation reports that instead of a pre-baked "success".

## Model limits

- Spirits follow the shortest route and **never switch to another exit when theirs is jammed**. In the Maze, almost everyone queues for the near exit while the far one stays empty.
- One floor, no smoke, no fire, no panic behaviour, no people who need help.
- A one-cell (0.5 m) gap is treated as closed, because a body is that wide.

> **ExitGhost is a design sketch and a safety lesson. It is not a certified fire or egress analysis and cannot tell you whether a real building is safe.**

## Run it

```bash
pnpm install
pnpm dev          # http://localhost:5173/ExitGhost/
pnpm build        # static site in dist/
pnpm test --run   # fast suite: unit and property tests
pnpm test:accept  # slower checks that the venues behave as designed
pnpm bench        # simulation throughput
```

Keyboard: `Space` ring/pause, `R` reset, `W` `E` `P` tools, `Ctrl+Z` undo, `Esc` let go of a spirit. Focus the venue and use the arrow keys to move a cursor, `Enter` to apply the tool, `Shift`+arrows to draw as you move. The URL always encodes the venue, walls, spirit count and seed, so **Copy link** shares exactly what you see.

## How it works

- **Navigation:** a Dijkstra flow field from every exit, weighted away from walls, rebuilt after every edit. Paths never cut wall corners.
- **Motion:** a social-force model (drive towards the flow, repel neighbours and walls, body contact) at a fixed 0.02 s step, with a spatial hash for neighbour queries.
- **Determinism:** the same venue, edits, count and seed give bit-identical runs on any JavaScript engine. `Math.exp` and friends differ between engines, so the simulation uses its own `exp`, a seeded RNG and integer step counts.
- **Crystal ball:** the same pure simulation, run headless across a pool of Web Workers (about 15 candidates in a few seconds).
- **Same code everywhere:** the simulation is pure TypeScript with no DOM, so the browser, the crystal ball's workers and the tests all run exactly the same code.

## Built with Kiro

The whole project was built spec-first with Kiro. See [`docs/kiro-log.md`](docs/kiro-log.md) for the build log, including what each tool caught.

- **Specs:** [`.kiro/specs/exitghost-mvp`](.kiro/specs/exitghost-mvp) holds requirements, design (parameters, units, 11 correctness properties) and dated tasks.
- **Steering:** product tone and honesty rules, determinism and numerics rules, structure.
- **Custom agents:** `dev-planner`, `test-writer`, `reviewer`. An independent review of the spec found 2 blockers before any code existed, and a review of the simulation found a jam bug (a one-cell gap that routed ghosts into a spot they could not pass).
- **Hooks:** two are configured (saving under `src/sim` or `test` runs the fast tests; saving a scene runs scene validation). I have not yet seen them fire, so I do not count them as used. See `docs/kiro-verification.md`.
- **Property-based testing:** determinism (chunked steps equal one call), conservation of spirits, ghosts never inside walls, flow-field descent and reachability, edit rules under random UI operation sequences, share-link round trips, and more. Properties also run on edited layouts, which is how real edits break things.

## License

MIT. See [`LICENSE`](LICENSE).
