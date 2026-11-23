# Verifying the Kiro features for real

Two things in this repo only count as "used" once they have been seen working. Both need a **new Kiro session** (hooks and MCP servers are read at session start). Do this once and the evidence goes into the write-up.

## 1. Hooks

1. Open a new session in this workspace.
2. Save any file under `src/sim/` or `test/` (open it, add a space, save).
3. Save any file under `src/scenes/`.
4. `.kiro/hook-runs.log` should now have lines like `2026-11-24T08:01:12.000Z test-on-sim-save`. Commit that file: it is the evidence.

If the log stays empty, the hooks did not fire. Say so in the write-up and fix the matcher instead of claiming them.

## 2. MCP, used by an agent

1. Register the server (agents cannot write to `.kiro/settings/`):

   ```powershell
   New-Item -ItemType Directory -Force .kiro\settings | Out-Null
   Copy-Item docs\mcp.json.example .kiro\settings\mcp.json
   ```

2. Open a new session and ask:

   > Use the exitghost MCP tools. Call `list_scenes`, then `consult_oracle` on the maze with 300 spirits and seed 1. Report which idea is best, how much faster it is than the baseline, and whether the gain is bigger than the noise band. Then use `run_scenario` on the best idea's share string to confirm the number.

3. Paste the answer and the tool calls into `docs/kiro-log.md` under a new heading. That is the answer to "what would be hard without MCP": an agent can run and compare layouts itself, with results identical to the browser's.

## 3. Agents used so far

`reviewer` (four reviews), `test-writer` (two rounds on the Session state machine, which found two real bugs), `dev-planner` (planned the submission work, see `docs/plans/`).
