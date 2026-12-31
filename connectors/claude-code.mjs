#!/usr/bin/env node
// Conector de Claude Code para Monoficina. Lo ejecutan los hooks de Claude Code.
//
// Lee el JSON del hook por stdin y manda a TU servidor de Monoficina solo metadatos:
// tipo de evento, nombre de la herramienta, nombre base del archivo y, en Bash, el
// nombre del programa si está en una lista conocida. Nunca prompts, respuestas,
// contenido, comandos ni rutas. No escribe nada en pantalla y siempre termina con 0.
//
// Config: --config <.monitos/oficina.json>, o --url --token --role --name, o MONITOS_URL MONITOS_TOKEN MONITOS_ROLE MONITOS_NAME.
// Eventos y campos: https://code.claude.com/docs/en/hooks
import { createHash } from 'node:crypto';
import { readFileSync, realpathSync } from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import { fileURLToPath } from 'node:url';

const REQUEST_MS = 800;
const TOTAL_MS = 1200; // SessionEnd concede 1.5 s entre todos los hooks
const MAX_INPUT = 32 * 1024 * 1024;

const TOOL_ACTIVITY = {
  __proto__: null,
  Edit: 'coding', Write: 'coding', NotebookEdit: 'coding', MultiEdit: 'coding', REPL: 'coding',
  Read: 'reading', Grep: 'reading', Glob: 'reading', LSP: 'reading', ReadMcpResourceTool: 'reading',
  WebFetch: 'researching', WebSearch: 'researching', ToolSearch: 'researching',
  Bash: 'terminal', PowerShell: 'terminal', Monitor: 'terminal',
  Agent: 'planning', Task: 'planning', Workflow: 'planning', EnterPlanMode: 'planning', TodoWrite: 'planning',
  TaskCreate: 'planning', TaskUpdate: 'planning', TaskList: 'planning', TaskGet: 'planning',
};
const ASKS_PERSON = new Set(['AskUserQuestion', 'ExitPlanMode']);

// Lista cerrada: así, aunque el análisis del comando falle, solo pueden salir estas palabras.
const PROGRAMS = new Set(`ansible awk aws az babel biome brew bun bundle cargo cat cd chmod chown clang cmake composer
  cp curl cut date deno df diff docker dotnet du echo elixir env eslint esbuild export find flutter fly gcc gcloud gem gh git
  go gradle grep head helm hg heroku java javac jest jq kill kubectl less lint ln ls lsof make mix mkdir mongosh mv mvn mypy
  mysql netlify next node npm npx open perl php pip pip3 playwright pnpm podman poetry prettier printf ps psql pwd py pytest
  python python3 rails rake redis-cli rg rm rsync ruby ruff rustc scp screen sed sh bash zsh sleep sort source sqlite3 ssh
  stat sudo supabase svelte swift tail tar tee terraform test time tmux touch tree tsc tsx turbo uniq unzip uv uvx vercel
  vite vitest wc webpack wget which wrangler xargs xcodebuild yarn yq zip`.split(/\s+/));
