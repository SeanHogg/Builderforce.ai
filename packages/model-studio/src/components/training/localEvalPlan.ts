/**
 * The held-out split a LOCAL evaluation scores, planned from the downloaded dataset — the client
 * side of the server's `readDatasetSplit` (docs/specs/own-model.md §2 `splitOf`).
 *
 * The split is predetermined: a dataset is split by the seed and ratio it was BUILT with, which the
 * server reports with `needs-client-eval` (`serverSplit`). An older server reports neither, so the
 * plan falls back to the build's DEFAULTS (the dataset id as seed, the default ratio) — and either
 * way the computed split is validated against the held-out row count the server reported. A
 * mismatch means the split reproduced here is not the build's, and the honest answer is a refusal,
 * never a guess at a split that might overlap the training rows.
 */
import { parseDatasetJsonl, splitOf, type DatasetRow } from '@builderforce/model-artifact';
import { DEFAULT_EVAL_RATIO } from '../dataset/useDatasetBuild';

export type LocalEvalPlanRefusal = 'not_instruction_rows' | 'no_eval_rows' | 'split_mismatch';

export type LocalEvalPlan =
  | { ok: true; seed: string; evalRatio: number; evalRows: DatasetRow[]; trainRows: DatasetRow[] }
  | { ok: false; code: LocalEvalPlanRefusal };

/** The split identity the server reported with `needs-client-eval`; each field falls back to the build's default. */
export interface LocalEvalServerSplit {
  seed?: string;
  evalRatio?: number;
}

/**
 * The split of the dataset in `jsonl`, computed with the server's `serverSplit` when it names one
 * (the build's defaults otherwise) and checked against `serverEvalRows` (the server's own held-out
 * count). `serverEvalRows` that is not a non-negative integer (an older server did not send one)
 * cannot be verified and refuses as a mismatch.
 */
export function buildLocalEvalPlan(jsonl: string, datasetId: string, serverEvalRows: number, serverSplit?: LocalEvalServerSplit): LocalEvalPlan {
  const seed = typeof serverSplit?.seed === 'string' && serverSplit.seed.length > 0 ? serverSplit.seed : datasetId;
  const evalRatio = typeof serverSplit?.evalRatio === 'number' && Number.isFinite(serverSplit.evalRatio) ? serverSplit.evalRatio : DEFAULT_EVAL_RATIO;
  const parsed = parseDatasetJsonl(jsonl);
  // No valid instruction rows at all: either a CPT corpus (raw text, scored by perplexity, which a
  // chat engine cannot measure) or a file with nothing usable — the chat loop cannot score either.
  if (parsed.rows.length === 0) return { ok: false, code: 'not_instruction_rows' };
  const evalRows = parsed.rows.filter((row) => splitOf(row, seed, evalRatio) === 'eval');
  if (evalRows.length === 0) return { ok: false, code: 'no_eval_rows' };
  if (!Number.isInteger(serverEvalRows) || serverEvalRows < 0 || evalRows.length !== serverEvalRows) {
    return { ok: false, code: 'split_mismatch' };
  }
  return { ok: true, seed, evalRatio, evalRows, trainRows: parsed.rows.filter((row) => splitOf(row, seed, evalRatio) === 'train') };
}
