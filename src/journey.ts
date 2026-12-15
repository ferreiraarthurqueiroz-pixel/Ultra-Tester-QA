import { chromium, expect } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { lstat, readFile, realpath, mkdtemp, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { startJourneyServer, type Sources } from './journey-server.js';

export type Step = { action: 'click' | 'fill' | 'text' | 'reload' | 'restart' | 'stored'; selector?: string; value?: string };
export type Journey = { file: string; steps: Step[]; files?: string[] };
const origin = 'https://ultra-qa.invalid/';

export async function readTarget(project: string) {
  const root = await realpath(project);
  async function load(file: string, limit: number) {
    const path = join(root, file);
    const info = await lstat(path);
    if (!info.isFile() || info.size > limit || await realpath(path) !== path) throw new Error('Unsafe or oversized input');
    return readFile(path, 'utf8');
  }
  const raw = await load('ultra-qa.journey.json', 16000);
  const spec = JSON.parse(raw) as Journey;
  if (!spec || typeof spec.file !== 'string' || !/^[a-zA-Z0-9_-]+\.html$/.test(spec.file) ||
      !Array.isArray(spec.steps) || spec.steps.length < 3 || spec.steps.length > 30) throw new Error('Invalid journey');
  if (spec.files !== undefined && (!Array.isArray(spec.files) || spec.files.length < 3 || spec.files.length > 8 ||
    new Set(spec.files).size !== spec.files.length || !spec.files.includes(spec.file) ||
    !spec.files.includes('draft-server.json') || spec.files.some(name => typeof name !== 'string' ||
    !/^[a-zA-Z0-9_-]+\.(html|js|css)$/.test(name) && name !== 'draft-server.json'))) throw new Error('Invalid approved files');
  let restarted = false;
  let checkedDisk = false;
  let hasReload = false;
  let hasPostReloadAssertion = false;
  let hasMutation = false;
  let hasBaseline = false;
  for (const step of spec.steps) {
    if (!step || !['click', 'fill', 'text', 'reload', 'restart', 'stored'].includes(step.action)) throw new Error('Invalid step');
    if (step.action === 'stored') {
      if (!restarted || typeof step.value !== 'string' || step.value.length > 320 || step.selector !== undefined) {
        throw new Error('Check stored state after restart');
      }
      checkedDisk = true;
      continue;
    }
    if (step.action === 'restart') {
      if (!spec.files || !hasMutation || step.selector !== undefined || step.value !== undefined) throw new Error('Invalid restart');
      restarted = true;
      continue;
    }
    if (step.action === 'reload') {
      if (step.selector !== undefined || step.value !== undefined || !hasMutation) throw new Error('Invalid reload');
      hasReload = true;
      continue;
    }
    if (typeof step.selector !== 'string' || !/^#[a-zA-Z_][a-zA-Z0-9_-]{0,63}$/.test(step.selector)) throw new Error('Use a unique element ID');
    if ((step.action === 'fill' || step.action === 'text') && (typeof step.value !== 'string' || step.value.length > 320)) {
      throw new Error('Invalid value');
    }
    if (step.action === 'click' && step.value !== undefined) throw new Error('Unexpected click value');
    if (step.action === 'text' && !hasMutation) hasBaseline = true;
    if (step.action === 'text' && hasReload) hasPostReloadAssertion = true;
    if (step.action === 'fill' || step.action === 'click') hasMutation = true;
  }
  if (!hasBaseline || !hasReload || !hasPostReloadAssertion) throw new Error('Journey requires a baseline and a post-reload assertion');
  if (spec.files && !checkedDisk) throw new Error('Server journeys require a post-restart storage check');
  const entries = await Promise.all((spec.files ?? [spec.file]).map(async file => [file, await load(file, 32000)] as const));
  const files = Object.fromEntries(entries);
  if (Buffer.byteLength(JSON.stringify(files)) > 64000) throw new Error('Project source exceeds budget');
  return { root, spec, raw, files, source: files[spec.file]! };
}

export type Observation = { id: string; status: 'passed' | 'failed' | 'blocked'; expected?: string; actual?: string };

export function variedJourney(spec: Journey): Journey {
  const replacements = new Map<string, string>();
  return { ...spec, steps: spec.steps.map(step => {
    if (step.action === 'fill' && step.value?.trim()) {
      const previous = replacements.get(step.value);
      const value = previous ?? ('QA draft ' + randomUUID());
      replacements.set(step.value, value);
      return { ...step, value };
    }
    if (['text', 'stored'].includes(step.action) && step.value && replacements.has(step.value)) {
      return { ...step, value: replacements.get(step.value) };
    }
    return step;
  }) };
}

export async function runJourney(source: string | Sources, spec: Journey): Promise<Observation[]> {
  const browser = await chromium.launch({ timeout: 10000 });
  let context: Awaited<ReturnType<typeof browser.newContext>> | undefined;
  let server: Awaited<ReturnType<typeof startJourneyServer>> | undefined;
  let directory: string | undefined;
  try {
    if (typeof source !== 'string' && spec.files) {
      directory = await mkdtemp(join(tmpdir(), 'ultra-server-'));
      server = await startJourneyServer(source, spec.file, join(directory, 'draft.txt'));
    }
    const openPage = async () => {
      const activeOrigin = server?.url ?? origin;
      await context?.close();
      context = await browser.newContext({ serviceWorkers: 'block', acceptDownloads: false, permissions: [] });
      await context.routeWebSocket('**/*', socket => socket.close());
      const page = await context.newPage();
      await context.route('**/*', route => {
        if (server) {
          return new URL(route.request().url()).origin === new URL(activeOrigin).origin &&
            (route.request().method() === 'GET' || route.request().method() === 'PUT' && route.request().url() === activeOrigin + 'draft')
            ? route.continue() : route.abort();
        }
        return route.request().url() === origin &&
        route.request().method() === 'GET' && route.request().isNavigationRequest() &&
        route.request().frame() === page.mainFrame()
        ? route.fulfill({ body: typeof source === 'string' ? source : source[spec.file]!, contentType: 'text/html; charset=utf-8', headers: {
          'Content-Security-Policy': "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; connect-src 'none'; form-action 'none'; base-uri 'none'",
        } })
        : route.abort();
      });
      await page.goto(activeOrigin, { timeout: 3000 });
      return page;
    };
    const result: Observation[] = [];
    let page;
    try { page = await openPage(); }
    catch { return [{ id: 'load', status: 'blocked' }]; }
    for (const [index, step] of spec.steps.entries()) {
      const id = 'step-' + (index + 1);
      try {
        if (step.action === 'restart' && directory && typeof source !== 'string') {
          await context?.close();
          await server?.close();
          server = undefined;
          server = await startJourneyServer(source, spec.file, join(directory, 'draft.txt'));
          page = await openPage();
        }
        if (step.action === 'stored' && directory) {
          const actual = await readFile(join(directory, 'draft.txt'), 'utf8').catch((error: NodeJS.ErrnoException) => {
            if (error.code === 'ENOENT') return '';
            throw error;
          });
          result.push({ id, status: actual === step.value ? 'passed' : 'failed', expected: step.value, actual });
          if (actual !== step.value) break;
          continue;
        }
        if (step.action === 'reload') await page.reload({ timeout: 3000 });
        if (step.action === 'click') await page.locator(step.selector!).click({ timeout: 2000 });
        if (step.action === 'fill') await page.locator(step.selector!).fill(step.value!, { timeout: 2000 });
        if (step.action === 'text') {
          const target = page.locator(step.selector!);
          await target.waitFor({ state: 'visible', timeout: 2000 });
          if (server) await expect(target).toHaveText(step.value!, { timeout: 1200 }).catch(() => undefined);
          const actual = (await target.innerText({ timeout: 2000 })).trim().slice(0, 320);
          result.push({ id, status: actual === step.value ? 'passed' : 'failed', expected: step.value, actual });
          if (actual !== step.value) break;
          continue;
        }
        result.push({ id, status: 'passed' });
      } catch {
        result.push({ id, status: 'blocked' });
        break;
      }
    }
    return result;
  } finally {
    try { await browser.close(); }
    finally {
      try { await server?.close(); }
      finally { if (directory) await rm(directory, { recursive: true, force: true }); }
    }
  }
}
