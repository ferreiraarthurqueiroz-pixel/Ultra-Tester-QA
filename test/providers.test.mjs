import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { parseClaude, requestJson } from '../dist/agent-session.js';

const success = { type: 'result', subtype: 'success', is_error: false, result: '{"selected":[]}' };

test('Claude accepts a final JSON answer only after a successful tool-free session', () => {
  const stream = (...events) => events.map(event => JSON.stringify(event)).join('\r\n') + '\r\n';
  assert.deepEqual(parseClaude(stream({ type: 'system' }, success)), { selected: [] });
  assert.deepEqual(parseClaude(stream({ ...success, result: '```json\n{"ready":true}\n```' })), { ready: true });
  for (const invalid of [
    stream({ ...success, is_error: true }),
    stream({ ...success, subtype: 'error_max_turns' }),
    stream({ ...success, result: 'OK {}' }),
    stream({ type: 'assistant', message: { content: [{ type: 'tool_use' }] } }, success),
    stream(success, { type: 'other' }), '',
  ]) assert.throws(() => parseClaude(invalid));
});

test('invalid model is rejected before launch without leaking its value', async () => {
  await assert.rejects(requestJson('other', '', {}, 1000), { message: 'Unsupported provider' });
  const previous = process.env.ULTRA_QA_CLAUDE_MODEL;
  try {
    process.env.ULTRA_QA_CLAUDE_MODEL = '--settings secret';
    await assert.rejects(requestJson('claude', '', {}, 1000), { message: 'Invalid Claude Code model identifier' });
  } finally {
    if (previous === undefined) delete process.env.ULTRA_QA_CLAUDE_MODEL;
    else process.env.ULTRA_QA_CLAUDE_MODEL = previous;
  }
});

test('both harnesses share the same QA workflow and explicit opt-ins', async () => {
  const skill = folder => readFile(folder + '/skills/ultra-tester-qa/SKILL.md', 'utf8');
  const claude = await skill('.claude');
  const codex = await skill('.agents');
  assert.equal(claude.replaceAll('Claude Code', 'Codex').replaceAll(' claude', ' codex')
    .replace(/configured Codex provider[^\n]+/, 'local Codex account.'), codex);
});

test('provider options fail closed on invalid names or configured suites', () => {
  for (const args of [['doctor', '--agents', 'other'], ['test', '--visual', 'other'],
    ['test', '--project', 'example', '--agents', 'claude'], ['test', '--project', 'example', '--visual', 'claude']]) {
    const run = spawnSync(process.execPath, ['dist/cli.js', ...args], { encoding: 'utf8' });
    assert.equal(run.status, 2);
    assert.match(run.stderr, /--agents|--visual/);
  }
});

test('missing Claude executable preserves local browser evidence and cannot produce a pass', () => {
  const run = spawnSync(process.execPath, ['dist/cli.js', 'test', '--project', 'example', '--auto',
    '--mode', 'ultra', '--agents', 'claude', '--visual', 'claude', '--workers', '1'],
  { encoding: 'utf8', env: { ...process.env, PATH: '', ULTRA_QA_CLAUDE_MODEL: '' } });
  const report = JSON.parse(run.stdout);
  assert.equal(run.status, 2);
  assert.equal(report.provider, 'claude');
  assert.ok(report.agents[0].blocker.includes('Claude Code'));
  assert.equal(report.review.verdict, 'UNAVAILABLE');
  assert.ok(report.visual.limitation.includes('Claude Code'));
  assert.ok(report.visual.frames.length);
  assert.equal(report.evaluation.overall, null);
  assert.ok(report.stages.every(stage => stage.evidence.length && /Claude Code/.test(stage.limitation)));
});
