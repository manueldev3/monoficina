import { h, prefs, toast } from './ui.js';
import { api } from './api.js';

/** Diálogo de ajustes: nombre, aviso en la pestaña y borrado de la oficina. */
export function officeSettings(office, reload, go) {
  if (!office) return;
  const error = h('p', { class: 'form-error', role: 'alert', hidden: true });
  const fail = (err) => { error.textContent = err.message; error.hidden = false; };
  const name = h('input', { type: 'text', id: 'office-name', value: office.name, maxlength: 80, required: true });
  const alertBox = h('input', { type: 'checkbox', checked: prefs.get('titleAlert', '1') === '1' });

  const confirm = h('div', { class: 'danger-confirm', hidden: true },
    h('p', null, `Se borrarán la oficina “${office.name}”, su historial y su token. No se puede deshacer. Tus agentes no se tocan.`),
    h('div', { class: 'row' },
      h('button', { type: 'button', class: 'btn danger', onclick: async () => {
        try { await api.deleteOffice(office.id); } catch (err) { fail(err); return; }
        prefs.set('office', '');
        dialog.close();
        toast('Oficina borrada');
        go('#/');
      } }, 'Borrar para siempre'),
      h('button', { type: 'button', class: 'btn', onclick: () => { confirm.hidden = true; ask.hidden = false; ask.focus(); } }, 'Conservar')));
  const ask = h('button', { type: 'button', class: 'btn-text danger-text', onclick: () => {
    ask.hidden = true; confirm.hidden = false; confirm.querySelector('.btn:not(.danger)').focus();
  } }, 'Borrar oficina');

  const form = h('form', { onsubmit: async (e) => {
    e.preventDefault();
    prefs.set('titleAlert', alertBox.checked ? '1' : '0');
    const next = name.value.trim();
    if (!next) { fail(new Error('Escribe un nombre para la oficina.')); return; }
    try {
      if (next !== office.name) await api.updateOffice(office.id, { name: next });
    } catch (err) { fail(err); return; }
    dialog.close();
    reload();
  } },
  h('h2', { id: 'settings-title' }, 'Ajustes de la oficina'),
  h('div', { class: 'field' }, h('label', { for: 'office-name' }, 'Nombre'), name),
  h('label', { class: 'check' }, alertBox, h('span', null, 'Avisar en el título de la pestaña cuando un agente me espere')),
  error,
  h('div', { class: 'row' }, h('button', { class: 'btn primary' }, 'Guardar cambios'),
    h('button', { type: 'button', class: 'btn', onclick: () => dialog.close() }, 'Cancelar')),
  h('div', { class: 'danger-zone' }, ask, confirm));

  const dialog = h('dialog', { 'aria-labelledby': 'settings-title', onclose: () => dialog.remove() }, form);
  document.body.append(dialog);
  dialog.showModal();
}
