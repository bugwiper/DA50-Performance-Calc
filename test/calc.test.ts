import { describe, expect, it } from 'vitest';
import { GAL_KG, cas, cells, speed, tksKg, up, climbAt, climbProfile, climbTable, toCruise, goAround, vref, heading, heightAtDer, landing, lookup, parseWind, pressureAlt, takeoff, wholeComps, wind, windAloft, OutOfRange, type ClimbOpt, type Cond } from '../src/calc';
import { parseMetar, metarTime, pickMetar, sourceOf, wxFromMetar } from '../src/metar';
import { perf } from '../src/perfdata';
import { changelog, changesSince, newer } from '../src/changelog';
import pkg from '../package.json';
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
  it('fuel at the AFM density', () => expect(49 * GAL_KG).toBeCloseTo(155.8, 1));
  it('TKS fluid at 1.1 kg/l', () => { expect(tksKg(0)).toBe(0); expect(tksKg(-1)).toBeNaN(); expect(tksKg(8.3)).toBeCloseTo(34.6, 1); });
});
// expected numbers are read off the AFM pages (05-13, 05-15, 05-21, 05-40)
describe('tables', () => {
  it('spot values', () => {
    expect([lookup(perf.run, 1999, 0, 20), lookup(perf.dist, 1999, 0, 20)]).toEqual([420, 760]);
    expect([lookup(perf.run, 1999, 10000, 30), lookup(perf.dist, 1999, 10000, 30)]).toEqual([1200, 2380]);
    expect([lookup(perf.run, 1800, 5000, 40), lookup(perf.dist, 1600, 3000, 0)]).toEqual([590, 460]);
    expect([lookup(perf.ldgRoll, 1999, 0, 20), lookup(perf.ldgDist, 1999, 4000, 30)]).toEqual([360, 920]);
    expect([lookup(perf.roc.vy, 1999, 0, 0), lookup(perf.roc.vy, 1800, 6000, 40), lookup(perf.roc.vc, 1999, 10000, -20)]).toEqual([710, 660, 740]);
  });
  it('hits grid points exactly', () => perf.run.mass.forEach((m, i) => perf.run.pa.forEach((p, j) => perf.run.oat.forEach((t, k) => { const v = perf.run.v[i][j][k]; if (v !== null) expect(lookup(perf.run, m, p, t)).toBeCloseTo(v); }))));
  it('interpolates linearly', () => expect(lookup(perf.run, 1999, 500, 25)).toBeCloseTo((420 + 450 + 450 + 480) / 4));
  it('never extrapolates upward, clamps downward, refuses empty cells', () => {
    expect(() => lookup(perf.run, 2000, 0, 15)).toThrow(OutOfRange); expect(() => lookup(perf.run, 1900, 0, 51)).toThrow(OutOfRange); expect(() => lookup(perf.run, 1999, 5500, 45)).toThrow(OutOfRange);
    expect(lookup(perf.run, 1500, -500, -20)).toBe(230);
  });
  it('knows which cells were used', () => expect(cells(perf.run, 1700, 500, 20)).toEqual({ mass: [0, 1], pa: [0, 1], oat: [2, 2] }));
});
describe('takeoff and landing', () => {
  const s: Cond = { ...x, mass: 1999, elev: 0, oat: 20 }; // roll 420, over 50 ft 760
  it('surface lengthens the roll, the distance grows by the same metres', () => { const q = takeoff(perf, { ...s, grass: 1 }); expect(q.run).toBeCloseTo(462); expect(q.dist).toBeCloseTo(802); });
  it('wind acts on both, surface factors multiply', () => {
    const w = takeoff(perf, { ...s, head: -5 }); expect([up(w.run), up(w.dist)]).toEqual([504, 912]);
    const q = takeoff(perf, { ...s, head: -5, grass: 2, wet: true, soft: true, slope: 1 });
    expect(q.run).toBeCloseTo(504 * 1.15 * 1.1 * 1.45 * 1.14); expect(q.dist - q.run).toBeCloseTo(912 - 504);
    expect(takeoff(perf, { ...s, head: 10 }).dist).toBeCloseTo(760 * 0.92);
  });
  it('wet and soft only count on grass for takeoff; downhill not at all', () => expect(takeoff(perf, { ...s, wet: true, soft: true, slope: -2 }).run).toBeCloseTo(420));
  it('landing: wet pavement, tailwind, downhill', () => {
    expect(landing(perf, { ...s, wet: true }).dist).toBeCloseTo(690 * 1.15);
    expect(landing(perf, { ...s, head: -3 }).dist).toBeCloseTo(690 * 1.1);
    const q = landing(perf, { ...s, slope: -1 }); expect(q.roll).toBeCloseTo(360 * 1.2); expect(q.dist).toBeCloseTo(690 + 72);
  });
  it('speeds by mass band', () => { expect([1500, 1600, 1601, 1800, 1801].map(m => speed(perf.speeds.vr, m))).toEqual([59, 59, 64, 64, 68]); expect(speed(perf.speeds.vref, 1999)).toBe(77); });
});
describe('climb', () => {
  it('gradient is rate of climb over ground speed times 0.98, TAS from calibrated airspeed', () => {
    const c = climbAt(perf, { ...x, elev: 0, oat: 15, head: 10 }, 'vc', false, 0);
    expect(cas(perf.cas.vc, 94)).toBeCloseTo(92); expect(c.tas).toBeCloseTo(92, 0); expect(c.gs).toBeCloseTo(c.tas - 10); expect(c.grad).toBeCloseTo(c.roc / c.gs * 0.98);
  });
  it('wind model doubles and veers to the right at 2000 ft', () => { const w = windAloft(10, 0, 3000, true); expect(Math.hypot(w.head, w.cross)).toBeCloseTo(20); expect(w.head).toBeCloseTo(17.32, 1); expect(w.cross).toBeCloseTo(10); expect(windAloft(10, 0, 3000, false).head).toBe(10); });
  it('total gradient equals hand calculation with straight path', () => {
    const r = climbTable(perf, x, o, [2300])[0], g = climbAt(perf, x, 'vy', false, 525).grad / 100; const past = 950 * 0.3048 / g - (1500 - t0.dist); expect(r.grad).toBeCloseTo(984 * 0.3048 / past * 100, 0); });
  it('actual beats lift-off at DER, intersection costs gradient', () => { const g = (p: Partial<ClimbOpt>) => climbTable(perf, x, { ...o, ...p }, [4000])[0].grad; expect(g({})).toBeGreaterThan(g({ tora: 1000 })); expect(g({ tora: 1000 })).toBeGreaterThan(g({ atDer: true })); expect(g({ atDer: true, tora: 1000 })).toBe(g({ atDer: true })); });
  it('rows at or below the airfield stay empty', () => { const r = climbTable(perf, x, o, [0, 1000, 2000]); expect(r[0].roc).toBeNaN(); expect(r[1].roc).toBeNaN(); expect(r[2].roc).toBeGreaterThan(0); });
  it('height at DER', () => { expect(heightAtDer(perf, x, o)).toBeGreaterThan(50); expect(heightAtDer(perf, x, { ...o, tora: (t0.run + t0.dist) / 2 })).toBeCloseTo(25); expect(heightAtDer(perf, x, { ...o, tora: 100 })).toBeNaN(); });
});
describe('metar', () => {
  it('takes the nearest station with a current report', () => {
    const now = new Date('2026-12-24T11:40Z'), raws = ['EDSB 241120Z 20013KT 09/05 Q1026', 'EDDS 241120Z 24011KT 08/04 Q1022', 'EDTY 240620Z 25017KT 07/06 Q1021', null];
    expect(pickMetar(raws, ['EDTY', 'EDDS', 'EDSB'], now)!.icao).toBe('EDDS'); expect(pickMetar(raws, ['EDTY'], now)).toBeNull();
  });
  it('parses', () => expect(parseMetar('METAR EDDS 212150Z AUTO 24008G19KT 9999 FEW014 M02/M05 Q0994 TEMPO 27025KT')).toMatchObject({ icao: 'EDDS', dir: 240, kt: 8, gust: 19, oat: -2, qnh: 994, vrb: false }));
  it('VRB, inches, MPS', () => { expect(parseMetar('KJFK 010051Z VRB03KT 10SM 07/02 A2992 RMK AO2')).toMatchObject({ vrb: true, dir: null, kt: 3, qnh: 1013 }); expect(parseMetar('LKPR 010051Z 24005MPS CAVOK 07/02 Q1013')!.kt).toBe(10); });
  it('missing groups stay empty', () => expect(parseMetar('EDTY 212150Z /////KT //// ///// Q////')).toMatchObject({ kt: null, oat: null, qnh: null }));
  it('time across month end', () => expect(metarTime(parseMetar('EDDS 312350Z 24008KT 07/02 Q1013')!, new Date('2027-01-01T00:10Z'))).toBe(Date.UTC(2026, 11, 31, 23, 50)));
});

