// ⚠ DEMO DATA. Invented numbers, only to try the app. Replace with the DA50 AFM tables.
export interface Grid { mass: number[]; pa: number[]; oat: number[]; v: number[][][] }
export interface Line { mass: number[]; kt: number[] }
export type Speed = 'vy' | 'vc';
export interface Corr { headPerKt: number; tailPerKt: number; grass: [number, number, number]; grassWet: number; soft: number; slopePerPct: number }
export interface PerfData {
  demo: boolean; source: string; mtom: number; mlm: number; maxFuelGal: number; maxTailwind: number;
  run: Grid; dist: Grid; ldgRoll: Grid; ldgDist: Grid;       // m
  roc: Record<Speed, Grid>;                                 // ft/min
  speeds: { vr: Line; v50: Line; vref: Line } & Record<Speed, Line>;   // KIAS
  to: Corr; ldg: Corr;
}
const mass = [1600, 1800, 1999], pa = [0, 2000, 4000, 6000, 8000, 10000, 12000, 14000, 16000], oat = [-30, -20, -10, 0, 10, 20, 30, 40, 50];
const make = (f: (m: number, p: number, t: number) => number, step: number): Grid =>
  ({ mass, pa, oat, v: mass.map(m => pa.map(p => oat.map(t => Math.round(f(m, p, t) / step) * step))) });
const dens = (p: number, t: number) => Math.pow(1 - 6.8756e-6 * p, 5.2559) * 288.15 / (t + 273.15);
const roc = (k: number) => make((m, p, t) => k * (1000 * (1999 / m) ** 1.6 - 0.03 * p - 5 * (t - 15 + 0.00198 * p)), 10);
const line = (a: number, b: number): Line => ({ mass: [1600, 1999], kt: [a, b] });
export const perf: PerfData = {
  demo: true, source: 'Demo values, not from the AFM', mtom: 1999, mlm: 1999, maxFuelGal: 49, maxTailwind: 10,
  run: make((m, p, t) => 400 * (m / 1999) ** 2.2 / dens(p, t) ** 1.8, 10), dist: make((m, p, t) => 750 * (m / 1999) ** 2.2 / dens(p, t) ** 1.8, 10),
  ldgRoll: make((m, p, t) => 350 * (m / 1999) / dens(p, t), 10), ldgDist: make((m, p, t) => 680 * (m / 1999) / dens(p, t), 10),
  roc: { vy: roc(1), vc: roc(0.92) },
  speeds: { vr: line(62, 70), v50: line(70, 78), vy: line(82, 90), vc: line(97, 97), vref: line(70, 78) },
  to: { headPerKt: 0.01, tailPerKt: 0.04, grass: [1.1, 1.2, 1.35], grassWet: 1.1, soft: 1.25, slopePerPct: 0.1 },
  ldg: { headPerKt: 0.01, tailPerKt: 0.04, grass: [1.15, 1.2, 1.3], grassWet: 1.2, soft: 1, slopePerPct: 0.1 },
};
