import { providerName, type Provider } from './provider.js';
import { chromium, type Browser, type Page } from '@playwright/test';
import { readFile, stat } from 'node:fs/promises';
import { extname } from 'node:path';
import { mapProject, origin, plan, publicPath, type Task, type Inventory } from './mapper.js';
import { discover, interact, liveNavigation, openRoute, restrict, traffic } from './runtime.js';
import { rounds, within } from './project.js';
import { summarize, type Evidence, type Report, type Stage } from './results.js';
import { version } from './execute.js';
import { delegate, type Agent } from './agents.js';
import { runChecks, type RecordCheck } from './checks.js';
import { capture, type VisualReport } from './visual.js';

const types: Record<string, string> = {
  '.html': 'text/html', '.htm': 'text/html', '.css': 'text/css', '.js': 'text/javascript',
  '.mjs': 'text/javascript', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml', '.woff': 'font/woff', '.woff2': 'font/woff2', '.webp': 'image/webp',
  '.ico': 'image/x-icon', '.gif': 'image/gif', '.avif': 'image/avif',
};

async function resource(root: string, url: URL) {
  if (url.origin !== origin) return;
  const path = decodeURIComponent(url.pathname.slice(1)) + (url.pathname.endsWith('/') ? 'index.html' : '');
  const contentType = types[extname(path).toLowerCase()];
  if (!contentType || !publicPath(path)) return;
  const file = await within(root, path);
  const info = await stat(file);
  if (!info.isFile() || info.size > 16_000_000) return;
  return { file, contentType };
}

async function navigation(page: Page, root: string, record: RecordResult) {
  const links = await page.locator('a[href]').evaluateAll(nodes => nodes.map(node => {
    const anchor = node as HTMLAnchorElement;
    return { href: anchor.href, empty: anchor.getAttribute('href') === '#' };
  }));
  let count = 0;
  for (const link of links) {
    if (link.empty || !URL.canParse(link.href)) continue;
    const url = new URL(link.href);
    if (url.origin !== origin) continue;
    if (++count > 100) {
      record('link-limit', 'BLOCKED');
      break;
    }
    try {
      if (url.pathname === new URL(page.url()).pathname && url.hash) {
        const found = await page.evaluate(id => Boolean(document.getElementById(id) ||
          document.getElementsByName(id).length), decodeURIComponent(url.hash.slice(1)));
        record('anchor-' + count, found ? 'PASSED' : 'FAILED');
      } else {
        record('target-' + count, await resource(root, url) ? 'PASSED' : 'BLOCKED');
      }
    } catch (error) {
      record('target-' + count, (error as NodeJS.ErrnoException).code === 'ENOENT' ? 'FAILED' : 'BLOCKED');
    }
  }
}

type RecordResult = RecordCheck;

async function controls(page: Page, record: RecordResult) {
  const candidates = page.locator('input:visible:enabled,select:visible:enabled,textarea:visible:enabled,button:visible:enabled');
  // A single browser turn avoids many renderer round trips for GPU-heavy menus.
  const menu = await candidates.evaluateAll(nodes => {
    if (!nodes.length || !nodes.every(el => el instanceof HTMLButtonElement)) return null;
    return nodes.slice(0, 30).map(el => {
      (el as HTMLButtonElement).focus();
      return el === document.activeElement;
    });
  });
  if (menu) {
    menu.forEach((focused, index) => record('focus-' + index, focused ? 'PASSED' : 'FAILED'));
    if (await candidates.count() > 30) record('control-limit', 'BLOCKED');
    return;
  }
  const count = await candidates.count();
  for (let i = 0; i < Math.min(count, 30); i++) {
    const control = candidates.nth(i);
    const kind = await control.evaluate(element => (element as HTMLInputElement).type);
    if (kind === 'checkbox') {
      const before = await control.isChecked();
      await control.setChecked(!before);
      record('toggle-' + i, await control.isChecked() !== before ? 'PASSED' : 'FAILED');
      await control.setChecked(before);
    } else if (kind === 'select-one' && await control.locator('option:enabled').count() > 1) {
      const before = await control.inputValue();
      const alternative = await control.locator('option:enabled').evaluateAll((nodes, previous) =>
        nodes.map(n => (n as HTMLOptionElement).value).find(value => value !== previous), before);
      if (alternative === undefined) continue;
      await control.selectOption(alternative);
      record('select-' + i, await control.inputValue() === alternative ? 'PASSED' : 'FAILED');
      await control.selectOption(before);
    } else {
      await control.focus();
      record('focus-' + i, await control.evaluate(el => el === document.activeElement) ? 'PASSED' : 'FAILED');
    }
  }
  if (count > 30) record('control-limit', 'BLOCKED');
}

