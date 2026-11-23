# Submission plan: ExitGhost, Kiroween 2026 (Costume Contest)

> **Update 2026-11-23:** the MCP server was removed. Ignore every MCP step and claim below (including most of T3); the hooks part of T3 still applies.


Written 2026-11-23 by `dev-planner`. Covers spec tasks 18 (Release) and 19 (Submission) in `.kiro/specs/exitghost-mvp/tasks.md`. Tasks 1 to 17 are done.

**Deadline:** 2026-12-04 14:00 PT (= 2026-12-05 06:00 in UTC+8). Plan to be fully submitted by **2026-12-02**, so the last two days are buffer.

**Budget rule:** the owner has little AI budget. Only 4 steps use an agent (T1, T3, T5, T7), each one short session. Everything else is human work or has a zero-AI fallback. Each agent step lists that fallback.

**Evidence rule:** the Devpost text must not claim hooks or MCP use until T3 has produced the evidence. See the claims table at the end.

## State today (checked 2026-11-23)

- Branch `chore/kiro-evidence` has uncommitted changes: `.kiro/hooks/*.json` (both now call `scripts/hook-log.mjs`), new `docs/kiro-verification.md`, `docs/mcp.json.example`, `scripts/hook-log.mjs`.
- `.gitignore` contains `*.log`. That also ignores `.kiro/hook-runs.log`, the file `docs/kiro-verification.md` says to commit as evidence. This must be fixed in T1 or the evidence never reaches the repo.
- Remote: `https://github.com/hufaei/ExitGhost.git`, private. `.github/workflows/deploy.yml` exists (tests, build, deploy on push to `main`). The site is not deployed. `LICENSE` (MIT) exists at the root. `.kiro/` is not ignored.
- `README.md` states hooks and MCP as facts and has no live link. `docs/kiro-log.md` says `dev-planner` has not been used and hooks have not been observed.
- `docs/demo-script.md` exists. The video, the Devpost text and the Kiro write-up do not.

## Order by value

| # | Task | Who | Effort | Skippable? |
|---|---|---|---|---|
| T1 | Commit pending work, fix `.gitignore`, merge to `main` | agent (or owner) | small | No |
| T2 | Make repo public, enable Pages, confirm deploy | owner | small | No |
| T3 | Hook and MCP evidence in a new Kiro session | owner starts, agent works | medium | Yes, with a cost |
| T4 | Check the deployed site and the demo numbers | owner | small | Partly |
| T5 | Update README and kiro-log with the live link and real evidence | agent (or owner) | small | No |
| T6 | Record and upload the demo video | owner | large | No |
| T7 | Draft Devpost text and Kiro write-up | agent drafts, owner edits | medium | No (the draft can be done by hand) |
| T8 | Submit on Devpost and verify as a logged-out visitor | owner | small | No |
| T9 | Optional blog and social post | owner | medium | Yes |

Suggested dates: T1 and T2 on 11-23 or 11-24. T3 on 11-25. T4 and T5 on 11-26. T6 on 11-27 to 11-29. T7 on 11-30. Owner edit on 12-01. T8 on 12-02.

## T1. Commit pending work, fix the evidence path, merge

- **Goal:** `main` contains the hooks, the verification doc, the MCP example and a `.gitignore` that lets the hook log be committed.
- **Who:** agent, one short session. Fallback: the owner runs the commands below.
- **Steps:**
  1. In `.gitignore`, add the line `!.kiro/hook-runs.log` after `*.log`.
  2. `git add -A` then `git commit -m "chore: hook logging, MCP example, verification guide"`.
  3. Push the branch, open a PR to `main`, merge it (owner approves the merge).
- **Acceptance:** `git check-ignore .kiro/hook-runs.log` prints nothing. `git status` is clean. `git log origin/main -1` shows the merge. The Actions run for `main` is green.
- **Effort:** small.
- **If skipped:** no deploy and no evidence file. Not skippable.

## T2. Public repo and GitHub Pages

- **Goal:** the app is live at `https://hufaei.github.io/ExitGhost/` and the repo is public with a visible license.
- **Who:** owner (needs repo admin; agents must not change visibility).
- **Steps:**
  1. Before going public, search the repo for secrets and private notes: `git grep -n -i -E "token|secret|password|api[_-]?key"` and a look at `.kiro/` and `docs/`. The `.kiro/skills/jl-*` folders will be public too; remove any you do not want shown.
  2. GitHub, Settings, General, Danger Zone, Change visibility, Public.
  3. Settings, Pages, Source: **GitHub Actions**.
  4. Actions tab, run "Deploy to GitHub Pages" (it also runs on every push to `main`).
- **Acceptance:** the URL opens the app in a logged-out browser window. The repo page shows "MIT license" in the sidebar and a `.kiro` folder in the file list. The workflow run is green.
- **Effort:** small.
- **If skipped:** the submission is invalid (a public repo with a visible license and `.kiro` is required). Not skippable.

