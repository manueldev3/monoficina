// Mobiliario procedural. Cada mueble: ancho, alto y función de dibujo; el contorno y la sombra se calculan solos.
import { rng, TILE } from './logic.js';
import { mix } from './avatar.js';

const WOOD = '#d79a5b', WOOD_L = '#ecb878', WOOD_D = '#a96d3c', WHITE = '#fbfaf6', GREY = '#c9d2e2', NAVY = '#3b4570', STEEL = '#8b98b5';
const LEAF = ['#3f8f4f', '#57ad59', '#7ccb6a'], POT = ['#e07a4f', '#f0a53a', '#4f8fd0', '#f2f0ea', '#d65f83'];
const BOOKS = ['#d9503f', '#f0a53a', '#4f8fd0', '#3f9a6a', '#8a5fc0', '#f2e3c0', '#e87f9a', '#2f6f7d'];

const slab = (R, x, y, w, top, front, c) => {         // cuerpo con cara superior y frente
  R(c, x, y, w, top); R(mix(c, '#fff6d8', 0.35), x, y, w, 1);
  R(mix(c, '#3a2350', 0.22), x, y + top, w, front); R(mix(c, '#3a2350', 0.4), x, y + top + front - 1, w, 1);
};
const pot = (R, x, y, w, h, c) => { R(c, x, y, w, h); R(mix(c, '#fff', 0.35), x, y, w, 1); R(mix(c, '#3a2350', 0.25), x + w - 1, y + 1, 1, h - 1); R('#5b3b2e', x + 1, y - 1, w - 2, 1); };
const blob = (R, cx, cy, rx, ry, c) => { for (let y = -ry; y <= ry; y++) { const w = Math.round(rx * Math.sqrt(1 - (y / (ry + 0.5)) ** 2)); R(c, cx - w, cy + y, w * 2 + 1, 1); } };
const cushion = (R, x, y, w, h, c) => { R(c, x, y, w, h); R(mix(c, '#fff', 0.3), x + 1, y, w - 2, 1); R(mix(c, '#2a1f52', 0.2), x, y + h - 1, w, 1); };

