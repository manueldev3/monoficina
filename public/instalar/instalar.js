// Instalador paso a paso. La persona elige; Monoficina prepara la carpeta y abre su IA.
import { h, fill, toast, portrait, announce, extLink, prefs } from '/app/ui.js';
import { api, setupApi, loadCatalog, liveSource } from '/app/api.js';
import { creditLine, hireBlock } from '/app/credit.js';
import { openAiBlock } from '/app/open-ai.js';
import { openSessions } from '/app/sessions-panel.js';
import { AREAS, areaOf, economicModel, specialistsFor } from '/shared/specialists.js';

const STEPS = ['Tu IA', 'Tu proyecto', 'Tu equipo', 'Empezar'];
const stepsEl = document.getElementById('steps');
const root = document.getElementById('step');
const main = document.getElementById('main');

const state = {
  ais: [], chosen: new Set(), lead: null, defaultFolder: '',
  brief: prefs.get('setup.brief', ''), name: '', existing: false, folder: '',
  team: null, teamKey: null, type: '', pmModel: '', unsure: false,
};
let catalog = null;
let first = true;
const aiName = (id) => (id === 'otra' ? 'Otra IA' : state.ais.find((a) => a.id === id)?.name ?? id);

function show(index, title, lead, body, foot) {
  fill(stepsEl, STEPS.map((s, i) => h('li', { class: i < index ? 'done' : null, 'aria-current': i === index ? 'step' : null }, `${i + 1}. ${s}`)));
  fill(root, h('h1', null, title), h('p', { class: 'lead' }, lead), h('div', { class: 'step-body' }, body), foot && h('div', { class: 'step-foot' }, foot));
  document.title = `${title} · Monoficina`;
  if (!first) { main.focus({ preventScroll: true }); scrollTo(0, 0); announce(`Paso ${index + 1} de 4: ${title}`); }
  first = false;
}
const back = (to) => h('button', { type: 'button', class: 'btn', onclick: to }, 'Atrás');
const errorLine = () => h('p', { class: 'form-error', role: 'alert', hidden: true });
const say = (el, text) => { el.textContent = text; el.hidden = !text; };

// --- 1. IA ---
async function detect() {
  const { ais, defaultFolder } = await setupApi.status();
  state.ais = ais;
  state.defaultFolder = defaultFolder;
  const installed = ais.filter((a) => a.installed).map((a) => a.id);
  for (const id of state.chosen) if (id !== 'otra' && !installed.includes(id)) state.chosen.delete(id);
  if (!state.chosen.size && installed.length) state.chosen.add(installed[0]);
}

