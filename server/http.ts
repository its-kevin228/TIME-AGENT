import { createServer } from 'node:http';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';
import { AlarmStore, ApiError } from './store.ts';

async function body(req: IncomingMessage): Promise<Record<string, unknown>> {
  let data = '';
  for await (const chunk of req) {
    data += chunk;
    if (Buffer.byteLength(data) > 256 * 1024) throw new ApiError(413, 'Requête trop volumineuse.');
  }
  try {
    const result: unknown = JSON.parse(data);
    if (!result || typeof result !== 'object' || Array.isArray(result)) throw new Error();
    return result as Record<string, unknown>;
  } catch { throw new ApiError(400, 'Requête JSON invalide.'); }
}
function json(res: ServerResponse, status: number, data: unknown): void {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(data));
}
export function createApp(store: AlarmStore, staticRoot: string) {
  const root = resolve(staticRoot);
  return createServer(async (req, res) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'same-origin');
    try {
      const url = new URL(req.url ?? '/', `http://${req.headers.host ?? 'localhost'}`);
      if (url.pathname.startsWith('/api/')) {
        if (req.method !== 'GET') {
          if (req.headers['content-type']?.split(';')[0] !== 'application/json') throw new ApiError(415, 'Le format JSON est requis.');
          // Reject cross-origin writes. No permissive CORS headers are emitted.
          if (req.headers.origin && new URL(req.headers.origin).host !== req.headers.host) throw new ApiError(403, 'Origine refusée.');
          if (req.headers['sec-fetch-site'] === 'cross-site') throw new ApiError(403, 'Origine refusée.');
        }
        if (url.pathname === '/api/health' && req.method === 'GET') { store.healthy(); json(res, 200, { status: 'ok' }); return; }
        if (url.pathname === '/api/state' && req.method === 'GET') { json(res, 200, store.state()); return; }
        const data = await body(req);
        let extra: Record<string, unknown> = {};
        if (url.pathname === '/api/alarms' && req.method === 'POST') {
          if (data.version !== undefined && !Number.isSafeInteger(data.version)) throw new ApiError(400, 'Version invalide.');
          store.save(data.alarm, data.version as number | undefined);
        } else if (url.pathname === '/api/import' && req.method === 'POST') {
          extra = { imported: store.import(data.alarms) };
        } else if (url.pathname === '/api/preferences' && req.method === 'POST') {
          store.preferences(data.preferences);
        } else if (/^\/api\/alarms\/[^/]+$/.test(url.pathname) && req.method === 'DELETE') {
          store.remove(decodeURIComponent(url.pathname.split('/')[3]), data.version as number);
        } else if (/^\/api\/alarms\/[^/]+\/claim$/.test(url.pathname) && req.method === 'POST') {
          extra = { claim: store.claim(decodeURIComponent(url.pathname.split('/')[3]), data.nextAt as number) };
        } else if (/^\/api\/events\/[^/]+$/.test(url.pathname) && req.method === 'POST') {
          store.finish(decodeURIComponent(url.pathname.split('/')[3]), data.action);
        } else throw new ApiError(404, 'Adresse API introuvable.');
        json(res, 200, { state: store.state(), ...extra }); return;
      }
      if (!['GET', 'HEAD'].includes(req.method ?? '')) throw new ApiError(405, 'Méthode non autorisée.');
      const path = resolve(root, '.' + decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname));
      if (!path.startsWith(root + sep)) throw new ApiError(403, 'Accès refusé.');
      let content: Buffer;
      try { content = await readFile(path); } catch { throw new ApiError(404, 'Fichier introuvable.'); }
      const mime: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json', '.wav': 'audio/wav', '.woff2': 'font/woff2' };
      const headers: Record<string, string | number> = { 'Content-Type': mime[extname(path)] ?? 'application/octet-stream', 'Cache-Control': path.includes('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache', 'Accept-Ranges': 'bytes' };
      if (req.headers.range) {
        const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range);
        const start = range?.[1] ? Number(range[1]) : Math.max(0, content.length - Number(range?.[2]));
        const end = range?.[1] && range[2] ? Math.min(Number(range[2]), content.length - 1) : content.length - 1;
        if (!range || (!range[1] && !range[2]) || start > end || start >= content.length || !Number.isSafeInteger(start)) { res.writeHead(416, { 'Content-Range': `bytes */${content.length}` }); res.end(); return; }
        headers['Content-Range'] = `bytes ${start}-${end}/${content.length}`;
        headers['Content-Length'] = end - start + 1;
        res.writeHead(206, headers); res.end(req.method === 'HEAD' ? undefined : content.subarray(start, end + 1));
      } else { headers['Content-Length'] = content.length; res.writeHead(200, headers); res.end(req.method === 'HEAD' ? undefined : content); }
    } catch (error) {
      if (!(error instanceof ApiError)) console.error(error);
      json(res, error instanceof ApiError ? error.status : 500, { error: error instanceof ApiError ? error.message : 'Le serveur n’a pas pu enregistrer les données. Réessayez.' });
    }
  });
}