const DEF = {
  desk: { w: 48, h: 23, d(R, v) {
    const c = ['#e6ad6c', '#eabb80', '#dca063'][v % 3];
    R(mix(c, '#3a2350', 0.45), 3, 13, 42, 8); R(WHITE, 1, 12, 14, 10); R(GREY, 1, 21, 14, 1); R(GREY, 1, 16, 14, 1); R(STEEL, 6, 14, 4, 1); R(STEEL, 6, 18, 4, 1);
    R(WHITE, 44, 12, 3, 10); R(GREY, 46, 12, 1, 10); R(mix(c, '#3a2350', 0.25), 15, 12, 29, 7);
    slab(R, 0, 0, 48, 11, 2, c); R(mix(c, '#3a2350', 0.08), 4, 4, 9, 1); R(mix(c, '#3a2350', 0.08), 20, 8, 12, 1);
    R('#eef2f8', 9, 3, 13, 4); R('#c3cddd', 9, 6, 13, 1); for (let i = 10; i < 21; i += 2) R('#aab6cc', i, 4, 1, 1);
    const q = v % 4;
    if (q === 0) { R('#fff', 2, 4, 5, 6); R('#b8c3d8', 3, 5, 3, 1); R('#b8c3d8', 3, 7, 3, 1); } else if (q === 1) { pot(R, 2, 4, 5, 4, POT[v % 5]); R(LEAF[1], 2, 0, 2, 3); R(LEAF[2], 4, 1, 3, 2); } else if (q === 2) { R('#fff', 3, 5, 4, 4); R('#6b4128', 3, 5, 4, 1); R('#fff', 7, 6, 1, 2); } else { R('#ffe27a', 2, 4, 4, 4); R('#ff9fb0', 4, 6, 4, 3); }
  } },
  monitor: { w: 23, h: 20, d(R) { R('#4a5578', 9, 15, 5, 3); R('#5b6890', 6, 18, 11, 1); R('#2b3354', 0, 0, 23, 15); R('#46527c', 0, 0, 23, 1); R('#1c2340', 2, 2, 19, 11); } },
  deskChair: { w: 18, h: 20, d(R, v) { const c = ['#4f8fd0', '#e8705a', '#3fa58c', '#f0b03a', '#7f8bb0'][v % 5]; R(NAVY, 8, 14, 2, 4); R(NAVY, 4, 18, 10, 1); R(c, 2, 1, 14, 12); R(c, 1, 3, 16, 8); R(mix(c, '#fff', 0.3), 3, 1, 12, 1); R(mix(c, '#2a1f52', 0.2), 3, 10, 12, 3); } },
  meetingChair: { w: 14, h: 18, d(R) { const c = '#f0a53a'; R(NAVY, 2, 13, 1, 4); R(NAVY, 11, 13, 1, 4); R(c, 1, 0, 12, 13); R('#ffd07a', 2, 0, 10, 1); R('#cf8428', 1, 10, 12, 3); } },
  meetingChairUp: { w: 14, h: 15, d(R) { const c = '#f0a53a'; R(NAVY, 2, 11, 1, 4); R(NAVY, 11, 11, 1, 4); R(c, 1, 0, 12, 11); R('#ffd07a', 2, 0, 10, 1); R('#e29732', 3, 3, 8, 5); R('#cf8428', 1, 9, 12, 2); } },
  stool: { w: 12, h: 9, d(R) { R('#a96d3c', 2, 4, 1, 5); R('#a96d3c', 9, 4, 1, 5); R('#e8705a', 0, 0, 12, 4); R('#ff9b80', 1, 0, 10, 1); R('#b94d40', 0, 3, 12, 1); } },
  beanbag: { w: 20, h: 14, d(R) { blob(R, 9, 7, 9, 6, '#3fb0a0'); blob(R, 8, 5, 6, 3, '#63cdb9'); R('#2c857b', 3, 12, 13, 1); } },
  armchair: { w: 24, h: 22, d(R) { const c = '#d9694f'; R(WOOD_D, 3, 20, 2, 2); R(WOOD_D, 19, 20, 2, 2); R(c, 3, 0, 18, 14); cushion(R, 5, 0, 14, 11, '#e88064'); cushion(R, 0, 8, 5, 12, c); cushion(R, 19, 8, 5, 12, c); cushion(R, 5, 13, 14, 6, '#f0957a'); } },
  sofa: { w: 64, h: 25, d(R, v) { const c = ['#4a86c5', '#e0a13a', '#4fa77f'][v % 3], l = mix(c, '#fff', 0.18); R(WOOD_D, 4, 23, 3, 2); R(WOOD_D, 57, 23, 3, 2); R(c, 2, 1, 60, 16); cushion(R, 5, 0, 27, 13, l); cushion(R, 32, 0, 27, 13, l); cushion(R, 5, 13, 27, 8, mix(c, '#fff', 0.3)); cushion(R, 32, 13, 27, 8, mix(c, '#fff', 0.3)); cushion(R, 0, 8, 6, 15, c); cushion(R, 58, 8, 6, 15, c); R(mix(c, '#2a1f52', 0.3), 5, 21, 54, 2); R(['#ffd35c', '#4a86c5', '#ff9f80'][v % 3], 28, 6, 8, 7); R('#fff', 30, 8, 2, 2); } },
  bookcase: { w: 32, h: 42, d(R, v) {
    const r = rng(v * 77 + 5); R(WOOD_D, 0, 0, 32, 42); R(WOOD, 0, 0, 32, 3); R(WOOD_L, 0, 0, 32, 1); R('#6e4326', 2, 5, 28, 34);
    for (let s = 0; s < 3; s++) { const y = 5 + s * 12; for (let x = 2; x < 29;) { const w = 2 + (r() * 2 | 0), h = 7 + (r() * 4 | 0); if (r() < 0.12) { x += 3; continue; } const c = BOOKS[r() * BOOKS.length | 0]; if (x + w > 30) break; R(c, x, y + 10 - h, w, h); R(mix(c, '#fff', 0.35), x, y + 10 - h, 1, h); if (h > 8) R('#fff3c9', x, y + 12 - h, w, 1); x += w; } R(WOOD, 2, y + 10, 28, 2); R(WOOD_L, 2, y + 10, 28, 1); }
    if (v % 2 === 0) { pot(R, 12, -0, 6, 1, POT[1]); }
  } },
  globe: { w: 14, h: 24, d(R) { R(WOOD_D, 5, 15, 3, 6); R(WOOD, 2, 21, 9, 2); blob(R, 6, 7, 6, 6, '#4f9fd8'); R('#67bd6a', 3, 3, 5, 4); R('#67bd6a', 6, 7, 5, 4); R('#8fd0f2', 2, 4, 1, 3); R('#e2b23c', 13, 3, 1, 9); } },
  sideTable: { w: 14, h: 24, d(R) { R('#e2b23c', 6, 5, 2, 8); R('#ffe9a0', 2, 0, 10, 6); R('#fff8d8', 3, 0, 8, 2); R(WOOD_D, 6, 15, 3, 7); slab(R, 0, 12, 14, 5, 2, WOOD); R('#d9503f', 1, 11, 5, 2); R('#4f8fd0', 1, 10, 4, 1); } },
  plantSmall: { w: 14, h: 22, d(R, v) { const c = POT[v % 5]; pot(R, 3, 13, 8, 8, c); if (v % 3 === 1) { R(LEAF[1], 5, 2, 4, 10); R(LEAF[2], 5, 2, 1, 10); R(LEAF[1], 2, 5, 2, 4); R(LEAF[1], 2, 8, 3, 1); R(LEAF[1], 10, 3, 2, 5); R(LEAF[1], 9, 7, 2, 1); R('#ff9fb0', 6, 0, 2, 2); } else { for (const [x, y, w, h, k] of [[6, 1, 2, 11, 1], [2, 4, 3, 5, 0], [4, 7, 2, 5, 0], [9, 3, 3, 5, 1], [8, 7, 2, 5, 0], [1, 8, 3, 3, 1], [10, 9, 3, 2, 2], [4, 1, 2, 4, 2], [8, 0, 2, 4, 2]]) R(LEAF[k], x, y, w, h); } } },
  plantTall: { w: 20, h: 40, d(R) { pot(R, 5, 29, 10, 10, POT[3]); R('#7a5236', 9, 16, 2, 13); for (const [x, y, rx, ry, k] of [[6, 14, 5, 3, 0], [14, 13, 5, 3, 0], [9, 9, 6, 4, 1], [5, 7, 4, 3, 1], [14, 6, 4, 3, 1], [10, 3, 4, 3, 2], [7, 11, 2, 1, 2], [13, 9, 2, 1, 2]]) blob(R, x, y, rx, ry, LEAF[k]); } },
  plantBig: { w: 26, h: 38, d(R) { pot(R, 7, 27, 12, 10, POT[1]); for (const [x, y, w, h, k] of [[12, 6, 2, 21, 0], [3, 8, 8, 5, 1], [1, 10, 4, 5, 1], [14, 4, 8, 5, 1], [20, 7, 4, 5, 1], [6, 16, 6, 4, 0], [3, 18, 4, 4, 0], [15, 15, 7, 4, 0], [20, 17, 4, 4, 0], [9, 0, 6, 7, 2], [4, 8, 6, 1, 2], [15, 4, 6, 1, 2], [16, 15, 5, 1, 2], [6, 11, 1, 2, 0], [18, 7, 1, 2, 0], [11, 3, 1, 3, 1]]) R(LEAF[k], x, y, w, h); } },
  waterCooler: { w: 13, h: 33, d(R) { R('#9fdcf5', 2, 0, 9, 11); R('#d5f3ff', 3, 1, 2, 9); R('#6fb9dc', 2, 9, 9, 2); R(WHITE, 1, 11, 11, 21); R(GREY, 10, 12, 2, 20); R(NAVY, 3, 15, 7, 5); R('#e85d4a', 4, 16, 1, 2); R('#4f8fd0', 8, 16, 1, 2); } },
  receptionDesk: { w: 52, h: 27, dx: -2, d(R) { slab(R, 0, 5, 52, 8, 13, '#eab06d'); R('#c9834a', 3, 16, 46, 8); for (let i = 5; i < 48; i += 6) R('#b8733e', i, 16, 1, 8); R(WHITE, 0, 5, 52, 3); R('#ffc931', 21, 15, 10, 10); R('#fff', 24, 17, 2, 4); R('#fff', 24, 22, 2, 2); R('#fff', 28, 17, 1, 0); R('#2b3354', 6, 0, 13, 9); R('#7fd0e8', 7, 1, 11, 6); R('#ffc931', 40, 5, 5, 3); R('#fff0b0', 41, 4, 3, 1); pot(R, 33, 4, 5, 4, POT[4]); R(LEAF[1], 33, 0, 5, 3); R(LEAF[2], 34, 0, 2, 2); } },
  designTable: { w: 48, h: 24, d(R) { R(STEEL, 2, 13, 3, 11); R(STEEL, 43, 13, 3, 11); slab(R, 0, 0, 48, 14, 2, '#f7f3ea'); const s = ['#e85d4a', '#f2b92f', '#5fae4e', '#3a8fd0', '#d95f8e']; s.forEach((c, i) => R(c, 3 + i * 3, 3, 3, 6)); R('#cfe6fa', 21, 2, 14, 9); R('#4f8fd0', 23, 4, 6, 1); R('#4f8fd0', 23, 6, 9, 1); R('#4f8fd0', 23, 8, 4, 1); R('#5b6890', 38, 3, 6, 7); R('#e85d4a', 39, 1, 1, 4); R('#ffc931', 41, 0, 1, 5); R('#57ad59', 42, 2, 1, 3); } },
  easel: { w: 18, h: 34, d(R) { R(WOOD_D, 2, 20, 2, 13); R(WOOD_D, 14, 20, 2, 13); R(WOOD_D, 8, 0, 2, 30); R(WHITE, 0, 4, 18, 18); R('#9fdcf5', 2, 6, 14, 8); R('#7ccb6a', 2, 13, 14, 7); R('#57ad59', 2, 16, 14, 4); R('#ffc931', 11, 7, 3, 3); R('#e85d4a', 5, 11, 4, 4); R('#fff', 6, 13, 1, 2); R(WOOD, 0, 22, 18, 2); } },
  rack: { w: 16, h: 42, d(R) { R('#2b3354', 0, 0, 16, 42); R('#4c5a88', 0, 0, 16, 3); R('#6c7bab', 0, 0, 16, 1); R('#1c2340', 2, 5, 12, 33); for (let y = 6; y < 37; y += 5) { R('#3a4670', 2, y, 12, 4); R('#4c5a88', 2, y, 12, 1); R('#232b4a', 9, y + 2, 4, 1); } R('#151a30', 1, 40, 14, 2); } },
  acUnit: { w: 14, h: 34, d(R) { R('#e6ebf4', 0, 0, 14, 34); R('#fff', 0, 0, 14, 2); R('#c3cddd', 12, 2, 2, 32); for (let y = 6; y < 16; y += 2) R('#9aa8c2', 2, y, 9, 1); R('#7fe0c0', 3, 20, 4, 2); R('#4f8fd0', 8, 20, 2, 2); } },
  console: { w: 32, h: 27, d(R) { slab(R, 0, 6, 32, 9, 11, '#6c7bab'); R('#2b3354', 17, 0, 13, 9); R('#1c2340', 18, 1, 11, 6); R('#7fe0c0', 19, 2, 5, 1); R('#7fe0c0', 19, 4, 7, 1); R('#dfe6f3', 3, 9, 11, 3); R('#aab6cc', 4, 10, 9, 1); R('#4c5a88', 3, 18, 26, 6); R('#ffc931', 5, 20, 2, 2); R('#7fe0c0', 9, 20, 2, 2); } },
  crate: { w: 16, h: 18, d(R) { slab(R, 0, 0, 16, 6, 12, '#d9a566'); R('#f0d9a8', 6, 0, 4, 9); R('#8a5a34', 3, 12, 4, 3); } },
  fridge: { w: 16, h: 40, d(R) { R('#e8f1f4', 0, 0, 16, 40); R('#fff', 0, 0, 16, 2); R('#bccbd8', 14, 2, 2, 38); R('#aebfce', 0, 15, 16, 1); R('#7f90a8', 2, 8, 1, 5); R('#7f90a8', 2, 19, 1, 8); R('#ffc931', 7, 5, 3, 3); R('#e85d4a', 9, 20, 3, 4); R('#4f8fd0', 6, 23, 3, 3); } },
  counter: { w: 80, h: 34, d(R) {
    slab(R, 0, 14, 80, 7, 13, '#f4efe4'); R('#7fb8b0', 0, 23, 80, 10); for (let i = 0; i < 80; i += 16) { R('#6aa39b', i + 15, 23, 1, 10); R('#e2f1ec', i + 7, 25, 3, 1); } R('#4c5a88', 0, 33, 80, 1);
    R('#3a3f58', 4, 2, 16, 16); R('#5b6285', 4, 2, 16, 3); R('#cfd7e6', 7, 7, 10, 2); R('#1f2438', 7, 9, 10, 7); R('#fff', 10, 12, 4, 4); R('#e85d4a', 6, 3, 2, 1); R('#7fe0c0', 9, 3, 2, 1);
    for (let i = 0; i < 3; i++) { R(['#fff', '#ffc931', '#e8705a'][i], 23 + i * 5, 13, 4, 4); R('#6b4128', 23 + i * 5, 13, 4, 1); }
    R('#aebccf', 41, 15, 14, 5); R('#8597b0', 42, 16, 12, 3); R('#cfd9e6', 47, 9, 2, 7); R('#cfd9e6', 47, 9, 5, 1); R('#cfd9e6', 51, 9, 1, 3);
    R('#c98a50', 60, 14, 14, 5); blob(R, 64, 12, 3, 2, '#e85d4a'); blob(R, 70, 12, 3, 2, '#ffc931'); blob(R, 67, 10, 3, 2, '#7ccb6a');
  } },
  vending: { w: 16, h: 42, d(R) { R('#e8547c', 0, 0, 16, 42); R('#ff86a4', 0, 0, 16, 2); R('#b53a5f', 14, 2, 2, 40); R('#26304f', 2, 5, 9, 24); const c = ['#ffc931', '#7fe0c0', '#ff9b80', '#8fd0f2']; for (let y = 0; y < 5; y++) for (let x = 0; x < 3; x++) R(c[(x + y * 2) % 4], 3 + x * 3, 6 + y * 5, 2, 3); R('#fff', 12, 8, 1, 6); R('#26304f', 3, 33, 8, 4); } },
  bin: { w: 11, h: 15, d(R) { R('#7f90b0', 1, 3, 9, 12); R('#a7b5d0', 1, 3, 2, 12); R('#5b6890', 0, 0, 11, 4); R('#dfe6f3', 4, 7, 3, 3); } },
  cafeTable: { w: 20, h: 22, d(R) { R(NAVY, 9, 11, 2, 9); R(NAVY, 5, 20, 10, 1); blob(R, 9, 6, 10, 5, '#d8ccb8'); blob(R, 9, 5, 10, 5, '#fffaf0'); R('#fff', 5, 3, 3, 3); R('#6b4128', 5, 3, 3, 1); R('#f0b86a', 11, 5, 5, 2); R('#d98e3e', 11, 6, 5, 1); } },
  coffeeTable: { w: 32, h: 17, d(R, v) { R(WOOD_D, 2, 10, 2, 7); R(WOOD_D, 28, 10, 2, 7); slab(R, 0, 0, 32, 9, 2, WOOD); if (v % 2) { R('#fff', 5, 2, 9, 5); R('#e85d4a', 6, 3, 4, 3); R('#4f8fd0', 18, 3, 8, 4); } else { R('#4f8fd0', 4, 2, 7, 5); R('#fff', 5, 3, 3, 1); R('#fff', 16, 1, 3, 3); R('#6b4128', 16, 1, 3, 1); pot(R, 23, 3, 5, 4, POT[0]); R(LEAF[2], 23, 0, 5, 2); } } },
  plantLow: { w: 16, h: 16, d(R) { pot(R, 1, 8, 14, 7, POT[3]); } },
  printer: { w: 20, h: 26, d(R) { R('#7f90b0', 1, 14, 18, 12); R('#5b6890', 1, 19, 18, 1); R(WHITE, 0, 3, 20, 11); R('#fff', 4, 0, 12, 4); R(GREY, 0, 11, 20, 3); R('#3b4570', 3, 8, 14, 2); R('#7fe0c0', 15, 5, 2, 1); R('#fff', 5, 9, 10, 3); } },
  cabinet: { w: 32, h: 26, d(R) { slab(R, 0, 6, 32, 6, 14, '#8fb0c9'); R('#5f7f9c', 15, 12, 1, 13); R(WHITE, 6, 17, 4, 1); R(WHITE, 21, 17, 4, 1); R('#e85d4a', 3, 0, 4, 8); R('#ffc931', 7, 1, 3, 7); R('#4f8fd0', 10, 0, 4, 8); pot(R, 21, 4, 6, 5, POT[3]); R(LEAF[1], 20, 0, 8, 3); R(LEAF[2], 22, 0, 3, 2); } },
  armchairDeco: { w: 20, h: 21, dx: 0, d(R) { const c = '#5fa98f'; R(WOOD_D, 2, 19, 2, 2); R(WOOD_D, 16, 19, 2, 2); R(c, 2, 0, 16, 13); cushion(R, 4, 0, 12, 10, '#7bc4a8'); cushion(R, 0, 7, 4, 12, c); cushion(R, 16, 7, 4, 12, c); cushion(R, 4, 12, 12, 6, '#92d3b8'); } },
  lamp: { w: 14, h: 40, dx: 6, d(R) { R('#4c5a88', 6, 9, 2, 28); R('#4c5a88', 2, 37, 10, 2); R('#ffd35c', 2, 0, 10, 10); R('#fff1b8', 3, 1, 4, 8); R('#e2a83c', 1, 9, 12, 1); } },
  pingpong: { w: 48, h: 34, d(R) { R(NAVY, 3, 22, 3, 12); R(NAVY, 42, 22, 3, 12); slab(R, 0, 3, 48, 20, 3, '#3f9a6a'); R('#fff', 0, 3, 48, 1); R('#fff', 0, 22, 48, 1); R('#fff', 0, 3, 1, 20); R('#fff', 47, 3, 1, 20); R('#cfe9d8', 1, 12, 46, 1); R('#fff', 23, 0, 2, 22); R('#cfd9e6', 23, 2, 1, 20); R('#e85d4a', 7, 7, 5, 4); R('#8a5a34', 12, 9, 2, 1); R('#fff', 33, 15, 2, 2); } },
  meetingTable: { w: 0, h: 40, d(R, v, W) { R(WOOD_D, 6, 28, 4, 12); R(WOOD_D, W - 10, 28, 4, 12); R(WOOD_D, 6, 39, 4, 1); slab(R, 0, 0, W, 29, 4, WOOD); R(WOOD_L, 2, 2, W - 4, 1); for (let i = 8; i < W - 14; i += 24) { R('#fff', i, 5, 8, 6); R('#b8c3d8', i + 1, 7, 5, 1); R('#fff', i + 8, 20, 8, 6); R('#b8c3d8', i + 9, 22, 5, 1); } const m = W >> 1; R('#3b4570', m - 6, 11, 12, 7); R('#7fe0c0', m - 4, 13, 3, 2); R('#ffc931', m + 1, 13, 3, 2); } },
};

