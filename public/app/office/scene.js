// Fondo estático: jardín, pisos, muros, ventanas, alfombras y sombras. Se dibuja una vez por mapa.
import { TILE as T, rng } from './logic.js';
import { mix } from './avatar.js';
import { placeProp, outlineCanvas } from './props.js';

export const PAD = 40;                      // jardín alrededor del edificio, en px de arte
export const GRASS = '#a5d67f';
const CAP = '#46527f', CAP_L = '#6a79ac', CAP_D = '#2b3459';

const FLOORS = {
  wood(R, x, y, w, h, r) {
    R('#ecc894', x, y, w, h);
    for (let j = 0; j < h; j += 8) {
      R('#d9ae76', x, y + j + 7, w, 1);
      for (let i = (j % 16 ? 14 : 34) + ((j * 7) % 23); i < w; i += 46) R('#d9ae76', x + i, y + j, 1, 7);
      for (let i = 0; i < w; i += 30) { const q = r(); if (q < 0.4) R('#f3d5a6', x + i + (q * 40 | 0), y + j + 2, Math.min(10, w - i - 16 > 0 ? 10 : 0), 1); else if (q > 0.75) R('#e3bb84', x + i + ((q - 0.75) * 40 | 0), y + j + 5, w - i > 18 ? 8 : 0, 1); }
    }
  },
  tiles(a, b, l) { return (R, x, y, w, h) => { R(a, x, y, w, h); for (let j = 0; j < h; j += 16) for (let i = 0; i < w; i += 16) { if (((i + j) / 16) % 2) R(b, x + i, y + j, Math.min(16, w - i), Math.min(16, h - j)); R(l, x + i, y + j, Math.min(16, w - i), 1); R(l, x + i, y + j, 1, Math.min(16, h - j)); } }; },
  carpet(a, b) { return (R, x, y, w, h, r) => { R(a, x, y, w, h); for (let n = 0; n < w * h / 26; n++) R(b, x + (r() * (w - 2) | 0), y + (r() * h | 0), 2, 1); }; },
};
FLOORS.reception = FLOORS.tiles('#f6ead2', '#f0e0c0', '#e3d0ab');
FLOORS.library = FLOORS.carpet('#9cc9b0', '#92bfa6');
FLOORS.board = FLOORS.carpet('#f3dc9c', '#ead08c');
FLOORS.servers = FLOORS.tiles('#a3b3d0', '#9aabca', '#8c9dbf');
FLOORS.lounge = FLOORS.wood;
FLOORS.kitchen = FLOORS.tiles('#fbeee0', '#f1c9ae', '#e6bb9e');
FLOORS.meeting = FLOORS.carpet('#a9c8ea', '#9dbde2');
const PAPER = { reception: ['#fff3d6', '#f2b44f'], library: ['#dcebd8', '#6fa287'], board: ['#fff0c4', '#e39a4a'], servers: ['#cfdaec', '#6f82ad'], kitchen: ['#fde6d8', '#dd8468'], meeting: ['#dce9f8', '#6d95c8'] };

