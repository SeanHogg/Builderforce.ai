import { describe, expect, it, vi } from 'vitest';
import { createRoot, type Root } from 'react-dom/client';
import { act, type ReactElement } from 'react';
import {
  createComposerDraftStore,
  type ComposerCommandHostPort,
  type ComposerJobReply,
} from '@seanhogg/builderforce-brain-embedded';
import { useComposerCommands } from './useComposerCommands';

function mount(ui: ReactElement) {
  const el = document.createElement('div');
  document.body.appendChild(el);
  let root: Root;
  act(() => { root = createRoot(el); root.render(ui); });
  return {
    rerender: (next: ReactElement) => act(() => { root.render(next); }),
    unmount: () => { act(() => { root.unmount(); }); el.remove(); },
  };
}

function fakeHost() {
  const listeners = new Set<(frame: ComposerJobReply) => void>();
  const input = vi.fn(async () => ({ handled: true as const, jobId: 'j' }));
  const host = { input, onReply: (listener: (frame: ComposerJobReply) => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; } } as unknown as ComposerCommandHostPort;
  return { host, input };
}

type Api = ReturnType<typeof useComposerCommands>;

function setup(opts: { ensureChatId: () => Promise<number | null>; activeChatId?: number | null; labels?: { noChat: string } }) {
  const { host, input } = fakeHost();
  const draftStore = createComposerDraftStore('');
  const sendMessages = vi.fn(async () => []);
  const reloadMessages = vi.fn();
  const current: { api: Api | null } = { api: null };
  // ONE component type for the whole test: a rerender with another chat is the SAME surface (its refs survive), not a remount.
  function Harness({ activeChatId }: { activeChatId: number | null | undefined }) {
    current.api = useComposerCommands({
      host, help: { entries: [] }, draftStore, submit: vi.fn(), seed: vi.fn(),
      persistence: { sendMessages },
      ensureChatId: opts.ensureChatId, reloadMessages, messages: [],
      ...(activeChatId === undefined ? {} : { activeChatId }),
      ...(opts.labels ? { labels: opts.labels } : {}),
    });
    return null;
  }
  const harness = (activeChatId: number | null | undefined) => <Harness activeChatId={activeChatId} />;
  const view = mount(harness(opts.activeChatId));
  return { api: () => current.api!, view, harness, input, draftStore, sendMessages, reloadMessages };
}

describe('useComposerCommands: where a command is recorded', () => {
  it('regression: a line with no chat to hold it fails with the surface\'s localized sentence, not an English literal', async () => {
    const { api, draftStore, view, input } = setup({ ensureChatId: async () => null, labels: { noChat: 'Kein Chat vorhanden' } });
    draftStore.set('/help');
    await act(async () => { api().submit(); });
    await vi.waitFor(() => expect(api().failure).not.toBeNull());
    expect(input).not.toHaveBeenCalled();
    expect(api().failure).toEqual({ kind: 'text', tone: 'error', lines: ['Kein Chat vorhanden'] });
    view.unmount();
  });

  it('regression: a chat created for the first command is re-read once the surface has switched to it', async () => {
    const { api, draftStore, view, harness, reloadMessages, sendMessages } = setup({ ensureChatId: async () => 9, activeChatId: null });
    draftStore.set('/help');
    await act(async () => { api().submit(); });
    await vi.waitFor(() => expect(sendMessages).toHaveBeenCalled());
    const reloadsAfterWrite = reloadMessages.mock.calls.length;
    // The panel opens the chat it just created, a render later: THAT is when the line's row can be read back.
    view.rerender(harness(9));
    expect(reloadMessages.mock.calls.length).toBe(reloadsAfterWrite + 1);
    // Not again on a later render of the same chat.
    view.rerender(harness(9));
    expect(reloadMessages.mock.calls.length).toBe(reloadsAfterWrite + 1);
    view.unmount();
  });
});
