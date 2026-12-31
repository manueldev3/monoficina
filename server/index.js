import { resolve } from 'node:path';
import { createMonitosServer } from './app.js';

const port = Number(process.env.PORT || 4321);
if (!Number.isInteger(port) || port < 0 || port > 65535) {
  console.error(`PORT="${process.env.PORT}" no es un puerto válido (0 a 65535).`);
  process.exit(1);
}

const app = createMonitosServer({
  ...(process.env.MONITOS_DATA_DIR && { dataDir: resolve(process.env.MONITOS_DATA_DIR) }),
  allowedHosts: (process.env.MONITOS_ALLOWED_HOSTS ?? '').split(','),
});

try {
  console.log(`Monoficina está abierta en http://localhost:${await app.listen(port)}`);
} catch (err) {
  if (err.code === 'EADDRINUSE') {
    console.error(`El puerto ${port} ya está ocupado. ¿Monoficina ya está abierta? Si no, usa otro: PORT=${port === 4321 ? 4322 : 4321} npm start`);
  } else {
    console.error(`No se pudo abrir el puerto ${port}: ${err.message}`);
  }
  process.exit(1);
}

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.once(signal, async () => { await app.close(); process.exit(0); });
}
