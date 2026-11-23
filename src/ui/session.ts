// The state machine behind the app: modes, edits, undo, comparison, possession and the crystal
// ball's bookkeeping. It knows nothing about the page, sound, canvas or workers, so it can be
// tested directly. The view in app.ts reads these fields and calls these methods.
import { buildFlowField, unreachableCrowdCells, type FlowField } from '../sim/flowField';
import { err, ok, type Layout, type Result } from '../sim/grid';
import { applyEdits, drawCells, emptyEdits, eraseCell, sameEdits, setExitWidth, type Edits } from '../sim/layout';
import type { RunReport } from '../sim/metrics';
import type { Evaluated } from '../sim/oracle';
import { ALLOWED_GHOST_COUNTS, DT_S } from '../sim/params';
import { createRun, type Run } from '../sim/run';
import type { Scene } from '../sim/scene';
import type { ShareState } from '../sim/share';

export type Mode = 'editing' | 'running' | 'paused' | 'finished';

export interface OracleOutcome {
  baseline: RunReport;
  ranked: Evaluated[];
}

const NOT_EDITING = 'Reset to the blueprint to change the venue.';
const DRAG_OPEN = 'Finish the drag first.';
const SPEEDS = [1, 2, 4, 8];

export class Session {
  scene: Scene;
  edits: Edits = emptyEdits();
  pinned: Edits | null = null;
  compare = false;
  n: number;
  seed = 1;
  mode: Mode = 'editing';
  speed = 1; // read-only for callers: use setSpeed

  layout: Layout;
  field: FlowField;
  unreachable: number[] = [];
  startError = '';
  preview: Run | null = null;
  after: Run | null = null;
  before: Run | null = null;
  possessed: number | null = null;
  afterimageOn = false;

  /** Set when edits had to be discarded. The view shows it, then clears it. */
  notice = '';

  /** Bumped whenever the crystal ball's answer would no longer match the venue. */
  oracleToken = 0;
  oracleResults: (OracleOutcome & { forEdits: Edits }) | null = null;
  onOracleInvalidated: (() => void) | null = null;

  private undoStack: Edits[] = [];
  private gesture: Edits | null = null;
  private pendingOracle: Edits | null = null;
  private accum = 0;

  constructor(
    readonly scenes: Scene[],
    first: Scene = scenes[0]!,
  ) {
    this.scene = first;
    this.n = first.defaultGhosts;
    this.layout = first.layout;
    this.field = buildFlowField(this.layout);
    this.refresh();
  }

  /** Why a change to the venue is refused right now, or null if it is allowed. */
  private blocked(): string | null {
    if (this.mode !== 'editing') return NOT_EDITING;
    if (this.gesture) return DRAG_OPEN;
    return null;
  }

  get canUndo(): boolean {
    return this.mode === 'editing' && !this.gesture && this.undoStack.length > 0;
  }

  /* ---------- derived state ---------- */

  /** Rebuilds the layout, the reachability check and the preview crowd from the current edits. */
  refresh(): void {
    let l = applyEdits(this.scene, this.edits);
    if (!l.ok) {
      this.notice = 'Those walls do not fit this venue, so they were cleared.';
      this.edits = emptyEdits();
      l = applyEdits(this.scene, this.edits);
    }
    if (!l.ok) throw new Error(l.error);
    this.invalidateOracle();
    this.layout = l.value;
    this.field = buildFlowField(this.layout);
    this.unreachable = unreachableCrowdCells(this.field, this.scene.crowd);
    const p = createRun(this.scene, this.layout, this.n, this.seed, { preview: true });
    this.preview = p.ok ? p.value : null;
    this.startError = !p.ok
      ? p.error
      : this.unreachable.length > 0
        ? `${this.unreachable.length} crowd cells cannot reach an exit. Open a path before ringing the bell.`
        : '';
  }

  share(): ShareState {
    return { scene: this.scene.id, n: this.n, seed: this.seed, edits: this.edits };
  }

  /* ---------- venue settings (editing only) ---------- */

  loadScene(scene: Scene): Result<true> {
    const b = this.blocked();
    if (b) return err(b);
    this.scene = scene;
    this.edits = emptyEdits();
    this.undoStack = [];
    this.pinned = null;
    this.compare = false;
    this.gesture = null;
    this.n = scene.defaultGhosts;
    this.refresh();
    return ok(true);
  }

  setCount(n: number): Result<true> {
    const b = this.blocked();
    if (b) return err(b);
    if (!ALLOWED_GHOST_COUNTS.some((c) => c === n)) return err(`Choose ${ALLOWED_GHOST_COUNTS.join(', ')} spirits.`);
    this.n = n;
    this.refresh();
    return ok(true);
  }

