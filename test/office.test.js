import test from 'node:test';
import assert from 'node:assert/strict';
import { buildMap, gridFor, assignDesks, zoneFor, pickSpot, findPath, simplifyPath, isFree, cleanAgent, cleanSeats, ROLES, ACTIVITIES, STATES } from '../public/app/office/logic.js';

const keys = (n) => Array.from({ length: n }, (_, i) => `seat:s${i}`);
const agent = (id, over = {}) => cleanAgent({ id, name: id, role: 'developer', state: 'idle', connectedAt: 1, ...over });

test('cada destino es alcanzable desde la puerta, de 0 a 60 escritorios', () => {
  for (const n of [...Array(25).keys(), 31, 40, 60]) {
    const map = buildMap(keys(n));
    assert.equal(map.desks.size, n);
    for (const s of Object.values(map.spots).flat()) {
      assert.ok(isFree(map, s.ax, s.ay), `acceso bloqueado ${s.id} con ${n}`);
      assert.ok(Math.abs(s.x - s.ax) + Math.abs(s.y - s.ay) <= 1, `acceso lejano ${s.id}`);
      const path = findPath(map, map.door, { x: s.ax, y: s.ay });
      assert.ok(path, `sin ruta a ${s.id} con ${n}`);
      for (const [i, p] of path.entries()) {
        assert.ok(isFree(map, p.x, p.y));
        if (i) assert.equal(Math.abs(p.x - path[i - 1].x) + Math.abs(p.y - path[i - 1].y), 1);
      }
    }
  }
});

test('los muebles sólidos no se enciman y ningún lugar se repite', () => {
  for (const n of [0, 1, 6, 9, 20, 24]) {
    const map = buildMap(keys(n)), seen = new Map();
    for (const o of map.objects) {
      if (o.floor || o.wall) continue;
      for (let y = o.y; y < o.y + o.h; y++) for (let x = o.x; x < o.x + o.w; x++) {
        const k = `${x},${y}`;
        assert.ok(x > 0 && y > 2 && x < map.W - 1 && y < map.H - 1, `${o.type} fuera del piso`);
        assert.ok(!seen.has(k), `${o.type} sobre ${seen.get(k)} en ${k} (n=${n})`);
        seen.set(k, o.type);
      }
    }
    const all = Object.values(map.spots).flat();
    assert.equal(new Set(all.map((s) => `${s.x},${s.y}`)).size, all.length);
    for (const s of all) if (!s.seat) assert.ok(isFree(map, s.x, s.y), `${s.id} dentro de un mueble`);
  }
});

test('24 agentes en una misma zona reciben lugares distintos', () => {
  const map = buildMap(keys(24));
  for (const zone of ['library', 'servers', 'board', 'meeting', 'reception', 'lounge']) {
    const taken = new Set();
    for (let i = 0; i < 24; i++) {
      const s = pickSpot(map, zone, taken);
      assert.ok(s && !taken.has(s.id));
      taken.add(s.id);
    }
  }
});

test('la rejilla crece con el equipo', () => {
  let last = 0;
  for (let n = 0; n <= 80; n++) { const g = gridFor(n); assert.ok(g.rows * g.cols >= n); assert.ok(g.W >= last); last = g.W; }
});

test('asientos: primero su rol, luego extra; estables y sin duplicados', () => {
  const seats = cleanSeats([{ id: 'a', role: 'qa', label: 'QA' }, { id: 'b', role: 'developer', label: 'Dev' }, { id: 'c', role: 'developer', label: 'Dev 2' }]);
  const A = agent('A', { connectedAt: 1 }), B = agent('B', { connectedAt: 2 }), C = agent('C', { connectedAt: 3 }), W = agent('W', { role: 'writer', connectedAt: 4 });
  let r = assignDesks(seats, [C, B, A, W]);
  assert.deepEqual(Object.fromEntries(r.byAgent), { A: 'seat:b', B: 'seat:c', C: 'extra:0', W: 'extra:1' });
  assert.deepEqual(r.desks, ['seat:a', 'seat:b', 'seat:c', 'extra:0', 'extra:1']);
  const memory = r.byAgent;
  r = assignDesks(seats, [{ ...A, state: 'offline' }, B, C, W], memory, new Set(['B', 'C', 'W']));
  assert.equal(r.byAgent.get('C'), 'seat:b', 'quien estaba en un extra toma el asiento de su rol');
  assert.equal(r.byAgent.get('W'), 'extra:1', 'los extras no se mueven');
  assert.ok(!r.byAgent.has('A'));
  r = assignDesks(seats, [A, B, C, W], new Map([...memory, ...r.byAgent]), new Set(['B', 'C', 'W']));
  assert.equal(new Set(r.byAgent.values()).size, 4);
  assert.equal(r.byAgent.get('C'), 'seat:b', 'quien vuelve no desaloja a nadie');
});

test('estado → lugar según el contrato', () => {
  const z = (state, activity = null) => zoneFor(agent('x', { state, activity }));
  assert.equal(z('idle'), 'lounge'); assert.equal(z('thinking'), 'desk'); assert.equal(z('error'), 'desk');
  assert.equal(z('talking'), 'meeting'); assert.equal(z('waiting'), 'reception'); assert.equal(z('offline'), 'exit');
  const expected = { coding: 'desk', writing: 'desk', reading: 'library', researching: 'library', terminal: 'servers', testing: 'servers', designing: 'board', planning: 'board' };
  for (const a of ACTIVITIES) assert.equal(z('working', a), expected[a]);
  assert.equal(z('working'), 'desk');
  const x = agent('x'), y = agent('y', { state: 'talking', talkingTo: 'x' });
  assert.equal(zoneFor(x, new Map([['x', x], ['y', y]])), 'meeting');
});

test('datos incompletos o inesperados no rompen nada', () => {
  for (const bad of [null, undefined, 4, 'x', {}, { id: null }, { id: '' }, { id: {} }]) assert.equal(cleanAgent(bad), null);
  const a = cleanAgent({ id: 7, role: 'rey', state: 'volando', name: {}, detail: 'a\n'.repeat(200) });
  assert.equal(a.id, '7'); assert.equal(a.role, 'generalist'); assert.equal(a.state, 'idle'); assert.ok(a.detail.length <= 120);
  assert.equal(cleanAgent({ id: 'q', detail: null }, agent('q', { detail: 'antes' })).detail, null);
  const s = cleanSeats([null, { id: 'a' }, { id: 'a', role: 'qa' }, 3, { label: 'Libre' }]);
  assert.equal(new Set(s.map((x) => x.id)).size, 3);
  assert.deepEqual(cleanSeats('no'), []);
  assert.ok(ROLES.length === 17 && STATES.length === 7);
});

test('rutas: destino bloqueado devuelve null y simplificar conserva extremos', () => {
  const map = buildMap(keys(3));
  assert.equal(findPath(map, map.door, { x: 0, y: 0 }), null);
  assert.equal(findPath(map, map.door, { x: 999, y: 5 }), null);
  const d = map.desks.get('seat:s1').spot;
  const path = findPath(map, map.door, { x: d.ax, y: d.ay }), short = simplifyPath(path);
  assert.deepEqual(short[0], path[0]); assert.deepEqual(short.at(-1), path.at(-1)); assert.ok(short.length < path.length);
});