it('turns a METAR into field values and names their source', () => {
  const x = wxFromMetar(parseMetar('EDDS 241120Z 24008G18KT 9999 06/02 Q1009')!, 3);
  expect(x).toEqual({ wind: '237/08', gust: 18, qnh: '1009', oat: '6' });
  expect(wxFromMetar(parseMetar('EDDS 241120Z 00305KT 9999 06/02 Q1009')!, 3).wind).toBe('360/05');
  expect([sourceOf('1009', x.qnh, '1013'), sourceOf('1013', x.qnh, '1013'), sourceOf('1010', x.qnh, '1013'), sourceOf('1013', undefined, '1013')]).toEqual(['metar', 'default', 'manual', 'default']);
});
describe('changelog', () => {
  it('has an entry for the version in package.json', () => expect(changelog[0].version).toBe(pkg.version));
  it('lists what is newer than the installed version', () => {
    expect(newer('0.10.0', '0.9.1')).toBe(true); expect(newer('0.3.0', '0.3.0')).toBe(false);
    expect(changesSince('0.2.0', '0.3.0').map(e => e.version)).toEqual(['0.3.0']);
    expect(changesSince('0.3.0', '0.3.0')).toEqual([]);
  });
});
describe('climb profile', () => {
  const full = { ...o, key: 'vc' as const }, p = climbProfile(perf, x, full, 10000);
  it('starts on the runway, only climbs, ends at the top', () => {
    expect(p[0]).toEqual({ alt: x.elev, m: 0, min: 0 }); expect(p[p.length - 1].alt).toBe(10000);
    p.slice(1).forEach((q, i) => { expect(q.alt).toBeGreaterThanOrEqual(p[i].alt); expect(q.m).toBeGreaterThan(p[i].m); });
  });
  it('agrees with the gradient in the table', () => {
    const [row] = climbTable(perf, x, full, [5000]), at = p.find(q => Math.abs(q.alt - 5000) < 1e-6)!;
    expect(row.grad).toBeCloseTo((5000 - x.elev - 16) * 0.3048 / (at.m - full.tora) * 100, 6);
  });
  it('without a takeoff result starts at 50 ft', () => expect(climbProfile(perf, x, { ...full, run: NaN, dist: NaN }, 3000)[0]).toEqual({ alt: x.elev + 50, m: 0, min: 0 }));
});
describe('climb to cruise', () => {
  const c = { ...x, elev: 0, mass: 1999 };
  it('gives the table value from sea level', () => {
    const q = toCruise(perf, c, 100, false);
    expect([q.time, q.fuel, q.air, q.dist]).toEqual([14, 3.4, 21, 21]);
  });
  it('subtracts the airfield altitude and interpolates mass and altitude', () => {
    const q = toCruise(perf, { ...c, elev: 2000, mass: 1899.5 }, 90, false);
    expect(q.time).toBeCloseTo((11 + 14) / 4 + (9 + 12) / 4 - (3 + 3) / 2, 6);
  });
  it('wind changes only the ground distance', () => {
    expect(toCruise(perf, { ...c, head: 30 }, 100, false).dist).toBeCloseTo(21 - 30 * 14 / 60, 6);
    expect(toCruise(perf, { ...c, head: -30 }, 100, false).dist).toBeCloseTo(21 + 30 * 14 / 60, 6);
  });
  it('uses the lowest mass below the table and refuses above it', () => {
    expect(toCruise(perf, { ...c, mass: 1500 }, 100, false).time).toBe(10);
    expect(() => toCruise(perf, { ...c, mass: 2000 }, 100, false)).toThrow();
    expect(() => toCruise(perf, c, 210, false)).toThrow();
    expect(() => toCruise(perf, { ...c, elev: 5000 }, 30, false)).toThrow();
  });
});
describe('landing flaps and go-around', () => {
  const c = { ...x, elev: 0, mass: 1999, oat: 20 };
  it('vREF per flaps and mass band', () => {
    expect([vref(perf, 'ldg', 1999), vref(perf, 'to', 1999), vref(perf, 'up', 1999)]).toEqual([77, 85, 94]);
    expect([vref(perf, 'ldg', 1600), vref(perf, 'to', 1601), vref(perf, 'up', 1800)]).toEqual([73, 79, 90]);
  });
  it('flaps T/O and UP use the abnormal flap table', () => {
    expect(landing(perf, c).table).toEqual({ roll: 360, dist: 690 });
    expect(landing(perf, c, 'to').table).toEqual({ roll: 500, dist: 920 });
    expect(landing(perf, c, 'up').table).toEqual(landing(perf, c, 'to').table);
  });
  it('go-around: table rate and gradient with ground speed', () => {
    const q = goAround(perf, c);
    expect(q.roc).toBe(445); expect(q.grad).toBeCloseTo(445 / q.gs * 0.98, 6);
    expect(goAround(perf, { ...c, head: 10 }).grad).toBeGreaterThan(q.grad);
    expect(() => goAround(perf, { ...c, mass: 2000 })).toThrow();
    expect(() => goAround(perf, { ...c, oat: 40, elev: 7000 })).not.toThrow(); // next to a cell without data
    expect(() => goAround(perf, { ...c, oat: 50, elev: 7000 })).toThrow();
  });
});
