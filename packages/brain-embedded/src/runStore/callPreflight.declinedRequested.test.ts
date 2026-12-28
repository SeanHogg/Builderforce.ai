/**
 * AE-G089 regression: a call the person DECLINES at the confirm card never runs, so what the host claimed for it when the call was
 * REQUESTED (a spawn's writer) is told it was abandoned. An approved call is not.
 */
import { describe, expect, it, vi } from 'vitest';
import { shipPolicyOf } from '@builderforce/agent-tools/run-guards';

const answer = vi.hoisted(() => ({ ok: false }));
vi.mock('./runControl', () => ({ requestRunConfirm: async () => answer.ok }));
vi.mock('./shipGates', () => ({ shipGatePreflight: async () => ({}) }));

import { callPreflight } from './callPreflight';
import { makeCell } from './runCell';
import { PendingCalls } from './pendingCalls';
import type { BrainRunContext } from './brainRunContext';

const runWith = (onToolAbandoned: (call: { name: string; args: Record<string, unknown> }) => void) => ({
  c: makeCell(), chatId: 1, runKey: 1, serverChatId: null,
  req: { needsConfirm: () => true, onToolAbandoned },
  allTools: [], catalogToolNames: [], usedTools: new Set<string>(), pending: new PendingCalls(),
  shipPolicy: shipPolicyOf('commit_push', 'project_settings'),
}) as unknown as BrainRunContext;

const call = { id: 'c1', name: 'spawn_agent', args: { role: 'code', task: 'x' }, raw: { id: 'c1', name: 'spawn_agent', arguments: '{}' } } as never;

describe('callPreflight - abandoned calls', () => {
  it('regression: declining the confirm card tells the host the call was abandoned, with the call it requested', async () => {
    answer.ok = false;
    const abandoned = vi.fn();
    const out = await callPreflight(runWith(abandoned))(call, { step: 1 } as never);
    expect((out as { result?: { data?: { cancelled?: boolean } } }).result?.data?.cancelled).toBe(true);
    // The model's tool_call id rides with it: the claim is matched by it, never by the arguments a gate may have rewritten.
    expect(abandoned).toHaveBeenCalledWith({ id: 'c1', name: 'spawn_agent', args: { role: 'code', task: 'x' } });
  });

  it('an approved call is not abandoned', async () => {
    answer.ok = true;
    const abandoned = vi.fn();
    // Past the card the call goes on to the runner steps, which this minimal run does not carry: only the card's outcome is asserted.
    await callPreflight(runWith(abandoned))(call, { step: 1 } as never).catch(() => undefined);
    expect(abandoned).not.toHaveBeenCalled();
  });
});
