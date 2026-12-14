import { createHash, randomUUID } from 'node:crypto';
import { readFile, realpath, rename, stat, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { adaptive } from './adaptive.js';
import { evaluate } from './evaluation.js';
import { mapProject, publicPath } from './mapper.js';
import { within } from './project.js';
import { compare, proposals, reached, renderCandidate, rule, type Repair } from './repairs.js';
import { markdown, type Report } from './results.js';
import { createDirectory, save } from './storage.js';

type Limits = { iterations: number; timeoutMs: number; target: number; workers: number };
type Attempt = ReturnType<typeof compare> & { run: string; repair: Repair; accepted: boolean };
type State = {
  id: string; root: string; limits: Limits; elapsedMs: number; status: string;
  baseline: string; best: string; verification?: string; attempts: Attempt[];
  sourceHash: string; page?: string; proposed: Repair[]; applied: boolean;
};

function hash(content: string) {
  return createHash('sha256').update(content).digest('hex');
}

function inRange(n: number, max: number) {
  return Number.isSafeInteger(n) && n > 0 && n <= max;
}

function validate(limits: Limits) {
  if (!inRange(limits.iterations, 10) || !inRange(limits.timeoutMs, 1800000) ||
      !inRange(limits.workers, 3) || !Number.isFinite(limits.target) || limits.target <= 0 || limits.target > 10) {
    throw new Error('Expected 1–10 iterations, 1–1800000 ms, 1–3 workers and a target in (0, 10]');
  }
}

const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/;

async function runFile(id: string, name: string) {
  if (!uuid.test(id)) throw new Error('Invalid run ID');
  return within(process.cwd(), join('.ultra-qa', 'runs', id, name));
}

async function readReport(id: string): Promise<Report> {
  const report = JSON.parse(await readFile(await runFile(id, 'report.json'), 'utf8'));
  if (report.id !== id) throw new Error('Mismatched run');
  return report;
}

async function acquire(lock: string) {
  try {
    await writeFile(lock, String(process.pid), { flag: 'wx' });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
    const owner = Number(await readFile(lock, 'utf8'));
    if (!Number.isSafeInteger(owner) || owner <= 0) throw new Error('Invalid checkpoint lock');
    try {
      process.kill(owner, 0);
    } catch (probe) {
      if ((probe as NodeJS.ErrnoException).code !== 'ESRCH') throw probe;
      await unlink(lock);
      await writeFile(lock, String(process.pid), { flag: 'wx' });
      return;
    }
    throw new Error('Another process owns this checkpoint');
  }
}

async function audit(root: string, limits: Limits, remaining: number, candidate?: { file: string; html: string }) {
  const id = randomUUID();
  const directory = await createDirectory(process.cwd(), id);
  const checkpoint = (r: Report) => save(directory, 'report.json', JSON.stringify(r, null, 2));
  const report = await adaptive(root, id, 'ultra', limits.workers, undefined, checkpoint,
    { directory, mode: 'local', candidate, timeoutMs: Math.max(1, Math.floor(remaining)) });
  const complete = report.tested === report.total && !report.expired &&
    !report.visual?.limitation && !report.stages.some(s => s.limitation);
  report.evaluation = evaluate(report.stages, true, complete);
  await checkpoint(report);
  await save(directory, 'report.md', markdown(report));
  return report;
}

function summary(state: State, before: Report, after: Report) {
  const lines = ['# Improvement · ' + state.status, '', 'Run ' + state.id,
    '', 'Target ' + state.limits.target + '/10 · ' + state.attempts.length + '/' + state.limits.iterations +
      ' attempts · ' + state.elapsedMs + '/' + state.limits.timeoutMs + ' ms',
    '', 'Original updated · ' + state.applied, '', '## Comparison', '',
    '| Criterion | Baseline | Final measured |', '|---|---|---|'];
  for (const item of before.evaluation?.criteria ?? []) {
    const next = after.evaluation?.criteria.find(row => row.key === item.key);
    lines.push('| ' + item.key + ' | ' + (item.score ?? 'unrated') + ' | ' + (next?.score ?? 'unrated') + ' |');
  }
  for (const [label, report] of [['Baseline', before], ['Final measured', after]] as const) {
    lines.push('', '### [' + label + '](../' + report.id + '/report.md)', '');
    for (const frame of report.visual?.frames ?? []) {
      lines.push('![' + frame.width + 'px · ' + frame.flow + '](../' + report.id + '/' + frame.file + ')');
    }
  }
  lines.push('', '## Attempts', '');
  for (const step of state.attempts) {
    lines.push('- [' + step.repair.kind + '](../' + step.run + '/report.md) · ' +
      (step.accepted ? 'accepted' : 'rejected') + ' · fixed ' + step.fixed.length + ' · regressions ' + step.regressions.length);
    for (const id of step.regressions) lines.push('  - ' + id);
  }
  if (state.proposed.length) {
    lines.push('', '## Remaining proposals', '', ...state.proposed.map(p => '- ' + p.page + ' · ' + p.kind + ' · ' + p.width + 'px'));
  }
  if (state.applied || state.status === 'PREVIEW_READY') lines.push('', '[Verified CSS](candidate.css)');
  if (state.applied) lines.push('', '[Original file](original.html.bak)');
  return lines.join('\n') + '\n';
}

async function publish(root: string, directory: string, page: string, original: string, html: string) {
  const file = await within(root, page);
  const temporary = file + '.ultra-' + randomUUID();
  await save(directory, 'original.html.bak', original);
  await writeFile(temporary, html, { flag: 'wx', mode: (await stat(file)).mode });
  try {
    if (await within(root, page) !== file || await readFile(file, 'utf8') !== original) {
      throw new Error('Source changed during verification');
    }
    await rename(temporary, file);
  } catch (error) {
    await unlink(temporary);
    throw error;
  }
}

export async function improve(project: string, limits: Limits, action: 'plan' | 'preview' | 'apply', resume?: string) {
  const root = await realpath(project);
  const start = performance.now();
  let state: State;
  if (resume) {
    state = JSON.parse(await readFile(await runFile(resume, 'loop.json'), 'utf8'));
    if (state.id !== resume || state.root !== root || state.applied ||
        !['AWAITING_APPROVAL', 'RUNNING', 'PREVIEW_READY'].includes(state.status) ||
        !Number.isSafeInteger(state.elapsedMs) || state.elapsedMs < 0) throw new Error('Checkpoint cannot resume for this project');
    limits = state.limits;
  } else {
    state = { root, limits, id: randomUUID(), status: 'RUNNING', elapsedMs: 0, sourceHash: '',
      baseline: '', best: '', attempts: [], proposed: [], applied: false };
  }
  validate(limits);
  const elapsed = state.elapsedMs;
  const remaining = () => limits.timeoutMs - elapsed - Math.ceil(performance.now() - start);
  const directory = resume ? await within(process.cwd(), join('.ultra-qa', 'runs', resume))
    : await createDirectory(process.cwd(), state.id);
  const lock = join(directory, 'active.lock');
  await acquire(lock);
  try {
    if (resume) {
      const latest = JSON.parse(await readFile(await runFile(resume, 'loop.json'), 'utf8'));
      if (JSON.stringify(latest) !== JSON.stringify(state)) throw new Error('Checkpoint changed. Retry resume.');
    }
    const before = resume ? await readReport(state.baseline) : await audit(root, limits, remaining());
    if (!resume) {
      state.baseline = state.best = before.id;
      state.proposed = proposals(before);
      state.page = state.proposed[0]?.page;
    }
    let best = state.best === before.id ? before : await readReport(state.best);
    async function checkpoint(status: string) {
      state.status = status;
      state.elapsedMs = elapsed + Math.ceil(performance.now() - start);
      await save(directory, 'loop.json', JSON.stringify(state, null, 2));
      await save(directory, 'comparison.md', summary(state, before, best));
    }
    async function finish(status: string) {
      await checkpoint(status);
      console.log(JSON.stringify(state));
      if (['TARGET_REACHED', 'PREVIEW_READY', 'AWAITING_APPROVAL'].includes(status)) return 0;
      return best.status === 'FAILED' ? 1 : 2;
    }
    if (remaining() <= 0 || best.expired) return finish('BUDGET_EXHAUSTED');
    if (before.evaluation?.overall == null) return finish('BLOCKED');
    if (!state.page) {
      if (!reached(before, limits.target)) return finish('NO_SAFE_REPAIR');
      best = await audit(root, limits, remaining());
      state.verification = best.id;
      if (remaining() <= 0 || best.expired) return finish('BUDGET_EXHAUSTED');
      return finish(reached(best, limits.target) && !compare(before, best).regressions.length ? 'TARGET_REACHED' : 'UNCONFIRMED');
    }
    const page = state.page;
    if (!publicPath(page) || !/\.html?$/i.test(page) || !(await mapProject(root)).pages.some(p => p.path === page)) {
      throw new Error('Invalid target page');
    }
    const file = await within(root, page);
    const buffer = await readFile(file);
    const original = buffer.toString('utf8');
    if (!buffer.equals(Buffer.from(original))) throw new Error('Only UTF-8 HTML is supported');
    if (resume && state.sourceHash !== hash(original)) throw new Error('Source changed since checkpoint. Start a fresh audit.');
    state.sourceHash = hash(original);
    if (action === 'plan') return finish('AWAITING_APPROVAL');
    const accepted = state.attempts.filter(a => a.accepted).map(a => a.repair);
    if (state.attempts.length > limits.iterations || accepted.some(p => p.page !== page)) {
      throw new Error('Invalid checkpoint attempts');
    }
    await checkpoint('RUNNING');
    while (!reached(best, limits.target)) {
      if (remaining() <= 0 || state.attempts.length >= limits.iterations) return finish('BUDGET_EXHAUSTED');
      const repair = proposals(best).find(p => p.page === page &&
        !state.attempts.some(step => rule(step.repair) === rule(p)));
      if (!repair) return finish('STAGNATED');
      const html = renderCandidate(original, [...accepted, repair]);
      const candidate = await audit(root, limits, remaining(), { file, html });
      const delta = compare(best, candidate);
      const keep = !delta.incomplete && !delta.regressions.length && delta.fixed.length > 0;
      state.attempts.push({ run: candidate.id, repair, accepted: keep, ...delta });
      if (keep) {
        accepted.push(repair);
        best = candidate;
        state.best = best.id;
        state.proposed = proposals(best);
      }
      await checkpoint('RUNNING');
      if (remaining() <= 0 || candidate.expired) return finish('BUDGET_EXHAUSTED');
      if (delta.regressions.length) return finish('REGRESSION');
      if (delta.incomplete) return finish('BLOCKED');
    }
    if (!accepted.length || remaining() <= 0) return finish('BUDGET_EXHAUSTED');
    const html = renderCandidate(original, accepted);
    const verification = await audit(root, limits, remaining(), { file, html });
    state.verification = verification.id;
    if (remaining() <= 0 || verification.expired) return finish('BUDGET_EXHAUSTED');
    if (!reached(verification, limits.target) || compare(best, verification).regressions.length ||
        compare(before, verification).regressions.length) return finish('UNCONFIRMED');
    best = verification;
    await save(directory, 'candidate.css', accepted.map(rule).join('\n'));
    if (action === 'preview') return finish('PREVIEW_READY');
    if (remaining() <= 0) return finish('BUDGET_EXHAUSTED');
    await publish(root, directory, page, original, html);
    state.applied = true;
    return finish('TARGET_REACHED');
  } finally {
    await unlink(lock);
  }
}
