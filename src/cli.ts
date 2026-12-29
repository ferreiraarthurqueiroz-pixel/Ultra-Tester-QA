#!/usr/bin/env node
import { createDirectory, save } from './storage.js';
import { randomUUID } from 'node:crypto';
import { readFile, realpath } from 'node:fs/promises';
import { join, relative } from 'node:path';
import { parseArgs } from 'node:util';
import { doctor, execute, version } from './execute.js';
import { inspect, rounds, within } from './project.js';
import { markdown, summarize, type Report, type Stage } from './results.js';
import { adaptive, type Live } from './adaptive.js';
import { discover, localTarget } from './runtime.js';
import { chromium } from '@playwright/test';
import type { Inventory } from './mapper.js';
import { mapProject, plan } from './mapper.js';
import { evaluate, independentReview } from './evaluation.js';
import { reviewImages, type VisualMode } from './visual.js';
import { improve } from './improve.js';
import { isProvider, type Provider } from './provider.js';
import { probeProvider } from './agent-session.js';
import { runApi, apiMarkdown, type ApiReport } from './api.js';
import { audit } from './audit.js';

async function run(project: Awaited<ReturnType<typeof inspect>> | undefined, mode: string, automatic: boolean, cap: number, provider: Provider | undefined, visual?: VisualMode, live?: Live) {
  const id = randomUUID();
  const start = performance.now();
  const directory = await createDirectory(automatic ? process.cwd() : project!.root, id);
  const checkpoint = (data: Report) => save(directory, 'report.json', JSON.stringify(data, null, 2));
  const report = automatic ? await adaptive(project?.root ?? process.cwd(), id, mode, cap, provider, checkpoint, visual && { directory, mode: visual }, live)
    : await configured(project!, id, mode, checkpoint);
  const complete = report.tested === report.total && !report.expired && !report.stages.some(stage => stage.limitation);
  report.evaluation = evaluate(report.stages, automatic, complete, project?.criteriaByFlow);
  if (report.visual) {
    report.visual.frames.sort((a, b) => a.flow.localeCompare(b.flow) || b.width - a.width);
    await checkpoint(report);
    await reviewImages(report, directory, Math.min(90000, 300000 - report.durationMs));
    report.durationMs = Math.round(performance.now() - start);
    if (report.visual.limitation && report.status === 'PASSED') {
      report.status = 'PARTIALLY_TESTED';
      report.evaluation.overall = null;
    }
  }
  if (provider && mode === 'ultra') {
    await checkpoint(report);
    report.review = await independentReview(report, Math.min(90000, 300000 - report.durationMs));
    report.durationMs = Math.round(performance.now() - start);
    if (report.review.verdict !== 'SUPPORTED' && report.status === 'PASSED') {
      report.status = 'PARTIALLY_TESTED';
      report.evaluation.overall = null;
    }
  }
  await checkpoint(report);
  await save(directory, 'report.md', markdown(report));
  console.log(JSON.stringify(report));
  return report.status === 'PASSED' ? 0 : report.status === 'FAILED' ? 1 : 2;
}

async function configured(project: Awaited<ReturnType<typeof inspect>>, id: string, mode: string,
  checkpoint: (report: Report) => Promise<void>) {
  const { root, suites, flows, timeoutMs } = project;
  const stages: Stage[] = rounds.slice(0, mode === 'standard' ? 1 : 3).map(round => ({
    round, suite: suites[round] ? relative(root, suites[round]).replaceAll('\\', '/') : null,
    evidence: [], limitation: 'Pending',
  }));
  const start = performance.now();
  const deadline = start + timeoutMs;
  const probe = await doctor(Math.min(timeoutMs, 10_000));
  let expired = performance.now() >= deadline;
  function snapshot(): Report {
    return { id, mode, platform: 'chromium-desktop',
      environment: [process.platform, process.arch, process.version, 'Playwright ' + version,
        'Chromium ' + (probe.browserVersion ?? 'unavailable')].join(' · '),
      stages, durationMs: Math.round(performance.now() - start), ...summarize(stages, flows, expired) };
  }
  for (const stage of stages) {
    const file = suites[stage.round];
    delete stage.limitation;
    if (!file) stage.limitation = 'Suite not configured';
    else if (!probe.executable) stage.limitation = probe.hint;
    else if (!expired) {
      try { expired = await execute(stage, file, flows, deadline); }
      catch { stage.limitation = 'Runner startup or temporary storage failed'; }
    }
    if (expired) stage.limitation = 'Time budget exhausted';
    await checkpoint(snapshot());
  }
  return snapshot();
}

