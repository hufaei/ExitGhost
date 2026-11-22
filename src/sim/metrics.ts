import {
  CELL_M,
  DENSITY_CELL_CELLS,
  DENSITY_SMOOTHING_S,
  DT_S,
  MIN_DENSITY_AREA_M2,
  SEVERE_DENSITY,
  SEVERE_SPEED,
} from './params';
import { WALL, type Layout } from './grid';
import type { SimState } from './state';

const DENSITY_CELL_M = DENSITY_CELL_CELLS * CELL_M;
const ALPHA = DT_S / DENSITY_SMOOTHING_S;
export const AFTERIMAGE_SCALE = 2; // afterimage cells per navigation cell edge (0.25 m)

export interface RunReport {
  n: number;
  step: number;
  clearStep: number | null; // step when the last ghost evacuated, null if not cleared
  remaining: number;
  peakDensity: number; // ghosts/m^2, smoothed
  severeSteps: number;
  exitUsage: number[]; // ghosts per exit index
}

/** Per-step density, congestion, and optional afterimage bookkeeping. */
export class Metrics {
  readonly dw: number;
  readonly dh: number;
  readonly area: Float64Array; // floor area per density cell (m^2)
  readonly emaCount: Float64Array; // smoothed ghost count per density cell
  private readonly emaSpeed: Float64Array; // smoothed sum of speeds
  private readonly cnt: Float64Array;
  private readonly spd: Float64Array;
  readonly afterimage: Uint32Array | null;
  readonly afterW: number;
  readonly afterH: number;
  peakDensity = 0;
  severeSteps = 0;
  severeNow = false;
  private currentPeak = 0;
  clearStep: number | null = null;

  constructor(layout: Layout, withAfterimage: boolean) {
    this.dw = Math.ceil((layout.w * CELL_M) / DENSITY_CELL_M);
    this.dh = Math.ceil((layout.h * CELL_M) / DENSITY_CELL_M);
    const nd = this.dw * this.dh;
    this.area = new Float64Array(nd);
    for (let y = 0; y < layout.h; y++) {
      for (let x = 0; x < layout.w; x++) {
        if (layout.kind[y * layout.w + x] === WALL) continue;
        const dc = Math.floor((y * CELL_M) / DENSITY_CELL_M) * this.dw + Math.floor((x * CELL_M) / DENSITY_CELL_M);
        this.area[dc]! += CELL_M * CELL_M;
      }
    }
    for (let i = 0; i < nd; i++) if (this.area[i]! < MIN_DENSITY_AREA_M2) this.area[i] = MIN_DENSITY_AREA_M2;
    this.emaCount = new Float64Array(nd);
    this.emaSpeed = new Float64Array(nd);
    this.cnt = new Float64Array(nd);
    this.spd = new Float64Array(nd);
    this.afterW = layout.w * AFTERIMAGE_SCALE;
    this.afterH = layout.h * AFTERIMAGE_SCALE;
    this.afterimage = withAfterimage ? new Uint32Array(this.afterW * this.afterH) : null;
  }

  /** The highest smoothed density right now, for the drone. */
  peakNow(): number {
    return this.currentPeak;
  }

  /** Smoothed density of one density cell in ghosts/m^2. */
  density(dc: number): number {
    return this.emaCount[dc]! / this.area[dc]!;
  }

  /** Smoothed mean speed of one density cell, or -1 when it holds no ghosts. */
  meanSpeed(dc: number): number {
    const c = this.emaCount[dc]!;
    return c > 1e-6 ? this.emaSpeed[dc]! / c : -1;
  }

  isSevere(dc: number): boolean {
    const c = this.emaCount[dc]!;
    return c > 1e-6 && c / this.area[dc]! >= SEVERE_DENSITY && this.emaSpeed[dc]! / c < SEVERE_SPEED;
  }

  /** Call once after each simulation step. */
  update(s: SimState): void {
    const { cnt, spd, emaCount, emaSpeed, dw } = this;
    cnt.fill(0);
    spd.fill(0);
    const after = this.afterimage;
    const scale = AFTERIMAGE_SCALE / CELL_M;
    for (let i = 0; i < s.n; i++) {
      if (s.status[i]) continue;
      const x = s.x[i]!;
      const y = s.y[i]!;
      const dc = Math.floor(y / DENSITY_CELL_M) * dw + Math.floor(x / DENSITY_CELL_M);
      cnt[dc]!++;
      spd[dc]! += Math.sqrt(s.vx[i]! * s.vx[i]! + s.vy[i]! * s.vy[i]!);
      if (after) after[Math.floor(y * scale) * this.afterW + Math.floor(x * scale)]!++;
    }
    let severe = false;
    let cur = 0;
    for (let dc = 0; dc < cnt.length; dc++) {
      emaCount[dc] = emaCount[dc]! + (cnt[dc]! - emaCount[dc]!) * ALPHA;
      emaSpeed[dc] = emaSpeed[dc]! + (spd[dc]! - emaSpeed[dc]!) * ALPHA;
      const d = emaCount[dc]! / this.area[dc]!;
      if (d > this.peakDensity) this.peakDensity = d;
      if (d > cur) cur = d;
      if (this.isSevere(dc)) severe = true;
    }
    this.severeNow = severe;
    this.currentPeak = cur;
    if (severe) this.severeSteps++;
    if (s.active === 0 && this.clearStep === null) this.clearStep = s.step;
  }
}
