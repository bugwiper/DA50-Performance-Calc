import type { Calibration, Corr, Flaps, Grid, Line, PerfData, Speed } from './perfdata';
export const L_PER_GAL = 3.785411784;
export const GAL_KG = L_PER_GAL * 0.84; // fuel density used by the AFM loading table (06-11)
/** De-icing fluid at 1.1 kg/l (Supplement S003, 6.4). */
export const tksKg = (gal: number) => gal >= 0 ? gal * L_PER_GAL * 1.1 : NaN;
/** Distances round up (ignoring floating point noise). */
export const up = (v: number) => Math.ceil(v - 1e-6);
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
    if (wi * wj * wk > 0) { const v = g.v[i + di][j + dj][k + dk]; if (v === null) throw new OutOfRange('No AFM data for this altitude and temperature'); s += wi * wj * wk * v; }
  return s;
}
/** Indices used for one axis, [lower, upper]. */
export function around(axis: number[], x: number, name: string): [number, number] {
  const [i, a] = bracket(axis, x, name); return [a < 1 ? i : i + 1, a > 0 ? i + 1 : i];
}
/** Table indices that take part in the interpolation, [lower, upper] per axis. The upper one is the conservative one. */
export function cells(g: Grid, m: number, p: number, t: number) {
  const used = ([i, f]: [number, number]): [number, number] => [f < 1 ? i : i + 1, f > 0 ? i + 1 : i];
  return { mass: used(bracket(g.mass, m, 'Mass')), pa: used(bracket(g.pa, p, 'Pressure altitude')), oat: used(bracket(g.oat, t, 'Temperature')) };
}
export function speed(l: Line, m: number) {
  if (!Number.isFinite(m)) return NaN; const i = l.mass.findIndex(x => m <= x); return l.kt[i < 0 ? l.kt.length - 1 : i];
}
export function cas(c: Calibration, ias: number) {
  const [i, a] = bracket(c.ias, ias, 'Airspeed'); return c.cas[i] + (a ? a * (c.cas[i + 1] - c.cas[i]) : 0);
}
/** grass: 0 paved, 1 up to 5 cm, 2 5-10 cm, 3 10-25 cm. slope > 0 = uphill. */
export interface Cond { mass: number; elev: number; qnh: number; oat: number; head: number; cross: number; slope: number; grass: number; wet: boolean; soft: boolean }
const windFactor = (c: Corr, head: number) => head >= 0 ? Math.max(0.5, 1 - c.headPerKt * head) : 1 - c.tailPerKt * head;
/** Everything the AFM applies to the ground roll: grass, soft ground, adverse slope. */
const rollFactor = (c: Corr, x: Cond, slope: number) =>
  (x.grass ? c.grass[x.grass - 1] * (x.wet ? c.grassWet : 1) * (x.soft ? c.soft : 1) : 1) * (1 + c.slopePerPct * Math.max(0, slope || 0));
