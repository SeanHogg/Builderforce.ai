/**
 * A self-test claim whose session could not be minted (AUTH-G025).
 *
 * The claim has ALREADY flipped the exploration queued → running when the QA agent's session
 * is minted, so a failure there would strand the row `running` with nothing driving it (and the
 * runner, which got a 500, never reports). Close it as `error` with a reason instead, and
 * report the cause — the caller then answers 500.
 */

import { eq } from 'drizzle-orm';
import type { Db } from '../../infrastructure/database/connection';
import { qaExplorations } from '../../infrastructure/database/schema';
import { scopedToTenant } from '../../infrastructure/database/tenantScope';
import { reportCaughtError } from '../observability/caughtErrorReporter';

export const SELF_TEST_SESSION_FAILED_MESSAGE = 'The self-test could not start: its QA agent session could not be issued.';

export async function failQaSelfTestClaim(
  db: Db,
  input: { tenantId: number; explorationId: string; cause: unknown },
): Promise<void> {
  reportCaughtError(input.cause, { source: 'application/qa/failQaSelfTestClaim.ts', operation: 'issueQaSelfTestSession' });
  const now = new Date();
  try {
    await db.update(qaExplorations)
      .set({ status: 'error', errorMessage: SELF_TEST_SESSION_FAILED_MESSAGE, finishedAt: now, updatedAt: now })
      .where(scopedToTenant(qaExplorations, input.tenantId, eq(qaExplorations.id, input.explorationId)));
  } catch (error) {
    reportCaughtError(error, { source: 'application/qa/failQaSelfTestClaim.ts', operation: 'markExplorationError' });
  }
}
