import { desiredDirection, type FlowField } from '../sim/flowField';
import { EXIT, type Layout } from '../sim/grid';
import { CELL_M } from '../sim/params';

const STEP_M = 0.3;
const MAX_POINTS = 140;

/**
 * Streamlines along the flow field, as flat [x0, y0, x1, y1, ...] arrays in metres.
 * Seeded on a coarse grid; a seed is skipped when an earlier line already covers its cell.
 */
export function traceFlowLines(field: FlowField, layout: Layout): Float32Array[] {
  const { w, h } = layout;
  const covered = new Uint8Array(w * h);
  const out: Float32Array[] = [];
  const dir = new Float64Array(2);
  const SPACING = 3;
  for (let sy = 1; sy < h; sy += SPACING) {
    for (let sx = 1; sx < w; sx += SPACING) {
      const seed = sy * w + sx;
      if (covered[seed] || field.cost[seed] === Infinity || layout.kind[seed] === EXIT) continue;
      let x = (sx + 0.5) * CELL_M;
      let y = (sy + 0.5) * CELL_M;
      const pts: number[] = [x, y];
      for (let k = 0; k < MAX_POINTS; k++) {
        desiredDirection(field, x, y, dir);
        if (dir[0] === 0 && dir[1] === 0) break;
        x += dir[0]! * STEP_M;
        y += dir[1]! * STEP_M;
        const cx = Math.floor(x / CELL_M);
        const cy = Math.floor(y / CELL_M);
        if (cx < 0 || cy < 0 || cx >= w || cy >= h) break;
        const c = cy * w + cx;
        pts.push(x, y);
        covered[c] = 1;
        if (layout.kind[c] === EXIT) break;
      }
      if (pts.length >= 8) out.push(Float32Array.from(pts));
    }
  }
  return out;
}
