import { useMemo } from 'react';
import { sessionAgentOptions, type SessionAgentOption } from '@/lib/sessionAgents/sessionAgentRoster';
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
  /** Whether the workspace's own agents are among `options` yet. */
  team: 'loading' | 'failed' | 'ready';
}

const NO_AGENTS: CanvasBoardBridge['agentNodes'] = [];

/** Who can work in the board's session, and who does: the one reading behind the Agents tab and the chat. */
export function useSessionRoster(board: CanvasBoardBridge | null): SessionRoster {
  const sessionId = serverSessionOf(board);
  const agentNodes = board?.agentNodes ?? NO_AGENTS;
  const { agents, failed } = useSessionAgents(sessionId);
  const { members, loading, failed: teamFailed } = useTeamRoster();
  const options = useMemo(() => sessionAgentOptions(members, agentNodes.map((node) => node.data.manifestAgent), agents ?? []), [members, agentNodes, agents]);
  return { sessionId, assigned: agents, failed, options, team: loading ? 'loading' : teamFailed ? 'failed' : 'ready' };
}
