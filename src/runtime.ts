import { createHash } from 'node:crypto';
import type { Browser, BrowserContext, Page } from '@playwright/test';
import { describe, type Inventory, type RuntimeInfo } from './mapper.js';
import type { RecordCheck } from './checks.js';

export function localTarget(input: string) {
  const url = new URL(input);
  if (url.protocol !== 'http:' || !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) ||
      !url.port || url.username || url.password || url.search || url.hash || !safeRoute(url)) {
    throw new Error('Expected a trusted local HTTP URL with explicit port and a public path');
  }
  return url;
}

function safeRoute(url: URL) {
  return /^\/[a-zA-Z0-9_/-]*(?:\.html?)?$/.test(url.pathname) &&
    !/(?:^|\/)(?:logout|signout|delete|remove|unsubscribe|reset|destroy|callback|admin|api)(?:\/|$)/i.test(url.pathname);
}

const fields = 'input[type=email],input[type=url],input[type=number],input[required]:not([type]),textarea[required]';
const disclosures = 'details > summary,button[aria-expanded][aria-controls]:not([type=submit])';
const tabs = '[role=tab][aria-controls]';

export function traffic() {
  return { blocked: 0, errors: 0, requests: 0, api: [] as RuntimeInfo['api'] };
}

export async function restrict(context: BrowserContext, target: URL, log: ReturnType<typeof traffic>) {
  await context.routeWebSocket(/.*/, socket => { log.blocked++; return socket.close(); });
  await context.route('**/*', async route => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.origin !== target.origin || request.method() !== 'GET' || url.username || url.password ||
        /\/(?:\.|%2e)/i.test(url.pathname) ||
        ++log.requests > 150 || (request.isNavigationRequest() && !safeRoute(url))) {
      log.blocked++;
      await route.abort();
      return;
    }
    try {
      const response = await route.fetch({ maxRedirects: 0, timeout: 8000 });
      const status = response.status();
      if (['fetch', 'xhr'].includes(request.resourceType())) {
        const id = createHash('sha256').update(url.pathname).digest('hex').slice(0, 12);
        log.api.push({ id, status });
      }
      if (status >= 300 && status < 400) {
        log.blocked++;
        await route.abort();
        return;
      }
      if (status >= 400 && !request.isNavigationRequest()) log.errors++;
      await route.fulfill({ response });
    } catch {
      log.blocked++;
      if (!context.pages().every(p => p.isClosed())) await route.abort();
    }
  });
}

export async function openRoute(page: Page, url: string) {
  const response = await page.goto(url, { waitUntil: 'load', timeout: 12000 });
  // Observe async rendering until the visible structure settles, bounded for animated interfaces.
  await page.evaluate(() => new Promise<void>(resolve => {
    let quiet: number;
    const observer = new MutationObserver(reset);
    const deadline = window.setTimeout(done, 2500);
    function done() {
      observer.disconnect();
      clearTimeout(quiet);
      clearTimeout(deadline);
      resolve();
    }
    function reset() {
      clearTimeout(quiet);
      if (document.body?.innerText.trim() || document.querySelector('input,canvas,svg,img,video')) {
        quiet = window.setTimeout(done, 200);
      }
    }
    observer.observe(document, { childList: true, subtree: true });
    reset();
  }));
  return response?.status() ?? 0;
}

async function links(page: Page) {
  return page.locator('a[href]:visible').evaluateAll(nodes => nodes
    .filter(n => !n.hasAttribute('download') && n.getAttribute('href') !== '#')
    .map(n => (n as HTMLAnchorElement).href).filter(href => {
      if (!URL.canParse(href)) return false;
      const url = new URL(href);
      return url.origin === location.origin && !url.search && !url.username && !url.password;
    }).slice(0, 101));
}

