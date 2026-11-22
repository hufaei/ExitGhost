import { HASH_BUCKET_M } from './params';

/** Uniform bucket grid over active ghosts, rebuilt each step with a counting sort. */
export class SpatialHash {
  readonly bw: number;
  readonly bh: number;
  readonly start: Int32Array; // bucket b holds order[start[b] .. start[b + 1])
  readonly order: Int32Array;
  private readonly bucketOf: Int32Array;
  private readonly cursor: Int32Array;

  constructor(widthM: number, heightM: number, capacity: number) {
    this.bw = Math.ceil(widthM / HASH_BUCKET_M) + 1;
    this.bh = Math.ceil(heightM / HASH_BUCKET_M) + 1;
    this.start = new Int32Array(this.bw * this.bh + 1);
    this.order = new Int32Array(capacity);
    this.bucketOf = new Int32Array(capacity);
    this.cursor = new Int32Array(this.bw * this.bh);
  }

  bucketX(x: number): number {
    const b = Math.floor(x / HASH_BUCKET_M);
    return b < 0 ? 0 : b >= this.bw ? this.bw - 1 : b;
  }

  bucketY(y: number): number {
    const b = Math.floor(y / HASH_BUCKET_M);
    return b < 0 ? 0 : b >= this.bh ? this.bh - 1 : b;
  }

  rebuild(x: Float64Array, y: Float64Array, status: Uint8Array, n: number): void {
    const { start, order, bucketOf, bw } = this;
    start.fill(0);
    for (let i = 0; i < n; i++) {
      if (status[i]) continue;
      const b = this.bucketY(y[i]!) * bw + this.bucketX(x[i]!);
      bucketOf[i] = b;
      start[b + 1]!++;
    }
    for (let b = 0; b < start.length - 1; b++) start[b + 1] = start[b + 1]! + start[b]!;
    const cursor = this.cursor;
    cursor.set(start.subarray(0, cursor.length));
    for (let i = 0; i < n; i++) {
      if (status[i]) continue;
      order[cursor[bucketOf[i]!]!++] = i;
    }
  }
}
