# Contrato técnico (fuente de verdad para todos los equipos)

Stack: Node >= 24, ES modules, **cero dependencias npm, sin build**. Frontend: JS vanilla (módulos ES), CSS y Canvas 2D. Textos visibles en español neutro (tú). Código e identificadores en inglés. Sin recursos externos (fuentes, CDNs, imágenes remotas). Puerto 4321 (`PORT`), host 127.0.0.1. Datos en `.data/` (`MONITOS_DATA_DIR`).

## Propiedad de archivos (no edites los de otro)
| Equipo | Archivos |
|---|---|
| backend | `package.json`, `server/**`, `connectors/**`, `test/server.test.js`, `test/connectors.test.js` |
| juego | `public/app/office/**`, `test/office.test.js` |
| producto-UI | `public/app/index.html`, `public/app/*.js`, `public/app/app.css`, `public/tokens.css`, `public/favicon.svg` |
| catálogo | `data/*.json`, `shared/recommend.js`, `test/recommend.test.js` |
| marketing | `public/index.html`, `public/landing.css`, `public/landing.js`, `docs/marketing.md` |

Rutas servidas: `/` → public/index.html; `/app/` → public/app/index.html; `/shared/*`, `/data/*`, `/connectors/*` (solo lectura, archivos estáticos).

## Tipos
```
Office  { id, name, templateId|null, seats: Seat[], createdAt }
Seat    { id, role, label, agentKindId|null, modelId|null }        // escritorio esperado
Agent   { id, name, role, kind, model|null, parentId|null,
          state, activity|null, detail|null, tool|null, talkingTo|null,
          tokens: {input, output}, tasksDone, errors,
          connectedAt, lastSeenAt, stateSince }                    // tiempos en ms epoch
Event   { id, officeId, agentId, type, activity|null, tool|null, detail|null, to|null, ts }
```
- `role`: planner | developer | frontend | backend | designer | researcher | writer | marketing | seo | legal | data | qa | reviewer | devops | security | support | generalist
- `kind`: claude-code | node | python | http | otro string corto
- `state`: idle | thinking | working | talking | waiting | error | offline
- `activity`: coding | reading | researching | terminal | testing | writing | designing | planning | null
- `type` (evento) → estado resultante:
  - `agent.online` → idle; `agent.offline` → offline
  - `task.start` → thinking; `thinking` → thinking
  - `tool.start` → working (+activity, tool, detail); `tool.end` → thinking
  - `message` (+`to`: id de agente) → talking
  - `waiting` → waiting (necesita a una persona); `error` → error (errors+1)
  - `task.done` → idle (tasksDone+1)
- Sin señal: tras 10 min un agente no offline pasa a offline (30 min si está working, 12 h si está waiting); `talking` vuelve a thinking a los 8 s. Cualquier evento de un agente desconocido lo registra (implica agent.online).
- `detail`: máx. 120 caracteres, solo metadatos.

## HTTP
- `POST /api/ingest` · `Authorization: Bearer <token de oficina>` · body un evento o arreglo (máx 100):
  `{ "agent": {"id","name?","role?","kind?","model?","parentId?"}, "type", "activity?", "tool?", "detail?", "to?", "tokens?": {"input","output"} (incrementales), "ts?" }` → 202 `{accepted:n}`. Errores: 400/401/413/429 `{error:{code,message}}`.
- `GET /api/offices` → `{offices:[Office & {agentCount, activeCount}]}`
- `POST /api/offices` `{name, templateId?, seats?}` → 201 `{office, token}`
- `GET /api/offices/:id` → `{office, token, agents, events}` (últimos 200, antiguos primero)
- `PATCH /api/offices/:id` `{name?, seats?}` → `{office}` · `DELETE /api/offices/:id` → 204
- `POST /api/offices/:id/token` → `{token}` (rota)
- `DELETE /api/offices/:id/agents/:agentId` → 204
- `GET /api/offices/:id/stream` SSE: `snapshot` {office, agents, events}; `agent` Agent; `event` Event; `agent.removed` {id}; `office` Office. Latido `: ping` cada 15 s.
- `GET /api/health` → `{ok:true, version, connectorsPath}` (`connectorsPath`: ruta absoluta de `connectors/`, para armar instrucciones)

