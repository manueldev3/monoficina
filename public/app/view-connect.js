import { h, fill, setText, portrait, ROLE_LABEL, roleLabel, STATE_LABEL, copyText, toast, announce, plural } from './ui.js';
import { api, loadCatalog } from './api.js';
import { occupancy } from './seats.js';
import { sessionsPanel } from './sessions-panel.js';
import { buildSnippet, cleanName, slug, uniqueId } from './snippets.js';

const CONNECTORS = [['claude-code', 'Claude Code'], ['node', 'Node'], ['python', 'Python'], ['http', 'HTTP']];
const EXTRA = 'extra';
const HIDDEN_TOKEN = 'mon_••••••••';
const EVENTS = [
  ['task.start', 'empieza una tarea'], ['thinking', 'está pensando'], ['tool.start', 'usa una herramienta (agrega tool y activity)'],
  ['tool.end', 'dejó de usarla'], ['message', 'habla con otro agente (agrega to)'], ['waiting', 'necesita que respondas'],
  ['error', 'algo falló'], ['task.done', 'terminó'], ['agent.offline', 'se va'],
];

export function connectView({ data, source, health, seatId, gone }) {
  let { office, token } = data;
  const agents = new Map(data.agents.map((a) => [a.id, a]));
  const officeHref = `#/oficina/${encodeURIComponent(office.id)}`;
  const windows = /^win/i.test(navigator.userAgentData?.platform || navigator.platform || '');
  let revealed = false;
  let catalog = null;
  let target = null;
  let live = 'connecting';
  let destroyed = false;
  let stop = null;

  // --- Lista de puestos ---
  const progress = h('p', { class: 'muted' });
  const nav = h('div', { class: 'seat-nav', role: 'group', 'aria-label': 'Puestos' });
  const navRows = new Map();
  function buildNav() {
    navRows.clear();
    const make = (id, title, face) => {
      const status = h('span');
      const button = h('button', { type: 'button', onclick: () => {
        choose(id);
        guide.focus({ preventScroll: true });
        if (matchMedia('(max-width: 980px)').matches) guide.scrollIntoView();
      } }, portrait(face, 2), h('span', { class: 'nav-text' }, h('strong', null, title), status));
      navRows.set(id, { button, status });
      if (id !== EXTRA) button.dataset.face = '';
      return button;
    };
    fill(nav, office.seats.map((s) => make(s.id, s.label || roleLabel(s.role), { id: s.id, role: s.role })),
      make(EXTRA, 'Otro agente', { id: EXTRA, role: 'generalist' }));
  }

  // --- Guía ---
  const guide = h('div', { class: 'guide', tabindex: '-1' });
  const signal = h('section', { class: 'signal', role: 'status' });
  let signalKey = null;
  const snippetBox = h('div');
  const steps = h('div', { class: 'guide' });

  function arrivedFor(t) {
    if (t.id === EXTRA) return [...agents.values()].find((a) => !t.known.has(a.id)) || null;
    return occupancy(office, agents).get(t.id) || null;
  }

  function choose(id) {
    const seat = office.seats.find((s) => s.id === id) || null;
    const kind = seat && catalog?.agents.find((a) => a.id === seat.agentKindId);
    target = {
      id: seat ? seat.id : EXTRA, seat, kind, role: seat?.role || 'generalist',
      name: seat ? seat.label || roleLabel(seat.role) : 'Mi agente',
      connector: kind?.connector || 'claude-code', projectDir: '', known: new Set(agents.keys()),
    };
    signalKey = null;
    signal.classList.remove('arrived');
    drawGuide();
    update();
  }

  function values(shownToken) {
    const others = office.seats.filter((s) => s.id !== target.id).map((s) => slug(s.label || roleLabel(s.role)));
    const name = cleanName(target.name) || roleLabel(target.role);
    const ownKind = target.kind && target.kind.connector === target.connector;
    return {
      url: location.origin, token: shownToken, role: target.role, name, id: uniqueId(name, new Set([...others, ...target.known])),
      model: target.seat?.modelId || null, kind: ownKind ? target.kind.kind : null,
      connectorsPath: health.connectorsPath, projectDir: target.projectDir.trim(), windows,
    };
  }

  function drawSnippet() {
    const { title, code } = buildSnippet(target.connector, values(revealed ? token : HIDDEN_TOKEN));
    fill(snippetBox, h('div', { class: 'snippet' },
      h('div', { class: 'snippet-head' }, h('span', null, title), h('button', { type: 'button', onclick: async (e) => {
        const button = e.currentTarget;
        const ok = await copyText(buildSnippet(target.connector, values(token)).code);
        if (ok) { setText(button, 'Copiado'); setTimeout(() => setText(button, 'Copiar'), 2000); } else toast('No se pudo copiar. Muestra el token y copia el texto a mano.');
      } }, 'Copiar')),
      h('pre', { class: target.connector === 'claude-code' ? 'wrap' : null, tabindex: '0', 'aria-label': `Instrucciones: ${title}` }, h('code', null, code))));
  }

  const howTo = {
    'claude-code': () => [
      h('p', null, 'Ejecuta este comando en la carpeta del proyecto donde usas Claude Code, o escribe arriba su ruta. Agrega los avisos a la configuración de ese proyecto y conserva lo que ya tengas.'),
      snippetBox,
      h('p', { class: 'honest' }, h('strong', null, 'No subas ese archivo a git. '), h('code', null, '.claude/settings.local.json'), ' y su respaldo contendrán el token de tu oficina.'),
      h('p', { class: 'muted' }, 'Las sesiones que ya tengas abiertas en ese proyecto entran con su siguiente acción. Cada sesión entra como un monito; sus subagentes también. Requiere Claude Code 2.1.139 o posterior.')],
    node: () => [h('p', null, 'Agrega esto al programa de tu agente y llama a cada función cuando ocurra de verdad.'), snippetBox],
    python: () => [h('p', null, 'Agrega esto al programa de tu agente y llama a cada función cuando ocurra de verdad.'), snippetBox],
    http: () => [
      h('p', null, 'Sirve para cualquier agente capaz de hacer una petición web. Prueba con este comando y luego envía un aviso cada vez que cambie lo que hace.'), snippetBox,
      h('details', { class: 'workflow' }, h('summary', null, 'Tipos de aviso que puedes enviar'),
        h('dl', { class: 'facts' }, EVENTS.map(([type, text]) => h('div', null, h('dt', null, h('code', null, type)), h('dd', null, text)))))],
  };

  function drawSteps() {
    const manual = target.kind?.connectionStatus === 'manual' && target.kind.connector === target.connector;
    fill(steps,
      target.connector === 'claude-code' && h('div', { class: 'field' }, h('label', { for: 'project-dir' }, 'Carpeta del proyecto (opcional)'),
        h('input', { type: 'text', id: 'project-dir', value: target.projectDir, placeholder: windows ? 'C:\\proyectos\\mi-app' : '/Users/tu-nombre/mi-app', autocomplete: 'off', spellcheck: 'false',
          oninput: (e) => { target.projectDir = e.target.value; drawSnippet(); } })),
      h('section', null, h('h3', null, 'Copia y pega'),
        manual && h('p', { class: 'honest' }, `Monoficina no trae un conector automático para ${target.kind.name}: tendrás que enviar los avisos desde tu propio programa o sus extensiones.`),
        howTo[target.connector]()));
    drawSnippet();
  }

  const tokenCode = h('code');
  const tokenBox = h('div');
  function drawToken() {
    setText(tokenCode, revealed ? token : HIDDEN_TOKEN);
    const rotate = h('button', { type: 'button', class: 'btn', onclick: () => {
      const cancel = h('button', { type: 'button', class: 'btn', onclick: drawToken }, 'Conservar el actual');
      fill(tokenBox, h('div', { class: 'danger-confirm' },
        h('p', null, 'El token actual dejará de servir y los agentes ya conectados no podrán avisar hasta que repitas su conexión.'),
        h('div', { class: 'row' }, h('button', { type: 'button', class: 'btn danger', onclick: async (e) => {
          e.currentTarget.disabled = true;
          try { token = await api.rotateToken(office.id); toast('Token cambiado. Vuelve a copiar las instrucciones.'); drawSnippet(); } catch (err) { toast(err.message); }
          drawToken();
        } }, 'Cambiar token'), cancel)));
      cancel.focus();
    } }, 'Cambiar token');
    fill(tokenBox, h('div', { class: 'token' }, tokenCode,
      h('button', { type: 'button', class: 'btn', onclick: () => { revealed = !revealed; drawToken(); drawSnippet(); tokenBox.querySelector('button').focus(); } }, revealed ? 'Ocultar token' : 'Mostrar token'),
      h('button', { type: 'button', class: 'btn', onclick: async () => toast(await copyText(token) ? 'Token copiado' : 'No se pudo copiar') }, 'Copiar token'), rotate));
  }

  function drawGuide() {
    const nameInput = h('input', { type: 'text', id: 'agent-name', maxlength: 60, value: target.name, autocomplete: 'off', oninput: (e) => { target.name = e.target.value; drawSnippet(); } });
    const roleField = target.id === EXTRA && h('div', { class: 'field' }, h('label', { for: 'agent-role' }, 'Rol'),
      h('select', { id: 'agent-role', onchange: (e) => { target.role = e.target.value; drawSnippet(); } },
        Object.entries(ROLE_LABEL).map(([id, label]) => h('option', { value: id, selected: id === target.role }, label))));
    const model = catalog?.models.find((m) => m.id === target.seat?.modelId);
    const plan = [target.kind?.name, model?.name].filter(Boolean).join(' con ');
    drawToken();
    fill(guide,
      h('header', null, h('h2', null, target.id === EXTRA ? 'Otro agente' : target.seat.label || roleLabel(target.role)),
        plan && h('p', { class: 'muted' }, `Sugerencia para este puesto: ${plan}. Puedes conectar otro.`)),
      signal,
      h('fieldset', null, h('legend', null, '¿Cómo funciona tu agente?'), h('div', { class: 'segmented' },
        CONNECTORS.map(([id, label]) => h('label', null, h('input', { type: 'radio', name: 'connector', value: id, checked: id === target.connector, onchange: () => { target.connector = id; drawSteps(); } }), h('span', null, label))))),
      h('div', { class: 'guide-fields' }, h('div', { class: 'field' }, h('label', { for: 'agent-name' }, 'Nombre en la oficina'), nameInput), roleField),
      steps,
      h('section', null, h('h3', null, 'Token de la oficina'),
        h('p', { class: 'muted' }, 'Ya va incluido al copiar las instrucciones. Trátalo como una contraseña.'), tokenBox));
    drawSteps();
  }

  function drawSignal() {
    const agent = arrivedFor(target);
    const taken = occupancy(office, agents);
    const next = office.seats.find((s) => !taken.has(s.id));
    const key = agent ? `${agent.id}|${agent.name}|${agent.state}|${next?.id}` : live;
    if (key === signalKey) return;
    const arrivedNow = agent && signalKey !== null && !signal.classList.contains('arrived');
    signalKey = key;
    signal.classList.toggle('arrived', Boolean(agent));
    if (!agent) {
      fill(signal, h('span', { class: 'pulse', 'aria-hidden': 'true' }, h('i'), h('i'), h('i')),
        h('div', null, h('strong', null, live === 'retrying' ? 'Se perdió la conexión con Monoficina. Reconectando…' : 'Esperando la primera señal…'),
          h('span', { class: 'muted' }, 'Esto cambia solo en cuanto tu agente envíe un aviso.')));
      return;
    }
    fill(signal, portrait(agent, 3), h('div', null,
      h('strong', null, `${agent.name} ya está en la oficina`),
      h('span', { class: `state is-${agent.state}` }, STATE_LABEL[agent.state] || agent.state),
      h('div', { class: 'row' }, h('a', { class: 'btn primary', href: officeHref }, 'Ver la oficina'),
        next && h('button', { type: 'button', class: 'btn', onclick: () => { choose(next.id); guide.focus(); } }, `Conectar ${next.label || roleLabel(next.role)}`))));
    if (arrivedNow) announce(`${agent.name} ya está en la oficina`);
  }

  function update() {
    if (destroyed || !target) return;
    const taken = occupancy(office, agents);
    for (const [id, row] of navRows) {
      const agent = taken.get(id);
      // Cuando el puesto se ocupa, muestra la cara de quien llegó.
      if (id !== EXTRA && row.button.dataset.face !== (agent?.id || '')) {
        row.button.dataset.face = agent?.id || '';
        const seat = office.seats.find((s) => s.id === id);
        row.button.firstElementChild.replaceWith(portrait(agent || { id, role: seat?.role }, 2));
      }
      row.button.setAttribute('aria-pressed', String(id === target.id));
      row.status.className = agent ? 'ok' : '';
      setText(row.status, agent ? `Conectado: ${agent.name}` : id === EXTRA ? 'Fuera de los puestos previstos' : 'Por conectar');
    }
    setText(progress, office.seats.length ? `${taken.size} de ${plural(office.seats.length, 'puesto conectado', 'puestos conectados')}` : 'Esta oficina no tiene puestos previstos.');
    drawSignal();
  }

  const list = (items) => h('ul', null, items.map((t) => h('li', null, t)));
  const el = h('div', { class: 'connect' },
    h('header', { class: 'page-head' }, h('h1', null, `Conectar agentes a ${office.name}`),
      h('p', null, 'Tus agentes avisan qué están haciendo y Monoficina lo muestra. Desde la oficina nadie les da órdenes.')),
    sessionsPanel(office.id),
    h('div', { class: 'connect-cols' }, h('aside', { class: 'guide' }, progress, nav, h('a', { href: officeHref }, 'Volver a la oficina')),
      h('div', { class: 'guide' }, guide,
        h('section', { class: 'privacy', 'aria-labelledby': 'privacy-title' }, h('h3', { id: 'privacy-title' }, 'Qué sabe Monoficina de tu agente'),
          h('div', { class: 'privacy-cols' },
            h('div', null, h('strong', null, 'Recibe'), list(['Nombre, rol y modelo', 'Qué hace y con qué herramienta', 'Nombre del archivo, sin su ruta', 'Cantidad de tokens, si el agente la informa'])),
            h('div', { class: 'not' }, h('strong', null, 'No recibe'), list(['Tus mensajes ni las respuestas', 'Código ni contenido de archivos', 'Comandos completos ni sus resultados', 'Claves de tus proveedores']))),
          h('p', { class: 'muted' }, 'Con Node, Python o HTTP tú decides qué escribes en “detail”: pon solo una descripción corta. Todo se guarda en tu computadora.')))));

  buildNav();
  return {
    el,
    className: 'page',
    async ready() {
      stop = source.start({
        snapshot(d) { office = d.office; agents.clear(); d.agents.forEach((a) => agents.set(a.id, a)); update(); },
        agent(a) { agents.set(a.id, a); update(); },
        event() {},
        removed(id) { agents.delete(id); update(); },
        office(o) {
          const changed = JSON.stringify(o.seats) !== JSON.stringify(office.seats);
          office = o;
          if (changed) {
            buildNav();
            if (target?.seat && !o.seats.some((s) => s.id === target.id)) choose(EXTRA);
          }
          update();
        },
        status(s) { live = s; if (target) drawSignal(); },
        gone,
      });
      catalog = await loadCatalog().catch(() => null);
      if (destroyed) return;
      const taken = occupancy(office, agents);
      const wanted = office.seats.find((s) => s.id === seatId) || office.seats.find((s) => !taken.has(s.id));
      choose(wanted ? wanted.id : EXTRA);
    },
    destroy() { destroyed = true; stop?.(); },
  };
}
