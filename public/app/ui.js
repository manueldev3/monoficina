// Utilidades de interfaz. Todo texto entra como nodo de texto: nunca innerHTML.

export function h(tag, props, ...children) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(props || {})) {
    if (value === null || value === undefined || value === false) continue;
    if (key === 'class') el.className = value;
    else if (key.startsWith('on')) el.addEventListener(key.slice(2), value);
    else if (key === 'value' || key === 'checked' || key === 'disabled' || key === 'hidden' || key === 'selected') el[key] = value;
    else el.setAttribute(key, value === true ? '' : value);
  }
  add(el, children);
  return el;
}

function add(el, children) {
  for (const child of children.flat(Infinity)) {
    if (child === null || child === undefined || child === false) continue;
    el.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
}

export function fill(el, ...children) {
  el.replaceChildren();
  add(el, children);
  return el;
}

/** Cambia el texto solo si es distinto (evita trabajo y anuncios repetidos). */
export function setText(el, text) {
  if (el.textContent !== text) el.textContent = text;
}

// Iconos dibujados a mano en rejilla de 9 px.
const ICONS = {
  plus: ['.........', '....#....', '....#....', '....#....', '.#######.', '....#....', '....#....', '....#....', '.........'],
  minus: ['.........', '.........', '.........', '.........', '.#######.', '.........', '.........', '.........', '.........'],
  frame: ['###...###', '#.......#', '#.......#', '.........', '....#....', '.........', '#.......#', '#.......#', '###...###'],
  close: ['.........', '.##...##.', '..##.##..', '...###...', '....#....', '...###...', '..##.##..', '.##...##.', '.........'],
  back: ['.........', '...##....', '..##.....', '.##......', '########.', '.##......', '..##.....', '...##....', '.........'],
  gear: ['...###...', '.#.###.#.', '..#####..', '###...###', '###...###', '###...###', '..#####..', '.#.###.#.', '...###...'],
  plug: ['..#...#..', '..#...#..', '.#######.', '.#######.', '.#######.', '..#####..', '....#....', '....#....', '....#....'],
  up: ['.........', '.........', '....#....', '...###...', '..##.##..', '.##...##.', '.#.....#.', '.........', '.........'],
};

export function icon(name) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 9 9');
  svg.setAttribute('class', `icon icon-${name}`);
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('shape-rendering', 'crispEdges');
  const path = document.createElementNS(ns, 'path');
  let d = '';
  ICONS[name].forEach((row, y) => [...row].forEach((c, x) => { if (c === '#') d += `M${x} ${y}h1v1h-1z`; }));
  path.setAttribute('d', d);
  path.setAttribute('fill', 'currentColor');
  svg.append(path);
  return svg;
}

export const STATE_LABEL = {
  idle: 'En pausa', thinking: 'Pensando', working: 'Trabajando', talking: 'Conversando',
  waiting: 'Te espera', error: 'Con error', offline: 'Desconectado',
};

export const ACTIVITY_LABEL = {
  coding: 'Escribe código', reading: 'Lee archivos', researching: 'Investiga', terminal: 'Usa la terminal',
  testing: 'Hace pruebas', writing: 'Redacta', designing: 'Diseña', planning: 'Planifica',
};

export const ROLE_LABEL = {
  planner: 'Planificación', developer: 'Desarrollo', frontend: 'Frontend', backend: 'Backend', designer: 'Diseño',
  researcher: 'Investigación', writer: 'Redacción', marketing: 'Marketing', seo: 'SEO', legal: 'Legal', data: 'Datos', qa: 'Pruebas',
  reviewer: 'Revisión', devops: 'DevOps', security: 'Seguridad', support: 'Soporte', generalist: 'General',
};

const KIND_LABEL = { 'claude-code': 'Claude Code', node: 'Node', python: 'Python', http: 'HTTP' };
/** Suma los nombres del catálogo (codex-cli → Codex CLI). */
export function learnKinds(agentKinds) {
  for (const a of agentKinds) if (a.kind === a.id) KIND_LABEL[a.kind] ||= a.name;
}
export const kindLabel = (kind) => KIND_LABEL[kind] || kind || 'Sin especificar';
export const roleLabel = (role) => ROLE_LABEL[role] || role || 'General';

export function agentName(agents, id) {
  return agents.get(id)?.name || 'otro agente';
}