export function renderScene(map) {
  const w = map.W * T + PAD * 2, h = map.H * T + PAD * 2;
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d');
  const r = rng(`scene${map.W}`);
  const R = (col, x, y, ww = 1, hh = 1) => { if (ww > 0 && hh > 0) { g.fillStyle = col; g.fillRect(x, y, ww, hh); } };
  garden(R, g, map, w, h, r);
  g.translate(PAD, PAD);
  const Z = map.zones, WW = map.W * T, HH = map.H * T;

  // sombra del edificio y pisos
  R('rgba(40,60,60,.18)', 4, 14, WW + 2, HH - 6);
  FLOORS.wood(R, 8, 3 * T, WW - 16, HH - 3 * T, r);
  for (const n of ['reception', 'library', 'board', 'servers', 'kitchen', 'meeting']) {
    const z = Z[n]; const y = z.y * T;
    const l = n === 'reception' || n === 'kitchen' || n === 'meeting' ? 8 : 4, q = n === 'servers' || n === 'meeting' ? 8 : n === 'kitchen' ? 0 : 4;
    FLOORS[n](R, z.x * T - l, y, z.w * T + l + q, z.h * T + (z.y === 3 ? 0 : 6), r);
    if (z.y === 3) { R('rgba(120,80,40,.35)', z.x * T - l, y + z.h * T, z.w * T + l + q, 1); R('rgba(255,250,225,.5)', z.x * T - l, y + z.h * T - 1, z.w * T + l + q, 1); }
  }
  R('rgba(120,80,40,.35)', (Z.kitchen.x + Z.kitchen.w) * T, Z.kitchen.y * T, 1, Z.kitchen.h * T);
  // la zona de juntas incluye el paso de la puerta
  FLOORS.meeting(R, (map.mx + 2) * T, map.yB * T, 2 * T, 2 * T, r);
  R('rgba(60,70,120,.35)', (map.mx + 2) * T, map.yB * T, 2 * T, 1);

  // muro del fondo con papel propio por sala
  wallFace(R, 8, 8, WW - 16, 40, PAPER.reception);
  for (const n of ['reception', 'library', 'board', 'servers']) wallFace(R, Z[n].x * T - 4, 8, Z[n].w * T + 12, 40, PAPER[n]);
  backWallDetails(R, g, map);
  for (const s of map.walls) { const [x, w] = span(s, map); wallFace(R, x, s.y * T + 5, w, 27, PAPER[s.kind]); }
  lowerWallDetails(R, map);

  // sombras de contacto bajo los muros
  R('rgba(45,35,90,.13)', 8, 48, WW - 16, 5); R('rgba(45,35,90,.07)', 8, 53, WW - 16, 3);
  for (const s of map.walls) { const [x, w] = span(s, map); R('rgba(45,35,90,.14)', x, (s.y + 2) * T, w, 5); }

  sunlight(g, map);
  for (const o of map.objects) if (o.type === 'rug') rug(R, o);
  doormat(R, Z.door);
  // sombras de los muebles
  g.fillStyle = 'rgba(45,35,90,.2)';
  for (const o of map.objects) {
    if (o.floor || o.wall) continue;
    const p = placeProp(o); if (!p) continue;
    const y = (o.y + o.h) * T;
    g.fillRect(p.x + 1, y - 7, p.s.w + 2, 7); g.fillRect(p.x + 4, y, p.s.w - 5, 2);
  }

  // coronas de los muros
  for (const s of map.walls) { const [x, w] = span(s, map); cap(R, x, s.y * T - 1, w, 7); }
  for (const p of map.partitions) {
    const x = p.x * T + 4, top = p.y0 === 3 ? 6 : map.yB * T + 5, end = (p.y1 + 1) * T;
    if (p.kind === 'glass') { cap(R, x, top - 5, 8, end - top + 5); } else {
      cap(R, x, top, 8, end - 22 - top);
      R('#f7f0e0', x, end - 22, 8, 22); R('#e4d8c2', x + 6, end - 22, 2, 22); R('#8a94b8', x, end - 4, 8, 4); R(CAP_D, x - 1, end - 23, 10, 1); R(CAP_D, x - 1, end - 22, 1, 22); R(CAP_D, x + 8, end - 22, 1, 22);
      R('rgba(45,35,90,.18)', x + 9, end - 6, 4, 7); R('rgba(45,35,90,.1)', x + 9, 52, 3, end - 58);
    }
  }
  cap(R, 0, 0, WW, 9); cap(R, 0, 0, 8, HH); cap(R, WW - 8, 0, 8, HH); cap(R, 0, HH - 12, WW, 8);
  R('#dfd3bd', 0, HH - 4, WW, 8); R('#c3b496', 0, HH + 1, WW, 3); R(CAP_D, 0, HH + 4, WW, 1);
  R('rgba(255,255,255,.1)', 8, 1, WW - 16, 1);
  return c;
}

