// Instalación guiada: prepara la carpeta del proyecto y abre la IA de la persona.
// Monoficina no trabaja ni gasta por su cuenta: escribe las instrucciones y abre una terminal visible.
import { existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, isAbsolute, join, parse, sep } from 'node:path';
import { buildHooks, nodePath, writeSettings } from '../connectors/claude-code-setup.mjs';
import { aiById, AIS, detectAis, findBinary, openTerminal as openTerminalNow, pickFolder as pickFolderNow, run } from './tools.js';
import { cleanText, HttpError, parseOffice } from './validate.js';

const MARK = '<!-- creado por Monoficina -->';
// También reconoce los archivos que hicimos cuando el proyecto se llamaba Monitos.
const OURS = /creado por (?:Monoficina|Monitos)\b/;
const bad = (message) => new HttpError(400, 'invalid_request', message);

export const slug = (text) => String(text).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40).replace(/-+$/, '');

export const startFile = (ai, lead) => (ai === lead ? '.monitos/INICIO.md' : `.monitos/INICIO-${ai}.md`);
export const phraseFor = (ai, lead) => `Lee el archivo ${startFile(ai, lead)} y sigue sus pasos.`;

const modelAlias = (id) => /^claude-(opus|sonnet|haiku|fable)\b/.exec(id ?? '')?.[1] ?? 'inherit';
const sentence = (text) => (/[.!?]$/.test(text) ? text : `${text}.`);
const quote = (text) => text.split('\n').map((line) => `> ${line}`).join('\n');

const MISSION = {
  planner: 'Divide el trabajo en pasos pequeños y comprobables, y ordena prioridades.',
  developer: 'Construye la solución más simple que funcione y compruébala antes de entregar.',
  frontend: 'Construye la parte visible, clara y usable en teléfono y computadora.',
  backend: 'Construye datos, reglas y servicios, cuidando errores y seguridad.',
  designer: 'Define una dirección visual propia y revisa que lo construido la respete.',
  researcher: 'Investiga en fuentes confiables, cita de dónde sale cada dato y marca lo dudoso.',
  writer: 'Escribe textos claros en el idioma y tono del proyecto, sin inventar datos.',
  marketing: 'Propón mensajes y canales realistas. No publiques nada ni inventes testimonios.',
  seo: 'Investiga cómo busca la gente y mejora títulos, estructura, velocidad y textos. No prometas posiciones ni inventes volúmenes de búsqueda.',
  legal: 'Identifica riesgos de privacidad, términos, licencias, publicidad y ventas según el país, citando fuentes oficiales. No eres abogado: di con claridad qué debe revisar un profesional.',
  data: 'Analiza los datos, explica el método y separa hechos de suposiciones.',
  qa: 'Intenta romper lo construido, reproduce los fallos y explica cómo corregirlos.',
  reviewer: 'Revisa con ojo crítico errores, claridad y riesgos, y prioriza lo importante.',
  devops: 'Deja instrucciones y configuración para ejecutar el proyecto. No publiques sin permiso.',
  security: 'Busca riesgos de seguridad y privacidad y propone la corrección más simple.',
  support: 'Prepara respuestas y procesos útiles para quien usa el proyecto.',
  generalist: 'Resuelve la parte que te asignen y avisa si necesita a un especialista.',
};

function agentFile(seat) {
  return `---
name: ${seat.agentName}
description: ${JSON.stringify(`${seat.label}. ${MISSION[seat.role]} Forma parte del equipo que eligió la persona para este proyecto.`)}
model: ${modelAlias(seat.modelId)}
---
${MARK}

Tu puesto en el equipo es "${seat.label}".

${seat.why ? `Para qué estás: ${seat.why}\n\n` : ''}${MISSION[seat.role]}

- Haz solo la tarea que te asigne quien coordina y no cambies archivos ajenos a ella.
- No publiques, no gastes dinero y no borres trabajo de la persona.
- Lee solo los archivos que necesites para tu encargo.
- Al terminar, responde en menos de 150 palabras: qué hiciste, en qué archivos, qué comprobaste y qué falta. No pegues código ni archivos completos.
`;
}

const RULES = `## Reglas

- Habla con la persona en su idioma, sin tecnicismos: quizá no sabe programar.
- El equipo lo decidió la persona. No agregues ni quites puestos sin preguntarle.
- Pide permiso antes de publicar, gastar dinero, borrar archivos o instalar algo fuera de esta carpeta.
- No borres ni subas a internet la carpeta \`.monitos\`.
`;

