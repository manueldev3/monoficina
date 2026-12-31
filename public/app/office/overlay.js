// Textos y burbujas en resolución de pantalla (nunca escalados), con cajas de esquinas pixeladas.
const ICONS = {
  coding: ['.........', '..#...#..', '.#.....#.', '#.......#', '.#.....#.', '..#...#..', '.........'],
  gear: ['...###...', '.#.###.#.', '..#####..', '###...###', '###...###', '..#####..', '.#.###.#.', '...###...'],
  reading: ['.........', '###...###', '#oo#.#oo#', '#ooo#ooo#', '#ooo#ooo#', '#ooo#ooo#', '####.####', '.........'],
  researching: ['..####...', '.#oooo#..', '#oooooo#.', '#oooooo#.', '.#oooo#..', '..#####..', '......##.', '.......##'],
  terminal: ['#########', '#.......#', '#.#.....#', '#..#....#', '#.#.....#', '#...###.#', '#.......#', '#########'],
  testing: ['..#####..', '...#.#...', '...#.#...', '..#...#..', '.#ooooo#.', '.#ooooo#.', '#ooooooo#', '.#######.'],
  writing: ['......##.', '.....#oo#', '....#oo#.', '...#oo#..', '..#oo#...', '.#oo#....', '.###.....', '#........'],
  designing: ['..#####..', '.#o...o#.', '#.......#', '#o...###.', '#...#....', '.#o..#...', '..####...', '.........'],
  planning: ['#########', '#oo#...##', '#oo#.#..#', '####.#..#', '#....#..#', '#.####..#', '#.......#', '#########'],
  talk: ['.#######.', '#.......#', '#.#.#.#.#', '#.......#', '.#######.', '..##.....', '..#......', '.........'],
  hand: ['...#.#...', '.#.#.#.#.', '.#.#.#.#.', '.#######.', '##.#####.', '.#######.', '..#####..', '..#####..'],
  bang: ['....#....', '...###...', '...###...', '...###...', '....#....', '.........', '...###...', '...###...'],
  check: ['.........', '........#', '.......##', '#.....##.', '##...##..', '.##.##...', '..###....', '...#.....'],
};
const TONES = {
  normal: { bg: '#ffffff', ink: '#1d2440', border: '#1d2440' },
  waiting: { bg: '#ffc931', ink: '#1d2440', border: '#1d2440' },
  error: { bg: '#cf3535', ink: '#ffffff', border: '#5f1420' },
  done: { bg: '#e2f6ea', ink: '#14633c', border: '#1f8a57' },
};
const ACCENT = { coding: '#1f8a57', gear: '#1f8a57', reading: '#f2b18f', researching: '#a9d4ff', terminal: '#1f8a57', testing: '#8fe0b4', writing: '#ffc931', designing: '#e8547c', planning: '#2f6fe0', talk: '#7d4fd0' };
export const STATE_COLOR = { idle: '#9aa3c0', thinking: '#5b95ff', working: '#3ccb84', talking: '#b18cf5', waiting: '#ffc931', error: '#ff6b6b', offline: '#6b7391' };
const FONT = '"Avenir Next","Segoe UI",system-ui,sans-serif';

