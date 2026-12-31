// Sesiones de Claude Code que ya existen: abiertas, cerradas o en la nube.
import { h, fill, plural, toast, announce } from './ui.js';
import { api, setupApi } from './api.js';

const NOW = { busy: 'Trabajando', waiting: 'Te espera', idle: 'En pausa' };

/** Abre la conexión de sesiones; si aún no hay oficina para ellas, la crea. */
export async function openSessions() {
  const name = 'Mis sesiones';
  const found = (await api.offices()).find((o) => o.name === name);
  const id = found?.id ?? (await api.createOffice({ name, seats: [] })).office.id;
  location.href = `/app/#/oficina/${encodeURIComponent(id)}/conectar`;
}

export function sessionsPanel(officeId) {
  const list = h('div', { class: 'sessions-list' });
  const error = h('p', { class: 'form-error', role: 'alert', hidden: true });
  const say = (text) => { error.textContent = text; error.hidden = !text; };
  const refresh = h('button', { type: 'button', class: 'btn', onclick: () => { say(''); load(); } }, 'Actualizar');

  /** Bloquea el botón mientras trabaja y muestra el error junto a la lista. */
  const act = (label, work, primary) => h('button', { type: 'button', class: primary ? 'btn primary' : 'btn', onclick: async (e) => {
    const button = e.currentTarget;
    button.disabled = true;
    say('');
    try { await work(); } catch (err) { say(err.message); }
    button.disabled = false;
  } }, label);

  const row = (f) => {
    const here = f.office?.id === officeId;
    return h('li', null,
      h('div', null, h('strong', null, f.name), h('span', { class: 'muted path' }, f.folder),
        h('ul', null, f.sessions.map((s) => h('li', { class: `is-${s.status}` }, h('span', null, NOW[s.status]), s.name && ` · ${s.name}`)))),
      here ? h('div', { class: 'row' }, h('span', { class: 'ok' }, 'En esta oficina'), f.office.removable && act('Quitar', async () => {
        await setupApi.removeSessions(officeId, f.folder);
        toast(`${f.name} ya no avisa a esta oficina`);
        await load();
      }))
        : f.office ? h('a', { href: `#/oficina/${encodeURIComponent(f.office.id)}` }, `Ver en ${f.office.name}`)
          : act(f.sessions.length === 1 ? 'Agregar sesión' : `Agregar ${plural(f.sessions.length, 'sesión', 'sesiones')}`, async () => {
            await setupApi.addSessions(officeId, f.folder);
            const text = `${f.name} ya está en la oficina`;
            toast(text); announce(text);
            await load();
          }, true));
  };

  async function load() {
    refresh.disabled = true;
    try {
      const { available, folders } = await setupApi.sessions();
      fill(list, !available ? h('p', { class: 'muted' }, 'No pudimos ver tus sesiones. Revisa que Claude Code esté instalado y actualizado.')
        : !folders.length ? h('p', { class: 'muted' }, 'No hay sesiones abiertas ahora. Abre una, o retoma una más abajo.')
          : h('ul', { class: 'sessions' }, folders.map(row)));
    } catch (err) { fill(list); say(err.message); }
    refresh.disabled = false;
  }

  const folder = h('input', { type: 'text', id: 'session-folder', placeholder: 'Ruta completa de la carpeta', autocomplete: 'off', spellcheck: 'false' });
  const start = (open) => async () => {
    if (!folder.value.trim()) { folder.focus(); throw new Error('Elige primero la carpeta del proyecto.'); }
    const { opened } = await setupApi.addSessions(officeId, folder.value.trim(), open);
    toast(opened ? 'Elige tu sesión en la ventana que se abrió.' : `La carpeta quedó conectada. Ábrela en una terminal y escribe: claude --${open}`);
    await load();
  };

  load();
  return h('section', { class: 'sessions-panel', 'aria-labelledby': 'sessions-title' },
    h('div', { class: 'sessions-head' }, h('div', null, h('h2', { id: 'sessions-title' }, 'Sesiones de Claude Code ya comenzadas'),
      h('p', { class: 'muted' }, 'Agrégalas sin cerrarlas. También entrarán las que abras después en la misma carpeta.')), refresh),
    list, error,
    h('details', { class: 'sessions-more' }, h('summary', null, 'Retomar una cerrada o traer una de la nube'),
      h('div', { class: 'field' }, h('label', { for: 'session-folder' }, 'Carpeta del proyecto'),
        h('div', { class: 'row' }, folder, act('Elegir carpeta', async () => { const chosen = await setupApi.pickFolder(); if (chosen) folder.value = chosen; }))),
      h('div', { class: 'sessions-ways' },
        h('div', null, h('h3', null, 'Cerrada'), h('p', { class: 'muted' }, 'Se abre Claude Code con la lista de tus sesiones anteriores de esa carpeta.'), act('Retomar sesión', start('resume'))),
        h('div', null, h('h3', null, 'En la nube'), h('p', { class: 'muted' }, 'La nube no puede avisar a tu computadora, así que Claude Code trae aquí una copia y desde ese momento la ves trabajar. Lo que la nube siga haciendo por su cuenta no aparece.'),
          h('p', { class: 'muted' }, 'Elige la carpeta donde tienes clonado el mismo repositorio, sin cambios pendientes.'), act('Traer de la nube', start('teleport'))))));
}
