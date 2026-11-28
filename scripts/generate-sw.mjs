import { readdir, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
const paths = (await readdir('dist', { recursive: true, withFileTypes: true })).filter(entry => entry.isFile() && entry.name !== 'sw.js').map(entry => (entry.parentPath + '/' + entry.name).replace(/^dist/, ''));
const hash = createHash('sha256');
for (const path of paths.sort()) hash.update(await readFile('dist' + path));
const version = hash.digest('hex').slice(0, 12);
const source = `const CACHE = 'time-shell-${version}';
const FILES = ${JSON.stringify(paths.map(path => path === '/index.html' ? '/' : path))};
self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(key => key.startsWith('time-shell-') && key !== CACHE).map(key => caches.delete(key)))).then(() => self.clients.claim()));
});
async function cachedResponse(request, cache, path) {
  const cached = await cache.match(path);
  if (!cached) return fetch(request);
  const range = request.headers.get('range');
  if (!range) return cached;
  const match = /^bytes=(\\d*)-(\\d*)$/.exec(range);
  if (!match) return new Response(null, { status: 416 });
  const bytes = await cached.arrayBuffer();
  const start = match[1] ? Number(match[1]) : Math.max(0, bytes.byteLength - Number(match[2]));
  const end = match[1] && match[2] ? Math.min(Number(match[2]), bytes.byteLength - 1) : bytes.byteLength - 1;
  if (start > end || start >= bytes.byteLength) return new Response(null, { status: 416, headers: { 'Content-Range': 'bytes */' + bytes.byteLength } });
  const headers = new Headers(cached.headers);
  headers.set('Content-Range', 'bytes ' + start + '-' + end + '/' + bytes.byteLength);
  headers.set('Content-Length', String(end - start + 1));
  headers.set('Accept-Ranges', 'bytes');
  return new Response(bytes.slice(start, end + 1), { status: 206, headers });
}
self.addEventListener('fetch', event => {
  const { request } = event;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || request.method !== 'GET') return;
  // Never cache alarms, preferences, or health checks.
  if (url.pathname.startsWith('/api/')) return;
  if (request.mode === 'navigate') {
    event.respondWith(fetch(request).then(async response => {
      if (response.ok) { const cache = await caches.open(CACHE); await cache.put('/', response.clone()); }
      return response;
    }).catch(async () => (await caches.match('/')) ?? new Response('TIME est temporairement indisponible.', { status: 503 })));
    return;
  }
  if (FILES.includes(url.pathname)) event.respondWith(caches.open(CACHE).then(cache => cachedResponse(request, cache, url.pathname)));
});
`;
await writeFile('dist/sw.js', source);
console.log(`Offline shell ${version}: ${paths.length} static files; API excluded.`);
