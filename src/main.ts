import { perf, type Flaps, type Speed } from './perfdata';
import { initUpdates } from './update';
import { drawGraph } from './graph';
import { openClimbPoh, openCruisePoh, openGoAroundPoh, openDistancePoh, openPohPages } from './poh';
import { GAL_KG, up, tksKg, climbProfile, climbTable, toCruise, OutOfRange, goAround, vref, densityAlt, heading, heightAtDer, landing, num, parseWind, pressureAlt, speed, takeoff, wholeComps, wind, type ClimbOpt, type Cond } from './calc';
import { fetchCheckwx, fetchMetar, sourceOf, wxFromMetar, metarTime, parseMetar } from './metar';
import { byId, km, loadAirports, nearest, search, type Airport, type Runway } from './airports';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const inp = (id: string) => $<HTMLInputElement>(id);
type P = 't' | 'l';
type Preset = { name: string; seats: string[]; fuel?: string };
type Ix = { name: string; tora: string };
const newLeg = () => ({ ap: '', rw: '', dir: '', len: '', elev: '', slope: '0', grass: 0, wet: false, soft: false,
  metar: '', metarFor: '', applied: '', prevWind: '', prevGust: 0, wind: '000/00', gust: 0, qnh: '1013', oat: '15', from: '', time: 0, filled: false,
  over: false, tail: false, head: '0', left: true, cross: '0', ix: false, ixname: '', ixtora: '' });
type Leg = ReturnType<typeof newLeg>;
const SEATS = [['Pilot', 80], ['Front right', 80], ['Rear left', 80], ['Rear centre', 80], ['Rear right', 80], ['Baggage', 20]] as const;
const start = { tab: 'aircraft', fuel: '30', burn: '0', empty: '1529', emptySet: false, tks: '0', seats: ['80', '', '', '', '', ''], std: SEATS.map(s => String(s[1])), presets: [] as Preset[],
  t: newLeg(), l: newLeg(), key: '', gps: false, saved: 0, ft: '1.25', fl: '1.33', fl133: false, len: {} as Record<string, string>, ixs: {} as Record<string, Ix[]>,
  model: true, total: true, atDer: false, climbSpeed: 'vc' as Speed, cruise: '' };
let S = structuredClone(start);
try {
  const v2 = JSON.parse(localStorage.getItem('da50v2') || 'null'), v1 = JSON.parse(localStorage.getItem('da50') || 'null');
  if (v2) S = { ...S, ...v2, t: { ...S.t, ...v2.t }, l: { ...S.l, ...v2.l } };
  else if (v1) for (const k of ['fuel', 'empty', 'emptySet', 'seats', 'std', 'presets', 'key'] as const) if (k in v1) (S as any)[k] = v1[k];
} catch { /* storage blocked */ }
if (!(S.climbSpeed in perf.roc)) S.climbSpeed = 'vc';
if (!S.emptySet) S.empty = start.empty;
// once: devices still holding the former landing default take the new one
if (!S.fl133) { if (S.fl === '1.43') S.fl = start.fl; S.fl133 = true; }
// drop the invented example weather that earlier versions stored, including values taken from it
for (const g of [S.t, S.l] as (ReturnType<typeof newLeg> & { example?: boolean })[]) if (g.example) {
  if (g.filled) Object.assign(g, { wind: '000/00', gust: 0, qnh: '1013', oat: '15', from: '', time: 0, filled: false });
  g.metar = ''; g.example = false;
}
for (const g of [S.t, S.l]) {
  if (g.filled && !g.applied) g.applied = g.metar;
  if (g.over && g.wind) Object.assign(g, { prevWind: g.wind, prevGust: g.gust, wind: '', gust: 0 });
}
const save = () => { S.saved = Date.now(); try { localStorage.setItem('da50v2', JSON.stringify(S)); } catch { /* ignore */ } };

const PRE: Preset[] = [{ name: 'Solo', seats: ['80', '', '', '', '', ''] }, { name: '2 up', seats: ['80', '80', '', '', '', '20'] }, { name: '4 up', seats: ['80', '80', '80', '', '80', '20'] }];
const ALTS = [0, 1000, 2000, 3000, 4000, 5000, 6000, 7000, 8000, 9000, 10000, 12000, 14000];
const z = (s: string) => s.trim() === '' ? 0 : num(s);
const el = (tag: string, text = '', cls = '') => { const e = document.createElement(tag); e.textContent = text; if (cls) e.className = cls; return e; };
const btn = (text: string, on: boolean, f: () => void) => { const b = el('button', text, on ? 'on' : '') as HTMLButtonElement; b.type = 'button'; b.setAttribute('aria-pressed', String(on)); b.onclick = () => { f(); draw(); }; return b; };
const put = (id: string, v: number, unit = '') => { const e = $(id); e.textContent = Number.isFinite(v) ? String(v).replace('-', '−') : '–'; if (unit && Number.isFinite(v)) e.append(el('small', unit)); };
const deg = (x: number) => String(Math.round(x) % 360 || 360).padStart(3, '0');
const legs: P[] = ['t', 'l'];
// not stored: an abnormal flap position must not carry over to the next time the app is opened
let flaps: Flaps = 'ldg';
const FLAPS: [Flaps, string][] = [['ldg', 'LDG'], ['to', 'T/O'], ['up', 'UP']];
const LF = ['dir', 'len', 'elev', 'slope', 'qnh', 'oat', 'ixname', 'ixtora', 'metar'] as const;
const rwKey = (g: Leg) => g.ap && g.rw ? `${g.ap}/${g.rw}` : '';
const lenKey = (p: P) => rwKey(S[p]) && `${p}:${rwKey(S[p])}`;
const airport = (g: Leg) => byId(g.ap);
const runway = (g: Leg) => airport(g)?.ends.find(e => e.id === g.rw);

