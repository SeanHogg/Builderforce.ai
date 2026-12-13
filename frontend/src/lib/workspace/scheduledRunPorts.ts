/**
 * The two ports a scheduled run's board hands `runScheduledPlay` beyond Play itself: the owner's pre-approved grants
 * (WC-G020) and the due objects' run (WC-G023). Both read through the app's own clients, signed in as the schedule's owner.
 */
import type { GrantApproval } from '@builderforce/agent-workforce/grant-approval';
import { creationSessionsApi } from '@/lib/builderforceApi';
import { creationSessionScheduleApi } from '@/lib/creationSessionScheduleApi';
import { workforceFor } from '@/lib/workforce/tabWorkforces';
import { runDueObjects } from '@builderforce/agent-workforce';
import type { ScheduledObjectsOutcome } from './scheduledPlay';

export function scheduledRunPorts(sessionId: string, projectId: string): {
  loadApproval: () => Promise<GrantApproval | null>;
  runObjects: (objectIds: string[]) => Promise<ScheduledObjectsOutcome>;
} {
  return {
    loadApproval: async () => (await creationSessionScheduleApi.get(sessionId)).grantApproval,
    async runObjects(objectIds) {
      const launched = workforceFor(projectId);
      if (!launched) return { ran: 0, failures: ['the app has no workforce running to run the due objects'] };
      const detail = await creationSessionsApi.get(sessionId);
      const due = detail.objects.filter((object) => objectIds.includes(object.id));
      const missing = objectIds.filter((id) => !due.some((object) => object.id === id)).map((id) => `${id}: the object is no longer on the board`);
      const outcome = await runDueObjects(launched.workforce, launched.org.agents.map((agent) => agent.id), due);
      return { ran: outcome.ran, failures: [...missing, ...outcome.failures] };
    },
  };
}
