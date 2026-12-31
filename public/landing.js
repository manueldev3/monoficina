// Portada: oficina simulada, plantillas reales y retratos de los monitos.
const $ = (id) => document.getElementById(id);
const el = (tag, className, text) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
};

const narrowQuery = matchMedia('(max-width: 640px)');
const reducedQuery = matchMedia('(prefers-reduced-motion: reduce)');

/* ---------- Escena simulada ---------- */

const CAST = [
  ['nora', 'Nora', 'researcher'],
  ['beto', 'Beto', 'planner'],
  ['ivo', 'Ivo', 'frontend'],
  ['lia', 'Lía', 'backend'],
  ['teo', 'Teo', 'qa'],
  ['maya', 'Maya', 'designer'],
];

const SEATS = [
  ['planner', 'Planeación'], ['frontend', 'Interfaz'], ['backend', 'Servidor'],
  ['qa', 'Pruebas'], ['designer', 'Diseño'], ['researcher', 'Investigación'], ['writer', 'Textos'],
];

// Cada paso es un evento con la misma forma que recibe /api/ingest.
const OPENING = [
  { a: 'nora', type: 'tool.start', activity: 'reading', tool: 'lector', detail: 'fuentes.md' },
  { a: 'ivo', type: 'tool.start', activity: 'coding', tool: 'editor', detail: 'menu.js' },
  { a: 'lia', type: 'thinking' },
  { a: 'teo', type: 'tool.start', activity: 'testing', tool: 'pruebas', detail: 'pagos.test.js' },
  { a: 'maya', type: 'tool.start', activity: 'designing', tool: 'lienzo', detail: 'portada' },
];

const SCRIPT = [
  { a: 'lia', type: 'tool.start', activity: 'coding', tool: 'editor', detail: 'pagos.js', say: 'Lía escribe en pagos.js.' },
  { a: 'beto', type: 'task.start', say: 'Beto recibe una tarea y va a su escritorio.' },
  { a: 'nora', type: 'message', to: 'beto', say: 'Nora le pasa a Beto lo que encontró.' },
  { a: 'teo', type: 'waiting', say: 'Teo levanta la mano en recepción: necesita tu respuesta.' },
  { a: 'beto', type: 'tool.start', activity: 'planning', tool: 'tablero', detail: 'plan.md', say: 'Beto planea en la pizarra.' },
  { a: 'maya', type: 'task.done', say: 'Maya terminó y va por un café.' },
  { a: 'nora', type: 'tool.start', activity: 'researching', tool: 'buscador', detail: 'referencias', say: 'Nora investiga en la biblioteca.' },
  { a: 'teo', type: 'tool.start', activity: 'terminal', tool: 'terminal', detail: 'pruebas', say: 'Ya tiene respuesta: Teo vuelve a los servidores.' },
  { a: 'lia', type: 'error', detail: 'pagos.js', say: 'Algo falló en el escritorio de Lía.' },
  { a: 'ivo', type: 'message', to: 'lia', say: 'Ivo se acerca a hablar con Lía.' },
  { a: 'lia', type: 'thinking', say: 'Lía piensa cómo resolverlo.' },
  { a: 'maya', type: 'tool.start', activity: 'designing', tool: 'lienzo', detail: 'iconos', say: 'Maya vuelve a la pizarra.' },
  { a: 'ivo', type: 'tool.start', activity: 'coding', tool: 'editor', detail: 'menu.js', say: 'Ivo sigue con menu.js en su escritorio.' },
  { a: 'beto', type: 'task.done', say: 'Beto terminó y está libre.' },
];

const STEP_MS = 4200;
const TALK_MS = 8000;
const STATE_OF = {
  'agent.online': 'idle', 'agent.offline': 'offline', 'task.start': 'thinking', thinking: 'thinking',
  'tool.start': 'working', 'tool.end': 'thinking', message: 'talking', waiting: 'waiting', error: 'error', 'task.done': 'idle',
};

