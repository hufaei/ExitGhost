import type { Metrics } from '../sim/metrics';
import { CELL_M, DENSITY_CELL_CELLS, DT_S, GHOST_RADIUS_M, VORTEX_DENSITY } from '../sim/params';
import type { Run } from '../sim/run';
import { CRIMSON, FLOW, FLOW_DENSE, GHOST_RAMP } from './palette';
import type { Viewport } from './viewport';

const DENSITY_CELL_M = DENSITY_CELL_CELLS * CELL_M;
const FADE_S = 0.5;

export interface DrawOptions {
  time: number; // seconds of wall-clock animation time
  reducedMotion: boolean;
  showFlow: boolean;
  showAfterimage: boolean;
  possessed: number | null;
  flowLines: Float32Array[];
  unreachable?: number[]; // crowd cells with no path to an exit (editing only)
  cursorCell?: number; // keyboard cursor
}

/* ---------- ghost sprites ---------- */

let sprites: HTMLCanvasElement[] | null = null;
const SPRITE_PX = 64;

/** One sprite per heat level: a soft glow and a sheet-ghost body with a wavy hem. Eyes are drawn per ghost. */
function ghostSprites(): HTMLCanvasElement[] {
  if (sprites) return sprites;
  sprites = GHOST_RAMP.map(([r, g, b]) => {
    const c = document.createElement('canvas');
    c.width = c.height = SPRITE_PX;
    const x = c.getContext('2d')!;
    const m = SPRITE_PX / 2;
    const glow = x.createRadialGradient(m, m, 0, m, m, m);
    glow.addColorStop(0, `rgba(${r},${g},${b},0.55)`);
    glow.addColorStop(0.5, `rgba(${r},${g},${b},0.18)`);
    glow.addColorStop(1, `rgba(${r},${g},${b},0)`);
    x.fillStyle = glow;
    x.fillRect(0, 0, SPRITE_PX, SPRITE_PX);

    const bw = 26;
    const top = 14;
    const hem = 48;
    const scallop = bw / 3;
    x.beginPath();
    x.moveTo(m - bw / 2, hem);
    x.lineTo(m - bw / 2, top + bw / 2);
    x.arc(m, top + bw / 2, bw / 2, Math.PI, 0);
    x.lineTo(m + bw / 2, hem);
    for (let i = 0; i < 3; i++) {
      const x1 = m + bw / 2 - i * scallop;
      x.quadraticCurveTo(x1 - scallop / 2, hem + 8, x1 - scallop, hem);
    }
    x.closePath();
    const body = x.createLinearGradient(0, top, 0, hem);
    body.addColorStop(0, '#ffffff');
    body.addColorStop(1, `rgb(${r},${g},${b})`);
    x.fillStyle = body;
    x.fill();
    x.strokeStyle = `rgba(${r},${g},${b},0.95)`;
    x.lineWidth = 1.5;
    x.stroke();
    return c;
  });
  return sprites;
}
/* ---------- afterimage ---------- */

const afterCache = new WeakMap<Metrics, { canvas: HTMLCanvasElement; total: number }>();

function afterimageCanvas(m: Metrics): HTMLCanvasElement | null {
  const grid = m.afterimage;
  if (!grid) return null;
  let total = 0;
  let max = 0;
  for (let i = 0; i < grid.length; i++) {
    total += grid[i]!;
    if (grid[i]! > max) max = grid[i]!;
  }
  const hit = afterCache.get(m);
  if (hit && hit.total === total) return hit.canvas;
  const canvas = hit?.canvas ?? document.createElement('canvas');
  canvas.width = m.afterW;
  canvas.height = m.afterH;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(m.afterW, m.afterH);
  const lmax = Math.log(1 + max);
  for (let i = 0; i < grid.length; i++) {
    const v = grid[i]!;
    if (v === 0 || lmax === 0) continue;
    const t = Math.log(1 + v) / lmax; // 0..1
    // violet -> crimson -> amber -> white
    const r = Math.min(255, 90 + t * 330);
    const g = Math.min(255, Math.max(0, (t - 0.45) * 460));
    const b = Math.min(255, Math.max(0, 200 - t * 330) + Math.max(0, (t - 0.85) * 1700));
    const o = i * 4;
    img.data[o] = r;
    img.data[o + 1] = g;
    img.data[o + 2] = b;
    img.data[o + 3] = Math.min(255, 40 + t * 215);
  }
  ctx.putImageData(img, 0, 0);
  afterCache.set(m, { canvas, total });
  return canvas;
}

