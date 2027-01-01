/**
 * The held-out split a LOCAL evaluation scores, planned from the downloaded dataset — the client
 * side of the server's `readDatasetSplit` (docs/specs/own-model.md §2 `splitOf`).
 *
 * The split is predetermined: a dataset is split by the seed and ratio it was BUILT with, stored in
 * its server-side manifest. Only the build's DEFAULTS (the dataset id as seed, the default ratio)
 * are reproducible here — the build manifest never reaches a client — so the plan is validated
 * against the held-out row count the server reported with `needs-client-eval`. A mismatch means
 * the build used its own seed or ratio, and the honest answer is a refusal, never a guess at a
 * split that might overlap the training rows.
 */
import { parseDatasetJsonl, splitOf, type DatasetRow } from '@builderforce/model-artifact';
import { DEFAULT_EVAL_RATIO } from '../dataset/useDatasetBuild';

export type LocalEvalPlanRefusal = 'not_instruction_rows' | 'no_eval_rows' | 'split_mismatch';

export type LocalEvalPlan =
  | { ok: true; seed: string; evalRatio: number; evalRows: DatasetRow[]; trainRows: DatasetRow[] }
  | { ok: false; code: LocalEvalPlanRefusal };

/**
 * The split of the dataset in `jsonl` as the build's defaults compute it, checked against
 * `serverEvalRows` (the server's own held-out count). `serverEvalRows` that is not a non-negative
 * integer (an older server did not send one) cannot be verified and refuses as a mismatch.
 */
export function buildLocalEvalPlan(jsonl: string, datasetId: string, serverEvalRows: number): LocalEvalPlan {
  const seed = datasetId;
  const evalRatio = DEFAULT_EVAL_RATIO;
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
