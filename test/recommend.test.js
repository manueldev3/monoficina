import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PROJECT_TYPES, recommend, isCompatible, blendedPrice } from '../shared/recommend.js';

const load = (name) => JSON.parse(readFileSync(new URL(`../data/${name}.json`, import.meta.url), 'utf8'));
const { models, verifiedAt } = load('models');
const { agents } = load('agents');
const { templates } = load('templates');
const catalog = { models, agents, templates };
const ROLES = ['planner', 'developer', 'frontend', 'backend', 'designer', 'researcher', 'writer', 'marketing',
  'data', 'qa', 'reviewer', 'devops', 'security', 'support', 'generalist'];
const TYPES = PROJECT_TYPES.map((t) => t.id);
const PRIORITIES = ['quality', 'balanced', 'cost'];
const SIZES = ['solo', 'small', 'full'];
const run = (input) => recommend(input, catalog);
const uniqueIds = (list) => assert.equal(new Set(list.map((x) => x.id)).size, list.length);

test('models.json cumple el contrato', () => {
  assert.match(verifiedAt, /^\d{4}-\d{2}-\d{2}$/);
  assert.ok(models.length >= 12 && models.length <= 18);
  uniqueIds(models);
  for (const m of models) {
    assert.ok(['top', 'balanced', 'fast', 'open'].includes(m.tier), m.id);
    assert.ok(['flagship', 'balanced', 'light'].includes(m.lineup), m.id);
    assert.equal(typeof m.openWeights, 'boolean');
    assert.ok(m.name && m.provider && m.strengths.length && m.bestFor.length, m.id);
    assert.ok(m.bestFor.every((r) => ROLES.includes(r)), m.id);
    assert.ok(m.price === null || (m.price.input > 0 && m.price.output > 0), m.id);
    assert.ok(m.contextTokens === null || Number.isInteger(m.contextTokens), m.id);
    assert.equal(new URL(m.source).protocol, 'https:');
  }
});

test('agents.json cumple el contrato; solo Claude Code es nativo', () => {
  assert.ok(agents.length >= 10 && agents.length <= 14);
  uniqueIds(agents);
  const providers = new Set(models.map((m) => m.provider));
  for (const a of agents) {
    assert.ok(a.name && a.vendor && a.kind && a.category && a.description, a.id);
    assert.ok(a.roles.length && a.roles.every((r) => ROLES.includes(r)), a.id);
    assert.ok(['claude-code', 'node', 'python', 'http'].includes(a.connector), a.id);
    assert.equal(a.connectionStatus, a.id === 'claude-code' ? 'native' : 'manual');
    assert.ok(a.modelProviders.every((p) => p === '*' || providers.has(p)), a.id);
    assert.equal(new URL(a.url).protocol, 'https:');
  }
});

test('templates.json: referencias válidas y agente compatible con su modelo', () => {
  assert.ok(templates.length >= 9 && templates.length <= 11);
  uniqueIds(templates);
  for (const t of templates) {
    assert.ok(t.name && t.tagline && t.description && t.workflow.length >= 3, t.id);
    assert.ok(t.projectTypes.every((p) => TYPES.includes(p)), t.id);
    assert.ok(t.seats.length >= 3 && t.seats.length <= 7, t.id);
    assert.ok(t.seats.some((s) => s.essential), t.id);
    uniqueIds(t.seats);
    for (const s of t.seats) {
      const where = `${t.id}/${s.id}`;
      const model = models.find((m) => m.id === s.modelId);
      const agent = agents.find((a) => a.id === s.agentKindId);
      assert.ok(model && agent && s.label && s.why, where);
      assert.equal(typeof s.essential, 'boolean', where);
      assert.ok(ROLES.includes(s.role), where);
      assert.ok(isCompatible(agent, model), where);
      assert.ok(agent.roles.includes(s.role), `${where}: rol del agente`);
      assert.ok(model.bestFor.includes(s.role), `${where}: rol del modelo`);
    }
  }
  for (const type of TYPES) assert.ok(templates.some((t) => t.projectTypes.includes(type)), type);
});

