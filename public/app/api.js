// Cliente HTTP y flujo en vivo (SSE) según docs/CONTRATO.md.

export class ApiError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

async function request(method, path, body, headers) {
  let res;
  try {
    res = await fetch(path, {
      method,
      headers: body ? { 'Content-Type': 'application/json', ...headers } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError(0, 'No hay respuesta del servidor de Monoficina. Revisa que su ventana siga abierta.');
  }
  if (res.status === 204) return null;
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new ApiError(res.status, data?.error?.message || `El servidor respondió con el código ${res.status}.`);
  return data;
}

const officePath = (id) => `/api/offices/${encodeURIComponent(id)}`;

export const api = {
  health: () => request('GET', '/api/health'),
  offices: async () => (await request('GET', '/api/offices')).offices,
  office: (id) => request('GET', officePath(id)),
  createOffice: (body) => request('POST', '/api/offices', body),
  updateOffice: (id, body) => request('PATCH', officePath(id), body),
  deleteOffice: (id) => request('DELETE', officePath(id)),
  rotateToken: async (id) => (await request('POST', `${officePath(id)}/token`)).token,
  removeAgent: (id, agentId) => request('DELETE', `${officePath(id)}/agents/${encodeURIComponent(agentId)}`),
};

const local = (path, body, method = 'POST') => request(method, `/api/setup/${path}`, body, { 'X-Monitos': '1' });
/** Instalación guiada: solo existe cuando Monoficina corre en este equipo. */
export const setupApi = {
  status: () => request('GET', '/api/setup/status'),
  project: async (officeId) => (await request('GET', `/api/setup/project/${encodeURIComponent(officeId)}`)).project,
  prepare: (body) => local('project', body),
  launch: (officeId, ai) => local('launch', { officeId, ai }),
  login: (ai) => local('login', { ai }),
  pickFolder: async () => (await local('folder', {})).folder,
  shortcut: () => local('shortcut', {}),
  sessions: () => request('GET', '/api/setup/sessions'),
  addSessions: (officeId, folder, open) => local('sessions', { officeId, folder, open }),
  removeSessions: (officeId, folder) => local('sessions', { officeId, folder }, 'DELETE'),
};

let catalogPromise = null;
export function loadCatalog() {
  catalogPromise ||= (async () => {
    const get = (name) => request('GET', `/data/${name}.json`);
    const [models, agents, templates, engine] = await Promise.all([
      get('models'), get('agents'), get('templates'), import('/shared/recommend.js'),
    ]);
    return {
      models: models.models, agents: agents.agents, templates: templates.templates,
      modelsVerifiedAt: models.verifiedAt, agentsVerifiedAt: agents.verifiedAt,
      recommend: engine.recommend, isCompatible: engine.isCompatible || (() => true), projectTypes: engine.PROJECT_TYPES, priceOf: engine.blendedPrice,
    };
  })();
  catalogPromise.catch(() => { catalogPromise = null; });
  return catalogPromise;
}

/**
 * Fuente en vivo de una oficina. Emite: snapshot, agent, event, removed, office,
 * status ('connecting' | 'live' | 'retrying') y gone (la oficina ya no existe).
 */
export function liveSource(officeId) {
  return {
    start(emit) {
      let stream = null;
      let timer = null;
      let stopped = false;
      let attempts = 0;

      const open = () => {
        if (stopped) return;
        stream = new EventSource(`${officePath(officeId)}/stream`);
        const on = (name, handler) => stream.addEventListener(name, (e) => {
          let data;
          try { data = JSON.parse(e.data); } catch { return; }
          handler(data);
        });
        on('snapshot', (d) => { attempts = 0; emit.snapshot(d); emit.status('live'); });
        on('agent', emit.agent);
        on('event', emit.event);
        on('agent.removed', (d) => emit.removed(d.id));
        on('office', emit.office);
        stream.onerror = () => { if (!stopped) retry(); };
      };

      // Reconexión propia: EventSource no reintenta si el servidor responde con error.
      const retry = () => {
        stream?.close();
        clearTimeout(timer);
        emit.status('retrying');
        attempts += 1;
        timer = setTimeout(async () => {
          try {
            await api.office(officeId);
          } catch (err) {
            if (stopped) return;
            if (err.status === 404) { emit.gone(); return; }
            retry();
            return;
          }
          open();
        }, Math.min(10000, 500 * 2 ** Math.min(attempts, 5)));
      };

      emit.status('connecting');
      open();
      return () => { stopped = true; clearTimeout(timer); stream?.close(); };
    },
  };
}
