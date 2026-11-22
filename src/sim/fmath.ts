// Deterministic math. Only + - * / and Math.sqrt/floor/round are used, because
// those are exactly specified by ECMAScript. Math.exp, log, sin, cos, pow and hypot
// are implementation-approximated and must not appear in src/sim.

const LN2 = 0.6931471805599453;
const EXP_MIN = -40;
const EXP_MAX = 10;
const K_MIN = -58; // round(EXP_MIN / LN2) = -58
const K_MAX = 14;

// POW2[k - K_MIN] = 2^k, built by exact repeated halving and doubling.
const POW2 = new Float64Array(K_MAX - K_MIN + 1);
{
  POW2[-K_MIN] = 1;
  for (let k = 1; k <= K_MAX; k++) POW2[k - K_MIN] = POW2[k - 1 - K_MIN]! * 2;
  for (let k = -1; k >= K_MIN; k--) POW2[k - K_MIN] = POW2[k + 1 - K_MIN]! / 2;
}

/** exp(x) for x clamped to [-40, 10]. Relative error below 1e-13. */
export function fexp(x: number): number {
  if (x < EXP_MIN) x = EXP_MIN;
  else if (x > EXP_MAX) x = EXP_MAX;
  const k = Math.round(x / LN2);
  const r = x - k * LN2; // |r| <= ln2 / 2
  // Taylor series of exp(r) to degree 13 in Horner form.
  const p =
    1 +
    r *
      (1 +
        (r / 2) *
          (1 +
            (r / 3) *
              (1 +
                (r / 4) *
                  (1 +
                    (r / 5) *
                      (1 +
                        (r / 6) *
                          (1 +
                            (r / 7) *
                              (1 + (r / 8) * (1 + (r / 9) * (1 + (r / 10) * (1 + (r / 11) * (1 + (r / 12) * (1 + r / 13))))))))))));
  return p * POW2[k - K_MIN]!;
}

const S = 0.7071067811865476;
/** Eight fixed unit directions, used to separate coincident ghosts. */
export const DIR8_X = new Float64Array([1, S, 0, -S, -1, -S, 0, S]);
export const DIR8_Y = new Float64Array([0, S, 1, S, 0, -S, -1, -S]);

/** FNV-1a over the bit patterns of float64 arrays; used by the golden determinism test. */
export function hashFloat64(arrays: Float64Array[]): number {
  let h = 0x811c9dc5;
  for (const a of arrays) {
    const u = new Uint32Array(a.buffer, a.byteOffset, a.length * 2);
    for (let i = 0; i < u.length; i++) {
      h ^= u[i]!;
      h = Math.imul(h, 0x01000193);
    }
  }
  return h >>> 0;
}
