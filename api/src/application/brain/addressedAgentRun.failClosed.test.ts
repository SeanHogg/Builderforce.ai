import { beforeEach, describe, expect, it, vi } from 'vitest';

const isLifecycleManagedTask = vi.fn();
const reportCaughtError = vi.fn();
vi.mock('../kanban/managedExecutionGuard', () => ({
  isLifecycleManagedTask: (...a: unknown[]) => isLifecycleManagedTask(...a),
}));
vi.mock('../observability/caughtErrorReporter', () => ({
  reportCaughtError: (...a: unknown[]) => reportCaughtError(...a),
}));

import { addressedAgentRunDeps } from './addressedAgentRun';
import type { BuiltinCtx } from '../llm/builtinToolContext';

const ctx = { db: {}, tenantId: 7 } as unknown as BuiltinCtx;

describe('addressedAgentRunDeps.isLifecycleManaged', () => {
  beforeEach(() => {
    isLifecycleManagedTask.mockReset();
    reportCaughtError.mockReset();
  });

  it('regression: a DB error fails CLOSED (treated as managed) and is reported, not swallowed', async () => {
    const boom = new Error('db down');
    isLifecycleManagedTask.mockRejectedValue(boom);
    await expect(addressedAgentRunDeps(ctx).isLifecycleManaged(42)).resolves.toBe(true);
    expect(reportCaughtError).toHaveBeenCalledWith(
      boom,
      expect.objectContaining({ operation: 'isLifecycleManaged', context: { taskId: 42, tenantId: 7 } }),
    );
  });

  it('passes the real answer through when the lookup succeeds', async () => {
    isLifecycleManagedTask.mockResolvedValue(false);
    await expect(addressedAgentRunDeps(ctx).isLifecycleManaged(42)).resolves.toBe(false);
    expect(reportCaughtError).not.toHaveBeenCalled();
  });
});
