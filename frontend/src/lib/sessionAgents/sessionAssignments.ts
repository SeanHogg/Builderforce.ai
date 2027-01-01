/**
 * Which agents are assigned to a session, as this tab last read it: the ONE reader of `sessionAgentsApi.list`.
 *
 * The panel, the roster and the canvas port all ask here. The port asks for a FRESH read before each canvas call
 * (`canvasCallRoute`), because another person may have saved an assignment since the last one.
 */
import { manifestAgentRef } from '@builderforce/agent-workforce';
import { createSharedPoll, useSharedPoll } from '@/hooks/usePolledResource';
import { sessionAgentsApi, type SaveSessionAgent, type SessionAgent } from '@/lib/sessionAgentsApi';

const lastRead = new Map<string, readonly SessionAgent[]>();

/** Read the session's assignments now. Rejects when they cannot be read. */
export async function readSessionAgents(sessionId: string): Promise<readonly SessionAgent[]> {
  const agents = await sessionAgentsApi.list(sessionId);
  lastRead.set(sessionId, agents);
  return agents;
}

/** The assignment `agentId` acts under. A manifest agent is known to its workforce by its bare id, and saved as `manifest:<id>`. */
export function assignmentOf(agents: readonly SessionAgent[], agentId: string): SessionAgent | undefined {
  return agents.find((agent) => agent.agentRef === agentId || agent.agentRef === manifestAgentRef(agentId));
}

/** Whether `agentId` was assigned at the last read (`false` when nothing was read yet). */
export function wasAssigned(sessionId: string, agentId: string): boolean {
  return assignmentOf(lastRead.get(sessionId) ?? [], agentId) !== undefined;
}

/**
 * Where an agent's canvas call runs. `session`: through the API, which applies the saved access. `tab`: in the open board, for
 * an agent nobody assigned. An assignment that cannot be read is treated as there: the API decides.
 */
export async function canvasCallRoute(sessionId: string, agentId: string): Promise<'session' | 'tab'> {
  try {
    return assignmentOf(await readSessionAgents(sessionId), agentId) ? 'session' : 'tab';
  } catch {
    // error-logging: the API client has reported the failed read; the call goes to the API, whose own answer the agent is given.
    return 'session';
  }
}

interface SessionAgentsReading {
  /** Null until the first read. */
  agents: readonly SessionAgent[] | null;
  /** The last read failed: what is shown may be out of date. */
  failed: boolean;
}

const UNREAD: SessionAgentsReading = { agents: null, failed: false };
const REFRESH_MS = 30_000;

const assignmentsPoll = createSharedPoll<string, SessionAgentsReading>({
  initial: UNREAD,
  load: async (sessionId) => {
    try {
      return { agents: await readSessionAgents(sessionId), failed: false };
    } catch {
      // error-logging: the API client has reported the failed read; the panel says it could not be loaded.
      return { agents: lastRead.get(sessionId) ?? null, failed: true };
    }
  },
  nextDelayMs: () => REFRESH_MS,
});

/** The session's assignments for a component. Null session (a draft on this device): none. */
export function useSessionAgents(sessionId: string | null): SessionAgentsReading & { refresh: () => void } {
  const { value, refresh } = useSharedPoll(assignmentsPoll, sessionId ?? '', sessionId !== null);
  return { ...value, refresh };
}

/** Save an assignment; every reader sees it. Rejects with the API's reason. */
export async function saveSessionAgent(sessionId: string, agent: SaveSessionAgent): Promise<SessionAgent> {
  const saved = await sessionAgentsApi.save(sessionId, agent);
  const others = (lastRead.get(sessionId) ?? []).filter((entry) => entry.agentRef !== saved.agentRef);
  lastRead.set(sessionId, [...others, saved]);
  assignmentsPoll.refresh(sessionId);
  return saved;
}

/** Remove an assignment; every reader sees it. */
export async function removeSessionAgent(sessionId: string, agentRef: string): Promise<void> {
  await sessionAgentsApi.remove(sessionId, agentRef);
  lastRead.set(sessionId, (lastRead.get(sessionId) ?? []).filter((entry) => entry.agentRef !== agentRef));
  assignmentsPoll.refresh(sessionId);
}
