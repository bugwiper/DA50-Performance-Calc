// Tables: src/afm.json, generated from the AFM by scripts/build-afm.py. Factors and speeds: typed in by hand,
// each with its AFM page. Not yet proofread by the pilot (verified: false).
import afm from './afm.json';
export interface Grid { mass: number[]; pa: number[]; oat: number[]; v: (number | null)[][][] }
/** One speed per mass band: up to mass[0], up to mass[1], ... */
export interface Line { mass: number[]; kt: number[] }
export interface Calibration { ias: number[]; cas: number[] }
export type Speed = 'vy' | 'vc';
export type Flaps = 'ldg' | 'to' | 'up';
/** Time (min), fuel (US gal) and distance (NM) from sea level, ISA, per mass and pressure altitude. */
export interface Tfd { mass: number[]; pa: number[]; time: number[][]; fuel: number[][]; dist: number[][] }
export interface Corr { headPerKt: number; tailPerKt: number; grass: number[]; grassWet: number; soft: number; slopePerPct: number; pavedWet: number }
export interface PerfData {
  verified: boolean; source: string; mtom: number; mlm: number; maxFuelGal: number; maxTksGal: number; minIceTksGal: number; demonstratedCross: number;
  run: Grid; dist: Grid; ldgRoll: Grid; ldgDist: Grid;       // m
  abnRoll: Grid; abnDist: Grid;                             // m, landing with flaps T/O or UP (one table for both)
  ga: Grid;                                                 // go-around ft/min, flaps LDG
  roc: Record<Speed, Grid>;                                 // ft/min
  tfd: Tfd;                                                 // cruise climb, AFM 05-19 to 05-21
  speeds: { vr: Line; v50: Line; vref: Line; vrefTo: Line; vrefUp: Line } & Record<Speed, Line>;   // KIAS
  cas: Record<Speed, Calibration>;
  to: Corr; ldg: Corr;
}
const grid = (t: { pa: number[]; oat: number[] }, v: (number | null)[][][]): Grid => ({ mass: afm.mass, pa: t.pa, oat: t.oat, v });
const line = (...kt: number[]): Line => ({ mass: afm.mass, kt });
export const perf: PerfData = {
  verified: false, source: afm.source,
  mtom: 1999, mlm: 1999, maxFuelGal: 49,                   // AFM 02-07, 02-17
  maxTksGal: 8.3, minIceTksGal: 6.1,                       // Supplement S003, 2.16
  demonstratedCross: 22,                                   // AFM 05-9
  run: grid(afm.to, afm.to.roll), dist: grid(afm.to, afm.to.dist),
  ldgRoll: grid(afm.ldg, afm.ldg.roll), ldgDist: grid(afm.ldg, afm.ldg.dist),
  abnRoll: grid(afm.abn, afm.abn.roll), abnDist: grid(afm.abn, afm.abn.dist),
  ga: grid(afm.ga, afm.ga.roc),
  roc: { vy: grid(afm.vy, afm.vy.roc), vc: grid(afm.vc, afm.vc.roc) },
  tfd: { mass: afm.mass, pa: afm.tfd.pa, time: afm.tfd.time, fuel: afm.tfd.fuel, dist: afm.tfd.dist },
  speeds: { vr: line(59, 64, 68), v50: line(69, 73, 79), vy: line(79, 79, 79), vc: line(94, 94, 94), vref: line(73, 75, 77), vrefTo: line(77, 79, 85), vrefUp: line(84, 90, 94) }, // AFM 04-5, vREF also 04-45
  cas: { vy: afm.cas.to, vc: afm.cas.up },                 // AFM 05-5 (flaps T/O), 05-6 (flaps UP)
  to: { headPerKt: 0.04 / 5, tailPerKt: 0.2 / 5, grass: [1.1, 1.15, 1.25], grassWet: 1.1, soft: 1.45, slopePerPct: 0.14, pavedWet: 1 },  // AFM 05-11
  ldg: { headPerKt: 0.1 / 20, tailPerKt: 0.1 / 3, grass: [1.1, 1.15, 1.25], grassWet: 1.1, soft: 1.1, slopePerPct: 0.2, pavedWet: 1.15 }, // AFM 05-38
};