const READERS = new Set(['awk', 'cat', 'cut', 'diff', 'du', 'find', 'grep', 'head', 'jq', 'less', 'ls', 'rg', 'stat', 'tail', 'tree', 'wc']);
const TEST_COMMAND = /(?:^|[\s;&|(/])(?:pytest|vitest|jest|mocha|rspec|phpunit|playwright test|cypress run|node --test|(?:npm|pnpm|yarn|bun|deno|go|cargo|dotnet|swift|make|mvn|gradle|mix|rails) (?:run )?test)\b/;

/** Primer programa del comando si es conocido; si no, null. */
export function firstProgram(command) {
  if (typeof command !== 'string') return null;
  let rest = command.slice(0, 4000).trimStart();
  // Salta asignaciones simples (TOKEN=... programa). Ante cualquier cosa rara, no se dice nada.
  const assignment = /^[A-Za-z_]\w*\+?=(?:"[^"\\$`]*"|'[^']*'|[^\s"'`$\\;&|()<>]*)\s+/;
  while (assignment.test(rest)) rest = rest.replace(assignment, '');
  const word = /^[^\s;&|()<>"'`$=]+(?=$|[\s;&|)])/.exec(rest)?.[0];
  const name = word?.split('/').at(-1);
  return PROGRAMS.has(name) ? name : null;
}

const baseName = (path) => (typeof path === 'string' ? path.split(/[\\/]/).at(-1).slice(0, 100) || null : null);
const hash = (text) => createHash('sha256').update(text).digest('hex').slice(0, 16);
export const sessionAgentId = (sessionId) => `cc-${hash(sessionId)}`;

function describeTool(tool, input) {
  let activity = TOOL_ACTIVITY[tool] ?? null;
  let detail = null;
  if (activity === 'terminal') {
    const command = typeof input.command === 'string' ? input.command : '';
    detail = firstProgram(command);
    if (TEST_COMMAND.test(command.slice(0, 4000))) activity = 'testing';
    else if (READERS.has(detail) && !command.includes('>')) activity = 'reading';
  } else if (activity === 'coding' || activity === 'reading') {
    detail = baseName(input.file_path ?? input.notebook_path);
    if (activity === 'coding' && /\.(?:md|mdx|txt|rst|adoc|tex)$/i.test(detail ?? '')) activity = 'writing';
  }
  return { activity, detail };
}

function subagentRole(type) {
  const rules = [
    [/review/i, 'reviewer'], [/secur/i, 'security'], [/\b(?:qa|tests?|tester|testing)\b/i, 'qa'],
    [/explore|research|search|guide|fetch/i, 'researcher'], [/plan|architect/i, 'planner'], [/front/i, 'frontend'],
    [/back/i, 'backend'], [/design|\bu[ix]\b/i, 'designer'], [/\bseo\b/i, 'seo'], [/legal|law|abogad/i, 'legal'], [/market/i, 'marketing'], [/data|analy/i, 'data'],
    [/devops|deploy|infra/i, 'devops'], [/writ|docs?\b/i, 'writer'], [/dev|code|engineer/i, 'developer'],
  ];
  return rules.find(([pattern]) => pattern.test(type))?.[1] ?? 'generalist';
}

/** Traduce la entrada de un hook a eventos del contrato. Función pura; ignora lo que no conoce. */
export function translate(input, { role = 'developer', name = 'Claude Code', names = {}, seats = {}, ts = Date.now() } = {}) {
  if (!input || typeof input !== 'object' || typeof input.session_id !== 'string') return [];
  const mainId = sessionAgentId(input.session_id);
  const main = { id: mainId, name: Object.hasOwn(names, mainId) ? names[mainId] : name, role, kind: 'claude-code' };
  if (typeof input.model === 'string') main.model = input.model;

  let agent = main;
  if (typeof input.agent_id === 'string' && input.agent_id) {
    // Sin tipo es un ayudante interno de Claude Code, no alguien del equipo.
    if (typeof input.agent_type !== 'string' || !input.agent_type) return [];
    const type = input.agent_type;
    const code = type.startsWith('monitos-') ? type.slice(8) : '';
    const seat = Object.hasOwn(seats, code) ? seats[code] : null;
    agent = { id: `${mainId}-${hash(input.agent_id)}`, name: seat?.label ?? (code ? code.charAt(0).toUpperCase() + code.slice(1).replaceAll('-', ' ') : type).slice(0, 60), role: seat?.role ?? subagentRole(type), kind: 'claude-code', parentId: mainId };
  }
  const isSub = agent !== main;
  const event = (type, extra) => ({ agent, type, ts, ...extra });
  const tool = typeof input.tool_name === 'string' ? input.tool_name.slice(0, 60) : null;
  const toolInput = input.tool_input && typeof input.tool_input === 'object' ? input.tool_input : {};

  switch (input.hook_event_name) {
    case 'SessionStart':
      // Tras compactar el contexto la sesión sigue trabajando; no volvió a empezar.
      return [event(input.source === 'compact' ? 'thinking' : 'agent.online')];
    case 'UserPromptSubmit':
      return [event('task.start')];
    case 'PreToolUse':
      if (ASKS_PERSON.has(tool)) return [event('waiting', { tool, detail: tool === 'ExitPlanMode' ? 'Plan por aprobar' : 'Tiene una pregunta' })];
      if (tool === 'SendMessage') return [event('message', { tool, to: isSub && toolInput.to === 'main' ? mainId : null })];
      if (tool === 'SubagentHandback') return [event('message', { tool, to: mainId })];
      return [event('tool.start', { tool, ...describeTool(tool, toolInput) })];
    case 'PostToolUse':
      // Llega después de SubagentStop: haría volver a quien ya entregó su trabajo.
      if (tool === 'SubagentHandback') return [];
      return [event('tool.end', { tool })];
    case 'PostToolUseFailure':
      // Que falle una herramienta es parte normal del trabajo; "error" se reserva para StopFailure.
      return [event('tool.end', { tool, detail: 'La herramienta falló' })];
    case 'PermissionDenied':
      return [event('tool.end', { tool, detail: 'Permiso denegado' })];
    case 'PermissionRequest':
      if (ASKS_PERSON.has(tool)) return [];
      return [event('waiting', { tool, detail: 'Necesita permiso' })];
    case 'Notification':
      if (input.notification_type === 'permission_prompt') return [event('waiting', { detail: 'Necesita permiso' })];
      if (['elicitation_dialog', 'elicitation_url_dialog', 'agent_needs_input'].includes(input.notification_type)) {
        return [event('waiting', { detail: 'Necesita tu respuesta' })];
      }
      return [];
    case 'SubagentStart':
      if (!isSub) return [];
      return [event('task.start'), { agent: main, type: 'message', to: agent.id, detail: 'Delegó una tarea', ts }];
    case 'SubagentStop':
      return isSub ? [event('task.done'), event('agent.offline')] : [];
    case 'Stop':
      return [event('task.done')];
    case 'StopFailure':
      return [event('error', { detail: /^[a-z_]{1,40}$/.test(input.error) ? input.error : null })];
    case 'Interrupt':
      return [event('agent.online', { detail: 'Interrumpido' })];
    case 'SessionEnd':
      return [event('agent.offline')];
    default:
      return [];
  }
}

function readOptions(argv, env) {
  const options = { url: env.MONITOS_URL, token: env.MONITOS_TOKEN, role: env.MONITOS_ROLE, name: env.MONITOS_NAME };
  for (let i = 0; i < argv.length; i += 1) {
    const [, key, inline] = /^--(url|token|role|name|config)(?:=(.*))?$/s.exec(argv[i]) ?? [];
    if (key) options[key] = inline ?? argv[++i];
  }
  if (options.config) {
    const { url, token, seats, ...folder } = JSON.parse(readFileSync(options.config, 'utf8'));
    // Si coordina otra IA, esta sesión ocupa el primer puesto asignado a Claude Code.
    const own = seats.coordinacion?.ai === 'claude' ? seats.coordinacion : Object.values(seats).find((s) => s.ai === 'claude');
    return { url, token, seats, names: folder.names, role: own?.role ?? folder.role, name: own?.label ?? folder.name };
  }
  return { ...options, url: options.url || 'http://127.0.0.1:4321', role: options.role || undefined, name: options.name || undefined };
}

async function readStdin() {
  const chunks = [];
  let size = 0;
  for await (const chunk of process.stdin) {
    size += chunk.length;
    if (size > MAX_INPUT) return null;
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

function post(url, token, events) {
  return new Promise((resolve) => {
    const target = new URL('/api/ingest', url);
    const body = JSON.stringify(events);
    const req = (target.protocol === 'https:' ? https : http).request(target, {
      method: 'POST',
      signal: AbortSignal.timeout(REQUEST_MS),
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) },
    }, (res) => { res.resume(); resolve(); });
    req.on('error', resolve);
    req.end(body);
  });
}

async function main() {
  const quit = () => process.exit(0);
  process.on('uncaughtException', quit);
  process.on('unhandledRejection', quit);
  setTimeout(quit, TOTAL_MS);
  const ts = Date.now();
  try {
    const { url, token, role, name, names, seats } = readOptions(process.argv.slice(2), process.env);
    const events = token ? translate(await readStdin(), { role, name, names, seats, ts }) : [];
    if (events.length) await post(url, token, events);
  } catch { /* observar nunca debe estorbar a la sesión */ }
  quit();
}

const isMain = () => { try { return realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url)); } catch { return false; } };
if (isMain()) main();
