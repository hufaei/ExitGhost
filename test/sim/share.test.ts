import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { SCENES } from '../../src/scenes';
import { emptyEdits, normalizeEdits } from '../../src/sim/layout';
import { decodeShare, encodeShare } from '../../src/sim/share';
import { opArb, replay } from '../helpers';

const b64url = (s: string) => btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const enc = (obj: unknown) => '#v1.' + b64url(JSON.stringify(obj));

describe('share links (design Property 9)', () => {
  it('round-trips valid layouts, including every random edit sequence on a preset', () => {
    fc.assert(
      fc.property(fc.constantFrom(...SCENES), fc.array(opArb, { maxLength: 30 }), fc.constantFrom(200, 300, 400), fc.nat(2 ** 31), (scene, ops, n, seed) => {
        const edits = replay(scene, ops);
        const hash = encodeShare({ scene: scene.id, n, seed, edits });
        const back = decodeShare(hash, SCENES);
        expect(back.ok).toBe(true);
        if (back.ok) expect(back.value).toEqual({ scene: scene.id, n, seed, edits: normalizeEdits(edits) });
      }),
    );
  });

  it('never throws on arbitrary strings', () => {
    fc.assert(
      fc.property(fc.string({ maxLength: 200 }), (s) => {
        expect(() => decodeShare(s, SCENES)).not.toThrow();
        expect(() => decodeShare('#v1.' + s, SCENES)).not.toThrow();
      }),
      { numRuns: 300 },
    );
  });

  it('never throws on well-formed encodings of arbitrary JSON, so field validation is reached', () => {
    fc.assert(
      fc.property(fc.jsonValue(), (v) => {
        expect(() => decodeShare(enc(v), SCENES)).not.toThrow();
      }),
      { numRuns: 300 },
    );
  });

  const good = { s: 'ballroom', n: 200, k: 5, a: [], r: [], w: {} };

  it('accepts a hand-built good payload', () => {
    expect(decodeShare(enc(good), SCENES).ok).toBe(true);
  });

  const bad: [string, unknown, RegExp][] = [
    ['an unknown scene', { ...good, s: 'castle' }, /venue/],
    ['an unsupported ghost count', { ...good, n: 7 }, /ghost count/],
    ['a fractional seed', { ...good, k: 1.5 }, /seed/],
    ['non-integer walls', { ...good, a: ['x'] }, /wall data/],
    ['a wall on an exit cell', { ...good, a: [20 * 64 + 63] }, /exit/],
    ['a structural cell in the removed list', { ...good, r: [3 * 64 + 16] }, /not a partition/],
    ['an illegal exit width', { ...good, w: { A: 99 } }, /width/],
    ['an unknown exit', { ...good, w: { Z: 3 } }, /Unknown exit/],
    ['null', null, /damaged/],
  ];
  for (const [name, payload, why] of bad) {
    it(`rejects ${name}`, () => {
      const r = decodeShare(enc(payload), SCENES);
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.error).toMatch(why);
    });
  }

  it('rejects unknown versions, empty input and oversized input', () => {
    expect(decodeShare('', SCENES).ok).toBe(false);
    expect(decodeShare('#v9.abc', SCENES).ok).toBe(false);
    expect(decodeShare('#v1.' + 'A'.repeat(30_000), SCENES).ok).toBe(false);
    expect(decodeShare(encodeShare({ scene: 'ballroom', n: 200, seed: 1, edits: emptyEdits() }), []).ok).toBe(false);
  });
});
