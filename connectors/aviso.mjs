#!/usr/bin/env node
// Avisador universal: lo ejecuta cualquier IA que pueda usar la terminal.
//   node aviso.mjs empieza dev "Página de inicio"
//   node aviso.mjs trabaja dev programando "index.html"
// Lee .monitos/oficina.json de la carpeta actual o de una superior. Siempre termina con 0.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

const TYPES = { __proto__: null, llega: 'agent.online', empieza: 'task.start', piensa: 'thinking', trabaja: 'tool.start', espera: 'waiting', termina: 'task.done', error: 'error', sale: 'agent.offline' };
const ACTIVITIES = {
  __proto__: null, programando: 'coding', leyendo: 'reading', investigando: 'researching', terminal: 'terminal',
  probando: 'testing', escribiendo: 'writing', disenando: 'designing', planeando: 'planning',
};
const plain = (t = '') => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

function findConfig() {
  for (let dir = process.cwd(); ; dir = dirname(dir)) {
    try { return JSON.parse(readFileSync(join(dir, '.monitos', 'oficina.json'), 'utf8')); } catch { /* sube un nivel */ }
    if (dir === dirname(dir)) return null;
  }
}

async function main() {
  const [verb, code, ...rest] = process.argv.slice(2);
  const type = TYPES[plain(verb)];
  if (!type) return console.log(`Uso: aviso.mjs <${Object.keys(TYPES).join('|')}> <puesto> [actividad] "frase corta"`);
  const config = findConfig();
  if (!config) return console.log('No hay una oficina de Monoficina en esta carpeta.');
  const seat = Object.hasOwn(config.seats, code ?? '') ? config.seats[code] : null;
  if (!seat) return console.log(`Puesto desconocido. Usa uno de: ${Object.keys(config.seats).join(', ')}`);
  const activity = type === 'tool.start' ? ACTIVITIES[plain(rest[0])] : undefined;
  if (activity) rest.shift();
  const parent = `${config.officeId}-coordinacion`;
  const id = `${config.officeId}-${code}`;
  const res = await fetch(new URL('/api/ingest', config.url), {
    method: 'POST', signal: AbortSignal.timeout(2000),
    headers: { Authorization: `Bearer ${config.token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      agent: { id, name: seat.label, role: seat.role, kind: seat.ai, ...(id !== parent && { parentId: parent }) },
      type, activity, detail: rest.join(' ').slice(0, 120) || undefined,
    }),
  });
  console.log(res.ok ? 'Aviso recibido.' : 'La oficina no aceptó el aviso; sigue con tu trabajo.');
}
main().catch(() => console.log('Monoficina no está abierta; sigue con tu trabajo.')).finally(() => { process.exitCode = 0; });
