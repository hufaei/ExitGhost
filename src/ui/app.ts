import '@fontsource/im-fell-english/400.css';
import '@fontsource/im-fell-english/400-italic.css';
import './style.css';
import { Sound } from '../audio/audio';
import { drawRun, type DrawOptions } from '../render/draw';
import { renderBlueprint } from '../render/blueprint';
import { traceFlowLines } from '../render/flowLines';
import { cellAtWorld, contains, fitViewport, toWorld, type Viewport } from '../render/viewport';
import { SCENES } from '../scenes';
import { buildFlowField, unreachableCrowdCells, type FlowField } from '../sim/flowField';
import type { Layout } from '../sim/grid';
import {
  applyEdits,
  drawCells,
  emptyEdits,
  eraseCell,
  lineCells,
  normalizeEdits,
  pillarCells,
  setExitWidth,
  type Edits,
} from '../sim/layout';
import type { RunReport } from '../sim/metrics';
import { improves, type Evaluated } from '../sim/oracle';
import { CELL_M, DT_S, SEVERE_DENSITY } from '../sim/params';
import { createRun, type Run } from '../sim/run';
import { decodeShare, encodeShare } from '../sim/share';
import type { Scene } from '../sim/scene';
import { clearText, exitShare, seconds, signed, verdict } from './format';
import { consultOracle, type OracleHandle } from './oracleClient';

type Mode = 'editing' | 'running' | 'paused' | 'finished';
type Tool = 'wall' | 'erase' | 'pillar';

const $ = <T extends HTMLElement>(id: string): T => {
  const e = document.getElementById(id);
  if (!e) throw new Error(`missing #${id}`);
  return e as T;
};

