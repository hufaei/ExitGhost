import fc from 'fast-check';
import type { Layout } from '../src/sim/grid';
import { applyEdits, drawCell, emptyEdits, eraseCell, setExitWidth, type Edits } from '../src/sim/layout';
import { parseScene, type Scene, type SceneSource } from '../src/sim/scene';

/** A SceneSource with sensible defaults, for hand-written maps. */
export function source(map: string, over: Partial<SceneSource> = {}): SceneSource {
  return {
    id: 't',
    name: 'test',
    map,
    defaultGhosts: 200,
    exits: { A: { minCells: 1, maxCells: 3 } },
    noiseBand: 0.05,
    ...over,
  };
}

export function mustParse(map: string, over: Partial<SceneSource> = {}): Scene {
  const r = parseScene(source(map, over));
  if (!r.ok) throw new Error(r.error);
  return r.value;
}

interface Seg {
  horizontal: boolean;
  at: number;
  from: number;
  len: number;
  structural: boolean;
}
interface Spec {
  w: number;
  h: number;
  segs: Seg[];
  exits: { side: number; offset: number; width: number }[];
  crowd: { x: number; y: number; cw: number; ch: number };
  extra: number;
}

function build(spec: Spec): Scene | undefined {
  const { w, h, extra } = spec;
  const g: string[][] = Array.from({ length: h }, (_, y) =>
    Array.from({ length: w }, (_, x) => (x === 0 || y === 0 || x === w - 1 || y === h - 1 ? '#' : '.')),
  );
  for (const s of spec.segs) {
    for (let k = 0; k < s.len; k++) {
      const x = s.horizontal ? s.from + k : s.at;
      const y = s.horizontal ? s.at : s.from + k;
      if (x > 0 && y > 0 && x < w - 1 && y < h - 1) g[y]![x] = s.structural ? '#' : '+';
    }
  }
  const c = spec.crowd;
  for (let y = c.y; y < c.y + c.ch; y++) {
    for (let x = c.x; x < c.x + c.cw; x++) if (x > 0 && y > 0 && x < w - 1 && y < h - 1 && g[y]![x] === '.') g[y]![x] = 'c';
  }
  const limits: SceneSource['exits'] = {};
  let nextId = 0;
  const used = new Set<string>();
  for (const e of spec.exits) {
    const side = e.side % 4;
    const len = side < 2 ? w : h;
    const start = 1 + (e.offset % Math.max(1, len - 2 - e.width));
    for (let k = 0; k < e.width; k++) {
      const u = start + k;
      const key = side === 0 ? `${u},0` : side === 1 ? `${u},${h - 1}` : side === 2 ? `0,${u}` : `${w - 1},${u}`;
      if (used.has(key)) return undefined;
      used.add(key);
      const [x, y] = key.split(',').map(Number) as [number, number];
      g[y]![x] = 'E';
    }
    limits[String.fromCharCode(65 + nextId++)] = { minCells: 1, maxCells: e.width + extra };
  }
  const map = g.map((row) => row.join('')).join('\n');
  const r = parseScene(source(map, { exits: limits }));
  if (r.ok) return r.value;
  for (const k of Object.keys(limits)) limits[k]!.maxCells -= extra;
  const plain = parseScene(source(map, { exits: limits }));
  return plain.ok ? plain.value : undefined;
}

const segArb: fc.Arbitrary<Seg> = fc.record({
  horizontal: fc.boolean(),
  at: fc.integer({ min: 2, max: 12 }),
  from: fc.integer({ min: 1, max: 18 }),
  len: fc.integer({ min: 2, max: 10 }),
  structural: fc.boolean(),
});

/** Small valid scenes: closed boundary, random walls, 1-2 exits, one crowd rectangle. */
export const sceneArb: fc.Arbitrary<Scene> = fc
  .record({
    w: fc.integer({ min: 12, max: 22 }),
    h: fc.integer({ min: 10, max: 16 }),
    segs: fc.array(segArb, { maxLength: 4 }),
    exits: fc.array(
      fc.record({ side: fc.integer({ min: 0, max: 3 }), offset: fc.nat(30), width: fc.integer({ min: 1, max: 3 }) }),
      { minLength: 1, maxLength: 2 },
    ),
    crowd: fc.record({
      x: fc.integer({ min: 1, max: 10 }),
      y: fc.integer({ min: 1, max: 8 }),
      cw: fc.integer({ min: 3, max: 12 }),
      ch: fc.integer({ min: 3, max: 8 }),
    }),
    extra: fc.integer({ min: 0, max: 2 }),
  })
  .map(build)
  .filter((s): s is Scene => s !== undefined);

export const seedArb = fc.integer({ min: 1, max: 2 ** 31 });

export type Op = { kind: 'draw' | 'erase' | 'width'; cell: number; width: number };
export const opArb: fc.Arbitrary<Op> = fc.record({
  kind: fc.constantFrom('draw', 'erase', 'width'),
  cell: fc.nat(10_000),
  width: fc.integer({ min: 0, max: 10 }),
});

/** Plays UI operations the way the editor does, skipping the ones it would refuse. */
export function replay(scene: Scene, ops: Op[]): Edits {
  let edits = emptyEdits();
  for (const op of ops) {
    const cell = op.cell % (scene.w * scene.h);
    const r =
      op.kind === 'draw'
        ? drawCell(scene, edits, cell)
        : op.kind === 'erase'
          ? eraseCell(scene, edits, cell)
          : setExitWidth(scene, edits, scene.exits[op.cell % scene.exits.length]!.id, op.width);
    if (r.ok) edits = r.value;
  }
  return edits;
}

/** A scene together with a layout the user has edited. */
export const editedArb: fc.Arbitrary<{ scene: Scene; layout: Layout }> = sceneArb.chain((scene) =>
  fc.array(opArb, { maxLength: 15 }).map((ops) => {
    const r = applyEdits(scene, replay(scene, ops));
    if (!r.ok) throw new Error(r.error);
    return { scene, layout: r.value };
  }),
);