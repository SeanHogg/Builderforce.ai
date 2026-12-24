/**
 * Scoring a LOADED model on a dataset's held-out side — the two shapes a dataset can hold
 * (docs/specs/own-model.md §4, Eval):
 *
 *   - instruction rows (`DatasetRow`, methods lora / full): each row is asked as a prompt and
 *     scored by exact match and ROUGE-L; perplexity of the expected outputs and the optional
 *     judge are additions;
 *   - corpus rows (`CorpusRow`, method cpt): there is no answer to compare, so each row is
 *     scored by the engine's perplexity of its text, aggregated as the geometric mean
 *     (exp of the mean log perplexity) — the corpus-level perplexity of equally weighted rows.
 *
 * Both return the same {@link HeldOutScore}; `evaluateArtifact` owns the record and the span.
 */
import type { CorpusRow, DatasetRow, EvalMetrics } from '@builderforce/model-artifact';
import { reportCaughtError } from '../observability/caughtErrorReporter';
import type { LoadedEvalModel } from './evalServeAdapters';
import { exactMatch, meanOf, round4, rougeL } from './evalMetrics';

/** One held-out row as the optional judge sees it. */
export interface JudgedRow {
  instruction: string;
  input?: string;
  expected: string;
  actual: string;
}

/** An optional model judge (0..1), or null when it could not produce a verdict. */
export interface EvalJudge {
  judge(rows: readonly JudgedRow[]): Promise<number | null>;
}

/** What one scoring run measured. */
export interface HeldOutScore {
  metrics: EvalMetrics;
  /** Rows that produced a score. */
  rows: number;
  /** Per-row wall time of the engine call, ms. */
  latencies: number[];
  completionTokens: number;
  generationMs: number;
  /** Per-row scores persisted beside the summary (ROUGE-L for instruction rows; none for a corpus). */
  rowScores: number[];
  /** What was asked and answered, digested into the eval record. */
  transcript: unknown[];
}

const SOURCE = 'modelArtifacts.evaluateArtifact';

/** The prompt a held-out row is asked as: the instruction, then its context when present. */
export function rowPrompt(row: DatasetRow): string {
  return row.input ? `${row.instruction}\n\n${row.input}` : row.instruction;
}

export async function scoreInstructionRows(
  model: LoadedEvalModel,
  rows: readonly DatasetRow[],
  clock: () => number,
  ctx: { artifactId: string; judge?: EvalJudge },
): Promise<HeldOutScore> {
  const exact: number[] = [];
  const rouge: number[] = [];
  const latencies: number[] = [];
  const transcript: Array<{ prompt: string; output: string | null }> = [];
  const judged: JudgedRow[] = [];
  let completionTokens = 0;
  let generationMs = 0;
  for (const row of rows) {
    const prompt = rowPrompt(row);
    const t = clock();
    try {
      const out = await model.generate(prompt);
      const ms = clock() - t;
      latencies.push(ms);
      generationMs += ms;
      completionTokens += out.completionTokens;
      exact.push(exactMatch(out.text, row.output));
      rouge.push(round4(rougeL(out.text, row.output)));
      transcript.push({ prompt, output: out.text });
      judged.push({ instruction: row.instruction, ...(row.input ? { input: row.input } : {}), expected: row.output, actual: out.text });
    } catch (err) {
      // One row failing is recorded in the transcript (output null) and reported; it is not scored.
      reportCaughtError(err, { source: SOURCE, operation: 'generate', context: { artifactId: ctx.artifactId }, level: 'warning' });
      transcript.push({ prompt, output: null });
    }
  }

  const metrics: EvalMetrics = {};
  if (rouge.length > 0) {
    metrics.exact = round4(meanOf(exact));
    metrics.rougeL = round4(meanOf(rouge));
  }
  try {
    const ppl = model.perplexity ? await model.perplexity(rows.map((r) => r.output).join('\n')) : null;
    if (ppl !== null && Number.isFinite(ppl)) metrics.perplexity = round4(ppl);
    if (ctx.judge && judged.length > 0) {
      const verdict = await ctx.judge.judge(judged);
      if (verdict !== null && Number.isFinite(verdict)) metrics.judge = round4(verdict);
    }
  } catch (err) {
    // Perplexity and the judge are additions: their failure leaves the deterministic metrics standing.
    reportCaughtError(err, { source: SOURCE, operation: 'secondaryMetrics', context: { artifactId: ctx.artifactId }, level: 'warning' });
  }
  return { metrics, rows: rouge.length, latencies, completionTokens, generationMs, rowScores: rouge, transcript };
}

export async function scoreCorpusRows(
  model: LoadedEvalModel,
  rows: readonly CorpusRow[],
  clock: () => number,
  ctx: { artifactId: string },
): Promise<HeldOutScore> {
  const logs: number[] = [];
  const latencies: number[] = [];
  const transcript: Array<{ text: string; perplexity: number | null }> = [];
  if (!model.perplexity) {
    // An engine without token losses cannot score a corpus: nothing is scored (scored:false), never a stand-in.
    return { metrics: {}, rows: 0, latencies, completionTokens: 0, generationMs: 0, rowScores: [], transcript };
  }
  for (const row of rows) {
    const t = clock();
    try {
      const ppl = await model.perplexity(row.text);
      latencies.push(clock() - t);
      const ok = ppl !== null && Number.isFinite(ppl) && ppl > 0;
      transcript.push({ text: row.text, perplexity: ok ? round4(ppl) : null });
      if (ok) logs.push(Math.log(ppl));
    } catch (err) {
      reportCaughtError(err, { source: SOURCE, operation: 'corpusPerplexity', context: { artifactId: ctx.artifactId }, level: 'warning' });
      transcript.push({ text: row.text, perplexity: null });
    }
  }
  const metrics: EvalMetrics = logs.length > 0 ? { perplexity: round4(Math.exp(meanOf(logs))) } : {};
  return { metrics, rows: logs.length, latencies, completionTokens: 0, generationMs: 0, rowScores: [], transcript };
}
