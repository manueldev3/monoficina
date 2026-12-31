// Recomendador de Monoficina: puro, determinista y sin red. Sirve en navegador y en Node.

export const PROJECT_TYPES = [
  { id: 'web', label: 'App web o SaaS' },
  { id: 'game', label: 'Videojuego' },
  { id: 'ecommerce', label: 'Tienda en línea' },
  { id: 'content', label: 'Contenido y redes' },
  { id: 'research', label: 'Investigación' },
  { id: 'data', label: 'Análisis de datos' },
  { id: 'mobile', label: 'App móvil' },
  { id: 'support', label: 'Soporte al cliente' },
  { id: 'automation', label: 'Automatización de procesos' },
  { id: 'maintenance', label: 'Mantenimiento de código' },
  { id: 'general', label: 'Otro o por definir' },
];

const FALLBACK_TYPE = 'general';

// Peso → términos, sin acentos y en singular. "*" al final acepta cualquier terminación.
// null: frases que no indican un tipo, pero que evitan contar sus palabras por separado.
const KEYWORDS = {
  web: {
    3: 'app web|aplicacion web|web app|web application|webapp|saas|sitio web|pagina web|pagina de internet|website|web site|plataforma web|portal web|landing page',
    2: 'landing|pagina para|pagina de|pagina|web|frontend|backend|full stack|fullstack|portal|intranet|sitio|crm|reservas en linea|booking platform',
    1: 'app|aplicacion|application|plataforma|platform|base de datos|database|login|suscripcion|subscription|dashboard|panel|software|sistema|system|gestionar|gestion|manage',
  },
  game: {
    3: 'videojuego|video juego|video game|videogame|juego|game|gameplay|roguelike|metroidvania|rpg|gamedev',
    2: 'unity|unreal|godot|jugador|player|plataformas 2d|puzzle|shooter|multijugador|multiplayer|pixel art',
    1: 'nivel|level|personaje|enemigo|enemy|2d|3d',
  },
  ecommerce: {
    3: 'tienda en linea|tienda online|tienda virtual|tienda web|comercio electronico|ecommerce|e commerce|online store|online shop|web shop|shopify|woocommerce|marketplace|prestashop',
    2: 'tienda|store|shop|carrito|panaderia|pasteleria|floreria|vender en internet|pagar|pago|cobrar|shopping cart|checkout|vender|sell|selling|venta en linea|pasarela de pago',
    1: 'producto|product|inventario|inventory|pedido|pedir|encargar|comprar|menu|order|catalogo|catalog|envio',
  },
  content: {
    3: 'redes sociales|social media|contenido|content|newsletter|boletin|marketing de contenidos|community manager|calendario editorial',
    2: 'blog|articulo|article|podcast|instagram|tiktok|youtube|linkedin|post|publicacion|guion|copywriting|campana|campaign|marketing|redaccion|ebook',
    1: 'video|seo|escribir|write|writing|publicar|audiencia|audience|libro|book',
  },
  research: {
    3: 'investigacion|research|investigar|estudio de mercado|market study|revision bibliografica|literature review|estado del arte|tesis|thesis|analisis de competencia|competitor analysis',
    2: 'competidor|competencia|competitor|bibliografia|academico|academic|paper|benchmark|comparar|compare|comparativa',
    1: 'fuente|source|estudio|study|informe|report|tendencia|trend|encuesta|survey',
  },
  data: {
    3: 'analisis de datos|analizar datos|data analysis|data analytics|data science|ciencia de datos|business intelligence|machine learning|power bi|analitica|modelo predictivo|predictive model|tablero de datos',
    2: 'dato|data|analytics|dataset|csv|sql|estadistica|statistics|prediccion|forecast|kpi|metrica|metric|etl|dashboard|tablero|analizar|analyze|analyse',
    1: 'excel|hoja de calculo|spreadsheet|grafico|grafica|chart|ventas|sales|informe|report',
  },
  mobile: {
    3: 'app movil|aplicacion movil|mobile app|mobile application|app para celular|app para telefono|app para iphone|app para android|app para ios|app de iphone|app de android|app de ios|iphone app|android app|ios app|react native|flutter|swiftui|app store|google play|play store',
    2: 'movil|mobile|android|ios|iphone|ipad|celular|smartphone|kotlin|swift|telefono',
    1: 'notificacion push|push notification|app|tablet',
  },
  support: {
    3: 'soporte al cliente|soporte a clientes|atencion al cliente|atencion a clientes|servicio al cliente|customer support|customer service|help desk|helpdesk|mesa de ayuda|soporte tecnico|technical support|tech support',
    2: 'soporte|ticket|chatbot|zendesk|intercom|preguntas frecuentes|faq|reclamo|queja|complaint|responder clientes|atender',
    1: 'cliente|customer|whatsapp|consulta|duda|chat|support',
  },
  automation: {
    3: 'automatiz*|automatic*|automate|automating|automation|n8n|zapier|rpa|workflow automation',
    2: 'workflow|flujo de trabajo|proceso repetitivo|tarea repetitiva|repetitive task|integrar|proceso|process|integracion',
    1: 'factura|invoice|correo|email|hoja de calculo|spreadsheet|aprobacion|sincronizar|sync|slack|excel',
  },
  maintenance: {
    3: 'refactor*|codigo legado|codigo heredado|codigo existente|legacy code|legacy|deuda tecnica|technical debt|tech debt|mantenimiento de codigo|mantener codigo|code maintenance|codebase|corregir errores|corregir bugs|fix bugs|bug fixing',
    2: 'bug|mantenimiento|maintenance|maintain|mantener|migrar|migracion|migrate|migration|dependencia|dependency|dependencies|repositorio|repository|repo|actualizar version|upgrade|vulnerabilidad|vulnerability|vulnerabilities',
    1: 'codigo|code|prueba|test|testing|corregir|fix|error|version',
  },
  null: { 0: 'en cuenta|por cuenta|redes neuronales' },
};

