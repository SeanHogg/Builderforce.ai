// No `'use client'`: this module exports a hook, not a component, so a directive marks no boundary (the `domainExtras.tsx` rule).

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useOptionalAuth } from '@/lib/AuthContext';
import { useViewerSession } from '@/lib/viewerSession';
import { useGuestComposer } from '@/lib/brain/hooks/useGuestComposer';
import { faultMessage } from '@/lib/apiClient';
import { leaveForBoard } from '@/lib/canvas/leaveForBoard';
import { startCreationSession } from '@/lib/canvas/startCreationSession';
import { usePlanLimitWall } from '@/components/usePlanLimitWall';
import { canvasBoardHref } from '@/lib/canvas/canvasHost';
import { isBrowserOnline } from '@/hooks/useBrowserOnline';

/** Start a session from the canvas library's composer and open the App panel on its board. */
export function useStartCanvasSession(failedMessage: string) {
  const router = useRouter();
  // The canvas tree has no AuthProvider in every host: the viewer session answers either way, and a
  // person-level web session (`isAuthenticated`) exists only where the provider does.
  const { ready: authReady, hasTenant } = useViewerSession();
  const isAuthenticated = useOptionalAuth()?.isAuthenticated ?? false;
  const firstTurn = useGuestComposer();
  const composer = isAuthenticated
    ? { ...firstTurn, signedIn: true, account: { projectId: null } }
    : firstTurn;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { report: reportPlanLimit } = usePlanLimitWall();
  /** A prompt sent before the session was known — run once `authReady` arrives. */
  const queuedRef = useRef<string | null>(null);

  const run = useCallback(async (prompt: string) => {
    try {
      const started = startCreationSession({ prompt, mode: composer.chatMode, isAuthenticated, hasTenant, surface: 'canvas' });
      // A fresh board made offline has no server page yet: the device shell opens it from the replica.
      const left = await leaveForBoard(started, ({ sessionId }) => router.push(canvasBoardHref(sessionId, isBrowserOnline(), new URLSearchParams({ surface: 'app', starter: 'designer' }))));
      if (!left) setBusy(false);
    } catch (cause) {
      if (!reportPlanLimit(cause)) setError(faultMessage(cause, failedMessage));
      setBusy(false);
    }
  }, [reportPlanLimit, failedMessage, hasTenant, isAuthenticated, router, composer.chatMode]);

  const start = useCallback((prompt: string) => {
    setBusy(true);
    setError(null);
    if (authReady) { void run(prompt); return; }
    queuedRef.current = prompt;
  }, [authReady, run]);

  useEffect(() => {
    const queued = queuedRef.current;
    if (!authReady || queued === null) return;
    queuedRef.current = null;
    void run(queued);
  }, [authReady, run]);

  return { start, busy, error, composer };
}
