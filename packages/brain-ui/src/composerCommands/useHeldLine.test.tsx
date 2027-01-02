import { afterEach, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import {
  createComposerCommandRegistry, createComposerDraftStore,
  type BrainPersistenceAdapter, type ComposerCommandAvailability, type ComposerHelpModel,
} from '@seanhogg/builderforce-brain-embedded';
import { useComposerCommands } from './useComposerCommands';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const helpOf = (names: string[], availability: ComposerCommandAvailability = { ok: true }) => createComposerCommandRegistry([{
  id: 'assign', syntax: '/assign <agent>', example: '/assign CMO', spoken: true, availability,
  args: [{ name: 'agent', required: true, rest: true, choices: names.map((value) => ({ value })) }],
}], { describe: (id) => id }).help();
const LOADING = helpOf([], { ok: false, reason: 'still loading', settling: true });

let root: Root | undefined;
afterEach(() => act(() => root?.unmount()));

function setup() {
  const input = vi.fn(async (_request: { text: string }) => ({ handled: true as const, jobId: 'j' }));
  const host = { input, onReply: () => () => undefined };
  const persistence = { sendMessages: vi.fn(async () => undefined) } as unknown as BrainPersistenceAdapter;
  const draftStore = createComposerDraftStore('');
  const submit = vi.fn();
  const current: { api?: ReturnType<typeof useComposerCommands> } = {};
  function Harness({ help, chat }: { help: ComposerHelpModel; chat: number }) {
    current.api = useComposerCommands({
      host, help, draftStore, submit, seed: vi.fn(), persistence, ensureChatId: async () => chat, reloadMessages: vi.fn(), activeChatId: chat, messages: [],
    });
    return null;
  }
  root = createRoot(document.createElement('div'));
  const show = (help: ComposerHelpModel, chat = 5) => act(async () => root!.render(<Harness help={help} chat={chat} />));
  const send = (text: string) => act(async () => { draftStore.set(text); current.api!.submit(); });
  return { api: () => current.api!, show, send, input, submit, draftStore };
}

it('regression: an "Assign …" line waits for the names, is told so, and then runs as the command', async () => {
  const { api, show, send, input, submit, draftStore } = setup();
  await show(LOADING);
  await send('Assign Sam Poe Jr.');
  expect(draftStore.get()).toBe('Assign Sam Poe Jr.');
  expect(api().failure).toMatchObject({ tone: 'info', lines: ['still loading'] });
  expect(input).not.toHaveBeenCalled();
  await show(helpOf(['Sam Poe Jr.']));
  await vi.waitFor(() => expect(input).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ text: '/assign Sam Poe Jr.' })));
  expect(api().failure).toBeNull();
  expect(submit).not.toHaveBeenCalled();
});

it('regression: a sentence that names nobody goes to the chat once the names are known, the way it was sent', async () => {
  const { api, show, send, input, submit, draftStore } = setup();
  await show(LOADING);
  await send('Assign tasks to Bob');
  expect(submit).not.toHaveBeenCalled();
  await show(helpOf(['CMO']));
  expect(submit).toHaveBeenCalledOnce();

  await show(LOADING);
  const queue = vi.fn();
  await act(async () => { draftStore.set('Assign tasks to Bob'); api().queueOr(queue)(); });
  expect(queue).not.toHaveBeenCalled();
  await show(helpOf(['CMO']));
  expect(queue).toHaveBeenCalledOnce();
  expect(submit).toHaveBeenCalledOnce();
  expect(input).not.toHaveBeenCalled();
});

it('regression: where the names could not be read the line runs as the command, which answers with the reason', async () => {
  const { show, send, input, submit } = setup();
  await show(LOADING);
  await send('Assign tasks to Bob');
  await show(helpOf([], { ok: false, reason: 'not loaded' }));
  await vi.waitFor(() => expect(input).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ text: '/assign tasks to Bob' })));
  expect(submit).not.toHaveBeenCalled();
});

it('regression: closing the notice ends the wait: once the names are known nothing is sent or run, and the text stays', async () => {
  const { api, show, send, input, submit, draftStore } = setup();
  await show(LOADING);
  await send('Assign CMO');
  expect(api().failure).toMatchObject({ lines: ['still loading'] });
  act(() => api().dismissFailure());
  expect(api().failure).toBeNull();
  await show(helpOf(['CMO']));
  expect(input).not.toHaveBeenCalled();
  expect(submit).not.toHaveBeenCalled();
  expect(draftStore.get()).toBe('Assign CMO');
  expect(api().failure).toBeNull();
});

it.each([
  ['the text changed', 'Something else', helpOf(['CMO']), 5],
  ['another chat is open', 'Assign CMO', helpOf(['CMO']), 6],
  ['the command left with its page', 'Assign CMO', { entries: [] }, 5],
])('a line that waited is not sent when %s', async (_why, text, help, chat) => {
  const { api, show, send, input, submit, draftStore } = setup();
  await show(LOADING);
  await send('Assign CMO');
  draftStore.set(text);
  await show(help, chat);
  expect(input).not.toHaveBeenCalled();
  expect(submit).not.toHaveBeenCalled();
  expect(draftStore.get()).toBe(text);
  expect(api().failure).toBeNull();
});
