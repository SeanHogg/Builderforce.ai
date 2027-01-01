/** An approved workflow that could not start is reported, and the decision itself stands. */
import { expect, it, vi } from 'vitest';
import type { ApprovalDecisionContext } from './approvalDecisionHandlers';

const { start, reportCaughtError } = vi.hoisted(() => ({ start: vi.fn(), reportCaughtError: vi.fn() }));
vi.mock('../workflow/workflowRunApproval', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../workflow/workflowRunApproval')>()), startApprovedWorkflowRun: start,
}));
vi.mock('../observability/caughtErrorReporter', () => ({ reportCaughtError }));

import { WORKFLOW_RUN_ACTION_TYPE, WORKFLOW_RUN_SUBJECT_KEY } from '../workflow/workflowRunApproval';
import { approvalDecisionHandlerFor } from './approvalDecisionHandlers';

it('regression: a workflow that does not start after its approval is reported', async () => {
  const error = new Error('no engine');
  start.mockRejectedValue(error);
  const ctx = {
    status: 'approved', tenantId: 1, segmentId: null, approval: { id: 'a1', metadata: JSON.stringify({ [WORKFLOW_RUN_SUBJECT_KEY]: 'w1' }) },
  } as unknown as ApprovalDecisionContext;
  await expect(approvalDecisionHandlerFor(WORKFLOW_RUN_ACTION_TYPE)!(ctx)).resolves.toBeUndefined();
  expect(reportCaughtError).toHaveBeenCalledWith(error, expect.objectContaining({ operation: 'startApprovedWorkflow' }));
});
