import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { createMonitosServer } from '../server/app.js';
import { applyEvent, newAgent, tick, OFFLINE_AFTER_MS, STATE_BY_EVENT, TALKING_MS } from '../server/state.js';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const cleanups = [];
after(async () => { for (const fn of cleanups.reverse()) await fn(); });

function tempDir() {
  const dir = mkdtempSync(join(tmpdir(), 'monitos-test-'));
  cleanups.push(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

async function start(options = {}) {
  const app = createMonitosServer({ dataDir: tempDir(), adminRate: { burst: 1e6, perSecond: 1e6 }, ...options });
  const port = await app.listen(0);
  cleanups.push(() => app.close());
  const base = `http://127.0.0.1:${port}`;
  const call = async (method, path, body, headers = {}) => {
    const res = await fetch(base + path, { method, headers, body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body) });
    const text = await res.text();
    return { status: res.status, headers: res.headers, text, json: text && /json/.test(res.headers.get('content-type')) ? JSON.parse(text) : null };
  };
  const office = async (body = { name: 'Prueba' }) => (await call('POST', '/api/offices', body)).json;
  const ingest = (token, body, headers) => call('POST', '/api/ingest', body, { Authorization: `Bearer ${token}`, ...headers });
  return { app, port, base, call, office, ingest };
}

// fetch no deja tocar Host ni manda rutas sin normalizar; http.request sí.
const raw = (port, { method = 'GET', path = '/', headers = {}, body } = {}) => new Promise((resolve, reject) => {
  const req = http.request({ host: '127.0.0.1', port, method, path, headers }, (res) => {
    let text = '';
    res.on('data', (c) => { text += c; }).on('end', () => resolve({ status: res.statusCode, headers: res.headers, text }));
  });
  req.on('error', reject);
  req.end(body);
});

async function openStream(base, officeId) {
  const abort = new AbortController();
  const res = await fetch(`${base}/api/offices/${officeId}/stream`, { signal: abort.signal });
  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = '';
  const nextRaw = async () => {
    while (!buffer.includes('\n\n')) {
      const { value, done } = await reader.read();
      if (done) return null;
      buffer += value;
    }
    const at = buffer.indexOf('\n\n');
    const block = buffer.slice(0, at);
    buffer = buffer.slice(at + 2);
    return block;
  };
  const next = async () => {
    const block = await nextRaw();
    if (block === null) return null;
    const [, name, data] = /^event: (.+)\ndata: (.+)$/.exec(block);
    return { name, data: JSON.parse(data) };
  };
  return { res, next, nextRaw, close: () => abort.abort() };
}

const until = async (check) => {
  const limit = Date.now() + 3000;
  while (!check()) {
    assert.ok(Date.now() < limit, 'se agotó la espera');
    await new Promise((r) => setTimeout(r, 10));
  }
};

const ev = (type, extra = {}) => ({ agent: { id: 'a1' }, type, activity: null, tool: null, detail: null, to: null, tokens: null, ts: 1000, ...extra });

test('estado: cada tipo de evento lleva al estado del contrato', () => {
  const expected = {
    'agent.online': 'idle', 'agent.offline': 'offline', 'task.start': 'thinking', thinking: 'thinking', 'tool.start': 'working',
    'tool.end': 'thinking', message: 'talking', waiting: 'waiting', error: 'error', 'task.done': 'idle',
  };
  assert.deepEqual({ ...STATE_BY_EVENT }, expected);
  for (const [type, state] of Object.entries(expected)) {
    assert.equal(applyEvent(newAgent({ id: 'a1' }, 0), ev(type), 1000).state, state);
  }
});

test('estado: actividad, contadores y limpieza al cambiar', () => {
  const start = newAgent({ id: 'a1' }, 0);
  const working = applyEvent(start, ev('tool.start', { activity: 'coding', tool: 'Edit', detail: 'a.js' }), 1000);
  assert.deepEqual([working.activity, working.tool, working.detail, working.stateSince], ['coding', 'Edit', 'a.js', 1000]);
  assert.equal(start.state, 'idle', 'no muta la entrada');
  const thinking = applyEvent(working, ev('tool.end', { ts: 1100, tokens: { input: 5, output: 2 } }), 1100);
  assert.deepEqual([thinking.activity, thinking.tool, thinking.tokens.input], [null, null, 5]);
  assert.equal(applyEvent(thinking, ev('error', { ts: 1200 }), 1200).errors, 1);
  assert.equal(applyEvent(thinking, ev('task.done', { ts: 1200 }), 1200).tasksDone, 1);
  assert.equal(applyEvent(thinking, ev('message', { ts: 1200, to: 'b' }), 1200).talkingTo, 'b');
});

test('estado: un evento atrasado suma totales pero no cambia lo visible', () => {
  const done = applyEvent(newAgent({ id: 'a1' }, 0), ev('task.done', { ts: 5000 }), 5000);
  const late = applyEvent(done, ev('tool.end', { ts: 4900, tokens: { input: 7, output: 0 } }), 5010);
  assert.equal(late.state, 'idle');
  assert.equal(late.tokens.input, 7);
});

test('estado: hablar dura 8 s y sin señal pasa a offline a los 10 min', () => {
  const talking = applyEvent(newAgent({ id: 'a1' }, 0), ev('message', { to: 'b' }), 1000);
  assert.equal(tick(talking, 1000 + TALKING_MS - 1), talking);
  const after8 = tick(talking, 1000 + TALKING_MS);
  assert.deepEqual([after8.state, after8.talkingTo], ['thinking', null]);
  assert.equal(tick(after8, 1000 + OFFLINE_AFTER_MS).state, 'offline');
});

test('oficinas: crear, listar, leer, editar, rotar token y borrar', async () => {
  const { call, office, ingest } = await start();
  const created = await call('POST', '/api/offices', { name: ' Mi <b>oficina</b> ', templateId: 'web', seats: [{ role: 'qa', label: 'Pruebas', extra: 1 }, { role: 'x' }] });
  assert.equal(created.status, 201);
  const { office: o, token } = created.json;
  assert.equal(o.name, 'Mi <b>oficina</b>');
  assert.deepEqual(Object.keys(o).sort(), ['createdAt', 'id', 'name', 'seats', 'templateId']);
  assert.deepEqual(Object.keys(o.seats[0]).sort(), ['agentKindId', 'id', 'label', 'modelId', 'role']);
  assert.equal(o.seats[1].role, 'generalist');

  assert.equal((await ingest(token, { agent: { id: 'a1' }, type: 'task.start' })).status, 202);
  await ingest(token, { agent: { id: 'a2' }, type: 'agent.online' });
  const list = (await call('GET', '/api/offices')).json.offices;
  assert.deepEqual([list[0].agentCount, list[0].activeCount], [2, 1]);
  assert.equal(JSON.stringify(list).includes(token), false);

  const got = (await call('GET', `/api/offices/${o.id}`)).json;
  assert.equal(got.token, token);
  assert.equal(got.agents[0].state, 'thinking');
  assert.equal('lastEventTs' in got.agents[0], false);
  assert.deepEqual(got.events.map((e) => e.type), ['agent.online', 'task.start', 'agent.online']);

  assert.equal((await call('PATCH', `/api/offices/${o.id}`, { name: 'Otra' })).json.office.name, 'Otra');
  assert.equal((await call('PATCH', `/api/offices/${o.id}`, { name: '' })).status, 400);
  const rotated = (await call('POST', `/api/offices/${o.id}/token`)).json.token;
  assert.notEqual(rotated, token);
  assert.equal((await ingest(token, { agent: { id: 'a1' }, type: 'thinking' })).status, 401);
  assert.equal((await ingest(rotated, { agent: { id: 'a1' }, type: 'thinking' })).status, 202);

  assert.equal((await call('DELETE', `/api/offices/${o.id}/agents/a1`)).status, 204);
  assert.equal((await call('DELETE', `/api/offices/${o.id}/agents/a1`)).status, 404);
  assert.equal((await call('DELETE', `/api/offices/${o.id}`)).status, 204);
  assert.equal((await call('GET', `/api/offices/${o.id}`)).status, 404);
  assert.equal((await call('POST', '/api/offices', {})).status, 400);
  assert.equal((await call('PUT', '/api/offices')).status, 405);
  void office;
});

test('ingest: valida, sanea y recorta', async () => {
  const { call, office, ingest } = await start();
  const { office: o, token } = await office();
  for (const body of ['{', 'null', '[]', '[1]', { type: 'thinking' }, { agent: { id: '' }, type: 'thinking' }, { agent: { id: 'x\n' }, type: 'thinking' },
    { agent: { id: 'x' }, type: 'nope' }, { agent: { id: 'x' }, type: 'toString' }, { agent: { id: 'x'.repeat(129) }, type: 'thinking' }]) {
    const res = await ingest(token, body);
    assert.equal(res.status, 400, JSON.stringify(body));
    assert.ok(res.json.error.code && res.json.error.message);
  }
  assert.equal((await ingest(token, Array(101).fill({ agent: { id: 'x' }, type: 'thinking' }))).status, 413);
  assert.equal((await ingest(token, JSON.stringify({ pad: 'x'.repeat(300_000) }))).status, 413);

  const res = await ingest(token, {
    agent: { id: '__proto__', name: 'A\u0000\u202eB' + 'z'.repeat(200), role: 'hacker', parentId: '__proto__' },
    type: 'tool.start', activity: 'inventada', tool: 'T'.repeat(500), detail: 'é'.repeat(500), tokens: { input: -5, output: 1.9 }, ts: 1e18, extra: 'EXTRA',
  });
  assert.equal(res.status, 202);
  const { agents: [agent], events } = (await call('GET', `/api/offices/${o.id}`)).json;
  assert.equal(agent.id, '__proto__');
  assert.match(agent.name, /^A Bz+$/);
  assert.equal(agent.name.length, 60);
  assert.deepEqual([agent.role, agent.parentId, agent.activity, agent.tool.length, agent.detail.length], ['generalist', null, null, 60, 120]);
  assert.deepEqual(agent.tokens, { input: 0, output: 1 });
  assert.ok(events.at(-1).ts <= Date.now());
  assert.equal(JSON.stringify(events).includes('EXTRA'), false);

  await ingest(token, { agent: { id: 'b' }, type: 'thinking', detail: 'uso sk-ant-abcdefghijklmnop y password=hunter22' });
  const text = (await call('GET', `/api/offices/${o.id}`)).text;
  assert.equal(/abcdefghijkl|hunter22/.test(text), false);
});

test('persistencia: sobrevive reinicios y limita los eventos', async () => {
  const dataDir = tempDir();
  const first = await start({ dataDir });
  const { office: o, token } = await first.office();
  for (let i = 0; i < 3; i += 1) {
    await first.ingest(token, Array.from({ length: 100 }, (_, n) => ({ agent: { id: 'a1' }, type: 'thinking', detail: `n${i * 100 + n}` })));
  }
  await first.app.close();
  const [file] = readdirSync(join(dataDir, 'offices'));
  assert.equal(statSync(join(dataDir, 'offices', file)).mode & 0o077, 0);
  writeFileSync(join(dataDir, 'offices', 'rota.json'), '{');

  const { mock } = await import('node:test');
  const silenced = mock.method(console, 'error', () => {});
  const second = await start({ dataDir });
  silenced.mock.restore();
  const got = (await second.call('GET', `/api/offices/${o.id}`)).json;
  assert.equal(got.token, token);
  assert.equal(got.events.length, 200);
  assert.equal(got.events.at(-1).detail, 'n299');
  assert.equal(got.agents[0].state, 'thinking');
  assert.equal((await second.ingest(token, { agent: { id: 'a1' }, type: 'task.done' })).status, 202);
});

test('limpieza: subagentes ausentes se retiran y hay tope de agentes', async () => {
  let clock = 1_800_000_000_000;
  const { app, call, office, ingest } = await start({ now: () => clock });
  const { office: o, token } = await office();
  await ingest(token, [{ agent: { id: 'main' }, type: 'thinking' }, { agent: { id: 'sub', parentId: 'main' }, type: 'agent.offline' }]);
  clock += 2 * 3_600_000;
  app.store.sweep(clock);
  const { agents } = (await call('GET', `/api/offices/${o.id}`)).json;
  assert.deepEqual(agents.map((a) => [a.id, a.state]), [['main', 'offline']]);
  for (let i = 0; i < 3; i += 1) await ingest(token, Array.from({ length: 100 }, (_, n) => ({ agent: { id: `x${i}-${n}` }, type: 'thinking' })));
  assert.equal((await call('GET', `/api/offices/${o.id}`)).json.agents.length, 200);
});

test('SSE: snapshot, cambios, retiro, latido y cierre limpio', async () => {
  const { app, base, call, office, ingest } = await start({ pingMs: 100 });
  const { office: o, token } = await office();
  const stream = await openStream(base, o.id);
  assert.match(stream.res.headers.get('content-type'), /^text\/event-stream/);
  const snap = await stream.nextRaw();
  assert.match(snap, /^event: snapshot\n/);
  assert.equal(snap.includes(token), false);
  assert.equal(await stream.nextRaw(), ': ping');

  const next = async () => { for (;;) { const block = await stream.nextRaw(); if (block !== ': ping') { const [, name, data] = /^event: (.+)\ndata: (.+)$/.exec(block); return { name, data: JSON.parse(data) }; } } };
  await ingest(token, { agent: { id: 'a1' }, type: 'tool.start', activity: 'coding' });
  assert.deepEqual([(await next()).data.state, (await next()).data.type, (await next()).data.type], ['working', 'agent.online', 'tool.start']);
  await call('PATCH', `/api/offices/${o.id}`, { name: 'Nueva' });
  assert.deepEqual(await next().then((e) => [e.name, e.data.name]), ['office', 'Nueva']);
  await call('DELETE', `/api/offices/${o.id}/agents/a1`);
  assert.deepEqual(await next(), { name: 'agent.removed', data: { id: 'a1' } });

  const connections = () => new Promise((r) => app.server.getConnections((_, n) => r(n)));
  const before = await connections();
  stream.close();
  let now = before;
  await until(() => { connections().then((n) => { now = n; }); return now < before; });

  const other = await openStream(base, o.id);
  await other.next();
  await call('DELETE', `/api/offices/${o.id}`);
  let last;
  do { last = await other.nextRaw(); } while (last === ': ping');
  assert.equal(last, null, 'borrar la oficina cierra sus flujos');
  assert.equal((await call('GET', `/api/offices/${o.id}/stream`)).status, 404);
});

test('seguridad: Host, Origin y navegación cruzada', async () => {
  const { port, base, call } = await start({ allowedHosts: ['monitos.casa'] });
  const status = (options) => raw(port, options).then((r) => r.status);
  assert.equal(await status({ path: '/api/health', headers: { Host: 'evil.com' } }), 403);
  assert.equal(await status({ path: '/api/health', headers: { Host: `localhost.evil.com:${port}` } }), 403);
  for (const Host of [`localhost:${port}`, `[::1]:${port}`, 'monitos.casa']) assert.equal(await status({ path: '/api/health', headers: { Host } }), 200, Host);

  for (const Origin of ['https://evil.com', 'null', `http://localhost:${port + 1}`, `http://localhost:${port}`]) {
    assert.equal((await call('POST', '/api/offices', { name: 'x' }, { Origin })).status, 403, Origin);
  }
  assert.equal((await call('POST', '/api/offices', { name: 'x' }, { Origin: base })).status, 201);
  assert.equal(await status({ path: '/api/offices', headers: { 'Sec-Fetch-Site': 'same-site' } }), 403);
  const res = await call('GET', '/api/offices', undefined, { Origin: 'https://evil.com' });
  assert.equal(res.headers.get('access-control-allow-origin'), null);
  assert.match(res.headers.get('content-security-policy'), /default-src 'none'.*script-src 'self';/);
  assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
});

test('seguridad: tokens incorrectos y límites de ritmo', async () => {
  const { call, office, ingest } = await start({ ingestRate: { burst: 5, perSecond: 0 } });
  const { token } = await office();
  assert.equal((await call('POST', '/api/ingest', {})).status, 401);
  const seen = new Set();
  for (let i = 0; i < 30; i += 1) seen.add((await ingest('mon_malo', {})).status);
  assert.deepEqual([...seen], [401, 429]);
  const good = [];
  for (let i = 0; i < 6; i += 1) good.push((await ingest(token, { agent: { id: 'a' }, type: 'thinking' })).status);
  assert.deepEqual(good, [202, 202, 202, 202, 202, 429], 'los fallos ajenos no frenan al token bueno');
});

test('estáticos: rutas del contrato, sin salir de sus carpetas', async () => {
  const rootDir = tempDir();
  for (const dir of ['public/app', 'shared', 'data', 'connectors', 'server', '.data']) mkdirSync(join(rootDir, dir), { recursive: true });
  const files = { 'public/index.html': 'INICIO', 'public/app/index.html': 'APP', 'shared/recommend.js': 'export {}', 'data/models.json': '{}', 'connectors/monitos.py': 'py', 'server/index.js': 'SECRETO', '.data/x.json': 'SECRETO', 'package.json': 'SECRETO', 'public/.env': 'SECRETO' };
  for (const [name, text] of Object.entries(files)) writeFileSync(join(rootDir, name), text);
  symlinkSync(join(rootDir, 'package.json'), join(rootDir, 'public/enlace.json'));
  const { port, call } = await start({ rootDir });

  assert.equal((await call('GET', '/')).text, 'INICIO');
  assert.equal((await call('GET', '/app/')).text, 'APP');
  assert.equal((await raw(port, { path: '/app' })).headers.location, '/app/');
  assert.match((await call('GET', '/shared/recommend.js')).headers.get('content-type'), /javascript/);
  assert.equal((await call('GET', '/connectors/monitos.py')).status, 200);
  const etag = (await call('GET', '/')).headers.get('etag');
  assert.equal((await call('GET', '/', undefined, { 'If-None-Match': etag })).status, 304);
  assert.equal((await call('POST', '/')).status, 405);

  for (const path of ['/../package.json', '/%2e%2e/package.json', '/..%2fpackage.json', '/shared/..%2f..%2fpackage.json', '/data/%2e%2e/server/index.js',
    '/..%5cpackage.json', '/server/index.js', '/package.json', '/.data/x.json', '/.env', '/enlace.json', '/%00', '/%zz', '//etc/passwd', '/shared/', '/connectors']) {
    const res = await raw(port, { path });
    assert.equal(res.status, 404, path);
    assert.equal(res.text.includes('SECRETO'), false, path);
  }
});

test('health informa la versión y la ruta de conectores', async () => {
  const { call } = await start();
  const { json } = await call('GET', '/api/health');
  assert.deepEqual(json, { ok: true, app: 'monitos', version: '0.2.0', connectorsPath: join(ROOT, 'connectors') });
});

test('arranque: avisa con claridad si el puerto está ocupado', async () => {
  const { port } = await start();
  const child = spawn(process.execPath, [join(ROOT, 'server/index.js')], { env: { ...process.env, PORT: String(port), MONITOS_DATA_DIR: tempDir() } });
  let stderr = '';
  child.stderr.on('data', (c) => { stderr += c; });
  assert.equal(await new Promise((r) => child.on('close', r)), 1);
  assert.match(stderr, new RegExp(`El puerto ${port} ya está ocupado`));
});

test('estado: quien espera o usa una herramienta larga no desaparece a los 10 min', () => {
  const base = { ...newAgent({ id: 'x' }, 0) };
  const min = 60_000;
  assert.equal(tick({ ...base, state: 'waiting' }, 60 * min).state, 'waiting');
  assert.equal(tick({ ...base, state: 'waiting' }, 12 * 60 * min).state, 'offline');
  assert.equal(tick({ ...base, state: 'working' }, 29 * min).state, 'working');
  assert.equal(tick({ ...base, state: 'working' }, 30 * min).state, 'offline');
});
