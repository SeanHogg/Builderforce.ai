import { describe, expect, it } from 'vitest';
import { evaluationRecordProblems, isEvaluationRecord, type EvaluationRecord } from './evaluationRecord';

const HEX = 'a'.repeat(64);
const HEX_B = 'b'.repeat(64);
const HEX_C = 'c'.repeat(64);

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
      candidate: arm,
      retrieval: { ...arm, rougeL: 0.55 },
      combined: arm,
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
    value.arms = { candidate: arm };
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
    extra.arms = { ...extra.arms, turbo: arm } as never;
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
    noBase.arms = { candidate: arm };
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
});
