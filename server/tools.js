// IAs que Monoficina sabe reconocer y abrir. Lista cerrada: el navegador solo manda el id,
// nunca un comando. `start` recibe la frase inicial solo donde está documentado o es estable;
// en las demás la persona la pega.
import { execFile, spawn } from 'node:child_process';
import { accessSync, constants, mkdirSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { delimiter, join } from 'node:path';

export const AIS = [
  { id: 'claude', name: 'Claude Code', bin: 'claude', agentKindId: 'claude-code', native: true, status: ['auth', 'status'], login: ['auth', 'login'], start: (p) => [p], url: 'https://code.claude.com/docs/en/quickstart' },
  { id: 'codex', name: 'Codex CLI', bin: 'codex', agentKindId: 'codex-cli', status: ['login', 'status'], login: ['login'], start: (p) => [p], url: 'https://github.com/openai/codex' },
  { id: 'antigravity', name: 'Antigravity CLI', bin: 'agy', agentKindId: 'antigravity-cli', status: ['login', '--status'], login: ['login'], start: (p) => ['-i', p], url: 'https://antigravity.google/docs/cli-overview' },
  { id: 'grok', name: 'Grok Build', bin: 'grok', agentKindId: 'grok-build', login: ['login'], url: 'https://docs.grok.com/build/overview' },
  { id: 'opencode', name: 'OpenCode', bin: 'opencode', agentKindId: 'opencode', url: 'https://opencode.ai/docs/' },
  { id: 'qwen', name: 'Qwen Code', bin: 'qwen', agentKindId: 'qwen-code', url: 'https://github.com/QwenLM/qwen-code' },
  { id: 'gemini', name: 'Gemini CLI', bin: 'gemini', agentKindId: 'gemini-cli', url: 'https://github.com/google-gemini/gemini-cli' },
];
export const OTHER = { id: 'otra', name: 'Otra IA', agentKindId: null };
export const aiById = (id) => (id === OTHER.id ? OTHER : AIS.find((a) => a.id === id));

const WIN = process.platform === 'win32';

function searchDirs(env) {
  const home = homedir();
  const usual = WIN
    ? [env.APPDATA && join(env.APPDATA, 'npm'), join(home, '.local', 'bin')]
    : [join(home, '.local/bin'), '/opt/homebrew/bin', '/usr/local/bin', join(home, '.npm-global/bin'), join(home, '.opencode/bin'), join(home, '.bun/bin'), join(home, '.grok/bin')];
  return [...new Set([...(env.PATH ?? env.Path ?? '').split(delimiter), ...usual].filter(Boolean))];
}

export function findBinary(name, env = process.env) {
  for (const dir of searchDirs(env)) {
    for (const ext of WIN ? ['.exe', '.cmd', '.bat'] : ['']) {
      const file = join(dir, name + ext);
      try {
        if (!statSync(file).isFile()) continue;
        accessSync(file, constants.X_OK);
        return file;
      } catch { /* sigue buscando */ }
    }
  }
  return null;
}

export function run(file, args, { timeout = 8000 } = {}) {
  return new Promise((resolve) => {
    const script = WIN && /\.(cmd|bat)$/i.test(file);
    const [cmd, argv] = script ? [process.env.ComSpec || 'cmd.exe', ['/d', '/c', file, ...args]] : [file, args];
    const child = execFile(cmd, argv, { timeout, windowsHide: true, maxBuffer: 1024 * 1024 }, (err, stdout) => resolve({ ok: !err, stdout: String(stdout ?? '') }));
    child.stdin?.end();
  });
}

/** true, false o null si no se puede saber. Nunca devuelve datos de la cuenta. */
async function signedIn(ai, file) {
  if (!ai.status) return null;
  const { ok, stdout } = await run(file, ai.status);
  if (ai.id === 'claude') {
    try { return JSON.parse(stdout).loggedIn === true; } catch { return null; }
  }
  return ok;
}

export function detectAis() {
  return Promise.all(AIS.map(async (ai) => {
    const file = findBinary(ai.bin);
    return {
      id: ai.id, name: ai.name, agentKindId: ai.agentKindId, native: !!ai.native, url: ai.url,
      installed: !!file, signedIn: file ? await signedIn(ai, file) : null, canLogin: !!ai.login, startsAlone: !!ai.start,
    };
  }));
}

const sh = (text) => `'${String(text).replaceAll("'", `'\\''`)}'`;
const bat = (text) => `"${String(text).replaceAll('%', '%%').replaceAll('"', '')}"`;

/** Guion que abre la carpeta y la IA en una terminal visible. */
export function terminalScript({ folder, file, args, windows = WIN }) {
  if (windows) {
    return ['@echo off', 'chcp 65001 >nul', `cd /d ${bat(folder)} || (pause & exit /b 1)`, `call ${[file, ...args].map(bat).join(' ')}`, 'pause', ''].join('\r\n');
  }
  return ['#!/bin/bash', `cd ${sh(folder)} || exit 1`, 'clear', [file, ...args].map(sh).join(' '), 'echo', 'echo "Ya puedes cerrar esta ventana."', ''].join('\n');
}

const LINUX_TERMINALS = [['x-terminal-emulator', '-e'], ['gnome-terminal', '--'], ['konsole', '-e'], ['xfce4-terminal', '-x'], ['xterm', '-e']];

/** Abre una terminal del sistema con ese guion. */
export function openTerminal({ dir, key, folder, file, args }) {
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const script = join(dir, `${key}${WIN ? '.cmd' : '.command'}`);
  writeFileSync(script, terminalScript({ folder, file, args }), { mode: 0o700 });
  let command;
  if (process.platform === 'darwin') command = ['/usr/bin/open', script];
  else if (WIN) command = ['explorer.exe', script];
  else {
    const found = LINUX_TERMINALS.find(([bin]) => findBinary(bin));
    if (!found) return Promise.resolve(false);
    command = [...found, '/bin/bash', script];
  }
  return new Promise((resolve) => {
    const child = spawn(command[0], command.slice(1), { detached: true, stdio: 'ignore' });
    child.once('error', () => resolve(false));
    child.once('spawn', () => { child.unref(); resolve(true); });
  });
}

/** Selector de carpetas del sistema. Devuelve la ruta, o null si se cancela. */
export async function pickFolder() {
  const title = 'Elige la carpeta de tu proyecto';
  let result;
  if (process.platform === 'darwin') {
    result = await run('/usr/bin/osascript', ['-e', 'activate', '-e', `POSIX path of (choose folder with prompt "${title}")`], { timeout: 180_000 });
  } else if (WIN) {
    const ps = `[Console]::OutputEncoding=[Text.Encoding]::UTF8; Add-Type -AssemblyName System.Windows.Forms; $d=New-Object System.Windows.Forms.FolderBrowserDialog; $d.Description='${title}'; $o=New-Object System.Windows.Forms.Form -Property @{TopMost=$true}; if($d.ShowDialog($o) -eq 'OK'){$d.SelectedPath}`;
    result = await run('powershell.exe', ['-NoProfile', '-STA', '-Command', ps], { timeout: 180_000 });
  } else {
    const zenity = findBinary('zenity');
    if (!zenity) return undefined;
    result = await run(zenity, ['--file-selection', '--directory', `--title=${title}`], { timeout: 180_000 });
  }
  return result.stdout.replace(/\r?\n$/, '') || null;
}