function createScene() {
  const now = Date.now();
  const office = {
    id: 'demo', name: 'Oficina de muestra', templateId: null, createdAt: now,
    seats: SEATS.map(([role, label]) => ({ id: `s-${role}`, role, label, agentKindId: null, modelId: null })),
  };
  const agents = new Map(CAST.map(([id, name, role]) => [id, {
    id, name, role, kind: 'demo', model: null, parentId: null, state: 'idle', activity: null, detail: null, tool: null,
    talkingTo: null, tokens: { input: 0, output: 0 }, tasksDone: 0, errors: 0, connectedAt: now, lastSeenAt: now, stateSince: now,
  }]));
  let count = 0;

  function apply(step) {
    const ts = Date.now();
    const agent = agents.get(step.a);
    Object.assign(agent, {
      state: STATE_OF[step.type], activity: step.activity ?? null, tool: step.tool ?? null, detail: step.detail ?? null,
      talkingTo: step.to ?? null, lastSeenAt: ts, stateSince: ts,
    });
    if (step.type === 'error') agent.errors += 1;
    if (step.type === 'task.done') agent.tasksDone += 1;
    const event = {
      id: `demo-${++count}`, officeId: office.id, agentId: agent.id, type: step.type, activity: agent.activity,
      tool: agent.tool, detail: agent.detail, to: step.to ?? null, ts,
    };
    return { agent: { ...agent }, event };
  }

  // Igual que el servidor: una conversación sin más señales vuelve a "pensando".
  function settle() {
    const ts = Date.now();
    const changed = [];
    for (const agent of agents.values()) {
      if (agent.state === 'talking' && ts - agent.stateSince > TALK_MS) {
        Object.assign(agent, { state: 'thinking', talkingTo: null, stateSince: ts });
        changed.push({ ...agent });
      }
    }
    return changed;
  }

  OPENING.forEach(apply);
  return { office, apply, settle, list: () => [...agents.values()].map((a) => ({ ...a })) };
}

function startHero(engine) {
  const stage = $('stage');
  const button = $('pause');
  const say = $('now');
  const scene = createScene();
  let api = null;
  let index = 0;
  let timer = 0;
  let visible = true;
  let paused = reducedQuery.matches;

  // Un lienzo nuevo por montaje: pausar vuelve a crear la oficina sin animación.
  function mount() {
    api?.destroy();
    const old = $('office');
    const canvas = old.cloneNode(false);
    canvas.removeAttribute('style');
    canvas.removeAttribute('width');
    canvas.removeAttribute('height');
    old.replaceWith(canvas);
    api = engine.createOffice(canvas, { onSelect() {}, reducedMotion: paused });
    api.setOffice(scene.office);
    api.setAgents(scene.list());
  }

  function tick() {
    for (const agent of scene.settle()) api.upsertAgent(agent);
    const step = SCRIPT[index];
    index = (index + 1) % SCRIPT.length;
    const { agent, event } = scene.apply(step);
    api.upsertAgent(agent);
    api.pushEvent(event);
    // En pantallas angostas no cabe toda la oficina: la cámara sigue a quien se mueve.
    if (narrowQuery.matches) api.follow(step.a);
    say.textContent = step.say;
  }

  function schedule() {
    clearInterval(timer);
    timer = 0;
    if (!paused && visible && !document.hidden) timer = setInterval(tick, STEP_MS);
  }

  function label() { button.textContent = paused ? 'Reanudar' : 'Pausar'; }

  narrowQuery.addEventListener('change', () => api.resetView());

  mount();
  say.textContent = 'Nora lee, Ivo programa, Teo corre pruebas y Maya diseña.';
  label();
  button.hidden = false;
  $('stage-note').hidden = true;
  schedule();

  button.addEventListener('click', () => { paused = !paused; label(); mount(); schedule(); });
  reducedQuery.addEventListener('change', () => { paused = reducedQuery.matches; label(); mount(); schedule(); });
  document.addEventListener('visibilitychange', schedule);
  new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; schedule(); }).observe(stage);
}

/* ---------- Retratos ---------- */

function portrait(engine, id, role, scale) {
  try {
    const canvas = engine.createAvatarCanvas({ id, role }, scale);
    canvas.setAttribute('aria-hidden', 'true');
    return canvas;
  } catch {
    return null;
  }
}

function fillPortraits(engine) {
  for (const holder of document.querySelectorAll('.who[data-id]')) {
    const { id, role, id2, role2 } = holder.dataset;
    const items = [portrait(engine, id, role, 4), id2 && portrait(engine, id2, role2, 4)].filter(Boolean);
    holder.append(...items);
  }
  const queue = [...CAST.map(([id, , role]) => [id, role]), ['uma', 'writer'], ['sol', 'support'], ['gil', 'generalist']];
  $('queue').append(...queue.map(([id, role]) => portrait(engine, id, role, 4)).filter(Boolean));
}

/* ---------- Plantillas ---------- */

