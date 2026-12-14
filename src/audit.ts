import { chromium, type Browser } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fingerprint, knowledge, normalize } from './knowledge.js';
import { within } from './project.js';
import { localTarget, openRoute, restrict, traffic } from './runtime.js';
import { createDirectory, save } from './storage.js';

type Index = Awaited<ReturnType<typeof knowledge>>;
type Claim = Index['requirements'][number];
type Observation = { route: string; http: number; blocker?: string; labels: Map<string, string> };

async function observe(browser: Browser, target: URL, claims: Claim[]): Promise<Observation> {
  const path = target.pathname;
  const result: Observation = { route: path, http: 0, labels: new Map() };
  const context = await browser.newContext({ serviceWorkers: 'block', offline: true, acceptDownloads: false });
  try {
    const log = traffic();
    await restrict(context, target, log);
    const page = await context.newPage();
    let errors = 0;
    page.on('pageerror', () => errors++);
    result.http = await openRoute(page, target.href);
    if ([401, 403].includes(result.http) || await page.locator('input[type=password]:visible').count() ||
        /\/(login|signin|entrar|auth)\b/.test(new URL(page.url()).pathname)) result.blocker = 'Authentication required';
    else if ([404, 410].includes(result.http)) return result;
    else if (result.http !== 200 || errors || log.blocked || log.errors) result.blocker = 'Runtime unavailable or restricted';
    else if (!await page.locator('body').innerText() || new URL(page.url()).pathname !== path) result.blocker = 'Empty or redirected view';
    if (result.blocker) return result;
    const facts = await page.evaluate(() => {
      const nodes = document.querySelectorAll<HTMLElement>('button,a[href],input,select,textarea,[role=button],[role=tab],[role=link],summary');
      const controls = [...nodes].filter(node => node.getClientRects().length && getComputedStyle(node).visibility === 'visible')
        .map(node => ({
          names: [node.innerText, node.getAttribute('aria-label'), (node as HTMLInputElement).labels?.[0]?.innerText],
          disabled: node.matches(':disabled') || !!node.closest('[inert],[aria-disabled=true]') || getComputedStyle(node).pointerEvents === 'none',
        }));
      return { text: document.body.innerText.slice(0, 100000), controls };
    });
    const visible = ' ' + normalize(facts.text) + ' ';
    for (const claim of claims) {
      const label = normalize(claim.label ?? claim.area);
      const matched = facts.controls.filter(item => item.names.some(name => name && normalize(name) === label));
      const state = matched.length ? (matched.every(item => item.disabled) ? 'disabled' : 'enabled') :
        label && visible.includes(' ' + label + ' ') ? 'text' : 'unseen';
      result.labels.set(claim.id, state);
    }
  } catch {
    result.blocker = 'Page could not be inspected';
  } finally {
    await context.close();
  }
  return result;
}

function classify(claim: Claim, view?: Observation) {
  if (claim.intent === 'planned') return 'PLANNED';
  if (claim.intent !== 'current') return 'NEEDS_REVIEW';
  if (!view || view.blocker) return 'BLOCKED';
  if (claim.route && [404, 410].includes(view.http)) return 'MISSING_ROUTE';
  if (view.http !== 200) return 'BLOCKED';
  const signal = view.labels.get(claim.id);
  if (!claim.route && signal === 'unseen') return 'UNVERIFIED';
  if (claim.control && signal === 'disabled') return 'DISABLED';
  if (claim.control && signal === 'enabled') return 'CONTROL_OBSERVED';
  if (!claim.control && claim.label && signal && signal !== 'unseen') return 'TEXT_OBSERVED';
  if (!claim.label && claim.route && signal && signal !== 'unseen') return 'ROUTE_OBSERVED';
  if (claim.label && claim.route) return 'NOT_OBSERVED';
  return 'UNVERIFIED';
}

export type AuditOptions = { project: string; vault?: string; focus?: string; url?: string; maxPages: number };
const gaps = new Set(['MISSING_ROUTE', 'DISABLED', 'NOT_OBSERVED']);