## Motor de la oficina (`public/app/office/index.js`)
```js
export function createOffice(canvas, { onSelect(agentId|null), reducedMotion?:bool }) → {
  setOffice(office), setAgents(Agent[]), upsertAgent(Agent), removeAgent(id),
  pushEvent(Event),            // burbujas/efectos
  select(id|null), follow(id|null), zoomBy(factor), resetView(), destroy()
}
export function createAvatarCanvas(agentLike /* {id, role} */, scale=3) → HTMLCanvasElement  // retrato del monito
```
Reglas del motor: estado → lugar. idle → cafetería/sofás; thinking y working → su escritorio, salvo reading/researching → biblioteca, terminal/testing → cuarto de servidores, designing/planning → pizarra; talking → junto a `talkingTo` en sala de juntas; waiting → recepción con mano alzada; error → escritorio con humo/alerta; offline → sale por la puerta. Asientos: el agente toma el primer Seat libre con su `role`; si no hay, un escritorio extra. Seat libre = escritorio vacío con etiqueta `label` y "Por conectar".

## Catálogo
- `data/models.json`: `{verifiedAt, models:[{id, name, provider, tier:"top"|"balanced"|"fast"|"open", strengths:[string], bestFor:[role], openWeights:bool, price:{input,output}|null (USD por millón), contextTokens|null, source:url}]}`
- `data/agents.json`: `{verifiedAt, agents:[{id, name, vendor, kind, category, description, roles:[role], connector:"claude-code"|"node"|"python"|"http", connectionStatus:"native"|"manual", url}]}`
- `data/templates.json`: `{templates:[{id, name, tagline, projectTypes:[string], description, seats:[Seat & {why, essential:bool}], workflow:[string]}]}`
- `shared/recommend.js` (navegador y Node, puro):
```js
export const PROJECT_TYPES  // [{id,label}]
export function recommend({ text, projectType?, priority: "quality"|"balanced"|"cost", teamSize: "solo"|"small"|"full", openOnly: bool }, { models, agents, templates })
 → { projectType, confidence:"high"|"low", template, seats:[Seat & {why, essential, model:Model, agent:AgentKind, alternatives:[Model]}], reasons:[string] }
```

## Dirección visual
Oficina de día, alegre, pixel art nítido (tile 16 px, escala entera), con mucho carácter; interfaz clara y sobria alrededor para que el juego sea el protagonista. `public/tokens.css` define y todos usan:
`--ink:#1d2440; --ink-soft:#59617f; --paper:#f3f6fb; --surface:#ffffff; --line:#d6dceb; --banana:#ffc931 (acento, con texto ink); --working:#1f8a57; --thinking:#2f6fe0; --talking:#7d4fd0; --waiting:#c75d0a; --error:#cf3535; --idle:#6b7391; --offline:#9aa1b8; --radius:6px; --font:"Avenir Next","Segoe UI",system-ui,sans-serif; --mono:ui-monospace,Menlo,Consolas,monospace`
Evitar: degradados morados, tarjetas idénticas en rejilla por defecto, emojis como iconos, etiquetas en mayúsculas espaciadas sobre los títulos. Accesible (foco visible, AA, teclado, prefers-reduced-motion) y usable a 375 px.

## Instalación guiada (`server/setup.js`, `public/instalar/`)
Los POST exigen `X-Monitos: 1`, JSON y mismo origen. El navegador nunca envía comandos: solo ids de la lista cerrada de `server/tools.js`.
- `GET /api/setup/status` → `{platform, defaultFolder, ais:[{id,name,installed,signedIn,native,…}]}`
- `POST /api/setup/project` `{name, brief, folder|null, lead, leadModelId?, seats:[Seat & {why, ai, modelName?}]}` → 201 `{office, project}`
- `GET /api/setup/project/:officeId` → `{project|null}` · `POST /api/setup/{launch,login,folder,shortcut}`
- `GET /api/setup/sessions` → `{available, folders:[{folder, name, office:{id,name,removable}|null, sessions:[{id,name,status:"busy"|"waiting"|"idle",startedAt}]}]}` (de `claude agents --json`)
- `POST /api/setup/sessions` `{officeId, folder, open?:"resume"|"teleport"}` → `{folder, opened|null}`. Sin `open`, la carpeta debe tener una sesión abierta. `DELETE` `{officeId, folder}` la desconecta.
- Las carpetas agregadas así viven en `folders.json`; una oficina puede tener varias y una carpeta, solo una oficina.
- El PM es el puesto `coordinacion`. Un agente ocupa primero el puesto con su mismo nombre y rol; después, el primero libre con su rol.
- `.monitos/oficina.json` guarda url, token y puestos; `sync()` lo actualiza al cambiar de puerto o de token.
