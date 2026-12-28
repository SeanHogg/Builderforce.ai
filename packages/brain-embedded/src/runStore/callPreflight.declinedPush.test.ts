/**
 * regression: a DECLINED push confirm card returns before the runner, so the diff hash the ship gate
 * remembered for it must be dropped — otherwise `shippedReviewRequired` holds the close-out forever.
 */
import { describe, expect, it, vi } from 'vitest';
import { shipPolicyOf } from '@builderforce/agent-tools/run-guards';

vi.mock('./runControl', () => ({ requestRunConfirm: async () => false }));
vi.mock('./shipGates', () => ({
  shipGatePreflight: async (run: { c: { gatedPublishDiffHash: string | null } }) => {
    run.c.gatedPublishDiffHash = 'd1';
    return {};
  },
}));

import { callPreflight } from './callPreflight';
import { makeCell } from './runCell';
import { PendingCalls } from './pendingCalls';
import type { BrainRunContext } from './brainRunContext';

describe('callPreflight — declined push', () => {
  it('regression: declining the push confirm clears the pending gated publish hash', async () => {
    const run = {
      c: makeCell(), chatId: 1, runKey: 1, serverChatId: null,
      req: { needsConfirm: () => true },
      allTools: [], catalogToolNames: [], usedTools: new Set<string>(), pending: new PendingCalls(),
      shipPolicy: shipPolicyOf('commit_push', 'project_settings'),
    } as unknown as BrainRunContext;
    const out = await callPreflight(run)(
      { id: 'c1', name: 'git_push', args: {}, raw: { id: 'c1', name: 'git_push', arguments: '{}' } } as never,
      { step: 1 } as never,
    );
    expect((out as { result?: { data?: { cancelled?: boolean } } }).result?.data?.cancelled).toBe(true);
    expect(run.c.gatedPublishDiffHash).toBeNull();
  });
});
