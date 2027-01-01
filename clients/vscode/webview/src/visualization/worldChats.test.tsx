// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, renderHook } from './reactHarness.test-util';
import { chatKeyOf, chatKeys, chatRow, nameChatAgents, useChatTitles } from './worldChats';

const bridge = vi.hoisted(() => ({ request: vi.fn(), refresh: () => {} }));
vi.mock('../bridge/bridgeTransport', () => ({ request: bridge.request }));
vi.mock('../bridge/bridgeState', () => ({ onRefresh: (run: () => void) => { bridge.refresh = run; return () => {}; } }));

const settle = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
const agents = [{ id: 'chat:7' }, { id: 'chat:8', name: 'Claude Code' }, { id: 'child:-2', name: 'Reviewer' }, { id: 'agent:native' }];

describe('the chats the World lists', () => {
  it('reads the run key out of the ids a view uses', () => {
    expect(['chat:7', 'child:-2', '9', 'abc', '', undefined].map(chatKeyOf)).toEqual([7, -2, 9, null, null, null]);
  });

  it('lists what was asked for, then each chat with an agent, once; a sub-agent is not a chat', () => {
    expect(chatKeys(agents, 8, null)).toEqual([8, 7]);
    expect(chatKeys(agents, -2)).toEqual([-2, 7, 8]);
  });

  it('calls a chat\'s own agent by the chat\'s title, and leaves every other name alone', () => {
    const activity = { agents, asks: [] };
    const named = nameChatAgents(activity, () => 'Fix login');
    expect(named.agents.map((agent) => agent.name)).toEqual(['Fix login', 'Claude Code', 'Reviewer', undefined]);
    expect(named.asks).toBe(activity.asks);
  });
});

describe('useChatTitles', () => {
  // Braces: a function returned from `beforeEach` is run as its teardown, and `mockReset` returns the mock.
  beforeEach(() => { bridge.request.mockReset(); });
  afterEach(cleanup);
  const stored = (titles: Record<number, string>) => bridge.request.mockImplementation(async (_type: string, { args }: { args: [number] }) => ({ title: titles[args[0]] }));

  it('regression: a chat shows its title, and one without a title is "Untitled chat", never its number', async () => {
    stored({ 7: 'Fix login', 8: '  ' });
    const keys = [7, 8, -2, -3];
    const { result } = renderHook(() => useChatTitles(keys, agents, '', 'Untitled chat'));
    const titles = () => keys.map((key) => chatRow(key, 7, result.current).title);
    expect(titles()).toEqual(['Untitled chat', 'Untitled chat', 'Reviewer', 'Untitled chat']);
    await settle();
    expect(titles()).toEqual(['Fix login', 'Untitled chat', 'Reviewer', 'Untitled chat']);
    for (const title of titles()) expect(title).not.toMatch(/\d/);
    expect(bridge.request).toHaveBeenCalledWith('local.persistence', { method: 'getChat', args: [7] });
    expect(bridge.request).toHaveBeenCalledTimes(2);
  });

  it('reads the title again when the host refreshes, and keeps the known one if that read fails', async () => {
    stored({ 7: 'First' });
    const keys = [7];
    const { result } = renderHook(() => useChatTitles(keys, agents, '', 'Untitled chat'));
    await settle();
    stored({ 7: 'Renamed' });
    act(() => bridge.refresh());
    await settle();
    expect(result.current(7)).toBe('Renamed');
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    bridge.request.mockRejectedValue(new Error('gone'));
    act(() => bridge.refresh());
    await settle();
    expect(result.current(7)).toBe('Renamed');
    expect(warn).toHaveBeenCalledOnce();
    warn.mockRestore();
  });
});
