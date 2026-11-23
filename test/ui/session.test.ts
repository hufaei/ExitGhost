import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { SCENES } from '../../src/scenes';
import { FLOOR, WALL, type Result } from '../../src/sim/grid';
import { applyEdits, emptyEdits, sameEdits, type Edits } from '../../src/sim/layout';
import type { RunReport } from '../../src/sim/metrics';
import type { Evaluated } from '../../src/sim/oracle';
import { TIMEOUT_STEPS } from '../../src/sim/params';
import { Session, type OracleOutcome } from '../../src/ui/session';

const BALLROOM = SCENES.find((s) => s.id === 'ballroom')!;
const MAZE = SCENES.find((s) => s.id === 'maze')!;
const W = BALLROOM.w;
const H = BALLROOM.h;
const at = (x: number, y: number): number => y * W + x;

const FOYER = at(55, 10); // open floor
const FOYER2 = at(58, 12);
const PARTITION = at(47, 5); // erasable
const PARTITIONS = [at(47, 5), at(47, 6), at(47, 7)];
const STRUCTURAL = at(16, 3);
const CROWD = at(5, 15);
const EXIT = at(63, 20);
// The doorway into the foyer is 2 cells tall, and a gap one cell wide is too narrow for ghosts,
// so either cell alone already cuts the crowd off from the exit. Drawing both is unambiguous.
const SEAL = [at(47, 20), at(47, 21)];

const fresh = (): Session => new Session(SCENES);

function must<T>(r: Result<T>): T {
  if (!r.ok) throw new Error(`expected ok, got: ${r.error}`);
  return r.value;
}
const refused = (r: Result<unknown>): void => expect(r.ok).toBe(false);

const copy = (e: Edits): Edits => structuredClone(e);
const kindAt = (s: Session, cell: number): number => s.layout.kind[cell]!;

/** What the screen shows must be what the edits describe. */
function expectLayoutMatchesEdits(s: Session): void {
  const l = applyEdits(s.scene, s.edits);
  expect(l.ok).toBe(true);
  if (!l.ok) return;
  // A loop and one assertion: this runs after every operation of the property test below.
  const differs = (a: ArrayLike<number>, b: ArrayLike<number>): boolean => a.length !== b.length || Array.prototype.some.call(a, (v: number, i: number) => v !== b[i]);
  expect(differs(s.layout.kind, l.value.kind) || differs(s.layout.exitOf, l.value.exitOf)).toBe(false);
}

/** A running session with one undo step already recorded. */
function running(): Session {
  const s = fresh();
  must(s.draw([FOYER]));
  must(s.ring());
  return s;
}

/** Everything a refused call must leave alone. */
function snap(s: Session) {
  return {
    mode: s.mode,
    drag: s.inGesture,
    scene: s.scene.id,
    n: s.n,
    seed: s.seed,
    speed: s.speed,
    edits: JSON.stringify(s.edits),
    pinned: JSON.stringify(s.pinned),
    compare: s.compare,
    canUndo: s.canUndo,
    layout: s.layout,
    previewN: s.preview?.state.n,
    previewX: s.preview ? Array.from(s.preview.state.x) : null,
    afterStep: s.after?.state.step ?? null,
    hasBefore: s.before !== null,
  };
}

const report = (): RunReport => ({ n: 200, step: 100, clearStep: 100, remaining: 0, peakDensity: 1, severeSteps: 0, exitUsage: [200] });
const widenedEdits: Edits = { added: [], removed: PARTITIONS, exitWidths: {} };
const outcome = (edits: Edits = widenedEdits): OracleOutcome => {
  const ev: Evaluated = { candidate: { label: 'open the partition', edits }, report: report() };
  return { baseline: report(), ranked: [ev] };
};

/** Every call that would change the venue. Each uses valid arguments, so only a guard can refuse it. */
function mutations(s: Session): Record<string, () => Result<unknown> | boolean> {
  return {
    draw: () => s.draw([FOYER2]),
    erase: () => s.erase([PARTITION]),
    setExitWidth: () => s.setExitWidth('A', 4),
    setCount: () => s.setCount(300),
    setSeed: () => s.setSeed(9),
    loadScene: () => s.loadScene(MAZE),
    pin: () => s.pin(),
    restore: () => s.restore({ scene: 'maze', n: 400, seed: 5, edits: emptyEdits() }),
    beginOracle: () => s.beginOracle(),
    applyCandidate: () => s.applyCandidate(0),
    undo: () => s.undo(),
  };
}

/** Plants an answer that applyCandidate would apply if only the guard were missing, then tries every mutation. */
function expectAllMutationsRefused(s: Session): void {
  s.oracleResults = { ...outcome(), forEdits: copy(s.edits) };
  const before = snap(s);
  for (const [name, call] of Object.entries(mutations(s))) {
    const r = call();
    if (typeof r === 'boolean') expect(r, name).toBe(false);
    else expect(r.ok, name).toBe(false);
  }
  expect(s.canUndo).toBe(false);
  expect(s.canSetExitWidth('A', 4)).toBe(false);
  expect(snap(s)).toEqual(before);
}

/** The same, outside editing: also covers the drag and compare controls. */
function expectEverythingRefused(s: Session): void {
  expectAllMutationsRefused(s);
  const before = snap(s);
  s.beginGesture();
  expect(s.inGesture).toBe(false);
  const r = s.eraseDuring([PARTITION]);
  expect(r.changed).toBe(false);
  expect(r.refused).not.toBe(''); // refused, as opposed to "no drag is open"
  s.setCompare(!s.compare);
  expect(snap(s)).toEqual(before);
}

