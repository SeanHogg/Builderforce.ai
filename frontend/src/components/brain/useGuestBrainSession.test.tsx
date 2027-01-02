/**
 * Operator decision: the guest Brain is used ANONYMOUSLY. Opening it makes no API call,
 * the landing page's one-shot prompt waits for the first-run choice (THE shared gate the
 * composer's Send uses), Local only answers with nothing sent, and Hybrid — the opt-in —
 * mints the guest allowance and THEN sends.
 */
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GuestBrainSeeds } from './useGuestBrainSession';

const mocks = vi.hoisted(() => ({
  conversation: vi.fn(),
  send: vi.fn(async () => true),
  mintGuestSession: vi.fn(async () => ({ remaining: 5, limit: 5, enabled: true, roomsEnabled: false })),
  getGuestUsage: vi.fn(async () => ({ remaining: 5, limit: 5, enabled: true, roomsEnabled: false })),
  ensureGuestToken: vi.fn(async () => 'bfguest_token'),
  createGuestRoom: vi.fn(async (..._args: unknown[]) => 'unavailable'),
}));

vi.mock('next-intl', () => ({ useTranslations: () => (key: string) => key }));
vi.mock('@/hooks/usePolledResource', () => ({ usePolledResource: vi.fn() }));
vi.mock('@/lib/guestLimit', () => ({ onGuestLimit: () => () => undefined }));
vi.mock('@/lib/guestChatApi', () => ({ mintGuestSession: mocks.mintGuestSession, getGuestUsage: mocks.getGuestUsage }));
vi.mock('@/lib/guestRoomApi', () => ({
  ensureGuestToken: mocks.ensureGuestToken,
  createGuestRoom: mocks.createGuestRoom,
  leaveGuestRoom: vi.fn(),
  appendGuestRoomMessages: vi.fn(),
  refreshGuestCredentials: vi.fn(),
  getActiveGuestRoom: () => null,
  getGuestDisplayName: () => '',
  setGuestDisplayName: vi.fn(),
}));
const room = { relayStream: vi.fn(), remaining: null, limit: 0, refresh: vi.fn(), setBusy: vi.fn(), streamingPeer: null };
vi.mock('@/lib/useGuestRoom', () => ({ useGuestRoom: () => room }));
const conv = { send: mocks.send, messages: [], streamingText: '', reloadMessages: vi.fn(), sending: false, error: '', clearError: vi.fn(), stop: vi.fn() };
const chats = { activeChatId: 1, create: vi.fn(async () => ({ id: 1 })), touch: vi.fn() };
vi.mock('@/lib/brain', () => ({
  useBrainChats: () => chats,
  useBrainConversation: (options: unknown) => { mocks.conversation(options); return conv; },
  isStepMessage: () => false,
  getBrainCapability: () => undefined,
  GUEST_ROOM_CHAT_ID: -1,
}));

const { useGuestBrainSession } = await import('./useGuestBrainSession');

let fetchSpy: ReturnType<typeof vi.fn>;

beforeEach(() => {
  window.localStorage.clear();
  for (const mock of [mocks.send, mocks.mintGuestSession, mocks.getGuestUsage, mocks.ensureGuestToken]) mock.mockClear();
  fetchSpy = vi.fn(async () => new Response('{}', { status: 200 }));
  vi.stubGlobal('fetch', fetchSpy);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.localStorage.clear();
});

describe('useGuestBrainSession — room title', () => {
  it('regression: a room is titled by the first thing the guest SAID, never by a `/` command line', async () => {
    const row = (role: string, content: string, metadata: string | null) => ({ id: 1, role, content, metadata });
    (conv as { messages: unknown[] }).messages = [
      row('user', '/help', JSON.stringify({ composerCommand: 'input', jobId: 'j1' })),
      row('assistant', 'Commands', JSON.stringify({ composerCommand: 'reply', jobId: 'j1' })),
      row('user', 'Plan my launch week', null),
    ];
    try {
      const { result } = renderHook(() => useGuestBrainSession({}));
      await act(async () => { await result.current.startRoom(); });
      expect(mocks.createGuestRoom).toHaveBeenCalledWith(expect.any(String), 'Plan my launch week');
    } finally {
      (conv as { messages: unknown[] }).messages = [];
    }
  });
});