// Tramo real en px: los muros interiores se unen con los exteriores y con el divisorio.
const span = (s, map) => { const a = s.x === 1 ? 8 : s.x === map.mx ? s.x * T + 4 : s.x * T, b = s.x + s.w >= map.W - 1 ? map.W * T - 8 : (s.x + s.w) * T; return [a, b - a]; };
const cap = (R, x, y, w, h) => { R(CAP_D, x - 1, y - 1, w + 2, h + 2); R(CAP, x, y, w, h); if (w > h) R(CAP_L, x, y, w, 2); else R(CAP_L, x, y, 2, h); };
function wallFace(R, x, y, w, h, [a, b]) {
  R(a, x, y, w, h); R(mix(a, '#3a2f6b', 0.16), x, y, w, 3); R(mix(a, '#3a2f6b', 0.07), x, y + 3, w, 2);
  const m = h > 30 ? 13 : 8;
  R(mix(b, '#ffffff', 0.25), x, y + h - m, w, m); R(mix(b, '#ffffff', 0.6), x, y + h - m, w, 1); R(b, x, y + h - m + 1, w, 1);
  for (let i = 6; i < w; i += 12) R(b, x + i, y + h - m + 2, 1, m - 4);
  R(mix(b, '#2a1f52', 0.35), x, y + h - 2, w, 2);
}
function windowAt(R, x, y, w, h) {
  R('#7d6a5c', x - 3, y - 3, w + 6, h + 6); R('#fffdf6', x - 2, y - 2, w + 4, h + 4);
  R('#86cdf3', x, y, w, h); R('#a6ddf8', x, y + (h >> 1), w, h - (h >> 1)); R('#c9ecfb', x, y + h - 6, w, 6);
  R('#fff', x + 3, y + 4, 8, 2); R('#fff', x + 5, y + 3, 4, 1); if (w > 20) { R('#fff', x + w - 9, y + 7, 7, 2); R('#fff', x + w - 7, y + 6, 3, 1); }
  R('#8cc47a', x, y + h - 4, w, 4); R('#6fae66', x + 2, y + h - 6, 7, 6); R('#6fae66', x + w - 8, y + h - 5, 6, 5);
  R('rgba(255,255,255,.45)', x + 3, y + 1, 2, h - 2); R('#fffdf6', x + (w >> 1) - 1, y, 2, h); R('#e6ddcc', x - 3, y + h + 2, w + 6, 2); R('#a8937c', x - 3, y + h + 4, w + 6, 1);
}
const windowsOf = (map) => {
  const Z = map.zones, out = [{ x: Z.reception.x * T + 6 * T + 3, w: 20 }];
  if (Z.reception.w > 8) out[0].w = 24;
  return out;
};
function backWallDetails(R, g, map) {
  const { reception: rc, library: li, board: bo, servers: se, door } = map.zones;
  for (const w of windowsOf(map)) windowAt(R, w.x, 14, w.w, 18);
  // Puerta de doble hoja con toldo
  const dx = door.x * T;
  R(CAP_D, dx - 3, 13, 38, 35); R('#fffdf6', dx - 2, 14, 36, 34); R('#58bfa6', dx, 17, 32, 31); R('#46a48d', dx + 15, 17, 2, 31);
  for (const q of [2, 19]) { R('#2f7f70', dx + q - 1, 20, 13, 14); R('#bfeafa', dx + q, 21, 11, 12); R('#ecfaff', dx + q + 2, 21, 2, 12); R('#46a48d', dx + q, 38, 11, 7); }
  R('#ffd35c', dx + 12, 35, 2, 4); R('#ffd35c', dx + 18, 35, 2, 4);
  // Rótulo con plátano
  const lx = rc.x * T + 4 * T + 4;
  R(CAP_D, lx - 1, 15, 26, 19); R('#ffc931', lx, 16, 24, 17); R('#ffe58a', lx, 16, 24, 2);
  for (const [x, y, w] of [[15, 20, 2], [15, 21, 3], [15, 22, 3], [14, 23, 4], [13, 24, 4], [11, 25, 5], [8, 26, 7], [6, 27, 8], [7, 28, 5]]) R('#1d2440', lx + x, y, w);
  for (const [x, y, w] of [[15, 22, 2], [14, 23, 3], [13, 24, 3], [11, 25, 4], [8, 26, 5]]) R('#fff7d0', lx + x, y, w);
  // Biblioteca: cuadros asomando sobre los estantes
  R('#fffdf6', li.x * T + li.w * T - 15, 14, 13, 10); R('#e8705a', li.x * T + li.w * T - 13, 16, 9, 6); R('#ffd35c', li.x * T + li.w * T - 11, 18, 3, 3);
  // Pizarra
  const wx = (bo.x + 1) * T, ww = (bo.w - 2) * T;
  R(CAP_D, wx - 2, 12, ww + 4, 27); R('#c3cddd', wx - 1, 13, ww + 2, 25); R('#ffffff', wx + 1, 15, ww - 2, 20); R('#e8eef7', wx + 1, 33, ww - 2, 2);
  R('#3a8fd0', wx + 5, 18, 12, 1); R('#3a8fd0', wx + 5, 18, 1, 6); R('#3a8fd0', wx + 5, 24, 12, 1); R('#3a8fd0', wx + 16, 18, 1, 6); R('#e85d4a', wx + 18, 21, 6, 1); R('#e85d4a', wx + 23, 20, 1, 3);
  R('#5fae4e', wx + 27, 18, 11, 1); R('#5fae4e', wx + 27, 18, 1, 6); R('#5fae4e', wx + 27, 24, 11, 1); R('#5fae4e', wx + 37, 18, 1, 6); R('#8a94b8', wx + 5, 28, 20, 1); R('#8a94b8', wx + 5, 30, 14, 1);
  [['#ffe27a', 0, 0], ['#ff9fb0', 7, 1], ['#9fe0c8', 14, 0], ['#a9d4ff', 3, 8], ['#ffe27a', 11, 8]].forEach(([c, x, y]) => { R(c, wx + ww - 24 + x, 17 + y, 6, 6); R('rgba(40,30,80,.35)', wx + ww - 23 + x, 19 + y, 4, 1); });
  R('#8a94b8', wx + 10, 38, ww - 20, 2); R('#e85d4a', wx + 14, 37, 4, 1); R('#3a8fd0', wx + 20, 37, 4, 1);
  // Servidores: canaletas y rejilla
  R('#8b98b5', se.x * T, 14, se.w * T, 3); R('#b8c4dc', se.x * T, 14, se.w * T, 1); R('#ffc931', se.x * T + 10, 14, 8, 3); R('#e85d4a', se.x * T + 40, 14, 8, 3); R('#5fae4e', se.x * T + 70, 14, 8, 3);
}
function lowerWallDetails(R, map) {
  const [k, , m] = map.walls;
  const ky = k.y * T;
  for (const [x, c] of [[70, '#e85d4a'], [84, '#57ad59'], [98, '#4f8fd0']]) { R('#7d6a5c', k.x * T + x - 1, ky + 9, 12, 11); R('#fffdf6', k.x * T + x, ky + 10, 10, 9); R(c, k.x * T + x + 2, ky + 12, 6, 5); }
  R('#a96d3c', k.x * T + 22, ky + 13, 40, 2); for (let i = 0; i < 6; i++) { R(['#fff', '#ffc931', '#e8705a'][i % 3], k.x * T + 24 + i * 6, ky + 9, 4, 4); }
  // Pantalla de la sala de juntas
  const mx = m.x * T + Math.floor(m.w * T / 2) - 26, my = m.y * T;
  R('#1d2440', mx, my + 9, 44, 17); R('#2f3f73', mx + 2, my + 11, 40, 13);
  [5, 8, 6, 10, 9].forEach((h, i) => R(['#7fe0c0', '#ffc931', '#ff9b80', '#8fd0f2', '#7fe0c0'][i], mx + 5 + i * 5, my + 23 - h, 3, h)); R('#8fd0f2', mx + 31, my + 14, 8, 1); R('#8fd0f2', mx + 31, my + 17, 6, 1); R('#8fd0f2', mx + 31, my + 20, 8, 1);
}
function sunlight(g, map) {
  g.save(); g.fillStyle = 'rgba(255,246,190,.34)';
  const beam = (x, y, w, len) => { for (let j = 0; j < len; j++) g.fillRect(x + (j >> 1), y + j, w, 1); };
  for (const w of windowsOf(map)) { beam(w.x + 2, 50, (w.w >> 1) - 3, 34); beam(w.x + (w.w >> 1) + 1, 50, (w.w >> 1) - 3, 34); }
  // luz cenital suave en la zona de escritorios
  g.fillStyle = 'rgba(255,246,205,.16)';
  const d = map.zones.desks;
  for (let x = d.x * T + 30; x < (d.x + d.w) * T - 70; x += 128) for (let y = d.y * T + 6; y < (d.y + d.h) * T - 30; y += 64) for (let j = 0; j < 44; j++) { g.fillRect(x + (j >> 1), y + j, 22, 1); g.fillRect(x + 26 + (j >> 1), y + j, 22, 1); }
  g.restore();
}
function rug(R, o) {
  const p = { library: ['#e88f6c', '#f7c98f', '#c96f52'], loungeA: ['#f4efe2', '#e8705a', '#d6ccb8'], loungeB: ['#5fa9b8', '#f4efe2', '#478a99'] }[o.v];
  const x = o.x * T, y = o.y * T, w = o.w * T, h = o.h * T;
  R(p[2], x, y + 1, w, h); R(p[0], x, y, w, h); R(p[1], x + 3, y + 3, w - 6, 1); R(p[1], x + 3, y + h - 4, w - 6, 1); R(p[1], x + 3, y + 3, 1, h - 6); R(p[1], x + w - 4, y + 3, 1, h - 6);
  for (let i = 0; i < h; i += 3) { R(p[1], x - 2, y + i, 2, 1); R(p[1], x + w, y + i, 2, 1); }
  for (let i = 12; i < w - 10; i += 12) for (let j = 10; j < h - 8; j += 12) { R(p[2], x + i, y + j, 3, 1); R(p[2], x + i + 1, y + j - 1, 1, 3); }
}
function doormat(R, d) { const x = d.x * T, y = 3 * T + 4; R('#2f7f70', x + 2, y, 28, 9); for (let i = 0; i < 28; i += 4) R('#58bfa6', x + 2 + i, y + 1, 2, 7); R('#ffd35c', x + 2, y, 28, 1); R('#ffd35c', x + 2, y + 8, 28, 1); }