describe('Session: mode guards', () => {
  it.each(['running', 'paused'] as const)('refuses every venue change while %s', (mode) => {
    const s = running();
    if (mode === 'paused') s.togglePause();
    expect(s.mode).toBe(mode);
    expectEverythingRefused(s);
  });

  it('setCompare is ignored outside editing, whichever way it is switched', () => {
    const s = fresh();
    must(s.pin()); // compare on
    must(s.ring());
    s.setCompare(false);
    expect(s.compare).toBe(true);
    s.reset();
    s.setCompare(false);
    expect(s.compare).toBe(false);
    s.setCompare(true);
    expect(s.compare).toBe(true);
    must(s.ring());
    s.setCompare(false);
    expect(s.compare).toBe(true);
  });

  it('lets the venue change again once reset', () => {
    const s = running();
    s.reset();
    expect(s.draw([FOYER2]).ok).toBe(true);
    expect(s.undo()).toBe(true);
  });

  it('rings once, pauses only a running rehearsal, and ignores pause while editing', () => {
    const s = fresh();
    s.togglePause();
    expect(s.mode).toBe('editing');
    must(s.ring());
    refused(s.ring());
    expect(s.mode).toBe('running');
    s.togglePause();
    expect(s.mode).toBe('paused');
    s.togglePause();
    expect(s.mode).toBe('running');
  });
});

describe('Session: edits and undo', () => {
  it('undo restores the previous edits exactly, one step at a time', () => {
    const s = fresh();
    expect(s.canUndo).toBe(false);
    const e0 = copy(s.edits);
    must(s.draw([FOYER]));
    const e1 = copy(s.edits);
    must(s.draw([FOYER2]));
    expect(s.canUndo).toBe(true);
    expect(kindAt(s, FOYER2)).toBe(WALL);

    expect(s.undo()).toBe(true);
    expect(s.edits).toEqual(e1);
    expect(kindAt(s, FOYER2)).toBe(FLOOR);
    expect(kindAt(s, FOYER)).toBe(WALL);

    expect(s.undo()).toBe(true);
    expect(s.edits).toEqual(e0);
    expect(kindAt(s, FOYER)).toBe(FLOOR);
    expect(s.canUndo).toBe(false);
    expect(s.undo()).toBe(false);
  });

  it('a multi-cell draw, a multi-cell erase and an exit-width change are each one undo step', () => {
    const s = fresh();
    const e0 = copy(s.edits);
    must(s.draw([FOYER, FOYER2, at(59, 12)]));
    expect(s.undo()).toBe(true);
    expect(s.edits).toEqual(e0);
    expect(s.canUndo).toBe(false);

    must(s.erase(PARTITIONS));
    expect(PARTITIONS.every((c) => kindAt(s, c) === FLOOR)).toBe(true);
    expect(s.undo()).toBe(true);
    expect(s.edits).toEqual(e0);
    expect(PARTITIONS.every((c) => kindAt(s, c) === WALL)).toBe(true);
    expect(s.canUndo).toBe(false);

    must(s.setExitWidth('A', 4));
    expect(s.edits.exitWidths).toEqual({ A: 4 });
    expect(s.undo()).toBe(true);
    expect(s.edits).toEqual(e0);
  });

  it('an erase that mixes refused and accepted cells keeps the accepted ones as one undo step', () => {
    const s = fresh();
    must(s.draw([FOYER])); // earlier history
    const e0 = copy(s.edits);
    const r = must(s.erase([STRUCTURAL, PARTITIONS[0]!, FOYER2, PARTITIONS[1]!, -1]));
    expect(r).toBe(true);
    expect(s.edits.removed).toEqual([PARTITIONS[0], PARTITIONS[1]]);
    expect(s.edits.added).toEqual([FOYER]);
    expect(kindAt(s, STRUCTURAL)).toBe(WALL);
    expect(kindAt(s, PARTITIONS[0]!)).toBe(FLOOR);
    expectLayoutMatchesEdits(s);

    expect(s.undo()).toBe(true);
    expect(s.edits).toEqual(e0);
    expect(s.undo()).toBe(true);
    expect(s.edits).toEqual(emptyEdits());
    expect(s.canUndo).toBe(false);
  });

  it('canSetExitWidth is true only for widths the exit allows, and false for an unknown exit', () => {
    const s = fresh();
    const cases: [string, number, boolean][] = [
      ['A', 4, true],
      ['A', 3, true], // the current width: nothing to change, nothing wrong
      ['A', 1, false],
      ['A', 9, false],
      ['Z', 4, false],
    ];
    for (const [id, width, expected] of cases) expect(s.canSetExitWidth(id, width), `${id} ${width}`).toBe(expected);
  });
  // Each of these must leave the edits alone and record no undo step.
  it.each([
    ['drawing on a structural wall', (s: Session) => s.draw([STRUCTURAL]), true],
    ['drawing nothing', (s: Session) => s.draw([]), true],
    ['erasing open floor', (s: Session) => s.erase([FOYER]), true],
    ['setting an exit to its current width', (s: Session) => s.setExitWidth('A', 3), true],
    ['drawing in the crowd zone', (s: Session) => s.draw([CROWD]), false],
    ['drawing on an exit cell', (s: Session) => s.draw([EXIT]), false],
    ['drawing outside the map', (s: Session) => s.draw([-1]), false],
    ['drawing where one of several cells is illegal', (s: Session) => s.draw([FOYER, CROWD]), false],
    ['erasing a structural wall', (s: Session) => s.erase([STRUCTURAL]), false],
    ['an exit narrower than allowed', (s: Session) => s.setExitWidth('A', 1), false],
    ['an exit wider than allowed', (s: Session) => s.setExitWidth('A', 9), false],
    ['an unknown exit', (s: Session) => s.setExitWidth('Z', 4), false],
  ] as const)('%s changes nothing and pushes no undo step', (_name, act, accepted) => {
    const s = fresh();
    const before = snap(s);
    expect(act(s).ok).toBe(accepted);
    expect(s.canUndo).toBe(false);
    expect(snap(s)).toEqual(before);
  });

  it('a refused draw keeps earlier undo history intact', () => {
    const s = fresh();
    must(s.draw([FOYER]));
    const e1 = copy(s.edits);
    refused(s.draw([CROWD]));
    expect(s.edits).toEqual(e1);
    expect(s.undo()).toBe(true);
    expect(s.edits).toEqual(emptyEdits());
  });
});

