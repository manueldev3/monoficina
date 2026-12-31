// Demo: todo ocurre en el navegador, con datos simulados. No llama al servidor.
// Historia: un equipo pequeño prepara el pedido en línea de una panadería.

const seat = (id, role, label) => ({ id, role, label, agentKindId: null, modelId: null });

const TEAM = {
  lola: { name: 'Lola', role: 'planner', kind: 'claude-code', model: 'Simulado grande' },
  beto: { name: 'Beto', role: 'backend', kind: 'node', model: 'Simulado medio' },
  frida: { name: 'Frida', role: 'frontend', kind: 'claude-code', model: 'Simulado grande' },
  dalia: { name: 'Dalia', role: 'designer', kind: 'http', model: 'Simulado ligero' },
  ivo: { name: 'Ivo', role: 'researcher', kind: 'python', model: 'Simulado ligero' },
  quino: { name: 'Quino', role: 'qa', kind: 'node', model: 'Simulado medio' },
  rita: { name: 'Rita', role: 'reviewer', kind: 'claude-code', model: 'Simulado grande' },
};

export const DEMO_OFFICE = {
  id: 'demo', name: 'Panadería La Espiga', templateId: null, createdAt: 0,
  seats: [
    seat('s1', 'planner', 'Coordinación'), seat('s2', 'backend', 'Pedidos y pagos'), seat('s3', 'frontend', 'Tienda web'),
    seat('s4', 'designer', 'Diseño'), seat('s5', 'researcher', 'Investigación'), seat('s6', 'qa', 'Pruebas'),
    seat('s7', 'reviewer', 'Revisión'), seat('s8', 'writer', 'Textos del menú'),
  ],
};

const tool = (activity, name, detail, tokens) => ({ type: 'tool.start', activity, tool: name, detail, tokens });
const done = (detail) => ({ type: 'task.done', detail });
const say = (to, detail) => ({ type: 'message', to, detail });
const task = (detail) => ({ type: 'task.start', detail });

// [segundo, agente, evento]. Al terminar vuelve a empezar sin borrar la oficina.
const STORY = [
  [1, 'lola', task('Planear los pedidos en línea')],
  [2, 'ivo', tool('researching', 'WebSearch', 'zonas de reparto', [900, 120])],
  [3, 'beto', task('Preparar la API de pedidos')],
  [4, 'lola', tool('planning', 'TodoWrite', 'plan de la entrega', [1800, 640])],
  [6, 'beto', tool('reading', 'Read', 'orders.js', [2400, 90])],
  [7, 'dalia', task('Pantalla del carrito')],
  [9, 'frida', { type: 'agent.online' }],
  [10, 'dalia', tool('designing', 'Canvas', 'carrito, versión 2', [1500, 700])],
  [12, 'lola', say('ivo', 'zonas confirmadas')],
  [13, 'frida', task('Construir el carrito')],
  [15, 'beto', tool('coding', 'Edit', 'orders.js', [3100, 1250])],
  [17, 'frida', tool('reading', 'Read', 'cart.css', [1700, 60])],
  [18, 'quino', { type: 'agent.online' }],
  [20, 'lola', tool('planning', 'TodoWrite', 'orden de trabajo', [900, 380])],
  [21, 'ivo', tool('writing', 'Write', 'reparto.md', [1100, 820])],
  [23, 'frida', tool('coding', 'Edit', 'cart.js', [2900, 1600])],
  [25, 'quino', task('Probar el flujo de compra')],
  [27, 'quino', tool('testing', 'Bash', 'checkout.test.js', [1300, 240])],
  [29, 'dalia', { type: 'waiting', detail: 'Elegir el color del botón de pago' }],
  [31, 'beto', tool('terminal', 'Bash', 'migraciones', [800, 150])],
  [33, 'rita', { type: 'agent.online' }],
  [34, 'ivo', done('Zonas de reparto listas')],
  [36, 'rita', task('Revisar la API de pedidos')],
  [37, 'quino', { type: 'error', detail: 'Falló checkout.test.js' }],
  [39, 'rita', tool('reading', 'Read', 'orders.js', [4200, 130])],
  [42, 'quino', say('frida', 'el total no suma el envío')],
  [45, 'frida', tool('coding', 'Edit', 'cart-total.js', [2200, 540])],
  [46, 'dalia', { type: 'thinking', detail: 'Aplica la decisión' }],
  [48, 'dalia', tool('designing', 'Canvas', 'botón de pago', [900, 410])],
  [50, 'quino', tool('testing', 'Bash', 'checkout.test.js', [1200, 180])],
  [52, 'lola', done('Plan de la entrega')],
  [53, 'rita', say('beto', 'falta validar la cantidad')],
  [56, 'beto', tool('coding', 'Edit', 'validate.js', [1900, 690])],
  [58, 'dalia', done('Pantalla del carrito')],
  [60, 'quino', done('Flujo de compra probado')],
  [62, 'rita', { type: 'waiting', detail: 'Aprobar los cambios de la API' }],
  [64, 'frida', tool('testing', 'Bash', 'cart.test.js', [1000, 210])],
  [66, 'ivo', { type: 'agent.offline' }],
  [70, 'frida', done('Carrito terminado')],
  [72, 'beto', tool('testing', 'Bash', 'orders.test.js', [1100, 160])],
  [76, 'rita', { type: 'thinking', detail: 'Cierra la revisión' }],
  [79, 'rita', done('API de pedidos revisada')],
  [81, 'beto', done('API de pedidos lista')],
  [84, 'lola', say('frida', 'publicamos el lunes')],
  [88, 'ivo', { type: 'agent.online' }],
  [90, 'lola', done('Entrega cerrada')],
];
const LOOP_SECONDS = 94;

