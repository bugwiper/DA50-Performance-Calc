import fs from 'node:fs'; import path from 'node:path'; import { createHash } from 'node:crypto';
const walk = d => fs.readdirSync(d, { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]);
const files = walk('dist').filter(f => !f.endsWith('sw.js') && !f.endsWith('version.json')); const h = createHash('sha256'); files.forEach(f => h.update(fs.readFileSync(f)));
fs.writeFileSync('dist/sw.js', `const C='da50-${h.digest('hex').slice(0, 10)}',F=${JSON.stringify(['./', ...files.map(f => './' + path.relative('dist', f).split(path.sep).join('/'))])};
addEventListener('install',e=>e.waitUntil(caches.open(C).then(c=>c.addAll(F.map(u=>new Request(u,{cache:'reload'})))).then(()=>skipWaiting())));
addEventListener('activate',e=>e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x.startsWith('da50-')&&x!==C).map(x=>caches.delete(x)))).then(()=>clients.claim())));
addEventListener('fetch',e=>{const u=new URL(e.request.url);if(e.request.method!=='GET'||u.origin!==location.origin)return;
e.respondWith(caches.open(C).then(async c=>await c.match(e.request,{ignoreSearch:true})||(e.request.mode==='navigate'&&await c.match('./'))||fetch(e.request)))});
`);
