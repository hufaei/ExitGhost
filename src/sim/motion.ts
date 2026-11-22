import { desiredDirection, type FlowField } from './flowField';
import { DIR8_X, DIR8_Y, fexp } from './fmath';
import { EXIT, WALL, type Layout } from './grid';
import {
  CELL_M,
  CONTACT_K,
  DT_S,
  GHOST_A,
  GHOST_B,
  GHOST_RADIUS_M,
  MAX_SPEED,
  NEIGHBOUR_CUTOFF_M,
  RELAX_TIME_S,
  SEVERE_SPEED,
  WALL_A,
  WALL_B,
  WALL_CUTOFF_M,
  WALL_WINDOW_CELLS,
} from './params';
import type { SpatialHash } from './spatialHash';
import type { SimState } from './state';

const dir = new Float64Array(2);
const TWO_R = 2 * GHOST_RADIUS_M;
const CUTOFF2 = NEIGHBOUR_CUTOFF_M * NEIGHBOUR_CUTOFF_M;
const WALL_CUTOFF2 = WALL_CUTOFF_M * WALL_CUTOFF_M;
const SEVERE_SPEED2 = SEVERE_SPEED * SEVERE_SPEED;
const MAX_SPEED2 = MAX_SPEED * MAX_SPEED;

/** Per layout: 1 for cells with a wall inside the search window, so open floor skips the scan. */
const nearWallCache = new WeakMap<Uint8Array, Uint8Array>();
function wallNearMask(layout: Layout): Uint8Array {
  let m = nearWallCache.get(layout.kind);
  if (m) return m;
  m = new Uint8Array(layout.w * layout.h);
  const R = WALL_WINDOW_CELLS;
  for (let y = 0; y < layout.h; y++) {
    for (let x = 0; x < layout.w; x++) {
      if (layout.kind[y * layout.w + x] !== WALL) continue;
      for (let dy = -R; dy <= R; dy++) {
        for (let dx = -R; dx <= R; dx++) {
          const nx = x + dx;
          const ny = y + dy;
          if (nx >= 0 && ny >= 0 && nx < layout.w && ny < layout.h) m[ny * layout.w + nx] = 1;
        }
      }
    }
  }
  nearWallCache.set(layout.kind, m);
  return m;
}

function isWall(layout: Layout, cx: number, cy: number): boolean {
  if (cx < 0 || cy < 0 || cx >= layout.w || cy >= layout.h) return true;
  return layout.kind[cy * layout.w + cx] === WALL;
}

