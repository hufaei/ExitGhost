import '@fontsource/im-fell-english/400.css';
import '@fontsource/im-fell-english/400-italic.css';
import './style.css';
import { Sound } from '../audio/audio';
import { drawRun, type DrawOptions } from '../render/draw';
import { renderBlueprint } from '../render/blueprint';
import { traceFlowLines } from '../render/flowLines';
import { themeFor } from '../render/theme';
import { cellAtWorld, contains, fitViewport, toWorld, type Viewport } from '../render/viewport';
import { SCENES } from '../scenes';
import { buildFlowField, type FlowField } from '../sim/flowField';
import type { Layout } from '../sim/grid';
import { lineCells, pillarCells } from '../sim/layout';
import { improves } from '../sim/oracle';
import { CELL_M, DT_S, SEVERE_DENSITY } from '../sim/params';
import type { Run } from '../sim/run';
import { decodeShare, encodeShare } from '../sim/share';
import { clearText, exitShare, seconds, signed, verdict } from './format';
import { consultOracle, type OracleHandle } from './oracleClient';
import { Session } from './session';

type Tool = 'wall' | 'erase' | 'pillar';

interface View {
  vp: Viewport;
  run: Run | null;
  layout: Layout;
  label: string;
}

const $ = <T extends HTMLElement>(id: string): T => {
  const e = document.getElementById(id);
  if (!e) throw new Error(`missing #${id}`);
  return e as T;
};

