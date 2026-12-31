import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { translate } from '../connectors/claude-code.mjs';
import { createMonitosServer } from '../server/app.js';
import { terminalScript } from '../server/tools.js';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const open = [];
after(() => Promise.all(open.map((a) => a.close())));

async function start() {
  const base = realpathSync(mkdtempSync(join(tmpdir(), 'monitos setup ')));
  const home = join(base, "casa d'Ana");
  const bin = join(base, 'bin');
  mkdirSync(home); mkdirSync(bin);
  for (const name of ['claude', 'codex']) writeFileSync(join(bin, name), '#!/bin/sh\n', { mode: 0o755 });
  const launched = [];
  const app = createMonitosServer({
    dataDir: join(base, 'datos'), adminRate: { burst: 1000, perSecond: 1000 },
    setupOptions: { home, openTerminal: async (o) => { launched.push(o); return true; }, pickFolder: async () => '/x', detect: async () => [] },
  });
  open.push(app);
  const port = await app.listen(0);
  const call = async (method, path, body, headers = { 'X-Monitos': '1' }) => {
    const res = await fetch(`http://127.0.0.1:${port}${path}`, { method, headers: { 'Content-Type': 'application/json', ...headers }, body: body && JSON.stringify(body) });
    return { status: res.status, json: await res.json().catch(() => null) };
  };
  return { app, home, bin, launched, call, port };
}
const SEATS = [
  { id: 'dev', role: 'developer', label: 'Desarrollo web', why: 'Hace la página', modelId: 'claude-opus-5-6', ai: 'claude' },
  { id: 'qa', role: 'qa', label: 'Pruebas', ai: 'claude', modelId: 'raro' },
  { id: 'dos', role: 'developer', label: 'Pagos', ai: 'codex' },
];
const body = (extra) => ({ name: 'Panadería Ñandú', brief: 'Una página\ncon menú', lead: 'claude', seats: SEATS, ...extra });
const exec = (args, cwd) => new Promise((ok) => execFile(process.execPath, args, { cwd }, (err, stdout) => ok({ code: err?.code ?? 0, stdout })));

test('setup: prepara la carpeta, el equipo elegido y los avisos', async () => {
  const { home, call, port } = await start();
  const { status, json } = await call('POST', '/api/setup/project', body());
  assert.equal(status, 201);
  const { folder, ais } = json.project;
  assert.equal(folder, join(home, 'Monoficina', 'panaderia-nandu'));
  assert.deepEqual(ais.map((a) => a.id), ['claude', 'codex']);
  assert.deepEqual(json.office.seats.map((s) => s.label), ['PM', 'Desarrollo web', 'Pruebas', 'Pagos']);

  const guide = readFileSync(join(folder, '.monitos/INICIO.md'), 'utf8');
  assert.match(guide, /> Una página\n> con menú/);
  assert.match(guide, /`monitos-dev`/);
  assert.match(guide, /\*\*Pagos\*\* \(código `dos`\) con Codex CLI/);
  assert.match(readFileSync(join(folder, '.monitos/INICIO-codex.md'), 'utf8'), /tareas\/dos\.md/);
  const dev = readFileSync(join(folder, '.claude/agents/monitos-dev.md'), 'utf8');
  assert.match(dev, /^---\nname: monitos-dev\ndescription: ".+"\nmodel: opus\n---/);
  assert.match(readFileSync(join(folder, '.claude/agents/monitos-qa.md'), 'utf8'), /model: inherit/);
  assert.ok(!existsSync(join(folder, '.claude/agents/monitos-dos.md')));

  const config = JSON.parse(readFileSync(join(folder, '.monitos/oficina.json'), 'utf8'));
  assert.equal(config.url, `http://127.0.0.1:${port}`);
  assert.equal(statSync(join(folder, '.monitos/oficina.json')).mode & 0o077, 0);
  assert.ok(!readFileSync(join(folder, '.claude/settings.local.json'), 'utf8').includes(config.token));
  assert.equal(readFileSync(join(folder, '.monitos/.gitignore'), 'utf8'), '*\n');

  // Una segunda oficina con el mismo nombre no pisa a la primera.
  const again = await call('POST', '/api/setup/project', body());
  assert.equal(again.json.project.folder, `${folder}-2`);

  // Renovar el token no desconecta el proyecto.
  const { json: { token } } = await call('POST', `/api/offices/${json.office.id}/token`);
  assert.equal(JSON.parse(readFileSync(join(folder, '.monitos/oficina.json'), 'utf8')).token, token);
});

