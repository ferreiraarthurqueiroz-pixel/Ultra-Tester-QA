const { test, expect } = require('./form.cjs');

test('signup/confirmation', async ({ page }) => {
  await page.getByLabel('Email').fill('reader@example.org');
  await page.getByRole('button').click();
  await expect(page.getByText('Subscribed')).toBeVisible({ timeout: 1000 });
});
