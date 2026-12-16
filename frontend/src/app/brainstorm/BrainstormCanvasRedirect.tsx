'use client';

import { CANVAS_NEW_ROUTE, CANVAS_ROUTE } from '@/lib/canvas/canvasHost';
import { useCallback, useEffect } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useAuth } from '@/lib/AuthContext';
import { creationSessionsApi } from '@/lib/builderforceApi';
import { openedBoardHref } from '@/lib/openedBoardHref';
import { legacyCreationHref } from '@/lib/canvas/legacyCreationRoute';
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
  const libraryHref = legacyCreationHref(CANVAS_ROUTE, '/brainstorm');
  const leaveForLibrary = useCallback(() => router.replace(libraryHref), [libraryHref, router]);
  const { report } = usePlanLimitWall({ onClose: leaveForLibrary });

  useEffect(() => {
    // Wait for the stored session, as `/create/new` does: before it is read, everyone looks
    // signed out, and a signed-in builder would be handed a guest board.
    if (!authReady) return undefined;
    let cancelled = false;
    const chatId = Number(searchParams.get('chat')) || null;
    const prompt = searchParams.get('prompt')?.trim() || '';
    const forward = (href: string) => {
      if (!cancelled) router.replace(legacyCreationHref(href, '/brainstorm'));
    };

    const open = async () => {
      if (chatId && hasTenant) {
        const result = await creationSessionsApi.openResource('chat', chatId);
        forward(openedBoardHref(result));
        return;
      }
      if (prompt) {
        // THE one start-a-session use case (`lib/canvas/startCreationSession.ts`).
        const { sessionId } = await startCreationSession({ prompt, isAuthenticated, hasTenant, surface: 'brain' });
        forward(openedBoardHref({ sessionId }));
        return;
      }
      forward(CANVAS_NEW_ROUTE);
    };

    void open().catch((error: unknown) => {
      if (cancelled) return;
      // A plan limit is the one failure worth a stop: say why, with the way up, as
      // `/create/new` and the dashboard do. Anything else lands in the library.
      if (!report(error)) router.replace(libraryHref);
    });
    return () => { cancelled = true; };
  }, [authReady, hasTenant, isAuthenticated, libraryHref, report, router, searchParams]);

  return null;
}
