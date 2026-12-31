// Archivos estáticos: solo estas cuatro carpetas, sin ocultos ni enlaces que salgan de ellas.
import { createReadStream } from 'node:fs';
import { realpath, stat } from 'node:fs/promises';
import { extname, join, sep } from 'node:path';
import { HttpError } from './validate.js';

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.webp': 'image/webp', '.ico': 'image/x-icon', '.py': 'text/plain; charset=utf-8',
  '.md': 'text/plain; charset=utf-8', '.txt': 'text/plain; charset=utf-8', '.webmanifest': 'application/manifest+json',
};
const MOUNTS = ['shared', 'data', 'connectors'];
const notFound = () => new HttpError(404, 'not_found', 'No encontrado.');

export async function serveStatic(root, req, res, rawPath) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    throw new HttpError(405, 'method_not_allowed', 'Método no permitido.', { Allow: 'GET, HEAD' });
  }
  let parts;
  try { parts = decodeURIComponent(rawPath).split('/').slice(1); } catch { throw notFound(); }
  const trailing = parts.at(-1) === '' && parts.pop() === '';
  if (parts.some((p) => p === '' || p.startsWith('.') || /[\\\0:]/.test(p))) throw notFound();

  const mount = MOUNTS.includes(parts[0]) ? parts.shift() : 'public';
  const base = join(root, mount);
  let file, info;
  try {
    file = await realpath(join(base, ...parts));
    const realBase = await realpath(base);
    if (file !== realBase && !file.startsWith(realBase + sep)) throw notFound();
    info = await stat(file);
    if (info.isDirectory()) {
      if (mount !== 'public') throw notFound();
      if (!trailing) {
        res.writeHead(308, { Location: `/${parts.map(encodeURIComponent).join('/')}/` }).end();
        return;
      }
      file = join(file, 'index.html');
      info = await stat(file);
    } else if (trailing) throw notFound();
    if (!info.isFile()) throw notFound();
  } catch {
    throw notFound();
  }

  const etag = `"${info.size.toString(36)}-${Math.floor(info.mtimeMs).toString(36)}"`;
  const headers = { 'Cache-Control': 'no-cache', ETag: etag };
  if (req.headers['if-none-match'] === etag) { res.writeHead(304, headers).end(); return; }
  res.writeHead(200, { ...headers, 'Content-Type': TYPES[extname(file).toLowerCase()] ?? 'application/octet-stream', 'Content-Length': info.size });
  if (req.method === 'HEAD') { res.end(); return; }
  createReadStream(file).on('error', () => res.destroy()).pipe(res);
}
