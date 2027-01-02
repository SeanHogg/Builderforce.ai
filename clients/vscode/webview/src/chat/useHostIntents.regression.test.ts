// @vitest-environment jsdom
/** What the host asks the chat to open: a draft that names an agent opens in a chat the agent is in. */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { BrainIntent } from '../bridge/vscodeBridge';
import { act, cleanup, renderHook } from '../visualization/reactHarness.test-util';

const host = vi.hoisted(() => ({ send: undefined as unknown }));
vi.mock('../bridge/vscodeBridge', () => ({ onIntent: (listen: unknown) => { host.send = listen; return () => undefined; } }));

import { useHostIntents } from './useHostIntents';

const AGENT = { ref: 'seat:finance', kind: 'builtin' };
const calls: string[] = [];
const note = (name: string) => vi.fn((...args: unknown[]) => { calls.push([name, ...args.map(String)].join(' ')); });

function open(inviteAgent: (chatId: number, agent: typeof AGENT) => Promise<void>) {
  const deps = {
    persistence: { createChat: vi.fn(async () => ({ id: 9 })) } as never, projectId: 2, setChatId: note('open'), setInput: note('draft'),
    reloadChats: vi.fn(), inviteAgent, onInviteFailed: note('not joined'), linkTicket: vi.fn(async () => undefined), requestSend: note('send'), t: (_key: string, text: string) => text,
  };
  renderHook(() => useHostIntents(deps));
  return { deps, intent: (intent: BrainIntent) => act(async () => { (host.send as (i: BrainIntent) => void)(intent); await new Promise((done) => setTimeout(done, 0)); }) };
}

beforeEach(() => { calls.length = 0; });
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

it('regression: the agent a draft names is in the chat before it is shown, and nothing is sent', async () => {
  const invite = vi.fn(async (chatId: number, { ref }: typeof AGENT) => { calls.push(`invite ${chatId} ${ref}`); });
  const { deps, intent } = open(invite);
  await intent({ kind: 'seed', text: '@CFO ', agent: AGENT });
  expect(calls).toEqual(['invite 9 seat:finance', 'open 9', 'draft @CFO ']);
  expect(deps.linkTicket).not.toHaveBeenCalled();
});

it('regression: an agent that cannot join is reported and told of its chat, and the draft still opens', async () => {
  const failure = new Error('not connected'), said = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  const { intent } = open(async () => { throw failure; });
  await intent({ kind: 'seed', text: '@CFO ', agent: AGENT });
  expect(said).toHaveBeenCalledWith(expect.any(String), failure);
  expect(calls).toEqual(['not joined 9', 'open 9', 'draft @CFO ']);
});

it('a draft that names nobody opens a chat that is created with its first message', async () => {
  const invite = vi.fn(async () => undefined);
  const { deps, intent } = open(invite);
  await intent({ kind: 'seed', text: 'Fix it', send: true });
  expect(calls).toEqual(['open null', 'draft Fix it', 'send']);
  expect((deps.persistence as { createChat: unknown }).createChat).not.toHaveBeenCalled();
  expect(invite).not.toHaveBeenCalled();
});
