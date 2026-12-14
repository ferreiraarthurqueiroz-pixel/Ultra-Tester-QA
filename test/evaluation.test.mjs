import test from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from '@playwright/test';
import { validateScenarios } from '../dist/agents.js';
import { runChecks } from '../dist/checks.js';
import { evaluate, validateReview } from '../dist/evaluation.js';

const flow = 'page-123-controls';
const jobs = [{ flow, options: ['addon-total'], counts: { checkboxes: 3, selects: 1 } }];
const scenario = { flow, boxes: [1, 0], select: 0 };

test('accept scoped sequences and reject unassigned or out-of-range actions', () => {
  assert.deepEqual(validateScenarios([scenario], jobs), [scenario]);
  for (const invalid of [{ boxes: [1, 1] }, { boxes: [3, 0] }, { boxes: [0] }, { select: 1 }, { flow: 'other' }]) {
    assert.throws(() => validateScenarios([{ ...scenario, ...invalid }], jobs));
  }
  assert.throws(() => validateScenarios([scenario, scenario], jobs));
  assert.throws(() => validateScenarios([], jobs));
});

test('combined prices detect a defect invisible to single checkbox tests', async () => {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    for (const defect of [false, true]) {
      await page.setContent('<select><option>A</option><option>B</option></select>' +
        '<label><input type="checkbox">X + R$ 5</label><label><input type="checkbox">Y + R$ 7</label><output>R$ 10</output>');
      await page.evaluate(broken => {
        document.onchange = () => {
          const [x, y] = [...document.querySelectorAll('input')].map(el => el.checked);
          const base = document.querySelector('select').selectedIndex ? 20 : 10;
          const extra = (x ? 5 : 0) + (y ? 7 : 0);
          document.querySelector('output').value = 'R$ ' + (base + extra - (broken && x && y ? 1 : 0));
        };
      }, defect);
      const evidence = [];
      await runChecks(page, flow, [{ scenarios: [scenario], selected: [{ flow, check: 'addon-total' }] }],
        (name, status, price) => evidence.push({ name, status, price }));
      assert.deepEqual(evidence.map(e => e.status), [defect ? 'FAILED' : 'PASSED', 'PASSED', 'PASSED']);
      assert.deepEqual(evidence[0].price, { before: 1000, initial: 2000, expected: 3200, actual: defect ? 3100 : 3200, restored: 1000 });
    }
  } finally {
    await browser.close();
  }
});

test('scores include references and withhold incomplete grades', () => {
  const items = ['PASSED', 'FAILED', 'PASSED'].map((status, i) => ({ id: String(i), flow, test: flow + '/toggle-' + i, status }));
  const evaluation = evaluate([{ round: 'functional', evidence: items }], true, true);
  assert.equal(evaluation.overall, 6.6);
  assert.equal(evaluation.criteria.find(row => row.key === 'labels').score, null);
  assert.deepEqual(evaluation.criteria.find(row => row.key === 'controls').evidence, ['0', '1', '2']);
  assert.equal(evaluate([{ evidence: items }], true, false).overall, null);
  assert.equal(evaluate([{ evidence: [...items, { ...items[0], status: 'BLOCKED' }] }], true, true).overall, null);
  assert.throws(() => validateReview({ reason: 'consistent', references: [0] }, items));
  assert.throws(() => validateReview({ reason: 'observed-failure', references: [0] }, items));
  assert.throws(() => validateReview({ reason: 'contradiction', references: [99] }, items));
  assert.deepEqual(validateReview({ reason: 'observed-failure', references: [1] }, items).evidence, ['1']);
});
