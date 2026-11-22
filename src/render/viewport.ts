import { CELL_M } from '../sim/params';

/** A rectangle of the canvas (CSS pixels) that shows the whole venue. */
export interface Viewport {
  x: number; // canvas rectangle
  y: number;
  w: number;
  h: number;
  scale: number; // CSS pixels per metre
  ox: number; // venue origin inside the rectangle
  oy: number;
}

export function fitViewport(x: number, y: number, w: number, h: number, cols: number, rows: number, pad = 16): Viewport {
  const worldW = cols * CELL_M;
  const worldH = rows * CELL_M;
  const scale = Math.max(1, Math.min((w - 2 * pad) / worldW, (h - 2 * pad) / worldH));
  return { x, y, w, h, scale, ox: (w - worldW * scale) / 2, oy: (h - worldH * scale) / 2 };
}

/** Canvas point to venue metres. */
export function toWorld(vp: Viewport, px: number, py: number): [number, number] {
  return [(px - vp.x - vp.ox) / vp.scale, (py - vp.y - vp.oy) / vp.scale];
}

export function contains(vp: Viewport, px: number, py: number): boolean {
  return px >= vp.x && py >= vp.y && px < vp.x + vp.w && py < vp.y + vp.h;
}

export function cellAtWorld(cols: number, rows: number, mx: number, my: number): number {
  const cx = Math.floor(mx / CELL_M);
  const cy = Math.floor(my / CELL_M);
  if (cx < 0 || cy < 0 || cx >= cols || cy >= rows) return -1;
  return cy * cols + cx;
}
