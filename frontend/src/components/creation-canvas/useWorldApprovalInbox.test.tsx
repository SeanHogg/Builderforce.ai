// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { initialWorld } from '@builderforce/agent-world';
import { useWorldApprovalInbox } from './useWorldApprovalInbox';
import { CanvasBoardBridgeProvider, type CanvasBoardBridge } from './canvasBoardBridge';

it('a World signature writes the approval desk provenance and a stale card cannot sign a replacement change', async () => {
  const patch = vi.fn();
  const entry = { id: 'amount-1', at: '2026-01-01', field: 'amount', from: '1', to: '2', by: { kind: 'agent', ref: 'sales' } };
  const data = { kind: 'budget', title: 'Budget', provenance: [entry] };
  const board = { sessionId: 'test', objects: [{ id: 'budget', data }], viewer: { userId: 'r1', displayName: 'Reviewer' }, edits: { patch }, notice: vi.fn() } as unknown as CanvasBoardBridge;
  const activity = { worldState: initialWorld(), onAnswer: vi.fn() };
  const { result, rerender } = renderHook(() => useWorldApprovalInbox(activity), {
    wrapper: ({ children }) => <CanvasBoardBridgeProvider value={board}>{children}</CanvasBoardBridgeProvider>,
  });
  const old = result.current;
  const askId = old.worldState.asks[0]!.id;
  await act(async () => { await old.onAnswer({ askId, approved: true }); });
  expect(patch).toHaveBeenCalledOnce();
  const signed = patch.mock.calls[0]![1].provenance;
  expect(signed[0].approvedBy).toMatchObject({ ref: 'r1' });
  data.provenance = [{ ...entry, id: 'amount-2' }];
  rerender();
  await expect(old.onAnswer({ askId, approved: true })).rejects.toThrow();
  expect(patch).toHaveBeenCalledOnce();
});