const NEXT_STATE = {
  'agent.online': 'idle', 'agent.offline': 'offline', 'task.start': 'thinking', thinking: 'thinking',
  'tool.start': 'working', 'tool.end': 'thinking', message: 'talking', waiting: 'waiting', error: 'error', 'task.done': 'idle',
};

function newAgent(id, now) {
  return {
    id, parentId: null, state: 'idle', activity: null, detail: null, tool: null, talkingTo: null,
    tokens: { input: 0, output: 0 }, tasksDone: 0, errors: 0, connectedAt: now, lastSeenAt: now, stateSince: now, ...TEAM[id],
  };
}

export function applyDemoEvent(agent, ev, now) {
  const state = NEXT_STATE[ev.type];
  const working = ev.type === 'tool.start';
  return {
    ...agent,
    state,
    stateSince: state === agent.state ? agent.stateSince : now,
    lastSeenAt: now,
    activity: working ? ev.activity : null,
    tool: working ? ev.tool : null,
    detail: ev.detail || null,
    talkingTo: ev.type === 'message' ? ev.to : null,
    tokens: { input: agent.tokens.input + (ev.tokens?.[0] || 0), output: agent.tokens.output + (ev.tokens?.[1] || 0) },
    tasksDone: agent.tasksDone + (ev.type === 'task.done' ? 1 : 0),
    errors: agent.errors + (ev.type === 'error' ? 1 : 0),
  };
}

/** Misma interfaz que liveSource() de api.js. */
export function demoSource() {
  return {
    start(emit) {
      const agents = new Map(['lola', 'beto', 'dalia', 'ivo'].map((id) => [id, newAgent(id, Date.now())]));
      const talkTimers = new Set();
      let step = 0;
      let elapsed = 0;
      let last = performance.now();
      let eventId = 0;

      const play = (id, ev) => {
        const now = Date.now();
        const agent = applyDemoEvent(agents.get(id) || newAgent(id, now), ev, now);
        agents.set(id, agent);
        emit.agent(agent);
        eventId += 1;
        emit.event({
          id: `demo-${eventId}`, officeId: 'demo', agentId: id, type: ev.type, activity: ev.activity || null,
          tool: ev.tool || null, detail: ev.detail || null, to: ev.to || null, ts: now,
        });
        if (ev.type === 'message') {
          const timer = setTimeout(() => {
            talkTimers.delete(timer);
            const current = agents.get(id);
            if (current !== agent) return;
            const next = { ...current, state: 'thinking', detail: null, talkingTo: null, stateSince: Date.now() };
            agents.set(id, next);
            emit.agent(next);
          }, 8000);
          talkTimers.add(timer);
        }
      };

      emit.snapshot({ office: DEMO_OFFICE, agents: [...agents.values()], events: [] });
      emit.status('demo');

      // El reloj avanza como mucho 1 s por vuelta: al volver a la pestaña no se amontona la historia.
      const clock = setInterval(() => {
        const now = performance.now();
        elapsed += Math.min(1, (now - last) / 1000);
        last = now;
        while (step < STORY.length && STORY[step][0] <= elapsed) {
          const [, id, ev] = STORY[step];
          step += 1;
          // En las vueltas siguientes ya están dentro: no vuelven a entrar.
          if (ev.type === 'agent.online' && agents.has(id) && agents.get(id).state !== 'offline') continue;
          play(id, ev);
        }
        if (elapsed >= LOOP_SECONDS) { elapsed = 0; step = 0; }
      }, 250);

      return () => { clearInterval(clock); talkTimers.forEach(clearTimeout); };
    },
  };
}
