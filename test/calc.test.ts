import { describe, expect, it } from 'vitest';
import { GAL_KG, climbAt, climbTable, heading, heightAtDer, landing, lookup, parseWind, pressureAlt, takeoff, wholeComps, wind, windAloft, OutOfRange, type ClimbOpt, type Cond } from '../src/calc';
import { parseMetar, metarTime } from '../src/metar';
import { perf } from '../src/perfdata';
const x: Cond = { mass: 1900, elev: 1300, qnh: 1013.25, oat: 15, head: 0, cross: 0, slope: 0, grass: 0, wet: false, soft: false };
const t0 = takeoff(perf, x), o: ClimbOpt = { key: 'vy', model: false, total: true, atDer: false, tora: 1500, ...t0 };
describe('atmosphere and wind', () => {
  it('pressure altitude', () => { expect(pressureAlt(1000, 1013.25)).toBeCloseTo(1000); expect(pressureAlt(0, 1003.25)).toBeGreaterThan(270); expect(pressureAlt(0, 1003.25)).toBeLessThan(285); });
  it('components', () => { expect(wind(250, 10, 250).head).toBeCloseTo(10); expect(wind(70, 10, 250).head).toBeCloseTo(-10); expect(wind(340, 10, 250).cross).toBeCloseTo(10); });
  it('whole knots: tail and cross up, head down', () => {
    expect(wholeComps(-10.4, -3.2)).toEqual({ tail: true, left: true, head: 11, cross: 4 });
    expect(wholeComps(7.8, 0.3)).toEqual({ tail: false, left: false, head: 7, cross: 1 });
    expect(wholeComps(-0.3, 0)).toMatchObject({ tail: true, head: 1, cross: 0 });
    const w = wind(160, 10, 250); // pure crosswind, no float noise turned into a knot
    expect(wholeComps(w.head, w.cross)).toEqual({ tail: false, left: true, head: 0, cross: 10 });
  });
  it('wind entry', () => {
    expect(parseWind('240/8')).toEqual({ vrb: false, dir: 240, kt: 8 }); expect(parseWind('VRB/03')).toMatchObject({ vrb: true, kt: 3 });
    expect(parseWind('000/00')).toMatchObject({ kt: 0 }); expect(parseWind('360/08')).toMatchObject({ dir: 360 });
    for (const s of ['000/08', '/08', '240/', '24/08', '400/08', '']) expect(parseWind(s)).toBeNull();
  });
  it('heading shorthand', () => { expect(heading('25')).toBe(250); expect(heading('07')).toBe(70); expect(heading('072')).toBe(72); expect(heading('400')).toBeNaN(); });
  it('fuel', () => expect(49 * GAL_KG).toBeCloseTo(149.1, 0));
});
describe('tables', () => {
  it('hits grid points exactly', () => perf.run.mass.forEach((m, i) => perf.run.pa.forEach((p, j) => perf.run.oat.forEach((t, k) => expect(lookup(perf.run, m, p, t)).toBeCloseTo(perf.run.v[i][j][k])))));
  it('midpoint is the mean', () => { const g = perf.run; expect(lookup(g, 1600, 1000, 10)).toBeCloseTo((g.v[0][0][4] + g.v[0][1][4]) / 2); });
  it('never extrapolates upward, clamps downward', () => { expect(() => lookup(perf.run, 2100, 0, 15)).toThrow(OutOfRange); expect(() => lookup(perf.run, 1900, 0, 55)).toThrow(OutOfRange); expect(lookup(perf.run, 1500, -500, 10)).toBe(perf.run.v[0][0][4]); });
});
describe('takeoff and landing', () => {
  it('tailwind, grass, slope lengthen', () => { expect(takeoff(perf, { ...x, head: -3 }).run / t0.run).toBeCloseTo(1.12); expect(takeoff(perf, { ...x, grass: 2, wet: true }).run / t0.run).toBeCloseTo(1.32); expect(takeoff(perf, { ...x, slope: 1 }).run / t0.run).toBeCloseTo(1.1); expect(takeoff(perf, { ...x, slope: -1 }).run).toBe(t0.run); });
  it('wet and soft only count on grass', () => expect(takeoff(perf, { ...x, wet: true, soft: true }).run).toBe(t0.run));
  it('downhill lengthens landing', () => expect(landing(perf, { ...x, slope: -1 }).dist).toBeGreaterThan(landing(perf, x).dist));
});
describe('climb', () => {
  it('wind model doubles and veers to the right at 2000 ft', () => { const w = windAloft(10, 0, 3000, true); expect(Math.hypot(w.head, w.cross)).toBeCloseTo(20); expect(w.head).toBeCloseTo(17.32, 1); expect(w.cross).toBeCloseTo(10); expect(windAloft(10, 0, 3000, false).head).toBe(10); });
  it('total gradient equals hand calculation with straight path', () => {
    const r = climbTable(perf, x, o, [2300])[0], g = climbAt(perf, x, 'vy', false, 525).grad / 100; const past = 950 * 0.3048 / g - (1500 - t0.dist); expect(r.grad).toBeCloseTo(984 * 0.3048 / past * 100, 0); });
  it('actual beats lift-off at DER, intersection costs gradient', () => { const g = (p: Partial<ClimbOpt>) => climbTable(perf, x, { ...o, ...p }, [4000])[0].grad; expect(g({})).toBeGreaterThan(g({ tora: 1000 })); expect(g({ tora: 1000 })).toBeGreaterThan(g({ atDer: true })); expect(g({ atDer: true, tora: 1000 })).toBe(g({ atDer: true })); });
  it('rows at or below the airfield stay empty', () => { const r = climbTable(perf, x, o, [0, 1000, 2000]); expect(r[0].roc).toBeNaN(); expect(r[1].roc).toBeNaN(); expect(r[2].roc).toBeGreaterThan(0); });
  it('height at DER', () => { expect(heightAtDer(perf, x, o)).toBeGreaterThan(50); expect(heightAtDer(perf, x, { ...o, tora: (t0.run + t0.dist) / 2 })).toBeCloseTo(25); expect(heightAtDer(perf, x, { ...o, tora: 100 })).toBeNaN(); });
});
describe('metar', () => {
  it('parses', () => expect(parseMetar('METAR EDDS 212150Z AUTO 24008G19KT 9999 FEW014 M02/M05 Q0994 TEMPO 27025KT')).toMatchObject({ icao: 'EDDS', dir: 240, kt: 8, gust: 19, oat: -2, qnh: 994, vrb: false }));
  it('VRB, inches, MPS', () => { expect(parseMetar('KJFK 010051Z VRB03KT 10SM 07/02 A2992 RMK AO2')).toMatchObject({ vrb: true, dir: null, kt: 3, qnh: 1013 }); expect(parseMetar('LKPR 010051Z 24005MPS CAVOK 07/02 Q1013')!.kt).toBe(10); });
  it('missing groups stay empty', () => expect(parseMetar('EDTY 212150Z /////KT //// ///// Q////')).toMatchObject({ kt: null, oat: null, qnh: null }));
  it('time across month end', () => expect(metarTime(parseMetar('EDDS 312350Z 24008KT 07/02 Q1013')!, new Date('2027-01-01T00:10Z'))).toBe(Date.UTC(2026, 11, 31, 23, 50)));
});