function signals(command, example) {
  return `## Avisa a la oficina

La persona te ve trabajar en una oficina. Avísale ejecutando este comando en la terminal cada vez que un puesto cambie de actividad:

\`\`\`
${command} empieza ${example} "Página de inicio"
${command} trabaja ${example} programando "index.html"
${command} espera ${example} "Elegir los colores"
${command} termina ${example} "Página de inicio"
\`\`\`

- Primero va la acción, luego el código del puesto y al final una frase de pocas palabras, sin contraseñas ni datos personales.
- Con \`trabaja\` indica una actividad: programando, leyendo, investigando, probando, escribiendo, diseñando, planeando o terminal.
- También existen \`error\` y \`sale\`. Usa \`espera\` siempre que necesites una respuesta de la persona.
- Si el comando falla, sigue con el trabajo: es solo un aviso.
`;
}

function leadGuide({ name, brief, lead, seats, command }) {
  const native = lead.native;
  const mine = seats.filter((s) => s.ai === lead.id);
  const others = seats.filter((s) => s.ai !== lead.id);
  const line = (s) => `- **${s.label}** (código \`${s.code}\`): ${sentence(s.why || MISSION[s.role])}${native && s.agentName ? ` Subagente: \`${s.agentName}\`.` : ''}${!native && s.modelName ? ` Modelo sugerido: ${s.modelName}.` : ''}`;
  return `${MARK}
# Arranque de la oficina "${name}"

Eres el PM (project manager) de este proyecto. Diriges a un equipo de especialistas que la persona eligió: tú planeas, delegas, revisas y rindes cuentas; ellos hacen el trabajo. Este es el proyecto, con palabras de la persona:

${quote(brief)}

## Tu equipo

${mine.length ? mine.map(line).join('\n') : '- Por ahora trabajas sin ayudantes: haz tú el proyecto completo.'}
${others.length ? `\nEstos puestos trabajan con otra IA, en otra ventana:\n\n${others.map((s) => `- **${s.label}** (código \`${s.code}\`) con ${s.aiName}.`).join('\n')}\n` : ''}
## Pasos

1. Mira si en esta carpeta ya hay trabajo y respétalo.
2. Si falta algo indispensable, haz como máximo tres preguntas cortas.
3. Presenta un plan breve: qué hará cada puesto y en qué orden. **Espera a que la persona lo apruebe antes de empezar.** Dile que puede cambiar quién participa. Si al proyecto le falta un especialista, propónlo y explica para qué; súmalo solo si acepta.${native ? ' Pregunta con la herramienta AskUserQuestion: así tu monito levanta la mano en la oficina.' : ''}
4. ${native
    ? 'Reparte el trabajo con la herramienta Agent, usando exactamente los subagentes de la lista. A cada uno dale un encargo completo: objetivo, archivos, límites y cómo se sabrá que quedó bien, porque no ve esta conversación. Lanza en paralelo solo tareas que no toquen los mismos archivos. Si la persona aprueba un especialista nuevo, crea su archivo en `.claude/agents/` con el mismo formato que los demás y un nombre que empiece con `monitos-`.'
    : 'Reparte el trabajo. Si puedes lanzar subagentes, usa uno por puesto; si no, asume cada puesto por turnos.'}
${others.length ? '5. Para los puestos con otra IA, escribe su encargo en `.monitos/tareas/<código>.md` y pide a la persona que abra esa IA desde Monoficina. Dejarán su resultado en `.monitos/entregas/<código>.md`.\n6.' : '5.'} Revisa cada entrega antes de darla por buena y devuélvela si algo falla. Al final junta todo, comprueba que funciona y explica a la persona cómo verlo o usarlo.

## Gasta lo menos posible

La persona paga por lo que consumen tú y tu equipo.

- Que alguien esté en el equipo no obliga a usarlo. Activa a cada especialista solo cuando su trabajo haga falta ahora, y resuelve tú lo que tome menos que explicarlo.
- Junta en un solo encargo las tareas relacionadas del mismo puesto. En los encargos pon rutas y decisiones, no contenidos copiados.
- Pide entregas cortas y no repitas lecturas ni revisiones que ya se hicieron.
- ${native ? 'Cada subagente ya trae un modelo económico. Usa uno más capaz solo si falló dos veces en lo mismo, y dilo.' : 'Usa el modelo sugerido en cada puesto si tu herramienta lo permite, y uno más capaz solo si falla.'}
- Entrega primero una versión pequeña que funcione y pregunta antes de ampliar.

${RULES}${native ? '' : `\n${signals(command, mine[0]?.code ?? 'coordinacion')}\nTu propio código, como PM, es \`coordinacion\`. Avisa \`empieza coordinacion\` ahora mismo.\n`}`;
}

function helperGuide({ name, brief, ai, seats, command }) {
  return `${MARK}
