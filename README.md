# ExitGhost

> Ring the midnight bell. Watch a few hundred rehearsal spirits find the way out of a haunted venue. Redraw the walls, rerun the same spirits, and see what changed.

ExitGhost is a browser sandbox for rehearsing crowd evacuation of Halloween event venues. It is a static page: no backend, no network calls, no account.

Built for **Kiroween 2026, Costume Contest**. Ghost colors and congestion hatching make jams visible as they form.

**[Try ExitGhost in your browser](https://hufaei.github.io/ExitGhost/)** · [How it was built with Kiro](#built-with-kiro)

Start in **Masquerade Ballroom** and select **Ring the Bell**. After the run, turn on **Afterimage** to see where the ghosts spent the most time.

![Spirits jam at the grand door of the Masquerade Ballroom](docs/img/jam.png)

## What you can do

1. **Pick a venue.** *Masquerade Ballroom*: six parlours and a hall funnel through one narrow door. *Haunted Maze*: hedges, a vestibule door, and two exits, one near and one at the end of a long winding corridor.
2. **Ring the bell.** 200 to 400 spirits run for the exit. Where they bunch up, a crimson vortex grows. Hatching marks a severe jam, so colour is never the only signal.
3. **Edit the venue.** Draw walls, erase the erasable ones (orange planks, green hedges), drop a gravestone (a 1 m pillar), widen or narrow an exit in 0.5 m steps. Bone-white walls are structural and stay.
4. **Rerun under identical conditions.** The same spirits start in the same places with the same seed. Before and After play side by side.
5. **Ask the crystal ball.** It tries every wall removal, every wider exit and a pillar in front of every exit, then ranks the best three.
6. **Read the story.** Click any spirit to follow it, then switch on the afterimage to see the long-exposure map of everyone's path.

![Crystal ball ranking in the Ballroom](docs/img/crystal-ball.png)

![Before and after, side by side](docs/img/compare.png)

![Afterimage: where the crowd actually walked](docs/img/afterimage.png)

## What the look means

| You see | It means |
|---|---|
| A little ghost, pale and calm | A spirit moving freely |
| The ghost turns candle-yellow, then pumpkin orange, then blood red, its eyes widen and its mouth opens | It is stuck in a dense, slow crowd |
| A crimson vortex, hatched when severe | A jam: 2.5 or more spirits per square metre, severe at 4 or more and moving slower than 0.3 m/s |
| Green wisps drifting towards a green glow | The open way out: the flow field and the exits (witchfire) |
| Bone-white walls | Structural: cannot be erased |
| Orange planks (ballroom) or green hedges (maze) | Erasable partitions |
| A gravestone | A pillar |
| A white-hot knot in the afterimage | Where the crowd spent the most time |

## How it relates to the research

The motion model belongs to the **social force** family introduced by Helbing and Molnár [1] and used for panic and exit studies by Helbing, Farkas and Vicsek [2]. Each spirit is pulled towards its desired velocity along the route, pushed away by neighbours and walls, and resists overlap with a contact force. The route comes from a static distance map from the exits, in the spirit of the static floor field of Kirchner and Schadschneider [3].

**What this project is not:** a validated model. The constants (spring stiffness, repulsion range, relaxation time) were tuned by hand until queues looked plausible and the integrator stayed stable at a 0.02 s step. They are not the published values, and they were not fitted to measured trajectories. I left out sliding friction, anisotropic vision, random fluctuation, panic and herding, groups, and re-choosing an exit.

I compared the model with the literature on three quantities. Only the door flow was a real test, and it failed:

| Quantity | What the literature reports | In this project |
|---|---|---|
| Free walking speed | Around 1.3 to 1.4 m/s in typical studies | Mean 1.3 m/s, spread 0.15, limited to 1.0 to 1.6 |
| Packing limit | A maximum density of about 5.4 persons per m² in Weidmann's fundamental diagram [4] | Bodies are 0.5 m wide, so the geometric limit is about 4.6 per m². Jams reach 5 to 6 per m² in a 1 m counting window, which counts centres and can exceed it |
| Flow through a door | On the order of 1 to 2 persons per metre of door width per second | **About 3.3 to 3.4**, measured on the 1 m Ballroom door. The spirits get through roughly twice as fast as people do |

So **absolute times are not realistic**. The 85 s the Ballroom takes to clear would be noticeably longer in life. The numbers are useful for one thing: comparing two layouts under identical conditions, which is what the app does.

Background the model leans on, as the literature describes it: flow equals density times speed, and speed falls as density rises (the *fundamental diagram* [4][5]); the capacity of a door grows roughly with its effective width; and in dense crowds pushing can make exits clog [2]. I did not test whether this model reproduces the clogging or the "faster is slower" effect. I also did not test the claim in [2] that a pillar in front of an exit can help; the crystal ball simply tries a pillar and reports what happens. Whether such obstacles help in practice is debated.

## Honest by construction

- Every number on screen is computed from the simulation state. Nothing is decorative.
- Chaotic crowds vary from seed to seed. Each venue has a measured **noise band** (Ballroom ±8 %, Maze ±6 %, from ten seeds each). A difference inside the band is shown as "about the same", and the crystal ball refuses to call it an improvement.
- Edits can make things worse, and the verdict says so.
- In the Ballroom, removing the grand-door wall cuts the clear time from about 85 s to about 46 s. Widening the exit alone changes nothing, because the wall is the bottleneck. The simulation reports that instead of a pre-baked "success".

## Model limits

- Spirits follow the shortest route and **never switch to another exit when theirs is jammed**. In the Maze, almost everyone queues for the near exit while the far one stays empty.
- **Narrow corridors look expensive.** Cells that touch a wall cost three times as much to walk through, so a one-metre channel between two walls costs more than going around it. This was my own rule to make spirits avoid hugging walls. It is not from the literature, and it explains why spirits skip a narrow channel you build. A channel three cells (1.5 m) or wider has a cheap lane in the middle.
- One floor, no smoke, no fire, no people who need help.
- A one-cell (0.5 m) gap is treated as closed, because a body is that wide.

> **ExitGhost is a design sketch and a safety lesson. It is not a certified fire or egress analysis and cannot tell you whether a real building is safe.**

## Run it

Use Node.js 22 LTS (22.13+) and pnpm 11.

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
- **State machine:** modes, edits, undo, drag gestures, comparison and the crystal ball's bookkeeping live in a DOM-free `Session` class, so they are unit tested. The canvas drawing and the wiring of input to `Session` are checked by hand in a browser, not by automated tests.

## Built with Kiro

The whole project was built spec-first with Kiro. See [`docs/kiro-log.md`](docs/kiro-log.md) for the build log, including what each tool caught.

- **Specs:** [`.kiro/specs/exitghost-mvp`](.kiro/specs/exitghost-mvp) holds requirements, design (parameters, units, 11 correctness properties) and dated tasks.
- **Steering:** product tone and honesty rules, determinism and numerics rules, structure.
- **Custom agents:** `reviewer` reviewed the spec and three code changes and found real defects (for example the flow field being rebuilt every frame, and a one-cell gap that routed spirits into a spot they could not pass). `test-writer` wrote the `Session` tests and found two more bugs on its own. `dev-planner` planned the submission work.
- **Hooks:** two are configured (saving under `src/sim` or `test` runs the fast tests; saving a scene runs scene validation). I have not yet seen them fire, so I do not count them as used.
- **Property-based testing:** determinism (chunked steps equal one call), conservation of spirits, ghosts never inside walls, flow-field descent and reachability, edit rules under random UI operation sequences, share-link round trips, and a state-machine invariant for `Session`. Properties also run on edited layouts, which is how real edits break things.

## References

1. D. Helbing and P. Molnár, "Social force model for pedestrian dynamics", *Physical Review E* 51, 4282 (1995).
2. D. Helbing, I. Farkas and T. Vicsek, "Simulating dynamical features of escape panic", *Nature* 407, 487–490 (2000). [arXiv:cond-mat/0009448](https://arxiv.org/abs/cond-mat/0009448)
3. A. Kirchner and A. Schadschneider, "Simulation of evacuation processes using a bionics-inspired cellular automaton model for pedestrian dynamics", *Physica A* 312, 260 (2002).
4. U. Weidmann, *Transporttechnik der Fussgänger*, ETH Zürich, IVT Schriftenreihe 90 (1993).
5. A. Seyfried, B. Steffen, W. Klingsch and M. Boltes, "The fundamental diagram of pedestrian movement revisited", 2005. [arXiv:physics/0506170](https://arxiv.org/abs/physics/0506170)

References 2, 4 (title and year) and 5 were checked against the publisher or arXiv pages. References 1 and 3 and the volume and page numbers of 4 are from memory and were not re-checked.

## License

MIT. See [`LICENSE`](LICENSE).
