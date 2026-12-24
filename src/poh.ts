// Overlay with the original AFM page and the values used for a result marked on it.
import afm from './afm.json';
import { around, cells, climbAt, goAround, toCruise, landing, pressureAlt, up, type Cond } from './calc';
import { perf, type Flaps, type Grid, type Speed } from './perfdata';

type Page = { label: string; rows?: number[][]; cols?: number[][]; marks?: Record<string, number[]> };
const pages = afm.pages as unknown as Record<string, Page>;
type Box = { x: number[]; y: number[]; hi?: boolean };
type View = { page: number; boxes: Box[] };
const $ = (id: string) => document.getElementById(id)!;
const chip = (text: string, on: boolean, f: () => void) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = text; if (on) b.className = 'on'; b.onclick = f; return b; };
const r = (v: number) => Math.round(v), f2 = (v: number) => (Math.round(v * 1000) / 1000).toString();

function show(title: string, sum: string[], views: View[], at = 0) {
  const dlg = $('poh') as HTMLDialogElement, v = views[at], p = pages[v.page], page = $('poh-page');
  $('poh-title').textContent = title; $('poh-legend').hidden = !views.some(w => w.boxes.length);
  $('poh-sum').replaceChildren(...sum.map(t => Object.assign(document.createElement('li'), { textContent: t })));
  $('poh-tabs').replaceChildren(...views.map((w, i) => chip(pages[w.page].label, i === at, () => show(title, sum, views, i))));
  const img = Object.assign(document.createElement('img'), { src: `./poh/p${v.page}.png`, alt: `AFM page: ${p.label}` });
  img.onerror = () => { page.textContent = 'The AFM page could not be loaded.'; };
  page.className = ''; page.replaceChildren(img, ...v.boxes.map(b => { const e = document.createElement('i'); if (b.hi) e.className = 'hi';
    Object.assign(e.style, { left: b.x[0] + '%', width: b.x[1] - b.x[0] + '%', top: b.y[0] + '%', height: b.y[1] - b.y[0] + '%' }); return e; }));
  page.onclick = e => { const s = $('poh-scroll'), box = page.getBoundingClientRect(), fx = (e.clientX - box.left) / box.width, fy = (e.clientY - box.top) / box.height;
    page.classList.toggle('zoom'); s.scrollLeft = fx * page.offsetWidth - s.clientWidth / 2;
    dlg.scrollTop += page.getBoundingClientRect().top + fy * page.offsetHeight - e.clientY; };
  $('poh-close').onclick = () => dlg.close();
  if (!dlg.open) { dlg.showModal(); dlg.scrollTop = 0; }
}

/** Boxes per mass page. Table rows per pressure altitude: 2 (ground roll, 50 ft) or 1 (climb). */
function mark(out: Map<number, Box[]>, table: { pages: number[] }, g: Grid, x: { mass: number; pa: number; oat: number }, perPa: number, strong: boolean) {
  const c = cells(g, x.mass, x.pa, x.oat);
  for (const m of new Set(c.mass)) {
    const page = table.pages[m], p = pages[page], list = out.get(page) ?? out.set(page, []).get(page)!;
    for (const j of new Set(c.pa)) for (const k of new Set(c.oat)) for (let n = 0; n < perPa; n++)
    { const bx = p.cols![k], by = p.rows![j * perPa + n], hi = strong && m === c.mass[1] && j === c.pa[1] && k === c.oat[1], old = list.find(b => b.x === bx && b.y === by);
      if (old) old.hi ||= hi; else list.push({ x: bx, y: by, hi }); }
  }
  return c;
}
/** Conservative (higher mass) page first. */
const ordered = (out: Map<number, Box[]>, table: { pages: number[] }) =>
  [...table.pages].reverse().filter(p => out.has(p)).map(page => ({ page, boxes: out.get(page)! }));

