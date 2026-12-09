// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { renderHook } from '@testing-library/react';
import { createComposerDraftStore } from '@seanhogg/builderforce-brain-embedded';

const surface = vi.hoisted(() => ({ calls: [] as Array<Record<string, unknown>> }));
const hostCalls = vi.hoisted(() => ({ args: [] as Array<Record<string, unknown>> }));
const host = { input: vi.fn(), onReply: vi.fn(() => () => undefined) };
const help = { entries: [{ id: 'help' }] };
const registry = { help: () => help };
const persistence = { sendMessages: vi.fn() };
const registryHook = vi.hoisted(() => ({ calls: 0 }));

vi.mock('@seanhogg/builderforce-brain-ui', () => ({
  useComposerCommands: (options: Record<string, unknown>) => {
    surface.calls.push(options);
    return { submit: vi.fn(), queueOr: vi.fn(), run: vi.fn(), commands: { help: options.help }, renderMessage: vi.fn(), failure: null, dismissFailure: vi.fn() };
  },
}));
vi.mock('./useWebComposerHost', () => ({
  useWebComposerHost: (args: Record<string, unknown>) => { hostCalls.args.push(args); return host; },
}));
vi.mock('./useWebComposerRegistry', () => ({ useWebComposerRegistry: () => { registryHook.calls += 1; return registry; } }));
vi.mock('@/components/chat-input/useBrainComposerLabels', () => ({ useBrainComposerLabels: () => ({ options: { actionsTab: 'Actions' } }) }));

import { useSurfaceComposerCommands } from './useSurfaceComposerCommands';

function setup(extra: { activeChatId?: number | null } = {}) {
  const draftStore = createComposerDraftStore();
  const submit = vi.fn();
  const seed = vi.fn();
  const ensureChatId = vi.fn(async () => 5);
  const reloadMessages = vi.fn();
  const messages: never[] = [];
  const view = renderHook(() => useSurfaceComposerCommands({ draftStore, submit, seed, persistence, ensureChatId, reloadMessages, messages, ...extra }));
  return { view, draftStore, submit, seed, ensureChatId, reloadMessages, messages };
}

describe('useSurfaceComposerCommands', () => {
  it('binds the shared composer-command surface to the web host, the registry\'s /help model and the surface\'s own state', () => {
    surface.calls.length = 0;
    const { draftStore, submit, seed, ensureChatId, reloadMessages, messages } = setup();
    const options = surface.calls.at(-1)!;
    expect(options.host).toBe(host);
    expect(options.help).toBe(help);
    expect(options.persistence).toBe(persistence);
    expect(options.draftStore).toBe(draftStore);
    expect(options.submit).toBe(submit);
    expect(options.seed).toBe(seed);
    expect(options.ensureChatId).toBe(ensureChatId);
    expect(options.reloadMessages).toBe(reloadMessages);
    expect(options.messages).toBe(messages);
    expect(options.menuLabels).toEqual({ actionsTab: 'Actions' });
  });

  it('regression: the registry is computed ONCE per surface and the host is handed that same registry and persistence', () => {
    registryHook.calls = 0;
    hostCalls.args.length = 0;
    setup();
    expect(registryHook.calls).toBe(1);
    expect(hostCalls.args.at(-1)).toMatchObject({ registry, persistence });
  });

  it('words the row labels (running, interrupted, no chat, dismiss) from the catalog', () => {
    surface.calls.length = 0;
    setup();
    expect(surface.calls.at(-1)!.labels).toEqual({
      running: 'composerCommands.rows.running',
      interrupted: 'composerCommands.rows.interrupted',
      noChat: 'composerCommands.rows.noChat',
      dismiss: 'common.dismiss',
    });
  });

  it('passes the open chat along only when the surface has one to switch', () => {
    surface.calls.length = 0;
    setup({ activeChatId: 7 });
    expect(surface.calls.at(-1)!.activeChatId).toBe(7);
    surface.calls.length = 0;
    setup();
    expect('activeChatId' in surface.calls.at(-1)!).toBe(false);
  });

  it('hands the conversation what it draws a reply outside the transcript with, beside the surface', () => {
    const { view } = setup();
    expect(view.result.current.labels).toMatchObject({ dismiss: 'common.dismiss' });
    expect(view.result.current.menuLabels).toEqual({ actionsTab: 'Actions' });
    expect(view.result.current.commands).toBeDefined();
  });
});
