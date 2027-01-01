/**
 * The `needs-client-eval` path of `useJobEvaluation`: the host's injected local evaluator is
 * invoked with the job's artifact and the dataset's reproduced held-out split, its record is
 * posted through the client-eval route, and every refusal — a host without an evaluator, a split
 * the client cannot reproduce, the evaluator's own refusal — is logged through the catalogs.
 */
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { splitOf, toDatasetJsonl, type DatasetRow, type EvaluationRecord } from '@builderforce/model-artifact';
import type { StudioLocalEvalOutcome, StudioLocalEvaluator } from '../../host/engines';
import type { EvaluationResult, TrainingJob } from '../../types';
import { makeTestHost } from '../../testing/testHost.test-util';
import { ModelStudioHostProvider } from '../../host/ModelStudioHost';
import { useJobEvaluation } from './useJobEvaluation';
import { LOCAL_EVAL_DECISION_KEYS, LOCAL_EVAL_REFUSAL_KEYS } from './localEvalLogKeys';
import { DEFAULT_EVAL_RATIO } from '../dataset/useDatasetBuild';

const HEX = 'a'.repeat(64);
const DATASET_ID = 'ds-1';

const rows: DatasetRow[] = Array.from({ length: 40 }, (_, i) => ({ instruction: `question ${i}`, output: `answer ${i}` }));
const jsonl = toDatasetJsonl(rows);
const evalCount = rows.filter((row) => splitOf(row, DATASET_ID, DEFAULT_EVAL_RATIO) === 'eval').length;

function record(): EvaluationRecord {
  return {
    version: 1,
    artifactId: 'art-1',
    artifactDigest: HEX,
    template: 'instruction-chat-v1',
    dataset: { id: DATASET_ID, digest: HEX, split: 'eval', seed: DATASET_ID, evalRatio: DEFAULT_EVAL_RATIO, rows: evalCount },
    engine: 'bfi',
    backend: 'cpu',
    engineVersion: '2026.12.1',
    evaluatorVersion: '1',
    hardware: { backend: 'cpu' },
    arms: {
      base: { rows: evalCount, rougeL: 0.4, exact: 0.2, passes: 1, ttftMsP50: 30, ttftMsP95: 60, decodeTokensPerSec: 12, memoryBytes: 100, loadMs: 10 },
      candidate: { rows: evalCount, rougeL: 0.7, exact: 0.5, passes: 2, ttftMsP50: 32, ttftMsP95: 64, decodeTokensPerSec: 12, memoryBytes: 100, loadMs: 10 },
    },
    counts: { functionalPasses: 2, lostPasses: 0, failures: 0 },
    decision: 'beats-controls',
    createdAt: '2027-01-01T00:00:00.000Z',
  };
}

const post = {
  datasetId: DATASET_ID,
  summary: { rows: evalCount, metrics: { exact: 0.5, rougeL: 0.7 }, scored: true, engine: 'bfi', artifactDigest: HEX },
  transcriptDigest: HEX,
};

function job(): TrainingJob {
  return {
    id: 'job-1', project_id: 3, dataset_id: DATASET_ID, base_model: 'qwen', lora_rank: 8, epochs: 1, batch_size: 1,
    learning_rate: 0.001, status: 'completed', current_epoch: 1,
    output_artifact_id: 'art-1', base_artifact_id: 'art-base',
    created_at: '2027-01-01T00:00:00Z', updated_at: '2027-01-01T00:00:00Z',
  };
}

function needsClientEval(): EvaluationResult {
  return {
    job_id: 'job-1', status: 'needs-client-eval', scored: false, score: null,
    engine: 'bfi', engines: ['bfi'], evalRows: evalCount, artifactDigest: HEX,
    traceId: 'trace-1', details: '', created_at: '2027-01-01T00:00:00Z',
  };
}

function Probe({ appendLog }: { appendLog: (message: string) => void }) {
  const evaluate = useJobEvaluation(appendLog);
  return <button onClick={() => void evaluate('job-1')}>evaluate</button>;
}

function setup(outcome: StudioLocalEvalOutcome, clientFakes: Record<string, unknown> = {}) {
  const logs: string[] = [];
  const evaluate: StudioLocalEvaluator['evaluate'] = vi.fn().mockResolvedValue(outcome);
  const client = {
    evaluateModel: vi.fn().mockResolvedValue(needsClientEval()),
    fetchTrainingJob: vi.fn().mockResolvedValue(job()),
    downloadDataset: vi.fn().mockResolvedValue(jsonl),
    postArtifactEval: vi.fn().mockResolvedValue({ evalId: 'eval-1', traceId: 'trace-1' }),
    ...clientFakes,
  };
  const host = makeTestHost({ client, engines: { ...makeTestHost().engines, localEvaluator: { evaluate } } });
  render(<ModelStudioHostProvider host={host}><Probe appendLog={(m) => logs.push(m)} /></ModelStudioHostProvider>);
  fireEvent.click(screen.getByRole('button'));
  return { logs, client, evaluate };
}

