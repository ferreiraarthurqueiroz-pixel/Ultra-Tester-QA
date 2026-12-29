import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn, execFile } from 'node:child_process';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const cli = fileURLToPath(new URL('../dist/cli.js', import.meta.url));
const fields = ['--require', 'user.id:number', '--require', 'user.name:string'];

async function execute(cwd, code, ...options) {
  const result = await promisify(execFile)(process.execPath, [cli, ...options], { cwd, timeout: 15000 })
    .catch(error => error);
  assert.equal(result.code ?? 0, code, result.stderr);
  assert.doesNotMatch(result.stdout + result.stderr, /PRIVATE|127\.0\.0\.1:\d/);
  return result.stdout;
}

async function nodeServer(t) {
  const server = createServer(({ url }, res) => {
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Set-Cookie', 'token=PRIVATE');
    if (url === '/blocked') res.statusCode = 403;
    if (url === '/redirect') res.writeHead(302, { location: '/api/user' });
    if (url === '/invalid') return res.end('PRIVATE');
    if (url === '/large') return res.end('x'.repeat(1048577));
    const user = { id: 1, name: 'PRIVATE' };
    if (url === '/missing') delete user.name;
    if (url === '/wrong') user.id = null;
    res.end(JSON.stringify({ user }));
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  return server.address().port;
}

async function pythonServer(t) {
  const child = spawn(process.platform === 'win32' ? 'python' : 'python3',
    ['-I', fileURLToPath(new URL('service.py', import.meta.url))]);
  t.after(() => { child.kill(); });
  const [data] = await Promise.race([once(child.stdout, 'data'), once(child, 'exit')]);
  assert.ok(Buffer.isBuffer(data), 'Python service failed to start');
  return Number(data.toString());
}

for (const start of [nodeServer, pythonServer]) {
  test('GET contract on ' + start.name, async t => {
    const cwd = await mkdtemp(join(tmpdir(), 'qa-api-'));
    t.after(() => rm(cwd, { recursive: true, force: true }));
    const base = 'http://127.0.0.1:' + await start(t);
    const cases = [['/api/user', 0], ['/missing', 1], ['/blocked', 2]];
    if (start === nodeServer) cases.push(['/wrong', 1], ['/invalid', 1], ['/large', 2], ['/redirect', 2]);
    for (const [path, code] of cases) {
      const report = JSON.parse(await execute(cwd, code, 'api', '--url', base + path, ...fields));
      assert.equal(report.status, ['PASSED', 'FAILED', 'BLOCKED'][code]);
      if (path === '/missing') assert.deepEqual(report.missing, [2]);
      if (path === '/wrong') assert.deepEqual(report.wrongType, [1]);
      if (path === '/blocked') assert.equal(report.httpStatus, 403);
      const dir = join(cwd, '.ultra-qa', 'runs', report.id);
      assert.deepEqual(JSON.parse(await readFile(join(dir, 'report.json'), 'utf8')), report);
      const md = await readFile(join(dir, 'report.md'), 'utf8');
      assert.doesNotMatch(md, /PRIVATE|127\.0\.0\.1/);
      if (path === '/missing') assert.equal(await execute(cwd, 0, 'report', '--run', report.id), md + '\n');
    }
    if (start === nodeServer) {
      for (const url of [base + '/admin', base + '/?key=PRIVATE', base.replace('127', 'PRIVATE@127'), 'https://example.org']) {
        assert.equal(await execute(cwd, 2, 'api', '--url', url, ...fields), '');
      }
    }
  });
}
