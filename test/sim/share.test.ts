import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { SCENES } from '../../src/scenes';
import { emptyEdits, normalizeEdits } from '../../src/sim/layout';
import { decodeShare, encodeShare } from '../../src/sim/share';
import { opArb, replay } from '../helpers';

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

  const enc = (obj: unknown) => '#v1.' + btoa(JSON.stringify(obj)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const good = { s: 'ballroom', n: 200, k: 5, a: [], r: [], w: {} };

  it('accepts a hand-built good payload', () => {
    expect(decodeShare(enc(good), SCENES).ok).toBe(true);
  });

  const bad: [string, unknown][] = [
    ['an unknown scene', { ...good, s: 'castle' }],
    ['an unsupported ghost count', { ...good, n: 7 }],
    ['a fractional seed', { ...good, k: 1.5 }],
    ['non-integer walls', { ...good, a: ['x'] }],
    ['a wall on an exit cell', { ...good, a: [20 * 64 + 63] }],
    ['a structural cell in the removed list', { ...good, r: [3 * 64 + 16] }],
    ['an illegal exit width', { ...good, w: { A: 99 } }],
    ['an unknown exit', { ...good, w: { Z: 3 } }],
    ['null', null],
  ];
  for (const [name, payload] of bad) {
    it(`rejects ${name}`, () => {
      expect(decodeShare(enc(payload), SCENES).ok).toBe(false);
    });
  }

  it('rejects unknown versions, empty input and oversized input', () => {
    expect(decodeShare('', SCENES).ok).toBe(false);
    expect(decodeShare('#v9.abc', SCENES).ok).toBe(false);
    expect(decodeShare('#v1.' + 'A'.repeat(30_000), SCENES).ok).toBe(false);
    expect(decodeShare(encodeShare({ scene: 'ballroom', n: 200, seed: 1, edits: emptyEdits() }), []).ok).toBe(false);
  });
});
