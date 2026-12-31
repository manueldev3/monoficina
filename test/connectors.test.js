import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { firstProgram, translate } from '../connectors/claude-code.mjs';
import { createMonitosServer } from '../server/app.js';

const DIR = fileURLToPath(new URL('../connectors/', import.meta.url));
const HOOK = join(DIR, 'claude-code.mjs');
const SETUP = join(DIR, 'claude-code-setup.mjs');
const temp = mkdtempSync(join(tmpdir(), 'monitos test-'));
// HOME ficticio: ninguna prueba puede llegar a la configuración real.
const HOME = join(temp, 'home');
mkdirSync(join(HOME, '.claude'), { recursive: true });
const ENV = { PATH: process.env.PATH, HOME };

let app, url;
before(async () => {
  app = createMonitosServer({ dataDir: join(temp, 'data') });
  url = `http://127.0.0.1:${await app.listen(0)}`;
});
after(async () => { await app.close(); rmSync(temp, { recursive: true, force: true }); });

function run(command, args, { input, env = {}, cwd = temp } = {}) {
  return new Promise((resolve) => {
    const started = performance.now();
    const child = spawn(command, args, { env: { ...ENV, ...env }, cwd });
    let stdout = '', stderr = '';
    child.stdout.on('data', (c) => { stdout += c; });
    child.stderr.on('data', (c) => { stderr += c; });
    child.stdin.on('error', () => {});
    child.on('close', (code) => resolve({ code, stdout, stderr, ms: performance.now() - started }));
    if (input !== null) child.stdin.end(typeof input === 'string' ? input : JSON.stringify(input ?? ''));
  });
}
const newOffice = () => app.store.create({ name: 'x', templateId: null, seats: [] }, Date.now());
const hook = (name, extra = {}) => ({
  session_id: 'sesion-1', prompt_id: 'p', transcript_path: '/Users/ana/.claude/projects/x/s.jsonl', cwd: '/Users/ana/proyecto-privado',
  permission_mode: 'default', hook_event_name: name, campo_nuevo: { cualquiera: true }, ...extra,
});
const brief = (events) => events.map(({ type, activity, tool, detail }) => ({ type, activity, tool, detail }));

test('hooks: herramientas a actividades', () => {
  const cases = [
    ['Edit', { file_path: '/a/b/app.js' }, 'coding', 'app.js'],
    ['Write', { file_path: 'C:\\Users\\ana\\nota.md' }, 'writing', 'nota.md'],
    ['Read', { file_path: '/a/b/c.txt' }, 'reading', 'c.txt'],
    ['Grep', { pattern: 'SECRETO' }, 'reading', null],
    ['WebFetch', { url: 'https://x.com/?k=SECRETO', prompt: 'SECRETO' }, 'researching', null],
    ['Bash', { command: 'git commit -m SECRETO' }, 'terminal', 'git'],
    ['Bash', { command: 'cd /x && npm test' }, 'testing', 'cd'],
    ['Bash', { command: 'cat /etc/hosts' }, 'reading', 'cat'],
    ['Agent', { prompt: 'SECRETO', description: 'SECRETO', subagent_type: 'Explore' }, 'planning', null],
    ['mcp__github__create_issue', { title: 'SECRETO' }, null, null],
  ];
  for (const [tool_name, tool_input, activity, detail] of cases) {
    assert.deepEqual(brief(translate(hook('PreToolUse', { tool_name, tool_input }))), [{ type: 'tool.start', activity, tool: tool_name, detail }]);
  }
});

