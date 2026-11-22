import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { fexp } from '../../src/sim/fmath';
import { mulberry32 } from '../../src/sim/rng';

describe('fexp', () => {
  it('matches Math.exp to 1e-12 relative error over the used range', () => {
    fc.assert(
      fc.property(fc.double({ min: -40, max: 10, noNaN: true }), (x) => {
        expect(Math.abs(fexp(x) / Math.exp(x) - 1)).toBeLessThan(1e-12);
      }),
      { numRuns: 500 },
    );
  });

  it('clamps outside the range instead of overflowing', () => {
    expect(Number.isFinite(fexp(1e9))).toBe(true);
    expect(fexp(-1e9)).toBeGreaterThan(0);
  });
});

describe('mulberry32', () => {
  it('is reproducible and stays in [0, 1)', () => {
    const a = mulberry32(42);
    const b = mulberry32(42);
    for (let i = 0; i < 1000; i++) {
      const v = a();
      expect(v).toBe(b());
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
  });
});

describe('engine-dependent functions', () => {
  it('src/sim never calls Math.exp, log, pow, hypot, random, or trigonometry', () => {
    const banned = /Math\.(exp|log|log2|log10|log1p|expm1|pow|hypot|sin|cos|tan|atan|atan2|asin|acos|sinh|cosh|tanh|cbrt|random)\b|Date\.now|performance\.now|\*\*/;
    const dir = join(__dirname, '../../src/sim');
    for (const f of readdirSync(dir).filter((n) => n.endsWith('.ts'))) {
      const code = readFileSync(join(dir, f), 'utf8')
        .split('\n')
        .filter((line) => !line.trim().startsWith('//') && !line.trim().startsWith('*') && !line.trim().startsWith('/*'))
        .join('\n');
      expect(banned.test(code), `${f} uses a banned function`).toBe(false);
    }
  });
});