export function startApp(): void {
  const canvas = $<HTMLCanvasElement>('stage');
  const wrap = $('stage-wrap');
  const ctx = canvas.getContext('2d')!;
  const sound = new Sound();
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');

  /* ---------- state ---------- */
  let scene: Scene = SCENES[0]!;
  let edits: Edits = emptyEdits();
  let undoStack: Edits[] = [];
  let pinned: Edits | null = null;
  let compare = false;
  let n: number = scene.defaultGhosts;
  let seed = 1;
  let mode: Mode = 'editing';
  let speed = 1;
  let tool: Tool = 'wall';
  let layout: Layout = scene.layout;
  let unreachable: number[] = [];
  let startError = '';
  let preview: Run | null = null;
  let after: Run | null = null;
  let before: Run | null = null;
  let possessed: number | null = null;
  let afterimageOn = false;
  let hoverCell = -1;
  let cursorCell = -1;
  let dragStart = -1;
  let gestureStart: Edits | null = null;
  let dragCells: number[] = [];
  let erasing = false;
  let oracle: OracleHandle | null = null;
  let oracleResults: { baseline: RunReport; ranked: Evaluated[]; forEdits: Edits } | null = null;
  let accum = 0;
  let last = performance.now();
  let panelAt = 0;
  let dpr = window.devicePixelRatio || 1;
  let views: View[] = [];
  const blueprintCache = new Map<number, { layout: Layout; key: string; canvas: HTMLCanvasElement }>();
  const flowCache = new WeakMap<Uint8Array, Float32Array[]>();

  interface View {
    vp: Viewport;
    run: Run | null;
    layout: Layout;
    label: string;
  }

  /* ---------- helpers ---------- */
  const announce = (msg: string) => ($('live').textContent = msg);

  let toastTimer = 0;
  let toastHide = 0;
  function toast(msg: string, x?: number, y?: number): void {
    const t = $('toast');
    t.textContent = msg;
    t.hidden = false;
    const w = wrap.getBoundingClientRect();
    const px = Math.min(Math.max(8, (x ?? w.width / 2) + 14), w.width - 340);
    const py = Math.min(Math.max(8, (y ?? 60) + 14), w.height - 60);
    t.style.left = `${px}px`;
    t.style.top = `${py}px`;
    requestAnimationFrame(() => t.classList.add('show'));
    window.clearTimeout(toastTimer);
    window.clearTimeout(toastHide);
    toastTimer = window.setTimeout(() => {
      t.classList.remove('show');
      toastHide = window.setTimeout(() => (t.hidden = true), 200);
    }, 2600);
  }

  function notice(msg: string): void {
    const el = $('notice');
    el.textContent = msg;
    el.hidden = false;
    window.setTimeout(() => (el.hidden = true), 7000);
  }

  function flowFor(l: Layout, field?: FlowField): Float32Array[] {
    let lines = flowCache.get(l.kind);
    if (!lines) {
      lines = traceFlowLines(field ?? buildFlowField(l), l);
      flowCache.set(l.kind, lines);
    }
    return lines;
  }

  /* ---------- layout and URL ---------- */
  function syncHash(): void {
    history.replaceState(null, '', encodeShare({ scene: scene.id, n, seed, edits }));
  }

  function refreshLayout(): void {
    let l = applyEdits(scene, edits);
    if (!l.ok) {
      notice('Those walls do not fit this venue, so they were cleared.');
      edits = emptyEdits();
      l = applyEdits(scene, edits);
    }
    if (!l.ok) throw new Error(l.error);
    invalidateOracle();
    layout = l.value;
    const field = buildFlowField(layout);
    unreachable = unreachableCrowdCells(field, scene.crowd);
    const p = createRun(scene, layout, n, seed, { preview: true });
    preview = p.ok ? p.value : null;
    startError = p.ok ? (unreachable.length > 0 ? `${unreachable.length} crowd cells cannot reach an exit. Open a path before ringing the bell.` : '') : p.error;
    flowFor(layout, field);
    syncHash();
    renderTools();
    renderControls();
    renderMetrics();
  }

  /* ---------- editing ---------- */
  function commitDrawn(cells: number[], px: number, py: number): void {
    if (cells.length === 0) return;
    const r = drawCells(scene, edits, cells);
    if (!r.ok) return void toast(r.error, px, py);
    if (sameEdits(r.value, edits)) return;
    undoStack.push(edits);
    edits = r.value;
    refreshLayout();
  }

  function sameEdits(a: Edits, b: Edits): boolean {
    return JSON.stringify(normalizeEdits(a)) === JSON.stringify(normalizeEdits(b));
  }

  function undo(): void {
    if (mode !== 'editing') return;
    const prev = undoStack.pop();
    if (!prev) return;
    edits = prev;
    refreshLayout();
  }

  /* ---------- run lifecycle ---------- */
  function ring(): void {
    sound.unlock();
    if (mode !== 'editing') return;
    if (!preview || unreachable.length > 0) {
      toast(startError || 'The venue is not ready.');
      return;
    }
    dragStart = -1;
    dragCells = [];
    gestureStart = null;
    invalidateOracle();
    const a = createRun(scene, layout, n, seed, { afterimage: true });
    if (!a.ok) return void toast(a.error);
    let b: Run | null = null;
    if (compare) {
      const bl = applyEdits(scene, pinned ?? emptyEdits());
      const r = bl.ok ? createRun(scene, bl.value, n, seed, { afterimage: true }) : bl;
      if (r.ok) b = r.value;
      else toast('The Before layout could not start, so only After will run.');
    }
    after = a.value;
    before = b;
    possessed = null;
    renderGhost();
    afterimageOn = false;
    accum = 0;
    mode = 'running';
    sound.bell();
    sound.startDrone();
    announce('The bell tolls. The spirits are running.');
    renderControls();
  }

  function togglePause(): void {
    if (mode === 'running') {
      mode = 'paused';
      sound.setDrone(0);
    } else if (mode === 'paused') mode = 'running';
    renderControls();
  }

  function reset(): void {
    sound.stopDrone();
    after = null;
    before = null;
    possessed = null;
    renderGhost();
    afterimageOn = false;
    mode = 'editing';
    accum = 0;
    renderControls();
    renderMetrics();
  }

  function finishRun(): void {
    mode = 'finished';
    sound.stopDrone();
    const a = after!.report();
    let text = `Rehearsal finished. After: ${clearText(a, true)}, peak density ${a.peakDensity.toFixed(1)} per square metre, severe congestion ${seconds(a.severeSteps)}.`;
    if (before) {
      const v = verdict(before.report(), a, scene.noiseBand);
      text += ` ${v.text}.`;
    }
    announce(text);
    renderControls();
    renderMetrics();
  }

  /* ---------- crystal ball ---------- */
  function invalidateOracle(): void {
    oracle?.cancel();
    oracle = null;
    oracleResults = null;
    $('oracle-progress').hidden = true;
    $('oracle-out').innerHTML = '';
  }

  function consult(): void {
    if (mode !== 'editing') return toast('Reset to the blueprint to consult the crystal ball.');
    if (!preview || unreachable.length > 0) return toast(startError || 'The venue is not ready.');
    invalidateOracle();
    $('oracle-progress').hidden = false;
    $('oracle-fill').style.width = '0%';
    $('oracle-out').innerHTML = '<p class="empty">The spirits are trying every idea…</p>';
    const forEdits = edits;
    let h: OracleHandle;
    try {
      h = consultOracle(scene, edits, n, seed, (d, t) => ($('oracle-fill').style.width = `${(d / t) * 100}%`));
    } catch (e) {
      $('oracle-progress').hidden = true;
      $('oracle-out').innerHTML = `<p class="problem">The crystal ball could not start: ${escapeHtml(e instanceof Error ? e.message : String(e))}</p>`;
      return;
    }
    oracle = h;
    h.promise
      .then((res) => {
        if (oracle !== h) return;
        oracleResults = { ...res, forEdits };
        $('oracle-progress').hidden = true;
        renderOracle();
      })
      .catch((e: Error) => {
        if (e.message === 'cancelled') return;
        $('oracle-progress').hidden = true;
        $('oracle-out').innerHTML = `<p class="problem">The crystal ball clouded over: ${escapeHtml(e.message)}</p>`;
      });
  }

  function renderOracle(): void {
    const out = $('oracle-out');
    if (!oracleResults) {
      out.innerHTML = '';
      return;
    }
    const { baseline, ranked } = oracleResults;
    const top = ranked.slice(0, 3);
    const any = top.some((c) => improves(baseline, c.report, scene.noiseBand));
    const base = baseline.clearStep;
    let html = any
      ? ''
      : '<p class="problem">No idea beats this layout by more than the noise between seeds. The spirits suggest leaving it as it is.</p>';
    top.forEach((c, i) => {
      const good = improves(baseline, c.report, scene.noiseBand);
      const t = c.report.clearStep;
      const delta =
        t !== null && base !== null
          ? `<b class="${t <= base ? '' : 'bad'}">${signed((t - base) * DT_S, 1, ' s')}</b> (${signed(((t - base) / base) * 100, 0, '%')})`
          : t !== null
            ? '<b>now clears</b>'
            : `<b class="bad">${c.report.remaining} remain</b>`;
      html += `<div class="cand ${good && i === 0 ? 'top' : ''}"><strong>${i + 1}. ${escapeHtml(c.candidate.label)}</strong>
        <div class="nums">clear ${clearText(c.report, true)} · ${delta}<br>peak ${c.report.peakDensity.toFixed(1)}/m² · jam ${seconds(c.report.severeSteps)}</div>
        <button type="button" data-apply="${i}"${good ? '' : ' disabled'}>${good ? 'Apply this idea' : 'Within the noise'}</button></div>`;
    });
    out.innerHTML = html;
  }

  function applyCandidate(i: number): void {
    if (!oracleResults || mode !== 'editing') return;
    const c = oracleResults.ranked[i];
    if (!c) return;
    if (!sameEdits(oracleResults.forEdits, edits)) return void toast('The venue changed since the crystal ball looked. Consult it again.');
    pinned = edits;
    undoStack.push(edits);
    edits = c.candidate.edits;
    compare = true;
    ($('compare') as HTMLInputElement).checked = true;
    refreshLayout();
    $('oracle-out').innerHTML = '<p class="hint">Applied. The layout you started from is pinned as Before. Ring the bell to see both.</p>';
  }

  /* ---------- views and drawing ---------- */
  function computeViews(): void {
    const W = canvas.clientWidth;
    const H = canvas.clientHeight;
    const cols = scene.w;
    const rows = scene.h;
    if (mode !== 'editing' && before && after) {
      const half = Math.floor(W / 2);
      views = [
        { vp: fitViewport(0, 0, half, H, cols, rows), run: before, layout: before.layout, label: 'BEFORE' },
        { vp: fitViewport(half, 0, W - half, H, cols, rows), run: after, layout: after.layout, label: 'AFTER' },
      ];
    } else {
      const run = mode === 'editing' ? preview : after;
      views = [{ vp: fitViewport(0, 0, W, H, cols, rows), run, layout: mode === 'editing' ? layout : (run?.layout ?? layout), label: '' }];
    }
  }

  function resize(): void {
    dpr = window.devicePixelRatio || 1;
    canvas.width = Math.max(1, Math.round(wrap.clientWidth * dpr));
    canvas.height = Math.max(1, Math.round(wrap.clientHeight * dpr));
    blueprintCache.clear();
  }

  function blueprintFor(i: number, v: View): HTMLCanvasElement {
    const key = `${v.vp.w}x${v.vp.h}@${dpr}`;
    const hit = blueprintCache.get(i);
    if (hit && hit.layout === v.layout && hit.key === key) return hit.canvas;
    const canvasBp = renderBlueprint(scene, v.layout, v.vp, dpr);
    blueprintCache.set(i, { layout: v.layout, key, canvas: canvasBp });
    return canvasBp;
  }

  function draw(time: number): void {
    if (canvas.clientWidth < 2 || canvas.clientHeight < 2) return;
    computeViews();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, canvas.clientWidth, canvas.clientHeight);
    views.forEach((v, i) => {
      ctx.drawImage(blueprintFor(i, v), v.vp.x, v.vp.y, v.vp.w, v.vp.h);
      if (!v.run) return;
      const o: DrawOptions = {
        time,
        reducedMotion: reduced.matches,
        showFlow: dragStart < 0,
        showAfterimage: afterimageOn,
        possessed,
        flowLines: dragStart < 0 ? flowFor(v.layout) : [],
        unreachable: mode === 'editing' ? unreachable : undefined,
        cursorCell: mode === 'editing' && document.activeElement === canvas ? cursorCell : undefined,
      };
      drawRun(ctx, v.vp, v.run, o);
      if (mode === 'editing') drawEditOverlay(v);
      if (v.label) {
        ctx.fillStyle = 'rgba(11,18,32,0.7)';
        ctx.fillRect(v.vp.x + 10, v.vp.y + 10, 150, 44);
        ctx.font = "400 20px 'IM Fell English', Georgia, serif";
        ctx.fillStyle = v.label === 'BEFORE' ? '#e7b66b' : '#8fd8ff';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        ctx.fillText(v.label, v.vp.x + 18, v.vp.y + 14);
        ctx.font = '12px ui-monospace, Consolas, monospace';
        ctx.fillStyle = '#d9e6f7';
        ctx.fillText(`t ${(v.run.state.step * DT_S).toFixed(1)} s · ${v.run.state.active} inside`, v.vp.x + 18, v.vp.y + 36);
      }
    });
    if (views.length === 1 && views[0]!.run && mode !== 'editing') {
      const r = views[0]!.run;
      ctx.fillStyle = 'rgba(11,18,32,0.7)';
      ctx.fillRect(10, 10, 160, 26);
      ctx.font = '12px ui-monospace, Consolas, monospace';
      ctx.fillStyle = '#d9e6f7';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillText(`t ${(r.state.step * DT_S).toFixed(1)} s · ${r.state.active} inside`, 18, 17);
    }
    if (views.length === 2) {
      const x = views[1]!.vp.x;
      ctx.strokeStyle = 'rgba(143,216,255,0.5)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, canvas.clientHeight);
      ctx.stroke();
    }
  }

  function drawEditOverlay(v: View): void {
    const s = v.vp.scale * CELL_M;
    ctx.save();
    ctx.translate(v.vp.x + v.vp.ox, v.vp.y + v.vp.oy);
    const mark = (cells: number[], fill: string) => {
      ctx.fillStyle = fill;
      for (const c of cells) ctx.fillRect((c % layout.w) * s, Math.floor(c / layout.w) * s, s, s);
    };
    if (dragCells.length > 0 && !erasing) mark(dragCells, 'rgba(201,167,255,0.5)');
    if (hoverCell >= 0) {
      const cells = tool === 'pillar' ? pillarCells(layout, hoverCell) : [hoverCell];
      mark(cells, tool === 'erase' ? 'rgba(231,182,107,0.35)' : 'rgba(201,167,255,0.3)');
    }
    ctx.restore();
  }

  /* ---------- pointer ---------- */
  function viewAt(clientX: number, clientY: number): { v: View; x: number; y: number } | null {
    const r = canvas.getBoundingClientRect();
    const x = clientX - r.left;
    const y = clientY - r.top;
    for (const v of views) if (contains(v.vp, x, y)) return { v, x, y };
    return null;
  }

  function cellFromEvent(e: PointerEvent): { cell: number; x: number; y: number } | null {
    const hit = viewAt(e.clientX, e.clientY);
    if (!hit) return null;
    const [mx, my] = toWorld(hit.v.vp, hit.x, hit.y);
    return { cell: cellAtWorld(scene.w, scene.h, mx, my), x: hit.x, y: hit.y };
  }

  function pillarOrigin(e: PointerEvent): number {
    const hit = viewAt(e.clientX, e.clientY);
    if (!hit) return -1;
    const [mx, my] = toWorld(hit.v.vp, hit.x, hit.y);
    const cx = Math.round(mx / CELL_M) - 1;
    const cy = Math.round(my / CELL_M) - 1;
    if (cx < 0 || cy < 0 || cx + 1 >= scene.w || cy + 1 >= scene.h) return -1;
    return cy * scene.w + cx;
  }

  canvas.addEventListener('pointerdown', (e) => {
    sound.unlock();
    canvas.focus();
    if (mode !== 'editing') {
      const hit = viewAt(e.clientX, e.clientY);
      if (!hit || !hit.v.run) return;
      const [mx, my] = toWorld(hit.v.vp, hit.x, hit.y);
      const s = hit.v.run.state;
      let best = -1;
      let bestD = 0.7 * 0.7;
      for (let i = 0; i < s.n; i++) {
        if (s.status[i] && (s.step - s.exitStep[i]!) * DT_S >= 0.5) continue; // already faded out
        const d = (s.x[i]! - mx) ** 2 + (s.y[i]! - my) ** 2;
        if (d < bestD) {
          bestD = d;
          best = i;
        }
      }
      possessed = best >= 0 ? best : null;
      renderGhost();
      return;
    }
    const p = cellFromEvent(e);
    if (!p || p.cell < 0) return;
    canvas.setPointerCapture(e.pointerId);
    if (tool === 'pillar') {
      const o = pillarOrigin(e);
      if (o >= 0) commitDrawn(pillarCells(scene, o), p.x, p.y);
      return;
    }
    gestureStart = edits;
    dragStart = p.cell;
    erasing = tool === 'erase';
    if (erasing) eraseAlong([p.cell], p.x, p.y);
    else dragCells = [p.cell];
  });

  /** Erases cells during a drag. Only rebuilds the blueprint; the full refresh waits for pointer-up. */
  function eraseAlong(cells: number[], px: number, py: number): void {
    let changed = false;
    let refused = '';
    for (const c of cells) {
      const r = eraseCell(scene, edits, c);
      if (!r.ok) refused = r.error;
      else if (!sameEdits(r.value, edits)) {
        edits = r.value;
        changed = true;
      }
    }
    if (refused) toast(refused, px, py);
    if (changed) {
      const l = applyEdits(scene, edits);
      if (l.ok) layout = l.value;
    }
  }

  canvas.addEventListener('pointermove', (e) => {
    if (mode !== 'editing') {
      canvas.className = viewAt(e.clientX, e.clientY) ? 'tool-pick' : '';
      return;
    }
    canvas.className = 'tool-draw';
    const p = cellFromEvent(e);
    hoverCell = tool === 'pillar' ? pillarOrigin(e) : (p?.cell ?? -1);
    if (dragStart < 0 || !p || p.cell < 0) return;
    if (erasing) {
      eraseAlong(lineCells(scene.w, dragStart, p.cell), p.x, p.y);
      dragStart = p.cell;
    } else dragCells = lineCells(scene.w, dragStart, p.cell);
  });

  const endDrag = (e: PointerEvent) => {
    if (dragStart < 0) return;
    const cancelled = e.type === 'pointercancel' || mode !== 'editing';
    const p = cellFromEvent(e);
    const start = gestureStart;
    dragStart = -1;
    gestureStart = null;
    const wasErasing = erasing;
    erasing = false;
    const cells = dragCells;
    dragCells = [];
    if (mode !== 'editing') return;
    if (wasErasing) {
      if (cancelled && start) edits = start;
      else if (start && !sameEdits(start, edits)) undoStack.push(start);
      refreshLayout();
    } else if (!cancelled) commitDrawn(cells, p?.x ?? 0, p?.y ?? 0);
  };
  canvas.addEventListener('pointerup', endDrag);
  canvas.addEventListener('pointercancel', endDrag);
  canvas.addEventListener('pointerleave', () => (hoverCell = -1));

  /* ---------- keyboard ---------- */
  window.addEventListener('keydown', (e) => {
    const el = e.target as HTMLElement;
    const type = (el as HTMLInputElement).type;
    const typing = el.tagName === 'SELECT' || el.tagName === 'TEXTAREA' || (el.tagName === 'INPUT' && type !== 'checkbox');
    if (typing || e.altKey) return;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
      e.preventDefault();
      return undo();
    }
    if (e.ctrlKey || e.metaKey) return;
    const onButton = el.tagName === 'BUTTON' || (el.tagName === 'INPUT' && type === 'checkbox');
    switch (e.key) {
      case ' ':
        if (onButton) return;
        e.preventDefault();
        if (e.repeat) return;
        if (mode === 'editing') ring();
        else togglePause();
        return;
      case 'r':
      case 'R':
        if (e.repeat) return;
        return reset();
      case 'w':
      case 'W':
        return setTool('wall');
      case 'e':
      case 'E':
        return setTool('erase');
      case 'p':
      case 'P':
        return setTool('pillar');
      case 'Escape':
        possessed = null;
        renderGhost();
        return;
    }
    if (document.activeElement === canvas && mode === 'editing') {
      const dirs: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
      const d = dirs[e.key];
      if (d) {
        e.preventDefault();
        if (cursorCell < 0) cursorCell = Math.floor(scene.h / 2) * scene.w + Math.floor(scene.w / 2);
        const x = Math.min(scene.w - 1, Math.max(0, (cursorCell % scene.w) + d[0]));
        const y = Math.min(scene.h - 1, Math.max(0, Math.floor(cursorCell / scene.w) + d[1]));
        cursorCell = y * scene.w + x;
        hoverCell = tool === 'pillar' ? Math.min(cursorCell, scene.w * (scene.h - 1) - 2) : cursorCell;
        if (e.shiftKey && tool !== 'pillar') keyApply();
      } else if (e.key === 'Enter') {
        e.preventDefault();
        keyApply();
      }
    }
  });

  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) return;
    if (mode === 'running') togglePause();
    sound.setDrone(0);
  });

  function keyApply(): void {
    if (cursorCell < 0) return;
    if (tool === 'pillar') return commitDrawn(pillarCells(scene, cursorCell), 40, 40);
    const r = tool === 'erase' ? eraseCell(scene, edits, cursorCell) : drawCells(scene, edits, [cursorCell]);
    if (!r.ok) return void toast(r.error, 40, 40);
    if (sameEdits(r.value, edits)) return;
    undoStack.push(edits);
    edits = r.value;
    refreshLayout();
  }
  /* ---------- panel rendering ---------- */
  function setTool(t: Tool): void {
    tool = t;
    renderTools();
  }

  function renderTools(): void {
    document.querySelectorAll<HTMLButtonElement>('[data-tool]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.tool === tool)));
    const hints: Record<Tool, string> = {
      wall: 'Drag to draw walls. Amber walls can be erased. Cyan walls are structural.',
      erase: 'Drag over amber or violet walls to erase them. Structural walls stay.',
      pillar: 'Click to place a 1 m pillar.',
    };
    $('edit-hint').textContent = hints[tool];
    const prob = $('problem');
    prob.hidden = !startError;
    prob.textContent = startError;
    $('before-note').textContent = `Before is ${pinned ? 'the layout you pinned' : 'the original venue'}.`;
    renderExits();
  }

  function renderExits(): void {
    const box = $('exits');
    box.innerHTML = '';
    for (const exit of scene.exits) {
      const width = edits.exitWidths[exit.id] ?? exit.w0;
      const row = document.createElement('div');
      row.className = 'exitrow';
      const can = (w: number) => mode === 'editing' && setExitWidth(scene, edits, exit.id, w).ok;
      row.innerHTML = `<span>Exit ${exit.id}</span>
        <button type="button" data-exit="${exit.id}" data-d="-1" aria-label="Narrow exit ${exit.id}"${can(width - 1) ? '' : ' disabled'}>−</button>
        <output>${(width * CELL_M).toFixed(1)} m</output>
        <button type="button" data-exit="${exit.id}" data-d="1" aria-label="Widen exit ${exit.id}"${can(width + 1) ? '' : ' disabled'}>+</button>`;
      box.appendChild(row);
    }
  }

  function renderControls(): void {
    const editing = mode === 'editing';
    ($('bell') as HTMLButtonElement).disabled = !editing || !!startError;
    const pause = $('pause') as HTMLButtonElement;
    pause.disabled = mode !== 'running' && mode !== 'paused';
    pause.textContent = mode === 'paused' ? 'Resume' : 'Pause';
    ($('reset') as HTMLButtonElement).disabled = editing;
    for (const id of ['scene', 'count', 'seed', 'reseed', 'undo', 'pin', 'compare', 'oracle'] as const) {
      ($(id) as HTMLButtonElement).disabled = !editing;
    }
    document.querySelectorAll<HTMLButtonElement>('[data-tool]').forEach((b) => (b.disabled = !editing));
    ($('undo') as HTMLButtonElement).disabled = !editing || undoStack.length === 0;
    ($('afterimage') as HTMLButtonElement).disabled = mode !== 'finished';
    ($('afterimage') as HTMLButtonElement).setAttribute('aria-pressed', String(afterimageOn));
    ($('mute') as HTMLButtonElement).textContent = sound.muted ? 'Sound off' : 'Sound on';
    ($('mute') as HTMLButtonElement).setAttribute('aria-pressed', String(sound.muted));
    ($('compare') as HTMLInputElement).checked = compare;
    renderExits();
    $('before-note').textContent = `Before is ${pinned ? 'the layout you pinned' : 'the original venue'}.`;
    const prob = $('problem');
    prob.hidden = !startError;
    prob.textContent = startError;
    canvas.className = editing ? 'tool-draw' : 'tool-pick';
  }

  const row = (label: string, ...cells: string[]) => `<tr><td>${label}</td>${cells.map((c) => `<td>${c}</td>`).join('')}</tr>`;

  function renderMetrics(): void {
    const box = $('metrics');
    if (!after) {
      box.innerHTML = '<p class="empty">Ring the bell to begin the rehearsal. The numbers come straight from the simulation.</p>';
      return;
    }
    const done = mode === 'finished';
    const a = after.report();
    if (!before) {
      box.innerHTML = `<table class="m"><tbody>
        ${row('Clear time', clearText(a, done))}
        ${row('Peak density', `${a.peakDensity.toFixed(1)} /m²`)}
        ${row('Severe jam', seconds(a.severeSteps))}
        ${row('Exit use', exitShare(a, scene))}
        ${row('Still inside', String(a.remaining))}
      </tbody></table>`;
      return;
    }
    const b = before.report();
    const bt = b.clearStep,
      at = a.clearStep;
    const dClear = bt !== null && at !== null ? signed((at - bt) * DT_S, 1, ' s') : '–';
    let html = `<table class="m"><thead><tr><th></th><th>Before</th><th>After</th><th>Change</th></tr></thead><tbody>
      ${row('Clear time', clearText(b, before.finished()), clearText(a, after.finished()), dClear)}
      ${row('Peak density', `${b.peakDensity.toFixed(1)}`, `${a.peakDensity.toFixed(1)}`, signed(a.peakDensity - b.peakDensity, 1))}
      ${row('Severe jam', seconds(b.severeSteps), seconds(a.severeSteps), signed((a.severeSteps - b.severeSteps) * DT_S, 1, ' s'))}
      ${row('Exit use', exitShare(b, scene), exitShare(a, scene), '')}
      ${row('Still inside', String(b.remaining), String(a.remaining), '')}
    </tbody></table>`;
    if (done) {
      const v = verdict(b, a, scene.noiseBand);
      const mark = v.kind === 'better' ? '▲ ' : v.kind === 'worse' ? '▼ ' : '≈ ';
      html += `<p class="verdict ${v.kind}">${mark}${v.text}</p>`;
    }
    box.innerHTML = html;
  }

  function renderGhost(): void {
    const card = $('card-ghost');
    const box = $('ghost');
    const runs = [before, after].filter((r): r is Run => r !== null);
    if (possessed === null || runs.length === 0) {
      card.hidden = true;
      return;
    }
    card.hidden = false;
    const i = possessed;
    const line = (label: string, r: Run) => {
      const s = r.state;
      const done = s.status[i] === 1;
      const travel = done ? seconds(s.exitStep[i]!) : `${seconds(s.step)} so far`;
      const exit = done ? `Exit ${scene.exits[s.exitId[i]!]!.id}` : 'still inside';
      return `<tr><td>${label}</td><td>${travel}</td><td>${seconds(s.waitSteps[i]!)}</td><td>${exit}</td></tr>`;
    };
    const rows = runs.length === 2 ? line('Before', runs[0]!) + line('After', runs[1]!) : line('Run', runs[0]!);
    box.innerHTML = `<p class="hint" style="margin:0 0 6px">Spirit #${i + 1}. Click empty floor or press Escape to let go.</p>
      <table class="m"><thead><tr><th></th><th>Travel</th><th>Waiting</th><th>Left by</th></tr></thead><tbody>${rows}</tbody></table>`;
  }

  /* ---------- wiring ---------- */
  const sceneSel = $<HTMLSelectElement>('scene');
  SCENES.forEach((s) => sceneSel.add(new Option(s.name, s.id)));
  sceneSel.addEventListener('change', () => {
    loadScene(SCENES.find((s) => s.id === sceneSel.value) ?? SCENES[0]!);
  });

  function loadScene(s: Scene): void {
    scene = s;
    edits = emptyEdits();
    undoStack = [];
    pinned = null;
    compare = false;
    oracleResults = null;
    oracle?.cancel();
    oracle = null;
    $('oracle-out').innerHTML = '';
    $('oracle-progress').hidden = true;
    n = s.defaultGhosts;
    ($('count') as HTMLSelectElement).value = String(n);
    sceneSel.value = s.id;
    blueprintCache.clear();
    refreshLayout();
  }

  const countSel = $<HTMLSelectElement>('count');
  countSel.addEventListener('change', () => {
    n = Number(countSel.value);
    oracleResults = null;
    $('oracle-out').innerHTML = '';
    refreshLayout();
  });
  const seedIn = $<HTMLInputElement>('seed');
  seedIn.value = String(seed);
  seedIn.addEventListener('change', () => {
    const v = Math.floor(Number(seedIn.value));
    seed = Number.isFinite(v) && v >= 0 && v <= 4294967295 ? v : seed;
    seedIn.value = String(seed);
    oracleResults = null;
    refreshLayout();
  });
  $('reseed').addEventListener('click', () => {
    seed = 1 + Math.floor(Math.random() * 999_999);
    seedIn.value = String(seed);
    oracleResults = null;
    refreshLayout();
  });
  $('bell').addEventListener('click', ring);
  $('pause').addEventListener('click', togglePause);
  $('reset').addEventListener('click', reset);
  document.querySelectorAll<HTMLButtonElement>('[data-speed]').forEach((b) =>
    b.addEventListener('click', () => {
      speed = Number(b.dataset.speed);
      document.querySelectorAll<HTMLButtonElement>('[data-speed]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    }),
  );
  $('mute').addEventListener('click', () => {
    sound.unlock();
    sound.setMuted(!sound.muted);
    renderControls();
  });
  document.querySelectorAll<HTMLButtonElement>('[data-tool]').forEach((b) => b.addEventListener('click', () => setTool(b.dataset.tool as Tool)));
  $('undo').addEventListener('click', undo);
  $('exits').addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-exit]');
    if (!b || mode !== 'editing') return;
    const exit = scene.exits.find((x) => x.id === b.dataset.exit);
    if (!exit) return;
    const w = (edits.exitWidths[exit.id] ?? exit.w0) + Number(b.dataset.d);
    const r = setExitWidth(scene, edits, exit.id, w);
    if (!r.ok) return void toast(r.error);
    undoStack.push(edits);
    edits = r.value;
    refreshLayout();
  });
  $('pin').addEventListener('click', () => {
    if (startError) return void toast(startError);
    pinned = edits;
    compare = true;
    renderControls();
    toast('Pinned. The next run will show it as Before.');
  });
  $('compare').addEventListener('change', (e) => {
    compare = (e.target as HTMLInputElement).checked;
  });
  $('oracle').addEventListener('click', consult);
  $('oracle-cancel').addEventListener('click', () => {
    oracle?.cancel();
    oracle = null;
    $('oracle-progress').hidden = true;
    $('oracle-out').innerHTML = '';
  });
  $('oracle-out').addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-apply]');
    if (b) applyCandidate(Number(b.dataset.apply));
  });
  $('afterimage').addEventListener('click', () => {
    afterimageOn = !afterimageOn;
    renderControls();
  });
  $('share').addEventListener('click', async () => {
    const note = $('share-note');
    try {
      await navigator.clipboard.writeText(location.href);
      note.textContent = 'Link copied. It carries the venue, your walls, the number of spirits and the seed.';
    } catch {
      note.textContent = 'Copy the address bar. It carries the venue, your walls, the number of spirits and the seed.';
    }
  });

  new ResizeObserver(resize).observe(wrap);
  window.addEventListener('beforeunload', () => sound.stopDrone());

  /* ---------- start from a link, if there is one ---------- */
  if (location.hash) {
    const r = decodeShare(location.hash, SCENES);
    if (r.ok) {
      const s = SCENES.find((x) => x.id === r.value.scene)!;
      scene = s;
      edits = r.value.edits;
      n = r.value.n;
      seed = r.value.seed;
      sceneSel.value = s.id;
      countSel.value = String(n);
      seedIn.value = String(seed);
    } else {
      notice(`That link could not be restored (${r.error}). Showing the first venue instead.`);
    }
  }

  resize();
  refreshLayout();
  renderGhost();

  /* ---------- frame loop ---------- */
  let failures = 0;
  function frame(now: number): void {
    requestAnimationFrame(frame); // schedule first, so one bad frame cannot stop the loop
    try {
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      if (mode === 'running') {
        accum += dt * speed;
        let steps = Math.floor(accum / DT_S);
        accum -= steps * DT_S;
        const cap = Math.ceil((2 * speed) / 60 / DT_S);
        if (steps > cap) steps = cap;
        if (steps > 0) {
          after?.advance(steps);
          before?.advance(steps);
        }
        const settled = (after?.finished() ?? true) && (before?.finished() ?? true);
        if (settled) finishRun();
        else if (after) sound.setDrone(after.metrics.peakNow() / SEVERE_DENSITY);
      }
      if (mode !== 'editing' && now - panelAt > 120) {
        panelAt = now;
        renderMetrics();
        if (possessed !== null) renderGhost();
      }
      draw(now / 1000);
      failures = 0;
    } catch (e) {
      console.error(e);
      if (++failures === 3) {
        notice('Something went wrong drawing the venue, so the rehearsal was reset.');
        reset();
      }
    }
  }  requestAnimationFrame(frame);
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}
