// Bloque "Abrir mi IA": lo usan el instalador y la oficina.
import { h, toast, copyText } from './ui.js';
import { setupApi } from './api.js';

export function openAiBlock(officeId, project, ai) {
  const error = h('p', { class: 'form-error', role: 'alert', hidden: true });
  const lead = ai.id === project.lead;
  const open = ai.canOpen && h('button', { type: 'button', class: lead ? 'btn primary' : 'btn', onclick: async () => {
    open.disabled = true;
    error.hidden = true;
    if (!ai.startsAlone) await copyText(ai.phrase);
    try {
      const res = await setupApi.launch(officeId, ai.id);
      if (!res.opened) throw new Error('No pudimos abrir la terminal. Abre tu IA en la carpeta del proyecto y pega la frase.');
      toast(ai.startsAlone ? `${ai.name} se abrió en otra ventana.` : `${ai.name} se abrió. Pega ahí la frase que copiamos.`);
    } catch (err) { error.textContent = err.message; error.hidden = false; }
    open.disabled = false;
  } }, `Abrir ${ai.name}`);
  const help = ai.canOpen
    ? ai.startsAlone ? 'Se abre en una ventana de terminal y empieza sola. Si no arranca, pega esta frase:' : 'Se abre en una ventana de terminal. Pega ahí esta frase para empezar:'
    : 'Abre tu IA en la carpeta del proyecto y pega esta frase:';
  return h('section', { class: 'open-ai' },
    h('h2', null, lead ? `${ai.name} es tu PM` : `${ai.name} ayuda`),
    !lead && h('p', { class: 'muted' }, 'Ábrela cuando quien coordina te diga que su encargo está listo.'),
    open && h('div', { class: 'row' }, open),
    h('p', { class: 'small' }, help),
    h('div', { class: 'phrase' }, h('code', null, ai.phrase),
      h('button', { type: 'button', class: 'btn', onclick: async () => toast(await copyText(ai.phrase) ? 'Frase copiada' : 'No se pudo copiar. Selecciona el texto.') }, 'Copiar')),
    error);
}
