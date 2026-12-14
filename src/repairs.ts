import { parse, type DefaultTreeAdapterMap } from 'parse5';
import type { Report } from './results.js';

export type Repair = {
  page: string;
  kind: 'fit-container' | 'wrap-text';
  width: number;
  selectors: string[];
};

export function proposals(report: Report): Repair[] {
  const result: Repair[] = [];
  for (const frame of report.visual?.frames ?? []) {
    const page = report.map?.pages.find(p => p.id + '-render' === frame.flow);
    if (!page) continue;
    if (frame.overflow > 1 && frame.wide.length) {
      result.push({ page: page.path, kind: 'fit-container', width: frame.width, selectors: frame.wide });
    }
    if (frame.clipped.length) {
      result.push({ page: page.path, kind: 'wrap-text', width: frame.width, selectors: frame.clipped.map(c => c.selector) });
    }
  }
  return result.sort((a, b) => Number(b.kind === 'fit-container') - Number(a.kind === 'fit-container'));
}

export function rule(repair: Repair) {
  if (!['fit-container', 'wrap-text'].includes(repair.kind) || ![375, 1280].includes(repair.width) ||
      !repair.selectors.length || repair.selectors.length > 20 ||
      !repair.selectors.every(s => /^html(?: > [a-z][a-z0-9-]*:nth-child\([1-9]\d*\))+$/.test(s))) {
    throw new Error('Unsafe or unsupported layout proposal');
  }
  const declarations = repair.kind === 'fit-container'
    ? 'box-sizing: border-box; min-width: 0; width: auto; max-width: 100%; overflow-wrap: anywhere;'
    : 'box-sizing: border-box; max-width: 100%; width: auto; height: auto; white-space: normal; overflow-wrap: anywhere;';
  const margins = repair.width === 375 && repair.kind === 'fit-container' ? ' margin-inline: auto;' : '';
  const css = repair.selectors.join(',\n') + ' { ' + declarations + margins + ' }';
  return repair.width === 375 ? '@media (max-width: 480px) {\n' + css + '\n}' : css;
}

export function renderCandidate(original: string, repairs: Repair[]) {
  if (!repairs.length) return original;
  const document = parse(original, { sourceCodeLocationInfo: true });
  const html = document.childNodes.find(n => n.nodeName === 'html') as DefaultTreeAdapterMap['element'];
  const head = html.childNodes.find(n => n.nodeName === 'head') as DefaultTreeAdapterMap['element'];
  const body = html.childNodes.find(n => n.nodeName === 'body') as DefaultTreeAdapterMap['element'];
  const offset = head.sourceCodeLocation?.endTag?.startOffset ?? body.sourceCodeLocation?.startOffset ??
    body.childNodes.find(n => n.sourceCodeLocation)?.sourceCodeLocation?.startOffset;
  if (offset === undefined) throw new Error('Cannot identify a safe HTML insertion point');
  const newline = original.includes('\r\n') ? '\r\n' : '\n';
  const style = ['<style data-ultra-qa="layout">', ...repairs.map(rule), '</style>', ''].join('\n').replaceAll('\n', newline);
  return original.slice(0, offset) + style + original.slice(offset);
}

export function compare(before: Report, after: Report) {
  const baseline = before.stages.flatMap(s => s.evidence);
  const current = after.stages.flatMap(s => s.evidence);
  const byId = new Map(current.map(item => [item.id, item.status]));
  const failures = new Set(baseline.filter(e => e.status === 'FAILED').map(e => e.id));
  const fixed = [...failures].filter(id => byId.get(id) === 'PASSED');
  const regressions = baseline.filter(e => e.status === 'PASSED' && byId.get(e.id) !== 'PASSED').map(e => e.id);
  for (const item of current) {
    if (item.status === 'FAILED' && !failures.has(item.id) && !regressions.includes(item.id)) regressions.push(item.id);
  }
  for (const frame of before.visual?.frames ?? []) {
    const next = after.visual?.frames.find(f => f.flow === frame.flow && f.width === frame.width);
    if (!next || next.overflow > frame.overflow || next.clipped.length > frame.clipped.length ||
        next.splitHeadings.some(selector => !frame.splitHeadings.includes(selector))) {
      regressions.push(frame.file);
    }
  }
  const incomplete = after.expired || after.tested !== after.total || after.total !== before.total ||
    after.visual?.limitation || after.stages.some(stage => stage.limitation) ||
    current.some(e => e.status === 'BLOCKED' || e.status === 'SKIPPED');
  return { fixed, regressions, incomplete: Boolean(incomplete) };
}

export function reached(report: Report, target: number) {
  return report.status === 'PASSED' && report.total > 0 && report.total === report.tested &&
    !report.visual?.limitation && report.evaluation?.overall != null && report.evaluation.overall >= target;
}
