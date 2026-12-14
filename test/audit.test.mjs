import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { spawn } from 'node:child_process';
import { extract, knowledge } from '../dist/knowledge.js';

test('focus follows one unique note link and separates prose from verifiable promises', async t => {
  const root = await mkdtemp(join(tmpdir(), 'ultra-notes-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  await writeFile(join(root, 'Marketplace.md'), '# Marketplace\nMarketplace completo com [[Catalog|catálogo]]\n<!--\n- /internal\n-->');
  await writeFile(join(root, 'Catalog.md'), '# Produtos\n- /catalog botão "Filtro"\n- /catalog botão "Privado" desabilitado');
  await writeFile(join(root, 'Other.md'), '# Unrelated\n- /other');
  const index = await knowledge(root, undefined, 'marketplace');
  assert.deepEqual(index.requirements.map(r => r.intent), ['current', 'review', 'review']);
  assert.equal(index.requirements[0].label, 'Filtro');
  assert.equal(index.sources.length, 2);
});

test('ignore fenced examples, planned items and sensitive lines', () => {
  const items = extract('# Marketplace\n- Botão "Comprar"\n- [ ] Link "Draft"\n- senha: "secret"\n```\n- /ignored\n```\n## Roadmap\n- /wishlist', 'docs.md');
  assert.deepEqual(items.map(r => r.intent), ['current', 'planned', 'planned']);
});

test('audit documents, Graphify hints and rendered behavior with approval, stale plans and retest', async t => {
  const cwd = await mkdtemp(join(tmpdir(), 'ultra-audit-'));
  const project = join(cwd, 'app');
  const vault = join(cwd, 'notes');
  await mkdir(join(project, 'graphify-out'), { recursive: true });
  await mkdir(join(vault, '.obsidian'), { recursive: true });
  const note = join(vault, 'Commerce.md');
  const text = '# Marketplace\n- /marketplace botão "Comprar"\n- /marketplace botão "Publicar"\n- /marketplace botão "Editar"';
  await writeFile(note, text);
  await writeFile(join(vault, '.obsidian', 'ignored.md'), '# Marketplace\n- /ignored');
  await writeFile(join(project, 'site.ts'), 'export const label = "Comprar";');
  await writeFile(join(project, 'graphify-out', 'graph.json'), JSON.stringify({ nodes: [
    { source_file: 'site.ts', label: 'Comprar' }, { source_file: 'gone.ts', label: 'Publicar' },
  ] }));
  let phase = 'partial';
  const server = createServer((req, res) => {
    res.setHeader('Content-Type', 'text/html');
    if (req.url !== '/marketplace') return res.end('Other page');
    if (phase === 'absent') { res.statusCode = 404; return res.end('Missing'); }
    if (phase === 'login') return res.end('<input type="password">');
    res.end('<button>Comprar</button>' + (phase === 'partial' ? '<button disabled>Editar</button>' :
      '<button>Editar</button><script>document.body.insertAdjacentHTML("beforeend","<button>Publicar</button>")</script>'));
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(async () => { server.close(); await rm(cwd, { recursive: true, force: true }); });
  async function run(expected, ...options) {
    const child = spawn(process.execPath, [resolve('dist/cli.js'), 'audit', '--project', project, '--vault', vault,
      '--focus', 'marketplace', '--url', 'http://127.0.0.1:' + server.address().port, ...options],
    { cwd, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    let error = '';
    child.stdout.on('data', d => out += d);
    child.stderr.on('data', d => error += d);
    const [code] = await once(child, 'close');
    assert.equal(code, expected, error + out);
    return out ? JSON.parse(out) : error;
  }
  const report = await run(1);
  assert.deepEqual(report.requirements.map(r => r.status), ['CONTROL_OBSERVED', 'NOT_OBSERVED', 'DISABLED']);
  assert.equal(report.requirements[0].code[0].graph, true);
  assert.equal(report.requirements[1].code.length, 0);
  assert.equal(report.areas[0].action, 'COMPLETE');
  assert.equal(report.handoff[0].subagent, 'REPORT_TO_MAIN');
  assert.equal(report.handoff[0].evidence.length, 2);
  const args = ['--run', report.id, '--approve-gap', report.areas[0].id];
  const plan = await run(0, ...args);
  assert.match(await readFile(join(cwd, '.ultra-qa', 'runs', plan.id, 'plan.md'), 'utf8'), /Publicar/);
  await writeFile(note, text + '\n- /marketplace botão "Remover"');
  assert.match(await run(2, ...args), /Re-audit required/);
  await writeFile(note, text);
  await writeFile(join(project, 'handler.py'), 'def save(): pass');
  assert.match(await run(2, ...args), /Re-audit required/);
  phase = 'login';
  const login = await run(2);
  assert.ok(login.requirements.every(r => r.status === 'BLOCKED'));
  assert.equal(login.areas[0].action, 'NONE');
  phase = 'absent';
  assert.ok((await run(1)).requirements.every(r => r.status === 'MISSING_ROUTE'));
  await writeFile(note, '# Marketplace\n- /marketplace botão "Publicar"');
  assert.equal((await run(1)).areas[0].action, 'BUILD');
  await writeFile(note, text);
  phase = 'complete';
  const complete = await run(0, '--run', report.id);
  assert.equal(complete.areas[0].action, 'NONE');
  assert.deepEqual(complete.handoff, []);
  assert.equal(complete.changes[1].after, 'CONTROL_OBSERVED');
  assert.equal(await readFile(note, 'utf8'), text);
});

test('quoted control names retain their status context in English and Portuguese', () => {
  const intent = text => extract(text, 'docs/shop.md').at(-1).intent;
  assert.equal(intent('- /shop button "Edit draft"'), 'current');
  assert.equal(intent('- /shop botão “Editar rascunho”'), 'current');
  assert.equal(intent('- /shop button `Hidden items`'), 'current');
  assert.equal(intent('- /shop button "Edit draft" disabled'), 'review');
  assert.equal(intent('- /shop botão "Editar rascunho" planejado'), 'planned');
  assert.equal(intent('# Roadmap\n- /shop button "Edit draft"'), 'planned');
  assert.equal(intent('---\nstatus: draft\n---\n- /shop button "Edit draft"'), 'planned');
});