import { repair, repairProvider } from './repair-cycle.js';
import { readTarget, runJourney } from './journey.js';

async function main() {
  const [command, ...args] = process.argv.slice(2);
  if (command === 'api') return runApi(args);
  if (command === 'journey' || command === 'repair') {
    const { values } = parseArgs({ args, options: {
      project: { type: 'string' }, provider: { type: 'string' },
      approve: { type: 'string' }, apply: { type: 'boolean' },
    } });
    if (!values.project) throw new Error('Specify --project DIR');
    if (command === 'repair') {
      if (values.apply && !values.approve) throw new Error('Apply requires --approve RUN_ID');
      return repair(values.project, repairProvider(values.provider), values.approve, values.apply);
    }
    if (values.provider || values.approve || values.apply) throw new Error('Journey only requires --project');
    const target = await readTarget(values.project);
    const steps = await runJourney(target.files, target.spec);
    console.log(JSON.stringify({ steps }));
    return steps.some(step => step.status === 'blocked') ? 2 : steps.some(step => step.status === 'failed') ? 1 : 0;
  }
  if (!command || command === '--help') {
    console.log('ultra-qa api --url http://127.0.0.1:PORT/path --require field:type [--require nested.field:type]');
    console.log('ultra-qa journey --project DIR | repair --project DIR --provider codex|claude [--approve RUN_ID [--apply]]');
    console.log('ultra-qa audit --project DIR [--vault DIR] [--focus TERM] [--url URL] [--run PRIOR_UUID] [--approve-gap AREA_ID]');
    console.log('ultra-qa scan|test --url http://127.0.0.1:PORT/ [--max-pages 5] [--mode standard|ultra]');
    console.log('ultra-qa improve --project DIR [--preview|--apply] [--iterations 3] [--timeout-ms 300000] [--target 9] | resume --run UUID --project DIR --preview|--apply');
    console.log('ultra-qa doctor [--agents codex|claude] | scan [--project DIR] | test [--auto] [--visual local|codex|claude] [--agents codex|claude] [--workers 1-3] [--project DIR] [--mode standard|ultra] | report --run UUID [--project DIR] [--format markdown|json]');
    return 0;
  }
  const { values } = parseArgs({ args, options: {
    project: { type: 'string' }, mode: { type: 'string' }, visual: { type: 'string' },
    url: { type: 'string' }, 'max-pages': { type: 'string' },
    vault: { type: 'string' }, focus: { type: 'string' }, 'approve-gap': { type: 'string' },
    run: { type: 'string' }, format: { type: 'string' },
    auto: { type: 'boolean' }, workers: { type: 'string' }, agents: { type: 'string' },
    preview: { type: 'boolean' }, apply: { type: 'boolean' }, iterations: { type: 'string' },
    'timeout-ms': { type: 'string' }, target: { type: 'string' },
  } });
  if (values.agents !== undefined && !['doctor', 'test'].includes(command)) throw new Error('--agents requires doctor or test');
  if (values.visual !== undefined && command !== 'test') throw new Error('--visual requires test');
  const project = values.project ?? '.';
  if (command === 'audit') {
    const maxPages = Number(values['max-pages'] ?? 5);
    if (!values.project || !Number.isInteger(maxPages) || maxPages < 1 || maxPages > 20 ||
        values.apply || values.preview || (values['approve-gap'] !== undefined && !values.run)) {
      throw new Error('Use audit --project DIR. Approval requires a prior --run and --approve-gap ID.');
    }
    return audit({ project: await realpath(project), vault: values.vault && await realpath(values.vault),
      focus: values.focus, url: values.url, maxPages }, values.run, values['approve-gap']);
  }
  if (values.vault || values.focus || values['approve-gap']) throw new Error('Knowledge options require audit');
  if (values.url !== undefined && (values.project !== undefined || !['scan', 'test'].includes(command))) {
    throw new Error('Use --url alone as the target of scan or test');
  }
  const maxPages = Number(values['max-pages'] ?? 5);
  if ((!values.url && values['max-pages'] !== undefined) || !Number.isInteger(maxPages) || maxPages < 1 || maxPages > 20) {
    throw new Error('Expected --url with a page limit from 1 to 20');
  }
  const live = values.url !== undefined ? { target: localTarget(values.url), maxPages } : undefined;
  if (command === 'improve' || command === 'resume') {
    if (!values.project || (values.preview && values.apply) || values.mode || values.visual || values.agents ||
        (command === 'improve' && values.run !== undefined) ||
        (command === 'resume' && (!values.run || !(values.apply || values.preview) ||
          values.iterations || values['timeout-ms'] || values.workers || values.target))) {
      throw new Error('Specify --project and one action. Resume requires --run and reuses the saved limits.');
    }
    return improve(project, { iterations: Number(values.iterations ?? 3), target: Number(values.target ?? 9),
      workers: Number(values.workers ?? 2), timeoutMs: Number(values['timeout-ms'] ?? 300000) },
      values.apply ? 'apply' : values.preview ? 'preview' : 'plan', values.run);
  }
  if (values.preview || values.apply || values.iterations || values['timeout-ms'] || values.target) {
    throw new Error('Improvement options require improve or resume');
  }
  if (command === 'doctor') {
    if (values.agents !== undefined && !isProvider(values.agents)) throw new Error('Expected --agents codex or claude');
    const probe = await doctor();
    if (values.agents) {
      const agent = await probeProvider(values.agents);
      console.log(JSON.stringify({ ...probe, agent }));
      return probe.executable && agent.ready ? 0 : 2;
    }
    console.log(JSON.stringify(probe));
    return probe.executable ? 0 : 2;
  }
  if (command === 'report') {
    const format = values.format ?? 'markdown';
    if (!values.run || !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(values.run) ||
        !['json', 'markdown'].includes(format)) throw new Error('Invalid run ID or format');
    const path = join('.ultra-qa', 'runs', values.run, 'report.json');
    const report: Report | ApiReport = JSON.parse(await readFile(await within(await realpath(project), path), 'utf8'));
    if (report.id !== values.run) throw new Error('Run ID mismatch');
    console.log(format === 'json' ? JSON.stringify(report, null, 2) : 'kind' in report ? apiMarkdown(report) : markdown(report));
    return 0;
  }
  const cap = Number(values.workers ?? 3);
  if (![1, 2, 3].includes(cap)) throw new Error('Expected 1 to 3 workers');
  if (command === 'scan') {
    if (live) {
      const map: Inventory = { project: live.target.origin, pages: [], limits: [] };
      const browser = await chromium.launch({ timeout: 10000 });
      try {
        await discover(browser, live.target, map, maxPages);
        console.log(JSON.stringify({ map, plan: plan(map, cap) }, null, 2));
        return map.pages.length && !map.limits.length ? 0 : 2;
      } finally {
        await browser.close();
      }
    }
    const metadata = await inspect(project);
    const map = await mapProject(metadata.root);
    console.log(JSON.stringify({ ...metadata, map, plan: plan(map, cap) }, null, 2));
    return 0;
  }
  const mode = values.mode ?? (values.visual ? 'ultra' : 'standard');
  if (command !== 'test' || !['standard', 'ultra'].includes(mode)) throw new Error('Invalid command or mode. See --help');
  const metadata = live ? undefined : await inspect(project);
  const automatic = Boolean(values.auto || !metadata?.configured);
  if (values.agents !== undefined && (!isProvider(values.agents) || !automatic)) {
    throw new Error('Use --agents codex or --agents claude with automatic discovery (--auto)');
  }
  if (values.visual !== undefined && (!automatic || (values.visual !== 'local' && !isProvider(values.visual)))) {
    throw new Error('Use --visual local, --visual claude or --visual codex with automatic discovery (--auto)');
  }
  return run(metadata, mode, automatic, cap, values.agents, values.visual, live);
}

main().then(code => { process.exitCode = code; }).catch(error => {
  console.error(error instanceof SyntaxError ? 'Invalid report data' : error.message);
  process.exitCode = 2;
});
