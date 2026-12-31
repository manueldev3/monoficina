// Oficinas en memoria con copia en disco: un JSON por oficina, escritura atómica.
import { createHash, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { closeSync, fsyncSync, mkdirSync, openSync, readdirSync, readFileSync, renameSync, rmSync, writeSync } from 'node:fs';
import { join } from 'node:path';
import { applyEvent, isActive, newAgent, publicAgent, tick } from './state.js';
import { HttpError } from './validate.js';

export const MAX_EVENTS = 200;
export const MAX_AGENTS = 200;
export const MAX_OFFICES = 100;
const SAVE_DELAY_MS = 250;
// Subagentes y sesiones de Claude Code son efímeros: sin esta limpieza la oficina se llenaría de ausentes.
const SUBAGENT_TTL_MS = 60 * 60_000;
const SESSION_TTL_MS = 24 * 60 * 60_000;

const digest = (text) => createHash('sha256').update(text).digest();
const newToken = () => `mon_${randomBytes(24).toString('base64url')}`;

export class Store {
  /** notify(officeId, eventName, data) recibe cada cambio visible. */
  constructor(dataDir, notify = () => {}) {
    this.dir = join(dataDir, 'offices');
    this.notify = notify;
    this.offices = new Map();
    this.dirty = new Set();
    this.timer = null;
    mkdirSync(this.dir, { recursive: true, mode: 0o700 });
    this.#load();
  }

  #load() {
    for (const file of readdirSync(this.dir)) {
      const path = join(this.dir, file);
      if (file.endsWith('.tmp')) { rmSync(path, { force: true }); continue; }
      if (!file.endsWith('.json')) continue;
      try {
        const { office, token, agents, events } = JSON.parse(readFileSync(path, 'utf8'));
        if (`${office.id}.json` !== file || typeof token !== 'string') throw new Error('contenido inesperado');
        this.offices.set(office.id, {
          office, token, tokenDigest: digest(token),
          agents: new Map(agents.map((a) => [a.id, a])),
          events: events.slice(-MAX_EVENTS),
        });
      } catch (err) {
        console.error(`No se pudo leer ${path} (${err.message}). Se aparta como .corrupt.`);
        renameSync(path, `${path}.corrupt`);
      }
    }
  }

  #save(id) {
    const rec = this.offices.get(id);
    this.dirty.delete(id);
    if (!rec) return;
    const path = join(this.dir, `${id}.json`);
    const tmp = `${path}.tmp`;
    const fd = openSync(tmp, 'w', 0o600);
    try {
      writeSync(fd, JSON.stringify({ office: rec.office, token: rec.token, agents: [...rec.agents.values()], events: rec.events }));
      fsyncSync(fd);
    } finally {
      closeSync(fd);
    }
    renameSync(tmp, path);
  }

  #touch(id) {
    this.dirty.add(id);
    this.timer ??= setTimeout(() => this.flush(), SAVE_DELAY_MS);
  }

  flush() {
    clearTimeout(this.timer);
    this.timer = null;
    for (const id of [...this.dirty]) {
      try { this.#save(id); } catch (err) { console.error(`No se pudo guardar la oficina ${id}: ${err.message}`); }
    }
  }

  get(id) {
    const rec = this.offices.get(id);
    if (!rec) throw new HttpError(404, 'not_found', 'Esa oficina no existe.');
    return rec;
  }

  list() {
    return [...this.offices.values()]
      .sort((a, b) => a.office.createdAt - b.office.createdAt)
      .map(({ office, agents }) => ({
        ...office,
        agentCount: agents.size,
        activeCount: [...agents.values()].filter(isActive).length,
      }));
  }

  snapshot(id) {
    const { office, agents, events } = this.get(id);
    return { office, agents: [...agents.values()].map(publicAgent), events };
  }

  create({ name, templateId, seats }, now) {
    if (this.offices.size >= MAX_OFFICES) throw new HttpError(409, 'too_many_offices', `Máximo ${MAX_OFFICES} oficinas. Borra alguna primero.`);
    const office = { id: randomUUID(), name, templateId, seats, createdAt: now };
    const token = newToken();
    this.offices.set(office.id, { office, token, tokenDigest: digest(token), agents: new Map(), events: [] });
    this.#save(office.id);
    return { office, token };
  }

  update(id, changes) {
    const rec = this.get(id);
    rec.office = { ...rec.office, ...changes };
    this.#save(id);
    this.notify(id, 'office', rec.office);
    return rec.office;
  }

  remove(id) {
    this.get(id);
    rmSync(join(this.dir, `${id}.json`), { force: true });
    this.offices.delete(id);
    this.dirty.delete(id);
  }

  rotateToken(id) {
    const rec = this.get(id);
    rec.token = newToken();
    rec.tokenDigest = digest(rec.token);
    this.#save(id);
    return rec.token;
  }

  /** Compara con todas las oficinas, siempre, en tiempo constante. */
  findByToken(token) {
    const given = digest(token);
    let found = null;
    for (const [id, rec] of this.offices) if (timingSafeEqual(given, rec.tokenDigest)) found = id;
    return found;
  }

  ingest(id, events, now) {
    const rec = this.get(id);
    for (const event of events) {
      const known = rec.agents.get(event.agent.id);
      let agent = known;
      if (!agent) {
        this.#makeRoom(id, rec);
        agent = newAgent(event.agent, now);
      }
      agent = applyEvent(agent, event, now);
      rec.agents.set(agent.id, agent);
      this.notify(id, 'agent', publicAgent(agent));
      if (!known && event.type !== 'agent.online') this.#log(id, rec, agent.id, { type: 'agent.online', ts: event.ts });
      this.#log(id, rec, agent.id, event);
    }
    this.#touch(id);
  }

  #log(officeId, rec, agentId, { type, activity = null, tool = null, detail = null, to = null, ts }) {
    const entry = { id: randomUUID(), officeId, agentId, type, activity, tool, detail, to, ts };
    rec.events.push(entry);
    if (rec.events.length > MAX_EVENTS) rec.events.splice(0, rec.events.length - MAX_EVENTS);
    this.notify(officeId, 'event', entry);
  }

  #makeRoom(id, rec) {
    if (rec.agents.size < MAX_AGENTS) return;
    const all = [...rec.agents.values()];
    const offline = all.filter((a) => a.state === 'offline');
    const oldest = (offline.length ? offline : all).reduce((a, b) => (a.lastSeenAt <= b.lastSeenAt ? a : b));
    this.#drop(id, rec, oldest.id);
  }

  #drop(id, rec, agentId) {
    rec.agents.delete(agentId);
    this.#touch(id);
    this.notify(id, 'agent.removed', { id: agentId });
  }

  removeAgent(id, agentId) {
    const rec = this.get(id);
    if (!rec.agents.has(agentId)) throw new HttpError(404, 'not_found', 'Ese agente no está en la oficina.');
    this.#drop(id, rec, agentId);
  }

  sweep(now) {
    for (const [id, rec] of this.offices) {
      for (const agent of [...rec.agents.values()]) {
        const next = tick(agent, now);
        if (next !== agent) {
          rec.agents.set(agent.id, next);
          this.#touch(id);
          this.notify(id, 'agent', publicAgent(next));
        }
        const ttl = next.parentId ? SUBAGENT_TTL_MS : next.kind === 'claude-code' ? SESSION_TTL_MS : Infinity;
        if (next.state === 'offline' && now - next.lastSeenAt > ttl) this.#drop(id, rec, agent.id);
      }
    }
  }
}
