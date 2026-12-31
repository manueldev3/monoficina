#!/usr/bin/env node
// Punto de entrada del doble clic: abre Monoficina, o la ventana que ya estaba abierta.
import { spawn } from 'node:child_process';
import { resolve } from 'node:path';
import { createMonitosServer } from '../server/app.js';

const FIRST = Number(process.env.PORT || 4321);

function openBrowser(url) {
  if (process.env.MONITOS_NO_BROWSER) return;
  const [cmd, args] = process.platform === 'darwin' ? ['/usr/bin/open', [url]]
    : process.platform === 'win32' ? ['explorer.exe', [url]] : ['xdg-open', [url]];
  const child = spawn(cmd, args, { stdio: 'ignore', detached: true });
  child.on('error', () => {});
  child.unref();
}

async function alreadyOpen(port) {
  try {
    const res = await fetch(`http://127.0.0.1:${port}/api/health`, { signal: AbortSignal.timeout(1000) });
    return (await res.json()).app === 'monitos';
  } catch { return false; }
}

const app = createMonitosServer({ ...(process.env.MONITOS_DATA_DIR && { dataDir: resolve(process.env.MONITOS_DATA_DIR) }) });
let port = null;
for (let p = FIRST; p < FIRST + 10 && port === null; p += 1) {
  try {
    port = await app.listen(p);
  } catch (err) {
    if (err.code !== 'EADDRINUSE') throw err;
    if (await alreadyOpen(p)) {
      console.log(`\n  Monoficina ya estaba abierta: http://localhost:${p}/app/\n  Puedes cerrar esta ventana.\n`);
      openBrowser(`http://localhost:${p}/app/`);
      process.exit(0);
    }
  }
}
if (port === null) {
  console.error('\n  No encontramos un puerto libre para Monoficina. Reinicia tu equipo y vuelve a intentarlo.\n');
  process.exit(1);
}

const base = `http://localhost:${port}`;
const url = app.store.list().length ? `${base}/app/` : `${base}/instalar/`;
console.log(`
  Monoficina está abierta

  Se abre solo en tu navegador. Si no aparece, copia esta dirección:
  ${url}

  Instalador paso a paso:  ${base}/instalar/

  Deja esta ventana abierta mientras uses Monoficina. Para salir, ciérrala.
`);
openBrowser(url);
for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.once(signal, async () => { await app.close(); process.exit(0); });
