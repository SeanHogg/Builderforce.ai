/** Which session this window is in, for a chat with no board around it: asked of the host, and again whenever the window goes to another one. */
import { useEffect, useState } from 'react';
import { OPEN_SESSION_FRAME } from '../../../src/panels/bridgeProtocol';
import { onHostMessage, request } from '../bridge/vscodeBridge';

export interface OpenSession {
  id: string;
  title: string;
  /** False for a draft on this device. */
  durable: boolean;
}

/** `asking`: for a moment only. `unreachable`: the workspace could not be asked. Null: none is open. */
export type OpenSessionReading = OpenSession | 'asking' | 'unreachable' | null;

/** `wanted` false: nothing is asked. `tenantId`: the workspace it is asked of. */
export function useOpenSession(wanted: boolean, tenantId: number | undefined): OpenSessionReading {
  const [reading, setReading] = useState<OpenSessionReading>('asking');
  useEffect(() => {
    if (!wanted) return;
    // Only the last answer counts: the window may move on while one is on its way.
    let last = 0;
    const ask = () => {
      const asked = ++last;
      const settle = (next: OpenSessionReading) => { if (asked === last) setReading(next); };
      setReading('asking');
      request<OpenSession | null>('session.open').then(settle, (error: unknown) => {
        console.warn('[chat] The open session could not be read', error);
        settle('unreachable');
      });
    };
    ask();
    const off = onHostMessage(OPEN_SESSION_FRAME, ask);
    return () => { last += 1; off(); };
  }, [wanted, tenantId]);
  return reading;
}
