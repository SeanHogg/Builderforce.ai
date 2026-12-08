// No `'use client'`: this module exports a hook, not a component, so a directive marks no boundary (the `domainExtras.tsx` rule).

import { useCallback, useState } from 'react';
import type { CheckResult } from '@/lib/browserRuntime/projectChecks';
import { clearUnresolvedBuildFailures, evidenceSeq } from '@/lib/canvasBuildEvidence';
import { evaluatePreviewGate, type PreviewGateVerdict } from '@/lib/previewGate';
import type { WorkspaceId } from '@/lib/workspace/workspaceId';

/**
 * The workspace's preview gate: the last check results, whether "Block preview on failed
 * checks" is on, and the ONE verdict both the Run button and the agent's launch ask for.
 * Every ask goes through `evaluatePreviewGate`, which records the verdict it used.
 */
export function usePreviewGate(workspace: WorkspaceId) {
  const [checkResults, setCheckResults] = useState<CheckResult[] | null>(null);
  // When on, a run is hard-gated on the last check pass AND on any failed agent build —
  // "code must be good before it runs". When off, failures only warn while serving.
  const [gateRunOnChecks, setGateRunOnChecks] = useState(true);

  const evaluate = useCallback(
    (): PreviewGateVerdict => evaluatePreviewGate(workspace, checkResults, gateRunOnChecks),
    [workspace, checkResults, gateRunOnChecks],
  );

  /**
   * A Check is starting. Returns the function that publishes its results. A clean Check clears
   * every build failure recorded BEFORE it started (it builds the whole project, so it supersedes
   * them); one recorded while it ran is newer than its verdict and stays.
   */
  const beginCheck = useCallback(() => {
    const since = evidenceSeq();
    setCheckResults(null);
    return (results: CheckResult[]): void => {
      setCheckResults(results);
      if (results.every((result) => result.status !== 'fail')) clearUnresolvedBuildFailures(workspace, since);
    };
  }, [workspace]);

  return { checkResults, gateRunOnChecks, setGateRunOnChecks, evaluate, beginCheck };
}