describe('useGuestBrainSession — anonymous first', () => {
  it('applies guest composer choices and limits research tools to Hybrid', async () => {
    const { result } = renderHook(() => useGuestBrainSession({}));
    act(() => {
      result.current.composer.onWebBrowsingChange(true);
      result.current.composer.onThinkingChange(true);
      result.current.composer.onChatModeChange('chat');
    });
    const options = () => mocks.conversation.mock.calls.at(-1)?.[0];
    expect(options()).toMatchObject({ chatMode: 'chat', reasoning: expect.any(Object) });
    expect(options().toolSpecs).toBeUndefined();
    await act(async () => { result.current.modeGate.choose('hybrid'); });
    // The mode changes immediately, before the asynchronous Hybrid opt-in finishes.
    await waitFor(() => expect(mocks.ensureGuestToken).toHaveBeenCalledTimes(1));
    expect(options().toolSpecs).toHaveLength(2);
    act(() => {
      result.current.composer.onWebBrowsingChange(false);
      result.current.composer.onThinkingChange(false);
      result.current.composer.onChatModeChange('work');
    });
    expect(options().toolSpecs).toBeUndefined();
  });

  it('opens with no API call and does not send the landing prompt before a choice', async () => {
    const { result } = renderHook(() => useGuestBrainSession({ initialPrompt: 'plan my launch' }));
    await waitFor(() => expect(result.current.modeGate.asking).toBe(true));
    expect(result.current.ready).toBe(true);
    expect(result.current.enabled).toBe(true);
    expect(mocks.send).not.toHaveBeenCalled();
    expect(mocks.mintGuestSession).not.toHaveBeenCalled();
    expect(mocks.ensureGuestToken).not.toHaveBeenCalled();
    expect(mocks.getGuestUsage).not.toHaveBeenCalled();
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('choosing Local only answers the landing prompt locally — nothing minted, nothing fetched', async () => {
    const { result } = renderHook(() => useGuestBrainSession({ initialPrompt: 'plan my launch' }));
    await waitFor(() => expect(result.current.modeGate.asking).toBe(true));
    await act(async () => { result.current.modeGate.choose('local-only'); });
    await waitFor(() => expect(mocks.send).toHaveBeenCalledWith('plan my launch'));
    expect(mocks.send).toHaveBeenCalledTimes(1);
    expect(mocks.ensureGuestToken).not.toHaveBeenCalled();
    expect(mocks.mintGuestSession).not.toHaveBeenCalled();
    expect(mocks.getGuestUsage).not.toHaveBeenCalled();
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('choosing Hybrid mints the guest allowance, then sends the landing prompt', async () => {
    const { result } = renderHook(() => useGuestBrainSession({ initialPrompt: 'plan my launch' }));
    await waitFor(() => expect(result.current.modeGate.asking).toBe(true));
    await act(async () => { result.current.modeGate.choose('hybrid'); });
    await waitFor(() => expect(mocks.send).toHaveBeenCalledWith('plan my launch'));
    expect(mocks.ensureGuestToken).toHaveBeenCalledTimes(1);
    expect(mocks.ensureGuestToken.mock.invocationCallOrder[0]).toBeLessThan(mocks.send.mock.invocationCallOrder[0]!);
  });

  it('a visitor who already chose Local only sends the landing prompt at once, still with nothing fetched', async () => {
    window.localStorage.setItem('bf_inference_mode_v1', 'local-only');
    renderHook(() => useGuestBrainSession({ initialPrompt: 'plan my launch' }));
    await waitFor(() => expect(mocks.send).toHaveBeenCalledWith('plan my launch'));
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(mocks.ensureGuestToken).not.toHaveBeenCalled();
  });
});

describe('useGuestBrainSession — the line it was opened with', () => {
  /** The page, which owns the line: what the panel says of it is kept for the next panel. */
  function page(seeds: GuestBrainSeeds) {
    const held: GuestBrainSeeds = { ...seeds, onSeed: (seed) => { Object.assign(held, seed); } };
    return { held, open: (inviteCode?: string) => renderHook(() => useGuestBrainSession({ ...held, inviteCode })) };
  }

  it('regression: it is sent once, also when the panel is opened again', async () => {
    window.localStorage.setItem('bf_inference_mode_v1', 'local-only');
    const { held, open } = page({ initialPrompt: 'plan my launch' });
    const first = open();
    await waitFor(() => expect(mocks.send).toHaveBeenCalledTimes(1));
    expect(held.initialPrompt).toBeUndefined();
    first.unmount();
    open();
    await act(async () => undefined);
    expect(mocks.send).toHaveBeenCalledTimes(1);
  });

  it('regression: closed with the first-run question unanswered, or with an invitation to answer, it is still the page\'s', async () => {
    const asked = page({ initialPrompt: 'plan my launch' });
    const panel = asked.open();
    await waitFor(() => expect(panel.result.current.modeGate.asking).toBe(true));
    panel.unmount();
    expect(asked.held.initialPrompt).toBe('plan my launch');
    window.localStorage.setItem('bf_inference_mode_v1', 'local-only');
    const invited = page({ initialPrompt: 'plan my launch', initialDraft: 'and this' });
    invited.open('ROOM1').unmount();
    expect(invited.held).toMatchObject({ initialPrompt: 'plan my launch', initialDraft: 'and this' });
    expect(mocks.send).not.toHaveBeenCalled();
  });

  it('regression: where it could not be sent it is the composer\'s, and unsent text goes back to the page', async () => {
    window.localStorage.setItem('bf_inference_mode_v1', 'local-only');
    mocks.send.mockResolvedValueOnce(false);
    const { held, open } = page({ initialPrompt: 'plan my launch' });
    const panel = open();
    await waitFor(() => expect(held.initialDraft).toBe('plan my launch'));
    panel.rerender();
    await waitFor(() => expect(panel.result.current.input).toBe('plan my launch'));
    expect(held.initialDraft).toBeUndefined();
    panel.unmount();
    expect(held).toMatchObject({ initialPrompt: undefined, initialDraft: 'plan my launch' });
  });
});
