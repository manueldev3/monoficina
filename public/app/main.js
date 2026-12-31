import { h, fill, icon, notice, prefs, announce } from './ui.js';
import { api, liveSource } from './api.js';
import { demoSource } from './demo.js';
import { officeView } from './view-office.js';
import { buildView } from './view-build.js';
import { connectView } from './view-connect.js';
import { officeSettings } from './view-settings.js';
import { openSessions } from './sessions-panel.js';

const main = document.getElementById('main');
const bar = document.getElementById('bar');
let leave = null;      // limpia la vista actual
let turn = 0;          // descarta respuestas de una ruta anterior
let firstPaint = true;

export const go = (hash) => { location.hash = hash; };

document.getElementById('skip').addEventListener('click', () => main.focus());

function drawBar({ offices = [], currentId = null, section = null, token = null } = {}) {
  const demo = section === 'demo';
  const picker = offices.length > 0 && h('label', { class: 'picker' },
    h('span', { class: 'sr' }, 'Oficina'),
    h('select', { onchange: (e) => go(`#/oficina/${encodeURIComponent(e.target.value)}`) },
      !currentId && h('option', { value: '', disabled: true, selected: true }, 'Ir a una oficina'),
      offices.map((o) => h('option', { value: o.id, selected: o.id === currentId }, o.name))));
  const link = (href, name, label, active) => h('a', { href, class: 'bar-link', 'aria-current': active ? 'page' : null, 'aria-label': label, title: label },
    icon(name), h('span', null, label));
  fill(bar,
    h('a', { href: '/', class: 'brand', 'aria-label': 'Monoficina, página de inicio' },
      h('img', { src: '/favicon.svg', width: 28, height: 28, alt: '' }), h('span', null, 'Monoficina')),
    picker,
    demo && h('p', { class: 'demo-tag' }, 'Demo: datos simulados'),
    h('nav', { class: 'bar-nav', 'aria-label': 'Principal' },
      currentId && link(`#/oficina/${encodeURIComponent(currentId)}/conectar`, 'plug', 'Conectar agente', section === 'connect'),
      demo
        ? h('a', { href: '/instalar/', class: 'btn primary' }, 'Montar mi oficina')
        : link('/instalar/', 'plus', 'Nueva oficina', false),
      currentId && token !== null && h('button', {
        type: 'button', class: 'bar-link', 'aria-label': 'Ajustes de la oficina', title: 'Ajustes de la oficina',
        onclick: () => officeSettings(offices.find((o) => o.id === currentId), route, go),
      }, icon('gear'))));
}

function show(view, title) {
  main.className = view.className || '';
  fill(main, view.el);
  leave = view.destroy || null;
  document.title = `${title} · Monoficina`;
  if (!firstPaint) main.focus({ preventScroll: true });
  firstPaint = false;
  main.scrollTop = 0;
  window.scrollTo(0, 0);
  view.ready?.();
}

function showNotice(options, title = options.title) {
  show({ el: notice(options), className: 'page' }, title);
}

function showError(err) {
  if (err.status === 404) {
    prefs.set('office', '');
    showNotice({ title: 'Esta oficina ya no existe', text: 'Pudo borrarse desde otra pestaña.', face: 'support',
      actions: [h('a', { class: 'btn primary', href: '#/' }, 'Ver mis oficinas')] });
    return;
  }
  showNotice({ title: 'No pudimos abrir esto', text: err.message, face: 'devops',
    actions: [h('button', { type: 'button', class: 'btn primary', onclick: route }, 'Volver a intentar'), h('a', { class: 'btn', href: '#/demo' }, 'Ver demo')] }, 'Sin conexión');
}

function decode(part) {
  try { return decodeURIComponent(part); } catch { return part; }
}

async function route() {
  const mine = ++turn;
  const stale = () => mine !== turn;
  leave?.();
  leave = null;
  document.querySelectorAll('dialog').forEach((d) => d.close());
  const [path, query] = location.hash.replace(/^#\/?/, '').split('?');
  const parts = path.split('/').filter(Boolean).map(decode);
  const params = new URLSearchParams(query || '');

  if (parts[0] === 'demo') {
    drawBar({ section: 'demo' });
    show(officeView({ source: demoSource(), demo: true }), 'Demo');
    return;
  }

  fill(main, h('p', { class: 'loading' }, parts[0] === 'armar' ? 'Buscando agentes y modelos…' : 'Abriendo la oficina…'));
  main.className = 'page';

  if (parts[0] === 'armar') {
    const offices = await api.offices().catch(() => []);
    if (stale()) return;
    drawBar({ offices, section: 'build' });
    try {
      const view = await buildView({ explore: parts[1] === 'plantillas', templateId: params.get('plantilla') });
      if (stale()) return;
      show(view, 'Armar oficina');
    } catch (err) { if (!stale()) showError(err); }
    return;
  }

  try {
    const offices = await api.offices();
    if (stale()) return;
    if (parts[0] !== 'oficina' || !parts[1]) {
      if (offices.length) {
        const last = offices.find((o) => o.id === prefs.get('office', '')) || offices[0];
        location.replace(`#/oficina/${encodeURIComponent(last.id)}`);
        return;
      }
      drawBar({});
      showNotice({
        title: 'Tu oficina todavía está vacía',
        text: 'Cuéntanos tu proyecto, elige a tu equipo y abre tu propia IA. Verás a cada agente trabajar aquí, en su escritorio.',
        actions: [h('a', { class: 'btn primary', href: '/instalar/' }, 'Montar mi oficina'), h('button', { type: 'button', class: 'btn', onclick: () => openSessions().catch(showError) }, 'Traer mis sesiones abiertas'), h('a', { class: 'btn', href: '#/demo' }, 'Ver demo')],
      }, 'Bienvenida');
      return;
    }
    const id = parts[1];
    const connecting = parts[2] === 'conectar';
    drawBar({ offices, currentId: id, section: connecting ? 'connect' : 'office', token: '' });
    const [data, health] = await Promise.all([api.office(id), connecting ? api.health() : null]);
    if (stale()) return;
    prefs.set('office', id);
    const source = liveSource(id);
    const gone = () => showErrorGone(mine);
    show(connecting
      ? connectView({ data, source, health, seatId: params.get('puesto'), gone })
      : officeView({ source, data, gone }), connecting ? `Conectar · ${data.office.name}` : data.office.name);
  } catch (err) { if (!stale()) { drawBar({}); showError(err); } }
}

function showErrorGone(mine) {
  if (mine !== turn) return;
  leave?.();
  drawBar({});
  showError({ status: 404 });
  announce('La oficina ya no existe');
}

window.addEventListener('hashchange', route);
route();