const plain = (word) => word.toLowerCase().normalize('NFD').replace(/[^a-z0-9]+/g, '');

/** Palabras del texto: `key` para comparar (sin acentos) y `raw` para mostrar. */
const tokenize = (text) =>
  (String(text ?? '').normalize('NFC').match(/[\p{L}\p{N}]+/gu) ?? [])
    .map((raw) => ({ raw: raw.toLowerCase(), key: plain(raw) })).filter((t) => t.key);

// Un término puede pertenecer a varios tipos (por ejemplo, "dashboard").
const TERMS = (() => {
  const byTerm = new Map();
  for (const [type, groups] of Object.entries(KEYWORDS)) {
    for (const [weight, list] of Object.entries(groups)) {
      for (const term of list.split('|')) {
        if (!byTerm.has(term)) byTerm.set(term, { term, words: term.split(' '), hits: [] });
        if (type !== 'null') byTerm.get(term).hits.push({ type, weight: Number(weight) });
      }
    }
  }
  // Primero las frases más largas: "app móvil" no debe contar además como "app".
  return [...byTerm.values()].sort((a, b) => b.words.length - a.words.length || b.term.length - a.term.length);
})();

function wordMatches(token, word) {
  if (word.endsWith('*')) return token.startsWith(word.slice(0, -1));
  return token === word || token === `${word}s` || token === `${word}es` ||
    (word.endsWith('z') && token === `${word.slice(0, -1)}ces`);
}

const NEGATION = /(?:^| )(?:sin|without|no es|no sera|no quiero|no necesito|not|isn t|don t want|don t need)(?: (?:un|una|el|la|los|las|a|an|the|hacer|crear|build|make))*$/;
const COMPLEMENT = new Set(['de', 'del', 'para', 'sobre', 'con', 'for', 'about', 'of', 'with']);

function detect(text) {
  const words = tokenize(text);
  const tokens = words.map((w) => w.key);
  const used = new Array(tokens.length).fill(false);
  const matches = [];
  for (const entry of TERMS) {
    const size = entry.words.length;
    for (let i = 0; i + size <= tokens.length; i++) {
      if (!entry.words.every((word, j) => !used[i + j] && wordMatches(tokens[i + j], word))) continue;
      used.fill(true, i, i + size);
      if (NEGATION.test(tokens.slice(0, i).join(' '))) continue;
      if (entry.hits.length) matches.push({ entry, start: i, end: i + size });
    }
  }
  matches.sort((a, b) => a.start - b.start);

  const found = new Map();
  for (const { entry, start, end } of matches) {
    for (const { type, weight } of entry.hits) {
      const item = found.get(type) ?? { type, score: 0, start, end, terms: [] };
      const shown = words.slice(start, end).map((w) => w.raw).join(' ');
      if (!item.terms.some((t) => t.term === entry.term)) {
        item.score += weight;
        item.terms.push({ term: entry.term, shown });
      }
      found.set(type, item);
    }
  }
  const order = PROJECT_TYPES.map((t) => t.id);
  const ranked = [...found.values()].sort((a, b) =>
    b.score - a.score || a.start - b.start || order.indexOf(a.type) - order.indexOf(b.type));
  const [first, second] = ranked;
  if (!first || first.score < 2) return { type: FALLBACK_TYPE, high: false, terms: [], rival: null };

  let high = !second || first.score > second.score;
  // "tienda de videojuegos": el segundo tema solo describe al primero, así que no hay empate real.
  if (!high && first.end <= second.start) {
    high = tokens.slice(first.end, second.start).some((t) => COMPLEMENT.has(t));
  }
  return { type: first.type, high, terms: first.terms.map((t) => t.shown), rival: high ? null : second?.type ?? null };
}

