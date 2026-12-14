import { requestJson, ProviderError } from './agent-session.js';
import type { Evidence, Report, Stage } from './results.js';

const criteria = ['rendering', 'runtime', 'navigation', 'controls', 'pricing', 'layout', 'labels', 'configured'] as const;

function category(e: Evidence, automatic: boolean) {
  if (!automatic) return 'configured';
  const name = e.test.slice(e.flow.length + 1);
  if (e.price || /^(scenario-|agent-addon-total)/.test(name)) return 'pricing';
  if (name === 'horizontal-fit' || name.startsWith('visual-')) return 'layout';
  if (name === 'agent-control-labels') return 'labels';
  if (name.startsWith('api-') || name.startsWith('resource-errors')) return 'runtime';
  if (e.flow.endsWith('-interactions')) return 'controls';
  if (e.flow.endsWith('-navigation')) return 'navigation';
  if (e.flow.endsWith('-controls')) return 'controls';
  if (/^(runtime|missing-|resources-restricted)/.test(name)) return 'runtime';
  return 'rendering';
}

function rate(evidence: Evidence[], automatic: boolean, byFlow: Record<string, string>) {
  const groups = new Map<string, Evidence[]>();
  for (const entry of evidence) {
    const key = !automatic && Object.hasOwn(byFlow, entry.flow) ? byFlow[entry.flow]! : category(entry, automatic);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(entry);
  }
  const keys = automatic ? criteria.filter(key => key !== 'configured') :
    [...new Set(['configured', ...Object.values(byFlow)])];
  return keys.map(key => {
    const items = groups.get(key) ?? [];
    const passed = items.filter(e => e.status === 'PASSED').length;
    const failed = items.filter(e => e.status === 'FAILED').length;
    const measured = passed + failed;
    const incomplete = measured !== items.length;
    return {
      key, passed, failed, unmeasured: items.length - measured,
      score: !measured || incomplete ? null : Math.floor(100 * passed / measured) / 10,
      confidence: !measured ? 'none' : incomplete || measured === 1 ? 'low' : 'limited',
      evidence: items.map(e => e.id),
    };
  });
}

export function evaluate(stages: Stage[], automatic: boolean, complete: boolean, byFlow: Record<string, string> = {}) {
  const rows = rate(stages.flatMap(s => s.evidence), automatic, byFlow);
  const measured = rows.flatMap(row => row.score === null ? [] : [row.score]);
  const overall = complete && measured.length && !rows.some(row => row.unmeasured)
    ? Math.min(...measured) : null;
  return { overall, criteria: rows, rounds: stages.map(stage => ({
    round: stage.round, criteria: rate(stage.evidence, automatic, byFlow),
  })) };
}

const reasons = ['consistent', 'observed-failure', 'insufficient-evidence', 'contradiction'] as const;
export type Review = {
  verdict: 'SUPPORTED' | 'CHALLENGED' | 'UNAVAILABLE';
  reason: string;
  evidence: string[];
};

const reviewSchema = {
  type: 'object', additionalProperties: false, required: ['reason', 'references'],
  properties: {
    reason: { type: 'string', enum: reasons },
    references: { type: 'array', items: { type: 'integer' } },
  },
};

export function validateReview(result: Record<string, unknown>, items: Evidence[]): Review {
  const refs = result.references;
  if (!Array.isArray(refs) || !refs.length || refs.length > 8 ||
      !refs.every(index => Number.isInteger(index) && items[index]) || new Set(refs).size !== refs.length ||
      !reasons.some(reason => result.reason === reason)) throw new Error('Invalid evidence references');
  const cited = refs.map(index => items[index]!);
  const failed = items.some(e => e.status === 'FAILED');
  if (result.reason === 'observed-failure' && !cited.some(e => e.status === 'FAILED')) {
    throw new Error('Unsupported failure');
  }
  if (result.reason === 'consistent' && (failed || items.some(e => e.status !== 'PASSED'))) {
    throw new Error('Incomplete support');
  }
  return {
    verdict: result.reason === 'consistent' || result.reason === 'observed-failure' ? 'SUPPORTED' : 'CHALLENGED',
    reason: String(result.reason), evidence: cited.map(e => e.id),
  };
}

export async function independentReview(report: Report, timeout: number): Promise<Review> {
  const items = report.stages.flatMap(s => s.evidence);
  if (!items.length || items.length > 500 || timeout < 1000) {
    return { verdict: 'UNAVAILABLE', reason: 'Evidence or review budget out of bounds', evidence: [] };
  }
  const observations = items.map((e, index) => ({
    index, round: e.id.split('/')[0], category: category(e, true), outcome: e.status, price: e.price,
  }));
  const prompt = [
    'Independent QA evidence review. No tools or commands. Use only the numeric and categorical observations below.',
    'Check arithmetic, status consistency and the score calculation. Scores are pass ratios times ten, floored to one decimal.',
    'Unmeasured items make their category unscored. Overall is the lowest measured category when coverage is complete.',
    'For prices actual must equal expected and restored must equal before (if absent, initial).',
    'Return reason consistent if measured assertions support passing, observed-failure if reported failures have evidence,',
    'contradiction for inconsistent results, insufficient-evidence for missing support. Cite 1-8 distinct zero-based references.',
    'For an observed failure include its failed index. Assess only recorded checks, never general product quality.',
    JSON.stringify({ status: report.status, overall: report.evaluation?.overall, observations }),
  ].join('\n');
  try {
    const review = validateReview(await requestJson(report.provider ?? 'codex', prompt, reviewSchema, timeout), items);
    if (review.reason === 'consistent' && report.status !== 'PASSED') throw new Error('Incomplete run');
    return review;
  } catch (error) {
    return { verdict: 'UNAVAILABLE', reason: error instanceof ProviderError ? error.message : 'Review session failed or evidence references invalid', evidence: [] };
  }
}