function stepAi() {
  const installed = state.ais.filter((a) => a.installed);
  const missing = state.ais.filter((a) => !a.installed);
  const error = errorLine();
  const leadBox = h('div', { class: 'field' });
  const drawLead = () => {
    if (!state.chosen.has(state.lead)) state.lead = [...state.chosen][0] ?? null;
    leadBox.hidden = state.chosen.size < 2;
    fill(leadBox, h('label', { for: 'lead' }, '¿Cuál será el PM?'),
      h('select', { id: 'lead', onchange: (e) => { state.lead = e.target.value; } },
        [...state.chosen].map((id) => h('option', { value: id, selected: id === state.lead }, aiName(id)))),
      h('p', { class: 'muted small' }, 'Es con quien vas a hablar. Las demás ayudan en los puestos que tú les des.'));
  };
  const choice = (id, name, note, extra) => h('li', { class: 'choice' },
    h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: state.chosen.has(id), onchange: (e) => {
      if (e.target.checked) state.chosen.add(id); else state.chosen.delete(id);
      drawLead();
    } }), h('span', null, name, note && h('small', null, note))), extra);
  const again = h('button', { type: 'button', class: 'btn', onclick: async () => {
    again.disabled = true; again.textContent = 'Buscando…';
    try { await detect(); stepAi(); } catch (err) { say(error, err.message); again.disabled = false; again.textContent = 'Buscar otra vez'; }
  } }, 'Buscar otra vez');
  const session = (a) => (a.signedIn === true ? h('span', { class: 'ok' }, 'Lista para usar')
    : a.signedIn === false && a.canLogin ? h('button', { type: 'button', class: 'btn', onclick: async () => {
      try {
        const { opened } = await setupApi.login(a.id);
        toast(opened ? 'Termina de entrar en la ventana que se abrió y luego pulsa "Buscar otra vez".' : `Abre ${a.name} por tu cuenta e inicia sesión.`);
      } catch (err) { say(error, err.message); }
    } }, 'Iniciar sesión') : null);
  drawLead();
  show(0, installed.length ? '¿Con qué IA vas a trabajar?' : 'Primero necesitas una IA',
    installed.length
      ? 'Encontramos estas en tu equipo. Usarán tu propia cuenta: Monoficina no incluye ninguna ni cobra por ellas.'
      : 'No encontramos ninguna conocida en este equipo. Instala una de la lista o usa la que ya tengas.',
    [
      h('ul', { class: 'choices' },
        installed.map((a) => choice(a.id, a.name, a.signedIn === false ? 'Falta iniciar sesión.' : a.native ? 'Conexión completa: verás cada acción en vivo.' : 'Avisa a la oficina cuando empieza, espera o termina.', session(a))),
        choice('otra', 'Uso otra IA', 'Un editor, una app u otra herramienta que pueda leer archivos y usar la terminal.')),
      leadBox,
      installed.some((a) => a.id === 'claude') && h('p', null, '¿Ya tienes trabajo en marcha con Claude Code? ', h('button', { type: 'button', class: 'link', onclick: () => openSessions().catch((err) => say(error, err.message)) }, 'Agrega tus sesiones ya comenzadas')),
      missing.length > 0 && h('details', { class: 'missing', open: !installed.length }, h('summary', null, 'IA que puedes instalar'),
        h('ul', null, missing.map((a) => h('li', null, extLink(a.url, `Instrucciones oficiales de ${a.name}`))))),
      error,
    ],
    [again, h('button', { type: 'button', class: 'btn primary', onclick: () => {
      if (!state.chosen.size) return say(error, 'Marca al menos una IA.');
      stepProject();
    } }, 'Continuar')]);
}

// --- 2. Proyecto ---
function stepProject() {
  const error = errorLine();
  const brief = h('textarea', { id: 'brief', rows: 7, maxlength: 4000, value: state.brief, placeholder: 'Ejemplo: quiero una página para mi panadería donde la gente vea el menú, pida pasteles y pague al recoger.', oninput: () => { state.brief = brief.value; prefs.set('setup.brief', brief.value); } });
  const name = h('input', { type: 'text', id: 'name', maxlength: 60, value: state.name, placeholder: 'Mi panadería', autocomplete: 'off', oninput: () => { state.name = name.value; } });
  const folder = h('input', { type: 'text', id: 'folder', value: state.folder, 'aria-label': 'Ruta de la carpeta', placeholder: 'Ruta completa de la carpeta', spellcheck: 'false', oninput: () => { state.folder = folder.value; } });
  const pick = h('button', { type: 'button', class: 'btn', onclick: async () => {
    pick.disabled = true;
    say(error, '');
    try {
      const chosen = await setupApi.pickFolder();
      if (chosen) { folder.value = chosen; state.folder = chosen; }
    } catch (err) { say(error, err.message); }
    pick.disabled = false;
  } }, 'Elegir carpeta');
  const row = h('div', { class: 'folder-row', hidden: !state.existing }, folder, pick);
  const place = (value, label) => h('label', { class: 'check' }, h('input', { type: 'radio', name: 'place', checked: state.existing === value, onchange: () => { state.existing = value; row.hidden = !value; } }), h('span', null, label));
  show(1, '¿Qué quieres crear?', 'Cuéntalo con tus palabras. Tu IA recibirá este texto y te hará preguntas si le falta algo.', [
    h('div', { class: 'field' }, h('label', { for: 'brief' }, 'Tu proyecto'), brief),
    h('div', { class: 'field' }, h('label', { for: 'name' }, 'Nombre'), name),
    h('fieldset', null, h('legend', null, '¿Dónde se guarda?'), h('div', { class: 'radio-list' },
      place(false, `En una carpeta nueva, dentro de ${state.defaultFolder}`), place(true, 'En una carpeta que ya tengo'), row)),
    error,
  ], [back(stepAi), h('button', { type: 'button', class: 'btn primary', onclick: async () => {
    if (!state.brief.trim()) { say(error, 'Escribe qué quieres crear.'); brief.focus(); return; }
    if (!state.name.trim()) { say(error, 'Ponle un nombre al proyecto.'); name.focus(); return; }
    if (state.existing && !state.folder.trim()) { say(error, 'Elige la carpeta del proyecto.'); pick.focus(); return; }
    try { catalog ??= await loadCatalog(); await stepTeam(); } catch (err) { say(error, err.message); }
  } }, 'Sugerir mi equipo')]);
  if (!state.brief) brief.focus();
}

