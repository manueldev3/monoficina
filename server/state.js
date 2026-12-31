// Lógica de estados de un agente: funciones puras, sin reloj ni E/S propios.

export const ROLES = new Set(['planner', 'developer', 'frontend', 'backend', 'designer', 'researcher', 'writer',
  'marketing', 'seo', 'legal', 'data', 'qa', 'reviewer', 'devops', 'security', 'support', 'generalist']);

export const ACTIVITIES = new Set(['coding', 'reading', 'researching', 'terminal', 'testing', 'writing', 'designing', 'planning']);

export const STATE_BY_EVENT = Object.freeze({
  __proto__: null,
  'agent.online': 'idle',
  'agent.offline': 'offline',
  'task.start': 'thinking',
  thinking: 'thinking',
  'tool.start': 'working',
  'tool.end': 'thinking',
  message: 'talking',
  waiting: 'waiting',
  error: 'error',
  'task.done': 'idle',
});

export const OFFLINE_AFTER_MS = 10 * 60_000;
// Una herramienta larga (compilar, probar) calla mientras corre, y quien espera
// a una persona no debe desaparecer de la oficina antes de que lo atiendan.
const SILENCE_LIMIT_MS = { __proto__: null, working: 30 * 60_000, waiting: 12 * 3_600_000 };
export const TALKING_MS = 8_000;
// Los hooks salen en procesos paralelos y pueden llegar desordenados por poco.
// Un desfase mayor se atribuye a un reloj distinto y no se considera atraso.
export const REORDER_WINDOW_MS = 60_000;

const ACTIVE = new Set(['thinking', 'working', 'talking', 'waiting', 'error']);
export const isActive = (agent) => ACTIVE.has(agent.state);

export function newAgent(info, now) {
  return {
    id: info.id,
    name: info.name ?? info.id.slice(0, 60),
    role: info.role ?? 'generalist',
    kind: info.kind ?? 'http',
    model: info.model ?? null,
    parentId: info.parentId ?? null,
    state: 'idle',
    activity: null,
    detail: null,
    tool: null,
    talkingTo: null,
    tokens: { input: 0, output: 0 },
    tasksDone: 0,
    errors: 0,
    connectedAt: now,
    lastSeenAt: now,
    stateSince: now,
    lastEventTs: 0, // interno: no sale por el API
  };
}

export function publicAgent({ lastEventTs, ...agent }) {
  return agent;
}

/** Aplica un evento ya validado y devuelve un agente nuevo. */
export function applyEvent(agent, event, now) {
  const next = { ...agent, tokens: { ...agent.tokens }, lastSeenAt: now };
  for (const key of ['name', 'role', 'kind', 'model', 'parentId']) {
    if (event.agent[key] != null) next[key] = event.agent[key];
  }
  if (event.tokens) {
    next.tokens.input += event.tokens.input;
    next.tokens.output += event.tokens.output;
  }
  if (event.type === 'task.done') next.tasksDone += 1;
  if (event.type === 'error') next.errors += 1;

  // Un evento atrasado cuenta para los totales, pero no cambia lo que se ve ahora.
  const lag = agent.lastEventTs - event.ts;
  if (lag > 0 && lag < REORDER_WINDOW_MS) return next;
  next.lastEventTs = event.ts;

  const state = STATE_BY_EVENT[event.type];
  if (state !== agent.state || state === 'talking') next.stateSince = now;
  next.state = state;
  next.activity = state === 'working' || state === 'thinking' ? event.activity : null;
  if (event.type === 'tool.end') next.activity = null;
  next.tool = state === 'working' ? event.tool : null;
  next.detail = event.detail;
  next.talkingTo = state === 'talking' ? event.to : null;
  return next;
}

/** Cambios por el paso del tiempo. Devuelve el mismo objeto si nada cambió. */
export function tick(agent, now) {
  if (agent.state === 'offline') return agent;
  const rest = { activity: null, tool: null, detail: null, talkingTo: null, stateSince: now };
  if (now - agent.lastSeenAt >= (SILENCE_LIMIT_MS[agent.state] ?? OFFLINE_AFTER_MS)) return { ...agent, ...rest, state: 'offline' };
  if (agent.state === 'talking' && now - agent.stateSince >= TALKING_MS) return { ...agent, ...rest, state: 'thinking' };
  return agent;
}