/** Qué hace el agente, en una frase corta. */
export function doing(agent, agents) {
  const detail = agent.detail || '';
  switch (agent.state) {
    case 'working': {
      const what = ACTIVITY_LABEL[agent.activity] || (agent.tool ? `Usa ${agent.tool}` : 'Trabaja');
      return detail ? `${what}: ${detail}` : what;
    }
    case 'talking': return agent.talkingTo ? `Habla con ${agentName(agents, agent.talkingTo)}` : 'Conversa con el equipo';
    case 'waiting': return detail || 'Necesita una respuesta tuya';
    case 'error': return detail || 'Algo falló en su última tarea';
    case 'thinking': return detail || 'Piensa el siguiente paso';
    case 'offline': return 'Ya no envía señales';
    default: return detail || 'Sin tarea en curso';
  }
}

export function describeEvent(ev, agents) {
  const detail = ev.detail ? `: ${ev.detail}` : '';
  switch (ev.type) {
    case 'agent.online': return 'entró a la oficina';
    case 'agent.offline': return 'salió de la oficina';
    case 'task.start': return `empezó una tarea${detail}`;
    case 'thinking': return `se puso a pensar${detail}`;
    case 'tool.start': {
      const verb = {
        coding: 'escribe código', reading: 'lee', researching: 'investiga', terminal: 'usa la terminal',
        testing: 'hace pruebas', writing: 'redacta', designing: 'diseña', planning: 'planifica',
      }[ev.activity] || (ev.tool ? `usa ${ev.tool}` : 'usa una herramienta');
      return verb + detail;
    }
    case 'tool.end': return `terminó de usar ${ev.tool || 'una herramienta'}`;
    case 'message': return `le habló a ${ev.to ? agentName(agents, ev.to) : 'el equipo'}${detail}`;
    case 'waiting': return `te espera${detail}`;
    case 'error': return `tuvo un error${detail}`;
    case 'task.done': return `terminó una tarea${detail}`;
    default: return ev.type;
  }
}

/** "hace 3 min" a partir de un instante en ms. */
export function ago(ts, now = Date.now()) {
  const d = duration(ts, now);
  return d === 'ahora' ? d : `hace ${d}`;
}

export function duration(ts, now = Date.now()) {
  const s = Math.max(0, Math.round((now - ts) / 1000));
  if (s < 5) return 'ahora';
  if (s < 60) return `${s - (s % 5)} s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m} min`;
  const hours = Math.floor(m / 60);
  if (hours < 24) return `${hours} h`;
  const days = Math.floor(hours / 24);
  return days === 1 ? '1 día' : `${days} días`;
}

const nf = new Intl.NumberFormat('es-MX');
export const num = (n) => nf.format(n || 0);
export const plural = (n, one, many) => `${num(n)} ${n === 1 ? one : many}`;

export function formatDate(value) {
  if (!value) return null;
  const date = new Date(/^\d{4}-\d{2}-\d{2}$/.test(value) ? `${value}T12:00:00` : value);
  return Number.isNaN(date.getTime()) ? String(value) : date.toLocaleDateString('es-MX', { day: 'numeric', month: 'long', year: 'numeric' });
}

/** Solo enlaces web; cualquier otro esquema se descarta. */
export function safeUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : null;
  } catch { return null; }
}

export function extLink(url, label, className = null) {
  const href = safeUrl(url);
  return href ? h('a', { href, target: '_blank', rel: 'noopener noreferrer', class: className }, label) : h('span', null, label);
}

let toastTimer;
export function toast(message) {
  const el = document.getElementById('toast');
  el.textContent = message;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; }, 4000);
}

export async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const area = h('textarea', { class: 'sr', value: text });
    document.body.append(area);
    area.select();
    const ok = document.execCommand('copy');
    area.remove();
    return ok;
  }
}

export function announce(message) {
  document.getElementById('live').textContent = message;
}

/** Preferencias del navegador; si el almacenamiento está bloqueado, siguen los valores por defecto. */
export const prefs = {
  get(key, fallback) { try { return localStorage.getItem(`monitos.${key}`) ?? fallback; } catch { return fallback; } },
  set(key, value) { try { localStorage.setItem(`monitos.${key}`, value); } catch { /* sin almacenamiento */ } },
};

let portraitMaker = null;
/** Retrato del monito; si el motor no cargó, queda un hueco del mismo tamaño. */
export function portrait(agentLike, scale = 2) {
  const box = h('span', { class: `portrait portrait-${scale}`, 'aria-hidden': 'true' });
  portraitMaker ||= import('/app/office/index.js').then((m) => m.createAvatarCanvas).catch(() => null);
  portraitMaker.then((make) => { if (make) try { box.append(make(agentLike, scale)); } catch { /* hueco */ } });
  return box;
}

/** Pantalla de mensaje con acciones: vacío, error o no encontrado. */
export function notice({ title, text, actions = [], face = 'developer' }) {
  return h('section', { class: 'notice' },
    portrait({ id: 'aviso', role: face }, 4),
    h('h1', null, title), h('p', null, text), h('div', { class: 'row' }, actions));
}
