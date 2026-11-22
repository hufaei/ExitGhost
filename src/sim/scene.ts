import { buildFlowField, unreachableCrowdCells } from './flowField';
import { EXIT, FLOOR, WALL, err, ok, type Layout, type Result } from './grid';

export interface SceneSource {
  id: string;
  name: string;
  map: string; // rows separated by '\n'; # + . c E
  defaultGhosts: 200 | 300 | 400;
  exits: Record<string, { minCells: number; maxCells: number }>;
  noiseBand: number; // relative clear-time spread across seeds, measured in task 9
}

export type Side = 'N' | 'S' | 'W' | 'E';

export interface ExitInfo {
  id: string; // 'A', 'B', ...
  index: number;
  cells: number[]; // base exit cells
  side: Side;
  axis: 'x' | 'y'; // direction along the boundary
  fixed: number; // the boundary coordinate (y for N/S, x for W/E)
  a: number; // lowest coordinate along the axis
  w0: number; // initial width in cells
  min: number;
  max: number;
}

export interface Scene {
  id: string;
  name: string;
  w: number;
  h: number;
  kind: Uint8Array; // base FLOOR | WALL | EXIT
  structural: Uint8Array; // 1 for '#'
  crowd: Uint8Array; // 1 for crowd-zone floor
  partitionOf: Int16Array; // partition index per '+' cell, -1 elsewhere
  partitions: number[][];
  exits: ExitInfo[];
  defaultGhosts: 200 | 300 | 400;
  noiseBand: number;
  layout: Layout; // the unedited layout
}

const KNOWN = '#+.cE';

function components(w: number, h: number, member: (i: number) => boolean): number[][] {
  const seen = new Uint8Array(w * h);
  const out: number[][] = [];
  for (let s = 0; s < w * h; s++) {
    if (seen[s] || !member(s)) continue;
    const comp: number[] = [];
    const stack = [s];
    seen[s] = 1;
    while (stack.length > 0) {
      const c = stack.pop()!;
      comp.push(c);
      const x = c % w;
      const y = (c - x) / w;
      const nbs = [
        x > 0 ? c - 1 : -1,
        x < w - 1 ? c + 1 : -1,
        y > 0 ? c - w : -1,
        y < h - 1 ? c + w : -1,
      ];
      for (const nb of nbs) {
        if (nb >= 0 && !seen[nb] && member(nb)) {
          seen[nb] = 1;
          stack.push(nb);
        }
      }
    }
    comp.sort((p, q) => p - q);
    out.push(comp);
  }
  return out;
}

function cellAt(scene: { w: number }, exit: ExitInfo, u: number): number {
  return exit.axis === 'x' ? exit.fixed * scene.w + u : u * scene.w + exit.fixed;
}

function inwardCell(scene: { w: number; h: number }, exit: ExitInfo, u: number): number {
  switch (exit.side) {
    case 'N':
      return scene.w + u;
    case 'S':
      return (scene.h - 2) * scene.w + u;
    case 'W':
      return u * scene.w + 1;
    case 'E':
      return u * scene.w + (scene.w - 2);
  }
}

/** The cells an exit covers at a given width, centred on its original position. */
export function exitCellsForWidth(scene: { w: number }, exit: ExitInfo, width: number): number[] {
  const start = exit.a - Math.floor((width - exit.w0) / 2);
  const cells: number[] = [];
  for (let u = start; u < start + width; u++) cells.push(cellAt(scene, exit, u));
  return cells;
}

/** Why a width is not allowed, or null if it is legal. */
export function exitWidthProblem(
  scene: Pick<Scene, 'w' | 'h' | 'kind' | 'structural'>,
  exit: ExitInfo,
  width: number,
): string | null {
  if (!Number.isInteger(width) || width < exit.min || width > exit.max) {
    return `Exit ${exit.id} width must be ${exit.min} to ${exit.max} cells`;
  }
  const start = exit.a - Math.floor((width - exit.w0) / 2);
  const len = exit.axis === 'x' ? scene.w : scene.h;
  const own = new Set(exit.cells);
  for (let u = start; u < start + width; u++) {
    if (u < 1 || u > len - 2) return `Exit ${exit.id} cannot reach a corner`;
    const c = cellAt(scene, exit, u);
    if (own.has(c)) continue;
    if (scene.kind[c] !== WALL || !scene.structural[c]) return `Exit ${exit.id} would cut into a partition or another exit`;
    if (scene.kind[inwardCell(scene, exit, u)] !== FLOOR) return `Exit ${exit.id} would open onto a wall`;
  }
  for (const u of [start - 1, start + width]) {
    if (u < 0 || u >= len) continue;
    const c = cellAt(scene, exit, u);
    if (scene.kind[c] === EXIT && !own.has(c)) return `Exit ${exit.id} would touch another exit`;
  }
  return null;
}