// --- 3. Equipo ---
const COST = { light: 'económico', balanced: 'equilibrado', flagship: 'más capaz, gasta más' };
/** El modelo más económico que suele bastar, dentro de la IA que hace de PM. */
function modelFor(role) {
  const kind = catalog.agents.find((a) => a.id === state.ais.find((x) => x.id === state.lead)?.agentKindId);
  return economicModel(role, catalog.models.filter((m) => !kind || catalog.isCompatible(kind, m)), catalog.priceOf)?.id ?? null;
}

function suggest() {
  const key = JSON.stringify([state.brief.trim(), state.lead, [...state.chosen], state.type]);
  if (key === state.teamKey) return;
  state.teamKey = key;
  const kind = state.ais.find((a) => a.id === state.lead)?.agentKindId;
  const own = catalog.agents.filter((a) => a.id === kind);
  const data = { ...catalog, agents: own.length ? own : catalog.agents };
  const ask = (teamSize) => catalog.recommend({ text: state.brief, projectType: state.type || undefined, priority: 'balanced', teamSize, openOnly: false }, data);
  const picked = ask('full');
  state.unsure = picked.confidence === 'low';
    state.shownType = picked.projectType;
  const { seats } = picked;
  const added = (state.team ?? []).filter((s) => s.id.startsWith('propio-')).map((s) => ({ ...s, ai: state.lead, modelId: modelFor(s.role) }));
  state.pmModel = state.lead === 'claude' ? modelFor('planner') : '';
  const ids = new Set(seats.map((s) => s.id));
  state.team = [
    ...seats.map((s) => ({ id: s.id, role: s.role, label: s.label, why: s.why, on: true, more: false, ai: state.lead, modelId: modelFor(s.role) })),
    ...specialistsFor({ text: state.brief, projectType: picked.projectType, seats })
      .map((s) => ({ ...s, id: ids.has(s.id) ? `${s.id}-extra` : s.id, on: s.suggested, more: !s.suggested, ai: state.lead, modelId: modelFor(s.role) })),
    ...added,
  ];
}

