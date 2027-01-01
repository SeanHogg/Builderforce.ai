import { beforeEach, describe, expect, it, vi } from 'vitest';

const run = vi.hoisted(() => vi.fn());
vi.mock('../../canvas/runAgentCanvasTool', () => ({ runAgentCanvasTool: run }));

import { CANVAS_BOARD_TOOLS } from './canvasBoardTools';

beforeEach(() => { run.mockReset().mockResolvedValue({ status: 'ok', revision: 1, written: false, result: { ok: true } }); });

describe('canvas tools called by an agent the server knows', () => {
  it('regression: every canvas tool passes the acting agent on, so its assignment limits it here too', async () => {
    for (const tool of CANVAS_BOARD_TOOLS) {
      run.mockClear();
      await tool.run({ db: {}, env: {}, tenantId: 7, userId: null, agentRef: 'agent-1' } as never, { sessionId: 's1' });
      expect(run.mock.calls[0]![2]).toMatchObject({ tool: tool.tool, userId: null, actingAgentRef: 'agent-1' });
    }
  });

  it('a model cannot name another agent in its arguments', async () => {
    await CANVAS_BOARD_TOOLS[0]!.run({ db: {}, env: {}, tenantId: 7, userId: 'u1', agentRef: 'agent-1' } as never, { sessionId: 's1', actingAgentRef: 'seat:finance', agent: { id: 'x' } });
    expect(run.mock.calls[0]![2]).toMatchObject({ actingAgentRef: 'agent-1' });
    expect(run.mock.calls[0]![2]).not.toHaveProperty('agent');
  });

  it('answers the approval a person has to decide', async () => {
    run.mockResolvedValue({ status: 'refused', code: 'awaiting_approval', reason: 'asked', approvalId: 'ap-1' });
    expect(await CANVAS_BOARD_TOOLS[0]!.run({ db: {}, env: {}, tenantId: 7, userId: 'u1' } as never, { sessionId: 's1' }))
      .toEqual({ ok: false, code: 'awaiting_approval', reason: 'asked', approvalId: 'ap-1' });
  });
});