export function openDistancePoh(to: boolean, x: Cond, q: ReturnType<typeof landing>, flaps: Flaps = 'ldg') {
  $('poh-alts').replaceChildren();
  const abn = !to && flaps !== 'ldg', table = to ? afm.to : abn ? afm.abn : afm.ldg, g = to ? perf.run : abn ? perf.abnRoll : perf.ldgRoll, pa = pressureAlt(x.elev, x.qnh), out = new Map<number, Box[]>();
  const c = mark(out, table, g, { mass: x.mass, pa, oat: x.oat }, 2, true), [m, j, k] = [c.mass[1], c.pa[1], c.oat[1]];
  const corr = to ? 240 : 267, slope = to ? x.slope : -x.slope;
  const keys = [x.head > 0 && 'head', x.head < 0 && 'tail', x.grass && 'g' + x.grass, x.wet && (x.grass ? 'wet' : !to && 'pwet'), x.soft && x.grass && (to ? 'soft' : 'wet'), slope > 0 && 'slope'].filter(Boolean) as string[];
  show(to ? 'AFM take-off distance' : abn ? `AFM landing distance, flaps ${flaps === 'to' ? 'T/O' : 'UP'}` : 'AFM landing distance', [
    `${r(x.mass)} kg, pressure altitude ${r(pa)} ft, ${x.oat} °C`,
    `Next higher table value (${g.mass[m]} kg, ${g.pa[j]} ft, ${g.oat[k]} °C): roll ${table.roll[m][j][k]} m, 50 ft ${table.dist[m][j][k]} m`,
    `Interpolated: roll ${up(q.table.roll)} m, 50 ft ${up(q.table.dist)} m`,
    `Wind factor ${f2(q.wind)}${q.paved !== 1 ? `, wet runway ${f2(q.paved)}` : ''}, both distances. Ground roll only: ${f2(q.surface)}`,
    `Result: roll ${up(q.roll)} m, 50 ft ${up(q.dist)} m`,
  ], [...ordered(out, table), { page: corr, boxes: keys.map(key => ({ x: [12, 90], y: pages[corr].marks![key] })) }]);
}

/** Without a result the pages can still be read, with nothing marked. */
export function openPohPages(kind: 'to' | 'ldg' | 'abn' | 'ga' | 'tfd' | Speed) {
  $('poh-alts').replaceChildren();
  const rest = { to: [240], ldg: [267], abn: [267], ga: [283], tfd: [], vy: [249], vc: [254] }[kind];
  show({ to: 'AFM take-off distance', ldg: 'AFM landing distance', vy: 'AFM climb, Vy', vc: 'AFM climb, cruise climb', tfd: 'AFM climb to cruise', abn: 'AFM landing distance, flaps T/O or UP', ga: 'AFM go-around climb' }[kind],
    ['No result, so nothing is marked.'], [...[...afm[kind].pages].reverse(), ...rest].map(page => ({ page, boxes: [] })));
}

