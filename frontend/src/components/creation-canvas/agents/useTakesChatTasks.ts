import { useLaunchedWorkforce } from '@/components/workforce/useLaunchedWorkforce';
import { ANSWERS_TURN, figureIdOf, type SessionAgentOption } from '@/lib/sessionAgents/sessionAgentRoster';
import type { SessionAppRuntime } from '@/lib/sessionAgents/sessionRuntime';
import { useHostWorldPorts } from '../hostWorld/hostWorldContext';

/**
 * Whether a task written to this agent in the session's chat reaches it now. An agent of the workspace answers the turn itself.
 * One of the app's own is handed the prompt by the app's workforce, so only while that is launched and the agent is in it; a
 * host's chat has no workforce of this tab to hand it to. Anybody else answers nobody there.
 */
export function useTakesChatTasks({ kind, ref }: Pick<SessionAgentOption, 'kind' | 'ref'>, app: SessionAppRuntime): boolean {
  const hosted = useHostWorldPorts() !== null;
  const launched = useLaunchedWorkforce(app.projectKey ?? undefined, app.siteId ?? undefined);
  if (ANSWERS_TURN.has(kind)) return true;
  return kind === 'manifest' && !hosted && Boolean(launched?.org.agents.some(({ id }) => id === figureIdOf(ref)));
}
