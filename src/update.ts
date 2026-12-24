// Version display and update check. The new version is installed by the service worker: it first stores all files
// and only then replaces the old ones, so a failed update leaves the offline app as it was.
import { changesSince } from './changelog';
type Build = typeof __BUILD__;
const $ = (id: string) => document.getElementById(id)!;
const label = (b: Build) => `${b.version} (${b.commit || 'local'})`;
const clock = () => new Date().toTimeString().slice(0, 5);
let reg: ServiceWorkerRegistration | undefined, busy = false;

async function check(manual: boolean) {
  if (busy) return; busy = true;
  const say = (t: string, warn = false) => { $('upd').textContent = t; $('upd').className = 'hint' + (warn ? ' warn' : ''); };
  try {
    say('Checking for updates…');
    const r = await fetch('./version.json?t=' + Date.now(), { cache: 'no-store' }); if (!r.ok) throw new Error();
    const latest: Build = await r.json();
    if (latest.commit === __BUILD__.commit && latest.version === __BUILD__.version) return say(`Up to date, checked ${clock()}.`);
    say(`Version ${label(latest)} is available, loading…`, true);
    await reg?.update();
    // nothing left to install means the files are already stored: a reload shows them
    if (manual && !reg?.installing && !reg?.waiting) location.reload();
    else setTimeout(() => say(`Version ${label(latest)} is not loaded yet. Tap “Check for update” again.`, true), 30000);
  } catch { say('Could not check for updates. Offline? The installed version keeps working.', manual); }
  finally { busy = false; }
}

// Read while loading, before the app stores anything: tells an update from a first installation.
// Up to 0.2.0 the installed version was not stored, so existing data counts as 0.2.0.
const SEEN = 'da50ver';
const seen = (() => { try { return localStorage.getItem(SEEN) ?? (localStorage.getItem('da50v2') || localStorage.getItem('da50') ? '0.2.0' : null); } catch { return null; } })();

function showNews() {
  const remember = () => { try { localStorage.setItem(SEEN, __BUILD__.version); } catch { /* ignore */ } };
  const news = seen ? changesSince(seen, __BUILD__.version) : [];
  if (!news.length) return remember();
  const box = $('news') as HTMLDialogElement;
  $('news-list').replaceChildren(...news.flatMap(e => {
    const h = document.createElement('h3'), ul = document.createElement('ul');
    h.textContent = 'Version ' + e.version;
    ul.append(...e.changes.map(t => Object.assign(document.createElement('li'), { textContent: t })));
    return [h, ul];
  }));
  // only remembered once closed, so a reload in between does not swallow it
  box.onclose = remember; $('news-close').onclick = () => box.close();
  box.showModal();
}

export function initUpdates() {
  showNews();
  $('version').textContent = `Version ${label(__BUILD__)}, released ${__BUILD__.date || 'unknown'}`;
  const btn = $('upd-check') as HTMLButtonElement;
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) { btn.disabled = true; $('upd').textContent = 'No update check in this environment.'; return; }
  btn.onclick = () => check(true);
  // reload when a new version takes over, but not when the very first one does
  let controlled = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (controlled) location.reload(); controlled = true; });
  navigator.serviceWorker.register('./sw.js').then(x => { reg = x; navigator.storage?.persist?.(); check(false); }).catch(() => {});
  // an app on the home screen is usually resumed, not started anew
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') check(false); });
}