/* ---------- layers ---------- */

interface FlowPaths {
  lines: Float32Array[];
  scale: number;
  signature: number;
  calm: Path2D;
  dense: Path2D;
}
/** One entry per run, replaced when the layout, scale or crowded cells change, so nothing accumulates. */
const flowPaths = new WeakMap<Metrics, FlowPaths>();

/** Flow-line paths split by whether the segment lies in a crowded cell. Rebuilt only when that split changes. */
function flowPathsFor(vp: Viewport, run: Run, lines: Float32Array[]): FlowPaths {
  const m = run.metrics;
  let sig = 0;
  for (let dc = 0; dc < m.dw * m.dh; dc++) if (m.density(dc) >= VORTEX_DENSITY) sig = (Math.imul(sig, 31) + dc + 1) | 0;
  const hit = flowPaths.get(m);
  if (hit && hit.lines === lines && hit.scale === vp.scale && hit.signature === sig) return hit;
  const calm = new Path2D();
  const dense = new Path2D();
  const S = vp.scale;
  for (const line of lines) {
    for (let i = 0; i + 3 < line.length; i += 2) {
      const x0 = line[i]!;
      const y0 = line[i + 1]!;
      const dc = Math.floor(y0 / DENSITY_CELL_M) * m.dw + Math.floor(x0 / DENSITY_CELL_M);
      const p = m.density(dc) >= VORTEX_DENSITY ? dense : calm;
      p.moveTo(x0 * S, y0 * S);
      p.lineTo(line[i + 2]! * S, line[i + 3]! * S);
    }
  }
  const made = { lines, scale: vp.scale, signature: sig, calm, dense };
  flowPaths.set(m, made);
  return made;
}

function drawFlow(ctx: CanvasRenderingContext2D, vp: Viewport, run: Run, o: DrawOptions): void {
  const { calm, dense } = flowPathsFor(vp, run, o.flowLines);
  ctx.lineWidth = 1.4;
  ctx.lineCap = 'round';
  ctx.setLineDash([5, 11]);
  ctx.lineDashOffset = o.reducedMotion ? 0 : -o.time * 26;
  ctx.strokeStyle = FLOW;
  ctx.stroke(calm);
  ctx.strokeStyle = FLOW_DENSE;
  ctx.stroke(dense);
  ctx.setLineDash([]);
}

