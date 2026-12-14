import { providerName, type Provider } from './provider.js';
import { requestJson, ProviderError } from './agent-session.js';
import type { Inventory } from './mapper.js';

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

async function consult(jobs: Job[], provider: Provider): Promise<Agent> {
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
    const result = await requestJson(provider, prompt, schema, 90000);
    const selected = validateSelection(result.selected, jobs);
    agent.scenarios = validateScenarios(result.scenarios, jobs);
    agent.selected = selected;
  } catch (error) {
    agent.blocker = error instanceof ProviderError ? error.message : providerName(provider) + ' plan validation failed';
  }
  return agent;
}

export function delegate(map: Inventory, workers: number, provider: Provider) {
  return Promise.all(assignments(map, workers).map(jobs => consult(jobs, provider)));
}
