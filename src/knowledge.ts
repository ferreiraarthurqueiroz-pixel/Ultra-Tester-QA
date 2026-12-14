import { createHash } from 'node:crypto';
import { readFile, readdir, realpath, stat } from 'node:fs/promises';
import { basename, relative, sep } from 'node:path';
import { within } from './project.js';

const skip = new Set(['node_modules', 'vendor', 'coverage', 'dist', 'build', 'target', 'graphify-out', 'test', 'tests', 'fixtures', 'secrets', 'credentials', 'private', 'backups']);
const sourceFile = /\.(?:[cm]?[jt]sx?|html?|vue|svelte|astro|py|go|rs|rb|php|java|kt|cs|dart|luau?)$/i;
const planned = /\b(?:roadmap|planned|planning|proposal|proposta|planejad[oa]s?|futur[oa]s?|backlog|rascunho|draft|wishlist|deprecated|obsolet[oa]|cancelad[oa]|fora de escopo|em breve|coming soon)\b/i;
const sensitive = /(?:password|senha|credential|credencia[i]?s|private.key|api.key|secret|token\s*[:=]|bearer\s|@\w+\.)/i;

export function fingerprint(input: string) {
  return createHash('sha256').update(input).digest('hex').slice(0, 20);
}

export function normalize(text: string) {
  return text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

export type Requirement = {
  id: string; area: string; source: string; line: number; route?: string; label?: string;
  intent: 'current' | 'planned' | 'review'; control: boolean; digest: string;
};

async function inventory(root: string, docsOnly: boolean, limits: Set<string>) {
  const files: string[] = [];
  let entries = 0;
  async function walk(dir: string, depth: number) {
    const items = await readdir(dir ? await within(root, dir) : root, { withFileTypes: true });
    for (const item of items.sort((a, b) => a.name.localeCompare(b.name))) {
      if (++entries > 12000) { limits.add('File discovery limit'); return; }
      const name = item.name;
      if (item.isSymbolicLink() || name.startsWith('.') || skip.has(name.toLowerCase()) ||
          /(?:^|[.-])(?:env|credentials?|secrets?|passwords?|tokens?)(?:[.-]|$)/i.test(name)) continue;
      const path = dir ? dir + '/' + name : name;
      if (item.isDirectory()) {
        if (depth < 8) await walk(path, depth + 1);
        else limits.add('Directory depth limit');
      } else if (item.isFile() && (/\.mdx?$/i.test(name) ||
        (!docsOnly && sourceFile.test(name) && !/\.(?:spec|test|min)\./i.test(name)))) files.push(path);
    }
  }
  await walk('', 0);
  return files;
}

async function bounded(root: string, path: string, max: number, limits: Set<string>) {
  const file = await within(root, path);
  const info = await stat(file);
  if (!info.isFile() || info.size > max) { limits.add('Oversized sources omitted'); return ''; }
  return readFile(file, 'utf8');
}

async function graphIndex(root: string, limits: Set<string>) {
  const index = new Map<string, string>();
  try {
    const raw = await bounded(root, 'graphify-out/graph.json', 20_000_000, limits);
    if (!raw) return index;
    const graph = JSON.parse(raw);
    if (!Array.isArray(graph.nodes)) throw new SyntaxError();
    for (const node of graph.nodes.slice(0, 50000)) {
      if (typeof node?.source_file !== 'string' || typeof node.label !== 'string') continue;
      const path = node.source_file.replaceAll('\\', '/').replace(/^\.\//, '');
      const old = index.get(path) ?? '';
      if (old.length < 4096) index.set(path, old + ' ' + normalize(node.label.slice(0, 150)));
    }
    if (graph.nodes.length > 50000) limits.add('Graph node limit');
  } catch (error) {
    if (error instanceof SyntaxError) limits.add('Invalid Graphify index');
    else if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
  }
  return index;
}

export function extract(markdown: string, source: string, focus?: string) {
  const rows: Requirement[] = [];
  const headings: { level: number; text: string; planned: boolean; route?: string }[] = [];
  let fence = '';
  let comment = false;
  const lines = markdown.replace(/^\uFEFF/, '').split(/\r?\n/);
  let front = lines[0]?.trim() === '---';
  let draft = planned.test(normalize(source));
  for (const [index, raw] of lines.entries()) {
    const line = raw.trim();
    if (front) {
      if (index && line === '---') front = false;
      if (/^(status|estado):/i.test(line) && planned.test(normalize(line))) draft = true;
      continue;
    }
    const marker = line.match(/^(?:```|~~~)/)?.[0];
    if (marker) { fence = fence === marker ? '' : fence || marker; continue; }
    if (!line || fence || line.startsWith('>')) continue;
    if (comment || line.includes('<!--')) { comment = !line.includes('-->'); continue; }
    if (sensitive.test(line)) continue;
    const title = /^(#{1,6})\s+(.+)/.exec(line);
    const route = line.match(/(?:^|[\s`"'(])(\/[a-zA-Z0-9_-]+(?:\/[a-zA-Z0-9_-]+)*\/?)(?=[\s`"').,;:]|$)/)?.[1];
    if (title) {
      const level = title[1]!.length;
      while (headings.length && headings.at(-1)!.level >= level) headings.pop();
      headings.push({ level, text: title[2]!.slice(0, 100), planned: planned.test(normalize(line)), route });
      if (!route) continue;
    }
    const area = headings.at(-1)?.text ?? basename(source).replace(/\.mdx?$/i, '');
    if (focus && !normalize([source, ...headings.map(h => h.text), line].join(' ')).includes(normalize(focus))) continue;
    const label = [...line.matchAll(/["“`]([^"”`]{2,80})["”`]/g)].map(m => m[1]!)
      .find(text => /^[\p{L}\d][\p{L}\d ._-]*$/u.test(text));
    const bullet = /^[-*+]\s|^\d+\.\s/.test(line);
    const requirement = /\b(?:deve|permite|disponivel|completo|implementado|must|available|supports|allows|implemented)\b/.test(normalize(line));
    if (!route && !label && !bullet && !requirement && !(focus && normalize(line).includes(normalize(focus)))) continue;
    const control = /\b(?:button|botao|link|menu|aba|campo|tab|input|action|acao)\b/.test(normalize(line));
    // A quoted control name describes the UI, not the delivery status.
    const context = control && label ? line.replace(/["“`]([^"”`]{2,80})["”`]/g, (match, text) => text === label ? ' ' : match) : line;
    const future = draft || headings.some(h => h.planned) || planned.test(normalize(context)) || /^[-*] \[ \]|\bTODO\b/.test(context);
    const uncertain = /\b(?:nao|not|never|example|exemplo|opcional|optional|talvez|maybe|disabled|desabilitad[oa]|ocult[oa]|hidden|inativo|indisponivel)\b/.test(normalize(context));
    const intent = future ? 'planned' : uncertain || (!route && !label) ? 'review' : 'current';
    const path = route ?? headings.findLast(h => h.route)?.route;
    const digest = fingerprint(line);
    rows.push({ id: fingerprint([source, area, path, digest].join('|')), area, source, line: index + 1,
      route: path, label, intent, control, digest });
  }
  return rows;
}

export async function knowledge(project: string, vault?: string, focus?: string) {
  if (focus !== undefined && !normalize(focus)) throw new Error('Invalid focus');
  const root = await realpath(project);
  const limits = new Set<string>();
  const graph = await graphIndex(root, limits);
  const files = await inventory(root, false, limits);
  const docs = files.filter(f => /\.mdx?$/i.test(f)).map(file => ({ root, file, source: 'project/' + file }));
  if (vault) {
    const notes = await realpath(vault);
    if (notes.split(sep).some(part => part.toLowerCase() === '.obsidian')) throw new Error('Select the notes directory');
    for (const file of await inventory(notes, true, limits)) {
      if (files.includes(relative(root, notes + sep + file).split(sep).join('/'))) continue;
      docs.push({ root: notes, file, source: 'vault/' + file });
    }
  }
  const priority = (path: string) => Number(Boolean(focus && normalize(path).includes(normalize(focus)))) * 10 +
    Number(/README|requirements|docs|spec|requisitos/i.test(path));
  docs.sort((a, b) => priority(b.file) - priority(a.file));
  const rows = new Map<string, Requirement>();
  const sources: { path: string; digest: string }[] = [];
  if (docs.length > 100) limits.add('Document limit');
  const indexed = [];
  for (const doc of docs.slice(0, 100)) {
    const text = await bounded(doc.root, doc.file, 256000, limits);
    indexed.push({ source: doc.source, text, name: basename(doc.file).replace(/\.mdx?$/i, '') });
  }
  const linked = new Set<string>();
  if (focus) {
    for (const doc of indexed) {
      if (!normalize(doc.source + ' ' + doc.text).includes(normalize(focus))) continue;
      for (const match of doc.text.matchAll(/\[\[([^|#\]\n]+)/g)) {
        const name = normalize(basename(match[1]!).replace(/\.md$/i, ''));
        const targets = indexed.filter(item => normalize(item.name) === name);
        if (targets.length === 1) linked.add(targets[0]!.source);
        if (targets.length > 1) limits.add('Ambiguous note link');
      }
    }
  }
  for (const doc of indexed) {
    const claims = extract(doc.text, doc.source, linked.has(doc.source) ? undefined : focus);
    if (claims.length) sources.push({ path: doc.source, digest: fingerprint(doc.text) });
    for (const claim of claims) rows.set(claim.id, claim);
  }
  const claims = [...rows.values()].sort((a, b) => Number(b.intent === 'current') - Number(a.intent === 'current'));
  if (claims.length > 100) limits.add('Requirement limit');
  const selected = claims.slice(0, 100);
  const keys = selected.map(row => normalize(row.label ?? row.route ?? row.area)).filter(key => key.length >= 3);
  const rank = (file: string) => Number(graph.has(file)) + 5 * Number(keys.some(k => graph.get(file)?.includes(k))) + priority(file);
  const code = files.filter(f => sourceFile.test(f)).sort((a, b) => rank(b) - rank(a));
  const matches = new Map<string, { file: string; line: number; graph: boolean }[]>();
  if (code.length > 300) limits.add('Source file limit');
  let size = 0;
  const snapshot = createHash('sha256');
  for (const path of code.slice(0, 300)) {
    if (!selected.length) break;
    const text = await bounded(root, path, 512000, limits);
    size += text.length;
    if (size > 8000000) { limits.add('Source text limit'); break; }
    snapshot.update(JSON.stringify([path, fingerprint(text)]));
    const lines = text.split(/\r?\n/).map(line => normalize(line.slice(0, 2000)));
    for (const row of selected) {
      const hits = matches.get(row.id) ?? [];
      if (hits.length >= 4) continue;
      const key = normalize(row.label ?? row.route ?? row.area);
      if (key.length < 3) continue;
      const line = lines.findIndex(value => value.includes(key));
      if (line >= 0) {
        hits.push({ file: path, line: line + 1, graph: Boolean(graph.get(path)?.includes(key)) });
        matches.set(row.id, hits);
      }
    }
  }
  return { sources, codeDigest: snapshot.digest('hex'), graphFiles: graph.size, limits: [...limits],
    requirements: selected.map(row => ({ ...row, code: matches.get(row.id) ?? [] })) };
}
