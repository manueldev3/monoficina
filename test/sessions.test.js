import assert from 'node:assert/strict';
import { execFile, execFileSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { sessionAgentId } from '../connectors/claude-code.mjs';
import { createMonitosServer } from '../server/app.js';

const CONNECTOR = fileURLToPath(new URL('../connectors/claude-code.mjs', import.meta.url));
const open = [];
after(() => Promise.all(open.map((a) => a.close())));
const read = (...p) => JSON.parse(readFileSync(join(...p), 'utf8'));

async function start() {
  const base = realpathSync(mkdtempSync(join(tmpdir(), 'monitos sesiones ')));
  const [home, bin, shop] = ['casa', 'bin', 'casa/mi tienda'].map((d) => join(base, d));
  for (const d of [home, bin, shop]) mkdirSync(d);
  const claude = join(bin, 'claude');
  writeFileSync(claude, '#!/bin/sh\n'); chmodSync(claude, 0o755);
  if (!process.env.PATH.startsWith(bin)) process.env.PATH = `${bin}:${process.env.PATH}`;
  const ctx = { base, home, shop, launched: [], sessions: [
    { cwd: shop, sessionId: 'uno', kind: 'interactive', status: 'busy', name: 'Carrito', startedAt: 5 },
    { cwd: shop, sessionId: 'dos', kind: 'interactive', status: 'waiting', waitingFor: 'permission prompt' },
    { cwd: join(base, 'ya-no-existe'), sessionId: 'tres' }, null, { cwd: 7 },
  ] };
  const app = createMonitosServer({ dataDir: join(base, 'datos'), adminRate: { burst: 1000, perSecond: 1000 },
    setupOptions: { home, openTerminal: async (o) => { ctx.launched.push(o); return true; }, listSessions: async () => ctx.sessions } });
  open.push(app);
  const port = await app.listen(0);
  ctx.call = async (method, path, body, headers = { 'X-Monitos': '1' }) => {
    const res = await fetch(`http://127.0.0.1:${port}${path}`, { method, headers: { 'Content-Type': 'application/json', ...headers }, body: body && JSON.stringify(body) });
    return { status: res.status, json: await res.json().catch(() => null) };
  };
  ctx.office = async (name) => (await ctx.call('POST', '/api/offices', { name, seats: [] })).json.office.id;
  ctx.agents = async (id) => (await ctx.call('GET', `/api/offices/${id}`)).json.agents;
  return ctx;
}
const URL_ = '/api/setup/sessions';

test('sesiones: lista las abiertas por carpeta y las agrega al instante', async () => {
  const c = await start();
  const id = await c.office('Una');
  const { json } = await c.call('GET', URL_);
  assert.equal(json.folders.length, 1);
  assert.deepEqual(json.folders[0].sessions.map((s) => s.status), ['busy', 'waiting']);
  assert.equal(json.folders[0].office, null);

  assert.equal((await c.call('POST', URL_, { officeId: id, folder: c.shop })).status, 200);
  const agents = await c.agents(id);
  assert.deepEqual(agents.map((a) => [a.id, a.name, a.state]), [[sessionAgentId('uno'), 'mi tienda', 'thinking'], [sessionAgentId('dos'), 'mi tienda 2', 'waiting']]);
  assert.ok(!JSON.stringify(agents).includes('Carrito'), 'el título de la conversación no entra en la oficina');
  assert.equal((await c.call('GET', URL_)).json.folders[0].office.id, id);

  // El siguiente aviso real de la sesión mueve al mismo monito, con su nombre.
  const { command, args } = read(c.shop, '.claude/settings.local.json').hooks.PreToolUse[0].hooks[0];
  assert.equal(args[0], CONNECTOR);
  await new Promise((ok) => { execFile(command, args, ok).stdin.end(JSON.stringify({ session_id: 'dos', hook_event_name: 'PreToolUse', tool_name: 'Edit', tool_input: { file_path: '/x/a.js' } })); });
  const moved = (await c.agents(id)).find((a) => a.id === sessionAgentId('dos'));
  assert.deepEqual([moved.name, moved.state, moved.detail], ['mi tienda 2', 'working', 'a.js']);

  // Renovar el token no la desconecta.
  const { json: { token } } = await c.call('POST', `/api/offices/${id}/token`);
  assert.equal(read(c.shop, '.monitos/oficina.json').token, token);
});

test('sesiones: una carpeta pertenece a una sola oficina y se puede quitar', async () => {
  const c = await start();
  mkdirSync(join(c.shop, '.claude'));
  writeFileSync(join(c.shop, '.claude/settings.local.json'), '{"permissions":{"allow":["Bash(ls)"]}}');
  const [a, b] = [await c.office('Una'), await c.office('Dos')];
  await c.call('POST', URL_, { officeId: a, folder: c.shop });
  const other = await c.call('POST', URL_, { officeId: b, folder: c.shop });
  assert.equal(other.status, 409);
  assert.match(other.json.error.message, /"Una"/);
  assert.equal((await c.call('DELETE', URL_, { officeId: b, folder: c.shop })).status, 404);

  assert.equal((await c.call('DELETE', URL_, { officeId: a, folder: c.shop })).status, 200);
  const left = read(c.shop, '.claude/settings.local.json');
  assert.deepEqual(left.permissions, { allow: ['Bash(ls)'] });
  assert.ok(!JSON.stringify(left).includes('claude-code.mjs'));
  assert.ok(!existsSync(join(c.shop, '.monitos/oficina.json')));
  assert.ok((await c.agents(a)).every((x) => x.state === 'offline'));
  assert.equal((await c.call('POST', URL_, { officeId: b, folder: c.shop })).status, 200);
});

test('sesiones: retoma cerradas y trae de la nube sin ensuciar Git', async () => {
  const c = await start();
  c.sessions = [];
  const id = await c.office('Una');
  const add = (extra) => c.call('POST', URL_, { officeId: id, folder: c.shop, ...extra });
  assert.equal((await add()).status, 409, 'sin sesión abierta no se acepta una carpeta cualquiera');
  assert.equal((await add({ open: 'borrar' })).status, 400);
  assert.equal((await add({ open: 'resume', folder: c.home })).status, 400);
  assert.match((await add({ open: 'teleport' })).json.error.message, /repositorio de Git/);
  assert.ok(!existsSync(join(c.shop, '.monitos')));

  execFileSync('git', ['init', '-q', c.shop]);
  for (const mode of ['teleport', 'resume']) assert.equal((await add({ open: mode })).json.opened, true);
  assert.deepEqual(c.launched.map((l) => [l.folder, l.args]), [[c.shop, ['--teleport']], [c.shop, ['--resume']]]);
  assert.equal(execFileSync('git', ['-C', c.shop, 'status', '--porcelain'], { encoding: 'utf8' }), '');
});

test('sesiones: exige la cabecera propia y avisa si no se pueden listar', async () => {
  const c = await start();
  const id = await c.office('Una');
  for (const m of ['POST', 'DELETE']) assert.equal((await c.call(m, URL_, { officeId: id, folder: c.shop }, {})).status, 403);
  c.sessions = null;
  assert.deepEqual((await c.call('GET', URL_)).json, { available: false, folders: [] });
});
