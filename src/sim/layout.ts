import { EXIT, FLOOR, WALL, err, ok, type Layout, type Result } from './grid';
import { exitCellsForWidth, exitWidthProblem, type Scene } from './scene';

export interface Edits {
  added: number[]; // base floor cells (not crowd) turned into user walls
  removed: number[]; // base partition cells turned into floor
  exitWidths: Record<string, number>; // cells
}

export const emptyEdits = (): Edits => ({ added: [], removed: [], exitWidths: {} });

const sortedUnique = (a: number[]): number[] => [...new Set(a)].sort((p, q) => p - q);

/** Sorted, deduplicated copy. Equal edit sets normalise to equal values. */
export function normalizeEdits(e: Edits): Edits {
  const widths: Record<string, number> = {};
  for (const k of Object.keys(e.exitWidths).sort()) widths[k] = e.exitWidths[k]!;
  return { added: sortedUnique(e.added), removed: sortedUnique(e.removed), exitWidths: widths };
}

/** Whether two edit sets are the same after normalising. */
export const sameEdits = (a: Edits, b: Edits): boolean => JSON.stringify(normalizeEdits(a)) === JSON.stringify(normalizeEdits(b));

export const cellName = (scene: { w: number }, cell: number): string =>
  `(${cell % scene.w}, ${Math.floor(cell / scene.w)})`;

/** Builds the layout for a scene and an edit set, or says which rule the edit breaks. */
export function applyEdits(scene: Scene, edits: Edits): Result<Layout> {
  const e = normalizeEdits(edits);
  const n = scene.w * scene.h;
  const kind = scene.kind.slice();
  const exitOf = scene.layout.exitOf.slice();
  const removedSet = new Set(e.removed);

  for (const c of e.added) {
    if (!Number.isInteger(c) || c < 0 || c >= n) return err(`Cell ${c} is outside the map`);
    if (removedSet.has(c)) return err(`Cell ${cellName(scene, c)} is both added and removed`);
    if (scene.kind[c] === EXIT) return err(`Cell ${cellName(scene, c)} is an exit and cannot hold a wall`);
    if (scene.crowd[c]) return err(`Cell ${cellName(scene, c)} is in a crowd zone and cannot hold a wall`);
    if (scene.kind[c] !== FLOOR) return err(`Cell ${cellName(scene, c)} is already a wall`);
    kind[c] = WALL;
  }
  for (const c of e.removed) {
    if (!Number.isInteger(c) || c < 0 || c >= n) return err(`Cell ${c} is outside the map`);
    if (scene.partitionOf[c]! < 0) return err(`Cell ${cellName(scene, c)} is not a partition and cannot be erased`);
    kind[c] = FLOOR;
  }

  for (const id of Object.keys(e.exitWidths)) {
    const exit = scene.exits.find((x) => x.id === id);
    if (!exit) return err(`Unknown exit ${id}`);
    const width = e.exitWidths[id]!;
    const problem = exitWidthProblem(scene, exit, width);
    if (problem) return err(problem);
    const cells = new Set(exitCellsForWidth(scene, exit, width));
    for (const c of exit.cells) {
      if (!cells.has(c)) {
        kind[c] = WALL;
        exitOf[c] = -1;
      }
    }
    for (const c of cells) {
      kind[c] = EXIT;
      exitOf[c] = exit.index;
    }
  }
  return ok({ w: scene.w, h: scene.h, kind, exitOf });
}

/** Draws a wall on one cell. Returns the new edit set, or the reason it is refused. */
export function drawCell(scene: Scene, edits: Edits, cell: number): Result<Edits> {
  const e = normalizeEdits(edits);
  if (cell < 0 || cell >= scene.w * scene.h) return err('Outside the map');
  if (e.removed.includes(cell)) return ok({ ...e, removed: e.removed.filter((c) => c !== cell) });
  if (scene.kind[cell] === EXIT) return err('Exits cannot hold walls');
  if (scene.crowd[cell]) return err('No walls in the crowd zone');
  if (scene.kind[cell] === WALL || e.added.includes(cell)) return ok(e);
  return ok(normalizeEdits({ ...e, added: [...e.added, cell] }));
}

/** Erases a user wall or a partition cell. Structural walls are refused. */
export function eraseCell(scene: Scene, edits: Edits, cell: number): Result<Edits> {
  const e = normalizeEdits(edits);
  if (cell < 0 || cell >= scene.w * scene.h) return err('Outside the map');
  if (e.added.includes(cell)) return ok({ ...e, added: e.added.filter((c) => c !== cell) });
  if (scene.partitionOf[cell]! >= 0) {
    if (e.removed.includes(cell)) return ok(e);
    return ok(normalizeEdits({ ...e, removed: [...e.removed, cell] }));
  }
  if (scene.kind[cell] === WALL) return err('Structural walls cannot be erased');
  return ok(e);
}

/** Sets one exit's width. Returning to the original width drops the entry. */
export function setExitWidth(scene: Scene, edits: Edits, exitId: string, width: number): Result<Edits> {
  const exit = scene.exits.find((x) => x.id === exitId);
  if (!exit) return err(`Unknown exit ${exitId}`);
  const problem = exitWidthProblem(scene, exit, width);
  if (problem) return err(problem);
  const widths = { ...edits.exitWidths };
  if (width === exit.w0) delete widths[exitId];
  else widths[exitId] = width;
  return ok(normalizeEdits({ ...edits, exitWidths: widths }));
}

/** 4-connected line of cells from a to b (Bresenham plus a step cell on each diagonal). */
export function lineCells(w: number, a: number, b: number): number[] {
  let x = a % w;
  let y = Math.floor(a / w);
  const x1 = b % w;
  const y1 = Math.floor(b / w);
  const dx = Math.abs(x1 - x);
  const dy = Math.abs(y1 - y);
  const sx = x < x1 ? 1 : -1;
  const sy = y < y1 ? 1 : -1;
  let error = dx - dy;
  const out = [y * w + x];
  while (x !== x1 || y !== y1) {
    const e2 = 2 * error;
    let moveX = false;
    let moveY = false;
    if (e2 > -dy) moveX = true;
    if (e2 < dx) moveY = true;
    if (moveX && moveY) {
      x += sx;
      out.push(y * w + x); // orthogonal bridge cell keeps the line 4-connected
      y += sy;
      error += dx - dy;
    } else if (moveX) {
      x += sx;
      error -= dy;
    } else {
      y += sy;
      error += dx;
    }
    out.push(y * w + x);
  }
  return out;
}

/** The 2 x 2 cells of a pillar whose top-left cell is `cell`. */
export function pillarCells(scene: { w: number; h: number }, cell: number): number[] {
  const x = cell % scene.w;
  const y = Math.floor(cell / scene.w);
  if (x + 1 >= scene.w || y + 1 >= scene.h) return [];
  return [cell, cell + 1, cell + scene.w, cell + scene.w + 1];
}

/** Applies draw to every cell, all or nothing. */
export function drawCells(scene: Scene, edits: Edits, cells: number[]): Result<Edits> {
  let cur = edits;
  for (const c of cells) {
    const r = drawCell(scene, cur, c);
    if (!r.ok) return r;
    cur = r.value;
  }
  return ok(cur);
}
