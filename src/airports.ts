export interface Runway { id: string; mag: number; approx: boolean; len: number; surf: string; slope: number; displaced: boolean }
export interface Airport { id: string; name: string; lat: number; lon: number; elev: number | null; vari: number; ends: Runway[] }
let all: Airport[] = [];
const norm = (x: number) => ((x % 360) + 360) % 360;
export async function loadAirports() {
  const j = await (await fetch('./airports.json')).json();
  all = j.airports.map(([id, name, lat, lon, elev, vari, rw]: any[]) => ({ id, name, lat, lon, elev, vari,
    ends: rw.flatMap(([a, b, t, ap, len, surf, sl, d1, d2]: any[]) => [
      { id: a, mag: norm(t - vari), approx: !!ap, len, surf, slope: sl ?? 0, displaced: !!d1 },
      { id: b, mag: norm(t + 180 - vari), approx: !!ap, len, surf, slope: sl === null ? 0 : -sl, displaced: !!d2 }]) }));
  return j.date as string;
}
export const byId = (id: string) => all.find(a => a.id === id);
export function km(la1: number, lo1: number, la2: number, lo2: number) {
  const r = Math.PI / 180, h = Math.sin((la2 - la1) * r / 2) ** 2 + Math.cos(la1 * r) * Math.cos(la2 * r) * Math.sin((lo2 - lo1) * r / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}
export const nearest = (lat: number, lon: number, n = 4) => all.map(a => ({ a, d: km(lat, lon, a.lat, a.lon) })).sort((x, y) => x.d - y.d).slice(0, n);
export function search(q: string) {
  q = q.trim().toUpperCase(); if (q.length < 2) return [];
  const s = (a: Airport) => a.id === q ? 0 : a.id.startsWith(q) ? 1 : a.name.toUpperCase().startsWith(q) ? 2 : a.name.toUpperCase().includes(q) ? 3 : 9;
  return all.map(a => ({ a, s: s(a) })).filter(x => x.s < 9).sort((x, y) => x.s - y.s).slice(0, 6).map(x => x.a);
}