/** The distance over 50 ft grows by the same metres as the ground roll: air distance stays as without surface effects. */
function distances(c: Corr, x: Cond, tableRoll: number, tableDist: number, slope: number) {
  const wind = windFactor(c, x.head), paved = !x.grass && x.wet ? c.pavedWet : 1, surface = rollFactor(c, x, slope);
  const base = tableRoll * wind * paved, roll = base * surface;
  return { roll, dist: roll + (tableDist * wind * paved - base), table: { roll: tableRoll, dist: tableDist }, wind, paved, surface };
}
export function takeoff(d: PerfData, x: Cond) {
  const pa = pressureAlt(x.elev, x.qnh), q = distances(d.to, x, lookup(d.run, x.mass, pa, x.oat), lookup(d.dist, x.mass, pa, x.oat), x.slope);
  return { ...q, run: q.roll };
}
export function landing(d: PerfData, x: Cond, flaps: Flaps = 'ldg') {
  const pa = pressureAlt(x.elev, x.qnh), ldg = flaps === 'ldg';
  return distances(d.ldg, x, lookup(ldg ? d.ldgRoll : d.abnRoll, x.mass, pa, x.oat), lookup(ldg ? d.ldgDist : d.abnDist, x.mass, pa, x.oat), -x.slope);
}
export const vref = (d: PerfData, flaps: Flaps, mass: number) => speed(d.speeds[({ ldg: 'vref', to: 'vrefTo', up: 'vrefUp' } as const)[flaps]], mass);
const trueSpeed = (kcas: number, pa: number, oat: number) => kcas / Math.sqrt((1 - 6.8756e-6 * pa) ** 5.2559 * 288.15 / (oat + 273.15));
/** Go-around at airfield height: flaps LDG, gear down, max power, at vREF. Gradient with ground speed, as for the climb. */
export function goAround(d: PerfData, x: Cond) {
  const pa = pressureAlt(x.elev, x.qnh), roc = lookup(d.ga, x.mass, pa, x.oat);
  const tas = trueSpeed(cas(d.cas.vy, vref(d, 'ldg', x.mass)), pa, x.oat), gs = Math.sqrt(Math.max(0, tas ** 2 - x.cross ** 2)) - x.head;
  if (!Number.isFinite(gs)) throw new OutOfRange('Wind missing');
  if (roc <= 0 || gs <= 0) throw new OutOfRange('No climb');
  return { roc, tas, gs, pa, grad: roc / gs * 0.98 };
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
  const tas = trueSpeed(cas(d.cas[key], speed(d.speeds[key], x.mass)), pa, t), w = windAloft(x.head, x.cross, h, model);
  const gs = Math.sqrt(Math.max(0, tas ** 2 - w.cross ** 2)) - w.head;
  if (roc <= 0 || gs <= 0) throw new OutOfRange('No climb');
  return { roc, tas, gs, wind: w, pa, oat: t, grad: roc / gs * 0.98 }; // AFM formula, with ground speed instead of TAS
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
export interface Point { alt: number; m: number; min: number }
/** Flight path for the graph: ground distance from brake release and minutes after 50 ft, per 50 ft up to `top` (ft MSL).
 *  Without a takeoff result it starts at the 50 ft point. Ends where the AFM data ends. */
export function climbProfile(d: PerfData, x: Cond, o: ClimbOpt, top: number): Point[] {
  const ground = Number.isFinite(o.run) && Number.isFinite(o.dist), lift = o.atDer ? o.tora : o.run;
  let m = ground ? lift + o.dist - o.run : 0, min = 0;
  const pts: Point[] = ground ? [{ alt: x.elev, m: 0, min }, { alt: x.elev, m: lift, min }] : [];
  pts.push({ alt: x.elev + 50, m, min });
  try {
    for (let a = 50; x.elev + a < top; a += 50) {
      const s = Math.min(50, top - x.elev - a), c = climbAt(d, x, o.key, o.model, a + s / 2), t = s / c.roc;
      min += t; m += c.gs * t / 60 * NM; pts.push({ alt: x.elev + a + s, m, min });
    }
  } catch (e) { if (!(e instanceof OutOfRange)) throw e; }
  return pts;
}
/** AFM time, fuel and distance from the airfield to a flight level: value at cruise minus value at the airfield.
 *  The table is ISA without wind; the ground distance here subtracts the mean headwind (app calculation) times the time. */
export function toCruise(d: PerfData, x: Cond, fl: number, model: boolean) {
  const dep = pressureAlt(x.elev, x.qnh), top = fl * 100, t = d.tfd;
  if (!(top > dep)) throw new OutOfRange('The cruise level is not above the airfield');
  const [i, a] = bracket(t.mass, x.mass, 'Mass');
  const at = (v: number[][], pa: number) => { const [j, b] = bracket(t.pa, pa, 'Cruise pressure altitude');
    const row = (m: number[]) => b ? m[j] + b * (m[j + 1] - m[j]) : m[j]; return a ? row(v[i]) + a * (row(v[i + 1]) - row(v[i])) : row(v[i]); };
  const diff = (v: number[][]) => at(v, top) - at(v, dep), time = diff(t.time), fuel = diff(t.fuel), air = diff(t.dist);
  let head = 0; for (let n = 0; n < 100; n++) head += windAloft(x.head, x.cross, (n + 0.5) * (top - dep) / 100, model).head / 100;
  return { time, fuel, air, head, dist: Math.max(0, air - head * time / 60), dep, top, isaDev: x.oat - isa(dep) };
}
/** Height above the airfield when crossing the DER after the real takeoff distance; NaN if still rolling. */
export function heightAtDer(d: PerfData, x: Cond, o: ClimbOpt) {
  if (!(o.run <= o.tora)) return NaN;
  if (o.dist >= o.tora) return 50 * (o.tora - o.run) / (o.dist - o.run);
  let left = o.tora - o.dist, h = 50;
  while (left > 0 && h < 5000) { const c = climbAt(d, x, o.key, o.model, h); left -= c.gs / 60 * NM * 10 / c.roc; h += 10; }
  return h;
}
