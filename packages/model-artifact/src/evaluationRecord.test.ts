import { describe, expect, it } from 'vitest';
import {
  EVALUATION_MIN_ARM_ROWS,
  EVALUATION_MIN_ROUGEL_MARGIN,
  EVALUATION_RECORD_MAX_BYTES,
  evaluationRecordProblems,
  isEvaluationRecord,
  recomputeEvaluationDecision,
  type EvaluationRecord,
} from './evaluationRecord';

const HEX = 'a'.repeat(64);
const HEX_B = 'b'.repeat(64);
const HEX_C = 'c'.repeat(64);

/**
 * Template for one arm's metrics. Independence requirement: a record must never CARRY this
 * object — every arm in every fixture is a fresh `{ ...arm }` clone, because tests mutate the
 * arms of the record they hold (the strictness probe adds an unknown `vibes` key to its
 * candidate arm). One shared reference leaks that mutation into every later `record()`, and a
 * polluted arm then reports `arm candidate has unknown key vibes` in tests that never added it,
 * masking the problem those tests actually assert.
 */
const arm = { rows: 4, exact: 0.5, rougeL: 0.6, passes: 2, ttftMsP50: 40, ttftMsP95: 90, decodeTokensPerSec: 18, memoryBytes: 1_000_000, loadMs: 1200 };

function record(): EvaluationRecord {
  return {
    version: 1,
    artifactId: 'art-1',
    artifactDigest: HEX,
    baseArtifactId: 'art-base',
    baseDigest: HEX_B,
    adapterArtifactId: 'art-1',
    adapterDigest: HEX,
    template: 'instruction-chat-v1',
    dataset: { id: 'ds-1', digest: HEX_C, split: 'eval', seed: 'ds-1', evalRatio: 0.1, rows: 5 },
    engine: 'bfi',
    backend: 'cpu',
    engineVersion: '2026.12.1',
    evaluatorVersion: '1',
    hardware: { backend: 'cpu', deviceMemoryBytes: 32 * 1024 ** 3 },
    arms: {
      base: { ...arm, passes: 3 },
      candidate: { ...arm },
      retrieval: { ...arm, rougeL: 0.55 },
      combined: { ...arm },
    },
    counts: { functionalPasses: 2, lostPasses: 1, failures: 1 },
    decision: 'does-not-beat-controls',
    createdAt: '2027-01-01T00:00:00.000Z',
  };
}

