import { EXIT, WALL, type Layout } from '../sim/grid';
import { CELL_M } from '../sim/params';
import type { Scene } from '../sim/scene';
import { BG, BG_GLOW, CROWD_EDGE, CROWD_FILL, FLOOR, GRID_MAJOR, GRID_MINOR, INK_STRUCTURAL, INK_USER, PORTAL, WEB } from './palette';
import { themeFor } from './theme';
import type { Viewport } from './viewport';

type Kind = 'structural' | 'partition' | 'user';

function wallKind(scene: Scene, c: number): Kind {
  if (scene.structural[c]) return 'structural';
  if (scene.partitionOf[c]! >= 0) return 'partition';
  return 'user';
}

/** Isolated 2 x 2 blocks of wall (pillars) are drawn as gravestones. Returns top-left cell -> kind. */
function findStones(scene: Scene, layout: Layout): Map<number, Kind> {
  const { w, h } = layout;
  const seen = new Uint8Array(w * h);
  const stones = new Map<number, Kind>();
  for (let start = 0; start < w * h; start++) {
    if (seen[start] || layout.kind[start] !== WALL) continue;
    const comp: number[] = [];
    const stack = [start];
    seen[start] = 1;
    while (stack.length > 0 && comp.length <= 5) {
      const c = stack.pop()!;
      comp.push(c);
      const x = c % w;
      for (const nb of [x > 0 ? c - 1 : -1, x < w - 1 ? c + 1 : -1, c >= w ? c - w : -1, c + w < w * h ? c + w : -1]) {
        if (nb >= 0 && !seen[nb] && layout.kind[nb] === WALL) {
          seen[nb] = 1;
          stack.push(nb);
        }
      }
    }
    if (comp.length !== 4) continue;
    const xs = comp.map((c) => c % w);
    const ys = comp.map((c) => Math.floor(c / w));
    if (Math.max(...xs) - Math.min(...xs) === 1 && Math.max(...ys) - Math.min(...ys) === 1) {
      const topLeft = Math.min(...ys) * w + Math.min(...xs);
      stones.set(topLeft, wallKind(scene, topLeft));
    }
  }
  return stones;
}

/** A cobweb with its corner at the origin, reaching along +x and +y. */
function web(ctx: CanvasRenderingContext2D, radius: number): void {
  const spokes = 5;
  const pts = (r: number) => Array.from({ length: spokes }, (_, i) => [Math.cos((i * Math.PI) / 2 / (spokes - 1)) * r, Math.sin((i * Math.PI) / 2 / (spokes - 1)) * r] as const);
  ctx.beginPath();
  for (const [x, y] of pts(radius)) {
    ctx.moveTo(0, 0);
    ctx.lineTo(x, y);
  }
  for (const f of [0.3, 0.55, 0.8]) {
    const p = pts(radius * f);
    for (let i = 0; i + 1 < p.length; i++) {
      const [ax, ay] = p[i]!;
      const [bx, by] = p[i + 1]!;
      ctx.moveTo(ax, ay);
      ctx.quadraticCurveTo((ax + bx) * 0.42, (ay + by) * 0.42, bx, by); // sags towards the corner
    }
  }
  ctx.stroke();
}

