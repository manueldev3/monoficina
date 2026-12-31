// Banco de pruebas. Parámetros: ?n=6&seats=8&state=working|mix&still=1&bare=1&auto=1&sheet=1&select=0&zoom=2
import { createOffice, createAvatarCanvas } from './index.js';
import { ROLES, ACTIVITIES } from './logic.js';
import { Avatar, FW, FH } from './avatar.js';

const q = new URLSearchParams(location.search), $ = (id) => document.getElementById(id);
const NAMES = ['Lucía Planea', 'Bruno', 'Frontend Web', 'api-core', 'Diseño UI', 'Investigador', 'Redactora', 'Campañas', 'Data Pipeline', 'QA nocturno', 'Revisor de PR', 'Infra', 'Guardián', 'Soporte', 'Comodín'];
const LABEL = { planner: 'Planeación', developer: 'Desarrollo', frontend: 'Frontend', backend: 'Backend', designer: 'Diseño', researcher: 'Investigación', writer: 'Redacción', marketing: 'Marketing', data: 'Datos', qa: 'Calidad', reviewer: 'Revisión', devops: 'DevOps', security: 'Seguridad', support: 'Soporte', generalist: 'General' };
const STATES = [['idle'], ['thinking'], ['working', 'coding', 'Edit', 'app.css'], ['working', 'reading', 'Read', 'README.md'], ['working', 'terminal', 'Bash', 'npm test'], ['working', 'designing', 'Figma', 'portada'], ['talking'], ['waiting', null, null, '¿Publico los cambios?'], ['error', null, null, 'Tiempo agotado'], ['offline']];
const TEXT = ['Libre', 'Pensar', 'Programar', 'Leer', 'Terminal', 'Diseñar', 'Hablar', 'Esperar', 'Error', 'Salir'];
let agents = [], selected = null, serial = 0;

const office = createOffice($('office'), { onSelect: (id) => { selected = id; $('info').textContent = id ? `Seleccionado: ${id}` : ''; }, reducedMotion: q.has('still') ? true : undefined });
Object.assign(window, { office, dev: { agents: () => agents, set, make } });