const mass = () => { const load = S.seats.reduce((a, s) => a + z(s), 0), fuel = z(S.fuel) * GAL_KG, tks = tksKg(z(S.tks)); return { load, fuel, tks, tom: num(S.empty) + fuel + load + tks }; };
/** head > 0 headwind, cross > 0 from the right. Gusts count for tail and crosswind, never as extra headwind. */
function comps(g: Leg, dir = heading(g.dir)) {
  const w = parseWind(g.wind); if (!w) return { head: NaN, cross: NaN };
  const gu = Math.max(w.kt, g.gust); if (!gu) return { head: 0, cross: 0 }; if (w.vrb) return { head: -gu, cross: gu };
  const a = wind(w.dir, w.kt, dir), b = wind(w.dir, gu, dir); return { head: a.head >= 0 ? a.head : b.head, cross: b.cross };
}
const used = (g: Leg) => g.over ? { head: (g.tail ? -1 : 1) * z(g.head), cross: (g.left ? -1 : 1) * z(g.cross) } : comps(g);
const windText = (w: { head: number; cross: number }) => { const c = wholeComps(w.head, w.cross); return `${c.head} kt ${c.tail ? 'tail' : 'head'}, ${c.cross} kt ${!c.cross ? 'cross' : c.left ? 'left' : 'right'}`; };

function setAirport(p: P, a: Airport) {
  const g = S[p];
  if (g.ap !== a.id) Object.assign(g, { ap: a.id, rw: '', dir: '', len: '', slope: '0', elev: a.elev === null ? '' : String(Math.round(a.elev)), grass: 0, wet: false, soft: false, over: false, ix: false, ixname: '', ixtora: '', metar: '', metarFor: '' });
  $(p + '-hits').replaceChildren(); $(p + '-apmsg').textContent = a.elev === null ? 'No elevation in the database. Enter it below.' : '';
  loadMetar(p);
}
function setRunway(p: P, r?: Runway) {
  const g = S[p]; Object.assign(g, { rw: r?.id ?? '', over: false, ix: false, ixname: '', ixtora: '' }); if (!r) return Object.assign(g, { dir: '', len: '', slope: '0' });
  Object.assign(g, { dir: deg(r.mag), len: S.len[lenKey(p)] ?? String(r.len), slope: String(Math.round(r.slope * 10) / 10 || 0), grass: r.surf === 'G' ? 1 : 0, wet: false, soft: false });
}
const pohDist: Record<P, (() => void) | null> = { t: null, l: null };
let pohClimb: ((alt?: number) => void) | null = null;
const merr: Record<P, string> = { t: '', l: '' };
/** The airport itself first, then the nearest ones with an ICAO code. */
const stations = (a: Airport) => [a, ...nearest(a.lat, a.lon, 25).map(n => n.a).filter(x => x.id !== a.id)].map(x => x.id).filter(id => /^[A-Z]{4}$/.test(id));
async function loadMetar(p: P) {
  const g = S[p], a = airport(g); if (!a) return;
  merr[p] = 'Loading METAR…'; draw();
  try { const m = S.key ? await fetchCheckwx(a.id, a.lat, a.lon, S.key) : await fetchMetar(stations(a)); if (g.ap !== a.id) return; merr[p] = m ? '' : 'No current METAR near this airport.'; if (m) g.metar = m.raw; }
  catch (e) { const t = (e as Error).message;
    merr[p] = /^CheckWX/.test(t) ? t + '.' : S.key ? 'No answer from CheckWX. Check the connection and the key in Settings, or paste a METAR.' : 'No connection to the METAR service. Enter values or paste a METAR.'; }
  draw();
}
const variFor = (g: Leg, icao: string) => (byId(icao) ?? airport(g))?.vari ?? 0;
function fill(p: P) {
  const g = S[p], m = parseMetar(g.metar); if (!m) return;
  Object.assign(g, wxFromMetar(m, variFor(g, m.icao)), { applied: g.metar, from: m.icao, time: metarTime(m) || 0, filled: true, over: false });
}
/** Source of each weather field, judged by the values themselves. */
function sources(g: Leg) {
  const m = parseMetar(g.applied), x = m ? wxFromMetar(m, variFor(g, m.icao)) : undefined;
  return { wind: g.over || !g.wind ? '' : sourceOf(`${g.wind}|${g.gust}`, x && `${x.wind}|${x.gust}`, '000/00|0'), qnh: sourceOf(g.qnh, x?.qnh, '1013'), oat: sourceOf(g.oat, x?.oat, '15') };
}
const cond = (g: Leg, m: number): Cond => ({ mass: m, elev: num(g.elev), qnh: num(g.qnh), oat: num(g.oat), slope: z(g.slope), grass: g.grass, wet: g.wet, soft: g.soft, ...used(g) });
function missing(g: Leg) {
  const n: string[] = []; if (!Number.isFinite(num(g.elev))) n.push('elevation'); if (!(num(g.qnh) >= 900 && num(g.qnh) <= 1070)) n.push('QNH'); if (!Number.isFinite(num(g.oat))) n.push('temperature');
  if (!Number.isFinite(used(g).head)) n.push(parseWind(g.wind) ? 'runway' : 'wind'); return n;
}

/** Runway always fills the width; everything on it is to scale. a = roll, b = distance over 50 ft, roll may start late (landing). */
function strip(id: string, o: { L: number; s: number; roll: [number, number]; dist: [number, number]; f: number; names: [string, string, string]; num: string; cut: string; res: number; endLabel: string; desc: string }) {
  const W = Math.max(o.L * 1.1, Math.min(o.L * 1.45, Math.max(o.roll[1], o.dist[1], o.f) + o.L * 0.03)), pc = (x: number) => Math.min(100, x / W * 100) + '%', out: HTMLElement[] = [];
  const add = (cls: string, a: number, b?: number, text = '') => { const e = el('div', text, cls); e.style.left = pc(a); if (b !== undefined) e.style.width = `calc(${pc(b)} - ${pc(a)})`; out.push(e); return e; };
  if (o.s > 0) add('cut', 0, o.s);
  add('pave', o.s, o.L); add('cl', o.s, o.L).style.marginLeft = '2px'; const n = add('num', o.s, undefined, o.num); n.style.marginLeft = '4px';
  const end = o.roll[1];
  if (o.res > 0) { const r = add('resv', end, o.L); if ((o.L - end) / W > 0.3) r.append(el('span', `Reserve ${Math.floor(o.res)} m`)); }
  // one labelled bar each; the part beyond the runway end turns red
  const bars: [string, [number, number]][] = [['b1', o.roll], ['b2', o.dist], ['b3', [o.s, o.f]]];
  bars.forEach(([c, [a, b]], i) => { add('name ' + c, 0, undefined, o.names[i]);
    if (a < o.L) add('b ' + c, a, Math.min(b, o.L)); if (b > o.L) add('b o ' + c, Math.max(a, o.L), b); });
  add('der', o.L); const l = add('lab', o.L, undefined, o.endLabel); l.style.transform = 'translateX(-100%)'; if (o.s > 0) add('lab', o.s, undefined, o.cut).style.transform = o.s / W > 0.12 ? 'translateX(-50%)' : '';
  $(id).replaceChildren(...out); $(id).setAttribute('aria-label', o.desc);
}

