const { test, expect } = require('./form.cjs');

test('signup/keyboard-submit', async ({ page }) => {
  const input = page.getByRole('textbox');
  await input.fill('other@example.org');
  await input.press('Enter');
  await expect(page.getByRole('status')).toHaveText('Subscribed', { timeout: 1000 });
});