// ---- Compatibilidad, precio y elección ----

/** `modelProviders` ausente o ["*"] significa que el agente admite cualquier proveedor. */
export function isCompatible(agent, model) {
  const providers = agent?.modelProviders;
  return Boolean(agent && model) && (!providers || providers.includes('*') || providers.includes(model.provider));
}

/** USD por millón con una mezcla de 3 tokens de entrada por 1 de salida; null si no hay precio. */
export function blendedPrice(model) {
  return model?.price ? (model.price.input * 3 + model.price.output) / 4 : null;
}

const LEVEL = { flagship: 3, balanced: 2, light: 1 };
const TIER_LEVEL = { top: 3, balanced: 2, fast: 1, open: 2 };
// Posición del modelo dentro de la gama de su propio proveedor; no compara proveedores.
const levelOf = (model) => LEVEL[model?.lineup] ?? TIER_LEVEL[model?.tier] ?? 2;
const byId = (a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
const cheap = (model) => blendedPrice(model) ?? Infinity;
const rich = (model) => blendedPrice(model) ?? -1;
const diff = (a, b) => (a === b ? 0 : a - b); // evita Infinity - Infinity

function modelComparator(seat, base, priority) {
  const fit = (m) => (m.bestFor.includes(seat.role) ? 0 : 1);
  const foreign = (m) => (base && m.provider === base.provider ? 0 : 1);
  if (priority === 'cost') {
    return (a, b) => fit(a) - fit(b) || diff(cheap(a), cheap(b)) || foreign(a) - foreign(b) || byId(a, b);
  }
  if (priority === 'quality') {
    return (a, b) => fit(a) - fit(b) || foreign(a) - foreign(b) || levelOf(b) - levelOf(a) ||
      diff(rich(b), rich(a)) || byId(a, b);
  }
  const suggested = (m) => (m.id === seat.modelId ? 0 : 1);
  const distance = (m) => Math.abs(levelOf(m) - levelOf(base));
  return (a, b) => suggested(a) - suggested(b) || fit(a) - fit(b) || distance(a) - distance(b) ||
    foreign(a) - foreign(b) || diff(cheap(a), cheap(b)) || byId(a, b);
}

function pickAgent(seat, model, agents) {
  const suggested = agents.find((a) => a.id === seat.agentKindId);
  if (isCompatible(suggested, model)) return suggested;
  const breadth = (a) => (!a.modelProviders || a.modelProviders.includes('*') ? 99 : a.modelProviders.length);
  const role = (a) => (a.roles.includes(seat.role) ? 0 : 1);
  const category = (a) => (a.category === suggested?.category ? 0 : 1);
  return agents.filter((a) => isCompatible(a, model)).sort((a, b) =>
    role(a) - role(b) || category(a) - category(b) || breadth(a) - breadth(b) ||
    agents.indexOf(a) - agents.indexOf(b))[0] ?? null;
}

function pickSeats(seats, teamSize) {
  if (teamSize === 'full') return seats;
  const essential = seats.filter((s) => s.essential);
  const ordered = [...essential, ...seats.filter((s) => !s.essential)];
  const count = teamSize === 'solo'
    ? Math.min(2, Math.max(1, essential.length))
    : Math.min(4, Math.max(3, essential.length));
  const chosen = new Set(ordered.slice(0, count));
  return seats.filter((s) => chosen.has(s));
}

const labelOf = (type) => PROJECT_TYPES.find((t) => t.id === type)?.label ?? type;
const listNames = (names) => {
  if (names.length < 2) return names.join('');
  const last = names.at(-1);
  return `${names.slice(0, -1).join(', ')} ${/^h?i(?!e)/i.test(last) ? 'e' : 'y'} ${last}`;
};
const usd = (n) => `${n.toFixed(2)} USD`;

export function recommend(
  { text = '', projectType, priority = 'balanced', teamSize = 'small', openOnly = false } = {},
  { models, agents, templates },
) {
  if (!['quality', 'balanced', 'cost'].includes(priority)) priority = 'balanced';
  if (!['solo', 'small', 'full'].includes(teamSize)) teamSize = 'small';

  const reasons = [];
  let type;
  let confidence;
  if (PROJECT_TYPES.some((t) => t.id === projectType)) {
    type = projectType;
    confidence = 'high';
    reasons.push(`Elegiste el tipo de proyecto "${labelOf(type)}".`);
  } else {
    const found = detect(text);
    type = found.type;
    confidence = found.high ? 'high' : 'low';
    if (found.terms.length) {
      reasons.push(`Parece un proyecto de tipo "${labelOf(type)}" porque mencionas: ${listNames(found.terms.slice(0, 4))}.`);
      if (found.rival) reasons.push(`También podría ser "${labelOf(found.rival)}"; confirma el tipo si no acertamos.`);
    } else {
      reasons.push('La descripción no basta para reconocer el tipo de proyecto, así que partimos de un equipo base. Elige un tipo o añade detalles.');
    }
  }

  const template = templates.find((t) => t.projectTypes.includes(type)) ??
    templates.find((t) => t.projectTypes.includes(FALLBACK_TYPE)) ?? templates[0];

  const pool = models.filter((m) => (!openOnly || m.openWeights) && agents.some((a) => isCompatible(a, m)));
  const chosen = pool.length ? pickSeats(template.seats, teamSize) : [];
  const seats = chosen.map((seat) => {
    const base = models.find((m) => m.id === seat.modelId);
    const compare = modelComparator(seat, base, priority);
    const model = [...pool].sort(compare)[0];
    const agent = pickAgent(seat, model, agents);
    const alternatives = pool
      .filter((m) => m.id !== model.id && m.bestFor.includes(seat.role) && isCompatible(agent, m))
      .sort(compare)
      .slice(0, 2);
    return { ...seat, agentKindId: agent.id, modelId: model.id, model, agent, alternatives };
  });

  if (!pool.length) {
    reasons.push('No hay en el catálogo modelos que cumplan tus filtros.');
    return { projectType: type, confidence, template, seats, reasons };
  }

  const omitted = template.seats.filter((s) => !chosen.includes(s)).map((s) => s.label);
  const count = seats.length === 1 ? '1 puesto' : `${seats.length} puestos`;
  if (teamSize === 'solo') {
    reasons.push(`Equipo mínimo de ${count}: ${listNames(chosen.map((s) => s.label))}. Si el alcance es pequeño, puedes empezar solo con el primero.`);
  } else if (omitted.length) {
    reasons.push(`Equipo de ${count}, con prioridad para los esenciales. Quedan para después: ${listNames(omitted)}.`);
  } else {
    reasons.push(`Incluye todos los puestos de la plantilla (${count}).`);
  }

  if (priority === 'cost') {
    const average = (list) => list.reduce((sum, m) => sum + blendedPrice(m), 0) / list.length;
    const now = seats.map((s) => s.model).filter((m) => m.price);
    const before = chosen.map((s) => models.find((m) => m.id === s.modelId)).filter((m) => m?.price);
    let line = 'Priorizamos costo: en cada puesto va el modelo con menor precio publicado entre los adecuados para ese rol';
    if (now.length === seats.length && before.length === seats.length) {
      line += `. Promedio: ${usd(average(now))} por millón de tokens, frente a ${usd(average(before))} con los modelos de la plantilla (3 tokens de entrada por 1 de salida)`;
    }
    reasons.push(`${line}.`);
  } else if (priority === 'quality') {
    reasons.push(openOnly
      ? 'Priorizamos calidad: en cada puesto va un modelo de la gama alta de su proveedor, si hay uno adecuado para el rol.'
      : 'Priorizamos calidad: en cada puesto va el modelo de gama más alta del proveedor sugerido que sea adecuado para el rol, aunque cueste más.');
  } else {
    reasons.push(openOnly
      ? 'Buscamos equilibrio: modelos de nivel parecido a los de la plantilla y, a igualdad, los de menor precio.'
      : 'Buscamos equilibrio: se mantienen los modelos de la plantilla, más capaces donde un error cuesta caro y más ligeros en tareas de volumen.');
  }

  if (openOnly) {
    reasons.push('Todos los modelos, también las alternativas, tienen pesos abiertos. Revisa la licencia de cada uno antes de usarlo en un producto.');
  }
  const swapped = seats.filter((s, i) => s.agentKindId !== chosen[i].agentKindId);
  if (swapped.length) {
    reasons.push(`Cambiamos el agente en ${listNames(swapped.map((s) => s.label))} para que sea compatible con el modelo elegido.`);
  }
  const unpriced = [...new Set(seats.filter((s) => !s.model.price).map((s) => s.model.name))];
  if (unpriced.length) reasons.push(`Sin precio de API confirmado en el catálogo: ${listNames(unpriced)}.`);

  return { projectType: type, confidence, template, seats, reasons };
}
