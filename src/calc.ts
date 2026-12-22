import type { Corr, Grid, Line, PerfData, Speed } from './perfdata';
export const GAL_KG = 3.785411784 * 0.804; // Jet A-1 at 0.804 kg/l
const rad = Math.PI / 180;

export const pressureAlt = (elev: number, qnh: number) => elev + 145366.45 * (1 - (qnh / 1013.25) ** 0.190284);
export const isa = (pa: number) => 15 - 1.98 * pa / 1000;
export const densityAlt = (pa: number, oat: number) => pa + 118.8 * (oat - isa(pa));
/** head > 0 = headwind, cross > 0 = from the right */
export const wind = (dir: number, kt: number, rwy: number) =>
  ({ head: kt * Math.cos((dir - rwy) * rad), cross: kt * Math.sin((dir - rwy) * rad) });

/** "240/08" or "VRB/03". North is 360: 000 only means calm, so 000 with a speed counts as missing. */
export function parseWind(s: string) {
  const m = s.match(/^(\d{3}|VRB)\/(\d{1,3})$/);
  return m && !(+m[1] > 360) && !(m[1] === '000' && +m[2] > 0) ? { vrb: m[1] === 'VRB', dir: +m[1], kt: +m[2] } : null;
}

/** Whole knots for display and manual entry: tailwind and crosswind round up, headwind rounds down. */
export function wholeComps(head: number, cross: number) {
  const up = (v: number) => Math.ceil(v - 1e-6), tail = head < -1e-6, c = up(Math.abs(cross)) || 0;
  return { tail, left: c > 0 && cross < 0, head: (tail ? up(-head) : Math.floor(head + 1e-6)) || 0, cross: c };
}

/** "25" -> 250, "07" -> 70, "072" -> 72 */
export function heading(s: string): number {
  s = s.trim(); if (!/^\d{1,3}$/.test(s)) return NaN;
  const n = s.length <= 2 && +s <= 36 ? +s * 10 : +s; return n > 360 ? NaN : n;
}
export function num(s: string): number { s = s.trim().replace(',', '.').replace('−', '-'); return s === '' ? NaN : Number(s); }

export class OutOfRange extends Error {}
/** Below the table: use the lowest row (conservative). Above it: refuse. Never extrapolates. */
function bracket(axis: number[], x: number, name: string): [number, number] {
  if (!Number.isFinite(x)) throw new OutOfRange(`${name} missing`);
  if (x <= axis[0]) return [0, 0];
  if (x > axis[axis.length - 1]) throw new OutOfRange(`${name} above table (max ${axis[axis.length - 1]})`);
  let i = 0; while (x > axis[i + 1]) i++;
  return [i, (x - axis[i]) / (axis[i + 1] - axis[i])];
}
export function lookup(g: Grid, m: number, p: number, t: number): number {
  const [i, a] = bracket(g.mass, m, 'Mass'), [j, b] = bracket(g.pa, p, 'Pressure altitude'), [k, c] = bracket(g.oat, t, 'Temperature');
  let s = 0;
  for (const [di, wi] of [[0, 1 - a], [1, a]]) for (const [dj, wj] of [[0, 1 - b], [1, b]]) for (const [dk, wk] of [[0, 1 - c], [1, c]])
    if (wi * wj * wk > 0) s += wi * wj * wk * g.v[i + di][j + dj][k + dk];
  return s;
}
export function speed(l: Line, m: number) {
  const { mass: x, kt: y } = l, n = x.length - 1; if (!Number.isFinite(m)) return NaN; if (m <= x[0]) return y[0]; if (m >= x[n]) return y[n];
  let i = 0; while (m > x[i + 1]) i++; return y[i] + (y[i + 1] - y[i]) * (m - x[i]) / (x[i + 1] - x[i]);
}
/** grass: 0 paved, 1 up to 5 cm, 2 5-10 cm, 3 10-25 cm. slope > 0 = uphill. */
export interface Cond { mass: number; elev: number; qnh: number; oat: number; head: number; cross: number; slope: number; grass: number; wet: boolean; soft: boolean }
const factor = (c: Corr, x: Cond, slope: number) =>
  (x.head >= 0 ? Math.max(0.5, 1 - c.headPerKt * x.head) : 1 - c.tailPerKt * x.head) *
  (x.grass ? c.grass[x.grass - 1] * (x.wet ? c.grassWet : 1) * (x.soft ? c.soft : 1) : 1) * (1 + c.slopePerPct * Math.max(0, slope || 0));