export async function discover(browser: Browser, target: URL, map: Inventory, maxPages: number) {
  const queue = new Set([target.pathname]);
  const limits = new Set<string>();
  for (const path of queue) {
    if (map.pages.length >= maxPages) break;
    const context = await browser.newContext({ offline: true, serviceWorkers: 'block', acceptDownloads: false });
    try {
      const log = traffic();
      await restrict(context, target, log);
      const page = await context.newPage();
      const status = await openRoute(page, target.origin + path);
      const html = await page.content();
      if (html.length > 2_000_000) {
        limits.add('Rendered HTML exceeds the discovery limit');
        continue;
      }
      const info = describe(path, html, target.origin + path);
      for (const task of info.tasks) task.line = 0;
      const counts = await page.evaluate(selectors => ({
        landmarks: document.querySelectorAll('main,nav,header,footer,[role=main]').length,
        disclosures: document.querySelectorAll(selectors.disclosures).length,
        fields: document.querySelectorAll(selectors.fields).length,
        canvases: document.querySelectorAll('canvas').length,
        tabs: document.querySelectorAll(selectors.tabs).length,
      }), { disclosures, fields, tabs });
      const runtime: RuntimeInfo = { status, api: log.api, ...counts };
      const interactions = runtime.disclosures + runtime.fields + runtime.tabs;
      if (interactions) info.tasks.push({ id: info.id + '-interactions', path, line: 0, role: 'interactions', risk: interactions * 2 });
      map.pages.push({ ...info, runtime });
      const destinations = await links(page);
      info.signals.anchors = destinations.filter(href => /^#[^/?]/.test(new URL(href).hash)).length;
      if (destinations.length > 100) limits.add('Link limit reached');
      for (const href of destinations) {
        const url = new URL(href);
        if (!safeRoute(url) || queue.has(url.pathname)) continue;
        if (queue.size >= maxPages) limits.add('Page budget reached');
        else queue.add(url.pathname);
      }
    } catch {
      limits.add('Route discovery incomplete');
    } finally {
      await context.close();
    }
  }
  map.limits.push(...limits);
}

export async function liveNavigation(page: Page, map: Inventory, record: RecordCheck) {
  const destinations = await links(page);
  const start = new URL(page.url());
  const fragments: string[] = [];
  for (const [index, href] of destinations.slice(0, 100).entries()) {
    const url = new URL(href);
    if (/^#[/?]/.test(url.hash) && url.pathname === start.pathname) {
      fragments.push(href);
    } else if (url.hash && url.pathname === start.pathname) {
      const present = await page.evaluate(id => !!document.getElementById(id) || !!document.getElementsByName(id).length,
        decodeURIComponent(url.hash.slice(1)));
      record('anchor-' + index, present ? 'PASSED' : 'FAILED');
    } else {
      const route = map.pages.find(item => item.path === url.pathname);
      const status = route?.runtime?.status;
      record('route-' + index, !status || url.hash ? 'BLOCKED' : status < 400 ? 'PASSED' : 'FAILED');
    }
  }
  for (const [index, href] of fragments.slice(0, 10).entries()) {
    const url = new URL(href);
    if (/logout|signout|delete|unsubscribe|reset|destroy/i.test(url.hash)) {
      record('fragment-' + index, 'BLOCKED');
      continue;
    }
    await openRoute(page, href);
    const mounted = await page.evaluate(() => Boolean(document.body.innerText.trim() ||
      document.querySelector('input,canvas,svg,video,img')));
    record('fragment-' + index, mounted && new URL(page.url()).hash === url.hash ? 'PASSED' : 'FAILED');
  }
  if (fragments.length) await openRoute(page, start.href);
  if (fragments.length > 10) record('fragment-limit', 'BLOCKED');
  if (destinations.length > 100) record('link-limit', 'BLOCKED');
}

export async function interact(page: Page, record: RecordCheck) {
  const candidates = page.locator([fields, disclosures, tabs].join(','));
  const count = await candidates.count();
  for (let i = 0; i < Math.min(count, 20); i++) {
    const element = candidates.nth(i);
    if (!await element.isVisible() || !await element.isEnabled()) continue;
    const tag = await element.evaluate(el => el.localName);
    if (tag === 'input' || tag === 'textarea') {
      const valid = await element.evaluate(node => {
        const field = node.cloneNode(true) as HTMLInputElement;
        if (!field.willValidate) return null;
        if (field.required) {
          field.value = '';
          return field.validity.valueMissing;
        }
        if (field.type === 'email' || field.type === 'url') {
          field.value = 'invalid';
          return field.validity.typeMismatch;
        }
        if (field.min) {
          field.value = String(Number(field.min) - 1);
          return field.validity.rangeUnderflow;
        }
        return null;
      });
      if (valid !== null) record('native-validation-' + i, valid ? 'PASSED' : 'FAILED');
      continue;
    }
    if (await element.evaluate(el => !!el.closest('form,a[href]'))) continue;
    if (await element.getAttribute('role') === 'tab') {
      if (await element.getAttribute('aria-selected') === 'true') continue;
      const panel = await element.getAttribute('aria-controls');
      await element.click();
      const shown = await element.evaluate((tab, id) => tab.getAttribute('aria-selected') === 'true' &&
        !!document.getElementById(id ?? '')?.getClientRects().length, panel);
      record('tab-' + i, shown ? 'PASSED' : 'FAILED');
    } else {
      const expanded = () => element.evaluate(el => el.localName === 'summary'
        ? el.parentElement?.hasAttribute('open') : el.getAttribute('aria-expanded') === 'true');
      const initial = await expanded();
      await element.click();
      const changed = await expanded() !== initial;
      await element.click();
      record('disclosure-' + i, changed && await expanded() === initial ? 'PASSED' : 'FAILED');
    }
  }
  if (count > 20) record('interaction-limit', 'BLOCKED');
}
