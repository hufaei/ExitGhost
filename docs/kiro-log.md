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