# Tu trabajo en la oficina "${name}"

Formas parte de un equipo coordinado por otra IA. El proyecto, en palabras de la persona:

${quote(brief)}

## Tus puestos

${seats.map((s) => `- **${s.label}** (código \`${s.code}\`): ${sentence(s.why || MISSION[s.role])} Encargo: \`.monitos/tareas/${s.code}.md\`.`).join('\n')}

## Pasos

1. Lee el encargo de cada puesto. Si todavía no existe, dile a la persona que primero apruebe el plan con quien coordina, y detente.
2. Haz solo lo que pide el encargo, sin tocar otros archivos.
3. Al terminar, escribe en \`.monitos/entregas/<código>.md\` qué hiciste, qué comprobaste y qué falta. Pide a la persona que avise a quien coordina.

${RULES}${ai.native ? '' : `\n${signals(command, seats[0].code)}`}`;
}

export class Setup {
  constructor({ dataDir, rootDir, store, port, home = homedir(), openTerminal = openTerminalNow, pickFolder = pickFolderNow, detect = detectAis }) {
    Object.assign(this, { dataDir, rootDir, store, port, home, openTerminal, pickFolder, detect });
    this.file = join(dataDir, 'projects.json');
    try { this.projects = JSON.parse(readFileSync(this.file, 'utf8')); } catch { this.projects = {}; }
    // Carpetas agregadas desde una sesión ya comenzada: una oficina puede tener varias.
    this.linksFile = join(dataDir, 'folders.json');
    try { this.links = JSON.parse(readFileSync(this.linksFile, 'utf8')); } catch { this.links = []; }
  }

  saveLinks() {
    mkdirSync(this.dataDir, { recursive: true });
    writeFileSync(`${this.linksFile}.tmp`, JSON.stringify(this.links, null, 2), { mode: 0o600 });
    renameSync(`${this.linksFile}.tmp`, this.linksFile);
  }

  save() {
    mkdirSync(this.dataDir, { recursive: true });
    writeFileSync(`${this.file}.tmp`, JSON.stringify(this.projects, null, 2), { mode: 0o600 });
    renameSync(`${this.file}.tmp`, this.file);
  }

  async status() {
    return { platform: process.platform, defaultFolder: join(this.home, 'Monoficina'), ais: await this.detect() };
  }

  /** Lo que la app necesita para ofrecer "Abrir mi IA". */
  project(officeId) {
    this.store.get(officeId);
    const p = this.projects[officeId];
    if (!p) return { project: null };
    return { project: { folder: p.folder, lead: p.lead, ais: p.ais.map((id) => ({ id, name: aiById(id).name, phrase: phraseFor(id, p.lead), canOpen: !!aiById(id).bin, startsAlone: !!aiById(id).start })) } };
  }

  folderFor(name, wanted) {
    if (wanted) {
      if (typeof wanted !== 'string' || !isAbsolute(wanted) || /[\0\r\n]/.test(wanted)) throw bad('Escribe la ruta completa de la carpeta.');
      let folder;
      try { folder = realpathSync(wanted); } catch { throw bad('No encontramos esa carpeta. Revisa la ruta o usa "Elegir carpeta".'); }
      if (!statSync(folder).isDirectory()) throw bad('Eso es un archivo. Elige una carpeta.');
      const home = realpathSync(this.home);
      const off = [home, join(home, 'Desktop'), join(home, 'Documents'), join(home, 'Downloads'), join(home, '.claude')];
      if (folder === parse(folder).root || off.includes(folder) || home.startsWith(folder + sep)) {
        throw bad('Esa carpeta es demasiado general: tu IA podría tocar archivos que no son del proyecto. Elige o crea una carpeta solo para él.');
      }
      if (folder === realpathSync(this.rootDir)) throw bad('Esa es la carpeta de Monoficina. Elige la de tu proyecto.');
      return folder;
    }
    const base = join(this.home, 'Monoficina', slug(name) || 'mi-proyecto');
    let folder = base;
    for (let n = 2; existsSync(folder); n += 1) folder = `${base}-${n}`;
    mkdirSync(folder, { recursive: true });
    return realpathSync(folder);
  }

