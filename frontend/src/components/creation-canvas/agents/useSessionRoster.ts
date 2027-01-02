import { useCallback, useMemo } from 'react';
import { getStoredTenant } from '@/lib/auth';
import { optionNamed, sessionAgentOptions, type SessionAgentOption } from '@/lib/sessionAgents/sessionAgentRoster';
import { useSessionAgents } from '@/lib/sessionAgents/sessionAssignments';
import type { SessionAgent } from '@/lib/sessionAgentsApi';
import { useTeamRoster } from '@/lib/team/useTeamRoster';
import { serverSessionOf, type CanvasBoardBridge } from '../canvasBoardBridge';

export interface SessionRoster {
  /** Null where the server holds no session: a draft on this device, or no board. */
  sessionId: string | null;
  /** Who has a job here. Null until the first read. */
  assigned: readonly SessionAgent[] | null;
  /** The last read failed: what is shown may be out of date. */
  failed: boolean;
  /** Every agent that can be given one. */
  options: readonly SessionAgentOption[];
  /** The option a ref or a figure's id names. */
  named: (id: string) => SessionAgentOption | undefined;
  /** Whether the workspace's own agents are among `options` yet. */
  team: 'loading' | 'failed' | 'ready';
}

const NO_AGENTS: CanvasBoardBridge['agentNodes'] = [];

/** What of a board says whose session it is. */
export type RosterBoard = Pick<CanvasBoardBridge, 'sessionId' | 'persistence' | 'awaitingServer' | 'agentNodes'>;

/** Who can work in the board's session, and who does: the one reading behind the Agents tab and the chat. `read` false: nothing is asked. */
export function useSessionRoster(board: RosterBoard | null, read = true): SessionRoster {
  const sessionId = serverSessionOf(board);
  const agentNodes = board?.agentNodes ?? NO_AGENTS;
  const { agents, failed } = useSessionAgents(read ? sessionId : null);
  const { members, loading, failed: teamFailed } = useTeamRoster(read);
  const workspaceId = getStoredTenant()?.id;
  const options = useMemo(
    () => sessionAgentOptions(members, agentNodes.map((node) => node.data.manifestAgent), agents ?? [], workspaceId),
    [members, agentNodes, agents, workspaceId],
  );
  const named = useCallback((id: string) => optionNamed(options, id, workspaceId), [options, workspaceId]);
  return { sessionId, assigned: agents, failed, options, named, team: loading ? 'loading' : teamFailed ? 'failed' : 'ready' };
}
