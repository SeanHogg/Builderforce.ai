// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { createChatTicketsRestAdapter, type ChatTicketsRequest } from './restAdapter';
import { participantAreas, useChatParticipants, type ChatParticipant } from './useChatParticipants';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

/** The participants the chat settles on, and every path that was asked for. */
async function participantsOf(agents: unknown[]) {
  const answers: Record<string, unknown> = {
    '/api/brain/chats/7/agents': { agents },
    '/api/brain/chats/7/members': { members: [] },
    '/api/workforce/agents/mine': [{ id: 'w-2', name: 'Bo', area: 'make' }],
    '/api/workforce/agents/purchased': [],
    '/api/agent-registrations': { agents: [] },
  };
  const request = vi.fn(async (path: string) => answers[path]);
  const adapter = createChatTicketsRestAdapter({ request: request as unknown as ChatTicketsRequest });
  let latest: ChatParticipant[] = [];
  function Harness() { latest = useChatParticipants(adapter, 7); return null; }
  const root = createRoot(document.createElement('div'));
  await act(async () => { root.render(<Harness />); });
  await act(async () => { await new Promise((done) => setTimeout(done, 0)); });
  act(() => root.unmount());
  return { latest, paths: request.mock.calls.map(([path]) => path) };
}

it('regression: an agent keeps the name and area its chat answers with, and the agent pool is not read again for them', async () => {
  const { latest, paths } = await participantsOf([{ id: 'a', agentRef: 'w-1', role: 'participant', name: 'Ada', area: 'reach' }]);
  expect(latest).toEqual([{ kind: 'agent', ref: 'w-1', name: 'Ada', area: 'reach' }]);
  expect([...participantAreas(latest)]).toEqual([['w-1', 'reach']]);
  expect(paths).not.toContain('/api/workforce/agents/mine');
});

it('an agent the chat cannot name is still named by the pool', async () => {
  const { latest } = await participantsOf([{ id: 'a', agentRef: 'w-2', role: 'participant', name: 'w-2', area: null }]);
  expect(latest).toEqual([{ kind: 'agent', ref: 'w-2', name: 'Bo', area: 'make' }]);
});
