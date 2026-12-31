import {
  h, fill, setText, icon, portrait, STATE_LABEL, roleLabel, kindLabel, doing, describeEvent,
  learnKinds, ago, duration, num, plural, announce, toast, prefs,
} from './ui.js';
import { api, setupApi, loadCatalog } from './api.js';
import { openAiBlock } from './open-ai.js';
import { creditLine } from './credit.js';
import { freeSeats } from './seats.js';

const ORDER = { error: 0, waiting: 0, working: 1, talking: 1, thinking: 1, idle: 2, offline: 3 };
const HISTORY = 200;
const CONNECTION = { connecting: 'Conectando…', live: 'En vivo', retrying: 'Se perdió la señal. Reconectando…' };

const chip = (state) => h('span', { class: `state is-${state}` }, STATE_LABEL[state] || state);

export function officeView({ source, data = null, demo = false, gone = () => {} }) {
  let office = data?.office || null;
  const agents = new Map((data?.agents || []).map((a) => [a.id, a]));
  let events = (data?.events || []).slice(-HISTORY);
  let selected = null;
  let following = null;
  let engine = null;
  let destroyed = false;
  let guided = false; // oficina del instalador: su PM reparte los puestos
  let queued = false;
  let confirmRemove = false;
  let known = new Set();       // agentes en espera ya anunciados
  const baseTitle = () => `${demo ? 'Demo' : office?.name || 'Oficina'} · Monoficina`;
  const base = office ? `#/oficina/${encodeURIComponent(office.id)}` : '#/demo';

  // --- Estructura ---
  const canvas = h('canvas', { class: 'world', tabindex: '0', role: 'img', 'aria-label': 'Oficina en vivo. La lista de agentes muestra lo mismo en texto. Usa más, menos y cero para acercar, alejar y ver todo.' });
  const connection = h('p', { class: 'connection', role: 'status' });
  const control = (name, label, run) => h('button', { type: 'button', 'aria-label': label, title: label, onclick: run }, icon(name));
  const showAll = () => { stopFollowing(); engine?.resetView(); };
  canvas.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const run = { '+': () => engine?.zoomBy(2), '=': () => engine?.zoomBy(2), '-': () => engine?.zoomBy(0.5), 0: showAll }[e.key];
    if (run) { e.preventDefault(); run(); }
  });
  // Al arrastrar, el motor suelta la cámara: el botón debe reflejarlo.
  let grip = null;
  canvas.addEventListener('pointerdown', (e) => { grip = { x: e.clientX, y: e.clientY }; });
  canvas.addEventListener('pointermove', (e) => {
    if (following && grip && e.buttons && Math.hypot(e.clientX - grip.x, e.clientY - grip.y) > 9) stopFollowing();
  });
  const zoom = h('div', { class: 'zoom', role: 'group', 'aria-label': 'Vista de la oficina' },
    control('plus', 'Acercar', () => engine?.zoomBy(2)),
    control('minus', 'Alejar', () => engine?.zoomBy(0.5)),
    control('frame', 'Ver toda la oficina', showAll));
  const empty = h('div', { class: 'stage-note', hidden: true });
  const stage = h('div', { class: 'stage' }, canvas, connection, zoom, empty);

  const summary = h('span', { class: 'sheet-summary' });
  const handle = h('button', { type: 'button', class: 'sheet-handle', 'aria-expanded': 'false', 'aria-controls': 'panel-body', onclick: () => openSheet(!sheetOpen) }, icon('up'), summary);
  const waitingBox = h('section', { class: 'waiting-box', 'aria-labelledby': 'waiting-title' });
  const agentList = h('ul', { class: 'agents' });
  const agentTitle = h('h2', { id: 'agents-title' }, 'Agentes');
  const seatsBox = h('section', { class: 'free-seats' });
  const activity = h('ol', { class: 'activity' });
  const listPane = h('div', { class: 'pane' }, waitingBox,
    h('section', { 'aria-labelledby': 'agents-title' }, agentTitle, agentList), seatsBox,
    h('section', { 'aria-labelledby': 'activity-title' }, h('h2', { id: 'activity-title' }, 'Actividad reciente'), activity), creditLine());
  if (!demo && office) {
    setupApi.project(office.id).then((project) => {
      if (!project || destroyed) return;
      guided = true;
      fill(empty, h('p', null, h('strong', null, 'Tu equipo está listo.'), ' Abre tu IA y verás entrar al PM por la puerta.'),
        h('a', { class: 'btn primary', href: `/instalar/#listo/${office.id}` }, 'Abrir mi IA'));
      engine?.setOffice({ ...office, guided });
      queue();
      listPane.lastElementChild.before(h('details', { class: 'pane-open' }, h('summary', null, 'Abrir mi IA'),
        h('div', { class: 'open-list' }, project.ais.map((ai) => openAiBlock(office.id, project, ai)))));
    }).catch(() => {});
  }
  const cardPane = h('div', { class: 'pane card', hidden: true });
  const body = h('div', { id: 'panel-body', class: 'panel-body' }, listPane, cardPane);
  const panel = h('aside', { class: 'panel', 'aria-label': 'Agentes de la oficina' }, handle, body);
  const el = h('div', { class: 'office' }, h('h1', { class: 'sr' }, demo ? 'Demo de la oficina' : office?.name), stage, panel);

  let sheetOpen = false;
  function openSheet(open) {
    sheetOpen = open;
    panel.classList.toggle('open', open);
    el.classList.toggle('sheet-open', open);
    handle.setAttribute('aria-expanded', String(open));
  }

  // --- Selección, compartida por canvas y panel ---
  function select(id, { fromCanvas = false, focus = false } = {}) {
    const next = id && agents.has(id) ? id : null;
    if (next === selected) return;
    const previous = selected;
    selected = next;
    confirmRemove = false;
    if (following && following !== selected) stopFollowing();
    if (!fromCanvas) engine?.select(selected);
    if (selected) openSheet(true);
    if (selected && !fromCanvas && narrow.matches) glance(selected);
    listPane.hidden = Boolean(selected);
    cardPane.hidden = !selected;
    body.scrollTop = 0;
    card = null;
    render();
    if (focus && selected) cardPane.querySelector('button')?.focus();
    if (focus && !selected) rows.get(previous)?.button.focus();
  }

  // En pantallas angostas el monito puede quedar fuera de la vista: la cámara va hacia él un momento.
  const narrow = matchMedia('(max-width: 760px)');
  function glance(id) {
    engine?.follow(id);
    setTimeout(() => { if (!destroyed && following !== id) engine?.follow(following); }, 900);
  }

  function stopFollowing() {
    following = null;
    engine?.follow(null);
    queue();
  }

  // --- Dibujo del panel ---
  const rows = new Map();
  function rowFor(agent) {
    let row = rows.get(agent.id);
    if (row && row.role === agent.role) return row;
    row?.item.remove();
    const refs = { name: h('strong'), what: h('span', { class: 'what' }), state: h('span'), time: h('span', { class: 'time' }) };
    const button = h('button', { type: 'button', class: 'agent', onclick: () => select(agent.id, { focus: true }) },
      portrait(agent, 2), h('span', { class: 'agent-text' }, h('span', { class: 'agent-top' }, refs.name, refs.time), refs.state, refs.what));
    row = { role: agent.role, item: h('li', null, button), button, ...refs };
    rows.set(agent.id, row);
    return row;
  }

  function updateRow(agent) {
    const row = rowFor(agent);
    setText(row.name, agent.name);
    setText(row.state, STATE_LABEL[agent.state] || agent.state);
    row.state.className = `state is-${agent.state}`;
    setText(row.what, doing(agent, agents));
    setText(row.time, duration(agent.stateSince));
    return row.item;
  }

  /** Reordena sin recrear nodos, para no perder el foco. */
  function place(list, items) {
    items.forEach((item, i) => { if (list.children[i] !== item) list.insertBefore(item, list.children[i] || null); });
    while (list.children.length > items.length) list.lastElementChild.remove();
  }

  const waitingList = h('ul', { class: 'agents' });
  const waitingTitle = h('h2', { id: 'waiting-title' });
  waitingBox.append(waitingTitle, waitingList);

  function renderList(sorted, waiting) {
    waitingBox.hidden = waiting.length === 0;
    setText(waitingTitle, waiting.length === 1 ? 'Te espera un agente' : `Te esperan ${waiting.length} agentes`);
    const focused = document.activeElement;
    place(waitingList, waiting.map(updateRow));
    const others = sorted.filter((a) => a.state !== 'waiting');
    place(agentList, others.map(updateRow));
    if (focused && focused !== document.activeElement && focused.isConnected) focused.focus();
    agentList.parentElement.hidden = others.length === 0;

    const free = freeSeats(office, agents);
    seatsBox.hidden = free.length === 0;
    if (!seatsBox.hidden) {
      const key = `${guided}|${free.map((s) => s.id + s.label).join('|')}`;
      if (seatsBox.dataset.key !== key) {
        seatsBox.dataset.key = key;
        fill(seatsBox, h('h2', null, guided ? 'Disponibles' : 'Puestos por conectar'), guided && h('p', { class: 'muted small' }, 'Entran cuando el PM les da trabajo.'), h('ul', null, free.map((s) => h('li', null,
          h('span', null, s.label || roleLabel(s.role)),
          !demo && !guided && h('a', { href: `${base}/conectar?puesto=${encodeURIComponent(s.id)}`, 'aria-label': `Conectar ${s.label || roleLabel(s.role)}` }, 'Conectar')))));
      }
    }
  }

  let lastEvents = null;
  function renderActivity() {
    if (lastEvents !== events) {
      lastEvents = events;
      const recent = events.filter((e) => e.type !== 'tool.end').slice(-25).reverse();
      fill(activity, recent.length ? recent.map((e) => eventRow(e, true)) : h('li', { class: 'muted' }, 'Aquí verás lo que vaya pasando.'));
    }
    tickTimes(activity);
  }

  function eventRow(ev, withName) {
    return h('li', { class: ev.type === 'error' ? 'is-error' : ev.type === 'waiting' ? 'is-waiting' : null },
      h('span', null, withName && h('strong', null, agentName(ev.agentId)), withName && ' ', describeEvent(ev, agents)),
      h('time', { 'data-ts': ev.ts }, ago(ev.ts)));
  }
  const names = new Map();
  const agentName = (id) => agents.get(id)?.name || names.get(id) || 'Un agente';
  const tickTimes = (root) => root.querySelectorAll('time').forEach((t) => setText(t, ago(Number(t.dataset.ts))));

  let card = null;
  function renderCard() {
    const agent = agents.get(selected);
    if (!card) {
      const stat = (label) => { const dd = h('dd'); return { dd, row: h('div', null, h('dt', null, label), dd) }; };
      card = {
        name: h('h2'), role: h('p', { class: 'muted' }), state: h('p'), what: h('p', { class: 'card-what' }),
        model: stat('Modelo'), kind: stat('Conectado con'), parent: stat('Lo coordina'), tool: stat('Herramienta'),
        tokens: stat('Tokens'), tasks: stat('Tareas terminadas'), errors: stat('Errores'), seen: stat('Última señal'),
        history: h('ol', { class: 'activity' }), events: null,
        follow: h('button', { type: 'button', class: 'btn', onclick: () => {
          if (following === agent.id) { stopFollowing(); return; }
          following = agent.id; engine?.follow(following); openSheet(false); queue();
        } }),
        remove: h('div', { class: 'remove' }),
      };
      fill(cardPane,
        h('button', { type: 'button', class: 'btn-text back', onclick: () => select(null, { focus: true }) }, icon('back'), 'Todos los agentes'),
        h('div', { class: 'card-head' }, portrait(agent, 4), h('div', null, card.name, card.role, card.state)),
        card.what,
        h('div', { class: 'row' }, card.follow),
        h('dl', { class: 'facts' }, ['model', 'kind', 'parent', 'tool', 'tokens', 'tasks', 'errors', 'seen'].map((k) => card[k].row)),
        h('h3', null, 'Historial'), card.history, card.remove);
      renderRemove(agent);
    }
    setText(card.name, agent.name);
    setText(card.role, roleLabel(agent.role));
    if (card.lastState !== agent.state) { card.lastState = agent.state; card.since = h('span', { class: 'time' }); fill(card.state, chip(agent.state), ' ', card.since); }
    setText(card.since, ago(agent.stateSince));
    setText(card.what, doing(agent, agents));
    setText(card.model.dd, agent.model || 'No informado');
    setText(card.kind.dd, kindLabel(agent.kind));
    card.parent.row.hidden = !agent.parentId;
    setText(card.parent.dd, agent.parentId ? agentName(agent.parentId) : '');
    card.tool.row.hidden = !agent.tool;
    setText(card.tool.dd, agent.tool || '');
    setText(card.tokens.dd, agent.tokens?.input || agent.tokens?.output ? `${num(agent.tokens.input)} de entrada, ${num(agent.tokens.output)} de salida` : 'Sin datos');
    setText(card.tasks.dd, num(agent.tasksDone));
    setText(card.errors.dd, num(agent.errors));
    card.errors.dd.classList.toggle('has-errors', agent.errors > 0);
    setText(card.seen.dd, ago(agent.lastSeenAt));
    setText(card.follow, following === agent.id ? 'Dejar de seguir' : 'Seguir con la cámara');
    card.follow.setAttribute('aria-pressed', String(following === agent.id));
    if (card.events !== events) {
      card.events = events;
      const mine = events.filter((e) => e.agentId === agent.id).slice(-40).reverse();
      fill(card.history, mine.length ? mine.map((e) => eventRow(e, false)) : h('li', { class: 'muted' }, 'Sin eventos recientes.'));
    }
    tickTimes(card.history);
  }

  function renderRemove(agent) {
    if (demo) { fill(card.remove); return; }
    if (!confirmRemove) {
      fill(card.remove, h('button', { type: 'button', class: 'btn-text danger-text', onclick: () => {
        confirmRemove = true; renderRemove(agent); card.remove.querySelector('.btn:not(.danger)').focus();
      } }, 'Quitar de la oficina'));
      return;
    }
    fill(card.remove, h('p', null, `Se borran los datos de ${agent.name} en Monoficina. El agente sigue funcionando y volverá a entrar si envía otra señal.`),
      h('div', { class: 'row' },
        h('button', { type: 'button', class: 'btn danger', onclick: async (e) => {
          e.target.disabled = true;
          try { await api.removeAgent(office.id, agent.id); drop(agent.id); toast(`${agent.name} salió de la oficina`); } catch (err) { toast(err.message); e.target.disabled = false; }
        } }, 'Quitar'),
        h('button', { type: 'button', class: 'btn', onclick: () => { confirmRemove = false; renderRemove(agent); card.remove.querySelector('button').focus(); } }, 'Conservar')));
  }

  function render() {
    if (destroyed) return;
    const sorted = [...agents.values()].sort((a, b) => (ORDER[a.state] ?? 2) - (ORDER[b.state] ?? 2) || a.connectedAt - b.connectedAt || a.name.localeCompare(b.name));
    const waiting = sorted.filter((a) => a.state === 'waiting').sort((a, b) => a.stateSince - b.stateSince);
    if (selected && !agents.has(selected)) { select(null); return; }
    if (selected) renderCard(); else { renderList(sorted, waiting); renderActivity(); }

    const active = sorted.filter((a) => ['working', 'thinking', 'talking'].includes(a.state)).length;
    const sheetText = selected ? agents.get(selected).name
      : waiting.length ? `${waiting.length === 1 ? 'Te espera' : 'Te esperan'} ${waiting.map((a) => a.name).join(', ')}`
        : agents.size ? `${plural(agents.size, 'agente', 'agentes')}, ${plural(active, 'activo', 'activos')}` : 'Sin agentes conectados';
    setText(summary, sheetText);
    panel.classList.toggle('has-waiting', waiting.length > 0 && !selected);

    empty.hidden = demo || agents.size > 0 || !office;
    const alert = prefs.get('titleAlert', '1') === '1' && waiting.length > 0;
    const title = alert ? `(${waiting.length}) ${waiting.length === 1 ? 'Te espera' : 'Te esperan'} · ${baseTitle()}` : baseTitle();
    if (document.title !== title) document.title = title;
    const fresh = waiting.filter((a) => !known.has(a.id));
    if (fresh.length) announce(`${fresh.map((a) => a.name).join(', ')} ${fresh.length === 1 ? 'te espera' : 'te esperan'}`);
    known = new Set(waiting.map((a) => a.id));
  }

  function queue() {
    if (queued || destroyed) return;
    queued = true;
    // Con setTimeout sigue avisando en el título aunque la pestaña esté oculta.
    setTimeout(() => { queued = false; render(); }, 60);
  }

  function drop(id) {
    if (agents.has(id)) names.set(id, agents.get(id).name);
    agents.delete(id);
    rows.delete(id);
    if (following === id) stopFollowing();
    engine?.removeAgent(id);
    queue();
  }

  const emit = {
    snapshot(d) {
      office = d.office;
      agents.clear();
      for (const a of d.agents) agents.set(a.id, a);
      for (const id of rows.keys()) if (!agents.has(id)) rows.delete(id);
      events = d.events.slice(-HISTORY);
      engine?.setOffice({ ...office, guided });
      engine?.setAgents(d.agents);
      queue();
    },
    agent(a) { agents.set(a.id, a); engine?.upsertAgent(a); queue(); },
    event(ev) { events = [...events, ev].slice(-HISTORY); engine?.pushEvent(ev); queue(); },
    removed: drop,
    office(o) { office = o; engine?.setOffice({ ...o, guided }); queue(); },
    status(s) { connection.hidden = s === 'demo'; connection.className = `connection is-${s}`; setText(connection, CONNECTION[s] || ''); },
    gone,
  };

  fill(empty, h('p', null, h('strong', null, 'Los escritorios están listos.'), ' Conecta un agente y lo verás entrar por la puerta.'),
    h('a', { class: 'btn primary', href: `${base}/conectar` }, 'Conectar el primero'));

  const onKey = (e) => {
    if (e.key === 'Escape' && !document.querySelector('dialog[open]')) {
      if (selected) select(null, { focus: el.contains(document.activeElement) && document.activeElement !== canvas });
      else if (sheetOpen) { openSheet(false); handle.focus(); }
    }
  };

  let stop = null;
  let clock = null;
  return {
    el,
    className: 'fill',
    async ready() {
      document.addEventListener('keydown', onKey);
      stop = source.start(emit);
      clock = setInterval(render, 5000);
      loadCatalog().then((c) => { learnKinds(c.agents); queue(); }).catch(() => { /* se muestra el identificador */ });
      render();
      try {
        const mod = await import('/app/office/index.js');
        if (destroyed) return;
        engine = mod.createOffice(canvas, {
          onSelect: (id) => select(id, { fromCanvas: true }),
          reducedMotion: matchMedia('(prefers-reduced-motion: reduce)').matches,
        });
        if (office) engine.setOffice({ ...office, guided });
        engine.setAgents([...agents.values()]);
        if (selected) engine.select(selected);
      } catch (err) {
        console.error(err);
        if (destroyed) return;
        canvas.hidden = true;
        zoom.hidden = true;
        stage.append(h('p', { class: 'stage-error' }, 'No pudimos dibujar la oficina en este navegador. El panel sigue mostrando a tus agentes en vivo.'));
      }
    },
    destroy() {
      destroyed = true;
      document.removeEventListener('keydown', onKey);
      clearInterval(clock);
      stop?.();
      engine?.destroy();
    },
  };
}
