import { activeRunFor, type ActiveRun } from '@/lib/runTarget/activeRun';
import { cardWorkforceFor } from './cardWorkforce';
import { runDeclaresAgents, type LaunchedWorkforce } from './tabWorkforces';

/** `siteId`: the session app's card. Another card of the same project never answers for it. */
export function roomWorkforceFor(workspaceId: string | null, siteId?: string): LaunchedWorkforce | undefined {
  return workspaceId ? cardWorkforceFor(workspaceId, siteId) : undefined;
}

export function roomLaunchRun(workspaceId: string | null, siteId?: string): ActiveRun | undefined {
  const run = workspaceId ? activeRunFor(workspaceId, siteId) : undefined;
  return run && runDeclaresAgents(run.session) ? run : undefined;
}

/** The project each room session is bound to (set by the room's publisher, `useWorkforceRoomRuns`). */
const roomProjects = new Map<string, string | null>();

export function bindRoomProject(sessionId: string, projectId: string | null): () => void {
  roomProjects.set(sessionId, projectId);
  return () => {
    if (roomProjects.get(sessionId) === projectId) roomProjects.delete(sessionId);
  };
}

export const roomProjectOf = (sessionId: string): string | null => roomProjects.get(sessionId) ?? null;