  prepare(body, now) {
    const parsed = parseOffice(body ?? {});
    const brief = typeof body.brief === 'string' ? body.brief.replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, ' ').trim().slice(0, 4000) : '';
    if (!brief) throw bad('Cuéntanos qué proyecto quieres hacer.');
    const lead = aiById(body.lead);
    if (!lead) throw bad('Elige la IA que va a coordinar.');

    const leadModelId = lead.native ? cleanText(body.leadModelId, 80) : null;
    const codes = new Set(['coordinacion']);
    const seats = parsed.seats.map((seat, i) => {
      const raw = body.seats[i];
      const ai = aiById(raw.ai) ?? lead;
      const base = slug(seat.id) || `puesto-${i + 1}`;
      let code = base;
      for (let n = 2; codes.has(code); n += 1) code = `${base}-${n}`;
      codes.add(code);
      return { ...seat, id: code, code, ai: ai.id, aiName: ai.name, agentKindId: ai.agentKindId ?? null, why: cleanText(raw.why, 300), modelName: cleanText(raw.modelName, 80), agentName: ai.native ? `monitos-${code}` : null };
    });
    const labels = new Set(['PM']);
    for (const s of seats) { // cada nombre identifica un escritorio
      const base = s.label;
      for (let n = 2; labels.has(s.label); n += 1) s.label = `${base} ${n}`;
      labels.add(s.label);
    }
    const all = [{ id: 'coordinacion', role: 'planner', label: 'PM', agentKindId: lead.agentKindId, modelId: leadModelId }, ...seats];

