import { h, extLink } from './ui.js';
import { AUTHOR, LICENSE_URL } from '/shared/author.js';

/** Línea de autoría, donación, código y licencia. */
export const creditLine = () => h('p', { class: 'credit' },
  h('span', null, 'Creado por ', extLink(AUTHOR.url, AUTHOR.name)),
  AUTHOR.donateUrl && extLink(AUTHOR.donateUrl, 'Donar'),
  AUTHOR.sourceUrl && extLink(AUTHOR.sourceUrl, 'Código'),
  extLink(LICENSE_URL, 'Licencia AGPL-3.0'));

/** Invitación a contratar al autor; va donde la persona ya vio funcionar su oficina. */
export const hireBlock = () => h('aside', { class: 'hire', 'aria-labelledby': 'hire-title' },
  h('h2', { id: 'hire-title' }, '¿Quieres tu equipo de IA completo?'),
  h('p', null, `${AUTHOR.name}, quien creó Monitos, puede armarlo contigo, a la medida de tu negocio.`),
  extLink(AUTHOR.url, 'Trabajar conmigo', 'btn'));
