import { providerName, type Provider } from './provider.js';
import { asRecord, type Round } from './project.js';

export type Evidence = {
  price?: { before?: number; initial: number; expected: number; actual: number | null; restored: number | null };
  id: string;
  flow: string;
  test: string;
  status: 'PASSED' | 'FAILED' | 'SKIPPED' | 'BLOCKED';
  durationMs: number;
  line: number;
};

export type Stage = {
  round: Round;
  suite: string | null;
  evidence: Evidence[];
  limitation?: string;
};

function list(value: unknown): unknown[] {
  if (!Array.isArray(value)) throw new Error('Invalid runner data');
  return value;
}

export function normalize(raw: string, stage: Stage, flows: string[], exit: number | null) {
  const report = asRecord(JSON.parse(raw));
  const evidence: Evidence[] = [];
  const seen = new Set<string>();
  function visit(value: unknown) {
    const suite = asRecord(value);
    for (const child of list(suite.suites ?? [])) visit(child);
    for (const item of list(suite.specs)) {
      const spec = asRecord(item);
      const match = typeof spec.title === 'string' && /^([a-z][a-z0-9-]{0,63})\/([a-z][a-z0-9-]{0,63})$/.exec(spec.title);
      if (!match || !match[1] || !flows.includes(match[1]) || seen.has(match[0])) {
        throw new Error('Expected unique flow/case titles for configured flows');
      }
      seen.add(match[0]);
      const tests = list(spec.tests);
      const test = asRecord(tests[0]);
      const results = list(test.results);
      const result = asRecord(results[0]);
      if (tests.length !== 1 || results.length !== 1 || typeof result.duration !== 'number' ||
          typeof spec.line !== 'number') throw new Error('Invalid test result');
      let status: Evidence['status'] = 'BLOCKED';
      if (result.status === 'skipped') status = 'SKIPPED';
      else if (test.expectedStatus === 'passed') {
        if (result.status === 'passed') status = 'PASSED';
        if (result.status === 'failed' || result.status === 'timedOut') status = 'FAILED';
      }
      evidence.push({ id: stage.round + '/' + match[0], flow: match[1], test: match[0],
        status, durationMs: result.duration, line: spec.line });
    }
  }
  for (const suite of list(report.suites)) visit(suite);
  if (list(report.errors).length || !evidence.length ||
      exit !== (evidence.some(e => e.status === 'FAILED') ? 1 : 0)) {
    stage.limitation = 'Runner error or incomplete suite';
  }
  stage.evidence = evidence;
}

export function summarize(stages: Stage[], flows: string[], expired: boolean) {
  const coverage = stages.flatMap(stage => flows.map(flow => {
    const cases = stage.evidence.filter(e => e.flow === flow);
    const tested = cases.some(e => e.status === 'PASSED' || e.status === 'FAILED');
    let status = 'NOT_TESTED';
    if (stage.limitation) status = 'BLOCKED';
    if (cases.length) {
      status = cases.find(e => e.status === 'FAILED')?.status ??
        cases.find(e => e.status === 'BLOCKED')?.status ??
        cases.find(e => e.status === 'SKIPPED')?.status ?? 'PASSED';
    }
    return { round: stage.round, flow, status, tested };
  }));
  const tested = coverage.filter(row => row.tested).length;
  let status = 'PASSED';
  if (coverage.some(row => row.status !== 'PASSED') || stages.some(s => s.limitation)) {
    status = tested ? 'PARTIALLY_TESTED' : 'BLOCKED';
  }
  if (expired) status = 'BUDGET_EXHAUSTED';
  if (coverage.some(row => row.status === 'FAILED')) status = 'FAILED';
  return { status, expired, tested, total: coverage.length, coverage };
}

export type Report = ReturnType<typeof summarize> & {
  visual?: import('./visual.js').VisualReport;
  evaluation?: ReturnType<typeof import('./evaluation.js').evaluate>;
  review?: import('./evaluation.js').Review;
  provider?: Provider;
  agents?: import('./agents.js').Agent[];
  map?: import('./mapper.js').Inventory;
  workers?: number;
  id: string; mode: string; platform: string; environment: string; durationMs: number; stages: Stage[];
};

