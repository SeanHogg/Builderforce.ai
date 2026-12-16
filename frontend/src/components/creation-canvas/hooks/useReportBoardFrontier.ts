/** Tell the server the open board's arc stage when it changes (`boardFrontierReport`). */
import { useEffect } from 'react';
import type { ReadinessNode } from '@/lib/canvasPhaseReadiness';
import { boardFrontierReporter, type BoardFrontierReporter } from '@/lib/canvas/boardFrontierReport';
import { useBrowserOnline } from '@/hooks/useBrowserOnline';
import { useLatestRef } from './useLatestRef';

export interface ReportBoardFrontierInput {
  sessionId: string;
  nodes: readonly ReadinessNode[];
  /** The board is loaded, the server holds it and has said what this person's role is. */
  enabled: boolean;
  /**
   * The open has reconciled with the server: what is on screen is at least as new as the server's
   * board. Until then the screen may be a stale replica, whose stage could move the server's backward.
   */
  reconciled: boolean;
  /** Whether the CURRENT role can edit; read at send time, never captured. */
  canEdit: boolean;
  reporter?: BoardFrontierReporter;
}

/**
 * On open (the heal, once the open has reconciled) and on every edit that moves the stage, debounced
 * with the autosave's 300 ms. A send skipped offline is re-armed when the browser comes back online
 * (`useBrowserOnline`). A viewer never sends: `canEdit` is read through a latest-value ref when the
 * send happens.
 */
export function useReportBoardFrontier({ sessionId, nodes, enabled, reconciled, canEdit, reporter = boardFrontierReporter }: ReportBoardFrontierInput): void {
  const canEditRef = useLatestRef(canEdit);
  const online = useBrowserOnline();
  useEffect(() => { reporter.forget(sessionId); }, [reporter, sessionId]);
  useEffect(() => {
    if (!enabled || !reconciled || !online) return undefined;
    const handle = window.setTimeout(() => reporter.report(sessionId, nodes, () => canEditRef.current), 300);
    return () => window.clearTimeout(handle);
  }, [canEditRef, enabled, nodes, online, reconciled, reporter, sessionId]);
}
