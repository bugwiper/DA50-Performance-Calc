#!/usr/bin/env python3
"""Reads the DA50 C AFM (PDF) and writes src/afm.json (tables and highlight positions)
and public/poh/p<pdf page>.png. Needs poppler (pdftotext, pdftoppm).
Usage: python3 scripts/build-afm.py poh/POH_DA50.pdf

The page numbers below belong to Doc. 9.01.01-E issue 018. A new issue must be checked again."""
import html, json, pathlib, re, subprocess, sys

PDF = sys.argv[1]
ROOT = pathlib.Path(__file__).resolve().parent.parent
MASS = [1600, 1800, 1999]
DIST_PAGES = {'to': [246, 244, 242], 'ldg': [273, 271, 269], 'abn': [280, 278, 276]}  # order as MASS; abn = flaps T/O or UP
GA_PAGES = [286, 285, 284]                                        # go-around climb
CLIMB_PAGES = {'vy': [252, 251, 250], 'vc': [257, 256, 255]}
TFD_PAGES = [261, 260, 259]                                       # time, fuel, distance to climb
FACTOR_PAGES = {  # page: keys of the factor rows, top to bottom
    240: ['head', 'tail', 'g1', 'g2', 'g3', 'gmax', 'wet', 'soft', 'slope'],
    267: ['head', 'tail', 'pwet', 'g1', 'g2', 'g3', 'wet', 'slope'],
}
OTHER_PAGES = [249, 254, 283]  # gradient formula, conditions
LABEL = {246: 'Take-off 1600 kg', 244: 'Take-off 1800 kg', 242: 'Take-off 1999 kg', 240: 'Take-off corrections',
         273: 'Landing 1600 kg', 271: 'Landing 1800 kg', 269: 'Landing 1999 kg', 267: 'Landing corrections',
         252: 'Take-off climb 1600 kg', 251: 'Take-off climb 1800 kg', 250: 'Take-off climb 1999 kg', 249: 'Take-off climb, formula',
         261: 'Climb to cruise 1600 kg', 260: 'Climb to cruise 1800 kg', 259: 'Climb to cruise 1999 kg',
         280: 'Landing flaps T/O or UP 1600 kg', 278: 'Landing flaps T/O or UP 1800 kg', 276: 'Landing flaps T/O or UP 1999 kg',
         286: 'Go-around 1600 kg', 285: 'Go-around 1800 kg', 284: 'Go-around 1999 kg', 283: 'Go-around, conditions',
         257: 'Cruise climb 1600 kg', 256: 'Cruise climb 1800 kg', 255: 'Cruise climb 1999 kg', 254: 'Cruise climb, formula'}


def lines(page):
    """Words of a page grouped into text lines: [(y0, y1, [(x0, x1, text)])], plus page size."""
    out = subprocess.run(['pdftotext', '-bbox', '-f', str(page), '-l', str(page), PDF, '-'], check=True, capture_output=True, text=True).stdout
    w, h = map(float, re.search(r'<page width="([\d.]+)" height="([\d.]+)"', out).groups())
    words = [(float(a), float(b), float(c), float(d), html.unescape(t)) for a, b, c, d, t in
             re.findall(r'<word xMin="([\d.]+)" yMin="([\d.]+)" xMax="([\d.]+)" yMax="([\d.]+)">(.*?)</word>', out)]
    res = []
    for x0, y0, x1, y1, t in sorted(words, key=lambda q: ((q[1] + q[3]) / 2, q[0])):
        mid = (y0 + y1) / 2
        if res and abs(mid - res[-1][3]) < 2.5:
            res[-1][2].append((x0, x1, t))
        else:
            res.append([y0, y1, [(x0, x1, t)], mid])
    return [(y0, y1, sorted(ws)) for y0, y1, ws, _ in res], w, h


def value(t):
    t = t.replace('−', '-')
    return None if t in ('---', 'NaN') else int(t)   # page 285 prints NaN for no data


isnum = lambda t: re.fullmatch(r'---|NaN|[-−]?\d+', t) is not None


def table(page, columns, rows):
    """Data rows are the lines ending in `columns` numbers; the last column is ISA and is dropped."""
    ls, w, h = lines(page)
    data = [(y0, y1, ws[-columns:]) for y0, y1, ws in ls if len(ws) >= columns and all(isnum(t) for _, _, t in ws[-columns:])]
    assert len(data) == rows, f'page {page}: {len(data)} data rows, expected {rows}'
    centers = [sum((r[2][i][0] + r[2][i][1]) / 2 for r in data) / rows for i in range(columns)]
    half = (centers[1] - centers[0]) / 2
    pct = lambda v, of: round(v / of * 100, 3)
    pos = {'rows': [[pct(y0 - 3, h), pct(y1 + 3, h)] for y0, y1, _ in data],
           'cols': [[pct(c - half + 1, w), pct(c + half - 1, w)] for c in centers[:-1]]}
    return [[value(t) for _, _, t in r[2][:-1]] for r in data], pos