function garden(R, g, map, w, h, r) {
  R(GRASS, 0, 0, w, h);
  for (let n = 0; n < w * h / 160; n++) { const x = r() * w | 0, y = r() * h | 0; R(r() < 0.5 ? '#97ca70' : '#b4e08f', x, y, 2, 1); if (r() < 0.2) R('#8abf66', x + 1, y - 1, 1, 2); }
  // camino de entrada
  const dx = PAD + map.zones.door.x * T;
  R('#cdbb96', dx - 4, 0, 40, PAD); R('#e8dabb', dx - 2, 0, 36, PAD); for (let y = 4; y < PAD; y += 10) { R('#d6c6a2', dx - 2, y, 36, 1); R('#d6c6a2', dx + ((y / 10 | 0) % 2 ? 10 : 22), y, 1, 10); }
  const item = document.createElement('canvas'); item.width = 34; item.height = 40;
  const q = item.getContext('2d', { willReadFrequently: true });
  const draw = (fn, x, y) => { q.clearRect(0, 0, 34, 40); fn((c, a, b, ww = 1, hh = 1) => { q.fillStyle = c; q.fillRect(a + 1, b + 1, ww, hh); }); outlineCanvas(q, 34, 40); g.drawImage(item, x | 0, y | 0); };
  const disc = (S, cx, cy, a, b, c) => { for (let y = -b; y <= b; y++) { const k = Math.round(a * Math.sqrt(1 - (y / (b + 0.5)) ** 2)); S(c, cx - k, cy + y, k * 2 + 1, 1); } };
  const tree = (S) => { S('#8a5a34', 13, 26, 5, 9); S('#6f4528', 16, 26, 2, 9); disc(S, 15, 17, 13, 11, '#4a9a55'); disc(S, 14, 13, 11, 8, '#5fb35f'); disc(S, 11, 9, 6, 4, '#86cf72'); };
  const bush = (S) => { disc(S, 9, 30, 9, 6, '#4a9a55'); disc(S, 8, 28, 7, 4, '#6cbd66'); S('#ff9fb0', 5, 27, 2, 2); S('#fff', 11, 29, 2, 2); S('#ffd35c', 8, 31, 2, 2); };
  const shadow = (x, y, ww) => R('rgba(40,80,50,.22)', x | 0, y | 0, ww, 4);
  const place = (x, y) => { if (r() < 0.45) { shadow(x + 5, y + 33, 24); draw(tree, x, y); } else { shadow(x + 1, y + 34, 21); draw(bush, x, y); } };
  for (let x = 4; x < w - 30; x += 38 + r() * 26) if (Math.abs(x + 15 - dx - 16) > 38) place(x, -4 + r() * 4);
  for (let y = 40; y < h - 50; y += 44 + r() * 30) { place(1 + r() * 3, y); place(w - 35 - r() * 3, y + r() * 14); }
  for (let x = 4; x < w - 30; x += 40 + r() * 34) place(x, h - 39);
}
