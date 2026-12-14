import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { tmpdir, availableParallelism } from 'node:os';
import { spawnSync } from 'node:child_process';
import { mapProject, plan } from '../dist/mapper.js';

function setup(t) {
  const cwd = mkdtempSync(join(tmpdir(), 'ultra-auto-'));
  t.after(() => rmSync(cwd, { force: true, recursive: true }));
  const root = join(cwd, 'public');
  mkdirSync(root);
  function run(...args) {
    const result = spawnSync(process.execPath, [resolve('dist/cli.js'), ...args], { cwd, encoding: 'utf8' });
    assert.ok(result.stdout, result.stderr);
    return { code: result.status, report: JSON.parse(result.stdout) };
  }
  return { root, run };
}

test('mapper skips hidden and test paths and adapts to workload', async t => {
  const { root } = setup(t);
  for (const name of ['tests', '.private', 'node_modules']) {
    mkdirSync(join(root, name));
    writeFileSync(join(root, name, 'ignored.html'), 'ignored');
  }
  const file = join(root, 'index.html');
  writeFileSync(file, '<main>OK</main>');
  const small = await mapProject(root);
  assert.equal(small.pages.length, 1);
  assert.equal(plan(small, 3).workers, 1);
  writeFileSync(file, '<form>' + '<input>'.repeat(10) + '</form><a href="#link">link</a>');
  const large = await mapProject(root);
  assert.equal(large.pages[0].id, small.pages[0].id);
  assert.equal(plan(large, 3).workers, Math.min(availableParallelism(), 3));
  assert.equal(plan(large, 1).workers, 1);
  assert.equal(plan(large, 3).tasks[0].role, 'controls');
});

test('automatic CLI covers real browser interactions, broken resources and empty input', t => {
  const { root, run } = setup(t);
  const args = ['test', '--project', root];
  assert.equal(run(...args).report.status, 'BLOCKED');
  const file = join(root, 'index.html');
  writeFileSync(file, '<main id="ok">Welcome</main><a href="#ok">Go</a><input type="checkbox">');
  const { code, report } = run(...args, '--mode', 'ultra');
  assert.equal(code, 0, JSON.stringify(report));
  assert.equal(report.tested, 9);
  assert.ok(report.stages[0].evidence.some(e => e.id.endsWith('/toggle-0')));
  assert.deepEqual(run('report', '--run', report.id, '--format', 'json').report, report);
  writeFileSync(file, '<script src="absent.js"></script><a href="#missing">Go</a>');
  const broken = run(...args, '--workers', '1');
  assert.equal(broken.code, 1);
  assert.equal(broken.report.workers, 1);
  assert.equal(broken.report.stages[0].evidence.filter(e => e.status === 'FAILED').length, 2);
  assert.deepEqual(readdirSync(root), ['index.html']);
});
