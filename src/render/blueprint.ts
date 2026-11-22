import { EXIT, WALL, type Layout } from '../sim/grid';
import { CELL_M } from '../sim/params';
import type { Scene } from '../sim/scene';
import {
  BG,
  BG_GLOW,
  CROWD_EDGE,
  CROWD_FILL,
  GRID_MAJOR,
  GRID_MINOR,
  INK_PARTITION,
  INK_STRUCTURAL,
  INK_USER,
  PORTAL,
} from './palette';
import type { Viewport } from './viewport';

type Kind = 'structural' | 'partition' | 'user';

function wallKind(scene: Scene, c: number): Kind {
  if (scene.structural[c]) return 'structural';
  if (scene.partitionOf[c]! >= 0) return 'partition';
  return 'user';
}

const INK: Record<Kind, string> = { structural: INK_STRUCTURAL, partition: INK_PARTITION, user: INK_USER };
const WIDTH: Record<Kind, number> = { structural: 2.6, partition: 2, user: 2 };

/** Draws the static venue (background, grid, walls, crowd zones, exits) into a canvas the size of the viewport. */
export function renderBlueprint(scene: Scene, layout: Layout, vp: Viewport, dpr: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(vp.w * dpr);
  canvas.height = Math.ceil(vp.h * dpr);
  const ctx = canvas.getContext('2d')!;
  ctx.scale(dpr, dpr);
  const s = vp.scale * CELL_M; // pixels per cell
  const { w, h } = layout;

  // Background with a soft centre glow.
  ctx.fillStyle = BG;
  ctx.fillRect(0, 0, vp.w, vp.h);
  const glow = ctx.createRadialGradient(vp.w / 2, vp.h / 2, 0, vp.w / 2, vp.h / 2, Math.max(vp.w, vp.h) * 0.7);
  glow.addColorStop(0, BG_GLOW);
  glow.addColorStop(1, BG);
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, vp.w, vp.h);

  ctx.save();
  ctx.translate(vp.ox, vp.oy);

  // Floor plate and grid: faint lines every metre, stronger every 5 m.
  ctx.fillStyle = 'rgba(14,26,44,0.85)';
  ctx.fillRect(0, 0, w * s, h * s);
  const metres = (w * CELL_M) | 0;
  const metresY = (h * CELL_M) | 0;
  for (let m = 0; m <= metres; m++) {
    ctx.strokeStyle = m % 5 === 0 ? GRID_MAJOR : GRID_MINOR;
    ctx.lineWidth = m % 5 === 0 ? 1 : 0.6;
    ctx.beginPath();
    ctx.moveTo(m * vp.scale, 0);
    ctx.lineTo(m * vp.scale, h * s);
    ctx.stroke();
  }
  for (let m = 0; m <= metresY; m++) {
    ctx.strokeStyle = m % 5 === 0 ? GRID_MAJOR : GRID_MINOR;
    ctx.lineWidth = m % 5 === 0 ? 1 : 0.6;
    ctx.beginPath();
    ctx.moveTo(0, m * vp.scale);
    ctx.lineTo(w * s, m * vp.scale);
    ctx.stroke();
  }

  // Crowd zones: faint fill, dashed boundary.
  ctx.fillStyle = CROWD_FILL;
  for (let c = 0; c < w * h; c++) {
    if (scene.crowd[c] && layout.kind[c] !== WALL) ctx.fillRect((c % w) * s, Math.floor(c / w) * s, s, s);
  }
  ctx.strokeStyle = CROWD_EDGE;
  ctx.lineWidth = 1;
  ctx.setLineDash([4, 4]);
  ctx.beginPath();
  for (let c = 0; c < w * h; c++) {
    if (!scene.crowd[c]) continue;
    const x = c % w;
    const y = Math.floor(c / w);
    if (x === 0 || !scene.crowd[c - 1]!) (ctx.moveTo(x * s, y * s), ctx.lineTo(x * s, (y + 1) * s));
    if (x === w - 1 || !scene.crowd[c + 1]!) (ctx.moveTo((x + 1) * s, y * s), ctx.lineTo((x + 1) * s, (y + 1) * s));
    if (y === 0 || !scene.crowd[c - w]!) (ctx.moveTo(x * s, y * s), ctx.lineTo((x + 1) * s, y * s));
    if (y === h - 1 || !scene.crowd[c + w]!) (ctx.moveTo(x * s, (y + 1) * s), ctx.lineTo((x + 1) * s, (y + 1) * s));
  }
  ctx.stroke();
  ctx.setLineDash([]);

  // Walls: tinted fill, bright ink on every edge that faces open floor.
  const edges: Record<Kind, Path2D> = { structural: new Path2D(), partition: new Path2D(), user: new Path2D() };
  for (let c = 0; c < w * h; c++) {
    if (layout.kind[c] !== WALL) continue;
    const kind = wallKind(scene, c);
    const x = c % w;
    const y = Math.floor(c / w);
    ctx.fillStyle = kind === 'structural' ? 'rgba(143,216,255,0.13)' : kind === 'partition' ? 'rgba(231,182,107,0.14)' : 'rgba(201,167,255,0.16)';
    ctx.fillRect(x * s, y * s, s, s);
    const open = (nx: number, ny: number) => nx >= 0 && ny >= 0 && nx < w && ny < h && layout.kind[ny * w + nx] !== WALL;
    const p = edges[kind];
    if (open(x - 1, y)) (p.moveTo(x * s, y * s), p.lineTo(x * s, (y + 1) * s));
    if (open(x + 1, y)) (p.moveTo((x + 1) * s, y * s), p.lineTo((x + 1) * s, (y + 1) * s));
    if (open(x, y - 1)) (p.moveTo(x * s, y * s), p.lineTo((x + 1) * s, y * s));
    if (open(x, y + 1)) (p.moveTo(x * s, (y + 1) * s), p.lineTo((x + 1) * s, (y + 1) * s));
  }
  ctx.lineCap = 'round';
  for (const kind of ['partition', 'user', 'structural'] as Kind[]) {
    ctx.shadowColor = INK[kind];
    ctx.shadowBlur = 5;
    ctx.strokeStyle = INK[kind];
    ctx.lineWidth = WIDTH[kind];
    ctx.stroke(edges[kind]);
  }
  ctx.shadowBlur = 0;

  // The outer shell, a little heavier than interior structure.
  ctx.strokeStyle = INK_STRUCTURAL;
  ctx.lineWidth = 3;
  ctx.strokeRect(0, 0, w * s, h * s);

  // Exit portals.
  for (const exit of scene.exits) {
    const cells: number[] = [];
    for (let c = 0; c < w * h; c++) if (layout.exitOf[c] === exit.index && layout.kind[c] === EXIT) cells.push(c);
    if (cells.length === 0) continue;
    const xs = cells.map((c) => c % w);
    const ys = cells.map((c) => Math.floor(c / w));
    const x0 = Math.min(...xs) * s;
    const y0 = Math.min(...ys) * s;
    const x1 = (Math.max(...xs) + 1) * s;
    const y1 = (Math.max(...ys) + 1) * s;
    const cx = (x0 + x1) / 2;
    const cy = (y0 + y1) / 2;
    const horizontal = exit.axis === 'x';
    const depth = Math.max(10, vp.scale * 1.6);
    // Glow spilling into the venue.
    const gx = horizontal ? cx : exit.side === 'W' ? x1 : x0;
    const gy = horizontal ? (exit.side === 'N' ? y1 : y0) : cy;
    const rad = Math.max(x1 - x0, y1 - y0) * 0.9 + depth;
    const g = ctx.createRadialGradient(gx, gy, 0, gx, gy, rad);
    g.addColorStop(0, 'rgba(57,255,180,0.38)');
    g.addColorStop(1, 'rgba(57,255,180,0)');
    ctx.fillStyle = g;
    ctx.fillRect(gx - rad, gy - rad, rad * 2, rad * 2);
    ctx.shadowColor = PORTAL;
    ctx.shadowBlur = 14;
    ctx.fillStyle = 'rgba(57,255,180,0.9)';
    ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
    ctx.shadowBlur = 0;
    ctx.fillStyle = PORTAL;
    ctx.font = `600 ${Math.max(11, vp.scale * 0.8)}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const tx = horizontal ? cx : exit.side === 'W' ? x1 + 34 : x0 - 34;
    const ty = horizontal ? (exit.side === 'N' ? y1 + 18 : y0 - 18) : cy;
    ctx.fillText(`EXIT ${exit.id}`, tx, ty);
  }
  ctx.restore();
  return canvas;
}
