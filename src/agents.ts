import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import type { Inventory } from './mapper.js';
import { stopTree } from './execute.js';

type Check = 'title' | 'heading-visible' | 'anchor-visible' | 'range-keyboard' | 'addon-total' | 'control-labels';
type Job = { flow: string; options: Check[]; risk: number; counts: Record<string, number> };
type Selection = { flow: string; check: Check };
export type Scenario = { flow: string; boxes: number[]; select: number };
export type Agent = { specialist: string; assigned: string[]; selected: Selection[]; scenarios?: Scenario[]; blocker?: string };

export function assignments(map: Inventory, workers: number) {
  const jobs: Job[] = [];
  for (const { tasks, features, signals } of map.pages) {
    for (const task of tasks) {
      const options: Check[] = [];
      if (task.role === 'render') {
        options.push('title');
        if (signals.headings) options.push('heading-visible');
      }
      if (task.role === 'navigation' && signals.anchors) options.push('anchor-visible');
      if (task.role === 'controls') {
        if (signals.checkboxes && signals.liveRegions) options.push('addon-total');
        if (signals.ranges) options.push('range-keyboard');
        options.push('control-labels');
      }
      if (options.length) jobs.push({ flow: task.id, options, risk: task.risk, counts: { ...features, ...signals } });
    }
  }
  const groups = Array.from({ length: Math.min(workers, jobs.length) }, (): Job[] => []);
  jobs.sort((a, b) => b.risk - a.risk).forEach((job, index) => groups[index % groups.length]!.push(job));
  return groups;
}

export function validateSelection(value: unknown, jobs: Job[]): Selection[] {
  if (!Array.isArray(value) || value.length > jobs.length * 2) throw new Error('Invalid selection');
  const selected: Selection[] = [];
  for (const item of value) {
    const job = jobs.find(job => job.flow === item?.flow);
    if (!job || !job.options.includes(item.check) ||
        selected.some(s => s.flow === job.flow && s.check === item.check)) throw new Error('Unassigned or duplicate check');
    selected.push({ flow: job.flow, check: item.check });
  }
  for (const job of jobs) {
    const count = selected.filter(s => s.flow === job.flow).length;
    if (count < 1 || count > 2) throw new Error('Incomplete plan');
  }
  return selected;
}

export function validateScenarios(input: unknown, jobs: Job[]): Scenario[] {
  const eligible = jobs.filter(job => job.options.includes('addon-total') && job.counts.checkboxes! >= 2);
  if (!Array.isArray(input) || input.length > eligible.length * 2) throw new Error('Invalid scenarios');
  const scenarios: Scenario[] = [];
  for (const item of input) {
    const job = eligible.find(job => job.flow === item?.flow);
    if (!job || !Array.isArray(item.boxes) || item.boxes.length < 2 || item.boxes.length > 5 ||
        new Set(item.boxes).size !== item.boxes.length ||
        !item.boxes.every((index: number) => Number.isInteger(index) && index >= 0 && index < Math.min(10, job.counts.checkboxes!)) ||
        !Number.isInteger(item.select) || item.select < -1 || item.select >= (job.counts.selects ?? 0)) {
      throw new Error('Invalid interaction sequence');
    }
    const previous = scenarios.filter(s => s.flow === job.flow);
    if (previous.length >= 2 || previous.some(s => s.select === item.select && s.boxes.join() === item.boxes.join())) {
      throw new Error('Duplicate or excessive scenarios');
    }
    scenarios.push({ flow: job.flow, boxes: item.boxes, select: item.select });
  }
  if (eligible.some(job => !scenarios.some(s => s.flow === job.flow))) throw new Error('Missing scenario');
  return scenarios;
}

const schema = {
  type: 'object', additionalProperties: false, required: ['selected', 'scenarios'],
  properties: { selected: { type: 'array', items: {
    type: 'object', additionalProperties: false, required: ['flow', 'check'],
    properties: { flow: { type: 'string' }, check: { type: 'string' } },
  } }, scenarios: { type: 'array', items: {
    type: 'object', additionalProperties: false, required: ['flow', 'boxes', 'select'],
    properties: { flow: { type: 'string' }, boxes: { type: 'array', items: { type: 'integer' } }, select: { type: 'integer' } },
  } } },
};

async function consult(jobs: Job[]): Promise<Agent> {
  const roles = new Set(jobs.map(job => job.flow.split('-').at(-1)));
  const specialist = [...roles].join('+');
  const agent: Agent = { specialist, assigned: jobs.map(job => job.flow), selected: [] };
  try {
    const prompt = [
      'Act as a ' + specialist + ' QA specialist. No tools, files or commands. Return JSON only.',
      'For every flow choose one or two distinct checks from its own options based on counts and risk.',
      'Favor addon-total for dynamic pricing candidates, range-keyboard for sliders and anchor-visible for internal navigation.',
      'Choose both complementary checks when appropriate. Never claim execution.',
      'For every flow offering addon-total with at least two checkboxes, design 1 or 2 distinct pricing scenarios. Otherwise return scenarios: [].',
      'Use boxes as an ordered sequence of 2 to 5 distinct zero-based checkbox indices below min(10, checkboxes).',
      'select=-1 leaves defaults, or use a zero-based select index below selects to switch its option before combining boxes. Prefer one default and one changed configuration.',
      JSON.stringify(jobs),
    ].join('\n');
    const result = await requestJson(prompt, schema, 90000);
    const selected = validateSelection(result.selected, jobs);
    agent.scenarios = validateScenarios(result.scenarios, jobs);
    agent.selected = selected;
  } catch (error) {
    agent.blocker = error instanceof CodexError ? error.message : 'Codex invocation or plan validation failed';
  }
  return agent;
}

class CodexError extends Error {}

export async function requestJson(prompt: string, format: object, timeout: number, images: string[] = []): Promise<Record<string, unknown>> {
  const cwd = await mkdtemp(join(tmpdir(), 'ultra-agent-'));
  let blocker: string | undefined;
  try {
    await writeFile(join(cwd, 'schema.json'), JSON.stringify(format));
    const child = spawn('codex', ['exec', '--ignore-user-config', '--ephemeral', '--skip-git-repo-check',
      ...images.flatMap(file => ['--image', file]),
      '--sandbox', 'read-only', '--output-schema', 'schema.json', '--output-last-message', 'plan.json', '-'],
    { cwd, stdio: ['pipe', 'ignore', 'ignore'], windowsHide: true, detached: process.platform !== 'win32' });
    const timer = setTimeout(() => {
      blocker = 'Codex session timeout';
      stopTree(child);
    }, timeout);
    const code = await new Promise<number | null>((resolve, reject) => {
      child.once('error', reject);
      child.once('close', resolve);
      child.stdin.once('error', () => {
        blocker = 'Codex prompt delivery failed';
        stopTree(child);
      });
      child.stdin.end(prompt);
    }).finally(() => clearTimeout(timer));
    if (code !== 0 || blocker) throw new CodexError(blocker ?? 'Codex exited with code ' + code);
    return JSON.parse(await readFile(join(cwd, 'plan.json'), 'utf8'));
  } finally {
    await rm(cwd, { recursive: true, force: true });
  }
}

export function delegate(map: Inventory, workers: number) {
  return Promise.all(assignments(map, workers).map(consult));
}
