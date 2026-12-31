#!/usr/bin/env node
// Prepara los hooks de Claude Code para un proyecto.
//   node claude-code-setup.mjs --token mon_...                       imprime el bloque para pegar
//   node claude-code-setup.mjs --token mon_... --write "/mi proyecto"  lo fusiona en su .claude/settings.local.json
// Nunca toca la configuración global (~/.claude).
import { copyFileSync, existsSync, mkdirSync, readFileSync, realpathSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { delimiter, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const CONNECTOR = join(dirname(fileURLToPath(import.meta.url)), 'claude-code.mjs');
const HELP = `Conecta un proyecto de Claude Code con Monoficina.

  node claude-code-setup.mjs --token <token> [--url http://127.0.0.1:4321] [--role developer] [--name "Claude Code"]

Sin --write imprime el bloque para pegar en .claude/settings.local.json de tu proyecto.

  --write <carpeta>    lo agrega ahí, conserva lo que ya tengas y guarda un respaldo
  --with-interrupt     incluye el evento Interrupt (Claude Code 2.1.335 o posterior)

Requiere Claude Code 2.1.139 o posterior.`;

const TOOL_EVENTS = ['PreToolUse', 'PostToolUse', 'PostToolUseFailure', 'PermissionRequest', 'PermissionDenied'];
const TURN_EVENTS = ['SessionStart', 'UserPromptSubmit', 'SubagentStart', 'SubagentStop', 'StopFailure'];
// Con async, Claude Code podría cerrar antes de que salga la señal. Tardan como máximo 1.2 s.
const FINAL_EVENTS = ['Stop', 'SessionEnd'];
const NOTIFICATIONS = 'permission_prompt|elicitation_dialog|elicitation_url_dialog|agent_needs_input';

/** Ruta absoluta de node; prefiere el enlace del PATH, que sobrevive a las actualizaciones. */
export function nodePath() {
  for (const dir of (process.env.PATH ?? '').split(delimiter)) {
    const candidate = join(dir, process.platform === 'win32' ? 'node.exe' : 'node');
    try { if (dir.startsWith('/') && realpathSync(candidate) === realpathSync(process.execPath)) return candidate; } catch { /* no está aquí */ }
  }
  return process.execPath;
}

/** Con `config` los datos viven en .monitos/oficina.json y el token no queda en la configuración de Claude. */
export function buildHooks({ url, token, role, name, config, withInterrupt = false }) {
  // Forma exec (command + args): sin shell, así que espacios y comillas viajan tal cual.
  const args = config ? [CONNECTOR, '--config', config] : [CONNECTOR, '--url', url, '--token', token, '--role', role, '--name', name];
  const handler = (async) => ({ type: 'command', command: nodePath(), args, timeout: 5, ...(async && { async: true }) });
  const hooks = {};
  for (const event of TURN_EVENTS) hooks[event] = [{ hooks: [handler(true)] }];
  for (const event of TOOL_EVENTS) hooks[event] = [{ matcher: '*', hooks: [handler(true)] }];
  hooks.Notification = [{ matcher: NOTIFICATIONS, hooks: [handler(true)] }];
  for (const event of [...FINAL_EVENTS, ...(withInterrupt ? ['Interrupt'] : [])]) hooks[event] = [{ hooks: [handler(false)] }];
  return hooks;
}

const isOurs = (hook) => [hook?.command, ...(Array.isArray(hook?.args) ? hook.args : [])]
  .some((part) => typeof part === 'string' && /connectors[\\/]claude-code\.mjs/.test(part));

/** Quita la instalación anterior de Monoficina y agrega la nueva; lo demás queda intacto. */
export function mergeSettings(settings, hooks) {
  const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
  if (!isObject(settings)) throw new Error('el archivo no contiene un objeto JSON');
  if (settings.hooks !== undefined && !isObject(settings.hooks)) throw new Error('"hooks" no es un objeto');
  const merged = {};
  for (const [event, groups] of Object.entries(settings.hooks ?? {})) {
    if (!Array.isArray(groups)) { merged[event] = groups; continue; }
    const kept = groups.flatMap((group) => {
      if (!Array.isArray(group?.hooks) || !group.hooks.some(isOurs)) return [group];
      const others = group.hooks.filter((h) => !isOurs(h));
      return others.length ? [{ ...group, hooks: others }] : [];
    });
    if (kept.length || groups.length === 0) merged[event] = kept;
  }
  for (const [event, groups] of Object.entries(hooks)) {
    if (merged[event] !== undefined && !Array.isArray(merged[event])) throw new Error(`"hooks.${event}" no es un arreglo`);
    merged[event] = [...(merged[event] ?? []), ...groups];
  }
  return { ...settings, hooks: merged };
}

function sameFile(a, b) {
  try {
    const [x, y] = [statSync(a), statSync(b)];
    return x.ino === y.ino && x.dev === y.dev;
  } catch { return resolve(a) === resolve(b); }
}

export function writeSettings(projectDir, hooks) {
  const project = resolve(projectDir);
  if (!existsSync(project) || !statSync(project).isDirectory()) throw new Error(`No existe la carpeta ${project}`);
  const dir = join(project, '.claude');
  let file = join(dir, 'settings.local.json');
  if (existsSync(file)) file = realpathSync(file); // si es un enlace, se escribe en su destino y no se rompe
  const globals = [join(homedir(), '.claude'), process.env.CLAUDE_CONFIG_DIR].filter(Boolean);
  if (globals.some((g) => sameFile(dir, g) || sameFile(project, g) || sameFile(dirname(file), g))) {
    throw new Error('Esa es tu configuración global de Claude Code. Indica la carpeta de un proyecto.');
  }

  const before = existsSync(file) ? readFileSync(file, 'utf8') : null;
  let merged;
  try {
    merged = mergeSettings(before?.trim() ? JSON.parse(before.replace(/^\ufeff/, '')) : {}, hooks);
  } catch (err) {
    throw new Error(`No se modificó ${file}: ${err.message}`);
  }
  const after = `${JSON.stringify(merged, null, 2)}\n`;
  if (before !== null && before === after) return { file, changed: false, backup: null };

  mkdirSync(dir, { recursive: true });
  let backup = null;
  if (before !== null) {
    backup = `${file}.monitos-${new Date().toISOString().replace(/[:.]/g, '-')}.bak`;
    copyFileSync(file, backup);
  }
  const tmp = `${file}.monitos.tmp`;
  writeFileSync(tmp, after, { mode: before === null ? 0o600 : statSync(file).mode & 0o777 });
  renameSync(tmp, file);
  return { file, changed: true, backup };
}

function main() {
  const { values } = parseArgs({
    options: {
      url: { type: 'string', default: process.env.MONITOS_URL || 'http://127.0.0.1:4321' },
      token: { type: 'string', default: process.env.MONITOS_TOKEN || '' },
      role: { type: 'string', default: process.env.MONITOS_ROLE || 'developer' },
      name: { type: 'string', default: process.env.MONITOS_NAME || 'Claude Code' },
      write: { type: 'string' },
      'with-interrupt': { type: 'boolean', default: false },
      help: { type: 'boolean', short: 'h', default: false },
    },
  });
  if (values.help) { console.log(HELP); return; }
  if (!values.token) throw new Error('Falta --token. Cópialo desde tu oficina en Monoficina.');
  if (!/^https?:$/.test(URL.parse(values.url)?.protocol ?? '')) throw new Error(`--url no es una dirección http(s) válida: ${values.url}`);

  const hooks = buildHooks({ ...values, withInterrupt: values['with-interrupt'] });
  if (values.write === undefined) {
    console.log(JSON.stringify({ hooks }, null, 2));
    console.error('\nPégalo en .claude/settings.local.json de tu proyecto. Si ya tienes "hooks", usa --write <carpeta> para fusionarlos.');
    return;
  }
  const { file, changed, backup } = writeSettings(values.write, hooks);
  console.log(changed ? `Listo: ${file}` : `Ya estaba conectado, sin cambios: ${file}`);
  if (backup) console.log(`Respaldo: ${backup}`);
  if (changed) console.log('El archivo contiene el token de tu oficina: no lo subas a git (ni su respaldo).\nLas sesiones abiertas en ese proyecto llegarán con su siguiente acción.');
}

if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) {
  try { main(); } catch (err) {
    console.error(err.message);
    process.exitCode = 1;
  }
}