function drawLeg(p: P, from?: string) {
  const g = S[p], to = p === 't', a = airport(g), r = runway(g), id = (s: string) => `${p}-${s}`, m = mass(), kg = to ? m.tom : m.tom - z(S.burn) * GAL_KG;
  for (const k of LF) if ($(id(k)) && id(k) !== from) inp(id(k)).value = g[k];
  if (id('ap') !== from) inp(id('ap')).value = a ? `${a.id} ${a.name}` : g.ap;
  const [wd = '', wk = ''] = g.wind.split('/'), vrb = wd === 'VRB';
  if (id('wdir') !== from) inp(id('wdir')).value = wd; if (id('wkt') !== from) inp(id('wkt')).value = wk;
  $(id('vrb')).className = vrb ? 'ic on' : 'ic'; $(id('vrb')).setAttribute('aria-pressed', String(vrb));
  // runway list
  const sel = $<HTMLSelectElement>(id('rw')), w0 = parseWind(g.wind);
  const opt = (v: string, t: string) => { const o = document.createElement('option'); o.value = v; o.textContent = t; return o; };
  sel.replaceChildren(opt('', a ? 'Choose, or enter below' : 'Manual entry'), ...(a?.ends ?? []).map(e => opt(e.id, `${e.id}, ${e.len} m ${e.surf === 'G' ? 'grass' : e.surf === 'P' ? 'paved' : 'surface?'}${w0 && !g.over ? ', ' + windText(comps(g, e.mag)) : ''}`))); sel.value = g.rw;
  const rm = $(id('rwmsg')); rm.className = 'hint'; rm.replaceChildren();
  if (r) { const own = num(g.len) !== r.len, ky = lenKey(p);
    rm.append(own ? `Your value for runway ${r.id}, remembered. Database: ${r.len} m physical length.` : `Runway ${r.id}: physical length from the database, not ${to ? 'TORA' : 'LDA'}. Correct it with the AIP value and the app remembers it.`);
    if (own) rm.append(btn('Reset', false, () => { delete S.len[ky]; g.len = String(r.len); })); if (r.displaced && !to) rm.append(' Threshold is displaced.'); if (r.approx) rm.append(' Direction is approximate.'); }
  $(id('grass')).replaceChildren(...['Paved', 'Grass ≤\u00a05\u00a0cm', '5–10 cm', '10–25 cm'].map((t, i) => btn(t, g.grass === i, () => { g.grass = i; })));
  $(id('gopt')).hidden = to && !g.grass; if (!to) { $('l-wetlab').textContent = g.grass ? 'Grass wet' : 'Runway wet'; $('l-softbox').hidden = !g.grass; } inp(id('wet')).checked = g.wet; inp(id('soft')).checked = g.soft;
  // METAR box
  const pm = parseMetar(g.metar), mm = $(id('mmsg')); const age = (t: number) => { const x = Math.round((Date.now() - t) / 6e4); return x > 1440 ? 'over a day old' : `${Math.max(0, x)} min old`; };
  const nm = (icao: string) => { const st = byId(icao); return a && st && st.id !== a.id ? `${Math.round(km(a.lat, a.lon, st.lat, st.lon) / 1.852)} NM` : ''; };
  const old = !!pm && Date.now() - metarTime(pm) > 36e5, away = !!(a && pm && pm.icao !== a.id);
  mm.textContent = merr[p] || (pm ? `${pm.icao}${away && nm(pm.icao) ? `, ${nm(pm.icao)} from ${a!.id}` : ''}, ${age(metarTime(pm))}` : g.metar.trim() ? 'Not a readable METAR.' : ''); mm.className = 'hint' + (merr[p] || away || old || (g.metar && !pm) ? ' warn' : '');
  if (merr[p] && !merr[p].startsWith('Loading') && a) mm.append(btn('Try again', false, () => { loadMetar(p); }));
  const pending = !!pm && g.metar.trim() !== g.applied.trim();
  $<HTMLButtonElement>(id('fill')).disabled = !pm; $(id('fill')).textContent = pending ? 'Fill from METAR · not applied yet' : 'Fill from METAR';
  // field marks and the warning block
  const src = sources(g), inUse = Object.values(src).includes('metar');
  for (const [field, v] of [['wdir', src.wind], ['wkt', src.wind], ['qnh', src.qnh], ['oat', src.oat]]) { const box = inp(id(field)).parentElement!; box.classList.remove('src-metar', 'src-manual', 'src-default'); if (v) box.classList.add('src-' + v); }
  for (const k of ['wdir', 'wkt']) inp(id(k)).placeholder = g.over ? 'manual' : k === 'wdir' ? '240' : '8';
  const warns: string[] = [], far = (icao: string) => nm(icao) ? `${icao}, ${nm(icao)} away` : icao;
  if (inUse && a && g.from !== a.id) warns.push(pm?.icao === g.from ? `No METAR for ${a.id}. The applied weather is from ${far(g.from)}.` : `The applied weather is from ${far(g.from)}, not from ${a.id}.`);
  else if (away) warns.push(`No METAR for ${a!.id}. The loaded one is from ${far(pm!.icao)}.`);
  if (inUse && Date.now() - g.time > 36e5) warns.push(`The applied METAR ${g.from} is ${age(g.time)}.`);
  $(id('wxwarn')).replaceChildren(...warns.map(t => el('p', t))); $(id('wxwarn')).hidden = !warns.length;
  const wxFlag = warns.length || pending;
  const wm = $(id('wmsg')); wm.className = 'hint';
  wm.textContent = (inUse ? `METAR ${g.from} applied, ${age(g.time)}.` : '') + (g.gust ? ` Gusting ${g.gust} kt.` : '') + (g.wind.startsWith('VRB') ? ' Variable wind counts fully as tail and crosswind.' : '');
  // live values
  const w = used(g), c = wholeComps(w.head, w.cross), tail = g.over ? g.tail : c.tail;
  $(id('hl')).textContent = tail ? 'Tailwind' : 'Headwind'; $(id('head')).parentElement!.classList.toggle('tail', tail);
  for (const k of ['head', 'cross']) { const box = inp(id(k)).parentElement!, v = g.over ? 'manual' : Number.isFinite(used(g).head) ? src.wind : ''; box.classList.remove('src-metar', 'src-manual', 'src-default'); if (v) box.classList.add('src-' + v); }
  if (from !== id('head')) inp(id('head')).value = g.over ? g.head : Number.isFinite(w.head) ? String(c.head) : ''; if (from !== id('cross')) inp(id('cross')).value = g.over ? g.cross : Number.isFinite(w.cross) ? String(c.cross) : '';
  $(id('hflip')).textContent = tail ? 'Tail' : 'Head'; $(id('xflip')).textContent = (g.over ? g.left : c.left) ? 'Left' : 'Right';
  $(id('cmsg')).textContent = g.over ? 'Entered by hand. The wind fields are cleared.' : 'Calculated. Type here to enter components directly.'; $(id('cmsg')).className = 'hint' + (g.over ? ' warn' : '');
  if (Math.abs(w.cross) > perf.demonstratedCross) { $(id('cmsg')).textContent += ` Crosswind above the demonstrated ${perf.demonstratedCross} kt.`; $(id('cmsg')).className = 'hint warn'; } $(id('back')).hidden = !g.over || !g.prevWind; $(id('back')).textContent = `Restore wind ${g.prevWind}`;
  put(id('mass'), Math.round(kg), 'kg'); put(id('da'), Math.round(densityAlt(pressureAlt(num(g.elev), num(g.qnh)), num(g.oat))), 'ft');
  if (to) { const v = $('t-vr'), f = (q: number) => Number.isFinite(q) ? Math.round(q) : '–'; v.textContent = `${f(speed(perf.speeds.vr, kg))} / ${f(speed(perf.speeds.v50, kg))}`; v.append(el('small', 'KIAS')); }
  // start point
  const full = num(g.len), isIx = to && g.ix, avail = isIx ? num(g.ixtora) : full;
  if (to) { $('t-full').className = g.ix ? '' : 'on'; $('t-ix').className = g.ix ? 'on' : ''; $('t-ixbox').hidden = !g.ix; const k = rwKey(g), list = S.ixs[k] ?? [];
    $('t-ixchips').replaceChildren(...list.map(x => btn(`${x.name} ${x.tora} m`, x.name === g.ixname && x.tora === g.ixtora, () => { g.ixname = x.name; g.ixtora = x.tora; })), ...(list.some(x => x.name === g.ixname && x.tora === g.ixtora) ? [btn('Forget', false, () => { S.ixs[k] = list.filter(x => x.name !== g.ixname); })] : []));
    $<HTMLButtonElement>('t-ixsave').disabled = !(k && g.ixname && avail > 0); }
  // result
  const title = $(id('title')), msg = $(id('msg')), fac = num(to ? S.ft : S.fl), x = cond(g, kg), n = missing(g), name = g.rw || (g.dir ? String(Math.round(heading(g.dir) / 10) || 36).padStart(2, '0') : '');
  const lim = to ? 'TORA' : 'LDA'; title.className = 'start' + (isIx ? ' ix' : '');
  const abn = !to && flaps !== 'ldg' ? `, flaps ${flaps === 'to' ? 'T/O' : 'UP'}` : '';
  title.textContent = name && avail > 0 ? `Rwy ${name}${isIx ? ` from ${g.ixname || 'intersection'}` : to ? ', full length' : ''}, ${lim} ${avail} m${isIx && full > avail ? ` (−${full - avail} m)` : ''}${abn}` : '';
  let cls = '', text = '', sum = '', out: { a: number; b: number; res: number; opt?: ClimbOpt } | null = null;
  if (!(fac >= 1)) n.push('safety factor of 1 or more in Settings'); if (!Number.isFinite(kg)) n.push('mass');
  if (!(avail > 0)) n.push(isIx ? 'TORA from the intersection' : lim); else if (isIx && avail > full) n.push('an intersection TORA shorter than the full length');
  let clim: string = n.filter(q => !/TORA|LDA|factor/.test(q)).join(', ');
  try {
    if (kg > (to ? perf.mtom : perf.mlm)) throw new Error(`Above max ${to ? 'takeoff' : 'landing'} mass`);
    if (n.length) throw new Error('Enter ' + n.join(', '));
    const q = to ? takeoff(perf, x) : landing(perf, x, flaps), a1 = up(q.roll), b1 = up(q.dist), res = avail - (to ? a1 : b1);
    pohDist[p] = () => openDistancePoh(to, x, q, flaps);
    out = { a: a1, b: b1, res };
    if (res < 0) { cls = 'bad'; text = to ? `Runway too short: lift-off ${-res} m past the DER.` : `Runway too short by ${-res} m.`; }
    else if (b1 * fac <= avail) { cls = 'ok'; text = `Fits, including factor ${fac}: ${up(b1 * fac)} m of ${avail} m.`; }
    else { cls = 'warnc'; text = to && b1 > avail ? `50 ft is reached only ${b1 - avail} m past the DER.` : `Fits, but not with factor ${fac}: ${up(b1 * fac)} m needed.`; }
    const s = Number.isFinite(full) && isIx ? full - avail : 0, L = s + avail;
    strip(id('strip'), { L, s, roll: to ? [s, s + a1] : [b1 - a1, b1], dist: [s, s + b1], f: s + b1 * fac, names: [`${to ? 'T/O run' : 'Ground roll'} ${a1} m`, `Over 50 ft ${b1} m`, `With factor ${fac}: ${up(b1 * fac)} m`], num: name, cut: g.ixname || 'Start', res, endLabel: to ? 'DER' : 'End', desc: `${title.textContent}. ${to ? 'Run' : 'Roll'} ${a1} m, distance ${b1} m, with factor ${up(b1 * fac)} m, reserve ${res} m.` });
    sum = `${Math.round(kg)} kg · Rwy ${name}${isIx ? '/' + (g.ixname || 'int') : ''}${abn.replace(', flaps', ' · Flaps')} · ${to ? 'Run ' + a1 : 'Dist ' + b1} m · Reserve ${String(res).replace('-', '−')} m`;
  } catch (e) { text = (e as Error).message; cls = /^Enter/.test(text) ? '' : 'bad'; if (!clim && !/^Enter/.test(text)) clim = text; sum = `${Number.isFinite(kg) ? Math.round(kg) + ' kg · ' : ''}${text}`; }
  if (!out) pohDist[p] = null;
  $(id('strip')).hidden = !out; put(id('o1'), out?.a ?? NaN, 'm'); put(id('o2'), out?.b ?? NaN, 'm'); put(id('o3'), out?.res ?? NaN, 'm'); $(id('o3')).className = cls;
  msg.className = 'msg ' + cls; msg.textContent = text;
  if (S.tab === (to ? 'takeoff' : 'landing')) { $('sum').replaceChildren(...(wxFlag ? [el('b', '⚠ WX', 'wx'), ' · '] : []), sum); $('sum').className = cls; }
  if (!to) { put('l-o4', Math.round(vref(perf, flaps, kg)), 'KIAS'); drawFlaps(kg); drawGoAround(x, n.filter(q => !/TORA|LDA|factor/.test(q)).join(', ')); return; }
  drawClimb(x, clim, out ? { tora: avail, run: out.a, dist: out.b } : null, n);
}
function drawClimb(x: Cond, problem: string, o: { tora: number; run: number; dist: number } | null, n: string[]) {
  const seg = (id: string, items: [string, boolean, () => void][]) => $(id).replaceChildren(...items.map(([t, on, f]) => btn(t, on, f)));
  seg('c-model', [['Rises with altitude', S.model, () => { S.model = true; }], ['As at airport', !S.model, () => { S.model = false; }]]);
  seg('c-total', [['Total from airport', S.total, () => { S.total = true; }], ['At altitude', !S.total, () => { S.total = false; }]]);
  seg('c-der', [['Actual takeoff', !S.atDer, () => { S.atDer = false; }], ['Lift-off at DER', S.atDer, () => { S.atDer = true; }]]); $('c-derbox').hidden = !S.total;
  seg('c-speed', ([['vy', 'Vy', 'T/O'], ['vc', 'Vy', 'UP']] as [Speed, string, string][]).map(([k, t, fl]) => [`${t} ${Number.isFinite(x.mass) ? Math.round(speed(perf.speeds[k], x.mass)) : '–'} · Flaps ${fl}`, S.climbSpeed === k, () => { S.climbSpeed = k; }]));
  const h0 = S.total ? `From ${Number.isFinite(x.elev) ? x.elev : '–'} ft to` : 'At altitude', dn = (v: number, s: number) => Math.floor(v / s + 1e-9) * s;
  const opt: ClimbOpt = { key: S.climbSpeed, model: S.model, total: S.total, atDer: S.atDer, tora: NaN, run: NaN, dist: NaN, ...o };
  const table = (key: Speed, atDer: boolean) => problem ? [] : climbTable(perf, x, { ...opt, key, atDer }, ALTS);
  const pct = (v: number) => v > 50 ? '>50' : dn(v, 0.1).toFixed(1), ftnm = (v: number) => v > 50 ? '>3000' : String(dn(v * 60.76, 10)), has = (v?: number) => v !== undefined && Number.isFinite(v);
  const th = (t: string, sub = '') => { const e = el('th', t); if (sub) e.append(el('small', sub)); return e; };
  const row = (alt: number, cells: string[], none: boolean) => { const tr = el('tr', '', none ? 'no' : ''); tr.append(el('td', alt ? alt.toLocaleString('en-US') + ' ft' : 'Sea level'), ...cells.map(c => el('td', c))); if (!none) tr.onclick = () => pohClimb?.(alt); return tr; };
  const elev = x.elev, alts = problem ? [] : ALTS.filter(a => a - elev > 50);
  pohClimb = alts.length ? alt => openClimbPoh(x, [S.climbSpeed], S.model, S.total, alts, alt ?? alts.find(a => a - elev >= 1000) ?? alts[0]) : null;
  const rows = table(S.climbSpeed, S.atDer), hr = el('tr'); hr.append(th(h0), th('RoC', 'fpm'), th('Gradient', '%'), th('Gradient', 'ft/NM')); $('c-head').replaceChildren(hr);
  $('c-body').replaceChildren(...ALTS.map((alt, i) => { const r = rows[i], g = has(r?.grad); return row(alt, [has(r?.roc) ? String(dn(r.roc, 10)) : '–', g ? pct(r.grad) : r?.beforeDer ? 'before DER' : '–', g ? ftnm(r.grad) : '–'], !has(r?.roc)); }));
  const level = drawCruise(x, problem), top = Math.max(ALTS[ALTS.length - 1], level?.alt ?? 0);
  drawGraph($('c-graph'), $('c-read'), problem ? [] : climbProfile(perf, x, { ...opt, atDer: S.total && S.atDer }, top), !!o, level);
  let h = NaN; try { if (o && !problem) h = heightAtDer(perf, x, { ...opt, ...o }); } catch { /* no climb */ } put('t-o4', Math.floor(h / 10) * 10, 'ft');
  $('c-msg').textContent = problem ? 'Climb: ' + (n.length ? 'enter ' + problem : problem) + '.' : 'AFM climb tables at 90% power: flaps T/O from the take-off climb table, flaps UP from the cruise climb table. Gradient = rate of climb / ground speed × 0.98. ' + (S.model ? 'Wind doubles and veers 30° right up to 2000 ft above the airport, then stays constant. ' : 'Airport wind is used at all altitudes. ')
    + (S.total ? `Actual: runway left after the takeoff distance counts. Lift-off at DER: conservative. Up to 50 ft from the takeoff distance, then with the chosen speed. Gradient counts from 16 ft above the DER, straight ahead. Acceleration and retraction are not included.${o ? '' : ' Gradients need a takeoff result.'}` : 'Values apply to the moment of passing each altitude.');
}
function drawFlaps(kg: number) {
  $('l-flaps').replaceChildren(...FLAPS.map(([k, t]) => { const v = vref(perf, k, kg); return btn(`${t} · ${Number.isFinite(v) ? v : '–'}`, flaps === k, () => { flaps = k; }); }));
  $('l-flapmsg').textContent = flaps === 'ldg' ? '' : `Abnormal flap position: flaps ${flaps === 'to' ? 'T/O' : 'UP'}. The AFM gives one distance table for flaps T/O and UP.`;
}
function drawGoAround(x: Cond, problem: string) {
  let q: ReturnType<typeof goAround> | null = null, msg = '';
  if (problem) msg = 'Enter ' + problem + '.';
  else try { if (x.mass > perf.mlm) throw new OutOfRange('Above max landing mass'); q = goAround(perf, x); } catch (e) { if (!(e instanceof OutOfRange)) throw e; msg = e.message + '.'; }
  const dn = (v: number, s: number) => Math.floor(v / s + 1e-9) * s;
  put('ga-roc', q ? dn(q.roc, 5) : NaN, 'fpm'); put('ga-grad', q ? +dn(q.grad, 0.1).toFixed(1) : NaN, '%'); put('ga-ftnm', q ? dn(q.grad * 60.76, 10) : NaN, 'ft/NM');
  $('ga-msg').className = 'msg'; $('ga-msg').textContent = msg;
  const v = vref(perf, 'ldg', x.mass);
  $('ga-note').textContent = `AFM go-around climb at the airfield: MAX power, flaps LDG, gear extended, ${Number.isFinite(v) ? `vREF ${v} KIAS` : 'vREF'}. Gradient = rate of climb / ground speed × 0.98, with the airport wind.` + (flaps === 'ldg' ? '' : ' It applies to flaps LDG only, not to the flap position selected above.');
  $('ga-poh').onclick = () => q ? openGoAroundPoh(x, q) : openPohPages('ga');
}
/** Returns the cruise altitude in ft MSL for the graph. */
function drawCruise(x: Cond, problem: string) {
  $('cr-chips').replaceChildren(...[60, 80, 100, 120, 140, 160].map(fl => btn(`FL${String(fl).padStart(3, '0')}`, num(S.cruise) === fl, () => { S.cruise = String(fl); })));
  const fl = num(S.cruise), poh = $<HTMLButtonElement>('cr-poh');
  let q: ReturnType<typeof toCruise> | null = null, msg = '';
  if (problem) msg = 'Enter ' + problem + '.';
  else if (!(fl > 0)) msg = 'Enter the cruise flight level.';
  else try { q = toCruise(perf, x, fl, S.model); if (!Number.isFinite(q.dist)) { q = null; msg = 'Enter the wind.'; } } catch (e) { if (!(e instanceof OutOfRange)) throw e; msg = e.message + '.'; }
  const fuel = q ? up(q.fuel * 10) / 10 : NaN;
  put('cr-time', q ? up(q.time) : NaN, 'min'); put('cr-fuel', fuel, 'gal'); put('cr-dist', q ? up(q.dist) : NaN, 'NM');
  $('cr-msg').className = 'msg'; $('cr-msg').textContent = msg;
  poh.onclick = () => q ? openCruisePoh(x, q) : openPohPages('tfd');
  $('cr-temp').textContent = ''; $('cr-note').textContent = '';
  if (!q) return undefined;
  const alt = q.top - (q.dep - x.elev), none: ClimbOpt = { key: 'vc', model: S.model, total: true, atDer: false, tora: NaN, run: NaN, dist: NaN };
  const path = climbProfile(perf, x, none, alt), end = path[path.length - 1], dev = Math.round(q.isaDev);
  $('cr-temp').textContent = `With today's temperature (ISA${dev < 0 ? '−' : '+'}${Math.abs(dev)}), from the climb tables: ` + (Math.abs(end.alt - alt) < 1 ? `${up(end.min)} min, ${up(end.m / 1852)} NM above 50 ft.` : 'no AFM data up to this level.');
  $('cr-note').textContent = `${Math.ceil(q.fuel * GAL_KG)} kg fuel. AFM cruise climb, flaps UP, 94 KIAS, 90% power, ISA, from the airfield to FL${S.cruise}. Distance in still air ${up(q.air)} NM, corrected by the app for ${Math.round(Math.abs(q.head))} kt mean ${q.head < 0 ? 'tailwind' : 'headwind'} on runway heading. Taxi and takeoff fuel not included.`;
  return { alt, label: `FL${S.cruise}` };
}
function draw(from?: string) {
  for (const t of ['aircraft', 'takeoff', 'landing', 'settings']) $('tab-' + t).hidden = S.tab !== t;
  document.querySelectorAll<HTMLButtonElement>('nav button').forEach(b => { const on = b.dataset.tab === S.tab; b.classList.toggle('on', on); on ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current'); });
  for (const k of ['fuel', 'burn', 'empty', 'ft', 'fl', 'tks', 'cruise'] as const) if (k !== from) inp(k).value = S[k]; $('demo').hidden = perf.verified;
  $('tkskg').textContent = Number.isFinite(mass().tks) ? `${Math.round(mass().tks)} kg` : '–';
  const m = mass(), rem = perf.mtom - m.tom, fuelBad = !(z(S.fuel) >= 0 && z(S.fuel) <= perf.maxFuelGal), tksBad = !(z(S.tks) >= 0 && z(S.tks) <= perf.maxTksGal), ok = rem >= 0 && !fuelBad && !tksBad;
  put('w-tom', Math.round(m.tom), 'kg'); put('w-rem', Math.floor(rem), 'kg'); put('w-fuel', Math.round(m.fuel), 'kg'); put('w-load', Math.round(m.load), 'kg');
  const mt = !Number.isFinite(m.tom) ? 'Check the entries' : fuelBad ? `Fuel above ${perf.maxFuelGal} gal usable` : tksBad ? `TKS fluid above the ${perf.maxTksGal} gal tank` : ok ? `Within ${perf.mtom} kg max takeoff mass` : `${Math.ceil(-rem)} kg over max takeoff mass`;
  $('w-msg').textContent = mt; $('w-msg').className = 'msg ' + (ok ? 'ok' : 'bad'); $('w-bar').style.width = Math.min(100, m.tom / perf.mtom * 100 || 0) + '%'; $('w-bar').className = ok ? '' : 'over';
  if (S.tab === 'aircraft') { $('sum').textContent = Number.isFinite(m.tom) ? `${Math.round(m.tom)} kg · ${mt}` : mt; $('sum').className = ok ? 'ok' : 'bad'; } else if (S.tab === 'settings') $('sum').textContent = '';
  $('fuelkg').textContent = Number.isFinite(m.fuel) ? `${Math.round(m.fuel)} kg` : '–';
  $('fuelchips').replaceChildren(...[10, 20, 30, 40, perf.maxFuelGal].map(q => btn(q === perf.maxFuelGal ? `Full ${q}` : String(q), num(S.fuel) === q, () => { S.fuel = String(q); })));
  const same = (p: Preset) => p.seats.join() === S.seats.join() && (!p.fuel || p.fuel === S.fuel);
  $('tkschips').replaceChildren(...[0, perf.minIceTksGal, perf.maxTksGal].map(q => btn(q === perf.maxTksGal ? `Full ${q}` : q ? `Min icing ${q}` : '0', z(S.tks) === q, () => { S.tks = String(q); })));
  $('presets').replaceChildren(...[...PRE, ...S.presets].map(p => btn(p.name, same(p), () => { S.seats = [...p.seats]; if (p.fuel) S.fuel = p.fuel; })), S.presets.some(same) ? btn('Delete preset', false, () => { S.presets = S.presets.filter(p => !same(p)); }) : btn('Save current…', false, () => { $('saverow').hidden = false; inp('presetname').focus(); }));
  S.seats.forEach((v, i) => { const e = inp('seat' + i); if (e.id !== from) e.value = v; const b = $('sb' + i), on = z(v) > 0; b.className = on ? 'on' : ''; b.setAttribute('aria-pressed', String(on)); });
  legs.forEach(p => drawLeg(p, from)); save();
}

// ---- events
$('seats').append(...SEATS.map(([n], i) => { const d = el('div', '', 'seat'), b = el('button', n) as HTMLButtonElement, e = el('input') as HTMLInputElement;
  b.id = 'sb' + i; b.type = 'button'; b.onclick = () => { S.seats[i] = z(S.seats[i]) > 0 ? '' : S.std[i]; draw(); };
  e.id = 'seat' + i; e.inputMode = 'decimal'; e.placeholder = '0'; e.setAttribute('aria-label', n + ' in kg'); e.oninput = () => { S.seats[i] = e.value; if (num(e.value) > 0) S.std[i] = e.value; draw(e.id); }; d.append(b, e, el('em', 'kg')); return d; }));
for (const k of ['fuel', 'burn', 'empty', 'ft', 'fl', 'tks', 'cruise'] as const) inp(k).oninput = () => { S[k] = inp(k).value; if (k === 'empty') S.emptySet = true; draw(k); };
for (const p of legs) {
  const id = (s: string) => `${p}-${s}`, G = () => S[p];
  for (const k of LF) { const e = inp(id(k)); if (!e) continue; e.oninput = () => { const g = G();
    g[k] = k === 'ixname' ? e.value.toUpperCase() : e.value;
    if (['qnh', 'oat'].includes(k)) g.filled = false;
    if (k === 'dir') { g.rw = ''; g.over = false; g.ix = false; }
    if (k === 'len' && g.rw) { if (num(g.len) > 0) S.len[lenKey(p)] = g.len; else delete S.len[lenKey(p)]; }
    if (k === 'metar') merr[p] = ''; draw(e.id); }; }
  inp(id('dir')).addEventListener('blur', () => { const h = heading(G().dir); if (Number.isFinite(h)) { G().dir = deg(h); draw(); } });
  const wdir = inp(id('wdir')), wkt = inp(id('wkt'));
  const setWind = (dir: string, kt: string, from?: string) => { Object.assign(G(), { wind: dir || kt ? `${dir}/${kt}` : '', gust: 0, over: false, filled: false }); draw(from); };
  wdir.oninput = () => { wdir.value = wdir.value.replace(/\D/g, '').slice(0, 3); setWind(wdir.value, G().wind.split('/')[1] ?? '', wdir.id); if (wdir.value.length === 3) wkt.focus(); };
  wkt.oninput = () => { wkt.value = wkt.value.replace(/\D/g, '').slice(0, 3); setWind(G().wind.split('/')[0], wkt.value, wkt.id); };
  wkt.addEventListener('blur', () => { const [d, k = ''] = G().wind.split('/'); if (k.length === 1) { G().wind = `${d}/0${k}`; draw(); } });
  $(id('vrb')).onclick = () => { const [d, k = ''] = G().wind.split('/'), on = d !== 'VRB'; setWind(on ? 'VRB' : '', k); if (on && !+k) wkt.focus(); };
  const flip = (k: 'slope' | 'oat') => (e: Event) => { e.preventDefault(); const n = num(G()[k]); if (Number.isFinite(n)) { G()[k] = String(-n || 0); if (k === 'oat') G().filled = false; draw(); } };
  $(id('neg')).onclick = flip('oat'); $(id('slneg')).onclick = flip('slope');
  const take = () => { const g = G(); if (g.over) return; const w = comps(g), c = wholeComps(w.head, w.cross); Object.assign(g, { prevWind: g.wind, prevGust: g.gust, wind: '', gust: 0 }); g.over = true; g.tail = c.tail; g.left = c.left; g.head = String(c.head || 0); g.cross = String(c.cross || 0); };
  for (const k of ['head', 'cross'] as const) inp(id(k)).oninput = () => { take(); G()[k] = inp(id(k)).value; draw(id(k)); };
  $(id('hflip')).onclick = () => { take(); G().tail = !G().tail; draw(); }; $(id('xflip')).onclick = () => { take(); G().left = !G().left; draw(); }; $(id('back')).onclick = () => { const g = G(); Object.assign(g, { wind: g.prevWind, gust: g.prevGust, over: false }); draw(); };
  inp(id('wet')).onchange = () => { G().wet = inp(id('wet')).checked; draw(); }; inp(id('soft')).onchange = () => { G().soft = inp(id('soft')).checked; draw(); };
  $(id('fill')).onclick = () => { fill(p); draw(); };
  $<HTMLSelectElement>(id('rw')).onchange = () => { setRunway(p, airport(G())?.ends.find(e => e.id === $<HTMLSelectElement>(id('rw')).value)); draw(); };
  const pick = (list: { a: Airport; note: string }[]) => $(id('hits')).replaceChildren(...list.map(({ a, note }) => { const b = btn(`${a.id} ${a.name}`, false, () => setAirport(p, a)); b.classList.add('hit'); b.append(el('span', note)); return b; }));
  const q = inp(id('ap')); q.oninput = () => pick(search(q.value).map(a => ({ a, note: a.elev === null ? '' : Math.round(a.elev) + ' ft' }))); q.onfocus = () => q.select();
  q.onkeydown = e => { if (e.key === 'Enter') { const a = search(q.value)[0]; if (a) { setAirport(p, a); draw(); } } }; q.addEventListener('blur', () => setTimeout(() => { if (document.activeElement !== q) { $(id('hits')).replaceChildren(); draw(); } }, 250));
  $(id('gps')).onclick = () => locate(p, pick);
}
function locate(p: P, pick?: (l: { a: Airport; note: string }[]) => void) {
  const msg = $(p + '-apmsg'); if (!navigator.geolocation) { msg.textContent = 'No location on this device.'; return; } if (pick) msg.textContent = 'Locating…';
  navigator.geolocation.getCurrentPosition(c => { S.gps = true; const n = nearest(c.coords.latitude, c.coords.longitude);
    if (n[0]?.d < 4) { setAirport(p, n[0].a); $(p + '-apmsg').textContent ||= 'Found by location.'; draw(); } else if (pick) { msg.textContent = 'Not at an airport. Nearest ones:'; pick(n.map(({ a, d }) => ({ a, note: Math.round(d / 1.852) + ' NM' }))); }
  }, () => { if (pick) msg.textContent = 'Location not available. Search for the airport instead.'; }, { enableHighAccuracy: true, timeout: 12000, maximumAge: 60000 });
}
for (const p of legs) $(p + '-poh').onclick = () => (pohDist[p] ?? (() => openPohPages(p === 't' ? 'to' : flaps === 'ldg' ? 'ldg' : 'abn')))();
$('c-poh').onclick = () => pohClimb ? pohClimb() : openPohPages(S.climbSpeed);
$('t-full').onclick = () => { S.t.ix = false; draw(); }; $('t-ix').onclick = () => { S.t.ix = true; draw(); };
$('t-ixsave').onclick = () => { const g = S.t, k = rwKey(g); S.ixs[k] = [...(S.ixs[k] ?? []).filter(x => x.name !== g.ixname), { name: g.ixname, tora: g.ixtora }]; draw(); };
document.addEventListener('focusin', e => { const t = e.target as HTMLInputElement; if (t.matches('.f input:not([type=text]),.step input,.seat input')) setTimeout(() => t.select(), 0); });
document.addEventListener('keydown', e => { if (e.key === 'Enter' && (e.target as HTMLElement).matches('input')) (e.target as HTMLElement).blur(); });
document.querySelectorAll<HTMLButtonElement>('nav button').forEach(b => b.onclick = () => { S.tab = b.dataset.tab!; draw(); scrollTo(0, 0); });
document.querySelectorAll<HTMLButtonElement>('[data-step]').forEach(b => b.onclick = () => { S.fuel = String(Math.min(perf.maxFuelGal, Math.max(0, (z(S.fuel) || 0) + +b.dataset.step!))); draw(); });
inp('apikey').value = S.key; inp('apikey').oninput = () => { S.key = inp('apikey').value.trim(); save(); };
inp('apikey').onchange = () => { for (const p of legs) loadMetar(p); };
$('presetsave').onclick = () => { const n = inp('presetname').value.trim(); if (!n) return; S.presets.push({ name: n, seats: [...S.seats], fuel: S.fuel }); inp('presetname').value = ''; $('saverow').hidden = true; draw(); };

const lastUse = S.saved; draw();
loadAirports().then(date => { $('data').textContent = `Performance: ${perf.source}. Airports: OurAirports, ${date}, no guarantee of accuracy.`; draw(); for (const p of ['t', 'l'] as const) { const m = parseMetar(S[p].metar); if (!m || Date.now() - metarTime(m) > 18e5) loadMetar(p); } if (S.gps && Date.now() - lastUse > 18e5) locate('t'); }).catch(() => { $('t-apmsg').textContent = $('l-apmsg').textContent = 'Airport database did not load. Manual entry still works.'; });
setInterval(() => { if (!(document.activeElement as HTMLElement)?.matches?.('input,select,textarea')) draw(); }, 60000);
initUpdates();
// METAR ages move on while the app just sits there
setInterval(() => { if (!document.activeElement?.matches('input,textarea,select')) draw(); }, 60000);
