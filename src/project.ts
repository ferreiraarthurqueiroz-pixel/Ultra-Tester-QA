import { lstat, readFile, realpath, stat } from 'node:fs/promises';
import { isAbsolute, join, relative, sep } from 'node:path';

export const rounds = ['functional', 'edge', 'verification'] as const;
export type Round = typeof rounds[number];
const testFile = /\.(spec|test)\.[cm]?[jt]sx?$/;
export const flowId = /^[a-z][a-z0-9-]{0,63}$/;

export function asRecord(value: unknown): Record<string, unknown> {
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  throw new Error('Expected a JSON object');
}

export async function within(root: string, path: string): Promise<string> {
  const candidate = join(root, path);
  const parts = relative(root, candidate).split(sep);
  if (isAbsolute(path) || parts.includes('..')) throw new Error('Path must stay inside the project');
  let cursor = root;
  for (const part of parts) {
    if (!part) continue;
    cursor = join(cursor, part);
    if ((await lstat(cursor)).isSymbolicLink()) throw new Error('Project paths cannot contain links');
  }
  return cursor;
}

export async function jsonFile(root: string, path: string): Promise<Record<string, unknown> | undefined> {
  let file: string;
  try {
    file = await within(root, path);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return;
    throw error;
  }
  const info = await stat(file);
  if (!info.isFile() || info.size > 1024 * 1024) throw new Error('Invalid JSON file size or type');
  try {
    return asRecord(JSON.parse(await readFile(file, 'utf8')));
  } catch {
    throw new Error('Invalid JSON object in ' + path);
  }
}

export async function inspect(project: string) {
  const root = await realpath(project);
  if (!(await stat(root)).isDirectory()) throw new Error('Project must be a directory');
  const manifest = await jsonFile(root, 'package.json');
  const config = await jsonFile(root, 'ultra-qa.config.json');
  const suites: Partial<Record<Round, string>> = {};
  let flows: string[] = [];
  const criteriaByFlow: Record<string, string> = Object.create(null);
  let timeoutMs = 300_000;
  if (config) {
    if (config.version !== 1 || config.platform !== 'chromium-desktop') {
      throw new Error('Expected version 1 and platform chromium-desktop');
    }
    if (!Array.isArray(config.flows) || !config.flows.length ||
        !config.flows.every(id => typeof id === 'string' && flowId.test(id)) ||
        new Set(config.flows).size !== config.flows.length) {
      throw new Error('Expected unique lowercase flow IDs');
    }
    flows = config.flows;
    if (config.criteriaByFlow !== undefined) {
      const known = new Set(flows);
      for (const [flow, criterion] of Object.entries(asRecord(config.criteriaByFlow))) {
        if (!known.has(flow) || typeof criterion !== 'string' || !flowId.test(criterion)) {
          throw new Error('Expected a declared flow and lowercase criterion ID in criteriaByFlow');
        }
        criteriaByFlow[flow] = criterion;
      }
    }
    if (config.timeoutMs !== undefined) {
      if (typeof config.timeoutMs !== 'number' || !Number.isSafeInteger(config.timeoutMs) ||
          config.timeoutMs < 1 || config.timeoutMs > 3_600_000) {
        throw new Error('timeoutMs must be an integer from 1 to 3600000');
      }
      timeoutMs = config.timeoutMs;
    }
    const configuredSuites = asRecord(config.suites);
    for (const round of rounds) {
      const path = configuredSuites[round];
      if (path === undefined) continue;
      if (typeof path !== 'string' || !testFile.test(path) ||
          path.split(/[\\/]/).some(part => part.startsWith('.') || part === 'node_modules')) {
        throw new Error('Expected a project-relative Playwright test file for ' + round);
      }
      const file = await within(root, path);
      if (!(await stat(file)).isFile()) throw new Error('Expected a test file for ' + round);
      if (Object.values(suites).some(suite => suite.toLowerCase() === file.toLowerCase())) {
        throw new Error('Each round requires a different suite file');
      }
      suites[round] = file;
    }
  }
  return {
    root, suites, timeoutMs, flows, criteriaByFlow, configured: Boolean(config),
    platform: config ? 'chromium-desktop' : null,
    manifest: manifest ? { kind: 'npm', scripts: Object.keys(asRecord(manifest.scripts ?? {})) } : null,
  };
}