test('hooks: ciclo de la sesión, espera, errores y eventos desconocidos', () => {
  const types = (name, extra) => translate(hook(name, extra)).map((e) => e.type);
  assert.deepEqual(types('SessionStart', { source: 'startup' }), ['agent.online']);
  assert.deepEqual(types('SessionStart', { source: 'compact' }), ['thinking']);
  assert.deepEqual(types('UserPromptSubmit', { prompt: 'x' }), ['task.start']);
  assert.deepEqual(types('PermissionRequest', { tool_name: 'Bash', tool_input: {} }), ['waiting']);
  assert.deepEqual(types('PreToolUse', { tool_name: 'AskUserQuestion', tool_input: {} }), ['waiting']);
  assert.deepEqual(types('Notification', { notification_type: 'permission_prompt' }), ['waiting']);
  assert.deepEqual(types('Notification', { notification_type: 'idle_prompt' }), []);
  assert.deepEqual(types('PostToolUseFailure', { tool_name: 'Bash', error: 'x' }), ['tool.end']);
  assert.deepEqual(types('Stop'), ['task.done']);
  assert.deepEqual(brief(translate(hook('StopFailure', { error: 'rate_limit', error_details: 'SECRETO' })))[0].detail, 'rate_limit');
  assert.deepEqual(types('Interrupt', { source: 'user' }), ['agent.online']);
  assert.deepEqual(types('SessionEnd', { reason: 'other' }), ['agent.offline']);
  assert.deepEqual(types('EventoDelFuturo'), []);
  for (const junk of [null, 1, 'x', [], {}, { session_id: 5 }]) assert.deepEqual(translate(junk), []);
  assert.doesNotThrow(() => translate(hook('PreToolUse', { tool_name: 7, tool_input: 'x' })));
});

test('hooks: cada subagente es un monito ligado a su sesión', () => {
  const [main] = translate(hook('UserPromptSubmit'), { role: 'backend', name: 'API' });
  const [start, message] = translate(hook('SubagentStart', { agent_id: 'abc', agent_type: 'code-reviewer' }));
  assert.equal(start.agent.parentId, main.agent.id);
  assert.deepEqual([start.agent.name, start.agent.role], ['code-reviewer', 'reviewer']);
  assert.deepEqual([message.type, message.agent.id, message.to], ['message', main.agent.id, start.agent.id]);
  const [inside] = translate(hook('PreToolUse', { agent_id: 'abc', agent_type: 'code-reviewer', tool_name: 'Read', tool_input: {} }));
  assert.equal(inside.agent.id, start.agent.id);
  assert.deepEqual(translate(hook('SubagentStop', { agent_id: 'abc', agent_type: 'x' })).map((e) => e.type), ['task.done', 'agent.offline']);
  // --agent pone agent_type en la sesión principal, sin agent_id
  assert.equal(translate(hook('Stop', { agent_type: 'x' }))[0].agent.id, main.agent.id);
});

test('hooks: del comando solo sale un programa conocido', () => {
  const cases = {
    'npm test': 'npm', '/usr/bin/git status': 'git', 'TOKEN=s3cr3t npm publish': 'npm', 'A=1 B="dos tres" C=\'x y\' node a.js': 'node',
    'TOKEN=s3cr3t': null, 'TOKEN="a\\" s3cr3t" npm i': null, 'K=$(cat s3cr3t) git x': null, 'K=`s3cr3t` git': null, 's3cr3t': null,
    './s3cr3t.sh': null, '"s3cr3t" x': null, 'git=s3cr3t': null, '$s3cr3t': null, '': null, '(git status)': null, 'ls;x': 'ls',
  };
  for (const [command, expected] of Object.entries(cases)) assert.equal(firstProgram(command), expected, command);
  assert.equal(firstProgram(undefined), null);
});

