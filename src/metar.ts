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
/** Reports older than this are not offered at all. */
export const MAX_AGE = 2 * 36e5;
/** The newest usable report of the station that comes first in `icaos` (nearest first). */
export function pickMetar(raws: unknown[], icaos: string[], now = new Date()): Metar | null {
  const found = raws.map(r => typeof r === 'string' ? parseMetar(r) : null).filter((m): m is Metar => !!m && now.getTime() - metarTime(m, now) <= MAX_AGE);
  for (const id of icaos) { const m = found.find(f => f.icao === id); if (m) return m; }
  return null;
}
/** Iowa Environmental Mesonet: no key, readable from a browser. Not an official briefing source. */
export async function fetchMetar(icaos: string[]) {
  if (!icaos.length) return null;
  const url = 'https://mesonet.agron.iastate.edu/api/1/currents.json?' + icaos.map(i => 'station=' + i).join('&');
  // the service leaves some requests unanswered, while a new one usually gets through at once
  for (let attempt = 1; ; attempt++) {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(6000), cache: 'no-store' });
      if (!r.ok) throw new Error('IEM error ' + r.status);
      return pickMetar(((await r.json()).data ?? []).map((d: { raw?: unknown }) => d.raw), icaos);
    } catch (e) { if (attempt === 3) throw e; }
  }
}
/** CheckWX with the user's own key: the airport's report, else the nearest station's. */
export async function fetchCheckwx(icao: string, lat: number, lon: number, key: string, now = new Date()): Promise<Metar | null> {
  const get = async (path: string) => {
    const r = await fetch('https://api.checkwx.com/v2/metar/' + path, { headers: { 'X-API-Key': key }, signal: AbortSignal.timeout(10000), cache: 'no-store' });
    if (r.status === 401 || r.status === 403) throw new Error('CheckWX rejected the API key');
    if (r.status === 429) throw new Error('CheckWX daily limit reached');
    if (r.status === 404) return null;
    if (!r.ok) throw new Error('CheckWX error ' + r.status);
    const raw = (await r.json())?.data?.[0]?.raw_text, m = typeof raw === 'string' ? parseMetar(raw) : null;
    return m && now.getTime() - metarTime(m, now) <= MAX_AGE ? m : null;
  };
  return (/^[A-Z]{4}$/.test(icao) ? await get(`${icao}/decoded`) : null) ?? await get(`lat/${lat}/lon/${lon}/decoded?limit=1`);
}

/** What a METAR puts into the weather fields. The METAR wind is true, the fields are magnetic (vari: east positive). */
export function wxFromMetar(m: Metar, vari: number) {
  const dir = () => String((Math.round((m.dir! - vari + 360) % 360) % 360) || 360).padStart(3, '0');
  return { wind: m.kt === null ? '' : m.kt === 0 ? '000/00' : `${m.vrb || m.dir === null ? 'VRB' : dir()}/${String(m.kt).padStart(2, '0')}`,
    gust: m.gust ?? 0, qnh: m.qnh === null ? '' : String(m.qnh), oat: m.oat === null ? '' : String(m.oat) };
}
/** Where a weather value comes from: the applied METAR, the ISA default, or typed by hand. */
export const sourceOf = (value: string, metar: string | undefined, dflt: string) => value === metar ? 'metar' : value === dflt ? 'default' : value ? 'manual' : '';