type VisualSession = { directory: string; report: VisualReport; flows: Set<string>; candidate?: { file: string; html: string } };

export type Live = { target: URL; maxPages: number };

async function check(browser: Browser, root: string, task: Task, stage: Stage, agents: Agent[], visual?: VisualSession,
  live?: { target: URL; map: Inventory }) {
  const start = performance.now();
  const results: Evidence[] = [];
  const record: RecordResult = (name, status, price) => {
    const test = task.id + '/' + name;
    results.push({ id: stage.round + '/' + test, flow: task.id, test, status, price, line: task.line,
      durationMs: Math.round(performance.now() - start) });
  };
  const context = await browser.newContext({
    viewport: stage.round === 'edge' ? { width: 375, height: 812 } : { width: 1280, height: 800 },
    serviceWorkers: 'block', acceptDownloads: false,
    offline: true,
  });
  try {
    context.setDefaultTimeout(3000);
    const missing = new Set<string>();
    let restricted = false;
    const log = traffic();
    if (live) await restrict(context, live.target, log);
    else await context.routeWebSocket(/.*/, socket => socket.close());
    if (!live) await context.route('**/*', async route => {
      const request = route.request();
      const url = new URL(request.url());
      try {
        const data = request.method() === 'GET' ? await resource(root, url) : undefined;
        if (data) {
          const candidate = visual?.candidate;
          const body = candidate?.file === data.file ? Buffer.from(candidate.html) : await readFile(data.file);
          await route.fulfill({ body, contentType: data.contentType });
          return;
        }
        restricted = true;
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'ENOENT') missing.add(url.pathname);
        else restricted = true;
      }
      await route.abort();
    });
    const page = await context.newPage();
    let errors = 0;
    page.on('pageerror', () => errors++);
    page.on('console', message => {
      if (/service worker registration blocked/i.test(message.text())) log.blocked++;
    });
    if (live) {
      const status = await openRoute(page, live.target.origin + task.path);
      if (task.role === 'render') record('http-' + status, status >= 200 && status < 300 ? 'PASSED' : 'FAILED');
      if (task.role === 'navigation') await liveNavigation(page, live.map, record);
      if (task.role === 'interactions') await interact(page, record);
    } else {
      await page.goto(origin + '/' + task.path, { waitUntil: 'load', timeout: 12000 });
      if (task.role === 'navigation') await navigation(page, root, record);
    }
    if (task.role === 'controls') await controls(page, record);
    if (task.role === 'render') {
      const visible = await page.evaluate(() => Boolean(document.body.innerText.trim() ||
        document.querySelector('img,canvas,svg,video,input')));
      record('content', visible ? 'PASSED' : log.blocked ? 'BLOCKED' : 'FAILED');
      record('runtime', errors ? 'FAILED' : 'PASSED');
      if (visual?.flows.has(task.id) && stage.round !== 'verification') {
        try {
          const frame = await capture(page, visual.directory, task.id, stage.round);
          visual.report.frames.push(frame);
          record('horizontal-fit', frame.overflow > 1 ? 'FAILED' : 'PASSED');
          record('visual-clipping', frame.clipped.length ? 'FAILED' : 'PASSED');
        } catch {
          visual.report.limitation = 'One or more viewport captures failed';
          record('visual-capture', 'BLOCKED');
        }
      } else if (stage.round === 'edge') {
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1);
        record('horizontal-fit', overflow ? 'FAILED' : 'PASSED');
      }
      for (const path of missing) record('missing-' + encodeURIComponent(path), 'FAILED');
      if (restricted) record('resources-restricted', 'BLOCKED');
    }
    await runChecks(page, task.id, agents, record);
    if (live) {
      if (log.blocked) record('resources-restricted', 'BLOCKED');
      if (log.errors) record('resource-errors', 'FAILED');
      if (errors && task.role !== 'render') record('runtime', 'FAILED');
      for (const [index, api] of log.api.entries()) {
        record('api-' + api.id + '-' + index + '-' + api.status, api.status < 400 ? 'PASSED' : 'FAILED');
      }
    }
    if (!results.length) record('no-applicable-elements', 'SKIPPED');
  } catch (error) {
    const reason = error instanceof Error && error.name === 'TimeoutError' ? 'timeout' : 'incomplete';
    record('interaction-' + reason, 'BLOCKED');
  } finally {
    await context.close();
  }
  return results;
}

