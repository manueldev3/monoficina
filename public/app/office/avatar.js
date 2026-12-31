// Los monitos: personitas generadas por semilla, dibujadas píxel a píxel en una rejilla y con contorno automático.
import { rng, ROLES } from './logic.js';

export const FW = 24, FH = 34, FX = 12, FY = 30;      // tamaño del cuadro y punto de apoyo de los pies
const OX = 4, OY = 6;

const SKIN = ['#ffe0c7', '#f9cda6', '#eab58a', '#d6976a', '#b87749', '#8f5636', '#6d3f2a'];
const HAIR = ['#2b2230', '#4a2f27', '#7a4a2a', '#a8642f', '#d99a3e', '#f0cd72', '#c4492f', '#8d93a8', '#2f6f7d', '#d65f83'];
const TOPS = ['#e85d4a', '#f08a3c', '#f2b92f', '#5fae4e', '#2f9e8f', '#3a8fd0', '#4a63cf', '#d95f8e', '#8c5a3c', '#5b6785', '#eef0f6', '#74b8c9'];
const PANTS = ['#39446b', '#4d5a86', '#5b4a44', '#2f3447', '#7a6a55', '#3f6660'];
const SHOES = ['#f3f1ec', '#3a2f3c', '#c74c3c', '#e2b23c'];
const STYLES = ['short', 'spiky', 'bob', 'long', 'ponytail', 'bun', 'afro', 'buzz', 'quiff', 'pigtails', 'mohawk', 'bald'];

const OUTFIT = {
  planner: { cut: 'blazer', tops: ['#3a5fb0', '#6b4e8f', '#a3483f', '#2f7d74'], extra: 'clipboard' },
  developer: { cut: 'hoodie', hat: 'headphones' },
  frontend: { cut: 'striped', hat: 'beanie' },
  backend: { cut: 'hoodie', hat: 'cap' },
  designer: { cut: 'striped', hat: 'beret', extra: 'scarf' },
  researcher: { cut: 'coat', face: 'round' },
  writer: { cut: 'sweater', extra: 'scarf' },
  marketing: { cut: 'blazer', tops: ['#e8547c', '#f0803c', '#22a39a', '#e2a81f'], face: 'shades' },
  data: { cut: 'tie', hat: 'visor' },
  qa: { cut: 'vest', face: 'square' },
  reviewer: { cut: 'tie', face: 'square' },
  devops: { cut: 'overall', hat: 'hardhat' },
  seo: { cut: 'blazer', tops: ['#2b9a6b', '#3f7fd0', '#d98a1f'], face: 'round' },
  legal: { cut: 'tie', tops: ['#2a2f45', '#4a3550'], face: 'square' },
  security: { cut: 'uniform', tops: ['#32477f'], hat: 'guard' },
  support: { cut: 'polo', hat: 'headset' },
  generalist: { cut: 'tee' },
};

const hex = (c) => (c.length === 4 ? [1, 2, 3].map((i) => parseInt(c[i] + c[i], 16)) : [parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16)]);
export function mix(a, b, t) {
  const x = hex(a), y = hex(b);
  return `#${x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, '0')).join('')}`;
}
const dark = (c, t = 0.22) => mix(c, '#2a1f52', t);
const light = (c, t = 0.25) => mix(c, '#fff6d8', t);

export function makeLook(id, role) {
  const r = rng(`${id}|monito`);
  const pick = (a) => a[Math.floor(r() * a.length)];
  const o = OUTFIT[ROLES.includes(role) ? role : 'generalist'];
  const skin = pick(SKIN);
  let hair = pick(HAIR);
  const style = pick(STYLES), top = pick(TOPS), pants = pick(PANTS), shoes = pick(SHOES);
  const roll = [r(), r(), r(), r()];
  if (SKIN.indexOf(skin) > 3 && HAIR.indexOf(hair) > 2 && HAIR.indexOf(hair) < 7) hair = HAIR[Math.floor(roll[3] * 2)];
  return {
    skin, hair, style, pants, shoes, cut: o.cut, hat: o.hat || null, extra: o.extra || null,
    top: o.tops ? o.tops[Math.floor(roll[0] * o.tops.length)] : top,
    accent: TOPS[Math.floor(roll[0] * TOPS.length)],
    face: o.face || (roll[1] < 0.18 ? 'round' : null),
    beard: roll[2] < 0.22 && ['short', 'buzz', 'bald', 'quiff', 'mohawk', 'spiky'].includes(style),
  };
}