  setSeed(seed: number): Result<true> {
    const b = this.blocked();
    if (b) return err(b);
    if (!Number.isInteger(seed) || seed < 0 || seed > 4294967295) return err('The seed must be a whole number from 0 to 4294967295.');
    this.seed = seed;
    this.refresh();
    return ok(true);
  }

  /** Applies a decoded share link. Meant for start-up. */
  restore(s: ShareState): Result<true> {
    const scene = this.scenes.find((x) => x.id === s.scene);
    if (!scene) return err('Unknown venue');
    const b = this.blocked();
    if (b) return err(b);
    if (!ALLOWED_GHOST_COUNTS.some((c) => c === s.n)) return err(`Choose ${ALLOWED_GHOST_COUNTS.join(', ')} spirits.`);
    if (!Number.isInteger(s.seed) || s.seed < 0 || s.seed > 4294967295) return err('The seed must be a whole number from 0 to 4294967295.');
    this.scene = scene;
    this.edits = s.edits;
    this.n = s.n;
    this.seed = s.seed;
    this.undoStack = [];
    this.pinned = null;
    this.compare = false;
    this.gesture = null;
    this.refresh();
    return ok(true);
  }

  /* ---------- editing ---------- */

  /** Draws walls on the cells. Returns whether anything changed, or why it was refused. */
  draw(cells: number[]): Result<boolean> {
    const b = this.blocked();
    if (b) return err(b);
    if (cells.length === 0) return ok(false);
    const r = drawCells(this.scene, this.edits, cells);
    if (!r.ok) return r;
    return ok(this.commit(r.value));
  }

  /** Erases walls on the cells in one undo step. Refused cells report the last reason. */
  erase(cells: number[]): Result<boolean> {
    const b = this.blocked();
    if (b) return err(b);
    let cur = this.edits;
    let refused = '';
    for (const c of cells) {
      const r = eraseCell(this.scene, cur, c);
      if (r.ok) cur = r.value;
      else refused = r.error;
    }
    const changed = this.commit(cur);
    return refused && !changed ? err(refused) : ok(changed);
  }

  setExitWidth(exitId: string, width: number): Result<true> {
    const b = this.blocked();
    if (b) return err(b);
    const r = setExitWidth(this.scene, this.edits, exitId, width);
    if (!r.ok) return r;
    this.commit(r.value);
    return ok(true);
  }

  canSetExitWidth(exitId: string, width: number): boolean {
    return this.blocked() === null && setExitWidth(this.scene, this.edits, exitId, width).ok;
  }

  /** Records one undo step and rebuilds, if the edits really changed. */
  private commit(next: Edits): boolean {
    if (sameEdits(next, this.edits)) return false;
    this.undoStack.push(this.edits);
    this.edits = next;
    this.refresh();
    return true;
  }

  /**
   * A drag that erases many cells is one undo step. During it only the layout is kept up to
   * date; the preview, flow field and crystal ball are rebuilt once when the gesture ends.
   */
  beginGesture(): void {
    // A second pointer-down during a drag must not move the starting point of the first.
    if (this.mode === 'editing' && !this.gesture) this.gesture = this.edits;
  }

  eraseDuring(cells: number[]): { changed: boolean; refused: string } {
    if (this.mode !== 'editing') return { changed: false, refused: NOT_EDITING };
    if (!this.gesture) return { changed: false, refused: '' };
    let changed = false;
    let refused = '';
    for (const c of cells) {
      const r = eraseCell(this.scene, this.edits, c);
      if (!r.ok) refused = r.error;
      else if (!sameEdits(r.value, this.edits)) {
        this.edits = r.value;
        changed = true;
      }
    }
    if (changed) {
      const l = applyEdits(this.scene, this.edits);
      if (l.ok) this.layout = l.value;
      this.invalidateOracle(); // an answer for the old venue must not be applied
    }
    return { changed, refused };
  }

  endGesture(cancelled: boolean): void {
    const start = this.gesture;
    this.gesture = null;
    if (this.mode !== 'editing' || !start) return;
    if (cancelled) this.edits = start;
    else if (!sameEdits(start, this.edits)) this.undoStack.push(start);
    this.refresh();
  }

  get inGesture(): boolean {
    return this.gesture !== null;
  }

  undo(): boolean {
    if (this.blocked() !== null) return false;
    const prev = this.undoStack.pop();
    if (!prev) return false;
    this.edits = prev;
    this.refresh();
    return true;
  }

  /* ---------- before and after ---------- */

