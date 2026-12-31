// Puestos que la persona puede sumar a cualquier equipo. `types` y `signs` dicen cuándo sugerirlos.
export const AREAS = [
  { label: 'Producto y dirección', roles: ['planner', 'researcher', 'generalist'] },
  { label: 'Diseño y desarrollo', roles: ['designer', 'developer', 'frontend', 'backend', 'data'] },
  { label: 'Calidad y operación', roles: ['qa', 'reviewer', 'security', 'devops'] },
  { label: 'Marketing y clientes', roles: ['marketing', 'seo', 'writer', 'support'] },
  { label: 'Legal y finanzas', roles: ['legal', 'finance'] },
];
export const areaOf = (seat) => AREAS.find((a) => a.roles.includes(seat.area ?? seat.role)) ?? AREAS[0];

// Tareas con reglas claras o de texto corto: las hace bien un modelo ligero.
const LIGHT_WORK = new Set(['writer', 'marketing', 'seo', 'support', 'qa']);
/** Nivel más bajo que suele bastar para el puesto. El más capaz nunca es el inicial: el PM sube de nivel si hace falta. */
export const levelFor = (role) => (LIGHT_WORK.has(role) ? 'light' : 'balanced');

/** El modelo más barato de ese nivel; sin precio confirmado va al final. */
export function economicModel(role, models, priceOf) {
  const cheapest = (list) => [...list].sort((a, b) => (priceOf(a) ?? Infinity) - (priceOf(b) ?? Infinity) || (a.id < b.id ? -1 : 1))[0] ?? null;
  const level = levelFor(role);
  return cheapest(models.filter((m) => m.lineup === level)) ?? cheapest(models.filter((m) => m.lineup === 'balanced')) ?? cheapest(models);
}

export const SPECIALISTS = [
  { id: 'seo', role: 'seo', label: 'SEO', why: 'Hace que el sitio aparezca y se entienda bien en los buscadores.',
    types: ['web', 'ecommerce', 'content'], signs: /\b(seo|google|buscador(es)?|posicionamiento|search engine)\b/ },
  { id: 'legal', role: 'legal', label: 'Asesoría legal', why: 'Señala temas de privacidad, términos, licencias y ventas que conviene revisar con un abogado.',
    types: ['ecommerce', 'support'], signs: /\b(legal(es)?|contratos?|privacidad|terminos|licencias?|pag(o|os|a|an|ue|uen|ar)|cobr\w+|menores|salud|medic\w+|pacientes?|datos personales|privacy|payments?|health)\b/ },
  { id: 'marketing', role: 'marketing', label: 'Marketing', why: 'Define el mensaje, el público y un plan de lanzamiento.',
    types: ['ecommerce', 'content', 'mobile', 'game'], signs: /\b(marketing|lanza\w*|promo\w+|anuncios?|clientes|launch|ads)\b/ },
  { id: 'diseno', role: 'designer', label: 'Diseño', why: 'Da una imagen propia y cuida que sea fácil de usar.', types: ['web', 'mobile', 'game', 'ecommerce'], signs: /\b(disen\w+|logo|marca|design|brand)\b/ },
  { id: 'textos', role: 'writer', label: 'Textos', why: 'Escribe los textos con un tono claro y constante.', types: ['web', 'content', 'ecommerce'], signs: /\b(textos?|blog|articulos?|copy)\b/ },
  { id: 'investigacion', role: 'researcher', label: 'Investigación', why: 'Busca referencias, opciones y datos con su fuente.', types: ['research', 'content'], signs: /\b(investig\w+|competencia|research)\b/ },
  { id: 'datos', role: 'data', label: 'Datos', why: 'Ordena y analiza la información del proyecto.', types: ['data', 'research'], signs: /\b(datos|excel|reportes?|estadistic\w+|analytics)\b/ },
  { id: 'servidor', role: 'backend', label: 'Servidor y datos', why: 'Construye lo que no se ve: cuentas, pedidos y base de datos.', types: ['web', 'mobile', 'automation'], signs: /\b(base de datos|usuarios|cuentas|pedidos|reservas|login|database)\b/ },
  { id: 'pruebas', role: 'qa', label: 'Pruebas', why: 'Comprueba que todo funcione antes de entregarlo.', types: ['web', 'mobile', 'game', 'automation', 'maintenance'], signs: /\b(pruebas?|errores|bugs?)\b/ },
  { id: 'seguridad', role: 'security', label: 'Seguridad', why: 'Revisa cuentas, permisos y datos sensibles.', types: ['ecommerce', 'maintenance'], signs: /\b(segur\w+|contrasenas?|security)\b/ },
  { id: 'publicacion', role: 'devops', label: 'Publicación', why: 'Prepara cómo poner el proyecto en internet.', types: ['web'], signs: /\b(publicar en internet|dominio|hosting|servidor|deploy)\b/ },
  { id: 'finanzas', role: 'generalist', area: 'finance', label: 'Finanzas', why: 'Estima costos, precios y margen con supuestos a la vista.',
    types: ['ecommerce'], signs: /\b(precios?|costos?|presupuesto|finanzas|inversion|rentab\w+|budget|pricing)\b/ },
  { id: 'soporte', role: 'support', label: 'Atención a clientes', why: 'Prepara respuestas y preguntas frecuentes.', types: ['support', 'ecommerce'], signs: /\b(soporte|atencion|whatsapp|preguntas frecuentes)\b/ },
];

const plain = (text) => String(text ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/**
 * Especialistas que el equipo todavía no tiene, los más útiles primero.
 * `suggested`: el texto lo pide, o SEO y legal cuando el tipo de proyecto lo amerita.
 */
export function specialistsFor({ text, projectType, seats }) {
  const roles = new Set(seats.map((s) => s.role));
  const words = plain(text);
  const labels = seats.map((s) => plain(s.label)).join(' ');
  return SPECIALISTS.filter((s) => (s.role === 'generalist' || !roles.has(s.role)) && !labels.includes(plain(s.label))).map(({ types, signs, ...seat }) => {
    const asked = signs.test(words);
    const fits = types.includes(projectType);
    return { ...seat, suggested: asked || (fits && (seat.role === 'seo' || seat.role === 'legal')), rank: (asked ? 2 : 0) + (fits ? 1 : 0) };
  }).sort((a, b) => b.rank - a.rank).map(({ rank, ...seat }) => seat);
}