// Peinados: tramos [y, x0, x1] sobre una cabeza de 12×11 (x 2–13, y 2–12).
const CAPF = [[0, 5, 10], [1, 3, 12], [2, 2, 13], [3, 2, 13], [4, 2, 13]];
const CAPS = [[0, 5, 10], [1, 3, 12], [2, 2, 13], [3, 2, 13], [4, 2, 13]];
const BACK = [...CAPF, [5, 2, 13], [6, 2, 13], [7, 2, 13], [8, 2, 13], [9, 2, 13], [10, 3, 12]];
const NAPE = [[5, 2, 7], [6, 2, 6], [7, 2, 5], [8, 2, 4], [9, 2, 4], [10, 3, 4]];
const HAIRS = {
  short: { f: [...CAPF, [5, 2, 5], [5, 7, 8], [5, 11, 13], [6, 2, 3], [6, 13, 13], [7, 2, 2], [7, 13, 13]], s: [...CAPS, ...NAPE, [5, 9, 11]], b: BACK },
  spiky: { f: [[-2, 4, 4], [-2, 8, 8], [-2, 11, 11], [-1, 3, 5], [-1, 7, 9], [-1, 11, 12], [0, 2, 13], ...CAPF, [5, 2, 3], [5, 6, 7], [5, 10, 10], [5, 13, 13], [6, 2, 2], [6, 13, 13]],
    s: [[-2, 3, 3], [-2, 7, 7], [-2, 11, 12], [-1, 2, 4], [-1, 6, 8], [-1, 10, 12], [0, 2, 13], ...CAPS, ...NAPE, [5, 10, 10], [5, 12, 13], [8, 1, 1]], b: [[-2, 4, 4], [-2, 8, 8], [-2, 11, 11], [-1, 3, 5], [-1, 7, 9], [-1, 11, 12], [0, 2, 13], ...BACK] },
  bob: { f: [...CAPF, [5, 1, 14], [6, 1, 3], [6, 5, 7], [6, 12, 14], [7, 1, 2], [7, 13, 14], [8, 1, 2], [8, 13, 14], [9, 1, 2], [9, 13, 14], [10, 1, 3], [10, 12, 14], [11, 1, 3], [11, 12, 14], [12, 2, 3], [12, 12, 13]],
    s: [...CAPS, [5, 1, 13], [6, 1, 8], [7, 1, 7], [8, 1, 7], [9, 1, 7], [10, 1, 7], [11, 1, 7], [12, 2, 6]], b: [...CAPF, [5, 1, 14], [6, 1, 14], [7, 1, 14], [8, 1, 14], [9, 1, 14], [10, 1, 14], [11, 1, 14], [12, 2, 13]] },
  long: { f: [...CAPF, [5, 1, 7], [5, 12, 14], [6, 1, 4], [6, 13, 14], ...[7, 8, 9, 10, 11].flatMap((y) => [[y, 1, 2], [y, 13, 14]]), ...[12, 13, 14, 15].flatMap((y) => [[y, 1, 3], [y, 12, 14]]), [16, 2, 3], [16, 12, 13]],
    s: [...CAPS, [5, 1, 9], [6, 1, 7], [7, 1, 6], [8, 1, 6], [9, 1, 6], [10, 1, 6], [11, 1, 6], [12, 1, 5], [13, 1, 5], [14, 1, 5], [15, 1, 4], [16, 2, 4]], b: [...CAPF, ...[5, 6, 7, 8, 9, 10, 11, 12, 13].map((y) => [y, 1, 14]), [14, 2, 13], [15, 3, 5], [15, 7, 8], [15, 10, 12]] },
  ponytail: { f: [...CAPF, [5, 2, 6], [5, 10, 13], [6, 2, 3], [6, 13, 13], [7, 2, 2], [-1, 12, 14], [0, 12, 15], [1, 13, 15], [2, 14, 15]], s: [...CAPS, [5, 2, 7], [6, 2, 6], [7, 2, 5], [8, 3, 4], [2, 0, 1], [3, -1, 1], [4, -2, 1], [5, -2, 0], [6, -2, 0], [7, -2, 0], [8, -2, -1], [9, -2, -1], [10, -1, -1]], b: [...BACK, [11, 7, 9], [12, 7, 9], [13, 7, 9], [14, 7, 8], [15, 7, 8]] },
  bun: { f: [[-4, 6, 9], [-3, 5, 10], [-2, 5, 10], [-1, 6, 9], ...CAPF, [5, 2, 4], [5, 11, 13], [6, 2, 2], [6, 13, 13]], s: [[-3, 1, 4], [-2, 0, 5], [-1, 0, 5], [0, 1, 4], ...CAPS, ...NAPE], b: [[-4, 6, 9], [-3, 5, 10], [-2, 5, 10], [-1, 6, 9], ...BACK] },
  afro: { f: [[-3, 4, 11], [-2, 2, 13], [-1, 1, 14], [0, 0, 15], [1, 0, 15], [2, 0, 15], [3, 0, 15], [4, 0, 15], [5, 0, 4], [5, 6, 9], [5, 11, 15], [6, 0, 2], [6, 13, 15], [7, 0, 1], [7, 14, 15], [8, 0, 1], [8, 14, 15], [9, 1, 1], [9, 14, 14]],
    s: [[-3, 4, 11], [-2, 2, 13], [-1, 1, 14], [0, 0, 14], [1, 0, 14], [2, 0, 14], [3, 0, 14], [4, 0, 14], [5, 0, 9], [6, 0, 7], [7, 0, 6], [8, 0, 6], [9, 1, 5], [10, 2, 4]], b: [[-3, 4, 11], [-2, 2, 13], [-1, 1, 14], ...[0, 1, 2, 3, 4, 5, 6, 7, 8].map((y) => [y, 0, 15]), [9, 1, 14], [10, 3, 12]] },
  buzz: { f: [[1, 4, 11], [2, 3, 12], [3, 2, 13], [4, 2, 4], [4, 11, 13], [5, 2, 2], [5, 13, 13]], s: [[1, 4, 11], [2, 3, 12], [3, 2, 12], [4, 2, 9], [5, 2, 6], [6, 2, 5], [7, 2, 4]], b: [[1, 4, 11], [2, 3, 12], [3, 2, 13], [4, 2, 13], [5, 2, 13], [6, 2, 13], [7, 2, 13], [8, 3, 12]] },
  quiff: { f: [[-2, 7, 12], [-1, 4, 13], [0, 3, 13], ...CAPF, [5, 2, 3], [5, 11, 13], [6, 2, 2], [6, 13, 13]], s: [[-2, 9, 13], [-1, 6, 14], [0, 4, 14], ...CAPS, ...NAPE, [2, 13, 14]], b: [[-2, 4, 9], [-1, 3, 12], [0, 3, 13], ...BACK] },
  pigtails: { f: [...CAPF, [5, 2, 6], [5, 9, 13], [6, 2, 3], [6, 12, 13], [6, 0, 1], [6, 14, 15], ...[7, 8, 9, 10, 11].flatMap((y) => [[y, -1, 1], [y, 14, 16]]), [12, 0, 0], [12, 15, 15]], s: [...CAPS, [5, 2, 9], [6, 2, 7], [7, 2, 6], [8, 3, 6], [9, 3, 6], [10, 3, 6], [11, 3, 6], [12, 4, 6], [13, 4, 5]], b: [...BACK, ...[7, 8, 9, 10, 11].flatMap((y) => [[y, -1, 1], [y, 14, 16]]), [12, 0, 0], [12, 15, 15]] },
  mohawk: { f: [[-4, 7, 8], [-3, 6, 9], [-2, 6, 9], [-1, 6, 9], [0, 6, 9], [1, 6, 9], [2, 6, 9], [3, 6, 9], [4, 7, 8]], s: [[-3, 4, 10], [-2, 2, 12], [-1, 1, 12], [0, 1, 12], [1, 2, 12], [2, 2, 5], [3, 1, 4], [4, 1, 3], [5, 1, 3], [6, 2, 3]], b: [[-4, 7, 8], [-3, 6, 9], [-2, 6, 9], [-1, 6, 9], ...[0, 1, 2, 3, 4, 5, 6, 7, 8].map((y) => [y, 6, 9])] },
  bald: { f: [], s: [], b: [] },
};

