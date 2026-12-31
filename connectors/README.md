# Conectar tus agentes a Monoficina

Monoficina solo observa: los datos van siempre de tu agente a tu servidor local. Necesitas el **token** de tu oficina (aparece en la ventana "Conectar").

**Qué se envía:** estado, nombre de la herramienta, nombre base del archivo, tokens usados.
**Qué no se envía:** prompts, respuestas, código, comandos completos ni rutas.

## Claude Code

Requiere Claude Code 2.1.139 o posterior y Node en tu equipo. Conecta un proyecto con:

```sh
node "/ruta/a/monitos/connectors/claude-code-setup.mjs" --token "mon_..." --role developer --name "Claude Code" --write "/ruta/a/tu proyecto"
```

Fusiona los hooks en `.claude/settings.local.json` de ese proyecto, conserva lo que ya tengas y guarda un respaldo. Puedes repetirlo sin duplicar nada. Sin `--write`, imprime el bloque para que lo pegues tú. Las sesiones abiertas en ese proyecto entran con su siguiente acción, sin reiniciarlas.

Es más fácil desde la oficina: **Conectar agente** muestra tus sesiones abiertas y las agrega con un botón.

- El archivo contiene el token: no lo subas a git, ni tampoco su respaldo (`*.bak`).
- Cada sesión es un monito y cada subagente es otro, ligado a su sesión.
- Con Claude Code 2.1.335 o posterior agrega `--with-interrupt`. Sin él, si interrumpes con Esc, el monito sigue "trabajando" hasta la siguiente señal o 30 minutos.
- Los tokens no se reportan: los hooks no dan el total, y leerlo exigiría abrir tu conversación.
- Los nombres de archivo y de subagente sí se ven en la oficina.
- Para desconectar, borra de ese archivo los hooks que mencionan `connectors/claude-code.mjs`.

## Node

Copia `monitos.mjs` a tu proyecto (Node 18 o posterior):

```js
import { connect } from './monitos.mjs';

const agent = connect({ url: 'http://127.0.0.1:4321', token: 'mon_...', id: 'investigador', name: 'Investigador', role: 'researcher' });

agent.taskStart();
agent.toolStart('buscador', { activity: 'researching' });
agent.toolEnd('buscador', { tokens: { input: 1200, output: 300 } });
agent.message('redactor');           // habla con otro agente, por su id
agent.waiting('Necesita aprobación'); // camina a la recepción
agent.done();
```

También: `thinking()`, `error('motivo')`, `offline()`. Si vas a llamar a `process.exit()`, antes usa `await agent.flush()`.

## Python

Copia `monitos.py` a tu proyecto (Python 3.9 o posterior, sin dependencias):

```python
import monitos

agent = monitos.connect(url="http://127.0.0.1:4321", token="mon_...", id="investigador", name="Investigador", role="researcher")

agent.task_start()
agent.tool_start("buscador", activity="researching")
agent.tool_end("buscador", tokens={"input": 1200, "output": 300})
agent.message("redactor")
agent.waiting("Necesita aprobación")
agent.done()
```

También: `thinking()`, `error("motivo")`, `offline()`. Lo pendiente se envía solo al salir.

Ambos SDK leen `MONITOS_URL` y `MONITOS_TOKEN`, no bloquean y no lanzan errores. Si el agente no aparece, revisa `agent.lastError` (Node) o `agent.last_error` (Python). Marcan al agente como ausente al terminar el programa; lo evitas con `autoOffline: false` / `auto_offline=False`.

## Cualquier otro lenguaje (HTTP)

```sh
curl -X POST http://127.0.0.1:4321/api/ingest \
  -H "Authorization: Bearer mon_..." \
  -H "Content-Type: application/json" \
  -d '{"agent":{"id":"mi-agente","name":"Mi agente","role":"developer","kind":"http"},"type":"tool.start","activity":"coding","tool":"editor","detail":"index.js"}'
```

Responde `202 {"accepted":1}`. También acepta un arreglo de hasta 100 eventos.

| `type` | El monito… |
|---|---|
| `agent.online` / `agent.offline` | llega / se va |
| `task.start`, `thinking`, `tool.end` | piensa |
| `tool.start` | trabaja, en el lugar que indique `activity` |
| `message` | habla con `to` |
| `waiting` | te espera en la recepción |
| `error` | tiene un problema |
| `task.done` | terminó y descansa |

`activity`: `coding`, `reading`, `researching`, `terminal`, `testing`, `writing`, `designing`, `planning`.
`role`: `planner`, `developer`, `frontend`, `backend`, `designer`, `researcher`, `writer`, `marketing`, `seo`, `legal`, `data`, `qa`, `reviewer`, `devops`, `security`, `support`, `generalist`.

`detail` admite 120 caracteres y se ve en la oficina: no pongas ahí contenido ni secretos. Tras 10 minutos sin señales, el agente aparece como ausente (30 si usa una herramienta, 12 horas si espera a una persona).