function drawVortices(ctx: CanvasRenderingContext2D, vp: Viewport, run: Run, o: DrawOptions): void {
  const m = run.metrics;
  const S = vp.scale;
  const hatch = hatchPattern(ctx);
  for (let dy = 0; dy < m.dh; dy++) {
    for (let dx = 0; dx < m.dw; dx++) {
      const dc = dy * m.dw + dx;
      const d = m.density(dc);
      if (d < VORTEX_DENSITY) continue;
      const cx = (dx + 0.5) * DENSITY_CELL_M * S;
      const cy = (dy + 0.5) * DENSITY_CELL_M * S;
      const severe = m.isSevere(dc);
      const pulse = severe && !o.reducedMotion ? 0.8 + 0.2 * Math.sin(o.time * 6) : 1;
      const a = Math.min(0.8, 0.18 + 0.12 * (d - VORTEX_DENSITY)) * pulse;
      const rad = (DENSITY_CELL_M * 1.15 + Math.min(1, (d - VORTEX_DENSITY) / 3) * 0.5) * S;
      const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, rad);
      g.addColorStop(0, `rgba(${CRIMSON},${a})`);
      g.addColorStop(0.6, `rgba(${CRIMSON},${a * 0.45})`);
      g.addColorStop(1, `rgba(${CRIMSON},0)`);
      ctx.fillStyle = g;
      ctx.fillRect(cx - rad, cy - rad, rad * 2, rad * 2);

      // Spiral arms: a rotating swirl whose speed follows the density.
      const spin = o.reducedMotion ? 0 : o.time * (1.4 + (d - VORTEX_DENSITY) * 0.5);
      ctx.strokeStyle = `rgba(255,120,140,${Math.min(0.85, a + 0.2)})`;
      ctx.lineWidth = 1.5;
      for (let k = 0; k < 3; k++) {
        const a0 = spin + (k * Math.PI * 2) / 3;
        ctx.beginPath();
        for (let t = 0; t <= 1; t += 0.1) {
          const ang = a0 + t * 2.1;
          const r = (0.18 + 0.62 * t) * DENSITY_CELL_M * S;
          const px = cx + Math.cos(ang) * r;
          const py = cy + Math.sin(ang) * r;
          if (t === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.stroke();
      }

      if (severe && hatch) {
        // Hatching, so severity does not rely on colour alone.
        ctx.save();
        ctx.beginPath();
        ctx.rect(dx * DENSITY_CELL_M * S, dy * DENSITY_CELL_M * S, DENSITY_CELL_M * S, DENSITY_CELL_M * S);
        ctx.clip();
        ctx.fillStyle = hatch;
        ctx.globalAlpha = 0.7 * pulse;
        ctx.fillRect(dx * DENSITY_CELL_M * S, dy * DENSITY_CELL_M * S, DENSITY_CELL_M * S, DENSITY_CELL_M * S);
        ctx.restore();
      }
    }
  }
}

let hatchCache: CanvasPattern | null = null;
function hatchPattern(ctx: CanvasRenderingContext2D): CanvasPattern | null {
  if (hatchCache) return hatchCache;
  const c = document.createElement('canvas');
  c.width = c.height = 8;
  const x = c.getContext('2d')!;
  x.strokeStyle = `rgba(${CRIMSON},0.9)`;
  x.lineWidth = 1.2;
  x.beginPath();
  x.moveTo(-1, 9);
  x.lineTo(9, -1);
  x.stroke();
  hatchCache = ctx.createPattern(c, 'repeat');
  return hatchCache;
}

const TAIL = GHOST_RAMP.map(([r, g, b]) => `rgba(${r},${g},${b},0.3)`);
const EYE = '#1a1030';
const TAU = Math.PI * 2;

function drawGhosts(ctx: CanvasRenderingContext2D, vp: Viewport, run: Run): void {
  const s = run.state;
  const m = run.metrics;
  const S = vp.scale;
  const sp = ghostSprites();
  const body = Math.max(16, GHOST_RADIUS_M * 2 * S * 2.7);
  const eyes = new Path2D();
  const mouths = new Path2D();
  ctx.lineCap = 'round';
  for (let i = 0; i < s.n; i++) {
    const x = s.x[i]!;
    const y = s.y[i]!;
    let alpha = 1;
    let size = body;
    if (s.status[i]) {
      const since = (s.step - s.exitStep[i]!) * DT_S;
      if (since >= FADE_S) continue;
      alpha = 1 - since / FADE_S;
      size = body * (0.4 + 0.6 * alpha);
    }
    const speed = Math.sqrt(s.vx[i]! * s.vx[i]! + s.vy[i]! * s.vy[i]!);
    const dc = Math.floor(y / DENSITY_CELL_M) * m.dw + Math.floor(x / DENSITY_CELL_M);
    const heat = Math.max(0, Math.min(1, (m.density(dc) - 1.5) / 3)) * Math.max(0, Math.min(1, 1.1 - speed / 0.9));
    const k = Math.round(heat * (sp.length - 1));
    const px = x * S;
    const py = y * S;
    const ux = speed > 0.15 ? s.vx[i]! / speed : 0;
    const uy = speed > 0.15 ? s.vy[i]! / speed : 0;
    if (!s.status[i] && speed > 0.15) {
      const len = Math.min(0.9, speed * 0.32) * S;
      ctx.strokeStyle = TAIL[k]!;
      ctx.lineWidth = Math.max(2, GHOST_RADIUS_M * S * 1.2);
      ctx.beginPath();
      ctx.moveTo(px, py);
      ctx.lineTo(px - ux * len, py - uy * len);
      ctx.stroke();
    }
    ctx.globalAlpha = alpha;
    ctx.drawImage(sp[k]!, px - size / 2, py - size / 2, size, size);
    ctx.globalAlpha = 1;
    if (!s.status[i]) {
      // Eyes look where the spirit is heading. Squeezed spirits open their eyes wide and gasp.
      const scared = heat > 0.45;
      const er = size * (scared ? 0.085 : 0.06);
      const ex = px + ux * size * 0.03;
      const ey = py - size * 0.0625 + uy * size * 0.03;
      eyes.moveTo(ex - size * 0.094 + er, ey);
      eyes.arc(ex - size * 0.094, ey, er, 0, TAU);
      eyes.moveTo(ex + size * 0.094 + er, ey);
      eyes.arc(ex + size * 0.094, ey, er, 0, TAU);
      if (scared) {
        const mr = size * 0.05;
        mouths.moveTo(ex + mr, ey + size * 0.14);
        mouths.ellipse(ex, ey + size * 0.14, mr, mr * 1.4, 0, 0, TAU);
      }
    }
  }
  ctx.fillStyle = EYE;
  ctx.fill(eyes);
  ctx.fill(mouths);
}
function drawPossession(ctx: CanvasRenderingContext2D, vp: Viewport, run: Run, o: DrawOptions): void {
  if (o.possessed === null || o.possessed >= run.state.n) return;
  const i = o.possessed;
  const px = run.state.x[i]! * vp.scale;
  const py = run.state.y[i]! * vp.scale;
  const pulse = o.reducedMotion ? 0 : (o.time * 1.6) % 1;
  ctx.lineWidth = 2;
  ctx.strokeStyle = '#ffe9a8';
  ctx.beginPath();
  ctx.arc(px, py, 0.55 * vp.scale, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = `rgba(255,233,168,${0.6 * (1 - pulse)})`;
  ctx.beginPath();
  ctx.arc(px, py, (0.55 + pulse * 0.9) * vp.scale, 0, Math.PI * 2);
  ctx.stroke();
}

function drawUnreachable(ctx: CanvasRenderingContext2D, vp: Viewport, cells: number[], cols: number): void {
  const s = vp.scale * CELL_M;
  const hatch = hatchPattern(ctx);
  ctx.fillStyle = `rgba(${CRIMSON},0.28)`;
  for (const c of cells) ctx.fillRect((c % cols) * s, Math.floor(c / cols) * s, s, s);
  if (hatch) {
    ctx.fillStyle = hatch;
    for (const c of cells) ctx.fillRect((c % cols) * s, Math.floor(c / cols) * s, s, s);
  }
}

/** Everything that changes from frame to frame for one run, drawn over the cached blueprint. */
export function drawRun(ctx: CanvasRenderingContext2D, vp: Viewport, run: Run, o: DrawOptions): void {
  ctx.save();
  ctx.beginPath();
  ctx.rect(vp.x, vp.y, vp.w, vp.h);
  ctx.clip();
  ctx.translate(vp.x + vp.ox, vp.y + vp.oy);

  if (o.unreachable && o.unreachable.length > 0) drawUnreachable(ctx, vp, o.unreachable, run.layout.w);
  if (o.showAfterimage) {
    const img = afterimageCanvas(run.metrics);
    if (img) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.imageSmoothingEnabled = true;
      ctx.filter = 'blur(1.5px)';
      ctx.drawImage(img, 0, 0, run.layout.w * CELL_M * vp.scale, run.layout.h * CELL_M * vp.scale);
      ctx.restore();
    }
  }
  if (o.showFlow && !o.showAfterimage) drawFlow(ctx, vp, run, o);
  drawVortices(ctx, vp, run, o);
  drawGhosts(ctx, vp, run);
  drawPossession(ctx, vp, run, o);

  if (o.cursorCell !== undefined && o.cursorCell >= 0) {
    const s = vp.scale * CELL_M;
    const cx = (o.cursorCell % run.layout.w) * s;
    const cy = Math.floor(o.cursorCell / run.layout.w) * s;
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2;
    ctx.setLineDash([3, 3]);
    ctx.strokeRect(cx - 1, cy - 1, s + 2, s + 2);
    ctx.setLineDash([]);
  }
  ctx.restore();
}