function paint(look, dir, pose, f) {
  const px = new Array(FW * FH).fill(null);
  const hairMask = new Uint8Array(FW * FH);
  const at = (x, y) => (y + OY) * FW + x + OX;
  const inside = (x, y) => x + OX >= 0 && x + OX < FW && y + OY >= 0 && y + OY < FH;
  const R = (c, x, y, w = 1, h = 1) => { for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) if (inside(i, j)) px[at(i, j)] = c; };
  const L = look, sk = L.skin, skD = dark(sk, 0.18), t = L.top, tD = dark(t), tL = light(t), pa = L.pants, paD = dark(pa, 0.3);
  const sit = pose.endsWith('Sit'), base = pose.replace('Sit', '');
  const walk = pose === 'walk', step = walk && f % 2 === 1;
  const cheer = pose === 'cheer';
  const b = (sit ? 2 : 0) + (step ? 1 : 0) + ((base === 'stand' || base === 'coffee' || base === 'raise') && !sit && f % 2 ? 1 : 0);
  const eyesUp = base === 'think', eyesDown = ['read', 'tablet', 'typeDesk', 'typeStand'].includes(base);
  const blink = f >= 8; f %= 8;

  // ---- piernas ----
  if (dir === 'left') return null;
  if (dir === 'right') {
    if (sit) { R(paD, 6, 19, 5, 2); R(pa, 6, 19, 5, 1); R(pa, 10, 20, 2, 2); R(L.shoes, 10, 22, 3, 1); }
    else if (step) {
      const a = f === 1;
      R(a ? paD : pa, 4, 19, 3, 2); R(a ? paD : pa, 3, 20, 3, 2); R(L.shoes, 2, 21, 3, 1);
      R(a ? pa : paD, 8, 19, 3, 2); R(a ? pa : paD, 9, 20, 3, 2); R(L.shoes, 10, 22, 3, 1);
    } else { R(paD, 5, 19, 2, 3); R(pa, 6, 19, 4, 3); R(L.shoes, 6, 22, 5, 1); }
  } else if (sit) {
    if (dir === 'down') { R(pa, 4, 19, 3, 2); R(pa, 9, 19, 3, 2); R(paD, 4, 21, 3, 1); R(paD, 9, 21, 3, 1); R(L.shoes, 4, 22, 3, 1); R(L.shoes, 9, 22, 3, 1); } else R(pa, 4, 19, 8, 3);
  } else {
    const l = walk && f === 3 ? 1 : 0, r = walk && f === 1 ? 1 : 0;
    R(pa, 5, 18, 3, 4 - l * 1); R(pa, 8, 18, 3, 4 - r * 1); R(paD, 8, 19, 1, 2);
    R(L.shoes, 4 + (dir === 'up'), 22 - l * 2, 4 - (dir === 'up'), 1); R(L.shoes, 8, 22 - r * 2, 4 - (dir === 'up'), 1);
    if (l) R(paD, 5, 19, 3, 1); if (r) R(paD, 8, 19, 3, 1);
  }

  // ---- torso ----
  const y0 = 13 + b;
  const side = dir === 'right', back = dir === 'up';
  const tx = side ? 5 : 4, tw = side ? 6 : 8;
  R(t, tx, y0, tw, 6); R(tL, tx, y0, tw, 1); R(tD, tx, y0 + 5, tw, 1); R(tD, tx + (side ? 0 : tw - 1), y0 + 1, 1, 5);
  const white = '#f6f4f1';
  if (L.cut === 'striped') { R(white, tx, y0 + 2, tw, 1); R(white, tx, y0 + 4, tw, 1); }
  if (L.cut === 'sweater') { R(tD, tx, y0 + 3, tw, 1); for (let i = 0; i < tw; i += 2) R(tL, tx + i, y0 + 2, 1, 1); }
  if (L.cut === 'coat') { R(white, tx, y0, tw, 6); R('#d5dcea', tx, y0 + 5, tw, 1); R('#d5dcea', tx + tw - 1, y0 + 1, 1, 5); if (!back && !side) { R(t, 7, y0, 2, 4); R('#b9c3d8', 6, y0, 1, 5); R('#b9c3d8', 9, y0, 1, 5); } if (back) R('#d5dcea', 7, y0 + 3, 1, 3); }
  if (L.cut === 'overall') { R('#f1c04a', tx, y0, tw, 2); R('#3f66a8', tx, y0 + 2, tw, 4); R('#33548d', tx, y0 + 5, tw, 1); if (!side) { R('#3f66a8', 5, y0, 1, 2); R('#3f66a8', 10, y0, 1, 2); } if (!back && !side) R('#ffd75c', 7, y0 + 3, 2, 1); }
  if (!back && !side) {
    if (L.cut === 'hoodie') { R(tD, 6, y0, 4, 1); R(white, 6, y0 + 1, 1, 2); R(white, 9, y0 + 1, 1, 2); R(tD, 6, y0 + 4, 4, 1); }
    if (L.cut === 'blazer') { R(white, 6, y0, 4, 2); R(white, 7, y0 + 2, 2, 1); R(tD, 7, y0 + 3, 1, 3); R(L.accent, 7, y0 + 1, 1, 1); }
    if (L.cut === 'tie') { R(white, 4, y0, 8, 5); R('#d9dfeb', 4, y0 + 5, 8, 1); R(t, 7, y0, 2, 5); R(tD, 7, y0 + 4, 2, 1); }
    if (L.cut === 'vest') { R(white, 6, y0, 4, 3); R('#f7d64a', 4, y0 + 3, 8, 1); }
    if (L.cut === 'uniform') { R(tL, 7, y0, 2, 5); R('#ffd75c', 5, y0 + 2, 2, 2); }
    if (L.cut === 'polo') { R(white, 6, y0, 4, 1); R(white, 7, y0 + 1, 2, 1); R('#ffc931', 10, y0 + 2, 1, 1); }
    if (L.cut === 'tee') { R(skD, 7, y0, 2, 1); R(L.accent === t ? white : L.accent, 6, y0 + 2, 4, 2); }
  } else if (back && L.cut === 'hoodie') R(tD, 5, y0, 6, 3);
  if (back && L.cut === 'tie') { R(white, 4, y0, 8, 5); R('#d9dfeb', 4, y0 + 5, 8, 1); }
  if (side && L.cut === 'tie') { R(white, 5, y0, 5, 5); R(t, 10, y0, 1, 4); }
  if (L.cut === 'tee' && back) R(L.accent === t ? white : L.accent, 5, y0 + 1, 6, 3);

  // ---- brazos ----
  const sleeve = L.cut === 'coat' || L.cut === 'tie' ? white : L.cut === 'overall' ? '#f1c04a' : t;
  const sD = dark(sleeve, 0.15);
  const arm = (x, y, h, hx = x, hy = y + h, w = 2) => { R(sleeve, x, y, w, h); R(sD, x, y + h - 1, w, 1); R(sk, hx, hy, 2, 2); };
  const cup = (x, y) => { R('#ffffff', x, y, 3, 3); R('#cfd7e6', x, y + 2, 3, 1); R('#6b4128', x, y, 3, 1); };
  const armsBehind = () => {
    if (back) {
      if (base === 'draw') { arm(2, y0, 4); R(sleeve, 12, y0 - 2, 2, 3); R(sleeve, 13, y0 - 5, 2, 4); R(sk, 13 + (f % 2), y0 - 7, 2, 2); R('#e85d4a', 13 + (f % 2), y0 - 9, 1, 2); } else if (base === 'type' || base === 'browse' || base === 'error') { const q = f % 2; R(sleeve, 2, y0 - 1 - q, 2, 4); R(sk, 2, y0 - 3 - q, 2, 2); R(sleeve, 12, y0 - 2 + q, 2, 4); R(sk, 12, y0 - 4 + q, 2, 2); } else if (base === 'talk' && f % 4 < 2) { arm(2, y0, 4); R(sleeve, 13, y0 - 1, 2, 3); R(sk, 14, y0 - 3, 2, 2); } else if (cheer) { R(sleeve, 0, y0 - 6, 2, 7); R(sk, 0, y0 - 8, 2, 2); R(sleeve, 14, y0 - 6, 2, 7); R(sk, 14, y0 - 8, 2, 2); } else { arm(2, y0 + (walk && f === 1 ? -1 : 0), 4); arm(12, y0 + (walk && f === 3 ? -1 : 0), 4); }
    }
  };
  const armsFront = () => {
    if (back) return;
    if (side) {
      if (base === 'coffee') { const up = f % 8 === 1; R(sleeve, 7, y0 + 1, 3, 2); R(sleeve, 9, y0 + (up ? 0 : 1), 3, 2); cup(12, y0 - (up ? 2 : 0)); R(sk, 11, y0 + (up ? -1 : 1), 2, 2); } else if (base === 'read' || base === 'tablet') { R(sleeve, 7, y0 + 2, 4, 2); R('#c8553d', 11, y0 - 1, 1, 5); R('#fff', 12, y0 - 1, 2, 4); R(sk, 10, y0 + 2, 2, 2); } else if (base === 'think') { R(sleeve, 7, y0 + 1, 4, 2); R(sleeve, 10, y0, 2, 2); R(sk, 10, y0 - 2, 2, 2); } else if (base === 'talk' && f % 4 < 2) { R(sleeve, 7, y0 + 1, 4, 2); R(sk, 11, y0 + (f % 2), 2, 2); } else if (step) { if (f === 1) { R(sleeve, 8, y0 + 1, 2, 3); R(sleeve, 9, y0 + 3, 2, 1); R(sk, 10, y0 + 3, 2, 2); } else { R(sleeve, 5, y0 + 1, 2, 3); R(sk, 4, y0 + 4, 2, 2); } } else { R(sD, 7, y0 + 1, 1, 4); R(sleeve, 7, y0 + 1, 2, 3); R(sk, 7, y0 + 4, 2, 2); }
      return;
    }
    if (cheer) { const q = f % 2; R(sleeve, 0, y0 - 5 - q, 2, 6); R(sleeve, 2, y0, 2, 2); R(sk, 0, y0 - 7 - q, 2, 2); R(sleeve, 14, y0 - 5 - q, 2, 6); R(sleeve, 12, y0, 2, 2); R(sk, 14, y0 - 7 - q, 2, 2); return; }
    if (base === 'raise') { const q = f % 4 < 2 ? 0 : 1; arm(2, y0, 4); R(sleeve, 12, y0, 3, 2); R(sleeve, 14, y0 - 7, 2, 8); R(sD, 14, y0, 2, 1); R(sk, 14 + q, y0 - 10, 2, 3); R(sk, 13 + q, y0 - 11, 1, 1); R(sk, 15 + q, y0 - 11, 1, 1); return; }
    if (base === 'error') { R(sleeve, 0, y0 - 4, 2, 5); R(sleeve, 2, y0, 2, 2); R(sk, 1, y0 - 7, 2, 3); R(sleeve, 14, y0 - 4, 2, 5); R(sleeve, 12, y0, 2, 2); R(sk, 13, y0 - 7, 2, 3); return; }
    if (base === 'read' || base === 'tablet') {
      const tab = base === 'tablet'; arm(2, y0, 3, 3, y0 + 2); arm(12, y0, 3, 11, y0 + 2);
      R(tab ? '#2f3a5c' : '#c8553d', 4, y0 + 1, 8, 5); R(tab ? '#8fe0d0' : '#fffaf0', 5, y0 + 1, 6, 4);
      if (tab) R('#2f8f86', 6, y0 + 2 + (f % 2), 3, 1); else { R('#c9bfae', 8 - (f % 8 === 1 ? 1 : 0), y0 + 1, 1, 4); R('#d9d1c2', 6, y0 + 2, 1, 1); R('#d9d1c2', 9, y0 + 3, 2, 1); }
      return;
    }
    if (base === 'think') { arm(2, y0, 3, 3, y0 + 3); R(sleeve, 4, y0 + 3, 4, 2); R(sleeve, 12, y0, 2, 4); R(sleeve, 9, y0 + 2, 4, 2); R(sk, 9, y0 - 1, 2, 3); return; }
    if (base === 'coffee') { const up = f % 8 === 1; arm(2, y0, 4); R(sleeve, 12, y0, 2, 3); R(sleeve, 10, y0 + (up ? 0 : 2), 3, 2); cup(8, y0 - (up ? 2 : -1)); R(sk, 10, y0 - (up ? 1 : -2), 2, 2); return; }
    if (base === 'talk') { const q = f % 4; arm(2, y0, 4); if (q < 2) { R(sleeve, 12, y0, 2, 3); R(sleeve, 13, y0 + 1, 2, 2); R(sk, 14, y0 - 1 + q, 2, 2); } else arm(12, y0, 4); return; }
    if (base === 'relax') { arm(2, y0, 4, 3, y0 + 4); arm(12, y0, 4, 11, y0 + 4); return; }
    if (base === 'typeStand' || base === 'typeDesk') { const q = f % 2; R(sleeve, 2, y0, 2, 4); R(sleeve, 12, y0, 2, 4); R(sleeve, 3, y0 + 3, 3, 2); R(sleeve, 10, y0 + 3, 3, 2); R(sk, 5, y0 + 3 + q, 2, 2); R(sk, 9, y0 + 4 - q, 2, 2); return; }
    arm(2, y0 + (walk && f === 1 ? -1 : 0), 4); arm(12, y0 + (walk && f === 3 ? -1 : 0), 4);
    if (L.extra === 'clipboard' && !walk) { R('#a8743c', 11, y0 + 2, 4, 5); R('#fff', 12, y0 + 3, 2, 3); }
  };
  armsBehind();

  // ---- cabeza ----
  const h = b;
  R(sk, 5, 1 + h, 6, 1); R(sk, 3, 2 + h, 10, 1); R(sk, 3, 3 + h, 10, 10); R(sk, 2, 4 + h, 12, 7); R(skD, 3, 12 + h, 10, 1);
  if (!back && L.style !== 'bald') R(skD, 3, 5 + h, 10, 1);
  if (L.style === 'bald' && !back) R(light(sk, 0.5), 5, 3 + h, 3, 1);
  if (!back) {
    const ink = '#2a2036', worried = base === 'error', happy = cheer;
    const eye = (x) => {
      if (happy) { R(ink, x - 1, 9 + h); R(ink, x, 8 + h); R(ink, x + 1, 9 + h); } else if (worried) { R('#fff', x - 1, 7 + h, 3, 3); R(ink, x, 8 + h, 1, 1); } else if (blink) R(dark(sk, 0.5), x, 9 + h, 1, 1);
      else if (eyesDown) { R(dark(sk, 0.3), x, 8 + h); R(ink, x, 9 + h, 1, 1); } else R(ink, x, (eyesUp ? 7 : 8) + h, 1, 2);
    };
    const blush = mix(sk, '#f0604f', 0.35);
    if (side) { eye(10); R(sk, 14, 9 + h, 1, 1); R(blush, 9, 11 + h, 2, 1); R(skD, 6, 9 + h, 1, 2); R(base === 'talk' && f % 2 ? '#7a2b35' : dark(sk, 0.35), 12, 11 + h, 1, 1); } else {
      eye(5); eye(10); R(blush, 3, 10 + h, 2, 1); R(blush, 11, 10 + h, 2, 1);
      if (happy || (base === 'talk' && f % 2) || worried) R('#7a2b35', 7, 11 + h, 2, 1); else if (base !== 'coffee') R(dark(sk, 0.35), 7, 11 + h, 2, 1);
      if (L.beard) { R(L.hair, 3, 11 + h, 10, 2); R(L.hair, 2, 9 + h, 1, 3); R(L.hair, 13, 9 + h, 1, 3); R(L.hair, 4, 13 + h, 8, 1); R(dark(sk, 0.45), 7, 11 + h, 2, 1); }
    }
    if (L.beard && side) { R(L.hair, 6, 11 + h, 7, 2); R(L.hair, 6, 9 + h, 1, 3); }
    const glass = '#f7fbff', rim = L.face === 'round' ? '#3b3350' : '#b3372f';
    if (L.face === 'shades') { R('#2a2036', side ? 8 : 3, 8 + h, side ? 5 : 10, 1); if (side) R('#2a2036', 9, 8 + h, 4, 2); else { R('#2a2036', 4, 8 + h, 3, 2); R('#2a2036', 9, 8 + h, 3, 2); R('#6f7fc0', 4, 8 + h); R('#6f7fc0', 9, 8 + h); } } else if (L.face && !worried && !happy) {
      const lens = (x) => { R(rim, x - 1, 7 + h, 3, 4); R(glass, x, 8 + h, 1, 2); if (L.face === 'round') { R(rim, x - 1, 7 + h, 3, 1); } R(glass, x - 1, 8 + h, 3, 2); R(rim, x - 2, 8 + h, 1, 2); R(rim, x + 2, 8 + h, 1, 2); R(ink, x, (eyesUp ? 8 : 8) + h, 1, blink ? 1 : 2); };
      if (side) { lens(10); R(rim, 5, 8 + h, 3, 1); } else { lens(5); lens(10); R(rim, 7, 8 + h, 2, 1); }
    }
  }
  // Pelo con luz y sombra calculadas desde su silueta.
  const style = HAIRS[L.style] || HAIRS.short;
  const covers = ['beanie', 'cap', 'beret', 'hardhat', 'guard'].includes(L.hat);
  for (const [y, a, z] of style[back ? 'b' : side ? 's' : 'f']) {
    if (covers && y < 1) continue;
    for (let x = a; x <= z; x++) if (inside(x, y + h)) { px[at(x, y + h)] = L.hair; hairMask[at(x, y + h)] = 1; }
  }
  const hD = dark(L.hair, 0.3), hL = light(L.hair, 0.28);
  for (let i = FW; i < px.length - FW; i++) if (hairMask[i]) {
    if (!hairMask[i + FW]) px[i] = hD;
    else if (!hairMask[i - FW] && hairMask[i - 1] && hairMask[i + 1]) px[i] = hL;
  }
  if (L.style !== 'bald' && !back) for (let x = 4; x < 8; x++) if (hairMask[at(x, 2 + h)]) px[at(x, 2 + h)] = hL;
  if (back && !['afro', 'mohawk', 'buzz', 'bald'].includes(L.style)) for (const [x, a, z] of [[4, 6, 9], [7, 7, 12], [11, 5, 8], [9, 9, 13], [3, 10, 13], [12, 10, 13]]) for (let y = a; y <= z; y++) if (hairMask[at(x, y + h)]) px[at(x, y + h)] = mix(L.hair, hD, 0.6);
  if (L.style === 'afro') for (const [x, y] of [[3, 0], [7, -1], [11, 1], [5, 2], [13, 3], [9, 3], [1, 4]]) if (hairMask[at(x, y + h)]) px[at(x, y + h)] = hL;

  // ---- sombreros y accesorios ----
  const a = L.accent, aD = dark(a), aL = light(a);
  const H = (c, x, y, w = 1, q = 1) => R(c, x, y + h, w, q);
  switch (L.hat) {
    case 'beanie': H(a, 4, -1, 8, 1); H(a, 3, 0, 10, 1); H(a, 2, 1, 12, 3); H(aL, 5, 0, 3, 1); H(aD, 2, 4, 12, 1); for (let i = 2; i < 14; i += 2) H(aL, i, 4); H('#fff', 7, -3, 2, 2); break;
    case 'cap': H(a, 4, 0, 8, 1); H(a, 3, 1, 10, 1); H(a, 2, 2, 12, 2); H(aL, 5, 1, 3, 1); if (side) H(aD, 9, 4, 8, 1); else if (!back) { H(aD, 2, 4, 12, 1); H(aD, 3, 5, 10, 1); H('#fff', 7, 2, 2, 2); } else H(aD, 2, 4, 12, 1); break;
    case 'beret': H('#c23b3b', 2, 0, 11, 1); H('#c23b3b', 0, 1, 14, 2); H('#a02d33', 1, 3, 12, 1); H('#e0655c', 3, 1, 4, 1); H('#c23b3b', 6, -1, 2, 1); break;
    case 'hardhat': H('#ffc931', 4, -1, 8, 1); H('#ffc931', 3, 0, 10, 2); H('#ffc931', 2, 2, 12, 2); H('#ffe58a', 5, 0, 2, 3); H('#d99a1c', 7, -1, 2, 5); H('#d99a1c', side ? 2 : 1, 4, side ? 14 : 14, 1); break;
    case 'guard': H('#263766', 3, 0, 10, 1); H('#32477f', 1, 1, 14, 2); H('#1d2a52', 2, 3, 12, 1); if (!back) { H('#ffd75c', side ? 11 : 7, 1, 2, 2); H('#141c38', side ? 8 : 3, 4, side ? 8 : 10, 1); } break;
    case 'visor': H('#2f9e8f', 2, 3, 12, 1); if (!back) H('#59c9b8', side ? 8 : 2, 4, side ? 8 : 12, 1); break;
    case 'headphones': case 'headset': {
      const c = L.hat === 'headset' ? '#3b4570' : a === t ? '#3b4570' : a, cD = dark(c), up = L.style === 'afro' ? -4 : -1;
      if (side) { H(c, 6, up, 3, 1); H(c, 6, up + 1, 1, 7 - up); H(cD, 5, 6, 4, 5); H(c, 5, 6, 3, 4); if (L.hat === 'headset') { H('#3b4570', 9, 11, 3, 1); H('#ffc931', 12, 11, 1, 1); } } else {
        H(c, 4, up, 8, 1); H(c, 2, up + 1, 2, 1); H(c, 12, up + 1, 2, 1); H(c, 1, up + 2, 1, 5 - up); H(c, 14, up + 2, 1, 5 - up); H(cD, 0, 6, 2, 5); H(c, 0, 6, 1, 4); H(cD, 14, 6, 2, 5); H(c, 14, 6, 1, 4);
        if (L.hat === 'headset' && !back) { H('#3b4570', 2, 11, 3, 1); H('#ffc931', 5, 11, 1, 1); }
      } break;
    }
    default:
  }
  if (L.extra === 'scarf') { R(a, side ? 4 : 3, y0 - 0, side ? 8 : 10, 1); R(aD, side ? 4 : 3, y0 + 1, side ? 8 : 10, 1); if (!back) R(a, side ? 9 : 9, y0 + 2, 2, 3); }
  armsFront();
  if (base === 'error' && !back) { R('#6fc3f2', 15, 4 + h + (f % 3), 1, 2); }
  return px;
}