/** Advances the simulation by one fixed step (DT_S). Allocation free. */
export function stepState(s: SimState, layout: Layout, field: FlowField, hash: SpatialHash): void {
  const { n, x, y, vx, vy, ax, ay, v0, status } = s;
  const { w, kind, exitOf } = layout;
  hash.rebuild(x, y, status, n);
  const { start, order, bw, bh } = hash;
  const nearMask = wallNearMask(layout);

  // 1. Forces from the positions at the start of the step.
  for (let i = 0; i < n; i++) {
    if (status[i]) continue;
    const xi = x[i]!;
    const yi = y[i]!;
    desiredDirection(field, xi, yi, dir);
    let fx = (v0[i]! * dir[0]! - vx[i]!) / RELAX_TIME_S;
    let fy = (v0[i]! * dir[1]! - vy[i]!) / RELAX_TIME_S;

    const bx = hash.bucketX(xi);
    const by = hash.bucketY(yi);
    for (let jy = by - 1; jy <= by + 1; jy++) {
      if (jy < 0 || jy >= bh) continue;
      for (let jx = bx - 1; jx <= bx + 1; jx++) {
        if (jx < 0 || jx >= bw) continue;
        const b = jy * bw + jx;
        for (let k = start[b]!; k < start[b + 1]!; k++) {
          const j = order[k]!;
          if (j === i) continue;
          const dx = xi - x[j]!;
          const dy = yi - y[j]!;
          const d2 = dx * dx + dy * dy;
          if (d2 >= CUTOFF2) continue;
          let nx: number;
          let ny: number;
          let d: number;
          if (d2 < 1e-18) {
            // Coincident ghosts: push apart in opposite directions, fixed by their indices.
            const lo = i < j ? i : j;
            const hi = i < j ? j : i;
            const dirIdx = (lo * 7 + hi) & 7;
            const sign = i === lo ? 1 : -1;
            nx = sign * DIR8_X[dirIdx]!;
            ny = sign * DIR8_Y[dirIdx]!;
            d = 0;
          } else {
            d = Math.sqrt(d2);
            nx = dx / d;
            ny = dy / d;
          }
          const overlap = TWO_R - d;
          const f = GHOST_A * fexp(overlap / GHOST_B) + (overlap > 0 ? CONTACT_K * overlap : 0);
          fx += f * nx;
          fy += f * ny;
        }
      }
    }

    // Nearest wall cell only, so the force does not depend on wall thickness.
    const cx = Math.floor(xi / CELL_M);
    const cy = Math.floor(yi / CELL_M);
    let bestD2 = Infinity;
    let bestQx = 0;
    let bestQy = 0;
    let bestWx = 0;
    let bestWy = 0;
    const scanWalls = nearMask[cy * w + cx] === 1;
    for (let wy = cy - WALL_WINDOW_CELLS; scanWalls && wy <= cy + WALL_WINDOW_CELLS; wy++) {
      for (let wx = cx - WALL_WINDOW_CELLS; wx <= cx + WALL_WINDOW_CELLS; wx++) {
        if (wx < 0 || wy < 0 || wx >= w || wy >= layout.h) continue;
        if (kind[wy * w + wx] !== WALL) continue;
        const lx = wx * CELL_M;
        const ly = wy * CELL_M;
        const qx = xi < lx ? lx : xi > lx + CELL_M ? lx + CELL_M : xi;
        const qy = yi < ly ? ly : yi > ly + CELL_M ? ly + CELL_M : yi;
        const dx = xi - qx;
        const dy = yi - qy;
        const d2 = dx * dx + dy * dy;
        if (d2 < bestD2) {
          bestD2 = d2;
          bestQx = qx;
          bestQy = qy;
          bestWx = wx;
          bestWy = wy;
        }
      }
    }
    if (bestD2 < WALL_CUTOFF2) {
      let nx: number;
      let ny: number;
      let d: number;
      if (bestD2 < 1e-18) {
        // On the wall edge: push away from the wall cell centre.
        const ex = xi - (bestWx + 0.5) * CELL_M;
        const ey = yi - (bestWy + 0.5) * CELL_M;
        const len = Math.sqrt(ex * ex + ey * ey);
        nx = len > 1e-9 ? ex / len : 1;
        ny = len > 1e-9 ? ey / len : 0;
        d = 0;
      } else {
        d = Math.sqrt(bestD2);
        nx = (xi - bestQx) / d;
        ny = (yi - bestQy) / d;
      }
      const overlap = GHOST_RADIUS_M - d;
      const f = WALL_A * fexp(overlap / WALL_B) + (overlap > 0 ? CONTACT_K * overlap : 0);
      fx += f * nx;
      fy += f * ny;
    }
    ax[i] = fx;
    ay[i] = fy;
  }

  // 2. Integrate and resolve walls.
  const nextStep = s.step + 1;
  for (let i = 0; i < n; i++) {
    if (status[i]) continue;
    let vxi = vx[i]! + ax[i]! * DT_S;
    let vyi = vy[i]! + ay[i]! * DT_S;
    const sp2 = vxi * vxi + vyi * vyi;
    if (sp2 > MAX_SPEED2) {
      const k = MAX_SPEED / Math.sqrt(sp2);
      vxi *= k;
      vyi *= k;
    }
    const ox = x[i]!;
    const oy = y[i]!;
    const ocx = Math.floor(ox / CELL_M);
    const ocy = Math.floor(oy / CELL_M);
    const px = ox + vxi * DT_S;
    const py = oy + vyi * DT_S;
    const pcx = Math.floor(px / CELL_M);
    const pcy = Math.floor(py / CELL_M);
    let nxp = px;
    let nyp = py;
    if (pcx !== ocx || pcy !== ocy) {
      const blocked =
        isWall(layout, pcx, pcy) || (pcx !== ocx && pcy !== ocy && isWall(layout, pcx, ocy) && isWall(layout, ocx, pcy));
      if (blocked) {
        if (!isWall(layout, pcx, ocy)) {
          nyp = oy;
          vyi = 0;
        } else if (!isWall(layout, ocx, pcy)) {
          nxp = ox;
          vxi = 0;
        } else {
          nxp = ox;
          nyp = oy;
          vxi = 0;
          vyi = 0;
        }
      }
    }
    x[i] = nxp;
    y[i] = nyp;
    vx[i] = vxi;
    vy[i] = vyi;

    const ncx = Math.floor(nxp / CELL_M);
    const ncy = Math.floor(nyp / CELL_M);
    const nc = ncy * w + ncx;
    if (kind[nc] === EXIT) {
      status[i] = 1;
      s.exitId[i] = exitOf[nc]!;
      s.exitStep[i] = nextStep;
      s.active--;
    } else if (vxi * vxi + vyi * vyi < SEVERE_SPEED2) {
      s.waitSteps[i]!++;
    }
  }
  s.step = nextStep;
}
