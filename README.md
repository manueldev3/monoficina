# Monoficina

![Oficina en pixel art con seis agentes que investigan, diseñan, escriben código y hacen pruebas. A la derecha, la lista de lo que hace cada uno.](docs/oficina.jpg)

*La oficina de demostración, con datos simulados.*

Monta una oficina de agentes con la IA que ya usas. Cuentas tu proyecto, eliges al equipo y tu propia IA hace de PM: planea, reparte el trabajo entre especialistas y tú los ves trabajar como monitos en una oficina en pixel art.

Monoficina no incluye IA ni cobra por ella. Usa la tuya, con tu cuenta, y corre en tu equipo.

## Instalar

Necesitas [Node 24 o posterior](https://nodejs.org) y una IA que pueda leer archivos y usar la terminal, como Claude Code.

1. [Descarga Monoficina](https://github.com/manueldev3/monoficina/archive/refs/heads/main.zip) y descomprímelo donde se vaya a quedar, o clónalo.
2. Abre una terminal en esa carpeta y ejecuta:

   ```bash
   npm install
   ```

   ```bash
   npm run dev
   ```

3. Se abre el instalador en tu navegador: `http://localhost:4321/instalar/`. Sigue los cuatro pasos.

Deja abierta la ventana de la terminal mientras uses Monoficina. Para volver otro día basta con `npm run dev`, o con el acceso que puedes crear en tu escritorio desde el último paso.

### Pídeselo a tu IA

Abre tu IA en la carpeta descargada y pega esto:

> Instala y abre Monoficina siguiendo el README. Cuando esté abierta, dime qué hacer en el navegador.

### Sin usar la terminal (opcional)

Si no tienes Node, estos archivos lo descargan de nodejs.org dentro de la carpeta, con tu permiso, y abren Monoficina:

- Mac: doble clic en `Monoficina en Mac.command`. Si macOS lo bloquea por venir de internet, permítelo en Ajustes del Sistema → Privacidad y seguridad.
- Windows: doble clic en `Monoficina en Windows.bat`.
- Linux: `bash monoficina-linux.sh`.

### Qué está probado

Es una versión temprana. Está probada en Mac con Claude Code. Windows, Linux y las demás IA tienen soporte, pero todavía no se han probado en uso real. Si algo falla, [cuéntalo aquí](https://github.com/manueldev3/monoficina/issues).

## Cómo funciona

1. **Tu IA.** Monoficina busca las que tienes instaladas: Claude Code, Codex CLI, Antigravity CLI, Grok Build, OpenCode, Qwen Code y Gemini CLI. También puedes usar otra.
2. **Tu proyecto.** Lo cuentas con tus palabras y eliges una carpeta nueva o existente.
3. **Tu equipo.** Sugiere los cargos que tu proyecto necesita para funcionar como una empresa, cada uno con el modelo más económico que suele bastarle. Tú quitas, sumas o inventas puestos.
4. **Empezar.** Un botón abre tu IA. Lee las instrucciones, te presenta un plan y espera tu aprobación.

| Tu IA | Qué verás |
|---|---|
| Claude Code | Cada acción en vivo. Los especialistas son subagentes reales, con su modelo. |
| Las demás | Los avisos que ellas mismas envían al empezar, esperar o terminar. El modelo se elige dentro de cada una. |

En la carpeta de tu proyecto se crea `.monitos/` (instrucciones y conexión) y, con Claude Code, el equipo en `.claude/agents/` y los avisos en `.claude/settings.local.json`. Se conserva lo que ya tengas ahí. No subas `.monitos/` a internet: contiene la llave de tu oficina.

Si mueves la carpeta de Monoficina, los proyectos ya conectados dejan de avisar.

## Sesiones ya comenzadas

En tu oficina, **Conectar agente** muestra las sesiones de Claude Code que tienes abiertas en tu equipo.

- **Abiertas:** agrégalas con un botón, sin cerrarlas. Entran todas las de esa carpeta, también las que abras después.
- **Cerradas:** elige la carpeta y retómalas desde la lista de Claude Code.
- **En la nube:** la nube no puede avisar a tu computadora. Claude Code trae una copia de la sesión a tu equipo y desde ahí la ves trabajar. Lo que la nube siga haciendo por su cuenta no aparece. Necesitas el mismo repositorio clonado, sin cambios pendientes, y tu cuenta de claude.ai.

Para dejar de ver una carpeta, usa **Quitar** en la misma pantalla.

## Privacidad

El servidor escucha solo en tu equipo y no hace peticiones a terceros. La oficina recibe metadatos: puesto, estado, herramienta y nombre del archivo. No recibe tus conversaciones ni tu código. La descripción de tu proyecto se guarda en su propia carpeta para que tu IA la lea.

## Para desarrollar

Sin dependencias ni compilación. `npm test` ejecuta las pruebas y `npm run server` abre solo el servidor. `PORT` cambia el puerto y `MONITOS_DATA_DIR`, la carpeta de datos.

- `bin/` arranque · `instalador/` scripts de cada sistema · `server/` API, tiempo real e instalación guiada
- `connectors/` Claude Code, avisador universal, Node, Python y HTTP ([guía](connectors/README.md))
- `public/` página, instalador y aplicación · `public/app/office/` motor de la oficina
- `data/` y `shared/` catálogo, plantillas, especialistas y recomendador
- `shared/author.js` crédito y enlaces de donación y código
- `docs/` PRD y contrato técnico

Los modelos y precios de `data/` llevan fecha de verificación (`verifiedAt`): revísalos de vez en cuando.

## Autor

Creado por [ManuelDeveloper](https://manueldeveloper.com).

Si Monoficina te sirve, puedes apoyarla con una donación en [Ko-fi](https://ko-fi.com/manueldeveloper) o en [GitHub Sponsors](https://github.com/sponsors/manueldev3).

**¿Quieres tu equipo de IA completo?** [Trabaja conmigo](https://manueldeveloper.com) y lo armamos a la medida de tu negocio.

## Licencia

Gratis y de código abierto, con licencia [AGPL-3.0](LICENSE). Puedes usarla, modificarla y compartirla. Si distribuyes una versión modificada o la ofreces por internet, debes compartir su código con la misma licencia y conservar el crédito visible al autor ([NOTICE](NOTICE)).

Los proyectos que hagas con Monoficina son tuyos: la licencia no se aplica a ellos.
