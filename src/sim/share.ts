import { ALLOWED_GHOST_COUNTS } from './params';
import { err, ok, type Result } from './grid';
import { applyEdits, normalizeEdits, type Edits } from './layout';
import type { Scene } from './scene';

export interface ShareState {
  scene: string;
  n: number;
  seed: number;
  edits: Edits;
}

const PREFIX = '#v1.';
const MAX_HASH = 20_000;

const toB64Url = (s: string): string => btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const fromB64Url = (s: string): string => atob(s.replace(/-/g, '+').replace(/_/g, '/'));

/** The URL hash for a layout, including the leading "#". */
export function encodeShare(s: ShareState): string {
  const e = normalizeEdits(s.edits);
  const payload = { s: s.scene, n: s.n, k: s.seed, a: e.added, r: e.removed, w: e.exitWidths };
  return PREFIX + toB64Url(JSON.stringify(payload));
}

const isIntArray = (v: unknown): v is number[] => Array.isArray(v) && v.every((x) => Number.isInteger(x));

/** Parses a share hash. Never throws: any problem comes back as an error message. */
export function decodeShare(hash: string, scenes: Scene[]): Result<ShareState> {
  try {
    if (typeof hash !== 'string' || !hash.startsWith(PREFIX)) return err('Unknown link format');
    if (hash.length > MAX_HASH) return err('The link is too long');
    const data: unknown = JSON.parse(fromB64Url(hash.slice(PREFIX.length)));
    if (typeof data !== 'object' || data === null) return err('The link is damaged');
    const d = data as Record<string, unknown>;
    const scene = scenes.find((x) => x.id === d.s);
    if (!scene) return err('The link names a venue that does not exist');
    if (!ALLOWED_GHOST_COUNTS.some((c) => c === d.n)) return err('The link has an unsupported ghost count');
    if (!Number.isInteger(d.k) || (d.k as number) < 0 || (d.k as number) > 4294967295) return err('The link has a bad seed');
    if (!isIntArray(d.a) || !isIntArray(d.r)) return err('The link has bad wall data');
    if (typeof d.w !== 'object' || d.w === null || Array.isArray(d.w)) return err('The link has bad exit data');
    const widths: Record<string, number> = {};
    for (const [k, v] of Object.entries(d.w as Record<string, unknown>)) {
      if (!Number.isInteger(v)) return err('The link has bad exit data');
      widths[k] = v as number;
    }
    const edits = normalizeEdits({ added: d.a, removed: d.r, exitWidths: widths });
    const layout = applyEdits(scene, edits);
    if (!layout.ok) return err(layout.error);
    return ok({ scene: scene.id, n: d.n as number, seed: d.k as number, edits });
  } catch {
    return err('The link is damaged');
  }
}