const CASES = [
  ['Quiero crear un SaaS para que gimnasios gestionen sus membresías', 'web'],
  ['A web app where teachers can share lesson plans', 'web'],
  ['Necesito una página web para mi despacho de abogados', 'web'],
  ['App para gestionar pedidos de mi restaurante', 'web'],
  ['Un videojuego de plataformas en pixel art hecho con Godot', 'game'],
  ['Multiplayer card game for the browser', 'game'],
  ['Un juego para móvil de rompecabezas', 'game'],
  ['Tienda en línea de ropa con carrito y pagos', 'ecommerce'],
  ['Quiero una página para mi panadería donde vean el menú, pidan pasteles y paguen al recoger', 'ecommerce'],
  ['Quiero una página para mi consultorio', 'web'],
  ['I want to sell handmade candles on Shopify', 'ecommerce'],
  ['Tienda online de videojuegos', 'ecommerce'],
  ['Publicar artículos en mi blog y contenido para redes sociales', 'content'],
  ['Weekly newsletter and LinkedIn posts for my brand', 'content'],
  ['Investigación de mercado sobre bicicletas eléctricas en México', 'research'],
  ['Literature review for my thesis on coral reefs', 'research'],
  ['Análisis de datos de ventas a partir de archivos CSV', 'data'],
  ['Build a machine learning model to forecast demand', 'data'],
  ['Aplicación móvil para registrar hábitos en iPhone y Android', 'mobile'],
  ['A Flutter app to track water intake', 'mobile'],
  ['Chatbot de atención al cliente para mi tienda en línea', 'support'],
  ['Customer support for our tickets in Zendesk', 'support'],
  ['Automatizar el registro de facturas que llegan por correo', 'automation'],
  ['Automate our invoice approvals with n8n', 'automation'],
  ['Refactorizar código heredado y corregir errores', 'maintenance'],
  ['Fix bugs and upgrade dependencies in a legacy repo', 'maintenance'],
];
for (const [text, expected] of CASES) {
  test(`detecta ${expected}: ${text}`, () => {
    const result = run({ text });
    assert.equal(result.projectType, expected);
    assert.equal(result.confidence, 'high');
    assert.ok(result.template.projectTypes.includes(expected));
  });
}

test('ignora mayúsculas y acentos', () => {
  assert.equal(run({ text: 'INVESTIGACIÓN' }).projectType, run({ text: 'investigacion' }).projectType);
});

test('los motivos citan las palabras tal como se escribieron', () => {
  assert.ok(run({ text: 'Investigación' }).reasons[0].includes('investigación'));
});

test('respeta límites de palabra', () => {
  // "gameta" no es "game", "webinario" no es "web", "reposo" no es "repo".
  const result = run({ text: 'gameta webinario reposo happy datil' });
  assert.equal(result.projectType, 'general');
  assert.equal(result.confidence, 'low');
});

test('no cuenta lo que la persona descarta', () => {
  assert.equal(run({ text: 'No quiero una tienda en línea, quiero un videojuego' }).projectType, 'game');
});

test('texto vacío o ambiguo: confianza baja y equipo base', () => {
  for (const text of ['', '   ', '¿¡!?', 'hola', 'una app', undefined, null]) {
    const result = run({ text });
    assert.equal(result.confidence, 'low', String(text));
    assert.equal(result.projectType, 'general', String(text));
    assert.ok(result.seats.length >= 1);
  }
  assert.equal(recommend(undefined, catalog).confidence, 'low');
});

test('empate: confianza baja, resultado estable y se menciona la otra opción', () => {
  const result = run({ text: 'videojuego y newsletter' });
  assert.equal(result.confidence, 'low');
  assert.equal(result.projectType, 'game');
  assert.ok(result.reasons.some((r) => r.includes('Contenido y redes')));
});

test('projectType explícito manda; uno inválido se ignora', () => {
  const explicit = run({ text: 'un videojuego', projectType: 'data' });
  assert.equal(explicit.projectType, 'data');
  assert.equal(explicit.confidence, 'high');
  assert.equal(run({ text: 'un videojuego', projectType: 'nope' }).projectType, 'game');
});

test('todas las combinaciones respetan tamaño, filtros y compatibilidad', () => {
  for (const projectType of TYPES) for (const priority of PRIORITIES) for (const teamSize of SIZES) {
    for (const openOnly of [false, true]) {
      const input = { projectType, priority, teamSize, openOnly };
      const where = JSON.stringify(input);
      const { seats, template, reasons } = run(input);
      if (teamSize === 'solo') assert.ok(seats.length >= 1 && seats.length <= 2, where);
      if (teamSize === 'small') assert.ok(seats.length >= 3 && seats.length <= 4, where);
      if (teamSize === 'full') assert.equal(seats.length, template.seats.length, where);
      if (teamSize === 'solo') assert.ok(seats.every((s) => s.essential), where);
      assert.ok(reasons.length >= 3 && reasons.every((r) => typeof r === 'string' && r), where);
      for (const s of seats) {
        assert.equal(s.modelId, s.model.id);
        assert.equal(s.agentKindId, s.agent.id);
        assert.ok(s.agent.roles.includes(s.role), `${where} ${s.id}: ${s.agent.id}`);
        assert.ok(s.alternatives.every((m) => m.id !== s.modelId));
        for (const m of [s.model, ...s.alternatives]) {
          assert.ok(isCompatible(s.agent, m), `${where} ${s.id}: ${s.agent.id} con ${m.id}`);
          assert.ok(m.bestFor.includes(s.role), `${where} ${s.id}: ${m.id}`);
          if (openOnly) assert.ok(m.openWeights, where);
          if (s.agent.id === 'claude-code') assert.equal(m.provider, 'Anthropic');
        }
      }
    }
  }
});

