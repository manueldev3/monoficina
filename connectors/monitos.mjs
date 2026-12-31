// SDK de Monoficina para Node (18+), sin dependencias.
//
//   import { connect } from './monitos.mjs';
//   const agent = connect({ token: 'mon_...', id: 'investigador', name: 'Investigador', role: 'researcher' });
//   agent.taskStart();
//   agent.toolStart('buscador', { activity: 'researching' });
//   agent.toolEnd('buscador', { tokens: { input: 1200, output: 300 } });
//   agent.done();
//
// No bloquea ni lanza errores: si Monoficina está cerrada, tu programa sigue igual.
// Manda solo metadatos: nunca pongas prompts, respuestas ni secretos en `detail`.

const MAX_QUEUE = 500;
const MAX_BATCH = 50;
const MAX_ATTEMPTS = 4;
const TIMEOUT_MS = 2000;

const env = globalThis.process?.env ?? {};
const text = (value, max) => (value == null ? undefined : String(value).slice(0, max));

// Un solo oyente para todos los agentes: Node advierte si hay más de diez.
const exitTasks = new Set();
function offlineOnExit(task) {
  if (exitTasks.size === 0) globalThis.process?.on?.('beforeExit', () => { for (const run of exitTasks) run(); });
  exitTasks.add(task);
}

class Agent {
  #queue = [];
  #sending = null;
  #retry = null;
  #info;
  #url;
  #token;
  #online = false;
  /** Último problema de envío, para diagnosticar; null si todo va bien. */
  lastError = null;

  constructor({ url, token, id, name, role, model, kind = 'node', parentId, autoOffline = true } = {}) {
    this.#url = `${String(url || env.MONITOS_URL || 'http://127.0.0.1:4321').replace(/\/+$/, '')}/api/ingest`;
    this.#token = token || env.MONITOS_TOKEN;
    this.#info = {
      id: text(id || name || 'agente-node', 128), name: text(name, 60), role: text(role, 40),
      kind: text(kind, 40), model: text(model, 80), parentId: text(parentId, 128),
    };
    if (!this.#token) this.lastError = new Error('Falta el token de la oficina (token o MONITOS_TOKEN).');
    // beforeExit no ocurre con process.exit(); en ese caso llama antes a `await agent.flush()`.
    if (autoOffline) offlineOnExit(() => { if (this.#online) this.offline(); });
    this.#push('agent.online');
  }

  get id() { return this.#info.id; }

  taskStart(options) { this.#push('task.start', options); }
  thinking(options) { this.#push('thinking', options); }
  /** activity: coding | reading | researching | terminal | testing | writing | designing | planning */
  toolStart(tool, options) { this.#push('tool.start', { ...options, tool }); }
  toolEnd(tool, options) { this.#push('tool.end', { ...options, tool }); }
  /** to: id del agente con quien habla */
  message(to, options) { this.#push('message', { ...options, to }); }
  /** Necesita a una persona */
  waiting(detail, options) { this.#push('waiting', { ...options, detail }); }
  error(detail, options) { this.#push('error', { ...options, detail }); }
  done(options) { this.#push('task.done', options); }
  offline() { this.#push('agent.offline'); }

  /** Espera a que salga lo pendiente (o a que se agote el tiempo). Nunca rechaza. */
  async flush(timeoutMs = TIMEOUT_MS) {
    const limit = Date.now() + timeoutMs;
    while (this.#queue.length || this.#sending) {
      const left = limit - Date.now();
      if (left <= 0) return;
      if (!this.#sending) { clearTimeout(this.#retry); this.#retry = null; this.#send(); }
      let timer;
      await Promise.race([this.#sending, new Promise((r) => { timer = setTimeout(r, left); })]);
      clearTimeout(timer);
      if (this.lastError && this.#queue.length) await new Promise((r) => { setTimeout(r, 50); });
    }
  }

  #push(type, options) {
    try {
      if (!this.#token) return;
      const { activity, tool, detail, to, tokens } = options ?? {};
      this.#queue.push({
        body: {
          agent: this.#info, type, activity, tool: text(tool, 60), detail: text(detail, 120), to: text(to, 128),
          tokens: tokens ? { input: Number(tokens.input) || 0, output: Number(tokens.output) || 0 } : undefined,
          ts: Date.now(),
        },
        attempts: 0,
      });
      this.#online = type !== 'agent.offline';
      if (this.#queue.length > MAX_QUEUE) this.#queue.shift();
      // El microtask agrupa en un solo envío lo que se emite de corrido.
      if (!this.#sending && !this.#retry) queueMicrotask(() => { if (!this.#sending && !this.#retry) this.#send(); });
    } catch (err) { this.lastError = err; }
  }

  #send() {
    const batch = this.#queue.splice(0, MAX_BATCH);
    if (batch.length === 0) return;
    this.#sending = this.#post(batch).then((failed) => {
      this.#sending = null;
      if (failed) {
        for (const item of batch) item.attempts += 1;
        this.#queue.unshift(...batch.filter((item) => item.attempts < MAX_ATTEMPTS));
        if (this.#queue.length) {
          this.#retry = setTimeout(() => { this.#retry = null; this.#send(); }, 500 * 2 ** batch[0].attempts);
          this.#retry.unref?.();
        }
      } else if (this.#queue.length) this.#send();
    });
  }

  /** Devuelve true si conviene reintentar. */
  async #post(batch) {
    try {
      const res = await fetch(this.#url, {
        method: 'POST',
        headers: { Authorization: `Bearer ${this.#token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(batch.map((item) => item.body)),
        redirect: 'error', // el token no debe viajar a otro sitio
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      await res.arrayBuffer();
      this.lastError = res.ok ? null : new Error(`Monoficina respondió ${res.status}`);
      return res.status === 429 || res.status >= 500;
    } catch (err) {
      this.lastError = err;
      return true;
    }
  }
}

/** Conecta un agente. Usa MONITOS_URL y MONITOS_TOKEN si no pasas url o token. */
export function connect(options) {
  return new Agent(options ?? {});
}
