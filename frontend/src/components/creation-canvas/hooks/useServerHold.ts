import { useCallback, useState } from 'react';
import type { AwaitingServer, ServerHold } from '@/lib/canvas/awaitingServer';

/** What this device's own record of the create says, beside what is known already: it does not outweigh the server's "not yours to read". */
function afterCreate(was: ServerHold, accepted: boolean): ServerHold {
  if (accepted) return was === 'unreadable' ? was : 'held';
  return was === 'held' || was === 'opening' || was === 'unopened' ? 'saving' : was;
}

/**
 * Whether the server holds the open session, as the board's open and its read-ins find out. Kept per session: another session starts
 * as not held, and a late answer about the one left behind never counts for it.
 */
export function useServerHold(sessionId: string) {
  const [holds, setHolds] = useState<Readonly<Record<string, ServerHold>>>({});
  const note = useCallback((next: (was: ServerHold) => ServerHold) => setHolds((current) => {
    const was = current[sessionId] ?? 'opening';
    const now = next(was);
    return now === was ? current : { ...current, [sessionId]: now };
  }), [sessionId]);
  /** Whether the create of the board on this device is known to be accepted. */
  const setServerReady = useCallback((accepted: boolean) => note((was) => afterCreate(was, accepted)), [note]);
  /** The server gave the board just now. */
  const noteServerGave = useCallback(() => note(() => 'held'), [note]);
  const noteOpenFailed = useCallback((why: Extract<AwaitingServer, 'unreadable' | 'unreachable' | 'unopened'>) => note(() => why), [note]);
  return { serverHold: holds[sessionId] ?? 'opening', setServerReady, noteServerGave, noteOpenFailed } as const;
}
