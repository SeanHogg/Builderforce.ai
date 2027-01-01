import { useEffect, useRef } from 'react';
import { useTranslations } from 'next-intl';
import { useBoardSyncOutcome } from '@/components/canvas/useBoardSyncOutcome';
import { useLatestCallback } from '@/hooks/useLatestCallback';
import { noteSessionHeld } from '@/lib/activeCanvasSyncStatus';
import type { AwaitingServer, ServerHold } from '@/lib/canvas/awaitingServer';
import { mayPushBoards } from '@/lib/localFirst/syncPushRole';
import { useCanvasSessionFacts } from '../chrome/canvasSessionContext';

const ignoreAccepted = () => undefined;

/** Why the server cannot be asked about the open session; null when it can, and for a draft, which has no server behind it. */
export function useAwaitingServer(serverHold: ServerHold): AwaitingServer | null {
  const { sessionId, persistence } = useCanvasSessionFacts();
  const onServer = persistence === 'server';
  const unsaved = onServer && serverHold === 'saving';
  const { planLimited } = useBoardSyncOutcome(sessionId, unsaved, ignoreAccepted);
  useEffect(() => { if (onServer) noteSessionHeld(sessionId, serverHold === 'held'); }, [onServer, serverHold, sessionId]);
  if (!onServer || serverHold === 'held') return null;
  return unsaved && (planLimited || !mayPushBoards()) ? 'refused' : serverHold;
}

/** The same as a sentence, for a surface that shows it in place of what it would have asked the server for. */
export function useAwaitingServerText(awaiting: AwaitingServer | null | undefined): string | null {
  const t = useTranslations('creationCanvas.awaitingServer');
  return awaiting ? t(awaiting) : null;
}

/** Loads what an OPEN panel could not ask for, once the server holds the session. */
export function useLoadOnceHeld(open: boolean, awaiting: boolean, load: () => void): void {
  const owed = useRef(false);
  const loadNow = useLatestCallback(load);
  useEffect(() => {
    const due = open && !awaiting && owed.current;
    owed.current = open && awaiting;
    if (due) loadNow();
  }, [awaiting, loadNow, open]);
}