test('setup: en una carpeta existente conserva lo que ya hay', async () => {
  const { home, call } = await start();
  const folder = join(home, 'mío');
  mkdirSync(join(folder, '.claude/agents'), { recursive: true });
  writeFileSync(join(folder, '.claude/agents/propio.md'), 'mío');
  writeFileSync(join(folder, '.claude/settings.local.json'), '{"permissions":{"allow":["Read"]}}');
  assert.equal((await call('POST', '/api/setup/project', body({ folder }))).status, 201);
  assert.equal((await call('POST', '/api/setup/project', body({ folder, seats: [SEATS[1]] }))).status, 201);
  assert.equal(readFileSync(join(folder, '.claude/agents/propio.md'), 'utf8'), 'mío');
  assert.ok(!existsSync(join(folder, '.claude/agents/monitos-dev.md')), 'el equipo anterior no queda mezclado');
  const settings = JSON.parse(readFileSync(join(folder, '.claude/settings.local.json'), 'utf8'));
  assert.deepEqual(settings.permissions, { allow: ['Read'] });
  assert.equal(settings.hooks.Stop.length, 1);
});

test('setup: rechaza carpetas peligrosas o inválidas y datos incompletos', async () => {
  const { app, home, call } = await start();
  symlinkSync(home, join(home, 'enlace'));
  for (const folder of ['/', home, join(home, 'enlace'), join(home, '..'), 'relativa', '/no/existe', ROOT, 7]) {
    assert.equal((await call('POST', '/api/setup/project', body({ folder }))).status, 400, String(folder));
  }
  assert.equal((await call('POST', '/api/setup/project', body({ brief: ' ' }))).status, 400);
  assert.equal((await call('POST', '/api/setup/project', body({ lead: 'rm -rf' }))).status, 400);
  assert.equal(app.store.list().length, 0, 'no quedan oficinas a medias');
});

test('setup: otra página web no puede usarlo', async () => {
  const { call, launched } = await start();
  for (const path of ['project', 'launch', 'login', 'folder', 'shortcut']) {
    assert.equal((await call('POST', `/api/setup/${path}`, body(), {})).status, 403);
    assert.equal((await call('POST', `/api/setup/${path}`, body(), { 'X-Monitos': '1', Origin: 'https://malo.example' })).status, 403);
    assert.equal((await call('POST', `/api/setup/${path}`, body(), { 'X-Monitos': '1', 'Content-Type': 'text/plain' })).status, 403);
  }
  assert.equal(launched.length, 0);
});

test('setup: abre solo programas conocidos de esa oficina, con una frase fija', async () => {
  const { bin, call, launched } = await start();
  const before = process.env.PATH;
  process.env.PATH = `${bin}:${before}`;
  try {
    const { json } = await call('POST', '/api/setup/project', body({ name: '$(touch x)"; rm', leadModelId: 'claude-sonnet-5-6' }));
    const officeId = json.office.id;
    assert.equal((await call('POST', '/api/setup/launch', { officeId, ai: 'claude' })).status, 200);
    assert.equal(launched[0].file, join(bin, 'claude'));
    assert.deepEqual(launched[0].args, ['--model', 'sonnet', 'Lee el archivo .monitos/INICIO.md y sigue sus pasos.']);
    assert.equal((await call('POST', '/api/setup/launch', { officeId, ai: 'gemini' })).status, 404);
    assert.equal((await call('POST', '/api/setup/launch', { officeId, ai: '/bin/sh' })).status, 404);
    assert.equal((await call('POST', '/api/setup/launch', { officeId: 'nada', ai: 'claude' })).status, 404);
  } finally { process.env.PATH = before; }
});

test('terminal: las rutas raras viajan como texto, no como comandos', async () => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), "a 'b' $(echo x) ")));
  const script = join(dir, 's.sh');
  writeFileSync(script, terminalScript({ folder: dir, file: process.execPath, args: ['-p', 'process.cwd()+"|"+process.argv[1]', "it's `id`"], windows: false }));
  const out = await new Promise((ok) => execFile('/bin/bash', [script], { env: { ...process.env, TERM: 'dumb' } }, (e, stdout) => ok(stdout)));
  assert.ok(out.includes(`${dir}|it's \`id\``), out);
  assert.match(terminalScript({ folder: 'C:\\100% mío', file: 'C:\\a b\\claude.cmd', args: ['hola'], windows: true }), /cd \/d "C:\\100%% mío".*\r\ncall "C:\\a b\\claude.cmd" "hola"\r\n/);
});

