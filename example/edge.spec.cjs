const { test, expect } = require('./form.cjs');

test('signup/invalid-email', async ({ page }) => {
  await page.getByLabel('Email').fill('invalid');
  await page.getByRole('button').click();
  await expect(page.locator('input:invalid')).toHaveCount(1);
  await expect(page.locator('output')).toBeEmpty();
});
