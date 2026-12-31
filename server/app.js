import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { serveStatic } from './static.js';
import { Sessions } from './sessions.js';
import { Setup } from './setup.js';
import { Store } from './store.js';
import { HttpError, parseIngest, parseOffice } from './validate.js';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const VERSION = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')).version;
const LOCAL_HOSTS = ['localhost', '127.0.0.1', '[::1]'];
const INGEST_BYTES = 256 * 1024;
const ADMIN_BYTES = 64 * 1024;
const MAX_STREAMS = 50; // por oficina
const MAX_BUFFERED = 1024 * 1024; // por conexión SSE

const SECURITY_HEADERS = {
  'Content-Security-Policy': [
    "default-src 'none'", "script-src 'self'", "style-src 'self'", "img-src 'self' data: blob:", "font-src 'self'",
    "connect-src 'self'", "manifest-src 'self'", "base-uri 'none'", "form-action 'self'", "frame-ancestors 'none'",
  ].join('; '),
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'no-referrer',
  'Cross-Origin-Resource-Policy': 'same-origin',
  'Cross-Origin-Opener-Policy': 'same-origin',
};

/** Cubeta de fichas por clave: `burst` de golpe y `perSecond` sostenidas. */
class RateLimiter {
  constructor({ burst, perSecond }) { Object.assign(this, { burst, perSecond, buckets: new Map() }); }

  take(key) {
    const now = performance.now();
    const b = this.buckets.get(key) ?? { left: this.burst, at: now };
    b.left = Math.min(this.burst, b.left + ((now - b.at) / 1000) * this.perSecond);
    b.at = now;
    if (this.buckets.size > 1000) this.buckets.clear();
    this.buckets.set(key, b);
    if (b.left < 1) return false;
    b.left -= 1;
    return true;
  }
}
const tooMany = () => new HttpError(429, 'rate_limited', 'Demasiadas peticiones. Espera un momento.', { 'Retry-After': '1' });

function checkOrigin(req, allowedHosts) {
  const host = req.headers.host?.toLowerCase() ?? '';
  const name = host.replace(/:\d+$/, '');
  if (!allowedHosts.has(name)) throw new HttpError(403, 'forbidden_host', 'Host no permitido.');
  const { origin } = req.headers;
  const safe = req.method === 'GET' || req.method === 'HEAD';
  if (origin !== undefined && !safe) {
    let originHost = null;
    try { originHost = new URL(origin).host; } catch { /* "null" u origen inválido */ }
    if (originHost !== host) throw new HttpError(403, 'forbidden_origin', 'Origen no permitido.');
  }
  // Otra página abierta en el navegador tampoco debe sondear el API ni abrir flujos.
  if (['cross-site', 'same-site'].includes(req.headers['sec-fetch-site']) && (!safe || req.url.startsWith('/api/'))) {
    throw new HttpError(403, 'forbidden_origin', 'Origen no permitido.');
  }
}

async function readJson(req, limit) {
  const tooBig = () => new HttpError(413, 'payload_too_large', `El cuerpo supera ${limit / 1024} KB.`, { Connection: 'close' });
  if (Number(req.headers['content-length']) > limit) throw tooBig();
  const chunks = [];
  let size = 0;
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    size += chunk.length;
    if (size > limit) throw tooBig();
    chunks.push(chunk);
  }
  try {
    return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks)));
  } catch {
    throw new HttpError(400, 'invalid_json', 'El cuerpo no es JSON válido.');
  }
}