function make(i) {
  return { id: `agente-${serial++}`, name: NAMES[i % NAMES.length], role: ROLES[i % ROLES.length], kind: 'http', state: 'idle', activity: null, detail: null, tool: null, talkingTo: null, connectedAt: Date.now() + i };
}
function set(a, k) {
  const [state, activity = null, tool = null, detail = null] = STATES[k];
  const others = agents.filter((b) => b !== a && b.state !== 'offline');
  Object.assign(a, { state, activity, tool, detail, talkingTo: state === 'talking' ? others[Math.floor(Math.random() * others.length)]?.id ?? null : null });
}
function start() {
  const n = Number($('count').value), s = Number($('seats').value);
  serial = 0;
  agents = Array.from({ length: n }, (_, i) => make(i));
  const st = q.get('state');
  agents.forEach((a, i) => set(a, st === 'mix' ? [2, 3, 7, 1, 5, 4, 8, 0, 2, 6, 2, 0, 1, 3, 2, 4, 6, 0, 2, 5][i % 20] : Math.max(0, STATES.findIndex((x) => x[0] === st))));
  office.setOffice({ id: `dev-${Date.now()}`, name: 'Prueba', seats: Array.from({ length: s }, (_, i) => ({ id: `s${i}`, role: ROLES[i % ROLES.length], label: LABEL[ROLES[i % ROLES.length]] })) });
  office.setAgents(structuredClone(agents));
}
const current = () => agents.find((a) => a.id === selected) || agents[0];
TEXT.forEach((t, k) => { const b = document.createElement('button'); b.textContent = t; b.onclick = () => { const a = current(); if (!a) return; set(a, k); office.upsertAgent({ ...a }); office.pushEvent({ agentId: a.id, type: 'state', ts: Date.now() }); }; $('states').append(b); });
{ const b = document.createElement('button'); b.textContent = 'Terminar'; b.onclick = () => { const a = current(); if (!a) return; set(a, 0); office.upsertAgent({ ...a }); office.pushEvent({ agentId: a.id, type: 'task.done', ts: Date.now() }); }; $('states').append(b); }
$('apply').onclick = start;
$('add').onclick = () => { const a = make(agents.length); set(a, 1); agents.push(a); office.upsertAgent({ ...a }); };
$('remove').onclick = () => { const a = current(); if (!a) return; agents = agents.filter((b) => b !== a); office.removeAgent(a.id); };
$('burst').onclick = () => {
  for (let i = 0; i < 1000 && agents.length; i++) { const a = agents[i % agents.length]; set(a, Math.floor(Math.random() * 9)); office.upsertAgent({ ...a }); office.pushEvent({ agentId: a.id, type: ['tool.start', 'task.done', 'message', 'raro'][i % 4], activity: ACTIVITIES[i % 8], tool: 'X', ts: Date.now() }); }
  for (const bad of [null, undefined, 3, {}, { id: null }, { id: 'raro', state: 'volando', role: 7, name: { a: 1 }, detail: ['x'] }]) { office.upsertAgent(bad); office.pushEvent(bad); }
};
$('in').onclick = () => office.zoomBy(1.4); $('out').onclick = () => office.zoomBy(1 / 1.4); $('reset').onclick = () => office.resetView(); $('follow').onclick = () => office.follow(current()?.id ?? null);
setInterval(() => { if (!$('auto').checked || !agents.length) return; const a = agents[Math.floor(Math.random() * agents.length)]; const done = a.state === 'working' && Math.random() < 0.3; set(a, done ? 0 : Math.floor(Math.random() * 9)); office.upsertAgent({ ...a }); if (done) office.pushEvent({ agentId: a.id, type: 'task.done', ts: Date.now() }); }, 1400);

for (const k of ['seats']) if (q.has(k)) $(k).value = q.get(k);
if (q.has('n')) $('count').value = q.get('n');
$('auto').checked = q.has('auto');
document.body.classList.toggle('bare', q.has('bare')); document.body.classList.toggle('sheet', q.has('sheet'));
start();
if (q.has('select')) { selected = `agente-${q.get('select')}`; office.select(selected); }
if (q.has('zoom')) requestAnimationFrame(() => { office.zoomBy(Number(q.get('zoom'))); if (q.has('follow')) office.follow(selected); });
if (q.has('sheet')) for (let i = 0; i < 60; i++) $('avatars').append(createAvatarCanvas({ id: `agente-${i}`, role: ROLES[i % ROLES.length] }, 4));

if (q.get('sheet') === 'poses') {
  $('avatars').replaceChildren();
  const rows = [['down', 'stand'], ['down', 'walk'], ['right', 'walk'], ['left', 'walk'], ['up', 'walk'], ['down', 'typeDeskSit'], ['down', 'typeStand'], ['up', 'type'], ['up', 'draw'], ['down', 'read'], ['down', 'readSit'], ['left', 'read'], ['down', 'tablet'], ['down', 'think'], ['down', 'talkSit'], ['up', 'talkSit'], ['right', 'coffeeSit'], ['down', 'coffee'], ['down', 'raise'], ['down', 'errorSit'], ['down', 'cheer'], ['down', 'relaxSit']];
  rows.forEach(([d, p], i) => { const a = new Avatar(`agente-${i + 3}`, ROLES[i % ROLES.length]); const c = document.createElement('canvas'); c.width = FW * 16; c.height = FH * 4; const g = c.getContext('2d'); g.imageSmoothingEnabled = false; for (let f = 0; f < 4; f++) g.drawImage(a.frame(d, p, f), f * FW * 4, 0, FW * 4, FH * 4); $('avatars').append(c); });
}