/** Draws the static venue (background, grid, walls, crowd zones, exits) into a canvas the size of the viewport. */
export function renderBlueprint(scene: Scene, layout: Layout, vp: Viewport, dpr: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(vp.w * dpr);
  canvas.height = Math.ceil(vp.h * dpr);
  const ctx = canvas.getContext('2d')!;
  ctx.scale(dpr, dpr);
  const theme = themeFor(scene.id);
  const INK: Record<Kind, string> = { structural: INK_STRUCTURAL, partition: theme.partition, user: INK_USER };
  const FILL: Record<Kind, string> = { structural: 'rgba(233,225,205,0.12)', partition: theme.partitionFill, user: 'rgba(185,140,255,0.18)' };
  const WIDTH: Record<Kind, number> = { structural: 2.6, partition: 2, user: 2 };
  const s = vp.scale * CELL_M; // pixels per cell
  const { w, h } = layout;

  // Night sky behind the plan, with a soft glow in the middle.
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
  ctx.fillStyle = FLOOR;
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

  // Pillars become gravestones.
  const stones = findStones(scene, layout);
  const stoneCells = new Set<number>();
  for (const tl of stones.keys()) for (const c of [tl, tl + 1, tl + w, tl + w + 1]) stoneCells.add(c);

  // Walls: tinted fill, bright ink on every edge that faces open floor.
  const edges: Record<Kind, Path2D> = { structural: new Path2D(), partition: new Path2D(), user: new Path2D() };
  for (let c = 0; c < w * h; c++) {
    if (layout.kind[c] !== WALL || stoneCells.has(c)) continue;
    const kind = wallKind(scene, c);
    const x = c % w;
    const y = Math.floor(c / w);
    ctx.fillStyle = FILL[kind];
    ctx.fillRect(x * s, y * s, s, s);
    if (kind === 'partition' && theme.leafy) {
      // Hedge leaves, scattered the same way every time.
      ctx.fillStyle = 'rgba(160,235,95,0.6)';
      for (let k = 0; k < 3; k++) {
        const hsh = Math.imul(c * 3 + k + 1, 2654435761) >>> 0;
        ctx.beginPath();
        ctx.arc(x * s + ((hsh & 255) / 255) * s, y * s + (((hsh >>> 8) & 255) / 255) * s, Math.max(1.2, s * 0.13), 0, Math.PI * 2);
        ctx.fill();
      }
    }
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

  for (const [tl, kind] of stones) {
    const x = (tl % w) * s;
    const y = Math.floor(tl / w) * s;
    const sz = 2 * s;
    const pad = sz * 0.08;
    ctx.beginPath();
    ctx.moveTo(x + pad, y + sz - pad);
    ctx.lineTo(x + pad, y + sz / 2);
    ctx.arc(x + sz / 2, y + sz / 2, sz / 2 - pad, Math.PI, 0);
    ctx.lineTo(x + sz - pad, y + sz - pad);
    ctx.closePath();
    ctx.fillStyle = FILL[kind];
    ctx.fill();
    ctx.shadowColor = INK[kind];
    ctx.shadowBlur = 5;
    ctx.strokeStyle = INK[kind];
    ctx.lineWidth = WIDTH[kind];
    ctx.stroke();
    ctx.shadowBlur = 0;
    ctx.lineWidth = 1.2;
    ctx.beginPath(); // two engraved lines
    ctx.moveTo(x + sz * 0.3, y + sz * 0.42);
    ctx.lineTo(x + sz * 0.7, y + sz * 0.42);
    ctx.moveTo(x + sz * 0.34, y + sz * 0.58);
    ctx.lineTo(x + sz * 0.66, y + sz * 0.58);
    ctx.stroke();
  }

  // The outer shell, a little heavier than interior structure.
  ctx.strokeStyle = INK_STRUCTURAL;
  ctx.lineWidth = 3;
  ctx.strokeRect(0, 0, w * s, h * s);

  // Cobwebs in the four corners.
  ctx.strokeStyle = WEB;
  ctx.lineWidth = 0.9;
  for (const [cx, cy, sx, sy] of [
    [0, 0, 1, 1],
    [w * s, 0, -1, 1],
    [0, h * s, 1, -1],
    [w * s, h * s, -1, -1],
  ] as const) {
    ctx.save();
    ctx.translate(cx + sx * s, cy + sy * s);
    ctx.scale(sx, sy);
    web(ctx, s * 7);
    ctx.restore();
  }

  // Exit portals: witchfire.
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
    const gx = horizontal ? cx : exit.side === 'W' ? x1 : x0;
    const gy = horizontal ? (exit.side === 'N' ? y1 : y0) : cy;
    const rad = Math.max(x1 - x0, y1 - y0) * 0.9 + depth;
    const g = ctx.createRadialGradient(gx, gy, 0, gx, gy, rad);
    g.addColorStop(0, 'rgba(93,255,154,0.42)');
    g.addColorStop(1, 'rgba(93,255,154,0)');
    ctx.fillStyle = g;
    ctx.fillRect(gx - rad, gy - rad, rad * 2, rad * 2);
    ctx.shadowColor = PORTAL;
    ctx.shadowBlur = 16;
    ctx.fillStyle = 'rgba(93,255,154,0.92)';
    ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
    ctx.shadowBlur = 0;
    ctx.fillStyle = PORTAL;
    ctx.font = `${Math.max(13, vp.scale * 0.95)}px 'IM Fell English', Georgia, serif`;
    ctx.textAlign = horizontal ? 'center' : exit.side === 'W' ? 'left' : 'right';
    ctx.textBaseline = 'middle';
    const tx = horizontal ? cx : exit.side === 'W' ? x1 + 12 : x0 - 12;
    const ty = horizontal ? (exit.side === 'N' ? y1 + 18 : y0 - 18) : cy;
    ctx.fillText(`EXIT ${exit.id}`, tx, ty);
  }
  ctx.restore();
  return canvas;
}
