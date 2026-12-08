/**
 * Which workforce a canvas ROOM shows, and which run it can launch one in.
 *
 * The room knows its board's project (the project card, `useCanvasEvermindProject`); the preview launches under the
 * session app's project. They name the same project when the board is an app, but a board can also lack the card. A
 * tab runs at most one browser application at a time (`browserRunTarget`), so when the project names none, the tab's
 * ONLY workforce (or run declaring agents) is the room's: never a guess between two.
 */
import { activeRunFor, activeRuns, type ActiveRun } from '@/lib/runTarget/activeRun';
import { launchedWorkforces, runDeclaresAgents, workforceFor, type LaunchedWorkforce } from './browserWorkforces';

const only = <T>(items: readonly T[]): T | undefined => (items.length === 1 ? items[0] : undefined);

/** The workforce the room shows: its project's, else the tab's only one. */
export function roomWorkforceFor(projectId: string | null): LaunchedWorkforce | undefined {
  return (projectId ? workforceFor(projectId) : undefined) ?? only(launchedWorkforces());
}

/** The run the room can launch its agents in: its project's, else the tab's only run whose manifest declares agents. */
export function roomLaunchRun(projectId: string | null): ActiveRun | undefined {
  const own = projectId ? activeRunFor(projectId) : undefined;
  if (own && runDeclaresAgents(own.session)) return own;
  return only(activeRuns().filter((run) => runDeclaresAgents(run.session)));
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