function stepTeam() {
  suggest();
  const error = errorLine();
  const claudeModels = catalog.models.filter((m) => m.provider === 'Anthropic');
  const modelOptions = (current) => [
    ...claudeModels.map((m) => h('option', { value: m.id, selected: m.id === current }, `${m.name} (${COST[m.lineup]})`)),
    h('option', { value: '', selected: !claudeModels.some((m) => m.id === current) }, 'El que ya uso'),
  ];
  const pmPick = state.lead === 'claude' && h('div', { class: 'picks' }, h('div', { class: 'field' }, h('label', { for: 'pm-model' }, 'Modelo'),
    h('select', { id: 'pm-model', onchange: (e) => { state.pmModel = e.target.value; } }, modelOptions(state.pmModel))));
  const count = h('span', { class: 'muted' });
  const refresh = () => {
    const n = state.team.filter((s) => s.on).length + 1;
    count.textContent = n === 1 ? '1 monito en tu oficina' : `${n} monitos en tu oficina`;
  };
  const member = (s) => {
    const picks = h('div', { class: 'picks' });
    const draw = () => fill(picks,
      state.chosen.size > 1 && h('div', { class: 'field' }, h('label', { for: `ai-${s.id}` }, 'Quién lo hace'),
        h('select', { id: `ai-${s.id}`, onchange: (e) => { s.ai = e.target.value; draw(); } }, [...state.chosen].map((id) => h('option', { value: id, selected: id === s.ai }, aiName(id))))),
      s.ai === 'claude' && h('div', { class: 'field' }, h('label', { for: `model-${s.id}` }, 'Modelo'),
        h('select', { id: `model-${s.id}`, onchange: (e) => { s.modelId = e.target.value || null; } },
          modelOptions(s.modelId))),
      s.ai !== 'claude' && s.ai !== 'otra' && s.modelId && s.ai === state.lead && h('p', { class: 'muted small' }, `Modelo sugerido: ${catalog.models.find((m) => m.id === s.modelId)?.name}. Se elige dentro de ${aiName(s.ai)}.`));
    draw();
    picks.hidden = !s.on;
    const row = h('li', { class: `member${s.on ? '' : ' off'}` }, portrait({ id: s.id, role: s.role }, 3), h('div', null,
      h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: s.on, onchange: (e) => { s.on = e.target.checked; row.classList.toggle('off', !s.on); picks.hidden = !s.on; refresh(); } }), h('span', null, s.label)),
      s.why && h('p', { class: 'muted' }, s.why), picks));
    return row;
  };
  refresh();
  const inArea = (area) => state.team.filter((s) => !s.more && areaOf(s) === area);
  const mainRows = AREAS.filter((a) => inArea(a).length).map((a) => h('section', { class: 'area' }, h('h2', null, a.label), h('ul', { class: 'crew-list' }, inArea(a).map(member))));
  const ownRows = h('ul', { class: 'crew-list own' });
  const own = h('input', { type: 'text', id: 'own', maxlength: 200, placeholder: 'Nutrióloga: revisa los ingredientes y alergias', onkeydown: (e) => { if (e.key === 'Enter') { e.preventDefault(); addOwn(); } } });
  function addOwn() {
    const [label, ...rest] = own.value.split(':');
    if (!label.trim()) { own.focus(); return; }
    if (state.team.length >= 30) { say(error, 'Tu equipo ya es muy grande.'); return; }
    let n = 1;
    while (state.team.some((s) => s.id === `propio-${n}`)) n += 1;
    const seat = { id: `propio-${n}`, role: 'generalist', label: label.trim().slice(0, 60), why: rest.join(':').trim() || null, on: true, more: false, ai: state.lead, modelId: modelFor('generalist') };
    state.team.push(seat);
    ownRows.append(member(seat));
    own.value = '';
    refresh();
    toast(`${seat.label} se unió al equipo.`);
  }
  const typeSelect = h('select', { id: 'type', onchange: (e) => { state.type = e.target.value; stepTeam(); } },
    catalog.projectTypes.map((t) => h('option', { value: t.id, selected: t.id === state.shownType }, t.label)));
  const create = h('button', { type: 'button', class: 'btn primary', onclick: async () => {
    create.disabled = true; create.textContent = 'Preparando…'; say(error, '');
    try {
      const { office, project } = await setupApi.prepare({
        name: state.name.trim(), brief: state.brief.trim(), folder: state.existing ? state.folder.trim() : null, lead: state.lead, leadModelId: state.pmModel || null,
        seats: state.team.filter((s) => s.on).map((s) => ({ id: s.id, role: s.role, label: s.label, why: s.why, ai: s.ai, modelId: s.ai === state.lead ? s.modelId : null, modelName: s.ai === state.lead ? catalog.models.find((m) => m.id === s.modelId)?.name : null })),
      });
      prefs.set('office', office.id);
      prefs.set('setup.brief', '');
      history.replaceState(null, '', `#listo/${office.id}`);
      stepStart(office, project);
    } catch (err) { say(error, err.message); create.disabled = false; create.textContent = 'Crear mi oficina'; }
  } }, 'Crear mi oficina');
  show(2, 'Elige a tu equipo', 'Estos son los cargos para que tu proyecto funcione como una empresa. Quita o suma a quien quieras: un puesto solo consume cuando el PM le da trabajo. Cada uno trae el modelo más económico que suele bastarle.', [
    state.unsure && h('p', { class: 'honest' }, h('strong', null, 'No estamos seguros del tipo de proyecto.'), ' Elígelo aquí para darte un mejor equipo.'),
    h('div', { class: 'field' }, h('label', { for: 'type' }, 'Tipo de proyecto'), typeSelect),
    h('ul', { class: 'crew-list' },
      h('li', { class: 'member' }, portrait({ id: 'coordinacion', role: 'planner' }, 3), h('div', null, h('strong', null, 'PM'),
        h('p', { class: 'muted' }, `Es ${aiName(state.lead)}, y con quien vas a hablar. Te presenta un plan, espera tu aprobación, reparte el trabajo y lo revisa.`), pmPick))),
    mainRows,
    h('details', { class: 'missing' }, h('summary', null, 'Agregar especialistas'), h('ul', { class: 'crew-list' }, state.team.filter((s) => s.more).map(member))),
    ownRows,
    h('div', { class: 'field' }, h('label', { for: 'own' }, '¿Falta alguien? Escribe el puesto y qué hará'),
      h('div', { class: 'folder-row' }, own, h('button', { type: 'button', class: 'btn', onclick: addOwn }, 'Agregar puesto'))),
    h('p', { class: 'muted small' }, `Al crear la oficina escribiremos instrucciones en la carpeta .monitos del proyecto${state.chosen.has('claude') ? ' y la configuración del equipo en .claude' : ''}. No se cambia nada más.`),
    error,
  ], [back(stepProject), count, create]);
}

