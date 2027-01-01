/** Evaluate a completed training job on the server and log what it scored — or that nothing scored it. */
import { useCallback } from 'react';
import { sha256Hex } from '@seanhogg/builderforce-memory/retrieval';
import { useStudioHost, useStudioT } from '../../host/ModelStudioHost';
import type { EvaluationResult } from '../../types';
import { buildLocalEvalPlan } from './localEvalPlan';
import { LOCAL_EVAL_DECISION_KEYS, LOCAL_EVAL_REFUSAL_KEYS } from './localEvalLogKeys';

export function useJobEvaluation(appendLog: (message: string) => void) {
  const t = useStudioT('aiTraining');
  const { client, errorText, engines } = useStudioHost();

  /**
   * The `needs-client-eval` path: a format only a local engine runs (GGUF, base+LoRA) is scored on
   * the device through the host's injected evaluator (`engines.localEvaluator`), and the resulting
   * record is posted to the client-eval route. A host without one is told so, plainly.
   */
  const evaluateLocally = useCallback(async (jobId: string, result: EvaluationResult) => {
    const evaluator = engines.localEvaluator;
    if (!evaluator) {
      appendLog(t('logEvalLocalUnsupported', { engine: result.engine }));
      return;
    }
    const job = await client.fetchTrainingJob(jobId);
    const artifactId = job.output_artifact_id ?? undefined;
    const datasetId = job.dataset_id ?? undefined;
    if (!artifactId || !datasetId) {
      appendLog(t(LOCAL_EVAL_REFUSAL_KEYS.job_incomplete));
      return;
    }
    const jsonl = await client.downloadDataset(datasetId);
    const plan = buildLocalEvalPlan(jsonl, datasetId, typeof result.evalRows === 'number' ? result.evalRows : Number.NaN, { seed: result.seed, evalRatio: result.evalRatio });
    if (!plan.ok) {
      appendLog(t(LOCAL_EVAL_REFUSAL_KEYS[plan.code]));
      return;
    }
    appendLog(t('logEvalLocalRunning', { rows: plan.evalRows.length, engine: result.engine }));
    const outcome = await evaluator.evaluate({
      jobId,
      artifactId,
      baseArtifactId: job.base_artifact_id ?? null,
      datasetId,
      datasetDigest: sha256Hex(jsonl),
      seed: plan.seed,
      evalRatio: plan.evalRatio,
      evalRows: plan.evalRows,
      trainRows: plan.trainRows,
      engine: result.engine,
      artifactDigest: result.artifactDigest ?? '',
      traceId: result.traceId,
    });
    if (!outcome.ok) {
      appendLog(t(LOCAL_EVAL_REFUSAL_KEYS[outcome.code], { detail: outcome.detail ?? '' }));
      return;
    }
    const { record, post } = outcome;
    const posted = await client.postArtifactEval(artifactId, post);
    appendLog(t('logEvalResults'));
    if (post.summary.scored) {
      if (post.summary.metrics.rougeL !== undefined) appendLog(t('logEvalScore', { value: (post.summary.metrics.rougeL * 100).toFixed(1) }));
      if (post.summary.metrics.exact !== undefined) appendLog(t('logEvalExact', { value: (post.summary.metrics.exact * 100).toFixed(1) }));
    }
    appendLog(t('logEvalRows', { rows: post.summary.rows, engine: post.summary.engine }));
    appendLog(t('logEvalLocalPasses', { passes: record.counts.functionalPasses }));
    appendLog(t('logEvalLocalLostPasses', { lost: record.counts.lostPasses }));
    if (record.counts.failures > 0) appendLog(t('logEvalLocalFailures', { count: record.counts.failures }));
    appendLog(t(LOCAL_EVAL_DECISION_KEYS[record.decision]));
    appendLog(t('logEvalLocalPosted', { id: posted.evalId ?? '' }));
  }, [appendLog, client, engines, t]);

  return useCallback(async (jobId: string) => {
    appendLog(t('logEvaluating', { id: jobId }));
    try {
      const result = await client.evaluateModel(jobId);
      if (result.status === 'needs-client-eval') {
        await evaluateLocally(jobId, result);
        return;
      }
      if (!result.scored || result.score === null) {
        // Nothing scored: say so — never print a stand-in number.
        appendLog(t('logEvalNotScored', { details: result.details }));
        return;
      }
      appendLog(t('logEvalResults'));
      appendLog(t('logEvalScore', { value: (result.score * 100).toFixed(1) }));
      if (result.metrics?.exact !== undefined) appendLog(t('logEvalExact', { value: (result.metrics.exact * 100).toFixed(1) }));
      if (result.metrics?.perplexity !== undefined) appendLog(t('logEvalPerplexity', { value: result.metrics.perplexity.toFixed(2) }));
      appendLog(t('logEvalRows', { rows: result.rows ?? 0, engine: result.engine }));
      appendLog(t('logEvalDetails', { details: result.details }));
    } catch (e) {
      // Through the host's errorText: a coded failure (a Viewer's `roleRequired`) is told in the reader's language.
      appendLog(t('logEvalFailed', { error: errorText(e) || t('errUnknown') }));
    }
  }, [appendLog, client, errorText, evaluateLocally, t]);
}
