/**
 * HOST-G038 — a best-effort read inside a built-in tool that fails is REPORTED, and the tool still returns
 * its stated fallback. `manager.policy` reads three optional inputs (the config row, the directives, the
 * token availability); each used to `.catch(() => null | [])` and drop the failure without a trace.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const projectSvc = vi.hoisted(() => ({ getProject: vi.fn(async () => ({ id: 3 })) }));
const manager = vi.hoisted(() => ({
  getProjectManagerState: vi.fn(async () => ({ policy: { managing: true }, managed: { id: 'mgr' } })),
  getManagerConfigRow: vi.fn(),
}));
const directives = vi.hoisted(() => ({ listManagerDirectives: vi.fn() }));
const tokens = vi.hoisted(() => ({ getTenantTokenAvailability: vi.fn() }));

vi.mock('../project/ProjectService', () => ({ ProjectService: function () { return projectSvc; } }));
vi.mock('../task/TaskService', () => ({ TaskService: function () { return {}; } }));
vi.mock('../../infrastructure/repositories/ProjectRepository', () => ({ ProjectRepository: function () { /* stub */ } }));
vi.mock('../../infrastructure/repositories/TaskRepository', () => ({ TaskRepository: function () { return {}; } }));
vi.mock('../manager/ManagerService', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../manager/ManagerService')>()),
  getProjectManagerState: manager.getProjectManagerState,
  getManagerConfigRow: manager.getManagerConfigRow,
}));
vi.mock('../manager/managerDirectives', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../manager/managerDirectives')>()),
  listManagerDirectives: directives.listManagerDirectives,
}));
vi.mock('./tenantTokenAvailability', () => ({ getTenantTokenAvailability: tokens.getTenantTokenAvailability }));
vi.mock('../manager/shipPolicyOf', () => ({ shipPoliciesOf: () => ({ local: 'x', cloud: 'y' }) }));

import { callBuiltinTool } from './builtinMcpService';

describe('regression: manager.policy reports a failed best-effort read and keeps its fallback', () => {
  const spyOnErrors = () => vi.spyOn(console, 'error').mockImplementation(() => undefined);
  let errorSpy: ReturnType<typeof spyOnErrors>;
  beforeEach(() => {
    vi.clearAllMocks();
    errorSpy = spyOnErrors();
  });
  afterEach(() => errorSpy.mockRestore());

  it('reports each failed read by operation and still answers with null / [] / fail-open autonomy', async () => {
    manager.getManagerConfigRow.mockRejectedValue(new Error('config read failed'));
    directives.listManagerDirectives.mockRejectedValue(new Error('directives read failed'));
    tokens.getTenantTokenAvailability.mockRejectedValue(new Error('tokens read failed'));

    const res = await callBuiltinTool({} as never, {
      tenantId: 7, tool: 'manager.policy', role: null, arguments: { projectId: 3 }, env: {} as never,
    }) as { lastRunAt: unknown; directives: unknown[]; autonomy: { tokenBlocked: boolean } };

    expect(res.lastRunAt).toBeNull();
    expect(res.directives).toEqual([]);
    expect(res.autonomy.tokenBlocked).toBe(false);

    const reported = errorSpy.mock.calls
      .filter((c) => c[0] === '[caught-error]')
      .map((c) => (c[1] as { source: string; operation: string }));
    // The tool body lives in builtin/managerTools.ts (split out of builtinMcpService.ts).
    expect(reported.every((r) => r.source === 'application/llm/builtin/managerTools.ts')).toBe(true);
    expect(reported.map((r) => r.operation).sort()).toEqual([
      'managerStateConfig', 'managerStateDirectives', 'managerStateTokenAvailability',
    ]);
  });

  it('reports nothing when the reads succeed', async () => {
    manager.getManagerConfigRow.mockResolvedValue({ lastRunAt: '2026-12-01T00:00:00Z' });
    directives.listManagerDirectives.mockResolvedValue([{ status: 'active' }, { status: 'done' }]);
    tokens.getTenantTokenAvailability.mockResolvedValue({ hasTokens: false, reason: 'budget', effectivePlan: 'pro' });

    const res = await callBuiltinTool({} as never, {
      tenantId: 7, tool: 'manager.policy', role: null, arguments: { projectId: 3 }, env: {} as never,
    }) as { lastRunAt: unknown; directives: unknown[]; autonomy: { tokenBlocked: boolean } };

    expect(res.lastRunAt).toBe('2026-12-01T00:00:00Z');
    expect(res.directives).toHaveLength(1);
    expect(res.autonomy.tokenBlocked).toBe(true);
    expect(errorSpy.mock.calls.some((c) => c[0] === '[caught-error]')).toBe(false);
  });
});
