import { useCallback } from 'react';
import { newBrainRunRef } from '@builderforce/agent-run';
import { useWebKnowledgePrefetch } from '@/lib/knowledge/useWebKnowledgePrefetch';
import { reportWebRunOutcome } from '@/lib/brain/webRunOutcome';
import type { useBrainActions } from '@/lib/brain';

/**
 * What the web Brain adds to each run at its start (extracted from `useBrainPanelController`): the project-knowledge PreFetch
 * (`/review`, `/graph` and knowledge questions about the project in context, PRD 38 §3.1), the entry point it declares, a fresh run
 * ref and the report port for the run's outcome record. `timelinePrefetch` is the same PreFetch's rows for the transcript.
 */
export function useBrainPanelRunPreparation(
  ctxProjectId: number | null,
  wireToolNames: ReturnType<typeof useBrainActions>['wireToolNames'],
) {
  const { prepareRun: prefetchRun, timelinePrefetch } = useWebKnowledgePrefetch(ctxProjectId);
  const prepareRun = useCallback(
    async () => ({ ...(await prefetchRun()), runId: newBrainRunRef(), entryPoint: 'web' as const, reportRunRecord: reportWebRunOutcome, wireToolNames }),
    [prefetchRun, wireToolNames],
  );
  return { prepareRun, timelinePrefetch };
}