test('equilibrado conserva modelo y agente de la plantilla', () => {
  for (const projectType of TYPES) {
    const { seats, template } = run({ projectType, teamSize: 'full', priority: 'balanced' });
    assert.deepEqual(seats.map((s) => [s.agentKindId, s.modelId]), template.seats.map((s) => [s.agentKindId, s.modelId]));
  }
});

test('costo elige el menor precio publicado entre los adecuados', () => {
  const total = (r) => r.seats.reduce((sum, s) => sum + blendedPrice(s.model), 0);
  for (const projectType of TYPES) for (const openOnly of [false, true]) {
    const cost = run({ projectType, openOnly, priority: 'cost', teamSize: 'full' });
    for (const s of cost.seats) {
      const prices = models.filter((m) => m.price && m.bestFor.includes(s.role) && (!openOnly || m.openWeights)).map(blendedPrice);
      assert.equal(blendedPrice(s.model), Math.min(...prices), `${projectType}/${s.id}`);
    }
    if (!openOnly) assert.ok(total(cost) < total(run({ projectType, priority: 'balanced', teamSize: 'full' })), projectType);
  }
});

test('el precio influye: si sube, la elección por costo cambia', () => {
  const input = { projectType: 'support', priority: 'cost', teamSize: 'solo' };
  const before = run(input).seats[0].modelId;
  const raised = models.map((m) => (m.id === before ? { ...m, price: { input: 500, output: 900 } } : m));
  assert.notEqual(recommend(input, { ...catalog, models: raised }).seats[0].modelId, before);
});

test('un precio desconocido nunca gana por costo', () => {
  const input = { projectType: 'maintenance', priority: 'cost', teamSize: 'full', openOnly: true };
  assert.ok(run(input).seats.every((s) => s.model.price !== null));
});

test('calidad usa la gama alta donde hay una adecuada', () => {
  const { seats } = run({ projectType: 'web', priority: 'quality', teamSize: 'full' });
  assert.equal(seats.find((s) => s.role === 'developer').model.lineup, 'flagship');
  for (const projectType of TYPES) {
    const { seats: best, template } = run({ projectType, priority: 'quality', teamSize: 'full' });
    best.forEach((s, i) => {
      const base = models.find((m) => m.id === template.seats[i].modelId);
      assert.equal(s.model.provider, base.provider);
      assert.ok(blendedPrice(s.model) >= blendedPrice(base), `${projectType}/${s.id}`);
    });
  }
});

test('sin modelos abiertos no inventa puestos', () => {
  const closed = { ...catalog, models: models.filter((m) => !m.openWeights) };
  const result = recommend({ projectType: 'web', openOnly: true }, closed);
  assert.deepEqual(result.seats, []);
  assert.ok(result.reasons.some((r) => r.includes('No hay en el catálogo')));
});

test('es determinista y no modifica el catálogo', () => {
  const before = JSON.stringify(catalog);
  const input = { text: 'tienda en línea', priority: 'cost', teamSize: 'full', openOnly: true };
  assert.deepEqual(run(input), run(input));
  assert.equal(JSON.stringify(catalog), before);
});

test('especialistas: cambian según el proyecto y no repiten roles', async () => {
  const { specialistsFor } = await import('../shared/specialists.js');
  const suggested = (text, projectType, seats = []) => specialistsFor({ text, projectType, seats }).filter((s) => s.suggested).map((s) => s.role);
  assert.ok(suggested('vender pasteles', 'ecommerce').includes('seo'));
  assert.ok(suggested('vender pasteles', 'ecommerce').includes('legal'));
  assert.deepEqual(suggested('un juego de naves', 'game'), []);
  assert.ok(suggested('juego con pagos', 'game').includes('legal'));
  assert.ok(!specialistsFor({ text: 'seo', projectType: 'web', seats: [{ role: 'seo' }] }).some((s) => s.role === 'seo'));
});

test('modelo económico: el más barato del nivel que basta, nunca el más caro', async () => {
  const { economicModel, SPECIALISTS, areaOf, levelFor } = await import('../shared/specialists.js');
  const { blendedPrice } = await import('../shared/recommend.js');
  const claude = models.filter((m) => m.provider === 'Anthropic');
  assert.equal(economicModel('seo', claude, blendedPrice).id, 'claude-haiku-5-5');
  assert.equal(economicModel('developer', claude, blendedPrice).id, 'claude-sonnet-5-6');
  for (const provider of new Set(models.map((m) => m.provider))) {
    const own = models.filter((m) => m.provider === provider);
    for (const role of ROLES) assert.ok(own.includes(economicModel(role, own, blendedPrice)));
  }
  assert.equal(economicModel('qa', [], blendedPrice), null);
  assert.equal(areaOf(SPECIALISTS.find((s) => s.id === 'finanzas')).label, 'Legal y finanzas');
  assert.equal(levelFor('security'), 'balanced');
});