async function getJSON(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: ${res.status}`);
  return res.json();
}

function drawTemplate(panel, template, names, engine) {
  const head = el('div', 'floor-head');
  const copy = el('div');
  copy.append(el('h3', '', template.name), el('p', '', template.description || template.tagline));
  const link = el('a', 'btn btn-main', 'Armar mi oficina');
  link.href = '/app/#/armar';
  head.append(copy, link);

  const desks = el('ul', 'desks');
  for (const seat of template.seats) {
    const desk = el('li', seat.essential ? 'desk' : 'desk optional');
    const who = el('span', 'who');
    const face = engine && portrait(engine, `${template.id}-${seat.id}`, seat.role, 3);
    if (face) who.append(face);
    const plate = el('div', 'plate');
    const title = el('h4', '', seat.label);
    if (!seat.essential) title.append(el('span', 'opt', ' (opcional)'));
    plate.append(title);
    const fit = [names.get(seat.agentKindId), names.get(seat.modelId)].filter(Boolean).join(' con ');
    if (fit) plate.append(el('p', 'fit', fit));
    if (seat.why) plate.append(el('p', 'why', seat.why));
    desk.append(who, plate);
    desks.append(desk);
  }
  panel.replaceChildren(head, desks);
}

async function startTemplates(engine) {
  const [{ templates }, agents, models] = await Promise.all([
    getJSON('/data/templates.json'),
    getJSON('/data/agents.json').catch(() => ({ agents: [] })),
    getJSON('/data/models.json').catch(() => ({ models: [] })),
  ]);
  if (!templates?.length) return;
  const names = new Map([...agents.agents, ...models.models].map((item) => [item.id, item.name]));

  const board = el('div', 'board');
  board.setAttribute('role', 'tablist');
  board.setAttribute('aria-label', 'Plantillas por proyecto');
  const panel = el('div', 'floor');
  panel.id = 'floor';
  panel.setAttribute('role', 'tabpanel');

  const tabs = templates.map((template, i) => {
    const tab = el('button', '', template.name);
    tab.type = 'button';
    tab.id = `tab-${i}`;
    tab.setAttribute('role', 'tab');
    tab.setAttribute('aria-controls', 'floor');
    tab.addEventListener('click', () => choose(i));
    return tab;
  });
  function choose(i, focus) {
    tabs.forEach((tab, n) => {
      tab.setAttribute('aria-selected', String(n === i));
      tab.tabIndex = n === i ? 0 : -1;
    });
    panel.setAttribute('aria-labelledby', tabs[i].id);
    drawTemplate(panel, templates[i], names, engine);
    if (focus) tabs[i].focus();
  }
  board.addEventListener('keydown', (event) => {
    const at = tabs.indexOf(document.activeElement);
    const last = tabs.length - 1;
    const next = {
      ArrowDown: at + 1, ArrowRight: at + 1, ArrowUp: at - 1, ArrowLeft: at - 1, Home: 0, End: last,
    }[event.key];
    if (at < 0 || next === undefined) return;
    event.preventDefault();
    choose(next < 0 ? last : next > last ? 0 : next, true);
  });
  board.append(...tabs);
  choose(0);
  $('directory').replaceChildren(board, panel);
}

/* ---------- Copiar ejemplo ---------- */

function startCopy() {
  const button = $('copy');
  if (!navigator.clipboard) return;
  button.hidden = false;
  button.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText($('code').textContent);
      button.textContent = 'Copiado';
    } catch {
      button.textContent = 'No se pudo copiar';
    }
    setTimeout(() => { button.textContent = 'Copiar'; }, 2000);
  });
}

/* ---------- Arranque ---------- */

startCopy();
$('stage-text').textContent = 'Abriendo la oficina…';

let engine = null;
try {
  engine = await import('/app/office/index.js');
  startHero(engine);
} catch (error) {
  console.warn('No se pudo cargar la oficina animada.', error);
  $('stage-note').hidden = false;
  $('pause').hidden = true;
  $('now').textContent = '';
  $('stage-text').textContent = 'La oficina animada no pudo abrirse en este navegador. Abajo te contamos cómo se lee.';
}
if (engine) fillPortraits(engine);
startTemplates(engine).catch((error) => console.warn('No se pudieron cargar las plantillas.', error));

// Enlaces opcionales del autor: solo aparecen cuando tienen dirección.
import('/shared/author.js').then(({ AUTHOR }) => {
  const credit = document.getElementById('credit');
  for (const [url, label] of [...AUTHOR.donate.map((d) => [d.url, d.label]), [AUTHOR.sourceUrl, 'Ver el código']]) {
    if (!url) continue;
    const a = Object.assign(document.createElement('a'), { href: url, target: '_blank', rel: 'noopener noreferrer', textContent: label });
    credit.append(' ', a);
  }
}).catch(() => {});