const cache = new Map();
export function prop(type, v = 0, W = 0) {
  const def = DEF[type];
  if (!def) return null;
  const key = `${type}|${v}|${W}`;
  let s = cache.get(key);
  if (s) return s;
  const w = (def.w || W) + 2, h = def.h + 2;
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d', { willReadFrequently: true });
  def.d((col, x, y, ww = 1, hh = 1) => { g.fillStyle = col; g.fillRect(x + 1, y + 1, ww, hh); }, v, W);
  outlineCanvas(g, w, h);
  s = { c, w, h, dx: def.dx || 0 };
  cache.set(key, s);
  return s;
}
export function outlineCanvas(g, w, h) {
  const img = g.getImageData(0, 0, w, h), src = img.data.slice(), d = img.data;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4;
    if (src[i + 3]) continue;
    let n = -1;
    if (y + 1 < h && src[i + w * 4 + 3]) n = i + w * 4; else if (x + 1 < w && src[i + 7]) n = i + 4; else if (x && src[i - 1]) n = i - 4; else if (y && src[i - w * 4 + 3]) n = i - w * 4;
    if (n < 0) continue;
    d[i] = src[n] * 0.35 + 18; d[i + 1] = src[n + 1] * 0.35 + 13; d[i + 2] = src[n + 2] * 0.35 + 36; d[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
}
// Posición del sprite de un objeto del mapa: centrado en su huella y apoyado en su borde inferior.
export function placeProp(o) {
  const s = prop(o.type, o.v || 0, o.w * TILE);
  if (!s) return null;
  const fw = o.w * TILE;
  return { s, x: Math.round(o.x * TILE + (fw - s.w) / 2), y: (o.y + o.h) * TILE - s.h + 1, base: (o.y + o.h) * TILE - 2 };
}