export class Labels {
  constructor() { this.cache = new Map(); this.m = document.createElement('canvas').getContext('2d'); }
  get(key, make) {
    let c = this.cache.get(key);
    if (c) { this.cache.delete(key); this.cache.set(key, c); return c; }
    c = make(); this.cache.set(key, c);
    if (this.cache.size > 240) this.cache.delete(this.cache.keys().next().value);
    return c;
  }
  fit(text, font, max) {
    this.m.font = font;
    const measure = (s) => this.m.measureText(s).width;
    if (measure(text) <= max) return text;
    const chars = [...text];
    let lo = 1, hi = chars.length;
    while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (measure(`${chars.slice(0, mid).join('').trimEnd()}…`) <= max) lo = mid; else hi = mid - 1; }
    return `${chars.slice(0, lo).join('').trimEnd()}…`;
  }
  box(w, h, dpr) {
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.ceil(w * dpr)); c.height = Math.max(1, Math.ceil(h * dpr));
    c.cssW = c.width / dpr; c.cssH = c.height / dpr;
    return c;
  }
  name(text, state, max, selected, dpr) {
    return this.get(`n|${text}|${state}|${max | 0}|${selected}|${dpr}`, () => {
      const font = `600 11px ${FONT}`, t = this.fit(text, font, max - 21);
      const w = Math.ceil(this.m.measureText(t).width) + 21, h = 17, c = this.box(w, h, dpr), g = c.getContext('2d');
      const p = Math.round(dpr * 2);
      stepped(g, 0, 0, c.width, c.height, p, selected ? '#ffc931' : 'rgba(29,36,64,.9)');
      const d = Math.round(6 * dpr), y = Math.round((c.height - d) / 2), x = Math.round(6 * dpr);
      if (selected) stepped(g, x - Math.round(dpr), y - Math.round(dpr), d + 2 * Math.round(dpr), d + 2 * Math.round(dpr), Math.round(dpr), '#1d2440');
      stepped(g, x, y, d, d, Math.round(dpr), STATE_COLOR[state] || STATE_COLOR.idle);
      g.fillStyle = selected ? '#1d2440' : '#ffffff'; g.font = `600 ${11 * dpr}px ${FONT}`; g.textBaseline = 'middle';
      g.fillText(t, 15 * dpr, c.height / 2 + 0.5 * dpr);
      return c;
    });
  }
  seat(label, note, max, dpr) {
    return this.get(`s|${label}|${note}|${max | 0}|${dpr}`, () => {
      const f1 = `600 11px ${FONT}`, f2 = `500 10px ${FONT}`;
      const a = this.fit(label, f1, max - 12), wa = this.m.measureText(a).width;
      const b = this.fit(note, f2, max - 12), wb = this.m.measureText(b).width;
      const c = this.box(Math.ceil(Math.max(wa, wb)) + 12, note ? 29 : 16, dpr), g = c.getContext('2d'), u = Math.round(dpr);
      stepped(g, 0, 0, c.width, c.height, u * 2, '#8d97b8'); stepped(g, u, u, c.width - 2 * u, c.height - 2 * u, u, '#fbfcfe');
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillStyle = note ? '#1d2440' : '#59617f'; g.font = `600 ${11 * dpr}px ${FONT}`; g.fillText(a, c.width / 2, (note ? 9.5 : 8.5) * dpr);
      if (!note) return c;
      g.fillStyle = '#59617f'; g.font = `500 ${10 * dpr}px ${FONT}`; g.fillText(b, c.width / 2, 20.5 * dpr);
      return c;
    });
  }
  sign(text, dpr) {
    return this.get(`z|${text}|${dpr}`, () => {
      const font = `600 10.5px ${FONT}`; this.m.font = font;
      const c = this.box(Math.ceil(this.m.measureText(text).width) + 14, 16, dpr), g = c.getContext('2d');
      stepped(g, 0, 0, c.width, c.height, Math.round(dpr * 2), '#2b3459');
      g.fillStyle = '#e9eefb'; g.font = `600 ${10.5 * dpr}px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(text, c.width / 2, c.height / 2 + 0.5 * dpr);
      return c;
    });
  }
  // dots: 0–3 puntos encendidos (pensando) o null.
  bubble({ icon, text = '', tone = 'normal', dots = null }, max, dpr) {
    return this.get(`b|${icon}|${text}|${tone}|${dots}|${max | 0}|${dpr}`, () => {
      const T = TONES[tone], font = `600 11px ${FONT}`;
      const t = text ? this.fit(text, font, max - 36) : '';
      const tw = t ? this.m.measureText(t).width : 0;
      const w = Math.ceil(dots !== null ? 32 : 28 + (t ? tw + 7 : 0)), h = 24, tail = 5;
      const c = this.box(w, h + tail, dpr), g = c.getContext('2d');
      const u = Math.max(1, Math.round(dpr * 1.5)), H = Math.round(h * dpr), mid = Math.round(c.width / 2);
      g.fillStyle = T.border; g.fillRect(mid - 3 * u, H - u, 6 * u, 2 * u); g.fillRect(mid - 2 * u, H + u, 4 * u, u); g.fillRect(mid - u, H + 2 * u, 2 * u, u);
      stepped(g, 0, 0, c.width, H, 2 * u, T.border); stepped(g, u, u, c.width - 2 * u, H - 2 * u, u, T.bg);
      g.fillStyle = T.bg; g.fillRect(mid - 2 * u, H - u, 4 * u, u); g.fillRect(mid - u, H, 2 * u, u);
      if (dots !== null) {
        const s = Math.round(4 * dpr);
        for (let i = 0; i < 3; i++) { g.fillStyle = i === dots ? '#2f6fe0' : '#b9c6e6'; g.fillRect(Math.round((7 + i * 7) * dpr), Math.round(10 * dpr) - (i === dots ? u : 0), s, s); }
        return c;
      }
      const rows = ICONS[icon] || ICONS.gear, s = Math.max(1, Math.round((14 * dpr) / 9));
      const ix = Math.round(14 * dpr - (9 * s) / 2), iy = Math.round((H - rows.length * s) / 2);
      rows.forEach((r, y) => [...r].forEach((k, x) => { if (k === '.') return; g.fillStyle = k === '#' ? T.ink : ACCENT[icon] || '#ffc931'; g.fillRect(ix + x * s, iy + y * s, s, s); }));
      if (t) { g.fillStyle = T.ink; g.font = `600 ${11 * dpr}px ${FONT}`; g.textBaseline = 'middle'; g.fillText(t, 26 * dpr, H / 2 + 0.5 * dpr); }
      return c;
    });
  }
}
function stepped(g, x, y, w, h, s, color) {
  g.fillStyle = color;
  g.fillRect(x + s, y, w - 2 * s, h); g.fillRect(x, y + s, w, h - 2 * s);
  const q = Math.floor(s / 2);
  if (q) g.fillRect(x + q, y + q, w - 2 * q, h - 2 * q);
}

const hit = (a, b) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
export class Layout {
  constructor() { this.rects = []; }
  free(r) { return !this.rects.some((q) => hit(q, r)); }
  // Prueba posiciones en orden y reserva la primera libre; con force acepta la primera.
  place(options, force = false) {
    const r = options.find((o) => this.free(o)) || (force ? options[0] : null);
    if (r) this.rects.push(r);
    return r;
  }
}