## T3. Hook and MCP evidence

- **Goal:** replace "configured" with "observed" for the two Kiro features that are unproven today. This is what the Technological Implementation criterion rewards (depth and honesty of Kiro use).
- **Who:** owner starts the session. One agent session does the work. Follow `docs/kiro-verification.md` exactly.
- **Owner steps (about 10 minutes):**
  1. `Copy-Item docs\mcp.json.example .kiro\settings\mcp.json` (create the folder first; agents cannot write there).
  2. Open a **new** Kiro session in this workspace.
  3. Hooks: save one file under `src/sim/` and one under `src/scenes/` (open, add a space, save, then remove the space and save again).
  4. MCP: paste the prompt from section 2 of `docs/kiro-verification.md`.
- **Agent steps (same session):** append the observed result to `docs/kiro-log.md` under a new dated heading: hook-log lines, the tool calls, the answer, whether the gain exceeds the noise band. Commit `.kiro/hook-runs.log` and `.kiro/settings/mcp.json`.
- **Acceptance:** `.kiro/hook-runs.log` has at least one `test-on-sim-save` line and one `validate-scenes-on-save` line. `kiro-log.md` contains an MCP call with real tool output whose `run_scenario` number matches the browser (the log records Ballroom 85.28 s; compare like for like). If either feature does not work, record that in `kiro-log.md` and fix the matcher or config, or drop the claim.
- **Note:** `tasks.md` task 16 says to find a better Ballroom layout, while the verification doc uses the Maze. Either satisfies the idea of "an agent uses the tool"; the verification doc is the cheaper path. Tick task 16's last line only for what actually ran.
- **Effort:** medium (about one agent session).
- **If skipped:** the Devpost text and README must not say hooks fired or that an agent used MCP. They can say hooks and an MCP server are configured and tested over stdio (`kiro-log.md` records that stdio test). The write-up is weaker on Technological Implementation, but still honest.

## T4. Check the deployed site

- **Goal:** the live site behaves as the demo script and README say.
- **Who:** owner, no AI. About 20 minutes.
- **Steps (live URL, seed 1, Ballroom, 200 spirits):**
  1. DevTools, Network, hard reload and ring the bell. Only the app's own files may appear (README says no network calls).
  2. Compare the on-screen numbers with `docs/demo-script.md`: clear time about 85 s, severe jam about 26 s, crystal ball ranks wall removal first at about 45 % faster, a small wall "within the noise". Note any difference.
  3. Keyboard-only pass: ring, reset, tools, undo, compare. Then a reduced-motion pass (OS setting on).
  4. Optional: 400 spirits, Compare, 4x, watch for stutter.
- **Acceptance:** zero external requests. Demo numbers match, or the differences are written down for T5. Keyboard and reduced-motion passes find no blocker. Write the findings in a short list; do not fix anything yet.
- **Effort:** small.
- **If skipped:** steps 3 and 4 may be skipped (cost: an unseen accessibility or performance defect, hurts Design). Steps 1 and 2 must not be skipped, because the video and the "no network calls" claim depend on them.
- **Blocking defects:** if a step finds a bug that breaks the demo, stop and send it to the owner as a new task. Do not fix it inside this plan.

## T5. Update README and kiro-log

- **Goal:** the README and log say only what is proven.
- **Who:** agent, one short session. Fallback: the owner edits by hand (about 10 lines).
- **Edits:**
  - `README.md`: add the live link near the top. In "Built with Kiro", state hooks and MCP according to the T3 result. Say that 60 fps was measured on an RTX 5070 Laptop GPU and not on integrated graphics, if the frame rate is mentioned.
  - `docs/demo-script.md`: correct any number that T4 found different. Change the 2:35 line if T3 did not produce evidence (remove "hooks" or "MCP tool Kiro can call" for the part that is unproven).
  - `docs/kiro-log.md`: replace "dev-planner has not been used" with a line that `dev-planner` wrote this plan (`docs/plans/submission.md`), and add the T3 and T4 results.
  - `tasks.md`: I tick tasks 16, 18, 19 only after review of the evidence.
- **Acceptance:** `git grep -n -i "hook" README.md docs/demo-script.md` shows no claim that lacks a matching entry in `kiro-log.md`. The live link opens. `pnpm typecheck` and `pnpm build` still pass (text-only change, one run to confirm).
- **Effort:** small.
- **If skipped:** the judges see a README without a live link and possibly unproven claims. Not skippable.

## T6. Demo video

- **Goal:** a public YouTube video under 3:00 that follows `docs/demo-script.md`.
- **Who:** owner (a human recording and voice or captions).
- **Steps:**
  1. Record the **deployed** site at 1440 x 860 or larger, sound on, using the script's settings (seed 1, Ballroom, 200 spirits). Do a dry run first with a timer.
  2. The last 15 seconds show the `.kiro` folder in the repo, the spec, and (only if T3 succeeded) the MCP tool call or `hook-runs.log`.
  3. Keep the disclaimer on screen at the end.
  4. Upload to YouTube, visibility **Public**. Add the live link and repo link in the description.
