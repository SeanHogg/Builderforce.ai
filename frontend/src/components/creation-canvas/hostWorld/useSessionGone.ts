import { useEffect, useRef } from 'react';
import { isSessionGone, type SessionStep, type WorldSessions } from '@builderforce/knowledge-graph-view';

/**
 * Tells that this session was archived or deleted in this World while it was entered. Nothing in a host's page changes its address, which
 * says it on the web. What was done before it was entered says nothing: it may have been restored elsewhere since.
 */
export function useSessionGone(sessions: WorldSessions | null, sessionId: string | undefined, onGone: (sessionId: string) => void): void {
  const desk = sessions?.manage?.desk;
  const entered = useRef<{ id: string; known: WeakSet<SessionStep> } | null>(null);
  useEffect(() => {
    if (sessionId === undefined) entered.current = null;
    if (sessionId === undefined || !desk) return;
    const before = entered.current, known = before?.id === sessionId ? before.known : new WeakSet<SessionStep>(desk.state.steps);
    entered.current = { id: sessionId, known };
    const look = () => {
      const since = desk.state.steps.filter((step) => !known.has(step));
      for (const step of since) known.add(step);
      if (isSessionGone(since, sessionId)) onGone(sessionId);
    };
    // The sessions may have been out of reach for a moment.
    look();
    return desk.subscribe(look);
  }, [desk, onGone, sessionId]);
}