export function markdown(report: Report) {
  const lines = [
    '# Ultra QA · ' + report.status, '',
    'Run ' + report.id + ' · ' + report.mode + ' · ' + report.platform,
    '', report.environment + ' · ' + report.durationMs + ' ms',
    '', 'Flow-round coverage ' + report.tested + '/' + report.total,
    '', '| Round | Flow | Status |', '|---|---|---|',
    ...report.coverage.map(row => '| ' + row.round + ' | ' + row.flow + ' | ' + row.status + ' |'),
  ];
  if (report.map) {
    lines.push('', '## Automatic inventory', '', 'Target ' + report.map.project,
      '', 'Browser workers planned ' + report.workers, '',
      'Each flow represents a page and check category. Times are elapsed since task start.', '', ...report.map.limits);
    for (const page of report.map.pages) {
      const counts = Object.entries(page.features).map(([name, count]) => count + ' ' + name);
      lines.push('- ' + page.id + ' · ' + page.path + ' · ' + counts.join(', '));
      if (page.runtime) {
        const r = page.runtime;
        lines.push('  - Rendered DOM · HTTP ' + r.status + ' · ' + r.disclosures + ' disclosures · ' +
          r.fields + ' validation fields · ' + r.tabs + ' tabs · ' + r.canvases + ' canvases · ' + r.api.length + ' API responses');
      }
    }
  }
  if (report.agents?.length) {
    lines.push('', '## ' + providerName(report.provider ?? 'codex') + ' specialists', '');
    for (const agent of report.agents) {
      lines.push('- ' + agent.specialist + ' · ' + (agent.blocker ??
        agent.selected.map(item => item.flow + '/' + item.check).join(', ')));
      for (const scenario of agent.scenarios ?? []) {
        lines.push('  - ' + scenario.flow + ' · select ' + scenario.select + ' · boxes ' + scenario.boxes.join(' → '));
      }
    }
  }
  if (report.evaluation) {
    lines.push('', '## Measured checks', '', 'Lowest scored criterion (0–10) · ' + (report.evaluation.overall ?? 'unrated'),
      '', '| Criterion | Passed | Failed | Unmeasured | Score | Confidence |', '|---|---|---|---|---|---|');
    for (const row of report.evaluation.criteria) {
      lines.push('| ' + [row.key, row.passed, row.failed, row.unmeasured, row.score ?? 'unrated', row.confidence].join(' | ') + ' |');
    }
  }
  if (report.visual) {
    lines.push('', '## Visual evidence', '', 'Review mode · ' + (report.visual.mode === 'local' ? 'Local' : providerName(report.visual.mode)), '');
    if (report.visual.limitation) lines.push(report.visual.limitation, '');
    for (const frame of report.visual.frames) {
      lines.push('- [' + frame.file + '](' + frame.file + ') · ' + frame.width + '×' + frame.height +
        ' · horizontal overflow ' + frame.overflow + ' px');
      for (const item of frame.clipped) {
        lines.push('  - ' + item.tag + ' at (' + item.x + ', ' + item.y + ') · clipped width ' + item.excess + ' px');
      }
      for (const heading of frame.splitHeadings ?? []) lines.push('  - Single-letter heading wrap · ' + heading);
    }
    if (report.visual.ratings) {
      lines.push('', '### Visual review', '', 'Subjective viewport assessments. Generic appearance describes styling only and cannot determine authorship.', '');
      const escape = (text: string) => text.replace(/[\\`*_{}[\]()<>!|#]/g, '\\$&');
      for (const rating of report.visual.ratings) {
        const scale = rating.criterion === 'genericAppearance' ? '%' : '/10';
        const score = rating.score === null ? 'unrated' : rating.score + scale;
        lines.push('- **' + rating.criterion + '** · ' + score + ' · ' + rating.confidence + ' confidence · ' + rating.files.join(', '),
          '  - ' + escape(rating.observation), '  - ' + escape(rating.recommendation));
      }
    }
  }
  if (report.review) {
    lines.push('', '## Independent ' + providerName(report.provider ?? 'codex') + ' evidence review', '', report.review.verdict + ' · ' + report.review.reason,
      '', ...report.review.evidence.map(id => '- ' + id));
  }
  for (const stage of report.stages) {
    lines.push('', '## ' + stage.round, '', 'Suite ' + (stage.suite ?? 'unconfigured'), '');
    if (stage.round === 'verification') lines.push(report.map ? 'Fresh-context replay.' : 'Separate suite.', '');
    if (stage.limitation) lines.push(stage.limitation, '');
    for (const e of stage.evidence) {
      const amount = e.price ? ' · BRL cents, before ' + (e.price.before ?? e.price.initial) + ', initial ' + e.price.initial + ', expected ' + e.price.expected +
        ', observed ' + e.price.actual + ', restored ' + e.price.restored : '';
      const location = e.line ? 'line ' + e.line : 'rendered DOM';
      lines.push('- ' + e.id + ' · ' + e.status + ' · ' + location + ' · ' + e.durationMs + ' ms' + amount);
    }
  }
  return lines.join('\n') + '\n';
}
