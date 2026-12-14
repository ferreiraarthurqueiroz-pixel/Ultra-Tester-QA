import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { renderCandidate, rule } from '../dist/repairs.js';

const narrow = '<style>@media(max-width:480px){main{width:700px}button{width:42px;white-space:nowrap;overflow:hidden}}</style>';
const content = '<main><h1>Confirm subscription</h1><button>Confirm subscription</button></main>';
const broken = '<!doctype html><title>Demo</title>' + narrow + content;

function setup(t, html = broken) {
  const cwd = mkdtempSync(join(tmpdir(), 'ultra-loop-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const root = join(cwd, 'site');
  mkdirSync(root);
  const file = join(root, 'index.html');
  writeFileSync(file, html);
  function invoke(command, ...args) {
    return spawnSync(process.execPath, [resolve('dist/cli.js'), command, '--project', root, ...args],
      { cwd, encoding: 'utf8', timeout: 120000 });
  }
  function run(code, ...args) {
    const result = invoke(...args);
    assert.equal(result.status, code, result.stderr + result.stdout);
    return JSON.parse(result.stdout);
  }
  const artifact = (id, name) => readFileSync(join(cwd, '.ultra-qa', 'runs', id, name), 'utf8');
  return { file, invoke, run, artifact };
}

test('proposal generation restricts selectors and preserves source bytes', () => {
  const repair = { kind: 'wrap-text', selectors: ['html > body:nth-child(2) > button:nth-child(1)'], width: 375 };
  const html = '<html><head>\r\n</head><body>é</body></html>';
  assert.ok(renderCandidate(html, [repair]).endsWith('</head><body>é</body></html>'));
  assert.throws(() => rule({ ...repair, selectors: ['</style>'] }));
  assert.throws(() => rule({ ...repair, width: 0 }));
});

test('preview, resume, backup, verify and reject a second apply', t => {
  const { file, run, invoke, artifact } = setup(t);
  const state = run(0, 'improve', '--preview');
  assert.equal(state.status, 'PREVIEW_READY');
  assert.equal(state.attempts.length, 2);
  assert.equal(readFileSync(file, 'utf8'), broken);
  const result = run(0, 'resume', '--run', state.id, '--apply');
  assert.equal(result.status, 'TARGET_REACHED');
  assert.ok(result.applied);
  assert.equal(result.baseline, state.baseline);
  assert.notEqual(result.verification, state.verification);
  assert.equal(artifact(state.id, 'original.html.bak'), broken);
  assert.match(artifact(state.id, 'comparison.md'), /Baseline/);
  assert.match(readFileSync(file, 'utf8'), /data-ultra-qa/);
  assert.equal(invoke('resume', '--run', state.id, '--apply').status, 2);
  assert.equal(run(0, 'test', '--auto', '--visual', 'local').status, 'PASSED');
  writeFileSync(file, artifact(state.id, 'original.html.bak'));
  assert.equal(readFileSync(file, 'utf8'), broken);
  assert.equal(run(1, 'test', '--auto', '--visual', 'local').status, 'FAILED');
});

test('stale source and invalid budgets are rejected', t => {
  const { file, run, invoke } = setup(t);
  assert.equal(invoke('improve', '--iterations', '0').status, 2);
  const plan = run(0, 'improve');
  assert.equal(plan.status, 'AWAITING_APPROVAL');
  writeFileSync(file, broken + '<!-- user edit -->');
  assert.equal(invoke('resume', '--run', plan.id, '--apply').status, 2);
  assert.match(readFileSync(file, 'utf8'), /user edit/);
});

test('iteration cap protects original even after a partial improvement', t => {
  const { run, file } = setup(t);
  const state = run(1, 'improve', '--apply', '--iterations', '1');
  assert.equal(state.status, 'BUDGET_EXHAUSTED');
  assert.equal(state.attempts.length, 1);
  assert.equal(readFileSync(file, 'utf8'), broken);
});

test('reject regression when narrowing container clips a previously readable control', t => {
  const html = '<style>main{container-type:inline-size;width:700px}@container(max-width:450px){button{width:40px;white-space:nowrap;overflow:hidden}}</style>' + content;
  const { file, run } = setup(t, html);
  const result = run(1, 'improve', '--apply');
  assert.equal(result.status, 'REGRESSION');
  assert.ok(result.attempts[0].regressions.some(id => id.includes('visual-clipping')));
  assert.equal(readFileSync(file, 'utf8'), html);
});

test('unresolved width stops without repeating identical proposals', t => {
  const html = '<style>main{min-width:700px!important}</style>' + content;
  const { file, run } = setup(t, html);
  const result = run(1, 'improve', '--apply');
  assert.equal(result.status, 'STAGNATED');
  assert.equal(result.attempts.length, 1);
  assert.equal(readFileSync(file, 'utf8'), html);
});
