const { dirname } = require('node:path');

const file = process.env.ULTRA_QA_SUITE;
if (!file) throw new Error('Missing Ultra QA suite');

module.exports = {
  testDir: dirname(file),
  testMatch: [new RegExp('^' + file.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '$')],
  outputDir: process.env.ULTRA_QA_OUTPUT,
  workers: 1,
  retries: 0,
  reporter: 'json',
  use: { browserName: 'chromium', headless: true, screenshot: 'off', trace: 'off', video: 'off' },
};
