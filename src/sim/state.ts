export interface SimState {
  step: number; // integer; simulated time is step * DT_S
  n: number;
  active: number;
  x: Float64Array;
  y: Float64Array;
  vx: Float64Array;
  vy: Float64Array;
  ax: Float64Array; // scratch: all forces are computed before any ghost moves
  ay: Float64Array;
  v0: Float64Array; // preferred speed
  status: Uint8Array; // 0 active, 1 evacuated
  exitId: Int8Array; // exit index, -1 while active
  exitStep: Int32Array;
  waitSteps: Int32Array; // steps spent below SEVERE_SPEED
}

export function createState(n: number, x: Float64Array, y: Float64Array, v0: Float64Array): SimState {
  return {
    step: 0,
    n,
    active: n,
    x: x.slice(),
    y: y.slice(),
    vx: new Float64Array(n),
    vy: new Float64Array(n),
    ax: new Float64Array(n),
    ay: new Float64Array(n),
    v0: v0.slice(),
    status: new Uint8Array(n),
    exitId: new Int8Array(n).fill(-1),
    exitStep: new Int32Array(n),
    waitSteps: new Int32Array(n),
  };
}
