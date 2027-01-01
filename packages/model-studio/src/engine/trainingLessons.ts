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

function best(rows: Lesson[]) {
  return rows.filter(row => !row.tradeoff && row.candidateBps > Math.max(row.baselineBps, row.retrievalBps))
    .sort((a, b) => b.candidateBps - a.candidateBps || a.epochs - b.epochs)[0];
}

export function coachingSummary(plan: LocalExperiment, { rows }: History) {
  const { train, eval: evaluation, epochs = 2 } = plan.request;
  const last = rows.at(-1);
  const previous = best(rows);
  const recommendedEpochs = previous?.epochs ?? (last ? Math.min(containerLimits.epochs, last.epochs + 1) : epochs);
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
  if (signal.aborted) return fallback;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const response = await Promise.race([
      coach.recommend(JSON.stringify(summary)),
      new Promise<null>(resolve => { timer = setTimeout(() => resolve(null), 30000); }),
    ]);
    if (typeof response !== 'string' || !/^[1-8]$/.test(response.trim())) return fallback;
    return { history, fallback: false, suggestion: Number(response.trim()) };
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
  const prior = best(history.rows);
  return {
    regressed: row.tradeoff || row.candidateBps <= Math.max(row.baselineBps, row.retrievalBps) ||
      (!!prior && row.candidateBps < prior.candidateBps),
    next: coachingSummary(plan, saved).recommendedEpochs,
    undo: () => !!replace(saved, history.rows),
  };
}
