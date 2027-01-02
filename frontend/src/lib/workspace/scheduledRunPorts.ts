/**
 * The ports a scheduled run's board hands `runScheduledPlay` beyond Play itself: the owner's pre-approved grants (WC-G020),
 * the session's assigned agents, and the due objects' run (WC-G023). All go through the app's own clients, signed in as the
 * schedule's owner.
 */
import { runScheduledAgents } from '@/lib/sessionAgents/scheduledSessionAgents';
import type { GrantApproval } from '@builderforce/agent-workforce/grant-approval';
import { creationSessionsApi } from '@/lib/builderforceApi';
import { creationSessionScheduleApi } from '@/lib/creationSessionScheduleApi';
import { cardWorkforceFor } from '@/lib/workforce/cardWorkforce';
import { runDueObjects } from '@builderforce/agent-workforce';
import type { ScheduledObjectsOutcome } from './scheduledPlay';

export function scheduledRunPorts(sessionId: string, projectId: string, card?: { siteId: string; title: string }): {
  loadApproval: () => Promise<GrantApproval | null>;
  runAgents: () => Promise<ScheduledObjectsOutcome>;
  runObjects: (objectIds: string[]) => Promise<ScheduledObjectsOutcome>;
} {
  return {
    runAgents: () => runScheduledAgents(sessionId, projectId, card),
    loadApproval: async () => (await creationSessionScheduleApi.get(sessionId)).grantApproval,
    async runObjects(objectIds) {
      const launched = cardWorkforceFor(projectId, card?.siteId);
      if (!launched) return { ran: 0, failures: ['the app has no workforce running to run the due objects'] };
      const detail = await creationSessionsApi.get(sessionId);
      const due = detail.objects.filter((object) => objectIds.includes(object.id));
      const missing = objectIds.filter((id) => !due.some((object) => object.id === id)).map((id) => `${id}: the object is no longer on the board`);
      const outcome = await runDueObjects(launched.workforce, launched.org.agents.map((agent) => agent.id), due);
      return { ran: outcome.ran, failures: [...missing, ...outcome.failures] };
    },
  };
}
