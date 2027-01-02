// @vitest-environment jsdom
/** regression: the line Brain was opened with is sent once, and is not lost when it could not be sent. */
import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import { createComposerDraftStore } from '@seanhogg/builderforce-brain-embedded';
import type { useBrainChats, useBrainConversation } from '@/lib/brain';
import { useBrainPanelSeeds } from './useBrainPanelSeeds';
import type { BrainSeed } from './useSeededDraft';

const send = vi.fn(async (_text: string) => true);
const chats = { loading: false, activeChatId: null, chats: [], select: vi.fn(), create: vi.fn() } as unknown as ReturnType<typeof useBrainChats>;
const conv = { send } as unknown as ReturnType<typeof useBrainConversation>;
const showChatTab = vi.fn();
const atOnce = (run: () => void) => { run(); return true; };
const never = () => false;

/** The page, which owns the line: what the panel says of it is kept for the next panel. */
interface Held { initialPrompt?: string | undefined; initialDraft?: string | undefined }
function panel(held: Held, requestTurn: (run: () => void) => boolean = atOnce, draftStore = createComposerDraftStore()) {
  const onSeed = (seed: BrainSeed) => { Object.assign(held, seed); };
  const view = renderHook(() => useBrainPanelSeeds({
    chats, conv, isPage: false, initialChatId: null, initialPrompt: held.initialPrompt, initialTicket: undefined, pinnedProjectId: null, viewingProjectId: null,
    showChatTab, requestTurn, draftStore, initialDraft: held.initialDraft, onSeed,
  }));
  return { ...view, draftStore };
}

beforeEach(() => { send.mockClear(); });

it('regression: opened again, the panel does not send the line again, and a later line is sent', () => {
  const held: Held = { initialPrompt: 'what runs?' };
  const first = panel(held);
  expect(send.mock.calls).toEqual([['what runs?']]);
  first.unmount();
  const again = panel(held);
  expect(send).toHaveBeenCalledTimes(1);
  held.initialPrompt = 'and now?';
  again.rerender();
  expect(send).toHaveBeenLastCalledWith('and now?');
  held.initialPrompt = undefined;
  again.rerender();
  // The panel still knows that it was opened with a line, so no other chat is chosen for it.
  expect(again.result.current.seeded).toBe(true);
});

it('regression: a line that waits for the first-run question stays the page\'s until it is sent', () => {
  const held: Held = { initialPrompt: 'what runs?' };
  panel(held, never).unmount();
  expect(held.initialPrompt).toBe('what runs?');
  expect(send).not.toHaveBeenCalled();
});

it('regression: text typed before Brain opened is in its composer, and what was not sent is the page\'s again', () => {
  const held: Held = { initialDraft: 'half a line' };
  const { draftStore, unmount } = panel(held);
  expect(draftStore.get()).toBe('half a line');
  expect(held.initialDraft).toBeUndefined();
  draftStore.set('half a line, and more');
  unmount();
  expect(held.initialDraft).toBe('half a line, and more');
});

it('regression: a line that could not be sent comes back to the composer, beside what was typed there', async () => {
  send.mockResolvedValueOnce(false);
  const held: Held = { initialPrompt: 'what runs?' };
  const draftStore = createComposerDraftStore('mine');
  const { rerender } = panel(held, atOnce, draftStore);
  await waitFor(() => expect(held.initialDraft).toBe('what runs?'));
  act(() => rerender());
  expect(draftStore.get()).toBe('mine\nwhat runs?');
  expect(held.initialDraft).toBeUndefined();
});
