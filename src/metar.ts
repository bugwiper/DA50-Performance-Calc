export interface Metar { icao: string; day: number; hour: number; min: number; dir: number | null; vrb: boolean; kt: number | null; gust: number | null; oat: number | null; qnh: number | null; raw: string }
export function parseMetar(text: string): Metar | null {
  const raw = text.trim().replace(/\s+/g, ' ').replace(/=$/, '').toUpperCase();
  const body = raw.split(/ (?:TEMPO|BECMG|RMK|NOSIG)\b/)[0];
  const h = body.match(/\b([A-Z][A-Z0-9]{3}) (\d\d)(\d\d)(\d\d)Z\b/); if (!h) return null;
  const w = body.match(/\b(\d{3}|VRB)P?(\d{2,3})(?:G(\d{2,3}))?(KT|MPS)\b/);
  const t = body.match(/ (M?\d\d)\/(?:M?\d\d|\/\/)?(?= |$)/), q = body.match(/\bQ(\d{4})\b/), a = body.match(/\bA(\d{4})\b/);
  const f = w?.[4] === 'MPS' ? 1.94384 : 1, vrb = w?.[1] === 'VRB';
  return { raw, icao: h[1], day: +h[2], hour: +h[3], min: +h[4], vrb, dir: w && !vrb ? +w[1] : null,
    kt: w ? Math.round(+w[2] * f) : null, gust: w?.[3] ? Math.round(+w[3] * f) : null,
    oat: t ? +t[1].replace('M', '-') : null, qnh: q ? +q[1] : a ? Math.floor(+a[1] / 100 * 33.8639) : null };
}
/** Observation time: the most recent date with that day of month. */
export function metarTime(m: Metar, now = new Date()): number {
  for (let k = 0; k < 3; k++) { const t = Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - k, m.day, m.hour, m.min);
    if (t <= now.getTime() + 36e5 && new Date(t).getUTCDate() === m.day) return t; }
  return NaN;
}
export interface Found { metar: Metar; lat: number; lon: number }
async function get(path: string, key: string): Promise<Found | null> {
  const r = await fetch('https://api.checkwx.com/v2/metar/' + path, { headers: { 'X-API-Key': key }, signal: AbortSignal.timeout(10000) });
  if (r.status === 401 || r.status === 403) throw new Error('CheckWX rejected the API key');
  if (r.status === 429) throw new Error('CheckWX daily limit reached');
  if (r.status === 404) return null;
  if (!r.ok) throw new Error('CheckWX error ' + r.status);
  const d = (await r.json())?.data?.[0], m = d?.raw_text ? parseMetar(d.raw_text) : null, c = d?.station?.geometry?.coordinates;
  return m ? { metar: m, lat: c?.[1], lon: c?.[0] } : null;
}
export async function fetchMetar(icao: string, lat: number, lon: number, key: string) {
  return (/^[A-Z]{4}$/.test(icao) ? await get(`${icao}/decoded`, key) : null) ?? await get(`lat/${lat}/lon/${lon}/decoded?limit=1`, key);
}