/** The view: draws the Session on a canvas and the panel, and turns input into Session calls. */
export function startApp(): void {
  const canvas = $<HTMLCanvasElement>('stage');
  const wrap = $('stage-wrap');
  const ctx = canvas.getContext('2d')!;
  const sound = new Sound();
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  const s = new Session(SCENES);

  // View-only state. Everything about the venue and the run lives in the Session.
  let tool: Tool = 'wall';
  let hoverCell = -1;
  let cursorCell = -1;
  let dragStart = -1;
  let dragCells: number[] = [];
  let erasing = false;
  let oracleHandle: OracleHandle | null = null;
  let last = performance.now();
  let panelAt = 0;
  let dpr = window.devicePixelRatio || 1;
  let views: View[] = [];
  const blueprintCache = new Map<number, { layout: Layout; key: string; canvas: HTMLCanvasElement }>();
  const flowCache = new WeakMap<Uint8Array, Float32Array[]>();

  /* ---------- small helpers ---------- */
  const announce = (msg: string) => ($('live').textContent = msg);
  const escapeHtml = (v: string) => v.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

  let toastTimer = 0;
  let toastHide = 0;
  function toast(msg: string, x?: number, y?: number): void {
    const t = $('toast');
    t.textContent = msg;
    t.hidden = false;
    const w = wrap.getBoundingClientRect();
    t.style.left = `${Math.min(Math.max(8, (x ?? w.width / 2) + 14), w.width - 340)}px`;
    t.style.top = `${Math.min(Math.max(8, (y ?? 60) + 14), w.height - 60)}px`;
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

  /** Call after anything that changed the venue or the mode. */
  function changed(): void {
    if (s.notice) {
      notice(s.notice);
      s.notice = '';
    }
    if (s.mode === 'editing') {
      flowFor(s.layout, s.field);
      try {
        history.replaceState(null, '', encodeShare(s.share()));
      } catch {
        // Some browsers limit how often the address can be rewritten; the link is then stale, not broken.
      }
    }
    renderTools();
    renderControls();
    renderMetrics();
    renderGhost();
  }

  /** Shows a Session refusal as a toast and reports whether the action went through. */
  function attempt<T>(r: { ok: true; value: T } | { ok: false; error: string }, x?: number, y?: number): r is { ok: true; value: T } {
    if (!r.ok) toast(r.error, x, y);
    return r.ok;
  }

  /* ---------- actions ---------- */
  function ring(): void {
    sound.unlock();
    dragStart = -1;
    dragCells = [];
    erasing = false;
    const r = s.ring();
    if (!attempt(r)) return changed(); // a drag that ring() closed may have left a notice or an edit

    if (r.value) toast(r.value);
    sound.bell();
    sound.startDrone();
    announce('The bell tolls. The spirits are running.');
    changed();
  }

  function togglePause(): void {
    s.togglePause();
    if (s.mode === 'paused') sound.setDrone(0);
    renderControls();
  }

  function reset(): void {
    sound.stopDrone();
    s.reset();
    changed();
  }

  function finishRun(): void {
    sound.stopDrone();
    const a = s.after!.report();
    let text = `Rehearsal finished. After: ${clearText(a, true)}, peak density ${a.peakDensity.toFixed(1)} per square metre, severe congestion ${seconds(a.severeSteps)}.`;
    if (s.before) text += ` ${verdict(s.before.report(), a, s.scene.noiseBand).text}.`;
    announce(text);
    renderControls();
    renderMetrics();
  }

  function undo(): void {
    if (s.undo()) changed();
  }

  /* ---------- crystal ball ---------- */
  s.onOracleInvalidated = () => {
    oracleHandle?.cancel();
    oracleHandle = null;
    $('oracle-progress').hidden = true;
    $('oracle-out').innerHTML = '';
  };

  function consult(): void {
    const b = s.beginOracle();
    if (!attempt(b)) return;
    const { token, edits } = b.value;
    $('oracle-progress').hidden = false;
    $('oracle-fill').style.width = '0%';
    $('oracle-out').innerHTML = '<p class="empty">The spirits are trying every idea…</p>';
    let h: OracleHandle;
    try {
      h = consultOracle(s.scene, edits, s.n, s.seed, (d, t) => ($('oracle-fill').style.width = `${(d / t) * 100}%`));
    } catch (e) {
      $('oracle-progress').hidden = true;
      $('oracle-out').innerHTML = `<p class="problem">The crystal ball could not start: ${escapeHtml(e instanceof Error ? e.message : String(e))}</p>`;
      return;
    }
    oracleHandle = h;
    h.promise
      .then((res) => {
        if (!s.acceptOracle(token, res)) return;
        $('oracle-progress').hidden = true;
        renderOracle();
      })
      .catch((e: Error) => {
        if (e.message === 'cancelled' || token !== s.oracleToken) return;
        $('oracle-progress').hidden = true;
        $('oracle-out').innerHTML = `<p class="problem">The crystal ball clouded over: ${escapeHtml(e.message)}</p>`;
      });
  }

  function renderOracle(): void {
    const out = $('oracle-out');
    const res = s.oracleResults;
    if (!res) {
      out.innerHTML = '';
      return;
    }
    const { baseline, ranked } = res;
    const top = ranked.slice(0, 3);
    const band = s.scene.noiseBand;
    const base = baseline.clearStep;
    let html = top.some((c) => improves(baseline, c.report, band))
      ? ''
      : '<p class="problem">No idea beats this layout by more than the noise between seeds. The spirits suggest leaving it as it is.</p>';
    top.forEach((c, i) => {
      const good = improves(baseline, c.report, band);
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
    if (!attempt(s.applyCandidate(i))) return;
    changed();
    $('oracle-out').innerHTML = '<p class="hint">Applied. The layout you started from is pinned as Before. Ring the bell to see both.</p>';
  }

  /* ---------- views and drawing ---------- */
  function computeViews(): void {
    const W = canvas.clientWidth;
    const H = canvas.clientHeight;
    const { w: cols, h: rows } = s.scene;
    if (s.mode !== 'editing' && s.before && s.after) {
      const half = Math.floor(W / 2);
      views = [
        { vp: fitViewport(0, 0, half, H, cols, rows), run: s.before, layout: s.before.layout, label: 'BEFORE' },
        { vp: fitViewport(half, 0, W - half, H, cols, rows), run: s.after, layout: s.after.layout, label: 'AFTER' },
      ];
    } else {
      const run = s.mode === 'editing' ? s.preview : s.after;
      views = [{ vp: fitViewport(0, 0, W, H, cols, rows), run, layout: s.mode === 'editing' ? s.layout : (run?.layout ?? s.layout), label: '' }];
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
    const made = renderBlueprint(s.scene, v.layout, v.vp, dpr);
    blueprintCache.set(i, { layout: v.layout, key, canvas: made });
    return made;
  }

  function draw(time: number): void {
    if (canvas.clientWidth < 2 || canvas.clientHeight < 2) return;
    computeViews();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, canvas.clientWidth, canvas.clientHeight);
    const editing = s.mode === 'editing';
    views.forEach((v, i) => {
      ctx.drawImage(blueprintFor(i, v), v.vp.x, v.vp.y, v.vp.w, v.vp.h);
      if (!v.run) return;
      const o: DrawOptions = {
        time,
        reducedMotion: reduced.matches,
        showFlow: dragStart < 0,
        showAfterimage: s.afterimageOn,
        possessed: s.possessed,
        flowLines: dragStart < 0 ? flowFor(v.layout) : [],
        unreachable: editing ? s.unreachable : undefined,
        cursorCell: editing && document.activeElement === canvas ? cursorCell : undefined,
      };
      drawRun(ctx, v.vp, v.run, o);
      vignette(v.vp, time);
      if (editing) drawEditOverlay(v);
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
    if (views.length === 1 && views[0]!.run && !editing) {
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

  /** Darkens the edges, with a faint candle flicker that stops under reduced motion. */
  function vignette(vp: Viewport, time: number): void {
    const flick = reduced.matches ? 0 : 0.035 * Math.sin(time * 5.3) + 0.025 * Math.sin(time * 11.7);
    const r = Math.max(vp.w, vp.h) * 0.75;
    const g = ctx.createRadialGradient(vp.x + vp.w / 2, vp.y + vp.h / 2, Math.min(vp.w, vp.h) * 0.36, vp.x + vp.w / 2, vp.y + vp.h / 2, r);
    g.addColorStop(0, 'rgba(10,5,20,0)');
    g.addColorStop(1, `rgba(10,5,20,${0.5 + flick})`);
    ctx.save();
    ctx.beginPath();
    ctx.rect(vp.x, vp.y, vp.w, vp.h);
    ctx.clip();
    ctx.fillStyle = g;
    ctx.fillRect(vp.x, vp.y, vp.w, vp.h);
    ctx.restore();
  }

  function drawEditOverlay(v: View): void {
    const cs = v.vp.scale * CELL_M;
    const cols = s.layout.w;
    ctx.save();
    ctx.translate(v.vp.x + v.vp.ox, v.vp.y + v.vp.oy);
    const mark = (cells: number[], fill: string) => {
      ctx.fillStyle = fill;
      for (const c of cells) ctx.fillRect((c % cols) * cs, Math.floor(c / cols) * cs, cs, cs);
    };
    if (dragCells.length > 0 && !erasing) mark(dragCells, 'rgba(201,167,255,0.5)');
    if (hoverCell >= 0) {
      const cells = tool === 'pillar' ? pillarCells(s.layout, hoverCell) : [hoverCell];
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
    return { cell: cellAtWorld(s.scene.w, s.scene.h, mx, my), x: hit.x, y: hit.y };
  }

  function pillarOrigin(e: PointerEvent): number {
    const hit = viewAt(e.clientX, e.clientY);
    if (!hit) return -1;
    const [mx, my] = toWorld(hit.v.vp, hit.x, hit.y);
    const cx = Math.round(mx / CELL_M) - 1;
    const cy = Math.round(my / CELL_M) - 1;
    if (cx < 0 || cy < 0 || cx + 1 >= s.scene.w || cy + 1 >= s.scene.h) return -1;
    return cy * s.scene.w + cx;
  }

  /** Erases during a drag: only the blueprint updates until the pointer is released. */
  function eraseAlong(cells: number[], px: number, py: number): void {
    const r = s.eraseDuring(cells);
    if (r.refused) toast(r.refused, px, py);
  }

  canvas.addEventListener('pointerdown', (e) => {
    sound.unlock();
    canvas.focus();
    if (s.mode !== 'editing') {
      const hit = viewAt(e.clientX, e.clientY);
      if (!hit || !hit.v.run) return;
      const [mx, my] = toWorld(hit.v.vp, hit.x, hit.y);
      const st = hit.v.run.state;
      let best = -1;
      let bestD = 0.7 * 0.7;
      for (let i = 0; i < st.n; i++) {
        if (st.status[i] && (st.step - st.exitStep[i]!) * DT_S >= 0.5) continue; // already faded out
        const d = (st.x[i]! - mx) ** 2 + (st.y[i]! - my) ** 2;
        if (d < bestD) {
          bestD = d;
          best = i;
        }
      }
      s.possess(best >= 0 ? best : null);
      renderGhost();
      return;
    }
    const p = cellFromEvent(e);
    if (!p || p.cell < 0) return;
    canvas.setPointerCapture(e.pointerId);
    if (tool === 'pillar') {
      const o = pillarOrigin(e);
      if (o >= 0 && attempt(s.draw(pillarCells(s.scene, o)), p.x, p.y)) changed();
      return;
    }
    dragStart = p.cell;
    erasing = tool === 'erase';
    if (erasing) {
      s.beginGesture();
      eraseAlong([p.cell], p.x, p.y);
    } else dragCells = [p.cell];
  });

  canvas.addEventListener('pointermove', (e) => {
    if (s.mode !== 'editing') {
      canvas.className = viewAt(e.clientX, e.clientY) ? 'tool-pick' : '';
      return;
    }
    canvas.className = 'tool-draw';
    const p = cellFromEvent(e);
    hoverCell = tool === 'pillar' ? pillarOrigin(e) : (p?.cell ?? -1);
    if (dragStart < 0 || !p || p.cell < 0) return;
    if (erasing) {
      eraseAlong(lineCells(s.scene.w, dragStart, p.cell), p.x, p.y);
      dragStart = p.cell;
    } else dragCells = lineCells(s.scene.w, dragStart, p.cell);
  });

  const endDrag = (e: PointerEvent) => {
    if (dragStart < 0) return;
    const cancelled = e.type === 'pointercancel' || s.mode !== 'editing';
    const p = cellFromEvent(e);
    const wasErasing = erasing;
    const cells = dragCells;
    dragStart = -1;
    dragCells = [];
    erasing = false;
    if (s.mode !== 'editing') return;
    if (wasErasing) {
      s.endGesture(cancelled);
      changed();
    } else if (!cancelled && attempt(s.draw(cells), p?.x, p?.y)) changed();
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
        if (s.mode === 'editing') ring();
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
        s.possess(null);
        renderGhost();
        return;
    }
    if (document.activeElement === canvas && s.mode === 'editing') {
      const { w, h } = s.scene;
      const dirs: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
      const d = dirs[e.key];
      if (d) {
        e.preventDefault();
        if (cursorCell < 0) cursorCell = Math.floor(h / 2) * w + Math.floor(w / 2);
        const x = Math.min(w - 1, Math.max(0, (cursorCell % w) + d[0]));
        const y = Math.min(h - 1, Math.max(0, Math.floor(cursorCell / w) + d[1]));
        cursorCell = y * w + x;
        hoverCell = tool === 'pillar' ? Math.min(cursorCell, w * (h - 1) - 2) : cursorCell;
        if (e.shiftKey && tool !== 'pillar') keyApply();
      } else if (e.key === 'Enter') {
        e.preventDefault();
        keyApply();
      }
    }
  });

  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) return;
    if (s.mode === 'running') togglePause();
    sound.setDrone(0);
  });

  function keyApply(): void {
    if (cursorCell < 0) return;
    const r = tool === 'pillar' ? s.draw(pillarCells(s.scene, cursorCell)) : tool === 'erase' ? s.erase([cursorCell]) : s.draw([cursorCell]);
    if (attempt(r, 40, 40)) changed();
  }

  /* ---------- panel rendering ---------- */
  function setTool(t: Tool): void {
    tool = t;
    renderTools();
  }

  function renderTools(): void {
    document.querySelectorAll<HTMLButtonElement>('[data-tool]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.tool === tool)));
    const theme = themeFor(s.scene.id);
    document.documentElement.style.setProperty('--partition', theme.partition);
    $('legend-partition').textContent = `${theme.partitionName[0]!.toUpperCase()}${theme.partitionName.slice(1)}: erasable`;
    const hints: Record<Tool, string> = {
      wall: `Drag to draw walls. The ${theme.partitionName} can be erased; bone-white walls are structural.`,
      erase: `Drag over the ${theme.partitionName} or purple walls to erase them. Bone-white walls stay.`,
      pillar: 'Click to place a 1 m gravestone.',
    };
    $('edit-hint').textContent = hints[tool];
    const prob = $('problem');
    prob.hidden = !s.startError;
    prob.textContent = s.startError;
    $('before-note').textContent = `Before is ${s.pinned ? 'the layout you pinned' : 'the original venue'}.`;
    renderExits();
  }

  function renderExits(): void {
    const box = $('exits');
    box.innerHTML = '';
    for (const exit of s.scene.exits) {
      const width = s.edits.exitWidths[exit.id] ?? exit.w0;
      const row = document.createElement('div');
      row.className = 'exitrow';
      row.innerHTML = `<span>Exit ${exit.id}</span>
        <button type="button" data-exit="${exit.id}" data-d="-1" aria-label="Narrow exit ${exit.id}"${s.canSetExitWidth(exit.id, width - 1) ? '' : ' disabled'}>−</button>
        <output>${(width * CELL_M).toFixed(1)} m</output>
        <button type="button" data-exit="${exit.id}" data-d="1" aria-label="Widen exit ${exit.id}"${s.canSetExitWidth(exit.id, width + 1) ? '' : ' disabled'}>+</button>`;
      box.appendChild(row);
    }
  }

  function renderControls(): void {
    const editing = s.mode === 'editing';
    ($('bell') as HTMLButtonElement).disabled = !editing || !!s.startError;
    const pause = $('pause') as HTMLButtonElement;
    pause.disabled = s.mode !== 'running' && s.mode !== 'paused';
    pause.textContent = s.mode === 'paused' ? 'Resume' : 'Pause';
    ($('reset') as HTMLButtonElement).disabled = editing;
    for (const id of ['scene', 'count', 'seed', 'reseed', 'pin', 'compare', 'oracle'] as const) {
      ($(id) as HTMLButtonElement).disabled = !editing;
    }
    document.querySelectorAll<HTMLButtonElement>('[data-tool]').forEach((b) => (b.disabled = !editing));
    ($('undo') as HTMLButtonElement).disabled = !s.canUndo;
    ($('afterimage') as HTMLButtonElement).disabled = s.mode !== 'finished';
    ($('afterimage') as HTMLButtonElement).setAttribute('aria-pressed', String(s.afterimageOn));
    ($('mute') as HTMLButtonElement).textContent = sound.muted ? 'Sound off' : 'Sound on';
    ($('mute') as HTMLButtonElement).setAttribute('aria-pressed', String(sound.muted));
    ($('compare') as HTMLInputElement).checked = s.compare;
    ($('scene') as HTMLSelectElement).value = s.scene.id;
    ($('count') as HTMLSelectElement).value = String(s.n);
    ($('seed') as HTMLInputElement).value = String(s.seed);
    renderExits();
    $('before-note').textContent = `Before is ${s.pinned ? 'the layout you pinned' : 'the original venue'}.`;
    const prob = $('problem');
    prob.hidden = !s.startError;
    prob.textContent = s.startError;
    canvas.className = editing ? 'tool-draw' : 'tool-pick';
  }

  const row = (label: string, ...cells: string[]) => `<tr><td>${label}</td>${cells.map((c) => `<td>${c}</td>`).join('')}</tr>`;

  function renderMetrics(): void {
    const box = $('metrics');
    const { after, before, scene } = s;
    if (!after) {
      box.innerHTML = '<p class="empty">Ring the bell to begin the rehearsal. The numbers come straight from the simulation.</p>';
      return;
    }
    const done = s.mode === 'finished';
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
    const dClear = b.clearStep !== null && a.clearStep !== null ? signed((a.clearStep - b.clearStep) * DT_S, 1, ' s') : '–';
    let html = `<table class="m"><thead><tr><th></th><th>Before</th><th>After</th><th>Change</th></tr></thead><tbody>
      ${row('Clear time', clearText(b, before.finished()), clearText(a, after.finished()), dClear)}
      ${row('Peak density', `${b.peakDensity.toFixed(1)}`, `${a.peakDensity.toFixed(1)}`, signed(a.peakDensity - b.peakDensity, 1))}
      ${row('Severe jam', seconds(b.severeSteps), seconds(a.severeSteps), signed((a.severeSteps - b.severeSteps) * DT_S, 1, ' s'))}
      ${row('Exit use', exitShare(b, scene), exitShare(a, scene), '')}
      ${row('Still inside', String(b.remaining), String(a.remaining), '')}
    </tbody></table>`;
    if (done) {
      const v = verdict(b, a, scene.noiseBand);
      html += `<p class="verdict ${v.kind}">${v.kind === 'better' ? '▲ ' : v.kind === 'worse' ? '▼ ' : '≈ '}${v.text}</p>`;
    }
    box.innerHTML = html;
  }

  function renderGhost(): void {
    const card = $('card-ghost');
    const runs = [s.before, s.after].filter((r): r is Run => r !== null);
    if (s.possessed === null || runs.length === 0) {
      card.hidden = true;
      return;
    }
    card.hidden = false;
    const i = s.possessed;
    const line = (label: string, r: Run) => {
      const st = r.state;
      const done = st.status[i] === 1;
      const travel = done ? seconds(st.exitStep[i]!) : `${seconds(st.step)} so far`;
      const exit = done ? `Exit ${s.scene.exits[st.exitId[i]!]!.id}` : 'still inside';
      return `<tr><td>${label}</td><td>${travel}</td><td>${seconds(st.waitSteps[i]!)}</td><td>${exit}</td></tr>`;
    };
    const rows = runs.length === 2 ? line('Before', runs[0]!) + line('After', runs[1]!) : line('Run', runs[0]!);
    $('ghost').innerHTML = `<p class="hint" style="margin:0 0 6px">Spirit #${i + 1}. Click empty floor or press Escape to let go.</p>
      <table class="m"><thead><tr><th></th><th>Travel</th><th>Waiting</th><th>Left by</th></tr></thead><tbody>${rows}</tbody></table>`;
  }

  /* ---------- wiring ---------- */
  const sceneSel = $<HTMLSelectElement>('scene');
  SCENES.forEach((sc) => sceneSel.add(new Option(sc.name, sc.id)));
  sceneSel.addEventListener('change', () => {
    const next = SCENES.find((x) => x.id === sceneSel.value) ?? SCENES[0]!;
    blueprintCache.clear();
    if (attempt(s.loadScene(next))) changed();
  });
  $('count').addEventListener('change', (e) => {
    if (attempt(s.setCount(Number((e.target as HTMLSelectElement).value)))) changed();
    else renderControls();
  });
  $('seed').addEventListener('change', (e) => {
    if (attempt(s.setSeed(Number((e.target as HTMLInputElement).value)))) changed();
    else renderControls();
  });
  $('reseed').addEventListener('click', () => {
    if (attempt(s.setSeed(1 + Math.floor(Math.random() * 999_999)))) changed();
  });
  $('bell').addEventListener('click', ring);
  $('pause').addEventListener('click', togglePause);
  $('reset').addEventListener('click', reset);
  document.querySelectorAll<HTMLButtonElement>('[data-speed]').forEach((b) =>
    b.addEventListener('click', () => {
      if (!s.setSpeed(Number(b.dataset.speed))) return;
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
    const exit = s.scene.exits.find((x) => x.id === b?.dataset.exit);
    if (!b || !exit) return;
    if (attempt(s.setExitWidth(exit.id, (s.edits.exitWidths[exit.id] ?? exit.w0) + Number(b.dataset.d)))) changed();
  });
  $('pin').addEventListener('click', () => {
    if (!attempt(s.pin())) return;
    renderControls();
    toast('Pinned. The next run will show it as Before.');
  });
  $('compare').addEventListener('change', (e) => s.setCompare((e.target as HTMLInputElement).checked));
  $('oracle').addEventListener('click', consult);
  $('oracle-cancel').addEventListener('click', () => s.invalidateOracle());
  $('oracle-out').addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-apply]');
    if (b) applyCandidate(Number(b.dataset.apply));
  });
  $('afterimage').addEventListener('click', () => {
    s.setAfterimage(!s.afterimageOn);
    renderControls();
  });
  $('share').addEventListener('click', async () => {
    const note = $('share-note');
    const what = 'It carries the venue, your walls, the number of spirits and the seed.';
    try {
      await navigator.clipboard.writeText(location.href);
      note.textContent = `Link copied. ${what}`;
    } catch {
      note.textContent = `Copy the address bar. ${what}`;
    }
  });

  new ResizeObserver(resize).observe(wrap);
  window.addEventListener('beforeunload', () => sound.stopDrone());

  /* ---------- start from a link, if there is one ---------- */
  if (location.hash) {
    const r = decodeShare(location.hash, SCENES);
    if (!r.ok) notice(`That link could not be restored (${r.error}). Showing the first venue instead.`);
    else s.restore(r.value);
  }

  resize();
  changed();

  /* ---------- frame loop ---------- */
  let failures = 0;
  function frame(now: number): void {
    requestAnimationFrame(frame); // schedule first, so one bad frame cannot stop the loop
    try {
      const dt = (now - last) / 1000;
      last = now;
      if (s.mode === 'running') {
        if (s.advance(dt)) finishRun();
        else if (s.after) sound.setDrone(s.after.metrics.peakNow() / SEVERE_DENSITY);
      }
      if (s.mode !== 'editing' && now - panelAt > 120) {
        panelAt = now;
        renderMetrics();
        if (s.possessed !== null) renderGhost();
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
  }
  requestAnimationFrame(frame);
}
