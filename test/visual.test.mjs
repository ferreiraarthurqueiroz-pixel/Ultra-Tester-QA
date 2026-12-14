import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { dimensions, validateRatings } from '../dist/visual.js';

test('require cited images and paired widths for responsiveness', () => {
  const frames = [{ flow: 'a', file: 'wide.png', width: 1280 }, { flow: 'a', file: 'narrow.png', width: 375 }];
  const ratings = dimensions.map(criterion => ({
    criterion, confidence: 'low', images: [0, 1], score: criterion === 'genericAppearance' ? 50 : 6,
    observation: 'Text is clipped on the right', recommendation: 'Allow wrapping',
  }));
  assert.deepEqual(validateRatings(ratings, frames)[0].files, ['wide.png', 'narrow.png']);
  for (const invalid of [{ score: 11 }, { images: [9] }, { images: [0] }, { confidence: 'invalid' }]) {
    assert.throws(() => validateRatings(ratings.map(r => r.criterion === 'responsiveness' ? { ...r, ...invalid } : r), frames));
  }
  assert.throws(() => validateRatings(ratings.slice(1), frames));
  assert.throws(() => validateRatings(ratings, [frames[0], { ...frames[1], flow: 'other' }]));
});

test('CLI links real viewport captures and detects narrow-only clipping', t => {
  const cwd = mkdtempSync(join(tmpdir(), 'ultra-visual-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const root = join(cwd, 'public');
  mkdirSync(root);
  const file = join(root, 'index.html');
  const good = '<title>Test</title><button>Confirm subscription</button>';
  function run(html, expected) {
    writeFileSync(file, html);
    const result = spawnSync(process.execPath, [resolve('dist/cli.js'), 'test', '--project', root, '--visual', 'local'],
      { cwd, encoding: 'utf8' });
    assert.equal(result.status, expected, result.stderr + result.stdout);
    const report = JSON.parse(result.stdout);
    const dir = join(cwd, '.ultra-qa', 'runs', report.id);
    const md = readFileSync(join(dir, 'report.md'), 'utf8');
    assert.deepEqual(report.visual.frames.map(f => f.width), [1280, 375]);
    for (const frame of report.visual.frames) {
      const image = readFileSync(join(dir, frame.file));
      assert.equal(image.readUInt32BE(16), frame.width);
      assert.equal(image.readUInt32BE(20), frame.height);
      assert.ok(md.includes('](' + frame.file + ')'));
    }
    return report.visual.frames;
  }
  const clean = run(good, 0);
  assert.ok(clean.every(frame => !frame.clipped.length && frame.overflow === 0));
  const broken = run('<style>@media(max-width:500px){body{min-width:600px}button{width:60px;white-space:nowrap;overflow:hidden}}</style>' + good, 1);
  assert.equal(broken[0].clipped.length, 0);
  assert.equal(broken[1].clipped[0].tag, 'BUTTON');
  assert.ok(broken[1].overflow > 200);
});
