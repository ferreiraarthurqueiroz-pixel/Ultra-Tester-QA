import assert from 'node:assert/strict';
import { test } from 'node:test';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, cpSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { normalize, summarize } from '../dist/results.js';

function cli(args, expected, env = {}) {
  const result = spawnSync(process.execPath, ['dist/cli.js', ...args], {
    encoding: 'utf8', env: { ...process.env, ULTRA_DEMO: 'correct', ...env },
  });
  assert.equal(result.status, expected, result.stderr + result.stdout);
  return result.stdout;
}

function fixture(t, overrides = {}) {
  const dir = mkdtempSync(join(process.cwd(), 'qa-fixture-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  for (const file of ['functional.spec.cjs', 'edge.spec.cjs', 'verification.spec.cjs', 'form.html', 'form.cjs']) {
    cpSync(join('example', file), join(dir, file));
  }
  const config = JSON.parse(readFileSync('example/ultra-qa.config.json', 'utf8'));
  writeFileSync(join(dir, 'ultra-qa.config.json'), JSON.stringify({ ...config, ...overrides }));
  return dir;
}

test('scan without configuration and reject invalid paths, config and IDs', t => {
  assert.equal(JSON.parse(cli(['scan', '--project', 'src'], 0)).configured, false);
  for (const overrides of [{ version: 2 }, { flows: ['duplicate', 'duplicate'] },
    { suites: { functional: '../example/functional.spec.cjs' } }]) {
    const dir = fixture(t, overrides);
    cli(['scan', '--project', dir], 2);
  }
  cli(['report', '--run', '../outside'], 2);
});

test('reject invalid JSON and preserve failures on expiration', () => {
  assert.throws(() => normalize('broken', {}, [], 0));
  assert.throws(() => normalize('{}', {}, [], 0));
  const report = summarize([{ round: 'functional', evidence: [{ flow: 'signup', status: 'FAILED' }] },
    { round: 'edge', evidence: [], limitation: 'Time budget exhausted' }], ['signup'], true);
  assert.equal(report.status, 'FAILED');
  assert.equal(report.tested, 1);
  assert.equal(report.coverage[1].status, 'BLOCKED');
});

test('missing browser and exhausted budget return 2', t => {
  const dir = fixture(t);
  const missing = { PLAYWRIGHT_BROWSERS_PATH: join(dir, 'empty') };
  assert.equal(JSON.parse(cli(['doctor'], 2, missing)).executable, false);
  assert.equal(JSON.parse(cli(['test', '--project', dir], 2, missing)).status, 'BLOCKED');
  const timed = fixture(t, { timeoutMs: 1 });
  assert.equal(JSON.parse(cli(['test', '--project', timed], 2)).status, 'BUDGET_EXHAUSTED');
});

test('unmapped flows remain visible in both reports', t => {
  const dir = fixture(t, { flows: ['signup', 'missing'], criteriaByFlow: { signup: 'onboarding', missing: 'catalog' } });
  const report = JSON.parse(cli(['test', '--project', dir], 2));
  assert.equal(report.status, 'PARTIALLY_TESTED');
  assert.equal(report.coverage[1].status, 'NOT_TESTED');
  assert.equal(report.evaluation.criteria.find(c => c.key === 'catalog').score, null);
  assert.equal(report.evaluation.criteria.find(c => c.key === 'onboarding').score, 10);
  assert.equal(report.evaluation.overall, null);
  const args = ['report', '--project', dir, '--run', report.id];
  assert.deepEqual(JSON.parse(cli([...args, '--format', 'json'], 0)), report);
  const md = cli(args, 0);
  assert.match(md, /missing \| NOT_TESTED/);
  assert.match(md, /functional\/signup\/confirmation/);
});

test('reject invalid custom criteria or assignments to undeclared flows', t => {
  for (const criteriaByFlow of [{ signup: 'invalid key' }, { unknown: 'valid' }]) {
    cli(['scan', '--project', fixture(t, { criteriaByFlow })], 2);
  }
});

test('real browser detects missing confirmation and retains only structured evidence', t => {
  const dir = fixture(t);
  const report = JSON.parse(cli(['test', '--project', dir], 1, { ULTRA_DEMO: 'broken' }));
  assert.equal(report.status, 'FAILED');
  assert.equal(report.stages[0].evidence[0].id, 'functional/signup/confirmation');
  assert.doesNotMatch(JSON.stringify(report), /reader@example|stack|stdout|stderr/);
});