describe('Session: gestures', () => {
  it('a committed drag is one undo step, and the layout follows the pointer while it runs', () => {
    const s = fresh();
    must(s.draw([FOYER])); // history that must survive
    const e0 = copy(s.edits);
    const field = s.field;

    s.beginGesture();
    expect(s.inGesture).toBe(true);
    for (const c of PARTITIONS) {
      expect(s.eraseDuring([c]).changed).toBe(true);
      expect(kindAt(s, c)).toBe(FLOOR); // the picture follows the drag at once
      expectLayoutMatchesEdits(s);
    }
    // The one implementation-level promise: the expensive rebuild waits for the end of the drag.
    expect(s.field).toBe(field);

    s.endGesture(false);
    expect(s.inGesture).toBe(false);
    expect(s.edits.removed).toEqual(PARTITIONS);
    expectLayoutMatchesEdits(s);

    expect(s.undo()).toBe(true);
    expect(s.edits).toEqual(e0);
    expect(PARTITIONS.every((c) => kindAt(s, c) === WALL)).toBe(true);
    expect(s.undo()).toBe(true); // the earlier draw is its own step
    expect(s.edits).toEqual(emptyEdits());
    expect(s.canUndo).toBe(false);
  });

  it('after a drag, reachability, the start check and the preview crowd describe the final layout', () => {
    const s = fresh();
    must(s.draw(SEAL));
    expect(s.unreachable.length).toBeGreaterThan(0);
    expect(s.startError).not.toBe('');

    s.beginGesture();
    expect(s.eraseDuring(SEAL).changed).toBe(true);
    s.endGesture(false);

    expect(s.unreachable).toEqual([]);
    expect(s.startError).toBe('');
    // The same venue loaded in one go, with no drag, must give the same picture.
    const ref = fresh();
    must(ref.restore({ scene: 'ballroom', n: s.n, seed: s.seed, edits: s.edits }));
    expect(s.unreachable).toEqual(ref.unreachable);
    expect(s.layout).toEqual(ref.layout);
    expect(Array.from(s.preview!.state.x)).toEqual(Array.from(ref.preview!.state.x));
    expect(Array.from(s.preview!.state.y)).toEqual(Array.from(ref.preview!.state.y));
    must(s.ring()); // and the bell works again
  });

  it('a cancelled drag restores the edits, the walls and the "cannot start" state from before it', () => {
    const s = fresh();
    must(s.draw(SEAL));
    const e0 = copy(s.edits);
    const blocked = s.unreachable.length;
    expect(blocked).toBeGreaterThan(0);

    s.beginGesture();
    expect(s.eraseDuring(SEAL).changed).toBe(true);
    s.endGesture(true);

    expect(s.edits).toEqual(e0);
    expect(SEAL.every((c) => kindAt(s, c) === WALL)).toBe(true);
    expect(s.unreachable).toHaveLength(blocked);
    refused(s.ring());
    expect(s.undo()).toBe(true); // only the draw before the drag
    expect(s.edits).toEqual(emptyEdits());
    expect(s.canUndo).toBe(false);
  });

  it('a drag that changes nothing leaves no undo step, and refused cells are reported', () => {
    const s = fresh();
    s.beginGesture();
    expect(s.eraseDuring([FOYER])).toEqual({ changed: false, refused: '' });
    const r = s.eraseDuring([STRUCTURAL]);
    expect(r.changed).toBe(false);
    expect(r.refused).not.toBe('');
    s.endGesture(false);
    expect(s.canUndo).toBe(false);
    expect(s.edits).toEqual(emptyEdits());
  });

  it('eraseDuring with no drag open is a no-op that reports no refusal, even for a cell it would refuse', () => {
    const s = fresh();
    const before = snap(s);
    expect(s.eraseDuring([PARTITION])).toEqual({ changed: false, refused: '' });
    expect(s.eraseDuring([STRUCTURAL])).toEqual({ changed: false, refused: '' });
    s.endGesture(false); // a stray pointer-up
    expect(snap(s)).toEqual(before);
    expect(kindAt(s, PARTITION)).toBe(WALL);
  });

  it('an answer from the crystal ball is dropped as soon as a drag changes the venue', () => {
    const s = fresh();
    const pending = must(s.beginOracle());
    s.beginGesture();
    s.eraseDuring([PARTITION]);
    expect(s.acceptOracle(pending.token, outcome())).toBe(false);

    s.endGesture(true);
    const shown = must(s.beginOracle());
    expect(s.acceptOracle(shown.token, outcome())).toBe(true);
    s.beginGesture();
    s.eraseDuring([PARTITION]);
    expect(s.oracleResults).toBeNull();
    refused(s.applyCandidate(0));
  });

  it('while a drag is open every venue change is refused, and the drag still ends as one undo step', () => {
    const s = fresh();
    must(s.draw([FOYER])); // earlier history
    const e0 = copy(s.edits);
    s.beginGesture();
    expect(s.eraseDuring(PARTITIONS).changed).toBe(true);
    const midDrag = copy(s.edits);
    expect(s.canUndo).toBe(false);

    expectAllMutationsRefused(s);

    expect(s.edits).toEqual(midDrag);
    expect(s.inGesture).toBe(true);
    expectLayoutMatchesEdits(s);
    s.endGesture(false);

    expect(s.canUndo).toBe(true);
    expect(s.undo()).toBe(true);
    expect(s.edits).toEqual(e0); // one step back to before the drag, not into the middle of it
    expect(PARTITIONS.every((c) => kindAt(s, c) === WALL)).toBe(true);
    expect(s.undo()).toBe(true);
    expect(s.edits).toEqual(emptyEdits());
    expect(s.canUndo).toBe(false);
  });

  it('ringing in the middle of a drag keeps the partial erase as exactly one undo step', () => {
    const s = fresh();
    must(s.draw([FOYER])); // earlier history
    const e0 = copy(s.edits);
    s.beginGesture();
    expect(s.eraseDuring([PARTITION]).changed).toBe(true);
    const kept = copy(s.edits);

    must(s.ring());
    expect(s.inGesture).toBe(false);
    expect(s.mode).toBe('running');
    expect(s.edits).toEqual(kept);
    expect(s.edits.removed).toEqual([PARTITION]);
    expectLayoutMatchesEdits(s);
    expect(s.after!.layout.kind[PARTITION]).toBe(FLOOR); // the rehearsal runs the venue that was on screen

    s.endGesture(false); // the late pointer-up must be harmless
    expect(s.mode).toBe('running');
    expect(s.edits).toEqual(kept);

    s.reset();
    expect(s.edits).toEqual(kept);
    expectLayoutMatchesEdits(s);
    expect(s.canUndo).toBe(true);
    expect(s.undo()).toBe(true);
    expect(s.edits).toEqual(e0); // exactly one step: the whole drag
    expect(kindAt(s, PARTITION)).toBe(WALL);
    expectLayoutMatchesEdits(s);
    expect(s.undo()).toBe(true);
    expect(s.edits).toEqual(emptyEdits());
    expect(s.canUndo).toBe(false);
  });

  // A second pointer-down (another finger, another button) can arrive before the first pointer-up.
  // The drag is still one drag: whichever way it ends, it must go back to where the first one began.
  it.each([
    ['committed', false],
    ['cancelled', true],
  ])('beginGesture while a drag is open does not move its starting point (%s)', (_name, cancelled) => {
    const s = fresh();
    must(s.draw([FOYER]));
    const e0 = copy(s.edits);
    s.beginGesture();
    s.eraseDuring([PARTITIONS[0]!]);
    s.beginGesture();
    s.eraseDuring([PARTITIONS[1]!]);
    s.endGesture(cancelled);

    if (cancelled) {
      expect(s.edits).toEqual(e0);
    } else {
      expect(s.edits.removed).toEqual([PARTITIONS[0], PARTITIONS[1]]);
      expect(s.undo()).toBe(true);
      expect(s.edits).toEqual(e0);
    }
    expect(PARTITIONS.slice(0, 2).every((c) => kindAt(s, c) === WALL)).toBe(true);
    expectLayoutMatchesEdits(s);
  });

  it('ringing in a drag that has changed nothing leaves no undo step', () => {
    const s = fresh();
    s.beginGesture();
    s.eraseDuring([FOYER]);
    must(s.ring());
    s.reset();
    expect(s.canUndo).toBe(false);
  });
});

