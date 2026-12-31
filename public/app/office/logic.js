// Lógica pura de la oficina: sin DOM ni canvas, para poder probarla en Node.
export const TILE = 16;
export const STATES = ['idle', 'thinking', 'working', 'talking', 'waiting', 'error', 'offline'];
export const ROLES = ['planner', 'developer', 'frontend', 'backend', 'designer', 'researcher', 'writer', 'marketing', 'seo', 'legal',
  'data', 'qa', 'reviewer', 'devops', 'security', 'support', 'generalist'];
export const ACTIVITIES = ['coding', 'reading', 'researching', 'terminal', 'testing', 'writing', 'designing', 'planning'];

export function hash(str) {
  let h = 2166136261;
  const s = String(str);
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  h ^= h >>> 13; h = Math.imul(h, 0x5bd1e995); h ^= h >>> 15;
  return h >>> 0;
}
export function rng(seed) {
  let a = (typeof seed === 'number' ? seed : hash(seed)) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------- saneado de datos ----------
const text = (v, max = 120) => (v === null || v === undefined || typeof v === 'object' ? null
  : String(v).replace(/[\u0000-\u001f\u007f]+/g, ' ').trim().slice(0, max) || null);

export function cleanAgent(raw, prev = null) {
  if (!raw || typeof raw !== 'object') return null;
  const id = text(raw.id, 200);
  if (!id) return null;
  const a = { ...(prev || {}), ...raw, id };
  return {
    id,
    name: text(a.name, 80) || id.slice(0, 24),
    role: ROLES.includes(a.role) ? a.role : 'generalist',
    state: STATES.includes(a.state) ? a.state : 'idle',
    activity: ACTIVITIES.includes(a.activity) ? a.activity : null,
    tool: text(a.tool, 60),
    detail: text(a.detail),
    talkingTo: text(a.talkingTo, 200),
    connectedAt: Number.isFinite(a.connectedAt) ? a.connectedAt : 0,
  };
}
export function cleanSeats(seats) {
  if (!Array.isArray(seats)) return [];
  const used = new Set();
  return seats.filter((s) => s && typeof s === 'object').map((s, i) => {
    let id = text(s.id, 200) || `s${i}`;
    while (used.has(id)) id += `_${i}`;
    used.add(id);
    return { id, role: ROLES.includes(s.role) ? s.role : 'generalist', label: text(s.label, 60) || text(s.role, 60) || 'Escritorio' };
  });
}

// ---------- estado → lugar ----------
const ACTIVITY_ZONE = {
  reading: 'library', researching: 'library', terminal: 'servers', testing: 'servers', designing: 'board', planning: 'board',
};
export function zoneFor(agent, byId = new Map()) {
  switch (agent.state) {
    case 'offline': return 'exit';
    case 'waiting': return 'reception';
    case 'error': return 'desk';
    case 'talking': return 'meeting';
    case 'working': return ACTIVITY_ZONE[agent.activity] || 'desk';
    case 'thinking': return 'desk';
    default:
      // Un agente libre acompaña a quien le está hablando.
      for (const o of byId.values()) if (o.state === 'talking' && o.talkingTo === agent.id && o.id !== agent.id) return 'meeting';
      return 'lounge';
  }
}

// ---------- asientos ----------
// prev: Map agentId → clave de escritorio ('seat:ID' | 'extra:N'), también sirve de memoria para quien vuelve.
export function assignDesks(seats, agents, prev = new Map(), current = new Set(prev.keys())) {
  const seatByKey = new Map(seats.map((s) => [`seat:${s.id}`, s]));
  const online = agents.filter((a) => a.state !== 'offline')
    .sort((a, b) => (current.has(b.id) - current.has(a.id)) || (a.connectedAt - b.connectedAt) || (a.id < b.id ? -1 : 1));
  const taken = new Set();
  const out = new Map();
  for (const a of online) {                                   // conserva los asientos que siguen siendo válidos
    const key = prev.get(a.id);
    if (key && !taken.has(key) && seatByKey.get(key)?.role === a.role) { taken.add(key); out.set(a.id, key); }
  }
  for (const a of online) {                                   // el puesto que lleva su nombre
    if (out.has(a.id)) continue;
    const s = seats.find((x) => x.label === a.name && x.role === a.role && !taken.has(`seat:${x.id}`));
    if (s) { taken.add(`seat:${s.id}`); out.set(a.id, `seat:${s.id}`); }
  }
  for (const a of online) {                                   // primer asiento libre con su rol
    if (out.has(a.id)) continue;
    const s = seats.find((x) => x.role === a.role && !taken.has(`seat:${x.id}`));
    if (s) { taken.add(`seat:${s.id}`); out.set(a.id, `seat:${s.id}`); }
  }
  for (const a of online) {                                   // conserva su escritorio extra
    if (out.has(a.id)) continue;
    const key = prev.get(a.id);
    if (key?.startsWith('extra:') && !taken.has(key)) { taken.add(key); out.set(a.id, key); }
  }
  let k = 0;
  for (const a of online) {
    if (out.has(a.id)) continue;
    while (taken.has(`extra:${k}`)) k++;
    taken.add(`extra:${k}`); out.set(a.id, `extra:${k}`);
  }
  let extras = 0;
  for (const key of taken) if (key.startsWith('extra:')) extras = Math.max(extras, Number(key.slice(6)) + 1);
  const desks = [...seats.map((s) => `seat:${s.id}`), ...Array.from({ length: extras }, (_, i) => `extra:${i}`)];
  return { byAgent: out, desks };
}

// ---------- mapa ----------
const widthFor = (rows) => 34 + (rows - 1) * 5 + (rows > 2 ? 1 : 0);
const colsFor = (w) => Math.floor((w - 2) / 4);
export function gridFor(n) {
  let rows = 1;
  while (rows * colsFor(widthFor(rows)) < n) rows++;
  return { rows, W: widthFor(rows), cols: colsFor(widthFor(rows)) };
}

export function buildMap(deskKeys = []) {
  const { rows, W, cols } = gridFor(deskKeys.length);
  const yB = 10 + 4 * rows;
  const H = yB + 9;
  const solid = new Uint8Array(W * H);
  const objects = [];
  const spots = { desk: [], library: [], servers: [], board: [], meeting: [], reception: [], lounge: [], exit: [] };
  const block = (x, y, w = 1, h = 1) => {
    for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) if (i >= 0 && j >= 0 && i < W && j < H) solid[j * W + i] = 1;
  };
  const put = (type, x, y, w = 1, h = 1, o = {}) => { objects.push({ type, x, y, w, h, ...o }); if (!o.free) block(x, y, w, h); };
  // dx/dy: ajuste en px sobre el centro-base de la casilla. ax/ay: casilla libre desde la que se accede.
  const spot = (zone, x, y, dir, pose, o = {}) => {
    const s = { id: `${zone}:${x},${y}`, zone, x, y, dir, pose, ax: o.ax ?? x, ay: o.ay ?? y, seat: !!o.seat,
      px: x * TILE + 8 + (o.dx || 0), py: y * TILE + 13 + (o.dy || 0), chair: o.chair || null };
    if (s.seat) block(x, y);
    spots[zone].push(s);
    return s;
  };

  // Muros exteriores
  block(0, 0, W, 3); block(0, H - 1, W, 1); block(0, 0, 1, H); block(W - 1, 0, 1, H);

  // Franja superior: recepción | biblioteca | pizarra | servidores
  const widths = [8, 7, 7, 7];
  for (let extra = W - 2 - 3 - 29, i = 0; extra > 0; extra--, i++) widths[[1, 2, 3, 0][i % 4]]++;
  const names = ['reception', 'library', 'board', 'servers'];
  const zones = {};
  const partitions = [];
  let cx = 1;
  names.forEach((n, i) => {
    zones[n] = { x: cx, y: 3, w: widths[i], h: 6 };
    cx += widths[i];
    if (i < 3) { partitions.push({ x: cx, y0: 3, y1: 7, kind: 'solid' }); block(cx, 0, 1, 8); cx++; }
  });

  { // Recepción
    const z = zones.reception, x = z.x;
    zones.door = { x: x + 1, y: 2, w: 2, h: 1 };
    solid[2 * W + x + 1] = 0; solid[2 * W + x + 2] = 0;
    put('receptionDesk', x + 4, 4, 3, 1);
    put('plantTall', x, 3);
    put('waterCooler', x + 7, 3);
    for (let i = 8; i < z.w; i++) put('plantSmall', x + i, 3, 1, 1, { v: i });
    for (const [i, y] of [[5, 6], [2, 6], [7, 8], [4, 8], [0, 8], [7, 6]]) spot('reception', x + i, y, 'down', 'raise');
    spot('exit', x + 1, 2, 'up', 'stand');
    spot('exit', x + 2, 2, 'up', 'stand');
  }
  { // Biblioteca
    const z = zones.library, x = z.x;
    const cases = Math.floor(z.w / 2);
    for (let i = 0; i < cases; i++) put('bookcase', x + i * 2, 3, 2, 1, { v: i });
    if (z.w % 2) put('globe', x + z.w - 1, 3);
    objects.push({ type: 'rug', x: x + 1, y: 5, w: z.w - 2, h: 3, floor: true, v: 'library' });
    put('sideTable', x + 3, 6, 1, 1);
    spot('library', x + 1, 6, 'down', 'readSit', { seat: true, ay: 7, chair: 'armchair', dy: 0 });
    spot('library', x + 5, 6, 'down', 'readSit', { seat: true, ay: 7, chair: 'armchair', dy: 0, });
    spot('library', x + 2, 4, 'up', 'browse');
    spot('library', x + 4, 4, 'down', 'read');
    spot('library', x + 3, 8, 'down', 'read');
    spot('library', x + z.w - 1, 5, 'left', 'read');
    spot('library', x, 4, 'up', 'browse');
  }
  { // Pizarra y diseño
    const z = zones.board, x = z.x;
    objects.push({ type: 'whiteboard', x: x + 1, y: 0, w: z.w - 2, h: 3, wall: true });
    put('easel', x + z.w - 1, 4);
    put('designTable', x + 2, 6, 3, 1);
    put('plantSmall', x, 3, 1, 1, { v: 2 });
    spot('board', x + 2, 3, 'up', 'draw');
    spot('board', x + 4, 3, 'up', 'draw');
    spot('board', x + 3, 5, 'down', 'typeStand');
    spot('board', x + 1, 5, 'right', 'think');
    spot('board', x + 5, 8, 'up', 'think');
    spot('board', x + 1, 8, 'up', 'think');
  }
  { // Servidores
    const z = zones.servers, x = z.x;
    for (let i = 0; i < z.w - 1; i++) put('rack', x + i, 3, 1, 1, { v: i });
    put('acUnit', x + z.w - 1, 3);
    put('console', x + 3, 6, 2, 1);
    put('crate', x + z.w - 1, 6);
    spot('servers', x + 1, 4, 'up', 'type');
    spot('servers', x + 4, 5, 'down', 'typeStand', { dx: -8 });
    spot('servers', x + 3, 4, 'up', 'type', { dx: -4 });
    spot('servers', x + 5, 4, 'up', 'type');
    spot('servers', x + 1, 7, 'down', 'tablet');
    spot('servers', x + 5, 8, 'down', 'tablet');
  }

  // Escritorios: huecos fijos, ocupados del centro hacia fuera.
  const off = 1 + Math.floor((W - 2 - cols * 4 + 1) / 2);
  const slots = [];
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) slots.push({ r, c, x: off + c * 4, y: 10 + r * 4 });
  const mid = (cols - 1) / 2;
  slots.sort((a, b) => (Math.abs(a.c - mid) - Math.abs(b.c - mid)) || (a.r - b.r) || (a.c - b.c));
  zones.desks = { x: 1, y: 9, w: W - 2, h: 4 * rows + 1 };
  const desks = new Map();
  deskKeys.forEach((key, i) => {
    const s = slots[i];
    put('desk', s.x, s.y + 1, 3, 1, { key, v: hash(key) });
    const sp = spot('desk', s.x, s.y, 'down', 'typeDesk', { seat: true, dx: 7, dy: -2, ay: s.y - 1, chair: 'deskChair' });
    sp.key = key;
    desks.set(key, { key, x: s.x, y: s.y, spot: sp });
  });
  const deco = ['plantBig', 'loungeNook', 'printer', 'plantBig', 'cabinet', 'pingpong', 'plantBig', 'loungeNook'];
  slots.slice(deskKeys.length).forEach((s, i) => {
    const t = deco[(i + rows) % deco.length];
    if (t === 'plantBig') put(t, s.x + 1, s.y + 1);
    else if (t === 'loungeNook') { put('armchairDeco', s.x, s.y + 1); put('lamp', s.x + 1, s.y + 1); }
    else if (t === 'printer') { put('printer', s.x + 1, s.y + 1); put('plantSmall', s.x, s.y + 1, 1, 1, { v: i }); }
    else if (t === 'cabinet') put('cabinet', s.x, s.y + 1, 2, 1);
    else put('pingpong', s.x, s.y, 3, 2);
  });

  // Franja inferior: cafetería + sala de estar | sala de juntas
  const mw = 11 + Math.floor((W - 34) / 6);
  const mx = W - 2 - mw;                                       // columna del muro divisorio
  zones.kitchen = { x: 1, y: yB + 2, w: 9, h: 6 };
  zones.lounge = { x: 1, y: yB + 2, w: mx - 1, h: 6 };
  zones.meeting = { x: mx + 1, y: yB + 2, w: mw, h: 6 };
  const walls = [{ x: 1, w: 9, y: yB, kind: 'kitchen' }, { x: mx, w: 2, y: yB, kind: 'meeting' }, { x: mx + 4, w: W - 1 - mx - 4, y: yB, kind: 'meeting' }];
  for (const w of walls) block(w.x, w.y, w.w, 2);
  partitions.push({ x: mx, y0: yB + 2, y1: H - 2, kind: 'glass' });
  block(mx, yB, 1, H - yB);
  {
    const y = yB + 2;
    put('fridge', 1, y); put('counter', 2, y, 5, 1); put('vending', 8, y); put('bin', 7, y);
    for (const tx of [3, 7]) {
      put('cafeTable', tx, y + 3, 1, 1);
      spot('lounge', tx - 1, y + 3, 'right', 'coffeeSit', { seat: true, ax: tx - 1, ay: y + 4, chair: 'stool', dx: 1 });
      spot('lounge', tx + 1, y + 3, 'left', 'coffeeSit', { seat: true, ax: tx + 1, ay: y + 4, chair: 'stool', dx: -1 });
    }
    const groups = Math.max(1, Math.floor((mx - 11) / 5));
    for (let g = 0; g < groups; g++) {
      const sx = 11 + g * 5 + (g ? 0 : 0);
      objects.push({ type: 'rug', x: sx, y: y + 1, w: 4, h: 4, floor: true, v: g % 2 ? 'loungeB' : 'loungeA' });
      put('sofa', sx, y + 1, 4, 1, { v: g });
      spot('lounge', sx, y + 1, 'down', 'coffeeSit', { seat: true, ay: y + 2, dx: 9, dy: 1 });
      spot('lounge', sx + 3, y + 1, 'down', 'relaxSit', { seat: true, ay: y + 2, dx: -9, dy: 1 });
      put('coffeeTable', sx + 1, y + 3, 2, 1, { v: g });
      spot('lounge', sx, y + 4, g % 2 ? 'down' : 'right', 'coffeeSit', { seat: true, ay: y + 5, chair: 'beanbag', dx: -2 });
    }
    spot('lounge', 3, y + 1, 'down', 'coffee');
    spot('lounge', 6, y + 1, 'down', 'coffee');
    spot('lounge', 10, y + 3, 'down', 'coffee');
    if (groups * 5 + 11 < mx) put('plantTall', mx - 1, y + 1);
    put('plantSmall', 1, y + 5, 1, 1, { v: 1 });
    // Sala de juntas
    const tw = mw - 5, tx = mx + 3;
    put('meetingTable', tx, y + 2, tw, 2);
    const seats = Math.floor(tw / 2);
    for (let i = 0; i < seats; i++) spot('meeting', tx + i * 2, y + 1, 'down', 'talkSit', { seat: true, dx: 8, ay: y, dy: -3, chair: 'meetingChair' });
    for (let i = 0; i < seats; i++) spot('meeting', tx + i * 2, y + 4, 'up', 'talkSit', { seat: true, dx: 8, ay: y + 5, dy: 2, chair: 'meetingChairUp' });
    spot('meeting', tx + tw, y + 3, 'left', 'talk');
    put('plantTall', W - 2, y);
  }

  const map = { W, H, rows, cols, yB, mx, solid, objects, spots, zones, partitions, walls, desks, door: spots.exit[0], keys: [...deskKeys] };
  // Lugares de pie adicionales cuando una zona se llena.
  const used = new Set(Object.values(spots).flat().map((s) => `${s.x},${s.y}`));
  const poseFor = { library: 'read', servers: 'tablet', board: 'think', meeting: 'talk', reception: 'raise', lounge: 'coffee' };
  for (const [zone, pose] of Object.entries(poseFor)) {
    const z = zones[zone];
    const free = [];
    for (let y = z.y; y < z.y + z.h; y++) for (let x = z.x; x < z.x + z.w; x++) {
      const inDoorway = zone === 'reception' && y < 5 && (x === zones.door.x || x === zones.door.x + 1);
      if (!solid[y * W + x] && !used.has(`${x},${y}`) && !inDoorway) free.push({ x, y, odd: (x % 2) + (y % 2) });
    }
    free.sort((a, b) => a.odd - b.odd || b.y - a.y || a.x - b.x);
    for (const f of free) spot(zone, f.x, f.y, 'down', pose).extra = true;
  }
  return map;
}

