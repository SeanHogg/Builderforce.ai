/**
 * The web chat's knowledge PreFetch (PRD 38 §3.1 "from any host"): THE browser port
 * (`@builderforce/knowledge-browser` `createBrowserKnowledgePrefetchPort`) over the web's
 * knowledge client, handed to each run through `prepareRun`, and the transcript's answer
 * chips routed to the canvas's `knowledge` surface (`knowledgeChipRoute.ts`).
 *
 * No `'use client'` of its own: only ever imported by client components.
 */

import { scanRunner } from '@builderforce/agent-tools/prefetch';
import { serverFileStore } from '@/lib/workspace/workspaceFileStore';
import { storeScanSource } from '@/lib/workspace/storeScanSource';
import { useCallback, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import type { TimelinePrefetch } from '@seanhogg/builderforce-brain-ui';
import type { BrainRunRequest } from '@seanhogg/builderforce-brain-embedded';
import {
  BROWSER_PREFETCH_CALIBRATION_KEY, browserKnowledgeIndex, createBrowserKnowledgePrefetchPort, localStorageCalibration,
} from '@builderforce/knowledge-browser';
import { indexRecallSource, reportingRecall, type RecallSource } from '@builderforce/agent-run';
import { recordedFailure } from '@/lib/reportError';
import { usePrefetchLabels } from '@/lib/brain/usePrefetchLabels';
import { createWebKnowledgeClient } from './webKnowledgeClient';
import { webChipHref } from './knowledgeChipRoute';

export interface WebKnowledgePrefetch {
  /** `useBrainConversation`'s `prepareRun`: the run's `prefetch` port when a project is in context. */
  prepareRun: () => Promise<Partial<BrainRunRequest>>;
  /** `<BrainTimeline prefetch>`: the answer rows' copy and their chips' router. */
  timelinePrefetch: TimelinePrefetch;
}

/** THE web PreFetch port for a project: the chat's, and the canvas's (PRD 51 D5), are the same one. */
export function webKnowledgePrefetchPort(projectId: number | null, packIds?: readonly string[]) {
  return projectId == null ? null : createBrowserKnowledgePrefetchPort({
    client: createWebKnowledgeClient(projectId),
    scan: scanRunner(() => storeScanSource(serverFileStore(projectId))),
    calibration: localStorageCalibration(BROWSER_PREFETCH_CALIBRATION_KEY),
    ...(packIds ? { packIds } : {}),
    report: stalePackSelectionReport,
  });
}

/** A selection naming no pack of the project any more recalls every pack - REPORTED, never silent. */
const stalePackSelectionReport = recordedFailure('The selected knowledge packs no longer exist; recalling every pack', undefined);

/**
 * THE web run's knowledge recall port for a project (OWN-G010): the same browser knowledge index
 * `knowledge.ask` answers from, read into the run's context pack once, before turn 1. A failed recall is
 * REPORTED (`recordedFailure` → the background-failure report) and answers no knowledge.
 * `packIds` (the canvas Evermind's pack picker) narrows the packs the index merges; empty/absent ⇒ every project pack.
 */
export function webKnowledgeRecallSource(projectId: number | null, packIds?: readonly string[]): RecallSource | null {
  if (projectId == null) return null;
  const client = createWebKnowledgeClient(projectId);
  return reportingRecall(
    indexRecallSource(() => browserKnowledgeIndex(client, { packIds, report: stalePackSelectionReport })),
    recordedFailure('Recalling the project knowledge for the run', undefined),
  );
}

export function useWebKnowledgePrefetch(projectId: number | null): WebKnowledgePrefetch {
  const router = useRouter();
  const { labels, labelOf } = usePrefetchLabels();
  const port = useMemo(() => webKnowledgePrefetchPort(projectId), [projectId]);
  const recall = useMemo(() => webKnowledgeRecallSource(projectId), [projectId]);
  const prepareRun = useCallback(async (): Promise<Partial<BrainRunRequest>> => ({
    ...(port ? { prefetch: port } : {}),
    ...(recall ? { recall } : {}),
  }), [port, recall]);
  const timelinePrefetch = useMemo<TimelinePrefetch>(() => ({
    labels,
    labelOf,
    onChip: (chip) => {
      const href = webChipHref(chip, projectId);
      if (href) router.push(href);
    },
  }), [labels, labelOf, projectId, router]);
  return { prepareRun, timelinePrefetch };
}
