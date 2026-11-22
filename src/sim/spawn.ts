import { err, ok, WALL, type Result } from './grid';
import {
  CELL_M,
  SPAWN_MAX_ATTEMPTS_PER_GHOST,
  SPAWN_MIN_GAP_M,
  SPAWN_WALL_CLEARANCE_M,
  SPEED_MAX,
  SPEED_MEAN,
  SPEED_MIN,
  SPEED_SD,
} from './params';
import { mulberry32, normal } from './rng';
import type { Scene } from './scene';

export interface Spawn {
  n: number;
  x: Float64Array;
  y: Float64Array;
  v0: Float64Array;
}

/** Whether the point is closer than the clearance to a base wall cell. */
function nearBaseWall(scene: Scene, px: number, py: number): boolean {
  const cx = Math.floor(px / CELL_M);
  const cy = Math.floor(py / CELL_M);
  for (let y = cy - 1; y <= cy + 1; y++) {
    for (let x = cx - 1; x <= cx + 1; x++) {
      if (x < 0 || y < 0 || x >= scene.w || y >= scene.h) continue;
      if (scene.kind[y * scene.w + x] !== WALL) continue;
      const qx = Math.min(Math.max(px, x * CELL_M), (x + 1) * CELL_M);
      const qy = Math.min(Math.max(py, y * CELL_M), (y + 1) * CELL_M);
      const dx = px - qx;
      const dy = py - qy;
      if (dx * dx + dy * dy < SPAWN_WALL_CLEARANCE_M * SPAWN_WALL_CLEARANCE_M) return true;
    }
  }
  return false;
}

/**
 * Places n ghosts in crowd-zone cells. Depends only on the base scene, n and seed,
 * so Before and After runs of the same scene always start identically.
 */
export function spawnGhosts(scene: Scene, n: number, seed: number): Result<Spawn> {
  const rand = mulberry32(seed);
  const crowdCells: number[] = [];
  for (let i = 0; i < scene.crowd.length; i++) if (scene.crowd[i]) crowdCells.push(i);

  const x = new Float64Array(n);
  const y = new Float64Array(n);
  const bucket = SPAWN_MIN_GAP_M;
  const bw = Math.ceil((scene.w * CELL_M) / bucket) + 1;
  const bh = Math.ceil((scene.h * CELL_M) / bucket) + 1;
  const buckets: number[][] = Array.from({ length: bw * bh }, () => []);
  const gap2 = SPAWN_MIN_GAP_M * SPAWN_MIN_GAP_M;

  let placed = 0;
  const maxAttempts = SPAWN_MAX_ATTEMPTS_PER_GHOST * n;
  for (let attempt = 0; attempt < maxAttempts && placed < n; attempt++) {
    const cell = crowdCells[Math.floor(rand() * crowdCells.length)]!;
    const px = ((cell % scene.w) + rand()) * CELL_M;
    const py = (Math.floor(cell / scene.w) + rand()) * CELL_M;
    if (nearBaseWall(scene, px, py)) continue;
    const bx = Math.floor(px / bucket);
    const by = Math.floor(py / bucket);
    let clash = false;
    for (let j = by - 1; j <= by + 1 && !clash; j++) {
      for (let i = bx - 1; i <= bx + 1 && !clash; i++) {
        if (i < 0 || j < 0 || i >= bw || j >= bh) continue;
        for (const o of buckets[j * bw + i]!) {
          const dx = px - x[o]!;
          const dy = py - y[o]!;
          if (dx * dx + dy * dy < gap2) {
            clash = true;
            break;
          }
        }
      }
    }
    if (clash) continue;
    x[placed] = px;
    y[placed] = py;
    buckets[by * bw + bx]!.push(placed);
    placed++;
  }
  if (placed < n) return err(`The crowd zones fit only ${placed} ghosts at 0.6 m spacing. Try fewer ghosts.`);

  const v0 = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    v0[i] = Math.min(SPEED_MAX, Math.max(SPEED_MIN, SPEED_MEAN + SPEED_SD * normal(rand)));
  }
  return ok({ n, x, y, v0 });
}
