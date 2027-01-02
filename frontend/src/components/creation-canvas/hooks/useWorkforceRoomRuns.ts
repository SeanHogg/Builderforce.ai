/**
 * The room shows the workforce: while the canvas's project has a launched workforce in this tab, each of its agents'
 * state is published under `agentRunKey(sessionId, agentId)` — the cell the room's stations read (`agentStation.tsx`) —
 * and cleared when the workforce stops or the canvas goes away.
 *
 * The workspace ID is the selected session app’s runtime key, and `siteId` its card: a copied card has the same key, and its
 * workforce is not this one's.
 */
import { useEffect } from 'react';
import { subscribeCardWorkforces } from '@/lib/workforce/cardWorkforce';
import { publishWorkforceRuns } from '@/lib/workforce/publishWorkforceRuns';
import { bindRoomProject, roomWorkforceFor } from '@/lib/workforce/roomWorkforce';

export function useWorkforceRoomRuns(sessionId: string, projectId: string | null, siteId?: string): void {
  useEffect(() => {
    const key = projectId;
    const unbind = bindRoomProject(sessionId, key);
    let bound: { launched: NonNullable<ReturnType<typeof roomWorkforceFor>>; stop: () => void } | null = null;
    const sync = () => {
      const current = roomWorkforceFor(key, siteId);
      if (bound?.launched === current) return;
      bound?.stop();
      bound = current ? { launched: current, stop: publishWorkforceRuns(current, sessionId) } : null;
    };
    sync();
    const off = subscribeCardWorkforces(sync);
    return () => {
      off();
      bound?.stop();
      bound = null;
      unbind();
    };
  }, [sessionId, projectId, siteId]);
}