describe('evaluationRecordProblems', () => {
  it('accepts a complete record', () => {
    expect(evaluationRecordProblems(record())).toEqual([]);
    expect(isEvaluationRecord(record())).toBe(true);
  });

  it('accepts a candidate-only record (no controls)', () => {
    const value = record();
    delete value.baseArtifactId;
    delete value.baseDigest;
    delete value.adapterArtifactId;
    delete value.adapterDigest;
    value.arms = { candidate: { ...arm } };
    value.counts = { functionalPasses: 2, lostPasses: 0, failures: 1 };
    value.decision = 'no-control';
    expect(evaluationRecordProblems(value)).toEqual([]);
  });

  it('flags every missing required identity', () => {
    const problems = evaluationRecordProblems({});
    expect(problems).toContain(`version must be 1`);
    expect(problems).toContain('artifactId must be a non-empty string');
    expect(problems).toContain('artifactDigest must be 64 lowercase hex characters');
    expect(problems).toContain('template must be a non-empty string');
    expect(problems).toContain('engine must be a known engine id');
    expect(problems).toContain('engineVersion must be a non-empty string');
    expect(problems).toContain('evaluatorVersion must be a non-empty string');
    expect(problems).toContain('createdAt must be an ISO-8601 timestamp');
    expect(problems).toContain('dataset is not an object');
    expect(problems).toContain('arms is not an object');
    expect(problems).toContain('counts is not an object');
    expect(isEvaluationRecord({})).toBe(false);
  });

  it('flags malformed digests, a non-eval split and an unknown engine', () => {
    const value = record();
    value.artifactDigest = 'ABC';
    value.baseDigest = 'z'.repeat(64);
    value.dataset.split = 'train' as never;
    value.dataset.digest = 'not-hex';
    value.engine = 'wat' as never;
    const problems = evaluationRecordProblems(value);
    expect(problems).toContain('artifactDigest must be 64 lowercase hex characters');
    expect(problems).toContain('baseDigest must be 64 lowercase hex characters');
    expect(problems).toContain('dataset.split must be eval');
    expect(problems).toContain('dataset.digest must be 64 lowercase hex characters');
    expect(problems).toContain('engine must be a known engine id');
  });

  it('flags metrics outside their ranges', () => {
    const value = record();
    value.arms.candidate = { ...arm, exact: 1.5, rougeL: -0.1, ttftMsP50: -1, decodeTokensPerSec: Number.NaN, memoryBytes: -5, passes: 9 };
    const problems = evaluationRecordProblems(value);
    expect(problems).toContain('arm candidate.exact must be between 0 and 1');
    expect(problems).toContain('arm candidate.rougeL must be between 0 and 1');
    expect(problems).toContain('arm candidate.ttftMsP50 must be a non-negative number');
    expect(problems).toContain('arm candidate.decodeTokensPerSec must be a non-negative number');
    expect(problems).toContain('arm candidate.memoryBytes must be a non-negative number');
    expect(problems).toContain('arm candidate.passes exceeds its rows');
  });

  it('requires the candidate arm and refuses unknown arms', () => {
    const missing = record();
    missing.arms = {};
    expect(evaluationRecordProblems(missing)).toContain('arms.candidate is required');
    const extra = record();
    extra.arms = { ...extra.arms, turbo: { ...arm } } as never;
    expect(evaluationRecordProblems(extra)).toContain('unknown arm turbo');
  });

  it('holds the counts to the arms: passes, failures and lost passes', () => {
    const passes = record();
    passes.counts.functionalPasses = 1;
    expect(evaluationRecordProblems(passes)).toContain('counts.functionalPasses must equal the candidate arm passes');

    const failures = record();
    failures.counts.failures = 3;
    expect(evaluationRecordProblems(failures)).toContain('counts.failures plus the candidate rows must equal the dataset rows');

    const lost = record();
    lost.counts.lostPasses = 4;
    expect(evaluationRecordProblems(lost)).toContain('counts.lostPasses exceeds the base arm passes');

    const noBase = record();
    noBase.arms = { candidate: { ...arm } };
    noBase.counts = { functionalPasses: 2, lostPasses: 1, failures: 1 };
    expect(evaluationRecordProblems(noBase)).toContain('counts.lostPasses without a base arm must be 0');
  });

  it('flags a bad eval ratio and a bad timestamp', () => {
    const ratio = record();
    ratio.dataset.evalRatio = 1;
    expect(evaluationRecordProblems(ratio)).toContain('dataset.evalRatio must be in [0, 1)');
    const stamp = record();
    stamp.createdAt = 'not a date';
    expect(evaluationRecordProblems(stamp)).toContain('createdAt must be an ISO-8601 timestamp');
  });

  it('is strict: an unknown key at any level is refused', () => {
    const top = record();
    (top as Record<string, unknown>).note = 'trust me';
    expect(evaluationRecordProblems(top)).toContain('unknown key note');

    const ds = record();
    (ds.dataset as Record<string, unknown>).path = 'datasets/other.jsonl';
    expect(evaluationRecordProblems(ds)).toContain('unknown dataset key path');

    const hw = record();
    (hw.hardware as Record<string, unknown>).os = 'linux';
    expect(evaluationRecordProblems(hw)).toContain('unknown hardware key os');

    const armKey = record();
    (armKey.arms.candidate as Record<string, unknown>).vibes = 1;
    expect(evaluationRecordProblems(armKey)).toContain('arm candidate has unknown key vibes');

    const counts = record();
    (counts.counts as Record<string, unknown>).extra = 0;
    expect(evaluationRecordProblems(counts)).toContain('unknown counts key extra');

    const limits = record();
    limits.decisionLimits = { minRows: EVALUATION_MIN_ARM_ROWS, fudge: 1 } as never;
    expect(evaluationRecordProblems(limits)).toContain('unknown decisionLimits key fudge');

    const generation = record();
    generation.generation = { temperature: 0, maxTokens: 256, seed: 7 } as never;
    expect(evaluationRecordProblems(generation)).toContain('unknown generation key seed');
  });

  it('bounds the payload: a record over the size cap is refused', () => {
    const big = record();
    big.template = 't'.repeat(EVALUATION_RECORD_MAX_BYTES);
    expect(evaluationRecordProblems(big)).toContain(`an evaluation record must be at most ${EVALUATION_RECORD_MAX_BYTES} bytes`);
    expect(isEvaluationRecord(big)).toBe(false);
  });
});

/** A record whose arms genuinely support a win: floor rows, margin cleared, no failures. */
function winningRecord(): EvaluationRecord {
  const rows = EVALUATION_MIN_ARM_ROWS + 2;
  const win = { rows, passes: rows - 1, rougeL: 0.7, ttftMsP50: 40, ttftMsP95: 90, decodeTokensPerSec: 18, memoryBytes: 1_000_000, loadMs: 1200 };
  const value = record();
  value.dataset.rows = rows;
  value.arms = {
    base: { ...win, rougeL: 0.6 },
    candidate: win,
    retrieval: { ...win, rougeL: 0.68 },
  };
  value.counts = { functionalPasses: rows - 1, lostPasses: 1, failures: 0 };
  value.decision = 'beats-controls';
  return value;
}

