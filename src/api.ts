import { randomUUID } from 'node:crypto';
import { get } from 'node:http';
import { parseArgs } from 'node:util';
import { localTarget } from './runtime.js';
import { createDirectory, save } from './storage.js';

const types = ['string', 'number', 'boolean', 'object', 'array', 'null'];
type Field = { path: string; type: string };
type Observation = {
  status: 'PASSED' | 'FAILED' | 'BLOCKED';
  reason: string;
  httpStatus?: number;
  missing?: number[];
  wrongType?: number[];
};
export type ApiReport = Observation & {
  kind: 'api'; id: string; durationMs: number; fieldCount: number;
};

function target(input: string) {
  const match = /^(http:\/\/(?:127\.0\.0\.1|localhost|\[::1\]):\d{1,5})(\/[A-Za-z0-9_/-]*)?$/.exec(input);
  if (!match) throw new Error();
  const url = localTarget(match[1]!);
  const path = match[2] ?? '/';
  if (/\/(?:logout|signout|delete|remove|unsubscribe|reset|destroy|callback|admin)(?:\/|$)/i.test(path)) throw new Error();
  url.pathname = path;
  if (url.hostname === 'localhost') url.hostname = '127.0.0.1';
  return url;
}

function contract(args: string[]) {
  const { values } = parseArgs({ args, options: {
    url: { type: 'string', multiple: true }, require: { type: 'string', multiple: true },
  } });
  if (values.url?.length !== 1 || !values.require?.length || values.require.length > 64) throw new Error();
  const seen = new Set<string>();
  const fields = values.require.map(spec => {
    const [path, type, ...extra] = spec.split(':');
    if (!path || path.length > 160 || !/^[\w-]+(?:\.[\w-]+)*$/.test(path) ||
        !type || !types.includes(type) || extra.length || seen.has(path)) throw new Error();
    seen.add(path);
    return { path, type };
  });
  return { url: target(values.url[0]!), fields };
}

function check(body: unknown, fields: Field[]): Observation {
  const missing: number[] = [];
  const wrongType: number[] = [];
  fields.forEach(({ path, type }, index) => {
    let value = body;
    for (const key of path.split('.')) {
      if (!value || typeof value !== 'object' || !Object.hasOwn(value, key) ||
          (Array.isArray(value) && !/^(0|[1-9]\d*)$/.test(key))) {
        missing.push(index + 1);
        return;
      }
      value = (value as Record<string, unknown>)[key];
    }
    const actual = value === null ? 'null' : Array.isArray(value) ? 'array' : typeof value;
    if (actual !== type) wrongType.push(index + 1);
  });
  const failed = missing.length || wrongType.length;
  return { status: failed ? 'FAILED' : 'PASSED', reason: failed ? 'shape mismatch' : 'contract matched', missing, wrongType };
}

function observe(url: URL, fields: Field[]): Promise<Observation> {
  return new Promise(resolve => {
    const request = get(url, { agent: false, headers: { accept: 'application/json' } });
    const timer = setTimeout(() => {
      resolve({ status: 'BLOCKED', reason: 'timeout' });
      request.destroy();
    }, 5000);
    request.once('close', () => clearTimeout(timer));
    request.on('error', () => resolve({ status: 'BLOCKED', reason: 'transport error' }));
    request.on('response', async response => {
      const httpStatus = response.statusCode!;
      const finish = (result: Observation) => resolve({ ...result, httpStatus });
      try {
        if (httpStatus >= 300 && httpStatus < 400 || [401, 403, 407, 408, 429, 503].includes(httpStatus)) {
          return finish({ status: 'BLOCKED', reason: 'redirect or unavailable access' });
        }
        if (httpStatus !== 200) return finish({ status: 'FAILED', reason: 'expected HTTP 200' });
        if (!/^application\/(?:[\w.-]+\+)?json\s*(?:;|$)/i.test(response.headers['content-type'] ?? '')) {
          return finish({ status: 'FAILED', reason: 'expected JSON content type' });
        }
        if (response.headers['content-encoding'] && response.headers['content-encoding'] !== 'identity') {
          return finish({ status: 'BLOCKED', reason: 'unsupported encoding' });
        }
        const chunks: Buffer[] = [];
        let size = 0;
        for await (const chunk of response) {
          size += chunk.length;
          if (size > 1024 * 1024) return finish({ status: 'BLOCKED', reason: 'size limit' });
          chunks.push(chunk);
        }
        try {
          const json = new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks));
          finish(check(JSON.parse(json), fields));
        } catch {
          finish({ status: 'FAILED', reason: 'invalid JSON' });
        }
      } catch {
        finish({ status: 'BLOCKED', reason: 'incomplete response' });
      } finally {
        response.destroy();
      }
    });
  });
}

export function apiMarkdown(report: ApiReport) {
  return ['# GET contract ' + report.id, '', report.status + ' — ' + report.reason,
    'HTTP ' + (report.httpStatus ?? 'unavailable'), 'Required fields: ' + report.fieldCount,
    'Missing positions: ' + (report.missing?.join(', ') || '—'),
    'Wrong type positions: ' + (report.wrongType?.join(', ') || '—'),
    'Duration: ' + report.durationMs + ' ms'].join('\n\n');
}

export async function runApi(args: string[]) {
  let input;
  try { input = contract(args); }
  catch { throw new Error('Expected api --url http://127.0.0.1:PORT/path --require field:type [--require nested.field:type]'); }
  const id = randomUUID();
  const directory = await createDirectory(process.cwd(), id);
  const start = performance.now();
  const result = await observe(input.url, input.fields);
  const report: ApiReport = { kind: 'api', id, fieldCount: input.fields.length,
    durationMs: Math.round(performance.now() - start), ...result };
  await save(directory, 'report.json', JSON.stringify(report, null, 2));
  await save(directory, 'report.md', apiMarkdown(report));
  console.log(JSON.stringify(report));
  return result.status === 'PASSED' ? 0 : result.status === 'FAILED' ? 1 : 2;
}