// --- 4. Empezar ---
let stopLive = null;
function stepStart(office, project) {
  const signal = h('p', { class: 'signal', role: 'status' }, 'Esperando a que llegue tu primer monito…');
  const shortcut = h('button', { type: 'button', class: 'btn', onclick: async () => {
    shortcut.disabled = true;
    try { await setupApi.shortcut(); toast('Listo: verás "Monoficina" en tu escritorio.'); } catch (err) { toast(err.message); shortcut.disabled = false; }
  } }, 'Crear acceso en el escritorio');
  const url = `/app/#/oficina/${encodeURIComponent(office.id)}`;
  show(3, 'Tu oficina está lista', 'Abre tu IA para empezar. Te mostrará un plan para que lo apruebes antes de empezar.', [
    h('div', { class: 'open-list' }, project.ais.map((ai) => openAiBlock(office.id, project, ai))),
    project.ais.some((a) => a.id === 'claude') && h('p', { class: 'muted small' }, 'La primera vez, Claude Code puede preguntarte si confías en la carpeta. Es la que acabas de elegir.'),
    signal,
    h('p', { class: 'muted small path' }, 'Carpeta del proyecto: ', h('code', null, project.folder)),
  ], [shortcut, h('a', { class: 'btn', href: url }, 'Ver mi oficina')]);
  root.append(hireBlock(), creditLine());
  const arrived = (agents) => {
    const a = agents.find((x) => x.state !== 'offline');
    if (a) { signal.textContent = `${a.name} ya entró a la oficina.`; signal.classList.add('here'); }
  };
  stopLive?.();
  stopLive = liveSource(office.id).start({ snapshot: (d) => arrived(d.agents), agent: (a) => arrived([a]), event() {}, removed() {}, office() {}, status() {}, gone() {} });
}

async function begin() {
  try {
    const done = /^#listo\/([\w-]+)$/.exec(location.hash)?.[1];
    if (done) {
      const [{ office }, project] = await Promise.all([api.office(done), setupApi.project(done)]).catch(() => [{}, null]);
      if (office && project) return stepStart(office, project);
      history.replaceState(null, '', location.pathname);
    }
    await detect();
    stepAi();
  } catch (err) {
    fill(root, h('h1', null, 'No pudimos empezar'), h('p', { class: 'lead' }, err.message), h('div', { class: 'step-foot' }, h('button', { type: 'button', class: 'btn primary', onclick: begin }, 'Reintentar')));
  }
}
begin();