async function inspectClaims(options: AuditOptions) {
  const index = await knowledge(options.project, options.vault, options.focus);
  const target = options.url ? localTarget(options.url) : undefined;
  const views = new Map<string, Observation>();
  const active = index.requirements.filter(r => r.intent === 'current' || (r.intent === 'review' && !r.route));
  if (target && active.length) {
    const paths = new Set(active.map(row => row.route ?? target.pathname));
    const browser = await chromium.launch({ timeout: 10000 });
    try {
      for (const path of paths) {
        if (views.size >= options.maxPages) { index.limits.push('Page budget reached'); break; }
        let url: URL;
        try { url = localTarget(target.origin + path); }
        catch { index.limits.push('Unsupported documented route'); continue; }
        views.set(path, await observe(browser, url, active.filter(row => (row.route ?? target.pathname) === path)));
      }
    } finally { await browser.close(); }
  }
  const requirements = index.requirements.map(row => {
    const view = views.get(row.route ?? target?.pathname ?? '');
    const status = classify(row, view);
    return { ...row, status, runtime: view && { path: view.route, http: view.http, blocker: view.blocker, signal: view.labels.get(row.id) } };
  });
  const areas = [...new Set(requirements.map(row => row.area))].map(area => {
    const rows = requirements.filter(row => row.area === area && row.intent === 'current');
    const missing = rows.filter(row => gaps.has(row.status));
    const observed = rows.filter(row => row.status.endsWith('_OBSERVED') && row.status !== 'NOT_OBSERVED');
    const uncertain = rows.some(row => ['BLOCKED', 'UNVERIFIED'].includes(row.status));
    const action = !missing.length ? 'NONE' : uncertain || index.limits.length ? 'INVESTIGATE' : observed.length ? 'COMPLETE' :
      rows.some(row => row.code.length || row.runtime?.http === 200) ? 'INVESTIGATE' : 'BUILD';
    return { id: fingerprint(area), area, action, gaps: missing.map(row => row.id), observed: observed.map(row => row.id) };
  });
  const handoff = areas.filter(area => area.gaps.length).map(area => ({
    areaId: area.id, area: area.area, candidate: area.action, evidence: area.gaps,
    subagent: 'REPORT_TO_MAIN', principal: 'VERIFY_THEN_REQUEST_OWNER_APPROVAL',
    question: 'Approve work on the confirmed gaps in ' + area.area + ', including review and retesting?',
  }));
  return { ...index, requirements, areas, handoff };
}