def time_fuel_distance(page):
    """Rows of the climb-to-cruise table (cruise climb, ISA): time (min), fuel (US gal), distance (NM) per 2000 ft from SL.
    A row is the line with OAT C, OAT F, TAS, RoC ft/min, RoC m/s, time, fuel, distance; the altitude is printed above it."""
    ls, w, h = lines(page)
    dec = lambda t: re.fullmatch(r'[-−]?\d+(\.\d+)?', t) is not None
    data = [(y0, y1, ws[-8:]) for y0, y1, ws in ls if len(ws) >= 8 and all(dec(t) for _, _, t in ws[-8:])]
    assert len(data) == 11, f'page {page}: {len(data)} data rows, expected 11'
    num = lambda t: float(t.replace('−', '-'))
    isa = [num(r[2][0][2]) for r in data]
    assert isa == [15 - 4 * i for i in range(11)], f'page {page}: unexpected temperatures {isa}'
    cols = [[num(r[2][i][2]) for r in data] for i in (5, 6, 7)]
    assert all(c[0] == 0 and c == sorted(c) for c in cols), f'page {page}: values not rising from 0'
    pct = lambda v, of: round(v / of * 100, 3)
    centers = [sum((r[2][i][0] + r[2][i][1]) / 2 for r in data) / 11 for i in (5, 6, 7)]
    pos = {'rows': [[pct(y0 - 3, h), pct(y1 + 3, h)] for y0, y1, _ in data],
           'cols': [[pct(c - 18, w), pct(c + 18, w)] for c in centers]}
    return cols, pos


def factors(page, keys):
    ls, w, h = lines(page)
    top = min(y0 for y0, _, ws in ls if ws[0][2] == 'The')
    stop = min(y0 for y0, _, ws in ls if y0 > top and (ws[-1][2] == 'WARNING' or ws[0][2] == 'If'))
    starts = [y0 for y0, _, ws in ls if top < y0 < stop and re.match(r'(Headwind|Tailwind|Paved|Grass|Soft|Uphill|Downhill)', ws[0][2])]
    assert len(starts) == len(keys), f'page {page}: {len(starts)} factor rows, expected {len(keys)}'
    ends = starts[1:] + [stop - 6]
    return {k: [round((a - 3) / h * 100, 3), round((b - 3) / h * 100, 3)] for k, a, b in zip(keys, starts, ends)}


def calibration():
    """IAS -> CAS tables for flaps T/O and UP."""
    out = {}
    for page, name, first in [(234, 'to', 'Flaps TO / LDG'), (235, 'up', 'Flaps UP')]:
        ls, _, _ = lines(page)
        assert any(first in ' '.join(t for _, _, t in ws) for _, _, ws in ls), f'page {page}: not the {name} calibration'
        pairs = [(int(ws[0][2]), int(ws[1][2])) for _, _, ws in ls if len(ws) == 2 and ws[0][2].isdigit() and ws[1][2].isdigit()]
        out[name] = {'ias': [a for a, _ in pairs], 'cas': [b for _, b in pairs]}
    return out


afm = {'source': 'AFM DA 50 C, Doc. 9.01.01-E, issue 018, 01-Apr-2025', 'mass': MASS, 'cas': calibration(), 'pages': {}}

for kind, pages in DIST_PAGES.items():
    pa, oat = list(range(0, 10001, 1000)), list(range(0, 51, 10))
    roll, dist = [], []
    for p in pages:
        v, pos = table(p, 7, 22)
        roll.append(v[0::2]); dist.append(v[1::2])
        afm['pages'][p] = {'label': LABEL[p], **pos}
    afm[kind] = {'pa': pa, 'oat': oat, 'pages': pages, 'roll': roll, 'dist': dist}

for speed, pages in CLIMB_PAGES.items():
    v3 = []
    for p in pages:
        v, pos = table(p, 9, 11)
        v3.append(v)
        afm['pages'][p] = {'label': LABEL[p], **pos}
    afm[speed] = {'pa': list(range(0, 20001, 2000)), 'oat': list(range(-20, 51, 10)), 'pages': pages, 'roc': v3}

v3 = []
for p in GA_PAGES:
    v, pos = table(p, 9, 6)
    v3.append(v)
    afm['pages'][p] = {'label': LABEL[p], **pos}
afm['ga'] = {'pa': list(range(0, 10001, 2000)), 'oat': list(range(-20, 51, 10)), 'pages': GA_PAGES, 'roc': v3}

tfd = {'pa': list(range(0, 20001, 2000)), 'pages': TFD_PAGES, 'time': [], 'fuel': [], 'dist': []}
for p in TFD_PAGES:
    (t, fuel, d), pos = time_fuel_distance(p)
    tfd['time'].append(t); tfd['fuel'].append(fuel); tfd['dist'].append(d)
    afm['pages'][p] = {'label': LABEL[p], **pos}
afm['tfd'] = tfd

for p, keys in FACTOR_PAGES.items():
    afm['pages'][p] = {'label': LABEL[p], 'marks': factors(p, keys)}
for p in OTHER_PAGES:
    afm['pages'][p] = {'label': LABEL[p]}

img = ROOT / 'public' / 'poh'
img.mkdir(exist_ok=True)
for p in afm['pages']:
    subprocess.run(['pdftoppm', '-r', '120', '-png', '-gray', '-f', str(p), '-l', str(p), '-singlefile', PDF, str(img / f'p{p}')], check=True)

(ROOT / 'src' / 'afm.json').write_text(json.dumps(afm, separators=(',', ':')) + '\n')
print(len(afm['pages']), 'pages,', sum(f.stat().st_size for f in img.iterdir()) // 1024, 'KB images')
