// @vitest-environment jsdom
/** regression: a work item that could not be linked was lost without a word. It is reported, and the chat goes on. */
import { renderHook, waitFor } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { createComposerDraftStore } from '@seanhogg/builderforce-brain-embedded';
import type { useBrainChats, useBrainConversation } from '@/lib/brain';

const reported = vi.hoisted(() => vi.fn());
const linkChatTicket = vi.hoisted(() => vi.fn());
vi.mock('@/lib/reportError', () => ({ recordedFailure: (what: string) => (caught: unknown) => { reported(what, caught); } }));
vi.mock('@/lib/builderforceApi', () => ({ brain: { linkChatTicket } }));

import { useBrainPanelSeeds } from './useBrainPanelSeeds';

it('regression: a failed link is reported once, and the line Brain was opened with is still sent', async () => {
  const failure = new Error('no such item');
  linkChatTicket.mockRejectedValue(failure);
  const send = vi.fn(async (_text: string) => true);
  const chats = { loading: false, activeChatId: 7, chats: [], select: vi.fn(), create: vi.fn() } as unknown as ReturnType<typeof useBrainChats>;
  const conv = { send } as unknown as ReturnType<typeof useBrainConversation>;
  const initialTicket = { kind: 'task', ref: '12' };
  const draftStore = createComposerDraftStore();
  const showChatTab = vi.fn(), requestTurn = (run: () => void) => { run(); return true; };
  renderHook(() => useBrainPanelSeeds({
    chats, conv, isPage: false, initialChatId: 7, initialPrompt: 'what is left?', initialTicket, pinnedProjectId: null, viewingProjectId: null,
    showChatTab, requestTurn, draftStore, initialDraft: undefined, onSeed: undefined,
  }));
  await waitFor(() => expect(send.mock.calls).toEqual([['what is left?']]));
  expect(linkChatTicket).toHaveBeenCalledTimes(1);
  expect(reported.mock.calls).toEqual([[expect.any(String), failure]]);
});