test('hooks: NINGÚN secreto ni ruta sale del equipo, en ningún evento', async () => {
  const S = 'S3CR3T0';
  const toolInputs = [
    ['Bash', { command: `API_KEY=${S} curl -H "Authorization: ${S}" https://x/${S}`, description: S }],
    ['Bash', { command: `${S}` }], ['Bash', { command: `X="${S} ${S}" ${S}` }], ['PowerShell', { command: `$env:K='${S}'; ${S}` }],
    ['Edit', { file_path: `/Users/${S}/dir/a.js`, old_string: S, new_string: S }], ['Write', { file_path: `/${S}/b.md`, content: S }],
    ['NotebookEdit', { notebook_path: `/${S}/n.ipynb`, new_source: S }], ['Read', { file_path: `/${S}/c` }], ['Grep', { pattern: S, path: `/${S}` }],
    ['WebSearch', { query: S }], ['WebFetch', { url: S, prompt: S }], ['Agent', { prompt: S, description: S }], ['Skill', { skill: 'x', args: S }],
    ['SendMessage', { to: S, message: S }], ['AskUserQuestion', { questions: [S] }], ['ExitPlanMode', { plan: S }], ['mcp__a__b', { q: S }], ['Futura', { q: S }],
  ];
  const leaky = { cwd: `/${S}`, transcript_path: `/${S}`, scratchpad_dir: `/${S}`, prompt: S, message: S, title: S, error: `falló ${S}`, error_details: S, reason: S,
    last_assistant_message: S, tool_response: { stdout: S }, background_tasks: [{ command: S }], session_crons: [{ prompt: S }], agent_transcript_path: S, custom: S };
  const names = ['SessionStart', 'UserPromptSubmit', 'PreToolUse', 'PostToolUse', 'PostToolUseFailure', 'PermissionRequest', 'PermissionDenied', 'Notification',
    'SubagentStart', 'SubagentStop', 'Stop', 'StopFailure', 'Interrupt', 'SessionEnd', 'Otro'];
  let total = 0;
  for (const name of names) for (const [tool_name, tool_input] of toolInputs) for (const agent_id of [undefined, S]) {
    for (const notification_type of ['permission_prompt', 'agent_needs_input']) {
      const events = translate(hook(name, { ...leaky, session_id: S, agent_id, agent_type: 'Explore', tool_name, tool_input, notification_type }));
      total += events.length;
      const out = JSON.stringify(events);
      assert.equal(out.includes(S), false, `${name} ${tool_name}: ${out}`);
    }
  }
  assert.ok(total > 500);

  // Y lo mismo con el proceso real, mirando los bytes que viajan.
  const bodies = [];
  const spy = http.createServer((req, res) => { let b = ''; req.on('data', (c) => { b += c; }).on('end', () => { bodies.push(b); res.end(); }); });
  await new Promise((r) => spy.listen(0, '127.0.0.1', r));
  const spyUrl = `http://127.0.0.1:${spy.address().port}`;
  for (const [tool_name, tool_input] of toolInputs.slice(0, 5)) {
    const res = await run(process.execPath, [HOOK, '--url', spyUrl, '--token', 't'], { input: hook('PreToolUse', { ...leaky, tool_name, tool_input }) });
    assert.deepEqual([res.code, res.stdout, res.stderr], [0, '', '']);
  }
  spy.close();
  assert.equal(bodies.length, 5);
  assert.equal(bodies.join().includes(S), false);
});

test('hooks: el proceso llega al servidor real, por flags y por entorno', async () => {
  const { office, token } = newOffice();
  await run(process.execPath, [HOOK, '--url', url, '--token', token, '--role', 'backend', '--name', 'Mi API'], { input: hook('SessionStart', { source: 'startup', model: 'claude-opus-5-6' }) });
  await run(process.execPath, [HOOK], { input: hook('PreToolUse', { tool_name: 'Edit', tool_input: { file_path: '/x/y.js' } }), env: { MONITOS_URL: url, MONITOS_TOKEN: token, MONITOS_ROLE: 'backend' } });
  const { agents } = app.store.snapshot(office.id);
  assert.equal(agents.length, 1);
  const { name, role, kind, model, state, activity, detail } = agents[0];
  assert.deepEqual({ role, kind, model, state, activity, detail }, { role: 'backend', kind: 'claude-code', model: 'claude-opus-5-6', state: 'working', activity: 'coding', detail: 'y.js' });
  assert.equal(name, 'Claude Code');
});