// Contorno: el color vecino oscurecido, para que cada prenda tenga su propio borde.
function outline(px, forced) {
  const out = px.slice();
  for (let y = 0; y < FH; y++) for (let x = 0; x < FW; x++) {
    const i = y * FW + x;
    if (px[i]) continue;
    const n = (y + 1 < FH && px[i + FW]) || (x + 1 < FW && px[i + 1]) || (x > 0 && px[i - 1]) || (y > 0 && px[i - FW]);
    if (n) out[i] = forced || mix(n, '#1b1438', 0.68);
  }
  return out;
}
function toCanvas(px, flip) {
  const c = document.createElement('canvas');
  c.width = FW; c.height = FH;
  const g = c.getContext('2d'), img = g.createImageData(FW, FH);
  for (let y = 0; y < FH; y++) for (let x = 0; x < FW; x++) {
    const v = px[y * FW + (flip ? FW - 1 - x : x)];
    if (!v) continue;
    const [r, gg, b] = hex(v), o = (y * FW + x) * 4;
    img.data[o] = r; img.data[o + 1] = gg; img.data[o + 2] = b; img.data[o + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  return c;
}

export class Avatar {
  constructor(id, role) { this.look = makeLook(id, role); this.cache = new Map(); }
  frame(dir, pose, f, halo = null) {
    const key = `${dir}|${pose}|${f}|${halo || ''}`;
    let c = this.cache.get(key);
    if (!c) {
      let px = outline(paint(this.look, dir === 'left' ? 'right' : dir, pose, f));
      if (halo) px = outline(px, halo);
      c = toCanvas(px, dir === 'left');
      this.cache.set(key, c);
    }
    return c;
  }
}

export function createAvatarCanvas(agentLike, scale = 3) {
  const a = new Avatar(agentLike?.id ?? 'monito', agentLike?.role);
  const s = Math.max(1, Math.round(Number(scale) || 3));
  const src = a.frame('down', 'stand', 0);
  const c = document.createElement('canvas');
  c.width = 20 * s; c.height = 30 * s;
  const g = c.getContext('2d');
  g.imageSmoothingEnabled = false;
  g.drawImage(src, 2, 1, 20, 30, 0, 0, 20 * s, 30 * s);
  c.style.imageRendering = 'pixelated';
  return c;
}
