/** The session's action journal (the Brain's runtime facts live on the shared run trace). */
import { useCallback, useEffect, useMemo } from 'react';
import { sessionCanvasJournal, writeStoredJournal } from '@/lib/canvasJournalStore';
import { usePolledResource } from '@/hooks/usePolledResource';
import { useLatestRef } from './useLatestRef';

export interface UseCanvasBrainRuntimeDeps {
  sessionId: string;
}

export function useCanvasBrainRuntime({ sessionId }: UseCanvasBrainRuntimeDeps) {
  /**
   * PRESENTATION AND FOLLOW ARE SHELL STATE NOW.
   *
   * Both used to be `useState` here, which meant leaving the board ended the
   * presentation and dropped whoever you were following — so "let me show you
   * the delivery numbers" was a way to END the thing you were doing. They live on
   * the live session, which outlives every navigation; the local fallbacks below
   * keep the board working on surfaces with no session provider (the embed tree,
   * and the tests, which mount the canvas bare).
   */
  /**
   * The action journal for THIS board — see `canvasActionJournal`. A ref rather
   * than state: recording an action must never re-render the canvas, or the act
   * of observing the board would change what is being observed. The journal itself is
   * the BOARD's, not this mount's (`sessionCanvasJournal`): a turn that outlives a
   * remount closes its span on the same object the next report reads.
   */
  const journal = useMemo(() => sessionCanvasJournal(sessionId), [sessionId]);
  const journalRef = useLatestRef(journal);
  /**
   * The tail of the journal, in the shape a defect carries it.
   *
   * ── WHY THIS EXISTS ──────────────────────────────────────────────────────────
   * The journal already recorded exactly what a bug report needs — ordered actions
   * with durations, failures, and the ones that started and never finished — and it
   * lived only in this ref, capped at 240 entries and gone on reload. So by the time
   * anyone filed the report, the three steps that explain it no longer existed
   * anywhere. Attaching it to the defect is what makes "it did this a moment ago" a
   * reproducible claim rather than a memory.
   *
   * The FAILURES and the stalls are hoisted to the front: a twenty-row list where the
   * one red row is in the middle gets skimmed past, and that row is the report.
   */
  /**
   * Keep the journal across a reload, and flush it before the tab goes away.
   *
   * Hydrate once per session id; flush on a slow interval and on `pagehide` (which
   * fires for a reload, a navigation and a bfcache eviction, where `unload` does
   * not). Writing on every recorded action would put a storage write in the path of
   * every tool call, and the whole point of the journal is that observing the board
   * does not change it.
   */
  // The slow flush, on the one polling primitive (a hidden tab's journal still changes, so it keeps beating).
  usePolledResource(() => writeStoredJournal(sessionId, journal.entries()), {
    intervalMs: 15_000, immediate: false, pauseWhenHidden: false, backoffOnError: false,
  });
  useEffect(() => {
    // Hydrated once per page by `sessionCanvasJournal`; this mount only keeps it flushed.
    const flush = () => writeStoredJournal(sessionId, journal.entries());
    window.addEventListener('pagehide', flush);
    return () => {
      window.removeEventListener('pagehide', flush);
      flush();
    };
  }, [sessionId, journal]);

  const recentJournalEvidence = useCallback((limit = 12) => {
    const entries = journal.entries();
    const notable = entries.filter((entry) => entry.ok === false || entry.durationMs == null);
    const recent = entries.slice(-limit);
    return [...notable, ...recent.filter((entry) => !notable.includes(entry))]
      .slice(0, limit)
      .map((entry) => ({
        at: entry.at, kind: entry.kind, label: entry.label,
        ...(entry.detail ? { detail: entry.detail.slice(0, 300) } : {}),
        ...(entry.ok != null ? { ok: entry.ok } : {}),
        ...(entry.durationMs != null ? { durationMs: entry.durationMs } : {}),
      }));
  }, [journal]);
  return { journalRef, recentJournalEvidence };
}
