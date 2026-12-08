/**
 * The room shows the workforce: while the canvas's project has a launched workforce in this tab, each of its agents'
 * state is published under `agentRunKey(sessionId, agentId)` — the cell the room's stations read (`agentStation.tsx`) —
 * and cleared when the workforce stops or the canvas goes away.
 *
 * The canvas's `sessionId` is the room's session; the project is the one the canvas is connected to (`evermindProjectId`),
 * the same key the preview's Agents view launches under (`browserWorkforces.ts`).
 */
import { useEffect } from 'react';
import { subscribeWorkforces, workforceFor } from '@/lib/workforce/browserWorkforces';
import { publishWorkforceRuns } from '@/lib/workforce/publishWorkforceRuns';

export function useWorkforceRoomRuns(sessionId: string, projectId: number | null): void {
  useEffect(() => {
    if (projectId == null) return undefined;
    const key = String(projectId);
    let bound: { launched: NonNullable<ReturnType<typeof workforceFor>>; stop: () => void } | null = null;
    const sync = () => {
      const current = workforceFor(key);
      if (bound?.launched === current) return;
      bound?.stop();
      bound = current ? { launched: current, stop: publishWorkforceRuns(current, sessionId) } : null;
    };
    sync();
    const off = subscribeWorkforces(sync);
    return () => {
      off();
      bound?.stop();
      bound = null;
    };
  }, [sessionId, projectId]);
}