describe('useJobEvaluation needs-client-eval', () => {
  it('runs the host evaluator and posts the record it produced', async () => {
    const { logs, client, evaluate } = setup({ ok: true, record: record(), post });
    await vi.waitFor(() => expect(client.postArtifactEval).toHaveBeenCalled());
    expect(evaluate).toHaveBeenCalledWith(expect.objectContaining({
      jobId: 'job-1', artifactId: 'art-1', baseArtifactId: 'art-base', datasetId: DATASET_ID,
      engine: 'bfi', artifactDigest: HEX, seed: DATASET_ID, evalRatio: DEFAULT_EVAL_RATIO,
    }));
    const request = (evaluate as ReturnType<typeof vi.fn>).mock.calls[0]![0];
    expect(request.evalRows).toHaveLength(evalCount);
    expect(request.trainRows).toHaveLength(rows.length - evalCount);
    expect(request.datasetDigest).toMatch(/^[0-9a-f]{64}$/);
    expect(client.postArtifactEval).toHaveBeenCalledWith('art-1', post);
    expect(logs).toContain('aiTraining.logEvalLocalRunning');
    expect(logs).toContain('aiTraining.logEvalLocalPasses');
    expect(logs).toContain('aiTraining.logEvalLocalLostPasses');
    expect(logs).toContain('aiTraining.logEvalLocalDecisionPromote');
    expect(logs).toContain('aiTraining.logEvalLocalPosted');
  });

  it('runs on the custom split the server reports — its seed and ratio, not the build defaults', async () => {
    const custom = { seed: 'custom-seed', evalRatio: 0.25 };
    const customEvalCount = rows.filter((row) => splitOf(row, custom.seed, custom.evalRatio) === 'eval').length;
    const { evaluate } = setup({ ok: false, code: 'engine_unavailable' }, {
      evaluateModel: vi.fn().mockResolvedValue({ ...needsClientEval(), ...custom, evalRows: customEvalCount }),
    });
    await vi.waitFor(() => expect(evaluate).toHaveBeenCalled());
    const request = (evaluate as ReturnType<typeof vi.fn>).mock.calls[0]![0];
    expect(request.seed).toBe(custom.seed);
    expect(request.evalRatio).toBe(custom.evalRatio);
    expect(request.evalRows).toHaveLength(customEvalCount);
  });

  it('a host without a local evaluator is told it cannot score here', async () => {
    const logs: string[] = [];
    const evaluateModel = vi.fn().mockResolvedValue(needsClientEval());
    render(<ModelStudioHostProvider host={makeTestHost({ client: { evaluateModel } })}><Probe appendLog={(m) => logs.push(m)} /></ModelStudioHostProvider>);
    fireEvent.click(screen.getByRole('button'));
    await vi.waitFor(() => expect(logs).toContain('aiTraining.logEvalLocalUnsupported'));
  });

  it('refuses a dataset whose held-out split cannot be reproduced, before asking the evaluator', async () => {
    const { logs, evaluate } = setup({ ok: false, code: 'eval_overlap' }, {
      evaluateModel: vi.fn().mockResolvedValue({ ...needsClientEval(), evalRows: evalCount + 3 }),
    });
    await vi.waitFor(() => expect(logs).toContain('aiTraining.logEvalLocalRefusedSplit'));
    expect(evaluate).not.toHaveBeenCalled();
  });

  it('refuses a job that names no artifact or dataset', async () => {
    const { logs, evaluate } = setup({ ok: false, code: 'eval_overlap' }, {
      fetchTrainingJob: vi.fn().mockResolvedValue({ ...job(), output_artifact_id: null }),
    });
    await vi.waitFor(() => expect(logs).toContain('aiTraining.logEvalLocalRefusedJob'));
    expect(evaluate).not.toHaveBeenCalled();
  });

  it('logs the evaluator\'s refusal as its own sentence and posts nothing', async () => {
    const { logs, client } = setup({ ok: false, code: 'eval_overlap' });
    await vi.waitFor(() => expect(logs).toContain('aiTraining.logEvalLocalRefusedOverlap'));
    expect(client.postArtifactEval).not.toHaveBeenCalled();
  });

  it('regression: a server-scored job still logs its score and touches no evaluator', async () => {
    const logs: string[] = [];
    const evaluateModel = vi.fn().mockResolvedValue({
      job_id: 'job-1', status: 'scored', scored: true, score: 0.42, metrics: { rougeL: 0.42 }, rows: 4,
      engine: 'evermind-cloud', traceId: 't', details: 'Scored 4 rows.', created_at: '2027-01-01T00:00:00Z',
    });
    const evaluate = vi.fn();
    const host = makeTestHost({ client: { evaluateModel }, engines: { ...makeTestHost().engines, localEvaluator: { evaluate } } });
    render(<ModelStudioHostProvider host={host}><Probe appendLog={(m) => logs.push(m)} /></ModelStudioHostProvider>);
    fireEvent.click(screen.getByRole('button'));
    await vi.waitFor(() => expect(logs).toContain('aiTraining.logEvalScore'));
    expect(evaluate).not.toHaveBeenCalled();
  });
});

describe('local evaluation log keys', () => {
  it.each(['de', 'en', 'es', 'fr', 'zh'])('resolve in %s', (locale) => {
    const file = resolve(import.meta.dirname, '../../../../../frontend/src/i18n/messages', `${locale}.json`);
    const { aiTraining } = JSON.parse(readFileSync(file, 'utf8'));
    for (const key of [
      'logEvalLocalUnsupported', 'logEvalLocalRunning', 'logEvalLocalPasses', 'logEvalLocalLostPasses',
      'logEvalLocalFailures', 'logEvalLocalPosted',
      ...Object.values(LOCAL_EVAL_REFUSAL_KEYS), ...Object.values(LOCAL_EVAL_DECISION_KEYS),
    ]) {
      expect(aiTraining[key], `${locale}: aiTraining.${key}`).toBeTruthy();
    }
  });
});
