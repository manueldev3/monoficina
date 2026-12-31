import { h, fill, icon, portrait, roleLabel, formatDate, extLink, plural, toast, announce } from './ui.js';
import { api, loadCatalog } from './api.js';

const PRIORITIES = [['balanced', 'Equilibrio'], ['quality', 'Máxima calidad'], ['cost', 'Menor costo']];
const SIZES = [['solo', 'Lo mínimo'], ['small', 'Equipo pequeño'], ['full', 'Equipo completo']];
const TIER = { top: 'alta capacidad', balanced: 'equilibrado', fast: 'rápido', open: 'abierto' };

const usd = new Intl.NumberFormat('es-MX', { minimumFractionDigits: 0, maximumFractionDigits: 3 });
function priceText(model) {
  if (typeof model?.price?.input !== 'number' || typeof model.price.output !== 'number') return 'Precio sin confirmar';
  return `USD ${usd.format(model.price.input)} de entrada y ${usd.format(model.price.output)} de salida por millón de tokens`;
}

export async function buildView({ explore, templateId }) {
  const catalog = await loadCatalog();
  const { isCompatible } = catalog;
  const modelById = new Map(catalog.models.map((m) => [m.id, m]));
  const agentById = new Map(catalog.agents.map((a) => [a.id, a]));
  const result = h('section', { class: 'plan', 'aria-label': 'Equipo sugerido', tabindex: '-1' });

  const tab = (href, label, active) => h('a', { href, 'aria-current': active ? 'page' : null }, label);
  const head = h('header', { class: 'page-head' },
    h('h1', null, 'Arma tu oficina'),
    h('p', null, 'Te decimos qué agentes y modelos convienen. Aquí la conexión es manual, para agentes que ya tienes funcionando.'),
    h('p', null, h('a', { href: '/instalar/' }, 'Prefiero el instalador paso a paso')),
    h('nav', { class: 'paths', 'aria-label': 'Cómo empezar' },
      tab('#/armar', 'Describir mi proyecto', !explore), tab('#/armar/plantillas', 'Explorar plantillas', explore)));

  function templateSeats(template) {
    return template.seats.map((s) => ({ ...s, model: modelById.get(s.modelId) || null, agent: agentById.get(s.agentKindId) || null, alternatives: [] }));
  }

  // --- Plan editable ---
  function showPlan({ template, seats, reasons = [], confidence = 'high', openOnly = false, intro }) {
    const plan = seats.map((s, i) => ({ ...s, id: s.id || `puesto-${i + 1}` }));
    const nameInput = h('input', { type: 'text', id: 'new-name', maxlength: 80, required: true, value: template?.name || 'Mi oficina' });
    const error = h('p', { class: 'form-error', role: 'alert', hidden: true });
    const create = h('button', { class: 'btn primary' }, 'Crear oficina');
    const count = h('p', { class: 'muted' });
    const rows = h('ol', { class: 'seats' });

    const refresh = () => {
      count.textContent = plan.length ? `${plural(plan.length, 'escritorio', 'escritorios')} por conectar` : 'Deja al menos un puesto para crear la oficina.';
      create.disabled = plan.length === 0;
    };

    function seatRow(seat) {
      const facts = h('p', { class: 'seat-facts' });
      const alts = h('p', { class: 'seat-alts' });
      const label = seat.label || roleLabel(seat.role);
      const pool = openOnly ? catalog.models.filter((m) => m.openWeights) : catalog.models;
      const usable = catalog.agents.filter((a) => pool.some((m) => isCompatible(a, m)));
      const suggested = [seat.model, ...(seat.alternatives || [])].filter(Boolean).map((m) => m.id);
      const note = h('p', { class: 'seat-note', role: 'status', hidden: true });

      const option = (item, current, extra) => h('option', { value: item.id, selected: item.id === current }, extra ? `${item.name} (${extra})` : item.name);
      const group = (name, items, draw) => items.length > 0 && h('optgroup', { label: name }, items.map(draw));

      const agentSelect = h('select', { id: `agent-${seat.id}`, onchange: (e) => {
        seat.agent = agentById.get(e.target.value) || null;
        const before = seat.model;
        note.hidden = true;
        if (!isCompatible(seat.agent, before)) {
          seat.model = closestModel(before);
          note.textContent = before && seat.model ? `Cambiamos el modelo a ${seat.model.name}: ${seat.agent.name} no usa ${before.name}.` : '';
          note.hidden = !note.textContent;
        }
        drawModels();
        describe();
      } });
      const byRole = (a) => a.roles.includes(seat.role);
      fill(agentSelect, !seat.agent && h('option', { value: '', selected: true, disabled: true }, 'Sin elegir'),
        group(`Para ${roleLabel(seat.role).toLowerCase()}`, usable.filter(byRole), (a) => option(a, seat.agent?.id)),
        group('Otros agentes', usable.filter((a) => !byRole(a)), (a) => option(a, seat.agent?.id)));

      const modelSelect = h('select', { id: `model-${seat.id}`, onchange: (e) => { seat.model = modelById.get(e.target.value) || null; note.hidden = true; describe(); } });
      const compatible = () => pool.filter((m) => !seat.agent || isCompatible(seat.agent, m));
      /** El modelo compatible más parecido: mismo nivel y adecuado para el rol. */
      function closestModel(previous) {
        const score = (m) => (previous && (m.lineup || m.tier) === (previous.lineup || previous.tier) ? 2 : 0) + (m.bestFor.includes(seat.role) ? 1 : 0);
        return compatible().sort((a, b) => score(b) - score(a))[0] || null;
      }
      function drawModels() {
        const list = compatible();
        const near = list.filter((m) => suggested.includes(m.id) || m.bestFor.includes(seat.role));
        fill(modelSelect, !seat.model && h('option', { value: '', selected: true, disabled: true }, 'Sin elegir'),
          group('Adecuados para este puesto', near, (m) => option(m, seat.model?.id, TIER[m.tier])),
          group('Otros compatibles', list.filter((m) => !near.includes(m)), (m) => option(m, seat.model?.id, TIER[m.tier])));
      }

      function describe() {
        const m = seat.model;
        fill(facts,
          m && [priceText(m), '. ', m.priceNote && `${m.priceNote.replace(/\.$/, '')}. `,
            extLink(m.source, `Fuente: ${m.provider}`),
            m.priceSource && [', ', extLink(m.priceSource, 'precio')], m.weightsSource && [', ', extLink(m.weightsSource, 'pesos')], '. '],
          seat.agent && [extLink(seat.agent.url, `Conocer ${seat.agent.name}`),
            seat.agent.connectionStatus === 'manual' ? ': requiere conexión manual.' : ': se conecta con un comando.']);
        const list = suggested.filter((id) => id !== m?.id).map((id) => modelById.get(id)).filter((x) => x && isCompatible(seat.agent, x));
        alts.hidden = list.length === 0;
        fill(alts, 'También funciona: ', list.map((x, i) => [i > 0 && ', ', h('button', { type: 'button', class: 'link', onclick: () => {
          seat.model = x; note.hidden = true; modelSelect.value = x.id; describe(); modelSelect.focus();
        } }, x.name)]));
      }
      drawModels();
      describe();

      const row = h('li', { class: 'seat' },
        portrait({ id: seat.id, role: seat.role }, 3),
        h('div', { class: 'seat-main' },
          h('div', { class: 'seat-title' }, h('h3', null, label),
            h('span', { class: 'muted' }, [seat.label && seat.label !== roleLabel(seat.role) ? roleLabel(seat.role) : null, seat.essential ? 'esencial' : 'opcional'].filter(Boolean).join(', '))),
          seat.why && h('p', null, seat.why),
          h('div', { class: 'seat-picks' },
            h('div', { class: 'field' }, h('label', { for: agentSelect.id }, 'Agente'), agentSelect),
            h('div', { class: 'field' }, h('label', { for: modelSelect.id }, 'Modelo'), modelSelect)),
          note, facts, alts),
        h('button', { type: 'button', class: 'icon-btn', 'aria-label': `Quitar ${label}`, title: 'Quitar puesto', onclick: () => {
          const at = plan.indexOf(seat);
          plan.splice(at, 1);
          const undo = h('li', { class: 'seat-removed' }, h('span', null, `Quitaste ${label}.`),
            h('button', { type: 'button', class: 'link', onclick: () => { plan.splice(Math.min(at, plan.length), 0, seat); undo.replaceWith(row); refresh(); row.querySelector('.icon-btn').focus(); } }, 'Deshacer'));
          row.replaceWith(undo);
          undo.querySelector('button').focus();
          refresh();
        } }, icon('close')));
      return row;
    }

    fill(rows, plan.map(seatRow));
    refresh();
    const [modelsDate, agentsDate] = [catalog.modelsVerifiedAt, catalog.agentsVerifiedAt].map((d) => formatDate(d) || 'día indicado en cada fuente');
    const verified = modelsDate === agentsDate ? `Modelos, precios y agentes verificados el ${modelsDate}.` : `Modelos y precios verificados el ${modelsDate}; agentes, el ${agentsDate}.`;
    const form = h('form', { onsubmit: async (e) => {
      e.preventDefault();
      error.hidden = true;
      const name = nameInput.value.trim();
      if (!name) { error.textContent = 'Escribe un nombre para la oficina.'; error.hidden = false; nameInput.focus(); return; }
      create.disabled = true;
      create.textContent = 'Creando…';
      try {
        const { office } = await api.createOffice({
          name, templateId: template?.id || null,
          seats: plan.map((s) => ({ id: s.id, role: s.role, label: s.label || roleLabel(s.role), agentKindId: s.agent?.id || null, modelId: s.model?.id || null })),
        });
        toast('Oficina creada. Ahora conecta a tu equipo.');
        location.hash = `#/oficina/${encodeURIComponent(office.id)}/conectar`;
      } catch (err) {
        error.textContent = err.message;
        error.hidden = false;
        create.disabled = false;
        create.textContent = 'Crear oficina';
      }
    } },
    h('header', { class: 'plan-head' }, h('h2', null, template?.name || 'Equipo sugerido'), h('p', null, intro || template?.description)),
    confidence === 'low' && h('p', { class: 'honest' }, h('strong', null, 'No estamos seguros de haber entendido tu proyecto.'),
      ' Tómalo como un punto de partida: elige el tipo de proyecto, agrega detalles o cambia los puestos a mano.'),
    reasons.length > 0 && h('ul', { class: 'reasons' }, reasons.map((r) => h('li', null, r))),
    rows,
    template?.workflow?.length > 0 && h('details', { class: 'workflow' }, h('summary', null, 'Cómo se reparten el trabajo'), h('ol', null, template.workflow.map((w) => h('li', null, w)))),
    h('p', { class: 'muted small' }, `${verified} Pueden haber cambiado: confirma en cada fuente antes de contratar.`),
    h('div', { class: 'plan-foot' },
      h('div', { class: 'field' }, h('label', { for: 'new-name' }, 'Nombre de la oficina'), nameInput),
      h('div', { class: 'plan-create' }, create, count), error));
    fill(result, form);
    result.classList.add('ready');
  }

  function revealPlan() {
    result.focus({ preventScroll: true });
    result.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    announce('Equipo sugerido listo');
  }

  // --- Camino 1: describir ---
  function describeForm() {
    const text = h('textarea', { id: 'project', rows: 5, maxlength: 2000, placeholder: 'Ejemplo: una tienda en línea para una panadería, con pagos y reparto a domicilio' });
    const type = h('select', { id: 'type' }, h('option', { value: '' }, 'Detectar por la descripción'), catalog.projectTypes.map((t) => h('option', { value: t.id }, t.label)));
    const radios = (name, legend, options, initial) => h('fieldset', null, h('legend', null, legend), h('div', { class: 'segmented' },
      options.map(([value, label]) => h('label', null, h('input', { type: 'radio', name, value, checked: value === initial }), h('span', null, label)))));
    const open = h('input', { type: 'checkbox', name: 'open' });
    const error = h('p', { class: 'form-error', role: 'alert', hidden: true });
    return h('form', { class: 'brief', onsubmit: (e) => {
      e.preventDefault();
      const values = new FormData(e.target);
      error.hidden = true;
      if (!text.value.trim() && !type.value) {
        error.textContent = 'Describe el proyecto o elige un tipo para poder sugerirte un equipo.';
        error.hidden = false; text.focus(); return;
      }
      try {
        const rec = catalog.recommend({
          text: text.value.trim(), projectType: type.value || undefined, priority: values.get('priority'), teamSize: values.get('size'), openOnly: open.checked,
        }, catalog);
        showPlan({ ...rec, openOnly: open.checked });
        revealPlan();
      } catch (err) {
        console.error(err);
        error.textContent = 'No pudimos armar la sugerencia. Prueba con otro tipo de proyecto o explora las plantillas.';
        error.hidden = false;
      }
    } },
    h('div', { class: 'field' }, h('label', { for: 'project' }, '¿Qué quieres lograr?'), text, h('p', { class: 'muted small' }, 'Se analiza en tu navegador; no se envía a ningún lado.')),
    h('div', { class: 'field' }, h('label', { for: 'type' }, 'Tipo de proyecto'), type),
    radios('priority', '¿Qué te importa más?', PRIORITIES, 'balanced'),
    radios('size', 'Tamaño del equipo', SIZES, 'small'),
    h('label', { class: 'check' }, open, h('span', null, 'Usar solo modelos abiertos')),
    error,
    h('button', { class: 'btn primary' }, 'Sugerir equipo'));
  }

  // --- Camino 2: plantillas ---
  function chooseTemplate(template) {
    showPlan({ template, seats: templateSeats(template) });
    revealPlan();
  }
  const templateList = () => h('ul', { class: 'templates' }, catalog.templates.map((t) => h('li', null,
    h('button', { type: 'button', class: 'template', onclick: (e) => {
      e.currentTarget.closest('ul').querySelectorAll('.template').forEach((b) => b.setAttribute('aria-pressed', String(b === e.currentTarget)));
      chooseTemplate(t);
    }, 'aria-pressed': String(t.id === templateId) },
    h('span', { class: 'template-text' }, h('strong', null, t.name), h('span', null, t.tagline)),
    h('span', { class: 'crew' }, t.seats.map((s) => portrait({ id: s.id, role: s.role }, 2)), h('span', { class: 'sr' }, plural(t.seats.length, 'puesto', 'puestos')))))));

  const placeholder = h('div', { class: 'plan-empty' }, portrait({ id: 'guia', role: 'planner' }, 4),
    h('p', null, explore ? 'Elige una plantilla para ver sus puestos, agentes y modelos.' : 'Aquí aparecerá el equipo sugerido, puesto por puesto. Podrás cambiar todo antes de crear la oficina.'));
  fill(result, placeholder);

  const picked = catalog.templates.find((t) => t.id === templateId);
  return {
    el: h('div', { class: 'build' }, head, h('div', { class: 'build-cols' }, explore ? templateList() : describeForm(), result)),
    className: 'page',
    ready() { if (picked && explore) chooseTemplate(picked); },
  };
}
