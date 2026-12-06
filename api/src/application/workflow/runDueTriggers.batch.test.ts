import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  selectDue: vi.fn(),
  rearm: vi.fn(async () => undefined),
  instantiate: vi.fn(async () => ({ ok: true, workflowId: 'wf' })),
  report: vi.fn(),
  selectCalls: 0,
}));

vi.mock('../observability/caughtErrorReporter', () => ({ reportCaughtError: mocks.report }));
vi.mock('../../infrastructure/database/connection', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../infrastructure/database/connection')>()),
  // The first definition read throws (row "a"); every later one finds a definition.
  buildDatabase: () => ({
    select: () => ({
      from: () => ({
        where: async () => {
          mocks.selectCalls += 1;
          if (mocks.selectCalls === 1) throw new Error('definition read blew up');
          return [{ name: 'wf', projectId: null, definition: '{}' }];
        },
      }),
    }),
  }),
}));
vi.mock('../../domain/workflowGraph', () => ({ parseDefinition: (d: unknown) => d }));
vi.mock('../schedule/dueSchedules', () => ({
  selectDue: mocks.selectDue,
  armNextRun: () => ({ nextRunAt: new Date(), invalid: false }),
  rearmSchedule: mocks.rearm,
}));
vi.mock('./instantiateRun', () => ({ instantiateWorkflowRun: mocks.instantiate }));

import { runDueTriggers } from './runDueTriggers';

const row = (id: string) => ({
  id, triggerType: 'schedule', config: '{}', runtime: 'cloud', cloudAgentRef: 'x', agentHostId: null,
  definitionId: 'd', tenantId: 1, segmentId: null, nodeId: 'n', cursor: null,
});

beforeEach(() => {
  mocks.selectCalls = 0;
  mocks.report.mockClear();
  mocks.selectDue.mockReset();
});

describe('runDueTriggers per-row isolation', () => {
  it('regression: runDueTriggers isolates a throwing trigger, reports it, and still fires the rest', async () => {
    mocks.selectDue.mockResolvedValue([row('a'), row('b')]);

    const result = await runDueTriggers({ NEON_DATABASE_URL: 'postgres://fake' });

    expect(result).toEqual({ due: 2, fired: 1, errors: 1 });
    expect(mocks.report).toHaveBeenCalledTimes(1);
    expect(mocks.report.mock.calls[0]![1]).toMatchObject({
      source: 'application/workflow/runDueTriggers.ts',
      operation: 'runDueTriggers',
      context: { logMessage: 'trigger a failed' },
    });
  });
});
