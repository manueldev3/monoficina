// Saneado de todo lo que entra. Lo que no está en el contrato se descarta.
import { randomUUID } from 'node:crypto';
import { ACTIVITIES, ROLES, STATE_BY_EVENT } from './state.js';

export const MAX_BATCH = 100;
export const MAX_SEATS = 40;
const DAY = 86_400_000;

export class HttpError extends Error {
  constructor(status, code, message, headers) {
    super(message);
    Object.assign(this, { status, code, headers });
  }
}
const bad = (message) => new HttpError(400, 'invalid_request', message);
const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

// Controles, separadores de línea, marcas bidi e invisibles que permiten engañar a la vista.
const UNSAFE_CHARS = /[\u0000-\u001f\u007f-\u009f\u200b\u200e\u200f\u2028-\u202e\u2060-\u206f\ufeff]+/g;

export function cleanText(value, max) {
  if (typeof value !== 'string') return null;
  const text = value.slice(0, max * 4).toWellFormed().replace(UNSAFE_CHARS, ' ').trim();
  return Array.from(text).slice(0, max).join('').trim() || null;
}

// Segunda red: el cliente no debería mandar secretos, pero si se cuela uno reconocible no se guarda.
const SECRETS = [
  /\b(?:sk|pk|rk|ghp|gho|ghu|ghs|ghr|github_pat|glpat|xox[a-z]|npm|hf|mon)[-_][A-Za-z0-9_-]{12,}/g,
  /\b(?:AKIA|ASIA)[A-Z0-9]{12,}/g,
  /\bAIza[A-Za-z0-9_-]{20,}/g,
  /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_.-]+/g,
  /\bBearer\s+\S+/gi,
  /\b[A-Za-z0-9_-]*(?:token|secret|password|passwd|api[_-]?key)\s*[=:]\s*\S+/gi,
];
function cleanDetail(value) {
  if (typeof value !== 'string') return null;
  // Se oculta antes de recortar: un corte a la mitad volvería irreconocible la clave.
  let text = value.slice(0, 2000);
  for (const pattern of SECRETS) text = text.replace(pattern, '[oculto]');
  return cleanText(text, 120);
}

function cleanId(value) {
  if (typeof value !== 'string' || value.length > 128) return null;
  const id = cleanText(value, 128);
  return id === value ? id : null; // nunca se altera: dos ids distintos no deben coincidir
}

function count(value) {
  return Number.isFinite(value) && value > 0 ? Math.min(Math.floor(value), 1e9) : 0;
}

function parseEvent(raw, i, now) {
  if (!isObject(raw)) throw bad(`El evento ${i} no es un objeto.`);
  if (!isObject(raw.agent)) throw bad(`Falta "agent" en el evento ${i}.`);
  const id = cleanId(raw.agent.id);
  if (!id) throw bad(`"agent.id" del evento ${i} debe ser un texto de 1 a 128 caracteres, sin espacios al borde ni caracteres de control.`);
  if (typeof raw.type !== 'string' || !(raw.type in STATE_BY_EVENT)) {
    throw bad(`"type" del evento ${i} no es válido. Usa uno de: ${Object.keys(STATE_BY_EVENT).join(', ')}.`);
  }
  const parentId = cleanId(raw.agent.parentId);
  const usableTs = Number.isFinite(raw.ts) && raw.ts > now - DAY && raw.ts <= now;
  return {
    agent: {
      id,
      name: cleanText(raw.agent.name, 60),
      role: ROLES.has(raw.agent.role) ? raw.agent.role : null,
      kind: cleanText(raw.agent.kind, 40),
      model: cleanText(raw.agent.model, 80),
      parentId: parentId === id ? null : parentId,
    },
    type: raw.type,
    activity: ACTIVITIES.has(raw.activity) ? raw.activity : null,
    tool: cleanText(raw.tool, 60),
    detail: cleanDetail(raw.detail),
    to: cleanId(raw.to),
    tokens: isObject(raw.tokens) ? { input: count(raw.tokens.input), output: count(raw.tokens.output) } : null,
    ts: usableTs ? Math.floor(raw.ts) : now,
  };
}

export function parseIngest(body, now) {
  const list = Array.isArray(body) ? body : [body];
  if (list.length === 0) throw bad('Envía al menos un evento.');
  if (list.length > MAX_BATCH) throw new HttpError(413, 'too_many_events', `Máximo ${MAX_BATCH} eventos por petición.`);
  return list.map((raw, i) => parseEvent(raw, i, now));
}

function parseSeats(value) {
  if (!Array.isArray(value)) throw bad('"seats" debe ser un arreglo.');
  if (value.length > MAX_SEATS) throw bad(`Máximo ${MAX_SEATS} escritorios por oficina.`);
  const used = new Set();
  return value.map((raw, i) => {
    if (!isObject(raw)) throw bad(`El escritorio ${i} no es un objeto.`);
    let id = cleanId(raw.id);
    if (!id || used.has(id)) id = randomUUID();
    used.add(id);
    const role = ROLES.has(raw.role) ? raw.role : 'generalist';
    return {
      id,
      role,
      label: cleanText(raw.label, 60) ?? role,
      agentKindId: cleanText(raw.agentKindId, 80),
      modelId: cleanText(raw.modelId, 80),
    };
  });
}

export function parseOffice(body, { partial = false } = {}) {
  if (!isObject(body)) throw bad('El cuerpo debe ser un objeto JSON.');
  const out = {};
  if (!partial || body.name !== undefined) {
    out.name = cleanText(body.name, 80);
    if (!out.name) throw bad('La oficina necesita un nombre.');
  }
  if (!partial || body.seats !== undefined) out.seats = parseSeats(body.seats ?? []);
  if (!partial) out.templateId = cleanText(body.templateId, 80);
  return out;
}
