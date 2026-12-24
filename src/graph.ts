// Altitude over ground distance. One series; the table above it is the table view of the same numbers.
import type { Point } from './calc';

const NM = 1852, H = 220, L = 50, R = 10, T = 8, B = 34;
let picked: number | null = null; // distance in m the pilot tapped, kept across redraws
const svg = (tag: string, a: Record<string, string | number>, text = '') => {
  const e = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [k, v] of Object.entries(a)) e.setAttribute(k, String(v));
  if (text) e.textContent = text; return e;
};
const step = (span: number, steps: number[]) => steps.find(s => span / s <= 6) ?? steps[steps.length - 1];
const ft = (v: number) => (Math.round(v / 10) * 10).toLocaleString('en-US');

// the width is only known once the tab is shown, and changes when the device is turned
let observer: ResizeObserver | undefined, redraw = () => {};

export function drawGraph(box: HTMLElement, read: HTMLElement, pts: Point[], fromStart: boolean, level?: { alt: number; label: string }) {
  redraw = () => drawGraph(box, read, pts, fromStart, level);
  observer ??= (() => { let w = box.clientWidth; const o = new ResizeObserver(() => { if (box.clientWidth && box.clientWidth !== w) { w = box.clientWidth; redraw(); } }); o.observe(box); return o; })();
  box.hidden = read.hidden = pts.length < 2;
  if (box.hidden) return box.replaceChildren();
  const W = box.clientWidth || 340, end = pts[pts.length - 1], lo = Math.floor(pts[0].alt / 1000) * 1000, hi = Math.ceil(end.alt / 1000) * 1000;
  const xs = step(end.m / NM, [1, 2, 5, 10, 20, 50, 100]), max = Math.ceil(end.m / NM / xs) * xs * NM, ys = step(hi - lo, [500, 1000, 2000, 5000]);
  const px = (m: number) => L + (W - L - R) * m / max, py = (a: number) => T + (H - T - B) * (1 - (a - lo) / (hi - lo));
  const root = svg('svg', { viewBox: `0 0 ${W} ${H}`, width: W, height: H, role: 'img', 'aria-label': `Altitude over ground distance, ${ft(end.alt)} ft after ${(end.m / NM).toFixed(1)} NM` });
  for (let a = Math.ceil(lo / ys) * ys; a <= hi; a += ys) root.append(svg('line', { x1: L, x2: W - R, y1: py(a), y2: py(a), class: 'grid-l' }), svg('text', { x: L - 6, y: py(a) + 4, 'text-anchor': 'end' }, ft(a)));
  for (let n = 0; n * NM <= max + 1; n += xs) root.append(svg('text', { x: px(n * NM), y: H - B + 16, 'text-anchor': n ? 'middle' : 'start' }, String(n)));
  root.append(svg('text', { x: W - R, y: H - 3, 'text-anchor': 'end' }, fromStart ? 'NM from brake release' : 'NM from the 50 ft point'), svg('text', { x: 2, y: H - 3 }, 'ft MSL'));
  root.append(svg('path', { d: pts.map((p, i) => `${i ? 'L' : 'M'}${px(p.m).toFixed(1)} ${py(p.alt).toFixed(1)}`).join(''), class: 'path' }));
  const reached = level && pts.find(p => p.alt >= level.alt - 1e-6);
  if (level && level.alt <= hi) root.append(svg('line', { x1: L, x2: W - R, y1: py(level.alt), y2: py(level.alt), class: 'level' }), svg('text', { x: L + 6, y: py(level.alt) - 5 }, level.label));
  if (level && reached) root.append(svg('circle', { cx: px(reached.m), cy: py(level.alt), r: 4, class: 'mark' }));
  const cross = svg('line', { y1: T, y2: H - B, class: 'cross' }), dot = svg('circle', { r: 4, class: 'dot' }); root.append(cross, dot);
  const show = (m: number) => {
    const p = pts.reduce((a, b) => Math.abs(b.m - m) < Math.abs(a.m - m) ? b : a);
    for (const k of ['x1', 'x2']) cross.setAttribute(k, String(px(p.m)));
    dot.setAttribute('cx', String(px(p.m))); dot.setAttribute('cy', String(py(p.alt)));
    read.textContent = `${ft(p.alt)} ft after ${(p.m / NM).toFixed(1)} NM, ${Math.ceil(p.min - 1e-6)} min above 50 ft. Tap or drag the graph.`;
  };
  const move = (e: PointerEvent) => { const r = root.getBoundingClientRect(); picked = Math.max(0, ((e.clientX - r.left) * W / r.width - L) / (W - L - R) * max); show(picked); };
  root.addEventListener('pointerdown', move as EventListener); root.addEventListener('pointermove', move as EventListener);
  box.replaceChildren(root); show(picked ?? end.m);
}