test('aviso: cualquier IA puede mover a su monito', async () => {
  const { app, call } = await start();
  const { json } = await call('POST', '/api/setup/project', body({ lead: 'otra', seats: [{ id: 'dev', role: 'developer', label: 'Desarrollo web' }] }));
  const { folder } = json.project;
  const tool = join(ROOT, 'connectors/aviso.mjs');
  assert.match(readFileSync(join(folder, '.monitos/INICIO.md'), 'utf8'), /aviso\.mjs" empieza dev/);
  assert.ok(!existsSync(join(folder, '.claude')));
  const agent = () => app.store.snapshot(json.office.id).agents.find((a) => a.name === 'Desarrollo web');
  mkdirSync(join(folder, 'src'));
  assert.match((await exec([tool, 'trabaja', 'dev', 'diseñando', 'menú'], join(folder, 'src'))).stdout, /recibido/);
  assert.deepEqual([agent().state, agent().activity, agent().detail, agent().role], ['working', 'designing', 'menú', 'developer']);
  await exec([tool, 'espera', 'dev', 'Elegir color'], folder);
  assert.equal(agent().state, 'waiting');
  for (const args of [[], ['empieza', 'nadie'], ['empieza', 'constructor'], ['empieza', 'dev']]) {
    assert.equal((await exec([tool, ...args], args.length ? folder : tmpdir())).code, 0);
  }
  await app.close();
  open.splice(open.indexOf(app), 1);
  assert.deepEqual(await exec([tool, 'termina', 'dev'], folder), { code: 0, stdout: 'Monoficina no está abierta; sigue con tu trabajo.\n' });
});

test('hooks: cada subagente del equipo ocupa su puesto', () => {
  const seats = { coordinacion: { label: 'PM', role: 'planner', ai: 'claude' }, dev: { label: 'Desarrollo web', role: 'developer', ai: 'claude' } };
  const [event] = translate({ session_id: 's', agent_id: 'a', agent_type: 'monitos-dev', hook_event_name: 'SubagentStart' }, { seats });
  assert.deepEqual([event.agent.name, event.agent.role], ['Desarrollo web', 'developer']);
  const [other] = translate({ session_id: 's', agent_id: 'a', agent_type: 'Explore', hook_event_name: 'SubagentStart' }, { seats });
  assert.equal(other.agent.name, 'Explore');
  const [added] = translate({ session_id: 's', agent_id: 'b', agent_type: 'monitos-redes-sociales', hook_event_name: 'SubagentStart' }, { seats });
  assert.equal(added.agent.name, 'Redes sociales');
});

test('hooks: con --config el proceso real llega como PM', async () => {
  const { app, call } = await start();
  const { json } = await call('POST', '/api/setup/project', body());
  const settings = JSON.parse(readFileSync(join(json.project.folder, '.claude/settings.local.json'), 'utf8'));
  const { command, args } = settings.hooks.SessionStart[0].hooks[0];
  await new Promise((ok) => {
    const child = execFile(command, args, ok);
    child.stdin.end(JSON.stringify({ session_id: 's', hook_event_name: 'SessionStart', source: 'startup' }));
  });
  const [agent] = app.store.snapshot(json.office.id).agents;
  assert.deepEqual([agent.name, agent.role, agent.state], ['PM', 'planner', 'idle']);
});

test('hooks: quien entregó su trabajo no revive y los ayudantes internos no aparecen', () => {
  const as = (extra) => translate({ session_id: 's', agent_id: 'a', agent_type: 'monitos-dev', ...extra });
  assert.deepEqual(as({ hook_event_name: 'SubagentStop' }).map((e) => e.type), ['task.done', 'agent.offline']);
  assert.deepEqual(as({ hook_event_name: 'PostToolUse', tool_name: 'SubagentHandback' }), []);
  for (const agent_type of ['', undefined]) assert.deepEqual(as({ hook_event_name: 'SubagentStop', agent_type }), []);
});