test('hooks: jamás estorba: siempre sale 0, callado y a tiempo', async () => {
  const mute = http.createServer(() => {}); // acepta y nunca responde
  await new Promise((r) => mute.listen(0, '127.0.0.1', r));
  const muteUrl = `http://127.0.0.1:${mute.address().port}`;
  const input = hook('Stop');
  const results = await Promise.all([
    run(process.execPath, [HOOK, '--url', muteUrl, '--token', 't'], { input }),
    run(process.execPath, [HOOK, '--url', 'http://127.0.0.1:1', '--token', 't'], { input }),
    run(process.execPath, [HOOK, '--url', 'no es url', '--token', 't'], { input }),
    run(process.execPath, [HOOK, '--url', url, '--token', 'a\nb'], { input }),
    run(process.execPath, [HOOK, '--url', url, '--token', 't'], { input: '{roto' }),
    run(process.execPath, [HOOK, '--url', url, '--token', 't'], { input: null }), // stdin que nunca cierra
    run(process.execPath, [HOOK], { input }),
  ]);
  mute.closeAllConnections();
  mute.close();
  for (const r of results) {
    assert.deepEqual([r.code, r.stdout, r.stderr], [0, '', '']);
    assert.ok(r.ms < 4000, `${r.ms} ms`);
  }
});

test('setup: imprime un bloque que funciona tal cual, con espacios y comillas', async () => {
  const { office, token } = newOffice();
  const name = `Equipo "A" $HOME 'b'`;
  const res = await run(process.execPath, [SETUP, '--url', url, '--token', token, '--role', 'qa', '--name', name]);
  assert.equal(res.code, 0);
  const { hooks } = JSON.parse(res.stdout);
  assert.equal(hooks.Interrupt, undefined);
  assert.equal(hooks.PreToolUse[0].hooks[0].async, true);
  assert.equal(hooks.SessionEnd[0].hooks[0].async, undefined);
  const { command, args } = hooks.SessionStart[0].hooks[0];
  assert.ok(command.startsWith('/') && args[0].startsWith('/'));
  await run(command, args, { input: hook('SessionStart') });
  assert.equal(app.store.snapshot(office.id).agents[0].name, name);
  assert.equal((await run(process.execPath, [SETUP])).code, 1);
  assert.equal((await run(process.execPath, [SETUP, '--token', 't', '--url', 'ftp://x'])).code, 1);
});

test('setup --write: fusiona, respalda, es idempotente y reemplaza el token', async () => {
  const project = join(temp, 'mi proyecto');
  const file = join(project, '.claude', 'settings.local.json');
  mkdirSync(join(project, '.claude'), { recursive: true });
  const original = JSON.stringify({ permissions: { allow: ['Bash(ls)'] }, hooks: { Stop: [{ hooks: [{ type: 'command', command: 'say listo' }] }] } });
  writeFileSync(file, original);
  const write = (token, ...more) => run(process.execPath, [SETUP, '--url', url, '--token', token, '--write', project, ...more]);
  const files = () => readdirSync(join(project, '.claude'));

  assert.equal((await write('mon_uno')).code, 0);
  const first = readFileSync(file, 'utf8');
  const parsed = JSON.parse(first);
  assert.deepEqual(parsed.permissions, { allow: ['Bash(ls)'] });
  assert.equal(parsed.hooks.Stop[0].hooks[0].command, 'say listo');
  assert.equal(parsed.hooks.Stop.length, 2);
  const backup = files().find((f) => f.endsWith('.bak'));
  assert.equal(readFileSync(join(project, '.claude', backup), 'utf8'), original);

  assert.match((await write('mon_uno')).stdout, /sin cambios/);
  assert.equal(readFileSync(file, 'utf8'), first);
  assert.equal(files().length, 2);

  await write('mon_dos', '--with-interrupt');
  const second = readFileSync(file, 'utf8');
  assert.equal(second.includes('mon_uno'), false);
  assert.equal(JSON.parse(second).hooks.Stop.length, 2);
  assert.ok(JSON.parse(second).hooks.Interrupt);
});