  /** Makes the current layout the Before of the next comparison. */
  pin(): Result<true> {
    const b = this.blocked();
    if (b) return err(b);
    if (this.startError) return err(this.startError);
    this.pinned = this.edits;
    this.compare = true;
    return ok(true);
  }

  setCompare(on: boolean): void {
    if (this.mode === 'editing') this.compare = on;
  }

  /* ---------- the run ---------- */

  setSpeed(v: number): boolean {
    if (!SPEEDS.includes(v)) return false;
    this.speed = v;
    return true;
  }

  /** Starts the rehearsal. The value is a warning to show, or an empty string. */
  ring(): Result<string> {
    if (this.mode !== 'editing') return err('The bell already rang.');
    this.endGesture(false); // a drag in progress is committed as one undo step, never left half-applied
    if (!this.preview || this.unreachable.length > 0) return err(this.startError || 'The venue is not ready.');
    this.invalidateOracle();
    const a = createRun(this.scene, this.layout, this.n, this.seed, { afterimage: true });
    if (!a.ok) return a;
    let b: Run | null = null;
    let warning = '';
    if (this.compare) {
      const bl = applyEdits(this.scene, this.pinned ?? emptyEdits());
      const r = bl.ok ? createRun(this.scene, bl.value, this.n, this.seed, { afterimage: true }) : bl;
      if (r.ok) b = r.value;
      else warning = 'The Before layout could not start, so only After will run.';
    }
    this.after = a.value;
    this.before = b;
    this.possessed = null;
    this.afterimageOn = false;
    this.accum = 0;
    this.mode = 'running';
    return ok(warning);
  }

  togglePause(): void {
    if (this.mode === 'running') this.mode = 'paused';
    else if (this.mode === 'paused') this.mode = 'running';
  }

  reset(): void {
    this.after = null;
    this.before = null;
    this.possessed = null;
    this.afterimageOn = false;
    this.mode = 'editing';
    this.accum = 0;
  }

  /**
   * Moves the simulation forward by real elapsed seconds at the chosen speed. A slow frame
   * or a hidden tab never makes it catch up more than twice real time. Returns true on the
   * call that finishes the run.
   */
  advance(realSeconds: number): boolean {
    if (this.mode !== 'running' || !(realSeconds > 0)) return false;
    this.accum += Math.min(0.1, realSeconds) * this.speed;
    let steps = Math.floor(this.accum / DT_S);
    this.accum -= steps * DT_S;
    const cap = Math.ceil((2 * this.speed) / 60 / DT_S);
    if (steps > cap) steps = cap;
    if (steps > 0) {
      this.after?.advance(steps);
      this.before?.advance(steps);
    }
    const settled = (this.after?.finished() ?? true) && (this.before?.finished() ?? true);
    if (settled) this.mode = 'finished';
    return settled;
  }

  possess(index: number | null): void {
    const n = this.after?.state.n ?? 0;
    this.possessed = index !== null && Number.isInteger(index) && index >= 0 && index < n ? index : null;
  }

  setAfterimage(on: boolean): void {
    this.afterimageOn = this.mode === 'finished' && on;
  }

  /* ---------- the crystal ball ---------- */

  /** Marks the start of a consultation. The token must be handed back with the answer. */
  beginOracle(): Result<{ token: number; edits: Edits }> {
    if (this.mode !== 'editing') return err('Reset to the blueprint to consult the crystal ball.');
    if (this.gesture) return err(DRAG_OPEN);
    if (!this.preview || this.unreachable.length > 0) return err(this.startError || 'The venue is not ready.');
    this.invalidateOracle();
    this.pendingOracle = this.edits;
    return ok({ token: this.oracleToken, edits: this.edits });
  }

  /** Stores an answer if the venue has not changed since the question. Returns whether it was kept. */
  acceptOracle(token: number, outcome: OracleOutcome): boolean {
    if (token !== this.oracleToken || !this.pendingOracle) return false;
    this.oracleResults = { ...outcome, forEdits: this.pendingOracle };
    return true;
  }

  /** Applies the idea at `index` of the ranked list. The layout it replaces becomes Before. */
  applyCandidate(index: number): Result<true> {
    const b = this.blocked();
    if (b) return err(b);
    const res = this.oracleResults;
    const c = res?.ranked[index];
    if (!res || !c) return err('There is no such idea.');
    if (!sameEdits(res.forEdits, this.edits)) return err('The venue changed since the crystal ball looked. Consult it again.');
    this.pinned = this.edits;
    this.compare = true;
    this.commit(c.candidate.edits);
    return ok(true);
  }

  invalidateOracle(): void {
    this.oracleToken++;
    this.oracleResults = null;
    this.pendingOracle = null;
    this.onOracleInvalidated?.();
  }
}
