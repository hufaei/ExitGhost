export const FLOOR = 0;
export const WALL = 1;
export const EXIT = 2;

export type Result<T, E = string> = { ok: true; value: T } | { ok: false; error: E };
export const ok = <T>(value: T): Result<T, never> => ({ ok: true, value });
export const err = <E>(error: E): Result<never, E> => ({ ok: false, error });

/** The walkable world a run happens in: a scene plus the user's edits. */
export interface Layout {
  w: number;
  h: number;
  kind: Uint8Array; // FLOOR | WALL | EXIT per cell
  exitOf: Int8Array; // exit index per EXIT cell, -1 elsewhere
}

export const MOVE_DX = [1, -1, 0, 0, 1, 1, -1, -1];
export const MOVE_DY = [0, 0, 1, -1, 1, -1, 1, -1];

/** A gap one cell wide (walls on both opposite sides) is exactly one ghost diameter: ghosts jam in it. */
function tooNarrow(layout: Layout, x: number, y: number): boolean {
  const { w, h, kind } = layout;
  if (kind[y * w + x] === EXIT) return false;
  const wall = (cx: number, cy: number) => cx < 0 || cy < 0 || cx >= w || cy >= h || kind[cy * w + cx] === WALL;
  return (wall(x - 1, y) && wall(x + 1, y)) || (wall(x, y - 1) && wall(x, y + 1));
}

/**
 * Whether a ghost may step from (x, y) by (dx, dy). The target must be inside the
 * grid and not a wall, and neither cell may be a gap one cell wide. A diagonal step also needs both orthogonal cells open, so
 * paths never cut a wall corner.
 */
export function legalMove(layout: Layout, x: number, y: number, dx: number, dy: number): boolean {
  const { w, h, kind } = layout;
  const nx = x + dx;
  const ny = y + dy;
  if (nx < 0 || ny < 0 || nx >= w || ny >= h) return false;
  if (kind[ny * w + nx] === WALL) return false;
  if (tooNarrow(layout, nx, ny) || tooNarrow(layout, x, y)) return false;
  if (dx !== 0 && dy !== 0) {
    if (kind[y * w + nx] === WALL || kind[ny * w + x] === WALL) return false;
  }
  return true;
}

/** Cell indices reachable in one legal step from `cell`. */
export function legalMoves(layout: Layout, cell: number): number[] {
  const x = cell % layout.w;
  const y = (cell - x) / layout.w;
  const out: number[] = [];
  for (let m = 0; m < 8; m++) {
    if (legalMove(layout, x, y, MOVE_DX[m]!, MOVE_DY[m]!)) {
      out.push((y + MOVE_DY[m]!) * layout.w + x + MOVE_DX[m]!);
    }
  }
  return out;
}
