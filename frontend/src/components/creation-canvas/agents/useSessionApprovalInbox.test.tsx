import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import { initialWorld } from '@builderforce/agent-world';
import { OBJECT_ID } from '@/lib/sessionAgents/sessionAgentTestkit';
import type { SessionApproval } from '@/lib/sessionAgentsApi';
import { CanvasBoardBridgeProvider, type CanvasBoardBridge } from '../canvasBoardBridge';

vi.mock('next-intl', async () => (await import('@/test/realCatalogTranslations')).realCatalogIntlMock(
  (await import('@/i18n/messages/en.json')).default as Record<string, unknown>,
));
const approvals = vi.hoisted(() => vi.fn());
vi.mock('@/lib/sessionAgentsApi', () => ({ sessionAgentsApi: { approvals } }));
const decide = vi.hoisted(() => vi.fn());
vi.mock('@/lib/builderforceApi', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/builderforceApi')>()), approvalsApi: { decide },
}));

import { useSessionApprovalInbox } from './useSessionApprovalInbox';

const waiting = (patch: Partial<SessionApproval>): SessionApproval => ({
  id: 'p1', source: 'canvas', kind: 'approval', actionType: 'canvas.edit', description: 'Change an object', status: 'pending', agentRef: 'manifest:content',
  agentName: 'Content', createdAt: '2026-01-01T00:00:00.000Z', expiresAt: null, executionId: null, taskId: null, projectId: null, canvasEdit: null, ...patch,
});
const EDIT = waiting({ canvasEdit: { tool: 'canvas.objects.update', args: {}, objectIds: [OBJECT_ID], creates: false, runId: 7 } });
const QUESTION = waiting({ id: 'q1', source: 'cloud_run', kind: 'question', description: 'Which region?', agentRef: null, agentName: 'Builder', executionId: 4 });

let count = 0;
const notice = vi.fn();
const onAnswer = vi.fn(async (_decision: unknown) => undefined);

function inbox(edits: unknown = {}) {
  // A session of its own: the poll is shared by session.
  const board = {
    sessionId: `inbox-${++count}`, persistence: 'server', edits, notice, objects: [{ id: OBJECT_ID, data: { kind: 'sticky', title: 'The plan' } }],
  } as unknown as CanvasBoardBridge;
  const desk = { worldState: initialWorld(), onAnswer };
  return renderHook(() => useSessionApprovalInbox(desk), {
    wrapper: ({ children }) => <CanvasBoardBridgeProvider value={board}>{children}</CanvasBoardBridgeProvider>,
  }).result;
}

beforeEach(() => {
  approvals.mockReset().mockResolvedValue([EDIT, QUESTION]);
  decide.mockReset().mockResolvedValue({});
  notice.mockClear();
  onAnswer.mockClear();
});

it('asks in the World about the agents\' changes and the cloud runs\' questions', async () => {
  const result = inbox();
  await waitFor(() => expect(result.current.worldState.asks).toHaveLength(2));
  expect(result.current.worldState.asks).toEqual(expect.arrayContaining([
    expect.objectContaining({ id: 'approval:p1', agentId: 'content', kind: 'approval', question: 'Change an object: The plan' }),
    expect.objectContaining({ id: 'approval:q1', kind: 'question', question: 'Which region?' }),
  ]));
});

it('decides the approval record itself: a change by yes or no, a question by its answer', async () => {
  const result = inbox();
  await waitFor(() => expect(result.current.worldState.asks).toHaveLength(2));
  await act(async () => { await result.current.onAnswer({ askId: 'approval:p1', approved: false }); });
  expect(decide).toHaveBeenCalledWith('p1', { status: 'rejected' });
  await act(async () => { await result.current.onAnswer({ askId: 'approval:q1', approved: true, answer: ' Europe ' }); });
  expect(decide).toHaveBeenCalledWith('q1', { status: 'answered', responseText: 'Europe' });
  await act(async () => { await result.current.onAnswer({ askId: 'another-desk', approved: true }); });
  expect(onAnswer).toHaveBeenCalledWith({ askId: 'another-desk', approved: true });
});

it('regression: an answer that was not recorded is never shown as given', async () => {
  decide.mockRejectedValue(new Error('offline'));
  const result = inbox();
  await waitFor(() => expect(result.current.worldState.asks).toHaveLength(2));
  await act(async () => { await expect(result.current.onAnswer({ askId: 'approval:p1', approved: true })).rejects.toThrow('offline'); });
  expect(notice).toHaveBeenCalledWith(expect.stringContaining('offline'));
});

it('regression: "Not now" refuses that one change, and says who was told no and that it can ask again', async () => {
  const result = inbox();
  await waitFor(() => expect(result.current.worldState.asks).toHaveLength(2));
  await act(async () => { await result.current.onAnswer({ askId: 'approval:p1', approved: false }); });
  expect(decide).toHaveBeenCalledExactlyOnceWith('p1', { status: 'rejected' });
  expect(notice).toHaveBeenCalledExactlyOnceWith('Content was told no; it can ask again.');
  await act(async () => { await result.current.onAnswer({ askId: 'approval:p1', approved: true }); });
  expect(notice).toHaveBeenCalledOnce();
});

it('does not ask somebody who may not edit the board', () => {
  expect(inbox(null).current.worldState.asks).toEqual([]);
  expect(approvals).not.toHaveBeenCalled();
});