function sendJson(res, status, data, headers) {
  const body = data === null ? '' : JSON.stringify(data);
  res.writeHead(status, {
    ...(data !== null && { 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': Buffer.byteLength(body) }),
    'Cache-Control': 'no-store', ...headers,
  });
  res.end(body);
}

/**
 * Crea el servidor sin ponerlo a escuchar.
 * @returns {{ server: import('node:http').Server, store: Store, listen(port): Promise<number>, close(): Promise<void> }}
 */
export function createMonitosServer({
  dataDir = join(ROOT, '.data'),
  allowedHosts = [],
  rootDir = ROOT,
  now = Date.now,
  sweepMs = 1000,
  pingMs = 15_000,
  ingestRate = { burst: 300, perSecond: 60 },
  adminRate = { burst: 60, perSecond: 5 },
  setupOptions = {},
} = {}) {
  const hosts = new Set([...LOCAL_HOSTS, ...allowedHosts].map((h) => h.trim().toLowerCase()).filter(Boolean));
  const streams = new Map(); // officeId → Set<res>
  const ingestLimit = new RateLimiter(ingestRate);
  const adminLimit = new RateLimiter(adminRate);
  const badTokenLimit = new RateLimiter({ burst: 20, perSecond: 0.5 });

  const push = (res, text) => {
    // Un cliente que no lee no debe acumular memoria: al reconectar recibe un snapshot nuevo.
    if (res.writableLength > MAX_BUFFERED) res.destroy();
    else res.write(text);
  };
  const frame = (name, data) => `event: ${name}\ndata: ${JSON.stringify(data)}\n\n`;
  const store = new Store(dataDir, (officeId, name, data) => {
    const clients = streams.get(officeId);
    if (!clients) return;
    const text = frame(name, data);
    for (const res of clients) push(res, text);
  });

  const setup = new Setup({ dataDir, rootDir, store, port: () => server.address()?.port, ...setupOptions });
  const sessions = new Sessions({ setup, store, list: setupOptions.listSessions });

  function openStream(req, res, id) {
    const snapshot = store.snapshot(id);
    const clients = streams.get(id) ?? new Set();
    if (clients.size >= MAX_STREAMS) throw new HttpError(429, 'too_many_streams', 'Demasiadas ventanas abiertas en esta oficina.');
    res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-store', 'X-Accel-Buffering': 'no' });
    if (req.method === 'HEAD') { res.end(); return; }
    streams.set(id, clients.add(res));
    res.on('error', () => {});
    res.on('close', () => {
      clients.delete(res);
      if (clients.size === 0 && streams.get(id) === clients) streams.delete(id);
    });
    res.write(frame('snapshot', snapshot));
  }

  async function ingest(req, res) {
    const token = /^Bearer +(\S{1,256})$/i.exec(req.headers.authorization ?? '')?.[1];
    const officeId = token && store.findByToken(token);
    if (!officeId) {
      // Solo se frena a quien falla: los agentes con token bueno comparten la misma IP local.
      if (!badTokenLimit.take(req.socket.remoteAddress)) throw tooMany();
      throw new HttpError(401, 'unauthorized', 'Token ausente o incorrecto.', { 'WWW-Authenticate': 'Bearer' });
    }
    if (!ingestLimit.take(officeId)) throw tooMany();
    const events = parseIngest(await readJson(req, INGEST_BYTES), now());
    store.ingest(officeId, events, now());
    sendJson(res, 202, { accepted: events.length });
  }

  async function handleApi(req, res, path) {
    const method = req.method === 'HEAD' ? 'GET' : req.method;
    let parts;
    try { parts = path.split('/').slice(2).map(decodeURIComponent); } catch { throw new HttpError(404, 'not_found', 'No encontrado.'); }
    const [area, id, sub, agentId] = parts;
    const route = (allowed) => {
      if (!allowed.includes(method)) throw new HttpError(405, 'method_not_allowed', 'Método no permitido.', { Allow: allowed.join(', ') });
      if (method !== 'GET' && area !== 'ingest' && !adminLimit.take('admin')) throw tooMany();
    };

    if (area === 'health' && parts.length === 1) {
      route(['GET']);
      return sendJson(res, 200, { ok: true, app: 'monitos', version: VERSION, connectorsPath: join(rootDir, 'connectors') });
    }
    if (area === 'ingest' && parts.length === 1) {
      route(['POST']);
      return ingest(req, res);
    }
    if (area === 'setup') {
      // Estas rutas abren programas y escriben archivos. La cabecera propia obliga al navegador
      // a pedir permiso (preflight), que aquí nunca se concede a otra página.
      if (method !== 'GET' && (req.headers['x-monitos'] !== '1' || !/^application\/json\b/.test(req.headers['content-type'] ?? ''))) {
        throw new HttpError(403, 'forbidden_origin', 'Usa el instalador de Monoficina.');
      }
      if (id === 'status' && parts.length === 2) { route(['GET']); return sendJson(res, 200, await setup.status()); }
      if (id === 'project' && parts.length === 3) { route(['GET']); return sendJson(res, 200, setup.project(sub)); }
      if (id === 'sessions' && parts.length === 2) {
        route(['GET', 'POST', 'DELETE']);
        if (method === 'GET') return sendJson(res, 200, await sessions.list());
        const body = await readJson(req, ADMIN_BYTES);
        return sendJson(res, 200, await sessions[method === 'POST' ? 'add' : 'remove'](body ?? {}, now()));
      }
      if (parts.length === 2 && ['project', 'launch', 'login', 'folder', 'shortcut'].includes(id)) {
        route(['POST']);
        const body = await readJson(req, ADMIN_BYTES);
        if (id === 'project') return sendJson(res, 201, setup.prepare(body, now()));
        return sendJson(res, 200, await setup[id](body));
      }
      throw new HttpError(404, 'not_found', 'No encontrado.');
    }
    if (area === 'offices' && parts.length === 1) {
      route(['GET', 'POST']);
      if (method === 'GET') return sendJson(res, 200, { offices: store.list() });
      return sendJson(res, 201, store.create(parseOffice(await readJson(req, ADMIN_BYTES)), now()));
    }
    if (area === 'offices' && parts.length === 2) {
      route(['GET', 'PATCH', 'DELETE']);
      if (method === 'GET') {
        const { office, agents, events } = store.snapshot(id);
        return sendJson(res, 200, { office, token: store.get(id).token, agents, events });
      }
      if (method === 'PATCH') {
        store.get(id);
        const changes = parseOffice(await readJson(req, ADMIN_BYTES), { partial: true });
        return sendJson(res, 200, { office: store.update(id, changes) });
      }
      store.remove(id);
      for (const client of streams.get(id) ?? []) client.end();
      return sendJson(res, 204, null);
    }
    if (area === 'offices' && sub === 'stream' && parts.length === 3) {
      route(['GET']);
      return openStream(req, res, id);
    }
    if (area === 'offices' && sub === 'token' && parts.length === 3) {
      route(['POST']);
      const token = store.rotateToken(id);
      setup.sync(id);
      return sendJson(res, 200, { token });
    }
    if (area === 'offices' && sub === 'agents' && parts.length === 4) {
      route(['DELETE']);
      store.removeAgent(id, agentId);
      return sendJson(res, 204, null);
    }
    throw new HttpError(404, 'not_found', 'No encontrado.');
  }

  const server = createServer({ requestTimeout: 15_000, headersTimeout: 10_000 }, async (req, res) => {
    for (const [name, value] of Object.entries(SECURITY_HEADERS)) res.setHeader(name, value);
    try {
      checkOrigin(req, hosts);
      const path = req.url.split(/[?#]/, 1)[0];
      if (path === '/api' || path.startsWith('/api/')) await handleApi(req, res, path);
      else await serveStatic(rootDir, req, res, path);
    } catch (err) {
      if (res.headersSent || req.destroyed && !req.complete) { res.destroy(); return; }
      if (!(err instanceof HttpError)) console.error('Error interno:', err);
      const known = err instanceof HttpError ? err : new HttpError(500, 'internal_error', 'Error interno del servidor.');
      // Si quedó cuerpo sin leer, la conexión no se puede reutilizar.
      const headers = { ...known.headers, ...(!req.complete && { Connection: 'close' }) };
      sendJson(res, known.status, { error: { code: known.code, message: known.message } }, headers);
      if (!req.complete) req.resume();
    }
  });

  const timers = [
    setInterval(() => store.sweep(now()), sweepMs),
    setInterval(() => { for (const clients of streams.values()) for (const res of clients) push(res, ': ping\n\n'); }, pingMs),
  ];
  for (const t of timers) t.unref();
  store.sweep(now());

  return {
    server,
    store,
    listen: (port = 4321) => new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen(port, '127.0.0.1', () => {
        server.off('error', reject);
        setup.sync();
        resolve(server.address().port);
      });
    }),
    close: () => new Promise((resolve) => {
      timers.forEach(clearInterval);
      server.close(() => { store.flush(); resolve(); });
      server.closeAllConnections();
    }),
  };
}
