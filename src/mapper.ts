import { createHash } from 'node:crypto';
import { readdir, readFile, stat } from 'node:fs/promises';
import { basename } from 'node:path';
import { availableParallelism } from 'node:os';
import { parse, type DefaultTreeAdapterMap } from 'parse5';
import { within } from './project.js';

export const origin = 'https://ultra.invalid';
const excluded = new Set(['node_modules', 'vendor', 'coverage', 'test', 'tests', 'fixtures', '__tests__', 'playwright-report']);
const safePart = /^[\p{L}\p{N}_-][\p{L}\p{N}_. -]*$/u;

export function publicPath(path: string) {
  return path.split('/').every(part => safePart.test(part) && !excluded.has(part.toLowerCase()));
}

export type Role = 'render' | 'navigation' | 'controls' | 'interactions';
export type Task = { id: string; role: Role; path: string; line: number; risk: number };

export function describe(path: string, html: string, base = origin) {
  const document = parse(html, { sourceCodeLocationInfo: true });
  const features = { links: 0, forms: 0, controls: 0, scripts: 0, images: 0 };
  const signals = { headings: 0, checkboxes: 0, selects: 0, ranges: 0, liveRegions: 0, anchors: 0 };
  const id = 'page-' + createHash('sha256').update(path).digest('hex').slice(0, 16);
  const tasks: Task[] = [];
  function add(role: Role, line: number, risk: number) {
    tasks.push({ id: id + '-' + role, role, path, line, risk });
  }
  let firstLink = 0;
  let firstControl = 0;
  function visit(node: DefaultTreeAdapterMap['node']) {
    if ('tagName' in node) {
      const line = node.sourceCodeLocation?.startLine ?? 1;
      if (node.tagName === 'h1') signals.headings++;
      if (node.tagName === 'select') signals.selects++;
      if (node.attrs.some(attr => attr.name === 'aria-live')) signals.liveRegions++;
      if (node.tagName === 'input') {
        const type = node.attrs.find(attr => attr.name === 'type')?.value;
        if (type === 'checkbox') signals.checkboxes++;
        if (type === 'range') signals.ranges++;
      }
      if (node.tagName === 'a') {
        const href = node.attrs.find(a => a.name === 'href')?.value;
        if (href && href !== '#' && URL.canParse(href, base) && new URL(href, base).origin === new URL(base).origin) {
          features.links++;
          if (href.startsWith('#')) signals.anchors++;
          firstLink ||= line;
        }
      }
      if (node.tagName === 'form') features.forms++;
      if (node.tagName === 'script') features.scripts++;
      if (node.tagName === 'img') features.images++;
      if (['input', 'select', 'textarea', 'button'].includes(node.tagName)) {
        features.controls++;
        firstControl ||= line;
      }
    }
    if ('childNodes' in node) node.childNodes.forEach(visit);
  }
  visit(document);
  add('render', 1, 1 + features.scripts);
  if (firstLink) add('navigation', firstLink, features.links);
  if (firstControl) add('controls', firstControl, features.controls + 3 * features.forms);
  return { id, path, features, signals, tasks };
}

export async function mapProject(root: string) {
  const pages: ReturnType<typeof describe>[] = [];
  const limits = new Set<string>();
  let entries = 0;
  let bytes = 0;
  async function walk(dir: string, depth: number) {
    const children = await readdir(dir ? await within(root, dir) : root, { withFileTypes: true });
    children.sort((a, b) => a.name.localeCompare(b.name, 'en'));
    for (const child of children) {
      if (++entries > 5000 || pages.length >= 50) {
        limits.add('Inventory limited to 5000 entries and 50 pages');
        return;
      }
      const path = dir ? dir + '/' + child.name : child.name;
      if (!publicPath(path) || child.isSymbolicLink()) continue;
      if (child.isDirectory()) {
        if (depth < 6) await walk(path, depth + 1);
        else limits.add('Directory depth exceeded');
      } else if (child.isFile() && /\.html?$/i.test(path)) {
        const file = await within(root, path);
        const { size } = await stat(file);
        if (size > 2_000_000 || bytes + size > 10_000_000) {
          limits.add('HTML size limit reached');
          continue;
        }
        bytes += size;
        pages.push(describe(path, await readFile(file, 'utf8')));
      }
    }
  }
  await walk('', 0);
  return { project: basename(root), pages, limits: [...limits] };
}

export type RuntimeInfo = {
  status: number;
  landmarks: number;
  disclosures: number;
  fields: number;
  canvases: number;
  tabs: number;
  api: { id: string; status: number }[];
};
export type Inventory = {
  project: string;
  limits: string[];
  pages: (ReturnType<typeof describe> & { runtime?: RuntimeInfo })[];
};

export function plan(map: Inventory, cap: number) {
  const tasks = map.pages.flatMap(page => page.tasks).sort((a, b) => b.risk - a.risk);
  const complexity = tasks.reduce((sum, task) => sum + task.risk, 0);
  const canvas = map.pages.some(page => page.runtime?.canvases);
  const concurrency = canvas ? 1 : complexity >= 12 ? 3 : complexity >= 4 ? 2 : 1;
  const workers = Math.min(availableParallelism(), cap, tasks.length, concurrency);
  return { tasks, complexity, workers };
}
