'use client';

import { CANVAS_LIBRARY_PATH, CANVAS_NEW_ROUTE } from '@/lib/canvas/canvasHost';
import { useCallback, useEffect, useRef } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useAuth } from '@/lib/AuthContext';
import { creationSessionsApi } from '@/lib/builderforceApi';
import { openedBoardHref } from '@/lib/openedBoardHref';
import { legacyCreationHref } from '@/lib/canvas/legacyCreationRoute';
import { leaveForBoard } from '@/lib/canvas/leaveForBoard';
import { startCreationSession } from '@/lib/canvas/startCreationSession';
import { usePlanLimitWall } from '@/components/usePlanLimitWall';

/**
 * Compatibility adapter for `/brainstorm`: Brain conversations now live on
 * Creation Canvas. This one cannot be a server `retiredRoute()` — the
 * destination is not a function of the URL, it has to OPEN a canvas session
 * first, which needs the visitor's session.
 */
export function BrainstormCanvasRedirect() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { authReady, isAuthenticated, hasTenant } = useAuth();
  const libraryHref = legacyCreationHref(CANVAS_LIBRARY_PATH,'/brainstorm');
  const leaveForLibrary = useCallback(() => router.replace(libraryHref), [libraryHref, router]);
  const { report } = usePlanLimitWall({ onClose: leaveForLibrary });
  const started = useRef(false);

  useEffect(() => {
    // Wait for the stored session, as `/create/new` does: before it is read, everyone looks
    // signed out, and a signed-in builder would be handed a guest board.
    // Once: a re-run while the first board is being written would make a second one.
    if (!authReady || started.current) return;
    started.current = true;
    const chatId = Number(searchParams.get('chat')) || null;
    const prompt = searchParams.get('prompt')?.trim() || '';

    /** Where this link leads now. */
    const open = async (): Promise<string> => {
      if (chatId && hasTenant) return openedBoardHref(await creationSessionsApi.openResource('chat', chatId));
      if (!prompt) return CANVAS_NEW_ROUTE;
      // THE one start-a-session use case (`lib/canvas/startCreationSession.ts`).
      return openedBoardHref(await startCreationSession({ prompt, isAuthenticated, hasTenant, surface: 'brain' }));
    };

    // A plan limit is the one failure worth a stop: say why, with the way up, as
    // `/create/new` and the dashboard do. Anything else lands in the library.
    const opened = open().catch((error: unknown) => (report(error) ? null : CANVAS_LIBRARY_PATH));
    // Not cancelled on unmount or re-run: `leaveForBoard` leaves alone someone who has gone elsewhere.
    void leaveForBoard(opened, (href) => { if (href) router.replace(legacyCreationHref(href, '/brainstorm')); });
  }, [authReady, hasTenant, isAuthenticated, report, router, searchParams]);

  return null;
}
