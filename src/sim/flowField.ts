import { CELL_M, WALL_COST_PENALTY } from './params';
import { EXIT, MOVE_DX, MOVE_DY, WALL, legalMove, type Layout } from './grid';

export interface FlowField {
  w: number;
  h: number;
  cost: Float64Array; // travel cost to the nearest exit (m, wall-weighted); Infinity if unreachable
  next: Int32Array; // best neighbour cell, -1 for exits and unreachable cells
  dirX: Float64Array; // unit direction of descent per cell, 0 if none
  dirY: Float64Array;
}

const SQRT2 = 1.4142135623730951;

function nearWall(layout: Layout, x: number, y: number): number {
  const { w, h, kind } = layout;
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      if (dx === 0 && dy === 0) continue;
      const nx = x + dx;
      const ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
      if (kind[ny * w + nx] === WALL) return 1;
    }
  }
  return 0;
}

/** Cost of stepping into the cell (x, y) with a move of the given direction. */
function stepCost(layout: Layout, penalty: Uint8Array, x: number, y: number, m: number): number {
  const len = MOVE_DX[m] !== 0 && MOVE_DY[m] !== 0 ? SQRT2 : 1;
  return len * CELL_M * (1 + WALL_COST_PENALTY * penalty[y * layout.w + x]!);
}

/** Binary min-heap ordered by (key, index) so results never depend on insertion order. */
class Heap {
  keys: number[] = [];
  ids: number[] = [];
  get size(): number {
    return this.keys.length;
  }
  private less(a: number, b: number): boolean {
    const ka = this.keys[a]!;
    const kb = this.keys[b]!;
    return ka < kb || (ka === kb && this.ids[a]! < this.ids[b]!);
  }
  private swap(a: number, b: number): void {
    const k = this.keys[a]!;
    this.keys[a] = this.keys[b]!;
    this.keys[b] = k;
    const i = this.ids[a]!;
    this.ids[a] = this.ids[b]!;
    this.ids[b] = i;
  }
  push(key: number, id: number): void {
    this.keys.push(key);
    this.ids.push(id);
    let c = this.keys.length - 1;
    while (c > 0) {
      const p = (c - 1) >> 1;
      if (!this.less(c, p)) break;
      this.swap(c, p);
      c = p;
    }
  }
  pop(): number {
    const top = this.ids[0]!;
    const lastK = this.keys.pop()!;
    const lastI = this.ids.pop()!;
    if (this.keys.length > 0) {
      this.keys[0] = lastK;
      this.ids[0] = lastI;
      let p = 0;
      for (;;) {
        const l = 2 * p + 1;
        const r = l + 1;
        let s = p;
        if (l < this.keys.length && this.less(l, s)) s = l;
        if (r < this.keys.length && this.less(r, s)) s = r;
        if (s === p) break;
        this.swap(p, s);
        p = s;
      }
    }
    return top;
  }
}

/** Multi-source Dijkstra from every exit cell over legal moves. */
export function buildFlowField(layout: Layout): FlowField {
  const { w, h, kind } = layout;
  const n = w * h;
  const penalty = new Uint8Array(n);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) penalty[y * w + x] = nearWall(layout, x, y);

  const cost = new Float64Array(n).fill(Infinity);
  const heap = new Heap();
  for (let i = 0; i < n; i++) {
    if (kind[i] === EXIT) {
      cost[i] = 0;
      heap.push(0, i);
    }
  }
  const done = new Uint8Array(n);
  while (heap.size > 0) {
    const cur = heap.pop();
    if (done[cur]) continue;
    done[cur] = 1;
    const cx = cur % w;
    const cy = (cur - cx) / w;
    // A ghost moving from `nb` into `cur` pays the cost of entering `cur`.
    for (let m = 0; m < 8; m++) {
      const nx = cx - MOVE_DX[m]!;
      const ny = cy - MOVE_DY[m]!;
      if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
      if (!legalMove(layout, nx, ny, MOVE_DX[m]!, MOVE_DY[m]!)) continue;
      const nb = ny * w + nx;
      if (done[nb]) continue;
      const c = cost[cur]! + stepCost(layout, penalty, cx, cy, m);
      if (c < cost[nb]!) {
        cost[nb] = c;
        heap.push(c, nb);
      }
    }
  }

  const next = new Int32Array(n).fill(-1);
  const dirX = new Float64Array(n);
  const dirY = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const x = i % w;
    const y = (i - x) / w;
    if (kind[i] === EXIT) {
      // Exit cells point out of the building.
      if (x === 0) dirX[i] = -1;
      else if (x === w - 1) dirX[i] = 1;
      else if (y === 0) dirY[i] = -1;
      else dirY[i] = 1;
      continue;
    }
    if (cost[i] === Infinity) continue;
    let best = -1;
    let bestV = Infinity;
    for (let m = 0; m < 8; m++) {
      if (!legalMove(layout, x, y, MOVE_DX[m]!, MOVE_DY[m]!)) continue;
      const nx = x + MOVE_DX[m]!;
      const ny = y + MOVE_DY[m]!;
      const nb = ny * w + nx;
      const v = cost[nb]! + stepCost(layout, penalty, nx, ny, m);
      if (v < bestV || (v === bestV && nb < best)) {
        bestV = v;
        best = nb;
      }
    }
    next[i] = best;
    if (best >= 0) {
      const dx = (best % w) - x;
      const dy = (best - (best % w)) / w - y;
      const len = dx !== 0 && dy !== 0 ? SQRT2 : 1;
      dirX[i] = dx / len;
      dirY[i] = dy / len;
    }
  }
  return { w, h, cost, next, dirX, dirY };
}

/** Crowd-zone cells that have no path to any exit. */
export function unreachableCrowdCells(field: FlowField, crowd: Uint8Array): number[] {
  const out: number[] = [];
  for (let i = 0; i < crowd.length; i++) if (crowd[i] && field.cost[i] === Infinity) out.push(i);
  return out;
}

/**
 * Desired unit direction at world position (px, py) in metres: a bilinear blend of
 * the four surrounding cell directions, ignoring unreachable cells. Writes to `out`.
 */
export function desiredDirection(field: FlowField, px: number, py: number, out: Float64Array): void {
  const { w, h, cost, dirX, dirY } = field;
  const fx = px / CELL_M - 0.5;
  const fy = py / CELL_M - 0.5;
  const x0 = Math.floor(fx);
  const y0 = Math.floor(fy);
  const tx = fx - x0;
  const ty = fy - y0;
  let sx = 0;
  let sy = 0;
  for (let j = 0; j < 2; j++) {
    for (let i = 0; i < 2; i++) {
      const cx = x0 + i;
      const cy = y0 + j;
      if (cx < 0 || cy < 0 || cx >= w || cy >= h) continue;
      const c = cy * w + cx;
      if (cost[c] === Infinity) continue;
      const wgt = (i === 0 ? 1 - tx : tx) * (j === 0 ? 1 - ty : ty);
      sx += dirX[c]! * wgt;
      sy += dirY[c]! * wgt;
    }
  }
  const len = Math.sqrt(sx * sx + sy * sy);
  if (len > 1e-9) {
    out[0] = sx / len;
    out[1] = sy / len;
    return;
  }
  const cx = Math.min(w - 1, Math.max(0, Math.floor(px / CELL_M)));
  const cy = Math.min(h - 1, Math.max(0, Math.floor(py / CELL_M)));
  out[0] = dirX[cy * w + cx]!;
  out[1] = dirY[cy * w + cx]!;
}
