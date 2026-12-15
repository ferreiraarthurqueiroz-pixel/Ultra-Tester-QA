import { strict as assert } from 'node:assert';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { readTarget, runJourney, variedJourney } from '../dist/journey.js';

test('the original journey fails after reload and a stored title survives a fresh retest', async () => {
  const { source, spec } = await readTarget('demo/persistence');
  const before = await runJourney(source, spec);
  assert.deepEqual(before.at(-1), { id: 'step-8', status: 'failed',
    expected: 'Second edition', actual: 'First edition' });
  const fixed = source.replace("  title.textContent = value;", "  localStorage.setItem(key, value);\n  title.textContent = value;");
  const varied = variedJourney(spec);
  assert.notEqual(varied.steps[3].value, spec.steps[3].value);
  assert.equal(varied.steps[3].value, varied.steps[7].value);
  const after = await runJourney(fixed, varied);
  assert.equal(after.length, spec.steps.length);
  assert.ok(after.every(step => step.status === 'passed'));
  const hardcoded = fixed.replace('localStorage.setItem(key, value)', "localStorage.setItem(key, 'Second edition')");
  assert.equal((await runJourney(hardcoded, varied)).at(-1).status, 'failed');
});

test('both manifests expose the ten documented skills', async () => {
  const names = ['ultra-tester-qa', 'diagnostico-e-mapeamento', 'descoberta-e-testes-automaticos',
    'suites-e-standard', 'ultra-e-cenarios', 'planejamento-e-revisao', 'auditoria-e-aprovacao',
    'qa-visual', 'ciclo-de-melhoria', 'evidencias-e-retomada'];
  for (const host of ['codex', 'claude']) {
    const manifest = JSON.parse(await readFile('plugin/.' + host + '-plugin/plugin.json', 'utf8'));
    assert.equal(manifest.skills, './skills/');
  }
  for (const name of names) {
    const instruction = await readFile('plugin/skills/' + name + '/SKILL.md', 'utf8');
    assert.ok(instruction.includes('name: ' + name + '\n'));
  }
});

test('server-backed journey needs both a real API write and disk persistence after restart', async () => {
  const { files, spec } = await readTarget('demo/server-persistence');
  const baseline = await runJourney(files, spec);
  assert.deepEqual(baseline.at(-1), { id: 'step-8', status: 'failed',
    expected: 'Second edition', actual: 'First edition' });
  const frontend = files['draft.js'].replace('save.onclick = () =>', 'save.onclick = async () =>')
    .replace("  title.textContent = value;", `  const response = await fetch('/draft', {
    method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ title: value }),
  });
  if (!response.ok) throw new Error('Write failed');
  title.textContent = (await response.json()).title;`);
  const browserOnly = { ...files, 'draft.js': frontend };
  const missingDisk = await runJourney(browserOnly, spec);
  assert.deepEqual(missingDisk.at(-1), { id: 'step-10', status: 'failed',
    expected: 'Second edition', actual: '' });
  const corrected = { ...browserOnly, 'draft-server.json': '{"initialTitle":"First edition","persist":true}' };
  const complete = await runJourney(corrected, variedJourney(spec));
  assert.equal(complete.length, spec.steps.length);
  assert.ok(complete.every(item => item.status === 'passed'));
});