export const isFree = (map, x, y) => x >= 0 && y >= 0 && x < map.W && y < map.H && !map.solid[y * map.W + x];

// Primer lugar libre de la zona; con `near` elige el más cercano a ese punto.
export function pickSpot(map, zone, taken, { near = null, key = null, rand = null } = {}) {
  if (zone === 'desk') return map.desks.get(key)?.spot || pickSpot(map, 'lounge', taken);
  const list = map.spots[zone] || [];
  if (zone === 'exit') return list[Math.floor((rand ? rand() : 0) * list.length)];
  let free = list.filter((s) => !taken.has(s.id));
  const main = free.filter((s) => !s.extra);
  if (main.length) free = main;
  if (near && free.length) return free.reduce((a, b) => (dist(b, near) < dist(a, near) ? b : a));
  if (rand && main.length) return free[Math.floor(rand() * free.length)];
  if (free.length) return free[0];
  for (const z of ['lounge', 'meeting', 'library', 'board', 'servers', 'reception']) {
    const s = map.spots[z].find((q) => !taken.has(q.id));
    if (s) return s;
  }
  return null;
}
const dist = (a, b) => Math.abs(a.px - b.px) + Math.abs(a.py - b.py);

// ---------- A* en 4 direcciones con penalización por giro ----------
export function findPath(map, from, to, crowded = null) {
  const { W, H } = map;
  const start = from.y * W + from.x, goal = to.y * W + to.x;
  if (!isFree(map, to.x, to.y) || from.x < 0 || from.y < 0 || from.x >= W || from.y >= H) return null;
  if (start === goal) return [{ x: to.x, y: to.y }];
  const size = W * H;
  const cost = new Float64Array(size * 4).fill(Infinity);
  const came = new Int32Array(size * 4).fill(-1);
  const heap = [];
  const push = (f, n) => {
    let i = heap.length; heap.push([f, n]);
    while (i) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; }
  };
  const pop = () => {
    const top = heap[0], last = heap.pop();
    if (heap.length) {
      heap[0] = last;
      for (let i = 0; ;) {
        const l = 2 * i + 1, r = l + 1; let m = i;
        if (l < heap.length && heap[l][0] < heap[m][0]) m = l;
        if (r < heap.length && heap[r][0] < heap[m][0]) m = r;
        if (m === i) break;
        [heap[m], heap[i]] = [heap[i], heap[m]]; i = m;
      }
    }
    return top;
  };
  const D = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  const h = (x, y) => Math.abs(x - to.x) + Math.abs(y - to.y);
  for (let d = 0; d < 4; d++) { cost[start * 4 + d] = 0; push(h(from.x, from.y), start * 4 + d); }
  while (heap.length) {
    const node = pop()[1];
    const cell = node >> 2, dir = node & 3;
    if (cell === goal) {
      const path = [];
      for (let n = node; n !== -1; n = came[n]) { const c = n >> 2; path.push({ x: c % W, y: (c / W) | 0 }); }
      return path.reverse();
    }
    const x = cell % W, y = (cell / W) | 0;
    for (let d = 0; d < 4; d++) {
      const nx = x + D[d][0], ny = y + D[d][1];
      if (!isFree(map, nx, ny)) continue;
      const nc = ny * W + nx, nn = nc * 4 + d;
      const g = cost[node] + 1 + (d === dir ? 0 : 0.4) + (crowded?.has(nc) ? 2.5 : 0);
      if (g < cost[nn]) { cost[nn] = g; came[nn] = node; push(g + h(nx, ny), nn); }
    }
  }
  return null;
}
// Deja solo las esquinas para que el recorrido sea continuo.
export function simplifyPath(path) {
  return path.filter((p, i) => {
    const a = path[i - 1], b = path[i + 1];
    return !a || !b || (b.x - p.x) !== (p.x - a.x) || (b.y - p.y) !== (p.y - a.y);
  });
}
