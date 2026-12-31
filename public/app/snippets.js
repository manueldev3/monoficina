// Instrucciones de conexión. Los nombres los escribe la persona: cada valor se
// entrecomilla según el lenguaje donde se pega.

const oneLine = (value) => String(value).replace(/[\u0000-\u001f\u007f]+/g, ' ');
/** Comillas simples de sh, bash y zsh. */
export const sh = (value) => `'${oneLine(value).replaceAll("'", "'\\''")}'`;
/** Comillas simples de PowerShell (también cierra con las tipográficas). */
export const ps = (value) => `'${oneLine(value).replace(/['\u2018-\u201b]/g, '$&$&')}'`;
/** Literal de JSON; también es una cadena válida en JavaScript y Python. */
export const lit = (value) => JSON.stringify(String(value));

export function slug(text) {
  return String(text).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').slice(0, 48).replace(/^-+|-+$/g, '') || 'agente';
}

export function uniqueId(name, taken) {
  const base = slug(name);
  let id = base;
  for (let n = 2; taken.has(id); n += 1) id = `${base}-${n}`;
  return id;
}

/** Un nombre que empieza con guion se confundiría con una opción de línea de comandos. */
export const cleanName = (name) => oneLine(name).trim().replace(/^-+\s*/, '');

function joinPath(dir, file) {
  const sep = dir.includes('\\') ? '\\' : '/';
  return `${dir.replace(/[\\/]+$/, '')}${sep}${file}`;
}

function fileUrl(path) {
  const parts = path.replaceAll('\\', '/').split('/').map((p) => encodeURIComponent(p).replace(/^([a-zA-Z])%3A$/, '$1:'));
  return `file://${path.startsWith('/') ? '' : '/'}${parts.join('/')}`;
}

/** Devuelve { title, code } listo para copiar. */
export function buildSnippet(connector, { url, token, role, name, id, model, kind, connectorsPath, projectDir, windows = false }) {
  const q = windows ? ps : sh;
  const terminal = windows ? 'PowerShell' : 'Terminal';
  switch (connector) {
    case 'claude-code':
      return {
        title: terminal,
        code: ['node', q(joinPath(connectorsPath, 'claude-code-setup.mjs')), '--url', q(url), '--token', q(token), '--role', q(role), '--name', q(name),
          '--write', projectDir ? q(projectDir) : '.'].join(' '),
      };
    case 'node':
      return {
        title: 'JavaScript (Node 18 o posterior)',
        code: `import { connect } from ${lit(fileUrl(joinPath(connectorsPath, 'monitos.mjs')))};

const agent = connect({
  url: ${lit(url)},
  token: ${lit(token)},
  id: ${lit(id)},
  name: ${lit(name)},
  role: ${lit(role)},${model ? `\n  model: ${lit(model)},` : ''}${kind && kind !== 'node' ? `\n  kind: ${lit(kind)},` : ''}
});

agent.taskStart();
agent.toolStart("buscador", { activity: "researching" });
// Aquí trabaja tu agente. Informa sus tokens reales al terminar:
agent.toolEnd("buscador", { tokens: { input: 0, output: 0 } });
agent.done();`,
      };
    case 'python':
      return {
        title: 'Python 3.9 o posterior',
        code: `import sys
sys.path.append(${lit(connectorsPath)})
import monitos

agent = monitos.connect(
    url=${lit(url)},
    token=${lit(token)},
    id=${lit(id)},
    name=${lit(name)},
    role=${lit(role)},${model ? `\n    model=${lit(model)},` : ''}${kind && kind !== 'python' ? `\n    kind=${lit(kind)},` : ''}
)

agent.task_start()
agent.tool_start("buscador", activity="researching")
# Aquí trabaja tu agente. Informa sus tokens reales al terminar:
agent.tool_end("buscador", tokens={"input": 0, "output": 0})
agent.done()`,
      };
    default: {
      const body = JSON.stringify({ agent: { id, name, role, kind: kind || 'http', ...(model && { model }) }, type: 'task.start' });
      const endpoint = `${url}/api/ingest`;
      return {
        title: terminal,
        code: windows
          ? `Invoke-RestMethod -Method Post -Uri ${q(endpoint)} \`\n  -Headers @{ Authorization = ${q(`Bearer ${token}`)} } \`\n  -ContentType 'application/json; charset=utf-8' \`\n  -Body ([Text.Encoding]::UTF8.GetBytes(${q(body)}))`
          : `curl -sS ${q(endpoint)} \\\n  -H ${q(`Authorization: Bearer ${token}`)} \\\n  -H 'Content-Type: application/json' \\\n  -d ${q(body)}`,
      };
    }
  }
}
