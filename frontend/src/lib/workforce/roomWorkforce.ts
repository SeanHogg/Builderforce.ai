import { activeRunFor, type ActiveRun } from '@/lib/runTarget/activeRun';
import { runDeclaresAgents, workforceFor, type LaunchedWorkforce } from './tabWorkforces';

export function roomWorkforceFor(workspaceId: string | null): LaunchedWorkforce | undefined {
  return workspaceId ? workforceFor(workspaceId) : undefined;
}

export function roomLaunchRun(workspaceId: string | null): ActiveRun | undefined {
  const run = workspaceId ? activeRunFor(workspaceId) : undefined;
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
