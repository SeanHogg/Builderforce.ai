import { Avatar } from '@seanhogg/builderforce-brain-ui';
import { figureIdOf } from '@/lib/sessionAgents/sessionAgentRoster';

/** An agent's mark in the session's Agents tab: the shared avatar, asked for by the id its figure has in the World. */
export function AgentIcon({ agentRef, name }: { agentRef: string; name: string }) {
  return <Avatar name={name} agentRef={figureIdOf(agentRef)} size={32} />;
}
