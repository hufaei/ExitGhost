# Verifying hooks for real

Hooks only count as "used" once they have been seen firing. They are read at session start, so this needs a **new Kiro session**.

1. Open a new session in this workspace.
2. Save any file under `src/sim/` or `test/` (add a space, save).
3. Save any file under `src/scenes/`.
4. `.kiro/hook-runs.log` should have lines like `2026-11-24T08:01:12.000Z test-on-sim-save`. Commit that file: it is the evidence.

If the log stays empty or missing, the hooks did not fire. Say so in the write-up ("configured, not confirmed") and look at the matcher instead of claiming them. In the first check on 2026-11-23 the log did not exist.

## Agents used so far

`reviewer` (four reviews), `test-writer` (two rounds on the Session state machine, which found two real bugs), `dev-planner` (planned the submission work, see `docs/plans/`).
