const { pathToFileURL } = require('node:url');
const { join } = require('node:path');
const { test, expect } = require('@playwright/test');

test.beforeEach(async ({ page }) => {
  const url = pathToFileURL(join(__dirname, 'form.html'));
  if (process.env.ULTRA_DEMO === 'broken') url.hash = 'broken';
  await page.goto(url.href);
});

module.exports = { test, expect };
