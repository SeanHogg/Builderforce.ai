import { describe, expect, it } from 'vitest';
import { splitOf, toDatasetJsonl, type DatasetRow } from '@builderforce/model-artifact';
import { buildLocalEvalPlan } from './localEvalPlan';
import { DEFAULT_EVAL_RATIO } from '../dataset/useDatasetBuild';

const SEED = 'ds-1';

const rows: DatasetRow[] = Array.from({ length: 40 }, (_, i) => ({
  instruction: `question ${i}`,
  input: i % 3 === 0 ? `context ${i}` : undefined,
  output: `answer ${i}`,
}));

const jsonl = toDatasetJsonl(rows);
const evalCount = rows.filter((row) => splitOf(row, SEED, DEFAULT_EVAL_RATIO) === 'eval').length;

describe('buildLocalEvalPlan', () => {
  it('reproduces the build-default split and hands both sides to the evaluator', () => {
    const plan = buildLocalEvalPlan(jsonl, SEED, evalCount);
    expect(plan.ok).toBe(true);
    if (!plan.ok) return;
    expect(plan.seed).toBe(SEED);
    expect(plan.evalRatio).toBe(DEFAULT_EVAL_RATIO);
    expect(plan.evalRows.length).toBe(evalCount);
    expect(plan.evalRows.length + plan.trainRows.length).toBe(rows.length);
    for (const row of plan.evalRows) expect(splitOf(row, SEED, DEFAULT_EVAL_RATIO)).toBe('eval');
    for (const row of plan.trainRows) expect(splitOf(row, SEED, DEFAULT_EVAL_RATIO)).toBe('train');
  });

  it('uses the split the server reports (a custom seed and ratio) instead of the build defaults', () => {
    const custom = { seed: 'custom-seed', evalRatio: 0.25 };
    const customEval = rows.filter((row) => splitOf(row, custom.seed, custom.evalRatio) === 'eval');
    const plan = buildLocalEvalPlan(jsonl, SEED, customEval.length, custom);
    expect(plan.ok).toBe(true);
    if (!plan.ok) return;
    expect(plan.seed).toBe(custom.seed);
    expect(plan.evalRatio).toBe(custom.evalRatio);
    expect(plan.evalRows).toEqual(customEval);
    expect(plan.evalRows.length + plan.trainRows.length).toBe(rows.length);
    for (const row of plan.evalRows) expect(splitOf(row, custom.seed, custom.evalRatio)).toBe('eval');
    for (const row of plan.trainRows) expect(splitOf(row, custom.seed, custom.evalRatio)).toBe('train');
  });

  it('falls back per field: a reported ratio over the default seed, a reported seed over the default ratio', () => {
    const byRatio = rows.filter((row) => splitOf(row, SEED, 0.25) === 'eval');
    const ratioPlan = buildLocalEvalPlan(jsonl, SEED, byRatio.length, { evalRatio: 0.25 });
    expect(ratioPlan.ok).toBe(true);
    if (ratioPlan.ok) {
      expect(ratioPlan.seed).toBe(SEED);
      expect(ratioPlan.evalRatio).toBe(0.25);
      expect(ratioPlan.evalRows).toEqual(byRatio);
    }
    const bySeed = rows.filter((row) => splitOf(row, 'custom-seed', DEFAULT_EVAL_RATIO) === 'eval');
    const seedPlan = buildLocalEvalPlan(jsonl, SEED, bySeed.length, { seed: 'custom-seed' });
    expect(seedPlan.ok).toBe(true);
    if (seedPlan.ok) {
      expect(seedPlan.seed).toBe('custom-seed');
      expect(seedPlan.evalRatio).toBe(DEFAULT_EVAL_RATIO);
      expect(seedPlan.evalRows).toEqual(bySeed);
    }
  });

  it('still refuses when even the reported split does not match the server\u2019s count', () => {
    const customEval = rows.filter((row) => splitOf(row, 'custom-seed', 0.25) === 'eval').length;
    expect(buildLocalEvalPlan(jsonl, SEED, customEval + 1, { seed: 'custom-seed', evalRatio: 0.25 })).toEqual({ ok: false, code: 'split_mismatch' });
  });

  it('refuses when the server counted another split (a custom seed or ratio) instead of guessing', () => {
    expect(buildLocalEvalPlan(jsonl, SEED, evalCount + 1)).toEqual({ ok: false, code: 'split_mismatch' });
    expect(buildLocalEvalPlan(jsonl, SEED, 0)).toEqual({ ok: false, code: 'split_mismatch' });
  });

  it('refuses when the server reported no row count to verify against', () => {
    expect(buildLocalEvalPlan(jsonl, SEED, Number.NaN)).toEqual({ ok: false, code: 'split_mismatch' });
    expect(buildLocalEvalPlan(jsonl, SEED, -1)).toEqual({ ok: false, code: 'split_mismatch' });
  });

  it('refuses a corpus (raw-text) dataset: a chat loop cannot score perplexity rows', () => {
    const corpus = ['{"text":"alpha"}', '{"text":"beta"}'].join('\n');
    expect(buildLocalEvalPlan(corpus, SEED, 1)).toEqual({ ok: false, code: 'not_instruction_rows' });
    expect(buildLocalEvalPlan('', SEED, 0)).toEqual({ ok: false, code: 'not_instruction_rows' });
  });

  it('refuses a dataset whose default split holds out nothing', () => {
    // A ratio of 0 holds out nothing; with the default ratio, find a seed (dataset id) whose split is empty.
    let emptySeed: string | undefined;
    for (let i = 0; i < 500 && !emptySeed; i++) {
      const id = `ds-empty-${i}`;
      if (rows.every((row) => splitOf(row, id, DEFAULT_EVAL_RATIO) === 'train')) emptySeed = id;
    }
    expect(emptySeed, 'test needs a seed whose default split is empty').toBeDefined();
    expect(buildLocalEvalPlan(jsonl, emptySeed!, 0)).toEqual({ ok: false, code: 'no_eval_rows' });
  });
});
