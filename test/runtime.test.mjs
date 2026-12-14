import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { spawn } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve, join } from 'node:path';
import { localTarget } from '../dist/runtime.js';

async function command(cwd, args) {
  const child = spawn(process.execPath, [resolve('dist/cli.js'), ...args], { cwd, stdio: ['ignore', 'pipe', 'pipe'] });
  let stdout = '';
  let stderr = '';
  child.stdout.on('data', data => stdout += data);
  child.stderr.on('data', data => stderr += data);
  const [code] = await once(child, 'close');
  assert.ok(stdout, stderr);
  return { code, report: JSON.parse(stdout) };
}

test('runtime accepts explicit local HTTP targets only', () => {
  assert.equal(localTarget('http://localhost:8080/app').pathname, '/app');
  for (const url of ['http://example.org:3000', 'file:///a', 'http://localhost', 'http://a@localhost:3000',
    'http://localhost:3000/?a=1', 'http://localhost:3000/.env', 'http://localhost:3000/logout']) {
    assert.throws(() => localTarget(url));
  }
});

test('rendered discovery, local routing, interaction evidence, errors and isolation', async t => {
  const cwd = await mkdtemp(join(tmpdir(), 'ultra-live-'));
  const received = [];
  const server = createServer((request, response) => {
    received.push(request.method + ' ' + request.url);
    response.setHeader('Content-Type', 'text/html');
    if (request.url === '/data') return response.end('ready');
    if (request.url === '/about') return response.end('<h1>About</h1>');
    if (request.url === '/missing') {
      response.statusCode = 404;
      return response.end('Not found');
    }
    if (request.url === '/bad') return response.end('<a href="/missing">Missing</a>');
    if (request.url === '/restricted') return response.end('<p>Blocked</p><script>fetch("/mutate",{method:"POST"}).catch(()=>{})</script>');
    response.end(`<div id="app"></div><script>
      fetch('/data').then(r => r.text()).then(() => {
        document.querySelector('#app').innerHTML = '<a href="/about">About</a><a href="#?filter=done">Done</a><details><summary>More</summary>Details</details><input required type="email">';
      });
    </script>`);
  });
  t.after(async () => {
    server.close();
    await rm(cwd, { recursive: true, force: true });
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const base = 'http://127.0.0.1:' + server.address().port;
  const scan = await command(cwd, ['scan', '--url', base]);
  assert.equal(scan.code, 0);
  assert.deepEqual(scan.report.map.pages.map(p => p.path), ['/', '/about']);
  assert.equal(scan.report.map.pages[0].runtime.api[0].status, 200);
  const result = await command(cwd, ['test', '--url', base, '--mode', 'ultra']);
  assert.equal(result.code, 0, JSON.stringify(result.report));
  assert.equal(result.report.tested, 15);
  for (const stage of result.report.stages) {
    assert.ok(stage.evidence.some(e => e.test.includes('/fragment-') && e.status === 'PASSED'));
    assert.ok(stage.evidence.some(e => e.test.includes('/disclosure-')));
    assert.ok(stage.evidence.some(e => e.test.includes('/native-validation-')));
  }
  const limited = await command(cwd, ['test', '--url', base, '--max-pages', '1']);
  assert.equal(limited.code, 2);
  const bad = await command(cwd, ['test', '--url', base + '/bad']);
  assert.equal(bad.code, 1);
  assert.ok(bad.report.stages[0].evidence.some(e => e.id.endsWith('/http-404') && e.status === 'FAILED'));
  const blocked = await command(cwd, ['test', '--url', base + '/restricted']);
  assert.equal(blocked.code, 2);
  assert.ok(received.every(r => r.startsWith('GET ') && !r.includes('mutate')));
});
