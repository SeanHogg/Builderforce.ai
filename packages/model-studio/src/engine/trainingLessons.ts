import { toDatasetJsonl } from '@builderforce/model-artifact';
import { digest, localVerdict, type LocalExperiment } from './containerExperiment';
import { containerLimits, type ContainerReport } from './containerTypes';

export interface TrainingCoach {
  id: string;
  label?: string;
  recommend(summary: string): Promise<string>;
}

// Local observations guide another experiment. They can never qualify an artifact.
interface Lesson {
  epochs: number;
  baselineBps: number;
  retrievalBps: number;
  candidateBps: number;
  tradeoff: boolean;
}

interface History {
  key?: string;
  rows: Lesson[];
}

export interface Coaching {
  history: History;
  suggestion: number;
  fallback: boolean;
}

const maxRuns = 8;
const count = (n: number, max: number) => Number.isInteger(n) && n >= 1 && n <= max;
const score = (n: number) => Number.isInteger(n) && n >= 0 && n <= 10000;
const valid = (row: Lesson) => row && count(row.epochs, containerLimits.epochs) &&
  [row.baselineBps, row.retrievalBps, row.candidateBps].every(score) && typeof row.tradeoff === 'boolean' &&
  Object.keys(row).length === 5;

/** Partition by model and ordered splits. Neither names nor examples are stored or sent. */
export async function historyFor(coach: TrainingCoach, project: string | number, plan: LocalExperiment): Promise<History> {
  try {
    const base = plan.base ? await digest(plan.base) : 'seeded-evermind-v1';
    const scope = JSON.stringify([project, coach.id, base, toDatasetJsonl(plan.request.train), toDatasetJsonl(plan.request.eval)]);
    const key = 'bf.training.v1.' + await digest(new TextEncoder().encode(scope).buffer as ArrayBuffer);
    const raw = localStorage.getItem(key);
    if (!raw) return { key, rows: [] };
    if (raw.length > 2048) return { rows: [] };
    const rows = JSON.parse(raw);
    if (Array.isArray(rows) && rows.length <= maxRuns && rows.every(valid)) return { key, rows };
  } catch { /* Storage may be blocked by the host. */ }
  return { rows: [] };
}

// One Beta(1,1) posterior per epoch choice. Refit from the bounded history so undo
// removes exactly one observation. A score gain is a training signal, never a release gate.
function fit(rows: Lesson[]) {
  const choices = Array.from({ length: containerLimits.epochs }, (_, i) => ({
    epochs: i + 1, wins: 1, attempts: 2, gain: 0,
  }));
  for (const row of rows) {
    const choice = choices[row.epochs - 1]!;
    const gain = row.candidateBps - Math.max(row.baselineBps, row.retrievalBps);
    choice.attempts++;
    if (!row.tradeoff && gain > 0) choice.wins++;
    choice.gain += row.tradeoff ? Math.min(0, gain) : gain;
  }
  return choices;
}

function nextEpochs(rows: Lesson[], initial: number) {
  const choices = fit(rows);
  const preferred = choices.filter(c => c.wins * 2 > c.attempts && c.gain > 0)
    .sort((a, b) => b.wins * a.attempts - a.wins * b.attempts ||
      b.gain * (a.attempts - 2) - a.gain * (b.attempts - 2) || a.epochs - b.epochs)[0];
  if (preferred) return preferred.epochs;
  const last = rows.at(-1);
  if (!last) return initial;
  // Explore untried settings in a fixed order, including after the maximum.
  for (let offset = 0; offset < choices.length; offset++) {
    const choice = choices[(last.epochs + offset) % choices.length]!;
    if (choice.attempts === 2) return choice.epochs;
  }
  return 0; // Exhausted. No recommendation, including from a provider.
}

export function coachingSummary(plan: LocalExperiment, { rows }: History) {
  const { train, eval: evaluation, epochs = 2 } = plan.request;
  const last = rows.at(-1);
  const recommendedEpochs = nextEpochs(rows, epochs);
  return {
    trainRows: train.length, evalRows: evaluation.length, epochs, priorRuns: rows.length,
    lastEpochs: last?.epochs ?? 0, baselineBps: last?.baselineBps ?? 0,
    retrievalBps: last?.retrievalBps ?? 0, candidateBps: last?.candidateBps ?? 0, recommendedEpochs,
  };
}

export async function advise(coach: TrainingCoach, project: string | number, plan: LocalExperiment, signal: AbortSignal): Promise<Coaching> {
  const history = await historyFor(coach, project, plan);
  const summary = coachingSummary(plan, history);
  const fallback = { history, fallback: true, suggestion: summary.recommendedEpochs };
  if (signal.aborted || !summary.recommendedEpochs) return fallback;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const response = await Promise.race([
      coach.recommend(JSON.stringify(summary)),
      new Promise<null>(resolve => { timer = setTimeout(() => resolve(null), 30000); }),
    ]);
    if (typeof response !== 'string' || !/^[1-8]$/.test(response.trim())) return fallback;
    const suggestion = Number(response.trim());
    const choice = fit(history.rows)[suggestion - 1]!;
    if (choice.attempts > 2 && (choice.wins * 2 <= choice.attempts || choice.gain <= 0)) return fallback;
    return { history, fallback: false, suggestion };
  } catch { return fallback; }
  finally { clearTimeout(timer); }
}

function replace(history: History, rows: Lesson[]): History | undefined {
  if (!history.key) return;
  try {
    // Never undo another tab's run or overwrite newer local evidence.
    if ((localStorage.getItem(history.key) ?? '[]') !== JSON.stringify(history.rows)) return;
    if (rows.length) localStorage.setItem(history.key, JSON.stringify(rows));
    else localStorage.removeItem(history.key);
    return { key: history.key, rows };
  } catch { return; }
}

export function remember(history: History, plan: LocalExperiment, report: ContainerReport) {
  const { training, baseline, retrieval, candidate } = report;
  if (report.version !== 1 || report.device !== 'cpu' || report.baseKind !== (plan.base ? 'imported' : 'seeded') ||
      report.trainRows !== plan.request.train.length || report.evalRows !== plan.request.eval.length ||
      training.cancelled !== false || !Number.isFinite(training.finalLoss) || !count(training.steps, Number.MAX_SAFE_INTEGER) ||
      training.epochs !== (plan.request.epochs ?? 2) ||
      ![baseline, retrieval, candidate].every(m => Number.isFinite(m.rougeL) && m.rougeL >= 0 && m.rougeL <= 1)) return;
  const row = {
    epochs: training.epochs, baselineBps: Math.round(baseline.rougeL * 10000),
    retrievalBps: Math.round(retrieval.rougeL * 10000), candidateBps: Math.round(candidate.rougeL * 10000),
    tradeoff: localVerdict(report) === 'tradeoff',
  };
  if (!valid(row)) return;
  const saved = replace(history, [...history.rows, row].slice(-maxRuns));
  if (!saved) return;
  const prior = Math.max(0, ...history.rows.filter(r => !r.tradeoff && r.candidateBps > Math.max(r.baselineBps, r.retrievalBps)).map(r => r.candidateBps));
  return {
    regressed: row.tradeoff || row.candidateBps <= Math.max(row.baselineBps, row.retrievalBps) ||
      row.candidateBps < prior,
    next: coachingSummary(plan, saved).recommendedEpochs,
    undo: () => !!replace(saved, history.rows),
  };
}