describe('Session: ring', () => {
  it('refuses when the crowd is cut off from every exit, and says how many cells', () => {
    const s = fresh();
    expect(s.startError).toBe('');
    must(s.draw(SEAL));
    expect(s.unreachable.length).toBeGreaterThan(0);
    const r = s.ring();
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toContain(String(s.unreachable.length));
    expect(s.mode).toBe('editing');
    expect(s.after).toBeNull();
    // Beginning the crystal ball needs a startable venue for the same reason.
    refused(s.beginOracle());
    // Undoing the seal makes the same session startable again.
    expect(s.undo()).toBe(true);
    expect(s.startError).toBe('');
    must(s.ring());
    expect(s.mode).toBe('running');
  });

  it('starts one run, with possession and afterimage cleared, when not comparing', () => {
    const s = fresh();
    const r = must(s.ring());
    expect(r).toBe('');
    expect(s.before).toBeNull();
    expect(s.after).not.toBeNull();
    expect(s.after!.state.step).toBe(0);
    expect(s.possessed).toBeNull();
  });

  it('with compare on, Before is a different layout but the same spirits as After', () => {
    const s = fresh();
    must(s.pin()); // pin the original venue as Before
    expect(s.compare).toBe(true);
    must(s.erase([PARTITION])); // After differs from Before
    expect(must(s.ring())).toBe('');
    const { before, after } = s;
    expect(before).not.toBeNull();
    expect(after).not.toBeNull();
    expect(before!.layout.kind[PARTITION]).toBe(WALL);
    expect(after!.layout.kind[PARTITION]).toBe(FLOOR);
    expect(Array.from(before!.state.x)).toEqual(Array.from(after!.state.x));
    expect(Array.from(before!.state.y)).toEqual(Array.from(after!.state.y));
    expect(Array.from(before!.state.v0)).toEqual(Array.from(after!.state.v0));
    expect(before!.state.n).toBe(s.n);
  });

  it('with compare on and a Before that cannot start, After still runs and a warning comes back', () => {
    const s = fresh();
    const sealed = fresh();
    must(sealed.draw(SEAL));
    expect(sealed.startError).not.toBe(''); // the Before really is unstartable
    // pin() refuses unstartable venues, so this state only arises from outside; ring() must cope.
    s.pinned = copy(sealed.edits);
    s.compare = true;
    const w = must(s.ring());
    expect(w).not.toBe('');
    expect(s.mode).toBe('running');
    expect(s.after).not.toBeNull();
    expect(s.before).toBeNull();
  });

  it('pin refuses an unstartable venue and leaves compare off', () => {
    const s = fresh();
    must(s.draw(SEAL));
    refused(s.pin());
    expect(s.pinned).toBeNull();
    expect(s.compare).toBe(false);
  });
});

