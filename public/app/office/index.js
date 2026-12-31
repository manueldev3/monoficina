// Motor de la oficina de Monoficina (Canvas 2D). API pública en docs/CONTRATO.md.
// El canvas debe tener su tamaño definido por CSS; aquí solo se ajusta su resolución interna.
import { TILE as T, rng, hash, cleanAgent, cleanSeats, zoneFor, assignDesks, buildMap, pickSpot, findPath, simplifyPath, isFree } from './logic.js';
import { Avatar, FX, FY, FW, FH, createAvatarCanvas } from './avatar.js';
import { prop, placeProp } from './props.js';
import { renderScene, PAD, GRASS } from './scene.js';
import { Labels, Layout } from './overlay.js';

export { createAvatarCanvas };

const ACTIVITY_LABEL = { coding: 'Programando', reading: 'Leyendo', researching: 'Investigando', terminal: 'En la terminal', testing: 'Probando', writing: 'Escribiendo', designing: 'Diseñando', planning: 'Planeando' };
const ZONE_LABEL = { library: 'Biblioteca', board: 'Pizarra', servers: 'Servidores', reception: 'Recepción', kitchen: 'Cafetería', meeting: 'Sala de juntas' };
const LINGER = 3500, PARTY = 1900, FLASH = 2200;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const footX = (x) => x * T + 8, footY = (y) => y * T + 13;

