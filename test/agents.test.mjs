import test from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from '@playwright/test';
import { assignments, validateSelection } from '../dist/agents.js';
import { runChecks } from '../dist/checks.js';

const tasks = ['render', 'controls', 'navigation'].map((role, index) => ({
  id: 'page-123-' + role, role, risk: index + 1, path: 'private-name.html',
}));
const map = { pages: [{ tasks, signals: { headings: 1, anchors: 3, checkboxes: 1, liveRegions: 1 }, features: {} }] };

test('bounded allocation gives each eligible flow to one specialist and strips paths', () => {
  for (const cap of [1, 2, 3]) {
    const groups = assignments(map, cap);
    assert.equal(groups.length, cap);
    assert.deepEqual(groups.flat().map(job => job.flow).sort(), tasks.map(t => t.id).sort());
    assert.ok(!JSON.stringify(groups).includes('private-name'));
  }
});

test('reject unknown actions, missing flows and duplicate checks', () => {
  const jobs = assignments(map, 1)[0];
  const valid = jobs.map(job => ({ flow: job.flow, check: job.options[0] }));
  assert.deepEqual(validateSelection(valid, jobs), valid);
  for (const bad of [[], [...valid, valid[0]], [{ flow: 'unknown', check: 'title' }], [{ ...valid[0], check: 'shell' }]]) {
    assert.throws(() => validateSelection(bad, jobs));
  }
});

test('selected addon check verifies the displayed price and restores selection', async () => {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    for (const price of [108, 99]) {
      await page.setContent('<label><input type="checkbox">Extra + R$ 29</label><output>R$ 79</output>');
      await page.evaluate(amount => {
        document.querySelector('input').onchange = event => {
          document.querySelector('output').value = 'R$ ' + (event.target.checked ? amount : 79);
        };
      }, price);
      const statuses = [];
      await runChecks(page, 'controls', [{ selected: [{ flow: 'controls', check: 'addon-total' }] }],
        (name, status) => statuses.push(status));
      assert.deepEqual(statuses, [price === 108 ? 'PASSED' : 'FAILED']);
      assert.equal(await page.locator('input').isChecked(), false);
    }
  } finally {
    await browser.close();
  }
});