export async function adaptive(root: string, id: string, mode: string, cap: number, provider: Provider | undefined,
  save: (report: Report) => Promise<void>, output?: { directory: string; mode: VisualReport['mode'];
    candidate?: { file: string; html: string }; timeoutMs?: number }, live?: Live) {
  const start = performance.now();
  const map: Inventory = live ? { project: live.target.origin, limits: [], pages: [] } : await mapProject(root);
  let schedule = plan(map, cap);
  let flows = schedule.tasks.map(task => task.id);
  let visual: VisualSession | undefined;
  const stages: Stage[] = rounds.slice(0, mode === 'ultra' ? 3 : 1).map(round => ({
    round, suite: 'Automatic browser checks', evidence: [], limitation: 'Pending',
  }));
  let expired = false;
  let agents: Agent[] = [];
  let browser: Browser | undefined;
  function snapshot(): Report {
    return { id, mode, platform: 'chromium-desktop', map, workers: schedule.workers, provider, agents, visual: visual?.report,
      environment: [process.platform, process.arch, process.version, 'Playwright ' + version,
        'Chromium ' + (browser?.version() ?? 'unavailable')].join(' · '),
      stages, durationMs: Math.round(performance.now() - start), ...summarize(stages, flows, expired) };
  }
  if (!live && !flows.length) {
    for (const stage of stages) stage.limitation = 'No static HTML pages discovered';
    return snapshot();
  }
  try {
    browser = await chromium.launch({ timeout: Math.min(10000, output?.timeoutMs ?? 10000) });
  } catch {
    for (const stage of stages) stage.limitation = 'Chromium launch failed';
    return snapshot();
  }
  const active = browser;
  const timer = setTimeout(() => {
    expired = true;
    void active.close();
  }, Math.max(1, (output?.timeoutMs ?? 300000) - (performance.now() - start)));
  try {
    if (live) {
      await discover(active, live.target, map, live.maxPages);
      schedule = plan(map, cap);
      flows = schedule.tasks.map(task => task.id);
      if (!flows.length) {
        for (const stage of stages) stage.limitation = 'No accessible rendered routes';
        return snapshot();
      }
    }
    if (output) {
      visual = { directory: output.directory, report: { mode: output.mode, frames: [] }, candidate: output.candidate,
        flows: new Set(schedule.tasks.filter(task => task.role === 'render').slice(0, 3).map(task => task.id)) };
      if (map.pages.length > visual.flows.size) visual.report.limitation = 'Capture scope limited to three pages';
    }
    if (provider) {
      agents = await delegate(map, schedule.workers, provider);
      await save(snapshot());
    }
    for (const stage of stages) {
      delete stage.limitation;
      const queue = [...schedule.tasks];
      async function worker() {
        while (!expired) {
          const task = queue.shift();
          if (!task) break;
          try { stage.evidence.push(...await check(active, root, task, stage, agents, visual, live && { target: live.target, map })); }
          catch { stage.limitation = 'Browser context unavailable'; }
        }
      }
      await Promise.all(Array.from({ length: schedule.workers }, worker));
      stage.evidence.sort((a, b) => a.id.localeCompare(b.id));
      if (map.limits.length) stage.limitation = map.limits.join(', ');
      if (provider && agents.some(agent => agent.blocker)) stage.limitation = 'Incomplete ' + providerName(provider) + ' planning';
      if (expired) stage.limitation = 'Time budget exhausted';
      await save(snapshot());
    }
  } finally {
    clearTimeout(timer);
    await active.close();
  }
  return snapshot();
}
