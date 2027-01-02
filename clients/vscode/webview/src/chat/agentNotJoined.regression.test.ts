// @vitest-environment jsdom
/** An agent a draft names that could not join its chat: the chat's own notices say so, in that chat alone. */
import { afterEach, expect, it, vi } from 'vitest';
import { act, cleanup, renderHook } from '../visualization/reactHarness.test-util';

const intents = vi.hoisted(() => ({ onInviteFailed: undefined as ((chatId: number) => void) | undefined }));
vi.mock('./useHostIntents', () => ({ useHostIntents: (deps: { onInviteFailed: (chatId: number) => void }) => { intents.onInviteFailed = deps.onInviteFailed; } }));
vi.mock('./useComposerCommands', () => ({ useComposerCommands: () => ({ run: vi.fn(), submit: vi.fn(), queueOr: (queue: () => void) => queue }) }));

import { useComposerActions } from './useComposerActions';

afterEach(cleanup);

/** The composer of the chat `activeChatId`, in a host whose words are its keys. */
function composer(activeChatId: number | null) {
  const nothing = vi.fn();
  const deps = {
    init: { labels: {} }, draftStore: { set: nothing }, persistence: {}, pageCommands: { useSessionAgents: () => undefined }, t: (key: string) => key,
    openChat: nothing, reloadChats: nothing, inviteAgent: nothing, linkTicket: nothing, submit: nothing, queueAfter: nothing, replayMessage: nothing, seed: nothing,
    ensureChatId: nothing, reloadMessages: nothing, messages: [], activeChatId,
  } as unknown as Parameters<typeof useComposerActions>[0];
  return renderHook(() => useComposerActions(deps)).result;
}

it('regression: the person is told in the chat the agent could not join, until they dismiss it', () => {
  const shown = composer(9);
  expect(shown.current.agentNotice).toBe('');
  act(() => intents.onInviteFailed!(9));
  expect(shown.current.agentNotice).toBe('app.agentNotJoined');
  act(() => shown.current.dismissAgentNotice());
  expect(shown.current.agentNotice).toBe('');
});

it('regression: another chat says nothing about it', () => {
  const shown = composer(4);
  act(() => intents.onInviteFailed!(9));
  expect(shown.current.agentNotice).toBe('');
});
