/** The bodies of the panel's tabs that the host and the World both have something in: one under the other, or the only one there is. */
import type { ReactNode } from 'react';
import type { AgentWorldTab } from './agentWorldTypes';

export type TabBodies = Partial<Record<AgentWorldTab, ReactNode>>;

const both = (first: ReactNode, second: ReactNode): ReactNode => (first && second ? <>{first}{second}</> : first ?? second);

/** What waits for a person is the World's own first; chats and agents are the host's first. `host` is absent while a replay is shown. */
export const tabBodies = (host: TabBodies | undefined, own: TabBodies): TabBodies => ({
    needsYou: both(own.needsYou, host?.needsYou), chats: both(host?.chats, own.chats), agents: both(host?.agents, own.agents),
});
