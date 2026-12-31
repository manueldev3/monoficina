// Sesiones de Claude Code que ya existen: las abiertas en este equipo, las cerradas y las de la nube.
// La lista sale de `claude agents --json`, la vía oficial; nunca se leen las conversaciones.
import { appendFileSync, existsSync, mkdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { basename, dirname, isAbsolute, join, resolve } from 'node:path';
import { sessionAgentId } from '../connectors/claude-code.mjs';
import { buildHooks, writeSettings } from '../connectors/claude-code-setup.mjs';
import { findBinary, run } from './tools.js';
import { cleanText, HttpError, parseIngest } from './validate.js';

const bad = (message) => new HttpError(400, 'invalid_request', message);
const conflict = (code, message) => new HttpError(409, code, message);
const NOW = {
  __proto__: null,
  busy: { type: 'thinking' },
  waiting: { type: 'waiting', detail: 'Necesita tu respuesta' },
};

/** null si Claude Code no está o es muy antiguo para listar sesiones. */
export async function listClaudeSessions() {
  const file = findBinary('claude');
  if (!file) return null;
  const { ok, stdout } = await run(file, ['agents', '--json']);
  if (!ok) return null;
  try { return JSON.parse(stdout); } catch { return null; }
}

export class Sessions {
  constructor({ setup, store, list = listClaudeSessions }) {
    Object.assign(this, { setup, store, listNow: list });
  }

  officeOf(folder) {
    try {
      const { officeId } = JSON.parse(readFileSync(join(folder, '.monitos', 'oficina.json'), 'utf8'));
      const { office } = this.store.get(officeId);
      return { id: office.id, name: office.name, removable: this.setup.links.some((l) => l.folder === folder && l.officeId === officeId) };
    } catch { return null; }
  }

  /** Sesiones abiertas, juntas por carpeta: los avisos de Claude Code se configuran por proyecto. */
  async list() {
    const raw = await this.listNow();
    if (!Array.isArray(raw)) return { available: false, folders: [] };
    const folders = new Map();
    for (const s of raw) {
      if (typeof s?.cwd !== 'string' || typeof s.sessionId !== 'string') continue;
      let folder;
      try { folder = realpathSync(s.cwd); } catch { continue; }
      if (!folders.has(folder)) folders.set(folder, { folder, name: basename(folder) || folder, office: this.officeOf(folder), sessions: [] });
      folders.get(folder).sessions.push({
        id: s.sessionId, name: cleanText(s.name, 80), startedAt: Number.isFinite(s.startedAt) ? s.startedAt : null,
        status: ['busy', 'waiting', 'idle'].includes(s.status) ? s.status : 'idle',
      });
    }
    return { available: true, folders: [...folders.values()] };
  }

  /** Sin `open` agrega las sesiones ya abiertas en esa carpeta; con él, además abre el selector de Claude Code. */
  async add({ officeId, folder: wanted, open } = {}, now) {
    const { token } = this.store.get(officeId);
    if (open !== undefined && open !== 'resume' && open !== 'teleport') throw bad('No conocemos esa acción.');
    const { folders } = await this.list();
    let folder;
    if (open) {
      if (!wanted) throw bad('Elige la carpeta del proyecto.');
      folder = this.setup.folderFor('', wanted);
    } else {
      // El navegador solo puede señalar una carpeta que Claude Code acaba de listar.
      folder = folders.find((f) => f.folder === wanted)?.folder;
      if (!folder) throw conflict('session_closed', 'Esa sesión ya no está abierta. Actualiza la lista.');
    }
    const claude = open && findBinary('claude');
    if (open && !claude) throw conflict('not_installed', 'No encontramos Claude Code en este equipo.');
    const exclude = await gitExclude(folder);
    if (open === 'teleport' && !exclude) throw bad('Las sesiones en la nube trabajan con un repositorio de Git. Elige la carpeta donde lo tienes clonado.');

    const current = this.officeOf(folder);
    if (current && current.id !== officeId) throw conflict('other_office', `Esa carpeta ya está conectada a la oficina "${current.name}".`);
    if (!current) this.connect({ folder, officeId, token, exclude, sessions: folders.find((f) => f.folder === folder)?.sessions ?? [], now });

    const opened = open ? await this.setup.openTerminal({ dir: join(this.setup.dataDir, 'abrir'), key: `${officeId}-${open}`, folder, file: claude, args: [`--${open}`] }) : null;
    return { folder, opened };
  }

  connect({ folder, officeId, token, exclude, sessions, now }) {
    const dir = join(folder, '.monitos');
    const file = join(dir, 'oficina.json');
    const name = (basename(folder) || 'Claude Code').slice(0, 50);
    const names = Object.fromEntries(sessions.map((s, i) => [sessionAgentId(s.id), i ? `${name} ${i + 1}` : name]));
    try {
      if (exclude) keepOutOfGit(exclude);
      writeSettings(folder, buildHooks({ config: file }));
      mkdirSync(dir, { recursive: true });
      writeFileSync(join(dir, '.gitignore'), '*\n');
      writeFileSync(file, `${JSON.stringify({ officeId, url: this.setup.url(), token, name, role: 'developer', names, seats: {} }, null, 2)}\n`, { mode: 0o600 });
    } catch (err) {
      throw conflict('setup_failed', `No pudimos conectar esa carpeta: ${err.message}`);
    }
    this.setup.links = [...this.setup.links.filter((l) => l.folder !== folder), { folder, officeId }];
    this.setup.saveLinks();
    // Aparecen ya, sin esperar a que hagan algo. Desde aquí mandan sus propios avisos.
    const events = sessions.map((s) => ({
      agent: { id: sessionAgentId(s.id), name: names[sessionAgentId(s.id)], role: 'developer', kind: 'claude-code' }, type: 'agent.online', ...NOW[s.status], ts: now,
    }));
    if (events.length) this.store.ingest(officeId, parseIngest(events.slice(0, 100), now), now);
  }

  /** Quita solo lo que agregó `connect`. Las oficinas del instalador no se tocan. */
  async remove({ officeId, folder } = {}, now) {
    const { agents } = this.store.get(officeId);
    if (!this.setup.links.some((l) => l.folder === folder && l.officeId === officeId)) throw new HttpError(404, 'not_found', 'Esa carpeta no está en esta oficina.');
    const file = join(folder, '.monitos', 'oficina.json');
    if (existsSync(folder)) {
      try {
        writeSettings(folder, {});
        if (this.officeOf(folder)?.id === officeId) rmSync(file, { force: true });
      } catch (err) { throw conflict('setup_failed', `No pudimos desconectar esa carpeta: ${err.message}`); }
    }
    this.setup.links = this.setup.links.filter((l) => l.folder !== folder);
    this.setup.saveLinks();
    const here = (await this.list()).folders.find((f) => f.folder === folder)?.sessions ?? [];
    const gone = here.map((s) => sessionAgentId(s.id)).filter((id) => agents.has(id));
    if (gone.length) this.store.ingest(officeId, parseIngest(gone.map((id) => ({ agent: { id }, type: 'agent.offline', ts: now })), now), now);
    return { folder };
  }
}

async function gitExclude(folder) {
  const git = findBinary('git');
  if (!git) return null;
  const { ok, stdout } = await run(git, ['-C', folder, 'rev-parse', '--git-path', 'info/exclude']);
  const path = stdout.trim();
  return ok && path ? (isAbsolute(path) ? path : resolve(folder, path)) : null;
}

/** Los avisos son solo de este equipo: no deben subirse ni contar como cambios pendientes. */
function keepOutOfGit(file) {
  const text = existsSync(file) ? readFileSync(file, 'utf8') : '';
  const missing = ['.claude/settings.local.json', '.claude/settings.local.json.monitos-*.bak'].filter((l) => !text.split(/\r?\n/).includes(l));
  if (!missing.length) return;
  mkdirSync(dirname(file), { recursive: true });
  appendFileSync(file, `${text && !text.endsWith('\n') ? '\n' : ''}${missing.join('\n')}\n`);
}