describe('recomputeEvaluationDecision — the ONE decision rule (floor 10, margin 0.02)', () => {
  it('a record whose arms support a win validates and recomputes beats-controls', () => {
    const value = winningRecord();
    expect(recomputeEvaluationDecision(value)).toBe('beats-controls');
    expect(evaluationRecordProblems(value)).toEqual([]);
  });

  it('a missing retrieval arm cannot count as beaten', () => {
    const value = winningRecord();
    delete value.arms.retrieval;
    expect(recomputeEvaluationDecision(value)).toBe('does-not-beat-controls');
    value.decision = 'does-not-beat-controls';
    expect(evaluationRecordProblems(value)).toEqual([]);
  });

  it('a candidate failure blocks a win', () => {
    const value = winningRecord();
    value.counts.failures = 1;
    expect(recomputeEvaluationDecision(value)).toBe('does-not-beat-controls');
  });

  it('a win on one row, or under the margin, is not a win', () => {
    const oneRow = winningRecord();
    for (const a of Object.values(oneRow.arms)) a!.rows = 1;
    expect(recomputeEvaluationDecision(oneRow)).toBe('does-not-beat-controls');

    const tight = winningRecord();
    tight.arms.base!.rougeL = 0.7 - (EVALUATION_MIN_ROUGEL_MARGIN - 0.001);
    expect(recomputeEvaluationDecision(tight)).toBe('does-not-beat-controls');

    const atMargin = winningRecord();
    atMargin.arms.base!.rougeL = 0.7 - EVALUATION_MIN_ROUGEL_MARGIN;
    atMargin.arms.retrieval!.rougeL = 0.7 - EVALUATION_MIN_ROUGEL_MARGIN;
    expect(recomputeEvaluationDecision(atMargin)).toBe('beats-controls');
  });

  it('no base arm is no-control', () => {
    const value = winningRecord();
    value.arms = { candidate: value.arms.candidate };
    value.counts.lostPasses = 0;
    expect(recomputeEvaluationDecision(value)).toBe('no-control');
  });

  it('validation refuses a decision that contradicts the arms', () => {
    // A win the arms support, recorded as a loss: the recompute witness proves the contradiction
    // is genuine before the exact problem is asserted.
    const lying = winningRecord();
    lying.decision = 'does-not-beat-controls';
    expect(recomputeEvaluationDecision(lying)).toBe('beats-controls');
    expect(evaluationRecordProblems(lying)).toContain('decision does-not-beat-controls contradicts the per-arm metrics (recomputed beats-controls)');
    expect(isEvaluationRecord(lying)).toBe(false);

    // A win claim over arms that cannot support one (a candidate failure, sub-floor rows, no
    // margin): every other field of the fixture stays valid, so the decision problem is reported.
    const inflated = record();
    inflated.decision = 'beats-controls';
    expect(recomputeEvaluationDecision(inflated)).toBe('does-not-beat-controls');
    expect(evaluationRecordProblems(inflated)).toContain('decision beats-controls contradicts the per-arm metrics (recomputed does-not-beat-controls)');
  });
});


describe('decisionLimits and generation — the recorded limits and the pinned decoding', () => {
  it('accepts the limits the decision enforced and the decoding the arms ran with', () => {
    const value: EvaluationRecord = {
      ...record(),
      decisionLimits: { minRows: EVALUATION_MIN_ARM_ROWS, minRougeLMargin: EVALUATION_MIN_ROUGEL_MARGIN, pairedRows: 4 },
      generation: { temperature: 0, maxTokens: 256 },
    };
    expect(evaluationRecordProblems(value)).toEqual([]);
    expect(isEvaluationRecord(value)).toBe(true);
  });

  it('flags malformed limits and a malformed generation block', () => {
    const problems = evaluationRecordProblems({
      ...record(),
      decisionLimits: { minRows: -1, minRougeLMargin: 2, pairedRows: 0.5 },
      generation: { temperature: -0.1, maxTokens: 0 },
    });
    expect(problems).toContain('decisionLimits.minRows must be a non-negative integer');
    expect(problems).toContain('decisionLimits.minRougeLMargin must be between 0 and 1');
    expect(problems).toContain('decisionLimits.pairedRows must be a non-negative integer');
    expect(problems).toContain('generation.temperature must be a non-negative number');
    expect(problems).toContain('generation.maxTokens must be a positive integer');
  });
});
