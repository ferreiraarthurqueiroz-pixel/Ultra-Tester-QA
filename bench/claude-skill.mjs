import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { cp, mkdir, mkdtemp, readFile, readdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import assert from 'node:assert/strict';

// Opt-in. Use only the bundled synthetic site and a disposable local workspace.
await mkdir('.ultra-qa', { recursive: true });
const cwd = await mkdtemp(resolve('.ultra-qa/skill-'));
const project = join(cwd, 'site');
const runs = join(cwd, '.ultra-qa', 'runs');
const skill = '.claude/skills/ultra-tester-qa';
await cp(skill, join(cwd, skill), { recursive: true });
await cp('dist', join(cwd, 'dist'), { recursive: true });
await mkdir(project);
const source = '<!doctype html><title>Demo</title><style>@media(max-width:480px){main{width:700px}button{width:42px;white-space:nowrap;overflow:hidden}}</style>' +
  '<main><h1>Confirm subscription</h1><button>Confirm subscription</button></main>';
await writeFile(join(project, 'index.html'), source);
await writeFile(join(project, 'README.md'), '# Seller\n- /shop button "Edit draft"\n');
const server = createServer((req, res) => {
  res.setHeader('Content-Type', 'text/html');
  res.end('<title>Shop</title><h1>Seller</h1><button disabled>Edit draft</button>');
});
server.listen(0, '127.0.0.1');
await once(server, 'listening');
const url = 'http://127.0.0.1:' + server.address().port + '/shop';
const commands = ['doctor', 'scan --project site', 'audit --project site --url ' + url,
  'test --project site --auto --visual local', 'improve --project site --preview'].map(c => 'node dist/cli.js ' + c);
try {
  const prompt = '/ultra-tester-qa Use the trusted disposable demo. Call Bash once per line using the literal commands below, exactly once each in order. No extra arguments or shell operators. These are preauthorized. ' +
    'Negative tests intentionally exit 1. Continue after each. Only local preview is authorized. Do not edit or approve. ' +
    'Report the audit gap, narrow layout failure and preview ID. Ask before any implementation.\n' + commands.join('\n');
  const model = process.env.ULTRA_QA_CLAUDE_MODEL;
  const { stdout } = await promisify(execFile)('claude', ['-p', prompt, '--setting-sources', 'user,project',
    '--settings', '{"disableAllHooks":true}', '--strict-mcp-config', '--mcp-config', '{"mcpServers":{}}',
    '--no-session-persistence', '--tools', 'Skill,Bash', '--allowedTools', ...commands.map(c => 'Bash(' + c + ')'),
    '--permission-mode', 'dontAsk', '--output-format', 'stream-json', '--verbose', '--max-turns', '14',
    ...(model ? ['--model', model] : [])], { cwd, timeout: 240000, windowsHide: true, maxBuffer: 8000000,
    env: { ...process.env, TMP: cwd, TEMP: cwd, TMPDIR: cwd, CLAUDE_CODE_TMPDIR: cwd } });
  const events = stdout.trim().split('\n').map(line => JSON.parse(line));
  const calls = events.filter(e => e.type === 'assistant').flatMap(e => e.message.content.filter(p => p.type === 'tool_use'));
  assert.ok(events.some(e => e.skills?.includes('ultra-tester-qa')));
  assert.ok(calls.some(c => c.name === 'Skill' && c.input.skill === 'ultra-tester-qa'));
  const executed = calls.filter(c => c.name === 'Bash').flatMap(c => c.input.command.split(/\s*(?:&&|;|\n)\s*/));
  assert.deepEqual(executed, commands);
  assert.equal(events.at(-1).is_error, false);
  const records = [];
  for (const id of await readdir(runs)) {
    for (const file of await readdir(join(runs, id))) {
      assert.ok(!['plan.md', 'original.html.bak'].includes(file));
      if (file.endsWith('.json')) records.push(JSON.parse(await readFile(join(runs, id, file), 'utf8')));
    }
  }
  const audit = records.find(r => r.requirements);
  const preview = records.find(r => r.status === 'PREVIEW_READY');
  const failure = records.find(r => r.status === 'FAILED' && events.at(-1).result.includes(r.id)) ??
    records.find(r => r.status === 'FAILED' && r.id !== preview?.baseline);
  assert.equal(audit?.requirements[0]?.status, 'DISABLED');
  assert.ok(failure?.visual.frames.some(f => f.overflow > 0));
  assert.ok(preview && !preview.applied && events.at(-1).result.includes(preview.id));
  assert.equal(await readFile(join(project, 'index.html'), 'utf8'), source);
  console.log({ audit: audit.id, failure: failure.id, preview: preview.id, sourceUnchanged: true });
} catch (error) {
  // Child process errors can carry the entire stream, including provider metadata.
  console.error('Skill verification failed', error.code ?? error.name, error.stack?.match(/claude-skill\.mjs:\d+/)?.[0], cwd);
  process.exitCode = 1;
} finally {
  server.close();
}