test('setup --write: no toca un JSON roto ni la configuración global', async () => {
  const project = join(temp, 'roto');
  mkdirSync(join(project, '.claude'), { recursive: true });
  const file = join(project, '.claude', 'settings.local.json');
  writeFileSync(file, '{ "a": 1, // comentario\n}');
  const args = (dir) => [SETUP, '--token', 't', '--write', dir];
  assert.equal((await run(process.execPath, args(project))).code, 1);
  assert.match(readFileSync(file, 'utf8'), /comentario/);
  assert.equal(readdirSync(join(project, '.claude')).length, 1);

  const linked = join(temp, 'enlazado');
  mkdirSync(linked);
  symlinkSync(join(HOME, '.claude'), join(linked, '.claude'));
  for (const dir of [HOME, join(HOME, '.claude'), linked]) {
    const res = await run(process.execPath, args(dir));
    assert.equal(res.code, 1, dir);
    assert.match(res.stderr, /global/);
  }
  assert.deepEqual(readdirSync(join(HOME, '.claude')), []);
  assert.equal((await run(process.execPath, args(join(temp, 'no existe')))).code, 1);
});

const NODE_SCRIPT = `
import { connect } from ${JSON.stringify(new URL('../connectors/monitos.mjs', import.meta.url).href)};
const a = connect({ id: 'n1', name: 'Nodo', role: 'data' });
a.taskStart(); a.thinking(); a.toolStart('sql', { activity: 'coding', detail: 'x'.repeat(500) });
a.toolEnd('sql', { tokens: { input: 10, output: 5 } }); a.message('otro'); a.waiting('ok?'); a.error('ups'); a.done();
console.log('fin');`;
const PY_SCRIPT = `
import sys; sys.path.insert(0, ${JSON.stringify(DIR)}); sys.dont_write_bytecode = True
import monitos
a = monitos.connect(id="n1", name="Nodo", role="data")
a.task_start(); a.thinking(); a.tool_start("sql", activity="coding", detail="x" * 500)
a.tool_end("sql", tokens={"input": 10, "output": 5}); a.message("otro"); a.waiting("ok?"); a.error("ups"); a.done()
print("fin")`;
const SDKS = [['Node', process.execPath, ['--input-type=module', '-e', NODE_SCRIPT], 'node'], ['Python', 'python3', ['-c', PY_SCRIPT], 'python']];

for (const [label, command, args, kind] of SDKS) {
  test(`SDK ${label}: envía todo en orden y vacía lo pendiente al salir`, async () => {
    const { office, token } = newOffice();
    const res = await run(command, args, { env: { MONITOS_URL: url, MONITOS_TOKEN: token } });
    assert.deepEqual([res.code, res.stdout.trim(), res.stderr], [0, 'fin', '']);
    const { agents: [agent], events } = app.store.snapshot(office.id);
    assert.deepEqual(events.map((e) => e.type), ['agent.online', 'task.start', 'thinking', 'tool.start', 'tool.end', 'message', 'waiting', 'error', 'task.done', 'agent.offline']);
    assert.deepEqual([agent.name, agent.role, agent.kind, agent.state, agent.tasksDone, agent.errors, agent.tokens], ['Nodo', 'data', kind, 'offline', 1, 1, { input: 10, output: 5 }]);
  });

  test(`SDK ${label}: con Monoficina cerrada, sin token o con datos raros no rompe al anfitrión`, async () => {
    for (const env of [{ MONITOS_URL: 'http://127.0.0.1:1', MONITOS_TOKEN: 't' }, { MONITOS_URL: 'nada', MONITOS_TOKEN: 't' }, { MONITOS_URL: url }, { MONITOS_URL: url, MONITOS_TOKEN: 'malo' }]) {
      const res = await run(command, args, { env });
      assert.deepEqual([res.code, res.stdout.trim(), res.stderr], [0, 'fin', ''], JSON.stringify(env));
      assert.ok(res.ms < 5000, `${res.ms} ms`);
    }
  });
}
