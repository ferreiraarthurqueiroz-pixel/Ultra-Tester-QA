import { spawn, spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { existsSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from '@playwright/test';
import { normalize, type Stage } from './results.js';

const require = createRequire(import.meta.url);
export const version = require('@playwright/test/package.json').version as string;
const config = fileURLToPath(new URL('../runner.cjs', import.meta.url));

export async function doctor(timeout = 10_000) {
  const present = existsSync(chromium.executablePath());
  try {
    const browser = await chromium.launch({ timeout });
    const browserVersion = browser.version();
    await browser.close();
    return { playwright: version, present: true, executable: true, browserVersion };
  } catch {
    return { playwright: version, present, executable: false, hint: 'Check Chromium installation and launch permissions' };
  }
}

export function stopTree(child: import('node:child_process').ChildProcess) {
  if (!child.pid || child.exitCode !== null) return;
  if (process.platform === 'win32') {
    const killed = spawnSync('taskkill.exe', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true });
    if (killed.status !== 0) child.kill();
  } else {
    try { process.kill(-child.pid, 'SIGKILL'); }
    catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ESRCH') child.kill(); }
  }
}

export async function execute(stage: Stage, file: string, flows: string[], deadline: number) {
  const output = await mkdtemp(join(tmpdir(), 'ultra-qa-'));
  try {
    const remaining = Math.floor(deadline - performance.now());
    if (remaining <= 0) return true;
    const windows = process.platform === 'win32';
    const child = spawn(process.execPath, [require.resolve('@playwright/test/cli'), 'test',
      '--config', config, '--forbid-only', '--global-timeout', String(remaining)], {
      detached: !windows, windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'],
      env: { ...process.env, ULTRA_QA_OUTPUT: output, ULTRA_QA_SUITE: file,
        PLAYWRIGHT_JSON_OUTPUT_FILE: '', PLAYWRIGHT_JSON_OUTPUT_NAME: '', PLAYWRIGHT_JSON_OUTPUT_DIR: '' },
    });
    const chunks: Buffer[] = [];
    let size = 0;
    let expired = false;
    child.stdout.on('data', (chunk: Buffer) => {
      size += chunk.length;
      if (size <= 16 * 1024 * 1024) chunks.push(chunk);
    });
    const timer = setTimeout(() => {
      expired = true;
      stopTree(child);
    }, remaining);
    const exit = await new Promise<number | null>((resolve, reject) => {
      child.once('error', reject);
      child.once('close', resolve);
    }).finally(() => clearTimeout(timer));
    if (expired || performance.now() >= deadline) return true;
    try {
      if (size > 16 * 1024 * 1024) throw new Error('Report too large');
      normalize(Buffer.concat(chunks).toString(), stage, flows, exit);
    } catch {
      stage.limitation = 'Invalid Playwright JSON or case mapping. Check suite titles and runner setup.';
    }
    return false;
  } finally {
    await rm(output, { recursive: true, force: true });
  }
}