type Audit = Awaited<ReturnType<typeof inspectClaims>>;
type Stored = Audit & { id: string; scope: string; previous?: string };
const escape = (text: string) => text.replace(/[\\`*_{}[\]()<>!|#]/g, '\\$&');

function render(report: Stored, changes?: { id: string; before: string; after: string }[]) {
  const lines = ['# Documentation audit', '', 'Run ' + report.id, '',
    'Runtime evidence covers the sampled view and role. A control or text match alone cannot prove the whole workflow.',
    '', '## Approval queue', ''];
  const pending = report.areas.filter(area => area.gaps.length);
  if (!pending.length) lines.push('No actionable discrepancies observed.');
  for (const area of pending) lines.push('- ' + escape(area.area) + ' · ' + area.action + ' · ' + area.id + ' · ' + area.gaps.length + ' discrepancies');
  if (pending.length) lines.push('', 'Subagents report to the main agent. Verify the discrepancy and role before requesting owner approval. No changes authorized.');
  if (changes) lines.push('', '## Compared with ' + report.previous, '',
    ...changes.filter(c => c.before !== c.after).map(c => '- ' + c.id + ' · ' + c.before + ' → ' + c.after));
  lines.push('', '## Evidence', '');
  for (const row of report.requirements) {
    lines.push('- ' + row.id + ' · ' + row.status + ' · ' + escape(row.area) + ' · ' + escape(row.source) + ' line ' + row.line +
      ' · ' + escape(row.label ?? row.route ?? row.id));
    if (row.runtime) lines.push('  - ' + row.runtime.path + ' · HTTP ' + row.runtime.http + ' · ' +
      (row.runtime.blocker ?? row.runtime.signal ?? 'no match'));
    for (const hit of row.code) lines.push('  - Source hint ' + escape(hit.file) + ' line ' + hit.line + (hit.graph ? ' · Graphify' : ''));
  }
  if (report.limits.length) lines.push('', '## Limits', '', ...report.limits);
  return lines.join('\n') + '\n';
}

async function previous(id: string): Promise<Stored> {
  if (!/^[a-f0-9-]{36}$/.test(id)) throw new Error('Invalid audit ID');
  const path = await within(process.cwd(), join('.ultra-qa', 'runs', id, 'audit.json'));
  const result = JSON.parse(await readFile(path, 'utf8'));
  if (result.id !== id) throw new Error('Mismatched audit ID');
  return result;
}

export async function audit(options: AuditOptions, run?: string, approval?: string) {
  const prior = run ? await previous(run) : undefined;
  const scope = fingerprint(JSON.stringify(options));
  if (prior && prior.scope !== scope) throw new Error('Repeat the original project, focus, vault and URL options');
  const data = await inspectClaims(options);
  const id = randomUUID();
  const report: Stored = { id, scope, ...data, previous: run };
  if (approval !== undefined) {
    const area = report.areas.find(a => a.id === approval && a.gaps.length);
    const old = prior?.areas.find(a => a.id === approval);
    if (!area || !old || JSON.stringify(old) !== JSON.stringify(area) ||
        prior?.codeDigest !== report.codeDigest || prior.limits.length ||
        JSON.stringify(prior.requirements) !== JSON.stringify(report.requirements) ||
        JSON.stringify(prior.sources) !== JSON.stringify(report.sources) || report.limits.length) {
      throw new Error('Re-audit required. Approval is missing, stale or outside complete discovery.');
    }
    const related = report.requirements.filter(r => r.area === area.area && r.intent !== 'planned');
    const plan = ['# ' + escape(area.area) + ' · ' + area.action, '', 'Approved scope ' + approval + ' from audit ' + run, '',
      '1. Read the cited requirements in context and resolve unclear scope and role permissions with the owner.',
      '2. Trace each entry point to its handlers, data and permissions. Verify source hints before reuse.',
      ...related.map(r => '   - ' + escape(r.source) + ' line ' + r.line + ' · ' + r.status + ' · ' +
        escape(r.route ?? '') + ' ' + escape(r.label ?? r.area) + ' · ' + r.code.map(c => escape(c.file) + '#' + c.line).join(', ')),
      '3. ' + (area.action === 'BUILD' ? 'Design the missing end-to-end flow, data contracts and failure states before implementation.' :
        'Complete only confirmed gaps and preserve observed behavior. Check role restrictions before changing disabled controls.'),
      '4. Verify authorized and unauthorized roles, empty and error states, persistence, and an end-to-end success path with synthetic data.',
      ...related.map(r => '   - ' + r.id + ' · ' + escape(r.route ?? 'Identify entry point') + ' · ' +
        (r.intent === 'review' ? 'Clarify the expected outcome with the owner.' : r.control && r.label ?
          'Locate “' + escape(r.label) + '” by accessible name. Exercise it in the intended role and assert its documented effect.' :
          'Confirm the expected content for “' + escape(r.label ?? r.area) + '” and verify navigation from the UI.')),
      '5. Review the implementation independently. Rerun the audit with --run ' + run + ' and the Ultra suite. Record remaining limitations and evidence.'];
    const directory = await createDirectory(process.cwd(), id);
    await save(directory, 'plan.md', plan.join('\n') + '\n');
    console.log(JSON.stringify({ id, approval, status: 'PLAN_READY', sourceAudit: run }));
    return 0;
  }
  const directory = await createDirectory(process.cwd(), id);
  const changes = prior?.requirements.map(row => ({ id: row.id, before: row.status,
    after: report.requirements.find(r => r.id === row.id)?.status ?? 'REQUIREMENT_CHANGED' }));
  const result = { ...report, changes };
  await save(directory, 'audit.json', JSON.stringify(result, null, 2));
  await save(directory, 'audit.md', render(report, changes));
  console.log(JSON.stringify(result));
  if (report.areas.some(a => a.gaps.length)) return 1;
  return !report.requirements.some(r => r.intent === 'current') || report.limits.length ||
    report.requirements.some(r => ['BLOCKED', 'UNVERIFIED', 'NEEDS_REVIEW'].includes(r.status)) ||
    changes?.some(row => row.after === 'REQUIREMENT_CHANGED') ? 2 : 0;
}
