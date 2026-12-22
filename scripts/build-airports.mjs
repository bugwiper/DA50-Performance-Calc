// Usage: node scripts/build-airports.mjs <folder with OurAirports airports.csv + runways.csv>
// Writes public/airports.json: European airfields, true headings, magnetic variation (WMM).
import fs from 'node:fs'; import path from 'node:path'; import geomagnetism from 'geomagnetism';
const dir = process.argv[2];
function csv(file) {
  const s = fs.readFileSync(path.join(dir, file), 'utf8'); const rows = []; let row = [], f = '', q = false;
  for (let i = 0; i < s.length; i++) { const c = s[i];
    if (q) { if (c === '"') { if (s[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; }
    else if (c === '"') q = true; else if (c === ',') { row.push(f); f = ''; }
    else if (c === '\n') { row.push(f.replace(/\r$/, '')); rows.push(row); row = []; f = ''; } else f += c; }
  const h = rows.shift(); return rows.map(r => Object.fromEntries(h.map((k, i) => [k, r[i] ?? ''])));
}
const num = v => v === '' ? null : Number(v);
const diff = (a, b) => Math.abs(((a - b + 540) % 360) - 180);
const model = geomagnetism.model(new Date());
const by = new Map();
for (const r of csv('runways.csv')) { if (r.closed === '1' || !/^\d\d?[A-Z]?$/.test(r.le_ident) || !(num(r.length_ft) >= 800)) continue;
  (by.get(r.airport_ident) ?? by.set(r.airport_ident, []).get(r.airport_ident)).push(r); }
const out = []; let approx = 0, n = 0;
for (const a of csv('airports.csv')) {
  if (a.continent !== 'EU' || a.iso_country === 'RU' || !/^(small|medium|large)_airport$/.test(a.type) || !by.has(a.ident)) continue;
  const lat = num(a.latitude_deg), lon = num(a.longitude_deg), vari = model.point([lat, lon]).decl;
  const rw = by.get(a.ident).map(r => {
    const des = parseInt(r.le_ident) * 10 + vari; let t = num(r.le_heading_degT), ok = t !== null && diff(t, des) <= 15;
    if (!ok) { const [y1, x1, y2, x2] = [r.le_latitude_deg, r.le_longitude_deg, r.he_latitude_deg, r.he_longitude_deg].map(num);
      if ([y1, x1, y2, x2].every(v => v !== null)) { t = (Math.atan2((x2 - x1) * Math.cos(y1 * Math.PI / 180), y2 - y1) * 180 / Math.PI + 360) % 360; ok = diff(t, des) <= 15; } }
    if (!ok) { t = (des + 360) % 360; approx++; } n++;
    const e1 = num(r.le_elevation_ft), e2 = num(r.he_elevation_ft), len = num(r.length_ft);
    let sl = e1 !== null && e2 !== null ? (e2 - e1) / len * 100 : null; if (sl !== null && Math.abs(sl) > 4) sl = null;
    const s = r.surface.toUpperCase(); const sf = /GRS|GRASS|TURF|GRE|SOD/.test(s) ? 'G' : /ASP|CON|PEM|BIT|TAR|PAV/.test(s) ? 'P' : '?';
    const he = r.he_ident || String((parseInt(r.le_ident) + 17) % 36 + 1).padStart(2, '0');
    return [r.le_ident, he, Math.round(t * 10) / 10, ok ? 0 : 1, Math.round(len * .3048), sf, sl === null ? null : Math.round(sl * 100) / 100, num(r.le_displaced_threshold_ft) ? 1 : 0, num(r.he_displaced_threshold_ft) ? 1 : 0];
  });
  out.push([a.ident, a.name, +lat.toFixed(4), +lon.toFixed(4), num(a.elevation_ft), +vari.toFixed(1), rw]);
}
fs.writeFileSync('public/airports.json', JSON.stringify({ date: new Date().toISOString().slice(0, 10), airports: out }));
console.log(out.length, 'airports', n, 'runways', approx, 'approx headings', fs.statSync('public/airports.json').size >> 10, 'KB');
