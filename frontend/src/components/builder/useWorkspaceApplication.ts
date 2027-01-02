// No `'use client'`: this module exports a hook, not a component, so a directive marks no boundary (the `domainExtras.tsx` rule).

import { useEffect, useMemo } from 'react';
import { recordBuildFailure } from '@/lib/buildDiagnostics';
import { recordedFailure } from '@/lib/reportError';
import type { RunLog } from '@/lib/runLog';
import { applicationPreviewOf } from '@/lib/runTarget/previewService';
import { servicesPhase } from '@/lib/runTarget/runPhase';
import { createRunProgressFanout } from '@/lib/runTarget/runProgress';
import { runDeclaresAgents, runStopped } from '@/lib/workforce/tabWorkforces';
import type { WorkspaceFileStore } from '@/lib/workspace/workspaceFileStore';
import { useRunStageNarration } from './runStageNarration';
import { createServiceFailureTracker, failureWithOutput, narrateServiceFailures, readServiceFailures, type ServiceFailureWithOutput } from './serviceFailures';
import type { PreviewSetters } from './usePreviewState';
import { createWorkspaceApplication } from './workspaceApplication';

/**
 * The workspace's application (`createWorkspaceApplication`) for as long as the workspace is open: what its session does is
 * written to the preview, its failed services go to Problems and the terminal, and it is let go of with the workspace.
 */
export function useWorkspaceApplication({ store, siteId, log, setPhase, setStep, setPreviewUrl, setManifestPreview, setHasAgents }: PreviewSetters & {
  store: WorkspaceFileStore;
  siteId: string | undefined;
  log: RunLog;
}) {
  // The session callback is built once per store; the terminal narration is the current `log`'s (the effect below).
  const { application, serviceFailures, failureNarrators, stages } = useMemo(() => {
    const tracker = createServiceFailureTracker();
    const narrators = new Set<(failed: ServiceFailureWithOutput[]) => void>();
    // The run's stages: ONE source for the preview's step list and the terminal's lines (`useRunStageNarration`).
    const fanout = createRunProgressFanout();
    return { serviceFailures: tracker, failureNarrators: narrators, stages: fanout, application: createWorkspaceApplication(store, session => {
      const services = session?.services() ?? [];
      // A failed service is why the preview stopped: it goes to Problems (and so the stopped card and
      // Fix with Brain) and to the terminal, which the stopped card points at.
      // Each failure carries the service's last output lines (npm's own error); recorded causes first, in report order.
      void readServiceFailures(tracker, session, services).then((failed) => {
        for (const [reported, lines] of failed) recordBuildFailure(store.id, failureWithOutput(reported.failure, lines));
        narrators.forEach((narrate) => narrate(failed));
      });
      const running = !!session && !runStopped(session);
      const preview = running ? applicationPreviewOf(services) : null;
      setPreviewUrl(preview?.url);
      setManifestPreview(preview?.phase ?? null);
      // The step is the stages' (the run target reports each service's): a state change does not reset it.
      setHasAgents(running && runDeclaresAgents(session));
      setPhase(running ? servicesPhase(services) : 'idle');
    }, { openProgress: fanout.begin, ...(siteId !== undefined && { siteId }) }) };
  }, [store, siteId, setPhase, setPreviewUrl, setManifestPreview, setHasAgents]);
  useRunStageNarration(stages, log, setStep);
  useEffect(() => {
    // A service whose output already streamed to the terminal is not reprinted under its failure.
    const narrate = (failed: ServiceFailureWithOutput[]) => narrateServiceFailures(log, failed, stages.streamed);
    failureNarrators.add(narrate);
    return () => { failureNarrators.delete(narrate); };
  }, [failureNarrators, log, stages]);
  useEffect(() => () => {
    void application.detach().catch(recordedFailure('Releasing the Studio application', undefined));
  }, [application]);
  return { application, serviceFailures, stages };
}
