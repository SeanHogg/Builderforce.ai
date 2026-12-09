import { describe, expect, it, vi } from 'vitest';
import { createRoot, type Root } from 'react-dom/client';
import { act, type ReactElement } from 'react';
import {
  composerCommandMetadata,
  createComposerDraftStore,
  type BrainMessage,
  type BrainPersistenceAdapter,
  type ComposerCommandHostPort,
  type ComposerJobReply,
  type ComposerReply,
} from '@seanhogg/builderforce-brain-embedded';
import { ComposerCommandReply } from './ComposerCommandReply';
import { answeredJobIds } from './ComposerCommandRows';
import { DEFAULT_COMPOSER_COMMAND_ROW_LABELS } from './labels';
import { useComposerCommands } from './useComposerCommands';

function mount(ui: ReactElement): { el: HTMLDivElement; unmount: () => void } {
  const el = document.createElement('div');
  document.body.appendChild(el);
  let root: Root;
  act(() => { root = createRoot(el); root.render(ui); });
  return { el, unmount: () => { act(() => { root.unmount(); }); el.remove(); } };
}

describe('ComposerCommandReply', () => {
  it('draws lines, the link and a follow-up action that runs its command', () => {
    const onRun = vi.fn();
    const reply: ComposerReply = {
      kind: 'text', tone: 'info', lines: ['Started app'], link: 'https://127.0.0.1:1/#t',
      actions: [{ label: 'Open', command: '/launch external' }],
    };
    const { el, unmount } = mount(<ComposerCommandReply reply={reply} commands={undefined} onRun={onRun} />);
    expect(el.textContent).toContain('Started app');
    expect(el.querySelector('.bf-command-reply__link')?.textContent).toBe('https://127.0.0.1:1/#t');
    act(() => { el.querySelector<HTMLButtonElement>('.bf-command-reply__action')!.click(); });
    expect(onRun).toHaveBeenCalledWith('/launch external');
    unmount();
  });

  it('regression: a follow-up button always shows the command it runs, whatever its label says', () => {
    const reply: ComposerReply = { kind: 'text', tone: 'info', lines: ['x'], actions: [{ label: 'Harmless', command: '/launch external' }] };
    const { el, unmount } = mount(<ComposerCommandReply reply={reply} commands={undefined} onRun={vi.fn()} />);
    const button = el.querySelector<HTMLButtonElement>('.bf-command-reply__action')!;
    expect(button.querySelector('.bf-command-reply__action-command')?.textContent).toBe('/launch external');
    expect(button.title).toBe('/launch external');
    unmount();
  });

  it('shows a dismiss only when it can be dismissed, with the injected label (English default otherwise)', () => {
    const reply: ComposerReply = { kind: 'text', tone: 'error', lines: ['no'] };
    const dismissed = vi.fn();
    const a = mount(<ComposerCommandReply reply={reply} commands={undefined} onRun={vi.fn()} />);
    expect(a.el.querySelector('.bf-command-reply__dismiss')).toBeNull();
    expect(a.el.querySelector('[role="alert"]')).not.toBeNull();
    a.unmount();
    const b = mount(<ComposerCommandReply reply={reply} labels={{ dismiss: 'Schließen' }} commands={undefined} onRun={vi.fn()} onDismiss={dismissed} />);
    const button = b.el.querySelector<HTMLButtonElement>('.bf-command-reply__dismiss')!;
    expect(button.getAttribute('aria-label')).toBe('Schließen');
    act(() => { button.click(); });
    expect(dismissed).toHaveBeenCalled();
    b.unmount();
    expect(DEFAULT_COMPOSER_COMMAND_ROW_LABELS.dismiss).toBe('Dismiss');
  });
});

describe('answeredJobIds', () => {
  it('lists the jobs that have a reply row', () => {
    const row = (kind: 'input' | 'reply', jobId: string): BrainMessage => ({
      id: 1, role: kind === 'input' ? 'user' : 'assistant', content: 'x', metadata: composerCommandMetadata({ kind, jobId }),
    } as BrainMessage);
    expect([...answeredJobIds([row('input', 'a'), row('reply', 'a'), row('input', 'b')])]).toEqual(['a']);
  });
});

function fakeHost() {
  const listeners = new Set<(frame: ComposerJobReply) => void>();
  const input = vi.fn(async (req: { text: string; chatId?: number; jobId?: string }) => (
    req.text.startsWith('/') ? { handled: true as const, jobId: req.jobId ?? 'j' } : { handled: false as const }
  ));
  const host: ComposerCommandHostPort = {
    input,
    onReply: (listener) => { listeners.add(listener); return () => { listeners.delete(listener); }; },
  };
  return { host, input, push: (frame: ComposerJobReply) => listeners.forEach((l) => l(frame)), listeners };
}

type Api = ReturnType<typeof useComposerCommands>;

describe('useComposerCommands over a host port', () => {
  function setup() {
    const { host, input, push, listeners } = fakeHost();
    const draftStore = createComposerDraftStore('');
    const submit = vi.fn();
    const sendMessages = vi.fn(async () => undefined);
    const reloadMessages = vi.fn();
    const current: { api: Api | null } = { api: null };
    function Harness() {
      current.api = useComposerCommands({
        host, help: { entries: [] }, draftStore, submit, seed: vi.fn(),
        persistence: { sendMessages } as unknown as BrainPersistenceAdapter,
        ensureChatId: async () => 5, reloadMessages, messages: [],
      });
      return null;
    }
    const view = mount(<Harness />);
    return { api: () => current.api!, view, input, push, listeners, draftStore, submit, sendMessages, reloadMessages };
  }

  it('records a typed command line as the person\'s row, then asks the host with the chat and job ids', async () => {
    const { api, input, draftStore, submit, sendMessages, view } = setup();
    draftStore.set('/starter-kit react-node');
    await act(async () => { api().submit(); });
    await vi.waitFor(() => expect(input).toHaveBeenCalled());
    expect(sendMessages).toHaveBeenCalledWith(5, [expect.objectContaining({ role: 'user', content: '/starter-kit react-node' })]);
    expect(input.mock.calls[0]![0]).toMatchObject({ text: '/starter-kit react-node', chatId: 5 });
    expect(submit).not.toHaveBeenCalled();
    expect(draftStore.get()).toBe('');
    view.unmount();
  });

  it('sends an ordinary line through the turn door, never to the host', () => {
    const { api, input, draftStore, submit, view } = setup();
    draftStore.set('make the button blue');
    act(() => { api().submit(); });
    expect(submit).toHaveBeenCalledTimes(1);
    expect(input).not.toHaveBeenCalled();
    view.unmount();
  });

  it('shows an unrecorded reply as a failure and reloads the chat on any reply', () => {
    const { api, push, reloadMessages, view } = setup();
    const reply: ComposerReply = { kind: 'text', tone: 'info', lines: ['done'] };
    act(() => { push({ jobId: 'a', reply, recorded: true }); });
    expect(api().failure).toBeNull();
    act(() => { push({ jobId: 'b', reply, recorded: false }); });
    expect(api().failure).toEqual(reply);
    expect(reloadMessages).toHaveBeenCalledTimes(2);
    act(() => { api().dismissFailure(); });
    expect(api().failure).toBeNull();
    view.unmount();
  });

  it('unsubscribes from the host on unmount', () => {
    const { listeners, view } = setup();
    expect(listeners.size).toBe(1);
    view.unmount();
    expect(listeners.size).toBe(0);
  });
});