export function createOffice(canvas, { onSelect = () => {}, reducedMotion } = {}) {
  const ctx = canvas.getContext('2d');
  const still = reducedMotion ?? (typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches);
  const scene = document.createElement('canvas'), sg = scene.getContext('2d');       // mundo visible a 1:1
  const mid = document.createElement('canvas'), mg = mid.getContext('2d');           // ampliado entero para escalas no enteras
  const labels = new Labels();
  const random = rng(Date.now() >>> 0);
  const agents = new Map(), actors = new Map(), memory = new Map();
  let guided = false;
  let officeId = null, seats = [], desks = { byAgent: new Map(), desks: [] };
  let map = buildMap([]), bg = renderScene(map), statics = [];
  let primed = false, destroyed = false, raf = 0, timer = 0, last = 0, clock = 0;
  let selected = null, followed = null, hovered = null, particles = [], hits = [];
  let vw = 0, vh = 0, dpr = 1, nextEntry = 0;
  const cam = { x: 0, y: 0, s: 2, auto: true };

  // ---------- mapa y escritorios ----------
  function buildStatics() {
    statics = [];
    for (const o of map.objects) {
      if (o.floor || o.wall) continue;
      const p = placeProp(o);
      if (p) statics.push({ base: p.base, img: p.s.c, x: p.x, y: p.y, o });
    }
    for (const s of Object.values(map.spots).flat()) {
      if (!s.chair) continue;
      const p = prop(s.chair, s.chair === 'deskChair' ? hash(s.key) % 5 : 0);
      const up = s.chair === 'meetingChairUp', y = s.y * T;
      const lift = { deskChair: 18, meetingChair: 12, meetingChairUp: 18, stool: 16, beanbag: 17, armchair: 17 }[s.chair] || 14;
      statics.push({ base: y + (up ? 15 : 9), img: p.c, x: Math.round(s.px - p.w / 2), y: y + lift - p.h, o: null });
    }
    statics.sort((a, b) => a.base - b.base);
  }
  function layout() {
    desks = assignDesks(seats, [...agents.values()], memory, new Set([...actors.values()].filter((x) => x.agent.state !== 'offline').map((x) => x.id)));
    for (const [id, key] of desks.byAgent) memory.set(id, key);
    if (desks.desks.join('\n') !== map.keys.join('\n')) {
      const old = map;
      map = buildMap(desks.desks);
      if (old.W !== map.W || old.H !== map.H) {
        bg = renderScene(map);
        buildStatics();
        for (const a of actors.values()) { a.spot = null; a.zone = null; }
        for (const a of actors.values()) settle(a);
        if (cam.auto) fit(); else clampCam();
      } else {
        bg = renderScene(map);
        buildStatics();
        const byId = new Map(Object.values(map.spots).flat().map((s) => [s.id, s]));
        for (const a of actors.values()) {
          const moving = a.path.length > 0;
          const s = a.spot && byId.get(a.spot.id);
          a.spot = s && (s.zone !== 'desk' || s.key === desks.byAgent.get(a.id)) ? s : null;
          if (!a.spot) a.zone = null;
          else if (moving) go(a, a.spot);
        }
      }
    }
    invalidate();
  }

  // ---------- actores ----------
  function addActor(agent, instant) {
    const r = rng(`${agent.id}|vida`);
    const a = { id: agent.id, agent, av: new Avatar(agent.id, agent.role), x: 0, y: 0, dir: 'down', path: [], spot: null, zone: null, alpha: 1, enterAt: 0,
      tile: { x: map.door.x, y: 2 }, lane: Math.floor(r() * 5) - 2, seed: r() * 10, arrivedAt: 0, movedAt: -1e9, speed: 60, stroll: 0, party: 0, flash: null, smoke: 0, gone: false };
    actors.set(agent.id, a);
    if (instant || still) settle(a);
    else {
      const door = map.spots.exit[actors.size % 2];
      a.x = door.px; a.y = door.py - 2; a.alpha = 0; a.tile = { x: door.x, y: door.y };
      a.enterAt = Math.max(clock, nextEntry); nextEntry = a.enterAt + 550;
    }
  }
  const reserved = (self) => { const s = new Set(); for (const a of actors.values()) if (a !== self && a.spot && a.zone !== 'exit') s.add(a.spot.id); return s; };
  const wanted = (a) => (a.gone ? 'exit' : zoneFor(a.agent, agents));
  function choose(a, zone) {
    const target = zone === 'meeting' && actors.get(a.agent.state === 'talking' ? a.agent.talkingTo : [...agents.values()].find((o) => o.talkingTo === a.id && o.state === 'talking')?.id);
    return pickSpot(map, zone, reserved(a), { key: desks.byAgent.get(a.id), near: target && target.zone === 'meeting' ? target.spot : null, rand: zone === 'lounge' || zone === 'exit' ? random : null });
  }
  // Coloca al agente en su destino sin caminar.
  function settle(a) {
    const zone = wanted(a);
    if (zone === 'exit') { drop(a); return; }
    const s = choose(a, zone);
    if (!s) return;
    Object.assign(a, { zone, spot: s, x: s.px, y: s.py, dir: s.dir, path: [], alpha: 1, enterAt: 0, tile: { x: s.ax, y: s.ay }, arrivedAt: clock, stroll: clock + 9000 + random() * 24000 });
  }
  function drop(a) {
    actors.delete(a.id);
    if (selected === a.id && !agents.has(a.id)) selected = null;
    if (followed === a.id) followed = null;
  }
  function go(a, s) {
    const crowd = new Set();
    for (const o of actors.values()) if (o !== a && o.spot && !o.path.length) crowd.add(o.spot.y * map.W + o.spot.x);
    const tiles = findPath(map, a.tile, { x: s.ax, y: s.ay }, crowd);
    a.spot = s; a.movedAt = clock;
    if (!tiles) { Object.assign(a, { x: s.px, y: s.py, dir: s.dir, path: [], tile: { x: s.ax, y: s.ay }, arrivedAt: clock }); return; }
    a.path = simplifyPath(tiles).map((p, i, all) => (i && i < all.length - 1 ? { x: footX(p.x) + a.lane, y: footY(p.y) + a.lane } : { x: footX(p.x), y: footY(p.y) }));
    if (a.path.length > 1 && Math.hypot(a.path[0].x - a.x, a.path[0].y - a.y) < 10) a.path.shift();
    a.path.push({ x: s.px, y: s.py });
    let len = 0, px = a.x, py = a.y;
    for (const p of a.path) { len += Math.abs(p.x - px) + Math.abs(p.y - py); px = p.x; py = p.y; }
    a.speed = clamp(44 + len / 5, 50, 118) * (a.agent.state === 'waiting' ? 1.2 : 1);
  }
  function decide(a) {
    const zone = wanted(a);
    const key = desks.byAgent.get(a.id);
    const misplaced = zone === 'desk' && a.zone === 'desk' && a.spot?.key !== key;
    if (zone === a.zone && !misplaced && a.spot) {
      if (zone === 'lounge' && !a.path.length && clock > a.stroll && !still) {
        a.stroll = clock + 14000 + random() * 28000;
        const s = choose(a, 'lounge');
        if (s) go(a, s);
      }
      return;
    }
    if (still) { settle(a); return; }
    if (a.party > clock) return;
    if (a.spot && clock - a.movedAt < 600) return;                                        // ráfagas: solo cuenta el último estado
    const errand = ['library', 'servers', 'board', 'meeting'].includes(a.zone);
    if (errand && zone === 'desk' && a.agent.state === 'thinking' && (a.path.length || clock - a.arrivedAt < LINGER)) return;
    if (a.zone === 'meeting' && ['working', 'idle'].includes(a.agent.state) && (a.path.length || clock - a.arrivedAt < 1500)) return;
    const s = choose(a, zone);
    a.zone = zone;
    if (s) go(a, s); else a.movedAt = clock;
  }
  function step(a, dt) {
    if (a.enterAt > clock) return;
    decide(a);
    if (!actors.has(a.id)) return;
    a.alpha = Math.min(1, a.alpha + dt * 4);
    let left = a.speed * dt;
    while (a.path.length && left > 0) {
      const p = a.path[0], dx = p.x - a.x, dy = p.y - a.y, d = Math.hypot(dx, dy);
      if (d > 0.5) a.dir = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : dy > 0 ? 'down' : 'up';
      if (d <= left) {
        a.x = p.x; a.y = p.y; left -= d; a.path.shift();
        if (!a.path.length) { a.dir = a.spot.dir; a.arrivedAt = clock; a.tile = { x: a.spot.ax, y: a.spot.ay }; if (a.zone === 'exit') { drop(a); return; } }
      } else { a.x += (dx / d) * left; a.y += (dy / d) * left; left = 0; }
      const tx = Math.floor(a.x / T), ty = Math.floor(a.y / T);
      if (a.path.length && isFree(map, tx, ty)) a.tile = { x: tx, y: ty };
    }
    if (a.zone === 'exit' && a.path.length === 1) a.alpha = clamp(Math.hypot(a.path[0].x - a.x, a.path[0].y - a.y) / 12, 0, 1);
    if (a.agent.state === 'error' && !a.path.length && a.zone === 'desk' && clock > a.smoke) {
      a.smoke = clock + 170;
      particles.push({ k: 'smoke', x: a.x + 22 + random() * 9, y: a.y - 15, vx: (random() - 0.4) * 7, vy: -13 - random() * 8, life: 1.5, age: 0, r: 1 + random() * 2 });
    }
  }
  function celebrate(a) {
    a.party = clock + PARTY;
    if (still) return;
    const c = ['#ffc931', '#e8547c', '#3a8fd0', '#3ccb84', '#ffffff', '#f08a3c'];
    for (let i = 0; i < 26; i++) particles.push({ k: 'paper', x: a.x, y: a.y - 22, vx: (random() - 0.5) * 95, vy: -45 - random() * 65, life: 1.1 + random() * 0.7, age: 0, c: c[i % c.length], w: 1 + (i % 2) });
  }
  function update(dt) {
    for (const a of [...actors.values()]) step(a, dt);
    for (const p of particles) {
      p.age += dt; p.x += p.vx * dt; p.y += p.vy * dt;
      if (p.k === 'paper') { p.vy += 150 * dt; p.vx *= 1 - dt * 1.6; }
    }
    particles = particles.filter((p) => p.age < p.life).slice(-400);
  }

  // ---------- poses ----------
  function poseOf(a) {
    const t = clock / 1000 + a.seed, sit = a.spot?.seat ? 'Sit' : '';
    if (a.path.length || !a.spot) return a.enterAt > clock ? ['stand', 0] : ['walk', Math.floor(t * clamp(a.speed / 9, 6, 10)) % 4];
    const blink = !still && (t * 1000) % 3700 < 130 ? 8 : 0;
    const q = (n) => (still ? 0 : n);
    if (a.party > clock && a.agent.state !== 'error' && a.agent.state !== 'waiting') return [`cheer${sit}`, q(Math.floor(t * 7) % 2)];
    const sip = (t % 5.2) < 0.9 ? 1 : 0, breathe = Math.floor(t * 1.1) % 2;
    const state = a.agent.state;
    if (state === 'error') return [`error${sit}`, q(Math.floor(t * 6) % 3)];
    if (state === 'waiting') return ['raise', q(Math.floor(t * 5) % 4) + blink];
    if (state === 'thinking') return [`think${sit}`, blink];
    if (a.zone === 'meeting') return state === 'talking' ? [`talk${sit}`, q(Math.floor(t * 5) % 4) + blink] : [`relax${sit}`, blink];
    if (state === 'working') {
      const p = a.spot.pose.replace('Sit', '');
      if (p === 'read') return [`read${sit}`, q((t % 3.1) < 0.25 ? 1 : 0) + blink];
      if (p === 'browse') return ['browse', q(Math.floor(t * 1.3) % 2)];
      if (p === 'draw') return ['draw', q(Math.floor(t * 4) % 2)];
      if (p === 'think') return [`${t % 8 < 5 ? 'think' : 'talk'}`, q(t % 8 < 5 ? 0 : Math.floor(t * 4) % 4) + blink];
      return [p + sit, q(Math.floor(t * 9) % 2) + blink];
    }
    if (a.zone === 'lounge') { const p = a.spot.pose.replace('Sit', ''); return [p + sit, q(p === 'coffee' ? sip : 0) + blink]; }
    return [`stand${sit}`, sit ? blink : q(breathe) + blink];
  }

  // ---------- cámara ----------
  const world = () => ({ x: -PAD, y: -PAD, w: map.W * T + PAD * 2, h: map.H * T + PAD * 2 });
  const contain = () => Math.min(vw / (map.W * T + 14), vh / (map.H * T + 14));
  const minScale = () => Math.min(contain() * 0.75, dpr), maxScale = () => 7 * dpr;
  function fit() {
    if (!vw) return;
    let s = contain();
    if (s / dpr < 0.75) s = clamp(Math.max(vw / (map.W * T), vh / (map.H * T + 14)), s, 1.5 * dpr);      // pantallas angostas: legible y se arrastra
    const whole = Math.floor(s + 0.02);
    cam.s = whole >= 1 && whole / s > 0.88 ? whole : s;
    const d = map.zones.desks;
    cam.x = map.W * T / 2; cam.y = map.H * T / 2 + 2;
    if (map.H * T * cam.s > vh + 4) cam.y = (d.y + 3) * T;
    cam.auto = true;
    clampCam();
  }
  function clampCam() {
    const w = world(), hw = vw / cam.s / 2, hh = vh / cam.s / 2, mg2 = PAD * 0.8;
    const x0 = w.x + PAD - mg2 + hw, x1 = w.x + w.w - PAD + mg2 - hw, y0 = w.y + PAD - mg2 + hh, y1 = w.y + w.h - PAD + mg2 - hh;
    cam.x = x0 > x1 ? map.W * T / 2 : clamp(cam.x, x0, x1);
    cam.y = y0 > y1 ? map.H * T / 2 : clamp(cam.y, y0, y1);
  }
  function zoomAt(f, sx = vw / 2, sy = vh / 2, snap = false) {
    if (!Number.isFinite(f) || f <= 0 || !vw) return;
    const wx = cam.x + (sx - vw / 2) / cam.s, wy = cam.y + (sy - vh / 2) / cam.s;
    let s = clamp(cam.s * f, minScale(), maxScale());
    if (snap) { const r = Math.round(s); if (r >= 1 && Math.abs(r - s) / s < 0.15 && r !== cam.s) s = r; }
    cam.s = s; cam.x = wx - (sx - vw / 2) / s; cam.y = wy - (sy - vh / 2) / s; cam.auto = false;
    clampCam(); invalidate();
  }
  function measure() {
    const ratio = clamp(window.devicePixelRatio || 1, 1, 4);
    const w = Math.round(canvas.clientWidth * ratio), h = Math.round(canvas.clientHeight * ratio);
    if (w === vw && h === vh && ratio === dpr) return;
    const k = ratio / dpr;
    vw = w; vh = h; dpr = ratio;
    if (canvas.width !== w) canvas.width = w;
    if (canvas.height !== h) canvas.height = h;
    if (cam.auto) fit(); else { cam.s = clamp(cam.s * k, minScale(), maxScale()); clampCam(); }
    if (vw && vh) render();
  }

  // ---------- dibujo ----------
  function screenOf(key) {
    for (const a of actors.values()) if (a.spot?.key === key && a.zone === 'desk' && !a.path.length) return a;
    return null;
  }
  const CODE = ['#7fe0c0', '#ffc931', '#8fd0f2', '#ff9b80', '#c9b0ff'];
  function drawDesk(g, d) {
    const a = screenOf(d.o.key), x = d.x + 27, y = d.y - 11, st = a?.agent.state;
    const m = prop('monitor');
    if (a && (st === 'working' || st === 'thinking')) { g.fillStyle = 'rgba(140,225,240,.22)'; g.fillRect(x - 2, y + 2, m.w + 4, 14); g.fillRect(x + 1, y - 1, m.w - 2, 19); }
    g.drawImage(m.c, x, y);
    if (!a) return;
    const sx = x + 3, sy = y + 3, R = (c, i, j, w, h) => { g.fillStyle = c; g.fillRect(sx + i, sy + j, w, h); };
    const t = still ? 0 : Math.floor(clock / 260 + a.seed * 9);
    if (st === 'error') { R(!still && Math.floor(clock / 400) % 2 ? '#e24848' : '#b92f3a', 0, 0, 19, 11); R('#fff', 9, 2, 2, 5); R('#fff', 9, 8, 2, 2); return; }
    if (st === 'working') {
      R('#22305c', 0, 0, 19, 11);
      if (a.agent.activity === 'writing') { R('#f4f7fc', 3, 0, 13, 11); for (let i = 0; i < 4; i++) R('#7f8db0', 5, 2 + i * 2, i === 3 ? 1 + (t % 9) : 9, 1); return; }
      for (let i = 0; i < 5; i++) { const h = (((t + i) * 2654435761) >>> 0) % 97; R(CODE[h % 5], 1 + (h % 4) * 2, 1 + i * 2, i === 4 ? 1 + ((clock / 90 | 0) % 6) : 3 + (h % 7), 1); if (h % 3) R('#5a6da5', 13, 1 + i * 2, 2 + (h % 4), 1); }
      const by = Math.floor(clock / 110) % 2;                                              // manos sobre el teclado
      const k = d.x + 10, ky = d.y + 4;
      const s = a.av.look.skin;
      g.fillStyle = s; g.fillRect(k + 1, ky + (still ? 0 : by), 3, 2); g.fillRect(k + 9, ky + (still ? 0 : 1 - by), 3, 2);
    } else if (st === 'thinking') { R('#22305c', 0, 0, 19, 11); R('#5a6da5', 2, 2, 11, 1); R('#5a6da5', 2, 4, 8, 1); if (Math.floor(clock / 500) % 2) R('#fff', 2, 7, 2, 1); } else { R('#2b3b6b', 0, 0, 19, 11); R('#ffc931', 8, 4, 3, 3); }
  }
  function drawStatic(g, d) {
    g.drawImage(d.img, d.x, d.y);
    const o = d.o;
    if (!o) return;
    if (o.type === 'desk') drawDesk(g, d);
    else if (o.type === 'rack') {
      const n = still ? 0 : Math.floor(clock / 180), busy = [...actors.values()].some((a) => a.zone === 'servers' && !a.path.length);
      for (let i = 0; i < 7; i++) { const h = hash(`${o.v}${i}${Math.floor(n / (busy ? 1 : 4) + i)}`); g.fillStyle = h % 5 ? '#6ff0b0' : '#ffc931'; if (h % 4) g.fillRect(d.x + 4, d.y + 9 + i * 5, 2, 1); g.fillStyle = '#6cc7ff'; if (h % 3) g.fillRect(d.x + 7, d.y + 9 + i * 5, 1, 1); }
    } else if (o.type === 'counter' && !still) {
      for (let i = 0; i < 3; i++) { const q = ((clock / 1400 + i / 3) % 1); g.fillStyle = `rgba(255,255,255,${0.6 * (1 - q)})`; g.fillRect(d.x + 13 + Math.round(Math.sin(q * 6 + i) * 1.5), d.y + 12 - Math.round(q * 12), 2, 2); }
    }
  }
  function drawActor(g, a) {
    if (a.enterAt > clock || a.alpha <= 0) return;
    const [pose, f] = poseOf(a), x = Math.round(a.x), y = Math.round(a.y);
    const hop = pose.startsWith('cheer') && !still ? Math.round(Math.abs(Math.sin(clock / 130)) * 4) : 0;
    g.globalAlpha = a.alpha;
    if (!pose.endsWith('Sit')) { g.fillStyle = 'rgba(45,35,90,.24)'; g.fillRect(x - 6, y - 1, 12, 3); g.fillRect(x - 5, y + 2, 10, 1); g.fillRect(x - 5, y - 2, 10, 1); }
    const halo = a.id === selected ? '#ffc931' : a.id === hovered ? '#ffffff' : null;
    g.drawImage(a.av.frame(a.dir, pose, f, halo), x - FX, y - FY - hop);
    g.globalAlpha = 1;
  }
  function render() {
    if (!vw || !vh || destroyed) return;
    const s = cam.s;
    const x0 = Math.floor(cam.x - vw / s / 2) - 1, y0 = Math.floor(cam.y - vh / s / 2) - 1;
    const w = Math.ceil(vw / s) + 3, h = Math.ceil(vh / s) + 3;
    if (scene.width !== w || scene.height !== h) { scene.width = w; scene.height = h; }
    const g = sg;
    g.setTransform(1, 0, 0, 1, 0, 0); g.imageSmoothingEnabled = false;
    g.fillStyle = GRASS; g.fillRect(0, 0, w, h);
    g.translate(-x0, -y0);
    g.drawImage(bg, -PAD, -PAD);
    drawDoor(g);
    const list = [];
    for (const d of statics) if (d.x < x0 + w && d.x + d.img.width + 30 > x0 && d.y - 14 < y0 + h && d.y + d.img.height > y0) list.push(d);
    for (const a of actors.values()) list.push({ base: a.spot?.seat && a.path.length < 2 ? Math.max(a.y, a.spot.y * T + 14.5) : a.y + 1, a });
    list.sort((p, q) => p.base - q.base);
    for (const d of list) if (d.a) drawActor(g, d.a); else drawStatic(g, d);
    for (const p of particles) {
      const k = 1 - p.age / p.life;
      if (p.k === 'smoke') { const r = Math.round(p.r + p.age * 2.4); g.fillStyle = `rgba(70,72,96,${0.55 * k})`; g.fillRect(Math.round(p.x) - r, Math.round(p.y) - r + 1, r * 2, r * 2 - 2); g.fillRect(Math.round(p.x) - r + 1, Math.round(p.y) - r, r * 2 - 2, r * 2); } else { g.globalAlpha = Math.min(1, k * 2.5); g.fillStyle = p.c; g.fillRect(Math.round(p.x), Math.round(p.y), p.w, 2); g.globalAlpha = 1; }
    }
    // Escala entera nítida; si no es entera, primero se amplía y luego se reduce con suavizado.
    const ox = vw / 2 - (cam.x - x0) * s, oy = vh / 2 - (cam.y - y0) * s;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    const n = Math.round(s);
    if (Math.abs(s - n) < 0.001 && n >= 1) { ctx.imageSmoothingEnabled = false; ctx.drawImage(scene, Math.round(ox), Math.round(oy), w * n, h * n); } else {
      const up = Math.ceil(s);
      if (mid.width !== w * up || mid.height !== h * up) { mid.width = w * up; mid.height = h * up; }
      mg.imageSmoothingEnabled = false; mg.drawImage(scene, 0, 0, w * up, h * up);
      ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high'; ctx.drawImage(mid, ox, oy, w * s, h * s);
    }
    overlay();
  }
  function drawDoor(g) {
    const dx = map.zones.door.x * T, near = [...actors.values()].some((a) => a.enterAt <= clock && a.y < 4.2 * T && Math.abs(a.x - dx - 16) < 26);
    if (!near) return;
    g.fillStyle = '#cfeef5'; g.fillRect(dx, 17, 32, 31); g.fillStyle = GRASS; g.fillRect(dx, 32, 32, 16); g.fillStyle = '#e8dabb'; g.fillRect(dx + 6, 32, 20, 16);
    g.fillStyle = '#46a48d'; g.fillRect(dx, 17, 5, 31); g.fillRect(dx + 27, 17, 5, 31); g.fillStyle = '#2f7f70'; g.fillRect(dx + 4, 17, 1, 31); g.fillRect(dx + 27, 17, 1, 31);
  }

  // ---------- textos ----------
  function bubbleOf(a) {
    const g = a.agent, now = clock;
    if (g.state === 'waiting') return { icon: 'hand', text: g.detail || 'Necesita tu respuesta', tone: 'waiting', big: 1 };
    if (g.state === 'error') return { icon: 'bang', text: g.detail || 'Algo falló', tone: 'error', big: 1 };
    if (a.party > now) return { icon: 'check', text: a.partyText || 'Tarea lista', tone: 'done' };
    if (g.state === 'talking') { const to = agents.get(g.talkingTo); return { icon: 'talk', text: g.detail || (to ? `Con ${to.name}` : 'Conversando') }; }
    const w = g.state === 'working' ? g : a.flash && a.flash.until > now && g.state === 'thinking' ? a.flash : null;
    if (w) return { icon: w.activity || 'gear', text: [w.tool, w.detail].filter(Boolean).join(' · ') || ACTIVITY_LABEL[w.activity] || 'Trabajando' };
    if (g.state === 'thinking') return { icon: 'dots', dots: still ? 1 : Math.floor(now / 330 + a.seed) % 3 };
    return null;
  }
  function overlay() {
    const s = cam.s, css = s / dpr, lay = new Layout();
    const sx = (x) => ((x - cam.x) * s + vw / 2) / dpr, sy = (y) => ((y - cam.y) * s + vh / 2) / dpr;
    const W = vw / dpr, H = vh / dpr;
    const blit = (c, r) => ctx.drawImage(c, Math.round(r.x * dpr), Math.round(r.y * dpr));
    const box = (c, cx, y) => ({ x: cx - c.cssW / 2, y, w: c.cssW, h: c.cssH });
    hits = [];
    const visible = [...actors.values()].filter((a) => a.enterAt <= clock && a.alpha > 0.3).filter((a) => { const x = sx(a.x), y = sy(a.y); return x > -80 && x < W + 80 && y > -40 && y < H + 70; });
    const rank = (a) => (a.id === selected ? 0 : a.agent.state === 'waiting' ? 1 : a.agent.state === 'error' ? 2 : a.id === hovered ? 3 : a.party > clock ? 4 : a.agent.state === 'idle' ? 6 : 5);
    visible.sort((a, b) => rank(a) - rank(b) || a.y - b.y || (a.id < b.id ? -1 : 1));
    const queue = [];
    // Las caras no se tapan: cada monito quieto reserva el espacio de su cabeza.
    for (const a of visible) if (!a.path.length) lay.rects.push({ x: sx(a.x - 6), y: sy(a.y - 21), w: 12 * css, h: 11 * css });
    // 1) nombres: cerca de los pies; en el escritorio funcionan como placa
    for (const a of visible) {
      const atDesk = a.zone === 'desk' && !a.path.length, sel = a.id === selected || a.id === hovered;
      const c = labels.name(a.agent.name, a.agent.state, sel ? 220 : Math.max(58, Math.min(130, 62 * css)), a.id === selected, dpr);
      const x = sx(atDesk ? a.spot.x * T + 24 : a.x), y = sy(atDesk ? (a.spot.y + 1) * T + 6 : a.y + 3) + (atDesk ? 0 : 1);
      const step2 = c.cssH + 1;
      const r = lay.place([0, 1, 2, 3].map((k) => box(c, x, y + k * step2)), sel || rank(a) < 3);
      if (r) queue.push([c, r, a]);
    }
    // 2) burbujas
    for (const a of visible) {
      const b = bubbleOf(a);
      if (!b) continue;
      const sel = a.id === selected || a.id === hovered, force = sel || !!b.big;
      const bob = b.big && !still ? Math.round(Math.abs(Math.sin(clock / 260)) * 3) : 0;
      const x = sx(a.x), y = sy(a.y - 25 - (a.party > clock || b.icon === 'hand' ? 5 : 0));
      const roomy = css >= 1.35 || force;
      const make = (max) => labels.bubble(max ? b : { ...b, text: '' }, max, dpr);
      const tries = b.dots !== undefined ? [0] : sel ? [260, 150] : b.big ? [260, 150, 96, 0] : roomy ? [Math.min(190, 104 * css), 70 * css, 0] : [0];
      let done = null;
      for (const [i, max] of tries.entries()) {
        const c = make(max), h = c.cssH;
        const lastTry = i === tries.length - 1;
        const r = lay.place([box(c, x, y - h), box(c, x, y - h - 12), box(c, x, y - h - 24)], lastTry && force);
        if (r) { done = [c, { ...r, y: r.y - bob }, a]; break; }
      }
      if (done) queue.push(done);
    }
    // 3) escritorios libres y rótulos de zona, solo donde sobra espacio
    const back = [];
    const occupied = new Set(desks.byAgent.values());
    for (const seat of seats) {
      const key = `seat:${seat.id}`, d = map.desks.get(key);
      if (!d) continue;
      if (occupied.has(key)) continue;
      const away = [...agents.values()].some((q) => q.state === 'offline' && memory.get(q.id) === key);
      const c = labels.seat(seat.label, guided ? 'Disponible' : away ? (css < 1.4 ? 'Ausente' : 'Desconectado') : (css < 1.4 ? 'Vacío' : 'Por conectar'), Math.max(58, 62 * css), dpr);
      const r = lay.place([box(c, sx(d.x * T + 24), sy((d.y + 1) * T + 4))]);
      if (r) back.push([c, r]);
    }
    // Placa discreta con el dueño del escritorio cuando anda en otro lugar.
    for (const [id, key] of desks.byAgent) {
      const a = actors.get(id), d = map.desks.get(key);
      if (!a || !d || a.enterAt > clock || (a.zone === 'desk' && !a.path.length)) continue;
      const c = labels.seat(a.agent.name, '', Math.max(58, 62 * css), dpr);
      const r = lay.place([box(c, sx(d.x * T + 24), sy((d.y + 1) * T + 6))]);
      if (r) back.push([c, r]);
    }
    if (css >= 1.05) for (const [z, name] of Object.entries(ZONE_LABEL)) {
      const q = map.zones[z], c = labels.sign(name, dpr), top = q.y === 3 ? 4 : map.yB * T + 2;
      const cx = z === 'kitchen' ? (q.x + 3) * T : z === 'meeting' ? (q.x + 3 + (q.w - 3) / 2) * T : (q.x + q.w / 2) * T;
      const r = lay.place([box(c, sx(cx), sy(top) - c.cssH / 2)]);
      if (r) back.push([c, r]);
    }
    for (const [c, r] of back) blit(c, r);
    for (const [c, r, a] of queue.reverse()) { blit(c, r); hits.unshift({ r, id: a.id }); }
  }

  // ---------- ciclo ----------
  function frame(now) {
    raf = 0;
    if (destroyed || document.hidden) return;
    const gap = last ? now - last : 16;
    last = now;
    const dt = Math.min(gap, 60) / 1000;
    if (gap > 1500 && !still) { clock += gap; catchUp(); } else clock += still ? gap : dt * 1000;
    if ((window.devicePixelRatio || 1) !== dpr) measure();
    update(still ? 0 : dt);
    const f = followed && actors.get(followed);
    if (f) { const k = still ? 1 : 1 - Math.exp(-dt * 5); cam.x += (f.x - cam.x) * k; cam.y += (f.y - 12 - cam.y) * k; cam.auto = false; clampCam(); }
    render();
    if (!still) raf = requestAnimationFrame(frame);
  }
  function invalidate() { if (!raf && !destroyed && !document.hidden) raf = requestAnimationFrame(frame); }
  function catchUp() {                                                                      // al volver: todos en su lugar actual
    particles = [];
    for (const a of [...actors.values()]) { a.party = 0; a.flash = null; if (a.path.length || a.enterAt || !a.spot || wanted(a) !== a.zone) settle(a); }
  }
  const onVisible = () => { if (document.hidden) { cancelAnimationFrame(raf); raf = 0; } else { last = 0; catchUp(); invalidate(); } };

  // ---------- interacción ----------
  const pointers = new Map();
  let drag = null;
  const pos = (e) => { const r = canvas.getBoundingClientRect(); return { x: (e.clientX - r.left) * (canvas.clientWidth / (r.width || 1)), y: (e.clientY - r.top) * (canvas.clientHeight / (r.height || 1)) }; };
  function pickAt(p) {
    const wx = cam.x + (p.x * dpr - vw / 2) / cam.s, wy = cam.y + (p.y * dpr - vh / 2) / cam.s;
    const slack = Math.max(0, 11 * dpr / cam.s - 8);                                       // zona táctil mínima cómoda
    let best = null, bd = 1e9;
    for (const a of actors.values()) {
      if (a.enterAt > clock) continue;
      const dx = Math.abs(wx - a.x), dy = Math.abs(wy - (a.y - 12));
      if (dx <= 9 + slack && dy <= 15 + slack && dx + dy < bd) { bd = dx + dy; best = a.id; }
    }
    return best || hits.find(({ r }) => p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h)?.id || null;
  }
  const spread = () => { const [a, b] = [...pointers.values()]; return { d: Math.hypot(a.x - b.x, a.y - b.y), x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; };
  function onDown(e) {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    pointers.set(e.pointerId, pos(e));
    try { canvas.setPointerCapture(e.pointerId); } catch { /* puntero ya liberado */ }
    if (pointers.size === 1) drag = { ...pos(e), cx: cam.x, cy: cam.y, moved: false };
    else if (pointers.size === 2) drag = { pinch: spread(), moved: true };
  }
  function onMove(e) {
    const p = pos(e);
    if (!pointers.has(e.pointerId)) {
      if (e.pointerType === 'mouse') { const h = pickAt(p); if (h !== hovered) { hovered = h; canvas.style.cursor = h ? 'pointer' : 'grab'; invalidate(); } }
      return;
    }
    pointers.set(e.pointerId, p);
    if (!drag) return;
    if (drag.pinch && pointers.size >= 2) {
      const n = spread(), o = drag.pinch;
      cam.x -= (n.x - o.x) * dpr / cam.s; cam.y -= (n.y - o.y) * dpr / cam.s; followed = null;
      zoomAt(n.d / Math.max(1, o.d), n.x * dpr, n.y * dpr); drag.pinch = n;
    } else if (!drag.pinch) {
      if (!drag.moved && Math.hypot(p.x - drag.x, p.y - drag.y) < (e.pointerType === 'mouse' ? 4 : 9)) return;
      if (!drag.moved) { drag.moved = true; followed = null; canvas.style.cursor = 'grabbing'; }
      cam.x = drag.cx - (p.x - drag.x) * dpr / cam.s; cam.y = drag.cy - (p.y - drag.y) * dpr / cam.s; cam.auto = false;
      clampCam(); invalidate();
    }
  }
  function onUp(e) {
    if (!pointers.delete(e.pointerId)) return;
    const d = drag;
    if (pointers.size === 1) { const p = [...pointers.values()][0]; drag = { ...p, cx: cam.x, cy: cam.y, moved: true }; return; }
    if (pointers.size) return;
    drag = null; canvas.style.cursor = hovered ? 'pointer' : 'grab';
    if (d && !d.moved && e.type === 'pointerup') { selected = pickAt(pos(e)); if (!selected) followed = null; invalidate(); onSelect(selected); }
  }
  const onLeave = () => { if (hovered) { hovered = null; invalidate(); } };
  function onWheel(e) {
    e.preventDefault();
    const p = pos(e), unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 200 : 1;
    if (followed && actors.has(followed)) { p.x = vw / dpr / 2; p.y = vh / dpr / 2; }
    zoomAt(Math.exp(-clamp(e.deltaY * unit, -120, 120) * (e.ctrlKey ? 0.01 : 0.0022)), p.x * dpr, p.y * dpr);
  }
  const events = [['pointerdown', onDown], ['pointermove', onMove], ['pointerup', onUp], ['pointercancel', onUp], ['pointerleave', onLeave]];
  for (const [n, f] of events) canvas.addEventListener(n, f);
  canvas.addEventListener('wheel', onWheel, { passive: false });
  document.addEventListener('visibilitychange', onVisible);
  const before = { touch: canvas.style.touchAction, cursor: canvas.style.cursor };
  canvas.style.touchAction = 'none'; canvas.style.cursor = 'grab';
  const observer = new ResizeObserver(() => { if (!destroyed) measure(); });
  observer.observe(canvas);
  buildStatics(); measure(); invalidate();
  if (still) timer = setInterval(invalidate, 1000);

  // ---------- datos ----------
  function apply(raw) {
    const id = raw && raw.id !== undefined && raw.id !== null ? String(raw.id) : '';
    const agent = cleanAgent(raw, agents.get(id));
    if (!agent) return null;
    const prev = agents.get(agent.id);
    agents.set(agent.id, agent);
    const actor = actors.get(agent.id);
    if (actor) {
      if (actor.agent.role !== agent.role) actor.av = new Avatar(agent.id, agent.role);
      actor.agent = agent; actor.gone = false;
    }
    return !prev || prev.role !== agent.role || (prev.state === 'offline') !== (agent.state === 'offline') ? agent : null;
  }
  function sync(instant) {
    layout();
    for (const g of agents.values()) if (g.state !== 'offline' && !actors.has(g.id)) addActor(g, instant);
    if (still) for (const a of [...actors.values()]) decide(a);
    invalidate();
  }
  function forget(id) {
    agents.delete(id); memory.delete(id);
    const a = actors.get(id);
    if (a) { a.gone = true; a.agent = { ...a.agent, state: 'offline' }; if (still) drop(a); }
    if (selected === id) selected = null;
    if (followed === id) followed = null;
  }

  return {
    setOffice(office) {
      if (destroyed) return;
      const id = office?.id ?? null;
      if (id !== officeId) { officeId = id; agents.clear(); actors.clear(); memory.clear(); particles = []; primed = false; selected = followed = hovered = null; cam.auto = true; nextEntry = 0; }
      seats = cleanSeats(office?.seats);
      guided = office?.guided === true;
      layout();
      if (cam.auto) fit();
    },
    setAgents(list) {
      if (destroyed) return;
      const rows = Array.isArray(list) ? list : [], ids = new Set();
      for (const raw of rows) { apply(raw); if (raw?.id !== undefined && raw?.id !== null) ids.add(String(raw.id).trim()); }
      for (const id of [...agents.keys()]) if (!ids.has(id)) forget(id);
      sync(!primed);
      primed = true;
    },
    upsertAgent(raw) {
      if (destroyed) return;
      const structural = apply(raw);
      if (structural) sync(false);
      else if (still) { for (const a of [...actors.values()]) decide(a); invalidate(); }
      primed = true;
    },
    removeAgent(id) { if (destroyed) return; forget(String(id)); sync(false); },
    pushEvent(e) {
      if (destroyed || !e || typeof e !== 'object') return;
      if (Number.isFinite(e.ts) && Date.now() - e.ts > 20000) return;                      // historial: no se vuelve a celebrar
      const a = actors.get(String(e.agentId));
      if (!a || document.hidden) return;
      if (e.type === 'tool.start') { const c = cleanAgent({ id: 'x', activity: e.activity, tool: e.tool, detail: e.detail }); a.flash = { activity: c.activity, tool: c.tool, detail: c.detail, until: clock + FLASH }; }
      if (e.type === 'task.done') { a.partyText = cleanAgent({ id: 'x', detail: e.detail }).detail; celebrate(a); }
      invalidate();
    },
    select(id) { selected = id === null || id === undefined ? null : String(id); invalidate(); },
    follow(id) {
      followed = id === null || id === undefined ? null : String(id);
      if (followed && actors.has(followed) && cam.s / dpr < 2) { cam.s = clamp(2 * dpr, minScale(), maxScale()); cam.auto = false; }
      invalidate();
    },
    zoomBy(f) { zoomAt(Number(f), vw / 2, vh / 2, true); },
    resetView() { followed = null; fit(); invalidate(); },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      cancelAnimationFrame(raf); clearInterval(timer); observer.disconnect();
      for (const [n, f] of events) canvas.removeEventListener(n, f);
      canvas.removeEventListener('wheel', onWheel);
      document.removeEventListener('visibilitychange', onVisible);
      canvas.style.touchAction = before.touch; canvas.style.cursor = before.cursor;
      agents.clear(); actors.clear(); particles = []; statics = []; labels.cache.clear();
      for (const c of [scene, mid, bg]) { c.width = 0; c.height = 0; }
      ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, canvas.width, canvas.height);
    },
    // Solo para pruebas y dev.html.
    _debug: () => ({ map, cam, vw, vh, dpr, actors: [...actors.values()].map((a) => ({ id: a.id, state: a.agent.state, zone: a.zone, spot: a.spot?.id, x: a.x, y: a.y, walking: a.path.length > 0 })) }),
  };
}
