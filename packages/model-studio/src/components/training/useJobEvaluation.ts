/** Evaluate a completed training job on the server and log what it scored — or that nothing scored it. */
import { useCallback } from 'react';
import { useStudioHost, useStudioT } from '../../host/ModelStudioHost';

export function useJobEvaluation(appendLog: (message: string) => void) {
  const t = useStudioT('aiTraining');
  const { client, errorText } = useStudioHost();
  return useCallback(async (jobId: string) => {
    appendLog(t('logEvaluating', { id: jobId }));
    try {
      const result = await client.evaluateModel(jobId);
      if (result.status === 'needs-client-eval') {
        appendLog(t('logEvalNeedsClient', { engine: result.engine }));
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
  }, [appendLog, client, errorText, t]);
}