    const folder = this.folderFor(parsed.name, body.folder);
    const { office, token } = this.store.create({ ...parsed, seats: all.map(({ id, role, label, agentKindId, modelId }) => ({ id, role, label, agentKindId, modelId })) }, now);
    const ais = [...new Set([lead.id, ...seats.map((s) => s.ai)])];
    try {
      this.write({ folder, office, token, brief, lead, seats, ais });
    } catch (err) {
      this.store.remove(office.id);
      if (err instanceof HttpError) throw err;
      throw new HttpError(500, 'setup_failed', `No pudimos preparar la carpeta: ${err.message}`);
    }
    this.projects[office.id] = { folder, lead: lead.id, leadModel: leadModelId && modelAlias(leadModelId), ais };
    this.save();
    return { office, ...this.project(office.id) };
  }

  write({ folder, office, token, brief, lead, seats, ais }) {
    const dir = join(folder, '.monitos');
    for (const d of [dir, join(dir, 'tareas'), join(dir, 'entregas')]) mkdirSync(d, { recursive: true });
    const put = (name, text, mode = 0o644) => writeFileSync(join(dir, name), text, { mode });
    put('.gitignore', '*\n');
    const config = join(dir, 'oficina.json');
    const people = Object.fromEntries([['coordinacion', { label: 'PM', role: 'planner', ai: lead.id }], ...seats.map((s) => [s.code, { label: s.label, role: s.role, ai: s.ai }])]);
    writeFileSync(config, `${JSON.stringify({ officeId: office.id, url: this.url(), token, seats: people }, null, 2)}\n`, { mode: 0o600 });

    const command = `"${nodePath()}" "${join(this.rootDir, 'connectors', 'aviso.mjs')}"`;
    put('INICIO.md', leadGuide({ name: office.name, brief, lead, seats, command }));
    for (const id of ais) {
      if (id === lead.id) continue;
      const ai = aiById(id);
      put(`INICIO-${id}.md`, helperGuide({ name: office.name, brief, ai, seats: seats.filter((s) => s.ai === id), command }));
    }

    if (ais.some((id) => aiById(id).native)) {
      const agentsDir = join(folder, '.claude', 'agents');
      mkdirSync(agentsDir, { recursive: true });
      // Los puestos de una oficina anterior en esta misma carpeta ya no forman parte del equipo.
      for (const file of readdirSync(agentsDir)) {
        if (/^monitos-.+\.md$/.test(file) && OURS.test(readFileSync(join(agentsDir, file), 'utf8'))) rmSync(join(agentsDir, file));
      }
      for (const s of seats) if (s.agentName) writeFileSync(join(agentsDir, `${s.agentName}.md`), agentFile(s), { flag: 'wx' });
      writeSettings(folder, buildHooks({ config }));
    }
  }

  url() { return `http://127.0.0.1:${this.port()}`; }

  /** Al arrancar en otro puerto o renovar el token, los proyectos siguen conectados. */
  sync(onlyId) {
    const all = [...Object.entries(this.projects).map(([id, p]) => [id, p.folder]), ...this.links.map((l) => [l.officeId, l.folder])];
    for (const [id, folder] of all) {
      if (onlyId && id !== onlyId) continue;
      const file = join(folder, '.monitos', 'oficina.json');
      try {
        const config = JSON.parse(readFileSync(file, 'utf8'));
        if (config.officeId !== id) continue;
        const next = { ...config, url: this.url(), token: this.store.get(id).token };
        if (JSON.stringify(next) !== JSON.stringify(config)) writeFileSync(file, `${JSON.stringify(next, null, 2)}\n`, { mode: 0o600 });
      } catch { /* la carpeta se movió o la oficina ya no existe */ }
    }
  }

  async launch({ officeId, ai: id } = {}) {
    this.store.get(officeId);
    const p = this.projects[officeId];
    if (!p || !p.ais.includes(id)) throw new HttpError(404, 'not_found', 'Esta oficina no tiene esa IA.');
    const ai = AIS.find((a) => a.id === id);
    const phrase = phraseFor(id, p.lead);
    if (!ai) throw bad('Abre tu IA en la carpeta del proyecto y pega la frase.');
    const file = findBinary(ai.bin);
    if (!file) throw new HttpError(409, 'not_installed', `No encontramos ${ai.name} en este equipo.`);
    if (!existsSync(p.folder)) throw new HttpError(409, 'no_folder', 'La carpeta del proyecto ya no está donde la dejamos.');
    const opened = await this.openTerminal({ dir: join(this.dataDir, 'abrir'), key: `${officeId}-${ai.id}`, folder: p.folder, file, args: [...(ai.native && id === p.lead && p.leadModel && p.leadModel !== 'inherit' ? ['--model', p.leadModel] : []), ...(ai.start?.(phrase) ?? [])] });
    return { opened, phrase, startsAlone: !!ai.start };
  }

  async login({ ai: id } = {}) {
    const ai = AIS.find((a) => a.id === id);
    const file = ai?.login && findBinary(ai.bin);
    if (!file) throw bad('Esa IA no está instalada o se inicia desde ella misma.');
    return { opened: await this.openTerminal({ dir: join(this.dataDir, 'abrir'), key: `entrar-${ai.id}`, folder: this.home, file, args: ai.login }) };
  }

  async folder() {
    const folder = await this.pickFolder();
    if (folder === undefined) throw new HttpError(409, 'no_picker', 'En este equipo no podemos abrir el selector. Escribe la ruta completa.');
    return { folder };
  }

  async shortcut() {
    const mark = 'creado por Monoficina';
    let desktop = join(this.home, 'Desktop');
    let name, text;
    if (process.platform === 'darwin') {
      name = 'Monoficina.command';
      text = `#!/bin/bash\n# ${mark}\nexec '${join(this.rootDir, 'Monoficina en Mac.command').replaceAll("'", `'\\''`)}'\n`;
    } else if (process.platform === 'win32') {
      const found = (await run('powershell.exe', ['-NoProfile', '-Command', "[Console]::OutputEncoding=[Text.Encoding]::UTF8; [Environment]::GetFolderPath('Desktop')"])).stdout.trim();
      desktop = found || desktop;
      name = 'Monoficina.bat';
      text = `@echo off\r\nrem ${mark}\r\nchcp 65001 >nul\r\ncall "${join(this.rootDir, 'Monoficina en Windows.bat').replaceAll('%', '%%')}"\r\n`;
    } else {
      desktop = (await run('xdg-user-dir', ['DESKTOP'])).stdout.trim() || desktop;
      name = 'monoficina.desktop';
      text = `[Desktop Entry]\n# ${mark}\nType=Application\nName=Monoficina\nTerminal=true\nExec="${join(this.rootDir, 'monoficina-linux.sh')}"\n`;
    }
    const file = join(desktop, name);
    if (!existsSync(dirname(file))) throw new HttpError(409, 'no_desktop', 'No encontramos tu escritorio.');
    if (existsSync(file) && !OURS.test(readFileSync(file, 'utf8'))) throw new HttpError(409, 'exists', `Ya tienes otro archivo llamado ${name} en el escritorio.`);
    writeFileSync(file, text, { mode: 0o755 });
    return { file };
  }
}