const NAME: Record<Speed, string> = { vy: 'Vy', vc: 'Cruise climb' };
export function openClimbPoh(x: Cond, keys: Speed[], model: boolean, total: boolean, alts: number[], alt: number) {
  const views: View[] = [], sum = [`${r(x.mass)} kg, airfield ${r(x.elev)} ft. At ${alt} ft:`];
  for (const key of keys) {
    const table = afm[key], out = new Map<number, Box[]>(), h = alt - x.elev;
    try {
      const c = climbAt(perf, x, key, model, h);
      mark(out, table, perf.roc[key], { mass: x.mass, pa: c.pa, oat: c.oat }, 1, true);
      // "Total" adds up the climb from the airfield: show those values too
      if (total) for (let a = 50; a < h; a += 250) { const s = climbAt(perf, x, key, model, a); mark(out, table, perf.roc[key], { mass: x.mass, pa: s.pa, oat: s.oat }, 1, false); }
      sum.push(`${NAME[key]}: ${Math.floor(c.roc)} fpm / GS ${r(c.gs)} kt × 0.98 = ${(Math.floor(c.grad * 10) / 10).toFixed(1)}% (PA ${r(c.pa)} ft, ${r(c.oat)} °C, TAS ${r(c.tas)} kt, wind ${r(Math.abs(c.wind.head))} kt ${c.wind.head < 0 ? 'tail' : 'head'}, ${r(Math.abs(c.wind.cross))} kt cross)`);
      views.push(...ordered(out, table), { page: key === 'vy' ? 249 : 254, boxes: [] });
    } catch (e) { sum.push(`${NAME[key]}: ${(e as Error).message}`); }
  }
  if (total) sum.push('The "Total" columns are the average from the airfield to this altitude, so they differ from the value at the altitude.');
  if (!views.length) views.push({ page: 249, boxes: [] });
  show('AFM climb', sum, views);
  $('poh-alts').replaceChildren(...alts.map(a => chip(a ? `${a} ft` : 'MSL', a === alt, () => openClimbPoh(x, keys, model, total, alts, a))));
}

/** Rows for the airfield and the cruise level; the upper row of each and the higher mass are strong. */
export function openCruisePoh(x: Cond, q: ReturnType<typeof toCruise>) {
  $('poh-alts').replaceChildren();
  const t = perf.tfd, mass = around(t.mass, x.mass, 'Mass'), out = new Map<number, Box[]>();
  const rows = [['Airfield', q.dep], ['Cruise', q.top]].map(([name, pa]) => ({ name, pa: pa as number, j: around(t.pa, pa as number, 'Pressure altitude') }));
  for (const m of new Set(mass)) {
    const page = afm.tfd.pages[m], p = pages[page], list: Box[] = [];
    for (const { j } of rows) for (const n of new Set(j)) for (const col of p.cols!) list.push({ x: col, y: p.rows![n], hi: m === mass[1] && n === j[1] });
    out.set(page, list);
  }
  const m = mass[1];
  show('AFM climb to cruise', [
    `${r(x.mass)} kg, airfield PA ${r(q.dep)} ft, cruise PA ${r(q.top)} ft`,
    ...rows.map(({ name, j }) => `${name}, next higher table value (${t.mass[m]} kg, ${t.pa[j[1]]} ft): ${t.time[m][j[1]]} min, ${t.fuel[m][j[1]]} gal, ${t.dist[m][j[1]]} NM from sea level`),
    `Interpolated, cruise minus airfield: ${up(q.time)} min, ${up(q.fuel * 10) / 10} gal, ${up(q.air)} NM in still air`,
    `Ground distance ${up(q.dist)} NM with ${r(Math.abs(q.head))} kt mean ${q.head < 0 ? 'tailwind' : 'headwind'}`,
  ], ordered(out, afm.tfd));
}

export function openGoAroundPoh(x: Cond, q: ReturnType<typeof goAround>) {
  $('poh-alts').replaceChildren();
  const out = new Map<number, Box[]>(), c = mark(out, afm.ga, perf.ga, { mass: x.mass, pa: q.pa, oat: x.oat }, 1, true), [m, j, k] = [c.mass[1], c.pa[1], c.oat[1]];
  show('AFM go-around climb', [
    `${r(x.mass)} kg, pressure altitude ${r(q.pa)} ft, ${x.oat} °C`,
    `Next higher table value (${perf.ga.mass[m]} kg, ${perf.ga.pa[j]} ft, ${perf.ga.oat[k]} °C): ${afm.ga.roc[m][j][k]} fpm`,
    `Interpolated ${Math.floor(q.roc)} fpm / GS ${r(q.gs)} kt × 0.98 = ${(Math.floor(q.grad * 10) / 10).toFixed(1)}% (TAS ${r(q.tas)} kt)`,
  ], [...ordered(out, afm.ga), { page: 283, boxes: [] }]);
}
