import type { Page } from '@playwright/test';
import type { Agent, Scenario } from './agents.js';
import type { Evidence } from './results.js';

export type RecordCheck = (name: string, status: Evidence['status'], price?: Evidence['price']) => void;

function cents(text: string) {
  const match = /^R\$\s*(\d+)(?:,(\d{2}))?$/.exec(text.trim());
  return match ? Number(match[1]) * 100 + Number(match[2] ?? 0) : undefined;
}

async function combination(page: Page, scenario: Scenario, name: string, record: RecordCheck) {
  const boxes = page.locator('input[type=checkbox]');
  const total = page.locator('[aria-live] strong:visible, output:visible').filter({ hasText: /^\s*R\$/ });
  if (await total.count() !== 1) return record(name, 'SKIPPED');
  const before = cents(await total.innerText());
  if (before === undefined) return record(name, 'SKIPPED');
  const select = page.locator('select').nth(scenario.select);
  let original: string | undefined;
  const changed: number[] = [];
  let initial = before;
  let expected = before;
  let actual: number | undefined;
  let mismatch = false;
  try {
    if (scenario.select >= 0) {
      if (!await select.isVisible() || !await select.isEnabled()) return record(name, 'SKIPPED');
      const current = await select.inputValue();
      const next = await select.locator('option:enabled').evaluateAll((options, value) =>
        options.map(el => (el as HTMLOptionElement).value).find(v => v && v !== value), current);
      if (!next) return record(name, 'SKIPPED');
      original = current;
      await select.selectOption(next);
      const base = cents(await total.innerText());
      if (base === undefined) return record(name, 'BLOCKED');
      initial = expected = base;
    }
    for (const index of scenario.boxes) {
      const box = boxes.nth(index);
      if (!await box.isVisible() || !await box.isEnabled() || await box.isChecked()) return record(name, 'SKIPPED');
      const label = await box.evaluate(el => el.closest('label')?.innerText ?? '');
      const extra = cents(label.match(/\+\s*(R\$\s*\d+(?:,\d{2})?)\s*$/)?.[1] ?? '');
      if (extra === undefined) return record(name, 'SKIPPED');
      await box.check();
      changed.push(index);
      expected += extra;
      actual = cents(await total.innerText());
      if (actual !== expected) {
        mismatch = true;
        break;
      }
    }
  } finally {
    for (const index of changed.reverse()) await boxes.nth(index).uncheck();
    if (original !== undefined) await select.selectOption(original);
  }
  const restored = cents(await total.innerText());
  record(name, mismatch || restored !== before ? 'FAILED' : 'PASSED',
    { initial, expected, actual: actual ?? null, restored: restored ?? null, before });
}

async function addons(page: Page, record: RecordCheck) {
  const boxes = page.locator('label input[type=checkbox]:enabled:visible');
  const totals = page.locator('[aria-live] strong:visible, output:visible').filter({ hasText: /^\s*R\$/ });
  if (await totals.count() !== 1) return false;
  const initial = cents(await totals.innerText());
  if (initial === undefined) return false;
  let tested = 0;
  const count = Math.min(await boxes.count(), 10);
  for (let index = 0; index < count; index++) {
    const box = boxes.nth(index);
    if (await box.isChecked()) continue;
    const label = await box.evaluate(el => el.closest('label')?.innerText ?? '');
    const extra = cents(label.match(/\+\s*(R\$\s*\d+(?:,\d{2})?)\s*$/)?.[1] ?? '');
    if (extra === undefined) continue;
    await box.check();
    const actual = cents(await totals.innerText());
    await box.uncheck();
    const restored = cents(await totals.innerText());
    const name = 'agent-addon-total-' + index;
    record(name, actual === initial + extra && restored === initial ? 'PASSED' : 'FAILED',
      { initial, expected: initial + extra, actual: actual ?? null, restored: restored ?? null });
    tested++;
  }
  return tested > 0;
}

export async function runChecks(page: Page, flow: string, agents: Agent[], record: RecordCheck) {
  const scenarios = agents.flatMap(agent => agent.scenarios ?? []).filter(s => s.flow === flow);
  for (const [index, scenario] of scenarios.entries()) {
    const name = 'scenario-' + index;
    try { await combination(page, scenario, name, record); }
    catch { record(name, 'BLOCKED'); }
  }
  for (const { check } of agents.flatMap(agent => agent.selected).filter(item => item.flow === flow)) {
    const name = 'agent-' + check;
    try {
      if (check === 'addon-total') {
        if (!await addons(page, record)) record(name, 'SKIPPED');
        continue;
      }
      let passed = false;
      if (check === 'title') passed = Boolean((await page.title()).trim());
      if (check === 'heading-visible') passed = await page.locator('h1:visible').count() > 0;
      if (check === 'anchor-visible') {
        const anchors = await page.evaluate(() => [...document.querySelectorAll<HTMLAnchorElement>('a[href^="#"]')]
          .filter(a => /^#[^/?]/.test(a.hash) && a.getClientRects().length).map(a => {
            const target = document.getElementById(decodeURIComponent(a.hash.slice(1)));
            return Boolean(target?.getClientRects().length);
          }));
        if (!anchors.length) { record(name, 'SKIPPED'); continue; }
        passed = anchors.every(Boolean);
      }
      if (check === 'range-keyboard') {
        const slider = page.locator('input[type=range]:visible:enabled').first();
        const before = await slider.inputValue();
        const atMax = Number(before) >= Number(await slider.getAttribute('max') ?? 100);
        await slider.press(atMax ? 'ArrowDown' : 'ArrowUp');
        const changed = before !== await slider.inputValue();
        await slider.press(atMax ? 'ArrowUp' : 'ArrowDown');
        passed = changed && before === await slider.inputValue();
      }
      if (check === 'control-labels') {
        const controls = page.locator('input:visible,textarea:visible,select:visible,button:visible');
        const names = await controls.evaluateAll(nodes => nodes.map(el =>
          Boolean(el.getAttribute('aria-label') || el.getAttribute('aria-labelledby') ||
            (el as HTMLInputElement).labels?.length || el.textContent?.trim() || el.getAttribute('title'))));
        if (!names.length) { record(name, 'SKIPPED'); continue; }
        passed = names.every(Boolean);
      }
      record(name, passed ? 'PASSED' : 'FAILED');
    } catch {
      record(name, 'BLOCKED');
    }
  }
}