export function parseScene(src: SceneSource): Result<Scene> {
  const fail = (msg: string) => err(`Scene "${src.id}": ${msg}`);
  const rows = src.map.replace(/^\n+|\n+$/g, '').split('\n').map((r) => r.replace(/\r$/, ''));
  const h = rows.length;
  const w = rows[0]?.length ?? 0;
  if (h < 3 || w < 3) return fail('map is too small');
  if (w > 80 || h > 50) return fail('map is larger than 80 x 50 cells');
  if (rows.some((r) => r.length !== w)) return fail('map is not rectangular');

  const kind = new Uint8Array(w * h);
  const structural = new Uint8Array(w * h);
  const crowd = new Uint8Array(w * h);
  const isPartition = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const ch = rows[y]![x]!;
      const i = y * w + x;
      if (!KNOWN.includes(ch)) return fail(`unknown character "${ch}" at (${x}, ${y})`);
      if (ch === '#') {
        kind[i] = WALL;
        structural[i] = 1;
      } else if (ch === '+') {
        kind[i] = WALL;
        isPartition[i] = 1;
      } else if (ch === 'E') kind[i] = EXIT;
      else if (ch === 'c') crowd[i] = 1;
    }
  }

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (x !== 0 && y !== 0 && x !== w - 1 && y !== h - 1) continue;
      const i = y * w + x;
      if (kind[i] === FLOOR || isPartition[i]) return fail(`boundary cell (${x}, ${y}) must be a structural wall or an exit`);
      const corner = (x === 0 || x === w - 1) && (y === 0 || y === h - 1);
      if (corner && kind[i] === EXIT) return fail(`an exit covers the corner (${x}, ${y})`);
    }
  }

  for (let y = 0; y < h - 1; y++) {
    for (let x = 0; x < w - 1; x++) {
      const a = kind[y * w + x] === WALL;
      const b = kind[y * w + x + 1] === WALL;
      const c = kind[(y + 1) * w + x] === WALL;
      const d = kind[(y + 1) * w + x + 1] === WALL;
      if ((a && d && !b && !c) || (b && c && !a && !d)) {
        return fail(`wall cells touch only diagonally at (${x}, ${y})`);
      }
    }
  }

  const partitions = components(w, h, (i) => isPartition[i] === 1);
  const partitionOf = new Int16Array(w * h).fill(-1);
  partitions.forEach((cells, p) => cells.forEach((c) => (partitionOf[c] = p)));

  const exitComps = components(w, h, (i) => kind[i] === EXIT);
  if (exitComps.length === 0) return fail('there is no exit');
  if (!crowd.includes(1)) return fail('there is no crowd zone');

  const exits: ExitInfo[] = [];
  for (let k = 0; k < exitComps.length; k++) {
    const cells = exitComps[k]!;
    const id = String.fromCharCode(65 + k);
    const xs = cells.map((c) => c % w);
    const ys = cells.map((c) => (c - (c % w)) / w);
    const minX = Math.min(...xs);
    const maxX = Math.max(...xs);
    const minY = Math.min(...ys);
    const maxY = Math.max(...ys);
    let side: Side;
    let axis: 'x' | 'y';
    let fixed: number;
    let a: number;
    let span: number;
    if (minY === maxY && (minY === 0 || minY === h - 1)) {
      side = minY === 0 ? 'N' : 'S';
      axis = 'x';
      fixed = minY;
      a = minX;
      span = maxX - minX + 1;
    } else if (minX === maxX && (minX === 0 || minX === w - 1)) {
      side = minX === 0 ? 'W' : 'E';
      axis = 'y';
      fixed = minX;
      a = minY;
      span = maxY - minY + 1;
    } else {
      return fail(`exit ${id} is not a straight run on the boundary`);
    }
    const limits = src.exits[id];
    if (!limits) return fail(`exit ${id} has no limits in the metadata`);
    exits.push({ id, index: k, cells, side, axis, fixed, a, w0: span, min: limits.minCells, max: limits.maxCells });
  }
  for (const key of Object.keys(src.exits)) {
    if (!exits.some((e) => e.id === key)) return fail(`metadata names exit ${key}, which is not in the map`);
  }

  const exitOf = new Int8Array(w * h).fill(-1);
  for (const e of exits) for (const c of e.cells) exitOf[c] = e.index;
  const layout: Layout = { w, h, kind, exitOf };

  const scene: Scene = {
    id: src.id,
    name: src.name,
    w,
    h,
    kind,
    structural,
    crowd,
    partitionOf,
    partitions,
    exits,
    defaultGhosts: src.defaultGhosts,
    noiseBand: src.noiseBand,
    layout,
  };

  for (const e of exits) {
    if (e.cells.length !== e.w0) return fail(`exit ${e.id} is not contiguous`);
    if (e.min < 1 || e.min > e.w0 || e.w0 > e.max) return fail(`exit ${e.id} initial width ${e.w0} is outside its limits`);
    for (let width = e.min; width <= e.max; width++) {
      const problem = exitWidthProblem(scene, e, width);
      if (problem) return fail(`${problem} (width ${width})`);
    }
  }

  const field = buildFlowField(layout);
  const stuck = unreachableCrowdCells(field, crowd);
  if (stuck.length > 0) return fail(`${stuck.length} crowd cells cannot reach an exit`);

  return ok(scene);
}