describe('Session: speed and advance', () => {
  it('setSpeed accepts exactly 1, 2, 4 and 8, and a rejected value keeps the current speed', () => {
    const s = fresh();
    for (const v of [1, 2, 4, 8, 1]) {
      expect(s.setSpeed(v === 4 ? 2 : 4), `park before ${v}`).toBe(true); // so that v is a change
      expect(s.setSpeed(v), `accept ${v}`).toBe(true);
      expect(s.speed).toBe(v);
    }
    for (const v of [0, 3, 16, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(s.setSpeed(v), `reject ${v}`).toBe(false);
      expect(s.speed).toBe(1);
    }
  });

  it('advance ignores NaN, zero and negative time, and does not disturb the time already banked', () => {
    const s = fresh();
    must(s.ring());
    let steps = 0;
    for (const bad of [Number.NaN, 0, -1, Number.NEGATIVE_INFINITY]) {
      expect(s.advance(0.01), `half a step before ${bad}`).toBe(false); // banks half a step
      expect(s.advance(bad), `${bad}`).toBe(false);
      expect(s.after!.state.step, `after ${bad}`).toBe(steps);
      s.advance(0.01); // the other half: exactly one step if the bank survived
      steps++;
      expect(s.after!.state.step, `bank after ${bad}`).toBe(steps);
    }
    expect(s.mode).toBe('running');
  });

  it('does nothing unless running', () => {
    const s = fresh();
    expect(s.advance(0.1)).toBe(false);
    expect(s.after).toBeNull();

    must(s.ring());
    s.advance(0.1);
    const step = s.after!.state.step;
    expect(step).toBeGreaterThan(0);

    s.togglePause();
    expect(s.advance(0.1)).toBe(false);
    expect(s.after!.state.step).toBe(step);

    s.togglePause();
    s.advance(0.1);
    expect(s.after!.state.step).toBeGreaterThan(step);
  });

  it('a long frame never catches up by more than the cap, and the cap grows with speed', () => {
    const slow = fresh();
    must(slow.ring());
    slow.advance(5);
    const slowSteps = slow.after!.state.step;
    expect(slowSteps).toBeGreaterThan(0);
    expect(slowSteps).toBeLessThanOrEqual(2);

    const fast = fresh();
    expect(fast.setSpeed(8)).toBe(true);
    must(fast.ring());
    fast.advance(5);
    const fastSteps = fast.after!.state.step;
    expect(fastSteps).toBeGreaterThan(slowSteps);
    expect(fastSteps).toBeLessThanOrEqual(14);

    // A second long frame does not "pay back" the time that was dropped.
    slow.advance(5);
    expect(slow.after!.state.step).toBeLessThanOrEqual(4);
  });

  it('short frames add up to whole steps', () => {
    const s = fresh();
    must(s.ring());
    for (let i = 0; i < 5; i++) s.advance(0.01); // 0.05 s = 2.5 steps of 0.02 s
    expect(s.after!.state.step).toBe(2);
  });

  it('advances Before and After together', () => {
    const s = fresh();
    must(s.pin());
    must(s.erase([PARTITION]));
    must(s.ring());
    s.advance(0.1);
    expect(s.before!.state.step).toBe(s.after!.state.step);
    expect(s.after!.state.step).toBeGreaterThan(0);
  });

  it('runs a full Ballroom rehearsal: finishes exactly once, then locks and unlocks correctly', () => {
    const s = fresh();
    expect(s.setSpeed(8)).toBe(true); // at most 14 steps per frame: the fastest the UI allows
    must(s.draw([FOYER])); // one undo step, to prove a finished run still refuses undo
    must(s.ring());
    expect(s.n).toBe(200);

    s.setAfterimage(true);
    expect(s.afterimageOn).toBe(false); // too early

    let finishes = 0;
    let frames = 0;
    const maxFrames = Math.ceil(TIMEOUT_STEPS / 14) + 20;
    while (s.mode === 'running' && frames++ < maxFrames) {
      if (s.advance(0.1)) {
        finishes++;
        expect(s.mode).toBe('finished');
      }
    }
    expect(finishes).toBe(1);
    expect(s.mode).toBe('finished');
    expect(s.after!.finished()).toBe(true);
    expect(s.after!.state.step).toBeLessThanOrEqual(TIMEOUT_STEPS);

    const step = s.after!.state.step;
    expect(s.advance(0.1)).toBe(false);
    expect(s.after!.state.step).toBe(step);
    expectEverythingRefused(s);

    s.setAfterimage(true);
    expect(s.afterimageOn).toBe(true);
    s.setAfterimage(false);
    expect(s.afterimageOn).toBe(false);
    s.setAfterimage(true);

    s.reset();
    expect(s.afterimageOn).toBe(false);
    must(s.ring());
    expect(s.after!.state.step).toBe(0);
    expect(s.afterimageOn).toBe(false);
  });
});

describe('Session: reset', () => {
  it('returns to editing, drops the runs and possession, and keeps edits, layout and history', () => {
    const s = fresh();
    must(s.draw([FOYER]));
    const edits = copy(s.edits);
    must(s.ring());
    s.advance(0.1);
    s.possess(7);
    expect(s.possessed).toBe(7);

    s.reset();
    expect(s.mode).toBe('editing');
    expect(s.after).toBeNull();
    expect(s.before).toBeNull();
    expect(s.possessed).toBeNull();
    expect(s.afterimageOn).toBe(false);
    expect(s.edits).toEqual(edits);
    expectLayoutMatchesEdits(s);
    expect(s.canUndo).toBe(true);

    must(s.ring());
    expect(s.after!.state.step).toBe(0); // a fresh rehearsal, not the old one resumed
  });
});

describe('Session: possession', () => {
  it.each([
    [0, 0],
    [100, 100],
    [199, 199],
    [null, null],
    [-1, null],
    [200, null],
    [201, null],
    [0.5, null],
    [Number.NaN, null],
    [Number.POSITIVE_INFINITY, null],
  ])('possess(%s) leaves %s', (index, expected) => {
    const s = fresh();
    must(s.ring());
    s.possess(7); // so that "rejected" is visible as a change to null
    s.possess(index);
    expect(s.possessed).toBe(expected);
  });

  it('is null without a run', () => {
    const s = fresh();
    s.possess(0);
    expect(s.possessed).toBeNull();
  });

  it('accepts indices up to the chosen count', () => {
    const s = fresh();
    must(s.setCount(300));
    must(s.ring());
    s.possess(299);
    expect(s.possessed).toBe(299);
    s.possess(300);
    expect(s.possessed).toBeNull();
  });
});

describe('Session: crystal ball bookkeeping', () => {
  it('keeps an answer only when it comes back with the token of the latest question', () => {
    const s = fresh();
    const q = must(s.beginOracle());
    expect(q.edits).toEqual(s.edits);
    expect(s.acceptOracle(q.token, outcome())).toBe(true);
    expect(s.oracleResults).not.toBeNull();
    expect(sameEdits(s.oracleResults!.forEdits, q.edits)).toBe(true);
    expect(s.oracleResults!.ranked).toHaveLength(1);
  });

  it('rejects an answer nobody asked for, a wrong token, and the answer to a superseded question', () => {
    const s = fresh();
    expect(s.acceptOracle(s.oracleToken, outcome())).toBe(false); // no question was asked
    const first = must(s.beginOracle());
    const second = must(s.beginOracle());
    expect(second.token).not.toBe(first.token);
    expect(s.acceptOracle(first.token, outcome())).toBe(false);
    expect(s.acceptOracle(second.token + 1, outcome())).toBe(false);
    expect(s.oracleResults).toBeNull();
    expect(s.acceptOracle(second.token, outcome())).toBe(true);
  });

  const invalidators: [string, (s: Session) => unknown][] = [
    ['draw', (s) => s.draw([FOYER2])],
    ['erase', (s) => s.erase([PARTITION])],
    ['setExitWidth', (s) => s.setExitWidth('A', 4)],
    ['undo', (s) => s.undo()],
    ['setSeed', (s) => s.setSeed(77)],
    ['setCount', (s) => s.setCount(300)],
    ['loadScene', (s) => s.loadScene(MAZE)],
    ['restore', (s) => s.restore({ scene: 'ballroom', n: 200, seed: 3, edits: emptyEdits() })],
    ['committed drag', (s) => {
      s.beginGesture();
      s.eraseDuring([PARTITION]);
      s.endGesture(false);
    }],
    ['cancelled drag', (s) => {
      s.beginGesture();
      s.eraseDuring([PARTITION]);
      s.endGesture(true);
    }],
    ['ring', (s) => s.ring()],
  ];

  describe.each(invalidators)('after %s', (_name, act) => {
    const setup = (): Session => {
      const s = fresh();
      must(s.draw([FOYER])); // gives undo something to undo
      return s;
    };

    it('an answer that is still on its way is dropped', () => {
      const s = setup();
      const q = must(s.beginOracle());
      let fired = 0;
      s.onOracleInvalidated = () => fired++;
      act(s);
      expect(fired).toBeGreaterThan(0);
      expect(s.acceptOracle(q.token, outcome())).toBe(false);
      expect(s.oracleResults).toBeNull();
    });

    it('an answer already shown is cleared', () => {
      const s = setup();
      const q = must(s.beginOracle());
      expect(s.acceptOracle(q.token, outcome())).toBe(true);
      let fired = 0;
      s.onOracleInvalidated = () => fired++;
      act(s);
      expect(fired).toBeGreaterThan(0);
      expect(s.oracleResults).toBeNull();
      expect(s.acceptOracle(q.token, outcome())).toBe(false);
      expect(s.oracleResults).toBeNull();
    });
  });

  it('applyCandidate pins the old layout, turns compare on, applies the idea, and is one undo step', () => {
    const s = fresh();
    must(s.draw([FOYER]));
    const before = copy(s.edits);
    const q = must(s.beginOracle());
    const idea: Edits = { added: [FOYER], removed: PARTITIONS, exitWidths: { A: 4 } };
    expect(s.acceptOracle(q.token, outcome(idea))).toBe(true);

    must(s.applyCandidate(0));
    expect(s.pinned).toEqual(before);
    expect(s.compare).toBe(true);
    expect(s.edits).toEqual(idea);
    expect(PARTITIONS.every((c) => kindAt(s, c) === FLOOR)).toBe(true);

    expect(s.undo()).toBe(true);
    expect(s.edits).toEqual(before);
    expect(PARTITIONS.every((c) => kindAt(s, c) === WALL)).toBe(true);
    expect(s.pinned).toEqual(before); // the comparison survives the undo
  });

  it.each([-1, 1, 0.5, Number.NaN])('applyCandidate(%s) is refused when no such idea exists', (index) => {
    const s = fresh();
    const q = must(s.beginOracle());
    expect(s.acceptOracle(q.token, outcome())).toBe(true);
    const before = snap(s);
    refused(s.applyCandidate(index));
    expect(snap(s)).toEqual(before);
    expect(s.canUndo).toBe(false);
  });

  it('applyCandidate is refused when there are no results', () => {
    const s = fresh();
    const before = snap(s);
    refused(s.applyCandidate(0));
    expect(snap(s)).toEqual(before);
  });

  it('applyCandidate is refused when the answer was made for different edits than the current ones', () => {
    // Every real path invalidates the answer when the venue changes, so this guard is the last
    // line of defence. Plant a stored answer for another venue and see that it is not applied.
    const s = fresh();
    expect(s.edits).toEqual(emptyEdits());
    s.oracleResults = { ...outcome(), forEdits: { added: [FOYER], removed: [], exitWidths: {} } };

    const r = s.applyCandidate(0);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toMatch(/venue changed/i);
    expect(s.edits).toEqual(emptyEdits());
    expect(s.pinned).toBeNull();
    expect(s.compare).toBe(false);
    expect(s.canUndo).toBe(false);
    expectLayoutMatchesEdits(s);
    expect(PARTITIONS.every((c) => kindAt(s, c) === WALL)).toBe(true);
  });

  it('applyCandidate applies an answer whose edits match, even if they are written in another order', () => {
    // sameEdits normalises, so a stored answer with unsorted cells still counts as the same venue.
    const s = fresh();
    must(s.draw([FOYER, FOYER2]));
    s.oracleResults = { ...outcome(), forEdits: { added: [FOYER2, FOYER], removed: [], exitWidths: {} } };
    must(s.applyCandidate(0));
    expect(s.edits.removed).toEqual(PARTITIONS);
  });
});

describe('Session: restore and refresh', () => {
  it('restore applies the shared venue and clears history, pin and compare', () => {
    const s = fresh();
    must(s.draw([FOYER]));
    must(s.pin());
    const shared: Edits = { added: [FOYER2], removed: [PARTITION], exitWidths: { A: 4 } };
    must(s.restore({ scene: 'ballroom', n: 300, seed: 42, edits: shared }));
    expect(s.scene.id).toBe('ballroom');
    expect(s.n).toBe(300);
    expect(s.seed).toBe(42);
    expect(s.edits).toEqual(shared);
    expect(kindAt(s, FOYER2)).toBe(WALL);
    expect(kindAt(s, PARTITION)).toBe(FLOOR);
    expect(s.preview!.state.n).toBe(300);
    expect(s.canUndo).toBe(false);
    expect(s.pinned).toBeNull();
    expect(s.compare).toBe(false);
    expect(s.share()).toEqual({ scene: 'ballroom', n: 300, seed: 42, edits: shared });
  });

  it('restore can switch venue, and refuses an unknown one without changing anything', () => {
    const s = fresh();
    must(s.draw([FOYER]));
    const before = snap(s);
    refused(s.restore({ scene: 'nowhere', n: 200, seed: 1, edits: emptyEdits() }));
    expect(snap(s)).toEqual(before);
    expect(s.canUndo).toBe(true);

    must(s.restore({ scene: 'maze', n: 400, seed: 5, edits: emptyEdits() }));
    expect(s.scene.id).toBe('maze');
    expect(s.layout).toEqual(MAZE.layout);
    expect(s.n).toBe(400);
  });

  it('restore with a bad ghost count or seed is refused and changes nothing', () => {
    const s = fresh();
    must(s.draw([FOYER])); // history and pin that a wrongly accepted restore would wipe
    must(s.pin());
    const before = snap(s);
    const bad: [string, number, number][] = [
      ['ghost count not offered', 250, 7],
      ['ghost count zero', 0, 7],
      ['ghost count NaN', Number.NaN, 7],
      ['seed negative', 300, -1],
      ['seed fractional', 300, 1.5],
      ['seed above 2^32 - 1', 300, 4294967296],
      ['seed NaN', 300, Number.NaN],
    ];
    for (const [name, n, seed] of bad) {
      refused(s.restore({ scene: 'maze', n, seed, edits: emptyEdits() }));
      expect(snap(s), name).toEqual(before);
    }
    expect(s.canUndo).toBe(true);
    expect(s.pinned).not.toBeNull();
  });
  it.each([
    [200, 0],
    [400, 4294967295],
  ])('restore accepts the edge values n=%s, seed=%s', (n, seed) => {
    const s = fresh();
    must(s.restore({ scene: 'maze', n, seed, edits: emptyEdits() }));
    expect(s.n).toBe(n);
    expect(s.seed).toBe(seed);
    expect(s.preview!.state.n).toBe(n);
  });

  it('loadScene switches venue and resets edits, history, pin, compare and the ghost count', () => {
    const s = fresh();
    must(s.draw([FOYER]));
    must(s.pin());
    must(s.loadScene(MAZE));
    expect(s.scene.id).toBe('maze');
    expect(s.edits).toEqual(emptyEdits());
    expect(s.layout).toEqual(MAZE.layout);
    expect(s.n).toBe(MAZE.defaultGhosts);
    expect(s.canUndo).toBe(false);
    expect(s.pinned).toBeNull();
    expect(s.compare).toBe(false);
  });

  it('refresh keeps edits that fit and leaves no notice', () => {
    const s = fresh();
    must(s.draw([FOYER]));
    s.refresh();
    expect(s.edits.added).toEqual([FOYER]);
    expect(s.notice).toBe('');
  });

  it('refresh clears edits that no longer fit the venue and says so', () => {
    const s = fresh();
    s.edits = { added: [CROWD], removed: [], exitWidths: {} };
    s.refresh();
    expect(s.edits).toEqual(emptyEdits());
    expect(s.notice).not.toBe('');
    expect(s.layout).toEqual(BALLROOM.layout);
    expect(s.preview).not.toBeNull();
  });

  it('a shared link whose walls do not fit is cleared with a notice instead of throwing', () => {
    const s = fresh();
    const r = s.restore({ scene: 'ballroom', n: 200, seed: 1, edits: { added: [EXIT], removed: [], exitWidths: {} } });
    expect(r.ok).toBe(true);
    expect(s.edits).toEqual(emptyEdits());
    expect(s.notice).not.toBe('');
  });
});

describe('Session: seed and ghost count', () => {
  it.each([1.5, -1, 4294967296, Number.NaN, Number.POSITIVE_INFINITY])('seed %s is refused and changes nothing', (seed) => {
    const s = fresh();
    const before = snap(s);
    refused(s.setSeed(seed));
    expect(snap(s)).toEqual(before);
  });

  it.each([7, 0, 250, 500, 200.5, -200, Number.NaN])('ghost count %s is refused and changes nothing', (n) => {
    const s = fresh();
    const before = snap(s);
    refused(s.setCount(n));
    expect(snap(s)).toEqual(before);
  });

  it.each([0, 1, 4294967295])('seed %s is accepted and reseeds the preview crowd', (seed) => {
    const s = fresh();
    if (seed === 1) must(s.setSeed(2)); // so that 1 is a change
    const old = Array.from(s.preview!.state.x);
    must(s.setSeed(seed));
    expect(s.seed).toBe(seed);
    expect(Array.from(s.preview!.state.x)).not.toEqual(old);
  });

  it.each([200, 300, 400])('ghost count %s is accepted and resizes the preview crowd', (n) => {
    const s = fresh();
    must(s.setCount(n === 200 ? 300 : 200)); // start from a different count so that n is a change
    must(s.setCount(n));
    expect(s.n).toBe(n);
    expect(s.preview!.state.n).toBe(n);
  });
});

// Session invariant (no numbered design property covers the editor state machine): whatever mix of
// edits, undos and drags the user performs, the layout on screen is the one the edits describe, and
// every edit, committed drag included, is undone by exactly one undo that restores the earlier edits.
describe('Session: editing sequences', () => {
  const PARTITION_CELLS = Array.from({ length: W * H }, (_, i) => i).filter((i) => BALLROOM.partitionOf[i]! >= 0);
  const cellArb = fc.oneof(
    { weight: 3, arbitrary: fc.constantFrom(...PARTITION_CELLS) },
    { weight: 3, arbitrary: fc.tuple(fc.integer({ min: 48, max: 62 }), fc.integer({ min: 6, max: 14 })).map(([x, y]) => at(x, y)) },
    { weight: 1, arbitrary: fc.constantFrom(STRUCTURAL, CROWD, EXIT, FOYER, FOYER2) },
    { weight: 1, arbitrary: fc.integer({ min: -2, max: W * H + 1 }) },
  );
  const cellsArb = fc.array(cellArb, { minLength: 1, maxLength: 3 });
  type Op =
    | { t: 'draw'; cells: number[] }
    | { t: 'erase'; cells: number[] }
    | { t: 'width'; w: number }
    | { t: 'undo' }
    | { t: 'drag'; groups: number[][]; commit: boolean };
  const opArb: fc.Arbitrary<Op> = fc.oneof(
    fc.record({ t: fc.constant('draw' as const), cells: cellsArb }),
    fc.record({ t: fc.constant('erase' as const), cells: cellsArb }),
    fc.record({ t: fc.constant('width' as const), w: fc.integer({ min: 0, max: 8 }) }),
    fc.record({ t: fc.constant('undo' as const) }),
    fc.record({ t: fc.constant('drag' as const), groups: fc.array(cellsArb, { minLength: 1, maxLength: 4 }), commit: fc.boolean() }),
  );

  it('keeps the layout equal to the edits, and undoes every change in one exact step', () => {
    fc.assert(
      fc.property(fc.array(opArb, { maxLength: 6 }), (ops) => {
        const s = fresh();
        const history: Edits[] = []; // the edits before each change that is still undoable
        const settle = (before: Edits): boolean => {
          const changed = !sameEdits(before, s.edits);
          if (changed) history.push(before);
          return changed;
        };

        for (const op of ops) {
          const before = copy(s.edits);
          if (op.t === 'draw' || op.t === 'erase') {
            const r = op.t === 'draw' ? s.draw(op.cells) : s.erase(op.cells);
            const changed = settle(before);
            if (r.ok) expect(r.value).toBe(changed);
            else expect(s.edits).toEqual(before);
          } else if (op.t === 'width') {
            const r = s.setExitWidth('A', op.w);
            settle(before);
            if (!r.ok) expect(s.edits).toEqual(before);
          } else if (op.t === 'undo') {
            const expected = history.pop();
            expect(s.undo()).toBe(expected !== undefined);
            if (expected) expect(s.edits).toEqual(expected);
          } else {
            s.beginGesture();
            for (const g of op.groups) {
              s.eraseDuring(g);
              expectLayoutMatchesEdits(s);
              expect(s.canUndo).toBe(false);
            }
            s.endGesture(!op.commit);
            if (op.commit) settle(before);
            else expect(s.edits).toEqual(before);
          }
          expectLayoutMatchesEdits(s);
          expect(s.canUndo).toBe(history.length > 0);
          expect(s.notice).toBe('');
        }

        // Undoing everything walks back through exactly the recorded states and ends at the start.
        while (history.length > 0) {
          const expected = history.pop()!;
          expect(s.undo()).toBe(true);
          expect(s.edits).toEqual(expected);
        }
        expect(s.canUndo).toBe(false);
        expect(s.edits).toEqual(emptyEdits());
        expectLayoutMatchesEdits(s);
      }),
      { numRuns: 60 },
    );
  });
});
