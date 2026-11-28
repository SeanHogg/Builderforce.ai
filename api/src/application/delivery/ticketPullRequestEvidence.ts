import { eq } from 'drizzle-orm';
import type { Db } from '../../infrastructure/database/connection';
import { tasks } from '../../infrastructure/database/schema';
import { scopedToTenant } from '../../infrastructure/database/tenantScope';
import type { DeliverableEvidence } from './deliverableEvidence';
import { reportedFallback } from '../observability/caughtErrorReporter';

/** Only a ticket classified as docs can deliver a documentation-only PR. */
export async function ticketEvidenceAllowsPullRequest(
  db: Db, tenantId: number, taskId: number | undefined, evidence: Exclude<DeliverableEvidence, 'unknown'>,
): Promise<boolean> {
  if (evidence !== 'docs_only') return evidence === 'implementation';
  if (taskId === undefined) return false;
  const [ticket] = await db.select({ actionType: tasks.actionType }).from(tasks)
    .where(scopedToTenant(tasks, tenantId, eq(tasks.id, taskId))).limit(1)
    .catch(reportedFallback([], {
      source: 'application/delivery/ticketPullRequestEvidence.ts',
      operation: 'readDocumentationClassification',
      context: { tenantId, taskId },
    }));
  return ticket?.actionType === 'docs';
}