- **Acceptance:** the video plays in a logged-out browser and the length is under 3:00 (aim for 2:45 to be safe). Every number spoken matches what the video shows.
- **Effort:** large (human time, no AI cost).
- **If skipped:** not allowed. A demo video is required.
- **Cost-saving cut:** if time runs short, drop the Maze segment (2:20) and the possession segment (0:40). The spec's cut order protects the core loop: jam, edit, side-by-side rerun, crystal ball.

## T7. Devpost text and Kiro write-up

- **Goal:** the project description and a Kiro usage write-up, drawn from `README.md` and `docs/kiro-log.md`.
- **Who:** an agent drafts into `docs/devpost.md` (one session), the owner edits and pastes into Devpost. Fallback: the owner pastes README sections and trims. Check the Devpost submission form for the exact fields and limits; this plan does not assume them.
- **Contents:**
  - What it does and for whom (organizers, students, safety educators). Impact: a cheap way to see where a layout jams before the party.
  - Design: every spooky element encodes data (ghosts are people, crimson is congestion, cyan is clear path, afterimage is where people walked).
  - Kiro use, by evidence (see the claims table).
  - Limits and the disclaimer ("a design sketch and a safety lesson, not a certified fire or egress analysis").
  - Links: live site, repo, video.
- **Acceptance:** every factual sentence maps to a line in `README.md`, `docs/kiro-log.md` or a command output. Test counts are re-read by running `pnpm test --run` on the day of writing. The disclaimer is present.
- **Effort:** medium.
- **If skipped:** cannot be skipped. The agent part is optional; the text is not.

## T8. Submit and check

- **Goal:** a complete entry in Costume Contest, with time to spare.
- **Who:** owner.
- **Steps:** create or open the Devpost entry, choose the Costume Contest category, paste text, add the YouTube link, the repo link and the live link. Submit by 12-02. Then open the repo, the live site and the video in a logged-out window.
- **Acceptance:** Devpost shows the entry as submitted. All three links work while logged out.
- **Effort:** small.
- **Note:** whether the entry can be edited after submitting is a Devpost rule that this plan has not verified. Check it on the Devpost page before relying on a later fix.

## T9. Optional: blog post and social post

- **Source:** `tasks.md` task 19 lists a blog post and a `#KiroweenHackathon26` post as optional, for bonus prizes. Their rules are not in the repo; this plan does not describe them.
- **Who:** owner. Agent drafting is possible but not recommended with a tight budget.
- **Effort:** medium.
- **If skipped:** only the bonus prizes are lost. Do it last, only if T1 to T8 are done.

## Claims table for the Devpost text

| Claim | Evidence today | May be written? |
|---|---|---|
| Built spec-first: requirements, design, tasks | `.kiro/specs/exitghost-mvp/` | Yes |
| Steering files shape the code (determinism, no `Math.exp`, tone) | `.kiro/steering/`, `kiro-log.md` (the `Math.exp` finding) | Yes |
| A clean-context review of the spec found 2 blockers and 11 major issues | `kiro-log.md`, first entry | Yes |
| `reviewer` found a blocker in the app layer and later bugs in the Session extraction | `kiro-log.md` | Yes |
| `test-writer` wrote 100+ Session tests and found two real bugs | `kiro-log.md` | Yes |
| Property-based tests for the 11 correctness properties | `test/`, design.md | Yes. Re-run `pnpm test --run` for the count on the day. |
| `dev-planner` planned the submission | This file. The log entry comes in T5. | Only after T5 |
| Hooks run tests on save | Configured. Never observed. | **No, until T3 shows lines in `.kiro/hook-runs.log`** |
| An agent called the MCP tools and the result equals the browser's | Stdio test only, no agent run | **No, until T3 is recorded in `kiro-log.md`** |
| 60 fps in a two-run 400-spirit 4x comparison | Measured on an RTX 5070 Laptop GPU only | Yes, with that qualifier. Do not claim it for integrated graphics. |
| Passes accessibility checks | axe-core: 0 violations in editing and running states, per the log | Yes, scoped to those states |
| "Safe" or "certified" egress | Never | **Never** |

## If time or budget runs out

Keep in this order: T1, T2, T6, T7, T8 (the minimum valid entry), then T5, T4, T3, then T9.

- Dropping T3 costs the strongest Kiro evidence. The entry stays honest if the text says "configured and tested", not "used".
- Dropping T4 steps 3 and 4 costs an unseen defect. Dropping steps 1 and 2 is not recommended.
- Dropping T9 costs only bonus prizes.

## Definition of done (from the spec)

- `pnpm typecheck`, `pnpm test --run`, `pnpm test:accept` and `pnpm build` pass on `main`.
- The demo script runs end to end on the deployed site (T4).
- The Devpost entry is submitted and its three links open while logged out (T8).
