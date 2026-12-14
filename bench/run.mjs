import { spawnSync } from 'node:child_process';
import assert from 'node:assert/strict';

const measurements = [];
for (const variant of ['correct', 'broken']) {
  for (const mode of ['standard', 'ultra']) {
    const result = spawnSync(process.execPath, ['dist/cli.js', 'test', '--project', 'example', '--mode', mode], {
      encoding: 'utf8', env: { ...process.env, ULTRA_DEMO: variant },
    });
    if (result.error || !result.stdout) throw result.error ?? new Error(result.stderr);
    const report = JSON.parse(result.stdout);
    const failures = report.stages.flatMap(s => s.evidence).filter(e => e.status === 'FAILED');
    const expected = variant === 'broken' ? ['signup/confirmation'] : [];
    if (variant === 'broken' && mode === 'ultra') expected.push('signup/keyboard-submit');
    const observed = failures.map(e => e.test);
    const row = { variant, mode, environment: report.environment, run: report.id,
      coverage: report.tested + '/' + report.total, durationMs: report.durationMs,
      failures: observed, falsePositives: observed.filter(id => !expected.includes(id)),
      missed: expected.filter(id => !observed.includes(id)) };
    measurements.push(row);
    console.log(JSON.stringify(row));
    assert.equal(result.status, variant === 'broken' ? 1 : 0, report.status);
    assert.equal(report.tested, mode === 'ultra' ? 3 : 1);
    assert.deepEqual(observed, expected);
  }
}
assert.equal(measurements.length, 4);