export function takeoff(d: PerfData, x: Cond) {
  const pa = pressureAlt(x.elev, x.qnh), k = factor(d.to, x, x.slope);
  return { run: lookup(d.run, x.mass, pa, x.oat) * k, dist: lookup(d.dist, x.mass, pa, x.oat) * k };
}
export function landing(d: PerfData, x: Cond) {
  const pa = pressureAlt(x.elev, x.qnh), k = factor(d.ldg, x, -x.slope);
  return { roll: lookup(d.ldgRoll, x.mass, pa, x.oat) * k, dist: lookup(d.ldgDist, x.mass, pa, x.oat) * k };
}

/** Rule of thumb: from the surface to 2000 ft AGL the wind doubles and veers 30° to the right, constant above. */
export function windAloft(head: number, cross: number, agl: number, model: boolean) {
  if (!model) return { head, cross };
  const f = Math.min(1, Math.max(0, agl / 2000)), v = Math.hypot(head, cross) * (1 + f), a = Math.atan2(cross, head) + 30 * f * rad;
  return { head: v * Math.cos(a), cross: v * Math.sin(a) };
}
/** Climb straight ahead on the runway track. h = height above the airfield in ft. */
export function climbAt(d: PerfData, x: Cond, key: Speed, model: boolean, h: number) {
  const pa = pressureAlt(x.elev, x.qnh) + h, t = x.oat - 1.98 * h / 1000, roc = lookup(d.roc[key], x.mass, pa, t);
  const sigma = (1 - 6.8756e-6 * pa) ** 5.2559 * 288.15 / (t + 273.15), tas = speed(d.speeds[key], x.mass) / Math.sqrt(sigma), w = windAloft(x.head, x.cross, h, model);
  const gs = Math.sqrt(Math.max(0, tas ** 2 - w.cross ** 2)) - w.head;
  if (roc <= 0 || gs <= 0) throw new OutOfRange('No climb');
  return { roc, gs, grad: roc / (gs * 101.2686) * 100 };
}
const NM = 1852, OIS = 16; // SID gradients start 16 ft above the DER
export interface ClimbOpt { key: Speed; model: boolean; total: boolean; atDer: boolean; tora: number; run: number; dist: number }
/** From 50 ft up to h: minutes and metres. */
function climbTo(d: PerfData, x: Cond, o: ClimbOpt, h: number) {
  let min = 0, m = 0;
  for (let a = 50; a < h; a += 50) { const s = Math.min(50, h - a), c = climbAt(d, x, o.key, o.model, a + s / 2), t = s / c.roc; min += t; m += c.gs * t / 60 * NM; }
  return { min, m };
}
export interface Row { alt: number; roc: number; grad: number; beforeDer?: boolean }
export function climbTable(d: PerfData, x: Cond, o: ClimbOpt, alts: number[]): Row[] {
  return alts.map(alt => {
    const h = alt - x.elev, none = { alt, roc: NaN, grad: NaN };
    if (!(h > 50)) return none;
    try {
      if (!o.total) return { alt, ...climbAt(d, x, o.key, o.model, h) };
      const c = climbTo(d, x, o, h), roc = (h - 50) / c.min;
      // metres past the DER: 50 ft point after the real takeoff distance, or lift-off exactly at the DER
      const past = (o.atDer ? o.dist - o.run : o.dist - o.tora) + c.m;
      if (!Number.isFinite(past)) return { alt, roc, grad: NaN };
      return past <= 0 ? { alt, roc, grad: NaN, beforeDer: true } : { alt, roc, grad: (h - OIS) * 0.3048 / past * 100 };
    } catch (e) { if (e instanceof OutOfRange) return none; throw e; }
  });
}
/** Height above the airfield when crossing the DER after the real takeoff distance; NaN if still rolling. */
export function heightAtDer(d: PerfData, x: Cond, o: ClimbOpt) {
  if (!(o.run <= o.tora)) return NaN;
  if (o.dist >= o.tora) return 50 * (o.tora - o.run) / (o.dist - o.run);
  let left = o.tora - o.dist, h = 50;
  while (left > 0 && h < 5000) { const c = climbAt(d, x, o.key, o.model, h); left -= c.gs / 60 * NM * 10 / c.roc; h += 10; }
  return h;
}
