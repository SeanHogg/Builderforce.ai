/**
 * The room shows the workforce: while the canvas's project has a launched workforce in this tab, each of its agents'
 * state is published under `agentRunKey(sessionId, agentId)` — the cell the room's stations read (`agentStation.tsx`) —
 * and cleared when the workforce stops or the canvas goes away.
 *
 * The canvas's `sessionId` is the room's session; the project is the one the canvas is connected to (`evermindProjectId`),
 * else the session app's own workspace.
 * Which workforce that is — the project's, else the tab's only one — is `roomWorkforce.ts`, which the stations read too.
 */
import { useEffect } from 'react';
import { subscribeWorkforces } from '@/lib/workforce/browserWorkforces';
import { publishWorkforceRuns } from '@/lib/workforce/publishWorkforceRuns';
import { bindRoomProject, roomWorkforceFor } from '@/lib/workforce/roomWorkforce';

export function useWorkforceRoomRuns(sessionId: string, projectId: string | null): void {
  useEffect(() => {
    const key = projectId;
    const unbind = bindRoomProject(sessionId, key);
    let bound: { launched: NonNullable<ReturnType<typeof roomWorkforceFor>>; stop: () => void } | null = null;
    const sync = () => {
      const current = roomWorkforceFor(key);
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
      unbind();
    };
  }, [sessionId, projectId]);
}
